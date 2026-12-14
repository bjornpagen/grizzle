||| The plans of an installation's proved reads: every read program the access proofs hold, optimized
||| (Opt.Passes.optimizeProgram), ordered as its result leaves the database (its declared order, or the canonical
||| result order, every attribute ascending), and planned (Plan.Rel.planRel) against the installation's one index plan
||| (Analysis.Index.planIndexes over every program's demands, so a read seeks only an index the DDL creates), then
||| projected to its statement and its plan advice (Plan.Project.projectPlan).
|||
||| A planned read is indexed by the access proofs it was planned from and carries its principals' proofs, so no
||| statement leaves the planner for a program no proof covers, and none is paired with another catalogue's proofs.
||| What is the lowering's stays the lowering's: the catalogue's spelling, each statement's spelling of its columns,
||| parameters and claims, a relation parameter's arrays, and each index's name (Ddl's), all passed in `Spelling`.
|||
||| This slice plans a flat, unpaged read (one relation, no nested child); a nested or paged read and every
||| form Plan.Rel does not plan yet are refused NotImplemented at the program's node. A write's statements are its
||| lowering's (Plan.Dml).
module Grizzle.Plan.Catalogue

import Data.List
import Data.List1
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Check.Schema
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Opt.Passes
import Grizzle.Plan.Node
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Plan.Rel

%default total

||| What the planner reads of the lowering: the catalogue's spelling (Logical.Build.baseRender), each read's statement
||| half (its columns, parameters, claims and stamp as its installed function binds them), each relation parameter's
||| arrays as that function spells them for `unnest`, and each planned index's name (Ddl.Objects.indexName).
public export
record Spelling where
  constructor MkSpelling
  catalogue : CatalogRender
  statement : DeclPath -> StatementSpelling
  rowsArrays : DeclPath -> String -> Heading -> List1 (SqlExpr NotNull)
  indexName : Index -> Outcome QualIdent

||| One read planned: the program it plans (its path and the digest its proofs are indexed by), the proofs of every
||| principal serving it (each of that same reference: checked where it is built), its statement and its advice. Built
||| by `planCatalogue` alone, read through its fields.
export
record PlannedRead (0 views : PolicyViews) where
  constructor MkPlannedRead
  ref : ProgramRef
  ||| The read as it runs (optimized): its parameters, result type, cardinality and node, which its lowering spells
  ||| beside the statement, never re-derived from it.
  ir : ReadIR
  proved : NonEmpty (ProvedProgram views)
  statement : SelectStmt
  advice : Advice

export
readRef : PlannedRead v -> ProgramRef
readRef = (.ref)

export
readIR : PlannedRead v -> ReadIR
readIR = (.ir)

export
readProofs : PlannedRead v -> NonEmpty (ProvedProgram v)
readProofs = (.proved)

export
readStatement : PlannedRead v -> SelectStmt
readStatement = (.statement)

export
readAdvice : PlannedRead v -> Advice
readAdvice = (.advice)

||| Every proved read of an installation planned against its one index plan. Built by `planCatalogue` alone.
export
record PlannedCatalogue (ap : AccessProofs) where
  constructor MkPlannedCatalogue
  installationIndexes : IndexPlan
  ||| Each index of the plan with its name, spelled once (Spelling.indexName): the names every read's advice holds, the
  ||| ones the DDL creates.
  indexNames : List (Index, QualIdent)
  reads : List (PlannedRead (proofViews ap))

||| The installation's index plan: the indexes the DDL creates, the ones every planned read seeks.
export
catalogueIndexes : PlannedCatalogue ap -> IndexPlan
catalogueIndexes = installationIndexes

||| Each index of the plan with the one name its advice and its DDL spell.
export
catalogueIndexNames : PlannedCatalogue ap -> List (Index, QualIdent)
catalogueIndexNames = indexNames

||| Every planned read, in the catalogue's program order.
export
plannedReads : PlannedCatalogue ap -> List (PlannedRead (proofViews ap))
plannedReads = reads

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (MkNonEmpty (MkRefusal (InDescription p) k) [])

-- A planner's answer as the pipeline's: a form it does not plan yet is NotImplemented at the program's node, a term
-- the closure refuses keeps its refusals, and every other answer is the planner's own error (a malformed problem, a
-- missing seek, a plan that fails its validation, a projection fault): an internal compiler error naming it.
planned : JsonPath -> Either PlanRefusal a -> Outcome a
planned _ (Right x) = Done x
planned at (Left (FormNotPlanned what)) = refuseAt at (NotImplemented what)
planned _ (Left (TermRefused rs)) = Refused rs
planned _ (Left (TermBroken ice)) = Internal ice
planned at (Left RegionUnclosed) = refuseAt at (NotImplemented "planning a read whose selection admits no row")
planned _ (Left why) = Internal (MkIce ("Plan.Catalogue: the planner failed a read: " ++ describe why))
  where
    describe : PlanRefusal -> String
    describe (FenceUnbuilt _) = "a fence it could not build"
    describe (ProblemMalformed _) = "a malformed join problem"
    describe (RegionTooWide _ n) = "a region of " ++ show n ++ " relations"
    describe (NoCompletePlan _) = "no complete plan"
    describe (PlanInvalid _ _) = "a plan failing its validation"
    describe (FormNotPlanned w) = w
    describe RegionUnclosed = "an unclosed region"
    describe (SeekNotPlanned n) = "no planned seek for atom " ++ show n
    describe (IndexColumnOutside rel) = "an index column past " ++ rel.name ++ "'s heading"
    describe (TermRefused _) = "a refused term"
    describe (TermBroken ice) = ice.iceMessage

-- A term Logical.Sql refuses to spell is the author's (its refusals); every other fault is the planner's own error.
projected : PlanEntry h -> Outcome (SelectStmt, Advice)
projected e = case projectPlan e of
  Projected s a => Done (s, a)
  ProjectionFailed (TermRefused rs) => Refused rs
  ProjectionFailed (TermInternal ice) => Internal ice
  ProjectionFailed f => Internal (MkIce ("Plan.Catalogue: a selected plan does not project: " ++ fault f))
  where
    fault : ProjectionFault -> String
    fault (FenceNotPlanned n) = "fence " ++ show n ++ " not planned"
    fault (PredicateNotWritten n) = "predicate " ++ show n ++ " not written"
    fault (RelationNotInRegion n) = "relation " ++ show n ++ " not in its region"
    fault (AccessNotPlanned n) = "access " ++ show n ++ " not planned"
    fault (ColumnNotExposed c) = "column " ++ show c ++ " not exposed"
    fault NoOutputColumns = "no output column"
    fault (TermRefused _) = "a refused term"
    fault (TermInternal ice) = ice.iceMessage

-- The root a read's result leaves the database from: already ordered (a declared order or a take); proved to hold at
-- most one row (Analysis.Bounds.outerCap), which every order leaves as it is; or ordered by its result order
-- (Logical.Build.resultOrderBy), so every read of more than one row states its ORDER BY.
ordered : {h : Heading} -> SizeEnv -> ResultOrder -> Rel [] [] h -> Outcome (Rel [] [] h)
ordered _ _ r@(OrderLimit _ _ _ _ _) = Done r
ordered sz o r = case outerCap sz NoBindings r of
    ProvedCap n => if n <= 1 then Done r else byOrder
    NoCap => byOrder
  where
    byOrder : Outcome (Rel [] [] h)
    byOrder = mapOutcome (\ob => mkOrderLimit ExactOrder r ob Unlimited) (resultOrderBy h o)

-- The atom sizes of a read's top-level term: no let binding encloses it.
topSizes : SizeEnv -> AtomSizes
topSizes sz = MkAtomSizes (const (Unknown UnreadableView)) sz.callRows sz.relationRows

-- The installation's index names, each spelled once (Spelling.indexName, Ddl's), aligned with its plan's list, so
-- an index of the plan has its name by its place there (Analysis.Index.seekMember).
data IndexNames : List Index -> Type where
  NoNames : IndexNames []
  NameFirst : QualIdent -> IndexNames ixs -> IndexNames (ix :: ixs)

