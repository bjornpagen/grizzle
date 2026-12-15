||| The optimizer: a fixed sequence of passes over every relation of a program, each a fixed point of its rules under a
||| measure (architecture v6 section 2.1 "Optimizer": terminating, improving normalizations, no e-graph, no learned
||| component).
|||
||| A pass sweeps a term bottom up, trying its rules in their fixed order at each node once its children are swept, and
||| repeats the sweep while a sweep changed something. Every change is a contraction by its rule (`Opt.Rules.Contraction`),
||| carried up the changed path by an `Opt.Rules.Derivation`, the one replay script of the optimization,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| and every rule of a pass strictly lowers the pass's measure (each rule states by how much), so a sweep that changed
||| something lowers it; the pass checks that it did, and a sweep that changed something without lowering it is an
||| internal compiler error (a rule broke its stated effect), never a silent stop. The loop recurses on the measure
||| itself (well-founded on `<`, the proof erased), so it needs no fuel.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| and every rule of a pass strictly lowers the pass's cost (each rule states by how much). That a firing did is
||| decided once, where the rule fires (a rule whose contractum does not is an internal compiler error naming its
||| broken effect, never a silent stop); from there the drop is a proof each moved node carries (`Settled.Moved`),
||| carried up every rebuilt node by lemmas over `costOf`, so a sweep that moved the term provably lowered its measure
||| and the loop recurses on the measure itself (well-founded on `<`, the proof erased), with no fuel and no check.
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
|||
||| Cost: a sweep is one visit of each node with at most the pass's rules tried there, O(n r) for n nodes; a pass runs
||| at most its measure's first value of sweeps, quadratic in n in the worst case, one or two sweeps in practice (each
||| rule's output is in normal form for the rules before it in the sequence).
module Grizzle.Opt.Passes

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Logical.Program
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Logical.Program
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Logical.Program
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Program
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.DPair
import Control.WellFounded
import Data.Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Opt.Inclusion
import Data.DPair
import Control.WellFounded
import Data.Nat
import Control.Relation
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
import Data.List1

%default total

--------------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Passes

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

||| The fixed sequence: simplify; collapse existence tests (their selections then simplify); unnest dependent joins (the
||| regions they leave then fuse); merge atoms and read keyed aggregations (on the fused regions), then simplify again.
export
passSequence : List PassId
passSequence = [Simplify, Existence, Simplify, Decorrelation, Simplify, Keys, Simplify]

||| A pass's rules in the order it tries them.
passRules : PassId -> List RuleId
passRules Simplify =
  [ SelectFalse, EmptyRegion, EmptyInput, EmptyDependentJoin, EmptyArm, EmptyBinding, SelectTrue, SelectDuplicate
  , ConstantRow, LetDead, RegionFusion ]
passRules Existence     = [SemijoinOverArms, SemijoinOneRow, SemijoinGate]
passRules Decorrelation = [DecorrelateIndependent, DecorrelateLateral]
passRules Keys          = [SelfJoinCollapse, KeyedAggregation]

||| A pass's environment over a relation no binding encloses: only decorrelation reads the enclosing lets' bounds.
passEnv : SizeEnv -> PassId -> RuleEnv []
passEnv calls Decorrelation = MkRuleEnv calls ReadBounds NoBindings
passEnv calls Simplify      = MkRuleEnv calls IgnoreBounds NoBindings
passEnv calls Existence     = MkRuleEnv calls IgnoreBounds NoBindings
passEnv calls Keys          = MkRuleEnv calls IgnoreBounds NoBindings

--------------------------------------------------------------------------------------------------------------------
-- Measures

||| An atom's weight in the existence measure: one, but none for an atom of no row (the empty form's).
atomWeight : Atom renv cenv h -> Nat
atomWeight (AtomRel _)            = 1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Measures

||| A term's cost under a pass: its measure, which every rule of the pass lowers, beside the weight of its regions (its
||| atoms of at least one row, two per conjunct), which only Existence reads (at each test's right side) and only
||| Existence computes; every other pass's weight is none.
public export
record Cost where
  constructor MkCost
  measure : Nat
  weight  : Nat

||| Two costs side by side (read by projection, so a cost of children no one has evaluated still adds up).
public export
both : Cost -> Cost -> Cost
both x y = MkCost (x.measure + y.measure) (x.weight + y.weight)

||| An atom's weight in the existence measure: one, but none for an atom of no row (the empty form's).
public export
atomWeight : Atom {r} renv cenv h -> Nat
atomWeight (AtomRel _)            = 1
atomWeight (AtomDerived _)        = 1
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
atomWeight (AtomLet _ _)          = 1
atomWeight (AtomRows _ _)         = 1
atomWeight (AtomValues _ [])      = 0
atomWeight (AtomValues _ (_ :: _)) = 1
atomWeight (AtomCall _ _ _)       = 1

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomsWeight : Atoms renv cenv out -> Nat
atomsWeight AtomsNil           = 0
atomsWeight (AtomsSnoc rest a) = atomsWeight rest + atomWeight a

||| A term's measure under a pass, beside the weight of its regions (its atoms of at least one row, two per conjunct),
||| which the existence measure reads at each test's right side; both in one bottom-up visit.
record Measured where
  constructor MkMeasured
  measure : Nat
  weight  : Nat

both : Measured -> Measured -> Measured
both (MkMeasured m w) (MkMeasured m' w') = MkMeasured (m + m') (w + w')

||| A node's own share of the measure, its children's measures beside it:
||| - Simplify: two per node, one per atom, two per conjunct, one per region reading a correlation row;
||| - Existence: one plus the right side's region weight, per semijoin and antijoin;
||| - Decorrelation: one per inner and exactly-one dependent join;
||| - Keys: one per atom, two per aggregation.
dkindShare : PassId -> DKind -> (rightWeight : Nat) -> Nat
dkindShare Simplify      _      _ = 2
dkindShare Existence     DSemi  w = S w
dkindShare Existence     DAnti  w = S w
dkindShare Existence     DInner _ = 0
dkindShare Existence     DOne   _ = 0
dkindShare Decorrelation DInner _ = 1
dkindShare Decorrelation DOne   _ = 1
dkindShare Decorrelation DSemi  _ = 0
dkindShare Decorrelation DAnti  _ = 0
dkindShare Keys          _      _ = 0

||| A non-region node's share that is not a dependent join's: two under Simplify, two for an aggregation under Keys.
innerShare : PassId -> (isAggregation : Bool) -> Nat
innerShare Simplify      _     = 2
innerShare Keys          True  = 2
innerShare Keys          False = 0
innerShare Existence     _     = 0
innerShare Decorrelation _     = 0

regionShare : PassId -> Atoms renv cenv out -> List e -> ThinMask -> Nat
regionShare Simplify      atoms sel m = 2 + atomsCount atoms + 2 * length sel + (if maskIsEmpty m then 0 else 1)
regionShare Keys          atoms _   _ = atomsCount atoms
regionShare Existence     _     _   _ = 0
regionShare Decorrelation _     _   _ = 0

