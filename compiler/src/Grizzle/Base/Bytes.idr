||| Byte strings, PostgreSQL identifier byte strings, UTF-8, and bit sets.
|||
||| `Bytes` is an immutable byte string with its length: built by appending, read in order (UTF-8 decoding, SHA-256,
||| JSON writing all read bytes front to back). Random access by offset walks from the front; the engine's tables
||| that are read at random (the Unicode tables) are ASCII blobs searched where they lie (`Grizzle.Encoding.UnicodeTables`).
||| UTF-8 has one implementation, here (RFC 3629: no overlong form, no surrogate, nothing past U+10FFFF).
module Grizzle.Base.Bytes

import Data.Bits
import Data.Buffer
import Data.List
import Grizzle.Base.Prelude

%default total

||| Bounds-checked O(1) code-point lookup in a string (returns NUL if out of range), total without unpacking.
export
%foreign "scheme:(lambda (s i) (if (and (fx>= i 0) (fx< i (string-length s))) (string-ref s i) (integer->char 0)))"
strCharAt : String -> Int -> Char

------------------------------------------------------------------------------
-- Bytes
------------------------------------------------------------------------------

||| A byte string. Its length is its list's, so no stored count can disagree with the bytes or wrap.
export
data Bytes : Type where
  MkBytes : (octets : List Bits8) -> Bytes

export
emptyBytes : Bytes
emptyBytes = MkBytes []

||| The length in bytes: one pass, which every reader of the bytes pays anyway.
export
byteLen : Bytes -> Nat
byteLen (MkBytes xs) = length xs

export
bytesFromList : List Bits8 -> Bytes
bytesFromList = MkBytes

export
bytesToList : Bytes -> List Bits8
bytesToList (MkBytes xs) = xs

||| The byte at an offset from the front.
export
lookupByte : Bytes -> Nat -> Lookup Bits8
lookupByte (MkBytes xs) i = indexList i xs

export
concatBytes : Bytes -> Bytes -> Bytes
concatBytes (MkBytes xs) (MkBytes ys) = MkBytes (xs ++ ys)

||| The bytes of each, in order, appended in one pass over the list.
export
concatBytesList : List Bytes -> Bytes
concatBytesList bs = go [] (reverse bs)
  where
    go : List Bits8 -> List Bytes -> Bytes
    go acc [] = MkBytes acc
    go acc (MkBytes xs :: rest) = go (xs ++ acc) rest

||| The bytes from an offset, as many of a count as there are.
export
sliceBytes : Bytes -> (start : Nat) -> (count : Nat) -> Bytes
sliceBytes (MkBytes xs) start count = MkBytes (take count (drop start xs))

||| Whether a byte occurs.
export
hasByte : Bits8 -> Bytes -> Bool
hasByte b (MkBytes xs) = go xs
  where
    go : List Bits8 -> Bool
    go [] = False
    go (y :: ys) = if y == b then True else go ys

||| Unsigned bytewise comparison: the order of C.UTF-8 text.
export
compareBytes : Bytes -> Bytes -> Ordering
compareBytes (MkBytes xs) (MkBytes ys) = go xs ys
  where
    go : List Bits8 -> List Bits8 -> Ordering
    go [] [] = EQ
    go [] (_ :: _) = LT
    go (_ :: _) [] = GT
    go (a :: as) (b :: bs) = case compare a b of
      EQ => go as bs
      o => o

export
Eq Bytes where
  a == b = compareBytes a b == EQ

export
Ord Bytes where
  compare = compareBytes

------------------------------------------------------------------------------
-- Building bytes front to back
------------------------------------------------------------------------------

||| Bytes being written: appended at the end in O(1) each, read out once.
export
data ByteBuilder : Type where
  MkByteBuilder : (reversed : List Bits8) -> ByteBuilder

export
newBuilder : ByteBuilder
newBuilder = MkByteBuilder []

export
pushByte : Bits8 -> ByteBuilder -> ByteBuilder
pushByte b (MkByteBuilder rs) = MkByteBuilder (b :: rs)

export
pushBytes : Bytes -> ByteBuilder -> ByteBuilder
pushBytes (MkBytes xs) (MkByteBuilder rs) = MkByteBuilder (go xs rs)
  where
    go : List Bits8 -> List Bits8 -> List Bits8
    go [] acc = acc
    go (y :: ys) acc = go ys (y :: acc)

