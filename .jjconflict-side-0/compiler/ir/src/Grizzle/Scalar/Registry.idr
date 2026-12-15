module Grizzle.Scalar.Registry

import Data.Vect
import Data.List1
import Data.String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.PgAxiom
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Schema.Names
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.PgAxiom
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Scalar.Send
import Grizzle.Scalar.Image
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

%default total

-- The closed catalogue of scalar functions an expression may apply, one constructor per (function, argument type),
-- so every function's signature, preconditions, volatility and algebra are a table lookup. The categories follow
-- the schema description's `compute` functions and `compare` operators; the logical
-- connectives are the logical IR's own (n-ary and, or, not) and have no entry here. A refinement type's values are
-- its base type's: the checker resolves a refinement to its base before it picks a function, so no function here is
-- applied at a refinement type (`fnDefined` answers False for one).

------------------------------------------------------------------------------------------------------------------------
-- Categories

||| A comparison operator.
public export
data CmpOp = CmpEq | CmpNe | CmpLt | CmpLe | CmpGt | CmpGe

||| Arithmetic, at one argument type, where PostgreSQL 19 defines it (`fnDefined`).
public export
data ArithOp
  = Add | Sub | Mul | Div | Mod | Neg | Quot | Abs | Sign | Round | Trunc | Ceil | Floor | Gcd | Lcm | Power | Sqrt
  | WidthBucket | MinScale

||| Text functions. Every text value grizzle holds is NFC (refused otherwise at the boundary and by the domain CHECK).
public export
data TextOp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  = CharLength | OctetLength | Utf16Length | Concat | StartsWith | EndsWith | Contains | Matches | Translate
=======
  = CharLength | OctetLength | Utf16Length | Concat | StartsWith | EndsWith | Contains | Translate
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  = CharLength | OctetLength | Utf16Length | Concat | StartsWith | EndsWith | Contains | Translate
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  = CharLength | OctetLength | Utf16Length | Concat | StartsWith | EndsWith | Contains | Translate
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  = CharLength | OctetLength | Utf16Length | Concat | StartsWith | EndsWith | Contains | Translate
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | LowerAscii | Lowercase | Collapse | ResolveReference | CutBefore | CutFrom | Trim | Replace | IsXsdPattern
  | ParseFloat8 | ParseNumeric | Utf8Text | FromBase64 | Sha256Text | Sha256Bytes

||| Text search, under one regconfig (Types' SearchConfig) so each function is IMMUTABLE.
public export
data SearchOp
  = TextDocument | WebsearchMatches | PlainMatches | WebsearchRank | PlainRank | WebsearchRankCd | PlainRankCd

||| Operations on sets of an enumerated type's handles (a singleton is its own arm: it takes a handle, whose
||| ordering the enumeration states).
public export
data SetOp = Union | Intersection | Difference | Cardinality | Subset | Disjoint

||| Network address inclusion and overlap.
public export
data NetOp = NetWithin | NetStrictlyWithin | NetContains | NetStrictlyContains | NetOverlaps

