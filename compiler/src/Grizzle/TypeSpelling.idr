||| A scalar type's boundary spelling: the one form a type takes where it leaves the compiler as text (a refusal's or
||| an internal error's message, the installation snapshot, a lock key's term, a program digest's input, the contract),
||| and the one codec that writes and reads it.
|||
||| `TypeSpelling` names a user type by its qualified name, so it stays the boundary form when the checked schema's
||| types become indices into it (SCHEMA-ENV slice 4: `spellTy e`). Its text is written by `spellingText` and read back
||| by `readSpellingText`, and the codec is proved:
|||
||| - round trip (`spellingRoundTrip`): `readSpellingText (spellingText t) = Found t`, for every spelling;
||| - canonicality (`spellingCanonical`): a text reads as `t` only if it is `spellingText t`, so no two texts read as
|||   one type (no leading zero, no `+`, no stray punctuation).
|||
||| The structural proof runs on character lists in continuation form (`spellOnto t rest`), so no associativity is
||| rewritten; the leaves that Idris cannot reduce (a Bits32's or an Int32's decimal text, a length-prefixed text, and
||| `unpack . pack`) are the four laws of `SpellingLaws`, each a fact about a primitive, checked on samples by
||| compiler/test/core (CoreTest checkTypeSpellings). Canonicality needs no law: the reader admits a text only where
||| the type it read spells back to it, decided by `decEq`.
module Grizzle.TypeSpelling

import Data.List
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types.Base

%default total

------------------------------------------------------------------------------
-- The spelling
------------------------------------------------------------------------------

||| A range type as the boundary spells it: its extent (`range(..)` any, `boundedrange(..)` bounded) and its endpoint, a
||| base PostgreSQL ranges natively, or a refinement by its qualified name with the base it ranges over.
public export
data RangeSpelling = RangeSpellBuiltin RangeExtent RangeBase | RangeSpellRefined RangeExtent QualName RangeBase

||| A scalar type as the boundary spells it: every built-in type, and a user type by its qualified name.
public export
data TypeSpelling : Type where
  SpellBool : TypeSpelling
  SpellInt2 : TypeSpelling
  SpellInt4 : TypeSpelling
  SpellInt8 : TypeSpelling
  SpellNatural : TypeSpelling
  SpellFloat4 : TypeSpelling
  SpellFloat8 : TypeSpelling
  SpellMoney : TypeSpelling
  SpellDate : TypeSpelling
  SpellTimestamp : TypeSpelling
  SpellUuid : TypeSpelling
  SpellBytea : TypeSpelling
  SpellSha256 : TypeSpelling
  SpellInet : TypeSpelling
  SpellCidr : TypeSpelling
  SpellNumeric : NumericPrecision -> TypeSpelling
  SpellText : TypeSpelling
  SpellRange : RangeSpelling -> TypeSpelling
  SpellVector : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> TypeSpelling
  SpellSearch : SearchConfig -> TypeSpelling
  SpellRefinement : QualName -> TypeSpelling
  SpellSum : QualName -> TypeSpelling
  SpellEnum : QualName -> OrderState -> TypeSpelling
  SpellSet : QualName -> TypeSpelling
  SpellPattern : MatchMode -> TypeSpelling

------------------------------------------------------------------------------
-- Leaves: decimal numbers and length-prefixed texts
------------------------------------------------------------------------------

||| A decimal integer read from the front of a text, and the text after it; or no digit there.
data Decimal : Type where
  DecimalOf : Integer -> List Char -> Decimal
  NoDecimal : Decimal

||| The digits at the front of a text as their value, at most `fuel + 1` of them (a longer run is no spelling and is
||| not read past).
digitsAt : (fuel : Nat) -> List Char -> Decimal
digitsAt fuel [] = NoDecimal
digitsAt fuel (c :: rest) = if isDigit c then go fuel (digit c) rest else NoDecimal
  where
    digit : Char -> Integer
    digit d = cast (ord d - 48)
    go : Nat -> Integer -> List Char -> Decimal
    go _ v [] = DecimalOf v []
    go k v (d :: more) =
      if isDigit d
        then (case k of
          Z => NoDecimal
          S k' => go k' (v * 10 + digit d) more)
        else DecimalOf v (d :: more)

