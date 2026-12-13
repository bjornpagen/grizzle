module Grizzle.Encoding.Sha256

import Data.Bits
import Data.Fin
import Data.String
import Data.Vect
import Grizzle.Base.Bytes

%default total

||| A 256-bit SHA-256 digest stored as eight big-endian 32-bit words.
public export record Digest where
  constructor MkDigest
  w0, w1, w2, w3, w4, w5, w6, w7 : Bits32

public export data DigestParse
  = DigestOk Digest
  | DigestBadLength Nat
  | DigestBadHex Nat

export digestEq : Digest -> Digest -> Bool
digestEq (MkDigest a0 a1 a2 a3 a4 a5 a6 a7) (MkDigest b0 b1 b2 b3 b4 b5 b6 b7) =
  a0 == b0 && a1 == b1 && a2 == b2 && a3 == b3 &&
  a4 == b4 && a5 == b5 && a6 == b6 && a7 == b7

cmpWord : Bits32 -> Bits32 -> Ordering -> Ordering
cmpWord x y rest = case compare x y of
  EQ => rest
  o => o

export Eq Digest where
  (==) = digestEq

export Ord Digest where
  compare (MkDigest a0 a1 a2 a3 a4 a5 a6 a7) (MkDigest b0 b1 b2 b3 b4 b5 b6 b7) =
    cmpWord a0 b0 $ cmpWord a1 b1 $ cmpWord a2 b2 $ cmpWord a3 b3 $
    cmpWord a4 b4 $ cmpWord a5 b5 $ cmpWord a6 b6 $ compare a7 b7

-- FIPS 180-4 SHA-256 constants and compression kernel

iv : Digest
iv = MkDigest
  0x6a09e667 0xbb67ae85 0x3c6ef372 0xa54ff53a
  0x510e527f 0x9b05688c 0x1f83d9ab 0x5be0cd19

kHead : List Bits32
kHead =
  [ 0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5
  , 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5
  , 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3
  , 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174
  ]

kTail : List Bits32
kTail =
  [ 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc
  , 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da
  , 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7
  , 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967
  , 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13
  , 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85
  , 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3
  , 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070
  , 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5
  , 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3
  , 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208
  , 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]

rotr : Bits32 -> Fin 32 -> Fin 32 -> Bits32
rotr x r l = (shiftR x r) .|. (shiftL x l)

ch : Bits32 -> Bits32 -> Bits32 -> Bits32
ch x y z = (x .&. y) `xor` ((complement x) .&. z)

maj : Bits32 -> Bits32 -> Bits32 -> Bits32
maj x y z = ((x .&. y) `xor` (x .&. z)) `xor` (y .&. z)

bigSigma0 : Bits32 -> Bits32
bigSigma0 x = ((rotr x 2 30) `xor` (rotr x 13 19)) `xor` (rotr x 22 10)

bigSigma1 : Bits32 -> Bits32
bigSigma1 x = ((rotr x 6 26) `xor` (rotr x 11 21)) `xor` (rotr x 25 7)

smallSigma0 : Bits32 -> Bits32
smallSigma0 x = ((rotr x 7 25) `xor` (rotr x 18 14)) `xor` (shiftR x 3)

smallSigma1 : Bits32 -> Bits32
smallSigma1 x = ((rotr x 17 15) `xor` (rotr x 19 13)) `xor` (shiftR x 10)

record Win16 where
  constructor MkWin16
  s0, s1, s2, s3, s4, s5, s6, s7 : Bits32
  s8, s9, s10, s11, s12, s13, s14, s15 : Bits32

stepWin : Win16 -> (Bits32, Win16)
stepWin (MkWin16 s0 s1 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 s12 s13 s14 s15) =
  let next = smallSigma1 s14 + s9 + smallSigma0 s1 + s0
  in (next, MkWin16 s1 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 s12 s13 s14 s15 next)

roundStep : Digest -> Bits32 -> Bits32 -> Digest
roundStep (MkDigest a b c d e f g h) ki wi =
  let t1 = h + bigSigma1 e + ch e f g + ki + wi
      t2 = bigSigma0 a + maj a b c
  in MkDigest (t1 + t2) a b c (d + t1) e f g

runHead : Digest -> List Bits32 -> List Bits32 -> Digest
runHead st (k :: ks) (w :: ws) = runHead (roundStep st k w) ks ws
runHead st _ _ = st

