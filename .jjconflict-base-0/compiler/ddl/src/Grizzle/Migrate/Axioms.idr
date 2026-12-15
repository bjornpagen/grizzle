||| PostgreSQL 19.0's DDL lock and rewrite table: for every statement a migration may run, the table locks it takes
||| (on its target, on a referenced table, on the tables using a domain, on a source table), what it costs on the rows
||| of each (catalog only, a scan, an index build, a heap rewrite, row writes) and whether it runs inside a
||| transaction. `axiomOf` is total over `DdlOpKind`, so a statement this table does not state cannot be scheduled.
|||
||| The facts rest on axiom of Grizzle.PgAxiom, `AxDdlLockTable` (the lock modes and the costs), and every row is held by a probe on stock PostgreSQL 19.0 (Migrate.Probes `ddlProbe`): the strongest mode the probing
||| transaction holds on each table (`pg_locks`), whether the table's `relfilenode` changed, and, for the cost, a
||| counterexample row that the statement refuses exactly when it reads the rows.
|||
||| Migrate.Gate checks a plan's changes by this table.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
axiomOf GrantOnDatabase =
  inTx []
    "catalog/aclchk.c ExecGrant_Database: pg_database rows only, the DO block's EXECUTE one utility statement"
axiomOf RevokeOnDatabase =
  inTx []
    "catalog/aclchk.c ExecGrant_Database: pg_database rows only, the DO block's EXECUTE one utility statement"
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
axiomOf CreateExtension =
  inTx []
    "commands/extension.c CreateExtension (IF NOT EXISTS, a no-op where the extension stands): pg_extension and the rows its script writes (btree_gist: pg_proc, pg_type, pg_operator, pg_opfamily, pg_opclass, pg_amop, pg_amproc) only"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
axiomOf CreateExtension =
  inTx []
    "commands/extension.c CreateExtension (IF NOT EXISTS, a no-op where the extension stands): pg_extension and the rows its script writes (btree_gist: pg_proc, pg_type, pg_operator, pg_opfamily, pg_opclass, pg_amop, pg_amproc) only"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
axiomOf CreateExtension =
  inTx []
    "commands/extension.c CreateExtension (IF NOT EXISTS, a no-op where the extension stands): pg_extension and the rows its script writes (btree_gist: pg_proc, pg_type, pg_operator, pg_opfamily, pg_opclass, pg_amop, pg_amproc) only"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
axiomOf CreateExtension =
  inTx []
    "commands/extension.c CreateExtension (IF NOT EXISTS, a no-op where the extension stands): pg_extension and the rows its script writes (btree_gist: pg_proc, pg_type, pg_operator, pg_opfamily, pg_opclass, pg_amop, pg_amproc) only"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
axiomOf UpdateRows =
  inTx [eff Target RowExclusive WriteRows, eff Source AccessShare ScanRows]
    "executor: an UPDATE's target takes RowExclusiveLock, a table it reads AccessShareLock"
axiomOf InsertSelect =
  inTx [eff Target RowExclusive WriteRows, eff Source AccessShare ScanRows]
    "executor: an INSERT's target takes RowExclusiveLock, a table it reads AccessShareLock"
