||| JSON as grizzle reads and writes it: objects, arrays, strings, integers and booleans (no null and no fraction:
||| docs/desc.md section 1), a strict reader, the one canonical writer, and paths into a value.
|||
||| A text is canonical when `printJson` of what `parseJson` read is the text itself: members sorted by the UTF-8
||| bytes of their names, strings escaped as ECMAScript's `JSON.stringify` escapes them, no whitespace.
module Grizzle.Json

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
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

||| Where in the input a reader stopped: a code point of the text, or a byte of UTF-8 that is not well-formed.
public export
data JsonOffset : Type where
  AtCodePoint : Nat -> JsonOffset
  AtByte : Nat -> JsonOffset

||| Why a text is not JSON of this format, and where.
public export
record JsonError where
  constructor MkJsonError
  offset : JsonOffset
  message : String

public export
data JsonParse : Type where
  Parsed : Json -> JsonParse
  NotJson : JsonError -> JsonParse

||| What the reader read: a value and the input after it with its offset, or an error.
data Reading : Type -> Type where
  Read : a -> List Char -> Nat -> Reading a
  Fail : JsonError -> Reading a

isJsonSpace : Char -> Bool
isJsonSpace c = if c == ' ' then True else if c == '\t' then True else if c == '\n' then True else c == '\r'

skipSpace : List Char -> Nat -> (List Char, Nat)
skipSpace (c :: cs) off = if isJsonSpace c then skipSpace cs (S off) else (c :: cs, off)
skipSpace [] off = ([], off)

fail : Nat -> String -> Reading a
fail off msg = Fail (MkJsonError (AtCodePoint off) msg)

isDigitChar : Char -> Bool
isDigitChar c = let n = ord c in if n >= 48 then n <= 57 else False

inRange : Int -> Int -> Int -> Bool
inRange lo hi n = if n >= lo then n <= hi else False

hexValue : Char -> Lookup Int
hexValue c =
  let n = ord c
   in if inRange 48 57 n then Found (n - 48)
      else if inRange 97 102 n then Found (n - 87)
      else if inRange 65 70 n then Found (n - 55)
      else Missing

hex4 : Char -> Char -> Char -> Char -> Lookup Int
hex4 a b c d = case (hexValue a, hexValue b, hexValue c, hexValue d) of
  (Found w, Found x, Found y, Found z) => Found (((w * 16 + x) * 16 + y) * 16 + z)
  _ => Missing

isSurrogate : Int -> Bool
isSurrogate = inRange 0xD800 0xDFFF

||| The rest of a string after its opening quote: its code points, and the input after the closing quote. Each match
||| consumes what it matched, so the recursion is structural.
readString : List Char -> Nat -> Reading String
readString input start = go input start []
  where
    go : List Char -> Nat -> List Char -> Reading String
    go [] off _ = fail off "unterminated string"
    go ('"' :: rest) off acc = Read (pack (reverse acc)) rest (S off)
    go ('\\' :: '"' :: r) off acc = go r (off + 2) ('"' :: acc)
    go ('\\' :: '\\' :: r) off acc = go r (off + 2) ('\\' :: acc)
    go ('\\' :: '/' :: r) off acc = go r (off + 2) ('/' :: acc)
    go ('\\' :: 'b' :: r) off acc = go r (off + 2) ('\b' :: acc)
    go ('\\' :: 'f' :: r) off acc = go r (off + 2) ('\f' :: acc)
    go ('\\' :: 'n' :: r) off acc = go r (off + 2) ('\n' :: acc)
    go ('\\' :: 'r' :: r) off acc = go r (off + 2) ('\r' :: acc)
    go ('\\' :: 't' :: r) off acc = go r (off + 2) ('\t' :: acc)
    go ('\\' :: 'u' :: a :: b :: c :: d :: r) off acc = case hex4 a b c d of
      Missing => fail off "invalid \\u escape"
      Found n =>
        if inRange 0xD800 0xDBFF n
          then case r of
            ('\\' :: 'u' :: e :: f :: g :: h :: r2) => case hex4 e f g h of
              Found m =>
                if inRange 0xDC00 0xDFFF m
                  then go r2 (off + 12) (chr (0x10000 + (n - 0xD800) * 0x400 + (m - 0xDC00)) :: acc)
                  else fail off "lone surrogate escape"
              Missing => fail off "lone surrogate escape"
            _ => fail off "lone surrogate escape"
          else if isSurrogate n then fail off "lone surrogate escape"
          else go r (off + 6) (chr n :: acc)
    go ('\\' :: _) off _ = fail off "invalid escape"
    go (c :: rest) off acc =
      if ord c < 0x20 then fail off "control character in string" else go rest (S off) (c :: acc)

||| An integer: an optional minus, then 0 or a nonzero digit and digits; no fraction, no exponent, no -0, within
||| the safe range (more than 16 digits are refused before any arithmetic).
readInteger : List Char -> Nat -> Reading Integer
readInteger input start =
  let (negative, afterSign, off1) = case input of
        ('-' :: r) => (True, r, S start)
        r => (False, r, start)
      (digits, rest) = spanDigits afterSign []
      off2 = off1 + length digits
   in case digits of
        [] => fail start "expected a value"
        ('0' :: _ :: _) => fail start "leading zero"
        _ => case rest of
          ('.' :: _) => fail off2 "fraction (only integers are admitted)"
          ('e' :: _) => fail off2 "exponent (only integers are admitted)"
          ('E' :: _) => fail off2 "exponent (only integers are admitted)"
          _ =>
            if length digits > 16 then fail start "integer outside the safe range"
            else
              let magnitude = digitsValue digits 0
               in if andB negative (magnitude == 0) then fail start "-0 is not an integer of the format"
                  else if magnitude > maxSafeInteger then fail start "integer outside the safe range"
                  else Read (if negative then negate magnitude else magnitude) rest off2
  where
    spanDigits : List Char -> List Char -> (List Char, List Char)
    spanDigits (c :: cs) acc = if isDigitChar c then spanDigits cs (c :: acc) else (reverse acc, c :: cs)
    spanDigits [] acc = (reverse acc, [])
    digitsValue : List Char -> Integer -> Integer
    digitsValue [] acc = acc
    digitsValue (c :: cs) acc = digitsValue cs (acc * 10 + cast (ord c - 48))

