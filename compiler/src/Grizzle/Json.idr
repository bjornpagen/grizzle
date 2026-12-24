||| JSON as grizzle reads and writes it: objects, arrays, strings, integers and booleans (no null and no fraction:
||| docs/desc.md section 1), the one canonical reader, the one canonical writer, and paths into a value.
|||
||| A text is canonical when it is `printJson` of its value: members sorted by the UTF-8
||| bytes of their names, strings escaped as ECMAScript's `JSON.stringify` escapes them, no whitespace.
module Grizzle.Json

import Data.Buffer
import Data.List
import Data.List.Lazy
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

||| A key and its value in a JSON object. The canonical writer orders these by the key's UTF-8 bytes.
public export
JsonMember : Type
JsonMember = (String, Json)

||| The largest integer the reader admits: 2^53 - 1.
export
maxSafeInteger : Integer
maxSafeInteger = 9007199254740991

------------------------------------------------------------------------------
-- Writing
------------------------------------------------------------------------------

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

Chunks : Type
Chunks = List String

%foreign "scheme:(lambda (s pos lim) (let ((end (fxmin lim (string-length s)))) (let loop ((i (fxmax pos 0))) (if (fx>= i end) i (let ((c (char->integer (string-ref s i)))) (if (and (fx>= c #x20) (not (fx= c #x22)) (not (fx= c #x5C))) (loop (fx+ i 1)) i))))))"
scanJsonSafeStr : String -> Int -> Int -> Int

%foreign "scheme:(lambda (bv off len) (let ((blen (bytevector-length bv))) (if (or (fx< off 0) (fx<= len 0) (fx> off blen) (fx> len (fx- blen off))) \"\" (let ((s (make-string len))) (let loop ((i 0)) (if (fx>= i len) s (let ((b (bytevector-u8-ref bv (fx+ off i)))) (if (fx< b 128) (begin (string-set! s i (integer->char b)) (loop (fx+ i 1))) (let ((tmp (make-bytevector len))) (bytevector-copy! bv off tmp 0 len) (utf8->string tmp))))))))))"
bvSliceUtf8 : Buffer -> Int -> Int -> String

%foreign "scheme:string->utf8"
utf8Bv : String -> Buffer

%foreign "scheme:bytevector-length"
bvLen : Buffer -> Int

escapeStr : Char -> String
escapeStr '"' = "\\\""
escapeStr '\\' = "\\\\"
escapeStr '\b' = "\\b"
escapeStr '\t' = "\\t"
escapeStr '\n' = "\\n"
escapeStr '\f' = "\\f"
escapeStr '\r' = "\\r"
escapeStr c =
  let n = ord c in
  pack ['\\', 'u', '0', '0', hexDigit (n `div` 16), hexDigit (n `mod` 16)]

||| Push a quoted, escaped string literal's slices onto reversed output without unpacking to `List Char`.
quoteJsonOnto : String -> Chunks -> Chunks
quoteJsonOnto s acc0 =
  let n = prim__strLength s in
  if n == 0 then "\"" :: "\"" :: acc0
  else go (cast {to = Nat} n) n 0 0 ("\"" :: acc0)
  where
    go : Nat -> Int -> Int -> Int -> Chunks -> Chunks
    go Z n _ runStart acc =
      if runStart == 0 then "\"" :: s :: acc
      else if runStart < n then "\"" :: prim__strSubstr runStart (n - runStart) s :: acc
      else "\"" :: acc
    go (S f) n i runStart acc =
      let p = scanJsonSafeStr s i n in
      if p >= n then
        if runStart == 0 then "\"" :: s :: acc
        else if runStart < n then "\"" :: prim__strSubstr runStart (n - runStart) s :: acc
        else "\"" :: acc
      else
        let c = strCharAt s p
            acc1 = if p > runStart then prim__strSubstr runStart (p - runStart) s :: acc else acc in
        go f n (p + 1) (p + 1) (escapeStr c :: acc1)

||| A string literal: quoted and escaped.
export
quoteJson : String -> String
quoteJson s = fastConcat (reverse (quoteJsonOnto s []))

