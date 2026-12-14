module Grizzle.Scalar.Sql

import Data.Vect
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Scalar.Registry
import Grizzle.Sql.Ast

%default total

-- How each scalar function prints: a NOT NULL SQL expression of NOT NULL arguments, given the function's
-- preconditions (Scalar.Registry), which the checker has discharged. Where PostgreSQL has no expression of the
-- meaning, the function calls an installed helper in the internals schema (Ddl creates them; C.UTF-8 and the
-- fixed regconfig keep every one IMMUTABLE).

||| How the printer names what the schema declares: the installation's root (whose internals schema holds the
||| helpers, Name's `Fixed Helper…`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
||| of), and the installation's types (refinement, sum, enumerated and set types) by their semantic names, which the
||| pipeline spells from its checked catalogue.
public export
record SqlNames where
  constructor MkSqlNames
  root : RootName
  namedType : QualName -> QualIdent

rangeTypeOf : ScalarTy -> BuiltinType
rangeTypeOf TyInt4 = TInt4Range
rangeTypeOf TyDate = TDateRange
rangeTypeOf TyTimestamp = TTstzRange
rangeTypeOf (TyNumeric _) = TNumRange
rangeTypeOf _ = TInt8Range

||| A scalar type as SQL spells it.
export
sqlTypeOf : SqlNames -> ScalarTy -> SqlType
sqlTypeOf _ TyBool = TyBuiltin TBool
sqlTypeOf _ TyInt2 = TyBuiltin TInt2
sqlTypeOf _ TyInt4 = TyBuiltin TInt4
sqlTypeOf _ TyInt8 = TyBuiltin TInt8
sqlTypeOf _ TyNatural = TyBuiltin TInt8
sqlTypeOf _ TyFloat4 = TyBuiltin TFloat4
sqlTypeOf _ TyFloat8 = TyBuiltin TFloat8
sqlTypeOf _ TyMoney = TyBuiltin TMoney
sqlTypeOf _ TyDate = TyBuiltin TDate
sqlTypeOf _ TyTimestamp = TyBuiltin TTimestamptz
sqlTypeOf _ TyUuid = TyBuiltin TUuid
sqlTypeOf _ TyBytea = TyBuiltin TBytea
sqlTypeOf _ TySha256 = TyBuiltin TBytea
sqlTypeOf _ TyInet = TyBuiltin TInet
sqlTypeOf _ TyCidr = TyBuiltin TCidr
sqlTypeOf _ (TyNumeric NumericAny) = TyBuiltin TNumeric
sqlTypeOf _ (TyNumeric NumericIntegral) = TyBuiltin TNumeric
sqlTypeOf _ (TyNumeric (NumericFixed p s)) = TyNumeric p s
sqlTypeOf _ TyText = TyBuiltin TText
sqlTypeOf _ (TyRange t) = TyBuiltin (rangeTypeOf t)
sqlTypeOf _ (TyVector d) = TyVector d
sqlTypeOf _ (TySearch _) = TyBuiltin TTsvector
sqlTypeOf ns (TyRefinement q) = TyNamed (namedType ns q)
sqlTypeOf ns (TySum q) = TyNamed (namedType ns q)
sqlTypeOf ns (TyEnum q _) = TyNamed (namedType ns q)
sqlTypeOf ns (TySet q) = TyArray (TyNamed (namedType ns q))

cat : CatalogFn -> List (SqlExpr NotNull) -> SqlExpr NotNull
cat f = EFnCall (Catalog f)

help : SqlNames -> FixedObj -> List (SqlExpr NotNull) -> SqlExpr NotNull
help ns h = EFnCall (Installed (spellIn (InternalsSchema (root ns)) (Fixed h)))

-- sha256 of the arguments' frames in order (frame: the installed IMMUTABLE helper over one argument's canonical
-- text under the fixed DateStyle (ISO, YMD), IntervalStyle (postgres), TimeZone (UTC), extra_float_digits (1) and
-- bytea_output (hex) the helper pins, so a digest never depends on a session's settings
-- states: its byte length as int8send, then its UTF-8 bytes).
framedDigest : SqlNames -> SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
framedDigest ns a as = cat FnSha256 [go (frame a) as]
  where
    frame : SqlExpr NotNull -> SqlExpr NotNull
    frame x = help ns HelperFrame [x]

    go : SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
    go acc [] = acc
    go acc (x :: xs) = go (EBinOp OpConcat acc (frame x)) xs

text : (s : String) -> {auto 0 noNul : hasNul s = False} -> SqlExpr NotNull
text s = ELit (LitText s noNul)

int : Integer -> SqlExpr NotNull
int n = ELit (LitInt n)

regconfig : SearchConfig -> SqlExpr NotNull
regconfig SearchSimple = ELit (LitTyped (TyBuiltin TRegconfig) "simple" Refl)
regconfig SearchEnglish = ELit (LitTyped (TyBuiltin TRegconfig) "english" Refl)