||| Four bytes, most significant first.
export
pushWord32 : Bits32 -> ByteBuilder -> ByteBuilder
pushWord32 w b =
  pushByte (cast w) (pushByte (cast (shiftR w 8)) (pushByte (cast (shiftR w 16)) (pushByte (cast (shiftR w 24)) b)))

export
builtBytes : ByteBuilder -> Bytes
builtBytes (MkByteBuilder rs) = MkBytes (reverse rs)

------------------------------------------------------------------------------
-- UTF-8 (RFC 3629)
------------------------------------------------------------------------------

||| A character's UTF-8 bytes, pushed front to back. A `Char` is a Unicode scalar value (the host's character
||| range: no surrogate, nothing past U+10FFFF), so its width is decided by its code point alone.
pushChar : Char -> ByteBuilder -> ByteBuilder
pushChar ch b = let c : Bits32 = cast (ord ch) in
  if c < 0x80 then pushByte (cast c) b
  else if c < 0x800 then
    pushByte (cast (0x80 .|. (c .&. 0x3F))) (pushByte (cast (0xC0 .|. shiftR c 6)) b)
  else if c < 0x10000 then
    pushByte (cast (0x80 .|. (c .&. 0x3F)))
      (pushByte (cast (0x80 .|. (shiftR c 6 .&. 0x3F))) (pushByte (cast (0xE0 .|. shiftR c 12)) b))
  else
    pushByte (cast (0x80 .|. (c .&. 0x3F)))
      (pushByte (cast (0x80 .|. (shiftR c 6 .&. 0x3F)))
        (pushByte (cast (0x80 .|. (shiftR c 12 .&. 0x3F))) (pushByte (cast (0xF0 .|. shiftR c 18)) b)))

||| A string's UTF-8 bytes, scanned directly by code-point index without unpacking to a character list.
export
bytesFromUtf8 : String -> Bytes
bytesFromUtf8 s =
  let n = prim__strLength s in
  MkBytes (go (cast {to = Nat} n) (n - 1) [])
  where
    prependChar : Char -> List Bits8 -> List Bits8
    prependChar ch acc = let c : Bits32 = cast (ord ch) in
      if c < 0x80 then cast c :: acc
      else if c < 0x800 then
        cast (0xC0 .|. shiftR c 6) :: cast (0x80 .|. (c .&. 0x3F)) :: acc
      else if c < 0x10000 then
        cast (0xE0 .|. shiftR c 12) :: cast (0x80 .|. (shiftR c 6 .&. 0x3F)) :: cast (0x80 .|. (c .&. 0x3F)) :: acc
      else
        cast (0xF0 .|. shiftR c 18) :: cast (0x80 .|. (shiftR c 12 .&. 0x3F)) :: cast (0x80 .|. (shiftR c 6 .&. 0x3F)) :: cast (0x80 .|. (c .&. 0x3F)) :: acc
    go : Nat -> Int -> List Bits8 -> List Bits8
    go Z _ acc = acc
    go (S f) i acc = go f (i - 1) (prependChar (strCharAt s i) acc)

||| The width of a code point's UTF-8 form.
utf8Width : Bits32 -> Nat
utf8Width c = if c < 0x80 then 1 else if c < 0x800 then 2 else if c < 0x10000 then 3 else 4

||| The number of UTF-8 bytes of a string, without building them or unpacking.
export
utf8Length : String -> Nat
utf8Length s =
  let n = prim__strLength s in
  go (cast {to = Nat} n) 0 0
  where
    go : Nat -> Int -> Nat -> Nat
    go Z _ acc = acc
    go (S f) i acc = go f (i + 1) (acc + utf8Width (cast (ord (strCharAt s i))))

isContinuation : Bits8 -> Bool
isContinuation b = (b .&. 0xC0) == 0x80

low6 : Bits8 -> Bits32
low6 b = cast (b .&. 0x3F)

inBytes : Bits8 -> Bits8 -> Bits8 -> Bool
inBytes lo hi b = if b >= lo then b <= hi else False

||| Decoded UTF-8: the text, or the byte offset of the first ill-formed sequence.
public export
data Utf8Decode : Type where
  Utf8Text : String -> Utf8Decode
  Utf8Invalid : (offset : Nat) -> Utf8Decode

