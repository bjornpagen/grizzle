module Grizzle.Base.Bytes

import Data.Bits
import Data.List
import Grizzle.Base.Prelude

%default total

||| Pair carrying an unrestricted value and a linearly owned scratch value.
public export
data LinRes : Type -> Type -> Type where
  MkLinRes : (val : a) -> (1 st : s) -> LinRes a s

-- Internal list and bit helpers

listAtOr : a -> Nat -> List a -> a
listAtOr def _ [] = def
listAtOr _ Z (x :: _) = x
listAtOr def (S k) (_ :: xs) = listAtOr def k xs

listLookup : Nat -> List a -> Lookup a
listLookup _ [] = Missing
listLookup Z (x :: _) = Found x
listLookup (S k) (_ :: xs) = listLookup k xs

listSetAt : Nat -> a -> List a -> List a
listSetAt _ _ [] = []
listSetAt Z v (_ :: xs) = v :: xs
listSetAt (S k) v (x :: xs) = x :: listSetAt k v xs

cmpByteList : List Bits8 -> List Bits8 -> Ordering
cmpByteList [] [] = EQ
cmpByteList [] (_ :: _) = LT
cmpByteList (_ :: _) [] = GT
cmpByteList (x :: xs) (y :: ys) =
  case compare x y of
    EQ => cmpByteList xs ys
    o  => o

bitMask64 : Bits32 -> Bits64
bitMask64 n =
  let b0 : Bits64 = if (n .&. 1) /= 0 then 2 else 1
      b1 : Bits64 = if (n .&. 2) /= 0 then shiftL b0 2 else b0
      b2 : Bits64 = if (n .&. 4) /= 0 then shiftL b1 4 else b1
      b3 : Bits64 = if (n .&. 8) /= 0 then shiftL b2 8 else b2
      b4 : Bits64 = if (n .&. 16) /= 0 then shiftL b3 16 else b3
   in if (n .&. 32) /= 0 then shiftL b4 32 else b4

popCount64 : Bits64 -> Bits32
popCount64 x =
  let x1 = x - (shiftR x 1 .&. 0x5555555555555555)
      x2 = (x1 .&. 0x3333333333333333) + (shiftR x1 2 .&. 0x3333333333333333)
      x3 = (x2 + shiftR x2 4) .&. 0x0F0F0F0F0F0F0F0F
      x4 = x3 + shiftR x3 8
      x5 = x4 + shiftR x4 16
      x6 = x5 + shiftR x5 32
   in cast (x6 .&. 0x7F)

-- Frozen immutable byte sequence

||| Immutable byte sequence with O(1) tracked byte length.
export
data Bytes : Type where
  MkBytes : (len : Bits32) -> (octets : List Bits8) -> Bytes

export
emptyBytes : Bytes
emptyBytes = MkBytes 0 []

export
byteLen : Bytes -> Bits32
byteLen (MkBytes len _) = len

export
bytesFromList : List Bits8 -> Bytes
bytesFromList xs = MkBytes (cast (length xs)) xs

export
bytesToList : Bytes -> List Bits8
bytesToList (MkBytes _ xs) = xs

export
repeatByte : (len : Bits32) -> (fill : Bits8) -> Bytes
repeatByte len fill = MkBytes len (replicate (cast len) fill)

export
lookupByte : Bytes -> Bits32 -> Lookup Bits8
lookupByte (MkBytes len xs) idx =
  if idx < len then listLookup (cast idx) xs else Missing

export
byteAt : (bs : Bytes) -> (idx : Below32 (byteLen bs)) -> Bits8
byteAt (MkBytes _ xs) (MkBelow32 i _) = listAtOr 0 (cast i) xs

export
sliceBytes : Bytes -> (start : Bits32) -> (len : Bits32) -> Bytes
sliceBytes (MkBytes totalLen xs) start len =
  if start >= totalLen
    then emptyBytes
    else
      let avail = totalLen - start
          actual = if len <= avail then len else avail
       in MkBytes actual (take (cast actual) (drop (cast start) xs))

export
concatBytes : Bytes -> Bytes -> Bytes
concatBytes (MkBytes l1 xs) (MkBytes l2 ys) = MkBytes (l1 + l2) (xs ++ ys)

export
concatBytesList : List Bytes -> Bytes
concatBytesList [] = emptyBytes
concatBytesList (b :: bs) = concatBytes b (concatBytesList bs)

