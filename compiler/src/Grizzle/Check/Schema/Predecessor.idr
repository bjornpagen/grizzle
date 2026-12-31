||| A constraint side's predecessor terms. Owner N-TEMPORAL.
|||
||| `pred(a)` reads a natural attribute's value less one, defined only above zero: a tuple whose `a` is 0 is no tuple of
||| the side. Contract with Check.Schema: `checkPredecessorTerms` is called for every side (its selection admitted, or
||| none) whose terms hold a predecessor term and no overlap term, `at` the side's `terms` node; an Accepted
||| PredecessorSide is the side's columns in the side's order, each read as itself or as its predecessor, and the side
||| carries it (Resolved.WithPredecessor) into its constraint. Such a side is never a native FOREIGN KEY's (no stored
||| column holds `a - 1`, and at 0 none could) nor an equality the IND prover reads: Check.Schema routes its inclusion to
||| SetWise, whose probe reads each predecessor column less one.
module Grizzle.Check.Schema.Predecessor

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

||| How a constraint reads one column of its side: as its value, as its predecessor (the value less one, defined only
||| above zero, so a row whose value is 0 is no tuple of the side), or as one field of one arm of a sum-typed column
||| (defined only on rows whose sum column holds that tag).
public export
data SideRead = AsValue | AsPredecessor | AsSumField Name Name

||| One column of a side reading sum-arm fields: either a plain column or one field of one arm of a sum-typed column.
public export
data SumFieldColumn : Type where
  SumPlainCol : SideColumn -> SumFieldColumn
  SumArmCol : (attribute : Name) -> (position : Bits32) -> (tagEnum : Name) -> (tag : Name) -> (field : Name) -> (fieldType : TypeDesc) -> SumFieldColumn

||| Whether a column reads a sum-arm field.
public export
isSumFieldCol : SumFieldColumn -> Bool
isSumFieldCol (SumArmCol _ _ _ _ _ _) = True
isSumFieldCol (SumPlainCol _) = False

||| A sum-field column as the side names it: its underlying column's name and position, and the arm field's type.
public export
sumFieldColumnOf : SumFieldColumn -> SideColumn
sumFieldColumnOf (SumPlainCol c) = c
sumFieldColumnOf (SumArmCol a pos _ _ _ ft) = MkSideColumn a.text pos ft

||| How a column of a sum-field side is read.
export
sumFieldRead : SumFieldColumn -> SideRead
sumFieldRead (SumPlainCol _) = AsValue
sumFieldRead (SumArmCol _ _ _ tag fld _) = AsSumField tag fld

||| An admitted side with sum-arm field terms: its columns in the side's order, at least one reading a sum-arm field.
public export
record SumFieldSide where
  constructor MkSumFieldSide
  columns : NonEmpty SumFieldColumn
  0 reads : any Predecessor.isSumFieldCol (neToList columns) = True

||| Whether a side's terms hold a sum-arm field term.
export
readsSumField : NonEmpty TermDesc -> Bool
readsSumField ts = any isSF (neToList ts)
  where
    isSF : TermDesc -> Bool
    isSF (TermSumField _ _ _) = True
    isSF _ = False

