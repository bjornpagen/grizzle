||| SHA-256 (FIPS 180-4), the one digest grizzle computes: the schema description's digest, content-addressed
||| names, and every explicit digest the compiler states.
module Grizzle.Encoding.Sha256

import Data.List
import Data.Bits
import Data.Nat
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes

%default total

||| A SHA-256 digest: eight 32-bit words, most significant first.
export
record Digest where
  constructor MkDigest
  h0, h1, h2, h3, h4, h5, h6, h7 : Bits32

digestWords : Digest -> List Bits32
digestWords (MkDigest a b c d e f g h) = [a, b, c, d, e, f, g, h]

export
compareDigest : Digest -> Digest -> Ordering
compareDigest (MkDigest a0 a1 a2 a3 a4 a5 a6 a7) (MkDigest b0 b1 b2 b3 b4 b5 b6 b7) =
  case compare a0 b0 of
    EQ => case compare a1 b1 of
      EQ => case compare a2 b2 of
        EQ => case compare a3 b3 of
          EQ => case compare a4 b4 of
            EQ => case compare a5 b5 of
              EQ => case compare a6 b6 of
                EQ => compare a7 b7
                o => o
              o => o
            o => o
          o => o
        o => o
      o => o
    o => o

export
Eq Digest where
  x == y = compareDigest x y == EQ

export
Ord Digest where
  compare = compareDigest

rotr : Bits32 -> Bits32 -> Bits32
rotr x n = prim__shr_Bits32 x n .|. prim__shl_Bits32 x (32 - n)

shr : Bits32 -> Bits32 -> Bits32
shr x n = prim__shr_Bits32 x n

bigSigma0 : Bits32 -> Bits32
bigSigma0 x = rotr x 2 `xor` rotr x 13 `xor` rotr x 22

bigSigma1 : Bits32 -> Bits32
bigSigma1 x = rotr x 6 `xor` rotr x 11 `xor` rotr x 25

smallSigma0 : Bits32 -> Bits32
smallSigma0 x = rotr x 7 `xor` rotr x 18 `xor` shr x 3

smallSigma1 : Bits32 -> Bits32
smallSigma1 x = rotr x 17 `xor` rotr x 19 `xor` shr x 10

choose : Bits32 -> Bits32 -> Bits32 -> Bits32
choose x y z = (x .&. y) `xor` (complement x .&. z)

majority : Bits32 -> Bits32 -> Bits32 -> Bits32
majority x y z = (x .&. y) `xor` (x .&. z) `xor` (y .&. z)

||| The round constants: the first 32 bits of the fractional parts of the cube roots of the first 64 primes.
roundConstants : List Bits32
roundConstants =
  [ 0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5
  , 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174
  , 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da
  , 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967
  , 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85
  , 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070
  , 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3
  , 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]

||| The initial hash value: the first 32 bits of the fractional parts of the square roots of the first 8 primes.
initial : Digest
initial = MkDigest 0x6a09e667 0xbb67ae85 0x3c6ef372 0xa54ff53a 0x510e527f 0x9b05688c 0x1f83d9ab 0x5be0cd19

||| The 16 words of the message schedule the next rounds read: w0 is the current round's word.
record Window where
  constructor MkWindow
  w0, w1, w2, w3, w4, w5, w6, w7, w8, w9, w10, w11, w12, w13, w14, w15 : Bits32

||| The window one round on: the schedule's next word, from the 16 before it, enters at the end.
slide : Window -> Window
slide (MkWindow w0 w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15) =
  MkWindow w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15
    (smallSigma1 w14 + w9 + smallSigma0 w1 + w0)

||| The 64 rounds over a block's schedule.
rounds : List Bits32 -> Window -> Digest -> Digest
rounds [] _ v = v
rounds (k :: ks) w (MkDigest a b c d e f g h) =
  let t1 = h + bigSigma1 e + choose e f g + k + w0 w
      t2 = bigSigma0 a + majority a b c
   in rounds ks (slide w) (MkDigest (t1 + t2) a b c (d + t1) e f g)

