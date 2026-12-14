||| The delta calculus: how a derived relation, or a denial constraint's violation query, changes when a write
||| program changes the relations it reads (architecture section 2.13; DBSP, Budiu et al., VLDB 2023; the counting
||| algorithm, Gupta, Mumick and Subrahmanian, SIGMOD 1993).
|||
||| Relations are Z-sets: a row's weight is an integer, a change is a Z-set of weights, Δ = Δ⁺ − Δ⁻. With keys, every
||| weight of a stored relation is in {-1, 0, +1} after consolidation, except where a projection drops every key or a
||| union is not disjoint, where the row carries its multiplicity.
|||
||| The rules, all derived, none designed per feature:
||| - selection, projection, map and union are linear: their delta is the operator over the input's delta;
||| - a join is multilinear in its inputs, so its delta telescopes after the write (inside the write function the
|||   tables already hold the new state): Δ(R₁ ⋈ … ⋈ Rₖ) = Σᵢ R₁ᵒˡᵈ … Rᵢ₋₁ᵒˡᵈ ΔRᵢ Rᵢ₊₁ⁿᵉʷ … Rₖⁿᵉʷ, over the changed
|||   inputs only, an old state read as the new one sought minus its delta: O(k) terms for k changed inputs;
||| - a semijoin A ⋉ B is a join with distinct(π_K B), an antijoin A ▷ B = A − A ⋉ distinct(π_K B), so a change on
|||   the antijoin's right reaches its output negated, through a semijoin;
||| - distinct is DBSP's H: a row's presence flips only where its multiplicity crosses zero, read by an index probe of
|||   the input (or, at a stored relation's output, by its multiplicity);
||| - aggregation by its carrier: count, sum and mean (as sum and count) are a group, O(1) per delta row; least and
|||   greatest are monoids on inserted-only input, and on input with deletions seek the group's extremum again where
|||   it left;
||| - top-k per group recomputes its affected groups by an ordered seek;
||| - recursion (μ) is incremental by semi-naive evaluation where its input only gains rows; otherwise it is not
|||   incremental and stays computed on read.
|||
||| A denial constraint's violation query is empty on the old state, so its new violations are exactly the rows of
||| positive weight in its consolidated delta. Every term stays in the check, since a negative term can cancel a
||| positive one (a key moving from A to B leaves A ⋈ B empty: −k from A's deletion, +k from B's insertion); a
||| constraint whose every term can only remove rows needs no check in that program (`ImpliedByPolarity`).
|||
||| The calculus reads one view of the logical IR, `OpShape` (`Delta.Shape`): the operators that decide linearity, the
||| positions a term substitutes, and the column equalities from which every delta statement's seeks are derived.
module Grizzle.Analysis.Delta

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Catalogue
import Grizzle.Logical.Containment
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term

%default total

------------------------------------------------------------------------------------------------------------------------
-- The walk
------------------------------------------------------------------------------------------------------------------------

||| What a walk over one block returns: its positions in order with their polarities, its terms, and what it found
||| below its non-linear positions.
record Walk where
  constructor MkWalk
  positions : List (NodeId, Polarity)
  terms : List DeltaTerm
  blocks : List DeltaBlock
  rules : List NodeRule
  gaps : List Gap

emptyWalk : Walk
emptyWalk = MkWalk [] [] [] [] []

changedOf : List (NodeId, Polarity) -> List NodeId
changedOf [] = []
changedOf ((n, p) :: ps) = if p == Unchanged then changedOf ps else n :: changedOf ps

polarityAt : List (NodeId, Polarity) -> NodeId -> Polarity
polarityAt [] _ = Unchanged
polarityAt ((m, p) :: ps) n = if m == n then p else polarityAt ps n

||| The polarity of a block's output, read off its terms.
termsPolarity : List (NodeId, Polarity) -> List DeltaTerm -> Polarity
termsPolarity _ [] = Unchanged
termsPolarity ps (t :: ts) = plusPolarity (signed t.sign (polarityAt ps t.at)) (termsPolarity ps ts)

walkPolarity : Walk -> Polarity
walkPolarity w = termsPolarity w.positions w.terms

||| A single position: one term when it changed.
position : NodeId -> Polarity -> List DeltaTerm
position _ Unchanged = []
position n _ = [MkDeltaTerm n Plus [] []]

withOld : List NodeId -> DeltaTerm -> DeltaTerm
withOld earlier t = { old $= (earlier ++) } t

withEdit : Edit -> DeltaTerm -> DeltaTerm
withEdit e t = { edits $= (e ::) } t

asSemi : NodeId -> DeltaTerm -> DeltaTerm
asSemi anti t = { sign $= negateSign, edits $= (AntiAsSemi anti ::) } t

||| Sequence two walks of one multilinear product: the second's terms read the first's changed positions old.
product : Walk -> Walk -> Walk
product a b =
  MkWalk (a.positions ++ b.positions)
         (a.terms ++ map (withOld (changedOf a.positions)) b.terms)
         (a.blocks ++ b.blocks) (a.rules ++ b.rules) (a.gaps ++ b.gaps)

||| The input block of a non-linear position or binding, kept when it has terms.
inputBlock : NodeId -> Walk -> List DeltaBlock
inputBlock n w = case w.terms of
  [] => w.blocks
  (t :: ts) => w.blocks ++ [MkDeltaBlock (InputOf n) (MkNonEmpty t ts)]

||| A non-linear position over its walked input: the position, the input's blocks and rules, then its own rule.
nonLinear : NodeId -> Polarity -> Walk -> List NodeRule -> List Gap -> Walk
nonLinear n p input rule gaps =
  MkWalk [(n, p)] (position n p) (inputBlock n input) (input.rules ++ rule) (input.gaps ++ gaps)

||| A sum's rule: an exact sum adds and subtracts its delta; an inexact one (float addition depends on its order, so even
||| adding inserted rows to a stored sum need not equal summing the group again) recomputes its group.
additive : Polarity -> Exactness -> CarrierRule
additive _ Exact = GroupLinear
additive _ Inexact = RecomputeGroupValue

