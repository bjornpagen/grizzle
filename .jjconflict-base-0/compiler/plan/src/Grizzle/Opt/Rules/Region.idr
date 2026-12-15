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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Decidable.Equality
import Data.List
import Data.List1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Decidable.Equality
import Data.List
import Data.List1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Decidable.Equality
import Data.List
import Data.List1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Decidable.Equality
import Data.List
import Data.List1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Opt.Rewrite
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Opt.Rules.Simplify
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Opt.Rules.Simplify
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Opt.Rules.Simplify
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Opt.Rules.Simplify
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

--------------------------------------------------------------------------------------------------------------------
-- The row context of a region

||| The thinning of a region's correlation context into its row context: every atom row dropped.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomsThin : Atoms renv cenv out -> Thin cenv out
atomsThin AtomsNil           = ThinId
atomsThin (AtomsSnoc rest _) = Drop (atomsThin rest)

||| A term over a region's output row, read over the region's row context: the output row replaced by the head.
export
throughHead : Atoms renv cenv out -> Proj out (attributes l) -> Subst (l :: cenv) out
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
atomsThin : Atoms {r} renv cenv out -> Thin cenv out
atomsThin AtomsNil           = ThinId
atomsThin (AtomsSnoc rest _) = Drop (atomsThin rest)
atomsThin (AtomsBuiltin rest _ hd) = Drop (atomsThin rest)

||| A term over a region's output row, read over the region's row context: the output row replaced by the head.
export
throughHead : Atoms {r} renv cenv out -> Proj out (attributes l) -> Subst (l :: cenv) out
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
throughHead atoms p = SubstRow p (SubstThin (atomsThin atoms))

--------------------------------------------------------------------------------------------------------------------
-- RegionFusion

||| `bound`'s atoms set on top of `rest`'s: the new row context, its atoms, and where each part's rows land.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record Graft {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (bout : List (Heading r)) (mid : List (Heading r)) where
  constructor MkGraft
  0 newOut    : List (Heading r)
  atoms     : Atoms {r} renv cenv newOut
  fromBound : Thin {r} bout newOut
  fromRest  : Thin {r} mid newOut

export
graft : Atoms {r} renv cenv bout -> Atoms renv cenv mid -> Graft renv cenv bout mid
graft AtomsNil rest = MkGraft _ rest (atomsThin rest) ThinId
graft (AtomsSnoc bs b) rest = case graft bs rest of
  MkGraft o atoms tb tm => MkGraft _ (AtomsSnoc atoms b) (Keep tb) (Drop tm)
graft (AtomsBuiltin bs b hd) rest = case graft bs rest of
  MkGraft o atoms tb tm => MkGraft _ (AtomsBuiltin atoms (thinBuiltin tb b) hd) (Keep tb) (Drop tm)

