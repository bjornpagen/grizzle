||| JSON as grizzle reads and writes it: objects, arrays, strings, integers and booleans (no null and no fraction:
||| docs/desc.md section 1), the one canonical reader, the one canonical writer, and paths into a value.
|||
||| A text is canonical when it is `printJson` of its value: members sorted by the UTF-8
||| bytes of their names, strings escaped as ECMAScript's `JSON.stringify` escapes them, no whitespace.
module Grizzle.Json

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.List.Lazy
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List.Lazy
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List.Lazy
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List.Lazy
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
hexDigit : Int -> Char
hexDigit n = if n < 10 then chr (n + 48) else chr (n + 87)

||| How JSON.stringify writes a code point inside a string: as itself, as a backslash and its letter, or as \u00xx.
||| The one table both the writer and the reader read.
public export
data Escape = AsItself | ShortEscape Char | UnicodeEscape

public export
stringifyEscape : Char -> Escape
stringifyEscape '"' = ShortEscape '"'
stringifyEscape '\\' = ShortEscape '\\'
stringifyEscape '\b' = ShortEscape 'b'
stringifyEscape '\t' = ShortEscape 't'
stringifyEscape '\n' = ShortEscape 'n'
stringifyEscape '\f' = ShortEscape 'f'
stringifyEscape '\r' = ShortEscape 'r'
stringifyEscape c = if ord c < 0x20 then UnicodeEscape else AsItself

||| The character a short escape's letter stands for: stringifyEscape's inverse on its short escapes.
shortEscaped : Char -> Lookup Char
shortEscaped '"' = Found '"'
shortEscaped '\\' = Found '\\'
shortEscaped 'b' = Found '\b'
shortEscaped 't' = Found '\t'
shortEscaped 'n' = Found '\n'
shortEscaped 'f' = Found '\f'
shortEscaped 'r' = Found '\r'
shortEscaped _ = Missing

-- Each short escape the writer makes reads back as its character.
shortReadsBack : Char -> Bool
shortReadsBack c = case stringifyEscape c of
  ShortEscape l => (case shortEscaped l of { Found d => d == c; Missing => False })
  _ => False

0 shortEscapesRoundTrip : andB (shortReadsBack '"') (andB (shortReadsBack '\\') (andB (shortReadsBack '\b')
                          (andB (shortReadsBack '\t') (andB (shortReadsBack '\n') (andB (shortReadsBack '\f')
                          (shortReadsBack '\r')))))) = True
shortEscapesRoundTrip = Refl

||| A code point as `JSON.stringify` writes it inside a string, pushed onto reversed output.
public export
escapeOnto : Char -> List Char -> List Char
escapeOnto c acc = case stringifyEscape c of
  AsItself => c :: acc
  ShortEscape l => l :: '\\' :: acc
  UnicodeEscape => let n = ord c in hexDigit (n `mod` 16) :: hexDigit (n `div` 16) :: '0' :: '0' :: 'u' :: '\\' :: acc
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

||| A string literal: quoted and escaped.
export
quoteJson : String -> String
quoteJson s = pack (reverse ('"' :: go (unpack s) ['"']))
  where
    go : List Char -> List Char -> List Char
    go [] acc = acc
    go (c :: cs) acc = go cs (escapeOnto c acc)

||| Two member names in canonical order: by code point, which is the order of their UTF-8 bytes, whatever order the
||| backend's own `String` comparison has.
export
compareNames : String -> String -> Ordering
compareNames a b = go (unpack a) (unpack b)
  where
    go : List Char -> List Char -> Ordering
    go [] [] = EQ
    go [] (_ :: _) = LT
    go (_ :: _) [] = GT
    go (x :: xs) (y :: ys) = case compare (ord x) (ord y) of
      EQ => go xs ys
      o => o

mutual
  ||| A value with every object's members sorted by name: one pass, each object sorted once.
  canonicalOrder : Json -> Json
  canonicalOrder (JObject ms) = JObject (sortBy (\a, b => compareNames (fst a) (fst b)) (orderMembers ms))
  canonicalOrder (JArray xs) = JArray (orderElements xs)
  canonicalOrder v = v

  orderMembers : List (String, Json) -> List (String, Json)
  orderMembers [] = []
  orderMembers ((k, x) :: rest) = (k, canonicalOrder x) :: orderMembers rest

  orderElements : List Json -> List Json
  orderElements [] = []
  orderElements (x :: rest) = canonicalOrder x :: orderElements rest

