||| The semantic layer's core types: scalar types, attributes and headings, the write modes of relations, the
||| operations a policy names, a program's capability, where a declaration was written and how it is named.
|||
||| Every name is architecture section 1.4's (docs/names.md): a scalar type is one of the schema description's
||| `Type` kinds, with refinement, sum and enumerated types named so. The types here are data; the facts proved
||| about them live in the modules that decide them.
module Grizzle.Types

import Data.List
import Decidable.Equality
import Grizzle.Base.Prelude

%default total

------------------------------------------------------------------------------
-- Names
------------------------------------------------------------------------------

||| A schema layer's name, as the schema description spells it.
public export
record SchemaName where
  constructor MkSchemaName
  schemaText : String

||| A declaration's name qualified by the schema layer that declares it.
public export
record QualName where
  constructor MkQualName
  schema : SchemaName
  name : String

export
eqSchemaName : SchemaName -> SchemaName -> Bool
eqSchemaName (MkSchemaName a) (MkSchemaName b) = a == b

export
compareSchemaName : SchemaName -> SchemaName -> Ordering
compareSchemaName (MkSchemaName a) (MkSchemaName b) = compare a b

export
eqQualName : QualName -> QualName -> Bool
eqQualName (MkQualName s1 n1) (MkQualName s2 n2) = if n1 == n2 then eqSchemaName s1 s2 else False

export
compareQualName : QualName -> QualName -> Ordering
compareQualName (MkQualName s1 n1) (MkQualName s2 n2) = case compareSchemaName s1 s2 of
  EQ => compare n1 n2
  o => o

export
Eq SchemaName where
  (==) = eqSchemaName

export
Ord SchemaName where
  compare = compareSchemaName

export
Eq QualName where
  (==) = eqQualName

export
Ord QualName where
  compare = compareQualName

||| Propositional equality of two qualified names, decided; the differing arm carries nothing the checker uses.
public export
data SameQualName : QualName -> QualName -> Type where
  QualNamesEqual : (0 prf : a = b) -> SameQualName a b
  QualNamesDiffer : SameQualName a b

||| String equality reflected into a propositional one, from the primitive comparison.
data SameString : String -> String -> Type where
  StringsEqual : (0 prf : a = b) -> SameString a b
  StringsDiffer : SameString a b

sameString : (a, b : String) -> SameString a b
sameString a b = case decEq a b of
  Yes prf => StringsEqual prf
  No _ => StringsDiffer

export
sameQualName : (a, b : QualName) -> SameQualName a b
sameQualName (MkQualName (MkSchemaName s1) n1) (MkQualName (MkSchemaName s2) n2) =
  case sameString s1 s2 of
    StringsDiffer => QualNamesDiffer
    StringsEqual ps => case sameString n1 n2 of
      StringsDiffer => QualNamesDiffer
      StringsEqual pn => QualNamesEqual (rewrite ps in rewrite pn in Refl)

||| The principal a verified token names (its `sub` claim): the subject of a policy's claims.
public export
record PrincipalId where
  constructor MkPrincipalId
  principalText : String

export
Eq PrincipalId where
  MkPrincipalId a == MkPrincipalId b = a == b

export
Ord PrincipalId where
  compare (MkPrincipalId a) (MkPrincipalId b) = compare a b

------------------------------------------------------------------------------
-- Scalar types
------------------------------------------------------------------------------

||| A `numeric`'s typmod: none (every numeric value), or a precision and scale.
public export
data NumericPrecision : Type where
  NumericAny : NumericPrecision
  ||| Integers of any size: no typmod, scale 0 (a fraction is refused, never rounded).
  NumericIntegral : NumericPrecision
  NumericFixed : (precision : Bits32) -> (scale : Int32) -> NumericPrecision

||| The text search configurations a search document is built with.
public export
data SearchConfig : Type where
  SearchSimple : SearchConfig
  SearchEnglish : SearchConfig

||| The endpoint types PostgreSQL 19 has a built-in range over (int4range, int8range, numrange, daterange, tstzrange):
||| a range over anything else is not a type.
public export
data RangeBase = EndInt4 | EndInt8 | EndNumeric | EndDate | EndTimestamp

public export
Eq RangeBase where
  EndInt4 == EndInt4 = True
  EndInt8 == EndInt8 = True
  EndNumeric == EndNumeric = True
  EndDate == EndDate = True
  EndTimestamp == EndTimestamp = True
  _ == _ = False

||| A range's endpoint type: a base PostgreSQL ranges over, or a refinement of one (by name, with the base it refines).
public export
data RangeEndpoint : Type where
  EndpointOf : RangeBase -> RangeEndpoint
  RefinedEndpoint : QualName -> RangeBase -> RangeEndpoint

||| The base a range's endpoints are values of.
public export
rangeBase : RangeEndpoint -> RangeBase
rangeBase (EndpointOf b) = b
rangeBase (RefinedEndpoint _ b) = b

||| The word of a range base in a type's key.
public export
rangeBaseWord : RangeBase -> String
rangeBaseWord EndInt4 = "int4"
rangeBaseWord EndInt8 = "int8"
rangeBaseWord EndNumeric = "numeric"
rangeBaseWord EndDate = "date"
rangeBaseWord EndTimestamp = "timestamp"

||| Whether an enumerated type's handles are a sequence (declared comparison order) or a set.
public export
data OrderState : Type where
  Ordered : OrderState
  Unordered : OrderState

