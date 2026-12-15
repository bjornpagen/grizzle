||| Whether a text type's every value is in NFC by construction, so its column needs no `is_normalized` CHECK.
|||
||| A text type's values are the texts every one of its patterns matches (Grizzle.Regex.Ir). The quick check of UAX #15
||| answers YES, and so the text is NFC, when every code point has NFC_Quick_Check Yes and no two adjacent non-starters
||| stand in decreasing canonical combining class. So a language is NFC-closed when (a) every code point its members can
||| hold is Quick_Check Yes and (b) the non-zero combining classes among them are at most one value, so no decreasing
||| pair can stand anywhere. The code points a language's members can hold: the sets its IR spells when every path
||| passes both `^` and `$` (the match is the whole text), else every admitted code point (a search pads the match with
||| any text). Both are supersets, so IsNfcClosed is sound; the decision is conservative where it answers
||| NeedsNfcCheck. The tables are C-CORE's Grizzle.Encoding.Nfc, generated from PostgreSQL 19's unicode_norm_table.h.
|||
||| A generated value's NFC (the transfer of each ScalarFn over its operands' text shapes) joins this module with
||| Scalar.Registry; it is the next slice.
module Grizzle.Nfc

import Data.List
import Grizzle.Base.Prelude
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.PgAxiom
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.PgAxiom
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.PgAxiom
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.PgAxiom
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Encoding.UnicodeTables
import Grizzle.Encoding.Nfc
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata

%default total

-- The entries of a blob, in order: each as `read` gives it from its offset. The fuel is the record count itself.
entriesOf : Int -> Int -> (Int -> a) -> List a
entriesOf width count read = go (cast count) 0
  where
    go : Nat -> Int -> List a
    go Z _ = []
    go (S k) i = read (i * width) :: go k (i + 1)

||| The code points whose NFC_Quick_Check is No or Maybe.
nonYes : CharSet
nonYes = foldl csUnion csEmpty
  (entriesOf 13 quickCheckCount (\off => csRange (cast (hex6At quickCheckBlob off)) (cast (hex6At quickCheckBlob (off + 6)))))

||| The code points of non-zero combining class, each with its class.
nonStarters : List (CodePoint, Int)
nonStarters = entriesOf 8 cccCount (\off => (cast (hex6At cccBlob off), hex2At cccBlob (off + 6)))

mutual
  setsIn : Regex -> List CharSet
  setsIn Never = []
  setsIn Eps = []
  setsIn (Chars s) = [s]
  setsIn Bol = []
  setsIn Eol = []
  setsIn (Seq xs) = setsInAll xs
  setsIn (Alt xs) = setsInAll xs
  setsIn (Repeat b _ _) = setsIn b

  setsInAll : List Regex -> List CharSet
  setsInAll [] = []
  setsInAll (x :: xs) = setsIn x ++ setsInAll xs

anchoredBoth : Regex -> Bool
anchoredBoth r = all (\c => andB c.profile.passesBol c.profile.passesEol) (summarize r)

||| A superset of the code points the language's members can hold.
export
alphabetOf : Regex -> CharSet
alphabetOf r =
  if anchoredBoth r then foldl csUnion csEmpty (setsIn r) else textUniverse

-- The distinct non-zero combining classes of the set's code points.
classesIn : CharSet -> List Int
classesIn s = nub (map snd (filter (\(c, _) => csMember c s) nonStarters))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Proof that every text all of the patterns match is in NFC. Decided only by decideNfc.
export
data NfcClosed : List Regex -> Type where
  MkNfcClosed : NfcClosed rs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Proof that every text all of the patterns match is in NFC, as PostgreSQL decides it (is_normalized implements
||| UAX #15 at its Unicode version, AxIsNormalizedUAX15). Decided only by decideNfc.
export
data NfcClosed : List Regex -> Type where
  MkNfcClosed : (0 _ : Holds AxIsNormalizedUAX15) -> NfcClosed rs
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

public export
data NfcDecision : List Regex -> Type where
  ||| The column keeps its NFC CHECK.
  NeedsNfcCheck : NfcDecision rs
  IsNfcClosed : (0 _ : NfcClosed rs) -> NfcDecision rs

||| Whether a text type of these patterns (all of them, intersected) holds only NFC texts. No pattern: any text.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
decideNfc : (rs : List Regex) -> NfcDecision rs
decideNfc [] = NeedsNfcCheck
decideNfc rs@(r :: more) =
  let alphabet = foldl (\acc, x => csIntersect acc (alphabetOf x)) (alphabetOf r) more in
  if andB (csIsEmpty (csIntersect alphabet nonYes)) (length (classesIn alphabet) <= 1)
     then IsNfcClosed MkNfcClosed
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
decideNfc : (0 ax : Holds AxIsNormalizedUAX15) -> (rs : List Regex) -> NfcDecision rs
decideNfc _ [] = NeedsNfcCheck
decideNfc ax rs@(r :: more) =
  let alphabet = foldl (\acc, x => csIntersect acc (alphabetOf x)) (alphabetOf r) more in
  if andB (csIsEmpty (csIntersect alphabet nonYes)) (length (classesIn alphabet) <= 1)
     then IsNfcClosed (MkNfcClosed ax)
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
     else NeedsNfcCheck
