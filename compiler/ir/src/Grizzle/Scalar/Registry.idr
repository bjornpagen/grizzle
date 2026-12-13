module Grizzle.Scalar.Registry

import Data.Vect
import Grizzle.Types
import Grizzle.PgAxiom

%default total

public export
data IntWidth : Type where
  W16 : IntWidth
  W32 : IntWidth
  W64 : IntWidth

public export
data TimeField : Type where
  TfYear   : TimeField
  TfMonth  : TimeField
  TfDay    : TimeField
  TfHour   : TimeField
  TfMinute : TimeField
  TfSecond : TimeField
  TfEpoch  : TimeField

-- Algebraic flags driving incremental delta maintenance and aggregate classification.
public export
data AlgebraFlag : Type where
  Linear   : AlgebraFlag
  GroupOp  : AlgebraFlag
  MonoidOp : AlgebraFlag
  Extremum : AlgebraFlag

eqAlgebraFlag : AlgebraFlag -> AlgebraFlag -> Bool
eqAlgebraFlag Linear   Linear   = True
eqAlgebraFlag GroupOp  GroupOp  = True
eqAlgebraFlag MonoidOp MonoidOp = True
eqAlgebraFlag Extremum Extremum = True
eqAlgebraFlag _        _        = False

export
Eq AlgebraFlag where
  (==) = eqAlgebraFlag

public export
data Volatility : Type where
  Immutable : Volatility
  Stable    : Volatility

public export
data Leakproof : Type where
  IsLeakproof  : Leakproof
  NotLeakproof : Leakproof

public export
data NfcBehavior : Type where
  NfcNonText     : NfcBehavior
  NfcAlwaysAscii : NfcBehavior
  NfcPreserving  : NfcBehavior
  NfcNeedsCheck  : NfcBehavior

-- Static preconditions checked or discharged so runtime evaluation stays total and NULL-free.
public export
data Precondition : Type where
  PreNonZeroDivisor    : (argIdx : Nat) -> Precondition
  PreNoIntOverflow     : (width : IntWidth) -> Precondition
  PreShiftInRange      : (argIdx : Nat) -> (width : IntWidth) -> Precondition
  PrePositiveArg       : (argIdx : Nat) -> Precondition
  PreNonNegativeArg    : (argIdx : Nat) -> Precondition
  PreInBoundsIndex     : (arrArg : Nat) -> (idxArg : Nat) -> Precondition
  PreValidRangeBounds  : (lowerArg : Nat) -> (upperArg : Nat) -> Precondition
  PreValidTimezone     : (tzArg : Nat) -> Precondition
  PreValidRegexPattern : (patArg : Nat) -> Precondition
  PreValidHexEncoding  : (argIdx : Nat) -> Precondition
  PreValidXml          : (argIdx : Nat) -> Precondition
  PreValidJsonPath     : (pathArg : Nat) -> Precondition
  PreValidTsQuery      : (queryArg : Nat) -> Precondition
  PreCastSafe          : (fromTy : ScalarTy) -> (toTy : ScalarTy) -> Precondition

-- Thirteen scalar namespaces represented as nested closed sums.
public export
data BoolFn : Type where
  BoolAnd : BoolFn
  BoolOr  : BoolFn
  BoolNot : BoolFn
  BoolXor : BoolFn

public export
data CmpFn : Type where
  CmpEq       : (ty : ScalarTy) -> CmpFn
  CmpNe       : (ty : ScalarTy) -> CmpFn
  CmpLt       : (ty : ScalarTy) -> CmpFn
  CmpLe       : (ty : ScalarTy) -> CmpFn
  CmpGt       : (ty : ScalarTy) -> CmpFn
  CmpGe       : (ty : ScalarTy) -> CmpFn
  CmpBetween  : (ty : ScalarTy) -> CmpFn
  CmpLeast    : (ty : ScalarTy) -> CmpFn
  CmpGreatest : (ty : ScalarTy) -> CmpFn

