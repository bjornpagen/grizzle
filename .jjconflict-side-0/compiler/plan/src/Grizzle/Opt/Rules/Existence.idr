||| The optimizer's existence rules: a semijoin or antijoin whose right side holds a row exactly where a predicate of the
||| left row holds is a selection of the left side, over a union of such right sides the disjunction, and the conjuncts
||| of a semijoin's right side that read none of its atoms are a selection of the left side (FACET-LOWER, main
||| 0a44409618, under Neon r22's preconditions, pm-blockers/neon/r22/a-exists-or; main's gated tests).
|||
||| No existence test is then sent over a set operation or over a region of no relation: each would be a plan node
||| PostgreSQL starts at every row of the left side (a Result under a Subquery Scan, and for a union an Append, a Sort
||| and a Unique), where the selection is an expression of the left row.
|||
||| Neon r22's four preconditions, on the IR: two-valued (no NULL in the IR; printed under `AxBuiltinNullity`), no
||| volatile call (the registry has none), no error moved (every scalar is total) hold of every term; the fourth,
||| structure, is `armPredicate`.
|||
||| A selection is added to a left side that is a region, as one more conjunct. A left side of any other form
||| keeps its test: wrapping it in a region of its own would add a node for every collapse, and the logical builder puts
||| a region at a dependent join's left wherever a selection can stand.
|||
||| Measure (pass `Existence`, `Opt.Passes`): the sum over semijoins and antijoins of one plus the weight of every region
||| in the right side (its atoms of at least one row, two per conjunct). A collapse removes its node's term and adds at
||| most one conjunct to a region its removed right side outweighed; a gate moves at least one conjunct out of its node's
||| right side and adds at most one to the left.
module Grizzle.Opt.Rules.Existence

import Grizzle.Base.Prelude
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Nat
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Nat
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Nat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Opt.Inclusion
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Opt.Inclusion
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Opt.Inclusion
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Opt.Inclusion
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Simplify
import Decidable.Equality
import Grizzle.Scalar.Registry
import Grizzle.Analysis.Closure
import Grizzle.Refusal
import Data.Vect

%default total

--------------------------------------------------------------------------------------------------------------------
-- Arms

||| An existence test's right side as Neon r22's structural precondition reads it: it holds a row exactly where a
||| predicate of the left row holds, or it stands as a test of its own.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data ArmView : List Heading -> Heading -> Type where
  Reduces : Expr (l :: cenv) TyBool -> ArmView cenv l
  Stands  : ArmView cenv l
=======
data ArmView : List (Heading r) -> (Heading r) -> Type where
  Reduces : Expr {r} (l :: cenv) TyBool -> ArmView cenv l
  Stands  : ArmView {r} cenv l
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data ArmView : List (Heading r) -> (Heading r) -> Type where
  Reduces : Expr {r} (l :: cenv) TyBool -> ArmView cenv l
  Stands  : ArmView {r} cenv l
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data ArmView : List (Heading r) -> (Heading r) -> Type where
  Reduces : Expr {r} (l :: cenv) TyBool -> ArmView cenv l
  Stands  : ArmView {r} cenv l
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data ArmView : List (Heading r) -> (Heading r) -> Type where
  Reduces : Expr {r} (l :: cenv) TyBool -> ArmView cenv l
  Stands  : ArmView {r} cenv l
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A right side reduces when it is a region of no atom: the one-row relation under its selection, one row where
||| the selection holds and none elsewhere (its head is unread by an existence test). An aggregation (one row even over
||| none), a limit, a let, a recursion, a union or a read of any relation stands.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
armPredicate : Rel renv (l :: cenv) r -> ArmView cenv l
=======
armPredicate : Rel {r} renv (l :: cenv) rh -> ArmView cenv l
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
armPredicate : Rel {r} renv (l :: cenv) rh -> ArmView cenv l
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
armPredicate : Rel {r} renv (l :: cenv) rh -> ArmView cenv l
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
armPredicate : Rel {r} renv (l :: cenv) rh -> ArmView cenv l
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
armPredicate (Join _ AtomsNil sel _ _ _) = Reduces (conjoin sel)
armPredicate _                           = Stands

