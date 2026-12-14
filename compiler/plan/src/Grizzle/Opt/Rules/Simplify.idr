||| The optimizer's simplification rules: selection constants and duplicates, emptiness, and dead lets (architecture
||| v6 section 2.1 "Optimizer"; main's rules for constant predicates, emptiness and the duplicate conjuncts its
||| equality pass merged, lower/optimize/simplify at 79640e5b). Each rule is a total function from a term to its
||| `Contract`, the one authority for its result (`Opt.Rules.Contraction`).
|||
||| Discarding: a rule that drops a subterm's evaluation requires that it may not raise (`mayRaise`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines.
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
import Control.Relation
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
-- What may raise

||| Whether an atom may raise when evaluated: a declared call (its totality is the function's, which the registry does
||| not state), or a let-bound relation (its binding is not in view here, so it counts as one that may).
atomMayRaise : Atom renv cenv h -> Bool
atomMayRaise (AtomRel _)      = False
atomMayRaise (AtomLet _ _)    = True
atomMayRaise (AtomRows _ _)   = False
atomMayRaise (AtomValues _ _) = False
atomMayRaise (AtomCall _ _ _) = True

atomsMayRaise : Atoms renv cenv out -> Bool
atomsMayRaise AtomsNil           = False
atomsMayRaise (AtomsSnoc rest a) = atomMayRaise a || atomsMayRaise rest

mutual
  ||| Whether a scalar term calls a declared function (`ECall`), whose totality the registry does not state. The
  ||| registry's own functions are assumed total (the header of `Opt.Rewrite`).
  export
  exprMayCall : Expr ctx tp -> Bool
  exprMayCall (ECol _ _)           = False
  exprMayCall (EParam _ _)         = False
  exprMayCall (EClaim _)           = False
  exprMayCall (ELit _ _)           = False
  exprMayCall ETransactionTime     = False
  exprMayCall (EApply _ as)        = argsMayCall as
  exprMayCall (ECall _ _ _)        = True
  exprMayCall (EAnd x y ys)        = exprMayCall x || exprMayCall y || exprsMayCall ys
  exprMayCall (EOr x y ys)         = exprMayCall x || exprMayCall y || exprsMayCall ys
  exprMayCall (ENot x)             = exprMayCall x
  exprMayCall (ECond c a b)        = exprMayCall c || exprMayCall a || exprMayCall b
  exprMayCall (EIn x _ _)          = exprMayCall x
  exprMayCall (ESumTag _ x)        = exprMayCall x
  exprMayCall (ESumField x _ _ _)  = exprMayCall x
  exprMayCall (ESumMake _ _ as)    = namedMayCall as
  exprMayCall (ECases x a as)      = exprMayCall x || caseMayCall a || casesMayCall as

  argsMayCall : Args ctx ts -> Bool
  argsMayCall ArgNil         = False
  argsMayCall (ArgCons x xs) = exprMayCall x || argsMayCall xs

  namedMayCall : NamedArgs ctx -> Bool
  namedMayCall NamedNil              = False
  namedMayCall (NamedCons _ _ x xs)  = exprMayCall x || namedMayCall xs

  exprsMayCall : List (Expr ctx tp) -> Bool
  exprsMayCall []        = False
  exprsMayCall (x :: xs) = exprMayCall x || exprsMayCall xs

  caseMayCall : CaseArm ctx tp -> Bool
  caseMayCall (MkCaseArm _ x) = exprMayCall x

  casesMayCall : List (CaseArm ctx tp) -> Bool
  casesMayCall []        = False
  casesMayCall (a :: as) = caseMayCall a || casesMayCall as

export
projMayCall : Proj ctx fs -> Bool
projMayCall ProjNil         = False
projMayCall (ProjCons x xs) = exprMayCall x || projMayCall xs

groupingMayCall : Grouping ctx fs -> Bool
groupingMayCall GroupNil                         = False
groupingMayCall (GroupKey x rest)                = exprMayCall x || groupingMayCall rest
groupingMayCall (GroupAgg _ (MkAnyExpr _ x) rest) = exprMayCall x || groupingMayCall rest