||| The reader's atoms with its one read of the let replaced by the bound region's atoms where it stood: the new row
||| context, its atoms, the substitution from the old row context (kept rows kept, the let's row read through the bound
||| region's head), and where the bound region's rows land.
record Fused {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (out : List (Heading r)) (bout : List (Heading r)) where
  constructor MkFused
  0 newOut    : List (Heading r)
  atoms     : Atoms {r} renv cenv newOut
  subst     : Subst {r} out newOut
  fromBound : Thin {r} bout newOut

||| A fusion's answer: the reader reads the let at exactly one atom, fused there; or it reads it at none or at more than
||| one (a let read twice is not fused).
data FuseResult : (renv : List (Heading r)) -> (cenv : List (Heading r)) -> (out : List (Heading r)) -> (bout : List (Heading r))
               -> Type where
  FusedOnce    : Fused {r} renv cenv out bout -> FuseResult renv cenv out bout
  NotSingleUse : FuseResult {r} renv cenv out bout

fuseAtoms : Atoms {r} renv cenv bout -> Proj bout (attributes l) -> Atoms (l :: renv) cenv out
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
fuseAtoms batoms bhead (AtomsBuiltin rest b hd) = case fuseAtoms batoms bhead rest of
  FusedOnce (MkFused o atoms s tb) => FusedOnce (MkFused _ (AtomsBuiltin atoms (substBuiltin s b) hd) (SubstKeep s) (Drop tb))
  NotSingleUse => NotSingleUse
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| one row per binding of B, as the fused atoms do). A set-headed B read by a bag-headed reader stays a let. Measure:
||| the let, the bound region's node and one atom go.
export
regionFusion : (q : Rel renv cenv h) -> Contract renv cenv h
regionFusion (Let (Join l batoms bsel bhead bsb _) (Join hd ratoms rsel rhead rsb rm) _) =
  case letUses (Join hd ratoms rsel rhead rsb rm) of
    Once => case keepsOf rsb bsb of
      WouldRepeat => NoRedex
      _           => case fuseAtoms batoms bhead ratoms of
        Missing => Inconsistent "a let read once whose read is not one atom of the reading region"
        Found (MkFused _ atoms s tb) =>
          Contractum (mkJoin hd atoms (thinList tb bsel ++ substList s rsel) (substProj s rhead) rsb)
    _ => NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| one row per binding of B, as the fused atoms do). A set-headed B read by a bag-headed reader stays a let. Whether
||| the reader reads x once is the fusion's own answer (`fuseAtoms`). Measure: the let, the bound region's node and
||| one atom go.
export
regionFusion : (q : Rel {r} renv cenv h) -> Contract RegionFusion q
regionFusion (Let (Join l batoms bsel bhead bsb _) (Join hd ratoms rsel rhead rsb rm) _) =
  case graded (projGrade bhead) of
    MayRaises => NoRedex
    IsTotal isTot => case keepsOf rsb bsb of
      WouldRepeat => NoRedex
      _           => case fuseAtoms batoms bhead ratoms of
        NotSingleUse => NoRedex
        FusedOnce (MkFused _ atoms s tb) =>
          entailing (mkJoin hd atoms (thinList tb bsel ++ substList s rsel) (substProj s rhead) rsb)
                     (FusedHeadTotal isTot) (SameRows Refl)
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
regionFusion _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- SelfJoinCollapse

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The identity projection of atom `a`'s row (rule order) within a row context of `count` atoms, at heading `hx`:
||| Missing when atom `a`'s heading is not `hx`. Each atom's index is its count of earlier atoms, passed down.
rowOfAtom : Atoms renv cenv mid -> (count : Nat) -> (a : Nat) -> (hx : Heading) -> Lookup (Proj mid (attributes hx))
rowOfAtom AtomsNil _ _ _ = Missing
rowOfAtom (AtomsSnoc _ _) Z _ _ = Missing
rowOfAtom (AtomsSnoc {mid} rest y) (S ix) a hx =
  if ix == a
    then case atomHeadingOf y of
      MkHeadingOf hy => case sameHeading hy hx of
        HeadingsEqual same =>
          Found (replace {p = \z => Proj (hy :: mid) (attributes z)} same (identityProj {ctx = mid} hy))
        HeadingsDiffer => Missing
    else mapLookup (thinProj (Drop ThinId)) (rowOfAtom rest ix a hx)

||| The atoms without atom `b` (rule order), its row read as atom `a`'s row: the new row context, its atoms, and the
||| substitution from the old one.
record Merged (renv : List Heading) (cenv : List Heading) (out : List Heading) where
  constructor MkMerged
  0 newOut : List Heading
  atoms  : Atoms renv cenv newOut
  subst  : Subst out newOut

