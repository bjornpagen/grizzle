<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The installed helpers: Scalar.Sql's calls to functions PostgreSQL has no expression for, each an IMMUTABLE SQL
||| function in the installation's internals schema. This module is the one source of each helper's definition
||| (`helperDefinition`). Which helpers a registry function's SQL calls is read off Scalar.Sql's rendering
||| (`scalarRendered`, the one site a call is made at), so it is said once. A helper with no definition here is never
||| installed, so a term calling one is refused where it is admitted, never emitted to fail at run time (42883).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The installed helpers: Scalar.Sql's calls to functions PostgreSQL states no inline expression of, each an IMMUTABLE
||| SQL function in the installation's internals schema. This module is the one source of each helper's definition
||| (`helperDefinition`), total over Name's closed `Helper`: every helper a rendering can call is defined, so every term
||| the registry types is installed whole and none fails at run time for want of a function (42883). Which helpers a
||| registry function's SQL calls is read off Scalar.Sql's rendering (`scalarRendered`, the one site a call is made at),
||| so it is said once.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

||| A helper's definition: its parameters' types (at most FUNC_MAX_ARGS, 100), its result type, and its body over
||| `$1 .. $n`, IMMUTABLE (PostgreSQL runs it in a generated column or an index expression only so).
public export
record HelperDef where
  constructor MkHelperDef
  helper : FixedObj
  params : List SqlType
  0 fits : (length params <= 100) = True
  result : SqlType
  body : SqlExpr NotNull

||| A helper Scalar.Sql calls: defined here, or not yet (a term calling it is refused).
public export
data HelperDefinition : Type where
  Defined : HelperDef -> HelperDefinition
  Undefined : HelperDefinition
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Scalar.Helpers.Uri
import Grizzle.Scalar.Helpers.Xsd

%default total

||| A helper's definition: its parameters' types (at most FUNC_MAX_ARGS, 100), its result type, and its body, a SELECT
||| of one column and one row over `$1 .. $n`, IMMUTABLE (PostgreSQL runs it in a generated column or an index
||| expression only so) and reading no setting of the session.
public export
record HelperDef where
  constructor MkHelperDef
  helper : Helper
  {arity : Nat}
  params : Vect arity SqlType
  0 fits : (arity <= 100) = True
  result : SqlType
  body : SelectStmt arity

-- The one-row SELECT of an expression, with no FROM.
selectOf : {0 ar : Nat} -> SqlExpr ar NotNull -> SelectStmt ar
selectOf e =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr e DerivedLabel)) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset

-- A SELECT of one expression over FROM items and a WHERE, ordered.
selectFrom : {0 ar : Nat} -> SqlExpr ar NotNull -> List (FromItem ar) -> WhereClause ar -> List (OrderItem ar) -> SelectStmt ar
selectFrom e from w order =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr e DerivedLabel)) from w [] NoHaving))
    order NoLimit NoOffset

cat : {0 ar : Nat} -> CatalogFn -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
cat f = EFnCall (Catalog f)

int : {0 ar : Nat} -> Integer -> SqlExpr ar NotNull
int n = ELit (LitInt n)

text : {0 ar : Nat} -> (s : String) -> {auto 0 ok : hasNul s = False} -> SqlExpr ar NotNull
text s = ELit (LitText (pgText s))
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

-- The UTF-8 name every conversion uses: the installation's database encoding is UTF8 (core Types' hard assumption),
-- so convert_to and convert_from over it depend on no setting, and the helper is IMMUTABLE where pg_proc holds the
-- two STABLE.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
utf8 : SqlExpr NotNull
utf8 = ELit (LitText "UTF8" Refl)

||| Each fixed object's helper definition (Undefined for every fixed object that is no helper defined here).
export
helperDefinition : FixedObj -> HelperDefinition
helperDefinition HelperUtf8Bytes =
  Defined (MkHelperDef HelperUtf8Bytes [TyBuiltin TText] Refl (TyBuiltin TBytea) (EFnCall (Catalog FnConvertTo) [EParam 0, utf8]))