public export
data IntFn : Type where
  IntAdd         : (w : IntWidth) -> IntFn
  IntSub         : (w : IntWidth) -> IntFn
  IntMul         : (w : IntWidth) -> IntFn
  IntDiv         : (w : IntWidth) -> IntFn
  IntMod         : (w : IntWidth) -> IntFn
  IntNeg         : (w : IntWidth) -> IntFn
  IntAbs         : (w : IntWidth) -> IntFn
  IntBitAnd      : (w : IntWidth) -> IntFn
  IntBitOr       : (w : IntWidth) -> IntFn
  IntBitXor      : (w : IntWidth) -> IntFn
  IntBitNot      : (w : IntWidth) -> IntFn
  IntShiftL      : (w : IntWidth) -> IntFn
  IntShiftR      : (w : IntWidth) -> IntFn
  IntWidthBucket : (w : IntWidth) -> IntFn

public export
data NumFn : Type where
  NumAdd         : NumFn
  NumSub         : NumFn
  NumMul         : NumFn
  NumDiv         : NumFn
  NumMod         : NumFn
  NumNeg         : NumFn
  NumAbs         : NumFn
  NumFloor       : NumFn
  NumCeil        : NumFn
  NumRound       : NumFn
  NumTrunc       : NumFn
  NumWidthBucket : NumFn

public export
data TextFn : Type where
  TextConcat       : TextFn
  TextLength       : TextFn
  TextOctetLength  : TextFn
  TextLower        : TextFn
  TextUpper        : TextFn
  TextTrim         : TextFn
  TextLTrim        : TextFn
  TextRTrim        : TextFn
  TextSubstr       : TextFn
  TextReplace      : TextFn
  TextStartsWith   : TextFn
  TextContains     : TextFn
  TextLike         : TextFn
  TextRegexMatch   : TextFn
  TextPatternParam : TextFn
  TextEnUsAl2Key   : TextFn

public export
data BytesFn : Type where
  BytesConcat       : BytesFn
  BytesOctetLength  : BytesFn
  BytesSubstr       : BytesFn
  BytesSha256       : BytesFn
  BytesHexEncode    : BytesFn
  BytesHexDecode    : BytesFn
  BytesBase32Encode : BytesFn
  BytesBase64Encode : BytesFn

public export
data TimeFn : Type where
  TimeAddInterval : TimeFn
  TimeSubInterval : TimeFn
  TimeDiff        : TimeFn
  TimeTrunc       : (field : TimeField) -> TimeFn
  TimeExtract     : (field : TimeField) -> TimeFn
  TimeWallToUtc   : TimeFn
  TimeUtcToWall   : TimeFn
  DateAddDays     : TimeFn
  DateDiffDays    : TimeFn
  IntervalAdd     : TimeFn
  IntervalSub     : TimeFn
  IntervalNeg     : TimeFn
  IntervalScale   : TimeFn

-- PostgreSQL range operations and Allen's thirteen interval relations.
public export
data AllenFn : Type where
  RangeConstruct     : (elemTy : ScalarTy) -> AllenFn
  RangeLower         : (elemTy : ScalarTy) -> AllenFn
  RangeUpper         : (elemTy : ScalarTy) -> AllenFn
  RangeIsEmpty       : (elemTy : ScalarTy) -> AllenFn
  RangeContainsElem  : (elemTy : ScalarTy) -> AllenFn
  RangeContainsRange : (elemTy : ScalarTy) -> AllenFn
  RangeOverlaps      : (elemTy : ScalarTy) -> AllenFn
  RangeUnion         : (elemTy : ScalarTy) -> AllenFn
  RangeIntersect     : (elemTy : ScalarTy) -> AllenFn
  RangeDiff          : (elemTy : ScalarTy) -> AllenFn
  AllenBefore        : (elemTy : ScalarTy) -> AllenFn
  AllenAfter         : (elemTy : ScalarTy) -> AllenFn
  AllenMeets         : (elemTy : ScalarTy) -> AllenFn
  AllenMetBy         : (elemTy : ScalarTy) -> AllenFn
  AllenOverlaps      : (elemTy : ScalarTy) -> AllenFn
  AllenOverlappedBy  : (elemTy : ScalarTy) -> AllenFn
  AllenStarts        : (elemTy : ScalarTy) -> AllenFn
  AllenStartedBy     : (elemTy : ScalarTy) -> AllenFn
  AllenDuring        : (elemTy : ScalarTy) -> AllenFn
  AllenContains      : (elemTy : ScalarTy) -> AllenFn
  AllenFinishes      : (elemTy : ScalarTy) -> AllenFn
  AllenFinishedBy    : (elemTy : ScalarTy) -> AllenFn
  AllenEquals        : (elemTy : ScalarTy) -> AllenFn