carrierRule : Polarity -> Carrier -> CarrierRule
carrierRule _ CountRows = GroupLinear
carrierRule p (Sum e) = additive p e
carrierRule p (Mean e) = additive p e
carrierRule Inserted (Least _) = MonoidForward
carrierRule _ (Least _) = ReseekExtremum
carrierRule Inserted (Greatest _) = MonoidForward
carrierRule _ (Greatest _) = ReseekExtremum

||| The bindings in force (and the enclosing recursions): each one's output polarity.
Env : Type
Env = List (NodeId, Polarity)

sharesBinding : NodeId -> NodeRule -> Bool
sharesBinding n (SharedDelta _ m) = m == n
sharesBinding _ _ = False

||| A distinct's rule: at a stored output with multiplicity, by it; everywhere else by a probe.
distinctRule : RootForm -> DistinctRule
distinctRule (StoredAs Multiplicity) = ByMultiplicity
distinctRule _ = ByProbe

mutual
  ||| How many times a shape reads the binding or recursion `n`.
  selfUses : NodeId -> OpShape -> Nat
  selfUses n (Use _ b _) = if b == n then 1 else 0
  selfUses _ (Leaf _ _ _ _) = 0
  selfUses n (Join _ _ inputs) = selfUsesList n inputs
  selfUses n (Union _ arms) = selfUsesList n arms
  selfUses n (Semi _ _ l r) = selfUses n l + selfUses n r
  selfUses n (Anti _ _ l r) = selfUses n l + selfUses n r
  selfUses n (Distinct _ _ input) = selfUses n input
  selfUses n (Aggregate _ _ _ input) = selfUses n input
  selfUses n (TopK _ _ _ input) = selfUses n input
  selfUses n (Recursive _ _ body) = selfUses n body
  selfUses n (Bind _ bound body) = selfUses n bound + selfUses n body
  selfUses n (Inline _ _ _ definition) = selfUses n definition

  selfUsesList : NodeId -> List OpShape -> Nat
  selfUsesList _ [] = 0
  selfUsesList n (x :: xs) = selfUses n x + selfUsesList n xs

