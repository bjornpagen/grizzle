||| grizzle-core's acceptance tests: SHA-256 against NIST's CAVS byte vectors (short, long and Monte Carlo messages),
||| NFC against Unicode's NormalizationTest.txt for PostgreSQL 19.0's Unicode version (every listed sequence, and every
||| code point Part 1 does not list), and the encodings' and JSON's round trips.
|||
||| Usage: core-test <dir holding SHA256ShortMsg.rsp, SHA256LongMsg.rsp, SHA256Monte.rsp> <NormalizationTest.txt>
module Main

import Data.Fuel
import Data.List
import Data.List1
import Data.String
import System
import System.Clock
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Encoding.Nfc
import Grizzle.Encoding.UnicodeTables
import Grizzle.Json
import Grizzle.Refusal.Format
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.TypeSpelling
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.TypeSpelling
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.TypeSpelling
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.TypeSpelling
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

record Tally where
  constructor MkTally
  passed : Nat
  failures : List String

tally : Tally
tally = MkTally 0 []

expect : String -> Bool -> Tally -> Tally
expect _ True (MkTally p fs) = MkTally (S p) fs
expect what False (MkTally p fs) = MkTally p (what :: fs)

bytesOfHex : String -> Bytes
bytesOfHex s = case fromHex s of
  ReadBytes b => b
  _ => emptyBytes

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readsAs : TextRead -> Bytes -> Bool
readsAs (ReadBytes b) e = b == e
readsAs _ _ = False

refusedRead : TextRead -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readsAs : TextRead e -> Bytes -> Bool
readsAs (ReadBytes b) e = b == e
readsAs _ _ = False

refusedRead : TextRead e -> Bool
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
refusedRead (ReadBytes _) = False
refusedRead _ = True

------------------------------------------------------------------------------
-- SHA-256 against NIST CAVS 11.0
------------------------------------------------------------------------------

fieldValue : String -> String -> Lookup String
fieldValue name line =
  let (k, v) = break (== '=') line
   in if trim k == name then Found (trim (pack (drop 1 (unpack v)))) else Missing

||| The (Len, Msg, MD) cases of a ShortMsg or LongMsg response file.
messageCases : List String -> List (Nat, String, String)
messageCases ls = go ls Missing Missing
  where
    go : List String -> Lookup Nat -> Lookup String -> List (Nat, String, String)
    go [] _ _ = []
    go (l :: rest) len msg = case fieldValue "Len" l of
      Found n => go rest (Found (cast n)) msg
      Missing => case fieldValue "Msg" l of
        Found m => go rest len (Found m)
        Missing => case (fieldValue "MD" l, len, msg) of
          (Found d, Found n, Found m) => (n, m, d) :: go rest Missing Missing
          _ => go rest len msg

checkMessages : String -> String -> Tally -> Tally
checkMessages file text t = reduce (messageCases (lines text)) t
  where
    reduce : List (Nat, String, String) -> Tally -> Tally
    reduce [] acc = acc
    reduce ((n, m, d) :: rest) acc =
      let msg = if n == 0 then emptyBytes else bytesOfHex m
       in reduce rest (expect (file ++ " Len = " ++ show n) (digestHex (sha256 msg) == d) acc)

||| The Monte Carlo test of FIPS 180-4's validation system: 100 checkpoints of 1000 chained digests each.
checkMonte : String -> Tally -> Tally
checkMonte text t =
  let ls = lines text
      seed = firstField "Seed" ls
      mds = filterMapLookup (fieldValue "MD") ls
   in checkpoints 100 (bytesOfHex seed) mds 0 t
  where
    firstField : String -> List String -> String
    firstField name xs = lookupElim "" id (firstFound (fieldValue name) xs)
    chain : Nat -> Bytes -> Bytes -> Bytes -> Bytes
    chain Z _ _ c = c
    chain (S k) a b c = chain k b c (digestBytes (sha256 (concatBytesList [a, b, c])))
    checkpoints : Nat -> Bytes -> List String -> Nat -> Tally -> Tally
    checkpoints Z _ _ _ acc = acc
    checkpoints _ _ [] _ acc = acc
    checkpoints (S k) seed (md :: rest) j acc =
      let out = chain 1000 seed seed seed
       in checkpoints k out rest (S j) (expect ("SHA256Monte COUNT = " ++ show j) (hex out == md) acc)