export
Eq Utf8Decode where
  Utf8Text a == Utf8Text b = a == b
  Utf8Invalid a == Utf8Invalid b = a == b
  _ == _ = False

||| Decode well-formed UTF-8 (RFC 3629, Table 3-7 of the Unicode Standard: no overlong form, no surrogate, nothing
||| past U+10FFFF), one sequence of one to four bytes at a time, then the bytes after it.
export
utf8Decode : Bytes -> Utf8Decode
utf8Decode (MkBytes xs) = go 0 xs []
  where
    scalar : Bits32 -> Char
    scalar c = chr (cast c)
    go : Nat -> List Bits8 -> List Char -> Utf8Decode
    go _ [] acc = Utf8Text (pack (reverse acc))
    go off (b0 :: rest) acc =
      if b0 < 0x80 then go (S off) rest (scalar (cast b0) :: acc)
      else if b0 < 0xC2 then Utf8Invalid off
      else if b0 < 0xE0 then case rest of
        (b1 :: r) =>
          if isContinuation b1
            then go (off + 2) r (scalar (shiftL (cast (b0 .&. 0x1F)) 6 .|. low6 b1) :: acc)
            else Utf8Invalid off
        [] => Utf8Invalid off
      else if b0 < 0xF0 then case rest of
        (b1 :: b2 :: r) =>
          if inBytes (if b0 == 0xE0 then 0xA0 else 0x80) (if b0 == 0xED then 0x9F else 0xBF) b1 && isContinuation b2
            then go (off + 3) r (scalar (shiftL (cast (b0 .&. 0x0F)) 12 .|. shiftL (low6 b1) 6 .|. low6 b2) :: acc)
            else Utf8Invalid off
        _ => Utf8Invalid off
      else if b0 < 0xF5 then case rest of
        (b1 :: b2 :: b3 :: r) =>
          if inBytes (if b0 == 0xF0 then 0x90 else 0x80) (if b0 == 0xF4 then 0x8F else 0xBF) b1
               && isContinuation b2 && isContinuation b3
            then go (off + 4) r (scalar (shiftL (cast (b0 .&. 0x07)) 18 .|. shiftL (low6 b1) 12 .|. shiftL (low6 b2) 6 .|. low6 b3) :: acc)
            else Utf8Invalid off
        _ => Utf8Invalid off
      else Utf8Invalid off

||| Whether bytes are well-formed UTF-8.
export
utf8Valid : Bytes -> Bool
utf8Valid bs = isText (utf8Decode bs)
  where
    isText : Utf8Decode -> Bool
    isText (Utf8Text _) = True
    isText (Utf8Invalid _) = False

------------------------------------------------------------------------------
-- Immutable contiguous byte buffers (frozen once at the IO boundary)
------------------------------------------------------------------------------

||| An immutable byte buffer backed by a flat bytevector: created and frozen once at an IO boundary and never mutated
||| thereafter, allowing O(1) indexed byte access and zero-copy UTF-8 slicing without building a `List Bits8`.
export
data ByteBuf : Type where
  MkByteBuf : Buffer -> Int -> ByteBuf

||| Freeze a freshly filled buffer of `len` bytes into an immutable `ByteBuf`. The caller must never mutate `buf`
||| after freezing.
export
freezeBuffer : HasIO io => Buffer -> Int -> io ByteBuf
freezeBuffer buf len = pure (MkByteBuf buf len)

||| Wrap a freshly created, never-mutated bytevector and its length into an immutable `ByteBuf`.
export %inline
wrapImmutableBuffer : Buffer -> Int -> ByteBuf
wrapImmutableBuffer = MkByteBuf

||| Read the underlying immutable buffer and byte length of a `ByteBuf`.
export %inline
withByteBuf : ByteBuf -> (Buffer -> Int -> a) -> a
withByteBuf (MkByteBuf buf len) f = f buf len

export %inline
byteBufLen : ByteBuf -> Int
byteBufLen (MkByteBuf _ n) = n

%foreign "scheme:(lambda (bv i) (if (and (fx>= i 0) (fx< i (bytevector-length bv))) (bytevector-u8-ref bv i) 0))"
prim__bvRef : Buffer -> Int -> Bits8

export %inline
byteBufAt : ByteBuf -> Int -> Bits8
byteBufAt (MkByteBuf buf _) i = prim__bvRef buf i