mutual
  ||| Walk one block. `root` is how the node's output is held: the definition's own for the root and what a binding's
  ||| body passes through, `NotStored` below any operator.
  walk : Effects -> Env -> RootForm -> OpShape -> Walk
  walk effects _ _ (Leaf n src reads fixed) =
    let p = leafPolarity effects src reads fixed in MkWalk [(n, p)] (position n p) [] [] []
  walk effects env _ (Join _ _ inputs) = walkProduct effects env inputs
  walk effects env _ (Union n arms) = walkArms effects env n 0 arms
  walk effects env _ (Semi _ _ left right) =
    product (walk effects env NotStored left) (walk effects env NotStored right)
  walk effects env _ (Anti n _ left right) =
    let l = walk effects env NotStored left
        both = product l (walk effects env NotStored right)
        rightTerms = map (asSemi n) (drop (length l.terms) both.terms)
    in { terms := l.terms ++ rightTerms } both
  walk effects env root (Distinct n _ input) =
    let w = walk effects env NotStored input
        p = walkPolarity w
    in case p of
         Unchanged => nonLinear n Unchanged w [] []
         _ => nonLinear n p w [DistinctBy n (distinctRule root)] []
  walk effects env _ (Aggregate n _ carriers input) =
    let w = walk effects env NotStored input
        p = walkPolarity w
    in case p of
         Unchanged => nonLinear n Unchanged w [] []
         -- A changed group's row changes: −old, +new.
         _ => nonLinear n Both w [AggregateBy n p (map (carrierRule p) carriers)] []
  walk effects env _ (TopK n _ _ input) =
    let w = walk effects env NotStored input
    in case walkPolarity w of
         Unchanged => nonLinear n Unchanged w [] []
         _ => nonLinear n Both w [RecomputeGroups n] []
  walk effects env _ (Recursive n _ body) =
    -- First with the recursion unchanged: if its other inputs do not change it, it is unchanged. Otherwise the body
    -- is walked again reading the recursion as gaining rows: semi-naive evaluation holds only where the body then
    -- still only gains rows (an aggregate or an antijoin over the recursion, or a deletion below it, does not).
    -- A changed recursion reading itself more than once has no WITH RECURSIVE form (one recursive reference).
    let seed = walk effects ((n, Unchanged) :: env) NotStored body
        linear = selfUses n body <= 1
    in case (walkPolarity seed, linear) of
         (Unchanged, _) => nonLinear n Unchanged seed [] []
         (_, False) => nonLinear n Both seed [] [RecursionNotLinear n]
         (Inserted, True) =>
           let w = walk effects ((n, Inserted) :: env) NotStored body in
           case walkPolarity w of
             Inserted => nonLinear n Inserted w [SemiNaive n] []
             _ => nonLinear n Both w [] [RecursionLosesRows n]
         _ => nonLinear n Both seed [] [RecursionLosesRows n]
  walk effects env root (Bind n bound body) =
    -- The binding's own delta is part of the body's only where a use of it changed.
    let b = walk effects env NotStored bound
        w = walk effects ((n, walkPolarity b) :: env) root body
    in if any (sharesBinding n) w.rules
         then MkWalk w.positions w.terms (inputBlock n b ++ w.blocks) (b.rules ++ w.rules) (b.gaps ++ w.gaps)
         else w
  walk effects env _ (Inline _ _ _ definition) = walk effects env NotStored definition
  walk _ env _ (Use n binding _) =
    let p = polarityAt env binding in
    MkWalk [(n, p)] (position n p) [] (sharedRule p) []
    where
      sharedRule : Polarity -> List NodeRule
      sharedRule Unchanged = []
      sharedRule _ = [SharedDelta n binding]

  walkProduct : Effects -> Env -> List OpShape -> Walk
  walkProduct _ _ [] = emptyWalk
  walkProduct effects env (s :: ss) = product (walk effects env NotStored s) (walkProduct effects env ss)

  ||| Each arm's terms keep only their arm; the union's positions are all its arms' (an enclosing product reads them
  ||| old after a later input's change).
  walkArms : Effects -> Env -> NodeId -> Nat -> List OpShape -> Walk
  walkArms _ _ _ _ [] = emptyWalk
  walkArms effects env n i (a :: as) =
    let w = walk effects env NotStored a
        rest = walkArms effects env n (S i) as
    in MkWalk (w.positions ++ rest.positions)
              (map (withEdit (KeepArm n i)) w.terms ++ rest.terms)
              (w.blocks ++ rest.blocks) (w.rules ++ rest.rules) (w.gaps ++ rest.gaps)

