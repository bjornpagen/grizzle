||| `grizzle migrate new`'s drafter: an installation's next migration folder and snapshot, from its committed snapshot
||| (or none, a fresh installation) and the objects its accepted schema installs.
|||
||| A folder is one transaction whenever PostgreSQL can execute every change online in one transaction, or a verified
||| sequence of transactions when online safety requires separate boundaries (`CREATE/DROP INDEX CONCURRENTLY` outside a
||| transaction block with `-- grizzle: no-transaction`, or `ADD CONSTRAINT ... FOREIGN KEY ... NOT VALID` followed by
||| `VALIDATE CONSTRAINT` in a subsequent transaction with `-- grizzle: new-transaction` so `ShareRowExclusiveLock` is
||| released before the validating scan, or row-touching statements — `CheckLaw`, `FilledBy` scanning existing tables,
||| and `CallProgram` — separated from catalog-only traffic-stopping DDL on existing relations such as empty-child FKs,
||| `CREATE POLICY` / `ENABLE ROW LEVEL SECURITY`, `DropConstraint`, `ReplaceView`, and traffic-stopping drops). What
||| `Drafted` holds (`NonEmpty (Transaction ev)`) is literally what `Migrate.Verified` proves
||| (the lock gate, the views' identity and the roles, against the previous and next snapshots) and what `draftFiles`
||| prints. Its order is derived, never chosen per case: online indexes on live tables, online two-step foreign keys on
||| live tables, every creation each after what its CREATE resolves, in-place alters, data steps and law checks, then
||| every drop, dependents first (an index or foreign key of a dropped table goes with its table). A change that still
||| fails the lock gate is refused where the gate finds it, typed.
|||
||| A table the committed snapshot holds and the next does not loses its rows: it is dropped only when the author's
||| authorization names it (`--drop`, GZ1001 otherwise), and an authorization entry the plan never uses is refused.
||| Not drafted yet, each refused GZ0090 where it stands, never guessed: an object changed under its own key (a table gaining a
||| column, a retyped domain), an object replaced under its key by one of another kind, a rename, and a drop that a
||| content-addressed object the installation keeps for `grizzle gc` still depends on. A content-addressed object the
||| next schema no longer names stays installed until `grizzle gc`, so the next snapshot keeps it.
module Grizzle.Migrate.Draft

import Decidable.Equality
import Data.List
import Data.List1
import Data.List.Quantifiers
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Law
import Grizzle.Sql.Print
import Grizzle.Ddl.Outcomes
import public Grizzle.Ddl.Snapshot
import public Grizzle.Desc.Ast
import public Grizzle.Desc.History
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Verified
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Sequence
import Grizzle.Migrate.Sequencing
import Grizzle.Migrate.Steps

%default total

-- The inputs --------------------------------------------------------------------------------------------------------

||| What the accepted schema compiles to: the installation's root, the description it was compiled from, the plan-advice
||| mode, its installation contract (every login's member), the committed generation's contract when it serves another
||| one (the predecessor its draft keeps adjacent or retires: Migrate.Draft.place; Migrate.Coordinated reads it as its
||| window), every object it installs, its program catalogue, the lock plan proved for it (Analysis.Robust), the
||| committed generation's plan and object keys (`Committed`, for skew-window object release), its codebook (the checked
||| installation's), and the laws no FOREIGN KEY checks that the target and the committed generation hold
||| (Lower.LawCheck).
public export
data Committed : Type where
  NothingCommitted : Committed
  ||| The committed generation's plan, and the keys of the objects it states itself (its own target's, never those it
  ||| only kept), so the window keeps exactly one generation's content-addressed objects.
  ||| `readByOthers`: the keys other installations' committed objects depend on (a publisher's source views their barrier
  ||| views read), which this installation never releases while they are read.
  ||| `earlierRecorded`: recorded lock plans of earlier accepted generations (chain ancestors and immediate predecessor),
  ||| keyed by contract digest, so a breaking retirement of the committed generation keeps every earlier accepted
  ||| contract formally proved lock-compatible (`checkAcross == RunsTogether`) while retiring any conflicting or unproved
  ||| one.
  CommittedPlan : (cat : Catalogue) -> RobustPlan cat -> (named : List ObjKey) -> (readByOthers : List ObjKey)
               -> (earlierRecorded : TotalMap Digest RecordedGeneration) -> Committed

public export
record Target (0 ev : Evidence) where
  constructor MkTarget
  root        : RootName
  description : SemanticDesc
  adviceMode  : AdviceMode
  contract    : InstallationContract
  retained    : List InstallationContract
  objects     : List (DbObject ev)
  catalogue   : Catalogue
  locks       : RobustPlan catalogue
  committed   : Committed
  codebook    : Codebook
  ||| The laws no FOREIGN KEY checks that the target holds (Lower.LawCheck), and the ones the committed generation held:
  ||| a law the target holds and the committed generation did not (by its name and its query) is checked over the rows
  ||| the folder's tables hold (Ddl.Alter CheckLaw).
  laws        : List LawCheck
  heldLaws    : List LawCheck

||| The schema's own objects (Ddl.Objects) as the objects an installation holds: its schemas, domains, tables, foreign
||| keys and indexes.
export
schemaDbObjects : SchemaObjects -> List (DbObject ev)
schemaDbObjects s =
  map DbSchema s.schemas ++ map DbDomain s.domains ++ map sumDbObject s.sums ++ map DbTable s.tables
    ++ map DbForeignKey s.foreignKeys ++ map DbIndex s.indexes

-- The draft ---------------------------------------------------------------------------------------------------------

||| One file of a migration folder: its name (one path segment) and its statements' text. Made only by printing a
||| drafted plan (`draftFiles`).
export
record FolderFile where
  constructor MkFolderFile
  fileName : String
  fileText : String

||| A folder file's name.
export
folderFileName : FolderFile -> String
folderFileName = fileName

||| A folder file's text.
export
folderFileText : FolderFile -> String
folderFileText = fileText

||| The objects the previous snapshot holds.
public export
previousObjects : History Snapshot -> List StoredObject
previousObjects Fresh = []
previousObjects (Installed s) = snapshotObjects s

||| Whether an object confers authority: a grant or a role membership. Revocation is atomic with the change that
||| revokes it (Bjorn, ruling 2): an authority object the target no longer holds is dropped in the migration's own
||| transaction, never left for `grizzle gc`, even when it is attached to a content-addressed object that is.
public export
confersAuthority : StoredObject -> Bool
confersAuthority o = case o.kind of
  KGrant      => True
  KMembership => True
  _           => False

-- The previous snapshot's content-addressed objects the target no longer names.
unnamed : History Snapshot -> List StoredObject -> List StoredObject
unnamed prior next =
  let names = mapFromList (map (\o => (o.key, ())) next) in
  filter (\o => not (memberMap o.key names)) (contentObjects (previousObjects prior))

||| The previous snapshot's content-addressed objects the target no longer names, kept installed for `grizzle gc`:
||| every one but an authority object, which is revoked at once (`revokedOf`).
export
retainedOf : History Snapshot -> List StoredObject -> List StoredObject
retainedOf prior next = filter (not . confersAuthority) (unnamed prior next)

||| The authority objects the target no longer names: revoked in the migration's own transaction.
export
revokedOf : History Snapshot -> List StoredObject -> List StoredObject
revokedOf prior next = filter confersAuthority (unnamed prior next)

||| The target's objects, each key once: equal objects two producers state (one reader's grant of a column two of its
||| bindings read, a column a policy lists twice) are one object, the first. Two different objects under one key are
||| no target (`conflictingKeys`, refused before anything is drafted).
export
targetObjects : Target ev -> List (DbObject ev)
targetObjects goal = go (sortBy (\a, b => compare (objKey a) (objKey b)) goal.objects)
  where
    go : List (DbObject ev) -> List (DbObject ev)
    go (a :: b :: rest) = if objKey a == objKey b then go (a :: rest) else a :: go (b :: rest)
    go xs = xs

||| The keys under which the target states two objects that are not the same object (their stored forms differ in any
||| member: Eq StoredObject).
export
conflictingKeys : Target ev -> List ObjKey
conflictingKeys goal = go (sortBy (\a, b => compare a.key b.key) (map storedOf goal.objects))
  where
    go : List StoredObject -> List ObjKey
    go (a :: b :: rest) =
      if a.key == b.key then (if a == b then go (a :: rest) else a.key :: go (b :: rest))
      else go (b :: rest)
    go _ = []

-- The keys the window keeps: the committed generation's own objects, when the target keeps it serving beside.
keptKeys : Target ev -> List ObjKey
keptKeys goal = case (goal.retained, goal.committed) of
  (_ :: _, CommittedPlan _ _ named others _) => named ++ others
  (_, CommittedPlan _ _ _ others _) => others
  _ => []