||| A Bits32's decimal text, before the rest.
export
bits32Onto : Bits32 -> List Char -> List Char
bits32Onto n rest = unpack (show n) ++ rest

||| A Bits32 at the front of a text (at most ten digits, within its range).
export
readBits32 : List Char -> Lookup (Bits32, List Char)
readBits32 cs = case digitsAt 9 cs of
  DecimalOf v rest => if v <= 4294967295 then Found (cast v, rest) else Missing
  NoDecimal => Missing

||| An Int32's decimal text (a minus sign before a negative one), before the rest.
export
int32Onto : Int32 -> List Char -> List Char
int32Onto n rest = unpack (show n) ++ rest

||| An Int32 at the front of a text, a minus sign allowed (at most ten digits, within its range).
export
readInt32 : List Char -> Lookup (Int32, List Char)
readInt32 ('-' :: cs) = case digitsAt 9 cs of
  DecimalOf v rest => if v <= 2147483648 then Found (cast (negate v), rest) else Missing
  NoDecimal => Missing
readInt32 cs = case digitsAt 9 cs of
  DecimalOf v rest => if v <= 2147483647 then Found (cast v, rest) else Missing
  NoDecimal => Missing

||| A text spelt so that it delimits itself, whatever characters it holds: its length in code points, a colon, then
||| its characters.
export
partOnto : String -> List Char -> List Char
partOnto s rest = unpack (show (length s)) ++ ':' :: (unpack s ++ rest)

||| A length-prefixed text at the front of a text.
export
readPart : List Char -> Lookup (String, List Char)
readPart cs = case digitsAt (length cs) cs of
  DecimalOf v (':' :: rest) =>
    let n = integerToNat v
        part = take n rest
     in if length part == n then Found (pack part, drop n rest) else Missing
  _ => Missing

||| The facts about primitives the codec's proof rests on: Idris does not reduce `show` on a Bits32 or an Int32, `length`
||| on a String, or `pack` and `unpack`. Each is checked on samples by compiler/test/core (CoreTest checkTypeSpellings).
public export
record SpellingLaws where
  constructor MkSpellingLaws
  ||| A Bits32's text, before a character that is no digit, reads back as it.
  bits32Law : (n : Bits32) -> (c : Char) -> (r : List Char) -> isDigit c = False
           -> readBits32 (bits32Onto n (c :: r)) = Found (n, c :: r)
  ||| An Int32's text, before a character that is no digit, reads back as it.
  int32Law : (n : Int32) -> (c : Char) -> (r : List Char) -> isDigit c = False
          -> readInt32 (int32Onto n (c :: r)) = Found (n, c :: r)
  ||| A length-prefixed text, before anything, reads back as it.
  partLaw : (s : String) -> (r : List Char) -> readPart (partOnto s r) = Found (s, r)
  ||| Packing then unpacking a list of characters gives it back.
  unpackPack : (cs : List Char) -> unpack (pack cs) = cs

------------------------------------------------------------------------------
-- The structure
------------------------------------------------------------------------------

||| A qualified name's text: its layer's, then its name's, each length-prefixed.
qualOnto : QualName -> List Char -> List Char
qualOnto (MkQualName (MkSchemaName s) n) rest = partOnto s (partOnto n.userNameText rest)

||| A qualified name at the front of a text.
readQual : List Char -> Lookup (QualName, List Char)
readQual cs = case readPart cs of
  Found (s, r1) => case readPart r1 of
    Found (n, r2) => case textUserName n of
      Found u => Found (MkQualName (MkSchemaName s) u, r2)
      Missing => Missing
    Missing => Missing
  Missing => Missing

