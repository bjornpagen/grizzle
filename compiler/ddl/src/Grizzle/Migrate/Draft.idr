||| `grizzle migrate new`'s drafter: an installation's next migration folder and snapshot, from its committed snapshot
||| (or none, a fresh installation) and the objects its accepted schema installs.
|||
||| The next objects are stored (Ddl.Codec) and diffed against the committed snapshot's (Migrate.Graph); the changes are
||| put in one plan, expand before contract, whose order is derived, never chosen per case: every creation in one
||| transaction, each object after what its CREATE resolves, a foreign key added NOT VALID; each index built
||| CONCURRENTLY alone; each foreign key added validated in a transaction of its own (no scan holds the snapshot of
||| another); then the contraction: each index of a surviving table dropped CONCURRENTLY alone, and every other drop in
||| one transaction, dependents first (an index of a dropped table goes with its table). So nothing the next schema
||| holds is missing while a file runs, and no row is dropped before every new constraint has been verified. The plan
||| exists only with the gate's proof that it is safe on a live installation (Migrate.Gate `PlanSafe`) over the
||| previous snapshot's foreign keys and the domains of both, and the folder's files are printed from the plan itself,
||| one file per transaction, so no file states what the gate did not check.
|||
||| A table the committed snapshot holds and the next does not loses its rows: it is dropped only when the author's
||| authorization names it (`--drop`, GZ1001 otherwise), and an authorization entry the plan never uses is refused.
||| Not drafted yet, each refused GZ0090 where it stands, never guessed: an object changed in place (a table gaining a
||| column, a retyped domain), an object replaced under its key by one of another kind, a rename, and a drop that a
||| content-addressed object the installation keeps for `grizzle gc` still depends on.
module Grizzle.Migrate.Draft

import Data.List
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
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Graph
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Kinds

%default total

-- The inputs --------------------------------------------------------------------------------------------------------

||| What an installation held before this migration: nothing (no folder `migrations/<root>/` yet), or its committed
||| snapshot.
public export
data Previous : Type where
  FreshInstallation : Previous
  Installed         : Snapshot -> Previous

||| What the accepted schema compiles to: the installation's root, the digest of its description, the plan-advice mode,
||| the contract ids it serves, every object it installs, its program catalogue and its lock plan.
public export
record Target (0 lockEv : DeclPath -> List LockKey -> Type) where
  constructor MkTarget
  root        : RootName
  description : Digest
  adviceMode  : AdviceMode
  contracts   : List Digest
  objects     : List (DbObject lockEv)
  catalogue   : Catalogue
  locks       : LockPlan

||| The schema's own objects (Ddl.Objects) as the objects an installation holds: its schemas, domains, tables, foreign
||| keys and indexes.
export
schemaDbObjects : SchemaObjects -> List (DbObject lockEv)
schemaDbObjects s =
  map DbSchema s.schemas ++ map DbDomain s.domains ++ map DbTable s.tables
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

||| The foreign keys a previous snapshot holds: the live ones a plan starts from.
public export
previousFks : Previous -> List StoredObject
previousFks FreshInstallation = []
previousFks (Installed s) = filter (\o => case o.kind of { KForeignKey => True; _ => False }) (snapshotObjects s)

domainKeys : List (DbObject lockEv) -> List ObjKey
domainKeys [] = []
domainKeys (DbDomain d :: os) = objKey (the (DbObject lockEv) (DbDomain d)) :: domainKeys os
domainKeys (_ :: os) = domainKeys os

||| The domains of the previous snapshot and of the target.
public export
draftDomains : Previous -> Target lockEv -> List ObjKey
draftDomains FreshInstallation t = domainKeys t.objects
draftDomains (Installed s) t =
  map (.key) (filter (\o => case o.kind of { KDomain => True; _ => False }) (snapshotObjects s)) ++ domainKeys t.objects

