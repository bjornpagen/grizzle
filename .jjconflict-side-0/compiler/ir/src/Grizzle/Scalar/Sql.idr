module Grizzle.Scalar.Sql

import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Scalar.Registry
import Grizzle.Sql.Ast
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

%default total

-- How each scalar function prints: a NOT NULL SQL expression of NOT NULL arguments, given the function's
-- preconditions (Scalar.Registry), which the checker has discharged. Where PostgreSQL has no expression of the
-- meaning, the function calls an installed helper in the internals schema (Ddl creates them; C.UTF-8 and the
-- fixed regconfig keep every one IMMUTABLE).

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| How the printer names what the schema declares: the installation's root (whose internals schema holds the
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| helpers, Name's `Fixed Helper…`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
=======
||| helpers, Name's closed `Helper`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| helpers, Name's closed `Helper`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
||| of), and the installation's types (refinement, sum, enumerated and set types) by their semantic names, which the
||| pipeline spells from its checked catalogue.
=======
||| Where an expression is printed: in a statement, planned under its own advice, where a STABLE builtin runs inside
||| the statement's plan; or in a definition (a generated column, a CHECK, a domain's predicate), which PostgreSQL
||| requires IMMUTABLE, so a STABLE builtin is reached through its installed IMMUTABLE helper there alone (a helper call
||| PostgreSQL does not inline runs as a query of its own, planned under the calling statement's advice).
public export
data ExprSite = InStatement | InDefinition

||| How the printer names what the schema declares: the installation's root (whose internals schema holds the
||| helpers, Name's closed `Helper`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
||| of), and the installation's types (refinement, sum, enumerated and set types) by their semantic names, which the
||| pipeline spells from its checked catalogue; and where its expressions are printed.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| How the printer names what the schema declares: the installation's root (whose internals schema holds the
||| helpers, Name's closed `Helper`: total SQL functions of NOT NULL arguments for what PostgreSQL has no expression
||| of), and the installation's types (refinement, sum, enumerated and set types) by their semantic names, which the
||| pipeline spells from its checked catalogue.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record SqlNames where
  constructor MkSqlNames
  root : RootName
  namedType : QualName -> QualIdent
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

rangeTypeOf : ScalarTy -> BuiltinType
rangeTypeOf TyInt4 = TInt4Range
rangeTypeOf TyDate = TDateRange
rangeTypeOf TyTimestamp = TTstzRange
rangeTypeOf (TyNumeric _) = TNumRange
rangeTypeOf _ = TInt8Range

||| A scalar type as SQL spells it.
export
sqlTypeOf : SqlNames -> ScalarTy -> SqlType
sqlTypeOf _ TyBool = TyBuiltin TBool
sqlTypeOf _ TyInt2 = TyBuiltin TInt2
sqlTypeOf _ TyInt4 = TyBuiltin TInt4
sqlTypeOf _ TyInt8 = TyBuiltin TInt8
sqlTypeOf _ TyNatural = TyBuiltin TInt8
sqlTypeOf _ TyFloat4 = TyBuiltin TFloat4
sqlTypeOf _ TyFloat8 = TyBuiltin TFloat8
sqlTypeOf _ TyMoney = TyBuiltin TMoney
sqlTypeOf _ TyDate = TyBuiltin TDate
sqlTypeOf _ TyTimestamp = TyBuiltin TTimestamptz
sqlTypeOf _ TyUuid = TyBuiltin TUuid
sqlTypeOf _ TyBytea = TyBuiltin TBytea
sqlTypeOf _ TySha256 = TyBuiltin TBytea
sqlTypeOf _ TyInet = TyBuiltin TInet
sqlTypeOf _ TyCidr = TyBuiltin TCidr
sqlTypeOf _ (TyNumeric NumericAny) = TyBuiltin TNumeric
sqlTypeOf _ (TyNumeric NumericIntegral) = TyBuiltin TNumeric
sqlTypeOf _ (TyNumeric (NumericFixed p s)) = TyNumeric p s
sqlTypeOf _ TyText = TyBuiltin TText
sqlTypeOf _ (TyRange t) = TyBuiltin (rangeTypeOf t)
sqlTypeOf _ (TyVector d) = TyVector d
sqlTypeOf _ (TySearch _) = TyBuiltin TTsvector
sqlTypeOf ns (TyRefinement q) = TyNamed (namedType ns q)
sqlTypeOf ns (TySum q) = TyNamed (namedType ns q)
sqlTypeOf ns (TyEnum q _) = TyNamed (namedType ns q)
sqlTypeOf ns (TySet q) = TyArray (TyNamed (namedType ns q))

