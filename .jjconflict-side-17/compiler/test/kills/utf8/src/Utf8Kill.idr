||| An independent observer of `utf8Decode`, by counting, never by a second decoder.
|||
||| Well-formed UTF-8 (RFC 3629) holds each Unicode scalar value (U+0000..U+10FFFF less the 2,048 surrogates) as
||| exactly one byte sequence. So among byte strings of length k that decode to exactly one character, there are
||| exactly 128 (k = 1), 1,920 (k = 2: U+0080..U+07FF) and 61,440 (k = 3: U+0800..U+FFFF less the surrogates); the
||| one-character strings of length 2 and 3 are counted over every 256^k byte string. Four-byte strings are counted over
||| every lead and second byte with the last two bytes 0x80: exactly 256 (one per 4,096 of U+10000..U+10FFFF), and none
||| with either of the last two at 0x7F or 0xC0 (no continuation byte). Every other string of those lengths decodes to
||| several characters or is refused. And every scalar value, written by this module's own encoder, decodes to itself.
||| It exits 1 when any countWhere differs, printing each.
module Utf8Kill

import Data.List
import Data.Bits
import System
import Grizzle.Base.Bytes

%default total

singleChar : List Bits8 -> Bool
singleChar bs = case utf8Decode (bytesFromList bs) of
  Utf8Text s => length (unpack s) == 1
  Utf8Invalid _ => False

byteRange : Nat -> Nat -> List Bits8
byteRange lo hi = map cast [lo .. hi]

allBytes : List Bits8
allBytes = byteRange 0 255

countWhere : (a -> Bool) -> List a -> Nat
countWhere p = foldl (\n, x => if p x then S n else n) Z

len2 : Nat
len2 = sum [countWhere (\b1 => singleChar [b0, b1]) allBytes | b0 <- allBytes]

len3 : Nat
len3 = sum [countWhere (\b2 => singleChar [b0, b1, b2]) allBytes | b0 <- allBytes, b1 <- allBytes]

len4 : Bits8 -> Bits8 -> Nat
len4 b2 b3 = sum [countWhere (\b1 => singleChar [b0, b1, b2, b3]) allBytes | b0 <- allBytes]

||| This module's encoder: one scalar value's UTF-8 bytes.
encode : Bits32 -> List Bits8
encode c =
  if c < 0x80 then [cast c]
  else if c < 0x800 then [cast (0xC0 .|. shiftR c 6), cast (0x80 .|. (c .&. 0x3F))]
  else if c < 0x10000 then [cast (0xE0 .|. shiftR c 12), cast (0x80 .|. (shiftR c 6 .&. 0x3F)), cast (0x80 .|. (c .&. 0x3F))]
  else [cast (0xF0 .|. shiftR c 18), cast (0x80 .|. (shiftR c 12 .&. 0x3F)), cast (0x80 .|. (shiftR c 6 .&. 0x3F)), cast (0x80 .|. (c .&. 0x3F))]

roundTrips : Bits32 -> Bool
roundTrips c = case utf8Decode (bytesFromList (encode c)) of
  Utf8Text s => map ord (unpack s) == [cast c]
  Utf8Invalid _ => False

scalars : List Bits32
scalars = map cast ([0 .. 0xD7FF] ++ [0xE000 .. 0x10FFFF])

main : IO ()
main = do
  let len1 = countWhere (\b => singleChar [b]) allBytes
      lost = countWhere (not . roundTrips) scalars
      checks = [ ("one-byte strings of one character", len1, 128)
               , ("two-byte strings of one character", len2, 1920)
               , ("three-byte strings of one character", len3, 61440)
               , ("four-byte strings of one character ending 80 80", len4 0x80 0x80, 256)
               , ("four-byte strings of one character ending 7F 80", len4 0x7F 0x80, 0)
               , ("four-byte strings of one character ending 80 C0", len4 0x80 0xC0, 0)
               , ("scalar values that do not decode to themselves", lost, 0) ]
      bad = filter (\(_, got, want) => got /= want) checks
  traverse_ (\(n, got, want) => putStrLn ("FAIL " ++ n ++ ": " ++ show got ++ ", not " ++ show want)) bad
  putStrLn ("utf8-kill: " ++ show (length checks) ++ " counts, " ++ show (length bad) ++ " wrong")
  if isNil bad then exitSuccess else exitFailure
