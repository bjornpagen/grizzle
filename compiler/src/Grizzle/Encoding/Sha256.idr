||| SHA-256 (FIPS 180-4), the one digest grizzle computes: the schema description's digest, content-addressed
||| names, and every explicit digest the compiler states.
module Grizzle.Encoding.Sha256

import Data.List
import Data.Bits
import Data.Buffer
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

%foreign "scheme:(lambda (_) (let ((out (make-bytevector 32))) (bytevector-u32-set! out 0 #x6a09e667 (endianness big)) (bytevector-u32-set! out 4 #xbb67ae85 (endianness big)) (bytevector-u32-set! out 8 #x3c6ef372 (endianness big)) (bytevector-u32-set! out 12 #xa54ff53a (endianness big)) (bytevector-u32-set! out 16 #x510e527f (endianness big)) (bytevector-u32-set! out 20 #x9b05688c (endianness big)) (bytevector-u32-set! out 24 #x1f83d9ab (endianness big)) (bytevector-u32-set! out 28 #x5be0cd19 (endianness big)) out))"
prim__sha256IV : Int -> Buffer

-- Unboxed-fixnum FIPS 180-4 SHA-256 64-byte block compression (64-bit Chez fixnums hold 60 magnitude bits, so all
-- 32-bit words and up-to-5-way additions stay unboxed with zero per-round allocation; returns a fresh 32-byte state).
%foreign "scheme:(lambda (st w0 w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15) (let* ((K '#(#x428a2f98 #x71374491 #xb5c0fbcf #xe9b5dba5 #x3956c25b #x59f111f1 #x923f82a4 #xab1c5ed5 #xd807aa98 #x12835b01 #x243185be #x550c7dc3 #x72be5d74 #x80deb1fe #x9bdc06a7 #xc19bf174 #xe49b69c1 #xefbe4786 #x0fc19dc6 #x240ca1cc #x2de92c6f #x4a7484aa #x5cb0a9dc #x76f988da #x983e5152 #xa831c66d #xb00327c8 #xbf597fc7 #xc6e00bf3 #xd5a79147 #x06ca6351 #x14292967 #x27b70a85 #x2e1b2138 #x4d2c6dfc #x53380d13 #x650a7354 #x766a0abb #x81c2c92e #x92722c85 #xa2bfe8a1 #xa81a664b #xc24b8b70 #xc76c51a3 #xd192e819 #xd6990624 #xf40e3585 #x106aa070 #x19a4c116 #x1e376c08 #x2748774c #x34b0bcb5 #x391c0cb3 #x4ed8aa4a #x5b9cca4f #x682e6ff3 #x748f82ee #x78a5636f #x84c87814 #x8cc70208 #x90befffa #xa4506ceb #xbef9a3f7 #xc67178f2)) (w (make-fxvector 64 0)) (M #xffffffff) (h0 (bytevector-u32-ref st 0 (endianness big))) (h1 (bytevector-u32-ref st 4 (endianness big))) (h2 (bytevector-u32-ref st 8 (endianness big))) (h3 (bytevector-u32-ref st 12 (endianness big))) (h4 (bytevector-u32-ref st 16 (endianness big))) (h5 (bytevector-u32-ref st 20 (endianness big))) (h6 (bytevector-u32-ref st 24 (endianness big))) (h7 (bytevector-u32-ref st 28 (endianness big)))) (fxvector-set! w 0 w0) (fxvector-set! w 1 w1) (fxvector-set! w 2 w2) (fxvector-set! w 3 w3) (fxvector-set! w 4 w4) (fxvector-set! w 5 w5) (fxvector-set! w 6 w6) (fxvector-set! w 7 w7) (fxvector-set! w 8 w8) (fxvector-set! w 9 w9) (fxvector-set! w 10 w10) (fxvector-set! w 11 w11) (fxvector-set! w 12 w12) (fxvector-set! w 13 w13) (fxvector-set! w 14 w14) (fxvector-set! w 15 w15) (let sched ((i 16)) (when (fx< i 64) (let* ((x1 (fxvector-ref w (fx- i 15))) (s0 (fxlogxor (fxlogior (fxsrl x1 7) (fxsll (fxlogand x1 #x7f) 25)) (fxlogior (fxsrl x1 18) (fxsll (fxlogand x1 #x3ffff) 14)) (fxsrl x1 3))) (x2 (fxvector-ref w (fx- i 2))) (s1 (fxlogxor (fxlogior (fxsrl x2 17) (fxsll (fxlogand x2 #x1ffff) 15)) (fxlogior (fxsrl x2 19) (fxsll (fxlogand x2 #x7ffff) 13)) (fxsrl x2 10)))) (fxvector-set! w i (fxlogand (fx+ (fxvector-ref w (fx- i 16)) s0 (fxvector-ref w (fx- i 7)) s1) M))) (sched (fx+ i 1)))) (let round ((i 0) (a h0) (b h1) (c h2) (d h3) (e h4) (f h5) (g h6) (h h7)) (if (fx= i 64) (let ((out (make-bytevector 32))) (bytevector-u32-set! out 0 (fxlogand (fx+ h0 a) M) (endianness big)) (bytevector-u32-set! out 4 (fxlogand (fx+ h1 b) M) (endianness big)) (bytevector-u32-set! out 8 (fxlogand (fx+ h2 c) M) (endianness big)) (bytevector-u32-set! out 12 (fxlogand (fx+ h3 d) M) (endianness big)) (bytevector-u32-set! out 16 (fxlogand (fx+ h4 e) M) (endianness big)) (bytevector-u32-set! out 20 (fxlogand (fx+ h5 f) M) (endianness big)) (bytevector-u32-set! out 24 (fxlogand (fx+ h6 g) M) (endianness big)) (bytevector-u32-set! out 28 (fxlogand (fx+ h7 h) M) (endianness big)) out) (let* ((S1 (fxlogxor (fxlogior (fxsrl e 6) (fxsll (fxlogand e #x3f) 26)) (fxlogior (fxsrl e 11) (fxsll (fxlogand e #x7ff) 21)) (fxlogior (fxsrl e 25) (fxsll (fxlogand e #x1ffffff) 7)))) (ch (fxlogxor (fxlogand e f) (fxlogand (fxlogand (fxlognot e) M) g))) (t1 (fxlogand (fx+ h S1 ch (vector-ref K i) (fxvector-ref w i)) M)) (S0 (fxlogxor (fxlogior (fxsrl a 2) (fxsll (fxlogand a #x3) 30)) (fxlogior (fxsrl a 13) (fxsll (fxlogand a #x1fff) 19)) (fxlogior (fxsrl a 22) (fxsll (fxlogand a #x3fffff) 10)))) (maj (fxlogxor (fxlogand a b) (fxlogand a c) (fxlogand b c))) (t2 (fxlogand (fx+ S0 maj) M))) (round (fx+ i 1) (fxlogand (fx+ t1 t2) M) a b c (fxlogand (fx+ d t1) M) e f g))))))"
prim__sha256Compress : Buffer -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Buffer

