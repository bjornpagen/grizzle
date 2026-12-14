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
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name
import Grizzle.Ddl.Key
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
isSchema : ObjKey -> Bool
isSchema k = case k.objClass of
  KeySchema => True
  _         => False

public export
isRelation : ObjKey -> Bool
isRelation k = case k.objClass of
  KeyTypeRel => True
  _          => False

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
opKindOf (Create (DbGrant _ _) _)       = GrantOnTable
opKindOf (Create (DbRlsEnable _) _)     = EnableRowSecurity
opKindOf (Create (DbRlsPolicy _) _)     = CreatePolicy
opKindOf (Create (DbPublication _) _)   = CreatePublication
opKindOf (DropStored s) = case s.kind of
  KSchema        => DropSchema
  KRole          => DropRole
  KMembership    => RevokeMembership
  KDomain        => DropDomain
  KComposite     => DropCompositeType
  KTable         => DropTable
  KForeignKey    => DropForeignKey
  KIndex         => DropIndexConcurrently
  KView          => DropView
  KFunction      => DropFunction
  KWriteFunction => DropFunction
  KGrant         => if any isSchema s.deps then RevokeOnSchema else RevokeOnTable
  KRlsEnable     => DisableRowSecurity
  KPolicy        => DropPolicy
  KPublication   => DropPublication
opKindOf (AddNotValid a)               = addKind a
opKindOf (ValidateConstraint a)        = validateKind a
opKindOf (DropConstraint _ _)           = DropConstraint
opKindOf (CreateKeyIndex _ _ _ _)       = CreateIndexConcurrently
opKindOf (AddKeyUsingIndex _ _ k _)     = case k of
  PrimaryKeyKind => AddPrimaryKeyUsingIndex
  UniqueKeyKind  => AddUniqueUsingIndex
opKindOf (CreateIndexConcurrently _)    = CreateIndexConcurrently
opKindOf (AddColumn _ _ _ _ _)          = AddColumn MissingValueDefault
opKindOf (DropDefault _ _)              = DropDefault
opKindOf (DropColumn _ _)               = DropColumn
opKindOf (RenameTable _ _)              = RenameTable
opKindOf (RenameColumn _ _ _)           = RenameColumn
opKindOf (MoveToSchema _ _)             = SetSchema
opKindOf (ReplaceView _)                = ReplaceView
opKindOf (ReplaceFunction _)            = ReplaceFunction
opKindOf (RevokeExecute _ _)            = RevokeOnFunction
opKindOf (AlterPolicy _)                = AlterPolicy
opKindOf (PublicationTables _ _)        = AlterPublication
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

||| A stored foreign key's live form. Its table is its key's own (`qualParts table ++ [name]`); its referenced table the
||| other relation it depends on, whatever order its dependencies are stored in, itself when it references its own
||| table; more than one candidate gives one live form each (fail closed).
public export
storedFk : StoredObject -> List LiveFk
storedFk s =
  let own = MkObjKey KeyTypeRel (take 2 s.key.parts)
      (cs, ts) = case s.parts of
                   ForeignKeyParts cs ts => (These cs, These ts)
                   _                     => (AnyColumn, AnyColumn)
      targets = case filter (\k => isRelation k && k /= own) s.deps of
                  [] => [own]
                  ks => ks in
  map (\t => MkLiveFk s.key own cs t ts) targets

public export
addedFk : ForeignKeyObj -> LiveFk
addedFk fk =
  MkLiveFk (MkObjKey KeyConstraint (qualParts fk.table ++ [identText fk.name])) (typeRelKey fk.table)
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
subjectsOf (Create o@(DbPublication p) _) = map (\t => (Target, typeRelKey t)) (neToList p.tables)
subjectsOf (Create _ _)                 = []
subjectsOf (DropStored s) = case s.kind of
  KTable      => [(Target, s.key)]
  KView       => [(Target, s.key)]
  KIndex      => map (\k => (Target, k)) (filter isRelation s.deps)
  KForeignKey => concatMap (\fk => [(Target, fk.own), (Referenced, fk.target)]) (storedFk s)
  KPolicy     => [(Target, MkObjKey KeyTypeRel (take 2 s.key.parts))]
  KRlsEnable  => [(Target, MkObjKey KeyTypeRel s.key.parts)]
  KGrant      => map (\k => (Target, k)) (filter isRelation s.deps)
  _           => []
