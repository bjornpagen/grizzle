||| The optimizer: a fixed sequence of passes over every relation of a program, each a fixed point of its rules under a
||| measure (architecture v6 section 2.1 "Optimizer": terminating, improving normalizations, no e-graph, no learned
||| component).
|||
||| A pass sweeps a term bottom up, trying its rules in their fixed order at each node once its children are swept, and
||| repeats the sweep while a sweep changed something. Every rule reports a change explicitly (`Opt.Rewrite.RewriteOut`),
||| and every rule of a pass strictly lowers the pass's measure (each rule states by how much), so a sweep that changed
||| something lowers it; the pass checks that it did, and a sweep that changed something without lowering it is an
||| internal compiler error (a rule broke its stated effect), never a silent stop. The fuel is the measure's first value
||| plus one, so the loop is structurally total and the fuel never runs out before the measure does.
|||
||| Cost: a sweep is one visit of each node with at most the pass's rules tried there, O(n r) for n nodes; a pass runs
||| at most its measure's first value of sweeps, quadratic in n in the worst case, one or two sweeps in practice (each
||| rule's output is in normal form for the rules before it in the sequence).
module Grizzle.Opt.Passes

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
import Grizzle.Opt.Decorrelate

%default total

--------------------------------------------------------------------------------------------------------------------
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
simplifyRules : List Local
simplifyRules =
  [ MkLocal _ LSelectFalse, MkLocal _ LEmptyRegion, MkLocal _ LEmptyInput, MkLocal _ LEmptyDependent
  , MkLocal _ LEmptyArm, MkLocal _ LEmptyBinding, MkLocal _ LSelectTrue, MkLocal _ LSelectDuplicate
  , MkLocal _ LConstantRow, MkLocal _ LLetDead, MkLocal _ LRegionFusion ]

existenceRules : List Local
existenceRules = [MkLocal _ LSemijoinOverArms, MkLocal _ LSemijoinOneRow, MkLocal _ LSemijoinGate]

keysRules : List Local
keysRules = [MkLocal _ LSelfJoinCollapse, MkLocal _ LKeyedAggregation]

||| The first rule of a pass that changes a term.
changeAt : PassId -> (q : Rel renv cenv h) -> RewriteOut q
changeAt Simplify      q = firstChange simplifyRules q
changeAt Existence     q = firstChange existenceRules q
changeAt Keys          q = firstChange keysRules q
changeAt Decorrelation q = applyRule DecorrelateIndependent q (decorrelateIndependent q)

--------------------------------------------------------------------------------------------------------------------
-- Measures

||| An atom's weight in the existence measure: one, but none for an atom of no row (the empty form's).
atomWeight : Atom renv cenv h -> Nat
atomWeight (AtomValues _ []) = 0
atomWeight _                 = 1

atomsWeight : Atoms renv cenv out -> Nat
atomsWeight AtomsNil           = 0
atomsWeight (AtomsSnoc rest a) = atomsWeight rest + atomWeight a