public export
data ArrayFn : Type where
  ArrayConstruct : (elemTy : ScalarTy) -> (arity : Nat) -> ArrayFn
  ArrayConcat    : (elemTy : ScalarTy) -> ArrayFn
  ArrayAppend    : (elemTy : ScalarTy) -> ArrayFn
  ArrayPrepend   : (elemTy : ScalarTy) -> ArrayFn
  ArrayLength    : (elemTy : ScalarTy) -> ArrayFn
  ArrayContains  : (elemTy : ScalarTy) -> ArrayFn
  ArrayOverlap   : (elemTy : ScalarTy) -> ArrayFn
  ArrayElemAt    : (elemTy : ScalarTy) -> ArrayFn
  ArraySlice     : (elemTy : ScalarTy) -> ArrayFn

public export
data JsonFn : Type where
  JsonbBuildObject : (pairCount : Nat) -> JsonFn
  JsonbBuildArray  : (arity : Nat) -> JsonFn
  JsonbHasKey      : JsonFn
  JsonbContains    : JsonFn
  JsonbConcat      : JsonFn
  JsonbArrayLength : JsonFn
  JsonbTypeOf      : JsonFn
  JsonbPathExists  : JsonFn

-- Static regconfig keeps PostgreSQL text-search functions IMMUTABLE.
public export
data SearchFn : Type where
  SearchDocument : (config : String) -> SearchFn
  SearchQuery    : (config : String) -> SearchFn
  SearchMatches  : SearchFn
  SearchRank     : SearchFn
  SearchConcat   : SearchFn

public export
data XmlFn : Type where
  XmlParse       : XmlFn
  XmlElement     : (tag : String) -> XmlFn
  XmlConcat      : XmlFn
  XmlXpathExists : XmlFn
  XmlSerialize   : XmlFn

public export
data CastFn : Type where
  CastScalar : (fromTy : ScalarTy) -> (toTy : ScalarTy) -> CastFn

public export
data ScalarFn : Type where
  FnBool   : BoolFn   -> ScalarFn
  FnCmp    : CmpFn    -> ScalarFn
  FnInt    : IntFn    -> ScalarFn
  FnNum    : NumFn    -> ScalarFn
  FnText   : TextFn   -> ScalarFn
  FnBytes  : BytesFn  -> ScalarFn
  FnTime   : TimeFn   -> ScalarFn
  FnAllen  : AllenFn  -> ScalarFn
  FnArray  : ArrayFn  -> ScalarFn
  FnJson   : JsonFn   -> ScalarFn
  FnSearch : SearchFn -> ScalarFn
  FnXml    : XmlFn    -> ScalarFn
  FnCast   : CastFn   -> ScalarFn

public export
data InverseOp : Type where
  NoInverse  : InverseOp
  HasInverse : (inv : ScalarFn) -> InverseOp

public export
record AlgebraSpec where
  constructor MkAlgebraSpec
  algFlags       : List AlgebraFlag
  algCommutative : Bool
  algAssociative : Bool
  algIdempotent  : Bool
  algInverse     : InverseOp

public export
record ScalarSig (n : Nat) where
  constructor MkScalarSig
  sigParams : Vect n ScalarTy
  sigReturn : ScalarTy

