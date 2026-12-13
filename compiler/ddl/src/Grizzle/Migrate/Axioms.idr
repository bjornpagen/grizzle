||| PostgreSQL 19.0's DDL lock and rewrite table: for every statement a migration may run, the table locks it takes
||| (on its target, on a referenced table, on the tables using a domain, on a source table), what it costs on the rows
||| of each (catalog only, a scan, an index build, a heap rewrite, row writes) and whether it runs inside a
||| transaction. `axiomOf` is total over `DdlOpKind`, so a statement this table does not state cannot be scheduled.
|||
||| The facts rest on axiom of Grizzle.PgAxiom, `AxDdlLockTable` (the lock modes and the costs), and every row is held by a probe on stock PostgreSQL 19.0 (Migrate.Probes `ddlProbe`): the strongest mode the probing
||| transaction holds on each table (`pg_locks`), whether the table's `relfilenode` changed, and, for the cost, a
||| counterexample row that the statement refuses exactly when it reads the rows.
|||
||| `LockScanSafe` is the gate the scheduler demands of every statement it emits: on a table that existed before the
||| transaction, a statement that reads, rebuilds or rewrites rows does it under a lock that conflicts with none of
||| the modes application traffic takes (ACCESS SHARE for reads, ROW SHARE for row locks and foreign key checks, ROW
||| EXCLUSIVE for writes). A statement that only changes the catalog may take any lock: the scheduler fences it with
||| NOWAIT and its lock wait. So a rewriting or scanning statement under a strong lock on a populated table is not
||| representable in a migration.
module Grizzle.Migrate.Axioms

import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds

%default total

-- The table

public export
eff : LockSubject -> TableLockMode -> Cost -> Effect
eff = MkEffect

public export
inTx : List Effect -> String -> DdlAxiom
inTx effs cite = MkDdlAxiom effs InTransaction [] cite

public export
inTxWhen : List Effect -> List Precondition -> String -> DdlAxiom
inTxWhen effs pres cite = MkDdlAxiom effs InTransaction pres cite

||| The row of the table for each statement kind. Sources are PostgreSQL REL_19_0, src/backend/.
public export
axiomOf : DdlOpKind -> DdlAxiom
axiomOf CreateTable =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c DefineRelation; a new table, so no other session waits on it; foreign keys are added apart (AddForeignKey)"
axiomOf DropTable =
  inTx [eff Target AccessExclusive CatalogOnly, eff Referenced AccessExclusive CatalogOnly]
    "catalog/dependency.c performDeletion; commands/trigger.c RemoveTriggerById takes ACCESS EXCLUSIVE on a referenced table's RI triggers' table"
axiomOf RenameTable =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c RenameRelation: AccessExclusiveLock for a table"
axiomOf SetSchema =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableNamespace: RangeVarGetRelidExtended(..., AccessExclusiveLock, ...)"
axiomOf (AddColumn MissingValueDefault) =
  inTxWhen [eff Target AccessExclusive CatalogOnly] [ConstantDefaultOfUnconstrainedType]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AddColumn; ATExecAddColumn stores a non-volatile default as attmissingval (StoreAttrMissingVal), and has_missing leaves verify_new_notnull unset"
axiomOf (AddColumn VirtualGenerated) =
  inTxWhen [eff Target AccessExclusive CatalogOnly] [AddedWithoutNotNull]
    "commands/tablecmds.c ATExecAddColumn: a virtual column stores nothing and is not rewritten; added without NOT NULL, verify_new_notnull stays unset, so no row is read"
axiomOf (AddColumn StoredGenerated) =
  inTx [eff Target AccessExclusive RewriteHeap]
    "commands/tablecmds.c ATExecAddColumn: a generated column fails missing mode, so AT_REWRITE_DEFAULT_VAL"
axiomOf DropColumn =
  inTxWhen [eff Target AccessExclusive CatalogOnly] [NoForeignKeyOnColumn]
    "commands/tablecmds.c AlterTableGetLockLevel AT_DropColumn; ATExecDropColumn marks attisdropped (a foreign key on the column would be dropped with it, taking ACCESS EXCLUSIVE on its other table, hence the precondition)"