------------------------------------------------------------------------------
-- NFC against NormalizationTest.txt
------------------------------------------------------------------------------

hexValue : String -> Int
hexValue w = go (unpack w) 0
  where
    go : List Char -> Int -> Int
    go [] acc = acc
    go (c :: cs) acc = go cs (acc * 16 + hexDigitValue (toUpper c))

codePoints : String -> List Int
codePoints s = map hexValue (words s)

text : List Int -> String
text cps = pack (map chr cps)

||| One line's five columns (c1 source, c2 NFC, c3 NFD, c4 NFKC, c5 NFKD), and whether it is in Part 1.
record NormLine where
  constructor MkNormLine
  part1 : Bool
  columns : List (List Int)

normLines : List String -> List NormLine
normLines ls = go ls False
  where
    go : List String -> Bool -> List NormLine
    go [] _ = []
    go (l :: rest) inPart1 =
      if isPrefixOf "@Part" l then go rest (isPrefixOf "@Part1" l)
      else if orB (isPrefixOf "#" l) (trim l == "") then go rest inPart1
      else MkNormLine inPart1 (map codePoints (take 5 (forget (split (== ';') l)))) :: go rest inPart1

checkLine : NormLine -> Tally -> Tally
checkLine (MkNormLine _ [c1, c2, c3, c4, c5]) t =
  let name = "NFC " ++ unwords (map show c1)
      t1 = expect (name ++ " nfc(c1) = c2") (nfc (text c1) == text c2) t
      t2 = expect (name ++ " nfc(c3) = c2") (nfc (text c3) == text c2) t1
      t3 = expect (name ++ " nfc(c4) = c4") (nfc (text c4) == text c4) t2
      t4 = expect (name ++ " nfc(c5) = c4") (nfc (text c5) == text c4) t3
      t5 = expect (name ++ " isNfc(c1)") (isNfc (text c1) == (c1 == c2)) t4
      t6 = expect (name ++ " isNfc(c2)") (isNfc (text c2)) t5
      t7 = expect (name ++ " isNfc(c3)") (isNfc (text c3) == (c3 == c2)) t6
      t8 = expect (name ++ " isNfc(c4)") (isNfc (text c4)) t7
   in expect (name ++ " isNfc(c5)") (isNfc (text c5) == (c5 == c4)) t8
checkLine _ t = expect "NormalizationTest line of five columns" False t

||| Every code point Part 1 does not list is its own NFC.
checkUnlisted : TotalMap Int () -> Tally -> Tally
checkUnlisted listed t = go 0x110000 0 t
  where
    go : Nat -> Int -> Tally -> Tally
    go Z _ acc = acc
    go (S k) cp acc =
      if orB (andB (cp >= 0xD800) (cp <= 0xDFFF)) (memberMap cp listed) then go k (cp + 1) acc
      else
        let s = text [cp]
            ok = andB (isNfc s) (nfc s == s)
         in if ok then go k (cp + 1) (MkTally (S (passed acc)) (failures acc))
            else go k (cp + 1) (expect ("unlisted U+" ++ show cp ++ " is its own NFC") False acc)

checkNormalization : String -> Tally -> Tally
checkNormalization contents t =
  let ls = normLines (lines contents)
      t' = reduceLines ls t
      listed = mapFromList (map (\l => (l, ())) (concatMap single ls))
   in checkUnlisted listed t'
  where
    reduceLines : List NormLine -> Tally -> Tally
    reduceLines [] acc = acc
    reduceLines (l :: rest) acc = reduceLines rest (checkLine l acc)
    single : NormLine -> List Int
    single (MkNormLine True ([cp] :: _)) = [cp]
    single _ = []

------------------------------------------------------------------------------
-- Encodings and JSON
------------------------------------------------------------------------------