export
hasByte : Bits8 -> Bytes -> Bool
hasByte target (MkBytes _ xs) = go xs
  where
    go : List Bits8 -> Bool
    go [] = False
    go (b :: rest) = if b == target then True else go rest

export
bytesCompare : Bytes -> Bytes -> Ordering
bytesCompare (MkBytes _ xs) (MkBytes _ ys) = cmpByteList xs ys

export
Eq Bytes where
  a == b = bytesCompare a b == EQ

export
Ord Bytes where
  compare = bytesCompare

export
readBe16 : Bytes -> Bits32 -> Lookup Bits16
readBe16 (MkBytes len xs) off =
  if off > len || len - off < 2
    then Missing
    else case drop (cast off) xs of
      (b0 :: b1 :: _) => Found (shiftL (cast b0) 8 .|. cast b1)
      _ => Missing

export
readLe16 : Bytes -> Bits32 -> Lookup Bits16
readLe16 (MkBytes len xs) off =
  if off > len || len - off < 2
    then Missing
    else case drop (cast off) xs of
      (b0 :: b1 :: _) => Found (shiftL (cast b1) 8 .|. cast b0)
      _ => Missing

export
readBe32 : Bytes -> Bits32 -> Lookup Bits32
readBe32 (MkBytes len xs) off =
  if off > len || len - off < 4
    then Missing
    else case drop (cast off) xs of
      (b0 :: b1 :: b2 :: b3 :: _) =>
        Found (shiftL (cast b0) 24 .|. shiftL (cast b1) 16 .|. shiftL (cast b2) 8 .|. cast b3)
      _ => Missing

export
readLe32 : Bytes -> Bits32 -> Lookup Bits32
readLe32 (MkBytes len xs) off =
  if off > len || len - off < 4
    then Missing
    else case drop (cast off) xs of
      (b0 :: b1 :: b2 :: b3 :: _) =>
        Found (shiftL (cast b3) 24 .|. shiftL (cast b2) 16 .|. shiftL (cast b1) 8 .|. cast b0)
      _ => Missing

public export
data Utf8DecodeResult : Type where
  Utf8Ok        : String -> Utf8DecodeResult
  Utf8InvalidAt : (byteOffset : Bits32) -> Utf8DecodeResult

export
bytesFromUtf8 : String -> Bytes
-- HOLE bytesFromUtf8_encode: encode every Unicode scalar value in the Idris String into RFC 3629 UTF-8 bytes in O(n)
bytesFromUtf8 s = ?bytesFromUtf8_encode

export
bytesToUtf8 : Bytes -> Utf8DecodeResult
-- HOLE bytesToUtf8_decode: validate RFC 3629 UTF-8 (rejecting overlong forms, surrogates U+D800..U+DFFF, >U+10FFFF, truncated sequences) and decode to String or return first invalid byte offset
bytesToUtf8 bs = ?bytesToUtf8_decode

export
bytesUtf8Valid : Bytes -> Bool
bytesUtf8Valid bs =
  case bytesToUtf8 bs of
    Utf8Ok _ => True
    Utf8InvalidAt _ => False

export
0 byteLenEmpty : byteLen emptyBytes = 0
byteLenEmpty = Refl

export
0 byteLenRepeat : (n : Bits32) -> (b : Bits8) -> byteLen (repeatByte n b) = n
byteLenRepeat _ _ = Refl

-- Linear mutable byte array and append-only byte buffer

export
data LinBytes : (len : Bits32) -> Type where
  MkLinBytes : (len : Bits32) -> (octets : List Bits8) -> LinBytes len

export
withLinBytes : (len : Bits32) -> (fill : Bits8) -> ((1 _ : LinBytes len) -> a) -> a
withLinBytes len fill k = k (MkLinBytes len (replicate (cast len) fill))

export
thawBytes : (bs : Bytes) -> ((1 _ : LinBytes (byteLen bs)) -> a) -> a
thawBytes (MkBytes len xs) k = k (MkLinBytes len xs)

export
freezeBytes : {0 len : Bits32} -> (1 _ : LinBytes len) -> Bytes
freezeBytes (MkLinBytes len xs) = MkBytes len xs

export
dropLinBytes : {0 len : Bits32} -> (1 _ : LinBytes len) -> ()
dropLinBytes (MkLinBytes _ _) = ()