outcomeOf : Walk -> DeltaOutcome
outcomeOf w = case w.gaps of
  (g :: gs) => NotIncremental (MkNonEmpty g gs)
  [] => case (w.terms, walkPolarity w) of
    ([], _) => Unaffected
    (_, Unchanged) => Unaffected
    (t :: ts, Inserted) => Incremental (MkDelta InsertsOnly (MkNonEmpty t ts) w.blocks w.rules)
    (t :: ts, Deleted) => Incremental (MkDelta DeletesOnly (MkNonEmpty t ts) w.blocks w.rules)
    (t :: ts, Both) => Incremental (MkDelta InsertsAndDeletes (MkNonEmpty t ts) w.blocks w.rules)

||| The delta of a definition in a program whose effects are given, its output held as `root`.
export
deltaOf : RootForm -> Effects -> OpShape -> DeltaOutcome
deltaOf root effects shape = outcomeOf (walk effects [] root shape)

------------------------------------------------------------------------------------------------------------------------
-- Denial constraints: the delta of the violation query
------------------------------------------------------------------------------------------------------------------------

||| A denial constraint's check in one program.
public export
data ViolationDelta : Type where
  ||| No term can add a violation, and the old state has none: nothing to check (an implied constraint).
  ImpliedByPolarity : ViolationDelta
  ||| The violation query's shape and delta; the check is that the delta's consolidated rows of positive weight are
  ||| none.
  CheckDelta : OpShape -> Delta -> ViolationDelta
  ||| No incremental form: the check reads the whole violation query.
  CheckWhole : OpShape -> NonEmpty Gap -> ViolationDelta

termMayInsert : List (NodeId, Polarity) -> DeltaTerm -> Bool
termMayInsert ps t = mayInsert (signed t.sign (polarityAt ps t.at))

||| A violation query's new violations: the rows of positive weight in its consolidated delta. Where no term can add a
||| row the program cannot add a violation; otherwise every term is kept, the negative ones cancelling.
export
violationDelta : Effects -> OpShape -> ViolationDelta
violationDelta effects shape =
  let w = walk effects [] NotStored shape in
  case outcomeOf w of
    Unaffected => ImpliedByPolarity
    NotIncremental gs => CheckWhole shape gs
    Incremental d => if any (termMayInsert w.positions) (neToList d.root) then CheckDelta shape d else ImpliedByPolarity


------------------------------------------------------------------------------------------------------------------------
-- Containments: an inclusion dependency read as its denial
------------------------------------------------------------------------------------------------------------------------

||| The leaf a containment's violation query reads its child at.
export
containmentChild : NodeId
containmentChild = 1

||| The leaf a containment's violation query reads its parent at.
export
containmentParent : NodeId
containmentParent = 2

||| The distinct a containment's violation query reads its parent's paired columns through, where they hold no key of it.
export
containmentParentValues : NodeId
containmentParentValues = 3

-- Whether some key of a relation lies within the columns: then each value of them is one row's.
keyWithin : NonEmpty (NonEmpty Col) -> List Col -> Bool
keyWithin keys cols = any (\k => all (\c => elem c cols) (neToList k)) (neToList keys)

-- Each element with its index.
numbered : List a -> List (Nat, a)
numbered = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

||| Which rows of a containment's side it names: every one, or those its selection picks, by the columns the selection
||| reads. A write of a selected column moves a row into or out of the side, so it changes the side as an insert and a
||| delete do; and every probe of the side states the selection.
public export
data SideSelection : Type where
  Unselected : SideSelection
  SelectedOn : (cols : NonEmpty Col) -> SideSelection

selectedCols : SideSelection -> List Col
selectedCols Unselected = []
selectedCols (SelectedOn cs) = neToList cs

