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

%default total

-- The one speller of every identifier grizzle emits. An object is data (`Obj`); `spell` writes its name, `parse`
-- reads a name back in the PostgreSQL namespace it lives in, and the two are a left inverse: parse (spaceOf o)
-- (spell o) = Found o, so two objects of one namespace never share a name. Names are `_`-separated segments. An
-- author's name is one segment (ASCII letters and digits, a letter first), so `_` only ever separates; the
-- compiler's names are lowercase and bare; a content-addressed name is a kind prefix and the 52 lowercase base32
-- characters of a SHA-256 (RFC 4648 alphabet, unpadded).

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

||| An installation's root: the name of its root schema layer, an author's name short enough that every name built
||| from it fits 63 bytes: at most 49 bytes (`<root>_policy_reader`), and at most 55 once each uppercase letter is
||| written `_` and its lowercase (`grizzle_<lowered root>`, the publication and slot). Made only by rootName. Its
||| internals live in the PostgreSQL schema `__grizzle_<root>`.
export
record RootName where
  constructor MkRootName
  rootUser : UserName

export
rootText : RootName -> String
rootText r = userNameText (rootUser r)

export
Eq RootName where
  a == b = rootUser a == rootUser b

||| A root, or the author's name that is too long to be one (its byte length).
public export
data RootNameCheck = IsRootName RootName | RootTooLong Nat

------------------------------------------------------------------------------------------------------------------------
-- Objects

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

contentTag : ContentKind -> Nat
contentTag WriteFn = 0
contentTag ApplyFn = 1
contentTag CompositeType = 2
contentTag StagingTable = 3
contentTag StoredTable = 4
contentTag Statement = 5
contentTag VerifyPrepared = 6

-- Equality by constructor, independent of the spelling, so the round-trip and collision checks test the speller.
export
Eq ContentKind where
  a == b = contentTag a == contentTag b

||| The internals every installation has, under fixed names in its `__grizzle_<root>` schema, and the columns grizzle
||| adds to tables (prefixed `__`, which no author's name can start with).
||| The helpers (Scalar.Sql's installed functions of what PostgreSQL has no expression for) are internals too.
public export
data FixedObj
  = FenceFn | DiagnoseFn | HandshakeFn | CacheProbeBumpFn | LeaseBindingFn | RecordPlanVerdictFn
  | InstallationTable | CacheProbeTable | BindingLeaseTable | PlanVerdictTable | BindingManifestTable
  | MigrationHistoryTable | FenceConstraint | XactColumn | MultiplicityColumn | WeightColumn | CacheProbeCount
  | HelperCollapse | HelperResolveReference | HelperIsXsdPattern | HelperUtf16Length | HelperCutBefore
  | HelperCutFrom | HelperAllen | HelperWall | HelperSetUnion | HelperSetIntersection | HelperSetDifference
  | HelperUtf8Bytes | HelperUtf8Text | HelperFrame | HelperShardOf | HelperPlusMillis | HelperUtcHour
  | ExtensionsSchema

export
fixedText : FixedObj -> String
fixedText FenceFn = "fence"
fixedText DiagnoseFn = "diagnose"
fixedText HandshakeFn = "handshake"
fixedText CacheProbeBumpFn = "cache_probe_bump"
fixedText LeaseBindingFn = "lease_binding"
fixedText RecordPlanVerdictFn = "record_plan_verdict"
fixedText InstallationTable = "installation"
fixedText CacheProbeTable = "cache_probe"
fixedText BindingLeaseTable = "binding_lease"
fixedText PlanVerdictTable = "plan_verdict"
fixedText BindingManifestTable = "binding_manifest"
fixedText MigrationHistoryTable = "migration_history"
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

allFixed : List FixedObj
allFixed =
  [ FenceFn, DiagnoseFn, HandshakeFn, CacheProbeBumpFn, LeaseBindingFn, RecordPlanVerdictFn, InstallationTable
  , CacheProbeTable, BindingLeaseTable, PlanVerdictTable, BindingManifestTable, MigrationHistoryTable
  , FenceConstraint, XactColumn, MultiplicityColumn, WeightColumn, CacheProbeCount, HelperCollapse
  , HelperResolveReference, HelperIsXsdPattern, HelperUtf16Length, HelperCutBefore, HelperCutFrom, HelperAllen
  , HelperWall, HelperSetUnion, HelperSetIntersection, HelperSetDifference, HelperUtf8Bytes, HelperUtf8Text, HelperFrame, HelperShardOf, HelperPlusMillis
  , HelperUtcHour, ExtensionsSchema ]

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

export
Eq FixedObj where
  a == b = fixedTag a == fixedTag b

||| Names derived from a table (or a domain) and its columns, by PostgreSQL's own suffixes.
public export
data DerivedKind = PrimaryKeyName | UniqueName | ForeignKeyName | CheckName | IndexName | ExclusionName | NotNullName
                 | PolicyName

export
derivedSuffix : DerivedKind -> String
derivedSuffix PrimaryKeyName = "pkey"
derivedSuffix UniqueName = "key"
derivedSuffix ForeignKeyName = "fkey"
derivedSuffix CheckName = "check"
derivedSuffix IndexName = "idx"
derivedSuffix ExclusionName = "excl"
-- PostgreSQL's own spelling of a column's NOT NULL constraint: <table>_<column>_not_null.
derivedSuffix NotNullName = "not_null"
-- a row security policy (pg_policy), per table: <table>_<principal>_<select|insert|update|delete>_policy
derivedSuffix PolicyName = "policy"

derivedTag : DerivedKind -> Nat
derivedTag PrimaryKeyName = 0
derivedTag UniqueName = 1
derivedTag ForeignKeyName = 2
derivedTag CheckName = 3
derivedTag IndexName = 4
derivedTag ExclusionName = 5
derivedTag NotNullName = 6
derivedTag PolicyName = 7

export
Eq DerivedKind where
  a == b = derivedTag a == derivedTag b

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

||| What a derived name is derived from: an author's table (or domain) and the columns (or a tuple constraint's name).
||| A content-addressed table's constraints and indexes are ContentPart (their names, PostgreSQL's spelling over a
||| 55-byte table name, would not fit 63 bytes).
public export
data DerivedOn = OnUser UserName (List UserName)

