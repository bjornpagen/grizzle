module Grizzle.Ddl.Drop

-- The statement that drops an installed object, printed from the object itself when it is stored (Ddl.Codec), so a
-- migration that drops an object no longer in the plan drops it by its own exact name and signature. Never CASCADE:
-- a dependent still installed refuses the drop, and the migration's order drops dependents first. An index drops
-- plainly, in the folder's one transaction, under its table's ACCESS EXCLUSIVE lock (PostgreSQL 19
-- RemoveRelations; never CONCURRENTLY, which no transaction block runs: Migrate.Gate.inTransaction).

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
import Grizzle.Ddl.Key

%default total

revokeColumn : ColumnPrivilege -> QualIdent -> SqlIdent -> SqlIdent -> Sql
revokeColumn priv t c r =
  kws [KRevoke, privilegeWord priv] <~> parens (ident c) <~> kws [KOn, KTable] <~> qual t <~> kw KFrom <~> ident r

revokeGrant : GrantObj k -> Sql
revokeGrant (GrantConnect {login} r)        = connectSql {isLogin = login} TakeConnect r
revokeGrant (GrantUsage s r)                = kws [KRevoke, KUsage, KOn, KSchema] <~> ident s <~> kw KFrom <~> ident (roleIdent r)
revokeGrant (GrantUsageOption s r)          = kws [KRevoke, KUsage, KOn, KSchema] <~> ident s <~> kw KFrom <~> ident (roleIdent r)
revokeGrant (GrantSelect t c r)             = revokeColumn PrivSelect t c (roleIdent r)
revokeGrant (GrantSelectOption t c r)       = revokeColumn PrivSelect t c (roleIdent r)
revokeGrant (GrantExternalSelect t c r)     = revokeColumn PrivSelect t c (roleIdent r)
revokeGrant (GrantReferences t c r)         = revokeColumn PrivReferences t c (roleIdent r)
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

joinRoleDrop : SqlIdent -> Sql -> Sql
joinRoleDrop o drop = case actingFor o [drop] of
  MkNonEmpty s ss => foldl (\a, b => a <+> semi <~> b) s ss

dropViewOwner : {0 s : ViewSecurity} -> ViewOwner s -> Sql -> Sql
dropViewOwner (PublisherOwns r _) base = joinRoleDrop (roleIdent r) base
dropViewOwner (ImporterOwns r _)  base = joinRoleDrop (roleIdent r) base
dropViewOwner (ReaderOwns r _)    base = joinRoleDrop (roleIdent r) base
dropViewOwner InstallerOwns       base = base
dropViewOwner GateOwns            base = base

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
dropSql (DbView v)          = dropViewOwner v.owner (kws [KDrop, KView] <~> qual v.name)
dropSql (DbFunction f)      = ownedDrop (fnSecurity f) (kws [KDrop, KFunction] <~> signature (fnName f) (fnParams f))
dropSql (DbWriteFunction w) =
  ownedDrop (DefinerOwnedBy (writeOwner w) (writeAdvice w)) (kws [KDrop, KFunction] <~> signature (writeSpec w).name (toList (writeSpec w).params))
dropSql (DbGrant _ g@(GrantSelect t _ _)) = case barrierViewOwner t of
  Found o => joinRoleDrop o (revokeGrant g)
  Missing => revokeGrant g
dropSql (DbGrant _ g@(GrantSelectOption t _ _)) = case barrierViewOwner t of
  Found o => joinRoleDrop o (revokeGrant g)
  Missing => revokeGrant g
dropSql (DbGrant _ g)       = revokeGrant g
dropSql (DbRlsEnable t)     = kws [KAlter, KTable] <~> qual t <~> kws [KDisable, KRow, KLevel, KSecurity]
dropSql (DbRlsPolicy (MkRlsPolicyObj n t _ _ _ _ _)) = kws [KDrop, KPolicy] <~> ident n <~> kw KOn <~> qual t
dropSql (DbPublicRevoke _ r) = publicRevokeDrop r