||| The disjunction of the arms' predicates, the literal true where one arm's is (that arm holds a row for every left
||| row), so a collapse never adds a conjunct its arms did not outweigh (the Existence measure).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
anyOf : NonEmpty (Expr ctx TyBool) -> Expr ctx TyBool
=======
anyOf : NonEmpty (Expr {r} ctx TyBool) -> Expr ctx TyBool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
anyOf : NonEmpty (Expr {r} ctx TyBool) -> Expr ctx TyBool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
anyOf : NonEmpty (Expr {r} ctx TyBool) -> Expr ctx TyBool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
anyOf : NonEmpty (Expr {r} ctx TyBool) -> Expr ctx TyBool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
anyOf ps = if any (\p => exprConst p == Found True) (neToList ps) then ELit TyBool (LitBool True) else disjoin ps

||| A union's arms as Neon r22's structure reads them: every arm reduces, two predicates or more by the union's own
||| shape; or some arm stands.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data UnionView : List Heading -> Heading -> Type where
  AllReduce     : (p, p' : Expr (l :: cenv) TyBool) -> (ps : List (Expr (l :: cenv) TyBool)) -> UnionView cenv l
  SomeArmStands : UnionView cenv l

||| The predicates of the arms after the first two, when each reduces.
restReduce : List (Rel renv (l :: cenv) r) -> Lookup (List (Expr (l :: cenv) TyBool))
restReduce [] = Found []
restReduce (a :: as) = case armPredicate a of
  Stands    => Missing
  Reduces p => mapLookup (p ::) (restReduce as)

unionView : Rel renv (l :: cenv) r -> Rel renv (l :: cenv) r -> List (Rel renv (l :: cenv) r) -> UnionView cenv l
unionView a b rest = case (armPredicate a, armPredicate b, restReduce rest) of
  (Reduces p, Reduces p', Found ps) => AllReduce p p' ps
  _                                 => SomeArmStands
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data UnionView : List (Heading r) -> (Heading r) -> Type where
  AllReduce     : (p, p' : Expr {r} (l :: cenv) TyBool) -> (ps : List (Expr (l :: cenv) TyBool)) -> UnionView cenv l
  SomeArmStands : UnionView {r} cenv l

||| The arms after the first two: every one reduces, with its predicate; or some arm stands.
data RestView : List (Heading r) -> (Heading r) -> Type where
  AllRestReduce  : List (Expr {r} (l :: cenv) TyBool) -> RestView cenv l
  SomeRestStands : RestView {r} cenv l

restReduce : List (Rel {r} renv (l :: cenv) rh) -> RestView cenv l
restReduce [] = AllRestReduce []
restReduce (a :: as) = case armPredicate a of
  Stands    => SomeRestStands
  Reduces p => case restReduce as of
    AllRestReduce ps => AllRestReduce (p :: ps)
    SomeRestStands   => SomeRestStands

unionView : Rel {r} renv (l :: cenv) rh -> Rel renv (l :: cenv) rh -> List (Rel renv (l :: cenv) rh) -> UnionView cenv l
unionView a b rest = case (armPredicate a, armPredicate b, restReduce rest) of
  (Reduces p, Reduces p', AllRestReduce ps) => AllReduce p p' ps
  _                                         => SomeArmStands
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
-- Selections of the left side

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What a test's left side becomes under a predicate of its row, or that the test stands.
public export
data Restriction : List Heading -> List Heading -> Heading -> Type where
  Restricted : Rel renv cenv l -> Restriction renv cenv l
  TestStands : Restriction renv cenv l

||| What a test's left side becomes under a predicate of its row: itself where the predicate is the literal true; the
||| empty relation where it is the literal false and the left side may read no call (whose error emptying it would
||| drop); a region with one more conjunct, read through its head (a selection of a projection is the projection of
||| the selection, for sets and bags alike). A left side of another form, or one reading a call under false, keeps its
||| test.
export
restrict : Rel renv cenv l -> Expr (l :: cenv) TyBool -> Restriction renv cenv l
restrict left pr = case exprConst pr of
  Found True  => Restricted left
  Found False => if mayRaise left then TestStands else case headingOfRel left of
    MkHeadingOf l => Restricted (emptyOf l)
  Missing => case left of
    Join hd atoms sel p sb _ => Restricted (mkJoin hd atoms (substExpr (throughHead atoms p) pr :: sel) p sb)
    _                        => TestStands

proposeRestrict : Rel renv cenv l -> Expr (l :: cenv) TyBool -> Contract renv cenv l
proposeRestrict left pr = case restrict left pr of
  Restricted q' => Contractum q'
  TestStands    => NoRedex

||| SemijoinOneRow: left semijoin R, R holding a row exactly where p holds of the left row, is the selection of the left
||| side by p; the antijoin, by not p. Each left row is kept by the selection exactly where the test kept it.
export
semijoinOneRow : (q : Rel renv cenv h) -> Contract renv cenv h
semijoinOneRow (DJoin DSemi left right SemiOut _) = case armPredicate right of
  Reduces p => proposeRestrict left p
  Stands    => NoRedex
semijoinOneRow (DJoin DAnti left right AntiOut _) = case armPredicate right of
  Reduces p => proposeRestrict left (exprNot p)
  Stands    => NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a test's left side becomes under a predicate of its row, with what the rule did to the left's evaluations
||| (selected them, or emptied a total left side); or that the test stands.
public export
data Restriction : Rel {r} renv cenv l -> Type where
  Restricted : {0 renv, cenv : List (Heading r)} -> {0 l : (Heading r)} -> {0 left : Rel {r} renv cenv l} -> (q' : Rel renv cenv l)
            -> (0 same : rowsOf q' = rowsOf left) -> (0 sameKeys : formKeys q' = formKeys left)
            -> (0 sameLinks : headDigests q' = headDigests left) -> Restriction left
  RestrictedEmpty : {0 renv, cenv : List (Heading r)} -> {0 l : (Heading r)} -> {0 left : Rel {r} renv cenv l}
                 -> (0 isTot : relGrade left = Total) -> Restriction left
  TestStands : {0 renv, cenv : List (Heading r)} -> {0 l : (Heading r)} -> {0 left : Rel {r} renv cenv l} -> Restriction left

||| What a test's left side becomes under a predicate of its row: itself where the predicate is the literal true; the
||| empty relation where it is the literal false and the left side is total (an error emptying it would drop); a region
||| with one more conjunct, read through its head (a selection of a projection is the projection of the selection, for
||| sets and bags alike). A left side of another form, or one that may raise under false, keeps its test.
export
restrict : (left : Rel {r} renv cenv l) -> Expr (l :: cenv) TyBool -> Restriction left
restrict left pr = case exprConst pr of
  Found True  => Restricted left Refl Refl Refl
  Found False => case graded (relGrade left) of
    IsTotal isTot => RestrictedEmpty isTot
    MayRaises => TestStands
  Missing => case left of
    Join hd atoms sel p sb _ =>
      Restricted (mkJoin hd atoms (substExpr (throughHead atoms p) pr :: sel) p sb) Refl Refl Refl
    _ => TestStands

||| The redex replaced by the empty relation of its heading: its rows none (`Emptied`), under the obligation its rule
||| states of what emptying drops.
emptied : {q : Rel {r} renv cenv h} -> (0 safe : RaiseSafe rl q (emptyOf {renv} {cenv} h)) -> Contract rl q
emptied {q} safe = case headingOfRel q of
  MkHeadingOf hd => Contractum (emptyOf hd) safe Emptied EmptiedKeys EmptiedLinks

||| SemijoinOneRow: left semijoin R, R a region of no atom (a row exactly where its selection p holds of the left row),
||| is the selection of the left side by p; the antijoin, by not p. Each left row is kept by the selection exactly
||| where the test kept it. The predicate moves into the left's selection, where it is evaluated on rows the test
||| never saw (PostgreSQL orders a region's conjuncts as it likes), so only a total one moves (`ArmPredicateTotal`).
export
semijoinOneRow : (q : Rel {r} renv cenv h) -> Contract SemijoinOneRow q
semijoinOneRow (DJoin DSemi left (Join _ AtomsNil sel _ _ _) SemiOut _) = case graded (exprsGrade sel) of
  MayRaises     => NoRedex
  IsTotal isTot => case restrict left (conjoin sel) of
    Restricted q' same sameKeys sameLinks =>
      Contractum q' (ArmPredicateTotal isTot LeftSelected) (SameRows same) (SameKeys sameKeys) (SameLinks sameLinks)
    RestrictedEmpty lt => emptied (ArmPredicateTotal isTot (LeftEmptied lt))
    TestStands         => NoRedex
semijoinOneRow (DJoin DAnti left (Join _ AtomsNil sel _ _ _) AntiOut _) = case graded (exprsGrade sel) of
  MayRaises     => NoRedex
  IsTotal isTot => case restrict left (exprNot (conjoin sel)) of
    Restricted q' same sameKeys sameLinks =>
      Contractum q' (ArmPredicateTotal isTot LeftSelected) (SameRows same) (SameKeys sameKeys) (SameLinks sameLinks)
    RestrictedEmpty lt => emptied (ArmPredicateTotal isTot (LeftEmptied lt))
    TestStands         => NoRedex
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
semijoinOneRow _ = NoRedex

||| SemijoinOverArms: left semijoin (A union B ...) keeps a left row exactly where some arm holds a row for it, so where
||| every arm reduces it is the selection by the disjunction of their predicates; the antijoin, by its negation. A union
||| with an arm that stands is left: the lowering prints a reduced arm as its predicate beside the standing arms' tests,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| so no set operation is sent under the test either way.
export
semijoinOverArms : (q : Rel renv cenv h) -> Contract renv cenv h
semijoinOverArms (DJoin DSemi left (FacetUnion a b rest _) SemiOut _) = case unionView a b rest of
  AllReduce p p' ps => proposeRestrict left (anyOf (MkNonEmpty p (p' :: ps)))
  SomeArmStands     => NoRedex
semijoinOverArms (DJoin DAnti left (FacetUnion a b rest _) AntiOut _) = case unionView a b rest of
  AllReduce p p' ps => proposeRestrict left (exprNot (anyOf (MkNonEmpty p (p' :: ps))))
  SomeArmStands     => NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| so no set operation is sent under the test either way. The arms' predicates move into the left's selection, and