||| An attribute's position on a content-addressed table: below 1000, so every part's name fits 63 bytes (`st_`, 52
||| symbols, `_`, at most three digits and a two-letter tag is at most 62); the staging table's builder refuses a wider
||| heading at its node.
public export
Ordinal : Type
Ordinal = Below32 1000

||| The two CHECKs a text attribute of a staging table carries: its byte bound and its NFC form.
public export
data CheckTag = BytesCheck | NfcCheck

export
Eq CheckTag where
  BytesCheck == BytesCheck = True
  NfcCheck == NfcCheck = True
  _ == _ = False

||| A constraint or index of a content-addressed table, in the short forms that fit: `<t>_<i>_nn` (NOT NULL),
||| `<t>_<i>_cb` / `<t>_<i>_cn` (the byte and NFC CHECKs), `<t>_xi` (the staging table's index on __xact), `<t>_pkey`,
||| `<t>_<i>_ix` (a planned index).
public export
data ContentPart
  = PartNotNull Ordinal | PartCheck Ordinal CheckTag | PartXactIndex | PartPrimaryKey | PartIndex Ordinal

export
Eq ContentPart where
  PartNotNull i == PartNotNull j = i == j
  PartCheck i a == PartCheck j b = andB (i == j) (a == b)
  PartXactIndex == PartXactIndex = True
  PartPrimaryKey == PartPrimaryKey = True
  PartIndex i == PartIndex j = i == j
  _ == _ = False

eqUserNames : List UserName -> List UserName -> Bool
eqUserNames [] [] = True
eqUserNames (a :: as) (b :: bs) = andB (a == b) (eqUserNames as bs)
eqUserNames _ _ = False

export
Eq DerivedOn where
  OnUser t cs == OnUser u ds = andB (t == u) (eqUserNames cs ds)

||| Which claims setting a claim accessor reads: the read role's `grizzle_r.claims` (set by the prologue) or the writer
||| role's `grizzle_w.claims` (set by a write function from the prologue's).
public export
data ClaimSide = ReaderClaims | WriterClaims

