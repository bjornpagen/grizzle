||| Storage of derived relations: the compiler's decision, with its reasons (architecture section 2.13). The decision
||| itself is `Analysis.Storage.Decide`; this module reads its inputs off the logical IR and exports it.
|||
||| A derived relation `Analysis.Storage.Region` admits is a candidate for storage, decided by its
||| readers and their benefits; any other is computed on read, which equals its definition in every state, with the
||| construct that keeps it out named. A denial constraint is refused before this pass (Check.Schema) until its check
||| is read off the logical IR, since a constraint this pass does not check would be one no write checks.
module Grizzle.Analysis.Storage

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Schema
import Grizzle.Analysis.Entails
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Storage.Input
import Grizzle.Analysis.Storage.Region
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

||| A stored derived relation with the region its maintenance statements spell.
public export
record MaintainedRelation where
  constructor MkMaintainedRelation
  name : QualName
  heading : Heading
  keys : NonEmpty (NonEmpty Nat)
  region : Region heading
  plan : StoredPlan

public export
record StoragePlan where
  constructor MkStoragePlan
  decisions : List Decided
  maintenance : List (DeclPath, MaintenancePlan)
  maintained : List MaintainedRelation


||| A checked constraint no write can check within the bound, refused at its node.
refusalOf : CheckRefusal -> Refusal
refusalOf r = MkRefusal (InDescription r.at) (kindOf r.fault)
  where
    kindOf : CheckFault -> RefusalKind
    kindOf (CheckNotIncremental _) = ConstraintCheckNotIncremental r.constraint.declName r.program

||| Each decision with its proof, or the refusals of the constraints no write can check within the bound.
withProofs : List MaintainedRelation -> Decisions -> Outcome StoragePlan
withProofs maintained d = case d.refusals of
  (r :: rs) => Refused (MkNonEmpty (refusalOf r) (map refusalOf rs))
  [] => Done (MkStoragePlan (map (\x => MkDecided (fst x) (snd x) MkStorageOk) d.decisions) d.maintenance maintained)

------------------------------------------------------------------------------------------------------------------------
-- The inputs, read off the logical IR
------------------------------------------------------------------------------------------------------------------------

||| The positions of the named attributes of a heading; a name the heading lacks is the engine's bug (a write site
||| names only its relation's attributes), never an attribute left out of the effects.
positionsOf : Heading -> List String -> Either Ice (List Col)
positionsOf h names = traverse position names
  where
    position : String -> Either Ice Col
    position n = case findFirst (\a => attributeName (snd a) == n) (zip [0 .. length (attributes h)] (attributes h)) of
      Found (i, _) => Right i
      Missing => Left (MkIce ("a write sets " ++ n ++ ", which " ++ (relation h).name ++ " lacks"))

||| What one change does to its relation: inserts, deletes, or updates of the columns it sets.
siteEffects : List RelationIR -> WriteSite -> Either Ice (QualName, List WriteEffect)
siteEffects rels site = case site of
  InsertSite rel => Right (rel, [Inserts])
  InsertOrSelectSite rel _ => Right (rel, [Inserts])
  PutSite rel _ cols => map (\us => (rel, Inserts :: us)) (updates rel cols)
  UpdateSite rel cols _ => map (\us => (rel, us)) (updates rel cols)
  DeleteSite rel _ => Right (rel, [Deletes])
  where
    updates : QualName -> List String -> Either Ice (List WriteEffect)
    updates rel cols = case findFirst (\r => r.relName == rel) rels of
      Found r => map (\ps => case ps of { (c :: cs) => [Updates (MkNonEmpty c cs)]; [] => [] })
                     (positionsOf r.relHeading cols)
      Missing => Left (MkIce ("a write changes " ++ rel.name ++ ", which the catalogue lacks"))

effectsOf : List RelationIR -> WriteIR -> Either Ice Effects
effectsOf rels w = do
  sites <- traverse (siteEffects rels) (writeSites w)
  Right (MkEffects (foldl (\m, e => insertWithMap (\new, old => old ++ new) (fst e) (snd e) m) emptyMap sites))

