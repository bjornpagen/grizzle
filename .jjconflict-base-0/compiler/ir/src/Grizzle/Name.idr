module Grizzle.Name

import Data.List
import Data.List1
import Data.Vect
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.PgAxiom
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Refusal
import Grizzle.UserName
import Grizzle.Types
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Refusal
import Grizzle.UserName
import Grizzle.Types
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Refusal
import Grizzle.UserName
import Grizzle.Types
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Refusal
import Grizzle.UserName
import Grizzle.Types
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- The one speller of every identifier grizzle emits. An object is data (`Obj`); `spell` writes its name, `parse`
-- reads a name back in the PostgreSQL namespace it lives in, and the two are a left inverse: parse (spaceOf o)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- (spell o) = Found o, so two objects of one namespace never share a name. Names are `_`-separated segments. An
-- author's name is one segment (ASCII letters and digits, a letter first), so `_` only ever separates; the
-- compiler's names are lowercase and bare; a content-addressed name is a kind prefix and the 52 lowercase base32
-- characters of a SHA-256 (RFC 4648 alphabet, unpadded).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- (spell o) = Found o, so two objects of one namespace never share a name. Every name grizzle derives joins its parts
-- with `__`. An author's name (a UserName: ASCII letters and digits in runs joined by single `_`, a letter first) never
-- holds `__`, so it is always one part and the join is injective by construction; the compiler's names are lowercase
-- and bare; a content-addressed name is a kind prefix and the 52 lowercase base32 characters of a SHA-256 (RFC 4648
-- alphabet, unpadded).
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

------------------------------------------------------------------------------------------------------------------------
-- Identifiers

||| How an identifier prints. `Bare`: a compiler-made name (lowercase ASCII letters, digits and `_`, never a keyword).
||| `Quoted`: a name holding an author's name, double-quoted always, so case changes and keywords never touch it.
public export
data Quoting = Bare | Quoted

export
Eq Quoting where
  Bare == Bare = True
  Quoted == Quoted = True
  _ == _ = False

||| An SQL identifier. Opaque: its constructor is private to this module, so `spell` is the only way to make one.
||| That every spelled name fits NAMEDATALEN (63 bytes, AxNameDataLen) and is distinct within its namespace is
||| `AllDistinctObjs`, decided over the whole catalogue before anything is printed.
export
data SqlIdent : Type where
  MkSqlIdent : (q : Quoting) -> (text : String) -> SqlIdent

||| The identifier's characters, unquoted.
export
identText : SqlIdent -> String
identText (MkSqlIdent _ t) = t

export
identQuoting : SqlIdent -> Quoting
identQuoting (MkSqlIdent q _) = q

export
Eq SqlIdent where
  MkSqlIdent q1 t1 == MkSqlIdent q2 t2 = andB (q1 == q2) (t1 == t2)

quotingRank : Quoting -> Nat
quotingRank Bare = 0
quotingRank Quoted = 1

||| Byte order of the text (C.UTF-8, AxCUtf8Order), then bare before quoted, so compare agrees with (==).
export
Ord SqlIdent where
  compare (MkSqlIdent q1 t1) (MkSqlIdent q2 t2) = case compare t1 t2 of
    EQ => compare (quotingRank q1) (quotingRank q2)
    o => o

||| A schema-qualified name. Every object a statement names outside pg_catalog is written with its schema.
public export
record QualIdent where
  constructor MkQualIdent
  schema : SqlIdent
  name : SqlIdent

export
Eq QualIdent where
  MkQualIdent s1 n1 == MkQualIdent s2 n2 = andB (s1 == s2) (n1 == n2)

export
Ord QualIdent where
  compare (MkQualIdent s1 n1) (MkQualIdent s2 n2) = case compare s1 s2 of
    EQ => compare n1 n2
    o => o

------------------------------------------------------------------------------------------------------------------------
-- Base32 symbols

||| One base32 symbol (5 bits), RFC 4648's lowercase alphabet a-z 2-7.
public export
data B32
  = Ba | Bb | Bc | Bd | Be | Bf | Bg | Bh | Bi | Bj | Bk | Bl | Bm | Bn | Bo | Bp
  | Bq | Br | Bs | Bt | Bu | Bv | Bw | Bx | By | Bz | B2 | B3 | B4 | B5 | B6 | B7

b32Table : Vect 32 B32
b32Table = [Ba, Bb, Bc, Bd, Be, Bf, Bg, Bh, Bi, Bj, Bk, Bl, Bm, Bn, Bo, Bp,
            Bq, Br, Bs, Bt, Bu, Bv, Bw, Bx, By, Bz, B2, B3, B4, B5, B6, B7]

export
b32Char : B32 -> Char
b32Char Ba = 'a'
b32Char Bb = 'b'
b32Char Bc = 'c'
b32Char Bd = 'd'
b32Char Be = 'e'
b32Char Bf = 'f'
b32Char Bg = 'g'
b32Char Bh = 'h'
b32Char Bi = 'i'
b32Char Bj = 'j'
b32Char Bk = 'k'
b32Char Bl = 'l'
b32Char Bm = 'm'
b32Char Bn = 'n'
b32Char Bo = 'o'
b32Char Bp = 'p'
b32Char Bq = 'q'
b32Char Br = 'r'
b32Char Bs = 's'
b32Char Bt = 't'
b32Char Bu = 'u'
b32Char Bv = 'v'
b32Char Bw = 'w'
b32Char Bx = 'x'
b32Char By = 'y'
b32Char Bz = 'z'
b32Char B2 = '2'
b32Char B3 = '3'
b32Char B4 = '4'
b32Char B5 = '5'
b32Char B6 = '6'
b32Char B7 = '7'

export
charB32 : Char -> Lookup B32
charB32 'a' = Found Ba
charB32 'b' = Found Bb
charB32 'c' = Found Bc
charB32 'd' = Found Bd
charB32 'e' = Found Be
charB32 'f' = Found Bf
charB32 'g' = Found Bg
charB32 'h' = Found Bh
charB32 'i' = Found Bi
charB32 'j' = Found Bj
charB32 'k' = Found Bk
charB32 'l' = Found Bl
charB32 'm' = Found Bm
charB32 'n' = Found Bn
charB32 'o' = Found Bo
charB32 'p' = Found Bp
charB32 'q' = Found Bq
charB32 'r' = Found Br
charB32 's' = Found Bs
charB32 't' = Found Bt
charB32 'u' = Found Bu
charB32 'v' = Found Bv
charB32 'w' = Found Bw
charB32 'x' = Found Bx
charB32 'y' = Found By
charB32 'z' = Found Bz
charB32 '2' = Found B2
charB32 '3' = Found B3
charB32 '4' = Found B4
charB32 '5' = Found B5
charB32 '6' = Found B6
charB32 '7' = Found B7
charB32 _ = Missing

export
Eq B32 where
  a == b = b32Char a == b32Char b

||| The symbols a digest's last base32 character can be: its 256th bit and four zero bits of padding.
lastSymbolOk : B32 -> Bool
lastSymbolOk Ba = True
lastSymbolOk Bq = True
lastSymbolOk _ = False

||| The 52 symbols of a SHA-256: its 256 bits, most significant first, in groups of 5, the last padded with 4 zero
||| bits (so the last symbol is `a` or `q`). Opaque: made from a digest (`contentNameOf`) or read back (`parse`).
export
data ContentName : Type where
  MkContentName : Vect 52 B32 -> ContentName

export
contentSymbols : ContentName -> Vect 52 B32
contentSymbols (MkContentName v) = v

export
Eq ContentName where
  MkContentName a == MkContentName b = a == b

byteBits : Bits8 -> List Bool
byteBits b = map (\m => (b `div` m) `mod` 2 == 1) [128, 64, 32, 16, 8, 4, 2, 1]

-- Five bits, most significant first (missing bits are the padding zeros), as a symbol: `restrict` keeps the index
-- below 32 by construction.
symbolOf : List Bool -> B32
symbolOf bs = index (restrict 31 (natToInteger (go bs 0 (the Nat 5)))) b32Table
  where
    go : List Bool -> Nat -> Nat -> Nat
    go _ acc Z = acc
    go [] acc (S k) = go [] (acc * 2) k
    go (b :: rest) acc (S k) = go rest (acc * 2 + (if b then 1 else 0)) k

symbolsOf : (n : Nat) -> List Bool -> Vect n B32
symbolsOf Z _ = []
symbolsOf (S k) bs = symbolOf bs :: symbolsOf k (drop 5 bs)

||| A digest's content name.
export
contentNameOf : Digest -> ContentName
contentNameOf d = MkContentName (symbolsOf 52 (concatMap byteBits (bytesToList (digestBytes d))))

contentText : ContentName -> String
contentText (MkContentName v) = pack (map b32Char (toList v))

parseContent : String -> Lookup ContentName
parseContent s = if length s /= 52 then Missing else case exactly 52 (unpack s) of
  Found v => checkLast v
  Missing => Missing
  where
    exactly : (n : Nat) -> List Char -> Lookup (Vect n B32)
    exactly Z [] = Found []
    exactly Z (_ :: _) = Missing
    exactly (S _) [] = Missing
    exactly (S k) (c :: cs) = case charB32 c of
      Missing => Missing
      Found b => mapLookup (b ::) (exactly k cs)

    checkLast : Vect 52 B32 -> Lookup ContentName
    checkLast v = if lastSymbolOk (last v) then Found (MkContentName v) else Missing

------------------------------------------------------------------------------------------------------------------------
-- An author's names

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An author's name: 1 to 63 ASCII letters and digits, a letter first, and not one of the content prefixes, so it
||| is one segment of any name it appears in. Made only by `userName`.
export
data UserName : Type where
  MkUserName : String -> UserName

export
userNameText : UserName -> String
userNameText (MkUserName s) = s

export
Eq UserName where
  MkUserName a == MkUserName b = a == b

export
Ord UserName where
  compare (MkUserName a) (MkUserName b) = compare a b

||| The prefixes of content names, which no author's name may be.
export
contentPrefixes : List String
contentPrefixes = ["w", "a", "t", "st", "d", "s", "v"]

isAsciiLetter : Char -> Bool
isAsciiLetter c = orB (andB (c >= 'a') (c <= 'z')) (andB (c >= 'A') (c <= 'Z'))

isAsciiDigit : Char -> Bool
isAsciiDigit c = andB (c >= '0') (c <= '9')

isAlnum : Char -> Bool
isAlnum c = orB (isAsciiLetter c) (isAsciiDigit c)

||| Why a text is not an author's name.
public export
data UserNameFault
  = EmptyName
  | NotLetterFirst Char
  | NotLetterOrDigit Char
  | TooLong Nat
  | ReservedPrefix

-- The first character that is neither an ASCII letter nor a digit.
badChar : List Char -> Lookup Char
badChar [] = Missing
badChar (c :: cs) = if isAlnum c then badChar cs else Found c

-- The first segments of grizzle's own cluster-global role names: r_ (read), w_ (writer, also a content prefix), l_
-- (login). No author's name is one, so a role name's first segment says whose it is.
rolePrefixes : List String
rolePrefixes = ["r", "l"]

isReservedPrefix : String -> Bool
isReservedPrefix s = orB (isFound (findFirst (== s) contentPrefixes)) (isFound (findFirst (== s) rolePrefixes))

public export
data UserNameCheck = IsUserName UserName | NotUserName String UserNameFault

export
userName : String -> UserNameCheck
userName s = case unpack s of
  [] => NotUserName s EmptyName
  (c :: cs) =>
    if not (isAsciiLetter c) then NotUserName s (NotLetterFirst c)
    else case badChar cs of
      Found b => NotUserName s (NotLetterOrDigit b)
      Missing =>
        if length s > 63 then NotUserName s (TooLong (length s))
        else if isReservedPrefix s then NotUserName s ReservedPrefix
        else IsUserName (MkUserName s)

||| An installation's root: the name of its root schema layer, an author's name. Its internals live in the
||| PostgreSQL schema `__grizzle_<root>`.
=======
||| An installation's root: the name of its root schema layer, an author's name. Its internals live in the
||| PostgreSQL schema `__grizzle__<root>`.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| An installation's root: the name of its root schema layer, an author's name. Its internals live in the
||| PostgreSQL schema `__grizzle__<root>`.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| An installation's root: the name of its root schema layer, an author's name. Its internals live in the
||| PostgreSQL schema `__grizzle__<root>`.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| An installation's root: the name of its root schema layer, an author's name. Its internals live in the
||| PostgreSQL schema `__grizzle__<root>`.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
RootName : Type
RootName = UserName

------------------------------------------------------------------------------------------------------------------------
-- Objects

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The kinds of content-addressed objects, by prefix: write functions `w_`, apply functions `a_`, composite types
||| `t_`, staging tables `st_`, stored derived relations' tables `d_`, statements `s_` (protocol names) and the
||| verifier's prepared statements `v_`.
public export
data ContentKind = WriteFn | ApplyFn | CompositeType | StagingTable | StoredTable | Statement | VerifyPrepared

