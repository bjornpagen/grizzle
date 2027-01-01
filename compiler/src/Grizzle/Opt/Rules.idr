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
import Grizzle.Opt.Inclusion
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Existence
import Grizzle.Opt.Decorrelate

%default total

--------------------------------------------------------------------------------------------------------------------
-- The environment

||| What a pass's rules read besides the term, by pass: Simplify (OrderOfOneRow) and Decorrelation (DecorrelateLateral)
||| read each call's row bound and each relation's size, and the sizes of the lets enclosing the term (innermost
||| first); Existence (SemijoinByInclusion) reads the inclusions holding at the statement; Keys reads nothing.
||| So a pass that reads let bounds always has them, and one that reads none computes none.
public export
data PassEnv : PassId -> List (Heading r) -> Type where
  SimplifyEnv      : SizeEnv -> Bindings {r} renv -> PassEnv Simplify renv
  ExistenceEnv     : {0 w : Prior} -> List (Holding r w) -> PassEnv {r} Existence renv
  DecorrelationEnv : SizeEnv -> Bindings {r} renv -> PassEnv Decorrelation renv
  KeysEnv          : PassEnv {r} Keys renv

||| A pass's environment over a relation no binding encloses.
public export
passEnv : OptFacts r -> (p : PassId) -> PassEnv {r} p []
passEnv facts Simplify      = SimplifyEnv facts.sizes NoBindings
passEnv facts Existence     = ExistenceEnv facts.inclusions
passEnv facts Decorrelation = DecorrelationEnv facts.sizes NoBindings
passEnv _     Keys          = KeysEnv

||| The environment a let's body is read under: the let's bound term's size ahead of the enclosing ones.
public export
underLet : PassEnv {r} p renv -> Rel renv cenv l -> PassEnv p (l :: renv)
underLet (SimplifyEnv sizes lets)      bound = SimplifyEnv sizes (Binds (relSize sizes lets bound) lets)
underLet (ExistenceEnv incs)            _     = ExistenceEnv incs
underLet (DecorrelationEnv sizes lets) bound = DecorrelationEnv sizes (Binds (relSize sizes lets bound) lets)
underLet KeysEnv                       _     = KeysEnv

||| The environment a recursive arm is read under: its own rows have no bound (they can be values no table holds).
public export
underFix : PassEnv {r} p renv -> PassEnv p (h :: renv)
underFix (SimplifyEnv sizes lets)      = SimplifyEnv sizes (Binds (Unknown RecursiveRows) lets)
underFix (ExistenceEnv incs)            = ExistenceEnv incs
underFix (DecorrelationEnv sizes lets) = DecorrelationEnv sizes (Binds (Unknown RecursiveRows) lets)
underFix KeysEnv                       = KeysEnv

--------------------------------------------------------------------------------------------------------------------
-- Rule bodies