mutual
  ||| A value in canonical order, its text pieces pushed onto a reversed list: each piece is written once, and the
  ||| pieces are joined once.
  printOnto : Json -> List String -> List String
  printOnto (JString s) acc = quoteJson s :: acc
  printOnto (JInt n) acc = show n :: acc
  printOnto (JBool True) acc = "true" :: acc
  printOnto (JBool False) acc = "false" :: acc
  printOnto (JArray xs) acc = "]" :: elementsOnto xs ("[" :: acc)
  printOnto (JObject ms) acc = "}" :: membersOnto ms ("{" :: acc)

  elementsOnto : List Json -> List String -> List String
  elementsOnto [] a = a
  elementsOnto [x] a = printOnto x a
  elementsOnto (x :: rest) a = elementsOnto rest ("," :: printOnto x a)

  membersOnto : List (String, Json) -> List String -> List String
  membersOnto [] a = a
  membersOnto [(k, x)] a = printOnto x (":" :: quoteJson k :: a)
  membersOnto ((k, x) :: rest) a = membersOnto rest ("," :: printOnto x (":" :: quoteJson k :: a))

||| The canonical text: members sorted by name, no whitespace. An object's member names must be distinct (the reader
||| refuses duplicates, and every writer builds objects of distinct names).
export
printJson : Json -> String
printJson v = fastConcat (reverse (printOnto (canonicalOrder v) []))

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
||| Why a text is not the canonical text of a value, at a code point: one arm per rule of the canonical form.
public export
data JsonSyntax : Type where
  UnterminatedString : JsonSyntax
  StringNotNfc : JsonSyntax
  EscapedNul : JsonSyntax
  ShortEscapeWrittenLong : JsonSyntax
  EscapedSurrogate : JsonSyntax
  EscapedPrintable : JsonSyntax
  MalformedUnicodeEscape : JsonSyntax
  UnknownEscape : JsonSyntax
  UnescapedCharacter : JsonSyntax
  Fraction : JsonSyntax
  Exponent : JsonSyntax
  NegativeZero : JsonSyntax
  OutsideSafeRange : JsonSyntax
  LeadingZero : JsonSyntax
  NotAValue : JsonSyntax
  EndWhereValueDue : JsonSyntax
  NestedTooDeeply : JsonSyntax
  CommaBeforeBracket : JsonSyntax
  WhitespaceInArray : JsonSyntax
  NotCommaOrBracket : JsonSyntax
  EndInsideArray : JsonSyntax
  MemberOutOfOrder : JsonSyntax
  NotCommaOrBrace : JsonSyntax
  NotColon : JsonSyntax
  NotMemberName : JsonSyntax
  TextAfterValue : JsonSyntax

||| Why bytes are not one canonical JSON text: ill-formed UTF-8 at a byte, or a rule broken at a code point.
public export
data JsonFault : Type where
  IllFormedUtf8 : (byte : Nat) -> JsonFault
  NotCanonicalAt : JsonSyntax -> (codePoint : Nat) -> JsonFault

syntaxText : JsonSyntax -> String
syntaxText UnterminatedString = "unterminated string"
syntaxText StringNotNfc = "a string not in Normalization Form C"
syntaxText EscapedNul = "NUL, which no text of PostgreSQL's holds"
syntaxText ShortEscapeWrittenLong = "an escape JSON.stringify writes short"
syntaxText EscapedSurrogate = "a \\u escape of a surrogate, which is no character"
syntaxText EscapedPrintable = "an escape of a character JSON.stringify writes as itself"
syntaxText MalformedUnicodeEscape = "a \\u escape not of four lowercase hexadecimal digits"
syntaxText UnknownEscape = "an escape JSON.stringify does not write"
syntaxText UnescapedCharacter = "a character JSON.stringify escapes"
syntaxText Fraction = "a fraction (only integers are admitted)"
syntaxText Exponent = "an exponent (only integers are admitted)"
syntaxText NegativeZero = "-0"
syntaxText OutsideSafeRange = "an integer outside the safe range"
syntaxText LeadingZero = "a leading zero"
syntaxText NotAValue = "not a value of the format"
syntaxText EndWhereValueDue = "the end of the input where a value is due"
syntaxText NestedTooDeeply = "nested too deeply"
syntaxText CommaBeforeBracket = "a comma before ] (an element is due)"
syntaxText WhitespaceInArray = "whitespace (not canonical)"
syntaxText NotCommaOrBracket = "not , or ] after an element (whitespace is not canonical)"
syntaxText EndInsideArray = "the end of the input inside an array"
syntaxText MemberOutOfOrder = "a member out of order or repeated (names ascend by their UTF-8 bytes)"
syntaxText NotCommaOrBrace = "not , or } after a member (whitespace is not canonical)"
syntaxText NotColon = "not : after a member name"
syntaxText NotMemberName = "not a member name"
syntaxText TextAfterValue = "text after the value"