||| A migration drafted from a previous snapshot to a target: nothing to write (the next snapshot is the committed
||| one), the snapshot alone written (the description or the served contracts changed and no installed object did, or a
||| fresh installation installs no object), or a folder: a plan the gate passed over this previous snapshot's foreign
||| keys and both sides' domains, which its files are printed from, and the snapshot after it.
public export
data Draft : Previous -> Target lockEv -> Type where
  Unchanged : Draft prior goal
  Restamped : (next : Snapshot) -> Draft prior goal
  Drafted   : (plan : NonEmpty (Transaction lockEv))
           -> (0 safe : PlanSafe (previousFks prior) (draftDomains prior goal) (neToList plan))
           -> (next : Snapshot) -> Draft prior goal

-- Printing a plan ---------------------------------------------------------------------------------------------------

digitsOf : Nat -> Nat
digitsOf n = length (show n)

padded : Nat -> Nat -> String
padded width n = let s = show n in replicate (minus width (length s)) '0' ++ s

statementsText : List (DdlChange lockEv) -> String
statementsText cs = concatMap (\c => concatMap (\s => s ++ ";\n") (neToList (printChange c))) cs

-- A transaction's file: `<n>-transaction.sql` holds statements run in one transaction; `<n>-alone.sql` holds the one
-- statement that runs outside any transaction block. The ordinals are zero-padded to one width, so the files' names
-- ascend in the plan's order.
fileOf : Nat -> (Nat, Transaction lockEv) -> FolderFile
fileOf width (i, InOne cs) = MkFolderFile (padded width i ++ "-transaction.sql") (statementsText (neToList cs))
fileOf width (i, Alone c)  = MkFolderFile (padded width i ++ "-alone.sql") (statementsText [c])

planFiles : NonEmpty (Transaction lockEv) -> List FolderFile
planFiles txs =
  let width = max 4 (digitsOf (neLength txs))
      MkNonEmpty t ts = txs in
  fileOf width (1, t) :: map (fileOf width) (zip [2 .. S (length ts)] ts)

||| A draft's folder files, one per transaction of its plan, in the plan's order, numbered from 1; none for a draft
||| that writes no folder.
export
draftFiles : Draft prior goal -> List FolderFile
draftFiles (Drafted plan _ _) = planFiles plan
draftFiles _ = []

-- Building the plan -------------------------------------------------------------------------------------------------

notYet : RefusalAt -> String -> Refusal
notYet at construct = MkRefusal at (NotImplemented construct)

keyText : ObjKey -> String
keyText k = joinBy "." k.parts

kindName : ObjKind -> String
kindName = kindText

-- A stored table's relation, by its key's schema and name.
relationOfKey : ObjKey -> Lookup QualName
relationOfKey (MkObjKey KeyTypeRel [s, n]) = Found (MkQualName (MkSchemaName s) n)
relationOfKey _ = Missing

sameRelation : QualName -> QualName -> Bool
sameRelation a b = eqSchemaName a.schema b.schema && a.name == b.name

-- Whether a drop entry names this whole relation.
dropsWhole : QualName -> DropEntry -> Bool
dropsWhole q d = case qualifiedPart d.name of
  WholeRelation => sameRelation (qualifiedRelation d.name) q
  Attribute _   => False

-- A dropped object's refusal when it loses rows no `--drop` names: a table dropped (or replaced under its key by an
-- object of another kind) without its relation named whole.
dropRefusals : List DropEntry -> StoredObject -> List Refusal
dropRefusals ds o = case (o.kind, relationOfKey o.key) of
  (KTable, Found q) =>
    if any (dropsWhole q) ds then [] else [MkRefusal (InDescription []) (DropNotAuthorized q WholeRelation)]
  (KTable, Missing) =>
    [MkRefusal (InDescription []) (DropNotAuthorized (MkQualName (MkSchemaName "") (keyText o.key)) WholeRelation)]
  _ => []

-- Whether some dropped table is the relation a drop entry names.
usedBy : List StoredObject -> DropEntry -> Bool
usedBy dropped d = any (\o => case (o.kind, relationOfKey o.key) of
                                (KTable, Found q) => dropsWhole q d
                                _ => False) dropped