||| A range base's text: its endpoint type's.
baseOnto : RangeBase -> List Char -> List Char
baseOnto RangeInt4 r = 'i' :: 'n' :: 't' :: '4' :: r
baseOnto RangeInt8 r = 'i' :: 'n' :: 't' :: '8' :: r
baseOnto RangeNumeric r = 'n' :: 'u' :: 'm' :: 'e' :: 'r' :: 'i' :: 'c' :: r
baseOnto RangeDate r = 'd' :: 'a' :: 't' :: 'e' :: r
baseOnto RangeTimestamp r = 't' :: 'i' :: 'm' :: 'e' :: 's' :: 't' :: 'a' :: 'm' :: 'p' :: r

||| A range base at the front of a text, then its closing parenthesis.
readBaseClose : List Char -> Lookup (RangeBase, List Char)
readBaseClose ('i' :: 'n' :: 't' :: '4' :: ')' :: r) = Found (RangeInt4, r)
readBaseClose ('i' :: 'n' :: 't' :: '8' :: ')' :: r) = Found (RangeInt8, r)
readBaseClose ('n' :: 'u' :: 'm' :: 'e' :: 'r' :: 'i' :: 'c' :: ')' :: r) = Found (RangeNumeric, r)
readBaseClose ('d' :: 'a' :: 't' :: 'e' :: ')' :: r) = Found (RangeDate, r)
readBaseClose ('t' :: 'i' :: 'm' :: 'e' :: 's' :: 't' :: 'a' :: 'm' :: 'p' :: ')' :: r) = Found (RangeTimestamp, r)
readBaseClose _ = Missing

-- A refined range's base after its refinement, read whole.
refinedRange : RangeExtent -> QualName -> Lookup (RangeBase, List Char) -> Lookup (TypeSpelling, List Char)
refinedRange x q (Found (b, rest)) = Found (SpellRange (RangeSpellRefined x q b), rest)
refinedRange _ _ Missing = Missing

0 baseClose : (x : RangeExtent) -> (q : QualName) -> (b : RangeBase) -> (r : List Char)
           -> refinedRange x q (readBaseClose (baseOnto b (')' :: r))) = Found (SpellRange (RangeSpellRefined x q b), r)
baseClose _ _ RangeInt4 _ = Refl
baseClose _ _ RangeInt8 _ = Refl
baseClose _ _ RangeNumeric _ = Refl
baseClose _ _ RangeDate _ = Refl
baseClose _ _ RangeTimestamp _ = Refl

-- A range type's word before its endpoint: `range(`, or `boundedrange(` for a bounded one.
extentOnto : RangeExtent -> List Char -> List Char
extentOnto AnyExtent r = 'r' :: 'a' :: 'n' :: 'g' :: 'e' :: '(' :: r
extentOnto BoundedExtent r = 'b' :: 'o' :: 'u' :: 'n' :: 'd' :: 'e' :: 'd' :: 'r' :: 'a' :: 'n' :: 'g' :: 'e' :: '(' :: r