||| The type of an attribute, a parameter or a literal: one of the schema description's `Type` kinds. A text's
||| patterns and byte bound, and the handles a column of an enumerated type admits, are refinements the
||| attribute's declaration carries; they are not part of the type, so two texts of different bounds compare.
public export
data ScalarTy : Type where
  TyBool : ScalarTy
  TyInt2 : ScalarTy
  TyInt4 : ScalarTy
  TyInt8 : ScalarTy
  ||| An `int8` of at least 0.
  TyNatural : ScalarTy
  TyFloat4 : ScalarTy
  TyFloat8 : ScalarTy
  TyMoney : ScalarTy
  TyDate : ScalarTy
  ||| A transaction-time timestamp: a `timestamptz` the database stamps, in microseconds.
  TyTimestamp : ScalarTy
  TyUuid : ScalarTy
  TyBytea : ScalarTy
  ||| A SHA-256 digest: exactly 32 bytes.
  TySha256 : ScalarTy
  TyInet : ScalarTy
  TyCidr : ScalarTy
  TyNumeric : NumericPrecision -> ScalarTy
  TyText : ScalarTy
  ||| A range over its endpoint type.
  TyRange : RangeEndpoint -> ScalarTy
  TyVector : (dimensions : Bits32) -> ScalarTy
  TySearch : SearchConfig -> ScalarTy
  ||| A refinement type `{ x : base | p }`, by name; its base and predicate are its declaration's.
  TyRefinement : QualName -> ScalarTy
  ||| A sum type, by name.
  TySum : QualName -> ScalarTy
  ||| One handle of an enumerated type, by name.
  TyEnum : QualName -> OrderState -> ScalarTy
  ||| A set of an enumerated type's handles.
  TySet : QualName -> ScalarTy

||| The type of a range base's values.
public export
baseTy : RangeBase -> ScalarTy
baseTy EndInt4 = TyInt4
baseTy EndInt8 = TyInt8
baseTy EndNumeric = TyNumeric NumericAny
baseTy EndDate = TyDate
baseTy EndTimestamp = TyTimestamp

||| The type of a range's endpoints.
public export
endpointTy : RangeEndpoint -> ScalarTy
endpointTy (EndpointOf b) = baseTy b
endpointTy (RefinedEndpoint q _) = TyRefinement q

||| The range base a scalar type is: one of the five PostgreSQL ranges over, or none.
public export
endpointOf : ScalarTy -> Lookup RangeBase
endpointOf TyInt4 = Found EndInt4
endpointOf TyInt8 = Found EndInt8
endpointOf (TyNumeric NumericAny) = Found EndNumeric
endpointOf TyDate = Found EndDate
endpointOf TyTimestamp = Found EndTimestamp
endpointOf _ = Missing

export
eqNumericPrecision : NumericPrecision -> NumericPrecision -> Bool
eqNumericPrecision NumericAny NumericAny = True
eqNumericPrecision NumericIntegral NumericIntegral = True
eqNumericPrecision (NumericFixed p1 s1) (NumericFixed p2 s2) = andB (p1 == p2) (s1 == s2)
eqNumericPrecision _ _ = False

export
eqSearchConfig : SearchConfig -> SearchConfig -> Bool
eqSearchConfig SearchSimple SearchSimple = True
eqSearchConfig SearchEnglish SearchEnglish = True
eqSearchConfig _ _ = False

export
eqOrderState : OrderState -> OrderState -> Bool
eqOrderState Ordered Ordered = True
eqOrderState Unordered Unordered = True
eqOrderState _ _ = False

export
eqScalarTy : ScalarTy -> ScalarTy -> Bool
eqScalarTy TyBool TyBool = True
eqScalarTy TyInt2 TyInt2 = True
eqScalarTy TyInt4 TyInt4 = True
eqScalarTy TyInt8 TyInt8 = True
eqScalarTy TyNatural TyNatural = True
eqScalarTy TyFloat4 TyFloat4 = True
eqScalarTy TyFloat8 TyFloat8 = True
eqScalarTy TyMoney TyMoney = True
eqScalarTy TyDate TyDate = True
eqScalarTy TyTimestamp TyTimestamp = True
eqScalarTy TyUuid TyUuid = True
eqScalarTy TyBytea TyBytea = True
eqScalarTy TySha256 TySha256 = True
eqScalarTy TyInet TyInet = True
eqScalarTy TyCidr TyCidr = True
eqScalarTy (TyNumeric a) (TyNumeric b) = eqNumericPrecision a b
eqScalarTy TyText TyText = True
eqScalarTy (TyRange (EndpointOf a)) (TyRange (EndpointOf b)) = a == b
eqScalarTy (TyRange (RefinedEndpoint q a)) (TyRange (RefinedEndpoint r b)) = if a == b then eqQualName q r else False
eqScalarTy (TyVector a) (TyVector b) = a == b
eqScalarTy (TySearch a) (TySearch b) = eqSearchConfig a b
eqScalarTy (TyRefinement a) (TyRefinement b) = eqQualName a b
eqScalarTy (TySum a) (TySum b) = eqQualName a b
eqScalarTy (TyEnum a oa) (TyEnum b ob) = if eqOrderState oa ob then eqQualName a b else False
eqScalarTy (TySet a) (TySet b) = eqQualName a b
eqScalarTy _ _ = False

export
Eq NumericPrecision where
  (==) = eqNumericPrecision

export
Eq SearchConfig where
  (==) = eqSearchConfig

export
Eq OrderState where
  (==) = eqOrderState

export
Eq ScalarTy where
  (==) = eqScalarTy

||| A name spelt so that no two names share a spelling, whatever bytes they hold: its length in code points, a colon,
||| then the name.
public export
lengthPrefixed : String -> String
lengthPrefixed n = show (length n) ++ ":" ++ n

||| The one canonical text of a qualified name: injective, whatever bytes its parts hold.
public export
qualNameKey : QualName -> String
qualNameKey (MkQualName (MkSchemaName s) n) = lengthPrefixed s ++ lengthPrefixed n