checkEncodings : Tally -> Tally
checkEncodings t =
  let rfc4648 = [("", ""), ("f", "my"), ("fo", "mzxq"), ("foo", "mzxw6"), ("foob", "mzxw6yq"), ("fooba", "mzxw6ytb"), ("foobar", "mzxw6ytboi")]
      t1 = reduceList (\acc, (plain, enc) => expect ("base32 " ++ show plain) (base32 (bytesFromUtf8 plain) == enc) acc) t rfc4648
      t2 = reduceList (\acc, (plain, enc) => expect ("fromBase32 " ++ enc) (readsAs (fromBase32 enc) (bytesFromUtf8 plain)) acc) t1 rfc4648
      t3 = expect "fromBase32 refuses a 1-mod-8 length" (refusedRead (fromBase32 "m")) t2
      t4 = expect "fromBase32 refuses spare bits" (refusedRead (fromBase32 "mz")) t3
      t5 = expect "hex" (hex (bytesFromUtf8 "\x00\xFF") == "00c3bf") t4
      t6 = expect "fromHex refuses uppercase" (refusedRead (fromHex "AB")) t5
      t7 = expect "utf8 round trip" (utf8Decode (bytesFromUtf8 "a\x00E9\x1F600") == Utf8Text "a\x00E9\x1F600") t6
      t8 = expect "utf8 refuses an overlong form" (utf8Decode (bytesFromList [0xC0, 0x80]) == Utf8Invalid 0) t7
      t9 = expect "utf8 refuses a surrogate" (utf8Decode (bytesFromList [0x61, 0xED, 0xA0, 0x80]) == Utf8Invalid 1) t8
      t10 = expect "utf8 refuses past U+10FFFF" (utf8Decode (bytesFromList [0xF4, 0x90, 0x80, 0x80]) == Utf8Invalid 0) t9
      t11 = expect "utf8 refuses an overlong four-byte form" (utf8Decode (bytesFromList [0xF0, 0x8F, 0xBF, 0xBF]) == Utf8Invalid 0) t10
      t12 = expect "utf8 refuses a truncated sequence at its lead byte" (utf8Decode (bytesFromList [0x61, 0x62, 0xF0, 0x9F, 0x98]) == Utf8Invalid 2) t11
      t13 = expect "utf8 offsets count bytes" (utf8Decode (bytesFromList [0xC3, 0xA9, 0xE2, 0x82, 0xAC, 0xFF]) == Utf8Invalid 5) t12
   in t13
  where
    reduceList : (Tally -> a -> Tally) -> Tally -> List a -> Tally
    reduceList _ acc [] = acc
    reduceList f acc (x :: xs) = reduceList f (f acc x) xs

readText : String -> CanonicalRead
readText s = readCanonical (bytesFromUtf8 s)

canonical : String -> Bool
canonical s = case readText s of
  Canonical v => printJson v == s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotCanonical _ => False
=======
  NotCanonical _ _ => False
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotCanonical _ _ => False
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotCanonical _ _ => False
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotCanonical _ _ => False
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

refusedAt : String -> JsonPath -> Bool
refusedAt s p = case readText s of
  Canonical _ => False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotCanonical u => path u == p
=======
  NotCanonical q _ => q == p
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotCanonical q _ => q == p
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotCanonical q _ => q == p
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotCanonical q _ => q == p
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

refused : String -> Bool
refused s = case readText s of
  Canonical _ => False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotCanonical _ => True
=======
  NotCanonical _ _ => True
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NotCanonical _ _ => True
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NotCanonical _ _ => True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NotCanonical _ _ => True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

