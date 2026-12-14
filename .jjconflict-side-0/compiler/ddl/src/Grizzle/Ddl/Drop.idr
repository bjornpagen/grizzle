module Grizzle.Ddl.Drop

-- The statement that drops an installed object, printed from the object itself when it is stored (Ddl.Codec), so a
-- migration that drops an object no longer in the plan drops it by its own exact name and signature. Never CASCADE:
-- a dependent still installed refuses the drop, and the migration's order drops dependents first. An index drops
-- CONCURRENTLY (no write blocked), so its drop runs outside a transaction.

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
import Grizzle.Ddl.Key

%default total

revokeColumn : ColumnPrivilege -> QualIdent -> SqlIdent -> SqlIdent -> String
revokeColumn priv t c r =
  "REVOKE " ++ privilegeText priv ++ " (" ++ printIdent c ++ ") ON TABLE " ++ printQual t ++ " FROM " ++ printIdent r

revokeGrant : GrantObj k -> String
revokeGrant (GrantConnect r)                = printConnect TakeConnect r
revokeGrant (GrantUsage s r)                = "REVOKE USAGE ON SCHEMA " ++ printIdent s ++ " FROM " ++ printIdent (roleIdent r)
revokeGrant (GrantSelect t c r)             = revokeColumn PrivSelect t c (roleIdent r)
revokeGrant (GrantStagingTableInsert t c r) = revokeColumn PrivInsert t c (roleIdent r)
revokeGrant (GrantInsert _ t c r)           = revokeColumn PrivInsert t c (roleIdent r)
revokeGrant (GrantUpdate _ t c r)           = revokeColumn PrivUpdate t c (roleIdent r)
revokeGrant (GrantDelete _ t r)             = "REVOKE DELETE ON TABLE " ++ printQual t ++ " FROM " ++ printIdent (roleIdent r)

||| The undoing of a revoke from PUBLIC: the grant back. Its text alone names it (no installer appears in it).
export
publicRevokeDrop : PublicRevoke -> String
publicRevokeDrop r = "GRANT EXECUTE ON FUNCTION " ++ joinBy ", " (neToList (revokedFunctions r)) ++ " TO PUBLIC"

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
printDrop (DbPublicRevoke _ r) = publicRevokeDrop r