||| Two member names in canonical order: by code point, which is the order of their UTF-8 bytes, whatever order the
||| backend's own `String` comparison has.
export
compareNames : String -> String -> Ordering
compareNames a b =
  let la = prim__strLength a
      lb = prim__strLength b
      lim = if la < lb then la else lb
   in go (cast {to = Nat} lim) 0 la lb
  where
    go : Nat -> Int -> Int -> Int -> Ordering
    go Z _ la lb = compare la lb
    go (S f) i la lb =
      let ca = ord (strCharAt a i)
          cb = ord (strCharAt b i)
       in if ca < cb then LT
          else if ca > cb then GT
          else go f (i + 1) la lb

isSortedMembers : List JsonMember -> Bool
isSortedMembers ((k1, _) :: rest@((k2, _) :: _)) =
  case compareNames k1 k2 of
    GT => False
    _ => isSortedMembers rest
isSortedMembers _ = True

mutual
  ||| A value with every object's members sorted by name: one pass, each object sorted once.
  canonicalOrder : Json -> Json
  canonicalOrder (JObject ms) =
    let ordered = orderMembers ms in
    JObject (if isSortedMembers ordered then ordered else sortBy (\a, b => compareNames (fst a) (fst b)) ordered)
  canonicalOrder (JArray xs) = JArray (orderElements xs)
  canonicalOrder v = v

  orderMembers : List JsonMember -> List JsonMember
  orderMembers [] = []
  orderMembers ((k, x) :: rest) = (k, canonicalOrder x) :: orderMembers rest

  orderElements : List Json -> List Json
  orderElements [] = []
  orderElements (x :: rest) = canonicalOrder x :: orderElements rest

record RenderedMember where
  constructor MkRendered
  rKey : String
  rVal : Chunks

emitRendered : List RenderedMember -> Chunks -> Chunks
emitRendered [] a = a
emitRendered [MkRendered k revVal] a = revVal ++ (":" :: quoteJsonOnto k a)
emitRendered (MkRendered k revVal :: rest) a = emitRendered rest ("," :: revVal ++ (":" :: quoteJsonOnto k a))

mutual
  ||| A value printed in canonical order, its text pieces pushed onto a reversed list: each piece is written once,
  ||| without rebuilding the JSON tree or unpacking strings, and the pieces are joined once.
  printOnto : Json -> Chunks -> Chunks
  printOnto (JString s) acc = quoteJsonOnto s acc
  printOnto (JInt n) acc = show n :: acc
  printOnto (JBool True) acc = "true" :: acc
  printOnto (JBool False) acc = "false" :: acc
  printOnto (JArray xs) acc = "]" :: elementsOnto xs ("[" :: acc)
  printOnto (JObject ms) acc =
    if isSortedMembers ms
      then "}" :: membersOnto ms ("{" :: acc)
      else "}" :: emitRendered (sortBy (\a, b => compareNames a.rKey b.rKey) (renderMembers ms)) ("{" :: acc)

  renderMembers : List JsonMember -> List RenderedMember
  renderMembers [] = []
  renderMembers ((k, x) :: rest) = MkRendered k (printOnto x []) :: renderMembers rest

  elementsOnto : List Json -> Chunks -> Chunks
  elementsOnto [] a = a
  elementsOnto [x] a = printOnto x a
  elementsOnto (x :: rest) a = elementsOnto rest ("," :: printOnto x a)

  membersOnto : List JsonMember -> Chunks -> Chunks
  membersOnto [] a = a
  membersOnto [(k, x)] a = printOnto x (":" :: quoteJsonOnto k a)
  membersOnto ((k, x) :: rest) a = membersOnto rest ("," :: printOnto x (":" :: quoteJsonOnto k a))

||| The canonical text: members sorted by name, no whitespace. An object's member names must be distinct (the reader
||| refuses duplicates, and every writer builds objects of distinct names).
export
printJson : Json -> String
printJson v = fastConcat (reverse (printOnto v []))

