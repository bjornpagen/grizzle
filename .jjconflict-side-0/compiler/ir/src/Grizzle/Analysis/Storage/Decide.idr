||| The storage decision over its inputs: each derived relation `Elided`, `Computed` or `Stored` with its reasons, and
||| each write program's maintenance (architecture section 2.13). `Analysis.Storage` reads the inputs off the logical
||| IR.
module Grizzle.Analysis.Storage.Decide

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Storage.Input

%default total

------------------------------------------------------------------------------------------------------------------------
-- The decision
------------------------------------------------------------------------------------------------------------------------

public export
data ElideReason : Type where
  NothingReads : ElideReason
  ||| Equal to another relation, read through its keys wherever that relation is a table.
  EqualsRelation : EqualTarget -> ElideReason

||| Why a derived relation is computed on read (the missed-index error names it where an unfolded read lacks an index).
public export
data ComputedReason : Type where
  NoBenefit : ComputedReason
  ||| Its definition has a form the delta calculus does not read (Analysis.Storage.Shape: a computed head, a grouping,
  ||| a recursion, a test over several relations), or reads a derived relation of one: no write could maintain it.
  NoDeltaForm : ComputedReason
  ||| A distinct at its output would key each row's multiplicity by the whole row, too wide for an index entry.
  RowTooWideForMultiplicity : ComputedReason
  NotIncrementalIn : (program : DeclPath) -> NonEmpty Gap -> ComputedReason
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Its definition reads an imported relation (directly or through a derived relation it reads): another
  ||| installation's writes change those rows, and no program of this installation could maintain a stored copy of
  ||| them, so it is read through its definition, inlined into each reader at that reader's own barrier view.
  ReadsImport : (relation : QualName) -> ComputedReason
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A stored relation's maintenance in one program.
public export
record ProgramDelta where
  constructor MkProgramDelta
  program : DeclPath
  delta : Delta

||| Every program that changes what a stored relation reads has its delta.
public export
record BoundedDeltaPlan where
  constructor MkBoundedDeltaPlan
  perProgram : List ProgramDelta

public export
record StoredPlan where
  constructor MkStoredPlan
  ||| The derived relation's node in the description.
  at : JsonPath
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
  Maintain : (rel : QualName) -> (at : JsonPath) -> MultiplicityRep -> Delta -> MaintenanceAction
  ||| Check a denial constraint on the delta of its violation query (the shape and its delta): the consolidated rows
  ||| of positive weight are none. Only an incremental check is one; any other is refused.
  CheckDenial : (constraint : DeclPath) -> (at : JsonPath) -> OpShape -> Delta -> MaintenanceAction

||| One statement of a stored relation's kernel, each taking its rows in key order (so two writers of one relation
||| never wait on each other both ways).
public export
data KernelStatement : Type where
  ||| Keyed: delete the keys whose consolidated delta only removes a row.
  DeleteRemoved : KernelStatement
  ||| Keyed: update the keys whose consolidated delta removes one row and adds another (an unchanged row cancels).
  UpdateChanged : KernelStatement
  ||| Keyed: insert the keys whose consolidated delta only adds a row.
  InsertAdded : KernelStatement
  ||| Counted (group or multiplicity): add each row's weight to its count, under the row's lock.
  AddWeights : KernelStatement
  ||| Counted: delete the updated rows whose count reached zero, rechecked.
  DropZeros : KernelStatement
  ||| Counted: insert the positive rows no update reached, adding to a concurrent first inserter on conflict.
  InsertNew : KernelStatement

||| A stored relation's kernel, by its representation, in order.
export
kernelOf : MultiplicityRep -> NonEmpty KernelStatement
kernelOf Keyed = MkNonEmpty DeleteRemoved [UpdateChanged, InsertAdded]
kernelOf GroupCount = MkNonEmpty AddWeights [DropZeros, InsertNew]
kernelOf Multiplicity = MkNonEmpty AddWeights [DropZeros, InsertNew]

||| The node of the description an action serves.
export
actionAt : MaintenanceAction -> JsonPath
actionAt (Maintain _ at _ _) = at
actionAt (CheckDenial _ at _ _) = at

public export
MaintenancePlan : Type
MaintenancePlan = List MaintenanceAction

||| Why a checked constraint cannot be checked in a write program: its violation query has no incremental form there.
||| A compile refusal at the constraint's node, never a whole-query check.
public export
data CheckFault : Type where
  CheckNotIncremental : NonEmpty Gap -> CheckFault

public export
record CheckRefusal where
  constructor MkCheckRefusal
  constraint : DeclPath
  at : JsonPath
  program : DeclPath
  fault : CheckFault

||| The decisions without their proofs: `Analysis.Storage` gives each its proof, from the schema and the logical IR.
public export
record Decisions where
  constructor MkDecisions
  decisions : List (QualName, Storage)
  maintenance : List (DeclPath, MaintenancePlan)
  refusals : List CheckRefusal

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
  -- An aggregate over no group is one row in every state, its count 0 on no input: it never leaves.
  Aggregate _ [] _ _ => Keyed
  -- A grouped one keeps each group's row count wherever some program may empty a group.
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