checkJson : Tally -> Tally
checkJson t =
  let t1 = expect "canonical object" (canonical "{\"a\":[1,-2,true,false,\"x\\n\\u001f\"],\"b\":{}}") t
      t2 = expect "members out of order refused at the member" (refusedAt "{\"b\":1,\"a\":2}" [AtKey "a"]) t1
      t3 = expect "null refused" (refused "null") t2
      t4 = expect "fraction refused" (refused "1.5") t3
      t5 = expect "-0 refused" (refused "-0") t4
      t6 = expect "leading zero refused" (refused "01") t5
      t7 = expect "duplicate member refused at the member" (refusedAt "{\"a\":1,\"a\":2}" [AtKey "a"]) t6
      t8 = expect "a surrogate escape refused (JSON.stringify writes the character)" (refused "\"\\ud83d\\ude00\"") t7
      t9 = expect "a character read as itself" (case readText "\"\x1F600\"" of { Canonical (JString s) => s == "\x1F600"; _ => False }) t8
      t10 = expect "past the safe range refused" (refused "9007199254740992") t9
      t11 = expect "the safe maximum read" (canonical "9007199254740991") t10
      t12 = expect "whitespace refused" (refusedAt "[1, 2]" []) t11
      t13 = expect "path printed" (printJsonPath [AtKey "request", AtKey "installations", AtIndex 0, AtKey "a b"] == "$.request.installations[0][\"a b\"]") t12
      t14 = expect "a text not NFC refused at its element" (refusedAt "[\"a\",\"e\x0301\"]" [AtIndex 1]) t13
      t15 = expect "an escape JSON.stringify does not write refused" (refused "\"\\/\"") t14
      t16 = expect "uppercase hexadecimal in an escape refused" (refused "\"\\u001F\"") t15
      t17 = expect "a fraction refused at its member" (refusedAt "{\"a\":1.5}" [AtKey "a"]) t16
      t18 = expect "a bare word refused at its element" (refusedAt "[true0]" [AtIndex 0]) t17
      t19 = expect "a trailing comma refused at its array" (refusedAt "{\"a\":[1,]}" [AtKey "a"]) t18
      t20 = expect "member order checked before the colon" (refusedAt "{\"b\":1,\"a\" :2}" [AtKey "a"]) t19
      t21 = expect "a short escape written as \\u refused" (refused "\"\\u0022\"") t20
      t22 = expect "NUL refused (no text of PostgreSQL's holds it)" (refusedAt "{\"a\":\"x\\u0000\"}" [AtKey "a"]) t21
      t23 = expect "a lone surrogate escape refused" (refused "\"\\udfff\"") t22
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      t24 = expect "a code point past U+FFFF shown with six digits" (shown "\x10FFFF\x1F600" == "\"\\u{10ffff}\\u{01f600}\"") t23
=======
      t24 = expect "a code point past U+FFFF shown with six digits" (renderDoc (Shown "\x10FFFF\x1F600") == "\"\\u{10ffff}\\u{01f600}\"") t23
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      t24 = expect "a code point past U+FFFF shown with six digits" (renderDoc (Shown "\x10FFFF\x1F600") == "\"\\u{10ffff}\\u{01f600}\"") t23
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      t24 = expect "a code point past U+FFFF shown with six digits" (renderDoc (Shown "\x10FFFF\x1F600") == "\"\\u{10ffff}\\u{01f600}\"") t23
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      t24 = expect "a code point past U+FFFF shown with six digits" (renderDoc (Shown "\x10FFFF\x1F600") == "\"\\u{10ffff}\\u{01f600}\"") t23
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      t25 = expect "members ordered by code point, past ASCII too"
              (printJson (JObject [("\x1F600", JInt 3), ("\xE9", JInt 1), ("z", JInt 2)]) == "{\"z\":2,\"\xE9\":1,\"\x1F600\":3}") t24
      t26 = expect "nested objects ordered at every depth"
              (printJson (JObject [("b", JObject [("y", JInt 1), ("x", JArray [JObject [("q", JBool True), ("p", JBool False)]])]), ("a", JInt 0)])
                 == "{\"a\":0,\"b\":{\"x\":[{\"p\":false,\"q\":true}],\"y\":1}}") t25
      t27 = expect "a text members ascend in by code point reads" (canonical "{\"z\":2,\"\xE9\":1}") t26
   in t27

------------------------------------------------------------------------------
-- Collections
------------------------------------------------------------------------------

||| Whether a cycle's vertices each have an edge to the next and the last to the first.
isCycle : Graph Int -> NonEmpty Int -> Bool
isCycle g (MkNonEmpty x xs) = go x (xs ++ [x])
  where
    edge : Int -> Int -> Bool
    edge a b = case lookupSuccessors a g of
      Found ss => memberOf b ss
      Missing => False
    go : Int -> List Int -> Bool
    go _ [] = True
    go a (b :: rest) = if edge a b then go b rest else False

below : (n : Bits32) -> Bits32 -> Lookup (Below32 n)
below n x = case mkBelow32 x n of
  FitsBelow32 b => Found b
  ExceedsBelow32 _ _ => Missing

componentShape : Component Int -> (List Int, Bool)
componentShape (Acyclic x) = ([x], False)
componentShape (CyclicComponent ne) = (neToList ne, True)

dag : Graph Int
dag = graphFromEdges [5] [(3, 1), (1, 2), (3, 2), (4, 3)]

loop : Graph Int
loop = graphFromEdges [] [(1, 2), (2, 3), (3, 1), (3, 4)]

