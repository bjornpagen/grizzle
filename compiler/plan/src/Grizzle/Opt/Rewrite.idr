||| The optimizer's certificates: what a rewrite of the logical IR is, which rule made it, which PostgreSQL facts it
||| rests on, and whether it changed anything.
|||
||| Architecture v6 section 3.4 and section 12.3 (lane C-OPT). One semantics: `Rewritten axs q1 q2` says `q1` and `q2`
||| denote the same finite K-relation (`Oracle.Semantics`) wherever the PostgreSQL facts `axs` hold. Its constructors
||| are private to this module, so a certificate is minted only by `applyRule` (one rule instance, its precondition at
||| quantity 0). The trust boundary is stated plainly: a precondition states what the rule body decided, not a proof
||| relating the two terms, so a certificate is as strong as the body that proposed it, and every instance is validated
||| by the oracle (`Oracle.Validate`: the normalizer, then the small-model check) until its rule is mechanized. A
||| mechanized rule replaces its obligation by one indexed by both terms and carrying its `SemEquiv` proof; no rule is
||| mechanized yet, and the denotation lives in the test-only oracle package, which the compiler's packages do not
||| import.
|||
||| Every rewrite reports whether it changed the term (`RewriteOut`): `Unchanged` carries nothing; `Changed` carries the
||| new term, its certificate and the instance the oracle validates (`Oracle.Validate`). A pass counts these reports,
||| so its fixed point has a measure (`Opt.Passes`), never a re-comparison of whole terms.
|||
||| Expression equality: the optimizer compares scalar terms only by `Logical.Expr.exprEq`, the one equality (canonical
||| keys, type and typmod part of the term); its one relaxation, reading refinement types as their base types, is
||| `Logical.Expr.exprEqUnder`, never a second equality here.
module Grizzle.Opt.Rewrite

import Grizzle.Base.Prelude
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure

%default total

--------------------------------------------------------------------------------------------------------------------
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
  ||| A dependent join over a left side with no proved cap is evaluated by Neumann's domain rule: the right side once
  ||| over the domain of the left columns it reads, then joined back to the left side at those columns.
  DecorrelateDomain      : RuleId

||| The rule's stable tag (coverage reports and logs sort by it).
public export
ruleTag : RuleId -> Bits32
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
ruleTag DecorrelateDomain      = 17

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
ruleName DecorrelateDomain      = "DecorrelateDomain"

export
Eq RuleId where
  a == b = ruleTag a == ruleTag b

export
Ord RuleId where
  compare a b = compare (ruleTag a) (ruleTag b)

||| Every rule, in tag order. The coverage report reads this list, so a rule no corpus instance fired is reported as
||| uncovered, never missing.
public export
allRules : List RuleId
allRules =
  [ SelectTrue, SelectFalse, SelectDuplicate, EmptyRegion, ConstantRow, EmptyArm, EmptyDependentJoin, EmptyInput
  , EmptyBinding, LetDead, RegionFusion, SelfJoinCollapse, KeyedAggregation, SemijoinOneRow, SemijoinOverArms
  , SemijoinGate, DecorrelateIndependent, DecorrelateDomain ]

||| A rule by its tag: the inverse of `ruleTag` (`ruleTagInjective`), so two rules never share a tag and `Eq`, `Ord` and
||| the coverage maps keyed by tag tell every rule apart.
public export
ruleFromTag : Bits32 -> Lookup RuleId
ruleFromTag 0  = Found SelectTrue
ruleFromTag 1  = Found SelectFalse
ruleFromTag 2  = Found SelectDuplicate
ruleFromTag 3  = Found EmptyRegion
ruleFromTag 4  = Found ConstantRow
ruleFromTag 5  = Found EmptyArm
ruleFromTag 6  = Found EmptyDependentJoin
ruleFromTag 7  = Found EmptyInput
ruleFromTag 8  = Found EmptyBinding
ruleFromTag 9  = Found LetDead
ruleFromTag 10 = Found RegionFusion
ruleFromTag 11 = Found SelfJoinCollapse
ruleFromTag 12 = Found KeyedAggregation
ruleFromTag 13 = Found SemijoinOneRow
ruleFromTag 14 = Found SemijoinOverArms
ruleFromTag 15 = Found SemijoinGate
ruleFromTag 16 = Found DecorrelateIndependent
ruleFromTag 17 = Found DecorrelateDomain
ruleFromTag _  = Missing