axiomOf RenameColumn =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c renameatt: AccessExclusiveLock"
axiomOf (AlterColumnType BinaryCoercible) =
  inTxWhen [eff Target AccessExclusive CatalogOnly] [NoValidCheckOnColumn, NoViewOnColumn, NoExpressionIndexOnColumn, NoForeignKeyOnColumn]
    "commands/tablecmds.c ATColumnChangeRequiresRewrite false (utils/adt/numeric.c numeric_support relabels a widened precision); TryReuseIndex keeps the indexes; constraints over the column are re-added (ATPostAlterTypeParse) and a valid CHECK is verified in phase 3, hence the precondition"
axiomOf (AlterColumnType Rewritten) =
  inTx [eff Target AccessExclusive RewriteHeap]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AlterColumnType; ATPrepAlterColumnType sets AT_REWRITE_COLUMN_REWRITE"
axiomOf SetDefault =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_ColumnDefault"
axiomOf DropDefault =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_ColumnDefault"
axiomOf (SetExpression VirtualExpression) =
  inTxWhen [eff Target AccessExclusive ScanRows] [TableInNoPublication]
    "commands/tablecmds.c ATExecSetExpression: a virtual NOT NULL column sets verify_new_notnull; refused for a table in a publication"
axiomOf (SetExpression StoredExpression) =
  inTx [eff Target AccessExclusive RewriteHeap]
    "commands/tablecmds.c ATExecSetExpression: rewrite = (attgenerated == ATTRIBUTE_GENERATED_STORED)"
axiomOf (AddCheck NotValid) =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AddConstraint, contype CHECK: the default branch, AccessExclusiveLock; NOT VALID skips the phase 3 check"
axiomOf (AddCheck Validated) =
  inTx [eff Target AccessExclusive ScanRows]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AddConstraint (AccessExclusiveLock); the new CHECK is verified over every row in phase 3"