sinkTail : Graph Int
sinkTail = graphFromEdges [] [(2, 1), (2, 3), (3, 2)]

deadEnd : Graph Int
deadEnd = graphFromEdges [] [(1, 2), (1, 3), (3, 1)]

namesCycle : Graph Int -> Bool
namesCycle g = case topoSort g of
  Cyclic c => isCycle g c
  Ordered _ => False

ordersDag : Bool
ordersDag = case topoSort dag of
  Ordered o => o == the (List Int) [4, 3, 1, 2, 5]
  Cyclic _ => False

sccShapes : List (List Int, Bool)
sccShapes = map componentShape (scc loop)

selfEdge : List (List Int, Bool)
selfEdge = map componentShape (scc (graphFromEdges [] [(the Int 7, 7)]))

classesOk : Bool
classesOk = case (below 5 0, below 5 4, below 5 1, below 5 3) of
  (Found a, Found b, Found c, Found d) =>
    let ds = snd (unionClasses c d (snd (unionClasses a b (disjointSet 5))))
     in map neToList (classes ds) == the (List (List Bits32)) [[0, 4], [1, 3], [2]]
  _ => False

bitSetOk : Bool
bitSetOk = case (below 70 3, below 70 65, below 70 64) of
  (Found a, Found b, Found c) =>
    let s1 = bitSetInsert b (bitSetInsert a (emptyBitSet 70))
        s2 = bitSetInsert c (emptyBitSet 70)
     in andB (map value (bitSetMembers (bitSetUnion s1 s2)) == [3, 64, 65]) (andB (bitSetCount s1 == 2) (bitSetSubset s2 (bitSetUnion s1 s2)))
  _ => False

sampleMap : TotalMap Int String
sampleMap = insertMap 3 "c" (insertMap 1 "a" (insertMap 2 "b" emptyMap))

popsLeast : Bool
popsLeast = case popMinMap sampleMap of
  MinEntry k v rest => andB (k == 1) (andB (v == "a") (mapToList rest == [(2, "b"), (3, "c")]))
  EmptyMap => False

||| Two thousand keys inserted in a scrambled order, the even ones deleted, the least popped: every rotation and
||| every shrink of the balanced map runs, and the map still iterates ascending with its size.
churned : Bool
churned =
  let keys = map (\i => (i * 769) `mod` 2003) [1 .. 2002]
      full = foldl (\m, k => insertMap k k m) (the (TotalMap Int Int) emptyMap) keys
      odd = foldl (\m, k => if k `mod` 2 == 0 then deleteMap k m else m) full keys
      want = filter (\k => k `mod` 2 /= 0) [1 .. 2002]
   in mapKeys odd == want && mapSize odd == length want && (case popMinMap odd of
        MinEntry k _ rest => k == 1 && mapSize rest == minus (length want) 1
        EmptyMap => False)

checkCollections : Tally -> Tally
checkCollections t =
  let t1 = expect "topoSort orders a graph without cycles, least first" ordersDag t
      t2 = expect "topoSort names a real cycle" (namesCycle loop) t1
      t3 = expect "topoSort names a real cycle past a sink" (namesCycle sinkTail) t2
      t4 = expect "topoSort names a real cycle past a dead end" (namesCycle deadEnd) t3
      t5 = expect "scc in topological order of the condensation" (sccShapes == [([1, 2, 3], True), ([4], False)]) t4
      t6 = expect "a self-edge is a cyclic component" (selfEdge == [([7], True)]) t5
      t7 = expect "disjoint-set classes" classesOk t6
      t8 = expect "map iterates ascending" (mapToList (deleteMap 2 sampleMap) == [(1, "a"), (3, "c")]) t7
      t9 = expect "least entry" popsLeast t8
      t10 = expect "bit set members" bitSetOk t9
      t11 = expect "entries filed under a key, none under an absent one"
              (entriesAt 1 (insertMap 1 ["a", "b"] emptyMap) == ["a", "b"] && entriesAt 2 (insertMap 1 ["a"] emptyMap) == []) t10
      t12 = expect "the balanced map through two thousand inserts and a thousand deletes" churned t11
   in t12

