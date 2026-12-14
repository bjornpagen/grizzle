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
import Grizzle.Logical.Program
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
-- Measures: one per pass, each a function of its own (no pass computes another's share or the existence weight)

mutual
  ||| Simplify's measure: two per node, one per atom, two per conjunct, one per region reading a correlation row.
  public export
  simplifyMeasure : Rel renv cenv h -> Nat
  simplifyMeasure (Join _ atoms sel _ _ m) =
    2 + atomsCount atoms + 2 * length sel + (if maskIsEmpty m.mask then 0 else 1)
  simplifyMeasure (GroupBy _ input _ _)       = 2 + simplifyMeasure input
  simplifyMeasure (OrderLimit _ input _ _ _)  = 2 + simplifyMeasure input
  simplifyMeasure (FacetUnion a b rest _)     = 2 + (simplifyMeasure a + (simplifyMeasure b + simplifyArms rest))
  simplifyMeasure (Fix base arm _)            = 2 + (simplifyMeasure base + simplifyMeasure arm)
  simplifyMeasure (Let bound body _)          = 2 + (simplifyMeasure bound + simplifyMeasure body)
  simplifyMeasure (DJoin _ left right _ _)    = 2 + (simplifyMeasure left + simplifyMeasure right)

  public export
  simplifyArms : List (Rel renv cenv h) -> Nat
  simplifyArms []        = 0
  simplifyArms (a :: as) = simplifyMeasure a + simplifyArms as

mutual
  ||| Keys' measure: one per atom, two per aggregation.
  public export
  keysMeasure : Rel renv cenv h -> Nat
  keysMeasure (Join _ atoms _ _ _ _)      = atomsCount atoms
  keysMeasure (GroupBy _ input _ _)       = 2 + keysMeasure input
  keysMeasure (OrderLimit _ input _ _ _)  = keysMeasure input
  keysMeasure (FacetUnion a b rest _)     = keysMeasure a + (keysMeasure b + keysArms rest)
  keysMeasure (Fix base arm _)            = keysMeasure base + keysMeasure arm
  keysMeasure (Let bound body _)          = keysMeasure bound + keysMeasure body
  keysMeasure (DJoin _ left right _ _)    = keysMeasure left + keysMeasure right

  public export
  keysArms : List (Rel renv cenv h) -> Nat
  keysArms []        = 0
  keysArms (a :: as) = keysMeasure a + keysArms as

||| A dependent join's share of the decorrelation measure: one for an inner join, none for an existence test.
public export
innerJoins : DKind -> Nat
innerJoins DInner = 1
innerJoins DSemi  = 0
innerJoins DAnti  = 0

mutual
  ||| Decorrelation's measure: one per inner dependent join.
  public export
  decorrelationMeasure : Rel renv cenv h -> Nat
  decorrelationMeasure (Join _ _ _ _ _ _)          = 0
  decorrelationMeasure (GroupBy _ input _ _)       = decorrelationMeasure input
  decorrelationMeasure (OrderLimit _ input _ _ _)  = decorrelationMeasure input
  decorrelationMeasure (FacetUnion a b rest _)     =
    decorrelationMeasure a + (decorrelationMeasure b + decorrelationArms rest)
  decorrelationMeasure (Fix base arm _)            = decorrelationMeasure base + decorrelationMeasure arm
  decorrelationMeasure (Let bound body _)          = decorrelationMeasure bound + decorrelationMeasure body
  decorrelationMeasure (DJoin k left right _ _)    =
    innerJoins k + (decorrelationMeasure left + decorrelationMeasure right)

  public export
  decorrelationArms : List (Rel renv cenv h) -> Nat
  decorrelationArms []        = 0
  decorrelationArms (a :: as) = decorrelationMeasure a + decorrelationArms as

||| An atom's weight in the existence measure: one, but none for an atom of no row (the empty form's).
public export
atomWeight : Atom renv cenv h -> Nat
atomWeight (AtomRel _)            = 1
atomWeight (AtomLet _ _)          = 1
atomWeight (AtomRows _ _)         = 1
atomWeight (AtomValues _ [])      = 0
atomWeight (AtomValues _ (_ :: _)) = 1
atomWeight (AtomCall _ _ _)       = 1

public export
atomsWeight : Atoms renv cenv out -> Nat
atomsWeight AtomsNil           = 0
atomsWeight (AtomsSnoc rest a) = atomsWeight rest + atomWeight a

||| A term's existence measure beside the weight of its regions (its atoms of at least one row, two per conjunct),
||| which the measure reads at each test's right side; both in one bottom-up visit.
public export
record Existential where
  constructor MkExistential
  measure : Nat
  weight  : Nat