subjectsOf (AddNotValid a)              = constraintSubjects a
subjectsOf (ValidateConstraint a)       = constraintSubjects a
subjectsOf (DropConstraint t _)         = on t
subjectsOf (CreateKeyIndex t _ _ _)     = on t
subjectsOf (AddKeyUsingIndex t _ _ _)   = on t
subjectsOf (CreateIndexConcurrently i)  = on i.table
subjectsOf (AddColumn t _ _ _ _)        = on t
subjectsOf (DropDefault t _)            = on t
subjectsOf (DropColumn t _)             = on t
subjectsOf (RenameTable t _)            = on t
subjectsOf (RenameColumn t _ _)         = on t
subjectsOf (MoveToSchema t _)           = on t
subjectsOf (ReplaceView v)              =
  (Target, typeRelKey v.name) :: map (\k => (Source, k)) (reads (typeRelKey v.name) (DbView {lockEv} v))
subjectsOf (ReplaceFunction f)          = map (\k => (Source, k)) (reads (fnKey (fnName f)) (DbFunction {lockEv} f))
subjectsOf (RevokeExecute _ _)          = []
subjectsOf (AlterPolicy p@(MkRlsPolicyObj _ t _ _ _ _ _)) =
  (Target, typeRelKey t) :: map (\k => (Source, k)) (reads (typeRelKey t) (DbRlsPolicy {lockEv} p))
subjectsOf (PublicationTables p gone)   =
  map (\t => (Target, typeRelKey t)) (neToList p.tables) ++ map (\t => (Departing, typeRelKey t)) gone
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
renamedKey t to = MkObjKey KeyTypeRel [identText t.schema, identText to]

public export
movedKey : QualIdent -> SqlIdent -> ObjKey
movedKey t s = MkObjKey KeyTypeRel [identText s, identText t.name]

public export
notNullKey : QualIdent -> SqlIdent -> (ObjKey, String)
notNullKey t n = (typeRelKey t, identText n)

||| The plan after a change.
public export
advance : Prefix -> DdlChange lockEv -> Prefix
advance p (AddNotValid (ForeignKeyAdd fk))       = { liveFks $= (addedFk fk ::) } p
advance p (AddNotValid (NotNullAdd t n _))       = { notNullsOpen $= (notNullKey t n ::) } p
advance p (ValidateConstraint (NotNullAdd t n _)) = { notNullsOpen $= filter (/= notNullKey t n) } p
advance p (DropStored s)                         = { liveFks $= filter (\fk => fk.key /= s.key) } p
advance p (CreateKeyIndex t ix _ _)              = { keyIndexes $= ((typeRelKey t, identText ix) ::) } p
advance p (RenameTable t to)                     = { reshaped $= (\r => typeRelKey t :: renamedKey t to :: r) } p
advance p (MoveToSchema t s)                     = { reshaped $= (\r => typeRelKey t :: movedKey t s :: r) } p
advance p (RenameColumn t _ _)                   = { reshaped $= (typeRelKey t ::) } p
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
established p (AddColumn _ _ ty _ _) =
  if unconstrained p.domains ty then [ConstantDefaultOfUnconstrainedType] else []
established p (AddKeyUsingIndex t _ _ ix) =
  if unreshaped p t && any (== (typeRelKey t, identText ix)) p.keyIndexes
       && not (any (\nn => fst nn == typeRelKey t) p.notNullsOpen)
     then [ValidUniqueIndexOnNotNullColumns] else []
