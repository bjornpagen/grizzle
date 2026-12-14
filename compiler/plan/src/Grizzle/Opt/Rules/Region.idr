||| The optimizer's region rules: fusing a let-bound region into the region that reads it, collapsing two atoms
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

import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Simplify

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

||| The reader's atoms with its one read of the let replaced by the bound region's atoms where it stood: the new row
||| context, its atoms, the substitution from the old row context (kept rows kept, the let's row read through the bound
||| region's head), and where the bound region's rows land.
record Fused (renv : List Heading) (cenv : List Heading) (out : List Heading) (bout : List Heading) where
  constructor MkFused
  0 newOut    : List Heading
  atoms     : Atoms renv cenv newOut
  subst     : Subst out newOut
  fromBound : Thin bout newOut

||| A fusion's answer: the reader reads the let at exactly one atom, fused there; or it reads it at none or at more than
||| one (a let read twice is not fused).
data FuseResult : (renv : List Heading) -> (cenv : List Heading) -> (out : List Heading) -> (bout : List Heading)
               -> Type where
  FusedOnce    : Fused renv cenv out bout -> FuseResult renv cenv out bout
  NotSingleUse : FuseResult renv cenv out bout

fuseAtoms : Atoms renv cenv bout -> Proj bout (attributes l) -> Atoms (l :: renv) cenv out
         -> FuseResult renv cenv out bout
fuseAtoms _ _ AtomsNil = NotSingleUse
fuseAtoms batoms bhead (AtomsSnoc rest (AtomLet l (MkLetIx Z Refl))) =
  case unletsAtoms (Drop ThinId) rest of
    Missing    => NotSingleUse
    Found rest' => case graft batoms rest' of
      MkGraft o atoms tb tm => FusedOnce (MkFused o atoms (SubstRow (thinProj tb bhead) (SubstThin tm)) tb)
fuseAtoms batoms bhead (AtomsSnoc rest a) =
  case (unletsAtom (Drop ThinId) a, fuseAtoms batoms bhead rest) of
    (Found a', FusedOnce (MkFused o atoms s tb)) => FusedOnce (MkFused _ (AtomsSnoc atoms a') (SubstKeep s) (Drop tb))
    _ => NotSingleUse

||| How a fusion keeps multiplicities, from the reader's head and the bound region's, or that it cannot: a set-headed
||| bound region read by a bag-headed reader (the fused atoms would hold a row once per binding, where the set held
||| it once).
data Keeps : Type where
  ||| The reader's head is a set: duplicates of the bound region vanish either way.
  ReaderIsSet : Keeps
  ||| The bound region's head is a bag: it holds one row per binding, as the fused atoms do.
  BoundIsBag  : Keeps
  WouldRepeat : Keeps

keepsOf : (reader : SetOrBag) -> (bound : SetOrBag) -> Keeps
keepsOf SetHead _       = ReaderIsSet
keepsOf BagHead BagHead = BoundIsBag
keepsOf BagHead SetHead = WouldRepeat