public export
both : Existential -> Existential -> Existential
both (MkExistential m w) (MkExistential m' w') = MkExistential (m + m') (w + w')

||| A dependent join's share of the existence measure: one plus its right side's region weight for a semijoin or an
||| antijoin, none for an inner join.
public export
testShare : DKind -> (rightWeight : Nat) -> Nat
testShare DSemi  w = S w
testShare DAnti  w = S w
testShare DInner _ = 0

mutual
  ||| Existence's measure: the sum over semijoins and antijoins of one plus the weight of their right side's regions.
  public export
  existential : Rel renv cenv h -> Existential
  existential (Join _ atoms sel _ _ _)     = MkExistential 0 (atomsWeight atoms + 2 * length sel)
  existential (GroupBy _ input _ _)        = existential input
  existential (OrderLimit _ input _ _ _)   = existential input
  existential (FacetUnion a b rest _)      = both (existential a) (both (existential b) (existentialArms rest))
  existential (Fix base arm _)             = both (existential base) (existential arm)
  existential (Let bound body _)           = both (existential bound) (existential body)
  existential (DJoin k left right _ _)     =
    let r = existential right in both (MkExistential (testShare k r.weight) 0) (both (existential left) r)

  public export
  existentialArms : List (Rel renv cenv h) -> Existential
  existentialArms []        = MkExistential 0 0
  existentialArms (a :: as) = both (existential a) (existentialArms as)

||| Each pass's measure, as its rules' documentation states it.
public export
measureOf : PassId -> Rel renv cenv h -> Nat
measureOf Simplify      q = simplifyMeasure q
measureOf Existence     q = (existential q).measure
measureOf Decorrelation q = decorrelationMeasure q
measureOf Keys          q = keysMeasure q

--------------------------------------------------------------------------------------------------------------------
-- Sweeps

||| A subterm after a sweep under an environment: kept as it was, or moved, with its derivation (the replay script of
||| the move).
data Settled : PassEnv p renv -> Rel renv cenv h -> Type where
  Kept  : Settled env q
  Moved : (q' : Rel renv cenv h) -> (d : Derivation env q q') -> Settled env q

||| A sweep's answer: the settled term, or the inconsistency a rule met.
data Swept : PassEnv p renv -> Rel renv cenv h -> Type where
  Failed : (why : Ice) -> Swept env q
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
data SettledArms : PassEnv p renv -> List (Rel renv cenv h) -> Type where
  ArmsKept  : SettledArms env as
  ArmsMoved : (as' : List (Rel renv cenv h)) -> (ds : Derivations env as as') -> SettledArms env as

data SweptArms : PassEnv p renv -> List (Rel renv cenv h) -> Type where
  ArmsFailed : (why : Ice) -> SweptArms env as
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
atNode : (p : PassId) -> (env : PassEnv p renv) -> (q : Rel renv cenv h) -> Settled env q -> Swept env q
atNode p env q s = case firstChange env (passRules p) (termOf q s) of
  Declined       => Sound s
  Rewrote r q2 c => Sound (Moved q2 (chain (derivationOf s) (Here r c)))
  Broke _ why    => Failed why

