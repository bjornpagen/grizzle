<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| Text encodings of bytes: lowercase hexadecimal, lowercase unpadded base32 and padded base64 (RFC 4648), each with its strict
=======
||| Text encodings of bytes: lowercase hexadecimal and lowercase unpadded base32 (RFC 4648), each with its strict
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| Text encodings of bytes: lowercase hexadecimal and lowercase unpadded base32 (RFC 4648), each with its strict
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| Text encodings of bytes: lowercase hexadecimal and lowercase unpadded base32 (RFC 4648), each with its strict
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| left inverse (only the canonical spelling decodes).
module Grizzle.Encoding.Text

import Data.List
import Data.Bits
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import Grizzle.Base.Ascii
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

------------------------------------------------------------------------------
-- Hexadecimal
------------------------------------------------------------------------------

hexDigit : Bits8 -> Char
hexDigit n = if n < 10 then chr (cast n + 48) else chr (cast n + 87)

||| Bytes as lowercase hexadecimal, two digits a byte.
export
hex : Bytes -> String
hex bs = pack (go (bytesToList bs))
  where
    go : List Bits8 -> List Char
    go [] = []
    go (b :: rest) = hexDigit (shiftR b 4) :: hexDigit (b .&. 0xF) :: go rest

hexValue : Char -> Lookup Bits8
hexValue c =
  let n = ord c
   in if andB (n >= 48) (n <= 57) then Found (cast (n - 48))
      else if andB (n >= 97) (n <= 102) then Found (cast (n - 87))
      else Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Bytes read back from their spelling, or why the spelling is not canonical.
public export
data TextRead : Type where
  ReadBytes : Bytes -> TextRead
  ||| A length no canonical spelling has.
  BadLength : (length : Nat) -> TextRead
  ||| A character outside the alphabet, at its offset.
  BadCharacter : (offset : Nat) -> Char -> TextRead
  ||| A final character whose spare bits are not zero.
  NonZeroSpareBits : TextRead

||| Bytes from their lowercase hexadecimal spelling; an odd length is refused before any character is read.
export
fromHex : String -> TextRead
fromHex s =
  let n = length s
   in if n `mod` 2 /= 0 then BadLength n else go (unpack s) 0 newBuilder
  where
    go : List Char -> Nat -> ByteBuilder -> TextRead
    go [] _ acc = ReadBytes (builtBytes acc)
    go [c] off _ = BadCharacter off c
    go (a :: b :: rest) off acc = case hexValue a of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The text encodings of bytes.
public export
data ByteEncoding = Hex | Base32

||| Bytes read back from their spelling in an encoding, or why the spelling is not canonical. Spare bits exist only in
||| base32 (hexadecimal spells whole bytes), so a hexadecimal read cannot report them.
public export
data TextRead : ByteEncoding -> Type where
  ReadBytes : Bytes -> TextRead enc
  ||| A length no canonical spelling has.
  BadLength : (length : Nat) -> TextRead enc
  ||| A character outside the alphabet, at its offset.
  BadCharacter : (offset : Nat) -> Char -> TextRead enc
  ||| A final character whose spare bits are not zero.
  NonZeroSpareBits : TextRead Base32

-- A spelling as its pairs of characters, or odd.
data PairSplit = EvenPairs (List (Char, Char)) | OddLength

pairsOf : List Char -> PairSplit
pairsOf [] = EvenPairs []
pairsOf [_] = OddLength
pairsOf (a :: b :: r) = case pairsOf r of
  EvenPairs ps => EvenPairs ((a, b) :: ps)
  OddLength => OddLength

||| Bytes from their lowercase hexadecimal spelling; an odd length is refused before any character is read.
export
fromHex : String -> TextRead Hex
fromHex s = case pairsOf (unpack s) of
  OddLength => BadLength (length s)
  EvenPairs ps => go ps 0 newBuilder
  where
    go : List (Char, Char) -> Nat -> ByteBuilder -> TextRead Hex
    go [] _ acc = ReadBytes (builtBytes acc)
    go ((a, b) :: rest) off acc = case hexValue a of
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
      Missing => BadCharacter off a
      Found x => case hexValue b of
        Missing => BadCharacter (S off) b
        Found y => go rest (off + 2) (pushByte (shiftL x 4 .|. y) acc)

------------------------------------------------------------------------------
-- Base32 (RFC 4648 alphabet, lowercase, unpadded)
------------------------------------------------------------------------------

base32Char : Bits32 -> Char
base32Char n = if n < 26 then chr (cast n + 97) else chr (cast n + 24)