helperDefinition HelperUtf8Text =
  Defined (MkHelperDef HelperUtf8Text [TyBuiltin TBytea] Refl (TyBuiltin TText) (EFnCall (Catalog FnConvertFrom) [EParam 0, utf8]))
helperDefinition _ = Undefined

-- A placeholder argument: what a function's SQL calls does not depend on its arguments.
placeholder : SqlExpr NotNull
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
utf8 : {0 ar : Nat} -> SqlExpr ar NotNull
utf8 = text "UTF8"

-- The first helper parameter, then the second.
p1 : {0 ar : Nat} -> SqlExpr (S ar) NotNull
p1 = EParam FZ

p2 : {0 ar : Nat} -> SqlExpr (S (S ar)) NotNull
p2 = EParam (FS FZ)

int2s : SqlType
int2s = TyArray (TyBuiltin TInt2)

-- The local alias and column a body's FROM item is read through.
item : SqlIdent
item = spell (Fixed LocalA)

column : SqlIdent
column = spell (Fixed LocalX)

-- The place of the first character of `$1` among the characters of `$2` (strpos and substr count code points),
-- past `$1`'s last character where it holds none, `$2` holding none among them too: the least strpos over each
-- character of `$2` that `$1` holds, the aggregate's one row whatever the series holds.
cutAt : SqlExpr 2 NotNull
cutAt =
  let found = cat FnStrpos [p1, cat FnSubstr [p2, ECol item column, int 1]] in
  ECoalesce (EAggNullable (AggUnary AggMin AggAll found [])) (EBinOp OpAdd (cat FnCharLength [p1]) (int 1))

-- A cut of `$1` at cutAt: its characters before it, or from it on.
cutSelect : (SqlExpr 2 NotNull -> SqlExpr 2 NotNull) -> SelectStmt 2
cutSelect cut =
  let found = cat FnStrpos [p1, cat FnSubstr [p2, ECol item column, int 1]] in
  selectFrom (cut cutAt) [FromRowsFrom (singleton (SrfSeries, column)) [int 1, cat FnCharLength [p2]] item]
    (WhereExpr (singleton (Holds (EBinOp OpGt found (int 0))))) []

-- A set's elements (an enumeration's codes, int2) that `keep` keeps, each once, ascending: the canonical set.
setSelect : SqlExpr 2 NotNull -> (SqlExpr 2 NotNull -> WhereClause 2) -> SelectStmt 2
setSelect elems keep =
  let x = ECol item column in
  selectOf (EArraySubquery
    (MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (singleton (SelectExpr x DerivedLabel))
                                   [FromUnnest (singleton elems) item (FnCols [column])] (keep x) [] NoHaving))
       [MkOrderItem x SortAsc] NoLimit NoOffset))

-- A 4-byte slice of the digest `$2` from byte `from`, as the unsigned int8 its bytes are, big-endian (the
-- bytea-to-int8 cast reads fewer than eight bytes as the low ones).
word : Integer -> SqlExpr 2 NotNull
word from = ECast (cat FnSubstr [p2, int from, int 4]) (TyBuiltin TInt8)

||| Each helper's definition.
export
helperDefinition : Helper -> HelperDef
helperDefinition HelperUtf8Bytes =
  MkHelperDef HelperUtf8Bytes [TyBuiltin TText] Refl (TyBuiltin TBytea) (selectOf (cat FnConvertTo [p1, utf8]))
helperDefinition HelperUtf8Text =
  MkHelperDef HelperUtf8Text [TyBuiltin TBytea] Refl (TyBuiltin TText) (selectOf (cat FnConvertFrom [p1, utf8]))