||| One block's compression: the rounds, added to the hash value.
compress : Digest -> Window -> Digest
compress hv@(MkDigest a b c d e f g h) block =
  let MkDigest a' b' c' d' e' f' g' h' = rounds roundConstants block hv
   in MkDigest (a + a') (b + b') (c + c') (d + d') (e + e') (f + f') (g + g') (h + h')

word : Bits8 -> Bits8 -> Bits8 -> Bits8 -> Bits32
word a b c d = shiftL (cast a) 24 .|. shiftL (cast b) 16 .|. shiftL (cast c) 8 .|. cast d

||| A word entering the window at its end.
shiftIn : Window -> Bits32 -> Window
shiftIn (MkWindow _ w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15) x =
  MkWindow w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15 x

emptyWindow : Window
emptyWindow = MkWindow 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0

||| Sixteen big-endian words of a block of exactly 64 bytes, read into the window one at a time.
blockWindow : Vect 64 Bits8 -> Window
blockWindow = go 16 emptyWindow
  where
    go : (k : Nat) -> Window -> Vect (k * 4) Bits8 -> Window
    go Z w [] = w
    go (S k) w (a :: b :: c :: d :: rest) = go k (shiftIn w (word a b c d)) rest

||| The padding after a message's last partial block (0x80, zeros to 56 mod 64, the length in bits as 64 bits
||| big-endian), given the message's length in bytes: the partial block and the padding make one or two blocks.
padding : Bits64 -> List Bits8
padding byteCount =
  let used = cast {to = Nat} (byteCount `mod` 64)
      zeros = if used < 56 then minus 55 used else minus 119 used
      bits = byteCount * 8
   in 0x80 :: replicate zeros 0 ++ map (\i => cast (prim__shr_Bits64 bits (56 - 8 * i))) [0, 1, 2, 3, 4, 5, 6, 7]

||| The bytes of the current block so far (reversed) and the room left in it: the bytes and the room after one more
||| make 64, so a block completes exactly when its 64th byte arrives.
data Pending : Type where
  MkPending : {0 n : Nat} -> (free : Nat) -> (0 fits : plus n (S free) = 64) -> Vect n Bits8 -> Pending

||| SHA-256's running state: the hash value after the whole blocks so far, the current block's bytes, and the length
||| so far.
record Hashing where
  constructor MkHashing
  hashValue : Digest
  pending : Pending
  byteCount : Bits64

start : Hashing
start = MkHashing initial (MkPending 63 Refl []) 0

||| One byte more: the block it completes compressed, or the block it extends.
push : Bits8 -> Digest -> Pending -> (Digest, Pending)
push b hv (MkPending {n} Z fits v) =
  let full : Vect 64 Bits8 = rewrite sym (trans (plusCommutative 1 n) fits) in b :: v
   in (compress hv (blockWindow (reverse full)), MkPending 63 Refl [])
push b hv (MkPending {n} (S f) fits v) = (hv, MkPending f (trans (plusSuccRightSucc n (S f)) fits) (b :: v))

||| Feed bytes: each block is compressed as soon as its 64th byte arrives.
feed : List Bits8 -> Hashing -> Hashing
feed [] st = st
feed (b :: bs) (MkHashing hv part len) = let (hv', part') = push b hv part in feed bs (MkHashing hv' part' (len + 1))

||| The digest: the padding fed after the message, which completes its last block (the padding is as long as makes
||| the length a multiple of 64).
finish : Hashing -> Digest
finish st = hashValue (feed (padding st.byteCount) st)

||| The SHA-256 digest of bytes.
export
sha256 : Bytes -> Digest
sha256 bs = finish (feed (bytesToList bs) start)

||| The SHA-256 digest of a text's UTF-8 bytes.
export
sha256Utf8 : String -> Digest
sha256Utf8 s = sha256 (bytesFromUtf8 s)

||| Whether a text holds no NUL.
public export
noNul : String -> Bool
noNul s = all (/= '\0') (unpack s)

