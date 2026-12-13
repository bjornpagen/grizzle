||| The optimizer: a fixed sequence of passes over every relation of a program, each a fixed point of its rules under a
||| measure (architecture v6 section 2.1 "Optimizer": terminating, improving normalizations, no e-graph, no learned
||| component).
|||
||| A pass sweeps a term bottom up, trying its rules in their fixed order at each node once its children are swept, and
||| repeats the sweep while a sweep changed something. Every rule reports a change explicitly (`Opt.Rewrite.RewriteOut`),
||| and every rule of a pass strictly lowers the pass's measure (each rule states by how much), so a sweep that changed
||| something lowers it; the pass checks that it did, and a sweep that changed something without lowering it is an
||| internal compiler error (a rule broke its stated effect), never a silent stop. The loop recurses on the measure
||| itself (well-founded on `<`, the proof erased), so it needs no fuel.
|||
||| Cost: a sweep is one visit of each node with at most the pass's rules tried there, O(n r) for n nodes; a pass runs
||| at most its measure's first value of sweeps, quadratic in n in the worst case, one or two sweeps in practice (each
||| rule's output is in normal form for the rules before it in the sequence).
module Grizzle.Opt.Passes

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
import Grizzle.Opt.Decorrelate
import Control.WellFounded
import Data.Nat
import Data.List1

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

||| What the passes read besides the term: each call's declared row bound, by function and argument key
||| (Analysis.Bounds.outerCap's input; a call with no declared bound is a checker refusal and never reaches here).
public export
record OptEnv where
  constructor MkOptEnv
  calls : String -> String -> CardBound

||| The first rule of a pass that changes a term, under the bounds of the lets enclosing it (innermost first).
changeAt : OptEnv -> Bindings renv -> PassId -> (q : Rel renv cenv h) -> RewriteOut q
changeAt _ _ Simplify      q = firstChange simplifyRules q
changeAt _ _ Existence     q = firstChange existenceRules q
changeAt _ _ Keys          q = firstChange keysRules q
changeAt env lets Decorrelation q =
  applyRule DecorrelateIndependent q (decorrelateIndependent q)
    `orElse` applyRule DecorrelateDomain q (decorrelateDomain env.calls lets q)

||| The bindings a let's body is read under: the let's bound term's bound, ahead of the enclosing ones. Only
||| decorrelation reads them, so the other passes bind NoBound and compute nothing. A program's relations are closed
||| (no enclosing binding), so a pass starts from NoBindings.
underLet : OptEnv -> PassId -> Bindings renv -> Rel renv cenv l -> Bindings (l :: renv)
underLet env Decorrelation lets bound = Binds (bindingOf (relBound env.calls lets bound)) lets
underLet _   _             lets _     = Binds NoBound lets

--------------------------------------------------------------------------------------------------------------------
-- Measures

||| An atom's weight in the existence measure: one, but none for an atom of no row (the empty form's).
atomWeight : Atom renv cenv h -> Nat
atomWeight (AtomRel _)            = 1
atomWeight (AtomLet _ _)          = 1
atomWeight (AtomRows _ _)         = 1
atomWeight (AtomValues _ [])      = 0
atomWeight (AtomValues _ (_ :: _)) = 1
atomWeight (AtomCall _ _ _)       = 1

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

--------------------------------------------------------------------------------------------------------------------
-- Sweeps

||| The instances a sweep has fired so far (latest first): none yet, or at least one.
data Progress : Type where
  Same  : List FiredInstance -> Progress
  Moved : List1 FiredInstance -> Progress

logOf : Progress -> List FiredInstance
logOf (Same l)  = l
logOf (Moved l) = forget l

||| A swept term: as it was; changed, with the instances fired so far (at least the one that changed it); or the
||| inconsistency a rule met.
data Swept : List Heading -> List Heading -> Heading -> Type where
  AsWas  : Swept renv cenv h
  Became : Rel renv cenv h -> List1 FiredInstance -> Swept renv cenv h
  Broke     : RuleId -> (why : String) -> Swept renv cenv h

||| A child swept under the progress so far: its term, the progress after it.
afterChild : Rel renv cenv h -> Progress -> Swept renv cenv h -> (Rel renv cenv h, Progress)
afterChild c pr AsWas      = (c, pr)
afterChild _ _  (Became c' l) = (c', Moved l)
afterChild c pr (Broke _ _)    = (c, pr)

||| The node rebuilt from its swept children where any changed.
rebuilt : Progress -> Lazy (Rel renv cenv h) -> Swept renv cenv h
rebuilt (Same _)  _ = AsWas
rebuilt (Moved l) q = Became q l

