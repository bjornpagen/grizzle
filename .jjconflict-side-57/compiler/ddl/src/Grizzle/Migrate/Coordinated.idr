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

import Data.List
import Data.List1
import Decidable.Equality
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
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.ViewIdentity
import Grizzle.Migrate.RoleCatalog
import Grizzle.Migrate.Verified
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft

%default total

||| One installation's request: its committed history, its next generation (derived from its checked reads and
||| publications), the objects its accepted schema installs, and the author's authorization for it.
public export
record Request (0 lockEv : DeclPath -> List LockKey -> Type) where
  constructor MkRequest
  prior         : Previous
  generation    : Generation
  goal          : Target lockEv
  authorization : MigrationAuth

||| One installation's part of a coordinated migration: its request and its own draft.
public export
record Part (0 lockEv : DeclPath -> List LockKey -> Type) where
  constructor MkPart
  request : Request lockEv
  draft   : Draft request.prior request.goal

||| The changes a part contributes to the one transaction (none for a part that writes no folder).
public export
partChanges : Part lockEv -> List (DdlChange lockEv)
partChanges p = case p.draft of
  Drafted plan _ _ => neToList plan
  _ => []

||| Every installation's previous objects, and their next ones, in the parts' order.
public export
allPrevious : List (Part lockEv) -> List StoredObject
allPrevious = concatMap (\p => previousObjects p.request.prior)

public export
allNext : List (Part lockEv) -> List StoredObject
allNext = concatMap (\p => nextObjects p.request.prior p.request.goal)

public export
allChanges : List (Part lockEv) -> List (DdlChange lockEv)
allChanges = concatMap partChanges

-- A new snapshot is a generation even when its folder has no SQL files.
writes : Part lockEv -> Bool
writes p = case p.draft of
  Unchanged => False
  _ => True

publishedParts : List (Part lockEv) -> List (Part lockEv)
publishedParts = filter writes

-- The folder transaction can publish only snapshots. Its DDL trace is then empty.
transactions : List (DdlChange lockEv) -> List (Transaction lockEv)
transactions [] = []
transactions (x :: xs) = [InOne (MkNonEmpty x xs)]

-- Read the snapshots of the actual drafts, including those with no DDL. A root in the
-- committed inventory cannot start with empty history, and a fresh one cannot supply history.
priorRoots : List (Part lockEv) -> List RootName
priorRoots = concatMap (\p => case p.request.prior of
  FreshInstallation => []
  Installed s => [snapshotRoot s])

names : List RootName -> List String
names rs = map userNameText (sort rs)

folderRoots : List (Part lockEv) -> List RootName
folderRoots = map (\p => p.request.goal.root) . publishedParts

||| Why a coordinated migration is refused: the installations do not form a valid transition (a reader's read no longer
||| resolves against its publisher's next publications, a root missing or repeated, a successor not adjacent), an
||| installation's own draft is refused, or the one transaction does not verify.
public export
data CoordinationError : Type where
  Installations : InstallationError -> CoordinationError
  ||| Readers and publishers form a cycle: no order puts every publisher before its readers.
  ReadCycle     : NonEmpty RootName -> CoordinationError
  Drafts        : NonEmpty Refusal -> CoordinationError
  Locks         : NonEmpty Unsafety -> CoordinationError
  Views         : ViewFailure -> CoordinationError
  Roles         : RoleFault -> CoordinationError
  ||| Every installation keeps its current snapshot.
  NothingToApply : CoordinationError
  ||| A request's generation names another installation than its target.
  RootMismatch  : (generation : RootName) -> (target : RootName) -> CoordinationError
  ||| Only an advancing generation writes a folder, including a restamp with no SQL.
  FolderMismatch : (advancing, drafted : List RootName) -> CoordinationError
  ||| A request's drafted snapshot is not the generation it states: another installation contract than its target
  ||| serves, or another position than one past its committed snapshot.
  GenerationMismatch : (root : RootName) -> CoordinationError
  ||| A request's committed snapshot is not its root's committed generation, nor its generation's predecessor (or, for
  ||| a part that writes nothing, the generation itself).
  PredecessorMismatch : (root : RootName) -> CoordinationError
  ||| A login keeps its binding (a member of its committed contract still accepted) while its next generation no longer
  ||| reads all its committed reads (a kept old reader would lose a grant), or the request keeps a contract other than
  ||| its committed generation's, whose reads the database no longer states.
  RetainedReads : (root : RootName) -> CoordinationError
  Fault         : Ice -> CoordinationError