-- The authorization's entries the plan never uses, and the renames it does not apply yet.
authorizationRefusals : MigrationAuth -> List StoredObject -> List Refusal
authorizationRefusals auth dropped =
  map (\r => notYet (InAuthorization r.renameAt) ("applying the rename " ++ fst (renameTexts r.target) ++ " to "
                                                  ++ snd (renameTexts r.target)))
      auth.renames
    ++ map (\d => MkRefusal (InAuthorization d.dropAt) (DropUnused (qualifiedText d.name)))
           (filter (not . usedBy dropped) auth.drops)
    ++ map (\f => MkRefusal (InAuthorization f.fillAt) (FillUnused (fillColumnText f))) auth.fills

-- An object changed in place under one key: not drafted yet.
changedRefusal : StoredObject -> Refusal
changedRefusal o = notYet (InDescription []) ("changing the installed " ++ kindName o.kind ++ " " ++ keyText o.key ++ " in place")

-- An object replaced under its key by one of another kind: its drop would leave the key empty while the plan runs.
replacedRefusal : StoredObject -> Refusal
replacedRefusal o =
  notYet (InDescription []) ("replacing the installed " ++ kindName o.kind ++ " " ++ keyText o.key ++ " by an object of another kind")

-- A drop a retained content-addressed object (kept for `grizzle gc`) depends on: PostgreSQL refuses it (no CASCADE).
retainedRefusals : List StoredObject -> StoredObject -> List Refusal
retainedRefusals retained o = case filter (\r => any (== o.key) r.deps) retained of
  [] => []
  (r :: _) => [notYet (InDescription []) ("dropping the installed " ++ kindName o.kind ++ " " ++ keyText o.key
                 ++ " while " ++ kindName r.kind ++ " " ++ keyText r.key ++ ", kept for grizzle gc, depends on it")]

-- What the gate refused, in words.
unsafetyText : Unsafety -> String
unsafetyText (LockStopsTraffic t k _)         = "op " ++ show (ddlOpNumber k) ++ " stops traffic on " ++ keyText t
unsafetyText (PreconditionNotHeld k _)        = "op " ++ show (ddlOpNumber k) ++ " lacks a precondition"
unsafetyText (SubjectNotNamed k _)            = "op " ++ show (ddlOpNumber k) ++ " names no table for a lock subject"
unsafetyText (DomainHoldersUnknown k)         = "op " ++ show (ddlOpNumber k) ++ " locks the unknown holders of a domain"
unsafetyText (DropsForeignKeyAsConstraint t)  = "a foreign key of " ++ keyText t ++ " dropped as a constraint"
unsafetyText (WrongTxMode k)                  = "op " ++ show (ddlOpNumber k) ++ " in the wrong transaction mode"
unsafetyText StopsTrafficWhileTouchingRows    = "a transaction stops traffic while it touches rows"
unsafetyText (ValidatesUnadded k)             = "op " ++ show (ddlOpNumber k) ++ " validates a constraint never added"
unsafetyText (LeftNotValid k)                 = "op " ++ show (ddlOpNumber k) ++ " leaves a constraint NOT VALID"