export
linBytesLen : {0 len : Bits32} -> (1 _ : LinBytes len) -> LinRes Bits32 (LinBytes len)
linBytesLen (MkLinBytes len xs) = MkLinRes len (MkLinBytes len xs)

export
linByteGet : {0 len : Bits32} -> (1 _ : LinBytes len) -> (idx : Below32 len) -> LinRes Bits8 (LinBytes len)
linByteGet (MkLinBytes len xs) (MkBelow32 i _) = MkLinRes (listAtOr 0 (cast i) xs) (MkLinBytes len xs)

export
linByteSet : {0 len : Bits32} -> (1 _ : LinBytes len) -> (idx : Below32 len) -> Bits8 -> LinBytes len
linByteSet (MkLinBytes len xs) (MkBelow32 i _) v = MkLinBytes len (listSetAt (cast i) v xs)

export
linByteLookup : {0 len : Bits32} -> (1 _ : LinBytes len) -> Bits32 -> LinRes (Lookup Bits8) (LinBytes len)
linByteLookup (MkLinBytes len xs) idx =
  let res = if idx < len then listLookup (cast idx) xs else Missing
   in MkLinRes res (MkLinBytes len xs)

export
data LinByteBuf : Type where
  MkLinByteBuf : (len : Bits32) -> (revOctets : List Bits8) -> LinByteBuf

export
withLinByteBuf : ((1 _ : LinByteBuf) -> a) -> a
withLinByteBuf k = k (MkLinByteBuf 0 [])

export
linBufPush : (1 _ : LinByteBuf) -> Bits8 -> LinByteBuf
linBufPush (MkLinByteBuf len rev) b = MkLinByteBuf (len + 1) (b :: rev)

export
linBufPushBytes : (1 _ : LinByteBuf) -> Bytes -> LinByteBuf
linBufPushBytes (MkLinByteBuf len rev) (MkBytes blen xs) =
  MkLinByteBuf (len + blen) (reverseOnto rev xs)

export
linBufFreeze : (1 _ : LinByteBuf) -> Bytes
linBufFreeze (MkLinByteBuf len rev) = MkBytes len (reverse rev)

export
dropLinByteBuf : (1 _ : LinByteBuf) -> ()
dropLinByteBuf (MkLinByteBuf _ _) = ()

-- Validated SQL identifier byte strings

data BoolView : Bool -> Type where
  IsTrue  : (0 prf : b = True)  -> BoolView b
  IsFalse : (0 prf : b = False) -> BoolView b

viewBool : (b : Bool) -> BoolView b
viewBool True  = IsTrue Refl
viewBool False = IsFalse Refl

public export
identMaxBytes : Bits32
identMaxBytes = 63

public export
data IdentBytesError : Type where
  IdentEmpty       : IdentBytesError
  IdentTooLong     : (actualLen : Bits32) -> IdentBytesError
  IdentHasNul      : IdentBytesError
  IdentInvalidUtf8 : (byteOffset : Bits32) -> IdentBytesError

public export
data IdentBytesResult : Type where
  IdentOk  : IdentBytes -> IdentBytesResult
  IdentErr : IdentBytesError -> IdentBytesResult

||| Non-empty, NUL-free, valid UTF-8 byte sequence bounded by PostgreSQL NAMEDATALEN - 1.
export
data IdentBytes : Type where
  MkIdentBytes : (raw : Bytes)
              -> (0 nonEmpty : Lt32 0 (byteLen raw))
              -> (0 withinMax : Le32 (byteLen raw) identMaxBytes)
              -> (0 noNul : hasByte 0 raw = False)
              -> (0 validUtf8 : bytesUtf8Valid raw = True)
              -> IdentBytes

export
identBytes : IdentBytes -> Bytes
identBytes (MkIdentBytes raw _ _ _ _) = raw

export
identByteLen : IdentBytes -> Bits32
identByteLen ib = byteLen (identBytes ib)

export
0 identNonEmpty : (ib : IdentBytes) -> Lt32 0 (byteLen (identBytes ib))
identNonEmpty (MkIdentBytes _ p _ _ _) = p

export
0 identWithinMax : (ib : IdentBytes) -> Le32 (byteLen (identBytes ib)) identMaxBytes
identWithinMax (MkIdentBytes _ _ p _ _) = p

