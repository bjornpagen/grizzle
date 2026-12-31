module Grizzle.Ddl.Function

-- Function objects: minted only here (private constructors), so a function's owner, callers and volatility follow
-- from its kind, and a write or apply function exists only from its FnSpec at the installation's lock proof type.

import Data.List
import Data.List1
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import public Grizzle.Sql.Advice
import Grizzle.Sql.Rank
import Grizzle.Name
import Grizzle.Ddl.Role
import Grizzle.Scalar.Helpers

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



-- A function other than a write or apply function, of `arity` parameters: its body is SQL stating at most those parameters
-- (`$1` … `$arity`; a body naming its parameters states none), an internals function's refusing PL/pgSQL, or its
-- author's declared text.
public export
data FnSource : (arity : Nat) -> Type where
  SqlSource    : SqlBody k -> (0 within : LTE k arity) -> FnSource arity
  ||| An internals function that may refuse its call: PL/pgSQL, raising its InternalRaise as its Refusing says.
  RefusingSource : InternalRaise -> Refusing -> FnSource arity
  DeclaredBody : FnLanguage -> (text : String) -> (0 noNul : hasNul text = False) -> FnSource arity
  ||| An MCP endpoint's SQL tool's cursor body (Sql.Print.cursorSql), of one parameter, its statements: PL/pgSQL whose
  ||| one variable is its answer's budget in characters.
  CursorSource : (budget : Nat) -> (0 positive : IsSucc budget) -> FnSource 1
  ||| A stored relation's maintenance (Sql.Print.maintainSql): PL/pgSQL running each statement under its plan's advice,
  ||| binding the function's own parameters, keeping what its capture keeps, then each row hook; an error of any raised
  ||| again with its SQLSTATE alone.
  MaintainSource : (m : MaintainBody) -> (0 _ : m.own = arity) -> FnSource arity
  ||| A write's commit-time law judge (Sql.Print.judgeSql): PL/pgSQL running the law's violation query under its plan's
  ||| advice, binding its own parameters, answering the violating keys' texts.
  JudgeSource : SelectStmt arity -> Advice -> List1 SqlIdent -> FnSource arity
  ||| A write's stored-relation maintenance call helper (Sql.Print.maintainCallSql): PL/pgSQL running affected-key
  ||| discovery and the stored relation's maintenance function under its plan's advice, binding its own parameters.
  MaintainCallSource : SelectStmt arity -> Advice -> FnSource arity
  ||| A rank index's function (Sql.Print.rankSql): PL/pgSQL of its shape and kind, reading its node table and table.
  RankSource : RankShape -> RankFn -> FnSource arity
  ||| A roster-bound policy reader helper (Ddl.Access): STABLE SQL of no argument returning boolean, SECURITY DEFINER
  ||| owned by PolicyReaderRole, evaluating an uncorrelated EXISTS over a base roster relation via its primary key.
  ||| Carries the roster table, its selected columns, its schema USAGE list and its PolicyReaderRole RLS policy name so
  ||| Ddl.Graph orders creation strictly after those grants and policy, and Migrate.Draft drops them strictly after
  ||| AlterPolicy releases the function.
  PolicyReaderSource : SelectStmt 0 -> (rosterTable : QualIdent) -> (rosterCols : List SqlIdent)
                    -> (usageSchemas : List SqlIdent) -> (policyName : SqlIdent) -> FnSource 0

