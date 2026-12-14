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

-- The installation's own functions (Migrate.AdminFunctions specifies each body). PostgreSQL checks EXECUTE when it plans
-- and initializes a statement, so the prologue's fence is the login's to execute (its set_config('role', ...) takes
-- effect later); the other login functions run as the login outside the prologue; `transition` is `grizzle migrate`'s
-- alone. No grizzle role calls them.
public export
data AdminFn = Fence | Diagnose | Handshake | CacheProbeBump | LeaseBinding | RecordPlanVerdict | Transition

-- Each function's body shape, fixed by the function: a read is a SELECT (STABLE), a write any statement (VOLATILE), the
-- fence a guarded PL/pgSQL read (STABLE), the lease a guarded write (its insert, then the fence's guard), the transition
-- a move (refused when no row moved).
public export
AdminBodyOf : AdminFn -> Type
AdminBodyOf Fence             = GuardedRead
AdminBodyOf Diagnose          = SelectStmt
AdminBodyOf Handshake         = SelectStmt
AdminBodyOf CacheProbeBump    = SqlBody
AdminBodyOf LeaseBinding      = (InsertStmt, GuardedRead)
AdminBodyOf RecordPlanVerdict = SqlBody
AdminBodyOf Transition        = (UpdateStmt, InternalRaise)

adminBody : (fn : AdminFn) -> AdminBodyOf fn -> AdminBody
adminBody Fence             g      = AdminGuarded g
adminBody Diagnose          q      = AdminRead q
adminBody Handshake         q      = AdminRead q
adminBody CacheProbeBump    b      = AdminWrite b
adminBody LeaseBinding      (w, g) = AdminGuardedWrite w g
adminBody RecordPlanVerdict b      = AdminWrite b
adminBody Transition        (u, x) = AdminMoved u x

||| Whether logins call the function: every one but the transition, which `grizzle migrate` alone calls.
public export
loginCalls : AdminFn -> Bool
loginCalls Transition = False
loginCalls _          = True

public export
record AdminSpec where
  constructor MkAdminSpec
  fn        : AdminFn
  name      : QualIdent
  params    : List FnParam
  result    : FnResult
  0 argsFit : (length params + outColumns result <= 100) = True
  body      : AdminBodyOf fn

||| An installation function's object, owned by the internals role, callable by every login when logins call it.
export
adminFunction : RoleRef InternalsRole -> List (RoleRef LoginRole) -> AdminSpec -> DbObject lockEv
adminFunction owner logins a =
  DbFunction (mintAdmin a.name a.params a.result a.argsFit owner (adminBody a.fn a.body) (if loginCalls a.fn then logins else []))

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
