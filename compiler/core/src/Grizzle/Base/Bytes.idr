||| Byte strings, PostgreSQL identifier byte strings, UTF-8, and bit sets.
|||
||| `Bytes` is an immutable byte string with its length: built by appending, read in order (UTF-8 decoding, SHA-256,
||| JSON writing all read bytes front to back). Random access by offset walks from the front; the engine's tables
||| that are read at random (the Unicode tables) are ASCII blobs searched where they lie (`Grizzle.Encoding.UnicodeTables`).
||| UTF-8 has one implementation, here (RFC 3629: no overlong form, no surrogate, nothing past U+10FFFF).
module Grizzle.Base.Bytes

import Data.Bits
import Data.List
import Grizzle.Base.Prelude

%default total

------------------------------------------------------------------------------
-- Bytes
------------------------------------------------------------------------------

||| A byte string and its length in bytes.
export
data Bytes : Type where
  MkBytes : (len : Bits32) -> (octets : List Bits8) -> Bytes

export
emptyBytes : Bytes
emptyBytes = MkBytes 0 []

export
byteLen : Bytes -> Bits32
byteLen (MkBytes n _) = n

export
bytesFromList : List Bits8 -> Bytes
bytesFromList xs = MkBytes (cast (length xs)) xs

export
bytesToList : Bytes -> List Bits8
bytesToList (MkBytes _ xs) = xs

||| The byte at an offset from the front.
export
lookupByte : Bytes -> Bits32 -> Lookup Bits8
lookupByte (MkBytes n xs) i = if i < n then indexList (cast i) xs else Missing

export
concatBytes : Bytes -> Bytes -> Bytes
concatBytes (MkBytes m xs) (MkBytes n ys) = MkBytes (m + n) (xs ++ ys)

||| The bytes of each, in order, appended in one pass over the list.
export
concatBytesList : List Bytes -> Bytes
concatBytesList bs = go 0 [] (reverse bs)
  where
    go : Bits32 -> List Bits8 -> List Bytes -> Bytes
    go n acc [] = MkBytes n acc
    go n acc (MkBytes m xs :: rest) = go (n + m) (xs ++ acc) rest

||| The bytes from an offset, at most a count of them.
export
sliceBytes : Bytes -> (start : Bits32) -> (count : Bits32) -> Bytes
sliceBytes (MkBytes n xs) start count =
  if start >= n
    then emptyBytes
    else
      let avail = n - start
          taken = if count <= avail then count else avail
       in MkBytes taken (take (cast taken) (drop (cast start) xs))

||| Whether a byte occurs.
export
hasByte : Bits8 -> Bytes -> Bool
hasByte b (MkBytes _ xs) = go xs
  where
    go : List Bits8 -> Bool
    go [] = False
    go (y :: ys) = if y == b then True else go ys

||| Unsigned bytewise comparison: the order of C.UTF-8 text.
export
compareBytes : Bytes -> Bytes -> Ordering
compareBytes (MkBytes _ xs) (MkBytes _ ys) = go xs ys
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
  a == b = if byteLen a == byteLen b then compareBytes a b == EQ else False

export
Ord Bytes where
  compare = compareBytes

------------------------------------------------------------------------------
-- Building bytes front to back
------------------------------------------------------------------------------

||| Bytes being written: appended at the end in O(1) each, read out once.
export
data ByteBuilder : Type where
  MkByteBuilder : (len : Bits32) -> (reversed : List Bits8) -> ByteBuilder

export
newBuilder : ByteBuilder
newBuilder = MkByteBuilder 0 []

export
pushByte : Bits8 -> ByteBuilder -> ByteBuilder
pushByte b (MkByteBuilder n rs) = MkByteBuilder (n + 1) (b :: rs)

export
pushBytes : Bytes -> ByteBuilder -> ByteBuilder
pushBytes (MkBytes m xs) (MkByteBuilder n rs) = MkByteBuilder (n + m) (go xs rs)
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
builtBytes (MkByteBuilder n rs) = MkBytes n (reverse rs)

------------------------------------------------------------------------------
-- UTF-8 (RFC 3629)
------------------------------------------------------------------------------