cat : CatalogFn -> List (SqlExpr NotNull) -> SqlExpr NotNull
cat f = EFnCall (Catalog f)

help : SqlNames -> FixedObj -> List (SqlExpr NotNull) -> SqlExpr NotNull
help ns h = EFnCall (Installed (spellIn (InternalsSchema (root ns)) (Fixed h)))

-- sha256 of the arguments' frames in order (frame: the installed IMMUTABLE helper over one argument's canonical
-- text under the fixed DateStyle (ISO, YMD), IntervalStyle (postgres), TimeZone (UTC), extra_float_digits (1) and
-- bytea_output (hex) the helper pins, so a digest never depends on a session's settings
-- states: its byte length as int8send, then its UTF-8 bytes).
framedDigest : SqlNames -> SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
framedDigest ns a as = cat FnSha256 [go (frame a) as]
  where
    frame : SqlExpr NotNull -> SqlExpr NotNull
    frame x = help ns HelperFrame [x]

    go : SqlExpr NotNull -> List (SqlExpr NotNull) -> SqlExpr NotNull
    go acc [] = acc
    go acc (x :: xs) = go (EBinOp OpConcat acc (frame x)) xs

text : (s : String) -> {auto 0 noNul : hasNul s = False} -> SqlExpr NotNull
text s = ELit (LitText s noNul)

int : Integer -> SqlExpr NotNull
int n = ELit (LitInt n)

regconfig : SearchConfig -> SqlExpr NotNull
regconfig SearchSimple = ELit (LitTyped (TyBuiltin TRegconfig) "simple" Refl)
regconfig SearchEnglish = ELit (LitTyped (TyBuiltin TRegconfig) "english" Refl)

epoch : SqlExpr NotNull
epoch = ELit (LitTyped (TyBuiltin TDate) "1970-01-01" Refl)

isIntegralTy : ScalarTy -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
  ||| A handle's live code in its enumerated type (Grizzle.Check.Codebook, gaps left by retired codes kept), the
  ||| value a literal of the enumeration is printed as; a handle no live code holds is missing.
  enumCode : QualName -> String -> Lookup Nat
=======
  ||| A handle's live code in its enumerated type (Grizzle.Check.Codebook, gaps left by retired codes kept), the
  ||| value a literal of the enumeration is printed as; a handle no live code holds is missing.
  enumCode : QualName -> String -> Lookup Nat
  site : ExprSite
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A handle's live code in its enumerated type (Grizzle.Check.Codebook, gaps left by retired codes kept), the
  ||| value a literal of the enumeration is printed as; a handle no live code holds is missing.
  enumCode : QualName -> String -> Lookup Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  helpers : List Helper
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
helperName : SqlNames -> Helper -> QualIdent
helperName ns h = spellIn (InternalsSchema (root ns)) (Fixed (FixedHelper h))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A call of an installed helper on rendered arguments: the one site a helper call is made at.
helpOver : {0 r : Roster} -> {0 ar : Nat} -> Helper -> List (Rendered r ar) -> Rendered r ar
helpOver h as = MkRendered (h :: concatMap (.helpers) as)
  (\sp, ns => mapOutcome (EFnCall (Installed (Named (helperName ns h)))) (gatherAll (\a => a.render sp ns) as))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
