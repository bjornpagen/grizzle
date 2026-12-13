||| The optimizer's match-region rules: fusing a let-bound region into the region that reads it, collapsing two atoms
||| that are one row, and reading an aggregation keyed by its input's key as a region (architecture v6 section 2.1
||| "Optimizer"; main's fusion R01, R03.keyJoin and the keyed-aggregation rule, lower/optimize at 79640e5b).
|||
||| Each rule rebuilds a region's atoms and reads its selection and head through an `Expr` substitution
||| (`Logical.Expr.Subst`) from the old row context to the new one, so no term is re-typed by hand: a kept row is
||| `SubstKeep`, a removed row is `SubstRow` of the expressions that compute it in the new context.
|||
||| Measure (pass `Simplify`, `Opt.Passes`): fusion removes a let and an atom; a collapse removes an atom; a keyed
||| aggregation removes an aggregation node.
module Grizzle.Opt.Rules.Region

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
-- The row context of a region

||| The thinning of a region's correlation context into its row context: every atom row dropped.
export
atomsThin : Atoms renv cenv out -> Thin cenv out
atomsThin AtomsNil           = ThinId
atomsThin (AtomsSnoc rest _) = Drop (atomsThin rest)

||| A term over a region's output row, read over the region's row context: the output row replaced by the head.
export
throughHead : Atoms renv cenv out -> Proj out (attributes l) -> Subst (l :: cenv) out
throughHead atoms p = SubstRow p (SubstThin (atomsThin atoms))

--------------------------------------------------------------------------------------------------------------------
-- RegionFusion

||| `bound`'s atoms set on top of `rest`'s: the new row context, its atoms, and where each part's rows land.
record Graft (renv : List Heading) (cenv : List Heading) (bout : List Heading) (mid : List Heading) where
  constructor MkGraft
  0 newOut    : List Heading
  atoms     : Atoms renv cenv newOut
  fromBound : Thin bout newOut
  fromRest  : Thin mid newOut

graft : Atoms renv cenv bout -> Atoms renv cenv mid -> Graft renv cenv bout mid
graft AtomsNil rest = MkGraft _ rest (atomsThin rest) ThinId
graft (AtomsSnoc bs b) rest = case graft bs rest of
  MkGraft o atoms tb tm => MkGraft _ (AtomsSnoc atoms b) (Keep tb) (Drop tm)

||| The reader's atoms with its read of the let replaced by the bound region's atoms where it stood: the new row context,
||| its atoms, the substitution from the old row context (kept rows kept, the let's row read through the bound
||| region's head), and where the bound region's rows land. Missing when the reader does not read the let, or reads it
||| twice.
record Fused (renv : List Heading) (cenv : List Heading) (out : List Heading) (bout : List Heading) where
  constructor MkFused
  0 newOut    : List Heading
  atoms     : Atoms renv cenv newOut
  subst     : Subst out newOut
  fromBound : Thin bout newOut

fuseAtoms : Atoms renv cenv bout -> Proj bout (attributes l) -> Atoms (l :: renv) cenv out
         -> Lookup (Fused renv cenv out bout)
fuseAtoms _ _ AtomsNil = Missing
fuseAtoms batoms bhead (AtomsSnoc rest (AtomLet l (MkLetIx Z Refl))) =
  case unletsAtoms (Drop ThinId) rest of
    Missing    => Missing
    Found rest' => case graft batoms rest' of
      MkGraft o atoms tb tm => Found (MkFused o atoms (SubstRow (thinProj tb bhead) (SubstThin tm)) tb)
fuseAtoms batoms bhead (AtomsSnoc rest a) =
  case (unletsAtom (Drop ThinId) a, fuseAtoms batoms bhead rest) of
    (Found a', Found (MkFused o atoms s tb)) => Found (MkFused _ (AtomsSnoc atoms a') (SubstKeep s) (Drop tb))
    _ => Missing

||| How a fusion keeps multiplicities, from the reader's head and the bound region's.
keepsOf : (reader : SetOrBag) -> (bound : SetOrBag) -> Lookup FusionKeeps
keepsOf SetHead _       = Found ReaderIsSet
keepsOf BagHead BagHead = Found BoundIsBag
keepsOf BagHead SetHead = Missing