-- The objects of `os` in an order where each follows every object of `os` it depends on, or a dependency cycle (an
-- internal error: the engine's objects never form one).
ordered : (a -> ObjKey) -> (a -> List ObjKey) -> List a -> Outcome (List a)
ordered keyOf depsOf os =
  let byKey = mapFromList (map (\o => (keyOf o, o)) os)
      edges = concatMap (\o => map (\d => (d, keyOf o)) (filter (\d => d /= keyOf o && memberMap d byKey) (depsOf o))) os in
  case topoSort (graphFromEdges (map keyOf os) edges) of
    Ordered ks => Done (concatMap (\k => case lookupMap k byKey of { Found o => [o]; Missing => [] }) ks)
    Cyclic (MkNonEmpty k ks) =>
      Internal (MkIce ("Migrate.Draft: the objects' dependencies form a cycle through " ++ joinBy ", " (map keyText (k :: ks))))

-- How one created object enters the plan: created in the creating transaction, a foreign key added NOT VALID there and
-- validated in the last transaction, an index built CONCURRENTLY alone.
data Entry : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  Creates   : DdlChange lockEv -> Entry lockEv
  AddsFk    : ForeignKeyObj -> Entry lockEv
  BuildsIdx : IndexObj -> Entry lockEv

entryOf : DbObject lockEv -> Entry lockEv
entryOf (DbForeignKey fk) = AddsFk fk
entryOf (DbIndex i)       = BuildsIdx i
entryOf o@(DbSchema _)        = Creates (Create o Refl)
entryOf o@(DbRole _)          = Creates (Create o Refl)
entryOf o@(DbMembership _)    = Creates (Create o Refl)
entryOf o@(DbDomain _)        = Creates (Create o Refl)
entryOf o@(DbComposite _)     = Creates (Create o Refl)
entryOf o@(DbTable _)         = Creates (Create o Refl)
entryOf o@(DbView _)          = Creates (Create o Refl)
entryOf o@(DbFunction _)      = Creates (Create o Refl)
entryOf o@(DbWriteFunction _) = Creates (Create o Refl)
entryOf o@(DbGrant _ _)       = Creates (Create o Refl)
entryOf o@(DbRlsEnable _)     = Creates (Create o Refl)
entryOf o@(DbRlsPolicy _)     = Creates (Create o Refl)
entryOf o@(DbPublication _)   = Creates (Create o Refl)

-- The changes of the creating transaction: each object created or its foreign key added NOT VALID, in install order.
creating : List (Entry lockEv) -> List (DdlChange lockEv)
creating = concatMap (\e => case e of
  Creates c => [c]
  AddsFk fk => [AddNotValid (ForeignKeyAdd fk)]
  BuildsIdx _ => [])

building : List (Entry lockEv) -> List (Transaction lockEv)
building = concatMap (\e => case e of
  BuildsIdx i => [Alone (CreateIndexConcurrently i)]
  _ => [])

validating : List (Entry lockEv) -> List (Transaction lockEv)
validating = concatMap (\e => case e of
  AddsFk fk => [InOne (neSingleton (ValidateConstraint (ForeignKeyAdd fk)))]
  _ => [])

isIndex : StoredObject -> Bool
isIndex o = case o.kind of
  KIndex => True
  _      => False

isTable : StoredObject -> Bool
isTable o = case o.kind of
  KTable => True
  _      => False

inOne : List (DdlChange lockEv) -> List (Transaction lockEv)
inOne cs = case neFromList cs of
  HasElements ne => [InOne ne]
  EmptyList      => []

-- The plan's transactions, expand before contract: the creations in one transaction (a foreign key added NOT VALID),
-- each index built alone, each foreign key validated in a transaction of its own; then each index of a surviving
-- table dropped alone, and every other drop, dependents first, in one transaction. An index of a dropped table is
-- dropped with its table.
transactions : (drops : List StoredObject) -> (creates : List (DbObject lockEv)) -> List (Transaction lockEv)
transactions drops creates =
  let entries = map entryOf creates
      goneTables = map (.key) (filter isTable drops)
      ownIndex = \o => isIndex o && any (\d => any (== d) goneTables) o.deps in
  inOne (creating entries)
    ++ building entries
    ++ validating entries
    ++ map (Alone . DropStored) (filter (\o => isIndex o && not (ownIndex o)) drops)
    ++ inOne (map DropStored (filter (not . isIndex) drops))

-- The next snapshot, or the engine's own fault (a contract id or an object key given twice).
nextSnapshot : Target lockEv -> Outcome Snapshot
nextSnapshot t =
  case mkSnapshot t.root t.description t.adviceMode t.contracts (map storedOf t.objects) t.catalogue t.locks of
    Built s => Done s
    DuplicateContract _ => Internal (MkIce "Migrate.Draft: the target serves one contract id twice")
    DuplicateObject k => Internal (MkIce ("Migrate.Draft: the target installs two objects under " ++ keyText k))

previousObjects : Previous -> List StoredObject
previousObjects FreshInstallation = []
previousObjects (Installed s) = snapshotObjects s

-- Whether the next snapshot's text is the committed one's.
sameSnapshot : Previous -> Snapshot -> Bool
sameSnapshot FreshInstallation _ = False
sameSnapshot (Installed s) n = printJson (snapshotJson s) == printJson (snapshotJson n)

refusedOr : List Refusal -> Outcome a -> Outcome a
refusedOr [] o = o
refusedOr (r :: rs) _ = Refused (MkNonEmpty r rs)

-- The plan through the gate: its proof over the previous snapshot's foreign keys and both sides' domains, or what the
-- gate refused (the drafter's own fault: it schedules only what the gate passes).
gated : (0 pg : Pg19Assumed) -> (previous : Previous) -> (target : Target lockEv) -> NonEmpty (Transaction lockEv) -> Snapshot
     -> Outcome (Draft previous target)
gated pg previous target plan next =
  case decidePlan (axiomHolds pg AxDdlLockTable) (previousFks previous) (draftDomains previous target) (neToList plan) of
    PlanPasses safe => Done (Drafted plan safe next)
    PlanFails (MkNonEmpty u us) =>
      Internal (MkIce ("Migrate.Draft: the gate refused the drafted plan: " ++ joinBy "; " (map unsafetyText (u :: us))))

-- The previous snapshot names the target's installation.
sameRoot : Previous -> Target lockEv -> Bool
sameRoot FreshInstallation _ = True
sameRoot (Installed s) t = userNameText (snapshotRoot s) == userNameText t.root

||| The next migration of an installation: its committed snapshot (or none) against the objects its accepted schema
||| installs, under the author's authorization. O((n + m) log (n + m)) in the previous and next objects, plus the
||| gate's.
export
draft : (0 pg : Pg19Assumed) -> (previous : Previous) -> (target : Target lockEv) -> MigrationAuth
     -> Outcome (Draft previous target)
draft pg previous target auth =
  if not (sameRoot previous target) then Internal (MkIce "Migrate.Draft: the committed snapshot is another installation's") else
  andThen (nextSnapshot target) (\next =>
  let olds = previousObjects previous
      news = snapshotObjects next in
  case diffStored olds news of
    Malformed _ => Internal (MkIce "Migrate.Draft: the committed snapshot and the next one do not diff")
    Diffed nominal content =>
      let createdKeys = concatMap (\c => case c of { Created n => [n.key]; _ => [] }) nominal
          droppedAll = concatMap (\c => case c of { Dropped o => [o]; _ => [] }) nominal
          replaced = filter (\o => any (== o.key) createdKeys) droppedAll
          dropped = filter (\o => not (any (== o.key) createdKeys)) droppedAll
          changed = concatMap (\c => case c of { Changed o _ => [o]; _ => [] }) nominal
          retained = filter (\o => case addressingOf olds o of { ContentAddressed => True; Nominal => False }) olds
          creating = mapFromList (map (\k => (k, ())) (createdKeys ++ concatMap (\c => case c of { Install n => [n.key]; _ => [] }) content))
          refusals = map changedRefusal changed ++ map replacedRefusal replaced
                       ++ concatMap (retainedRefusals retained) dropped
                       ++ concatMap (dropRefusals auth.drops) dropped
                       ++ authorizationRefusals auth dropped in
      refusedOr refusals (
        andThen (ordered (.key) (.deps) dropped) (\dropOrder =>
        andThen (ordered objKey objDeps (filter (\o => memberMap (objKey o) creating) target.objects)) (\createOrder =>
        case neFromList (transactions (reverse dropOrder) createOrder) of
          EmptyList => Done (if sameSnapshot previous next then Unchanged else Restamped next)
          HasElements plan => gated pg previous target plan next))))
