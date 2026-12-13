module Grizzle.Ddl.Role

-- The installation's roles and the one way to name one where its kind matters.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name

%default total

-- Roles -------------------------------------------------------------------------------------------------------------

-- A login is LOGIN NOINHERIT NOBYPASSRLS; every other role NOLOGIN NOINHERIT NOBYPASSRLS. The internals role owns
-- the installation functions a login calls and holds privileges on the internals tables alone.
public export
data RoleKind = LoginRole | ReadRole | WriterRole | MaintainerRole | PolicyReaderRole | InternalsRole

public export
record RoleObj where
  constructor MkRoleObj
  name : SqlIdent
  kind : RoleKind

-- A role named where its kind matters (grants, owners, callers, policies, memberships): taken only from the RoleObj
-- that creates it, so its kind is the kind it was created as.
export
data RoleRef : RoleKind -> Type where
  MkRoleRef : SqlIdent -> RoleRef k

export
roleRef : (r : RoleObj) -> RoleRef r.kind
roleRef r = MkRoleRef r.name

export
roleIdent : RoleRef k -> SqlIdent
roleIdent (MkRoleRef n) = n

-- A login reaches a read role by SET ROLE only (GRANT r TO login WITH INHERIT FALSE, SET TRUE); the kinds differ, so
-- no role is a member of itself and no login enters a writer, maintainer or internals role.
public export
record MembershipObj where
  constructor MkMembershipObj
  readRole : RoleRef ReadRole
  login    : RoleRef LoginRole

