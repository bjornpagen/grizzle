||| The installed helpers: Scalar.Sql's calls to functions PostgreSQL has no expression for, each an IMMUTABLE SQL
||| function in the installation's internals schema. This module is the one source of each helper's definition
||| (`helperDefinition`). Which helpers a registry function's SQL calls is read off Scalar.Sql's rendering
||| (`scalarRendered`, the one site a call is made at), so it is said once. A helper with no definition here is never
||| installed, so a term calling one is refused where it is admitted, never emitted to fail at run time (42883).
module Grizzle.Scalar.Helpers

import Data.List
import Data.Vect
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Sql

%default total

||| A helper's definition: its parameters' types (at most FUNC_MAX_ARGS, 100), its result type, and its body over
||| `$1 .. $n`, IMMUTABLE (PostgreSQL runs it in a generated column or an index expression only so).
public export
record HelperDef where
  constructor MkHelperDef
  helper : FixedObj
  {arity : Nat}
  params : Vect arity SqlType
  0 fits : (arity <= 100) = True
  result : SqlType
  body : SqlExpr arity NotNull

||| A helper Scalar.Sql calls: defined here, or not yet (a term calling it is refused).
public export
data HelperDefinition : Type where
  Defined : HelperDef -> HelperDefinition
  Undefined : HelperDefinition

-- The UTF-8 name every conversion uses: the installation's database encoding is UTF8 (core Types' hard assumption),
-- so convert_to and convert_from over it depend on no setting, and the helper is IMMUTABLE where pg_proc holds the
-- two STABLE.
utf8 : {0 ar : Nat} -> SqlExpr ar NotNull
utf8 = ELit (LitText (pgText "UTF8"))

||| Each fixed object's helper definition (Undefined for every fixed object that is no helper defined here).
export
helperDefinition : FixedObj -> HelperDefinition
helperDefinition HelperUtf8Bytes =
  Defined (MkHelperDef HelperUtf8Bytes [TyBuiltin TText] Refl (TyBuiltin TBytea) (EFnCall (Catalog FnConvertTo) [EParam 0, utf8]))
helperDefinition HelperUtf8Text =
  Defined (MkHelperDef HelperUtf8Text [TyBuiltin TBytea] Refl (TyBuiltin TText) (EFnCall (Catalog FnConvertFrom) [EParam 0, utf8]))
-- `t + ms * interval '1 millisecond'`: an interval of time alone (no days or months) moves an instant by the same
-- microseconds in every TimeZone, so the helper is IMMUTABLE as its contract states.
helperDefinition HelperPlusMillis =
  Defined (MkHelperDef HelperPlusMillis [TyBuiltin TTimestamptz, TyBuiltin TInt8] Refl (TyBuiltin TTimestamptz)
    (EBinOp OpAdd (EParam 0) (EBinOp OpMul (EParam 1) (ELit (LitTyped (TyBuiltin TInterval) (pgText "1 millisecond"))))))
-- The hour of an instant in UTC: date_part over the instant read at UTC (both IMMUTABLE), an integral double, cast.
helperDefinition HelperUtcHour =
  Defined (MkHelperDef HelperUtcHour [TyBuiltin TTimestamptz] Refl (TyBuiltin TInt4)
    (ECast (EFnCall (Catalog FnDatePart) [ELit (LitText (pgText "hour")), EFnCall (Catalog FnTimezone) [ELit (LitText (pgText "UTC")), EParam 0]])
      (TyBuiltin TInt4)))
helperDefinition _ = Undefined

-- A placeholder argument: what a function's SQL calls does not depend on its arguments.
placeholder : {0 ar : Nat} -> SqlExpr ar NotNull
placeholder = ELit (LitInt 0)

||| The helpers a registry function's SQL calls, in call order, read off its rendering.
export
fnHelpers : (ScalarFn r) -> List FixedObj
fnHelpers f = (scalarRendered {ar = 0} f (replicate (fnArity f) placeholder)).helpers

||| The helpers a function's SQL calls that no definition here installs.
export
undefinedHelpers : (ScalarFn r) -> List FixedObj
undefinedHelpers f = filter (\h => case helperDefinition h of { Defined _ => False; Undefined => True }) (fnHelpers f)

-- Parameters named from the i-th on.
namedFrom : Nat -> List SqlType -> List (SqlIdent, SqlType)
namedFrom _ [] = []
namedFrom i (t :: ts) = (spell (Variable (cast i)), t) :: namedFrom (S i) ts

vectList : Vect n a -> List a
vectList [] = []
vectList (x :: xs) = x :: vectList xs

toListLength : (v : Vect n a) -> length (vectList v) = n
toListLength [] = Refl
toListLength (_ :: xs) = cong S (toListLength xs)

namedFromLength : (i : Nat) -> (ts : List SqlType) -> length (namedFrom i ts) = length ts
namedFromLength _ [] = Refl
namedFromLength i (_ :: ts) = cong S (namedFromLength (S i) ts)

||| A helper's parameters, each named and typed (the body reads them positionally, `$1 .. $n`).
export
helperParams : HelperDef -> List (SqlIdent, SqlType)
helperParams d = namedFrom 0 (vectList d.params)

||| A helper has as many parameters as its definition's types.
export
helperParamsLength : (d : HelperDef) -> length (helperParams d) = d.arity
helperParamsLength d = trans (namedFromLength 0 (vectList d.params)) (toListLength d.params)

||| A helper's body as the one-row SELECT its SQL function returns.
export
helperSelect : (d : HelperDef) -> SelectStmt d.arity
helperSelect d =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr d.body DerivedLabel)) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset

||| The helpers an installation installs: each one the functions it applies call, defined here, once, in Name's order of
||| the fixed objects (`allFixed`). A function calling a helper no definition installs was refused where its term was
||| admitted (Check.Schema.Computed's admitTyped), so none is dropped here.
export
helpersOf : List (ScalarFn r) -> List HelperDef
helpersOf fs =
  let called = concatMap fnHelpers fs in
  concatMap (\h => if elem h called then (case helperDefinition h of { Defined d => [d]; Undefined => [] }) else []) allFixed
