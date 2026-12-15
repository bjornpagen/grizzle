module Grizzle.Ddl.Function

-- Function objects: minted only here (private constructors), so a function's owner, callers and volatility follow
-- from its kind, and a write or apply function exists only from its FnSpec at the installation's lock proof type.

import Data.List
import Data.List1
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
import Data.Nat
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Name
import Grizzle.Ddl.Role
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
import Grizzle.Scalar.Helpers
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a

%default total

public export
record CompositeField where
  constructor MkCompositeField
  name : SqlIdent
  type : SqlType

-- Functions ---------------------------------------------------------------------------------------------------------

public export
data FnLanguage = PlPgSqlLanguage | SqlLanguage

public export
data FnResult : Type where
  ResultVoid  : FnResult
  ResultType  : SqlType -> FnResult
  ResultSetOf : QualIdent -> FnResult
  ResultTable : NonEmpty CompositeField -> FnResult

public export
data Volatility = Volatile | Stable | Immutable

-- RETURNS TABLE's columns are OUT parameters: they count against FUNC_MAX_ARGS with the inputs.
public export
outColumns : FnResult -> Nat
outColumns (ResultTable fs) = neLength fs
outColumns _                = 0

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
-- A function other than a write or apply function: its body is SQL, an internals function's refusing PL/pgSQL, or its
-- author's declared text.
public export
data FnSource : Type where
  SqlSource    : SqlBody -> FnSource
  ||| An internals function that may refuse its call: PL/pgSQL, raising its InternalRaise as its Refusing says.
  RefusingSource : InternalRaise -> Refusing -> FnSource
=======
-- A function other than a write or apply function: its body is SQL, or its author's declared text.
public export
data FnSource : Type where
  SqlSource    : SqlBody -> FnSource
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
  DeclaredBody : FnLanguage -> (text : String) -> (0 noNul : hasNul text = False) -> FnSource

public export
data FnSecurity : Type where
  DefinerOwnedBy : SqlIdent -> FnSecurity
  Invoker        : FnSecurity

-- Minted only below (the constructor is private), so its owner, callers and volatility follow from its kind.
export
data FunctionObj : Type where
  MkFunctionObj : (name : QualIdent) -> (params : List FnParam) -> (result : FnResult)
               -> (0 argsFit : (length params + outColumns result <= 100) = True) -> Volatility -> FnSecurity
               -> FnSource -> (callers : List SqlIdent) -> FunctionObj

export fnName : FunctionObj -> QualIdent
fnName (MkFunctionObj n _ _ _ _ _ _ _) = n
export fnParams : FunctionObj -> List FnParam
fnParams (MkFunctionObj _ ps _ _ _ _ _ _) = ps
export fnResult : FunctionObj -> FnResult
fnResult (MkFunctionObj _ _ r _ _ _ _ _) = r
export fnVolatility : FunctionObj -> Volatility
fnVolatility (MkFunctionObj _ _ _ _ v _ _ _) = v
export fnSecurity : FunctionObj -> FnSecurity
fnSecurity (MkFunctionObj _ _ _ _ _ sec _ _) = sec
export fnSource : FunctionObj -> FnSource
fnSource (MkFunctionObj _ _ _ _ _ _ src _) = src
export fnCallers : FunctionObj -> List SqlIdent
fnCallers (MkFunctionObj _ _ _ _ _ _ _ cs) = cs

||| A claims accessor: a STABLE SQL function of no arguments, SECURITY INVOKER with no proconfig (so PostgreSQL
||| inlines it into policy quals), its result the claim's NOT NULL domain, callable by its claims side's roles only.
export
mintReadAccessor : (name : QualIdent) -> (domain : QualIdent) -> SelectStmt -> List (RoleRef ReadRole) -> FunctionObj
mintReadAccessor n d q rs = MkFunctionObj n [] (ResultType (TyNamed d)) Refl Stable Invoker (SqlSource (BodySelect q)) (map roleIdent rs)

