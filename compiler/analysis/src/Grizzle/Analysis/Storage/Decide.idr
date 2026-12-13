||| The storage decision over its inputs: each derived relation `Elided`, `Computed` or `Stored` with its reasons, and
||| each write program's maintenance (architecture section 2.13). `Analysis.Storage` reads the inputs off the logical
||| IR.
module Grizzle.Analysis.Storage.Decide

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Delta.Seeks
import Grizzle.Analysis.Storage.Input

%default total

------------------------------------------------------------------------------------------------------------------------
-- The decision
------------------------------------------------------------------------------------------------------------------------

public export
data ElideReason : Type where
  NothingReads : ElideReason
  OnlyImpliedConstraintsRead : ElideReason
  EqualsRelation : (rel : QualName) -> ElideReason

||| Why a derived relation is computed on read (the missed-index error names it where an unfolded read lacks an index).
public export
data ComputedReason : Type where
  NoBenefit : ComputedReason
  ||| Not decided (the first run's stub, deleted with it): a computed relation equals its definition in every state.
  NotDecided : ComputedReason
  ||| A distinct at its output would key each row's multiplicity by the whole row, too wide for an index entry.
  RowTooWideForMultiplicity : ComputedReason
  NotIncrementalIn : (program : DeclPath) -> NonEmpty Gap -> ComputedReason
  DeltaScansIn : (program : DeclPath) -> NonEmpty Unreached -> ComputedReason

||| A stored relation's maintenance in one program.
public export
record ProgramDelta where
  constructor MkProgramDelta
  program : DeclPath
  delta : Delta
  seeks : List SeekNeed

||| Every program that changes what a stored relation reads has its delta, every statement of it a seek.
public export
record BoundedDeltaPlan where
  constructor MkBoundedDeltaPlan
  perProgram : List ProgramDelta

public export
record StoredPlan where
  constructor MkStoredPlan
  benefits : NonEmpty Benefit
  rep : MultiplicityRep
  keys : NonEmpty (NonEmpty Col)
  plan : BoundedDeltaPlan

public export
data Storage : Type where
  Elided : ElideReason -> Storage
  Computed : ComputedReason -> Storage
  Stored : StoredPlan -> Storage

||| One action of a write function's maintenance, in order.
public export
data MaintenanceAction : Type where
  ||| Apply a stored relation's delta by its representation's kernel.
  Maintain : (rel : QualName) -> MultiplicityRep -> Delta -> (seeks : List SeekNeed) -> MaintenanceAction
  ||| Check a denial constraint on the delta: its new violations are none.
  CheckDenial : (constraint : DeclPath) -> ViolationDelta -> (seeks : List SeekNeed) -> MaintenanceAction

public export
MaintenancePlan : Type
MaintenancePlan = List MaintenanceAction

||| The decisions without their proofs: `Analysis.Storage` gives each its proof, from the schema and the logical IR.
public export
record Decisions where
  constructor MkDecisions
  decisions : List (QualName, Storage)
  maintenance : List (DeclPath, MaintenancePlan)

vanishesAt : NodeId -> List NodeRule -> Bool
vanishesAt _ [] = False
vanishesAt n (AggregateBy m input _ :: rs) = if andB (m == n) (mayDelete input) then True else vanishesAt n rs
vanishesAt n (_ :: rs) = vanishesAt n rs

||| Whether some program may empty a group of the aggregate `n` at the output.
groupsMayVanish : NodeId -> OpShape -> List ProgramInput -> Bool
groupsMayVanish _ _ [] = False
groupsMayVanish n shape (p :: ps) =
  case deltaOf NotStored p.effects shape of
    Incremental d => if vanishesAt n d.rules then True else groupsMayVanish n shape ps
    _ => groupsMayVanish n shape ps

||| How a stored relation's rows carry their weights: a distinct at its output keeps each row's multiplicity; an
||| aggregate whose groups some program may empty keeps each group's row count; everything else is keyed.
repOf : OpShape -> List ProgramInput -> MultiplicityRep
repOf shape programs = case outputNode shape of
  Distinct _ _ _ => Multiplicity
  Aggregate n _ _ _ => if groupsMayVanish n shape programs then GroupCount else Keyed
  _ => Keyed

------------------------------------------------------------------------------------------------------------------------
-- Reading definitions through earlier decisions
------------------------------------------------------------------------------------------------------------------------

||| What a decided derived relation is to the definitions reading it.
data ReadAs : Type where
  ||| Read as the table holding it (stored), or as the relation it equals.
  AsTable : QualName -> NonEmpty (NonEmpty Col) -> ReadAs
  ||| Read by its definition, inline.
  AsDefinition : Lineage -> OpShape -> ReadAs

record Resolved where
  constructor MkResolved
  name : QualName
  readAs : ReadAs

lookupResolved : QualName -> List Resolved -> List ReadAs
lookupResolved _ [] = []
lookupResolved n (r :: rs) = if r.name == n then [r.readAs] else lookupResolved n rs

||| A leaf read as another table: the table read inline, each column its own.
asTableLeaf : TableLeaf -> QualName -> NonEmpty (NonEmpty Col) -> (Lineage, OpShape)
asTableLeaf l other keys = (map (\c => (c, [MkColRef 0 c])) l.reads, Leaf 0 (Table other keys) l.reads [])

||| A definition with every derived relation it reads resolved: stored ones as tables, computed ones inlined, elided
||| equal ones as the relation they equal. Every resolved definition is itself resolved, and inlining moves only the
||| inlined ids, so one pass over the definition's own leaves resolves it.
resolve : List Resolved -> OpShape -> OpShape
resolve done shape = resolveLeaves (tableLeaves shape) shape
  where
    resolveLeaves : List TableLeaf -> OpShape -> OpShape
    resolveLeaves [] s = s
    resolveLeaves (l :: ls) s = case lookupResolved l.rel done of
      [AsDefinition outs definition] => resolveLeaves ls (inlineAt s l.nid outs definition)
      [AsTable other keys] =>
        if other == l.rel then resolveLeaves ls s
        else let (outs, leaf) = asTableLeaf l other keys in resolveLeaves ls (inlineAt s l.nid outs leaf)
      _ => resolveLeaves ls s

------------------------------------------------------------------------------------------------------------------------
-- Deciding one relation
------------------------------------------------------------------------------------------------------------------------

||| The maintenance of a candidate stored relation in every program, or the first reason it has none.
data Maintainable : Type where
  AllBounded : List ProgramDelta -> Maintainable
  Unbounded : ComputedReason -> Maintainable

maintainable : MultiplicityRep -> OpShape -> List ProgramInput -> Maintainable
maintainable _ _ [] = AllBounded []
maintainable rep shape (p :: ps) =
  case deltaOf (StoredAs rep) p.effects shape of
    Unaffected => maintainable rep shape ps
    NotIncremental gs => Unbounded (NotIncrementalIn p.path gs)
    Incremental d => case deltaSeeks (StoredAs rep) shape d of
      Scans us => Unbounded (DeltaScansIn p.path us)
      Seeked seeks => case maintainable rep shape ps of
        AllBounded rest => AllBounded (MkProgramDelta p.path d seeks :: rest)
        other => other

||| The seeks a stored relation's own maintenance makes on its table: an aggregate's affected group row, by its group
||| columns (its key); a top-k's affected group's rows, by its group columns, to delete before the recompute.
ownSeeks : QualName -> OpShape -> List SeekNeed
ownSeeks rel shape = case outputNode shape of
  Aggregate _ group _ _ => [MkSeekNeed rel (map fst group) [] AtMostOne]
  TopK _ group _ _ => [MkSeekNeed rel (map fst group) [] ByDegree]
  _ => []

decideOne : StorageInput -> DerivedInput -> OpShape -> Storage
decideOne input d shape =
  case d.readers of
    ReadNowhere => Elided NothingReads
    OnlyByImplied => Elided OnlyImpliedConstraintsRead
    ReadSomewhere => case d.identity of
      SameAs rel _ => Elided (EqualsRelation rel)
      ItsOwn => case d.benefits shape of
        [] => Computed NoBenefit
        (b :: bs) =>
          let rep = repOf shape input.programs in
          case (rep, d.rowFit) of
            (Multiplicity, RowTooWide) => Computed RowTooWideForMultiplicity
            _ => case maintainable rep shape input.programs of
              Unbounded reason => Computed reason
              AllBounded deltas =>
                let own = ownSeeks d.name shape
                    plan = MkBoundedDeltaPlan (map (\x => { seeks $= (own ++) } x) deltas)
                in Stored (MkStoredPlan (MkNonEmpty b bs) rep d.keys plan)

||| How the definitions after a decision read the relation: its table, its definition inline, or, where it equals
||| another relation, however that one is read (a base relation's table, or a derived one's own reading, decided
||| before it).
readAsOf : List Resolved -> DerivedInput -> OpShape -> Storage -> ReadAs
readAsOf _ d _ (Stored _) = AsTable d.name d.keys
readAsOf _ d shape (Computed _) = AsDefinition d.outputs shape
readAsOf done d shape (Elided (EqualsRelation rel)) = case (lookupResolved rel done, d.identity) of
  ([readAs], _) => readAs
  (_, SameAs _ keys) => AsTable rel keys
  (_, ItsOwn) => AsDefinition d.outputs shape
readAsOf _ d shape (Elided _) = AsDefinition d.outputs shape

||| A program's effects after a stored relation's maintenance: the relations reading it see its delta's polarity.
withStored : QualName -> Storage -> ProgramInput -> ProgramInput
withStored rel (Stored plan) p = case lookupDelta p.path plan.plan.perProgram of
  [d] => { effects := MkEffects (insertMap rel (effectOfPolarity d.polarity) p.effects.byRelation) } p
  _ => p
  where
    lookupDelta : DeclPath -> List ProgramDelta -> List Delta
    lookupDelta _ [] = []
    lookupDelta path (x :: xs) = if x.program == path then [x.delta] else lookupDelta path xs
withStored _ _ p = p

------------------------------------------------------------------------------------------------------------------------
-- Dependencies first
------------------------------------------------------------------------------------------------------------------------

||| The derived relations a derived relation depends on: those its definition reads and the one it equals.
readsDerived : List QualName -> DerivedInput -> List QualName
readsDerived names d = filter (\n => elem n names) (identityOf d.identity ++ map (.rel) (tableLeaves d.definition))
  where
    identityOf : Identity -> List QualName
    identityOf (SameAs rel _) = [rel]
    identityOf ItsOwn = []

||| The derived relations ordered dependencies first. The checker admits only stratified definitions (`Stratified`),
||| so the graph is acyclic; a relation is taken once all it reads is taken, each round taking at least one, so the
||| relations' count bounds the rounds.
ordered : List DerivedInput -> List DerivedInput
ordered ds = rounds (length ds) [] ds
  where
    names : List QualName
    names = map (.name) ds

    ready : List QualName -> DerivedInput -> Bool
    ready taken d = all (\n => elem n taken) (filter (\n => not (n == d.name)) (readsDerived names d))

    rounds : Nat -> List QualName -> List DerivedInput -> List DerivedInput
    rounds _ _ [] = []
    rounds Z _ rest = rest
    rounds (S k) taken rest =
      case partition (ready taken) rest of
        ([], stuck) => stuck
        (now, later) => now ++ rounds k (taken ++ map (.name) now) later

------------------------------------------------------------------------------------------------------------------------
-- The whole catalogue
------------------------------------------------------------------------------------------------------------------------

||| Each equal relation pointed at the end of its chain of equalities (A = B = C reads as A = C, B = C), so every
||| elided relation names a relation that is not elided for equality; a chain that returns to its start (A = B,
||| B = A) is a cycle, and each member is its own (none is elided for the other).
canonicalIdentities : List DerivedInput -> List DerivedInput
canonicalIdentities ds = map canonical ds
  where
    identityOf : QualName -> List Identity
    identityOf rel = map (.identity) (filter (\d => d.name == rel) ds)

    follow : Nat -> QualName -> QualName -> NonEmpty (NonEmpty Col) -> Identity
    follow Z _ _ _ = ItsOwn
    follow (S f) start rel keys =
      if rel == start then ItsOwn
      else case identityOf rel of
        [SameAs next nextKeys] => follow f start next nextKeys
        _ => SameAs rel keys

    canonical : DerivedInput -> DerivedInput
    canonical d = case d.identity of
      SameAs rel keys => { identity := follow (length ds) d.name rel keys } d
      ItsOwn => d

readersJoin : Readers -> Readers -> Readers
readersJoin ReadSomewhere _ = ReadSomewhere
readersJoin _ ReadSomewhere = ReadSomewhere
readersJoin OnlyByImplied _ = OnlyByImplied
readersJoin _ OnlyByImplied = OnlyByImplied
readersJoin ReadNowhere ReadNowhere = ReadNowhere

equalTo : QualName -> DerivedInput -> Bool
equalTo rel d = case d.identity of
  SameAs other _ => other == rel
  ItsOwn => False

||| A relation another one equals is read wherever that one is: it takes over the equal ones' readers and benefits,
||| since they are elided in its favour.
withEqualReaders : List DerivedInput -> List DerivedInput
withEqualReaders ds = map takeOver ds
  where
    takeOver : DerivedInput -> DerivedInput
    takeOver d =
      let equal = filter (equalTo d.name) ds in
      { readers := foldl (\r, e => readersJoin r e.readers) d.readers equal
      , benefits := \shape => d.benefits shape ++ concatMap (\e => e.benefits shape) equal
      } d

record Progress where
  constructor MkProgress
  decided : List (QualName, Storage)
  resolved : List Resolved
  programs : List ProgramInput

decideAll : StorageInput -> Progress -> List DerivedInput -> Progress
decideAll _ acc [] = acc
decideAll input acc (d :: ds) =
  let shape = resolve acc.resolved d.definition
      storage = decideOne ({ programs := acc.programs } input) d shape
      acc' = MkProgress (acc.decided ++ [(d.name, storage)])
                        (acc.resolved ++ [MkResolved d.name (readAsOf acc.resolved d shape storage)])
                        (map (withStored d.name storage) acc.programs)
  in decideAll input acc' ds

||| A program's maintenance actions: each stored relation it changes, dependencies first, then each denial constraint
||| whose violation it may add, read through the decisions.
maintenanceIn : StorageInput -> Progress -> ProgramInput -> MaintenancePlan
maintenanceIn input done p =
  concatMap maintainAction done.decided ++ concatMap checkAction input.constraints
  where
    maintainAction : (QualName, Storage) -> MaintenancePlan
    maintainAction (rel, Stored plan) =
      concatMap (\x => if x.program == p.path then [Maintain rel plan.rep x.delta x.seeks] else []) plan.plan.perProgram
    maintainAction _ = []

    effects : Effects
    effects = case filter (\q => q.path == p.path) done.programs of
      (q :: _) => q.effects
      [] => p.effects

    checkAction : ConstraintInput -> MaintenancePlan
    checkAction c =
      let shape = resolve done.resolved c.violation in
      case violationDelta effects shape of
        ImpliedByPolarity => []
        v@(CheckDelta s d) => case deltaSeeks NotStored s d of
          Seeked seeks => [CheckDenial c.path v seeks]
          Scans (MkNonEmpty u _) => [CheckDenial c.path (CheckWhole s (MkNonEmpty (ReadScans u.position) [])) []]
        v@(CheckWhole _ _) => [CheckDenial c.path v []]

||| The storage of every derived relation and every write program's maintenance, over the decision's reading of the
||| schema and the logical IR.
export
decideOn : StorageInput -> Decisions
decideOn input =
  let derived = withEqualReaders (canonicalIdentities input.derived)
      done = decideAll input (MkProgress [] [] input.programs) (ordered derived)
  in MkDecisions done.decided (map (\p => (p.path, maintenanceIn input done p)) input.programs)