mutual
  measured : PassId -> Rel renv cenv h -> Measured
  measured p (Join _ atoms sel _ _ m) = MkMeasured (regionShare p atoms sel m) (atomsWeight atoms + 2 * length sel)
  measured p (GroupBy _ input _ _) = both (MkMeasured (innerShare p True) 0) (measured p input)
  measured p (OrderLimit _ input _ _ _) = both (MkMeasured (innerShare p False) 0) (measured p input)
  measured p (FacetUnion a b rest _) =
    both (MkMeasured (innerShare p False) 0) (both (measured p a) (both (measured p b) (armsMeasured p rest)))
  measured p (Fix base arm _) = both (MkMeasured (innerShare p False) 0) (both (measured p base) (measured p arm))
  measured p (Let bound body _) = both (MkMeasured (innerShare p False) 0) (both (measured p bound) (measured p body))
  measured p (DJoin k left right _ _) =
    let r = measured p right in
    both (MkMeasured (dkindShare p k r.weight) 0) (both (measured p left) r)

  armsMeasured : PassId -> List (Rel renv cenv h) -> Measured
  armsMeasured _ []        = MkMeasured 0 0
  armsMeasured p (a :: as) = both (measured p a) (armsMeasured p as)

||| Each pass's measure, as its rules' documentation states it (`dkindShare`, `innerShare`, `regionShare`).
export
measureOf : PassId -> Rel renv cenv h -> Nat
measureOf p q = (measured p q).measure
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
atomsWeight : Atoms {r} renv cenv out -> Nat
atomsWeight AtomsNil           = 0
atomsWeight (AtomsSnoc rest a) = atomsWeight rest + atomWeight a
atomsWeight (AtomsBuiltin rest _ hd) = atomsWeight rest + 1

||| A region's cost under a pass:
||| - Simplify: two, one per atom, two per conjunct, one where it reads a correlation row;
||| - Existence: no measure, its weight;
||| - Decorrelation: none;
||| - Keys: one per atom.
public export
regionCost : PassId -> Atoms {r} renv cenv out -> List e -> ThinMask -> Cost
regionCost Simplify      atoms sel m =
  MkCost (2 + atomsCount atoms + 2 * length sel + (if maskIsEmpty m then 0 else 1)) 0
regionCost Existence     atoms sel _ = MkCost 0 (atomsWeight atoms + 2 * length sel)
regionCost Decorrelation _     _   _ = MkCost 0 0
regionCost Keys          atoms _   _ = MkCost (atomsCount atoms) 0

||| The nodes above regions, other than dependent joins.
public export
data NodeKind = Aggregation | Ordering | Union | Recursion | Binding

||| A node's own share of the measure: two per node under Simplify, two per aggregation under Keys, none otherwise.
public export
nodeShare : PassId -> NodeKind -> Nat
nodeShare Simplify      _           = 2
nodeShare Keys          Aggregation = 2
nodeShare Keys          Ordering    = 0
nodeShare Keys          Union       = 0
nodeShare Keys          Recursion   = 0
nodeShare Keys          Binding     = 0
nodeShare Existence     _           = 0
nodeShare Decorrelation _           = 0

||| A dependent join's own share: two under Simplify; one plus its right side's weight per semijoin and antijoin under
||| Existence; one per inner join under Decorrelation; none under Keys.
public export
djoinShare : PassId -> DKind -> (rightWeight : Nat) -> Nat
djoinShare Simplify      _      _ = 2
djoinShare Existence     DSemi  w = S w
djoinShare Existence     DAnti  w = S w
djoinShare Existence     DInner _ = 0
djoinShare Existence     DMark  _ = 0
djoinShare Decorrelation DInner _ = 1
djoinShare Decorrelation DSemi  _ = 0
djoinShare Decorrelation DAnti  _ = 0
djoinShare Decorrelation DMark  _ = 0
djoinShare Keys          _      _ = 0

mutual
  ||| A term's cost under a pass: its node's share beside its children's costs (one visit). It reads the term before
  ||| the pass, so it reduces over any node a smart constructor builds, whatever the pass.
  public export
  costOf : PassId -> Rel {r} renv cenv h -> Cost
  costOf p (Join _ atoms sel _ _ m)    = regionCost p atoms sel m.mask
  costOf p (GroupBy _ input _ _)       = both (MkCost (nodeShare p Aggregation) 0) (costOf p input)
  costOf p (OrderLimit input _ _)  = both (MkCost (nodeShare p Ordering) 0) (costOf p input)
  costOf p (FacetUnion a b rest _)     =
    both (MkCost (nodeShare p Union) 0) (both (costOf p a) (both (costOf p b) (costArms p rest)))
  costOf p (Fix base arm _)            = both (MkCost (nodeShare p Recursion) 0) (both (costOf p base) (costOf p arm))
  costOf p (Let bound body _)          = both (MkCost (nodeShare p Binding) 0) (both (costOf p bound) (costOf p body))
  costOf p (DJoin k left right _ _)    =
    both (MkCost (djoinShare p k (costOf p right).weight) 0) (both (costOf p left) (costOf p right))

  public export
  costArms : PassId -> List (Rel {r} renv cenv h) -> Cost
  costArms _ []        = MkCost 0 0
  costArms p (a :: as) = both (costOf p a) (costArms p as)

||| Each pass's measure, as its rules' documentation states it.
public export
measureOf : PassId -> Rel {r} renv cenv h -> Nat
measureOf p q = (costOf p q).measure

--------------------------------------------------------------------------------------------------------------------
-- What a change does to the cost

||| A change lowers a cost: its measure strictly, its weight never up.
public export
data Lower : (after, before : Cost) -> Type where
  Lowered : {0 after, before : Cost} -> LT after.measure before.measure -> LTE after.weight before.weight
         -> Lower after before

||| A cost no higher than another.
public export
data NoHigher : (after, before : Cost) -> Type where
  NotHigher : {0 after, before : Cost} -> LTE after.measure before.measure -> LTE after.weight before.weight
           -> NoHigher after before

0 noHigherRefl : (c : Cost) -> NoHigher c c
noHigherRefl _ = NotHigher reflexive reflexive

0 lowerNoHigher : Lower a b -> NoHigher a b
lowerNoHigher (Lowered lt le) = NotHigher (lteSuccLeft lt) le