------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Scalar type keys: scalarTyFromKey is scalarTyKey's inverse
=======
-- Type spellings: the codec's round trip and canonicality on samples, and the primitive laws its proof assumes
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- Type spellings: the codec's round trip and canonicality on samples, and the primitive laws its proof assumes
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- Type spellings: the codec's round trip and canonicality on samples, and the primitive laws its proof assumes
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- Type spellings: the codec's round trip and canonicality on samples, and the primitive laws its proof assumes
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------

sampleQual : QualName
sampleQual = MkQualName (MkSchemaName "a(b),c") "d:)e"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Every arm, a nested range, typmods at their bounds and a name whose parts hold the key's own punctuation.
sampleTys : List ScalarTy
sampleTys =
  [ TyBool, TyInt2, TyInt4, TyInt8, TyNatural, TyFloat4, TyFloat8, TyMoney, TyDate, TyTimestamp, TyUuid, TyBytea
  , TySha256, TyInet, TyCidr, TyNumeric NumericAny, TyNumeric NumericIntegral, TyNumeric (NumericFixed 1000 (-1000)), TyNumeric (NumericFixed 0 0)
  , TyText, TyRange TyInt4, TyRange (TyRange (TyNumeric (NumericFixed 12 2))), TyVector 0, TyVector 0xFFFFFFFF
  , TySearch SearchSimple, TySearch SearchEnglish, TyRefinement sampleQual, TySum (MkQualName (MkSchemaName "") "")
  , TyEnum sampleQual Ordered, TyEnum sampleQual Unordered, TySet sampleQual, TyRange (TyEnum sampleQual Ordered) ]

roundTrips : ScalarTy -> Bool
roundTrips t = case scalarTyFromKey (scalarTyKey t) of
  Found u => scalarTyKey u == scalarTyKey t
  Missing => False

||| Texts no type spells: unknown words, trailing text, unclosed or wrong punctuation, non-canonical or out-of-range
||| numbers, a length prefix past the text.
notKeys : List String
notKeys =
  [ "", "boolean", "int4 ", "int4)", "range(int4", "range()", "numeric(", "numeric(05,2)", "numeric(+5,2)"
  , "numeric(4294967296,0)", "numeric(5,-0)", "vector(-1)", "vector(01)", "search(german)", "sum(1:a1:b"
  , "sum(9:a1:b)", "enum(1:a1:b)", "set(01:a1:b)", "range(range(text))x", "numeric(-,2)", "vector()"
  , "vector(4294967295000)", "vector(00000000000000000001)", "sum(99999999999999999999:a1:b)" ]

spellsNoType : String -> Bool
spellsNoType k = case scalarTyFromKey k of
  Found _ => False
  Missing => True

checkTypeKeys : Tally -> Tally
checkTypeKeys t =
  let t1 = expect "scalarTyFromKey reads back every type's key" (all roundTrips sampleTys) t
   in expect "scalarTyFromKey refuses texts no type spells" (all spellsNoType notKeys) t1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every arm, a nested range, typmods at their bounds and a name whose parts hold the spelling's own punctuation.
sampleTys : List TypeSpelling
sampleTys =
  [ SpellBool, SpellInt2, SpellInt4, SpellInt8, SpellNatural, SpellFloat4, SpellFloat8, SpellMoney, SpellDate, SpellTimestamp, SpellUuid, SpellBytea
  , SpellSha256, SpellInet, SpellCidr, SpellNumeric NumericAny, SpellNumeric NumericIntegral, SpellNumeric (NumericFixed 1000 (-1000) Refl), SpellNumeric (NumericFixed 1 0 Refl)
  , SpellText, SpellRange (RangeSpellBuiltin RangeInt4), SpellRange (RangeSpellBuiltin RangeNumeric), SpellRange (RangeSpellBuiltin RangeTimestamp), SpellVector 1 Refl, SpellVector 16000 Refl
  , SpellSearch SearchSimple, SpellSearch SearchEnglish, SpellRefinement sampleQual, SpellSum (MkQualName (MkSchemaName "") "")
  , SpellEnum sampleQual Ordered, SpellEnum sampleQual Unordered, SpellSet sampleQual, SpellRange (RangeSpellRefined sampleQual RangeDate)
  , SpellPattern (MkMatchMode False False), SpellPattern (MkMatchMode False True), SpellPattern (MkMatchMode True False)
  , SpellPattern (MkMatchMode True True) ]

