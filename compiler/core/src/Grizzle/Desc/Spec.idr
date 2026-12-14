||| The schema description's wire specification: every node of Grizzle.Desc.Ast as a spec (Grizzle.Desc.Wire.Spec),
||| the one statement of its members, arm tags, sets and sequences and closed vocabularies. The decoder reads every node
||| from it; the encoder writes the description's recursive nodes by hand-written structural recursion, the others from
||| their specs, and the hand-written encoders are tied to the specs by proof.
module Grizzle.Desc.Spec

import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Order
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Encoding.Sha256

%default total
%unbound_implicits off

------------------------------------------------------------------------------------------------------------------------
-- Closed vocabularies
------------------------------------------------------------------------------------------------------------------------

||| A vocabulary's word for a value: its text on the wire.
public export
wireWord : {0 a : Type} -> Words a -> a -> String
wireWord w x = w.text x

||| SearchConfig's words.
public export
searchWords : Words SearchConfig
searchWords =
  MkWords [SearchSimple, SearchEnglish]
    (\x => case x of
       SearchSimple => "simple"
       SearchEnglish => "english"
    )
    (\x => case x of
       SearchSimple => Refl
       SearchEnglish => Refl
    )

||| MatchFlag's words.
public export
matchFlagWords : Words MatchFlag
matchFlagWords =
  MkWords [MatchCaseless, MatchDotAll]
    (\x => case x of
       MatchCaseless => "i"
       MatchDotAll => "s"
    )
    (\x => case x of
       MatchCaseless => Refl
       MatchDotAll => Refl
    )

||| CompareOp's words.
public export
compareWords : Words CompareOp
compareWords =
  MkWords compareOps
    (\x => case x of
       CompareEq => "eq"
       CompareNe => "ne"
       CompareLt => "lt"
       CompareLe => "le"
       CompareGt => "gt"
       CompareGe => "ge"
    )
    (\x => case x of
       CompareEq => Refl
       CompareNe => Refl
       CompareLt => Refl
       CompareLe => Refl
       CompareGt => Refl
       CompareGe => Refl
    )

||| ComputeFn's words.
public export
computeWords : Words ComputeFn
computeWords =
  MkWords computeFns
    (\x => case x of
       FnAdd => "add"
       FnSub => "sub"
       FnMul => "mul"
       FnDiv => "div"
       FnMod => "mod"
       FnNeg => "neg"
       FnQuot => "quot"
       FnAbs => "abs"
       FnSign => "sign"
       FnRound => "round"
       FnTrunc => "trunc"
       FnCeil => "ceil"
       FnFloor => "floor"
       FnGcd => "gcd"
       FnLcm => "lcm"
       FnPower => "power"
       FnSqrt => "sqrt"
       FnLeast => "least"
       FnGreatest => "greatest"
       FnWidthBucket => "widthBucket"
       FnMinScale => "minScale"
       FnLower => "lower"
       FnUpper => "upper"
       FnWidth => "width"
       FnCharLength => "charLength"
       FnOctetLength => "octetLength"
       FnUtf16Length => "utf16Length"
       FnConcat => "concat"
       FnStartsWith => "startsWith"
       FnEndsWith => "endsWith"
       FnContains => "contains"
       FnMatches => "matches"
       FnTranslate => "translate"
       FnLowerAscii => "lowerAscii"
       FnLowercase => "lowercase"
       FnCollapse => "collapse"
       FnResolveReference => "resolveReference"
       FnCutBefore => "cutBefore"
       FnCutFrom => "cutFrom"
       FnTrim => "trim"
       FnReplace => "replace"
       FnIsXsdPattern => "isXsdPattern"
       FnParseFloat8 => "parseFloat8"
       FnParseNumeric => "parseNumeric"
       FnSha256 => "sha256"
       FnUtf8Text => "utf8Text"
       FnFromBase64 => "fromBase64"
       FnFloatBits => "floatBits"
       FnCosineDistance => "cosineDistance"
       FnTextDocument => "textDocument"
       FnWebsearchMatches => "websearchMatches"
       FnPlainMatches => "plainMatches"
       FnWebsearchRank => "websearchRank"
       FnPlainRank => "plainRank"
       FnWebsearchRankCd => "websearchRankCd"
       FnPlainRankCd => "plainRankCd"
       FnUnion => "union"
       FnIntersection => "intersection"
       FnDifference => "difference"
       FnCardinality => "cardinality"
       FnSubset => "subset"
       FnDisjoint => "disjoint"
       FnSingleton => "singleton"
       FnNetWithin => "netWithin"
       FnNetStrictlyWithin => "netStrictlyWithin"
       FnNetContains => "netContains"
       FnNetStrictlyContains => "netStrictlyContains"
       FnNetOverlaps => "netOverlaps"
       FnWall => "wall"
       FnEpochDay => "epochDay"
       FnDateOfEpochDay => "dateOfEpochDay"
       FnEpoch ResolutionMicros => "epochMicros"
       FnEpoch ResolutionMillis => "epochMillis"
       FnPointIn => "pointIn"
       FnAllen => "allen"
       FnPlusMillis => "plusMillis"
       FnUtcHour => "utcHour"
       FnFramedSha256 => "framedSha256"
       FnShard => "shard"
    )
    (\x => case x of
       FnAdd => Refl
       FnSub => Refl
       FnMul => Refl
       FnDiv => Refl
       FnMod => Refl
       FnNeg => Refl
       FnQuot => Refl
       FnAbs => Refl
       FnSign => Refl
       FnRound => Refl
       FnTrunc => Refl
       FnCeil => Refl
       FnFloor => Refl
       FnGcd => Refl
       FnLcm => Refl
       FnPower => Refl
       FnSqrt => Refl
       FnLeast => Refl
       FnGreatest => Refl
       FnWidthBucket => Refl
       FnMinScale => Refl
       FnLower => Refl
       FnUpper => Refl
       FnWidth => Refl
       FnCharLength => Refl
       FnOctetLength => Refl
       FnUtf16Length => Refl
       FnConcat => Refl
       FnStartsWith => Refl
       FnEndsWith => Refl
       FnContains => Refl
       FnMatches => Refl
       FnTranslate => Refl
       FnLowerAscii => Refl
       FnLowercase => Refl
       FnCollapse => Refl
       FnResolveReference => Refl
       FnCutBefore => Refl
       FnCutFrom => Refl
       FnTrim => Refl
       FnReplace => Refl
       FnIsXsdPattern => Refl
       FnParseFloat8 => Refl
       FnParseNumeric => Refl
       FnSha256 => Refl
       FnUtf8Text => Refl
       FnFromBase64 => Refl
       FnFloatBits => Refl
       FnCosineDistance => Refl
       FnTextDocument => Refl
       FnWebsearchMatches => Refl
       FnPlainMatches => Refl
       FnWebsearchRank => Refl
       FnPlainRank => Refl
       FnWebsearchRankCd => Refl
       FnPlainRankCd => Refl
       FnUnion => Refl
       FnIntersection => Refl
       FnDifference => Refl
       FnCardinality => Refl
       FnSubset => Refl
       FnDisjoint => Refl
       FnSingleton => Refl
       FnNetWithin => Refl
       FnNetStrictlyWithin => Refl
       FnNetContains => Refl
       FnNetStrictlyContains => Refl
       FnNetOverlaps => Refl
       FnWall => Refl
       FnEpochDay => Refl
       FnDateOfEpochDay => Refl
       FnEpoch ResolutionMicros => Refl
       FnEpoch ResolutionMillis => Refl
       FnPointIn => Refl
       FnAllen => Refl
       FnPlusMillis => Refl
       FnUtcHour => Refl
       FnFramedSha256 => Refl
       FnShard => Refl
    )

||| AggregateFn's words.
public export
aggregateWords : Words AggregateFn
aggregateWords =
  MkWords [AggregateSum, AggregateMean, AggregateMin, AggregateMax]
    (\x => case x of
       AggregateSum => "sum"
       AggregateMean => "mean"
       AggregateMin => "min"
       AggregateMax => "max"
    )
    (\x => case x of
       AggregateSum => Refl
       AggregateMean => Refl
       AggregateMin => Refl
       AggregateMax => Refl
    )

||| Direction's words.
public export
directionWords : Words Direction
directionWords =
  MkWords [Ascending, Descending]
    (\x => case x of
       Ascending => "asc"
       Descending => "desc"
    )
    (\x => case x of
       Ascending => Refl
       Descending => Refl
    )

||| PageForm's words.
public export
pageFormWords : Words PageForm
pageFormWords =
  MkWords [PageKeyset, PageBidirectional, PagePositioned]
    (\x => case x of
       PageKeyset => "keyset"
       PageBidirectional => "bidirectional"
       PagePositioned => "positioned"
    )
    (\x => case x of
       PageKeyset => Refl
       PageBidirectional => Refl
       PagePositioned => Refl
    )

||| Cardinality's words.
public export
cardinalityWords : Words Cardinality
cardinalityWords =
  MkWords [Many, AtLeastOne, One]
    (\x => case x of
       Many => "many"
       One => "one"
       AtLeastOne => "nonEmpty"
    )
    (\x => case x of
       Many => Refl
       One => Refl
       AtLeastOne => Refl
    )

||| Disclosure's words.
public export
disclosureWords : Words Disclosure
disclosureWords =
  MkWords [Hidden, Disclosed]
    (\x => case x of
       Hidden => "hidden"
       Disclosed => "disclosed"
    )
    (\x => case x of
       Hidden => Refl
       Disclosed => Refl
    )

||| MonoidDesc's words.
public export
monoidWords : Words MonoidDesc
monoidWords =
  MkWords [MonoidCount, MonoidSum, MonoidMax]
    (\x => case x of
       MonoidCount => "count"
       MonoidSum => "sum"
       MonoidMax => "max"
    )
    (\x => case x of
       MonoidCount => Refl
       MonoidSum => Refl
       MonoidMax => Refl
    )

||| FirstInsert's words.
public export
firstInsertWords : Words FirstInsert
firstInsertWords =
  MkWords [FirstInsertWriteOnce, FirstInsertAny]
    (\x => case x of
       FirstInsertWriteOnce => "writeOnce"
       FirstInsertAny => "any"
    )
    (\x => case x of
       FirstInsertWriteOnce => Refl
       FirstInsertAny => Refl
    )

||| Locking's words.
public export
lockingWords : Words Locking
lockingWords =
  MkWords [LockingKeyed, LockingBulk]
    (\x => case x of
       LockingKeyed => "keyed"
       LockingBulk => "bulk"
    )
    (\x => case x of
       LockingKeyed => Refl
       LockingBulk => Refl
    )

||| Language's words.
public export
languageWords : Words Language
languageWords =
  MkWords [LanguageSql, LanguagePlpgsql]
    (\x => case x of
       LanguageSql => "sql"
       LanguagePlpgsql => "plpgsql"
    )
    (\x => case x of
       LanguageSql => Refl
       LanguagePlpgsql => Refl
    )

||| Volatility's words.
public export
volatilityWords : Words Volatility
volatilityWords =
  MkWords [VolatilityImmutable, VolatilityStable, VolatilityVolatile]
    (\x => case x of
       VolatilityImmutable => "immutable"
       VolatilityStable => "stable"
       VolatilityVolatile => "volatile"
    )
    (\x => case x of
       VolatilityImmutable => Refl
       VolatilityStable => Refl
       VolatilityVolatile => Refl
    )

||| ChangeOp's words.
public export
changeOpWords : Words ChangeOp
changeOpWords =
  MkWords [ChangeInsert, ChangePut, ChangeUpdate, ChangeDelete]
    (\x => case x of
       ChangeInsert => "insert"
       ChangePut => "put"
       ChangeUpdate => "update"
       ChangeDelete => "delete"
    )
    (\x => case x of
       ChangeInsert => Refl
       ChangePut => Refl
       ChangeUpdate => Refl
       ChangeDelete => Refl
    )

||| ProgramMode's words.
public export
programModeWords : Words ProgramMode
programModeWords =
  MkWords [ModeCall, ModeLoad]
    (\x => case x of
       ModeCall => "call"
       ModeLoad => "load"
    )
    (\x => case x of
       ModeCall => Refl
       ModeLoad => Refl
    )

||| ReleaseKind's words.
public export
releaseKindWords : Words ReleaseKind
releaseKindWords =
  MkWords [ReleaseGuarded, ReleaseInteractive]
    (\x => case x of
       ReleaseGuarded => "guarded"
       ReleaseInteractive => "interactive"
    )
    (\x => case x of
       ReleaseGuarded => Refl
       ReleaseInteractive => Refl
    )

||| Visibility's words.
public export
visibilityWords : Words Visibility
visibilityWords =
  MkWords [VisibleModel, VisibleApp, VisibleBoth]
    (\x => case x of
       VisibleModel => "model"
       VisibleApp => "app"
       VisibleBoth => "both"
    )
    (\x => case x of
       VisibleModel => Refl
       VisibleApp => Refl
       VisibleBoth => Refl
    )

||| Border's words.
public export
borderWords : Words Border
borderWords =
  MkWords [BorderPrefers, BorderNone]
    (\x => case x of
       BorderPrefers => "prefers"
       BorderNone => "none"
    )
    (\x => case x of
       BorderPrefers => Refl
       BorderNone => Refl
    )

||| Apps's words.
public export
appsWords : Words Apps
appsWords =
  MkWords [AppsReads, AppsReadsAndWrites]
    (\x => case x of
       AppsReads => "reads"
       AppsReadsAndWrites => "readsAndWrites"
    )
    (\x => case x of
       AppsReads => Refl
       AppsReadsAndWrites => Refl
    )

||| Method's words.
public export
methodWords : Words Method
methodWords =
  MkWords [MethodGet, MethodPost]
    (\x => case x of
       MethodGet => "GET"
       MethodPost => "POST"
    )
    (\x => case x of
       MethodGet => Refl
       MethodPost => Refl
    )

||| Resolution's words.
public export
resolutionWords : Words Resolution
resolutionWords =
  MkWords [ResolutionMillis, ResolutionMicros]
    (\x => case x of
       ResolutionMillis => "millis"
       ResolutionMicros => "micros"
    )
    (\x => case x of
       ResolutionMillis => Refl
       ResolutionMicros => Refl
    )

||| SpawnOf's words.
public export
spawnOfWords : Words SpawnOf
spawnOfWords =
  MkWords [OfInput, OfOutput]
    (\x => case x of
       OfInput => "input"
       OfOutput => "output"
    )
    (\x => case x of
       OfInput => Refl
       OfOutput => Refl
    )

||| Contended's words.
public export
contendedWords : Words Contended
contendedWords =
  MkWords [ContendedSkip, ContendedWait]
    (\x => case x of
       ContendedSkip => "skip"
       ContendedWait => "wait"
    )
    (\x => case x of
       ContendedSkip => Refl
       ContendedWait => Refl
    )

------------------------------------------------------------------------------------------------------------------------
-- Spec shorthands
------------------------------------------------------------------------------------------------------------------------

public export
nameS : {v : Stratum} -> Spec v Name
nameS = SLeaf LName

public export
textS : {v : Stratum} -> Spec v String
textS = SLeaf LText

public export
intS : {v : Stratum} -> Spec v SafeInt
intS = SLeaf LSafeInt

public export
positiveS : {v : Stratum} -> Spec v PositiveInt
positiveS = SLeaf LPositive

public export
word : {v : Stratum} -> {a : Type} -> Words a -> Spec v a
word w = SLeaf (LWord w)

public export
knot : {v : Stratum} -> (k : Knot) -> Spec v (KnotTy k)
knot k = SKnot k

public export
setOf : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (List a)
setOf = SList Set

public export
seqOf : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (List a)
seqOf = SList Sequence

public export
set1 : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (NonEmpty a)
set1 = SList1 Set

public export
seq1 : {v : Stratum} -> {a : Type} -> Spec v a -> Spec v (NonEmpty a)
seq1 = SList1 Sequence

||| The arm's `kind`, then the members after it.
public export
kind : {v : Stratum} -> {ts : List Type} -> Fields v NoKind ts -> Fields v WithKind ts
kind = FKind

public export
none : {v : Stratum} -> Fields v NoKind []
none = FNil

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Types (knots)
------------------------------------------------------------------------------------------------------------------------

public export
precisionAnyA : ArmSpec Inner NumericPrecisionDesc []
precisionAnyA = arm "any" (kind none) (\[] => PrecisionAny)

public export
precisionIntegralA : ArmSpec Inner NumericPrecisionDesc []
precisionIntegralA = arm "integral" (kind none) (\[] => PrecisionIntegral)

public export
precisionFixedA : ArmSpec Inner NumericPrecisionDesc [SafeInt, SafeInt]
precisionFixedA = arm "fixed" (kind $ member "precision" intS $ member "scale" intS none) (\[p, s] => PrecisionFixed p s)

public export
bytesUnboundedA : ArmSpec Inner ByteBoundDesc []
bytesUnboundedA = arm "unbounded" (kind none) (\[] => BytesUnbounded)

public export
bytesAtMostA : ArmSpec Inner ByteBoundDesc [SafeInt]
bytesAtMostA = arm "atMost" (member "bytes" intS $ kind none) (\[b] => BytesAtMost b)

public export
contentOpaqueA : ArmSpec Inner ByteContent []
contentOpaqueA = arm "opaque" (kind none) (\[] => ContentOpaque)

public export
contentUtf8A : ArmSpec Inner ByteContent []
contentUtf8A = arm "utf8" (kind none) (\[] => ContentUtf8)

public export
subsetEveryA : ArmSpec Inner EnumSubsetDesc []
subsetEveryA = arm "every" (kind none) (\[] => SubsetEvery)

public export
subsetSomeA : ArmSpec Inner EnumSubsetDesc [NonEmpty Name]
subsetSomeA = arm "some" (kind $ member "values" (set1 nameS) none) (\[vs] => SubsetSome vs)

public export
patternF : Fields Inner NoKind [PatternFlags, String]
patternF = member "flags" (SLeaf LPatternFlags) $ member "source" textS none

||| A scalar kind's arm: its text is its tag.
public export
scalarWire : ScalarKind -> WireName
scalarWire ScalarBool = wire "bool"
scalarWire ScalarInt2 = wire "int2"
scalarWire ScalarInt4 = wire "int4"
scalarWire ScalarInt8 = wire "int8"
scalarWire ScalarNatural = wire "natural"
scalarWire ScalarFloat4 = wire "float4"
scalarWire ScalarFloat8 = wire "float8"
scalarWire ScalarMoney = wire "money"
scalarWire ScalarDate = wire "date"
scalarWire ScalarTimestamp = wire "timestamp"
scalarWire ScalarUuid = wire "uuid"
scalarWire ScalarSha256 = wire "sha256"
scalarWire ScalarInet = wire "inet"
scalarWire ScalarCidr = wire "cidr"

||| A scalar type's arm: its tag, no member beside `kind`, for every scalar alike.
public export
scalarA : (k : ScalarKind) -> ArmSpec Inner TypeDesc []
scalarA k = MkArm (scalarWire k) (kind none) (\[] => TypeScalar k)

public export
typeNumericA : ArmSpec Inner TypeDesc [NumericPrecisionDesc]
typeNumericA = arm "numeric" (kind $ member "precision" (knot KNumericPrecision) none) (\[p] => TypeNumeric p)

