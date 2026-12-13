||| The optimizer's derivations: every rule's body by its identity, one rule instance (a `Contraction`) and the derivation that
||| carries instances up a changed path (`Derivation`).
|||
||| A contraction's result is the result its rule's body computes: `Contraction env r q q'` holds exactly where `ruleBody env r q` is
||| `Contractum q'`, and its one constructor takes that equation, which only evaluating the body supplies (`fire`). So a
||| side condition can no longer be paired with an arbitrary result of the same heading (the deleted `ByRule`): one rule
||| at one term under one environment has one result (`contractionFunctional`). The environment is part of the contraction because the
||| lateral rule reads it; it decides only whether that rule applies, never what its result means.
|||
||| A derivation is erased (quantity 0): contractions, congruence under each node the passes rebuild (by the same smart
||| constructors), and chaining. No second query term is kept at run time; the passes keep a replay log instead
||| (`Replay`: the rule, its environment and its redex, the result recomputed from them, never stored beside them).
module Grizzle.Opt.Rules

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Existence
import Grizzle.Opt.Decorrelate

%default total

--------------------------------------------------------------------------------------------------------------------
-- The environment

||| Whether the enclosing lets' bounds are read (only by decorrelation; the other passes bind none and compute none).
public export
data LetBounds : Type where
  ReadBounds   : LetBounds
  IgnoreBounds : LetBounds

||| What a rule reads besides the term: each call's row bound (checked as the call runs, or only declared), by function
||| and argument key, and the sizes of the lets enclosing the term (innermost first).
public export
record RuleEnv (renv : List Heading) where
  constructor MkRuleEnv
  calls     : String -> String -> CallRows
  letBounds : LetBounds
  lets      : Bindings renv

||| The environment a let's body is read under: the let's bound term's size ahead of the enclosing ones, where bounds
||| are read; an uncomputed size otherwise.
public export
underLet : RuleEnv renv -> Rel renv cenv l -> RuleEnv (l :: renv)
underLet (MkRuleEnv calls ReadBounds lets) bound =
  MkRuleEnv calls ReadBounds (Binds (relSize calls lets bound) lets)
underLet (MkRuleEnv calls IgnoreBounds lets) _ = MkRuleEnv calls IgnoreBounds (Binds (Unknown NotComputed) lets)

||| The environment a recursive arm is read under: its own rows have no bound (they can be values no table holds).
public export
underFix : RuleEnv renv -> RuleEnv (h :: renv)
underFix (MkRuleEnv calls lb lets) = MkRuleEnv calls lb (Binds (Unknown RecursiveRows) lets)

--------------------------------------------------------------------------------------------------------------------
-- Rule bodies

||| The body of every rule: the one authority for each rule's result.
export
ruleBody : RuleEnv renv -> RuleId -> (q : Rel renv cenv h) -> Contract renv cenv h
ruleBody _   SelectTrue             q = selectTrue q
ruleBody _   SelectFalse            q = selectFalse q
ruleBody _   SelectDuplicate        q = selectDuplicate q
ruleBody _   EmptyRegion            q = emptyRegion q
ruleBody _   ConstantRow            q = constantRow q
ruleBody _   EmptyArm               q = emptyArm q
ruleBody _   EmptyDependentJoin     q = emptyDependentJoin q
ruleBody _   EmptyInput             q = emptyInput q
ruleBody _   EmptyBinding           q = emptyBinding q
ruleBody _   LetDead                q = letDead q
ruleBody _   RegionFusion           q = regionFusion q
ruleBody _   SelfJoinCollapse       q = selfJoinCollapse q
ruleBody _   KeyedAggregation       q = keyedAggregation q
ruleBody _   SemijoinOneRow         q = semijoinOneRow q
ruleBody _   SemijoinOverArms       q = semijoinOverArms q
ruleBody _   SemijoinGate           q = semijoinGate q
ruleBody _   DecorrelateIndependent q = decorrelateIndependent q
ruleBody env DecorrelateLateral     q = decorrelateLateral env.calls env.lets q

--------------------------------------------------------------------------------------------------------------------
-- Contractions and derivations