||| A fault as the engine reports it.
export
jsonFaultText : JsonFault -> String
jsonFaultText (IllFormedUtf8 b) = "ill-formed UTF-8 at byte " ++ show b
jsonFaultText (NotCanonicalAt s cp) = syntaxText s ++ " at code point " ++ show cp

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
||| What a canonical read found: the value, or the first node that is not canonical (its path, in text order) and why.
public export
data CanonicalRead : Type where
  Canonical : Json -> CanonicalRead
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotCanonical : Unreadable -> CanonicalRead
=======
  NotCanonical : JsonPath -> JsonFault -> CanonicalRead
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotCanonical : JsonPath -> JsonFault -> CanonicalRead
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotCanonical : JsonPath -> JsonFault -> CanonicalRead
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotCanonical : JsonPath -> JsonFault -> CanonicalRead
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a canonical reader read: a value and the input after it with its offset, or the offending path and why. The
||| path is kept reversed while reading (a segment is pushed in O(1)) and turned once, when a refusal is made.
data Strict : Type -> Type where
  Took : a -> List Char -> Nat -> Strict a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Refuse : JsonPath -> JsonFault -> Strict a

refuseAt : List JsonSegment -> Nat -> JsonSyntax -> Strict a
refuseAt revPath off s = Refuse (reverse revPath) (NotCanonicalAt s off)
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

lowerHex : Char -> Lookup Int
lowerHex c = let n = ord c in
  if inRange 48 57 n then Found (n - 48) else if inRange 97 102 n then Found (n - 87) else Missing

||| A string exactly as JSON.stringify writes it, and NFC.
strictString : List JsonSegment -> List Char -> Nat -> Strict String
strictString revPath input start = go input start []
  where
    go : List Char -> Nat -> List Char -> Strict String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go [] off _ = refuseAt revPath off UnterminatedString
    go ('"' :: rest) off acc =
      let s = pack (reverse acc) in
      if isNfc s then Took s rest (S off) else refuseAt revPath start StringNotNfc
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
    go ('\\' :: 'u' :: w :: x :: y :: z :: rest) off acc = case (lowerHex w, lowerHex x, lowerHex y, lowerHex z) of
      (Found a, Found b, Found c, Found d) =>
        let n = ((a * 16 + b) * 16 + c) * 16 + d in
        -- decided on the number: a surrogate is no character, and JSON.stringify writes every other as itself
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        if n == 0 then refuseAt revPath off EscapedNul
        else if orB (n == 0x22) (n == 0x5C) then refuseAt revPath off ShortEscapeWrittenLong
        else if inRange 0xD800 0xDFFF n then refuseAt revPath off EscapedSurrogate
        else if n >= 0x20 then refuseAt revPath off EscapedPrintable
        else case stringifyEscape (chr n) of
          UnicodeEscape => go rest (off + 6) (chr n :: acc)
          _ => refuseAt revPath off ShortEscapeWrittenLong
      _ => refuseAt revPath off MalformedUnicodeEscape
    go ('\\' :: l :: rest) off acc = case shortEscaped l of
      Found c => go rest (off + 2) (c :: acc)
      Missing => refuseAt revPath off UnknownEscape
    go ('\\' :: []) off _ = refuseAt revPath off UnknownEscape
    go (c :: rest) off acc = case stringifyEscape c of
      AsItself => go rest (S off) (c :: acc)
      _ => refuseAt revPath off UnescapedCharacter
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