-- The keys other installations' committed objects depend on (a publisher's source views their barrier views read).
readByOthersOf : Target ev -> List ObjKey
readByOthersOf goal = case goal.committed of
  CommittedPlan _ _ _ others _ => others
  NothingCommitted => []

-- Recorded lock plans of earlier accepted generations carried by the committed history.
earlierRecordedOf : Committed -> TotalMap Digest RecordedGeneration
earlierRecordedOf NothingCommitted = emptyMap
earlierRecordedOf (CommittedPlan _ _ _ _ earlier) = earlier

-- Whether a stored object is a publisher's content-addressed source view (`__grizzle__<root>__published.ps__*`).
isSourceView : StoredObject -> Bool
isSourceView (MkStoredObject (TypeRelKey q) KView _ _ _ _ _ _ _) =
  case (parse SchemaSpace (catalogText q.schema), parse PublishedSpace (catalogText q.name)) of
    (Found (PublishedSchema _), Found (Content SourceContent _)) => True
    _ => False
isSourceView _ = False

-- Whether a stored object is a publisher's support object a kept source view relies on (its schema, publisher role,
-- or the grants its creation resolved), never an author's relation.
isSourceSupport : StoredObject -> Bool
isSourceSupport o = case o.kind of
  KSchema => True
  KRole   => True
  KGrant  => True
  _       => False

-- A publisher's previous source views that another installation's committed objects still depend on (`readByOthers`),
-- and the publisher support objects (schema, publisher role, grants) those kept views depend on, when the target no
-- longer states them itself: kept installed while readers still point at them (until their barrier views move off them
-- in this migration and the next migration sees no reader depending on them).
keptSourcesOf : History Snapshot -> List StoredObject -> Target ev -> List StoredObject
keptSourcesOf prior next goal =
  let others = readByOthersOf goal
      nextNames = mapFromList (map (\o => (o.key, ())) next)
      olds = previousObjects prior
      sources = filter (\o => isSourceView o && elem o.key others && not (memberMap o.key nextNames)) olds
      depKeys = mapFromList (map (\k => (k, ())) (concatMap (.deps) sources))
      supports = filter (\o => isSourceSupport o && memberMap o.key depKeys && not (memberMap o.key nextNames)) olds in
  sources ++ supports

-- A content-addressed table holds rows: never released by a migration.
holdsRows : StoredObject -> Bool
holdsRows o = case o.kind of
  KTable => True
  _ => False

-- Transitive closure of kept content-addressed keys over dependencies inside `pool`, so keeping a content-addressed
-- table (`holdsRows`) or a cross-installation source view (`readByOthers`) never releases a content-addressed type,
-- domain or function it depends on (fuel = length pool: each non-final round adds at least one key from `pool`).
keptClosure : List StoredObject -> TotalMap ObjKey () -> TotalMap ObjKey ()
keptClosure pool seeds =
  let inPool = mapFromList (map (\o => (o.key, ())) pool) in
  go (length pool) inPool seeds
  where
    step : TotalMap ObjKey () -> TotalMap ObjKey () -> TotalMap ObjKey ()
    step inPool acc =
      foldl (\m, o => if memberMap o.key m
                        then foldl (\m', d => if memberMap d inPool then insertMap d () m' else m') m o.deps
                        else m) acc pool
    go : Nat -> TotalMap ObjKey () -> TotalMap ObjKey () -> TotalMap ObjKey ()
    go Z _ acc = acc
    go (S k) inPool acc =
      let acc' = step inPool acc in
      if mapSize acc' == mapSize acc then acc else go k inPool acc'

keptRetained : List StoredObject -> List StoredObject -> Target ev -> TotalMap ObjKey ()
keptRetained pool sources goal =
  let kept = keptKeys goal ++ concatMap (.deps) sources
      seeds = mapFromList (concatMap (\o => if holdsRows o || elem o.key kept then [(o.key, ())] else []) pool) in
  keptClosure pool seeds

||| The previous snapshot's content-addressed objects the target no longer names and the window does not keep: released
||| with the generation that used them, dropped in the migration's own transaction. The window keeps the committed
||| generation's own objects while the target keeps it serving beside (Compile.Pipeline also states a serving reader's
||| views in the target itself), so an object only an older generation used is released; a table never is.
export
releasedOf : History Snapshot -> Target ev -> List StoredObject
releasedOf prior goal =
  let next = map storedOf (targetObjects goal)
      sources = keptSourcesOf prior next goal
      pool = retainedOf prior (next ++ sources)
      kept = keptRetained pool sources goal in
  filter (\o => not (memberMap o.key kept)) pool

-- Nominal indexes of the retained generation(s) while an open compatibility window stays open whose every dependency
-- stays live: kept installed so the live serving generation and rollback image keep their exact index plans until
-- `--contract` retires those generations and drops them together with their old functions.
keptIndexesOf : TotalMap ObjKey () -> TotalMap ObjKey () -> List StoredObject -> List StoredObject
keptIndexesOf kept liveNames =
  filter (\o => case o.kind of
                  KIndex => memberMap o.key kept && not (memberMap o.key liveNames) && all (\d => memberMap d liveNames) o.deps
                  _ => False)

-- Roles of the retained generation(s) while an open compatibility window stays open: kept installed so retained
-- predecessor functions, views, grants, policies and memberships never lose a role they still depend on until
-- `--contract` retires those generations.
keptRolesOf : TotalMap ObjKey () -> TotalMap ObjKey () -> List StoredObject -> List StoredObject
keptRolesOf kept liveNames =
  filter (\o => case o.kind of
                  KRole => memberMap o.key kept && not (memberMap o.key liveNames)
                  _ => False)

-- Access objects (grants, RLS policies, role memberships) of the retained generation(s) while an open compatibility
-- window stays open whose every dependency stands in the post-migration catalog (`liveNames`): kept installed so
-- retained predecessor functions (`w__*`, `a__*`, `j__*`, `m__*`), views and logins never lose a privilege, RLS
-- policy or role membership during an expand-only rollout, and cleanly dropped once `--contract` closes the window
-- or retires the predecessor generation.
keptAccessOf : TotalMap ObjKey () -> TotalMap ObjKey () -> List StoredObject -> List StoredObject
keptAccessOf kept liveNames =
  filter (\o => case o.kind of
                  KGrant      => keep o
                  KPolicy     => keep o
                  KMembership => keep o
                  _ => False)
  where
    keep : StoredObject -> Bool
    keep o = memberMap o.key kept && not (memberMap o.key liveNames) && all (\d => memberMap d liveNames) o.deps

||| The objects the installation holds after the migration: the target's, any previous published source views (and their
||| publisher support objects) that other installations' committed objects still depend on, the unnamed content-addressed
||| ones the window keeps (the committed generation's own, while it serves beside) and every content-addressed table,
||| plus — while an open compatibility window stays open (`goal.retained` non-empty) — the retained generation(s)'
||| nominal indexes, roles, grants, RLS policies and role memberships whose dependencies remain live.
export
nextObjects : History Snapshot -> Target ev -> List StoredObject
nextObjects prior goal =
  let next = map storedOf (targetObjects goal)
      sources = keptSourcesOf prior next goal
      pool = retainedOf prior (next ++ sources)
      kept = keptRetained pool sources goal
      keptPool = filter (\o => memberMap o.key kept) pool
      base = next ++ sources ++ keptPool in
  case goal.retained of
    [] => base
    _ :: _ =>
      let olds = previousObjects prior
          keptMap = mapFromList (map (\k => (k, ())) (keptKeys goal))
          baseNames = mapFromList (map (\o => (o.key, ())) base)
          indexes = keptIndexesOf keptMap baseNames olds
          roles = keptRolesOf keptMap baseNames olds
          live = base ++ indexes ++ roles
          liveNames = foldl (\m, o => insertMap o.key () m) baseNames (indexes ++ roles)
          access = keptAccessOf keptMap liveNames olds in
      live ++ access

||| Whether a target's write functions may serve beside its committed generation's: a fresh installation has none; an
||| installed one's recorded generation (the locks its deployed write functions take, stored in its snapshot, never
||| re-planned) runs together with the target's plan (Analysis.Robust.checkAcross), so activating the new generation
||| while bindings of the old one still serve can neither lose READ COMMITTED robustness nor deadlock.
public export
RunsBeside : History Snapshot -> Target ev -> Type
RunsBeside Fresh _ = ()
RunsBeside (Installed s) t = checkAcross (snapshotRecorded s) t.locks = RunsTogether

||| The contracts a draft keeps accepting beside its own contract, given whether contraction was requested:
||| without `--contract`, every contract the committed snapshot accepts other than `own` stays accepted (monotone
||| expand-only); with `--contract`, at most the committed generation's own contract stays (none when `own` is the
||| committed contract, closing the window).
export
windowOf : (contract : Bool) -> History Snapshot -> InstallationContract -> List InstallationContract
windowOf _ Fresh _ = []
windowOf False (Installed s) own = filter (\c => contractId c /= contractId own) (snapshotAccepted s)
windowOf True (Installed s) own = if contractId (snapshotCurrent s) == contractId own then [] else [snapshotCurrent s]