||| A helper's call on its arguments: in a statement, the STABLE builtin a helper only wraps for immutability (UTF-8's
||| conversions, convert_to and convert_from), so no helper query runs per row under the statement's advice; in a
||| definition, or for any other helper, the installed helper by its name.
export
helperCall : {0 ar : Nat} -> SqlNames -> Helper -> List (SqlExpr ar NotNull) -> SqlExpr ar NotNull
helperCall ns h xs = case (ns.site, builtinOf h xs) of
    (InStatement, Found e) => e
    _ => EFnCall (Installed (Named (helperName ns h))) xs
  where
    builtinOf : Helper -> List (SqlExpr ar NotNull) -> Lookup (SqlExpr ar NotNull)
    builtinOf HelperUtf8Bytes [x] = Found (EFnCall (Catalog FnConvertTo) [x, ELit (LitText (MkPgText "UTF8" Refl))])
    builtinOf HelperUtf8Text [x] = Found (EFnCall (Catalog FnConvertFrom) [x, ELit (LitText (MkPgText "UTF8" Refl))])
    builtinOf _ _ = Missing

-- A call of an installed helper on rendered arguments: the one site a helper call is made at.
helpOver : {0 r : Roster} -> {0 ar : Nat} -> Helper -> List (Rendered r ar) -> Rendered r ar
helpOver h as = MkRendered (h :: concatMap (.helpers) as)
  (\sp, ns => mapOutcome (helperCall ns h) (gatherAll (\a => a.render sp ns) as))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A call of an installed helper on plain arguments.
help : {0 r : Roster} -> {0 ar : Nat} -> Helper -> List (SqlExpr ar NotNull) -> Rendered r ar
help h as = helpOver h (map done as)