||| The one canonical spelling of a scalar type: injective (two types share a spelling only if they are equal),
||| typmods included, a named type by its qualified name.
public export
scalarTyKey : ScalarTy -> String
scalarTyKey TyBool = "bool"
scalarTyKey TyInt2 = "int2"
scalarTyKey TyInt4 = "int4"
scalarTyKey TyInt8 = "int8"
scalarTyKey TyNatural = "natural"
scalarTyKey TyFloat4 = "float4"
scalarTyKey TyFloat8 = "float8"
scalarTyKey TyMoney = "money"
scalarTyKey TyDate = "date"
scalarTyKey TyTimestamp = "timestamp"
scalarTyKey TyUuid = "uuid"
scalarTyKey TyBytea = "bytea"
scalarTyKey TySha256 = "sha256"
scalarTyKey TyInet = "inet"
scalarTyKey TyCidr = "cidr"
scalarTyKey (TyNumeric NumericAny) = "numeric"
scalarTyKey (TyNumeric NumericIntegral) = "numeric(integral)"
scalarTyKey (TyNumeric (NumericFixed p s)) = "numeric(" ++ show p ++ "," ++ show s ++ ")"
scalarTyKey TyText = "text"
scalarTyKey (TyRange (EndpointOf b)) = "range(" ++ rangeBaseWord b ++ ")"
scalarTyKey (TyRange (RefinedEndpoint q b)) = "range(refinement(" ++ qualNameKey q ++ ")," ++ rangeBaseWord b ++ ")"
scalarTyKey (TyVector n) = "vector(" ++ show n ++ ")"
scalarTyKey (TySearch SearchSimple) = "search(simple)"
scalarTyKey (TySearch SearchEnglish) = "search(english)"
scalarTyKey (TyRefinement q) = "refinement(" ++ qualNameKey q ++ ")"
scalarTyKey (TySum q) = "sum(" ++ qualNameKey q ++ ")"
scalarTyKey (TyEnum q Ordered) = "enum(ordered," ++ qualNameKey q ++ ")"
scalarTyKey (TyEnum q Unordered) = "enum(unordered," ++ qualNameKey q ++ ")"
scalarTyKey (TySet q) = "set(" ++ qualNameKey q ++ ")"

||| A scalar type read from the front of a spelling, with the text after it; or no type spelt there.
data TyRead : Type where
  ReadTy : ScalarTy -> List Char -> TyRead
  NoTy : TyRead

||| The text after a word the text starts with.
afterWord : String -> List Char -> Lookup (List Char)
afterWord w cs = go (unpack w) cs
  where
    go : List Char -> List Char -> Lookup (List Char)
    go [] rest = Found rest
    go (x :: xs) (y :: ys) = if x == y then go xs ys else Missing
    go (_ :: _) [] = Missing

||| A decimal integer read from the front of a text, and the text after it; or no digit there.
data Decimal : Type where
  DecimalOf : Integer -> List Char -> Decimal
  NoDecimal : Decimal

||| The digits at the front of a text, at most eleven (no key spells a longer number: a Bits32 has ten digits, so a
||| longer run is no key and is not read past), as their value. Whether they are the canonical spelling of the value
||| (no leading zero, no "-0") is decided once, by spelling the whole type back.
digitsAt : List Char -> Decimal
digitsAt [] = NoDecimal
digitsAt (c :: rest) = if isDigit c then go 10 (digit c) rest else NoDecimal
  where
    digit : Char -> Integer
    digit d = cast (ord d - 48)
    go : Nat -> Integer -> List Char -> Decimal
    go _ v [] = DecimalOf v []
    go k v (d :: more) =
      if isDigit d
        then (case k of
          Z => NoDecimal
          S k' => go k' (v * 10 + digit d) more)
        else DecimalOf v (d :: more)

||| A decimal integer at the front of a text, a minus sign allowed.
numberAt : List Char -> Decimal
numberAt ('-' :: cs) = case digitsAt cs of
  DecimalOf v rest => DecimalOf (negate v) rest
  NoDecimal => NoDecimal
numberAt cs = digitsAt cs

||| A length-prefixed part (`lengthPrefixed`) at the front of a text.
readPart : List Char -> Lookup (String, List Char)
readPart cs = case digitsAt cs of
  DecimalOf v (':' :: rest) =>
    let n = integerToNat v
        part = take n rest
     in if length part == n then Found (pack part, drop n rest) else Missing
  _ => Missing

||| A qualified name's key (`qualNameKey`) at the front of a text, then a closing parenthesis.
readQualClose : List Char -> Lookup (QualName, List Char)
readQualClose cs = case readPart cs of
  Missing => Missing
  Found (s, r1) => case readPart r1 of
    Missing => Missing
    Found (n, ')' :: r2) => Found (MkQualName (MkSchemaName s) n, r2)
    Found _ => Missing

named : (QualName -> ScalarTy) -> List Char -> TyRead
named f ('(' :: r) = case readQualClose r of
  Found (q, rest) => ReadTy (f q) rest
  Missing => NoTy
named _ _ = NoTy