||| Earlier accepted contracts of `s` that survive a declared breaking retirement of `s`: none when `--contract`
||| explicitly closes the window; otherwise every contract accepted by `s` other than `s`'s own (being retired) and
||| `own` (serving as the new generation's contract) whose recorded lock plan in `recorded` is formally proved
||| lock-compatible with `locks` (`Analysis.Robust.checkAcross rg locks == RunsTogether`). Any earlier contract whose
||| recorded plan also conflicts with `locks` or lacks a recorded proof is retired alongside `s`.
export
survivingForBreaking : {cat : Catalogue} -> TotalMap Digest RecordedGeneration -> RobustPlan cat -> (contract : Bool)
                    -> Snapshot -> InstallationContract -> List InstallationContract
survivingForBreaking _ _ True _ _ = []
survivingForBreaking recorded locks False s own =
  filter (\c => contractId c /= (snapshotGeneration s).contract
             && contractId c /= contractId own
             && case lookupMap (contractId c) recorded of
                  Found rg => case checkAcross rg locks of
                    RunsTogether => True
                    Conflicts _ => False
                  Missing => False)
         (snapshotAccepted s)

||| Whether a target's write functions cannot serve beside the committed snapshot's recorded generation: checkAcross
||| found conflicts.
public export
ApartFrom : Snapshot -> Target ev -> Type
ApartFrom s t = (cs : NonEmpty ConflictReason ** checkAcross (snapshotRecorded s) t.locks = Conflicts cs)

||| Why a draft may activate its generation: its write functions serve beside the committed ones (or nothing is
||| committed), or they cannot and the committed generation retires with this folder (the installation declared it,
||| Migrate.Auth.RetiresPredecessor, and the snapshot's window is alone, why `breaking`).
public export
data Admitted : History Snapshot -> Target ev -> Type where
  ServesBeside : (0 beside : RunsBeside prior goal) -> Admitted prior goal
  RetiresCommitted : (0 apart : ApartFrom s goal) -> Admitted (Installed s) goal

||| A migration drafted from a previous snapshot to a target: nothing to write (the next snapshot is the committed
||| one), the snapshot alone written (the description or the bound contracts changed and no installed object did, or a
||| fresh installation installs no object), or a folder: a verified sequence of transactions (locks, views, roles)
||| against the previous objects and the next ones, which its files are printed from with exact transaction-boundary
||| headers, and the snapshot after it. A draft that changes nothing carries, erased, that its two catalogs are one
||| (Migrate.Sequence). A folder's changes are a proposal of its installation's steps: their dependency order is proved
||| by Migrate.Coordinated over every installation's catalog at once, since an import's steps read objects its publisher
||| holds.
public export
data Draft : {0 ev : Evidence} -> History Snapshot -> Target ev -> Type where
  Unchanged : {0 prior : History Snapshot} -> {0 goal : Target ev}
           -> {0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (previousObjects prior)) [] (storedCatalog (nextObjects prior goal))}
           -> Draft prior goal
  Restamped : {0 prior : History Snapshot} -> {0 goal : Target ev} -> {0 admitted : Admitted prior goal}
           -> {0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (previousObjects prior)) [] (storedCatalog (nextObjects prior goal))}
           -> (next : Snapshot) -> Draft prior goal
  Drafted   : {0 prior : History Snapshot} -> {0 goal : Target ev} -> {0 admitted : Admitted prior goal}
           -> (plan : NonEmpty (Transaction ev))
           -> (0 ok : Verified (previousObjects prior) (nextObjects prior goal) Graph.noRenames (neToList plan))
           -> (next : Snapshot) -> Draft prior goal

||| Every change of a drafted plan, in execution order (none for a draft that writes no folder).
export
draftChanges : {0 ev : Evidence} -> {0 prior : History Snapshot} -> {0 goal : Target ev} -> Draft prior goal -> List (DdlChange ev)
draftChanges (Drafted plan _ _) = concatMap Gate.changesOf (neToList plan)
draftChanges _ = []

-- Printing a plan ---------------------------------------------------------------------------------------------------

digitsOf : Nat -> Nat
digitsOf n = length (show n)

padded : Nat -> Nat -> String
padded width n = let s = show n in replicate (minus width (length s)) '0' ++ s

||| Exact first line marking a migration SQL file that PostgreSQL must execute outside any transaction block
||| (`CREATE [UNIQUE] INDEX CONCURRENTLY` or `DROP INDEX CONCURRENTLY IF EXISTS`).
export
noTransactionHeader : String
noTransactionHeader = "-- grizzle: no-transaction\n"

||| Exact first line marking a transactional migration SQL file that starts a new transaction block (committing any
||| preceding transactional files first), so locks held by an earlier transaction (e.g. `ADD CONSTRAINT ... NOT VALID`)
||| are released before the statements that follow (e.g. `VALIDATE CONSTRAINT`) run.
export
newTransactionHeader : String
newTransactionHeader = "-- grizzle: new-transaction\n"

headedChanges : Bool -> List (Transaction ev) -> List (String, DdlChange ev)
headedChanges _ [] = []
headedChanges _ (OutsideTx c _ :: rest) = (noTransactionHeader, c) :: headedChanges False rest
headedChanges prevInTx (InOne (MkNonEmpty c cs) _ :: rest) =
  let firstHeader = if prevInTx then newTransactionHeader else "" in
  (firstHeader, c) :: map (\x => ("", x)) cs ++ headedChanges True rest

numberFrom : Nat -> List a -> List (Nat, a)
numberFrom _ [] = []
numberFrom n (x :: xs) = (n, x) :: numberFrom (S n) xs

-- One change's file: its statements, each ended. Transactional files run inside a transaction in name order;
-- non-transactional changes (`CreateIndexOnline`, `DropIndexOnline`) carry `-- grizzle: no-transaction` on their first
-- line and run outside any transaction block; the first file of a new transaction block immediately following another
-- carries `-- grizzle: new-transaction`. Ordinals are zero-padded to one width so names ascend in the plan's order.
fileOf : Nat -> (Nat, (String, DdlChange ev)) -> FolderFile
fileOf width (i, (header, c)) =
  MkFolderFile (padded width i ++ ".sql") (header ++ concatMap (\s => s ++ ";\n") (neToList (printChange c)))

||| A draft's folder files, one per change of its plan, in the plan's order, numbered from 1; none for a
||| draft that writes no folder. Only a verified plan prints.
export
draftFiles : Draft prior goal -> List FolderFile
draftFiles (Drafted plan _ _) =
  let items = headedChanges False (neToList plan)
      width = max 3 (digitsOf (length items)) in
  map (fileOf width) (numberFrom 1 items)
draftFiles _ = []

-- Building the plan -------------------------------------------------------------------------------------------------

notYet : RefusalAt -> Unimplemented -> Refusal
notYet at construct = MkRefusal at (NotImplemented construct)

-- A stored relation's name, as the author's refusals spell it.
relationOf : QualCatalog -> Lookup QualName
relationOf q = mapLookup (MkQualName (MkSchemaName (catalogText q.schema))) (textUserName (catalogText q.name))

sameRelation : QualName -> QualName -> Bool
sameRelation a b = (a.schema == b.schema) && a.name == b.name

-- Whether a drop entry names this whole relation.
dropsWhole : QualName -> DropEntry -> Bool
dropsWhole q d = case d.name of
  MkTarget (RelTarget r) => sameRelation r q
  MkTarget (AttrTarget _ _) => False

-- A dropped object's refusal when it loses rows no `--drop` names: a table dropped (or replaced under its key by an
-- object of another kind) without its relation named whole.
dropRefusals : List DropEntry -> StoredObject -> List Refusal
dropRefusals ds (MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ _ _) =
  -- an author's table is named by an author's name; no other is an author's relation to authorize
  case relationOf q of
    Found r => if any (dropsWhole r) ds then [] else [MkRefusal (InDescription []) (DropNotAuthorized (MkTarget (RelTarget r)))]
    Missing => []
dropRefusals _ _ = []

-- Whether some dropped table is the relation a drop entry names.
usedBy : List StoredObject -> DropEntry -> Bool
usedBy dropped d = any (\o => case o of
                                MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ _ _ => lookupElim False (\r => dropsWhole r d) (relationOf q)
                                _ => False) dropped

-- The authorization's entries the plan never uses, and the renames it does not apply yet.
authorizationRefusals : MigrationAuth -> List StoredObject -> List Refusal
authorizationRefusals auth dropped =
  map (\r => notYet (InAuthorization r.renameAt) (renaming r.target)) auth.renames
    ++ map (\d => MkRefusal (InAuthorization d.dropAt) (DropUnused d.name))
           (filter (not . usedBy dropped) auth.drops)
    ++ map (\f => MkRefusal (InAuthorization f.fillAt) (FillUnused (fillTarget f))) auth.fills
  where
    renaming : RenameTarget -> Unimplemented
    renaming (RenameRelationTo f t) = ApplyingRelationRename f t
    renaming (RenameColumnTo r f t) = ApplyingColumnRename r f t