||| A function's security: SECURITY DEFINER owned by a role, under the installation's advice mode (its SET clauses
||| reset pg_plan_advice.advice only where the server defines it: a SET clause naming a setting no loaded module
||| defines is a superuser's alone, guc.c validate_option_array_item), or SECURITY INVOKER.
public export
data FnSecurity : Type where
  DefinerOwnedBy : SqlIdent -> AdviceMode -> FnSecurity
  Invoker        : FnSecurity

-- Minted only below (the constructor is private), so its owner, callers and volatility follow from its kind.
export
data FunctionObj : Type where
  MkFunctionObj : (name : QualIdent) -> (params : List FnParam) -> (result : FnResult)
               -> (0 argsFit : (length params + outColumns result <= 100) = True) -> Volatility -> FnSecurity
               -> FnSource (length params) -> (callers : List SqlIdent) -> FunctionObj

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
export fnSource : (f : FunctionObj) -> FnSource (length (fnParams f))
fnSource (MkFunctionObj _ _ _ _ _ _ src _) = src
export fnCallers : FunctionObj -> List SqlIdent
fnCallers (MkFunctionObj _ _ _ _ _ _ _ cs) = cs

||| Replace a function object's EXECUTE caller list, preserving its name, signature, result, volatility, security, and
||| body (used by `Migrate.Draft` to retain live predecessor callers across an open compatibility window).
export
withCallers : List SqlIdent -> FunctionObj -> FunctionObj
withCallers cs (MkFunctionObj n ps r fits v sec src _) = MkFunctionObj n ps r fits v sec src cs

||| A claims accessor: a STABLE SQL function of no arguments, SECURITY INVOKER with no proconfig (so PostgreSQL
||| inlines it into policy quals), its result the claim's NOT NULL domain (a claim some arms carry only: its base type,
||| holding no value outside them), callable by its claims side's roles only.
export
mintReadAccessor : (name : QualIdent) -> (result : SqlType) -> SelectStmt 0 -> List (RoleRef ReadRole) -> FunctionObj
mintReadAccessor n d q rs = MkFunctionObj n [] (ResultType d) Refl Stable Invoker (SqlSource (BodySelect q) LTEZero) (map roleIdent rs)

||| A writer claim accessor (`cw__<claims>__<field>`), STABLE SECURITY INVOKER over `grizzle_w.claims`, callable by the
||| claim's writer roles and the installation's internals role (commit-time law judges `j__*` run as `SECURITY DEFINER`
||| owned by the internals role and may read `cw__*()` when checking a write that inserts a claim-derived column).
export
mintWriteAccessor : (name : QualIdent) -> (result : SqlType) -> SelectStmt 0 -> List (RoleRef WriterRole) -> RoleRef InternalsRole -> FunctionObj
mintWriteAccessor n d q ws internals =
  MkFunctionObj n [] (ResultType d) Refl Stable Invoker (SqlSource (BodySelect q) LTEZero) (map roleIdent ws ++ [roleIdent internals])

-- An internals body's volatility and source: an Answer is STABLE SQL; a Writes VOLATILE SQL; a Fenced refusal STABLE
-- PL/pgSQL; a WriteFenced or Moved one VOLATILE PL/pgSQL (PostgreSQL refuses DML in a non-volatile function).
internalVolatility : InternalBody -> Volatility
internalVolatility (Answer _) = Stable
internalVolatility (Writes _) = Volatile
internalVolatility (Refuses _ (Fenced _)) = Stable
internalVolatility (Refuses _ (WriteFenced _ _)) = Volatile
internalVolatility (Refuses _ (Moved _)) = Volatile

internalSource : InternalBody -> FnSource n
internalSource (Answer q) = SqlSource (BodySelect q) LTEZero
internalSource (Writes w) = SqlSource w LTEZero
internalSource (Refuses why how) = RefusingSource why how

||| An internals function the logins call (N-MIGRATE's Migrate.AdminFunctions states each): SECURITY DEFINER owned by
||| the internals role, callable by `callers` (the logins, or the watch hub's). Its language and volatility are its
||| body's (internalVolatility).
export
mintInternal : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult) -> (0 _ : (length ps + outColumns r <= 100) = True)
            -> RoleRef InternalsRole -> InternalBody -> (callers : List (RoleRef LoginRole)) -> AdviceMode
            -> FunctionObj
mintInternal n ps r fits owner body ls advice =
  MkFunctionObj n ps r fits (internalVolatility body) (DefinerOwnedBy (roleIdent owner) advice) (internalSource body)
    (map roleIdent ls)

||| An internals function only `grizzle migrate` calls (the state transition): SECURITY INVOKER, owned by the installer
||| that creates it, with PUBLIC's EXECUTE revoked and no caller granted, so it runs with the migrating role's own rights
||| over the internals tables that role created, whether it is the bootstrap superuser or a managed administrator.
export
mintMigrateInternal : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult)
                   -> (0 _ : (length ps + outColumns r <= 100) = True) -> InternalBody -> FunctionObj