||| A code point's UTF-8 bytes, pushed front to back. A surrogate code point (which no Idris string on a conforming
||| host holds) is written as its three-byte form, which `utf8Decode` refuses: an ill-formed input stays visible.
pushCodePoint : Bits32 -> ByteBuilder -> ByteBuilder
pushCodePoint c b =
  if c < 0x80 then pushByte (cast c) b
  else if c < 0x800 then
    pushByte (cast (0x80 .|. (c .&. 0x3F))) (pushByte (cast (0xC0 .|. shiftR c 6)) b)
  else if c < 0x10000 then
    pushByte (cast (0x80 .|. (c .&. 0x3F)))
      (pushByte (cast (0x80 .|. (shiftR c 6 .&. 0x3F))) (pushByte (cast (0xE0 .|. shiftR c 12)) b))
  else if c <= 0x10FFFF then
    pushByte (cast (0x80 .|. (c .&. 0x3F)))
      (pushByte (cast (0x80 .|. (shiftR c 6 .&. 0x3F)))
        (pushByte (cast (0x80 .|. (shiftR c 12 .&. 0x3F))) (pushByte (cast (0xF0 .|. shiftR c 18)) b)))
  else
    -- past U+10FFFF: four bytes no decoder accepts (0xFF is never a lead byte)
    pushByte 0x80 (pushByte 0x80 (pushByte 0x80 (pushByte 0xFF b)))

||| A string's UTF-8 bytes.
export
bytesFromUtf8 : String -> Bytes
bytesFromUtf8 s = builtBytes (go (unpack s) newBuilder)
  where
    go : List Char -> ByteBuilder -> ByteBuilder
    go [] b = b
    go (c :: cs) b = go cs (pushCodePoint (cast (ord c)) b)

||| The width of a code point's UTF-8 form.
utf8Width : Bits32 -> Bits32
utf8Width c = if c < 0x80 then 1 else if c < 0x800 then 2 else if c < 0x10000 then 3 else 4

||| The number of UTF-8 bytes of a string, without building them.
export
utf8Length : String -> Bits32
utf8Length s = go (unpack s) 0
  where
    go : List Char -> Bits32 -> Bits32
    go [] n = n
    go (c :: cs) n = go cs (n + utf8Width (cast (ord c)))

||| What decoding the front of the bytes gives: a code point and the bytes after it, or the offset of the first ill-formed byte.
data Utf8Decoded : Type where
  Scalar : Bits32 -> List Bits8 -> Utf8Decoded
  IllFormed : Utf8Decoded

isContinuation : Bits8 -> Bool
isContinuation b = (b .&. 0xC0) == 0x80

low6 : Bits8 -> Bits32
low6 b = cast (b .&. 0x3F)

||| The code point at the front of well-formed UTF-8 (RFC 3629, Table 3-7 of the Unicode Standard).
decodeOne : Bits8 -> List Bits8 -> Utf8Decoded
decodeOne b0 rest =
  if b0 < 0x80 then Scalar (cast b0) rest
  else if b0 < 0xC2 then IllFormed
  else if b0 < 0xE0 then case rest of
    (b1 :: r) => if isContinuation b1 then Scalar (shiftL (cast (b0 .&. 0x1F)) 6 .|. low6 b1) r else IllFormed
    [] => IllFormed
  else if b0 < 0xF0 then case rest of
    (b1 :: b2 :: r) =>
      let lo : Bits8 = if b0 == 0xE0 then 0xA0 else 0x80
          hi : Bits8 = if b0 == 0xED then 0x9F else 0xBF
       in if andB (andB (b1 >= lo) (b1 <= hi)) (isContinuation b2)
            then Scalar (shiftL (cast (b0 .&. 0x0F)) 12 .|. shiftL (low6 b1) 6 .|. low6 b2) r
            else IllFormed
    _ => IllFormed
  else if b0 < 0xF5 then case rest of
    (b1 :: b2 :: b3 :: r) =>
      let lo : Bits8 = if b0 == 0xF0 then 0x90 else 0x80
          hi : Bits8 = if b0 == 0xF4 then 0x8F else 0xBF
       in if andB (andB (b1 >= lo) (b1 <= hi)) (andB (isContinuation b2) (isContinuation b3))
            then Scalar (shiftL (cast (b0 .&. 0x07)) 18 .|. shiftL (low6 b1) 12 .|. shiftL (low6 b2) 6 .|. low6 b3) r
            else IllFormed
    _ => IllFormed
  else IllFormed