||| A spelling's text, before the rest.
export
spellOnto : TypeSpelling -> List Char -> List Char
spellOnto SpellBool r = 'b' :: 'o' :: 'o' :: 'l' :: r
spellOnto SpellInt2 r = 'i' :: 'n' :: 't' :: '2' :: r
spellOnto SpellInt4 r = 'i' :: 'n' :: 't' :: '4' :: r
spellOnto SpellInt8 r = 'i' :: 'n' :: 't' :: '8' :: r
spellOnto SpellNatural r = 'n' :: 'a' :: 't' :: 'u' :: 'r' :: 'a' :: 'l' :: r
spellOnto SpellFloat4 r = 'f' :: 'l' :: 'o' :: 'a' :: 't' :: '4' :: r
spellOnto SpellFloat8 r = 'f' :: 'l' :: 'o' :: 'a' :: 't' :: '8' :: r
spellOnto SpellMoney r = 'm' :: 'o' :: 'n' :: 'e' :: 'y' :: r
spellOnto SpellDate r = 'd' :: 'a' :: 't' :: 'e' :: r
spellOnto SpellTimestamp r = 't' :: 'i' :: 'm' :: 'e' :: 's' :: 't' :: 'a' :: 'm' :: 'p' :: r
spellOnto SpellUuid r = 'u' :: 'u' :: 'i' :: 'd' :: r
spellOnto SpellBytea r = 'b' :: 'y' :: 't' :: 'e' :: 'a' :: r
spellOnto SpellSha256 r = 's' :: 'h' :: 'a' :: '2' :: '5' :: '6' :: r
spellOnto SpellInet r = 'i' :: 'n' :: 'e' :: 't' :: r
spellOnto SpellCidr r = 'c' :: 'i' :: 'd' :: 'r' :: r
spellOnto (SpellNumeric NumericAny) r = 'n' :: 'u' :: 'm' :: 'e' :: 'r' :: 'i' :: 'c' :: r
spellOnto (SpellNumeric NumericIntegral) r =
  'n' :: 'u' :: 'm' :: 'e' :: 'r' :: 'i' :: 'c' :: '(' :: 'i' :: 'n' :: 't' :: 'e' :: 'g' :: 'r' :: 'a' :: 'l' :: ')' :: r
spellOnto (SpellNumeric (NumericFixed p s _)) r =
  'n' :: 'u' :: 'm' :: 'e' :: 'r' :: 'i' :: 'c' :: '(' :: bits32Onto p (',' :: int32Onto s (')' :: r))
spellOnto SpellText r = 't' :: 'e' :: 'x' :: 't' :: r
spellOnto (SpellRange (RangeSpellBuiltin x b)) r = extentOnto x (baseOnto b (')' :: r))
spellOnto (SpellRange (RangeSpellRefined x q b)) r =
  extentOnto x ('r' :: 'e' :: 'f' :: 'i' :: 'n' :: 'e' :: 'm' :: 'e' :: 'n' :: 't' :: '('
    :: qualOnto q (')' :: ',' :: baseOnto b (')' :: r)))
spellOnto (SpellVector d _) r = 'v' :: 'e' :: 'c' :: 't' :: 'o' :: 'r' :: '(' :: bits32Onto d (')' :: r)
spellOnto (SpellSearch SearchSimple) r = 's' :: 'e' :: 'a' :: 'r' :: 'c' :: 'h' :: '(' :: 's' :: 'i' :: 'm' :: 'p' :: 'l' :: 'e' :: ')' :: r
spellOnto (SpellSearch SearchEnglish) r =
  's' :: 'e' :: 'a' :: 'r' :: 'c' :: 'h' :: '(' :: 'e' :: 'n' :: 'g' :: 'l' :: 'i' :: 's' :: 'h' :: ')' :: r
spellOnto (SpellRefinement q) r =
  'r' :: 'e' :: 'f' :: 'i' :: 'n' :: 'e' :: 'm' :: 'e' :: 'n' :: 't' :: '(' :: qualOnto q (')' :: r)
spellOnto (SpellSum q) r = 's' :: 'u' :: 'm' :: '(' :: qualOnto q (')' :: r)
spellOnto (SpellEnum q Ordered) r =
  'e' :: 'n' :: 'u' :: 'm' :: '(' :: 'o' :: 'r' :: 'd' :: 'e' :: 'r' :: 'e' :: 'd' :: ',' :: qualOnto q (')' :: r)
spellOnto (SpellEnum q Unordered) r =
  'e' :: 'n' :: 'u' :: 'm' :: '(' :: 'u' :: 'n' :: 'o' :: 'r' :: 'd' :: 'e' :: 'r' :: 'e' :: 'd' :: ',' :: qualOnto q (')' :: r)
spellOnto (SpellSet q) r = 's' :: 'e' :: 't' :: '(' :: qualOnto q (')' :: r)
spellOnto (SpellPattern (MkMatchMode False False)) r = 'p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: ')' :: r
spellOnto (SpellPattern (MkMatchMode False True)) r = 'p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: 's' :: ')' :: r
spellOnto (SpellPattern (MkMatchMode True False)) r = 'p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: 'i' :: ')' :: r
spellOnto (SpellPattern (MkMatchMode True True)) r = 'p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: 'i' :: 's' :: ')' :: r