established p (DropColumn t c) =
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
  ||| No unvalidated ADD of this name in an earlier transaction, including a repeated VALIDATE.
  ValidatesUnadded    : DdlOpKind -> Unsafety
  ||| A VALIDATE names an open ADD but states another kind or locks other tables.
  ValidationMismatch  : (added, validation : NotValidAdd) -> Unsafety
  ||| Two open ADDs claim the same constraint of a table.
  DuplicateNotValid   : NotValidAdd -> Unsafety
  ||| A constraint the plan adds NOT VALID and never validates: a later plan would read it as valid.
  LeftNotValid        : DdlOpKind -> Unsafety
  ||| A change between an ADD NOT VALID and its VALIDATE drops, renames, moves or recreates the constraint, its table,
  ||| its referenced table, a column of either or their schema: the VALIDATE would meet another constraint or none.
  PendingInvalidated  : NotValidAdd -> (by : DdlOpKind) -> Unsafety
  ||| A domain CHECK added NOT VALID while one of the same name is open or was validated by this plan.
  DuplicateDomainCheck : (domain : QualIdent) -> (name : SqlIdent) -> Unsafety
  ||| A change between a domain's ADD CHECK NOT VALID and its VALIDATE drops the check or the domain.
  DomainCheckInvalidated : (domain : QualIdent) -> (name : SqlIdent) -> (by : DdlOpKind) -> Unsafety
  ||| A destructive change in a transaction not drained of the previous image's writers.
  DestroysUnderOldWriters : DdlOpKind -> Unsafety

||| A failure's arm and the statement kind it names (`ddlOpNumber`; 0 where it names none, a validation mismatch the
||| VALIDATE's): what a refusal reports and a test compares.
public export
unsafetyCode : Unsafety -> (Nat, Bits32)
unsafetyCode (LockStopsTraffic _ k _)          = (0, ddlOpNumber k)
unsafetyCode (PreconditionNotHeld k _)         = (1, ddlOpNumber k)
unsafetyCode (SubjectNotNamed k _)             = (2, ddlOpNumber k)
unsafetyCode (DomainHoldersUnknown k)          = (3, ddlOpNumber k)
unsafetyCode (DropsForeignKeyAsConstraint _)   = (4, 0)
unsafetyCode (WrongTxMode k)                   = (5, ddlOpNumber k)
unsafetyCode StopsTrafficWhileTouchingRows     = (6, 0)
unsafetyCode (ValidatesUnadded k)              = (7, ddlOpNumber k)
unsafetyCode (ValidationMismatch _ v)          = (8, ddlOpNumber (validateKind v))
unsafetyCode (DuplicateNotValid a)             = (9, ddlOpNumber (addKind a))
unsafetyCode (LeftNotValid k)                  = (10, ddlOpNumber k)
unsafetyCode (PendingInvalidated _ k)          = (11, ddlOpNumber k)
unsafetyCode (DuplicateDomainCheck _ _)        = (12, ddlOpNumber (AddDomainCheck NotValid))
unsafetyCode (DomainCheckInvalidated _ _ k)    = (13, ddlOpNumber k)
unsafetyCode (DestroysUnderOldWriters k)       = (14, ddlOpNumber k)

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
  let k = MkObjKey KeyConstraint (qualParts t ++ [identText n]) in
  if any (\fk => fk.key == k) p.liveFks then [DropsForeignKeyAsConstraint (typeRelKey t)] else []
dropsLiveFk _ _ = []

public export
statementFailures : List ObjKey -> Prefix -> DdlChange lockEv -> List Unsafety
statementFailures created p c =
  let k = opKindOf c
      row = axiomOf k
      held = established p c in
  concatMap (effectFailures created k (allSubjects p c)) row.effects
  ++ map (PreconditionNotHeld k) (filter (\pc => not (any (\h => preconditionNumber h == preconditionNumber pc) held)) row.preconditions)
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

||| What the runner executes as one: changes in one transaction; one change alone outside any transaction block; or
||| changes in one transaction the runner starts only once it holds proof that no writer admitted under the retired
||| image `old` (its contract digest) remains (GENERATIONS' drain).
public export
data Transaction : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  InOne   : (changes : NonEmpty (DdlChange lockEv)) -> Transaction lockEv
  Alone   : (change : DdlChange lockEv) -> Transaction lockEv
  Drained : (old : Digest) -> (changes : NonEmpty (DdlChange lockEv)) -> Transaction lockEv

public export
changesOf : Transaction lockEv -> List (DdlChange lockEv)
changesOf (InOne cs) = neToList cs
changesOf (Alone c) = [c]
changesOf (Drained _ cs) = neToList cs

||| Whether a change removes, renames or narrows what a writer of the previous image names, so that writer fails if it
||| still runs: a stored object's drop (but an index's: a plan's cost, never a statement's meaning), a column's drop or a
||| default a writer relies on, a rename or move, a revoked or replaced function, an altered policy, a publication that
||| loses tables. A constraint's ADD is not one here: whether the old image's writes keep it is GENERATIONS' check of
||| the two generations (AcrossOk), never the gate's.
public export
destructive : DdlChange lockEv -> Bool
destructive (DropStored s) = case s.kind of
  KIndex => False
  _      => True