export
orderMayCall : OrderBy ctx -> Bool
orderMayCall (MkOrderBy k ks) = any keyMayCall (k :: ks)
  where
    keyMayCall : OrderKey ctx -> Bool
    keyMayCall (MkOrderKey (MkAnyExpr _ x) _) = exprMayCall x

||| Whether a limit may raise: PostgreSQL refuses a negative one (2201W) before it reads a row of its input, so a limit
||| that is not a literal at least zero (a parameter, an outer row's term, a negative literal) may.
limitMayRaise : Limit cenv -> Bool
limitMayRaise Unlimited                          = False
limitMayRaise (LimitTo (ELit _ (LitInteger n)))  = n < 0
limitMayRaise (LimitTo _)                        = True

doutMayCall : DOut k cenv l r h -> Bool
doutMayCall SemiOut        = False
doutMayCall AntiOut        = False
doutMayCall (InnerOut _ p) = projMayCall p

mutual
  ||| Whether evaluating a term may raise an error other than a registry scalar's (assumed total): a declared call, as
  ||| an atom or in a scalar term, a let read, or a limit that may be negative. A rule may drop, add or repeat the
  ||| evaluation of a term only where this is False.
  export
  mayRaise : Rel renv cenv h -> Bool
  mayRaise (Join _ atoms sel p _ _)       = atomsMayRaise atoms || exprsMayCall sel || projMayCall p
  mayRaise (GroupBy _ input g _)          = mayRaise input || groupingMayCall g
  mayRaise (OrderLimit _ input o lim _)   = mayRaise input || orderMayCall o || limitMayRaise lim
  mayRaise (FacetUnion a b rest _)        = mayRaise a || mayRaise b || armsMayRaise rest
  mayRaise (Fix base arm _)               = mayRaise base || mayRaise arm
  mayRaise (Let bound body _)             = mayRaise bound || mayRaise body
  mayRaise (DJoin _ left right out _)     = mayRaise left || mayRaise right || doutMayCall out

  armsMayRaise : List (Rel renv cenv h) -> Bool
  armsMayRaise []        = False
  armsMayRaise (a :: as) = mayRaise a || armsMayRaise as

--------------------------------------------------------------------------------------------------------------------
-- The empty relation

||| The empty relation of a heading: a region over one constant atom of no row, with the identity head (a bag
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

||| Whether a term is empty by its form: a region with an atom of no row. (A region's rows are a subset of the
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

||| The term replaced by the empty relation of its heading, where it may not raise (whose error emptying it would drop).
toEmpty : {0 renv, cenv : List Heading} -> (q : Rel renv cenv h) -> Contract renv cenv h
toEmpty q = if mayRaise q then NoRedex else case headingOfRel q of
  MkHeadingOf hd => Contractum (emptyOf {renv} {cenv} hd)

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

isConst : Bool -> Expr ctx TyBool -> Bool
isConst b e = case exprConst e of
  Found v => v == b
  Missing => False

||| SelectTrue: a region's selection without its conjuncts that are the literal true. Measure: one conjunct fewer at
||| least.
export
selectTrue : (q : Rel renv cenv h) -> Contract renv cenv h
selectTrue (Join hd atoms sel p sb _) = case filterKept (not . isConst True) sel of
  NoneDropped   => NoRedex
  SomeDropped kept _ => Contractum (mkJoin hd atoms kept p sb)
selectTrue _ = NoRedex

||| SelectFalse: a region one of whose conjuncts is the literal false holds no row. It drops the region's other
||| evaluations: its scalars are total (assumed), and it declines where an atom may call (`toEmpty`). Measure: the
||| region's atoms and conjuncts become the empty form's one atom and none.
export
selectFalse : (q : Rel renv cenv h) -> Contract renv cenv h
selectFalse (Join hd atoms sel p sb m) =
  if any (isConst False) sel then toEmpty (Join hd atoms sel p sb m) else NoRedex
selectFalse _ = NoRedex

||| The conjuncts with each value kept once, first occurrence first, by the one interner of the one equality
||| (`Logical.Expr.ExprValues`: two terms get one token exactly when `exprEq`): O(n log n) for n conjuncts.
dedupe : (cs : List (Expr ctx TyBool)) -> Filtered cs
dedupe = go emptyValues emptyMap
  where
    go : ExprValues ctx -> TotalMap Nat () -> (cs : List (Expr ctx TyBool)) -> Filtered cs
    go _ _ [] = NoneDropped
    go vs seen (c :: cs) =
      let (t, vs') = internExpr (MkAnyExpr TyBool c) vs in
      if memberMap t seen then dropHead (go vs' seen cs) else keepHead c (go vs' (insertMap t () seen) cs)

||| SelectDuplicate: a region's selection with each conjunct once. Measure: one conjunct fewer at least.
export
selectDuplicate : (q : Rel renv cenv h) -> Contract renv cenv h
selectDuplicate (Join hd atoms sel p sb _) = case dedupe sel of
  NoneDropped   => NoRedex
  SomeDropped kept _ => Contractum (mkJoin hd atoms kept p sb)
selectDuplicate _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Emptiness

||| EmptyRegion: a region with an atom of no row, not yet in the empty form, is the empty form, where no other atom may
||| call. Measure: at least one atom or conjunct fewer (a region in the empty form is left alone).
export
emptyRegion : (q : Rel renv cenv h) -> Contract renv cenv h
emptyRegion q =
  if isEmpty q && not (isEmptyForm q) then toEmpty q else NoRedex

||| A region's atoms with every one-row constant atom taken out, or that it has none (nothing rebuilt): the new row
||| context, the atoms left, and the substitution reading each taken atom's row as its literals (`literalRow`) and
||| keeping the other rows.
data Detach : (renv : List Heading) -> (cenv : List Heading) -> (out : List Heading) -> Type where
  NoConstantRow : Detach renv cenv out
  DetachedSome  : (0 newOut : List Heading) -> Atoms renv cenv newOut -> Subst out newOut -> Detach renv cenv out

||| The substitution keeping every row of a region's row context.
keepAll : Atoms renv cenv out -> Subst out out
keepAll AtomsNil           = SubstThin ThinId
keepAll (AtomsSnoc rest _) = SubstKeep (keepAll rest)

detachConstants : Atoms renv cenv out -> Detach renv cenv out
detachConstants AtomsNil = NoConstantRow
detachConstants (AtomsSnoc rest a) = case a of
  AtomValues vh [row] => case detachConstants rest of
    NoConstantRow         => DetachedSome _ rest (SubstRow (literalRow {fs = attributes vh} row) (keepAll rest))
    DetachedSome o atoms s => DetachedSome o atoms (SubstRow (literalRow {fs = attributes vh} row) s)
  _ => case detachConstants rest of
    NoConstantRow          => NoConstantRow
    DetachedSome o atoms s => DetachedSome _ (AtomsSnoc atoms a) (SubstKeep s)

||| ConstantRow: a one-row constant atom of a region is that row: every binding of the region takes it, so the region
||| without the atom, reading its columns as the row's literals, has the same bindings one for one (bags kept). Measure:
||| at least one atom fewer.
export
constantRow : (q : Rel renv cenv h) -> Contract renv cenv h
constantRow (Join hd atoms sel p sb _) = case detachConstants atoms of
  NoConstantRow             => NoRedex
  DetachedSome _ atoms' s => Contractum (mkJoin hd atoms' (substList s sel) (substProj s p) sb)
constantRow _ = NoRedex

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

||| A lone arm read as the union it was the only non-empty arm of: the union is a set, so the arm as it is where it is
||| a set, or with a set head where it is a bag-headed region (distinct of a projection is the set-headed projection);
||| or it stays a bag no form here makes a set.
data SetForm : List Heading -> List Heading -> Heading -> Type where
  AsSet      : Rel renv cenv h -> SetForm renv cenv h
  RemainsBag : SetForm renv cenv h

asSet : Rel renv cenv h -> SetForm renv cenv h
asSet (Join hd atoms sel p BagHead _) = AsSet (mkJoin hd atoms sel p SetHead)
asSet r = if isSetValued r then AsSet r else RemainsBag

||| EmptyArm: a union's empty arms that may not raise are dropped; one arm left is that arm read as a set (the
||| union is a set union); none left is the empty form. Measure: at least one arm, a node, fewer.
export
emptyArm : (q : Rel renv cenv h) -> Contract renv cenv h
emptyArm (FacetUnion a b rest m) = case filterKept (\x => not (isEmpty x && not (mayRaise x))) (a :: b :: rest) of
  NoneDropped => NoRedex
  SomeDropped [] _ => toEmpty (FacetUnion a b rest m)
  SomeDropped [x] _ => case asSet x of
    AsSet x'   => Contractum x'
    RemainsBag => NoRedex
  SomeDropped (x :: y :: z) _ => Contractum (mkFacetUnion x y z)
emptyArm _ = NoRedex

||| EmptyDependentJoin: over an empty left side every dependent join is empty; over an empty right side an inner join,
||| a semijoin and an exactly-one join pair no row, so they are empty, and an antijoin is its left side. The side that
||| goes may not raise (`toEmpty` for an emptied join; the right side for an antijoin). Measure: the join and a side
||| go.
export
emptyDependentJoin : (q : Rel renv cenv h) -> Contract renv cenv h
emptyDependentJoin (DJoin k left right out m) =
  if isEmpty left then toEmpty (DJoin k left right out m)
  else if not (isEmpty right) then NoRedex
  else case out of
    SemiOut      => toEmpty (DJoin k left right out m)
    InnerOut _ _ => toEmpty (DJoin k left right out m)
    AntiOut      => if mayRaise right then NoRedex else Contractum left
emptyDependentJoin _ = NoRedex

||| A grouping term, its type erased (what reads it needs none).
public export
data GroupKeyTerm : List Heading -> Type where
  MkGroupKeyTerm : Expr ctx tp -> GroupKeyTerm ctx

||| An aggregation's grouping terms: none (a scalar aggregation, one row even over no input), or at least one (a keyed
||| aggregation, a row per group).
public export
data GroupingKeys : List Heading -> Type where
  NoGroupKeys  : GroupingKeys ctx
  HasGroupKeys : NonEmpty (GroupKeyTerm ctx) -> GroupingKeys ctx

||| A grouping's terms, in their order.
export
groupingKeys : Grouping ctx fs -> GroupingKeys ctx
groupingKeys GroupNil = NoGroupKeys
groupingKeys (GroupKey e rest) = case groupingKeys rest of
  NoGroupKeys                    => HasGroupKeys (MkNonEmpty (MkGroupKeyTerm e) [])
  HasGroupKeys (MkNonEmpty k ks) => HasGroupKeys (MkNonEmpty (MkGroupKeyTerm e) (k :: ks))
groupingKeys (GroupAgg _ _ rest) = groupingKeys rest

||| EmptyInput: an aggregation with a grouping term over an empty input has no group, and an order and limit over an
||| empty input keeps no row. Measure: the node and its input become the empty form.
export
emptyInput : (q : Rel renv cenv h) -> Contract renv cenv h
emptyInput (GroupBy hd input g m) = case groupingKeys g of
  NoGroupKeys    => NoRedex
  HasGroupKeys _ => if isEmpty input then toEmpty (GroupBy hd input g m) else NoRedex
emptyInput (OrderLimit md input o lim m) =
  if isEmpty input then toEmpty (OrderLimit md input o lim m) else NoRedex
emptyInput _ = NoRedex

||| EmptyBinding: a let bound to the empty relation, which may not raise: every read of it is an atom of no row
||| (`replaceLetAtom`), which `EmptyRegion` then empties. Measure: the let and its bound term go.
export
emptyBinding : (q : Rel renv cenv h) -> Contract renv cenv h
emptyBinding (Let (Join l atoms sel p sb m) body _) =
  if isEmpty (Join l atoms sel p sb m) && not (mayRaise (Join l atoms sel p sb m))
    then Contractum (replaceLetAtom body (ClosedValues l []))
    else NoRedex
emptyBinding _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Lets

||| LetDead: a let its body never reads, whose bound term may not raise, is its body (`dropLet` moves the body out
||| of the binding's environment). Measure: the let and its bound term go.
export
letDead : (q : Rel renv cenv h) -> Contract renv cenv h
letDead (Let bound body _) = if mayRaise bound then NoRedex else case dropLet body of
  Dropped b => Contractum b
  ReadsLet  => NoRedex
letDead _ = NoRedex