epoch : SqlExpr NotNull
epoch = ELit (LitTyped (TyBuiltin TDate) "1970-01-01" Refl)

isIntegralTy : ScalarTy -> Bool
isIntegralTy TyInt2 = True
isIntegralTy TyInt4 = True
isIntegralTy TyInt8 = True
isIntegralTy TyNatural = True
isIntegralTy _ = False

cmpOp : CmpOp -> BinOp
cmpOp CmpEq = OpEq
cmpOp CmpNe = OpNeq
cmpOp CmpLt = OpLt
cmpOp CmpLe = OpLte
cmpOp CmpGt = OpGt
cmpOp CmpGe = OpGte

arithSql : SqlNames -> (op : ArithOp) -> ScalarTy -> Vect (arithArity op) (SqlExpr NotNull) -> SqlExpr NotNull
arithSql _ Add _ [a, b] = EBinOp OpAdd a b
arithSql _ Sub _ [a, b] = EBinOp OpSub a b
arithSql _ Mul _ [a, b] = EBinOp OpMul a b
arithSql _ Div _ [a, b] = EBinOp OpDiv a b
arithSql _ Mod _ [a, b] = EBinOp OpMod a b
arithSql _ Neg _ [a] = EUnOp OpNeg a
-- integer division truncating toward zero, as int8: `/` on integers, `div` on numeric
arithSql _ Quot t [a, b] =
  if isIntegralTy t then ECast (EBinOp OpDiv a b) (TyBuiltin TInt8) else ECast (cat FnDiv [a, b]) (TyBuiltin TInt8)
arithSql _ Abs _ [a] = cat FnAbs [a]
arithSql _ Sign _ [a] = cat FnSign [a]
arithSql _ Round _ [a, s] = cat FnRound [a, s]
arithSql _ Trunc _ [a, s] = cat FnTrunc [a, s]
arithSql _ Ceil _ [a] = cat FnCeil [a]
arithSql _ Floor _ [a] = cat FnFloor [a]
arithSql _ Gcd _ [a, b] = cat FnGcd [a, b]
arithSql _ Lcm _ [a, b] = cat FnLcm [a, b]
-- power answers float8 or numeric; the result is cast back to the operands' type
arithSql ns Power t [a, b] = ECast (cat FnPower [a, b]) (sqlTypeOf ns t)
arithSql _ Sqrt _ [a] = cat FnSqrt [a]
arithSql _ WidthBucket _ [a, lo, hi, n] = cat FnWidthBucket [a, lo, hi, n]
arithSql _ MinScale _ [a] = cat FnMinScale [a]

lowerAsciiFrom : String
lowerAsciiFrom = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

lowerAsciiTo : String
lowerAsciiTo = "abcdefghijklmnopqrstuvwxyz"

textSql : SqlNames -> (op : TextOp) -> Vect (textArity op) (SqlExpr NotNull) -> SqlExpr NotNull
textSql _ CharLength [a] = cat FnCharLength [a]
textSql _ OctetLength [a] = cat FnOctetLength [a]
textSql ns Utf16Length [a] = help ns HelperUtf16Length [a]
textSql _ Concat [a, b] = EBinOp OpConcat a b
textSql _ StartsWith [a, b] = cat FnStartsWith [a, b]
textSql _ EndsWith [a, b] = EBinOp OpEq (cat FnRight [a, cat FnCharLength [b]]) b
textSql _ Contains [a, b] = EBinOp OpGt (cat FnStrpos [a, b]) (int 0)
textSql _ Matches [a, p] = EBinOp OpRegexMatch a p
textSql _ Translate [a, f, t] = cat FnTranslate [a, f, t]
textSql _ LowerAscii [a] = cat FnTranslate [a, text lowerAsciiFrom, text lowerAsciiTo]
textSql _ Lowercase [a] = cat FnLower [a]
textSql ns Collapse [a] = help ns HelperCollapse [a]
textSql ns ResolveReference [a, b] = help ns HelperResolveReference [a, b]
textSql ns CutBefore [a, b] = help ns HelperCutBefore [a, b]
textSql ns CutFrom [a, b] = help ns HelperCutFrom [a, b]
textSql _ Trim [a] = cat FnBtrim [a]
textSql _ Replace [a, f, t] = cat FnReplace [a, f, t]
textSql ns IsXsdPattern [a] = help ns HelperIsXsdPattern [a]
textSql _ ParseFloat8 [a] = ECast a (TyBuiltin TFloat8)
textSql _ ParseNumeric [a] = ECast a (TyBuiltin TNumeric)
-- convert_from and convert_to are STABLE in pg_proc; the installed helpers are IMMUTABLE over the database's fixed
-- UTF8 encoding, so a generated digest column can use them.
textSql ns Utf8Text [a] = help ns HelperUtf8Text [a]
textSql _ FromBase64 [a] = cat FnDecode [a, text "base64"]
textSql ns Sha256Text [a] = cat FnSha256 [help ns HelperUtf8Bytes [a]]
textSql _ Sha256Bytes [a] = cat FnSha256 [a]

searchSql : (op : SearchOp) -> SearchConfig -> Vect (searchArity op) (SqlExpr NotNull) -> SqlExpr NotNull
searchSql TextDocument c [a] = cat FnToTsvector [regconfig c, a]
searchSql WebsearchMatches c [d, q] = EBinOp OpTsMatch d (cat FnWebsearchToTsquery [regconfig c, q])
searchSql PlainMatches c [d, q] = EBinOp OpTsMatch d (cat FnPlainToTsquery [regconfig c, q])
searchSql WebsearchRank c [d, q] = cat FnTsRank [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRank c [d, q] = cat FnTsRank [d, cat FnPlainToTsquery [regconfig c, q]]
searchSql WebsearchRankCd c [d, q] = cat FnTsRankCd [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRankCd c [d, q] = cat FnTsRankCd [d, cat FnPlainToTsquery [regconfig c, q]]

setSql : SqlNames -> (op : SetOp) -> Vect (setArity op) (SqlExpr NotNull) -> SqlExpr NotNull
setSql ns Union [a, b] = help ns HelperSetUnion [a, b]
setSql ns Intersection [a, b] = help ns HelperSetIntersection [a, b]
setSql ns Difference [a, b] = help ns HelperSetDifference [a, b]
setSql _ Cardinality [a] = cat FnCardinality [a]
setSql _ Subset [a, b] = EBinOp OpContainedBy a b
setSql _ Disjoint [a, b] = EUnOp OpNot (EBinOp OpOverlaps a b)

netOp : NetOp -> BinOp
netOp NetWithin = OpInetSubEq
netOp NetStrictlyWithin = OpStrictLeft
netOp NetContains = OpInetSupEq
netOp NetStrictlyContains = OpStrictRight
netOp NetOverlaps = OpOverlaps

rangeSql : SqlNames -> (op : RangeOp) -> Vect (rangeArity op) (SqlExpr NotNull) -> SqlExpr NotNull
rangeSql _ Lower [r] = cat FnLowerBound [r]
rangeSql _ Upper [r] = cat FnUpperBound [r]
rangeSql _ Width [r] = EBinOp OpSub (cat FnUpperBound [r]) (cat FnLowerBound [r])
rangeSql _ PointIn [p, r] = EBinOp OpContains r p
rangeSql ns Allen [a, mask, b] = help ns HelperAllen [a, mask, b]

||| The SQL of a function applied to its arguments.
export
scalarSql : SqlNames -> (f : ScalarFn) -> Vect (fnArity f) (SqlExpr NotNull) -> SqlExpr NotNull
scalarSql _ (FnCompare op _) [a, b] = EBinOp (cmpOp op) a b
scalarSql _ (FnLeast _) [a, b] = cat FnLeast [a, b]
scalarSql _ (FnGreatest _) [a, b] = cat FnGreatest [a, b]
scalarSql ns (FnArith op t) args = arithSql ns op t args
scalarSql ns (FnText op) args = textSql ns op args
scalarSql _ (FnSearch op c) args = searchSql op c args
scalarSql ns (FnSet op _) args = setSql ns op args
scalarSql ns (FnSingleton q _) [x] = EArray (TyNamed (namedType ns q)) [x]
scalarSql _ (FnNet op _ _) [a, b] = EBinOp (netOp op) a b
scalarSql ns (FnRange op _) args = rangeSql ns op args
scalarSql ns (FnTime Wall) [a] = help ns HelperWall [a]
scalarSql _ (FnTime EpochDay) [a] = EBinOp OpSub a epoch
scalarSql _ (FnTime DateOfEpochDay) [a] = EBinOp OpAdd epoch a
scalarSql ns (FnTime PlusMillis) [a, b] = help ns HelperPlusMillis [a, b]
scalarSql ns (FnTime UtcHour) [a] = help ns HelperUtcHour [a]
scalarSql _ FnFloatBits [a] = cat FnFloat8Send [a]
scalarSql _ (FnCosineDistance _) [a, b] = EBinOp OpCosineDistance a b
scalarSql ns (FnCast _ to) [a] = ECast a (sqlTypeOf ns to)
scalarSql ns (FnFramedSha256 (_ ::: _)) (a :: as) = framedDigest ns a (toList as)
-- timezone(zone, t) is the zone's wall clock (a timestamp without zone); timezone('UTC', that) reads it as an instant.
-- The zone is passed as its text, so the step costs O(1) per row (no lookup).
scalarSql _ (FnWallIn _) [t, z] = cat FnTimezone [text "UTC", cat FnTimezone [z, t]]
scalarSql ns (FnShard n (_ ::: _)) (a :: as) =
  help ns HelperShardOf [ELit (LitInt (cast n)), framedDigest ns a (toList as)]