public export
typeTextA : ArmSpec Inner TypeDesc [ByteBoundDesc, List PatternDesc]
typeTextA = arm "text" (member "bytes" (knot KByteBound) $ kind $ member "patterns" (setOf (knot KPattern)) none)
  (\[b, ps] => TypeText ps b)

public export
typeRangeA : ArmSpec Inner TypeDesc [TypeDesc]
typeRangeA = arm "range" (member "endpoint" (knot KType) $ kind none) (\[e] => TypeRange e)

public export
typeVectorA : ArmSpec Inner TypeDesc [SafeInt]
typeVectorA = arm "vector" (member "dimensions" intS $ kind none) (\[d] => TypeVector d)

public export
typeByteaA : ArmSpec Inner TypeDesc [ByteBoundDesc, ByteContent]
typeByteaA = arm "bytea" (member "bytes" (knot KByteBound) $ member "content" (knot KByteContent) $ kind none)
  (\[b, c] => TypeBytea b c)

public export
typeSearchA : ArmSpec Inner TypeDesc [SearchConfig]
typeSearchA = arm "search" (member "configuration" (word searchWords) $ kind none) (\[c] => TypeSearch c)

public export
typeRefinementA : ArmSpec Inner TypeDesc [Name]
typeRefinementA = arm "refinement" (kind $ member "name" nameS none) (\[n] => TypeRefinement n)

public export
typeSumA : ArmSpec Inner TypeDesc [Name]
typeSumA = arm "sum" (kind $ member "name" nameS none) (\[n] => TypeSum n)

public export
typeEnumA : ArmSpec Inner TypeDesc [Name, EnumSubsetDesc]
typeEnumA = arm "enum" (kind $ member "name" nameS $ member "only" (knot KEnumSubset) none) (\[n, o] => TypeEnum n o)

public export
typeSetA : ArmSpec Inner TypeDesc [Name]
typeSetA = arm "set" (member "enumeration" nameS $ kind none) (\[e] => TypeSet e)

public export
typePatternA : ArmSpec Inner TypeDesc [List MatchFlag]
typePatternA = arm "pattern" (member "flags" (setOf (word matchFlagWords)) $ kind none) (\[f] => TypePattern f)

public export
attributeF : Fields Inner NoKind [Name, TypeDesc]
attributeF = member "name" nameS $ member "type" (knot KType) none

------------------------------------------------------------------------------------------------------------------------
-- 2.5 Expressions (knots)
------------------------------------------------------------------------------------------------------------------------

public export
valueTextA : ArmSpec Inner ValueDesc [String]
valueTextA = arm "text" (kind $ member "text" textS none) (\[t] => ValueText t)

public export
valueIntegerA : ArmSpec Inner ValueDesc [IntegerText]
valueIntegerA = arm "integer" (member "integer" (SLeaf LIntegerText) $ kind none) (\[i] => ValueInteger i)

public export
valueDecimalA : ArmSpec Inner ValueDesc [DecimalText]
valueDecimalA = arm "decimal" (member "decimal" (SLeaf LDecimalText) $ kind none) (\[d] => ValueDecimal d)

public export
valueBooleanA : ArmSpec Inner ValueDesc [Bool]
valueBooleanA = arm "boolean" (member "boolean" (SLeaf LBool) $ kind none) (\[b] => ValueBoolean b)

public export
valueTypedA : ArmSpec Inner ValueDesc [String, TypeDesc]
valueTypedA = arm "typed" (kind $ member "text" textS $ member "type" (knot KType) none) (\[x, t] => ValueTyped t x)

||| An expression arm of one attribute name.
public export
attributeOnly : {a : Type} -> (s : String) -> {auto 0 ok : isWireName s = True} -> (Name -> a) -> ArmSpec Inner a [Name]
attributeOnly s f = arm s (member "attribute" nameS $ kind none) (\[n] => f n)

public export
exprAttributeA : ArmSpec Inner ExprDesc [SafeNat, Name]
exprAttributeA = arm "attribute" (member "atom" (SLeaf LSafeNat) $ member "attribute" nameS $ kind none)
  (\[a, n] => ExprAttribute a n)

public export
exprOuterA : ArmSpec Inner ExprDesc [Name]
exprOuterA = attributeOnly "outer" ExprOuter

public export
exprParamA : ArmSpec Inner ExprDesc [Name]
exprParamA = arm "param" (kind $ member "name" nameS none) (\[n] => ExprParam n)

public export
exprClaimA : ArmSpec Inner ExprDesc [Name, Name]
exprClaimA = arm "claim" (member "attribute" nameS $ member "claims" nameS $ kind none) (\[a, c] => ExprClaim c a)

public export
exprValueA : ArmSpec Inner ExprDesc []
exprValueA = arm "value" (kind none) (\[] => ExprValue)

public export
exprFieldA : ArmSpec Inner ExprDesc [Name]
exprFieldA = attributeOnly "field" ExprField

public export
exprRowA : ArmSpec Inner ExprDesc [Name]
exprRowA = attributeOnly "row" ExprRow

public export
exprInputA : ArmSpec Inner ExprDesc [Name]
exprInputA = attributeOnly "input" ExprInput

public export
exprOutputA : ArmSpec Inner ExprDesc [Name]
exprOutputA = attributeOnly "output" ExprOutput

public export
exprElementA : ArmSpec Inner ExprDesc []
exprElementA = arm "element" (kind none) (\[] => ExprElement)

public export
exprElementAttributeA : ArmSpec Inner ExprDesc [Name]
exprElementAttributeA = attributeOnly "elementAttribute" ExprElementAttribute

public export
exprTransactionTimeA : ArmSpec Inner ExprDesc []
exprTransactionTimeA = arm "transactionTime" (kind none) (\[] => ExprTransactionTime)

public export
exprLiteralA : ArmSpec Inner ExprDesc [ValueDesc]
exprLiteralA = arm "literal" (kind $ member "value" (knot KValue) none) (\[v] => ExprLiteral v)

public export
exprComputeA : ArmSpec Inner ExprDesc [List ExprDesc, ComputeFn]
exprComputeA = arm "compute" (member "args" (seqOf (knot KExpr)) $ member "fn" (word computeWords) $ kind none)
  (\[as, f] => ExprCompute f as)

public export
exprCompareA : ArmSpec Inner ExprDesc [ExprDesc, CompareOp, ExprDesc]
exprCompareA = arm "compare" (kind $ member "left" (knot KExpr) $ member "op" (word compareWords) $ member "right" (knot KExpr) none)
  (\[l, o, r] => ExprCompare o l r)

public export
exprAndA : ArmSpec Inner ExprDesc [NonEmpty ExprDesc]
exprAndA = arm "and" (member "args" (set1 (knot KExpr)) $ kind none) (\[as] => ExprAnd as)

public export
exprOrA : ArmSpec Inner ExprDesc [NonEmpty ExprDesc]
exprOrA = arm "or" (member "args" (set1 (knot KExpr)) $ kind none) (\[as] => ExprOr as)

public export
exprNotA : ArmSpec Inner ExprDesc [ExprDesc]
exprNotA = arm "not" (member "arg" (knot KExpr) $ kind none) (\[a] => ExprNot a)

public export
exprCondA : ArmSpec Inner ExprDesc [ExprDesc, ExprDesc, ExprDesc]
exprCondA = arm "cond" (kind $ member "pred" (knot KExpr) $ member "whenFalse" (knot KExpr) $ member "whenTrue" (knot KExpr) none)
  (\[p, f, t] => ExprCond p t f)

public export
exprBetweenA : ArmSpec Inner ExprDesc [ExprDesc, ExprDesc, ExprDesc]
exprBetweenA = arm "between" (member "arg" (knot KExpr) $ member "high" (knot KExpr) $ kind $ member "low" (knot KExpr) none)
  (\[a, h, l] => ExprBetween a l h)

public export
exprInA : ArmSpec Inner ExprDesc [ExprDesc, NonEmpty ValueDesc]
exprInA = arm "in" (member "arg" (knot KExpr) $ kind $ member "values" (set1 (knot KValue)) none) (\[a, vs] => ExprIn a vs)

public export
exprCastA : ArmSpec Inner ExprDesc [ExprDesc, TypeDesc]
exprCastA = arm "cast" (member "arg" (knot KExpr) $ kind $ member "to" (knot KType) none) (\[a, t] => ExprCast t a)

public export
exprSemijoinA : ArmSpec Inner ExprDesc [List BindingDesc, SourceDesc]
exprSemijoinA = arm "semijoin" (member "bindings" (setOf (knot KBinding)) $ kind $ member "source" (knot KSource) none)
  (\[bs, s] => ExprSemijoin s bs)

public export
exprAntijoinA : ArmSpec Inner ExprDesc [List BindingDesc, SourceDesc]
exprAntijoinA = arm "antijoin" (member "bindings" (setOf (knot KBinding)) $ kind $ member "source" (knot KSource) none)
  (\[bs, s] => ExprAntijoin s bs)

public export
exprCallA : ArmSpec Inner ExprDesc [List ArgumentDesc, Name]
exprCallA = arm "call" (member "args" (setOf (knot KArgument)) $ member "function" nameS $ kind none)
  (\[as, f] => ExprCall f as)

public export
exprConstantAtA : ArmSpec Inner ExprDesc [Name, NonEmpty ExprDesc, Name]
exprConstantAtA =
  arm "constantAt" (member "attribute" nameS $ member "key" (seq1 (knot KExpr)) $ kind $ member "relation" nameS none)
    (\[a, k, r] => ExprConstantAt r a k)

public export
exprConstantHasA : ArmSpec Inner ExprDesc [NonEmpty ExprDesc, Name]
exprConstantHasA = arm "constantHas" (member "key" (seq1 (knot KExpr)) $ kind $ member "relation" nameS none)
  (\[k, r] => ExprConstantHas r k)

public export
exprSumTagA : ArmSpec Inner ExprDesc [ExprDesc]
exprSumTagA = arm "sumTag" (member "arg" (knot KExpr) $ kind none) (\[a] => ExprSumTag a)

public export
exprSumAttributeA : ArmSpec Inner ExprDesc [ExprDesc, Name, Name]
exprSumAttributeA = arm "sumAttribute" (member "arg" (knot KExpr) $ member "attribute" nameS $ kind $ member "tag" nameS none)
  (\[a, n, t] => ExprSumAttribute a t n)

public export
exprSumMakeA : ArmSpec Inner ExprDesc [List ArgumentDesc, Name, Name]
exprSumMakeA = arm "sumMake" (member "attributes" (setOf (knot KArgument)) $ kind $ member "sum" nameS $ member "tag" nameS none)
  (\[as, s, t] => ExprSumMake s t as)

public export
exprCasesA : ArmSpec Inner ExprDesc [NonEmpty CaseArmDesc, ExprDesc]
exprCasesA = arm "cases" (member "arms" (set1 (knot KCaseArm)) $ kind $ member "subject" (knot KExpr) none)
  (\[as, s] => ExprCases s as)

public export
bindingF : Fields Inner NoKind [Name, ExprDesc]
bindingF = member "attribute" nameS $ member "value" (knot KExpr) none

public export
argumentF : Fields Inner NoKind [Name, ExprDesc]
argumentF = member "name" nameS $ member "value" (knot KExpr) none

public export
caseArmF : Fields Inner NoKind [Name, ExprDesc]
caseArmF = member "tag" nameS $ member "value" (knot KExpr) none

public export
rowsArgumentF : Fields Inner NoKind [Name, RelationExprDesc]
rowsArgumentF = member "name" nameS $ member "value" (knot KRelation) none

public export
sourceRelationA : ArmSpec Inner SourceDesc [Name]
sourceRelationA = arm "relation" (kind $ member "name" nameS none) (\[n] => SourceRelation n)

public export
sourceQueryA : ArmSpec Inner SourceDesc [List ArgumentDesc, Name, List RowsArgumentDesc]
sourceQueryA =
  arm "query" (member "bind" (setOf (knot KArgument)) $ kind $ member "name" nameS $ member "rows" (setOf (knot KRowsArgument)) none)
    (\[bs, n, rs] => SourceQuery n bs rs)

public export
sourceRelationParamA : ArmSpec Inner SourceDesc [Name]
sourceRelationParamA = arm "relationParam" (kind $ member "name" nameS none) (\[n] => SourceRelationParam n)

public export
sourceLetA : ArmSpec Inner SourceDesc [Name]
sourceLetA = arm "let" (kind $ member "name" nameS none) (\[n] => SourceLet n)

public export
sourceSelfA : ArmSpec Inner SourceDesc []
sourceSelfA = arm "self" (kind none) (\[] => SourceSelf)

public export
sourceCallA : ArmSpec Inner SourceDesc [List ArgumentDesc, Name]
sourceCallA = arm "call" (member "args" (setOf (knot KArgument)) $ member "function" nameS $ kind none)
  (\[as, f] => SourceCall f as)

public export
separatorS : {v : Stratum} -> Spec v Separator
separatorS = SLeaf LSeparator

public export
sourceRestA : ArmSpec Inner SourceDesc [ExprDesc, ExprDesc]
sourceRestA = arm "rest" (kind $ member "prefix" (knot KExpr) $ member "text" (knot KExpr) none)
  (\[p, t] => SourceBuiltin (BuiltinRest t p))

public export
sourceSeriesA : ArmSpec Inner SourceDesc [ExprDesc, ExprDesc]
sourceSeriesA = arm "series" (member "high" (knot KExpr) $ kind $ member "low" (knot KExpr) none)
  (\[h, l] => SourceBuiltin (BuiltinSeries l h))

public export
sourceSplitA : ArmSpec Inner SourceDesc [Separator, ExprDesc]
sourceSplitA = arm "split" (kind $ member "separator" separatorS $ member "text" (knot KExpr) none)
  (\[s, t] => SourceBuiltin (BuiltinSplit t s))

public export
sourceSplitLastA : ArmSpec Inner SourceDesc [Separator, ExprDesc]
sourceSplitLastA = arm "splitLast" (kind $ member "separator" separatorS $ member "text" (knot KExpr) none)
  (\[s, t] => SourceBuiltin (BuiltinSplitLast t s))

public export
sourceTokensA : ArmSpec Inner SourceDesc [ExprDesc]
sourceTokensA = arm "tokens" (kind $ member "text" (knot KExpr) none) (\[t] => SourceBuiltin (BuiltinTokens t))

public export
sourceAddedA : ArmSpec Inner SourceDesc [Name]
sourceAddedA = arm "added" (kind $ member "relation" nameS none) (\[r] => SourceAdded r)

------------------------------------------------------------------------------------------------------------------------
-- 2.6 Relation expressions (knots)
------------------------------------------------------------------------------------------------------------------------

public export
headTermA : ArmSpec Inner HeadDesc [ExprDesc]
headTermA = arm "term" (kind $ member "value" (knot KExpr) none) (\[v] => HeadTerm v)

public export
headCountA : ArmSpec Inner HeadDesc []
headCountA = arm "count" (kind none) (\[] => HeadCount)

public export
headAggregateA : ArmSpec Inner HeadDesc [ExprDesc, AggregateFn]
headAggregateA = arm "aggregate" (member "arg" (knot KExpr) $ member "fn" (word aggregateWords) $ kind none)
  (\[a, f] => HeadAggregate f a)

public export
projectedF : Fields Inner NoKind [HeadDesc, Name]
projectedF = member "head" (knot KHead) $ member "name" nameS none

public export
atomF : Fields Inner NoKind [List BindingDesc, SourceDesc]
atomF = member "bindings" (setOf (knot KBinding)) $ member "source" (knot KSource) none

public export
ruleF : Fields Inner NoKind [List AtomDesc, NonEmpty ProjectedDesc, List ExprDesc]
ruleF = member "atoms" (seqOf (knot KAtom)) $ member "projection" (set1 (knot KProjected)) $
        member "selection" (setOf (knot KExpr)) none

public export
orderingF : Fields Inner NoKind [Name, Direction]
orderingF = member "attribute" nameS $ member "direction" (word directionWords) none

public export
countLiteralA : ArmSpec Inner CountDesc [SafeInt]
countLiteralA = arm "literal" (member "count" intS $ kind none) (\[n] => CountLiteral n)

public export
countParamA : ArmSpec Inner CountDesc [Name]
countParamA = arm "param" (kind $ member "name" nameS none) (\[n] => CountParam n)

public export
relRulesA : ArmSpec Inner RelationExprDesc [NonEmpty RuleDesc]
relRulesA = arm "rules" (member "arms" (set1 (knot KRule)) $ kind none) (\[rs] => RelRules rs)

||| A constant relation: its heading a set, each tuple's values in the heading's canonical order.
public export
relValuesA : ArmSpec Inner RelationExprDesc [ValuesBody]
relValuesA = arm "values" FValues (\[MkValuesBody h ok ts] => RelValues h ok ts)

public export
relRecursiveA : ArmSpec Inner RelationExprDesc [NonEmpty RuleDesc, NonEmpty AttributeDesc, NonEmpty RuleDesc]
relRecursiveA =
  arm "recursive" (member "base" (set1 (knot KRule)) $ member "heading" (set1 (knot KAttribute)) $
                   member "inductive" (set1 (knot KRule)) $ kind none)
    (\[b, h, i] => RelRecursive h b i)

public export
relNestA : ArmSpec Inner RelationExprDesc [Cardinality, RelationExprDesc, RelationExprDesc, Name]
relNestA =
  arm "nest" (member "cardinality" (word cardinalityWords) $ member "child" (knot KRelation) $
              member "input" (knot KRelation) $ kind $ member "name" nameS none)
    (\[c, ch, i, n] => RelNest i n c ch)

public export
relOrderA : ArmSpec Inner RelationExprDesc [NonEmpty OrderingDesc, RelationExprDesc]
relOrderA = arm "order" (member "by" (seq1 (knot KOrdering)) $ member "input" (knot KRelation) $ kind none)
  (\[by, i] => RelOrder i by)

public export
relTakeA : ArmSpec Inner RelationExprDesc [CountDesc, RelationExprDesc]
relTakeA = arm "take" (member "count" (knot KCount) $ member "input" (knot KRelation) $ kind none)
  (\[c, i] => RelTake i c)

public export
relNearestA : ArmSpec Inner RelationExprDesc [Name, CountDesc, RelationExprDesc]
relNearestA = arm "nearest" (member "by" nameS $ member "count" (knot KCount) $ member "input" (knot KRelation) $ kind none)
  (\[by, c, i] => RelNearest i by c)

public export
relPageA : ArmSpec Inner RelationExprDesc [NonEmpty OrderingDesc, PageForm, RelationExprDesc]
relPageA =
  arm "page" (member "by" (seq1 (knot KOrdering)) $ member "form" (word pageFormWords) $
              member "input" (knot KRelation) $ kind none)
    (\[by, f, i] => RelPage i by f)

------------------------------------------------------------------------------------------------------------------------
-- 2.10 Spawns (knots)
------------------------------------------------------------------------------------------------------------------------

public export
spawnOneA : ArmSpec Inner SpawnDesc [List ArgumentDesc, Name]
spawnOneA = arm "one" (member "input" (setOf (knot KArgument)) $ kind $ member "target" nameS none)
  (\[i, t] => SpawnOne t i)

