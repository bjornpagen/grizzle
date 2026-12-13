||| JSON as grizzle reads and writes it: objects, arrays, strings, integers and booleans (no null and no fraction:
||| docs/desc.md section 1), the one canonical reader, the one canonical writer, and paths into a value.
|||
||| A text is canonical when it is `printJson` of its value: members sorted by the UTF-8
||| bytes of their names, strings escaped as ECMAScript's `JSON.stringify` escapes them, no whitespace.
module Grizzle.Json

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Nfc
import Grizzle.Encoding.Sha256
import Grizzle.Types

%default total

||| A JSON value. An object's members are in the order read or built; `printJson` writes them sorted.
public export
data Json : Type where
  JObject : List (String, Json) -> Json
  JArray : List Json -> Json
  JString : String -> Json
  JInt : Integer -> Json
  JBool : Bool -> Json

||| The largest integer the reader admits: 2^53 - 1.
export
maxSafeInteger : Integer
maxSafeInteger = 9007199254740991

------------------------------------------------------------------------------
-- Writing
------------------------------------------------------------------------------

hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (n + 48) else chr (n + 87)

||| A code point as `JSON.stringify` writes it inside a string, pushed onto reversed output.
escapeOnto : Char -> List Char -> List Char
escapeOnto '"' acc = '"' :: '\\' :: acc
escapeOnto '\\' acc = '\\' :: '\\' :: acc
escapeOnto '\b' acc = 'b' :: '\\' :: acc
escapeOnto '\t' acc = 't' :: '\\' :: acc
escapeOnto '\n' acc = 'n' :: '\\' :: acc
escapeOnto '\f' acc = 'f' :: '\\' :: acc
escapeOnto '\r' acc = 'r' :: '\\' :: acc
escapeOnto c acc =
  let n = ord c
   in if n < 0x20 then hexDigit (n `mod` 16) :: hexDigit (n `div` 16) :: '0' :: '0' :: 'u' :: '\\' :: acc else c :: acc

||| A string literal: quoted and escaped.
export
quoteJson : String -> String
quoteJson s = pack (reverse ('"' :: go (unpack s) ['"']))
  where
    go : List Char -> List Char -> List Char
    go [] acc = acc
    go (c :: cs) acc = go cs (escapeOnto c acc)

||| A member printed: its name and its value's text pieces, reversed.
record Printed where
  constructor MkPrinted
  memberName : String
  pieces : List String

||| Merge sort of printed members by name (code point order, which is the order of the names' UTF-8 bytes), stable.
sortMembers : List Printed -> List Printed
sortMembers xs = mergeAll (length xs) (map (\x => [x]) xs)
  where
    merge : Nat -> List Printed -> List Printed -> List Printed
    merge Z as bs = as ++ bs
    merge (S f) [] bs = bs
    merge (S f) as [] = as
    merge (S f) (a :: as) (b :: bs) =
      if memberName b < memberName a then b :: merge f (a :: as) bs else a :: merge f as (b :: bs)
    pairs : List (List Printed) -> List (List Printed)
    pairs (a :: b :: rest) = merge (length a + length b) a b :: pairs rest
    pairs rest = rest
    -- fuel: the number of runs halves each round
    mergeAll : Nat -> List (List Printed) -> List Printed
    mergeAll _ [] = []
    mergeAll _ [run] = run
    mergeAll Z runs = concat runs
    mergeAll (S f) runs = mergeAll f (pairs runs)

||| A value's text pieces pushed onto a reversed list of pieces: each piece is written once, then joined once.
||| An object's members are printed first (structurally), then sorted by name.
printOnto : Json -> List String -> List String
printOnto (JString s) acc = quoteJson s :: acc
printOnto (JInt n) acc = show n :: acc
printOnto (JBool True) acc = "true" :: acc
printOnto (JBool False) acc = "false" :: acc
printOnto (JArray xs) acc = "]" :: elements xs ("[" :: acc)
  where
    elements : List Json -> List String -> List String
    elements [] a = a
    elements [x] a = printOnto x a
    elements (x :: rest) a = elements rest ("," :: printOnto x a)
printOnto (JObject ms) acc = "}" :: joined (sortMembers (printed ms)) ("{" :: acc)
  where
    printed : List (String, Json) -> List Printed
    printed [] = []
    printed ((k, x) :: rest) = MkPrinted k (printOnto x []) :: printed rest
    joined : List Printed -> List String -> List String
    joined [] a = a
    joined [MkPrinted k t] a = t ++ (":" :: quoteJson k :: a)
    joined (MkPrinted k t :: rest) a = joined rest ("," :: t ++ (":" :: quoteJson k :: a))

||| The canonical text: members sorted by name, no whitespace. An object's member names must be distinct (the reader
||| refuses duplicates, and every writer builds objects of distinct names).
export
printJson : Json -> String
printJson v = fastConcat (reverse (printOnto v []))

