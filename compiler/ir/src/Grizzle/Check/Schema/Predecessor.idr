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

||| A type whose values are naturals: natural itself, or a refinement type whose base is natural (the refinement named
||| by the type is the one the proof holds).
public export
data NaturalType : TypeDesc -> Type where
  IsNatural : NaturalType (TypeScalar ScalarNatural)
  RefinesNatural : (r : RefinementDesc) -> (0 base : r.base = TypeScalar ScalarNatural) -> NaturalType (TypeRefinement r.name)

||| One column of a predecessor side: read as itself, or as its predecessor, which only a natural column can be.
public export
data PredecessorColumn : Type where
  ReadsItself : SideColumn -> PredecessorColumn
  ReadsPredecessor : (attribute : String) -> (position : Bits32) -> (type : TypeDesc) -> (0 natural : NaturalType type)
                  -> PredecessorColumn

||| Whether a column reads its predecessor.
public export
isPredecessor : PredecessorColumn -> Bool
isPredecessor (ReadsPredecessor _ _ _ _) = True
isPredecessor (ReadsItself _) = False

||| A column as the side names it: its attribute, position and type, whichever way it is read.
public export
columnOf : PredecessorColumn -> SideColumn
columnOf (ReadsItself c) = c
columnOf (ReadsPredecessor a i t _) = MkSideColumn a i t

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
positionIn : List (String, TypeDesc) -> String -> Lookup (Bits32, TypeDesc)
positionIn hd a = go 0 hd
  where
    go : Bits32 -> List (String, TypeDesc) -> Lookup (Bits32, TypeDesc)
    go _ [] = Missing
    go i ((n, t) :: rest) = if n == a then Found (i, t) else go (i + 1) rest

headingOf : RelationDesc -> List (String, TypeDesc)
headingOf r = case r.definition of
  DefinitionBase _ _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
  DefinitionDerived _ heading _ => map (\a => (a.name.text, a.type)) (neToList heading)
  DefinitionImported _ _ heading => map (\a => (a.name.text, a.type)) (neToList heading)

||| Whether a type is natural, with its proof: natural itself, or a refinement among `refinements` over natural.
export
naturalOf : (refinements : List RefinementDesc) -> (t : TypeDesc) -> Lookup (t' : TypeDesc ** NaturalType t')
naturalOf _ (TypeScalar ScalarNatural) = Found (_ ** IsNatural)
naturalOf rs (TypeRefinement n) = case findFirst (\r => r.name.text == n.text) rs of
  Found r => refined r
  Missing => Missing
  where
    refined : (r : RefinementDesc) -> Lookup (t' : TypeDesc ** NaturalType t')
    refined r with (r.base) proof base
      _ | TypeScalar ScalarNatural = Found (_ ** RefinesNatural r base)
      _ | _ = Missing
naturalOf _ _ = Missing

-- One term resolved to its column.
termColumn : QualName -> List (String, TypeDesc) -> List RefinementDesc -> JsonPath -> (Nat, TermDesc)
          -> Verdict PredecessorColumn
termColumn rel hd refs p (k, t) =
  let at = p ++ [AtIndex k] in
  case t of
    TermAttribute a => case positionIn hd a.text of
      Found (i, ty) => Accepted (ReadsItself (MkSideColumn a.text i ty))
      Missing => declinedAt at (UnknownAttribute rel a.text NoNearest)
    TermPred a => case positionIn hd a.text of
      Found (i, ty) => case naturalOf refs ty of
        Found (ty' ** natural) => Accepted (ReadsPredecessor a.text i ty' natural)
        Missing => declinedAt at (PredecessorNotNatural rel a.text)
      Missing => declinedAt at (UnknownAttribute rel a.text NoNearest)
    TermOverlap _ => declinedAt at (NotImplemented "an overlap term beside a predecessor term")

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

||| Resolves a side's terms when one reads a predecessor: each attribute known, each predecessor's type natural (a
||| refinement among `refinements` by its base), refused at its term otherwise.
export
checkPredecessorTerms : (relation : QualName) -> RelationDesc -> (refinements : List RefinementDesc) -> (at : JsonPath)
                     -> NonEmpty TermDesc -> Verdict PredecessorSide
checkPredecessorTerms rel r refs at ts =
  case allAccepted (neMap (termColumn rel (headingOf r) refs at) (indexedNe ts)) of
    Declined rs => Declined rs
    Accepted cols => case withPredecessor cols of
      Found side => Accepted side
      Missing => declinedAt at (NotImplemented "a predecessor side reading no predecessor")
