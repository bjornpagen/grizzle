||| The gate a migration plan passes before it prints: every statement checked as the change it is, and every transaction
||| checked over every lock it keeps until COMMIT.
|||
||| One representation, derived, never passed beside it: a change's statement kind (`opKindOf`, its row of Migrate.Axioms'
||| lock and rewrite table, which gives its locks, costs and transaction mode), the tables its locks fall on
||| (`subjectsOf`, read off the change: its table, a foreign key's referenced table, the relations a view, policy or
||| SQL body reads, the tables a publication drops; and `stateSubjects`, read off the plan so far: a dropped table's
||| foreign keys' referenced tables, and a data step's written tables' live foreign keys' referenced tables), the
||| relations new in its transaction (whether empty tables created `Written` and not yet written to, or populated
||| relations: invisible to other sessions; and for `AddForeignKey Validated` on a `CreatedEmpty` table, PostgreSQL 19's
||| `RI_Initial_Check` reads zero rows of the referenced table, so an existing referenced table still records
||| `ShareRowExclusive` with `CatalogOnly` cost rather than `ScanRows`),
||| and the preconditions its row relies on, each established by the change or the plan before it (`holds`, over
||| the forward pass `Prefix`): a constant missing-value default by the added column's type, a dropped column by the live
||| foreign keys (the previous snapshot's, then the plan's adds and drops); a table the plan renamed, moved,
||| renamed a column of or dropped a constraint of has no established fact (fail closed).
|||
||| A plan passes when no statement takes a traffic-stopping lock on an existing table while touching its rows, no
||| precondition is missing (every change runs in a transaction block: inTransaction), no transaction keeps a
||| traffic-stopping lock while any of its statements touches rows (so an ADD CHECK NOT VALID and its VALIDATE never
||| share one), and every constraint added NOT VALID is validated in a later transaction of the plan
||| (new writes enforced from the ADD's commit, old rows verified at the VALIDATE's). A lock on the tables holding a
||| domain is not checked: the plan does not know them, so it fails closed. `PlanSafe` is made only by `decidePlan`.
module Grizzle.Migrate.Gate

import Data.List
import public Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Ddl.Law
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import public Grizzle.Migrate.Axioms

%default total

-- What a change is

public export
addKind : NotValidAdd -> DdlOpKind
addKind (CheckAdd _ _ _)   = AddCheck NotValid
addKind (ForeignKeyAdd _)  = AddForeignKey NotValid
addKind (NotNullAdd _ _ _) = AddNotNull NotValid

public export
validateKind : NotValidAdd -> DdlOpKind
validateKind (CheckAdd _ _ _)   = ValidateCheck
validateKind (ForeignKeyAdd _)  = ValidateForeignKey
validateKind (NotNullAdd _ _ _) = ValidateNotNull

||| Undoing a grant: revoking it, or granting back what a revoke from PUBLIC took.
public export
undoGrantKind : GrantKey -> DdlOpKind
undoGrantKind (ConnectKey _)        = RevokeOnDatabase
undoGrantKind (UsageKey _ _)        = RevokeOnSchema
undoGrantKind (DeleteKey _ _)       = RevokeOnTable
undoGrantKind (LockShareKey _ _)    = RevokeOnTable
undoGrantKind (ColumnKey _ _ _ _)   = RevokeOnTable
undoGrantKind (PublicRevokeKey _)   = GrantOnFunction

||| A grant's row: USAGE on a schema, CONNECT on the database, any other privilege on a table (its grantee kind erased, so
||| the row is decided by the grant alone).
public export
grantKind : {0 k : RoleKind} -> GrantObj k -> DdlOpKind
grantKind (GrantUsage _ _) = GrantOnSchema
grantKind (GrantUsageOption _ _) = GrantOnSchema
grantKind (GrantConnect _) = GrantOnDatabase
grantKind (GrantSelect _ _ _) = GrantOnTable
grantKind (GrantSelectOption _ _ _) = GrantOnTable
grantKind (GrantExternalSelect _ _ _) = GrantOnTable
grantKind (GrantReferences _ _ _) = GrantOnTable
grantKind (GrantStagingTableInsert _ _ _) = GrantOnTable
grantKind (GrantInsert _ _ _ _) = GrantOnTable
grantKind (GrantUpdate _ _ _ _) = GrantOnTable
grantKind (GrantDelete _ _ _) = GrantOnTable
grantKind (GrantLockShare _ _) = GrantOnTable

||| A created table's row: a plain empty table (`CatalogOnly`), or a filled table (`FilledBy`, which runs
||| `INSERT INTO ... SELECT ...` scanning its source tables inside the same transaction).
public export
tableCreateKind : TableFill -> DdlOpKind
tableCreateKind Written        = CreateTable
tableCreateKind (FilledBy _ _) = InsertSelect