mintMigrateInternal n ps r fits body = MkFunctionObj n ps r fits (internalVolatility body) Invoker (internalSource body) []

||| A clock's stamp function (Ddl.Clock): VOLATILE SQL of its parameters (the transaction time, then the clock key),
||| its body the head's upsert returning the stamp, SECURITY DEFINER owned by the internals role (which alone writes the
||| clock's head table), callable by exactly the writer roles that write a relation stamped on the clock.
export
mintClockStamp : (name : QualIdent) -> (ps : List FnParam) -> (0 _ : (length ps + 0 <= 100) = True)
              -> RoleRef InternalsRole -> SqlBody 0 -> (writers : List (RoleRef WriterRole)) -> AdviceMode -> FunctionObj
mintClockStamp n ps fits owner body ws advice =
  MkFunctionObj n ps (ResultType (TyBuiltin TInt8)) fits Volatile (DefinerOwnedBy (roleIdent owner) advice) (SqlSource body LTEZero)
    (map roleIdent ws)

||| An installed helper (Scalar.Helpers): an IMMUTABLE SQL function, SECURITY INVOKER with no proconfig, its body the
||| helper's one-row SELECT, callable by exactly `writers`: the roles that evaluate a term calling it. PostgreSQL checks
||| EXECUTE as the role computing a stored generated column (and a write's check of a supplied computed value runs in
||| the same writer's function), so they are the writer roles granted INSERT or UPDATE on a relation whose computed
||| term calls it; and `readers`, the reader owner where a psql entry it runs (a released relation's planned read)
||| calls it.
export
mintHelper : (name : QualIdent) -> (d : HelperDef) -> (writers : List (RoleRef WriterRole)) -> (readRoles : List (RoleRef ReadRole))
          -> (readers : List (RoleRef ReaderOwnerRole)) -> (psqlCallers : List (RoleRef PsqlLoginRole))
          -> (maintainers : List (RoleRef InternalsRole)) -> (importers : List (RoleRef ImportRole)) -> FunctionObj
mintHelper n d ws rrs rs ps is imps =
  MkFunctionObj n (map helperParam (helperParams d)) (ResultType d.result) fits Immutable Invoker
    (SqlSource (BodySelect (helperSelect d)) within)
    (map roleIdent ws ++ map roleIdent rrs ++ map roleIdent rs ++ map roleIdent ps ++ map roleIdent is ++ map roleIdent imps)
  where
    helperParam : (SqlIdent, SqlType) -> FnParam
    helperParam (p, t) = MkFnParam p t

    0 fits : (length (map helperParam (helperParams d)) + outColumns (ResultType d.result) <= 100) = True
    fits = rewrite plusZeroRightNeutral (length (map helperParam (helperParams d))) in
           rewrite lengthMap {f = helperParam} (helperParams d) in
           rewrite helperParamsLength d in d.fits

    0 within : LTE d.arity (length (map helperParam (helperParams d)))
    within = rewrite lengthMap {f = helperParam} (helperParams d) in rewrite helperParamsLength d in reflexive

-- A declared function is never VOLATILE: it can read, never write, so a program or policy calling it adds no effect.
public export
data DeclaredVolatility = DeclaredStable | DeclaredImmutable

||| One entry of the installation's read-only psql surface (Ddl.Reader): a STABLE SQL SELECT, SECURITY DEFINER owned
||| by the reader owner (NOLOGIN, SELECT-only on the tables it reads), callable by the psql logins whose principals'
||| reads it is (at least one) alone. Its body is a SELECT, so nothing it runs writes; its owner holds no write
||| privilege, so nothing it could run would.
export
mintReader : (n : QualIdent) -> (ps : List FnParam) -> (r : FnResult) -> (0 _ : (length ps + outColumns r <= 100) = True)
          -> RoleRef ReaderOwnerRole -> SelectStmt (length ps) -> NonEmpty (RoleRef PsqlLoginRole) -> AdviceMode
          -> FunctionObj
mintReader n ps r fits owner q logins advice =
  MkFunctionObj n ps r fits Stable (DefinerOwnedBy (roleIdent owner) advice) (SqlSource (BodySelect q) reflexive)
    (map roleIdent (neToList logins))

||| The psql surface's large-object guard (Ddl.Reader): STABLE PL/pgSQL of no argument, SECURITY INVOKER (reads only
||| pg_largeobject_metadata, which PUBLIC reads), true when the database stores no large object and else raising
||| LargeObjectStored (GZ003); callable by the reader owner and the surface's psql logins (whose ReaderBarrierViews
||| call it as a one-time filter under PostgreSQL's caller-checked function EXECUTE rule).
export
mintReaderGuard : (n : QualIdent) -> SelectStmt 0 -> RoleRef ReaderOwnerRole -> List (RoleRef PsqlLoginRole) -> FunctionObj
mintReaderGuard n q owner callers =
  MkFunctionObj n [] (ResultType (TyBuiltin TBool)) Refl Stable Invoker (RefusingSource LargeObjectStored (Fenced q))
    (roleIdent owner :: map roleIdent callers)

||| A read's gate function (Lower.Program): STABLE PL/pgSQL of one boolean, SECURITY INVOKER (its argument, the gate
||| over the caller's claims, is evaluated by the caller before the call), true when the argument holds and else
||| raising GateRefused (GZ004), so a gated read's call is refused before its statement runs; callable by exactly
||| `readers`, the read roles of the principals bound to a gated read.
export
mintGate : (n : QualIdent) -> List (RoleRef ReadRole) -> FunctionObj
mintGate n readers =
  let p = spell (ParamName 0)
      holds = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitBool True)) DerivedLabel ::: []) []
                                                       (whereHolds (EVar p)) [] NoHaving)) [] NoLimit NoOffset in
  MkFunctionObj n [MkFnParam p (TyBuiltin TBool)] (ResultType (TyBuiltin TBool)) Refl Stable Invoker
    (RefusingSource GateRefused (Fenced holds)) (map roleIdent readers)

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
data WriteFunctionObj : (0 ev : Evidence) -> Type where
  MkWriteFunctionObj : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> WriteFunctionObj ev