||| A qualified name and its closing parenthesis, under a constructor.
closedQual : (QualName -> TypeSpelling) -> List Char -> Lookup (TypeSpelling, List Char)
closedQual f cs = case readQual cs of
  Found (q, ')' :: rest) => Found (f q, rest)
  Found _ => Missing
  Missing => Missing

-- A vector spelling where pgvector's bound holds, by the decided bound and its proof.
vectorWith : (d : Bits32) -> (b : Bool) -> (0 _ : validDims d = b) -> Lookup TypeSpelling
vectorWith d True ok = Found (SpellVector d ok)
vectorWith _ False _ = Missing

||| A vector type's dimensions, where pgvector's bound holds.
vectorSpelling : Bits32 -> Lookup TypeSpelling
vectorSpelling d = vectorWith d (validDims d) Refl

0 vectorWithHolds : (b : Bool) -> (eq : validDims d = b) -> (ok : validDims d = True) -> vectorWith d b eq = Found (SpellVector d ok)
vectorWithHolds True eq ok = rewrite trueProofsAgree eq ok in Refl
vectorWithHolds False eq ok = absurd (trans (sym eq) ok)

||| A numeric's typmod after its opening parenthesis: `integral)`, or a precision and scale (minted by
||| Types.numericFixed).
readTypmod : List Char -> Lookup (TypeSpelling, List Char)
readTypmod cs = case readBits32 cs of
  Found (p, ',' :: r1) => case readInt32 r1 of
    Found (s, ')' :: r2) => case numericFixed p s of
      Found np => Found (SpellNumeric np, r2)
      Missing => Missing
    Found _ => Missing
    Missing => Missing
  Found _ => Missing
  Missing => case cs of
    'i' :: 'n' :: 't' :: 'e' :: 'g' :: 'r' :: 'a' :: 'l' :: ')' :: rest => Found (SpellNumeric NumericIntegral, rest)
    _ => Missing

||| A numeric's spelling after its word: a typmod in parentheses, or none.
readNumeric : List Char -> Lookup (TypeSpelling, List Char)
readNumeric ('(' :: cs) = readTypmod cs
readNumeric cs = Found (SpellNumeric NumericAny, cs)

||| One spelling at the front of a text, and the text after it.
-- A range type after its word (`range(` or `boundedrange(`), of its extent: a refinement's with its base, or a base.
rangeAfter : RangeExtent -> List Char -> Lookup (TypeSpelling, List Char)
rangeAfter x ('r' :: 'e' :: 'f' :: 'i' :: 'n' :: 'e' :: 'm' :: 'e' :: 'n' :: 't' :: '(' :: r) =
  case readQual r of
    Found (q, ')' :: ',' :: r2) => refinedRange x q (readBaseClose r2)
    Found _ => Missing
    Missing => Missing
rangeAfter x r = case readBaseClose r of
  Found (b, rest) => Found (SpellRange (RangeSpellBuiltin x b), rest)
  Missing => Missing

