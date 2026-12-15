module Grizzle.Ddl.Drop

-- The statement that drops an installed object, printed from the object itself when it is stored (Ddl.Codec), so a
-- migration that drops an object no longer in the plan drops it by its own exact name and signature. Never CASCADE:
-- a dependent still installed refuses the drop, and the migration's order drops dependents first. An index drops
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- CONCURRENTLY (no write blocked), so its drop runs outside a transaction.

import Data.String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- plainly, in the folder's one transaction, under its table's ACCESS EXCLUSIVE lock (PostgreSQL 19
-- RemoveRelations; never CONCURRENTLY, which no transaction block runs: Migrate.Gate.inTransaction).

import Data.Vect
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

commaSep : List String -> String
commaSep = joinBy ", "

revokeColumns : String -> QualIdent -> NonEmpty SqlIdent -> SqlIdent -> String
revokeColumns priv t cs r =
  "REVOKE " ++ priv ++ " (" ++ commaSep (map printIdent (neToList cs)) ++ ") ON TABLE " ++ printQual t ++ " FROM " ++ printIdent r

revokeGrant : GrantObj k -> String
revokeGrant (GrantUsage s r)                 = "REVOKE USAGE ON SCHEMA " ++ printIdent s ++ " FROM " ++ printIdent (roleIdent r)
revokeGrant (GrantSelect t cs r)             = revokeColumns "SELECT" t cs (roleIdent r)
revokeGrant (GrantStagingTableInsert t cs r) = revokeColumns "INSERT" t cs (roleIdent r)
revokeGrant (GrantInsert _ t cs r)           = revokeColumns "INSERT" t cs (roleIdent r)
revokeGrant (GrantUpdate _ t cs r)           = revokeColumns "UPDATE" t cs (roleIdent r)
revokeGrant (GrantDelete _ t r)              = "REVOKE DELETE ON TABLE " ++ printQual t ++ " FROM " ++ printIdent (roleIdent r)

||| The one statement dropping an object (no CASCADE).
export
printDrop : DbObject lockEv -> String
printDrop (DbSchema s)        = "DROP SCHEMA " ++ printIdent s
printDrop (DbRole r)          = "DROP ROLE " ++ printIdent r.name
printDrop (DbMembership m)    = "REVOKE " ++ printIdent (roleIdent m.readRole) ++ " FROM " ++ printIdent (roleIdent m.login)
printDrop (DbDomain d)        = "DROP DOMAIN " ++ printQual d.name
printDrop (DbComposite c)     = "DROP TYPE " ++ printQual c.name
printDrop (DbTable t)         = "DROP TABLE " ++ printQual t.name
printDrop (DbForeignKey fk)   = "ALTER TABLE " ++ printQual fk.table ++ " DROP CONSTRAINT " ++ printIdent fk.name
printDrop (DbIndex i)         = "DROP INDEX CONCURRENTLY " ++ printQual (MkQualIdent i.table.schema i.name)
printDrop (DbView v)          = "DROP VIEW " ++ printQual v.name
printDrop (DbFunction f)      = "DROP FUNCTION " ++ signatureOf (fnName f) (fnParams f)
printDrop (DbWriteFunction w) = "DROP FUNCTION " ++ signatureOf (writeSpec w).name (writeSpec w).params
printDrop (DbGrant _ g)       = revokeGrant g
printDrop (DbRlsEnable t)     = "ALTER TABLE " ++ printQual t ++ " DISABLE ROW LEVEL SECURITY"
printDrop (DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) = "DROP POLICY " ++ printIdent n ++ " ON " ++ printQual t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Key

%default total

revokeColumn : ColumnPrivilege -> QualIdent -> SqlIdent -> SqlIdent -> Sql
revokeColumn priv t c r =
  kws [KRevoke, privilegeWord priv] <~> parens (ident c) <~> kws [KOn, KTable] <~> qual t <~> kw KFrom <~> ident r