public export
spawnEachA : ArmSpec Inner SpawnDesc [List ArgumentDesc, SpawnOf, Name, Name]
spawnEachA =
  arm "each" (member "input" (setOf (knot KArgument)) $ kind $ member "of" (word spawnOfWords) $
              member "sequence" nameS $ member "target" nameS none)
    (\[i, o, s, t] => SpawnEach o s t i)

public export
spawnByArmA : ArmSpec Inner SpawnDesc [NonEmpty ArmSpawnsDesc, Name]
spawnByArmA = arm "byArm" (member "arms" (set1 (knot KArmSpawns)) $ member "attribute" nameS $ kind none)
  (\[as, a] => SpawnByArm a as)

public export
armSpawnsF : Fields Inner NoKind [List SpawnDesc, Name]
armSpawnsF = member "spawns" (seqOf (knot KSpawn)) $ member "tag" nameS none

------------------------------------------------------------------------------------------------------------------------
-- The knots' shapes
------------------------------------------------------------------------------------------------------------------------

public export
KnotArms : Knot -> List (List Type)
KnotArms KType =
  [ [], [], [], [], [], [], [], [], [], [], [], [], [], []
  , [NumericPrecisionDesc], [ByteBoundDesc, List PatternDesc], [TypeDesc], [SafeInt], [ByteBoundDesc, ByteContent]
  , [SearchConfig], [Name], [Name], [Name, EnumSubsetDesc], [Name], [List MatchFlag] ]
KnotArms KNumericPrecision = [[], [], [SafeInt, SafeInt]]
KnotArms KByteBound = [[], [SafeInt]]
KnotArms KByteContent = [[], []]
KnotArms KEnumSubset = [[], [NonEmpty Name]]
KnotArms KPattern = [[PatternFlags, String]]
KnotArms KAttribute = [[Name, TypeDesc]]
KnotArms KValue = [[String], [IntegerText], [DecimalText], [Bool], [String, TypeDesc]]
KnotArms KExpr =
  [ [SafeNat, Name], [Name], [Name], [Name, Name], [], [Name], [Name], [Name], [Name], [], [Name], [], [ValueDesc]
  , [List ExprDesc, ComputeFn], [ExprDesc, CompareOp, ExprDesc], [NonEmpty ExprDesc], [NonEmpty ExprDesc], [ExprDesc]
  , [ExprDesc, ExprDesc, ExprDesc], [ExprDesc, ExprDesc, ExprDesc], [ExprDesc, NonEmpty ValueDesc], [ExprDesc, TypeDesc]
  , [List BindingDesc, SourceDesc], [List BindingDesc, SourceDesc], [List ArgumentDesc, Name]
  , [Name, NonEmpty ExprDesc, Name], [NonEmpty ExprDesc, Name], [ExprDesc], [ExprDesc, Name, Name]
  , [List ArgumentDesc, Name, Name], [NonEmpty CaseArmDesc, ExprDesc] ]
KnotArms KBinding = [[Name, ExprDesc]]
KnotArms KArgument = [[Name, ExprDesc]]
KnotArms KRowsArgument = [[Name, RelationExprDesc]]
KnotArms KCaseArm = [[Name, ExprDesc]]
KnotArms KSource =
  [ [Name], [List ArgumentDesc, Name, List RowsArgumentDesc], [Name], [Name], [], [List ArgumentDesc, Name], [ExprDesc, ExprDesc], [ExprDesc, ExprDesc]
  , [Separator, ExprDesc], [Separator, ExprDesc], [ExprDesc], [Name] ]
KnotArms KRelation =
  [ [NonEmpty RuleDesc], [ValuesBody]
  , [NonEmpty RuleDesc, NonEmpty AttributeDesc, NonEmpty RuleDesc], [Cardinality, RelationExprDesc, RelationExprDesc, Name]
  , [NonEmpty OrderingDesc, RelationExprDesc], [CountDesc, RelationExprDesc], [Name, CountDesc, RelationExprDesc]
  , [NonEmpty OrderingDesc, PageForm, RelationExprDesc] ]
KnotArms KRule = [[List AtomDesc, NonEmpty ProjectedDesc, List ExprDesc]]
KnotArms KAtom = [[List BindingDesc, SourceDesc]]
KnotArms KProjected = [[HeadDesc, Name]]
KnotArms KHead = [[ExprDesc], [], [ExprDesc, AggregateFn]]
KnotArms KOrdering = [[Name, Direction]]
KnotArms KCount = [[SafeInt], [Name]]
KnotArms KSpawn = [[List ArgumentDesc, Name], [List ArgumentDesc, SpawnOf, Name, Name], [NonEmpty ArmSpawnsDesc, Name]]
KnotArms KArmSpawns = [[List SpawnDesc, Name]]

public export
knotShape : (k : Knot) -> Shape Inner (KnotTy k) (KnotArms k)
knotShape KType = Sum $
  ACons (scalarA ScalarBool) $ ACons (scalarA ScalarInt2) $ ACons (scalarA ScalarInt4) $ ACons (scalarA ScalarInt8) $
  ACons (scalarA ScalarNatural) $ ACons (scalarA ScalarFloat4) $ ACons (scalarA ScalarFloat8) $
  ACons (scalarA ScalarMoney) $ ACons (scalarA ScalarDate) $ ACons (scalarA ScalarTimestamp) $
  ACons (scalarA ScalarUuid) $ ACons (scalarA ScalarSha256) $ ACons (scalarA ScalarInet) $ ACons (scalarA ScalarCidr) $
  ACons typeNumericA $ ACons typeTextA $ ACons typeRangeA $ ACons typeVectorA $ ACons typeByteaA $ ACons typeSearchA $
  ACons typeRefinementA $ ACons typeSumA $ ACons typeEnumA $ ACons typeSetA $ ALast typePatternA
knotShape KNumericPrecision = Sum $ ACons precisionAnyA $ ACons precisionIntegralA $ ALast precisionFixedA
knotShape KByteBound = Sum $ ACons bytesUnboundedA $ ALast bytesAtMostA
knotShape KByteContent = Sum $ ACons contentOpaqueA $ ALast contentUtf8A
knotShape KEnumSubset = Sum $ ACons subsetEveryA $ ALast subsetSomeA
knotShape KPattern = Record patternF (\[f, s] => MkPattern s f)
knotShape KAttribute = Record attributeF (\[n, t] => MkAttribute n t)
knotShape KValue = Sum $ ACons valueTextA $ ACons valueIntegerA $ ACons valueDecimalA $ ACons valueBooleanA $ ALast valueTypedA
knotShape KExpr = Sum $
  ACons exprAttributeA $ ACons exprOuterA $ ACons exprParamA $ ACons exprClaimA $ ACons exprValueA $ ACons exprFieldA $
  ACons exprRowA $ ACons exprInputA $ ACons exprOutputA $ ACons exprElementA $ ACons exprElementAttributeA $
  ACons exprTransactionTimeA $ ACons exprLiteralA $ ACons exprComputeA $ ACons exprCompareA $ ACons exprAndA $
  ACons exprOrA $ ACons exprNotA $ ACons exprCondA $ ACons exprBetweenA $ ACons exprInA $ ACons exprCastA $
  ACons exprSemijoinA $ ACons exprAntijoinA $ ACons exprCallA $ ACons exprConstantAtA $ ACons exprConstantHasA $
  ACons exprSumTagA $ ACons exprSumAttributeA $ ACons exprSumMakeA $ ALast exprCasesA
knotShape KBinding = Record bindingF (\[a, v] => MkBinding a v)
knotShape KArgument = Record argumentF (\[n, v] => MkArgument n v)
knotShape KRowsArgument = Record rowsArgumentF (\[n, v] => MkRowsArgument n v)
knotShape KCaseArm = Record caseArmF (\[t, v] => MkCaseArm t v)
knotShape KSource = Sum $
  ACons sourceRelationA $ ACons sourceQueryA $ ACons sourceRelationParamA $ ACons sourceLetA $ ACons sourceSelfA $ ACons sourceCallA $
  ACons sourceRestA $ ACons sourceSeriesA $ ACons sourceSplitA $ ACons sourceSplitLastA $ ACons sourceTokensA $ ALast sourceAddedA
knotShape KRelation = Sum $
  ACons relRulesA $ ACons relValuesA $ ACons relRecursiveA $ ACons relNestA $ ACons relOrderA $ ACons relTakeA $
  ACons relNearestA $ ALast relPageA
knotShape KRule = Record ruleF (\[a, p, s] => MkRule a s p)
knotShape KAtom = Record atomF (\[b, s] => MkAtom s b)
knotShape KProjected = Record projectedF (\[h, n] => MkProjected n h)
knotShape KHead = Sum $ ACons headTermA $ ACons headCountA $ ALast headAggregateA
knotShape KOrdering = Record orderingF (\[a, d] => MkOrdering a d)
knotShape KCount = Sum $ ACons countLiteralA $ ALast countParamA
knotShape KSpawn = Sum $ ACons spawnOneA $ ACons spawnEachA $ ALast spawnByArmA
knotShape KArmSpawns = Record armSpawnsF (\[ss, t] => MkArmSpawns t ss)

||| Every knot's member names ascend and its tags are distinct: decided on the literals when this module compiles.
export
0 knotsAscend : (k : Knot) -> shapeAscends (knotShape k) = True
knotsAscend KType = Refl
knotsAscend KNumericPrecision = Refl
knotsAscend KByteBound = Refl
knotsAscend KByteContent = Refl
knotsAscend KEnumSubset = Refl
knotsAscend KPattern = Refl
knotsAscend KAttribute = Refl
knotsAscend KValue = Refl
knotsAscend KExpr = Refl
knotsAscend KBinding = Refl
knotsAscend KArgument = Refl
knotsAscend KRowsArgument = Refl
knotsAscend KCaseArm = Refl
knotsAscend KSource = Refl
knotsAscend KRelation = Refl
knotsAscend KRule = Refl
knotsAscend KAtom = Refl
knotsAscend KProjected = Refl
knotsAscend KHead = Refl
knotsAscend KOrdering = Refl
knotsAscend KCount = Refl
knotsAscend KSpawn = Refl
knotsAscend KArmSpawns = Refl

------------------------------------------------------------------------------------------------------------------------
-- The knots' writers: structurally recursive, one clause per constructor, each the arm's node from its members'
-- encodings in the arm's field order
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| A value of a spec inside a knot.
  public export
  encodeIn : {0 a : Type} -> Spec Inner a -> a -> Json
  encodeIn (SLeaf l) x = encodeLeaf l x
  encodeIn (SList Sequence s) xs = JArray (encodeInList s xs)
  encodeIn (SList Set s) xs = setJson (encodeInList s xs)
  encodeIn (SList1 Sequence s) (MkNonEmpty x xs) = JArray (encodeIn s x :: encodeInList s xs)
  encodeIn (SList1 Set s) (MkNonEmpty x xs) = setJson (encodeIn s x :: encodeInList s xs)
  encodeIn (SKnot k) x = encodeKnot k x
  encodeIn (SObj _) _ impossible

  public export
  encodeInList : {0 a : Type} -> Spec Inner a -> List a -> List Json
  encodeInList _ [] = []
  encodeInList s (x :: xs) = encodeIn s x :: encodeInList s xs

  public export
  encodeKnot : (k : Knot) -> KnotTy k -> Json
  encodeKnot KType x = encodeType x
  encodeKnot KNumericPrecision x = encodeNumericPrecision x
  encodeKnot KByteBound x = encodeByteBound x
  encodeKnot KByteContent x = encodeByteContent x
  encodeKnot KEnumSubset x = encodeEnumSubset x
  encodeKnot KPattern x = encodePattern x
  encodeKnot KAttribute x = encodeAttribute x
  encodeKnot KValue x = encodeValue x
  encodeKnot KExpr x = encodeExpr x
  encodeKnot KBinding x = encodeBinding x
  encodeKnot KArgument x = encodeArgument x
  encodeKnot KRowsArgument x = encodeRowsArgument x
  encodeKnot KCaseArm x = encodeCaseArm x
  encodeKnot KSource x = encodeSource x
  encodeKnot KRelation x = encodeRelation x
  encodeKnot KRule x = encodeRule x
  encodeKnot KAtom x = encodeAtom x
  encodeKnot KProjected x = encodeProjected x
  encodeKnot KHead x = encodeHead x
  encodeKnot KOrdering x = encodeOrdering x
  encodeKnot KCount x = encodeCount x
  encodeKnot KSpawn x = encodeSpawn x
  encodeKnot KArmSpawns x = encodeArmSpawns x

  public export
  encodeNumericPrecision : NumericPrecisionDesc -> Json
  encodeNumericPrecision PrecisionAny = armNode precisionAnyA []
  encodeNumericPrecision PrecisionIntegral = armNode precisionIntegralA []
  encodeNumericPrecision (PrecisionFixed p s) = armNode precisionFixedA [encodeIn intS p, encodeIn intS s]

  public export
  encodeByteBound : ByteBoundDesc -> Json
  encodeByteBound BytesUnbounded = armNode bytesUnboundedA []
  encodeByteBound (BytesAtMost b) = armNode bytesAtMostA [encodeIn intS b]

  public export
  encodeByteContent : ByteContent -> Json
  encodeByteContent ContentOpaque = armNode contentOpaqueA []
  encodeByteContent ContentUtf8 = armNode contentUtf8A []

  public export
  encodeEnumSubset : EnumSubsetDesc -> Json
  encodeEnumSubset SubsetEvery = armNode subsetEveryA []
  encodeEnumSubset (SubsetSome vs) = armNode subsetSomeA [encodeIn (set1 nameS) vs]

  public export
  encodePattern : PatternDesc -> Json
  encodePattern (MkPattern s f) = recordNode patternF [encodeIn (SLeaf LPatternFlags) f, encodeIn textS s]

  public export
  encodeType : TypeDesc -> Json
  encodeType (TypeScalar k) = armNode (scalarA k) []
  encodeType (TypeNumeric p) = armNode typeNumericA [encodeNumericPrecision p]
  encodeType (TypeText ps b) = armNode typeTextA [encodeByteBound b, encodeIn (setOf (knot KPattern)) ps]
  encodeType (TypeRange e) = armNode typeRangeA [encodeType e]
  encodeType (TypeVector d) = armNode typeVectorA [encodeIn intS d]
  encodeType (TypeBytea b c) = armNode typeByteaA [encodeByteBound b, encodeByteContent c]
  encodeType (TypeSearch c) = armNode typeSearchA [encodeIn (word searchWords) c]
  encodeType (TypeRefinement n) = armNode typeRefinementA [encodeIn nameS n]
  encodeType (TypeSum n) = armNode typeSumA [encodeIn nameS n]
  encodeType (TypeEnum n o) = armNode typeEnumA [encodeIn nameS n, encodeEnumSubset o]
  encodeType (TypeSet e) = armNode typeSetA [encodeIn nameS e]
  encodeType (TypePattern f) = armNode typePatternA [encodeIn (setOf (word matchFlagWords)) f]

  public export
  encodeAttribute : AttributeDesc -> Json
  encodeAttribute (MkAttribute n t) = recordNode attributeF [encodeIn nameS n, encodeType t]

  ||| A constant relation's heading after its first attribute, as built.
  public export
  encodeHeading : List AttributeDesc -> List Json
  encodeHeading [] = []
  encodeHeading (a :: as) = encodeAttribute a :: encodeHeading as

  ||| A constant relation's tuples, each as long as its heading.
  public export
  encodeTuples : {0 n : Nat} -> List (Vect n ValueDesc) -> List (Vect n Json)
  encodeTuples [] = []
  encodeTuples (t :: ts) = encodeTuple t :: encodeTuples ts

  public export
  encodeTuple : {0 n : Nat} -> Vect n ValueDesc -> Vect n Json
  encodeTuple [] = []
  encodeTuple (v :: vs) = encodeValue v :: encodeTuple vs

  public export
  encodeValue : ValueDesc -> Json
  encodeValue (ValueText t) = armNode valueTextA [encodeIn textS t]
  encodeValue (ValueInteger i) = armNode valueIntegerA [encodeIn (SLeaf LIntegerText) i]
  encodeValue (ValueDecimal d) = armNode valueDecimalA [encodeIn (SLeaf LDecimalText) d]
  encodeValue (ValueBoolean b) = armNode valueBooleanA [encodeIn (SLeaf LBool) b]
  encodeValue (ValueTyped t x) = armNode valueTypedA [encodeIn textS x, encodeType t]

  public export
  encodeExpr : ExprDesc -> Json
  encodeExpr (ExprAttribute a n) = armNode exprAttributeA [encodeIn (SLeaf LSafeNat) a, encodeIn nameS n]
  encodeExpr (ExprOuter n) = armNode exprOuterA [encodeIn nameS n]
  encodeExpr (ExprParam n) = armNode exprParamA [encodeIn nameS n]
  encodeExpr (ExprClaim c a) = armNode exprClaimA [encodeIn nameS a, encodeIn nameS c]
  encodeExpr ExprValue = armNode exprValueA []
  encodeExpr (ExprField n) = armNode exprFieldA [encodeIn nameS n]
  encodeExpr (ExprRow n) = armNode exprRowA [encodeIn nameS n]
  encodeExpr (ExprInput n) = armNode exprInputA [encodeIn nameS n]
  encodeExpr (ExprOutput n) = armNode exprOutputA [encodeIn nameS n]
  encodeExpr ExprElement = armNode exprElementA []
  encodeExpr (ExprElementAttribute n) = armNode exprElementAttributeA [encodeIn nameS n]
  encodeExpr ExprTransactionTime = armNode exprTransactionTimeA []
  encodeExpr (ExprLiteral v) = armNode exprLiteralA [encodeValue v]
  encodeExpr (ExprCompute f as) = armNode exprComputeA [encodeIn (seqOf (knot KExpr)) as, encodeIn (word computeWords) f]
  encodeExpr (ExprCompare o l r) = armNode exprCompareA [encodeExpr l, encodeIn (word compareWords) o, encodeExpr r]
  encodeExpr (ExprAnd as) = armNode exprAndA [encodeIn (set1 (knot KExpr)) as]
  encodeExpr (ExprOr as) = armNode exprOrA [encodeIn (set1 (knot KExpr)) as]
  encodeExpr (ExprNot a) = armNode exprNotA [encodeExpr a]
  encodeExpr (ExprCond p t f) = armNode exprCondA [encodeExpr p, encodeExpr f, encodeExpr t]
  encodeExpr (ExprBetween a l h) = armNode exprBetweenA [encodeExpr a, encodeExpr h, encodeExpr l]
  encodeExpr (ExprIn a vs) = armNode exprInA [encodeExpr a, encodeIn (set1 (knot KValue)) vs]
  encodeExpr (ExprCast t a) = armNode exprCastA [encodeExpr a, encodeType t]
  encodeExpr (ExprSemijoin s bs) = armNode exprSemijoinA [encodeIn (setOf (knot KBinding)) bs, encodeSource s]
  encodeExpr (ExprAntijoin s bs) = armNode exprAntijoinA [encodeIn (setOf (knot KBinding)) bs, encodeSource s]
  encodeExpr (ExprCall f as) = armNode exprCallA [encodeIn (setOf (knot KArgument)) as, encodeIn nameS f]
  encodeExpr (ExprConstantAt r a k) =
    armNode exprConstantAtA [encodeIn nameS a, encodeIn (seq1 (knot KExpr)) k, encodeIn nameS r]
  encodeExpr (ExprConstantHas r k) = armNode exprConstantHasA [encodeIn (seq1 (knot KExpr)) k, encodeIn nameS r]
  encodeExpr (ExprSumTag a) = armNode exprSumTagA [encodeExpr a]
  encodeExpr (ExprSumAttribute a t n) = armNode exprSumAttributeA [encodeExpr a, encodeIn nameS n, encodeIn nameS t]
  encodeExpr (ExprSumMake s t as) =
    armNode exprSumMakeA [encodeIn (setOf (knot KArgument)) as, encodeIn nameS s, encodeIn nameS t]
  encodeExpr (ExprCases s as) = armNode exprCasesA [encodeIn (set1 (knot KCaseArm)) as, encodeExpr s]

  public export
  encodeBinding : BindingDesc -> Json
  encodeBinding (MkBinding a v) = recordNode bindingF [encodeIn nameS a, encodeExpr v]

  public export
  encodeArgument : ArgumentDesc -> Json
  encodeArgument (MkArgument n v) = recordNode argumentF [encodeIn nameS n, encodeExpr v]

  public export
  encodeRowsArgument : RowsArgumentDesc -> Json
  encodeRowsArgument (MkRowsArgument n v) = recordNode rowsArgumentF [encodeIn nameS n, encodeRelation v]

  public export
  encodeCaseArm : CaseArmDesc -> Json
  encodeCaseArm (MkCaseArm t v) = recordNode caseArmF [encodeIn nameS t, encodeExpr v]

  public export
  encodeSource : SourceDesc -> Json
  encodeSource (SourceRelation n) = armNode sourceRelationA [encodeIn nameS n]
  encodeSource (SourceQuery n bs rs) =
    armNode sourceQueryA [encodeIn (setOf (knot KArgument)) bs, encodeIn nameS n, encodeIn (setOf (knot KRowsArgument)) rs]
  encodeSource (SourceRelationParam n) = armNode sourceRelationParamA [encodeIn nameS n]
  encodeSource (SourceLet n) = armNode sourceLetA [encodeIn nameS n]
  encodeSource (SourceAdded r) = armNode sourceAddedA [encodeIn nameS r]
  encodeSource SourceSelf = armNode sourceSelfA []
  encodeSource (SourceCall f as) = armNode sourceCallA [encodeIn (setOf (knot KArgument)) as, encodeIn nameS f]
  encodeSource (SourceBuiltin (BuiltinRest t p)) = armNode sourceRestA [encodeExpr p, encodeExpr t]
  encodeSource (SourceBuiltin (BuiltinSeries l h)) = armNode sourceSeriesA [encodeExpr h, encodeExpr l]
  encodeSource (SourceBuiltin (BuiltinSplit t s)) = armNode sourceSplitA [encodeIn separatorS s, encodeExpr t]
  encodeSource (SourceBuiltin (BuiltinSplitLast t s)) = armNode sourceSplitLastA [encodeIn separatorS s, encodeExpr t]
  encodeSource (SourceBuiltin (BuiltinTokens t)) = armNode sourceTokensA [encodeExpr t]

  public export
  encodeHead : HeadDesc -> Json
  encodeHead (HeadTerm v) = armNode headTermA [encodeExpr v]
  encodeHead HeadCount = armNode headCountA []
  encodeHead (HeadAggregate f a) = armNode headAggregateA [encodeExpr a, encodeIn (word aggregateWords) f]

  public export
  encodeProjected : ProjectedDesc -> Json
  encodeProjected (MkProjected n h) = recordNode projectedF [encodeHead h, encodeIn nameS n]

  public export
  encodeAtom : AtomDesc -> Json
  encodeAtom (MkAtom s bs) = recordNode atomF [encodeIn (setOf (knot KBinding)) bs, encodeSource s]

  public export
  encodeRule : RuleDesc -> Json
  encodeRule (MkRule as s p) =
    recordNode ruleF [encodeIn (seqOf (knot KAtom)) as, encodeIn (set1 (knot KProjected)) p, encodeIn (setOf (knot KExpr)) s]

  public export
  encodeOrdering : OrderingDesc -> Json
  encodeOrdering (MkOrdering a d) = recordNode orderingF [encodeIn nameS a, encodeIn (word directionWords) d]

  public export
  encodeCount : CountDesc -> Json
  encodeCount (CountLiteral n) = armNode countLiteralA [encodeIn intS n]
  encodeCount (CountParam n) = armNode countParamA [encodeIn nameS n]

  ||| A constant relation's heading is written as built: it holds its one order by construction.
  public export
  encodeRelation : RelationExprDesc -> Json
  encodeRelation (RelRules rs) = armNode relRulesA [encodeIn (set1 (knot KRule)) rs]
  encodeRelation (RelValues (MkNonEmpty a as) _ ts) =
    armNode relValuesA (valuesMembers (encodeAttribute a :: encodeHeading as) (encodeTuples ts))
  encodeRelation (RelRecursive h b i) =
    armNode relRecursiveA [encodeIn (set1 (knot KRule)) b, encodeIn (set1 (knot KAttribute)) h, encodeIn (set1 (knot KRule)) i]
  encodeRelation (RelNest i n c ch) =
    armNode relNestA [encodeIn (word cardinalityWords) c, encodeRelation ch, encodeRelation i, encodeIn nameS n]
  encodeRelation (RelOrder i by) = armNode relOrderA [encodeIn (seq1 (knot KOrdering)) by, encodeRelation i]
  encodeRelation (RelTake i c) = armNode relTakeA [encodeCount c, encodeRelation i]
  encodeRelation (RelNearest i by c) = armNode relNearestA [encodeIn nameS by, encodeCount c, encodeRelation i]
  encodeRelation (RelPage i by f) =
    armNode relPageA [encodeIn (seq1 (knot KOrdering)) by, encodeIn (word pageFormWords) f, encodeRelation i]

  public export
  encodeSpawn : SpawnDesc -> Json
  encodeSpawn (SpawnOne t i) = armNode spawnOneA [encodeIn (setOf (knot KArgument)) i, encodeIn nameS t]
  encodeSpawn (SpawnEach o s t i) =
    armNode spawnEachA [encodeIn (setOf (knot KArgument)) i, encodeIn (word spawnOfWords) o, encodeIn nameS s, encodeIn nameS t]
  encodeSpawn (SpawnByArm a as) = armNode spawnByArmA [encodeIn (set1 (knot KArmSpawns)) as, encodeIn nameS a]

  public export
  encodeArmSpawns : ArmSpawnsDesc -> Json
  encodeArmSpawns (MkArmSpawns t ss) = recordNode armSpawnsF [encodeIn (seqOf (knot KSpawn)) ss, encodeIn nameS t]