||| Decoded UTF-8: the text, or the byte offset of the first ill-formed sequence.
public export
data Utf8Decode : Type where
  Utf8Text : String -> Utf8Decode
  Utf8Invalid : (offset : Bits32) -> Utf8Decode

export
Eq Utf8Decode where
  Utf8Text a == Utf8Text b = a == b
  Utf8Invalid a == Utf8Invalid b = a == b
  _ == _ = False

||| Decode well-formed UTF-8.
export
utf8Decode : Bytes -> Utf8Decode
utf8Decode (MkBytes _ xs) = go (length xs) 0 xs []
  where
    -- fuel: the bytes left bound the iterations, each consuming at least one
    go : Nat -> Bits32 -> List Bits8 -> List Char -> Utf8Decode
    go _ _ [] acc = Utf8Text (pack (reverse acc))
    go Z off (_ :: _) _ = Utf8Invalid off
    go (S fuel) off (b :: bs) acc = case decodeOne b bs of
      IllFormed => Utf8Invalid off
      Scalar c rest => go fuel (off + utf8Width c) rest (chr (cast c) :: acc)

||| Whether bytes are well-formed UTF-8.
export
utf8Valid : Bytes -> Bool
utf8Valid bs = isText (utf8Decode bs)
  where
    isText : Utf8Decode -> Bool
    isText (Utf8Text _) = True
    isText (Utf8Invalid _) = False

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
  IdentTooLong : (bytes : Bits32) -> IdentFault
  IdentHasNul : IdentFault
  IdentIllFormed : (offset : Bits32) -> IdentFault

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

||| The text of bytes proved well-formed.
decodeWellFormed : (b : Bytes) -> (0 _ : utf8Valid b = True) -> String
decodeWellFormed b ok with (utf8Decode b)
  decodeWellFormed b ok | Utf8Text s = s
  decodeWellFormed b Refl | Utf8Invalid _ impossible

||| An identifier's text (its bytes are well-formed UTF-8 by construction).
export
identText : IdentBytes -> String
identText (MkIdentBytes raw _ _ _ ok) = decodeWellFormed raw ok

export
Eq IdentBytes where
  a == b = identBytes a == identBytes b

export
Ord IdentBytes where
  compare a b = compareBytes (identBytes a) (identBytes b)

------------------------------------------------------------------------------
-- Bit sets
------------------------------------------------------------------------------

||| A set of the naturals below a capacity, as 64-bit words, lowest first.
export
data BitSet : Type where
  MkBitSet : (capacity : Bits32) -> (words : List Bits64) -> BitSet

||| The words a capacity needs (no 32-bit overflow near the top of the range).
wordsFor : Bits32 -> Nat
wordsFor 0 = 0
wordsFor c = S (cast ((c - 1) `shiftR` 6))

||| The mask of the bits of the last word below the capacity (all ones when the capacity fills it).
lastWordMask : Bits32 -> Bits64
lastWordMask c = let r = c .&. 63 in if r == 0 then complement 0 else prim__shl_Bits64 1 (cast r) - 1

||| Combine the left's words with the right's, word by word, for the left's word count only; the last word is masked
||| to the capacity, so no member at or past it survives.
combineWords : Bits32 -> (Bits64 -> Bits64 -> Bits64) -> List Bits64 -> List Bits64 -> List Bits64
combineWords c f a b = go (wordsFor c) a b []
  where
    go : Nat -> List Bits64 -> List Bits64 -> List Bits64 -> List Bits64
    go Z _ _ acc = reverse acc
    go (S Z) (x :: _) (y :: _) acc = reverse ((f x y .&. lastWordMask c) :: acc)
    go (S Z) (x :: _) [] acc = reverse ((f x 0 .&. lastWordMask c) :: acc)
    go (S k) (x :: xs) (y :: ys) acc = go k xs ys (f x y :: acc)
    go (S k) (x :: xs) [] acc = go k xs [] (f x 0 :: acc)
    go (S _) [] _ acc = reverse acc

bitOf : Bits32 -> Bits64
bitOf i = prim__shl_Bits64 1 (cast (i .&. 63))

export
emptyBitSet : (capacity : Bits32) -> BitSet
emptyBitSet c = MkBitSet c (replicate (wordsFor c) 0)

export
bitSetCapacity : BitSet -> Bits32
bitSetCapacity (MkBitSet c _) = c

