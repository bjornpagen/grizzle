||| The optimizer's simplification rules: selection constants and duplicates, emptiness, and dead lets (architecture
||| v6 section 2.1 "Optimizer"; main's rules for constant predicates, emptiness and the duplicate conjuncts its
||| equality pass merged, lower/optimize/simplify at 79640e5b). Each rule is a total function from a term to its
||| `Contract`, the one authority for its result (`Opt.Rules.Contraction`).
|||
||| Discarding: a rule that drops a subterm's evaluation holds the proof that it is total (`Opt.Rewrite.RaiseSafe`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines where the grade is `MayRaise`.
|||
||| The empty relation of a heading has one form, `emptyOf`: a region over one constant atom of no row, no
||| selection, the identity head. Every rule that yields emptiness yields that form, and `isEmpty` recognises any
||| region holding an atom of no row, so emptiness propagates up through the rules below.
|||
||| Measure (pass `Simplify`, `Opt.Passes`): two per node, one per atom, two per conjunct, one per region that reads a
||| correlation row. Every rule here lowers it: the empty form weighs 3 (one node, one atom, no correlation), every
||| region it replaces at least 4; no rule makes a region read a correlation row it did not.
module Grizzle.Opt.Rules.Simplify

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Data.Nat
import Data.Vect
import Control.Relation
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
-- The empty relation


||| Whether an atom holds no row: a constant atom of no row.
atomEmpty : Atom {r} renv cenv h -> Bool
atomEmpty (AtomValues _ []) = True
atomEmpty _                 = False

||| Whether some atom of a region holds no row.
atomsHaveEmpty : Atoms {r} renv cenv out -> Bool
atomsHaveEmpty AtomsNil           = False
atomsHaveEmpty (AtomsSnoc rest a) = atomEmpty a || atomsHaveEmpty rest
atomsHaveEmpty (AtomsBuiltin rest _ hd) = atomsHaveEmpty rest

||| Whether a term is empty by its form: a region with an atom of no row. (A region's rows are a subset of the
||| product of its atoms, so one empty atom empties it.)
export
isEmpty : Rel {r} renv cenv h -> Bool
isEmpty (Join _ atoms _ _ _ _) = atomsHaveEmpty atoms
isEmpty _                      = False

||| Whether a region is already the one empty form, so the emptiness rules leave it alone: one atom of no row, no
||| selection, and no correlation row read (a head reading one would keep a stale correlation in the mask, which blocks
||| decorrelating the dependent join above it).
isEmptyForm : Rel {r} renv cenv h -> Bool
isEmptyForm (Join _ (AtomsSnoc AtomsNil (AtomValues _ [])) [] _ _ m) = maskIsEmpty m.mask
isEmptyForm _                                                       = False

||| The term replaced by the empty relation of its heading, where it is total (an error emptying it would drop).
toEmpty : {0 renv, cenv : List (Heading r)} -> {0 rl : RuleOf p} -> (q : Rel {r} renv cenv h) -> Contract rl q
toEmpty q = case graded (relGrade q) of
  IsTotal isTot => case headingOfRel q of
    MkHeadingOf hd => Contractum (emptyOf {renv} {cenv} hd) (RedexTotal isTot) Emptied EmptiedKeys EmptiedLinks
  MayRaises => NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Proof-carrying filters