export
0 identNoNul : (ib : IdentBytes) -> hasByte 0 (identBytes ib) = False
identNoNul (MkIdentBytes _ _ _ p _) = p

export
0 identUtf8Valid : (ib : IdentBytes) -> bytesUtf8Valid (identBytes ib) = True
identUtf8Valid (MkIdentBytes _ _ _ _ p) = p

export
identFromBytes : Bytes -> IdentBytesResult
identFromBytes bs =
  case viewBool (0 < byteLen bs) of
    IsFalse _ => IdentErr IdentEmpty
    IsTrue pNonEmpty =>
      case viewBool (byteLen bs <= identMaxBytes) of
        IsFalse _ => IdentErr (IdentTooLong (byteLen bs))
        IsTrue pFits =>
          case viewBool (hasByte 0 bs) of
            IsTrue _ => IdentErr IdentHasNul
            IsFalse pNoNul =>
              case viewBool (bytesUtf8Valid bs) of
                IsFalse _ =>
                  case bytesToUtf8 bs of
                    Utf8Ok _ => IdentErr (IdentInvalidUtf8 0)
                    Utf8InvalidAt off => IdentErr (IdentInvalidUtf8 off)
                IsTrue pUtf8 =>
                  IdentOk (MkIdentBytes bs pNonEmpty pFits pNoNul pUtf8)

export
identFromString : String -> IdentBytesResult
identFromString s = identFromBytes (bytesFromUtf8 s)

export
identToString : IdentBytes -> String
-- HOLE identToString_decode: decode validated UTF-8 identifier bytes to String using identUtf8Valid to discharge the invalid branch
identToString ib = ?identToString_decode

export
identCompare : IdentBytes -> IdentBytes -> Ordering
identCompare a b = bytesCompare (identBytes a) (identBytes b)

export
Eq IdentBytes where
  a == b = identCompare a b == EQ

export
Ord IdentBytes where
  compare = identCompare

-- Dense bitsets and linear mutable bitsets (64-bit word packed)

wordCountForBits : Bits32 -> Nat
wordCountForBits cap =
  if cap == 0 then 0 else cast (shiftR (cap - 1) 6) + 1

zipWordsWith : (Bits64 -> Bits64 -> Bits64) -> List Bits64 -> List Bits64 -> List Bits64
zipWordsWith _ [] [] = []
zipWordsWith f (x :: xs) [] = f x 0 :: zipWordsWith f xs []
zipWordsWith f [] (y :: ys) = f 0 y :: zipWordsWith f [] ys
zipWordsWith f (x :: xs) (y :: ys) = f x y :: zipWordsWith f xs ys

cmpWordList : List Bits64 -> List Bits64 -> Ordering
cmpWordList [] [] = EQ
cmpWordList [] (_ :: _) = LT
cmpWordList (_ :: _) [] = GT
cmpWordList (x :: xs) (y :: ys) =
  case compare x y of
    EQ => cmpWordList xs ys
    o  => o

||| Frozen dense bitset backed by 64-bit words.
export
data BitSet : Type where
  MkBitSet : (cap : Bits32) -> (words : List Bits64) -> BitSet

export
emptyBitSet : (cap : Bits32) -> BitSet
emptyBitSet cap = MkBitSet cap (replicate (wordCountForBits cap) 0)

export
bitSetCap : BitSet -> Bits32
bitSetCap (MkBitSet cap _) = cap

export
bitSetTest : BitSet -> Bits32 -> Bool
bitSetTest (MkBitSet cap ws) idx =
  if idx >= cap
    then False
    else
      let w = listAtOr 0 (cast (shiftR idx 6)) ws
       in (w .&. bitMask64 (idx .&. 63)) /= 0

export
bitSetCount : BitSet -> Bits32
bitSetCount (MkBitSet _ ws) = go 0 ws
  where
    go : Bits32 -> List Bits64 -> Bits32
    go acc [] = acc
    go acc (w :: rest) = go (acc + popCount64 w) rest

export
bitSetIsEmpty : BitSet -> Bool
bitSetIsEmpty (MkBitSet _ ws) = go ws
  where
    go : List Bits64 -> Bool
    go [] = True
    go (w :: rest) = if w == 0 then go rest else False

export
bitSetUnion : BitSet -> BitSet -> BitSet
bitSetUnion (MkBitSet c1 w1) (MkBitSet c2 w2) =
  MkBitSet (if c1 >= c2 then c1 else c2) (zipWordsWith (.|.) w1 w2)