export
0 ruleTagInjective : (r : RuleId) -> ruleFromTag (ruleTag r) = Found r
ruleTagInjective SelectTrue             = Refl
ruleTagInjective SelectFalse            = Refl
ruleTagInjective SelectDuplicate        = Refl
ruleTagInjective EmptyRegion            = Refl
ruleTagInjective ConstantRow            = Refl
ruleTagInjective EmptyArm               = Refl
ruleTagInjective EmptyDependentJoin     = Refl
ruleTagInjective EmptyInput             = Refl
ruleTagInjective EmptyBinding           = Refl
ruleTagInjective LetDead                = Refl
ruleTagInjective RegionFusion           = Refl
ruleTagInjective SelfJoinCollapse       = Refl
ruleTagInjective KeyedAggregation       = Refl
ruleTagInjective SemijoinOneRow         = Refl
ruleTagInjective SemijoinOverArms       = Refl
ruleTagInjective SemijoinGate           = Refl
ruleTagInjective DecorrelateIndependent = Refl
ruleTagInjective DecorrelateDomain      = Refl

public export
memRule : RuleId -> List RuleId -> Bool
memRule _ [] = False
memRule r (x :: xs) = if r == x then True else memRule r xs

||| `allRules` lists every rule: a constructor added without being listed fails here.
export
0 allRulesComplete : (r : RuleId) -> memRule r Grizzle.Opt.Rewrite.allRules = True
allRulesComplete SelectTrue             = Refl
allRulesComplete SelectFalse            = Refl
allRulesComplete SelectDuplicate        = Refl
allRulesComplete EmptyRegion            = Refl
allRulesComplete ConstantRow            = Refl
allRulesComplete EmptyArm               = Refl
allRulesComplete EmptyDependentJoin     = Refl
allRulesComplete EmptyInput             = Refl
allRulesComplete EmptyBinding           = Refl
allRulesComplete LetDead                = Refl
allRulesComplete RegionFusion           = Refl
allRulesComplete SelfJoinCollapse       = Refl
allRulesComplete KeyedAggregation       = Refl
allRulesComplete SemijoinOneRow         = Refl
allRulesComplete SemijoinOverArms       = Refl
allRulesComplete SemijoinGate           = Refl
allRulesComplete DecorrelateIndependent = Refl
allRulesComplete DecorrelateDomain      = Refl

--------------------------------------------------------------------------------------------------------------------
-- Axiom footprints

||| The PostgreSQL facts a rule's equivalence rests on, beyond the algebra. A rule over the denotation alone rests on
||| none: the IR holds no NULL, every scalar function is total (`Scalar.Registry` decides each precondition where a term
||| is built) and none is volatile (each is immutable or stable), so moving, repeating or dropping a scalar's evaluation
||| within one statement changes no value and raises nothing. The facts named are those that make the printed SQL mean
||| the rewritten IR:
|||
||| - `AxBuiltinNullity`: a built-in operator over non-NULL operands is non-NULL, so a predicate an existence test
|||   becomes is two-valued wherever it is printed, under NOT and OR alike (Neon r22, precondition 4);
||| - `AxUniqueKey`: a key the rule reads is enforced by a non-partial, non-deferrable UNIQUE or PRIMARY KEY btree over
|||   its full column list, so no two rows share it (`SelfJoinCollapse`, `KeyedAggregation`, and `DecorrelateDomain`
|||   where a set-headed right side is read as one row per binding because its head determines a key of every atom).
public export
ruleAxioms : RuleId -> List PgAxiomId
ruleAxioms SelfJoinCollapse = [AxUniqueKey]
ruleAxioms KeyedAggregation = [AxUniqueKey]
ruleAxioms DecorrelateDomain = [AxUniqueKey]
ruleAxioms SemijoinOneRow   = [AxBuiltinNullity]
ruleAxioms SemijoinOverArms = [AxBuiltinNullity]
ruleAxioms SelectTrue       = []
ruleAxioms SelectFalse      = []
ruleAxioms SelectDuplicate  = []
ruleAxioms EmptyRegion      = []
ruleAxioms ConstantRow      = []
ruleAxioms EmptyArm         = []
ruleAxioms EmptyDependentJoin = []
ruleAxioms EmptyInput       = []
ruleAxioms EmptyBinding     = []
ruleAxioms LetDead          = []
ruleAxioms RegionFusion     = []
ruleAxioms SemijoinGate     = []
ruleAxioms DecorrelateIndependent = []