||| A list after a filter: nothing dropped (the list itself, nothing rebuilt), or shrunk, the kept elements in their
||| order with the proof that at least one went (the drop a rule's measure reads).
public export
data Filtered : {0 elem : Type} -> List elem -> Type where
  NoneDropped : {0 elem : Type} -> {0 xs : List elem} -> Filtered xs
  SomeDropped : {0 elem : Type} -> {0 xs : List elem} -> (kept : List elem)
             -> (0 shorter : LT (Prelude.List.length kept) (Prelude.List.length xs)) -> Filtered xs

||| `x` kept ahead of a filtered tail.
export
keepHead : (x : a) -> Filtered xs -> Filtered (x :: xs)
keepHead _ NoneDropped      = NoneDropped
keepHead x (SomeDropped kept lt) = SomeDropped (x :: kept) (LTESucc lt)

||| `x` dropped ahead of a filtered tail.
export
dropHead : {xs : List a} -> Filtered xs -> Filtered (x :: xs)
dropHead NoneDropped      = SomeDropped xs (reflexive {rel = LTE})
dropHead (SomeDropped kept lt) = SomeDropped kept (lteSuccRight lt)

||| The elements `keep` holds of, in their order, in one pass.
export
filterKept : (a -> Bool) -> (xs : List a) -> Filtered xs
filterKept _ [] = NoneDropped
filterKept keep (x :: xs) = if keep x then keepHead x (filterKept keep xs) else dropHead (filterKept keep xs)

--------------------------------------------------------------------------------------------------------------------
-- Selection

isConst : Bool -> Expr {r} ctx TyBool -> Bool
isConst b e = case exprConst e of
  Found v => v == b
  Missing => False

||| Whether row `n` of a region's row context is an atom whose every column is never NULL: a table's row (every column
||| NOT NULL, Ddl's one column form), a rows parameter's (its prologue refuses a NULL element, 22023) or the rows a write
||| added (a table's), or a VALUES row (literals; no literal is NULL). A let, a derived relation, a call, a set-returning
||| builtin, a nested read's parent rows and a correlation row are not judged: their columns are terms of a head a
||| declared function may compute.
neverNull : Atoms {r} renv cenv out -> Nat -> Bool
neverNull AtomsNil _ = False
neverNull (AtomsSnoc _ (AtomRel _)) Z = True
neverNull (AtomsSnoc _ (AtomRows (RowsOfParam _) _)) Z = True
neverNull (AtomsSnoc _ (AtomRows (RowsAdded _) _)) Z = True
neverNull (AtomsSnoc _ (AtomValues _ _)) Z = True
neverNull (AtomsSnoc _ _) Z = False
neverNull (AtomsSnoc rest _) (S k) = neverNull rest k
neverNull (AtomsBuiltin _ _ _) Z = False
neverNull (AtomsBuiltin rest _ _) (S k) = neverNull rest k

||| Whether a conjunct holds in every row of a region over `atoms`: the literal true, or a literal, or a column of an
||| atom no column of which is NULL (`neverNull`), equated with itself. Sound only because such a column is never NULL:
||| `x = x` over a NULL is NULL, which a filter reads as false, so a column of any other row is not judged; and its two
||| operands are a column or a literal alone, so no aggregate, call or other term (grizzle has no scalar subquery) reaches
||| it, and reading one column or literal twice raises nothing. A merge of two reads of one row (SelfJoinCollapse) or a
||| constant row read through its terms (ConstantRow) leaves such an equality.
holdsAlways : Atoms {r} renv cenv out -> Expr {r} out TyBool -> Bool
holdsAlways atoms e = isConst True e || case equalityRead e of
  EqualityOf a b => exprEq a b && plain a
  NotAnEquality => False
  where
    plain : Expr out t -> Bool
    plain (ECol row _) = neverNull atoms (rowPos row)
    plain (ELit _ _) = True
    plain _ = False

||| SelectTrue: a region's selection without its conjuncts that hold in every row (`holdsAlways`). Measure: one
||| conjunct fewer at least.
export
selectTrue : (q : Rel {r} renv cenv h) -> Contract SelectTrue q
selectTrue (Join hd atoms sel p sb _) = case filterKept (not . holdsAlways atoms) sel of
  NoneDropped   => NoRedex
  SomeDropped kept _ => Contractum (mkJoin hd atoms kept p sb) DropsAlwaysTrue
                        (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
selectTrue _ = NoRedex

||| SelectFalse: a region one of whose conjuncts is the literal false holds no row. It drops the region's other
||| evaluations: its scalars are total (assumed), and it declines where an atom may call (`toEmpty`). Measure: the
||| region's atoms and conjuncts become the empty form's one atom and none.
export
selectFalse : (q : Rel {r} renv cenv h) -> Contract SelectFalse q
selectFalse (Join hd atoms sel p sb m) =
  if any (isConst False) sel then toEmpty (Join hd atoms sel p sb m) else NoRedex
selectFalse _ = NoRedex

||| The conjuncts with each value kept once, first occurrence first, by the one interner of the one equality
||| (`Logical.Expr.ExprValues`: two terms get one token exactly when `exprEq`): O(n log n) for n conjuncts.
dedupe : (cs : List (Expr {r} ctx TyBool)) -> Filtered cs
dedupe = go emptyValues emptyMap
  where
    go : ExprValues {r} ctx -> TotalMap ExprToken () -> (cs : List (Expr ctx TyBool)) -> Filtered cs
    go _ _ [] = NoneDropped
    go vs seen (c :: cs) =
      let (t, vs') = internExpr c vs in
      if memberMap t seen then dropHead (go vs' seen cs) else keepHead c (go vs' (insertMap t () seen) cs)

||| SelectDuplicate: a region's selection with each conjunct once. Measure: one conjunct fewer at least.
export
selectDuplicate : (q : Rel {r} renv cenv h) -> Contract SelectDuplicate q
selectDuplicate (Join hd atoms sel p sb _) = case dedupe sel of
  NoneDropped   => NoRedex
  SomeDropped kept _ => Contractum (mkJoin hd atoms kept p sb) DropsDuplicate
                        (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
selectDuplicate _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Emptiness

||| EmptyRegion: a region with an atom of no row, not yet in the empty form, is the empty form, where no other atom may
||| call. Measure: at least one atom or conjunct fewer (a region in the empty form is left alone).
export
emptyRegion : (q : Rel {r} renv cenv h) -> Contract EmptyRegion q
emptyRegion q =
  if isEmpty q && not (isEmptyForm q) then toEmpty q else NoRedex

||| A region's atoms with every one-row constant atom taken out, or that it has none (nothing rebuilt): the new row
||| context, the atoms left, and the substitution reading each taken atom's row as its literals (`literalRow`) and
||| keeping the other rows.
data Detach : (renv : List (Heading r)) -> (cenv : List (Heading r)) -> (out : List (Heading r)) -> Type where
  NoConstantRow : Detach {r} renv cenv out
  DetachedSome  : (0 newOut : List (Heading r)) -> Atoms {r} renv cenv newOut -> Subst out newOut -> Detach renv cenv out

||| The substitution keeping every row of a region's row context.
keepAll : Atoms {r} renv cenv out -> Subst out out
keepAll AtomsNil           = SubstThin ThinId
keepAll (AtomsSnoc rest _) = SubstKeep (keepAll rest)
keepAll (AtomsBuiltin rest _ hd) = SubstKeep (keepAll rest)

detachConstants : Atoms {r} renv cenv out -> Detach renv cenv out
detachConstants AtomsNil = NoConstantRow
detachConstants (AtomsSnoc rest a) = case a of
  AtomValues vh [row] => case detachConstants rest of
    NoConstantRow         => DetachedSome _ rest (SubstRow (literalRow {fs = attributes vh} row) (keepAll rest))
    DetachedSome o atoms s => DetachedSome o atoms (SubstRow (literalRow {fs = attributes vh} row) s)
  _ => case detachConstants rest of
    NoConstantRow          => NoConstantRow
    DetachedSome o atoms s => DetachedSome _ (AtomsSnoc atoms a) (SubstKeep s)
detachConstants (AtomsBuiltin rest b hd) = case detachConstants rest of
  NoConstantRow          => NoConstantRow
  DetachedSome o atoms s => DetachedSome _ (AtomsBuiltin atoms (substBuiltin s b) hd) (SubstKeep s)

||| ConstantRow: a one-row constant atom of a region is that row: every binding of the region takes it, so the region
||| without the atom, reading its columns as the row's literals, has the same bindings one for one (bags kept). Measure:
||| at least one atom fewer.
export
constantRow : (q : Rel {r} renv cenv h) -> Contract ConstantRow q
constantRow (Join hd atoms sel p sb _) = case detachConstants atoms of
  NoConstantRow             => NoRedex
  DetachedSome _ atoms' s => entailing (mkJoin hd atoms' (substList s sel) (substProj s p) sb) ReadsConstantRow (SameRows Refl)
constantRow _ = NoRedex

||| Projecting a sum cell's arm fields directly via `ESumField`, in the arm heading's attribute order.
sumFieldsProj : {0 ctx : List (Heading r)} -> {0 cellTy : ScalarTy r}
             -> Expr {r} ctx cellTy -> Name -> (fs : List (Attribute r)) -> Lookup (Proj {r} ctx fs)
sumFieldsProj _ _ [] = Found ProjNil
sumFieldsProj cell tagName (f :: fs) = case (mkName (attrNameText (attributeName f)), sumFieldsProj cell tagName fs) of
  (IsName fn, Found rest) => Found (ProjCons (ESumField cell tagName fn (attributeTy f)) rest)
  _ => Missing

||| A region's atoms with every total `BSumArm` builtin taken out, or that it has none (nothing rebuilt): the new row
||| context, the atoms left, the substitution reading each taken sum-arm row as `ESumField` projections over its cell
||| and keeping the other rows, and the tag-equality guards `ESumTag(cell) = tagLit` for each taken sum-arm.
data DetachSum : (renv : List (Heading r)) -> (cenv : List (Heading r)) -> (out : List (Heading r)) -> Type where
  NoSumArm       : DetachSum {r} renv cenv out
  DetachedSumArm : (0 newOut : List (Heading r)) -> Atoms {r} renv cenv newOut -> Subst out newOut
                -> List (Expr {r} newOut TyBool) -> DetachSum renv cenv out

tryDetachSum : {0 renv, cenv, mid, newMid : List (Heading r)} -> {0 cellTy : ScalarTy r}
            -> Atoms {r} renv cenv newMid -> Subst mid newMid -> List (Expr {r} newMid TyBool)
            -> Expr {r} newMid cellTy -> (tagTy : ScalarTy r) -> (tagLit : Literal) -> (tag : String) -> (fields : Heading r)
            -> DetachSum renv cenv (fields :: mid)
tryDetachSum atoms' s' guards' cell' tagTy tagLit tag fields =
  case (graded (exprGrade cell'), mkName tag) of
    (IsTotal _, IsName tagName) => case sumFieldsProj cell' tagName (attributes fields) of
      Found proj =>
        let guard = EApply (FnCompare CmpEq tagTy) (ArgCons (ESumTag tagTy cell') (ArgCons (ELit tagTy tagLit) ArgNil)) in
        DetachedSumArm newMid atoms' (SubstRow proj s') (guards' ++ [guard])
      Missing => NoSumArm
    _ => NoSumArm

detachSumArms : Atoms {r} renv cenv out -> DetachSum renv cenv out
detachSumArms AtomsNil = NoSumArm
detachSumArms (AtomsSnoc rest a) = case detachSumArms rest of
  NoSumArm => NoSumArm
  DetachedSumArm _ atoms s guards => DetachedSumArm _ (AtomsSnoc atoms a) (SubstKeep s) (thinList (Drop ThinId) guards)
detachSumArms (AtomsBuiltin rest b@(BSumArm cellTy cell tagTy tagLit tag fields) Refl) =
  case detachSumArms rest of
    NoSumArm => tryDetachSum rest (keepAll rest) [] cell tagTy tagLit tag fields
    DetachedSumArm _ atoms s guards =>
      case tryDetachSum atoms s guards (substExpr s cell) tagTy tagLit tag fields of
        NoSumArm => DetachedSumArm _ (AtomsBuiltin atoms (substBuiltin s b) Refl) (SubstKeep s) (thinList (Drop ThinId) guards)
        detached => detached
detachSumArms (AtomsBuiltin rest b hd) = case detachSumArms rest of
  NoSumArm => NoSumArm
  DetachedSumArm _ atoms s guards => DetachedSumArm _ (AtomsBuiltin atoms (substBuiltin s b) hd) (SubstKeep s) (thinList (Drop ThinId) guards)

||| SumArmCell: a total `BSumArm` builtin of a region yields one row of the arm's fields where `sumTag(cell) = tag` and
||| none otherwise, so dropping the builtin, guarding with `ESumTag(cell) = tagLit`, and reading its attributes as
||| `ESumField(cell, tag, field)` keeps exact bindings (bags kept) and exposes sum-arm predicates to closure and index
||| planning. Measure: each detached `BSumArm` drops 3 and adds one conjunct (+2).
export
sumArmCell : (q : Rel {r} renv cenv h) -> Contract SumArmCell q
sumArmCell (Join hd atoms sel p sb _) = case detachSumArms atoms of
  NoSumArm => NoRedex
  DetachedSumArm _ atoms' s guards =>
    entailing (mkJoin hd atoms' (guards ++ substList s sel) (substProj s p) sb) ReadsSumArm (SameRows Refl)
sumArmCell _ = NoRedex

||| A lone arm read as the union it was the only non-empty arm of: the union is a set, so the arm as it is where it is
||| a set, or with a set head where it is a bag-headed region (distinct of a projection is the set-headed projection);
||| or it stays a bag no form here makes a set.
data SetForm : Rel {r} renv cenv h -> Type where
  AsSet      : {0 renv, cenv : List (Heading r)} -> {0 h : (Heading r)} -> {0 t : Rel {r} renv cenv h} -> (x : Rel renv cenv h)
            -> (0 isSet : rowsOf x = SetHead) -> SetForm t
  RemainsBag : {0 renv, cenv : List (Heading r)} -> {0 h : (Heading r)} -> {0 t : Rel {r} renv cenv h} -> SetForm t

asSet : (t : Rel {r} renv cenv h) -> SetForm t
asSet (Join hd atoms sel p BagHead _) = AsSet (mkJoin hd atoms sel p SetHead) Refl
asSet t with (rowsOf t) proof isSet
  _ | SetHead = AsSet t isSet
  _ | BagHead = RemainsBag

||| A union's arms with every empty, total arm dropped: none dropped, or the arms kept with the proof that each dropped
||| one is total.
data ArmsDrop : List (Rel {r} renv cenv h) -> Type where
  NoArmDropped : ArmsDrop {r} xs
  ArmsDropped  : (kept : List (Rel {r} renv cenv h)) -> (0 dropped : DroppedTotal xs kept) -> ArmsDrop xs

0 allKept : (xs : List (Rel renv cenv h)) -> DroppedTotal xs xs
allKept []        = NoneLeft
allKept (x :: xs) = KeptArm (allKept xs)

dropEmptyArms : (xs : List (Rel {r} renv cenv h)) -> ArmsDrop xs
dropEmptyArms [] = NoArmDropped
dropEmptyArms (x :: xs) =
  let kept = \rest : ArmsDrop xs => case rest of
               NoArmDropped     => NoArmDropped
               ArmsDropped ks d => ArmsDropped (x :: ks) (KeptArm d) in
  if not (isEmpty x) then kept (dropEmptyArms xs)
  else case graded (relGrade x) of
    MayRaises     => kept (dropEmptyArms xs)
    IsTotal isTot => case dropEmptyArms xs of
      NoArmDropped     => ArmsDropped xs (DroppedArm isTot (allKept xs))
      ArmsDropped ks d => ArmsDropped ks (DroppedArm isTot d)

||| EmptyArm: a union's empty arms that are total are dropped; one arm left is that arm read as a set (the union is a
||| set union); none left is the empty form. Measure: at least one arm, a node, fewer.
export
emptyArm : (q : Rel {r} renv cenv h) -> Contract EmptyArm q
emptyArm (FacetUnion a b rest m) = case dropEmptyArms (a :: b :: rest) of
  NoArmDropped              => NoRedex
  ArmsDropped [] _          => toEmpty (FacetUnion a b rest m)
  ArmsDropped [x] d         => case asSet x of
    AsSet x' isSet => linked x' (DropsTotalArms d) (SameRows isSet) (SetKeeps isSet Refl)
    RemainsBag => NoRedex
  ArmsDropped (x :: y :: z) d => linked (mkFacetUnion x y z) (DropsTotalArms d) (SameRows Refl) (SameKeys Refl)
emptyArm _ = NoRedex

||| EmptyDependentJoin: over an empty left side every dependent join is empty; over an empty right side an inner join,
||| a semijoin and an exactly-one join pair no row, so they are empty, and an antijoin is its left side. The side that
||| goes may not raise (`toEmpty` for an emptied join; the right side for an antijoin). Measure: the join and a side
||| go.
export
emptyDependentJoin : (q : Rel {r} renv cenv h) -> Contract EmptyDependentJoin q
emptyDependentJoin (DJoin k left right out m) =
  if isEmpty left then toEmpty (DJoin k left right out m)
  else if not (isEmpty right) then NoRedex
  else case out of
    SemiOut      => toEmpty (DJoin k left right out m)
    InnerOut _ _ => toEmpty (DJoin k left right out m)
    -- a mark keeps each left row: an empty right side marks it false
    MarkOut _ _  => NoRedex
    AntiOut      => case graded (relGrade right) of
      IsTotal isTot => Contractum left (AntiRightTotal isTot) (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
      MayRaises     => NoRedex
emptyDependentJoin _ = NoRedex

||| A grouping term, its type erased (what reads it needs none).
public export
data GroupKeyTerm : List (Heading r) -> Type where
  MkGroupKeyTerm : Expr {r} ctx tp -> GroupKeyTerm ctx

||| An aggregation's grouping terms: none (a scalar aggregation, one row even over no input), or at least one (a keyed
||| aggregation, a row per group).
public export
data GroupingKeys : List (Heading r) -> Type where
  NoGroupKeys  : GroupingKeys {r} ctx
  HasGroupKeys : NonEmpty (GroupKeyTerm {r} ctx) -> GroupingKeys ctx

||| A grouping's terms, in their order.
export
groupingKeys : Grouping {r} ctx fs -> GroupingKeys ctx
groupingKeys GroupNil = NoGroupKeys
groupingKeys (GroupKey e rest) = case groupingKeys rest of
  NoGroupKeys                    => HasGroupKeys (MkNonEmpty (MkGroupKeyTerm e) [])
  HasGroupKeys (MkNonEmpty k ks) => HasGroupKeys (MkNonEmpty (MkGroupKeyTerm e) (k :: ks))
groupingKeys (GroupAgg _ _ _ rest) = groupingKeys rest

||| EmptyInput: an aggregation with a grouping term over an empty input has no group, and an order and limit over an
||| empty input keeps no row. Measure: the node and its input become the empty form.
export
emptyInput : (q : Rel {r} renv cenv h) -> Contract EmptyInput q
emptyInput (GroupBy hd input g m) = case groupingKeys g of
  NoGroupKeys    => NoRedex
  HasGroupKeys _ => if isEmpty input then toEmpty (GroupBy hd input g m) else NoRedex
emptyInput (OrderLimit input spec om) =
  if isEmpty input then toEmpty (OrderLimit input spec om) else NoRedex
emptyInput _ = NoRedex

||| EmptyBinding: a let bound to the empty relation, which may not raise: every read of it is an atom of no row
||| (`replaceLetAtom`), which `EmptyRegion` then empties. Measure: the let and its bound term go.
export
emptyBinding : (q : Rel {r} renv cenv h) -> Contract EmptyBinding q
emptyBinding (Let bound@(Join l (AtomsSnoc AtomsNil (AtomValues _ [])) _ _ _ _) body _) =
  case graded (relGrade bound) of
    IsTotal isTot => entailing (replaceLetAtom body (ClosedValues l [])) (EmptyBoundTotal isTot) (SameRows replaceLetAtomRows)
    MayRaises     => NoRedex
emptyBinding _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Lets

||| LetDead: a let its body never reads, whose bound term is total, is its body (`dropLet` moves the body out of the
||| binding's environment). Measure: the let and its bound term go.
export
letDead : (q : Rel {r} renv cenv h) -> Contract LetDead q
letDead (Let bound body m) = case graded (relGrade bound) of
    MayRaises => NoRedex
    IsTotal isTot => dropped isTot (dropLet body) Refl
  where
    dropped : (0 isTot : relGrade bound = Total) -> (d : DropLetR {r} renv cenv h) -> (0 _ : dropLet body = d)
           -> Contract LetDead (Let bound body m)
    dropped isTot (Dropped b) eq = entailing b (DeadBoundTotal isTot) (SameRows (dropLetRows eq))
    dropped _     ReadsLet    _  = NoRedex
letDead _ = NoRedex