||| The canonical text's UTF-8 bytes.
export
printJsonUtf8 : Json -> Bytes
printJsonUtf8 v = bytesFromUtf8 (printJson v)

||| The domain-separated SHA-256 of a value's canonical text (`Grizzle.Encoding.Sha256.sha256Domain`): the one
||| digest of a JSON document, the schema description's included.
export
jsonDigest : DigestDomain -> Json -> Digest
jsonDigest dom v = sha256Domain dom (bytesFromUtf8 (printJson v))

------------------------------------------------------------------------------
-- Paths
------------------------------------------------------------------------------

isIdentStart : Char -> Bool
isIdentStart c =
  let n = ord c
   in if n >= 97 then n <= 122 else if n >= 65 then (if n <= 90 then True else n == 95) else n == 36

isIdentPart : Char -> Bool
isIdentPart c = if isIdentStart c then True else let n = ord c in if n >= 48 then n <= 57 else False

||| Whether a member name prints as `.name`: an ASCII identifier.
plainName : String -> Bool
plainName s = case unpack s of
  [] => False
  (c :: cs) => if isIdentStart c then allParts cs else False
  where
    allParts : List Char -> Bool
    allParts [] = True
    allParts (x :: xs) = if isIdentPart x then allParts xs else False


||| A path as `$`, then `.name` for a member whose name is an ASCII identifier, `["name"]` for any other, and
||| `[n]` for an element: `$.request.installations[0].input`.
export
printJsonPath : JsonPath -> String
printJsonPath segments = fastConcat ("$" :: map segment segments)
  where
    segment : JsonSegment -> String
    segment (AtKey k) = if plainName k then "." ++ k else "[" ++ quoteJson k ++ "]"
    segment (AtIndex i) = "[" ++ show i ++ "]"

------------------------------------------------------------------------------
-- Reading
------------------------------------------------------------------------------

||| What a reader of the request or the schema description found unreadable: the request is not one canonical text
||| of this version (GZ0001), or names an unknown format or version (GZ0002).
public export
data ReadCode : Type where
  NonCanonical : ReadCode
  UnknownFormat : ReadCode

export
readCodeText : ReadCode -> String
readCodeText NonCanonical = "GZ0001"
readCodeText UnknownFormat = "GZ0002"

||| An unreadable input: its code, the path of its first offending node, and why.
public export
record Unreadable where
  constructor MkUnreadable
  code : ReadCode
  path : JsonPath
  message : String

isJsonWhitespace : Char -> Bool
isJsonWhitespace c = if c == ' ' then True else if c == '\t' then True else if c == '\n' then True else c == '\r'

isDigitChar : Char -> Bool
isDigitChar c = let n = ord c in if n >= 48 then n <= 57 else False

------------------------------------------------------------------------------
-- Canonical reading: one pass over the code points, refusing the first byte that is not canonical, at its node
------------------------------------------------------------------------------

||| What a canonical read found: the value, or the first node that is not canonical (its path, in text order) and why.
public export
data CanonicalRead : Type where
  Canonical : Json -> CanonicalRead
  NotCanonical : Unreadable -> CanonicalRead

||| What a canonical reader read: a value and the input after it with its offset, or the offending path and why. The
||| path is kept reversed while reading (a segment is pushed in O(1)) and turned once, when a refusal is made.
data Strict : Type -> Type where
  Took : a -> List Char -> Nat -> Strict a
  Refuse : JsonPath -> String -> Strict a

refuseAt : List JsonSegment -> Nat -> String -> Strict a
refuseAt revPath off msg = Refuse (reverse revPath) (msg ++ " at code point " ++ show off)

||| How JSON.stringify writes a code point inside a string: as itself, as a two-character escape, or as \u00xx.
data Escape = AsItself | ShortEscape | UnicodeEscape

stringifyEscape : Char -> Escape
stringifyEscape '"' = ShortEscape
stringifyEscape '\\' = ShortEscape
stringifyEscape '\b' = ShortEscape
stringifyEscape '\t' = ShortEscape
stringifyEscape '\n' = ShortEscape
stringifyEscape '\f' = ShortEscape
stringifyEscape '\r' = ShortEscape
stringifyEscape c = if ord c < 0x20 then UnicodeEscape else AsItself

lowerHex : Char -> Lookup Int
lowerHex c = let n = ord c in
  if inRange 48 57 n then Found (n - 48) else if inRange 97 102 n then Found (n - 87) else Missing