export
contentPrefix : ContentKind -> String
contentPrefix WriteFn = "w"
contentPrefix ApplyFn = "a"
contentPrefix CompositeType = "t"
contentPrefix StagingTable = "st"
contentPrefix StoredTable = "d"
contentPrefix Statement = "s"
contentPrefix VerifyPrepared = "v"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The leading tag of every class of generated name whose later parts vary (a content name's digest, a claim's or a
||| relation's author names), and the class it leads: the first part of its spelling, before `__`. The tags are proved
||| distinct from one another (`tagsDistinct`) and from every fixed name, whole or up to its first `__`
||| (`tagsNotFixed`), and each class states its tag against this table (a NameTag), so a class whose tag another class
||| or a fixed name already spells does not compile: no two classes can spell one identifier. (An internals table's
||| keys lead with the table's own fixed word, which no tag is.)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
public export
nameTags : List (String, String)
nameTags =
  [ ("w", "WriteFn"), ("a", "ApplyFn"), ("t", "CompositeType"), ("st", "StagingTable"), ("d", "StoredTable")
  , ("s", "Statement"), ("v", "VerifyPrepared"), ("cr", "ClaimReader"), ("cw", "ClaimWriter"), ("cd", "ClaimDomain")
  , ("ch", "ChangeTable"), ("pd", "ParameterDomain"), ("pc", "ParameterCheck"), ("kh", "ClockHead")
  , ("ks", "ClockStamp"), ("fd", "Founding"), ("i", "IndexContent"), ("j", "JudgeFn") ]

public export
tagListed : String -> String -> List (String, String) -> Bool
tagListed _ _ [] = False
tagListed t c ((u, d) :: rest) = if andB (u == t) (d == c) then True else tagListed t c rest

public export
tagFree : String -> List (String, String) -> Bool
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The classes of generated name a tag leads, one arm per class.
public export
data TagClass = TagWriteFn | TagApplyFn | TagCompositeType | TagStagingTable | TagStoredTable | TagStatement
              | TagVerifyPrepared | TagClaimReader | TagClaimWriter | TagClaimDomain | TagChangeTable
              | TagParameterDomain | TagParameterCheck | TagClockHead | TagClockStamp | TagFounding | TagIndexContent
              | TagJudgeFn | TagBarrierContent | TagRankTable | TagRankFunction

||| A class's rank: its place in the table, so two classes are one exactly when their ranks are (decided by the type
||| checker on the table, as `tagListed` is).
public export
tagClassRank : TagClass -> Nat
tagClassRank TagWriteFn = 0
tagClassRank TagApplyFn = 1
tagClassRank TagCompositeType = 2
tagClassRank TagStagingTable = 3
tagClassRank TagStoredTable = 4
tagClassRank TagStatement = 5
tagClassRank TagVerifyPrepared = 6
tagClassRank TagClaimReader = 7
tagClassRank TagClaimWriter = 8
tagClassRank TagClaimDomain = 9
tagClassRank TagChangeTable = 10
tagClassRank TagParameterDomain = 11
tagClassRank TagParameterCheck = 12
tagClassRank TagClockHead = 13
tagClassRank TagClockStamp = 14
tagClassRank TagFounding = 15
tagClassRank TagIndexContent = 16
tagClassRank TagJudgeFn = 17
tagClassRank TagBarrierContent = 18
tagClassRank TagRankTable = 19
tagClassRank TagRankFunction = 20

||| Each class's tag: its word, and the class it leads.
public export
nameTags : List (String, TagClass)
nameTags =
  [ ("w", TagWriteFn), ("a", TagApplyFn), ("t", TagCompositeType), ("st", TagStagingTable), ("d", TagStoredTable)
  , ("s", TagStatement), ("v", TagVerifyPrepared), ("cr", TagClaimReader), ("cw", TagClaimWriter), ("cd", TagClaimDomain)
  , ("ch", TagChangeTable), ("pd", TagParameterDomain), ("pc", TagParameterCheck), ("kh", TagClockHead)
  , ("ks", TagClockStamp), ("fd", TagFounding), ("i", TagIndexContent), ("j", TagJudgeFn), ("pb", TagBarrierContent)
  , ("rk", TagRankTable), ("rf", TagRankFunction) ]

public export
tagListed : String -> TagClass -> List (String, TagClass) -> Bool
tagListed _ _ [] = False
tagListed t c ((u, d) :: rest) = if andB (u == t) (tagClassRank d == tagClassRank c) then True else tagListed t c rest

public export
tagFree : String -> List (String, TagClass) -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
tagFree _ [] = True
tagFree t ((u, _) :: rest) = andB (u /= t) (tagFree t rest)

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
distinctTags : List (String, String) -> Bool
=======
distinctTags : List (String, TagClass) -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
distinctTags : List (String, TagClass) -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
distinctTags : List (String, TagClass) -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
distinctTags [] = True
distinctTags ((t, _) :: rest) = andB (tagFree t rest) (distinctTags rest)

0 tagsDistinct : distinctTags Grizzle.Name.nameTags = True
tagsDistinct = Refl

||| A class's leading tag, as the table of tags states it: its word and its class, with the table's proof that the word
||| is listed for that class.
public export
record NameTag where
  constructor MkNameTag
  word : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  cls : String
=======
  cls : TagClass
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  cls : TagClass
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  cls : TagClass
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  0 listed : tagListed word cls Grizzle.Name.nameTags = True

||| The kinds of content-addressed objects, by prefix: write functions `w_`, apply functions `a_`, composite types
||| `t_`, staging tables `st_`, stored derived relations' tables `d_`, statements `s_` (protocol names) and the
||| verifier's prepared statements `v_`, and a planned index whose name by its columns would pass NAMEDATALEN `i_`
||| (named by its definition, in its table's schema).
public export
data ContentKind = WriteFn | ApplyFn | CompositeType | StagingTable | StoredTable | Statement | VerifyPrepared
                 | ParameterDomain | ParameterCheck
                 | IndexContent
                 | JudgeFn
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
                 | BarrierContent
                 | RankTable | RankFunction
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 | BarrierContent
                 | RankTable | RankFunction
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 | BarrierContent
                 | RankTable | RankFunction
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A content kind's leading tag.
export
contentNameTag : ContentKind -> NameTag
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
contentNameTag WriteFn = MkNameTag "w" "WriteFn" Refl
contentNameTag ApplyFn = MkNameTag "a" "ApplyFn" Refl
contentNameTag CompositeType = MkNameTag "t" "CompositeType" Refl
contentNameTag StagingTable = MkNameTag "st" "StagingTable" Refl
contentNameTag StoredTable = MkNameTag "d" "StoredTable" Refl
contentNameTag Statement = MkNameTag "s" "Statement" Refl
contentNameTag VerifyPrepared = MkNameTag "v" "VerifyPrepared" Refl
contentNameTag ParameterDomain = MkNameTag "pd" "ParameterDomain" Refl
contentNameTag ParameterCheck = MkNameTag "pc" "ParameterCheck" Refl
contentNameTag IndexContent = MkNameTag "i" "IndexContent" Refl
contentNameTag JudgeFn = MkNameTag "j" "JudgeFn" Refl
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
contentNameTag WriteFn = MkNameTag "w" TagWriteFn Refl
contentNameTag ApplyFn = MkNameTag "a" TagApplyFn Refl
contentNameTag CompositeType = MkNameTag "t" TagCompositeType Refl
contentNameTag StagingTable = MkNameTag "st" TagStagingTable Refl
contentNameTag StoredTable = MkNameTag "d" TagStoredTable Refl
contentNameTag Statement = MkNameTag "s" TagStatement Refl
contentNameTag VerifyPrepared = MkNameTag "v" TagVerifyPrepared Refl
contentNameTag ParameterDomain = MkNameTag "pd" TagParameterDomain Refl
contentNameTag ParameterCheck = MkNameTag "pc" TagParameterCheck Refl
contentNameTag IndexContent = MkNameTag "i" TagIndexContent Refl
contentNameTag JudgeFn = MkNameTag "j" TagJudgeFn Refl
contentNameTag BarrierContent = MkNameTag "pb" TagBarrierContent Refl
contentNameTag RankTable = MkNameTag "rk" TagRankTable Refl
contentNameTag RankFunction = MkNameTag "rf" TagRankFunction Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
contentPrefix : ContentKind -> String
contentPrefix k = (contentNameTag k).word

||| Every content kind, each once.
allContentKinds : List ContentKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
allContentKinds = [WriteFn, ApplyFn, CompositeType, StagingTable, StoredTable, Statement, VerifyPrepared, ParameterDomain, ParameterCheck, IndexContent, JudgeFn]

||| The leading tags of the classes of author-named internals objects.
claimReaderTag, claimWriterTag, claimDomainTag, changeTableTag : NameTag
claimReaderTag = MkNameTag "cr" "ClaimReader" Refl
claimWriterTag = MkNameTag "cw" "ClaimWriter" Refl
claimDomainTag = MkNameTag "cd" "ClaimDomain" Refl
changeTableTag = MkNameTag "ch" "ChangeTable" Refl

||| The leading tags of a clock's head table and of its stamp function.
clockHeadTag, clockStampTag : NameTag
clockHeadTag = MkNameTag "kh" "ClockHead" Refl
clockStampTag = MkNameTag "ks" "ClockStamp" Refl

||| The leading tag of a write-once lock group's founding table and of its key and NOT NULLs.
foundingTag : NameTag
foundingTag = MkNameTag "fd" "Founding" Refl
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
allContentKinds = [WriteFn, ApplyFn, CompositeType, StagingTable, StoredTable, Statement, VerifyPrepared, ParameterDomain, ParameterCheck, IndexContent, JudgeFn, BarrierContent, RankTable, RankFunction]

||| The leading tags of the classes of author-named internals objects.
claimReaderTag, claimWriterTag, claimDomainTag, changeTableTag : NameTag
claimReaderTag = MkNameTag "cr" TagClaimReader Refl
claimWriterTag = MkNameTag "cw" TagClaimWriter Refl
claimDomainTag = MkNameTag "cd" TagClaimDomain Refl
changeTableTag = MkNameTag "ch" TagChangeTable Refl

||| The leading tags of a clock's head table and of its stamp function.
clockHeadTag, clockStampTag : NameTag
clockHeadTag = MkNameTag "kh" TagClockHead Refl
clockStampTag = MkNameTag "ks" TagClockStamp Refl

||| The leading tag of a write-once lock group's founding table and of its key and NOT NULLs.
foundingTag : NameTag
foundingTag = MkNameTag "fd" TagFounding Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

contentTag : ContentKind -> Nat
contentTag WriteFn = 0
contentTag ApplyFn = 1
contentTag CompositeType = 2
contentTag StagingTable = 3
contentTag StoredTable = 4
contentTag Statement = 5
contentTag VerifyPrepared = 6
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
contentTag ParameterDomain = 7
contentTag ParameterCheck = 8
contentTag IndexContent = 9
contentTag JudgeFn = 10
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
contentTag BarrierContent = 11
contentTag RankTable = 12
contentTag RankFunction = 13
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
contentTag BarrierContent = 11
contentTag RankTable = 12
contentTag RankFunction = 13
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
contentTag BarrierContent = 11
contentTag RankTable = 12
contentTag RankFunction = 13
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Equality by constructor, independent of the spelling, so the round-trip and collision checks test the speller.
export
Eq ContentKind where
  a == b = contentTag a == contentTag b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The internals every installation has, under fixed names in its `__grizzle_<root>` schema, and the columns grizzle
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A fixed word of a shaped name, in the role and schema namespaces: the login, reader, writer and psql login roles'
||| tags, the root-led roles' words, and the schemas' words.
public export
data ShapeWord
  = WLogin | WReadRole | WWriterRole | WPsqlLogin | WMaintainer | WPolicyReader | WInternals | WReaderOwner
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  | WGeneratedLead | WGrizzle | WReadSchema | WShared | WExtensions | WPublisher | WImporter | WPublished | WImports
=======
  | WGeneratedLead | WGrizzle | WReadSchema | WShared | WExtensions | WPublisher | WImporter | WPublished | WImports | WHub
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | WGeneratedLead | WGrizzle | WReadSchema | WShared | WExtensions | WPublisher | WImporter | WPublished | WImports | WHub
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | WGeneratedLead | WGrizzle | WReadSchema | WShared | WExtensions | WPublisher | WImporter | WPublished | WImports | WHub
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A shape word's text: the one place it is spelled.
public export
wordText : ShapeWord -> String
wordText WLogin = "l"
wordText WReadRole = "r"
wordText WWriterRole = "w"
wordText WPsqlLogin = "p"
wordText WMaintainer = "maintainer"
wordText WPolicyReader = "policy_reader"
wordText WInternals = "internals"
wordText WReaderOwner = "reader_owner"
wordText WGeneratedLead = ""
wordText WGrizzle = "grizzle"
wordText WReadSchema = "read"
wordText WShared = "shared"
wordText WExtensions = "extensions"
wordText WPublisher = "publisher"
wordText WImporter = "importer"
wordText WPublished = "published"
wordText WImports = "imports"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
wordText WHub = "hub"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
wordText WHub = "hub"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
wordText WHub = "hub"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A shaped name's spelling, its parts joined by `__`, indexed by how many authors' names it holds.
public export
data Shape : Nat -> Type where
  SEnd : Shape 0
  SWord : ShapeWord -> Shape n -> Shape n
  SAuthor : Shape n -> Shape (S n)

||| Every class of name in the cluster's role namespace (roles are the cluster's, so two installations' roles share it)
||| and the database's schema namespace.
public export
data ShapeClass
  = LoginRoleShape | ReadRoleShape | WriterRoleShape | PsqlLoginRoleShape | MaintainerRoleShape | PolicyReaderRoleShape
  | InternalsRoleShape | ReaderOwnerRoleShape | UserSchemaShape | InternalsSchemaShape | ReaderSchemaShape
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  | ExtensionsSchemaShape | PublisherRoleShape | ImportRoleShape | PublishedSchemaShape | ImportsSchemaShape
=======
  | ExtensionsSchemaShape | PublisherRoleShape | ImportRoleShape | PublishedSchemaShape | ImportsSchemaShape | HubRoleShape
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  | ExtensionsSchemaShape | PublisherRoleShape | ImportRoleShape | PublishedSchemaShape | ImportsSchemaShape | HubRoleShape
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  | ExtensionsSchemaShape | PublisherRoleShape | ImportRoleShape | PublishedSchemaShape | ImportsSchemaShape | HubRoleShape
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
shapeCode : ShapeClass -> Nat
shapeCode LoginRoleShape = 0
shapeCode ReadRoleShape = 1
shapeCode WriterRoleShape = 2
shapeCode PsqlLoginRoleShape = 3
shapeCode MaintainerRoleShape = 4
shapeCode PolicyReaderRoleShape = 5
shapeCode InternalsRoleShape = 6
shapeCode ReaderOwnerRoleShape = 7
shapeCode UserSchemaShape = 8
shapeCode InternalsSchemaShape = 9
shapeCode ReaderSchemaShape = 10
shapeCode ExtensionsSchemaShape = 11
shapeCode PublisherRoleShape = 12
shapeCode ImportRoleShape = 13
shapeCode PublishedSchemaShape = 14
shapeCode ImportsSchemaShape = 15
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
shapeCode HubRoleShape = 16
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
shapeCode HubRoleShape = 16
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
shapeCode HubRoleShape = 16
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| How many authors' names a class's spelling holds.
public export
authorsOf : ShapeClass -> Nat
authorsOf LoginRoleShape = 2
authorsOf ReadRoleShape = 2
authorsOf WriterRoleShape = 2
authorsOf PsqlLoginRoleShape = 2
authorsOf MaintainerRoleShape = 1
authorsOf PolicyReaderRoleShape = 1
authorsOf InternalsRoleShape = 1
authorsOf ReaderOwnerRoleShape = 1
authorsOf UserSchemaShape = 1
authorsOf InternalsSchemaShape = 1
authorsOf ReaderSchemaShape = 1
authorsOf ExtensionsSchemaShape = 0
authorsOf PublisherRoleShape = 1
authorsOf ImportRoleShape = 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
authorsOf HubRoleShape = 1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
authorsOf HubRoleShape = 1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
authorsOf HubRoleShape = 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
authorsOf PublishedSchemaShape = 1
authorsOf ImportsSchemaShape = 1

||| No author name starts with the empty segment. Shared objects have a fixed tail distinct
||| from every installation surface, even for installations called shared or extensions.
public export
generatedSchema : Shape n -> Shape n
generatedSchema = SWord WGeneratedLead . SWord WGrizzle

public export
rootSchema : Shape 0 -> Shape 1
rootSchema = generatedSchema . SAuthor

||| A class's shape: what `spelling` renders and `parse` matches, so the spelling is the shape by construction.
public export
shapeOf : (c : ShapeClass) -> Shape (authorsOf c)
shapeOf LoginRoleShape = SWord WLogin (SAuthor (SAuthor SEnd))
shapeOf ReadRoleShape = SWord WReadRole (SAuthor (SAuthor SEnd))
shapeOf WriterRoleShape = SWord WWriterRole (SAuthor (SAuthor SEnd))
shapeOf PsqlLoginRoleShape = SWord WPsqlLogin (SAuthor (SAuthor SEnd))
shapeOf MaintainerRoleShape = SAuthor (SWord WMaintainer SEnd)
shapeOf PolicyReaderRoleShape = SAuthor (SWord WPolicyReader SEnd)
shapeOf InternalsRoleShape = SAuthor (SWord WInternals SEnd)
shapeOf ReaderOwnerRoleShape = SAuthor (SWord WReaderOwner SEnd)
shapeOf UserSchemaShape = SAuthor SEnd
shapeOf InternalsSchemaShape = rootSchema SEnd
shapeOf ReaderSchemaShape = rootSchema (SWord WReadSchema SEnd)
shapeOf ExtensionsSchemaShape = generatedSchema (SWord WShared (SWord WExtensions SEnd))
shapeOf PublisherRoleShape = SAuthor (SWord WPublisher SEnd)
shapeOf ImportRoleShape = SAuthor (SWord WImporter SEnd)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
shapeOf HubRoleShape = SAuthor (SWord WHub SEnd)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
shapeOf HubRoleShape = SAuthor (SWord WHub SEnd)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
shapeOf HubRoleShape = SAuthor (SWord WHub SEnd)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
shapeOf PublishedSchemaShape = rootSchema (SWord WPublished SEnd)
shapeOf ImportsSchemaShape = rootSchema (SWord WImports SEnd)

||| A shape's segments, its authors' names filled in, in order.
public export
render : Shape n -> Vect n UserName -> List String
render SEnd [] = []
render (SWord w s) as = wordText w :: render s as
render (SAuthor s) (a :: as) = userNameText a :: render s as

||| Parts joined by `__`, which no part holds.
public export
underscored : List String -> String
underscored = joinBy "__"

||| The installed helpers: the IMMUTABLE SQL functions of the internals schema Scalar.Sql calls for what no PostgreSQL
||| expression states inline. Closed, and each one defined (Scalar.Helpers' helperDefinition is total over it), so a term
||| cannot call a helper no installation installs.
public export
data Helper
  = HelperResolveReference | HelperIsXsdPattern | HelperCutBefore | HelperCutFrom | HelperSetUnion
  | HelperSetIntersection | HelperSetDifference | HelperUtf8Bytes | HelperUtf8Text | HelperShardOf | HelperPlusMillis
  | HelperUtcHour

||| A helper's name in its internals schema.
public export
helperText : Helper -> String
helperText HelperResolveReference = "resolve_reference"
helperText HelperIsXsdPattern = "is_xsd_pattern"
helperText HelperCutBefore = "cut_before"
helperText HelperCutFrom = "cut_from"
helperText HelperSetUnion = "set_union"
helperText HelperSetIntersection = "set_intersection"
helperText HelperSetDifference = "set_difference"
helperText HelperUtf8Bytes = "utf8_bytes"
helperText HelperUtf8Text = "utf8_text"
helperText HelperShardOf = "shard_of"
helperText HelperPlusMillis = "plus_millis"
helperText HelperUtcHour = "utc_hour"

||| Every helper, each once, in installation order.
public export
allHelpers : List Helper
allHelpers =
  [ HelperResolveReference, HelperIsXsdPattern, HelperCutBefore, HelperCutFrom, HelperSetUnion, HelperSetIntersection
  , HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text, HelperShardOf, HelperPlusMillis, HelperUtcHour ]

-- A helper's fixed tag (Name's fixedTag), each its own.
helperTag : Helper -> Nat
helperTag HelperResolveReference = 18
helperTag HelperIsXsdPattern = 19
helperTag HelperCutBefore = 21
helperTag HelperCutFrom = 22
helperTag HelperSetUnion = 25
helperTag HelperSetIntersection = 26
helperTag HelperSetDifference = 27
helperTag HelperUtf8Bytes = 28
helperTag HelperUtf8Text = 29
helperTag HelperShardOf = 31
helperTag HelperPlusMillis = 32
helperTag HelperUtcHour = 33

export
Eq Helper where
  a == b = helperTag a == helperTag b

||| The internals every installation has, under fixed names in its `__grizzle__<root>` schema, and the columns grizzle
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
||| adds to tables (prefixed `__`, which no author's name can start with).
||| The helpers (Scalar.Sql's installed functions of what PostgreSQL has no expression for) are internals too.
public export
data FixedObj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  = FenceFn | DiagnoseFn | HandshakeFn | CacheProbeBumpFn | LeaseBindingFn | RecordPlanVerdictFn
  | InstallationTable | CacheProbeTable | BindingLeaseTable | PlanVerdictTable | BindingManifestTable
  | MigrationHistoryTable | FenceConstraint | XactColumn | MultiplicityColumn | WeightColumn | CacheProbeCount
  | HelperCollapse | HelperResolveReference | HelperIsXsdPattern | HelperUtf16Length | HelperCutBefore
  | HelperCutFrom | HelperAllen | HelperWall | HelperSetUnion | HelperSetIntersection | HelperSetDifference
  | HelperUtf8Bytes | HelperUtf8Text | HelperFrame | HelperShardOf | HelperPlusMillis | HelperUtcHour
  | ExtensionsSchema

export
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  = FenceFn | DiagnoseFn | HandshakeFn | CacheProbeBumpFn | LeaseBindingFn | RecordPlanVerdictFn | TransitionFn
  | InstallationTable | CacheProbeTable | BindingLeaseTable | PlanVerdictTable | BindingManifestTable
  | MigrationHistoryTable | GenerationTable | AcceptedContractTable | ContractTable | ContractMemberTable | FenceConstraint | TransitionConstraint | GuardConstraint | XactColumn | MultiplicityColumn | WeightColumn | CacheProbeCount
  -- a clock head's last stamp (Name.ClockHead)
  | ClockHeadColumn
  -- an installed helper (Helper), one arm for the closed set of them
  | FixedHelper Helper
  | ExtensionsSchema
  -- the internals tables' own columns: migration_history, installation, binding_lease, plan_verdict
  | HistoryOrdinal | HistoryFolder | HistoryFile | HistoryDigest | HistoryContract
  | InstallationId | InstallationState | InstallationAdviceMode
  | LeaseDeployment | MemberColumn | LoginColumn
  | VerdictMode | VerdictStatement | VerdictVerdict | VerdictNotes
  -- the printers' own PL/pgSQL locals and their statements' aliases and columns, `__` led so no author's name is one
  | LocalKeys | LocalTwice | LocalDiscard | LocalConstraint | LocalLock | LocalC | LocalV | LocalK | LocalL | LocalE
  | LocalId | LocalX | LocalD | LocalA | LocalR | LocalN | LocalP | LocalT
  -- the psql surface's large-object guard (Ddl.Reader), in its reader schema, and the constraint its refusal is raised under
  | LargeObjectGuardFn | LargeObjectConstraint
  -- a nested read's child statement's leading column: the 1-based ordinal of the parent row each child row belongs to
  | NestOrdinal
  -- a read's gate (Lower.Program): the internals function its gate statement calls, and the constraint it raises under
  | GateFn | GateConstraint
  -- the call gate every call locks before its prologue (Migrate.AdminFunctions.callGate)
  | CallGateView
  -- a load stage's columns (Lower.LoadStage): a row's document, its place in the stream, whether its document is settled
  | LoadDocument | LoadOrdinal | LoadSettled
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  -- a rank index's node table's own columns (Ddl.Rank): a node's level, and how many rows of its table its range holds
  | RankLevel | RankCount
  -- the watch hub's (Watch.Hub): its floor's one-row table, its column, key and NOT NULL, and its two functions
  | WatchFloorTable | WatchFloorColumn | WatchFloorKey | WatchFloorNotNull | WatchPollFn | WatchGcFn

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedText : FixedObj -> String
fixedText FenceFn = "fence"
fixedText DiagnoseFn = "diagnose"
fixedText HandshakeFn = "handshake"
fixedText CacheProbeBumpFn = "cache_probe_bump"
fixedText LeaseBindingFn = "lease_binding"
fixedText RecordPlanVerdictFn = "record_plan_verdict"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
fixedText TransitionFn = "transition"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fixedText TransitionFn = "transition"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fixedText TransitionFn = "transition"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fixedText TransitionFn = "transition"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedText InstallationTable = "installation"
fixedText CacheProbeTable = "cache_probe"
fixedText BindingLeaseTable = "binding_lease"
fixedText PlanVerdictTable = "plan_verdict"
fixedText BindingManifestTable = "binding_manifest"
fixedText MigrationHistoryTable = "migration_history"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fixedText FenceConstraint = "grizzle_fence"
fixedText XactColumn = "__xact"
fixedText MultiplicityColumn = "__cnt"
fixedText WeightColumn = "__w"
fixedText CacheProbeCount = "n"
fixedText HelperCollapse = "collapse"
fixedText HelperResolveReference = "resolve_reference"
fixedText HelperIsXsdPattern = "is_xsd_pattern"
fixedText HelperUtf16Length = "utf16_length"
fixedText HelperCutBefore = "cut_before"
fixedText HelperCutFrom = "cut_from"
fixedText HelperAllen = "allen"
fixedText HelperWall = "wall"
fixedText HelperSetUnion = "set_union"
fixedText HelperSetIntersection = "set_intersection"
fixedText HelperSetDifference = "set_difference"
fixedText HelperUtf8Bytes = "utf8_bytes"
fixedText HelperUtf8Text = "utf8_text"
fixedText HelperFrame = "frame"
fixedText HelperShardOf = "shard_of"
fixedText HelperPlusMillis = "plus_millis"
fixedText HelperUtcHour = "utc_hour"
-- the one database-wide schema of the extensions grizzle uses (pgvector): an extension exists once per database, so
-- every installation in it shares this schema, which no uninstall drops
fixedText ExtensionsSchema = "grizzle_extensions"

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedText GenerationTable = "generation"
fixedText AcceptedContractTable = "accepted_contract"
fixedText ContractTable = "contract"
fixedText ContractMemberTable = "contract_member"
fixedText FenceConstraint = "grizzle__fence"
fixedText TransitionConstraint = "grizzle__transition"
fixedText GuardConstraint = "grizzle__guard"
fixedText XactColumn = "__xact"
fixedText MultiplicityColumn = "__cnt"
fixedText ClockHeadColumn = "__head"
fixedText WeightColumn = "__w"
fixedText CacheProbeCount = "n"
fixedText (FixedHelper h) = helperText h
-- the one database-wide schema of the extensions grizzle uses (btree_gist, which every migration installs first,
-- Ddl.Alter InstallExtensions; pgvector's type is read from it): an extension exists once per database, so every
-- installation in it shares this schema, which no uninstall drops
fixedText ExtensionsSchema = underscored (render (shapeOf ExtensionsSchemaShape) [])
fixedText HistoryOrdinal = "ordinal"
fixedText HistoryFolder = "folder"
fixedText HistoryFile = "file"
fixedText HistoryDigest = "digest"
fixedText HistoryContract = "contract"
fixedText InstallationId = "id"
fixedText InstallationState = "state"
fixedText InstallationAdviceMode = "advice_mode"
fixedText LeaseDeployment = "deployment"
fixedText MemberColumn = "member"
fixedText LoginColumn = "login"
fixedText VerdictMode = "mode"
fixedText VerdictStatement = "statement"
fixedText VerdictVerdict = "verdict"
fixedText VerdictNotes = "notes"
fixedText LocalKeys = "__keys"
fixedText LocalTwice = "__twice"
fixedText LocalDiscard = "__n"
fixedText LocalConstraint = "__constraint"
fixedText LocalLock = "__lock"
fixedText LocalC = "__c"
fixedText LocalV = "__v"
fixedText LocalK = "__k"
fixedText LocalL = "__l"
fixedText LocalE = "__e"
fixedText LocalId = "__id"
fixedText LocalX = "__x"
fixedText LocalD = "__d"
fixedText LocalA = "__a"
fixedText LocalR = "__r"
fixedText LocalN = "__ns"
fixedText LocalP = "__p"
fixedText LocalT = "__t"
fixedText LargeObjectGuardFn = "no_large_object"
fixedText LargeObjectConstraint = "grizzle__large_object"
fixedText NestOrdinal = "__ordinal"
fixedText GateFn = "gate"
fixedText GateConstraint = "grizzle__gate"
fixedText CallGateView = "call_gate"
fixedText LoadDocument = "__document"
fixedText LoadOrdinal = "__o"
fixedText LoadSettled = "__settled"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea

||| Every fixed object, each once.
public export
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedText RankLevel = "__level"
fixedText RankCount = "__count"
fixedText WatchFloorTable = "watch_floor"
fixedText WatchFloorColumn = "floor"
fixedText WatchFloorKey = "watch_floor__pkey"
fixedText WatchFloorNotNull = "watch_floor__floor__not_null"
fixedText WatchPollFn = "watch_poll"
fixedText WatchGcFn = "watch_gc"

||| Every fixed object, each once.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
allFixed : List FixedObj
allFixed =
  [ FenceFn, DiagnoseFn, HandshakeFn, CacheProbeBumpFn, LeaseBindingFn, RecordPlanVerdictFn, InstallationTable
  , CacheProbeTable, BindingLeaseTable, PlanVerdictTable, BindingManifestTable, MigrationHistoryTable
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, HelperCollapse
  , HelperResolveReference, HelperIsXsdPattern, HelperUtf16Length, HelperCutBefore, HelperCutFrom, HelperAllen
  , HelperWall, HelperSetUnion, HelperSetIntersection, HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text, HelperFrame, HelperShardOf, HelperPlusMillis
  , HelperUtcHour, ExtensionsSchema ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, ClockHeadColumn, ExtensionsSchema
  , HistoryOrdinal, HistoryFolder, HistoryFile, HistoryDigest, HistoryContract, InstallationId, InstallationState
  , InstallationAdviceMode, LeaseDeployment, MemberColumn, VerdictMode, VerdictStatement, VerdictVerdict, VerdictNotes
  , GenerationTable, AcceptedContractTable, TransitionFn, TransitionConstraint, ContractTable, ContractMemberTable
  , LoginColumn, GuardConstraint
  , LocalKeys, LocalTwice, LocalDiscard, LocalConstraint, LocalLock, LocalC, LocalV, LocalK, LocalL, LocalE, LocalId
  , LocalX, LocalD, LocalA, LocalR, LocalN, LocalP, LocalT, LargeObjectGuardFn, LargeObjectConstraint, NestOrdinal, GateFn, GateConstraint, CallGateView
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , LoadDocument, LoadOrdinal, LoadSettled ]
=======
  , LoadDocument, LoadOrdinal, LoadSettled, RankLevel, RankCount
  , WatchFloorTable, WatchFloorColumn, WatchFloorKey, WatchFloorNotNull, WatchPollFn, WatchGcFn ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , LoadDocument, LoadOrdinal, LoadSettled, RankLevel, RankCount
  , WatchFloorTable, WatchFloorColumn, WatchFloorKey, WatchFloorNotNull, WatchPollFn, WatchGcFn ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , LoadDocument, LoadOrdinal, LoadSettled, RankLevel, RankCount
  , WatchFloorTable, WatchFloorColumn, WatchFloorKey, WatchFloorNotNull, WatchPollFn, WatchGcFn ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ map FixedHelper allHelpers

-- Whether no fixed name is `tag`, or begins with `tag` and `__`.
public export
notFixed : String -> Bool
notFixed t = all (\f => andB (fixedText f /= t) (not (Data.List.isPrefixOf (unpack (t ++ "__")) (unpack (fixedText f))))) allFixed

0 tagsNotFixed : all (\(t, _) => notFixed t) Grizzle.Name.nameTags = True
tagsNotFixed = Refl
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

fixedTag : FixedObj -> Nat
fixedTag FenceFn = 0
fixedTag DiagnoseFn = 1
fixedTag HandshakeFn = 2
fixedTag CacheProbeBumpFn = 3
fixedTag LeaseBindingFn = 4
fixedTag RecordPlanVerdictFn = 5
fixedTag InstallationTable = 6
fixedTag CacheProbeTable = 7
fixedTag BindingLeaseTable = 8
fixedTag PlanVerdictTable = 9
fixedTag BindingManifestTable = 10
fixedTag MigrationHistoryTable = 11
fixedTag FenceConstraint = 12
fixedTag XactColumn = 13
fixedTag MultiplicityColumn = 14
fixedTag WeightColumn = 15
fixedTag CacheProbeCount = 16
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fixedTag HelperCollapse = 17
fixedTag HelperResolveReference = 18
fixedTag HelperIsXsdPattern = 19
fixedTag HelperUtf16Length = 20
fixedTag HelperCutBefore = 21
fixedTag HelperCutFrom = 22
fixedTag HelperAllen = 23
fixedTag HelperWall = 24
fixedTag HelperSetUnion = 25
fixedTag HelperSetIntersection = 26
fixedTag HelperSetDifference = 27
fixedTag HelperUtf8Bytes = 28
fixedTag HelperUtf8Text = 29
fixedTag HelperFrame = 30
fixedTag HelperShardOf = 31
fixedTag HelperPlusMillis = 32
fixedTag HelperUtcHour = 33
fixedTag ExtensionsSchema = 34
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedTag (FixedHelper h) = helperTag h
fixedTag ExtensionsSchema = 34
fixedTag HistoryOrdinal = 35
fixedTag HistoryFolder = 36
fixedTag HistoryFile = 37
fixedTag HistoryDigest = 38
fixedTag HistoryContract = 39
fixedTag InstallationId = 40
fixedTag InstallationState = 41
fixedTag InstallationAdviceMode = 43
fixedTag LeaseDeployment = 44
fixedTag MemberColumn = 45
fixedTag VerdictMode = 46
fixedTag VerdictStatement = 47
fixedTag VerdictVerdict = 48
fixedTag VerdictNotes = 49
fixedTag GenerationTable = 50
fixedTag AcceptedContractTable = 51
fixedTag TransitionFn = 52
fixedTag TransitionConstraint = 53
fixedTag ContractTable = 54
fixedTag ContractMemberTable = 55
fixedTag LoginColumn = 56
fixedTag GuardConstraint = 57
fixedTag LocalKeys = 58
fixedTag LocalTwice = 59
fixedTag LocalDiscard = 60
fixedTag LocalConstraint = 61
fixedTag LocalLock = 62
fixedTag LocalC = 63
fixedTag LocalV = 64
fixedTag LocalK = 65
fixedTag LocalL = 66
fixedTag LocalE = 67
fixedTag LocalId = 68
fixedTag LocalX = 69
fixedTag LocalD = 70
fixedTag LocalA = 71
fixedTag LocalR = 72
fixedTag LocalN = 73
fixedTag LocalP = 74
fixedTag LocalT = 75
fixedTag LargeObjectGuardFn = 76
fixedTag LargeObjectConstraint = 77
fixedTag ClockHeadColumn = 78
fixedTag NestOrdinal = 79
fixedTag GateFn = 80
fixedTag GateConstraint = 81
fixedTag CallGateView = 82
fixedTag LoadDocument = 83
fixedTag LoadOrdinal = 84
fixedTag LoadSettled = 85
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedTag RankLevel = 86
fixedTag RankCount = 87
fixedTag WatchFloorTable = 88
fixedTag WatchFloorColumn = 89
fixedTag WatchFloorKey = 90
fixedTag WatchFloorNotNull = 91
fixedTag WatchPollFn = 92
fixedTag WatchGcFn = 93
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq FixedObj where
  a == b = fixedTag a == fixedTag b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Names derived from a table (or a domain) and its columns, by PostgreSQL's own suffixes.
public export
data DerivedKind = PrimaryKeyName | UniqueName | ForeignKeyName | CheckName | IndexName | ExclusionName | NotNullName
                 | PolicyName
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Names in a schema's namespace derived from a table and its parts, by PostgreSQL's own suffixes: the indexes (pg_class) of a
||| primary key `<table>__pkey`, a declared key `<table>__<key>__key`, an exclusion constraint `<table>__<name>__excl`
||| and a planned index `<table>__<column>...__idx`.
public export
data DerivedKind = PrimaryKeyName | UniqueName | IndexName | ExclusionName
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

export
derivedSuffix : DerivedKind -> String
derivedSuffix PrimaryKeyName = "pkey"
derivedSuffix UniqueName = "key"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
derivedSuffix ForeignKeyName = "fkey"
derivedSuffix CheckName = "check"
derivedSuffix IndexName = "idx"
derivedSuffix ExclusionName = "excl"
-- PostgreSQL's own spelling of a column's NOT NULL constraint: <table>_<column>_not_null.
derivedSuffix NotNullName = "not_null"
-- a row security policy (pg_policy), per table: <table>_<principal>_<select|insert|update|delete>_policy
derivedSuffix PolicyName = "policy"
=======
derivedSuffix IndexName = "idx"
derivedSuffix ExclusionName = "excl"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
derivedSuffix IndexName = "idx"
derivedSuffix ExclusionName = "excl"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
derivedSuffix IndexName = "idx"
derivedSuffix ExclusionName = "excl"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
derivedSuffix IndexName = "idx"
derivedSuffix ExclusionName = "excl"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

derivedTag : DerivedKind -> Nat
derivedTag PrimaryKeyName = 0
derivedTag UniqueName = 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
derivedTag ForeignKeyName = 2
derivedTag CheckName = 3
derivedTag IndexName = 4
derivedTag ExclusionName = 5
derivedTag NotNullName = 6
derivedTag PolicyName = 7
=======
derivedTag IndexName = 2
derivedTag ExclusionName = 3
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
derivedTag IndexName = 2
derivedTag ExclusionName = 3
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
derivedTag IndexName = 2
derivedTag ExclusionName = 3
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
derivedTag IndexName = 2
derivedTag ExclusionName = 3
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq DerivedKind where
  a == b = derivedTag a == derivedTag b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The content-addressed tables: staging tables (`st_`) and stored derived relations' tables (`d_`).
public export
data ContentTable = StagingTableOf | StoredTableOf

export
contentTableKind : ContentTable -> ContentKind
contentTableKind StagingTableOf = StagingTable
contentTableKind StoredTableOf = StoredTable

export
Eq ContentTable where
  StagingTableOf == StagingTableOf = True
  StoredTableOf == StoredTableOf = True
  _ == _ = False

||| What a derived name is derived from: an author's table (or domain) and the columns (or a tuple constraint's name),
||| or a content-addressed table and the ordinal of the constraint or index on it (its columns' names would not fit).
public export
data DerivedOn = OnUser UserName (List UserName) | OnContent ContentTable ContentName Bits32
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A name in one table's (or domain's) own namespace, which PostgreSQL keeps per table (pg_constraint's non-index
||| constraints, pg_policy): a declared constraint (a foreign key, a tuple CHECK) by its declaration's name alone; a
||| column's CHECK `<column>__<tag>__check`; a domain's CHECK `<tag>__check`; a column's NOT NULL `<column>__not_null`;
||| a row security policy `<principal>__<operation>__policy`.
public export
data TableConstraintName
  = DeclaredConstraint UserName
  | ColumnCheck UserName UserName
  | DomainCheck UserName
  | NotNullOf UserName
  | PolicyOf UserName UserName

export
Eq TableConstraintName where
  DeclaredConstraint a == DeclaredConstraint b = a == b
  ColumnCheck a x == ColumnCheck b y = andB (a == b) (x == y)
  DomainCheck a == DomainCheck b = a == b
  NotNullOf a == NotNullOf b = a == b
  PolicyOf a x == PolicyOf b y = andB (a == b) (x == y)
  _ == _ = False

||| A refusal an internals function raises itself, never a PostgreSQL error: the fence refusing a contract the
||| installation does not serve, the one state transition refusing a move from a state the installation is not in, and
||| the psql surface's guard refusing every read while the database stores a large object (Ddl.Reader), and a read's gate refusing a caller whose claims do not meet it.
||| Each is raised under its own SQLSTATE and constraint name, so a caller tells them apart by construction.
public export
data InternalRaise = FenceRefused | TransitionRefused | LargeObjectStored | GateRefused

||| The constraint name an internals refusal is raised under.
export
raiseConstraint : InternalRaise -> FixedObj
raiseConstraint FenceRefused = FenceConstraint
raiseConstraint TransitionRefused = TransitionConstraint
raiseConstraint LargeObjectStored = LargeObjectConstraint
raiseConstraint GateRefused = GateConstraint

||| An internals table: only these hold constraints of their own (no function, schema or column is a table).
public export
data InternalTable
  = TableMigrationHistory | TableInstallation | TableBindingLease | TablePlanVerdict | TableGeneration
  | TableAcceptedContract | TableCacheProbe | TableBindingManifest | TableContract | TableContractMember

||| Every internals table.
export
allInternalTables : List InternalTable
allInternalTables =
  [ TableMigrationHistory, TableInstallation, TableBindingLease, TablePlanVerdict, TableGeneration, TableAcceptedContract
  , TableCacheProbe, TableBindingManifest, TableContract, TableContractMember ]

||| The fixed object an internals table is.
export
internalTable : InternalTable -> FixedObj
internalTable TableMigrationHistory = MigrationHistoryTable
internalTable TableInstallation = InstallationTable
internalTable TableBindingLease = BindingLeaseTable
internalTable TablePlanVerdict = PlanVerdictTable
internalTable TableGeneration = GenerationTable
internalTable TableAcceptedContract = AcceptedContractTable
internalTable TableCacheProbe = CacheProbeTable
internalTable TableBindingManifest = BindingManifestTable
internalTable TableContract = ContractTable
internalTable TableContractMember = ContractMemberTable

export
Eq InternalTable where
  a == b = internalTable a == internalTable b

||| An internals table's column: only these stand in an internals table's constraint.
public export
data InternalColumn
  = ColOrdinal | ColFolder | ColFile | ColDigest | ColContract | ColId | ColState | ColAdviceMode
  | ColDeployment | ColMember | ColLogin | ColMode | ColStatement | ColVerdict | ColNotes | ColCount

||| Every internals column.
export
allInternalColumns : List InternalColumn
allInternalColumns =
  [ ColOrdinal, ColFolder, ColFile, ColDigest, ColContract, ColId, ColState, ColAdviceMode, ColDeployment
  , ColMember, ColLogin, ColMode, ColStatement, ColVerdict, ColNotes, ColCount ]

||| The fixed object an internals column is.
export
internalColumn : InternalColumn -> FixedObj
internalColumn ColOrdinal = HistoryOrdinal
internalColumn ColFolder = HistoryFolder
internalColumn ColFile = HistoryFile
internalColumn ColDigest = HistoryDigest
internalColumn ColContract = HistoryContract
internalColumn ColId = InstallationId
internalColumn ColState = InstallationState
internalColumn ColAdviceMode = InstallationAdviceMode
internalColumn ColDeployment = LeaseDeployment
internalColumn ColMember = MemberColumn
internalColumn ColLogin = LoginColumn
internalColumn ColMode = VerdictMode
internalColumn ColStatement = VerdictStatement
internalColumn ColVerdict = VerdictVerdict
internalColumn ColNotes = VerdictNotes
internalColumn ColCount = CacheProbeCount

export
Eq InternalColumn where
  a == b = internalColumn a == internalColumn b

||| A name of an internals table's own constraints, spelled as PostgreSQL spells a table's: its primary key
||| `<table>__pkey` and a UNIQUE `<table>__<column>[__<column>]__key` (indexes, so in the internals schema's relation
||| namespace); a column's NOT NULL `<column>__not_null`, a CHECK over one column `<table>__<column>__check` and a FOREIGN
||| KEY `<table>__<column>[__<column>]__fkey` (in the table's own constraint namespace).
public export
data InternalConstraintName
  = InternalPrimaryKey | InternalUnique (NonEmpty InternalColumn) | InternalNotNull InternalColumn
  | InternalCheck InternalColumn | InternalForeignKey (NonEmpty InternalColumn)

eqColumns : List InternalColumn -> List InternalColumn -> Bool
eqColumns [] [] = True
eqColumns (a :: as) (b :: bs) = andB (a == b) (eqColumns as bs)
eqColumns _ _ = False

export
Eq InternalConstraintName where
  InternalPrimaryKey == InternalPrimaryKey = True
  InternalUnique a == InternalUnique b = eqColumns (neToList a) (neToList b)
  InternalNotNull a == InternalNotNull b = a == b
  InternalCheck a == InternalCheck b = a == b
  InternalForeignKey a == InternalForeignKey b = eqColumns (neToList a) (neToList b)
  _ == _ = False

||| A fact the handshake function answers, one column of its result (`RETURNS TABLE`): the installation's mode and what
||| it recorded, the server's version, the planner settings a binding was verified under, the binding's stash, and the server's max_locks_per_transaction: a
||| transaction's share of the lock table, which a call's footprint is packed and admitted to (Grizzle.LockTable).
public export
data HandshakeFact
  = HandshakeMode | HandshakeRecorded | HandshakeServerVersionNum | HandshakePlanCacheMode | HandshakeJit | HandshakeGeqo
  | HandshakeGeqoThreshold | HandshakeJoinCollapseLimit | HandshakeFromCollapseLimit | HandshakeStash
  | HandshakeMaxLocksPerTransaction

||| Every handshake fact, in the result's column order.
public export
allHandshakeFacts : List1 HandshakeFact
allHandshakeFacts =
  HandshakeMode ::: [ HandshakeRecorded, HandshakeServerVersionNum, HandshakePlanCacheMode, HandshakeJit, HandshakeGeqo
  , HandshakeGeqoThreshold, HandshakeJoinCollapseLimit, HandshakeFromCollapseLimit, HandshakeStash
  , HandshakeMaxLocksPerTransaction ]

||| A handshake fact's column name, as PostgreSQL's settings name it.
export
handshakeText : HandshakeFact -> String
handshakeText HandshakeMode = "mode"
handshakeText HandshakeRecorded = "recorded"
handshakeText HandshakeServerVersionNum = "server_version_num"
handshakeText HandshakePlanCacheMode = "plan_cache_mode"
handshakeText HandshakeJit = "jit"
handshakeText HandshakeGeqo = "geqo"
handshakeText HandshakeGeqoThreshold = "geqo_threshold"
handshakeText HandshakeJoinCollapseLimit = "join_collapse_limit"
handshakeText HandshakeFromCollapseLimit = "from_collapse_limit"
handshakeText HandshakeStash = "stash"
handshakeText HandshakeMaxLocksPerTransaction = "max_locks_per_transaction"

export
Eq HandshakeFact where
  a == b = handshakeText a == handshakeText b

||| What a derived name in a schema's namespace is derived from: an author's table and the parts after it (a declared key's or
||| an exclusion constraint's name, an index's columns); or an index's columns some of which it stores descending (an
||| order mixing directions), each such column followed by the segment `0desc`, which no author's name can be (it
||| starts with a digit), so every name parses back to one index.
public export
data DerivedOn : Type where
  OnUser : UserName -> List UserName -> DerivedOn
  OnUserOrdered : UserName -> (cols : List (UserName, Bool)) -> (0 someDescending : any snd cols = True) -> DerivedOn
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

eqUserNames : List UserName -> List UserName -> Bool
eqUserNames [] [] = True
eqUserNames (a :: as) (b :: bs) = andB (a == b) (eqUserNames as bs)
eqUserNames _ _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
Eq DerivedOn where
  OnUser t cs == OnUser u ds = andB (t == u) (eqUserNames cs ds)
  OnContent k n i == OnContent l m j = andB (k == l) (andB (n == m) (i == j))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
eqOrdered : List (UserName, Bool) -> List (UserName, Bool) -> Bool
eqOrdered [] [] = True
eqOrdered ((a, x) :: as) ((b, y) :: bs) = andB (a == b) (andB (x == y) (eqOrdered as bs))
eqOrdered _ _ = False

||| An index's columns as its name derives from them: by the columns alone where none is stored descending, else each
||| with its direction.
export
indexOn : UserName -> List (UserName, Bool) -> DerivedOn
indexOn t cols with (any snd cols) proof p
  _ | True = OnUserOrdered t cols p
  _ | False = OnUser t (map fst cols)

export
Eq DerivedOn where
  OnUser t cs == OnUser u ds = andB (t == u) (eqUserNames cs ds)
  OnUserOrdered t cs _ == OnUserOrdered u ds _ = andB (t == u) (eqOrdered cs ds)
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
  _ == _ = False

||| Which claims setting a claim accessor reads: the read role's `grizzle_r.claims` (set by the prologue) or the writer
||| role's `grizzle_w.claims` (set by a write function from the prologue's).
public export
data ClaimSide = ReaderClaims | WriterClaims

export
Eq ClaimSide where
  ReaderClaims == ReaderClaims = True
  WriterClaims == WriterClaims = True
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A delta's sign: the rows a write removes (Δ⁻) or adds (Δ⁺).
public export
data DeltaSign = DeltaMinus | DeltaPlus

export
Eq DeltaSign where
  DeltaMinus == DeltaMinus = True
  DeltaPlus == DeltaPlus = True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whose clock a head table or a stamp function serves: a lock group's (its layer and name), whose stamps every
||| relation clocked under the group shares, or one stamped column's own (its relation's layer and name, and the
||| column).
public export
data ClockKey : Type where
  GroupClockKey : (layer : UserName) -> (group : UserName) -> ClockKey
  ColumnClockKey : (layer : UserName) -> (relation : UserName) -> (column : UserName) -> ClockKey

export
Eq ClockKey where
  GroupClockKey l g == GroupClockKey m h = andB (l == m) (g == h)
  ColumnClockKey l r c == ColumnClockKey m q d = andB (l == m) (andB (r == q) (c == d))
  _ == _ = False


||| A clock head table's columns: each column of the clock's key (the stamped relation's, by name), the head (its last
||| stamp, Fixed ClockHeadColumn) and the transaction that took it (Fixed XactColumn).
public export
data HeadColumn : Type where
  HeadKeyColumn : UserName -> HeadColumn
  HeadValueColumn : HeadColumn
  HeadXactColumn : HeadColumn

export
Eq HeadColumn where
  HeadKeyColumn a == HeadKeyColumn b = a == b
  HeadValueColumn == HeadValueColumn = True
  HeadXactColumn == HeadXactColumn = True
  _ == _ = False

||| A founding table's columns: each column of its write-once lock group's key (by name), and the transaction that
||| founded the key (Fixed XactColumn).
public export
data FoundingColumn : Type where
  FoundingKeyColumn : UserName -> FoundingColumn
  FoundingFounderColumn : FoundingColumn

export
Eq FoundingColumn where
  FoundingKeyColumn a == FoundingKeyColumn b = a == b
  FoundingFounderColumn == FoundingFounderColumn = True
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A change table's columns: the transaction that appended the row (Fixed XactColumn), and each route column (by the
||| watched relation's column it copies).
public export
data ChangeColumn : Type where
  ChangeXactColumn : ChangeColumn
  ChangeRouteColumn : UserName -> ChangeColumn

export
Eq ChangeColumn where
  ChangeXactColumn == ChangeXactColumn = True
  ChangeRouteColumn a == ChangeRouteColumn b = a == b
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a plan name PostgreSQL chooses names: an EXISTS sublink (`exists`), a set operation's leaf (`setop`).
public export
data PlannerPlanKind = SublinkPlan | SetopPlan

export
Eq PlannerPlanKind where
  SublinkPlan == SublinkPlan = True
  SetopPlan == SetopPlan = True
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
  _ == _ = False

||| Every object grizzle names.
public export
data Obj : Type where
  UserSchema : UserName -> Obj
  InternalsSchema : RootName -> Obj
  ||| An author's table, domain, composite or enumerated type, in the author's schema.
  UserRelation : UserName -> Obj
  UserColumn : UserName -> Obj
  ||| An author's declared function, in the author's schema.
  UserFunction : UserName -> Obj
  ||| A login of an installation: `l_<root>_<login>`. Roles are cluster-global, so every role grizzle makes is
  ||| named by its installation's root: two installations on one cluster never share a role or its memberships.
  LoginRole : RootName -> UserName -> Obj
  ||| The NOLOGIN role a grizzle role's calls run as: `r_<root>_<role>`.
  ReadRole : RootName -> UserName -> Obj
  ||| The role owning a grizzle role's write functions: `w_<root>_<role>`.
  WriterRole : RootName -> UserName -> Obj
  ||| The installation's maintainer, which migrations run as: `<root>_maintainer`.
  MaintainerRole : RootName -> Obj
  ||| The role reading the installation's policies: `<root>_policy_reader`.
  PolicyReaderRole : RootName -> Obj
  ||| The owner of the installation's functions and tables: `<root>_internals`.
  InternalsRole : RootName -> Obj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Fixed : FixedObj -> Obj
  Content : ContentKind -> ContentName -> Obj
  Derived : DerivedKind -> DerivedOn -> Obj
=======
=======
  ||| The installation's watch hub's login, which executes its two hub functions and reads nothing: `<root>__hub`.
  HubRole : RootName -> Obj
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The installation's watch hub's login, which executes its two hub functions and reads nothing: `<root>__hub`.
  HubRole : RootName -> Obj
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The installation's watch hub's login, which executes its two hub functions and reads nothing: `<root>__hub`.
  HubRole : RootName -> Obj
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A read-only psql login the schema declares: `p_<root>_<login>`.
  PsqlLoginRole : RootName -> UserName -> Obj
  ||| The NOLOGIN, SELECT-only owner of the installation's reader views and functions: `<root>__reader_owner`.
  ReaderOwnerRole : RootName -> Obj
  ||| The schema holding the installation's reader views and functions: `__grizzle__<root>__read`.
  ReaderSchema : RootName -> Obj
  ||| One principal's read of one relation in the reader schema (a view, or a function of its claims):
  ||| `<principal>__<relation>`.
  ReaderEntry : (principal : UserName) -> (relation : UserName) -> Obj
  ||| An MCP endpoint's SQL tool's cursor function in the reader schema, by its psql login: `__sql__<login>`. It leads
  ||| with `__`, which no entry (two author names, neither empty) can, so no entry is it.
  SqlToolFn : (login : UserName) -> Obj
  ||| The role owning an installation's source views, holding SELECT on the columns its publications project:
  ||| `<root>__publisher`.
  PublisherRole : RootName -> Obj
  ||| The role owning an installation's barrier views over its imports, holding SELECT on the source views offered to
  ||| it: `<root>__importer`.
  ImportRole : RootName -> Obj
  ||| The schema holding a publisher's source views, one per publication: `__grizzle__<root>__published`.
  PublishedSchema : RootName -> Obj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| The schema holding a consumer's barrier views, one per principal and imported relation: `__grizzle__<root>__imports`.
  ImportsSchema : RootName -> Obj
  ||| One publication's source view in its publisher's published schema, named by the publication.
  SourceView : (publication : UserName) -> Obj
  ||| One principal's barrier view over one imported relation in the consumer's imports schema:
  ||| `<principal>__<relation>`.
  BarrierView : (principal : UserName) -> (relation : UserName) -> Obj
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The schema holding a consumer's barrier views, one per read edge (publisher, consumer, principal, definition,
  ||| publication, heading, keys), each named by its content (`Content BarrierContent`): `__grizzle__<root>__imports`.
  ImportsSchema : RootName -> Obj
  ||| One publication's source view in its publisher's published schema, named by the publication.
  SourceView : (publication : UserName) -> Obj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Fixed : FixedObj -> Obj
  Content : ContentKind -> ContentName -> Obj
  Derived : DerivedKind -> DerivedOn -> Obj
  ||| A name in a table's (or domain's) own constraint namespace.
  TableConstraint : (on : UserName) -> TableConstraintName -> Obj
  ||| A constraint of an internals table (migration_history, installation, binding_lease, plan_verdict).
  InternalConstraint : (table : InternalTable) -> InternalConstraintName -> Obj
  ||| A column of the handshake function's result, in that function's own result namespace.
  HandshakeColumn : HandshakeFact -> Obj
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
  ||| A statement-local relation alias, by its occurrence number in the statement: `g_<n>`. No relation's name can
  ||| take this form (an author's name has no `_`; the internals' tables are digit-free words; content names are
  ||| t_/st_/d_ and 52 base32 characters), so a column reference qualified by an alias never binds a table's row.
  Alias : Bits32 -> Obj
  ||| A fenced sub-problem's name (a MATERIALIZED CTE, a LATERAL subquery under OFFSET 0), the plan name advice
  ||| targets: `q_<n>`.
  SubplanName : Bits32 -> Obj
  ||| A PL/pgSQL variable: `x_<n>`. No author's column has a `_`, so no variable shadows a column.
  Variable : Bits32 -> Obj
  ||| A function's parameter: `p_<n>`.
  ParamName : Bits32 -> Obj
  ||| An alias of the statements lowering wraps around a planned SELECT (a data-changing statement's target and
  ||| source, a capture): `l_<n>`, disjoint from the planner's `g_<n>`.
  LowerAlias : Bits32 -> Obj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A fenced sub-select's output column, by position: `c_<n>` (two relation occurrences inside one fence may share a
  ||| column name, so the parent reads q_<k>.c_<n>).
  FenceColumn : Bits32 -> Obj
  ||| The STABLE, fail-closed accessor of one claims field, in the internals schema: `cr_<claims>_<field>` over
  ||| grizzle_r.claims, `cw_<claims>_<field>` over grizzle_w.claims.
  ClaimAccessor : ClaimSide -> (claims : UserName) -> (field : UserName) -> Obj
  ||| A write function's delta of a relation, a statement-local name numbered by the function: `dm_<n>` (Δ⁻),
  ||| `dp_<n>` (Δ⁺); a number, not the relation's name, so relations of one name in two schema layers never collide.
  DeltaOf : DeltaSign -> Bits32 -> Obj
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A plan name PostgreSQL chooses itself (planner.c choose_plan_name), which complete advice states to target what it
  ||| plans there, numbered in planning order: an EXISTS sublink's `exists_<n>`, a set operation's leaf `setop_<n>`.
  PlannerPlan : PlannerPlanKind -> Bits32 -> Obj
  ||| PostgreSQL's alias of a subquery written without one (parse_relation.c): a UNION ALL's parent over its arms.
  UnnamedSubquery : Obj
  ||| A fenced sub-select's output column, by position: `c_<n>` (two relation occurrences inside one fence may share a
  ||| column name, so the parent reads q_<k>.c_<n>).
  FenceColumn : Bits32 -> Obj
  ||| A correlated rule's binding row's column, by its place (atom i's attribute at position j): `b__<i>__<j>`, spelled
  ||| by the local names' one scheme (underscored) so localIn reads it back; no other local name leads with `b`.
  BindingColumn : (atom : Nat) -> (position : Nat) -> Obj
  ||| The STABLE, fail-closed accessor of one claims field, in the internals schema: `cr_<claims>_<field>` over
  ||| grizzle_r.claims, `cw_<claims>_<field>` over grizzle_w.claims.
  ClaimAccessor : ClaimSide -> (claims : UserName) -> (field : UserName) -> Obj
  ||| The NOT NULL domain one claims field's accessors return, in the internals schema: `cd__<claims>__<field>` over the
  ||| field's declared type, so a claim missing from the claims raises in its accessor whatever type it has.
  ClaimDomain : (claims : UserName) -> (field : UserName) -> Obj
  ||| A relation's change table, the rows its writes changed, which live reads poll: `ch__<layer>__<relation>`, in the
  ||| installation's internals schema (N-TEMPORAL's live reads). The layer is part of it, as two layers of one
  ||| installation may each declare a relation of one name; `ch` leads it, so no user-named pair can spell another
  ||| object there (a claim domain is `cd__<claims>__<field>`).
  ChangeTable : (layer : UserName) -> (relation : UserName) -> Obj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| A change table's one index, on its transaction id alone: `ch__<layer>__<relation>__xid`, in the internals
  ||| schema's relation namespace, where an index lives. A change table has no key: it is insert-only, two statements
  ||| of one transaction may append one route, and a route's text may have no byte bound.
  ChangeTableIndex : (layer : UserName) -> (relation : UserName) -> Obj
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A change table's primary key (and its index), on its transaction and its route columns:
  ||| `ch__<layer>__<relation>__pkey`. A transaction appends a route once however many of its statements change it
  ||| (ON CONFLICT DO NOTHING under it), and the round reads a range of it by the transaction, its leading column.
  ChangeTableKey : (layer : UserName) -> (relation : UserName) -> Obj
  ||| A change table's NOT NULL of one column, in that table's own constraint namespace.
  ChangeNotNull : (layer : UserName) -> (relation : UserName) -> ChangeColumn -> Obj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A clock's head table, in the internals schema: its key columns (the clock's key) and the last stamp taken there
  ||| with the transaction that took it, one row per key: `kh__g__<layer>__<group>` or `kh__c__<layer>__<relation>__<column>`.
  ClockHead : ClockKey -> Obj
  ||| A clock's stamp function, in the internals schema: the stamp a write takes at a key, greatest(the transaction
  ||| time in microseconds, the head + 1), the head advanced to it; a transaction that stamped there already takes its
  ||| own stamp again: `ks__g__...` or `ks__c__...`.
  ClockStamp : ClockKey -> Obj
  ||| A clock head table's primary key (and its index), on the clock's key: `kh__...__pkey`.
  ClockHeadKey : ClockKey -> Obj
  ||| A clock head table's NOT NULL of one column, in that table's own constraint namespace.
  ClockHeadNotNull : ClockKey -> HeadColumn -> Obj
  ||| A write-once lock group's founding table, in the internals schema: one row per key the group was founded at, its
  ||| key columns and the transaction that founded it: `fd__<layer>__<group>`.
  Founding : (layer : UserName) -> (group : UserName) -> Obj
  ||| A founding table's primary key (and its index), on the group's key: `fd__<layer>__<group>__pkey`; a write that
  ||| inserts a member row at a key another transaction founded is refused under it (23503).
  FoundingKey : (layer : UserName) -> (group : UserName) -> Obj
  ||| A founding table's NOT NULL of one column, in that table's own constraint namespace.
  FoundingNotNull : (layer : UserName) -> (group : UserName) -> FoundingColumn -> Obj
  ||| A write function's OUT parameter, the column n of the one row its call answers: `o_<n>` (0 the commit mark, then
  ||| each read-back's columns in order). No author's column has a `_`, so no OUT parameter shadows a column.
  OutColumn : Bits32 -> Obj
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

