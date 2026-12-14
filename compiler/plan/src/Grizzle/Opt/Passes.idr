||| The optimizer: a fixed sequence of passes over every relation of a program, each a fixed point of its rules under a
||| measure (architecture v6 section 2.1 "Optimizer": terminating, improving normalizations, no e-graph, no learned
||| component).
|||
||| A pass sweeps a term bottom up, trying its rules in their fixed order at each node once its children are swept, and
||| repeats the sweep while a sweep changed something. Every change is a contraction by its rule (`Opt.Rules.Contraction`),
||| carried up the changed path by an `Opt.Rules.Derivation`, the one replay script of the optimization,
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
import Grizzle.PgAxiom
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
import Data.DPair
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
passRules : PassId -> List RuleId
passRules Simplify =
  [ SelectFalse, EmptyRegion, EmptyInput, EmptyDependentJoin, EmptyArm, EmptyBinding, SelectTrue, SelectDuplicate
  , ConstantRow, LetDead, RegionFusion, OrderOfOneRow ]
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

||| A relation's passes replayed from its original term under the call bounds: provably their result, and every
||| instance met, in firing order.
export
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

||| The sizes a relation was optimized under: the installation's call bounds and catalogue sizes, which its plan reads.
export
optimizedSizes : OptimizedRel -> SizeEnv
optimizedSizes = relSizes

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
