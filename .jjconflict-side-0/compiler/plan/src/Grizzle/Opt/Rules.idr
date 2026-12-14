||| The optimizer's derivations: every rule's body by its identity, one rule instance (a `Contraction`) and the derivation that
||| carries instances up a changed path (`Derivation`).
|||
||| A contraction's result is the result its rule's body computes: `Contraction env r q q'` holds exactly where `ruleBody env r q` is
||| `Contractum q'`, and its one constructor takes that equation, which only evaluating the body supplies (`fire`). So a
||| side condition can no longer be paired with an arbitrary result of the same heading (the deleted `ByRule`): one rule
||| at one term under one environment has one result (`contractionFunctional`). The environment is part of the contraction because the
||| lateral rule reads it; it decides only whether that rule applies, never what its result means.
|||
||| A derivation is the one record of an optimization: contractions (each its rule and environment, its equation
||| erased), congruence under each node the passes rebuild (by the same smart constructors), and chaining. Its terms are
||| erased indices, so no second query term is kept at run time; `replay` recomputes the result from the original term,
||| provably the derivation's.
module Grizzle.Opt.Rules

import Grizzle.Base.Prelude
import Data.DPair
import Grizzle.Types
import Grizzle.Ice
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
  sizes     : SizeEnv
  letBounds : LetBounds
  lets      : Bindings renv

||| The environment a let's body is read under: the let's bound term's size ahead of the enclosing ones, where bounds
||| are read; an uncomputed size otherwise.
public export
underLet : RuleEnv renv -> Rel renv cenv l -> RuleEnv (l :: renv)
underLet (MkRuleEnv sizes ReadBounds lets) bound =
  MkRuleEnv sizes ReadBounds (Binds (relSize sizes lets bound) lets)
underLet (MkRuleEnv sizes IgnoreBounds lets) _ = MkRuleEnv sizes IgnoreBounds (Binds (Unknown NotComputed) lets)

||| The environment a recursive arm is read under: its own rows have no bound (they can be values no table holds).
public export
underFix : RuleEnv renv -> RuleEnv (h :: renv)
underFix (MkRuleEnv sizes lb lets) = MkRuleEnv sizes lb (Binds (Unknown RecursiveRows) lets)

--------------------------------------------------------------------------------------------------------------------
-- Rule bodies

||| OrderOfOneRow: `OrderLimit ExactOrder r ob Unlimited` where Analysis.Bounds.outerCap proves r holds at most one row
||| (under the rule's sizes and enclosing lets) is r: an order of at most one row keeps it as it is, and no limit drops
||| any. An order whose keys may call stands: PostgreSQL evaluates a sort key even over one row, so dropping the order
||| would drop the call's error. Measure (pass `Simplify`): the order node's share goes.
orderOfOneRow : RuleEnv renv -> (q : Rel renv cenv h) -> Contract renv cenv h
orderOfOneRow env (OrderLimit ExactOrder input o Unlimited _) =
  if orderMayCall o then NoRedex else case outerCap env.sizes env.lets input of
    ProvedCap n => if n <= 1 then Contractum input else NoRedex
    NoCap => NoRedex
orderOfOneRow _ _ = NoRedex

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
ruleBody env DecorrelateLateral     q = decorrelateLateral env.sizes env.lets q
ruleBody env OrderOfOneRow          q = orderOfOneRow env q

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
  ||| A sequence of contractions at positions of a term, under the environment its pass reads at the term: one here,
  ||| congruence under each node (rebuilt by its smart constructor, as the passes rebuild it; a let's body and a
  ||| recursive arm under the environment `underLet` and `underFix` give, from the rebuilt bound), and chaining. The
  ||| environment is an index, never stored: a replay derives it from the root.
  public export
  data Derivation : RuleEnv renv -> Rel renv cenv h -> Rel renv cenv h -> Type where
    Same         : Derivation env q q
    Here         : (r : RuleId) -> (0 c : Contraction env r q q') -> Derivation env q q'
    Chain        : Derivation env q q' -> Derivation env q' q'' -> Derivation env q q''
    InGroupBy    : Derivation env i i' -> Derivation env (GroupBy hd i g m) (mkGroupBy hd i' g)
    InOrderLimit : Derivation env i i' -> Derivation env (OrderLimit md i o lim m) (mkOrderLimit md i' o lim)
    InUnion      : Derivation env a a' -> Derivation env b b' -> Derivations env rest rest'
                -> Derivation env (FacetUnion a b rest m) (mkFacetUnion a' b' rest')
    InFix        : Derivation env b b' -> Derivation (underFix env) s s' -> Derivation env (Fix b s m) (mkFix b' s')
    InLet        : Derivation env b b' -> Derivation (underLet env b') y y' -> Derivation env (Let b y m) (mkLet b' y')
    InDJoin      : Derivation env l l' -> Derivation env r r' -> Derivation env (DJoin k l r out m) (mkDJoin k l' r' out)

  ||| Derivations of a union's further arms: all unchanged, or one per arm.
  public export
  data Derivations : RuleEnv renv -> List (Rel renv cenv h) -> List (Rel renv cenv h) -> Type where
    SameArms : Derivations env as as
    NoArms   : Derivations env [] []
    MoreArms : Derivation env a a' -> Derivations env as as' -> Derivations env (a :: as) (a' :: as')