export
Eq Obj where
  UserSchema a == UserSchema b = a == b
  InternalsSchema a == InternalsSchema b = a == b
  UserRelation a == UserRelation b = a == b
  UserColumn a == UserColumn b = a == b
  UserFunction a == UserFunction b = a == b
  LoginRole r a == LoginRole q b = andB (r == q) (a == b)
  ReadRole r a == ReadRole q b = andB (r == q) (a == b)
  WriterRole r a == WriterRole q b = andB (r == q) (a == b)
  MaintainerRole a == MaintainerRole b = a == b
  PolicyReaderRole a == PolicyReaderRole b = a == b
  InternalsRole a == InternalsRole b = a == b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Fixed a == Fixed b = a == b
  Content k a == Content l b = andB (k == l) (a == b)
  Derived k a == Derived l b = andB (k == l) (a == b)
=======
=======
  HubRole a == HubRole b = a == b
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  HubRole a == HubRole b = a == b
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  HubRole a == HubRole b = a == b
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  PsqlLoginRole r a == PsqlLoginRole q b = andB (r == q) (a == b)
  ReaderOwnerRole a == ReaderOwnerRole b = a == b
  ReaderSchema a == ReaderSchema b = a == b
  ReaderEntry p r == ReaderEntry q s = andB (p == q) (r == s)
  SqlToolFn a == SqlToolFn b = a == b
  PublisherRole a == PublisherRole b = a == b
  ImportRole a == ImportRole b = a == b
  PublishedSchema a == PublishedSchema b = a == b
  ImportsSchema a == ImportsSchema b = a == b
  SourceView a == SourceView b = a == b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  BarrierView p r == BarrierView q s = andB (p == q) (r == s)
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Fixed a == Fixed b = a == b
  Content k a == Content l b = andB (k == l) (a == b)
  Derived k a == Derived l b = andB (k == l) (a == b)
  TableConstraint t a == TableConstraint u b = andB (t == u) (a == b)
  InternalConstraint t a == InternalConstraint u b = andB (t == u) (a == b)
  HandshakeColumn a == HandshakeColumn b = a == b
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
  Alias a == Alias b = a == b
  SubplanName a == SubplanName b = a == b
  Variable a == Variable b = a == b
  ParamName a == ParamName b = a == b
  FenceColumn a == FenceColumn b = a == b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  LowerAlias a == LowerAlias b = a == b
  ClaimAccessor s c f == ClaimAccessor t d g = andB (s == t) (andB (c == d) (f == g))
  DeltaOf s r == DeltaOf t q = andB (s == t) (r == q)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  BindingColumn i j == BindingColumn k l = andB (i == k) (j == l)
  LowerAlias a == LowerAlias b = a == b
  PlannerPlan k a == PlannerPlan l b = andB (k == l) (a == b)
  UnnamedSubquery == UnnamedSubquery = True
  ClaimAccessor s c f == ClaimAccessor t d g = andB (s == t) (andB (c == d) (f == g))
  ClaimDomain c f == ClaimDomain d g = andB (c == d) (f == g)
  ChangeTable l a == ChangeTable m b = andB (l == m) (a == b)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ChangeTableIndex l a == ChangeTableIndex m b = andB (l == m) (a == b)
