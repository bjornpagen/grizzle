module Grizzle.Ddl.Functions

-- Every function of an installation is built here from one spec per kind, so its CREATE, its owner, PUBLIC's
-- EXECUTE revoked and its EXECUTE grants (Ddl.Print, from one function object) and its call reference read the
-- same parameter list, and its owner, callers and volatility follow from its kind:
-- - a write or apply function: Lower.Write's FnSpec, owned by the grizzle role's writer role, callable by its read
--   role alone (Ddl.Function.mintWriteFunction);
-- - a claims accessor: one per claim and side, callable by that side's roles;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- - an installation function a login calls itself (fence, diagnose, handshake, cache probe, lease, plan verdict):
--   owned by the internals role, callable by logins, STABLE when it reads and VOLATILE when it writes;
=======
-- - an internals function (fence, diagnose, handshake, lease, transition): N-MIGRATE's Migrate.AdminFunctions, minted
--   by Ddl.Function.mintInternal;
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- - an internals function (fence, diagnose, handshake, lease, transition): N-MIGRATE's Migrate.AdminFunctions, minted
--   by Ddl.Function.mintInternal;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- - an internals function (fence, diagnose, handshake, lease, transition): N-MIGRATE's Migrate.AdminFunctions, minted
--   by Ddl.Function.mintInternal;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- - an internals function (fence, diagnose, handshake, lease, transition): N-MIGRATE's Migrate.AdminFunctions, minted
--   by Ddl.Function.mintInternal;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnObject : FnSpec lockEv -> RoleRef WriterRole -> RoleRef ReadRole -> DbObject lockEv
fnObject spec w r = DbWriteFunction (mintWriteFunction spec w r)
=======
fnObject : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> DbObject ev
fnObject spec w r advice = DbWriteFunction (mintWriteFunction spec w r advice)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fnObject : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> DbObject ev
fnObject spec w r advice = DbWriteFunction (mintWriteFunction spec w r advice)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fnObject : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> DbObject ev
fnObject spec w r advice = DbWriteFunction (mintWriteFunction spec w r advice)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fnObject : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> DbObject ev
fnObject spec w r advice = DbWriteFunction (mintWriteFunction spec w r advice)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Claims accessors ---------------------------------------------------------------------------------------------------

-- A claim accessor's spec. Its body (Ddl.Access builds it from the claim's member) reads the claims setting of its
-- side and casts to the claim's NOT NULL domain, raising when the setting is missing, empty or lacks the member.
public export
record AccessorSpec where
  constructor MkAccessorSpec
  name   : QualIdent
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  result : SqlType
  body   : SelectStmt 0

||| A read role's accessor (over grizzle_r.claims), callable by the read roles of the claims' grizzle roles.
export
readAccessor : AccessorSpec -> List (RoleRef ReadRole) -> DbObject ev
readAccessor a rs = DbFunction (mintReadAccessor a.name a.result a.body rs)

||| A writer role's accessor (over grizzle_w.claims), callable by the writer roles of the claims' grizzle roles.
export
writeAccessor : AccessorSpec -> List (RoleRef WriterRole) -> DbObject ev
writeAccessor a ws = DbFunction (mintWriteAccessor a.name a.result a.body ws)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject lockEv
=======
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject ev
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject ev
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject ev
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
declaredFunction : List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> DeclaredSpec -> DbObject ev
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
declaredFunction rs ws d =
  DbFunction (mintDeclared d.name d.params d.result d.argsFit d.volatility d.language d.body d.noNul rs ws)