mutual
  ||| Each pass's measure, as its rules' documentation states it:
  ||| - Simplify: two per node, one per atom, two per conjunct, one per region reading a correlation row;
  ||| - Existence: the sum over semijoins and antijoins of one plus the weight of every region of the right side (its
  |||   atoms of at least one row, two per conjunct);
  ||| - Decorrelation: the inner and exactly-one dependent joins;
  ||| - Keys: one per atom, two per aggregation.
  export
  measureOf : PassId -> Rel renv cenv h -> Nat
  measureOf p q = here p q + childrenMeasure p q

  here : PassId -> Rel renv cenv h -> Nat
  here Simplify (Join _ atoms sel _ _ m)    = 2 + atomsCount atoms + 2 * length sel + (if maskIsEmpty m then 0 else 1)
  here Simplify _                           = 2
  here Existence (DJoin DSemi _ right _ _)  = S (regionsWeight right)
  here Existence (DJoin DAnti _ right _ _)  = S (regionsWeight right)
  here Existence _                          = 0
  here Decorrelation (DJoin DInner _ _ _ _) = 1
  here Decorrelation (DJoin DOne _ _ _ _)   = 1
  here Decorrelation _                      = 0
  here Keys (Join _ atoms _ _ _ _)          = atomsCount atoms
  here Keys (GroupBy _ _ _ _)               = 2
  here Keys _                               = 0

  ||| The weight of every region of a term: its atoms of at least one row, two per conjunct.
  regionsWeight : Rel renv cenv h -> Nat
  regionsWeight (Join _ atoms sel _ _ _)       = atomsWeight atoms + 2 * length sel
  regionsWeight (GroupBy _ input _ _)          = regionsWeight input
  regionsWeight (OrderLimit _ input _ _ _)     = regionsWeight input
  regionsWeight (FacetUnion a b rest _)        = regionsWeight a + regionsWeight b + armsWeight rest
  regionsWeight (Fix base arm _)              = regionsWeight base + regionsWeight arm
  regionsWeight (Let bound body _)             = regionsWeight bound + regionsWeight body
  regionsWeight (DJoin _ left right _ _)       = regionsWeight left + regionsWeight right

  armsWeight : List (Rel renv cenv h) -> Nat
  armsWeight []        = 0
  armsWeight (a :: as) = regionsWeight a + armsWeight as

  childrenMeasure : PassId -> Rel renv cenv h -> Nat
  childrenMeasure _ (Join _ _ _ _ _ _)          = 0
  childrenMeasure p (GroupBy _ input _ _)       = measureOf p input
  childrenMeasure p (OrderLimit _ input _ _ _)  = measureOf p input
  childrenMeasure p (FacetUnion a b rest _)     = measureOf p a + measureOf p b + armsMeasure p rest
  childrenMeasure p (Fix base arm _)           = measureOf p base + measureOf p arm
  childrenMeasure p (Let bound body _)          = measureOf p bound + measureOf p body
  childrenMeasure p (DJoin _ left right _ _)    = measureOf p left + measureOf p right

  armsMeasure : PassId -> List (Rel renv cenv h) -> Nat
  armsMeasure _ []        = 0
  armsMeasure p (a :: as) = measureOf p a + armsMeasure p as

--------------------------------------------------------------------------------------------------------------------
-- Sweeps

||| A swept term: the term, the instances fired in it (latest first) and how many; or the inconsistency a rule met.
data Swept : List Heading -> List Heading -> Heading -> Type where
  MkSwept : (term : Rel renv cenv h) -> (fired : List FiredInstance) -> (changes : Nat) -> Swept renv cenv h
  Broke   : RuleId -> (why : String) -> Swept renv cenv h

data SweptArms : List Heading -> List Heading -> Heading -> Type where
  MkSweptArms : (arms : List (Rel renv cenv h)) -> (fired : List FiredInstance) -> (changes : Nat)
             -> SweptArms renv cenv h
  ArmBroke    : RuleId -> (why : String) -> SweptArms renv cenv h