------------------------------------------------------------------------------------------------------------------------
-- The nodes outside every knot: records and sums, each with its decomposition
------------------------------------------------------------------------------------------------------------------------

public export
obj : {a : Type} -> Obj a -> Spec Outer a
obj o = SObj o

-- 2.2 Refinement, enumerated and sum types

-- 2.2 Refinement, enumerated and sum types

public export
checkArms : Arms Outer CheckDesc [[], [ExprDesc]]
checkArms = ACons (arm "none" (kind none) (\[] => CheckNone))
          $ ALast (arm "check" (kind $ member "predicate" (knot KExpr) none) (\[p] => CheckPredicate p))

public export
checkFrom : CheckDesc -> Choice [[], [ExprDesc]]
checkFrom CheckNone = Here []
checkFrom (CheckPredicate p) = There (Here [p])

0 checkInj : (c : Choice [[], [ExprDesc]]) -> checkFrom (injectArms checkArms c) = c
checkInj (Here []) = Refl
checkInj (There (Here [p])) = Refl

0 checkCovers : (x : CheckDesc) -> injectArms checkArms (checkFrom x) = x
checkCovers CheckNone = Refl
checkCovers (CheckPredicate _) = Refl

public export
checkObj : Obj CheckDesc
checkObj = sumObj checkArms checkFrom checkInj checkCovers Refl

public export
refinementObj : Obj RefinementDesc
refinementObj = recordObj (member "base" (knot KType) $ member "check" (obj checkObj) $ member "name" nameS none)
  (\[b, c, n] => MkRefinement n b c) (\(MkRefinement n b c) => [b, c, n]) (\[_, _, _] => Refl) (\(MkRefinement _ _ _) => Refl) Refl

public export
enumValuesArms : Arms Outer EnumValuesDesc [[NonEmpty Name], [NonEmpty Name]]
enumValuesArms = ACons (arm "ordered" (kind $ member "values" (seq1 nameS) none) (\[vs] => ValuesOrdered vs))
               $ ALast (arm "unordered" (kind $ member "values" (set1 nameS) none) (\[vs] => ValuesUnordered vs))

public export
enumValuesFrom : EnumValuesDesc -> Choice [[NonEmpty Name], [NonEmpty Name]]
enumValuesFrom (ValuesOrdered vs) = Here [vs]
enumValuesFrom (ValuesUnordered vs) = There (Here [vs])

0 enumValuesInj : (c : Choice [[NonEmpty Name], [NonEmpty Name]]) -> enumValuesFrom (injectArms enumValuesArms c) = c
enumValuesInj (Here [_]) = Refl
enumValuesInj (There (Here [_])) = Refl

0 enumValuesCovers : (x : EnumValuesDesc) -> injectArms enumValuesArms (enumValuesFrom x) = x
enumValuesCovers (ValuesOrdered _) = Refl
enumValuesCovers (ValuesUnordered _) = Refl

public export
enumerationObj : Obj EnumerationDesc
enumerationObj =
  recordObj (member "name" nameS $ member "values" (obj (sumObj enumValuesArms enumValuesFrom enumValuesInj enumValuesCovers Refl)) none)
    (\[n, v] => MkEnumeration n v) (\(MkEnumeration n v) => [n, v]) (\[_, _] => Refl) (\(MkEnumeration _ _) => Refl) Refl

public export
sumArmObj : Obj SumArmDesc
sumArmObj =
  recordObj (member "attributes" (setOf (knot KAttribute)) $ member "check" (obj checkObj) $ member "tag" nameS none)
    (\[as, c, t] => MkSumArm t as c) (\(MkSumArm t as c) => [as, c, t]) (\[_, _, _] => Refl) (\(MkSumArm _ _ _) => Refl) Refl

public export
sumTypeObj : Obj SumTypeDesc
sumTypeObj = recordObj (member "arms" (set1 (obj sumArmObj)) $ member "name" nameS $ member "tags" nameS none)
  (\[as, n, t] => MkSumType n t as) (\(MkSumType n t as) => [as, n, t]) (\[_, _, _] => Refl) (\(MkSumType _ _ _) => Refl) Refl

-- 2.6 Queries

public export
paramTypeArms : Arms Outer ParamTypeDesc [[TypeDesc], [NonEmpty AttributeDesc]]
paramTypeArms = ACons (arm "scalar" (kind $ member "type" (knot KType) none) (\[t] => ParamScalar t))
              $ ALast (arm "relation" (member "heading" (set1 (knot KAttribute)) $ kind none) (\[h] => ParamRelation h))

public export
paramTypeFrom : ParamTypeDesc -> Choice [[TypeDesc], [NonEmpty AttributeDesc]]
paramTypeFrom (ParamScalar t) = Here [t]
paramTypeFrom (ParamRelation h) = There (Here [h])

0 paramTypeInj : (c : Choice [[TypeDesc], [NonEmpty AttributeDesc]]) -> paramTypeFrom (injectArms paramTypeArms c) = c
paramTypeInj (Here [_]) = Refl
paramTypeInj (There (Here [_])) = Refl

0 paramTypeCovers : (x : ParamTypeDesc) -> injectArms paramTypeArms (paramTypeFrom x) = x
paramTypeCovers (ParamScalar _) = Refl
paramTypeCovers (ParamRelation _) = Refl

public export
paramObj : Obj ParamDesc
paramObj =
  recordObj (member "name" nameS $ member "type" (obj (sumObj paramTypeArms paramTypeFrom paramTypeInj paramTypeCovers Refl)) none)
    (\[n, t] => MkParam n t) (\(MkParam n t) => [n, t]) (\[_, _] => Refl) (\(MkParam _ _) => Refl) Refl

public export
premiseArms : Arms Outer PremiseDesc [[Name], []]
premiseArms = ACons (arm "held" (kind $ member "relation" nameS none) (\[r] => PremiseHeld r))
            $ ALast (arm "none" (kind none) (\[] => PremiseNone))
  -- (arms in their order of `kind`: held, none)

public export
premiseFrom : PremiseDesc -> Choice [[Name], []]
premiseFrom (PremiseHeld r) = Here [r]
premiseFrom PremiseNone = There (Here [])

0 premiseInj : (c : Choice [[Name], []]) -> premiseFrom (injectArms premiseArms c) = c
premiseInj (Here [_]) = Refl
premiseInj (There (Here [])) = Refl

0 premiseCovers : (x : PremiseDesc) -> injectArms premiseArms (premiseFrom x) = x
premiseCovers (PremiseHeld _) = Refl
premiseCovers PremiseNone = Refl

public export
queryObj : Obj QueryDesc
queryObj =
  recordObj (member "body" (knot KRelation) $ member "cardinality" (word cardinalityWords) $ member "gates" (setOf (knot KExpr)) $
             member "name" nameS $ member "params" (setOf (obj paramObj)) $
             member "premise" (obj (sumObj premiseArms premiseFrom premiseInj premiseCovers Refl)) $ member "scans" (setOf nameS) none)
    (\[b, c, g, n, ps, pr, sc] => MkQuery n c ps b g sc pr) (\(MkQuery n c ps b g sc pr) => [b, c, g, n, ps, pr, sc])
    (\[_, _, _, _, _, _, _] => Refl) (\(MkQuery _ _ _ _ _ _ _) => Refl) Refl

public export
snapshotBodyObj : Obj SnapshotBodyDesc
snapshotBodyObj =
  recordObj (member "body" (knot KRelation) $ member "cardinality" (word cardinalityWords) $ member "name" nameS none)
    (\[b, c, n] => MkSnapshotBody n c b) (\(MkSnapshotBody n c b) => [b, c, n]) (\[_, _, _] => Refl)
    (\(MkSnapshotBody _ _ _) => Refl) Refl

public export
snapshotObj : Obj SnapshotDesc
snapshotObj =
  recordObj (member "bodies" (set1 (obj snapshotBodyObj)) $ member "name" nameS $ member "params" (setOf (obj paramObj)) none)
    (\[bs, n, ps] => MkSnapshot n ps bs) (\(MkSnapshot n ps bs) => [bs, n, ps]) (\[_, _, _] => Refl)
    (\(MkSnapshot _ _ _) => Refl) Refl

-- 2.3 Relations

public export
clockingArms : Arms Outer ClockingDesc [[], [Name]]
clockingArms = ACons (arm "own" (kind none) (\[] => ClockOwnRows))
             $ ALast (arm "group" (kind $ member "lockGroup" nameS none) (\[g] => ClockUnderGroup g))

public export
clockingFrom : ClockingDesc -> Choice [[], [Name]]
clockingFrom ClockOwnRows = Here []
clockingFrom (ClockUnderGroup g) = There (Here [g])

0 clockingInj : (c : Choice [[], [Name]]) -> clockingFrom (injectArms clockingArms c) = c
clockingInj (Here []) = Refl
clockingInj (There (Here [_])) = Refl

0 clockingCovers : (x : ClockingDesc) -> injectArms clockingArms (clockingFrom x) = x
clockingCovers ClockOwnRows = Refl
clockingCovers (ClockUnderGroup _) = Refl

public export
writeModeArms : Arms Outer WriteModeDesc [[ClockingDesc], [Name]]
writeModeArms =
  ACons (arm "insertOnly" (member "clock" (obj (sumObj clockingArms clockingFrom clockingInj clockingCovers Refl)) $ kind none)
          (\[c] => WriteInsertOnly c))
  $ ALast (arm "mutable" (kind $ member "lockGroup" nameS none) (\[g] => WriteMutable g))

public export
writeModeFrom : WriteModeDesc -> Choice [[ClockingDesc], [Name]]
writeModeFrom (WriteInsertOnly c) = Here [c]
writeModeFrom (WriteMutable g) = There (Here [g])

0 writeModeInj : (c : Choice [[ClockingDesc], [Name]]) -> writeModeFrom (injectArms writeModeArms c) = c
writeModeInj (Here [_]) = Refl
writeModeInj (There (Here [_])) = Refl

0 writeModeCovers : (x : WriteModeDesc) -> injectArms writeModeArms (writeModeFrom x) = x
writeModeCovers (WriteInsertOnly _) = Refl
writeModeCovers (WriteMutable _) = Refl

public export
positionOrderArms : Arms Outer PositionOrderDesc [[], [Name]]
positionOrderArms = ACons (arm "unordered" (kind none) (\[] => PositionUnordered))
                  $ ALast (arm "by" (member "attribute" nameS $ kind none) (\[a] => PositionBy a))

public export
positionOrderFrom : PositionOrderDesc -> Choice [[], [Name]]
positionOrderFrom PositionUnordered = Here []
positionOrderFrom (PositionBy a) = There (Here [a])

0 positionOrderInj : (c : Choice [[], [Name]]) -> positionOrderFrom (injectArms positionOrderArms c) = c
positionOrderInj (Here []) = Refl
positionOrderInj (There (Here [_])) = Refl

0 positionOrderCovers : (x : PositionOrderDesc) -> injectArms positionOrderArms (positionOrderFrom x) = x
positionOrderCovers PositionUnordered = Refl
positionOrderCovers (PositionBy _) = Refl

public export
writingArms : Arms Outer WritingDesc [[], [], [], [ExprDesc], [], [ValueDesc]]
writingArms = ACons (arm "caller" (kind none) (\[] => WritingCaller))
            $ ACons (arm "transactionTime" (kind none) (\[] => WritingTransactionTime))
            $ ACons (arm "stamp" (kind none) (\[] => WritingStamp))
            $ ACons (arm "computed" (member "expr" (knot KExpr) $ kind none) (\[e] => WritingComputed e))
            $ ACons (arm "position" (kind none) (\[] => WritingPosition))
            $ ALast (arm "accumulated" (kind $ member "start" (knot KValue) none) (\[v] => WritingAccumulated v))

public export
writingFrom : WritingDesc -> Choice [[], [], [], [ExprDesc], [], [ValueDesc]]
writingFrom WritingCaller = Here []
writingFrom WritingTransactionTime = There (Here [])
writingFrom WritingStamp = There (There (Here []))
writingFrom (WritingComputed e) = There (There (There (Here [e])))
writingFrom WritingPosition = There (There (There (There (Here []))))
writingFrom (WritingAccumulated v) = There (There (There (There (There (Here [v])))))

0 writingInj : (c : Choice [[], [], [], [ExprDesc], [], [ValueDesc]]) -> writingFrom (injectArms writingArms c) = c
writingInj (Here []) = Refl
writingInj (There (Here [])) = Refl
writingInj (There (There (Here []))) = Refl
writingInj (There (There (There (Here [_])))) = Refl
writingInj (There (There (There (There (Here []))))) = Refl
writingInj (There (There (There (There (There (Here [_])))))) = Refl