||| A string exactly as JSON.stringify writes it, and NFC.
strictString : List JsonSegment -> List Char -> Nat -> Strict String
strictString revPath input start = go input start []
  where
    go : List Char -> Nat -> List Char -> Strict String
    go [] off _ = refuseAt revPath off "unterminated string"
    go ('"' :: rest) off acc =
      let s = pack (reverse acc) in
      if isNfc s then Took s rest (S off) else refuseAt revPath start "a string not in Normalization Form C"
    go ('\\' :: '"' :: rest) off acc = go rest (off + 2) ('"' :: acc)
    go ('\\' :: '\\' :: rest) off acc = go rest (off + 2) ('\\' :: acc)
    go ('\\' :: 'b' :: rest) off acc = go rest (off + 2) ('\b' :: acc)
    go ('\\' :: 't' :: rest) off acc = go rest (off + 2) ('\t' :: acc)
    go ('\\' :: 'n' :: rest) off acc = go rest (off + 2) ('\n' :: acc)
    go ('\\' :: 'f' :: rest) off acc = go rest (off + 2) ('\f' :: acc)
    go ('\\' :: 'r' :: rest) off acc = go rest (off + 2) ('\r' :: acc)
    go ('\\' :: 'u' :: w :: x :: y :: z :: rest) off acc = case (lowerHex w, lowerHex x, lowerHex y, lowerHex z) of
      (Found a, Found b, Found c, Found d) =>
        let n = ((a * 16 + b) * 16 + c) * 16 + d in
        -- decided on the number: a surrogate is no character, and JSON.stringify writes every other as itself
        if n == 0 then refuseAt revPath off "NUL, which no text of PostgreSQL's holds"
        else if orB (n == 0x22) (n == 0x5C) then refuseAt revPath off "an escape JSON.stringify writes short"
        else if inRange 0xD800 0xDFFF n then refuseAt revPath off "a \\u escape of a surrogate, which is no character"
        else if n >= 0x20 then refuseAt revPath off "an escape of a character JSON.stringify writes as itself"
        else case stringifyEscape (chr n) of
          UnicodeEscape => go rest (off + 6) (chr n :: acc)
          _ => refuseAt revPath off "an escape JSON.stringify writes short"
      _ => refuseAt revPath off "a \\u escape not of four lowercase hexadecimal digits"
    go ('\\' :: _) off _ = refuseAt revPath off "an escape JSON.stringify does not write"
    go (c :: rest) off acc = case stringifyEscape c of
      AsItself => go rest (S off) (c :: acc)
      _ => refuseAt revPath off "a character JSON.stringify escapes"

||| An integer in canonical form: an optional minus, then 0 or a nonzero digit and at most 15 more, read as it is
||| scanned (a 17th digit is refused unread); not -0; within the safe range; no fraction or exponent after it.
strictInteger : List JsonSegment -> List Char -> Nat -> Strict Integer
strictInteger revPath input start = case input of
  ('-' :: r) => digits True r (S start)
  r => digits False r start
  where
    finish : Bool -> Integer -> List Char -> Nat -> Strict Integer
    finish negative magnitude rest off = case rest of
      ('.' :: _) => refuseAt revPath off "a fraction (only integers are admitted)"
      ('e' :: _) => refuseAt revPath off "an exponent (only integers are admitted)"
      ('E' :: _) => refuseAt revPath off "an exponent (only integers are admitted)"
      _ =>
        if andB negative (magnitude == 0) then refuseAt revPath start "-0"
        else if magnitude > maxSafeInteger then refuseAt revPath start "an integer outside the safe range"
        else Took (if negative then negate magnitude else magnitude) rest off
    more : Bool -> Nat -> Integer -> List Char -> Nat -> Strict Integer
    more negative count magnitude (c :: cs) off =
      if isDigitChar c
        then (if count >= 16 then refuseAt revPath start "an integer outside the safe range"
              else more negative (S count) (magnitude * 10 + cast (ord c - 48)) cs (S off))
        else finish negative magnitude (c :: cs) off
    more negative _ magnitude [] off = finish negative magnitude [] off
    digits : Bool -> List Char -> Nat -> Strict Integer
    digits negative ('0' :: rest) off = case rest of
      (c :: _) => if isDigitChar c then refuseAt revPath start "a leading zero" else finish negative 0 rest (S off)
      [] => finish negative 0 rest (S off)
    digits negative (c :: rest) off =
      if isDigitChar c then more negative 1 (cast (ord c - 48)) rest (S off)
      else refuseAt revPath start "not a value of the format"
    digits _ [] off = refuseAt revPath off "the end of the input where a value is due"

||| Whether a character may continue a bare word (so `true0` or `falsehood` is no boolean).
wordChar : Char -> Bool
wordChar c = if isIdentPart c then True else c == '-'