programInputs : List RelationIR -> List LogicalProgram -> Either Ice (List ProgramInput)
programInputs rels ps = map concat (traverse one ps)
  where
    one : LogicalProgram -> Either Ice (List ProgramInput)
    one (WriteLogical w) = map (\e => [MkProgramInput (path w) e]) (effectsOf rels w)
    one _ = Right []

||| The relations a program reads.
programReads : LogicalProgram -> List QualName
programReads p = concatMap (\(MkSomeRel _ _ _ r) => relationsRead r) (programTerms p)

||| The relations a derived relation's definition reads.
definitionReads : RelationIR -> List QualName
definitionReads r = case relDefinition r of
  Intensional rel => relationsRead rel
  Extensional _ => []

||| A derived relation's readers, and what storing it buys them: a reader of a join recomputes the join on every read,
||| which a stored relation answers by its table (a single relation's selection is read off that relation's indexes).
readersOf : List RelationIR -> List LogicalProgram -> QualName -> Nat -> (Readers, List Benefit)
readersOf rels ps rel atoms =
  let programs = filter (\p => elem rel (programReads p)) ps
      byDefinitions = any (\r => elem rel (definitionReads r)) rels
      readers = if isNil programs && not byDefinitions then ReadNowhere else ReadSomewhere
  in (readers, if atoms >= 2 then map (\p => ReaderRecomputes (programPath p)) programs else [])

||| A derived relation `admit` accepts, as the decision reads it, and its region.
record Candidate where
  constructor MkCandidate
  input : DerivedInput
  maintained : StoredPlan -> MaintainedRelation

||| Each derived relation: a candidate, or computed with what `admit` refused.
candidateOf : List RelationIR -> List LogicalProgram -> List QualName -> RelationIR
           -> Either (QualName, Storage) Candidate
candidateOf rels ps base r = case relDefinition r of
  Extensional _ => Left (r.relName, Computed (NotAdmittedBy (AtomNotBase "a base relation")))
  Intensional rel => case admit base rel of
    NotAdmitted why => Left (r.relName, Computed (NotAdmittedBy why))
    Admitted region =>
      let (readers, benefits) = readersOf rels ps r.relName (length (neToList region.atoms))
          input = MkDerivedInput r.relName r.relAt (shapeOf region) (lineageOf region) r.relKeys RowFits readers ItsOwn
                                 (\_ => benefits)
      in Right (MkCandidate input (MkMaintainedRelation r.relName r.relHeading r.relKeys region))

||| The decisions and the stored relations' regions, over the logical IR's relations and programs.
export
decideOver : List RelationIR -> List LogicalProgram -> Either Ice (Decisions, List MaintainedRelation)
decideOver rels ps = do
  let base = map (.relName) (filter isBase rels)
      derived = filter (not . isBase) rels
      sorted = map (candidateOf rels ps base) derived
      outside = concatMap (either (\d => [d]) (const [])) sorted
      candidates = concatMap (either (const []) (\c => [c])) sorted
  programs <- programInputs rels ps
  d <- decideOn (MkStorageInput (map (.input) candidates) programs [])
  Right ({ decisions $= (++ outside) } d, concatMap (maintainedIn d.decisions) candidates)
  where
    isBase : RelationIR -> Bool
    isBase r = case relDefinition r of
      Extensional _ => True
      Intensional _ => False

    maintainedIn : List (QualName, Storage) -> Candidate -> List MaintainedRelation
    maintainedIn ds c = case findFirst (\x => fst x == c.input.name) ds of
      Found (_, Stored plan) => [c.maintained plan]
      _ => []

||| The storage of every derived relation and every write program's maintenance. An internal error of the decision is
||| the engine's, never the author's.
export
decideStorage : CheckedSchema -> ConstraintPlans -> LogicalSet -> Outcome StoragePlan
decideStorage _ _ logical = case decideOver (relationsIR logical) (logicalPrograms logical) of
  Left ice => Internal ice
  Right (d, maintained) => withProofs maintained d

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