||| A stored object's drop's row of the lock and rewrite table, by its kind (a grant's by its key).
public export
dropKind : StoredObject -> DdlOpKind
dropKind (MkStoredObject _ KSchema _ _ _ _ _ _ _)        = DropSchema
dropKind (MkStoredObject _ KRole _ _ _ _ _ _ _)          = DropRole
dropKind (MkStoredObject _ KMembership _ _ _ _ _ _ _)    = RevokeMembership
dropKind (MkStoredObject _ KDomain _ _ _ _ _ _ _)        = DropDomain
dropKind (MkStoredObject _ KComposite _ _ _ _ _ _ _)     = DropCompositeType
dropKind (MkStoredObject _ KTable _ _ _ _ _ _ _)         = DropTable
dropKind (MkStoredObject _ KForeignKey _ _ _ _ _ _ _)    = DropForeignKey
dropKind (MkStoredObject _ KIndex _ _ _ _ _ _ _)         = DropIndex
dropKind (MkStoredObject _ KView _ _ _ _ _ _ _)          = DropView
dropKind (MkStoredObject _ KFunction _ _ _ _ _ _ _)      = DropFunction
dropKind (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _) = DropFunction
dropKind (MkStoredObject k KGrant _ _ _ _ _ _ prf)       = undoGrantKind (grantOf k prf)
dropKind (MkStoredObject _ KRlsEnable _ _ _ _ _ _ _)     = DisableRowSecurity
dropKind (MkStoredObject _ KPolicy _ _ _ _ _ _ _)        = DropPolicy

||| A change's row of the lock and rewrite table.
public export
opKindOf : DdlChange ev -> DdlOpKind
opKindOf (Create (DbSchema _) _)        = CreateSchema
opKindOf (Create (DbRole _) _)          = CreateRole
opKindOf (Create (DbMembership _) _)    = GrantMembership
opKindOf (Create (DbDomain _) _)        = CreateDomain
opKindOf (Create (DbComposite _) _)     = CreateCompositeType
opKindOf (Create (DbTable t) _)         = tableCreateKind t.fill
opKindOf (Create (DbForeignKey _) Refl) impossible
opKindOf (Create (DbIndex _) Refl) impossible
opKindOf (Create (DbView _) _)          = CreateView
opKindOf (Create (DbFunction _) _)      = CreateFunction
opKindOf (Create (DbWriteFunction _) _) = CreateFunction
opKindOf (Create (DbGrant _ g) _)       = grantKind g
opKindOf (Create (DbRlsEnable _) _)     = EnableRowSecurity
opKindOf (Create (DbRlsPolicy _) _)     = CreatePolicy
opKindOf (Create (DbPublicRevoke _ _) _) = RevokeOnFunction
opKindOf (DropStored s) = dropKind s
opKindOf (DropIndexOnline _ _) = DropIndexConcurrently
opKindOf (AddNotValid a)               = addKind a
opKindOf (ValidateConstraint a)        = validateKind a
opKindOf (DropConstraint _ _ _)         = DropConstraint
opKindOf (AddUniqueUsingIndex _ _)      = AddUniqueUsingIndex
opKindOf (CreateIndexPlain _)           = CreateIndex
opKindOf (CreateIndexOnline _)          = CreateIndexConcurrently
opKindOf (AddForeignKeyValid _)         = AddForeignKey Validated
opKindOf (AddColumn _ _ _ _ _ _)        = AddColumn MissingValueDefault
opKindOf (DropDefault _ _)              = DropDefault
opKindOf (DropColumn _ _ _ _)           = DropColumn
opKindOf (RenameTable _ _)              = RenameTable
opKindOf (RenameColumn _ _ _ _ _)         = RenameColumn
opKindOf (RenameConstraint _ _ _)         = RenameConstraint
opKindOf (RenameIndex _ _)                = RenameIndex
opKindOf (MoveToSchema _ _)             = SetSchema
opKindOf (MoveDomainToSchema _ _)       = SetDomainSchema
opKindOf (MoveTypeToSchema _ _)         = SetTypeSchema
opKindOf (SetPageFill _ _)              = SetPageFill
opKindOf (ReplaceView _)                = ReplaceView
opKindOf (TransferReplaceView _)        = ReplaceView
opKindOf (AlterViewBarrier _)           = AlterViewBarrier
opKindOf (ReplaceFunction _)            = ReplaceFunction
opKindOf (ReplaceGrant g)               = grantKind g
opKindOf (RevokeExecute _ _)            = RevokeOnFunction
opKindOf (AlterPolicy _)                = AlterPolicy
opKindOf (AlterDomainAddNotValid _ _)     = AddDomainCheck NotValid
opKindOf (AlterDomainAddWidenedInComposite _ _) = AddDomainCheck NotValid
opKindOf (AlterDomainValidate _ _)        = ValidateDomainCheck
opKindOf (AlterDomainValidateWidened _ _) = ValidateDomainCheck
opKindOf (AlterDomainValidateEmpty _ _ _) = ValidateDomainCheck
opKindOf (AlterDomainAddValidated _ _ _)  = AddDomainCheck Validated
opKindOf (AlterDomainDropCheck _ _)     = DropDomainCheck
opKindOf (ReshapeEmptyTable _ _)        = CreateTable
opKindOf (ClearStoredTable _ _)         = UpdateRows
opKindOf (RefillStored _ _ _)           = InsertSelect
opKindOf (AlterLoginLimit _ _)          = AlterRole
opKindOf (InstallExtensions _)          = CreateExtension
opKindOf (CallProgram _ _ _ _ _)        = UpdateRows
opKindOf (CheckLaw _)                   = SelectRows

||| The relations an object's definition reads (a view's query, a policy's expressions, a SQL body), its own table apart.
public export
reads : ObjKey -> DbObject ev -> List ObjKey
reads self o = filter (\k => isRelation k && k /= self) (objDeps o)

public export
on : QualIdent -> List (LockSubject, ObjKey)
on t = [(Target, typeRelKey t)]

||| A foreign key as the plan knows it live: its constraint's key, its table, the table it references, and its
||| columns paired with the referenced ones (every foreign key states at least one pair, stored or added).
public export
record LiveFk where
  constructor MkLiveFk
  key    : ObjKey
  own    : ObjKey
  target : ObjKey
  pairs  : NonEmpty (CatalogName, CatalogName)

||| A stored foreign key's live form (none for an object of another kind). Its table is its key's own; its referenced table the
||| other relation it depends on, whatever order its dependencies are stored in, itself when it references its own
||| table (the reader holds a foreign key to its own table and at most one other).
public export
storedFk : StoredObject -> List LiveFk
storedFk (MkStoredObject k KForeignKey deps _ _ (ForeignKeyParts ps) _ _ prf) =
  let own = TypeRelKey (constraintTable k prf)
      targets = case filter (\d => isRelation d && d /= own) deps of
                  [] => [own]
                  ds => ds in
  map (\t => MkLiveFk k own t ps) targets
storedFk _ = []

public export
addedFk : ForeignKeyObj -> LiveFk
addedFk fk =
  MkLiveFk (ConstraintKey (catalogQual fk.table) (catalogName fk.name)) (typeRelKey fk.table) (typeRelKey fk.target)
    (neMap (\(a, b) => (catalogName a, catalogName b)) (refPairs fk.shape))

||| Whether a live foreign key has column `c` of table `t`, on its own side or the side it references.
public export
holdsColumn : ObjKey -> CatalogName -> LiveFk -> Bool
holdsColumn t c fk =
  (fk.own == t && any (\p => fst p == c) (neToList fk.pairs)) || (fk.target == t && any (\p => snd p == c) (neToList fk.pairs))

||| The tables a NOT VALID constraint's ADD and VALIDATE lock: its table, and a foreign key's referenced table.
public export
constraintSubjects : NotValidAdd -> List (LockSubject, ObjKey)
constraintSubjects (ForeignKeyAdd fk) = [(Target, typeRelKey fk.table), (Referenced, typeRelKey fk.target)]
constraintSubjects (CheckAdd t _ _)   = on t
constraintSubjects (NotNullAdd t _ _) = on t

||| The table a grant or its revoke locks: a table's DELETE or column privilege's; none for CONNECT, USAGE on a schema
||| or a revoke from PUBLIC.
public export
grantTables : GrantKey -> List (LockSubject, ObjKey)
grantTables (DeleteKey _ t)       = [(Target, TypeRelKey t)]
grantTables (LockShareKey _ t)    = [(Target, TypeRelKey t)]
grantTables (ColumnKey _ _ t _)   = [(Target, TypeRelKey t)]
grantTables (ConnectKey _)        = []
grantTables (UsageKey _ _)        = []
grantTables (PublicRevokeKey _)   = []

||| The tables a stored object's drop locks: a table or view itself, an index's or grant's relations, a foreign key's table
||| and referenced table, a policy's or row security's table (read off its key, which its kind fixes).
public export
droppedSubjects : StoredObject -> List (LockSubject, ObjKey)
droppedSubjects (MkStoredObject k KTable _ _ _ _ _ _ _)          = [(Target, k)]
droppedSubjects (MkStoredObject k KView _ _ _ _ _ _ _)           = [(Target, k)]
droppedSubjects (MkStoredObject _ KIndex ds _ _ _ _ _ _)         = map (\d => (Target, d)) (filter isRelation ds)
droppedSubjects s@(MkStoredObject _ KForeignKey _ _ _ _ _ _ _)     =
  concatMap (\fk => [(Target, fk.own), (Referenced, fk.target)]) (storedFk s)
droppedSubjects (MkStoredObject k KPolicy _ _ _ _ _ _ prf)       = [(Target, TypeRelKey (policyTable k prf))]
droppedSubjects (MkStoredObject k KRlsEnable _ _ _ _ _ _ prf)    = [(Target, TypeRelKey (rlsTable k prf))]
droppedSubjects (MkStoredObject k KGrant _ _ _ _ _ _ prf)        = grantTables (grantOf k prf)
droppedSubjects (MkStoredObject _ KSchema _ _ _ _ _ _ _)           = []
droppedSubjects (MkStoredObject _ KRole _ _ _ _ _ _ _)             = []
droppedSubjects (MkStoredObject _ KMembership _ _ _ _ _ _ _)       = []
droppedSubjects (MkStoredObject _ KDomain _ _ _ _ _ _ _)           = []
droppedSubjects (MkStoredObject _ KComposite _ _ _ _ _ _ _)        = []
droppedSubjects (MkStoredObject _ KFunction _ _ _ _ _ _ _)         = []
droppedSubjects (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _)    = []

||| The tables a change's locks fall on, by subject, read off the change.
public export
subjectsOf : DdlChange ev -> List (LockSubject, ObjKey)
subjectsOf (Create (DbTable t) _)       = case t.fill of
  Written => on t.name
  FilledBy rs _ => (Target, typeRelKey t.name) :: map (\r => (Source, typeRelKey r)) rs
subjectsOf (Create (DbForeignKey _) Refl) impossible
subjectsOf (Create (DbIndex _) Refl) impossible
subjectsOf (Create o@(DbView v) _)      = (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) o)
subjectsOf (Create o@(DbFunction _) _)  = map (\k => (Source, k)) (reads (objKey o) o)
subjectsOf (Create o@(DbWriteFunction _) _) = map (\k => (Source, k)) (reads (objKey o) o)
subjectsOf (Create o@(DbRlsEnable t) _) = on t
subjectsOf (Create o@(DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) _) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) o)
subjectsOf (Create (DbGrant _ g) _)     = grantTables (grantKeyOf g)
subjectsOf (Create _ _)                 = []
subjectsOf (DropStored s) = droppedSubjects s
subjectsOf (DropIndexOnline s _) = droppedSubjects s
subjectsOf (AddNotValid a)              = constraintSubjects a
subjectsOf (ValidateConstraint a)       = constraintSubjects a
subjectsOf (DropConstraint t _ _)       = on t
subjectsOf (AddUniqueUsingIndex t _)    = on t
subjectsOf (CreateIndexPlain i)         = on i.table
subjectsOf (CreateIndexOnline i)        = on i.table
subjectsOf (AddForeignKeyValid fk)      = constraintSubjects (ForeignKeyAdd fk)
subjectsOf (AddColumn t _ _ _ _ _)      = on t
subjectsOf (DropDefault t _)            = on t
subjectsOf (DropColumn t _ _ _)         = on t
subjectsOf (RenameTable t _)            = on t
subjectsOf (RenameColumn t _ _ _ _)       = on t
subjectsOf (RenameConstraint t _ _)       = on t
subjectsOf (RenameIndex _ _)              = []
subjectsOf (MoveToSchema t _)           = on t
subjectsOf (MoveDomainToSchema _ _)     = []
subjectsOf (MoveTypeToSchema _ _)       = []
subjectsOf (SetPageFill t _)            = on t
subjectsOf (ReplaceView v)              =
  (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) (DbView {ev} v))
subjectsOf (TransferReplaceView v)      =
  (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) (DbView {ev} v))
subjectsOf (AlterViewBarrier v)         = on v.name
subjectsOf (ReplaceFunction f)          = map (\k => (Source, k)) (reads (fnKey (fnName f)) (DbFunction {ev} f))
subjectsOf (ReplaceGrant g)             = grantTables (grantKeyOf g)
subjectsOf (RevokeExecute _ _)          = []
subjectsOf (AlterPolicy p@(MkRlsPolicyObj _ t _ _ _ _ _)) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) (DbRlsPolicy {ev} p))
subjectsOf (AlterDomainAddNotValid _ _)     = []
subjectsOf (AlterDomainAddWidenedInComposite _ _) = []
subjectsOf (AlterDomainValidate _ _)        = []
subjectsOf (AlterDomainValidateWidened _ _) = []
subjectsOf (AlterDomainValidateEmpty _ _ _) = []
subjectsOf (AlterDomainAddValidated _ _ _)  = []
subjectsOf (AlterDomainDropCheck _ _)   = []
subjectsOf (ReshapeEmptyTable _ t)      = on t.name
subjectsOf (ClearStoredTable t srcs)    = (Target, typeRelKey t) :: map (\s => (Source, typeRelKey s)) srcs
subjectsOf (RefillStored t rs _)        = (Target, typeRelKey t.name) :: map (\r => (Source, typeRelKey r)) rs
subjectsOf (AlterLoginLimit _ _)        = []
subjectsOf (InstallExtensions _)         = []
subjectsOf (CallProgram _ _ _ ws rs)     = map (\t => (Target, typeRelKey t)) ws ++ map (\t => (Source, typeRelKey t)) rs
subjectsOf (CheckLaw l)                  = map (\t => (Target, typeRelKey t)) (lawPhysicalTables l)

||| What a transaction knows about a relation it created: an empty table (created `Written` and not yet written to by
||| any data step in this transaction: invisible to other sessions and holding zero rows), or a populated created
||| relation (a `FilledBy` table, a table written to by a data step, or a view: invisible to other sessions, not
||| guaranteed empty).
public export
data CreatedState = EmptyTable | PopulatedRelation

||| Whether a change creates a relation: no other session sees it before its transaction commits.
public export
data CreatedRelation = CreatesRelation ObjKey CreatedState | CreatesNoRelation

public export
tableCreatedState : TableFill -> CreatedState
tableCreatedState Written        = EmptyTable
tableCreatedState (FilledBy _ _) = PopulatedRelation

public export
newRelation : DdlChange ev -> CreatedRelation
newRelation (Create (DbTable t) _) = CreatesRelation (typeRelKey t.name) (tableCreatedState t.fill)
newRelation (Create (DbView v) _)  = CreatesRelation (typeRelKey v.name) PopulatedRelation
newRelation _ = CreatesNoRelation

||| The relations created so far in a transaction: none (reducing at compile time for empty-history proofs), or a
||| balanced map for O(log N) lookup and update in large migrations.
public export
data CreatedSet = NoCreated | SomeCreated (TotalMap ObjKey CreatedState)

