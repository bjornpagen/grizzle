||| The installed helpers: Scalar.Sql's calls to functions PostgreSQL has no expression for, each an IMMUTABLE SQL
||| function in the installation's internals schema. This module is the single source of each helper's definition
||| (`helperDefinition`) and of which helpers a registry function's SQL calls (`fnHelpers`, beside Scalar.Sql's
||| `scalarSql`, which emits each call through `help`). A helper with no definition here is never installed, so a term
||| calling one is refused where it is admitted (Logical.Computed), never emitted to fail at run time (42883).
module Grizzle.Scalar.Helpers

import Data.List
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

||| Each helper's definition.
export
helperDefinition : FixedObj -> HelperDefinition
helperDefinition HelperUtf8Bytes =
  Defined (MkHelperDef HelperUtf8Bytes [TyBuiltin TText] (TyBuiltin TBytea) (EFnCall (Catalog FnConvertTo) [EParam 0, utf8]))
helperDefinition HelperUtf8Text =
  Defined (MkHelperDef HelperUtf8Text [TyBuiltin TBytea] (TyBuiltin TText) (EFnCall (Catalog FnConvertFrom) [EParam 0, utf8]))
helperDefinition _ = Undefined

||| The helpers a registry function's SQL calls (Scalar.Sql's `help` sites for that function), in call order.
export
fnHelpers : ScalarFn -> List FixedObj
fnHelpers (FnText Utf16Length) = [HelperUtf16Length]
fnHelpers (FnText Collapse) = [HelperCollapse]
fnHelpers (FnText ResolveReference) = [HelperResolveReference]
fnHelpers (FnText CutBefore) = [HelperCutBefore]
fnHelpers (FnText CutFrom) = [HelperCutFrom]
fnHelpers (FnText IsXsdPattern) = [HelperIsXsdPattern]
fnHelpers (FnText Utf8Text) = [HelperUtf8Text]
fnHelpers (FnText Sha256Text) = [HelperUtf8Bytes]
fnHelpers (FnSet Union _) = [HelperSetUnion]
fnHelpers (FnSet Intersection _) = [HelperSetIntersection]
fnHelpers (FnSet Difference _) = [HelperSetDifference]
fnHelpers (FnRange Allen _) = [HelperAllen]
fnHelpers (FnTime Wall) = [HelperWall]
fnHelpers (FnTime PlusMillis) = [HelperPlusMillis]
fnHelpers (FnTime UtcHour) = [HelperUtcHour]
fnHelpers (FnFramedSha256 _) = [HelperFrame]
fnHelpers (FnShard _ _) = [HelperShardOf, HelperFrame]
fnHelpers _ = []

||| The helpers a function's SQL calls that no definition here installs.
export
undefinedHelpers : ScalarFn -> List FixedObj
undefinedHelpers f = filter (\h => case helperDefinition h of { Defined _ => False; Undefined => True }) (fnHelpers f)

||| A helper's qualified name in the installation's internals schema (Scalar.Sql's `help` calls it by this name).
export
helperName : SqlNames -> FixedObj -> QualIdent
helperName ns h = spellIn (InternalsSchema (root ns)) (Fixed h)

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

||| Every helper defined here: what an installation installs (each once, whether or not a term calls it).
export
helperObjects : List HelperDef
helperObjects = concatMap (\h => case helperDefinition h of { Defined d => [d]; Undefined => [] })
  [ HelperCollapse, HelperResolveReference, HelperIsXsdPattern, HelperUtf16Length, HelperCutBefore, HelperCutFrom
  , HelperAllen, HelperWall, HelperSetUnion, HelperSetIntersection, HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text
  , HelperFrame, HelperShardOf, HelperPlusMillis, HelperUtcHour ]
