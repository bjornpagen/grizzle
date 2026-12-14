module Grizzle.Ddl.Alter

-- The changes a migration makes to an installed catalogue, and their statements, printed by the same printer as a
-- fresh install (Ddl.Print), so a migrated catalogue and a fresh install print alike. Each form is the online one
-- PostgreSQL 19 offers: CHECKs and foreign keys added NOT VALID then validated (SHARE UPDATE EXCLUSIVE; a domain's
-- VALIDATE takes SHARE on tables holding the domain, which no table column does: columns hold base types), keys
-- over an index built CONCURRENTLY, supplied columns added with a constant default (a catalog change) and the
-- default dropped, a dropped object dropped by the statement stored with it (never CASCADE). No change rewrites a
-- table: a column's type changes by expand and contract. RENAME and SET SCHEMA take ACCESS EXCLUSIVE briefly, no scan.

import Data.String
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

%default total

public export
data KeyKind = PrimaryKeyKind | UniqueKeyKind

-- What a migration may create with its plain CREATE: everything but an index (created CONCURRENTLY) and a foreign key (added NOT
-- VALID, then validated), whose plain CREATEs block writes while they scan.
public export
createsOnline : DbObject lockEv -> Bool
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
      MkObjKey KeyGrant ps => case readGrantKey ps of
        Found (ColumnKey _ _ s r col) => s == identText t.schema && r == identText t.name && col == identText c
        _ => False
      _ => False

revokesOf : ColumnGrants t c -> List String
revokesOf g = map (.drop) g.grants

grantsOf : ColumnGrants t c -> List String
grantsOf g = concatMap (\o => neToList o.statements) g.grants