mutual
  ||| One bottom-up sweep: the children first, then the pass's first rule that changes the node.
  sweep : (p : PassId) -> (env : PassEnv p renv) -> (q : Rel renv cenv h) -> Swept env q
  sweep p env q = case sweepChildren p env q of
    Failed why => Failed why
    Sound s    => atNode p env q s

  ||| The node with its children swept, rebuilt by its smart constructor (its mask its formula over the moved children)
  ||| only where a child moved.
  sweepChildren : (p : PassId) -> (env : PassEnv p renv) -> (q : Rel renv cenv h) -> Swept env q
  sweepChildren _ _ (Join _ _ _ _ _ _) = Sound Kept
  sweepChildren p env (GroupBy hd input g m) = case sweep p env input of
    Failed why        => Failed why
    Sound Kept        => Sound Kept
    Sound (Moved i d) => Sound (Moved (mkGroupBy hd i g) (InGroupBy d))
  sweepChildren p env (OrderLimit md input o lim m) = case sweep p env input of
    Failed why        => Failed why
    Sound Kept        => Sound Kept
    Sound (Moved i d) =>
      Sound (Moved (mkOrderLimit md i o lim) (InOrderLimit d))
  sweepChildren p env (FacetUnion a b rest m) = case sweep p env a of
    Failed why => Failed why
    Sound sa => case sweep p env b of
      Failed why => Failed why
      Sound sb => case sweepArms p env rest of
        ArmsFailed why => Failed why
        ArmsSound sr =>
          if moved sa || moved sb || armsMoved sr
            then Sound (Moved (mkFacetUnion (termOf a sa) (termOf b sb) (armsOf rest sr))
                                (InUnion (derivationOf sa) (derivationOf sb) (armsDerivationOf rest sr)))
            else Sound Kept
  sweepChildren p env (Fix base arm m) = case sweep p env base of
    Failed why => Failed why
    Sound sb => case sweep p (underFix env) arm of
      Failed why => Failed why
      Sound ss =>
        if moved sb || moved ss
          then Sound (Moved (mkFix (termOf base sb) (termOf arm ss)) (InFix (derivationOf sb) (derivationOf ss)))
          else Sound Kept
  sweepChildren p env (Let bound body m) = case sweep p env bound of
    Failed why => Failed why
    Sound sb => case sweep p (underLet env (termOf bound sb)) body of
      Failed why => Failed why
      Sound sy =>
        if moved sb || moved sy
          then Sound (Moved (mkLet (termOf bound sb) (termOf body sy)) (InLet (derivationOf sb) (derivationOf sy)))
          else Sound Kept
  sweepChildren p env (DJoin k left right out m) = case sweep p env left of
    Failed why => Failed why
    Sound sl => case sweep p env right of
      Failed why => Failed why
      Sound sr =>
        if moved sl || moved sr
          then Sound (Moved (mkDJoin k (termOf left sl) (termOf right sr) out)
                              (InDJoin (derivationOf sl) (derivationOf sr)))
          else Sound Kept

  sweepArms : (p : PassId) -> (env : PassEnv p renv) -> (as : List (Rel renv cenv h)) -> SweptArms env as
  sweepArms _ _ [] = ArmsSound ArmsKept
  sweepArms p env (a :: as) = case sweep p env a of
    Failed why => ArmsFailed why
    Sound sa => case sweepArms p env as of
      ArmsFailed why => ArmsFailed why
      ArmsSound sr =>
        if moved sa || armsMoved sr
          then ArmsSound (ArmsMoved (termOf a sa :: armsOf as sr) (MoreArms (derivationOf sa) (armsDerivationOf as sr)))
          else ArmsSound ArmsKept

||| The fixed sequence: simplify; collapse existence tests (their selections then simplify); unnest dependent joins (the
||| regions they leave then fuse); merge atoms and read keyed aggregations (on the fused regions), then simplify again.
public export
passSequence : List PassId
passSequence = [Simplify, Existence, Simplify, Decorrelation, Simplify, Keys, Simplify]

||| The passes a relation went through, indexed by the schedule they ran: each its derivation under that pass's
||| environment over the installation's call bounds, in sequence order, every pass of the schedule once.
public export
data Passed : (rowBounds : SizeEnv) -> List PassId -> Rel [] cenv h -> Rel [] cenv h -> Type where
  NoPass   : Passed rowBounds [] q q
  ThenPass : (p : PassId) -> Derivation (passEnv rowBounds p) q q' -> Passed rowBounds ps q' q''
          -> Passed rowBounds (p :: ps) q q''

||| The rules a relation's passes fired, in firing order.
export
passedRules : Passed rowBounds ps q q' -> List RuleId
passedRules NoPass           = []
passedRules (ThenPass _ d r) = rulesFired d ++ passedRules r