mutual
  -- two values in canonical order compared constructor by constructor, an object's members pairwise in their order
  alike : Json -> Json -> Bool
  alike (JObject xs) (JObject ys) = membersAlike xs ys
  alike (JArray xs) (JArray ys) = elementsAlike xs ys
  alike (JString a) (JString b) = a == b
  alike (JInt a) (JInt b) = a == b
  alike (JBool a) (JBool b) = a == b
  alike _ _ = False

  membersAlike : Eq k => List (k, Json) -> List (k, Json) -> Bool
  membersAlike [] [] = True
  membersAlike ((k, x) :: xs) ((l, y) :: ys) = k == l && alike x y && membersAlike xs ys
  membersAlike _ _ = False

  elementsAlike : List Json -> List Json -> Bool
  elementsAlike [] [] = True
  elementsAlike (x :: xs) (y :: ys) = alike x y && elementsAlike xs ys
  elementsAlike _ _ = False

||| Two JSON values are one exactly when they are alike in canonical order (canonicalOrder: every object's members
||| sorted by name), so members built in any order compare equal, constructor by constructor, with nothing printed.
export
Eq Json where
  a == b = alike (canonicalOrder a) (canonicalOrder b)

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
plainName s =
  let n = prim__strLength s in
  if n == 0 then False
  else if isIdentStart (strCharAt s 0) then go (cast {to = Nat} (n - 1)) 1 else False
  where
    go : Nat -> Int -> Bool
    go Z _ = True
    go (S f) i = if isIdentPart (strCharAt s i) then go f (i + 1) else False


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

||| What a canonical read found: the value, or the first node that is not canonical (its path, in text order) and why.
public export
data CanonicalRead : Type where
  Canonical : Json -> CanonicalRead
  NotCanonical : JsonPath -> JsonFault -> CanonicalRead

||| What a canonical reader read: a value, the next index and code-point offset, or the offending path and why. The
||| path is kept reversed while reading (a segment is pushed in O(1)) and turned once, when a refusal is made.
data Strict : Type -> Type where
  Took : a -> Int -> Nat -> Strict a
  Refuse : JsonPath -> JsonFault -> Strict a

refuseAt : List JsonSegment -> Nat -> JsonSyntax -> Strict a
refuseAt revPath off s = Refuse (reverse revPath) (NotCanonicalAt s off)

lowerHexInt : Int -> Lookup Int
lowerHexInt n =
  if inRange 48 57 n then Found (n - 48) else if inRange 97 102 n then Found (n - 87) else Missing

shortEscapedByte : Bits8 -> Lookup String
shortEscapedByte 0x22 = Found "\""
shortEscapedByte 0x5C = Found "\\"
shortEscapedByte 0x62 = Found "\b"
shortEscapedByte 0x74 = Found "\t"
shortEscapedByte 0x6E = Found "\n"
shortEscapedByte 0x66 = Found "\f"
shortEscapedByte 0x72 = Found "\r"
shortEscapedByte _ = Missing

isWsByte : Bits8 -> Bool
isWsByte b = b == 0x20 || b == 0x09 || b == 0x0A || b == 0x0D

isDigitByte : Bits8 -> Bool
isDigitByte b = b >= 48 && b <= 57

isIdentPartByte : Bits8 -> Bool
isIdentPartByte b =
  if b >= 97 then b <= 122
  else if b >= 65 then (if b <= 90 then True else b == 95)
  else if b >= 48 then b <= 57
  else b == 36

wordByte : Bits8 -> Bool
wordByte b = if isIdentPartByte b then True else b == 45

-- Direct flat-ByteBuf canonical JSON reader (avoids allocating a whole-file `String` or `List Char` on multi-MB inputs)

-- Whether at least 4 valid UTF-8 code points remain in `buf` starting at `pos`.
has4CodePoints : ByteBuf -> Int -> Int -> Bool
has4CodePoints buf len pos = step 4 pos
  where
    step : Nat -> Int -> Bool
    step Z _ = True
    step (S k) p =
      if p >= len then False
      else
        let b = byteBufAt buf p
            w : Int = if b < 0x80 then 1 else if b < 0xE0 then 2 else if b < 0xF0 then 3 else 4 in
        step k (p + w)