export
Eq ClaimSide where
  ReaderClaims == ReaderClaims = True
  WriterClaims == WriterClaims = True
  _ == _ = False

||| A delta's sign: the rows a write removes (Δ⁻) or adds (Δ⁺).
public export
data DeltaSign = DeltaMinus | DeltaPlus

export
Eq DeltaSign where
  DeltaMinus == DeltaMinus = True
  DeltaPlus == DeltaPlus = True
  _ == _ = False

||| Every object grizzle names.
-- The decimal digits of a generation number.
digitCount : Bits32 -> Nat
digitCount n = length (show n)

||| An export's view at one generation, `<export>_g<n>` in the export's schema: two segments, so no author relation
||| (one segment) or derived name (whose last segment is a suffix) takes it. Made only by exportName, which keeps it
||| within 63 bytes.
export
record ExportName where
  constructor MkExportName
  exportOf : UserName
  generation : Bits32

export
Eq ExportName where
  a == b = andB (a.exportOf == b.exportOf) (a.generation == b.generation)

public export
data ExportNameCheck = IsExportName ExportName | ExportNameTooLong Nat

export
exportName : UserName -> Bits32 -> ExportNameCheck
exportName e g =
  let n = length (userNameText e) + 2 + digitCount g in
  if n <= 63 then IsExportName (MkExportName e g) else ExportNameTooLong n

||| A consumer's pin of an export's view at one generation, `pin_<owner>_<export>_g<n>` in the consumer's internals
||| schema. Made only by pinName, which keeps it within 63 bytes.
export
record PinName where
  constructor MkPinName
  pinOwner : UserName
  pinExport : UserName
  pinGeneration : Bits32

export
Eq PinName where
  a == b = andB (a.pinOwner == b.pinOwner) (andB (a.pinExport == b.pinExport) (a.pinGeneration == b.pinGeneration))

public export
data PinNameCheck = IsPinName PinName | PinNameTooLong Nat

export
pinName : UserName -> UserName -> Bits32 -> PinNameCheck
pinName o e g =
  let n = 4 + length (userNameText o) + 1 + length (userNameText e) + 2 + digitCount g in
  if n <= 63 then IsPinName (MkPinName o e g) else PinNameTooLong n

||| A sum-typed attribute's arm relation, `<relation>_<attribute>_v_<tag>`: the arm's fields keyed by the relation's
||| key (the attribute itself is the tag column). Its `v` segment is no author's name, so no derived name (whose segments
||| before the suffix are author names) reads as one. Made only by sumArmName, which keeps it within 63 bytes.
export
record SumArmName where
  constructor MkSumArmName
  armRelation : UserName
  armAttribute : UserName
  armTag : UserName

export
Eq SumArmName where
  a == b = andB (a.armRelation == b.armRelation) (andB (a.armAttribute == b.armAttribute) (a.armTag == b.armTag))

public export
data SumArmNameCheck = IsSumArmName SumArmName | SumArmNameTooLong Nat