destructive (DropColumn _ _)           = True
destructive (DropDefault _ _)          = True
destructive (RenameTable _ _)          = True
destructive (RenameColumn _ _ _)       = True
destructive (MoveToSchema _ _)         = True
destructive (ReplaceFunction _)        = True
destructive (RevokeExecute _ _)        = True
destructive (AlterPolicy _)            = True
destructive (PublicationTables _ gone) = not (null gone)
destructive _ = False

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
txModeFailures (Drained _ cs) = map (WrongTxMode . opKindOf) (filter mustRunAlone (neToList cs))

||| A destructive change outside a drained transaction: a writer of the old image may still run against it.
public export
drainFailures : Transaction lockEv -> List Unsafety
drainFailures (Drained _ _) = []
drainFailures t = map (DestroysUnderOldWriters . opKindOf) (filter destructive (changesOf t))

public export
planWalk : Prefix -> List (Transaction lockEv) -> List Unsafety
planWalk _ [] = []
planWalk p (t :: ts) =
  let w = walk [] p (changesOf t) in
  txModeFailures t ++ w.failures ++ (if w.stops && w.touches then [StopsTrafficWhileTouchingRows] else [])
  ++ drainFailures t ++ planWalk w.after ts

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

||| What a VALIDATE does to the open ADDs: it discharges exactly one, leaving the rest, or it fails, leaving them all.
public export
data Discharge : Type where
  Discharged  : (remaining : List NotValidAdd) -> Discharge
  Unsatisfied : Unsafety -> Discharge

||| A VALIDATE names only the table and constraint in SQL. Its lock row and every subject of it must come
||| from the ADD that installed that constraint, including a foreign key's referenced table. (The constraint's body
||| is never printed or read by the VALIDATE; the gate's checks read its kind and subjects, which must be the ADD's.)
public export
consumeValidation : NotValidAdd -> List NotValidAdd -> Discharge
consumeValidation v [] = Unsatisfied (ValidatesUnadded (validateKind v))
consumeValidation v (a :: rest) =
  if addKey a == addKey v
    then if validateKind a == validateKind v && constraintSubjects a == constraintSubjects v
           then Discharged rest
           else Unsatisfied (ValidationMismatch a v)
    else case consumeValidation v rest of
           Discharged r  => Discharged (a :: r)
           Unsatisfied f => Unsatisfied f

||| The tables an ADD's constraint stands on: its own, and a foreign key's referenced table.
public export
addTables : NotValidAdd -> List ObjKey
addTables a = map snd (constraintSubjects a)

||| A constraint's own key, as a stored foreign key's.
public export
constraintKey : NotValidAdd -> ObjKey
constraintKey a = MkObjKey KeyConstraint (qualParts (addedTable a) ++ [identText (addedName a)])

||| Whether a column drop takes an ADD's constraint with it: a NOT NULL's own column, a foreign key's column on either
||| side; a CHECK by its table (its columns are not read here: fail closed).
public export
dropsWith : QualIdent -> SqlIdent -> NotValidAdd -> Bool
dropsWith t c (NotNullAdd u _ col)  = typeRelKey t == typeRelKey u && identText c == identText col
dropsWith t c (ForeignKeyAdd fk)    = holdsColumn (typeRelKey t) (identText c) (addedFk fk)
dropsWith t _ (CheckAdd u _ _)      = typeRelKey t == typeRelKey u

||| Whether a key names a table a rename or move takes away, or one it brings in under that name.
public export
renames : QualIdent -> ObjKey -> ObjKey -> Bool
renames t to k = k == typeRelKey t || k == to

