||| The gate a migration plan passes before it prints: every statement checked as the change it is, and every transaction
||| checked over every lock it keeps until COMMIT.
|||
||| One representation, derived, never passed beside it: a change's statement kind (`opKindOf`, its row of Migrate.Axioms'
||| lock and rewrite table, which gives its locks, costs and transaction mode), the tables its locks fall on
||| (`subjectsOf`, read off the change: its table, a foreign key's referenced table, the relations a view, policy or
||| SQL body reads, the tables a publication drops; and `stateSubjects`, read off the plan so far: a dropped table's
||| foreign keys' referenced tables), the relations new in its transaction (those its transaction created before it),
||| and the preconditions its row relies on, each established by the change or the plan before it (`established`, over
||| the forward pass `Prefix`): a constant missing-value default by the added column's type, a key's index by the
||| CREATE UNIQUE INDEX CONCURRENTLY the plan ran with no NOT NULL of the table left unvalidated, a dropped column by
||| the live foreign keys (the previous snapshot's, then the plan's adds and drops); a table the plan renamed, moved,
||| renamed a column of or dropped a constraint of has no established fact (fail closed).
|||
||| A plan passes when no statement takes a traffic-stopping lock on an existing table while touching its rows, no
||| precondition is missing, a statement that must run outside a transaction block runs `Alone` and only it does, no
||| transaction keeps a traffic-stopping lock while any of its statements touches rows (so an ADD CHECK NOT VALID and
||| its VALIDATE never share one), and every constraint added NOT VALID is validated in a later transaction of the plan
||| (new writes enforced from the ADD's commit, old rows verified at the VALIDATE's). A lock on the tables holding a
||| domain is not checked: the plan does not know them, so it fails closed. `PlanSafe` is made only by `decidePlan`.
module Grizzle.Migrate.Gate

import Data.List
import Grizzle.Base.Prelude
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
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Axioms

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
undoGrantKind (ColumnKey _ _ _ _)   = RevokeOnTable
undoGrantKind (PublicRevokeKey _)   = GrantOnFunction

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
dropKind (MkStoredObject _ KIndex _ _ _ _ _ _ _)         = DropIndexConcurrently
dropKind (MkStoredObject _ KView _ _ _ _ _ _ _)          = DropView
dropKind (MkStoredObject _ KFunction _ _ _ _ _ _ _)      = DropFunction
dropKind (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _) = DropFunction
dropKind (MkStoredObject k KGrant _ _ _ _ _ _ prf)       = undoGrantKind (grantOf k prf)
dropKind (MkStoredObject _ KRlsEnable _ _ _ _ _ _ _)     = DisableRowSecurity
dropKind (MkStoredObject _ KPolicy _ _ _ _ _ _ _)        = DropPolicy

||| A change's row of the lock and rewrite table.
public export
opKindOf : DdlChange lockEv -> DdlOpKind
opKindOf (Create (DbSchema _) _)        = CreateSchema
opKindOf (Create (DbRole _) _)          = CreateRole
opKindOf (Create (DbMembership _) _)    = GrantMembership
opKindOf (Create (DbDomain _) _)        = CreateDomain
opKindOf (Create (DbComposite _) _)     = CreateCompositeType
opKindOf (Create (DbTable _) _)         = CreateTable
opKindOf (Create (DbForeignKey _) Refl) impossible
opKindOf (Create (DbIndex _) Refl) impossible
opKindOf (Create (DbView _) _)          = CreateView
opKindOf (Create (DbFunction _) _)      = CreateFunction
opKindOf (Create (DbWriteFunction _) _) = CreateFunction
opKindOf (Create (DbGrant _ (GrantUsage _ _)) _) = GrantOnSchema
opKindOf (Create (DbGrant _ (GrantConnect _)) _) = GrantOnDatabase
opKindOf (Create (DbGrant _ _) _)       = GrantOnTable
opKindOf (Create (DbRlsEnable _) _)     = EnableRowSecurity
opKindOf (Create (DbRlsPolicy _) _)     = CreatePolicy
opKindOf (Create (DbPublicRevoke _ _) _) = GrantOnFunction
opKindOf (DropStored s) = dropKind s
opKindOf (AddNotValid a)               = addKind a
opKindOf (ValidateConstraint a)        = validateKind a
opKindOf (DropConstraint _ _)           = DropConstraint
opKindOf (CreateKeyIndex _ _ _ _)       = CreateIndexConcurrently
opKindOf (AddKeyUsingIndex _ _ k _)     = case k of
  PrimaryKeyKind => AddPrimaryKeyUsingIndex
  UniqueKeyKind  => AddUniqueUsingIndex
opKindOf (CreateIndexConcurrently _)    = CreateIndexConcurrently
opKindOf (CreateIndexPlain _)           = CreateIndex
opKindOf (AddForeignKeyValid _)         = AddForeignKey Validated
opKindOf (AddColumn _ _ _ _ _ _)        = AddColumn MissingValueDefault
opKindOf (DropDefault _ _)              = DropDefault
opKindOf (DropColumn _ _ _)             = DropColumn
opKindOf (RenameTable _ _)              = RenameTable
opKindOf (RenameColumn _ _ _ _ _)         = RenameColumn
opKindOf (MoveToSchema _ _)             = SetSchema
opKindOf (ReplaceView _)                = ReplaceView
opKindOf (ReplaceFunction _)            = ReplaceFunction
opKindOf (RevokeExecute _ _)            = RevokeOnFunction
opKindOf (AlterPolicy _)                = AlterPolicy
opKindOf (AlterDomainAddNotValid _ _)   = AddDomainCheck NotValid
opKindOf (AlterDomainValidate _ _)      = ValidateDomainCheck
opKindOf (AlterDomainDropCheck _ _)     = DropDomainCheck

||| The relations an object's definition reads (a view's query, a policy's expressions, a SQL body), its own table apart.
public export
reads : ObjKey -> DbObject lockEv -> List ObjKey
reads self o = filter (\k => isRelation k && k /= self) (objDeps o)

public export
on : QualIdent -> List (LockSubject, ObjKey)
on t = [(Target, typeRelKey t)]

||| A foreign key as the plan knows it live: its constraint's key, its table and columns, the table and columns it
||| references (`AnyColumn` where a stored one does not state them: fail closed).
public export
data FkColumns = These (List String) | AnyColumn

public export
record LiveFk where
  constructor MkLiveFk
  key        : ObjKey
  own        : ObjKey
  ownCols    : FkColumns
  target     : ObjKey
  targetCols : FkColumns

||| A stored foreign key's live form (none for an object of another kind). Its table is its key's own; its referenced table the
||| other relation it depends on, whatever order its dependencies are stored in, itself when it references its own
||| table; more than one candidate gives one live form each (fail closed).
public export
storedFk : StoredObject -> List LiveFk
storedFk s@(MkStoredObject k KForeignKey _ _ _ _ _ _ prf) =
  let own = TypeRelKey (constraintTable k prf)
      (cs, ts) = case s.parts of
                   ForeignKeyParts cs ts => (These cs, These ts)
                   _                     => (AnyColumn, AnyColumn)
      targets = case filter (\d => isRelation d && d /= own) s.deps of
                  [] => [own]
                  ds => ds in
  map (\t => MkLiveFk k own cs t ts) targets
storedFk _ = []

public export
addedFk : ForeignKeyObj -> LiveFk
addedFk fk =
  MkLiveFk (ConstraintKey (catalogQual fk.table) (catalogName fk.name)) (typeRelKey fk.table)
    (These (map (identText . fst) (refPairs fk.shape))) (typeRelKey fk.target)
    (These (map (identText . snd) (refPairs fk.shape)))

public export
hasColumn : String -> FkColumns -> Bool
hasColumn c (These cs) = any (== c) cs
hasColumn _ AnyColumn  = True

||| Whether a live foreign key has column `c` of table `t`, on its own side or the side it references.
public export
holdsColumn : ObjKey -> String -> LiveFk -> Bool
holdsColumn t c fk = (fk.own == t && hasColumn c fk.ownCols) || (fk.target == t && hasColumn c fk.targetCols)

||| The tables a NOT VALID constraint's ADD and VALIDATE lock: its table, and a foreign key's referenced table.
public export
constraintSubjects : NotValidAdd -> List (LockSubject, ObjKey)
constraintSubjects (ForeignKeyAdd fk) = [(Target, typeRelKey fk.table), (Referenced, typeRelKey fk.target)]
constraintSubjects (CheckAdd t _ _)   = on t
constraintSubjects (NotNullAdd t _ _) = on t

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
droppedSubjects (MkStoredObject _ KGrant ds _ _ _ _ _ _)         = map (\d => (Target, d)) (filter isRelation ds)
droppedSubjects (MkStoredObject _ KSchema _ _ _ _ _ _ _)           = []
droppedSubjects (MkStoredObject _ KRole _ _ _ _ _ _ _)             = []
droppedSubjects (MkStoredObject _ KMembership _ _ _ _ _ _ _)       = []
droppedSubjects (MkStoredObject _ KDomain _ _ _ _ _ _ _)           = []
droppedSubjects (MkStoredObject _ KComposite _ _ _ _ _ _ _)        = []
droppedSubjects (MkStoredObject _ KFunction _ _ _ _ _ _ _)         = []
droppedSubjects (MkStoredObject _ KWriteFunction _ _ _ _ _ _ _)    = []

||| The tables a change's locks fall on, by subject, read off the change.
public export
subjectsOf : DdlChange lockEv -> List (LockSubject, ObjKey)
subjectsOf (Create o@(DbTable t) _)     = on t.name
subjectsOf (Create (DbForeignKey _) Refl) impossible
subjectsOf (Create (DbIndex _) Refl) impossible
subjectsOf (Create o@(DbView v) _)      = (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) o)
subjectsOf (Create o@(DbFunction _) _)  = map (\k => (Source, k)) (reads (objKey o) o)
subjectsOf (Create o@(DbWriteFunction _) _) = map (\k => (Source, k)) (reads (objKey o) o)
subjectsOf (Create o@(DbRlsEnable t) _) = on t
subjectsOf (Create o@(DbRlsPolicy (MkRlsPolicyObj _ t _ _ _ _ _)) _) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) o)
subjectsOf (Create o@(DbGrant _ _) _)   = map (\k => (Target, k)) (filter isRelation (objDeps o))
subjectsOf (Create _ _)                 = []
subjectsOf (DropStored s) = droppedSubjects s
subjectsOf (AddNotValid a)              = constraintSubjects a
subjectsOf (ValidateConstraint a)       = constraintSubjects a
subjectsOf (DropConstraint t _)         = on t
subjectsOf (CreateKeyIndex t _ _ _)     = on t
subjectsOf (AddKeyUsingIndex t _ _ _)   = on t
subjectsOf (CreateIndexConcurrently i)  = on i.table
subjectsOf (CreateIndexPlain i)         = on i.table
subjectsOf (AddForeignKeyValid fk)      = constraintSubjects (ForeignKeyAdd fk)
subjectsOf (AddColumn t _ _ _ _ _)      = on t
subjectsOf (DropDefault t _)            = on t
subjectsOf (DropColumn t _ _)           = on t
subjectsOf (RenameTable t _)            = on t
subjectsOf (RenameColumn t _ _ _ _)       = on t
subjectsOf (MoveToSchema t _)           = on t
subjectsOf (ReplaceView v)              =
  (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) (DbView {lockEv} v))
