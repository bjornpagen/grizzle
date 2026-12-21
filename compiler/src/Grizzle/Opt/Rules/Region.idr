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
import Data.List
import Data.List1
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

--------------------------------------------------------------------------------------------------------------------
-- RegionFusion

||| `bound`'s atoms set on top of `rest`'s: the new row context, its atoms, and where each part's rows land.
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
regionFusion _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- SelfJoinCollapse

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

data CollapseSource : Type where
  CollapseRel     : QualName -> CollapseSource
  CollapseDerived : QualName -> CollapseSource
  CollapseLet     : Nat -> CollapseSource
  CollapseParam   : RowsSource -> CollapseSource
  CollapseAdded   : QualName -> CollapseSource

collapseSourceTag : CollapseSource -> Bits8
collapseSourceTag (CollapseRel _)     = 0
collapseSourceTag (CollapseDerived _) = 1
collapseSourceTag (CollapseLet _)     = 2
collapseSourceTag (CollapseParam _)   = 3
collapseSourceTag (CollapseAdded _)   = 4

Eq CollapseSource where
  CollapseRel a     == CollapseRel b     = a == b
  CollapseDerived a == CollapseDerived b = a == b
  CollapseLet a     == CollapseLet b     = a == b
  CollapseParam a   == CollapseParam b   = a == b
  CollapseAdded a   == CollapseAdded b   = a == b
  _ == _ = False

Ord CollapseSource where
  compare a b = case compare (collapseSourceTag a) (collapseSourceTag b) of
    EQ => case (a, b) of
      (CollapseRel x, CollapseRel y)         => compare x y
      (CollapseDerived x, CollapseDerived y) => compare x y
      (CollapseLet x, CollapseLet y)         => compare x y
      (CollapseParam x, CollapseParam y)     => compare x y
      (CollapseAdded x, CollapseAdded y)     => compare x y
      _ => EQ
    other => other

collapseSourceOf : Atom {r} renv cenv h -> Lookup CollapseSource
collapseSourceOf (AtomRel (MkRelRef q _ _ _))        = Found (CollapseRel q)
collapseSourceOf (AtomDerived (MkDerivedRef q _ _))  = Found (CollapseDerived q)
collapseSourceOf (AtomLet _ ix)                      = Found (CollapseLet (letPos ix))
collapseSourceOf (AtomRows (RowsOfParam p) _)        = Found (CollapseParam (RowsOfParam p))
collapseSourceOf (AtomRows (RowsAdded q) _)          = Found (CollapseAdded q)
collapseSourceOf (AtomRows RowsOfParent _)           = Missing
collapseSourceOf (AtomValues _ _)                    = Missing
collapseSourceOf (AtomCall _ _ _)                    = Missing

||| Whether at least two atoms in the region share a distinct-row source that `sameRowOf` can collapse.
||| Regions of distinct sources skip congruence closure in O(1) for singleton atoms and O(k log k) otherwise.
hasRepeatedSource : Atoms {r} renv cenv out -> Bool
hasRepeatedSource AtomsNil = False
hasRepeatedSource (AtomsSnoc AtomsNil _) = False
hasRepeatedSource (AtomsBuiltin AtomsNil _ _) = False
hasRepeatedSource as = go emptyMap as
  where
    go : TotalMap CollapseSource () -> Atoms {r} renv cenv mid -> Bool
    go _ AtomsNil = False
    go seen (AtomsBuiltin rest _ _) = go seen rest
    go seen (AtomsSnoc rest a) = case collapseSourceOf a of
      Missing => go seen rest
      Found k => if memberMap k seen then True else go (insertMap k () seen) rest