-- An object changed under its own key: not drafted yet.
changedRefusal : StoredObject -> Refusal
changedRefusal o = notYet (InDescription []) (ChangingInstalled o.kind (keyParts o.key))

-- A login whose session bounds (CONNECTION LIMIT, and statement_timeout for a psql login) alone changed, as the target
-- states it: altered in place when its previous stored form is exactly the target's role with its previous bounds, or
-- when a pre-v6 stored `PsqlLoginRole` (`LoginSessions`, lacking `statement_timeout`) upgrades to `PsqlSessions`.
loginAltered : List (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
loginAltered goal old@(MkStoredObject k KRole _ _ _ (RoleParts (LoginSessions was)) _ _ _) =
  firstFound alter goal
  where
    same : RoleObj -> Bool
    same r = storedOf {ev} (DbRole r) == old
    sameLegacyPsql : SqlIdent -> RoleObj -> Bool
    sameLegacyPsql n r =
      null old.deps
        && old.drop == render (dropSql {ev} (DbRole r))
        && neToList old.statements == neToList (neMap render (legacyPsqlRoleSql n was))
    alter : DbObject ev -> Lookup (DdlChange ev)
    alter (DbRole (MkRoleObj n LoginRole c)) =
      if andB (roleKey n == k) (same (MkRoleObj n LoginRole was)) then Found (AlterLoginLimit (MkRoleObj n LoginRole c) IsLoginRole) else Missing
    alter (DbRole (MkRoleObj n PsqlLoginRole s)) =
      if andB (roleKey n == k) (sameLegacyPsql n (MkRoleObj n PsqlLoginRole s))
        then Found (AlterLoginLimit (MkRoleObj n PsqlLoginRole s) IsPsqlLogin)
        else Missing
    alter _ = Missing
loginAltered goal old@(MkStoredObject k KRole _ _ _ (RoleParts (PsqlSessions wasConn wasTimeout)) _ _ _) =
  firstFound alter goal
  where
    same : RoleObj -> Bool
    same r = storedOf {ev} (DbRole r) == old
    alter : DbObject ev -> Lookup (DdlChange ev)
    alter (DbRole (MkRoleObj n PsqlLoginRole s)) =
      if andB (roleKey n == k) (same (MkRoleObj n PsqlLoginRole (MkPsqlSession wasConn wasTimeout)))
        then Found (AlterLoginLimit (MkRoleObj n PsqlLoginRole s) IsPsqlLogin)
        else Missing
    alter _ = Missing
loginAltered _ _ = Missing

-- A consumer barrier view whose read edge kept its content name (`Check.Published.readViewName` v4) while its
-- publisher's source view moved under it, or a reader barrier view replaced in place (transferring ownership from the
-- installer when upgrading a pre-v6 InvokerView whose stored deps held no role): keeps its OID and columns.
viewAltered : List (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
viewAltered goal (MkStoredObject k KView ds _ _ _ _ _ _) =
  firstFound replace goal
  where
    replace : DbObject ev -> Lookup (DdlChange ev)
    replace (DbView v@(MkViewObj n ConsumerBarrierView (ImporterOwns _ _) _)) =
      if typeRelKey n == k then Found (ReplaceView v) else Missing
    replace (DbView v@(MkViewObj n ReaderBarrierView (ReaderOwns _ _) _)) =
      if typeRelKey n == k
        then Found (if any isRole ds then ReplaceView v else TransferReplaceView v)
        else Missing
    replace _ = Missing
viewAltered _ _ = Missing

-- A function whose CREATE FUNCTION body is identical and whose callers only grew (e.g. `no_large_object()` or a helper
-- gaining EXECUTE for a psql login when bare views switch to ReaderBarrierView): replaced in place (`CREATE OR REPLACE
-- FUNCTION` + `GRANT EXECUTE`), never losing OID or dependents.
functionAltered : List (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
functionAltered goal old@(MkStoredObject k KFunction _ _ _ (FunctionParts _ oldCallers) _ _ _) =
  firstFound replace goal
  where
    replace : DbObject ev -> Lookup (DdlChange ev)
    replace o@(DbFunction fn) =
      let next = storedOf {ev} o
          sameBody = neHead old.statements == neHead next.statements
          keepsCallers = all (\r => any (\c => catalogName c == r) (fnCallers fn)) oldCallers in
      if fnKey (fnName fn) == k && sameBody && keepsCallers
        then Found (ReplaceFunction fn)
        else Missing
    replace _ = Missing
functionAltered _ _ = Missing

-- A column SELECT grant on a reader-schema view whose key and deps match while its statement/drop spelling transitions
-- from pre-v6 installer-owned `GRANT`/`REVOKE` to `actingFor <root>__reader_owner`: re-issued in place after view
-- ownership transfer.
grantAltered : List (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
grantAltered goal old@(MkStoredObject k@(GrantObjKey (ColumnKey _ PrivSelect t _)) KGrant ds _ _ _ ow _ _) =
  case parse SchemaSpace (catalogText t.schema) of
    Found (ReaderSchema _) => firstFound replace goal
    _ => Missing
  where
    replace : DbObject ev -> Lookup (DdlChange ev)
    replace o@(DbGrant _ g) = case storedOf {ev} o of
      MkStoredObject nk KGrant nds _ _ _ now _ _ =>
        if nk == k && now == ow && nds == ds
          then Found (ReplaceGrant g)
          else Missing
      _ => Missing
    replace _ = Missing
grantAltered _ _ = Missing

-- A user table whose only change is dropping one or more valid table `CHECK` constraints (`RowCheck` /
-- `CheckConstraint`, such as tuple constraints moving from immediate table CHECKs to commit-time enforcement over
-- accumulated columns, or removed tuple constraints): persistence, columns, primary key, fill, fillfactor, deps,
-- owner, naming, and all remaining constraints must match identically; each removed `CheckConstraint` emits one
-- `ALTER TABLE ... DROP CONSTRAINT ...` (`AccessExclusive`, `CatalogOnly`).
tableAltered : List (DbObject ev) -> StoredObject -> Lookup (List (DdlChange ev))
tableAltered goal old@(MkStoredObject k@(TypeRelKey _) KTable ds _ dropSql (TableParts lp cols pk ks fill) ow nm _) =
  firstFound alter goal
  where
    allFound : (a -> Lookup b) -> List a -> Lookup (List b)
    allFound _ [] = Found []
    allFound f (x :: xs) = case (f x, allFound f xs) of
      (Found y, Found ys) => Found (y :: ys)
      _ => Missing

    dropCheck : IdentName -> QualIdent -> StoredConstraint -> Lookup (DdlChange ev)
    dropCheck tn tq (MkStoredConstraint CheckConstraint part) =
      case parse (TableConstraintSpace tn) (catalogText part.name) of
        Found o@(TableConstraint _ (DeclaredConstraint _)) => Found (DropConstraint tq (spell o))
        _ => Missing
    dropCheck _ _ _ = Missing

    alter : DbObject ev -> Lookup (List (DdlChange ev))
    alter o@(DbTable t) = case (identObj t.name.name, t.pages, storedOf {ev} o) of
      (UserRelation tn, FullPages, MkStoredObject nk KTable nds _ ndrop (TableParts nlp ncols npk nks nfill) now nnm _) =>
        if nk == k && nds == ds && ndrop == dropSql && now == ow && nnm == nm
            && nlp == lp && neToList ncols == neToList cols && npk == pk && nfill == fill
          then
            let dropped = filter (\c => not (elem c nks)) ks
                added = filter (\c => not (elem c ks)) nks in
            if null added && not (null dropped) && length dropped + length nks == length ks
              then allFound (dropCheck tn t.name) dropped
              else Missing
          else Missing
      _ => Missing
    alter _ = Missing
tableAltered _ _ = Missing

-- An object altered in place under its own key: a login whose session bounds changed, a consumer or reader barrier
-- view replaced in place, a function whose callers grew with an identical body, a reader-view grant whose owner
-- spelling upgraded, or a user table dropping valid table CHECK constraints.
inPlaceAltered : List (DbObject ev) -> StoredObject -> Lookup (List (DdlChange ev))
inPlaceAltered goal o = case loginAltered goal o of
  Found c => Found [c]
  Missing => case viewAltered goal o of
    Found c => Found [c]
    Missing => case functionAltered goal o of
      Found c => Found [c]
      Missing => case grantAltered goal o of
        Found c => Found [c]
        Missing => tableAltered goal o

-- An object replaced under its key by one of another kind: its drop would leave the key empty while the plan runs.
replacedRefusal : StoredObject -> Refusal
replacedRefusal o = notYet (InDescription []) (ReplacingInstalled o.kind (keyParts o.key))

-- A drop a retained content-addressed object (kept for `grizzle gc`) depends on: PostgreSQL refuses it (no CASCADE).
retainedRefusals : List StoredObject -> StoredObject -> List Refusal
retainedRefusals retained o =
  map (\r => notYet (InDescription []) (DroppingRetainedDependency o.kind (keyParts o.key) r.kind (keyParts r.key)))
      (filter (\r => any (== o.key) r.deps) retained)

-- What the gate refused, as the facts its refusal names.
export
unsafeStatement : Unsafety -> UnsafeStatement
unsafeStatement (LockStopsTraffic t k _)            = OpStopsTraffic (ddlOpNumber k) (keyParts t)
unsafeStatement (PreconditionNotHeld k _)           = OpLacksPrecondition (ddlOpNumber k)
unsafeStatement (SubjectNotNamed k _)               = OpNamesNoLockSubject (ddlOpNumber k)
unsafeStatement (DomainHoldersUnknown k)            = OpLocksUnknownDomainHolders (ddlOpNumber k)
unsafeStatement (DropsForeignKeyAsConstraint t)     = ForeignKeyDroppedAsConstraint (keyParts t)
unsafeStatement (StopsTrafficWhileTouchingRows _ _) = StopsTrafficTouchingRows
unsafeStatement (ValidatesUnadded k)                = OpValidatesUnadded (ddlOpNumber k)
unsafeStatement (LeftNotValid k)                    = OpLeavesNotValid (ddlOpNumber k)

-- The objects of `os` in an order where each follows every object of `os` it depends on, or a dependency cycle (an
-- internal error: the engine's objects never form one).
ordered : (a -> ObjKey) -> (a -> List ObjKey) -> List a -> Outcome (List a)
ordered keyOf depsOf os =
  let byKey = mapFromList (map (\o => (keyOf o, o)) os)
      edges = concatMap (\o => map (\d => (d, keyOf o)) (filter (\d => d /= keyOf o && memberMap d byKey) (depsOf o))) os in
  case topoSort (graphFromEdges (map keyOf os) edges) of
    Ordered ks => Done (concatMap (\k => case lookupMap k byKey of { Found o => [o]; Missing => [] }) ks)
    Cyclic (MkNonEmpty k ks) =>
      Internal (MkIce InMigrateDraft (FuelRanOut (FuelCycle (MkNonEmpty WholeInstallation []))))

-- How one created object enters the plan: created by its own CREATE, an index built plainly when its table is created
-- in the same folder or CONCURRENTLY outside a transaction when its table already exists, a foreign key added and
-- validated at once.
createChange : TotalMap ObjKey () -> DbObject ev -> DdlChange ev
createChange _ (DbForeignKey fk)        = AddForeignKeyValid fk
createChange creating (DbIndex i)       =
  if memberMap (typeRelKey i.table) creating then CreateIndexPlain i else CreateIndexOnline i
createChange _ o@(DbSchema _)           = Create o Refl
createChange _ o@(DbRole _)             = Create o Refl
createChange _ o@(DbMembership _)       = Create o Refl
createChange _ o@(DbDomain _)           = Create o Refl
createChange _ o@(DbComposite _)        = Create o Refl
createChange _ o@(DbTable _)            = Create o Refl
createChange _ o@(DbView _)             = Create o Refl
createChange _ o@(DbFunction _)         = Create o Refl
createChange _ o@(DbWriteFunction _)    = Create o Refl
createChange _ o@(DbGrant _ _)          = Create o Refl
createChange _ o@(DbRlsEnable _)        = Create o Refl
createChange _ o@(DbRlsPolicy _)        = Create o Refl
createChange _ o@(DbPublicRevoke _ _)   = Create o Refl

-- Whether an object belongs to a dropped table and depends on nothing outside that table: an index or self-referencing
-- foreign key whose DROP TABLE removes it without leaving another dropped table (parent/mutual FK) or dropped function
-- (expression/partial index) depended upon during drop ordering.
ofDroppedTable : TotalMap ObjKey () -> StoredObject -> Bool
ofDroppedTable gone o = case o.kind of
  KIndex      => onlyOwnTable gone o
  KForeignKey => onlyOwnTable gone o
  _           => False
  where
    onlyOwnTable : TotalMap ObjKey () -> StoredObject -> Bool
    onlyOwnTable m obj = case obj.owner of
      OwnedBy _ k => memberMap k m && all (== k) obj.deps
      OwnObject _ => False

-- Whether the committed snapshot's table already holds an exact valid PostgreSQL table CHECK constraint matching this
-- law (same table, constraint name, and CHECK expression): every committed snapshot holds only validated constraints
-- (`Migrate.Gate.validationWalk`), so PostgreSQL itself has already proved every existing row satisfies the law and no
-- redundant `CheckLaw` row scan is needed (avoiding `StopsTrafficWhileTouchingRows` beside `DropConstraint`).
heldAsTableCheck : List StoredObject -> LawCheck -> Bool
heldAsTableCheck olds l = case l.equivalentCheck of
  Missing => False
  Found (tq, ck) => any (\o => case o of
    MkStoredObject k KTable _ _ _ (TableParts _ _ _ ks _) _ _ _ => k == typeRelKey tq && elem ck ks
    _ => False) olds

-- Tables created empty in this folder (`Written`, never `FilledBy`, never already in the committed snapshot) that no
-- data step writes to before `CheckLaw` runs: by relational algebra, every table here holds zero rows when the
-- folder's law checks run.
createdEmptyOf : TotalMap ObjKey () -> List (DbObject ev) -> List (DdlChange ev) -> TotalMap ObjKey ()
createdEmptyOf existing creates steps =
  let written = mapFromList (concatMap stepWrites steps) in
  mapFromList (concatMap (emptyTable written) creates)
  where
    stepWrites : DdlChange ev -> List (ObjKey, ())
    stepWrites (CallProgram _ _ _ ws _) = map (\t => (typeRelKey t, ())) ws
    stepWrites _ = []

    emptyTable : TotalMap ObjKey () -> DbObject ev -> List (ObjKey, ())
    emptyTable written (DbTable t) =
      let k = typeRelKey t.name in
      case (tableCreatedState t.fill, memberMap k existing, memberMap k written) of
        (EmptyTable, False, False) => [(k, ())]
        _ => []
    emptyTable _ _ = []

-- The laws the target holds that the committed generation did not, by name and query: each is checked over the rows
-- the folder's tables hold once its creations, alters and data steps have run (a new or changed law no write held yet;
-- because Lower.LawCheck expands any Computed or Elided derived side into its logical definition, a change to a
-- derived side's definition also changes `render l.exists` and re-verifies the law over its underlying physical tables).
-- A fresh installation's first folder creates every table it holds, empty, so it holds every law by construction; a law
-- already held as an exact valid table CHECK in the committed snapshot, or proved vacuously empty over tables created
-- empty in this folder (`createdEmpty`, `∅ ⋈ R = ∅` on every arm of its violation query), needs no `CheckLaw` scan.
newLaws : History Snapshot -> TotalMap ObjKey () -> Target ev -> List LawCheck
newLaws Fresh _ _ = []
newLaws (Installed s) createdEmpty t =
  let olds = snapshotObjects s in
  filter (\l => not (any (\h => h.name == l.name && render h.exists == render l.exists) t.heldLaws)
                && not (heldAsTableCheck olds l)
                && not (vacuousOver (\q => memberMap (typeRelKey q) createdEmpty) l)) t.laws

-- A newly created table whose fill is `Written` (empty in its creating transaction).
writtenTableKey : DbObject ev -> List (ObjKey, ())
writtenTableKey (DbTable t) = case t.fill of
  Written => [(typeRelKey t.name, ())]
  FilledBy _ _ => []
writtenTableKey _ = []

-- Whether a created table populates itself by scanning an already-existing table (`FilledBy` reading a source outside
-- `creating`: takes `AccessShare + ScanRows` = `FirstTouch`).
isFilledExisting : TotalMap ObjKey () -> DbObject ev -> Bool
isFilledExisting creating (DbTable t) = case t.fill of
  Written => False
  FilledBy rs _ => any (\r => not (memberMap (typeRelKey r) creating)) rs
isFilledExisting _ _ = False

-- Whether a created RLS object targets an already-existing table (`AccessExclusive`, `CatalogOnly` = `FirstStop`).
isExistingRls : TotalMap ObjKey () -> DbObject ev -> Bool
isExistingRls creating (DbRlsEnable t) = not (memberMap (typeRelKey t) creating)
isExistingRls creating (DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) = not (memberMap (typeRelKey t) creating)
isExistingRls _ _ = False

-- Whether a DDL change takes a traffic-stopping (non-online) table lock on an existing relation, read straight from
-- `Migrate.Axioms` so no second lock table can drift from `Migrate.Gate`.
stopsTrafficOp : DdlChange ev -> Bool
stopsTrafficOp c = any (\e => not (online e.mode)) (axiomOf (opKindOf c)).effects

-- A view replaced in place by `alters` (`ReplaceView` / `TransferReplaceView`): a `CheckLaw` reading it must run
-- after `alters`, never hoisted into `earlyChecks` before its definition updates.
replacedViewKey : DdlChange ev -> List (ObjKey, ())
replacedViewKey (ReplaceView v)         = [(typeRelKey v.name, ())]
replacedViewKey (TransferReplaceView v) = [(typeRelKey v.name, ())]
replacedViewKey _                       = []

-- Whether a step is a `CallProgram` data step (which may modify existing rows and requires all new RLS policies and
-- in-place alters to stand before it runs).
isDataStep : DdlChange ev -> Bool
isDataStep (CallProgram _ _ _ _ _) = True
isDataStep _                       = False

-- Whether a step is a read-only `CheckLaw` whose physical tables all already stand before this folder and are not
-- replaced in place by `alters` (valid to hoist before creations only when no `CallProgram` data step runs in the
-- folder).
isEarlyCheck : TotalMap ObjKey () -> TotalMap ObjKey () -> DdlChange ev -> Bool
isEarlyCheck creating replaced (CheckLaw l) =
  all (\t => not (memberMap (typeRelKey t) creating) && not (memberMap (typeRelKey t) replaced)) (lawPhysicalTables l)
isEarlyCheck _ _ _ = False

-- Whether a step is a `CheckLaw` reading at least one view replaced in place by `alters`.
isPostAlterLaw : TotalMap ObjKey () -> DdlChange ev -> Bool
isPostAlterLaw replaced (CheckLaw l) = any (\t => memberMap (typeRelKey t) replaced) (lawPhysicalTables l)
isPostAlterLaw _ _ = False

-- Whether a step touches rows of at least one already-existing table (or probes one via an FK on write).
touchesExistingStep : TotalMap ObjKey () -> DdlChange ev -> Bool
touchesExistingStep creating (CheckLaw l) = any (\t => not (memberMap (typeRelKey t) creating)) (lawPhysicalTables l)
touchesExistingStep _ (CallProgram _ _ _ _ _) = True
touchesExistingStep _ _ = False

-- How one created object enters a catalog-only segment when non-empty-child foreign keys use NOT VALID.
createChangeOnlineFk : TotalMap ObjKey () -> TotalMap ObjKey () -> DbObject ev -> DdlChange ev
createChangeOnlineFk creating creatingWritten (DbForeignKey fk) =
  if memberMap (typeRelKey fk.table) creatingWritten
    || (memberMap (typeRelKey fk.table) creating && memberMap (typeRelKey fk.target) creating)
    then AddForeignKeyValid fk
    else AddNotValid (ForeignKeyAdd fk)
createChangeOnlineFk creating _ o = createChange creating o

-- The plan's transaction groups: online CONCURRENTLY indexes and drops on live tables first; then any cross-table
-- foreign keys whose child and parent tables already exist before this folder (`ADD CONSTRAINT ... NOT VALID` in one
-- short catalog-only transaction, then `VALIDATE CONSTRAINT` online in a subsequent transaction); then the remaining
-- creations, in-place alters, data steps/law checks, and transactional drops — kept in one transaction whenever online
-- safety allows, or separated across `-- grizzle: new-transaction` boundaries whenever non-empty/existing-child foreign
-- keys require two-step `NOT VALID` + `VALIDATE CONSTRAINT` or traffic-stopping catalog DDL on existing relations
-- (`AddForeignKeyValid` on empty child -> existing parent, `CreatePolicy` / `EnableRowSecurity`, `DropConstraint`,
-- `ReplaceView`, or traffic-stopping drops) accompanies row-touching statements (`CheckLaw` / `FilledBy` /
-- `CallProgram`) in the same folder.
changeSegments : TotalMap ObjKey () -> TotalMap ObjKey () -> (drops : List StoredObject) -> (creates : List (DbObject ev))
              -> (alters : List (DdlChange ev)) -> (steps : List (DdlChange ev)) -> List (List (DdlChange ev))
changeSegments existing creating drops creates alters steps =
  let gone = mapFromList (map (\o => (o.key, ())) (filter (\o => case o.kind of { KTable => True; _ => False }) drops))
      liveDrops = filter (not . ofDroppedTable gone) drops
      (onlineIndexDrops, txDrops) = splitOnlineDrops liveDrops
      creatingWritten = mapFromList (concatMap writtenTableKey creates)
      isEarlyOnline = \o : DbObject ev => case o of
        DbIndex i => not (memberMap (typeRelKey i.table) creating) && all (\d => memberMap d existing) (objDeps o)
        _ => False
      (onlineIndexes, afterIndexes) = partition isEarlyOnline creates
      isEarlyFk = \o : DbObject ev => case o of
        DbForeignKey fk => not (memberMap (typeRelKey fk.table) creating) && not (memberMap (typeRelKey fk.target) creating)
        _ => False
      (earlyFkObjs, restCreates) = partition isEarlyFk afterIndexes
      earlyFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => [fk]; _ => [] }) earlyFkObjs)
      onlinePrefix = map (createChange creating) onlineIndexes ++ onlineIndexDrops
      earlyFkSegs = the (List (List (DdlChange ev))) (case earlyFks of
        [] => []
        fks => [map (AddNotValid . ForeignKeyAdd) fks, map (ValidateConstraint . ForeignKeyAdd) fks])
      isLateOnlineIndex = \o : DbObject ev => case o of
        DbIndex i => not (memberMap (typeRelKey i.table) creating)
        _ => False
      (lateOnlineIndexes, restInTx) = partition isLateOnlineIndex restCreates
      isLateNotValidFk = \o : DbObject ev => case o of
        DbForeignKey fk =>
          not (memberMap (typeRelKey fk.table) creatingWritten)
            && not (memberMap (typeRelKey fk.table) creating && memberMap (typeRelKey fk.target) creating)
        _ => False
      isEmptyChildToExistingFk = \o : DbObject ev => case o of
        DbForeignKey fk => memberMap (typeRelKey fk.table) creatingWritten && not (memberMap (typeRelKey fk.target) creating)
        _ => False
      lateNotValidFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isLateNotValidFk o then [fk] else []; _ => [] }) restInTx)
      hasEmptyChildToExisting = any isEmptyChildToExistingFk restInTx
      hasExistingRls = any (isExistingRls creating) restInTx
      replacedViews = mapFromList (concatMap replacedViewKey alters)
      (dataSteps, lawSteps) = partition isDataStep steps
      hasDataSteps = not (null dataSteps)
      (earlyChecks, lateLaws) =
        the (List (DdlChange ev), List (DdlChange ev))
            (if hasDataSteps then ([], lawSteps) else partition (isEarlyCheck creating replacedViews) lawSteps)
      (postAlterLaws, postCreateLaws) = partition (isPostAlterLaw replacedViews) lateLaws
      hasEarlyChecks = any (touchesExistingStep creating) earlyChecks
      hasFilledExisting = any (isFilledExisting creating) restInTx
      hasPostCreateTouch = any (touchesExistingStep creating) postCreateLaws
      hasPostAlterTouch = any (touchesExistingStep creating) postAlterLaws
      hasLateRowTouch = hasFilledExisting || hasDataSteps || hasPostCreateTouch || hasPostAlterTouch
      hasRemainingRowTouch = hasEarlyChecks || hasLateRowTouch
      tailDrops = map DropStored txDrops
      hasCreateStop = hasEmptyChildToExisting || hasExistingRls
      hasAlterStop = any stopsTrafficOp alters
      hasDropStop = any stopsTrafficOp tailDrops
      hasAnyStop = hasCreateStop || hasAlterStop || hasDropStop
      tailSegs = filter (not . null) (the (List (List (DdlChange ev))) (
        if null lateNotValidFks && not (hasAnyStop && hasRemainingRowTouch) then
          if null lateOnlineIndexes
            then [map (createChange creating) restInTx ++ alters ++ steps ++ tailDrops]
            else [ map (createChange creating) restInTx ++ (if hasLateRowTouch then [] else postCreateLaws)
                 , map (createChange creating) lateOnlineIndexes
                 , alters ++ (if hasLateRowTouch then steps else earlyChecks) ++ tailDrops ]
        else if null lateNotValidFks && not hasLateRowTouch then
          if null lateOnlineIndexes
            then [ earlyChecks
                 , map (createChange creating) restInTx ++ alters ++ postCreateLaws ++ tailDrops ]
            else [ earlyChecks
                 , map (createChange creating) restInTx ++ postCreateLaws
                 , map (createChange creating) lateOnlineIndexes
                 , alters ++ tailDrops ]
        else if not hasLateRowTouch then
          [ earlyChecks
          , map (createChangeOnlineFk creating creatingWritten) restInTx ++ postCreateLaws
          , map (createChange creating) lateOnlineIndexes
          , map (ValidateConstraint . ForeignKeyAdd) lateNotValidFks
          , alters ++ tailDrops ]
        else if hasDataSteps then
          let dropSegs : List (List (DdlChange ev))
              dropSegs = if hasDropStop then [tailDrops] else []
              inlineDrops : List (DdlChange ev)
              inlineDrops = if hasDropStop then [] else tailDrops in
          if not hasFilledExisting then
            if null lateNotValidFks && not hasCreateStop && not hasAlterStop then
              if null lateOnlineIndexes
                then [ map (createChange creating) restInTx ++ alters ++ dataSteps ++ lawSteps
                     , tailDrops ]
                else [ map (createChange creating) restInTx
                     , map (createChange creating) lateOnlineIndexes
                     , alters ++ dataSteps ++ lawSteps
                     , tailDrops ]
            else
              [ map (createChangeOnlineFk creating creatingWritten) restInTx ++ alters
              , map (createChange creating) lateOnlineIndexes
              , dataSteps ++ map (ValidateConstraint . ForeignKeyAdd) lateNotValidFks ++ lawSteps ++ inlineDrops ]
              ++ dropSegs
          else
            let isDeferredFk = \o : DbObject ev => isLateNotValidFk o || isEmptyChildToExistingFk o
                (deferredObjs, mainCreates) = partition (\o => isDeferredFk o || isExistingRls creating o) restInTx
                deferredFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isDeferredFk o then [fk] else []; _ => [] }) deferredObjs)
                deferredRls = filter (isExistingRls creating) deferredObjs
                catalogGate = map (createChange creating) deferredRls ++ map (AddNotValid . ForeignKeyAdd) deferredFks ++ alters in
            if null catalogGate && null lateOnlineIndexes then
              [ map (createChange creating) mainCreates ++ dataSteps ++ lawSteps ++ inlineDrops ] ++ dropSegs
            else
              [ map (createChange creating) mainCreates
              , map (createChange creating) lateOnlineIndexes
              , catalogGate
              , dataSteps ++ map (ValidateConstraint . ForeignKeyAdd) deferredFks ++ lawSteps ++ inlineDrops ]
              ++ dropSegs
        else
          let isDeferredFk = \o : DbObject ev => isLateNotValidFk o || isEmptyChildToExistingFk o
              (deferredObjs, mainCreates) = partition (\o => isDeferredFk o || isExistingRls creating o) restInTx
              deferredFks = the (List ForeignKeyObj) (concatMap (\o => case o of { DbForeignKey fk => if isDeferredFk o then [fk] else []; _ => [] }) deferredObjs)
              deferredRls = filter (isExistingRls creating) deferredObjs
              alterAndDropSegs : List (List (DdlChange ev))
              alterAndDropSegs =
                if null postAlterLaws
                  then [alters ++ tailDrops]
                  else [alters, postAlterLaws, tailDrops] in
          if null deferredFks then
            let tailCatalog = map (createChange creating) deferredRls ++ alters in
            if null postAlterLaws
              then [ earlyChecks ++ map (createChange creating) mainCreates ++ postCreateLaws
                   , map (createChange creating) lateOnlineIndexes
                   , tailCatalog ++ tailDrops ]
              else [ earlyChecks ++ map (createChange creating) mainCreates ++ postCreateLaws
                   , map (createChange creating) lateOnlineIndexes
                   , tailCatalog
                   , postAlterLaws
                   , tailDrops ]
          else
            [ earlyChecks ++ map (createChange creating) mainCreates ++ postCreateLaws
            , map (createChange creating) lateOnlineIndexes
            , map (createChange creating) deferredRls ++ map (AddNotValid . ForeignKeyAdd) deferredFks
            , map (ValidateConstraint . ForeignKeyAdd) deferredFks ]
            ++ alterAndDropSegs)) in
  case earlyFkSegs of
    [] => case tailSegs of
      [] => [onlinePrefix]
      (t :: ts) => (onlinePrefix ++ t) :: ts
    _ => onlinePrefix :: (earlyFkSegs ++ tailSegs)
  where
    splitOnlineDrops : List StoredObject -> (List (DdlChange ev), List StoredObject)
    splitOnlineDrops [] = ([], [])
    splitOnlineDrops (o :: os) =
      let (online, rest) = splitOnlineDrops os in
      case sameKind o.kind KIndex of
        Found isIndex => (DropIndexOnline o isIndex :: online, rest)
        Missing => (online, o :: rest)