||| One scalar type spelt at the front of a text. The fuel is the text's length: each nested type reads a shorter
||| text.
readTy : Nat -> List Char -> TyRead
readTy Z _ = NoTy
readTy (S f) cs =
  let (word, rest) = span (\c => if isLower c then True else isDigit c) cs
   in case pack word of
        "bool" => ReadTy TyBool rest
        "int2" => ReadTy TyInt2 rest
        "int4" => ReadTy TyInt4 rest
        "int8" => ReadTy TyInt8 rest
        "natural" => ReadTy TyNatural rest
        "float4" => ReadTy TyFloat4 rest
        "float8" => ReadTy TyFloat8 rest
        "money" => ReadTy TyMoney rest
        "date" => ReadTy TyDate rest
        "timestamp" => ReadTy TyTimestamp rest
        "uuid" => ReadTy TyUuid rest
        "bytea" => ReadTy TyBytea rest
        "sha256" => ReadTy TySha256 rest
        "inet" => ReadTy TyInet rest
        "cidr" => ReadTy TyCidr rest
        "text" => ReadTy TyText rest
        "numeric" => case rest of
          '(' :: 'i' :: 'n' :: 't' :: 'e' :: 'g' :: 'r' :: 'a' :: 'l' :: ')' :: r1 => ReadTy (TyNumeric NumericIntegral) r1
          '(' :: r1 => case numberAt r1 of
            DecimalOf p (',' :: r2) => case numberAt r2 of
              DecimalOf sc (')' :: r3) => ReadTy (TyNumeric (NumericFixed (cast p) (cast sc))) r3
              _ => NoTy
            _ => NoTy
          _ => ReadTy (TyNumeric NumericAny) rest
        "range" => case rest of
          '(' :: r1 => case readTy f r1 of
            ReadTy t (')' :: r2) => case endpointOf t of
              Found b => ReadTy (TyRange (EndpointOf b)) r2
              Missing => NoTy
            ReadTy (TyRefinement q) (',' :: r2) => case readTy f r2 of
              ReadTy t (')' :: r3) => case endpointOf t of
                Found b => ReadTy (TyRange (RefinedEndpoint q b)) r3
                Missing => NoTy
              _ => NoTy
            _ => NoTy
          _ => NoTy
        "vector" => case rest of
          '(' :: r1 => case digitsAt r1 of
            DecimalOf n (')' :: r2) => ReadTy (TyVector (cast n)) r2
            _ => NoTy
          _ => NoTy
        "search" => case afterWord "(simple)" rest of
          Found r => ReadTy (TySearch SearchSimple) r
          Missing => case afterWord "(english)" rest of
            Found r => ReadTy (TySearch SearchEnglish) r
            Missing => NoTy
        "refinement" => named TyRefinement rest
        "sum" => named TySum rest
        "set" => named TySet rest
        "enum" => case afterWord "(ordered," rest of
          Found r => named (\q => TyEnum q Ordered) ('(' :: r)
          Missing => case afterWord "(unordered," rest of
            Found r => named (\q => TyEnum q Unordered) ('(' :: r)
            Missing => NoTy
        _ => NoTy

||| The scalar type a spelling is the key of: the inverse of `scalarTyKey`. A text is the key of a type exactly when
||| it reads as that type and the type spells back to it, so a number out of range, a leading zero or a `+` is no key.
export
scalarTyFromKey : String -> Lookup ScalarTy
scalarTyFromKey k = case readTy (S (length k)) (unpack k) of
  ReadTy t [] => if scalarTyKey t == k then Found t else Missing
  _ => Missing

||| Propositional equality of two scalar types, decided structurally.
public export
data SameScalarTy : ScalarTy -> ScalarTy -> Type where
  ScalarTysEqual : (0 prf : a = b) -> SameScalarTy a b
  ScalarTysDiffer : SameScalarTy a b

data SameNumeric : NumericPrecision -> NumericPrecision -> Type where
  NumericEqual : (0 prf : a = b) -> SameNumeric a b
  NumericDiffer : SameNumeric a b

sameNumeric : (a, b : NumericPrecision) -> SameNumeric a b
sameNumeric NumericAny NumericAny = NumericEqual Refl
sameNumeric NumericIntegral NumericIntegral = NumericEqual Refl
sameNumeric (NumericFixed p1 s1) (NumericFixed p2 s2) = case decEq p1 p2 of
  No _ => NumericDiffer
  Yes pp => case decEq s1 s2 of
    No _ => NumericDiffer
    Yes ps => NumericEqual (rewrite pp in rewrite ps in Refl)
sameNumeric _ _ = NumericDiffer

lift1 : {0 f : a -> ScalarTy} -> {0 x, y : a} -> (0 prf : x = y) -> SameScalarTy (f x) (f y)
lift1 Refl = ScalarTysEqual Refl

data SameEndpoint : RangeEndpoint -> RangeEndpoint -> Type where
  EndpointsEqual : (0 prf : a = b) -> SameEndpoint a b
  EndpointsDiffer : SameEndpoint a b

sameBase : (a, b : RangeBase) -> SameEndpoint (EndpointOf a) (EndpointOf b)
sameBase EndInt4 EndInt4 = EndpointsEqual Refl
sameBase EndInt8 EndInt8 = EndpointsEqual Refl
sameBase EndNumeric EndNumeric = EndpointsEqual Refl
sameBase EndDate EndDate = EndpointsEqual Refl
sameBase EndTimestamp EndTimestamp = EndpointsEqual Refl
sameBase _ _ = EndpointsDiffer

sameEndpoint : (a, b : RangeEndpoint) -> SameEndpoint a b
sameEndpoint (EndpointOf a) (EndpointOf b) = sameBase a b
sameEndpoint (RefinedEndpoint q a) (RefinedEndpoint r b) = case sameQualName q r of
  QualNamesDiffer => EndpointsDiffer
  QualNamesEqual pq => case sameBase a b of
    EndpointsEqual pb => EndpointsEqual (rewrite pq in rewrite baseOf pb in Refl)
    EndpointsDiffer => EndpointsDiffer
  where
    0 baseOf : EndpointOf x = EndpointOf y -> x = y
    baseOf Refl = Refl
sameEndpoint _ _ = EndpointsDiffer

