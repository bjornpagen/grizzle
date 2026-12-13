||| The optimizer's simplification rules: selection constants and duplicates, emptiness, and dead lets (architecture
||| v6 section 2.1 "Optimizer"; main's rules for constant predicates, emptiness and the duplicate conjuncts its
||| equality pass merged, lower/optimize/simplify at 79640e5b). Each rule is a function from a term to an `Attempt`; only
||| `Opt.Rewrite.applyRule` makes a certificate of one.
|||
||| The empty relation of a heading has one form, `emptyOf`: a match region over one constant atom of no row, no
||| selection, the identity head. Every rule that yields emptiness yields that form, and `isEmpty` recognises any
||| region holding an atom of no row, so emptiness propagates up through the rules below.
|||
||| Measure (pass `Simplify`, `Opt.Passes`): two per node, one per atom, two per conjunct, one per region that reads a
||| correlation row. Every rule here lowers it: the empty form weighs 3 (one node, one atom, no correlation), every
||| region it replaces at least 4; no rule makes a region read a correlation row it did not.
module Grizzle.Opt.Rules.Simplify

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
-- The empty relation

||| The empty relation of a heading: a match region over one constant atom of no row, with the identity head (a bag
||| head: no row to remove).
export
emptyOf : {0 renv, cenv : List Heading} -> (hd : Heading) -> Rel renv cenv hd
emptyOf hd = mkJoin hd (AtomsSnoc AtomsNil (AtomValues hd [])) [] (identityProj {ctx = cenv} hd) BagHead

||| Whether an atom holds no row: a constant atom of no row.
atomEmpty : Atom renv cenv h -> Bool
atomEmpty (AtomValues _ []) = True
atomEmpty _                 = False

||| Whether some atom of a region holds no row.
atomsHaveEmpty : Atoms renv cenv out -> Bool
atomsHaveEmpty AtomsNil           = False
atomsHaveEmpty (AtomsSnoc rest a) = atomEmpty a || atomsHaveEmpty rest

||| Whether a term is empty by its form: a match region with an atom of no row. (A region's rows are a subset of the
||| product of its atoms, so one empty atom empties it.)
export
isEmpty : Rel renv cenv h -> Bool
isEmpty (Join _ atoms _ _ _ _) = atomsHaveEmpty atoms
isEmpty _                      = False

||| Whether a region is already the one empty form, so the emptiness rules leave it alone: one atom of no row, no
||| selection, and no correlation row read (a head reading one would keep a stale correlation in the mask, which blocks
||| decorrelating the dependent join above it).
isEmptyForm : Rel renv cenv h -> Bool
isEmptyForm (Join _ (AtomsSnoc AtomsNil (AtomValues _ [])) [] _ _ m) = maskIsEmpty m
isEmptyForm _                                                       = False

||| A proposal to replace a term by the empty relation of its heading.
toEmpty : (0 pre : RulePrecond r) -> (q : Rel renv cenv h) -> Attempt r q
toEmpty pre q = case headingOfRel q of
  MkHeadingOf hd => Proposes (MkProposal (emptyOf hd) pre)

--------------------------------------------------------------------------------------------------------------------
-- Selection

||| How many conjuncts a filter dropped, with its proof that it dropped one; none where it dropped none.
data Dropped : Type where
  DroppedSome : (n : Nat) -> (0 some : (n > 0) = True) -> Dropped
  DroppedNone : Dropped

droppedOf : (before, after : Nat) -> Dropped
droppedOf before after = case checkBool (minus before after > 0) of
  IsTrue some => DroppedSome (minus before after) some
  IsFalse _   => DroppedNone

isConst : Bool -> Expr ctx TyBool -> Bool
isConst b e = case exprConst e of
  Found v => v == b
  Missing => False

||| SelectTrue: a region's selection without its conjuncts that are the literal true. Measure: one conjunct fewer at
||| least.
export
selectTrue : (q : Rel renv cenv h) -> Attempt SelectTrue q
selectTrue (Join hd atoms sel p sb _) =
  let kept = filter (not . isConst True) sel in
  case droppedOf (length sel) (length kept) of
    DroppedSome n some => Proposes (MkProposal (mkJoin hd atoms kept p sb) (TrueConjuncts n some))
    DroppedNone        => NotApplicable
selectTrue _ = NotApplicable

||| SelectFalse: a region one of whose conjuncts is the literal false holds no row. Dropping the region's other
||| evaluations raises nothing that would have been raised: every scalar function is total. Measure: the region's
||| atoms and conjuncts become the empty form's one atom and none.
export
selectFalse : (q : Rel renv cenv h) -> Attempt SelectFalse q
selectFalse (Join hd atoms sel p sb m) =
  if any (isConst False) sel then toEmpty FalseConjunct (Join hd atoms sel p sb m) else NotApplicable