||| RegionFusion: `let x = σ_b π_bh (B) in σ_r π_rh (R, x)`, x read once, by an atom of the reading region, is one region
||| over R's other atoms and B's atoms, under both selections (B's first: the inner selection's conjuncts stay ahead of
||| the reader's, as a guard stays ahead of what it guards), the reader's terms reading x's columns through B's head.
||| A region's rows are the head of its bindings, so substituting the head for the atom's columns is exact, provided
||| multiplicities agree: the reader's head is a set (duplicates in x vanish either way), or B's head is a bag (x holds
||| one row per binding of B, as the fused atoms do). A set-headed B read by a bag-headed reader stays a let. Whether
||| the reader reads x once is the fusion's own answer (`fuseAtoms`). Measure: the let, the bound region's node and
||| one atom go.
export
regionFusion : (q : Rel renv cenv h) -> Contract renv cenv h
regionFusion (Let (Join l batoms bsel bhead bsb _) (Join hd ratoms rsel rhead rsb rm) _) =
  if projMayCall bhead then NoRedex else
  case keepsOf rsb bsb of
    WouldRepeat => NoRedex
    _           => case fuseAtoms batoms bhead ratoms of
      NotSingleUse => NoRedex
      FusedOnce (MkFused _ atoms s tb) =>
        Contractum (mkJoin hd atoms (thinList tb bsel ++ substList s rsel) (substProj s rhead) rsb)
regionFusion _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- SelfJoinCollapse

||| The identity projection of an atom's row within its region's row context, at the atom's heading.
rowOfAtom : (atoms : Atoms renv cenv mid) -> AtomIx atoms h -> Proj mid (attributes h)
rowOfAtom (AtomsSnoc {mid = m} _ y) AtomHere = case atomHeadingOf y of
  MkHeadingOf hy => identityProj {ctx = m} hy
rowOfAtom (AtomsSnoc rest _) (AtomThere ix) = thinProj (Drop ThinId) (rowOfAtom rest ix)

||| A pair of atoms of a region, the later one (rule order) read as the earlier one of its heading: the later is the
||| snoc where `MergeHere` stands, the earlier an atom below it.
data AtomPair : Atoms renv cenv out -> Type where
  MergeHere  : {0 rest : Atoms renv cenv mid} -> {0 x : Atom renv cenv h} -> AtomIx rest h -> AtomPair (AtomsSnoc rest x)
  MergeThere : {0 rest : Atoms renv cenv mid} -> {0 x : Atom renv cenv h} -> AtomPair rest -> AtomPair (AtomsSnoc rest x)

||| The atoms without the later atom of a pair, its row read as the earlier one's: the new row context, its atoms, and
||| the substitution from the old one.
record Merged (renv : List Heading) (cenv : List Heading) (out : List Heading) where
  constructor MkMerged
  0 newOut : List Heading
  atoms  : Atoms renv cenv newOut
  subst  : Subst out newOut

mergeAtoms : (atoms : Atoms renv cenv out) -> AtomPair atoms -> Merged renv cenv out
mergeAtoms (AtomsSnoc rest _) (MergeHere ia) = MkMerged _ rest (SubstRow (rowOfAtom rest ia) (SubstThin ThinId))
mergeAtoms (AtomsSnoc rest x) (MergeThere p) = case mergeAtoms rest p of
  MkMerged o atoms s => MkMerged _ (AtomsSnoc atoms x) (SubstKeep s)

||| An atom below a candidate, its heading carried at run time.
data Earlier : Atoms renv cenv out -> Type where
  MkEarlier : (h : Heading) -> AtomIx atoms h -> Earlier atoms

there : Earlier rest -> Earlier (AtomsSnoc {h = h'} rest a)
there (MkEarlier h ix) = MkEarlier h (AtomThere ix)

||| Every atom of a region with its heading, in rule order.
earliers : (atoms : Atoms renv cenv out) -> List (Earlier atoms)
earliers AtomsNil = []
earliers (AtomsSnoc rest a) = case atomHeadingOf a of
  MkHeadingOf h => map there (earliers rest) ++ [MkEarlier h AtomHere]

||| Whether a heading is an atom's (its `HeadingOf`).
decHeading : HeadingOf h -> (ha : Heading) -> Dec (ha = h)
decHeading (MkHeadingOf h) ha = decEq ha h

||| The first pair (the later atom ascending in rule order, then the earlier ascending) the closure proves one row: two
||| atoms that are one row read one source, so the closure is asked only of atoms of the later one's source, and only
||| a pair of one heading is a merge (two sources of one name are one heading; a pair of two headings is none). Each
||| later atom scans the atoms below it, O(n^2) source comparisons for n atoms, every index typed.
data PairFound : Atoms renv cenv out -> Type where
  Paired : AtomPair atoms -> PairFound atoms
  NoPair : PairFound atoms

firstSameRow : Facts q at -> (atoms : Atoms renv cenv out) -> AtomsAt q at atoms -> PairFound atoms
firstSameRow _ AtomsNil NoAtomsAt = NoPair
firstSameRow f (AtomsSnoc {h = hb} rest x) (AtomsAtSnoc t bx) = case firstSameRow f rest t of
    Paired p => Paired (MergeThere p)
    NoPair   => probe (atomHeadingOf x) (earliers rest)
  where
    probe : HeadingOf hb -> List (Earlier rest) -> PairFound (AtomsSnoc rest x)
    probe _ [] = NoPair
    probe hof (MkEarlier ha ia :: es) =
      let ax = atomAtOf t ia in
      if (atomOf ax).atomSource /= (atomOf bx).atomSource then probe hof es
      else case sameRowOf f ax bx of
        IsSameRow _ => case decHeading hof ha of
          Yes Refl => Paired (MergeHere ia)
          No _     => probe hof es
        _ => probe hof es

||| SelfJoinCollapse: two atoms of one region that the closure proves one row (one relation of distinct rows, every
||| column of one key in one class, so the key's functional dependency makes every column equal:
||| `Analysis.Closure.sameRowOf`; two reads of a bag, a let-bound bag or a rows parameter, are never one row there, since a
||| row repeated m times is m^2 bindings) are one atom.
||| Every binding of the region has the two atoms at one row, so the bindings without the second atom are the bindings
||| with it, one for one: bags are kept. The second atom's columns are read as the first's. PostgreSQL's own self-join
||| elimination then has nothing left to remove, so no advised alias vanishes. Measure: one atom fewer.
export
selfJoinCollapse : (q : Rel renv cenv h) -> Contract renv cenv h
selfJoinCollapse (Join hd atoms sel p sb m) =
  case closureAt hd atoms sel p sb m AtRoot of
    Done (Consistent f) => case firstSameRow f atoms (atomsAt atoms) of
      NoPair   => NoRedex
      Paired pr => case mergeAtoms atoms pr of
        MkMerged _ atoms' s => Contractum (mkJoin hd atoms' (substList s sel) (substProj s p) sb)
    Done (EmptyRegion _) => NoRedex
    Refused _ => Inconsistent (MkIce InOptRegion (Rejected RegionRefused WholeInstallation))
    Internal i => Inconsistent i
selfJoinCollapse _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- KeyedAggregation

-- A count is an int8; a min or a max is one of its inputs, so its result type is its argument's (by their typings).
0 countIsInt8 : AggTyping AggCount a r -> r = TyInt8
countIsInt8 CountRows = Refl

0 minKeeps : AggTyping AggMin a r -> a = r
minKeeps (MinOf _) = Refl
minKeeps (RefinedMin _) = Refl

0 maxKeeps : AggTyping AggMax a r -> a = r
maxKeeps (MaxOf _) = Refl
maxKeeps (RefinedMax _) = Refl

||| An aggregate over a group of exactly one row: the expression of its value there, or an aggregate the one row does
||| not read as an expression of its argument (a mean, a sum needing a cast, a count whose dropped argument may call).
data OneRowAgg : List Heading -> ScalarTy -> Type where
  SingleRowExpr  : Expr out tp -> OneRowAgg out tp
  StaysAggregate : OneRowAgg out tp

||| An aggregate's value over a group of exactly one row, at its attribute's type: count is 1 (an int8), min and max
||| their argument (their typing keeps its type), and sum its argument where its type is the attribute's (sum of int4
||| is int8 and of int8 numeric, so those, needing a cast, are not read this way). Mean is never read this way: PG19's
||| numeric avg sets its result's scale (select_div_scale), so the argument's text differs from the mean's. Count's
||| argument is dropped, so a count of an argument that may call is not read this way (dropping it would drop the
||| call's error).
oneRowValue : (tp : ScalarTy) -> (fn : AggFn) -> {a : ScalarTy} -> Expr out a -> (0 typing : AggTyping fn a tp)
           -> OneRowAgg out tp
oneRowValue _ AggCount arg typing =
  if exprMayCall arg then StaysAggregate
  else SingleRowExpr (replace {p = Expr out} (sym (countIsInt8 typing)) (ELit TyInt8 (LitInteger 1)))
oneRowValue _ AggMean _ _ = StaysAggregate
oneRowValue _ AggMin arg typing = SingleRowExpr (replace {p = Expr out} (minKeeps typing) arg)
oneRowValue _ AggMax arg typing = SingleRowExpr (replace {p = Expr out} (maxKeeps typing) arg)
oneRowValue tp AggSum {a} arg _ = case asTyped tp (MkAnyExpr a arg) of
  IsTyped e  => SingleRowExpr e
  NotTyped _ => StaysAggregate

||| The head of the region an aggregation of one row per group becomes, or that some aggregate stays one.
data GroupHead : List Heading -> List Attribute -> Type where
  GroupAsProj      : Proj out fs -> GroupHead out fs
  KeepsAggregation : GroupHead out fs

||| The head of the region an aggregation of one row per group becomes: each grouping term, and each aggregate at its
||| one row, read over the input region's row context.
groupHead : (fs : List Attribute) -> Subst (l :: cenv) out -> Grouping (l :: cenv) fs -> GroupHead out fs
groupHead [] _ GroupNil = GroupAsProj ProjNil
groupHead (_ :: fs) s (GroupKey e rest) = case groupHead fs s rest of
  GroupAsProj vs   => GroupAsProj (ProjCons (substExpr s e) vs)
  KeepsAggregation => KeepsAggregation
groupHead (f :: fs) s (GroupAgg fn e typing rest) =
  case (oneRowValue (attributeTy f) fn (substExpr s e) typing, groupHead fs s rest) of
    (SingleRowExpr v, GroupAsProj vs) => GroupAsProj (ProjCons v vs)
    _                                 => KeepsAggregation

||| The grouping terms of an aggregation, as the region over its input holds them: every one (in order), or one the
||| region does not hold (a term composed over the region's), which fixes nothing.
data RegionTerms : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  AllInRegion     : List (RegionTerm q at) -> RegionTerms q at
  HasComposedTerm : RegionTerms q at

regionTerms : Facts q at -> List ViewTerm -> RegionTerms q at
regionTerms _ [] = AllInRegion []
regionTerms f (v :: vs) = case viewTermIn f v of
  NotInRegion => HasComposedTerm
  InRegion t  => case regionTerms f vs of
    AllInRegion ts  => AllInRegion (t :: ts)
    HasComposedTerm => HasComposedTerm

||| KeyedAggregation: an aggregation with a grouping term (without one it is one row even over no input, count 0, which
||| no region of its input's atoms can be), over a region whose grouping terms, read through the region's head, determine
||| every atom of the region (`Analysis.Closure.uniqueOutput`: their classes, by the closure's keys, determine a key of
||| each atom) has exactly one binding per group, so one input row per group: it is the region itself with the head
||| that reads each grouping term and each aggregate at its one row. Distinct groups are distinct grouping values,
||| which the set head keeps distinct. Measure: the aggregation node goes.
export
keyedAggregation : (q : Rel renv cenv h) -> Contract renv cenv h
keyedAggregation (GroupBy hd (Join l atoms sel p sb m) g _) = case groupingKeys g of
  NoGroupKeys => NoRedex
  HasGroupKeys keys =>
    let s = throughHead atoms p
        n = atomsCount atoms
        views = map (\(MkGroupKeyTerm e) => viewTerm n (substExpr s e)) (neToList keys)
    in case closureAt l atoms sel p sb m AtRoot of
      Done (Consistent f) => case regionTerms f views of
        AllInRegion terms => case uniqueOutput f terms of
          IsUnique _ => case groupHead (attributes hd) s g of
            GroupAsProj head => Contractum (mkJoin hd atoms sel head SetHead)
            KeepsAggregation => NoRedex
          NotUnique _ => NoRedex
        HasComposedTerm => NoRedex
      Done (EmptyRegion _) => NoRedex
      Refused _ => Inconsistent (MkIce InOptRegion (Rejected RegionRefused WholeInstallation))
      Internal i => Inconsistent i
keyedAggregation _ = NoRedex