||| The only way to a write or apply function's object: from its spec, its writer role and its read role.
export
mintWriteFunction : FnSpec ev -> RoleRef WriterRole -> RoleRef ReadRole -> AdviceMode -> WriteFunctionObj ev
mintWriteFunction = MkWriteFunctionObj

export writeSpec : WriteFunctionObj ev -> FnSpec ev
writeSpec (MkWriteFunctionObj sp _ _ _) = sp
export writeOwner : WriteFunctionObj ev -> SqlIdent
writeOwner (MkWriteFunctionObj _ o _ _) = roleIdent o
export writeOwnerRef : WriteFunctionObj ev -> RoleRef WriterRole
writeOwnerRef (MkWriteFunctionObj _ o _ _) = o
export writeCaller : WriteFunctionObj ev -> SqlIdent
writeCaller (MkWriteFunctionObj _ _ c _) = roleIdent c
export writeAdvice : WriteFunctionObj ev -> AdviceMode
writeAdvice (MkWriteFunctionObj _ _ _ a) = a

||| A write function carried to another evidence (PlPgSql.carrySpec): its owner and caller unchanged.
export
carryWriteFunction : (0 c : Carry a b) -> WriteFunctionObj a -> WriteFunctionObj b
carryWriteFunction c (MkWriteFunctionObj sp o r m) = MkWriteFunctionObj (carrySpec c sp) o r m