||| A relation's passes replayed from its original term under the call bounds: provably their result, and every
||| instance met, in firing order.
export
replayPassed : (calls : SizeEnv) -> (q : Rel [] cenv h) -> Passed calls ps q q'
            -> (Subset (Rel [] cenv h) (\x => x = q'), List Instance)
replayPassed calls q d = replayFrom q Refl d
  where
    replayFrom : (x : Rel [] cenv h) -> (0 _ : x = q0) -> Passed calls ps0 q0 q1
              -> (Subset (Rel [] cenv h) (\y => y = q1), List Instance)
    replayFrom x Refl NoPass = (Element x Refl, [])
    replayFrom x Refl (ThenPass p d rest) = case replay (passEnv calls p) x d of
      (Element y prf, here) => case replayFrom y prf rest of
        (result, later) => (result, here ++ later)

||| A relation optimized: the term and the passes of the whole sequence that made it, the one record of what fired
||| where. Only this module builds one.
export
data Optimizing : (rowBounds : SizeEnv) -> Rel [] cenv h -> Type where
  MkOptimizing : (q' : Rel [] cenv h) -> (d : Passed rowBounds Passes.passSequence q q') -> Optimizing rowBounds q

||| The optimized term.
export
optimizedTerm : Optimizing {cenv} {h} rowBounds q -> Rel [] cenv h
optimizedTerm (MkOptimizing q' _) = q'

||| The passes that made it.
export
optimizedPasses : (o : Optimizing rowBounds q) -> Passed rowBounds Passes.passSequence q (optimizedTerm o)
optimizedPasses (MkOptimizing _ d) = d

||| One pass's result: the term and its derivation under the pass's environment.
data PassResult : PassEnv p renv -> Rel renv cenv h -> Type where
  MkPassResult : (q' : Rel renv cenv h) -> Derivation env q q' -> PassResult env q

||| A pass to its fixed point: sweeps while a sweep changes something, each change checked to lower the measure, the
||| recursion on the measure itself (`before`, well-founded on `<`; its accessibility proof is erased). A rule that met
||| an inconsistency, and a sweep that changed the term without lowering its measure, are internal compiler errors.
runPass : (p : PassId) -> (env : PassEnv p []) -> (before : Nat) -> (0 _ : Accessible LT before)
       -> (q : Rel [] cenv h) -> Outcome (PassResult env q)
runPass p env before (Access rec) q = case sweep p env q of
  Failed why => Internal why
  Sound Kept => Done (MkPassResult q Same)
  Sound (Moved q' d) =>
    let after = measureOf p q' in
    case isLT after before of
      Yes lower => mapOutcome (\(MkPassResult q'' d') => MkPassResult q'' (chain d d'))
                     (runPass p env after (rec after lower) q')
      No _ => Internal (MkIce InOptPasses (Rejected MeasureNotLowered WholeInstallation))

||| A term after the passes of a schedule, and their record.
data Through : SizeEnv -> List PassId -> Rel [] cenv h -> Type where
  MkThrough : (q' : Rel [] cenv h) -> Passed calls ps q q' -> Through calls ps q

||| Every pass of the sequence over one relation: the result and the passes that made it.
export
optimizeRel : (calls : SizeEnv) -> (q : Rel [] cenv h) -> Outcome (Optimizing calls q)
optimizeRel calls q0 = mapOutcome (\(MkThrough q' d) => MkOptimizing q' d) (go passSequence q0)
  where
    go : (ps : List PassId) -> (q : Rel [] cenv h) -> Outcome (Through calls ps q)
    go [] q = Done (MkThrough q NoPass)
    go (p :: ps) q =
      let m = measureOf p q in
      andThen (runPass p (passEnv calls p) m (wellFounded m) q) (\(MkPassResult q' d) =>
        mapOutcome (\(MkThrough q'' rest) => MkThrough q'' (ThenPass p d rest)) (go ps q'))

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
callBound : TotalMap String Nat -> String -> CallRows
callBound declared fn = case lookupMap fn declared of
  Found n => Declared n
  Missing => NoRowBound

||| The passes' environment of an installation's declared call bounds, once every call a program reads has one: the
||| checker refuses a call to a function that declares no row bound, so a call without one here is the engine's own
||| error. The bound handed to Analysis.Bounds.outerCap is the function's declared one, whatever its arguments.
callsFor : CallBounds -> LogicalProgram -> Outcome (String -> CallRows)
callsFor cb prog =
  andThen (traverseProgramRels (\r => Done (r, callsIn r)) prog) (\(_, fns) => resolve emptyMap fns)
  where
    resolve : TotalMap String Nat -> List String -> Outcome (String -> CallRows)
    resolve declared [] = Done (callBound declared)
    resolve declared (fn :: fns) = case callRowBound cb fn of
      Found n => resolve (insertMap fn n declared) fns
      Missing => Internal (MkIce InOptPasses (Rejected CallWithoutRowBound WholeInstallation))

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
  script    : Passed relSizes Passes.passSequence original result

||| The sizes a relation was optimized under: the installation's call bounds and catalogue sizes, which its plan reads.
export
optimizedSizes : OptimizedRel -> SizeEnv
optimizedSizes = relSizes

||| A relation's original term, the passes replayed from it (provably its result), and the instances they met.
export
replayRel : (r : OptimizedRel) -> (Subset (Rel [] r.relCenv r.relHead) (\x => x = r.result), List Instance)
replayRel r = replayPassed r.relSizes r.original r.script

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
optimizeProgram : CallBounds -> (catalogue : List CatalogueExtent) -> LogicalProgram -> Outcome Optimized
optimizeProgram cb catalogue prog =
  andThen (callsFor cb prog) (\calls => let sizes = catalogueSizes calls catalogue in
    mapOutcome (\(prog', rels) => MkOptimized prog' rels)
      (traverseProgramRels (\q => mapOutcome (\(MkOptimizing q' d) => (q', [MkOptimizedRel sizes _ _ q q' d]))
                                              (optimizeRel sizes q)) prog))