axiomOf (AddForeignKey NotValid) =
  inTx [eff Target ShareRowExclusive CatalogOnly, eff Referenced ShareRowExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel CONSTR_FOREIGN: ShareRowExclusiveLock; ATAddForeignKeyConstraint opens the referenced table ShareRowExclusiveLock"
axiomOf (AddForeignKey Validated) =
  inTx [eff Target ShareRowExclusive ScanRows, eff Referenced ShareRowExclusive ScanRows]
    "commands/tablecmds.c ATAddForeignKeyConstraint, then validateForeignKeyConstraint (utils/adt/ri_triggers.c RI_Initial_Check reads both tables)"
axiomOf ValidateCheck =
  inTx [eff Target ShareUpdateExclusive ScanRows]
    "commands/tablecmds.c AlterTableGetLockLevel AT_ValidateConstraint: ShareUpdateExclusiveLock"
axiomOf ValidateForeignKey =
  inTx [eff Target ShareUpdateExclusive ScanRows, eff Referenced RowShare ScanRows]
    "commands/tablecmds.c AT_ValidateConstraint (ShareUpdateExclusiveLock); ATRewriteTables phase 3 opens the referenced table RowShareLock for validateForeignKeyConstraint (RI_Initial_Check, or row by row with FOR KEY SHARE)"
axiomOf (AddNotNull NotValid) =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AddConstraint, contype NOTNULL: the default branch, AccessExclusiveLock; NOT VALID skips verification"
axiomOf (AddNotNull Validated) =
  inTx [eff Target AccessExclusive ScanRows]
    "commands/tablecmds.c AT_AddConstraint NOTNULL: AccessExclusiveLock, verify_new_notnull scans in phase 3"
axiomOf ValidateNotNull =
  inTx [eff Target ShareUpdateExclusive ScanRows]
    "commands/tablecmds.c AlterTableGetLockLevel AT_ValidateConstraint: ShareUpdateExclusiveLock"
axiomOf AddUniqueUsingIndex =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AddIndexConstraint: AccessExclusiveLock; the index exists and UNIQUE neither sets nor verifies NOT NULL (an invalid, partial or expression index is refused loudly)"
axiomOf AddPrimaryKeyUsingIndex =
  inTxWhen [eff Target AccessExclusive CatalogOnly] [ValidUniqueIndexOnNotNullColumns]
    "commands/tablecmds.c AT_AddIndexConstraint; NOT NULL already holds on every column, so no verification scan"
axiomOf AddKeyBuildingIndex =
  inTx [eff Target AccessExclusive BuildIndex]
    "commands/tablecmds.c AlterTableGetLockLevel CONSTR_PRIMARY/CONSTR_UNIQUE: AccessExclusiveLock, then the index is built (the one way for a WITHOUT OVERLAPS key, whose GiST index USING INDEX does not take)"
axiomOf DropConstraint =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_DropConstraint"
axiomOf DropForeignKey =
  inTx [eff Target AccessExclusive CatalogOnly, eff Referenced AccessExclusive CatalogOnly]
    "commands/tablecmds.c dropconstraint_internal: the referenced table opened AccessExclusiveLock (must match RemoveTriggerById)"
axiomOf RenameConstraint =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c RenameConstraint: RangeVarGetRelidExtended(..., AccessExclusiveLock, ...)"
axiomOf CreateIndex =
  inTx [eff Target Share BuildIndex]
    "commands/indexcmds.c DefineIndex: lockmode = concurrent ? ShareUpdateExclusiveLock : ShareLock"
axiomOf CreateIndexConcurrently =
  MkDdlAxiom [eff Target ShareUpdateExclusive BuildIndex] OutsideTransaction []
    "commands/indexcmds.c DefineIndex: LockRelationIdForSession ShareUpdateExclusiveLock; PreventInTransactionBlock"
axiomOf DropIndex =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c RemoveRelations, RangeVarCallbackForDropRelation: AccessExclusiveLock on the table and the index"
axiomOf DropIndexConcurrently =
  MkDdlAxiom [eff Target ShareUpdateExclusive CatalogOnly] OutsideTransaction []
    "commands/tablecmds.c RemoveRelations: concurrent ? ShareUpdateExclusiveLock; PreventInTransactionBlock"
axiomOf RenameIndex =
  inTx []
    "commands/tablecmds.c RenameRelation: ShareUpdateExclusiveLock on the index alone (is_index_stmt); its table is not locked"
axiomOf CreateTrigger =
  inTx [eff Target ShareRowExclusive CatalogOnly]
    "commands/trigger.c CreateTriggerFiringOn: table_openrv(..., ShareRowExclusiveLock)"
axiomOf DropTrigger =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/trigger.c RemoveTriggerById: table_open(relid, AccessExclusiveLock)"
axiomOf EnableRowSecurity =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_EnableRowSecurity"
axiomOf DisableRowSecurity =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_DisableRowSecurity"
axiomOf ForceRowSecurity =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_ForceRowSecurity"
axiomOf CreatePolicy =
  inTx [eff Target AccessExclusive CatalogOnly, eff Source AccessShare CatalogOnly]
    "commands/policy.c CreatePolicy: RangeVarGetRelidExtended(..., AccessExclusiveLock, ...); transformWhereClause opens the tables its USING and WITH CHECK read AccessShareLock"
axiomOf AlterPolicy =
  inTx [eff Target AccessExclusive CatalogOnly, eff Source AccessShare CatalogOnly]
    "commands/policy.c AlterPolicy: RangeVarGetRelidExtended(..., AccessExclusiveLock, ...)"
axiomOf DropPolicy =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/policy.c RemovePolicyById: table_open(relid, AccessExclusiveLock)"
axiomOf GrantOnTable =
  inTx [eff Target AccessShare CatalogOnly]
    "catalog/aclchk.c objectNamesToOids: lockmode = AccessShareLock"
axiomOf RevokeOnTable =
  inTx [eff Target AccessShare CatalogOnly]
    "catalog/aclchk.c objectNamesToOids: lockmode = AccessShareLock"
axiomOf GrantOnSchema =
  inTx []
    "catalog/aclchk.c ExecGrant_Namespace: pg_namespace rows only"
axiomOf RevokeOnSchema =
  inTx []
    "catalog/aclchk.c ExecGrant_Namespace: pg_namespace rows only"
axiomOf CreateView =
  inTx [eff Target AccessExclusive CatalogOnly, eff Source AccessShare CatalogOnly]
    "commands/view.c DefineView; the view's query is analysed under AccessShareLock on its base tables"
axiomOf ReplaceView =
  inTx [eff Target AccessExclusive CatalogOnly, eff Source AccessShare CatalogOnly]
    "commands/tablecmds.c AlterTableGetLockLevel AT_AddColumnToView, AT_ReplaceRelOptions: AccessExclusiveLock on the view"
axiomOf DropView =
  inTx [eff Target AccessExclusive CatalogOnly]
    "commands/tablecmds.c RemoveRelations: AccessExclusiveLock"
axiomOf CreateDomain =
  inTx []
    "commands/typecmds.c DefineDomain: catalog rows only"
axiomOf DropDomain =
  inTx []
    "catalog/dependency.c performDeletion of a type no column uses"
axiomOf (AddDomainCheck NotValid) =
  inTx []
    "commands/typecmds.c AlterDomainAddConstraint: NOT VALID skips validateDomainCheckConstraint, so no table of the domain is opened"
axiomOf (AddDomainCheck Validated) =
  inTx [eff TablesUsingDomain Share ScanRows]
    "commands/typecmds.c validateDomainCheckConstraint: get_rels_with_domain(domainoid, ShareLock), every row read"
axiomOf ValidateDomainCheck =
  inTx [eff TablesUsingDomain Share ScanRows]
    "commands/typecmds.c AlterDomainValidateConstraint calls validateDomainCheckConstraint: ShareLock on every table of the domain"
axiomOf DropDomainCheck =
  inTx []
    "commands/typecmds.c AlterDomainDropConstraint: pg_type and pg_constraint rows only; no table of the domain is opened"
axiomOf CreateCompositeType =
  inTx []
    "commands/typecmds.c DefineCompositeType: catalog rows only"
axiomOf DropCompositeType =
  inTx []
    "catalog/dependency.c performDeletion of a type nothing depends on"
axiomOf CreateFunction =
  inTx [eff Source RowExclusive CatalogOnly]
    "commands/functioncmds.c CreateFunction: pg_proc rows; with check_function_bodies a LANGUAGE sql body is analysed (catalog/pg_proc.c fmgr_sql_validator), taking ACCESS SHARE on the tables it reads and ROW EXCLUSIVE on those it writes (parse_clause.c setTargetTable); a PL/pgSQL body takes none"
axiomOf ReplaceFunction =
  inTx [eff Source RowExclusive CatalogOnly]
    "commands/functioncmds.c CreateFunction with OR REPLACE: the pg_proc row updated under its OID (, grants and dependents kept); a LANGUAGE sql body analysed as for CreateFunction"
axiomOf DropFunction =
  inTx []
    "catalog/dependency.c performDeletion of a function"
axiomOf GrantOnFunction =
  inTx []
    "catalog/aclchk.c ExecGrant_Routine: pg_proc rows only"
axiomOf RevokeOnFunction =
  inTx []
    "catalog/aclchk.c ExecGrant_Routine: pg_proc rows only"
axiomOf CreateSchema =
  inTx []
    "commands/schemacmds.c CreateSchemaCommand: pg_namespace rows only"
axiomOf DropSchema =
  inTx []
    "catalog/dependency.c performDeletion of an empty schema"
axiomOf CreateRole =
  inTx []
    "commands/user.c CreateRole: pg_authid rows only"
axiomOf AlterRole =
  inTx []
    "commands/user.c AlterRole: pg_authid rows only"
axiomOf DropRole =
  inTx []
    "commands/user.c DropRole: pg_authid rows of a role owning nothing"
axiomOf GrantMembership =
  inTx []
    "commands/user.c GrantRole: pg_auth_members rows only"
axiomOf RevokeMembership =
  inTx []
    "commands/user.c GrantRole (revoke): pg_auth_members rows only"
axiomOf CreatePublication =
  inTx [eff Target ShareUpdateExclusive CatalogOnly]
    "commands/publicationcmds.c OpenTableList: table_openrv(..., ShareUpdateExclusiveLock) on every listed table"
axiomOf AlterPublication =
  inTx [eff Target ShareUpdateExclusive CatalogOnly, eff Departing ShareUpdateExclusive CatalogOnly]
    "commands/publicationcmds.c AlterPublicationTables -> OpenTableList: ShareUpdateExclusiveLock on every listed table, and on every table SET TABLE removes (PublicationDropTables)"
axiomOf DropPublication =
  inTx []
    "catalog/dependency.c performDeletion of a publication: pg_publication rows only"
axiomOf UpdateRows =
  inTx [eff Target RowExclusive WriteRows, eff Source AccessShare ScanRows]
    "executor: an UPDATE's target takes RowExclusiveLock, a table it reads AccessShareLock"
axiomOf InsertSelect =
  inTx [eff Target RowExclusive WriteRows, eff Source AccessShare ScanRows]
    "executor: an INSERT's target takes RowExclusiveLock, a table it reads AccessShareLock"

-- The gate

||| What one lock of a statement falls on.
public export
data SubjectTable : Type where
  ||| The statement names no table for this subject (a domain no column uses): nothing is locked.
  NoTable              : SubjectTable
  ||| A table created in the transaction that runs the statement: no other session sees it before COMMIT.
  CreatedInTransaction : QualIdent -> SubjectTable
  ||| A table that existed before that transaction: other sessions use it.
  ExistingTable        : QualIdent -> SubjectTable

||| A statement as the gate decides it: its kind in the table, and the table each subject of its row falls on (a
||| self-referencing foreign key names its table as both target and referenced).
public export
record DdlStatement where
  constructor MkDdlStatement
  kind   : DdlOpKind
  tables : List (LockSubject, QualIdent)

memTable : QualIdent -> List QualIdent -> Bool
memTable _ [] = False
memTable q (x :: xs) = if q == x then True else memTable q xs

tablesOf : LockSubject -> List (LockSubject, QualIdent) -> List QualIdent
tablesOf _ [] = []
tablesOf x ((y, t) :: rest) = if x == y then t :: tablesOf x rest else tablesOf x rest

||| Where each table a subject falls on stands, `created` being the tables the statement's transaction creates (a
||| subject may name several tables: every table using a domain); a subject naming none is `NoTable`.
public export
subjectTables : (created : List QualIdent) -> List (LockSubject, QualIdent) -> LockSubject -> List SubjectTable
subjectTables created ts s =
  case tablesOf s ts of
    [] => [NoTable]
    us => map (\t => if memTable t created then CreatedInTransaction t else ExistingTable t) us