||| An MCP endpoint's SQL tool: a STABLE PL/pgSQL function of one text[] (the call's statements), SECURITY INVOKER, so
||| every statement it opens runs as its caller, the tool's psql login, which alone may call it. Its result is one row
||| per statement: its ordinal, its columns, the rows that fit the budget (a json array) and how many it left out.
export
mintCursor : (n : QualIdent) -> (budget : Nat) -> (0 positive : IsSucc budget) -> RoleRef PsqlLoginRole -> FunctionObj
mintCursor n b positive login =
  MkFunctionObj n [MkFnParam (spell (ParamName 0)) (TyArray (TyBuiltin TText))]
    (ResultTable (MkNonEmpty (MkCompositeField (spell (Variable 0)) (TyBuiltin TInt4))
                   [ MkCompositeField (spell (Variable 1)) (TyArray (TyBuiltin TText))
                   , MkCompositeField (spell (Variable 2)) (TyBuiltin TJson)
                   , MkCompositeField (spell (Variable 3)) (TyBuiltin TInt8) ]))
    Refl Stable Invoker (CursorSource b positive) [roleIdent login]

||| A stored relation's maintenance function (Plan.Catalogue's PlannedMaintenance): VOLATILE PL/pgSQL of its reached
||| keys' arrays, SECURITY DEFINER owned by the internals role (a stored relation is a fact of the installation, so its
||| maintenance reads every row of what its definition reads, whatever views its caller holds), returning nothing,
||| callable by exactly `writers`, the writer roles whose write functions call it. Whatever keys it is called with it
||| sets the table's rows at them to its definition's there, so no call of it can make the table state another fact.
export
mintMaintenance : (name : QualIdent) -> (ps : List FnParam) -> (0 _ : (length ps + 0 <= 100) = True)
               -> RoleRef InternalsRole -> (body : MaintainBody) -> (0 _ : body.own = length ps) -> (writers : List (RoleRef WriterRole))
               -> AdviceMode -> FunctionObj
mintMaintenance n ps fits owner body own ws advice =
  MkFunctionObj n ps ResultVoid fits Volatile (DefinerOwnedBy (roleIdent owner) advice) (MaintainSource body own) (map roleIdent ws)

||| A write's commit-time law judge: VOLATILE PL/pgSQL of the write body's parameters, SECURITY DEFINER owned by the internals
||| role (a law is a fact of the installation, so its probe reads every row it reads, whatever views the writer holds),
||| answering the violating keys' texts (text[]), callable by exactly `writers`, the writer roles of the write calling it.
||| It answers keys alone, which the write refuses with the law's SQLSTATE, so it reveals no more than the refusal does.
export
mintJudge : (name : QualIdent) -> (ps : List FnParam) -> (0 _ : (length ps + 0 <= 100) = True)
         -> RoleRef InternalsRole -> SelectStmt (length ps) -> Advice -> List1 SqlIdent -> (writers : List (RoleRef WriterRole))
         -> AdviceMode -> FunctionObj
mintJudge n ps fits owner v a ks ws advice =
  MkFunctionObj n ps (ResultType (TyArray (TyBuiltin TText))) fits Volatile (DefinerOwnedBy (roleIdent owner) advice) (JudgeSource v a ks) (map roleIdent ws)

