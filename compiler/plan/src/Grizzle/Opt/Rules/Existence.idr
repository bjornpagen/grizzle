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
||| A selection is added to a left side that is a match region, as one more conjunct. A left side of any other form
||| keeps its test: wrapping it in a region of its own would add a node for every collapse, and the logical builder puts
||| a region at a dependent join's left wherever a selection can stand.
|||
||| Measure (pass `Existence`, `Opt.Passes`): the sum over semijoins and antijoins of one plus the weight of every region
||| in the right side (its atoms of at least one row, two per conjunct). A collapse removes its node's term and adds at
||| most one conjunct to a region its removed right side outweighed; a gate moves at least one conjunct out of its node's
||| right side and adds at most one to the left.
module Grizzle.Opt.Rules.Existence

import Grizzle.Base.Prelude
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

||| A right side reduces when it is a match region of no atom: the one-row relation under its selection, one row where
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

||| The predicates of every arm, when every arm reduces.
allReduce : List (Rel renv (l :: cenv) r) -> Lookup (List (Expr (l :: cenv) TyBool))
allReduce [] = Found []
allReduce (a :: as) = case (armPredicate a, allReduce as) of
  (Reduces p, Found ps) => Found (p :: ps)
  _                     => Missing

--------------------------------------------------------------------------------------------------------------------
-- Selections of the left side

||| Whether an atom may read a set-returning call: a call is a declared function whose totality the registry does not
||| state, so a rewrite that stops evaluating it at some row moves its error (Neon r22's "no error moved" holds of
||| scalars, not of declared calls). A let atom's binding is not in view here, so it counts as one that may.
atomMayCall : Atom renv cenv h -> Bool
atomMayCall (AtomRel _)        = False
atomMayCall (AtomLet _ _)      = True
atomMayCall (AtomRows _ _)     = False
atomMayCall (AtomValues _ _)   = False
atomMayCall (AtomCall _ _ _)   = True

hasCall : Atoms renv cenv out -> Bool
hasCall AtomsNil          = False
hasCall (AtomsSnoc rest a) = atomMayCall a || hasCall rest

mutual
  ||| Whether a relation may read a set-returning call anywhere in it.
  mayCall : Rel renv cenv h -> Bool
  mayCall (Join _ atoms _ _ _ _)       = hasCall atoms
  mayCall (GroupBy _ input _ _)        = mayCall input
  mayCall (OrderLimit _ input _ _ _)   = mayCall input
  mayCall (FacetUnion a b rest _)      = mayCall a || mayCall b || armsMayCall rest
  mayCall (Fix base arm _)             = mayCall base || mayCall arm
  mayCall (Let bound body _)           = mayCall bound || mayCall body
  mayCall (DJoin _ left right _ _)     = mayCall left || mayCall right

  armsMayCall : List (Rel renv cenv h) -> Bool
  armsMayCall []        = False
  armsMayCall (a :: as) = mayCall a || armsMayCall as

||| What a test's left side becomes under a predicate of its row: itself where the predicate is the literal true; the
||| empty relation where it is the literal false and the left side may read no call (whose error emptying it would
||| drop); a match region with one more conjunct, read through its head (a
||| selection of a projection is the projection of the selection, for sets and bags alike). Missing for a left side of
||| another form.
export
restrict : Rel renv cenv l -> Expr (l :: cenv) TyBool -> Lookup (Rel renv cenv l)
restrict left pr = case exprConst pr of
  Found True  => Found left
  Found False => if mayCall left then Missing else case headingOfRel left of
    MkHeadingOf l => Found (emptyOf l)
  Missing => case left of
    Join hd atoms sel p sb _ => Found (mkJoin hd atoms (sel ++ [substExpr (throughHead atoms p) pr]) p sb)
    _                        => Missing

proposeRestrict : (0 pre : RulePrecond r) -> {0 q : Rel renv cenv l} -> Rel renv cenv l -> Expr (l :: cenv) TyBool
               -> Attempt r q
proposeRestrict pre left pr = case restrict left pr of
  Found q' => Proposes (MkProposal q' pre)
  Missing  => NotApplicable