nameAt : IndexNames ixs -> (ix : Index) -> Elem ix ixs -> QualIdent
nameAt (NameFirst n _) _ Here = n
nameAt (NameFirst _ ns) ix (There p) = nameAt ns ix p

namesOf : (Index -> Outcome QualIdent) -> (ixs : List Index) -> Outcome (IndexNames ixs)
namesOf _ [] = Done NoNames
namesOf f (ix :: ixs) = andThen (f ix) (\n => mapOutcome (NameFirst n) (namesOf f ixs))

namedList : IndexNames ixs -> List Index -> List (Index, QualIdent)
namedList NoNames _ = []
namedList (NameFirst n ns) (ix :: ixs) = (ix, n) :: namedList ns ixs
namedList (NameFirst _ _) [] = []

-- A read made ready to plan: optimized, its root ordered as its result leaves the database, its keyed reads, its node
-- and the proofs of every principal serving it.
record Ready (0 views : PolicyViews) where
  constructor MkReady
  ref : ProgramRef
  proved : NonEmpty (ProvedProgram views)
  ir : ReadIR
  at : JsonPath
  sizes : SizeEnv
  head : Heading
  term : Rel [] [] head
  demands : List SeekDemand

-- One read made ready: optimized (Opt.Passes), a flat unpaged root ordered by its result order, its demands read off
-- the term that runs (so the installation's index plan serves exactly what runs). Every proof must be of this very
-- program (path and digest): a proof of another is the pipeline's error.
ready : Dependencies -> CheckedSchema -> LogicalSet -> (ap : AccessProofs) -> ReadIR -> Outcome (Ready (proofViews ap))
ready deps cs ls ap read = let prog = ReadLogical read in case provedFor ap (programPath prog) of
  NoSuchProgram => Internal (MkIce "Plan.Catalogue: a read the access proofs do not hold")
  ProvedFor [] => refuseAt (programAt prog) (NotImplemented "planning a read no principal serves")
  ProvedFor (p :: ps) =>
    if not (all (\q => q.ref.path == (refOf prog).path && q.ref.digest == (refOf prog).digest) (p :: ps))
      then Internal (MkIce "Plan.Catalogue: a read's proofs are of another program")
      else andThen (optimizeProgram (declaredCallBounds cs) (relationsIR ls) prog) $ \o =>
        case (optimizedProgram o, optimizedRelations o) of
          (ReadLogical ir@(MkReadIR path at _ _ _ (MkNestedPlan {h} root order NoChildren) Unpaged), r :: _) =>
            andThen (ordered (optimizedSizes r) order root) $ \term =>
            mapOutcome (\ds => MkReady (refOf prog) (MkNonEmpty p ps) ir at (optimizedSizes r) h term ds)
              (demandsOfRel deps path at term)
          (ReadLogical (MkReadIR _ at _ _ _ (MkNestedPlan _ _ (Child _ _ _ _)) _), _) =>
            refuseAt at (NotImplemented "planning a nested read")
          (ReadLogical (MkReadIR _ at _ _ _ _ (Paged _ _)), _) => refuseAt at (NotImplemented "planning a paged read")
          _ => Internal (MkIce "Plan.Catalogue: the optimizer changed a read's kind or dropped its relation")

-- One ready read planned against the installation's index plan with its own seeks there, its statement and advice
-- projected.
planReady : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> (rd : Ready v) -> Seeks ixp rd.demands
         -> Outcome (PlannedRead v)
planReady names sp rd seeks =
  let path = rd.ref.path
      inputs = MkPlanInputs path rd.demands (MkPlanned ixp seeks) (topSizes rd.sizes)
                 (MkSqlRender sp.catalogue (sp.statement path)) (nameAt names) (sp.rowsArrays path) 0 in
  andThen (planned rd.at (planRel inputs rd.term)) $ \pr =>
  mapOutcome (\(s, a) => MkPlannedRead rd.ref rd.ir rd.proved s a) (projected pr.entry)

-- Every read's demands, then the writes': the one demand list the installation's index plan is planned over, each
-- read's own seeks split off its front in order (Analysis.Index.splitSeeks).
allDemands : List (Ready v) -> List SeekDemand -> List SeekDemand
allDemands [] ws = ws
allDemands (rd :: rds) ws = rd.demands ++ allDemands rds ws

planAll : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> (rds : List (Ready v)) -> {ws : List SeekDemand}
       -> Seeks ixp (allDemands rds ws) -> Outcome (List (PlannedRead v))
planAll _ _ [] _ = Done []
planAll names sp (rd :: rds) ss =
  let (mine, rest) = splitSeeks {xs = rd.demands} ss in
  andThen (planReady names sp rd mine) (\p => mapOutcome (p ::) (planAll names sp rds rest))

||| Every proved read of the catalogue planned, every refusal gathered: each read made ready (optimized, ordered), then
||| the installation's one index plan over the demands of exactly the terms that run (the reads' ready terms, the
||| writes' own target reads), then each read planned against it with the seeks that plan made for it.
export
planCatalogue : CheckedSchema -> LogicalSet -> (ap : AccessProofs) -> Spelling -> Outcome (PlannedCatalogue ap)
planCatalogue cs ls ap sp =
  andThen (dependenciesOf cs) $ \deps =>
  andThen (gatherAll (ready deps cs ls ap) (reads (logicalPrograms ls))) $ \rds =>
  let ws = concatMap writeDemands (writes (logicalPrograms ls)) in
  andThen (planIndexes deps (allDemands rds ws)) $ \(MkPlanned ixp seeks) =>
  andThen (namesOf sp.indexName ixp.indexes) $ \names =>
  mapOutcome (MkPlannedCatalogue ixp (namedList names ixp.indexes)) (planAll names sp rds seeks)
  where
    -- The catalogue's reads (a write is planned by its lowering, Plan.Dml).
    reads : List LogicalProgram -> List ReadIR
    reads [] = []
    reads (ReadLogical r :: ps) = r :: reads ps
    reads (WriteLogical _ :: ps) = reads ps
    writes : List LogicalProgram -> List WriteIR
    writes [] = []
    writes (WriteLogical w :: ps) = w :: writes ps
    writes (ReadLogical _ :: ps) = writes ps