||| Atom `b` merged into atom `a` (a < b) in a row context of `count` atoms.
mergeAtoms : Atoms renv cenv out -> (count : Nat) -> (a, b : Nat) -> Lookup (Merged renv cenv out)
mergeAtoms AtomsNil _ _ _ = Missing
mergeAtoms (AtomsSnoc _ _) Z _ _ = Missing
mergeAtoms (AtomsSnoc rest x) (S ix) a b =
  if ix == b
    then case atomHeadingOf x of
      MkHeadingOf hx => case rowOfAtom rest ix a hx of
        Found pa => Found (MkMerged _ rest (SubstRow pa (SubstThin ThinId)))
        Missing  => Missing
    else if ix > b
      then case mergeAtoms rest ix a b of
        Found (MkMerged o atoms s) => Found (MkMerged _ (AtomsSnoc atoms x) (SubstKeep s))
        Missing => Missing
      else Missing

||| The first pair of atoms (a < b, rule order) the closure proves one row, with the proofs.
data SameRowPair : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  Pair    : (a, b : AtomAt q at) -> (0 ordered : (atomPosition a < atomPosition b) = True) -> (0 same : SameRow q at a b)
         -> SameRowPair q at
  NoPair  : SameRowPair q at

||| The first pair (b ascending, then a ascending) the closure proves one row. Two atoms that are one row read one
||| source, so only atoms of one source are paired: each atom is tried against the earlier atoms of its source,
||| O(n log n) for the grouping plus the pairs within each source.
firstSameRow : Facts q at -> SameRowPair q at
firstSameRow f = go emptyMap (atomsOf f)
  where
    probe : List (AtomAt q at) -> AtomAt q at -> SameRowPair q at
    probe [] _ = NoPair
    probe (a :: as) b = case (checkBool (atomPosition a < atomPosition b), sameRowOf f a b) of
      (IsTrue ordered, IsSameRow same) => Pair a b ordered same
      _                                => probe as b

    ||| The earlier atoms of a source (none before its first).
    earlierOf : Lookup (List (AtomAt q at)) -> List (AtomAt q at)
    earlierOf (Found as) = as
    earlierOf Missing    = []

    go : TotalMap String (List (AtomAt q at)) -> List (AtomAt q at) -> SameRowPair q at
    go _ [] = NoPair
    go seen (b :: rest) =
      let k = sourceKey (atomOf b).atomSource
          earlier = earlierOf (lookupMap k seen) in
      case probe (reverse earlier) b of
        NoPair => go (insertMap k (b :: earlier) seen) rest
        found  => found
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The identity projection of an atom's row within its region's row context, at the atom's heading.
rowOfAtom : (atoms : Atoms {r} renv cenv mid) -> AtomIx atoms h -> Proj mid (attributes h)
rowOfAtom (AtomsSnoc {mid = m} _ y) AtomHere = case atomHeadingOf y of
  MkHeadingOf hy => identityProj {ctx = m} hy
rowOfAtom (AtomsSnoc rest _) (AtomThere ix) = thinProj (Drop ThinId) (rowOfAtom rest ix)
rowOfAtom (AtomsBuiltin rest _ hd) (BuiltinThere ix) = thinProj (Drop ThinId) (rowOfAtom rest ix)

||| A pair of atoms of a region, the later one (rule order) read as the earlier one of its heading: the later is the
||| snoc where `MergeHere` stands, the earlier an atom below it.
data AtomPair : Atoms {r} renv cenv out -> Type where
  MergeHere  : {0 rest : Atoms {r} renv cenv mid} -> {0 x : Atom renv cenv h} -> AtomIx rest h -> AtomPair (AtomsSnoc rest x)
  MergeThere : {0 rest : Atoms {r} renv cenv mid} -> {0 x : Atom renv cenv h} -> AtomPair rest -> AtomPair (AtomsSnoc rest x)
  MergeThereBuiltin : {0 rest : Atoms {r} renv cenv mid} -> {0 f : BuiltinFn r} -> {0 b : Builtin mid f} -> {0 hd : builtinHeading f = h}
                   -> AtomPair rest -> AtomPair (AtomsBuiltin rest b hd)