mutual
  ||| A value, after leading whitespace. The fuel bounds the calls on any path: each value, element and member
  ||| reads at least one code point, so twice the input's length suffices.
  readValue : Nat -> List Char -> Nat -> Reading Json
  readValue Z _ off = fail off "input nested too deeply"
  readValue (S f) input off0 =
    let (input', off) = skipSpace input off0 in
    case input' of
      [] => fail off "unexpected end of input"
      ('{' :: rest) => readObject f rest (S off) [] emptyMap
      ('[' :: rest) => readArray f rest (S off) []
      ('"' :: rest) => case readString rest (S off) of
        Read s r o => Read (JString s) r o
        Fail e => Fail e
      ('t' :: 'r' :: 'u' :: 'e' :: rest) => Read (JBool True) rest (off + 4)
      ('f' :: 'a' :: 'l' :: 's' :: 'e' :: rest) => Read (JBool False) rest (off + 5)
      ('n' :: 'u' :: 'l' :: 'l' :: _) => fail off "null is not a value of the format"
      cs => case readInteger cs off of
        Read n r o => Read (JInt n) r o
        Fail e => Fail e

  readArray : Nat -> List Char -> Nat -> List Json -> Reading Json
  readArray Z _ off _ = fail off "input nested too deeply"
  readArray (S f) input off0 acc =
    let (input', off) = skipSpace input off0 in
    case (input', acc) of
      (']' :: rest, []) => Read (JArray []) rest (S off)
      _ => case readValue f input' off of
        Fail e => Fail e
        Read v rest o => afterElement f v (skipSpace rest o) acc

  afterElement : Nat -> Json -> (List Char, Nat) -> List Json -> Reading Json
  afterElement f v ((',' :: r), o) acc = readArray f r (S o) (v :: acc)
  afterElement f v ((']' :: r), o) acc = Read (JArray (reverse (v :: acc))) r (S o)
  afterElement f v (_, o) acc = fail o "expected , or ]"

  readObject : Nat -> List Char -> Nat -> List (String, Json) -> TotalMap String () -> Reading Json
  readObject Z _ off _ _ = fail off "input nested too deeply"
  readObject (S f) input off0 acc names =
    let (input', off) = skipSpace input off0 in
    case (input', acc) of
      ('}' :: rest, []) => Read (JObject []) rest (S off)
      ('"' :: rest, _) => case readString rest (S off) of
        Fail e => Fail e
        Read k r o =>
          if memberMap k names then fail off ("duplicate member " ++ quoteJson k)
          else afterName f k (skipSpace r o) acc names
      _ => fail off "expected a member name"

  afterName : Nat -> String -> (List Char, Nat) -> List (String, Json) -> TotalMap String () -> Reading Json
  afterName f k ((':' :: r), o) acc names = case readValue f r (S o) of
    Fail e => Fail e
    Read v rest o2 => afterMember f k v (skipSpace rest o2) acc names
  afterName f k (_, o) acc names = fail o "expected :"

  afterMember : Nat -> String -> Json -> (List Char, Nat) -> List (String, Json) -> TotalMap String () -> Reading Json
  afterMember f k v ((',' :: r), o) acc names = readObject f r (S o) ((k, v) :: acc) (insertMap k () names)
  afterMember f k v (('}' :: r), o) acc names = Read (JObject (reverse ((k, v) :: acc))) r (S o)
  afterMember f k v (_, o) acc names = fail o "expected , or }"

||| Read one JSON value filling the whole of the code points (whitespace around it admitted).
parseChars : List Char -> JsonParse
parseChars cs =
  case readValue (2 * length cs + 2) cs 0 of
    Fail e => NotJson e
    Read v rest off => case skipSpace rest off of
      ([], _) => Parsed v
      (_, off2) => NotJson (MkJsonError (AtCodePoint off2) "text after the value")

||| Read one JSON value filling the whole text (whitespace around it admitted).
export
parseJson : String -> JsonParse
parseJson s = parseChars (unpack s)

||| Read one JSON value from UTF-8 bytes: ill-formed UTF-8 (at its byte offset) and a byte order mark are refused.
export
parseJsonUtf8 : Bytes -> JsonParse
parseJsonUtf8 bs = case utf8Decode bs of
  Utf8Invalid off => NotJson (MkJsonError (AtByte (cast off)) "ill-formed UTF-8")
  Utf8Text s => case unpack s of
    ('\xFEFF' :: _) => NotJson (MkJsonError (AtCodePoint 0) "byte order mark")
    cs => parseChars cs

||| The canonical text's UTF-8 bytes.
export
printJsonUtf8 : Json -> Bytes
printJsonUtf8 v = bytesFromUtf8 (printJson v)

------------------------------------------------------------------------------
-- Reading values of a node
------------------------------------------------------------------------------

||| A member of an object by name.
export
member : String -> List (String, Json) -> Lookup Json
member _ [] = Missing
member k ((k', v) :: ms) = if k == k' then Found v else member k ms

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