||| Whether a change leaves an open ADD's VALIDATE meeting another constraint or none (fail closed): the constraint's
||| drop; its table's, referenced table's or schema's drop; a column drop that takes it; a rename or move of either
||| table, from or onto its name; a relation created under either table's name. A column rename leaves it: PostgreSQL
||| holds a constraint's columns by number, and the VALIDATE names only the table and the constraint.
public export
invalidates : DdlChange lockEv -> NotValidAdd -> Bool
invalidates (DropConstraint t n) a = typeRelKey t == typeRelKey (addedTable a) && identText n == identText (addedName a)
invalidates (DropStored s) a = case s.kind of
  KTable      => any (== s.key) (addTables a)
  KForeignKey => s.key == constraintKey a
  KSchema     => any (\t => take 1 t.parts == s.key.parts) (addTables a)
  _           => False
invalidates (DropColumn t c) a     = dropsWith t c a
invalidates (RenameTable t to) a   = any (renames t (renamedKey t to)) (addTables a)
invalidates (MoveToSchema t s) a   = any (renames t (movedKey t s)) (addTables a)
invalidates c@(Create _ _) a       = any (\k => any (== k) (creates c)) (addTables a)
invalidates _ _ = False

||| A domain check's identity: its domain and name.
public export
domainCheckKey : QualIdent -> SqlIdent -> (ObjKey, String)
domainCheckKey d n = (typeRelKey d, identText n)

||| Whether a change drops an open domain check: its own drop, or the domain's, or its schema's, or a domain created
||| under its domain's name.
public export
invalidatesDomainCheck : DdlChange lockEv -> (QualIdent, SqlIdent) -> Bool
invalidatesDomainCheck (AlterDomainDropCheck d n) (e, m) = domainCheckKey d n == domainCheckKey e m
invalidatesDomainCheck (DropStored s) (e, _) = case s.kind of
  KDomain => s.key.parts == qualParts e
  KSchema => s.key.parts == [identText e.schema]
  _       => False
invalidatesDomainCheck (Create o@(DbDomain _) _) (e, _) = (objKey o).parts == qualParts e
invalidatesDomainCheck _ _ = False

||| The validation state between transactions: the table constraints and domain checks added NOT VALID by a committed
||| transaction and not yet validated, and the table constraints and domain checks this plan has validated, each by its
||| own key (a second ADD of one fails as a duplicate until a change drops it; a rename or move carries it along).
public export
record Open where
  constructor MkOpen
  tables           : List NotValidAdd
  domains          : List (QualIdent, SqlIdent)
  validatedTables  : List (ObjKey, String)
  validatedDomains : List (ObjKey, String)

||| What a change does to a validated table constraint's key: drops it,
||| or carries it to the table's new name.
public export
carryValidated : DdlChange lockEv -> List (ObjKey, String) -> List (ObjKey, String)
carryValidated (DropConstraint t n) vs = filter (/= (typeRelKey t, identText n)) vs
carryValidated (DropStored s) vs = case s.kind of
  KTable      => filter (\v => fst v /= s.key) vs
  KForeignKey => filter (\v => MkObjKey KeyConstraint ((fst v).parts ++ [snd v]) /= s.key) vs
  KSchema     => filter (\v => take 1 (fst v).parts /= s.key.parts) vs
  _           => vs
carryValidated (RenameTable t to) vs = map (\v => if fst v == typeRelKey t then (renamedKey t to, snd v) else v) vs
carryValidated (MoveToSchema t s) vs = map (\v => if fst v == typeRelKey t then (movedKey t s, snd v) else v) vs
carryValidated _ vs = vs

||| What a change does to a validated domain check's key: its drop, or its domain's or schema's, drops it.
public export
carryValidatedDomains : DdlChange lockEv -> List (ObjKey, String) -> List (ObjKey, String)
carryValidatedDomains (AlterDomainDropCheck d n) vs = filter (/= domainCheckKey d n) vs
carryValidatedDomains (DropStored s) vs = case s.kind of
  KDomain => filter (\v => (fst v).parts /= s.key.parts) vs
  KSchema => filter (\v => take 1 (fst v).parts /= s.key.parts) vs
  _       => vs