%foreign "scheme:(lambda (bv off) (bytevector-u32-ref bv off (endianness big)))"
prim__u32BE : Buffer -> Int -> Bits32

digestFromBv : Buffer -> Digest
digestFromBv out =
  MkDigest (prim__u32BE out 0) (prim__u32BE out 4) (prim__u32BE out 8) (prim__u32BE out 12)
           (prim__u32BE out 16) (prim__u32BE out 20) (prim__u32BE out 24) (prim__u32BE out 28)

word : Bits8 -> Bits8 -> Bits8 -> Bits8 -> Bits32
word a b c d = shiftL (cast a) 24 .|. shiftL (cast b) 16 .|. shiftL (cast c) 8 .|. cast d

takeWordPad : List Bits8 -> (Bits32, List Bits8)
takeWordPad (a :: b :: c :: d :: rest) = (word a b c d, rest)
takeWordPad [a, b, c] = (word a b c 0, [])
takeWordPad [a, b] = (word a b 0 0, [])
takeWordPad [a] = (word a 0 0 0, [])
takeWordPad [] = (0, [])

hashList : List Bits8 -> Digest
hashList xs0 =
  let totalLen = length xs0
      totalBits : Bits64 = cast totalLen * 8
      hiLen : Bits32 = cast (shiftR totalBits 32)
      loLen : Bits32 = cast (totalBits .&. 0xFFFFFFFF) in
  go (S totalLen) (prim__sha256IV 0) xs0 hiLen loLen
  where
    takeFull : List Bits8 -> Maybe (Bits32, List Bits8)
    takeFull (a :: b :: c :: d :: rest) = Just (word a b c d, rest)
    takeFull _ = Nothing

    finishShort : Buffer -> List Bits8 -> Bits32 -> Bits32 -> Digest
    finishShort st tailBytes hiLen loLen =
      let (w0, r0) = takeWordPad tailBytes
          (w1, r1) = takeWordPad r0
          (w2, r2) = takeWordPad r1
          (w3, r3) = takeWordPad r2
          (w4, r4) = takeWordPad r3
          (w5, r5) = takeWordPad r4
          (w6, r6) = takeWordPad r5
          (w7, r7) = takeWordPad r6
          (w8, r8) = takeWordPad r7
          (w9, r9) = takeWordPad r8
          (w10, r10) = takeWordPad r9
          (w11, r11) = takeWordPad r10
          (w12, r12) = takeWordPad r11
          (w13, _) = takeWordPad r12 in
      digestFromBv (prim__sha256Compress st w0 w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 hiLen loLen)

    finishLong : Buffer -> List Bits8 -> Bits32 -> Bits32 -> Digest
    finishLong st tailBytes hiLen loLen =
      let (w0, r0) = takeWordPad tailBytes
          (w1, r1) = takeWordPad r0
          (w2, r2) = takeWordPad r1
          (w3, r3) = takeWordPad r2
          (w4, r4) = takeWordPad r3
          (w5, r5) = takeWordPad r4
          (w6, r6) = takeWordPad r5
          (w7, r7) = takeWordPad r6
          (w8, r8) = takeWordPad r7
          (w9, r9) = takeWordPad r8
          (w10, r10) = takeWordPad r9
          (w11, r11) = takeWordPad r10
          (w12, r12) = takeWordPad r11
          (w13, r13) = takeWordPad r12
          (w14, r14) = takeWordPad r13
          (w15, _) = takeWordPad r14
          st1 = prim__sha256Compress st w0 w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15 in
      digestFromBv (prim__sha256Compress st1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 hiLen loLen)

    finishTail : Buffer -> List Bits8 -> Bits32 -> Bits32 -> Digest
    finishTail st rem hiLen loLen =
      let with80 = rem ++ [0x80] in
      if length rem < 56
        then finishShort st with80 hiLen loLen
        else finishLong st with80 hiLen loLen

    go : Nat -> Buffer -> List Bits8 -> Bits32 -> Bits32 -> Digest
    go Z st rem hiLen loLen = finishTail st rem hiLen loLen
    go (S f) st rem hiLen loLen = case takeFull rem of
      Nothing => finishTail st rem hiLen loLen
      Just (w0, r0) => case takeFull r0 of
        Nothing => finishTail st rem hiLen loLen
        Just (w1, r1) => case takeFull r1 of
          Nothing => finishTail st rem hiLen loLen
          Just (w2, r2) => case takeFull r2 of
            Nothing => finishTail st rem hiLen loLen
            Just (w3, r3) => case takeFull r3 of
              Nothing => finishTail st rem hiLen loLen
              Just (w4, r4) => case takeFull r4 of
                Nothing => finishTail st rem hiLen loLen
                Just (w5, r5) => case takeFull r5 of
                  Nothing => finishTail st rem hiLen loLen
                  Just (w6, r6) => case takeFull r6 of
                    Nothing => finishTail st rem hiLen loLen
                    Just (w7, r7) => case takeFull r7 of
                      Nothing => finishTail st rem hiLen loLen
                      Just (w8, r8) => case takeFull r8 of
                        Nothing => finishTail st rem hiLen loLen
                        Just (w9, r9) => case takeFull r9 of
                          Nothing => finishTail st rem hiLen loLen
                          Just (w10, r10) => case takeFull r10 of
                            Nothing => finishTail st rem hiLen loLen
                            Just (w11, r11) => case takeFull r11 of
                              Nothing => finishTail st rem hiLen loLen
                              Just (w12, r12) => case takeFull r12 of
                                Nothing => finishTail st rem hiLen loLen
                                Just (w13, r13) => case takeFull r13 of
                                  Nothing => finishTail st rem hiLen loLen
                                  Just (w14, r14) => case takeFull r14 of
                                    Nothing => finishTail st rem hiLen loLen
                                    Just (w15, r15) => go f (prim__sha256Compress st w0 w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15) r15 hiLen loLen