=======
  ChangeTableKey l a == ChangeTableKey m b = andB (l == m) (a == b)
  ChangeNotNull l a c == ChangeNotNull m b d = andB (andB (l == m) (a == b)) (c == d)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ChangeTableKey l a == ChangeTableKey m b = andB (l == m) (a == b)
  ChangeNotNull l a c == ChangeNotNull m b d = andB (andB (l == m) (a == b)) (c == d)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ChangeTableKey l a == ChangeTableKey m b = andB (l == m) (a == b)
  ChangeNotNull l a c == ChangeNotNull m b d = andB (andB (l == m) (a == b)) (c == d)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ClockHead k == ClockHead j = k == j
  ClockStamp k == ClockStamp j = k == j
  ClockHeadKey k == ClockHeadKey j = k == j
  ClockHeadNotNull k c == ClockHeadNotNull j d = andB (k == j) (c == d)
  Founding l g == Founding m h = andB (l == m) (g == h)
  FoundingKey l g == FoundingKey m h = andB (l == m) (g == h)
  FoundingNotNull l g c == FoundingNotNull m h d = andB (andB (l == m) (g == h)) (c == d)
  OutColumn a == OutColumn b = a == b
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
  _ == _ = False

||| PostgreSQL's namespaces, as grizzle's names fall into them. Index-backed constraints (primary keys, unique and
||| exclusion constraints) name their index too, so they share the relation namespace (pg_class, pg_type).
public export
data Space
  = SchemaSpace | RoleSpace | RelationSpace | ConstraintSpace | FunctionSpace | ColumnSpace | LocalSpace
  | StatementSpace | PreparedSpace | InternalColumnSpace | InternalRelationSpace | InternalFunctionSpace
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
  -- one table's (or domain's) own constraint namespace
  | TableConstraintSpace UserName
  -- one internals table's own constraint namespace
  | InternalTableConstraintSpace InternalTable
  -- one clock head table's own constraint namespace
  | ClockHeadConstraintSpace ClockKey
  -- one founding table's own constraint namespace (its layer and group)
  | FoundingConstraintSpace UserName UserName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  -- one change table's own constraint namespace (its layer and relation)
  | ChangeConstraintSpace UserName UserName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  -- one change table's own constraint namespace (its layer and relation)
  | ChangeConstraintSpace UserName UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  -- one change table's own constraint namespace (its layer and relation)
  | ChangeConstraintSpace UserName UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  -- the handshake function's result columns
  | HandshakeResultSpace
  -- the reader schema's views and functions (one entry per principal and relation, a view or a function)
  | ReaderSpace
  -- a publisher's published schema: its source views, one per publication
  | PublishedSpace
  -- a consumer's imports schema: its barrier views, one per principal and imported relation
  | ImportsSpace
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

