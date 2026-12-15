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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
import Data.List1
import Decidable.Equality
=======
import Data.List.Quantifiers
import Data.List
import Data.List1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List.Quantifiers
import Data.List
import Data.List1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List.Quantifiers
import Data.List
import Data.List1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List.Quantifiers
import Data.List
import Data.List1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Ddl.Key
import Grizzle.Migrate.Kinds
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Migrate.ViewIdentity
import Grizzle.Migrate.RoleCatalog
import Grizzle.Migrate.Verified
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| One installation's part of a coordinated migration: its request, its own draft, and the generation the draft leaves
||| it at (its request's successor when the draft writes, its committed generation when it does not).
public export
record Part (0 ev : Evidence) where
  constructor MkPart
  request    : Request ev
  draft      : Draft request.prior request.goal
  generation : Generation

||| The changes a part contributes to the one transaction (none for a part that writes no folder).
public export
partChanges : Part ev -> List (DdlChange ev)
partChanges p = case p.draft of
  Drafted plan _ _ _ => neToList plan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => []

||| Every installation's previous objects, and their next ones, in the parts' order.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Why a coordinated migration is refused: the installations do not form a valid transition (a reader's read no longer
||| resolves against its publisher's next publications, a root missing or repeated, a successor not adjacent), an
||| installation's own draft is refused, or the one transaction does not verify.
public export
data CoordinationError : Type where
  Installations : InstallationError -> CoordinationError
  ||| Readers and publishers form a cycle: no order puts every publisher before its readers.
  ReadCycle     : NonEmpty RootName -> CoordinationError
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Each installation's own draft refused, under its root.
  Drafts        : NonEmpty (RootName, NonEmpty Refusal) -> CoordinationError
  Locks         : NonEmpty Unsafety -> CoordinationError
  ||| The parts' changes, in the one transaction's order, do not step every installation's previous catalog to its
  ||| next one in dependency order (Migrate.Sequencing): the drafter's own fault.
  OutOfOrder    : Unsequenced ObjKey -> CoordinationError
  Views         : ViewFailure -> CoordinationError
  Roles         : RoleFault -> CoordinationError
  ||| No installation writes a folder: nothing it installs or serves changes.
  NothingToApply : CoordinationError
  ||| A request's drafted snapshot is not the generation it states: another installation contract than its target
  ||| serves, or another position than one past its committed snapshot.
  GenerationMismatch : (root : RootName) -> CoordinationError
  ||| A request's committed snapshot is not its generation's predecessor (another ordinal or contract, or a fresh
  ||| installation where its generation follows one), nor, for a part that writes nothing, the generation itself.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  PredecessorMismatch : (root : RootName) -> CoordinationError
  ||| A login keeps its binding (a member of its committed contract still accepted) while its next generation no longer
  ||| reads all its committed reads (a kept old reader would lose a grant), or the request keeps a contract other than
  ||| its committed generation's, whose reads the database no longer states.
  RetainedReads : (root : RootName) -> CoordinationError
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Fault         : Ice -> CoordinationError

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- Retention belongs to an installation, not to a database-wide release. A new folder can keep only its
-- predecessor. An unchanged folder keeps its exact committed window even when a neighbour advances.
data Window : Predecessor -> List InstallationContract -> Type where
  Current : Window parent []
  Beside : (0 prior : (contractId c == v.contract) = True) -> Window (Following v) [c]

window : (root : RootName) -> (h : Predecessor) -> (cs : List InstallationContract) ->
         Match CoordinationError (Window h cs)
window _ _ [] = Fits Current
window root (Initial _) (_ :: _) = Differs (RetainedReads root)
window root (Following v) [c] = case checkBool (contractId c == v.contract) of
  IsTrue prior => Fits (Beside prior)
  IsFalse _ => Differs (RetainedReads root)
window root (Following _) (_ :: _ :: _) = Differs (RetainedReads root)

survives : Snapshot -> Target ev -> Bool
survives s t =
  let members : List InstallationContract -> List Member
      members = concatMap (forget . contractMembers)
      active = members (t.contract :: t.retained) in
  any (\m => any (\n => n.login == m.login && n.member == m.member) active) (members (snapshotAccepted s))

data Readers : Bool -> List ReadDependency -> List ReadDependency -> Type where
  Disjoint : (0 none : kept = False) -> Readers kept old new
  Serving : (0 preserved : Covers old new) -> Readers kept old new

readers : (s : Snapshot) -> (t : Target ev) -> (old, new : List ReadDependency) ->
          Match CoordinationError (Readers (survives s t) old new)
readers s t old new = case checkBool (survives s t) of
  IsFalse none => Fits (Disjoint none)
  IsTrue _ => case covers t.root old new of
    Differs e => Differs e
    Fits prf => Fits (Serving prf)

data Revision = Staying | Writing Snapshot

revision : Part ev -> Revision
revision p = case p.draft of
  Unchanged => Staying
  Restamped s => Writing s
  Drafted _ _ _ s => Writing s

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
            (0 held : Window p.generation.predecessor p.request.goal.retained) ->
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
      Fits valid => case window p.request.goal.root p.generation.predecessor p.request.goal.retained of
        Differs e => Differs e
        Fits held => case bindParts tr ps of
          Differs e => Differs e
          Fits rest => Fits (Belongs found checked held valid :: rest)

partRoots : List (Part ev) -> List RootName
partRoots = map (\p => p.request.goal.root)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A coordinated migration of one database: the inventory-complete transition, every installation's part (publishers
||| before their readers), and the proof that all their changes, as one transaction, keep locks, views and roles.
||| Built only by `coordinate`.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Coordinated : Inventory -> (0 ev : Evidence) -> Type where
  MkCoordinated : (complete : Complete inv) -> (parts : List (Part ev))
               -> (0 exact : Roots (partRoots parts) (after (checkedTransition complete)))
               -> (0 bindings : All (Bound (checkedTransition complete)) parts)
               -> (0 publishes : NonEmpty (publishedParts parts))
               -> (0 inTx : All RunsInTransaction (allChanges parts))
               -> (0 ordered : OrdLaws ObjKey Prelude.compare
                                -> Grizzle.Migrate.Sequence.Ordered (storedCatalog (allPrevious parts)) (allChanges parts) (storedCatalog (allNext parts)))
               -> (0 ok : Verified (allPrevious parts) (allNext parts) Graph.noRenames (oneTransaction (allChanges parts) inTx))
               -> Coordinated inv ev

||| The transition a coordinated migration carries.
export
transition : Coordinated inv ev -> Transition
transition (MkCoordinated c _ _ _ _ _ _ _) = checkedTransition c

||| Each folder the migration writes, publishers before readers, with its files: a restamp's has none, and an
||| installation that writes nothing has no folder.
export
folders : Coordinated inv ev -> List (RootName, List FolderFile)
folders (MkCoordinated _ parts _ _ _ _ _ _) = map (\p => (p.request.goal.root, draftFiles p.draft)) (publishedParts parts)

||| Every installation's part, publishers before readers: each one's draft, which writes its folder (or nothing).
export
coordinatedParts : Coordinated inv ev -> List (Part ev)
coordinatedParts (MkCoordinated _ parts _ _ _ _ _ _) = parts

||| The bundle's one apply order: every installation after each it reads from (each pair publisher, reader), the least
||| root first among the ready, or the cycle. The coordinated migration orders its parts by it, and `grizzle generate`
||| states each installation's position in it in its admin module, which `grizzle migrate` applies the folders in.
export
applyOrder : List RootName -> List (RootName, RootName) -> TopoOrder RootName
applyOrder roots pairs = topoSort (graphFromEdges roots pairs)

-- Publishers before readers: the target candidate's read edges in applyOrder, or the cycle.
ordered : List (Part ev) -> List ReadEdge -> Either CoordinationError (List (Part ev))
ordered ps edges =
  let byRoot = mapFromList (map (\p => (p.request.goal.root, p)) ps)
      pairs = map (\e => withReadEdge e (\c, p, _, _, _, _ => (p.root, c.root))) edges in
  case applyOrder (map (\p => p.request.goal.root) ps) pairs of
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
generationOf _ r (Drafted _ _ _ _) = Right r.successor

-- Every request drafted first, its generation taken from its draft; or every installation's refusals, each under its
-- root, or the first internal error.
partsOf : (0 pg : Pg19Assumed) -> List Generation -> List (Request ev) -> Either CoordinationError (List (Part ev))
partsOf _ _ [] = Right []
partsOf pg held (r :: rs) =
  let root = r.goal.root in
  case (draft pg r.prior r.goal r.authorization, partsOf pg held rs) of
    (Internal ice, _) => Left (Fault ice)
    (_, Left (Fault ice)) => Left (Fault ice)
    (Refused fs, Left (Drafts (MkNonEmpty m ms))) => Left (Drafts (MkNonEmpty (root, fs) (m :: ms)))
    (Refused fs, _) => Left (Drafts (MkNonEmpty (root, fs) []))
    (Done _, Left e) => Left e
    (Done d, Right ps) => map (\g => MkPart r d g :: ps) (generationOf held r d)

-- The one transaction verified (none when the parts only restamp); a database whose installations all write nothing
-- has no migration.
verifiedAll : (0 pg : Pg19Assumed) -> (c : Complete inv) -> (parts : List (Part ev)) ->
              (0 exact : Roots (partRoots parts) (after (checkedTransition c))) ->
              (0 bindings : All (Bound (checkedTransition c)) parts) -> Either CoordinationError (Coordinated inv ev)
verifiedAll pg c parts exact bindings with (publishedParts parts) proof written
  _ | [] = Left NothingToApply
  _ | (_ :: _) = case sequenced (allPrevious parts) (allNext parts) (allChanges parts) of
     EffectsOutOfOrder u => Left (OutOfOrder u)
     EffectsInOrder ordered =>
       case decideMigration (axiomHolds pg AxDdlLockTable) (allPrevious parts) (allNext parts) Graph.noRenames (oneTransaction (allChanges parts) (allInTransaction (allChanges parts))) of
        MigrationPasses ok => Right (MkCoordinated c parts exact bindings (rewrite written in IsNonEmpty) (allInTransaction (allChanges parts)) ordered ok)
        LocksRejected us => Left (Locks us)
        ViewsRejected v => Left (Views v)
        RolesRejected r => Left (Roles r)

||| A coordinated migration of one database, or why it is refused: every installation's committed generation (none for
||| a fresh database), admitted here as the committed candidate, which each request's committed snapshot must match, the
||| inventory the database supplies, and every installation's request (each installed root and each declared addition
||| once). Each installation drafts its part first, which decides its generation (its successor when the draft writes,
||| its committed one when it does not); the parts' generations are admitted and checked as the transition from the
||| committed candidate, which re-resolves every reader's reads against the next publications; each part is bound to
||| that transition (its window, its alignment with its committed generation); then all the parts' changes, publishers
||| first, are verified as one transaction.
export
coordinate : (0 pg : Pg19Assumed) -> (inv : Inventory) -> (committed : List Generation) -> List (Request ev)
          -> Either CoordinationError (Coordinated inv ev)
coordinate pg inv held rs = do
  committed <- either (Left . Installations) Right (admit held)
  traverse_ (\r => let g = (versionOf r.successor).root in
                     if g == r.goal.root then Right () else Left (RootMismatch g r.goal.root)) rs
  drafted <- partsOf pg held rs
  c <- either (Left . Installations) Right (checkInventory inv committed (map (.generation) drafted))
  parts <- ordered drafted (readDependencies (after (checkedTransition c)))
  case checkRoots (partRoots parts) (after (checkedTransition c)) of
    No _ => Left (Installations (TargetRootsDiffer (inv.installed ++ inv.fresh) (partRoots parts)))
    Yes exact => case bindParts (checkedTransition c) parts of
      Differs e => Left e
      Fits bindings => verifiedAll pg c parts exact bindings
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
