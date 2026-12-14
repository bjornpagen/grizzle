||| The semantic layer's core types: scalar types, attributes and headings, the write modes of relations, the
||| operations a policy names, a program's capability, where a declaration was written and how it is named.
|||
||| Every name is architecture section 1.4's (docs/names.md): a scalar type is one of the schema description's
||| `Type` kinds, with refinement, sum and enumerated types named so. The types here are data; the facts proved
||| about them live in the modules that decide them.
module Grizzle.Types

import Data.List
import Decidable.Decidable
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


------------------------------------------------------------------------------
-- Structural codes: one decided equality and one order for every core type
------------------------------------------------------------------------------

||| A value's structure as nested tagged nodes over primitive leaves. A core type's `toCode` is injective (proved by
||| its left inverse `fromCode`), so its `DecEq` is the code's, with a proof, and its `Ord` is the code's order: no
||| equality or order is written by hand over a type's constructors, so none ends in a wildcard that a new
||| constructor would fall into, and none compares spellings.
public export
data Code : Type where
  CNode : Nat -> List Code -> Code
  CBits32 : Bits32 -> Code
  CInt32 : Int32 -> Code
  CText : String -> Code

||| A proof of an equation, held at quantity 0 and given back at quantity 1 (an equation has one constructor, so
||| matching it costs nothing at run time).
public export
resurrect : (0 _ : a = b) -> a = b
resurrect Refl = Refl

||| Any two proofs that a Bool is True are one.
public export
0 trueProofsAgree : (p, q : b = True) -> p = q
trueProofsAgree Refl Refl = Refl