0 writingCovers : (x : WritingDesc) -> injectArms writingArms (writingFrom x) = x
writingCovers WritingCaller = Refl
writingCovers WritingTransactionTime = Refl
writingCovers WritingStamp = Refl
writingCovers (WritingComputed _) = Refl
writingCovers WritingPosition = Refl
writingCovers (WritingAccumulated _) = Refl

public export
sequenceWritingArms : Arms Outer SequenceWritingDesc [[], [PositionOrderDesc]]
sequenceWritingArms =
  ACons (arm "caller" (kind none) (\[] => SequenceCaller))
  $ ALast (arm "position"
             (kind $ member "order" (obj (sumObj positionOrderArms positionOrderFrom positionOrderInj positionOrderCovers Refl)) none)
             (\[o] => SequencePosition o))

public export
sequenceWritingFrom : SequenceWritingDesc -> Choice [[], [PositionOrderDesc]]
sequenceWritingFrom SequenceCaller = Here []
sequenceWritingFrom (SequencePosition o) = There (Here [o])

0 sequenceWritingInj : (c : Choice [[], [PositionOrderDesc]]) -> sequenceWritingFrom (injectArms sequenceWritingArms c) = c
sequenceWritingInj (Here []) = Refl
sequenceWritingInj (There (Here [_])) = Refl

0 sequenceWritingCovers : (x : SequenceWritingDesc) -> injectArms sequenceWritingArms (sequenceWritingFrom x) = x
sequenceWritingCovers SequenceCaller = Refl
sequenceWritingCovers (SequencePosition _) = Refl

||| A sequence constraint's `writing` member.
public export
sequenceWritingS : Spec Outer SequenceWritingDesc
sequenceWritingS = obj (sumObj sequenceWritingArms sequenceWritingFrom sequenceWritingInj sequenceWritingCovers Refl)

public export
baseAttributeObj : Obj BaseAttributeDesc
baseAttributeObj =
  recordObj (member "name" nameS $ member "type" (knot KType) $
             member "writing" (obj (sumObj writingArms writingFrom writingInj writingCovers Refl)) none)
    (\[n, t, w] => MkBaseAttribute n t w) (\(MkBaseAttribute n t w) => [n, t, w]) (\[_, _, _] => Refl)
    (\(MkBaseAttribute _ _ _) => Refl) Refl

public export
importSourceObj : Obj ImportSourceDesc
importSourceObj =
  recordObj (member "definition" (SLeaf LDigest) $ member "installation" nameS $ member "publication" nameS $
             member "publicationSchema" nameS none)
    (\[d, i, p, s] => MkImportSource i s p d) (\(MkImportSource i s p d) => [d, i, p, s]) (\[_, _, _, _] => Refl)
    (\(MkImportSource _ _ _ _) => Refl) Refl

public export
derivedKeyArms : Arms Outer DerivedKeyDesc [[], [NonEmpty Name]]
derivedKeyArms = ACons (arm "inferred" (kind none) (\[] => DerivedKeyInferred))
               $ ALast (arm "declared" (member "attributes" (seq1 nameS) $ kind none) (\[as] => DerivedKeyDeclared as))

public export
derivedKeyFrom : DerivedKeyDesc -> Choice [[], [NonEmpty Name]]
derivedKeyFrom DerivedKeyInferred = Here []
derivedKeyFrom (DerivedKeyDeclared as) = There (Here [as])

0 derivedKeyInj : (c : Choice [[], [NonEmpty Name]]) -> derivedKeyFrom (injectArms derivedKeyArms c) = c
derivedKeyInj (Here []) = Refl
derivedKeyInj (There (Here [_])) = Refl

0 derivedKeyCovers : (x : DerivedKeyDesc) -> injectArms derivedKeyArms (derivedKeyFrom x) = x
derivedKeyCovers DerivedKeyInferred = Refl
derivedKeyCovers (DerivedKeyDeclared _) = Refl

public export
DefinitionArms : List (List Type)
DefinitionArms =
  [ [NonEmpty BaseAttributeDesc, NonEmpty Name, WriteModeDesc], [RelationExprDesc, List ExprDesc, NonEmpty AttributeDesc, DerivedKeyDesc]
  , [NonEmpty AttributeDesc, NonEmpty Name, ImportSourceDesc] ]

public export
definitionArms : Arms Outer DefinitionDesc DefinitionArms
definitionArms =
  ACons (arm "base" (member "attributes" (set1 (obj baseAttributeObj)) $ member "key" (seq1 nameS) $ kind $
                     member "writeMode" (obj (sumObj writeModeArms writeModeFrom writeModeInj writeModeCovers Refl)) none)
          (\[as, k, m] => DefinitionBase k m as))
  $ ACons (arm "derived" (member "body" (knot KRelation) $ member "gates" (setOf (knot KExpr)) $ member "heading" (set1 (knot KAttribute)) $
                          member "key" (obj (sumObj derivedKeyArms derivedKeyFrom derivedKeyInj derivedKeyCovers Refl)) $ kind none)
            (\[b, g, h, k] => DefinitionDerived k h b g))
  $ ALast (arm "imported" (member "heading" (set1 (knot KAttribute)) $ member "key" (seq1 nameS) $ kind $
                           member "source" (obj importSourceObj) none)
            (\[h, k, s] => DefinitionImported k s h))

public export
definitionFrom : DefinitionDesc -> Choice DefinitionArms
definitionFrom (DefinitionBase k m as) = Here [as, k, m]
definitionFrom (DefinitionDerived k h b g) = There (Here [b, g, h, k])
definitionFrom (DefinitionImported k s h) = There (There (Here [h, k, s]))

0 definitionInj : (c : Choice DefinitionArms) -> definitionFrom (injectArms definitionArms c) = c
definitionInj (Here [_, _, _]) = Refl
definitionInj (There (Here [_, _, _, _])) = Refl
definitionInj (There (There (Here [_, _, _]))) = Refl

0 definitionCovers : (x : DefinitionDesc) -> injectArms definitionArms (definitionFrom x) = x
definitionCovers (DefinitionBase _ _ _) = Refl
definitionCovers (DefinitionDerived _ _ _ _) = Refl
definitionCovers (DefinitionImported _ _ _) = Refl

public export
relationObj : Obj RelationDesc
relationObj =
  recordObj (member "definition" (obj (sumObj definitionArms definitionFrom definitionInj definitionCovers Refl)) $
             member "name" nameS none)
    (\[d, n] => MkRelation n d) (\(MkRelation n d) => [d, n]) (\[_, _] => Refl) (\(MkRelation _ _) => Refl) Refl

-- 2.4 Constraints, lock groups, functions

public export
termArms : Arms Outer TermDesc [[Name], [Name], [Name]]
termArms = ACons (arm "attribute" (member "attribute" nameS $ kind none) (\[a] => TermAttribute a))
         $ ACons (arm "overlap" (member "attribute" nameS $ kind none) (\[a] => TermOverlap a))
         $ ALast (arm "pred" (member "attribute" nameS $ kind none) (\[a] => TermPred a))

public export
termFrom : TermDesc -> Choice [[Name], [Name], [Name]]
termFrom (TermAttribute a) = Here [a]
termFrom (TermOverlap a) = There (Here [a])
termFrom (TermPred a) = There (There (Here [a]))

0 termInj : (c : Choice [[Name], [Name], [Name]]) -> termFrom (injectArms termArms c) = c
termInj (Here [_]) = Refl
termInj (There (Here [_])) = Refl
termInj (There (There (Here [_]))) = Refl

0 termCovers : (x : TermDesc) -> injectArms termArms (termFrom x) = x
termCovers (TermAttribute _) = Refl
termCovers (TermOverlap _) = Refl
termCovers (TermPred _) = Refl

public export
sideObj : Obj SideDesc
sideObj =
  recordObj (member "relation" nameS $ member "terms" (seq1 (obj (sumObj termArms termFrom termInj termCovers Refl))) $
             member "where" (setOf (knot KExpr)) none)
    (\[r, t, w] => MkSide r t w) (\(MkSide r t w) => [r, t, w]) (\[_, _, _] => Refl) (\(MkSide _ _ _) => Refl) Refl

public export
slotsObj : Obj SlotsDesc
slotsObj = recordObj (member "count" nameS $ member "owner" nameS none)
  (\[c, o] => MkSlots o c) (\(MkSlots o c) => [c, o]) (\[_, _] => Refl) (\(MkSlots _ _) => Refl) Refl

public export
ConstraintRuleArms : List (List Type)
ConstraintRuleArms =
  [ [SideDesc], [SideDesc, SideDesc], [ExprDesc, Name], [RelationExprDesc], [Name], [Name, Name, SequenceWritingDesc]
  , [SideDesc, SlotsDesc, SequenceWritingDesc], [SideDesc, NonEmpty Name, SlotsDesc, SequenceWritingDesc]
  , [SideDesc, Name, MonoidDesc, SideDesc], [SideDesc, SlotsDesc] ]

public export
constraintRuleArms : Arms Outer ConstraintRuleDesc ConstraintRuleArms
constraintRuleArms =
  ACons (arm "key" (kind $ member "side" (obj sideObj) none) (\[s] => RuleKey s))
  $ ACons (arm "inclusion" (member "from" (obj sideObj) $ kind $ member "to" (obj sideObj) none) (\[f, t] => RuleInclusion f t))
  $ ACons (arm "tuple" (kind $ member "predicate" (knot KExpr) $ member "relation" nameS none) (\[p, r] => RuleTuple r p))
  $ ACons (arm "denial" (kind $ member "violations" (knot KRelation) none) (\[v] => RuleDenial v))
  $ ACons (arm "firstWriterWinsKey" (kind $ member "relation" nameS none) (\[r] => RuleFirstWriterWinsKey r))
  $ ACons (arm "denseSequence" (member "attribute" nameS $ kind $ member "relation" nameS $ member "writing" sequenceWritingS none)
            (\[a, r, w] => RuleDenseSequence r a w))
  $ ACons (arm "sequence" (kind $ member "member" (obj sideObj) $ member "slots" (obj slotsObj) $ member "writing" sequenceWritingS none)
            (\[m, s, w] => RuleSequence m s w))
  $ ACons (arm "hierarchy" (kind $ member "member" (obj sideObj) $ member "root" (seq1 nameS) $ member "slots" (obj slotsObj) $
                            member "writing" sequenceWritingS none)
            (\[m, r, s, w] => RuleHierarchy m s r w))
  $ ACons (arm "fold" (member "end" (obj sideObj) $ member "family" nameS $ kind $ member "monoid" (word monoidWords) $
                       member "step" (obj sideObj) none)
            (\[e, f, m, s] => RuleFold f m s e))
  $ ALast (arm "counted" (kind $ member "member" (obj sideObj) $ member "slots" (obj slotsObj) none) (\[m, s] => RuleCounted m s))

public export
constraintRuleFrom : ConstraintRuleDesc -> Choice ConstraintRuleArms
constraintRuleFrom (RuleKey s) = Here [s]
constraintRuleFrom (RuleInclusion f t) = There (Here [f, t])
constraintRuleFrom (RuleTuple r p) = There (There (Here [p, r]))
constraintRuleFrom (RuleDenial v) = There (There (There (Here [v])))
constraintRuleFrom (RuleFirstWriterWinsKey r) = There (There (There (There (Here [r]))))
constraintRuleFrom (RuleDenseSequence r a w) = There (There (There (There (There (Here [a, r, w])))))
constraintRuleFrom (RuleSequence m s w) = There (There (There (There (There (There (Here [m, s, w]))))))
constraintRuleFrom (RuleHierarchy m s r w) = There (There (There (There (There (There (There (Here [m, r, s, w])))))))
constraintRuleFrom (RuleFold f m s e) = There (There (There (There (There (There (There (There (Here [e, f, m, s]))))))))
constraintRuleFrom (RuleCounted m s) = There (There (There (There (There (There (There (There (There (Here [m, s])))))))))

0 constraintRuleInj : (c : Choice ConstraintRuleArms) -> constraintRuleFrom (injectArms constraintRuleArms c) = c
constraintRuleInj (Here [_]) = Refl
constraintRuleInj (There (Here [_, _])) = Refl
constraintRuleInj (There (There (Here [_, _]))) = Refl
constraintRuleInj (There (There (There (Here [_])))) = Refl
constraintRuleInj (There (There (There (There (Here [_]))))) = Refl
constraintRuleInj (There (There (There (There (There (Here [_, _, _])))))) = Refl
constraintRuleInj (There (There (There (There (There (There (Here [_, _, _]))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (Here [_, _, _, _])))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (Here [_, _, _, _]))))))))) = Refl
constraintRuleInj (There (There (There (There (There (There (There (There (There (Here [_, _])))))))))) = Refl

0 constraintRuleCovers : (x : ConstraintRuleDesc) -> injectArms constraintRuleArms (constraintRuleFrom x) = x
constraintRuleCovers (RuleKey _) = Refl
constraintRuleCovers (RuleInclusion _ _) = Refl
constraintRuleCovers (RuleTuple _ _) = Refl
constraintRuleCovers (RuleDenial _) = Refl
constraintRuleCovers (RuleFirstWriterWinsKey _) = Refl
constraintRuleCovers (RuleDenseSequence _ _ _) = Refl
constraintRuleCovers (RuleSequence _ _ _) = Refl
constraintRuleCovers (RuleHierarchy _ _ _ _) = Refl
constraintRuleCovers (RuleFold _ _ _ _) = Refl
constraintRuleCovers (RuleCounted _ _) = Refl

public export
constraintObj : Obj ConstraintDesc
constraintObj =
  recordObj (member "disclosure" (word disclosureWords) $ member "name" nameS $
             member "rule" (obj (sumObj constraintRuleArms constraintRuleFrom constraintRuleInj constraintRuleCovers Refl)) none)
    (\[d, n, r] => MkConstraint n d r) (\(MkConstraint n d r) => [d, n, r]) (\[_, _, _] => Refl) (\(MkConstraint _ _ _) => Refl) Refl

public export
retentionArms : Arms Outer RetentionDesc [[], [Name, Name]]
retentionArms = ACons (arm "kept" (kind none) (\[] => RetentionKept))
              $ ALast (arm "erasable" (member "by" nameS $ member "identity" nameS $ kind none) (\[b, i] => RetentionErasable i b))

public export
retentionFrom : RetentionDesc -> Choice [[], [Name, Name]]
retentionFrom RetentionKept = Here []
retentionFrom (RetentionErasable i b) = There (Here [b, i])

0 retentionInj : (c : Choice [[], [Name, Name]]) -> retentionFrom (injectArms retentionArms c) = c
retentionInj (Here []) = Refl
retentionInj (There (Here [_, _])) = Refl

0 retentionCovers : (x : RetentionDesc) -> injectArms retentionArms (retentionFrom x) = x
retentionCovers RetentionKept = Refl
retentionCovers (RetentionErasable _ _) = Refl

public export
lockGroupObj : Obj LockGroupDesc
lockGroupObj =
  recordObj (member "firstInsert" (word firstInsertWords) $ member "key" (seq1 (knot KAttribute)) $
             member "locking" (word lockingWords) $ member "name" nameS $
             member "retention" (obj (sumObj retentionArms retentionFrom retentionInj retentionCovers Refl)) none)
    (\[f, k, l, n, r] => MkLockGroup n k f l r) (\(MkLockGroup n k f l r) => [f, k, l, n, r]) (\[_, _, _, _, _] => Refl)
    (\(MkLockGroup _ _ _ _ _) => Refl) Refl

public export
returnsArms : Arms Outer FnReturnsDesc [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]
returnsArms = ACons (arm "scalar" (kind $ member "type" (knot KType) none) (\[t] => ReturnsScalar t))
            $ ALast (arm "relation" (member "heading" (seq1 (knot KAttribute)) $ kind $ member "rows" positiveS none)
                      (\[h, r] => ReturnsRelation h r))

public export
returnsFrom : FnReturnsDesc -> Choice [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]
returnsFrom (ReturnsScalar t) = Here [t]
returnsFrom (ReturnsRelation h r) = There (Here [h, r])

0 returnsInj : (c : Choice [[TypeDesc], [NonEmpty AttributeDesc, PositiveInt]]) -> returnsFrom (injectArms returnsArms c) = c
returnsInj (Here [_]) = Refl
returnsInj (There (Here [_, _])) = Refl

0 returnsCovers : (x : FnReturnsDesc) -> injectArms returnsArms (returnsFrom x) = x
returnsCovers (ReturnsScalar _) = Refl
returnsCovers (ReturnsRelation _ _) = Refl

public export
fnObj : Obj FnDesc
fnObj =
  recordObj (member "args" (seqOf (knot KAttribute)) $ member "body" textS $ member "language" (word languageWords) $
             member "name" nameS $ member "returns" (obj (sumObj returnsArms returnsFrom returnsInj returnsCovers Refl)) $
             member "volatility" (word volatilityWords) none)
    (\[a, b, l, n, r, v] => MkFn n a r l v b) (\(MkFn n a r l v b) => [a, b, l, n, r, v]) (\[_, _, _, _, _, _] => Refl)
    (\(MkFn _ _ _ _ _ _) => Refl) Refl

-- 2.7 Update programs

public export
tuplesArms : Arms Outer TuplesDesc [[Name], [Name], [RelationExprDesc]]
tuplesArms = ACons (arm "param" (kind $ member "name" nameS none) (\[n] => TuplesParam n))
           $ ACons (arm "let" (kind $ member "name" nameS none) (\[n] => TuplesLet n))
           $ ALast (arm "expr" (member "body" (knot KRelation) $ kind none) (\[b] => TuplesExpr b))

public export
tuplesFrom : TuplesDesc -> Choice [[Name], [Name], [RelationExprDesc]]
tuplesFrom (TuplesParam n) = Here [n]
tuplesFrom (TuplesLet n) = There (Here [n])
tuplesFrom (TuplesExpr b) = There (There (Here [b]))

0 tuplesInj : (c : Choice [[Name], [Name], [RelationExprDesc]]) -> tuplesFrom (injectArms tuplesArms c) = c
tuplesInj (Here [_]) = Refl
tuplesInj (There (Here [_])) = Refl
tuplesInj (There (There (Here [_]))) = Refl

0 tuplesCovers : (x : TuplesDesc) -> injectArms tuplesArms (tuplesFrom x) = x
tuplesCovers (TuplesParam _) = Refl
tuplesCovers (TuplesLet _) = Refl
tuplesCovers (TuplesExpr _) = Refl

public export
branchObj : Obj BranchDesc
branchObj =
  recordObj (member "guards" (setOf (knot KExpr)) $
             member "tuples" (obj (sumObj tuplesArms tuplesFrom tuplesInj tuplesCovers Refl)) none)
    (\[g, t] => MkBranchDesc t g) (\(MkBranchDesc t g) => [g, t]) (\[_, _] => Refl) (\(MkBranchDesc _ _) => Refl) Refl

public export
changeObj : Obj ChangeDesc
changeObj =
  recordObj (member "branches" (set1 (obj branchObj)) $ member "op" (word changeOpWords) $ member "relation" nameS none)
    (\[b, o, r] => MkChange o r b) (\(MkChange o r b) => [b, o, r]) (\[_, _, _] => Refl)
    (\(MkChange _ _ _) => Refl) Refl