0 lowerTrans : Lower a b -> Lower b c -> Lower a c
lowerTrans (Lowered lt le) (Lowered lt' le') = Lowered (transitive lt (lteSuccLeft lt')) (transitive le le')

0 ltFirst : LT x' x -> LTE y' y -> LT (x' + y') (x + y)
ltFirst lt le = plusLteMonotone lt le

0 ltSecond : (x', x : Nat) -> LTE x' x -> LT y' y -> LT (x' + y') (x + y)
ltSecond x' _ le lt = rewrite plusSuccRightSucc x' y' in plusLteMonotone le lt

||| The first of two sides lowered, the second no higher: the pair lowered. The costs are explicit: a sum of costs
||| no one has evaluated is read only by projection, which unification cannot invert.
0 lowerFirst : (x', x, y', y : Cost) -> Lower x' x -> NoHigher y' y -> Lower (both x' y') (both x y)
lowerFirst _ _ _ _ (Lowered lt lw) (NotHigher le lw') = Lowered (ltFirst lt le) (plusLteMonotone lw lw')

||| The second of two sides lowered, the first no higher: the pair lowered.
0 lowerSecond : (x', x, y', y : Cost) -> NoHigher x' x -> Lower y' y -> Lower (both x' y') (both x y)
lowerSecond x' x _ _ (NotHigher le lw) (Lowered lt lw') =
  Lowered (ltSecond x'.measure x.measure le lt) (plusLteMonotone lw lw')

0 noHigherBoth : (x', x, y', y : Cost) -> NoHigher x' x -> NoHigher y' y -> NoHigher (both x' y') (both x y)
noHigherBoth _ _ _ _ (NotHigher le lw) (NotHigher le' lw') = NotHigher (plusLteMonotone le le') (plusLteMonotone lw lw')

||| A node's fixed share beside a lowered cost: lowered.
0 lowerUnder : (s : Nat) -> (x', x : Cost) -> Lower x' x -> Lower (both (MkCost s 0) x') (both (MkCost s 0) x)
lowerUnder s x' x (Lowered lt le) =
  Lowered (rewrite plusSuccRightSucc s x'.measure in plusLteMonotoneLeft s (S x'.measure) x.measure lt) le

||| A dependent join's share never rises with its right side's weight.
0 djoinShareNoHigher : (p : PassId) -> (k : DKind) -> LTE w' w -> LTE (djoinShare p k w') (djoinShare p k w)
djoinShareNoHigher Simplify      _      _  = reflexive
djoinShareNoHigher Existence     DSemi  le = LTESucc le
djoinShareNoHigher Existence     DAnti  le = LTESucc le
djoinShareNoHigher Existence     DInner _  = LTEZero
djoinShareNoHigher Existence     DMark  _  = LTEZero
djoinShareNoHigher Decorrelation DInner _  = reflexive
djoinShareNoHigher Decorrelation DSemi  _  = LTEZero
djoinShareNoHigher Decorrelation DAnti  _  = LTEZero
djoinShareNoHigher Decorrelation DMark  _  = LTEZero
djoinShareNoHigher Keys          _      _  = LTEZero

||| A dependent join over its sides, their pair lowered and its right side's weight no higher: lowered, its share no
||| higher.
0 lowerDJoin : (p : PassId) -> (k : DKind) -> (l', l, rc', rc : Cost) -> Lower (both l' rc') (both l rc)
            -> LTE rc'.weight rc.weight
            -> Lower (both (MkCost (djoinShare p k rc'.weight) 0) (both l' rc'))
                     (both (MkCost (djoinShare p k rc.weight) 0) (both l rc))
lowerDJoin p k l' l rc' rc (Lowered lt lw) rw =
  Lowered (ltSecond (djoinShare p k rc'.weight) (djoinShare p k rc.weight) (djoinShareNoHigher p k rw) lt) lw

0 weightOfNoHigher : NoHigher a b -> LTE a.weight b.weight
weightOfNoHigher (NotHigher _ lw) = lw

0 weightOfLower : Lower a b -> LTE a.weight b.weight
weightOfLower (Lowered _ lw) = lw

0 measureOfLower : Lower a b -> LT a.measure b.measure
measureOfLower (Lowered lt _) = lt

||| Whether a rule's contractum lowered its redex's cost, as the rule states it does.
decLower : (after, before : Cost) -> Dec (Lower after before)
decLower after before = case (isLT after.measure before.measure, isLTE after.weight before.weight) of
  (Yes lt, Yes le) => Yes (Lowered lt le)
  (No no, _)       => No (\(Lowered lt _) => no lt)
  (_, No no)       => No (\(Lowered _ le) => no le)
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
-- Sweeps

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A subterm after a sweep under an environment: kept as it was, or moved, with its derivation (the replay script of
||| the move).
data Settled : RuleEnv renv -> Rel renv cenv h -> Type where
  Kept  : Settled env q
  Moved : (q' : Rel renv cenv h) -> (d : Derivation env q q') -> Settled env q

||| A sweep's answer: the settled term, or the inconsistency a rule met.
data Swept : RuleEnv renv -> Rel renv cenv h -> Type where
  Failed : (why : String) -> Swept env q
  Sound  : Settled env q -> Swept env q

termOf : (q : Rel renv cenv h) -> Settled env q -> Rel renv cenv h
termOf q Kept         = q
termOf _ (Moved q' _) = q'

derivationOf : (s : Settled env q) -> Derivation env q (termOf q s)
derivationOf Kept        = Same
derivationOf (Moved _ d) = d

moved : Settled env q -> Bool
moved Kept        = False
moved (Moved _ _) = True

||| A union's further arms after a sweep.
data SettledArms : RuleEnv renv -> List (Rel renv cenv h) -> Type where
  ArmsKept  : SettledArms env as
  ArmsMoved : (as' : List (Rel renv cenv h)) -> (ds : Derivations env as as') -> SettledArms env as

data SweptArms : RuleEnv renv -> List (Rel renv cenv h) -> Type where
  ArmsFailed : (why : String) -> SweptArms env as
  ArmsSound  : SettledArms env as -> SweptArms env as

armsOf : (as : List (Rel renv cenv h)) -> SettledArms env as -> List (Rel renv cenv h)
armsOf as ArmsKept          = as
armsOf _  (ArmsMoved as' _) = as'

armsDerivationOf : (as : List (Rel renv cenv h)) -> (s : SettledArms env as) -> Derivations env as (armsOf as s)
armsDerivationOf as ArmsKept           = SameArms
armsDerivationOf _  (ArmsMoved _ ds)   = ds

armsMoved : SettledArms env as -> Bool
armsMoved ArmsKept        = False
armsMoved (ArmsMoved _ _) = True

||| The pass's first rule that changes a node, after its children: the node's contraction chained after theirs.
atNode : (env : RuleEnv renv) -> PassId -> (q : Rel renv cenv h) -> Settled env q -> Swept env q
atNode env p q s = case firstChange env (passRules p) (termOf q s) of
  Declined       => Sound s
  Rewrote r q2 c => Sound (Moved q2 (chain (derivationOf s) (Here r c)))
  Broke r why    => Failed ("optimizer rule " ++ ruleName r ++ " met " ++ why)

||| A node rebuilt from moved children by its smart constructor: its stored mask must be the one the same constructor
||| gives its old children, or the node was stale, an internal inconsistency the rebuild would otherwise hide.
rebuild : (stored, fromOld : ThinMask) -> Lazy (Swept env q) -> Swept env q
rebuild stored fromOld result =
  if stored == fromOld then result
  else Failed "a node whose stored mask is not its children's (a stale mask) was rebuilt"

mutual
  ||| One bottom-up sweep: the children first, then the pass's first rule that changes the node.
  sweep : (env : RuleEnv renv) -> PassId -> (q : Rel renv cenv h) -> Swept env q
  sweep env p q = case sweepChildren env p q of
    Failed why => Failed why
    Sound s    => atNode env p q s

  ||| The node with its children swept, rebuilt by its smart constructor (its mask recomputed) only where a child moved.
  sweepChildren : (env : RuleEnv renv) -> PassId -> (q : Rel renv cenv h) -> Swept env q
  sweepChildren _ _ (Join _ _ _ _ _ _) = Sound Kept
  sweepChildren env p (GroupBy hd input g m) = case sweep env p input of
    Failed why        => Failed why
    Sound Kept        => Sound Kept
    Sound (Moved i d) => rebuild m (relMask (mkGroupBy hd input g)) (Sound (Moved (mkGroupBy hd i g) (InGroupBy d)))
  sweepChildren env p (OrderLimit md input o lim m) = case sweep env p input of
    Failed why        => Failed why
    Sound Kept        => Sound Kept
    Sound (Moved i d) =>
      rebuild m (relMask (mkOrderLimit md input o lim)) (Sound (Moved (mkOrderLimit md i o lim) (InOrderLimit d)))
  sweepChildren env p (FacetUnion a b rest m) = case sweep env p a of
    Failed why => Failed why
    Sound sa => case sweep env p b of
      Failed why => Failed why
      Sound sb => case sweepArms env p rest of
        ArmsFailed why => Failed why
        ArmsSound sr =>
          if moved sa || moved sb || armsMoved sr
            then rebuild m (relMask (mkFacetUnion a b rest)) $
                   Sound (Moved (mkFacetUnion (termOf a sa) (termOf b sb) (armsOf rest sr))
                                (InUnion (derivationOf sa) (derivationOf sb) (armsDerivationOf rest sr)))
            else Sound Kept
  sweepChildren env p (Fix base arm m) = case sweep env p base of
    Failed why => Failed why
    Sound sb => case sweep (underFix env) p arm of
      Failed why => Failed why
      Sound ss =>
        if moved sb || moved ss
          then rebuild m (relMask (mkFix base arm)) $
                 Sound (Moved (mkFix (termOf base sb) (termOf arm ss)) (InFix (derivationOf sb) (derivationOf ss)))
          else Sound Kept
  sweepChildren env p (Let bound body m) = case sweep env p bound of
    Failed why => Failed why
    Sound sb => case sweep (underLet env (termOf bound sb)) p body of
      Failed why => Failed why
      Sound sy =>
        if moved sb || moved sy
          then rebuild m (relMask (mkLet bound body)) $
                 Sound (Moved (mkLet (termOf bound sb) (termOf body sy)) (InLet (derivationOf sb) (derivationOf sy)))
          else Sound Kept
  sweepChildren env p (DJoin k left right out m) = case sweep env p left of
    Failed why => Failed why
    Sound sl => case sweep env p right of
      Failed why => Failed why
      Sound sr =>
        if moved sl || moved sr
          then rebuild m (relMask (mkDJoin k left right out)) $
                 Sound (Moved (mkDJoin k (termOf left sl) (termOf right sr) out)
                              (InDJoin (derivationOf sl) (derivationOf sr)))
          else Sound Kept

  sweepArms : (env : RuleEnv renv) -> PassId -> (as : List (Rel renv cenv h)) -> SweptArms env as
  sweepArms _ _ [] = ArmsSound ArmsKept
  sweepArms env p (a :: as) = case sweep env p a of
    Failed why => ArmsFailed why
    Sound sa => case sweepArms env p as of
      ArmsFailed why => ArmsFailed why
      ArmsSound sr =>
        if moved sa || armsMoved sr
          then ArmsSound (ArmsMoved (termOf a sa :: armsOf as sr) (MoreArms (derivationOf sa) (armsDerivationOf as sr)))
          else ArmsSound ArmsKept

||| The passes a relation went through, each its derivation under that pass's environment over the installation's
||| call bounds, in sequence order.
public export
data Passed : (rowBounds : SizeEnv) -> Rel [] cenv h -> Rel [] cenv h -> Type where
  NoPass   : Passed rowBounds q q
  ThenPass : (p : PassId) -> Derivation (passEnv rowBounds p) q q' -> Passed rowBounds q' q'' -> Passed rowBounds q q''

||| The rules a relation's passes fired, in firing order.
export
passedRules : Passed rowBounds q q' -> List RuleId
passedRules NoPass           = []
passedRules (ThenPass _ d r) = rulesFired d ++ passedRules r
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A subterm after a sweep under its pass's environment: kept as it was, or moved, with its derivation (the replay
||| script of the move) and the proof (erased) that the move lowered the pass's cost.
public export
data Settled : PassEnv {r} p renv -> Rel renv cenv h -> Type where
  Kept  : {0 p : PassId} -> {0 env : PassEnv {r} p renv} -> Settled env q
  Moved : {0 p : PassId} -> {0 env : PassEnv {r} p renv} -> (q' : Rel renv cenv h) -> (d : Derivation env q q')
       -> (0 lower : Lower (costOf p q') (costOf p q)) -> Settled env q

||| A sweep's answer: the settled term, or the inconsistency a rule met.
public export
data Swept : PassEnv {r} p renv -> Rel renv cenv h -> Type where
  Failed : (why : Ice) -> Swept {r} env q
  Sound  : Settled env q -> Swept {r} env q

export
termOf : (q : Rel {r} renv cenv h) -> Settled env q -> Rel renv cenv h
termOf q Kept           = q
termOf _ (Moved q' _ _) = q'

export
derivationOf : (s : Settled env q) -> Derivation env q (termOf q s)
derivationOf Kept          = Unchanged
derivationOf (Moved _ d _) = d

0 settledNoHigher : {0 p : PassId} -> {0 env : PassEnv {r} p renv} -> {0 q : Rel {r} renv cenv h} -> (s : Settled env q)
                 -> NoHigher (costOf p (termOf q s)) (costOf p q)
settledNoHigher Kept              = noHigherRefl _
settledNoHigher (Moved _ _ lower) = lowerNoHigher lower

||| A union's further arms after a sweep.
public export
data SettledArms : PassEnv {r} p renv -> List (Rel renv cenv h) -> Type where
  ArmsKept  : {0 p : PassId} -> {0 env : PassEnv {r} p renv} -> SettledArms env as
  ArmsMoved : {0 p : PassId} -> {0 env : PassEnv {r} p renv} -> (as' : List (Rel renv cenv h))
           -> (ds : Derivations env as as') -> (0 lower : Lower (costArms p as') (costArms p as)) -> SettledArms env as

public export
data SweptArms : PassEnv {r} p renv -> List (Rel renv cenv h) -> Type where
  ArmsFailed : (why : Ice) -> SweptArms {r} env as
  ArmsSound  : SettledArms env as -> SweptArms {r} env as

export
armsOf : (as : List (Rel {r} renv cenv h)) -> SettledArms env as -> List (Rel renv cenv h)
armsOf as ArmsKept            = as
armsOf _  (ArmsMoved as' _ _) = as'

export
armsDerivationOf : (as : List (Rel {r} renv cenv h)) -> (s : SettledArms env as) -> Derivations env as (armsOf as s)
armsDerivationOf as ArmsKept            = SameArms
armsDerivationOf _  (ArmsMoved _ ds _)  = ds

0 armsNoHigher : {0 p : PassId} -> {0 env : PassEnv {r} p renv} -> {0 as : List (Rel {r} renv cenv h)} -> (s : SettledArms env as)
              -> NoHigher (costArms p (armsOf as s)) (costArms p as)
armsNoHigher ArmsKept              = noHigherRefl _
armsNoHigher (ArmsMoved _ _ lower) = lowerNoHigher lower

||| The pass's first rule that changes a node, after its children: the node's contraction chained after theirs, its
||| cost lowered as the rule states. A rule whose contractum does not lower its redex's cost broke its stated effect:
||| an internal compiler error at the rule's firing.
export
atNode : (p : PassId) -> (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Settled env q -> Swept env q
atNode p env q s = case firstChange env (passRules p) (termOf q s) of
  Declined       => Sound s
  Rewrote rl q2 c => case decLower (costOf p q2) (costOf p (termOf q s)) of
    No _      => Failed (MkIce InOptPasses (Rejected MeasureNotLowered WholeInstallation))
    Yes lower => case s of
      Kept             => Sound (Moved q2 (Here rl c) lower)
      Moved q1 d lower1 => Sound (Moved q2 (chain d (Here rl c)) (lowerTrans lower lower1))
  Broke _ why    => Failed why

mutual
  ||| One bottom-up sweep: the children first, then the pass's first rule that changes the node.
  export
  sweep : (p : PassId) -> (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Swept env q
  sweep p env q = case sweepChildren p env q of
    Failed why => Failed why
    Sound s    => atNode p env q s

  ||| The node with its children swept, rebuilt by its smart constructor (its mask its formula over the moved children)
  ||| only where a child moved, its cost lowered with the child's (by the lemmas above, at their explicit costs).
  export
  sweepChildren : (p : PassId) -> (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Swept env q
  sweepChildren _ _ (Join _ _ _ _ _ _) = Sound Kept
  sweepChildren p env (GroupBy hd input g m) = case sweep p env input of
    Failed why              => Failed why
    Sound Kept              => Sound Kept
    Sound (Moved i d lower) =>
      Sound (Moved (mkGroupBy hd i g) (InGroupBy d)
                   (lowerUnder (nodeShare p Aggregation) (costOf p i) (costOf p input) lower))
  sweepChildren p env (OrderLimit input spec m) = case sweep p env input of
    Failed why              => Failed why
    Sound Kept              => Sound Kept
    Sound (Moved i d lower) =>
      Sound (Moved (mkOrderLimit i spec) (InOrderLimit d)
                   (lowerUnder (nodeShare p Ordering) (costOf p i) (costOf p input) lower))
  sweepChildren p env (FacetUnion a b rest m) = case sweep p env a of
    Failed why => Failed why
    Sound sa => case sweep p env b of
      Failed why => Failed why
      Sound sb => case sweepArms p env rest of
        ArmsFailed why => Failed why
        ArmsSound sr =>
          case (sa, sb, sr) of
            (Kept, Kept, ArmsKept) => Sound Kept
            (Moved a' da la, _, _) =>
              Sound (Moved (mkFacetUnion a' (termOf b sb) (armsOf rest sr))
                           (InUnion da (derivationOf sb) (armsDerivationOf rest sr))
                           (lowerUnder (nodeShare p Union)
                             (both (costOf p a') (both (costOf p (termOf b sb)) (costArms p (armsOf rest sr))))
                             (both (costOf p a) (both (costOf p b) (costArms p rest)))
                             (lowerFirst (costOf p a') (costOf p a)
                               (both (costOf p (termOf b sb)) (costArms p (armsOf rest sr)))
                               (both (costOf p b) (costArms p rest)) la
                               (noHigherBoth (costOf p (termOf b sb)) (costOf p b)
                                 (costArms p (armsOf rest sr)) (costArms p rest)
                                 (settledNoHigher sb) (armsNoHigher sr)))))
            (Kept, Moved b' db lb, _) =>
              Sound (Moved (mkFacetUnion a b' (armsOf rest sr)) (InUnion Unchanged db (armsDerivationOf rest sr))
                           (lowerUnder (nodeShare p Union)
                             (both (costOf p a) (both (costOf p b') (costArms p (armsOf rest sr))))
                             (both (costOf p a) (both (costOf p b) (costArms p rest)))
                             (lowerSecond (costOf p a) (costOf p a)
                               (both (costOf p b') (costArms p (armsOf rest sr)))
                               (both (costOf p b) (costArms p rest)) (noHigherRefl (costOf p a))
                               (lowerFirst (costOf p b') (costOf p b) (costArms p (armsOf rest sr)) (costArms p rest)
                                 lb (armsNoHigher sr)))))
            (Kept, Kept, ArmsMoved rest' ds lr) =>
              Sound (Moved (mkFacetUnion a b rest') (InUnion Unchanged Unchanged ds)
                           (lowerUnder (nodeShare p Union)
                             (both (costOf p a) (both (costOf p b) (costArms p rest')))
                             (both (costOf p a) (both (costOf p b) (costArms p rest)))
                             (lowerSecond (costOf p a) (costOf p a)
                               (both (costOf p b) (costArms p rest')) (both (costOf p b) (costArms p rest))
                               (noHigherRefl (costOf p a))
                               (lowerSecond (costOf p b) (costOf p b) (costArms p rest') (costArms p rest)
                                 (noHigherRefl (costOf p b)) lr))))
  sweepChildren p env (Fix base arm m) = case sweep p env base of
    Failed why => Failed why
    Sound sb => case sweep p (underFix env) arm of
      Failed why => Failed why
      Sound ss => case (sb, ss) of
        (Kept, Kept) => Sound Kept
        (Moved b' db lb, _) =>
          Sound (Moved (mkFix b' (termOf arm ss)) (InFix db (derivationOf ss))
                       (lowerUnder (nodeShare p Recursion)
                         (both (costOf p b') (costOf p (termOf arm ss))) (both (costOf p base) (costOf p arm))
                         (lowerFirst (costOf p b') (costOf p base) (costOf p (termOf arm ss)) (costOf p arm)
                           lb (settledNoHigher ss))))
        (Kept, Moved s' ds ls) =>
          Sound (Moved (mkFix base s') (InFix Unchanged ds)
                       (lowerUnder (nodeShare p Recursion)
                         (both (costOf p base) (costOf p s')) (both (costOf p base) (costOf p arm))
                         (lowerSecond (costOf p base) (costOf p base) (costOf p s') (costOf p arm)
                           (noHigherRefl (costOf p base)) ls)))
  sweepChildren p env (Let bound body m) = case sweep p env bound of
    Failed why => Failed why
    Sound Kept => case sweep p (underLet env bound) body of
      Failed why => Failed why
      Sound Kept => Sound Kept
      Sound (Moved y' dy ly) =>
        Sound (Moved (mkLet bound y') (InLet Unchanged dy)
                     (lowerUnder (nodeShare p Binding) (both (costOf p bound) (costOf p y'))
                       (both (costOf p bound) (costOf p body))
                       (lowerSecond (costOf p bound) (costOf p bound) (costOf p y') (costOf p body)
                         (noHigherRefl (costOf p bound)) ly)))
    Sound (Moved b' db lb) => case sweep p (underLet env b') body of
      Failed why => Failed why
      Sound sy =>
        Sound (Moved (mkLet b' (termOf body sy)) (InLet db (derivationOf sy))
                     (lowerUnder (nodeShare p Binding) (both (costOf p b') (costOf p (termOf body sy)))
                       (both (costOf p bound) (costOf p body))
                       (lowerFirst (costOf p b') (costOf p bound) (costOf p (termOf body sy)) (costOf p body) lb
                         (settledNoHigher sy))))
  sweepChildren p env (DJoin k left right out m) = case sweep p env left of
    Failed why => Failed why
    Sound sl => case sweep p env right of
      Failed why => Failed why
      Sound sr => case (sl, sr) of
        (Kept, Kept) => Sound Kept
        (Moved l' dl ll, _) =>
          Sound (Moved (mkDJoin k l' (termOf right sr) out) (InDJoin dl (derivationOf sr))
                       (lowerDJoin p k (costOf p l') (costOf p left) (costOf p (termOf right sr)) (costOf p right)
                         (lowerFirst (costOf p l') (costOf p left) (costOf p (termOf right sr)) (costOf p right)
                           ll (settledNoHigher sr))
                         (weightOfNoHigher (settledNoHigher sr))))
        (Kept, Moved r' dr lr) =>
          Sound (Moved (mkDJoin k left r' out) (InDJoin Unchanged dr)
                       (lowerDJoin p k (costOf p left) (costOf p left) (costOf p r') (costOf p right)
                         (lowerSecond (costOf p left) (costOf p left) (costOf p r') (costOf p right)
                           (noHigherRefl (costOf p left)) lr)
                         (weightOfLower lr)))

  export
  sweepArms : (p : PassId) -> (env : PassEnv {r} p renv) -> (as : List (Rel renv cenv h)) -> SweptArms env as
  sweepArms _ _ [] = ArmsSound ArmsKept
  sweepArms p env (a :: as) = case sweep p env a of
    Failed why => ArmsFailed why
    Sound sa => case sweepArms p env as of
      ArmsFailed why => ArmsFailed why
      ArmsSound sr => case (sa, sr) of
        (Kept, ArmsKept) => ArmsSound ArmsKept
        (Moved a' da la, _) =>
          ArmsSound (ArmsMoved (a' :: armsOf as sr) (MoreArms da (armsDerivationOf as sr))
                               (lowerFirst (costOf p a') (costOf p a) (costArms p (armsOf as sr)) (costArms p as)
                                 la (armsNoHigher sr)))
        (Kept, ArmsMoved as' ds lr) =>
          ArmsSound (ArmsMoved (a :: as') (MoreArms Unchanged ds)
                               (lowerSecond (costOf p a) (costOf p a) (costArms p as') (costArms p as)
                                 (noHigherRefl (costOf p a)) lr))

||| The rounds of unnesting: each unnests dependent joins, then simplifies (the regions they leave fuse), and another
||| round runs while the last lowered the number of inner dependent joins and left some: a join nested inside a
||| query's right side becomes a region only once the join below it is unnested and fused, so two levels of row-bound
||| queries take two rounds.
public export
data Rounds : List PassId -> Type where
  LastRound : Rounds [Decorrelation, Simplify]
  MoreRound : Rounds rs -> Rounds (Decorrelation :: Simplify :: rs)

||| The schedule: simplify; collapse existence tests (their selections then simplify); the rounds of unnesting; merge
||| atoms and read keyed aggregations (on the fused regions), then simplify again.
public export
data Scheduled : List PassId -> Type where
  MkScheduled : Rounds rs -> Scheduled ([Simplify, Existence, Simplify] ++ rs ++ [Keys, Simplify])

||| The passes a relation went through, indexed by the schedule they ran: each its derivation under that pass's
||| environment over the installation's call bounds and the proof (erased) that its result is the pass's fixed point
||| (a sweep of it keeps it), in sequence order, every pass of the schedule once.
public export
data Passed : (facts : OptFacts r) -> List PassId -> Rel {r} [] cenv h -> Rel [] cenv h -> Type where
  NoPass   : Passed {r} facts [] q q
  ThenPass : {0 cenv : List (Heading r)} -> {0 h : (Heading r)} -> {0 q, q', q'' : Rel {r} [] cenv h} -> {0 ps : List PassId}
          -> (p : PassId) -> Derivation (passEnv facts p) q q'
          -> (0 fixed : sweep p (passEnv facts p) q' = Sound Kept) -> Passed facts ps q' q''
          -> Passed facts (p :: ps) q q''

||| The rules a relation's passes fired, in firing order.
export
passedRules : Passed facts ps q q' -> List RuleId
passedRules NoPass           = []
passedRules (ThenPass _ d _ rest) = rulesFired d ++ passedRules rest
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

||| A relation's passes replayed from its original term under the call bounds: provably their result, and every
||| instance met, in firing order.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
replayPassed : (calls : SizeEnv) -> (q : Rel [] cenv h) -> Passed calls q q'
            -> (Subset (Rel [] cenv h) (\x => x = q'), List Instance)
replayPassed calls q d = replayFrom q Refl d
  where
    replayFrom : (x : Rel [] cenv h) -> (0 _ : x = q0) -> Passed calls q0 q1 -> (Subset (Rel [] cenv h) (\y => y = q1), List Instance)
    replayFrom x Refl NoPass = (Element x Refl, [])
    replayFrom x Refl (ThenPass p d rest) = case replay (passEnv calls p) x d of
      (Element y prf, here) => case replayFrom y prf rest of
        (result, later) => (result, here ++ later)

||| A relation optimized: the term and the passes that made it, the one record of what fired where. Only this module
||| builds one.
export
data Optimizing : (rowBounds : SizeEnv) -> Rel [] cenv h -> Type where
  MkOptimizing : (q' : Rel [] cenv h) -> (d : Passed rowBounds q q') -> Optimizing rowBounds q

||| The optimized term.
export
optimizedTerm : Optimizing {cenv} {h} rowBounds q -> Rel [] cenv h
optimizedTerm (MkOptimizing q' _) = q'

||| The passes that made it.
export
optimizedPasses : (o : Optimizing rowBounds q) -> Passed rowBounds q (optimizedTerm o)
optimizedPasses (MkOptimizing _ d) = d

||| One pass's result: the term and its derivation under the pass's environment.
data PassResult : RuleEnv renv -> Rel renv cenv h -> Type where
  MkPassResult : (q' : Rel renv cenv h) -> Derivation env q q' -> PassResult env q

||| A pass to its fixed point: sweeps while a sweep changes something, each change checked to lower the measure, the
||| recursion on the measure itself (`before`, well-founded on `<`; its accessibility proof is erased). A rule that met
||| an inconsistency, and a sweep that changed the term without lowering its measure, are internal compiler errors.
runPass : (env : RuleEnv []) -> PassId -> (before : Nat) -> (0 _ : Accessible LT before) -> (q : Rel [] cenv h)
       -> Outcome (PassResult env q)
runPass env p before (Access rec) q = case sweep env p q of
  Failed why => Internal (MkIce why)
  Sound Kept => Done (MkPassResult q Same)
  Sound (Moved q' d) =>
    let after = measureOf p q' in
    case isLT after before of
      Yes lower => mapOutcome (\(MkPassResult q'' d') => MkPassResult q'' (chain d d'))
                     (runPass env p after (rec after lower) q')
      No _ => Internal (MkIce ("optimizer pass " ++ passName p ++ " changed its term without lowering its measure ("
                               ++ show before ++ " to " ++ show after ++ "): a rule broke its stated measure"))

||| Every pass of the sequence over one relation: the result and the passes that made it.
export
optimizeRel : (calls : SizeEnv) -> (q : Rel [] cenv h) -> Outcome (Optimizing calls q)
optimizeRel calls q0 = go passSequence q0
  where
    go : List PassId -> (q : Rel [] cenv h) -> Outcome (Optimizing calls q)
    go [] q = Done (MkOptimizing q NoPass)
    go (p :: ps) q =
      let m = measureOf p q in
      andThen (runPass (passEnv calls p) p m (wellFounded m) q) (\(MkPassResult q' d) =>
        mapOutcome (\(MkOptimizing q'' rest) => MkOptimizing q'' (ThenPass p d rest)) (go ps q'))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
replayPassed : (calls : OptFacts r) -> (q : Rel {r} [] cenv h) -> Passed calls ps q q'
            -> (Subset (Rel [] cenv h) (\x => x = q'), List (Instance r))
replayPassed calls q d = replayFrom q Refl d
  where
    replayFrom : (x : Rel {r} [] cenv h) -> (0 _ : x = q0) -> Passed calls ps0 q0 q1
              -> (Subset (Rel [] cenv h) (\y => y = q1), List (Instance r))
    replayFrom x Refl NoPass = (Element x Refl, [])
    replayFrom x Refl (ThenPass p d _ rest) = case replay (passEnv calls p) x d of
      (Element y prf, here) => case replayFrom y prf rest of
        (result, later) => (result, here ++ later)

||| A relation optimized: the term and the passes of its schedule that made it, the one record of what fired where.
||| Only this module builds one.
export
data Optimizing : (facts : OptFacts r) -> Rel {r} [] cenv h -> Type where
  MkOptimizing : (q' : Rel {r} [] cenv h) -> (ps : List PassId) -> (0 sched : Scheduled ps) -> (d : Passed facts ps q q')
              -> Optimizing facts q

||| The optimized term.
export
optimizedTerm : Optimizing {cenv} {h} facts q -> Rel {r} [] cenv h
optimizedTerm (MkOptimizing q' _ _ _) = q'

||| The schedule that made it.
export
optimizedSchedule : Optimizing facts q -> List PassId
optimizedSchedule (MkOptimizing _ ps _ _) = ps

||| The passes that made it.
export
optimizedPasses : (o : Optimizing facts q) -> Passed facts (optimizedSchedule o) q (optimizedTerm o)
optimizedPasses (MkOptimizing _ _ _ d) = d

||| One pass's result: the term, its derivation under the pass's environment, and the proof (erased) that a sweep of
||| it keeps it.
data PassResult : (p : PassId) -> PassEnv {r} p renv -> Rel renv cenv h -> Type where
  MkPassResult : (q' : Rel {r} renv cenv h) -> Derivation env q q' -> (0 fixed : sweep p env q' = Sound Kept)
              -> PassResult p env q

||| A pass to its fixed point: sweeps while a sweep changes something, the recursion on the pass's measure itself
||| (well-founded on `<`; its accessibility proof is erased), which a moved sweep provably lowers; the sweep that keeps
||| the term is its fixed point's proof. A rule that met an inconsistency, or lowered nothing, is an internal compiler
||| error at its firing (`atNode`).
runPass : (p : PassId) -> (env : PassEnv {r} p []) -> (q : Rel [] cenv h) -> (0 _ : Accessible LT (measureOf p q))
       -> Outcome (PassResult p env q)
runPass p env q (Access rec) = settle (sweep p env q) Refl
  where
    settle : (s : Swept env q) -> (0 _ : sweep p env q = s) -> Outcome (PassResult p env q)
    settle (Failed why)               _     = Internal why
    settle (Sound Kept)               fixed = Done (MkPassResult q Unchanged fixed)
    settle (Sound (Moved q' d lower)) _     =
      mapOutcome (\(MkPassResult q'' d' fixed) => MkPassResult q'' (chain d d') fixed)
        (runPass p env q' (rec (measureOf p q') (measureOfLower lower)))

||| A term after the passes of a schedule, and their record.
data Through : OptFacts r -> List PassId -> Rel {r} [] cenv h -> Type where
  MkThrough : (q' : Rel {r} [] cenv h) -> Passed calls ps q q' -> Through calls ps q

||| Two records of passes in sequence.
appendPassed : Passed calls ps q q' -> Passed calls ps' q' q'' -> Passed calls (ps ++ ps') q q''
appendPassed NoPass e = e
appendPassed (ThenPass p d fixed rest) e = ThenPass p d fixed (appendPassed rest e)

||| A term after its rounds of unnesting, and their record.
data Unnested : OptFacts r -> Rel {r} [] cenv h -> Type where
  MkUnnested : (q' : Rel {r} [] cenv h) -> (rs : List PassId) -> (0 rounds : Rounds rs) -> Passed calls rs q q' -> Unnested calls q

||| Every pass of the schedule over one relation: the result and the passes that made it. The rounds of unnesting
||| recurse on the number of inner dependent joins (well-founded on `<`, the proof erased): another round only where
||| the last lowered it and left some.
export
optimizeRel : (calls : OptFacts r) -> (q : Rel {r} [] cenv h) -> Outcome (Optimizing calls q)
optimizeRel calls q0 =
  andThen (go [Simplify, Existence, Simplify] q0) (\(MkThrough q1 d1) =>
  andThen (unnest q1 (wellFounded (measureOf Decorrelation q1))) (\(MkUnnested q2 rs rounds d2) =>
  mapOutcome (\(MkThrough q3 d3) =>
                MkOptimizing q3 ([Simplify, Existence, Simplify] ++ rs ++ [Keys, Simplify]) (MkScheduled rounds) (appendPassed d1 (appendPassed d2 d3)))
             (go [Keys, Simplify] q2)))
  where
    go : (ps : List PassId) -> (q : Rel {r} [] cenv h) -> Outcome (Through calls ps q)
    go [] q = Done (MkThrough q NoPass)
    go (p :: ps) q =
      andThen (runPass p (passEnv calls p) q (wellFounded (measureOf p q))) (\(MkPassResult q' d fixed) =>
        mapOutcome (\(MkThrough q'' rest) => MkThrough q'' (ThenPass p d fixed rest)) (go ps q'))

    unnest : (q : Rel {r} [] cenv h) -> (0 _ : Accessible LT (measureOf Decorrelation q)) -> Outcome (Unnested calls q)
    unnest q (Access rec) = andThen (go [Decorrelation, Simplify] q) (\(MkThrough q' d) =>
      case (isLT (measureOf Decorrelation q') (measureOf Decorrelation q), measureOf Decorrelation q') of
        (Yes lower, S _) => mapOutcome (\(MkUnnested q'' rs rounds d') => MkUnnested q'' (Decorrelation :: Simplify :: rs) (MoreRound rounds) (appendPassed d d'))
                                       (unnest q' (rec (measureOf Decorrelation q') lower))
        _ => Done (MkUnnested q' [Decorrelation, Simplify] LastRound d))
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
-- Programs

mutual
  ||| The functions a term's call atoms read, each once per call.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  callsIn : Rel renv cenv h -> List String
  callsIn (Join _ atoms _ _ _ _)       = atomCalls atoms
  callsIn (GroupBy _ input _ _)        = callsIn input
  callsIn (OrderLimit _ input _ _ _)   = callsIn input
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  callsIn : Rel {r} renv cenv h -> List String
  callsIn (Join _ atoms _ _ _ _)       = atomCalls atoms
  callsIn (GroupBy _ input _ _)        = callsIn input
  callsIn (OrderLimit input _ _)   = callsIn input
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
  callsIn (FacetUnion a b rest _)      = callsIn a ++ callsIn b ++ armCalls rest
  callsIn (Fix base arm _)             = callsIn base ++ callsIn arm
  callsIn (Let bound body _)           = callsIn bound ++ callsIn body
  callsIn (DJoin _ left right _ _)     = callsIn left ++ callsIn right

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  armCalls : List (Rel renv cenv h) -> List String
  armCalls []        = []
  armCalls (a :: as) = callsIn a ++ armCalls as

  atomCalls : Atoms renv cenv out -> List String
  atomCalls AtomsNil                            = []
  atomCalls (AtomsSnoc rest (AtomCall fn _ _))  = fn :: atomCalls rest
  atomCalls (AtomsSnoc rest (AtomRel _))        = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomLet _ _))      = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomRows _ _))     = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomValues _ _))   = atomCalls rest

||| A call's row bound: its function's declared one, whatever its arguments, only declared (an estimate, never a proved
||| cap) until the emitted SQL checks it as the call runs; for a function that declares none (the checker refuses every
||| such call, and `callsFor` refuses a program holding one), none.
callBound : TotalMap String Nat -> String -> String -> CallRows
callBound declared fn _ = case lookupMap fn declared of
  Found n => Declared n
  Missing => NoRowBound

||| The passes' environment of an installation's declared call bounds, once every call a program reads has one: the
||| checker refuses a call to a function that declares no row bound, so a call without one here is the engine's own
||| error. The bound handed to Analysis.Bounds.outerCap is the function's declared one, whatever its arguments.
callsFor : CallBounds -> LogicalProgram -> Outcome (String -> String -> CallRows)
callsFor cb prog =
  andThen (traverseProgramRels (\r => Done (r, callsIn r)) prog) (\(_, fns) => resolve emptyMap fns)
  where
    resolve : TotalMap String Nat -> List String -> Outcome (String -> String -> CallRows)
    resolve declared [] = Done (callBound declared)
    resolve declared (fn :: fns) = case callRowBound cb fn of
      Found n => resolve (insertMap fn n declared) fns
      Missing => Internal (MkIce ("the optimizer met a call to " ++ fn ++ ", which declares no row bound"))

||| One relation of a program, optimized: its original term and the passes that made its result, under the
||| installation's call bounds and catalogue sizes, from which `replayPassed` recomputes the result and lists every instance.
export
record OptimizedRel where
  constructor MkOptimizedRel
  relSizes  : SizeEnv
  0 relCenv : List Heading
  0 relHead : Heading
  original  : Rel [] relCenv relHead
  0 result  : Rel [] relCenv relHead
  script    : Passed relSizes original result

||| A relation's original term, the passes replayed from it, and the instances they met.
export
replayRel : (r : OptimizedRel) -> (Rel [] r.relCenv r.relHead, List Instance)
replayRel r = case replayPassed r.relSizes r.original r.script of
  (Element x _, instances) => (x, instances)

||| An optimized program and its relations' derivations, in program order (`traverseProgramRels` concatenates each
||| relation's list left to right). Only `optimizeProgram` builds one: each relation's derivation is made where it is
||| checked (`optimizeRel`), and the pairing of a relation's result with its position in the program is
||| `traverseProgramRels`', so this constructor is the trust boundary between them.
export
record Optimized where
  constructor MkOptimized
  program   : LogicalProgram
  relations : List OptimizedRel

export
optimizedProgram : Optimized -> LogicalProgram
optimizedProgram = program

||| Each relation's original term and derivation.
export
optimizedRelations : Optimized -> List OptimizedRel
optimizedRelations = relations

||| The PostgreSQL facts the optimized program rests on: its fired rules' footprints, read off the derivations, never
||| stored beside them.
export
optimizedAxioms : Optimized -> List PgAxiomId
optimizedAxioms o = concatMap (\r => concatMap ruleAxioms (passedRules r.script)) o.relations

||| Every relation of a program optimized where it stands (`Logical.Build.traverseProgramRels`). The rules read everything
||| they decide from the term, the analyses of the term (`Analysis.Closure`, `Analysis.Bounds`), the installation's
||| declared call bounds (`Check.Schema.declaredCallBounds`) and its catalogue (`Logical.Build.relationsIR`), which
||| sizes each relation an atom reads (a derived one by its definition, never as a table). An internal compiler error
||| of a pass is the program's.
export
optimizeProgram : CallBounds -> (catalogue : List RelationIR) -> LogicalProgram -> Outcome Optimized
optimizeProgram cb catalogue prog =
  andThen (callsFor cb prog) (\calls => let sizes = catalogueSizes calls catalogue in
    mapOutcome (\(prog', rels) => MkOptimized prog' rels)
      (traverseProgramRels (\q => mapOutcome (\(MkOptimizing q' d) => (q', [MkOptimizedRel sizes _ _ q q' d]))
                                              (optimizeRel sizes q)) prog))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  armCalls : List (Rel {r} renv cenv h) -> List String
  armCalls []        = []
  armCalls (a :: as) = callsIn a ++ armCalls as

  atomCalls : Atoms {r} renv cenv out -> List String
  atomCalls AtomsNil                            = []
  atomCalls (AtomsSnoc rest (AtomCall fn _ _))  = fn :: atomCalls rest
  atomCalls (AtomsSnoc rest (AtomRel _))        = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomDerived _))    = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomLet _ _))      = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomRows _ _))     = atomCalls rest
  atomCalls (AtomsSnoc rest (AtomValues _ _))   = atomCalls rest
  atomCalls (AtomsBuiltin rest _ hd)               = atomCalls rest

||| A call's row bound: its function's declared one, whatever its arguments, only declared (an estimate, never a proved
||| cap) until the emitted SQL checks it as the call runs; for a function that declares none (the checker refuses every
||| such call, and `callsBounded` refuses a program holding one), none.
callBound : CallBounds -> String -> CallRows
callBound cb fn = case callRowBound cb fn of
  Found n => Declared n
  Missing => NoRowBound

||| The catalogue's one size environment, built once where the catalogue is planned and read by every read and write
||| it plans: the installation's declared call bounds, and each relation's extent (a derived one by its definition,
||| never as a table; `Analysis.Bounds.Term.catalogueSizes`).
export
catalogueEnv : CallBounds -> List (CatalogueExtent r) -> SizeEnv
catalogueEnv cb = catalogueSizes (callBound cb)

||| Every call a program reads has a declared row bound: the checker refuses a call to a function that declares none,
||| so a call without one here is the engine's own error.
callsBounded : CallBounds -> LogicalProgram r -> Outcome ()
callsBounded cb prog =
  andThen (traverseProgramRels (\q => Done (q, callsIn q)) prog) (\(_, fns) =>
    case findFirst (\fn => isMissing (callRowBound cb fn)) fns of
      Found _ => Internal (MkIce InOptPasses (Rejected CallWithoutRowBound WholeInstallation))
      Missing => Done ())
  where
    isMissing : Lookup Nat -> Bool
    isMissing Missing = True
    isMissing (Found _) = False

||| One relation of a read, optimized under the read's one size environment: its original term and the passes that
||| made its result, from which `replayPassed` recomputes the result and lists every instance.
export
record OptimizedRel (0 r : Roster) (facts : OptFacts r) where
  constructor MkOptimizedRel
  0 relCenv : List (Heading r)
  0 relHead : Heading r
  original  : Rel {r} [] relCenv relHead
  0 result  : Rel [] relCenv relHead
  schedule  : List PassId
  0 scheduled : Scheduled schedule
  script    : Passed facts schedule original result

||| A relation's original term, the passes replayed from it (provably its result), and the instances they met.
export
replayRel : {facts : OptFacts r} -> (o : OptimizedRel r facts)
         -> (Subset (Rel [] o.relCenv o.relHead) (\x => x = o.result), List (Instance r))
replayRel o = replayPassed facts o.original o.script

||| A read optimized: the facts its passes read (the installation's call bounds and catalogue sizes, which
||| its plan reads too, and the inclusions holding at its statements), the read with every relation at its result,
||| and each relation's derivation in the read's order.
||| A read stays a read: `traverseReadRels` rebuilds the one it is given.
export
record OptimizedRead (0 r : Roster) where
  constructor MkOptimizedRead
  facts     : OptFacts r
  read      : ReadIR r
  relations : List (OptimizedRel r facts)

||| The sizes its passes read, which its plan reads.
export
optimizedSizes : OptimizedRead r -> SizeEnv
optimizedSizes o = o.facts.sizes

||| The optimized read.
export
optimizedRead : OptimizedRead r -> ReadIR r
optimizedRead = read

||| The PostgreSQL facts the optimized read rests on: its fired rules' footprints, read off the derivations, never
||| stored beside them.
export
optimizedAxioms : OptimizedRead r -> List PgAxiomId
optimizedAxioms o = concatMap (\q => concatMap ruleAxioms (passedRules q.script)) o.relations

||| Every relation of a read optimized where it stands (`Logical.Program.traverseReadRels`). The rules read everything
||| they decide from the term, the analyses of the term (`Analysis.Closure`, `Analysis.Bounds`), the installation's
||| declared call bounds (`Check.Schema.declaredCallBounds`, each call's checked here) and the catalogue's one size
||| environment (`catalogueEnv`), which sizes each relation an atom reads (a derived one by its definition, never as a
||| table). An internal compiler error of a pass is the read's.
export
optimizeRead : CallBounds -> OptFacts r -> ReadIR r -> Outcome (OptimizedRead r)
optimizeRead cb facts rd =
  andThen (callsBounded cb (ReadLogical rd)) (\() =>
    mapOutcome (\(r', rels) => MkOptimizedRead facts r' rels)
      (traverseReadRels (\q => mapOutcome (\(MkOptimizing q' ps sched d) => (q', [MkOptimizedRel _ _ q q' ps sched d]))
                                           (optimizeRel facts q)) rd))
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