||| A coordinated migration of one database: the inventory-complete transition, every installation's part (publishers
||| before their readers), and the proof that all their changes, as one transaction, keep locks, views and roles.
||| Built only by `coordinate`.
export
data Coordinated : Inventory -> (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  MkCoordinated : (complete : Complete inv) -> (parts : List (Part lockEv))
               -> (0 histories : names inv.installed = names (priorRoots parts))
               -> (0 advances : names (advancingRoots (checkedTransition complete)) = names (folderRoots parts))
               -> (0 changed : Data.List.NonEmpty (publishedParts parts))
               -> (0 ok : Verified (allPrevious parts) (allNext parts) Graph.noRenames (transactions (allChanges parts)))
               -> Coordinated inv lockEv

||| The transition a coordinated migration carries.
export
transition : Coordinated inv lockEv -> Transition
transition (MkCoordinated c _ _ _ _ _) = checkedTransition c

||| Published folders in dependency order. A restamp has no files. An unchanged root has no folder.
export
folders : Coordinated inv lockEv -> List (RootName, List FolderFile)
folders (MkCoordinated _ parts _ _ _ _) = map (\p => (p.request.goal.root, draftFiles p.draft)) (publishedParts parts)

-- Publishers before readers: the order of the target candidate's read edges (publisher -> reader), least root first
-- among the ready, or the cycle.
ordered : List (Request lockEv) -> List ReadEdge -> Either CoordinationError (List (Request lockEv))
ordered rs edges =
  let byRoot = mapFromList (map (\r => (r.goal.root, r)) rs)
      pairs = map (\e => withReadEdge e (\c, p, _, _, _ => (p.root, c.root))) edges in
  case topoSort (graphFromEdges (map (\r => r.goal.root) rs) pairs) of
    Ordered roots => Right (concatMap (\k => case lookupMap k byRoot of { Found r => [r]; Missing => [] }) roots)
    Cyclic c => Left (ReadCycle c)

-- A snapshot's own version: its installation, its generation's ordinal and contract.
snapshotVersion : Snapshot -> Version
snapshotVersion s = MkVersion (snapshotRoot s) (snapshotGeneration s).ordinal (snapshotGeneration s).contract

-- A part's draft is exactly its request's generation, from exactly its installation's committed one: its committed
-- snapshot is the committed generations' version of its root (fresh where they hold none); a part that writes a
-- folder follows that snapshot (a fresh one starts its installation) and its next snapshot is the generation, contract
-- and ordinal; a part that writes nothing stays at its committed snapshot, which is the generation itself.
fits : List Generation -> Part lockEv -> Either CoordinationError ()
fits committed p =
  let r = p.request
      v = versionOf r.generation
      root = r.goal.root
      held = findFirst (\g => (versionOf g).root == root) committed
      atCommitted = case (r.prior, held) of
        (FreshInstallation, Missing) => True
        (Installed s, Found g) => snapshotVersion s == versionOf g
        _ => False
      next = \s => if snapshotVersion s == v then Right () else Left (GenerationMismatch root)
      follows = case (r.prior, r.generation.predecessor) of
        (FreshInstallation, Initial _) => True
        (Installed s, Following w) => snapshotVersion s == w
        _ => False in
  if not atCommitted then Left (PredecessorMismatch root) else
  case p.draft of
    Unchanged => case r.prior of
      Installed s => if snapshotVersion s == v then Right () else Left (PredecessorMismatch root)
      FreshInstallation => Left (PredecessorMismatch root)
    Restamped s => if follows then next s else Left (PredecessorMismatch root)
    Drafted _ _ s => if follows then next s else Left (PredecessorMismatch root)

-- One read dependency stated exactly as another: its publisher, and the projection's recipient, principal, policy
-- digest, heading and keys.
sameDependency : ReadDependency -> ReadDependency -> Bool
sameDependency (Reads p (Requires r w d h k ks)) (Reads p2 (Requires r2 w2 d2 h2 k2 ks2)) =
  p == p2 && r == r2 && w == w2 && d == d2 && h == h2 && samePrimary k k2 && ks == ks2
  where
    samePrimary : Lookup (NonEmpty Nat) -> Lookup (NonEmpty Nat) -> Bool
    samePrimary (Found a) (Found b) = a == b
    samePrimary Missing Missing = True
    samePrimary _ _ = False

-- A login keeps its binding across the migration when a member of any contract the committed snapshot accepts (its
-- login and member; every one of them holds its reads among the committed generation's, by this check at each
-- adjacent transition) is still accepted after it, in the part's own contract or a retained one. Its committed reads must then stand in the
-- next generation's own reads, exactly, so the next checked database grants every one of them: a reader kept serving
-- never loses a grant its reads need. A retained contract other than the committed generation's is refused: the
-- database no longer states its reads.
overlap : List Generation -> Part lockEv -> Either CoordinationError ()
overlap committed p =
  let r = p.request
      root = r.goal.root
      own = contractId r.goal.contract
      nextMembers = concatMap (forget . contractMembers) (r.goal.contract :: r.goal.retained) in
  case r.prior of
    FreshInstallation => Right ()
    Installed s =>
      let v = snapshotVersion s
          oldMembers = concatMap (forget . contractMembers) (snapshotAccepted s)
          survives = any (\m => any (\n => n.login == m.login && n.member == m.member) nextMembers) oldMembers
          foreign = any (\c => c /= own && c /= v.contract) (map contractId r.goal.retained) in
      if foreign then Left (RetainedReads root) else
      if not survives then Right () else
      case findFirst (\g => (versionOf g).root == root) committed of
        Missing => Left (RetainedReads root)
        Found g => if all (\old => any (sameDependency old) r.generation.reads) g.reads then Right () else Left (RetainedReads root)

drafted : (0 pg : Pg19Assumed) -> Request lockEv -> Outcome (Part lockEv)
drafted pg r = mapOutcome (MkPart r) (draft pg r.prior r.goal r.authorization)

-- Every part, or every installation's refusals.
partsOf : (0 pg : Pg19Assumed) -> List (Request lockEv) -> Either CoordinationError (List (Part lockEv))
partsOf pg rs = case gatherAll (drafted pg) rs of
  Done ps => Right ps
  Refused fs => Left (Drafts fs)
  Internal ice => Left (Fault ice)

-- Verify all parts together, including unchanged roots, even when only snapshots change.
verifiedAll : (0 pg : Pg19Assumed) -> (c : Complete inv) -> (parts : List (Part lockEv)) ->
              (0 histories : names inv.installed = names (priorRoots parts)) ->
              (0 advances : names (advancingRoots (checkedTransition c)) = names (folderRoots parts)) ->
              Either CoordinationError (Coordinated inv lockEv)
verifiedAll pg c parts histories advances with (publishedParts parts) proof written
  _ | [] = Left NothingToApply
  _ | (_ :: _) =
    case decideMigration (axiomHolds pg AxDdlLockTable) (allPrevious parts) (allNext parts) Graph.noRenames (transactions (allChanges parts)) of
      MigrationPasses ok => Right (MkCoordinated c parts histories (rewrite written in advances) (rewrite written in IsNonEmpty) ok)
      LocksRejected us => Left (Locks us)
      ViewsRejected v => Left (Views v)
      RolesRejected r => Left (Roles r)

||| A coordinated migration of one database, or why it is refused: every installation's committed generation (none for
||| a fresh database), admitted here as the committed candidate, which each request's committed snapshot must match, the
||| inventory the database supplies, and every
||| installation's request (each installed root and each declared addition once). The requests' generations are
||| admitted and checked as the transition from the committed candidate, which re-resolves every reader's reads against
||| the next publications; then each installation drafts its part, and all the parts' changes, publishers first, are
||| verified as one transaction.
export
coordinate : (0 pg : Pg19Assumed) -> (inv : Inventory) -> (committed : List Generation) -> List (Request lockEv)
          -> Either CoordinationError (Coordinated inv lockEv)
coordinate pg inv held rs = do
  committed <- either (Left . Installations) Right (admit held)
  traverse_ (\r => let g = (versionOf r.generation).root in
                     if g == r.goal.root then Right () else Left (RootMismatch g r.goal.root)) rs
  c <- either (Left . Installations) Right (checkInventory inv committed (map (.generation) rs))
  order <- ordered rs (readDependencies (after (checkedTransition c)))
  parts <- partsOf pg order
  case decEq (names inv.installed) (names (priorRoots parts)) of
    No _ => Left (Installations (InstalledRootsDiffer inv.installed (priorRoots parts)))
    Yes histories => case decEq (names (advancingRoots (checkedTransition c))) (names (folderRoots parts)) of
      No _ => Left (FolderMismatch (advancingRoots (checkedTransition c)) (folderRoots parts))
      Yes advances => do
        traverse_ (fits held) parts
        traverse_ (overlap held) parts
        verifiedAll pg c parts histories advances