subjectsOf (ReplaceFunction f)          = map (\k => (Source, k)) (reads (fnKey (fnName f)) (DbFunction {lockEv} f))
subjectsOf (RevokeExecute _ _)          = []
subjectsOf (AlterPolicy p@(MkRlsPolicyObj _ t _ _ _ _ _)) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) (DbRlsPolicy {lockEv} p))
subjectsOf (AlterDomainAddNotValid _ _) = []
subjectsOf (AlterDomainValidate _ _)    = []
subjectsOf (AlterDomainDropCheck _ _)   = []

||| The relations a change creates: no other session sees them before its transaction commits.
public export
creates : DdlChange lockEv -> List ObjKey
creates (Create (DbTable t) _) = [typeRelKey t.name]
creates (Create (DbView v) _)  = [typeRelKey v.name]
creates _ = []

-- The plan so far: a forward pass over its changes

||| What the plan has done before a change, and what the installation held before the plan: the live foreign keys (the
||| previous snapshot's, then the plan's adds and drops), the key indexes the plan built CONCURRENTLY, the NOT NULLs it
||| added NOT VALID and has not validated, the tables it renamed, moved, renamed a column of or dropped a constraint
||| of (whose earlier facts no longer speak of them: fail closed), and the domains of the previous snapshot and the
||| target (a column type naming one has a domain constraint, so its default is no missing value).
public export
record Prefix where
  constructor MkPrefix
  liveFks       : List LiveFk
  keyIndexes    : List (ObjKey, String)
  notNullsOpen  : List (ObjKey, String)
  reshaped      : List ObjKey
  domains       : List ObjKey