mutual
  ||| One bottom-up sweep: the children first, then the pass's first rule that changes the node.
  sweep : PassId -> Rel renv cenv h -> Swept renv cenv h
  sweep p q = case sweepChildren p q of
    Broke r why      => Broke r why
    MkSwept q1 log n => case viewRewrite q1 (changeAt p q1) of
      NoChange          => MkSwept q1 log n
      Rewrote q2 inst   => MkSwept q2 (inst :: log) (S n)
      Failed r why      => Broke r why

  ||| The node with its children swept, rebuilt (its mask recomputed) only where a child changed.
  sweepChildren : PassId -> Rel renv cenv h -> Swept renv cenv h
  sweepChildren _ q@(Join _ _ _ _ _ _) = MkSwept q [] 0
  sweepChildren p q@(GroupBy hd input g _) = case sweep p input of
    MkSwept _ _ Z   => MkSwept q [] 0
    MkSwept i log n => MkSwept (mkGroupBy hd i g) log n
    Broke r why     => Broke r why
  sweepChildren p q@(OrderLimit md input o lim _) = case sweep p input of
    MkSwept _ _ Z   => MkSwept q [] 0
    MkSwept i log n => MkSwept (mkOrderLimit md i o lim) log n
    Broke r why     => Broke r why
  sweepChildren p q@(FacetUnion a b rest _) = case sweep p a of
    Broke r why => Broke r why
    MkSwept a' la na => case sweep p b of
      Broke r why => Broke r why
      MkSwept b' lb nb => case sweepArms p rest of
        ArmBroke r why => Broke r why
        MkSweptArms rest' lr nr =>
          if na + nb + nr == 0 then MkSwept q [] 0
          else MkSwept (mkFacetUnion a' b' rest') (lr ++ lb ++ la) (na + nb + nr)
  sweepChildren p q@(Fix base arm _) = case sweep p base of
    Broke r why => Broke r why
    MkSwept b lb nb => case sweep p arm of
      Broke r why => Broke r why
      MkSwept s ls ns =>
        if nb + ns == 0 then MkSwept q [] 0 else MkSwept (mkFix b s) (ls ++ lb) (nb + ns)
  sweepChildren p q@(Let bound body _) = case sweep p bound of
    Broke r why => Broke r why
    MkSwept b lb nb => case sweep p body of
      Broke r why => Broke r why
      MkSwept y ly ny =>
        if nb + ny == 0 then MkSwept q [] 0 else MkSwept (mkLet b y) (ly ++ lb) (nb + ny)
  sweepChildren p q@(DJoin k left right out _) = case sweep p left of
    Broke r why => Broke r why
    MkSwept l ll nl => case sweep p right of
      Broke r why => Broke r why
      MkSwept r lr nr =>
        if nl + nr == 0 then MkSwept q [] 0 else MkSwept (mkDJoin k l r out) (lr ++ ll) (nl + nr)

  sweepArms : PassId -> List (Rel renv cenv h) -> SweptArms renv cenv h
  sweepArms _ [] = MkSweptArms [] [] 0
  sweepArms p (a :: as) = case sweep p a of
    Broke r why => ArmBroke r why
    MkSwept a' la na => case sweepArms p as of
      ArmBroke r why => ArmBroke r why
      MkSweptArms as' las nas => MkSweptArms (a' :: as') (las ++ la) (na + nas)

||| A pass to its fixed point: sweeps while a sweep changes something, each change checked to lower the measure. A rule
||| that met an inconsistency, and a sweep that changed the term without lowering its measure, are internal compiler
||| errors.
runPass : PassId -> (fuel : Nat) -> Rel renv cenv h -> List FiredInstance -> Outcome (Rel renv cenv h, List FiredInstance)
runPass p Z _ _ =
  Internal (MkIce ("optimizer pass " ++ passName p ++ " ran out of fuel: its measure did not bound its sweeps"))
runPass p (S k) q log = case sweep p q of
  Broke r why => Internal (MkIce ("optimizer rule " ++ ruleName r ++ " met " ++ why))
  MkSwept _ _ Z => Done (q, log)
  MkSwept q' fired n =>
    let before = measureOf p q
        after = measureOf p q' in
    if after < before then runPass p k q' (fired ++ log)
    else Internal (MkIce ("optimizer pass " ++ passName p ++ " made " ++ show n ++ " changes without lowering its measure ("
                          ++ show before ++ " to " ++ show after ++ "): a rule broke its stated measure"))

||| Every pass of the sequence over one relation, the instances fired in firing order (latest first).
export
optimizeRel : Rel renv cenv h -> Outcome (Rel renv cenv h, List FiredInstance)
optimizeRel q0 = go passSequence q0 []
  where
    go : List PassId -> Rel renv cenv h -> List FiredInstance -> Outcome (Rel renv cenv h, List FiredInstance)
    go [] q log = Done (q, log)
    go (p :: ps) q log = andThen (runPass p (S (measureOf p q)) q log) (\(q', log') => go ps q' log')

--------------------------------------------------------------------------------------------------------------------
-- Programs

||| An optimized program and the rule instances fired in it, which oracle builds validate (`Oracle.Validate`).
public export
record Optimized where
  constructor MkOptimized
  program : LogicalProgram
  log     : List FiredInstance

||| Every relation of a program optimized where it stands (`Logical.Build.traverseProgramRels`), its instances in firing
||| order.
||| The rules read everything they decide from the term and the analyses of the term (`Analysis.Closure`,
||| `Analysis.Bounds`), so the program is the whole input. An internal compiler error of a pass is the program's.
export
optimizeProgram : LogicalProgram -> Outcome Optimized
optimizeProgram prog =
  mapOutcome (\(prog', log) => MkOptimized prog' (reverse log)) (traverseProgramRels optimizeRel prog)
