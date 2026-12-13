||| Unicode Normalization Form C (UAX #15), decided exactly as PostgreSQL 19.0's `is_normalized(t, NFC)` decides
||| it: grizzle refuses text that is not NFC and never normalizes it.
|||
||| `isNfc` runs the quick check (canonical order, NFC_Quick_Check) and, only when that answers Maybe, composes the
||| text and compares. Every function `isNfc` reaches is `public export` and pure over the literal blobs of
||| `Grizzle.Encoding.UnicodeTables`, so `isNfc` of a literal also reduces while Idris type-checks. Code points are
||| `Int`s read from `Char`s, so each is a Unicode scalar value.
module Grizzle.Encoding.Nfc

import Grizzle.Base.Prelude
import Grizzle.Encoding.UnicodeTables

%default total

------------------------------------------------------------------------------
-- Reading the blobs (generated, so every character of an entry is an uppercase hexadecimal digit)
------------------------------------------------------------------------------

public export
hexDigitValue : Char -> Int
hexDigitValue c = let n = ord c in if n <= 57 then n - 48 else n - 55

||| The number spelt by six hexadecimal digits of a blob from an offset (a code point field).
public export
hex6At : String -> Int -> Int
hex6At blob off = go (unpack (prim__strSubstr off 6 blob)) 0
  where
    go : List Char -> Int -> Int
    go [] acc = acc
    go (c :: cs) acc = go cs (acc * 16 + hexDigitValue c)

||| The number spelt by two hexadecimal digits of a blob from an offset (a combining class field).
public export
hex2At : String -> Int -> Int
hex2At blob off = case unpack (prim__strSubstr off 2 blob) of
  [a, b] => hexDigitValue a * 16 + hexDigitValue b
  _ => 0

||| Binary search over a blob of fixed-width entries whose first six digits are a code point, ascending: the index of
||| the entry for a code point. The fuel covers 2^64 entries; the search ends when the range is empty.
public export
searchCodePoint : String -> (width : Int) -> (count : Int) -> Int -> Lookup Int
searchCodePoint blob width count key = go 64 0 count
  where
    go : Nat -> Int -> Int -> Lookup Int
    go Z _ _ = Missing
    go (S f) lo hi =
      if lo >= hi then Missing
      else
        let mid = lo + (hi - lo) `div` 2
            k = hex6At blob (mid * width)
         in if k == key then Found mid
            else if k < key then go f (mid + 1) hi
            else go f lo mid

public export
cccCount : Int
cccCount = prim__strLength cccBlob `div` 8

public export
singletonCount : Int
singletonCount = prim__strLength singletonBlob `div` 12

public export
pairCount : Int
pairCount = prim__strLength pairBlob `div` 18

public export
compositionCount : Int
compositionCount = prim__strLength compositionBlob `div` 18

public export
quickCheckCount : Int
quickCheckCount = prim__strLength quickCheckBlob `div` 13

------------------------------------------------------------------------------
-- Properties of a code point
------------------------------------------------------------------------------

public export
hangulSBase : Int
hangulSBase = 0xAC00

public export
hangulLBase : Int
hangulLBase = 0x1100

public export
hangulVBase : Int
hangulVBase = 0x1161

public export
hangulTBase : Int
hangulTBase = 0x11A7

public export
hangulTCount : Int
hangulTCount = 28

public export
hangulNCount : Int
hangulNCount = 588

public export
hangulSCount : Int
hangulSCount = 11172

public export
inRange : Int -> Int -> Int -> Bool
inRange lo hi n = if n >= lo then n <= hi else False

||| A code point's canonical combining class (0 below U+0300: no mark is there).
public export
combiningClass : Int -> Int
combiningClass cp =
  if cp < 0x300 then 0
  else case searchCodePoint cccBlob 8 cccCount cp of
    Found i => hex2At cccBlob (i * 8 + 6)
    Missing => 0

||| A code point's NFC_Quick_Check value.
public export
data QuickCheck = QcYes | QcNo | QcMaybe

||| NFC_Quick_Check, by binary search over the ranges that are not Yes. A search the fuel cannot finish answers
||| Maybe, so the full check decides.
public export
quickCheck : Int -> QuickCheck
quickCheck cp = if cp < 0x300 then QcYes else go 64 0 quickCheckCount
  where
    go : Nat -> Int -> Int -> QuickCheck
    go Z _ _ = QcMaybe
    go (S f) lo hi =
      if lo >= hi then QcYes
      else
        let mid = lo + (hi - lo) `div` 2
            first = hex6At quickCheckBlob (mid * 13)
         in if cp < first then go f lo mid
            else if cp > hex6At quickCheckBlob (mid * 13 + 6) then go f (mid + 1) hi
            else case unpack (prim__strSubstr (mid * 13 + 12) 1 quickCheckBlob) of
              ['N'] => QcNo
              _ => QcMaybe

||| A code point's canonical mapping, applied once: none, one code point, or two.
public export
data Decomposition = Atomic | ToOne Int | ToTwo Int Int

public export
decomposeOnce : Int -> Decomposition
decomposeOnce cp =
  if cp < 0xC0 then Atomic
  else if inRange hangulSBase (hangulSBase + hangulSCount - 1) cp then
    let s = cp - hangulSBase
        t = s `mod` hangulTCount
     in if t == 0
          then ToTwo (hangulLBase + s `div` hangulNCount) (hangulVBase + (s `mod` hangulNCount) `div` hangulTCount)
          else ToTwo (cp - t) (hangulTBase + t)
  else case searchCodePoint pairBlob 18 pairCount cp of
    Found i => ToTwo (hex6At pairBlob (i * 18 + 6)) (hex6At pairBlob (i * 18 + 12))
    Missing => case searchCodePoint singletonBlob 12 singletonCount cp of
      Found i => ToOne (hex6At singletonBlob (i * 12 + 6))
      Missing => Atomic

||| The full canonical decomposition of a code point, pushed onto reversed output. Unicode's canonical mappings nest
||| at most four deep (the table generator asserts it), so four rounds decompose every code point fully.
public export
decomposeOnto : Int -> List Int -> List Int
decomposeOnto cp acc = go 4 cp acc
  where
    go : Nat -> Int -> List Int -> List Int
    go Z c a = c :: a
    go (S f) c a = case decomposeOnce c of
      Atomic => c :: a
      ToOne x => go f x a
      ToTwo x y => go f y (go f x a)

||| The primary composite of two code points, if they compose. Every second element of a primary composite is at or
||| past U+0300 (the table generator asserts it), so a pair whose second is below it does not compose.
public export
compose : Int -> Int -> Lookup Int
compose a b =
  if b < 0x300 then Missing
  else if inRange hangulLBase (hangulLBase + 18) a then
    (if inRange hangulVBase (hangulVBase + 20) b
       then Found (hangulSBase + ((a - hangulLBase) * 21 + (b - hangulVBase)) * hangulTCount)
       else Missing)
  else if inRange hangulSBase (hangulSBase + hangulSCount - 1) a then
    (if (a - hangulSBase) `mod` hangulTCount == 0
       then (if inRange (hangulTBase + 1) (hangulTBase + hangulTCount - 1) b then Found (a + (b - hangulTBase)) else Missing)
       else Missing)
  else go 64 0 compositionCount
  where
    go : Nat -> Int -> Int -> Lookup Int
    go Z _ _ = Missing
    go (S f) lo hi =
      if lo >= hi then Missing
      else
        let mid = lo + (hi - lo) `div` 2
            first = hex6At compositionBlob (mid * 18)
         in if first < a then go f (mid + 1) hi
            else if first > a then go f lo mid
            else
              let second = hex6At compositionBlob (mid * 18 + 6)
               in if second == b then Found (hex6At compositionBlob (mid * 18 + 12))
                  else if second < b then go f (mid + 1) hi
                  else go f lo mid

------------------------------------------------------------------------------
-- Normalization Form C
------------------------------------------------------------------------------

||| A code point with its canonical combining class, looked up once.
public export
record Classed where
  constructor MkClassed
  codePoint : Int
  cc : Int

||| The full canonical decomposition of a sequence of code points, each with its class, in canonical order: each run
||| of marks is sorted stably by class as it is built (an insertion into the run; runs are a few marks long).
public export
decomposeOrdered : List Int -> List Classed
decomposeOrdered cps = reverse (go cps [])
  where
    insert : Classed -> List Classed -> List Classed
    insert c [] = [c]
    insert c (x :: xs) = if cc x > cc c then x :: insert c xs else c :: x :: xs
    push : List Int -> List Classed -> List Classed
    push [] acc = acc
    push (d :: ds) acc =
      let k = combiningClass d
       in push ds (if k == 0 then MkClassed d 0 :: acc else insert (MkClassed d k) acc)
    go : List Int -> List Classed -> List Classed
    go [] acc = acc
    go (c :: cs) acc = go cs (push (reverse (decomposeOnto c [])) acc)

||| The marks after the current starter that did not compose with it: none, or some (reversed) with the class of the
||| last one, which blocks every later mark of a class no higher.
public export
data Pending = NoMarks | Marks Int (List Int)

||| Canonical composition of canonically ordered, fully decomposed code points. Before the first starter, marks pass
||| through; after it, each code point composes with the starter unless a mark between blocks it.
public export
composeAll : List Classed -> List Int
composeAll cps = beforeStarter cps []
  where
    flush : Int -> Pending -> List Int -> List Int
    flush s NoMarks done = s :: done
    flush s (Marks _ ms) done = ms ++ (s :: done)
    marksOf : Pending -> List Int
    marksOf NoMarks = []
    marksOf (Marks _ ms) = ms
    unblocked : Pending -> Int -> Bool
    unblocked NoMarks _ = True
    unblocked (Marks lastK _) k = lastK < k
    afterStarter : List Classed -> Int -> Pending -> List Int -> List Int
    afterStarter [] s pending done = reverse (flush s pending done)
    afterStarter (MkClassed c k :: rest) s pending done =
      case (if unblocked pending k then compose s c else Missing) of
        Found p => afterStarter rest p pending done
        Missing =>
          if k == 0 then afterStarter rest c NoMarks (flush s pending done)
          else afterStarter rest s (Marks k (c :: marksOf pending)) done
    beforeStarter : List Classed -> List Int -> List Int
    beforeStarter [] done = reverse done
    beforeStarter (MkClassed c k :: rest) done =
      if k == 0 then afterStarter rest c NoMarks done else beforeStarter rest (c :: done)

public export
codePointsOf : String -> List Int
codePointsOf s = go (unpack s) []
  where
    go : List Char -> List Int -> List Int
    go [] acc = reverse acc
    go (c :: cs) acc = go cs (ord c :: acc)

||| Equality of code point sequences, strict and short-circuiting.
public export
sameCodePoints : List Int -> List Int -> Bool
sameCodePoints [] [] = True
sameCodePoints (x :: xs) (y :: ys) = if x == y then sameCodePoints xs ys else False
sameCodePoints _ _ = False

||| The quick check of code points: No when a mark is out of canonical order or a code point is NFC_QC=No, Maybe
||| when some code point is NFC_QC=Maybe, else Yes.
public export
quickCheckCodePoints : List Int -> QuickCheck
quickCheckCodePoints cps = go cps 0 QcYes
  where
    go : List Int -> Int -> QuickCheck -> QuickCheck
    go [] _ result = result
    go (c :: cs) lastCc result =
      let k = combiningClass c
       in if (if k /= 0 then lastCc > k else False) then QcNo
          else case quickCheck c of
            QcNo => QcNo
            QcMaybe => go cs k QcMaybe
            QcYes => go cs k result

||| The quick check of a text.
public export
nfcQuickCheck : String -> QuickCheck
nfcQuickCheck s = quickCheckCodePoints (codePointsOf s)

||| Whether a text is in Normalization Form C.
public export
isNfc : String -> Bool
isNfc s =
  let cps = codePointsOf s
   in case quickCheckCodePoints cps of
        QcYes => True
        QcNo => False
        QcMaybe => sameCodePoints (composeAll (decomposeOrdered cps)) cps

||| A text's Normalization Form C: for the tests and the quick check's Maybe; grizzle never normalizes an author's
||| or a caller's text.
export
nfc : String -> String
nfc s = pack (map chr (composeAll (decomposeOrdered (codePointsOf s))))