||| The atoms without the later atom of a pair, its row read as the earlier one's: the new row context, its atoms, and
||| the substitution from the old one.
record Merged {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (out : List (Heading r)) where
  constructor MkMerged
  0 newOut : List (Heading r)
  atoms  : Atoms {r} renv cenv newOut
  subst  : Subst {r} out newOut

mergeAtoms : (atoms : Atoms {r} renv cenv out) -> AtomPair atoms -> Merged renv cenv out
mergeAtoms (AtomsSnoc rest _) (MergeHere ia) = MkMerged _ rest (SubstRow (rowOfAtom rest ia) (SubstThin ThinId))
mergeAtoms (AtomsSnoc rest x) (MergeThere p) = case mergeAtoms rest p of
  MkMerged o atoms s => MkMerged _ (AtomsSnoc atoms x) (SubstKeep s)
mergeAtoms (AtomsBuiltin rest b hd) (MergeThereBuiltin p) = case mergeAtoms rest p of
  MkMerged o atoms s => MkMerged _ (AtomsBuiltin atoms (substBuiltin s b) hd) (SubstKeep s)

||| An atom of a region with its heading, its index into the region's atoms (lazy: an index is as deep as its atom,
||| so only a merged pair's are ever built) and the closure's atom for it.
record Entry {0 r : Roster} {0 renv, cenv, out : List (Heading r)} (atoms : Atoms renv cenv out) (0 q : SomeRel r) {0 sub : SomeRel r}
             (0 at : RegionAt q sub) where
  constructor MkEntry
  heading : (Heading r)
  index   : Lazy (AtomIx {r} atoms heading)
  atomAt  : AtomAt q at

||| Every atom of a region as an entry, in rule order, in one walk: each atom's index is its place below the top
||| atoms (`w`), composed, not rebuilt, per level.
entriesOf : {0 top : Atoms {r} renv cenv tout} -> (atoms : Atoms renv cenv out) -> AtomsAt q at atoms
         -> ({0 h : (Heading r)} -> AtomIx atoms h -> AtomIx top h) -> List (Entry top q at) -> List (Entry top q at)
entriesOf AtomsNil NoAtomsAt _ acc = acc
entriesOf (AtomsSnoc rest x) (AtomsAtSnoc t ax) w acc = case atomHeadingOf x of
  MkHeadingOf hx => entriesOf rest t (\ix => w (AtomThere ix)) (MkEntry hx (delay (w AtomHere)) ax :: acc)
-- a builtin is no entry: no pair merges one
entriesOf (AtomsBuiltin rest _ hd) (AtomsAtBuiltin t _) w acc = entriesOf rest t (\ix => w (BuiltinThere ix)) acc

||| The pair found, or none.
data PairFound : Atoms {r} renv cenv out -> Type where
  Paired : AtomPair atoms -> PairFound {r} atoms
  NoPair : PairFound {r} atoms

||| The pair of a region's atoms that are one row, the later merged into the earlier, read off their indices: the
||| later is the snoc where they part (an index at the top is the outer one). One atom with itself is no pair.
pairOf : (atoms : Atoms {r} renv cenv out) -> (later, earlier : AtomIx atoms h) -> PairFound atoms
pairOf (AtomsSnoc _ _) AtomHere (AtomThere ia) = Paired (MergeHere ia)
pairOf (AtomsSnoc _ _) (AtomThere ib) AtomHere = Paired (MergeHere ib)
pairOf (AtomsSnoc rest _) (AtomThere ib) (AtomThere ia) = case pairOf rest ib ia of
  Paired p => Paired (MergeThere p)
  NoPair   => NoPair
pairOf (AtomsSnoc _ _) AtomHere AtomHere = NoPair
pairOf (AtomsBuiltin rest _ hd) (BuiltinThere ib) (BuiltinThere ia) = case pairOf rest ib ia of
  Paired p => Paired (MergeThereBuiltin p)
  NoPair   => NoPair

||| A pair the closure proves one row: the later and the earlier atom's entries, one heading.
record Candidate {0 r : Roster} {0 renv, cenv, out : List (Heading r)} (atoms : Atoms renv cenv out) where
  constructor MkCandidate
  laterPos   : Bits32
  earlierPos : Bits32
  0 heading  : (Heading r)
  later      : Lazy (AtomIx {r} atoms heading)
  earlier    : Lazy (AtomIx {r} atoms heading)

||| A source's first pair, or none.
data Found : Atoms {r} renv cenv out -> Type where
  HasCandidate : Candidate atoms -> Found {r} atoms
  NoCandidate  : Found {r} atoms

||| The first pair (the later atom ascending in rule order, then the earlier ascending) the closure proves one row. Two
||| atoms that are one row read one source, so the atoms are sorted by source (then rule order), O(n log n), and the
||| closure is asked only of pairs within a source; a pair is a merge only where its two headings decide equal (two
||| reads of one source share a heading; a pair of two headings is none).
firstSameRow : Facts {r} q at -> (atoms : Atoms renv cenv out) -> AtomsAt q at atoms -> PairFound atoms
firstSameRow f atoms table =
  let entries = entriesOf atoms table id []
      sorted = sortBy (\x, y => compare (sourceOf x, atomPosition x.atomAt) (sourceOf y, atomPosition y.atomAt)) entries
  in case foldl earliest NoCandidate (map (\g => scan [] (forget g)) (groupBy (\x, y => sourceOf x == sourceOf y) sorted)) of
       HasCandidate c => pairOf atoms (force c.later) (force c.earlier)
       NoCandidate    => NoPair
  where
    sourceOf : Entry atoms q at -> (AtomSource r)
    sourceOf e = (atomOf e.atomAt).atomSource