%foreign "scheme:(lambda (bv pos lim) (let ((end (fxmin lim (bytevector-length bv)))) (let loop ((i (fxmax pos 0))) (if (fx>= i end) i (let ((b (bytevector-u8-ref bv i))) (if (and (fx>= b #x20) (fx< b #x80) (not (fx= b #x22)) (not (fx= b #x5C))) (loop (fx+ i 1)) i))))))"
prim__scanJsonPlainAscii : Buffer -> Int -> Int -> Int

||| Scan forward in a `ByteBuf` from `pos` up to `lim` across plain printable ASCII JSON string bytes (`0x20..0x7F`
||| excluding `"` and `\`), returning the first index that stops the run (or `lim`).
export %inline
scanJsonPlainAscii : ByteBuf -> Int -> Int -> Int
scanJsonPlainAscii (MkByteBuf buf _) pos lim = prim__scanJsonPlainAscii buf pos lim

%foreign "scheme:(lambda (bv len) (let ((lim (fxmin (fxmax len 0) (bytevector-length bv)))) (let loop ((pos 0) (cps 0)) (if (fx>= pos lim) cps (let ((b0 (bytevector-u8-ref bv pos))) (cond [(fx< b0 #x80) (loop (fx+ pos 1) (fx+ cps 1))] [(fx< b0 #xC2) (fx- -1 pos)] [(fx< b0 #xE0) (if (and (fx< (fx+ pos 1) lim) (fx= (fxlogand (bytevector-u8-ref bv (fx+ pos 1)) #xC0) #x80)) (loop (fx+ pos 2) (fx+ cps 1)) (fx- -1 pos))] [(fx< b0 #xF0) (if (and (fx< (fx+ pos 2) lim) (let ((b1 (bytevector-u8-ref bv (fx+ pos 1)))) (and (fx>= b1 (if (fx= b0 #xE0) #xA0 #x80)) (fx<= b1 (if (fx= b0 #xED) #x9F #xBF)))) (fx= (fxlogand (bytevector-u8-ref bv (fx+ pos 2)) #xC0) #x80)) (loop (fx+ pos 3) (fx+ cps 1)) (fx- -1 pos))] [(fx< b0 #xF5) (if (and (fx< (fx+ pos 3) lim) (let ((b1 (bytevector-u8-ref bv (fx+ pos 1)))) (and (fx>= b1 (if (fx= b0 #xF0) #x90 #x80)) (fx<= b1 (if (fx= b0 #xF4) #x8F #xBF)))) (fx= (fxlogand (bytevector-u8-ref bv (fx+ pos 2)) #xC0) #x80) (fx= (fxlogand (bytevector-u8-ref bv (fx+ pos 3)) #xC0) #x80)) (loop (fx+ pos 4) (fx+ cps 1)) (fx- -1 pos))] [else (fx- -1 pos)]))))))"
prim__utf8Validate : Buffer -> Int -> Int

||| Validate well-formed UTF-8 (RFC 3629, Table 3-7) over a flat `ByteBuf` without allocating a character list:
||| returns `Left byteOffset` at the first ill-formed sequence, or `Right codePointCount` when valid.
export
utf8ValidateBuf : ByteBuf -> Either Nat Nat
utf8ValidateBuf (MkByteBuf buf len) =
  let r = prim__utf8Validate buf len in
  if r < 0 then Left (cast (-(r + 1))) else Right (cast r)

------------------------------------------------------------------------------
-- PostgreSQL identifiers
------------------------------------------------------------------------------

||| The bytes PostgreSQL holds as an identifier, quoted if need be: non-empty, at most NAMEDATALEN - 1 (63) bytes, no
||| NUL, well-formed UTF-8. Made only by `identFromBytes`.
export
data IdentBytes : Type where
  MkIdentBytes : (raw : Bytes)
              -> (0 nonEmpty : (0 < byteLen raw) = True)
              -> (0 fits : (byteLen raw <= 63) = True)
              -> (0 noNul : hasByte 0 raw = False)
              -> (0 wellFormed : utf8Valid raw = True)
              -> IdentBytes

||| Why bytes are not an identifier.
public export
data IdentFault : Type where
  IdentEmpty : IdentFault
  IdentTooLong : (bytes : Nat) -> IdentFault
  IdentHasNul : IdentFault
  IdentIllFormed : (offset : Nat) -> IdentFault

public export
data IdentCheck : Type where
  IsIdent : IdentBytes -> IdentCheck
  NotIdent : IdentFault -> IdentCheck

export
identFromBytes : Bytes -> IdentCheck
identFromBytes bs = case checkBool (0 < byteLen bs) of
  IsFalse _ => NotIdent IdentEmpty
  IsTrue pNonEmpty => case checkBool (byteLen bs <= 63) of
    IsFalse _ => NotIdent (IdentTooLong (byteLen bs))
    IsTrue pFits => case checkBool (hasByte 0 bs) of
      IsTrue _ => NotIdent IdentHasNul
      IsFalse pNoNul => wellFormed bs pNonEmpty pFits pNoNul
  where
    wellFormed : (b : Bytes) -> (0 _ : (0 < byteLen b) = True) -> (0 _ : (byteLen b <= 63) = True) ->
                 (0 _ : hasByte 0 b = False) -> IdentCheck
    wellFormed b p1 p2 p3 with (utf8Decode b) proof eq
      wellFormed b p1 p2 p3 | Utf8Invalid off = NotIdent (IdentIllFormed off)
      wellFormed b p1 p2 p3 | Utf8Text _ = IsIdent (MkIdentBytes b p1 p2 p3 (rewrite eq in Refl))

export
identFromString : String -> IdentCheck
identFromString s = identFromBytes (bytesFromUtf8 s)

export
identBytes : IdentBytes -> Bytes
identBytes (MkIdentBytes raw _ _ _ _) = raw

export
0 identFits : (i : IdentBytes) -> (byteLen (identBytes i) <= 63) = True
identFits (MkIdentBytes _ _ p _ _) = p

export
0 identNonEmpty : (i : IdentBytes) -> (0 < byteLen (identBytes i)) = True
identNonEmpty (MkIdentBytes _ p _ _ _) = p

export
0 identNoNul : (i : IdentBytes) -> hasByte 0 (identBytes i) = False
identNoNul (MkIdentBytes _ _ _ p _) = p

export
0 identWellFormed : (i : IdentBytes) -> utf8Valid (identBytes i) = True
identWellFormed (MkIdentBytes _ _ _ _ p) = p

||| An identifier's text (its bytes are well-formed UTF-8 by construction).
export
identText : IdentBytes -> String
identText (MkIdentBytes raw _ _ _ ok) with (utf8Decode raw)
  identText (MkIdentBytes raw _ _ _ ok) | Utf8Text s = s
  identText (MkIdentBytes raw _ _ _ Refl) | Utf8Invalid _ impossible

export
Eq IdentBytes where
  a == b = identBytes a == identBytes b

export
Ord IdentBytes where
  compare a b = compareBytes (identBytes a) (identBytes b)

------------------------------------------------------------------------------
-- Bit sets
------------------------------------------------------------------------------

||| A set of the naturals below its capacity, as 64-bit words, lowest first: as many words as the capacity needs, no
||| bit at or past the capacity set. Made only here, so every operation keeps both.
export
data BitSet : (capacity : Bits32) -> Type where
  MkBitSet : (capacity : Bits32) -> (words : List Bits64) -> BitSet capacity

||| The words a capacity needs (no 32-bit overflow near the top of the range).
wordsFor : Bits32 -> Nat
wordsFor 0 = 0
wordsFor c = S (cast ((c - 1) `shiftR` 6))

||| Combine two sets' words, word by word (the operations keep no bit at or past the capacity, since 0 op 0 = 0).
combineWords : (Bits64 -> Bits64 -> Bits64) -> List Bits64 -> List Bits64 -> List Bits64
combineWords f a b = go a b []
  where
    go : List Bits64 -> List Bits64 -> List Bits64 -> List Bits64
    go (x :: xs) (y :: ys) acc = go xs ys (f x y :: acc)
    go _ _ acc = reverse acc

bitOf : Bits32 -> Bits64
bitOf i = prim__shl_Bits64 1 (cast (i .&. 63))

export
emptyBitSet : (capacity : Bits32) -> BitSet capacity
emptyBitSet c = MkBitSet c (replicate (wordsFor c) 0)

updateWord : Nat -> (Bits64 -> Bits64) -> List Bits64 -> List Bits64
updateWord _ _ [] = []
updateWord Z f (w :: ws) = f w :: ws
updateWord (S k) f (w :: ws) = w :: updateWord k f ws

wordAt : Nat -> List Bits64 -> Bits64
wordAt _ [] = 0
wordAt Z (w :: _) = w
wordAt (S k) (_ :: ws) = wordAt k ws

||| The set with one more member.
export
bitSetInsert : Below32 capacity -> BitSet capacity -> BitSet capacity
bitSetInsert (MkBelow32 i _) (MkBitSet c ws) = MkBitSet c (updateWord (cast (shiftR i 6)) (.|. bitOf i) ws)

export
bitSetRemove : Below32 capacity -> BitSet capacity -> BitSet capacity
bitSetRemove (MkBelow32 i _) (MkBitSet c ws) = MkBitSet c (updateWord (cast (shiftR i 6)) (.&. complement (bitOf i)) ws)

export
bitSetMember : Below32 capacity -> BitSet capacity -> Bool
bitSetMember (MkBelow32 i _) (MkBitSet _ ws) = (wordAt (cast (shiftR i 6)) ws .&. bitOf i) /= 0

export
bitSetUnion : BitSet capacity -> BitSet capacity -> BitSet capacity
bitSetUnion (MkBitSet c a) (MkBitSet _ b) = MkBitSet c (combineWords (.|.) a b)

export
bitSetIntersect : BitSet capacity -> BitSet capacity -> BitSet capacity
bitSetIntersect (MkBitSet c a) (MkBitSet _ b) = MkBitSet c (combineWords (.&.) a b)

export
bitSetDifference : BitSet capacity -> BitSet capacity -> BitSet capacity
bitSetDifference (MkBitSet c a) (MkBitSet _ b) = MkBitSet c (combineWords (\x, y => x .&. complement y) a b)

export
bitSetIsEmpty : BitSet capacity -> Bool
bitSetIsEmpty (MkBitSet _ ws) = go ws
  where
    go : List Bits64 -> Bool
    go [] = True
    go (w :: rest) = if w == 0 then go rest else False

||| Whether every member of the left is a member of the right.
export
bitSetSubset : BitSet capacity -> BitSet capacity -> Bool
bitSetSubset (MkBitSet _ a) (MkBitSet _ b) = go a b
  where
    go : List Bits64 -> List Bits64 -> Bool
    go (x :: xs) (y :: ys) = if (x .&. complement y) == 0 then go xs ys else False
    go _ _ = True

popCount64 : Bits64 -> Bits32
popCount64 x =
  let x1 = x - (shiftR x 1 .&. 0x5555555555555555)
      x2 = (x1 .&. 0x3333333333333333) + (shiftR x1 2 .&. 0x3333333333333333)
      x3 = (x2 + shiftR x2 4) .&. 0x0F0F0F0F0F0F0F0F
   in cast (shiftR (x3 * 0x0101010101010101) 56)

export
bitSetCount : BitSet capacity -> Bits32
bitSetCount (MkBitSet _ ws) = go ws 0
  where
    go : List Bits64 -> Bits32 -> Bits32
    go [] n = n
    go (w :: rest) n = go rest (n + popCount64 w)

||| The members, ascending, each below the capacity: each set bit found by isolating the lowest, O(words + members).
export
bitSetMembers : BitSet capacity -> List (Below32 capacity)
bitSetMembers (MkBitSet c ws) = reverse (words 0 ws [])
  where
    member : Bits32 -> List (Below32 c) -> List (Below32 c)
    member i acc = case mkBelow32 i c of
      FitsBelow32 b => b :: acc
      ExceedsBelow32 _ _ => acc
    bits : Bits32 -> Nat -> Bits64 -> List (Below32 c) -> List (Below32 c)
    bits _ Z _ acc = acc
    bits base (S k) w acc =
      if w == 0 then acc
      else
        let lowest = w .&. (0 - w)
         in bits base k (w .&. (w - 1)) (member (base + popCount64 (lowest - 1)) acc)
    words : Bits32 -> List Bits64 -> List (Below32 c) -> List (Below32 c)
    words _ [] acc = acc
    words base (w :: rest) acc = words (base + 64) rest (bits base 64 w acc)

export
Eq (BitSet capacity) where
  MkBitSet _ a == MkBitSet _ b = sameWords a b
    where
      sameWords : List Bits64 -> List Bits64 -> Bool
      sameWords [] [] = True
      sameWords (x :: xs) (y :: ys) = if x == y then sameWords xs ys else False
      sameWords _ _ = False