||| The SHA-256 digest of bytes.
export
sha256 : Bytes -> Digest
sha256 bs = hashList (bytesToList bs)

-- Streaming immutable 108-byte SHA-256 context:
--   [0..31]   = H0..H7 (8 x u32 big-endian)
--   [32..95]  = 64-byte pending block buffer
--   [96..99]  = fill count in 0..63 (u32 big-endian)
--   [100..107] = total input byte length (u64 big-endian)
-- Every FFI function copies the 108-byte context before updating, so it is 100% pure and thread-safe.

%foreign "scheme:(lambda (_) (let ((c (make-bytevector 108 0))) (bytevector-u32-set! c 0 #x6a09e667 (endianness big)) (bytevector-u32-set! c 4 #xbb67ae85 (endianness big)) (bytevector-u32-set! c 8 #x3c6ef372 (endianness big)) (bytevector-u32-set! c 12 #xa54ff53a (endianness big)) (bytevector-u32-set! c 16 #x510e527f (endianness big)) (bytevector-u32-set! c 20 #x9b05688c (endianness big)) (bytevector-u32-set! c 24 #x1f83d9ab (endianness big)) (bytevector-u32-set! c 28 #x5be0cd19 (endianness big)) c))"
prim__sha256CtxInit : Int -> Buffer