-- The relations created so far in a transaction, with this change's.
public export
withCreated : DdlChange ev -> CreatedSet -> CreatedSet
withCreated c NoCreated = case newRelation c of
  CreatesRelation k st => SomeCreated (singletonMap k st)
  CreatesNoRelation    => NoCreated
withCreated c (SomeCreated m) = case newRelation c of
  CreatesRelation k st => SomeCreated (insertMap k st m)
  CreatesNoRelation    => SomeCreated m

-- Mark created tables written to by a statement as populated; existing tables (absent from `created`) stay absent.
public export
markPopulated : List ObjKey -> CreatedSet -> CreatedSet
markPopulated _ NoCreated = NoCreated
markPopulated ws (SomeCreated m) =
  SomeCreated (foldl (\acc, k => if memberMap k acc then insertMap k PopulatedRelation acc else acc) m ws)

-- How a change updates the transaction's created-relation state for statements after it: a data step populates every
-- created table it writes; a drop, rename or schema move retires the old key (fail closed).
public export
afterCreated : DdlChange ev -> CreatedSet -> CreatedSet
afterCreated _ NoCreated = NoCreated
afterCreated (CallProgram _ _ _ ws _) created = markPopulated (map typeRelKey ws) created
afterCreated (DropStored s)           (SomeCreated m) = SomeCreated (deleteMap s.key m)
afterCreated (DropIndexOnline s _)    (SomeCreated m) = SomeCreated (deleteMap s.key m)
afterCreated (RenameTable t _)        (SomeCreated m) = SomeCreated (deleteMap (typeRelKey t) m)
afterCreated (MoveToSchema t _)       (SomeCreated m) = SomeCreated (deleteMap (typeRelKey t) m)
afterCreated _                        created = created

-- The plan so far: a forward pass over its changes

||| What the gate knows about which standing tables hold columns of each domain: `UnknownHolders` (standalone lock
||| checks without snapshot catalogs: fail closed with `DomainHoldersUnknown`), or `KnownHolders` derived from the
||| snapshots' tables, domains and composites (`domainSet` holds every known domain key; `compositeDomains` maps each
||| composite type and domain to the domains its deps transitively hold; `compEmbeddedDomains` maps each composite type
||| and domain to the domains transitively nested inside at least one composite type; `tableDomains` and
||| `tableCompDomains` map each live table to its held and composite-embedded domains; and `domainToTables` /
||| `compDomToTables` are their inverted indexes, updated in O(d log V)).
public export
data DomainHolders : Type where
  UnknownHolders : DomainHolders
  KnownHolders   : (domainSet : TotalMap ObjKey ())
                -> (compositeDomains : TotalMap ObjKey (List ObjKey))
                -> (compEmbeddedDomains : TotalMap ObjKey (List ObjKey))
                -> (tableDomains : TotalMap ObjKey (List ObjKey))
                -> (tableCompDomains : TotalMap ObjKey (List ObjKey))
                -> (domainToTables : TotalMap ObjKey (TotalMap ObjKey ()))
                -> (compDomToTables : TotalMap ObjKey (TotalMap ObjKey ()))
                -> DomainHolders

public export
dedupKeys : List ObjKey -> List ObjKey
dedupKeys ks = map fst (mapToList (mapFromList (map (\k => (k, ())) ks)))

public export
domainsOfDeps : TotalMap ObjKey () -> TotalMap ObjKey (List ObjKey) -> List ObjKey -> List ObjKey
domainsOfDeps domSet compDoms deps =
  dedupKeys (concatMap (\d => (if memberMap d domSet then [d] else [])
                              ++ (case lookupMap d compDoms of { Found cds => cds; Missing => [] })) deps)

public export
compositeDomainsOf : TotalMap ObjKey () -> List StoredObject -> TotalMap ObjKey (List ObjKey)
compositeDomainsOf domSet objs =
  let typeMap = mapFromList (concatMap (\o => case o.kind of
                  KComposite => [(o.key, o.deps)]
                  KDomain    => [(o.key, o.deps)]
                  _ => []) objs)
      types = mapToList typeMap
      init = mapFromList (map (\(k, ds) => (k, filter (\d => memberMap d domSet) ds)) types) in
  go (length types) types init
  where
    stepOne : List (ObjKey, List ObjKey) -> TotalMap ObjKey (List ObjKey) -> (Bool, TotalMap ObjKey (List ObjKey))
    stepOne cs cur =
      foldl (\(changed, m), (k, deps) =>
        let prev = case lookupMap k cur of { Found ds => ds; Missing => [] }
            next = domainsOfDeps domSet cur deps in
        (changed || length next /= length prev, insertMap k next m)) (False, cur) cs

    go : Nat -> List (ObjKey, List ObjKey) -> TotalMap ObjKey (List ObjKey) -> TotalMap ObjKey (List ObjKey)
    go Z _ cur = cur
    go (S k) cs cur =
      let (changed, next) = stepOne cs cur in
      if not changed then cur else go k cs next

-- Domains transitively reachable THROUGH at least one KComposite from each type (KComposite or KDomain).
-- For a KComposite, every domain inside its fields is composite-embedded; for a KDomain, only domains embedded
-- inside a composite its definition depends on are composite-embedded (the domain itself is not).
compEmbeddedOf : TotalMap ObjKey () -> TotalMap ObjKey (List ObjKey) -> List StoredObject -> TotalMap ObjKey (List ObjKey)
compEmbeddedOf domSet typeDoms objs =
  let compMap = mapFromList (concatMap (\o => case o.kind of { KComposite => [(o.key, o.deps)]; _ => [] }) objs)
      domMap  = mapFromList (concatMap (\o => case o.kind of { KDomain => [(o.key, o.deps)]; _ => [] }) objs)
      comps   = mapToList compMap
      doms    = mapToList domMap
      init    = foldl (\m, (ck, deps) => insertMap ck (domainsOfDeps domSet typeDoms deps) m)
                      (the (TotalMap ObjKey (List ObjKey)) emptyMap) comps
      allEntries = map (\(k, ds) => (True, k, ds)) comps ++ map (\(k, ds) => (False, k, ds)) doms in
  go (length allEntries) allEntries init
  where
    lookupEmbedded : TotalMap ObjKey (List ObjKey) -> List ObjKey -> List ObjKey
    lookupEmbedded cur deps =
      dedupKeys (concatMap (\d => case lookupMap d cur of { Found ds => ds; Missing => [] }) deps)

    stepOne : List (Bool, ObjKey, List ObjKey) -> TotalMap ObjKey (List ObjKey) -> (Bool, TotalMap ObjKey (List ObjKey))
    stepOne es cur =
      foldl (\(changed, m), (isComp, k, deps) =>
        let prev = case lookupMap k cur of { Found ds => ds; Missing => [] }
            base = if isComp then domainsOfDeps domSet typeDoms deps else []
            next = dedupKeys (base ++ lookupEmbedded cur deps) in
        (changed || length next /= length prev, insertMap k next m)) (False, cur) es

    go : Nat -> List (Bool, ObjKey, List ObjKey) -> TotalMap ObjKey (List ObjKey) -> TotalMap ObjKey (List ObjKey)
    go Z _ cur = cur
    go (S k) es cur =
      let (changed, next) = stepOne es cur in
      if not changed then cur else go k es next

addTableD2t : ObjKey -> List ObjKey -> TotalMap ObjKey (TotalMap ObjKey ()) -> TotalMap ObjKey (TotalMap ObjKey ())
addTableD2t tk ds d2t =
  foldl (\m, d =>
    let cur = case lookupMap d m of { Found s => s; Missing => emptyMap } in
    insertMap d (insertMap tk () cur) m) d2t ds

removeTableD2t : ObjKey -> List ObjKey -> TotalMap ObjKey (TotalMap ObjKey ()) -> TotalMap ObjKey (TotalMap ObjKey ())
removeTableD2t tk ds d2t =
  foldl (\m, d => case lookupMap d m of
    Found s =>
      let s' = deleteMap tk s in
      if mapSize s' == 0 then deleteMap d m else insertMap d s' m
    Missing => m) d2t ds

embeddedDomainsOfDeps : TotalMap ObjKey (List ObjKey) -> List ObjKey -> List ObjKey
embeddedDomainsOfDeps compEmb deps =
  dedupKeys (concatMap (\d => case lookupMap d compEmb of { Found ds => ds; Missing => [] }) deps)

||| Initial domain-holder map from the previous snapshot's tables and both snapshots' composites and domains.
public export
domainHoldersOf : (old, new : List StoredObject) -> DomainHolders
domainHoldersOf old new =
  let allObjs = old ++ new
      domSet = mapFromList (concatMap (\o => case o.kind of { KDomain => [(o.key, ())]; _ => [] }) allObjs)
      compDoms = compositeDomainsOf domSet allObjs
      compEmb = compEmbeddedOf domSet compDoms allObjs
      init = foldl (\(td, tcd, d2t, cd2t), o => case o.kind of
        KTable =>
          let ds = domainsOfDeps domSet compDoms o.deps
              cds = embeddedDomainsOfDeps compEmb o.deps in
          (insertMap o.key ds td, insertMap o.key cds tcd, addTableD2t o.key ds d2t, addTableD2t o.key cds cd2t)
        _ => (td, tcd, d2t, cd2t))
        (the (TotalMap ObjKey (List ObjKey)) emptyMap,
         the (TotalMap ObjKey (List ObjKey)) emptyMap,
         the (TotalMap ObjKey (TotalMap ObjKey ())) emptyMap,
         the (TotalMap ObjKey (TotalMap ObjKey ())) emptyMap) old
      (td, tcd, d2t, cd2t) = init in
  KnownHolders domSet compDoms compEmb td tcd d2t cd2t

public export
tablesHoldingDomain : ObjKey -> DomainHolders -> List ObjKey
tablesHoldingDomain _ UnknownHolders = []
tablesHoldingDomain d (KnownHolders _ _ _ _ _ d2t _) = case lookupMap d d2t of
  Found ts => map fst (mapToList ts)
  Missing => []

||| True iff domain `d` is embedded inside a composite type held by at least one live table in `dh` (in which case
||| PostgreSQL 19 `typecmds.c get_rels_with_domain` refuses `ALTER DOMAIN d VALIDATE CONSTRAINT` with `0A000`).
public export
domainInCompositeTable : ObjKey -> DomainHolders -> Bool
domainInCompositeTable _ UnknownHolders = False
domainInCompositeTable d (KnownHolders _ _ _ _ _ _ cd2t) = case lookupMap d cd2t of
  Found ts => mapSize ts > 0
  Missing => False

