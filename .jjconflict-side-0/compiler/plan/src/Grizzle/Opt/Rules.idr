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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Ice
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Ice
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Ice
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Ice
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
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
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Existence
import Grizzle.Opt.Decorrelate

%default total

--------------------------------------------------------------------------------------------------------------------
-- The environment

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
-- Rule bodies

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The body of every rule: the one authority for each rule's result.
export
ruleBody : RuleEnv renv -> RuleId -> (q : Rel renv cenv h) -> Contract renv cenv h
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ruleBody _   SelfJoinCollapse       q = selfJoinCollapse q
ruleBody _   KeyedAggregation       q = keyedAggregation q
ruleBody _   SemijoinOneRow         q = semijoinOneRow q
ruleBody _   SemijoinOverArms       q = semijoinOverArms q
ruleBody _   SemijoinGate           q = semijoinGate q
ruleBody _   DecorrelateIndependent q = decorrelateIndependent q
ruleBody env DecorrelateLateral     q = decorrelateLateral env.sizes env.lets q
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ruleBody (SimplifyEnv sizes lets) OrderOfOneRow q = orderOfOneRow sizes lets q
ruleBody _   SemijoinOneRow         q = semijoinOneRow q
ruleBody _   SemijoinOverArms       q = semijoinOverArms q
ruleBody _   SemijoinGate           q = semijoinGate q
ruleBody (ExistenceEnv incs) SemijoinByInclusion q = semijoinByInclusion incs q
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
ruleBody _   OwnRowTest             q = ownRowTest q
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ruleBody _   OwnRowTest             q = ownRowTest q
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ruleBody _   OwnRowTest             q = ownRowTest q
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ruleBody _   DecorrelateIndependent q = decorrelateIndependent q
ruleBody (DecorrelationEnv sizes lets) DecorrelateLateral q = decorrelateLateral sizes lets q
ruleBody _   SelfJoinCollapse       q = selfJoinCollapse q
ruleBody _   KeyedAggregation       q = keyedAggregation q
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
-- Contractions and derivations

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One instance of rule `r` at `q` under `env`: `q'` is the contractum its body computes.
public export
data Contraction : RuleEnv renv -> RuleId -> Rel renv cenv h -> Rel renv cenv h -> Type where
  ByBody : (0 computed : ruleBody env r q = Contractum q') -> Contraction env r q q'

||| One rule at one term under one environment has one result.
export
0 contractionFunctional : Contraction env r q a -> Contraction env r q b -> a = b
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
contractionFunctional (ByBody ea) (ByBody eb) = contractumInjective (trans (sym ea) eb)

mutual
  ||| A sequence of contractions at positions of a term, under the environment its pass reads at the term: one here,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
    InUnion      : Derivation env a a' -> Derivation env b b' -> Derivations env rest rest'
                -> Derivation env (FacetUnion a b rest m) (mkFacetUnion a' b' rest')
    InFix        : Derivation env b b' -> Derivation (underFix env) s s' -> Derivation env (Fix b s m) (mkFix b' s')
    InLet        : Derivation env b b' -> Derivation (underLet env b') y y' -> Derivation env (Let b y m) (mkLet b' y')
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    InDJoin      : Derivation env l l' -> Derivation env r r' -> Derivation env (DJoin k l r out m) (mkDJoin k l' r' out)

  ||| Derivations of a union's further arms: all unchanged, or one per arm.
  public export
  data Derivations : RuleEnv renv -> List (Rel renv cenv h) -> List (Rel renv cenv h) -> Type where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    InDJoin      : Derivation env l l' -> Derivation env rgt r' -> Derivation env (DJoin k l rgt out m) (mkDJoin k l' r' out)

  ||| Derivations of a union's further arms: all unchanged, or one per arm.
  public export
  data Derivations : PassEnv {r} p renv -> List (Rel renv cenv h) -> List (Rel renv cenv h) -> Type where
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
    SameArms : Derivations env as as
    NoArms   : Derivations env [] []
    MoreArms : Derivation env a a' -> Derivations env as as' -> Derivations env (a :: as) (a' :: as')

||| Two derivations in sequence, an unchanged side dropped.
export
chain : Derivation env q q' -> Derivation env q' q'' -> Derivation env q q''
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
chain Same e    = e
chain d    Same = d
=======
chain Unchanged e    = e
chain d    Unchanged = d
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
chain Unchanged e    = e
chain d    Unchanged = d
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
chain Unchanged e    = e
chain d    Unchanged = d
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
chain Unchanged e    = e
chain d    Unchanged = d
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
chain d    e    = Chain d e

mutual
  ||| The rules a derivation fired, in firing order, ahead of `acc`.
  rulesFiredOnto : Derivation env q q' -> List RuleId -> List RuleId
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  rulesFiredOnto Same             acc = acc
  rulesFiredOnto (Here r _)       acc = r :: acc
=======
  rulesFiredOnto Unchanged        acc = acc
  rulesFiredOnto (Here rl _)       acc = MkRuleId rl :: acc
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  rulesFiredOnto Unchanged        acc = acc
  rulesFiredOnto (Here rl _)       acc = MkRuleId rl :: acc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  rulesFiredOnto Unchanged        acc = acc
  rulesFiredOnto (Here rl _)       acc = MkRuleId rl :: acc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  rulesFiredOnto Unchanged        acc = acc
  rulesFiredOnto (Here rl _)       acc = MkRuleId rl :: acc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  rulesFiredOnto (Chain d e)      acc = rulesFiredOnto d (rulesFiredOnto e acc)
  rulesFiredOnto (InGroupBy d)    acc = rulesFiredOnto d acc
  rulesFiredOnto (InOrderLimit d) acc = rulesFiredOnto d acc
  rulesFiredOnto (InUnion a b ds) acc = rulesFiredOnto a (rulesFiredOnto b (armsFiredOnto ds acc))
  rulesFiredOnto (InFix b s)      acc = rulesFiredOnto b (rulesFiredOnto s acc)
  rulesFiredOnto (InLet b y)      acc = rulesFiredOnto b (rulesFiredOnto y acc)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  rulesFiredOnto (InDJoin l r)    acc = rulesFiredOnto l (rulesFiredOnto r acc)
=======
  rulesFiredOnto (InDJoin l rgt)    acc = rulesFiredOnto l (rulesFiredOnto rgt acc)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  rulesFiredOnto (InDJoin l rgt)    acc = rulesFiredOnto l (rulesFiredOnto rgt acc)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  rulesFiredOnto (InDJoin l rgt)    acc = rulesFiredOnto l (rulesFiredOnto rgt acc)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  rulesFiredOnto (InDJoin l rgt)    acc = rulesFiredOnto l (rulesFiredOnto rgt acc)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  armsFiredOnto : Derivations env as as' -> List RuleId -> List RuleId
  armsFiredOnto SameArms        acc = acc
  armsFiredOnto NoArms          acc = acc
  armsFiredOnto (MoreArms d ds) acc = rulesFiredOnto d (armsFiredOnto ds acc)

||| The rules a derivation fired, in firing order (one pass over it).
export
rulesFired : Derivation env q q' -> List RuleId
rulesFired d = rulesFiredOnto d []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

mutual
  ||| A derivation replayed from its original term under its root environment: each contraction's rule body run again
  ||| at its position, under the environment derived there (`underLet` from the replayed bound, `underFix`), each node
  ||| rebuilt by its smart constructor. Its result is provably the derivation's (each contraction's erased equation is
  ||| what the replayed body answers), and each instance met is listed with its terms (`Instance`, firing order), so the
  ||| derivation is the one replay script of an optimization and no log stands beside it.
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  replay : (env : RuleEnv renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List Instance)
=======
  replay : (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List (Instance r))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  replay : (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List (Instance r))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  replay : (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List (Instance r))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  replay : (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Derivation env q q'
        -> (Subset (Rel renv cenv h) (\x => x = q'), List (Instance r))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  replay env q d = case replayAt env Refl q Refl d [] of
    (result, latestFirst) => (result, reverse latestFirst)

  ||| The replay from a term and an environment the replay so far has proved the derivation's, instances latest
  ||| first.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  replayAt env Refl q Refl (Chain d e) acc = case replayAt env Refl q Refl d acc of
    (Element x prf, acc') => replayAt env Refl x prf e acc'
  replayAt env Refl (GroupBy hd i g _) Refl (InGroupBy d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkGroupBy hd i' g) (cong (\z => mkGroupBy hd z g) prf), acc')
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  replayAt env Refl (OrderLimit md i o lim _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit md i' o lim) (cong (\z => mkOrderLimit md z o lim) prf), acc')
=======
  replayAt env Refl (OrderLimit i spec _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit i' spec) (cong (\z => mkOrderLimit z spec) prf), acc')
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  replayAt env Refl (OrderLimit i spec _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit i' spec) (cong (\z => mkOrderLimit z spec) prf), acc')
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  replayAt env Refl (OrderLimit i spec _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit i' spec) (cong (\z => mkOrderLimit z spec) prf), acc')
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  replayAt env Refl (OrderLimit i spec _) Refl (InOrderLimit d) acc = case replayAt env Refl i Refl d acc of
    (Element i' prf, acc') => (Element (mkOrderLimit i' spec) (cong (\z => mkOrderLimit z spec) prf), acc')
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  replayAt env Refl (DJoin k l r out _) Refl (InDJoin dl dr) acc = case replayAt env Refl l Refl dl acc of
    (Element l' pl, acc1) => case replayAt env Refl r Refl dr acc1 of
      (Element r' pr, acc2) => (Element (mkDJoin k l' r' out) (rewrite pl in rewrite pr in Refl), acc2)

  replayArms : (env : RuleEnv renv) -> (as : List (Rel renv cenv h)) -> Derivations env as as' -> List Instance
            -> (Subset (List (Rel renv cenv h)) (\xs => xs = as'), List Instance)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  replayAt env Refl (DJoin k l rgt out _) Refl (InDJoin dl dr) acc = case replayAt env Refl l Refl dl acc of
    (Element l' pl, acc1) => case replayAt env Refl rgt Refl dr acc1 of
      (Element r' pr, acc2) => (Element (mkDJoin k l' r' out) (rewrite pl in rewrite pr in Refl), acc2)

  replayArms : (env : PassEnv {r} p renv) -> (as : List (Rel renv cenv h)) -> Derivations env as as' -> List (Instance r)
            -> (Subset (List (Rel renv cenv h)) (\xs => xs = as'), List (Instance r))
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  Declined => firstChange env rest q
  other    => other