||| Two derivations in sequence, an unchanged side dropped.
export
chain : Derivation env q q' -> Derivation env q' q'' -> Derivation env q q''
chain Same e    = e
chain d    Same = d
chain d    e    = Chain d e

mutual
  ||| The rules a derivation fired, in firing order, ahead of `acc`.
  rulesFiredOnto : Derivation env q q' -> List RuleId -> List RuleId
  rulesFiredOnto Same             acc = acc
  rulesFiredOnto (Here r _)       acc = r :: acc
  rulesFiredOnto (Chain d e)      acc = rulesFiredOnto d (rulesFiredOnto e acc)
  rulesFiredOnto (InGroupBy d)    acc = rulesFiredOnto d acc
  rulesFiredOnto (InOrderLimit d) acc = rulesFiredOnto d acc
  rulesFiredOnto (InUnion a b ds) acc = rulesFiredOnto a (rulesFiredOnto b (armsFiredOnto ds acc))
  rulesFiredOnto (InFix b s)      acc = rulesFiredOnto b (rulesFiredOnto s acc)
  rulesFiredOnto (InLet b y)      acc = rulesFiredOnto b (rulesFiredOnto y acc)
  rulesFiredOnto (InDJoin l r)    acc = rulesFiredOnto l (rulesFiredOnto r acc)

  armsFiredOnto : Derivations env as as' -> List RuleId -> List RuleId
  armsFiredOnto SameArms        acc = acc
  armsFiredOnto NoArms          acc = acc
  armsFiredOnto (MoreArms d ds) acc = rulesFiredOnto d (armsFiredOnto ds acc)

||| The rules a derivation fired, in firing order (one pass over it).
export
rulesFired : Derivation env q q' -> List RuleId
rulesFired d = rulesFiredOnto d []

||| The equation a contraction holds.
0 computedOf : Contraction env r q q' -> ruleBody env r q = Contractum q'
computedOf (ByBody e) = e

0 noRedexIsNoContractum : {0 x : Rel renv cenv h} -> NoRedex = Contractum x -> Void
noRedexIsNoContractum Refl impossible

0 inconsistentIsNoContractum : {0 x : Rel renv cenv h} -> Inconsistent w = Contractum x -> Void
inconsistentIsNoContractum Refl impossible

||| One contraction a replay met: its rule, and the subterm before and after it (under the bindings and rows enclosing its position).
public export
data Instance : Type where
  MkInstance : {0 renv, cenv : List Heading} -> {0 h : Heading} -> RuleId -> (before, after : Rel renv cenv h)
            -> Instance