addDomainToHolders : ObjKey -> DomainHolders -> DomainHolders
addDomainToHolders _ UnknownHolders = UnknownHolders
addDomainToHolders dk (KnownHolders domSet compDoms compEmb td tcd d2t cd2t) =
  KnownHolders (insertMap dk () domSet) compDoms compEmb td tcd d2t cd2t

updateTableDomains : ObjKey -> List ObjKey -> DomainHolders -> DomainHolders
updateTableDomains _ _ UnknownHolders = UnknownHolders
updateTableDomains tk deps (KnownHolders domSet compDoms compEmb td tcd d2t cd2t) =
  let oldDs = case lookupMap tk td of { Found ds => ds; Missing => [] }
      oldCds = case lookupMap tk tcd of { Found ds => ds; Missing => [] }
      d2t0 = removeTableD2t tk oldDs d2t
      cd2t0 = removeTableD2t tk oldCds cd2t
      newDs = domainsOfDeps domSet compDoms deps
      newCds = embeddedDomainsOfDeps compEmb deps in
  KnownHolders domSet compDoms compEmb (insertMap tk newDs td) (insertMap tk newCds tcd)
               (addTableD2t tk newDs d2t0) (addTableD2t tk newCds cd2t0)

dropTableDomains : ObjKey -> DomainHolders -> DomainHolders
dropTableDomains _ UnknownHolders = UnknownHolders
dropTableDomains tk (KnownHolders domSet compDoms compEmb td tcd d2t cd2t) =
  let d2t' = case lookupMap tk td of { Found oldDs => removeTableD2t tk oldDs d2t; Missing => d2t }
      cd2t' = case lookupMap tk tcd of { Found oldCds => removeTableD2t tk oldCds cd2t; Missing => cd2t } in
  KnownHolders domSet compDoms compEmb (deleteMap tk td) (deleteMap tk tcd) d2t' cd2t'

relocateDomainKey : ObjKey -> ObjKey -> DomainHolders -> DomainHolders
relocateDomainKey _ _ UnknownHolders = UnknownHolders
relocateDomainKey old new (KnownHolders domSet compDoms compEmb td tcd d2t cd2t) =
  let swap : ObjKey -> ObjKey
      swap k = if k == old then new else k
      domSet' = if memberMap old domSet then insertMap new () (deleteMap old domSet) else domSet
      compDoms' = mapValues (map swap) compDoms
      compEmb' = mapValues (map swap) compEmb
      td' = mapValues (map swap) td
      tcd' = mapValues (map swap) tcd
      d2t' = case lookupMap old d2t of
        Found ts => insertMap new ts (deleteMap old d2t)
        Missing => d2t
      cd2t' = case lookupMap old cd2t of
        Found ts => insertMap new ts (deleteMap old cd2t)
        Missing => cd2t in
  KnownHolders domSet' compDoms' compEmb' td' tcd' d2t' cd2t'

relocateTableDomains : ObjKey -> ObjKey -> DomainHolders -> DomainHolders
relocateTableDomains _ _ UnknownHolders = UnknownHolders
relocateTableDomains old new (KnownHolders domSet compDoms compEmb td tcd d2t cd2t) =
  let (td', d2t') = case lookupMap old td of
        Found ds => (insertMap new ds (deleteMap old td), addTableD2t new ds (removeTableD2t old ds d2t))
        Missing => (td, d2t)
      (tcd', cd2t') = case lookupMap old tcd of
        Found cds => (insertMap new cds (deleteMap old tcd), addTableD2t new cds (removeTableD2t old cds cd2t))
        Missing => (tcd, cd2t) in
  KnownHolders domSet compDoms compEmb td' tcd' d2t' cd2t'

||| What the plan has done before a change, and what the installation held before the plan: the live foreign keys (the
||| previous snapshot's, then the plan's adds and drops), the NOT NULLs it
||| added NOT VALID and has not validated, the tables it renamed, moved, renamed a column of or dropped a constraint
||| of (whose earlier facts no longer speak of them: fail closed), the domains of the previous snapshot and the
||| target (a column type naming one has a domain constraint, so its default is no missing value), and the standing
||| tables holding each domain.
public export
record Prefix where
  constructor MkPrefix
  liveFks       : List LiveFk
  notNullsOpen  : List (ObjKey, String)
  reshaped      : List ObjKey
  domains       : List ObjKey
  domainHolders : DomainHolders

public export
renamedKey : QualIdent -> SqlIdent -> ObjKey
renamedKey t to = typeRelKey (MkQualIdent t.schema to)

public export
movedKey : QualIdent -> SqlIdent -> ObjKey
movedKey t s = typeRelKey (MkQualIdent s t.name)

public export
notNullKey : QualIdent -> SqlIdent -> (ObjKey, String)
notNullKey t n = (typeRelKey t, identText n)

||| A live foreign key after its table, or the table it references, is renamed or moved: it is the same constraint on
||| the table under its new name, so a later DROP CONSTRAINT of it under that name still names a live foreign key.
public export
relocatedFk : (from, to : QualIdent) -> LiveFk -> LiveFk
relocatedFk from to fk =
  let old = typeRelKey from
      new = typeRelKey to
      key = case fk.key of
              ConstraintKey t n => if TypeRelKey t == old then ConstraintKey (catalogQual to) n else fk.key
              k => k in
  { key := key, own := (if fk.own == old then new else fk.own), target := (if fk.target == old then new else fk.target) } fk

||| A live foreign key after one of its own or referenced table's columns is renamed in place: PostgreSQL updates
||| `conkey` and `confkey` by `attnum`, so the constraint holds the renamed column name with zero rebuild.
public export
renamedColFk : (table : QualIdent) -> (from, to : SqlIdent) -> LiveFk -> LiveFk
renamedColFk t from to fk =
  let tk = typeRelKey t
      f = catalogName from
      tn = catalogName to
      ren = \c => if c == f then tn else c
      ps = neMap (\(c, p) => (if fk.own == tk then ren c else c, if fk.target == tk then ren p else p)) fk.pairs in
  { pairs := ps } fk

||| A live foreign key after a constraint on its table is renamed: preserves live-FK tracking if its own name changed.
public export
renamedConFk : (table : QualIdent) -> (from, to : SqlIdent) -> LiveFk -> LiveFk
renamedConFk t from to fk =
  if fk.key == ConstraintKey (catalogQual t) (catalogName from)
    then { key := ConstraintKey (catalogQual t) (catalogName to) } fk
    else fk

||| The plan after a change.
public export
advance : Prefix -> DdlChange ev -> Prefix
advance p (AddNotValid (ForeignKeyAdd fk))       = { liveFks $= (addedFk fk ::) } p
advance p (AddForeignKeyValid fk)                = { liveFks $= (addedFk fk ::) } p
advance p (AddNotValid (NotNullAdd t n _))       = { notNullsOpen $= (notNullKey t n ::) } p
advance p (ValidateConstraint (NotNullAdd t n _)) = { notNullsOpen $= filter (/= notNullKey t n) } p
advance p (DropStored s)                         = case s.kind of
  KTable      => { liveFks $= filter (\fk => fk.own /= s.key && fk.key /= s.key)
                 , domainHolders $= dropTableDomains s.key } p
  KForeignKey => { liveFks $= filter (\fk => fk.key /= s.key) } p
  _           => p
advance p (RenameTable t to)                     =
  { liveFks $= map (relocatedFk t (MkQualIdent t.schema to))
  , reshaped $= (\r => typeRelKey t :: renamedKey t to :: r)
  , domainHolders $= relocateTableDomains (typeRelKey t) (renamedKey t to) } p
advance p (MoveToSchema t s)                     =
  { liveFks $= map (relocatedFk t (MkQualIdent s t.name))
  , reshaped $= (\r => typeRelKey t :: movedKey t s :: r)
  , domainHolders $= relocateTableDomains (typeRelKey t) (movedKey t s) } p
advance p (MoveDomainToSchema d s)               =
  let old = typeRelKey d
      new = movedKey d s in
  { domains $= map (\k => if k == old then new else k)
  , domainHolders $= relocateDomainKey old new } p
advance p (MoveTypeToSchema _ _)                 = p
advance p (Create (DbDomain d) _)                =
  { domains $= (typeRelKey d.name ::)
  , domainHolders $= addDomainToHolders (typeRelKey d.name) } p
advance {ev} p (Create (DbTable t) _)            =
  { domainHolders $= updateTableDomains (typeRelKey t.name) (objDeps {ev} (DbTable t)) } p
advance {ev} p (ReshapeEmptyTable _ t)           =
  { reshaped $= (typeRelKey t.name ::)
  , domainHolders $= updateTableDomains (typeRelKey t.name) (objDeps {ev} (DbTable t)) } p
advance p (DropColumn t _ _ after)               = { domainHolders $= updateTableDomains (typeRelKey t) after } p
advance p (RenameColumn t from to _ _)           = { liveFks $= map (renamedColFk t from to) } p
advance p (RenameConstraint t from to)           = { liveFks $= map (renamedConFk t from to) } p
advance p (RenameIndex _ _)                      = p
advance p (DropConstraint t _ after)             =
  { reshaped $= (typeRelKey t ::)
  , domainHolders $= updateTableDomains (typeRelKey t) after } p
advance p _ = p

public export
unreshaped : Prefix -> QualIdent -> Bool
unreshaped p t = not (any (== typeRelKey t) p.reshaped)

||| Whether a type names no domain: every column holds a base type (ruling (a)), a composite or an enum.
public export
unconstrained : List ObjKey -> SqlType -> Bool
unconstrained domains ty = not (any (\k => any (== k) domains) (objectRefs (typeRefs ty [])))

||| Whether the change, or the plan before it, establishes a precondition its row relies on.
public export
holds : Prefix -> DdlChange ev -> Precondition -> Bool
holds p c ConstantDefaultOfUnconstrainedType = case c of
  AddColumn _ _ ty _ _ _ => unconstrained p.domains ty
  _ => False
holds _ _ ValidUniqueIndexOnNotNullColumns = False
holds p c NoForeignKeyOnColumn = case c of
  DropColumn t col _ _ => unreshaped p t && not (any (holdsColumn (typeRelKey t) (catalogName col)) p.liveFks)
  _ => False