export
sameScalarTy : (a, b : ScalarTy) -> SameScalarTy a b
sameScalarTy TyBool TyBool = ScalarTysEqual Refl
sameScalarTy TyInt2 TyInt2 = ScalarTysEqual Refl
sameScalarTy TyInt4 TyInt4 = ScalarTysEqual Refl
sameScalarTy TyInt8 TyInt8 = ScalarTysEqual Refl
sameScalarTy TyNatural TyNatural = ScalarTysEqual Refl
sameScalarTy TyFloat4 TyFloat4 = ScalarTysEqual Refl
sameScalarTy TyFloat8 TyFloat8 = ScalarTysEqual Refl
sameScalarTy TyMoney TyMoney = ScalarTysEqual Refl
sameScalarTy TyDate TyDate = ScalarTysEqual Refl
sameScalarTy TyTimestamp TyTimestamp = ScalarTysEqual Refl
sameScalarTy TyUuid TyUuid = ScalarTysEqual Refl
sameScalarTy TyBytea TyBytea = ScalarTysEqual Refl
sameScalarTy TySha256 TySha256 = ScalarTysEqual Refl
sameScalarTy TyInet TyInet = ScalarTysEqual Refl
sameScalarTy TyCidr TyCidr = ScalarTysEqual Refl
sameScalarTy (TyNumeric a) (TyNumeric b) = case sameNumeric a b of
  NumericEqual prf => lift1 {f = TyNumeric} prf
  NumericDiffer => ScalarTysDiffer
sameScalarTy TyText TyText = ScalarTysEqual Refl
sameScalarTy (TyRange a) (TyRange b) = case sameEndpoint a b of
  EndpointsEqual prf => lift1 {f = TyRange} prf
  EndpointsDiffer => ScalarTysDiffer
sameScalarTy (TyVector a) (TyVector b) = case decEq a b of
  Yes prf => lift1 {f = TyVector} prf
  No _ => ScalarTysDiffer
sameScalarTy (TySearch SearchSimple) (TySearch SearchSimple) = ScalarTysEqual Refl
sameScalarTy (TySearch SearchEnglish) (TySearch SearchEnglish) = ScalarTysEqual Refl
sameScalarTy (TyRefinement a) (TyRefinement b) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = TyRefinement} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TySum a) (TySum b) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = TySum} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TyEnum a Ordered) (TyEnum b Ordered) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = \q => TyEnum q Ordered} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TyEnum a Unordered) (TyEnum b Unordered) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = \q => TyEnum q Unordered} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy (TySet a) (TySet b) = case sameQualName a b of
  QualNamesEqual prf => lift1 {f = TySet} prf
  QualNamesDiffer => ScalarTysDiffer
sameScalarTy _ _ = ScalarTysDiffer

------------------------------------------------------------------------------
-- Attributes and headings
------------------------------------------------------------------------------

||| How an attribute of a base relation gets its value.
public export
data FieldMode : Type where
  ||| The caller gives it.
  Caller : FieldMode
  ||| The transaction-time timestamp of the writing transaction.
  TransactionTimestamp : FieldMode
  ||| A computed attribute: an expression over the row's other attributes.
  Computed : FieldMode
  ||| Kept by the update program's delta rules.
  Maintained : FieldMode
  ||| An aggregate the update program keeps, from a start value.
  MaintainedAggregate : FieldMode
  ||| A position in a sequence: the caller gives it (positions are dense).
  Position : FieldMode

export
eqFieldMode : FieldMode -> FieldMode -> Bool
eqFieldMode Caller Caller = True
eqFieldMode TransactionTimestamp TransactionTimestamp = True
eqFieldMode Computed Computed = True
eqFieldMode Maintained Maintained = True
eqFieldMode MaintainedAggregate MaintainedAggregate = True
eqFieldMode Position Position = True
eqFieldMode _ _ = False

export
Eq FieldMode where
  (==) = eqFieldMode

||| Whether the caller writes the attribute.
public export
callerWrites : FieldMode -> Bool
callerWrites Caller = True
callerWrites TransactionTimestamp = False
callerWrites Computed = False
callerWrites Maintained = False
callerWrites MaintainedAggregate = False
callerWrites Position = True

||| An attribute: its name, its type and how it gets its value.
public export
record FieldSpec where
  constructor MkFieldSpec
  fieldName : String
  fieldTy : ScalarTy
  fieldMode : FieldMode

export
eqFieldSpec : FieldSpec -> FieldSpec -> Bool
eqFieldSpec (MkFieldSpec n1 t1 m1) (MkFieldSpec n2 t2 m2) =
  if eqFieldMode m1 m2 then (if n1 == n2 then eqScalarTy t1 t2 else False) else False

export
Eq FieldSpec where
  (==) = eqFieldSpec

||| An attribute of a heading: its name and its type.
public export
record Attribute where
  constructor MkAttribute
  attributeName : String
  attributeTy : ScalarTy

||| A declared attribute as a heading holds it: its name and type.
public export
attributeOf : FieldSpec -> Attribute
attributeOf (MkFieldSpec n t _) = MkAttribute n t

||| Whether attributes' names strictly ascend (in code point order, which is the order of their UTF-8 bytes): sorted
||| and distinct.
public export
ascendingAttributes : List Attribute -> Bool
ascendingAttributes (a :: rest@(b :: _)) = if attributeName a < attributeName b then ascendingAttributes rest else False
ascendingAttributes _ = True

||| A relation's heading: its qualified name and its attributes, their names strictly ascending. A base relation's
||| declared attributes (`FieldSpec`) say how each gets its value; a heading, of any relation, says only what it holds.
public export
record Heading where
  constructor MkHeading
  relation : QualName
  attributes : List Attribute
  0 ascending : ascendingAttributes attributes = True

eqAttributes : List Attribute -> List Attribute -> Bool
eqAttributes [] [] = True
eqAttributes (MkAttribute n1 t1 :: xs) (MkAttribute n2 t2 :: ys) =
  if n1 == n2 then (if eqScalarTy t1 t2 then eqAttributes xs ys else False) else False