||| Whether one lock of a statement is safe where it falls: nothing locked, a table new in the transaction, a catalog
||| change only, or a lock application traffic runs beside.
public export
effectSafe : SubjectTable -> Effect -> Bool
effectSafe NoTable _ = True
effectSafe (CreatedInTransaction _) _ = True
effectSafe (ExistingTable _) e =
  case e.cost of
    CatalogOnly => True
    _           => online e.mode

public export
heldIn : List Precondition -> Precondition -> Bool
heldIn [] _ = False
heldIn (h :: hs) p = if preconditionNumber h == preconditionNumber p then True else heldIn hs p

||| What makes a statement unsafe.
public export
data Unsafety : Type where
  ||| A lock that stops application traffic on an existing table while the statement touches its rows.
  LockStopsTraffic    : (table : QualIdent) -> Effect -> Unsafety
  ||| A precondition of the row the scheduler did not establish.
  PreconditionNotHeld : Precondition -> Unsafety
  ||| The row locks the statement's target, and no table is named for it.
  TargetNotNamed      : Effect -> Unsafety

||| A statement's target must be named: a row locking its target with no table given fails closed.
missingTarget : List (LockSubject, QualIdent) -> Effect -> List Unsafety
missingTarget ts e = case (e.subject, tablesOf Target ts) of
  (Target, []) => [TargetNotNamed e]
  _ => []

