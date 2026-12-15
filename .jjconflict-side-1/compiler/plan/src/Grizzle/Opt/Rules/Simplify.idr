||| The optimizer's simplification rules: selection constants and duplicates, emptiness, and dead lets (architecture
||| v6 section 2.1 "Optimizer"; main's rules for constant predicates, emptiness and the duplicate conjuncts its
||| equality pass merged, lower/optimize/simplify at 79640e5b). Each rule is a total function from a term to its
||| `Contract`, the one authority for its result (`Opt.Rules.Contraction`).
|||
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Discarding: a rule that drops a subterm's evaluation requires that it may not raise (`mayRaise`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines.
=======
||| Discarding: a rule that drops a subterm's evaluation holds the proof that it is total (`Opt.Rewrite.RaiseSafe`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines where the grade is `MayRaise`.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| Discarding: a rule that drops a subterm's evaluation holds the proof that it is total (`Opt.Rewrite.RaiseSafe`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines where the grade is `MayRaise`.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| Discarding: a rule that drops a subterm's evaluation holds the proof that it is total (`Opt.Rewrite.RaiseSafe`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines where the grade is `MayRaise`.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| Discarding: a rule that drops a subterm's evaluation holds the proof that it is total (`Opt.Rewrite.RaiseSafe`): a declared call,
||| a let a term reads, or a limit that may be negative may raise, and dropping its evaluation would drop the error (the
||| header of `Opt.Rewrite`). Such a rule declines where the grade is `MayRaise`.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Nat
import Control.Relation
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Nat
import Control.Relation
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Nat
import Control.Relation
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Nat
import Control.Relation
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  exprMayCall : Expr ctx tp -> Bool
  exprMayCall (ECol _ _)           = False
  exprMayCall (EParam _ _)         = False
  exprMayCall (EClaim _ _ _)       = False
  exprMayCall (ELit _ _)           = False
  exprMayCall ETransactionTime     = False
  exprMayCall (EApply _ as)        = argsMayCall as
  exprMayCall (ECall _ _ _)        = True
  exprMayCall (EAnd x xs)          = exprMayCall x || exprsMayCall xs
  exprMayCall (EOr x xs)           = exprMayCall x || exprsMayCall xs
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

projMayCall : Proj ctx fs -> Bool
projMayCall ProjNil         = False
projMayCall (ProjCons x xs) = exprMayCall x || projMayCall xs

groupingMayCall : Grouping ctx fs -> Bool
groupingMayCall GroupNil                         = False
groupingMayCall (GroupKey x rest)                = exprMayCall x || groupingMayCall rest
groupingMayCall (GroupAgg _ (MkAnyExpr _ x) rest) = exprMayCall x || groupingMayCall rest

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
doutMayCall (OneOut _ p)   = projMayCall p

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The empty relation


||| Whether an atom holds no row: a constant atom of no row.
atomEmpty : Atom {r} renv cenv h -> Bool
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
atomEmpty (AtomValues _ []) = True
atomEmpty _                 = False

||| Whether some atom of a region holds no row.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomsHaveEmpty : Atoms renv cenv out -> Bool
atomsHaveEmpty AtomsNil           = False
atomsHaveEmpty (AtomsSnoc rest a) = atomEmpty a || atomsHaveEmpty rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
atomsHaveEmpty : Atoms {r} renv cenv out -> Bool
atomsHaveEmpty AtomsNil           = False
atomsHaveEmpty (AtomsSnoc rest a) = atomEmpty a || atomsHaveEmpty rest
atomsHaveEmpty (AtomsBuiltin rest _ hd) = atomsHaveEmpty rest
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

||| Whether a term is empty by its form: a region with an atom of no row. (A region's rows are a subset of the
||| product of its atoms, so one empty atom empties it.)
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isEmpty : Rel renv cenv h -> Bool
=======
isEmpty : Rel {r} renv cenv h -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
isEmpty : Rel {r} renv cenv h -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
isEmpty : Rel {r} renv cenv h -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isEmpty : Rel {r} renv cenv h -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isEmpty (Join _ atoms _ _ _ _) = atomsHaveEmpty atoms
isEmpty _                      = False

||| Whether a region is already the one empty form, so the emptiness rules leave it alone: one atom of no row, no
||| selection, and no correlation row read (a head reading one would keep a stale correlation in the mask, which blocks
||| decorrelating the dependent join above it).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isEmptyForm : Rel renv cenv h -> Bool
isEmptyForm (Join _ (AtomsSnoc AtomsNil (AtomValues _ [])) [] _ _ m) = maskIsEmpty m
isEmptyForm _                                                       = False

||| The term replaced by the empty relation of its heading, where it may not raise (whose error emptying it would drop).
toEmpty : {0 renv, cenv : List Heading} -> (q : Rel renv cenv h) -> Contract renv cenv h
toEmpty q = if mayRaise q then NoRedex else case headingOfRel q of
  MkHeadingOf hd => Contractum (emptyOf {renv} {cenv} hd)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

--------------------------------------------------------------------------------------------------------------------
-- Selection

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isConst : Bool -> Expr ctx TyBool -> Bool
=======
isConst : Bool -> Expr {r} ctx TyBool -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
isConst : Bool -> Expr {r} ctx TyBool -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
isConst : Bool -> Expr {r} ctx TyBool -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isConst : Bool -> Expr {r} ctx TyBool -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isConst b e = case exprConst e of
  Found v => v == b
  Missing => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| SelectTrue: a region's selection without its conjuncts that are the literal true. Measure: one conjunct fewer at
||| least.
export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
selectTrue : (q : Rel renv cenv h) -> Contract renv cenv h
selectTrue (Join hd atoms sel p sb _) =
  let kept = filter (not . isConst True) sel in
  if length kept < length sel then Contractum (mkJoin hd atoms kept p sb) else NoRedex
=======
selectTrue : (q : Rel {r} renv cenv h) -> Contract SelectTrue q
selectTrue (Join hd atoms sel p sb _) = case filterKept (not . isConst True) sel of
  NoneDropped   => NoRedex
  SomeDropped kept _ => Contractum (mkJoin hd atoms kept p sb) DropsLiteralTrue
                        (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
selectTrue _ = NoRedex

||| SelectFalse: a region one of whose conjuncts is the literal false holds no row. It drops the region's other
||| evaluations: its scalars are total (assumed), and it declines where an atom may call (`toEmpty`). Measure: the
||| region's atoms and conjuncts become the empty form's one atom and none.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
selectFalse : (q : Rel renv cenv h) -> Contract renv cenv h
=======
selectFalse : (q : Rel {r} renv cenv h) -> Contract SelectFalse q
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
selectFalse : (q : Rel {r} renv cenv h) -> Contract SelectFalse q
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
selectFalse : (q : Rel {r} renv cenv h) -> Contract SelectFalse q
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
selectFalse : (q : Rel {r} renv cenv h) -> Contract SelectFalse q
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
selectFalse (Join hd atoms sel p sb m) =
  if any (isConst False) sel then toEmpty (Join hd atoms sel p sb m) else NoRedex
selectFalse _ = NoRedex

||| The conjuncts with each value kept once, first occurrence first, by the one interner of the one equality
||| (`Logical.Expr.ExprValues`: two terms get one token exactly when `exprEq`): O(n log n) for n conjuncts.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
selectDuplicate : (q : Rel renv cenv h) -> Contract renv cenv h
selectDuplicate (Join hd atoms sel p sb _) =
  let kept = dedupe sel in
  if length kept < length sel then Contractum (mkJoin hd atoms kept p sb) else NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
selectDuplicate _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Emptiness

||| EmptyRegion: a region with an atom of no row, not yet in the empty form, is the empty form, where no other atom may
||| call. Measure: at least one atom or conjunct fewer (a region in the empty form is left alone).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
emptyRegion : (q : Rel renv cenv h) -> Contract renv cenv h
emptyRegion q =
  if isEmpty q && not (isEmptyForm q) then toEmpty q else NoRedex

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| ConstantRow: a one-row constant atom of a region is that row: every binding of the region takes it, so the region
||| without the atom, reading its columns as the row's literals, has the same bindings one for one (bags kept). Measure:
||| at least one atom fewer.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
constantRow : (q : Rel renv cenv h) -> Contract renv cenv h
constantRow (Join hd atoms sel p sb _) =
  if not (hasConstantRow atoms) then NoRedex
  else case detachConstants atoms of
    MkDetached _ atoms' s (S k) =>
      Contractum (mkJoin hd atoms' (substList s sel) (substProj s p) sb)
    MkDetached _ _ _ Z => Inconsistent "a one-row constant atom was found and none was taken"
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

||| A lone arm standing for the union it was the only non-empty arm of: the union is a set, so the arm as it is where
||| it is a set, or with a set head where it is a bag-headed region (distinct of a projection is the set-headed
||| projection); Missing for another bag.
asSet : Rel renv cenv h -> Lookup (Rel renv cenv h)
asSet r@(Join hd atoms sel p BagHead _) = Found (mkJoin hd atoms sel p SetHead)
asSet r = if isSetValued r then Found r else Missing

||| EmptyArm: a union's empty arms that may not raise are dropped; one arm left is that arm read as a set (the
||| union is a set union); none left is the empty form. Measure: at least one arm, a node, fewer.
export
emptyArm : (q : Rel renv cenv h) -> Contract renv cenv h
emptyArm (FacetUnion a b rest m) =
  let arms = a :: b :: rest
      kept = filter (\x => not (isEmpty x && not (mayRaise x))) arms in
  if length kept == length arms then NoRedex
  else case kept of
    []            => toEmpty (FacetUnion a b rest m)
    [x]           => case asSet x of
      Found x' => Contractum x'
      Missing  => NoRedex
    (x :: y :: z) => Contractum (mkFacetUnion x y z)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
constantRow : (q : Rel {r} renv cenv h) -> Contract ConstantRow q
constantRow (Join hd atoms sel p sb _) = case detachConstants atoms of
  NoConstantRow             => NoRedex
  DetachedSome _ atoms' s => entailing (mkJoin hd atoms' (substList s sel) (substProj s p) sb) ReadsConstantRow (SameRows Refl)
constantRow _ = NoRedex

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
emptyArm _ = NoRedex

||| EmptyDependentJoin: over an empty left side every dependent join is empty; over an empty right side an inner join,
||| a semijoin and an exactly-one join pair no row, so they are empty, and an antijoin is its left side. The side that
||| goes may not raise (`toEmpty` for an emptied join; the right side for an antijoin). Measure: the join and a side
||| go.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
emptyDependentJoin : (q : Rel renv cenv h) -> Contract renv cenv h
=======
emptyDependentJoin : (q : Rel {r} renv cenv h) -> Contract EmptyDependentJoin q
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
emptyDependentJoin : (q : Rel {r} renv cenv h) -> Contract EmptyDependentJoin q
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
emptyDependentJoin : (q : Rel {r} renv cenv h) -> Contract EmptyDependentJoin q
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
emptyDependentJoin : (q : Rel {r} renv cenv h) -> Contract EmptyDependentJoin q
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
emptyDependentJoin (DJoin k left right out m) =
  if isEmpty left then toEmpty (DJoin k left right out m)
  else if not (isEmpty right) then NoRedex
  else case out of
    SemiOut      => toEmpty (DJoin k left right out m)
    InnerOut _ _ => toEmpty (DJoin k left right out m)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    AntiOut      => if mayRaise right then NoRedex else Contractum left
    OneOut _ _   => toEmpty (DJoin k left right out m)
emptyDependentJoin _ = NoRedex

||| Whether a grouping has a grouping term (with none, an aggregation is one row even over no input).
hasKey : Grouping ctx fs -> Bool
hasKey GroupNil           = False
hasKey (GroupKey _ _)     = True
hasKey (GroupAgg _ _ gs)  = hasKey gs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| EmptyInput: an aggregation with a grouping term over an empty input has no group, and an order and limit over an
||| empty input keeps no row. Measure: the node and its input become the empty form.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
emptyInput : (q : Rel renv cenv h) -> Contract renv cenv h
emptyInput (GroupBy hd input g m) =
  if isEmpty input && hasKey g then toEmpty (GroupBy hd input g m) else NoRedex
emptyInput (OrderLimit md input o lim m) =
  if isEmpty input then toEmpty (OrderLimit md input o lim m) else NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
emptyInput : (q : Rel {r} renv cenv h) -> Contract EmptyInput q
emptyInput (GroupBy hd input g m) = case groupingKeys g of
  NoGroupKeys    => NoRedex
  HasGroupKeys _ => if isEmpty input then toEmpty (GroupBy hd input g m) else NoRedex
emptyInput (OrderLimit input spec om) =
  if isEmpty input then toEmpty (OrderLimit input spec om) else NoRedex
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
emptyInput _ = NoRedex

||| EmptyBinding: a let bound to the empty relation, which may not raise: every read of it is an atom of no row
||| (`replaceLetAtom`), which `EmptyRegion` then empties. Measure: the let and its bound term go.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
emptyBinding : (q : Rel renv cenv h) -> Contract renv cenv h
emptyBinding (Let (Join l atoms sel p sb m) body _) =
  if isEmpty (Join l atoms sel p sb m) && not (mayRaise (Join l atoms sel p sb m))
    then Contractum (replaceLetAtom body (ClosedValues l []))
    else NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
emptyBinding : (q : Rel {r} renv cenv h) -> Contract EmptyBinding q
emptyBinding (Let (Join l atoms sel p sb m) body _) =
  if not (isEmpty (Join l atoms sel p sb m)) then NoRedex
  else case graded (relGrade (Join l atoms sel p sb m)) of
    IsTotal isTot => entailing (replaceLetAtom body (ClosedValues l [])) (EmptyBoundTotal isTot) (SameRows replaceLetAtomRows)
    MayRaises     => NoRedex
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
emptyBinding _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Lets

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| LetDead: a let its body never reads, whose bound term may not raise, is its body (`dropLet` moves the body out
||| of the binding's environment). Measure: the let and its bound term go.
export
letDead : (q : Rel renv cenv h) -> Contract renv cenv h
letDead (Let bound body _) = if mayRaise bound then NoRedex else case dropLet body of
  Dropped b => Contractum b
  ReadsLet  => NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
letDead _ = NoRedex