carryValidatedDomains _ vs = vs

||| What one transaction adds that opens at its COMMIT.
public export
record Opening where
  constructor MkOpening
  tableAdds  : List NotValidAdd
  domainAdds : List (QualIdent, SqlIdent)

||| A change drops an open ADD (failing it), and drops or carries a validated key.
public export
invalidated : DdlChange lockEv -> Open -> Opening -> (List Unsafety, Open, Opening)
invalidated c o x =
  let k = opKindOf c
      hitT = \a => invalidates c a
      hitD = \dn => invalidatesDomainCheck c dn
      fails = map (\a => PendingInvalidated a k) (filter hitT o.tables ++ filter hitT x.tableAdds)
              ++ map (\dn => DomainCheckInvalidated (fst dn) (snd dn) k) (filter hitD o.domains ++ filter hitD x.domainAdds) in
  ( fails
  , MkOpen (filter (not . hitT) o.tables) (filter (not . hitD) o.domains)
      (carryValidated c o.validatedTables) (carryValidatedDomains c o.validatedDomains)
  , MkOpening (filter (not . hitT) x.tableAdds) (filter (not . hitD) x.domainAdds) )

||| An ADD opens for validation at commit. VALIDATE consumes an earlier ADD immediately, so a second
||| VALIDATE in the transaction cannot use it again; a validated name cannot be added again until it is dropped.
public export
validationTx : Open -> Opening -> List (DdlChange lockEv) -> (List Unsafety, Open)
validationTx o x [] =
  ([], { tables := reverse x.tableAdds ++ o.tables, domains := reverse x.domainAdds ++ o.domains } o)
validationTx o x (AddNotValid a :: cs) =
  let same = \v => addKey v == addKey a in
  if any same o.tables || any same x.tableAdds || any (== addKey a) o.validatedTables
    then let (fs, later) = validationTx o x cs in (DuplicateNotValid a :: fs, later)
    else validationTx o ({ tableAdds $= (a ::) } x) cs
validationTx o x (ValidateConstraint v :: cs) =
  case consumeValidation v o.tables of
    Discharged rest => validationTx ({ tables := rest, validatedTables $= (addKey v ::) } o) x cs
    Unsatisfied f   => let (fs, later) = validationTx o x cs in (f :: fs, later)
validationTx o x (AlterDomainAddNotValid d c :: cs) =
  let key = domainCheckKey d c.name
      same = \dn => domainCheckKey (fst dn) (snd dn) == key in
  if any same o.domains || any same x.domainAdds || any (== key) o.validatedDomains
    then let (fs, later) = validationTx o x cs in (DuplicateDomainCheck d c.name :: fs, later)
    else validationTx o ({ domainAdds $= ((d, c.name) ::) } x) cs
validationTx o x (AlterDomainValidate d n :: cs) =
  let key = domainCheckKey d n
      same = \dn => domainCheckKey (fst dn) (snd dn) == key in
  if any same o.domains
    then validationTx ({ domains $= filter (not . same), validatedDomains $= (key ::) } o) x cs
    else let (fs, later) = validationTx o x cs in (ValidatesUnadded ValidateDomainCheck :: fs, later)
validationTx o x (c :: cs) =
  let (here, o', x') = invalidated c o x
      (fs, later) = validationTx o' x' cs in
  (here ++ fs, later)

||| The constraints a plan adds NOT VALID validate in a later transaction of the same plan, and every one is validated
||| by its end, so new writes are enforced from the ADD's commit, the rows before are verified at the VALIDATE's, and
||| no plan leaves an installation holding a constraint a later plan would read as valid.
public export
validationWalk : Open -> List (Transaction lockEv) -> List Unsafety
validationWalk o [] =
  map (LeftNotValid . addKind) o.tables ++ map (const (LeftNotValid (AddDomainCheck NotValid))) o.domains
validationWalk o (t :: ts) =
  let (fs, later) = validationTx o (MkOpening [] []) (changesOf t) in fs ++ validationWalk later ts

public export
validationFailures : List (Transaction lockEv) -> List Unsafety
validationFailures = validationWalk (MkOpen [] [] [] [])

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