public export
record ScalarMeta (n : Nat) where
  constructor MkScalarMeta
  metaSig           : ScalarSig n
  metaPreconditions : List Precondition
  metaAlgebra       : AlgebraSpec
  metaVolatility    : Volatility
  metaLeakproof     : Leakproof
  metaNfc           : NfcBehavior
  metaAxioms        : List PgAxiomId

public export
fnArity : ScalarFn -> Nat
fnArity (FnBool BoolNot)               = 1
fnArity (FnBool _)                     = 2
fnArity (FnCmp (CmpBetween _))         = 3
fnArity (FnCmp _)                      = 2
fnArity (FnInt (IntNeg _))             = 1
fnArity (FnInt (IntAbs _))             = 1
fnArity (FnInt (IntBitNot _))          = 1
fnArity (FnInt _)                      = 2
fnArity (FnNum NumNeg)                 = 1
fnArity (FnNum NumAbs)                 = 1
fnArity (FnNum NumFloor)               = 1
fnArity (FnNum NumCeil)                = 1
fnArity (FnNum _)                      = 2
fnArity (FnText TextLength)            = 1
fnArity (FnText TextOctetLength)       = 1
fnArity (FnText TextLower)             = 1
fnArity (FnText TextUpper)             = 1
fnArity (FnText TextTrim)              = 1
fnArity (FnText TextLTrim)             = 1
fnArity (FnText TextRTrim)             = 1
fnArity (FnText TextEnUsAl2Key)        = 1
fnArity (FnText TextSubstr)            = 3
fnArity (FnText TextReplace)           = 3
fnArity (FnText _)                     = 2
fnArity (FnBytes BytesConcat)          = 2
fnArity (FnBytes BytesSubstr)          = 3
fnArity (FnBytes _)                    = 1
fnArity (FnTime (TimeTrunc _))         = 1
fnArity (FnTime (TimeExtract _))       = 1
fnArity (FnTime IntervalNeg)           = 1
fnArity (FnTime _)                     = 2
fnArity (FnAllen (RangeLower _))       = 1
fnArity (FnAllen (RangeUpper _))       = 1
fnArity (FnAllen (RangeIsEmpty _))     = 1
fnArity (FnAllen _)                    = 2
fnArity (FnArray (ArrayConstruct _ n)) = n
fnArity (FnArray (ArrayLength _))      = 1
fnArity (FnArray (ArraySlice _))       = 3
fnArity (FnArray _)                    = 2
fnArity (FnJson (JsonbBuildObject n))  = n + n
fnArity (FnJson (JsonbBuildArray n))   = n
fnArity (FnJson JsonbArrayLength)      = 1
fnArity (FnJson JsonbTypeOf)           = 1
fnArity (FnJson _)                     = 2
fnArity (FnSearch (SearchDocument _))  = 1
fnArity (FnSearch (SearchQuery _))     = 1
fnArity (FnSearch _)                   = 2
fnArity (FnXml XmlParse)               = 1
fnArity (FnXml XmlSerialize)           = 1
fnArity (FnXml _)                      = 2
fnArity (FnCast (CastScalar _ _))      = 1

public export
scalarSig : (fn : ScalarFn) -> ScalarSig (fnArity fn)
-- HOLE scalarSig_table: project the exact Vect (fnArity fn) ScalarTy parameter types and ScalarTy return type for every ScalarFn using Grizzle.Types.ScalarTy
scalarSig = ?scalarSig_table

export
paramList : ScalarSig n -> List ScalarTy
paramList s = toList (sigParams s)

export
fnPreconditions : ScalarFn -> List Precondition
-- HOLE fnPreconditions_table: return the complete list of static preconditions (overflow, nonzero divisor, bounds, syntax, cast safety) required for total NULL-free evaluation of each ScalarFn
fnPreconditions = ?fnPreconditions_table

noAlgebra : AlgebraSpec
noAlgebra = MkAlgebraSpec [] False False False NoInverse