||| OrderOfOneRow: `OrderLimit ExactOrder r ob Unlimited` where Analysis.Bounds.outerCap proves r holds at most one row
||| (under the pass's sizes and enclosing lets) is r: an order of at most one row keeps it as it is, and no limit drops
||| any. Measure (pass `Simplify`): the order node's share goes.
orderOfOneRow : SizeEnv -> Bindings {r} renv -> (q : Rel renv cenv h) -> Contract OrderOfOneRow q
orderOfOneRow sizes lets (OrderLimit input (ExactOrder o Unlimited) _) = case graded (orderGrade o) of
  MayRaises => NoRedex
  IsTotal isTot => case outerCap sizes lets input of
    ProvedCap n => if n <= 1 then Contractum input (OrderKeysTotal isTot)
                                   (SameRows Refl) (SameKeys Refl) (SameLinks Refl) else NoRedex
    NoCap => NoRedex
orderOfOneRow _ _ _ = NoRedex

||| The body of every rule, under its own pass's environment: the one authority for each rule's result.
export
ruleBody : PassEnv {r} p renv -> (rl : RuleOf p) -> (q : Rel renv cenv h) -> Contract rl q
ruleBody _   SelectTrue             q = selectTrue q
ruleBody _   SelectFalse            q = selectFalse q
ruleBody _   SelectDuplicate        q = selectDuplicate q
ruleBody _   EmptyRegion            q = emptyRegion q
ruleBody _   ConstantRow            q = constantRow q
ruleBody _   SumArmCell             q = sumArmCell q
ruleBody _   EmptyArm               q = emptyArm q
ruleBody _   EmptyDependentJoin     q = emptyDependentJoin q
ruleBody _   EmptyInput             q = emptyInput q
ruleBody _   EmptyBinding           q = emptyBinding q
ruleBody _   LetDead                q = letDead q
ruleBody _   RegionFusion           q = regionFusion q
ruleBody (SimplifyEnv sizes lets) OrderOfOneRow q = orderOfOneRow sizes lets q
ruleBody _   SemijoinOneRow         q = semijoinOneRow q
ruleBody _   SemijoinOverArms       q = semijoinOverArms q
ruleBody _   SemijoinGate           q = semijoinGate q
ruleBody (ExistenceEnv incs) SemijoinByInclusion q = semijoinByInclusion incs q
ruleBody _   OwnRowTest             q = ownRowTest q
ruleBody _   DecorrelateIndependent q = decorrelateIndependent q
ruleBody (DecorrelationEnv sizes lets) DecorrelateLateral q = decorrelateLateral sizes lets q
ruleBody _   SelfJoinCollapse       q = selfJoinCollapse q
ruleBody _   KeyedAggregation       q = keyedAggregation q

--------------------------------------------------------------------------------------------------------------------
-- Contractions and derivations

||| One instance of rule `r` at `q` under its pass's environment `env`: `q'` is the contractum its body computes.
public export
data Contraction : PassEnv {r} p renv -> RuleOf p -> Rel renv cenv h -> Rel renv cenv h -> Type where
  ByBody : {0 safe : RaiseSafe rl q q'} -> {0 rows : RowsKept q q'} -> {0 keys : KeysKept q q'}
        -> {0 links : LinksKept q q'}
        -> (0 computed : ruleBody env rl q = Contractum q' safe rows keys links)
        -> Contraction {r} env rl q q'

||| One rule at one term under one environment has one result.
export
0 contractionFunctional : Contraction env rl q a -> Contraction env rl q b -> a = b
contractionFunctional (ByBody ea) (ByBody eb) = contractumInjective (trans (sym ea) eb)

mutual
  ||| A sequence of contractions at positions of a term, under the environment its pass reads at the term: one here,
  ||| of a rule of that pass (its type is the pass's), congruence under each node (rebuilt by its smart constructor, as
  ||| the passes rebuild it; a let's body and a recursive arm under the environment `underLet` and `underFix` give, from
  ||| the rebuilt bound), and chaining. The environment is an index, never stored: a replay derives it from the root.
  public export
  data Derivation : PassEnv {r} p renv -> Rel renv cenv h -> Rel renv cenv h -> Type where
    Unchanged    : Derivation env q q
    Here         : (rl : RuleOf p) -> (0 c : Contraction {r} env rl q q') -> Derivation {r} env q q'
    Chain        : Derivation env q q' -> Derivation env q' q'' -> Derivation env q q''
    InGroupBy    : Derivation env i i' -> Derivation env (GroupBy hd i g m) (mkGroupBy hd i' g)
    InOrderLimit : Derivation env i i' -> Derivation env (OrderLimit i spec m) (mkOrderLimit i' spec)
    InUnion      : Derivation env a a' -> Derivation env b b' -> Derivations env rest rest'
                -> Derivation env (FacetUnion a b rest m) (mkFacetUnion a' b' rest')
    InFix        : Derivation env b b' -> Derivation (underFix env) s s' -> Derivation env (Fix b s m) (mkFix b' s')
    InLet        : Derivation env b b' -> Derivation (underLet env b') y y' -> Derivation env (Let b y m) (mkLet b' y')
    InDJoin      : Derivation env l l' -> Derivation env rgt r' -> Derivation env (DJoin k l rgt out m) (mkDJoin k l' r' out)

  ||| Derivations of a union's further arms: all unchanged, or one per arm.
  public export
  data Derivations : PassEnv {r} p renv -> List (Rel renv cenv h) -> List (Rel renv cenv h) -> Type where
    SameArms : Derivations env as as
    NoArms   : Derivations env [] []
    MoreArms : Derivation env a a' -> Derivations env as as' -> Derivations env (a :: as) (a' :: as')

||| Two derivations in sequence, an unchanged side dropped.
export
chain : Derivation env q q' -> Derivation env q' q'' -> Derivation env q q''
chain Unchanged e    = e
chain d    Unchanged = d
chain d    e    = Chain d e

mutual
  ||| The rules a derivation fired, in firing order, ahead of `acc`.
  rulesFiredOnto : Derivation env q q' -> List RuleId -> List RuleId
  rulesFiredOnto Unchanged        acc = acc
  rulesFiredOnto (Here rl _)       acc = MkRuleId rl :: acc
  rulesFiredOnto (Chain d e)      acc = rulesFiredOnto d (rulesFiredOnto e acc)
  rulesFiredOnto (InGroupBy d)    acc = rulesFiredOnto d acc
  rulesFiredOnto (InOrderLimit d) acc = rulesFiredOnto d acc
  rulesFiredOnto (InUnion a b ds) acc = rulesFiredOnto a (rulesFiredOnto b (armsFiredOnto ds acc))
  rulesFiredOnto (InFix b s)      acc = rulesFiredOnto b (rulesFiredOnto s acc)
  rulesFiredOnto (InLet b y)      acc = rulesFiredOnto b (rulesFiredOnto y acc)
  rulesFiredOnto (InDJoin l rgt)    acc = rulesFiredOnto l (rulesFiredOnto rgt acc)

  armsFiredOnto : Derivations env as as' -> List RuleId -> List RuleId
  armsFiredOnto SameArms        acc = acc
  armsFiredOnto NoArms          acc = acc
  armsFiredOnto (MoreArms d ds) acc = rulesFiredOnto d (armsFiredOnto ds acc)

||| The rules a derivation fired, in firing order (one pass over it).
export
rulesFired : Derivation env q q' -> List RuleId
rulesFired d = rulesFiredOnto d []

||| A contraction names the result its body answers.
0 contractumOf : Contraction env rl q q' -> ruleBody env rl q = Contractum x s u w l -> x = q'
contractumOf (ByBody e) eq = contractumInjective (trans (sym eq) e)

0 noRedexIsNoContractum : {0 x : Rel renv cenv h} -> {0 s : RaiseSafe rl q x} -> {0 u : RowsKept q x} -> {0 w : KeysKept q x}
                      -> {0 l : LinksKept q x}
                      -> NoRedex {rl} {q} = Contractum x s u w l -> Void
noRedexIsNoContractum Refl impossible

0 inconsistentIsNoContractum : {0 x : Rel renv cenv h} -> {0 s : RaiseSafe rl q x} -> {0 u : RowsKept q x}
                           -> {0 w : KeysKept q x} -> {0 l : LinksKept q x}
                           -> Inconsistent {rl} {q} why = Contractum x s u w l
                            -> Void
inconsistentIsNoContractum Refl impossible

0 noRedexNot : Contraction env rl q q' -> ruleBody env rl q = NoRedex -> Void
noRedexNot (ByBody e) eq = noRedexIsNoContractum (trans (sym eq) e)

0 inconsistentNot : Contraction env rl q q' -> ruleBody env rl q = Inconsistent w -> Void
inconsistentNot (ByBody e) eq = inconsistentIsNoContractum (trans (sym eq) e)

||| One contraction a replay met: its rule, the subterm before and after it (under the bindings and rows enclosing its
||| position), and the contraction itself (erased): an instance names only a result its rule's body computed.
public export
data Instance : (0 r : Roster) -> Type where
  MkInstance : {0 renv, cenv : List (Heading r)} -> {0 h : (Heading r)} -> {0 p : PassId} -> {0 env : PassEnv {r} p renv}
            -> (rl : RuleOf p) -> (before, after : Rel renv cenv h) -> (0 c : Contraction env rl before after)
            -> (Instance r)

||| The rule an instance fired.
export
instanceRule : (Instance r) -> RuleId
instanceRule (MkInstance rl _ _ _) = MkRuleId rl

mutual
  ||| A derivation replayed from its original term under its root environment: each contraction's rule body run again
  ||| at its position, under the environment derived there (`underLet` from the replayed bound, `underFix`), each node
  ||| rebuilt by its smart constructor. Its result is provably the derivation's (each contraction's erased equation is
  ||| what the replayed body answers), and each instance met is listed with its terms (`Instance`, firing order), so the
  ||| derivation is the one replay script of an optimization and no log stands beside it.
  export
  replay : (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List (Instance r))
  replay env q d = case replayAt env Refl q Refl d [] of
    (result, latestFirst) => (result, reverse latestFirst)

  ||| The replay from a term and an environment the replay so far has proved the derivation's, instances latest
  ||| first.
  replayAt : (e : PassEnv {r} p renv) -> (0 _ : e = env) -> (x : Rel renv cenv h) -> (0 _ : x = q) -> Derivation env q q'
          -> List (Instance r) -> (Subset (Rel renv cenv h) (\y => y = q'), List (Instance r))
  replayAt _ Refl q Refl Unchanged acc = (Element q Refl, acc)
  replayAt env Refl q Refl (Here rl c) acc = here (ruleBody env rl q) Refl
    where
      here : (k : Contract rl q) -> (0 _ : ruleBody env rl q = k)
          -> (Subset (Rel renv cenv h) (\x => x = q'), List (Instance r))
      here (Contractum x s _ _ _) eq =
        (Element x (contractumOf c eq), MkInstance rl q x (ByBody eq) :: acc)
      here NoRedex          eq = void (noRedexNot c eq)
      here (Inconsistent w) eq = void (inconsistentNot c eq)
  replayAt env Refl q Refl (Chain d e) acc = case replayAt env Refl q Refl d acc of
    (Element x prf, acc') => replayAt env Refl x prf e acc'
  replayAt env Refl (GroupBy hd i g _) Refl (InGroupBy d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkGroupBy hd i' g) (cong (\z => mkGroupBy hd z g) prf), acc')
  replayAt env Refl (OrderLimit i spec _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit i' spec) (cong (\z => mkOrderLimit z spec) prf), acc')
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
  replayAt env Refl (DJoin k l rgt out _) Refl (InDJoin dl dr) acc = case replayAt env Refl l Refl dl acc of
    (Element l' pl, acc1) => case replayAt env Refl rgt Refl dr acc1 of
      (Element r' pr, acc2) => (Element (mkDJoin k l' r' out) (rewrite pl in rewrite pr in Refl), acc2)

  replayArms : (env : PassEnv {r} p renv) -> (as : List (Rel renv cenv h)) -> Derivations env as as' -> List (Instance r)
            -> (Subset (List (Rel renv cenv h)) (\xs => xs = as'), List (Instance r))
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
data Fired : PassEnv {r} p renv -> Rel renv cenv h -> Type where
  Declined : Fired {r} env q
  Rewrote  : (rl : RuleOf p) -> (q' : Rel {r} renv cenv h) -> (0 c : Contraction env rl q q') -> Fired env q
  Broke    : RuleOf p -> (why : Ice) -> Fired {r} env q

||| Rule `r` tried at `q`: its body's answer, the contraction taken from the very equation the body's evaluation gave.
export
fire : (env : PassEnv {r} p renv) -> (rl : RuleOf p) -> (q : Rel renv cenv h) -> Fired env q
fire env rl q = answer (ruleBody env rl q) Refl
  where
    answer : (c : Contract rl q) -> (0 computed : ruleBody env rl q = c) -> Fired env q
    answer NoRedex          _        = Declined
    answer (Contractum q' _ _ _ _) computed = Rewrote rl q' (ByBody computed)
    answer (Inconsistent w) _        = Broke rl w

||| The first rule of `rules`, in the order given, that changes `q`.
export
firstChange : (env : PassEnv {r} p renv) -> List (RuleOf p) -> (q : Rel renv cenv h) -> Fired env q
firstChange _ [] _ = Declined
firstChange env (rl :: rest) q = case fire env rl q of
  Declined => firstChange env rest q
  other    => other