||| RegionFusion: `let x = σ_b π_bh (B) in σ_r π_rh (R, x)`, x read once, by an atom of the reading region, is one region
||| over R's other atoms and B's atoms, under both selections, the reader's terms reading x's columns through B's head.
||| A region's rows are the head of its bindings, so substituting the head for the atom's columns is exact, provided
||| multiplicities agree: the reader's head is a set (duplicates in x vanish either way), or B's head is a bag (x holds
||| one row per binding of B, as the fused atoms do). A set-headed B read by a bag-headed reader stays a let. Measure:
||| the let, the bound region's node and one atom go.
export
regionFusion : (q : Rel renv cenv h) -> Attempt RegionFusion q
regionFusion (Let (Join l batoms bsel bhead bsb _) (Join hd ratoms rsel rhead rsb rm) _) =
  case letUses (Join hd ratoms rsel rhead rsb rm) of
    Once => case keepsOf rsb bsb of
      Missing    => NotApplicable
      Found keeps => case fuseAtoms batoms bhead ratoms of
        Missing => Inconsistent "a let read once whose read is not one atom of the reading region"
        Found (MkFused _ atoms s tb) =>
          Proposes (MkProposal (mkJoin hd atoms (substList s rsel ++ thinList tb bsel) (substProj s rhead) rsb)
                               (Fusion keeps))
    _ => NotApplicable
regionFusion _ = NotApplicable

--------------------------------------------------------------------------------------------------------------------
-- SelfJoinCollapse

||| The identity projection of atom `a`'s row (rule order) within a row context, at heading `hx`: Missing when atom `a`'s
||| heading is not `hx`.
rowOfAtom : Atoms renv cenv mid -> (a : Nat) -> (hx : Heading) -> Lookup (Proj mid (attributes hx))
rowOfAtom AtomsNil _ _ = Missing
rowOfAtom (AtomsSnoc {mid} rest y) a hx =
  if atomsCount rest == a
    then case atomHeadingOf y of
      MkHeadingOf hy => case sameHeading hy hx of
        HeadingsEqual same =>
          Found (replace {p = \z => Proj (hy :: mid) (attributes z)} same (identityProj {ctx = mid} hy))
        HeadingsDiffer => Missing
    else mapLookup (thinProj (Drop ThinId)) (rowOfAtom rest a hx)

||| The atoms without atom `b` (rule order), its row read as atom `a`'s row: the new row context, its atoms, and the
||| substitution from the old one.
record Merged (renv : List Heading) (cenv : List Heading) (out : List Heading) where
  constructor MkMerged
  0 newOut : List Heading
  atoms  : Atoms renv cenv newOut
  subst  : Subst out newOut

mergeAtoms : Atoms renv cenv out -> (a, b : Nat) -> Lookup (Merged renv cenv out)
mergeAtoms AtomsNil _ _ = Missing
mergeAtoms (AtomsSnoc rest x) a b =
  let ix = atomsCount rest in
  if ix == b
    then case atomHeadingOf x of
      MkHeadingOf hx => case rowOfAtom rest a hx of
        Found pa => Found (MkMerged _ rest (SubstRow pa (SubstThin ThinId)))
        Missing  => Missing
    else if ix > b
      then case mergeAtoms rest a b of
        Found (MkMerged o atoms s) => Found (MkMerged _ (AtomsSnoc atoms x) (SubstKeep s))
        Missing => Missing
      else Missing

||| The first pair of atoms (a < b, rule order) the closure proves one row, with the proofs.
data SameRowPair : RegionFacts -> Type where
  Pair    : (a, b : Bits32) -> (0 ordered : (a < b) = True) -> (0 same : SameRow f a b) -> SameRowPair f
  NoPair  : SameRowPair f

firstSameRow : (f : RegionFacts) -> (n : Nat) -> SameRowPair f
firstSameRow f n = outer 1 n
  where
    inner : (a : Nat) -> (b : Nat) -> (fuel : Nat) -> SameRowPair f
    inner _ _ Z = NoPair
    inner a b (S k) =
      if a >= b then NoPair
      else case (checkBool (the Bits32 (cast a) < cast b), sameRowOf f (cast a) (cast b)) of
        (IsTrue ordered, Found same) => Pair (cast a) (cast b) ordered same
        _                            => inner (S a) b k

    outer : (b : Nat) -> (fuel : Nat) -> SameRowPair f
    outer _ Z = NoPair
    outer b (S k) =
      if b >= n then NoPair
      else case inner 0 b b of
        NoPair => outer (S b) k
        found  => found