||| An integer in canonical form: an optional minus, then 0 or a nonzero digit and at most 15 more, read as it is
||| scanned (a 17th digit is refused unread); not -0; within the safe range; no fraction or exponent after it.
strictInteger : List JsonSegment -> List Char -> Nat -> Strict Integer
strictInteger revPath input start = case input of
  ('-' :: r) => digits True r (S start)
  r => digits False r start
  where
    finish : Bool -> Integer -> List Char -> Nat -> Strict Integer
    finish negative magnitude rest off = case rest of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      ('.' :: _) => refuseAt revPath off "a fraction (only integers are admitted)"
      ('e' :: _) => refuseAt revPath off "an exponent (only integers are admitted)"
      ('E' :: _) => refuseAt revPath off "an exponent (only integers are admitted)"
      _ =>
        if andB negative (magnitude == 0) then refuseAt revPath start "-0"
        else if magnitude > maxSafeInteger then refuseAt revPath start "an integer outside the safe range"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ('.' :: _) => refuseAt revPath off Fraction
      ('e' :: _) => refuseAt revPath off Exponent
      ('E' :: _) => refuseAt revPath off Exponent
      _ =>
        if andB negative (magnitude == 0) then refuseAt revPath start NegativeZero
        else if magnitude > maxSafeInteger then refuseAt revPath start OutsideSafeRange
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
        else Took (if negative then negate magnitude else magnitude) rest off
    more : Bool -> Nat -> Integer -> List Char -> Nat -> Strict Integer
    more negative count magnitude (c :: cs) off =
      if isDigitChar c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        then (if count >= 16 then refuseAt revPath start "an integer outside the safe range"
=======
        then (if count >= 16 then refuseAt revPath start OutsideSafeRange
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        then (if count >= 16 then refuseAt revPath start OutsideSafeRange
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        then (if count >= 16 then refuseAt revPath start OutsideSafeRange
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        then (if count >= 16 then refuseAt revPath start OutsideSafeRange
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              else more negative (S count) (magnitude * 10 + cast (ord c - 48)) cs (S off))
        else finish negative magnitude (c :: cs) off
    more negative _ magnitude [] off = finish negative magnitude [] off
    digits : Bool -> List Char -> Nat -> Strict Integer
    digits negative ('0' :: rest) off = case rest of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      (c :: _) => if isDigitChar c then refuseAt revPath start "a leading zero" else finish negative 0 rest (S off)
      [] => finish negative 0 rest (S off)
    digits negative (c :: rest) off =
      if isDigitChar c then more negative 1 (cast (ord c - 48)) rest (S off)
      else refuseAt revPath start "not a value of the format"
    digits _ [] off = refuseAt revPath off "the end of the input where a value is due"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (c :: _) => if isDigitChar c then refuseAt revPath start LeadingZero else finish negative 0 rest (S off)
      [] => finish negative 0 rest (S off)
    digits negative (c :: rest) off =
      if isDigitChar c then more negative 1 (cast (ord c - 48)) rest (S off)
      else refuseAt revPath start NotAValue
    digits _ [] off = refuseAt revPath off EndWhereValueDue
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

||| Whether a character may continue a bare word (so `true0` or `falsehood` is no boolean).
wordChar : Char -> Bool
wordChar c = if isIdentPart c then True else c == '-'

mutual
  ||| A value with nothing around it. The fuel bounds the calls on any path: every second call consumes a code point.
  strictValue : Nat -> List JsonSegment -> List Char -> Nat -> Strict Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strictValue Z revPath _ off = refuseAt revPath off "nested too deeply"
  strictValue (S f) revPath input off = case input of
    [] => refuseAt revPath off "the end of the input where a value is due"
=======
  strictValue Z revPath _ off = refuseAt revPath off NestedTooDeeply
  strictValue (S f) revPath input off = case input of
    [] => refuseAt revPath off EndWhereValueDue
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strictValue Z revPath _ off = refuseAt revPath off NestedTooDeeply
  strictValue (S f) revPath input off = case input of
    [] => refuseAt revPath off EndWhereValueDue
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strictValue Z revPath _ off = refuseAt revPath off NestedTooDeeply
  strictValue (S f) revPath input off = case input of
    [] => refuseAt revPath off EndWhereValueDue
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strictValue Z revPath _ off = refuseAt revPath off NestedTooDeeply
  strictValue (S f) revPath input off = case input of
    [] => refuseAt revPath off EndWhereValueDue
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (c :: _) => if wordChar c then refuseAt revPath off "not a value of the format" else Took (JBool b) rest o
        [] => Took (JBool b) rest o

  strictElements : Nat -> List JsonSegment -> List Char -> Nat -> List Json -> Nat -> Strict Json
  strictElements Z revPath _ off _ _ = refuseAt revPath off "nested too deeply"
  strictElements (S f) revPath input off acc i = case input of
    (']' :: _) => refuseAt revPath off "a comma before ] (an element is due)"
    (c :: _) =>
      if isJsonWhitespace c then refuseAt revPath off "whitespace (not canonical)"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (c :: _) => if wordChar c then refuseAt revPath off NotAValue else Took (JBool b) rest o
        [] => Took (JBool b) rest o

  strictElements : Nat -> List JsonSegment -> List Char -> Nat -> List Json -> Nat -> Strict Json
  strictElements Z revPath _ off _ _ = refuseAt revPath off NestedTooDeeply
  strictElements (S f) revPath input off acc i = case input of
    (']' :: _) => refuseAt revPath off CommaBeforeBracket
    (c :: _) =>
      if isJsonWhitespace c then refuseAt revPath off WhitespaceInArray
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
      else case strictValue f (AtIndex i :: revPath) input off of
        Refuse p m => Refuse p m
        Took v (',' :: r) o => strictElements f revPath r (S o) (v :: acc) (S i)
        Took v (']' :: r) o => Took (JArray (reverse (v :: acc))) r (S o)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        Took _ _ o => refuseAt revPath o "not , or ] after an element (whitespace is not canonical)"
    [] => refuseAt revPath off "the end of the input inside an array"
=======
        Took _ _ o => refuseAt revPath o NotCommaOrBracket
    [] => refuseAt revPath off EndInsideArray
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        Took _ _ o => refuseAt revPath o NotCommaOrBracket
    [] => refuseAt revPath off EndInsideArray
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        Took _ _ o => refuseAt revPath o NotCommaOrBracket
    [] => refuseAt revPath off EndInsideArray
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Took _ _ o => refuseAt revPath o NotCommaOrBracket
    [] => refuseAt revPath off EndInsideArray
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  ||| Members, each name strictly after the one before it (the head of the members read) in code point order, so
  ||| sorted and distinct; the order is checked before anything after the name.
  strictMembers : Nat -> List JsonSegment -> List Char -> Nat -> List (String, Json) -> Strict Json
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  strictMembers Z revPath _ off _ = refuseAt revPath off "nested too deeply"
=======
  strictMembers Z revPath _ off _ = refuseAt revPath off NestedTooDeeply
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  strictMembers Z revPath _ off _ = refuseAt revPath off NestedTooDeeply
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  strictMembers Z revPath _ off _ = refuseAt revPath off NestedTooDeeply
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  strictMembers Z revPath _ off _ = refuseAt revPath off NestedTooDeeply
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  strictMembers (S f) revPath ('"' :: input) off acc = case strictString revPath input (S off) of
    Refuse p m => Refuse p m
    Took k rest o =>
      if (case acc of { ((p, _) :: _) => compareNames k p /= GT; [] => False })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        then refuseAt (AtKey k :: revPath) off "a member out of order or repeated (names ascend by their UTF-8 bytes)"
=======
        then refuseAt (AtKey k :: revPath) off MemberOutOfOrder
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        then refuseAt (AtKey k :: revPath) off MemberOutOfOrder
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        then refuseAt (AtKey k :: revPath) off MemberOutOfOrder
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        then refuseAt (AtKey k :: revPath) off MemberOutOfOrder
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        else case rest of
          (':' :: r) => case strictValue f (AtKey k :: revPath) r (S o) of
            Refuse p m => Refuse p m
            Took v (',' :: r2) o2 => strictMembers f revPath r2 (S o2) ((k, v) :: acc)
            Took v ('}' :: r2) o2 => Took (JObject (reverse ((k, v) :: acc))) r2 (S o2)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            Took _ _ o2 => refuseAt revPath o2 "not , or } after a member (whitespace is not canonical)"
          _ => refuseAt (AtKey k :: revPath) o "not : after a member name"
  strictMembers (S f) revPath _ off _ = refuseAt revPath off "not a member name"
=======
            Took _ _ o2 => refuseAt revPath o2 NotCommaOrBrace
          _ => refuseAt (AtKey k :: revPath) o NotColon
  strictMembers (S f) revPath _ off _ = refuseAt revPath off NotMemberName
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
            Took _ _ o2 => refuseAt revPath o2 NotCommaOrBrace
          _ => refuseAt (AtKey k :: revPath) o NotColon
  strictMembers (S f) revPath _ off _ = refuseAt revPath off NotMemberName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            Took _ _ o2 => refuseAt revPath o2 NotCommaOrBrace
          _ => refuseAt (AtKey k :: revPath) o NotColon
  strictMembers (S f) revPath _ off _ = refuseAt revPath off NotMemberName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            Took _ _ o2 => refuseAt revPath o2 NotCommaOrBrace
          _ => refuseAt (AtKey k :: revPath) o NotColon
  strictMembers (S f) revPath _ off _ = refuseAt revPath off NotMemberName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Read the canonical text of one JSON value from UTF-8 bytes, in one pass over its code points: every character
||| where canonical JSON has it, member names ascending, strings NFC; refused at the first node that is not, by its
||| path in text order. Ill-formed UTF-8 is refused first, at the root, naming its byte.
export
readCanonical : Bytes -> CanonicalRead
readCanonical bs = case utf8Decode bs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Utf8Invalid off => NotCanonical (MkUnreadable NonCanonical [] ("ill-formed UTF-8 at byte " ++ show off))
  Utf8Text s =>
    let cs = unpack s in
    case strictValue (2 * length cs + 2) [] cs 0 of
      Refuse p m => NotCanonical (MkUnreadable NonCanonical p m)
      Took v [] _ => Canonical v
      Took _ _ o => NotCanonical (MkUnreadable NonCanonical [] ("text after the value at code point " ++ show o))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Utf8Invalid off => NotCanonical [] (IllFormedUtf8 off)
  Utf8Text s =>
    let cs = unpack s in
    case strictValue (2 * length cs + 2) [] cs 0 of
      Refuse p f => NotCanonical p f
      Took v [] _ => Canonical v
      Took _ _ o => NotCanonical [] (NotCanonicalAt TextAfterValue o)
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

------------------------------------------------------------------------------
-- Reading values of a node
------------------------------------------------------------------------------

||| A member of an object by name.
export
member : String -> List (String, Json) -> Lookup Json
member _ [] = Missing
member k ((k', v) :: ms) = if k == k' then Found v else member k ms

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

------------------------------------------------------------------------------------------------------------------------
-- Comparing canonical texts without printing them
------------------------------------------------------------------------------------------------------------------------

||| A string literal's characters, quoted and escaped as quoteJson writes them, produced as they are read.
public export
quotedChars : List Char -> LazyList Char
quotedChars [] = ['"']
quotedChars (c :: cs) = fromList (reverse (escapeOnto c [])) ++ quotedChars cs

mutual
  ||| A value's canonical text, its characters produced only as far as they are read: printJson's text for a value whose
  ||| objects hold their members in canonical order, as every writer builds them and the canonical reader reads them.
  public export
  canonicalChars : Json -> LazyList Char
  canonicalChars (JString s) = '"' :: quotedChars (unpack s)
  canonicalChars (JInt n) = fromList (unpack (show n))
  canonicalChars (JBool True) = fromList (unpack "true")
  canonicalChars (JBool False) = fromList (unpack "false")
  canonicalChars (JArray []) = ['[', ']']
  canonicalChars (JArray (x :: xs)) = '[' :: (canonicalChars x ++ elementChars xs)
  canonicalChars (JObject []) = ['{', '}']
  canonicalChars (JObject ((k, v) :: ms)) = '{' :: memberChars unpack k v ms

  public export
  elementChars : List Json -> LazyList Char
  elementChars [] = [']']
  elementChars (x :: xs) = ',' :: (canonicalChars x ++ elementChars xs)

  ||| A member and the members after it; `chars` spells a member name (generic, so the members' own type is the
  ||| object's).
  public export
  memberChars : (n -> List Char) -> n -> Json -> List (n, Json) -> LazyList Char
  memberChars chars k v ms = '"' :: (quotedChars (chars k) ++ (':' :: (canonicalChars v ++ restChars chars ms)))

  public export
  restChars : (n -> List Char) -> List (n, Json) -> LazyList Char
  restChars _ [] = ['}']
  restChars chars ((k, v) :: ms) = ',' :: memberChars chars k v ms

||| Two code point sequences in code point order (compareNames' order), read only as far as they differ.
public export
compareChars : LazyList Char -> LazyList Char -> Ordering
compareChars [] [] = EQ
compareChars [] (_ :: _) = LT
compareChars (_ :: _) [] = GT
compareChars (x :: xs) (y :: ys) = case compare (ord x) (ord y) of
  EQ => compareChars xs ys
  o => o

||| Two values in the order of their canonical texts' bytes (UTF-8 byte order is code point order), read only as far
||| as the texts differ: no text is printed, so ordering a set costs its comparisons' common prefixes, never a print of
||| every element per enclosing set.
export
compareCanonical : Json -> Json -> Ordering
compareCanonical a b = compareChars (canonicalChars a) (canonicalChars b)

------------------------------------------------------------------------------------------------------------------------
-- A set's order
------------------------------------------------------------------------------------------------------------------------

||| Where a set stands: at its first element, or after this element (the schema description orders its sets by their elements' canonical
||| texts, compared without printing them: compareCanonical).
public export
data SetPlace = AtFirst | AfterNode Json

||| Whether elements follow on from `prev` each strictly after the one before it: the reader's check of a set, and
||| the writer's test that a set is already in its one order.
public export
ascendingFrom : SetPlace -> List Json -> Bool
ascendingFrom _ [] = True
ascendingFrom AtFirst (j :: js) = ascendingFrom (AfterNode j) js
ascendingFrom (AfterNode p) (j :: js) = case compareCanonical p j of
  LT => ascendingFrom (AfterNode j) js
  _ => False


------------------------------------------------------------------------------------------------------------------------
-- Keys: a set ordered by its elements' names
------------------------------------------------------------------------------------------------------------------------

||| A string literal's characters after its opening quote, escaped as quoteJson writes them (escapeOnto), and its
||| closing quote: quotedChars' characters, held.
public export
escapedChars : List Char -> List Char
escapedChars [] = ['"']
escapedChars (c :: cs) = reverse (escapeOnto c []) ++ escapedChars cs

||| A text's key, from its code points: its canonical text as a JSON string literal, quoted and escaped as
||| JSON.stringify writes it. A string's canonical text is its key, and a member's value written there begins with it, so
||| two texts whose keys differ before either ends are in their keys' order wherever they stand alike.
public export
keyOf : List Char -> List Char
keyOf cs = '"' :: escapedChars cs

||| Two keys in the order of their first differing code point; EQ when they share every code point the shorter holds
||| (one a prefix of the other, which no two distinct texts' keys are: each ends at its closing quote, which every
||| escape of a character before it holds only after a backslash).
public export
keyOrder : List Char -> List Char -> Ordering
keyOrder (x :: xs) (y :: ys) = case compare (ord x) (ord y) of
  EQ => keyOrder xs ys
  o => o
keyOrder _ _ = EQ

||| Keys strictly ascending, each differing from the next before either ends: no two equal, and a set of nodes each led
||| by a text of these keys (an attribute by its name) is in its one order (keyedAscending).
public export
keysAscend : List (List Char) -> Bool
keysAscend (a :: rest@(b :: _)) = case keyOrder a b of
  LT => keysAscend rest
  _ => False
keysAscend _ = True

0 appendFromList : (xs : List Char) -> (l, r : LazyList Char) -> (fromList xs ++ l) ++ r = fromList xs ++ (l ++ r)
appendFromList [] l r = Refl
appendFromList (x :: xs) l r = cong (x ::) (appendFromList xs l r)

0 fromListAppend : (xs, ys : List Char) -> (r : LazyList Char) -> fromList (xs ++ ys) ++ r = fromList xs ++ (fromList ys ++ r)
fromListAppend [] ys r = Refl
fromListAppend (x :: xs) ys r = cong (x ::) (fromListAppend xs ys r)

||| A string literal's characters, produced as read, are its escaped characters, held.
0 quotedIs : (cs : List Char) -> (r : LazyList Char) -> quotedChars cs ++ r = fromList (escapedChars cs) ++ r
quotedIs [] r = Refl
quotedIs (c :: cs) r =
  trans (appendFromList (reverse (escapeOnto c [])) (quotedChars cs) r)
        (trans (cong (fromList (reverse (escapeOnto c [])) ++) (quotedIs cs r))
               (sym (fromListAppend (reverse (escapeOnto c [])) (escapedChars cs) r)))

||| Keys that differ before either ends compare so, whatever follows each.
0 keyOrderAppended : (xs, ys : List Char) -> (r1, r2 : LazyList Char) -> keyOrder xs ys = LT
                  -> compareChars (fromList xs ++ r1) (fromList ys ++ r2) = LT
keyOrderAppended [] _ _ _ Refl impossible
keyOrderAppended (x :: xs) [] _ _ Refl impossible
keyOrderAppended (x :: xs) (y :: ys) r1 r2 prf with (compare (ord x) (ord y))
  keyOrderAppended (x :: xs) (y :: ys) r1 r2 prf | LT = Refl
  keyOrderAppended (x :: xs) (y :: ys) r1 r2 prf | EQ = keyOrderAppended xs ys r1 r2 prf
  keyOrderAppended (x :: xs) (y :: ys) r1 r2 Refl | GT impossible

0 fromListSplit : (xs, ys : List Char) -> Data.List.Lazy.fromList (xs ++ ys) = Data.List.Lazy.fromList xs ++ Data.List.Lazy.fromList ys
fromListSplit [] ys = Refl
fromListSplit (x :: xs) ys = cong (x ::) (fromListSplit xs ys)

||| A string literal's characters, produced as read, are its escaped characters, held.
0 quotedAlone : (cs : List Char) -> quotedChars cs = Data.List.Lazy.fromList (escapedChars cs)
quotedAlone [] = Refl
quotedAlone (c :: cs) =
  trans (cong (Data.List.Lazy.fromList (reverse (escapeOnto c [])) ++) (quotedAlone cs))
        (sym (fromListSplit (reverse (escapeOnto c [])) (escapedChars cs)))

||| Keys that differ before either ends compare so as texts.
0 keyOrderLess : (xs, ys : List Char) -> keyOrder xs ys = LT -> compareChars (Data.List.Lazy.fromList xs) (Data.List.Lazy.fromList ys) = LT
keyOrderLess [] _ Refl impossible
keyOrderLess (x :: xs) [] Refl impossible
keyOrderLess (x :: xs) (y :: ys) prf with (compare (ord x) (ord y))
  keyOrderLess (x :: xs) (y :: ys) prf | LT = Refl
  keyOrderLess (x :: xs) (y :: ys) prf | EQ = keyOrderLess xs ys prf
  keyOrderLess (x :: xs) (y :: ys) Refl | GT impossible

||| Two strings before one another by their keys are so as canonical texts.
export
0 textsCompare : keyOrder (keyOf (unpack a)) (keyOf (unpack b)) = LT -> compareCanonical (JString a) (JString b) = LT
textsCompare {a} {b} prf =
  the (compareChars ('"' :: quotedChars (unpack a)) ('"' :: quotedChars (unpack b)) = LT)
    (rewrite quotedAlone (unpack a) in rewrite quotedAlone (unpack b) in keyOrderLess (keyOf (unpack a)) (keyOf (unpack b)) prf)

||| Two objects whose first member is `name`, its values strings before one another by their keys, are so as canonical
||| texts, whatever members follow: distinct names compare as their keys inside canonical text, so a heading's
||| attributes are ordered as their names' keys.
export
0 namedCompare : keyOrder (keyOf (unpack a)) (keyOf (unpack b)) = LT
              -> compareCanonical (JObject (("name", JString a) :: ma)) (JObject (("name", JString b) :: mb)) = LT
namedCompare {a} {b} {ma} {mb} prf =
  the (compareChars ('"' :: (quotedChars (unpack a) ++ restChars unpack ma)) ('"' :: (quotedChars (unpack b) ++ restChars unpack mb)) = LT)
    (rewrite quotedIs (unpack a) (restChars unpack ma) in rewrite quotedIs (unpack b) (restChars unpack mb) in
     keyOrderAppended (keyOf (unpack a)) (keyOf (unpack b)) (restChars unpack ma) (restChars unpack mb) prf)

||| Elements whose texts ascend by their keys, each pair ordered as its texts' keys are, written in that order make a set
||| in its one order.
export
0 keyedAscending : (f : a -> Json) -> (k : a -> List Char) -> ((x, y : a) -> keyOrder (k x) (k y) = LT -> compareCanonical (f x) (f y) = LT)
                -> (xs : List a) -> keysAscend (map k xs) = True -> ascendingFrom AtFirst (map f xs) = True
keyedAscending f k ord [] _ = Refl
keyedAscending f k ord (x :: xs) prf = after x xs prf
  where
    after : (x : a) -> (ys : List a) -> keysAscend (map k (x :: ys)) = True -> ascendingFrom (AfterNode (f x)) (map f ys) = True
    after x [] _ = Refl
    after x (y :: ys) prf with (keyOrder (k x) (k y)) proof e
      after x (y :: ys) prf | LT = rewrite ord x y e in after y ys prf
      after x (y :: ys) Refl | EQ impossible
      after x (y :: ys) Refl | GT impossible

||| Keys ascending: the first two in order.
export
0 ascendHead : (a, b : List Char) -> (rest : List (List Char)) -> keysAscend (a :: b :: rest) = True -> keyOrder a b = LT
ascendHead a b rest prf with (keyOrder a b)
  ascendHead a b rest prf | LT = Refl
  ascendHead a b rest Refl | EQ impossible
  ascendHead a b rest Refl | GT impossible

||| Keys ascending: so after the first.
export
0 ascendTail : (a, b : List Char) -> (rest : List (List Char)) -> keysAscend (a :: b :: rest) = True -> keysAscend (b :: rest) = True
ascendTail a b rest prf with (keyOrder a b)
  ascendTail a b rest prf | LT = prf
  ascendTail a b rest Refl | EQ impossible
  ascendTail a b rest Refl | GT impossible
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