export
mintWriteAccessor : (name : QualIdent) -> (domain : QualIdent) -> SelectStmt -> List (RoleRef WriterRole) -> FunctionObj
mintWriteAccessor n d q ws = MkFunctionObj n [] (ResultType (TyNamed d)) Refl Stable Invoker (SqlSource (BodySelect q)) (map roleIdent ws)

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
||| An internals function (N-MIGRATE's Migrate.AdminFunctions states each): SECURITY DEFINER owned by the internals
||| role, callable by `callers` (the logins, the watch hub's, or none for one only `grizzle migrate` calls). Its
||| language and volatility are its body's: an Answer is STABLE SQL; a Writes VOLATILE SQL; a Fenced refusal STABLE
||| PL/pgSQL; a WriteFenced or Moved one VOLATILE PL/pgSQL (PostgreSQL refuses DML in a non-volatile function).
export
mintInternal : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult) -> (0 _ : (length ps + outColumns r <= 100) = True)
            -> RoleRef InternalsRole -> InternalBody -> (callers : List (RoleRef LoginRole)) -> FunctionObj
mintInternal n ps r fits owner body ls =
  MkFunctionObj n ps r fits (volatility body) (DefinerOwnedBy (roleIdent owner)) (source body) (map roleIdent ls)
  where
    volatility : InternalBody -> Volatility
    volatility (Answer _) = Stable
    volatility (Writes _) = Volatile
    volatility (Refuses _ (Fenced _)) = Stable
    volatility (Refuses _ (WriteFenced _ _)) = Volatile
    volatility (Refuses _ (Moved _)) = Volatile
    source : InternalBody -> FnSource
    source (Answer q) = SqlSource (BodySelect q)
    source (Writes w) = SqlSource w
    source (Refuses why how) = RefusingSource why how

||| An installed helper (Scalar.Helpers): an IMMUTABLE SQL function, SECURITY INVOKER with no proconfig, its body the
||| helper's one-row SELECT, callable by exactly `writers`: the roles that evaluate a term calling it. PostgreSQL checks
||| EXECUTE as the role computing a stored generated column (and a write's check of a supplied computed value runs in
||| the same writer's function), so they are the writer roles granted INSERT or UPDATE on a relation whose computed
||| term calls it.
export
mintHelper : (name : QualIdent) -> (d : HelperDef) -> (writers : List (RoleRef WriterRole)) -> FunctionObj
mintHelper n d ws =
  MkFunctionObj n (map helperParam (helperParams d)) (ResultType d.result) fits Immutable Invoker
    (SqlSource (BodySelect (helperSelect d))) (map roleIdent ws)
  where
    helperParam : (SqlIdent, SqlType) -> FnParam
    helperParam (p, t) = MkFnParam p t

    0 fits : (length (map helperParam (helperParams d)) + outColumns (ResultType d.result) <= 100) = True
    fits = rewrite plusZeroRightNeutral (length (map helperParam (helperParams d))) in
           rewrite lengthMap {f = helperParam} (helperParams d) in
           rewrite helperParamsLength d in d.fits
=======
-- An installation function's body: a read is STABLE, a write VOLATILE (PostgreSQL refuses DML in a non-volatile one).
public export
data AdminBody = AdminRead SelectStmt | AdminWrite SqlBody

||| An installation function a login calls itself: SECURITY DEFINER owned by the internals role, callable by logins.
export
mintAdmin : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult) -> (0 _ : (length ps + outColumns r <= 100) = True)
         -> RoleRef InternalsRole -> AdminBody -> List (RoleRef LoginRole) -> FunctionObj
mintAdmin n ps r fits owner (AdminRead q) ls =
  MkFunctionObj n ps r fits Stable (DefinerOwnedBy (roleIdent owner)) (SqlSource (BodySelect q)) (map roleIdent ls)
mintAdmin n ps r fits owner (AdminWrite b) ls =
  MkFunctionObj n ps r fits Volatile (DefinerOwnedBy (roleIdent owner)) (SqlSource b) (map roleIdent ls)
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a

-- A declared function is never VOLATILE: it can read, never write, so a program or policy calling it adds no effect.
public export
data DeclaredVolatility = DeclaredStable | DeclaredImmutable

<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
||| One entry of the installation's read-only psql surface (Ddl.Reader): a STABLE SQL SELECT, SECURITY DEFINER owned
||| by the reader owner (NOLOGIN, SELECT-only on the tables it reads), callable by the psql logins whose principals'
||| reads it is (at least one) alone. Its body is a SELECT, so nothing it runs writes; its owner holds no write
||| privilege, so nothing it could run would.
export
mintReader : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult) -> (0 _ : (length ps + outColumns r <= 100) = True)
          -> RoleRef ReaderOwnerRole -> SelectStmt -> NonEmpty (RoleRef PsqlLoginRole) -> FunctionObj
mintReader n ps r fits owner q logins =
  MkFunctionObj n ps r fits Stable (DefinerOwnedBy (roleIdent owner)) (SqlSource (BodySelect q))
    (map roleIdent (neToList logins))

=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
||| A schema's declared function: its author's body, run as its caller (every read and writer role).
export
mintDeclared : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult) -> (0 _ : (length ps + outColumns r <= 100) = True)
            -> DeclaredVolatility -> FnLanguage -> (text : String) -> (0 _ : hasNul text = False)
            -> List (RoleRef ReadRole) -> List (RoleRef WriterRole) -> FunctionObj
mintDeclared n ps r fits v lang text ok rs ws =
  MkFunctionObj n ps r fits (case v of { DeclaredStable => Stable; DeclaredImmutable => Immutable }) Invoker
    (DeclaredBody lang text ok) (map roleIdent rs ++ map roleIdent ws)

-- A write (w_) or apply (a_) function: SECURITY DEFINER owned by its grizzle role's writer role, VOLATILE PL/pgSQL,
-- callable by that role's read role alone, its body Lower.Write's at the installation's lock proof type.
export
data WriteFunctionObj : (0 lockEv : DeclPath -> List LockKey -> Type) -> Type where
  MkWriteFunctionObj : FnSpec lockEv -> RoleRef WriterRole -> RoleRef ReadRole -> WriteFunctionObj lockEv

||| The only way to a write or apply function's object: from its spec, its writer role and its read role.
export
mintWriteFunction : FnSpec lockEv -> RoleRef WriterRole -> RoleRef ReadRole -> WriteFunctionObj lockEv
mintWriteFunction = MkWriteFunctionObj

export writeSpec : WriteFunctionObj lockEv -> FnSpec lockEv
writeSpec (MkWriteFunctionObj sp _ _) = sp
export writeOwner : WriteFunctionObj lockEv -> SqlIdent
writeOwner (MkWriteFunctionObj _ o _) = roleIdent o
export writeCaller : WriteFunctionObj lockEv -> SqlIdent
writeCaller (MkWriteFunctionObj _ _ c) = roleIdent c