-- The next snapshot at an ordinal, keeping this window, or the engine's own fault (a contract id or an object key given
-- twice, or a window the ordinal cannot hold).
snapshotAt : Nat -> Keeps -> History Snapshot -> Target ev -> Outcome Snapshot
snapshotAt n keeps prior t =
  case mkSnapshot t.root t.description t.adviceMode n t.contract keeps (nextObjects prior t) (recordGeneration t.locks) t.codebook of
    Built s => Done s
    DuplicateContract _ => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceContract WholeInstallation))
    DuplicateObject k => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
    WindowUnheld _ _ => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))

-- The committed snapshot's generation ordinal, kept when nothing changes: a fresh installation's first is 0.
committedOrdinal : History Snapshot -> Nat
committedOrdinal Fresh = 0
committedOrdinal (Installed s) = (snapshotGeneration s).ordinal

-- The committed snapshot's window as what it keeps: its previous contract(s) are the ones it accepts besides its own.
committedKeeps : Snapshot -> Outcome Keeps
committedKeeps s = case snapshotWindow s of
  WindowAlone why => Done (KeepsAlone why)
  WindowAdjacent d => case filter (\c => contractId c == d) (snapshotAccepted s) of
    c :: _ => Done (KeepsPrevious c)
    [] => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
  WindowRetained ds =>
    let kept = filter (\c => elem (contractId c) ds) (snapshotAccepted s) in
    if length kept == length ds && length kept >= 2
      then Done (KeepsRetained kept)
      else Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
  WindowBreakingRetained n ds =>
    case filter (\c => elem (contractId c) ds) (snapshotAccepted s) of
      (c :: cs) =>
        if length (c :: cs) == length ds
          then Done (KeepsBreakingRetained n (c ::: cs))
          else Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))
      [] => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))