-- A spelling reads back as itself (its text, which spellRoundTrip proves determines it).
roundTrips : TypeSpelling -> Bool
roundTrips t = mapLookup spellingText (readSpellingText (spellingText t)) == Found (spellingText t)

||| The texts scalarTyKey spelt, byte for byte (the snapshot, lock keys and digests hold them).
spelt : List (TypeSpelling, String)
spelt =
  [ (SpellNumeric (NumericFixed 12 2 Refl), "numeric(12,2)"), (SpellNumeric (NumericFixed 5 (-3) Refl), "numeric(5,-3)")
  , (SpellNumeric NumericIntegral, "numeric(integral)"), (SpellRange (RangeSpellBuiltin RangeInt8), "range(int8)")
  , (SpellVector 16000 Refl, "vector(16000)"), (SpellSearch SearchEnglish, "search(english)")
  , (SpellEnum sampleQual Unordered, "enum(unordered,6:a(b),c4:d:)e)"), (SpellSet (MkQualName (MkSchemaName "") ""), "set(0:0:)")
  , (SpellRefinement sampleQual, "refinement(6:a(b),c4:d:)e)"), (SpellSum sampleQual, "sum(6:a(b),c4:d:)e)")
  , (SpellPattern (MkMatchMode False False), "pattern()"), (SpellPattern (MkMatchMode True True), "pattern(is)") ]

||| Texts no type spells: unknown words, trailing text, unclosed or wrong punctuation, non-canonical or out-of-range
||| numbers, a length prefix past the text.
notSpellings : List String
notSpellings =
  [ "", "boolean", "int4 ", "int4)", "range(int4", "range()", "numeric(", "numeric(05,2)", "numeric(+5,2)"
  , "numeric(4294967296,0)", "numeric(5,-0)", "numeric(0,0)", "vector(-1)", "vector(01)", "vector(0)", "search(german)"
  , "sum(1:a1:b", "sum(9:a1:b)", "enum(1:a1:b)", "set(01:a1:b)", "range(range(text))x", "numeric(-,2)", "vector()"
  , "vector(4294967295000)", "vector(00000000000000000001)", "sum(99999999999999999999:a1:b)" ]

spellsNoType : String -> Bool
spellsNoType k = case readSpellingText k of
  Found _ => False
  Missing => True

||| SpellingLaws on samples: each Bits32 and Int32 at its bounds and between, and texts holding punctuation and
||| multi-byte characters.
lawsHold : Bool
lawsHold =
  all (\n => readBits32 (bits32Onto n [')']) == Found (n, [')'])) [0, 1, 9, 10, 1000, 16000, 4294967295]
  && all (\n => readInt32 (int32Onto n [',']) == Found (n, [','])) [0, 1, -1, 1000, -1000, 2147483647, -2147483648]
  && all (\s => readPart (partOnto s [')']) == Found (s, [')'])) ["", "a", "a(b),c", "d:)e", "12:x", "\x00e9t\x00e9"]
  && all (\cs => unpack (pack cs) == cs) [[], ['a'], ['(', '\x00e9', ')']]

checkTypeSpellings : Tally -> Tally
checkTypeSpellings t =
  let t1 = expect "readSpellingText reads back every type's spelling" (all roundTrips sampleTys) t
      t2 = expect "spellingText spells as scalarTyKey did" (all (\(ty, s) => spellingText ty == s) spelt) t1
      t3 = expect "the codec's primitive laws hold on samples" lawsHold t2
   in expect "readSpellingText refuses texts no type spells" (all spellsNoType notSpellings) t3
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
-- Budgets: the reader and the writer are linear
------------------------------------------------------------------------------

||| A canonical document of `n` elements, each a small object of strings, integers and a boolean (about 80 bytes an
||| element; objects as small as the schema description's, so the cost measured is the reader's and the writer's,
||| not a sort of one huge object).
document : Nat -> String
document n = printJson (JArray (go n []))
  where
    go : Nat -> List Json -> List Json
    go Z acc = acc
    go (S k) acc = go k (JObject [("login", JString ("login" ++ show k)), ("name", JString ("role " ++ show k)), ("open", JBool True), ("seats", JInt (cast k))] :: acc)