||| SemijoinOneRow: left semijoin R, R holding a row exactly where p holds of the left row, is the selection of the left
||| side by p; the antijoin, by not p. Each left row is kept by the selection exactly where the test kept it.
export
semijoinOneRow : (q : Rel renv cenv h) -> Attempt SemijoinOneRow q
semijoinOneRow (DJoin DSemi left right SemiOut _) = case armPredicate right of
  Reduces p => proposeRestrict OneRowRight left p
  Stands    => NotApplicable
semijoinOneRow (DJoin DAnti left right AntiOut _) = case armPredicate right of
  Reduces p => proposeRestrict OneRowRight left (exprNot p)
  Stands    => NotApplicable
semijoinOneRow _ = NotApplicable

||| SemijoinOverArms: left semijoin (A union B ...) keeps a left row exactly where some arm holds a row for it, so where
||| every arm reduces it is the selection by the disjunction of their predicates; the antijoin, by its negation. A union
||| with an arm that stands is left: the lowering prints a reduced arm as its predicate beside the standing arms' tests,
||| so no set operation is sent under the test either way.
export
semijoinOverArms : (q : Rel renv cenv h) -> Attempt SemijoinOverArms q
semijoinOverArms (DJoin DSemi left (FacetUnion a b rest _) SemiOut _) = case allReduce (a :: b :: rest) of
  Found (p :: ps) => case checkBool (S (length ps) >= 2) of
    IsTrue two => proposeRestrict (ArmsReduce (S (length ps)) two) left (anyOf (MkNonEmpty p ps))
    IsFalse _  => Inconsistent "a union of fewer than two arms"
  _ => NotApplicable
semijoinOverArms (DJoin DAnti left (FacetUnion a b rest _) AntiOut _) = case allReduce (a :: b :: rest) of
  Found (p :: ps) => case checkBool (S (length ps) >= 2) of
    IsTrue two => proposeRestrict (ArmsReduce (S (length ps)) two) left (exprNot (anyOf (MkNonEmpty p ps)))
    IsFalse _  => Inconsistent "a union of fewer than two arms"
  _ => NotApplicable
semijoinOverArms _ = NotApplicable

--------------------------------------------------------------------------------------------------------------------
-- Gates

||| Whether a conjunct of a region of `n` atoms reads none of them (rows below n are atoms).
readsNoAtom : (n : Nat) -> Expr out TyBool -> Bool
readsNoAtom n e = all (\(row, _) => row >= n) (exprCols e)

||| SemijoinGate: the conjuncts of a semijoin's right region that read none of its atoms read only correlation rows, the
||| left row among them: the region holds a row for a left row exactly where those conjuncts hold and the region without
||| them holds one, so they are a selection of the left side (main's gated tests: a sub-plan is never started at a row
||| its own one-time condition already rejects). A semijoin keeps or drops each left row, so bags are kept. An antijoin's
||| gates are a disjunction with its test, not a selection, and stay. Applies where the region has an atom (with none,
||| `SemijoinOneRow` takes the whole test) and a gate, and may read no set-returning call (`hasCall`: a gate would then
||| skip its evaluation at rows it rejects).
export
semijoinGate : (q : Rel renv cenv h) -> Attempt SemijoinGate q
semijoinGate (DJoin DSemi left (Join r atoms sel p sb _) SemiOut _) =
  let n = atomsCount atoms
      gates = filter (readsNoAtom n) sel
      kept = filter (not . readsNoAtom n) sel
  in if n == 0 || hasCall atoms then NotApplicable
     else case checkBool (length gates > 0) of
       IsFalse _   => NotApplicable
       IsTrue some => case strengthenList (atomsThin atoms) gates of
         ListReadDropped => Inconsistent "a conjunct reading no atom that reads an atom row"
         StrongList gs => case restrict left (conjoin gs) of
           Found left' =>
             Proposes (MkProposal (mkDJoin DSemi left' (mkJoin r atoms kept p sb) SemiOut) (Gates (length gates) some))
           Missing => NotApplicable
semijoinGate _ = NotApplicable