%foreign "scheme:(lambda (ctx bv off len) (let* ((K '#(#x428a2f98 #x71374491 #xb5c0fbcf #xe9b5dba5 #x3956c25b #x59f111f1 #x923f82a4 #xab1c5ed5 #xd807aa98 #x12835b01 #x243185be #x550c7dc3 #x72be5d74 #x80deb1fe #x9bdc06a7 #xc19bf174 #xe49b69c1 #xefbe4786 #x0fc19dc6 #x240ca1cc #x2de92c6f #x4a7484aa #x5cb0a9dc #x76f988da #x983e5152 #xa831c66d #xb00327c8 #xbf597fc7 #xc6e00bf3 #xd5a79147 #x06ca6351 #x14292967 #x27b70a85 #x2e1b2138 #x4d2c6dfc #x53380d13 #x650a7354 #x766a0abb #x81c2c92e #x92722c85 #xa2bfe8a1 #xa81a664b #xc24b8b70 #xc76c51a3 #xd192e819 #xd6990624 #xf40e3585 #x106aa070 #x19a4c116 #x1e376c08 #x2748774c #x34b0bcb5 #x391c0cb3 #x4ed8aa4a #x5b9cca4f #x682e6ff3 #x748f82ee #x78a5636f #x84c87814 #x8cc70208 #x90befffa #xa4506ceb #xbef9a3f7 #xc67178f2)) (out (bytevector-copy ctx)) (w (make-fxvector 64 0)) (M #xffffffff) (h0 (bytevector-u32-ref out 0 (endianness big))) (h1 (bytevector-u32-ref out 4 (endianness big))) (h2 (bytevector-u32-ref out 8 (endianness big))) (h3 (bytevector-u32-ref out 12 (endianness big))) (h4 (bytevector-u32-ref out 16 (endianness big))) (h5 (bytevector-u32-ref out 20 (endianness big))) (h6 (bytevector-u32-ref out 24 (endianness big))) (h7 (bytevector-u32-ref out 28 (endianness big))) (fill (bytevector-u32-ref out 96 (endianness big))) (tot (+ (bytevector-u64-ref out 100 (endianness big)) len)) (end (fx+ off len))) (define (compress! src base) (let lp ((j 0)) (when (fx< j 16) (fxvector-set! w j (bytevector-u32-ref src (fx+ base (fxsll j 2)) (endianness big))) (lp (fx+ j 1)))) (let sched ((i 16)) (when (fx< i 64) (let* ((x1 (fxvector-ref w (fx- i 15))) (s0 (fxlogxor (fxlogior (fxsrl x1 7) (fxsll (fxlogand x1 #x7f) 25)) (fxlogior (fxsrl x1 18) (fxsll (fxlogand x1 #x3ffff) 14)) (fxsrl x1 3))) (x2 (fxvector-ref w (fx- i 2))) (s1 (fxlogxor (fxlogior (fxsrl x2 17) (fxsll (fxlogand x2 #x1ffff) 15)) (fxlogior (fxsrl x2 19) (fxsll (fxlogand x2 #x7ffff) 13)) (fxsrl x2 10)))) (fxvector-set! w i (fxlogand (fx+ (fxvector-ref w (fx- i 16)) s0 (fxvector-ref w (fx- i 7)) s1) M))) (sched (fx+ i 1)))) (let round ((i 0) (a h0) (b h1) (c h2) (d h3) (e h4) (f h5) (g h6) (h h7)) (if (fx= i 64) (begin (set! h0 (fxlogand (fx+ h0 a) M)) (set! h1 (fxlogand (fx+ h1 b) M)) (set! h2 (fxlogand (fx+ h2 c) M)) (set! h3 (fxlogand (fx+ h3 d) M)) (set! h4 (fxlogand (fx+ h4 e) M)) (set! h5 (fxlogand (fx+ h5 f) M)) (set! h6 (fxlogand (fx+ h6 g) M)) (set! h7 (fxlogand (fx+ h7 h) M))) (let* ((S1 (fxlogxor (fxlogior (fxsrl e 6) (fxsll (fxlogand e #x3f) 26)) (fxlogior (fxsrl e 11) (fxsll (fxlogand e #x7ff) 21)) (fxlogior (fxsrl e 25) (fxsll (fxlogand e #x1ffffff) 7)))) (ch (fxlogxor (fxlogand e f) (fxlogand (fxlogand (fxlognot e) M) g))) (t1 (fxlogand (fx+ h S1 ch (vector-ref K i) (fxvector-ref w i)) M)) (S0 (fxlogxor (fxlogior (fxsrl a 2) (fxsll (fxlogand a #x3) 30)) (fxlogior (fxsrl a 13) (fxsll (fxlogand a #x1fff) 19)) (fxlogior (fxsrl a 22) (fxsll (fxlogand a #x3fffff) 10)))) (maj (fxlogxor (fxlogand a b) (fxlogand a c) (fxlogand b c))) (t2 (fxlogand (fx+ S0 maj) M))) (round (fx+ i 1) (fxlogand (fx+ t1 t2) M) a b c (fxlogand (fx+ d t1) M) e f g))))) (let ((pos off)) (when (and (fx> fill 0) (fx< pos end)) (let ((take (fxmin (fx- 64 fill) (fx- end pos)))) (bytevector-copy! bv pos out (fx+ 32 fill) take) (set! fill (fx+ fill take)) (set! pos (fx+ pos take)) (when (fx= fill 64) (compress! out 32) (set! fill 0)))) (let main ((p pos)) (if (fx<= (fx+ p 64) end) (begin (compress! bv p) (main (fx+ p 64))) (let ((rem (fx- end p))) (when (fx> rem 0) (bytevector-copy! bv p out (fx+ 32 fill) rem) (set! fill (fx+ fill rem)))))) (bytevector-u32-set! out 0 h0 (endianness big)) (bytevector-u32-set! out 4 h1 (endianness big)) (bytevector-u32-set! out 8 h2 (endianness big)) (bytevector-u32-set! out 12 h3 (endianness big)) (bytevector-u32-set! out 16 h4 (endianness big)) (bytevector-u32-set! out 20 h5 (endianness big)) (bytevector-u32-set! out 24 h6 (endianness big)) (bytevector-u32-set! out 28 h7 (endianness big)) (bytevector-u32-set! out 96 fill (endianness big)) (bytevector-u64-set! out 100 tot (endianness big)) out)))"
prim__sha256FeedSlice : Buffer -> Buffer -> Int -> Int -> Buffer

