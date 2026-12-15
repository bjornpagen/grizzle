||| The schema description (`SemanticDesc`) and its compile input, node for node as packages/schema's desc.ts states them
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| (format `grizzle.desc`, version 3). Every node of the document is one type here, named `<node>Desc`; a record keeps
=======
||| (format `grizzle.desc`, version 7). Every node of the document is one type here, named `<node>Desc`; a record keeps
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| (format `grizzle.desc`, version 7). Every node of the document is one type here, named `<node>Desc`; a record keeps
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| (format `grizzle.desc`, version 7). Every node of the document is one type here, named `<node>Desc`; a record keeps
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| (format `grizzle.desc`, version 7). Every node of the document is one type here, named `<node>Desc`; a record keeps
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Types

%default total

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Json
import Grizzle.Desc.Wire.Order
import public Grizzle.Desc.Separator

%default total

||| A Vect's elements in order, structurally (so proofs reduce through it).
public export
vectList : Vect n a -> List a
vectList [] = []
vectList (x :: xs) = x :: vectList xs

||| A value before a Vect found, as a Vect one longer.
public export
consFound : a -> Lookup (Vect k a) -> Lookup (Vect (S k) a)
consFound x (Found v) = Found (x :: v)
consFound _ Missing = Missing

||| A list as a Vect of length `k`, Missing when it is of another length.
public export
exactVect : (k : Nat) -> List a -> Lookup (Vect k a)
exactVect Z [] = Found []
exactVect (S k) (x :: xs) = consFound x (exactVect k xs)
exactVect Z (_ :: _) = Missing
exactVect (S _) [] = Missing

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mkName : String -> NameCheck
mkName s with (checkBool (isNameText s))
  mkName s | IsTrue prf = IsName (MkName s prf)
  mkName s | IsFalse _ = EmptyName

export
Eq Name where
  a == b = a.text == b.text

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
||| A name's key: its text as a JSON string literal, quoted and escaped (Grizzle.Json.keyOf). A set of named nodes
||| whose keys ascend is written in its one order (Grizzle.Json.keyedAscending), and no two of its names are one.
public export
nameKey : Name -> List Char
nameKey n = keyOf (unpack n.text)

||| Names' keys, in their order.
public export
nameKeys : List Name -> List (List Char)
nameKeys = map nameKey

||| A set of names held in its one order: ascending by their texts' keys (Grizzle.Json.keyOf: each as a JSON string
||| literal), which is the order of their canonical texts (Grizzle.Json.textsCompare), so no name stands twice and the
||| writer writes them as built. Built from names in any order by `nameSet`.
public export
record NameSet where
  constructor MkNameSet
  names : List Name
  0 ascending : keysAscend (nameKeys names) = True

||| The set of no name.
public export
noNames : NameSet
noNames = MkNameSet [] Refl


mutual
  ||| Names after `x`, each kept only when after the last kept: ascending from `x` by construction.
  chainFrom : (x : Name) -> List Name -> (ys : List Name ** keysAscend (nameKeys (x :: ys)) = True)
  chainFrom x [] = ([] ** Refl)
  chainFrom x (y :: rest) = chainStep x y rest (keyOrder (nameKey x) (nameKey y)) Refl

  chainStep : (x, y : Name) -> List Name -> (o : Ordering) -> keyOrder (nameKey x) (nameKey y) = o
           -> (ys : List Name ** keysAscend (nameKeys (x :: ys)) = True)
  chainStep x y rest LT e = let r = chainFrom y rest in (y :: r.fst ** rewrite e in r.snd)
  chainStep x _ rest EQ _ = chainFrom x rest
  chainStep x _ rest GT _ = chainFrom x rest

||| A set of names from names in any order, each once: sorted by their keys (stable, O(n log n) comparisons), a name
||| equal to the one before it dropped.
public export
nameSet : List Name -> NameSet
nameSet ns = case sortAll (\a, b => keyOrder (nameKey a) (nameKey b)) ns of
  [] => noNames
  (x :: rest) => let r = chainFrom x rest in MkNameSet (x :: r.fst) r.snd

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
=======
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mkPositiveInt : Integer -> PositiveIntCheck
mkPositiveInt n with (checkBool (isPositiveSafe n))
  mkPositiveInt n | IsTrue prf = IsPositiveInt (MkPositiveInt n prf)
  mkPositiveInt n | IsFalse _ = NotPositiveInt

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
public export
isSafeNat : Nat -> Bool
isSafeNat n = natToInteger n <= safeMax

||| A count or an index of the format: a Nat of at most 2^53 - 1, so every one the writer writes the reader reads.
public export
record SafeNat where
  constructor MkSafeNat
  value : Nat
  0 safe : isSafeNat value = True

public export
data SafeNatCheck : Type where
  IsSafeNat : SafeNat -> SafeNatCheck
  TooLarge : SafeNatCheck

public export
mkSafeNat : Nat -> SafeNatCheck
mkSafeNat n with (checkBool (isSafeNat n))
  mkSafeNat n | IsTrue prf = IsSafeNat (MkSafeNat n prf)
  mkSafeNat n | IsFalse _ = TooLarge

export
Eq SafeNat where
  a == b = a.value == b.value

||| A SafeNat written as a literal (`safeNat 2`): its range reduces at compile time. A function, never a `fromInteger`,
||| so no literal of a module importing the description has a second reading to try.
public export
safeNat : (n : Nat) -> {auto 0 ok : isSafeNat n = True} -> SafeNat
safeNat n = MkSafeNat n ok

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Where a path's reading stands: among its leading `..` segments, or past its first plain segment.
public export
data PathPhase = Leading | Past

||| The segment being read: nothing yet, `.`, `..`, or a plain name.
public export
data Segment = Fresh | Dot | DotDot | Plain

||| One pass over a path's characters, structural: each segment ends at a `/` or at the end, where it must be plain,
||| or `..` while still leading.
public export
pathChars : PathPhase -> Segment -> List Char -> Bool
pathChars _ Plain [] = True
pathChars _ _ [] = False
pathChars _ Fresh ('/' :: _) = False
pathChars _ Dot ('/' :: _) = False
pathChars Leading DotDot ('/' :: cs) = pathChars Leading Fresh cs
pathChars Past DotDot ('/' :: _) = False
pathChars _ Plain ('/' :: cs) = pathChars Past Fresh cs
pathChars p Fresh ('.' :: cs) = pathChars p Dot cs
pathChars p Dot ('.' :: cs) = pathChars p DotDot cs
pathChars p _ (_ :: cs) = pathChars p Plain cs

||| A path from the directory of `grizzle.config.ts`: `/`-separated non-empty segments, no `.` segment, `..` segments
||| only first, and at least one segment that is neither (the last one, so no path ends at a `..` or a `/`).
public export
isProjectPath : String -> Bool
isProjectPath s = pathChars Leading Fresh (unpack s)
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

public export
record ProjectPath where
  constructor MkProjectPath
  text : String
  0 valid : isProjectPath text = True

export
Eq ProjectPath where
  a == b = a.text == b.text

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
||| Paths in their texts' order.
export
Ord ProjectPath where
  compare a b = compare a.text b.text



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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A scalar kind's position among them.
scalarKindOrdinal : ScalarKind -> Nat
scalarKindOrdinal ScalarBool = 0
scalarKindOrdinal ScalarInt2 = 1
scalarKindOrdinal ScalarInt4 = 2
scalarKindOrdinal ScalarInt8 = 3
scalarKindOrdinal ScalarNatural = 4
scalarKindOrdinal ScalarFloat4 = 5
scalarKindOrdinal ScalarFloat8 = 6
scalarKindOrdinal ScalarMoney = 7
scalarKindOrdinal ScalarDate = 8
scalarKindOrdinal ScalarTimestamp = 9
scalarKindOrdinal ScalarUuid = 10
scalarKindOrdinal ScalarSha256 = 11
scalarKindOrdinal ScalarInet = 12
scalarKindOrdinal ScalarCidr = 13

export
Eq ScalarKind where
  a == b = scalarKindOrdinal a == scalarKindOrdinal b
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

||| A numeric's precision: none (every numeric value), integral (integers of any size), or a typmod as the author
||| states it (checked by the checker).
public export
data NumericPrecisionDesc = PrecisionAny | PrecisionIntegral | PrecisionFixed SafeInt SafeInt

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data ByteBoundDesc = BytesUnbounded | BytesAtMost SafeInt

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a bytea holds: any bytes, or a valid UTF-8 encoding (refused otherwise, never normalized).
public export
data ByteContent = ContentOpaque | ContentUtf8

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A text search configuration is Grizzle.Types' `SearchConfig`.
public export
searchConfigText : SearchConfig -> String
searchConfigText SearchSimple = "simple"
searchConfigText SearchEnglish = "english"

public export
data EnumSubsetDesc = SubsetEvery | SubsetSome (NonEmpty Name)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data EnumSubsetDesc = SubsetEvery | SubsetSome (NonEmpty Name)