mutual
  ||| A value with nothing around it. The fuel bounds the calls on any path: every second call consumes a code point.
  strictValue : Nat -> List JsonSegment -> List Char -> Nat -> Strict Json
  strictValue Z revPath _ off = refuseAt revPath off "nested too deeply"
  strictValue (S f) revPath input off = case input of
    [] => refuseAt revPath off "the end of the input where a value is due"
    ('{' :: '}' :: rest) => Took (JObject []) rest (off + 2)
    ('{' :: rest) => strictMembers f revPath rest (S off) []
    ('[' :: ']' :: rest) => Took (JArray []) rest (off + 2)
    ('[' :: rest) => strictElements f revPath rest (S off) [] 0
    ('"' :: rest) => case strictString revPath rest (S off) of
      Took s r o => Took (JString s) r o
      Refuse p m => Refuse p m
    ('t' :: 'r' :: 'u' :: 'e' :: rest) => boolean True rest (off + 4)
    ('f' :: 'a' :: 'l' :: 's' :: 'e' :: rest) => boolean False rest (off + 5)
    cs => case strictInteger revPath cs off of
      Took n r o => Took (JInt n) r o
      Refuse p m => Refuse p m
    where
      boolean : Bool -> List Char -> Nat -> Strict Json
      boolean b rest o = case rest of
        (c :: _) => if wordChar c then refuseAt revPath off "not a value of the format" else Took (JBool b) rest o
        [] => Took (JBool b) rest o

  strictElements : Nat -> List JsonSegment -> List Char -> Nat -> List Json -> Nat -> Strict Json
  strictElements Z revPath _ off _ _ = refuseAt revPath off "nested too deeply"
  strictElements (S f) revPath input off acc i = case input of
    (']' :: _) => refuseAt revPath off "a comma before ] (an element is due)"
    (c :: _) =>
      if isJsonWhitespace c then refuseAt revPath off "whitespace (not canonical)"
      else case strictValue f (AtIndex i :: revPath) input off of
        Refuse p m => Refuse p m
        Took v (',' :: r) o => strictElements f revPath r (S o) (v :: acc) (S i)
        Took v (']' :: r) o => Took (JArray (reverse (v :: acc))) r (S o)
        Took _ _ o => refuseAt revPath o "not , or ] after an element (whitespace is not canonical)"
    [] => refuseAt revPath off "the end of the input inside an array"

  ||| Members, each name strictly after the one before it (the head of the members read) in code point order, so
  ||| sorted and distinct; the order is checked before anything after the name.
  strictMembers : Nat -> List JsonSegment -> List Char -> Nat -> List (String, Json) -> Strict Json
  strictMembers Z revPath _ off _ = refuseAt revPath off "nested too deeply"
  strictMembers (S f) revPath ('"' :: input) off acc = case strictString revPath input (S off) of
    Refuse p m => Refuse p m
    Took k rest o =>
      if (case acc of { ((p, _) :: _) => k <= p; [] => False })
        then refuseAt (AtKey k :: revPath) off "a member out of order or repeated (names ascend by their UTF-8 bytes)"
        else case rest of
          (':' :: r) => case strictValue f (AtKey k :: revPath) r (S o) of
            Refuse p m => Refuse p m
            Took v (',' :: r2) o2 => strictMembers f revPath r2 (S o2) ((k, v) :: acc)
            Took v ('}' :: r2) o2 => Took (JObject (reverse ((k, v) :: acc))) r2 (S o2)
            Took _ _ o2 => refuseAt revPath o2 "not , or } after a member (whitespace is not canonical)"
          _ => refuseAt (AtKey k :: revPath) o "not : after a member name"
  strictMembers (S f) revPath _ off _ = refuseAt revPath off "not a member name"

||| Read the canonical text of one JSON value from UTF-8 bytes, in one pass over its code points: every character
||| where canonical JSON has it, member names ascending, strings NFC; refused at the first node that is not, by its
||| path in text order. Ill-formed UTF-8 is refused first, at the root, naming its byte.
export
readCanonical : Bytes -> CanonicalRead
readCanonical bs = case utf8Decode bs of
  Utf8Invalid off => NotCanonical (MkUnreadable NonCanonical [] ("ill-formed UTF-8 at byte " ++ show off))
  Utf8Text s =>
    let cs = unpack s in
    case strictValue (2 * length cs + 2) [] cs 0 of
      Refuse p m => NotCanonical (MkUnreadable NonCanonical p m)
      Took v [] _ => Canonical v
      Took _ _ o => NotCanonical (MkUnreadable NonCanonical [] ("text after the value at code point " ++ show o))

------------------------------------------------------------------------------
-- Reading values of a node
------------------------------------------------------------------------------

||| A member of an object by name.
export
member : String -> List (String, Json) -> Lookup Json
member _ [] = Missing
member k ((k', v) :: ms) = if k == k' then Found v else member k ms

