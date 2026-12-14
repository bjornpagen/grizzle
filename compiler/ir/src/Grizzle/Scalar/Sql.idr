module Grizzle.Scalar.Sql

import Data.Vect
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Scalar.Registry
import Grizzle.Sql.Ast
import Grizzle.Scalar.Send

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
  ||| A handle's live code in its enumerated type (Grizzle.Check.Codebook, gaps left by retired codes kept), the
  ||| value a literal of the enumeration is printed as; a handle no live code holds is missing.
  enumCode : QualName -> String -> Lookup Nat

||| A range base's built-in range type, the one SQL type of a range: every statement's and its column's DDL.
export
rangeBuiltin : RangeBase -> BuiltinType
rangeBuiltin RangeInt4 = TInt4Range
rangeBuiltin RangeInt8 = TInt8Range
rangeBuiltin RangeNumeric = TNumRange
rangeBuiltin RangeDate = TDateRange
rangeBuiltin RangeTimestamp = TTstzRange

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
sqlTypeOf _ (TyNumeric (NumericFixed p s _)) = TyNumeric p s
sqlTypeOf _ TyText = TyBuiltin TText
sqlTypeOf _ (TyRange o) = TyBuiltin (rangeBuiltin (rangeBaseOf o))
sqlTypeOf _ (TyVector d _) = TyVector d
sqlTypeOf _ (TySearch _) = TyBuiltin TTsvector
sqlTypeOf ns (TyRefinement q) = TyNamed (namedType ns q)
sqlTypeOf ns (TySum q) = TyNamed (namedType ns q)
sqlTypeOf ns (TyEnum q _) = TyNamed (namedType ns q)
sqlTypeOf ns (TySet q) = TyArray (TyNamed (namedType ns q))

cat : {0 ar : Nat} -> CatalogFn -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
cat f = EFnCall (Catalog f)

