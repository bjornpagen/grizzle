module Grizzle.Ddl.Alter

-- The changes a migration makes to an installed catalogue, and their statements, printed by the same printer as a
-- fresh install (Ddl.Print), so a migrated catalogue and a fresh install print alike. Each form is the online one
-- PostgreSQL 19 offers: CHECKs and foreign keys added NOT VALID then validated (SHARE UPDATE EXCLUSIVE; a domain's
-- VALIDATE takes SHARE on each table holding the domain and reads its rows: an enumeration's column holds one), keys
-- over an index built CONCURRENTLY, supplied columns added with a constant default (a catalog change) and the
-- default dropped, a dropped object dropped by the statement stored with it (never CASCADE). No change rewrites a
-- table: a column's type changes by expand and contract. RENAME and SET SCHEMA take ACCESS EXCLUSIVE briefly, no scan.

import Data.List
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Key
import Grizzle.Ddl.Law

%default total

public export
data KeyKind = PrimaryKeyKind | UniqueKeyKind

-- What a migration may create with its plain CREATE: everything but an index (created CONCURRENTLY) and a foreign key (added NOT
-- VALID, then validated), whose plain CREATEs block writes while they scan.
public export
createsOnline : DbObject ev -> Bool
createsOnline (DbIndex _)      = False
createsOnline (DbForeignKey _) = False
createsOnline _                = True

-- A table constraint PostgreSQL adds NOT VALID: a CHECK.
public export
isCheck : TableConstraint -> Bool
isCheck (UniqueKey _ _) = False
isCheck _               = True

||| A constraint added NOT VALID: PostgreSQL enforces it on every write from the ADD's commit and verifies the rows
||| written before only at its VALIDATE. The VALIDATE carries the same value, so what it validates (and so what it
||| locks: a foreign key's validation also takes ROW SHARE on the table it references, tablecmds.c ATRewriteTables
||| opening it for validateForeignKeyConstraint) is read off the constraint itself, never a tag beside its name.
public export
data NotValidAdd : Type where
  CheckAdd      : (table : QualIdent) -> (c : TableConstraint) -> (0 check : isCheck c = True) -> NotValidAdd
  ForeignKeyAdd : ForeignKeyObj -> NotValidAdd
  NotNullAdd    : (table : QualIdent) -> (name : SqlIdent) -> (column : SqlIdent) -> NotValidAdd

public export
addedTable : NotValidAdd -> QualIdent
addedTable (CheckAdd t _ _)    = t
addedTable (ForeignKeyAdd fk)  = fk.table
addedTable (NotNullAdd t _ _)  = t

constraintName : TableConstraint -> SqlIdent
constraintName (UniqueKey n _)       = n
constraintName (RowCheck n _)        = n
constraintName (ColumnCheck n _ _ _) = n

export
addedName : NotValidAdd -> SqlIdent
addedName (CheckAdd _ c _)    = constraintName c
addedName (ForeignKeyAdd fk)  = fk.name
addedName (NotNullAdd _ n _)  = n

||| The grants on one column of one table, as the installation holds them (or will): the only way to state a change to
||| a column. A column's privileges live on its attribute (pg_attribute.attacl), so a column dropped takes them with it, a
||| column added holds none, and a rename carries them: a change to a column revokes its grants before it and grants the
||| next ones after it, and these are exactly the grants on that column, read from the objects by grantsOnColumn.
export
record ColumnGrants (0 table : QualIdent) (0 column : SqlIdent) where
  constructor MkColumnGrants
  grants : List StoredObject

||| Every grant among the objects that grants a privilege on this column of this table.
export
grantsOnColumn : (table : QualIdent) -> (column : SqlIdent) -> List StoredObject -> ColumnGrants table column
grantsOnColumn t c os = MkColumnGrants (filter onColumn os)
  where
    onColumn : StoredObject -> Bool
    onColumn o = case o.key of
      GrantObjKey (ColumnKey _ _ q col) => q == catalogQual t && col == catalogName c
      _ => False

||| The grants carried by a `ColumnGrants` value.
export
columnGrantsList : ColumnGrants t c -> List StoredObject
columnGrantsList g = g.grants

revokesOf : ColumnGrants t c -> List String
revokesOf g = map (.drop) g.grants

grantsOf : ColumnGrants t c -> List String
grantsOf g = concatMap (\o => neToList o.statements) g.grants

||| One atomic in-place `ALTER TABLE` action executed inside `ReshapeEmptyTable`, after the runtime guard has proved
||| under `ACCESS EXCLUSIVE` that the table holds zero rows.
public export
data ReshapeAction : Type where
  ReshapeDropConstraint : (name : SqlIdent) -> ReshapeAction
  ReshapeAddColumn      : ColumnObj -> ReshapeAction
  ReshapeAlterType      : (column : SqlIdent) -> (type : SqlType) -> ReshapeAction
  ReshapeSetExpression  : (column : SqlIdent) -> (expr : SqlExpr 0 NotNull) -> ReshapeAction
  ReshapeDropExpression : (column : SqlIdent) -> ReshapeAction
  ReshapeDropColumn     : (column : SqlIdent) -> ReshapeAction
  ReshapeAddPrimaryKey  : (SqlIdent, KeyShape) -> ReshapeAction
  ReshapeAddConstraint  : TableConstraint -> ReshapeAction

public export
data DdlChange : (0 ev : Evidence) -> Type where
  ||| A new object, as a fresh install creates it.
  Create                   : (o : DbObject ev) -> (0 online : createsOnline o = True) -> DdlChange ev
  ||| An installed object no longer planned, by its stored DROP.
  DropStored               : StoredObject -> DdlChange ev
  ||| An installed index dropped online outside a transaction block (`DROP INDEX CONCURRENTLY IF EXISTS`,
  ||| SHARE UPDATE EXCLUSIVE on its owning table): emitted in its own `-- grizzle: no-transaction` SQL file.
  DropIndexOnline          : (s : StoredObject) -> (0 isIndex : s.kind = KIndex) -> DdlChange ev
  ||| A CHECK, foreign key or NOT NULL added NOT VALID (no scan), then validated in a later transaction.
  AddNotValid              : NotValidAdd -> DdlChange ev
  ValidateConstraint       : NotValidAdd -> DdlChange ev
  ||| A table constraint dropped in place. `after` is what the table depends on once this statement has run, as the
  ||| plan accounts it: dropping a CHECK constraint releases any domain or composite its expression referenced, so a
  ||| type held by dropped columns or dropped CHECK constraints is accounted free only once the last of them drops.
  DropConstraint           : (table : QualIdent) -> (name : SqlIdent) -> (after : List ObjKey) -> DdlChange ev
  ||| A UNIQUE constraint attached in-place over an existing unique B-tree index built CONCURRENTLY outside a
  ||| transaction (`ALTER TABLE ... ADD CONSTRAINT ... UNIQUE USING INDEX ...`, ACCESS EXCLUSIVE, catalog-only).
  AddUniqueUsingIndex      : (table : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  ||| An index built in the transaction (SHARE on its table while it builds): safe only on a table the same
  ||| transaction created, which no other session sees; the gate refuses it on any other.
  CreateIndexPlain         : IndexObj -> DdlChange ev
  ||| An index built online outside a transaction block (`CREATE [UNIQUE] INDEX CONCURRENTLY`, SHARE UPDATE EXCLUSIVE
  ||| on its table): safe on an already-existing table, emitted in its own `-- grizzle: no-transaction` SQL file.
  CreateIndexOnline        : IndexObj -> DdlChange ev
  ||| A foreign key added and validated at once (both tables scanned): safe only where both tables are the
  ||| transaction's own; the gate refuses it on any other.
  AddForeignKeyValid       : ForeignKeyObj -> DdlChange ev
  ||| A supplied column added with a constant default (the missing value, no rewrite); its default then dropped. A
  ||| computed or staging-table column is only ever created with its table.
  AddColumn                : (table : QualIdent) -> (name : SqlIdent) -> (type : SqlType) -> (notNull : SqlIdent)
                          -> (fill : SqlLit) -> (granted : ColumnGrants table name) -> DdlChange ev
  DropDefault              : (table : QualIdent) -> (column : SqlIdent) -> DdlChange ev
  ||| A column dropped, its grants revoked before it (its attribute's privileges go with it). `after` is what the
  ||| table depends on once this statement has run, as the plan accounts it: PostgreSQL drops the column's dependency
  ||| on its type with the column (catalog/heap.c RemoveAttributeById), so a domain or composite only dropped columns
  ||| held is free to drop afterwards. Where explicit table CHECK constraints are also dropped on the table after its
  ||| dropped columns, `DropColumn` keeps the table's prior dependencies and the last `DropConstraint` transitions them
  ||| to the table the plan leaves (Ddl.Graph objDeps, covering surviving columns and surviving constraints); otherwise
  ||| the table's last dropped column performs that transition.
  DropColumn               : (table : QualIdent) -> (column : SqlIdent) -> (revoked : ColumnGrants table column)
                          -> (after : List ObjKey) -> DdlChange ev
  RenameTable              : (table : QualIdent) -> (to : SqlIdent) -> DdlChange ev
  ||| A column renamed: the grants on its old name revoked before, the ones on its new name granted after, so the
  ||| installed keys (by name) and the attribute's privileges agree.
  RenameColumn             : (table : QualIdent) -> (from, to : SqlIdent) -> (revoked : ColumnGrants table from)
                          -> (granted : ColumnGrants table to) -> DdlChange ev
  ||| A table constraint renamed in place (`ALTER TABLE <t> RENAME CONSTRAINT <from> TO <to>`), catalog-only
  ||| (`AccessExclusiveLock`, zero scan, preserving `convalidated` and any backing index).
  RenameConstraint         : (table : QualIdent) -> (from, to : SqlIdent) -> DdlChange ev
  ||| An index renamed in place (`ALTER INDEX <idx> RENAME TO <to>`), catalog-only (`ShareUpdateExclusiveLock` on
  ||| the index alone, zero table lock, zero rebuild).
  RenameIndex              : (index : QualIdent) -> (to : SqlIdent) -> DdlChange ev
  MoveToSchema                : (table : QualIdent) -> (schema : SqlIdent) -> DdlChange ev
  ||| Zero-copy catalog-only domain move (`ALTER DOMAIN <d> SET SCHEMA <s>`).
  MoveDomainToSchema          : (domain : QualIdent) -> (schema : SqlIdent) -> DdlChange ev
  ||| Zero-copy catalog-only composite type move (`ALTER TYPE <t> SET SCHEMA <s>`).
  MoveTypeToSchema            : (type : QualIdent) -> (schema : SqlIdent) -> DdlChange ev
  ||| Online table heap fillfactor update (`ALTER TABLE <t> SET (fillfactor = <n>)` or `RESET (fillfactor)`):
  ||| ShareUpdateExclusiveLock, catalog-only (updates `pg_class.reloptions` without rewriting the heap).
  SetPageFill                 : (table : QualIdent) -> (pages : PageFill) -> DdlChange ev
  ReplaceView              : ViewObj -> DdlChange ev
  ||| Transfers an installer-owned reader view to its barrier owner and replaces it in place (v5 -> v6 upgrade).
  TransferReplaceView      : ViewObj -> DdlChange ev
  ||| Toggles `security_barrier` on an existing view in place (`ALTER VIEW <name> RESET (security_barrier)` or
  ||| `SET (security_barrier = true)`), catalog-only under `AccessExclusiveLock` on the view alone without
  ||| re-analyzing its query or locking base tables.
  AlterViewBarrier         : (view : ViewObj) -> DdlChange ev
  ReplaceFunction          : FunctionObj -> DdlChange ev
  ||| Re-applies an existing grant under its current owner's spelling (e.g. after transferring view ownership).
  ReplaceGrant             : {k : RoleKind} -> GrantObj k -> DdlChange ev
  ||| A caller a replaced function no longer has (CREATE OR REPLACE keeps every grant it had).
  RevokeExecute            : FunctionObj -> (role : SqlIdent) -> DdlChange ev
  AlterPolicy              : RlsPolicyObj -> DdlChange ev
  AlterDomainAddNotValid     : (domain : QualIdent) -> NamedCheck -> DdlChange ev
  ||| Adds a strictly-widening CHECK (`oldCodes ⊆ newCodes`) NOT VALID on a domain embedded inside a composite type
  ||| held by a live table, where PostgreSQL 19 (`typecmds.c get_rels_with_domain`) refuses `VALIDATE CONSTRAINT` with
  ||| `0A000`. PostgreSQL enforces the CHECK on all new writes and casts immediately, and every existing row already
  ||| satisfied the stricter subset CHECK.
  AlterDomainAddWidenedInComposite : (domain : QualIdent) -> NamedCheck -> DdlChange ev
  AlterDomainValidate        : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  ||| Validates a strictly-widening enumeration domain constraint (`oldCodes ⊆ newCodes`) without an empty-table guard:
  ||| every existing row already satisfied the prior subset CHECK, so validation cannot fail on live data.
  AlterDomainValidateWidened : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  ||| Validates a domain constraint after proving at runtime under ACCESS EXCLUSIVE that every table holding a column of
  ||| the domain has zero rows (so PostgreSQL's `validateDomainCheckConstraint` scans zero heap pages).
  AlterDomainValidateEmpty   : (domain : QualIdent) -> (name : SqlIdent) -> (holders : List QualIdent) -> DdlChange ev
  ||| A domain's CHECK added validated at once: an enumeration's CHECK replaced by one admitting fewer codes
  ||| (`newCodes ⊂ oldCodes`), under `--contract`, after the old CHECK's drop in the same transaction. PostgreSQL takes
  ||| SHARE on every table holding a column of the domain (`holders`) and reads every row of each before the statement
  ||| returns (commands/typecmds.c validateDomainCheckConstraint); a row outside the CHECK fails it with SQLSTATE 23514
  ||| and rolls the transaction back, the old CHECK with it. The gate keeps it in the plan's first transaction, so a
  ||| refusal leaves the installation as it was.
  AlterDomainAddValidated    : (domain : QualIdent) -> NamedCheck -> (holders : List QualIdent) -> DdlChange ev
  AlterDomainDropCheck     : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  ||| A guarded empty-table in-place structural reshape (`--reshape <schema>.<table>`): atomically locks the table
  ||| ACCESS EXCLUSIVE, refuses `GZ010` if any row exists, and executes its `ALTER TABLE` actions in place preserving
  ||| the table's OID and updating its catalog dependencies to `next`.
  ReshapeEmptyTable        : (actions : List ReshapeAction) -> (next : TableObj) -> DdlChange ev
  ||| Clears stale derived rows from a `FilledBy` table whose definition changed and which holds a changed domain,
  ||| refusing `GZ010` before deleting if any base source in `emptySources` holds a row.
  ClearStoredTable         : (table : QualIdent) -> (emptySources : List QualIdent) -> DdlChange ev
  ||| Idempotently refills a `FilledBy` derived table whose fill query changed (`INSERT INTO ... SELECT ... ON CONFLICT
  ||| DO NOTHING`), preserving the table's OID, policies and grants and updating its catalog dependencies to `next`.
  RefillStored             : (next : TableObj) -> (reads : List QualIdent) -> (select : SelectStmt 0) -> DdlChange ev
  ||| A login whose CONNECTION LIMIT alone changed, altered in place (ALTER ROLE ... CONNECTION LIMIT): never dropped
  ||| and recreated, so its sessions, grants and memberships stand. The role object is the next one, its limit the new.
  AlterLoginLimit          : (role : RoleObj) -> (0 login : LoginKind role.kind) -> DdlChange ev
  ||| The extensions an installation's objects use, in the database's one extensions schema (Name.ExtensionsSchema),
  ||| first in every migration that changes anything: creates the schema if absent, grants USAGE (never CREATE) on it to
  ||| PUBLIC so non-superuser read/write/login roles resolve extension types and operators under `search_path = pg_catalog`,
  ||| then installs btree_gist always (a WITHOUT OVERLAPS key's GiST operator classes) and each extension a type of its
  ||| objects lives in (Ddl.Graph objExtensions, Sql.Ast typeHome). An extension exists once per database, so the first
  ||| installation's migration needing it creates it and every later one's finds it standing (IF NOT EXISTS); no
  ||| uninstall drops it.
  InstallExtensions        : (typed : List Extension) -> DdlChange ev
  ||| A data step (Migrate.Auth.DataStep): a call of a write function as the read role that calls it, under the
  ||| principal's claims, on one text of each of its parameters, read by that parameter's type, so the arguments are
  ||| the function's in number by construction. The installer takes the read role for SET alone and gives it back, as it
  ||| does to create a view as its owner. `writes` and `reads` are the tables its program writes or locks and the tables
  ||| it reads (Analysis.Catalogue), the statement's lock subjects: the call takes its program's own row locks, never a
  ||| table lock that stops a read.
  CallProgram              : (fn : WriteFunctionObj ev) -> (claims : PgText) -> (args : Vect (writeSpec fn).arity PgText)
                          -> (writes : List QualIdent) -> (reads : List QualIdent) -> DdlChange ev
  ||| A law no FOREIGN KEY checks, held over the rows its child and parent tables hold when the folder runs (Ddl.Law,
  ||| Lower.LawCheck): the folder refuses, naming the law, where a row breaks it.
  CheckLaw                 : LawCheck -> DdlChange ev

-- `ALTER TABLE <t> <rest>`
alterTable : QualIdent -> Sql -> Sql
alterTable t rest = kws [KAlter, KTable] <~> qual t <~> rest

-- A new statement's text: the stored statements a change carries (a grant's, a revoke's) are already text.
one : Sql -> NonEmpty String
one s = neSingleton (render s)

-- Statements, then one more: never empty.
appendLast : List String -> Sql -> NonEmpty String
appendLast [] x = one x
appendLast (a :: as) x = MkNonEmpty a (as ++ [render x])

appendRest : NonEmpty a -> List a -> NonEmpty a
appendRest (MkNonEmpty a as) xs = MkNonEmpty a (as ++ xs)

notValid : Sql -> Sql
notValid s = s <~> kws [KNot, KValid]

quoteCatalog : CatalogName -> String
quoteCatalog n = pack ('"' :: concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack (catalogText n)) ++ ['"'])

dropIndexOnlineSql : (s : StoredObject) -> (0 isIndex : s.kind = KIndex) -> String
dropIndexOnlineSql s isIndex =
  let q = indexQual s.key (keyClass s isIndex) in
  "DROP INDEX CONCURRENTLY IF EXISTS " ++ quoteCatalog q.schema ++ "." ++ quoteCatalog q.name

-- One table's empty-table check inside a PL/pgSQL DO block, optionally locking it ACCESS EXCLUSIVE first.
emptyCheckStmt : (lockExclusive : Bool) -> QualIdent -> Sql
emptyCheckStmt lockExclusive t =
  let check =
        kws [KIf, KExists]
          <~> parens (kw KSelect <~> nat 1 <~> kw KFrom <~> qual t <~> kw KLimit <~> nat 1)
          <~> kws [KThen, KRaise, KException, KUsing]
          <~> commaSep [ assign (kw KErrcode) (plain PlainReshapeNonEmptyCode)
                       , assign (kw KMessage) (esc (EscEmptyTableMsg t)) ]
          <+> semi <~> kws [KEnd, KIf] <+> semi in
  if lockExclusive
    then kws [KLock, KTable] <~> qual t <~> kws [KIn, KAccess, KExclusive, KMode] <+> semi <~> check
    else check

emptyGuardBlock : (lockExclusive : Bool) -> List QualIdent -> Sql
emptyGuardBlock lockExclusive ts =
  let body = foldr (\t, acc => emptyCheckStmt lockExclusive t <~> acc) neutral ts in
  kws [KDo, KLanguage, KPlpgsql] <~> esc (EscSql (kw KBegin <~> body <~> kw KEnd <+> semi))

reshapeActionSql : QualIdent -> ReshapeAction -> Sql
reshapeActionSql t (ReshapeDropConstraint n) = alterTable t (kws [KDrop, KConstraint] <~> ident n)
reshapeActionSql t (ReshapeAddColumn c)      = alterTable t (kws [KAdd, KColumn] <~> columnDef c)
reshapeActionSql t (ReshapeAlterType c ty)   =
  alterTable t (kws [KAlter, KColumn] <~> ident c <~> kw KType <~> sqlType ty <~> kw KUsing <~> castTo (kw KNull) ty)
reshapeActionSql t (ReshapeSetExpression c e) =
  alterTable t (kws [KAlter, KColumn] <~> ident c <~> kws [KSet, KExpression, KAs] <~> parens (exprOf e))
reshapeActionSql t (ReshapeDropExpression c) =
  alterTable t (kws [KAlter, KColumn] <~> ident c <~> kws [KDrop, KExpression])
reshapeActionSql t (ReshapeDropColumn c)     = alterTable t (kws [KDrop, KColumn] <~> ident c)
reshapeActionSql t (ReshapeAddPrimaryKey pk) = alterTable t (kw KAdd <~> primaryKey pk)
reshapeActionSql t (ReshapeAddConstraint c)  = alterTable t (kw KAdd <~> tableConstraint c)

||| A change's statements, in order, without terminators.
export
printChange : DdlChange ev -> NonEmpty String
printChange (Create o _)                = neMap render (ddlSql o)
printChange (DropStored s)              = neSingleton s.drop
printChange (DropIndexOnline s isIndex) = neSingleton (dropIndexOnlineSql s isIndex)
printChange (AddNotValid (CheckAdd t c _)) = one (alterTable t (notValid (kw KAdd <~> tableConstraint c)))
printChange (AddNotValid (ForeignKeyAdd fk)) = one (notValid (foreignKey fk))
printChange (AddNotValid (NotNullAdd t n c)) =
  one (alterTable t (notValid (kws [KAdd, KConstraint] <~> ident n <~> kws [KNot, KNull] <~> ident c)))
printChange (ValidateConstraint a)      = one (alterTable (addedTable a) (kws [KValidate, KConstraint] <~> ident (addedName a)))
printChange (AlterLoginLimit (MkRoleObj n LoginRole c) IsLoginRole) =
  one (kws [KAlter, KRole] <~> ident n <~> connectionLimit c)
printChange (AlterLoginLimit (MkRoleObj n PsqlLoginRole s) IsPsqlLogin) =
  MkNonEmpty (render (kws [KAlter, KRole] <~> ident n <~> connectionLimit s.connections))
    [render (kws [KAlter, KRole] <~> ident n <~> psqlStatementTimeout s.statementTimeoutMillis)]
printChange (DropConstraint t n _)      = one (alterTable t (kws [KDrop, KConstraint] <~> ident n))
printChange (AddUniqueUsingIndex t n)   =
  one (alterTable t (kws [KAdd, KConstraint] <~> ident n <~> kws [KUnique, KUsing, KIndex] <~> ident n))
printChange (CreateIndexPlain i)        = one (indexSql i)
printChange (CreateIndexOnline i)       = one (indexSqlConcurrently i)
printChange (AddForeignKeyValid fk)     = one (foreignKey fk)
printChange (AddColumn t n ty nn d g)   =
  MkNonEmpty (render (alterTable t (kws [KAdd, KColumn] <~> columnDef (StoredColumn n ty nn Supplied) <~> kw KDefault
    <~> exprOf {p = 0} (ELit d)))) (grantsOf g)
printChange (DropDefault t c)           = one (alterTable t (kws [KAlter, KColumn] <~> ident c <~> kws [KDrop, KDefault]))
printChange (DropColumn t c g _)        = appendLast (revokesOf g) (alterTable t (kws [KDrop, KColumn] <~> ident c))
printChange (RenameTable t to)          = one (alterTable t (kws [KRename, KTo] <~> ident to))
printChange (RenameColumn t from to r g) =
  appendRest (appendLast (revokesOf r) (alterTable t (kws [KRename, KColumn] <~> ident from <~> kw KTo <~> ident to))) (grantsOf g)
printChange (RenameConstraint t from to) = one (alterTableRenameConstraintSql t from to)
printChange (RenameIndex idx to)         = one (alterIndexRenameSql idx to)
printChange (MoveToSchema t s)          = one (alterTable t (kws [KSet, KSchema] <~> ident s))
printChange (MoveDomainToSchema d s)    = one (kws [KAlter, KDomain] <~> qual d <~> kws [KSet, KSchema] <~> ident s)
printChange (MoveTypeToSchema t s)      = one (kws [KAlter, KType] <~> qual t <~> kws [KSet, KSchema] <~> ident s)
printChange (SetPageFill t FullPages)   = one (alterTable t (kw KReset <~> parens (kw KFillfactor)))
printChange (SetPageFill t (FillTo n _ _)) = one (alterTable t (kw KSet <~> parens (assign (kw KFillfactor) (nat n))))
printChange (ReplaceView v)             = neMap render (viewSql CreateOrReplace v)
printChange (TransferReplaceView v)     = neMap render (transferViewSql v)
printChange (AlterViewBarrier v)        = neMap render (alterViewBarrierSql v)
printChange (ReplaceFunction f)         = neMap render (functionSql CreateOrReplace f)
printChange (ReplaceGrant {k} g)        = neMap render (ddlSql {ev} (DbGrant k g))
printChange (RevokeExecute f r)         =
  let revoke = kws [KRevoke, KExecute, KOn, KFunction] <~> signature (fnName f) (fnParams f) <~> kw KFrom <~> ident r in
  case fnSecurity f of
    Invoker => one revoke
    DefinerOwnedBy o _ => neMap render (actingFor o [revoke])
printChange (AlterPolicy (MkRlsPolicyObj n t _ _ _ r cl)) =
  one (kws [KAlter, KPolicy] <~> ident n <~> kw KOn <~> qual t <~> kw KTo <~> ident (roleIdent r) <~> clauses cl)
printChange (AlterDomainAddNotValid d c)     = one (notValid (kws [KAlter, KDomain] <~> qual d <~> kw KAdd <~> domainCheck c))
printChange (AlterDomainAddWidenedInComposite d c) = one (notValid (kws [KAlter, KDomain] <~> qual d <~> kw KAdd <~> domainCheck c))
printChange (AlterDomainValidate d n)        = one (kws [KAlter, KDomain] <~> qual d <~> kws [KValidate, KConstraint] <~> ident n)
printChange (AlterDomainValidateWidened d n) = one (kws [KAlter, KDomain] <~> qual d <~> kws [KValidate, KConstraint] <~> ident n)
printChange (AlterDomainValidateEmpty d n hs) =
  let validate = kws [KAlter, KDomain] <~> qual d <~> kws [KValidate, KConstraint] <~> ident n in
  case hs of
    [] => one validate
    _  => MkNonEmpty (render (emptyGuardBlock True hs)) [render validate]
printChange (AlterDomainAddValidated d c _)  = one (kws [KAlter, KDomain] <~> qual d <~> kw KAdd <~> domainCheck c)
printChange (AlterDomainDropCheck d n)  = one (kws [KAlter, KDomain] <~> qual d <~> kws [KDrop, KConstraint] <~> ident n)
printChange (ReshapeEmptyTable actions next) =
  MkNonEmpty (render (emptyGuardBlock True [next.name])) (map (render . reshapeActionSql next.name) actions)
printChange (ClearStoredTable t srcs) =
  let del = kws [KDelete, KFrom] <~> qual t in
  case srcs of
    [] => one del
    _  => MkNonEmpty (render (emptyGuardBlock False srcs)) [render del]
printChange (RefillStored t _ sel) =
  one (fillInsert t.name t.columns sel <~> kws [KOn, KConflict, KDo, KNothing])
printChange (CallProgram w claims args _ _) =
  let r = writeCaller w in
  MkNonEmpty (render (kw KGrant <~> ident r <~> kws [KTo, KCurrentUser] <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]]))
    [ render (kws [KSet, KLocal, KRole] <~> ident r)
    , render (kw KSelect <~> exprOf {p = 0} (ESetConfig ClaimsRead AssignClaimsRead (ELit (LitText claims))))
    , render (kw KSelect <~> qual (writeSpec w).name <+> parens (commaSep (toList (zipWith (\p, t => exprOf {p = 0} (ELit (LitTyped p.type t))) (writeSpec w).params args))))
    , render (kw KSelect <~> exprOf {p = 0} (ESetConfig ClaimsRead AssignClaimsRead (ELit (LitText (MkPgText "" Refl)))))
    , render (kws [KReset, KRole])
    , render (kw KRevoke <~> ident r <~> kws [KFrom, KCurrentUser]) ]
printChange (CheckLaw l)               =
  let check = refuseWhen l.exists SqlCheckViolation l.name
      owners : List SqlIdent
      owners = Data.List.nub (concatMap (\t => case barrierViewOwner t of { Found o => [o]; Missing => [] }) (lawPhysicalTables l)) in
  case owners of
    [] => one check
    (o :: _) => neMap render (actingFor o [check])
printChange (InstallExtensions es)      =
  let schema = ident (spell (Fixed ExtensionsSchema)) in
  MkNonEmpty (render (kws [KCreate, KSchema, KIf, KNot, KExists] <~> schema))
    (render (kws [KGrant, KUsage, KOn, KSchema] <~> schema <~> kws [KTo, KPublic])
     :: map (\e => render (kws [KCreate, KExtension, KIf, KNot, KExists] <~> extensionName e <~> kw KSchema <~> schema))
            (nub (BtreeGist :: es)))