public export
letObj : Obj LetDesc
letObj = recordObj (member "body" (knot KRelation) $ member "name" nameS none)
  (\[b, n] => MkLetDesc n b) (\(MkLetDesc n b) => [b, n]) (\[_, _] => Refl) (\(MkLetDesc _ _) => Refl) Refl

public export
stratumObj : Obj StratumDesc
stratumObj = recordObj (member "changes" (set1 (obj changeObj)) $ member "lets" (seqOf (obj letObj)) none)
  (\[c, l] => MkStratumDesc l c) (\(MkStratumDesc l c) => [c, l]) (\[_, _] => Refl) (\(MkStratumDesc _ _) => Refl) Refl

public export
readBackObj : Obj ReadBackDesc
readBackObj = recordObj (member "body" (knot KRelation) $ member "name" nameS none)
  (\[b, n] => MkReadBack n b) (\(MkReadBack n b) => [b, n]) (\[_, _] => Refl) (\(MkReadBack _ _) => Refl) Refl

public export
expectedObj : Obj ExpectedDesc
expectedObj = recordObj (member "arm" nameS $ member "constraint" nameS none)
  (\[a, c] => MkExpected c a) (\(MkExpected c a) => [a, c]) (\[_, _] => Refl) (\(MkExpected _ _) => Refl) Refl

public export
updateProgramObj : Obj UpdateProgramDesc
updateProgramObj =
  recordObj (member "expected" (setOf (obj expectedObj)) $
             member "gates" (setOf (knot KExpr)) $ member "mode" (word programModeWords) $ member "name" nameS $ member "params" (setOf (obj paramObj)) $
             member "reads" (setOf (obj readBackObj)) $ member "scans" (setOf nameS) $ member "strata" (seq1 (obj stratumObj)) none)
    (\[e, g, m, n, p, r, sc, c] => MkUpdateProgram n m p c r e g sc) (\(MkUpdateProgram n m p c r e g sc) => [e, g, m, n, p, r, sc, c])
    (\[_, _, _, _, _, _, _, _] => Refl) (\(MkUpdateProgram _ _ _ _ _ _ _ _) => Refl) Refl

-- 2.8 Access

public export
tokenAtArms : Arms Outer TokenAtDesc [[], [Name]]
tokenAtArms = ACons (arm "payload" (kind none) (\[] => AtPayload))
            $ ALast (arm "claim" (member "claim" nameS $ kind none) (\[c] => AtClaim c))

public export
tokenAtFrom : TokenAtDesc -> Choice [[], [Name]]
tokenAtFrom AtPayload = Here []
tokenAtFrom (AtClaim c) = There (Here [c])

0 tokenAtInj : (c : Choice [[], [Name]]) -> tokenAtFrom (injectArms tokenAtArms c) = c
tokenAtInj (Here []) = Refl
tokenAtInj (There (Here [_])) = Refl

0 tokenAtCovers : (x : TokenAtDesc) -> injectArms tokenAtArms (tokenAtFrom x) = x
tokenAtCovers AtPayload = Refl
tokenAtCovers (AtClaim _) = Refl

public export
claimsSourceArms : Arms Outer ClaimsSourceDesc [[TokenAtDesc], []]
claimsSourceArms =
  ACons (arm "token" (member "at" (obj (sumObj tokenAtArms tokenAtFrom tokenAtInj tokenAtCovers Refl)) $ kind none) (\[a] => SourceToken a))
  $ ALast (arm "attested" (kind none) (\[] => SourceAttested))

public export
claimsSourceFrom : ClaimsSourceDesc -> Choice [[TokenAtDesc], []]
claimsSourceFrom (SourceToken a) = Here [a]
claimsSourceFrom SourceAttested = There (Here [])

0 claimsSourceInj : (c : Choice [[TokenAtDesc], []]) -> claimsSourceFrom (injectArms claimsSourceArms c) = c
claimsSourceInj (Here [_]) = Refl
claimsSourceInj (There (Here [])) = Refl

0 claimsSourceCovers : (x : ClaimsSourceDesc) -> injectArms claimsSourceArms (claimsSourceFrom x) = x
claimsSourceCovers (SourceToken _) = Refl
claimsSourceCovers SourceAttested = Refl

public export
claimsObj : Obj ClaimsDesc
claimsObj =
  recordObj (member "attributes" (set1 (knot KAttribute)) $ member "name" nameS $
             member "source" (obj (sumObj claimsSourceArms claimsSourceFrom claimsSourceInj claimsSourceCovers Refl)) none)
    (\[a, n, s] => MkClaims n a s) (\(MkClaims n a s) => [a, n, s]) (\[_, _, _] => Refl) (\(MkClaims _ _ _) => Refl) Refl

public export
policyTuplesArms : Arms Outer PolicyTuplesDesc [[], [ExprDesc]]
policyTuplesArms = ACons (arm "all" (kind none) (\[] => PolicyAll))
                 $ ALast (arm "where" (kind $ member "predicate" (knot KExpr) none) (\[p] => PolicyWhere p))

public export
policyTuplesFrom : PolicyTuplesDesc -> Choice [[], [ExprDesc]]
policyTuplesFrom PolicyAll = Here []
policyTuplesFrom (PolicyWhere p) = There (Here [p])

0 policyTuplesInj : (c : Choice [[], [ExprDesc]]) -> policyTuplesFrom (injectArms policyTuplesArms c) = c
policyTuplesInj (Here []) = Refl
policyTuplesInj (There (Here [_])) = Refl

0 policyTuplesCovers : (x : PolicyTuplesDesc) -> injectArms policyTuplesArms (policyTuplesFrom x) = x
policyTuplesCovers PolicyAll = Refl
policyTuplesCovers (PolicyWhere _) = Refl

public export
policyTuplesObj : Obj PolicyTuplesDesc
policyTuplesObj = sumObj policyTuplesArms policyTuplesFrom policyTuplesInj policyTuplesCovers Refl

public export
PolicyRuleArms : List (List Type)
PolicyRuleArms =
  [ [NonEmpty Name, PolicyTuplesDesc], [PolicyTuplesDesc], [NonEmpty Name, PolicyTuplesDesc, PolicyTuplesDesc], [PolicyTuplesDesc] ]

public export
policyRuleArms : Arms Outer PolicyRuleDesc PolicyRuleArms
policyRuleArms =
  ACons (arm "read" (member "attributes" (set1 nameS) $ kind $ member "using" (obj policyTuplesObj) none) (\[a, u] => RuleRead a u))
  $ ACons (arm "insert" (member "check" (obj policyTuplesObj) $ kind none) (\[c] => RuleInsert c))
  $ ACons (arm "update" (member "attributes" (set1 nameS) $ member "check" (obj policyTuplesObj) $ kind $
                         member "using" (obj policyTuplesObj) none)
            (\[a, c, u] => RuleUpdate a u c))
  $ ALast (arm "delete" (kind $ member "using" (obj policyTuplesObj) none) (\[u] => RuleDelete u))

public export
policyRuleFrom : PolicyRuleDesc -> Choice PolicyRuleArms
policyRuleFrom (RuleRead a u) = Here [a, u]
policyRuleFrom (RuleInsert c) = There (Here [c])
policyRuleFrom (RuleUpdate a u c) = There (There (Here [a, c, u]))
policyRuleFrom (RuleDelete u) = There (There (There (Here [u])))

0 policyRuleInj : (c : Choice PolicyRuleArms) -> policyRuleFrom (injectArms policyRuleArms c) = c
policyRuleInj (Here [_, _]) = Refl
policyRuleInj (There (Here [_])) = Refl
policyRuleInj (There (There (Here [_, _, _]))) = Refl
policyRuleInj (There (There (There (Here [_])))) = Refl

0 policyRuleCovers : (x : PolicyRuleDesc) -> injectArms policyRuleArms (policyRuleFrom x) = x
policyRuleCovers (RuleRead _ _) = Refl
policyRuleCovers (RuleInsert _) = Refl
policyRuleCovers (RuleUpdate _ _ _) = Refl
policyRuleCovers (RuleDelete _) = Refl

public export
policyObj : Obj PolicyDesc
policyObj =
  recordObj (member "principal" nameS $ member "relation" nameS $
             member "rule" (obj (sumObj policyRuleArms policyRuleFrom policyRuleInj policyRuleCovers Refl)) none)
    (\[p, r, u] => MkPolicy p r u) (\(MkPolicy p r u) => [p, r, u]) (\[_, _, _] => Refl) (\(MkPolicy _ _ _) => Refl) Refl

||| A release: its kind is its tag, so the node is a sum over the release kinds.
public export
releaseArms : Arms Outer ReleaseDesc [[Name], [Name]]
releaseArms = ACons (arm "guarded" (kind $ member "relation" nameS none) (\[r] => MkRelease r ReleaseGuarded))
            $ ALast (arm "interactive" (kind $ member "relation" nameS none) (\[r] => MkRelease r ReleaseInteractive))

public export
releaseFrom : ReleaseDesc -> Choice [[Name], [Name]]
releaseFrom (MkRelease r ReleaseGuarded) = Here [r]
releaseFrom (MkRelease r ReleaseInteractive) = There (Here [r])

0 releaseInj : (c : Choice [[Name], [Name]]) -> releaseFrom (injectArms releaseArms c) = c
releaseInj (Here [_]) = Refl
releaseInj (There (Here [_])) = Refl

0 releaseCovers : (x : ReleaseDesc) -> injectArms releaseArms (releaseFrom x) = x
releaseCovers (MkRelease _ ReleaseGuarded) = Refl
releaseCovers (MkRelease _ ReleaseInteractive) = Refl

public export
principalObj : Obj PrincipalDesc
principalObj =
  recordObj (member "claims" (setOf nameS) $ member "hiddenReads" (setOf nameS) $ member "name" nameS $
             member "reads" (setOf nameS) $
             member "releases" (setOf (obj (sumObj releaseArms releaseFrom releaseInj releaseCovers Refl))) $
             member "updates" (setOf nameS) none)
    (\[c, h, n, r, l, u] => MkPrincipal n c r u l h) (\(MkPrincipal n c r u l h) => [c, h, n, r, l, u])
    (\[_, _, _, _, _, _] => Refl) (\(MkPrincipal _ _ _ _ _ _) => Refl) Refl

public export
loginRoleObj : Obj LoginRoleDesc
loginRoleObj =
  recordObj (member "connections" positiveS $ member "name" nameS $ member "principals" (set1 nameS) $
             member "slaMillis" positiveS none)
    (\[c, n, p, s] => MkLoginRole n p c s) (\(MkLoginRole n p c s) => [c, n, p, s]) (\[_, _, _, _] => Refl)
    (\(MkLoginRole _ _ _ _) => Refl) Refl

public export
psqlLoginObj : Obj PsqlLoginDesc
psqlLoginObj = recordObj (member "connections" positiveS $ member "name" nameS $ member "principals" (set1 nameS) none)
  (\[c, n, p] => MkPsqlLogin n p c) (\(MkPsqlLogin n p c) => [c, n, p]) (\[_, _, _] => Refl) (\(MkPsqlLogin _ _ _) => Refl) Refl

public export
recipientObj : Obj RecipientDesc
recipientObj = recordObj (member "installation" nameS $ member "principal" nameS none)
  (\[i, p] => MkRecipient i p) (\(MkRecipient i p) => [i, p]) (\[_, _] => Refl) (\(MkRecipient _ _) => Refl) Refl

public export
publicationObj : Obj PublicationDesc
publicationObj =
  recordObj (member "attributes" (set1 nameS) $ member "name" nameS $ member "recipients" (set1 (obj recipientObj)) $
             member "relation" nameS none)
    (\[a, n, rs, r] => MkPublication n r a rs) (\(MkPublication n r a rs) => [a, n, rs, r]) (\[_, _, _, _] => Refl)
    (\(MkPublication _ _ _ _) => Refl) Refl

public export
watchObj : Obj WatchDesc
watchObj = recordObj (member "freshnessMillis" intS $ member "name" nameS $ member "query" nameS none)
  (\[f, n, q] => MkWatch n q f) (\(MkWatch n q f) => [f, n, q]) (\[_, _, _] => Refl) (\(MkWatch _ _ _) => Refl) Refl

-- 2.9 Endpoints

public export
toolUiArms : Arms Outer ToolUiDesc [[], [Name, Visibility], [Visibility]]
toolUiArms = ACons (arm "none" (kind none) (\[] => UiNone))
           $ ACons (arm "app" (kind $ member "resource" nameS $ member "visibility" (word visibilityWords) none) (\[r, v] => UiApp r v))
           $ ALast (arm "viewless" (kind $ member "visibility" (word visibilityWords) none) (\[v] => UiViewless v))

public export
toolUiFrom : ToolUiDesc -> Choice [[], [Name, Visibility], [Visibility]]
toolUiFrom UiNone = Here []
toolUiFrom (UiApp r v) = There (Here [r, v])
toolUiFrom (UiViewless v) = There (There (Here [v]))

0 toolUiInj : (c : Choice [[], [Name, Visibility], [Visibility]]) -> toolUiFrom (injectArms toolUiArms c) = c
toolUiInj (Here []) = Refl
toolUiInj (There (Here [_, _])) = Refl
toolUiInj (There (There (Here [_]))) = Refl

0 toolUiCovers : (x : ToolUiDesc) -> injectArms toolUiArms (toolUiFrom x) = x
toolUiCovers UiNone = Refl
toolUiCovers (UiApp _ _) = Refl
toolUiCovers (UiViewless _) = Refl

public export
confirmOptionObj : Obj ConfirmOptionDesc
confirmOptionObj = recordObj (member "title" textS $ member "value" textS none)
  (\[t, v] => MkConfirmOption v t) (\(MkConfirmOption v t) => [t, v]) (\[_, _] => Refl) (\(MkConfirmOption _ _) => Refl) Refl

public export
ConfirmFieldArms : List (List Type)
ConfirmFieldArms = [[String, Name, String], [String, Name, String], [String, Name, NonEmpty ConfirmOptionDesc, String]]

public export
confirmFieldArms : Arms Outer ConfirmFieldDesc ConfirmFieldArms
confirmFieldArms =
  ACons (arm "boolean" (member "description" textS $ kind $ member "name" nameS $ member "title" textS none)
          (\[d, n, t] => FieldBoolean n t d))
  $ ACons (arm "text" (member "description" textS $ kind $ member "name" nameS $ member "title" textS none)
            (\[d, n, t] => FieldText n t d))
  $ ALast (arm "choice" (member "description" textS $ kind $ member "name" nameS $
                         member "options" (seq1 (obj confirmOptionObj)) $ member "title" textS none)
            (\[d, n, o, t] => FieldChoice n t d o))

public export
confirmFieldFrom : ConfirmFieldDesc -> Choice ConfirmFieldArms
confirmFieldFrom (FieldBoolean n t d) = Here [d, n, t]
confirmFieldFrom (FieldText n t d) = There (Here [d, n, t])
confirmFieldFrom (FieldChoice n t d o) = There (There (Here [d, n, o, t]))

0 confirmFieldInj : (c : Choice ConfirmFieldArms) -> confirmFieldFrom (injectArms confirmFieldArms c) = c
confirmFieldInj (Here [_, _, _]) = Refl
confirmFieldInj (There (Here [_, _, _])) = Refl
confirmFieldInj (There (There (Here [_, _, _, _]))) = Refl

0 confirmFieldCovers : (x : ConfirmFieldDesc) -> injectArms confirmFieldArms (confirmFieldFrom x) = x
confirmFieldCovers (FieldBoolean _ _ _) = Refl
confirmFieldCovers (FieldText _ _ _) = Refl
confirmFieldCovers (FieldChoice _ _ _ _) = Refl

public export
confirmArms : Arms Outer ConfirmDesc [[], [List ConfirmFieldDesc, String]]
confirmArms =
  ACons (arm "none" (kind none) (\[] => ConfirmNone))
  $ ALast (arm "elicit" (member "fields" (seqOf (obj (sumObj confirmFieldArms confirmFieldFrom confirmFieldInj confirmFieldCovers Refl))) $
                         kind $ member "message" textS none)
            (\[fs, m] => ConfirmElicit m fs))

public export
confirmFrom : ConfirmDesc -> Choice [[], [List ConfirmFieldDesc, String]]
confirmFrom ConfirmNone = Here []
confirmFrom (ConfirmElicit m fs) = There (Here [fs, m])

0 confirmInj : (c : Choice [[], [List ConfirmFieldDesc, String]]) -> confirmFrom (injectArms confirmArms c) = c
confirmInj (Here []) = Refl
confirmInj (There (Here [_, _])) = Refl

0 confirmCovers : (x : ConfirmDesc) -> injectArms confirmArms (confirmFrom x) = x
confirmCovers ConfirmNone = Refl
confirmCovers (ConfirmElicit _ _) = Refl

public export
toolObj : Obj ToolDesc
toolObj =
  recordObj (member "confirm" (obj (sumObj confirmArms confirmFrom confirmInj confirmCovers Refl)) $
             member "program" nameS $ member "title" textS $
             member "ui" (obj (sumObj toolUiArms toolUiFrom toolUiInj toolUiCovers Refl)) none)
    (\[c, p, t, u] => MkTool p t c u) (\(MkTool p t c u) => [c, p, t, u]) (\[_, _, _, _] => Refl) (\(MkTool _ _ _ _) => Refl) Refl

public export
sqlToolObj : Obj SqlToolDesc
sqlToolObj =
  recordObj (member "audit" nameS $ member "budget" positiveS $ member "login" nameS none)
    (\[a, b, l] => MkSqlTool l b a) (\(MkSqlTool l b a) => [a, b, l]) (\[_, _, _] => Refl) (\(MkSqlTool _ _ _) => Refl) Refl

public export
cspObj : Obj CspDesc
cspObj =
  recordObj (member "baseUri" (setOf textS) $ member "connect" (setOf textS) $ member "frame" (setOf textS) $
             member "resource" (setOf textS) none)
    (\[b, c, f, r] => MkCsp c r f b) (\(MkCsp c r f b) => [b, c, f, r]) (\[_, _, _, _] => Refl) (\(MkCsp _ _ _ _) => Refl) Refl

public export
resourceArms : Arms Outer McpResourceDesc [[Name, String], [Border, CspDesc, String, Name]]
resourceArms =
  ACons (arm "text" (kind $ member "name" nameS $ member "text" textS none) (\[n, t] => ResourceText n t))
  $ ALast (arm "app" (member "border" (word borderWords) $ member "csp" (obj cspObj) $ member "html" textS $ kind $
                      member "name" nameS none)
            (\[b, c, h, n] => ResourceApp n h c b))

public export
resourceFrom : McpResourceDesc -> Choice [[Name, String], [Border, CspDesc, String, Name]]
resourceFrom (ResourceText n t) = Here [n, t]
resourceFrom (ResourceApp n h c b) = There (Here [b, c, h, n])

0 resourceInj : (c : Choice [[Name, String], [Border, CspDesc, String, Name]]) -> resourceFrom (injectArms resourceArms c) = c
resourceInj (Here [_, _]) = Refl
resourceInj (There (Here [_, _, _, _])) = Refl

0 resourceCovers : (x : McpResourceDesc) -> injectArms resourceArms (resourceFrom x) = x
resourceCovers (ResourceText _ _) = Refl
resourceCovers (ResourceApp _ _ _ _) = Refl