public export
renamedKey : QualIdent -> SqlIdent -> ObjKey
renamedKey t to = typeRelKey (MkQualIdent t.schema to)

public export
movedKey : QualIdent -> SqlIdent -> ObjKey
movedKey t s = typeRelKey (MkQualIdent s t.name)

public export
notNullKey : QualIdent -> SqlIdent -> (ObjKey, String)
notNullKey t n = (typeRelKey t, identText n)

||| The plan after a change.
public export
advance : Prefix -> DdlChange lockEv -> Prefix
advance p (AddNotValid (ForeignKeyAdd fk))       = { liveFks $= (addedFk fk ::) } p
advance p (AddForeignKeyValid fk)                = { liveFks $= (addedFk fk ::) } p
advance p (AddNotValid (NotNullAdd t n _))       = { notNullsOpen $= (notNullKey t n ::) } p
advance p (ValidateConstraint (NotNullAdd t n _)) = { notNullsOpen $= filter (/= notNullKey t n) } p
advance p (DropStored s)                         = { liveFks $= filter (\fk => fk.key /= s.key) } p
advance p (CreateKeyIndex t ix _ _)              = { keyIndexes $= ((typeRelKey t, identText ix) ::) } p
advance p (RenameTable t to)                     = { reshaped $= (\r => typeRelKey t :: renamedKey t to :: r) } p
advance p (MoveToSchema t s)                     = { reshaped $= (\r => typeRelKey t :: movedKey t s :: r) } p
advance p (RenameColumn t _ _ _ _)                 = { reshaped $= (typeRelKey t ::) } p
advance p (DropConstraint t _)                   = { reshaped $= (typeRelKey t ::) } p
advance p _ = p