export
algebraSpec : ScalarFn -> AlgebraSpec
algebraSpec (FnInt (IntAdd w))     = MkAlgebraSpec [Linear, GroupOp, MonoidOp] True True False (HasInverse (FnInt (IntSub w)))
algebraSpec (FnInt (IntSub _))     = MkAlgebraSpec [Linear] False False False NoInverse
algebraSpec (FnInt (IntNeg w))     = MkAlgebraSpec [Linear] False False False (HasInverse (FnInt (IntNeg w)))
algebraSpec (FnInt (IntMul _))     = MkAlgebraSpec [MonoidOp] True True False NoInverse
algebraSpec (FnInt (IntBitXor w))  = MkAlgebraSpec [GroupOp, MonoidOp] True True False (HasInverse (FnInt (IntBitXor w)))
algebraSpec (FnInt (IntBitAnd _))  = MkAlgebraSpec [MonoidOp] True True True NoInverse
algebraSpec (FnInt (IntBitOr _))   = MkAlgebraSpec [MonoidOp] True True True NoInverse
algebraSpec (FnNum NumAdd)         = MkAlgebraSpec [Linear, GroupOp, MonoidOp] True True False (HasInverse (FnNum NumSub))
algebraSpec (FnNum NumSub)         = MkAlgebraSpec [Linear] False False False NoInverse
algebraSpec (FnNum NumNeg)         = MkAlgebraSpec [Linear] False False False (HasInverse (FnNum NumNeg))
algebraSpec (FnNum NumMul)         = MkAlgebraSpec [MonoidOp] True True False NoInverse
algebraSpec (FnBool BoolAnd)       = MkAlgebraSpec [MonoidOp, Extremum] True True True NoInverse
algebraSpec (FnBool BoolOr)        = MkAlgebraSpec [MonoidOp, Extremum] True True True NoInverse
algebraSpec (FnBool BoolXor)       = MkAlgebraSpec [GroupOp, MonoidOp] True True False (HasInverse (FnBool BoolXor))
algebraSpec (FnCmp (CmpLeast _))   = MkAlgebraSpec [MonoidOp, Extremum] True True True NoInverse
algebraSpec (FnCmp (CmpGreatest _)) = MkAlgebraSpec [MonoidOp, Extremum] True True True NoInverse
algebraSpec (FnText TextConcat)    = MkAlgebraSpec [MonoidOp, Extremum] False True False NoInverse
algebraSpec (FnBytes BytesConcat)  = MkAlgebraSpec [MonoidOp] False True False NoInverse
algebraSpec (FnArray (ArrayConcat _)) = MkAlgebraSpec [MonoidOp] False True False NoInverse
algebraSpec (FnTime IntervalAdd)   = MkAlgebraSpec [Linear, GroupOp, MonoidOp] True True False (HasInverse (FnTime IntervalSub))
algebraSpec (FnTime IntervalSub)   = MkAlgebraSpec [Linear] False False False NoInverse
algebraSpec (FnTime IntervalNeg)   = MkAlgebraSpec [Linear] False False False (HasInverse (FnTime IntervalNeg))
algebraSpec (FnAllen (RangeUnion _)) = MkAlgebraSpec [MonoidOp] True True True NoInverse
algebraSpec (FnAllen (RangeIntersect _)) = MkAlgebraSpec [MonoidOp] True True True NoInverse
algebraSpec (FnJson JsonbConcat)   = MkAlgebraSpec [MonoidOp] False True False NoInverse
algebraSpec (FnSearch SearchConcat) = MkAlgebraSpec [MonoidOp] False True False NoInverse
algebraSpec _                      = noAlgebra

hasFlag : AlgebraFlag -> List AlgebraFlag -> Bool
hasFlag _ []        = False
hasFlag f (x :: xs) = if eqAlgebraFlag f x then True else hasFlag f xs

export
algebraFlags : ScalarFn -> List AlgebraFlag
algebraFlags fn = algFlags (algebraSpec fn)

export
hasAlgebraFlag : AlgebraFlag -> ScalarFn -> Bool
hasAlgebraFlag f fn = hasFlag f (algebraFlags fn)