||| Milliseconds of this process's CPU (user-mode work, not wall time, so a loaded machine does not move it) to parse a
||| text and print it back, the least of three runs (the budget is the cost, not the noise).
roundTripMillis : String -> IO (Integer, Bool)
roundTripMillis text = go 3 (-1) True
  where
    once : IO (Integer, Bool)
    once = do
      t0 <- clockTime Process
      let ok = case readCanonical (bytesFromUtf8 text) of
            Canonical v => printJson v == text
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            NotCanonical _ => False
=======
            NotCanonical _ _ => False
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
            NotCanonical _ _ => False
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            NotCanonical _ _ => False
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            NotCanonical _ _ => False
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      t1 <- if ok then clockTime Process else clockTime Process
      pure (toNano (timeDifference t1 t0) `div` 1000000, ok)
    go : Nat -> Integer -> Bool -> IO (Integer, Bool)
    go Z best ok = pure (best, ok)
    go (S k) best ok = do
      (t, o) <- once
      go k (if orB (best < 0) (t < best) then t else best) (andB ok o)

||| Reading and writing JSON is linear: a canonical document of at least 1 MB and one of four times its size
||| round-trip with a time ratio of at most 8 (measured 4.4 to 5.7 on Chez, the collector's share included;
||| quadratic would be 16), and 4 MB within 2 s (measured under 0.3 s; the quadratic reader took 30 s for 0.7 MB).
checkBudgets : IO Tally
checkBudgets = do
  let one = document 15000
      two = document 60000
  (t1, ok1) <- roundTripMillis one
  (t2, ok2) <- roundTripMillis two
  putStrLn ("json round trip: " ++ show (length one) ++ " chars in " ++ show t1 ++ " ms, " ++ show (length two) ++ " chars in " ++ show t2 ++ " ms")
  pure (expect "json round trip within its linear budget (four times the input at most 8 times the time, 4 MB under 2 s)"
    (andB (andB ok1 ok2) (andB (length one >= 1000000) (andB (t2 <= 8 * (t1 + 1)) (t2 < 2000)))) tally)

------------------------------------------------------------------------------
-- Main
------------------------------------------------------------------------------

||| A file's text, read with a bound on its lines (total: no unbounded loop).
readOrFail : String -> IO String
readOrFail path = do
  Right (_, ls) <- readFilePage 0 (limit 10000000) path
    | Left e => do putStrLn ("cannot read " ++ path ++ ": " ++ show e); exitWith (ExitFailure 2)
  pure (fastConcat ls)

main : IO ()
main = do
  [_, nist, normTest] <- getArgs
    | _ => do putStrLn "usage: core-test <NIST shabytetestvectors dir> <NormalizationTest.txt>"; exitWith (ExitFailure 2)
  short <- readOrFail (nist ++ "/SHA256ShortMsg.rsp")
  long <- readOrFail (nist ++ "/SHA256LongMsg.rsp")
  monte <- readOrFail (nist ++ "/SHA256Monte.rsp")
  norm <- readOrFail normTest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let t = checkTypeKeys (checkCollections (checkJson (checkEncodings (checkNormalization norm (checkMonte monte (checkMessages "SHA256LongMsg" long (checkMessages "SHA256ShortMsg" short tally)))))))
=======
  let t = checkTypeSpellings (checkCollections (checkJson (checkEncodings (checkNormalization norm (checkMonte monte (checkMessages "SHA256LongMsg" long (checkMessages "SHA256ShortMsg" short tally)))))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let t = checkTypeSpellings (checkCollections (checkJson (checkEncodings (checkNormalization norm (checkMonte monte (checkMessages "SHA256LongMsg" long (checkMessages "SHA256ShortMsg" short tally)))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let t = checkTypeSpellings (checkCollections (checkJson (checkEncodings (checkNormalization norm (checkMonte monte (checkMessages "SHA256LongMsg" long (checkMessages "SHA256ShortMsg" short tally)))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let t = checkTypeSpellings (checkCollections (checkJson (checkEncodings (checkNormalization norm (checkMonte monte (checkMessages "SHA256LongMsg" long (checkMessages "SHA256ShortMsg" short tally)))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  b <- checkBudgets
  let t = MkTally (passed t + passed b) (failures t ++ failures b)
  putStrLn ("Unicode " ++ unicodeVersion ++ ": " ++ show (passed t) ++ " passed, " ++ show (length (failures t)) ++ " failed")
  traverse_ putStrLn (take 40 (reverse (failures t)))
  if null (failures t) then pure () else exitWith (ExitFailure 1)
