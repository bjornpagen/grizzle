||| Computed attributes, as the schema checker admits them (owner N-COMPUTED; Check.Schema calls `checkComputed` for
||| every base attribute written as computed, stores what it accepts by relation and attribute, and answers
||| `computedInputs` and `digestSources` by `inputsOf` and `digestOf`): an attribute whose value is a term over its own row,
||| stored by PostgreSQL as a generated column (`GENERATED ALWAYS AS (term) STORED`) and recomputed on every write of
||| that row, so a content-derived fact (a digest, a length, a predecessor's number) is stored and never recomputed by
||| a read.
|||
||| PostgreSQL computes a generated column from its row's stored columns alone, so the term reads nothing but the
||| row's attributes that are not themselves computed, literals and built-in functions of them. Each other leaf is
||| refused here at its node, naming what it reads (ComputedNotRowLocal); an attribute the row does not hold is refused
||| as unknown. What needs the terms typed (its type against the attribute's, a stable function, a precondition it
||| cannot prove) is Logical.Computed's, where Build types the term.
module Grizzle.Check.Schema.Computed

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| How a row's attribute stands to a term over that row: readable, not an attribute of the row, or held but not
||| readable by this term (what it would read instead).
public export
data AttrRead : Type where
  Readable : AttrRead
  NotOfRow : AttrRead
  Unreadable : RowForeign -> AttrRead

||| What a term over one row reads that the row does not give it: an attribute the row does not hold, or a foreign
||| term.
public export
data RowFault : Type where
  UnknownRowAttribute : (attribute : String) -> RowFault
  ForeignTerm : RowForeign -> RowFault

-- The relation a source reads, by name (`self` is the row's own relation).
sourceName : QualName -> SourceDesc -> String
sourceName _ (SourceRelation n) = n.text
sourceName _ (SourceQuery n _) = n.text
sourceName _ (SourceRelationParam n) = n.text
sourceName rel SourceSelf = rel.name
sourceName _ (SourceCall n _) = n.text

-- An attribute leaf, its fault (if any) at its `attribute` node.
attrFault : (String -> AttrRead) -> JsonPath -> Name -> List (JsonPath, RowFault)
attrFault reads p a = case reads a.text of
  Readable => []
  NotOfRow => [(p ++ [AtKey "attribute"], UnknownRowAttribute a.text)]
  Unreadable why => [(p ++ [AtKey "attribute"], ForeignTerm why)]

mutual
  ||| Every fault of a term over one row of `rel`, each at its node, in reading order: the one walk of a row term (a
  ||| tuple constraint's predicate and a computed attribute's term are both such a term, and differ only in which of
  ||| the row's attributes they may read, `reads`).
  export
  rowTermFaults : QualName -> (String -> AttrRead) -> JsonPath -> ExprDesc -> List (JsonPath, RowFault)
  rowTermFaults rel reads p (ExprField a) = attrFault reads p a
  rowTermFaults rel reads p (ExprRow a) = attrFault reads p a
  rowTermFaults rel reads p (ExprLiteral _) = []
  rowTermFaults rel reads p (ExprParam _) = [(p, ForeignTerm ReadsParameter)]
  rowTermFaults rel reads p (ExprClaim _ _) = [(p, ForeignTerm ReadsClaim)]
  rowTermFaults rel reads p ExprTransactionTime = [(p, ForeignTerm ReadsTransactionTime)]
  rowTermFaults rel reads p (ExprAttribute _ _) = [(p, ForeignTerm ReadsRuleTerm)]
  rowTermFaults rel reads p (ExprOuter _) = [(p, ForeignTerm ReadsRuleTerm)]
  rowTermFaults rel reads p ExprValue = [(p, ForeignTerm ReadsForeignContext)]
  rowTermFaults rel reads p (ExprInput _) = [(p, ForeignTerm ReadsForeignContext)]
  rowTermFaults rel reads p (ExprOutput _) = [(p, ForeignTerm ReadsForeignContext)]
  rowTermFaults rel reads p ExprElement = [(p, ForeignTerm ReadsForeignContext)]
  rowTermFaults rel reads p (ExprElementAttribute _) = [(p, ForeignTerm ReadsForeignContext)]
  rowTermFaults rel reads p (ExprCall f _) = [(p, ForeignTerm (CallsFunction f.text))]
  rowTermFaults rel reads p (ExprSemijoin src _) = [(p, ForeignTerm (ReadsRelation (sourceName rel src)))]
  rowTermFaults rel reads p (ExprAntijoin src _) = [(p, ForeignTerm (ReadsRelation (sourceName rel src)))]
  rowTermFaults rel reads p (ExprConstantAt r _ _) = [(p, ForeignTerm (ReadsRelation r.text))]
  rowTermFaults rel reads p (ExprConstantHas r _) = [(p, ForeignTerm (ReadsRelation r.text))]
  rowTermFaults rel reads p (ExprCompute _ args) = rowTermList rel reads (p ++ [AtKey "args"]) 0 args
  rowTermFaults rel reads p (ExprCompare _ l r) =
    rowTermFaults rel reads (p ++ [AtKey "left"]) l ++ rowTermFaults rel reads (p ++ [AtKey "right"]) r
  rowTermFaults rel reads p (ExprAnd (MkNonEmpty x xs)) =
    rowTermFaults rel reads (p ++ [AtKey "args", AtIndex 0]) x ++ rowTermList rel reads (p ++ [AtKey "args"]) 1 xs
  rowTermFaults rel reads p (ExprOr (MkNonEmpty x xs)) =
    rowTermFaults rel reads (p ++ [AtKey "args", AtIndex 0]) x ++ rowTermList rel reads (p ++ [AtKey "args"]) 1 xs
  rowTermFaults rel reads p (ExprNot x) = rowTermFaults rel reads (p ++ [AtKey "arg"]) x
  rowTermFaults rel reads p (ExprCond x a b) =
    rowTermFaults rel reads (p ++ [AtKey "pred"]) x ++ rowTermFaults rel reads (p ++ [AtKey "whenTrue"]) a
      ++ rowTermFaults rel reads (p ++ [AtKey "whenFalse"]) b
  rowTermFaults rel reads p (ExprBetween x lo hi) =
    rowTermFaults rel reads (p ++ [AtKey "arg"]) x ++ rowTermFaults rel reads (p ++ [AtKey "low"]) lo
      ++ rowTermFaults rel reads (p ++ [AtKey "high"]) hi
  rowTermFaults rel reads p (ExprIn x _) = rowTermFaults rel reads (p ++ [AtKey "arg"]) x
  rowTermFaults rel reads p (ExprCast _ x) = rowTermFaults rel reads (p ++ [AtKey "arg"]) x
  rowTermFaults rel reads p (ExprSumTag x) = rowTermFaults rel reads (p ++ [AtKey "arg"]) x
  rowTermFaults rel reads p (ExprSumAttribute x _ _) = rowTermFaults rel reads (p ++ [AtKey "arg"]) x
  rowTermFaults rel reads p (ExprSumMake _ _ args) = rowTermArgs rel reads (p ++ [AtKey "attributes"]) 0 args
  rowTermFaults rel reads p (ExprCases x (MkNonEmpty a as)) =
    rowTermFaults rel reads (p ++ [AtKey "subject"]) x ++ rowTermArm rel reads (p ++ [AtKey "arms"]) 0 a
      ++ rowTermArms rel reads (p ++ [AtKey "arms"]) 1 as

  rowTermList : QualName -> (String -> AttrRead) -> JsonPath -> Nat -> List ExprDesc -> List (JsonPath, RowFault)
  rowTermList _ _ _ _ [] = []
  rowTermList rel reads p i (x :: xs) = rowTermFaults rel reads (p ++ [AtIndex i]) x ++ rowTermList rel reads p (S i) xs

  rowTermArgs : QualName -> (String -> AttrRead) -> JsonPath -> Nat -> List ArgumentDesc -> List (JsonPath, RowFault)
  rowTermArgs _ _ _ _ [] = []
  rowTermArgs rel reads p i (MkArgument _ v :: xs) =
    rowTermFaults rel reads (p ++ [AtIndex i, AtKey "value"]) v ++ rowTermArgs rel reads p (S i) xs

  rowTermArms : QualName -> (String -> AttrRead) -> JsonPath -> Nat -> List CaseArmDesc -> List (JsonPath, RowFault)
  rowTermArms _ _ _ _ [] = []
  rowTermArms rel reads p i (x :: xs) = rowTermArm rel reads p i x ++ rowTermArms rel reads p (S i) xs

  rowTermArm : QualName -> (String -> AttrRead) -> JsonPath -> Nat -> CaseArmDesc -> List (JsonPath, RowFault)
  rowTermArm rel reads p i (MkCaseArm _ v) = rowTermFaults rel reads (p ++ [AtIndex i, AtKey "value"]) v

------------------------------------------------------------------------------------------------------------------------
-- Digests
------------------------------------------------------------------------------------------------------------------------

||| Whether a computed attribute is SHA-256 over its row's columns, framed injectively, each column's `=` its value's
||| identity: `sha256` of one column (its
||| bytes, or a text's UTF-8 bytes) or `framedSha256` of several, each frame its length then its bytes. A key over such a
||| digest identifies the columns' values, so a read stating their equality may seek by the digest.
public export
data DigestSources : Type where
  Sha256Of : (cols : NonEmpty String) -> DigestSources
  NotDigest : DigestSources

-- The column of a leaf that is one, or Missing.
fieldOf : ExprDesc -> Lookup String
fieldOf (ExprField a) = Found a.text
fieldOf (ExprRow a) = Found a.text
fieldOf _ = Missing

-- Every term a column, or Missing.
fieldsOf : List ExprDesc -> Lookup (List String)
fieldsOf [] = Found []
fieldsOf (x :: xs) = case (fieldOf x, fieldsOf xs) of
  (Found a, Found as) => Found (a :: as)
  _ => Missing

-- Whether `=` on a column's declared type is its value's identity, so equal values have one frame (one canonical
-- text): a text (bytewise under C.UTF-8, NFC), bytes, and the exact scalars. A float's, numeric's, refinement's or
-- other type's `=` may equate values of different text (1.0 = 1.00, -0 = 0), so a digest of it is no identity.
identityEq : TypeDesc -> Bool
identityEq (TypeText _ _) = True
identityEq (TypeBytea _ _) = True
identityEq (TypeScalar ScalarBool) = True
identityEq (TypeScalar ScalarInt2) = True
identityEq (TypeScalar ScalarInt4) = True
identityEq (TypeScalar ScalarInt8) = True
identityEq (TypeScalar ScalarNatural) = True
identityEq (TypeScalar ScalarDate) = True
identityEq (TypeScalar ScalarTimestamp) = True
identityEq (TypeScalar ScalarUuid) = True
identityEq (TypeScalar ScalarSha256) = True
identityEq _ = False

-- Every column a distinct attribute of the row whose `=` is identity.
identityColumns : List BaseAttributeDesc -> List String -> Bool
identityColumns row cols = nub cols == cols && all (\c => case findFirst (\b => b.name.text == c) row of
  Found b => identityEq b.type
  Missing => False) cols

-- A term's digest sources over the row: `sha256` of one column (a text's UTF-8 bytes or bytes), or `framedSha256` of
-- distinct columns whose `=` is identity; NotDigest otherwise.
digestSources : List BaseAttributeDesc -> ExprDesc -> DigestSources
digestSources row (ExprCompute FnSha256 [x]) = case fieldOf x of
  Found a => if identityColumns row [a] then Sha256Of (MkNonEmpty a []) else NotDigest
  Missing => NotDigest
digestSources row (ExprCompute FnFramedSha256 (x :: xs)) = case fieldsOf (x :: xs) of
  Found (a :: as) => if identityColumns row (a :: as) then Sha256Of (MkNonEmpty a as) else NotDigest
  _ => NotDigest
digestSources _ _ = NotDigest

------------------------------------------------------------------------------------------------------------------------
-- The contract with Check.Schema: one computed attribute's verdict
------------------------------------------------------------------------------------------------------------------------

||| An admitted computed attribute: its declared type, its term (over its row's stored attributes alone, every leaf
||| decided here), the attributes the term reads (each once, in reading order: its generated column's inputs, so a
||| write of any of them recomputes it) and its `writing` node. Check.Schema stores it by relation and attribute; Build
||| types the term at the type into a Logical.Computed ComputedColumn.
export
record ComputedAttribute where
  constructor MkComputedAttribute
  type : TypeDesc
  expr : ExprDesc
  inputs : List String
  at : JsonPath
  digest : DigestSources

||| Its declared type.
export
computedType : ComputedAttribute -> TypeDesc
computedType = (.type)

||| Its term.
export
computedExpr : ComputedAttribute -> ExprDesc
computedExpr = (.expr)

||| Its `writing` node.
export
computedAt : ComputedAttribute -> JsonPath
computedAt = (.at)

||| The attributes a computed attribute reads.
export
inputsOf : ComputedAttribute -> List String
inputsOf = (.inputs)

-- How one of the row's attributes stands to a computed term: a stored attribute is readable, a computed one is not
-- (PostgreSQL's generated columns read stored columns only), a name the row lacks is unknown.
computedReads : List BaseAttributeDesc -> String -> AttrRead
computedReads row a = case findFirst (\b => b.name.text == a) row of
  Missing => NotOfRow
  Found b => case b.writing of
    WritingComputed _ => Unreadable (ReadsComputed a)
    _ => Readable

-- The row's attributes a term reads, each once, in reading order.
readsOf : QualName -> ExprDesc -> List String
readsOf rel e = nub (concatMap leaf (rowTermFaults rel (const NotOfRow) [] e))
  where
    leaf : (JsonPath, RowFault) -> List String
    leaf (_, UnknownRowAttribute a) = [a]
    leaf (_, ForeignTerm _) = []

||| The verdict of a base relation's computed attribute: `attributes` every attribute the relation declares, `at` the
||| attribute's `writing` node, the term its computed term.
export
checkComputed : (relation : QualName) -> (attribute : BaseAttributeDesc) -> (attributes : NonEmpty BaseAttributeDesc)
             -> (at : JsonPath) -> ExprDesc -> Verdict ComputedAttribute
checkComputed rel attr attrs at term =
  case map refusal (rowTermFaults rel (computedReads (neToList attrs)) (at ++ [AtKey "expr"]) term) of
    [] => Accepted (MkComputedAttribute attr.type term (readsOf rel term) at (digestSources (neToList attrs) term))
    (r :: rs) => Declined (MkNonEmpty r rs)
  where
    refusal : (JsonPath, RowFault) -> Refusal
    refusal (p, UnknownRowAttribute a) = refuseAt p (UnknownAttribute rel a NoNearest)
    refusal (p, ForeignTerm why) = refuseAt p (ComputedNotRowLocal rel attr.name.text why)


||| Whether the computed attribute is a framed SHA-256 digest of columns.
export
digestOf : ComputedAttribute -> DigestSources
digestOf = (.digest)