%foreign "scheme:(lambda (s) (string->utf8 s))"
prim__strToUtf8Bv : String -> Buffer

%foreign "scheme:(lambda (bv) (bytevector-length bv))"
prim__bvLen : Buffer -> Int

%foreign "scheme:(lambda (n) (let ((hdr (make-bytevector 8 0))) (bytevector-u64-set! hdr 0 n (endianness big)) hdr))"
prim__lenFrameBv : Int -> Buffer

%foreign "scheme:(lambda (ctx) (let* ((tot (bytevector-u64-ref ctx 100 (endianness big))) (fill (bytevector-u32-ref ctx 96 (endianness big))) (padLen (if (fx< fill 56) (fx- 56 fill) (fx- 120 fill))) (pad (make-bytevector (fx+ padLen 8) 0))) (bytevector-u8-set! pad 0 #x80) (bytevector-u64-set! pad padLen (* tot 8) (endianness big)) pad))"
prim__sha256PadBv : Buffer -> Buffer

||| Immutable streaming SHA-256 accumulator backed by a 108-byte bytevector.
export
data Sha256Ctx : Type where
  MkSha256Ctx : Buffer -> Sha256Ctx

export
sha256Init : Sha256Ctx
sha256Init = MkSha256Ctx (prim__sha256CtxInit 0)

export
sha256FeedSlice : Sha256Ctx -> ByteBuf -> Int -> Int -> Sha256Ctx
sha256FeedSlice (MkSha256Ctx ctx) buf off len =
  withByteBuf buf (\bv, _ => MkSha256Ctx (prim__sha256FeedSlice ctx bv off len))