||| `anyOf` drops every arm beside one that is literally true, so only total ones do (`ArmsPredicateTotal`).
export
semijoinOverArms : (q : Rel {r} renv cenv h) -> Contract SemijoinOverArms q
semijoinOverArms (DJoin DSemi left (FacetUnion a b rest _) SemiOut _) =
  case graded (armsPredicateGrade (a :: b :: rest)) of
    MayRaises     => NoRedex
    IsTotal isTot => case unionView a b rest of
      AllReduce p p' ps => case restrict left (anyOf (MkNonEmpty p (p' :: ps))) of
        Restricted q' same sameKeys sameLinks =>
          Contractum q' (ArmsPredicateTotal isTot LeftSelected)
            (SameRows same) (SameKeys sameKeys) (SameLinks sameLinks)
        RestrictedEmpty lt => emptied (ArmsPredicateTotal isTot (LeftEmptied lt))
        TestStands         => NoRedex
      SomeArmStands => NoRedex
semijoinOverArms (DJoin DAnti left (FacetUnion a b rest _) AntiOut _) =
  case graded (armsPredicateGrade (a :: b :: rest)) of
    MayRaises     => NoRedex
    IsTotal isTot => case unionView a b rest of
      AllReduce p p' ps => case restrict left (exprNot (anyOf (MkNonEmpty p (p' :: ps)))) of
        Restricted q' same sameKeys sameLinks =>
          Contractum q' (ArmsPredicateTotal isTot LeftSelected)
            (SameRows same) (SameKeys sameKeys) (SameLinks sameLinks)
        RestrictedEmpty lt => emptied (ArmsPredicateTotal isTot (LeftEmptied lt))
        TestStands         => NoRedex
      SomeArmStands => NoRedex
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
semijoinOverArms _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Gates

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A region's conjuncts split once: those that read none of its atoms (strengthened out of the atom rows, the gates)
||| and the rest, each in its order.
partitionGates : Thin cenv out -> List (Expr out TyBool) -> (List (Expr cenv TyBool), List (Expr out TyBool))
partitionGates _ [] = ([], [])
partitionGates t (e :: es) =
  let (gs, ks) = partitionGates t es in
  case strengthenExpr t e of
    Strong g     => (g :: gs, ks)
    ReadsDropped => (gs, e :: ks)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A region's conjuncts split once: none reads only correlation rows (nothing rebuilt), or the gates, those that read
||| none of its atoms (strengthened out of the atom rows), and the rest, each in its order, every conjunct in one of the
||| two (the count the Existence measure reads).
data GateSplit : {0 cenv, out : List (Heading r)} -> Thin {r} cenv out -> List (Expr out TyBool) -> Type where
  NoGates  : {0 cenv, out : List (Heading r)} -> {0 t : Thin {r} cenv out} -> {0 sel : List (Expr out TyBool)} -> GateSplit t sel
  HasGates : {0 cenv, out : List (Heading r)} -> {0 t : Thin {r} cenv out} -> {0 sel : List (Expr out TyBool)}
          -> (g : Expr cenv TyBool) -> (gs : List (Expr cenv TyBool)) -> (kept : List (Expr out TyBool))
          -> (0 counted : S (Prelude.List.length gs) + Prelude.List.length kept = Prelude.List.length sel)
          -> GateSplit t sel

partitionGates : (t : Thin {r} cenv out) -> (sel : List (Expr out TyBool)) -> GateSplit t sel
partitionGates _ [] = NoGates
partitionGates t (e :: es) = case (strengthenExpr (Thinned t) e, partitionGates t es) of
  (Strong g, NoGates)                => HasGates g [] es Refl
  (Strong g, HasGates g1 gs ks n)    => HasGates g (g1 :: gs) ks (cong S n)
  (ReadsDropped, NoGates)            => NoGates
  (ReadsDropped, HasGates g gs ks n) =>
    HasGates g gs (e :: ks) (trans (sym (plusSuccRightSucc (S (length gs)) (length ks))) (cong S n))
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

||| SemijoinGate: the conjuncts of a semijoin's right region that read none of its atoms read only correlation rows, the
||| left row among them: the region holds a row for a left row exactly where those conjuncts hold and the region without
||| them holds one, so they are a selection of the left side (main's gated tests: a sub-plan is never started at a row
||| its own one-time condition already rejects). A semijoin keeps or drops each left row, so bags are kept. An antijoin's
||| gates are a disjunction with its test, not a selection, and stay. Applies where the region has an atom (with none,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| `SemijoinOneRow` takes the whole test) and a gate, and may not raise (`mayRaise`: a gate would then
||| skip its evaluation at rows it rejects, or evaluate a gate where the region's atoms held no row).
export
semijoinGate : (q : Rel renv cenv h) -> Contract renv cenv h
semijoinGate (DJoin DSemi left (Join r AtomsNil sel p sb _) SemiOut _) = NoRedex
semijoinGate (DJoin DSemi left (Join r atoms sel p sb m) SemiOut _) =
  if mayRaise (Join r atoms sel p sb m) then NoRedex
  else case partitionGates (atomsThin atoms) sel of
    ([], _)          => NoRedex
    (g :: gs, kept)  => case restrict left (conjoin (g :: gs)) of
      Restricted left' =>
        Contractum (mkDJoin DSemi left' (mkJoin r atoms kept p sb) SemiOut)
      TestStands => NoRedex
semijoinGate _ = NoRedex
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| `SemijoinOneRow` takes the whole test) and a gate, and is total (`GateRegionTotal`: a gate would then
||| skip its evaluation at rows it rejects, or evaluate a gate where the region's atoms held no row).
export
semijoinGate : (q : Rel {r} renv cenv h) -> Contract SemijoinGate q
semijoinGate (DJoin DSemi left (Join rh AtomsNil sel p sb _) SemiOut _) = NoRedex
semijoinGate (DJoin DSemi left (Join rh atoms sel p sb m) SemiOut _) = case graded (relGrade (Join rh atoms sel p sb m)) of
  MayRaises     => NoRedex
  IsTotal isTot => case partitionGates (atomsThin atoms) sel of
    NoGates              => NoRedex
    HasGates g gs kept _ => case restrict left (conjoin (g :: gs)) of
      Restricted left' same sameKeys sameLinks =>
        Contractum (mkDJoin DSemi left' (mkJoin rh atoms kept p sb) SemiOut)
          (GateRegionTotal isTot LeftSelected) (SameRows same) (SameKeys sameKeys) (SameLinks sameLinks)
      RestrictedEmpty lt => emptied (GateRegionTotal isTot (LeftEmptied lt))
      TestStands => NoRedex
semijoinGate _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Join elimination by inclusion

||| SemijoinByInclusion: `let b = (L ⋉ R) in σ π (b)` is a read of R alone where the facts prove it
||| (`Opt.Inclusion.Eliminates`: an inclusion R ⊆ L holding at the statement carries every column of L the read
||| reads, R's correlation with L is the inclusion's on a key of L, and R holds at most one row per L row); its contractum
||| is the read that evidence builds, and nothing else builds it. Applies where the let's bound term, and its body's
||| selection and head, are total (`ReadsInnerByInclusion`): the read evaluates L's filters on R's rows and reads L no
||| longer. Measure (pass `Existence`): the semijoin's share goes, and the read holds fewer conjuncts than the let (the
||| correlation's go).
export
semijoinByInclusion : List (Holding r w) -> (q : Rel {r} renv cenv h) -> Contract SemijoinByInclusion q
semijoinByInclusion incs q@(Let bound body _) = case eliminates incs q of
  Missing => NoRedex
  Found ev => case (graded (relGrade bound), graded (regionTermsGrade body)) of
    (IsTotal boundTot, IsTotal bodyTot) =>
      entailing (eliminated ev) (ReadsInnerByInclusion ev boundTot bodyTot) (SameRows (eliminatedRows ev))
    _ => NoRedex
semijoinByInclusion _ _ = NoRedex
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 985be05c8ad039053eacbee9f100f2be368ebb11:.jjconflict-side-0/compiler/plan/src/Grizzle/Opt/Rules/Existence.idr
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

--------------------------------------------------------------------------------------------------------------------
-- A test of the left row's own row

||| One correlation conjunct of a test's one-atom region: its atom's column `pos` equated with a term of the
||| correlation rows alone (the left row and above), the term read without the atom's row.
record Correlated (0 lc : List (Heading r)) where
  constructor MkCorrelated
  pos : Nat
  tp : ScalarTy r
  term : Expr {r} lc tp

-- The column of the atom's own row (row 0) an operand is, if it is one.
atomColumn : Expr {r} (rh :: lc) tp -> Lookup Nat
atomColumn (ECol (MkRowIx Z _) (MkColIx pos _ _)) = Found pos
atomColumn _ = Missing

-- A column of a row above the atom's (the left row, or a correlation row above it), read without the atom's row.
aboveColumn : Expr {r} (rh :: lc) tp -> Lookup (Nat -> Correlated {r} lc)
aboveColumn (ECol (MkRowIx (S n) prf) (MkColIx c tp cprf)) = Found (\pos => MkCorrelated pos tp (ECol (MkRowIx n prf) (MkColIx c tp cprf)))
aboveColumn _ = Missing

-- A conjunct as a correlation: an equality of the atom's column and a column of a row above it, either way round.
correlationOf : Expr {r} (rh :: lc) TyBool -> Lookup (Correlated {r} lc)
correlationOf (EApply (FnCompare CmpEq _) (ArgCons a (ArgCons b ArgNil))) =
  case (atomColumn a, aboveColumn b) of
    (Found pos, Found c) => Found (c pos)
    _ => case (atomColumn b, aboveColumn a) of
      (Found pos, Found c) => Found (c pos)
      _ => Missing
correlationOf _ = Missing

-- Every conjunct a correlation (a residual-free selection), or Missing: one more condition on the atom's row and the
-- region may hold no row for a left row.
correlations : List (Expr {r} (rh :: lc) TyBool) -> Lookup (List (Correlated {r} lc))
correlations [] = Found []
correlations (c :: cs) = case (correlationOf c, correlations cs) of
  (Found x, Found xs) => Found (x :: xs)
  _ => Missing

-- The correlation of column `n`.
correlationAt : Nat -> List (Correlated {r} lc) -> Lookup (Correlated {r} lc)
correlationAt _ [] = Missing
correlationAt n (c :: cs) = if c.pos == n then Found c else correlationAt n cs

-- The atom's row as the correlation terms: every column its correlated term, at the column's own type.
correlatedRow : List (Correlated {r} lc) -> (n : Nat) -> (fs : List (Attribute r)) -> Lookup (Proj {r} lc fs)
correlatedRow _ _ [] = Found ProjNil
correlatedRow cs n (f :: fs) = case correlationAt n cs of
  Found (MkCorrelated _ ctp cterm) => case decEq ctp (attributeTy f) of
    Yes Refl => mapLookup (ProjCons cterm) (correlatedRow cs (S n) fs)
    No _ => Missing
  Missing => Missing

-- The left region with the test's one atom as one more atom, its correlation read through the left head: the region
-- whose closure decides whether the atom is a row of the left region's.
ownRowOf : {0 renv, cenv : List (Heading r)} -> {rh : Heading r}
        -> (lh : Heading r) -> (latoms : Atoms {r} renv cenv lout) -> (lsel : List (Expr lout TyBool))
        -> (lp : Proj lout (attributes lh)) -> RelRef rh -> (isel : List (Expr (rh :: lh :: cenv) TyBool))
        -> Lookup (OwnRow {r} (lh :: cenv) rh)
ownRowOf lh latoms lsel lp ref isel = case correlations isel of
  Missing => Missing
  Found cs => case correlatedRow cs 0 (attributes rh) of
    Missing => Missing
    Found row =>
      let fatoms = AtomsSnoc latoms (AtomRel ref)
          fsel : List (Expr (rh :: lout) TyBool)
          fsel = map (substExpr (SubstThin (Drop ThinId))) lsel
                   ++ map (substExpr (SubstKeep (SubstRow lp (SubstThin (atomsThin latoms))))) isel
          fp = thinProj (Drop ThinId) lp in
      case closureAt lh fatoms fsel fp BagHead (freshMask _) AtRoot of
        Done (Consistent f) =>
          let own = cast {to = Bits32} (length (atomsOf f) `minus` 1) in
          case filter (\a => atomPosition a == own) (atomsOf f) of
            (mine :: _) => sameOf row f mine (filter (\a => not (atomPosition a == own)) (atomsOf f))
            [] => Missing
        _ => Missing
  where
    sameOf : {0 q : SomeRel r} -> {0 at : RegionAt {r} q q} -> Proj (lh :: cenv) (attributes rh) -> Facts {r} q at -> AtomAt {r} q at -> List (AtomAt {r} q at) -> Lookup (OwnRow {r} (lh :: cenv) rh)
    sameOf _ _ _ [] = Missing
    sameOf row f mine (a :: as) = case sameRowOf f a mine of
      IsSameRow same => Found (MkOwnRow row same)
      DistinctRows => sameOf row f mine as

||| A test's right side read at the left row's own row: the inner test's right side with the one-atom region's columns
||| read as the left row's terms, with the evidence and the region's totality.
record OwnRead {0 r : Roster} (0 renv, lc : List (Heading r)) (0 ih : Heading r) (0 inner : Rel {r} renv lc ih) (0 th : Heading r) where
  constructor MkOwnRead
  tested : Rel {r} renv lc th
  0 ownRh : Heading r
  0 ev : OwnRow {r} lc ownRh
  0 regionTotal : relGrade inner = Total

-- The inner test's right side `t` read at the left row's own row, where the inner region is that row (OwnRow).
ownRead : (left : Rel {r} renv cenv lh) -> (inner : Rel renv (lh :: cenv) ih) -> (t : Rel renv (ih :: lh :: cenv) th)
       -> Lookup (OwnRead renv (lh :: cenv) ih inner th)
ownRead (Join lh0 latoms lsel lp _ _) inner@(Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ rh0 _ _))) isel ip _ _) t =
  case graded (relGrade inner) of
    MayRaises => Missing
    IsTotal tot => case ownRowOf {rh = rh0} lh0 latoms lsel lp ref isel of
      Found ev@(MkOwnRow row _) =>
        Found (MkOwnRead (instRel ThinId (SubstRow (substProj (SubstRow row (SubstThin ThinId)) ip) (SubstThin ThinId)) NoParams NoRows t) _ ev tot)
      Missing => Missing