    -- the first earlier atom (ascending) one row with `b`, of `b`'s heading
    tryEarlier : List (Entry atoms q at) -> Entry atoms q at -> Found atoms
    tryEarlier [] _ = NoCandidate
    tryEarlier (MkEntry ha ia aa :: as) b@(MkEntry hb ib bb) = case sameRowOf f aa bb of
      IsSameRow _ => case decEq ha hb of
        Yes Refl => HasCandidate (MkCandidate (atomPosition bb) (atomPosition aa) ha ib ia)
        No _     => tryEarlier as b
      _ => tryEarlier as b

    -- within one source, in rule order: each later atom against the atoms before it
    scan : List (Entry atoms q at) -> List (Entry atoms q at) -> Found atoms
    scan _ [] = NoCandidate
    scan seen (b :: bs) = case tryEarlier seen b of
      HasCandidate c => HasCandidate c
      NoCandidate    => scan (seen ++ [b]) bs

    -- the earlier of two sources' first pairs (by the later atom, then the earlier)
    earliest : Found atoms -> Found atoms -> Found atoms
    earliest NoCandidate y = y
    earliest x NoCandidate = x
    earliest (HasCandidate c) (HasCandidate d) =
      if (d.laterPos, d.earlierPos) < (c.laterPos, c.earlierPos) then HasCandidate d else HasCandidate c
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

||| SelfJoinCollapse: two atoms of one region that the closure proves one row (one relation of distinct rows, every
||| column of one key in one class, so the key's functional dependency makes every column equal:
||| `Analysis.Closure.sameRowOf`; two reads of a bag, a let-bound bag or a rows parameter, are never one row there, since a
||| row repeated m times is m^2 bindings) are one atom.
||| Every binding of the region has the two atoms at one row, so the bindings without the second atom are the bindings
||| with it, one for one: bags are kept. The second atom's columns are read as the first's. PostgreSQL's own self-join
||| elimination then has nothing left to remove, so no advised alias vanishes. Measure: one atom fewer.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
selfJoinCollapse : (q : Rel renv cenv h) -> Contract renv cenv h
selfJoinCollapse (Join hd atoms sel p sb m) =
  case closureAt hd atoms sel p sb m AtRoot of
    Done (Consistent f) =>
      case firstSameRow f of
        NoPair => NoRedex
        Pair a b ordered same => case mergeAtoms atoms (atomsCount atoms) (cast (atomPosition a)) (cast (atomPosition b)) of
          Found (MkMerged _ atoms' s) =>
            Contractum (mkJoin hd atoms' (substList s sel) (substProj s p) sb)
          Missing => Inconsistent "two atoms the closure proves one row with no common heading"
    Done (EmptyRegion _) => NoRedex
    Refused _ => Inconsistent "the closure refused a region Logical.Rel built"
    Internal (MkIce why) => Inconsistent why
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
selfJoinCollapse : (q : Rel {r} renv cenv h) -> Contract SelfJoinCollapse q
selfJoinCollapse (Join hd atoms sel p sb m) =
  case closureAt hd atoms sel p sb m AtRoot of
    Done (Consistent f) => case firstSameRow f atoms (atomsAt atoms) of
      NoPair   => NoRedex
      Paired pr => case mergeAtoms atoms pr of
        MkMerged _ atoms' s => entailing (mkJoin hd atoms' (substList s sel) (substProj s p) sb) CollapsesOneRow (SameRows Refl)
    Done (EmptyRegion _) => NoRedex
    Refused _ => Inconsistent (MkIce InOptRegion (Rejected RegionRefused WholeInstallation))
    Internal i => Inconsistent i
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
selfJoinCollapse _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- KeyedAggregation

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A count is an int8; a min or a max is one of its inputs, so its result type is its argument's (by their typings).
0 countIsInt8 : AggTyping AggCount a t -> t = TyInt8
countIsInt8 CountRows = Refl

0 minKeeps : AggTyping AggMin a t -> a = t
minKeeps (MinOf _) = Refl
minKeeps (RefinedMin _) = Refl

0 maxKeeps : AggTyping AggMax a t -> a = t
maxKeeps (MaxOf _) = Refl
maxKeeps (RefinedMax _) = Refl

||| An aggregate over a group of exactly one row: the expression of its value there, or an aggregate the one row does
||| not read as an expression of its argument (a mean, a sum needing a cast).
data OneRowAgg : List (Heading r) -> (ScalarTy r) -> Type where
  SingleRowExpr  : Expr {r} out tp -> OneRowAgg out tp
  StaysAggregate : OneRowAgg {r} out tp

||| An aggregate's value over a group of exactly one row, at its attribute's type: count is 1 (an int8), min and max
||| their argument (their typing keeps its type), and sum its argument where its type is the attribute's (sum of int4
||| is int8 and of int8 numeric, so those, needing a cast, are not read this way). Mean is never read this way: PG19's
||| numeric avg sets its result's scale (select_div_scale), so the argument's text differs from the mean's. Count's
||| argument is dropped: KeyedAggregation reads a grouping this way only where its count arguments are total
||| (`CountArgsTotal`).
oneRowValue : (tp : (ScalarTy r)) -> (fn : AggFn) -> {a : (ScalarTy r)} -> Expr {r} out a -> (0 typing : AggTyping fn a tp)
           -> OneRowAgg out tp
oneRowValue _ AggCount arg typing =
  SingleRowExpr (replace {p = Expr out} (sym (countIsInt8 typing)) (ELit TyInt8 (LitInteger 1)))
oneRowValue _ AggMean _ _ = StaysAggregate
oneRowValue _ AggMin arg typing = SingleRowExpr (replace {p = Expr out} (minKeeps typing) arg)
oneRowValue _ AggMax arg typing = SingleRowExpr (replace {p = Expr out} (maxKeeps typing) arg)
oneRowValue tp AggSum {a} arg _ = case asTyped tp (MkAnyExpr a arg) of
  IsTyped e  => SingleRowExpr e
  NotTyped _ => StaysAggregate

||| The head of the region an aggregation of one row per group becomes, or that some aggregate stays one.
data GroupHead : List (Heading r) -> List (Attribute r) -> Type where
  GroupAsProj      : Proj {r} out fs -> GroupHead out fs
  KeepsAggregation : GroupHead {r} out fs

||| The head of the region an aggregation of one row per group becomes: each grouping term, and each aggregate at its
||| one row, read over the input region's row context.
groupHead : (fs : List (Attribute r)) -> Subst {r} (l :: cenv) out -> Grouping (l :: cenv) fs -> GroupHead out fs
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
data RegionTerms : (0 q : (SomeRel r)) -> (0 at : RegionAt q sub) -> Type where
  AllInRegion     : List (RegionTerm q at) -> RegionTerms {r} q at
  HasComposedTerm : RegionTerms {r} q at

regionTerms : Facts {r} q at -> List (ViewTerm r) -> RegionTerms q at
regionTerms _ [] = AllInRegion []
regionTerms f (v :: vs) = case viewTermIn f v of
  NotInRegion => HasComposedTerm
  InRegion t  => case regionTerms f vs of
    AllInRegion ts  => AllInRegion (t :: ts)
    HasComposedTerm => HasComposedTerm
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

||| KeyedAggregation: an aggregation with a grouping term (without one it is one row even over no input, count 0, which
||| no region of its input's atoms can be), over a region whose grouping terms, read through the region's head, determine
||| every atom of the region (`Analysis.Closure.uniqueOutput`: their classes, by the closure's keys, determine a key of
||| each atom) has exactly one binding per group, so one input row per group: it is the region itself with the head
||| that reads each grouping term and each aggregate at its one row. Distinct groups are distinct grouping values,
||| which the set head keeps distinct. Measure: the aggregation node goes.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyedAggregation : (q : Rel renv cenv h) -> Contract renv cenv h
keyedAggregation (GroupBy hd (Join l atoms sel p sb m) g _) =
  let s = throughHead atoms p
      n = atomsCount atoms
      views = groupingViews n s g
  in if null views then NoRedex else
    case closureAt l atoms sel p sb m AtRoot of
      Done (Consistent f) => case regionTerms f views of
        Found terms => case uniqueOutput f terms of
          IsUnique _ => case groupHead (attributes hd) s g of
            Found head => Contractum (mkJoin hd atoms sel head SetHead)
            Missing    => NoRedex
          NotUnique _ => NoRedex
        Missing => NoRedex
      Done (EmptyRegion _) => NoRedex
      Refused _ => Inconsistent "the closure refused a region Logical.Rel built"
      Internal (MkIce why) => Inconsistent why
  where
    -- every grouping term as the region holds it; one it does not (a term composed over the region's) fixes nothing
    regionTerms : Facts q' at -> List ViewTerm -> Lookup (List (RegionTerm q' at))
    regionTerms _ [] = Found []
    regionTerms f (v :: vs) = case viewTermIn f v of
      InRegion t => mapLookup (t ::) (regionTerms f vs)
      NotInRegion => Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyedAggregation : (q : Rel {r} renv cenv h) -> Contract KeyedAggregation q
keyedAggregation (GroupBy hd (Join l atoms sel p sb m) g _) = case (graded (countArgsGrade g), groupingKeys g) of
  (MayRaises, _) => NoRedex
  (_, NoGroupKeys) => NoRedex
  (IsTotal isTot, HasGroupKeys keys) =>
    let s = throughHead atoms p
        n = atomsCount atoms
        views = map (\(MkGroupKeyTerm e) => viewTerm n (substExpr s e)) (neToList keys)
    in case closureAt l atoms sel p sb m AtRoot of
      Done (Consistent f) => case regionTerms f views of
        AllInRegion terms => case uniqueOutput f terms of
          IsUnique u => case groupHead (attributes hd) s g of
            GroupAsProj head => linked (mkJoin hd atoms sel head SetHead) (CountArgsTotal isTot) (SameRows Refl) (ClosureKeyed u)
            KeepsAggregation => NoRedex
          NotUnique _ => NoRedex
        HasComposedTerm => NoRedex
      Done (EmptyRegion _) => NoRedex
      Refused _ => Inconsistent (MkIce InOptRegion (Rejected RegionRefused WholeInstallation))
      Internal i => Inconsistent i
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
keyedAggregation _ = NoRedex