||| A write's stored-relation maintenance call helper (`m__*`): VOLATILE PL/pgSQL of the body parameters the discovery
||| query reads, SECURITY DEFINER owned by the internals role (a stored relation is a fact of the installation, so its
||| affected-key discovery reads every row of every relation it touches under the internals role's `USING (true)`
||| policies, never under a writer's privileges or claim-scoped RLS), returning nothing, callable by exactly `writers`,
||| the writer roles of the write calling it.
export
mintMaintainCall : (name : QualIdent) -> (ps : List FnParam) -> (0 _ : (length ps + 0 <= 100) = True)
                -> RoleRef InternalsRole -> SelectStmt (length ps) -> Advice -> (writers : List (RoleRef WriterRole))
                -> AdviceMode -> FunctionObj
mintMaintainCall n ps fits owner q a ws advice =
  MkFunctionObj n ps ResultVoid fits Volatile (DefinerOwnedBy (roleIdent owner) advice) (MaintainCallSource q a) (map roleIdent ws)


||| A rank index's function's parameters: Insert's and Delete's a row's scope then order columns, Select's the scope's
||| then the position (from 0), Count's the scope's then its bound of the order's leading column, Apply's an array of each of those of the removed rows, then of the added rows.
export
rankParams : RankShape -> RankFn -> List FnParam
rankParams sh f = zipWith (\j, t => MkFnParam (spell (ParamName (cast j))) t) (placesBelow (length (types f))) (types f)
  where
    keyTypes : List SqlType
    keyTypes = map (.type) sh.scope ++ map (.type) (forget sh.order)
    types : RankFn -> List SqlType
    types RankInsert = keyTypes
    types RankDelete = keyTypes
    types (RankSelect _) = map (.type) sh.scope ++ [TyBuiltin TInt8]
    types (RankApply _ _) = map TyArray keyTypes ++ map TyArray keyTypes
    types (RankCount _) = map (.type) sh.scope ++ [(head sh.order).type]

||| A rank index's function's result: Select's the row at the position as its order's columns (`c_0` …, never a name
||| its body reads), none of the others'.
export
rankResult : RankShape -> RankFn -> FnResult
rankResult sh (RankSelect _) =
  case zipWith (\j, c => MkCompositeField (spell (FenceColumn (cast j))) c.type) (placesBelow (length (forget sh.order))) (forget sh.order) of
    (c :: more) => ResultTable (MkNonEmpty c more)
    [] => ResultVoid
rankResult _ (RankCount _) = ResultType (TyBuiltin TInt8)
rankResult _ _ = ResultVoid

||| A rank index's function (Sql.Rank), SECURITY DEFINER owned by the internals role, as a stored relation's
||| maintenance is (its node table is a fact of the installation, read and kept whatever its caller holds), callable
||| by `callers`: Insert, Delete and Apply VOLATILE, Select STABLE.
export
mintRank : (name : QualIdent) -> (sh : RankShape) -> (f : RankFn)
        -> (0 argsFit : (length (rankParams sh f) + outColumns (rankResult sh f) <= 100) = True)
        -> RoleRef InternalsRole -> (callers : List SqlIdent) -> AdviceMode -> FunctionObj
mintRank n sh f fits owner callers advice =
  MkFunctionObj n (rankParams sh f) (rankResult sh f) fits (volatility f) (DefinerOwnedBy (roleIdent owner) advice) (RankSource sh f) callers
  where
    volatility : RankFn -> Volatility
    volatility (RankSelect _) = Stable
    volatility (RankCount _) = Stable
    volatility _ = Volatile

||| A roster-bound policy reader helper (`pr__<hash>`): STABLE SQL of no argument returning boolean, SECURITY DEFINER
||| owned by PolicyReaderRole (NOLOGIN, NOINHERIT, NOBYPASSRLS, holding SELECT only on the roster columns its helpers
||| read), callable by exactly the single read or writer role whose policy invokes it.
export
mintPolicyReader : (name : QualIdent) -> RoleRef PolicyReaderRole -> SelectStmt 0
                -> (rosterTable : QualIdent) -> (rosterCols : List SqlIdent)
                -> (usageSchemas : List SqlIdent) -> (policyName : SqlIdent)
                -> (caller : SqlIdent) -> AdviceMode -> FunctionObj
mintPolicyReader n owner q tbl cols schemas polName caller advice =
  MkFunctionObj n [] (ResultType (TyBuiltin TBool)) Refl Stable (DefinerOwnedBy (roleIdent owner) advice)
    (PolicyReaderSource q tbl cols schemas polName) [caller]