revokeGrant : GrantObj k -> Sql
revokeGrant (GrantConnect r)                = connectSql TakeConnect r
revokeGrant (GrantUsage s r)                = kws [KRevoke, KUsage, KOn, KSchema] <~> ident s <~> kw KFrom <~> ident (roleIdent r)
revokeGrant (GrantSelect t c r)             = revokeColumn PrivSelect t c (roleIdent r)
revokeGrant (GrantStagingTableInsert t c r) = revokeColumn PrivInsert t c (roleIdent r)
revokeGrant (GrantInsert _ t c r)           = revokeColumn PrivInsert t c (roleIdent r)
revokeGrant (GrantUpdate _ t c r)           = revokeColumn PrivUpdate t c (roleIdent r)
revokeGrant (GrantDelete _ t r)             = kws [KRevoke, KDelete, KOn, KTable] <~> qual t <~> kw KFrom <~> ident (roleIdent r)
revokeGrant (GrantLockShare t r)            = kws [KRevoke, KSelect, KOn, KTable] <~> qual t <~> kw KFrom <~> ident (roleIdent r)

||| The undoing of a revoke from PUBLIC: the grant back. Its text alone names it (no installer appears in it).
export
publicRevokeDrop : PublicRevoke -> Sql
publicRevokeDrop r =
  kws [KGrant, KExecute, KOn, KFunction] <~> commaSep (map revokedSig (neToList (revokedFunctions r))) <~> kws [KTo, KPublic]

||| A drop of what a SECURITY DEFINER function's owner owns, run acting for the owner (Ddl.Print.actingFor): only an
||| owner, or a role with its privileges, drops it. One text, its statements joined, as a stored drop is one text.
ownedDrop : FnSecurity -> Sql -> Sql
ownedDrop Invoker drop = drop
ownedDrop (DefinerOwnedBy o _) drop = case actingFor o [drop] of
  MkNonEmpty s ss => foldl (\a, b => a <+> semi <~> b) s ss

||| The one statement dropping an object (no CASCADE).
export
dropSql : DbObject ev -> Sql
dropSql (DbSchema s)        = kws [KDrop, KSchema] <~> ident s
dropSql (DbRole r)          = kws [KDrop, KRole] <~> ident r.name
dropSql (DbMembership m)    = kw KRevoke <~> ident (roleIdent m.readRole) <~> kw KFrom <~> ident (roleIdent m.login)
dropSql (DbDomain d)        = kws [KDrop, KDomain] <~> qual d.name
dropSql (DbComposite c)     = kws [KDrop, KType] <~> qual c.name
dropSql (DbTable t)         = kws [KDrop, KTable] <~> qual t.name
dropSql (DbForeignKey fk)   = kws [KAlter, KTable] <~> qual fk.table <~> kws [KDrop, KConstraint] <~> ident fk.name
dropSql (DbIndex i)         = kws [KDrop, KIndex] <~> qual (MkQualIdent i.table.schema i.name)
dropSql (DbView v)          = kws [KDrop, KView] <~> qual v.name
dropSql (DbFunction f)      = ownedDrop (fnSecurity f) (kws [KDrop, KFunction] <~> signature (fnName f) (fnParams f))
dropSql (DbWriteFunction w) =
  ownedDrop (DefinerOwnedBy (writeOwner w) (writeAdvice w)) (kws [KDrop, KFunction] <~> signature (writeSpec w).name (toList (writeSpec w).params))
dropSql (DbGrant _ g)       = revokeGrant g
dropSql (DbRlsEnable t)     = kws [KAlter, KTable] <~> qual t <~> kws [KDisable, KRow, KLevel, KSecurity]
dropSql (DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) = kws [KDrop, KPolicy] <~> ident n <~> kw KOn <~> qual t
dropSql (DbPublicRevoke _ r) = publicRevokeDrop r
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
