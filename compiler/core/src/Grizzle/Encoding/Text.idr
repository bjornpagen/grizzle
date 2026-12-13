module Grizzle.Encoding.Text

import Data.Bits
import Data.Fin
import Data.String
import Grizzle.Base.Bytes

%default total

public export data Utf8Decode
  = Utf8Ok String
  | Utf8Invalid Nat

public export data Utf8Count
  = Utf8CountOk Nat
  | Utf8CountInvalid Nat

public export data HexDecode
  = HexOk Bytes
  | HexOddLength Nat
  | HexBadChar Nat Char

public export data Base32Decode
  = Base32Ok Bytes
  | Base32BadLength Nat
  | Base32BadChar Nat Char
  | Base32NonZeroPad

public export data HexDigit = HexVal Bits8 | HexBad
public export data Base32Digit = B32Val Bits8 | B32Bad

-- UTF-8 scalar sizing and validation

public export utf8CodePointBytes : Bits32 -> Nat
utf8CodePointBytes cp =
  if cp <= 0x7f then 1
  else if cp <= 0x7ff then 2
  else if cp <= 0xffff then 3
  else 4

public export utf8CharBytes : Char -> Nat
utf8CharBytes c =
  let cp = ord c
  in if cp <= 0x7f then 1
     else if cp <= 0x7ff then 2
     else if cp <= 0xffff then 3
     else 4

||| Exact UTF-8 byte length of a string.
public export utf8Length : String -> Nat
utf8Length s = go 0 (unpack s)
  where
    go : Nat -> List Char -> Nat
    go acc [] = acc
    go acc (c :: cs) = go (acc + utf8CharBytes c) cs

public export isUnicodeScalar : Int -> Bool
isUnicodeScalar cp =
  cp >= 0 && cp <= 0x10ffff && not (cp >= 0xd800 && cp <= 0xdfff)

export utf8ValidString : String -> Bool
utf8ValidString s = go (unpack s)
  where
    go : List Char -> Bool
    go [] = True
    go (c :: cs) = if isUnicodeScalar (ord c) then go cs else False

-- RFC 3629 UTF-8 byte-stream DFA

data Utf8State
  = SAccept | SCont1 | SCont2 | SCont3
  | SE0 | SED | SF0 | SF4 | SReject

utf8Step : Utf8State -> Bits8 -> Utf8State
utf8Step SAccept b =
  if b <= 0x7f then SAccept
  else if b >= 0xc2 && b <= 0xdf then SCont1
  else if b == 0xe0 then SE0
  else if (b >= 0xe1 && b <= 0xec) || (b >= 0xee && b <= 0xef) then SCont2
  else if b == 0xed then SED
  else if b == 0xf0 then SF0
  else if b >= 0xf1 && b <= 0xf3 then SCont3
  else if b == 0xf4 then SF4
  else SReject
utf8Step SCont1 b = if b >= 0x80 && b <= 0xbf then SAccept else SReject
utf8Step SCont2 b = if b >= 0x80 && b <= 0xbf then SCont1 else SReject
utf8Step SCont3 b = if b >= 0x80 && b <= 0xbf then SCont2 else SReject
utf8Step SE0 b = if b >= 0xa0 && b <= 0xbf then SCont1 else SReject
utf8Step SED b = if b >= 0x80 && b <= 0x9f then SCont1 else SReject
utf8Step SF0 b = if b >= 0x90 && b <= 0xbf then SCont2 else SReject
utf8Step SF4 b = if b >= 0x80 && b <= 0x8f then SCont2 else SReject
utf8Step SReject _ = SReject

-- Lowercase hexadecimal primitives

export hexNibble : Bits8 -> Char
hexNibble b = case b .&. 0x0f of
  0 => '0'
  1 => '1'
  2 => '2'
  3 => '3'
  4 => '4'
  5 => '5'
  6 => '6'
  7 => '7'
  8 => '8'
  9 => '9'
  10 => 'a'
  11 => 'b'
  12 => 'c'
  13 => 'd'
  14 => 'e'
  _ => 'f'

export parseHexDigit : Char -> HexDigit
parseHexDigit '0' = HexVal 0
parseHexDigit '1' = HexVal 1
parseHexDigit '2' = HexVal 2
parseHexDigit '3' = HexVal 3
parseHexDigit '4' = HexVal 4
parseHexDigit '5' = HexVal 5
parseHexDigit '6' = HexVal 6
parseHexDigit '7' = HexVal 7
parseHexDigit '8' = HexVal 8
parseHexDigit '9' = HexVal 9
parseHexDigit 'a' = HexVal 10
parseHexDigit 'b' = HexVal 11
parseHexDigit 'c' = HexVal 12
parseHexDigit 'd' = HexVal 13
parseHexDigit 'e' = HexVal 14
parseHexDigit 'f' = HexVal 15
parseHexDigit _ = HexBad

