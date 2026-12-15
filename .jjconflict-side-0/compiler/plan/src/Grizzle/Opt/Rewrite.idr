||| The optimizer's rules: their identities, the PostgreSQL facts each rests on, and what a rule body finds at a term.
|||
||| Architecture v6 section 3.4 and directive section 6 (lane REWRITE). A rule body is a total function from a term to
||| its `Contract`: no redex, the contractum, or an inconsistency the builder's normal form excludes. The body is the
||| one authority for its result: `Opt.Rules.Contraction env r q q'` holds only where rule `r`'s body computes `q'` from `q`
||| under `env`, so no side condition can be paired with another result of the same heading
||| (`Opt.Rules.contractionFunctional`). What a contraction does not carry is a proof that the body is sound: that is a theorem about
||| the body over the IR's denotation, mechanized so far only for the pure bag algebra of selection, projection, inner
||| join and union-all (compiler/plan/test BagTheory); every IR instance is validated by the oracle, replayed from
||| its rule, environment and redex, until its rule is mechanized.
|||
||| What every rule assumes of the IR, by name (the assumptions table, lane REWRITE):
|||
||| - scalars total: every scalar term evaluates without an error wherever it stands. Scalar.Registry states each
|||   function's preconditions; at this revision no pass discharges them, so this is an unverified assumption, and a
|||   rule that moves, repeats or drops a scalar's evaluation rests on it;
||| - no NULL: the IR holds none, so every predicate is two-valued (printed under `AxBuiltinNullity`);
||| - calls observable: a declared set-returning call (`AtomCall`), and a let-bound relation read by `AtomLet`, may raise,
|||   so no rule drops, adds or repeats one's evaluation: each rule that discards a subterm, or evaluates one where the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
|||   original did not, requires it call-free (`Opt.Rules.Simplify.mayRaise`), and declines otherwise.
=======
|||   original did not, holds the erased proof that it is total (`relGrade`, `RaiseSafe`, a contractum's obligation by
|||   its rule), and declines otherwise.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
|||   original did not, holds the erased proof that it is total (`relGrade`, `RaiseSafe`, a contractum's obligation by
|||   its rule), and declines otherwise.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
|||   original did not, holds the erased proof that it is total (`relGrade`, `RaiseSafe`, a contractum's obligation by
|||   its rule), and declines otherwise.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
|||   original did not, holds the erased proof that it is total (`relGrade`, `RaiseSafe`, a contractum's obligation by
|||   its rule), and declines otherwise.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||
||| Expression equality: the optimizer compares scalar terms only by `Logical.Expr.exprEq`, the one equality.
module Grizzle.Opt.Rewrite

import Grizzle.Base.Prelude
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Elem
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Ice
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Opt.Inclusion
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

%default total

--------------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The rules

||| Every rewrite the optimizer makes, named by the algebra (docs/names.md, layer A). A rule's body and its precondition
||| decision live in `Opt.Rules` or `Opt.Decorrelate`; its identity, its axiom footprint and its obligation type live
||| here, so the certificate type and the coverage report never depend on a rule body.
public export
data RuleId : Type where
  ||| A region's selection without its conjuncts that are the literal true.
  SelectTrue             : RuleId
  ||| A region one of whose conjuncts is the literal false is the empty relation of its heading.
  SelectFalse            : RuleId
  ||| A region's selection with each conjunct once (`exprEq`): conjunction is idempotent.
  SelectDuplicate        : RuleId
  ||| A region with an atom of no row is the empty relation of its heading.
  EmptyRegion            : RuleId
  ||| A one-row constant atom of a region is read as its literals: the atom goes, its row's terms stand for its
  ||| columns.
  ConstantRow            : RuleId
  ||| An empty arm of a union is dropped; a union left with one arm is that arm.
  EmptyArm               : RuleId
  ||| A dependent join over an empty left side, and an inner or semijoin over an empty right side, is empty; an
  ||| antijoin over an empty right side is its left side.
  EmptyDependentJoin     : RuleId
  ||| An aggregation with a grouping term, or an order and limit, over an empty input is empty.
  EmptyInput             : RuleId
  ||| A let whose bound relation is empty: the body with every read of it replaced by the empty atom of its heading.
  EmptyBinding           : RuleId
  ||| A let its body never reads is its body.
  LetDead                : RuleId
  ||| A let bound to a region and read once, by an atom of a region, is fused into that region: the atom is
  ||| replaced by the bound region's atoms, its selection joins the reader's, and the reader reads the atom's columns
  ||| through the bound region's head (main's fusion, R01).
  RegionFusion           : RuleId
  ||| Two atoms of one region that are one row in every row of the region (one relation, every column of one key
  ||| in one class of the region's closure) are one atom (main's R03.keyJoin).
  SelfJoinCollapse       : RuleId
  ||| An aggregation whose grouping terms determine a key of its input has one row per group: it is a region over
  ||| the input that reads each aggregate at its one row.
  KeyedAggregation       : RuleId
  ||| A semijoin whose right side holds a row exactly where a predicate of the left row holds (a region of no
  ||| atom, or of one constant row) is the selection of the left side by that predicate; the antijoin, by its negation.
  SemijoinOneRow         : RuleId
  ||| A semijoin over a union every arm of which reduces as in `SemijoinOneRow` is the selection by the disjunction of
  ||| the arms' predicates; the antijoin, by its negation (FACET-LOWER, Neon r22).
  SemijoinOverArms       : RuleId
  ||| The conjuncts of a semijoin's right region that read none of its atoms (predicates of the left row) are a selection
  ||| of the left side: the right side holds a row for a left row exactly where they hold and the rest of it holds one.
  SemijoinGate           : RuleId
  ||| A dependent join whose right side reads nothing of the left row is an uncorrelated join of the two.
  DecorrelateIndependent : RuleId
  ||| A dependent join over a left side with no proved cap whose right side is a region is that region with the left
  ||| side as one more atom (lateral region fusion: not Neumann's domain rule, which joins back over a domain).
  DecorrelateLateral      : RuleId

||| The rule's stable tag (coverage reports and logs sort by it).
public export
ruleTag : RuleId -> Bits32
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Passes and their rules

||| The optimizer's passes.
public export
data PassId : Type where
  ||| Selection constants and duplicates, emptiness, dead lets and region fusion.
  Simplify      : PassId
  ||| Existence tests collapsed into selections, and split into their independent factors.
  Existence     : PassId
  ||| Dependent joins unnested.
  Decorrelation : PassId
  ||| Two atoms that are one row merged; aggregations keyed by their input's key read as regions.
  Keys          : PassId

||| Every rewrite the optimizer makes, named by the algebra (docs/names.md, layer A), indexed by the one pass that
||| tries it, so a derivation under one pass's environment can fire no other pass's rule. A rule's body and its
||| precondition decision live in `Opt.Rules` or `Opt.Decorrelate`; its identity, its axiom footprint and its
||| obligation type live here, so the certificate type and the coverage report never depend on a rule body.
public export
data RuleOf : PassId -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| A region's selection without its conjuncts that are the literal true.
=======
  ||| A region's selection without its conjuncts that hold in every row: the literal true, a column or a literal equated
  ||| with itself.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A region's selection without its conjuncts that hold in every row: the literal true, a column or a literal equated
  ||| with itself.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A region's selection without its conjuncts that hold in every row: the literal true, a column or a literal equated
  ||| with itself.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  SelectTrue             : RuleOf Simplify
  ||| A region one of whose conjuncts is the literal false is the empty relation of its heading.
  SelectFalse            : RuleOf Simplify
  ||| A region's selection with each conjunct once (`exprEq`): conjunction is idempotent.
  SelectDuplicate        : RuleOf Simplify
  ||| A region with an atom of no row is the empty relation of its heading.
  EmptyRegion            : RuleOf Simplify
  ||| A one-row constant atom of a region is read as its literals: the atom goes, its row's terms stand for its
  ||| columns.
  ConstantRow            : RuleOf Simplify
  ||| An empty arm of a union is dropped; a union left with one arm is that arm.
  EmptyArm               : RuleOf Simplify
  ||| A dependent join over an empty left side, and an inner or semijoin over an empty right side, is empty; an
  ||| antijoin over an empty right side is its left side.
  EmptyDependentJoin     : RuleOf Simplify
  ||| An aggregation with a grouping term, or an order and limit, over an empty input is empty.
  EmptyInput             : RuleOf Simplify
  ||| A let whose bound relation is empty: the body with every read of it replaced by the empty atom of its heading.
  EmptyBinding           : RuleOf Simplify
  ||| A let its body never reads is its body.
  LetDead                : RuleOf Simplify
  ||| A let bound to a region and read once, by an atom of a region, is fused into that region: the atom is
  ||| replaced by the bound region's atoms, its selection joins the reader's, and the reader reads the atom's columns
  ||| through the bound region's head (main's fusion, R01).
  RegionFusion           : RuleOf Simplify
  ||| An exact order with no limit over a term proved to hold at most one row (Analysis.Bounds.outerCap) is that term:
  ||| one row is in every order.
  OrderOfOneRow          : RuleOf Simplify
  ||| A semijoin whose right side holds a row exactly where a predicate of the left row holds (a region of no
  ||| atom, or of one constant row) is the selection of the left side by that predicate; the antijoin, by its negation.
  SemijoinOneRow         : RuleOf Existence
  ||| A semijoin over a union every arm of which reduces as in `SemijoinOneRow` is the selection by the disjunction of
  ||| the arms' predicates; the antijoin, by its negation (FACET-LOWER, Neon r22).
  SemijoinOverArms       : RuleOf Existence
  ||| The conjuncts of a semijoin's right region that read none of its atoms (predicates of the left row) are a selection
  ||| of the left side: the right side holds a row for a left row exactly where they hold and the rest of it holds one.
  SemijoinGate           : RuleOf Existence
  ||| A semijoin `let b = (L ⋉ R) in σ π (b)` is a read of R alone, its filters and head on R's row, where an inclusion R ⊆ L
  ||| holding at the statement carries every column of L the read reads, and R's correlation with L is the
  ||| inclusion's on a key of L, R holding at most one row per L row (`Opt.Inclusion`: join elimination by inclusion).
  SemijoinByInclusion    : RuleOf Existence
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A semijoin or antijoin whose right side is itself a test of a one-atom region holding, for every left row, exactly
  ||| the left row's own row (a residual-free correlation over a key the left region holds: `OwnRow`) is a test of the
  ||| inner test's right side read at that row, the kinds composed (L ▷ (r ▷ T) = L ⋉ T').
  OwnRowTest             : RuleOf Existence
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A dependent join whose right side reads nothing of the left row is an uncorrelated join of the two.
  DecorrelateIndependent : RuleOf Decorrelation
  ||| A dependent join over a left side with no proved cap whose right side is a region is that region with the left
  ||| side as one more atom (lateral region fusion: not Neumann's domain rule, which joins back over a domain).
  DecorrelateLateral     : RuleOf Decorrelation
  ||| Two atoms of one region that are one row in every row of the region (one relation, every column of one key
  ||| in one class of the region's closure) are one atom (main's R03.keyJoin).
  SelfJoinCollapse       : RuleOf Keys
  ||| An aggregation whose grouping terms determine a key of its input has one row per group: it is a region over
  ||| the input that reads each aggregate at its one row.
  KeyedAggregation       : RuleOf Keys

||| A pass's rules in the order it tries them.
public export
passRules : (p : PassId) -> List (RuleOf p)
passRules Simplify =
  [ SelectFalse, EmptyRegion, EmptyInput, EmptyDependentJoin, EmptyArm, EmptyBinding, SelectTrue, SelectDuplicate
  , ConstantRow, LetDead, RegionFusion, OrderOfOneRow ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
passRules Existence     = [SemijoinOverArms, SemijoinOneRow, SemijoinGate, SemijoinByInclusion]
=======
passRules Existence     = [SemijoinOverArms, SemijoinOneRow, SemijoinGate, SemijoinByInclusion, OwnRowTest]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
passRules Existence     = [SemijoinOverArms, SemijoinOneRow, SemijoinGate, SemijoinByInclusion, OwnRowTest]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
passRules Existence     = [SemijoinOverArms, SemijoinOneRow, SemijoinGate, SemijoinByInclusion, OwnRowTest]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
passRules Decorrelation = [DecorrelateIndependent, DecorrelateLateral]
passRules Keys          = [SelfJoinCollapse, KeyedAggregation]

||| Every rule is tried by its pass: a rule added to `RuleOf` and left out of `passRules` fails this clause.
export
0 ruleScheduled : (rl : RuleOf p) -> Elem rl (passRules p)
ruleScheduled SelectFalse            = Here
ruleScheduled EmptyRegion            = There Here
ruleScheduled EmptyInput             = There (There Here)
ruleScheduled EmptyDependentJoin     = There (There (There Here))
ruleScheduled EmptyArm               = There (There (There (There Here)))
ruleScheduled EmptyBinding           = There (There (There (There (There Here))))
ruleScheduled SelectTrue             = There (There (There (There (There (There Here)))))
ruleScheduled SelectDuplicate        = There (There (There (There (There (There (There Here))))))
ruleScheduled ConstantRow            = There (There (There (There (There (There (There (There Here)))))))
ruleScheduled LetDead                = There (There (There (There (There (There (There (There (There Here))))))))
ruleScheduled RegionFusion           = There (There (There (There (There (There (There (There (There (There Here)))))))))
ruleScheduled OrderOfOneRow          =
  There (There (There (There (There (There (There (There (There (There (There Here))))))))))
ruleScheduled SemijoinOverArms       = Here
ruleScheduled SemijoinOneRow         = There Here
ruleScheduled SemijoinGate           = There (There Here)
ruleScheduled SemijoinByInclusion    = There (There (There Here))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
ruleScheduled OwnRowTest             = There (There (There (There Here)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ruleScheduled OwnRowTest             = There (There (There (There Here)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ruleScheduled OwnRowTest             = There (There (There (There Here)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ruleScheduled DecorrelateIndependent = Here
ruleScheduled DecorrelateLateral     = There Here
ruleScheduled SelfJoinCollapse       = Here
ruleScheduled KeyedAggregation       = There Here

||| A rule of any pass, as reports and certificates list it.
public export
data RuleId : Type where
  MkRuleId : {0 p : PassId} -> RuleOf p -> RuleId

||| The rule's stable tag (coverage reports and logs sort by it).
public export
ruleTag : RuleOf p -> Bits32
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
ruleTag SelectTrue             = 0
ruleTag SelectFalse            = 1
ruleTag SelectDuplicate        = 2
ruleTag EmptyRegion            = 3
ruleTag ConstantRow            = 4
ruleTag EmptyArm               = 5
ruleTag EmptyDependentJoin     = 6
ruleTag EmptyInput             = 7
ruleTag EmptyBinding           = 8
ruleTag LetDead                = 9
ruleTag RegionFusion           = 10
ruleTag SelfJoinCollapse       = 11
ruleTag KeyedAggregation       = 12
ruleTag SemijoinOneRow         = 13
ruleTag SemijoinOverArms       = 14
ruleTag SemijoinGate           = 15
ruleTag DecorrelateIndependent = 16
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ruleTag DecorrelateLateral      = 17

||| The rule's name, as reports print it.
public export
ruleName : RuleId -> String
ruleName SelectTrue             = "SelectTrue"
ruleName SelectFalse            = "SelectFalse"
ruleName SelectDuplicate        = "SelectDuplicate"
ruleName EmptyRegion            = "EmptyRegion"
ruleName ConstantRow            = "ConstantRow"
ruleName EmptyArm               = "EmptyArm"
ruleName EmptyDependentJoin     = "EmptyDependentJoin"
ruleName EmptyInput             = "EmptyInput"
ruleName EmptyBinding           = "EmptyBinding"
ruleName LetDead                = "LetDead"
ruleName RegionFusion           = "RegionFusion"
ruleName SelfJoinCollapse       = "SelfJoinCollapse"
ruleName KeyedAggregation       = "KeyedAggregation"
ruleName SemijoinOneRow         = "SemijoinOneRow"
ruleName SemijoinOverArms       = "SemijoinOverArms"
ruleName SemijoinGate           = "SemijoinGate"
ruleName DecorrelateIndependent = "DecorrelateIndependent"
ruleName DecorrelateLateral      = "DecorrelateLateral"

export
Eq RuleId where
  a == b = ruleTag a == ruleTag b

export
Ord RuleId where
  compare a b = compare (ruleTag a) (ruleTag b)
=======
ruleTag DecorrelateLateral     = 17
ruleTag OrderOfOneRow          = 18
ruleTag SemijoinByInclusion    = 19
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ruleTag DecorrelateLateral     = 17
ruleTag OrderOfOneRow          = 18
ruleTag SemijoinByInclusion    = 19
ruleTag OwnRowTest             = 20
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The rule a tag names, at compile time only (erased: nothing decodes a tag at run time). It exists to prove
||| `ruleTag` injective, so a tag reused by a new rule fails `ruleTagRoundtrip`'s clause for it.
0 tagRule : Bits32 -> RuleId
tagRule 0  = MkRuleId SelectTrue
tagRule 1  = MkRuleId SelectFalse
tagRule 2  = MkRuleId SelectDuplicate
tagRule 3  = MkRuleId EmptyRegion
tagRule 4  = MkRuleId ConstantRow
tagRule 5  = MkRuleId EmptyArm
tagRule 6  = MkRuleId EmptyDependentJoin
tagRule 7  = MkRuleId EmptyInput
tagRule 8  = MkRuleId EmptyBinding
tagRule 9  = MkRuleId LetDead
tagRule 10 = MkRuleId RegionFusion
tagRule 11 = MkRuleId SelfJoinCollapse
tagRule 12 = MkRuleId KeyedAggregation
tagRule 13 = MkRuleId SemijoinOneRow
tagRule 14 = MkRuleId SemijoinOverArms
tagRule 15 = MkRuleId SemijoinGate
tagRule 16 = MkRuleId DecorrelateIndependent
tagRule 17 = MkRuleId DecorrelateLateral
tagRule 18 = MkRuleId OrderOfOneRow
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
tagRule _  = MkRuleId SemijoinByInclusion
=======
tagRule 19 = MkRuleId SemijoinByInclusion
tagRule _  = MkRuleId OwnRowTest
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
tagRule 19 = MkRuleId SemijoinByInclusion
tagRule _  = MkRuleId OwnRowTest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tagRule 19 = MkRuleId SemijoinByInclusion
tagRule _  = MkRuleId OwnRowTest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

0 ruleTagRoundtrip : (rl : RuleOf p) -> tagRule (ruleTag rl) = MkRuleId rl
ruleTagRoundtrip SelectTrue             = Refl
ruleTagRoundtrip SelectFalse            = Refl
ruleTagRoundtrip SelectDuplicate        = Refl
ruleTagRoundtrip EmptyRegion            = Refl
ruleTagRoundtrip ConstantRow            = Refl
ruleTagRoundtrip EmptyArm               = Refl
ruleTagRoundtrip EmptyDependentJoin     = Refl
ruleTagRoundtrip EmptyInput             = Refl
ruleTagRoundtrip EmptyBinding           = Refl
ruleTagRoundtrip LetDead                = Refl
ruleTagRoundtrip RegionFusion           = Refl
ruleTagRoundtrip SelfJoinCollapse       = Refl
ruleTagRoundtrip KeyedAggregation       = Refl
ruleTagRoundtrip SemijoinOneRow         = Refl
ruleTagRoundtrip SemijoinOverArms       = Refl
ruleTagRoundtrip SemijoinGate           = Refl
ruleTagRoundtrip DecorrelateIndependent = Refl
ruleTagRoundtrip DecorrelateLateral     = Refl
ruleTagRoundtrip OrderOfOneRow          = Refl
ruleTagRoundtrip SemijoinByInclusion    = Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
ruleTagRoundtrip OwnRowTest             = Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ruleTagRoundtrip OwnRowTest             = Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ruleTagRoundtrip OwnRowTest             = Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Two rules of one tag are one rule, so `Eq` and `Ord` by tag never merge two rules.
export
0 ruleTagInjective : (a : RuleOf p) -> (b : RuleOf p') -> ruleTag a = ruleTag b -> MkRuleId a = MkRuleId b
ruleTagInjective a b eq = trans (sym (ruleTagRoundtrip a)) (trans (cong tagRule eq) (ruleTagRoundtrip b))

||| A rule's tag, whatever its pass.
public export
ruleIdTag : RuleId -> Bits32
ruleIdTag (MkRuleId rl) = ruleTag rl

export
Eq RuleId where
  a == b = ruleIdTag a == ruleIdTag b

export
Ord RuleId where
  compare a b = compare (ruleIdTag a) (ruleIdTag b)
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
-- Axiom footprints

||| The PostgreSQL facts a rule's equivalence rests on beyond the IR's assumptions (the header): `AxUniqueKey` where a
||| rule reads a key as one row (two atoms of one key are one row, an aggregation grouped by a key has one row per
||| group, a set-headed right side whose head determines a key has one row per binding); `AxBuiltinNullity` where an
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| existence test becomes a predicate printed under NOT and OR.
public export
ruleAxioms : RuleId -> List PgAxiomId
ruleAxioms SelectTrue             = []
ruleAxioms SelectFalse            = []
ruleAxioms SelectDuplicate        = []
ruleAxioms EmptyRegion            = []
ruleAxioms ConstantRow            = []
ruleAxioms EmptyArm               = []
ruleAxioms EmptyDependentJoin     = []
ruleAxioms EmptyInput             = []
ruleAxioms EmptyBinding           = []
ruleAxioms LetDead                = []
ruleAxioms RegionFusion           = []
ruleAxioms SelfJoinCollapse       = [AxUniqueKey]
ruleAxioms KeyedAggregation       = [AxUniqueKey]
ruleAxioms SemijoinOneRow         = [AxBuiltinNullity]
ruleAxioms SemijoinOverArms       = [AxBuiltinNullity]
ruleAxioms SemijoinGate           = []
ruleAxioms DecorrelateIndependent = []
ruleAxioms DecorrelateLateral     = [AxUniqueKey]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| existence test becomes a predicate printed under NOT and OR; for join elimination by inclusion, `AxForeignKey` (an
||| inclusion checked at each statement) and, for one checked at commit, that a statement reads committed rows and its
||| transaction's earlier writes (`AxRcSingleStmtSnapshot`, `AxEarlierWritesVisible`) and that a probe's parent lock
||| is held to commit (`AxLocksHeldToCommit`).
public export
ruleAxioms : RuleId -> List PgAxiomId
ruleAxioms (MkRuleId SelectTrue)             = []
ruleAxioms (MkRuleId SelectFalse)            = []
ruleAxioms (MkRuleId SelectDuplicate)        = []
ruleAxioms (MkRuleId EmptyRegion)            = []
ruleAxioms (MkRuleId ConstantRow)            = []
ruleAxioms (MkRuleId EmptyArm)               = []
ruleAxioms (MkRuleId EmptyDependentJoin)     = []
ruleAxioms (MkRuleId EmptyInput)             = []
ruleAxioms (MkRuleId EmptyBinding)           = []
ruleAxioms (MkRuleId LetDead)                = []
ruleAxioms (MkRuleId RegionFusion)           = []
ruleAxioms (MkRuleId SelfJoinCollapse)       = [AxUniqueKey]
ruleAxioms (MkRuleId KeyedAggregation)       = [AxUniqueKey]
ruleAxioms (MkRuleId SemijoinOneRow)         = [AxBuiltinNullity]
ruleAxioms (MkRuleId SemijoinOverArms)       = [AxBuiltinNullity]
ruleAxioms (MkRuleId SemijoinGate)           = []
ruleAxioms (MkRuleId DecorrelateIndependent) = []
ruleAxioms (MkRuleId DecorrelateLateral)     = [AxUniqueKey]
ruleAxioms (MkRuleId OrderOfOneRow)          = [AxUniqueKey]
ruleAxioms (MkRuleId SemijoinByInclusion)    = [AxUniqueKey, AxForeignKey, AxRcSingleStmtSnapshot, AxEarlierWritesVisible, AxLocksHeldToCommit]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
ruleAxioms (MkRuleId OwnRowTest)             = [AxUniqueKey]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ruleAxioms (MkRuleId OwnRowTest)             = [AxUniqueKey]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ruleAxioms (MkRuleId OwnRowTest)             = [AxUniqueKey]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

--------------------------------------------------------------------------------------------------------------------
-- What may raise

||| Whether evaluating a term may raise an error other than a registry scalar's (assumed total, the header): `MayRaise`
||| for a declared call, as an atom or in a scalar term, a let read (its binding is not in view), or a limit that may be
||| negative; `Total` otherwise. Every grade below is public, so a grade of a closed term reduces where a contraction's
||| obligation (`RaiseSafe`) states it.
public export
data RaiseGrade = Total | MayRaise

||| Two evaluations' grade: total exactly when both are.
public export
alsoRaise : RaiseGrade -> RaiseGrade -> RaiseGrade
alsoRaise Total    g = g
alsoRaise MayRaise _ = MayRaise

public export
atomGrade : Atom {r} renv cenv h -> RaiseGrade
atomGrade (AtomRel _)      = Total
atomGrade (AtomDerived _)  = Total
atomGrade (AtomLet _ _)    = MayRaise
atomGrade (AtomRows _ _)   = Total
atomGrade (AtomValues _ _) = Total
atomGrade (AtomCall _ _ _) = MayRaise

mutual
  ||| A scalar term's grade: it may raise where it calls a declared function (`ECall`), whose totality the registry does
  ||| not state.
  public export
  exprGrade : Expr {r} ctx tp -> RaiseGrade
  exprGrade (ECol _ _)          = Total
  exprGrade (EParam _ _)        = Total
  exprGrade (EClaim _)          = Total
  exprGrade (ELit _ _)          = Total
  exprGrade ETransactionTime    = Total
  exprGrade (EStamp _ _ _)      = MayRaise
  exprGrade (EApply _ as)       = argsGrade as
  exprGrade (ECall _ _ _)       = MayRaise
  exprGrade (EAnd x y ys)       = alsoRaise (exprGrade x) (alsoRaise (exprGrade y) (exprsGrade ys))
  exprGrade (EOr x y ys)        = alsoRaise (exprGrade x) (alsoRaise (exprGrade y) (exprsGrade ys))
  exprGrade (ENot x)            = exprGrade x
  exprGrade (ECond c a b)       = alsoRaise (exprGrade c) (alsoRaise (exprGrade a) (exprGrade b))
  exprGrade (EIn x _ _)         = exprGrade x
  exprGrade (ESumTag _ x)       = exprGrade x
  exprGrade (ESumField x _ _ _) = exprGrade x
  exprGrade (ESumMake _ _ as)   = namedGrade as
  exprGrade (ECases x a as)     = alsoRaise (exprGrade x) (alsoRaise (caseGrade a) (casesGrade as))

  public export
  argsGrade : Args {r} ctx ts -> RaiseGrade
  argsGrade ArgNil         = Total
  argsGrade (ArgCons x xs) = alsoRaise (exprGrade x) (argsGrade xs)

  public export
  namedGrade : NamedArgs {r} ctx -> RaiseGrade
  namedGrade NamedNil             = Total
  namedGrade (NamedCons _ _ x xs) = alsoRaise (exprGrade x) (namedGrade xs)

  public export
  exprsGrade : List (Expr {r} ctx tp) -> RaiseGrade
  exprsGrade []        = Total
  exprsGrade (x :: xs) = alsoRaise (exprGrade x) (exprsGrade xs)

  public export
  caseGrade : CaseArm {r} ctx tp -> RaiseGrade
  caseGrade (MkCaseArm _ x) = exprGrade x

  public export
  casesGrade : List (CaseArm {r} ctx tp) -> RaiseGrade
  casesGrade []        = Total
  casesGrade (a :: as) = alsoRaise (caseGrade a) (casesGrade as)

builtinGrade : Builtin ctx f -> RaiseGrade
builtinGrade (BRest t s) = alsoRaise (exprGrade t) (exprGrade s)
builtinGrade (BSplit t _) = exprGrade t
builtinGrade (BSplitLast t _) = exprGrade t
builtinGrade (BTokens t) = exprGrade t
builtinGrade (BSeries l h) = alsoRaise (exprGrade l) (exprGrade h)
builtinGrade (BSumArm _ c _ _) = exprGrade c

public export
atomsGrade : Atoms {r} renv cenv out -> RaiseGrade
atomsGrade AtomsNil           = Total
atomsGrade (AtomsSnoc rest a) = alsoRaise (atomGrade a) (atomsGrade rest)
-- a builtin's functions raise on no argument of their types (substr, strpos, string_to_array, generate_series of
-- int8): it raises where its arguments do
atomsGrade (AtomsBuiltin rest b hd) = alsoRaise (builtinGrade b) (atomsGrade rest)

public export
projGrade : Proj {r} ctx fs -> RaiseGrade
projGrade ProjNil         = Total
projGrade (ProjCons x xs) = alsoRaise (exprGrade x) (projGrade xs)

public export
groupingGrade : Grouping {r} ctx fs -> RaiseGrade
groupingGrade GroupNil               = Total
groupingGrade (GroupKey x rest)      = alsoRaise (exprGrade x) (groupingGrade rest)
groupingGrade (GroupAgg _ x _ rest)  = alsoRaise (exprGrade x) (groupingGrade rest)

||| The grade of a grouping's count arguments alone: a count of one row is 1 whatever its argument, so reading it as a
||| region drops exactly these evaluations.
public export
countArgsGrade : Grouping {r} ctx fs -> RaiseGrade
countArgsGrade GroupNil                     = Total
countArgsGrade (GroupKey _ rest)            = countArgsGrade rest
countArgsGrade (GroupAgg AggCount x _ rest) = alsoRaise (exprGrade x) (countArgsGrade rest)
countArgsGrade (GroupAgg _ _ _ rest)        = countArgsGrade rest

public export
orderGrade : OrderBy {r} ctx -> RaiseGrade
orderGrade (MkOrderBy k ks) = alsoRaise (keyGrade k) (keysGrade ks)
  where
    keyGrade : OrderKey {r} ctx -> RaiseGrade
    keyGrade (MkOrderKey x _) = exprGrade x
    keysGrade : List (OrderKey {r} ctx) -> RaiseGrade
    keysGrade []        = Total
    keysGrade (k :: ks) = alsoRaise (keyGrade k) (keysGrade ks)

||| A limit's grade: PostgreSQL refuses a negative one (2201W) before it reads a row of its input, so a limit that is
||| not a literal at least zero (a parameter, an outer row's term, a negative literal) may raise.
public export
limitGrade : Limit {r} cenv -> RaiseGrade
limitGrade Unlimited                         = Total
limitGrade (LimitTo (ELit _ (LitInteger n))) = if n < 0 then MayRaise else Total
limitGrade (LimitTo _)                       = MayRaise

public export
doutGrade : DOut {r} k cenv l rh h -> RaiseGrade
doutGrade SemiOut        = Total
doutGrade AntiOut        = Total
doutGrade (InnerOut _ p) = projGrade p
doutGrade (MarkOut _ p)  = projGrade p

mutual
  ||| A term's grade: every evaluation it makes.
  public export
  relGrade : Rel {r} renv cenv h -> RaiseGrade
  relGrade (Join _ atoms sel p _ _)   = alsoRaise (atomsGrade atoms) (alsoRaise (exprsGrade sel) (projGrade p))
  relGrade (GroupBy _ input g _)      = alsoRaise (relGrade input) (groupingGrade g)
  relGrade (OrderLimit input spec _)  =
    alsoRaise (relGrade input) (alsoRaise (orderGrade (specOrder spec)) (limitGrade (specLimit spec)))
  relGrade (FacetUnion a b rest _)    = alsoRaise (relGrade a) (alsoRaise (relGrade b) (armsGrade rest))
  relGrade (Fix base arm _)           = alsoRaise (relGrade base) (relGrade arm)
  relGrade (Let bound body _)         = alsoRaise (relGrade bound) (relGrade body)
  relGrade (DJoin _ left right out _) = alsoRaise (relGrade left) (alsoRaise (relGrade right) (doutGrade out))

  public export
  armsGrade : List (Rel {r} renv cenv h) -> RaiseGrade
  armsGrade []        = Total
  armsGrade (a :: as) = alsoRaise (relGrade a) (armsGrade as)

||| The grade of an existence test's arms read as predicates: a region of no atom's selection; any other arm stands as
||| its own test, which no rule reads as a predicate.
public export
armPredicateGrade : Rel {r} renv cenv h -> RaiseGrade
armPredicateGrade (Join _ AtomsNil sel _ _ _) = exprsGrade sel
armPredicateGrade _                           = MayRaise

public export
armsPredicateGrade : List (Rel {r} renv cenv h) -> RaiseGrade
armsPredicateGrade []        = Total
armsPredicateGrade (a :: as) = alsoRaise (armPredicateGrade a) (armsPredicateGrade as)

||| A region's own terms' grade, its atoms aside: its selection's and its head's; any other term's is its whole grade.
public export
regionTermsGrade : Rel {r} renv cenv h -> RaiseGrade
regionTermsGrade (Join _ _ sel p _ _) = alsoRaise (exprsGrade sel) (projGrade p)
regionTermsGrade q                    = relGrade q

||| A grade decided, with the equation a contraction's obligation takes.
public export
data Graded : RaiseGrade -> Type where
  IsTotal   : (0 isTot : g = Total) -> Graded g
  MayRaises : Graded g

public export
graded : (g : RaiseGrade) -> Graded g
graded Total    = IsTotal Refl
graded MayRaise = MayRaises

--------------------------------------------------------------------------------------------------------------------
-- What a contraction may not drop

||| A union's arms after a rule dropped some: each arm is kept, or dropped where it is total.
public export
data DroppedTotal : List (Rel {r} renv cenv h) -> List (Rel renv cenv h) -> Type where
  NoneLeft   : DroppedTotal {r} [] []
  KeptArm    : DroppedTotal xs ks -> DroppedTotal {r} (x :: xs) (x :: ks)
  DroppedArm : (0 isTot : relGrade x = Total) -> DroppedTotal xs ks -> DroppedTotal {r} (x :: xs) ks

||| What an existence rule did with the test's left side: selected it (each left row still evaluated, by the
||| selection), or emptied it, where it is total.
public export
data LeftFate : Rel {r} renv cenv l -> Type where
  LeftSelected : {0 renv, cenv : List (Heading r)} -> {0 l : (Heading r)} -> {0 left : Rel {r} renv cenv l} -> LeftFate {r} left
  LeftEmptied  : {0 renv, cenv : List (Heading r)} -> {0 l : (Heading r)} -> {0 left : Rel {r} renv cenv l}
              -> (0 isTot : relGrade left = Total) -> LeftFate left

||| A contraction's obligation, by its rule: each evaluation the rule drops, moves or repeats is total. Every
||| constructor names the one subterm its rule touches, so a contractum dropping a subterm that may raise is no term
||| (OptTest's dropRaisingBad); a rule that touches no such evaluation (a literal true, a duplicate conjunct, a constant
||| row, one of two reads of one row) says so by its own constructor, which no other rule can take.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The evidence that a test's one-atom region over relation X is, for every left row, exactly one row: the left
||| row's own row of X. Its selection is the correlation alone (no residual condition on the atom's row), every column
||| of the atom equated with a term of the left row (`row`, the atom's row as those terms), and the region fused into
||| the left one (its atom one more atom of the left region, its correlation read through the left head) proves the
||| atom one row with an atom of the left region (`Analysis.Closure.sameRowOf`: one relation of distinct rows, a key's
||| columns in one class), so that row exists and is the only one (Opt.Rules.Existence.ownRowTest).
public export
data OwnRow : {0 r : Roster} -> (0 lc : List (Heading r)) -> (0 rh : Heading r) -> Type where
  MkOwnRow : {0 q : SomeRel r} -> {0 at : RegionAt {r} q q} -> {0 x, y : AtomAt {r} q at}
          -> (row : Proj {r} lc (attributes rh)) -> (0 same : SameRow {r} q at x y) -> OwnRow {r} lc rh

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data RaiseSafe : {0 p : PassId} -> RuleOf p -> Rel {r} renv cenv h -> Rel renv cenv h -> Type where
  ||| The whole redex is total: nothing it evaluates may raise.
  RedexTotal       : (0 isTot : relGrade q = Total) -> RaiseSafe {r} rl q q'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  DropsLiteralTrue : RaiseSafe {r} SelectTrue q q'
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A conjunct dropped holds in every row (Opt.Rules.Simplify.holdsAlways): the literal true, or a literal or a column
  ||| equated with itself, the column one of an atom grizzle never stores or binds a NULL in (no column is nullable, a
  ||| rows parameter refuses a NULL element, no outer join exists, and an aggregation without a grouping admits count
  ||| alone), since `x = x` over a NULL is NULL, which a filter reads as false. Evaluating it raises nothing.
  DropsAlwaysTrue  : RaiseSafe {r} SelectTrue q q'
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DropsDuplicate   : RaiseSafe {r} SelectDuplicate q q'
  ReadsConstantRow : RaiseSafe {r} ConstantRow q q'
  CollapsesOneRow  : RaiseSafe {r} SelfJoinCollapse q q'
  DropsTotalArms   : {0 kept : List (Rel {r} renv cenv h)} -> (0 dropped : DroppedTotal (a :: b :: rest) kept)
                  -> RaiseSafe EmptyArm (FacetUnion a b rest m) q'
  AntiRightTotal   : (0 isTot : relGrade right = Total) -> RaiseSafe {r} EmptyDependentJoin (DJoin DAnti left right AntiOut m) q'
  EmptyBoundTotal  : (0 isTot : relGrade bound = Total) -> RaiseSafe {r} EmptyBinding (Let bound body m) q'
  DeadBoundTotal   : (0 isTot : relGrade bound = Total) -> RaiseSafe {r} LetDead (Let bound body m) q'
  FusedHeadTotal   : (0 isTot : projGrade bhead = Total)
                  -> RaiseSafe {r} RegionFusion (Let (Join l batoms bsel bhead bsb bm) body m) q'
  OrderKeysTotal   : (0 isTot : orderGrade (specOrder spec) = Total) -> RaiseSafe {r} OrderOfOneRow (OrderLimit input spec m) q'
  CountArgsTotal   : (0 isTot : countArgsGrade g = Total) -> RaiseSafe {r} KeyedAggregation (GroupBy hd input g m) q'
  ArmPredicateTotal : (0 isTot : exprsGrade {r} {ctx = l :: cenv} {tp = TyBool} sel = Total) -> (0 fate : LeftFate {r} left)
                   -> RaiseSafe {r} SemijoinOneRow (DJoin k left (Join rh AtomsNil sel p sb rm) out m) q'
  ArmsPredicateTotal : (0 isTot : armsPredicateGrade (a :: b :: rest) = Total) -> (0 fate : LeftFate {r} left)
                    -> RaiseSafe {r} SemijoinOverArms (DJoin k left (FacetUnion a b rest um) out m) q'
  GateRegionTotal  : (0 isTot : relGrade {r} right = Total) -> (0 fate : LeftFate {r} left)
                  -> RaiseSafe {r} SemijoinGate (DJoin k left right out m) q'
  IndependentSidesTotal : (0 lt : relGrade {r} left = Total) -> (0 rt : relGrade {r} right = Total)
                       -> RaiseSafe {r} DecorrelateIndependent (DJoin DInner left right out m) q'
  LateralSidesTotal : (0 lt : relGrade {r} left = Total) -> (0 rt : relGrade {r} right = Total)
                   -> RaiseSafe {r} DecorrelateLateral (DJoin DInner left right out m) q'
  ||| SemijoinByInclusion: the evidence that the let reads R alone, its contractum the read that evidence builds; the
  ||| let's bound term is total (the read no longer evaluates L's rows R holds no row for, nor R's rows under them),
  ||| and so are the body's selection and head (the read evaluates them under R's filters). The body's read of the let
  ||| is the bound term itself, in view.
  ReadsInnerByInclusion : {0 renv, cenv : List (Heading r)} -> {0 l, h : Heading r} -> {0 bound : Rel {r} renv cenv l}
                       -> {0 body : Rel {r} (l :: renv) cenv h} -> {0 m : MaskOf (maskUnion (relMask bound) (relMask body))}
                       -> {0 w : Prior} -> {0 incs : List (Holding r w)}
                       -> (0 ev : Eliminates incs (Let bound body m))
                       -> (0 boundTot : relGrade {r} bound = Total) -> (0 bodyTot : regionTermsGrade body = Total)
                       -> RaiseSafe {r} SemijoinByInclusion (Let bound body m) (eliminated ev)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| OwnRowTest: the inner region is the left row's own row (`OwnRow`) and total (the contractum no longer evaluates it).
  OwnRowRegionTotal : {0 lc : List (Heading r)} -> {0 rh, ih : Heading r} -> {0 renv' : List (Heading r)} -> {0 inner : Rel {r} renv' lc ih}
                   -> (0 ev : OwnRow {r} lc rh) -> (0 tot : relGrade {r} inner = Total) -> RaiseSafe {r} OwnRowTest q q'
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| OwnRowTest: the inner region is the left row's own row (`OwnRow`) and total (the contractum no longer evaluates it).
  OwnRowRegionTotal : {0 lc : List (Heading r)} -> {0 rh, ih : Heading r} -> {0 renv' : List (Heading r)} -> {0 inner : Rel {r} renv' lc ih}
                   -> (0 ev : OwnRow {r} lc rh) -> (0 tot : relGrade {r} inner = Total) -> RaiseSafe {r} OwnRowTest q q'
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| OwnRowTest: the inner region is the left row's own row (`OwnRow`) and total (the contractum no longer evaluates it).
  OwnRowRegionTotal : {0 lc : List (Heading r)} -> {0 rh, ih : Heading r} -> {0 renv' : List (Heading r)} -> {0 inner : Rel {r} renv' lc ih}
                   -> (0 ev : OwnRow {r} lc rh) -> (0 tot : relGrade {r} inner = Total) -> RaiseSafe {r} OwnRowTest q q'
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The empty relation of a heading: a region over one constant atom of no row, with the identity head (a bag
||| head: no row to remove).
export
emptyOf : {0 renv, cenv : List (Heading r)} -> (hd : (Heading r)) -> Rel {r} renv cenv hd
emptyOf hd = mkJoin hd (AtomsSnoc AtomsNil (AtomValues hd [])) [] (identityProj {ctx = cenv} hd) BagHead

--------------------------------------------------------------------------------------------------------------------
-- What a contraction may not change: a set's rows

||| Whether a projection reads column `c` of row 0 (the region's one atom) as one of its terms.
public export
projReadsCol : Nat -> Proj {r} ctx fs -> Bool
projReadsCol _ ProjNil = False
projReadsCol c (ProjCons (ECol (MkRowIx Z _) (MkColIx c' _ _)) rest) = c == c' || projReadsCol c rest
projReadsCol c (ProjCons _ rest) = projReadsCol c rest

||| A total key of a term's rows, by its form: a region over one relation whose head reads every column of one of its
||| keys holds each row once, bag head or not (a selection only removes rows).
public export
keyedHead : Rel {r} renv cenv h -> Bool
keyedHead (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef _ _ ks _))) _ p _ _) =
  any (\k => all (\c => projReadsCol c p) (neToList k)) (neToList ks)
keyedHead _ = False

||| A contraction's rows: the redex's own (a set stays a set, a bag a bag); none (the empty form); or a set's DISTINCT
||| dropped where the contractum's form proves its rows distinct (`keyedHead`). So no rule reads a bag as a set, nor
||| drops a set's DISTINCT on a bag (OptTest's bagAsSetBad, dropDistinctBagBad).
public export
data RowsKept : Rel {r} renv cenv h -> Rel renv cenv h -> Type where
  SameRows        : (0 same : rowsOf q' = rowsOf q) -> RowsKept {r} q q'
  Emptied         : {0 renv, cenv : List (Heading r)} -> {0 hd : (Heading r)} -> {0 q : Rel {r} renv cenv hd} -> RowsKept q (emptyOf {renv} {cenv} hd)
  DistinctDropped : (0 wasSet : rowsOf q = SetHead) -> (0 keyed : keyedHead q' = True) -> RowsKept {r} q q'

--------------------------------------------------------------------------------------------------------------------
--------------------------------------------------------------------------------------------------------------------
-- What a contraction may not lose: its redex's keys

||| A key of a term's rows by its form: its whole heading (a set's rows are distinct), or the output columns at these
||| positions.
public export
data Key = WholeHeading | KeyCols (List Nat)

||| Whether key `k'` is within key `k` (a key holds of any superset of its columns): every key is within the whole
||| heading, and the whole heading is within no column list.
public export
within : Key -> Key -> Bool
within WholeHeading WholeHeading = True
within WholeHeading (KeyCols _)  = False
within (KeyCols _)  WholeHeading = True
within (KeyCols c)  (KeyCols d)  = all (\x => elem x d) c