mutual
  decCode : (a, b : Code) -> Dec (a = b)
  decCode (CNode n xs) (CNode m ys) = case decEq n m of
    Yes Refl => case decCodes xs ys of
      Yes Refl => Yes Refl
      No c => No (\Refl => c Refl)
    No c => No (\Refl => c Refl)
  decCode (CBits32 a) (CBits32 b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decCode (CInt32 a) (CInt32 b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decCode (CText a) (CText b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decCode (CNode _ _) (CBits32 _) = No (\Refl impossible)
  decCode (CNode _ _) (CInt32 _) = No (\Refl impossible)
  decCode (CNode _ _) (CText _) = No (\Refl impossible)
  decCode (CBits32 _) (CNode _ _) = No (\Refl impossible)
  decCode (CBits32 _) (CInt32 _) = No (\Refl impossible)
  decCode (CBits32 _) (CText _) = No (\Refl impossible)
  decCode (CInt32 _) (CNode _ _) = No (\Refl impossible)
  decCode (CInt32 _) (CBits32 _) = No (\Refl impossible)
  decCode (CInt32 _) (CText _) = No (\Refl impossible)
  decCode (CText _) (CNode _ _) = No (\Refl impossible)
  decCode (CText _) (CBits32 _) = No (\Refl impossible)
  decCode (CText _) (CInt32 _) = No (\Refl impossible)

  decCodes : (xs, ys : List Code) -> Dec (xs = ys)
  decCodes [] [] = Yes Refl
  decCodes [] (_ :: _) = No (\Refl impossible)
  decCodes (_ :: _) [] = No (\Refl impossible)
  decCodes (x :: xs) (y :: ys) = case decCode x y of
    No c => No (\Refl => c Refl)
    Yes Refl => case decCodes xs ys of
      Yes Refl => Yes Refl
      No c => No (\Refl => c Refl)

public export
DecEq Code where
  decEq = decCode

mutual
  compareCode : Code -> Code -> Ordering
  compareCode (CNode n xs) (CNode m ys) = case compare n m of
    EQ => compareCodes xs ys
    o => o
  compareCode (CBits32 a) (CBits32 b) = compare a b
  compareCode (CInt32 a) (CInt32 b) = compare a b
  compareCode (CText a) (CText b) = compare a b
  compareCode (CNode _ _) (CBits32 _) = LT
  compareCode (CNode _ _) (CInt32 _) = LT
  compareCode (CNode _ _) (CText _) = LT
  compareCode (CBits32 _) (CNode _ _) = GT
  compareCode (CBits32 _) (CInt32 _) = LT
  compareCode (CBits32 _) (CText _) = LT
  compareCode (CInt32 _) (CNode _ _) = GT
  compareCode (CInt32 _) (CBits32 _) = GT
  compareCode (CInt32 _) (CText _) = LT
  compareCode (CText _) (CNode _ _) = GT
  compareCode (CText _) (CBits32 _) = GT
  compareCode (CText _) (CInt32 _) = GT

  compareCodes : List Code -> List Code -> Ordering
  compareCodes [] [] = EQ
  compareCodes [] (_ :: _) = LT
  compareCodes (_ :: _) [] = GT
  compareCodes (x :: xs) (y :: ys) = case compareCode x y of
    EQ => compareCodes xs ys
    o => o

public export
Eq Code where
  a == b = isYes (decCode a b)

public export
Ord Code where
  compare = compareCode

||| A type with an injective structural code: its code, the code's left inverse, and the proof that it is one.
public export
interface Coded a where
  toCode : a -> Code
  fromCode : Code -> Lookup a
  0 codeLeftInverse : (x : a) -> fromCode (toCode x) = Found x
||| A decoded part's value under a constructor (reducing, so a left-inverse proof computes through it).
public export
underFound : (a -> b) -> Lookup a -> Lookup b
underFound f (Found x) = Found (f x)
underFound _ Missing = Missing


foundInjective : Found x = Found y -> x = y
foundInjective Refl = Refl

||| Two values of one code are one value.
export
0 codeInjective : Coded a => {x, y : a} -> toCode x = toCode y -> x = y
codeInjective p = foundInjective (trans (sym (codeLeftInverse x)) (trans (cong fromCode p) (codeLeftInverse y)))

||| A coded type's equality, decided by its code.
export
decCoded : Coded a => (x, y : a) -> Dec (x = y)
decCoded x y = case decCode (toCode x) (toCode y) of
  Yes p => Yes (resurrect (codeInjective p))
  No c => No (\p => c (cong toCode p))

------------------------------------------------------------------------------
-- Names (continued)
------------------------------------------------------------------------------

export
Coded SchemaName where
  toCode (MkSchemaName s) = CText s
  fromCode (CText s) = Found (MkSchemaName s)
  fromCode _ = Missing
  codeLeftInverse (MkSchemaName _) = Refl

export
Coded QualName where
  toCode (MkQualName (MkSchemaName s) n) = CNode 0 [CText s, CText n]
  fromCode (CNode 0 [CText s, CText n]) = Found (MkQualName (MkSchemaName s) n)
  fromCode _ = Missing
  codeLeftInverse (MkQualName (MkSchemaName _) _) = Refl

export
DecEq SchemaName where
  decEq = decCoded

export
Eq SchemaName where
  a == b = isYes (decCoded a b)

||| Schema layers in their names' code point order.
export
Ord SchemaName where
  compare a b = compare (toCode a) (toCode b)

export
DecEq QualName where
  decEq = decCoded

export
Eq QualName where
  a == b = isYes (decCoded a b)

||| Qualified names by schema layer, then by name, each in code point order.
export
Ord QualName where
  compare a b = compare (toCode a) (toCode b)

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

||| What a clock reading counts since the Unix epoch, whole milliseconds or microseconds: a commit's clock entry's, an epoch
||| reading's (Scalar.Registry's Epoch).
public export
data Resolution = ResolutionMillis | ResolutionMicros

||| PostgreSQL's numeric typmod bounds (numeric_typmod_in): a precision of 1 to 1000 digits, a scale of -1000 to 1000.
public export
validTypmod : Bits32 -> Int32 -> Bool
validTypmod p s = 1 <= p && p <= 1000 && -1000 <= s && s <= 1000

||| pgvector's bound on a vector's dimensions: 1 to 16000.
public export
validDims : Bits32 -> Bool
validDims d = 1 <= d && d <= 16000

||| A `numeric`'s typmod: none (every numeric value), or a precision and scale within PostgreSQL's bounds (proved, erased).
public export
data NumericPrecision : Type where
  NumericAny : NumericPrecision
  ||| Integers of any size: no typmod, scale 0 (a fraction is refused, never rounded).
  NumericIntegral : NumericPrecision
  NumericFixed : (precision : Bits32) -> (scale : Int32) -> (0 ok : validTypmod precision scale = True) -> NumericPrecision

-- A fixed typmod where its bounds hold, by the decided bounds and their proof.
fixedWith : (p : Bits32) -> (s : Int32) -> (b : Bool) -> (0 _ : validTypmod p s = b) -> Lookup NumericPrecision
fixedWith p s True ok = Found (NumericFixed p s ok)
fixedWith _ _ False _ = Missing

||| A fixed typmod, where PostgreSQL's bounds hold.
export
numericFixed : Bits32 -> Int32 -> Lookup NumericPrecision
numericFixed p s = fixedWith p s (validTypmod p s) Refl

-- A decided fixed typmod is the one its proof makes (any two proofs agree; a False decision contradicts it).
0 fixedWithHolds : (b : Bool) -> (eq : validTypmod p s = b) -> (ok : validTypmod p s = True) -> fixedWith p s b eq = Found (NumericFixed p s ok)
fixedWithHolds True eq ok = rewrite trueProofsAgree eq ok in Refl
fixedWithHolds False eq ok = absurd (trans (sym eq) ok)

||| The text search configurations a search document is built with.
public export
data SearchConfig : Type where
  SearchSimple : SearchConfig
  SearchEnglish : SearchConfig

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
  TyRange : ScalarTy -> ScalarTy
  ||| A vector of its dimensions, within pgvector's bound (proved, erased).
  TyVector : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> ScalarTy
  TySearch : SearchConfig -> ScalarTy
  ||| A refinement type `{ x : base | p }`, by name; its base and predicate are its declaration's.
  TyRefinement : QualName -> ScalarTy
  ||| A sum type, by name.
  TySum : QualName -> ScalarTy
  ||| One handle of an enumerated type, by name.
  TyEnum : QualName -> OrderState -> ScalarTy
  ||| A set of an enumerated type's handles.
  TySet : QualName -> ScalarTy

export
Coded NumericPrecision where
  toCode NumericAny = CNode 0 []
  toCode NumericIntegral = CNode 1 []
  toCode (NumericFixed p s _) = CNode 2 [CBits32 p, CInt32 s]
  fromCode (CNode 0 []) = Found NumericAny
  fromCode (CNode 1 []) = Found NumericIntegral
  fromCode (CNode 2 [CBits32 p, CInt32 s]) = numericFixed p s
  fromCode _ = Missing
  codeLeftInverse NumericAny = Refl
  codeLeftInverse NumericIntegral = Refl
  codeLeftInverse (NumericFixed p s ok) = fixedWithHolds (validTypmod p s) Refl ok

export
Coded SearchConfig where
  toCode SearchSimple = CNode 0 []
  toCode SearchEnglish = CNode 1 []
  fromCode (CNode 0 []) = Found SearchSimple
  fromCode (CNode 1 []) = Found SearchEnglish
  fromCode _ = Missing
  codeLeftInverse SearchSimple = Refl
  codeLeftInverse SearchEnglish = Refl

export
Coded OrderState where
  toCode Ordered = CNode 0 []
  toCode Unordered = CNode 1 []
  fromCode (CNode 0 []) = Found Ordered
  fromCode (CNode 1 []) = Found Unordered
  fromCode _ = Missing
  codeLeftInverse Ordered = Refl
  codeLeftInverse Unordered = Refl

-- A vector type where pgvector's bound holds, by the decided bound and its proof.
vectorWith : (d : Bits32) -> (b : Bool) -> (0 _ : validDims d = b) -> Lookup ScalarTy
vectorWith d True ok = Found (TyVector d ok)
vectorWith _ False _ = Missing

||| A vector type of its dimensions, where pgvector's bound holds.
export
vectorOf : Bits32 -> Lookup ScalarTy
vectorOf d = vectorWith d (validDims d) Refl

0 vectorWithHolds : (b : Bool) -> (eq : validDims d = b) -> (ok : validDims d = True) -> vectorWith d b eq = Found (TyVector d ok)
vectorWithHolds True eq ok = rewrite trueProofsAgree eq ok in Refl
vectorWithHolds False eq ok = absurd (trans (sym eq) ok)

scalarCode : ScalarTy -> Code
scalarCode TyBool = CNode 0 []
scalarCode TyInt2 = CNode 1 []
scalarCode TyInt4 = CNode 2 []
scalarCode TyInt8 = CNode 3 []
scalarCode TyNatural = CNode 4 []
scalarCode TyFloat4 = CNode 5 []
scalarCode TyFloat8 = CNode 6 []
scalarCode TyMoney = CNode 7 []
scalarCode TyDate = CNode 8 []
scalarCode TyTimestamp = CNode 9 []
scalarCode TyUuid = CNode 10 []
scalarCode TyBytea = CNode 11 []
scalarCode TySha256 = CNode 12 []
scalarCode TyInet = CNode 13 []
scalarCode TyCidr = CNode 14 []
scalarCode (TyNumeric p) = CNode 15 [toCode p]
scalarCode TyText = CNode 16 []
scalarCode (TyRange t) = CNode 17 [scalarCode t]
scalarCode (TyVector n _) = CNode 18 [CBits32 n]
scalarCode (TySearch c) = CNode 19 [toCode c]
scalarCode (TyRefinement q) = CNode 20 [toCode q]
scalarCode (TySum q) = CNode 21 [toCode q]
scalarCode (TyEnum q o) = CNode 22 [toCode q, toCode o]
scalarCode (TySet q) = CNode 23 [toCode q]

scalarOfCode : Code -> Lookup ScalarTy
scalarOfCode (CNode 0 []) = Found TyBool
scalarOfCode (CNode 1 []) = Found TyInt2
scalarOfCode (CNode 2 []) = Found TyInt4
scalarOfCode (CNode 3 []) = Found TyInt8
scalarOfCode (CNode 4 []) = Found TyNatural
scalarOfCode (CNode 5 []) = Found TyFloat4
scalarOfCode (CNode 6 []) = Found TyFloat8
scalarOfCode (CNode 7 []) = Found TyMoney
scalarOfCode (CNode 8 []) = Found TyDate
scalarOfCode (CNode 9 []) = Found TyTimestamp
scalarOfCode (CNode 10 []) = Found TyUuid
scalarOfCode (CNode 11 []) = Found TyBytea
scalarOfCode (CNode 12 []) = Found TySha256
scalarOfCode (CNode 13 []) = Found TyInet
scalarOfCode (CNode 14 []) = Found TyCidr
scalarOfCode (CNode 15 [p]) = underFound TyNumeric (fromCode p)
scalarOfCode (CNode 16 []) = Found TyText
scalarOfCode (CNode 17 [t]) = underFound TyRange (scalarOfCode t)
scalarOfCode (CNode 18 [CBits32 n]) = vectorOf n
scalarOfCode (CNode 19 [c]) = underFound TySearch (fromCode c)
scalarOfCode (CNode 20 [q]) = underFound TyRefinement (fromCode q)
scalarOfCode (CNode 21 [q]) = underFound TySum (fromCode q)
scalarOfCode (CNode 22 [q, o]) = case (fromCode q, fromCode o) of
  (Found q', Found o') => Found (TyEnum q' o')
  _ => Missing
scalarOfCode (CNode 23 [q]) = underFound TySet (fromCode q)
scalarOfCode _ = Missing

0 scalarLeftInverse : (t : ScalarTy) -> scalarOfCode (scalarCode t) = Found t
scalarLeftInverse TyBool = Refl
scalarLeftInverse TyInt2 = Refl
scalarLeftInverse TyInt4 = Refl
scalarLeftInverse TyInt8 = Refl
scalarLeftInverse TyNatural = Refl
scalarLeftInverse TyFloat4 = Refl
scalarLeftInverse TyFloat8 = Refl
scalarLeftInverse TyMoney = Refl
scalarLeftInverse TyDate = Refl
scalarLeftInverse TyTimestamp = Refl
scalarLeftInverse TyUuid = Refl
scalarLeftInverse TyBytea = Refl
scalarLeftInverse TySha256 = Refl
scalarLeftInverse TyInet = Refl
scalarLeftInverse TyCidr = Refl
scalarLeftInverse (TyNumeric p) = rewrite codeLeftInverse p in Refl
scalarLeftInverse TyText = Refl
scalarLeftInverse (TyRange t) = rewrite scalarLeftInverse t in Refl
scalarLeftInverse (TyVector n ok) = vectorWithHolds (validDims n) Refl ok
scalarLeftInverse (TySearch c) = rewrite codeLeftInverse c in Refl
scalarLeftInverse (TyRefinement q) = rewrite codeLeftInverse q in Refl
scalarLeftInverse (TySum q) = rewrite codeLeftInverse q in Refl
scalarLeftInverse (TyEnum q o) = rewrite codeLeftInverse q in rewrite codeLeftInverse o in Refl
scalarLeftInverse (TySet q) = rewrite codeLeftInverse q in Refl

export
Coded ScalarTy where
  toCode = scalarCode
  fromCode = scalarOfCode
  codeLeftInverse = scalarLeftInverse

export
DecEq NumericPrecision where
  decEq = decCoded

export
Eq NumericPrecision where
  a == b = isYes (decCoded a b)

export
Ord NumericPrecision where
  compare a b = compare (toCode a) (toCode b)

export
DecEq SearchConfig where
  decEq = decCoded

export
Eq SearchConfig where
  a == b = isYes (decCoded a b)

export
Ord SearchConfig where
  compare a b = compare (toCode a) (toCode b)

export
DecEq OrderState where
  decEq = decCoded

export
Eq OrderState where
  a == b = isYes (decCoded a b)

export
Ord OrderState where
  compare a b = compare (toCode a) (toCode b)

export
DecEq ScalarTy where
  decEq = decCoded

export
Eq ScalarTy where
  a == b = isYes (decCoded a b)

||| Scalar types in their codes' order: a typed key for maps and identities, never a spelling.
export
Ord ScalarTy where
  compare a b = compare (toCode a) (toCode b)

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
scalarTyKey (TyNumeric (NumericFixed p s _)) = "numeric(" ++ show p ++ "," ++ show s ++ ")"
scalarTyKey TyText = "text"
scalarTyKey (TyRange t) = "range(" ++ scalarTyKey t ++ ")"
scalarTyKey (TyVector n _) = "vector(" ++ show n ++ ")"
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
              DecimalOf sc (')' :: r3) => case numericFixed (cast p) (cast sc) of
                Found np => ReadTy (TyNumeric np) r3
                Missing => NoTy
              _ => NoTy
            _ => NoTy
          _ => ReadTy (TyNumeric NumericAny) rest
        "range" => case rest of
          '(' :: r1 => case readTy f r1 of
            ReadTy t (')' :: r2) => ReadTy (TyRange t) r2
            _ => NoTy
          _ => NoTy
        "vector" => case rest of
          '(' :: r1 => case digitsAt r1 of
            DecimalOf n (')' :: r2) => case vectorOf (cast n) of
              Found v => ReadTy v r2
              Missing => NoTy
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

------------------------------------------------------------------------------
-- Attributes and headings
------------------------------------------------------------------------------

||| A stamp's clock, by name: a lock group's (every stamped column of its relations), or an own stamp's child (its
||| relation and column).
public export
data ClockName : Type where
  GroupClockName : (group : QualName) -> ClockName
  ChildClockName : (relation : QualName) -> (clock : String) -> ClockName

export
eqClockName : ClockName -> ClockName -> Bool
eqClockName (GroupClockName a) (GroupClockName b) = a == b
eqClockName (ChildClockName a c) (ChildClockName b d) = a == b && c == d
eqClockName (GroupClockName _) (ChildClockName _ _) = False
eqClockName (ChildClockName _ _) (GroupClockName _) = False

||| Where a stamp takes its value: its clock's one head, at the value the row's `key` columns hold (the clock key, in
||| its order). One call takes one stamp per clock and key, greatest(the database clock in microseconds, head + 1),
||| and every statement of the call that stamps there reuses it.
public export
record StampFill where
  constructor MkStampFill
  clock : ClockName
  key : NonEmpty String

export
eqStampFill : StampFill -> StampFill -> Bool
eqStampFill (MkStampFill a k) (MkStampFill b l) = eqClockName a b && neToList k == neToList l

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
  ||| A position: one past its group's greatest, stamped by the insert that adds the tuple.
  Position : FieldMode
  ||| A stamp, filled from its clock's head (StampFill).
  StampedAt : StampFill -> FieldMode

export
eqFieldMode : FieldMode -> FieldMode -> Bool
eqFieldMode Caller Caller = True
eqFieldMode TransactionTimestamp TransactionTimestamp = True
eqFieldMode Computed Computed = True
eqFieldMode Maintained Maintained = True
eqFieldMode MaintainedAggregate MaintainedAggregate = True
eqFieldMode Position Position = True
eqFieldMode (StampedAt a) (StampedAt b) = eqStampFill a b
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
callerWrites Position = False
callerWrites (StampedAt _) = False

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
  if eqFieldMode m1 m2 then (if n1 == n2 then t1 == t2 else False) else False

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

||| What a program does when called: one statement's rows, a page of them, an update program's call, or a bulk load.
public export
data Cap : Type where
  CapRead : Cap
  CapPage : Cap
  CapWrite : Cap
  CapLoad : Cap

export
capIndex : Cap -> Bits8
capIndex CapRead = 0
capIndex CapPage = 1
capIndex CapWrite = 2
capIndex CapLoad = 3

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
  DeclPsqlLogin : DeclKind
  DeclWatch : DeclKind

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
declKindIndex DeclPsqlLogin = 16
declKindIndex DeclWatch = 17

||| Every declaration kind, in index order.
public export
allDeclKinds : List DeclKind
allDeclKinds =
  [ DeclSchema, DeclRefinement, DeclEnumeration, DeclSum, DeclRelation, DeclConstraint, DeclLockGroup, DeclFunction
  , DeclClaims, DeclPolicy, DeclQuery, DeclUpdateProgram, DeclPrincipal, DeclLoginRole, DeclEndpoint, DeclFlow, DeclPsqlLogin, DeclWatch ]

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
declKindWord DeclPsqlLogin = "psql login"
declKindWord DeclWatch = "watch"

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
  PsqlLogins : Namespace
  Watches : Namespace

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
declNamespace DeclPsqlLogin = PsqlLogins
declNamespace DeclWatch = Watches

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
namespaceIndex PsqlLogins = 14
namespaceIndex Watches = 15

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
  MkDeclPath k1 n1 == MkDeclPath k2 n2 = if k1 == k2 then n1 == n2 else False

||| The one canonical text of a declaration: its kind's index and its qualified name's key, injective.
public export
declPathKey : DeclPath -> String
declPathKey (MkDeclPath k n) = show (declKindIndex k) ++ ":" ++ qualNameKey n

export
Ord DeclPath where
  compare (MkDeclPath k1 n1) (MkDeclPath k2 n2) = case compare k1 k2 of
    EQ => compare n1 n2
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

export
Coded Attribute where
  toCode (MkAttribute n t) = CNode 0 [CText n, toCode t]
  fromCode (CNode 0 [CText n, t]) = underFound (MkAttribute n) (fromCode t)
  fromCode _ = Missing
  codeLeftInverse (MkAttribute _ t) = rewrite scalarLeftInverse t in Refl

export
DecEq Attribute where
  decEq = decCoded

export
Eq Attribute where
  a == b = isYes (decCoded a b)


||| Two headings are one where their qualified names and attributes are (their ascending proofs agree).
export
DecEq Heading where
  decEq (MkHeading q1 f1 p1) (MkHeading q2 f2 p2) = case decEq q1 q2 of
    No c => No (\Refl => c Refl)
    Yes Refl => case decEq f1 f2 of
      No c => No (\Refl => c Refl)
      Yes Refl => Yes (resurrect (rewrite trueProofsAgree p1 p2 in Refl))

export
Eq Heading where
  a == b = isYes (decEq a b)