||| A digest's domain: a text holding no NUL, so the 0x00 after it ends it and no two (domain, payload) pairs share
||| an input. A literal domain is made with `digestDomain "grizzle.desc.v1" Refl`.
export
record DigestDomain where
  constructor MkDigestDomain
  domainText : String
  0 holdsNoNul : noNul domainText = True

export
digestDomain : (s : String) -> (0 _ : noNul s = True) -> DigestDomain
digestDomain s ok = MkDigestDomain s ok

||| A domain-separated digest: SHA-256 of the domain's UTF-8 bytes, one 0x00 byte, then the payload, fed in order
||| without joining them.
export
sha256Domain : DigestDomain -> Bytes -> Digest
sha256Domain (MkDigestDomain dom _) payload =
  finish (feed (bytesToList payload) (feed [0] (feed (bytesToList (bytesFromUtf8 dom)) start)))

||| The digest's 32 bytes, most significant first.
export
digestBytes : Digest -> Bytes
digestBytes d = builtBytes (go (digestWords d) newBuilder)
  where
    go : List Bits32 -> ByteBuilder -> ByteBuilder
    go [] b = b
    go (w :: ws) b = go ws (pushWord32 w b)

hexDigit : Bits32 -> Char
hexDigit n = if n < 10 then chr (cast n + 48) else chr (cast n + 87)

||| The digest as 64 lowercase hexadecimal digits.
export
digestHex : Digest -> String
digestHex d = pack (concatMap word (digestWords d))
  where
    word : Bits32 -> List Char
    word w = map (\i => hexDigit (prim__shr_Bits32 w (28 - 4 * i) .&. 0xF)) [0, 1, 2, 3, 4, 5, 6, 7]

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
-- A lowercase hexadecimal digit's value.
hexValue : Char -> Lookup Bits32
hexValue c = let n = ord c in
  if andB (n >= 48) (n <= 57) then Found (cast (n - 48))
  else if andB (n >= 97) (n <= 102) then Found (cast (n - 87))
  else Missing

-- Eight lowercase hexadecimal digits as one word, most significant first.
hexWord : List Char -> Lookup Bits32
hexWord cs = go cs 8 0
  where
    go : List Char -> Nat -> Bits32 -> Lookup Bits32
    go [] Z acc = Found acc
    go (c :: rest) (S k) acc = case hexValue c of
      Found v => go rest k (prim__shl_Bits32 acc 4 .|. v)
      Missing => Missing
    go _ _ _ = Missing

||| A digest read from 64 lowercase hexadecimal digits, the text digestHex writes; anything else is no digest.
export
digestOfHex : List Char -> Lookup Digest
digestOfHex cs = case words cs of
    Found [a, b, c, d, e, f, g, h] => Found (MkDigest a b c d e f g h)
    _ => Missing
  where
    words : List Char -> Lookup (List Bits32)
    words [] = Found []
    words xs = case hexWord (take 8 xs) of
      Found w => if length xs < 8 then Missing else mapLookup (w ::) (words (assert_smaller xs (drop 8 xs)))
      Missing => Missing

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
||| The digest of exactly 32 bytes, read back, or the length of bytes that are not 32.
public export
data DigestRead : Type where
  DigestOf : Digest -> DigestRead
  NotDigest : (bytes : Nat) -> DigestRead

export
digestFromBytes : Bytes -> DigestRead
digestFromBytes bs =
  if byteLen bs /= 32 then NotDigest (byteLen bs)
  else case words 8 [] (bytesToList bs) of
    [a, b, c, d, e, f, g, h] => DigestOf (MkDigest a b c d e f g h)
    _ => NotDigest (byteLen bs)
  where
    words : Nat -> List Bits32 -> List Bits8 -> List Bits32
    words Z acc _ = reverse acc
    words (S k) acc (a :: b :: c :: d :: rest) = words k (word a b c d :: acc) rest
    words (S _) acc _ = reverse acc