||| One instance of rule `r` at `q` under `env`: `q'` is the contractum its body computes.
public export
data Contraction : RuleEnv renv -> RuleId -> Rel renv cenv h -> Rel renv cenv h -> Type where
  ByBody : (0 computed : ruleBody env r q = Contractum q') -> Contraction env r q q'

||| One rule at one term under one environment has one result.
export
0 contractionFunctional : Contraction env r q a -> Contraction env r q b -> a = b
contractionFunctional (ByBody ea) (ByBody eb) = contractumInjective (trans (sym ea) eb)

mutual
  ||| A sequence of contractions at positions of a term: one here, congruence under each node (rebuilt by its smart
  ||| constructor, as the passes rebuild it), and chaining.
  public export
  data Derivation : Rel renv cenv h -> Rel renv cenv h -> Type where
    Same         : Derivation q q
    Here         : {0 env : RuleEnv renv} -> Contraction env r q q' -> Derivation q q'
    Chain        : Derivation q q' -> Derivation q' q'' -> Derivation q q''
    InGroupBy    : Derivation i i' -> Derivation (GroupBy hd i g m) (mkGroupBy hd i' g)
    InOrderLimit : Derivation i i' -> Derivation (OrderLimit md i o lim m) (mkOrderLimit md i' o lim)
    InUnion      : Derivation a a' -> Derivation b b' -> Derivations rest rest'
                -> Derivation (FacetUnion a b rest m) (mkFacetUnion a' b' rest')
    InFix        : Derivation b b' -> Derivation s s' -> Derivation (Fix b s m) (mkFix b' s')
    InLet        : Derivation b b' -> Derivation y y' -> Derivation (Let b y m) (mkLet b' y')
    InDJoin      : Derivation l l' -> Derivation r r' -> Derivation (DJoin k l r out m) (mkDJoin k l' r' out)

  ||| Derivations of a union's further arms, one per arm.
  public export
  data Derivations : List (Rel renv cenv h) -> List (Rel renv cenv h) -> Type where
    NoArms   : Derivations [] []
    MoreArms : Derivation a a' -> Derivations as as' -> Derivations (a :: as) (a' :: as')

--------------------------------------------------------------------------------------------------------------------
-- Firing a rule

||| One fired instance, as the oracle replays it: the rule, its environment and its redex. Its result is not stored;
||| `replay` recomputes it, so the instance the oracle validates is exactly the one the optimizer took.
export
record Replay where
  constructor MkReplay
  rule      : RuleId
  0 rRenv   : List Heading
  0 rCenv   : List Heading
  0 rHead   : Heading
  replayEnv : RuleEnv rRenv
  redex     : Rel rRenv rCenv rHead

||| The replay of a contraction: only a contraction (so only `fire`) makes one.
export
replayOf : {env : RuleEnv renv} -> {r : RuleId} -> {q : Rel renv cenv h} -> (0 _ : Contraction env r q q') -> Replay
replayOf _ = MkReplay r _ _ _ env q

||| A fired instance's rule.
export
replayRule : Replay -> RuleId
replayRule = rule

||| The contractum a fired instance's rule computes from its redex.
export
replay : (i : Replay) -> Contract i.rRenv i.rCenv i.rHead
replay (MkReplay r _ _ _ env q) = ruleBody env r q

||| What trying a rule at a term found: no redex; the contractum with its contraction (erased) and its replay; or an
||| inconsistency, an internal compiler error.
public export
data Fired : RuleEnv renv -> Rel renv cenv h -> Type where
  Declined : Fired env q
  Rewrote  : (r : RuleId) -> (q' : Rel renv cenv h) -> (0 c : Contraction env r q q') -> Fired env q
  Broke    : RuleId -> (why : String) -> Fired env q

||| Rule `r` tried at `q`: its body's answer, the contraction taken from the very equation the body's evaluation gave.
export
fire : (env : RuleEnv renv) -> (r : RuleId) -> (q : Rel renv cenv h) -> Fired env q
fire env r q = answer (ruleBody env r q) Refl
  where
    answer : (c : Contract renv cenv h) -> (0 computed : ruleBody env r q = c) -> Fired env q
    answer NoRedex          _        = Declined
    answer (Contractum q')  computed = Rewrote r q' (ByBody computed)
    answer (Inconsistent w) _        = Broke r w

||| The first rule of `rules`, in the order given, that changes `q`.
export
firstChange : (env : RuleEnv renv) -> List RuleId -> (q : Rel renv cenv h) -> Fired env q
firstChange _ [] _ = Declined
firstChange env (r :: rest) q = case fire env r q of
  Declined => firstChange env rest q
  other    => other