export
Eq Space where
  SchemaSpace == SchemaSpace = True
  RoleSpace == RoleSpace = True
  RelationSpace == RelationSpace = True
  ConstraintSpace == ConstraintSpace = True
  FunctionSpace == FunctionSpace = True
  ColumnSpace == ColumnSpace = True
  LocalSpace == LocalSpace = True
  StatementSpace == StatementSpace = True
  PreparedSpace == PreparedSpace = True
  InternalColumnSpace == InternalColumnSpace = True
  InternalRelationSpace == InternalRelationSpace = True
  InternalFunctionSpace == InternalFunctionSpace = True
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
  TableConstraintSpace a == TableConstraintSpace b = a == b
  InternalTableConstraintSpace a == InternalTableConstraintSpace b = a == b
  ClockHeadConstraintSpace a == ClockHeadConstraintSpace b = a == b
  FoundingConstraintSpace l g == FoundingConstraintSpace m h = andB (l == m) (g == h)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ChangeConstraintSpace l g == ChangeConstraintSpace m h = andB (l == m) (g == h)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ChangeConstraintSpace l g == ChangeConstraintSpace m h = andB (l == m) (g == h)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ChangeConstraintSpace l g == ChangeConstraintSpace m h = andB (l == m) (g == h)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  HandshakeResultSpace == HandshakeResultSpace = True
  ReaderSpace == ReaderSpace = True
  PublishedSpace == PublishedSpace = True
  ImportsSpace == ImportsSpace = True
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
  _ == _ = False

-- Internals live in their own schema, so their namespaces are their own: an author's table may be named
-- `installation` and an author's function `fence`.
fixedSpace : FixedObj -> Space
fixedSpace FenceFn = InternalFunctionSpace
fixedSpace DiagnoseFn = InternalFunctionSpace
fixedSpace HandshakeFn = InternalFunctionSpace
fixedSpace CacheProbeBumpFn = InternalFunctionSpace
fixedSpace LeaseBindingFn = InternalFunctionSpace
fixedSpace RecordPlanVerdictFn = InternalFunctionSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
fixedSpace TransitionFn = InternalFunctionSpace
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fixedSpace TransitionFn = InternalFunctionSpace
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fixedSpace TransitionFn = InternalFunctionSpace
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fixedSpace TransitionFn = InternalFunctionSpace
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedSpace InstallationTable = InternalRelationSpace
fixedSpace CacheProbeTable = InternalRelationSpace
fixedSpace BindingLeaseTable = InternalRelationSpace
fixedSpace PlanVerdictTable = InternalRelationSpace
fixedSpace BindingManifestTable = InternalRelationSpace
fixedSpace MigrationHistoryTable = InternalRelationSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fixedSpace FenceConstraint = ConstraintSpace
fixedSpace XactColumn = ColumnSpace
fixedSpace MultiplicityColumn = ColumnSpace
fixedSpace WeightColumn = ColumnSpace
fixedSpace CacheProbeCount = InternalColumnSpace
fixedSpace HelperCollapse = InternalFunctionSpace
fixedSpace HelperResolveReference = InternalFunctionSpace
fixedSpace HelperIsXsdPattern = InternalFunctionSpace
fixedSpace HelperUtf16Length = InternalFunctionSpace
fixedSpace HelperCutBefore = InternalFunctionSpace
fixedSpace HelperCutFrom = InternalFunctionSpace
fixedSpace HelperAllen = InternalFunctionSpace
fixedSpace HelperWall = InternalFunctionSpace
fixedSpace HelperSetUnion = InternalFunctionSpace
fixedSpace HelperSetIntersection = InternalFunctionSpace
fixedSpace HelperSetDifference = InternalFunctionSpace
fixedSpace HelperUtf8Bytes = InternalFunctionSpace
fixedSpace HelperUtf8Text = InternalFunctionSpace
fixedSpace HelperFrame = InternalFunctionSpace
fixedSpace HelperShardOf = InternalFunctionSpace
fixedSpace HelperPlusMillis = InternalFunctionSpace
fixedSpace HelperUtcHour = InternalFunctionSpace
fixedSpace ExtensionsSchema = SchemaSpace
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedSpace GenerationTable = InternalRelationSpace
fixedSpace AcceptedContractTable = InternalRelationSpace
fixedSpace ContractTable = InternalRelationSpace
fixedSpace ContractMemberTable = InternalRelationSpace
fixedSpace FenceConstraint = ConstraintSpace
fixedSpace TransitionConstraint = ConstraintSpace
fixedSpace GuardConstraint = ConstraintSpace
fixedSpace LargeObjectGuardFn = InternalFunctionSpace
fixedSpace LargeObjectConstraint = ConstraintSpace
fixedSpace GateFn = InternalFunctionSpace
fixedSpace GateConstraint = ConstraintSpace
fixedSpace CallGateView = InternalRelationSpace
fixedSpace XactColumn = ColumnSpace
fixedSpace LoadDocument = ColumnSpace
fixedSpace LoadOrdinal = ColumnSpace
fixedSpace LoadSettled = ColumnSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedSpace RankLevel = ColumnSpace
fixedSpace RankCount = ColumnSpace
fixedSpace WatchFloorTable = InternalRelationSpace
fixedSpace WatchFloorColumn = InternalColumnSpace
fixedSpace WatchFloorKey = InternalRelationSpace
fixedSpace WatchFloorNotNull = ConstraintSpace
fixedSpace WatchPollFn = InternalFunctionSpace
fixedSpace WatchGcFn = InternalFunctionSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedSpace MultiplicityColumn = ColumnSpace
fixedSpace ClockHeadColumn = ColumnSpace
fixedSpace WeightColumn = ColumnSpace
fixedSpace CacheProbeCount = InternalColumnSpace
fixedSpace (FixedHelper _) = InternalFunctionSpace
fixedSpace ExtensionsSchema = SchemaSpace
fixedSpace HistoryOrdinal = InternalColumnSpace
fixedSpace HistoryFolder = InternalColumnSpace
fixedSpace HistoryFile = InternalColumnSpace
fixedSpace HistoryDigest = InternalColumnSpace
fixedSpace HistoryContract = InternalColumnSpace
fixedSpace InstallationId = InternalColumnSpace
fixedSpace InstallationState = InternalColumnSpace
fixedSpace InstallationAdviceMode = InternalColumnSpace
fixedSpace LeaseDeployment = InternalColumnSpace
fixedSpace MemberColumn = InternalColumnSpace
fixedSpace LoginColumn = InternalColumnSpace
fixedSpace LocalKeys = LocalSpace
fixedSpace LocalTwice = LocalSpace
fixedSpace LocalDiscard = LocalSpace
fixedSpace LocalConstraint = LocalSpace
fixedSpace LocalLock = LocalSpace
fixedSpace LocalC = LocalSpace
fixedSpace LocalV = LocalSpace
fixedSpace LocalK = LocalSpace
fixedSpace LocalL = LocalSpace
fixedSpace LocalE = LocalSpace
fixedSpace LocalId = LocalSpace
fixedSpace LocalX = LocalSpace
fixedSpace LocalD = LocalSpace
fixedSpace LocalA = LocalSpace
fixedSpace LocalR = LocalSpace
fixedSpace LocalN = LocalSpace
fixedSpace LocalP = LocalSpace
fixedSpace LocalT = LocalSpace
fixedSpace NestOrdinal = LocalSpace
fixedSpace VerdictMode = InternalColumnSpace
fixedSpace VerdictStatement = InternalColumnSpace
fixedSpace VerdictVerdict = InternalColumnSpace
fixedSpace VerdictNotes = InternalColumnSpace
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

contentSpace : ContentKind -> Space
contentSpace WriteFn = InternalFunctionSpace
contentSpace ApplyFn = InternalFunctionSpace
contentSpace CompositeType = InternalRelationSpace
contentSpace StagingTable = InternalRelationSpace
contentSpace StoredTable = InternalRelationSpace
contentSpace Statement = StatementSpace
contentSpace VerifyPrepared = PreparedSpace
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
contentSpace ParameterDomain = InternalRelationSpace
contentSpace ParameterCheck = ConstraintSpace
contentSpace IndexContent = RelationSpace
contentSpace JudgeFn = InternalFunctionSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
contentSpace BarrierContent = ImportsSpace
contentSpace RankTable = InternalRelationSpace
contentSpace RankFunction = InternalFunctionSpace
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
contentSpace BarrierContent = ImportsSpace
contentSpace RankTable = InternalRelationSpace
contentSpace RankFunction = InternalFunctionSpace
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
contentSpace BarrierContent = ImportsSpace
contentSpace RankTable = InternalRelationSpace
contentSpace RankFunction = InternalFunctionSpace
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

derivedSpace : DerivedKind -> Space
derivedSpace PrimaryKeyName = RelationSpace
derivedSpace UniqueName = RelationSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
derivedSpace ForeignKeyName = ConstraintSpace
derivedSpace CheckName = ConstraintSpace
derivedSpace IndexName = RelationSpace
derivedSpace ExclusionName = RelationSpace
derivedSpace NotNullName = ConstraintSpace
derivedSpace PolicyName = ConstraintSpace
=======
derivedSpace IndexName = RelationSpace
derivedSpace ExclusionName = RelationSpace
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
derivedSpace IndexName = RelationSpace
derivedSpace ExclusionName = RelationSpace
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
derivedSpace IndexName = RelationSpace
derivedSpace ExclusionName = RelationSpace
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
derivedSpace IndexName = RelationSpace
derivedSpace ExclusionName = RelationSpace
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The namespace an object's name lives in.
export
spaceOf : Obj -> Space
spaceOf (UserSchema _) = SchemaSpace
spaceOf (InternalsSchema _) = SchemaSpace
spaceOf (UserRelation _) = RelationSpace
spaceOf (UserColumn _) = ColumnSpace
spaceOf (UserFunction _) = FunctionSpace
spaceOf (LoginRole _ _) = RoleSpace
spaceOf (ReadRole _ _) = RoleSpace
spaceOf (WriterRole _ _) = RoleSpace
spaceOf (MaintainerRole _) = RoleSpace
spaceOf (PolicyReaderRole _) = RoleSpace
spaceOf (InternalsRole _) = RoleSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
spaceOf (Fixed f) = fixedSpace f
spaceOf (Content k _) = contentSpace k
spaceOf (Derived k _) = derivedSpace k
=======
=======
spaceOf (HubRole _) = RoleSpace
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spaceOf (HubRole _) = RoleSpace
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spaceOf (HubRole _) = RoleSpace
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spaceOf (PsqlLoginRole _ _) = RoleSpace
spaceOf (ReaderOwnerRole _) = RoleSpace
spaceOf (ReaderSchema _) = SchemaSpace
spaceOf (ReaderEntry _ _) = ReaderSpace
spaceOf (SqlToolFn _) = ReaderSpace
spaceOf (PublisherRole _) = RoleSpace
spaceOf (ImportRole _) = RoleSpace
spaceOf (PublishedSchema _) = SchemaSpace
spaceOf (ImportsSchema _) = SchemaSpace
spaceOf (SourceView _) = PublishedSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
spaceOf (BarrierView _ _) = ImportsSpace
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spaceOf (Fixed f) = fixedSpace f
spaceOf (Content k _) = contentSpace k
spaceOf (Derived k _) = derivedSpace k
spaceOf (TableConstraint t _) = TableConstraintSpace t
spaceOf (InternalConstraint _ InternalPrimaryKey) = InternalRelationSpace
spaceOf (InternalConstraint _ (InternalUnique _)) = InternalRelationSpace
spaceOf (InternalConstraint t (InternalNotNull _)) = InternalTableConstraintSpace t
spaceOf (InternalConstraint t (InternalCheck _)) = InternalTableConstraintSpace t
spaceOf (InternalConstraint t (InternalForeignKey _)) = InternalTableConstraintSpace t
spaceOf (HandshakeColumn _) = HandshakeResultSpace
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
spaceOf (Alias _) = LocalSpace
spaceOf (SubplanName _) = LocalSpace
spaceOf (Variable _) = LocalSpace
spaceOf (ParamName _) = LocalSpace
spaceOf (FenceColumn _) = LocalSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
spaceOf (LowerAlias _) = LocalSpace
spaceOf (ClaimAccessor _ _ _) = InternalFunctionSpace
spaceOf (DeltaOf _ _) = LocalSpace
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spaceOf (BindingColumn _ _) = LocalSpace
spaceOf (LowerAlias _) = LocalSpace
spaceOf (PlannerPlan _ _) = LocalSpace
spaceOf UnnamedSubquery = LocalSpace
spaceOf (ClaimAccessor _ _ _) = InternalFunctionSpace
spaceOf (ClaimDomain _ _) = InternalRelationSpace
spaceOf (ChangeTable _ _) = InternalRelationSpace
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
spaceOf (ChangeTableIndex _ _) = InternalRelationSpace
=======
spaceOf (ChangeTableKey _ _) = InternalRelationSpace
spaceOf (ChangeNotNull l r _) = ChangeConstraintSpace l r
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spaceOf (ChangeTableKey _ _) = InternalRelationSpace
spaceOf (ChangeNotNull l r _) = ChangeConstraintSpace l r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spaceOf (ChangeTableKey _ _) = InternalRelationSpace
spaceOf (ChangeNotNull l r _) = ChangeConstraintSpace l r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spaceOf (ClockHead _) = InternalRelationSpace
spaceOf (ClockStamp _) = InternalFunctionSpace
spaceOf (ClockHeadKey _) = InternalRelationSpace
spaceOf (ClockHeadNotNull k _) = ClockHeadConstraintSpace k
spaceOf (Founding _ _) = InternalRelationSpace
spaceOf (FoundingKey _ _) = InternalRelationSpace
spaceOf (FoundingNotNull l g _) = FoundingConstraintSpace l g
spaceOf (OutColumn _) = LocalSpace

||| Whether a namespace holds tag-led names (the installation's internals relations, functions and columns, and the
||| statement and prepared names): there every name leads with a listed tag or a fixed word, never an author's name.
public export
tagLed : Space -> Bool
tagLed InternalRelationSpace = True
tagLed InternalFunctionSpace = True
tagLed InternalColumnSpace = True
tagLed StatementSpace = True
tagLed PreparedSpace = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
tagLed ImportsSpace = True
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
tagLed ImportsSpace = True
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tagLed ImportsSpace = True
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
tagLed _ = False

||| One part of a shape, for the disjointness proofs: a fixed word, or an author's name.
public export
data Part = Word ShapeWord | AuthorPart

public export
partsOf : Shape n -> List Part
partsOf SEnd = []
partsOf (SWord w s) = Word w :: partsOf s
partsOf (SAuthor s) = AuthorPart :: partsOf s

||| Whether a word could be an author's name.
public export
authorWord : String -> Bool
authorWord w = case nameRule w of
  FollowsNameRule => True
  BreaksNameRule _ => False

||| Whether two parts can spell one segment: two words when equal; a word and an author's name when the word could be
||| an author's name (a principal may be called `reader`); two authors' names always.
public export
partsMeet : Part -> Part -> Bool
partsMeet (Word a) (Word b) = wordText a == wordText b
partsMeet (Word a) AuthorPart = authorWord (wordText a)
partsMeet AuthorPart (Word b) = authorWord (wordText b)
partsMeet AuthorPart AuthorPart = True

||| Whether two shapes can spell one name: as many parts, each pair able to meet.
public export
shapesMeet : List Part -> List Part -> Bool
shapesMeet [] [] = True
shapesMeet (a :: as) (b :: bs) = andB (partsMeet a b) (shapesMeet as bs)
shapesMeet _ _ = False

public export
shapeApart : List Part -> List ShapeClass -> Bool
shapeApart _ [] = True
shapeApart x (c :: rest) = andB (not (shapesMeet x (partsOf (shapeOf c)))) (shapeApart x rest)

public export
shapesDisjoint : List ShapeClass -> Bool
shapesDisjoint [] = True
shapesDisjoint (c :: rest) = andB (shapeApart (partsOf (shapeOf c)) rest) (shapesDisjoint rest)

public export
shapeListed : ShapeClass -> List ShapeClass -> Bool
shapeListed _ [] = False
shapeListed c (d :: rest) = if shapeCode c == shapeCode d then True else shapeListed c rest

||| Every class of the cluster's role namespace.
public export
roleShapes : List ShapeClass
roleShapes =
  [ LoginRoleShape, ReadRoleShape, WriterRoleShape, PsqlLoginRoleShape, MaintainerRoleShape, PolicyReaderRoleShape
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , InternalsRoleShape, ReaderOwnerRoleShape, PublisherRoleShape, ImportRoleShape ]
=======
  , InternalsRoleShape, ReaderOwnerRoleShape, PublisherRoleShape, ImportRoleShape, HubRoleShape ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , InternalsRoleShape, ReaderOwnerRoleShape, PublisherRoleShape, ImportRoleShape, HubRoleShape ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , InternalsRoleShape, ReaderOwnerRoleShape, PublisherRoleShape, ImportRoleShape, HubRoleShape ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every class of the database's schema namespace.
public export
schemaShapes : List ShapeClass
schemaShapes = [UserSchemaShape, InternalsSchemaShape, ReaderSchemaShape, ExtensionsSchemaShape, PublishedSchemaShape, ImportsSchemaShape]

