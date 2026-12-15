module Grizzle.Ddl.Alter

-- The changes a migration makes to an installed catalogue, and their statements, printed by the same printer as a
-- fresh install (Ddl.Print), so a migrated catalogue and a fresh install print alike. Each form is the online one
-- PostgreSQL 19 offers: CHECKs and foreign keys added NOT VALID then validated (SHARE UPDATE EXCLUSIVE; a domain's
-- VALIDATE takes SHARE on tables holding the domain, which no table column does: columns hold base types), keys
-- over an index built CONCURRENTLY, supplied columns added with a constant default (a catalog change) and the
-- default dropped, a dropped object dropped by the statement stored with it (never CASCADE). No change rewrites a
-- table: a column's type changes by expand and contract. RENAME and SET SCHEMA take ACCESS EXCLUSIVE briefly, no scan.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.String
=======
import Data.List
import Data.Vect
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List
import Data.Vect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List
import Data.Vect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List
import Data.Vect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Ddl.Key
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Ddl.Key
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Ddl.Key
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Ddl.Key
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

public export
data KeyKind = PrimaryKeyKind | UniqueKeyKind

-- What a migration may create with its plain CREATE: everything but an index (created CONCURRENTLY) and a foreign key (added NOT
-- VALID, then validated), whose plain CREATEs block writes while they scan.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
createsOnline : DbObject lockEv -> Bool
=======
createsOnline : DbObject ev -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
createsOnline : DbObject ev -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
createsOnline : DbObject ev -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
createsOnline : DbObject ev -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  AlterDomainAddNotValid   : (domain : QualIdent) -> NamedCheck -> DdlChange lockEv
  AlterDomainValidate      : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv
  AlterDomainDropCheck     : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange lockEv

alterTable : QualIdent -> String -> String
alterTable t rest = "ALTER TABLE " ++ printQual t ++ " " ++ rest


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
printChange (CreateIndexConcurrently i) = neSingleton (printIndexWith True i)
printChange (AddColumn t n ty nn d)     =
  neSingleton (alterTable t ("ADD COLUMN " ++ printColumnDef (StoredColumn n ty nn Supplied) ++ " DEFAULT " ++ printExpr (ELit d)))
printChange (DropDefault t c)           = neSingleton (alterTable t ("ALTER COLUMN " ++ printIdent c ++ " DROP DEFAULT"))
printChange (DropColumn t c)            = neSingleton (alterTable t ("DROP COLUMN " ++ printIdent c))
printChange (RenameTable t to)          = neSingleton (alterTable t ("RENAME TO " ++ printIdent to))
printChange (RenameColumn t from to)    = neSingleton (alterTable t ("RENAME COLUMN " ++ printIdent from ++ " TO " ++ printIdent to))
printChange (MoveToSchema t s)             = neSingleton (alterTable t ("SET SCHEMA " ++ printIdent s))
printChange (ReplaceView v)             = neSingleton (printViewWith True v)
printChange (ReplaceFunction f)         = printFunctionWith True f
printChange (RevokeExecute f r)         =
  neSingleton ("REVOKE EXECUTE ON FUNCTION " ++ signatureOf (fnName f) (fnParams f) ++ " FROM " ++ printIdent r)
printChange (AlterPolicy (MkRlsPolicyObj n t _ _ _ r cl)) =
  neSingleton ("ALTER POLICY " ++ printIdent n ++ " ON " ++ printQual t ++ " TO " ++ printIdent (roleIdent r) ++ " " ++ clauseWords cl)
printChange (AlterDomainAddNotValid d c) = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " ADD " ++ printDomainCheck c ++ " NOT VALID")
printChange (AlterDomainValidate d n)   = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " VALIDATE CONSTRAINT " ++ printIdent n)
printChange (AlterDomainDropCheck d n)  = neSingleton ("ALTER DOMAIN " ++ printQual d ++ " DROP CONSTRAINT " ++ printIdent n)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

revokesOf : ColumnGrants t c -> List String
revokesOf g = map (.drop) g.grants

grantsOf : ColumnGrants t c -> List String
grantsOf g = concatMap (\o => neToList o.statements) g.grants

