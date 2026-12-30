||| A coordinated migration of one database: every installation it holds migrated in ONE transaction, so a publisher's
||| breaking change and its readers' repairs commit together or not at all, and a partial plan cannot be expressed.
|||
||| The installations' next generations (each one's published relations and the reads its checker resolved, never
||| written by hand) are admitted as one candidate and checked as a transition from the committed one, against the
||| inventory the database itself supplies (Migrate.Installation `checkInventory`): every reader's every read is
||| re-resolved against its publisher's NEXT published relations, so a publisher change that breaks a reader whose
||| repair is not in the same request is refused there, typed (Unavailable, Incompatible), and a fresh database (no
||| committed generation, no old reader) passes through the very same check. Each installation's own part is its
||| drafted migration (Migrate.Draft) from its committed snapshot; the plan that runs is all of their changes in one
||| transaction, publishers' before readers', and it is verified as exactly that transaction (Migrate.Verified over
||| every installation's previous and next objects), so what is proved is what prints. Each installation's folder
||| keeps its own files and is recorded in its own history inside that transaction.
module Grizzle.Migrate.Coordinated

import Data.DPair
import Data.List.Quantifiers
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Logical.Rel
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Ddl.Key
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.ViewIdentity
import Grizzle.Migrate.RoleCatalog
import Grizzle.Migrate.Verified
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Sequence
import Grizzle.Migrate.Sequencing
import Grizzle.Ddl.Snapshot

%default total

||| One installation's request: its committed history, the generation it advances to when its draft writes (derived
||| from its checked reads and publications; a draft that writes nothing stays at its committed generation), the objects
||| its accepted schema installs, and the author's authorization for it.
public export
record Request (0 ev : Evidence) where
  constructor MkRequest
  prior         : History Snapshot
  successor     : Generation
  goal          : Target ev
  authorization : MigrationAuth

||| One installation's part of a coordinated migration: its request, why its draft may activate its generation
||| (Migrate.Draft.place's one decision), its own draft, and the generation the draft leaves it at (its request's
||| successor when the draft writes, its committed generation when it does not).
public export
record Part (0 ev : Evidence) where
  constructor MkPart
  request    : Request ev
  admitted   : Admitted request.prior request.goal
  draft      : Draft request.prior request.goal
  generation : Generation

||| Each part's verdict under its root, in the parts' order.
public export
partVerdicts : List (Part ev) -> List (RootName, GenerationVerdict)
partVerdicts = map (\p => (p.request.goal.root, verdictOf p.request.prior p.admitted))

||| The verified transactions a part contributes (none for a part that writes no folder).
public export
partTransactions : Part ev -> List (Transaction ev)
partTransactions p = case p.draft of
  Drafted plan _ _ => neToList plan
  _ => []

||| The changes a part contributes, in execution order (none for a part that writes no folder).
public export
partChanges : Part ev -> List (DdlChange ev)
partChanges p = concatMap changesOf (partTransactions p)

0 concatAll : {0 p : a -> Type} -> {xs, ys : List a} -> All p xs -> All p ys -> All p (xs ++ ys)
concatAll [] ys = ys
concatAll (x :: xs) ys = x :: concatAll xs ys

data AccTx : (0 ev : Evidence) -> Type where
  NoAcc    : AccTx ev
  AccInOne : (cs : NonEmpty (DdlChange ev)) -> (0 inTx : All RunsInTransaction (neToList cs)) -> AccTx ev

||| Combines every part's transactions exactly as `grizzle migrate` (`apply.ts`) runs them: consecutive single-TX
||| folders execute together in ONE `InOne` transaction, while any folder holding multiple transactions or an
||| `OutsideTx` statement commits earlier folders first and runs its own verified transactions in sequence.
public export
allTransactions : List (Part ev) -> List (Transaction ev)
allTransactions = go NoAcc
  where
    flushAcc : AccTx ev -> List (Transaction ev)
    flushAcc NoAcc = []
    flushAcc (AccInOne cs ok) = [InOne cs ok]

    go : AccTx ev -> List (Part ev) -> List (Transaction ev)
    go acc [] = flushAcc acc
    go acc (p :: ps) = case partTransactions p of
      [] => go acc ps
      [InOne cs ok] => case acc of
        NoAcc => go (AccInOne cs ok) ps
        AccInOne (MkNonEmpty x xs) (okX :: okXs) =>
          go (AccInOne (MkNonEmpty x (xs ++ neToList cs)) (okX :: concatAll okXs ok)) ps
      txs => flushAcc acc ++ txs ++ go NoAcc ps

||| Every installation's previous objects, and their next ones, in the parts' order.
public export
allPrevious : List (Part ev) -> List StoredObject
allPrevious = concatMap (\p => previousObjects p.request.prior)

public export
allNext : List (Part ev) -> List StoredObject
allNext = concatMap (\p => nextObjects p.request.prior p.request.goal)

public export
allChanges : List (Part ev) -> List (DdlChange ev)
allChanges = concatMap partChanges

||| The parts that write a folder: a drafted change or a restamp (a new generation with no statement).
public export
publishedParts : List (Part ev) -> List (Part ev)
publishedParts = filter (\p => case p.draft of { Unchanged => False; _ => True })

||| Why a coordinated migration is refused: the installations do not form a valid transition (a reader's read no longer
||| resolves against its publisher's next publications, a root missing or repeated, a successor not adjacent), an
||| installation's own draft is refused, or the one transaction does not verify.
public export
data CoordinationError : Type where
  Installations : InstallationError -> CoordinationError
  ||| Readers and publishers form a cycle: no order puts every publisher before its readers.
  ReadCycle     : NonEmpty RootName -> CoordinationError
  ||| Each installation's own draft refused, under its root.
  Drafts        : NonEmpty (RootName, NonEmpty Refusal) -> CoordinationError
  Locks         : NonEmpty Unsafety -> CoordinationError
  ||| The parts' changes, in the one transaction's order, do not step every installation's previous catalog to its
  ||| next one in dependency order (Migrate.Sequencing): the drafter's own fault.
  OutOfOrder    : Unsequenced ObjKey -> CoordinationError
  Views         : ViewFailure -> CoordinationError
  Roles         : RoleFault -> CoordinationError
  ||| No installation writes a folder: nothing it installs or serves changes. Each installation's verdict, as its
  ||| draft was admitted.
  NothingToApply : (verdicts : List (RootName, GenerationVerdict)) -> CoordinationError
  ||| A request's drafted snapshot is not the generation it states: another installation contract than its target
  ||| serves, or another position than one past its committed snapshot.
  GenerationMismatch : (root : RootName) -> CoordinationError
  ||| A request's committed snapshot is not its generation's predecessor (another ordinal or contract, or a fresh
  ||| installation where its generation follows one), nor, for a part that writes nothing, the generation itself.
  PredecessorMismatch : (root : RootName) -> CoordinationError
  ||| A login keeps its binding (a member of its committed contract still accepted) while its next generation no longer
  ||| reads all its committed reads (a kept old reader would lose a grant), or the request keeps a contract other than
  ||| its committed generation's, whose reads the database no longer states.
  RetainedReads : (root : RootName) -> CoordinationError
  ||| A request's generation names another installation than its target.
  RootMismatch  : (generation : RootName) -> (target : RootName) -> CoordinationError
  Fault         : Ice -> CoordinationError

-- A surviving member must still be able to perform every committed read. A proof names an occurrence in the
-- new reads, including its publisher, recipient, principal, policy, heading and ordered keys.
Covers : List ReadDependency -> List ReadDependency -> Type
Covers old new = All (\r => Any (\s => (r == s) = True) new) old

covers : (root : RootName) -> (old, new : List ReadDependency) -> Match CoordinationError (Covers old new)
covers root [] _ = Fits []
covers root (r :: rs) new = case occurrence new of
  Differs e => Differs e
  Fits pos => case covers root rs new of
    Differs e => Differs e
    Fits rest => Fits (pos :: rest)
  where
    occurrence : (xs : List ReadDependency) -> Match CoordinationError (Any (\s => (r == s) = True) xs)
    occurrence [] = Differs (RetainedReads root)
    occurrence (x :: xs) = case checkBool (r == x) of
      IsTrue same => Fits (Here same)
      IsFalse _ => case occurrence xs of
        Differs e => Differs e
        Fits pos => Fits (There pos)

data Revision = Staying | Writing Snapshot

revision : Part ev -> Revision
revision p = case p.draft of
  Unchanged => Staying
  Restamped s => Writing s
  Drafted _ _ s => Writing s

-- Retention belongs to an installation, not to a database-wide release. Every retained contract belongs to the prior
-- snapshot's accepted set, and either the target keeps its predecessor's contract (adjacent or expand-only retained
-- window), serves that same contract again, or selectively retires its breaking predecessor (`WindowBreakingRetained`)
-- while keeping exactly the surviving lock-compatible earlier contracts `ds`. A fresh installation (or an initial
-- generation with no predecessor) retains none. An unchanged folder keeps its exact committed window even when a
-- neighbour advances.
windowHolds : History Snapshot -> Predecessor -> Digest -> List InstallationContract -> Revision -> Bool
windowHolds _ _ _ [] _ = True
windowHolds Fresh _ _ (_ :: _) _ = False
windowHolds _ (Initial _) _ (_ :: _) _ = False
windowHolds (Installed s) (Following v) own cs rev =
  let prevIds = map contractId (snapshotAccepted s)
      keptIds = map contractId cs in
  case rev of
    Writing next => case snapshotWindow next of
      WindowBreakingRetained n ds =>
        n == v.ordinal
          && not (elem own keptIds)
          && not (elem v.contract keptIds)
          && all (\d => elem d prevIds) keptIds
          && sortBy compareDigest keptIds == ds
      _ =>
        not (elem own keptIds)
          && all (\d => elem d prevIds) keptIds
          && (elem v.contract keptIds || own == (snapshotGeneration s).contract)
    Staying =>
      not (elem own keptIds)
        && all (\d => elem d prevIds) keptIds
        && (elem v.contract keptIds || own == (snapshotGeneration s).contract)

data Window : History Snapshot -> Predecessor -> Digest -> List InstallationContract -> Revision -> Type where
  HeldWindow : (0 ok : windowHolds prior parent own cs rev = True) -> Window prior parent own cs rev

window : (root : RootName) -> (prior : History Snapshot) -> (parent : Predecessor) -> (own : Digest)
      -> (cs : List InstallationContract) -> (rev : Revision) -> Match CoordinationError (Window prior parent own cs rev)
window root prior parent own cs rev = case checkBool (windowHolds prior parent own cs rev) of
  IsTrue ok => Fits (HeldWindow ok)
  IsFalse _ => Differs (RetainedReads root)

survives : Snapshot -> Target ev -> Bool
survives s t =
  let members : List InstallationContract -> List Member
      members = concatMap (forget . contractMembers)
      active = members (t.contract :: t.retained) in
  any (\m => any (\n => n.login == m.login && n.member == m.member) active) (members (snapshotAccepted s))

-- A login bound across the migration reads, through the next generation or through the committed generation the target
-- keeps beside it, everything the committed one read: a kept committed generation (or surviving earlier contract kept
-- in `t.retained`) keeps its reads, their views and their grants installed (Compile.Pipeline's keptOf), so its reads
-- are served while it serves.
data Readers : Bool -> List ReadDependency -> List ReadDependency -> Type where
  Disjoint : (0 none : kept = False) -> Readers kept old new
  Serving : (retained : List ReadDependency) -> (0 preserved : Covers old (new ++ retained)) -> Readers kept old new

readers : (s : Snapshot) -> (t : Target ev) -> (old, new : List ReadDependency) ->
          Match CoordinationError (Readers (survives s t) old new)
readers s t old new = case checkBool (survives s t) of
  IsFalse none => Fits (Disjoint none)
  IsTrue _ =>
    let keepsPrior = not (null t.retained)
        retained = if keepsPrior then old else [] in
    case covers t.root old (new ++ retained) of
      Differs e => Differs e
      Fits prf => Fits (Serving retained prf)

snapshotVersion : Snapshot -> Version
snapshotVersion s = MkVersion (snapshotRoot s) (snapshotGeneration s).ordinal (snapshotGeneration s).contract

-- The generation belongs to the candidate the database checked. A stationary generation cannot change its reads,
-- even when two generations have the same contract id.
data Aligned : Lookup Generation -> History Snapshot -> Target ev -> Generation -> Revision -> Type where
  Begins : (0 start : g.predecessor = Initial r) ->
           (0 written : (snapshotVersion next == versionOf g) = True) ->
           Aligned Missing Fresh t g (Writing next)
  Stays : (0 same : (old == g) = True) ->
          (0 present : (snapshotVersion snap == versionOf old) = True) ->
          Aligned (Found old) (Installed snap) t g Staying
  Advances : (0 present : (snapshotVersion snap == versionOf old) = True) ->
             (0 previous : g.predecessor = Following v) ->
             (0 adjacent : (snapshotVersion snap == v) = True) ->
             (0 written : (snapshotVersion next == versionOf g) = True) ->
             (0 kept : Readers (survives snap t) old.reads g.reads) ->
             Aligned (Found old) (Installed snap) t g (Writing next)

align : (prior : Lookup Generation) -> (h : History Snapshot) -> (t : Target ev) -> (g : Generation) ->
        (rev : Revision) -> Match CoordinationError (Aligned prior h t g rev)
align Missing Fresh t g (Writing next) with (g.predecessor) proof start
  _ | Following _ = Differs (PredecessorMismatch t.root)
  _ | Initial _ = case checkBool (snapshotVersion next == versionOf g) of
    IsFalse _ => Differs (GenerationMismatch t.root)
    IsTrue written => Fits (Begins start written)
align Missing Fresh t _ Staying = Differs (PredecessorMismatch t.root)
align Missing (Installed _) t _ _ = Differs (PredecessorMismatch t.root)
align (Found _) Fresh t _ _ = Differs (PredecessorMismatch t.root)
align (Found old) (Installed s) t g Staying = case checkBool (snapshotVersion s == versionOf old) of
  IsFalse _ => Differs (PredecessorMismatch t.root)
  IsTrue present => case checkBool (old == g) of
    IsFalse _ => Differs (PredecessorMismatch t.root)
    IsTrue same => Fits (Stays same present)
align (Found old) (Installed s) t g (Writing next) with (g.predecessor) proof previous
  _ | Initial _ = Differs (PredecessorMismatch t.root)
  _ | Following v = case checkBool (snapshotVersion s == versionOf old) of
    IsFalse _ => Differs (PredecessorMismatch t.root)
    IsTrue present => case checkBool (snapshotVersion s == v) of
      IsFalse _ => Differs (PredecessorMismatch t.root)
      IsTrue adjacent => case checkBool (snapshotVersion next == versionOf g) of
        IsFalse _ => Differs (GenerationMismatch t.root)
        IsTrue written => case readers s t old.reads g.reads of
          Differs e => Differs e
          Fits kept => Fits (Advances present previous adjacent written kept)

data Bound : Transition -> Part ev -> Type where
  Belongs : (0 found : ownedBy (after tr) p.request.goal.root = Found actual) ->
            (0 checked : (actual == p.generation) = True) ->
            (0 held : Window p.request.prior p.generation.predecessor (contractId p.request.goal.contract) p.request.goal.retained (revision p)) ->
            (0 valid : Aligned (ownedBy (before tr) p.request.goal.root) p.request.prior p.request.goal
                               p.generation (revision p)) -> Bound tr p

bindParts : (tr : Transition) -> (parts : List (Part ev)) -> Match CoordinationError (All (Bound tr) parts)
bindParts _ [] = Fits []
bindParts tr (p :: ps) with (ownedBy (after tr) p.request.goal.root) proof found
  _ | Missing = Differs (GenerationMismatch p.request.goal.root)
  _ | Found g = case checkBool (g == p.generation) of
    IsFalse _ => Differs (GenerationMismatch p.request.goal.root)
    IsTrue checked => case align (ownedBy (before tr) p.request.goal.root) p.request.prior p.request.goal
                                 p.generation (revision p) of
      Differs e => Differs e
      Fits valid => case window p.request.goal.root p.request.prior p.generation.predecessor (contractId p.request.goal.contract) p.request.goal.retained (revision p) of
        Differs e => Differs e
        Fits held => case bindParts tr ps of
          Differs e => Differs e
          Fits rest => Fits (Belongs found checked held valid :: rest)

partRoots : List (Part ev) -> List RootName
partRoots = map (\p => p.request.goal.root)

||| A coordinated migration of one database: the inventory-complete transition, every installation's part (publishers
||| before their readers), and the proof that all their changes, as one transaction, keep locks, views and roles.
||| Built only by `coordinate`.
export
data Coordinated : Inventory -> (0 ev : Evidence) -> Type where
  MkCoordinated : (complete : Complete inv) -> (parts : List (Part ev))
               -> {0 extRoots : List RootName} -> {0 extObjs : List StoredObject}
               -> (0 exact : Roots (extRoots ++ partRoots parts) (after (checkedTransition complete)))
               -> (0 bindings : All (Bound (checkedTransition complete)) parts)
               -> (0 publishes : NonEmpty (publishedParts parts))
               -> (0 ordered : OrdLaws ObjKey Prelude.compare
                                -> Grizzle.Migrate.Sequence.Ordered (storedCatalog (extObjs ++ allPrevious parts)) (allChanges parts) (storedCatalog (extObjs ++ allNext parts)))
               -> (0 ok : Verified (allPrevious parts) (allNext parts) Graph.noRenames (allTransactions parts))
               -> Coordinated inv ev

||| The transition a coordinated migration carries.
export
transition : Coordinated inv ev -> Transition
transition (MkCoordinated c _ _ _ _ _ _) = checkedTransition c

||| Each folder the migration writes, publishers before readers, with its files: a restamp's has none, and an
||| installation that writes nothing has no folder.
export
folders : Coordinated inv ev -> List (RootName, List FolderFile)
folders (MkCoordinated _ parts _ _ _ _ _) = map (\p => (p.request.goal.root, draftFiles p.draft)) (publishedParts parts)

||| Every installation's part, publishers before readers: each one's draft, which writes its folder (or nothing).
export
coordinatedParts : Coordinated inv ev -> List (Part ev)
coordinatedParts (MkCoordinated _ parts _ _ _ _ _) = parts

||| The bundle's one apply order: every installation after each it reads from (each pair publisher, reader), the least
||| root first among the ready, or the cycle. The coordinated migration orders its parts by it, and `grizzle generate`
||| states each installation's position in it in its admin module, which `grizzle migrate` applies the folders in.
export
applyOrder : List RootName -> List (RootName, RootName) -> TopoOrder RootName
applyOrder roots pairs = topoSort (graphFromEdges roots pairs)

-- A drafted part paired with its precomputed `nextObjects`, avoiding repeated `storedOf` rendering across verification.
record PlannedPart (0 ev : Evidence) where
  constructor MkPlannedPart
  part : Part ev
  nextObjs : List StoredObject
  0 nextEq : nextObjs = nextObjects part.request.prior part.request.goal

allNextPlanned : (ps : List (PlannedPart ev)) -> Subset (List StoredObject) (\os => os = allNext (map PlannedPart.part ps))
allNextPlanned [] = Element [] Refl
allNextPlanned (p :: ps) =
  let Element rest restEq = allNextPlanned ps in
  Element (p.nextObjs ++ rest) (cong2 (++) p.nextEq restEq)

0 allTxSingle : (p : Part ev) -> allTransactions [p] = partTransactions p
allTxSingle p with (partTransactions p)
  _ | [] = Refl
  _ | [InOne _ _] = Refl
  _ | [OutsideTx _ _] = Refl
  _ | (InOne cs ok :: y :: rest) = appendNilRightNeutral (InOne cs ok :: y :: rest)
  _ | (OutsideTx c ok :: y :: rest) = appendNilRightNeutral (OutsideTx c ok :: y :: rest)

0 singleVerified : (p : Part ev) -> (plan : NonEmpty (Transaction ev))
                -> (0 ok : Verified (previousObjects p.request.prior) (nextObjects p.request.prior p.request.goal) Graph.noRenames (neToList plan))
                -> (0 txEq : partTransactions p = neToList plan)
                -> Verified (allPrevious [p]) (allNext [p]) Graph.noRenames (allTransactions [p])
singleVerified p plan ok txEq =
  rewrite appendNilRightNeutral (previousObjects p.request.prior) in
  rewrite appendNilRightNeutral (nextObjects p.request.prior p.request.goal) in
  rewrite allTxSingle p in
  rewrite txEq in ok

-- Publishers before readers among local parts: edges from already-installed external publishers are already satisfied.
ordered : List (PlannedPart ev) -> List ReadEdge -> Either CoordinationError (List (PlannedPart ev))
ordered ps edges =
  let byRoot = mapFromList (map (\p => (p.part.request.goal.root, p)) ps)
      localRoots = map (\p => p.part.request.goal.root) ps
      pairs = concatMap (\e => withReadEdge e (\c, p, _, _, _ =>
                if elem p.root localRoots && elem c.root localRoots then [(p.root, c.root)] else [])) edges in
  case applyOrder localRoots pairs of
    Grizzle.Base.Collections.Ordered roots => Right (concatMap (\k => case lookupMap k byRoot of { Found p => [p]; Missing => [] }) roots)
    Cyclic c => Left (ReadCycle c)

-- The generation a draft leaves its installation at: its request's successor when it writes; when it writes nothing,
-- its committed generation (the committed candidate's of its root), once that generation states exactly the
-- publications and reads the current check derives (the successor's, at the committed position and contract): an
-- unchanged folder over changed dependencies is no unchanged generation.
generationOf : List Generation -> (r : Request ev) -> Draft r.prior r.goal -> Either CoordinationError Generation
generationOf held r Unchanged = case findFirst (\g => (versionOf g).root == r.goal.root) held of
  Found g =>
    if ({ predecessor := g.predecessor, contract := g.contract } r.successor) == g then Right g
    else Left (GenerationMismatch r.goal.root)
  Missing => Left (PredecessorMismatch r.goal.root)
generationOf _ r (Restamped _) = Right r.successor
generationOf _ r (Drafted _ _ _) = Right r.successor

-- Every request drafted first, its generation taken from its draft; or every installation's refusals, each under its
-- root, or the first internal error.
partsOf : (0 pg : Pg19Assumed) -> List Generation -> List (Request ev) -> Either CoordinationError (List (PlannedPart ev))
partsOf _ _ [] = Right []
partsOf pg held (r :: rs) =
  let root = r.goal.root in
  case (draftWithNext pg r.prior r.goal r.authorization, partsOf pg held rs) of
    (Internal ice, _) => Left (Fault ice)
    (_, Left (Fault ice)) => Left (Fault ice)
    (Refused fs, Left (Drafts (MkNonEmpty m ms))) => Left (Drafts (MkNonEmpty (root, fs) (m :: ms)))
    (Refused fs, _) => Left (Drafts (MkNonEmpty (root, fs) []))
    (Done _, Left e) => Left e
    (Done (MkPlaced admitted d (Element nextObjs nextEq)), Right ps) =>
      map (\g => MkPlannedPart (MkPart r admitted d g) nextObjs nextEq :: ps) (generationOf held r d)

-- The one transaction verified (none when the parts only restamp); a database whose installations all write nothing
-- has no migration. External publishers' already-installed objects (`extObjs`) stand unchanged before and after the
-- local parts' changes in `Sequencing.sequenced` so cross-installation grants, views and foreign keys resolve their
-- external targets without adding any external object to any local installation's snapshot.
verifiedAll : (0 pg : Pg19Assumed) -> (extRoots : List RootName) -> (extObjs : List StoredObject) -> (c : Complete inv) -> (planned : List (PlannedPart ev)) ->
              (0 exact : Roots (extRoots ++ partRoots (map PlannedPart.part planned)) (after (checkedTransition c))) ->
              (0 bindings : All (Bound (checkedTransition c)) (map PlannedPart.part planned)) -> Either CoordinationError (Coordinated inv ev)
verifiedAll pg extRoots extObjs c planned exact bindings =
  let Element nexts nextsEq = allNextPlanned planned in
  go (map PlannedPart.part planned) (allPrevious (map PlannedPart.part planned)) Refl nexts nextsEq exact bindings
  where
    verifyParts : (ps : List (Part ev)) -> (prevs, nexts : List StoredObject)
               -> (0 prevsEq : prevs = allPrevious ps) -> (0 nextsEq : nexts = allNext ps)
               -> Either CoordinationError (Subset () (\_ => Verified (allPrevious ps) (allNext ps) Graph.noRenames (allTransactions ps)))
    verifyParts [MkPart req admitted (Drafted plan ok next) gen] _ _ _ _ =
      Right (Element () (singleVerified (MkPart req admitted (Drafted plan ok next) gen) plan ok Refl))
    verifyParts ps prevs nexts prevsEq nextsEq =
      case decideMigration (axiomHolds pg AxDdlLockTable) prevs nexts Graph.noRenames (allTransactions ps) of
        MigrationPasses ok => Right (Element () (rewrite sym prevsEq in rewrite sym nextsEq in ok))
        LocksRejected us => Left (Locks us)
        ViewsRejected v => Left (Views v)
        RolesRejected r => Left (Roles r)

    go : (parts : List (Part ev)) -> (prevs : List StoredObject) -> (0 prevsEq : prevs = allPrevious parts)
      -> (nexts : List StoredObject) -> (0 nextsEq : nexts = allNext parts)
      -> (0 exact : Roots (extRoots ++ partRoots parts) (after (checkedTransition c)))
      -> (0 bindings : All (Bound (checkedTransition c)) parts)
      -> Either CoordinationError (Coordinated inv ev)
    go parts prevs prevsEq nexts nextsEq exact bindings with (publishedParts parts) proof written
      _ | [] = Left (NothingToApply (partVerdicts parts))
      _ | (_ :: _) =
        case sequenced (extObjs ++ prevs) (extObjs ++ nexts) (allChanges parts) of
          EffectsOutOfOrder u => Left (OutOfOrder u)
          EffectsInOrder ordered =>
            case verifyParts parts prevs nexts prevsEq nextsEq of
              Left err => Left err
              Right (Element () ok) =>
                Right (MkCoordinated {extRoots} {extObjs} c parts exact bindings (rewrite written in IsNonEmpty)
                        (rewrite sym prevsEq in rewrite sym nextsEq in ordered) ok)

||| A coordinated migration of local installations beside already-installed external publishers (`extGens`, stationary
||| generations supplying published offers, and `extObjs`, their standing schemas/source views/base tables for
||| `Sequencing.sequenced`). `inv.installed` must include the external roots alongside installed local roots.
export
coordinateWithExternal : (0 pg : Pg19Assumed) -> (extGens : List Generation) -> (extObjs : List StoredObject)
                      -> (inv : Inventory) -> (committed : List Generation) -> List (Request ev)
                      -> Either CoordinationError (Coordinated inv ev)
coordinateWithExternal pg extGens extObjs inv held rs = do
  committed <- either (Left . Installations) Right (admit (extGens ++ held))
  traverse_ (\r => let g = (versionOf r.successor).root in
                     if g == r.goal.root then Right () else Left (RootMismatch g r.goal.root)) rs
  drafted <- partsOf pg held rs
  c <- either (Left . Installations) Right (checkInventory inv committed (extGens ++ map (\p => p.part.generation) drafted))
  planned <- ordered drafted (readDependencies (after (checkedTransition c)))
  let extRoots = map (\g => (versionOf g).root) extGens
  case checkRoots (extRoots ++ partRoots (map PlannedPart.part planned)) (after (checkedTransition c)) of
    No _ => Left (Installations (TargetRootsDiffer (inv.installed ++ inv.fresh) (extRoots ++ partRoots (map PlannedPart.part planned))))
    Yes exact => case bindParts (checkedTransition c) (map PlannedPart.part planned) of
      Differs e => Left e
      Fits bindings => verifiedAll pg extRoots extObjs c planned exact bindings

||| A coordinated migration of one database with no external publishers.
export
coordinate : (0 pg : Pg19Assumed) -> (inv : Inventory) -> (committed : List Generation) -> List (Request ev)
          -> Either CoordinationError (Coordinated inv ev)
coordinate pg = coordinateWithExternal pg [] []
