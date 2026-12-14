||| The schema description (`SemanticDesc`) and its compile input, node for node as packages/schema's desc.ts states them
||| (format `grizzle.desc`, version 3). Every node of the document is one type here, named `<node>Desc`; a record keeps
||| the document's member names (`modulePath`, `exportName` and `whereConjuncts` stand for `module`, `export` and
||| `where`, which Idris reserves), and a sum has one constructor per `kind`, its members in the document's order.
|||
||| A set is a `List` (or a `NonEmpty`) in any order: `Grizzle.Desc.Encode` writes it sorted by its elements' canonical
||| text, without duplicates, so a producer may build it in any order and one description has one text. A sequence is a
||| `List` whose order is meaning. `schemas` is written in its one admissible order (each layer after its bases, the
||| least name first), which the encoder computes. What the format refines (a name is non-empty, an integer is in the
||| safe range, a literal's digits, a project path's segments) is a refinement type here, built only through its check.
module Grizzle.Desc.Ast

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types

%default total

------------------------------------------------------------------------------------------------------------------------
-- Refined leaves
------------------------------------------------------------------------------------------------------------------------

||| Whether a text is a name of the format: non-empty (its spelling is the checker's to refuse, at its span).
public export
isNameText : String -> Bool
isNameText s = s /= ""

||| A name: a non-empty string.
public export
record Name where
  constructor MkName
  text : String
  0 nonEmpty : isNameText text = True

public export
data NameCheck : Type where
  IsName : Name -> NameCheck
  EmptyName : NameCheck

export
mkName : String -> NameCheck
mkName s with (checkBool (isNameText s))
  mkName s | IsTrue prf = IsName (MkName s prf)
  mkName s | IsFalse _ = EmptyName

export
Eq Name where
  a == b = a.text == b.text

||| The largest integer of the format, 2^53 - 1.
public export
safeMax : Integer
safeMax = 9007199254740991

public export
isSafeInteger : Integer -> Bool
isSafeInteger n = andB (n <= safeMax) (negate safeMax <= n)

||| An integer of the format: in [-(2^53 - 1), 2^53 - 1].
public export
record SafeInt where
  constructor MkSafeInt
  value : Integer
  0 inRange : isSafeInteger value = True

public export
data SafeIntCheck : Type where
  IsSafeInt : SafeInt -> SafeIntCheck
  OutOfRange : SafeIntCheck

export
mkSafeInt : Integer -> SafeIntCheck
mkSafeInt n with (checkBool (isSafeInteger n))
  mkSafeInt n | IsTrue prf = IsSafeInt (MkSafeInt n prf)
  mkSafeInt n | IsFalse _ = OutOfRange

export
Eq SafeInt where
  a == b = a.value == b.value

public export
isPositiveSafe : Integer -> Bool
isPositiveSafe n = andB (1 <= n) (n <= safeMax)

||| A positive integer of the format: in [1, 2^53 - 1].
public export
record PositiveInt where
  constructor MkPositiveInt
  value : Integer
  0 positive : isPositiveSafe value = True

public export
data PositiveIntCheck : Type where
  IsPositiveInt : PositiveInt -> PositiveIntCheck
  NotPositiveInt : PositiveIntCheck

export
mkPositiveInt : Integer -> PositiveIntCheck
mkPositiveInt n with (checkBool (isPositiveSafe n))
  mkPositiveInt n | IsTrue prf = IsPositiveInt (MkPositiveInt n prf)
  mkPositiveInt n | IsFalse _ = NotPositiveInt

isDigit' : Char -> Bool
isDigit' c = andB ('0' <= c) (c <= '9')

allDigits : List Char -> Bool
allDigits [] = True
allDigits (c :: cs) = andB (isDigit' c) (allDigits cs)

||| Decimal digits with no leading zero (but `0` itself).
unsignedDigits : List Char -> Bool
unsignedDigits [] = False
unsignedDigits ['0'] = True
unsignedDigits ('0' :: _ :: _) = False
unsignedDigits (c :: cs) = andB (isDigit' c) (allDigits cs)

||| The text of a `Value`'s integer: decimal digits, a leading `-` for a negative one, no leading zero, no `-0`.
public export
isIntegerText : String -> Bool
isIntegerText s = case unpack s of
  ('-' :: '0' :: _) => False
  ('-' :: cs) => unsignedDigits cs
  cs => unsignedDigits cs

decimalDigits : List Char -> Bool
decimalDigits cs = case break (== '.') cs of
  (whole, '.' :: frac@(_ :: _)) => andB (unsignedDigits whole) (allDigits frac)
  _ => False

||| The text of a `Value`'s decimal: `-`? digits `.` digits (the whole part with no leading zero).
public export
isDecimalText : String -> Bool
isDecimalText s = case unpack s of
  ('-' :: cs) => decimalDigits cs
  cs => decimalDigits cs

public export
record IntegerText where
  constructor MkIntegerText
  text : String
  0 valid : isIntegerText text = True

public export
record DecimalText where
  constructor MkDecimalText
  text : String
  0 valid : isDecimalText text = True

export
Eq IntegerText where
  a == b = a.text == b.text

export
Eq DecimalText where
  a == b = a.text == b.text

||| The `/`-separated segments of a path's characters. Each round drops at least one character (the `/`), so fuel of
||| the text's length always suffices; the fuel only states that bound to the totality checker.
segmentsFuel : Nat -> List Char -> List (List Char)
segmentsFuel Z cs = [cs]
segmentsFuel (S k) cs = case break (== '/') cs of
  (seg, []) => [seg]
  (seg, _ :: rest) => seg :: segmentsFuel k rest

leadingParents : List (List Char) -> Bool
leadingParents [] = True
leadingParents (['.', '.'] :: rest) = leadingParents rest
leadingParents rest = plainSegments rest
  where
    plainSegments : List (List Char) -> Bool
    plainSegments [] = True
    plainSegments ([] :: _) = False
    plainSegments (['.'] :: _) = False
    plainSegments (['.', '.'] :: _) = False
    plainSegments (_ :: more) = plainSegments more

||| A path from the directory of `grizzle.config.ts`: `/`-separated non-empty segments, no `.` segment, `..` segments
||| only first, and at least one segment that is neither.
public export
isProjectPath : String -> Bool
isProjectPath s =
  let cs = unpack s
      segs = segmentsFuel (length cs) cs
  in andB (leadingParents segs) (not (all (\seg => seg == ['.', '.']) segs))

public export
record ProjectPath where
  constructor MkProjectPath
  text : String
  0 valid : isProjectPath text = True

export
Eq ProjectPath where
  a == b = a.text == b.text

||| Whether a text is a SHA-256 digest as 64 lowercase hexadecimal digits.
public export
isDigestText : String -> Bool
isDigestText s = let cs = unpack s in andB (length cs == 64) (all (\c => orB (isDigit' c) (andB ('a' <= c) (c <= 'f'))) cs)

||| A SHA-256 digest, written as 64 lowercase hexadecimal digits.
public export
record DigestText where
  constructor MkDigestText
  text : String
  0 hex : isDigestText text = True

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Types
------------------------------------------------------------------------------------------------------------------------

public export
data ScalarKind
  = ScalarBool | ScalarInt2 | ScalarInt4 | ScalarInt8 | ScalarNatural | ScalarFloat4 | ScalarFloat8 | ScalarMoney
  | ScalarDate | ScalarTimestamp | ScalarUuid | ScalarSha256 | ScalarInet | ScalarCidr

||| Every scalar kind, in packages/schema's desc.ts order.
public export
scalarKinds : List ScalarKind
scalarKinds =
  [ ScalarBool, ScalarInt2, ScalarInt4, ScalarInt8, ScalarNatural, ScalarFloat4, ScalarFloat8, ScalarMoney
  , ScalarDate, ScalarTimestamp, ScalarUuid, ScalarSha256, ScalarInet, ScalarCidr ]

public export
scalarKindText : ScalarKind -> String
scalarKindText ScalarBool = "bool"
scalarKindText ScalarInt2 = "int2"
scalarKindText ScalarInt4 = "int4"
scalarKindText ScalarInt8 = "int8"
scalarKindText ScalarNatural = "natural"
scalarKindText ScalarFloat4 = "float4"
scalarKindText ScalarFloat8 = "float8"
scalarKindText ScalarMoney = "money"
scalarKindText ScalarDate = "date"
scalarKindText ScalarTimestamp = "timestamp"
scalarKindText ScalarUuid = "uuid"
scalarKindText ScalarSha256 = "sha256"
scalarKindText ScalarInet = "inet"
scalarKindText ScalarCidr = "cidr"

||| A numeric's precision: none (every numeric value), integral (integers of any size), or a typmod as the author
||| states it (checked by the checker).
public export
data NumericPrecisionDesc = PrecisionAny | PrecisionIntegral | PrecisionFixed SafeInt SafeInt

public export
data ByteBoundDesc = BytesUnbounded | BytesAtMost SafeInt

||| What a bytea holds: any bytes, or a valid UTF-8 encoding (refused otherwise, never normalized).
public export
data ByteContent = ContentOpaque | ContentUtf8

||| A text search configuration is Grizzle.Types' `SearchConfig`.
public export
searchConfigText : SearchConfig -> String
searchConfigText SearchSimple = "simple"
searchConfigText SearchEnglish = "english"

public export
data EnumSubsetDesc = SubsetEvery | SubsetSome (NonEmpty Name)

||| A regular expression's flag (arkregex's and ECMAScript's).
||| A pattern's flags: `u` always (it fixes the escape grammar and reads code points), and `s` or not (whether `.`
||| matches a line terminator). The one choice is the one field, so no other flag and no missing `u` is expressible.
public export
record PatternFlags where
  constructor MkPatternFlags
  s : Bool

||| The flags' wire texts, in their canonical order.
public export
patternFlagTexts : PatternFlags -> List String
patternFlagTexts f = if f.s then ["s", "u"] else ["u"]

||| A caller's pattern's flags, `u` always: `i` and `s` each present or not (a caller's pattern runs only through
||| matches, so `i` is admitted there, never in a type's pattern).
public export
record CallerPatternFlags where
  constructor MkCallerPatternFlags
  i : Bool
  s : Bool

||| The flags' wire texts, in their canonical order.
public export
callerFlagTexts : CallerPatternFlags -> List String
callerFlagTexts f = (if f.i then ["i"] else []) ++ (if f.s then ["s"] else []) ++ ["u"]

||| An arkregex pattern: its source and its flags (a set).
public export
record PatternDesc where
  constructor MkPattern
  source : String
  flags : PatternFlags

public export
data TypeDesc : Type where
  TypeScalar : ScalarKind -> TypeDesc
  TypeNumeric : (precision : NumericPrecisionDesc) -> TypeDesc
  ||| `patterns` a set.
  TypeText : (patterns : List PatternDesc) -> (bytes : ByteBoundDesc) -> TypeDesc
  TypeRange : (endpoint : TypeDesc) -> TypeDesc
  TypeVector : (dimensions : SafeInt) -> TypeDesc
  ||| At most `bytes` bytes, stored exactly as given.
  TypeBytea : (bytes : ByteBoundDesc) -> (content : ByteContent) -> TypeDesc
  TypeSearch : (configuration : SearchConfig) -> TypeDesc
  TypeRefinement : (name : Name) -> TypeDesc
  TypeSum : (name : Name) -> TypeDesc
  TypeEnum : (name : Name) -> (only : EnumSubsetDesc) -> TypeDesc
  TypeSet : (enumeration : Name) -> TypeDesc

public export
record AttributeDesc where
  constructor MkAttribute
  name : Name
  type : TypeDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.5 Expressions
------------------------------------------------------------------------------------------------------------------------

public export
data ValueDesc : Type where
  ValueText : (text : String) -> ValueDesc
  ValueInteger : (integer : IntegerText) -> ValueDesc
  ValueDecimal : (decimal : DecimalText) -> ValueDesc
  ValueBoolean : (boolean : Bool) -> ValueDesc
  ValueTyped : (type : TypeDesc) -> (text : String) -> ValueDesc

public export
data CompareOp = CompareEq | CompareNe | CompareLt | CompareLe | CompareGt | CompareGe

public export
compareOpText : CompareOp -> String
compareOpText CompareEq = "eq"
compareOpText CompareNe = "ne"
compareOpText CompareLt = "lt"
compareOpText CompareLe = "le"
compareOpText CompareGt = "gt"
compareOpText CompareGe = "ge"

public export
compareOps : List CompareOp
compareOps = [CompareEq, CompareNe, CompareLt, CompareLe, CompareGt, CompareGe]

||| The scalar catalogue, in packages/schema's desc.ts order.
public export
data ComputeFn
  = FnAdd | FnSub | FnMul | FnDiv | FnMod | FnNeg | FnQuot | FnAbs | FnSign | FnRound | FnTrunc | FnCeil | FnFloor
  | FnGcd | FnLcm | FnPower | FnSqrt | FnLeast | FnGreatest | FnWidthBucket | FnMinScale | FnLower | FnUpper | FnWidth
  | FnCharLength | FnOctetLength | FnUtf16Length | FnConcat | FnStartsWith | FnEndsWith | FnContains | FnMatches
  | FnTranslate | FnLowerAscii | FnLowercase | FnCollapse | FnResolveReference | FnCutBefore | FnCutFrom | FnTrim
  | FnReplace | FnIsXsdPattern | FnParseFloat8 | FnParseNumeric | FnSha256 | FnUtf8Text | FnFromBase64 | FnFloatBits
  | FnCosineDistance | FnTextDocument | FnWebsearchMatches | FnPlainMatches | FnWebsearchRank | FnPlainRank
  | FnWebsearchRankCd | FnPlainRankCd | FnUnion | FnIntersection | FnDifference | FnCardinality | FnSubset | FnDisjoint
  | FnSingleton | FnNetWithin | FnNetStrictlyWithin | FnNetContains | FnNetStrictlyContains | FnNetOverlaps | FnWall
  | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen | FnPlusMillis | FnUtcHour | FnFramedSha256 | FnShard

public export
computeFns : List ComputeFn
computeFns =
  [ FnAdd, FnSub, FnMul, FnDiv, FnMod, FnNeg, FnQuot, FnAbs, FnSign, FnRound, FnTrunc, FnCeil, FnFloor
  , FnGcd, FnLcm, FnPower, FnSqrt, FnLeast, FnGreatest, FnWidthBucket, FnMinScale, FnLower, FnUpper, FnWidth
  , FnCharLength, FnOctetLength, FnUtf16Length, FnConcat, FnStartsWith, FnEndsWith, FnContains, FnMatches
  , FnTranslate, FnLowerAscii, FnLowercase, FnCollapse, FnResolveReference, FnCutBefore, FnCutFrom, FnTrim
  , FnReplace, FnIsXsdPattern, FnParseFloat8, FnParseNumeric, FnSha256, FnUtf8Text, FnFromBase64, FnFloatBits
  , FnCosineDistance, FnTextDocument, FnWebsearchMatches, FnPlainMatches, FnWebsearchRank, FnPlainRank
  , FnWebsearchRankCd, FnPlainRankCd, FnUnion, FnIntersection, FnDifference, FnCardinality, FnSubset, FnDisjoint
  , FnSingleton, FnNetWithin, FnNetStrictlyWithin, FnNetContains, FnNetStrictlyContains, FnNetOverlaps, FnWall
  , FnEpochDay, FnDateOfEpochDay, FnPointIn, FnAllen, FnPlusMillis, FnUtcHour, FnFramedSha256, FnShard ]

public export
computeFnText : ComputeFn -> String
computeFnText FnAdd = "add"
computeFnText FnSub = "sub"
computeFnText FnMul = "mul"
computeFnText FnDiv = "div"
computeFnText FnMod = "mod"
computeFnText FnNeg = "neg"
computeFnText FnQuot = "quot"
computeFnText FnAbs = "abs"
computeFnText FnSign = "sign"
computeFnText FnRound = "round"
computeFnText FnTrunc = "trunc"
computeFnText FnCeil = "ceil"
computeFnText FnFloor = "floor"
computeFnText FnGcd = "gcd"
computeFnText FnLcm = "lcm"
computeFnText FnPower = "power"
computeFnText FnSqrt = "sqrt"
computeFnText FnLeast = "least"
computeFnText FnGreatest = "greatest"
computeFnText FnWidthBucket = "widthBucket"
computeFnText FnMinScale = "minScale"
computeFnText FnLower = "lower"
computeFnText FnUpper = "upper"
computeFnText FnWidth = "width"
computeFnText FnCharLength = "charLength"
computeFnText FnOctetLength = "octetLength"
computeFnText FnUtf16Length = "utf16Length"
computeFnText FnConcat = "concat"
computeFnText FnStartsWith = "startsWith"
computeFnText FnEndsWith = "endsWith"
computeFnText FnContains = "contains"
computeFnText FnMatches = "matches"
computeFnText FnTranslate = "translate"
computeFnText FnLowerAscii = "lowerAscii"
computeFnText FnLowercase = "lowercase"
computeFnText FnCollapse = "collapse"
computeFnText FnResolveReference = "resolveReference"
computeFnText FnCutBefore = "cutBefore"
computeFnText FnCutFrom = "cutFrom"
computeFnText FnTrim = "trim"
computeFnText FnReplace = "replace"
computeFnText FnIsXsdPattern = "isXsdPattern"
computeFnText FnParseFloat8 = "parseFloat8"
computeFnText FnParseNumeric = "parseNumeric"
computeFnText FnSha256 = "sha256"
computeFnText FnUtf8Text = "utf8Text"
computeFnText FnFromBase64 = "fromBase64"
computeFnText FnFloatBits = "floatBits"
computeFnText FnCosineDistance = "cosineDistance"
computeFnText FnTextDocument = "textDocument"
computeFnText FnWebsearchMatches = "websearchMatches"
computeFnText FnPlainMatches = "plainMatches"
computeFnText FnWebsearchRank = "websearchRank"
computeFnText FnPlainRank = "plainRank"
computeFnText FnWebsearchRankCd = "websearchRankCd"
computeFnText FnPlainRankCd = "plainRankCd"
computeFnText FnUnion = "union"
computeFnText FnIntersection = "intersection"
computeFnText FnDifference = "difference"
computeFnText FnCardinality = "cardinality"
computeFnText FnSubset = "subset"
computeFnText FnDisjoint = "disjoint"
computeFnText FnSingleton = "singleton"
computeFnText FnNetWithin = "netWithin"
computeFnText FnNetStrictlyWithin = "netStrictlyWithin"
computeFnText FnNetContains = "netContains"
computeFnText FnNetStrictlyContains = "netStrictlyContains"
computeFnText FnNetOverlaps = "netOverlaps"
computeFnText FnWall = "wall"
computeFnText FnEpochDay = "epochDay"
computeFnText FnDateOfEpochDay = "dateOfEpochDay"
computeFnText FnPointIn = "pointIn"
computeFnText FnAllen = "allen"
computeFnText FnPlusMillis = "plusMillis"
computeFnText FnUtcHour = "utcHour"
computeFnText FnFramedSha256 = "framedSha256"
computeFnText FnShard = "shard"

mutual
  ||| A term or predicate. Leaves name what a context binds.
  public export
  data ExprDesc : Type where
    ExprAttribute : (atom : Nat) -> (attribute : Name) -> ExprDesc
    ExprOuter : (attribute : Name) -> ExprDesc
    ExprParam : (name : Name) -> ExprDesc
    ExprClaim : (claims : Name) -> (attribute : Name) -> ExprDesc
    ExprValue : ExprDesc
    ExprField : (attribute : Name) -> ExprDesc
    ExprRow : (attribute : Name) -> ExprDesc
    ExprInput : (attribute : Name) -> ExprDesc
    ExprOutput : (attribute : Name) -> ExprDesc
    ||| An `each` spawn's element, a value element.
    ExprElement : ExprDesc
    ||| An attribute of an `each` spawn's tuple element.
    ExprElementAttribute : (attribute : Name) -> ExprDesc
    ||| The writing transaction's timestamp (the database's clock).
    ExprTransactionTime : ExprDesc
    ExprLiteral : (value : ValueDesc) -> ExprDesc
    ||| `args` a sequence.
    ExprCompute : (fn : ComputeFn) -> (args : List ExprDesc) -> ExprDesc
    ExprCompare : (op : CompareOp) -> (left : ExprDesc) -> (right : ExprDesc) -> ExprDesc
    ||| `args` a set.
    ExprAnd : (args : NonEmpty ExprDesc) -> ExprDesc
    ||| `args` a set.
    ExprOr : (args : NonEmpty ExprDesc) -> ExprDesc
    ExprNot : (arg : ExprDesc) -> ExprDesc
    ExprCond : (pred : ExprDesc) -> (whenTrue : ExprDesc) -> (whenFalse : ExprDesc) -> ExprDesc
    ExprBetween : (arg : ExprDesc) -> (low : ExprDesc) -> (high : ExprDesc) -> ExprDesc
    ||| `values` a set.
    ExprIn : (arg : ExprDesc) -> (values : NonEmpty ValueDesc) -> ExprDesc
    ExprCast : (to : TypeDesc) -> (arg : ExprDesc) -> ExprDesc
    ||| `bindings` a set.
    ExprSemijoin : (source : SourceDesc) -> (bindings : List BindingDesc) -> ExprDesc
    ||| `bindings` a set.
    ExprAntijoin : (source : SourceDesc) -> (bindings : List BindingDesc) -> ExprDesc
    ||| `args` a set.
    ExprCall : (function : Name) -> (args : List ArgumentDesc) -> ExprDesc
    ||| `key` a sequence.
    ExprConstantAt : (relation : Name) -> (attribute : Name) -> (key : NonEmpty ExprDesc) -> ExprDesc
    ||| `key` a sequence.
    ExprConstantHas : (relation : Name) -> (key : NonEmpty ExprDesc) -> ExprDesc
    ExprSumTag : (arg : ExprDesc) -> ExprDesc
    ExprSumAttribute : (arg : ExprDesc) -> (tag : Name) -> (attribute : Name) -> ExprDesc
    ||| `attributes` a set.
    ExprSumMake : (sum : Name) -> (tag : Name) -> (attributes : List ArgumentDesc) -> ExprDesc
    ||| `arms` a set.
    ExprCases : (subject : ExprDesc) -> (arms : NonEmpty CaseArmDesc) -> ExprDesc

  ||| An attribute of a source equated to a term.
  public export
  data BindingDesc : Type where
    MkBinding : (attribute : Name) -> (value : ExprDesc) -> BindingDesc

  ||| A named argument of a call, or an attribute of a made value.
  public export
  data ArgumentDesc : Type where
    MkArgument : (name : Name) -> (value : ExprDesc) -> ArgumentDesc

  public export
  data CaseArmDesc : Type where
    MkCaseArm : (tag : Name) -> (value : ExprDesc) -> CaseArmDesc

  ||| What an atom reads.
  public export
  data SourceDesc : Type where
    SourceRelation : (name : Name) -> SourceDesc
    ||| `bind` a set.
    SourceQuery : (name : Name) -> (bind : List ArgumentDesc) -> SourceDesc
    SourceRelationParam : (name : Name) -> SourceDesc
    ||| An import of the layer or a base, by its local name.
    SourceImport : (name : Name) -> SourceDesc
    SourceSelf : SourceDesc
    ||| `args` a set.
    SourceCall : (function : Name) -> (args : List ArgumentDesc) -> SourceDesc

public export
data CheckDesc = CheckNone | CheckPredicate ExprDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Refinement, enumerated and sum types
------------------------------------------------------------------------------------------------------------------------

public export
record RefinementDesc where
  constructor MkRefinement
  name : Name
  base : TypeDesc
  check : CheckDesc

public export
data EnumValuesDesc : Type where
  ||| Their comparison order: a sequence.
  ValuesOrdered : NonEmpty Name -> EnumValuesDesc
  ||| A set.
  ValuesUnordered : NonEmpty Name -> EnumValuesDesc

public export
record EnumerationDesc where
  constructor MkEnumeration
  name : Name
  values : EnumValuesDesc

public export
record SumArmDesc where
  constructor MkSumArm
  tag : Name
  ||| A set.
  attributes : List AttributeDesc
  check : CheckDesc

public export
record SumTypeDesc where
  constructor MkSumType
  name : Name
  ||| The order of its tags: a sequence.
  arms : NonEmpty SumArmDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.6 Queries: relation expressions
------------------------------------------------------------------------------------------------------------------------

public export
data AggregateFn = AggregateSum | AggregateMean | AggregateMin | AggregateMax

public export
aggregateFnText : AggregateFn -> String
aggregateFnText AggregateSum = "sum"
aggregateFnText AggregateMean = "mean"
aggregateFnText AggregateMin = "min"
aggregateFnText AggregateMax = "max"

public export
data HeadDesc : Type where
  HeadTerm : (value : ExprDesc) -> HeadDesc
  HeadCount : HeadDesc
  HeadAggregate : (fn : AggregateFn) -> (arg : ExprDesc) -> HeadDesc

public export
record ProjectedDesc where
  constructor MkProjected
  name : Name
  head : HeadDesc

public export
record AtomDesc where
  constructor MkAtom
  source : SourceDesc
  ||| A set.
  bindings : List BindingDesc

||| A Datalog rule: its atoms (a sequence; `attribute` leaves index it), its selection's conjuncts (a set), and its
||| projection (a set).
public export
record RuleDesc where
  constructor MkRule
  atoms : List AtomDesc
  selection : List ExprDesc
  projection : NonEmpty ProjectedDesc

public export
data Direction = Ascending | Descending

public export
directionText : Direction -> String
directionText Ascending = "asc"
directionText Descending = "desc"

public export
record OrderingDesc where
  constructor MkOrdering
  attribute : Name
  direction : Direction

public export
data CountDesc = CountLiteral SafeInt | CountParam Name

public export
data PageForm = PageKeyset | PageBidirectional | PagePositioned

public export
pageFormText : PageForm -> String
pageFormText PageKeyset = "keyset"
pageFormText PageBidirectional = "bidirectional"
pageFormText PagePositioned = "positioned"

public export
cardinalityText : Cardinality -> String
cardinalityText Many = "many"
cardinalityText One = "one"

public export
data RelationExprDesc : Type where
  ||| The union of its rules: a set.
  RelRules : (arms : NonEmpty RuleDesc) -> RelationExprDesc
  ||| `heading` a set; `tuples` a set of sequences, each a value per heading attribute in the heading's canonical order.
  RelValues : (heading : NonEmpty AttributeDesc) -> (tuples : List (List ValueDesc)) -> RelationExprDesc
  ||| The least fixpoint; `heading`, `base` and `inductive` sets.
  RelRecursive : (heading : NonEmpty AttributeDesc) -> (base : NonEmpty RuleDesc) -> (inductive : NonEmpty RuleDesc)
              -> RelationExprDesc
  ||| A nested relation.
  RelNest : (input : RelationExprDesc) -> (name : Name) -> (cardinality : Cardinality) -> (child : RelationExprDesc)
         -> RelationExprDesc
  ||| `by` a sequence.
  RelOrder : (input : RelationExprDesc) -> (by : NonEmpty OrderingDesc) -> RelationExprDesc
  RelTake : (input : RelationExprDesc) -> (count : CountDesc) -> RelationExprDesc
  RelNearest : (input : RelationExprDesc) -> (by : Name) -> (count : CountDesc) -> RelationExprDesc
  ||| `by` a sequence.
  RelPage : (input : RelationExprDesc) -> (by : NonEmpty OrderingDesc) -> (form : PageForm) -> RelationExprDesc

||| A relation parameter's column: a value of a type, or a caller's pattern of the stated flags.
public export
data ParamColumnKindDesc = ColumnValue TypeDesc | ColumnPattern CallerPatternFlags

public export
record ParamColumnDesc where
  constructor MkParamColumn
  name : Name
  column : ParamColumnKindDesc

||| A relation parameter's heading as attributes, when every column is a value; Missing when one holds a pattern.
public export
valueColumns : NonEmpty ParamColumnDesc -> Lookup (NonEmpty AttributeDesc)
valueColumns (MkNonEmpty c cs) = case (one c, rest cs) of
  (Found a, Found as) => Found (MkNonEmpty a as)
  _ => Missing
  where
    one : ParamColumnDesc -> Lookup AttributeDesc
    one (MkParamColumn n (ColumnValue t)) = Found (MkAttribute n t)
    one (MkParamColumn _ (ColumnPattern _)) = Missing
    rest : List ParamColumnDesc -> Lookup (List AttributeDesc)
    rest [] = Found []
    rest (x :: xs) = case (one x, rest xs) of
      (Found a, Found as) => Found (a :: as)
      _ => Missing

public export
data ParamTypeDesc : Type where
  ParamScalar : (type : TypeDesc) -> ParamTypeDesc
  ||| `heading` a set.
  ParamRelation : (heading : NonEmpty ParamColumnDesc) -> ParamTypeDesc
  ParamPattern : (flags : CallerPatternFlags) -> ParamTypeDesc

public export
record ParamDesc where
  constructor MkParam
  name : Name
  type : ParamTypeDesc

public export
record QueryDesc where
  constructor MkQuery
  name : Name
  cardinality : Cardinality
  ||| A set.
  params : List ParamDesc
  body : RelationExprDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.3 Relations
------------------------------------------------------------------------------------------------------------------------

public export
data WriteModeDesc = WriteInsertOnly | WriteMutable

||| A base relation's lock group, whatever its write mode: none (it locks whole), or the group whose key its key leads
||| with.
public export
data LockGroupRefDesc = LockedWhole | LockedBy Name

public export
data PositionOrderDesc = PositionUnordered | PositionBy Name

public export
data WritingDesc : Type where
  WritingCaller : WritingDesc
  WritingTransactionTime : WritingDesc
  WritingComputed : (expr : ExprDesc) -> WritingDesc
  WritingPosition : (order : PositionOrderDesc) -> WritingDesc

public export
record BaseAttributeDesc where
  constructor MkBaseAttribute
  name : Name
  type : TypeDesc
  writing : WritingDesc

public export
data DefinitionDesc : Type where
  ||| `attributes` a set.
  DefinitionBase : (writeMode : WriteModeDesc) -> (lockGroup : LockGroupRefDesc) -> (attributes : NonEmpty BaseAttributeDesc)
                -> DefinitionDesc
  ||| `heading` a set.
  DefinitionDerived : (heading : NonEmpty AttributeDesc) -> (body : RelationExprDesc) -> DefinitionDesc

public export
record RelationDesc where
  constructor MkRelation
  name : Name
  ||| A sequence.
  key : NonEmpty Name
  definition : DefinitionDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.4 Constraints, lock groups, functions
------------------------------------------------------------------------------------------------------------------------

public export
data TermDesc = TermAttribute Name | TermOverlap Name

public export
record SideDesc where
  constructor MkSide
  relation : Name
  ||| A sequence.
  terms : NonEmpty TermDesc
  ||| The wire's `where`: its conjuncts, a set.
  whereConjuncts : List ExprDesc

public export
record SlotsDesc where
  constructor MkSlots
  owner : Name
  count : Name

public export
data ConstraintRuleDesc : Type where
  RuleKey : (side : SideDesc) -> ConstraintRuleDesc
  ||| An inclusion dependency.
  RuleInclusion : (from : SideDesc) -> (to : SideDesc) -> ConstraintRuleDesc
  ||| A tuple constraint.
  RuleTuple : (relation : Name) -> (predicate : ExprDesc) -> ConstraintRuleDesc
  ||| A denial constraint: its violations are empty.
  RuleDenial : (violations : RelationExprDesc) -> ConstraintRuleDesc
  RuleFirstWriterWinsKey : (relation : Name) -> ConstraintRuleDesc
  RuleDenseSequence : (relation : Name) -> (attribute : Name) -> ConstraintRuleDesc
  RuleSequence : (member : SideDesc) -> (slots : SlotsDesc) -> ConstraintRuleDesc
  ||| `root` a sequence.
  RuleHierarchy : (member : SideDesc) -> (slots : SlotsDesc) -> (root : NonEmpty Name) -> ConstraintRuleDesc

||| Whether a write the constraint refuses may disclose that a tuple its caller cannot read exists: `Disclosed` is the
||| author's declaration; `Hidden` the engine proves of every write.
public export
data Disclosure = Hidden | Disclosed

public export
disclosureText : Disclosure -> String
disclosureText Hidden = "hidden"
disclosureText Disclosed = "disclosed"

public export
record ConstraintDesc where
  constructor MkConstraint
  name : Name
  disclosure : Disclosure
  rule : ConstraintRuleDesc

public export
data FirstInsert = FirstInsertWriteOnce | FirstInsertAny

public export
firstInsertText : FirstInsert -> String
firstInsertText FirstInsertWriteOnce = "writeOnce"
firstInsertText FirstInsertAny = "any"

public export
data Locking = LockingKeyed | LockingBulk

public export
lockingText : Locking -> String
lockingText LockingKeyed = "keyed"
lockingText LockingBulk = "bulk"

public export
record LockGroupDesc where
  constructor MkLockGroup
  name : Name
  ||| A sequence.
  key : NonEmpty AttributeDesc
  firstInsert : FirstInsert
  locking : Locking

public export
data FnReturnsDesc : Type where
  ReturnsScalar : (type : TypeDesc) -> FnReturnsDesc
  ||| `heading` a sequence; `rows` the most tuples one call returns (a call returning more is an error at run time).
  ReturnsRelation : (heading : NonEmpty AttributeDesc) -> (rows : PositiveInt) -> FnReturnsDesc

public export
data Language = LanguageSql | LanguagePlpgsql

public export
languageText : Language -> String
languageText LanguageSql = "sql"
languageText LanguagePlpgsql = "plpgsql"

public export
data Volatility = VolatilityImmutable | VolatilityStable | VolatilityVolatile

public export
volatilityText : Volatility -> String
volatilityText VolatilityImmutable = "immutable"
volatilityText VolatilityStable = "stable"
volatilityText VolatilityVolatile = "volatile"

public export
record FnDesc where
  constructor MkFn
  name : Name
  ||| A sequence.
  args : List AttributeDesc
  returns : FnReturnsDesc
  language : Language
  volatility : Volatility
  body : String

------------------------------------------------------------------------------------------------------------------------
-- 2.7 Update programs
------------------------------------------------------------------------------------------------------------------------

public export
data ChangeOp = ChangeInsert | ChangePut | ChangeUpdate | ChangeDelete

public export
changeOpText : ChangeOp -> String
changeOpText ChangeInsert = "insert"
changeOpText ChangePut = "put"
changeOpText ChangeUpdate = "update"
changeOpText ChangeDelete = "delete"

public export
data TuplesDesc = TuplesParam Name | TuplesExpr RelationExprDesc

public export
record ChangeDesc where
  constructor MkChange
  op : ChangeOp
  relation : Name
  tuples : TuplesDesc
  ||| A set.
  guards : List ExprDesc

public export
record ReadBackDesc where
  constructor MkReadBack
  name : Name
  body : RelationExprDesc

public export
data ProgramMode = ModeCall | ModeLoad

public export
programModeText : ProgramMode -> String
programModeText ModeCall = "call"
programModeText ModeLoad = "load"

||| A key or inclusion constraint the program's changes may raise, answered as the named success arm beside the
||| call's refusals (every other constraint it can raise stays a refusal).
||| What an expected outcome names: a declared constraint, or a relation's own primary key.
public export
data ExpectedTargetDesc = TargetConstraint Name | TargetPrimaryKey Name

public export
record ExpectedDesc where
  constructor MkExpected
  target : ExpectedTargetDesc
  arm : Name

public export
record UpdateProgramDesc where
  constructor MkUpdateProgram
  name : Name
  mode : ProgramMode
  ||| A set.
  params : List ParamDesc
  ||| A set.
  changes : NonEmpty ChangeDesc
  ||| A set.
  reads : List ReadBackDesc
  ||| A set (no two of one arm or one constraint: the checker's).
  expected : List ExpectedDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.8 Access
------------------------------------------------------------------------------------------------------------------------

public export
data TokenAtDesc = AtPayload | AtClaim Name

||| How a Clerk organization role reads as a claims value: its role key (`org:admin`), verbatim, and the value of the
||| enumeration typing the claims declaration's one attribute it reads as.
public export
record MembershipRoleDesc where
  constructor MkMembershipRole
  key : String
  value : Name

||| Where a claims declaration's facts come from: a verified Clerk token (its whole payload, or one claim's object); the
||| server's attestation; or the caller's membership of one Clerk organization (`organization` names the deploy setting
||| holding its id), its role key read through `roles` (a set, each key once) as the declaration's one attribute, an
||| enumeration. No membership, or a role key `roles` does not name, holds no tuple.
public export
data ClaimsSourceDesc : Type where
  SourceToken : TokenAtDesc -> ClaimsSourceDesc
  SourceAttested : ClaimsSourceDesc
  SourceMembership : (organization : Name) -> (roles : NonEmpty MembershipRoleDesc) -> ClaimsSourceDesc

public export
record ClaimsDesc where
  constructor MkClaims
  name : Name
  ||| A set.
  attributes : NonEmpty AttributeDesc
  source : ClaimsSourceDesc

||| The tuples a policy admits: every one, or those meeting a predicate (leaves: `field`, `claim`; joins by semijoins).
public export
data PolicyTuplesDesc = PolicyAll | PolicyWhere ExprDesc

||| A policy's operation and its tuples: those it may read (`using`), insert (`check`), update (from `using`, into
||| `check`, changing `attributes`, a set), or delete (`using`).
public export
data PolicyRuleDesc : Type where
  ||| `attributes` (a set) are those it sees.
  RuleRead : (attributes : NonEmpty Name) -> (usingTuples : PolicyTuplesDesc) -> PolicyRuleDesc
  RuleInsert : (checkTuples : PolicyTuplesDesc) -> PolicyRuleDesc
  RuleUpdate : (attributes : NonEmpty Name) -> (usingTuples : PolicyTuplesDesc) -> (checkTuples : PolicyTuplesDesc) -> PolicyRuleDesc
  RuleDelete : (usingTuples : PolicyTuplesDesc) -> PolicyRuleDesc

||| A policy: an authorization view of one relation for one principal.
public export
record PolicyDesc where
  constructor MkPolicy
  principal : Name
  relation : Name
  rule : PolicyRuleDesc

public export
data ReleaseKind = ReleaseGuarded | ReleaseInteractive

public export
releaseKindText : ReleaseKind -> String
releaseKindText ReleaseGuarded = "guarded"
releaseKindText ReleaseInteractive = "interactive"

||| A derived relation a principal may read beyond its policies' views.
public export
record ReleaseDesc where
  constructor MkRelease
  relation : Name
  kind : ReleaseKind

||| A principal's grant of `program` requires `gate`.
public export
record PrincipalGateDesc where
  constructor MkPrincipalGate
  program : Name
  gate : Name

public export
record PrincipalDesc where
  constructor MkPrincipal
  name : Name
  ||| The claims declarations it reads, each by its own source (a set; none for an anonymous principal).
  claims : List Name
  ||| The gates its grants require (a set): each program's grant holds only while every gate named for it holds.
  gates : List PrincipalGateDesc
  ||| A set (queries and relations).
  reads : List Name
  ||| A set (update programs).
  updates : List Name
  ||| A set.
  releases : List ReleaseDesc
  ||| The relations its policies read outside its own read policies (a set).
  hiddenReads : List Name

public export
record LoginRoleDesc where
  constructor MkLoginRole
  name : Name
  ||| A set.
  principals : NonEmpty Name
  connections : SafeInt
  slaMillis : SafeInt

------------------------------------------------------------------------------------------------------------------------
-- 2.9 Endpoints
------------------------------------------------------------------------------------------------------------------------

public export
data Visibility = VisibleModel | VisibleApp | VisibleBoth

public export
visibilityText : Visibility -> String
visibilityText VisibleModel = "model"
visibilityText VisibleApp = "app"
visibilityText VisibleBoth = "both"

public export
data ToolUiDesc : Type where
  UiNone : ToolUiDesc
  UiApp : (resource : Name) -> (visibility : Visibility) -> ToolUiDesc
  UiViewless : (visibility : Visibility) -> ToolUiDesc

||| One option of a choice: its value and the title a person sees.
public export
record ConfirmOptionDesc where
  constructor MkConfirmOption
  value : String
  title : String

||| A field a person fills to confirm a call (every one required).
public export
data ConfirmFieldDesc : Type where
  FieldBoolean : (name : Name) -> (title : String) -> (description : String) -> ConfirmFieldDesc
  FieldText : (name : Name) -> (title : String) -> (description : String) -> ConfirmFieldDesc
  ||| `options` a sequence.
  FieldChoice : (name : Name) -> (title : String) -> (description : String) -> (options : NonEmpty ConfirmOptionDesc)
             -> ConfirmFieldDesc

||| Whether a person confirms each call of a write's tool over MCP's form elicitation: no, or by a form stating
||| `message` and the call's arguments and asking `fields` (a sequence) in order.
public export
data ConfirmDesc : Type where
  ConfirmNone : ConfirmDesc
  ConfirmElicit : (message : String) -> (fields : List ConfirmFieldDesc) -> ConfirmDesc

public export
record ToolDesc where
  constructor MkTool
  program : Name
  title : String
  confirm : ConfirmDesc
  ui : ToolUiDesc

public export
record CspDesc where
  constructor MkCsp
  ||| Each a set of origins.
  connect : List String
  resource : List String
  frame : List String
  baseUri : List String

public export
data Border = BorderPrefers | BorderNone

public export
borderText : Border -> String
borderText BorderPrefers = "prefers"
borderText BorderNone = "none"

public export
data McpResourceDesc : Type where
  ResourceText : (name : Name) -> (text : String) -> McpResourceDesc
  ||| An MCP App view (SEP-1865).
  ResourceApp : (name : Name) -> (html : String) -> (csp : CspDesc) -> (border : Border) -> McpResourceDesc

||| What an MCP endpoint's apps may call: programs that read, or programs that read and update too.
public export
data Apps = AppsReads | AppsReadsAndWrites

public export
appsText : Apps -> String
appsText AppsReads = "reads"
appsText AppsReadsAndWrites = "readsAndWrites"

public export
data Method = MethodGet | MethodPost

public export
methodText : Method -> String
methodText MethodGet = "GET"
methodText MethodPost = "POST"

public export
record RouteDesc where
  constructor MkRoute
  method : Method
  path : String
  program : Name

public export
data EndpointDesc : Type where
  ||| `tools` and `resources` sets.
  EndpointMcp : (name : Name) -> (title : String) -> (loginRole : Name) -> (principal : Name) -> (description : String) -> (apps : Apps)
             -> (tools : NonEmpty ToolDesc) -> (resources : List McpResourceDesc) -> EndpointDesc
  ||| `routes` a set.
  EndpointHttp : (name : Name) -> (loginRole : Name) -> (principal : Name) -> (routes : NonEmpty RouteDesc)
              -> EndpointDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.10 den flows (C-DEN's Flow v2 in names.md's vocabulary)
------------------------------------------------------------------------------------------------------------------------

||| A flow attribute's type: a type of section 2.2, or a literal union of values (den derives its enumeration), their
||| order a sequence.
public export
data FlowTypeDesc = FlowTypeOf TypeDesc | FlowTypeValues (NonEmpty Name)

public export
record FlowAttributeDesc where
  constructor MkFlowAttribute
  name : Name
  type : FlowTypeDesc

public export
data ElementDesc : Type where
  ElementValue : (type : FlowTypeDesc) -> ElementDesc
  ||| `attributes` a set.
  ElementTuple : (attributes : NonEmpty FlowAttributeDesc) -> ElementDesc

public export
record TaggedArmDesc where
  constructor MkTaggedArm
  tag : Name
  ||| A set.
  attributes : List FlowAttributeDesc

public export
data PayloadAttributeDesc : Type where
  PayloadFlat : (name : Name) -> (type : FlowTypeDesc) -> PayloadAttributeDesc
  ||| A sequence (ordinals from 0) of elements.
  PayloadSequence : (name : Name) -> (element : ElementDesc) -> PayloadAttributeDesc
  ||| `arms` a sequence.
  PayloadTagged : (name : Name) -> (arms : NonEmpty TaggedArmDesc) -> PayloadAttributeDesc

||| A payload: a tuple of attributes (a set; empty is the empty tuple).
public export
record PayloadDesc where
  constructor MkPayload
  attributes : List PayloadAttributeDesc

public export
data ErrorPayloadDesc = ErrorNever | ErrorPayload PayloadDesc

public export
data AgainDesc = AgainUntilSettled | AgainOnce

public export
data DueDesc : Type where
  DueSpawned : DueDesc
  DueAfter : (millis : SafeInt) -> DueDesc
  ||| A timestamp flat attribute of the input.
  DueAt : (attribute : Name) -> DueDesc

public export
data Resolution = ResolutionMillis | ResolutionMicros

public export
resolutionText : Resolution -> String
resolutionText ResolutionMillis = "millis"
resolutionText ResolutionMicros = "micros"

public export
record ClockEntryDesc where
  constructor MkClockEntry
  param : Name
  resolution : Resolution

public export
data CommitDesc : Type where
  CommitNothing : CommitDesc
  ||| An update program of the writer; `clock` a set.
  CommitThrough : (updateProgram : Name) -> (clock : List ClockEntryDesc) -> CommitDesc

public export
record FlowReadDesc where
  constructor MkFlowRead
  name : Name
  query : Name
  ||| A set (leaves: `input`).
  bind : List ArgumentDesc

public export
record AwaitDesc where
  constructor MkAwait
  relation : Name
  ||| A set: each key attribute of `relation` by an input flat attribute.
  key : NonEmpty BindingDesc

public export
record FlowResourceDesc where
  constructor MkFlowResource
  name : Name
  seats : SafeInt

public export
record TaskDesc where
  constructor MkTask
  name : Name
  input : PayloadDesc
  output : PayloadDesc
  error : ErrorPayloadDesc
  ||| A set.
  reads : List FlowReadDesc
  ||| A set.
  awaits : List AwaitDesc
  ||| Resources and pause handles in the order the task takes them: a sequence.
  uses : List Name
  retry : AgainDesc
  waits : AgainDesc
  due : DueDesc
  commit : CommitDesc

public export
record FinishDesc where
  constructor MkFinish
  ||| The child kinds whose endings it reads: a set.
  reads : List Name
  output : PayloadDesc
  error : ErrorPayloadDesc
  ||| A sequence.
  uses : List Name
  retry : AgainDesc
  waits : AgainDesc
  commit : CommitDesc

public export
data SpawnOf = OfInput | OfOutput

public export
spawnOfText : SpawnOf -> String
spawnOfText OfInput = "input"
spawnOfText OfOutput = "output"

mutual
  public export
  data SpawnDesc : Type where
    ||| `input` a set.
    SpawnOne : (target : Name) -> (input : List ArgumentDesc) -> SpawnDesc
    ||| One spawn per element of a sequence attribute of the context's input or output; `input` a set.
    SpawnEach : (of_ : SpawnOf) -> (sequence : Name) -> (target : Name) -> (input : List ArgumentDesc) -> SpawnDesc
    ||| Per arm of a tagged output attribute; `arms` a set.
    SpawnByArm : (attribute : Name) -> (arms : NonEmpty ArmSpawnsDesc) -> SpawnDesc

  public export
  data ArmSpawnsDesc : Type where
    ||| `spawns` a sequence.
    MkArmSpawns : (tag : Name) -> (spawns : List SpawnDesc) -> ArmSpawnsDesc

public export
record TaskGroupDesc where
  constructor MkTaskGroup
  name : Name
  input : PayloadDesc
  ||| A sequence.
  start : List SpawnDesc
  finish : FinishDesc

public export
data CronFieldDesc = CronEvery | CronAt (NonEmpty SafeInt)

||| UTC; one form per meaning (the writer expands ranges and intervals); each `at` a set.
public export
record CronDesc where
  constructor MkCron
  minute : CronFieldDesc
  hour : CronFieldDesc
  dayOfMonth : CronFieldDesc
  month : CronFieldDesc
  dayOfWeek : CronFieldDesc

public export
data TriggerDesc : Type where
  ||| `members` a set.
  TriggerSchedule : (cron : CronDesc) -> (members : NonEmpty Name) -> TriggerDesc
  TriggerOperator : TriggerDesc
  TriggerApp : TriggerDesc

public export
data RootSourceDesc : Type where
  RootGiven : RootSourceDesc
  ||| `key` a set.
  RootDerived : (key : NonEmpty FlowAttributeDesc) -> (query : Name) -> RootSourceDesc

public export
data Contended = ContendedSkip | ContendedWait

public export
contendedText : Contended -> String
contendedText ContendedSkip = "skip"
contendedText ContendedWait = "wait"

public export
data ExclusiveDesc : Type where
  Shared : ExclusiveDesc
  Exclusive : (key : ExprDesc) -> (contended : Contended) -> ExclusiveDesc

public export
data WindowDesc : Type where
  WindowAlways : WindowDesc
  WindowUtcHours : (opens : SafeInt) -> (closes : SafeInt) -> WindowDesc

public export
data PreconditionDesc : Type where
  PreconditionNone : PreconditionDesc
  ||| `flows` a set.
  PreconditionIdle : (flows : NonEmpty Name) -> PreconditionDesc

public export
record RootDesc where
  constructor MkRoot
  name : Name
  trigger : TriggerDesc
  source : RootSourceDesc
  input : PayloadDesc
  ||| A sequence.
  start : List SpawnDesc
  finish : FinishDesc
  exclusive : ExclusiveDesc
  window : WindowDesc
  precondition : PreconditionDesc

public export
record EdgeDesc where
  constructor MkEdge
  name : Name
  from : Name
  to : Name
  ||| A sequence.
  spawns : List SpawnDesc

public export
record FlowDesc where
  constructor MkFlow
  name : Name
  ||| The principal its commits run under.
  writer : Name
  ||| Each a set.
  tasks : List TaskDesc
  groups : List TaskGroupDesc
  roots : List RootDesc
  edges : List EdgeDesc
  resources : List FlowResourceDesc
  pauseHandles : List Name

------------------------------------------------------------------------------------------------------------------------
-- 2.1 The description and its schema layers
------------------------------------------------------------------------------------------------------------------------

||| A schema layer. Every list is a set.
------------------------------------------------------------------------------------------------------------------------
-- Owner queries: exports, imports and the exporters' recorded interfaces
------------------------------------------------------------------------------------------------------------------------

||| An installation's declared key: `[a-z][a-z0-9]*`, not `pg` or `grizzle`, at most 53 bytes so `__grizzle_<key>`
||| fits PostgreSQL's 63-byte names. Made only by `installationKey`.
lowerOrDigit : Char -> Bool
lowerOrDigit c = orB (andB (c >= 'a') (c <= 'z')) (andB (c >= '0') (c <= '9'))

||| Whether a text is an installation key: `[a-z][a-z0-9]*`, not `pg` or `grizzle`, at most 53 bytes.
public export
isInstallationKey : String -> Bool
isInstallationKey s = case unpack s of
  [] => False
  (c :: cs) => andB (andB ('a' <= c) (c <= 'z')) (andB (all lowerOrDigit cs)
                 (andB (length s <= 53) (not (orB (s == "pg") (s == "grizzle")))))

export
data InstallationKey : Type where
  MkInstallationKey : (text : String) -> (0 valid : isInstallationKey text = True) -> InstallationKey

export
installationKeyText : InstallationKey -> String
installationKeyText (MkInstallationKey s _) = s

export
Eq InstallationKey where
  a == b = installationKeyText a == installationKeyText b

export
Ord InstallationKey where
  compare a b = compare (installationKeyText a) (installationKeyText b)

||| Why a text is not an installation key.
public export
data KeyFault = KeyEmpty | KeyNotLowerFirst Char | KeyNotLowerOrDigit Char | KeyTooLong Nat | KeyReserved String

public export
data KeyCheck = IsKey InstallationKey | NotKey String KeyFault

||| The installation key a text is, or the first rule it breaks.
export
installationKey : String -> KeyCheck
installationKey s = case checkBool (isInstallationKey s) of
  IsTrue prf => IsKey (MkInstallationKey s prf)
  IsFalse _ => NotKey s (fault (unpack s))
  where
    fault : List Char -> KeyFault
    fault [] = KeyEmpty
    fault (c :: cs) =
      if not (andB ('a' <= c) (c <= 'z')) then KeyNotLowerFirst c
      else case findFirst (not . lowerOrDigit) cs of
        Found b => KeyNotLowerOrDigit b
        Missing => if length s > 53 then KeyTooLong (length s) else KeyReserved s

||| A principal of another installation that may read an export: ACCESS proves the release against its policy, and
||| every login role holding it is granted the export's view.
public export
record ConsumerRoleDesc where
  constructor MkConsumerRole
  installation : InstallationKey
  principal : Name

||| An owner query the layer exports: a relation of the layer, stored or derived, released to `roles` (a set).
public export
record OwnerExportDesc where
  constructor MkOwnerExport
  name : Name
  relation : Name
  roles : NonEmpty ConsumerRoleDesc

||| An export of another installation (by its declared key) the layer reads, under the local `name` its sources read
||| (`exportName` stands for `export`, which Idris reserves).
public export
record OwnerImportDesc where
  constructor MkOwnerImport
  name : Name
  installation : InstallationKey
  exportName : Name
  ||| The author's statement of the export's heading (a set), checked equal to the recorded interface's; the import
  ||| is typed by the recorded interface alone.
  heading : NonEmpty AttributeDesc

||| An export of an installation, by the installation and the export's name.
public export
record ExportRefDesc where
  constructor MkExportRef
  installation : InstallationKey
  exportName : Name

||| Where an advice target sits: the outermost query, or the named subplan.
public export
data AdvicePlanDesc = PlanOutermost | PlanSubplan Name

||| An advice target: a relation's statement-unique alias, and its plan.
public export
record AdviceTargetDesc where
  constructor MkAdviceTarget
  alias : Name
  plan : AdvicePlanDesc

||| A JOIN_ORDER member: a relation, a fixed inner sub-join (`items` a sequence), or an unordered one (`targets` a set).
public export
data JoinOrderDesc : Type where
  OrderRel : (target : AdviceTargetDesc) -> JoinOrderDesc
  OrderFixed : (items : NonEmpty JoinOrderDesc) -> JoinOrderDesc
  OrderFree : (targets : NonEmpty AdviceTargetDesc) -> JoinOrderDesc

||| A join's inner side: one relation, or the relations of a bushy inner sub-join (a set).
public export
data InnerSideDesc = InnerRel AdviceTargetDesc | InnerSet (NonEmpty AdviceTargetDesc)

public export
data JoinMethodDesc = MethodHashJoin | MethodNestedLoopPlain | MethodNestedLoopMaterialize | MethodNestedLoopMemoize
                    | MethodMergeJoinPlain | MethodMergeJoinMaterialize

public export
joinMethodText : JoinMethodDesc -> String
joinMethodText MethodHashJoin = "hashJoin"
joinMethodText MethodNestedLoopPlain = "nestedLoopPlain"
joinMethodText MethodNestedLoopMaterialize = "nestedLoopMaterialize"
joinMethodText MethodNestedLoopMemoize = "nestedLoopMemoize"
joinMethodText MethodMergeJoinPlain = "mergeJoinPlain"
joinMethodText MethodMergeJoinMaterialize = "mergeJoinMaterialize"

||| A schema-qualified index name.
public export
record QualNameDesc where
  constructor MkQualNameDesc
  schema : Name
  name : Name

||| One pg_plan_advice item, as Grizzle.Sql.Advice holds it: one arm per item grizzle's plans choose.
public export
data AdviceItemDesc : Type where
  ||| `items` a sequence.
  AdviceJoinOrder : (items : NonEmpty JoinOrderDesc) -> AdviceItemDesc
  AdviceJoinMethod : (method : JoinMethodDesc) -> (inner : InnerSideDesc) -> AdviceItemDesc
  AdviceIndexScan : (target : AdviceTargetDesc) -> (index : QualNameDesc) -> AdviceItemDesc
  AdviceIndexOnlyScan : (target : AdviceTargetDesc) -> (index : QualNameDesc) -> AdviceItemDesc
  AdviceSeqScan : (target : AdviceTargetDesc) -> AdviceItemDesc
  AdviceTidScan : (target : AdviceTargetDesc) -> AdviceItemDesc
  AdviceSemijoinUnique : (inner : InnerSideDesc) -> AdviceItemDesc
  AdviceSemijoinNonUnique : (inner : InnerSideDesc) -> AdviceItemDesc
  AdviceNoGather : (target : AdviceTargetDesc) -> AdviceItemDesc

||| One export as its exporter recorded it at a generation: the layer declaring its relation, its heading, its checked
||| keys (a set of non-empty sets), the roles it is released to (a set), its checked definition's digest, whether it is
||| monotone, the exports it reads in turn (a set), and the exporter's plan advice for its query (a sequence), its
||| targets relative to that query's top.
public export
record ExportInterfaceDesc where
  constructor MkExportInterface
  layer : Name
  name : Name
  heading : NonEmpty AttributeDesc
  keys : List (NonEmpty Name)
  roles : NonEmpty ConsumerRoleDesc
  definition : DigestText
  monotone : Bool
  imports : List ExportRefDesc
  advice : List AdviceItemDesc

||| A number of at least 1.
public export
data AtLeastOne : Nat -> Type where
  ItIsAtLeastOne : AtLeastOne (S n)

||| One generation of an exporter's interface: its number, at least 1, and its exports (a set).
public export
record GenerationDesc where
  constructor MkGeneration
  number : Nat
  0 positive : AtLeastOne number
  exports : List ExportInterfaceDesc

||| The generations an exporter serves: one, or a transition from one to its successor (no other change opens while
||| it is open).
public export
data InterfaceWindowDesc : Type where
  WindowSettled : (current : GenerationDesc) -> InterfaceWindowDesc
  WindowTransition : (prev, next : GenerationDesc) -> (0 succ : next.number = S prev.number) -> InterfaceWindowDesc

||| An exporter's recorded interface (its `interface.json`, format `grizzle.interface` version 1): written by its
||| migrate, copied verbatim into its readers' compile inputs, never written by their authors.
public export
record InterfaceDesc where
  constructor MkInterface
  installation : InstallationKey
  window : InterfaceWindowDesc

||| A gate: a nullary predicate over the principal's claims and closed relations alone (leaves `claim`; semijoins read
||| closed relations), decided before any statement runs; a false gate refuses the call, never answers empty.
public export
record GateDesc where
  constructor MkGate
  name : Name
  predicate : ExprDesc

public export
record SchemaDesc where
  constructor MkSchema
  name : Name
  bases : List Name
  refinements : List RefinementDesc
  enumerations : List EnumerationDesc
  sums : List SumTypeDesc
  relations : List RelationDesc
  constraints : List ConstraintDesc
  lockGroups : List LockGroupDesc
  functions : List FnDesc
  claims : List ClaimsDesc
  policies : List PolicyDesc
  queries : List QueryDesc
  updatePrograms : List UpdateProgramDesc
  principals : List PrincipalDesc
  loginRoles : List LoginRoleDesc
  endpoints : List EndpointDesc
  flows : List FlowDesc
  ||| A set.
  exports : List OwnerExportDesc
  ||| A set.
  imports : List OwnerImportDesc
  ||| A set.
  gates : List GateDesc

||| The schema description: the root layer's name and every layer it reaches, each after its bases, the root last.
public export
record SemanticDesc where
  constructor MkSemanticDesc
  root : Name
  schemas : NonEmpty SchemaDesc

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input and its sidecars (never hashed)
------------------------------------------------------------------------------------------------------------------------

public export
formatName : String
formatName = "grizzle.desc"

public export
formatVersion : Integer
formatVersion = 4

||| Whether the emit map names declarations of a kind (desc.ts's `DeclKind`): every kind of Grizzle.Types' but
||| constraints and policies, which no module exports.
public export
isExportKind : DeclKind -> Bool
isExportKind DeclSchema = True
isExportKind DeclRefinement = True
isExportKind DeclEnumeration = True
isExportKind DeclSum = True
isExportKind DeclRelation = True
isExportKind DeclConstraint = False
isExportKind DeclLockGroup = True
isExportKind DeclFunction = True
isExportKind DeclClaims = True
isExportKind DeclPolicy = False
isExportKind DeclQuery = True
isExportKind DeclUpdateProgram = True
isExportKind DeclPrincipal = True
isExportKind DeclLoginRole = True
isExportKind DeclEndpoint = True
isExportKind DeclFlow = True

||| The kinds the emit map names, in desc.ts's order.
public export
exportKinds : List DeclKind
exportKinds =
  [ DeclSchema, DeclRefinement, DeclEnumeration, DeclSum, DeclRelation, DeclLockGroup, DeclFunction, DeclClaims
  , DeclQuery, DeclUpdateProgram, DeclPrincipal, DeclLoginRole, DeclEndpoint, DeclFlow ]

||| A kind's wire text.
public export
declKindText : DeclKind -> String
declKindText DeclSchema = "schema"
declKindText DeclRefinement = "refinement"
declKindText DeclEnumeration = "enumeration"
declKindText DeclSum = "sum"
declKindText DeclRelation = "relation"
declKindText DeclConstraint = "constraint"
declKindText DeclLockGroup = "lockGroup"
declKindText DeclFunction = "function"
declKindText DeclClaims = "claims"
declKindText DeclPolicy = "policy"
declKindText DeclQuery = "query"
declKindText DeclUpdateProgram = "updateProgram"
declKindText DeclPrincipal = "principal"
declKindText DeclLoginRole = "loginRole"
declKindText DeclEndpoint = "endpoint"
declKindText DeclFlow = "flow"

||| Which schema module exports a declaration, and by which identifier.
public export
record Export where
  constructor MkExport
  kind : DeclKind
  0 exportable : isExportKind kind = True
  name : Name
  ||| The wire's `module`.
  modulePath : ProjectPath
  ||| The wire's `export`.
  exportName : Name

public export
record EmitMap where
  constructor MkEmitMap
  ||| A set.
  exports : List Export

||| Where one node was built: its preorder index in the description, its file's index in `files`,
||| and a 1-based line and column.
public export
record NodeSpan where
  constructor MkNodeSpan
  node : Nat
  file : Nat
  line : Nat
  column : Nat
  0 lineFromOne : (1 <= line) = True
  0 columnFromOne : (1 <= column) = True

public export
record SpanTable where
  constructor MkSpanTable
  ||| A set.
  files : List ProjectPath
  ||| A sequence, ascending by `node`, each node once.
  spans : List NodeSpan

||| One installation's compile input: the description, alone in its digest; the exporters' recorded interfaces its
||| imports read (a set, in the compiled program's fingerprint, never the description's digest); and its two sidecars.
public export
record CompileInput where
  constructor MkCompileInput
  description : SemanticDesc
  interfaces : List InterfaceDesc
  spans : SpanTable
  emit : EmitMap
  ||| The installation's declared key, never derived from a layer's name; outside the description's digest.
  installation : InstallationKey