||| How each decided derived relation is read, by name.
Resolved : Type
Resolved = TotalMap QualName ReadAs

||| A definition with every derived relation it reads resolved: stored ones as tables, computed ones inlined, elided
||| equal ones as the relation they equal; a base relation stays a table. Every resolved definition is itself
||| resolved, and inlining moves only the inlined ids, so one pass over the definition's own leaves resolves it. A
||| derived relation read before its own decision is the engine's bug (dependencies come first).
resolve : List QualName -> Resolved -> OpShape -> Either Ice OpShape
resolve derived done shape = resolveLeaves (tableLeaves shape) shape
  where
    resolveLeaves : List TableLeaf -> OpShape -> Either Ice OpShape
    resolveLeaves [] s = Right s
    resolveLeaves (l :: ls) s = case lookupMap l.rel done of
      Found (AsDefinition outs definition) => resolveLeaves ls (inlineAt s l.nid outs definition)
      Found (AsTable other keys) =>
        if other == l.rel then resolveLeaves ls s else resolveLeaves ls (retarget l.nid (Table other keys) s)
      Missing =>
        if elem l.rel derived
          then Left (MkIce InAnalysisStorage (Disagreed StorageUndecided (SubjectRelation l.rel)))
          else resolveLeaves ls s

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
    Incremental d => case maintainable rep shape ps of
      AllBounded rest => AllBounded (MkProgramDelta p.path d :: rest)
      other => other

decideOne : StorageInput -> DerivedInput -> OpShape -> Storage
decideOne input d shape =
  case d.readers of
    ReadNowhere => Elided NothingReads
    ReadSomewhere => case d.identity of
      SameAs t => Elided (EqualsRelation t)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ItsOwn => case findFirst (\q => elem q input.imported) (map (.rel) (tableLeaves shape)) of
       Found q => Computed (ReadsImport q)
       Missing => case d.benefits shape of
         [] => Computed NoBenefit
         (b :: bs) =>
           let rep = repOf shape input.programs in
           case (rep, d.rowFit) of
             (Multiplicity, RowTooWide) => Computed RowTooWideForMultiplicity
             _ => case maintainable rep shape input.programs of
               Unbounded reason => Computed reason
               AllBounded deltas => Stored (MkStoredPlan d.at (MkNonEmpty b bs) rep d.keys (MkBoundedDeltaPlan deltas))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
      ItsOwn => case d.benefits shape of
        [] => Computed NoBenefit
        (b :: bs) =>
          let rep = repOf shape input.programs in
          case (rep, d.rowFit) of
            (Multiplicity, RowTooWide) => Computed RowTooWideForMultiplicity
            _ => case maintainable rep shape input.programs of
              Unbounded reason => Computed reason
              AllBounded deltas => Stored (MkStoredPlan d.at (MkNonEmpty b bs) rep d.keys (MkBoundedDeltaPlan deltas))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| How the definitions after a decision read the relation: its table, its definition inline, or, where it equals
||| another relation, however that one is read (a base relation's table, or a derived one's own reading, decided
||| before it).
readAsOf : Resolved -> DerivedInput -> OpShape -> Storage -> Either Ice ReadAs
readAsOf _ d _ (Stored _) = Right (AsTable d.name d.keys)
readAsOf _ d shape (Computed _) = Right (AsDefinition d.outputs shape)
readAsOf _ _ _ (Elided (EqualsRelation (EqualsBase rel keys))) = Right (AsTable rel keys)
readAsOf done d _ (Elided (EqualsRelation (EqualsDerived rel))) = case lookupMap rel done of
  Found readAs => Right readAs
  -- The relation it equals is decided first (`readsDerived` orders it before): absent is the engine's bug.
  Missing => Left (MkIce InAnalysisStorage (Disagreed StorageUndecided (SubjectRelation rel)))
readAsOf _ d shape (Elided _) = Right (AsDefinition d.outputs shape)

||| A program's effects after a stored relation's maintenance: the relations reading it see its delta's polarity.
withStored : QualName -> Storage -> ProgramInput -> ProgramInput
withStored rel (Stored plan) p = case findFirst (\x => x.program == p.path) plan.plan.perProgram of
  Found x =>
    let seen = effectOfPolarity (changePolarity x.delta.polarity) in
    { effects := MkEffects (insertMap rel seen p.effects.byRelation) } p
  -- The program changes nothing the stored relation reads: its maintenance changes nothing either.
  Missing => p
withStored _ _ p = p

------------------------------------------------------------------------------------------------------------------------
-- Dependencies first
------------------------------------------------------------------------------------------------------------------------