||| A function's SQL as Scalar.Sql renders it: the installed helpers it calls (each `help` site, in call order) and the
||| expression under an installation's names. The helpers are the rendering's own, read off the one statement that
||| emits the calls, so what a function calls is said once (Scalar.Helpers' `fnHelpers` reads it here).
public export
record Rendered (ar : Nat) where
  constructor MkRendered
  helpers : List FixedObj
  render : SqlNames -> SqlExpr ar NotNull

-- An expression that calls no helper.
done : {0 ar : Nat} -> SqlExpr ar NotNull -> Rendered ar
done e = MkRendered [] (const e)

-- An expression that calls no helper and reads the installation's names.
named : {0 ar : Nat} -> (SqlNames -> SqlExpr ar NotNull) -> Rendered ar
named = MkRendered []

-- A rendered expression inside another that calls no helper.
around : {0 ar : Nat} -> (SqlExpr ar NotNull -> SqlExpr ar NotNull) -> Rendered ar -> Rendered ar
around f (MkRendered hs r) = MkRendered hs (\ns => f (r ns))

||| An installed helper's name in the internals schema of an installation.
export
helperName : SqlNames -> FixedObj -> QualIdent
helperName ns h = spellIn (InternalsSchema (root ns)) (Fixed h)

-- A call of an installed helper on rendered arguments: the one site a helper call is made at.
helpOver : {0 ar : Nat} -> FixedObj -> List (Rendered ar) -> Rendered ar
helpOver h as = MkRendered (h :: concatMap (.helpers) as) (\ns => EFnCall (Installed (Named (helperName ns h))) (map (\a => a.render ns) as))

-- A call of an installed helper on plain arguments.
help : {0 ar : Nat} -> FixedObj -> List (SqlExpr ar NotNull) -> Rendered ar
help h as = helpOver h (map done as)

-- One argument's frame: its binary form's byte length as an 8-byte big-endian word, then the form (Scalar.Send), the
-- framing packages/text's `framed` writes, so a digest computed by grizzle's SQL and one computed by TypeScript over
-- the same values agree byte for byte. Every form is IMMUTABLE and independent of the session's settings, so a
-- generated column or an index over a digest is honest; text reaches its UTF-8 bytes through the installed helper.
frameOf : {0 ar : Nat} -> (SendTy, SqlExpr ar NotNull) -> Rendered ar
frameOf (t, x) = around (\b => EBinOp OpConcat (cat FnInt8Send [ECast (cat FnOctetLength [b]) (TyBuiltin TInt8)]) b) (bytesOf (sendForm t x))
  where
    bytesOf : SendBytes ar -> Rendered ar
    bytesOf (Plain b) = done b
    bytesOf (Utf8Of e) = help HelperUtf8Bytes [e]

||| A value's frame at its send type, under an installation's names (what a lock key frames each term by, Lower.Locks).
export
frameSql : {0 ar : Nat} -> SqlNames -> SendTy -> SqlExpr ar NotNull -> SqlExpr ar NotNull
frameSql ns t x = (frameOf (t, x)).render ns

-- sha256 of the arguments' frames in order.
framedDigest : {0 ar : Nat} -> List1 SendTy -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> Rendered ar
framedDigest (t ::: ts) a as = around (\e => cat FnSha256 [e]) (go (frameOf (t, a)) (zip ts as))
  where
    concat2 : Rendered ar -> Rendered ar -> Rendered ar
    concat2 (MkRendered hs r) (MkRendered ks q) = MkRendered (hs ++ ks) (\ns => EBinOp OpConcat (r ns) (q ns))

    go : Rendered ar -> List (SendTy, SqlExpr ar NotNull) -> Rendered ar
    go acc [] = acc
    go acc (x :: xs) = go (concat2 acc (frameOf x)) xs

text : {0 ar : Nat} -> (s : String) -> {auto 0 noNul : hasNul s = False} -> SqlExpr ar NotNull
text s = ELit (LitText (MkPgText s noNul))

int : {0 ar : Nat} -> Integer -> SqlExpr ar NotNull
int n = ELit (LitInt n)

regconfig : {0 ar : Nat} -> SearchConfig -> SqlExpr ar NotNull
regconfig SearchSimple = ELit (LitTyped (TyBuiltin TRegconfig) (pgText "simple"))
regconfig SearchEnglish = ELit (LitTyped (TyBuiltin TRegconfig) (pgText "english"))

epoch : {0 ar : Nat} -> SqlExpr ar NotNull
epoch = ELit (LitTyped (TyBuiltin TDate) (pgText "1970-01-01"))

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

arithSql : {0 ar : Nat} -> SqlNames -> (op : ArithOp) -> ScalarTy -> Vect (arithArity op) (SqlExpr ar NotNull) -> SqlExpr ar NotNull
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

textSql : {0 ar : Nat} -> (op : TextOp) -> Vect (textArity op) (SqlExpr ar NotNull) -> Rendered ar
textSql CharLength [a] = done (cat FnCharLength [a])
textSql OctetLength [a] = done (cat FnOctetLength [a])
textSql Utf16Length [a] = help HelperUtf16Length [a]
textSql Concat [a, b] = done (EBinOp OpConcat a b)
textSql StartsWith [a, b] = done (cat FnStartsWith [a, b])
textSql EndsWith [a, b] = done (EBinOp OpEq (cat FnRight [a, cat FnCharLength [b]]) b)
textSql Contains [a, b] = done (EBinOp OpGt (cat FnStrpos [a, b]) (int 0))
textSql Matches [a, p] = done (EBinOp OpRegexMatch a p)
textSql Translate [a, f, t] = done (cat FnTranslate [a, f, t])
textSql LowerAscii [a] = done (cat FnTranslate [a, text lowerAsciiFrom, text lowerAsciiTo])
textSql Lowercase [a] = done (cat FnLower [a])
textSql Collapse [a] = help HelperCollapse [a]
textSql ResolveReference [a, b] = help HelperResolveReference [a, b]
textSql CutBefore [a, b] = help HelperCutBefore [a, b]
textSql CutFrom [a, b] = help HelperCutFrom [a, b]
textSql Trim [a] = done (cat FnBtrim [a])
textSql Replace [a, f, t] = done (cat FnReplace [a, f, t])
textSql IsXsdPattern [a] = help HelperIsXsdPattern [a]
textSql ParseFloat8 [a] = done (ECast a (TyBuiltin TFloat8))
textSql ParseNumeric [a] = done (ECast a (TyBuiltin TNumeric))
-- convert_from and convert_to are STABLE in pg_proc; the installed helpers are IMMUTABLE over the database's fixed
-- UTF8 encoding, so a generated digest column can use them.
textSql Utf8Text [a] = help HelperUtf8Text [a]
textSql FromBase64 [a] = done (cat FnDecode [a, text "base64"])
textSql Sha256Text [a] = around (\e => cat FnSha256 [e]) (help HelperUtf8Bytes [a])
textSql Sha256Bytes [a] = done (cat FnSha256 [a])

searchSql : {0 ar : Nat} -> (op : SearchOp) -> SearchConfig -> Vect (searchArity op) (SqlExpr ar NotNull) -> SqlExpr ar NotNull
searchSql TextDocument c [a] = cat FnToTsvector [regconfig c, a]
searchSql WebsearchMatches c [d, q] = EBinOp OpTsMatch d (cat FnWebsearchToTsquery [regconfig c, q])
searchSql PlainMatches c [d, q] = EBinOp OpTsMatch d (cat FnPlainToTsquery [regconfig c, q])
searchSql WebsearchRank c [d, q] = cat FnTsRank [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRank c [d, q] = cat FnTsRank [d, cat FnPlainToTsquery [regconfig c, q]]
searchSql WebsearchRankCd c [d, q] = cat FnTsRankCd [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRankCd c [d, q] = cat FnTsRankCd [d, cat FnPlainToTsquery [regconfig c, q]]

setSql : {0 ar : Nat} -> (op : SetOp) -> Vect (setArity op) (SqlExpr ar NotNull) -> Rendered ar
setSql Union [a, b] = help HelperSetUnion [a, b]
setSql Intersection [a, b] = help HelperSetIntersection [a, b]
setSql Difference [a, b] = help HelperSetDifference [a, b]
setSql Cardinality [a] = done (cat FnCardinality [a])
setSql Subset [a, b] = done (EBinOp OpContainedBy a b)
setSql Disjoint [a, b] = done (EUnOp OpNot (EBinOp OpOverlaps a b))

netOp : NetOp -> BinOp
netOp NetWithin = OpInetSubEq
netOp NetStrictlyWithin = OpStrictLeft
netOp NetContains = OpInetSupEq
netOp NetStrictlyContains = OpStrictRight
netOp NetOverlaps = OpOverlaps

rangeSql : {0 ar : Nat} -> (op : RangeOp) -> Vect (rangeArity op) (SqlExpr ar NotNull) -> Rendered ar
rangeSql Lower [r] = done (cat FnLowerBound [r])
rangeSql Upper [r] = done (cat FnUpperBound [r])
rangeSql Width [r] = done (EBinOp OpSub (cat FnUpperBound [r]) (cat FnLowerBound [r]))
rangeSql PointIn [p, r] = done (EBinOp OpContains r p)
rangeSql Allen [a, mask, b] = help HelperAllen [a, mask, b]

-- A timestamptz's whole milliseconds or microseconds since the Unix epoch, exact: timestamptz_send is PostgreSQL's signed int8 microseconds
-- since 2000-01-01 (10957 days after 1970), read by the bytea-to-int8 cast. extract(epoch) is not exact at the ends of
-- the timestamp range, even as numeric. Milliseconds are floored before the offset is added (a microsecond before
-- 1970 is millisecond -1), so they stay exact past the last timestamp whose Unix microseconds fit int8.
epochReading : {0 ar : Nat} -> Resolution -> SqlExpr ar NotNull -> SqlExpr ar NotNull
epochReading res a =
  let pg = ECast (cat FnTimestamptzSend [a]) (TyBuiltin TInt8)
      seconds : Integer = 10957 * 86400 in
  case res of
    ResolutionMicros => EBinOp OpAdd pg (int (seconds * 1000000))
    ResolutionMillis =>
      let ms = cat FnFloor [EBinOp OpMul pg (ELit (LitNumeric False 1 3))] in
      EBinOp OpAdd (ECast ms (TyBuiltin TInt8)) (int (seconds * 1000))

||| A function applied to its arguments, rendered: the helpers it calls and its expression.
export
scalarRendered : {0 ar : Nat} -> (f : ScalarFn) -> Vect (fnArity f) (SqlExpr ar NotNull) -> Rendered ar
scalarRendered (FnCompare op _) [a, b] = done (EBinOp (cmpOp op) a b)
scalarRendered (FnLeast _) [a, b] = done (cat FnLeast [a, b])
scalarRendered (FnGreatest _) [a, b] = done (cat FnGreatest [a, b])
scalarRendered (FnArith op t) args = named (\ns => arithSql ns op t args)
scalarRendered (FnText op) args = textSql op args
scalarRendered (FnSearch op c) args = done (searchSql op c args)
scalarRendered (FnSet op _) args = setSql op args
scalarRendered (FnSingleton q _) [x] = named (\ns => EArray (TyNamed (namedType ns q)) [x])
scalarRendered (FnNet op _ _) [a, b] = done (EBinOp (netOp op) a b)
scalarRendered (FnRange op _) args = rangeSql op args
scalarRendered (FnTime Wall) [a] = help HelperWall [a]
scalarRendered (FnTime (Epoch res)) [a] = done (epochReading res a)
scalarRendered (FnTime EpochDay) [a] = done (EBinOp OpSub a epoch)
scalarRendered (FnTime DateOfEpochDay) [a] = done (EBinOp OpAdd epoch a)
scalarRendered (FnTime PlusMillis) [a, b] = help HelperPlusMillis [a, b]
scalarRendered (FnTime UtcHour) [a] = help HelperUtcHour [a]
scalarRendered FnFloatBits [a] = done (cat FnFloat8Send [a])
scalarRendered (FnCosineDistance _ _) [a, b] = done (EBinOp OpCosineDistance a b)
scalarRendered (FnCast _ to) [a] = named (\ns => ECast a (sqlTypeOf ns to))
scalarRendered (FnAtBase _ base) [a] = named (\ns => ECast a (sqlTypeOf ns base))
scalarRendered (FnFramedSha256 ts@(_ ::: _)) (a :: as) = framedDigest ts a (toList as)
scalarRendered (FnShard n _ ts@(_ ::: _)) (a :: as) = helpOver HelperShardOf [done (ELit (LitInt (cast n))), framedDigest ts a (toList as)]

||| The SQL of a function applied to its arguments.
export
scalarSql : {0 ar : Nat} -> SqlNames -> (f : ScalarFn) -> Vect (fnArity f) (SqlExpr ar NotNull) -> SqlExpr ar NotNull
scalarSql ns f args = (scalarRendered f args).render ns