public export
unreshaped : Prefix -> QualIdent -> Bool
unreshaped p t = not (any (== typeRelKey t) p.reshaped)

||| Whether a type names no domain: every column holds a base type (ruling (a)), a composite or an enum.
public export
unconstrained : List ObjKey -> SqlType -> Bool
unconstrained domains ty = not (any (\k => any (== k) domains) (typeRefs ty []))

||| The preconditions a change's row relies on that the change or the plan before it establishes.
public export
established : Prefix -> DdlChange lockEv -> List Precondition
established p (AddColumn _ _ ty _ _ _) =
  if unconstrained p.domains ty then [ConstantDefaultOfUnconstrainedType] else []
established p (AddKeyUsingIndex t _ _ ix) =
  if unreshaped p t && any (== (typeRelKey t, identText ix)) p.keyIndexes
       && not (any (\nn => fst nn == typeRelKey t) p.notNullsOpen)
     then [ValidUniqueIndexOnNotNullColumns] else []
established p (DropColumn t c _) =
  if unreshaped p t && not (any (holdsColumn (typeRelKey t) (identText c)) p.liveFks) then [NoForeignKeyOnColumn] else []
established _ _ = []

||| The tables a change's locks fall on that the plan's state names: a dropped table's foreign keys' referenced tables.
public export
stateSubjects : Prefix -> DdlChange lockEv -> List (LockSubject, ObjKey)
stateSubjects p (DropStored s) = case s.kind of
  KTable => map (\fk => (Referenced, fk.target)) (filter (\fk => fk.own == s.key) p.liveFks)
  _      => []
stateSubjects _ _ = []

-- One statement

||| What a lock falls on.
public export
data SubjectTable = NoTable | CreatedInTransaction ObjKey | ExistingTable ObjKey

public export
tablesFor : LockSubject -> List (LockSubject, ObjKey) -> List ObjKey
tablesFor x ts = map snd (filter (\st => fst st == x) ts)

public export
subjectTables : List ObjKey -> List (LockSubject, ObjKey) -> LockSubject -> List SubjectTable
subjectTables created ts s =
  case tablesFor s ts of
    [] => [NoTable]
    us => map (\t => if any (== t) created then CreatedInTransaction t else ExistingTable t) us

public export
safeOn : SubjectTable -> Effect -> Bool
safeOn (ExistingTable _) e = case e.cost of
  CatalogOnly => True
  _           => online e.mode
safeOn _ _ = True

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
  ||| A statement that must run alone shares a transaction, or one that must run in a transaction runs alone.
  WrongTxMode          : DdlOpKind -> Unsafety
  ||| The transaction keeps a lock stopping traffic on an existing table while a statement of it touches rows.
  StopsTrafficWhileTouchingRows : Unsafety
  ||| A VALIDATE whose constraint no earlier transaction of the plan added NOT VALID.
  ValidatesUnadded    : DdlOpKind -> Unsafety
  ||| A constraint the plan adds NOT VALID and never validates: a later plan would read it as valid.
  LeftNotValid        : DdlOpKind -> Unsafety

public export
requiredSubject : DdlOpKind -> LockSubject -> Bool
requiredSubject _ Target = True
requiredSubject (AddForeignKey _) Referenced = True
requiredSubject ValidateForeignKey Referenced = True
requiredSubject DropForeignKey Referenced = True
requiredSubject _ _ = False

public export
effectFailures : List ObjKey -> DdlOpKind -> List (LockSubject, ObjKey) -> Effect -> List Unsafety
effectFailures created k ts e =
  case e.subject of
    TablesUsingDomain => [DomainHoldersUnknown k]
    s => (if requiredSubject k s && null (tablesFor s ts) then [SubjectNotNamed k s] else [])
         ++ concatMap (\st => case st of
                                ExistingTable t => if safeOn st e then [] else [LockStopsTraffic t k e]
                                _ => []) (subjectTables created ts s)

public export
allSubjects : Prefix -> DdlChange lockEv -> List (LockSubject, ObjKey)
allSubjects p c = subjectsOf c ++ stateSubjects p c

public export
dropsLiveFk : Prefix -> DdlChange lockEv -> List Unsafety
dropsLiveFk p (DropConstraint t n) =
  let k = ConstraintKey (catalogQual t) (catalogName n) in
  if any (\fk => fk.key == k) p.liveFks then [DropsForeignKeyAsConstraint (typeRelKey t)] else []
dropsLiveFk _ _ = []

public export
statementFailures : List ObjKey -> Prefix -> DdlChange lockEv -> List Unsafety
statementFailures created p c =
  let k = opKindOf c
      row = axiomOf k
      held = established p c in
  concatMap (effectFailures created k (allSubjects p c)) row.effects
  ++ map (PreconditionNotHeld k) (filter (\pc => not (elem pc held)) row.preconditions)
  ++ dropsLiveFk p c

public export
stopsTraffic : List ObjKey -> Prefix -> DdlChange lockEv -> Bool
stopsTraffic created p c =
  any (\e => any (\st => case st of
                           ExistingTable _ => not (online e.mode)
                           _ => False) (subjectTables created (allSubjects p c) e.subject)) (axiomOf (opKindOf c)).effects

public export
touchesRows : List ObjKey -> Prefix -> DdlChange lockEv -> Bool
touchesRows created p c =
  any (\e => any (\st => case (st, e.cost) of
                           (ExistingTable _, CatalogOnly) => False
                           (ExistingTable _, _) => True
                           _ => False) (subjectTables created (allSubjects p c) e.subject)) (axiomOf (opKindOf c)).effects

public export
mustRunAlone : DdlChange lockEv -> Bool
mustRunAlone c = case (axiomOf (opKindOf c)).txMode of
  OutsideTransaction => True
  InTransaction      => False

-- Transactions and the plan

||| What the runner executes as one: changes in one transaction, or one change alone outside any transaction block.
public export
data Transaction : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  InOne : (changes : NonEmpty (DdlChange lockEv)) -> Transaction lockEv
  Alone : (change : DdlChange lockEv) -> Transaction lockEv

public export
changesOf : Transaction lockEv -> List (DdlChange lockEv)
changesOf (InOne cs) = neToList cs
changesOf (Alone c) = [c]

||| A transaction's statements, each checked with the relations created before it in the transaction and the plan
||| before it; the result carries whether any keeps a traffic-stopping lock and whether any touches rows (PostgreSQL
||| keeps every lock to COMMIT, so the two together fail the whole transaction whatever their order).
public export
record Walk where
  constructor MkWalk
  failures : List Unsafety
  stops    : Bool
  touches  : Bool
  after    : Prefix