||| Whether a shape's words join unambiguously by `__`: each word is empty, or holds no `__` and neither begins nor ends
||| with `_` (an author's name never does either, by the name rule), so every `__` of a spelling is a joint.
public export
cleanWord : String -> Bool
cleanWord w = case unpack w of
  [] => True
  cs => andB (not (Data.List.isPrefixOf ['_'] cs)) (andB (not (Data.List.isSuffixOf ['_'] cs)) (not (Data.List.isInfixOf ['_', '_'] cs)))

public export
cleanShapes : List ShapeClass -> Bool
cleanShapes = all (\c => all (\p => case p of { Word w => cleanWord (wordText w); AuthorPart => True }) (partsOf (shapeOf c)))

0 shapesClean : andB (cleanShapes Grizzle.Name.roleShapes) (cleanShapes Grizzle.Name.schemaShapes) = True
shapesClean = Refl

0 roleShapesDisjoint : shapesDisjoint Grizzle.Name.roleShapes = True
roleShapesDisjoint = Refl

0 schemaShapesDisjoint : shapesDisjoint Grizzle.Name.schemaShapes = True
schemaShapesDisjoint = Refl

||| A namespace's classes by shape, where its names are shaped by authors' names in more than their first part.
public export
shapesOf : Space -> List ShapeClass
shapesOf RoleSpace = roleShapes
shapesOf SchemaSpace = schemaShapes
shapesOf _ = []

||| Whether a namespace's names are led by neither a tag nor a shape.
public export
freeSpace : Space -> Bool
freeSpace sp = andB (not (tagLed sp)) (isNil (shapesOf sp))

||| How a name begins, in its namespace: by a listed tag, by a fixed word, by its class's listed shape (in the role and
||| schema namespaces, whose shapes are proved disjoint), or (only where neither tags nor shapes lead) by anything
||| else, an author's name, a derived suffix's stem, a number's letter. The tags are distinct from one another and from
||| every fixed word (`tagsDistinct`, `tagsNotFixed`), and `Untagged` needs its namespace's proof that no tag leads
||| there, so no author-led or suffix-shaped class (the first change table spelling, `<relation>__changed`) can be
||| put in a namespace a tag leads: `leadOf` would not compile.
public export
data Lead : Space -> Type where
  ByTag : NameTag -> (0 _ : isNil (shapesOf sp) = True) -> Lead sp
  ByFixed : FixedObj -> (0 _ : isNil (shapesOf sp) = True) -> Lead sp
  ByShape : (cls : ShapeClass) -> (0 _ : shapeListed cls (shapesOf sp) = True) -> Lead sp
  Untagged : (0 _ : freeSpace sp = True) -> Lead sp

contentLead : (k : ContentKind) -> Lead (contentSpace k)
contentLead WriteFn = ByTag (contentNameTag WriteFn) Refl
contentLead ApplyFn = ByTag (contentNameTag ApplyFn) Refl
contentLead CompositeType = ByTag (contentNameTag CompositeType) Refl
contentLead StagingTable = ByTag (contentNameTag StagingTable) Refl
contentLead StoredTable = ByTag (contentNameTag StoredTable) Refl
contentLead Statement = ByTag (contentNameTag Statement) Refl
contentLead VerifyPrepared = ByTag (contentNameTag VerifyPrepared) Refl
contentLead ParameterDomain = ByTag (contentNameTag ParameterDomain) Refl
contentLead ParameterCheck = ByTag (contentNameTag ParameterCheck) Refl
contentLead IndexContent = ByTag (contentNameTag IndexContent) Refl
contentLead JudgeFn = ByTag (contentNameTag JudgeFn) Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
contentLead BarrierContent = ByTag (contentNameTag BarrierContent) Refl
contentLead RankTable = ByTag (contentNameTag RankTable) Refl
contentLead RankFunction = ByTag (contentNameTag RankFunction) Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
contentLead BarrierContent = ByTag (contentNameTag BarrierContent) Refl
contentLead RankTable = ByTag (contentNameTag RankTable) Refl
contentLead RankFunction = ByTag (contentNameTag RankFunction) Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
contentLead BarrierContent = ByTag (contentNameTag BarrierContent) Refl
contentLead RankTable = ByTag (contentNameTag RankTable) Refl
contentLead RankFunction = ByTag (contentNameTag RankFunction) Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

fixedLead : (f : FixedObj) -> Lead (fixedSpace f)
fixedLead FenceFn = ByFixed FenceFn Refl
fixedLead DiagnoseFn = ByFixed DiagnoseFn Refl
fixedLead HandshakeFn = ByFixed HandshakeFn Refl
fixedLead CacheProbeBumpFn = ByFixed CacheProbeBumpFn Refl
fixedLead LeaseBindingFn = ByFixed LeaseBindingFn Refl
fixedLead RecordPlanVerdictFn = ByFixed RecordPlanVerdictFn Refl
fixedLead TransitionFn = ByFixed TransitionFn Refl
fixedLead InstallationTable = ByFixed InstallationTable Refl
fixedLead CacheProbeTable = ByFixed CacheProbeTable Refl
fixedLead BindingLeaseTable = ByFixed BindingLeaseTable Refl
fixedLead PlanVerdictTable = ByFixed PlanVerdictTable Refl
fixedLead BindingManifestTable = ByFixed BindingManifestTable Refl
fixedLead MigrationHistoryTable = ByFixed MigrationHistoryTable Refl
fixedLead GenerationTable = ByFixed GenerationTable Refl
fixedLead AcceptedContractTable = ByFixed AcceptedContractTable Refl
fixedLead ContractTable = ByFixed ContractTable Refl
fixedLead ContractMemberTable = ByFixed ContractMemberTable Refl
fixedLead FenceConstraint = ByFixed FenceConstraint Refl
fixedLead TransitionConstraint = ByFixed TransitionConstraint Refl
fixedLead GuardConstraint = ByFixed GuardConstraint Refl
fixedLead LargeObjectGuardFn = ByFixed LargeObjectGuardFn Refl
fixedLead LargeObjectConstraint = ByFixed LargeObjectConstraint Refl
fixedLead GateFn = ByFixed GateFn Refl
fixedLead GateConstraint = ByFixed GateConstraint Refl
fixedLead CallGateView = ByFixed CallGateView Refl
fixedLead XactColumn = ByFixed XactColumn Refl
fixedLead LoadDocument = ByFixed LoadDocument Refl
fixedLead LoadOrdinal = ByFixed LoadOrdinal Refl
fixedLead LoadSettled = ByFixed LoadSettled Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedLead RankLevel = ByFixed RankLevel Refl
fixedLead RankCount = ByFixed RankCount Refl
fixedLead WatchFloorTable = ByFixed WatchFloorTable Refl
fixedLead WatchFloorColumn = ByFixed WatchFloorColumn Refl
fixedLead WatchFloorKey = ByFixed WatchFloorKey Refl
fixedLead WatchFloorNotNull = ByFixed WatchFloorNotNull Refl
fixedLead WatchPollFn = ByFixed WatchPollFn Refl
fixedLead WatchGcFn = ByFixed WatchGcFn Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedLead MultiplicityColumn = ByFixed MultiplicityColumn Refl
fixedLead ClockHeadColumn = ByFixed ClockHeadColumn Refl
fixedLead WeightColumn = ByFixed WeightColumn Refl
fixedLead CacheProbeCount = ByFixed CacheProbeCount Refl
fixedLead (FixedHelper h) = ByFixed (FixedHelper h) Refl
fixedLead ExtensionsSchema = ByShape ExtensionsSchemaShape Refl
fixedLead HistoryOrdinal = ByFixed HistoryOrdinal Refl
fixedLead HistoryFolder = ByFixed HistoryFolder Refl
fixedLead HistoryFile = ByFixed HistoryFile Refl
fixedLead HistoryDigest = ByFixed HistoryDigest Refl
fixedLead HistoryContract = ByFixed HistoryContract Refl
fixedLead InstallationId = ByFixed InstallationId Refl
fixedLead InstallationState = ByFixed InstallationState Refl
fixedLead InstallationAdviceMode = ByFixed InstallationAdviceMode Refl
fixedLead LeaseDeployment = ByFixed LeaseDeployment Refl
fixedLead MemberColumn = ByFixed MemberColumn Refl
fixedLead LoginColumn = ByFixed LoginColumn Refl
fixedLead LocalKeys = ByFixed LocalKeys Refl
fixedLead LocalTwice = ByFixed LocalTwice Refl
fixedLead LocalDiscard = ByFixed LocalDiscard Refl
fixedLead LocalConstraint = ByFixed LocalConstraint Refl
fixedLead LocalLock = ByFixed LocalLock Refl
fixedLead LocalC = ByFixed LocalC Refl
fixedLead LocalV = ByFixed LocalV Refl
fixedLead LocalK = ByFixed LocalK Refl
fixedLead LocalL = ByFixed LocalL Refl
fixedLead LocalE = ByFixed LocalE Refl
fixedLead LocalId = ByFixed LocalId Refl
fixedLead LocalX = ByFixed LocalX Refl
fixedLead LocalD = ByFixed LocalD Refl
fixedLead LocalA = ByFixed LocalA Refl
fixedLead LocalR = ByFixed LocalR Refl
fixedLead LocalN = ByFixed LocalN Refl
fixedLead LocalP = ByFixed LocalP Refl
fixedLead LocalT = ByFixed LocalT Refl
fixedLead NestOrdinal = ByFixed NestOrdinal Refl
fixedLead VerdictMode = ByFixed VerdictMode Refl
fixedLead VerdictStatement = ByFixed VerdictStatement Refl
fixedLead VerdictVerdict = ByFixed VerdictVerdict Refl
fixedLead VerdictNotes = ByFixed VerdictNotes Refl

derivedLead : (k : DerivedKind) -> Lead (derivedSpace k)
derivedLead PrimaryKeyName = Untagged Refl
derivedLead UniqueName = Untagged Refl
derivedLead IndexName = Untagged Refl
derivedLead ExclusionName = Untagged Refl

||| Every object's lead, in its own namespace.
export
leadOf : (o : Obj) -> Lead (spaceOf o)
leadOf (UserSchema _) = ByShape UserSchemaShape Refl
leadOf (InternalsSchema _) = ByShape InternalsSchemaShape Refl
leadOf (UserRelation _) = Untagged Refl
leadOf (UserColumn _) = Untagged Refl
leadOf (UserFunction _) = Untagged Refl
leadOf (LoginRole _ _) = ByShape LoginRoleShape Refl
leadOf (ReadRole _ _) = ByShape ReadRoleShape Refl
leadOf (WriterRole _ _) = ByShape WriterRoleShape Refl
leadOf (MaintainerRole _) = ByShape MaintainerRoleShape Refl
leadOf (PolicyReaderRole _) = ByShape PolicyReaderRoleShape Refl
leadOf (InternalsRole _) = ByShape InternalsRoleShape Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
leadOf (HubRole _) = ByShape HubRoleShape Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
leadOf (HubRole _) = ByShape HubRoleShape Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
leadOf (HubRole _) = ByShape HubRoleShape Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leadOf (PsqlLoginRole _ _) = ByShape PsqlLoginRoleShape Refl
leadOf (ReaderOwnerRole _) = ByShape ReaderOwnerRoleShape Refl
leadOf (ReaderSchema _) = ByShape ReaderSchemaShape Refl
leadOf (ReaderEntry _ _) = Untagged Refl
leadOf (SqlToolFn _) = Untagged Refl
leadOf (PublisherRole _) = ByShape PublisherRoleShape Refl
leadOf (ImportRole _) = ByShape ImportRoleShape Refl
leadOf (PublishedSchema _) = ByShape PublishedSchemaShape Refl
leadOf (ImportsSchema _) = ByShape ImportsSchemaShape Refl
leadOf (SourceView _) = Untagged Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
leadOf (BarrierView _ _) = Untagged Refl
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leadOf (Fixed f) = fixedLead f
leadOf (Content k _) = contentLead k
leadOf (Derived k _) = derivedLead k
leadOf (TableConstraint _ _) = Untagged Refl
leadOf (InternalConstraint t InternalPrimaryKey) = ByFixed (internalTable t) Refl
leadOf (InternalConstraint t (InternalUnique _)) = ByFixed (internalTable t) Refl
leadOf (InternalConstraint _ (InternalNotNull _)) = Untagged Refl
leadOf (InternalConstraint _ (InternalCheck _)) = Untagged Refl
leadOf (InternalConstraint _ (InternalForeignKey _)) = Untagged Refl
leadOf (HandshakeColumn _) = Untagged Refl
leadOf (Alias _) = Untagged Refl
leadOf (SubplanName _) = Untagged Refl
leadOf (Variable _) = Untagged Refl
leadOf (ParamName _) = Untagged Refl
leadOf (FenceColumn _) = Untagged Refl
leadOf (BindingColumn _ _) = Untagged Refl
leadOf (LowerAlias _) = Untagged Refl
leadOf (PlannerPlan _ _) = Untagged Refl
leadOf UnnamedSubquery = Untagged Refl
leadOf (ClaimAccessor ReaderClaims _ _) = ByTag claimReaderTag Refl
leadOf (ClaimAccessor WriterClaims _ _) = ByTag claimWriterTag Refl
leadOf (ClaimDomain _ _) = ByTag claimDomainTag Refl
leadOf (ChangeTable _ _) = ByTag changeTableTag Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
leadOf (ChangeTableIndex _ _) = ByTag changeTableTag Refl
=======
leadOf (ChangeTableKey _ _) = ByTag changeTableTag Refl
leadOf (ChangeNotNull _ _ _) = ByTag changeTableTag Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
leadOf (ChangeTableKey _ _) = ByTag changeTableTag Refl
leadOf (ChangeNotNull _ _ _) = ByTag changeTableTag Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
leadOf (ChangeTableKey _ _) = ByTag changeTableTag Refl
leadOf (ChangeNotNull _ _ _) = ByTag changeTableTag Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leadOf (ClockHead _) = ByTag clockHeadTag Refl
leadOf (ClockStamp _) = ByTag clockStampTag Refl
leadOf (ClockHeadKey _) = ByTag clockHeadTag Refl
leadOf (ClockHeadNotNull _ _) = ByTag clockHeadTag Refl
leadOf (Founding _ _) = ByTag foundingTag Refl
leadOf (FoundingKey _ _) = ByTag foundingTag Refl
leadOf (FoundingNotNull _ _ _) = ByTag foundingTag Refl
leadOf (OutColumn _) = Untagged Refl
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

------------------------------------------------------------------------------------------------------------------------
-- Spelling

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
underscored : List String -> String
underscored = joinBy "_"

derivedOnText : DerivedOn -> String
derivedOnText (OnUser t cs) = underscored (userNameText t :: map userNameText cs)
derivedOnText (OnContent k n i) = underscored [contentPrefix (contentTableKind k), contentText n, show i]

derivedQuoting : DerivedOn -> Quoting
derivedQuoting (OnUser _ _) = Quoted
derivedQuoting (OnContent _ _ _) = Bare


||| An object's name text and how it prints.
export
spelling : Obj -> (Quoting, String)
spelling (UserSchema u) = (Quoted, userNameText u)
spelling (InternalsSchema r) = (Quoted, "__grizzle_" ++ userNameText r)
spelling (UserRelation u) = (Quoted, userNameText u)
spelling (UserColumn u) = (Quoted, userNameText u)
spelling (UserFunction u) = (Quoted, userNameText u)
spelling (LoginRole r u) = (Quoted, "l_" ++ userNameText r ++ "_" ++ userNameText u)
spelling (ReadRole r u) = (Quoted, "r_" ++ userNameText r ++ "_" ++ userNameText u)
spelling (WriterRole r u) = (Quoted, "w_" ++ userNameText r ++ "_" ++ userNameText u)
spelling (MaintainerRole r) = (Quoted, userNameText r ++ "_maintainer")
spelling (PolicyReaderRole r) = (Quoted, userNameText r ++ "_policy_reader")
spelling (InternalsRole r) = (Quoted, userNameText r ++ "_internals")
spelling (Fixed f) = (Bare, fixedText f)
spelling (Content k n) = (Bare, contentPrefix k ++ "_" ++ contentText n)
spelling (Derived k on) = (derivedQuoting on, derivedOnText on ++ "_" ++ derivedSuffix k)
spelling (Alias n) = (Bare, "g_" ++ show n)
spelling (SubplanName n) = (Bare, "q_" ++ show n)
spelling (Variable n) = (Bare, "x_" ++ show n)
spelling (ParamName n) = (Bare, "p_" ++ show n)
spelling (FenceColumn n) = (Bare, "c_" ++ show n)
spelling (LowerAlias n) = (Bare, "l_" ++ show n)
spelling (ClaimAccessor ReaderClaims c f) = (Quoted, underscored ["cr", userNameText c, userNameText f])
spelling (ClaimAccessor WriterClaims c f) = (Quoted, underscored ["cw", userNameText c, userNameText f])
spelling (DeltaOf DeltaMinus n) = (Bare, "dm_" ++ show n)
spelling (DeltaOf DeltaPlus n) = (Bare, "dp_" ++ show n)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
derivedOnText : DerivedOn -> String
derivedOnText (OnUser t cs) = underscored (userNameText t :: map userNameText cs)
derivedOnText (OnUserOrdered t cs _) =
  underscored (userNameText t :: concatMap (\(c, d) => if d then [userNameText c, "0desc"] else [userNameText c]) cs)



tableText : InternalTable -> String
tableText t = fixedText (internalTable t)

columnText : InternalColumn -> String
columnText c = fixedText (internalColumn c)