||| A caller pattern's match flag: `i` matches case-insensitively (each code point against its other case under
||| C.UTF-8, one for one, never a multi-character mapping), `s` lets `.` and a negated bracket match a line break. A pattern reads code points
||| always (PostgreSQL's ARE in a UTF-8 database), so no flag states it.
public export
data MatchFlag = MatchCaseless | MatchDotAll

public export
Eq MatchFlag where
  MatchCaseless == MatchCaseless = True
  MatchDotAll == MatchDotAll = True
  _ == _ = False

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

||| An arkregex pattern: its source and its flags (a set).
public export
record PatternDesc where
  constructor MkPattern
  source : String
  flags : PatternFlags

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mutual
  ||| A text's or a bytea's byte bound: none, at most a count, or the bytes a B-tree entry leaves it beside `fields`
  ||| (keyTextBytes): PostgreSQL's limit on one entry less its header and the fields at their widest, each at its worst
  ||| alignment, whatever their order. The engine sizes it (Grizzle.KeyWidth), never the author.
  public export
  data ByteBoundDesc : Type where
    BytesUnbounded : ByteBoundDesc
    BytesAtMost : SafeInt -> ByteBoundDesc
    BytesBeside : (fields : NonEmpty TypeDesc) -> ByteBoundDesc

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
    ||| A regular expression a caller states (PostgreSQL's ARE), matched under `flags` (a set): the type of a parameter or
    ||| of a relation parameter's attribute only, never stored, compared or projected.
    TypePattern : (flags : List MatchFlag) -> TypeDesc
    ||| The type the engine infers from the term it heads: a derived relation's computed head attribute only (its body's
    ||| projected term, typed by the one term typer), refused anywhere else.
    TypeInferred : TypeDesc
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

public export
record AttributeDesc where
  constructor MkAttribute
  name : Name
  type : TypeDesc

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
||| An attribute's key: its name's (nameKey). A heading is ordered by these keys, which is its attributes' canonical
||| order (Grizzle.Json.namedCompare).
public export
attributeKey : AttributeDesc -> List Char
attributeKey a = keyOf (unpack a.name.text)

||| Attributes' keys, in their order.
public export
attributeKeys : List AttributeDesc -> List (List Char)
attributeKeys = map attributeKey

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A literal as the text that names its enumeration value: an enumeration-typed literal (a member's value,
||| `Kind.value.item`) as its handle's untyped text, which fits the enumeration by that handle; any other literal as
||| itself. A reader that pins an attribute to a handle reads the text this leaves.
public export
untypedHandle : ValueDesc -> ValueDesc
untypedHandle (ValueTyped (TypeEnum _ _) v) = ValueText v
untypedHandle v = v

public export
data CompareOp = CompareEq | CompareNe | CompareLt | CompareLe | CompareGt | CompareGe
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen | FnPlusMillis | FnUtcHour | FnFramedSha256 | FnShard
=======
  | FnEpoch Resolution | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen | FnPlusMillis | FnUtcHour
  | FnFramedSha256 | FnShard | FnSumDigest | FnHmacSha256
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  | FnEpoch Resolution | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen | FnPlusMillis | FnUtcHour
  | FnFramedSha256 | FnShard | FnSumDigest | FnHmacSha256
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | FnEpoch Resolution | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen | FnPlusMillis | FnUtcHour
  | FnFramedSha256 | FnShard | FnSumDigest | FnHmacSha256
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | FnEpoch Resolution | FnEpochDay | FnDateOfEpochDay | FnPointIn | FnAllen | FnPlusMillis | FnUtcHour
  | FnFramedSha256 | FnShard | FnSumDigest | FnHmacSha256
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , FnEpoch ResolutionMicros, FnEpoch ResolutionMillis, FnEpochDay, FnDateOfEpochDay, FnPointIn, FnAllen
  , FnPlusMillis, FnUtcHour, FnFramedSha256, FnShard, FnSumDigest, FnHmacSha256 ]

public export
data Direction = Ascending | Descending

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
data AggregateFn = AggregateSum | AggregateMean | AggregateMin | AggregateMax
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

mutual
  ||| A term or predicate. Leaves name what a context binds.
  public export
  data ExprDesc : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ExprAttribute : (atom : Nat) -> (attribute : Name) -> ExprDesc