data SweptArms : List Heading -> List Heading -> Heading -> Type where
  ArmsSwept : List (Rel renv cenv h) -> Progress -> SweptArms renv cenv h
  ArmBroke  : RuleId -> (why : String) -> SweptArms renv cenv h

mutual
  ||| One bottom-up sweep under the instances fired so far: the children first, then the pass's first rule that changes
  ||| the node.
  sweep : OptEnv -> Bindings renv -> PassId -> List FiredInstance -> Rel renv cenv h -> Swept renv cenv h
  sweep env lets p acc q = case sweepChildren env lets p acc q of
    Broke r why  => Broke r why
    AsWas    => atNode q acc AsWas
    Became q1 l => atNode q1 (forget l) (Became q1 l)
  where
    atNode : Rel renv cenv h -> List FiredInstance -> Swept renv cenv h -> Swept renv cenv h
    atNode q1 log same = case viewRewrite q1 (changeAt env lets p q1) of
      NoChange        => same
      Rewrote q2 inst => Became q2 (inst ::: log)
      Failed r why    => Broke r why

  ||| The node with its children swept, rebuilt (its mask recomputed) only where a child changed.
  sweepChildren : OptEnv -> Bindings renv -> PassId -> List FiredInstance -> Rel renv cenv h -> Swept renv cenv h
  sweepChildren _ _ _ _ (Join _ _ _ _ _ _) = AsWas
  sweepChildren env lets p acc (GroupBy hd input g _) = case sweep env lets p acc input of
    Broke r why  => Broke r why
    AsWas    => AsWas
    Became i l  => Became (mkGroupBy hd i g) l
  sweepChildren env lets p acc (OrderLimit md input o lim _) = case sweep env lets p acc input of
    Broke r why  => Broke r why
    AsWas    => AsWas
    Became i l  => Became (mkOrderLimit md i o lim) l
  sweepChildren env lets p acc (FacetUnion a b rest _) = case sweep env lets p acc a of
    Broke r why => Broke r why
    sa => let (a', pa) = afterChild a (Same acc) sa in case sweep env lets p (logOf pa) b of
      Broke r why => Broke r why
      sb => let (b', pb) = afterChild b pa sb in case sweepArms env lets p pb rest of
        ArmBroke r why        => Broke r why
        ArmsSwept rest' pr    => rebuilt pr (mkFacetUnion a' b' rest')
  sweepChildren env lets p acc (Fix base arm _) = case sweep env lets p acc base of
    Broke r why => Broke r why
    sb => let (b, pb) = afterChild base (Same acc) sb in case sweep env (Binds NoBound lets) p (logOf pb) arm of
      Broke r why => Broke r why
      sa => let (s, ps) = afterChild arm pb sa in rebuilt ps (mkFix b s)
  sweepChildren env lets p acc (Let bound body _) = case sweep env lets p acc bound of
    Broke r why => Broke r why
    sb => let (b, pb) = afterChild bound (Same acc) sb in
      case sweep env (underLet env p lets b) p (logOf pb) body of
        Broke r why => Broke r why
        sy => let (y, py) = afterChild body pb sy in rebuilt py (mkLet b y)
  sweepChildren env lets p acc (DJoin k left right out _) = case sweep env lets p acc left of
    Broke r why => Broke r why
    sl => let (l, pl) = afterChild left (Same acc) sl in case sweep env lets p (logOf pl) right of
      Broke r why => Broke r why
      sr => let (r, pr) = afterChild right pl sr in rebuilt pr (mkDJoin k l r out)

  ||| A union's further arms swept in order, threading the progress.
  sweepArms : OptEnv -> Bindings renv -> PassId -> Progress -> List (Rel renv cenv h) -> SweptArms renv cenv h
  sweepArms _ _ _ pr [] = ArmsSwept [] pr
  sweepArms env lets p pr (a :: as) = case sweep env lets p (logOf pr) a of
    Broke r why => ArmBroke r why
    sa => let (a', pa) = afterChild a pr sa in case sweepArms env lets p pa as of
      ArmBroke r why     => ArmBroke r why
      ArmsSwept as' pas  => ArmsSwept (a' :: as') pas

||| A pass to its fixed point: sweeps while a sweep changes something, each change checked to lower the measure, the
||| recursion on the measure itself (`before`, well-founded on `<`; its accessibility proof is erased). A rule that met
||| an inconsistency, and a sweep that changed the term without lowering its measure, are internal compiler errors.
runPass : OptEnv -> PassId -> (before : Nat) -> (0 _ : Accessible LT before) -> Rel [] cenv h -> List FiredInstance
       -> Outcome (Rel [] cenv h, List FiredInstance)
runPass env p before (Access rec) q log = case sweep env NoBindings p log q of
  Broke r why  => Internal (MkIce ("optimizer rule " ++ ruleName r ++ " met " ++ why))
  AsWas    => Done (q, log)
  Became q' l =>
    let after = measureOf p q' in
    case isLT after before of
      Yes lower => runPass env p after (rec after lower) q' (forget l)
      No _ => Internal (MkIce ("optimizer pass " ++ passName p ++ " changed its term without lowering its measure ("
                               ++ show before ++ " to " ++ show after ++ "): a rule broke its stated measure"))

||| Every pass of the sequence over one relation, the instances fired in firing order (latest first).
export
optimizeRel : OptEnv -> Rel [] cenv h -> Outcome (Rel [] cenv h, List FiredInstance)
optimizeRel env q0 = go passSequence q0 []
  where
    go : List PassId -> Rel [] cenv h -> List FiredInstance -> Outcome (Rel [] cenv h, List FiredInstance)
    go [] q log = Done (q, log)
    go (p :: ps) q log =
      let m = measureOf p q in andThen (runPass env p m (wellFounded m) q log) (\(q', log') => go ps q' log')

--------------------------------------------------------------------------------------------------------------------
-- Programs

mutual
  ||| The functions a term's call atoms read, each once per call.
  callsIn : Rel renv cenv h -> List String
  callsIn (Join _ atoms _ _ _ _)       = atomCalls atoms
  callsIn (GroupBy _ input _ _)        = callsIn input
  callsIn (OrderLimit _ input _ _ _)   = callsIn input
  callsIn (FacetUnion a b rest _)      = callsIn a ++ callsIn b ++ armCalls rest
  callsIn (Fix base arm _)             = callsIn base ++ callsIn arm
  callsIn (Let bound body _)           = callsIn bound ++ callsIn body
  callsIn (DJoin _ left right _ _)     = callsIn left ++ callsIn right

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

||| A call's row bound: its function's declared one, whatever its arguments; for a function that declares none (the
||| checker refuses every such call, and `envFor` refuses a program holding one), a factor no constant bounds, named
||| for the function, so no cap is ever proved over it.
callBound : TotalMap String Nat -> String -> String -> CardBound
callBound declared fn _ = case lookupMap fn declared of
  Found n => atMost n
  Missing => MkCardBound 1 ["call " ++ fn] (MkExponent 0 1)

||| The passes' environment of an installation's declared call bounds, once every call a program reads has one: the
||| checker refuses a call to a function that declares no row bound, so a call without one here is the engine's own
||| error. The bound handed to Analysis.Bounds.outerCap is the function's declared one, whatever its arguments.
envFor : CallBounds -> LogicalProgram -> Outcome OptEnv
envFor cb prog =
  andThen (traverseProgramRels (\r => Done (r, callsIn r)) prog) (\(_, fns) => resolve emptyMap fns)
  where
    resolve : TotalMap String Nat -> List String -> Outcome OptEnv
    resolve declared [] = Done (MkOptEnv (callBound declared))
    resolve declared (fn :: fns) = case callRowBound cb fn of
      Found n => resolve (insertMap fn n declared) fns
      Missing => Internal (MkIce ("the optimizer met a call to " ++ fn ++ ", which declares no row bound"))

||| An optimized program and the rule instances fired in it, which oracle builds validate (`Oracle.Validate`). Its
||| constructor is private: `optimizeProgram` alone builds one, so a log is always the one its program's passes fired.
export
record Optimized where
  constructor MkOptimized
  program : LogicalProgram
  log     : List FiredInstance

export
optimizedProgram : Optimized -> LogicalProgram
optimizedProgram = program

||| The instances fired, in firing order.
export
optimizedLog : Optimized -> List FiredInstance
optimizedLog = log

||| Every relation of a program optimized where it stands (`Logical.Build.traverseProgramRels`), its instances in firing
||| order.
||| The rules read everything they decide from the term, the analyses of the term (`Analysis.Closure`,
||| `Analysis.Bounds`) and the installation's declared call bounds (`Check.Schema.declaredCallBounds`). An internal
||| compiler error of a pass is the program's.
export
optimizeProgram : CallBounds -> LogicalProgram -> Outcome Optimized
optimizeProgram cb prog =
  andThen (envFor cb prog) (\env =>
    mapOutcome (\(prog', log) => MkOptimized prog' (reverse log)) (traverseProgramRels (optimizeRel env) prog))