-- `t + ms * interval '1 millisecond'`: an interval of time alone (no days or months) moves an instant by the same
-- microseconds in every TimeZone, so the helper is IMMUTABLE as its contract states.
helperDefinition HelperPlusMillis =
  MkHelperDef HelperPlusMillis [TyBuiltin TTimestamptz, TyBuiltin TInt8] Refl (TyBuiltin TTimestamptz)
    (selectOf (EBinOp OpAdd p1 (EBinOp OpMul p2 (ELit (LitTyped (TyBuiltin TInterval) (pgText "1 millisecond"))))))
-- The hour of an instant in UTC: date_part over the instant read at UTC (both IMMUTABLE), an integral double, cast.
helperDefinition HelperUtcHour =
  MkHelperDef HelperUtcHour [TyBuiltin TTimestamptz] Refl (TyBuiltin TInt4)
    (selectOf (ECast (cat FnDatePart [text "hour", cat FnTimezone [text "UTC", p1]]) (TyBuiltin TInt4)))
-- Text.cutBefore(t, chars): `t` before its first character among `chars`, all of it where it holds none.
helperDefinition HelperCutBefore =
  MkHelperDef HelperCutBefore [TyBuiltin TText, TyBuiltin TText] Refl (TyBuiltin TText)
    (cutSelect (\at => cat FnSubstr [p1, int 1, EBinOp OpSub at (int 1)]))
-- Text.cutFrom(t, chars): `t` from that character on, the empty text where it holds none, so
-- cutBefore(t, c) || cutFrom(t, c) = t.
helperDefinition HelperCutFrom =
  MkHelperDef HelperCutFrom [TyBuiltin TText, TyBuiltin TText] Refl (TyBuiltin TText)
    (cutSelect (\at => cat FnSubstr [p1, at]))
-- A set is its enumeration's codes, each once, ascending; the operations answer that form over any arrays of codes.
helperDefinition HelperSetUnion =
  MkHelperDef HelperSetUnion [int2s, int2s] Refl int2s (setSelect (EBinOp OpConcat p1 p2) (const NoWhere))
helperDefinition HelperSetIntersection =
  MkHelperDef HelperSetIntersection [int2s, int2s] Refl int2s
    (setSelect p1 (\x => WhereExpr (singleton (Holds (EEqAny x p2)))))
helperDefinition HelperSetDifference =
  MkHelperDef HelperSetDifference [int2s, int2s] Refl int2s
    (setSelect p1 (\x => WhereExpr (singleton (Holds (EUnOp OpNot (EEqAny x p2))))))
-- shard(count, digest): the digest's first eight bytes, big-endian and unsigned, modulo count, as two 32-bit words so
-- every product stays within int8: (hi * 2^32 + lo) mod n = ((hi mod n) * (2^32 mod n) + lo) mod n, each factor
-- below 2^31 (count is at most 2147483647).
helperDefinition HelperShardOf =
  let n = ECast p1 (TyBuiltin TInt8) in
  MkHelperDef HelperShardOf [TyBuiltin TInt4, TyBuiltin TBytea] Refl (TyBuiltin TInt4)
    (selectOf (ECast (EBinOp OpMod (EBinOp OpAdd (EBinOp OpMul (EBinOp OpMod (word 1) n) (EBinOp OpMod (int 4294967296) n))
                                                 (word 5)) n)
                     (TyBuiltin TInt4)))
-- RFC 3986 resolution of a reference against a base (Scalar.Helpers.Uri)
helperDefinition HelperResolveReference =
  MkHelperDef HelperResolveReference [TyBuiltin TText, TyBuiltin TText] Refl (TyBuiltin TText) resolveReferenceBody
-- whether a text is a string of XML Schema 1.0's regExp production (Scalar.Helpers.Xsd)
helperDefinition HelperIsXsdPattern =
  MkHelperDef HelperIsXsdPattern [TyBuiltin TText] Refl (TyBuiltin TBool) xsdPatternBody

-- A placeholder argument: what a function's SQL calls does not depend on its arguments.
placeholder : {0 ar : Nat} -> SqlExpr ar NotNull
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
placeholder = ELit (LitInt 0)

