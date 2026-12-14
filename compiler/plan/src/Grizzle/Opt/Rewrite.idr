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
|||   original did not, requires it call-free (`Opt.Rules.Simplify.mayRaise`), and declines otherwise.
|||
||| Expression equality: the optimizer compares scalar terms only by `Logical.Expr.exprEq`, the one equality.
module Grizzle.Opt.Rewrite

import Grizzle.Base.Prelude
import Data.List.Elem
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Ice
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

--------------------------------------------------------------------------------------------------------------------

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

export
passName : PassId -> String
passName Simplify      = "Simplify"
passName Existence     = "Existence"
passName Decorrelation = "Decorrelation"
passName Keys          = "Keys"

||| Every rewrite the optimizer makes, named by the algebra (docs/names.md, layer A), indexed by the one pass that
||| tries it, so a derivation under one pass's environment can fire no other pass's rule. A rule's body and its
||| precondition decision live in `Opt.Rules` or `Opt.Decorrelate`; its identity, its axiom footprint and its
||| obligation type live here, so the certificate type and the coverage report never depend on a rule body.
public export
data RuleOf : PassId -> Type where
  ||| A region's selection without its conjuncts that are the literal true.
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
passRules Existence     = [SemijoinOverArms, SemijoinOneRow, SemijoinGate]
passRules Decorrelation = [DecorrelateIndependent, DecorrelateLateral]
passRules Keys          = [SelfJoinCollapse, KeyedAggregation]

||| Every rule is tried by its pass: a rule added to `RuleOf` and left out of `passRules` fails this clause.
export
0 ruleScheduled : (r : RuleOf p) -> Elem r (passRules p)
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
ruleTag DecorrelateLateral     = 17
ruleTag OrderOfOneRow          = 18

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
tagRule _  = MkRuleId OrderOfOneRow

0 ruleTagRoundtrip : (r : RuleOf p) -> tagRule (ruleTag r) = MkRuleId r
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

||| Two rules of one tag are one rule, so `Eq` and `Ord` by tag never merge two rules.
export
0 ruleTagInjective : (a : RuleOf p) -> (b : RuleOf p') -> ruleTag a = ruleTag b -> MkRuleId a = MkRuleId b
ruleTagInjective a b eq = trans (sym (ruleTagRoundtrip a)) (trans (cong tagRule eq) (ruleTagRoundtrip b))

||| The rule's name, as reports print it.
public export
ruleName : RuleOf p -> String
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
ruleName DecorrelateLateral     = "DecorrelateLateral"
ruleName OrderOfOneRow          = "OrderOfOneRow"

||| A rule's tag, whatever its pass.
public export
ruleIdTag : RuleId -> Bits32
ruleIdTag (MkRuleId r) = ruleTag r

||| A rule's name, whatever its pass.
public export
ruleIdName : RuleId -> String
ruleIdName (MkRuleId r) = ruleName r

export
Eq RuleId where
  a == b = ruleIdTag a == ruleIdTag b

export
Ord RuleId where
  compare a b = compare (ruleIdTag a) (ruleIdTag b)

--------------------------------------------------------------------------------------------------------------------
-- Axiom footprints

||| The PostgreSQL facts a rule's equivalence rests on beyond the IR's assumptions (the header): `AxUniqueKey` where a
||| rule reads a key as one row (two atoms of one key are one row, an aggregation grouped by a key has one row per
||| group, a set-headed right side whose head determines a key has one row per binding); `AxBuiltinNullity` where an
||| existence test becomes a predicate printed under NOT and OR.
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

--------------------------------------------------------------------------------------------------------------------
-- What a rule body finds

||| A rule body's answer at a term: no redex here; the contractum, which the body computed; or a state the builder's
||| normal form excludes (a stale mask, a constant row of the wrong arity), an internal compiler error, never a rule
||| that silently does not apply.
public export
data Contract : List Heading -> List Heading -> Heading -> Type where
  NoRedex      : Contract renv cenv h
  Contractum   : (q' : Rel renv cenv h) -> Contract renv cenv h
  Inconsistent : (why : Ice) -> Contract renv cenv h

||| `Contractum` is injective: one body's answer names one result.
export
0 contractumInjective : {0 a, b : Rel renv cenv h} -> Contractum a = Contractum b -> a = b
contractumInjective Refl = Refl