holds _ _ TableInNoPublication = False
holds _ _ NoValidCheckOnColumn = False
holds _ _ NoViewOnColumn = False
holds _ _ NoExpressionIndexOnColumn = False
holds _ _ AddedWithoutNotNull = False

||| The tables a change's locks fall on that the plan's state names: a dropped table's foreign keys' referenced tables,
||| and a data step's written tables' live foreign keys' referenced tables (RI_FKey_check_ins probes them on write).
public export
stateSubjects : Prefix -> DdlChange ev -> List (LockSubject, ObjKey)
stateSubjects p (DropStored s) = case s.kind of
  KTable => map (\fk => (Referenced, fk.target)) (filter (\fk => fk.own == s.key) p.liveFks)
  _      => []
stateSubjects p (CallProgram _ _ _ ws _) =
  let written = map typeRelKey ws in
  map (\fk => (Source, fk.target)) (filter (\fk => any (== fk.own) written) p.liveFks)
stateSubjects p (AlterDomainValidate d _) =
  map (\h => (TablesUsingDomain, h)) (tablesHoldingDomain (typeRelKey d) p.domainHolders)
stateSubjects p (AlterDomainValidateWidened d _) =
  map (\h => (TablesUsingDomain, h)) (tablesHoldingDomain (typeRelKey d) p.domainHolders)
stateSubjects p (AlterDomainValidateEmpty d _ _) =
  map (\h => (TablesUsingDomain, h)) (tablesHoldingDomain (typeRelKey d) p.domainHolders)
stateSubjects p (AlterDomainAddValidated d _ _) =
  map (\h => (TablesUsingDomain, h)) (tablesHoldingDomain (typeRelKey d) p.domainHolders)
stateSubjects _ _ = []

-- One statement

||| What a lock falls on: an empty table created in this transaction (invisible to other sessions and holding zero
||| rows), another relation created in this transaction (a `FilledBy` table, a table written by a data step, or a view:
||| invisible to other sessions, not guaranteed empty), or a relation that existed before this transaction.
public export
data SubjectTable = CreatedEmpty ObjKey | CreatedInTransaction ObjKey | ExistingTable ObjKey

public export
tablesFor : LockSubject -> List (LockSubject, ObjKey) -> List ObjKey
tablesFor x ts = map snd (filter (\st => fst st == x) ts)

public export
lookupCreated : ObjKey -> CreatedSet -> SubjectTable
lookupCreated t NoCreated = ExistingTable t
lookupCreated t (SomeCreated m) = case lookupMap t m of
  Found EmptyTable        => CreatedEmpty t
  Found PopulatedRelation => CreatedInTransaction t
  Missing                 => ExistingTable t

public export
subjectTables : CreatedSet -> List (LockSubject, ObjKey) -> LockSubject -> List SubjectTable
subjectTables created ts s = map (\t => lookupCreated t created) (tablesFor s ts)

||| A statement keeping a lock that stops traffic on an existing table: the table, the statement's kind, the effect.
public export
record StopEvidence where
  constructor MkStopEvidence
  table  : ObjKey
  op     : DdlOpKind
  effect : Effect

||| A statement touching an existing table's rows (any cost past the catalog): the table, its kind, the effect.
public export
record TouchEvidence where
  constructor MkTouchEvidence
  table  : ObjKey
  op     : DdlOpKind
  effect : Effect

||| Whether a transaction keeps a traffic-stopping lock, and its first; whether it touches rows, and its first.
public export
data TrafficStop = NoStop | FirstStop StopEvidence

public export
data RowTouch = NoTouch | FirstTouch TouchEvidence

public export
record Hazard where
  constructor MkHazard
  stop  : TrafficStop
  touch : RowTouch

public export
quiet : Hazard
quiet = MkHazard NoStop NoTouch

||| The hazards of a statement, then of the one after it: each component's first.
public export
firstHazards : Hazard -> Hazard -> Hazard
firstHazards (MkHazard s t) (MkHazard s' t') =
  MkHazard (case s of { NoStop => s'; FirstStop _ => s }) (case t of { NoTouch => t'; FirstTouch _ => t })