runTail : Digest -> Win16 -> List Bits32 -> Digest
runTail st _ [] = st
runTail st win (k :: ks) =
  let (wi, win') = stepWin win
  in runTail (roundStep st k wi) win' ks

addState : Digest -> Digest -> Digest
addState (MkDigest a0 a1 a2 a3 a4 a5 a6 a7) (MkDigest b0 b1 b2 b3 b4 b5 b6 b7) =
  MkDigest (a0 + b0) (a1 + b1) (a2 + b2) (a3 + b3)
           (a4 + b4) (a5 + b5) (a6 + b6) (a7 + b7)

compressBlock : Digest -> Win16 -> Digest
compressBlock st win@(MkWin16 s0 s1 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 s12 s13 s14 s15) =
  let ws = [s0, s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12, s13, s14, s15]
      st16 = runHead st kHead ws
      st64 = runTail st16 win kTail
  in addState st st64

-- Serialization and parsing

wordByte : Bits32 -> Fin 32 -> Bits8
wordByte w s = cast ((shiftR w s) .&. 0xff)

export digestOctets : Digest -> Vect 32 Bits8
digestOctets (MkDigest w0 w1 w2 w3 w4 w5 w6 w7) =
  [ wordByte w0 24, wordByte w0 16, wordByte w0 8, wordByte w0 0
  , wordByte w1 24, wordByte w1 16, wordByte w1 8, wordByte w1 0
  , wordByte w2 24, wordByte w2 16, wordByte w2 8, wordByte w2 0
  , wordByte w3 24, wordByte w3 16, wordByte w3 8, wordByte w3 0
  , wordByte w4 24, wordByte w4 16, wordByte w4 8, wordByte w4 0
  , wordByte w5 24, wordByte w5 16, wordByte w5 8, wordByte w5 0
  , wordByte w6 24, wordByte w6 16, wordByte w6 8, wordByte w6 0
  , wordByte w7 24, wordByte w7 16, wordByte w7 8, wordByte w7 0
  ]

hexChar : Bits32 -> Char
hexChar 0 = '0'
hexChar 1 = '1'
hexChar 2 = '2'
hexChar 3 = '3'
hexChar 4 = '4'
hexChar 5 = '5'
hexChar 6 = '6'
hexChar 7 = '7'
hexChar 8 = '8'
hexChar 9 = '9'
hexChar 10 = 'a'
hexChar 11 = 'b'
hexChar 12 = 'c'
hexChar 13 = 'd'
hexChar 14 = 'e'
hexChar _ = 'f'

wordHex : Bits32 -> List Char -> List Char
wordHex w rest =
  hexChar ((shiftR w 28) .&. 0xf) ::
  hexChar ((shiftR w 24) .&. 0xf) ::
  hexChar ((shiftR w 20) .&. 0xf) ::
  hexChar ((shiftR w 16) .&. 0xf) ::
  hexChar ((shiftR w 12) .&. 0xf) ::
  hexChar ((shiftR w 8)  .&. 0xf) ::
  hexChar ((shiftR w 4)  .&. 0xf) ::
  hexChar (w .&. 0xf) :: rest

||| Lowercase 64-character hexadecimal representation of a SHA-256 digest.
export digestHex : Digest -> String
digestHex (MkDigest w0 w1 w2 w3 w4 w5 w6 w7) =
  pack $ wordHex w0 $ wordHex w1 $ wordHex w2 $ wordHex w3 $
         wordHex w4 $ wordHex w5 $ wordHex w6 $ wordHex w7 []

data HexNib = NibOk Bits32 | NibBad
data WordParse = WordOk Bits32 (List Char) | WordBad Nat

parseHexChar : Char -> HexNib
parseHexChar '0' = NibOk 0
parseHexChar '1' = NibOk 1
parseHexChar '2' = NibOk 2
parseHexChar '3' = NibOk 3
parseHexChar '4' = NibOk 4
parseHexChar '5' = NibOk 5
parseHexChar '6' = NibOk 6
parseHexChar '7' = NibOk 7
parseHexChar '8' = NibOk 8
parseHexChar '9' = NibOk 9
parseHexChar 'a' = NibOk 10
parseHexChar 'b' = NibOk 11
parseHexChar 'c' = NibOk 12
parseHexChar 'd' = NibOk 13
parseHexChar 'e' = NibOk 14
parseHexChar 'f' = NibOk 15
parseHexChar _ = NibBad

parseHex8 : Nat -> Nat -> Bits32 -> List Char -> WordParse
parseHex8 0 _ acc cs = WordOk acc cs
parseHex8 (S _) idx _ [] = WordBad idx
parseHex8 (S k) idx acc (c :: cs) = case parseHexChar c of
  NibBad => WordBad idx
  NibOk v => parseHex8 k (S idx) ((shiftL acc 4) .|. v) cs

export digestFromHex : String -> DigestParse
digestFromHex s =
  let cs = unpack s
      len = length cs
  in if len /= 64
       then DigestBadLength len
       else case parseHex8 8 0 0 cs of
         WordBad i => DigestBadHex i
         WordOk w0 r1 => case parseHex8 8 8 0 r1 of
           WordBad i => DigestBadHex i
           WordOk w1 r2 => case parseHex8 8 16 0 r2 of
             WordBad i => DigestBadHex i
             WordOk w2 r3 => case parseHex8 8 24 0 r3 of
               WordBad i => DigestBadHex i
               WordOk w3 r4 => case parseHex8 8 32 0 r4 of
                 WordBad i => DigestBadHex i
                 WordOk w4 r5 => case parseHex8 8 40 0 r5 of
                   WordBad i => DigestBadHex i
                   WordOk w5 r6 => case parseHex8 8 48 0 r6 of
                     WordBad i => DigestBadHex i
                     WordOk w6 r7 => case parseHex8 8 56 0 r7 of
                       WordBad i => DigestBadHex i
                       WordOk w7 _ => DigestOk (MkDigest w0 w1 w2 w3 w4 w5 w6 w7)

-- Bytes interface

export sha256 : Bytes -> Digest
-- HOLE sha256_bytes: FIPS 180-4 SHA-256 over Bytes using iv, compressBlock, 0x80 + zero padding to 56 mod 64, and 64-bit big-endian bit length
sha256 bs = ?sha256_bytes

export sha256Domain : Bytes -> Bytes -> Digest
-- HOLE sha256Domain_bytes: domain-separated SHA-256 over (domain ++ [0x00] ++ payload) matching descDigest and content-addressed naming
sha256Domain dom payload = ?sha256Domain_bytes

export digestBytes : Digest -> Bytes
-- HOLE digestBytes_pack: pack the 32 big-endian bytes of digestOctets into a 32-byte Bytes buffer
digestBytes d = ?digestBytes_pack

export digestFromBytes : Bytes -> DigestParse
-- HOLE digestFromBytes_unpack: return DigestBadLength if byte length /= 32, else unpack 8 big-endian Bits32 words into DigestOk
digestFromBytes bs = ?digestFromBytes_unpack
