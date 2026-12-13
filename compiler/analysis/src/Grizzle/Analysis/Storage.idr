||| Storage of derived relations: the compiler's decision, with its reasons (architecture section 2.13). The decision
||| itself is `Analysis.Storage.Decide`; this module reads its inputs off the logical IR and exports it.
|||
||| First run (research/NEXT/E2E-SLICE.md, the stub rule): `decideStorage` decides no storage. Every derived relation
||| is `Computed`, which equals its definition in every state, so it states no fact it has not established; no write
||| maintains anything and no seek is demanded. A denial constraint is refused before this pass (Check.Schema) until
||| the real decision reads the logical IR, since a constraint this pass does not check would be one no write checks.
module Grizzle.Analysis.Storage

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Schema
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Index
import Grizzle.Logical.Build
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Seeks
import Grizzle.Analysis.Storage.Decide

%default total

||| Proof that `storage` is the decision for `name`: minted only here, from the schema and the logical IR by
||| `decideStorage`, never from inputs a caller assembles.
export
data StorageOk : QualName -> Storage -> Type where
  MkStorageOk : {0 rel : QualName} -> {0 decision : Storage} -> StorageOk rel decision

public export
record Decided where
  constructor MkDecided
  name : QualName
  storage : Storage
  0 ok : StorageOk name storage

public export
record StoragePlan where
  constructor MkStoragePlan
  decisions : List Decided
  maintenance : List (DeclPath, MaintenancePlan)


||| A checked constraint no write can check within the bound, refused at its node.
refusalOf : CheckRefusal -> Refusal
refusalOf r = MkRefusal (InDescription r.at) (kindOf r.fault)
  where
    kindOf : CheckFault -> RefusalKind
    kindOf (CheckScans rels) = case neFromList rels of
      HasElements some => ConstraintCheckScans r.constraint.declName r.program some
      EmptyList => ConstraintCheckNotIncremental r.constraint.declName r.program
    kindOf (CheckNotIncremental _) = ConstraintCheckNotIncremental r.constraint.declName r.program

||| Each decision with its proof, or the refusals of the constraints no write can check within the bound.
withProofs : Decisions -> Outcome StoragePlan
withProofs d = case d.refusals of
  (r :: rs) => Refused (MkNonEmpty (refusalOf r) (map refusalOf rs))
  [] => Done (MkStoragePlan (map (\x => MkDecided (fst x) (snd x) MkStorageOk) d.decisions) d.maintenance)

||| The storage of every derived relation and every write program's maintenance. First run: no decision is read off
||| the logical IR (`withProofs (decideOn (storageInput ...))` replaces this body with the real decision).
export
decideStorage : CheckedSchema -> ConstraintPlans -> LogicalSet -> Outcome StoragePlan
decideStorage _ _ logical =
  withProofs (MkDecisions (map (\r => (r.relName, Computed NotDecided)) (derivedRelations logical)) [] [])

------------------------------------------------------------------------------------------------------------------------
-- Readers
------------------------------------------------------------------------------------------------------------------------

export
storageOf : StoragePlan -> QualName -> Lookup Storage
storageOf plan rel = go plan.decisions
  where
    go : List Decided -> Lookup Storage
    go [] = Missing
    go (d :: ds) = if d.name == rel then Found d.storage else go ds

export
maintenanceOf : StoragePlan -> DeclPath -> MaintenancePlan
maintenanceOf plan path = go plan.maintenance
  where
    go : List (DeclPath, MaintenancePlan) -> MaintenancePlan
    go [] = []
    go ((p, m) :: ms) = if p == path then m else go ms

export
actionNeeds : MaintenanceAction -> List SeekNeed
actionNeeds (Maintain _ _ _ seeks) = seeks
actionNeeds (CheckDenial _ _ _ seeks) = seeks

||| Every seek the maintenance and the delta checks make, as the index planner's demands, each with the program it
||| serves; the planner owes each a cover. (A stored relation's own key is its table's primary key.)
export
storageNeeds : StoragePlan -> List SeekDemand
storageNeeds plan = concatMap (\m => map (demandOf (fst m)) (concatMap actionNeeds (snd m))) plan.maintenance
  where
    demandOf : DeclPath -> SeekNeed -> SeekDemand
    demandOf origin n = MkSeekDemand n.rel (map cast n.bound) (map cast n.ordered) (map cast n.returns) origin