public export
pathSegmentArms : Arms Outer PathSegmentDesc [[Name], [Name]]
pathSegmentArms = ACons (arm "literal" (kind $ member "text" nameS none) (\[t] => PathLiteral t))
                $ ALast (arm "param" (kind $ member "name" nameS none) (\[n] => PathParam n))

public export
pathSegmentFrom : PathSegmentDesc -> Choice [[Name], [Name]]
pathSegmentFrom (PathLiteral t) = Here [t]
pathSegmentFrom (PathParam n) = There (Here [n])

0 pathSegmentInj : (c : Choice [[Name], [Name]]) -> pathSegmentFrom (injectArms pathSegmentArms c) = c
pathSegmentInj (Here [_]) = Refl
pathSegmentInj (There (Here [_])) = Refl

0 pathSegmentCovers : (x : PathSegmentDesc) -> injectArms pathSegmentArms (pathSegmentFrom x) = x
pathSegmentCovers (PathLiteral _) = Refl
pathSegmentCovers (PathParam _) = Refl

public export
routeObj : Obj RouteDesc
routeObj =
  recordObj (member "method" (word methodWords) $
             member "path" (seq1 (obj (sumObj pathSegmentArms pathSegmentFrom pathSegmentInj pathSegmentCovers Refl))) $
             member "program" nameS none)
  (\[m, pa, pr] => MkRoute m pa pr) (\(MkRoute m pa pr) => [m, pa, pr]) (\[_, _, _] => Refl) (\(MkRoute _ _ _) => Refl) Refl

public export
EndpointArms : List (List Type)
EndpointArms =
  [ [Apps, String, Name, List McpResourceDesc, List SqlToolDesc, String, NonEmpty ToolDesc]
  , [Name, Name, Name, NonEmpty RouteDesc] ]

public export
endpointArms : Arms Outer EndpointDesc EndpointArms
endpointArms =
  ACons (arm "mcp" (member "apps" (word appsWords) $ member "description" textS $ kind $
                    member "name" nameS $
                    member "resources" (setOf (obj (sumObj resourceArms resourceFrom resourceInj resourceCovers Refl))) $
                    member "sqlTools" (setOf (obj sqlToolObj)) $
                    member "title" textS $ member "tools" (set1 (obj toolObj)) none)
          (\[a, d, n, rs, qs, t, ts] => EndpointMcp n t d a ts qs rs))
  $ ALast (arm "http" (kind $ member "loginRole" nameS $ member "name" nameS $ member "principal" nameS $
                       member "routes" (set1 (obj routeObj)) none)
            (\[l, n, p, rs] => EndpointHttp n l p rs))

public export
endpointFrom : EndpointDesc -> Choice EndpointArms
endpointFrom (EndpointMcp n t d a ts qs rs) = Here [a, d, n, rs, qs, t, ts]
endpointFrom (EndpointHttp n l p rs) = There (Here [l, n, p, rs])

0 endpointInj : (c : Choice EndpointArms) -> endpointFrom (injectArms endpointArms c) = c
endpointInj (Here [_, _, _, _, _, _, _]) = Refl
endpointInj (There (Here [_, _, _, _])) = Refl

0 endpointCovers : (x : EndpointDesc) -> injectArms endpointArms (endpointFrom x) = x
endpointCovers (EndpointMcp _ _ _ _ _ _ _) = Refl
endpointCovers (EndpointHttp _ _ _ _) = Refl

public export
endpointObj : Obj EndpointDesc
endpointObj = sumObj endpointArms endpointFrom endpointInj endpointCovers Refl

-- 2.10 den flows

public export
flowTypeArms : Arms Outer FlowTypeDesc [[TypeDesc], [NonEmpty Name]]
flowTypeArms = ACons (arm "type" (kind $ member "type" (knot KType) none) (\[t] => FlowTypeOf t))
             $ ALast (arm "values" (kind $ member "values" (seq1 nameS) none) (\[vs] => FlowTypeValues vs))

public export
flowTypeFrom : FlowTypeDesc -> Choice [[TypeDesc], [NonEmpty Name]]
flowTypeFrom (FlowTypeOf t) = Here [t]
flowTypeFrom (FlowTypeValues vs) = There (Here [vs])

0 flowTypeInj : (c : Choice [[TypeDesc], [NonEmpty Name]]) -> flowTypeFrom (injectArms flowTypeArms c) = c
flowTypeInj (Here [_]) = Refl
flowTypeInj (There (Here [_])) = Refl

0 flowTypeCovers : (x : FlowTypeDesc) -> injectArms flowTypeArms (flowTypeFrom x) = x
flowTypeCovers (FlowTypeOf _) = Refl
flowTypeCovers (FlowTypeValues _) = Refl

public export
flowTypeObj : Obj FlowTypeDesc
flowTypeObj = sumObj flowTypeArms flowTypeFrom flowTypeInj flowTypeCovers Refl

public export
flowAttributeObj : Obj FlowAttributeDesc
flowAttributeObj = recordObj (member "name" nameS $ member "type" (obj flowTypeObj) none)
  (\[n, t] => MkFlowAttribute n t) (\(MkFlowAttribute n t) => [n, t]) (\[_, _] => Refl) (\(MkFlowAttribute _ _) => Refl) Refl

public export
elementArms : Arms Outer ElementDesc [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]
elementArms = ACons (arm "value" (kind $ member "type" (obj flowTypeObj) none) (\[t] => ElementValue t))
            $ ALast (arm "tuple" (member "attributes" (set1 (obj flowAttributeObj)) $ kind none) (\[as] => ElementTuple as))

public export
elementFrom : ElementDesc -> Choice [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]
elementFrom (ElementValue t) = Here [t]
elementFrom (ElementTuple as) = There (Here [as])

0 elementInj : (c : Choice [[FlowTypeDesc], [NonEmpty FlowAttributeDesc]]) -> elementFrom (injectArms elementArms c) = c
elementInj (Here [_]) = Refl
elementInj (There (Here [_])) = Refl

0 elementCovers : (x : ElementDesc) -> injectArms elementArms (elementFrom x) = x
elementCovers (ElementValue _) = Refl
elementCovers (ElementTuple _) = Refl

public export
taggedArmObj : Obj TaggedArmDesc
taggedArmObj = recordObj (member "attributes" (setOf (obj flowAttributeObj)) $ member "tag" nameS none)
  (\[as, t] => MkTaggedArm t as) (\(MkTaggedArm t as) => [as, t]) (\[_, _] => Refl) (\(MkTaggedArm _ _) => Refl) Refl

public export
payloadAttributeArms : Arms Outer PayloadAttributeDesc [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]]
payloadAttributeArms =
  ACons (arm "flat" (kind $ member "name" nameS $ member "type" (obj flowTypeObj) none) (\[n, t] => PayloadFlat n t))
  $ ACons (arm "sequence" (member "element" (obj (sumObj elementArms elementFrom elementInj elementCovers Refl)) $ kind $
                           member "name" nameS none)
            (\[e, n] => PayloadSequence n e))
  $ ALast (arm "tagged" (member "arms" (seq1 (obj taggedArmObj)) $ kind $ member "name" nameS none) (\[as, n] => PayloadTagged n as))

public export
payloadAttributeFrom : PayloadAttributeDesc -> Choice [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]]
payloadAttributeFrom (PayloadFlat n t) = Here [n, t]
payloadAttributeFrom (PayloadSequence n e) = There (Here [e, n])
payloadAttributeFrom (PayloadTagged n as) = There (There (Here [as, n]))

0 payloadAttributeInj : (c : Choice [[Name, FlowTypeDesc], [ElementDesc, Name], [NonEmpty TaggedArmDesc, Name]])
                     -> payloadAttributeFrom (injectArms payloadAttributeArms c) = c
payloadAttributeInj (Here [_, _]) = Refl
payloadAttributeInj (There (Here [_, _])) = Refl
payloadAttributeInj (There (There (Here [_, _]))) = Refl

0 payloadAttributeCovers : (x : PayloadAttributeDesc) -> injectArms payloadAttributeArms (payloadAttributeFrom x) = x
payloadAttributeCovers (PayloadFlat _ _) = Refl
payloadAttributeCovers (PayloadSequence _ _) = Refl
payloadAttributeCovers (PayloadTagged _ _) = Refl

public export
payloadObj : Obj PayloadDesc
payloadObj =
  recordObj (member "attributes" (setOf (obj (sumObj payloadAttributeArms payloadAttributeFrom payloadAttributeInj payloadAttributeCovers Refl))) none)
    (\[as] => MkPayload as) (\(MkPayload as) => [as]) (\[_] => Refl) (\(MkPayload _) => Refl) Refl

public export
errorPayloadArms : Arms Outer ErrorPayloadDesc [[], [PayloadDesc]]
errorPayloadArms = ACons (arm "never" (kind none) (\[] => ErrorNever))
                 $ ALast (arm "payload" (kind $ member "payload" (obj payloadObj) none) (\[p] => ErrorPayload p))

public export
errorPayloadFrom : ErrorPayloadDesc -> Choice [[], [PayloadDesc]]
errorPayloadFrom ErrorNever = Here []
errorPayloadFrom (ErrorPayload p) = There (Here [p])

0 errorPayloadInj : (c : Choice [[], [PayloadDesc]]) -> errorPayloadFrom (injectArms errorPayloadArms c) = c
errorPayloadInj (Here []) = Refl
errorPayloadInj (There (Here [_])) = Refl

0 errorPayloadCovers : (x : ErrorPayloadDesc) -> injectArms errorPayloadArms (errorPayloadFrom x) = x
errorPayloadCovers ErrorNever = Refl
errorPayloadCovers (ErrorPayload _) = Refl

public export
errorPayloadObj : Obj ErrorPayloadDesc
errorPayloadObj = sumObj errorPayloadArms errorPayloadFrom errorPayloadInj errorPayloadCovers Refl

public export
againArms : Arms Outer AgainDesc [[], []]
againArms = ACons (arm "untilSettled" (kind none) (\[] => AgainUntilSettled)) $ ALast (arm "once" (kind none) (\[] => AgainOnce))

public export
againFrom : AgainDesc -> Choice [[], []]
againFrom AgainUntilSettled = Here []
againFrom AgainOnce = There (Here [])

0 againInj : (c : Choice [[], []]) -> againFrom (injectArms againArms c) = c
againInj (Here []) = Refl
againInj (There (Here [])) = Refl

0 againCovers : (x : AgainDesc) -> injectArms againArms (againFrom x) = x
againCovers AgainUntilSettled = Refl
againCovers AgainOnce = Refl

public export
againObj : Obj AgainDesc
againObj = sumObj againArms againFrom againInj againCovers Refl

public export
dueArms : Arms Outer DueDesc [[], [SafeInt], [Name]]
dueArms = ACons (arm "spawned" (kind none) (\[] => DueSpawned))
        $ ACons (arm "after" (kind $ member "millis" intS none) (\[m] => DueAfter m))
        $ ALast (arm "at" (member "attribute" nameS $ kind none) (\[a] => DueAt a))

public export
dueFrom : DueDesc -> Choice [[], [SafeInt], [Name]]
dueFrom DueSpawned = Here []
dueFrom (DueAfter m) = There (Here [m])
dueFrom (DueAt a) = There (There (Here [a]))

0 dueInj : (c : Choice [[], [SafeInt], [Name]]) -> dueFrom (injectArms dueArms c) = c
dueInj (Here []) = Refl
dueInj (There (Here [_])) = Refl
dueInj (There (There (Here [_]))) = Refl

0 dueCovers : (x : DueDesc) -> injectArms dueArms (dueFrom x) = x
dueCovers DueSpawned = Refl
dueCovers (DueAfter _) = Refl
dueCovers (DueAt _) = Refl

public export
clockEntryObj : Obj ClockEntryDesc
clockEntryObj = recordObj (member "param" nameS $ member "resolution" (word resolutionWords) none)
  (\[p, r] => MkClockEntry p r) (\(MkClockEntry p r) => [p, r]) (\[_, _] => Refl) (\(MkClockEntry _ _) => Refl) Refl

public export
commitArms : Arms Outer CommitDesc [[], [List ClockEntryDesc, Name]]
commitArms = ACons (arm "nothing" (kind none) (\[] => CommitNothing))
           $ ALast (arm "through" (member "clock" (setOf (obj clockEntryObj)) $ kind $ member "updateProgram" nameS none)
                     (\[c, u] => CommitThrough u c))

public export
commitFrom : CommitDesc -> Choice [[], [List ClockEntryDesc, Name]]
commitFrom CommitNothing = Here []
commitFrom (CommitThrough u c) = There (Here [c, u])

0 commitInj : (c : Choice [[], [List ClockEntryDesc, Name]]) -> commitFrom (injectArms commitArms c) = c
commitInj (Here []) = Refl
commitInj (There (Here [_, _])) = Refl

0 commitCovers : (x : CommitDesc) -> injectArms commitArms (commitFrom x) = x
commitCovers CommitNothing = Refl
commitCovers (CommitThrough _ _) = Refl

public export
commitObj : Obj CommitDesc
commitObj = sumObj commitArms commitFrom commitInj commitCovers Refl

public export
flowReadObj : Obj FlowReadDesc
flowReadObj = recordObj (member "bind" (setOf (knot KArgument)) $ member "name" nameS $ member "query" nameS none)
  (\[b, n, q] => MkFlowRead n q b) (\(MkFlowRead n q b) => [b, n, q]) (\[_, _, _] => Refl) (\(MkFlowRead _ _ _) => Refl) Refl

public export
awaitObj : Obj AwaitDesc
awaitObj = recordObj (member "key" (set1 (knot KBinding)) $ member "relation" nameS none)
  (\[k, r] => MkAwait r k) (\(MkAwait r k) => [k, r]) (\[_, _] => Refl) (\(MkAwait _ _) => Refl) Refl

public export
taskObj : Obj TaskDesc
taskObj =
  recordObj (member "awaits" (setOf (obj awaitObj)) $ member "commit" (obj commitObj) $
             member "due" (obj (sumObj dueArms dueFrom dueInj dueCovers Refl)) $ member "error" (obj errorPayloadObj) $
             member "input" (obj payloadObj) $ member "name" nameS $ member "output" (obj payloadObj) $
             member "reads" (setOf (obj flowReadObj)) $ member "retry" (obj againObj) $ member "uses" (seqOf nameS) $
             member "waits" (obj againObj) none)
    (\[aw, c, d, e, i, n, o, r, re, u, w] => MkTask n i o e r aw u re w d c)
    (\(MkTask n i o e r aw u re w d c) => [aw, c, d, e, i, n, o, r, re, u, w])
    (\[_, _, _, _, _, _, _, _, _, _, _] => Refl) (\(MkTask _ _ _ _ _ _ _ _ _ _ _) => Refl) Refl

public export
finishObj : Obj FinishDesc
finishObj =
  recordObj (member "commit" (obj commitObj) $ member "error" (obj errorPayloadObj) $ member "output" (obj payloadObj) $
             member "reads" (setOf nameS) $ member "retry" (obj againObj) $ member "uses" (seqOf nameS) $
             member "waits" (obj againObj) none)
    (\[c, e, o, r, re, u, w] => MkFinish r o e u re w c) (\(MkFinish r o e u re w c) => [c, e, o, r, re, u, w])
    (\[_, _, _, _, _, _, _] => Refl) (\(MkFinish _ _ _ _ _ _ _) => Refl) Refl

public export
taskGroupObj : Obj TaskGroupDesc
taskGroupObj =
  recordObj (member "finish" (obj finishObj) $ member "input" (obj payloadObj) $ member "name" nameS $
             member "start" (seqOf (knot KSpawn)) none)
    (\[f, i, n, s] => MkTaskGroup n i s f) (\(MkTaskGroup n i s f) => [f, i, n, s]) (\[_, _, _, _] => Refl)
    (\(MkTaskGroup _ _ _ _) => Refl) Refl

public export
cronFieldArms : Arms Outer CronFieldDesc [[], [NonEmpty SafeInt]]
cronFieldArms = ACons (arm "every" (kind none) (\[] => CronEvery))
              $ ALast (arm "at" (kind $ member "values" (set1 intS) none) (\[vs] => CronAt vs))

public export
cronFieldFrom : CronFieldDesc -> Choice [[], [NonEmpty SafeInt]]
cronFieldFrom CronEvery = Here []
cronFieldFrom (CronAt vs) = There (Here [vs])

0 cronFieldInj : (c : Choice [[], [NonEmpty SafeInt]]) -> cronFieldFrom (injectArms cronFieldArms c) = c
cronFieldInj (Here []) = Refl
cronFieldInj (There (Here [_])) = Refl

0 cronFieldCovers : (x : CronFieldDesc) -> injectArms cronFieldArms (cronFieldFrom x) = x
cronFieldCovers CronEvery = Refl
cronFieldCovers (CronAt _) = Refl

public export
cronFieldObj : Obj CronFieldDesc
cronFieldObj = sumObj cronFieldArms cronFieldFrom cronFieldInj cronFieldCovers Refl

public export
cronObj : Obj CronDesc
cronObj =
  recordObj (member "dayOfMonth" (obj cronFieldObj) $ member "dayOfWeek" (obj cronFieldObj) $ member "hour" (obj cronFieldObj) $
             member "minute" (obj cronFieldObj) $ member "month" (obj cronFieldObj) none)
    (\[dm, dw, h, mi, mo] => MkCron mi h dm mo dw) (\(MkCron mi h dm mo dw) => [dm, dw, h, mi, mo])
    (\[_, _, _, _, _] => Refl) (\(MkCron _ _ _ _ _) => Refl) Refl

public export
triggerArms : Arms Outer TriggerDesc [[CronDesc, NonEmpty Name], [], []]
triggerArms = ACons (arm "schedule" (member "cron" (obj cronObj) $ kind $ member "members" (set1 nameS) none) (\[c, m] => TriggerSchedule c m))
            $ ACons (arm "operator" (kind none) (\[] => TriggerOperator))
            $ ALast (arm "app" (kind none) (\[] => TriggerApp))

public export
triggerFrom : TriggerDesc -> Choice [[CronDesc, NonEmpty Name], [], []]
triggerFrom (TriggerSchedule c m) = Here [c, m]
triggerFrom TriggerOperator = There (Here [])
triggerFrom TriggerApp = There (There (Here []))

0 triggerInj : (c : Choice [[CronDesc, NonEmpty Name], [], []]) -> triggerFrom (injectArms triggerArms c) = c
triggerInj (Here [_, _]) = Refl
triggerInj (There (Here [])) = Refl
triggerInj (There (There (Here []))) = Refl

0 triggerCovers : (x : TriggerDesc) -> injectArms triggerArms (triggerFrom x) = x
triggerCovers (TriggerSchedule _ _) = Refl
triggerCovers TriggerOperator = Refl
triggerCovers TriggerApp = Refl

public export
rootSourceArms : Arms Outer RootSourceDesc [[], [NonEmpty FlowAttributeDesc, Name]]
rootSourceArms = ACons (arm "given" (kind none) (\[] => RootGiven))
               $ ALast (arm "derived" (member "key" (set1 (obj flowAttributeObj)) $ kind $ member "query" nameS none)
                         (\[k, q] => RootDerived k q))

public export
rootSourceFrom : RootSourceDesc -> Choice [[], [NonEmpty FlowAttributeDesc, Name]]
rootSourceFrom RootGiven = Here []
rootSourceFrom (RootDerived k q) = There (Here [k, q])