||| One column of a predecessor side: read as itself, or as its predecessor, admitted for `natural` and checked
||| non-negative integer refinements (preserving the column's declared type so inclusion sides align).
public export
data PredecessorColumn : Type where
  ReadsItself : SideColumn -> PredecessorColumn
  ReadsPredecessor : (attribute : String) -> (position : Bits32) -> (type : TypeDesc) -> PredecessorColumn

||| Whether a column reads its predecessor.
public export
isPredecessor : PredecessorColumn -> Bool
isPredecessor (ReadsPredecessor _ _ _) = True
isPredecessor (ReadsItself _) = False

||| A column as the side names it: its attribute, position and type, whichever way it is read.
public export
columnOf : PredecessorColumn -> SideColumn
columnOf (ReadsItself c) = c
columnOf (ReadsPredecessor a i ty) = MkSideColumn a i ty

||| How a column of a predecessor side is read.
export
columnRead : PredecessorColumn -> SideRead
columnRead (ReadsItself _) = AsValue
columnRead (ReadsPredecessor _ _ _) = AsPredecessor

||| An admitted side with predecessor terms: its columns in the side's order, some reading their predecessor.
public export
record PredecessorSide where
  constructor MkPredecessorSide
  columns : NonEmpty PredecessorColumn
  0 reads : any Predecessor.isPredecessor (neToList columns) = True

||| Whether a side's terms hold a predecessor term.
export
readsPredecessor : NonEmpty TermDesc -> Bool
readsPredecessor ts = any isPred (neToList ts)
  where
    isPred : TermDesc -> Bool
    isPred (TermPred _) = True
    isPred _ = False

-- An attribute's heading position and type.
positionIn : List (Name, TypeDesc) -> Name -> Lookup (Bits32, TypeDesc)
positionIn hd a = go 0 hd
  where
    go : Bits32 -> List (Name, TypeDesc) -> Lookup (Bits32, TypeDesc)
    go _ [] = Missing
    go i ((n, t) :: rest) = if n == a then Found (i, t) else go (i + 1) rest

headingOf : RelationDesc -> List (Name, TypeDesc)
headingOf r = case r.definition of
  DefinitionBase _ _ attrs => map (\a => (a.name, a.type)) (neToList attrs)
  DefinitionDerived _ heading _ _ => map (\a => (a.name, a.type)) (neToList heading)
  DefinitionImported _ _ heading => map (\a => (a.name, a.type)) (neToList heading)

-- One term resolved to its column.
termColumn : (TypeDesc -> Bool) -> QualName -> List (Name, TypeDesc) -> JsonPath -> (Nat, TermDesc)
          -> Verdict PredecessorColumn
termColumn admitsPred rel hd p (k, t) =
  let at = p ++ [AtIndex k] in
  case t of
    TermAttribute a => case positionIn hd a of
      Found (i, ty) => Accepted (ReadsItself (MkSideColumn a.text i ty))
      Missing => declinedAt at (UnknownAttribute (OfDecl rel) a.text NoNearest)
    TermPred a => case positionIn hd a of
      Found (i, ty) =>
        if admitsPred ty then Accepted (ReadsPredecessor a.text i ty)
        else declinedAt at (PredecessorNotNatural rel a.text)
      Missing => declinedAt at (UnknownAttribute (OfDecl rel) a.text NoNearest)
    TermOverlap _ => declinedAt at (NotImplemented OverlapBesidePredecessor)
    TermSumField _ _ _ => declinedAt at (NotImplemented OverlapBesidePredecessor)

indexedNe : NonEmpty a -> NonEmpty (Nat, a)
indexedNe (MkNonEmpty x xs) = MkNonEmpty (0, x) (go 1 xs)
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (y :: ys) = (n, y) :: go (S n) ys

-- The side, with the proof one of its columns reads a predecessor.
withPredecessor : (cols : NonEmpty PredecessorColumn) -> Lookup PredecessorSide
withPredecessor cols with (any Predecessor.isPredecessor (neToList cols)) proof reads
  _ | True = Found (MkPredecessorSide cols reads)
  _ | False = Missing

||| Resolves a side's terms when one reads a predecessor: each attribute known, each predecessor's type admitted by
||| `admitsPred` (natural or a checked non-negative integer refinement), refused at its term otherwise.
export
checkPredecessorTerms : (admitsPred : TypeDesc -> Bool) -> (relation : QualName) -> RelationDesc -> (at : JsonPath)
                     -> NonEmpty TermDesc -> Verdict PredecessorSide
checkPredecessorTerms admitsPred rel r at ts =
  case allAccepted (neMap (termColumn admitsPred rel (headingOf r) at) (indexedNe ts)) of
    Declined rs => Declined rs
    Accepted cols => case withPredecessor cols of
      Found side => Accepted side
      Missing => declinedAt at (NotImplemented PredecessorSideWithoutPredecessor)

-- Look up a sum type declaration across schema layers.
sumTypeIn : List (Nat, SchemaDesc) -> Name -> Lookup SumTypeDesc
sumTypeIn layers n =
  firstFound (\(_, sc) => findFirst (\st => st.name == n) sc.sums) layers

-- One term of a sum-field side resolved against the relation's heading and the schema's declared sums.
sumTermColumn : List (Nat, SchemaDesc) -> QualName -> List (Name, TypeDesc) -> JsonPath -> (Nat, TermDesc)
             -> Verdict SumFieldColumn
sumTermColumn layers rel hd p (k, t) =
  let at = p ++ [AtIndex k] in
  case t of
    TermAttribute a => case positionIn hd a of
      Found (i, ty) => Accepted (SumPlainCol (MkSideColumn a.text i ty))
      Missing => declinedAt at (UnknownAttribute (OfDecl rel) a.text NoNearest)
    TermSumField a tag fld => case positionIn hd a of
      Missing => declinedAt at (UnknownAttribute (OfDecl rel) a.text NoNearest)
      Found (i, TypeSum sn) => case sumTypeIn layers sn of
        Missing => declinedAt at (UnknownDeclaration DeclSum sn.text NoNearest)
        Found st => case findFirst (\arm => arm.tag.text == tag.text) (neToList st.arms) of
          Missing => declinedAt at (UnknownAttribute (OfDecl rel) tag.text NoNearest)
          Found arm => case findFirst (\attr => attr.name.text == fld.text) arm.attributes of
            Missing => declinedAt at (UnknownAttribute (OfDecl rel) fld.text NoNearest)
            Found attr => Accepted (SumArmCol a i st.tags tag fld attr.type)
      Found _ => declinedAt at (NotImplemented OverlapBesidePredecessor)
    TermPred _ => declinedAt at (NotImplemented OverlapBesidePredecessor)
    TermOverlap _ => declinedAt at (NotImplemented OverlapBesidePredecessor)

-- Verify that no single sum column names two distinct arm tags in the same side.
sameArmTags : JsonPath -> List (Nat, SumFieldColumn) -> List Refusal
sameArmTags p cols = go [] cols
  where
    go : List (String, String) -> List (Nat, SumFieldColumn) -> List Refusal
    go _ [] = []
    go seen ((_, SumPlainCol _) :: rest) = go seen rest
    go seen ((k, SumArmCol a _ _ tg _ _) :: rest) = case lookupAssoc a.text seen of
      Found prev => if prev == tg.text then go seen rest
                    else refuseAt (p ++ [AtIndex k]) (NotImplemented OverlapBesidePredecessor) :: go seen rest
      Missing => go ((a.text, tg.text) :: seen) rest

withSumField : (cols : NonEmpty SumFieldColumn) -> Lookup SumFieldSide
withSumField cols with (any Predecessor.isSumFieldCol (neToList cols)) proof reads
  _ | True = Found (MkSumFieldSide cols reads)
  _ | False = Missing

||| Resolves a side's terms when one reads a sum-arm field: each attribute and arm field known, no conflicting tags on
||| the same sum column, refused at its term otherwise.
export
checkSumFieldTerms : List (Nat, SchemaDesc) -> (relation : QualName) -> RelationDesc -> (at : JsonPath)
                  -> NonEmpty TermDesc -> Verdict SumFieldSide
checkSumFieldTerms layers rel r at ts =
  case allAccepted (neMap (sumTermColumn layers rel (headingOf r) at) (indexedNe ts)) of
    Declined rs => Declined rs
    Accepted cols => case sameArmTags at (neToList (indexedNe cols)) of
      (r0 :: more) => Declined (MkNonEmpty r0 more)
      [] => case withSumField cols of
        Found side => Accepted side
        Missing => declinedAt at (NotImplemented PredecessorSideWithoutPredecessor)