-- Whether a snapshot holds an open compatibility window (one or more retained predecessor contracts).
isOpenWindow : SnapshotWindow -> Bool
isOpenWindow (WindowAdjacent _) = True
isOpenWindow (WindowRetained _) = True
isOpenWindow (WindowBreakingRetained _ _) = True
isOpenWindow (WindowAlone _) = False

-- The next snapshot: the committed one itself when the target changes nothing, the folder runs no data step, and no
-- open window contraction was requested (no new generation; it keeps its exact window), or the next generation's under
-- the window this draft decided, one ordinal past the committed one's (0 for a fresh installation's first folder).
data NextSnapshot = SnapshotUnchanged Snapshot | SnapshotAdvanced Snapshot

nextOf : NextSnapshot -> Snapshot
nextOf (SnapshotUnchanged s) = s
nextOf (SnapshotAdvanced s) = s

-- The target's snapshot at the committed ordinal and window is the committed snapshot when its canonical text is the
-- committed one's (Snapshot holds no other equality). Only a target serving the committed contract without contracting
-- an open window can be it: one serving another (back to the committed window's previous contract included, which the
-- committed window cannot hold beside itself) or explicitly contracting an open window advances.
nextSnapshot : History Snapshot -> Target ev -> Keeps -> (contract : Bool) -> (steps : List (DdlChange ev)) -> Outcome NextSnapshot
nextSnapshot Fresh t keeps _ _ = mapOutcome SnapshotAdvanced (snapshotAt 0 keeps Fresh t)
nextSnapshot prior@(Installed s) t keeps contract steps =
  if contractId t.contract /= (snapshotGeneration s).contract || not (null steps) || (contract && isOpenWindow (snapshotWindow s))
    then mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) keeps prior t) else
  andThen (committedKeeps s) (\kept =>
  andThen (snapshotAt (committedOrdinal prior) kept prior t) (\same =>
    if printJson (snapshotJson s) == printJson (snapshotJson same)
      then Done (SnapshotUnchanged same)
      else mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) keeps prior t)))

