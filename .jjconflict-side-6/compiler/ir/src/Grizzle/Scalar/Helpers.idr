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

||| A helper's definition: its parameters' types, its result type, and its body over `$1 .. $n`, IMMUTABLE (PostgreSQL
||| runs it in a generated column or an index expression only so).
public export
record HelperDef where
  constructor MkHelperDef
  helper : FixedObj
  params : List SqlType
  result : SqlType
  body : SqlExpr NotNull

||| A helper Scalar.Sql calls: defined here, or not yet (a term calling it is refused).
public export
data HelperDefinition : Type where
  Defined : HelperDef -> HelperDefinition
  Undefined : HelperDefinition

-- The UTF-8 name every conversion uses: the installation's database encoding is UTF8 (core Types' hard assumption),
-- so convert_to and convert_from over it depend on no setting, and the helper is IMMUTABLE where pg_proc holds the
-- two STABLE.
utf8 : SqlExpr NotNull
utf8 = ELit (LitText "UTF8" Refl)

||| Each fixed object's helper definition (Undefined for every fixed object that is no helper defined here).
export
helperDefinition : FixedObj -> HelperDefinition
helperDefinition HelperUtf8Bytes =
  Defined (MkHelperDef HelperUtf8Bytes [TyBuiltin TText] (TyBuiltin TBytea) (EFnCall (Catalog FnConvertTo) [EParam 0, utf8]))
helperDefinition HelperUtf8Text =
  Defined (MkHelperDef HelperUtf8Text [TyBuiltin TBytea] (TyBuiltin TText) (EFnCall (Catalog FnConvertFrom) [EParam 0, utf8]))
helperDefinition _ = Undefined

-- A placeholder argument: what a function's SQL calls does not depend on its arguments.
placeholder : SqlExpr NotNull
placeholder = ELit (LitInt 0)

||| The helpers a registry function's SQL calls, in call order, read off its rendering.
export
fnHelpers : ScalarFn -> List FixedObj
fnHelpers f = (scalarRendered f (replicate (fnArity f) placeholder)).helpers

||| The helpers a function's SQL calls that no definition here installs.
export
undefinedHelpers : ScalarFn -> List FixedObj
undefinedHelpers f = filter (\h => case helperDefinition h of { Defined _ => False; Undefined => True }) (fnHelpers f)

||| A helper's parameters, each named and typed (the body reads them positionally, `$1 .. $n`).
export
helperParams : HelperDef -> List (SqlIdent, SqlType)
helperParams d = map (\(i, t) => (spell (Variable (cast i)), t)) (zip [0 .. length d.params] d.params)

||| A helper's body as the one-row SELECT its SQL function returns.
export
helperSelect : HelperDef -> SelectStmt
helperSelect d =
  MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr d.body DerivedLabel)) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset NoRowLock

||| Every helper defined here, in Name's order of the fixed objects (`allFixed`): what an installation installs, each
||| once.
export
helperObjects : List HelperDef
helperObjects = concatMap (\h => case helperDefinition h of { Defined d => [d]; Undefined => [] }) allFixed