mutual
  ||| A derivation replayed from its original term under its root environment: each contraction's rule body run again
  ||| at its position, under the environment derived there (`underLet` from the replayed bound, `underFix`), each node
  ||| rebuilt by its smart constructor. Its result is provably the derivation's (each contraction's erased equation is
  ||| what the replayed body answers), and each instance met is listed with its terms (`Instance`, firing order), so the
  ||| derivation is the one replay script of an optimization and no log stands beside it.
  export
  replay : (env : RuleEnv renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List Instance)
  replay env q d = case replayAt env Refl q Refl d [] of
    (result, latestFirst) => (result, reverse latestFirst)

  ||| The replay from a term and an environment the replay so far has proved the derivation's, instances latest
  ||| first.
  replayAt : (e : RuleEnv renv) -> (0 _ : e = env) -> (x : Rel renv cenv h) -> (0 _ : x = q) -> Derivation env q q'
          -> List Instance -> (Subset (Rel renv cenv h) (\y => y = q'), List Instance)
  replayAt _ Refl q Refl Same acc = (Element q Refl, acc)
  replayAt env Refl q Refl (Here r c) acc = here (ruleBody env r q) Refl
    where
      here : (k : Contract renv cenv h) -> (0 _ : ruleBody env r q = k)
          -> (Subset (Rel renv cenv h) (\x => x = q'), List Instance)
      here (Contractum x)   eq = (Element x (contractumInjective (trans (sym eq) (computedOf c))), MkInstance r q x :: acc)
      here NoRedex          eq = void (noRedexIsNoContractum (trans (sym eq) (computedOf c)))
      here (Inconsistent w) eq = void (inconsistentIsNoContractum (trans (sym eq) (computedOf c)))
  replayAt env Refl q Refl (Chain d e) acc = case replayAt env Refl q Refl d acc of
    (Element x prf, acc') => replayAt env Refl x prf e acc'
  replayAt env Refl (GroupBy hd i g _) Refl (InGroupBy d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkGroupBy hd i' g) (cong (\z => mkGroupBy hd z g) prf), acc')
  replayAt env Refl (OrderLimit md i o lim _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit md i' o lim) (cong (\z => mkOrderLimit md z o lim) prf), acc')
  replayAt env Refl (FacetUnion a b rest _) Refl (InUnion da db ds) acc = case replayAt env Refl a Refl da acc of
    (Element a' pa, acc1) => case replayAt env Refl b Refl db acc1 of
      (Element b' pb, acc2) => case replayArms env rest ds acc2 of
        (Element rest' pr, acc3) =>
          (Element (mkFacetUnion a' b' rest') (rewrite pa in rewrite pb in rewrite pr in Refl), acc3)
  replayAt env Refl (Fix b s _) Refl (InFix db ds) acc = case replayAt env Refl b Refl db acc of
    (Element b' pb, acc1) => case replayAt (underFix env) Refl s Refl ds acc1 of
      (Element s' ps, acc2) => (Element (mkFix b' s') (rewrite pb in rewrite ps in Refl), acc2)
  replayAt env Refl (Let b y _) Refl (InLet db dy) acc = case replayAt env Refl b Refl db acc of
    (Element b' pb, acc1) => case replayAt (underLet env b') (cong (underLet env) pb) y Refl dy acc1 of
      (Element y' py, acc2) => (Element (mkLet b' y') (rewrite pb in rewrite py in Refl), acc2)
  replayAt env Refl (DJoin k l r out _) Refl (InDJoin dl dr) acc = case replayAt env Refl l Refl dl acc of
    (Element l' pl, acc1) => case replayAt env Refl r Refl dr acc1 of
      (Element r' pr, acc2) => (Element (mkDJoin k l' r' out) (rewrite pl in rewrite pr in Refl), acc2)

  replayArms : (env : RuleEnv renv) -> (as : List (Rel renv cenv h)) -> Derivations env as as' -> List Instance
            -> (Subset (List (Rel renv cenv h)) (\xs => xs = as'), List Instance)
  replayArms _ as SameArms acc = (Element as Refl, acc)
  replayArms _ [] NoArms acc = (Element [] Refl, acc)
  replayArms env (a :: as) (MoreArms d ds) acc = case replayAt env Refl a Refl d acc of
    (Element a' pa, acc1) => case replayArms env as ds acc1 of
      (Element as'' pas, acc2) => (Element (a' :: as'') (rewrite pa in rewrite pas in Refl), acc2)

--------------------------------------------------------------------------------------------------------------------
-- Firing a rule

||| What trying a rule at a term found: no redex; the contractum with its contraction (erased); or an
||| inconsistency, an internal compiler error.
public export
data Fired : RuleEnv renv -> Rel renv cenv h -> Type where
  Declined : Fired env q
  Rewrote  : (r : RuleId) -> (q' : Rel renv cenv h) -> (0 c : Contraction env r q q') -> Fired env q
  Broke    : RuleId -> (why : Ice) -> Fired env q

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