eqAttributes _ _ = False

export
eqHeading : Heading -> Heading -> Bool
eqHeading (MkHeading q1 a1 _) (MkHeading q2 a2 _) = if eqQualName q1 q2 then eqAttributes a1 a2 else False

export
Eq Heading where
  (==) = eqHeading

||| A heading built from attributes in any order, or the name given twice.
public export
data HeadingCheck : Type where
  HeadingOk : Heading -> HeadingCheck
  AttributeTwice : String -> HeadingCheck

||| Sort attributes by name (a stable merge sort).
sortAttributes : List Attribute -> List Attribute
sortAttributes xs = mergeAll (length xs) (map (\x => [x]) xs)
  where
    merge : Nat -> List Attribute -> List Attribute -> List Attribute
    merge Z as bs = as ++ bs
    merge (S f) [] bs = bs
    merge (S f) as [] = as
    merge (S f) (a :: as) (b :: bs) =
      if attributeName b < attributeName a then b :: merge f (a :: as) bs else a :: merge f as (b :: bs)
    pairs : List (List Attribute) -> List (List Attribute)
    pairs (a :: b :: rest) = merge (length a + length b) a b :: pairs rest
    pairs rest = rest
    -- fuel: the number of runs halves each round
    mergeAll : Nat -> List (List Attribute) -> List Attribute
    mergeAll _ [] = []
    mergeAll _ [run] = run
    mergeAll Z runs = concat runs
    mergeAll (S f) runs = mergeAll f (pairs runs)

||| Attributes checked to ascend, or the first name at which they do not (in a sorted list: a name given twice).
data AscendingCheck : List Attribute -> Type where
  Ascends : (0 prf : ascendingAttributes xs = True) -> AscendingCheck xs
  NameTwice : String -> AscendingCheck xs

checkFrom : (a : Attribute) -> (rest : List Attribute) -> AscendingCheck (a :: rest)
checkFrom a [] = Ascends Refl
checkFrom a (b :: rest) = case checkBool (attributeName a < attributeName b) of
  IsTrue lt => case checkFrom b rest of
    Ascends prf => Ascends (rewrite lt in prf)
    NameTwice n => NameTwice n
  IsFalse _ => NameTwice (attributeName a)

checkAscending : (xs : List Attribute) -> AscendingCheck xs
checkAscending [] = Ascends Refl
checkAscending (a :: rest) = checkFrom a rest

||| A heading from attributes in any order: sorted by name, refused when a name is given twice. O(n log n).
export
mkHeading : QualName -> List Attribute -> HeadingCheck
mkHeading q attrs =
  let sorted = sortAttributes attrs
   in case checkAscending sorted of
        Ascends prf => HeadingOk (MkHeading q sorted prf)
        NameTwice n => AttributeTwice n

||| The attribute of a name in a heading.
public export
headingAttribute : Heading -> String -> Lookup Attribute
headingAttribute h n = go (attributes h)
  where
    go : List Attribute -> Lookup Attribute
    go [] = Missing
    go (a :: as) = if attributeName a == n then Found a else go as

||| The declared attribute of a name.
public export
lookupAttribute : String -> List FieldSpec -> Lookup FieldSpec
lookupAttribute _ [] = Missing
lookupAttribute n (f :: fs) = if fieldName f == n then Found f else lookupAttribute n fs

||| Whether a list of names holds no name twice: sorted (a stable merge sort), then each name compared with the next,
||| O(n log n).
public export
distinctNames : List String -> Bool
distinctNames names = adjacentDiffer (sortNames (length names) (map (\n => [n]) names))
  where
    merge : Nat -> List String -> List String -> List String
    merge Z as bs = as ++ bs
    merge (S f) [] bs = bs
    merge (S f) as [] = as
    merge (S f) (a :: as) (b :: bs) = if b < a then b :: merge f (a :: as) bs else a :: merge f as (b :: bs)
    pairs : List (List String) -> List (List String)
    pairs (a :: b :: rest) = merge (length a + length b) a b :: pairs rest
    pairs rest = rest
    -- fuel: the number of runs halves each round
    sortNames : Nat -> List (List String) -> List String
    sortNames _ [] = []
    sortNames _ [run] = run
    sortNames Z runs = concat runs
    sortNames (S f) runs = sortNames f (pairs runs)
    adjacentDiffer : List String -> Bool
    adjacentDiffer (a :: b :: rest) = if a == b then False else adjacentDiffer (b :: rest)
    adjacentDiffer _ = True

||| The names of a list of attributes, in order.
public export
attributeNames : List FieldSpec -> List String
attributeNames [] = []
attributeNames (f :: fs) = fieldName f :: attributeNames fs

------------------------------------------------------------------------------
-- Relations, cardinality, operations, capabilities
------------------------------------------------------------------------------

||| How a relation is written: a derived relation (by its rules), an insert-only base relation, or a mutable one.
public export
data WriteMode : Type where
  Derived : WriteMode
  InsertOnly : WriteMode
  Mutable : WriteMode

export
eqWriteMode : WriteMode -> WriteMode -> Bool
eqWriteMode Derived Derived = True
eqWriteMode InsertOnly InsertOnly = True
eqWriteMode Mutable Mutable = True
eqWriteMode _ _ = False

export
Eq WriteMode where
  (==) = eqWriteMode

||| Whether an update program may insert into a relation of the mode.
public export
insertable : WriteMode -> Bool
insertable Derived = False
insertable InsertOnly = True
insertable Mutable = True

||| Whether an update program may update or delete rows of a relation of the mode.
public export
updatable : WriteMode -> Bool
updatable Mutable = True
updatable _ = False

||| How many rows a nested relation or a query yields: exactly one, or any number.
public export
data Cardinality : Type where
  One : Cardinality
  Many : Cardinality