public export
data DdlChange : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  ||| A new object, as a fresh install creates it.
  Create                   : (o : DbObject lockEv) -> (0 online : createsOnline o = True) -> DdlChange lockEv
  ||| An installed object no longer planned, by its stored DROP.
  DropStored               : StoredObject -> DdlChange lockEv
  ||| A CHECK, foreign key or NOT NULL added NOT VALID (no scan), then validated in a later transaction.
  AddNotValid              : NotValidAdd -> DdlChange lockEv
  ValidateConstraint       : NotValidAdd -> DdlChange lockEv
  DropConstraint           : (table : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv
  ||| A key's unique index built CONCURRENTLY, then the key added over it (USING INDEX takes it over by name).
  CreateKeyIndex           : (table : QualIdent) -> (index : SqlIdent) -> (cols : NonEmpty SqlIdent)
                          -> (0 fits : (neLength cols <= 32) = True) -> DdlChange lockEv
  AddKeyUsingIndex         : (table : QualIdent) -> (name : SqlIdent) -> KeyKind -> (index : SqlIdent) -> DdlChange lockEv
  CreateIndexConcurrently  : IndexObj -> DdlChange lockEv
  ||| An index built in the transaction (SHARE on its table while it builds): safe only on a table the same
  ||| transaction created, which no other session sees; the gate refuses it on any other.
  CreateIndexPlain         : IndexObj -> DdlChange lockEv
  ||| A foreign key added and validated at once (both tables scanned): safe only where both tables are the
  ||| transaction's own; the gate refuses it on any other.
  AddForeignKeyValid       : ForeignKeyObj -> DdlChange lockEv
  ||| A supplied column added with a constant default (the missing value, no rewrite); its default then dropped. A
  ||| computed or staging-table column is only ever created with its table.
  AddColumn                : (table : QualIdent) -> (name : SqlIdent) -> (type : SqlType) -> (notNull : SqlIdent)
                          -> (fill : SqlLit) -> (granted : ColumnGrants table name) -> DdlChange lockEv
  DropDefault              : (table : QualIdent) -> (column : SqlIdent) -> DdlChange lockEv
  ||| A column dropped, its grants revoked before it (its attribute's privileges go with it).
  DropColumn               : (table : QualIdent) -> (column : SqlIdent) -> (revoked : ColumnGrants table column) -> DdlChange lockEv
  RenameTable              : (table : QualIdent) -> (to : SqlIdent) -> DdlChange lockEv
  ||| A column renamed: the grants on its old name revoked before, the ones on its new name granted after, so the
  ||| installed keys (by name) and the attribute's privileges agree.
  RenameColumn             : (table : QualIdent) -> (from, to : SqlIdent) -> (revoked : ColumnGrants table from)
                          -> (granted : ColumnGrants table to) -> DdlChange lockEv
  MoveToSchema                : (table : QualIdent) -> (schema : SqlIdent) -> DdlChange lockEv
  ReplaceView              : ViewObj -> DdlChange lockEv
  ReplaceFunction          : FunctionObj -> DdlChange lockEv
  ||| A caller a replaced function no longer has (CREATE OR REPLACE keeps every grant it had).
  RevokeExecute            : FunctionObj -> (role : SqlIdent) -> DdlChange lockEv
  AlterPolicy              : RlsPolicyObj -> DdlChange lockEv
  AlterDomainAddNotValid   : (domain : QualIdent) -> NamedCheck -> DdlChange lockEv
  AlterDomainValidate      : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv
  AlterDomainDropCheck     : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv

alterTable : QualIdent -> String -> String
alterTable t rest = "ALTER TABLE " ++ printQual t ++ " " ++ rest


-- Statements, then one more: never empty.
appendLast : List String -> String -> NonEmpty String
appendLast [] x = neSingleton x
appendLast (a :: as) x = MkNonEmpty a (as ++ [x])

appendRest : NonEmpty String -> List String -> NonEmpty String
appendRest (MkNonEmpty a as) xs = MkNonEmpty a (as ++ xs)

||| A change's statements, in order, without terminators.
export
printChange : DdlChange lockEv -> NonEmpty String
printChange (Create o _)                = printDdl o
printChange (DropStored s)              = neSingleton s.drop
printChange (AddNotValid (CheckAdd t c _)) = neSingleton (alterTable t ("ADD " ++ printTableConstraint c ++ " NOT VALID"))
printChange (AddNotValid (ForeignKeyAdd fk)) = neSingleton (printForeignKey fk ++ " NOT VALID")
printChange (AddNotValid (NotNullAdd t n c)) =
  neSingleton (alterTable t ("ADD CONSTRAINT " ++ printIdent n ++ " NOT NULL " ++ printIdent c ++ " NOT VALID"))
printChange (ValidateConstraint a)      =
  neSingleton (alterTable (addedTable a) ("VALIDATE CONSTRAINT " ++ printIdent (addedName a)))
printChange (DropConstraint t n)        = neSingleton (alterTable t ("DROP CONSTRAINT " ++ printIdent n))
printChange (CreateKeyIndex t ix cs _)  =
  neSingleton ("CREATE UNIQUE INDEX CONCURRENTLY " ++ printIdent ix ++ " ON " ++ printQual t ++ " ("
    ++ joinBy ", " (map printIdent (neToList cs)) ++ ")")
printChange (AddKeyUsingIndex t n k ix) =
  neSingleton (alterTable t ("ADD CONSTRAINT " ++ printIdent n
    ++ (case k of { PrimaryKeyKind => " PRIMARY KEY USING INDEX "; UniqueKeyKind => " UNIQUE USING INDEX " }) ++ printIdent ix))
printChange (CreateIndexConcurrently i) = neSingleton (printIndexWith BuildConcurrently i)
printChange (CreateIndexPlain i)        = neSingleton (printIndexWith BuildInTransaction i)
printChange (AddForeignKeyValid fk)     = neSingleton (printForeignKey fk)
printChange (AddColumn t n ty nn d g)   =
  MkNonEmpty (alterTable t ("ADD COLUMN " ++ printColumnDef (StoredColumn n ty nn Supplied) ++ " DEFAULT " ++ printExpr (ELit d)))
    (grantsOf g)
printChange (DropDefault t c)           = neSingleton (alterTable t ("ALTER COLUMN " ++ printIdent c ++ " DROP DEFAULT"))
printChange (DropColumn t c g)          = appendLast (revokesOf g) (alterTable t ("DROP COLUMN " ++ printIdent c))
printChange (RenameTable t to)          = neSingleton (alterTable t ("RENAME TO " ++ printIdent to))
printChange (RenameColumn t from to r g) =
  appendRest (appendLast (revokesOf r) (alterTable t ("RENAME COLUMN " ++ printIdent from ++ " TO " ++ printIdent to))) (grantsOf g)
printChange (MoveToSchema t s)             = neSingleton (alterTable t ("SET SCHEMA " ++ printIdent s))
printChange (ReplaceView v)             = neSingleton (printViewWith CreateOrReplace v)
printChange (ReplaceFunction f)         = printFunctionWith CreateOrReplace f
printChange (RevokeExecute f r)         =
  neSingleton ("REVOKE EXECUTE ON FUNCTION " ++ signatureOf (fnName f) (fnParams f) ++ " FROM " ++ printIdent r)
printChange (AlterPolicy (MkRlsPolicyObj n t _ _ _ r cl)) =
  neSingleton ("ALTER POLICY " ++ printIdent n ++ " ON " ++ printQual t ++ " TO " ++ printIdent (roleIdent r) ++ " " ++ clauseWords cl)
printChange (AlterDomainAddNotValid d c) = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " ADD " ++ printDomainCheck c ++ " NOT VALID")
printChange (AlterDomainValidate d n)   = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " VALIDATE CONSTRAINT " ++ printIdent n)
printChange (AlterDomainDropCheck d n)  = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " DROP CONSTRAINT " ++ printIdent n)