||| The rule for an inclusion child[cs] ⊆ parent[ps] over stored sides, as its violation query child ▷ parent: the child at
||| `containmentChild` reading its paired columns, the parent at `containmentParent` reading its, each pair equal, each
||| side's leaf fixed by its selection's columns (a write of one moves rows in or out of the side). Where
||| the parent's paired columns hold none of its keys, many parent rows may hold one value, so the antijoin's right is
||| their distinct values (`containmentParentValues`, column j the j-th pair's): a parent row leaving changes it only
||| where no other row still holds its value. A write of any other column changes neither leaf.
export
inclusionViolation : (child : QualName) -> (childKeys : NonEmpty (NonEmpty Col)) -> (childRows : SideSelection)
                  -> (parent : QualName) -> (parentKeys : NonEmpty (NonEmpty Col)) -> (parentRows : SideSelection)
                  -> (pairs : NonEmpty (Col, Col)) -> OpShape
inclusionViolation c ck cs p pk psel pairs =
  let ps = neToList pairs
      parentLeaf = Leaf containmentParent (Table p pk) (map snd ps) (selectedCols psel)
      childLeaf = Leaf containmentChild (Table c ck) (map fst ps) (selectedCols cs)
  in if keyWithin pk (map snd ps)
       then Anti 0 (map (\(a, b) => [MkColRef containmentChild a, MkColRef containmentParent b]) ps) childLeaf parentLeaf
       else Anti 0 (map (\(j, (a, _)) => [MkColRef containmentChild a, MkColRef containmentParentValues j]) (numbered ps))
              childLeaf
              (Distinct containmentParentValues (map (\(j, (_, b)) => (j, [MkColRef containmentParent b])) (numbered ps))
                 parentLeaf)

-- A side's selection as the delta reads it: its leaf fixed by the columns the selection reads.
sideSelection : SideRows s r -> SideSelection
sideSelection rows = case sideReads rows of
  (c :: cs) => SelectedOn (MkNonEmpty c cs)
  [] => Unselected

||| The refusal of a containment whose side is rule-defined, until its violation query reads the side's checked
||| definition (`Delta.FromRel.shapeOfRel`) in place of a stored leaf: never approximated by a table.
export
ruleDefinedSideConstruct : String
ruleDefinedSideConstruct =
  "an inclusion dependency whose side is a rule-defined relation (its violation delta over the definition)"

||| A checked containment's violation query: its sides, keys, selections and pairs read off the one checked value, in
||| its relations' heading positions (`Logical.Containment`). A rule-defined side is refused at the constraint's node.
export
containmentViolation : Containment s -> Outcome OpShape
containmentViolation k = case containmentObligation k of
  ProbeDelta => Refused (MkNonEmpty (MkRefusal (InDescription (declAt (containmentPath k)))
                                                (NotImplemented ruleDefinedSideConstruct)) [])
  _ => Done (inclusionViolation (declName (containmentChild k)) (keyPositions (containmentChild k))
                                (sideSelection (containmentChildRows k))
                                (declName (containmentParent k)) (keyPositions (containmentParent k))
                                (sideSelection (containmentParentRows k)) (pairedPositions k))

||| A probe a containment's check runs at commit, one per term of its violation delta that can add a violation.
public export
data ContainmentProbe : Type where
  ||| Each child row that arrived (inserted, or its paired columns updated): a parent row holds its paired values.
  SeekParentOfArrivals : ContainmentProbe
  ||| Each parent value that left (its last row deleted, or its paired columns updated): every child row holding it is
  ||| still held by a parent row.
  SeekChildrenOfLeavers : ContainmentProbe

export
Eq ContainmentProbe where
  SeekParentOfArrivals == SeekParentOfArrivals = True
  SeekChildrenOfLeavers == SeekChildrenOfLeavers = True
  _ == _ = False

||| The probes a program's check of a containment runs: its violation delta's terms that can add a violation, a term at
||| the child seeking the parent, one on the antijoin's right (read as a semijoin, negated) seeking the children. A
||| program writing neither side's paired columns, or only removing child rows or adding parent rows, runs none. The
||| violation query has no recursion, so its delta has no gap: the whole check (both probes) is never taken.
export
containmentProbes : Effects -> OpShape -> List ContainmentProbe
containmentProbes effects shape =
  let w = walk effects [] NotStored shape in
  case outcomeOf w of
    Unaffected => []
    NotIncremental _ => [SeekParentOfArrivals, SeekChildrenOfLeavers]
    Incremental d =>
      let adding = filter (termMayInsert w.positions) (neToList d.root) in
      (if any (\t => t.at == containmentChild) adding then [SeekParentOfArrivals] else [])
        ++ (if any (\t => t.at /= containmentChild) adding then [SeekChildrenOfLeavers] else [])