export
bitSetInter : BitSet -> BitSet -> BitSet
bitSetInter (MkBitSet c1 w1) (MkBitSet c2 w2) =
  MkBitSet (if c1 <= c2 then c1 else c2) (zipWordsWith (.&.) w1 w2)

export
bitSetDiff : BitSet -> BitSet -> BitSet
bitSetDiff (MkBitSet c1 w1) (MkBitSet _ w2) =
  MkBitSet c1 (zipWordsWith (\a, b => a .&. complement b) w1 w2)

export
bitSetSubset : BitSet -> BitSet -> Bool
bitSetSubset (MkBitSet _ w1) (MkBitSet _ w2) = go w1 w2
  where
    go : List Bits64 -> List Bits64 -> Bool
    go [] _ = True
    go (x :: xs) [] = if x == 0 then go xs [] else False
    go (x :: xs) (y :: ys) = if (x .&. complement y) == 0 then go xs ys else False

export
bitSetToList : BitSet -> List Bits32
-- HOLE bitSetToList_scan: emit all set bit indices in ascending order in O(words + popcount)
bitSetToList bs = ?bitSetToList_scan

export
Eq BitSet where
  (MkBitSet c1 w1) == (MkBitSet c2 w2) = c1 == c2 && cmpWordList w1 w2 == EQ

export
Ord BitSet where
  compare (MkBitSet c1 w1) (MkBitSet c2 w2) =
    case compare c1 c2 of
      EQ => cmpWordList w1 w2
      o  => o

export
data LinBitSet : (cap : Bits32) -> Type where
  MkLinBitSet : (cap : Bits32) -> (words : List Bits64) -> LinBitSet cap

export
withLinBitSet : (cap : Bits32) -> ((1 _ : LinBitSet cap) -> a) -> a
withLinBitSet cap k = k (MkLinBitSet cap (replicate (wordCountForBits cap) 0))

export
thawBitSet : (bs : BitSet) -> ((1 _ : LinBitSet (bitSetCap bs)) -> a) -> a
thawBitSet (MkBitSet cap ws) k = k (MkLinBitSet cap ws)

export
freezeBitSet : {0 cap : Bits32} -> (1 _ : LinBitSet cap) -> BitSet
freezeBitSet (MkLinBitSet cap ws) = MkBitSet cap ws

export
dropLinBitSet : {0 cap : Bits32} -> (1 _ : LinBitSet cap) -> ()
dropLinBitSet (MkLinBitSet _ _) = ()

export
linBitGet : {0 cap : Bits32} -> (1 _ : LinBitSet cap) -> Bits32 -> LinRes Bool (LinBitSet cap)
linBitGet (MkLinBitSet cap ws) idx =
  let res =
        if idx >= cap
          then False
          else (listAtOr 0 (cast (shiftR idx 6)) ws .&. bitMask64 (idx .&. 63)) /= 0
   in MkLinRes res (MkLinBitSet cap ws)

export
linBitSet : {0 cap : Bits32} -> (1 _ : LinBitSet cap) -> Bits32 -> LinBitSet cap
linBitSet (MkLinBitSet cap ws) idx =
  if idx >= cap
    then MkLinBitSet cap ws
    else
      let wi = cast (shiftR idx 6)
          oldW = listAtOr 0 wi ws
          newW = oldW .|. bitMask64 (idx .&. 63)
       in MkLinBitSet cap (listSetAt wi newW ws)

export
linBitClear : {0 cap : Bits32} -> (1 _ : LinBitSet cap) -> Bits32 -> LinBitSet cap
linBitClear (MkLinBitSet cap ws) idx =
  if idx >= cap
    then MkLinBitSet cap ws
    else
      let wi = cast (shiftR idx 6)
          oldW = listAtOr 0 wi ws
          newW = oldW .&. complement (bitMask64 (idx .&. 63))
       in MkLinBitSet cap (listSetAt wi newW ws)

export
linBitUnionInPlace : {0 cap : Bits32} -> (1 _ : LinBitSet cap) -> BitSet -> LinBitSet cap
linBitUnionInPlace (MkLinBitSet cap ws) (MkBitSet _ other) =
  MkLinBitSet cap (take (wordCountForBits cap) (zipWordsWith (.|.) ws other))