export
eqCardinality : Cardinality -> Cardinality -> Bool
eqCardinality One One = True
eqCardinality Many Many = True
eqCardinality _ _ = False

export
Eq Cardinality where
  (==) = eqCardinality

||| How a recursive rule uses its own relation: not at all, or positively (never under an antijoin).
public export
data SelfUse : Type where
  NoSelf : SelfUse
  PositiveSelf : SelfUse

export
eqSelfUse : SelfUse -> SelfUse -> Bool
eqSelfUse NoSelf NoSelf = True
eqSelfUse PositiveSelf PositiveSelf = True
eqSelfUse _ _ = False

export
Eq SelfUse where
  (==) = eqSelfUse

||| The operations a policy authorizes on a relation.
public export
data Op : Type where
  Read : Op
  Insert : Op
  Update : Op
  Delete : Op

export
opIndex : Op -> Bits8
opIndex Read = 0
opIndex Insert = 1
opIndex Update = 2
opIndex Delete = 3

export
Eq Op where
  a == b = opIndex a == opIndex b

export
Ord Op where
  compare a b = compare (opIndex a) (opIndex b)

||| What a program does when called: one statement's rows, a page of them, an update program's call, a bulk load, or
||| a watch of changes.
public export
data Cap : Type where
  CapRead : Cap
  CapPage : Cap
  CapWrite : Cap
  CapLoad : Cap
  CapWatch : Cap

export
capIndex : Cap -> Bits8
capIndex CapRead = 0
capIndex CapPage = 1
capIndex CapWrite = 2
capIndex CapLoad = 3
capIndex CapWatch = 4

export
Eq Cap where
  a == b = capIndex a == capIndex b

export
Ord Cap where
  compare a b = compare (capIndex a) (capIndex b)

||| Whether a program of the capability writes.
public export
capWrites : Cap -> Bool
capWrites CapWrite = True
capWrites CapLoad = True
capWrites _ = False

------------------------------------------------------------------------------
-- Declarations and where they were written
------------------------------------------------------------------------------

||| The kinds of declaration a schema description holds.
public export
data DeclKind : Type where
  DeclSchema : DeclKind
  DeclRefinement : DeclKind
  DeclEnumeration : DeclKind
  DeclSum : DeclKind
  DeclRelation : DeclKind
  DeclConstraint : DeclKind
  DeclLockGroup : DeclKind
  DeclFunction : DeclKind
  DeclClaims : DeclKind
  DeclPolicy : DeclKind
  DeclQuery : DeclKind
  DeclUpdateProgram : DeclKind
  DeclPrincipal : DeclKind
  DeclLoginRole : DeclKind
  DeclEndpoint : DeclKind
  DeclFlow : DeclKind

public export
declKindIndex : DeclKind -> Bits8
declKindIndex DeclSchema = 0
declKindIndex DeclRefinement = 1
declKindIndex DeclEnumeration = 2
declKindIndex DeclSum = 3
declKindIndex DeclRelation = 4
declKindIndex DeclConstraint = 5
declKindIndex DeclLockGroup = 6
declKindIndex DeclFunction = 7
declKindIndex DeclClaims = 8
declKindIndex DeclPolicy = 9
declKindIndex DeclQuery = 10
declKindIndex DeclUpdateProgram = 11
declKindIndex DeclPrincipal = 12
declKindIndex DeclLoginRole = 13
declKindIndex DeclEndpoint = 14
declKindIndex DeclFlow = 15

||| Every declaration kind, in index order.
public export
allDeclKinds : List DeclKind
allDeclKinds =
  [ DeclSchema, DeclRefinement, DeclEnumeration, DeclSum, DeclRelation, DeclConstraint, DeclLockGroup, DeclFunction
  , DeclClaims, DeclPolicy, DeclQuery, DeclUpdateProgram, DeclPrincipal, DeclLoginRole, DeclEndpoint, DeclFlow ]

||| The declaration kind of an index (the inverse of `declKindIndex`).
export
declKindFromIndex : Bits8 -> Lookup DeclKind
declKindFromIndex i = go allDeclKinds
  where
    go : List DeclKind -> Lookup DeclKind
    go [] = Missing
    go (k :: ks) = if declKindIndex k == i then Found k else go ks

export
Eq DeclKind where
  a == b = declKindIndex a == declKindIndex b

export
Ord DeclKind where
  compare a b = compare (declKindIndex a) (declKindIndex b)

||| The words a refusal names a kind by.
public export
declKindWord : DeclKind -> String
declKindWord DeclSchema = "schema layer"
declKindWord DeclRefinement = "refinement type"
declKindWord DeclEnumeration = "enumerated type"
declKindWord DeclSum = "sum type"
declKindWord DeclRelation = "relation"
declKindWord DeclConstraint = "integrity constraint"
declKindWord DeclLockGroup = "lock group"
declKindWord DeclFunction = "function"
declKindWord DeclClaims = "claims"
declKindWord DeclPolicy = "policy"
declKindWord DeclQuery = "query"
declKindWord DeclUpdateProgram = "update program"
declKindWord DeclPrincipal = "principal"
declKindWord DeclLoginRole = "login role"
declKindWord DeclEndpoint = "endpoint"
declKindWord DeclFlow = "flow"

||| The namespaces of declaration names: relations, queries and update programs share one (a principal names each
||| by name); every other kind has its own.
public export
data Namespace : Type where
  ProgramsAndRelations : Namespace
  SchemaLayers : Namespace
  Refinements : Namespace
  Enumerations : Namespace
  Sums : Namespace
  Constraints : Namespace
  LockGroups : Namespace
  Functions : Namespace
  ClaimsDeclarations : Namespace
  Policies : Namespace
  Principals : Namespace
  LoginRoles : Namespace
  Endpoints : Namespace
  Flows : Namespace