export
readSpelling : List Char -> Lookup (TypeSpelling, List Char)
readSpelling ('b' :: 'o' :: 'o' :: 'l' :: r) = Found (SpellBool, r)
readSpelling ('i' :: 'n' :: 't' :: '2' :: r) = Found (SpellInt2, r)
readSpelling ('i' :: 'n' :: 't' :: '4' :: r) = Found (SpellInt4, r)
readSpelling ('i' :: 'n' :: 't' :: '8' :: r) = Found (SpellInt8, r)
readSpelling ('n' :: 'a' :: 't' :: 'u' :: 'r' :: 'a' :: 'l' :: r) = Found (SpellNatural, r)
readSpelling ('f' :: 'l' :: 'o' :: 'a' :: 't' :: '4' :: r) = Found (SpellFloat4, r)
readSpelling ('f' :: 'l' :: 'o' :: 'a' :: 't' :: '8' :: r) = Found (SpellFloat8, r)
readSpelling ('m' :: 'o' :: 'n' :: 'e' :: 'y' :: r) = Found (SpellMoney, r)
readSpelling ('d' :: 'a' :: 't' :: 'e' :: r) = Found (SpellDate, r)
readSpelling ('t' :: 'i' :: 'm' :: 'e' :: 's' :: 't' :: 'a' :: 'm' :: 'p' :: r) = Found (SpellTimestamp, r)
readSpelling ('u' :: 'u' :: 'i' :: 'd' :: r) = Found (SpellUuid, r)
readSpelling ('b' :: 'y' :: 't' :: 'e' :: 'a' :: r) = Found (SpellBytea, r)
readSpelling ('s' :: 'h' :: 'a' :: '2' :: '5' :: '6' :: r) = Found (SpellSha256, r)
readSpelling ('i' :: 'n' :: 'e' :: 't' :: r) = Found (SpellInet, r)
readSpelling ('c' :: 'i' :: 'd' :: 'r' :: r) = Found (SpellCidr, r)
readSpelling ('n' :: 'u' :: 'm' :: 'e' :: 'r' :: 'i' :: 'c' :: r) = readNumeric r
readSpelling ('t' :: 'e' :: 'x' :: 't' :: r) = Found (SpellText, r)
readSpelling ('r' :: 'a' :: 'n' :: 'g' :: 'e' :: '(' :: r) = rangeAfter AnyExtent r
readSpelling ('b' :: 'o' :: 'u' :: 'n' :: 'd' :: 'e' :: 'd' :: 'r' :: 'a' :: 'n' :: 'g' :: 'e' :: '(' :: r) = rangeAfter BoundedExtent r
readSpelling ('v' :: 'e' :: 'c' :: 't' :: 'o' :: 'r' :: '(' :: r) = case readBits32 r of
  Found (d, ')' :: rest) => case vectorSpelling d of
    Found v => Found (v, rest)
    Missing => Missing
  Found _ => Missing
  Missing => Missing
readSpelling ('s' :: 'e' :: 'a' :: 'r' :: 'c' :: 'h' :: '(' :: 's' :: 'i' :: 'm' :: 'p' :: 'l' :: 'e' :: ')' :: r) =
  Found (SpellSearch SearchSimple, r)
readSpelling ('s' :: 'e' :: 'a' :: 'r' :: 'c' :: 'h' :: '(' :: 'e' :: 'n' :: 'g' :: 'l' :: 'i' :: 's' :: 'h' :: ')' :: r) =
  Found (SpellSearch SearchEnglish, r)
readSpelling ('r' :: 'e' :: 'f' :: 'i' :: 'n' :: 'e' :: 'm' :: 'e' :: 'n' :: 't' :: '(' :: r) = closedQual SpellRefinement r
readSpelling ('s' :: 'u' :: 'm' :: '(' :: r) = closedQual SpellSum r
readSpelling ('e' :: 'n' :: 'u' :: 'm' :: '(' :: 'o' :: 'r' :: 'd' :: 'e' :: 'r' :: 'e' :: 'd' :: ',' :: r) =
  closedQual (\q => SpellEnum q Ordered) r
readSpelling ('e' :: 'n' :: 'u' :: 'm' :: '(' :: 'u' :: 'n' :: 'o' :: 'r' :: 'd' :: 'e' :: 'r' :: 'e' :: 'd' :: ',' :: r) =
  closedQual (\q => SpellEnum q Unordered) r
readSpelling ('s' :: 'e' :: 't' :: '(' :: r) = closedQual SpellSet r
readSpelling ('p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: ')' :: r) = Found (SpellPattern (MkMatchMode False False), r)
readSpelling ('p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: 's' :: ')' :: r) = Found (SpellPattern (MkMatchMode False True), r)
readSpelling ('p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: 'i' :: ')' :: r) = Found (SpellPattern (MkMatchMode True False), r)
readSpelling ('p' :: 'a' :: 't' :: 't' :: 'e' :: 'r' :: 'n' :: '(' :: 'i' :: 's' :: ')' :: r) = Found (SpellPattern (MkMatchMode True True), r)
readSpelling _ = Missing