refusedOr : List Refusal -> Outcome a -> Outcome a
refusedOr [] o = o
refusedOr (r :: rs) _ = Refused (MkNonEmpty r rs)

-- What the gate refused, as the author's refusal: the change needs a statement this folder cannot run in one transaction.
lockRefusal : Unsafety -> Refusal
lockRefusal u = notYet (InDescription []) (StatementOutsideTransaction (unsafeStatement u))

-- The plan, a proposal of the installation's steps (its order is proved over every part's catalog at once by
-- Migrate.Coordinated), verified over the exact transactions it prints: the lock gate, the views' identity and the
-- roles. A lock refusal is the author's change needing a different transaction plan; a view or role refusal is the
-- drafter's own fault.
verified : (0 pg : Pg19Assumed) -> (prior : History Snapshot) -> (goal : Target ev) -> (0 _ : Admitted prior goal)
        -> (plan : NonEmpty (Transaction ev)) -> Snapshot
        -> Outcome (Draft prior goal)
verified pg prior goal admitted plan next =
  case decideMigration (axiomHolds pg AxDdlLockTable) (previousObjects prior) (nextObjects prior goal) noRenames (neToList plan) of
    MigrationPasses ok => Done (Drafted {admitted} plan ok next)
    LocksRejected (MkNonEmpty u us) => Refused (MkNonEmpty (lockRefusal u) (map lockRefusal us))
    ViewsRejected _ => Internal (MkIce InMigrateDraft (Rejected ViewIdentityLost WholeInstallation))
    RolesRejected _ => Internal (MkIce InMigrateDraft (Rejected RoleBroken WholeInstallation))

