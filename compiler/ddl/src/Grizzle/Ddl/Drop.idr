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
printDrop (DbPublication p)   = "DROP PUBLICATION " ++ printIdent p.name