--------------------------------------------------------------------------------------------------------------------
-- Obligations

||| How a fusion keeps multiplicities: the reader's head is a set (duplicates of the bound region vanish either way), or
||| the bound region's head is a bag (it holds one row per binding, as the fused atoms do).
public export
data FusionKeeps : Type where
  ReaderIsSet : FusionKeeps
  BoundIsBag  : FusionKeeps

||| What a union is left with once its empty arms are dropped.
public export
data ArmsLeft : Type where
  NoArmLeft    : ArmsLeft
  ||| One arm, read as a set (the union was a set union).
  LoneArmAsSet : ArmsLeft
  ArmsRemain   : ArmsLeft

||| Why a dependent join's right region has one row per binding: its head is a bag, or a set whose terms determine a
||| key of every atom (the closure's proof; it rests on `AxUniqueKey`).
public export
data OneRowPerBinding : Type where
  BagRight      : OneRowPerBinding
  DistinctRight : (0 facts : RegionFacts) -> (0 terms : List Term) -> (0 key : UniqueOutput facts terms)
               -> OneRowPerBinding

||| Which side of a dependent join is empty, and its kind.
public export
data EmptySide : Type where
  LeftEmpty      : DKind -> EmptySide
  RightEmptyOf   : DKind -> EmptySide

||| Neon r22's preconditions for collapsing an existence test (pm-blockers/neon/r22/a-exists-or), as they read on the
||| IR. Three hold of every term by construction and are not checks:
|||
||| 1. two-valued: the IR holds no NULL, so the predicate an existence test becomes is true or false at every row
|||    (printed under `AxBuiltinNullity`);
||| 2. no volatile call: the registry's functions are immutable or stable;
||| 3. no error moved: every scalar function is total, so a predicate evaluated in another order, or at a row where the
|||    test's subquery ran on no row, raises nothing.
|||
||| The fourth, structure, is decided per arm (`Opt.Rules.Existence.armPredicate`): an arm reduces only when it is a
||| region of no atom, one row where its selection holds (a one-row constant atom is first read as its literals,
||| `ConstantRow`). An aggregation (one row even over none), a limit, a let, a recursion or a read of any relation makes
||| the arm stand, and the rule does not apply.
|||
||| What each rule instance's precondition decided, at quantity 0: one constructor per rule, so no obligation serves
||| two rules. Each is the premise list a mechanized proof of its rule starts from; the proof terms come from the one
||| analysis that decides them (`Analysis.Closure`), so a rule cannot fire on a fact the analysis did not prove.
public export
data RulePrecond : RuleId -> Type where
  ||| `SelectTrue`: at least one conjunct was the literal true.
  TrueConjuncts     : (dropped : Nat) -> (0 some : (dropped > 0) = True) -> RulePrecond SelectTrue
  ||| `SelectFalse`: a conjunct is the literal false.
  FalseConjunct     : RulePrecond SelectFalse
  ||| `SelectDuplicate`: at least one conjunct equals an earlier one (`exprEq`).
  DuplicateConjuncts : (dropped : Nat) -> (0 some : (dropped > 0) = True) -> RulePrecond SelectDuplicate
  ||| `EmptyRegion`: the region has an atom of no row and is not the empty form.
  EmptyAtom         : RulePrecond EmptyRegion
  ||| `ConstantRow`: this many one-row constant atoms were read as their literals.
  OneRowAtoms       : (taken : Nat) -> (0 some : (taken > 0) = True) -> RulePrecond ConstantRow
  ||| `EmptyArm`: at least one arm was empty; what is left.
  EmptyArms         : ArmsLeft -> RulePrecond EmptyArm
  ||| `EmptyDependentJoin`: the empty side and the join's kind.
  EmptySideOf       : EmptySide -> RulePrecond EmptyDependentJoin
  ||| `EmptyInput`: an aggregation with a grouping term, or an order and limit, over an empty input.
  EmptyGrouped      : RulePrecond EmptyInput
  EmptyOrdered      : RulePrecond EmptyInput
  ||| `EmptyBinding`: the let's bound relation is empty by its form.
  EmptyBound        : RulePrecond EmptyBinding
  ||| `LetDead`: the body does not read the binding (`dropLet` strengthened it).
  UnreadBinding     : RulePrecond LetDead
  ||| `RegionFusion`: the bound region is read once, by an atom of the reading region, and fusing keeps multiplicities.
  Fusion            : FusionKeeps -> RulePrecond RegionFusion
  ||| `SelfJoinCollapse`: the closure of the region proves atoms `a` < `b` one row (`Analysis.Closure.SameRow`: one
  ||| relation, distinct rows, every column of one key in one class), so they are one binding.
  SameRowAtoms      : (0 facts : RegionFacts) -> (a, b : Bits32) -> (0 ordered : (a < b) = True)
                   -> (0 same : SameRow facts a b) -> RulePrecond SelfJoinCollapse
  ||| `KeyedAggregation`: at least one grouping term, and the grouping terms, read through the input region's head,
  ||| determine every atom of the input.
  GroupsByKey       : (0 facts : RegionFacts) -> (0 terms : List Term) -> (0 some : (length terms > 0) = True)
                   -> (0 key : UniqueOutput facts terms) -> RulePrecond KeyedAggregation
  ||| `SemijoinOneRow`: the right side is a region of no atom (Neon r22's structure).
  OneRowRight       : RulePrecond SemijoinOneRow
  ||| `SemijoinOverArms`: every arm of the union, two and `more`, is a region of no atom.
  ArmsReduce        : (more : Nat) -> RulePrecond SemijoinOverArms
  ||| `SemijoinGate`: a semijoin (never an antijoin) whose right region has an atom, and one and `more` conjuncts that
  ||| read none of its atoms.
  Gates             : (more : Nat) -> RulePrecond SemijoinGate
  ||| `DecorrelateIndependent`: `strengthenRel` moved the right side out of the left row's context.
  Independent       : RulePrecond DecorrelateIndependent
  ||| `DecorrelateDomain`: the left side has no proved cap, so a correlated evaluation would be a loop over an
  ||| unbounded side (ill-typed by architecture section 2.1); the domain rule evaluates the right side once, given its
  ||| right region has one row per binding.
  Unbounded         : OneRowPerBinding -> RulePrecond DecorrelateDomain

--------------------------------------------------------------------------------------------------------------------
-- Certificates

||| A certificate that `q1` and `q2` denote the same relation wherever the PostgreSQL facts `axs` hold: one instance of
||| one rule, its precondition decided. Its constructor is private: `applyRule` alone mints one, carried at quantity 0.
||| A pass's certificates are its log of instances (`FiredInstance`), each validated by the oracle; they are not
||| composed into one certificate of a whole term, since no reader takes one (a mechanized rule adds the composition
||| it needs, congruence under the IR's constructors, with its proof).
export
data Rewritten : (axs : List PgAxiomId) -> Rel renv cenv h -> Rel renv cenv h -> Type where
  ByRule : (r : RuleId) -> (0 pre : RulePrecond r) -> Rewritten (ruleAxioms r) q1 q2

--------------------------------------------------------------------------------------------------------------------
-- Rule application and its report

||| One fired rule instance, as the oracle reads it: the rule, the subterm before and the subterm after, both in one
||| environment and of one heading (no rewrite changes either). Its constructor is private: `viewRewrite` alone builds
||| one, from a certificate's rule and terms, so an instance the oracle validates is always one a certificate names.
export
record FiredInstance where
  constructor MkFiredInstance
  rule           : RuleId
  0 firedRenv    : List Heading
  0 firedCenv    : List Heading
  0 firedHeading : Heading
  before         : Rel firedRenv firedCenv firedHeading
  after          : Rel firedRenv firedCenv firedHeading

||| A fired instance's two terms, for reading (building one builds no instance).
public export
data FiredTerms : Type where
  MkFiredTerms : {0 renv, cenv : List Heading} -> {0 h : Heading} -> (before, after : Rel renv cenv h) -> FiredTerms

export
firedRule : FiredInstance -> RuleId
firedRule = rule

export
firedTerms : FiredInstance -> FiredTerms
firedTerms i = MkFiredTerms i.before i.after

||| What a rule body proposes: the rewritten term and the precondition it decided. `Opt.Rules` and `Opt.Decorrelate`
||| build proposals; only `applyRule` turns one into a certificate.
public export
record Proposal {0 renv, cenv : List Heading} {0 h : Heading} (r : RuleId) (q : Rel renv cenv h) where
  constructor MkProposal
  result : Rel renv cenv h
  0 pre  : RulePrecond r

||| A rule body's answer at a term: it does not apply, it proposes a rewrite, or it met a state the builder's normal form
||| excludes (a constant row of the wrong arity, a heading with no identity projection), which is an internal compiler
||| error, never a rule that silently does not apply.
public export
data Attempt : (r : RuleId) -> (q : Rel renv cenv h) -> Type where
  NotApplicable : Attempt r q
  Proposes      : Proposal r q -> Attempt r q
  Inconsistent  : (why : String) -> Attempt r q

||| The outcome of trying a rule at a term: no change, the new term with its certificate, or an inconsistency. Its
||| constructors are private, so the fired instance the oracle validates is always the rule, the term and the result
||| the certificate names (`viewRewrite`).
export
data RewriteOut : (q : Rel renv cenv h) -> Type where
  Unchanged : RewriteOut q
  Changed   : (r : RuleId) -> (q' : Rel renv cenv h) -> (0 cert : Rewritten (ruleAxioms r) q q') -> RewriteOut q
  Broken    : (r : RuleId) -> (why : String) -> RewriteOut q

||| The one point where a rule instance becomes a certificate: a rule that does not apply reports `Unchanged`; one that does
||| reports `Changed` with `ByRule` and its precondition at quantity 0; an inconsistency reports `Broken`.
export
applyRule : (r : RuleId) -> (q : Rel renv cenv h) -> Attempt r q -> RewriteOut q
applyRule _ _ NotApplicable                   = Unchanged
applyRule r q (Proposes (MkProposal q' pre)) = Changed r q' (ByRule r pre)
applyRule r _ (Inconsistent why)             = Broken r why

||| What an outcome says, for the passes: nothing changed; the term changed, with the fired instance (the rule, the term
||| and the result of the certificate, never others); or a rule met an inconsistency.
public export
data RewriteView : (q : Rel renv cenv h) -> Type where
  NoChange : {0 q : Rel renv cenv h} -> RewriteView q
  Rewrote  : {0 q : Rel renv cenv h} -> (q' : Rel renv cenv h) -> FiredInstance -> RewriteView q
  Failed   : {0 q : Rel renv cenv h} -> RuleId -> (why : String) -> RewriteView q

export
viewRewrite : (q : Rel renv cenv h) -> RewriteOut q -> RewriteView q
viewRewrite _ Unchanged       = NoChange
viewRewrite q (Changed r q' _) = Rewrote q' (MkFiredInstance r _ _ _ q q')
viewRewrite _ (Broken r why)  = Failed r why

||| An outcome, or where it left its term as it was, the next one: the first change of a fixed order of rules.
export
orElse : RewriteOut q -> Lazy (RewriteOut q) -> RewriteOut q
orElse Unchanged next = next
orElse out       _    = out

||| The outcome of trying no rule: nothing changed (it carries no certificate).
export
unchanged : RewriteOut q
unchanged = Unchanged