-- A frame's rendering: the helpers it calls and its expression, which reads no codebook (a sum's form reads its arms'
-- arrays, never a code), so it renders under any installation's names.
record Framed (0 r : Roster) (ar : Nat) where
  constructor MkFramed
  framedHelpers : List Helper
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      bytesOf (Utf8Of e) = MkFramed [HelperUtf8Bytes] (\_, ns => EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e])
=======
      bytesOf (Utf8Of e) = MkFramed [HelperUtf8Bytes] (\_, ns => helperCall ns HelperUtf8Bytes [e])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      bytesOf (Utf8Of e) = MkFramed [HelperUtf8Bytes] (\_, ns => EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
arithSql : SqlNames -> (op : ArithOp) -> ScalarTy -> Vect (arithArity op) (SqlExpr NotNull) -> SqlExpr NotNull
arithSql _ Add _ [a, b] = EBinOp OpAdd a b
arithSql _ Sub _ [a, b] = EBinOp OpSub a b
arithSql _ Mul _ [a, b] = EBinOp OpMul a b
arithSql _ Div _ [a, b] = EBinOp OpDiv a b
arithSql _ Mod _ [a, b] = EBinOp OpMod a b
arithSql _ Neg _ [a] = EUnOp OpNeg a
-- integer division truncating toward zero, as int8: `/` on integers, `div` on numeric
arithSql _ Quot t [a, b] =
  if isIntegralTy t then ECast (EBinOp OpDiv a b) (TyBuiltin TInt8) else ECast (cat FnDiv [a, b]) (TyBuiltin TInt8)
arithSql _ Abs _ [a] = cat FnAbs [a]
arithSql _ Sign _ [a] = cat FnSign [a]
arithSql _ Round _ [a, s] = cat FnRound [a, s]
arithSql _ Trunc _ [a, s] = cat FnTrunc [a, s]
arithSql _ Ceil _ [a] = cat FnCeil [a]
arithSql _ Floor _ [a] = cat FnFloor [a]
arithSql _ Gcd _ [a, b] = cat FnGcd [a, b]
arithSql _ Lcm _ [a, b] = cat FnLcm [a, b]
-- power answers float8 or numeric; the result is cast back to the operands' type
arithSql ns Power t [a, b] = ECast (cat FnPower [a, b]) (sqlTypeOf ns t)
arithSql _ Sqrt _ [a] = cat FnSqrt [a]
arithSql _ WidthBucket _ [a, lo, hi, n] = cat FnWidthBucket [a, lo, hi, n]
arithSql _ MinScale _ [a] = cat FnMinScale [a]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

lowerAsciiFrom : String
lowerAsciiFrom = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"

lowerAsciiTo : String
lowerAsciiTo = "abcdefghijklmnopqrstuvwxyz"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
textSql : SqlNames -> (op : TextOp) -> Vect (textArity op) (SqlExpr NotNull) -> SqlExpr NotNull
textSql _ CharLength [a] = cat FnCharLength [a]
textSql _ OctetLength [a] = cat FnOctetLength [a]
textSql ns Utf16Length [a] = help ns HelperUtf16Length [a]
textSql _ Concat [a, b] = EBinOp OpConcat a b
textSql _ StartsWith [a, b] = cat FnStartsWith [a, b]
textSql _ EndsWith [a, b] = EBinOp OpEq (cat FnRight [a, cat FnCharLength [b]]) b
textSql _ Contains [a, b] = EBinOp OpGt (cat FnStrpos [a, b]) (int 0)
textSql _ Matches [a, p] = EBinOp OpRegexMatch a p
textSql _ Translate [a, f, t] = cat FnTranslate [a, f, t]
textSql _ LowerAscii [a] = cat FnTranslate [a, text lowerAsciiFrom, text lowerAsciiTo]
textSql _ Lowercase [a] = cat FnLower [a]
textSql ns Collapse [a] = help ns HelperCollapse [a]
textSql ns ResolveReference [a, b] = help ns HelperResolveReference [a, b]
textSql ns CutBefore [a, b] = help ns HelperCutBefore [a, b]
textSql ns CutFrom [a, b] = help ns HelperCutFrom [a, b]
textSql _ Trim [a] = cat FnBtrim [a]
textSql _ Replace [a, f, t] = cat FnReplace [a, f, t]
textSql ns IsXsdPattern [a] = help ns HelperIsXsdPattern [a]
textSql _ ParseFloat8 [a] = ECast a (TyBuiltin TFloat8)
textSql _ ParseNumeric [a] = ECast a (TyBuiltin TNumeric)
-- convert_from and convert_to are STABLE in pg_proc; the installed helpers are IMMUTABLE over the database's fixed
-- UTF8 encoding, so a generated digest column can use them.
textSql ns Utf8Text [a] = help ns HelperUtf8Text [a]
textSql _ FromBase64 [a] = cat FnDecode [a, text "base64"]
textSql ns Sha256Text [a] = cat FnSha256 [help ns HelperUtf8Bytes [a]]
textSql _ Sha256Bytes [a] = cat FnSha256 [a]

searchSql : (op : SearchOp) -> SearchConfig -> Vect (searchArity op) (SqlExpr NotNull) -> SqlExpr NotNull
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
-- UTF-16 code units: a code point past U+FFFF is a surrogate pair, so it counts once more than its one character
textSql Utf16Length [a] = done (EBinOp OpAdd (cat FnCharLength [a]) (cat FnRegexpCount [a, text "[\\U00010000-\\U0010FFFF]"]))
textSql Concat [a, b] = done (EBinOp OpConcat a b)
textSql StartsWith [a, b] = done (cat FnStartsWith [a, b])
textSql EndsWith [a, b] = done (EBinOp OpEq (cat FnRight [a, cat FnCharLength [b]]) b)
textSql Contains [a, b] = done (EBinOp OpGt (cat FnStrpos [a, b]) (int 0))
textSql Translate [a, f, t] = done (cat FnTranslate [a, f, t])
textSql LowerAscii [a] = done (lowerAsciiSql a)
textSql Lowercase [a] = done (lowercaseSql a)
-- whiteSpace collapse (XML Schema 1.0 Part 2, 4.3.6): each run of tab, LF, CR and space one space, then the space at
-- either end dropped; no other character is white space to it
textSql Collapse [a] = done (cat FnBtrim [cat FnRegexpReplace [a, text "[ \t\n\r]+", text " ", text "g"], text " "])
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
searchSql TextDocument c [a] = cat FnToTsvector [regconfig c, a]
searchSql WebsearchMatches c [d, q] = EBinOp OpTsMatch d (cat FnWebsearchToTsquery [regconfig c, q])
searchSql PlainMatches c [d, q] = EBinOp OpTsMatch d (cat FnPlainToTsquery [regconfig c, q])
searchSql WebsearchRank c [d, q] = cat FnTsRank [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRank c [d, q] = cat FnTsRank [d, cat FnPlainToTsquery [regconfig c, q]]
searchSql WebsearchRankCd c [d, q] = cat FnTsRankCd [d, cat FnWebsearchToTsquery [regconfig c, q]]
searchSql PlainRankCd c [d, q] = cat FnTsRankCd [d, cat FnPlainToTsquery [regconfig c, q]]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
setSql : SqlNames -> (op : SetOp) -> Vect (setArity op) (SqlExpr NotNull) -> SqlExpr NotNull
setSql ns Union [a, b] = help ns HelperSetUnion [a, b]
setSql ns Intersection [a, b] = help ns HelperSetIntersection [a, b]
setSql ns Difference [a, b] = help ns HelperSetDifference [a, b]
setSql _ Cardinality [a] = cat FnCardinality [a]
setSql _ Subset [a, b] = EBinOp OpContainedBy a b
setSql _ Disjoint [a, b] = EUnOp OpNot (EBinOp OpOverlaps a b)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A set operation's helper over its operands' codes (an enumeration's domain is over int2), its answer read back at
-- the set's type.
setHelp : {0 r : Roster} -> {0 ar : Nat} -> Helper -> Slot r KEnum -> SqlExpr ar NotNull -> SqlExpr ar NotNull -> Rendered r ar
setHelp h q a b =
  let codes = TyArray (TyBuiltin TInt2) in
  MkRendered [h] (\sp, ns => Done (ECast (EFnCall (Installed (Named (helperName ns h))) [ECast a codes, ECast b codes])
                                          (TyArray (TyNamed (namedType ns (sp.slotName q))))))

setSql : {0 r : Roster} -> {0 ar : Nat} -> (op : SetOp) -> Slot r KEnum -> Vect (setArity op) (SqlExpr ar NotNull) -> Rendered r ar
setSql Union q [a, b] = setHelp HelperSetUnion q a b
setSql Intersection q [a, b] = setHelp HelperSetIntersection q a b
setSql Difference q [a, b] = setHelp HelperSetDifference q a b
setSql Cardinality _ [a] = done (cat FnCardinality [a])
setSql Subset _ [a, b] = done (EBinOp OpContainedBy a b)
setSql Disjoint _ [a, b] = done (EUnOp OpNot (EBinOp OpOverlaps a b))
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

netOp : NetOp -> BinOp
netOp NetWithin = OpInetSubEq
netOp NetStrictlyWithin = OpStrictLeft
netOp NetContains = OpInetSupEq
netOp NetStrictlyContains = OpStrictRight
netOp NetOverlaps = OpOverlaps

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rangeSql : SqlNames -> (op : RangeOp) -> Vect (rangeArity op) (SqlExpr NotNull) -> SqlExpr NotNull
rangeSql _ Lower [r] = cat FnLowerBound [r]
rangeSql _ Upper [r] = cat FnUpperBound [r]
rangeSql _ Width [r] = EBinOp OpSub (cat FnUpperBound [r]) (cat FnLowerBound [r])
rangeSql _ PointIn [p, r] = EBinOp OpContains r p
rangeSql ns Allen [a, mask, b] = help ns HelperAllen [a, mask, b]

||| The SQL of a function applied to its arguments.
export
scalarSql : SqlNames -> (f : ScalarFn) -> Vect (fnArity f) (SqlExpr NotNull) -> SqlExpr NotNull
scalarSql _ (FnCompare op _) [a, b] = EBinOp (cmpOp op) a b
scalarSql _ (FnLeast _) [a, b] = cat FnLeast [a, b]
scalarSql _ (FnGreatest _) [a, b] = cat FnGreatest [a, b]
scalarSql ns (FnArith op t) args = arithSql ns op t args
scalarSql ns (FnText op) args = textSql ns op args
scalarSql _ (FnSearch op c) args = searchSql op c args
scalarSql ns (FnSet op _) args = setSql ns op args
scalarSql ns (FnSingleton q _) [x] = EArray (TyNamed (namedType ns q)) [x]
scalarSql _ (FnNet op _ _) [a, b] = EBinOp (netOp op) a b
scalarSql ns (FnRange op _) args = rangeSql ns op args
scalarSql ns (FnTime Wall) [a] = help ns HelperWall [a]
scalarSql _ (FnTime EpochDay) [a] = EBinOp OpSub a epoch
scalarSql _ (FnTime DateOfEpochDay) [a] = EBinOp OpAdd epoch a
scalarSql ns (FnTime PlusMillis) [a, b] = help ns HelperPlusMillis [a, b]
scalarSql ns (FnTime UtcHour) [a] = help ns HelperUtcHour [a]
scalarSql _ FnFloatBits [a] = cat FnFloat8Send [a]
scalarSql _ (FnCosineDistance _) [a, b] = EBinOp OpCosineDistance a b
scalarSql ns (FnCast _ to) [a] = ECast a (sqlTypeOf ns to)
scalarSql ns (FnFramedSha256 (_ ::: _)) (a :: as) = framedDigest ns a (toList as)
scalarSql ns (FnShard n (_ ::: _)) (a :: as) =
  help ns HelperShardOf [ELit (LitInt (cast n)), framedDigest ns a (toList as)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether ranges `a` and `b` stand in one of the Allen relations `mask` names: bit i of the mask (two's complement, as
||| int4and reads it) is the i-th relation of before, meets, overlaps, starts, during, finishes, equals, after, metBy,
||| overlappedBy, startedBy, contains, finishedBy. The relations are those of two non-empty ranges, read by PostgreSQL's
||| own range operators, so an unbounded end and an inclusive bound are read as the range type reads them: disjoint
||| ranges are before or meets (`<<`, adjacent `-|-` or not) or after or metBy (`>>`); overlapping ones (`&&`) are
||| placed by how their lower ends compare (`&>` each way) and their upper ends (`&<` each way), the nine pairs being the
||| nine other relations. An empty range stands in none, so its code is 0 and no mask holds it.
export
allenSql : {0 ar : Nat} -> (a, mask, b : SqlExpr ar NotNull) -> SqlExpr ar NotNull
allenSql a mask b =
  let both = \x, y => EBinOp OpAnd x y
      notE = EUnOp OpNot
      adjacent = EBinOp OpAdjacent a b
      lowerLt = notE (EBinOp OpNotExtendLeft a b)
      lowerEq = both (EBinOp OpNotExtendLeft a b) (EBinOp OpNotExtendLeft b a)
      lowerGt = notE (EBinOp OpNotExtendLeft b a)
      upperLt = notE (EBinOp OpNotExtendRight b a)
      upperEq = both (EBinOp OpNotExtendRight a b) (EBinOp OpNotExtendRight b a)
      upperGt = notE (EBinOp OpNotExtendRight a b)
      code = ECase ((both (EBinOp OpStrictLeft a b) (notE adjacent), int 1)
                    ::: [ (EBinOp OpStrictLeft a b, int 2)
                        , (both (EBinOp OpStrictRight a b) (notE adjacent), int 128)
                        , (EBinOp OpStrictRight a b, int 256)
                        , (notE (EBinOp OpOverlaps a b), int 0)
                        , (both lowerLt upperLt, int 4)
                        , (both lowerEq upperLt, int 8)
                        , (both lowerGt upperLt, int 16)
                        , (both lowerGt upperEq, int 32)
                        , (both lowerEq upperEq, int 64)
                        , (both lowerGt upperGt, int 512)
                        , (both lowerEq upperGt, int 1024)
                        , (both lowerLt upperGt, int 2048) ])
               -- the one pair left: lower below, upper at (finishedBy)
               (int 4096) in
  EBinOp OpNeq (cat FnInt4And [mask, code]) (int 0)

rangeSql : {0 r : Roster} -> {0 ar : Nat} -> (op : RangeOp) -> Vect (rangeArity op) (SqlExpr ar NotNull) -> Rendered r ar
rangeSql Lower [r] = done (cat FnLowerBound [r])
rangeSql Upper [r] = done (cat FnUpperBound [r])
rangeSql Width [r] = done (EBinOp OpSub (cat FnUpperBound [r]) (cat FnLowerBound [r]))
rangeSql PointIn [p, r] = done (EBinOp OpContains r p)
rangeSql Allen [a, mask, b] = done (allenSql a mask b)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    utf8 ns e = EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e]
=======
    utf8 ns e = helperCall ns HelperUtf8Bytes [e]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    utf8 ns e = EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    textImage : SqlNames -> SqlExpr ar NotNull -> SqlExpr ar NotNull
    textImage ns e = cat FnSha256 [utf8 ns e]

    readsText : ImagePart r -> Bool
    readsText ImageNumeric = True
    readsText ImageText = True
    readsText ImageInet = True
    readsText ImageCidr = True
    readsText _ = False

    helpersOf : List Helper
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
    helpersOf : List Helper
    helpersOf = case (kIn, mIn) of
      (HmacText, _) => [HelperUtf8Bytes]
      (_, HmacText) => [HelperUtf8Bytes]
      _ => []

    bytesOf : SqlNames -> HmacInput -> SqlExpr ar NotNull -> SqlExpr ar NotNull
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    bytesOf ns HmacText e = EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e]
=======
    bytesOf ns HmacText e = helperCall ns HelperUtf8Bytes [e]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    bytesOf ns HmacText e = EFnCall (Installed (Named (helperName ns HelperUtf8Bytes))) [e]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
scalarRendered (FnSet op q) args = setSql op q args
scalarRendered (FnSingleton q) [x] = named (\sp, ns => EArray (TyNamed (namedType ns (sp.slotName q))) [x])
scalarRendered (FnNet op _ _) [a, b] = done (EBinOp (netOp op) a b)
scalarRendered (FnRange op _) args = rangeSql op args
-- the wall clock at UTC is the instant itself: the offset of UTC is zero at every instant
scalarRendered (FnTime Wall) [a] = done a
scalarRendered (FnTime (Epoch res)) [a] = done (epochReading res a)
scalarRendered (FnTime EpochDay) [a] = done (EBinOp OpSub a epoch)
scalarRendered (FnTime DateOfEpochDay) [a] = done (EBinOp OpAdd epoch a)
scalarRendered (FnTime PlusMillis) [a, b] = help HelperPlusMillis [a, b]
scalarRendered (FnTime UtcHour) [a] = help HelperUtcHour [a]
scalarRendered FnFloatBits [a] = done (cat FnFloat8Send [a])
scalarRendered (FnCosineDistance _ _) [a, b] = done (EBinOp OpCosineDistance a b)
scalarRendered (FnMatches m) [a, p] = done (EBinOp OpRegexMatch a (EBinOp OpConcat (modeOptions m) p))
scalarRendered (FnCast _ to) [a] = named (\sp, ns => ECast a (sqlTypeOf sp ns to))
scalarRendered (FnAtBase _ base _) [a] = named (\sp, ns => ECast a (sqlTypeOf sp ns base))
scalarRendered (FnAsRefinement q _) [a] = named (\sp, ns => ECast a (sqlTypeOf sp ns (TyRefinement q)))
scalarRendered (FnFramedSha256 ts@(_ ::: _)) (a :: as) = framedDigest ts a (toList as)
scalarRendered (FnShard n _ ts@(_ ::: _)) (a :: as) = helpOver HelperShardOf [done (ELit (LitInt (cast n))), framedDigest ts a (toList as)]
scalarRendered (FnSumDigest img) [x] = sumDigestSql img x
scalarRendered (FnHmacSha256 k m) [key, message] = hmacSql k m key message

||| The SQL of a function applied to its arguments.
export
scalarSql : {0 ar : Nat} -> (n : RosterSpell r) -> SqlNames -> (f : ScalarFn r) -> Vect (fnArity f) (SqlExpr ar NotNull) -> Outcome (SqlExpr ar NotNull)
scalarSql n ns f args = (scalarRendered f args).render n ns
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