export
isLinear : ScalarFn -> Bool
isLinear = hasAlgebraFlag Linear

export
isGroupOp : ScalarFn -> Bool
isGroupOp = hasAlgebraFlag GroupOp

export
isMonoidOp : ScalarFn -> Bool
isMonoidOp = hasAlgebraFlag MonoidOp

export
isExtremum : ScalarFn -> Bool
isExtremum = hasAlgebraFlag Extremum

export
fnVolatility : ScalarFn -> Volatility
fnVolatility (FnTime TimeWallToUtc) = Stable
fnVolatility (FnTime TimeUtcToWall) = Stable
fnVolatility _                      = Immutable

export
fnLeakproof : ScalarFn -> Leakproof
-- HOLE fnLeakproof_pg19Catalog: return IsLeakproof iff PostgreSQL 19 pg_proc.proleakproof is true for the underlying operator
fnLeakproof = ?fnLeakproof_pg19Catalog

-- HOLE castNfcBehavior_byTypes: classify CastScalar fromTy toTy as NfcNonText, NfcAlwaysAscii, NfcPreserving, or NfcNeedsCheck based on Grizzle.Types.ScalarTy
castNfcBehavior : ScalarTy -> ScalarTy -> NfcBehavior
castNfcBehavior = ?castNfcBehavior_byTypes

export
fnNfcBehavior : ScalarFn -> NfcBehavior
fnNfcBehavior (FnText TextConcat)        = NfcNeedsCheck
fnNfcBehavior (FnText TextLower)         = NfcNeedsCheck
fnNfcBehavior (FnText TextUpper)         = NfcNeedsCheck
fnNfcBehavior (FnText TextReplace)       = NfcNeedsCheck
fnNfcBehavior (FnText TextTrim)          = NfcPreserving
fnNfcBehavior (FnText TextLTrim)         = NfcPreserving
fnNfcBehavior (FnText TextRTrim)         = NfcPreserving
fnNfcBehavior (FnText TextSubstr)        = NfcPreserving
fnNfcBehavior (FnText _)                 = NfcNonText
fnNfcBehavior (FnBytes BytesHexEncode)   = NfcAlwaysAscii
fnNfcBehavior (FnBytes BytesBase32Encode) = NfcAlwaysAscii
fnNfcBehavior (FnBytes BytesBase64Encode) = NfcAlwaysAscii
fnNfcBehavior (FnBytes _)                = NfcNonText
fnNfcBehavior (FnCmp (CmpLeast _))       = NfcPreserving
fnNfcBehavior (FnCmp (CmpGreatest _))    = NfcPreserving
fnNfcBehavior (FnArray (ArrayElemAt _))  = NfcPreserving
fnNfcBehavior (FnXml XmlSerialize)       = NfcNeedsCheck
fnNfcBehavior (FnCast (CastScalar f t))  = castNfcBehavior f t
fnNfcBehavior _                          = NfcNonText

export
fnAxioms : ScalarFn -> List PgAxiomId
-- HOLE fnAxioms_required: list the PostgreSQL 19 PgAxiomId assumptions relied on by each ScalarFn (collation, overflow, range, search, xml)
fnAxioms = ?fnAxioms_required

export
fnName : ScalarFn -> String
-- HOLE fnName_canonical: canonical stable qualified name ("Namespace.op") for each ScalarFn, injective across all constructors
fnName = ?fnName_canonical

export
scalarFnEq : ScalarFn -> ScalarFn -> Bool
-- HOLE scalarFnEq_dec: total structural equality on ScalarFn comparing constructors, width/field/config payloads, and ScalarTy including typmod
scalarFnEq = ?scalarFnEq_dec

export
lookupScalarMeta : (fn : ScalarFn) -> ScalarMeta (fnArity fn)
lookupScalarMeta fn = MkScalarMeta
  (scalarSig fn)
  (fnPreconditions fn)
  (algebraSpec fn)
  (fnVolatility fn)
  (fnLeakproof fn)
  (fnNfcBehavior fn)
  (fnAxioms fn)
