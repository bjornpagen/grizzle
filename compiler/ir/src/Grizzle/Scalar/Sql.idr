module Grizzle.Scalar.Sql

import Data.Vect
import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Schema.Names
import Grizzle.Name
import Grizzle.Scalar.Registry
import Grizzle.Sql.Ast
import Grizzle.Base.Bytes
import Grizzle.Scalar.Send
import Grizzle.Scalar.Image
import Grizzle.Refusal
import Grizzle.Desc.Ast

%default total

-- How each scalar function prints: a NOT NULL SQL expression of NOT NULL arguments, given the function's
-- preconditions (Scalar.Registry), which the checker has discharged. Where PostgreSQL has no expression of the
-- meaning, the function calls an installed helper in the internals schema (Ddl creates them; C.UTF-8 and the
-- fixed regconfig keep every one IMMUTABLE).

||| How the printer names what the schema declares: the installation's root (whose internals schema holds the
||| helpers, Name's `Fixed Helper…`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
||| of), and the installation's types (refinement, sum, enumerated and set types) by their semantic names, which the
||| pipeline spells from its checked catalogue.
public export
record SqlNames where
  constructor MkSqlNames
  root : RootName
  namedType : QualName -> QualIdent
  ||| A handle's live code in its enumerated type (Grizzle.Check.Codebook, gaps left by retired codes kept), the
  ||| value a literal of the enumeration is printed as; a handle no live code holds is missing.
  enumCode : QualName -> String -> Lookup Nat

||| A range base's built-in range type, the one SQL type of a range: every statement's and its column's DDL.
export
rangeBuiltin : RangeBase -> BuiltinType
rangeBuiltin RangeInt4 = TInt4Range
rangeBuiltin RangeInt8 = TInt8Range
rangeBuiltin RangeNumeric = TNumRange
rangeBuiltin RangeDate = TDateRange
rangeBuiltin RangeTimestamp = TTstzRange

||| A scalar type as SQL spells it.
export
sqlTypeOf : (n : RosterSpell r) -> SqlNames -> ScalarTy r -> SqlType
sqlTypeOf _ _ TyBool = TyBuiltin TBool
sqlTypeOf _ _ TyInt2 = TyBuiltin TInt2
sqlTypeOf _ _ TyInt4 = TyBuiltin TInt4
sqlTypeOf _ _ TyInt8 = TyBuiltin TInt8
sqlTypeOf _ _ TyNatural = TyBuiltin TInt8
sqlTypeOf _ _ TyFloat4 = TyBuiltin TFloat4
sqlTypeOf _ _ TyFloat8 = TyBuiltin TFloat8
sqlTypeOf _ _ TyMoney = TyBuiltin TMoney
sqlTypeOf _ _ TyDate = TyBuiltin TDate
sqlTypeOf _ _ TyTimestamp = TyBuiltin TTimestamptz
sqlTypeOf _ _ TyUuid = TyBuiltin TUuid
sqlTypeOf _ _ TyBytea = TyBuiltin TBytea
sqlTypeOf _ _ TySha256 = TyBuiltin TBytea
sqlTypeOf _ _ TyInet = TyBuiltin TInet
sqlTypeOf _ _ TyCidr = TyBuiltin TCidr
sqlTypeOf _ _ (TyNumeric NumericAny) = TyBuiltin TNumeric
sqlTypeOf _ _ (TyNumeric NumericIntegral) = TyBuiltin TNumeric
sqlTypeOf _ _ (TyNumeric (NumericFixed p s _)) = TyNumeric p s
sqlTypeOf _ _ TyText = TyBuiltin TText
sqlTypeOf _ _ (TyPattern _) = TyBuiltin TText
sqlTypeOf _ _ (TyRange o) = TyBuiltin (rangeBuiltin (rangeBase o))
sqlTypeOf _ _ (TyVector d _) = TyVector d
sqlTypeOf _ _ (TySearch _) = TyBuiltin TTsvector
sqlTypeOf n ns (TyRefinement q) = TyNamed (namedType ns (n.slotName q))
sqlTypeOf n ns (TySum q) = TyNamed (namedType ns (n.slotName q))
sqlTypeOf n ns (TyEnum q) = TyNamed (namedType ns (n.slotName q))
sqlTypeOf n ns (TySet q) = TyArray (TyNamed (namedType ns (n.slotName q)))

cat : {0 ar : Nat} -> CatalogFn -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
cat f = EFnCall (Catalog f)