||| SelfJoinCollapse: two atoms of one region that the closure proves one row (one relation of distinct rows, every
||| column of one key in one class, so the key's functional dependency makes every column equal:
||| `Analysis.Closure.sameRowOf`; two reads of a bag, a let-bound bag or a rows parameter, are never one row there, since a
||| row repeated m times is m^2 bindings) are one atom.
||| Every binding of the region has the two atoms at one row, so the bindings without the second atom are the bindings
||| with it, one for one: bags are kept. The second atom's columns are read as the first's. PostgreSQL's own self-join
||| elimination then has nothing left to remove, so no advised alias vanishes. Measure: one atom fewer.
export
selfJoinCollapse : (q : Rel {r} renv cenv h) -> Contract SelfJoinCollapse q
selfJoinCollapse (Join hd atoms sel p sb m) =
  if not (hasRepeatedSource atoms) then NoRedex
  else case closureAt hd atoms sel p sb m AtRoot of
    Done (Consistent f) => case firstSameRow f atoms (atomsAt atoms) of
      NoPair   => NoRedex
      Paired pr => case mergeAtoms atoms pr of
        MkMerged _ atoms' s => entailing (mkJoin hd atoms' (substList s sel) (substProj s p) sb) CollapsesOneRow (SameRows Refl)
    Done (EmptyRegion _) => NoRedex
    Refused _ => Inconsistent (MkIce InOptRegion (Rejected RegionRefused WholeInstallation))
    Internal i => Inconsistent i
selfJoinCollapse _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- KeyedAggregation

-- A count is a natural (or legacy int8); a min or a max is one of its inputs, so its result type is its argument's (by their typings).
0 countTyOf : AggTyping {r} AggCount a t -> CountTy {r} t
countTyOf (CountRows ct) = ct

oneRowCount : (tp : ScalarTy r) -> (0 ct : CountTy {r} tp) -> Expr {r} out tp
oneRowCount TyNatural _ = ELit TyNatural (LitInteger 1)
oneRowCount TyInt8 _ = ELit TyInt8 (LitInteger 1)
oneRowCount TyBool _ impossible
oneRowCount TyInt2 _ impossible
oneRowCount TyInt4 _ impossible
oneRowCount TyFloat4 _ impossible
oneRowCount TyFloat8 _ impossible
oneRowCount TyMoney _ impossible
oneRowCount TyDate _ impossible
oneRowCount TyTimestamp _ impossible
oneRowCount TyUuid _ impossible
oneRowCount TyBytea _ impossible
oneRowCount TySha256 _ impossible
oneRowCount TyInet _ impossible
oneRowCount TyCidr _ impossible
oneRowCount (TyNumeric _) _ impossible
oneRowCount TyText _ impossible
oneRowCount (TyRange _) _ impossible
oneRowCount (TyVector _ _) _ impossible
oneRowCount (TySearch _) _ impossible
oneRowCount (TyRefinement _) _ impossible
oneRowCount (TySum _) _ impossible
oneRowCount (TyEnum _) _ impossible
oneRowCount (TySet _) _ impossible
oneRowCount (TyPattern _) _ impossible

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

||| An aggregate's value over a group of exactly one row, at its attribute's type: count is 1 (at its count type, natural
||| or legacy int8), min and max
||| their argument (their typing keeps its type), and sum its argument where its type is the attribute's (sum of int4
||| is int8 and of int8 numeric(integral), so those, needing a cast, are not read this way; sum of numeric(integral) is
||| its argument). Mean is never read this way: PG19's
||| numeric avg sets its result's scale (select_div_scale), so the argument's text differs from the mean's. Count's
||| argument is dropped: KeyedAggregation reads a grouping this way only where its count arguments are total
||| (`CountArgsTotal`).
oneRowValue : (tp : (ScalarTy r)) -> (fn : AggFn) -> {a : (ScalarTy r)} -> Expr {r} out a -> (0 typing : AggTyping fn a tp)
           -> OneRowAgg out tp
oneRowValue tp AggCount arg typing =
  SingleRowExpr (oneRowCount tp (countTyOf typing))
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

||| KeyedAggregation: an aggregation with a grouping term (without one it is one row even over no input, count 0, which
||| no region of its input's atoms can be), over a region whose grouping terms, read through the region's head, determine
||| every atom of the region (`Analysis.Closure.uniqueOutput`: their classes, by the closure's keys, determine a key of
||| each atom) has exactly one binding per group, so one input row per group: it is the region itself with the head
||| that reads each grouping term and each aggregate at its one row. Distinct groups are distinct grouping values,
||| which the set head keeps distinct. Measure: the aggregation node goes.
export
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
keyedAggregation _ = NoRedex