||| What makes a plan unsafe.
public export
data Unsafety : Type where
  LockStopsTraffic    : (table : ObjKey) -> DdlOpKind -> Effect -> Unsafety
  PreconditionNotHeld : DdlOpKind -> Precondition -> Unsafety
  ||| A subject the row must name a table for (the target; a foreign key's referenced table) names none.
  SubjectNotNamed     : DdlOpKind -> LockSubject -> Unsafety
  ||| The tables holding a domain are not known to the plan, so a lock on them cannot be checked (fail closed).
  DomainHoldersUnknown : DdlOpKind -> Unsafety
  ||| DROP CONSTRAINT names a live foreign key, whose drop locks the referenced table too: it drops by its stored drop.
  DropsForeignKeyAsConstraint : (table : ObjKey) -> Unsafety
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : StopEvidence -> TouchEvidence -> Unsafety
  ||| A VALIDATE whose constraint no earlier transaction of the plan added NOT VALID.
  ValidatesUnadded    : DdlOpKind -> Unsafety
  ||| A constraint the plan adds NOT VALID and never validates: a later plan would read it as valid.
  LeftNotValid        : DdlOpKind -> Unsafety
  ||| A live-data guard (a `GZ010` empty-table guard; a domain CHECK added validated, SQLSTATE 23514) scheduled after
  ||| an earlier transaction or `-- grizzle: no-transaction` statement already committed, so a refusal on populated
  ||| tables would leave the folder half-applied.
  GuardAfterNonAtomicCommit : DdlOpKind -> Unsafety
  ||| The transaction acquires ACCESS EXCLUSIVE on more than one live (existing, non-view) table across its statements:
  ||| holding ACCESS EXCLUSIVE on one live table while waiting for another deadlocks against concurrent readers or
  ||| writers (`40P01`). Each live table's ACCESS EXCLUSIVE catalog work must run in its own transaction.
  MultipleExclusiveTables : (firstTable : ObjKey) -> (firstOp : DdlOpKind) -> (secondTable : ObjKey) -> (secondOp : DdlOpKind) -> Unsafety
  ||| A table's `VALIDATE CONSTRAINT` shares a transaction with another table's `VALIDATE CONSTRAINT` or with a
  ||| non-`VALIDATE` statement. Each table's `VALIDATE CONSTRAINT` must stand in its own segment.
  ValidateNotIsolated : (table : ObjKey) -> (op : DdlOpKind) -> Unsafety

public export
requiredSubject : DdlOpKind -> LockSubject -> Bool
-- A law check over constant-only derived relations reads no physical table, so its SELECT locks none.
requiredSubject SelectRows Target = False
requiredSubject _ Target = True
-- A dropped table references none when it has no foreign key; every other row locking a referenced table names one.
requiredSubject DropTable Referenced = False
requiredSubject _ Referenced = True
requiredSubject _ Source = False
requiredSubject _ TablesUsingDomain = False

||| One statement's failures and hazards.
public export
record Verdict where
  constructor MkVerdict
  failures : List Unsafety
  hazard   : Hazard

public export
alongside : Verdict -> Verdict -> Verdict
alongside (MkVerdict f h) (MkVerdict f' h') = MkVerdict (f ++ f') (firstHazards h h')

-- One effect on one table: on an existing one, a lock that is not online stops traffic, a cost past the catalog
-- touches rows, and both at once fail the statement; a relation created in the transaction no other session sees.
public export
onTable : DdlOpKind -> Effect -> SubjectTable -> Verdict
onTable _ _ (CreatedEmpty _)         = MkVerdict [] quiet
onTable _ _ (CreatedInTransaction _) = MkVerdict [] quiet
onTable k e (ExistingTable t) =
  let stop = if online e.mode then NoStop else FirstStop (MkStopEvidence t k e)
      touch = case e.cost of
                CatalogOnly => NoTouch
                _ => FirstTouch (MkTouchEvidence t k e) in
  MkVerdict (case (stop, touch) of { (FirstStop _, FirstTouch _) => [LockStopsTraffic t k e]; _ => [] }) (MkHazard stop touch)

||| Whether every table named as `Target` (and at least one) is a table created empty in this transaction.
public export
targetIsCreatedEmpty : CreatedSet -> List (LockSubject, ObjKey) -> Bool
targetIsCreatedEmpty created ts = case tablesFor Target ts of
  [] => False
  targets => all (\t => case lookupCreated t created of { CreatedEmpty _ => True; _ => False }) targets

||| A statement effect adjusted for a zero-row referencing table: on `AddForeignKey Validated`, when `Target` is
||| `CreatedEmpty`, PostgreSQL 19's `validateForeignKeyConstraint` / `RI_Initial_Check` reads zero rows from
||| `Referenced` (`ATAddForeignKeyConstraint` still takes `ShareRowExclusiveLock` on `Referenced` to attach its RI
||| triggers, so an existing `Referenced` still records `FirstStop`, but its cost on `Referenced` is `CatalogOnly`).
public export
effectiveEffect : CreatedSet -> DdlOpKind -> List (LockSubject, ObjKey) -> Effect -> Effect
effectiveEffect created (AddForeignKey Validated) ts e =
  case e.subject of
    Referenced => if targetIsCreatedEmpty created ts then { cost := CatalogOnly } e else e
    _ => e
effectiveEffect _ _ _ e = e

public export
isCatalogOnlyCost : Cost -> Bool
isCatalogOnlyCost CatalogOnly = True
isCatalogOnlyCost _ = False

public export
effectNeedsSubjects : DdlOpKind -> Effect -> Bool
effectNeedsSubjects k e = case e.subject of
  TablesUsingDomain => True
  s => requiredSubject k s || not (online e.mode && isCatalogOnlyCost e.cost)

||| One effect of a statement's row over the tables it falls on. `scanAccepted` marks a domain CHECK whose read of
||| the rows of the tables holding it the plan takes as the statement's own bound (an enumeration's CHECK widened and
||| validated; one narrowed and added validated under `--contract`): its SHARE lock on each holder still counts as the
||| transaction's traffic stop, kept while PostgreSQL reads the holder's rows once, and the read is not counted as a
||| row touch, so the statement passes alone and fails beside any other statement of its transaction that touches rows
||| (and, by `statementVerdict`, behind any that keeps another traffic stop).
public export
effectVerdict : DomainHolders -> (scanAccepted : Bool) -> List ObjKey -> CreatedSet -> DdlOpKind -> List (LockSubject, ObjKey) -> Effect -> Verdict
effectVerdict dh scanAccepted guardedEmpty created k ts e =
  let eff' = effectiveEffect created k ts e in
  case eff'.subject of
    TablesUsingDomain => case dh of
      UnknownHolders => MkVerdict [DomainHoldersUnknown k] quiet
      KnownHolders _ _ _ _ _ _ _ =>
        foldr (\st, v =>
          let effOn = case st of
                ExistingTable t =>
                  if any (== t) guardedEmpty
                    then { mode := AccessExclusive, cost := CatalogOnly } eff'
                    else if scanAccepted
                      then { cost := CatalogOnly } eff'
                      else eff'
                _ => eff' in
          alongside (onTable k effOn st) v) (MkVerdict [] quiet) (subjectTables created ts TablesUsingDomain)
    s =>
      let missing = if requiredSubject k s && null (tablesFor s ts) then [SubjectNotNamed k s] else [] in
      if online eff'.mode && isCatalogOnlyCost eff'.cost
        then MkVerdict missing quiet
        else alongside (MkVerdict missing quiet) (foldr (\st, v => alongside (onTable k eff' st) v) (MkVerdict [] quiet) (subjectTables created ts s))

public export
allSubjects : Prefix -> DdlChange ev -> List (LockSubject, ObjKey)
allSubjects p c = subjectsOf c ++ stateSubjects p c

public export
dropsLiveFk : Prefix -> DdlChange ev -> List Unsafety
dropsLiveFk p (DropConstraint t n _) =
  let k = ConstraintKey (catalogQual t) (catalogName n) in
  if any (\fk => fk.key == k) p.liveFks then [DropsForeignKeyAsConstraint (typeRelKey t)] else []
dropsLiveFk p (ReshapeEmptyTable actions next) =
  concatMap (\a => case a of
    ReshapeDropConstraint n =>
      let k = ConstraintKey (catalogQual next.name) (catalogName n) in
      if any (\fk => fk.key == k) p.liveFks then [DropsForeignKeyAsConstraint (typeRelKey next.name)] else []
    ReshapeDropColumn col =>
      if any (holdsColumn (typeRelKey next.name) (catalogName col)) p.liveFks
        then [PreconditionNotHeld DropColumn NoForeignKeyOnColumn] else []
    _ => []) actions
dropsLiveFk _ _ = []

||| A domain CHECK whose read of its holders' rows the plan takes as the statement's own bound (`effectVerdict`).
public export
acceptsOwnScan : DdlChange ev -> Bool
acceptsOwnScan (AlterDomainValidateWidened _ _) = True
acceptsOwnScan (AlterDomainAddValidated _ _ _) = True
acceptsOwnScan _ = False

||| A statement, checked once: its row's effects over the tables they fall on, its preconditions, a live foreign key it
||| drops as a constraint. `held` is the traffic stop its transaction keeps from the statements before it (`heldAfter`):
||| PostgreSQL keeps that lock to COMMIT, so a domain CHECK's accepted read would run under it, and the acceptance,
||| which covers the statement's own SHARE lock only, is withdrawn: the read is checked as any other row scan.
public export
statementVerdict : (held : TrafficStop) -> CreatedSet -> Prefix -> DdlChange ev -> Verdict
statementVerdict held created p c =
  let k = opKindOf c
      row = axiomOf k
      scanAccepted = case held of { NoStop => acceptsOwnScan c; FirstStop _ => False }
      guardedEmpty = case c of { AlterDomainValidateEmpty _ _ hs => map typeRelKey hs; _ => [] }
      effects =
        if any (effectNeedsSubjects k) row.effects
          then
            let ts = allSubjects p c in
            foldr (\e, v => alongside (effectVerdict p.domainHolders scanAccepted guardedEmpty created k ts e) v) (MkVerdict [] quiet) row.effects
          else MkVerdict [] quiet in
  alongside effects (MkVerdict (map (PreconditionNotHeld k) (filter (not . holds p c) row.preconditions) ++ dropsLiveFk p c) quiet)

-- Transactions and the plan

||| A change PostgreSQL runs inside a transaction block, by its row's transaction mode.
public export
RunsInTransaction : DdlChange ev -> Type
RunsInTransaction c = (axiomOf (opKindOf c)).txMode = InTransaction

||| A change PostgreSQL runs only outside a transaction block (`CREATE INDEX CONCURRENTLY`, `DROP INDEX CONCURRENTLY`),
||| by its row's transaction mode (`PreventInTransactionBlock`).
public export
RunsOutsideTransaction : DdlChange ev -> Type
RunsOutsideTransaction c = (axiomOf (opKindOf c)).txMode = OutsideTransaction

||| Whether a change runs inside a transaction block or must stand alone outside one, decided from its axiom.
public export
data ChangeTxMode : DdlChange ev -> Type where
  ChangeInTx      : (0 ok : RunsInTransaction c) -> ChangeTxMode c
  ChangeOutsideTx : (0 ok : RunsOutsideTransaction c) -> ChangeTxMode c

0 undoGrantInTransaction : (g : GrantKey) -> (axiomOf (undoGrantKind g)).txMode = InTransaction
undoGrantInTransaction (ConnectKey _) = Refl
undoGrantInTransaction (UsageKey _ _) = Refl
undoGrantInTransaction (DeleteKey _ _) = Refl
undoGrantInTransaction (LockShareKey _ _) = Refl
undoGrantInTransaction (ColumnKey _ _ _ _) = Refl
undoGrantInTransaction (PublicRevokeKey _) = Refl

0 grantInTransaction : {0 k : RoleKind} -> (g : GrantObj k) -> (axiomOf (grantKind g)).txMode = InTransaction
grantInTransaction (GrantUsage _ _) = Refl
grantInTransaction (GrantUsageOption _ _) = Refl
grantInTransaction (GrantConnect _) = Refl
grantInTransaction (GrantSelect _ _ _) = Refl
grantInTransaction (GrantSelectOption _ _ _) = Refl
grantInTransaction (GrantExternalSelect _ _ _) = Refl
grantInTransaction (GrantReferences _ _ _) = Refl
grantInTransaction (GrantStagingTableInsert _ _ _) = Refl
grantInTransaction (GrantInsert _ _ _ _) = Refl
grantInTransaction (GrantUpdate _ _ _ _) = Refl
grantInTransaction (GrantDelete _ _ _) = Refl
grantInTransaction (GrantLockShare _ _) = Refl

0 dropInTransaction : (s : StoredObject) -> (axiomOf (dropKind s)).txMode = InTransaction
dropInTransaction (MkStoredObject _ KSchema _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KRole _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KMembership _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KDomain _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KComposite _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KTable _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KForeignKey _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KIndex _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KView _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KFunction _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject k KGrant _ _ _ _ _ _ prf) = undoGrantInTransaction (grantOf k prf)
dropInTransaction (MkStoredObject _ KRlsEnable _ _ _ _ _ _ _) = Refl
dropInTransaction (MkStoredObject _ KPolicy _ _ _ _ _ _ _) = Refl

0 addInTransaction : (a : NotValidAdd) -> (axiomOf (addKind a)).txMode = InTransaction
addInTransaction (CheckAdd _ _ _) = Refl
addInTransaction (ForeignKeyAdd _) = Refl
addInTransaction (NotNullAdd _ _ _) = Refl

0 validateInTransaction : (a : NotValidAdd) -> (axiomOf (validateKind a)).txMode = InTransaction
validateInTransaction (CheckAdd _ _ _) = Refl
validateInTransaction (ForeignKeyAdd _) = Refl
validateInTransaction (NotNullAdd _ _ _) = Refl

0 tableCreateInTx : (f : TableFill) -> (axiomOf (tableCreateKind f)).txMode = InTransaction
tableCreateInTx Written        = Refl
tableCreateInTx (FilledBy _ _) = Refl

||| Decides each change's PostgreSQL transaction mode from its axiom: `CreateIndexOnline` and `DropIndexOnline` run
||| outside a transaction block (`OutsideTransaction`); every other `DdlChange` runs inside a transaction block
||| (`InTransaction`).
public export
changeTxMode : (c : DdlChange ev) -> ChangeTxMode c
changeTxMode (Create (DbSchema _) _) = ChangeInTx Refl
changeTxMode (Create (DbRole _) _) = ChangeInTx Refl
changeTxMode (Create (DbMembership _) _) = ChangeInTx Refl
changeTxMode (Create (DbDomain _) _) = ChangeInTx Refl
changeTxMode (Create (DbComposite _) _) = ChangeInTx Refl
changeTxMode (Create (DbTable t) _) = ChangeInTx (tableCreateInTx t.fill)
changeTxMode (Create (DbForeignKey _) Refl) impossible
changeTxMode (Create (DbIndex _) Refl) impossible
changeTxMode (Create (DbView _) _) = ChangeInTx Refl
changeTxMode (Create (DbFunction _) _) = ChangeInTx Refl
changeTxMode (Create (DbWriteFunction _) _) = ChangeInTx Refl
changeTxMode (Create (DbGrant _ g) _) = ChangeInTx (grantInTransaction g)
changeTxMode (Create (DbRlsEnable _) _) = ChangeInTx Refl
changeTxMode (Create (DbRlsPolicy _) _) = ChangeInTx Refl
changeTxMode (Create (DbPublicRevoke _ _) _) = ChangeInTx Refl
changeTxMode (DropStored s) = ChangeInTx (dropInTransaction s)
changeTxMode (DropIndexOnline _ _) = ChangeOutsideTx Refl
changeTxMode (AddNotValid a) = ChangeInTx (addInTransaction a)
changeTxMode (ValidateConstraint a) = ChangeInTx (validateInTransaction a)
changeTxMode (DropConstraint _ _ _) = ChangeInTx Refl
changeTxMode (AddUniqueUsingIndex _ _) = ChangeInTx Refl
changeTxMode (CreateIndexPlain _) = ChangeInTx Refl
changeTxMode (CreateIndexOnline _) = ChangeOutsideTx Refl
changeTxMode (AddForeignKeyValid _) = ChangeInTx Refl
changeTxMode (AddColumn _ _ _ _ _ _) = ChangeInTx Refl
changeTxMode (DropDefault _ _) = ChangeInTx Refl
changeTxMode (DropColumn _ _ _ _) = ChangeInTx Refl
changeTxMode (RenameTable _ _) = ChangeInTx Refl
changeTxMode (RenameColumn _ _ _ _ _) = ChangeInTx Refl
changeTxMode (RenameConstraint _ _ _) = ChangeInTx Refl
changeTxMode (RenameIndex _ _) = ChangeInTx Refl
changeTxMode (MoveToSchema _ _) = ChangeInTx Refl
changeTxMode (MoveDomainToSchema _ _) = ChangeInTx Refl
changeTxMode (MoveTypeToSchema _ _) = ChangeInTx Refl
changeTxMode (SetPageFill _ _) = ChangeInTx Refl
changeTxMode (ReplaceView _) = ChangeInTx Refl
changeTxMode (TransferReplaceView _) = ChangeInTx Refl
changeTxMode (AlterViewBarrier _) = ChangeInTx Refl
changeTxMode (ReplaceFunction _) = ChangeInTx Refl
changeTxMode (ReplaceGrant g) = ChangeInTx (grantInTransaction g)
changeTxMode (RevokeExecute _ _) = ChangeInTx Refl
changeTxMode (AlterPolicy _) = ChangeInTx Refl
changeTxMode (AlterDomainAddNotValid _ _) = ChangeInTx Refl
changeTxMode (AlterDomainAddWidenedInComposite _ _) = ChangeInTx Refl
changeTxMode (AlterDomainValidate _ _) = ChangeInTx Refl
changeTxMode (AlterDomainValidateWidened _ _) = ChangeInTx Refl
changeTxMode (AlterDomainValidateEmpty _ _ _) = ChangeInTx Refl
changeTxMode (AlterDomainAddValidated _ _ _) = ChangeInTx Refl
changeTxMode (AlterDomainDropCheck _ _) = ChangeInTx Refl
changeTxMode (ReshapeEmptyTable _ _) = ChangeInTx Refl
changeTxMode (ClearStoredTable _ _) = ChangeInTx Refl
changeTxMode (RefillStored _ _ _) = ChangeInTx Refl
changeTxMode (AlterLoginLimit _ _) = ChangeInTx Refl
changeTxMode (InstallExtensions _) = ChangeInTx Refl
changeTxMode (CallProgram _ _ _ _ _) = ChangeInTx Refl
changeTxMode (CheckLaw _) = ChangeInTx Refl

||| What the runner executes as one execution unit: one or more transactional changes in a single transaction (`InOne`),
||| or a single non-transactional statement outside any transaction block (`OutsideTx`, emitted with
||| `-- grizzle: no-transaction`).
public export
data Transaction : (0 ev : Evidence) -> Type where
  InOne     : (changes : NonEmpty (DdlChange ev)) -> (0 inTx : All RunsInTransaction (neToList changes)) -> Transaction ev
  OutsideTx : (change : DdlChange ev) -> (0 outsideTx : RunsOutsideTransaction change) -> Transaction ev

public export
changesOf : Transaction ev -> List (DdlChange ev)
changesOf (InOne cs _)    = neToList cs
changesOf (OutsideTx c _) = [c]

||| One change as its own execution unit (transactional or outside a transaction, by its axiom).
public export
ownTransaction : DdlChange ev -> Transaction ev
ownTransaction c = case changeTxMode c of
  ChangeInTx ok      => InOne (MkNonEmpty c []) [ok]
  ChangeOutsideTx ok => OutsideTx c ok

||| Changes as one transaction (none for none).
public export
oneTransaction : (cs : List (DdlChange ev)) -> (0 inTx : All RunsInTransaction cs) -> List (Transaction ev)
oneTransaction [] _ = []
oneTransaction (c :: cs) inTx = [InOne (MkNonEmpty c cs) inTx]

data RevTx : (0 ev : Evidence) -> Type where
  RevNil  : RevTx ev
  RevCons : (c : DdlChange ev) -> (0 ok : RunsInTransaction c) -> RevTx ev -> RevTx ev

flushRev : RevTx ev -> (acc : List (DdlChange ev)) -> (0 ok : All RunsInTransaction acc) -> List (Transaction ev)
flushRev RevNil [] _ = []
flushRev RevNil (x :: xs) ok = [InOne (MkNonEmpty x xs) ok]
flushRev (RevCons c p rest) acc ok = flushRev rest (c :: acc) (p :: ok)

||| Partitions a list of changes into execution units: maximal consecutive runs of transactional changes (`InOne`)
||| interspersed with standalone non-transactional changes (`OutsideTx`), preserving exact statement order.
public export
planTransactions : List (DdlChange ev) -> List (Transaction ev)
planTransactions = go RevNil
  where
    go : RevTx ev -> List (DdlChange ev) -> List (Transaction ev)
    go acc [] = flushRev acc [] []
    go acc (c :: rest) = case changeTxMode c of
      ChangeInTx ok      => go (RevCons c ok acc) rest
      ChangeOutsideTx ok => flushRev acc [] [] ++ OutsideTx c ok :: go RevNil rest

||| Partitions a list of intended transaction groups into execution units, keeping each group's transaction boundary
||| while splitting any non-transactional statement (`OutsideTx`) into its own standalone unit.
public export
segmentTransactions : List (List (DdlChange ev)) -> List (Transaction ev)
segmentTransactions = concatMap planTransactions

||| Whether a DDL operation targets a view rather than a base or stored table.
public export
isViewOp : DdlOpKind -> Bool
isViewOp CreateView       = True
isViewOp ReplaceView      = True
isViewOp AlterViewBarrier = True
isViewOp DropView         = True
isViewOp _                = False

||| The existing (live) tables a statement locks in ACCESS EXCLUSIVE mode, read directly off `Migrate.Axioms` and
||| `allSubjects` (excluding views, and excluding tables created earlier in the same transaction).
public export
exclusiveLiveTables : Prefix -> CreatedSet -> DdlChange ev -> List ObjKey
exclusiveLiveTables p created c =
  let k = opKindOf c in
  if isViewOp k
    then []
    else
      let row = axiomOf k
          guardedEmpty = case c of { AlterDomainValidateEmpty _ _ hs => map typeRelKey hs; _ => [] }
          needsScan = any (\e => case e.subject of
                                   TablesUsingDomain => not (null guardedEmpty)
                                   _ => lockModeNumber e.mode == lockModeNumber AccessExclusive) row.effects in
      if not needsScan
        then []
        else
          let ts = allSubjects p c in
          dedupAppend [] (concatMap (\e =>
            let eff' = effectiveEffect created k ts e in
            case eff'.subject of
              TablesUsingDomain =>
                concatMap (\st => case st of
                  ExistingTable tbl => if any (== tbl) guardedEmpty then [tbl] else []
                  _ => []) (subjectTables created ts TablesUsingDomain)
              s =>
                if lockModeNumber eff'.mode == lockModeNumber AccessExclusive
                  then concatMap (\st => case st of { ExistingTable tbl => [tbl]; _ => [] }) (subjectTables created ts s)
                  else []) row.effects)
  where
    dedupAppend : List ObjKey -> List ObjKey -> List ObjKey
    dedupAppend acc [] = acc
    dedupAppend acc (x :: xs) = dedupAppend (if any (== x) acc then acc else acc ++ [x]) xs

||| The live table(s) already holding ACCESS EXCLUSIVE in the current transaction (none yet, or the first statement's
||| op and table set).
public export
data ExclusiveHold = NoExclusive | HeldExclusive DdlOpKind (NonEmpty ObjKey)

public export
exclusiveStep : ExclusiveHold -> DdlOpKind -> List ObjKey -> (ExclusiveHold, List Unsafety)
exclusiveStep aeHeld _ [] = (aeHeld, [])
exclusiveStep NoExclusive k (t0 :: ts0) = (HeldExclusive k (MkNonEmpty t0 ts0), [])
exclusiveStep (HeldExclusive firstOp (MkNonEmpty t0 ts0)) k ae =
  let extra = filter (\t => not (any (== t) (t0 :: ts0))) ae in
  case extra of
    [] => (HeldExclusive firstOp (MkNonEmpty t0 ts0), [])
    _  => (HeldExclusive firstOp (MkNonEmpty t0 (ts0 ++ extra)), map (\t2 => MultipleExclusiveTables t0 firstOp t2 k) extra)

||| A transaction's statements, each checked with the relations created before it in the transaction and the plan
||| before it; the result carries the transaction's first traffic-stopping lock and first row touch (PostgreSQL keeps
||| every lock to COMMIT, so the two together fail the whole transaction whatever their order), plus any accepted
||| domain-validation row scan and any non-domain-validation traffic stop (so the two never share a transaction in
||| either order).
public export
record Walk where
  constructor MkWalk
  verdict   : Verdict
  ownScan   : RowTouch
  otherStop : TrafficStop
  after     : Prefix

||| The traffic stop a transaction keeps after a statement, as the accepted reads behind it meet it: the first lock
||| that is not online on an existing table, taken by a statement other than an accepted read (whose SHARE lock is its
||| own bound and stops no reader).
public export
heldAfter : (held : TrafficStop) -> DdlChange ev -> Verdict -> TrafficStop
heldAfter (FirstStop s) _ _ = FirstStop s
heldAfter NoStop c v = if acceptsOwnScan c then NoStop else v.hazard.stop

public export
ownScanOf : DdlChange ev -> Verdict -> RowTouch
ownScanOf c v =
  if acceptsOwnScan c
    then case v.hazard.stop of
      FirstStop s => FirstTouch (MkTouchEvidence s.table s.op ({ cost := ScanRows } s.effect))
      NoStop => NoTouch
    else NoTouch

public export
otherStopOf : DdlChange ev -> Verdict -> TrafficStop
otherStopOf c v = if acceptsOwnScan c then NoStop else v.hazard.stop

public export
firstTouch : RowTouch -> RowTouch -> RowTouch
firstTouch (FirstTouch t) _ = FirstTouch t
firstTouch NoTouch t = t

public export
firstStop : TrafficStop -> TrafficStop -> TrafficStop
firstStop (FirstStop s) _ = FirstStop s
firstStop NoStop s = s

public export
walk : (held : TrafficStop) -> (aeHeld : ExclusiveHold) -> CreatedSet -> Prefix -> List (DdlChange ev) -> Gate.Walk
walk _ _ _ p [] = MkWalk (MkVerdict [] quiet) NoTouch NoStop p
walk held aeHeld created p (c :: rest) =
  let createdFor = withCreated c created
      v = statementVerdict held createdFor p c
      ae = exclusiveLiveTables p createdFor c
      (aeNext, aeErrs) = exclusiveStep aeHeld (opKindOf c) ae
      v' = { failures $= (++ aeErrs) } v
      w = walk (heldAfter held c v) aeNext (afterCreated c createdFor) (advance p c) rest in
  MkWalk (alongside v' w.verdict) (firstTouch (ownScanOf c v) w.ownScan) (firstStop (otherStopOf c v) w.otherStop) w.after

public export
planWalk : Prefix -> List (Transaction ev) -> List Unsafety
planWalk _ [] = []
planWalk p (t :: ts) =
  let w = walk NoStop NoExclusive NoCreated p (changesOf t)
      txHazard = case w.verdict.hazard of
        MkHazard (FirstStop s) (FirstTouch touch) => [StopsTrafficWhileTouchingRows s touch]
        _ => case (w.otherStop, w.ownScan) of
               (FirstStop s, FirstTouch touch) => [StopsTrafficWhileTouchingRows s touch]
               _ => [] in
  w.verdict.failures
  ++ txHazard
  ++ planWalk w.after ts

||| Every lock and precondition failure of a plan's transactions, in order, given the previous snapshot's
||| stored foreign keys, the domains of the previous snapshot and the target, and the domain-holder map.
public export
planFailuresWith : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> (holders : DomainHolders)
                -> List (Transaction ev) -> List Unsafety
planFailuresWith fks ds dh = planWalk (MkPrefix (concatMap storedFk fks) [] [] ds dh)

||| Every lock and precondition failure of a plan's transactions, in order, given the previous snapshot's
||| stored foreign keys and the domains of the previous snapshot and the target (failing closed on unknown domain
||| holders).
public export
planFailures : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction ev)
            -> List Unsafety
planFailures fks ds = planFailuresWith fks ds UnknownHolders

-- Validation state

||| A constraint added NOT VALID and not yet validated: a table's, or a domain's CHECK.
public export
data Pending = PendingOnTable NotValidAdd | PendingOnDomain QualIdent SqlIdent

-- The object a pending constraint is on and its name, in that object's one constraint namespace.
public export
pendingKey : Pending -> (ObjKey, CatalogName)
pendingKey (PendingOnTable a) = (typeRelKey (addedTable a), catalogName (addedName a))
pendingKey (PendingOnDomain d n) = (typeRelKey d, catalogName n)

public export
leftKind : Pending -> DdlOpKind
leftKind (PendingOnTable a) = addKind a
leftKind (PendingOnDomain _ _) = AddDomainCheck NotValid

public export
validatedKind : Pending -> DdlOpKind
validatedKind (PendingOnTable a) = validateKind a
validatedKind (PendingOnDomain _ _) = ValidateDomainCheck

-- What a change adds NOT VALID that the plan owes a validation, and what it validates. A widened CHECK added to a
-- domain inside a composite a table holds (`AlterDomainAddWidenedInComposite`) is added NOT VALID and owes none:
-- PostgreSQL validates no CHECK of such a domain (`typecmds.c get_rels_with_domain`, 0A000), and the drafter adds it
-- only where it admits every value the CHECK it replaces admitted (`Migrate.Draft.isStrictlyWideningDomainCheck`),
-- so every stored value meets it and every write and cast is checked against it from the ADD's commit. pg_constraint
-- holds it NOT VALID for good.
public export
addsPending : DdlChange ev -> List Pending
addsPending (AddNotValid a) = [PendingOnTable a]
addsPending (AlterDomainAddNotValid d c) = [PendingOnDomain d c.name]
addsPending (AlterDomainAddWidenedInComposite _ _) = []
addsPending _ = []

public export
validates : DdlChange ev -> List Pending
validates (ValidateConstraint a) = [PendingOnTable a]
validates (AlterDomainValidate d n) = [PendingOnDomain d n]
validates (AlterDomainValidateWidened d n) = [PendingOnDomain d n]
validates (AlterDomainValidateEmpty d n _) = [PendingOnDomain d n]
validates _ = []

||| The constraints a plan adds NOT VALID validate in a later transaction of the same plan, and every one is validated
||| by its end, so new writes are enforced from the ADD's commit, the rows before are verified at the VALIDATE's, and
||| no plan leaves an installation holding a constraint a later plan would read as valid. The one constraint a plan
||| leaves NOT VALID owes no validation (`addsPending`): a widened CHECK of a domain inside a composite a table holds,
||| which a later plan reads as holding of every stored value, as it does (each met the narrower CHECK it replaced).
public export
validationWalk : (pending : List Pending) -> List (Transaction ev) -> List Unsafety
validationWalk pending [] = map (LeftNotValid . leftKind) pending
validationWalk pending (t :: ts) =
  let cs = changesOf t
      validated = concatMap validates cs
      added = concatMap addsPending cs
      unadded = filter (\v => not (any (\a => pendingKey a == pendingKey v) pending)) validated in
  map (ValidatesUnadded . validatedKind) unadded
  ++ validationWalk (added ++ filter (\a => not (any (\v => pendingKey a == pendingKey v) validated)) pending) ts

public export
validationFailures : List (Transaction ev) -> List Unsafety
validationFailures = validationWalk []

||| Tables cleared by `ClearStoredTable` within a transaction (so their emptiness is established by this migration
||| itself, rather than being an unproved assumption over live user rows).
public export
clearedByChange : DdlChange ev -> List ObjKey
clearedByChange (ClearStoredTable t _) = [typeRelKey t]
clearedByChange _ = []

||| Whether a change carries a live-data guard that can fail on populated live tables: an empty-table guard (`GZ010`)
||| on a table not already cleared by an earlier `ClearStoredTable` in the same migration, or a domain CHECK added
||| validated (SQLSTATE 23514 on a row outside it), which no clear excuses: it only ever opens a plan.
public export
isUnclearLiveDataGuard : List ObjKey -> DdlChange ev -> Bool
isUnclearLiveDataGuard cleared (AlterDomainValidateEmpty _ _ hs@(_ :: _)) =
  any (\h => not (any (== typeRelKey h) cleared)) hs
isUnclearLiveDataGuard _ (AlterDomainAddValidated _ _ _) = True
isUnclearLiveDataGuard _ (ReshapeEmptyTable _ _) = True
isUnclearLiveDataGuard _ (ClearStoredTable _ (_ :: _)) = True
isUnclearLiveDataGuard _ _ = False

||| No live-data guard (`GZ010`; a validated domain CHECK's 23514) may execute after an earlier transaction or
||| `-- grizzle: no-transaction` statement has already committed, so a refusal on populated live tables can never leave
||| a folder half-applied.
public export
guardOrderWalk : (hasPriorCommit : Bool) -> (cleared : List ObjKey) -> List (Transaction ev) -> List Unsafety
guardOrderWalk _ _ [] = []
guardOrderWalk hasPriorCommit cleared (t :: ts) =
  let cs = changesOf t
      bad = if hasPriorCommit
              then map (GuardAfterNonAtomicCommit . opKindOf) (filter (isUnclearLiveDataGuard cleared) cs)
              else []
      cleared' = cleared ++ concatMap clearedByChange cs in
  bad ++ guardOrderWalk True cleared' ts

public export
guardOrderFailures : List (Transaction ev) -> List Unsafety
guardOrderFailures = guardOrderWalk False []

||| Each table's `VALIDATE CONSTRAINT` runs in its own transaction segment: no transaction mixes two tables'
||| validations or places any non-`VALIDATE` statement beside a table validation.
public export
validateIsolationOf : Transaction ev -> List Unsafety
validateIsolationOf t = go Nothing False (changesOf t)
  where
    go : Maybe ObjKey -> (seenOther : Bool) -> List (DdlChange ev) -> List Unsafety
    go _ _ [] = []
    go Nothing seenOther (ValidateConstraint a :: rest) =
      let tbl = typeRelKey (addedTable a)
          err = if seenOther then [ValidateNotIsolated tbl (validateKind a)] else [] in
      err ++ go (Just tbl) seenOther rest
    go (Just tbl0) seenOther (ValidateConstraint a :: rest) =
      let tbl = typeRelKey (addedTable a)
          err = if tbl /= tbl0 then [ValidateNotIsolated tbl (validateKind a)] else [] in
      err ++ go (Just tbl0) seenOther rest
    go Nothing _ (_ :: rest) = go Nothing True rest
    go (Just tbl0) _ (c :: rest) = ValidateNotIsolated tbl0 (opKindOf c) :: go (Just tbl0) True rest

public export
validateIsolationFailures : List (Transaction ev) -> List Unsafety
validateIsolationFailures = concatMap validateIsolationOf

||| The proof term that a plan passes the gate: no lock or precondition failure given the previous
||| snapshot's foreign keys and the domains, every NOT VALID constraint validated in a later transaction of it,
||| no live-data guard scheduled after a non-atomic pre-final commit, and every table's `VALIDATE CONSTRAINT`
||| isolated in its own transaction segment.
||| Its constructor is private: `decidePlan` is the one way to make it, under the erased DDL axiom.
export
data PlanSafe : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> (holders : DomainHolders)
             -> List (Transaction ev) -> Type where
  MkPlanSafe : (0 table : Holds AxDdlLockTable)
            -> (0 safe : planFailuresWith fks ds dh txs ++ validationFailures txs ++ guardOrderFailures txs ++ validateIsolationFailures txs = [])
            -> PlanSafe fks ds dh txs

public export
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> (holders : DomainHolders)
                 -> List (Transaction ev) -> Type where
  PlanPasses : (0 ev : PlanSafe fks ds dh txs) -> PlanDecision fks ds dh txs
  PlanFails  : (because : NonEmpty Unsafety) -> PlanDecision fks ds dh txs

||| Decide the gate for a whole plan. O(changes x (effects x tables + live foreign keys + transactions' adds)).
export
decidePlan : (0 table : Holds AxDdlLockTable) -> (fks : List StoredObject) -> (ds : List ObjKey)
          -> (dh : DomainHolders) -> (txs : List (Transaction ev)) -> PlanDecision fks ds dh txs
decidePlan table fks ds dh txs with (planFailuresWith fks ds dh txs ++ validationFailures txs ++ guardOrderFailures txs ++ validateIsolationFailures txs) proof p
  _ | []        = PlanPasses (MkPlanSafe table p)
  _ | (f :: fs) = PlanFails (MkNonEmpty f fs)