||| A function's SQL as Scalar.Sql renders it: the installed helpers it calls (each `help` site, in call order) and the
||| expression under an installation's names. The helpers are the rendering's own, read off the one statement that
||| emits the calls, so what a function calls is said once (Scalar.Helpers' `fnHelpers` reads it here). A rendering reads
||| the installation's codebook where it names an enumeration's value (a sum's digest its arms' and fields' handles), and a
||| handle the codebook holds no code for is an internal error (the codebook holds a code for every declared value).
public export
record Rendered (0 r : Roster) (ar : Nat) where
  constructor MkRendered
  helpers : List FixedObj
  render : RosterSpell r -> SqlNames -> Outcome (SqlExpr ar NotNull)

-- An expression that calls no helper.
done : {0 r : Roster} -> {0 ar : Nat} -> SqlExpr ar NotNull -> Rendered r ar
done e = MkRendered [] (\_, _ => Done e)

-- An expression that calls no helper and reads the installation's names.
named : {0 r : Roster} -> {0 ar : Nat} -> (RosterSpell r -> SqlNames -> SqlExpr ar NotNull) -> Rendered r ar
named f = MkRendered [] (\sp, ns => Done (f sp ns))

-- A rendered expression inside another that calls no helper.
around : {0 r : Roster} -> {0 ar : Nat} -> (SqlExpr ar NotNull -> SqlExpr ar NotNull) -> Rendered r ar -> Rendered r ar
around f (MkRendered hs g) = MkRendered hs (\sp, ns => mapOutcome f (g sp ns))

-- Two renderings joined by `f`, their helpers in order.
joined : {0 r : Roster} -> {0 ar : Nat} -> (SqlExpr ar NotNull -> SqlExpr ar NotNull -> SqlExpr ar NotNull) -> Rendered r ar -> Rendered r ar -> Rendered r ar
joined f (MkRendered hs g) (MkRendered ks q) = MkRendered (hs ++ ks) (\sp, ns => andThen (g sp ns) (\a => mapOutcome (f a) (q sp ns)))

-- Two renderings, one after the other: `a || b`.
concat2 : {0 r : Roster} -> {0 ar : Nat} -> Rendered r ar -> Rendered r ar -> Rendered r ar
concat2 = joined (EBinOp OpConcat)

||| An installed helper's name in the internals schema of an installation.
export
helperName : SqlNames -> FixedObj -> QualIdent
helperName ns h = spellIn (InternalsSchema (root ns)) (Fixed h)

-- A call of an installed helper on rendered arguments: the one site a helper call is made at.
helpOver : {0 r : Roster} -> {0 ar : Nat} -> FixedObj -> List (Rendered r ar) -> Rendered r ar
helpOver h as = MkRendered (h :: concatMap (.helpers) as)
  (\sp, ns => mapOutcome (EFnCall (Installed (Named (helperName ns h)))) (gatherAll (\a => a.render sp ns) as))

-- A call of an installed helper on plain arguments.
help : {0 r : Roster} -> {0 ar : Nat} -> FixedObj -> List (SqlExpr ar NotNull) -> Rendered r ar
help h as = helpOver h (map done as)

-- A frame's rendering: the helpers it calls and its expression, which reads no codebook (a sum's form reads its arms'
-- arrays, never a code), so it renders under any installation's names.
record Framed (0 r : Roster) (ar : Nat) where
  constructor MkFramed
  framedHelpers : List FixedObj
  framedSql : RosterSpell r -> SqlNames -> SqlExpr ar NotNull

-- A frame as a function's rendering.
asRendered : {0 r : Roster} -> {0 ar : Nat} -> Framed r ar -> Rendered r ar
asRendered (MkFramed hs g) = MkRendered hs (\sp, ns => Done (g sp ns))

-- One argument's frame: its binary form's byte length as an 8-byte big-endian word, then the form (Scalar.Send), the
-- framing packages/text's `framed` writes, so a digest computed by grizzle's SQL and one computed by TypeScript over
-- the same values agree byte for byte. Every form is IMMUTABLE and independent of the session's settings, so a
-- generated column or an index over a digest is honest; text reaches its UTF-8 bytes through the installed helper.
-- A sum's form (Scalar.Send's SumOf) is its tag's code, then each arm's fields' frames under `CASE cardinality(<its
-- array>) WHEN 1 THEN ... ELSE '\x' END`: only the tag's arm holds its element, so the bytes are the code and that
-- arm's fields, each length-framed (a nested sum's form among them), injective as every form is.
frameOf : {0 r : Roster} -> {0 ar : Nat} -> ((SendTy r), SqlExpr ar NotNull) -> Framed r ar
frameOf (t, x) = framed (sendForm t x)
  where
    plain : SqlExpr ar NotNull -> Framed r ar
    plain e = MkFramed [] (\_, _ => e)
    wrap : (SqlExpr ar NotNull -> SqlExpr ar NotNull) -> Framed r ar -> Framed r ar
    wrap f (MkFramed hs g) = MkFramed hs (\sp, ns => f (g sp ns))
    cat2 : Framed r ar -> Framed r ar -> Framed r ar
    cat2 (MkFramed hs g) (MkFramed ks q) = MkFramed (hs ++ ks) (\sp, ns => EBinOp OpConcat (g sp ns) (q sp ns))
    mutual
      bytesOf : SendBytes r ar -> Framed r ar
      bytesOf (Plain b) = plain b
      bytesOf (Utf8Of e) = MkFramed [HelperUtf8Bytes] (\_, ns => EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e])
      bytesOf (SumOf tag arms) = armsOf (plain tag) arms

      framed : SendBytes r ar -> Framed r ar
      framed b = wrap (\x => EBinOp OpConcat (cat FnInt8Send [ECast (cat FnOctetLength [x]) (TyBuiltin TInt8)]) x) (bytesOf b)

      armsOf : Framed r ar -> List (SqlExpr ar NotNull, List1 (SendBytes r ar)) -> Framed r ar
      armsOf acc [] = acc
      armsOf acc ((arr, f ::: fs) :: rest) =
        armsOf (cat2 acc (wrap (\g => ECaseSimple (cat FnCardinality [arr]) ((ELit (LitInt 1), g) ::: []) (ELit (LitBytes emptyBytes)))
                                (fieldsOf (framed f) fs))) rest

      fieldsOf : Framed r ar -> List (SendBytes r ar) -> Framed r ar
      fieldsOf acc [] = acc
      fieldsOf acc (f :: fs) = fieldsOf (cat2 acc (framed f)) fs

||| A value's frame at its send type, under an installation's names (what a lock key frames each term by, Lower.Locks).
export
frameSql : {0 r : Roster} -> {0 ar : Nat} -> RosterSpell r -> SqlNames -> SendTy r -> SqlExpr ar NotNull -> SqlExpr ar NotNull
frameSql sp ns t x = (frameOf (t, x)).framedSql sp ns

-- sha256 of the arguments' frames in order.
framedDigest : {0 r : Roster} -> {0 ar : Nat} -> List1 (SendTy r) -> SqlExpr ar NotNull -> List (SqlExpr ar NotNull) -> Rendered r ar
framedDigest (t ::: ts) a as = around (\e => cat FnSha256 [e]) (go (asRendered (frameOf (t, a))) (zip ts as))
  where
    go : Rendered r ar -> List ((SendTy r), SqlExpr ar NotNull) -> Rendered r ar
    go acc [] = acc
    go acc (x :: xs) = go (concat2 acc (asRendered (frameOf x))) xs

text : {0 ar : Nat} -> (s : String) -> {auto 0 noNul : hasNul s = False} -> SqlExpr ar NotNull
text s = ELit (LitText (MkPgText s noNul))

||| A match mode as ARE embedded options, set before the pattern: `c` or `i` its case, `p` or `s` its line breaks
||| (`p`: neither `.` nor a negated bracket matches one). A source beginning `***` or `(?` is refused, so these
||| options are the pattern's only ones.
modeOptions : {0 ar : Nat} -> MatchMode -> SqlExpr ar NotNull
modeOptions (MkMatchMode False False) = text "(?cp)"
modeOptions (MkMatchMode False True) = text "(?cs)"
modeOptions (MkMatchMode True False) = text "(?ip)"
modeOptions (MkMatchMode True True) = text "(?is)"

int : {0 ar : Nat} -> Integer -> SqlExpr ar NotNull
int n = ELit (LitInt n)

regconfig : {0 ar : Nat} -> SearchConfig -> SqlExpr ar NotNull
regconfig SearchSimple = ELit (LitTyped (TyBuiltin TRegconfig) (pgText "simple"))
regconfig SearchEnglish = ELit (LitTyped (TyBuiltin TRegconfig) (pgText "english"))

epoch : {0 ar : Nat} -> SqlExpr ar NotNull
epoch = ELit (LitTyped (TyBuiltin TDate) (pgText "1970-01-01"))

isIntegralTy : (ScalarTy r) -> Bool
isIntegralTy TyInt2 = True
isIntegralTy TyInt4 = True
isIntegralTy TyInt8 = True
isIntegralTy TyNatural = True
isIntegralTy _ = False

cmpOp : CmpOp -> BinOp
cmpOp CmpEq = OpEq
cmpOp CmpNe = OpNeq
cmpOp CmpLt = OpLt
cmpOp CmpLe = OpLte
cmpOp CmpGt = OpGt
cmpOp CmpGe = OpGte

arithSql : {0 ar : Nat} -> (n : RosterSpell r) -> SqlNames -> (op : ArithOp) -> ScalarTy r -> Vect (arithArity op) (SqlExpr ar NotNull) -> SqlExpr ar NotNull
arithSql _ _ Add _ [a, b] = EBinOp OpAdd a b
arithSql _ _ Sub _ [a, b] = EBinOp OpSub a b
arithSql _ _ Mul _ [a, b] = EBinOp OpMul a b
arithSql _ _ Div _ [a, b] = EBinOp OpDiv a b
arithSql _ _ Mod _ [a, b] = EBinOp OpMod a b
arithSql _ _ Neg _ [a] = EUnOp OpNeg a
-- integer division truncating toward zero, as int8: `/` on integers, `div` on numeric
arithSql _ _ Quot t [a, b] =
  if isIntegralTy t then ECast (EBinOp OpDiv a b) (TyBuiltin TInt8) else ECast (cat FnDiv [a, b]) (TyBuiltin TInt8)
arithSql _ _ Abs _ [a] = cat FnAbs [a]
arithSql _ _ Sign _ [a] = cat FnSign [a]
arithSql _ _ Round _ [a, s] = cat FnRound [a, s]
arithSql _ _ Trunc _ [a, s] = cat FnTrunc [a, s]
arithSql _ _ Ceil _ [a] = cat FnCeil [a]
arithSql _ _ Floor _ [a] = cat FnFloor [a]
arithSql _ _ Gcd _ [a, b] = cat FnGcd [a, b]
arithSql _ _ Lcm _ [a, b] = cat FnLcm [a, b]
-- power answers float8 or numeric; the result is cast back to the operands' type
arithSql n ns Power t [a, b] = ECast (cat FnPower [a, b]) (sqlTypeOf n ns t)
arithSql _ _ Sqrt _ [a] = cat FnSqrt [a]
arithSql _ _ WidthBucket _ [a, lo, hi, n] = cat FnWidthBucket [a, lo, hi, n]
arithSql _ _ MinScale _ [a] = cat FnMinScale [a]

lowerAsciiFrom : String
lowerAsciiFrom = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

lowerAsciiTo : String
lowerAsciiTo = "abcdefghijklmnopqrstuvwxyz"

||| lowerAscii's SQL, `translate(x, 'A..Z', 'a..z')`: the one spelling every statement and policy prints it by.
export
lowerAsciiSql : {0 ar : Nat} -> SqlExpr ar NotNull -> SqlExpr ar NotNull
lowerAsciiSql a = cat FnTranslate [a, text lowerAsciiFrom, text lowerAsciiTo]

||| lowercase's SQL, `lower(x)`.
export
lowercaseSql : {0 ar : Nat} -> SqlExpr ar NotNull -> SqlExpr ar NotNull
lowercaseSql a = cat FnLower [a]

textSql : {0 r : Roster} -> {0 ar : Nat} -> (op : TextOp) -> Vect (textArity op) (SqlExpr ar NotNull) -> Rendered r ar
textSql CharLength [a] = done (cat FnCharLength [a])
textSql OctetLength [a] = done (cat FnOctetLength [a])
textSql Utf16Length [a] = help HelperUtf16Length [a]
textSql Concat [a, b] = done (EBinOp OpConcat a b)
textSql StartsWith [a, b] = done (cat FnStartsWith [a, b])
textSql EndsWith [a, b] = done (EBinOp OpEq (cat FnRight [a, cat FnCharLength [b]]) b)
textSql Contains [a, b] = done (EBinOp OpGt (cat FnStrpos [a, b]) (int 0))
textSql Translate [a, f, t] = done (cat FnTranslate [a, f, t])
textSql LowerAscii [a] = done (lowerAsciiSql a)
textSql Lowercase [a] = done (lowercaseSql a)
textSql Collapse [a] = help HelperCollapse [a]
textSql ResolveReference [a, b] = help HelperResolveReference [a, b]
textSql CutBefore [a, b] = help HelperCutBefore [a, b]
textSql CutFrom [a, b] = help HelperCutFrom [a, b]
textSql Trim [a] = done (cat FnBtrim [a])
textSql Replace [a, f, t] = done (cat FnReplace [a, f, t])
textSql IsXsdPattern [a] = help HelperIsXsdPattern [a]
textSql ParseFloat8 [a] = done (ECast a (TyBuiltin TFloat8))
textSql ParseNumeric [a] = done (ECast a (TyBuiltin TNumeric))
-- convert_from and convert_to are STABLE in pg_proc; the installed helpers are IMMUTABLE over the database's fixed
-- UTF8 encoding, so a generated digest column can use them.
textSql Utf8Text [a] = help HelperUtf8Text [a]
textSql FromBase64 [a] = done (cat FnDecode [a, text "base64"])
textSql Sha256Text [a] = around (\e => cat FnSha256 [e]) (help HelperUtf8Bytes [a])
textSql Sha256Bytes [a] = done (cat FnSha256 [a])

searchSql : {0 ar : Nat} -> (op : SearchOp) -> SearchConfig -> Vect (searchArity op) (SqlExpr ar NotNull) -> SqlExpr ar NotNull
searchSql TextDocument c [a] = cat FnToTsvector [regconfig c, a]
searchSql WebsearchMatches c [d, q] = EBinOp OpTsMatch d (cat FnWebsearchToTsquery [regconfig c, q])
searchSql PlainMatches c [d, q] = EBinOp OpTsMatch d (cat FnPlainToTsquery [regconfig c, q])
searchSql WebsearchRank c [d, q] = cat FnTsRank [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRank c [d, q] = cat FnTsRank [d, cat FnPlainToTsquery [regconfig c, q]]
searchSql WebsearchRankCd c [d, q] = cat FnTsRankCd [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRankCd c [d, q] = cat FnTsRankCd [d, cat FnPlainToTsquery [regconfig c, q]]

setSql : {0 r : Roster} -> {0 ar : Nat} -> (op : SetOp) -> Vect (setArity op) (SqlExpr ar NotNull) -> Rendered r ar
setSql Union [a, b] = help HelperSetUnion [a, b]
setSql Intersection [a, b] = help HelperSetIntersection [a, b]
setSql Difference [a, b] = help HelperSetDifference [a, b]
setSql Cardinality [a] = done (cat FnCardinality [a])
setSql Subset [a, b] = done (EBinOp OpContainedBy a b)
setSql Disjoint [a, b] = done (EUnOp OpNot (EBinOp OpOverlaps a b))

netOp : NetOp -> BinOp
netOp NetWithin = OpInetSubEq
netOp NetStrictlyWithin = OpStrictLeft
netOp NetContains = OpInetSupEq
netOp NetStrictlyContains = OpStrictRight
netOp NetOverlaps = OpOverlaps

rangeSql : {0 r : Roster} -> {0 ar : Nat} -> (op : RangeOp) -> Vect (rangeArity op) (SqlExpr ar NotNull) -> Rendered r ar
rangeSql Lower [r] = done (cat FnLowerBound [r])
rangeSql Upper [r] = done (cat FnUpperBound [r])
rangeSql Width [r] = done (EBinOp OpSub (cat FnUpperBound [r]) (cat FnLowerBound [r]))
rangeSql PointIn [p, r] = done (EBinOp OpContains r p)
rangeSql Allen [a, mask, b] = help HelperAllen [a, mask, b]

-- A timestamptz's whole milliseconds or microseconds since the Unix epoch, exact: timestamptz_send is PostgreSQL's signed int8 microseconds
-- since 2000-01-01 (10957 days after 1970), read by the bytea-to-int8 cast. extract(epoch) is not exact at the ends of
-- the timestamp range, even as numeric. Milliseconds are floored before the offset is added (a microsecond before
-- 1970 is millisecond -1), so they stay exact past the last timestamp whose Unix microseconds fit int8.
epochReading : {0 ar : Nat} -> Resolution -> SqlExpr ar NotNull -> SqlExpr ar NotNull
epochReading res a =
  let pg = ECast (cat FnTimestamptzSend [a]) (TyBuiltin TInt8)
      seconds : Integer = 10957 * 86400 in
  case res of
    ResolutionMicros => EBinOp OpAdd pg (int (seconds * 1000000))
    ResolutionMillis =>
      let ms = cat FnFloor [EBinOp OpMul pg (ELit (LitNumeric False 1 3))] in
      EBinOp OpAdd (ECast ms (TyBuiltin TInt8)) (int (seconds * 1000))

-- A sum's identity image (Scalar.Image), its cell `x` read once per field:
--
--   sha256(CASE (x).c_0::int2 WHEN <arm's code> THEN '\x<handle's digest>' || <each field's image> ... ELSE <last arm's> END)
--
-- the last arm the ELSE, since the tag holds exactly one arm's code (the cell's domain), so the CASE is total and its
-- bytes are never NULL. Each field is read at its arm's slot, `(((x).c_k)[1]).c_i` (Logical.SumCell's layout: arm k
-- among the arms with fields, field i of its composite), only under its own arm's WHEN, where its array holds its one
-- element. Every function it calls is IMMUTABLE (the UTF-8 helper over the database's fixed encoding), so a digest
-- stands in a generated column, a check and a key. An arm's, an enumeration value's and a set member's handle reads its
-- code from the installation's codebook, which holds one for every declared handle.
sumDigestSql : {0 r : Roster} -> {0 ar : Nat} -> SumImage r -> SqlExpr ar NotNull -> Rendered r ar
sumDigestSql img x = MkRendered helpersOf (\sp, ns => mapOutcome (\c => cat FnSha256 [c]) (armsCase sp ns))
  where
    cellCol : Nat -> SqlIdent
    cellCol n = spell (FenceColumn (cast n))

    bytes : Bytes -> SqlExpr ar NotNull
    bytes b = ELit (LitBytes b)

    utf8 : SqlNames -> SqlExpr ar NotNull -> SqlExpr ar NotNull
    utf8 ns e = EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e]

    textImage : SqlNames -> SqlExpr ar NotNull -> SqlExpr ar NotNull
    textImage ns e = cat FnSha256 [utf8 ns e]

    readsText : ImagePart r -> Bool
    readsText ImageNumeric = True
    readsText ImageText = True
    readsText ImageInet = True
    readsText ImageCidr = True
    readsText _ = False

    helpersOf : List FixedObj
    helpersOf = if any (\a => any readsText a.fields) (neToList img.arms) then [HelperUtf8Bytes] else []

    codeOf : SqlNames -> QualName -> Name -> Outcome Integer
    codeOf ns q h = case ns.enumCode q h.text of
      Found n => Done (natToInteger n)
      Missing => Internal (MkIce InLogicalSql (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q)))))

    -- A simple CASE over `operand`'s int2 code, each (handle, result) its WHEN, the last its ELSE.
    byCode : SqlNames -> QualName -> SqlExpr ar NotNull -> NonEmpty (Name, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
    byCode ns q operand (MkNonEmpty first rest) = go first rest []
      where
        go : (Name, SqlExpr ar NotNull) -> List (Name, SqlExpr ar NotNull) -> List (SqlExpr ar NotNull, SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
        go (_, e) [] [] = Done e
        go (_, e) [] (w :: ws) = Done (ECaseSimple (ECast operand (TyBuiltin TInt2)) (w ::: ws) e)
        go (h, e) (n :: ns') acc = andThen (codeOf ns q h) (\c => go n ns' (acc ++ [(ELit (LitInt c), e)]))

    -- A float's binary64 bits, NaN's one form where it is NaN.
    floatImage : SqlExpr ar NotNull -> SqlExpr ar NotNull
    floatImage d = ECase ((EBinOp OpEq d (ELit (LitTyped (TyBuiltin TFloat8) (pgText "NaN"))), bytes (bytesFromList [0x7f, 0xf8, 0, 0, 0, 0, 0, 0])) ::: [])
                         (cat FnFloat8Send [d])

    fieldImage : RosterSpell r -> SqlNames -> ImagePart r -> SqlExpr ar NotNull -> Outcome (SqlExpr ar NotNull)
    fieldImage _ _ ImageBool e = Done (cat FnBoolSend [e])
    fieldImage _ _ ImageInt2 e = Done (cat FnInt2Send [e])
    fieldImage _ _ ImageInt4 e = Done (cat FnInt4Send [e])
    fieldImage _ _ ImageInt8 e = Done (cat FnInt8Send [e])
    fieldImage _ _ ImageFloat4 e = Done (floatImage (ECast e (TyBuiltin TFloat8)))
    fieldImage _ _ ImageFloat8 e = Done (floatImage e)
    fieldImage _ ns ImageNumeric e = Done (textImage ns (ECast (cat FnTrimScale [e]) (TyBuiltin TText)))
    fieldImage _ ns ImageText e = Done (textImage ns e)
    fieldImage _ _ ImageSha256 e = Done e
    fieldImage _ _ ImageUuid e = Done (cat FnUuidSend [e])
    fieldImage _ _ ImageDate e = Done (cat FnDateSend [e])
    fieldImage _ ns ImageInet e = Done (textImage ns (ECast e (TyBuiltin TText)))
    fieldImage _ ns ImageCidr e = Done (textImage ns (ECast e (TyBuiltin TText)))
    fieldImage sp ns (ImageHandle d hs) e = byCode ns (sp.slotName d) e (neMap (\h => (h, bytes (handleDigest h))) hs)
    fieldImage sp ns (ImageMembers d hs) e =
      let q = sp.slotName d
          ty = sqlTypeOf sp ns (TyEnum d) in
      mapOutcome (\ms => cat FnSha256 [foldl (EBinOp OpConcat) (bytes emptyBytes) ms])
        (gatherAll (\h => mapOutcome (\c =>
            ECase ((EBinOp OpContainedBy (EArray ty [ECast (ELit (LitInt c)) ty]) e, bytes (handleDigest h)) ::: []) (bytes emptyBytes))
          (codeOf ns q h)) (codePointOrder hs))

    -- An arm's bytes: its handle's digest, then each field's image, field i at `(((x).c_k)[1]).c_i`.
    armBytes : RosterSpell r -> SqlNames -> Nat -> ArmImage r -> Outcome (SqlExpr ar NotNull)
    armBytes sp ns k a =
      mapOutcome (foldl (EBinOp OpConcat) (bytes (handleDigest a.handle)))
        (gatherAll (\(i, p) => fieldImage sp ns p (EFieldAccess (ESumArm x (cellCol k)) (cellCol i))) (zip [0 .. length a.fields] a.fields))

    -- Every arm's bytes by its handle, an arm with fields at the next slot from 1.
    armsBytes : RosterSpell r -> SqlNames -> Nat -> List (ArmImage r) -> Outcome (List (Name, SqlExpr ar NotNull))
    armsBytes _ _ _ [] = Done []
    armsBytes sp ns k (a :: as) =
      let k' = case a.fields of { [] => k; _ => S k } in
      andThen (armBytes sp ns k a) (\b => mapOutcome ((a.handle, b) ::) (armsBytes sp ns k' as))

    armsCase : RosterSpell r -> SqlNames -> Outcome (SqlExpr ar NotNull)
    armsCase sp ns = andThen (armsBytes sp ns 1 (neToList img.arms)) (\bs => case bs of
      [] => Internal (MkIce InLogicalSql (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum (sp.slotName img.sum))))))
      (b :: rest) => byCode ns (sp.slotName img.tags) (EFieldAccess x (cellCol 0)) (MkNonEmpty b rest))

-- RFC 2104's HMAC-SHA256 of message `m` under key `k`, from PostgreSQL's own sha256 (no extension):
--
--   sha256((K XOR opad) || sha256((K XOR ipad) || m))
--
-- K the key padded with zero bytes to SHA-256's 64-byte block, a key longer than the block its SHA-256 first:
-- `substr(<key or its sha256> || '\x00' * 64, 1, 64)`. Each pad is one byte repeated (ipad 0x36, opad 0x5c), so K XOR a
-- pad is its eight 8-byte words each XORed with the byte repeated eight times, `int8send(int8xor(substr(K, 8i + 1,
-- 8)::int8, <pad>))`, the bytea-to-int8 cast reading the word big-endian as int8send writes it back. A text reaches its
-- bytes as its UTF-8 (the installed helper). Every call is IMMUTABLE, so the digest stands in a generated column.
hmacSql : {0 r : Roster} -> {0 ar : Nat} -> HmacInput -> HmacInput -> SqlExpr ar NotNull -> SqlExpr ar NotNull -> Rendered r ar
hmacSql kIn mIn k m = MkRendered helpersOf (\_, ns => Done (hmac (bytesOf ns kIn k) (bytesOf ns mIn m)))
  where
    helpersOf : List FixedObj
    helpersOf = case (kIn, mIn) of
      (HmacText, _) => [HelperUtf8Bytes]
      (_, HmacText) => [HelperUtf8Bytes]
      _ => []

    bytesOf : SqlNames -> HmacInput -> SqlExpr ar NotNull -> SqlExpr ar NotNull
    bytesOf ns HmacText e = EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e]
    bytesOf _ _ e = e

    block : Nat
    block = 64

    zeros : SqlExpr ar NotNull
    zeros = ELit (LitBytes (bytesFromList (replicate block 0)))

    -- The key as one block: its SHA-256 where it is longer than a block, then zero bytes to the block's length.
    padded : SqlExpr ar NotNull -> SqlExpr ar NotNull
    padded key =
      let short = ECase ((EBinOp OpGt (cat FnOctetLength [key]) (int (natToInteger block)), cat FnSha256 [key]) ::: []) key in
      cat FnSubstr [EBinOp OpConcat short zeros, int 1, int (natToInteger block)]

    -- The block XOR a pad byte repeated eight times (`word`), word by word.
    xored : SqlExpr ar NotNull -> Integer -> SqlExpr ar NotNull
    xored kb word = case map one [0 .. 7] of
      (w :: ws) => foldl (EBinOp OpConcat) w ws
      [] => kb
      where
        one : Integer -> SqlExpr ar NotNull
        one i = cat FnInt8Send [cat FnInt8Xor [ECast (cat FnSubstr [kb, int (8 * i + 1), int 8]) (TyBuiltin TInt8), int word]]

    hmac : SqlExpr ar NotNull -> SqlExpr ar NotNull -> SqlExpr ar NotNull
    hmac key message =
      let kb = padded key
          inner = cat FnSha256 [EBinOp OpConcat (xored kb 0x3636363636363636) message] in
      cat FnSha256 [EBinOp OpConcat (xored kb 0x5c5c5c5c5c5c5c5c) inner]

||| A function applied to its arguments, rendered: the helpers it calls and its expression.
export
scalarRendered : {0 r : Roster} -> {0 ar : Nat} -> (f : ScalarFn r) -> Vect (fnArity f) (SqlExpr ar NotNull) -> Rendered r ar
scalarRendered (FnCompare op _) [a, b] = done (EBinOp (cmpOp op) a b)
scalarRendered (FnLeast _) [a, b] = done (cat FnLeast [a, b])
scalarRendered (FnGreatest _) [a, b] = done (cat FnGreatest [a, b])
scalarRendered (FnArith op t) args = named (\sp, ns => arithSql sp ns op t args)
scalarRendered (FnText op) args = textSql op args
scalarRendered (FnSearch op c) args = done (searchSql op c args)
scalarRendered (FnSet op _) args = setSql op args
scalarRendered (FnSingleton q) [x] = named (\sp, ns => EArray (TyNamed (namedType ns (sp.slotName q))) [x])
scalarRendered (FnNet op _ _) [a, b] = done (EBinOp (netOp op) a b)
scalarRendered (FnRange op _) args = rangeSql op args
scalarRendered (FnTime Wall) [a] = help HelperWall [a]
scalarRendered (FnTime (Epoch res)) [a] = done (epochReading res a)
scalarRendered (FnTime EpochDay) [a] = done (EBinOp OpSub a epoch)
scalarRendered (FnTime DateOfEpochDay) [a] = done (EBinOp OpAdd epoch a)
scalarRendered (FnTime PlusMillis) [a, b] = help HelperPlusMillis [a, b]
scalarRendered (FnTime UtcHour) [a] = help HelperUtcHour [a]
scalarRendered FnFloatBits [a] = done (cat FnFloat8Send [a])
scalarRendered (FnCosineDistance _ _) [a, b] = done (EBinOp OpCosineDistance a b)
scalarRendered (FnMatches m) [a, p] = done (EBinOp OpRegexMatch a (EBinOp OpConcat (modeOptions m) p))
scalarRendered (FnCast _ to) [a] = named (\sp, ns => ECast a (sqlTypeOf sp ns to))
scalarRendered (FnAtBase _ base) [a] = named (\sp, ns => ECast a (sqlTypeOf sp ns base))
scalarRendered (FnFramedSha256 ts@(_ ::: _)) (a :: as) = framedDigest ts a (toList as)
scalarRendered (FnShard n _ ts@(_ ::: _)) (a :: as) = helpOver HelperShardOf [done (ELit (LitInt (cast n))), framedDigest ts a (toList as)]
scalarRendered (FnSumDigest img) [x] = sumDigestSql img x
scalarRendered (FnHmacSha256 k m) [key, message] = hmacSql k m key message

||| The SQL of a function applied to its arguments.
export
scalarSql : {0 ar : Nat} -> (n : RosterSpell r) -> SqlNames -> (f : ScalarFn r) -> Vect (fnArity f) (SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
scalarSql n ns f args = (scalarRendered f args).render n ns