||| An object's name text and how it prints.
export
spelling : Obj -> (Quoting, String)
spelling (UserSchema u) = (Quoted, underscored (render (shapeOf UserSchemaShape) [u]))
spelling (InternalsSchema r) = (Quoted, underscored (render (shapeOf InternalsSchemaShape) [r]))
spelling (UserRelation u) = (Quoted, userNameText u)
spelling (UserColumn u) = (Quoted, userNameText u)
spelling (UserFunction u) = (Quoted, userNameText u)
spelling (LoginRole r u) = (Quoted, underscored (render (shapeOf LoginRoleShape) [r, u]))
spelling (ReadRole r u) = (Quoted, underscored (render (shapeOf ReadRoleShape) [r, u]))
spelling (WriterRole r u) = (Quoted, underscored (render (shapeOf WriterRoleShape) [r, u]))
spelling (MaintainerRole r) = (Quoted, underscored (render (shapeOf MaintainerRoleShape) [r]))
spelling (PolicyReaderRole r) = (Quoted, underscored (render (shapeOf PolicyReaderRoleShape) [r]))
spelling (InternalsRole r) = (Quoted, underscored (render (shapeOf InternalsRoleShape) [r]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
spelling (HubRole r) = (Quoted, underscored (render (shapeOf HubRoleShape) [r]))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spelling (HubRole r) = (Quoted, underscored (render (shapeOf HubRoleShape) [r]))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spelling (HubRole r) = (Quoted, underscored (render (shapeOf HubRoleShape) [r]))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spelling (PsqlLoginRole r u) = (Quoted, underscored (render (shapeOf PsqlLoginRoleShape) [r, u]))
spelling (ReaderOwnerRole r) = (Quoted, underscored (render (shapeOf ReaderOwnerRoleShape) [r]))
spelling (ReaderSchema r) = (Quoted, underscored (render (shapeOf ReaderSchemaShape) [r]))
spelling (ReaderEntry p r) = (Quoted, underscored [userNameText p, userNameText r])
spelling (SqlToolFn l) = (Quoted, underscored ["", "sql", userNameText l])
spelling (PublisherRole r) = (Quoted, underscored (render (shapeOf PublisherRoleShape) [r]))
spelling (ImportRole r) = (Quoted, underscored (render (shapeOf ImportRoleShape) [r]))
spelling (PublishedSchema r) = (Quoted, underscored (render (shapeOf PublishedSchemaShape) [r]))
spelling (ImportsSchema r) = (Quoted, underscored (render (shapeOf ImportsSchemaShape) [r]))
spelling (SourceView p) = (Quoted, userNameText p)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
spelling (BarrierView p r) = (Quoted, underscored [userNameText p, userNameText r])
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spelling (Fixed f) = (Bare, fixedText f)
spelling (Content k n) = (Bare, underscored [contentPrefix k, contentText n])
spelling (Derived k on) = (Quoted, underscored [derivedOnText on, derivedSuffix k])
spelling (TableConstraint _ (DeclaredConstraint d)) = (Quoted, userNameText d)
spelling (TableConstraint _ (ColumnCheck c tag)) = (Quoted, underscored [userNameText c, userNameText tag, "check"])
spelling (TableConstraint _ (DomainCheck tag)) = (Quoted, underscored [userNameText tag, "check"])
spelling (TableConstraint _ (NotNullOf c)) = (Quoted, underscored [userNameText c, "not_null"])
spelling (TableConstraint _ (PolicyOf p op)) = (Quoted, underscored [userNameText p, userNameText op, "policy"])
spelling (InternalConstraint t InternalPrimaryKey) = (Bare, underscored [tableText t, "pkey"])
spelling (InternalConstraint t (InternalUnique cs)) = (Bare, underscored (tableText t :: map columnText (neToList cs) ++ ["key"]))
spelling (InternalConstraint _ (InternalNotNull c)) = (Bare, underscored [columnText c, "not_null"])
spelling (InternalConstraint t (InternalCheck c)) = (Bare, underscored [tableText t, columnText c, "check"])
spelling (InternalConstraint t (InternalForeignKey cs)) = (Bare, underscored (tableText t :: map columnText (neToList cs) ++ ["fkey"]))
spelling (HandshakeColumn f) = (Bare, handshakeText f)
spelling (Alias n) = (Bare, underscored ["g", show n])
spelling (SubplanName n) = (Bare, underscored ["q", show n])
spelling (Variable n) = (Bare, underscored ["x", show n])
spelling (ParamName n) = (Bare, underscored ["p", show n])
spelling (FenceColumn n) = (Bare, underscored ["c", show n])
spelling (BindingColumn i j) = (Bare, underscored ["b", show i, show j])
spelling (LowerAlias n) = (Bare, underscored ["l", show n])
-- PostgreSQL's own spellings, one underscore (planner.c choose_plan_name, parse_relation.c), never grizzle's `__`
spelling (PlannerPlan SublinkPlan n) = (Bare, "exists_" ++ show n)
spelling (PlannerPlan SetopPlan n) = (Bare, "setop_" ++ show n)
spelling UnnamedSubquery = (Bare, "unnamed_subquery")
spelling (ClaimAccessor ReaderClaims c f) = (Quoted, underscored [claimReaderTag.word, userNameText c, userNameText f])
spelling (ClaimAccessor WriterClaims c f) = (Quoted, underscored [claimWriterTag.word, userNameText c, userNameText f])
spelling (ClaimDomain c f) = (Quoted, underscored [claimDomainTag.word, userNameText c, userNameText f])
spelling (ChangeTable l r) = (Quoted, underscored [changeTableTag.word, userNameText l, userNameText r])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
spelling (ChangeTableIndex l r) = (Quoted, underscored [changeTableTag.word, userNameText l, userNameText r, "xid"])
=======
spelling (ChangeTableKey l r) = (Quoted, underscored [changeTableTag.word, userNameText l, userNameText r, "pkey"])
spelling (ChangeNotNull _ _ ChangeXactColumn) = (Quoted, underscored [changeTableTag.word, "nx"])
spelling (ChangeNotNull _ _ (ChangeRouteColumn c)) = (Quoted, underscored [changeTableTag.word, "nr", userNameText c])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spelling (ChangeTableKey l r) = (Quoted, underscored [changeTableTag.word, userNameText l, userNameText r, "pkey"])
spelling (ChangeNotNull _ _ ChangeXactColumn) = (Quoted, underscored [changeTableTag.word, "nx"])
spelling (ChangeNotNull _ _ (ChangeRouteColumn c)) = (Quoted, underscored [changeTableTag.word, "nr", userNameText c])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spelling (ChangeTableKey l r) = (Quoted, underscored [changeTableTag.word, userNameText l, userNameText r, "pkey"])
spelling (ChangeNotNull _ _ ChangeXactColumn) = (Quoted, underscored [changeTableTag.word, "nx"])
spelling (ChangeNotNull _ _ (ChangeRouteColumn c)) = (Quoted, underscored [changeTableTag.word, "nr", userNameText c])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A clock's names: its class's tag, then `g`, the layer and the group, or `c`, the layer, the relation and the column (two
-- shapes of two lengths, so each reads back as one); its head's NOT NULLs, in the head's own constraint namespace,
-- `kh__nk__<column>`, `kh__nh` and `kh__nx`.
spelling (ClockHead (GroupClockKey l g)) = (Quoted, underscored [clockHeadTag.word, "g", userNameText l, userNameText g])
spelling (ClockHead (ColumnClockKey l r c)) = (Quoted, underscored [clockHeadTag.word, "c", userNameText l, userNameText r, userNameText c])
spelling (ClockStamp (GroupClockKey l g)) = (Quoted, underscored [clockStampTag.word, "g", userNameText l, userNameText g])
spelling (ClockStamp (ColumnClockKey l r c)) = (Quoted, underscored [clockStampTag.word, "c", userNameText l, userNameText r, userNameText c])
spelling (ClockHeadKey (GroupClockKey l g)) = (Quoted, underscored [clockHeadTag.word, "g", userNameText l, userNameText g, "pkey"])
spelling (ClockHeadKey (ColumnClockKey l r c)) = (Quoted, underscored [clockHeadTag.word, "c", userNameText l, userNameText r, userNameText c, "pkey"])
spelling (ClockHeadNotNull _ (HeadKeyColumn c)) = (Quoted, underscored [clockHeadTag.word, "nk", userNameText c])
spelling (ClockHeadNotNull _ HeadValueColumn) = (Quoted, underscored [clockHeadTag.word, "nh"])
spelling (ClockHeadNotNull _ HeadXactColumn) = (Quoted, underscored [clockHeadTag.word, "nx"])
spelling (Founding l g) = (Quoted, underscored [foundingTag.word, userNameText l, userNameText g])
spelling (FoundingKey l g) = (Quoted, underscored [foundingTag.word, userNameText l, userNameText g, "pkey"])
-- a founding column's NOT NULL, in its table's own constraint namespace: `fd__nk__<column>`, `fd__nf`
spelling (FoundingNotNull _ _ (FoundingKeyColumn c)) = (Quoted, underscored [foundingTag.word, "nk", userNameText c])
spelling (FoundingNotNull _ _ FoundingFounderColumn) = (Quoted, underscored [foundingTag.word, "nf"])
spelling (OutColumn n) = (Bare, underscored ["o", show n])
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

||| The one speller: every SqlIdent grizzle prints is `spell` of an object.
export
spell : Obj -> SqlIdent
spell o = let (q, t) = spelling o in MkSqlIdent q t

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
||| Whether an object's spelled name keeps every byte PostgreSQL keeps of an identifier (AxNameDataLen; every spelling
||| is ASCII, so its length is its bytes): past it PostgreSQL truncates the name silently.
public export
nameFits : Obj -> Bool
nameFits o = length (snd (spelling o)) <= cast pgMaxIdentifierBytes

||| An attribute's column: an author's name as theirs, a binding row's place as its BindingColumn.
public export
attrColumn : AttrName -> Obj
attrColumn (Authored u) = UserColumn u
attrColumn (Positional i j) = BindingColumn i j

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
||| A qualified name: an object in a schema.
export
spellIn : Obj -> Obj -> QualIdent
spellIn schema o = MkQualIdent (spell schema) (spell o)

||| Whether an object is content-addressed (its name is its digest), for the migration graph's diff.
export
isContentAddressed : Obj -> Bool
isContentAddressed (Content _ _) = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isContentAddressed (Derived _ (OnContent _ _ _)) = True
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isContentAddressed _ = False

||| The content name of bytes, domain-separated by kind, so equal bytes of two kinds never share a name.
export
contentOf : ContentKind -> Bytes -> ContentName
contentOf k bs = contentNameOf (sha256Domain (kindDomain k) bs)
  where
    kindDomain : ContentKind -> DigestDomain
    kindDomain WriteFn = digestDomain "grizzle.name.w" Refl
    kindDomain ApplyFn = digestDomain "grizzle.name.a" Refl
    kindDomain CompositeType = digestDomain "grizzle.name.t" Refl
    kindDomain StagingTable = digestDomain "grizzle.name.st" Refl
    kindDomain StoredTable = digestDomain "grizzle.name.d" Refl
    kindDomain Statement = digestDomain "grizzle.name.s" Refl
    kindDomain VerifyPrepared = digestDomain "grizzle.name.v" Refl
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
    kindDomain ParameterDomain = digestDomain "grizzle.name.pd" Refl
    kindDomain ParameterCheck = digestDomain "grizzle.name.pc" Refl
    kindDomain IndexContent = digestDomain "grizzle.name.i" Refl
    kindDomain JudgeFn = digestDomain "grizzle.name.j" Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    kindDomain BarrierContent = digestDomain "grizzle.name.pb" Refl
    kindDomain RankTable = digestDomain "grizzle.name.rk" Refl
    kindDomain RankFunction = digestDomain "grizzle.name.rf" Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    kindDomain BarrierContent = digestDomain "grizzle.name.pb" Refl
    kindDomain RankTable = digestDomain "grizzle.name.rk" Refl
    kindDomain RankFunction = digestDomain "grizzle.name.rf" Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    kindDomain BarrierContent = digestDomain "grizzle.name.pb" Refl
    kindDomain RankTable = digestDomain "grizzle.name.rk" Refl
    kindDomain RankFunction = digestDomain "grizzle.name.rf" Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A planned index's name, with the proof it fits: minted by `plannedIndexName` alone, so no index is named past
||| NAMEDATALEN (where PostgreSQL would keep another name than the one plan advice states).
export
record PlannedIndexName where
  constructor MkPlannedIndexName
  indexObj : Obj
  0 fits : nameFits indexObj = True

||| The planned index name's object.
export
plannedObj : PlannedIndexName -> Obj
plannedObj = (.indexObj)

||| A planned index's name: by its columns (`on`, Derived IndexName) where that fits, else by its definition's content
||| (`definition`, the bytes that identify it: IndexContent, a fixed-width name that always fits). The content name
||| not fitting is the compiler's error, not a name.
export
plannedIndexName : (on : DerivedOn) -> (definition : Bytes) -> Lookup PlannedIndexName
plannedIndexName on definition with (nameFits (Derived IndexName on)) proof derived
  _ | True = Found (MkPlannedIndexName (Derived IndexName on) derived)
  _ | False with (nameFits (Content IndexContent (contentOf IndexContent definition))) proof content
    _ | True = Found (MkPlannedIndexName (Content IndexContent (contentOf IndexContent definition)) content)
    _ | False = Missing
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

------------------------------------------------------------------------------------------------------------------------
-- Parsing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Split on `_`. The `__` prefix of an internals schema and of grizzle's columns is matched before splitting.
segments : String -> List String
segments s = forget (split (== '_') s)

-- A decimal Bits32 without leading zeros.
parseBits32 : String -> Lookup Bits32
parseBits32 s = case unpack s of
    [] => Missing
    ['0'] => Found 0
    ('0' :: _) => Missing
    cs => if andB (length cs <= 10) (all isAsciiDigit cs) then fits (go cs 0) else Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Split on `__`, the join every derived name uses. The `__` prefix of grizzle's columns is matched whole, never split.
segments : String -> List String
segments s = go [] [] (unpack s)
  where
    go : List String -> List Char -> List Char -> List String
    go acc cur [] = reverse (pack (reverse cur) :: acc)
    go acc cur ('_' :: '_' :: rest) = go (pack (reverse cur) :: acc) [] rest
    go acc cur (c :: rest) = go acc (c :: cur) rest

||| Whether an object's spelling begins with its lead: its tag's word, or its fixed word's first part (an untagged lead
||| holds no word to begin with).
export
leadHolds : Obj -> Bool
leadHolds o = case leadOf o of
    ByTag t _ => first (snd (spelling o)) == [t.word]
    ByFixed f _ => first (snd (spelling o)) == first (fixedText f)
    ByShape c _ => fits (partsOf (shapeOf c)) (segments (snd (spelling o)))
    Untagged _ => True
  where
    fits : List Part -> List String -> Bool
    fits [] [] = True
    fits (Word w :: ps) (x :: xs) = andB (wordText w == x) (fits ps xs)
    fits (AuthorPart :: ps) (x :: xs) = andB (authorWord x) (fits ps xs)
    fits _ _ = False

    first : String -> List String
    first t = take 1 (segments t)