export
sha256FeedFrameSlice : Sha256Ctx -> ByteBuf -> Int -> Int -> Sha256Ctx
sha256FeedFrameSlice (MkSha256Ctx ctx) buf off len =
  withByteBuf buf (\bv, _ =>
    let hdr = prim__lenFrameBv len
        c1 = prim__sha256FeedSlice ctx hdr 0 8 in
    MkSha256Ctx (prim__sha256FeedSlice c1 bv off len))

export
sha256FeedUtf8 : Sha256Ctx -> String -> Sha256Ctx
sha256FeedUtf8 (MkSha256Ctx ctx) s =
  let bv = prim__strToUtf8Bv s
      len = prim__bvLen bv in
  MkSha256Ctx (prim__sha256FeedSlice ctx bv 0 len)

export
sha256FeedFrameUtf8 : Sha256Ctx -> String -> Sha256Ctx
sha256FeedFrameUtf8 (MkSha256Ctx ctx) s =
  let bv = prim__strToUtf8Bv s
      len = prim__bvLen bv
      hdr = prim__lenFrameBv len
      c1 = prim__sha256FeedSlice ctx hdr 0 8 in
  MkSha256Ctx (prim__sha256FeedSlice c1 bv 0 len)

%foreign "scheme:(lambda (w0 w1 w2 w3 w4 w5 w6 w7) (let ((bv (make-bytevector 32))) (bytevector-u32-set! bv 0 w0 (endianness big)) (bytevector-u32-set! bv 4 w1 (endianness big)) (bytevector-u32-set! bv 8 w2 (endianness big)) (bytevector-u32-set! bv 12 w3 (endianness big)) (bytevector-u32-set! bv 16 w4 (endianness big)) (bytevector-u32-set! bv 20 w5 (endianness big)) (bytevector-u32-set! bv 24 w6 (endianness big)) (bytevector-u32-set! bv 28 w7 (endianness big)) bv))"
prim__digestToBv : Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Bits32 -> Buffer

export
sha256FeedFrameDigest : Sha256Ctx -> Digest -> Sha256Ctx
sha256FeedFrameDigest (MkSha256Ctx ctx) (MkDigest a b c d e f g h) =
  let bv = prim__digestToBv a b c d e f g h
      hdr = prim__lenFrameBv 32
      c1 = prim__sha256FeedSlice ctx hdr 0 8 in
  MkSha256Ctx (prim__sha256FeedSlice c1 bv 0 32)

export
sha256Final : Sha256Ctx -> Digest
sha256Final (MkSha256Ctx ctx) =
  let pad = prim__sha256PadBv ctx
      done = prim__sha256FeedSlice ctx pad 0 (prim__bvLen pad) in
  digestFromBv done

||| The SHA-256 digest of a text's UTF-8 bytes.
export
sha256Utf8 : String -> Digest
sha256Utf8 s = sha256Final (sha256FeedUtf8 sha256Init s)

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
  hashList (bytesToList (bytesFromUtf8 dom) ++ (0 :: bytesToList payload))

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

-- A lowercase hexadecimal digit's value.
hexValue : Char -> Lookup Bits32
hexValue c = let n = ord c in
  if andB (n >= 48) (n <= 57) then Found (cast (n - 48))
  else if andB (n >= 97) (n <= 102) then Found (cast (n - 87))
  else Missing

-- Eight lowercase hexadecimal digits from the front of a list as one word, most significant first, with the rest.
hexWordRest : List Char -> Lookup (Bits32, List Char)
hexWordRest cs = go cs 8 0
  where
    go : List Char -> Nat -> Bits32 -> Lookup (Bits32, List Char)
    go rest Z acc = Found (acc, rest)
    go (c :: rest) (S k) acc = case hexValue c of
      Found v => go rest k (prim__shl_Bits32 acc 4 .|. v)
      Missing => Missing
    go [] (S _) _ = Missing

||| A digest read from 64 lowercase hexadecimal digits, the text digestHex writes; anything else is no digest.
export
digestOfHex : List Char -> Lookup Digest
digestOfHex cs = case wordsOf 8 cs of
    Found [a, b, c, d, e, f, g, h] => Found (MkDigest a b c d e f g h)
    _ => Missing
  where
    wordsOf : Nat -> List Char -> Lookup (List Bits32)
    wordsOf Z [] = Found []
    wordsOf Z (_ :: _) = Missing
    wordsOf (S k) xs = case hexWordRest xs of
      Found (w, rest) => mapLookup (w ::) (wordsOf k rest)
      Missing => Missing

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