strictBufString : ByteBuf -> Int -> List JsonSegment -> Int -> Nat -> Strict Json
strictBufString buf len revPath startPos startOff =
  go (cast {to = Nat} (len - startPos)) startPos startOff startPos [] True
  where
    sliceAt : Int -> Int -> Chunks -> Chunks
    sliceAt off n cs = withByteBuf buf (\raw, _ => bvSliceUtf8 raw off n :: cs)
    go : Nat -> Int -> Nat -> Int -> Chunks -> Bool -> Strict Json
    go Z _ off _ _ _ = refuseAt revPath off UnterminatedString
    go (S f) pos off runStart chunks below300 =
      let p = scanJsonPlainAscii buf pos len
          off' = if p > pos then off + cast (p - pos) else off in
      if p >= len then refuseAt revPath off' UnterminatedString
      else
        let b = byteBufAt buf p in
        if b == 0x22 then
          let s = case chunks of
                    [] => withByteBuf buf (\raw, _ => bvSliceUtf8 raw runStart (p - runStart))
                    _ => fastConcat (reverse (if p > runStart then sliceAt runStart (p - runStart) chunks else chunks)) in
          if below300 || isNfc s then Took (JString s) (p + 1) (S off') else refuseAt revPath startOff StringNotNfc
        else if b == 0x5C then
          let chunks1 = if p > runStart then sliceAt runStart (p - runStart) chunks else chunks in
          if p + 1 >= len then refuseAt revPath off' UnknownEscape
          else
            let l = byteBufAt buf (p + 1) in
            if l == 0x75 && has4CodePoints buf len (p + 2) then
              if p + 5 < len then
                case ( lowerHexInt (cast (byteBufAt buf (p + 2)))
                     , lowerHexInt (cast (byteBufAt buf (p + 3)))
                     , lowerHexInt (cast (byteBufAt buf (p + 4)))
                     , lowerHexInt (cast (byteBufAt buf (p + 5))) ) of
                  (Found a, Found bb, Found cc, Found d) =>
                    let n = ((a * 16 + bb) * 16 + cc) * 16 + d in
                    if n == 0 then refuseAt revPath off' EscapedNul
                    else if orB (n == 0x22) (n == 0x5C) then refuseAt revPath off' ShortEscapeWrittenLong
                    else if inRange 0xD800 0xDFFF n then refuseAt revPath off' EscapedSurrogate
                    else if n >= 0x20 then refuseAt revPath off' EscapedPrintable
                    else case stringifyEscape (chr n) of
                      UnicodeEscape => go f (p + 6) (off' + 6) (p + 6) (pack [chr n] :: chunks1) below300
                      _ => refuseAt revPath off' ShortEscapeWrittenLong
                  _ => refuseAt revPath off' MalformedUnicodeEscape
              else refuseAt revPath off' MalformedUnicodeEscape
            else case shortEscapedByte l of
              Found es => go f (p + 2) (off' + 2) (p + 2) (es :: chunks1) below300
              Missing => refuseAt revPath off' UnknownEscape
        else if b < 0x20 then refuseAt revPath off' UnescapedCharacter
        -- Validated UTF-8 lead byte (>= 0x80): code point < U+0300 iff 2-byte lead < 0xCC (0xCC 0x80 = U+0300)
        else if b < 0xE0 then go f (p + 2) (S off') runStart chunks (andB below300 (b < 0xCC))
        else if b < 0xF0 then go f (p + 3) (S off') runStart chunks False
        else go f (p + 4) (S off') runStart chunks False

strictBufInteger : ByteBuf -> Int -> List JsonSegment -> Int -> Nat -> Strict Integer
strictBufInteger buf len revPath startPos startOff =
  if startPos < len && byteBufAt buf startPos == 0x2D
    then digits True (startPos + 1) (S startOff)
    else digits False startPos startOff
  where
    finish : Bool -> Integer -> Int -> Nat -> Strict Integer
    finish negative magnitude pos off =
      if pos < len then
        let b = byteBufAt buf pos in
        if b == 0x2E then refuseAt revPath off Fraction
        else if b == 0x65 || b == 0x45 then refuseAt revPath off Exponent
        else if andB negative (magnitude == 0) then refuseAt revPath startOff NegativeZero
        else if magnitude > maxSafeInteger then refuseAt revPath startOff OutsideSafeRange
        else Took (if negative then negate magnitude else magnitude) pos off
      else
        if andB negative (magnitude == 0) then refuseAt revPath startOff NegativeZero
        else if magnitude > maxSafeInteger then refuseAt revPath startOff OutsideSafeRange
        else Took (if negative then negate magnitude else magnitude) pos off
    more : Nat -> Bool -> Nat -> Integer -> Int -> Nat -> Strict Integer
    more Z negative _ magnitude pos off = finish negative magnitude pos off
    more (S f) negative count magnitude pos off =
      if pos < len then
        let b = byteBufAt buf pos in
        if isDigitByte b
          then (if count >= 16 then refuseAt revPath startOff OutsideSafeRange
                else more f negative (S count) (magnitude * 10 + cast (b - 48)) (pos + 1) (S off))
          else finish negative magnitude pos off
      else finish negative magnitude pos off
    digits : Bool -> Int -> Nat -> Strict Integer
    digits negative pos off =
      if pos >= len then refuseAt revPath off EndWhereValueDue
      else
        let b = byteBufAt buf pos in
        if b == 0x30 then
          if pos + 1 < len && isDigitByte (byteBufAt buf (pos + 1))
            then refuseAt revPath startOff LeadingZero
            else finish negative 0 (pos + 1) (S off)
        else if isDigitByte b then
          more (cast {to = Nat} (len - pos)) negative 1 (cast (b - 48)) (pos + 1) (S off)
        else refuseAt revPath startOff NotAValue

mutual
  strictBufValue : ByteBuf -> Int -> Nat -> List JsonSegment -> Int -> Nat -> Strict Json
  strictBufValue _ _ Z revPath _ off = refuseAt revPath off NestedTooDeeply
  strictBufValue buf len (S f) revPath pos off =
    if pos >= len then refuseAt revPath off EndWhereValueDue
    else case byteBufAt buf pos of
      0x7B =>
        if pos + 1 < len && byteBufAt buf (pos + 1) == 0x7D
          then Took (JObject []) (pos + 2) (off + 2)
          else strictBufMembers buf len f revPath (pos + 1) (S off) []
      0x5B =>
        if pos + 1 < len && byteBufAt buf (pos + 1) == 0x5D
          then Took (JArray []) (pos + 2) (off + 2)
          else strictBufElements buf len f revPath (pos + 1) (S off) [] 0
      0x22 => strictBufString buf len revPath (pos + 1) (S off)
      0x74 =>
        if pos + 3 < len && byteBufAt buf (pos + 1) == 0x72 && byteBufAt buf (pos + 2) == 0x75 && byteBufAt buf (pos + 3) == 0x65
          then boolean True (pos + 4) (off + 4)
          else refuseAt revPath off NotAValue
      0x66 =>
        if pos + 4 < len && byteBufAt buf (pos + 1) == 0x61 && byteBufAt buf (pos + 2) == 0x6C && byteBufAt buf (pos + 3) == 0x73 && byteBufAt buf (pos + 4) == 0x65
          then boolean False (pos + 5) (off + 5)
          else refuseAt revPath off NotAValue
      _ => case strictBufInteger buf len revPath pos off of
        Took n p o => Took (JInt n) p o
        Refuse p m => Refuse p m
    where
      boolean : Bool -> Int -> Nat -> Strict Json
      boolean b p o =
        if p < len && wordByte (byteBufAt buf p)
          then refuseAt revPath off NotAValue
          else Took (JBool b) p o

  strictBufElements : ByteBuf -> Int -> Nat -> List JsonSegment -> Int -> Nat -> List Json -> Nat -> Strict Json
  strictBufElements _ _ Z revPath _ off _ _ = refuseAt revPath off NestedTooDeeply
  strictBufElements buf len (S f) revPath pos off acc i =
    if pos >= len then refuseAt revPath off EndInsideArray
    else
      let b = byteBufAt buf pos in
      if b == 0x5D then refuseAt revPath off CommaBeforeBracket
      else if isWsByte b then refuseAt revPath off WhitespaceInArray
      else case strictBufValue buf len f (AtIndex i :: revPath) pos off of
        Refuse p m => Refuse p m
        Took v p o =>
          if p < len then
            let d = byteBufAt buf p in
            if d == 0x2C then strictBufElements buf len f revPath (p + 1) (S o) (v :: acc) (S i)
            else if d == 0x5D then Took (JArray (reverse (v :: acc))) (p + 1) (S o)
            else refuseAt revPath o NotCommaOrBracket
          else refuseAt revPath o NotCommaOrBracket

  strictBufMembers : ByteBuf -> Int -> Nat -> List JsonSegment -> Int -> Nat -> List JsonMember -> Strict Json
  strictBufMembers _ _ Z revPath _ off _ = refuseAt revPath off NestedTooDeeply
  strictBufMembers buf len (S f) revPath pos off acc =
    if pos < len && byteBufAt buf pos == 0x22 then
      case strictBufString buf len revPath (pos + 1) (S off) of
        Refuse p m => Refuse p m
        Took (JString k) p o =>
          if (case acc of { ((prev, _) :: _) => compareNames k prev /= GT; [] => False })
            then refuseAt (AtKey k :: revPath) off MemberOutOfOrder
            else if p < len && byteBufAt buf p == 0x3A then
              case strictBufValue buf len f (AtKey k :: revPath) (p + 1) (S o) of
                Refuse pr m => Refuse pr m
                Took v p2 o2 =>
                  if p2 < len then
                    let d = byteBufAt buf p2 in
                    if d == 0x2C then strictBufMembers buf len f revPath (p2 + 1) (S o2) ((k, v) :: acc)
                    else if d == 0x7D then Took (JObject (reverse ((k, v) :: acc))) (p2 + 1) (S o2)
                    else refuseAt revPath o2 NotCommaOrBrace
                  else refuseAt revPath o2 NotCommaOrBrace
            else refuseAt (AtKey k :: revPath) o NotColon
        Took _ _ o => refuseAt revPath o NotMemberName
    else refuseAt revPath off NotMemberName

||| Read the canonical text of one JSON value directly from an immutable `ByteBuf` (validating RFC 3629 UTF-8 first,
||| then parsing in one pass over the flat buffer without allocating a whole-file `String` or `List Char`).
export
readCanonicalBuf : ByteBuf -> CanonicalRead
readCanonicalBuf buf = case utf8ValidateBuf buf of
  Left off => NotCanonical [] (IllFormedUtf8 off)
  Right cpCount =>
    let len = byteBufLen buf in
    case strictBufValue buf len (2 * cpCount + 2) [] 0 0 of
      Refuse p f => NotCanonical p f
      Took v p o => if p == len then Canonical v else NotCanonical [] (NotCanonicalAt TextAfterValue o)

||| Read the canonical text of one JSON value from UTF-8 bytes, in one pass over its code points: every character
||| where canonical JSON has it, member names ascending, strings NFC; refused at the first node that is not, by its
||| path in text order. Ill-formed UTF-8 is refused first, at the root, naming its byte.
export
readCanonical : Bytes -> CanonicalRead
readCanonical bs = case utf8Decode bs of
  Utf8Invalid off => NotCanonical [] (IllFormedUtf8 off)
  Utf8Text s =>
    let raw = utf8Bv s
        len = bvLen raw
        buf = wrapImmutableBuffer raw len
        cpCount = cast {to = Nat} (prim__strLength s) in
    case strictBufValue buf len (2 * cpCount + 2) [] 0 0 of
      Refuse p f => NotCanonical p f
      Took v p o => if p == len then Canonical v else NotCanonical [] (NotCanonicalAt TextAfterValue o)

------------------------------------------------------------------------------
-- Reading values of a node
------------------------------------------------------------------------------

||| A member of an object by name.
export
member : String -> List JsonMember -> Lookup Json
member _ [] = Missing
member k ((k', v) :: ms) = if k == k' then Found v else member k ms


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
