module Grizzle.Ddl.Functions

-- Every function of an installation is built here from one spec per kind, so its CREATE, its owner, PUBLIC's
-- EXECUTE revoked and its EXECUTE grants (Ddl.Print, from one function object) and its call reference read the
-- same parameter list, and its owner, callers and volatility follow from its kind:
-- - a write or apply function: Lower.Write's FnSpec, owned by the grizzle role's writer role, callable by its read
--   role alone (Ddl.Function.mintWriteFunction);
-- - a claims accessor: one per claim and side, callable by that side's roles;
-- - an installation function a login calls itself (fence, diagnose, handshake, cache probe, lease, plan verdict):
--   owned by the internals role, callable by logins, STABLE when it reads and VOLATILE when it writes;
-- - a declared function: its author's body, never VOLATILE, callable by every read and writer role.

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Helpers
import Grizzle.Refusal

%default total

||| The one DDL object of a write or apply function.
export
fnObject : FnSpec lockEv -> RoleRef WriterRole -> RoleRef ReadRole -> DbObject lockEv
fnObject spec w r = DbWriteFunction (mintWriteFunction spec w r)

-- Claims accessors ---------------------------------------------------------------------------------------------------

-- A claim accessor's spec. Its body (Ddl.Access builds it from the claim's member) reads the claims setting of its
-- side and casts to the claim's NOT NULL domain, raising when the setting is missing, empty or lacks the member.
public export
record AccessorSpec where
  constructor MkAccessorSpec
  name   : QualIdent
  domain : QualIdent
  body   : SelectStmt

||| A read role's accessor (over grizzle_r.claims), callable by the read roles of the claims' grizzle roles.
export
readAccessor : AccessorSpec -> List (RoleRef ReadRole) -> DbObject lockEv
readAccessor a rs = DbFunction (mintReadAccessor a.name a.domain a.body rs)

||| A writer role's accessor (over grizzle_w.claims), callable by the writer roles of the claims' grizzle roles.
export
writeAccessor : AccessorSpec -> List (RoleRef WriterRole) -> DbObject lockEv
writeAccessor a ws = DbFunction (mintWriteAccessor a.name a.domain a.body ws)

-- Installation functions --------------------------------------------------------------------------------------------

-- The functions a login calls itself. PostgreSQL checks EXECUTE when it plans and initializes a statement, so the
-- prologue's fence is the login's to execute (its set_config('role', ...) takes effect later); the others run as the
-- login outside the prologue. No grizzle role calls them.
public export
data AdminFn = Fence | Diagnose | Handshake | CacheProbeBump | LeaseBinding | RecordPlanVerdict

-- Each function's body shape, fixed by the function: a read is a SELECT (STABLE), a write any statement (VOLATILE).
public export
AdminBodyOf : AdminFn -> Type
AdminBodyOf Fence             = SelectStmt
AdminBodyOf Diagnose          = SelectStmt
AdminBodyOf Handshake         = SelectStmt
AdminBodyOf CacheProbeBump    = SqlBody
AdminBodyOf LeaseBinding      = SqlBody
AdminBodyOf RecordPlanVerdict = SqlBody

adminBody : (fn : AdminFn) -> AdminBodyOf fn -> AdminBody
adminBody Fence             q = AdminRead q
adminBody Diagnose          q = AdminRead q
adminBody Handshake         q = AdminRead q
adminBody CacheProbeBump    b = AdminWrite b
adminBody LeaseBinding      b = AdminWrite b
adminBody RecordPlanVerdict b = AdminWrite b

public export
record AdminSpec where
  constructor MkAdminSpec
  fn        : AdminFn
  name      : QualIdent
  params    : List FnParam
  result    : FnResult
  0 argsFit : (length params + outColumns result <= 100) = True
  body      : AdminBodyOf fn

||| An installation function's object, owned by the internals role, callable by every login.
export
adminFunction : RoleRef InternalsRole -> List (RoleRef LoginRole) -> AdminSpec -> DbObject lockEv
adminFunction owner logins a =
  DbFunction (mintAdmin a.name a.params a.result a.argsFit owner (adminBody a.fn a.body) logins)

-- Installed helpers --------------------------------------------------------------------------------------------------

||| An installed helper's object (Scalar.Helpers' definition, the single source), callable by every read and writer
||| role; a helper of more than 100 parameters is the definitions' own bug.
export
helperFunction : SqlNames -> List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> HelperDef -> Outcome (DbObject lockEv)
helperFunction ns rs ws d = fitting (map (\(n, t) => MkFnParam n t) (helperParams d))
  where
    fitting : List FnParam -> Outcome (DbObject lockEv)
    fitting ps with (length ps + outColumns (ResultType d.result) <= 100) proof fits
      _ | True = Done (DbFunction (mintHelper (helperName ns d.helper) ps d.result fits (helperSelect d) rs ws))
      _ | False = Internal (MkIce "an installed helper of more than 100 parameters")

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
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject lockEv
declaredFunction rs ws d =
  DbFunction (mintDeclared d.name d.params d.result d.argsFit d.volatility d.language d.body d.noNul rs ws)