unsafeLocks : List QualIdent -> List (LockSubject, QualIdent) -> List Effect -> List Unsafety
unsafeLocks _ _ [] = []
unsafeLocks created ts (e :: es) =
  missingTarget ts e
  ++ concatMap (\st => case st of
                         ExistingTable t => if effectSafe (ExistingTable t) e then [] else [LockStopsTraffic t e]
                         _ => []) (subjectTables created ts e.subject)
  ++ unsafeLocks created ts es

||| Every reason the statement is unsafe, in its transaction (`created`) under the preconditions the scheduler `held`.
public export
failures : (created : List QualIdent) -> (held : List Precondition) -> DdlStatement -> List Unsafety
failures created held s =
  unsafeLocks created s.tables (axiomOf s.kind).effects
    ++ map PreconditionNotHeld (filter (\p => not (heldIn held p)) (axiomOf s.kind).preconditions)

||| The proof term that statement `s`, run in a transaction creating `created`, reads, rebuilds or rewrites rows of an
||| existing table only under a lock application traffic runs beside, every precondition of its row `held`. The
||| statement's tables and their states are its own (`subjectTables`), never a caller's claim. Its constructor is
||| private: `decideLockScanSafe` is the one way to make it, and its soundness rests on the DDL axiom AxDdlLockTable,
||| which it takes at quantity 0.
export
data LockScanSafe : (created : List QualIdent) -> (held : List Precondition) -> DdlStatement -> Type where
  MkLockScanSafe : (0 table : Holds AxDdlLockTable)
                -> (0 safe : failures created held s = [])
                -> LockScanSafe created held s