export
declNamespace : DeclKind -> Namespace
declNamespace DeclSchema = SchemaLayers
declNamespace DeclRefinement = Refinements
declNamespace DeclEnumeration = Enumerations
declNamespace DeclSum = Sums
declNamespace DeclRelation = ProgramsAndRelations
declNamespace DeclConstraint = Constraints
declNamespace DeclLockGroup = LockGroups
declNamespace DeclFunction = Functions
declNamespace DeclClaims = ClaimsDeclarations
declNamespace DeclPolicy = Policies
declNamespace DeclQuery = ProgramsAndRelations
declNamespace DeclUpdateProgram = ProgramsAndRelations
declNamespace DeclPrincipal = Principals
declNamespace DeclLoginRole = LoginRoles
declNamespace DeclEndpoint = Endpoints
declNamespace DeclFlow = Flows

namespaceIndex : Namespace -> Bits8
namespaceIndex ProgramsAndRelations = 0
namespaceIndex SchemaLayers = 1
namespaceIndex Refinements = 2
namespaceIndex Enumerations = 3
namespaceIndex Sums = 4
namespaceIndex Constraints = 5
namespaceIndex LockGroups = 6
namespaceIndex Functions = 7
namespaceIndex ClaimsDeclarations = 8
namespaceIndex Policies = 9
namespaceIndex Principals = 10
namespaceIndex LoginRoles = 11
namespaceIndex Endpoints = 12
namespaceIndex Flows = 13

export
Eq Namespace where
  a == b = namespaceIndex a == namespaceIndex b

export
Ord Namespace where
  compare a b = compare (namespaceIndex a) (namespaceIndex b)

||| One segment of a path from a JSON value down to a value inside it: a member of an object, by its name, or an element of an
||| array, by its position.
public export
data JsonSegment : Type where
  AtKey : String -> JsonSegment
  AtIndex : Nat -> JsonSegment

export
Eq JsonSegment where
  AtKey a == AtKey b = a == b
  AtIndex a == AtIndex b = a == b
  _ == _ = False

||| A path from a JSON value's root down to a value inside it, root first. A node of the schema description is named
||| by its path under `description`.
public export
JsonPath : Type
JsonPath = List JsonSegment

||| A declaration of the schema description, by kind and qualified name.
public export
record DeclPath where
  constructor MkDeclPath
  declKind : DeclKind
  declName : QualName

export
Eq DeclPath where
  MkDeclPath k1 n1 == MkDeclPath k2 n2 = if k1 == k2 then eqQualName n1 n2 else False

||| The one canonical text of a declaration: its kind's index and its qualified name's key, injective.
public export
declPathKey : DeclPath -> String
declPathKey (MkDeclPath k n) = show (declKindIndex k) ++ ":" ++ qualNameKey n

export
Ord DeclPath where
  compare (MkDeclPath k1 n1) (MkDeclPath k2 n2) = case compare k1 k2 of
    EQ => compareQualName n1 n2
    o => o

||| Where a node was written: a file by its path from the project root, and a 1-based line and column.
public export
record SourceSpan where
  constructor MkSourceSpan
  file : String
  line : Bits32
  column : Bits32
  0 linePositive : Lt32 0 line
  0 columnPositive : Lt32 0 column

export
Eq SourceSpan where
  MkSourceSpan f1 l1 c1 _ _ == MkSourceSpan f2 l2 c2 _ _ = if l1 == l2 then (if c1 == c2 then f1 == f2 else False) else False

||| Propositional equality of two headings, decided: the qualified name, then each attribute's name and type.
public export
data SameHeading : Heading -> Heading -> Type where
  HeadingsEqual : (0 prf : a = b) -> SameHeading a b
  HeadingsDiffer : SameHeading a b

data SameAttributes : List Attribute -> List Attribute -> Type where
  AttributesEqual : (0 prf : a = b) -> SameAttributes a b
  AttributesDiffer : SameAttributes a b

sameAttributes : (a, b : List Attribute) -> SameAttributes a b
sameAttributes [] [] = AttributesEqual Refl
sameAttributes (MkAttribute n1 t1 :: xs) (MkAttribute n2 t2 :: ys) =
  case sameString n1 n2 of
    StringsDiffer => AttributesDiffer
    StringsEqual pn => case sameScalarTy t1 t2 of
      ScalarTysDiffer => AttributesDiffer
      ScalarTysEqual pt => case sameAttributes xs ys of
        AttributesDiffer => AttributesDiffer
        AttributesEqual pr => AttributesEqual (rewrite pn in rewrite pt in rewrite pr in Refl)
sameAttributes _ _ = AttributesDiffer

||| Any two proofs that a Bool is True are one.
0 trueProofsAgree : (p, q : b = True) -> p = q
trueProofsAgree Refl Refl = Refl

export
sameHeading : (a, b : Heading) -> SameHeading a b
sameHeading (MkHeading q1 f1 p1) (MkHeading q2 f2 p2) = case sameQualName q1 q2 of
  QualNamesDiffer => HeadingsDiffer
  QualNamesEqual pq => case sameAttributes f1 f2 of
    AttributesDiffer => HeadingsDiffer
    AttributesEqual pf => HeadingsEqual (same pq pf p1 p2)
  where
    0 same : {0 q1, q2 : QualName} -> {0 f1, f2 : List Attribute} -> (0 _ : q1 = q2) -> (0 _ : f1 = f2) ->
             (0 p1 : ascendingAttributes f1 = True) -> (0 p2 : ascendingAttributes f2 = True) ->
             MkHeading q1 f1 p1 = MkHeading q2 f2 p2
    same Refl Refl p1 p2 = rewrite trueProofsAgree p1 p2 in Refl