export
sumArmName : UserName -> UserName -> UserName -> SumArmNameCheck
sumArmName r a t =
  let n = length (userNameText r) + 1 + length (userNameText a) + 3 + length (userNameText t) in
  if n <= 63 then IsSumArmName (MkSumArmName r a t) else SumArmNameTooLong n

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
  Fixed : FixedObj -> Obj
  Content : ContentKind -> ContentName -> Obj
  Derived : DerivedKind -> DerivedOn -> Obj
  ||| A content-addressed table's constraint or index.
  PartOf : ContentTable -> ContentName -> ContentPart -> Obj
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
  ||| A fenced sub-select's output column, by position: `c_<n>` (two relation occurrences inside one fence may share a
  ||| column name, so the parent reads q_<k>.c_<n>).
  FenceColumn : Bits32 -> Obj
  ||| The STABLE, fail-closed accessor of one claims field, in the internals schema: `cr_<claims>_<field>` over
  ||| grizzle_r.claims, `cw_<claims>_<field>` over grizzle_w.claims.
  ClaimAccessor : ClaimSide -> (claims : UserName) -> (field : UserName) -> Obj
  ||| A write function's delta of a relation, a statement-local name numbered by the function: `dm_<n>` (Δ⁻),
  ||| `dp_<n>` (Δ⁺); a number, not the relation's name, so relations of one name in two schema layers never collide.
  DeltaOf : DeltaSign -> Bits32 -> Obj
  ||| An export's view at one generation, in the export's schema.
  ExportView : ExportName -> Obj
  ||| A consumer's pin of an export's view, in the consumer's internals schema.
  ImportPin : PinName -> Obj
  ||| A sum-typed attribute's arm relation, in the relation's schema.
  SumArm : SumArmName -> Obj
  ||| The installation's publication of watched relations and its logical replication slot: `grizzle_<root>`, each
  ||| uppercase letter of the root written `_` and its lowercase (slot names admit only [a-z0-9_]).
  Publication : RootName -> Obj
  ReplicationSlot : RootName -> Obj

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
  Fixed a == Fixed b = a == b
  Content k a == Content l b = andB (k == l) (a == b)
  Derived k a == Derived l b = andB (k == l) (a == b)
  PartOf k n p == PartOf l m q = andB (k == l) (andB (n == m) (p == q))
  Alias a == Alias b = a == b
  SubplanName a == SubplanName b = a == b
  Variable a == Variable b = a == b
  ParamName a == ParamName b = a == b
  FenceColumn a == FenceColumn b = a == b
  LowerAlias a == LowerAlias b = a == b
  ClaimAccessor s c f == ClaimAccessor t d g = andB (s == t) (andB (c == d) (f == g))
  DeltaOf s r == DeltaOf t q = andB (s == t) (r == q)
  ExportView a == ExportView b = a == b
  ImportPin a == ImportPin b = a == b
  SumArm a == SumArm b = a == b
  Publication a == Publication b = a == b
  ReplicationSlot a == ReplicationSlot b = a == b
  _ == _ = False

||| PostgreSQL's namespaces, as grizzle's names fall into them. Index-backed constraints (primary keys, unique and
||| exclusion constraints) name their index too, so they share the relation namespace (pg_class, pg_type).
public export
data Space
  = SchemaSpace | RoleSpace | RelationSpace | ConstraintSpace | FunctionSpace | ColumnSpace | LocalSpace
  | StatementSpace | PreparedSpace | PublicationSpace | InternalColumnSpace | SlotSpace | InternalRelationSpace
  | InternalFunctionSpace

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
  PublicationSpace == PublicationSpace = True
  InternalColumnSpace == InternalColumnSpace = True
  SlotSpace == SlotSpace = True
  InternalRelationSpace == InternalRelationSpace = True
  InternalFunctionSpace == InternalFunctionSpace = True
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
fixedSpace InstallationTable = InternalRelationSpace
fixedSpace CacheProbeTable = InternalRelationSpace
fixedSpace BindingLeaseTable = InternalRelationSpace
fixedSpace PlanVerdictTable = InternalRelationSpace
fixedSpace BindingManifestTable = InternalRelationSpace
fixedSpace MigrationHistoryTable = InternalRelationSpace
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

contentSpace : ContentKind -> Space
contentSpace WriteFn = InternalFunctionSpace
contentSpace ApplyFn = InternalFunctionSpace
contentSpace CompositeType = InternalRelationSpace
contentSpace StagingTable = InternalRelationSpace
contentSpace StoredTable = InternalRelationSpace
contentSpace Statement = StatementSpace
contentSpace VerifyPrepared = PreparedSpace

derivedSpace : DerivedKind -> Space
derivedSpace PrimaryKeyName = RelationSpace
derivedSpace UniqueName = RelationSpace
derivedSpace ForeignKeyName = ConstraintSpace
derivedSpace CheckName = ConstraintSpace
derivedSpace IndexName = RelationSpace
derivedSpace ExclusionName = RelationSpace
derivedSpace NotNullName = ConstraintSpace
derivedSpace PolicyName = ConstraintSpace