=======
    ExprAttribute : (atom : SafeNat) -> (attribute : Name) -> ExprDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    ExprAttribute : (atom : SafeNat) -> (attribute : Name) -> ExprDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ExprAttribute : (atom : SafeNat) -> (attribute : Name) -> ExprDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ExprAttribute : (atom : SafeNat) -> (attribute : Name) -> ExprDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ||| `bind` a set.
    SourceQuery : (name : Name) -> (bind : List ArgumentDesc) -> SourceDesc
    SourceRelationParam : (name : Name) -> SourceDesc
    SourceSelf : SourceDesc
    ||| `args` a set.
    SourceCall : (function : Name) -> (args : List ArgumentDesc) -> SourceDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| A query read as an atom: `bind` (a set) binds its scalar parameters to terms of the reading rule, `rows` (a set)
    ||| each of its relation parameters to a relation parameter of the program reading it.
    SourceQuery : (name : Name) -> (bind : List ArgumentDesc) -> (rows : List RowsArgumentDesc) -> SourceDesc
    SourceRelationParam : (name : Name) -> SourceDesc
    ||| An update program's let, by its name.
    SourceLet : (name : Name) -> SourceDesc
    SourceSelf : SourceDesc
    ||| `args` a set.
    SourceCall : (function : Name) -> (args : List ArgumentDesc) -> SourceDesc
    ||| A set-returning builtin, its heading fixed by its function, its arguments terms over the atoms before it.
    SourceBuiltin : (call : BuiltinDesc) -> SourceDesc
    ||| The tuples of a relation now that were not in it before the call: in a stratum's changes and lets, now is the
    ||| state the strata before it left; in a read-back, the state after the last.
    SourceAdded : (relation : Name) -> SourceDesc
    ||| One arm of a sum cell read as rows: the arm's fields, one row where `cell` (a term over the atoms before it) is in
    ||| the arm `tag`, none where it is in another (v1's Variant.arm).
    SourceSumArm : (cell : ExprDesc) -> (tag : Name) -> SourceDesc
    ||| A den root's request relation, by the root itself (den's expansion resolves it to the relation).
    SourceRequest : (root : Name) -> SourceDesc
    ||| A den root's request sequence relation of its input sequence field `field` (den's expansion resolves it).
    SourceRequestSequence : (root : Name) -> (field : Name) -> SourceDesc

  ||| A set-returning builtin's call. Each heading is its PostgreSQL function's row type: a place `at` int8 (WITH
  ||| ORDINALITY's bigint less 1, generate_series(int8, int8)'s element), a piece of text text.
  public export
  data BuiltinDesc : Type where
    ||| {rest}: one row, the text past the prefix, where the text starts with it; none where it does not.
    BuiltinRest : (text : ExprDesc) -> (start : ExprDesc) -> BuiltinDesc
    ||| {at, piece}: the pieces between the separator's occurrences, n occurrences n + 1 pieces, the empty ones kept, so
    ||| the empty text is one empty piece (JavaScript's String.prototype.split).
    BuiltinSplit : (text : ExprDesc) -> (separator : Separator) -> BuiltinDesc
    ||| {before, after}: one row, the text split at the separator's last occurrence, where it holds one; none otherwise.
    BuiltinSplitLast : (text : ExprDesc) -> (separator : Separator) -> BuiltinDesc
    ||| {at, token}: the text's XML-whitespace-collapsed tokens, none of a text of whitespace alone.
    BuiltinTokens : (text : ExprDesc) -> BuiltinDesc
    ||| {at}: each integer from low to high, both included, none where low lies above high.
    BuiltinSeries : (low : ExprDesc) -> (high : ExprDesc) -> BuiltinDesc

  ||| A bound query's relation parameter `name` bound to rows `value`, a relation expression in the reading rule's scope
  ||| (its parameters and relation parameters the reading program's; a reader's own relation parameter is the one-atom
  ||| rule over it), whose heading is the parameter's, exactly: evaluated once per call.
  public export
  record RowsArgumentDesc where
    constructor MkRowsArgument
    name : Name
    value : RelationExprDesc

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
  data RelationExprDesc : Type where
    ||| The union of its rules: a set.
    RelRules : (arms : NonEmpty RuleDesc) -> RelationExprDesc
    ||| `heading` a set held in its one order: ascending by its attributes' names' keys (`ordered`, which makes the names
    ||| distinct, and is the order of their canonical texts: Grizzle.Json.namedCompare), so the writer writes it as built.
    ||| `tuples` a set of sequences, each a value per heading attribute in the heading's order, as long as the heading: a
    ||| tuple of another length is unwritable. Built from a heading in any order by `relValues`.
    RelValues : (heading : NonEmpty AttributeDesc) -> (0 ordered : keysAscend (attributeKeys (neToList heading)) = True)
             -> (tuples : List (Vect (neLength heading) ValueDesc)) -> RelationExprDesc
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| The order of its tags: a sequence.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The enumeration its tags are: each of its values is the tag of exactly one arm, and the sum's order is its
  ||| order (v1's g.variant(name, tagEnum, arms)).
  tags : Name
  ||| A set, one arm per value of `tags`.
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
  arms : NonEmpty SumArmDesc

------------------------------------------------------------------------------------------------------------------------
-- 2.6 Queries: relation expressions
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A list as a Vect of its length.
public export
listVect : (xs : List a) -> (0 len : length xs = n) -> Vect n a
listVect [] Refl = []
listVect (x :: xs) Refl = x :: listVect xs Refl

export
0 vectListLength : (v : Vect n a) -> length (vectList v) = n
vectListLength [] = Refl
vectListLength (x :: xs) = cong S (vectListLength xs)

export
0 vectListLen : (v : Vect n a) -> listLen (vectList v) = n
vectListLen [] = Refl
vectListLen (x :: xs) = cong S (vectListLen xs)

||| A NonEmpty's elements as a Vect of its length.
public export
headingVect : (h : NonEmpty a) -> Vect (neLength h) a
headingVect (MkNonEmpty x xs) = x :: vect xs
  where
    vect : (ys : List a) -> Vect (listLen ys) a
    vect [] = []
    vect (y :: ys) = y :: vect ys

||| A Vect of at least one as a NonEmpty.
public export
neOfVect : Vect (S m) a -> NonEmpty a
neOfVect (x :: xs) = MkNonEmpty x (vectList xs)

export
0 neOfVectLength : (v : Vect (S m) a) -> neLength (neOfVect v) = S m
neOfVectLength (x :: xs) = cong S (vectListLen xs)

||| Each element's position, from `i`.
public export
positionsFrom : Nat -> Vect n a -> Vect n Nat
positionsFrom _ [] = []
positionsFrom i (_ :: xs) = i :: positionsFrom (S i) xs

||| A constant relation built from its heading in any order, or why it is none: its heading names an attribute twice.
public export
data ValuesCheck : Type where
  IsValues : RelationExprDesc -> ValuesCheck
  ValuesNameTwice : Name -> ValuesCheck

||| The name a heading whose keys do not ascend gives twice: the first attribute not after the one before it (in a
||| heading sorted by its names' keys, one naming the name before it).
public export
twiceIn : (as : List AttributeDesc) -> (0 _ : keysAscend (attributeKeys as) = False) -> Name
twiceIn [] Refl impossible
twiceIn [_] Refl impossible
twiceIn (a :: b :: rest) _ = from a b rest
  where
    -- the first pair not ascending; the last pair when every pair before it ascends
    from : AttributeDesc -> AttributeDesc -> List AttributeDesc -> Name
    from _ b [] = b.name
    from a b (c :: more) = case keyOrder (attributeKey a) (attributeKey b) of
      LT => from b c more
      _ => b.name

||| A Vect sorted, stable: O(n log n) comparisons.
public export
sortedVect : (cmp : a -> a -> Ordering) -> Vect n a -> Vect n a
sortedVect cmp v = listVect (sortAll cmp (vectList v)) (trans (sortAllLength cmp (vectList v)) (vectListLength v))

||| Its heading sorted by its names' keys once (stable, O(n log n) comparisons, n the heading's width), and each tuple's
||| values sorted by their attributes' ranks there (O(n log n) each); refused when a name is given twice.
resorted : (hv : Vect (S k) AttributeDesc) -> List (Vect (S k) ValueDesc) -> ValuesCheck
resorted hv ts =
  let sv = sortedVect byKey (zip hv (positionsFrom 0 hv))
      ranks = map snd (sortedVect byRank (zip (map snd sv) (positionsFrom 0 sv)))
   in case checkBool (keysAscend (attributeKeys (neToList (neOfVect (map fst sv))))) of
        IsTrue ok => IsValues (RelValues (neOfVect (map fst sv)) ok
                       (map (\t => replace {p = \m => Vect m ValueDesc} (sym (neOfVectLength (map fst sv))) (map snd (sortedVect byRank (zip ranks t)))) ts))
        IsFalse twice => ValuesNameTwice (twiceIn (neToList (neOfVect (map fst sv))) twice)
  where
    byKey : (AttributeDesc, Nat) -> (AttributeDesc, Nat) -> Ordering
    byKey x y = compareCanonical (JString (fst x).name.text) (JString (fst y).name.text)
    byRank : {0 b : Type} -> (Nat, b) -> (Nat, b) -> Ordering
    byRank x y = compare (fst x) (fst y)

||| A constant relation from its heading in any order and each tuple's values in that order: as given when the heading
||| already ascends by its names' keys (O(n) comparisons), else sorted once (`resorted`); refused when a name is given
||| twice.
public export
relValues : (heading : NonEmpty AttributeDesc) -> List (Vect (neLength heading) ValueDesc) -> ValuesCheck
relValues (MkNonEmpty a as) ts = case checkBool (keysAscend (attributeKeys (a :: as))) of
  IsTrue ok => IsValues (RelValues (MkNonEmpty a as) ok ts)
  IsFalse _ => resorted (headingVect (MkNonEmpty a as)) ts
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

public export
data ParamTypeDesc : Type where
  ParamScalar : (type : TypeDesc) -> ParamTypeDesc
  ||| `heading` a set.
  ParamRelation : (heading : NonEmpty AttributeDesc) -> ParamTypeDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ParamPattern : ParamTypeDesc
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
record ParamDesc where
  constructor MkParam
  name : Name
  type : ParamTypeDesc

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
||| What a call itself guarantees exists, the premise a read's proof of at least one row rests on: nothing (every
||| parameter is the caller's, so no row is known to exist), or a row of `relation` the call holds, read by the
||| query's atom 0 at its key, which the query's parameters bind (a den task's read runs inside the transaction holding
||| its task's claim, so the task's input row exists in that snapshot). Only den's lowering states one.
public export
data PremiseDesc : Type where
  PremiseNone : PremiseDesc
  PremiseHeld : (relation : Name) -> PremiseDesc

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
public export
record QueryDesc where
  constructor MkQuery
  name : Name
  cardinality : Cardinality
  ||| A set.
  params : List ParamDesc
  body : RelationExprDesc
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
  ||| A set of predicates every call must meet before the read runs, else the call is refused (NotPermitted), never
  ||| answered fewer rows: each reads the caller's claims and literals alone (none: every caller its principals grant).
  gates : List ExprDesc
  ||| A set: the relations the query reads whole, binding no column of them (a key nor an index prefix), each a read
  ||| of every row the query states it pays. A read of a relation binding no column that this set does not name is
  ||| refused (UndeclaredScan).
  scans : List Name
  ||| What the call guarantees exists (PremiseDesc).
  premise : PremiseDesc

||| One body of a snapshot: its name (its field of the snapshot's result), its cardinality and its read, any relation
||| expression a query's body may be, over the snapshot's parameters.
public export
record SnapshotBodyDesc where
  constructor MkSnapshotBody
  name : Name
  cardinality : Cardinality
  body : RelationExprDesc
  ||| A set: the relations the body reads whole, as a query's scans (a whole read it does not name is refused, GZ0307).
  scans : List Name

||| A snapshot: named bodies over shared parameters, every body read at one snapshot of the database (one READ ONLY
||| REPEATABLE READ transaction), its result a record of the bodies' results. Its name is in the queries' namespace,
||| and a principal reads it as it reads a query.
public export
record SnapshotDesc where
  constructor MkSnapshot
  name : Name
  ||| A set.
  params : List ParamDesc
  ||| A set, by name.
  bodies : NonEmpty SnapshotBodyDesc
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

------------------------------------------------------------------------------------------------------------------------
-- 2.3 Relations
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data WriteModeDesc : Type where
  WriteInsertOnly : WriteModeDesc
  ||| Mutable within the lock group, whose key the relation's key leads with.
  WriteMutable : (lockGroup : Name) -> WriteModeDesc

public export
data PositionOrderDesc = PositionUnordered | PositionBy Name

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whose clock an insert-only relation's stamps read: its own rows' (each a child of its key's prefix), or a lock
||| group's, whose key its key leads with (QTI's DocumentChange under TimebackKey). A relation's clock identity is its own
||| fact, apart from whether its rows change: a mutable relation's clock is its lock group's.
public export
data ClockingDesc : Type where
  ClockOwnRows : ClockingDesc
  ClockUnderGroup : (lockGroup : Name) -> ClockingDesc

public export
data WriteModeDesc : Type where
  WriteInsertOnly : (clocking : ClockingDesc) -> WriteModeDesc
  ||| Mutable within the lock group, whose key the relation's key leads with.
  WriteMutable : (lockGroup : Name) -> WriteModeDesc

||| How a migration that adds positions numbers the tuples it finds in each group: none may share one, or by an
||| attribute.
public export
data PositionOrderDesc = PositionUnordered | PositionBy Name

||| How a dense sequence's, a sequence's or a hierarchy's positions are written: by the caller (the constraint checks
||| them), or as a position attribute the constraint owns (`WritingPosition`), numbered on a migration that adds it by
||| `order`. A position attribute has exactly one owning constraint.
public export
data SequenceWritingDesc : Type where
  SequenceCaller : SequenceWritingDesc
  SequencePosition : (order : PositionOrderDesc) -> SequenceWritingDesc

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
public export
data WritingDesc : Type where
  WritingCaller : WritingDesc
  WritingTransactionTime : WritingDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  WritingComputed : (expr : ExprDesc) -> WritingDesc
  WritingPosition : (order : PositionOrderDesc) -> WritingDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A stamp: the call's time on the column's clock (microseconds since the Unix epoch on the database's clock,
  ||| one past the clock's head at the row's key), at every write that leaves it out (Check.Schema.Stamp decides
  ||| its clock and source).
  WritingStamp : WritingDesc
  WritingComputed : (expr : ExprDesc) -> WritingDesc
  ||| A position its sequence constraint owns (SequencePosition).
  WritingPosition : WritingDesc
  ||| An accumulator of the one fold that names it (RuleFold): an owner's end, or a member's before or after, written
  ||| by the program that appends the fold's members, never by its caller. `start` is the value it holds over no
  ||| member, the fold's monoid's identity on its type, which the checker requires it to be.
  WritingAccumulated : (start : ValueDesc) -> WritingDesc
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

public export
record BaseAttributeDesc where
  constructor MkBaseAttribute
  name : Name
  type : TypeDesc
  writing : WritingDesc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data DefinitionDesc : Type where
  ||| `attributes` a set.
  DefinitionBase : (writeMode : WriteModeDesc) -> (attributes : NonEmpty BaseAttributeDesc) -> DefinitionDesc
  ||| `heading` a set.
  DefinitionDerived : (heading : NonEmpty AttributeDesc) -> (body : RelationExprDesc) -> DefinitionDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The definition an import binds: the one its publisher's publication resolves to in this build (the publisher is
||| an installation of the same request, so the importer and publisher bootstrap together and the bound digest is
||| recorded in the import's contract and the publisher's publications file), or a digest the author pinned (a later
||| build importing a released definition, refused when its publisher's publication now digests otherwise, never
||| rebound).
public export
data ImportPinDesc : Type where
  SameBundle : ImportPinDesc
  PinnedDigest : (digest : Digest) -> ImportPinDesc

||| Where an imported relation's rows come from: the publication `publication` (a layer's name and the publication's
||| name in it) of the installation whose root is `installation`.
public export
record ImportSourceDesc where
  constructor MkImportSource
  installation : Name
  publicationSchema : Name
  publication : Name
  ||| The definition the import binds (Check.Schema.Publication's publicationDigest): this build's, or a pinned one.
  definition : ImportPinDesc

||| A derived relation's key: the one minimal key the checker proves of its body, or the author's (a sequence), which
||| the checker checks the body proves.
public export
data DerivedKeyDesc : Type where
  DerivedKeyInferred : DerivedKeyDesc
  ||| A sequence.
  DerivedKeyDeclared : (attributes : NonEmpty Name) -> DerivedKeyDesc

||| A relation's definition, each arm stating its key.
public export
data DefinitionDesc : Type where
  ||| `key` a sequence; `attributes` a set.
  DefinitionBase : (key : NonEmpty Name) -> (writeMode : WriteModeDesc) -> (attributes : NonEmpty BaseAttributeDesc)
                -> DefinitionDesc
  ||| `heading` a set; `gates` a set of predicates over the caller's claims and literals, which every program reading the
  ||| relation (directly or through another derived relation) meets before its statements run, else it is refused
  ||| (NotPermitted), never answered fewer rows.
  DefinitionDerived : (key : DerivedKeyDesc) -> (heading : NonEmpty AttributeDesc) -> (body : RelationExprDesc)
                   -> (gates : List ExprDesc) -> DefinitionDesc
  ||| Another installation's publication, read-only: the heading (a set) the consumer depends on, each attribute at its
  ||| exact type, its key (a sequence) one of the publication's.
  DefinitionImported : (key : NonEmpty Name) -> (source : ImportSourceDesc) -> (heading : NonEmpty AttributeDesc)
                    -> DefinitionDesc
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

public export
record RelationDesc where
  constructor MkRelation
  name : Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A sequence.
  key : NonEmpty Name
  definition : DefinitionDesc

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  definition : DefinitionDesc

||| A relation's key, a sequence: a base or imported relation's own, a derived relation's declared one, and an inferred
||| key the whole heading in its stated order (the one key the checker proves of every derived relation until it infers
||| a body's minimal keys).
public export
definedKey : RelationDesc -> NonEmpty Name
definedKey r = case r.definition of
  DefinitionBase k _ _ => k
  DefinitionDerived (DerivedKeyDeclared k) _ _ _ => k
  DefinitionDerived DerivedKeyInferred hd _ _ => neMap (.name) hd
  DefinitionImported k _ _ => k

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
------------------------------------------------------------------------------------------------------------------------
-- 2.4 Constraints, lock groups, functions
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data TermDesc = TermAttribute Name | TermOverlap Name
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A side's term: an attribute; a range attribute read for overlap (a temporal key or dependency); or a natural
||| attribute's predecessor, its value less one, defined only above zero, so a tuple whose attribute is 0 is no tuple
||| of the side.
public export
data TermDesc = TermAttribute Name | TermOverlap Name | TermPred Name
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
||| The closed monoids a fold combines by: count adds one per member and reads no step value, sum adds the step value,
||| max keeps the greater. count and sum are groups (a step has an inverse), max is a monoid only.
public export
data MonoidDesc = MonoidCount | MonoidSum | MonoidMax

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  RuleDenseSequence : (relation : Name) -> (attribute : Name) -> ConstraintRuleDesc
  RuleSequence : (member : SideDesc) -> (slots : SlotsDesc) -> ConstraintRuleDesc
  ||| `root` a sequence.
  RuleHierarchy : (member : SideDesc) -> (slots : SlotsDesc) -> (root : NonEmpty Name) -> ConstraintRuleDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  RuleDenseSequence : (relation : Name) -> (attribute : Name) -> (writing : SequenceWritingDesc) -> ConstraintRuleDesc
  RuleSequence : (member : SideDesc) -> (slots : SlotsDesc) -> (writing : SequenceWritingDesc) -> ConstraintRuleDesc
  ||| `root` a sequence.
  RuleHierarchy : (member : SideDesc) -> (slots : SlotsDesc) -> (root : NonEmpty Name) -> (writing : SequenceWritingDesc)
               -> ConstraintRuleDesc
  ||| A fold: the members of `family` (a sequence constraint of the layer) combined by `monoid` in slot order, each
  ||| owner's result in its end. `step` is over the family's member relation: its group's attributes (the family's
  ||| member terms before the position), then the step value (none for count), then none or one (before, after) pair
  ||| of accumulated attributes; `end` is over the family's owner: its primary key's attributes, then one accumulated
  ||| attribute.
  RuleFold : (family : Name) -> (monoid : MonoidDesc) -> (step : SideDesc) -> (end : SideDesc) -> ConstraintRuleDesc
  ||| A counted family: each owner's members, unordered, its count their number. `member` is over the member relation,
  ||| its terms the group, paired in order with the owner's primary key; the owner's count is a natural written as
  ||| accumulated from 0. A fold over it combines its members in any order: its monoid commutes, and it names no
  ||| running pair.
  RuleCounted : (member : SideDesc) -> (slots : SlotsDesc) -> ConstraintRuleDesc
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

||| Whether a write the constraint refuses may disclose that a tuple its caller cannot read exists: `Disclosed` is the
||| author's declaration; `Hidden` the engine proves of every write.
public export
data Disclosure = Hidden | Disclosed

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
disclosureText : Disclosure -> String
disclosureText Hidden = "hidden"
disclosureText Disclosed = "disclosed"

public export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record ConstraintDesc where
  constructor MkConstraint
  name : Name
  disclosure : Disclosure
  rule : ConstraintRuleDesc

public export
data FirstInsert = FirstInsertWriteOnce | FirstInsertAny

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How a lock group's writers lock it: one lock per key they write (`keyed`), or, for a `bulk` group, one lock per value
||| of its grain `by` (a non-empty set of the group key's attribute names) that a batch writer takes exclusively in place
||| of its rows' keys, while a writer of single keys takes its grain's lock shared beside its key's own.
public export
data Locking : Type where
  LockingKeyed : Locking
  LockingBulk : (by : NonEmpty Name) -> Locking

||| Whether a lock group's rows are ever erased: kept for ever, or erasable at a key of the group by its one generated
||| erase program, which the principal `by` alone may call. An erasable group's `identity` names the refinement typing
||| one column of its key: every column of that type, in any relation, holds the group's key, so it belongs to the
||| group and the erase removes it.
public export
data RetentionDesc : Type where
  RetentionKept : RetentionDesc
  RetentionErasable : (identity : Name) -> (by : Name) -> RetentionDesc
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

public export
record LockGroupDesc where
  constructor MkLockGroup
  name : Name
  ||| A sequence.
  key : NonEmpty AttributeDesc
  firstInsert : FirstInsert
  locking : Locking
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  retention : RetentionDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  retention : RetentionDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  retention : RetentionDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  retention : RetentionDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data FnReturnsDesc : Type where
  ReturnsScalar : (type : TypeDesc) -> FnReturnsDesc
  ||| `heading` a sequence; `rows` the most tuples one call returns (a call returning more is an error at run time).
  ReturnsRelation : (heading : NonEmpty AttributeDesc) -> (rows : PositiveInt) -> FnReturnsDesc

public export
data Language = LanguageSql | LanguagePlpgsql

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
data Volatility = VolatilityImmutable | VolatilityStable | VolatilityVolatile

public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data Volatility = VolatilityImmutable | VolatilityStable | VolatilityVolatile

public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data Volatility = VolatilityImmutable | VolatilityStable | VolatilityVolatile

public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data Volatility = VolatilityImmutable | VolatilityStable | VolatilityVolatile

public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
changeOpText : ChangeOp -> String
changeOpText ChangeInsert = "insert"
changeOpText ChangePut = "put"
changeOpText ChangeUpdate = "update"
changeOpText ChangeDelete = "delete"

public export
data TuplesDesc = TuplesParam Name | TuplesExpr RelationExprDesc

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data TuplesDesc = TuplesParam Name | TuplesLet Name | TuplesExpr RelationExprDesc

||| One branch of a change: its tuples and its guards over each of them.
public export
record BranchDesc where
  constructor MkBranchDesc
  tuples : TuplesDesc
  ||| A set.
  guards : List ExprDesc

||| What a change writes: a relation, or a den root's request (its request relation) or one of its request sequences,
||| each named by the root itself; den's expansion resolves every request target to its relation, so the engine
||| reads only TargetRelation.
public export
data ChangeTarget : Type where
  TargetRelation : (name : Name) -> ChangeTarget
  TargetRequest : (root : Name) -> ChangeTarget
  TargetRequestSequence : (root : Name) -> (field : Name) -> ChangeTarget

||| One change of a stratum: one statement of `op` on `target` over the union of its branches' tuples, each branch
||| guarded by its own guards.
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
public export
record ChangeDesc where
  constructor MkChange
  op : ChangeOp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  relation : Name
  tuples : TuplesDesc
  ||| A set.
  guards : List ExprDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  target : ChangeTarget
  ||| A set.
  branches : NonEmpty BranchDesc

||| A change of one branch of a relation.
public export
oneBranch : ChangeOp -> Name -> TuplesDesc -> List ExprDesc -> ChangeDesc
oneBranch o r t gs = MkChange o (TargetRelation r) (MkNonEmpty (MkBranchDesc t gs) [])

||| A let: a relation, named, evaluated once at its stratum's start, read by name after it.
public export
record LetDesc where
  constructor MkLetDesc
  name : Name
  body : RelationExprDesc

||| A stratum: its lets in order, then its changes, each reading the state the strata before it left.
public export
record StratumDesc where
  constructor MkStratumDesc
  ||| A sequence.
  lets : List LetDesc
  ||| A set.
  changes : NonEmpty ChangeDesc

||| One stratum of `changes` and no let: a program written as one transition.
public export
oneStratum : NonEmpty ChangeDesc -> NonEmpty StratumDesc
oneStratum cs = MkNonEmpty (MkStratumDesc [] cs) []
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

public export
record ReadBackDesc where
  constructor MkReadBack
  name : Name
  body : RelationExprDesc

public export
data ProgramMode = ModeCall | ModeLoad

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
programModeText : ProgramMode -> String
programModeText ModeCall = "call"
programModeText ModeLoad = "load"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A key or inclusion constraint the program's changes may raise, answered as the named success arm beside the
||| call's refusals (every other constraint it can raise stays a refusal).
public export
record ExpectedDesc where
  constructor MkExpected
  constraint : Name
  arm : Name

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
||| One arm of an update program's outcome: its name, and its body, read in the call's final state, of at most one tuple.
public export
record OutcomeArmDesc where
  constructor MkOutcomeArm
  arm : Name
  body : RelationExprDesc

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
public export
record UpdateProgramDesc where
  constructor MkUpdateProgram
  name : Name
  mode : ProgramMode
  ||| A set.
  params : List ParamDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A set.
  changes : NonEmpty ChangeDesc
=======
  ||| A sequence, run in order.
  strata : NonEmpty StratumDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A sequence, run in order.
  strata : NonEmpty StratumDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A sequence, run in order.
  strata : NonEmpty StratumDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A sequence, run in order.
  strata : NonEmpty StratumDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A set.
  reads : List ReadBackDesc
  ||| A set (no two of one arm or one constraint: the checker's).
  expected : List ExpectedDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| A set of predicates every call must meet before any statement runs, else the call is refused (NotPermitted):
  ||| each reads the caller's claims and literals alone (none: every caller its principals grant may call).
  gates : List ExprDesc
  ||| A set: the relations the program reads whole (QueryDesc.scans), in any of its terms or its laws.
  scans : List Name
=======
  ||| A set of predicates every call must meet before any statement runs, else the call is refused (NotPermitted):
  ||| each reads the caller's claims and literals alone (none: every caller its principals grant may call).
  gates : List ExprDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A set of predicates every call must meet before any statement runs, else the call is refused (NotPermitted):
  ||| each reads the caller's claims and literals alone (none: every caller its principals grant may call).
  gates : List ExprDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A set of predicates every call must meet before any statement runs, else the call is refused (NotPermitted):
  ||| each reads the caller's claims and literals alone (none: every caller its principals grant may call).
  gates : List ExprDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A sequence: the call's outcome, the first arm whose body yields a tuple in the call's final state, the last arm's
  ||| body total; none for a program whose result is its commit and read-backs alone.
  outcome : List OutcomeArmDesc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| An update program of one stratum of `changes`, no let and no declared scan.
public export
oneStratumProgram : Name -> ProgramMode -> List ParamDesc -> NonEmpty ChangeDesc -> List ReadBackDesc -> List ExpectedDesc
                    -> List ExprDesc -> UpdateProgramDesc
oneStratumProgram n m ps cs rs es gs = MkUpdateProgram n m ps (oneStratum cs) rs es gs [] []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An update program of one stratum of `changes`, no let.
public export
oneStratumProgram : Name -> ProgramMode -> List ParamDesc -> NonEmpty ChangeDesc -> List ReadBackDesc -> List ExpectedDesc
                    -> List ExprDesc -> UpdateProgramDesc
oneStratumProgram n m ps cs rs es gs = MkUpdateProgram n m ps (oneStratum cs) rs es gs []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- 2.8 Access
------------------------------------------------------------------------------------------------------------------------

public export
data TokenAtDesc = AtPayload | AtClaim Name

public export
data ClaimsSourceDesc = SourceToken TokenAtDesc | SourceAttested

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
||| One arm of a claims sum: its name and the attributes it carries (a set, each one of the declaration's).
public export
record ClaimArmDesc where
  constructor MkClaimArm
  name : Name
  attributes : NonEmpty Name

||| How a token's claims hold the declaration's attributes: every one (a product), or exactly one arm's, the first in
||| the sequence whose every attribute decodes (a closed sum the decoder decides once per call).
public export
data ClaimsShapeDesc = ClaimsProduct | ClaimsSum (NonEmpty ClaimArmDesc)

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
public export
record ClaimsDesc where
  constructor MkClaims
  name : Name
  ||| A set.
  attributes : NonEmpty AttributeDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  shape : ClaimsShapeDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  shape : ClaimsShapeDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  shape : ClaimsShapeDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  shape : ClaimsShapeDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  source : ClaimsSourceDesc

||| The tuples a policy admits: every one, or those meeting a predicate (leaves: `field`, `claim`; joins by semijoins).
public export
data PolicyTuplesDesc = PolicyAll | PolicyWhere ExprDesc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
||| A policy: the rows of one relation one principal reaches. It states rows alone: which operations and attributes the
||| principal's roles hold on them is derived from the programs its logins serve.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| A policy: the rows of one relation one principal reaches. It states rows alone: which operations and attributes the
||| principal's roles hold on them is derived from the programs its logins serve.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A policy: the rows of one relation one principal reaches. It states rows alone: which operations and attributes the
||| principal's roles hold on them is derived from the programs its logins serve.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A policy: the rows of one relation one principal reaches. It states rows alone: which operations and attributes the
||| principal's roles hold on them is derived from the programs its logins serve.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record PolicyDesc where
  constructor MkPolicy
  principal : Name
  relation : Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  rule : PolicyRuleDesc
=======
  rows : PolicyTuplesDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  rows : PolicyTuplesDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  rows : PolicyTuplesDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  rows : PolicyTuplesDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data ReleaseKind = ReleaseGuarded | ReleaseInteractive

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
releaseKindText : ReleaseKind -> String
releaseKindText ReleaseGuarded = "guarded"
releaseKindText ReleaseInteractive = "interactive"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A derived relation a principal may read beyond its policies' views.
public export
record ReleaseDesc where
  constructor MkRelease
  relation : Name
  kind : ReleaseKind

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
||| A scope rule of a principal: every base relation with an attribute of the refinement `refinement` is reached only in
||| its rows whose every such attribute equals the claim `claims.attribute` (or the value a mapping relation gives
||| for it). The refinement is nominal: the rule keys on the declared type, never on an attribute's name.
||| How a scope's claim reaches its refinement's values: the claim is the value itself, or a mapping relation gives it,
||| `target` of the one row whose `source` (the mapping's key) equals the claim.
public export
data ScopeThroughDesc = ThroughClaim | ThroughMapping Name Name Name

public export
record ScopeDesc where
  constructor MkScope
  refinement : Name
  claims : Name
  attribute : Name
  through : ScopeThroughDesc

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
public export
record PrincipalDesc where
  constructor MkPrincipal
  name : Name
  ||| The claims declarations it reads, each by its own source (a set; none for an anonymous principal).
  claims : List Name
  ||| A set (queries and relations).
  reads : List Name
  ||| A set (update programs).
  updates : List Name
  ||| A set.
  releases : List ReleaseDesc
  ||| The relations its policies read outside its own read policies (a set).
  hiddenReads : List Name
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
  ||| The root kinds whose request it may write, each by name (a set): den resolves each to the one flow of its layer
  ||| declaring that root and grants the principal that root's request program and relation.
  requests : List Name
  ||| Its scope rules (a set; at most one a refinement).
  scopes : List ScopeDesc
  ||| The layers it opens (a set): a relation of one its programs touch, no scope rule or policy of it covering, is
  ||| reached at every tuple.
  opens : List Name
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

public export
record LoginRoleDesc where
  constructor MkLoginRole
  name : Name
  ||| A set.
  principals : NonEmpty Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  connections : SafeInt
  slaMillis : SafeInt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  connections : PositiveInt
  slaMillis : PositiveInt

||| A psql login: a login role a person (or an MCP endpoint's SQL tool) reads through, holding the reads of its
||| principals (a set), and the most sessions it may open at once (its role's CONNECTION LIMIT).
public export
record PsqlLoginDesc where
  constructor MkPsqlLogin
  name : Name
  ||| A set.
  principals : NonEmpty Name
  connections : PositiveInt

||| A consumer a publication is offered to: an installation's root and one of its principals.
public export
record RecipientDesc where
  constructor MkRecipient
  installation : Name
  principal : Name

||| A publication: a projection of one of this installation's relations (`attributes`, a set holding one of its keys)
||| offered to its recipients (a set).
public export
record PublicationDesc where
  constructor MkPublication
  name : Name
  relation : Name
  ||| A set.
  attributes : NonEmpty Name
  ||| A set.
  recipients : NonEmpty RecipientDesc

||| A watch: a declared query its readers re-read at most every freshnessMillis milliseconds (a positive count).
public export
record WatchDesc where
  constructor MkWatch
  name : Name
  query : Name
  freshnessMillis : SafeInt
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

------------------------------------------------------------------------------------------------------------------------
-- 2.9 Endpoints
------------------------------------------------------------------------------------------------------------------------

public export
data Visibility = VisibleModel | VisibleApp | VisibleBoth

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
visibilityText : Visibility -> String
visibilityText VisibleModel = "model"
visibilityText VisibleApp = "app"
visibilityText VisibleBoth = "both"

public export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
borderText : Border -> String
borderText BorderPrefers = "prefers"
borderText BorderNone = "none"

public export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data McpResourceDesc : Type where
  ResourceText : (name : Name) -> (text : String) -> McpResourceDesc
  ||| An MCP App view (SEP-1865).
  ResourceApp : (name : Name) -> (html : String) -> (csp : CspDesc) -> (border : Border) -> McpResourceDesc

||| What an MCP endpoint's apps may call: programs that read, or programs that read and update too.
public export
data Apps = AppsReads | AppsReadsAndWrites

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
appsText : Apps -> String
appsText AppsReads = "reads"
appsText AppsReadsAndWrites = "readsAndWrites"

public export
data Method = MethodGet | MethodPost

public export
methodText : Method -> String
methodText MethodGet = "GET"
methodText MethodPost = "POST"

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Method = MethodGet | MethodPost

||| A segment of a route's path: a literal text (a non-empty name; describing refuses one holding `/`), or a scalar
||| parameter of the route's program, by its name.
public export
data PathSegmentDesc : Type where
  PathLiteral : (text : Name) -> PathSegmentDesc
  PathParam : (name : Name) -> PathSegmentDesc

||| An HTTP route: its method, its path (its segments in order), and the program it calls. A GET binds every parameter
||| of its program by its path, each a segment exactly once; a POST binds by its path the parameters it names and the
||| rest by its body.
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
public export
record RouteDesc where
  constructor MkRoute
  method : Method
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  path : String
  program : Name

public export
data EndpointDesc : Type where
  ||| `tools` and `resources` sets.
  EndpointMcp : (name : Name) -> (title : String) -> (loginRole : Name) -> (principal : Name) -> (description : String) -> (apps : Apps)
             -> (tools : NonEmpty ToolDesc) -> (resources : List McpResourceDesc) -> EndpointDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A sequence.
  path : NonEmpty PathSegmentDesc
  program : Name

||| An MCP endpoint's read-only SQL tool, named by its psql login `login` (a login that is a member of no role, so SET
||| ROLE and RESET ROLE reach no grant it lacks): an agent's statements, each opened as a NO SCROLL cursor in a READ ONLY
||| transaction under that login, its answer the rows that fit `budget` characters of their JSON texts and a count of
||| the rest. What it reads is its login's principals' reads, which its tool description lists, so nothing else is said.
||| Before any statement is opened, `audit` (an update program of the endpoint's principal, its one parameter a relation
||| of one text attribute) is committed with the call's statements under the caller's claims; an audit refused reads
||| nothing.
public export
record SqlToolDesc where
  constructor MkSqlTool
  login : Name
  budget : PositiveInt
  audit : Name

public export
data EndpointDesc : Type where
  ||| `tools`, `sqlTools` and `resources` sets. A door names no login of its own: each tool runs on every login whose
  ||| principal serves its program, the call's claims choosing one (Check.Access).
  EndpointMcp : (name : Name) -> (title : String) -> (description : String) -> (apps : Apps)
             -> (tools : NonEmpty ToolDesc) -> (sqlTools : List SqlToolDesc) -> (resources : List McpResourceDesc) -> EndpointDesc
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Resolution = ResolutionMillis | ResolutionMicros

public export
resolutionText : Resolution -> String
resolutionText ResolutionMillis = "millis"
resolutionText ResolutionMicros = "micros"

public export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record ClockEntryDesc where
  constructor MkClockEntry
  param : Name
  resolution : Resolution

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
public export
data CommitDesc : Type where
  CommitNothing : CommitDesc
  ||| An update program of the writer; `clock` a set.
  CommitThrough : (updateProgram : Name) -> (clock : List ClockEntryDesc) -> CommitDesc

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| The end of a kind a commit's met expected conflict maps to: the kind's done end (den's own, written in its next
||| transaction, without the app's rows), or its typed fail end, the handler naming the failure.
public export
data ConflictEnd = ConflictDone | ConflictFailed

||| One expected conflict of a commit's update program (its arm, by name) and the end it maps to.
public export
record ConflictDesc where
  constructor MkConflict
  arm : Name
  end : ConflictEnd

public export
data CommitDesc : Type where
  CommitNothing : CommitDesc
  ||| An update program of the writer; `clock` a set; `conflicts` a set, each arm of the program's expected conflicts
  ||| once.
  CommitThrough : (updateProgram : Name) -> (clock : List ClockEntryDesc) -> (conflicts : List ConflictDesc) -> CommitDesc

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A relation parameter of a task read's query bound to the rows of a sequence attribute of the task's input: one row per
||| element, each attribute of the parameter's heading by a term of `tuple` (leaves: `element`, `elementAttribute`, `input`,
||| literals, catalogue calls).
public export
record FlowRowsDesc where
  constructor MkFlowRows
  param : Name
  sequence : Name
  ||| A set: one argument per attribute of the parameter's heading.
  tuple : NonEmpty ArgumentDesc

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
public export
record FlowReadDesc where
  constructor MkFlowRead
  name : Name
  query : Name
  ||| A set (leaves: `input`).
  bind : List ArgumentDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

public export
record AwaitDesc where
  constructor MkAwait
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A set: each relation parameter of `query` bound once.
  rows : List FlowRowsDesc

||| A row of `relation` at the key the task's input binds: a task awaits one, or its input is founded on one.
public export
record KeyedRowDesc where
  constructor MkKeyedRow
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  awaits : List AwaitDesc
=======
  awaits : List KeyedRowDesc
  ||| A set: the rows its input is included in (an inclusion constraint of the input relation each).
  founded : List KeyedRowDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  awaits : List KeyedRowDesc
  ||| A set: the rows its input is included in (an inclusion constraint of the input relation each).
  founded : List KeyedRowDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  awaits : List KeyedRowDesc
  ||| A set: the rows its input is included in (an inclusion constraint of the input relation each).
  founded : List KeyedRowDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  awaits : List KeyedRowDesc
  ||| A set: the rows its input is included in (an inclusion constraint of the input relation each).
  founded : List KeyedRowDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
spawnOfText : SpawnOf -> String
spawnOfText OfInput = "input"
spawnOfText OfOutput = "output"

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  TriggerOperator : TriggerDesc
  TriggerApp : TriggerDesc
=======
  ||| Requested by a write of its request relation: through den's request program, or an app program writing the
  ||| relation, its principals those holding such a program.
  TriggerCommanded : TriggerDesc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| Requested by a write of its request relation: through den's request program, or an app program writing the
  ||| relation, its principals those holding such a program.
  TriggerCommanded : TriggerDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| Requested by a write of its request relation: through den's request program, or an app program writing the
  ||| relation, its principals those holding such a program.
  TriggerCommanded : TriggerDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| Requested by a write of its request relation: through den's request program, or an app program writing the
  ||| relation, its principals those holding such a program.
  TriggerCommanded : TriggerDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
data RootSourceDesc : Type where
  RootGiven : RootSourceDesc
  ||| `key` a set.
  RootDerived : (key : NonEmpty FlowAttributeDesc) -> (query : Name) -> RootSourceDesc

public export
data Contended = ContendedSkip | ContendedWait

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
contendedText : Contended -> String
contendedText ContendedSkip = "skip"
contendedText ContendedWait = "wait"

public export
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
public export
record SchemaDesc where
  constructor MkSchema
  name : Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  bases : List Name
=======
  bases : NameSet
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  bases : NameSet
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  bases : NameSet
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  bases : NameSet
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  updatePrograms : List UpdateProgramDesc
  principals : List PrincipalDesc
  loginRoles : List LoginRoleDesc
  endpoints : List EndpointDesc
  flows : List FlowDesc

||| The schema description: the root layer's name and every layer it reaches, each after its bases, the root last.
public export
record SemanticDesc where
  constructor MkSemanticDesc
  root : Name
  schemas : NonEmpty SchemaDesc
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  snapshots : List SnapshotDesc
  updatePrograms : List UpdateProgramDesc
  principals : List PrincipalDesc
  loginRoles : List LoginRoleDesc
  psqlLogins : List PsqlLoginDesc
  publications : List PublicationDesc
  endpoints : List EndpointDesc
  flows : List FlowDesc
  watches : List WatchDesc

||| A layer of a stack of `n` layers below it: its schema and its bases, each a Fin into the layers before it, so no layer
||| reaches itself (a cycle is unwritable).
public export
record StackedLayer (n : Nat) where
  constructor MkStackedLayer
  schema : SchemaDesc
  bases : List (Fin n)

||| Layers bottom first, each after the layers its bases name.
public export
data Stack : Nat -> Type where
  Lin : Stack Z
  (:<) : Stack n -> StackedLayer n -> Stack (S n)

||| The top layer when it is the one named (`here`), else the layer below it found.
public export
namedAt : {m : Nat} -> (here : Bool) -> Lookup (Fin m) -> Lookup (Fin (S m))
namedAt True _ = Found last
namedAt False below = mapLookup weaken below

||| The layer of a stack whose name is `n`.
public export
nameIndex : {m : Nat} -> Stack m -> Name -> Lookup (Fin m)
nameIndex Lin _ = Missing
nameIndex (st :< l) n = namedAt (l.schema.name == n) (nameIndex st n)

||| What a stack's soundness reads of a layer: its position, its name, its bases' names and their positions. Nothing else
||| of a layer decides whether layers make a stack, so two stacks of layers alike in these are alike in it.
public export
record LayerEntry where
  constructor MkLayerEntry
  position : Nat
  name : Name
  baseNames : List Name
  bases : List Nat

||| A stack's layers, bottom first, as their entries.
public export
entries : {m : Nat} -> Stack m -> List LayerEntry -> List LayerEntry
entries Lin acc = acc
entries {m = S k} (st :< l) acc = entries st (MkLayerEntry k l.schema.name l.schema.bases.names (map finToNat l.bases) :: acc)

||| Why layers make no stack, each at its layer's position as built (`base` the base's position in its layer's bases).
public export
data LayerFault : Type where
  ||| A second layer of a name.
  LayerRepeated : (layer : Nat) -> Name -> LayerFault
  ||| A base naming no layer before its own (none at all, or one on a cycle).
  BaseNotEarlier : (layer : Nat) -> (base : Nat) -> Name -> LayerFault
  ||| A layer the root (the last layer) does not reach.
  LayerUnreached : (layer : Nat) -> Name -> LayerFault
  ||| Layers in another order than their one order: each after its bases, the least name first among those that may
  ||| come next.
  LayersOutOfOrder : LayerFault
  ||| A layer whose bases are not the layers their names name (a stack built by hand).
  BasesMisnamed : LayerFault

||| The first base of a layer naming no layer of a stack, or the bases' positions in it.
public export
resolveBases : {m : Nat} -> Stack m -> (layer : Nat) -> Nat -> List Name -> Either LayerFault (List (Fin m))
resolveBases _ _ _ [] = Right []
resolveBases st i b (n :: ns) = case nameIndex st n of
  Found f => map (f ::) (resolveBases st i (S b) ns)
  Missing => Left (BaseNotEarlier i b n)

||| Whether every layer of a stack is reached from its top: one pass from the top down, each reached layer's bases
||| marked reached (they stand below it), the first layer unreached refused.
public export
unreached : List LayerEntry -> List Nat -> Lookup LayerFault
unreached [] _ = Missing
unreached (MkLayerEntry i n _ bs :: rest) seen = if elem i seen then unreached rest (bs ++ seen) else Found (LayerUnreached i n)

||| Whether layers are in their one order: each layer the least name among the layers at or after it whose bases all
||| stand before it.
public export
inStackOrder : List LayerEntry -> Bool
inStackOrder [] = True
inStackOrder (MkLayerEntry k n _ _ :: rest) = andB (all (\e => not (all (< k) e.bases) || compare n.text e.name.text == LT) rest) (inStackOrder rest)

||| The lowest layer naming a layer below it, by its position: each layer compared with the layers below it alone.
public export
repeatedIn : {m : Nat} -> Stack m -> Lookup LayerFault
repeatedIn Lin = Missing
repeatedIn {m = S k} (st :< l) = case repeatedIn st of
  Found f => Found f
  Missing => case nameIndex st l.schema.name of
    Found _ => Found (LayerRepeated k l.schema.name)
    Missing => Missing

||| The positions in a stack of the layers names name.
public export
baseIndices : {m : Nat} -> Stack m -> List Name -> List (Lookup Nat)
baseIndices _ [] = []
baseIndices st (n :: ns) = mapLookup finToNat (nameIndex st n) :: baseIndices st ns

||| Each layer's bases are the layers its names name.
public export
basesAgree : {m : Nat} -> Stack m -> List LayerEntry -> Bool
basesAgree _ [] = True
basesAgree st (MkLayerEntry _ _ ns bs :: rest) = andB (baseIndices st ns == map Found bs) (basesAgree st rest)

||| The first fault of these, in this order: a repeated name, bases misnamed, a layer unreached from the top (`top` its
||| position), layers out of their one order.
public export
faultOf : Lookup LayerFault -> Bool -> List LayerEntry -> Nat -> Lookup LayerFault
faultOf (Found f) _ _ _ = Found f
faultOf Missing False _ _ = Found BasesMisnamed
faultOf Missing True es top = case unreached (reverse es) [top] of
  Found f => Found f
  Missing => if inStackOrder es then Missing else Found LayersOutOfOrder

||| The first fault of a stack whose top is its root: a repeated name, bases not the layers their names name, a layer
||| the root does not reach, layers out of their one order; Missing for a stack of none.
public export
firstLayerFault : {n : Nat} -> Stack (S n) -> Lookup LayerFault
firstLayerFault st = faultOf (repeatedIn st) (basesAgree st (entries st [])) (entries st []) n

||| A layer named twice among layers as built, at the second's position.
public export
repeatedName : Nat -> List Name -> List SchemaDesc -> Lookup LayerFault
repeatedName _ _ [] = Missing
repeatedName i seen (s :: rest) = if elem s.name seen then Found (LayerRepeated i s.name) else repeatedName (S i) (s.name :: seen) rest

||| The least-named pending layer whose bases all stand in the stack, with their positions there; else the first pending
||| layer's base that names no stacked layer.
public export
leastReady : {m : Nat} -> Stack m -> Nat -> Vect (S k) SchemaDesc -> Either LayerFault (Fin (S k), SchemaDesc, List (Fin m))
leastReady st i [s] = map (\bs => (FZ, s, bs)) (resolveBases st i 0 s.bases.names)
leastReady st i (s :: t :: rest) = case (resolveBases st i 0 s.bases.names, leastReady st (S i) (t :: rest)) of
  (Left f, Left _) => Left f
  (Left _, Right (j, u, bs)) => Right (FS j, u, bs)
  (Right bs, Left _) => Right (FZ, s, bs)
  (Right bs, Right (j, u, bs')) => if compare u.name.text s.name.text == LT then Right (FS j, u, bs') else Right (FZ, s, bs)

||| Layers stacked in their one order (Kahn's: the least name first among the layers whose bases are stacked): one
||| stacked per step, structural on the pending layers.
public export
stackFrom : {m : Nat} -> (k : Nat) -> Vect k SchemaDesc -> Stack (S m) -> Either LayerFault (n ** Stack (S n))
stackFrom Z [] st = Right (_ ** st)
stackFrom (S k) pending st = case leastReady st 0 pending of
  Left f => Left f
  Right (i, s, bs) => stackFrom k (deleteAt i pending) (st :< MkStackedLayer s bs)

||| Layers stacked in the order given above a stack, each base naming a layer before it: the first repeated name or
||| base naming no earlier layer refused at its position.
public export
stackOnto : {m : Nat} -> Stack (S m) -> Nat -> List SchemaDesc -> Either LayerFault (n ** Stack (S n))
stackOnto st _ [] = Right (_ ** st)
stackOnto st i (s :: rest) = case nameIndex st s.name of
  Found _ => Left (LayerRepeated i s.name)
  Missing => case resolveBases st i 0 s.bases.names of
    Left f => Left f
    Right bs => stackOnto (st :< MkStackedLayer s bs) (S i) rest

||| Layers stacked in the order given (the reader's): the first's bases must be none.
public export
stackInOrder : NonEmpty SchemaDesc -> Either LayerFault (n ** Stack (S n))
stackInOrder (MkNonEmpty s ss) = case resolveBases Lin 0 0 s.bases.names of
  Left f => Left f
  Right bs => stackOnto (Lin :< MkStackedLayer s bs) 1 ss

||| A stack's layers, bottom first, above `acc`.
public export
layersAbove : Stack m -> SchemaDesc -> List SchemaDesc -> NonEmpty SchemaDesc
layersAbove Lin x acc = MkNonEmpty x acc
layersAbove (st :< l) x acc = layersAbove st l.schema (x :: acc)

||| A stack's layers, bottom first.
public export
itemsOf : Stack (S n) -> NonEmpty SchemaDesc
itemsOf (st :< top) = layersAbove st top.schema []

||| A stack's layers, bottom first, as a list.
public export
stackItems : Stack m -> List SchemaDesc
stackItems Lin = []
stackItems (st :< l) = stackItems st ++ [l.schema]

export
0 aboveItems : (st : Stack m) -> (x : SchemaDesc) -> (acc : List SchemaDesc) -> neToList (layersAbove st x acc) = stackItems st ++ (x :: acc)
aboveItems Lin x acc = Refl
aboveItems (st :< l) x acc = rewrite aboveItems st l.schema (x :: acc) in appendAssociative (stackItems st) [l.schema] (x :: acc)

export
0 itemsList : (st : Stack (S n)) -> neToList (itemsOf st) = stackItems st
itemsList (st :< top) = aboveItems st top.schema []

||| Layers stacked onto a stack are its layers, then them.
export
0 ontoItems : (st : Stack (S m)) -> (i : Nat) -> (ss : List SchemaDesc) -> (n : Nat) -> (st' : Stack (S n))
           -> stackOnto st i ss = Right (n ** st') -> stackItems st' = stackItems st ++ ss
ontoItems st i [] _ _ Refl = sym (appendNilRightNeutral (stackItems st))
ontoItems st i (s :: rest) n st' prf with (nameIndex st s.name)
  ontoItems st i (s :: rest) n st' prf | Found _ = absurd prf
  ontoItems st i (s :: rest) n st' prf | Missing with (resolveBases st i 0 s.bases.names)
    ontoItems st i (s :: rest) n st' prf | Missing | Left _ = absurd prf
    ontoItems st i (s :: rest) n st' prf | Missing | Right bs =
      rewrite ontoItems (st :< MkStackedLayer s bs) (S i) rest n st' prf in sym (appendAssociative (stackItems st) [s] rest)

||| Layers stacked in the order given are the stack's layers.
export
0 inOrderItems : (ss : NonEmpty SchemaDesc) -> (n : Nat) -> (st : Stack (S n)) -> stackInOrder ss = Right (n ** st) -> stackItems st = neToList ss
inOrderItems (MkNonEmpty s ss) n st prf with (resolveBases Lin 0 0 s.bases.names)
  inOrderItems (MkNonEmpty s ss) n st prf | Left _ = absurd prf
  inOrderItems (MkNonEmpty s ss) n st prf | Right bs = ontoItems (Lin :< MkStackedLayer s bs) 1 ss n st prf

export
0 neListEq : (a, b : Base.Prelude.NonEmpty x) -> neToList a = neToList b -> a = b
neListEq (MkNonEmpty y ys) (MkNonEmpty y ys) Refl = Refl

||| A stack read from layers in the order given restacks from its own layers to itself.
export
0 restackOf : (ss : NonEmpty SchemaDesc) -> (n : Nat) -> (st : Stack (S n)) -> stackInOrder ss = Right (n ** st)
           -> stackInOrder (itemsOf st) = Right (n ** st)
restackOf ss n st e = rewrite neListEq (itemsOf st) ss (trans (itemsList st) (inOrderItems ss n st e)) in e

||| The schema description: its layers, each after its bases, the root the last, every layer reached from the root,
||| the names distinct and the layers in their one order (each after its bases, the least name first among those that
||| may come next). Its stack is the one its own layers stack to, read in order (`restacks`), so the layers alone
||| determine it, as the wire holds them. Built by `stackLayers` (or the reader); read by `layerList` and `rootLayer`.
public export
data SemanticDesc : Type where
  MkSemanticDesc : {below : Nat} -> (layers : Stack (S below)) -> (0 restacks : stackInOrder (itemsOf layers) = Right (below ** layers))
                -> (0 sound : firstLayerFault layers = Missing) -> SemanticDesc

||| The description's layers, each after its bases, the root last.
public export
layerList : SemanticDesc -> NonEmpty SchemaDesc
layerList (MkSemanticDesc (st :< top) _ _) = layersAbove st top.schema []

||| The description's root layer: the last.
public export
rootLayer : SemanticDesc -> SchemaDesc
rootLayer (MkSemanticDesc (_ :< top) _ _) = top.schema

||| The description of one layer of no base.
public export
oneLayer : (s : SchemaDesc) -> {auto 0 noBase : s.bases.names = []} -> SemanticDesc
oneLayer s = MkSemanticDesc (Lin :< MkStackedLayer s []) (rewrite noBase in Refl) (rewrite noBase in Refl)

||| A stack whose top is its root, sealed as a description when its first fault is none.
public export
sealedWith : {n : Nat} -> (st : Stack (S n)) -> (r : Lookup LayerFault) -> firstLayerFault st = r
          -> (0 restacks : stackInOrder (itemsOf st) = Right (n ** st)) -> Either LayerFault SemanticDesc
sealedWith st Missing p restacks = Right (MkSemanticDesc st restacks p)
sealedWith st (Found f) _ _ = Left f

||| Layers stacked in the order given, sealed: the stack they read to, so the one its own layers restack to.
public export
restacked : NonEmpty SchemaDesc -> Either LayerFault SemanticDesc
restacked ss with (stackInOrder ss) proof e
  restacked ss | Left f = Left f
  restacked ss | Right (n ** st) = sealedWith st (firstLayerFault st) Refl (restackOf ss n st e)

||| The description of layers given in any order: stacked in their one order (Kahn's, below), each after its bases, the
||| root the last, then read back in that order (restacked); refused at a repeated name, a base naming no layer (or one
||| on a cycle), or a layer the root does not reach.
public export
stackLayers : NonEmpty SchemaDesc -> Either LayerFault SemanticDesc
stackLayers (MkNonEmpty s ss) = case repeatedName 0 [] (s :: ss) of
  Found f => Left f
  Missing => case leastReady Lin 0 (fromList (s :: ss)) of
    Left f => Left f
    Right (i, first, bs) => case stackFrom (length ss) (deleteAt i (fromList (s :: ss))) (Lin :< MkStackedLayer first bs) of
      Left f => Left f
      Right (n ** st) => restacked (itemsOf st)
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

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input and its sidecars (never hashed)
------------------------------------------------------------------------------------------------------------------------

public export
formatName : String
formatName = "grizzle.desc"

public export
formatVersion : Integer
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
formatVersion = 3
=======
formatVersion = 42
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
formatVersion = 43
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
formatVersion = 43
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
formatVersion = 44
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| The kinds the emit map names, in desc.ts's order.
public export
exportKinds : List DeclKind
exportKinds =
  [ DeclSchema, DeclRefinement, DeclEnumeration, DeclSum, DeclRelation, DeclLockGroup, DeclFunction, DeclClaims
  , DeclQuery, DeclUpdateProgram, DeclPrincipal, DeclLoginRole, DeclEndpoint, DeclFlow ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isExportKind DeclPsqlLogin = False
isExportKind DeclWatch = False
isExportKind DeclPublication = False
isExportKind DeclSnapshot = True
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
declKindText DeclPsqlLogin = "psqlLogin"
declKindText DeclWatch = "watch"
declKindText DeclPublication = "publication"
declKindText DeclSnapshot = "snapshot"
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

||| One installation's compile input: the description, alone hashed, and its two sidecars.
public export
record CompileInput where
  constructor MkCompileInput
  description : SemanticDesc
  spans : SpanTable
  emit : EmitMap
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Where one node was built, in a description of `nodes` nodes and a span table of `files` files: the node's preorder
||| index, below `nodes`, its file's, below `files`, and a 1-based line and column. Each index is a count of the format
||| (a SafeNat), so every span written is read: an index the writer writes is never outside the reader's safe range.
public export
record NodeSpan (nodes : Nat) (files : Nat) where
  constructor MkNodeSpan
  node : SafeNat
  0 nodeBelow : (node.value < nodes) = True
  file : SafeNat
  0 fileBelow : (file.value < files) = True
  line : PositiveInt
  column : PositiveInt

||| A span from its indices, when each is below its bound.
public export
mkNodeSpan : {nodes, files : Nat} -> (node, file : SafeNat) -> PositiveInt -> PositiveInt -> Lookup (NodeSpan nodes files)
mkNodeSpan node file line column = case (checkBool (node.value < nodes), checkBool (file.value < files)) of
  (IsTrue nb, IsTrue fb) => Found (MkNodeSpan node nb file fb line column)
  _ => Missing

||| Whether spans ascend strictly by node, after the node `previous`.
public export
spansAscend : Lookup Nat -> List (NodeSpan n f) -> Bool
spansAscend _ [] = True
spansAscend Missing (s :: rest) = spansAscend (Found s.node.value) rest
spansAscend (Found p) (s :: rest) = if p < s.node.value then spansAscend (Found s.node.value) rest else False

||| The files of a span table as their set writes them.
public export
fileNodes : List ProjectPath -> List Json
fileNodes [] = []
fileNodes (f :: fs) = JString f.text :: fileNodes fs

||| Where a description of `nodes` nodes was written: its files (a set, held in its one order: ascending by their
||| canonical texts, each once) and its spans (a sequence, ascending by node, each node once), each span naming a node
||| of the description and a file of `files`.
public export
record SpanTable (nodes : Nat) where
  constructor MkSpanTable
  files : List ProjectPath
  spans : List (NodeSpan nodes (length files))
  0 filesInOrder : ascendingFrom AtFirst (fileNodes files) = True
  0 spansInOrder : spansAscend Missing spans = True

||| A span table of no file and no span, for a description of any count of nodes.
public export
noSpans : SpanTable nodes
noSpans = MkSpanTable [] [] Refl Refl

||| A span table from its files and spans, as a builder states them: refused when the files are not in their one order
||| (ascending by canonical text, each once) or the spans do not ascend by node.
public export
data SpanTableCheck : Nat -> Type where
  IsSpanTable : SpanTable n -> SpanTableCheck n
  FilesOutOfOrder : SpanTableCheck n
  SpansOutOfOrder : SpanTableCheck n

public export
mkSpanTable : (files : List ProjectPath) -> List (NodeSpan n (length files)) -> SpanTableCheck n
mkSpanTable files spans = case (checkBool (ascendingFrom AtFirst (fileNodes files)), checkBool (spansAscend Missing spans)) of
  (IsTrue fo, IsTrue so) => IsSpanTable (MkSpanTable files spans fo so)
  (IsFalse _, _) => FilesOutOfOrder
  (_, IsFalse _) => SpansOutOfOrder

||| A span table's spans for a description of `m` nodes, when each span's node is below `m` (a table carried to a
||| description written alike, whose count its type does not show).
public export
spansWithin : {m : Nat} -> SpanTable n -> Lookup (SpanTable m)
spansWithin (MkSpanTable files spans _ _) = case respan spans of
    Found spans' => case mkSpanTable files spans' of
      IsSpanTable t => Found t
      _ => Missing
    Missing => Missing
  where
    respan : List (NodeSpan n (length files)) -> Lookup (List (NodeSpan m (length files)))
    respan [] = Found []
    respan (s :: ss) = case (mkNodeSpan {nodes = m} {files = length files} s.node s.file s.line s.column, respan ss) of
      (Found x, Found xs) => Found (x :: xs)
      _ => Missing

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