base32Value : Char -> Lookup Bits32
base32Value c =
  let n = ord c
   in if andB (n >= 97) (n <= 122) then Found (cast (n - 97))
      else if andB (n >= 50) (n <= 55) then Found (cast (n - 24))
      else Missing

||| Bytes as lowercase unpadded base32: 8 characters per 5 bytes, a final partial group's spare bits zero.
export
base32 : Bytes -> String
base32 bs = pack (go (bytesToList bs) 0 0)
  where
    -- acc holds `bits` pending bits (fewer than 5 after each byte), most significant first
    go : List Bits8 -> Bits32 -> Bits32 -> List Char
    go [] acc bits = if bits == 0 then [] else [base32Char (prim__shl_Bits32 acc (5 - bits) .&. 31)]
    go (b :: rest) acc bits =
      let acc' = prim__shl_Bits32 acc 8 .|. cast b
          bits' = bits + 8
       in if bits' >= 10
            then base32Char (prim__shr_Bits32 acc' (bits' - 5) .&. 31)
                   :: base32Char (prim__shr_Bits32 acc' (bits' - 10) .&. 31)
                   :: go rest (acc' .&. (prim__shl_Bits32 1 (bits' - 10) - 1)) (bits' - 10)
            else base32Char (prim__shr_Bits32 acc' (bits' - 5) .&. 31)
                   :: go rest (acc' .&. (prim__shl_Bits32 1 (bits' - 5) - 1)) (bits' - 5)

||| Bytes from their canonical base32 spelling: a length of 1, 3 or 6 mod 8 is refused before any character is read,
||| as are a character outside the alphabet and spare bits that are not zero.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fromBase32 : String -> TextRead
=======
fromBase32 : String -> TextRead Base32
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fromBase32 : String -> TextRead Base32
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fromBase32 : String -> TextRead Base32
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fromBase32 : String -> TextRead Base32
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fromBase32 s =
  let n = length s
      r = n `mod` 8
   in if orB (r == 1) (orB (r == 3) (r == 6)) then BadLength n else go (unpack s) 0 0 0 newBuilder
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    go : List Char -> Nat -> Bits32 -> Bits32 -> ByteBuilder -> TextRead
=======
    go : List Char -> Nat -> Bits32 -> Bits32 -> ByteBuilder -> TextRead Base32
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    go : List Char -> Nat -> Bits32 -> Bits32 -> ByteBuilder -> TextRead Base32
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    go : List Char -> Nat -> Bits32 -> Bits32 -> ByteBuilder -> TextRead Base32
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    go : List Char -> Nat -> Bits32 -> Bits32 -> ByteBuilder -> TextRead Base32
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go [] _ acc bits out = if acc == 0 then ReadBytes (builtBytes out) else NonZeroSpareBits
    go (c :: rest) off acc bits out = case base32Value c of
      Missing => BadCharacter off c
      Found v =>
        let acc' = prim__shl_Bits32 acc 5 .|. v
            bits' = bits + 5
         in if bits' >= 8
              then go rest (S off) (acc' .&. (prim__shl_Bits32 1 (bits' - 8) - 1)) (bits' - 8) (pushByte (cast (prim__shr_Bits32 acc' (bits' - 8))) out)
              else go rest (S off) acc' bits' out
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

------------------------------------------------------------------------------
-- Base64 (RFC 4648 section 4, padded)
------------------------------------------------------------------------------

base64Char : Bits32 -> AsciiChar
base64Char n =
  case checkBool (isPrintableAscii c) of
    IsTrue ok => MkAsciiChar c ok
    IsFalse _ => ascii 'A'
  where
    c : Char
    c = if n < 26 then chr (cast n + 65)
        else if n < 52 then chr (cast n + 71)
        else if n < 62 then chr (cast n - 4)
        else if n == 62 then '+'
        else '/'

padding : AsciiChar
padding = ascii '='

base64Value : Char -> Lookup Bits32
base64Value c =
  let n = ord c
   in if andB (n >= 65) (n <= 90) then Found (cast (n - 65))
      else if andB (n >= 97) (n <= 122) then Found (cast (n - 71))
      else if andB (n >= 48) (n <= 57) then Found (cast (n + 4))
      else if c == '+' then Found 62
      else if c == '/' then Found 63
      else Missing

||| Bytes as padded base64 (RFC 4648 section 4): 4 characters per 3 bytes, a final partial group padded with `=` and its
||| spare bits zero, the one spelling `fromBase64` reads back.
export
base64 : Bytes -> AsciiText
base64 bs = go (bytesToList bs)
  where
    sextet : Bits32 -> Bits32 -> AsciiChar
    sextet w shift = base64Char (prim__shr_Bits32 w shift .&. 63)
    go : List Bits8 -> AsciiText
    go [] = []
    go [a] = let w = prim__shl_Bits32 (cast a) 16 in [sextet w 18, sextet w 12, padding, padding]
    go [a, b] = let w = prim__shl_Bits32 (cast a) 16 .|. prim__shl_Bits32 (cast b) 8 in
                  [sextet w 18, sextet w 12, sextet w 6, padding]
    go (a :: b :: c :: rest) =
      let w = prim__shl_Bits32 (cast a) 16 .|. prim__shl_Bits32 (cast b) 8 .|. cast c in
        sextet w 18 :: sextet w 12 :: sextet w 6 :: sextet w 0 :: go rest

||| Bytes from characters spelling them in padded base64, or none: a length not a multiple of 4, a character outside
||| the alphabet, or padding anywhere but the last one or two characters. Spare bits are not read; a caller that holds
||| only the canonical spelling compares base64 of the bytes with the characters it read.
export
fromBase64 : List Char -> Lookup Bytes
fromBase64 cs = go cs newBuilder
  where
    v : Char -> Lookup Bits32
    v = base64Value
    go : List Char -> ByteBuilder -> Lookup Bytes
    go [] out = Found (builtBytes out)
    go [a, b, '=', '='] out = case (v a, v b) of
      (Found x, Found y) => let w = prim__shl_Bits32 x 18 .|. prim__shl_Bits32 y 12 in
                              Found (builtBytes (pushByte (cast (prim__shr_Bits32 w 16)) out))
      _ => Missing
    go [a, b, c, '='] out = case (v a, v b, v c) of
      (Found x, Found y, Found z) =>
        let w = prim__shl_Bits32 x 18 .|. prim__shl_Bits32 y 12 .|. prim__shl_Bits32 z 6 in
          Found (builtBytes (pushByte (cast (prim__shr_Bits32 w 8 .&. 255)) (pushByte (cast (prim__shr_Bits32 w 16)) out)))
      _ => Missing
    go (a :: b :: c :: d :: rest) out = case (v a, v b, v c, v d) of
      (Found x, Found y, Found z, Found t) =>
        let w = prim__shl_Bits32 x 18 .|. prim__shl_Bits32 y 12 .|. prim__shl_Bits32 z 6 .|. t in
          go rest (pushByte (cast (w .&. 255)) (pushByte (cast (prim__shr_Bits32 w 8 .&. 255)) (pushByte (cast (prim__shr_Bits32 w 16)) out)))
      _ => Missing
    go _ _ = Missing

------------------------------------------------------------------------------
-- UTF-8 (RFC 3629)
------------------------------------------------------------------------------

||| Whether bytes are well-formed UTF-8 (RFC 3629 and Unicode's table 3-7): each scalar value in its shortest form, no
||| surrogate, nothing past U+10FFFF, no sequence cut short. Its normalization is not asked.
export
isUtf8 : Bytes -> Bool
isUtf8 bs = go (bytesToList bs)
  where
    cont : Bits8 -> Bool
    cont b = andB (b >= 0x80) (b <= 0xBF)
    within : Bits8 -> Bits8 -> Bits8 -> Bool
    within lo hi b = andB (b >= lo) (b <= hi)
    go : List Bits8 -> Bool
    go [] = True
    go (a :: rest) =
      if a <= 0x7F then go rest
      else if within 0xC2 0xDF a then case rest of
        (b :: r) => andB (cont b) (go r)
        _ => False
      else if a == 0xE0 then case rest of
        (b :: c :: r) => andB (within 0xA0 0xBF b) (andB (cont c) (go r))
        _ => False
      else if orB (within 0xE1 0xEC a) (within 0xEE 0xEF a) then case rest of
        (b :: c :: r) => andB (cont b) (andB (cont c) (go r))
        _ => False
      else if a == 0xED then case rest of
        (b :: c :: r) => andB (within 0x80 0x9F b) (andB (cont c) (go r))
        _ => False
      else if a == 0xF0 then case rest of
        (b :: c :: d :: r) => andB (within 0x90 0xBF b) (andB (cont c) (andB (cont d) (go r)))
        _ => False
      else if within 0xF1 0xF3 a then case rest of
        (b :: c :: d :: r) => andB (cont b) (andB (cont c) (andB (cont d) (go r)))
        _ => False
      else if a == 0xF4 then case rest of
        (b :: c :: d :: r) => andB (within 0x80 0x8F b) (andB (cont c) (andB (cont d) (go r)))
        _ => False
      else False
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