updateWord : Nat -> (Bits64 -> Bits64) -> List Bits64 -> List Bits64
updateWord _ _ [] = []
updateWord Z f (w :: ws) = f w :: ws
updateWord (S k) f (w :: ws) = w :: updateWord k f ws

wordAt : Nat -> List Bits64 -> Bits64
wordAt _ [] = 0
wordAt Z (w :: _) = w
wordAt (S k) (_ :: ws) = wordAt k ws

||| The set with one more member; a member at or past the capacity is not added.
export
bitSetInsert : Bits32 -> BitSet -> BitSet
bitSetInsert i s@(MkBitSet c ws) =
  if i < c then MkBitSet c (updateWord (cast (shiftR i 6)) (.|. bitOf i) ws) else s

export
bitSetRemove : Bits32 -> BitSet -> BitSet
bitSetRemove i s@(MkBitSet c ws) =
  if i < c then MkBitSet c (updateWord (cast (shiftR i 6)) (.&. complement (bitOf i)) ws) else s

export
bitSetMember : Bits32 -> BitSet -> Bool
bitSetMember i (MkBitSet c ws) = if i < c then (wordAt (cast (shiftR i 6)) ws .&. bitOf i) /= 0 else False

||| Union, intersection and difference keep the left operand's capacity: members of the right at or past it are
||| dropped.
export
bitSetUnion : BitSet -> BitSet -> BitSet
bitSetUnion (MkBitSet c a) (MkBitSet _ b) = MkBitSet c (combineWords c (.|.) a b)

export
bitSetIntersect : BitSet -> BitSet -> BitSet
bitSetIntersect (MkBitSet c a) (MkBitSet _ b) = MkBitSet c (combineWords c (.&.) a b)

export
bitSetDifference : BitSet -> BitSet -> BitSet
bitSetDifference (MkBitSet c a) (MkBitSet _ b) = MkBitSet c (combineWords c (\x, y => x .&. complement y) a b)

export
bitSetIsEmpty : BitSet -> Bool
bitSetIsEmpty (MkBitSet _ ws) = go ws
  where
    go : List Bits64 -> Bool
    go [] = True
    go (w :: rest) = if w == 0 then go rest else False

||| Whether every member of the left is a member of the right.
export
bitSetSubset : BitSet -> BitSet -> Bool
bitSetSubset (MkBitSet _ a) (MkBitSet _ b) = go a b
  where
    go : List Bits64 -> List Bits64 -> Bool
    go [] _ = True
    go (x :: xs) [] = if x == 0 then go xs [] else False
    go (x :: xs) (y :: ys) = if (x .&. complement y) == 0 then go xs ys else False

popCount64 : Bits64 -> Bits32
popCount64 x =
  let x1 = x - (shiftR x 1 .&. 0x5555555555555555)
      x2 = (x1 .&. 0x3333333333333333) + (shiftR x1 2 .&. 0x3333333333333333)
      x3 = (x2 + shiftR x2 4) .&. 0x0F0F0F0F0F0F0F0F
   in cast (shiftR (x3 * 0x0101010101010101) 56)

export
bitSetCount : BitSet -> Bits32
bitSetCount (MkBitSet _ ws) = go ws 0
  where
    go : List Bits64 -> Bits32 -> Bits32
    go [] n = n
    go (w :: rest) n = go rest (n + popCount64 w)

||| The members, ascending.
export
bitSetMembers : BitSet -> List Bits32
bitSetMembers (MkBitSet _ ws) = reverse (words 0 ws [])
  where
    bits : Bits32 -> Nat -> Bits64 -> List Bits32 -> List Bits32
    bits _ Z _ acc = acc
    bits i (S k) w acc =
      if w == 0 then acc
      else bits (i + 1) k (shiftR w 1) (if (w .&. 1) /= 0 then i :: acc else acc)
    words : Bits32 -> List Bits64 -> List Bits32 -> List Bits32
    words _ [] acc = acc
    words base (w :: rest) acc = words (base + 64) rest (bits base 64 w acc)

export
Eq BitSet where
  MkBitSet c1 a == MkBitSet c2 b = if c1 == c2 then sameWords a b else False
    where
      sameWords : List Bits64 -> List Bits64 -> Bool
      sameWords [] [] = True
      sameWords (x :: xs) (y :: ys) = if x == y then sameWords xs ys else False
      sameWords _ _ = False
