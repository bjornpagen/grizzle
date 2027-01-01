||| The optimizer: a fixed sequence of passes over every relation of a program, each a fixed point of its rules under a
||| measure (architecture v6 section 2.1 "Optimizer": terminating, improving normalizations, no e-graph, no learned
||| component).
|||
||| A pass sweeps a term bottom up, trying its rules in their fixed order at each node once its children are swept, and
||| repeats the sweep while a sweep changed something. Every change is a contraction by its rule (`Opt.Rules.Contraction`),
||| carried up the changed path by an `Opt.Rules.Derivation`, the one replay script of the optimization,
||| and every rule of a pass strictly lowers the pass's cost (each rule states by how much). That a firing did is
||| decided once, where the rule fires (a rule whose contractum does not is an internal compiler error naming its
||| broken effect, never a silent stop); from there the drop is a proof each moved node carries (`Settled.Moved`),
||| carried up every rebuilt node by lemmas over `costOf`, so a sweep that moved the term provably lowered its measure
||| and the loop recurses on the measure itself (well-founded on `<`, the proof erased), with no fuel and no check.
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
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
import Grizzle.Opt.Inclusion
import Data.DPair
import Control.WellFounded
import Data.Nat
import Control.Relation
import Data.List1

%default total

--------------------------------------------------------------------------------------------------------------------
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
atomWeight (AtomLet _ _)          = 1
atomWeight (AtomRows _ _)         = 1
atomWeight (AtomValues _ [])      = 0
atomWeight (AtomValues _ (_ :: _)) = 1
atomWeight (AtomCall _ _ _)       = 1

public export
atomsWeight : Atoms {r} renv cenv out -> Nat
atomsWeight AtomsNil           = 0
atomsWeight (AtomsSnoc rest a) = atomsWeight rest + atomWeight a
atomsWeight (AtomsBuiltin rest _ hd) = atomsWeight rest + 1

||| A region's atoms' weight under `Simplify`: one per plain atom or non-sum builtin, three per `BSumArm` builtin (so
||| `SumArmCell`, which drops one `BSumArm` and adds one tag-equality conjunct of weight 2, strictly lowers the measure).
public export
simplifyAtomsCost : Atoms {r} renv cenv out -> Nat
simplifyAtomsCost AtomsNil = 0
simplifyAtomsCost (AtomsSnoc rest _) = S (simplifyAtomsCost rest)
simplifyAtomsCost (AtomsBuiltin rest (BSumArm _ _ _ _ _ _) _) = 3 + simplifyAtomsCost rest
simplifyAtomsCost (AtomsBuiltin rest _ _) = S (simplifyAtomsCost rest)

||| A region's cost under a pass:
||| - Simplify: two, one per atom (three per `BSumArm`), two per conjunct, one where it reads a correlation row;
||| - Existence: no measure, its weight;
||| - Decorrelation: none;
||| - Keys: one per atom.
public export
regionCost : PassId -> Atoms {r} renv cenv out -> List e -> ThinMask -> Cost
regionCost Simplify      atoms sel m =
  MkCost (2 + simplifyAtomsCost atoms + 2 * length sel + (if maskIsEmpty m then 0 else 1)) 0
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
    let rc = costOf p right in
    both (MkCost (djoinShare p k rc.weight) 0) (both (costOf p left) rc)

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

--------------------------------------------------------------------------------------------------------------------
-- Sweeps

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

-- Rules of pass `p` that can match the top constructor of `q`, in the exact order of `passRules p`.
rulesForNode : (p : PassId) -> Rel {r} renv cenv h -> List (RuleOf p)
rulesForNode Simplify (Join _ _ _ _ _ _) = [SelectFalse, EmptyRegion, SelectTrue, SelectDuplicate, ConstantRow, SumArmCell]
rulesForNode Simplify (GroupBy _ _ _ _) = [EmptyInput]
rulesForNode Simplify (OrderLimit _ _ _) = [EmptyInput, OrderOfOneRow]
rulesForNode Simplify (FacetUnion _ _ _ _) = [EmptyArm]
rulesForNode Simplify (Fix _ _ _) = []
rulesForNode Simplify (Let _ _ _) = [EmptyBinding, LetDead, RegionFusion]
rulesForNode Simplify (DJoin _ _ _ _ _) = [EmptyDependentJoin]
rulesForNode Existence (DJoin DSemi _ _ _ _) = [SemijoinOverArms, SemijoinOneRow, SemijoinGate, OwnRowTest]
rulesForNode Existence (DJoin DAnti _ _ _ _) = [SemijoinOverArms, SemijoinOneRow, OwnRowTest]
rulesForNode Existence (Let _ _ _) = [SemijoinByInclusion]
rulesForNode Existence _ = []
rulesForNode Decorrelation (DJoin DInner _ _ _ _) = [DecorrelateIndependent, DecorrelateLateral]
rulesForNode Decorrelation _ = []
rulesForNode Keys (Join _ _ _ _ _ _) = [SelfJoinCollapse]
rulesForNode Keys (GroupBy _ _ _ _) = [KeyedAggregation]
rulesForNode Keys _ = []

