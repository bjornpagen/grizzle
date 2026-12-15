||| `grizzle migrate new`'s drafter: an installation's next migration folder and snapshot, from its committed snapshot
||| (or none, a fresh installation) and the objects its accepted schema installs.
|||
||| A folder is one transaction (Bjorn, 14 Dec): its statements, every receipt and the binding it sets commit together or
||| not at all, so a failure leaves nothing to recover. The plan is one transaction by construction (`Drafted` holds a
||| non-empty list of changes, never a transaction boundary), and what it proves is exactly what runs: Migrate.Verified
||| over that one transaction (the lock gate, the views' identity and the roles), against the previous snapshot's
||| objects and the next ones. Its order is derived, never chosen per case: every creation, each after what its CREATE
||| resolves, an index built in the transaction and a foreign key added and validated at once (both safe only where the
||| transaction created the tables, which the gate checks); then every drop, dependents first (an index or foreign key
||| of a dropped table goes with its table). A change that needs a statement outside a transaction (an index on a live
||| table, a foreign key over live rows) is refused where the gate finds it, typed, never split into a folder that
||| could stop half-way.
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
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Outcomes
import public Grizzle.Ddl.Snapshot
import public Grizzle.Desc.Ast
import public Grizzle.Desc.History
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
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

||| What the accepted schema compiles to: the installation's root, the digest of its description, the plan-advice mode,
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
||| its installation contract (every login's member), the committed generation's contract when it serves another one (the
||| predecessor its draft keeps adjacent or retires: Migrate.Draft.place; Migrate.Coordinated reads it as its window),
||| every object it installs, its program catalogue, the lock plan proved for it (Analysis.Robust), the committed
||| generation's lock plan (re-planned from the description its snapshot holds; none for a fresh installation) and its
||| codebook (the checked installation's).
||| The committed generation's lock plan with its catalogue, re-planned from the description the committed snapshot
||| holds (Compile.Pipeline lowers it again), or none: a fresh installation serves no write function yet.
=======
||| its installation contract (every login's member), the prior contracts it keeps accepting (the rollback-eligible ones),
||| every object it installs, its program catalogue and the lock plan proved for that catalogue (Analysis.Robust: robust
||| under READ COMMITTED and deadlock-free), which a migration's gate decides against the committed generation's.
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
public export
data Committed : Type where
  NothingCommitted : Committed
  ||| The committed generation's plan, and the keys of the objects it states itself (its own target's, never those it
  ||| only kept), so the window keeps exactly one generation's content-addressed objects.
  ||| `readByOthers`: the keys other installations' committed objects depend on (a publisher's source views their barrier
  ||| views read), which this installation never releases while they are read.
  CommittedPlan : (cat : Catalogue) -> RobustPlan cat -> (named : List ObjKey) -> (readByOthers : List ObjKey) -> Committed

=======
||| its installation contract (every login's member), the window it keeps accepting beside it (`windowOf`: the
||| committed generation's contract when this one serves another, none otherwise), every object it installs, its
||| program catalogue, the lock plan proved for it (Analysis.Robust) and its codebook (the checked installation's).
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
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
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
  committed   : Committed
=======
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
  codebook    : Codebook
=======
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511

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
  (_ :: _, CommittedPlan _ _ named others) => named ++ others
  (_, CommittedPlan _ _ _ others) => others
  _ => []

-- A content-addressed table holds rows: never released by a migration.
holdsRows : StoredObject -> Bool
holdsRows o = case o.kind of
  KTable => True
  _ => False

||| The previous snapshot's content-addressed objects the target no longer names and the window does not keep: released
||| with the generation that used them, dropped in the migration's own transaction. The window keeps the committed
||| generation's own objects while the target keeps it serving beside (Compile.Pipeline also states a serving reader's
||| views in the target itself), so an object only an older generation used is released; a table never is.
export
releasedOf : History Snapshot -> Target ev -> List StoredObject
releasedOf prior goal =
  let kept = keptKeys goal in
  filter (\o => not (holdsRows o) && not (elem o.key kept)) (retainedOf prior (map storedOf (targetObjects goal)))

||| The objects the installation holds after the migration: the target's, and the unnamed content-addressed ones the
||| window keeps (the committed generation's own, while it serves beside) and every content-addressed table.
export
nextObjects : History Snapshot -> Target ev -> List StoredObject
nextObjects prior goal =
  let next = map storedOf (targetObjects goal)
      kept = keptKeys goal in
  next ++ filter (\o => holdsRows o || elem o.key kept) (retainedOf prior next)

<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
||| Whether a plan's write functions may serve beside the committed generation's (Analysis.Robust.checkAcross: the
||| union of both generations' programs, each under its own locks, has no dangerous cycle and a row order).
public export
Beside : {cat : Catalogue} -> Committed -> RobustPlan cat -> Type
Beside NothingCommitted _ = Void
Beside (CommittedPlan _ op _ _) np = checkAcross (recordGeneration op) np = RunsTogether

=======
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
||| Whether a target's write functions may serve beside its committed generation's: a fresh installation has none; an
||| installed one's recorded generation (the locks its deployed write functions take, stored in its snapshot, never
||| re-planned) runs together with the target's plan (Analysis.Robust.checkAcross), so activating the new generation
||| while bindings of the old one still serve can neither lose READ COMMITTED robustness nor deadlock.
public export
RunsBeside : History Snapshot -> Target ev -> Type
RunsBeside Fresh _ = ()
RunsBeside (Installed s) t = checkAcross (snapshotRecorded s) t.locks = RunsTogether

||| The window a generation that writes a folder keeps accepting beside its own contract: its immediate predecessor's
||| (the committed generation's current contract) when that is another contract, else none. Two adjacent generations
||| per installation, never more: the predecessor's own predecessor retires (a data-only A -> B -> B retires A).
export
windowOf : History Snapshot -> InstallationContract -> List InstallationContract
windowOf Fresh _ = []
windowOf (Installed s) own = if contractId (snapshotCurrent s) == contractId own then [] else [snapshotCurrent s]

-- The window a target keeps when it changes nothing: the committed one exactly (an unchanged installation keeps its
-- window even while a neighbour advances).
keptWindow : History Snapshot -> Target ev -> List InstallationContract
keptWindow Fresh t = t.retained
keptWindow (Installed s) t = filter (`=> contractId c /= contractId t.contract) (snapshotAccepted s)

||| Whether a plan's write functions cannot serve beside the committed generation's: checkAcross found conflicts.
public export
ApartFrom : {cat : Catalogue} -> Committed -> RobustPlan cat -> Type
ApartFrom NothingCommitted _ = Void
ApartFrom (CommittedPlan _ op _ _) np = (cs : NonEmpty ConflictReason ** checkAcross (recordGeneration op) np = Conflicts cs)

||| Why a draft may activate its generation: its write functions serve beside the committed ones (or nothing is
||| committed), or they cannot and the committed generation retires with this folder (the installation declared it,
||| Migrate.Auth.RetiresPredecessor, and the snapshot's window is alone, why `breaking`).
public export
data Admitted : History Snapshot -> Target ev -> Type where
  ServesBeside : (0 beside : RunsBeside prior goal) -> Admitted prior goal
  RetiresCommitted : (0 apart : ApartFrom goal.committed goal.locks) -> Admitted (Installed s) goal
=======
||| Whether a target's write functions may serve beside its committed generation's: a fresh installation has none; an
||| installed one's recorded catalogue and lock plan run together with the target's (Analysis.Robust.checkAcross:
||| the union of both generations' programs, each under its own locks, has no dangerous cycle and a row order), so
||| activating the new generation while bindings of the old one still serve can neither lose READ COMMITTED
||| robustness nor deadlock.
public export
RunsBeside : Previous -> Target lockEv -> Type
RunsBeside FreshInstallation _ = ()
RunsBeside (Installed s) t = checkAcross (snapshotCatalogue s) (snapshotLocks s) t.locks = RunsTogether
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511

||| A migration drafted from a previous snapshot to a target: nothing to write (the next snapshot is the committed
||| one), the snapshot alone written (the description or the bound contracts changed and no installed object did, or a
||| fresh installation installs no object), or a folder: one transaction's changes, verified (locks, views, roles) as
||| exactly that transaction against the previous objects and the next ones, which its files are printed from, and the
||| snapshot after it. A draft that changes nothing carries, erased, that its two catalogs are one (Migrate.Sequence). A
||| folder's changes are a proposal of its installation's steps: their dependency order is proved by Migrate.Coordinated
||| over every installation's catalog at once, since an import's steps read objects its publisher holds.
public export
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
data Draft : {0 ev : Evidence} -> History Snapshot -> Target ev -> Type where
  Unchanged : {0 prior : History Snapshot} -> {0 goal : Target ev}
           -> {0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (previousObjects prior)) [] (storedCatalog (nextObjects prior goal))}
           -> Draft prior goal
  Restamped : {0 prior : History Snapshot} -> {0 goal : Target ev} -> {0 admitted : Admitted prior goal}
           -> {0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (previousObjects prior)) [] (storedCatalog (nextObjects prior goal))}
           -> (next : Snapshot) -> Draft prior goal
  Drafted   : {0 prior : History Snapshot} -> {0 goal : Target ev} -> {0 admitted : Admitted prior goal} -> (plan : NonEmpty (DdlChange ev))
           -> (0 inTx : All RunsInTransaction (neToList plan))
           -> (0 ok : Verified (previousObjects prior) (nextObjects prior goal) Graph.noRenames [InOne plan inTx])
=======
data Draft : {0 lockEv : DeclPath -> List LockKey -> Type} -> Previous -> Target lockEv -> Type where
  Unchanged : {0 prior : Previous} -> {0 goal : Target lockEv} -> Draft prior goal
  Restamped : {0 prior : Previous} -> {0 goal : Target lockEv} -> {auto 0 beside : RunsBeside prior goal} -> (next : Snapshot)
           -> Draft prior goal
  Drafted   : {0 prior : Previous} -> {0 goal : Target lockEv} -> {auto 0 beside : RunsBeside prior goal} -> (plan : NonEmpty (DdlChange lockEv))
           -> (0 ok : Verified (previousObjects prior) (nextObjects prior goal) Graph.noRenames [InOne plan])
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
           -> (next : Snapshot) -> Draft prior goal

-- Printing a plan ---------------------------------------------------------------------------------------------------

digitsOf : Nat -> Nat
digitsOf n = length (show n)

padded : Nat -> Nat -> String
padded width n = let s = show n in replicate (minus width (length s)) '0' ++ s

-- One change's file: its statements, each ended. Every file of a folder runs in the folder's one transaction, in name
-- order; the ordinals are zero-padded to one width, so the names ascend in the plan's order.
fileOf : Nat -> (Nat, DdlChange ev) -> FolderFile
fileOf width (i, c) = MkFolderFile (padded width i ++ ".sql") (concatMap (\s => s ++ ";\n") (neToList (printChange c)))

||| A draft's folder files, one per change of its one transaction, in the plan's order, numbered from 1; none for a
||| draft that writes no folder. Only a verified plan prints.
export
draftFiles : Draft prior goal -> List FolderFile
draftFiles (Drafted plan _ _ _) =
  let width = max 3 (digitsOf (neLength plan))
      MkNonEmpty c cs = plan in
  fileOf width (1, c) :: map (fileOf width) (zip [2 .. S (length cs)] cs)
draftFiles _ = []

-- Building the plan -------------------------------------------------------------------------------------------------

notYet : RefusalAt -> Unimplemented -> Refusal
notYet at construct = MkRefusal at (NotImplemented construct)

-- A stored relation's name, as the author's refusals spell it.
relationOf : QualCatalog -> QualName
relationOf q = MkQualName (MkSchemaName (catalogText q.schema)) (catalogText q.name)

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
  if any (dropsWhole (relationOf q)) ds then [] else [MkRefusal (InDescription []) (DropNotAuthorized (MkTarget (RelTarget (relationOf q))))]
dropRefusals _ _ = []

-- Whether some dropped table is the relation a drop entry names.
usedBy : List StoredObject -> DropEntry -> Bool
usedBy dropped d = any (\o => case o of
                                MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ _ _ => dropsWhole (relationOf q) d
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

-- A login whose CONNECTION LIMIT alone changed, as the target states it: altered in place when its previous stored form
-- is exactly the target's role with its previous limit (any other change to a role is not drafted yet).
loginAltered : List (DbObject ev) -> StoredObject -> Lookup (DdlChange ev)
loginAltered goal old@(MkStoredObject k KRole _ _ _ (RoleParts (LoginSessions was)) _ _ _) =
  firstFound alter goal
  where
    same : RoleObj -> Bool
    same r = storedOf {ev} (DbRole r) == old
    alter : DbObject ev -> Lookup (DdlChange ev)
    alter (DbRole (MkRoleObj n LoginRole c)) =
      if andB (roleKey n == k) (same (MkRoleObj n LoginRole was)) then Found (AlterLoginLimit (MkRoleObj n LoginRole c) IsLoginRole) else Missing
    alter (DbRole (MkRoleObj n PsqlLoginRole c)) =
      if andB (roleKey n == k) (same (MkRoleObj n PsqlLoginRole was)) then Found (AlterLoginLimit (MkRoleObj n PsqlLoginRole c) IsPsqlLogin) else Missing
    alter _ = Missing
loginAltered _ _ = Missing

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

-- How one created object enters the transaction: created by its own CREATE, an index built in the transaction, a
-- foreign key added and validated at once.
createChange : DbObject ev -> DdlChange ev
createChange (DbForeignKey fk)     = AddForeignKeyValid fk
createChange (DbIndex i)           = CreateIndexPlain i
createChange o@(DbSchema _)        = Create o Refl
createChange o@(DbRole _)          = Create o Refl
createChange o@(DbMembership _)    = Create o Refl
createChange o@(DbDomain _)        = Create o Refl
createChange o@(DbComposite _)     = Create o Refl
createChange o@(DbTable _)         = Create o Refl
createChange o@(DbView _)          = Create o Refl
createChange o@(DbFunction _)      = Create o Refl
createChange o@(DbWriteFunction _) = Create o Refl
createChange o@(DbGrant _ _)       = Create o Refl
createChange o@(DbRlsEnable _)     = Create o Refl
createChange o@(DbRlsPolicy _)     = Create o Refl
createChange o@(DbPublicRevoke _ _) = Create o Refl

-- Whether an object belongs to a dropped table: an index or a foreign key of it, which its DROP TABLE removes.
ofDroppedTable : TotalMap ObjKey () -> StoredObject -> Bool
ofDroppedTable gone o = case o.kind of
  KIndex      => ownerIn gone o
  KForeignKey => ownerIn gone o
  _           => False

-- The transaction's changes: every creation in install order, every login altered in place, every data step in the
-- order the author gave them (each calls a function the target installs, over the target's tables), then every drop,
-- dependents first.
changes : (drops : List StoredObject) -> (creates : List (DbObject ev)) -> (alters : List (DdlChange ev))
       -> (steps : List (DdlChange ev)) -> List (DdlChange ev)
changes drops creates alters steps =
  let gone = mapFromList (map (\o => (o.key, ())) (filter (\o => case o.kind of { KTable => True; _ => False }) drops)) in
  map createChange creates ++ alters ++ steps ++ map DropStored (filter (not . ofDroppedTable gone) drops)

<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
-- The next snapshot at an ordinal, keeping this window, or the engine's own fault (a contract id or an object key given
-- twice, or a window the ordinal cannot hold).
snapshotAt : Nat -> Keeps -> History Snapshot -> Target ev -> Outcome Snapshot
snapshotAt n keeps prior t =
  case mkSnapshot t.root t.description t.adviceMode n t.contract keeps (nextObjects prior t) t.codebook of
=======
-- The next snapshot at an ordinal, or the engine's own fault (a contract id or an object key given twice).
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
snapshotAt : Nat -> Previous -> Target lockEv -> Outcome Snapshot
snapshotAt n prior t =
  case mkSnapshot t.root t.description t.adviceMode n t.contract t.retained (nextObjects prior t) t.catalogue t.locks.plan of
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
=======
snapshotAt : Nat -> List InstallationContract -> History Snapshot -> Target ev -> Outcome Snapshot
snapshotAt n window prior t =
  case mkSnapshot t.root t.description t.adviceMode n t.contract window (nextObjects prior t) (recordGeneration t.locks) t.codebook of
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
    Built s => Done s
    DuplicateContract _ => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceContract WholeInstallation))
    DuplicateObject k => Internal (MkIce InMigrateDraft (TwoWhereOne TwiceObject WholeInstallation))
    WindowUnheld _ _ => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))

-- The committed snapshot's generation ordinal, kept when nothing changes: a fresh installation's first is 0.
committedOrdinal : History Snapshot -> Nat
committedOrdinal Fresh = 0
committedOrdinal (Installed s) = (snapshotGeneration s).ordinal

-- The committed snapshot's window as what it keeps: its previous contract is the one it accepts besides its own.
committedKeeps : Snapshot -> Outcome Keeps
committedKeeps s = case snapshotWindow s of
  WindowAlone why => Done (KeepsAlone why)
  WindowAdjacent d => case filter (\c => contractId c == d) (snapshotAccepted s) of
    c :: _ => Done (KeepsPrevious c)
    [] => Internal (MkIce InMigrateDraft (Rejected WindowMisplaced WholeInstallation))

-- The next snapshot: the committed one itself when the target changes nothing and the folder runs no data step (no new
-- generation; it keeps its exact window), or the next generation's under the window this draft decided, one ordinal past the committed one's (0 for a
-- fresh installation's first folder).
data NextSnapshot = SnapshotUnchanged Snapshot | SnapshotAdvanced Snapshot

nextOf : NextSnapshot -> Snapshot
nextOf (SnapshotUnchanged s) = s
nextOf (SnapshotAdvanced s) = s

<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
-- The target's snapshot at the committed ordinal and window is the committed snapshot when its canonical text is the
-- committed one's (Snapshot holds no other equality). Only a target serving the committed contract can be it: one
-- serving another (back to the committed window's previous contract included, which the committed window cannot hold
-- beside itself) advances.
nextSnapshot : History Snapshot -> Target ev -> Keeps -> (steps : List (DdlChange ev)) -> Outcome NextSnapshot
nextSnapshot Fresh t keeps _ = mapOutcome SnapshotAdvanced (snapshotAt 0 keeps Fresh t)
nextSnapshot prior@(Installed s) t keeps steps =
  if contractId t.contract /= (snapshotGeneration s).contract || not (null steps)
    then mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) keeps prior t) else
  andThen (committedKeeps s) (\kept =>
  andThen (snapshotAt (committedOrdinal prior) kept prior t) (\same =>
    if printJson (snapshotJson s) == printJson (snapshotJson same)
      then Done (SnapshotUnchanged same)
      else mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) keeps prior t)))
=======
-- The target's snapshot at the committed ordinal is the committed snapshot when its canonical text is the committed
-- one's (Snapshot holds no other equality).
nextSnapshot : History Snapshot -> Target ev -> Outcome NextSnapshot
nextSnapshot prior t =
  andThen (snapshotAt (committedOrdinal prior) (keptWindow prior t) prior t) (\same =>
    case prior of
      Fresh => Done (SnapshotAdvanced same)
      Installed s =>
        if printJson (snapshotJson s) == printJson (snapshotJson same)
          then Done (SnapshotUnchanged same)
          else mapOutcome SnapshotAdvanced (snapshotAt (S (committedOrdinal prior)) t.retained prior t))
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f

refusedOr : List Refusal -> Outcome a -> Outcome a
refusedOr [] o = o
refusedOr (r :: rs) _ = Refused (MkNonEmpty r rs)

-- What the gate refused, as the author's refusal: the change needs a statement this folder cannot run in one transaction.
lockRefusal : Unsafety -> Refusal
lockRefusal u = notYet (InDescription []) (StatementOutsideTransaction (unsafeStatement u))

-- The plan, a proposal of the installation's steps (its order is proved over every part's catalog at once by
-- Migrate.Coordinated, whose one transaction is what runs: an import's steps read its publisher's objects, which no
-- installation's own catalog holds), verified as the one transaction it prints: the lock gate, the views' identity and the roles. A lock
-- refusal is the author's change needing a non-transactional statement; a view or role refusal is the drafter's own fault.
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
verified : (0 pg : Pg19Assumed) -> (prior : History Snapshot) -> (goal : Target ev) -> (0 _ : Admitted prior goal)
        -> (plan : NonEmpty (DdlChange ev)) -> (0 inTx : All RunsInTransaction (neToList plan)) -> Snapshot
        -> Outcome (Draft prior goal)
verified pg prior goal admitted plan inTx next =
  case decideMigration (axiomHolds pg AxDdlLockTable) (previousObjects prior) (nextObjects prior goal) noRenames [InOne plan inTx] of
    MigrationPasses ok => Done (Drafted {admitted} plan inTx ok next)
=======
verified : (0 pg : Pg19Assumed) -> (prior : Previous) -> (goal : Target lockEv) -> (0 _ : RunsBeside prior goal)
        -> NonEmpty (DdlChange lockEv) -> Snapshot -> Outcome (Draft prior goal)
verified pg prior goal together plan next =
  case decideMigration (axiomHolds pg AxDdlLockTable) (previousObjects prior) (nextObjects prior goal) noRenames [InOne plan] of
    MigrationPasses ok => Done (Drafted {beside = together} plan ok next)
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
    LocksRejected (MkNonEmpty u us) => Refused (MkNonEmpty (lockRefusal u) (map lockRefusal us))
    ViewsRejected _ => Internal (MkIce InMigrateDraft (Rejected ViewIdentityLost WholeInstallation))
    RolesRejected _ => Internal (MkIce InMigrateDraft (Rejected RoleBroken WholeInstallation))

-- The previous snapshot names the target's installation.
sameRoot : History Snapshot -> Target ev -> Bool
sameRoot Fresh _ = True
sameRoot (Installed s) t = snapshotRoot s == t.root

<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
-- A refusal of the installation's declared retirement (the configuration's `retirements` entry for its root, carried as
-- its request entry's retirePredecessor), at the installation: its message names the entry and the fix.
retireRefusal : RefusalKind -> Outcome a
retireRefusal k = Refused (MkNonEmpty (MkRefusal (InDescription []) k) [])

-- What checkAcross decides over a committed plan: its proof either way.
data Across : {cat : Catalogue} -> Committed -> RobustPlan cat -> Type where
  Together : (0 ok : Beside c np) -> Across c np
  Apart : (cs : NonEmpty ConflictReason) -> (0 ok : ApartFrom c np) -> Across c np

across : {cat : Catalogue} -> (c : Committed) -> (np : RobustPlan cat) -> Outcome (Across c np)
across NothingCommitted _ = Internal (MkIce InMigrateDraft (Unproduced ShapeUncommittedTarget WholeInstallation))
across (CommittedPlan _ op _ _) np with (checkAcross (recordGeneration op) np) proof eq
  _ | RunsTogether = Done (Together eq)
  _ | Conflicts cs = Done (Apart cs (cs ** eq))

-- The window a draft keeps and why it may activate its generation, under the installation's declared retirement: a
-- fresh installation's first generation alone; one serving the committed contract again alone (the predecessor
-- retires by itself); one serving beside the committed generation adjacent to it; one that cannot serve beside it
-- alone, retiring the committed generation, only when the installation declares exactly that retirement. A declaration
-- naming another generation is stale, and one this draft has no use for is unused; an undeclared one the conflicts
-- need is refused with them, naming the fix.
place : (prior : History Snapshot) -> (t : Target ev) -> RetireDeclaration -> Outcome (Keeps, Admitted prior t)
place Fresh _ NoRetirement = Done (KeepsAlone AloneInitial, ServesBeside ())
place Fresh _ (RetiresPredecessor d) = retireRefusal (RetireUnused d NoCommittedGeneration)
place (Installed s) t retires =
  let n = (snapshotGeneration s).ordinal
      same = contractId t.contract == (snapshotGeneration s).contract in
  case retires of
    RetiresPredecessor d => if d /= n then retireRefusal (RetireStale d n) else declared n same
    NoRetirement => undeclared n same
  where
    declared : Nat -> Bool -> Outcome (Keeps, Admitted (Installed s) t)
    declared n True = retireRefusal (RetireUnused n ServesCommittedContract)
    declared n False = andThen (across t.committed t.locks) (\a => case a of
      Together _ => retireRefusal (RetireUnused n GenerationsRunTogether)
      Apart _ ok => Done (KeepsAlone (AloneBreaking n), RetiresCommitted ok))
    undeclared : Nat -> Bool -> Outcome (Keeps, Admitted (Installed s) t)
    undeclared n same = andThen (across t.committed t.locks) (\a => case a of
      Together ok => Done (if same then KeepsAlone AloneSame else KeepsPrevious (snapshotCurrent s), ServesBeside ok)
      Apart cs _ => retireRefusal (RetireUndeclared n (neMap besideConflict cs)))
=======
-- The decision of RunsBeside: its proof, or why the two generations cannot serve side by side.
beside : (prior : Previous) -> (t : Target lockEv) -> Either (NonEmpty ConflictReason) (RunsBeside prior t)
beside FreshInstallation _ = Right ()
beside (Installed s) t with (checkAcross (snapshotCatalogue s) (snapshotLocks s) t.locks) proof eq
  _ | RunsTogether = Right Refl
  _ | Conflicts rs = Left rs

-- A conflict refused: the new generation's write functions cannot serve beside the committed one's until the old
-- bindings are drained, which no migration does yet.
besideRefusal : ConflictReason -> Refusal
besideRefusal c =
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
  notYet (InDescription []) ("activating a generation whose write functions cannot serve beside the committed ones (drain the old bindings first): " ++ renderConflict c)
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
=======
  notYet (InDescription []) (GenerationBesideCommitted (besideConflict c))

-- The decision of Beside over a committed plan.
-- The decision of RunsBeside: its proof, or why the two generations cannot serve side by side.
beside : (prior : History Snapshot) -> (t : Target ev) -> Outcome (RunsBeside prior t)
beside Fresh _ = Done ()
beside (Installed s) t with (checkAcross (snapshotRecorded s) t.locks) proof eq
  _ | RunsTogether = Done Refl
  _ | Conflicts (MkNonEmpty c cs) = Refused (MkNonEmpty (besideRefusal c) (map besideRefusal cs))
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f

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
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
  andThen (place previous target auth.retires) (\(keeps, admitted) =>
  andThen (traverseO (stepCall target.root (targetObjects target) target.catalogue) auth.steps) (\steps =>
  andThen (nextSnapshot previous target keeps steps) (\decided =>
=======
  either (\(MkNonEmpty c cs) => Refused (MkNonEmpty (besideRefusal c) (map besideRefusal cs))) (\together =>
  andThen (nextSnapshot previous target) (\decided =>
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
  let next = nextOf decided
      olds = previousObjects previous
      news = snapshotObjects next in
  case diffStored olds news of
    Malformed _ => Internal (MkIce InMigrateDraft (Rejected SnapshotsDoNotDiff WholeInstallation))
    Diffed nominal content =>
      let createdKeys = mapFromList (map (\k => (k, ())) (concatMap (\c => case c of { Created n => [n.key]; _ => [] }) nominal))
          droppedAll = concatMap (\c => case c of { Dropped o => [o]; _ => [] }) nominal
          replaced = filter (\o => memberMap o.key createdKeys) droppedAll
          revoked = revokedOf previous (map storedOf (targetObjects target))
          dropped = filter (\o => not (memberMap o.key createdKeys)) droppedAll
          released = releasedOf previous target
          changed = concatMap (\c => case c of { Changed o _ => [o]; _ => [] }) nominal
          altered = map (\o => (o, loginAltered (targetObjects target) o)) changed
          alters = concatMap (\(_, a) => case a of { Found c => [c]; Missing => [] }) altered
          retained = contentObjects news
          installs = concatMap (\c => case c of { Install n => [(n.key, ())]; _ => [] }) content
          creating = unionMapWith (\a, _ => a) createdKeys (mapFromList installs)
          refusals = concatMap (\(o, a) => case a of { Found _ => []; Missing => [changedRefusal o] }) altered ++ map replacedRefusal replaced
                       ++ concatMap (retainedRefusals retained) dropped
                       ++ concatMap (dropRefusals auth.drops) dropped
                       ++ authorizationRefusals auth dropped in
      refusedOr refusals (
        andThen (ordered (.key) (.deps) (dropped ++ released ++ revoked)) (\dropOrder =>
        andThen (ordered objKey objDeps (filter (\o => memberMap (objKey o) creating) (targetObjects target))) (\createOrder =>
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
        case neFromList (changes (reverse dropOrder) createOrder alters steps) of
          EmptyList => case sequenced {ev} (previousObjects previous) (nextObjects previous target) [] of
            EffectsOutOfOrder _ => Internal (MkIce InMigrateDraft (Rejected PlanOutOfOrder WholeInstallation))
            EffectsInOrder settled =>
              Done (case decided of { SnapshotUnchanged _ => Unchanged {settled}; SnapshotAdvanced s => Restamped {admitted} {settled} s })
          HasElements (MkNonEmpty c cs) => let plan = MkNonEmpty (InstallExtensions (objExtensions (targetObjects target))) (c :: cs) in
            verified pg previous target admitted plan (allInTransaction (neToList plan)) next))))))
=======
        case neFromList (changes (reverse dropOrder) createOrder) of
          EmptyList => Done (case decided of { SnapshotUnchanged _ => Unchanged; SnapshotAdvanced s => Restamped {beside = together} s })
          HasElements plan => verified pg previous target together plan next))))) (beside previous target)
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