0 rootSourceInj : (c : Choice [[], [NonEmpty FlowAttributeDesc, Name]]) -> rootSourceFrom (injectArms rootSourceArms c) = c
rootSourceInj (Here []) = Refl
rootSourceInj (There (Here [_, _])) = Refl

0 rootSourceCovers : (x : RootSourceDesc) -> injectArms rootSourceArms (rootSourceFrom x) = x
rootSourceCovers RootGiven = Refl
rootSourceCovers (RootDerived _ _) = Refl

public export
exclusiveArms : Arms Outer ExclusiveDesc [[], [Contended, ExprDesc]]
exclusiveArms = ACons (arm "shared" (kind none) (\[] => Shared))
              $ ALast (arm "exclusive" (member "contended" (word contendedWords) $ member "key" (knot KExpr) $ kind none)
                        (\[c, k] => Exclusive k c))

public export
exclusiveFrom : ExclusiveDesc -> Choice [[], [Contended, ExprDesc]]
exclusiveFrom Shared = Here []
exclusiveFrom (Exclusive k c) = There (Here [c, k])

0 exclusiveInj : (c : Choice [[], [Contended, ExprDesc]]) -> exclusiveFrom (injectArms exclusiveArms c) = c
exclusiveInj (Here []) = Refl
exclusiveInj (There (Here [_, _])) = Refl

0 exclusiveCovers : (x : ExclusiveDesc) -> injectArms exclusiveArms (exclusiveFrom x) = x
exclusiveCovers Shared = Refl
exclusiveCovers (Exclusive _ _) = Refl

public export
windowArms : Arms Outer WindowDesc [[], [SafeInt, SafeInt]]
windowArms = ACons (arm "always" (kind none) (\[] => WindowAlways))
           $ ALast (arm "utcHours" (member "closes" intS $ kind $ member "opens" intS none) (\[c, o] => WindowUtcHours o c))

public export
windowFrom : WindowDesc -> Choice [[], [SafeInt, SafeInt]]
windowFrom WindowAlways = Here []
windowFrom (WindowUtcHours o c) = There (Here [c, o])

0 windowInj : (c : Choice [[], [SafeInt, SafeInt]]) -> windowFrom (injectArms windowArms c) = c
windowInj (Here []) = Refl
windowInj (There (Here [_, _])) = Refl

0 windowCovers : (x : WindowDesc) -> injectArms windowArms (windowFrom x) = x
windowCovers WindowAlways = Refl
windowCovers (WindowUtcHours _ _) = Refl

public export
preconditionArms : Arms Outer PreconditionDesc [[], [NonEmpty Name]]
preconditionArms = ACons (arm "none" (kind none) (\[] => PreconditionNone))
                 $ ALast (arm "idle" (member "flows" (set1 nameS) $ kind none) (\[fs] => PreconditionIdle fs))

public export
preconditionFrom : PreconditionDesc -> Choice [[], [NonEmpty Name]]
preconditionFrom PreconditionNone = Here []
preconditionFrom (PreconditionIdle fs) = There (Here [fs])

0 preconditionInj : (c : Choice [[], [NonEmpty Name]]) -> preconditionFrom (injectArms preconditionArms c) = c
preconditionInj (Here []) = Refl
preconditionInj (There (Here [_])) = Refl

0 preconditionCovers : (x : PreconditionDesc) -> injectArms preconditionArms (preconditionFrom x) = x
preconditionCovers PreconditionNone = Refl
preconditionCovers (PreconditionIdle _) = Refl

public export
rootObj : Obj RootDesc
rootObj =
  recordObj (member "exclusive" (obj (sumObj exclusiveArms exclusiveFrom exclusiveInj exclusiveCovers Refl)) $
             member "finish" (obj finishObj) $ member "input" (obj payloadObj) $ member "name" nameS $
             member "precondition" (obj (sumObj preconditionArms preconditionFrom preconditionInj preconditionCovers Refl)) $
             member "source" (obj (sumObj rootSourceArms rootSourceFrom rootSourceInj rootSourceCovers Refl)) $
             member "start" (seqOf (knot KSpawn)) $
             member "trigger" (obj (sumObj triggerArms triggerFrom triggerInj triggerCovers Refl)) $
             member "window" (obj (sumObj windowArms windowFrom windowInj windowCovers Refl)) none)
    (\[e, f, i, n, p, s, st, t, w] => MkRoot n t s i st f e w p) (\(MkRoot n t s i st f e w p) => [e, f, i, n, p, s, st, t, w])
    (\[_, _, _, _, _, _, _, _, _] => Refl) (\(MkRoot _ _ _ _ _ _ _ _ _) => Refl) Refl

public export
edgeObj : Obj EdgeDesc
edgeObj =
  recordObj (member "from" nameS $ member "name" nameS $ member "spawns" (seqOf (knot KSpawn)) $ member "to" nameS none)
    (\[f, n, s, t] => MkEdge n f t s) (\(MkEdge n f t s) => [f, n, s, t]) (\[_, _, _, _] => Refl) (\(MkEdge _ _ _ _) => Refl) Refl

public export
flowResourceObj : Obj FlowResourceDesc
flowResourceObj = recordObj (member "name" nameS $ member "seats" intS none)
  (\[n, s] => MkFlowResource n s) (\(MkFlowResource n s) => [n, s]) (\[_, _] => Refl) (\(MkFlowResource _ _) => Refl) Refl

public export
flowObj : Obj FlowDesc
flowObj =
  recordObj (member "edges" (setOf (obj edgeObj)) $ member "groups" (setOf (obj taskGroupObj)) $ member "name" nameS $
             member "pauseHandles" (setOf nameS) $ member "resources" (setOf (obj flowResourceObj)) $
             member "roots" (setOf (obj rootObj)) $ member "tasks" (setOf (obj taskObj)) $ member "writer" nameS none)
    (\[e, g, n, p, r, ro, t, w] => MkFlow n w t g ro e r p) (\(MkFlow n w t g ro e r p) => [e, g, n, p, r, ro, t, w])
    (\[_, _, _, _, _, _, _, _] => Refl) (\(MkFlow _ _ _ _ _ _ _ _) => Refl) Refl

-- 2.1 The schema layers

public export
schemaObj : Obj SchemaDesc
schemaObj =
  recordObj (member "bases" (SLeaf LNameSet) $ member "claims" (setOf (obj claimsObj)) $
             member "constraints" (setOf (obj constraintObj)) $ member "endpoints" (setOf (obj endpointObj)) $
             member "enumerations" (setOf (obj enumerationObj)) $ member "flows" (setOf (obj flowObj)) $
             member "functions" (setOf (obj fnObj)) $ member "lockGroups" (setOf (obj lockGroupObj)) $
             member "loginRoles" (setOf (obj loginRoleObj)) $ member "name" nameS $ member "policies" (setOf (obj policyObj)) $
             member "principals" (setOf (obj principalObj)) $ member "psqlLogins" (setOf (obj psqlLoginObj)) $
             member "publications" (setOf (obj publicationObj)) $ member "queries" (setOf (obj queryObj)) $
             member "refinements" (setOf (obj refinementObj)) $ member "relations" (setOf (obj relationObj)) $
             member "snapshots" (setOf (obj snapshotObj)) $
             member "sums" (setOf (obj sumTypeObj)) $ member "updatePrograms" (setOf (obj updateProgramObj)) $
             member "watches" (setOf (obj watchObj)) none)
    (\[b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w] =>
       MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w)
    (\(MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w) =>
       [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (\[_, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _] => Refl)
    (\(MkSchema _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _) => Refl) Refl

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input's sidecars
------------------------------------------------------------------------------------------------------------------------

||| An export's members: the arm's tag is its declaration's kind, one arm per kind the emit map names.
public export
ExportArms : List (List Type)
ExportArms = [[Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name], [Name, ProjectPath, Name]]

public export
exportArms : Arms Outer Export ExportArms
exportArms =
  ACons (arm "schema" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclSchema Refl n m e)) $
  ACons (arm "refinement" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclRefinement Refl n m e)) $
  ACons (arm "enumeration" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclEnumeration Refl n m e)) $
  ACons (arm "sum" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclSum Refl n m e)) $
  ACons (arm "relation" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclRelation Refl n m e)) $
  ACons (arm "lockGroup" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclLockGroup Refl n m e)) $
  ACons (arm "function" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclFunction Refl n m e)) $
  ACons (arm "claims" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclClaims Refl n m e)) $
  ACons (arm "query" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclQuery Refl n m e)) $
  ACons (arm "updateProgram" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclUpdateProgram Refl n m e)) $
  ACons (arm "principal" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclPrincipal Refl n m e)) $
  ACons (arm "loginRole" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclLoginRole Refl n m e)) $
  ACons (arm "endpoint" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclEndpoint Refl n m e)) $
  ACons (arm "flow" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclFlow Refl n m e)) $
  ALast (arm "snapshot" (member "export" nameS $ kind $ member "module" (SLeaf LProjectPath) $ member "name" nameS none) (\[e, m, n] => MkExport DeclSnapshot Refl n m e))

public export
exportFrom : Export -> Choice ExportArms
exportFrom (MkExport DeclSchema _ n m e) = Here [e, m, n]
exportFrom (MkExport DeclRefinement _ n m e) = There (Here [e, m, n])
exportFrom (MkExport DeclEnumeration _ n m e) = There (There (Here [e, m, n]))
exportFrom (MkExport DeclSum _ n m e) = There (There (There (Here [e, m, n])))
exportFrom (MkExport DeclRelation _ n m e) = There (There (There (There (Here [e, m, n]))))
exportFrom (MkExport DeclLockGroup _ n m e) = There (There (There (There (There (Here [e, m, n])))))
exportFrom (MkExport DeclFunction _ n m e) = There (There (There (There (There (There (Here [e, m, n]))))))
exportFrom (MkExport DeclClaims _ n m e) = There (There (There (There (There (There (There (Here [e, m, n])))))))
exportFrom (MkExport DeclQuery _ n m e) = There (There (There (There (There (There (There (There (Here [e, m, n]))))))))
exportFrom (MkExport DeclUpdateProgram _ n m e) = There (There (There (There (There (There (There (There (There (Here [e, m, n])))))))))
exportFrom (MkExport DeclPrincipal _ n m e) = There (There (There (There (There (There (There (There (There (There (Here [e, m, n]))))))))))
exportFrom (MkExport DeclLoginRole _ n m e) = There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n])))))))))))
exportFrom (MkExport DeclEndpoint _ n m e) = There (There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n]))))))))))))
exportFrom (MkExport DeclFlow _ n m e) = There (There (There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n])))))))))))))
exportFrom (MkExport DeclSnapshot _ n m e) = There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [e, m, n]))))))))))))))
exportFrom (MkExport DeclConstraint Refl _ _ _) impossible
exportFrom (MkExport DeclPolicy Refl _ _ _) impossible
exportFrom (MkExport DeclPsqlLogin Refl _ _ _) impossible
exportFrom (MkExport DeclWatch Refl _ _ _) impossible

0 exportInj : (c : Choice ExportArms) -> exportFrom (injectArms exportArms c) = c
exportInj (Here [_, _, _]) = Refl
exportInj (There (Here [_, _, _])) = Refl
exportInj (There (There (Here [_, _, _]))) = Refl
exportInj (There (There (There (Here [_, _, _])))) = Refl
exportInj (There (There (There (There (Here [_, _, _]))))) = Refl
exportInj (There (There (There (There (There (Here [_, _, _])))))) = Refl
exportInj (There (There (There (There (There (There (Here [_, _, _]))))))) = Refl
exportInj (There (There (There (There (There (There (There (Here [_, _, _])))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (Here [_, _, _])))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _])))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _])))))))))))))) = Refl
exportInj (There (There (There (There (There (There (There (There (There (There (There (There (There (There (Here [_, _, _]))))))))))))))) = Refl

0 exportCovers : (x : Export) -> injectArms exportArms (exportFrom x) = x
exportCovers (MkExport DeclSchema Refl _ _ _) = Refl
exportCovers (MkExport DeclRefinement Refl _ _ _) = Refl
exportCovers (MkExport DeclEnumeration Refl _ _ _) = Refl
exportCovers (MkExport DeclSum Refl _ _ _) = Refl
exportCovers (MkExport DeclRelation Refl _ _ _) = Refl
exportCovers (MkExport DeclLockGroup Refl _ _ _) = Refl
exportCovers (MkExport DeclFunction Refl _ _ _) = Refl
exportCovers (MkExport DeclClaims Refl _ _ _) = Refl
exportCovers (MkExport DeclQuery Refl _ _ _) = Refl
exportCovers (MkExport DeclUpdateProgram Refl _ _ _) = Refl
exportCovers (MkExport DeclPrincipal Refl _ _ _) = Refl
exportCovers (MkExport DeclLoginRole Refl _ _ _) = Refl
exportCovers (MkExport DeclEndpoint Refl _ _ _) = Refl
exportCovers (MkExport DeclFlow Refl _ _ _) = Refl
exportCovers (MkExport DeclSnapshot Refl _ _ _) = Refl
exportCovers (MkExport DeclConstraint Refl _ _ _) impossible
exportCovers (MkExport DeclPolicy Refl _ _ _) impossible
exportCovers (MkExport DeclPsqlLogin Refl _ _ _) impossible
exportCovers (MkExport DeclWatch Refl _ _ _) impossible

public export
emitMapObj : Obj EmitMap
emitMapObj = recordObj (member "exports" (setOf (obj (sumObj exportArms exportFrom exportInj exportCovers Refl))) none)
  (\[es] => MkEmitMap es) (\(MkEmitMap es) => [es]) (\[_] => Refl) (\(MkEmitMap _) => Refl) Refl

||| The description as written: its root's name and its layers, in order. The reader stacks it (Grizzle.Desc.Decode),
||| the writer writes a description's own (toRaw).
public export
record RawDesc where
  constructor MkRawDesc
  root : Name
  schemas : NonEmpty SchemaDesc

||| A description as written: its root's name, the last layer's, and its layers in their one order.
public export
toRaw : SemanticDesc -> RawDesc
toRaw d = MkRawDesc (rootLayer d).name (layerList d)

||| The description: its root's name and its layers, in their one order (stacked by the reader beside the spec).
public export
descriptionObj : Obj RawDesc
descriptionObj = recordObj (member "root" nameS $ member "schemas" (seq1 (obj schemaObj)) none)
  (\[r, ss] => MkRawDesc r ss) (\(MkRawDesc r ss) => [r, ss]) (\[_, _] => Refl) (\(MkRawDesc _ _) => Refl) Refl

------------------------------------------------------------------------------------------------------------------------
-- The knots' writers agree with their specs
------------------------------------------------------------------------------------------------------------------------

||| An object's members as its spec writes them: each value by its member's spec, the arm's `kind` at its place.
public export
encodeFieldsIn : {0 h : HasKind} -> {0 ts : List Type} -> Fields Inner h ts -> String -> All ts -> List (String, Json)
encodeFieldsIn FNil _ [] = []
encodeFieldsIn (FMember n s fs) tag (x :: xs) = (n.text, encodeIn s x) :: encodeFieldsIn fs tag xs
encodeFieldsIn (FKind fs) tag xs = ("kind", JString tag) :: encodeFieldsIn fs tag xs
encodeFieldsIn FValues tag [MkValuesBody (MkNonEmpty a as) _ ts] =
  membersOf {v = Inner} FValues tag (valuesMembers (encodeAttribute a :: encodeHeading as) (encodeTuples ts))

||| A writer agrees with a sum's arms: on every arm's values, it writes the arm's members.
public export
data ArmsAgree : {0 a : Type} -> {0 tss : List (List Type)} -> (a -> Json) -> Arms Inner a tss -> Type where
  AgreeLast : {0 a : Type} -> {0 ts : List Type} -> {0 enc : a -> Json} -> {0 arm : ArmSpec Inner a ts}
           -> ((hs : All ts) -> enc (arm.inject hs) = JObject (encodeFieldsIn arm.fields arm.tag.text hs))
           -> ArmsAgree enc (ALast arm)
  AgreeCons : {0 a : Type} -> {0 ts : List Type} -> {0 tss : List (List Type)} -> {0 enc : a -> Json} -> {0 arm : ArmSpec Inner a ts} -> {0 rest : Arms Inner a tss}
           -> ((hs : All ts) -> enc (arm.inject hs) = JObject (encodeFieldsIn arm.fields arm.tag.text hs))
           -> ArmsAgree enc rest -> ArmsAgree enc (ACons arm rest)

||| A knot's writer agrees with its shape.
public export
data ShapeAgrees : {0 a : Type} -> {0 tss : List (List Type)} -> (a -> Json) -> Shape Inner a tss -> Type where
  AgreeRecord : {0 a : Type} -> {0 ts : List Type} -> {0 enc : a -> Json} -> {0 fs : Fields Inner NoKind ts} -> {0 build : All ts -> a}
             -> ((hs : All ts) -> enc (build hs) = JObject (encodeFieldsIn fs "" hs)) -> ShapeAgrees enc (Record fs build)
  AgreeSum : {0 a : Type} -> {0 tss : List (List Type)} -> {0 enc : a -> Json} -> {0 as : Arms Inner a tss} -> ArmsAgree enc as -> ShapeAgrees enc (Sum as)

||| Every knot's hand-written writer writes exactly what its spec states, arm by arm: a tag, a member, a field's
||| place or a value's writer that differed would not reduce to the same node, so this fails to compile.
public export
agree : (k : Knot) -> ShapeAgrees (encodeKnot k) (knotShape k)
agree KType = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1] => Refl)
agree KNumericPrecision = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KByteBound = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1] => Refl)
agree KByteContent = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeLast (\[] => Refl)
agree KEnumSubset = AgreeSum $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1] => Refl)
agree KPattern = AgreeRecord (\[x1, x2] => Refl)
agree KAttribute = AgreeRecord (\[x1, x2] => Refl)
agree KValue = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KExpr = AgreeSum $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KBinding = AgreeRecord (\[x1, x2] => Refl)
agree KArgument = AgreeRecord (\[x1, x2] => Refl)
agree KRowsArgument = AgreeRecord (\[x1, x2] => Refl)
agree KCaseArm = AgreeRecord (\[x1, x2] => Refl)
agree KSource = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1] => Refl)
agree KRelation = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[MkValuesBody (MkNonEmpty a as) _ ts] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeCons (\[x1, x2, x3, x4] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3] => Refl) $ AgreeLast (\[x1, x2, x3] => Refl)
agree KRule = AgreeRecord (\[x1, x2, x3] => Refl)
agree KAtom = AgreeRecord (\[x1, x2] => Refl)
agree KProjected = AgreeRecord (\[x1, x2] => Refl)
agree KHead = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeCons (\[] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KOrdering = AgreeRecord (\[x1, x2] => Refl)
agree KCount = AgreeSum $ AgreeCons (\[x1] => Refl) $ AgreeLast (\[x1] => Refl)
agree KSpawn = AgreeSum $ AgreeCons (\[x1, x2] => Refl) $ AgreeCons (\[x1, x2, x3, x4] => Refl) $ AgreeLast (\[x1, x2] => Refl)
agree KArmSpawns = AgreeRecord (\[x1, x2] => Refl)