public export
walk : List ObjKey -> Prefix -> List (DdlChange lockEv) -> Walk
walk _ p [] = MkWalk [] False False p
walk created p (c :: rest) =
  let here = statementFailures created p c
      w = walk (creates c ++ created) (advance p c) rest in
  MkWalk (here ++ w.failures) (stopsTraffic created p c || w.stops) (touchesRows created p c || w.touches) w.after

public export
txModeFailures : Transaction lockEv -> List Unsafety
txModeFailures (Alone c) = if mustRunAlone c then [] else [WrongTxMode (opKindOf c)]
txModeFailures (InOne cs) = map (WrongTxMode . opKindOf) (filter mustRunAlone (neToList cs))

public export
planWalk : Prefix -> List (Transaction lockEv) -> List Unsafety
planWalk _ [] = []
planWalk p (t :: ts) =
  let w = walk [] p (changesOf t) in
  txModeFailures t ++ w.failures ++ (if w.stops && w.touches then [StopsTrafficWhileTouchingRows] else [])
  ++ planWalk w.after ts

||| Every lock, precondition and transaction-mode failure of a plan's transactions, in order, given the previous snapshot's
||| stored foreign keys and the domains of the previous snapshot and the target.
public export
planFailures : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction lockEv)
            -> List Unsafety
planFailures fks ds = planWalk (MkPrefix (concatMap storedFk fks) [] [] [] ds)

-- Validation state

public export
addKey : NotValidAdd -> (ObjKey, String)
addKey a = (typeRelKey (addedTable a), identText (addedName a))

||| The constraints a plan adds NOT VALID validate in a later transaction of the same plan, and every one is validated
||| by its end, so new writes are enforced from the ADD's commit, the rows before are verified at the VALIDATE's, and
||| no plan leaves an installation holding a constraint a later plan would read as valid.
public export
validationWalk : (pending : List NotValidAdd) -> List (Transaction lockEv) -> List Unsafety
validationWalk pending [] = map (LeftNotValid . addKind) pending
validationWalk pending (t :: ts) =
  let cs = changesOf t
      validated = concatMap (\c => case c of { ValidateConstraint a => [a]; _ => [] }) cs
      added = concatMap (\c => case c of { AddNotValid a => [a]; _ => [] }) cs
      unadded = filter (\v => not (any (\a => addKey a == addKey v) pending)) validated in
  map (ValidatesUnadded . validateKind) unadded
  ++ validationWalk (added ++ filter (\a => not (any (\v => addKey a == addKey v) validated)) pending) ts

public export
validationFailures : List (Transaction lockEv) -> List Unsafety
validationFailures = validationWalk []

||| The proof term that a plan passes the gate: no lock, precondition or placement failure given the previous
||| snapshot's foreign keys and the domains, and every NOT VALID constraint validated in a later transaction of it.
||| Its constructor is private: `decidePlan` is the one way to make it, under the erased DDL axiom.
export
data PlanSafe : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction lockEv)
             -> Type where
  MkPlanSafe : (0 table : Holds AxDdlLockTable) -> (0 safe : planFailures fks ds txs ++ validationFailures txs = [])
            -> PlanSafe fks ds txs

public export
data PlanDecision : (previousForeignKeys : List StoredObject) -> (domains : List ObjKey) -> List (Transaction lockEv)
                 -> Type where
  PlanPasses : (0 ev : PlanSafe fks ds txs) -> PlanDecision fks ds txs
  PlanFails  : (because : NonEmpty Unsafety) -> PlanDecision fks ds txs

||| Decide the gate for a whole plan. O(changes x (effects x tables + live foreign keys + transactions' adds)).
export
decidePlan : (0 table : Holds AxDdlLockTable) -> (fks : List StoredObject) -> (ds : List ObjKey)
          -> (txs : List (Transaction lockEv)) -> PlanDecision fks ds txs
decidePlan table fks ds txs with (planFailures fks ds txs ++ validationFailures txs) proof p
  _ | []        = PlanPasses (MkPlanSafe table p)
  _ | (f :: fs) = PlanFails (MkNonEmpty f fs)