-- Decimal digits without a leading zero, as the number they spell (every local name's numbers are spelled so).
decimalOf : List Char -> Lookup Integer
decimalOf [] = Missing
decimalOf ['0'] = Found 0
decimalOf ('0' :: _) = Missing
decimalOf cs = if all isAsciiDigit cs then Found (go cs 0) else Missing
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
  where
    go : List Char -> Integer -> Integer
    go [] acc = acc
    go (c :: rest) acc = go rest (acc * 10 + cast (ord c - ord '0'))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    fits : Integer -> Lookup Bits32
    fits n = if n <= 4294967295 then Found (fromInteger n) else Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A decimal Bits32 without leading zeros.
parseBits32 : String -> Lookup Bits32
parseBits32 s = let cs = unpack s in
  if length cs <= 10
    then case decimalOf cs of { Found n => if n <= 4294967295 then Found (fromInteger n) else Missing; Missing => Missing }
    else Missing

-- A place's decimal digits as BindingColumn spells them, or none.
placeOf : List Char -> Lookup Nat
placeOf cs = mapLookup integerToNat (decimalOf cs)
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

userSeg : String -> Lookup UserName
userSeg s = case userName s of
  IsUserName u => Found u
  NotUserName _ _ => Missing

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
||| The authors' names a name's segments fill a shape with, when they fit it.
export
matchShape : Shape n -> List String -> Lookup (Vect n UserName)
matchShape SEnd [] = Found []
matchShape (SWord w s) (x :: xs) = if x == wordText w then matchShape s xs else Missing
matchShape (SAuthor s) (x :: xs) = case (userSeg x, matchShape s xs) of
  (Found a, Found as) => Found (a :: as)
  _ => Missing
matchShape _ _ = Missing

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
userSegs : List String -> Lookup (List UserName)
userSegs [] = Found []
userSegs (s :: ss) = case userSeg s of
  Missing => Missing
  Found u => mapLookup (u ::) (userSegs ss)

kindOfPrefix : String -> Lookup ContentKind
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
kindOfPrefix "w" = Found WriteFn
kindOfPrefix "a" = Found ApplyFn
kindOfPrefix "t" = Found CompositeType
kindOfPrefix "st" = Found StagingTable
kindOfPrefix "d" = Found StoredTable
kindOfPrefix "s" = Found Statement
kindOfPrefix "v" = Found VerifyPrepared
kindOfPrefix _ = Missing
=======
kindOfPrefix p = findFirst (\k => contentPrefix k == p) allContentKinds
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
kindOfPrefix p = findFirst (\k => contentPrefix k == p) allContentKinds
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
kindOfPrefix p = findFirst (\k => contentPrefix k == p) allContentKinds
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
kindOfPrefix p = findFirst (\k => contentPrefix k == p) allContentKinds
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

kindOfSuffix : String -> Lookup DerivedKind
kindOfSuffix "pkey" = Found PrimaryKeyName
kindOfSuffix "key" = Found UniqueName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
kindOfSuffix "fkey" = Found ForeignKeyName
kindOfSuffix "check" = Found CheckName
kindOfSuffix "idx" = Found IndexName
kindOfSuffix "excl" = Found ExclusionName
kindOfSuffix "policy" = Found PolicyName
=======
kindOfSuffix "idx" = Found IndexName
kindOfSuffix "excl" = Found ExclusionName
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
kindOfSuffix "idx" = Found IndexName
kindOfSuffix "excl" = Found ExclusionName
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
kindOfSuffix "idx" = Found IndexName
kindOfSuffix "excl" = Found ExclusionName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
kindOfSuffix "idx" = Found IndexName
kindOfSuffix "excl" = Found ExclusionName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
kindOfSuffix _ = Missing

contentIn : Space -> List String -> Lookup Obj
contentIn sp [p, b] = case (kindOfPrefix p, parseContent b) of
  (Found k, Found n) => if contentSpace k == sp then Found (Content k n) else Missing
  _ => Missing
contentIn _ _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
contentTableOf : ContentKind -> Lookup ContentTable
contentTableOf StagingTable = Found StagingTableOf
contentTableOf StoredTable = Found StoredTableOf
contentTableOf _ = Missing

derivedOn : List String -> Lookup DerivedOn
derivedOn [p, b, i] = case (kindOfPrefix p, parseContent b, parseBits32 i) of
  (Found k, Found n, Found j) => case contentTableOf k of
    Found t => Found (OnContent t n j)
    Missing => Missing
  _ => onUser [p, b, i]
  where
    onUser : List String -> Lookup DerivedOn
    onUser (t :: cs) = case (userSeg t, userSegs cs) of
      (Found u, Found us) => Found (OnUser u us)
      _ => Missing
    onUser [] = Missing
derivedOn (t :: cs) = case (userSeg t, userSegs cs) of
  (Found u, Found us) => Found (OnUser u us)
  _ => Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
derivedOn : List String -> Lookup DerivedOn
derivedOn (t :: cs) =
  if elem "0desc" cs
    then case (userSeg t, orderedSegs cs) of
      (Found u, Found parts) => ordered u parts
      _ => Missing
    else case (userSeg t, userSegs cs) of
      (Found u, Found us) => Found (OnUser u us)
      _ => Missing
  where
    orderedSegs : List String -> Lookup (List (UserName, Bool))
    orderedSegs [] = Found []
    orderedSegs (c :: "0desc" :: rest) = case userSeg c of
      Found u => mapLookup ((u, True) ::) (orderedSegs rest)
      Missing => Missing
    orderedSegs (c :: rest) = case userSeg c of
      Found u => mapLookup ((u, False) ::) (orderedSegs rest)
      Missing => Missing
    ordered : UserName -> List (UserName, Bool) -> Lookup DerivedOn
    ordered u parts with (any snd parts) proof p
      _ | True = Found (OnUserOrdered u parts p)
      _ | False = Missing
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
derivedOn [] = Missing

derivedIn : Space -> List String -> Lookup Obj
derivedIn sp segs = case reverse segs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  -- the one two-segment suffix; no other suffix is `null`, so the reading is unambiguous
  ("null" :: "not" :: revFront) =>
    if sp == ConstraintSpace then mapLookup (Derived NotNullName) (derivedOn (reverse revFront)) else Missing
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (suffix :: revFront) => case kindOfSuffix suffix of
    Found k => if derivedSpace k == sp then mapLookup (Derived k) (derivedOn (reverse revFront)) else Missing
    Missing => Missing
  [] => Missing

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
tableNamed : String -> Lookup InternalTable
tableNamed n = findFirst (\t => tableText t == n) allInternalTables

columnNamed : String -> Lookup InternalColumn
columnNamed n = findFirst (\c => columnText c == n) allInternalColumns

columnsNamed : List String -> Lookup (List InternalColumn)
columnsNamed [] = Found []
columnsNamed (x :: xs) = case (columnNamed x, columnsNamed xs) of
  (Found c, Found cs) => Found (c :: cs)
  _ => Missing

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
fixedIn : Space -> String -> Lookup Obj
fixedIn sp t = mapLookup Fixed (findFirst (\f => andB (fixedText f == t) (fixedSpace f == sp)) allFixed)

localIn : List String -> Lookup Obj
localIn ["g", n] = mapLookup Alias (parseBits32 n)
localIn ["q", n] = mapLookup SubplanName (parseBits32 n)
localIn ["x", n] = mapLookup Variable (parseBits32 n)
localIn ["p", n] = mapLookup ParamName (parseBits32 n)
localIn ["c", n] = mapLookup FenceColumn (parseBits32 n)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
localIn ["l", n] = mapLookup LowerAlias (parseBits32 n)
localIn ["dm", n] = mapLookup (DeltaOf DeltaMinus) (parseBits32 n)
localIn ["dp", n] = mapLookup (DeltaOf DeltaPlus) (parseBits32 n)
localIn _ = Missing

accessorIn : List String -> Lookup Obj
accessorIn ["cr", c, f] = case (userSeg c, userSeg f) of
  (Found cu, Found fu) => Found (ClaimAccessor ReaderClaims cu fu)
  _ => Missing
accessorIn ["cw", c, f] = case (userSeg c, userSeg f) of
  (Found cu, Found fu) => Found (ClaimAccessor WriterClaims cu fu)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
localIn ["b", i, j] = case (placeOf (unpack i), placeOf (unpack j)) of
  (Found a, Found p) => Found (BindingColumn a p)
  _ => Missing
localIn ["l", n] = mapLookup LowerAlias (parseBits32 n)
-- a plan name PostgreSQL chose, one underscore: `unnamed_subquery`, `exists_<n>`, `setop_<n>` (n as `show` spells it)
localIn ["unnamed_subquery"] = Found UnnamedSubquery
localIn [t] = case break (== '_') (unpack t) of
  (['e', 'x', 'i', 's', 't', 's'], '_' :: ds) => numbered SublinkPlan ds
  (['s', 'e', 't', 'o', 'p'], '_' :: ds) => numbered SetopPlan ds
  _ => Missing
  where
    numbered : PlannerPlanKind -> List Char -> Lookup Obj
    numbered k ds = case parseBits32 (pack ds) of
      Found n => if show n == pack ds then Found (PlannerPlan k n) else Missing
      Missing => Missing
localIn ["o", n] = mapLookup OutColumn (parseBits32 n)
localIn _ = Missing

accessorIn : List String -> Lookup Obj
accessorIn [t, c, f] = case (userSeg c, userSeg f) of
  (Found cu, Found fu) =>
    if t == claimReaderTag.word then Found (ClaimAccessor ReaderClaims cu fu)
    else if t == claimWriterTag.word then Found (ClaimAccessor WriterClaims cu fu)
    else Missing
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
  _ => Missing
accessorIn _ = Missing

||| Read a name back as the object it names in a namespace. Each namespace's forms are disjoint (fixed names, content
||| names, derived names, an author's single segment), so at most one reading succeeds.
export
parse : Space -> String -> Lookup Obj
parse SchemaSpace t =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  if t == fixedText ExtensionsSchema then Found (Fixed ExtensionsSchema)
  else if isPrefixOf "__grizzle_" t then mapLookup InternalsSchema (userSeg (substr 10 (length t) t))
  else mapLookup UserSchema (userSeg t)
parse RoleSpace t = case segments t of
  ["l", r, u] => rootRole LoginRole r u
  ["r", r, u] => rootRole ReadRole r u
  ["w", r, u] => rootRole WriterRole r u
  [r, "maintainer"] => mapLookup MaintainerRole (userSeg r)
  [r, "policy", "reader"] => mapLookup PolicyReaderRole (userSeg r)
  [r, "internals"] => mapLookup InternalsRole (userSeg r)
  _ => Missing
  where
    rootRole : (RootName -> UserName -> Obj) -> String -> String -> Lookup Obj
    rootRole k r u = case (userSeg r, userSeg u) of
      (Found a, Found b) => Found (k a b)
      _ => Missing
parse RelationSpace t = firstFound id [derivedIn RelationSpace (segments t), mapLookup UserRelation (userSeg t)]
parse InternalRelationSpace t = firstFound id [fixedIn InternalRelationSpace t, contentIn InternalRelationSpace (segments t)]
parse ConstraintSpace t = firstFound id [fixedIn ConstraintSpace t, derivedIn ConstraintSpace (segments t)]
parse FunctionSpace t = mapLookup UserFunction (userSeg t)
parse InternalFunctionSpace t =
  firstFound id [fixedIn InternalFunctionSpace t, contentIn InternalFunctionSpace (segments t), accessorIn (segments t)]
parse ColumnSpace t = firstFound id [fixedIn ColumnSpace t, mapLookup UserColumn (userSeg t)]
parse LocalSpace t = localIn (segments t)
parse StatementSpace t = contentIn StatementSpace (segments t)
parse PreparedSpace t = contentIn PreparedSpace (segments t)
parse InternalColumnSpace t = fixedIn InternalColumnSpace t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  firstFound id
    [ mapLookup (\[] => Fixed ExtensionsSchema) (matchShape (shapeOf ExtensionsSchemaShape) segs)
    , mapLookup (\[u] => UserSchema u) (matchShape (shapeOf UserSchemaShape) segs)
    , mapLookup (\[r] => InternalsSchema r) (matchShape (shapeOf InternalsSchemaShape) segs)
    , mapLookup (\[r] => ReaderSchema r) (matchShape (shapeOf ReaderSchemaShape) segs)
    , mapLookup (\[r] => PublishedSchema r) (matchShape (shapeOf PublishedSchemaShape) segs)
    , mapLookup (\[r] => ImportsSchema r) (matchShape (shapeOf ImportsSchemaShape) segs) ]
  where
    segs : List String
    segs = segments t
parse RoleSpace t = firstFound id
    [ mapLookup (\[r, u] => LoginRole r u) (matchShape (shapeOf LoginRoleShape) segs)
    , mapLookup (\[r, u] => ReadRole r u) (matchShape (shapeOf ReadRoleShape) segs)
    , mapLookup (\[r, u] => WriterRole r u) (matchShape (shapeOf WriterRoleShape) segs)
    , mapLookup (\[r, u] => PsqlLoginRole r u) (matchShape (shapeOf PsqlLoginRoleShape) segs)
    , mapLookup (\[r] => MaintainerRole r) (matchShape (shapeOf MaintainerRoleShape) segs)
    , mapLookup (\[r] => PolicyReaderRole r) (matchShape (shapeOf PolicyReaderRoleShape) segs)
    , mapLookup (\[r] => InternalsRole r) (matchShape (shapeOf InternalsRoleShape) segs)
    , mapLookup (\[r] => ReaderOwnerRole r) (matchShape (shapeOf ReaderOwnerRoleShape) segs)
    , mapLookup (\[r] => PublisherRole r) (matchShape (shapeOf PublisherRoleShape) segs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    , mapLookup (\[r] => ImportRole r) (matchShape (shapeOf ImportRoleShape) segs) ]
=======
    , mapLookup (\[r] => ImportRole r) (matchShape (shapeOf ImportRoleShape) segs)
    , mapLookup (\[r] => HubRole r) (matchShape (shapeOf HubRoleShape) segs) ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , mapLookup (\[r] => ImportRole r) (matchShape (shapeOf ImportRoleShape) segs)
    , mapLookup (\[r] => HubRole r) (matchShape (shapeOf HubRoleShape) segs) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , mapLookup (\[r] => ImportRole r) (matchShape (shapeOf ImportRoleShape) segs)
    , mapLookup (\[r] => HubRole r) (matchShape (shapeOf HubRoleShape) segs) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    segs : List String
    segs = segments t
parse RelationSpace t = firstFound id [derivedIn RelationSpace (segments t), contentIn RelationSpace (segments t), mapLookup UserRelation (userSeg t)]
parse InternalRelationSpace t =
  firstFound id [ fixedIn InternalRelationSpace t, contentIn InternalRelationSpace (segments t), internalKeyIn (segments t)
                , claimDomainIn (segments t), changeIn (segments t), case segments t of
                    [w, "g", l, g] => if w == clockHeadTag.word then (case (userSeg l, userSeg g) of
                      (Found lu, Found gu) => Found (ClockHead (GroupClockKey lu gu))
                      _ => Missing) else Missing
                    [w, "c", l, r, c] => if w == clockHeadTag.word then (case (userSeg l, userSeg r, userSeg c) of
                      (Found lu, Found ru, Found cu) => Found (ClockHead (ColumnClockKey lu ru cu))
                      _ => Missing) else Missing
                    [w, "g", l, g, "pkey"] => if w == clockHeadTag.word then (case (userSeg l, userSeg g) of
                      (Found lu, Found gu) => Found (ClockHeadKey (GroupClockKey lu gu))
                      _ => Missing) else Missing
                    [w, "c", l, r, c, "pkey"] => if w == clockHeadTag.word then (case (userSeg l, userSeg r, userSeg c) of
                      (Found lu, Found ru, Found cu) => Found (ClockHeadKey (ColumnClockKey lu ru cu))
                      _ => Missing) else Missing
                    _ => Missing
                , case segments t of
                    [f, l, g] => if f == foundingTag.word then both Founding l g else Missing
                    [f, l, g, "pkey"] => if f == foundingTag.word then both FoundingKey l g else Missing
                    _ => Missing ]
  where
    both : (UserName -> UserName -> Obj) -> String -> String -> Lookup Obj
    both k a b = case (userSeg a, userSeg b) of
      (Found au, Found bu) => Found (k au bu)
      _ => Missing

    claimDomainIn : List String -> Lookup Obj
    claimDomainIn [t, c, f] = if t == claimDomainTag.word then both ClaimDomain c f else Missing
    claimDomainIn _ = Missing

    changeIn : List String -> Lookup Obj
    changeIn [t, l, r] = if t == changeTableTag.word then both ChangeTable l r else Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    changeIn [t, l, r, "xid"] = if t == changeTableTag.word then both ChangeTableIndex l r else Missing
=======
    changeIn [t, l, r, "pkey"] = if t == changeTableTag.word then both ChangeTableKey l r else Missing
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    changeIn [t, l, r, "pkey"] = if t == changeTableTag.word then both ChangeTableKey l r else Missing
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    changeIn [t, l, r, "pkey"] = if t == changeTableTag.word then both ChangeTableKey l r else Missing
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    changeIn _ = Missing
    internalKeyIn : List String -> Lookup Obj
    internalKeyIn [tb, "pkey"] = mapLookup (\f => InternalConstraint f InternalPrimaryKey) (tableNamed tb)
    internalKeyIn (tb :: c :: rest) = case (tableNamed tb, reverse rest) of
      (Found f, "key" :: revCols) => case columnsNamed (c :: reverse revCols) of
        Found (x :: xs) => Found (InternalConstraint f (InternalUnique (MkNonEmpty x xs)))
        _ => Missing
      _ => Missing
    internalKeyIn _ = Missing
parse ConstraintSpace t = firstFound id [fixedIn ConstraintSpace t, contentIn ConstraintSpace (segments t)]
parse (TableConstraintSpace on) t = mapLookup (TableConstraint on) (case segments t of
    [d] => mapLookup DeclaredConstraint (userSeg d)
    [c, tag, "check"] => case (userSeg c, userSeg tag) of
      (Found cu, Found tu) => Found (ColumnCheck cu tu)
      _ => Missing
    [tag, "check"] => mapLookup DomainCheck (userSeg tag)
    [c, "not_null"] => mapLookup NotNullOf (userSeg c)
    [p, op, "policy"] => case (userSeg p, userSeg op) of
      (Found pu, Found ou) => Found (PolicyOf pu ou)
      _ => Missing
    _ => Missing)
parse (ClockHeadConstraintSpace k) t = case segments t of
  ["kh", "nk", c] => mapLookup (ClockHeadNotNull k . HeadKeyColumn) (userSeg c)
  ["kh", "nh"] => Found (ClockHeadNotNull k HeadValueColumn)
  ["kh", "nx"] => Found (ClockHeadNotNull k HeadXactColumn)
  _ => Missing
parse (FoundingConstraintSpace l g) t = case segments t of
  ["fd", "nk", c] => mapLookup (FoundingNotNull l g . FoundingKeyColumn) (userSeg c)
  ["fd", "nf"] => Found (FoundingNotNull l g FoundingFounderColumn)
  _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parse (ChangeConstraintSpace l r) t = case segments t of
  ["ch", "nx"] => Found (ChangeNotNull l r ChangeXactColumn)
  ["ch", "nr", c] => mapLookup (ChangeNotNull l r . ChangeRouteColumn) (userSeg c)
  _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
parse (InternalTableConstraintSpace tb) t = case segments t of
  [c, "not_null"] => mapLookup (InternalConstraint tb . InternalNotNull) (columnNamed c)
  [t', c, "check"] => if t' == tableText tb then mapLookup (InternalConstraint tb . InternalCheck) (columnNamed c) else Missing
  (t' :: c :: rest) => case reverse rest of
    "fkey" :: revCols => if t' == tableText tb
      then case columnsNamed (c :: reverse revCols) of
        Found (x :: xs) => Found (InternalConstraint tb (InternalForeignKey (MkNonEmpty x xs)))
        _ => Missing
      else Missing
    _ => Missing
  _ => Missing
parse FunctionSpace t = mapLookup UserFunction (userSeg t)
parse InternalFunctionSpace t =
  firstFound id [ fixedIn InternalFunctionSpace t, contentIn InternalFunctionSpace (segments t), accessorIn (segments t)
                , case segments t of
                    [w, "g", l, g] => if w == clockStampTag.word then (case (userSeg l, userSeg g) of
                      (Found lu, Found gu) => Found (ClockStamp (GroupClockKey lu gu))
                      _ => Missing) else Missing
                    [w, "c", l, r, c] => if w == clockStampTag.word then (case (userSeg l, userSeg r, userSeg c) of
                      (Found lu, Found ru, Found cu) => Found (ClockStamp (ColumnClockKey lu ru cu))
                      _ => Missing) else Missing
                    _ => Missing ]
parse ColumnSpace t = firstFound id [fixedIn ColumnSpace t, mapLookup UserColumn (userSeg t)]
parse LocalSpace t = firstFound id [fixedIn LocalSpace t, localIn (segments t)]
parse StatementSpace t = contentIn StatementSpace (segments t)
parse PreparedSpace t = contentIn PreparedSpace (segments t)
parse InternalColumnSpace t = fixedIn InternalColumnSpace t
parse HandshakeResultSpace t = mapLookup HandshakeColumn (findFirst (\f => handshakeText f == t) (forget allHandshakeFacts))
parse ReaderSpace t = case segments t of
  [p, r] => case (userSeg p, userSeg r) of
    (Found pu, Found ru) => Found (ReaderEntry pu ru)
    _ => Missing
  _ => Missing
parse PublishedSpace t = mapLookup SourceView (userSeg t)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
parse ImportsSpace t = case segments t of
  [p, r] => case (userSeg p, userSeg r) of
    (Found pu, Found ru) => Found (BarrierView pu ru)
    _ => Missing
  _ => Missing
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
parse ImportsSpace t = contentIn ImportsSpace (segments t)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
parse ImportsSpace t = contentIn ImportsSpace (segments t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
parse ImportsSpace t = contentIn ImportsSpace (segments t)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The left inverse and distinctness, decided

||| parse (spaceOf o) (spell o) = Found o, for this object.
export
data RoundTrips : Obj -> Type where
  MkRoundTrips : (0 o : Obj) -> RoundTrips o

public export
data RoundTripCheck : Obj -> Type where
  DoesRoundTrip : (0 ok : RoundTrips o) -> RoundTripCheck o
  ||| The speller and the parser disagree on o: an internal compiler error, never an author's.
  NoRoundTrip : (spelled : String) -> RoundTripCheck o

||| Decide that an object's name reads back as the object (the left inverse, checked on each object the catalogue
||| holds and by the property test over generated objects, compiler/ir/test/NameRoundTrip.idr).
export
leftInverse : (o : Obj) -> RoundTripCheck o
leftInverse o =
  let t = identText (spell o) in
  case parse (spaceOf o) t of
    Found o' => if o' == o then DoesRoundTrip (MkRoundTrips o) else NoRoundTrip t
    Missing => NoRoundTrip t

||| Every object of a catalogue has a name that fits NAMEDATALEN (63 bytes, AxNameDataLen), reads back as itself,
||| and differs from every other object's in its namespace.
export
data AllDistinctObjs : List Obj -> Type where
  MkAllDistinctObjs : (0 objs : List Obj) -> AllDistinctObjs objs

public export
data NamesCheck : List Obj -> Type where
  NamesOk : (0 ok : AllDistinctObjs objs) -> NamesCheck objs
  ||| A name past 63 bytes: an author's names too long for the name derived from them (a refusal naming the
  ||| object), or a compiler name (an internal error).
  NameTooLong : Obj -> NamesCheck objs
  NameUnreadable : Obj -> NamesCheck objs
  NamesCollide : Obj -> Obj -> NamesCheck objs

-- Sort by (namespace, text) and compare neighbours: O(n log n) for n objects.
spaceRank : Space -> Nat
spaceRank SchemaSpace = 0
spaceRank RoleSpace = 1
spaceRank RelationSpace = 2
spaceRank ConstraintSpace = 3
spaceRank FunctionSpace = 4
spaceRank ColumnSpace = 5
spaceRank LocalSpace = 6
spaceRank StatementSpace = 7
spaceRank PreparedSpace = 8
spaceRank InternalColumnSpace = 9
spaceRank InternalRelationSpace = 10
spaceRank InternalFunctionSpace = 11
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

keyed : Obj -> ((Nat, String), Obj)
keyed o = ((spaceRank (spaceOf o), identText (spell o)), o)

firstCollision : List ((Nat, String), Obj) -> Lookup (Obj, Obj)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spaceRank (TableConstraintSpace _) = 12
spaceRank (InternalTableConstraintSpace _) = 13
spaceRank HandshakeResultSpace = 14
spaceRank ReaderSpace = 15
spaceRank PublishedSpace = 16
spaceRank ImportsSpace = 17
spaceRank (ClockHeadConstraintSpace _) = 18
spaceRank (FoundingConstraintSpace _ _) = 19
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
spaceRank (ChangeConstraintSpace _ _) = 20
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spaceRank (ChangeConstraintSpace _ _) = 20
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spaceRank (ChangeConstraintSpace _ _) = 20
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A namespace's identity: its rank, and the table it belongs to (empty for a database- or schema-wide one).
spaceKey : Space -> (Nat, String)
spaceKey (TableConstraintSpace t) = (spaceRank (TableConstraintSpace t), userNameText t)
spaceKey (InternalTableConstraintSpace t) = (spaceRank (InternalTableConstraintSpace t), tableText t)
spaceKey (ClockHeadConstraintSpace k) = (spaceRank (ClockHeadConstraintSpace k), identText (spell (ClockHead k)))
spaceKey (FoundingConstraintSpace l g) = (spaceRank (FoundingConstraintSpace l g), identText (spell (Founding l g)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
spaceKey (ChangeConstraintSpace l r) = (spaceRank (ChangeConstraintSpace l r), identText (spell (ChangeTable l r)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spaceKey (ChangeConstraintSpace l r) = (spaceRank (ChangeConstraintSpace l r), identText (spell (ChangeTable l r)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spaceKey (ChangeConstraintSpace l r) = (spaceRank (ChangeConstraintSpace l r), identText (spell (ChangeTable l r)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
spaceKey sp = (spaceRank sp, "")

keyed : Obj -> (((Nat, String), String), Obj)
keyed o = ((spaceKey (spaceOf o), identText (spell o)), o)

firstCollision : List (((Nat, String), String), Obj) -> Lookup (Obj, Obj)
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
firstCollision ((k1, a) :: rest@((k2, b) :: _)) = if andB (k1 == k2) (not (a == b)) then Found (a, b) else firstCollision rest
firstCollision _ = Missing

||| Decide AllDistinctObjs over a catalogue's objects (an object listed twice is one object, not a collision).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checkNames : (objs : List Obj) -> NamesCheck objs
checkNames objs =
=======
checkNames : (0 _ : Holds AxNameDataLen) -> (objs : List Obj) -> NamesCheck objs
checkNames _ objs =
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
checkNames : (0 _ : Holds AxNameDataLen) -> (objs : List Obj) -> NamesCheck objs
checkNames _ objs =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checkNames : (0 _ : Holds AxNameDataLen) -> (objs : List Obj) -> NamesCheck objs
checkNames _ objs =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checkNames : (0 _ : Holds AxNameDataLen) -> (objs : List Obj) -> NamesCheck objs
checkNames _ objs =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case findFirst (\o => byteLen (bytesFromUtf8 (identText (spell o))) > cast pgMaxIdentifierBytes) objs of
    Found o => NameTooLong o
    Missing => case findFirst (\o => not (isRoundTrip (leftInverse o))) objs of
      Found o => NameUnreadable o
      Missing => case firstCollision (sortBy (\x, y => compare (fst x) (fst y)) (map keyed objs)) of
        Found (a, b) => NamesCollide a b
        Missing => NamesOk (MkAllDistinctObjs objs)
  where
    isRoundTrip : RoundTripCheck o -> Bool
    isRoundTrip (DoesRoundTrip _) = True
    isRoundTrip (NoRoundTrip _) = False