||| The derived relations a derived relation depends on: those its definition reads and the one it equals.
readsDerived : List QualName -> DerivedInput -> List QualName
readsDerived names d = filter (\n => elem n names) (identityOf d.identity ++ map (.rel) (tableLeaves d.definition))
  where
    identityOf : Identity -> List QualName
    identityOf (SameAs t) = [targetName t]
    identityOf ItsOwn = []

||| The derived relations ordered dependencies first. The checker admits only stratified definitions (`Stratified`), so
||| the graph is acyclic; a relation is taken once all it reads is taken, each round taking at least one, so the
||| relations' count bounds the rounds. Relations no round can take form a cycle the checker should have refused: the
||| engine's bug, never relations read as base tables.
ordered : List DerivedInput -> Either Ice (List DerivedInput)
ordered ds = rounds (length ds) [] ds
  where
    names : List QualName
    names = map (.name) ds

    ready : List QualName -> DerivedInput -> Bool
    ready taken d = all (\n => elem n taken) (filter (\n => not (n == d.name)) (readsDerived names d))

    cycle : List DerivedInput -> Ice
    cycle [] = MkIce InAnalysisStorage (FuelRanOut FuelDerivedDepth)
    cycle (s :: ss) =
      MkIce InAnalysisStorage (FuelRanOut (FuelCycle (MkNonEmpty (SubjectRelation s.name) (map (\d => SubjectRelation d.name) ss))))

    rounds : Nat -> List QualName -> List DerivedInput -> Either Ice (List DerivedInput)
    rounds _ _ [] = Right []
    rounds Z _ rest = Left (cycle rest)
    rounds (S k) taken rest =
      case partition (ready taken) rest of
        ([], stuck) => Left (cycle stuck)
        (now, later) => map (now ++) (rounds k (taken ++ map (.name) now) later)

------------------------------------------------------------------------------------------------------------------------
-- The whole catalogue
------------------------------------------------------------------------------------------------------------------------

record Progress where
  constructor MkProgress
  decided : List (QualName, Storage)
  resolved : Resolved
  programs : List ProgramInput

decideAll : List QualName -> StorageInput -> Progress -> List DerivedInput -> Either Ice Progress
decideAll _ _ acc [] = Right acc
decideAll derived input acc (d :: ds) = do
  shape <- resolve derived acc.resolved d.definition
  let storage = decideOne ({ programs := acc.programs } input) d shape
  readAs <- readAsOf acc.resolved d shape storage
  let acc' = MkProgress (acc.decided ++ [(d.name, storage)])
                        (insertMap d.name readAs acc.resolved)
                        (map (withStored d.name storage) acc.programs)
  decideAll derived input acc' ds

||| A program's maintenance actions: each stored relation it changes, dependencies first, then each denial constraint
||| whose violation it may add, read through the decisions.
maintenanceIn : List QualName -> StorageInput -> Progress -> ProgramInput
             -> Either Ice (MaintenancePlan, List CheckRefusal)
maintenanceIn derived input done p = do
  checks <- traverse checkAction input.constraints
  Right (concatMap maintainAction done.decided ++ concatMap fst checks, concatMap snd checks)
  where
    maintainAction : (QualName, Storage) -> MaintenancePlan
    maintainAction (rel, Stored plan) =
      concatMap (\x => if x.program == p.path then [Maintain rel plan.at plan.rep x.delta] else [])
                plan.plan.perProgram
    maintainAction _ = []

    -- The program as the decisions left it: with every stored relation's delta among its effects (each program is
    -- carried through every decision, so it is always found).
    effects : Either Ice Effects
    effects = case findFirst (\q => q.path == p.path) done.programs of
      Found q => Right q.effects
      Missing => Left (MkIce InAnalysisStorage (Missed (LookupDecl p.path)))

    refuse : ConstraintInput -> CheckFault -> Either Ice (MaintenancePlan, List CheckRefusal)
    refuse c fault = Right ([], [MkCheckRefusal c.path c.at p.path fault])

    checkAction : ConstraintInput -> Either Ice (MaintenancePlan, List CheckRefusal)
    checkAction c = do
      shape <- resolve derived done.resolved c.violation
      eff <- effects
      case violationDelta eff shape of
        ImpliedByPolarity => Right ([], [])
        CheckDelta s d => Right ([CheckDenial c.path c.at s d], [])
        CheckWhole _ gaps => refuse c (CheckNotIncremental gaps)

||| The storage of every derived relation and every write program's maintenance, over the decision's reading of the
||| schema and the logical IR.
export
decideOn : StorageInput -> Either Ice Decisions
decideOn input = do
  let derived = withEqualReaders (canonicalIdentities input.derived)
      names = map (.name) derived
  inOrder <- ordered derived
  done <- decideAll names input (MkProgress [] emptyMap input.programs) inOrder
  perProgram <- traverse (\p => map (\m => (p.path, m)) (maintenanceIn names input done p)) input.programs
  Right (MkDecisions done.decided (map (\x => (fst x, fst (snd x))) perProgram)
                    (concatMap (\x => snd (snd x)) perProgram))
