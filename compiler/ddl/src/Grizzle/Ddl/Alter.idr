module Grizzle.Ddl.Alter

-- The changes a migration makes to an installed catalogue. Their statements are printed only by Migrate.Print, from a
-- whole plan Migrate.Gate passed, with the fresh install's printer (Ddl.Print), so a migrated catalogue and a fresh
-- install print alike. Each form is the online one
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
  ||| A supplied column added with a constant default (the missing value, no rewrite); its default then dropped. A
  ||| computed or staging-table column is only ever created with its table.
  AddColumn                : (table : QualIdent) -> (name : SqlIdent) -> (type : SqlType) -> (notNull : SqlIdent)
                          -> (fill : SqlLit) -> DdlChange lockEv
  DropDefault              : (table : QualIdent) -> (column : SqlIdent) -> DdlChange lockEv
  DropColumn               : (table : QualIdent) -> (column : SqlIdent) -> DdlChange lockEv
  RenameTable              : (table : QualIdent) -> (to : SqlIdent) -> DdlChange lockEv
  RenameColumn             : (table : QualIdent) -> (from, to : SqlIdent) -> DdlChange lockEv
  MoveToSchema                : (table : QualIdent) -> (schema : SqlIdent) -> DdlChange lockEv
  ReplaceView              : ViewObj -> DdlChange lockEv
  ReplaceFunction          : FunctionObj -> DdlChange lockEv
  ||| A caller a replaced function no longer has (CREATE OR REPLACE keeps every grant it had).
  RevokeExecute            : FunctionObj -> (role : SqlIdent) -> DdlChange lockEv
  AlterPolicy              : RlsPolicyObj -> DdlChange lockEv
  ||| A publication's table list set; `departing` the tables it no longer holds (SET TABLE locks them too).
  PublicationTables        : PublicationObj -> (departing : List QualIdent) -> DdlChange lockEv
  AlterDomainAddNotValid   : (domain : QualIdent) -> NamedCheck -> DdlChange lockEv
  AlterDomainValidate      : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv
  AlterDomainDropCheck     : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv
