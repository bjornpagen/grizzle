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
import Data.Nat
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Simplify

%default total

--------------------------------------------------------------------------------------------------------------------
-- Arms

||| An existence test's right side as Neon r22's structural precondition reads it: it holds a row exactly where a
||| predicate of the left row holds, or it stands as a test of its own.
public export
data ArmView : List Heading -> Heading -> Type where
  Reduces : Expr (l :: cenv) TyBool -> ArmView cenv l
  Stands  : ArmView cenv l

||| A right side reduces when it is a region of no atom: the one-row relation under its selection, one row where
||| the selection holds and none elsewhere (its head is unread by an existence test). An aggregation (one row even over
||| none), a limit, a let, a recursion, a union or a read of any relation stands.
export
armPredicate : Rel renv (l :: cenv) r -> ArmView cenv l
armPredicate (Join _ AtomsNil sel _ _ _) = Reduces (conjoin sel)
armPredicate _                           = Stands

||| The disjunction of the arms' predicates, the literal true where one arm's is (that arm holds a row for every left
||| row), so a collapse never adds a conjunct its arms did not outweigh (the Existence measure).
anyOf : NonEmpty (Expr ctx TyBool) -> Expr ctx TyBool
anyOf ps = if any (\p => exprConst p == Found True) (neToList ps) then ELit TyBool (LitBool True) else disjoin ps

||| A union's arms as Neon r22's structure reads them: every arm reduces, two predicates or more by the union's own
||| shape; or some arm stands.
data UnionView : List Heading -> Heading -> Type where
  AllReduce     : (p, p' : Expr (l :: cenv) TyBool) -> (ps : List (Expr (l :: cenv) TyBool)) -> UnionView cenv l
  SomeArmStands : UnionView cenv l

||| The arms after the first two: every one reduces, with its predicate; or some arm stands.
data RestView : List Heading -> Heading -> Type where
  AllRestReduce  : List (Expr (l :: cenv) TyBool) -> RestView cenv l
  SomeRestStands : RestView cenv l

restReduce : List (Rel renv (l :: cenv) r) -> RestView cenv l
restReduce [] = AllRestReduce []
restReduce (a :: as) = case armPredicate a of
  Stands    => SomeRestStands
  Reduces p => case restReduce as of
    AllRestReduce ps => AllRestReduce (p :: ps)
    SomeRestStands   => SomeRestStands

unionView : Rel renv (l :: cenv) r -> Rel renv (l :: cenv) r -> List (Rel renv (l :: cenv) r) -> UnionView cenv l
unionView a b rest = case (armPredicate a, armPredicate b, restReduce rest) of
  (Reduces p, Reduces p', AllRestReduce ps) => AllReduce p p' ps
  _                                         => SomeArmStands

--------------------------------------------------------------------------------------------------------------------
-- Selections of the left side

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

||| A test's predicate moved into its left side's selection: only one that may not call, since a conjunct of the left's
||| selection is evaluated on rows the test never saw (PostgreSQL orders a region's conjuncts as it likes), and a
||| literal true or false would drop it.
proposeMoved : Rel renv cenv l -> Expr (l :: cenv) TyBool -> Contract renv cenv l
proposeMoved left pr = if exprMayCall pr then NoRedex else proposeRestrict left pr

||| SemijoinOneRow: left semijoin R, R holding a row exactly where p holds of the left row, is the selection of the left
||| side by p; the antijoin, by not p. Each left row is kept by the selection exactly where the test kept it. A p that
||| may call stands as its test.
export
semijoinOneRow : (q : Rel renv cenv h) -> Contract renv cenv h
semijoinOneRow (DJoin DSemi left right SemiOut _) = case armPredicate right of
  Reduces p => proposeMoved left p
  Stands    => NoRedex
semijoinOneRow (DJoin DAnti left right AntiOut _) = case armPredicate right of
  Reduces p => proposeMoved left (exprNot p)
  Stands    => NoRedex
semijoinOneRow _ = NoRedex

||| SemijoinOverArms: left semijoin (A union B ...) keeps a left row exactly where some arm holds a row for it, so where
||| every arm reduces it is the selection by the disjunction of their predicates; the antijoin, by its negation. A union
||| with an arm that stands is left: the lowering prints a reduced arm as its predicate beside the standing arms' tests,
||| so no set operation is sent under the test either way. Arms whose predicates may call stand: their disjunction
||| would move each call into the left's selection, and `anyOf` drops every arm beside one that is literally true.
export
semijoinOverArms : (q : Rel renv cenv h) -> Contract renv cenv h
semijoinOverArms (DJoin DSemi left (FacetUnion a b rest _) SemiOut _) = case unionView a b rest of
  AllReduce p p' ps => if any exprMayCall (p :: p' :: ps) then NoRedex else proposeRestrict left (anyOf (MkNonEmpty p (p' :: ps)))
  SomeArmStands     => NoRedex
semijoinOverArms (DJoin DAnti left (FacetUnion a b rest _) AntiOut _) = case unionView a b rest of
  AllReduce p p' ps => if any exprMayCall (p :: p' :: ps) then NoRedex else proposeRestrict left (exprNot (anyOf (MkNonEmpty p (p' :: ps))))
  SomeArmStands     => NoRedex
semijoinOverArms _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Gates

||| A region's conjuncts split once: none reads only correlation rows (nothing rebuilt), or the gates, those that read
||| none of its atoms (strengthened out of the atom rows), and the rest, each in its order, every conjunct in one of the
||| two (the count the Existence measure reads).
data GateSplit : {0 cenv, out : List Heading} -> Thin cenv out -> List (Expr out TyBool) -> Type where
  NoGates  : {0 cenv, out : List Heading} -> {0 t : Thin cenv out} -> {0 sel : List (Expr out TyBool)} -> GateSplit t sel
  HasGates : {0 cenv, out : List Heading} -> {0 t : Thin cenv out} -> {0 sel : List (Expr out TyBool)}
          -> (g : Expr cenv TyBool) -> (gs : List (Expr cenv TyBool)) -> (kept : List (Expr out TyBool))
          -> (0 counted : S (Prelude.List.length gs) + Prelude.List.length kept = Prelude.List.length sel)
          -> GateSplit t sel

partitionGates : (t : Thin cenv out) -> (sel : List (Expr out TyBool)) -> GateSplit t sel
partitionGates _ [] = NoGates
partitionGates t (e :: es) = case (strengthenExpr t e, partitionGates t es) of
  (Strong g, NoGates)                => HasGates g [] es Refl
  (Strong g, HasGates g1 gs ks n)    => HasGates g (g1 :: gs) ks (cong S n)
  (ReadsDropped, NoGates)            => NoGates
  (ReadsDropped, HasGates g gs ks n) =>
    HasGates g gs (e :: ks) (trans (sym (plusSuccRightSucc (S (length gs)) (length ks))) (cong S n))

||| SemijoinGate: the conjuncts of a semijoin's right region that read none of its atoms read only correlation rows, the
||| left row among them: the region holds a row for a left row exactly where those conjuncts hold and the region without
||| them holds one, so they are a selection of the left side (main's gated tests: a sub-plan is never started at a row
||| its own one-time condition already rejects). A semijoin keeps or drops each left row, so bags are kept. An antijoin's
||| gates are a disjunction with its test, not a selection, and stay. Applies where the region has an atom (with none,
||| `SemijoinOneRow` takes the whole test) and a gate, and may not raise (`mayRaise`: a gate would then
||| skip its evaluation at rows it rejects, or evaluate a gate where the region's atoms held no row).
export
semijoinGate : (q : Rel renv cenv h) -> Contract renv cenv h
semijoinGate (DJoin DSemi left (Join r AtomsNil sel p sb _) SemiOut _) = NoRedex
semijoinGate (DJoin DSemi left (Join r atoms sel p sb m) SemiOut _) =
  if mayRaise (Join r atoms sel p sb m) then NoRedex
  else case partitionGates (atomsThin atoms) sel of
    NoGates               => NoRedex
    HasGates g gs kept _  => case restrict left (conjoin (g :: gs)) of
      Restricted left' =>
        Contractum (mkDJoin DSemi left' (mkJoin r atoms kept p sb) SemiOut)
      TestStands => NoRedex
semijoinGate _ = NoRedex