||| The pass's first rule that changes a node, after its children: the node's contraction chained after theirs, its
||| cost lowered as the rule states. A rule whose contractum does not lower its redex's cost broke its stated effect:
||| an internal compiler error at the rule's firing.
export
atNode : (p : PassId) -> (env : PassEnv {r} p renv) -> (q : Rel renv cenv h) -> Settled env q -> Swept env q
atNode p env q s = case firstChange env (rulesForNode p (termOf q s)) (termOf q s) of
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

||| A relation's passes replayed from its original term under the call bounds: provably their result, and every
||| instance met, in firing order.
export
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

||| One pass's result: unchanged (keeping the exact input term so a subsequent `Simplify` pass can reuse its prior
||| fixed-point proof with zero extra sweeps), or moved to `q'` with its derivation and fixed-point proof.
data PassOutcome : (p : PassId) -> PassEnv {r} p renv -> Rel renv cenv h -> Type where
  PassKept  : (0 fixed : sweep p env q = Sound Kept) -> PassOutcome p env q
  PassMoved : (q' : Rel {r} renv cenv h) -> Derivation env q q' -> (0 fixed : sweep p env q' = Sound Kept)
           -> PassOutcome p env q

||| A pass to its fixed point: sweeps while a sweep changes something, the recursion on the pass's measure itself
||| (well-founded on `<`; its accessibility proof is erased), which a moved sweep provably lowers; the sweep that keeps
||| the term is its fixed point's proof. A rule that met an inconsistency, or lowered nothing, is an internal compiler
||| error at its firing (`atNode`).
runPass : (p : PassId) -> (env : PassEnv {r} p []) -> (q : Rel [] cenv h) -> (0 _ : Accessible LT (measureOf p q))
       -> Outcome (PassOutcome p env q)
runPass p env q (Access rec) = settle (sweep p env q) Refl
  where
    settle : (s : Swept env q) -> (0 _ : sweep p env q = s) -> Outcome (PassOutcome p env q)
    settle (Failed why)               _     = Internal why
    settle (Sound Kept)               fixed = Done (PassKept fixed)
    settle (Sound (Moved q' d lower)) _     =
      mapOutcome (\res => case res of
                    PassKept fixed' => PassMoved q' d fixed'
                    PassMoved q'' d' fixed' => PassMoved q'' (chain d d') fixed')
        (runPass p env q' (rec (measureOf p q') (measureOfLower lower)))

||| A term after the passes of a schedule, and their record, carrying the last `Simplify` fixed-point proof so a
||| following no-op pass skips a redundant `Simplify` sweep.
data ThroughSimp : OptFacts r -> List PassId -> Rel {r} [] cenv h -> Type where
  MkThroughSimp : (q' : Rel {r} [] cenv h) -> Passed calls ps q q'
               -> (0 simpFixed : sweep Simplify (passEnv calls Simplify) q' = Sound Kept)
               -> ThroughSimp calls ps q

||| Two records of passes in sequence.
appendPassed : Passed calls ps q q' -> Passed calls ps' q' q'' -> Passed calls (ps ++ ps') q q''
appendPassed NoPass e = e
appendPassed (ThenPass p d fixed rest) e = ThenPass p d fixed (appendPassed rest e)

||| A term after its rounds of unnesting, and their record, carrying its `Simplify` fixed-point proof.
data Unnested : OptFacts r -> Rel {r} [] cenv h -> Type where
  MkUnnested : (q' : Rel {r} [] cenv h) -> (rs : List PassId) -> (0 rounds : Rounds rs) -> Passed calls rs q q'
            -> (0 simpFixed : sweep Simplify (passEnv calls Simplify) q' = Sound Kept)
            -> Unnested calls q

||| Every pass of the schedule over one relation: the result and the passes that made it. The rounds of unnesting
||| recurse on the number of inner dependent joins (well-founded on `<`, the proof erased): another round only where
||| the last lowered it and left some. Whenever `Existence`, `Decorrelation`, or `Keys` leaves the term unchanged,
||| the immediately following `Simplify` pass reuses the already-proved fixed point without re-sweeping.
export
optimizeRel : (calls : OptFacts r) -> (q : Rel {r} [] cenv h) -> Outcome (Optimizing calls q)
optimizeRel calls q0 =
  andThen (runSimp q0) (\(MkThroughSimp q1 d1 f1) =>
  andThen (afterSimp Existence q1 f1) (\(MkThroughSimp q2 d2 f2) =>
  andThen (unnest q2 f2 (wellFounded (measureOf Decorrelation q2))) (\(MkUnnested q3 rs rounds d3 f3) =>
  mapOutcome (\(MkThroughSimp q4 d4 _) =>
                MkOptimizing q4 ([Simplify, Existence, Simplify] ++ rs ++ [Keys, Simplify]) (MkScheduled rounds)
                  (appendPassed d1 (appendPassed d2 (appendPassed d3 d4))))
             (afterSimp Keys q3 f3))))
  where
    runSimp : (q : Rel {r} [] cenv h) -> Outcome (ThroughSimp calls [Simplify] q)
    runSimp q = mapOutcome (\res => case res of
      PassKept f => MkThroughSimp q (ThenPass Simplify Unchanged f NoPass) f
      PassMoved q' d f => MkThroughSimp q' (ThenPass Simplify d f NoPass) f)
      (runPass Simplify (passEnv calls Simplify) q (wellFounded (measureOf Simplify q)))

    afterSimp : (p : PassId) -> (q : Rel {r} [] cenv h)
             -> (0 simpFixed : sweep Simplify (passEnv calls Simplify) q = Sound Kept)
             -> Outcome (ThroughSimp calls [p, Simplify] q)
    afterSimp p q simpFixed =
      andThen (runPass p (passEnv calls p) q (wellFounded (measureOf p q))) (\res => case res of
        PassKept fp => Done (MkThroughSimp q (ThenPass p Unchanged fp (ThenPass Simplify Unchanged simpFixed NoPass)) simpFixed)
        PassMoved q' dp fp =>
          mapOutcome (\(MkThroughSimp q'' ds fs) => MkThroughSimp q'' (ThenPass p dp fp ds) fs) (runSimp q'))

    unnest : (q : Rel {r} [] cenv h) -> (0 simpFixed : sweep Simplify (passEnv calls Simplify) q = Sound Kept)
          -> (0 _ : Accessible LT (measureOf Decorrelation q)) -> Outcome (Unnested calls q)
    unnest q simpFixed (Access rec) = andThen (afterSimp Decorrelation q simpFixed) (\(MkThroughSimp q' d f') =>
      case (isLT (measureOf Decorrelation q') (measureOf Decorrelation q), measureOf Decorrelation q') of
        (Yes lower, S _) => mapOutcome (\(MkUnnested q'' rs rounds d' f'') => MkUnnested q'' (Decorrelation :: Simplify :: rs) (MoreRound rounds) (appendPassed d d') f'')
                                       (unnest q' f' (rec (measureOf Decorrelation q') lower))
        _ => Done (MkUnnested q' [Decorrelation, Simplify] LastRound d f'))

--------------------------------------------------------------------------------------------------------------------
-- Programs

mutual
  ||| The functions a term's call atoms read, each once per call.
  callsIn : Rel {r} renv cenv h -> List String
  callsIn (Join _ atoms _ _ _ _)       = atomCalls atoms
  callsIn (GroupBy _ input _ _)        = callsIn input
  callsIn (OrderLimit input _ _)   = callsIn input
  callsIn (FacetUnion a b rest _)      = callsIn a ++ callsIn b ++ armCalls rest
  callsIn (Fix base arm _)             = callsIn base ++ callsIn arm
  callsIn (Let bound body _)           = callsIn bound ++ callsIn body
  callsIn (DJoin _ left right _ _)     = callsIn left ++ callsIn right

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