------------------------------------------------------------------------------
-- The text, and its proofs
------------------------------------------------------------------------------

||| A spelling's text.
export
spellingText : TypeSpelling -> String
spellingText t = pack (spellOnto t [])

-- A spelling read from a whole text is admitted where it spells back to the text.
admitted : (t : TypeSpelling) -> Dec (spellingText t = s) -> Lookup TypeSpelling
admitted t (Yes _) = Found t
admitted _ (No _) = Missing

-- A text read whole.
readWhole : (s : String) -> Lookup (TypeSpelling, List Char) -> Lookup TypeSpelling
readWhole s (Found (t, [])) = admitted t (decEq (spellingText t) s)
readWhole _ (Found (_, (_ :: _))) = Missing
readWhole _ Missing = Missing

||| The spelling a text is the text of: the inverse of `spellingText`.
export
readSpellingText : String -> Lookup TypeSpelling
readSpellingText s = readWhole s (readSpelling (unpack s))

||| What may follow a spelling in a text: its end, or a closing parenthesis (a bare `numeric`, read at a parenthesis,
||| would take it for its typmod's).
public export
data Follows : List Char -> Type where
  FollowsEnd : Follows []
  FollowsClose : Follows (')' :: r)

0 qualRoundTrip : SpellingLaws -> (q : QualName) -> (r : List Char) -> readQual (qualOnto q r) = Found (q, r)
qualRoundTrip laws (MkQualName (MkSchemaName s) n) r =
  rewrite partLaw laws s (partOnto n.userNameText r) in rewrite partLaw laws n.userNameText r in rewrite textUserNameOk n in Refl

0 closedRoundTrip : SpellingLaws -> (f : QualName -> TypeSpelling) -> (q : QualName) -> (r : List Char)
                 -> closedQual f (qualOnto q (')' :: r)) = Found (f q, r)
closedRoundTrip laws f q r = rewrite qualRoundTrip laws q (')' :: r) in Refl

||| Every spelling, before what may follow one, reads back as itself and what follows.
export
0 spellRoundTrip : SpellingLaws -> (t : TypeSpelling) -> (r : List Char) -> Follows r -> readSpelling (spellOnto t r) = Found (t, r)
spellRoundTrip _ SpellBool _ _ = Refl
spellRoundTrip _ SpellInt2 _ _ = Refl
spellRoundTrip _ SpellInt4 _ _ = Refl
spellRoundTrip _ SpellInt8 _ _ = Refl
spellRoundTrip _ SpellNatural _ _ = Refl
spellRoundTrip _ SpellFloat4 _ _ = Refl
spellRoundTrip _ SpellFloat8 _ _ = Refl
spellRoundTrip _ SpellMoney _ _ = Refl
spellRoundTrip _ SpellDate _ _ = Refl
spellRoundTrip _ SpellTimestamp _ _ = Refl
spellRoundTrip _ SpellUuid _ _ = Refl
spellRoundTrip _ SpellBytea _ _ = Refl
spellRoundTrip _ SpellSha256 _ _ = Refl
spellRoundTrip _ SpellInet _ _ = Refl
spellRoundTrip _ SpellCidr _ _ = Refl
spellRoundTrip _ (SpellNumeric NumericAny) [] FollowsEnd = Refl
spellRoundTrip _ (SpellNumeric NumericAny) (')' :: _) FollowsClose = Refl
spellRoundTrip _ (SpellNumeric NumericIntegral) _ _ = Refl
spellRoundTrip laws (SpellNumeric (NumericFixed p s ok)) r _ =
  rewrite bits32Law laws p ',' (int32Onto s (')' :: r)) Refl in
  rewrite int32Law laws s ')' r Refl in
  rewrite numericFixedFound p s ok in Refl
spellRoundTrip _ SpellText _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin AnyExtent RangeInt4)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin AnyExtent RangeInt8)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin AnyExtent RangeNumeric)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin AnyExtent RangeDate)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin AnyExtent RangeTimestamp)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin BoundedExtent RangeInt4)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin BoundedExtent RangeInt8)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin BoundedExtent RangeNumeric)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin BoundedExtent RangeDate)) _ _ = Refl
spellRoundTrip _ (SpellRange (RangeSpellBuiltin BoundedExtent RangeTimestamp)) _ _ = Refl
spellRoundTrip laws (SpellRange (RangeSpellRefined AnyExtent q b)) r _ =
  rewrite qualRoundTrip laws q (')' :: ',' :: baseOnto b (')' :: r)) in baseClose AnyExtent q b r