contentTableText : ContentTable -> ContentName -> String
contentTableText k n = contentPrefix (contentTableKind k) ++ "_" ++ contentText n

partText : ContentPart -> String
partText (PartNotNull i) = show i ++ "_nn"
partText (PartCheck i BytesCheck) = show i ++ "_cb"
partText (PartCheck i NfcCheck) = show i ++ "_cn"
partText PartXactIndex = "xi"
partText PartPrimaryKey = "pkey"
partText (PartIndex i) = show i ++ "_ix"

-- Indexes (a primary key's included) live in their table's schema's relation namespace; NOT NULLs and CHECKs in
-- the constraint namespace.
partSpace : ContentPart -> Space
partSpace (PartNotNull _) = ConstraintSpace
partSpace (PartCheck _ _) = ConstraintSpace
partSpace PartXactIndex = InternalRelationSpace
partSpace PartPrimaryKey = InternalRelationSpace
partSpace (PartIndex _) = InternalRelationSpace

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
spaceOf (Fixed f) = fixedSpace f
spaceOf (Content k _) = contentSpace k
spaceOf (Derived k _) = derivedSpace k
spaceOf (PartOf _ _ p) = partSpace p
spaceOf (Alias _) = LocalSpace
spaceOf (SubplanName _) = LocalSpace
spaceOf (Variable _) = LocalSpace
spaceOf (ParamName _) = LocalSpace
spaceOf (FenceColumn _) = LocalSpace
spaceOf (LowerAlias _) = LocalSpace
spaceOf (ClaimAccessor _ _ _) = InternalFunctionSpace
spaceOf (DeltaOf _ _) = LocalSpace
spaceOf (Publication _) = PublicationSpace
spaceOf (ReplicationSlot _) = SlotSpace
spaceOf (ExportView _) = RelationSpace
spaceOf (ImportPin _) = InternalRelationSpace
spaceOf (SumArm _) = RelationSpace

------------------------------------------------------------------------------------------------------------------------
-- Spelling

underscored : List String -> String
underscored = joinBy "_"

derivedOnText : DerivedOn -> String
derivedOnText (OnUser t cs) = underscored (userNameText t :: map userNameText cs)


-- A root in [a-z0-9_]: each uppercase letter as `_` and its lowercase. Injective, since an author's name has no `_`;
-- `unlowered` reads only that form back (an uppercase letter is never one `lowered` writes).
lowered : UserName -> String
lowered r = pack (concatMap (\c => if andB (c >= 'A') (c <= 'Z') then ['_', toLower c] else [c]) (unpack (userNameText r)))

||| The root an author's name makes, if every name built from it fits.
export
rootName : UserName -> RootNameCheck
rootName u =
  if andB (length (userNameText u) <= 49) (length (lowered u) <= 55) then IsRootName (MkRootName u)
  else RootTooLong (length (userNameText u))

rootOf : UserName -> Lookup RootName
rootOf u = case rootName u of
  IsRootName r => Found r
  RootTooLong _ => Missing

unlowered : String -> Lookup UserName
unlowered t = case go (unpack t) of
  Found cs => userSeg' (pack cs)
  Missing => Missing
  where
    go : List Char -> Lookup (List Char)
    go [] = Found []
    go ('_' :: c :: rest) = if andB (c >= 'a') (c <= 'z') then mapLookup (toUpper c ::) (go rest) else Missing
    go ('_' :: []) = Missing
    go (c :: rest) = if andB (c >= 'A') (c <= 'Z') then Missing else mapLookup (c ::) (go rest)

    userSeg' : String -> Lookup UserName
    userSeg' s = case userName s of
      IsUserName u => Found u
      NotUserName _ _ => Missing

||| An object's name text and how it prints.
export
spelling : Obj -> (Quoting, String)
spelling (UserSchema u) = (Quoted, userNameText u)
spelling (InternalsSchema r) = (Quoted, "__grizzle_" ++ rootText r)
spelling (UserRelation u) = (Quoted, userNameText u)
spelling (UserColumn u) = (Quoted, userNameText u)
spelling (UserFunction u) = (Quoted, userNameText u)
spelling (LoginRole r u) = (Quoted, "l_" ++ rootText r ++ "_" ++ userNameText u)
spelling (ReadRole r u) = (Quoted, "r_" ++ rootText r ++ "_" ++ userNameText u)
spelling (WriterRole r u) = (Quoted, "w_" ++ rootText r ++ "_" ++ userNameText u)
spelling (MaintainerRole r) = (Quoted, rootText r ++ "_maintainer")
spelling (PolicyReaderRole r) = (Quoted, rootText r ++ "_policy_reader")
spelling (InternalsRole r) = (Quoted, rootText r ++ "_internals")
spelling (Fixed f) = (Bare, fixedText f)
spelling (Content k n) = (Bare, contentPrefix k ++ "_" ++ contentText n)
spelling (Derived k on) = (Quoted, derivedOnText on ++ "_" ++ derivedSuffix k)
spelling (PartOf k n p) = (Bare, contentTableText k n ++ "_" ++ partText p)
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
spelling (ExportView v) = (Quoted, userNameText v.exportOf ++ "_g" ++ show v.generation)
spelling (ImportPin p) =
  (Quoted, "pin_" ++ userNameText p.pinOwner ++ "_" ++ userNameText p.pinExport ++ "_g" ++ show p.pinGeneration)
spelling (SumArm m) =
  (Quoted, userNameText m.armRelation ++ "_" ++ userNameText m.armAttribute ++ "_v_" ++ userNameText m.armTag)
spelling (Publication r) = (Bare, "grizzle_" ++ lowered (rootUser r))
spelling (ReplicationSlot r) = (Bare, "grizzle_" ++ lowered (rootUser r))

||| The one speller: every SqlIdent grizzle prints is `spell` of an object.
export
spell : Obj -> SqlIdent
spell o = let (q, t) = spelling o in MkSqlIdent q t

||| A qualified name: an object in a schema.
export
spellIn : Obj -> Obj -> QualIdent
spellIn schema o = MkQualIdent (spell schema) (spell o)

||| Whether an object is content-addressed (its name is its digest), for the migration graph's diff.
export
isContentAddressed : Obj -> Bool
isContentAddressed (Content _ _) = True
isContentAddressed (PartOf _ _ _) = True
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

------------------------------------------------------------------------------------------------------------------------
-- Parsing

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
  where
    go : List Char -> Integer -> Integer
    go [] acc = acc
    go (c :: rest) acc = go rest (acc * 10 + cast (ord c - ord '0'))

    fits : Integer -> Lookup Bits32
    fits n = if n <= 4294967295 then Found (fromInteger n) else Missing

userSeg : String -> Lookup UserName
userSeg s = case userName s of
  IsUserName u => Found u
  NotUserName _ _ => Missing

rootSeg : String -> Lookup RootName
rootSeg s = case userSeg s of
  Found u => rootOf u
  Missing => Missing

rootFrom : Lookup UserName -> Lookup RootName
rootFrom (Found u) = rootOf u
rootFrom Missing = Missing

userSegs : List String -> Lookup (List UserName)
userSegs [] = Found []
userSegs (s :: ss) = case userSeg s of
  Missing => Missing
  Found u => mapLookup (u ::) (userSegs ss)

kindOfPrefix : String -> Lookup ContentKind
kindOfPrefix "w" = Found WriteFn
kindOfPrefix "a" = Found ApplyFn
kindOfPrefix "t" = Found CompositeType
kindOfPrefix "st" = Found StagingTable
kindOfPrefix "d" = Found StoredTable
kindOfPrefix "s" = Found Statement
kindOfPrefix "v" = Found VerifyPrepared
kindOfPrefix _ = Missing

kindOfSuffix : String -> Lookup DerivedKind
kindOfSuffix "pkey" = Found PrimaryKeyName
kindOfSuffix "key" = Found UniqueName
kindOfSuffix "fkey" = Found ForeignKeyName
kindOfSuffix "check" = Found CheckName
kindOfSuffix "idx" = Found IndexName
kindOfSuffix "excl" = Found ExclusionName
kindOfSuffix "policy" = Found PolicyName
kindOfSuffix _ = Missing

contentIn : Space -> List String -> Lookup Obj
contentIn sp [p, b] = case (kindOfPrefix p, parseContent b) of
  (Found k, Found n) => if contentSpace k == sp then Found (Content k n) else Missing
  _ => Missing
contentIn _ _ = Missing

contentTableOf : ContentKind -> Lookup ContentTable
contentTableOf StagingTable = Found StagingTableOf
contentTableOf StoredTable = Found StoredTableOf
contentTableOf _ = Missing

parseOrdinal : String -> Lookup Ordinal
parseOrdinal s = case parseBits32 s of
  Found v => case mkBelow32 v 1000 of
    FitsBelow32 o => Found o
    ExceedsBelow32 _ _ => Missing
  Missing => Missing

partOf : List String -> Lookup ContentPart
partOf ["xi"] = Found PartXactIndex
partOf ["pkey"] = Found PartPrimaryKey
partOf [i, "nn"] = mapLookup PartNotNull (parseOrdinal i)
partOf [i, "cb"] = mapLookup (\o => PartCheck o BytesCheck) (parseOrdinal i)
partOf [i, "cn"] = mapLookup (\o => PartCheck o NfcCheck) (parseOrdinal i)
partOf [i, "ix"] = mapLookup PartIndex (parseOrdinal i)
partOf _ = Missing

-- A content table's part: its table's prefix and content name, then the part.
-- `g<n>`: a generation.
generationOf : String -> Lookup Bits32
generationOf g = case unpack g of
  ('g' :: ds) => parseBits32 (pack ds)
  _ => Missing

exportIn : List String -> Lookup Obj
exportIn [e, g] = case (userSeg e, generationOf g) of
  (Found u, Found n) => case exportName u n of
    IsExportName v => Found (ExportView v)
    ExportNameTooLong _ => Missing
  _ => Missing
exportIn _ = Missing

sumArmIn : List String -> Lookup Obj
sumArmIn [r, a, "v", t] = case (userSeg r, userSeg a, userSeg t) of
  (Found x, Found y, Found z) => case sumArmName x y z of
    IsSumArmName m => Found (SumArm m)
    SumArmNameTooLong _ => Missing
  _ => Missing
sumArmIn _ = Missing

pinIn : List String -> Lookup Obj
pinIn ["pin", o, e, g] = case (userSeg o, userSeg e, generationOf g) of
  (Found a, Found b, Found n) => case pinName a b n of
    IsPinName p => Found (ImportPin p)
    PinNameTooLong _ => Missing
  _ => Missing
pinIn _ = Missing

partIn : Space -> List String -> Lookup Obj
partIn sp (p :: b :: rest) = case (kindOfPrefix p, parseContent b, partOf rest) of
  (Found k, Found n, Found part) => case contentTableOf k of
    Found t => if partSpace part == sp then Found (PartOf t n part) else Missing
    Missing => Missing
  _ => Missing
partIn _ _ = Missing

derivedOn : List String -> Lookup DerivedOn
derivedOn (t :: cs) = case (userSeg t, userSegs cs) of
  (Found u, Found us) => Found (OnUser u us)
  _ => Missing
derivedOn [] = Missing

derivedIn : Space -> List String -> Lookup Obj
derivedIn sp segs = case reverse segs of
  -- the one two-segment suffix; no other suffix is `null`, so the reading is unambiguous
  ("null" :: "not" :: revFront) =>
    if sp == ConstraintSpace then mapLookup (Derived NotNullName) (derivedOn (reverse revFront)) else Missing
  (suffix :: revFront) => case kindOfSuffix suffix of
    Found k => if derivedSpace k == sp then mapLookup (Derived k) (derivedOn (reverse revFront)) else Missing
    Missing => Missing
  [] => Missing

fixedIn : Space -> String -> Lookup Obj
fixedIn sp t = mapLookup Fixed (findFirst (\f => andB (fixedText f == t) (fixedSpace f == sp)) allFixed)

localIn : List String -> Lookup Obj
localIn ["g", n] = mapLookup Alias (parseBits32 n)
localIn ["q", n] = mapLookup SubplanName (parseBits32 n)
localIn ["x", n] = mapLookup Variable (parseBits32 n)
localIn ["p", n] = mapLookup ParamName (parseBits32 n)
localIn ["c", n] = mapLookup FenceColumn (parseBits32 n)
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
  _ => Missing
accessorIn _ = Missing

||| Read a name back as the object it names in a namespace. Each namespace's forms are disjoint (fixed names, content
||| names, derived names, an author's single segment), so at most one reading succeeds.
export
parse : Space -> String -> Lookup Obj
parse SchemaSpace t =
  if t == fixedText ExtensionsSchema then Found (Fixed ExtensionsSchema)
  else if isPrefixOf "__grizzle_" t then mapLookup InternalsSchema (rootSeg (substr 10 (length t) t))
  else mapLookup UserSchema (userSeg t)
parse RoleSpace t = case segments t of
  ["l", r, u] => rootRole LoginRole r u
  ["r", r, u] => rootRole ReadRole r u
  ["w", r, u] => rootRole WriterRole r u
  [r, "maintainer"] => mapLookup MaintainerRole (rootSeg r)
  [r, "policy", "reader"] => mapLookup PolicyReaderRole (rootSeg r)
  [r, "internals"] => mapLookup InternalsRole (rootSeg r)
  _ => Missing
  where
    rootRole : (RootName -> UserName -> Obj) -> String -> String -> Lookup Obj
    rootRole k r u = case (rootSeg r, userSeg u) of
      (Found a, Found b) => Found (k a b)
      _ => Missing
parse RelationSpace t =
  firstFound id
    [derivedIn RelationSpace (segments t), mapLookup UserRelation (userSeg t), exportIn (segments t), sumArmIn (segments t)]
parse InternalRelationSpace t =
  firstFound id
    [ fixedIn InternalRelationSpace t, contentIn InternalRelationSpace (segments t), partIn InternalRelationSpace (segments t)
    , pinIn (segments t) ]
parse ConstraintSpace t =
  firstFound id [fixedIn ConstraintSpace t, derivedIn ConstraintSpace (segments t), partIn ConstraintSpace (segments t)]
parse FunctionSpace t = mapLookup UserFunction (userSeg t)
parse InternalFunctionSpace t =
  firstFound id [fixedIn InternalFunctionSpace t, contentIn InternalFunctionSpace (segments t), accessorIn (segments t)]
parse ColumnSpace t = firstFound id [fixedIn ColumnSpace t, mapLookup UserColumn (userSeg t)]
parse LocalSpace t = localIn (segments t)
parse StatementSpace t = contentIn StatementSpace (segments t)
parse PreparedSpace t = contentIn PreparedSpace (segments t)
parse InternalColumnSpace t = fixedIn InternalColumnSpace t
parse PublicationSpace t =
  if isPrefixOf "grizzle_" t then mapLookup Publication (rootFrom (unlowered (substr 8 (length t) t))) else Missing
parse SlotSpace t =
  if isPrefixOf "grizzle_" t then mapLookup ReplicationSlot (rootFrom (unlowered (substr 8 (length t) t))) else Missing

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
spaceRank PublicationSpace = 9
spaceRank InternalColumnSpace = 10
spaceRank SlotSpace = 11
spaceRank InternalRelationSpace = 12
spaceRank InternalFunctionSpace = 13

keyed : Obj -> ((Nat, String), Obj)
keyed o = ((spaceRank (spaceOf o), identText (spell o)), o)

firstCollision : List ((Nat, String), Obj) -> Lookup (Obj, Obj)
firstCollision ((k1, a) :: rest@((k2, b) :: _)) = if andB (k1 == k2) (not (a == b)) then Found (a, b) else firstCollision rest
firstCollision _ = Missing

||| Decide AllDistinctObjs over a catalogue's objects (an object listed twice is one object, not a collision).
export
checkNames : (objs : List Obj) -> NamesCheck objs
checkNames objs =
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