ownRead _ _ _ = Missing

||| A test's right side as a test itself: a semijoin or antijoin of an inner side and its tested side; or a let bound
||| to one, read by a region of its one let atom under no condition (the existence of a row of the body is the
||| existence of a row of the bound: its head is unread by the enclosing test).
data InnerTest : {0 r : Roster} -> (0 renv, lc : List (Heading r)) -> Type where
  SemiInner : (inner : Rel {r} renv lc ih) -> (t : Rel renv (ih :: lc) th) -> InnerTest renv lc
  AntiInner : (inner : Rel {r} renv lc ih) -> (t : Rel renv (ih :: lc) th) -> InnerTest renv lc

innerTestOf : Rel {r} renv lc rh -> Lookup (InnerTest renv lc)
innerTestOf (DJoin DSemi inner t SemiOut _) = Found (SemiInner inner t)
innerTestOf (DJoin DAnti inner t AntiOut _) = Found (AntiInner inner t)
innerTestOf (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] _ _ _) _) = innerTestOf bound
innerTestOf _ = Missing

||| OwnRowTest: a semijoin or antijoin of a left region L whose right side is itself a test of a one-atom region r
||| (`r ⋉ T` or `r ▷ T`), r for every left row exactly the left row's own row (`OwnRow`), is a test of T read at that
||| row: L ▷ (r ▷ T) = L ⋉ T', L ⋉ (r ▷ T) = L ▷ T', L ⋉ (r ⋉ T) = L ⋉ T', L ▷ (r ⋉ T) = L ▷ T' (T' is T with r's columns
||| read as the left row's terms). For each left row r holds exactly one row, so ∃r. ¬∃T(r) is ¬∃T(ℓ) and ∃r. ∃T(r) is
||| ∃T(ℓ). A residual condition p on r would make it ¬p(ℓ) ∨ T(ℓ): no OwnRow then. Applies where r's region is total
||| (`OwnRowRegionTotal`: the contractum no longer evaluates it). Measure (pass `Existence`): the inner test's share and
||| its region's weight go; T's regions are kept.
export
ownRowTest : (q : Rel {r} renv cenv h) -> Contract OwnRowTest q
ownRowTest (DJoin DSemi left right SemiOut _) = case innerTestOf right of
  Found (SemiInner inner t) => case ownRead left inner t of
    Found (MkOwnRead t' _ ev tot) => Contractum (mkDJoin DSemi left t' SemiOut) (OwnRowRegionTotal ev tot) (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
    Missing => NoRedex
  Found (AntiInner inner t) => case ownRead left inner t of
    Found (MkOwnRead t' _ ev tot) => Contractum (mkDJoin DAnti left t' AntiOut) (OwnRowRegionTotal ev tot) (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
    Missing => NoRedex
  Missing => NoRedex
ownRowTest (DJoin DAnti left right AntiOut _) = case innerTestOf right of
  Found (SemiInner inner t) => case ownRead left inner t of
    Found (MkOwnRead t' _ ev tot) => Contractum (mkDJoin DAnti left t' AntiOut) (OwnRowRegionTotal ev tot) (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
    Missing => NoRedex
  Found (AntiInner inner t) => case ownRead left inner t of
    Found (MkOwnRead t' _ ev tot) => Contractum (mkDJoin DSemi left t' SemiOut) (OwnRowRegionTotal ev tot) (SameRows Refl) (SameKeys Refl) (SameLinks Refl)
    Missing => NoRedex
  Missing => NoRedex
ownRowTest _ = NoRedex
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 305fc53b4681a978b315efbc7da1500debd1cd38:compiler/plan/src/Grizzle/Opt/Rules/Existence.idr
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
