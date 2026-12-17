module Grizzle.Ddl.Functions

-- Every function of an installation is built here from one spec per kind, so its CREATE, its owner, PUBLIC's
-- EXECUTE revoked and its EXECUTE grants (Ddl.Print, from one function object) and its call reference read the
-- same parameter list, and its owner, callers and volatility follow from its kind:
-- - a write or apply function: Lower.Write's FnSpec, owned by the grizzle role's writer role, callable by its read
--   role alone (Ddl.Function.mintWriteFunction);
-- - a claims accessor: one per claim and side, callable by that side's roles;
-- - an internals function (fence, diagnose, handshake, lease, transition): N-MIGRATE's Migrate.AdminFunctions, minted
--   by Ddl.Function.mintInternal;
-- - a declared function: its author's body, never VOLATILE, callable by every read and writer role.

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object

%default total

||| The one DDL object of a write or apply function.
export
fnObject : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> DbObject ev
fnObject spec w r advice = DbWriteFunction (mintWriteFunction spec w r advice)

-- Claims accessors ---------------------------------------------------------------------------------------------------

-- A claim accessor's spec. Its body (Ddl.Access builds it from the claim's member) reads the claims setting of its
-- side and casts to the claim's NOT NULL domain, raising when the setting is missing, empty or lacks the member.
public export
record AccessorSpec where
  constructor MkAccessorSpec
  name   : QualIdent
  result : SqlType
  body   : SelectStmt 0

||| A read role's accessor (over grizzle_r.claims), callable by the read roles of the claims' grizzle roles.
export
readAccessor : AccessorSpec -> List (RoleRef ReadRole) -> DbObject ev
readAccessor a rs = DbFunction (mintReadAccessor a.name a.result a.body rs)

||| A writer role's accessor (over grizzle_w.claims), callable by the writer roles of the claims' grizzle roles and the
||| installation's internals role (for commit-time law judges).
export
writeAccessor : AccessorSpec -> List (RoleRef WriterRole) -> RoleRef InternalsRole -> DbObject ev
writeAccessor a ws internals = DbFunction (mintWriteAccessor a.name a.result a.body ws internals)

-- Declared functions -------------------------------------------------------------------------------------------------

public export
record DeclaredSpec where
  constructor MkDeclaredSpec
  name       : QualIdent
  params     : List FnParam
  result     : FnResult
  0 argsFit  : (length params + outColumns result <= 100) = True
  language   : FnLanguage
  volatility : DeclaredVolatility
  body       : String
  0 noNul    : hasNul body = False

||| A declared function's object, callable by every read and writer role.
export
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject ev
declaredFunction rs ws d =
  DbFunction (mintDeclared d.name d.params d.result d.argsFit d.volatility d.language d.body d.noNul rs ws)