||| SelfJoinCollapse: two atoms of one region that the closure proves one row (one relation of distinct rows, every
||| column of one key in one class, so the key's functional dependency makes every column equal:
||| `Analysis.Closure.sameRowOf`; two reads of a bag, a let-bound bag or a rows parameter, are never one row there, since a
||| row repeated m times is m^2 bindings) are one atom.
||| Every binding of the region has the two atoms at one row, so the bindings without the second atom are the bindings
||| with it, one for one: bags are kept. The second atom's columns are read as the first's. PostgreSQL's own self-join
||| elimination then has nothing left to remove, so no advised alias vanishes. Measure: one atom fewer.
export
selfJoinCollapse : (q : Rel renv cenv h) -> Attempt SelfJoinCollapse q
selfJoinCollapse (Join hd atoms sel p sb _) =
  case closeView (regionView atoms sel p) of
    Consistent f => case firstSameRow f (atomsCount atoms) of
      NoPair => NotApplicable
      Pair a b ordered same => case mergeAtoms atoms (cast a) (cast b) of
        Found (MkMerged _ atoms' s) =>
          Proposes (MkProposal (mkJoin hd atoms' (substList s sel) (substProj s p) sb) (SameRowAtoms f a b ordered same))
        Missing => Inconsistent "two atoms the closure proves one row with no common heading"
    _ => NotApplicable
selfJoinCollapse _ = NotApplicable

--------------------------------------------------------------------------------------------------------------------
-- KeyedAggregation

||| The grouping terms of an aggregation, read over its input region's row context of `n` atoms, as the closure reads
||| them.
groupingViews : (n : Nat) -> Subst (l :: cenv) out -> Grouping (l :: cenv) fs -> List ViewTerm
groupingViews _ _ GroupNil            = []
groupingViews n s (GroupKey e rest)   = viewTerm n (substExpr s e) :: groupingViews n s rest
groupingViews n s (GroupAgg _ _ rest) = groupingViews n s rest

||| An argument read at its aggregate's attribute type, where the two agree.
sameTyped : (tp : ScalarTy) -> AnyExpr out -> Lookup (Expr out tp)
sameTyped tp arg = case asTyped tp arg of
  IsTyped e  => Found e
  NotTyped _ => Missing

||| An aggregate's value over a group of exactly one row, at its attribute's type: count is 1 (an int8), and min, max
||| and sum are their argument where its type is the attribute's (sum of int4 is int8 and of int8 numeric, so those,
||| needing a cast, are not read this way). Mean is never read this way: PG19's numeric avg sets its result's scale
||| (select_div_scale), so the argument's text differs from the mean's.
oneRowValue : (tp : ScalarTy) -> AggFn -> AnyExpr out -> Lookup (Expr out tp)
oneRowValue tp AggCount _ = case sameScalarTy TyInt8 tp of
  ScalarTysEqual same => Found (replace {p = Expr out} same (ELit TyInt8 (LitInteger 1)))
  ScalarTysDiffer     => Missing
oneRowValue _ AggMean _ = Missing
oneRowValue tp AggSum arg = sameTyped tp arg
oneRowValue tp AggMin arg = sameTyped tp arg
oneRowValue tp AggMax arg = sameTyped tp arg

||| The head of the region an aggregation of one row per group becomes: each grouping term, and each aggregate at its
||| one row, read over the input region's row context.
groupHead : (fs : List Attribute) -> Subst (l :: cenv) out -> Grouping (l :: cenv) fs -> Lookup (Proj out fs)
groupHead [] _ GroupNil = Found ProjNil
groupHead (_ :: fs) s (GroupKey e rest) = mapLookup (ProjCons (substExpr s e)) (groupHead fs s rest)
groupHead (f :: fs) s (GroupAgg fn (MkAnyExpr t e) rest) =
  case (oneRowValue (attributeTy f) fn (MkAnyExpr t (substExpr s e)), groupHead fs s rest) of
    (Found v, Found vs) => Found (ProjCons v vs)
    _                   => Missing

||| KeyedAggregation: an aggregation with a grouping term (without one it is one row even over no input, count 0, which
||| no region of its input's atoms can be), over a match region whose grouping terms, read through the region's head, determine
||| every atom of the region (`Analysis.Closure.uniqueOutput`: their classes, by the closure's keys, determine a key of
||| each atom) has exactly one binding per group, so one input row per group: it is the region itself with the head
||| that reads each grouping term and each aggregate at its one row. Distinct groups are distinct grouping values,
||| which the set head keeps distinct. Measure: the aggregation node goes.
export
keyedAggregation : (q : Rel renv cenv h) -> Attempt KeyedAggregation q
keyedAggregation (GroupBy hd (Join l atoms sel p sb _) g _) =
  let s = throughHead atoms p
      n = atomsCount atoms
      terms = map termOfView (groupingViews n s g)
  in case checkBool (length terms > 0) of
    IsFalse _   => NotApplicable
    IsTrue some => case closeView (regionView atoms sel p) of
      Consistent f => case uniqueOutput f terms of
        Found key => case groupHead (attributes hd) s g of
          Found head => Proposes (MkProposal (mkJoin hd atoms sel head SetHead) (GroupsByKey f terms some key))
          Missing    => NotApplicable
        Missing => NotApplicable
      _ => NotApplicable
keyedAggregation _ = NotApplicable