export hexByte : Bits8 -> String
hexByte b = pack [hexNibble (shiftR b 4), hexNibble (b .&. 0x0f)]

export hexCodeUnit : Bits16 -> String
hexCodeUnit u =
  pack
    [ hexNibble (cast (shiftR u 12))
    , hexNibble (cast ((shiftR u 8) .&. 0x0f))
    , hexNibble (cast ((shiftR u 4) .&. 0x0f))
    , hexNibble (cast (u .&. 0x0f))
    ]

-- Lowercase unpadded RFC 4648 base32 primitives (PostgreSQL-identifier safe)

export base32Char : Bits8 -> Char
base32Char b = case b .&. 0x1f of
  0 => 'a'
  1 => 'b'
  2 => 'c'
  3 => 'd'
  4 => 'e'
  5 => 'f'
  6 => 'g'
  7 => 'h'
  8 => 'i'
  9 => 'j'
  10 => 'k'
  11 => 'l'
  12 => 'm'
  13 => 'n'
  14 => 'o'
  15 => 'p'
  16 => 'q'
  17 => 'r'
  18 => 's'
  19 => 't'
  20 => 'u'
  21 => 'v'
  22 => 'w'
  23 => 'x'
  24 => 'y'
  25 => 'z'
  26 => '2'
  27 => '3'
  28 => '4'
  29 => '5'
  30 => '6'
  _ => '7'

export parseBase32Char : Char -> Base32Digit
parseBase32Char 'a' = B32Val 0
parseBase32Char 'b' = B32Val 1
parseBase32Char 'c' = B32Val 2
parseBase32Char 'd' = B32Val 3
parseBase32Char 'e' = B32Val 4
parseBase32Char 'f' = B32Val 5
parseBase32Char 'g' = B32Val 6
parseBase32Char 'h' = B32Val 7
parseBase32Char 'i' = B32Val 8
parseBase32Char 'j' = B32Val 9
parseBase32Char 'k' = B32Val 10
parseBase32Char 'l' = B32Val 11
parseBase32Char 'm' = B32Val 12
parseBase32Char 'n' = B32Val 13
parseBase32Char 'o' = B32Val 14
parseBase32Char 'p' = B32Val 15
parseBase32Char 'q' = B32Val 16
parseBase32Char 'r' = B32Val 17
parseBase32Char 's' = B32Val 18
parseBase32Char 't' = B32Val 19
parseBase32Char 'u' = B32Val 20
parseBase32Char 'v' = B32Val 21
parseBase32Char 'w' = B32Val 22
parseBase32Char 'x' = B32Val 23
parseBase32Char 'y' = B32Val 24
parseBase32Char 'z' = B32Val 25
parseBase32Char '2' = B32Val 26
parseBase32Char '3' = B32Val 27
parseBase32Char '4' = B32Val 28
parseBase32Char '5' = B32Val 29
parseBase32Char '6' = B32Val 30
parseBase32Char '7' = B32Val 31
parseBase32Char _ = B32Bad

-- Bytes codecs

export base32 : Bytes -> String
-- HOLE base32_bytes: encode Bytes as lowercase unpadded RFC 4648 base32 via base32Char (5 bytes -> 8 chars, zero-padded trailing bits)
base32 bs = ?base32_bytes

export fromBase32 : String -> Base32Decode
-- HOLE fromBase32_str: canonical left inverse of base32 via parseBase32Char; rejects lengths with mod 8 in {1,3,6}, bad chars, and non-zero trailing pad bits
fromBase32 s = ?fromBase32_str

export hex : Bytes -> String
-- HOLE hex_bytes: encode each byte of Bytes as two lowercase hexadecimal chars via hexNibble
hex bs = ?hex_bytes

export fromHex : String -> HexDecode
-- HOLE fromHex_str: decode even-length lowercase hexadecimal string into Bytes via parseHexDigit
fromHex s = ?fromHex_str

export utf8Valid : Bytes -> Bool
-- HOLE utf8Valid_bytes: fold utf8Step from SAccept over Bytes; True iff final state is SAccept
utf8Valid bs = ?utf8Valid_bytes

export utf8Decode : Bytes -> Utf8Decode
-- HOLE utf8Decode_bytes: validate RFC 3629 UTF-8 over Bytes and decode into String, returning Utf8Invalid at the first invalid byte index
utf8Decode bs = ?utf8Decode_bytes

export utf8Encode : String -> Bytes
-- HOLE utf8Encode_str: encode each Unicode scalar value of String as 1..4 UTF-8 bytes in Bytes
utf8Encode s = ?utf8Encode_str

export utf8ScalarCount : Bytes -> Utf8Count
-- HOLE utf8ScalarCount_bytes: count Unicode scalar values in valid UTF-8 Bytes, or Utf8CountInvalid at the first invalid byte index
utf8ScalarCount bs = ?utf8ScalarCount_bytes