||| Whether each key of `ks` is entailed by a key of `ks'` (one within it).
public export
keysEntailed : List Key -> List Key -> Bool
keysEntailed []        _   = True
keysEntailed (k :: ks) ks' = any (\k' => within k' k) ks' && keysEntailed ks ks'

||| The head position reading column `c` of row 0 (a region's one atom), from position `i`.
public export
headPosition : Nat -> (i : Nat) -> Proj {r} ctx fs -> Lookup Nat
headPosition _ _ ProjNil = Missing
headPosition c i (ProjCons (ECol (MkRowIx Z _) (MkColIx c' _ _)) rest) = if c == c' then Found i else headPosition c (S i) rest
headPosition c i (ProjCons _ rest) = headPosition c (S i) rest

||| A relation key's columns as the head's positions, where the head reads every one.
public export
keyThrough : Proj {r} ctx fs -> List Nat -> Lookup (List Nat)
keyThrough _ [] = Found []
keyThrough p (c :: cs) = case (headPosition c 0 p, keyThrough p cs) of
  (Found i, Found is) => Found (i :: is)
  _                   => Missing

public export
keysThrough : Proj {r} ctx fs -> List (NonEmpty Nat) -> List Key
keysThrough _ [] = []
keysThrough p (k :: ks) = case keyThrough p (neToList k) of
  Found is => KeyCols is :: keysThrough p ks
  Missing  => keysThrough p ks

||| A region's keys from its one atom: a relation's keys whose columns its head reads; none for any other region.
public export
atomKeys : Atoms {r} renv cenv out -> Proj out fs -> List Key
atomKeys (AtomsSnoc AtomsNil (AtomRel (MkRelRef _ _ ks _))) p = keysThrough p (neToList ks)
atomKeys _ _ = []

public export
setKeys : SetOrBag -> List Key
setKeys SetHead = [WholeHeading]
setKeys BagHead = []

||| An aggregation's grouping terms' positions in its head.
public export
groupPositions : Nat -> Grouping {r} ctx fs -> List Nat
groupPositions _ GroupNil = []
groupPositions i (GroupKey _ rest) = i :: groupPositions (S i) rest
groupPositions i (GroupAgg _ _ _ rest) = groupPositions (S i) rest

||| A term's keys by its form: a set its whole heading, a region over one relation the keys its head reads, an
||| aggregation its grouping terms (none: one row, the empty key), an order and limit, a let body or an existence test
||| its input's; an inner dependent join none.
public export
formKeys : Rel {r} renv cenv h -> List Key
formKeys (Join _ atoms _ p sb _)     = setKeys sb ++ atomKeys atoms p
formKeys (GroupBy _ _ g _)           = [KeyCols (groupPositions 0 g)]
formKeys (OrderLimit input _ _)      = formKeys input
formKeys (FacetUnion _ _ _ _)        = [WholeHeading]
formKeys (Fix _ _ _)                 = [WholeHeading]
formKeys (Let _ body _)              = formKeys body
formKeys (DJoin DSemi left _ _ _)    = formKeys left
formKeys (DJoin DAnti left _ _ _)    = formKeys left
formKeys (DJoin DInner _ _ _ _)      = []
formKeys (DJoin DMark _ _ _ _)       = []

||| A contraction's keys: every key its redex's form states, its contractum's states too. The same keys (the form
||| unchanged where keys live); a set's whole heading kept by a set; each key entailed by one of the contractum's
||| (decided where a rule moves atoms); none needed of the empty form; or, for an aggregation read as a region, the
||| closure's proof that its grouping terms fix every atom of the region (a key the region's form does not show).
public export
data KeysKept : Rel {r} renv cenv h -> Rel renv cenv h -> Type where
  SameKeys     : (0 same : formKeys q' = formKeys q) -> KeysKept {r} q q'
  SetKeeps     : (0 isSet : rowsOf q' = SetHead) -> (0 whole : formKeys q = [WholeHeading]) -> KeysKept {r} q q'
  EntailedKeys : (0 entailed : keysEntailed (formKeys q) (formKeys q') = True) -> KeysKept {r} q q'
  EmptiedKeys  : {0 renv, cenv : List (Heading r)} -> {0 hd : (Heading r)} -> {0 q : Rel {r} renv cenv hd}
              -> KeysKept q (emptyOf {renv} {cenv} hd)
  ClosureKeyed : {0 sq : SomeRel r} -> {0 sub : SomeRel r} -> {0 at : RegionAt {r} sq sub} -> {0 outs : List (RegionTerm sq at)}
              -> (0 unique : UniqueOutput sq at outs) -> KeysKept {r} (GroupBy hd (Join l atoms sel p sb rm) g gm) q'

||| Whether every digest link of `ls` is one of `ls'`.
public export
linksEntailed : List (DigestOf {r} h) -> List (DigestOf h) -> Bool
linksEntailed ls ls' = all (\l => elem l ls') ls

||| A contraction's digest links: every link its redex's head carries (`headDigests`: a declared digest and the field it
||| digests, copied from one row), its contractum's carries too, so a reader that seeks by the digest still finds the
||| text's rows. The same links (the head's form unchanged where links live); each decided among the contractum's
||| (where a rule moves atoms or arms); or none needed of the empty form, which holds no row.
public export
data LinksKept : Rel {r} renv cenv h -> Rel renv cenv h -> Type where
  SameLinks     : (0 same : headDigests q' = headDigests q) -> LinksKept {r} q q'
  EntailedLinks : (0 entailed : linksEntailed (headDigests q) (headDigests q') = True) -> LinksKept {r} q q'
  EmptiedLinks  : {0 renv, cenv : List (Heading r)} -> {0 hd : (Heading r)} -> {0 q : Rel {r} renv cenv hd}
               -> LinksKept q (emptyOf {renv} {cenv} hd)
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
-- What a rule body finds

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A rule body's answer at a term: no redex here; the contractum, which the body computed; or a state the builder's
||| normal form excludes (a stale mask, a constant row of the wrong arity), an internal compiler error, never a rule
||| that silently does not apply.
public export
data Contract : List Heading -> List Heading -> Heading -> Type where
  NoRedex      : Contract renv cenv h
  Contractum   : (q' : Rel renv cenv h) -> Contract renv cenv h
  Inconsistent : (why : String) -> Contract renv cenv h

||| `Contractum` is injective: one body's answer names one result.
export
0 contractumInjective : {0 a, b : Rel renv cenv h} -> Contractum a = Contractum b -> a = b
contractumInjective Refl = Refl
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A rule body's answer at a term: no redex here; the contractum, which the body computed, with the proofs (erased)
||| of its rule's obligation at the redex and of its rows kept; or a state the builder's normal form excludes, an
||| internal compiler error, never a rule that silently does not apply.
public export
data Contract : {0 p : PassId} -> RuleOf p -> Rel {r} renv cenv h -> Type where
  NoRedex      : Contract {r} rl q
  Contractum   : (q' : Rel {r} renv cenv h) -> (0 safe : RaiseSafe rl q q') -> (0 rows : RowsKept q q')
              -> (0 keys : KeysKept q q') -> (0 links : LinksKept q q') -> Contract rl q
  Inconsistent : (why : Ice) -> Contract {r} rl q

||| `Contractum` is injective: one body's answer names one result.
export
0 contractumInjective : {0 a, b : Rel renv cenv h} -> {0 s : RaiseSafe rl q a} -> {0 t : RaiseSafe rl q b}
                     -> {0 u : RowsKept q a} -> {0 v : RowsKept q b} -> {0 w : KeysKept q a} -> {0 x : KeysKept q b}
                     -> {0 y : LinksKept q a} -> {0 z : LinksKept q b}
                     -> Contractum {rl} {q} a s u w y = Contractum {rl} {q} b t v x z -> a = b
contractumInjective Refl = Refl

||| A contractum whose digest links are decided against its redex's, where its rule moved atoms or arms (its head's
||| form keeps none of them by construction): a contractum losing a link broke its rule, an internal compiler error,
||| never a silent decline.
export
linked : {q : Rel {r} renv cenv h} -> (q' : Rel renv cenv h) -> (0 safe : RaiseSafe rl q q') -> (0 rows : RowsKept q q')
      -> (0 keys : KeysKept q q') -> Contract rl q
linked q' safe rows keys with (linksEntailed (headDigests q) (headDigests q')) proof kept
  _ | True  = Contractum q' safe rows keys (EntailedLinks kept)
  _ | False = Inconsistent (MkIce InOptPasses (Rejected DigestLinkLost WholeInstallation))

||| A contractum whose keys and digest links are decided against its redex's, where its rule moved atoms (its form
||| keeps none of them by construction): a contractum losing a key or a link broke its rule, an internal compiler
||| error, never a silent decline.
export
entailing : {q : Rel {r} renv cenv h} -> (q' : Rel renv cenv h) -> (0 safe : RaiseSafe rl q q') -> (0 rows : RowsKept q q')
         -> Contract rl q
entailing q' safe rows with (keysEntailed (formKeys q) (formKeys q')) proof kept
  _ | True  = linked q' safe rows (EntailedKeys kept)
  _ | False = Inconsistent (MkIce InOptPasses (Rejected KeysLost WholeInstallation))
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