public export
data DdlChange : (0 ev : Evidence) -> Type where
  ||| A new object, as a fresh install creates it.
  Create                   : (o : DbObject ev) -> (0 online : createsOnline o = True) -> DdlChange ev
  ||| An installed object no longer planned, by its stored DROP.
  DropStored               : StoredObject -> DdlChange ev
  ||| A CHECK, foreign key or NOT NULL added NOT VALID (no scan), then validated in a later transaction.
  AddNotValid              : NotValidAdd -> DdlChange ev
  ValidateConstraint       : NotValidAdd -> DdlChange ev
  DropConstraint           : (table : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  ||| An index built in the transaction (SHARE on its table while it builds): safe only on a table the same
  ||| transaction created, which no other session sees; the gate refuses it on any other.
  CreateIndexPlain         : IndexObj -> DdlChange ev
  ||| A foreign key added and validated at once (both tables scanned): safe only where both tables are the
  ||| transaction's own; the gate refuses it on any other.
  AddForeignKeyValid       : ForeignKeyObj -> DdlChange ev
  ||| A supplied column added with a constant default (the missing value, no rewrite); its default then dropped. A
  ||| computed or staging-table column is only ever created with its table.
  AddColumn                : (table : QualIdent) -> (name : SqlIdent) -> (type : SqlType) -> (notNull : SqlIdent)
                          -> (fill : SqlLit) -> (granted : ColumnGrants table name) -> DdlChange ev
  DropDefault              : (table : QualIdent) -> (column : SqlIdent) -> DdlChange ev
  ||| A column dropped, its grants revoked before it (its attribute's privileges go with it).
  DropColumn               : (table : QualIdent) -> (column : SqlIdent) -> (revoked : ColumnGrants table column) -> DdlChange ev
  RenameTable              : (table : QualIdent) -> (to : SqlIdent) -> DdlChange ev
  ||| A column renamed: the grants on its old name revoked before, the ones on its new name granted after, so the
  ||| installed keys (by name) and the attribute's privileges agree.
  RenameColumn             : (table : QualIdent) -> (from, to : SqlIdent) -> (revoked : ColumnGrants table from)
                          -> (granted : ColumnGrants table to) -> DdlChange ev
  MoveToSchema                : (table : QualIdent) -> (schema : SqlIdent) -> DdlChange ev
  ReplaceView              : ViewObj -> DdlChange ev
  ReplaceFunction          : FunctionObj -> DdlChange ev
  ||| A caller a replaced function no longer has (CREATE OR REPLACE keeps every grant it had).
  RevokeExecute            : FunctionObj -> (role : SqlIdent) -> DdlChange ev
  AlterPolicy              : RlsPolicyObj -> DdlChange ev
  AlterDomainAddNotValid   : (domain : QualIdent) -> NamedCheck -> DdlChange ev
  AlterDomainValidate      : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  AlterDomainDropCheck     : (domain : QualIdent) -> (name : SqlIdent) -> DdlChange ev
  ||| A login whose CONNECTION LIMIT alone changed, altered in place (ALTER ROLE ... CONNECTION LIMIT): never dropped
  ||| and recreated, so its sessions, grants and memberships stand. The role object is the next one, its limit the new.
  AlterLoginLimit          : (role : RoleObj) -> (0 login : LoginKind role.kind) -> DdlChange ev
  ||| The extensions an installation's objects use, in the database's one extensions schema (Name.ExtensionsSchema),
  ||| first in every migration that changes anything: btree_gist always (a WITHOUT OVERLAPS key's GiST operator
  ||| classes), then each extension a type of its objects lives in (Ddl.Graph objExtensions, Sql.Ast typeHome). An
  ||| extension exists once per database, so the first installation's migration needing it creates it and every later
  ||| one's finds it standing (IF NOT EXISTS); no uninstall drops it.
  InstallExtensions        : (typed : List Extension) -> DdlChange ev
  ||| A data step (Migrate.Auth.DataStep): a call of a write function as the read role that calls it, under the
  ||| principal's claims, on one text of each of its parameters, read by that parameter's type, so the arguments are
  ||| the function's in number by construction. The installer takes the read role for SET alone and gives it back, as it
  ||| does to create a view as its owner. `writes` and `reads` are the tables its program writes or locks and the tables
  ||| it reads (Analysis.Catalogue), the statement's lock subjects: the call takes its program's own row locks, never a
  ||| table lock that stops a read.
  CallProgram              : (fn : WriteFunctionObj ev) -> (claims : PgText) -> (args : Vect (writeSpec fn).arity PgText)
                          -> (writes : List QualIdent) -> (reads : List QualIdent) -> DdlChange ev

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

appendRest : NonEmpty String -> List String -> NonEmpty String
appendRest (MkNonEmpty a as) xs = MkNonEmpty a (as ++ xs)

notValid : Sql -> Sql
notValid s = s <~> kws [KNot, KValid]

||| A change's statements, in order, without terminators.
export
printChange : DdlChange ev -> NonEmpty String
printChange (Create o _)                = neMap render (ddlSql o)
printChange (DropStored s)              = neSingleton s.drop
printChange (AddNotValid (CheckAdd t c _)) = one (alterTable t (notValid (kw KAdd <~> tableConstraint c)))
printChange (AddNotValid (ForeignKeyAdd fk)) = one (notValid (foreignKey fk))
printChange (AddNotValid (NotNullAdd t n c)) =
  one (alterTable t (notValid (kws [KAdd, KConstraint] <~> ident n <~> kws [KNot, KNull] <~> ident c)))
printChange (ValidateConstraint a)      = one (alterTable (addedTable a) (kws [KValidate, KConstraint] <~> ident (addedName a)))
printChange (AlterLoginLimit r l)        = one (kws [KAlter, KRole] <~> ident r.name <~> connectionLimit (loginLimit r l))
printChange (DropConstraint t n)        = one (alterTable t (kws [KDrop, KConstraint] <~> ident n))
printChange (CreateIndexPlain i)        = one (indexSql i)
printChange (AddForeignKeyValid fk)     = one (foreignKey fk)
printChange (AddColumn t n ty nn d g)   =
  MkNonEmpty (render (alterTable t (kws [KAdd, KColumn] <~> columnDef (StoredColumn n ty nn Supplied) <~> kw KDefault
    <~> exprOf {p = 0} (ELit d)))) (grantsOf g)
printChange (DropDefault t c)           = one (alterTable t (kws [KAlter, KColumn] <~> ident c <~> kws [KDrop, KDefault]))
printChange (DropColumn t c g)          = appendLast (revokesOf g) (alterTable t (kws [KDrop, KColumn] <~> ident c))
printChange (RenameTable t to)          = one (alterTable t (kws [KRename, KTo] <~> ident to))
printChange (RenameColumn t from to r g) =
  appendRest (appendLast (revokesOf r) (alterTable t (kws [KRename, KColumn] <~> ident from <~> kw KTo <~> ident to))) (grantsOf g)
printChange (MoveToSchema t s)          = one (alterTable t (kws [KSet, KSchema] <~> ident s))
printChange (ReplaceView v)             = neMap render (viewSql CreateOrReplace v)
printChange (ReplaceFunction f)         = neMap render (functionSql CreateOrReplace f)
printChange (RevokeExecute f r)         =
  one (kws [KRevoke, KExecute, KOn, KFunction] <~> signature (fnName f) (fnParams f) <~> kw KFrom <~> ident r)
printChange (AlterPolicy (MkRlsPolicyObj n t _ _ _ r cl)) =
  one (kws [KAlter, KPolicy] <~> ident n <~> kw KOn <~> qual t <~> kw KTo <~> ident (roleIdent r) <~> clauses cl)
printChange (AlterDomainAddNotValid d c) = one (notValid (kws [KAlter, KDomain] <~> qual d <~> kw KAdd <~> domainCheck c))
printChange (AlterDomainValidate d n)   = one (kws [KAlter, KDomain] <~> qual d <~> kws [KValidate, KConstraint] <~> ident n)
printChange (AlterDomainDropCheck d n)  = one (kws [KAlter, KDomain] <~> qual d <~> kws [KDrop, KConstraint] <~> ident n)
printChange (CallProgram w claims args _ _) =
  let r = writeCaller w in
  MkNonEmpty (render (kw KGrant <~> ident r <~> kws [KTo, KCurrentUser] <~> commaSep [kws [KWith, KInherit, KFalseWord], kws [KSet, KTrueWord]]))
    [ render (kws [KSet, KLocal, KRole] <~> ident r)
    , render (kw KSelect <~> exprOf {p = 0} (ESetConfig ClaimsRead AssignClaimsRead (ELit (LitText claims))))
    , render (kw KSelect <~> qual (writeSpec w).name <+> parens (commaSep (toList (zipWith (\p, t => exprOf {p = 0} (ELit (LitTyped p.type t))) (writeSpec w).params args))))
    , render (kws [KReset, KRole])
    , render (kw KRevoke <~> ident r <~> kws [KFrom, KCurrentUser]) ]
printChange (InstallExtensions es)      =
  let schema = ident (spell (Fixed ExtensionsSchema)) in
  MkNonEmpty (render (kws [KCreate, KSchema, KIf, KNot, KExists] <~> schema))
    (map (\e => render (kws [KCreate, KExtension, KIf, KNot, KExists] <~> extensionName e <~> kw KSchema <~> schema))
         (nub (BtreeGist :: es)))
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