-- The previous snapshot names the target's installation.
sameRoot : History Snapshot -> Target ev -> Bool
sameRoot Fresh _ = True
sameRoot (Installed s) t = snapshotRoot s == t.root

-- A refusal of the installation's declared retirement (the configuration's `retirements` entry for its root, carried as
-- its request entry's retirePredecessor), at the installation: its message names the entry and the fix.
retireRefusal : RefusalKind -> Outcome a
retireRefusal k = Refused (MkNonEmpty (MkRefusal (InDescription []) k) [])

-- What checkAcross decides over the committed snapshot's recorded generation: its proof either way.
data Across : Snapshot -> Target ev -> Type where
  Together : (0 ok : RunsBeside (Installed s) t) -> Across s t
  Apart : (cs : NonEmpty ConflictReason) -> (0 ok : ApartFrom s t) -> Across s t

across : (s : Snapshot) -> (t : Target ev) -> Across s t
across s t with (checkAcross (snapshotRecorded s) t.locks) proof eq
  _ | RunsTogether = Together eq
  _ | Conflicts cs = Apart cs (cs ** eq)

-- Every contract in `cs` other than `own`, packaged into the exact `Keeps` arm its count states (so a revert to a
-- still-accepted contract never duplicates `own` or forms a 1-element `WindowRetained`).
keepsBesides : List InstallationContract -> InstallationContract -> AloneReason -> Keeps
keepsBesides cs own ifNone = case filter (\c => contractId c /= contractId own) cs of
  [] => KeepsAlone ifNone
  [c] => KeepsPrevious c
  (c1 :: c2 :: more) => KeepsRetained (c1 :: c2 :: more)

-- The window a draft keeps and why it may activate its generation, under the installation's declared retirement and
-- explicit contraction flag (`--contract`): a fresh installation's first generation alone; without `--contract`, every
-- contract the committed snapshot already accepts stays accepted (monotone expand-only: zero contractions during an
-- open window); with `--contract`, serving the committed contract closes the window (`AloneSame`) and serving a new
-- contract retires generations older than the committed one (`KeepsPrevious`); one that cannot serve beside the
-- committed generation runs alone, retiring it, only when the installation declares exactly that retirement.
place : (prior : History Snapshot) -> (t : Target ev) -> RetireDeclaration -> (contract : Bool) -> Outcome (Keeps, Admitted prior t)
place Fresh _ NoRetirement _ = Done (KeepsAlone AloneInitial, ServesBeside ())
place Fresh _ (RetiresPredecessor d) _ = retireRefusal (RetireUnused d NoCommittedGeneration)
place (Installed s) t retires contract =
  let n = (snapshotGeneration s).ordinal
      same = contractId t.contract == (snapshotGeneration s).contract in
  case retires of
    RetiresPredecessor d => if d /= n then retireRefusal (RetireStale d n) else declared n same
    NoRetirement => undeclared n same
  where
    declared : Nat -> Bool -> Outcome (Keeps, Admitted (Installed s) t)
    declared n True = retireRefusal (RetireUnused n ServesCommittedContract)
    declared n False = case across s t of
      Together _ => retireRefusal (RetireUnused n GenerationsRunTogether)
      Apart _ ok => case survivingForBreaking (earlierRecordedOf t.committed) t.locks contract s t.contract of
        [] => Done (KeepsAlone (AloneBreaking n), RetiresCommitted ok)
        (c :: cs) => Done (KeepsBreakingRetained n (c ::: cs), RetiresCommitted ok)
    undeclared : Nat -> Bool -> Outcome (Keeps, Admitted (Installed s) t)
    undeclared n same = case across s t of
      Together ok =>
        let keeps = if contract
                      then (if same then KeepsAlone AloneSame else KeepsPrevious (snapshotCurrent s))
                      else keepsBesides (snapshotAccepted s) t.contract AloneSame in
        Done (keeps, ServesBeside ok)
      Apart cs _ => retireRefusal (RetireUndeclared n (neMap besideConflict cs))

||| The next migration of an installation: its committed snapshot (or none) against the objects its accepted schema
||| installs, under the author's authorization, its data steps run after every creation and before every drop (a folder
||| running a step advances the generation even where nothing else changes). O((n + m) log (n + m)) in the previous and next objects, plus the
||| gate's.
export
draft : (0 pg : Pg19Assumed) -> (previous : History Snapshot) -> (target : Target ev) -> MigrationAuth
     -> Outcome (Draft previous target)
draft pg previous target auth =
  if not (sameRoot previous target) then Internal (MkIce InMigrateDraft (Rejected ForeignSnapshot WholeInstallation)) else
  if not (null (conflictingKeys target))
    then Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
    else
  andThen (place previous target auth.retires auth.contract) (\(keeps, admitted) =>
  andThen (traverseO (stepCall target.root (targetObjects target) target.catalogue) auth.steps) (\steps =>
  andThen (nextSnapshot previous target keeps auth.contract steps) (\decided =>
  let next = nextOf decided
      olds = previousObjects previous
      news = snapshotObjects next in
  case diffStored olds news of
    Malformed _ => Internal (MkIce InMigrateDraft (Rejected SnapshotsDoNotDiff WholeInstallation))
    Diffed nominal content =>
      let createdKeys = mapFromList (map (\k => (k, ())) (concatMap (\c => case c of { Created n => [n.key]; _ => [] }) nominal))
          droppedAll = concatMap (\c => case c of { Dropped o => [o]; _ => [] }) nominal
          replaced = filter (\o => memberMap o.key createdKeys) droppedAll
          revoked = revokedOf previous news
          dropped = filter (\o => not (memberMap o.key createdKeys)) droppedAll
          released = releasedOf previous target
          changed = concatMap (\c => case c of { Changed o _ => [o]; _ => [] }) nominal
          altered = map (\o => (o, inPlaceAltered (targetObjects target) o)) changed
          alters = concatMap (\(_, a) => case a of { Found cs => cs; Missing => [] }) altered
          contentNews = contentObjects news
          contentNewsKeys = mapFromList (map (\o => (o.key, ())) contentNews)
          retained = contentNews ++ filter (\o => isSourceView o && not (memberMap o.key contentNewsKeys)) news
          installs = concatMap (\c => case c of { Install n => [(n.key, ())]; _ => [] }) content
          creating = unionMapWith (\a, _ => a) createdKeys (mapFromList installs)
          refusals = concatMap (\(o, a) => case a of { Found _ => []; Missing => [changedRefusal o] }) altered ++ map replacedRefusal replaced
                       ++ concatMap (retainedRefusals retained) dropped
                       ++ concatMap (dropRefusals auth.drops) dropped
                       ++ authorizationRefusals auth dropped in
      let existingKeys = mapFromList (map (\o => (o.key, ())) olds) in
      refusedOr refusals (
        andThen (ordered (.key) (.deps) (dropped ++ released ++ revoked)) (\dropOrder =>
        andThen (ordered objKey objDeps (filter (\o => memberMap (objKey o) creating) (targetObjects target))) (\createOrder =>
        let emptyCreated = createdEmptyOf existingKeys createOrder steps
            lawSteps = map CheckLaw (newLaws previous emptyCreated target) in
        case filter (not . null) (changeSegments existingKeys creating (reverse dropOrder) createOrder alters (steps ++ lawSteps)) of
          [] => case sequenced {ev} (previousObjects previous) (nextObjects previous target) [] of
            EffectsOutOfOrder _ => Internal (MkIce InMigrateDraft (Rejected PlanOutOfOrder WholeInstallation))
            EffectsInOrder settled =>
              Done (case decided of { SnapshotUnchanged _ => Unchanged {settled}; SnapshotAdvanced s => Restamped {admitted} {settled} s })
          (firstSeg :: moreSegs) =>
            let ext = InstallExtensions (objExtensions (targetObjects target))
                txs = segmentTransactions ((ext :: firstSeg) :: moreSegs) in
            case neFromList txs of
              EmptyList => Internal (MkIce InMigrateDraft (Rejected PlanOutOfOrder WholeInstallation))
              HasElements plan => verified pg previous target admitted plan next))))))