||| The network address types.
public export
data NetTy = NetInet | NetCidr

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
netScalarTy : NetTy -> ScalarTy
=======
netScalarTy : NetTy -> (ScalarTy r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
netScalarTy : NetTy -> (ScalarTy r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
netScalarTy : NetTy -> (ScalarTy r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
netScalarTy : NetTy -> (ScalarTy r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
netScalarTy NetInet = TyInet
netScalarTy NetCidr = TyCidr

||| Ranges: their bounds, width, membership and Allen's relations (a mask of the 13).
public export
data RangeOp = Lower | Upper | Width | PointIn | Allen

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The endpoint types PostgreSQL 19 has built-in range types of (int4range, int8range, numrange, daterange,
||| tstzrange).
public export
data RangeEndpoint = EndInt4 | EndInt8 | EndNumeric | EndDate | EndTimestamp

public export
endpointTy : RangeEndpoint -> ScalarTy
endpointTy EndInt4 = TyInt4
endpointTy EndInt8 = TyInt8
endpointTy EndNumeric = TyNumeric NumericAny
endpointTy EndDate = TyDate
endpointTy EndTimestamp = TyTimestamp

||| Time: a timestamptz's wall-clock reading in UTC, days since 1970-01-01, and back.
public export
data TimeOp = Wall | EpochDay | DateOfEpochDay | PlusMillis | UtcHour

||| A scalar function, resolved to its argument types (typmods included).
public export
data ScalarFn : Type where
  FnCompare : CmpOp -> ScalarTy -> ScalarFn
  FnLeast : ScalarTy -> ScalarFn
  FnGreatest : ScalarTy -> ScalarFn
  FnArith : ArithOp -> ScalarTy -> ScalarFn
  FnText : TextOp -> ScalarFn
  FnSearch : SearchOp -> SearchConfig -> ScalarFn
  FnSet : SetOp -> (enumeration : QualName) -> ScalarFn
  FnSingleton : (enumeration : QualName) -> OrderState -> ScalarFn
  FnNet : NetOp -> NetTy -> NetTy -> ScalarFn
  FnRange : RangeOp -> RangeEndpoint -> ScalarFn
  FnTime : TimeOp -> ScalarFn
  ||| A float8's IEEE 754 bits (float8send).
  FnFloatBits : ScalarFn
  ||| pgvector's cosine distance of two vectors of one dimension count.
  FnCosineDistance : (dimensions : Bits32) -> ScalarFn
  FnCast : (from : ScalarTy) -> (to : ScalarTy) -> ScalarFn
  ||| The SHA-256 of its arguments in order, each its canonical text framed by its byte length: int8send(octet_length(t)), then its UTF-8 bytes.
  FnFramedSha256 : (args : List1 ScalarTy) -> ScalarFn
  ||| The int4 in [0, count) that is the first eight bytes of the arguments' framed SHA-256, big-endian and
  ||| unsigned, modulo count.
  FnShard : (count : Bits32) -> (args : List1 ScalarTy) -> ScalarFn
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Time: a timestamptz's wall-clock reading in UTC, its whole milliseconds or microseconds since the Unix epoch (floored),
||| days since 1970-01-01, and back.
public export
data TimeOp = Wall | Epoch Resolution | EpochDay | DateOfEpochDay | PlusMillis | UtcHour

||| The values a refinement admits, as its declaration states them: an integer interval [low, high] its check bounds
||| over an integral base, or its base's every value.
public export
data RefinedValues = ValuesWithin Integer Integer | ValuesOfBase

||| How an HMAC's key or message reaches its bytes: a bytea and a sha256 as themselves, a text as its UTF-8.
public export
data HmacInput = HmacBytea | HmacSha256 | HmacText

||| An HMAC input's type.
public export
hmacInputTy : HmacInput -> ScalarTy r
hmacInputTy HmacBytea = TyBytea
hmacInputTy HmacSha256 = TySha256
hmacInputTy HmacText = TyText

hmacInputRank : HmacInput -> Nat
hmacInputRank HmacBytea = 0
hmacInputRank HmacSha256 = 1
hmacInputRank HmacText = 2

||| A scalar function, resolved to its argument types (typmods included).
public export
data ScalarFn : (0 r : Roster) -> Type where
  FnCompare : CmpOp -> (ScalarTy r) -> (ScalarFn r)
  FnLeast : (ScalarTy r) -> (ScalarFn r)
  FnGreatest : (ScalarTy r) -> (ScalarFn r)
  FnArith : ArithOp -> (ScalarTy r) -> (ScalarFn r)
  FnText : TextOp -> (ScalarFn r)
  FnSearch : SearchOp -> SearchConfig -> (ScalarFn r)
  FnSet : SetOp -> (enumeration : Slot r KEnum) -> (ScalarFn r)
  FnSingleton : (enumeration : Slot r KEnum) -> (ScalarFn r)
  FnNet : NetOp -> NetTy -> NetTy -> (ScalarFn r)
  FnRange : RangeOp -> (RangeTy r) -> (ScalarFn r)
  FnTime : TimeOp -> (ScalarFn r)
  ||| A float8's IEEE 754 bits (float8send).
  FnFloatBits : (ScalarFn r)
  ||| Whether the text matches the caller's pattern under its mode (PostgreSQL's `~` over the pattern with the mode's
  ||| embedded options before it). The pattern's type is its proof of validity: a call admits each pattern it states
  ||| (the generated function's 2201B check), so no literal check stands beside it.
  FnMatches : MatchMode -> (ScalarFn r)
  ||| pgvector's cosine distance of two vectors of one dimension count.
  FnCosineDistance : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> (ScalarFn r)
  FnCast : (from : (ScalarTy r)) -> (to : (ScalarTy r)) -> (ScalarFn r)
  ||| A refinement type's value at its base type: total, since a refinement only narrows its base. The typer applies
  ||| it to a function's refinement-typed argument when no function takes the refinement itself. It carries the values
  ||| the refinement's check admits (its interval, where its check states one over an integral base), so a term over
  ||| the base value is bounded by the refinement's declaration, never only by the base type.
  FnAtBase : (refinement : Slot r KRefinement) -> (base : (ScalarTy r)) -> (values : RefinedValues) -> (ScalarFn r)
  ||| A base value as a refinement that admits every value of its base (its declaration states no check and its base
  ||| type no bound beyond its scalar type): total by construction, so the typer types a cast of the base to such a
  ||| refinement as it, never as a cast whose precondition no interval proves.
  FnAsRefinement : (refinement : Slot r KRefinement) -> (base : (ScalarTy r)) -> (ScalarFn r)
  ||| The SHA-256 of its arguments in order, each its binary form (Scalar.Send: its type's send output, text's UTF-8
  ||| bytes, numeric trimmed) framed by its byte length as an 8-byte big-endian word, then the form: the framing of
  ||| `framedSha256` over bytes and packages/text's `framed`. Its argument types are send types (Scalar.Send), so a
  ||| digest over a type with no binary form cannot be written.
  FnFramedSha256 : (args : List1 (SendTy r)) -> (ScalarFn r)
  ||| The int4 in [0, count) that is the first eight bytes of the arguments' framed SHA-256, big-endian and
  ||| unsigned, modulo count.
  ||| `shard(count, args)`: the count, 1..2147483647, is part of the function (never a parameter), so a count of 0 or
  ||| past int4 is unrepresentable.
  FnShard : (count : Bits32) -> (0 inRange : (1 <= count && count <= 2147483647) = True) -> (args : List1 (SendTy r)) -> (ScalarFn r)
  ||| A sum value's identity image (Scalar.Image): the SHA-256 of its arm's handle's digest and its fields' images, the
  ||| image grizzle v1's Variant.digest computed. Its argument is a sum every field of which has an image (Scalar.Image's
  ||| imagePartOf), so a digest of a sum holding another type cannot be written.
  FnSumDigest : SumImage r -> (ScalarFn r)
  ||| RFC 2104's HMAC-SHA256 of the message under the key, each at its input's bytes (Node's createHmac('sha256')),
  ||| from PostgreSQL's own sha256 alone: no extension.
  FnHmacSha256 : (key : HmacInput) -> (message : HmacInput) -> (ScalarFn r)

||| FnFramedSha256's framing over bytes, its one definition: each part framed by its byte length as int8send writes it
||| (eight bytes, big-endian), then its bytes, and the SHA-256 of the frames in order. An installation contract's id is
||| this over its members' parts, each login's UTF-8 name then its member's 32 bytes (Ddl.Snapshot); grizzle-ddl-admin
||| prints vectors of it that test/pg/admin/admin.test.ts holds equal to PostgreSQL's sha256 over int8send frames.
export
framedSha256 : List Bytes -> Digest
framedSha256 parts = sha256 (concatBytesList (concatMap (\p => [bytesFromList (lengthFrame (byteLen p)), p]) parts))
  where
    bigEndian : Nat -> Integer -> List Bits8 -> List Bits8
    bigEndian Z _ acc = acc
    bigEndian (S k) x acc = bigEndian k (x `div` 256) (cast (x `mod` 256) :: acc)

    lengthFrame : Nat -> List Bits8
    lengthFrame n = bigEndian 8 (natToInteger n) []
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
-- Where PostgreSQL defines each function

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isIntTy : ScalarTy -> Bool
=======
isIntTy : (ScalarTy r) -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
isIntTy : (ScalarTy r) -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
isIntTy : (ScalarTy r) -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isIntTy : (ScalarTy r) -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isIntTy TyInt2 = True
isIntTy TyInt4 = True
isIntTy TyInt8 = True
isIntTy _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isNumericTy : ScalarTy -> Bool
isNumericTy (TyNumeric _) = True
isNumericTy _ = False

isFloatTy : ScalarTy -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isNumericTy : (ScalarTy r) -> Bool
isNumericTy (TyNumeric _) = True
isNumericTy _ = False

isFloatTy : (ScalarTy r) -> Bool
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
isFloatTy TyFloat4 = True
isFloatTy TyFloat8 = True
isFloatTy _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isNatural : ScalarTy -> Bool
isNatural TyNatural = True
isNatural _ = False

isMoney : ScalarTy -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isNatural : (ScalarTy r) -> Bool
isNatural TyNatural = True
isNatural _ = False

isMoney : (ScalarTy r) -> Bool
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
isMoney TyMoney = True
isMoney _ = False

-- Exact signed numbers: arithmetic on them is a ring short of overflow (int2, int4, int8, numeric, money).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isExactSigned : ScalarTy -> Bool
=======
isExactSigned : (ScalarTy r) -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
isExactSigned : (ScalarTy r) -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
isExactSigned : (ScalarTy r) -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isExactSigned : (ScalarTy r) -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isExactSigned t = orB (isIntTy t) (orB (isNumericTy t) (isMoney t))

-- Types whose values a query may order (an unordered enumeration, a set, a sum, a search document and a vector have
-- no such order; a refinement is compared at its base).
-- Every constructor decides, so a new type is classified where it is added. A range is not ordered: PostgreSQL's
-- `<` on ranges is the btree operator class's (empty first, then lower bound, then upper bound), which a schema's `<` would read as
-- precedence; interval relations are allen and pointIn.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isOrderedTy : ScalarTy -> Bool
isOrderedTy TyBool = True
isOrderedTy TyInt2 = True
isOrderedTy TyInt4 = True
isOrderedTy TyInt8 = True
isOrderedTy TyNatural = True
isOrderedTy TyFloat4 = True
isOrderedTy TyFloat8 = True
isOrderedTy TyMoney = True
isOrderedTy TyDate = True
isOrderedTy TyTimestamp = True
isOrderedTy TyUuid = True
isOrderedTy TyBytea = True
isOrderedTy TySha256 = True
isOrderedTy TyInet = True
isOrderedTy TyCidr = True
isOrderedTy (TyNumeric _) = True
isOrderedTy TyText = True
isOrderedTy (TyRange _) = False
isOrderedTy (TyVector _) = False
isOrderedTy (TySearch _) = False
isOrderedTy (TyRefinement _) = False
isOrderedTy (TySum _) = False
isOrderedTy (TyEnum _ Ordered) = True
isOrderedTy (TyEnum _ Unordered) = False
isOrderedTy (TySet _) = False

isRefinement : ScalarTy -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isOrderedTy : RosterSpell r -> ScalarTy r -> Bool
isOrderedTy _ TyBool = True
isOrderedTy _ TyInt2 = True
isOrderedTy _ TyInt4 = True
isOrderedTy _ TyInt8 = True
isOrderedTy _ TyNatural = True
isOrderedTy _ TyFloat4 = True
isOrderedTy _ TyFloat8 = True
isOrderedTy _ TyMoney = True
isOrderedTy _ TyDate = True
isOrderedTy _ TyTimestamp = True
isOrderedTy _ TyUuid = True
isOrderedTy _ TyBytea = True
isOrderedTy _ TySha256 = True
isOrderedTy _ TyInet = True
isOrderedTy _ TyCidr = True
isOrderedTy _ (TyNumeric _) = True
isOrderedTy _ TyText = True
isOrderedTy _ (TyRange _) = False
isOrderedTy _ (TyVector _ _) = False
isOrderedTy _ (TySearch _) = False
isOrderedTy _ (TyRefinement _) = False
isOrderedTy _ (TySum _) = False
isOrderedTy sp (TyEnum d) = case sp.enumOrder d of
  Ordered => True
  Unordered => False
isOrderedTy _ (TySet _) = False
isOrderedTy _ (TyPattern _) = False

isRefinement : (ScalarTy r) -> Bool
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
isRefinement (TyRefinement _) = True
isRefinement _ = False

-- PostgreSQL 19's overloads of each arithmetic function.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
additive : ScalarTy -> Bool
additive t = orB (isIntTy t) (orB (isNumericTy t) (orB (isFloatTy t) (orB (isNatural t) (isMoney t))))

multiplicative : ScalarTy -> Bool
multiplicative t = orB (isIntTy t) (orB (isNumericTy t) (orB (isFloatTy t) (isNatural t)))

integral : ScalarTy -> Bool
integral t = orB (isIntTy t) (orB (isNumericTy t) (isNatural t))

gcdTy : ScalarTy -> Bool
gcdTy t = orB (isNumericTy t) (case t of { TyInt4 => True; TyInt8 => True; TyNatural => True; _ => False })

realTy : ScalarTy -> Bool
realTy t = orB (isNumericTy t) (case t of { TyFloat8 => True; _ => False })

arithDefined : ArithOp -> ScalarTy -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
additive : (ScalarTy r) -> Bool
additive t = orB (isIntTy t) (orB (isNumericTy t) (orB (isFloatTy t) (orB (isNatural t) (isMoney t))))

multiplicative : (ScalarTy r) -> Bool
multiplicative t = orB (isIntTy t) (orB (isNumericTy t) (orB (isFloatTy t) (isNatural t)))

integral : (ScalarTy r) -> Bool
integral t = orB (isIntTy t) (orB (isNumericTy t) (isNatural t))

gcdTy : (ScalarTy r) -> Bool
gcdTy t = orB (isNumericTy t) (case t of { TyInt4 => True; TyInt8 => True; TyNatural => True; _ => False })

realTy : (ScalarTy r) -> Bool
realTy t = orB (isNumericTy t) (case t of { TyFloat8 => True; _ => False })

arithDefined : ArithOp -> (ScalarTy r) -> Bool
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
arithDefined Add t = additive t
arithDefined Sub t = additive t
arithDefined Mul t = multiplicative t
arithDefined Div t = orB (multiplicative t) (isMoney t)
arithDefined Neg t = multiplicative t
arithDefined Abs t = multiplicative t
arithDefined Mod t = integral t
arithDefined Quot t = integral t
arithDefined Gcd t = gcdTy t
arithDefined Lcm t = gcdTy t
arithDefined Sign t = realTy t
arithDefined Ceil t = realTy t
arithDefined Floor t = realTy t
arithDefined Sqrt t = realTy t
arithDefined Power t = realTy t
arithDefined WidthBucket t = realTy t
arithDefined Round t = isNumericTy t
arithDefined Trunc t = isNumericTy t
arithDefined MinScale t = isNumericTy t

||| Whether PostgreSQL 19 defines the function at its argument types; the checker refuses one it does not.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnDefined : ScalarFn -> Bool
fnDefined (FnCompare CmpEq t) = not (isRefinement t)
fnDefined (FnCompare CmpNe t) = not (isRefinement t)
fnDefined (FnCompare _ t) = isOrderedTy t
fnDefined (FnLeast t) = isOrderedTy t
fnDefined (FnGreatest t) = isOrderedTy t
fnDefined (FnArith op t) = arithDefined op t
fnDefined (FnRange Width EndTimestamp) = False
fnDefined (FnCosineDistance d) = andB (1 <= d) (d <= pgVectorMaxDimensions)
-- an int4 count of at least 1
fnDefined (FnShard n _) = andB (1 <= n) (n <= 2147483647)
fnDefined _ = True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnDefined : RosterSpell r -> ScalarFn r -> Bool
fnDefined sp (FnCompare CmpEq t) = not (isRefinement t)
fnDefined sp (FnCompare CmpNe t) = not (isRefinement t)
fnDefined sp (FnCompare _ t) = isOrderedTy sp t
fnDefined sp (FnLeast t) = isOrderedTy sp t
fnDefined sp (FnGreatest t) = isOrderedTy sp t
fnDefined sp (FnArith op t) = arithDefined op t
-- a timestamp range's width is an interval, no int8
fnDefined sp (FnRange Width o) = rangeBase o /= RangeTimestamp
fnDefined sp (FnCosineDistance _ _) = True
-- an int4 count of at least 1
fnDefined _ _ = True

------------------------------------------------------------------------------------------------------------------------
-- Widening: PostgreSQL's implicit numeric casts that never raise

||| An integer type: int2, int4, int8, or a natural (an int8 of at least 0).
public export
data IntegerTy : (ScalarTy r) -> Type where
  IsInt2 : IntegerTy TyInt2
  IsInt4 : IntegerTy TyInt4
  IsInt8 : IntegerTy TyInt8
  IsNatural : IntegerTy TyNatural

export
integerTy : (a : (ScalarTy r)) -> Lookup (IntegerTy a)
integerTy TyInt2 = Found IsInt2
integerTy TyInt4 = Found IsInt4
integerTy TyInt8 = Found IsInt8
integerTy TyNatural = Found IsNatural
integerTy _ = Missing

||| Whether every value of a numeric of `from`'s precision is a value of `to`'s unrounded and in range, so storing it
||| (PostgreSQL's assignment to a typmod, apply_typmod) neither rounds nor refuses (AxNumericResultScale): every numeric
||| fits numeric of no typmod; numeric(p', s') fits numeric(p, s) where s' <= s (its values are multiples of 10^-s') and
||| p' - s' <= p - s (they are under 10^(p' - s')), and an integral numeric where s' <= 0; numeric of no typmod and an
||| integral numeric fit no typmod (their values have no bound).
public export
numericFits : (from : NumericPrecision) -> (to : NumericPrecision) -> Bool
numericFits _ NumericAny = True
numericFits NumericIntegral NumericIntegral = True
numericFits (NumericFixed _ s' _) NumericIntegral = s' <= 0
numericFits (NumericFixed p' s' _) (NumericFixed p s _) =
  s' <= s && cast {to = Integer} p' - cast s' <= cast {to = Integer} p - cast s
numericFits _ _ = False

||| A cast PostgreSQL 19 applies implicitly (pg_cast castcontext 'i') from `a` to `t` that never raises: an integer to
||| a wider integer (a natural is an int8), any integer to numeric or to float8, float4 to float8, and a numeric to a
||| numeric it fits unrounded (numericFits: numeric(p, s) to numeric of no typmod, or to a typmod as wide in each part). The one table of total widenings: operator resolution reads it (`joinOf`) and so does a
||| cast's totality (Logical.Computed). numeric to float8 is implicit in PostgreSQL but raises past float8's range, so it
||| is no widening, and int4 to a natural can be negative.
public export
data Widens : (ScalarTy r) -> (ScalarTy r) -> Type where
  Int2Int4 : Widens TyInt2 TyInt4
  Int2Int8 : Widens TyInt2 TyInt8
  Int4Int8 : Widens TyInt4 TyInt8
  NaturalInt8 : Widens TyNatural TyInt8
  IntegerNumeric : (0 isInt : IntegerTy a) -> Widens a (TyNumeric NumericAny)
  IntegerFloat8 : (0 isInt : IntegerTy a) -> Widens a TyFloat8
  Float4Float8 : Widens TyFloat4 TyFloat8
  NumericFits : (0 fits : numericFits p q = True) -> Widens (TyNumeric p) (TyNumeric q)

||| Whether `a` widens to `t`, with the widening.
export
widens : (a, t : (ScalarTy r)) -> Lookup (Widens a t)
widens TyInt2 TyInt4 = Found Int2Int4
widens TyInt2 TyInt8 = Found Int2Int8
widens TyInt4 TyInt8 = Found Int4Int8
widens TyNatural TyInt8 = Found NaturalInt8
widens TyFloat4 TyFloat8 = Found Float4Float8
widens (TyNumeric p) (TyNumeric q) = fitting (numericFits p q) Refl
  where
    fitting : (b : Bool) -> (0 _ : numericFits p q = b) -> Lookup (Widens (TyNumeric p) (TyNumeric q))
    fitting True fits = Found (NumericFits fits)
    fitting False _ = Missing
widens a (TyNumeric NumericAny) = mapLookup (\i => IntegerNumeric i) (integerTy a)
widens a TyFloat8 = mapLookup (\i => IntegerFloat8 i) (integerTy a)
widens _ _ = Missing

||| How an argument reaches the type an operator resolves at: it is of that type, or it widens to it.
public export
data Promote : (ScalarTy r) -> (ScalarTy r) -> Type where
  AtOwn : Promote t t
  Widened : (0 w : Widens a t) -> Promote a t

||| The least type two types both reach by `Widens`, with how each reaches it: PostgreSQL's resolution of a binary
||| arithmetic operator over two numeric types (its cross-type integer operators answer at the wider integer, an
||| integer beside numeric at numeric, an integer or float4 beside a float at float8). Two types of no such type
||| (numeric beside a float, anything beside a text) have no join, so no arithmetic of them is written.
public export
data Join : (ScalarTy r) -> (ScalarTy r) -> Type where
  JoinAt : (t : (ScalarTy r)) -> Promote a t -> Promote b t -> Join a b

-- `a` at `t`: of it, or widened to it.
promoteTo : (a, t : (ScalarTy r)) -> Lookup (Promote a t)
promoteTo a t = case decEq a t of
  Yes Refl => Found AtOwn
  No _ => mapLookup (\w => Widened w) (widens a t)

||| The join of two types, the first of `b`, `a`, int8, numeric and float8 that both reach (in that order the least).
export
joinOf : (a, b : (ScalarTy r)) -> Lookup (Join a b)
joinOf a b = firstJoin [b, a, TyInt8, TyNumeric NumericAny, TyFloat8]
  where
    firstJoin : List (ScalarTy r) -> Lookup (Join a b)
    firstJoin [] = Missing
    firstJoin (t :: ts) = case (promoteTo a t, promoteTo b t) of
      (Found pa, Found pb) => Found (JoinAt t pa pb)
      _ => firstJoin ts

||| Whether `a` reaches `t` with no coercion of its value: a natural is an int8 in SQL, and numeric of no typmod is
||| every numeric's carrier (`x::numeric` drops a typmod and keeps an index of x). Every other widening converts (int4
||| to int8 is int48's call), which would hide an index of the side it widens.
export
relabels : (a, t : (ScalarTy r)) -> Bool
relabels a t = case widens a t of
  Found NaturalInt8 => True
  Found (NumericFits _) => t == TyNumeric NumericAny
  _ => False

||| The type two types compare at: the first of `b`, `a` and numeric of no typmod the other reaches by a relabel
||| (`relabels`), so a comparison converts neither side and every index of either serves it. Two types of no such meet
||| (int4 beside int8, whose cross-type operator PostgreSQL resolves) are not compared here.
export
comparisonMeet : (a, b : (ScalarTy r)) -> Lookup (ScalarTy r)
comparisonMeet a b = firstMeet [b, a, TyNumeric NumericAny]
  where
    reaches : (ScalarTy r) -> (ScalarTy r) -> Bool
    reaches x t = x == t || relabels x t
    firstMeet : List (ScalarTy r) -> Lookup (ScalarTy r)
    firstMeet [] = Missing
    firstMeet (t :: ts) = if reaches a t && reaches b t then Found t else firstMeet ts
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
-- Signatures

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record ScalarSig (n : Nat) where
  constructor MkScalarSig
  sigParams : Vect n ScalarTy
  sigReturn : ScalarTy

public export
paramList : ScalarSig n -> List ScalarTy
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record ScalarSig (0 r : Roster) (n : Nat) where
  constructor MkScalarSig
  sigParams : Vect n (ScalarTy r)
  sigReturn : (ScalarTy r)

public export
paramList : (ScalarSig r) n -> List (ScalarTy r)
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
paramList s = toList (sigParams s)

public export
arithArity : ArithOp -> Nat
arithArity Neg = 1
arithArity Abs = 1
arithArity Sign = 1
arithArity Ceil = 1
arithArity Floor = 1
arithArity Sqrt = 1
arithArity MinScale = 1
arithArity WidthBucket = 4
arithArity _ = 2

public export
textArity : TextOp -> Nat
textArity CharLength = 1
textArity OctetLength = 1
textArity Utf16Length = 1
textArity LowerAscii = 1
textArity Lowercase = 1
textArity Collapse = 1
textArity Trim = 1
textArity IsXsdPattern = 1
textArity ParseFloat8 = 1
textArity ParseNumeric = 1
textArity Utf8Text = 1
textArity FromBase64 = 1
textArity Sha256Text = 1
textArity Sha256Bytes = 1
textArity Translate = 3
textArity Replace = 3
textArity _ = 2

public export
searchArity : SearchOp -> Nat
searchArity TextDocument = 1
searchArity _ = 2

public export
setArity : SetOp -> Nat
setArity Cardinality = 1
setArity _ = 2

public export
rangeArity : RangeOp -> Nat
rangeArity Lower = 1
rangeArity Upper = 1
rangeArity Width = 1
rangeArity PointIn = 2
rangeArity Allen = 3

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnArity : ScalarFn -> Nat
=======
fnArity : (ScalarFn r) -> Nat
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fnArity : (ScalarFn r) -> Nat
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fnArity : (ScalarFn r) -> Nat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fnArity : (ScalarFn r) -> Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnArity (FnCompare _ _) = 2
fnArity (FnLeast _) = 2
fnArity (FnGreatest _) = 2
fnArity (FnArith op _) = arithArity op
fnArity (FnText op) = textArity op
fnArity (FnSearch op _) = searchArity op
fnArity (FnSet op _) = setArity op
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnArity (FnSingleton _ _) = 1
=======
fnArity (FnSingleton _) = 1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fnArity (FnSingleton _) = 1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fnArity (FnSingleton _) = 1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fnArity (FnSingleton _) = 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnArity (FnNet _ _ _) = 2
fnArity (FnRange op _) = rangeArity op
fnArity (FnTime PlusMillis) = 2
fnArity (FnTime _) = 1
fnArity FnFloatBits = 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnArity (FnCosineDistance _) = 2
fnArity (FnCast _ _) = 1
fnArity (FnFramedSha256 args) = length (forget args)
fnArity (FnShard _ args) = length (forget args)

||| The type PostgreSQL answers: numeric arithmetic drops the typmod (no operation keeps a precision and scale), a
||| natural's difference and negation are int8, money divided by money is float8.
public export
arithResult : ArithOp -> ScalarTy -> ScalarTy
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnArity (FnCosineDistance _ _) = 2
fnArity (FnMatches _) = 2
fnArity (FnCast _ _) = 1
fnArity (FnAtBase _ _ _) = 1
fnArity (FnAsRefinement _ _) = 1
fnArity (FnFramedSha256 args) = length (forget args)
fnArity (FnShard _ _ args) = length (forget args)
fnArity (FnSumDigest _) = 1
fnArity (FnHmacSha256 _ _) = 2

-- numeric(p, s) where PostgreSQL's typmod bounds hold, else numeric of no typmod.
public export
fixedOrAny : (p : Bits32) -> (s : Int32) -> (b : Bool) -> (0 _ : validTypmod p s = b) -> NumericPrecision
fixedOrAny p s True ok = NumericFixed p s ok
fixedOrAny _ _ False _ = NumericAny

-- numeric(p, s) of integer precision and scale, where they are within PostgreSQL's bounds (checked before the casts,
-- so neither wraps), else numeric of no typmod.
public export
fixedOf : Integer -> Integer -> NumericPrecision
fixedOf p s = if 1 <= p && p <= cast pgNumericMaxPrecision && cast pgNumericMinScale <= s && s <= cast pgNumericMaxScale
  then let p' = the Bits32 (cast p); s' = the Int32 (cast s) in fixedOrAny p' s' (validTypmod p' s') Refl
  else NumericAny

||| The numeric an operation answers on numeric(p, s) operands, by numeric.c's own result rules (AxNumericResultScale):
||| a value of numeric(p, s) has fewer than 10^(p - s) in magnitude and display scale exactly max(s, 0), and
||| + and - answer the larger display scale (add_var), * the sum of the two (mul_var, exact), - and abs and % keep it,
||| ceil and floor answer display scale 0. So the result's value is exactly one of numeric(p', s'):
||| + and -: numeric(p + 1, s) (one integer digit more); *: numeric(2p, 2s); unary -, abs, %, gcd: numeric(p, s);
||| ceil and floor: numeric(p - s + 1, 0) where s > 0; sign: numeric(1, 0). Division, round and trunc to a scale given as
||| a value, power and sqrt answer a display scale the operands' values decide (select_div_scale), so numeric of no
||| typmod; a result past PostgreSQL's typmod bounds (numeric(1001, 0)) is numeric of no typmod too.
public export
fixedResult : ArithOp -> Bits32 -> Int32 -> NumericPrecision
fixedResult op p s =
  let pi = cast {to = Integer} p
      si = cast {to = Integer} s in
  case op of
    Add => fixedOf (pi + 1) si
    Sub => fixedOf (pi + 1) si
    Mul => fixedOf (2 * pi) (2 * si)
    Neg => fixedOf pi si
    Abs => fixedOf pi si
    Mod => fixedOf pi si
    Gcd => fixedOf pi si
    Ceil => if si <= 0 then fixedOf pi si else fixedOf (pi - si + 1) 0
    Floor => if si <= 0 then fixedOf pi si else fixedOf (pi - si + 1) 0
    Sign => fixedOf 1 0
    _ => NumericAny

||| The type PostgreSQL answers: numeric arithmetic answers numeric of no typmod, whose values on numeric(p, s)
||| operands are exactly those of the numeric(p', s') `fixedResult` states; a natural's difference and negation are
||| int8, money divided by money is float8.
public export
arithResult : ArithOp -> (ScalarTy r) -> (ScalarTy r)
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
-- truncating division prints `(...)::int8` on every type (Scalar.Sql)
arithResult Quot _ = TyInt8
arithResult WidthBucket _ = TyInt4
arithResult MinScale _ = TyInt4
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
arithResult op (TyNumeric (NumericFixed p s _)) = TyNumeric (fixedResult op p s)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
arithResult op (TyNumeric (NumericFixed p s _)) = TyNumeric (fixedResult op p s)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
arithResult op (TyNumeric (NumericFixed p s _)) = TyNumeric (fixedResult op p s)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
arithResult op (TyNumeric (NumericFixed p s _)) = TyNumeric (fixedResult op p s)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
arithResult _ (TyNumeric _) = TyNumeric NumericAny
arithResult Sub TyNatural = TyInt8
arithResult Neg TyNatural = TyInt8
arithResult Div TyMoney = TyFloat8
arithResult _ t = t

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
arithSig : (op : ArithOp) -> ScalarTy -> ScalarSig (arithArity op)
=======
arithSig : (op : ArithOp) -> (ScalarTy r) -> (ScalarSig r) (arithArity op)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
arithSig : (op : ArithOp) -> (ScalarTy r) -> (ScalarSig r) (arithArity op)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
arithSig : (op : ArithOp) -> (ScalarTy r) -> (ScalarSig r) (arithArity op)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
arithSig : (op : ArithOp) -> (ScalarTy r) -> (ScalarSig r) (arithArity op)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
arithSig Add t = MkScalarSig [t, t] (arithResult Add t)
arithSig Sub t = MkScalarSig [t, t] (arithResult Sub t)
arithSig Mul t = MkScalarSig [t, t] (arithResult Mul t)
arithSig Div t = MkScalarSig [t, t] (arithResult Div t)
arithSig Mod t = MkScalarSig [t, t] (arithResult Mod t)
arithSig Neg t = MkScalarSig [t] (arithResult Neg t)
arithSig Quot t = MkScalarSig [t, t] (arithResult Quot t)
arithSig Abs t = MkScalarSig [t] (arithResult Abs t)
arithSig Sign t = MkScalarSig [t] (arithResult Sign t)
arithSig Round t = MkScalarSig [t, TyInt4] (arithResult Round t)
arithSig Trunc t = MkScalarSig [t, TyInt4] (arithResult Trunc t)
arithSig Ceil t = MkScalarSig [t] (arithResult Ceil t)
arithSig Floor t = MkScalarSig [t] (arithResult Floor t)
arithSig Gcd t = MkScalarSig [t, t] (arithResult Gcd t)
arithSig Lcm t = MkScalarSig [t, t] (arithResult Lcm t)
arithSig Power t = MkScalarSig [t, t] (arithResult Power t)
arithSig Sqrt t = MkScalarSig [t] (arithResult Sqrt t)
arithSig WidthBucket t = MkScalarSig [t, t, t, TyInt4] (arithResult WidthBucket t)
arithSig MinScale t = MkScalarSig [t] (arithResult MinScale t)

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
textSig : (op : TextOp) -> ScalarSig (textArity op)
=======
textSig : (op : TextOp) -> (ScalarSig r) (textArity op)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
textSig : (op : TextOp) -> (ScalarSig r) (textArity op)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
textSig : (op : TextOp) -> (ScalarSig r) (textArity op)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
textSig : (op : TextOp) -> (ScalarSig r) (textArity op)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
textSig CharLength = MkScalarSig [TyText] TyInt4
textSig OctetLength = MkScalarSig [TyText] TyInt4
textSig Utf16Length = MkScalarSig [TyText] TyInt4
textSig Concat = MkScalarSig [TyText, TyText] TyText
textSig StartsWith = MkScalarSig [TyText, TyText] TyBool
textSig EndsWith = MkScalarSig [TyText, TyText] TyBool
textSig Contains = MkScalarSig [TyText, TyText] TyBool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
textSig Matches = MkScalarSig [TyText, TyText] TyBool
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
textSig Translate = MkScalarSig [TyText, TyText, TyText] TyText
textSig LowerAscii = MkScalarSig [TyText] TyText
textSig Lowercase = MkScalarSig [TyText] TyText
textSig Collapse = MkScalarSig [TyText] TyText
textSig ResolveReference = MkScalarSig [TyText, TyText] TyText
textSig CutBefore = MkScalarSig [TyText, TyText] TyText
textSig CutFrom = MkScalarSig [TyText, TyText] TyText
textSig Trim = MkScalarSig [TyText] TyText
textSig Replace = MkScalarSig [TyText, TyText, TyText] TyText
textSig IsXsdPattern = MkScalarSig [TyText] TyBool
textSig ParseFloat8 = MkScalarSig [TyText] TyFloat8
textSig ParseNumeric = MkScalarSig [TyText] (TyNumeric NumericAny)
textSig Utf8Text = MkScalarSig [TyBytea] TyText
textSig FromBase64 = MkScalarSig [TyText] TyBytea
textSig Sha256Text = MkScalarSig [TyText] TySha256
textSig Sha256Bytes = MkScalarSig [TyBytea] TySha256

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
searchSig : (op : SearchOp) -> SearchConfig -> ScalarSig (searchArity op)
=======
searchSig : (op : SearchOp) -> SearchConfig -> (ScalarSig r) (searchArity op)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
searchSig : (op : SearchOp) -> SearchConfig -> (ScalarSig r) (searchArity op)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
searchSig : (op : SearchOp) -> SearchConfig -> (ScalarSig r) (searchArity op)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
searchSig : (op : SearchOp) -> SearchConfig -> (ScalarSig r) (searchArity op)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
searchSig TextDocument c = MkScalarSig [TyText] (TySearch c)
searchSig WebsearchMatches c = MkScalarSig [TySearch c, TyText] TyBool
searchSig PlainMatches c = MkScalarSig [TySearch c, TyText] TyBool
searchSig WebsearchRank c = MkScalarSig [TySearch c, TyText] TyFloat4
searchSig PlainRank c = MkScalarSig [TySearch c, TyText] TyFloat4
searchSig WebsearchRankCd c = MkScalarSig [TySearch c, TyText] TyFloat4
searchSig PlainRankCd c = MkScalarSig [TySearch c, TyText] TyFloat4

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
setSig : (op : SetOp) -> QualName -> ScalarSig (setArity op)
=======
setSig : (op : SetOp) -> Slot r KEnum -> (ScalarSig r) (setArity op)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
setSig : (op : SetOp) -> Slot r KEnum -> (ScalarSig r) (setArity op)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
setSig : (op : SetOp) -> Slot r KEnum -> (ScalarSig r) (setArity op)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
setSig : (op : SetOp) -> Slot r KEnum -> (ScalarSig r) (setArity op)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
setSig Union q = MkScalarSig [TySet q, TySet q] (TySet q)
setSig Intersection q = MkScalarSig [TySet q, TySet q] (TySet q)
setSig Difference q = MkScalarSig [TySet q, TySet q] (TySet q)
setSig Cardinality q = MkScalarSig [TySet q] TyInt4
setSig Subset q = MkScalarSig [TySet q, TySet q] TyBool
setSig Disjoint q = MkScalarSig [TySet q, TySet q] TyBool

||| A range's width, in its endpoint's difference type (date - date is int4). A tstzrange has none (`fnDefined`).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
widthTy : RangeEndpoint -> ScalarTy
widthTy EndInt4 = TyInt4
widthTy EndInt8 = TyInt8
widthTy EndNumeric = TyNumeric NumericAny
widthTy EndDate = TyInt4
widthTy EndTimestamp = TyInt8

public export
rangeSig : (op : RangeOp) -> RangeEndpoint -> ScalarSig (rangeArity op)
rangeSig Lower e = MkScalarSig [TyRange (endpointTy e)] (endpointTy e)
rangeSig Upper e = MkScalarSig [TyRange (endpointTy e)] (endpointTy e)
rangeSig Width e = MkScalarSig [TyRange (endpointTy e)] (widthTy e)
rangeSig PointIn e = MkScalarSig [endpointTy e, TyRange (endpointTy e)] TyBool
rangeSig Allen e = MkScalarSig [TyRange (endpointTy e), TyInt4, TyRange (endpointTy e)] TyBool

||| Each function's parameter types and result type.
public export
scalarSig : (fn : ScalarFn) -> ScalarSig (fnArity fn)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
widthTy : (RangeTy r) -> (ScalarTy r)
widthTy o = case rangeBase o of
  RangeInt4 => TyInt4
  RangeInt8 => TyInt8
  RangeNumeric => TyNumeric NumericAny
  RangeDate => TyInt4
  RangeTimestamp => TyInt8

public export
rangeSig : (op : RangeOp) -> (RangeTy r) -> (ScalarSig r) (rangeArity op)
rangeSig Lower e = MkScalarSig [TyRange e] (rangeElemTy e)
rangeSig Upper e = MkScalarSig [TyRange e] (rangeElemTy e)
rangeSig Width e = MkScalarSig [TyRange e] (widthTy e)
rangeSig PointIn e = MkScalarSig [rangeElemTy e, TyRange e] TyBool
rangeSig Allen e = MkScalarSig [TyRange e, TyInt4, TyRange e] TyBool

||| Each function's parameter types and result type.
public export
scalarSig : (fn : (ScalarFn r)) -> (ScalarSig r) (fnArity fn)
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
scalarSig (FnCompare _ t) = MkScalarSig [t, t] TyBool
scalarSig (FnLeast t) = MkScalarSig [t, t] t
scalarSig (FnGreatest t) = MkScalarSig [t, t] t
scalarSig (FnArith op t) = arithSig op t
scalarSig (FnText op) = textSig op
scalarSig (FnSearch op c) = searchSig op c
scalarSig (FnSet op q) = setSig op q
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
scalarSig (FnSingleton q o) = MkScalarSig [TyEnum q o] (TySet q)
scalarSig (FnNet _ l r) = MkScalarSig [netScalarTy l, netScalarTy r] TyBool
scalarSig (FnRange op e) = rangeSig op e
scalarSig (FnTime Wall) = MkScalarSig [TyTimestamp] TyTimestamp
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
scalarSig (FnSingleton q) = MkScalarSig [TyEnum q] (TySet q)
scalarSig (FnNet _ l r) = MkScalarSig [netScalarTy l, netScalarTy r] TyBool
scalarSig (FnRange op e) = rangeSig op e
scalarSig (FnTime Wall) = MkScalarSig [TyTimestamp] TyTimestamp
scalarSig (FnTime (Epoch _)) = MkScalarSig [TyTimestamp] TyInt8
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
scalarSig (FnTime EpochDay) = MkScalarSig [TyDate] TyInt4
scalarSig (FnTime DateOfEpochDay) = MkScalarSig [TyInt4] TyDate
scalarSig (FnTime PlusMillis) = MkScalarSig [TyTimestamp, TyInt8] TyTimestamp
scalarSig (FnTime UtcHour) = MkScalarSig [TyTimestamp] TyInt4
scalarSig FnFloatBits = MkScalarSig [TyFloat8] TyBytea
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
scalarSig (FnCosineDistance d) = MkScalarSig [TyVector d, TyVector d] TyFloat8
scalarSig (FnCast from to) = MkScalarSig [from] to
scalarSig (FnFramedSha256 args) = MkScalarSig (fromList (forget args)) TySha256
scalarSig (FnShard _ args) = MkScalarSig (fromList (forget args)) TyInt4
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
scalarSig (FnCosineDistance d ok) = MkScalarSig [TyVector d ok, TyVector d ok] TyFloat8
scalarSig (FnMatches m) = MkScalarSig [TyText, TyPattern m] TyBool
scalarSig (FnCast from to) = MkScalarSig [from] to
scalarSig (FnAtBase q base _) = MkScalarSig [TyRefinement q] base
scalarSig (FnAsRefinement q base) = MkScalarSig [base] (TyRefinement q)
scalarSig (FnFramedSha256 args) = MkScalarSig (map sendScalar (fromList (forget args))) TySha256
scalarSig (FnShard _ _ args) = MkScalarSig (map sendScalar (fromList (forget args))) TyInt4
scalarSig (FnSumDigest i) = MkScalarSig [TySum i.sum] TySha256
scalarSig (FnHmacSha256 k m) = MkScalarSig [hmacInputTy k, hmacInputTy m] TyBytea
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
-- Preconditions: what an argument must satisfy for the function to answer a non-NULL value without an error
-- (argument positions are 0-based). The checker discharges each from the argument's type, a literal, a domain's
-- CHECK, or a guard the write states; one it cannot discharge is a refusal.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| The bounds a range function reads: lower() needs a lower bound, upper() an upper, a width both.
public export
data BoundNeed = NeedLower | NeedUpper | NeedBoth

public export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Precondition : Type where
  NonZeroDivisor : (argIdx : Nat) -> Precondition
  ||| The result fits its type (PostgreSQL raises 22003 on integer, money, float and bounded numeric overflow).
  NoOverflow : ScalarTy -> Precondition
  NonNegativeArg : (argIdx : Nat) -> Precondition
  IntLiteralArg : (argIdx : Nat) -> Precondition
  ValidRegexPattern : (argIdx : Nat) -> Precondition
  ||| The text is a finite number of the target type (no NaN, no Infinity, in range).
  ValidNumberText : (argIdx : Nat) -> ScalarTy -> Precondition
  ValidBase64Text : (argIdx : Nat) -> Precondition
  ||| The bytes are UTF-8 with no NUL, and NFC, so the text they become is grizzle text.
  ValidNfcUtf8 : (argIdx : Nat) -> Precondition
  EpochDayInRange : (argIdx : Nat) -> Precondition
  ||| width_bucket's bounds are finite and differ, and its count is between 1 and 2147483646.
  ValidBuckets : Precondition
  ||| power's base and exponent are in its domain (no 0 to a negative power, no negative base to a fractional power).
  ValidPowerArgs : Precondition
  ||| The range is not empty and has the bounds named, so lower(), upper() or their difference is a value; a width
  ||| also needs both bounds finite (an infinite date bound makes `upper - lower` raise 22008).
  BoundedNonEmptyRange : BoundNeed -> (argIdx : Nat) -> Precondition
  ||| The numeric is finite (min_scale of NaN is NULL).
  FiniteNumeric : (argIdx : Nat) -> Precondition
  ||| Neither vector is the zero vector (cosine distance would be NaN).
  NonZeroVectors : Precondition
  CastTotal : (from : ScalarTy) -> (to : ScalarTy) -> Precondition

-- The types whose arithmetic PostgreSQL can overflow (raising 22003).
canOverflow : ScalarTy -> Bool
=======
=======
public export
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
public export
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
public export
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Precondition : (0 r : Roster) -> Type where
  NonZeroDivisor : (argIdx : Nat) -> (Precondition r)
  ||| The result fits its type (PostgreSQL raises 22003 on integer, money, float and bounded numeric overflow).
  NoOverflow : (ScalarTy r) -> (Precondition r)
  NonNegativeArg : (argIdx : Nat) -> (Precondition r)
  IntLiteralArg : (argIdx : Nat) -> (Precondition r)
  ||| The text is a finite number of the target type (no NaN, no Infinity, in range).
  ValidNumberText : (argIdx : Nat) -> (ScalarTy r) -> (Precondition r)
  ValidBase64Text : (argIdx : Nat) -> (Precondition r)
  ||| The bytes are UTF-8 with no NUL, and NFC, so the text they become is grizzle text.
  ValidNfcUtf8 : (argIdx : Nat) -> (Precondition r)
  EpochDayInRange : (argIdx : Nat) -> (Precondition r)
  ||| width_bucket's bounds are finite and differ, and its count is between 1 and 2147483646.
  ValidBuckets : (Precondition r)
  ||| power's base and exponent are in its domain (no 0 to a negative power, no negative base to a fractional power).
  ValidPowerArgs : (Precondition r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| The range is not empty and has the bounds named, so lower(), upper() or their difference is a value; a width
  ||| also needs both bounds finite (an infinite date bound makes `upper - lower` raise 22008).
  BoundedNonEmptyRange : BoundNeed -> (argIdx : Nat) -> (Precondition r)
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The numeric is finite (min_scale of NaN is NULL).
  FiniteNumeric : (argIdx : Nat) -> (Precondition r)
  ||| Neither vector is the zero vector (cosine distance would be NaN).
  NonZeroVectors : (Precondition r)
  CastTotal : (from : (ScalarTy r)) -> (to : (ScalarTy r)) -> (Precondition r)

-- The types whose arithmetic PostgreSQL can overflow (raising 22003).
canOverflow : (ScalarTy r) -> Bool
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
canOverflow TyInt2 = True
canOverflow TyInt4 = True
canOverflow TyInt8 = True
canOverflow TyNatural = True
canOverflow TyMoney = True
canOverflow TyFloat4 = True
canOverflow TyFloat8 = True
-- an unconstrained numeric overflows too (numeric.c "value overflows numeric format"), through Mul, Power, Lcm
canOverflow (TyNumeric _) = True
canOverflow _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
overflowOn : ScalarTy -> List Precondition
overflowOn t = if canOverflow t then [NoOverflow t] else []

arithPre : ArithOp -> ScalarTy -> List Precondition
arithPre Add t = overflowOn t
arithPre Sub TyNatural = [NoOverflow TyInt8]
arithPre Sub t = overflowOn t
arithPre Mul t = overflowOn t
arithPre Neg TyNatural = [NoOverflow TyInt8]
arithPre Neg t = overflowOn t
arithPre Abs t = overflowOn t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
overflowOn : (ScalarTy r) -> List (Precondition r)
overflowOn t = if canOverflow t then [NoOverflow t] else []

-- On numeric(p, s) operands an operation fixedResult types answers a value of numeric(p', s'), at most 1000 digits, far
-- inside numeric's format, so it cannot overflow (AxNumericResultScale): no precondition; any other, overflowOn's.
overflowAt : ArithOp -> (ScalarTy r) -> List (Precondition r)
overflowAt op t@(TyNumeric (NumericFixed p s _)) = case fixedResult op p s of
  NumericFixed _ _ _ => []
  _ => overflowOn t
overflowAt _ t = overflowOn t

arithPre : ArithOp -> (ScalarTy r) -> List (Precondition r)
arithPre Add t = overflowAt Add t
arithPre Sub TyNatural = [NoOverflow TyInt8]
arithPre Sub t = overflowAt Sub t
arithPre Mul t = overflowAt Mul t
arithPre Neg TyNatural = [NoOverflow TyInt8]
arithPre Neg t = overflowAt Neg t
arithPre Abs t = overflowAt Abs t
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
arithPre Div t = NonZeroDivisor 1 :: overflowOn t
arithPre Mod _ = [NonZeroDivisor 1]
arithPre Quot t = NonZeroDivisor 1 :: NoOverflow TyInt8 :: overflowOn t
arithPre Round t = IntLiteralArg 1 :: overflowOn t
arithPre Trunc t = IntLiteralArg 1 :: overflowOn t
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
arithPre Ceil t = overflowOn t
arithPre Floor t = overflowOn t
arithPre Sqrt _ = [NonNegativeArg 0]
arithPre Power t = ValidPowerArgs :: overflowOn t
arithPre Gcd t = overflowOn t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
arithPre Ceil t = overflowAt Ceil t
arithPre Floor t = overflowAt Floor t
arithPre Sqrt _ = [NonNegativeArg 0]
arithPre Power t = ValidPowerArgs :: overflowOn t
arithPre Gcd t = overflowAt Gcd t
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
arithPre Lcm t = overflowOn t
arithPre WidthBucket _ = [ValidBuckets]
arithPre MinScale _ = [FiniteNumeric 0]
arithPre Sign _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
textPre : TextOp -> List Precondition
textPre Matches = [ValidRegexPattern 1]
=======
textPre : TextOp -> List (Precondition r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
textPre : TextOp -> List (Precondition r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
textPre : TextOp -> List (Precondition r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
textPre : TextOp -> List (Precondition r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
textPre ParseFloat8 = [ValidNumberText 0 TyFloat8]
textPre ParseNumeric = [ValidNumberText 0 (TyNumeric NumericAny)]
textPre FromBase64 = [ValidBase64Text 0]
textPre Utf8Text = [ValidNfcUtf8 0]
textPre _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rangePre : RangeOp -> RangeEndpoint -> List Precondition
=======
rangePre : RangeOp -> (RangeTy r) -> List (Precondition r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
rangePre Lower _ = [BoundedNonEmptyRange NeedLower 0]
rangePre Upper _ = [BoundedNonEmptyRange NeedUpper 0]
rangePre Width e = BoundedNonEmptyRange NeedBoth 0 :: overflowOn (widthTy e)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rangePre : RangeOp -> (RangeTy r) -> List (Precondition r)
-- Every range is bounded, non-empty and of finite endpoints (its type's CHECK, Ddl.Objects rangeShape), so lower,
-- upper and their difference are always values: none of them has a precondition on the range.
rangePre Lower _ = []
rangePre Upper _ = []
rangePre Width e = overflowOn (widthTy e)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rangePre Allen _ = [IntLiteralArg 1]
rangePre PointIn _ = []

||| The preconditions of a function, by argument position (0-based).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnPreconditions : ScalarFn -> List Precondition
fnPreconditions (FnArith op t) = arithPre op t
fnPreconditions (FnText op) = textPre op
fnPreconditions (FnRange op e) = rangePre op e
fnPreconditions (FnTime DateOfEpochDay) = [EpochDayInRange 0]
fnPreconditions (FnTime PlusMillis) = [NoOverflow TyTimestamp]
fnPreconditions (FnCosineDistance _) = [NonZeroVectors, NoOverflow TyFloat8]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnPreconditions : (ScalarFn r) -> List (Precondition r)
fnPreconditions (FnArith op t) = arithPre op t
fnPreconditions (FnText op) = textPre op
fnPreconditions (FnRange op e) = rangePre op e
-- PostgreSQL's last finite timestamp is past int8 in Unix microseconds (its milliseconds fit).
fnPreconditions (FnTime (Epoch ResolutionMicros)) = [NoOverflow TyInt8]
fnPreconditions (FnTime DateOfEpochDay) = [EpochDayInRange 0]
fnPreconditions (FnTime PlusMillis) = [NoOverflow TyTimestamp]
fnPreconditions (FnCosineDistance _ _) = [NonZeroVectors, NoOverflow TyFloat8]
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
fnPreconditions (FnCast from to) = [CastTotal from to]
fnPreconditions _ = []

------------------------------------------------------------------------------------------------------------------------
-- Algebra: what the delta rules may use. `Linear`: f(a + b) = f(a) + f(b) over the multiplicity group; `GroupOp`:
-- an abelian group's operation (an inverse exists, so a deleted row's contribution is subtracted); `MonoidOp`: an
-- associative operation with identity (recomputed over the group on delete); `Extremum`: min or max (a deletion of
-- the extremum recomputes). Floating-point addition is neither associative nor exactly invertible, so it has none.

public export
data AlgebraFlag = Linear | GroupOp | MonoidOp | Extremum

export
Eq AlgebraFlag where
  Linear == Linear = True
  GroupOp == GroupOp = True
  MonoidOp == MonoidOp = True
  Extremum == Extremum = True
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
addFlags : ScalarTy -> List AlgebraFlag
=======
addFlags : (ScalarTy r) -> List AlgebraFlag
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
addFlags : (ScalarTy r) -> List AlgebraFlag
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
addFlags : (ScalarTy r) -> List AlgebraFlag
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
addFlags : (ScalarTy r) -> List AlgebraFlag
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
addFlags TyNatural = [Linear, MonoidOp]
addFlags t = if isExactSigned t then [Linear, GroupOp, MonoidOp] else []

||| The algebraic flags of a function.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
algebraFlags : ScalarFn -> List AlgebraFlag
=======
algebraFlags : (ScalarFn r) -> List AlgebraFlag
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
algebraFlags : (ScalarFn r) -> List AlgebraFlag
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
algebraFlags : (ScalarFn r) -> List AlgebraFlag
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
algebraFlags : (ScalarFn r) -> List AlgebraFlag
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
algebraFlags (FnArith Add t) = addFlags t
algebraFlags (FnArith Sub t) = if isExactSigned t then [Linear] else []
algebraFlags (FnArith Neg t) = if isExactSigned t then [Linear] else []
algebraFlags (FnArith Mul t) = if orB (isIntTy t) (orB (isNumericTy t) (isNatural t)) then [MonoidOp] else []
algebraFlags (FnLeast _) = [Extremum]
algebraFlags (FnGreatest _) = [Extremum]
algebraFlags (FnText Concat) = [MonoidOp]
algebraFlags (FnSet Union _) = [MonoidOp]
algebraFlags (FnSet Intersection _) = [MonoidOp]
algebraFlags _ = []

hasFlag : AlgebraFlag -> List AlgebraFlag -> Bool
hasFlag _ [] = False
hasFlag f (x :: xs) = if f == x then True else hasFlag f xs

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isLinear : ScalarFn -> Bool
isLinear f = hasFlag Linear (algebraFlags f)

export
isGroupOp : ScalarFn -> Bool
isGroupOp f = hasFlag GroupOp (algebraFlags f)

export
isMonoidOp : ScalarFn -> Bool
isMonoidOp f = hasFlag MonoidOp (algebraFlags f)

export
isExtremum : ScalarFn -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isLinear : (ScalarFn r) -> Bool
isLinear f = hasFlag Linear (algebraFlags f)

export
isGroupOp : (ScalarFn r) -> Bool
isGroupOp f = hasFlag GroupOp (algebraFlags f)

export
isMonoidOp : (ScalarFn r) -> Bool
isMonoidOp f = hasFlag MonoidOp (algebraFlags f)

export
isExtremum : (ScalarFn r) -> Bool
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
isExtremum f = hasFlag Extremum (algebraFlags f)

------------------------------------------------------------------------------------------------------------------------
-- Volatility and leakproofness, as pg_proc states them for the SQL each function prints to

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data Volatility = Immutable | Stable

-- The casts pg_proc marks STABLE: their result depends on DateStyle, TimeZone or lc_monetary.
stableCast : ScalarTy -> ScalarTy -> Bool
stableCast TyTimestamp TyText = True
stableCast TyText TyTimestamp = True
stableCast TyDate TyText = True
stableCast TyText TyDate = True
stableCast TyTimestamp TyDate = True
stableCast TyDate TyTimestamp = True
stableCast TyMoney _ = True
stableCast _ TyMoney = True
stableCast (TyRange _) TyText = True
stableCast TyText (TyRange _) = True
stableCast _ _ = False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A function's volatility as pg_proc states it: immutable, or stable as the built-in it is.
public export
data Volatility = Immutable | Stable StableBuiltin

-- A cast pg_proc marks STABLE (its result depends on DateStyle, TimeZone or lc_monetary), with the types its refusal
-- names: decided over the roster alone, so a proof that a term is immutable names no declaration.
public export
data StableCast : (0 r : Roster) -> Type where
  SCTimestampText, SCTextTimestamp, SCDateText, SCTextDate, SCTimestampDate, SCDateTimestamp : StableCast r
  SCFromMoney : (to : ScalarTy r) -> StableCast r
  SCToMoney : (from : ScalarTy r) -> StableCast r
  SCRangeText : (range : RangeTy r) -> StableCast r
  SCTextRange : (range : RangeTy r) -> StableCast r

||| A function's stability: immutable, or the stable cast it is.
public export
data Stability : (0 r : Roster) -> Type where
  IsImmutable : Stability r
  IsStable : StableCast r -> Stability r

castStability : ScalarTy r -> ScalarTy r -> Stability r
castStability TyTimestamp TyText = IsStable SCTimestampText
castStability TyText TyTimestamp = IsStable SCTextTimestamp
castStability TyDate TyText = IsStable SCDateText
castStability TyText TyDate = IsStable SCTextDate
castStability TyTimestamp TyDate = IsStable SCTimestampDate
castStability TyDate TyTimestamp = IsStable SCDateTimestamp
castStability TyMoney to = IsStable (SCFromMoney to)
castStability from TyMoney = IsStable (SCToMoney from)
castStability (TyRange e) TyText = IsStable (SCRangeText e)
castStability TyText (TyRange e) = IsStable (SCTextRange e)
castStability _ _ = IsImmutable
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

||| Every function here prints to IMMUTABLE SQL (text search under a fixed regconfig, Wall at UTC), except the casts
||| pg_proc marks STABLE (timestamptz, date, money and range to and from text, timestamptz to and from date, money to
||| and from numbers).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnVolatility : ScalarFn -> Volatility
fnVolatility (FnCast from to) = if stableCast from to then Stable else Immutable
fnVolatility _ = Immutable
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnStability : ScalarFn r -> Stability r
fnStability (FnCast from to) = castStability from to
fnStability _ = IsImmutable

||| A stable cast as its refusal names it (the print and refusal boundary).
export
stableBuiltin : (n : RosterSpell r) -> StableCast r -> StableBuiltin
stableBuiltin _ SCTimestampText = CastTimestampText
stableBuiltin _ SCTextTimestamp = CastTextTimestamp
stableBuiltin _ SCDateText = CastDateText
stableBuiltin _ SCTextDate = CastTextDate
stableBuiltin _ SCTimestampDate = CastTimestampDate
stableBuiltin _ SCDateTimestamp = CastDateTimestamp
stableBuiltin n (SCFromMoney to) = CastFromMoney (spellIn n to)
stableBuiltin n (SCToMoney from) = CastToMoney (spellIn n from)
stableBuiltin n (SCRangeText e) = CastRangeText (spellIn n (TyRange e))
stableBuiltin n (SCTextRange e) = CastTextRange (spellIn n (TyRange e))

||| A function's volatility as pg_proc states it, its stable builtin named.
export
fnVolatility : (n : RosterSpell r) -> ScalarFn r -> Volatility
fnVolatility n f = case fnStability f of
  IsImmutable => Immutable
  IsStable c => Stable (stableBuiltin n c)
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

||| Whether a function maps arguments PostgreSQL's `=` equates to results its `=` equates (a = b implies
||| f(a) = f(b)), which congruence closure assumes of every function it relates. Some types' `=` is coarser than their
||| value: numeric's ignores the display scale (1.0 = 1.00) and float's the sign of zero (-0 = 0), and so does `=` on
||| the vectors and ranges over them. A function that reads what `=` ignores observes the representation: their text,
||| float bits, numeric division, root and power (whose result precision follows the operands' display scale), and
||| float division and power (whose sign follows a zero's).
public export
data Congruence = Congruent | ObservesRepresentation

-- Whether `=` at a type is coarser than its value. A refinement or sum of one is decided by its base, which the
-- registry does not see, so it counts as coarse.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
coarseEq : ScalarTy -> Bool
coarseEq (TyNumeric _) = True
coarseEq TyFloat4 = True
coarseEq TyFloat8 = True
coarseEq (TyVector _) = True
coarseEq (TyRange t) = coarseEq t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
coarseEq : (ScalarTy r) -> Bool
coarseEq (TyNumeric _) = True
coarseEq TyFloat4 = True
coarseEq TyFloat8 = True
coarseEq (TyVector _ _) = True
coarseEq (TyRange (RangeBuiltin RangeNumeric)) = True
coarseEq (TyRange (RangeBuiltin _)) = False
coarseEq (TyRange (RangeRefined _ _ _)) = True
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
coarseEq (TyRefinement _) = True
coarseEq (TySum _) = True
coarseEq _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
observesOn : ScalarTy -> Congruence
observesOn t = if coarseEq t then ObservesRepresentation else Congruent

export
fnCongruence : ScalarFn -> Congruence
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
observesOn : (ScalarTy r) -> Congruence
observesOn t = if coarseEq t then ObservesRepresentation else Congruent

export
fnCongruence : (ScalarFn r) -> Congruence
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
fnCongruence FnFloatBits = ObservesRepresentation
fnCongruence (FnCast from TyText) = observesOn from
fnCongruence (FnArith Div t) = observesOn t
fnCongruence (FnArith Power t) = observesOn t
fnCongruence (FnArith Sqrt t) = observesOn t
-- an argument's text is what the digest reads
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fnCongruence (FnFramedSha256 args) = if any coarseEq (forget args) then ObservesRepresentation else Congruent
fnCongruence (FnShard _ args) = if any coarseEq (forget args) then ObservesRepresentation else Congruent
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fnCongruence (FnFramedSha256 args) = if any (coarseEq . sendScalar) (forget args) then ObservesRepresentation else Congruent
fnCongruence (FnShard _ _ args) = if any (coarseEq . sendScalar) (forget args) then ObservesRepresentation else Congruent
-- a float field's bits tell -0 from 0, which `=` equates
fnCongruence (FnSumDigest _) = ObservesRepresentation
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
fnCongruence _ = Congruent

public export
data Leakproof = IsLeakproof | NotLeakproof

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The built-in types whose comparison operators pg_proc marks leakproof.
leakproofCmp : ScalarTy -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether each refinement's `=` is leakproof (the roster's, its base's).
public export
record RefinementEq (0 r : Roster) where
  constructor MkRefinementEq
  eqLeakproof : Slot r KRefinement -> Bool

||| The roster's own: each refinement's base decided it where the roster was built (Roster.refinementEqLeakproof).
export
refinementEqOf : (r : Roster) -> RefinementEq r
refinementEqOf r = MkRefinementEq (\d => index d.slotIx r.refinementEqLeakproof)

||| The built-in types whose comparison operators pg_proc marks leakproof.
export
leakproofCmp : (ScalarTy r) -> Bool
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
leakproofCmp TyBool = True
leakproofCmp TyInt2 = True
leakproofCmp TyInt4 = True
leakproofCmp TyInt8 = True
leakproofCmp TyNatural = True
leakproofCmp TyFloat4 = True
leakproofCmp TyFloat8 = True
leakproofCmp TyMoney = True
leakproofCmp TyText = True
leakproofCmp TyBytea = True
leakproofCmp TySha256 = True
leakproofCmp TyUuid = True
leakproofCmp TyDate = True
leakproofCmp TyTimestamp = True
leakproofCmp TyInet = True
leakproofCmp TyCidr = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
leakproofCmp (TyEnum _ _) = True
leakproofCmp _ = False

||| pg_proc.proleakproof of the operator each function prints to (AxLeakproofCatalog): the comparisons of the
||| built-in scalar types are leakproof; anything that can raise an error on a value is not.
export
fnLeakproof : ScalarFn -> Leakproof
fnLeakproof (FnCompare _ t) = if leakproofCmp t then IsLeakproof else NotLeakproof
fnLeakproof _ = NotLeakproof

||| The PostgreSQL facts a function's SQL relies on.
export
fnAxioms : ScalarFn -> List PgAxiomId
fnAxioms (FnCompare _ TyText) = [AxCUtf8Order, AxBuiltinNullity]
fnAxioms (FnLeast TyText) = [AxCUtf8Order, AxBuiltinNullity]
fnAxioms (FnGreatest TyText) = [AxCUtf8Order, AxBuiltinNullity]
fnAxioms (FnText Matches) = [AxAreEngineLimits, AxBuiltinNullity]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leakproofCmp (TyEnum _) = True
leakproofCmp _ = False

||| pg_proc.proleakproof of the operator each function prints to (AxLeakproofCatalog): the comparisons of the
||| built-in scalar types are leakproof, and a refinement's are its base's (PostgreSQL compares it by its base type's
||| operator); anything that can raise an error on a value is not.
export
fnLeakproof : RefinementEq r -> (ScalarFn r) -> Leakproof
fnLeakproof eq (FnCompare _ (TyRefinement d)) = if eq.eqLeakproof d then IsLeakproof else NotLeakproof
fnLeakproof _ (FnCompare _ t) = if leakproofCmp t then IsLeakproof else NotLeakproof
fnLeakproof _ _ = NotLeakproof

||| The PostgreSQL facts a function's SQL relies on.
export
fnAxioms : (ScalarFn r) -> List PgAxiomId
fnAxioms (FnCompare _ TyText) = [AxCUtf8Order, AxBuiltinNullity]
fnAxioms (FnLeast TyText) = [AxCUtf8Order, AxBuiltinNullity]
fnAxioms (FnGreatest TyText) = [AxCUtf8Order, AxBuiltinNullity]
fnAxioms (FnMatches _) = [AxAreEngineLimits, AxBuiltinNullity]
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
fnAxioms _ = [AxBuiltinNullity]

------------------------------------------------------------------------------------------------------------------------
-- The one canonical key: injective, so fnKey f == fnKey g exactly when f and g are one function

-- A length-prefixed text, so concatenations of keys never collide.
framed : String -> String
framed s = show (length s) ++ ":" ++ s

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
tyKey : ScalarTy -> String
tyKey t = framed (scalarTyKey t)
=======
tyKey : (n : RosterSpell r) -> ScalarTy r -> String
tyKey n t = framed (spellingText (spellIn n t))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
tyKey : (n : RosterSpell r) -> ScalarTy r -> String
tyKey n t = framed (spellingText (spellIn n t))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
tyKey : (n : RosterSpell r) -> ScalarTy r -> String
tyKey n t = framed (spellingText (spellIn n t))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tyKey : (n : RosterSpell r) -> ScalarTy r -> String
tyKey n t = framed (spellingText (spellIn n t))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

cmpKey : CmpOp -> String
cmpKey CmpEq = "eq"
cmpKey CmpNe = "ne"
cmpKey CmpLt = "lt"
cmpKey CmpLe = "le"
cmpKey CmpGt = "gt"
cmpKey CmpGe = "ge"

arithKey : ArithOp -> String
arithKey Add = "add"
arithKey Sub = "sub"
arithKey Mul = "mul"
arithKey Div = "div"
arithKey Mod = "mod"
arithKey Neg = "neg"
arithKey Quot = "quot"
arithKey Abs = "abs"
arithKey Sign = "sign"
arithKey Round = "round"
arithKey Trunc = "trunc"
arithKey Ceil = "ceil"
arithKey Floor = "floor"
arithKey Gcd = "gcd"
arithKey Lcm = "lcm"
arithKey Power = "power"
arithKey Sqrt = "sqrt"
arithKey WidthBucket = "widthBucket"
arithKey MinScale = "minScale"

textKey : TextOp -> String
textKey CharLength = "charLength"
textKey OctetLength = "octetLength"
textKey Utf16Length = "utf16Length"
textKey Concat = "concat"
textKey StartsWith = "startsWith"
textKey EndsWith = "endsWith"
textKey Contains = "contains"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
textKey Matches = "matches"
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
textKey Translate = "translate"
textKey LowerAscii = "lowerAscii"
textKey Lowercase = "lowercase"
textKey Collapse = "collapse"
textKey ResolveReference = "resolveReference"
textKey CutBefore = "cutBefore"
textKey CutFrom = "cutFrom"
textKey Trim = "trim"
textKey Replace = "replace"
textKey IsXsdPattern = "isXsdPattern"
textKey ParseFloat8 = "parseFloat8"
textKey ParseNumeric = "parseNumeric"
textKey Utf8Text = "utf8Text"
textKey FromBase64 = "fromBase64"
textKey Sha256Text = "sha256Text"
textKey Sha256Bytes = "sha256Bytes"

searchKey : SearchOp -> String
searchKey TextDocument = "textDocument"
searchKey WebsearchMatches = "websearchMatches"
searchKey PlainMatches = "plainMatches"
searchKey WebsearchRank = "websearchRank"
searchKey PlainRank = "plainRank"
searchKey WebsearchRankCd = "websearchRankCd"
searchKey PlainRankCd = "plainRankCd"

configKey : SearchConfig -> String
configKey SearchSimple = "simple"
configKey SearchEnglish = "english"

orderKey : OrderState -> String
orderKey Unordered = "unordered"
orderKey Ordered = "ordered"

setKey : SetOp -> String
setKey Union = "union"
setKey Intersection = "intersection"
setKey Difference = "difference"
setKey Cardinality = "cardinality"
setKey Subset = "subset"
setKey Disjoint = "disjoint"

netKey : NetOp -> String
netKey NetWithin = "netWithin"
netKey NetStrictlyWithin = "netStrictlyWithin"
netKey NetContains = "netContains"
netKey NetStrictlyContains = "netStrictlyContains"
netKey NetOverlaps = "netOverlaps"

netTyKey : NetTy -> String
netTyKey NetInet = "inet"
netTyKey NetCidr = "cidr"

rangeKey : RangeOp -> String
rangeKey Lower = "lower"
rangeKey Upper = "upper"
rangeKey Width = "width"
rangeKey PointIn = "pointIn"
rangeKey Allen = "allen"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
endpointKey : RangeEndpoint -> String
endpointKey EndInt4 = "int4"
endpointKey EndInt8 = "int8"
endpointKey EndNumeric = "numeric"
endpointKey EndDate = "date"
endpointKey EndTimestamp = "timestamptz"

timeKey : TimeOp -> String
timeKey Wall = "wall"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
timeKey : TimeOp -> String
timeKey Wall = "wall"
timeKey (Epoch ResolutionMicros) = "epochMicros"
timeKey (Epoch ResolutionMillis) = "epochMillis"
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
timeKey EpochDay = "epochDay"
timeKey DateOfEpochDay = "dateOfEpochDay"
timeKey PlusMillis = "plusMillis"
timeKey UtcHour = "utcHour"

qualKey : QualName -> String
qualKey (MkQualName (MkSchemaName s) n) = framed s ++ framed n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The function's canonical key: its name and every type argument (each Types' scalarTyKey, length-framed, typmods
||| included). Injective.
export
fnKey : ScalarFn -> String
fnKey (FnCompare op t) = "compare." ++ cmpKey op ++ "(" ++ tyKey t ++ ")"
fnKey (FnLeast t) = "least(" ++ tyKey t ++ ")"
fnKey (FnGreatest t) = "greatest(" ++ tyKey t ++ ")"
fnKey (FnArith op t) = "arith." ++ arithKey op ++ "(" ++ tyKey t ++ ")"
fnKey (FnText op) = "text." ++ textKey op
fnKey (FnSearch op c) = "search." ++ searchKey op ++ "(" ++ configKey c ++ ")"
fnKey (FnSet op q) = "set." ++ setKey op ++ "(" ++ qualKey q ++ ")"
fnKey (FnSingleton q o) = "set.singleton(" ++ qualKey q ++ orderKey o ++ ")"
fnKey (FnNet op l r) = "net." ++ netKey op ++ "(" ++ netTyKey l ++ "," ++ netTyKey r ++ ")"
fnKey (FnRange op e) = "range." ++ rangeKey op ++ "(" ++ endpointKey e ++ ")"
fnKey (FnTime op) = "time." ++ timeKey op
fnKey FnFloatBits = "float.bits"
fnKey (FnCosineDistance d) = "vector.cosineDistance(" ++ show d ++ ")"
fnKey (FnCast from to) = "cast(" ++ tyKey from ++ tyKey to ++ ")"
fnKey (FnFramedSha256 args) = "framedSha256(" ++ concatMap tyKey (forget args) ++ ")"
fnKey (FnShard n args) = "shard(" ++ show n ++ ":" ++ concatMap tyKey (forget args) ++ ")"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The function's canonical key: its name and every type argument (each TypeSpelling's spellingText, length-framed, typmods
||| included). Injective.
export
fnKey : (n : RosterSpell r) -> ScalarFn r -> String
fnKey n (FnCompare op t) = "compare." ++ cmpKey op ++ "(" ++ tyKey n t ++ ")"
fnKey n (FnLeast t) = "least(" ++ tyKey n t ++ ")"
fnKey n (FnGreatest t) = "greatest(" ++ tyKey n t ++ ")"
fnKey n (FnArith op t) = "arith." ++ arithKey op ++ "(" ++ tyKey n t ++ ")"
fnKey n (FnText op) = "text." ++ textKey op
fnKey n (FnSearch op c) = "search." ++ searchKey op ++ "(" ++ configKey c ++ ")"
fnKey n (FnSet op q) = "set." ++ setKey op ++ "(" ++ qualKey (n.slotName q) ++ ")"
fnKey n (FnSingleton q) = "set.singleton(" ++ qualKey (n.slotName q) ++ orderKey (n.enumOrder q) ++ ")"
fnKey n (FnNet op l r) = "net." ++ netKey op ++ "(" ++ netTyKey l ++ "," ++ netTyKey r ++ ")"
fnKey n (FnRange op e) = "range." ++ rangeKey op ++ "(" ++ tyKey n (TyRange e) ++ ")"
fnKey n (FnTime op) = "time." ++ timeKey op
fnKey n FnFloatBits = "float.bits"
fnKey n (FnCosineDistance d _) = "vector.cosineDistance(" ++ show d ++ ")"
fnKey n (FnMatches m) = "text.matches(" ++ (if m.caseless then "i" else "") ++ (if m.dotAll then "s" else "") ++ ")"
fnKey n (FnCast from to) = "cast(" ++ tyKey n from ++ tyKey n to ++ ")"
fnKey n (FnAtBase q base _) = "atBase(" ++ qualKey (n.slotName q) ++ tyKey n base ++ ")"
fnKey n (FnAsRefinement q base) = "asRefinement(" ++ qualKey (n.slotName q) ++ tyKey n base ++ ")"
fnKey n (FnFramedSha256 args) = "framedSha256(" ++ concatMap (tyKey n . sendScalar) (forget args) ++ ")"
fnKey n (FnShard c _ args) = "shard(" ++ show c ++ ":" ++ concatMap (tyKey n . sendScalar) (forget args) ++ ")"
fnKey n (FnSumDigest i) = "sumDigest(" ++ qualKey (n.slotName i.sum) ++ ")"
fnKey n (FnHmacSha256 k m) = "hmacSha256(" ++ show (hmacInputRank k) ++ "," ++ show (hmacInputRank m) ++ ")"


------------------------------------------------------------------------------------------------------------------------
-- The one order: structural (each operator by its declared position, then each argument), so two functions compare
-- equal exactly when they are one function, with no text in between.

-- An operator's declared position: the order its type lists it in.
cmpRank : CmpOp -> Nat
cmpRank CmpEq = 0
cmpRank CmpNe = 1
cmpRank CmpLt = 2
cmpRank CmpLe = 3
cmpRank CmpGt = 4
cmpRank CmpGe = 5

arithRank : ArithOp -> Nat
arithRank Add = 0
arithRank Sub = 1
arithRank Mul = 2
arithRank Div = 3
arithRank Mod = 4
arithRank Neg = 5
arithRank Quot = 6
arithRank Abs = 7
arithRank Sign = 8
arithRank Round = 9
arithRank Trunc = 10
arithRank Ceil = 11
arithRank Floor = 12
arithRank Gcd = 13
arithRank Lcm = 14
arithRank Power = 15
arithRank Sqrt = 16
arithRank WidthBucket = 17
arithRank MinScale = 18

textRank : TextOp -> Nat
textRank CharLength = 0
textRank OctetLength = 1
textRank Utf16Length = 2
textRank Concat = 3
textRank StartsWith = 4
textRank EndsWith = 5
textRank Contains = 6
textRank Translate = 8
textRank LowerAscii = 9
textRank Lowercase = 10
textRank Collapse = 11
textRank ResolveReference = 12
textRank CutBefore = 13
textRank CutFrom = 14
textRank Trim = 15
textRank Replace = 16
textRank IsXsdPattern = 17
textRank ParseFloat8 = 18
textRank ParseNumeric = 19
textRank Utf8Text = 20
textRank FromBase64 = 21
textRank Sha256Text = 22
textRank Sha256Bytes = 23

searchRank : SearchOp -> Nat
searchRank TextDocument = 0
searchRank WebsearchMatches = 1
searchRank PlainMatches = 2
searchRank WebsearchRank = 3
searchRank PlainRank = 4
searchRank WebsearchRankCd = 5
searchRank PlainRankCd = 6

setRank : SetOp -> Nat
setRank Union = 0
setRank Intersection = 1
setRank Difference = 2
setRank Cardinality = 3
setRank Subset = 4
setRank Disjoint = 5

netRank : NetOp -> Nat
netRank NetWithin = 0
netRank NetStrictlyWithin = 1
netRank NetContains = 2
netRank NetStrictlyContains = 3
netRank NetOverlaps = 4

netTyRank : NetTy -> Nat
netTyRank NetInet = 0
netTyRank NetCidr = 1

rangeRank : RangeOp -> Nat
rangeRank Lower = 0
rangeRank Upper = 1
rangeRank Width = 2
rangeRank PointIn = 3
rangeRank Allen = 4

timeRank : TimeOp -> Nat
timeRank Wall = 0
timeRank (Epoch ResolutionMillis) = 1
timeRank (Epoch ResolutionMicros) = 2
timeRank EpochDay = 3
timeRank DateOfEpochDay = 4
timeRank PlusMillis = 5
timeRank UtcHour = 6

endpointCompare : (RangeTy r) -> (RangeTy r) -> Ordering
endpointCompare a b = compare (toCode a) (toCode b)

fnTag : (ScalarFn r) -> Nat
fnTag (FnCompare _ _) = 0
fnTag (FnLeast _) = 1
fnTag (FnGreatest _) = 2
fnTag (FnArith _ _) = 3
fnTag (FnText _) = 4
fnTag (FnSearch _ _) = 5
fnTag (FnSet _ _) = 6
fnTag (FnSingleton _) = 7
fnTag (FnNet _ _ _) = 8
fnTag (FnRange _ _) = 9
fnTag (FnTime _) = 10
fnTag FnFloatBits = 11
fnTag (FnCosineDistance _ _) = 12
fnTag (FnCast _ _) = 13
fnTag (FnAtBase _ _ _) = 14
fnTag (FnFramedSha256 _) = 15
fnTag (FnShard _ _ _) = 16
fnTag (FnMatches _) = 17
fnTag (FnSumDigest _) = 18
fnTag (FnHmacSha256 _ _) = 19
fnTag (FnAsRefinement _ _) = 20

||| The structural order of functions: by constructor, then by each argument (types by Types' structural order).
export
fnCompare : (ScalarFn r) -> (ScalarFn r) -> Ordering
fnCompare (FnCompare o t) (FnCompare p u) = thenCompare (compare (cmpRank o) (cmpRank p)) (compare t u)
fnCompare (FnLeast t) (FnLeast u) = compare t u
fnCompare (FnGreatest t) (FnGreatest u) = compare t u
fnCompare (FnArith o t) (FnArith p u) = thenCompare (compare (arithRank o) (arithRank p)) (compare t u)
fnCompare (FnText o) (FnText p) = compare (textRank o) (textRank p)
fnCompare (FnSearch o c) (FnSearch p d) = thenCompare (compare (searchRank o) (searchRank p)) (compare c d)
fnCompare (FnSet o q) (FnSet p q') = thenCompare (compare (setRank o) (setRank p)) (compare q q')
fnCompare (FnSingleton q) (FnSingleton p) = compare q p
fnCompare (FnNet o a b) (FnNet p c d) =
  thenCompare (compare (netRank o) (netRank p)) (thenCompare (compare (netTyRank a) (netTyRank c)) (compare (netTyRank b) (netTyRank d)))
fnCompare (FnRange o e) (FnRange p f) = thenCompare (compare (rangeRank o) (rangeRank p)) (endpointCompare e f)
fnCompare (FnTime o) (FnTime p) = compare (timeRank o) (timeRank p)
fnCompare FnFloatBits FnFloatBits = EQ
fnCompare (FnCosineDistance a _) (FnCosineDistance b _) = compare a b
fnCompare (FnMatches a) (FnMatches b) = compare (toCode a) (toCode b)
fnCompare (FnCast a b) (FnCast c d) = thenCompare (compare a c) (compare b d)
-- a refinement's values are its declaration's: one refinement, one interval
fnCompare (FnAtBase q a _) (FnAtBase q' b _) = thenCompare (compare q q') (compare a b)
fnCompare (FnAsRefinement q a) (FnAsRefinement q' b) = thenCompare (compare q q') (compare a b)
fnCompare (FnFramedSha256 as) (FnFramedSha256 bs) = compare (map sendScalar (forget as)) (map sendScalar (forget bs))
fnCompare (FnShard n _ as) (FnShard m _ bs) =
  thenCompare (compare n m) (compare (map sendScalar (forget as)) (map sendScalar (forget bs)))
-- a sum's image is its declaration's: one sum, one image
fnCompare (FnSumDigest i) (FnSumDigest j) = compare i.sum j.sum
fnCompare (FnHmacSha256 k m) (FnHmacSha256 k' m') = thenCompare (compare (hmacInputRank k) (hmacInputRank k')) (compare (hmacInputRank m) (hmacInputRank m'))
fnCompare f g = compare (fnTag f) (fnTag g)

export
Eq (ScalarFn r) where
  f == g = fnCompare f g == EQ

export
Ord (ScalarFn r) where
  compare = fnCompare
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