||| The helpers a registry function's SQL calls, in call order, read off its rendering.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnHelpers : ScalarFn -> List FixedObj
fnHelpers f = (scalarRendered f (replicate (fnArity f) placeholder)).helpers

||| The helpers a function's SQL calls that no definition here installs.
export
undefinedHelpers : ScalarFn -> List FixedObj
undefinedHelpers f = filter (\h => case helperDefinition h of { Defined _ => False; Undefined => True }) (fnHelpers f)
=======
fnHelpers : (ScalarFn r) -> List Helper
fnHelpers f = (scalarRendered {ar = 0} f (replicate (fnArity f) placeholder)).helpers
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fnHelpers : (ScalarFn r) -> List Helper
fnHelpers f = (scalarRendered {ar = 0} f (replicate (fnArity f) placeholder)).helpers
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fnHelpers : (ScalarFn r) -> List Helper
fnHelpers f = (scalarRendered {ar = 0} f (replicate (fnArity f) placeholder)).helpers
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fnHelpers : (ScalarFn r) -> List Helper
fnHelpers f = (scalarRendered {ar = 0} f (replicate (fnArity f) placeholder)).helpers
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Parameters named from the i-th on.
namedFrom : Nat -> List SqlType -> List (SqlIdent, SqlType)
namedFrom _ [] = []
namedFrom i (t :: ts) = (spell (Variable (cast i)), t) :: namedFrom (S i) ts

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
vectList : Vect n a -> List a
vectList [] = []
vectList (x :: xs) = x :: vectList xs

toListLength : (v : Vect n a) -> length (vectList v) = n
toListLength [] = Refl
toListLength (_ :: xs) = cong S (toListLength xs)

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
namedFromLength : (i : Nat) -> (ts : List SqlType) -> length (namedFrom i ts) = length ts
namedFromLength _ [] = Refl
namedFromLength i (_ :: ts) = cong S (namedFromLength (S i) ts)

||| A helper's parameters, each named and typed (the body reads them positionally, `$1 .. $n`).
export
helperParams : HelperDef -> List (SqlIdent, SqlType)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
helperParams d = namedFrom 0 d.params

||| A helper has as many parameters as its definition's types.
export
helperParamsLength : (d : HelperDef) -> length (helperParams d) = length d.params
helperParamsLength d = namedFromLength 0 d.params

||| A helper's body as the one-row SELECT its SQL function returns.
export
helperSelect : HelperDef -> SelectStmt
helperSelect d =
  MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (singleton (SelectExpr d.body DerivedLabel)) [] NoWhere [] NoHaving))
    [] NoLimit NoOffset NoRowLock

||| The helpers an installation installs: each one the functions it applies call, defined here, once, in Name's order of
||| the fixed objects (`allFixed`). A function calling a helper no definition installs was refused where its term was
||| admitted (Check.Schema.Computed's admitTyped), so none is dropped here.
export
helpersOf : List ScalarFn -> List HelperDef
helpersOf fs =
  let called = concatMap fnHelpers fs in
  concatMap (\h => if elem h called then (case helperDefinition h of { Defined d => [d]; Undefined => [] }) else []) allFixed
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
helperParams d = namedFrom 0 (vectList d.params)

||| A helper has as many parameters as its definition's types.
export
helperParamsLength : (d : HelperDef) -> length (helperParams d) = d.arity
helperParamsLength d = trans (namedFromLength 0 (vectList d.params)) (toListLength d.params)

||| A helper's body, the one-row SELECT its SQL function returns.
export
helperSelect : (d : HelperDef) -> SelectStmt d.arity
helperSelect d = d.body

||| The helpers an installation installs: each one the functions it applies call, defined here, once, in Name's order of
||| the helpers (`allHelpers`). A function calling a helper no definition installs was refused where its term was
||| every one defined (helperDefinition is total).
export
helpersOf : List (ScalarFn r) -> List HelperDef
helpersOf fs =
  let called = concatMap fnHelpers fs in
  concatMap (\h => if elem h called then [helperDefinition h] else []) allHelpers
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