selectFalse _ = NotApplicable

||| The conjuncts with each value kept once, first occurrence first, by the one interner of the one equality
||| (`Logical.Expr.ExprValues`: two terms get one token exactly when `exprEq`): O(n log n) for n conjuncts.
dedupe : List (Expr ctx TyBool) -> List (Expr ctx TyBool)
dedupe = go emptyValues emptyMap
  where
    go : ExprValues ctx -> TotalMap Nat () -> List (Expr ctx TyBool) -> List (Expr ctx TyBool)
    go _ _ [] = []
    go vs seen (c :: cs) =
      let (t, vs') = internExpr (MkAnyExpr TyBool c) vs in
      if memberMap t seen then go vs' seen cs else c :: go vs' (insertMap t () seen) cs

||| SelectDuplicate: a region's selection with each conjunct once. Measure: one conjunct fewer at least.
export
selectDuplicate : (q : Rel renv cenv h) -> Attempt SelectDuplicate q
selectDuplicate (Join hd atoms sel p sb _) =
  let kept = dedupe sel in
  case droppedOf (length sel) (length kept) of
    DroppedSome n some => Proposes (MkProposal (mkJoin hd atoms kept p sb) (DuplicateConjuncts n some))
    DroppedNone        => NotApplicable
selectDuplicate _ = NotApplicable

--------------------------------------------------------------------------------------------------------------------
-- Emptiness

||| EmptyRegion: a region with an atom of no row, not yet in the empty form, is the empty form. Measure: at least one
||| atom or conjunct fewer (a region in the empty form is left alone).
export
emptyRegion : (q : Rel renv cenv h) -> Attempt EmptyRegion q
emptyRegion q =
  if isEmpty q && not (isEmptyForm q) then toEmpty EmptyAtom q else NotApplicable

||| A region's atoms with every one-row constant atom taken out: the new row context, the atoms left, the substitution
||| reading each taken atom's row as its literals (`literalRow`) and keeping the other rows, and how many were taken.
record Detached (renv : List Heading) (cenv : List Heading) (out : List Heading) where
  constructor MkDetached
  0 newOut : List Heading
  atoms    : Atoms renv cenv newOut
  subst    : Subst out newOut
  taken    : Nat

detachConstants : Atoms renv cenv out -> Detached renv cenv out
detachConstants AtomsNil = MkDetached _ AtomsNil (SubstThin ThinId) 0
detachConstants (AtomsSnoc rest a) = case detachConstants rest of
  MkDetached o atoms s n => case a of
    AtomValues vh [row] => MkDetached o atoms (SubstRow (literalRow {fs = attributes vh} row) s) (S n)
    _                   => MkDetached _ (AtomsSnoc atoms a) (SubstKeep s) n

||| Whether a region has a one-row constant atom (checked before any atom is rebuilt).
hasConstantRow : Atoms renv cenv out -> Bool
hasConstantRow AtomsNil                         = False
hasConstantRow (AtomsSnoc _ (AtomValues _ [_])) = True
hasConstantRow (AtomsSnoc rest _)               = hasConstantRow rest

||| ConstantRow: a one-row constant atom of a region is that row: every binding of the region takes it, so the region
||| without the atom, reading its columns as the row's literals, has the same bindings one for one (bags kept). Measure:
||| at least one atom fewer.
export
constantRow : (q : Rel renv cenv h) -> Attempt ConstantRow q
constantRow (Join hd atoms sel p sb _) =
  if not (hasConstantRow atoms) then NotApplicable
  else case detachConstants atoms of
    MkDetached _ atoms' s (S k) =>
      Proposes (MkProposal (mkJoin hd atoms' (substList s sel) (substProj s p) sb) (OneRowAtoms (S k) Refl))
    MkDetached _ _ _ Z => Inconsistent "a one-row constant atom was found and none was taken"
constantRow _ = NotApplicable

||| Whether a term is a set by its form: a set-headed region, an aggregation, a union, a recursion, and an order and
||| limit, a let body or an existence test over a set.
isSetValued : Rel renv cenv h -> Bool
isSetValued (Join _ _ _ _ SetHead _)     = True
isSetValued (Join _ _ _ _ BagHead _)     = False
isSetValued (GroupBy _ _ _ _)            = True
isSetValued (FacetUnion _ _ _ _)         = True
isSetValued (Fix _ _ _)                  = True
isSetValued (OrderLimit _ input _ _ _)   = isSetValued input
isSetValued (Let _ body _)               = isSetValued body
isSetValued (DJoin DSemi left _ _ _)     = isSetValued left
isSetValued (DJoin DAnti left _ _ _)     = isSetValued left
isSetValued (DJoin _ _ _ _ _)            = False

||| A lone arm standing for the union it was the only non-empty arm of: the union is a set, so the arm as it is where
||| it is a set, or with a set head where it is a bag-headed region (distinct of a projection is the set-headed
||| projection); Missing for another bag.
asSet : Rel renv cenv h -> Lookup (Rel renv cenv h)
asSet r@(Join hd atoms sel p BagHead _) = Found (mkJoin hd atoms sel p SetHead)
asSet r = if isSetValued r then Found r else Missing

||| EmptyArm: a union's empty arms are dropped; one arm left is that arm read as a set (the union is a set union); none
||| left is the empty form. Measure: at least one arm, a node, fewer.
export
emptyArm : (q : Rel renv cenv h) -> Attempt EmptyArm q
emptyArm (FacetUnion a b rest m) =
  let arms = a :: b :: rest
      kept = filter (not . isEmpty) arms in
  if length kept == length arms then NotApplicable
  else case kept of
    []            => toEmpty (EmptyArms NoArmLeft) (FacetUnion a b rest m)
    [x]           => case asSet x of
      Found x' => Proposes (MkProposal x' (EmptyArms LoneArmAsSet))
      Missing  => NotApplicable
    (x :: y :: z) => Proposes (MkProposal (mkFacetUnion x y z) (EmptyArms ArmsRemain))
emptyArm _ = NotApplicable

||| EmptyDependentJoin: over an empty left side every dependent join is empty; over an empty right side an inner join
||| and a semijoin are empty and an antijoin is its left side. An exactly-one join's right side holds one row by the
||| builder's proof, so it is never empty, and the rule leaves it. Measure: the join and a side go.
export
emptyDependentJoin : (q : Rel renv cenv h) -> Attempt EmptyDependentJoin q
emptyDependentJoin (DJoin k left right out m) =
  if isEmpty left then toEmpty (EmptySideOf (LeftEmpty k)) (DJoin k left right out m)
  else if not (isEmpty right) then NotApplicable
  else case out of
    SemiOut      => toEmpty (EmptySideOf (RightEmptyOf DSemi)) (DJoin k left right out m)
    InnerOut _ _ => toEmpty (EmptySideOf (RightEmptyOf DInner)) (DJoin k left right out m)
    AntiOut      => Proposes (MkProposal left (EmptySideOf (RightEmptyOf DAnti)))
    OneOut _ _   => Inconsistent "an exactly-one dependent join over an empty right side"
emptyDependentJoin _ = NotApplicable

||| Whether a grouping has a grouping term (with none, an aggregation is one row even over no input).
hasKey : Grouping ctx fs -> Bool
hasKey GroupNil           = False
hasKey (GroupKey _ _)     = True
hasKey (GroupAgg _ _ gs)  = hasKey gs

||| EmptyInput: an aggregation with a grouping term over an empty input has no group, and an order and limit over an
||| empty input keeps no row. Measure: the node and its input become the empty form.
export
emptyInput : (q : Rel renv cenv h) -> Attempt EmptyInput q
emptyInput (GroupBy hd input g m) =
  if isEmpty input && hasKey g then toEmpty EmptyKeyedGroup (GroupBy hd input g m) else NotApplicable
emptyInput (OrderLimit md input o lim m) =
  if isEmpty input then toEmpty EmptyOrdered (OrderLimit md input o lim m) else NotApplicable
emptyInput _ = NotApplicable

||| EmptyBinding: a let bound to the empty relation: every read of it is an atom of no row (`replaceLetAtom`), which
||| `EmptyRegion` then empties. Measure: the let and its bound term go.
export
emptyBinding : (q : Rel renv cenv h) -> Attempt EmptyBinding q
emptyBinding (Let (Join l atoms sel p sb m) body _) =
  if isEmpty (Join l atoms sel p sb m)
    then Proposes (MkProposal (replaceLetAtom body (ClosedValues l [])) EmptyBound)
    else NotApplicable
emptyBinding _ = NotApplicable

--------------------------------------------------------------------------------------------------------------------
-- Lets

||| LetDead: a let its body never reads is its body (`dropLet` moves the body out of the binding's environment).
||| Measure: the let and its bound term go.
export
letDead : (q : Rel renv cenv h) -> Attempt LetDead q
letDead (Let _ body _) = case dropLet body of
  Dropped b => Proposes (MkProposal b UnreadBinding)
  ReadsLet  => NotApplicable
letDead _ = NotApplicable