||| The gate's answer: the proof term, or every reason against it (never none).
public export
data LockScanDecision : (created : List QualIdent) -> (held : List Precondition) -> DdlStatement -> Type where
  Safe   : (0 ev : LockScanSafe created held s) -> LockScanDecision created held s
  Unsafe : (because : NonEmpty Unsafety) -> LockScanDecision created held s

||| Decide the gate for one statement. O(effects x created + preconditions x held) per statement, each a handful.
export
decideLockScanSafe : (0 table : Holds AxDdlLockTable)
                  -> (created : List QualIdent)
                  -> (held : List Precondition)
                  -> (s : DdlStatement)
                  -> LockScanDecision created held s
decideLockScanSafe table created held s with (failures created held s) proof p
  _ | []        = Safe (MkLockScanSafe table p)
  _ | (f :: fs) = Unsafe (MkNonEmpty f fs)

-- The transaction

||| Whether a statement's lock on a table that existed before its transaction stops application traffic (conflicts
||| with ACCESS SHARE, ROW SHARE or ROW EXCLUSIVE); PostgreSQL holds it until COMMIT.
public export
stopsTraffic : List QualIdent -> DdlStatement -> Bool
stopsTraffic created s =
  any (\e => any (\st => case st of
                         ExistingTable _ => not (online e.mode)
                         _ => False) (subjectTables created s.tables e.subject)) (axiomOf s.kind).effects

||| Whether a statement reads, builds, rewrites or writes rows of a table that existed before its transaction.
public export
touchesRows : List QualIdent -> DdlStatement -> Bool
touchesRows created s =
  any (\e => any (\st => case (st, e.cost) of
                         (ExistingTable _, CatalogOnly) => False
                         (ExistingTable _, _) => True
                         _ => False) (subjectTables created s.tables e.subject)) (axiomOf s.kind).effects

public export
outsideTransaction : DdlStatement -> Bool
outsideTransaction s = case (axiomOf s.kind).txMode of
  OutsideTransaction => True
  InTransaction      => False

||| What makes a transaction unsafe, beyond its statements' own reasons.
public export
data TransactionFault : Type where
  ||| A statement that cannot run in a transaction block shares one with another statement, or a table it locks is
  ||| claimed created in its transaction (none can be: it runs alone).
  RunsAlone : DdlOpKind -> TransactionFault
  ||| The transaction holds a lock stopping traffic on an existing table while a statement of it touches rows of an
  ||| existing table: the lock is held through the scan, build or write.
  StopsTrafficWhileTouchingRows : TransactionFault

||| Every reason a transaction of `stmts`, creating `created`, is unsafe as a whole.
public export
transactionFaults : (created : List QualIdent) -> List DdlStatement -> List TransactionFault
transactionFaults created stmts =
  concatMap (\s => if outsideTransaction s && (length stmts > 1 || not (null created))
                      then [RunsAlone s.kind] else []) stmts
  ++ (if any (stopsTraffic created) stmts && any (touchesRows created) stmts
         then [StopsTrafficWhileTouchingRows] else [])

||| The proof term that one transaction's statements, creating `created`, never hold a traffic-stopping lock on an
||| existing table while one of them touches rows, and that a statement which must run alone does. Made only by
||| `decideTransactionSafe`; each statement still carries its own `LockScanSafe`.
export
data TransactionSafe : (created : List QualIdent) -> List DdlStatement -> Type where
  MkTransactionSafe : (0 table : Holds AxDdlLockTable)
                   -> (0 safe : transactionFaults created stmts = [])
                   -> TransactionSafe created stmts

public export
data TransactionDecision : (created : List QualIdent) -> List DdlStatement -> Type where
  TransactionIsSafe : (0 ev : TransactionSafe created stmts) -> TransactionDecision created stmts
  TransactionUnsafe : (because : NonEmpty TransactionFault) -> TransactionDecision created stmts

||| Decide the gate over a whole transaction. O(statements x effects x created).
export
decideTransactionSafe : (0 table : Holds AxDdlLockTable)
                     -> (created : List QualIdent)
                     -> (stmts : List DdlStatement)
                     -> TransactionDecision created stmts
decideTransactionSafe table created stmts with (transactionFaults created stmts) proof p
  _ | []        = TransactionIsSafe (MkTransactionSafe table p)
  _ | (f :: fs) = TransactionUnsafe (MkNonEmpty f fs)