spellRoundTrip laws (SpellRange (RangeSpellRefined BoundedExtent q b)) r _ =
  rewrite qualRoundTrip laws q (')' :: ',' :: baseOnto b (')' :: r)) in baseClose BoundedExtent q b r
spellRoundTrip laws (SpellVector d ok) r _ =
  rewrite bits32Law laws d ')' r Refl in rewrite vectorWithHolds {d} (validDims d) Refl ok in Refl
spellRoundTrip _ (SpellSearch SearchSimple) _ _ = Refl
spellRoundTrip _ (SpellSearch SearchEnglish) _ _ = Refl
spellRoundTrip laws (SpellRefinement q) r _ = closedRoundTrip laws SpellRefinement q r
spellRoundTrip laws (SpellSum q) r _ = closedRoundTrip laws SpellSum q r
spellRoundTrip laws (SpellEnum q Ordered) r _ = closedRoundTrip laws (\q' => SpellEnum q' Ordered) q r
spellRoundTrip laws (SpellEnum q Unordered) r _ = closedRoundTrip laws (\q' => SpellEnum q' Unordered) q r
spellRoundTrip laws (SpellSet q) r _ = closedRoundTrip laws SpellSet q r
spellRoundTrip _ (SpellPattern (MkMatchMode False False)) _ _ = Refl
spellRoundTrip _ (SpellPattern (MkMatchMode False True)) _ _ = Refl
spellRoundTrip _ (SpellPattern (MkMatchMode True False)) _ _ = Refl
spellRoundTrip _ (SpellPattern (MkMatchMode True True)) _ _ = Refl

0 admittedSelf : (t : TypeSpelling) -> (d : Dec (spellingText t = spellingText t)) -> admitted t d = Found t
admittedSelf _ (Yes _) = Refl
admittedSelf _ (No c) = absurd (c Refl)

||| Round trip: every spelling's text reads back as it.
export
0 spellingRoundTrip : SpellingLaws -> (t : TypeSpelling) -> readSpellingText (spellingText t) = Found t
spellingRoundTrip laws t =
  rewrite unpackPack laws (spellOnto t []) in
  rewrite spellRoundTrip laws t [] FollowsEnd in
  admittedSelf t (decEq (spellingText t) (spellingText t))

0 admittedCanonical : (u : TypeSpelling) -> (d : Dec (spellingText u = s)) -> admitted u d = Found t -> spellingText t = s
admittedCanonical _ (Yes eq) Refl = eq
admittedCanonical _ (No _) Refl impossible

0 wholeCanonical : (s : String) -> (l : Lookup (TypeSpelling, List Char)) -> readWhole s l = Found t -> spellingText t = s
wholeCanonical s (Found (u, [])) prf = admittedCanonical u (decEq (spellingText u) s) prf
wholeCanonical _ (Found (_, Prelude.Basics.(::) _ _)) Refl impossible
wholeCanonical _ Missing Refl impossible

||| Canonicality: a text reads as a spelling only if it is that spelling's text.
export
0 spellingCanonical : (s : String) -> readSpellingText s = Found t -> spellingText t = s
spellingCanonical s prf = wholeCanonical s (readSpelling (unpack s)) prf
