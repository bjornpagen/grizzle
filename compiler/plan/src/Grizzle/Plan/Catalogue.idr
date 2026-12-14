||| The plans of an installation's proved reads: every read program the access proofs hold, optimized
||| (Opt.Passes.optimizeProgram; Logical.Build hands every root already ordered as its result leaves the database, and
||| the optimizer drops the order of a root proved to hold at most one row), and planned (Plan.Rel.planRel) against the installation's one index plan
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
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Logical.Rel
import Grizzle.Logical.Expr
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
import Grizzle.Plan.Evidence
import Grizzle.Plan.WriteFacts
import Grizzle.Plan.Dml
import Grizzle.Opt.Rules.Region
import Grizzle.Check.Access
import Grizzle.Desc.Ast
import Grizzle.Analysis.Catalogue as AC

%default total

||| What the planner reads of the lowering: the catalogue's spelling (Logical.Build.baseRender), each read's statement
||| half for its claims, stamp and correlation rows, and each planned index's name (Ddl.Objects.indexName). A read's
||| parameters are the planner's own: it binds them $1, $2, ... in the read's parameter order (each field of a relation
||| parameter one array) and states that order as the read's params, so no lowering spells a parameter.
public export
record Spelling where
  constructor MkSpelling
  catalogue : CatalogRender
  statement : DeclPath -> StatementSpelling
  indexName : Index -> Outcome QualIdent
  ||| A declared constraint's name as the DDL spells it (Ddl.ConstraintName.constraintIdent), the name a refusal of
  ||| its violation carries.
  constraintIdent : DeclPath -> Outcome SqlIdent

||| One read planned: the program it plans (its path and the digest its proofs are indexed by), the proofs of every
||| principal serving it (Access.Endpoint's ProvedRead: each at that same reference, by its type), its statement and its
||| advice. Built by `planCatalogue` alone, read through its fields.
export
record PlannedRead (0 views : PolicyViews) (plan : IndexPlan) where
  constructor MkPlannedRead
  ref : ProgramRef
  ||| The read as it runs (optimized): its parameters, result type, cardinality and node, which its lowering spells
  ||| beside the statement, never re-derived from it.
  ir : ReadIR
  proved : NonEmpty (ReadProof views ref)
  statement : SelectStmt
  advice : Advice
  ||| The parameters the statement binds, in $n order.
  params : List StmtParam
  shape : ReadShape
  ||| Each relation occurrence of the chosen plan: its owner, its probe, its lock and its scan predicates.
  occurrences : List (Occurrence plan)

||| A write planned: the program (its reference, its IR) and the proofs of every principal serving it, and its
||| statements in Analysis.Catalogue's order, each its stage's typed evidence (Plan.Evidence.PlannedStmt). Built by the
||| planner alone.
export
record PlannedWrite (0 views : PolicyViews) (plan : IndexPlan) where
  constructor MkPlannedWrite
  ref : ProgramRef
  ir : WriteIR
  proved : NonEmpty (WriteProof views ref)
  statements : List (PlannedStmt plan)

export
writeRef : PlannedWrite v p -> ProgramRef
writeRef = (.ref)

export
writeIR : PlannedWrite v p -> WriteIR
writeIR = (.ir)

export
writeProofs : (w : PlannedWrite v p) -> NonEmpty (WriteProof v (writeRef w))
writeProofs w = w.proved

export
writeStatements : PlannedWrite v p -> List (PlannedStmt p)
writeStatements = (.statements)

export
readParams : PlannedRead v p -> List StmtParam
readParams = (.params)

export
readShape : PlannedRead v p -> ReadShape
readShape = (.shape)

export
readOccurrences : PlannedRead v p -> List (Occurrence p)
readOccurrences = (.occurrences)

export
readRef : PlannedRead v p -> ProgramRef
readRef = (.ref)

export
readIR : PlannedRead v p -> ReadIR
readIR = (.ir)

export
readProofs : (r : PlannedRead v p) -> NonEmpty (ReadProof v (readRef r))
readProofs r = r.proved

export
readStatement : PlannedRead v p -> SelectStmt
readStatement = (.statement)

export
readAdvice : PlannedRead v p -> Advice
readAdvice = (.advice)

||| Every proved read of an installation planned against its one index plan. Built by `planCatalogue` alone.
export
record PlannedCatalogue (ap : AccessProofs) where
  constructor MkPlannedCatalogue
  installationIndexes : IndexPlan
  ||| Each index of the plan with its name, spelled once (Spelling.indexName): the names every read's advice holds, the
  ||| ones the DDL creates.
  indexNames : List (Index, QualIdent)
  reads : List (PlannedRead (proofViews ap) installationIndexes)
  writes : List (PlannedWrite (proofViews ap) installationIndexes)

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
plannedReads : (pc : PlannedCatalogue ap) -> List (PlannedRead (proofViews ap) (catalogueIndexes pc))
plannedReads pc = pc.reads

||| Every planned write, in the catalogue's program order.
export
plannedWrites : (pc : PlannedCatalogue ap) -> List (PlannedWrite (proofViews ap) (catalogueIndexes pc))
plannedWrites pc = pc.writes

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

-- A read made ready to plan: optimized (its root as Logical.Build ordered it), its keyed reads, its node
-- and the proofs of every principal serving it.
record Ready (0 views : PolicyViews) where
  constructor MkReady
  ref : ProgramRef
  proved : NonEmpty (ReadProof views ref)
  ir : ReadIR
  at : JsonPath
  sizes : SizeEnv
  head : Heading
  term : Rel [] [] head
  demands : List SeekDemand

-- One proved read made ready: optimized (Opt.Passes), a flat unpaged root, its demands read off the term that runs
-- (so the installation's index plan serves exactly what runs). Its proofs are its own by their type.
ready : Dependencies -> CheckedSchema -> LogicalSet -> ProvedRead v -> Outcome (Ready v)
ready deps cs ls pr =
  andThen (optimizeProgram (declaredCallBounds cs) (relationsIR ls) (ReadLogical (provedReadIR pr))) $ \o =>
  case (optimizedProgram o, optimizedRelations o) of
    (ReadLogical ir@(MkReadIR path at _ _ _ (MkNestedPlan {h} root order NoChildren) Unpaged), r :: _) =>
      mapOutcome (\ds => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes r) h root ds)
        (demandsOfRel deps path at root)
    (ReadLogical (MkReadIR _ at _ _ _ (MkNestedPlan _ _ (Child _ _ _ _)) _), _) =>
      refuseAt at (NotImplemented "planning a nested read")
    (ReadLogical (MkReadIR _ at _ _ _ _ (Paged _)), _) => refuseAt at (NotImplemented "planning a paged read")
    _ => Internal (MkIce "Plan.Catalogue: the optimizer changed a read's kind or dropped its relation")

-- A read's parameters in $n order: each scalar parameter one, each field of a relation parameter one array.
stmtParamsOf : List ParamSpec -> List StmtParam
stmtParamsOf = concatMap (\p => case p of
  ScalarParam n t => [ScalarArg n t]
  RowsParam n h => map (RowsField n) h.attributes)

-- The $n of each binding, by its place in the read's parameters. A name the read does not bind is unreachable (the
-- statement's terms are the read's own); it is spelled as Logical.Build spells a name its catalogue lacks: a
-- variable no statement declares, which PostgreSQL refuses.
unbound : SqlExpr NotNull
unbound = EVar (spell (Variable 4294967295))

scalarAt : List StmtParam -> String -> SqlExpr NotNull
scalarAt ps n = go 0 ps
  where
    go : Nat -> List StmtParam -> SqlExpr NotNull
    go _ [] = unbound
    go k (ScalarArg m _ :: rest) = if m == n then EParam k else go (S k) rest
    go k (_ :: rest) = go (S k) rest

rowsAt : List StmtParam -> String -> Heading -> List1 (SqlExpr NotNull)
rowsAt ps n _ = case go 0 ps of
  (x :: xs) => x ::: xs
  [] => unbound ::: []
  where
    go : Nat -> List StmtParam -> List (SqlExpr NotNull)
    go _ [] = []
    go k (RowsField m _ :: rest) = if m == n then EParam k :: go (S k) rest else go (S k) rest
    go k (_ :: rest) = go (S k) rest

-- The plan's own element equal to an index, with its place: the probe's proof that the DDL creates what it seeks.
elemFor : (ix : Index) -> (xs : List Index) -> Lookup (y ** Elem y xs)
elemFor _ [] = Missing
elemFor ix (y :: ys) = if y == ix then Found (y ** Here) else mapLookup (\(z ** e) => (z ** There e)) (elemFor ix ys)

-- Every relation occurrence of a region's chosen plan, with its owner, probe and scan predicates; a fence's
-- occurrences are its chosen plan's.
occurrencesIn : (ixp : IndexPlan) -> List FencePlan -> RegionSql -> (fuel : Nat) -> JoinRegion -> JoinPlan
             -> Outcome (List (Occurrence ixp))
occurrencesIn ixp fps sql Z _ _ = Internal (MkIce "Plan.Catalogue: fences nested past their count")
occurrencesIn ixp fps sql (S fuel) region (Join _ _ _ o i) =
  andThen (occurrencesIn ixp fps sql (S fuel) region o) $ \a =>
  mapOutcome (a ++) (occurrencesIn ixp fps sql (S fuel) region i)
occurrencesIn ixp fps sql (S fuel) region (Scan r k) = case indexList r region.rels of
  Missing => Internal (MkIce "Plan.Catalogue: a scan of no relation of its region")
  Found rr => case indexList k (neToList rr.accesses) of
    Missing => Internal (MkIce "Plan.Catalogue: a scan by no access of its relation")
    Found acc => case rr.source of
      FencedRel f => case indexList f fps of
        Found fp => occurrencesIn ixp fps sql fuel fp.chosen.region fp.chosen.plan
        Missing => Internal (MkIce "Plan.Catalogue: a scan of an unplanned fence")
      TableRel occ rel spelled => case acc.method of
        IndexScan ix q _ => case elemFor ix ixp.indexes of
          Found (y ** member) => one occ (OwnRelation rel spelled) (IndexSeek y member q acc.shape)
          Missing => Internal (MkIce "Plan.Catalogue: a seek of an index outside the installation's plan")
        _ => Internal (MkIce "Plan.Catalogue: a table read by no index")
      ParamArrays occ _ => one occ StatementRows RowsScan
      DeltaRows occ _ => one occ StatementRows RowsScan
      ImportView occ v _ => one occ (Imported v) RowsScan
  where
    one : Bits32 -> Owner -> Probe ixp -> Outcome (List (Occurrence ixp))
    one occ owner probe = case scanPredicates fps sql region r of
      Right ps => Done [MkOccurrence occ owner probe Unlocked (map MkScanPredicate ps)]
      Left _ => Internal (MkIce "Plan.Catalogue: a scan predicate the statement does not spell")

-- The occurrences of a planned statement: its one problem's, or every arm's.
occurrencesOf : (ixp : IndexPlan) -> PlanEntry h -> Outcome (List (Occurrence ixp))
occurrencesOf ixp e = case e.node of
  OneProblem pp => occurrencesIn ixp pp.fences pp.sql (S (length pp.fences)) pp.top.region pp.top.plan
  UnionAllArms arms _ _ =>
    mapOutcome concat (gatherAll (\(_, pp) => occurrencesIn ixp pp.fences pp.sql (S (length pp.fences)) pp.top.region pp.top.plan)
                                 (forget arms))

-- One ready read planned against the installation's index plan with its own seeks there: its statement and advice
-- projected, its parameters bound $1.. by the planner, and the evidence of every occurrence of the chosen plan.
planReady : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> (rd : Ready v) -> Seeks ixp rd.demands
         -> Outcome (PlannedRead v ixp)
planReady names sp rd seeks =
  let path = rd.ref.path
      params = stmtParamsOf rd.ir.readParams
      statement = { stmtParam := \n, _ => scalarAt params n } (sp.statement path)
      inputs = MkPlanInputs path rd.demands (MkPlanned ixp seeks) (topSizes rd.sizes)
                 (MkSqlRender sp.catalogue statement) (nameAt names) (rowsAt params) 0 in
  andThen (planned rd.at (planRel inputs rd.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\(s, a) => MkPlannedRead rd.ref rd.ir rd.proved s a params Flat occs) (projected pr.entry)

-- Every read's demands, then the writes': the one demand list the installation's index plan is planned over, each
-- read's own seeks split off its front in order (Analysis.Index.splitSeeks).
allDemands : List (Ready v) -> List SeekDemand -> List SeekDemand
allDemands [] ws = ws
allDemands (rd :: rds) ws = rd.demands ++ allDemands rds ws

planAll : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> (rds : List (Ready v)) -> {ws : List SeekDemand}
       -> Seeks ixp (allDemands rds ws) -> Outcome (List (PlannedRead v ixp), Seeks ixp ws)
planAll _ _ [] ss = Done ([], ss)
planAll names sp (rd :: rds) ss =
  let (mine, rest) = splitSeeks {xs = rd.demands} ss in
  andThen (planReady names sp rd mine) (\p => mapOutcome (\(ps, left) => (p :: ps, left)) (planAll names sp rds rest))

-- ---------------------------------------------------------------------------------------------------------------
-- Writes

-- An insert's term: its input region with its head the columns the insert writes (its assignment's from-input
-- attributes, in the target's order), each read through the input region's head (Opt.Rules.Region.throughHead), so
-- the planned query yields exactly the INSERT's columns.
record InsertReady where
  constructor MkInsertReady
  change : Nat
  target : QualName
  head : Heading
  term : Rel [] [] head
  ||| The target key's columns, the order a batch's rows are inserted (and locked) in.
  keyColumns : List Nat
  demands : List SeekDemand
  fact : ChangeFact
  checks : List ResolvedInclusion

-- Every element found, or Missing.
everyFound : (a -> Lookup b) -> List a -> Lookup (List b)
everyFound _ [] = Found []
everyFound f (x :: xs) = case f x of
  Found y => mapLookup (y ::) (everyFound f xs)
  Missing => Missing

-- The assignment's terms where it writes every attribute from its input; Missing where an attribute is filled (a
-- computed or position attribute, which PostgreSQL generates) or kept.
writesEvery : Assignment ctx fs -> Lookup (Proj ctx fs)
writesEvery AssignNil = Found ProjNil
writesEvery (AssignFrom e rest) = mapLookup (ProjCons e) (writesEvery rest)
writesEvery (AssignFilled _) = Missing
writesEvery (AssignKept _) = Missing

-- A change made ready to plan as an insert of its input's rows, or its refusal: this slice plans an insert that
-- refuses a key conflict, of one match region (a relation parameter's rows, its parameters, or a join), unguarded.
insertReady : Dependencies -> CheckedSchema -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change -> Outcome InsertReady
insertReady deps cs at path i fact c = case (c.op, c.guards, c.input) of
  (InsertOp RefuseConflict, [], Join _ atoms sel proj sob _) =>
    let q = relRefName c.target in
    case writesEvery c.assignment of
      Missing => refuseAt at (NotImplemented "planning an insert into a relation with a generated attribute")
      Found p =>
        let region = mkJoin c.targetHeading atoms sel (substProj (throughHead atoms proj) p) sob
            MkNonEmpty key _ = relRefKeys c.target
            checks = filter (\inc => inc.child == q && immediate inc.enforcement) (resolvedInclusions cs) in
        -- a batch inserts its rows in its key's order, the order its row locks are taken in (Analysis.Catalogue's
        -- KeyOrder); one row needs none
        andThen (if fact.oneRow then Done region else keyOrdered c.targetHeading (neToList key) region) $ \term =>
        mapOutcome (\ds => MkInsertReady i q c.targetHeading term (neToList key) ds fact checks) (demandsOfRel deps path at term)
  (InsertOp FirstWriterWins, _, _) => refuseAt at (NotImplemented "planning a first-writer-wins insert")
  (InsertOp _, _ :: _, _) => refuseAt at (NotImplemented "planning a guarded insert")
  (InsertOp _, [], _) => refuseAt at (NotImplemented "planning an insert of a term other than one match region")
  (PutOp, _, _) => refuseAt at (NotImplemented "planning a put")
  (UpdateOp, _, _) => refuseAt at (NotImplemented "planning an update")
  (DeleteOp, _, _) => refuseAt at (NotImplemented "planning a delete")
  where
    keyOrdered : (h : Heading) -> List Nat -> Rel [] [] h -> Outcome (Rel [] [] h)
    keyOrdered h cols r = case everyFound (\c => case lookupColAt h c of
                                            ColFound t ix => Found (MkOrderKey (MkAnyExpr t (ECol (MkRowIx 0 Refl) ix)) Asc)
                                            ColMissing => Missing) cols of
      Found (k :: ks) => Done (mkOrderLimit ExactOrder r (MkOrderBy k ks) Unlimited)
      _ => Internal (MkIce "Plan.Catalogue: a key column past its relation's heading")
    immediate : InclusionEnforcement -> Bool
    immediate Immediate = True
    immediate AtCommit = False

-- A proved write made ready: its catalogue stages (this slice plans a write of changes alone: no split read, no
-- read-back, no commit-time probe) and each change an insert made ready.
record WriteReady (0 views : PolicyViews) where
  constructor MkWriteReady
  proved : ProvedWrite views
  inserts : List InsertReady

writeReady : Dependencies -> CheckedSchema -> AC.Catalogue -> ProvedWrite v -> Outcome (WriteReady v)
writeReady deps cs cat pw =
  let w = provedWriteIR pw in
  case writeStagesOf cat w.path of
    Missing => Internal (MkIce "Plan.Catalogue: a write the catalogue does not hold")
    Found st =>
      if st.splitReads > 0 then refuseAt w.at (NotImplemented "planning a write's split reads")
      else if st.readsBack then refuseAt w.at (NotImplemented "planning a write's read-back")
      else if st.commitProbes > 0 then refuseAt w.at (NotImplemented "planning a write's commit-time probes")
      else if length st.changes /= length (writeChanges w)
        then Internal (MkIce "Plan.Catalogue: a write's changes and its catalogue statements differ")
        else mapOutcome (MkWriteReady pw)
               (gatherAll (\(i, (f, c)) => insertReady deps cs w.at w.path i f c)
                          (zip [0 .. length st.changes] (zip st.changes (writeChanges w))))

insertDemands : List InsertReady -> List SeekDemand -> List SeekDemand
insertDemands [] ws = ws
insertDemands (ir :: irs) ws = ir.demands ++ insertDemands irs ws

writesDemands : List (WriteReady v) -> List SeekDemand -> List SeekDemand
writesDemands [] ws = ws
writesDemands (wr :: wrs) ws = insertDemands wr.inserts (writesDemands wrs ws)

-- The plan's own key index of a relation, with its place: a native foreign key's parent seek.
keyIndexIn : QualName -> (xs : List Index) -> Lookup (y ** Elem y xs)
keyIndexIn _ [] = Missing
keyIndexIn q (y :: ys) = if y.indexRel == q && isKey y.indexKind then Found (y ** Here)
                         else mapLookup (\(z ** e) => (z ** There e)) (keyIndexIn q ys)
  where
    isKey : IndexKind -> Bool
    isKey KeyIndex = True
    isKey (PlannedIndex _) = False

-- A native foreign key's evidence: its violation (its DDL name, its relation, its disclosure) and the parent's key
-- seek PostgreSQL's ri_FastPathCheck makes, FOR KEY SHARE.
nativeCheck : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> CheckedPolicies -> ResolvedInclusion
           -> Outcome (NativeCheck ixp)
nativeCheck names sp cp inc =
  andThen (sp.constraintIdent inc.path) $ \name =>
  case keyIndexIn inc.parent ixp.indexes of
    Missing => Internal (MkIce ("Plan.Catalogue: a foreign key onto " ++ inc.parent.name ++ " with no key index in the plan"))
    Found (ix ** member) =>
      Done (MkNativeCheck (MkViolation (constraintRefFor inc.path) name inc.child (disclosureOf cp inc.path))
              (MkOccurrence 0 (OwnRelation inc.parent (catTable sp.catalogue inc.parent))
                 (IndexSeek ix member (nameAt names ix member) KeySeek) KeyShare []))

-- One insert planned: its query planned against the installation's index plan with its own seeks, projected as
-- INSERT INTO <target> (<columns>) <query> (Plan.Dml), refusing a key conflict; its evidence the query's occurrences
-- and the native foreign keys PostgreSQL checks as it writes.
planInsert : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> CheckedPolicies -> SizeEnv -> WriteIR
          -> List StmtParam -> (ir : InsertReady) -> Seeks ixp ir.demands -> Outcome (PlannedStmt ixp)
planInsert names sp cp sz w params ir seeks =
  let statement = { stmtParam := \n, _ => scalarAt params n } (sp.statement w.path)
      inputs = MkPlanInputs w.path ir.demands (MkPlanned ixp seeks) (topSizes sz)
                 (MkSqlRender sp.catalogue statement) (nameAt names) (rowsAt params) 0 in
  andThen (planned w.at (planRel inputs ir.term)) $ \pr =>
  andThen (columnsOf ir.head.attributes) $ \cols =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (gatherAll (nativeCheck names sp cp) ir.checks) $ \checks =>
  case projectDml (DmlInsert (catTable sp.catalogue ir.target) pr.nextFree cols RefuseConflict NoRowsReturned) pr.entry of
    DmlFailed _ => Internal (MkIce "Plan.Catalogue: an insert's planned query does not project")
    DmlProjected stmt advice =>
      andThen (keyIdents ir.head ir.keyColumns) $ \keys =>
      Done (ChangeStmt ir.change (InsertRows (if ir.fact.oneRow then OneRowWritten else InKeyOrder keys) OnPrimaryKey NoReadBack)
              (MkStmt stmt advice params occs ir.fact.binds) checks)
  where
    keyIdents : Heading -> List Nat -> Outcome (List1 SqlIdent)
    keyIdents h ks = case everyFound (\k => mapLookup (\a => catAttribute sp.catalogue a.attributeName) (indexList k h.attributes)) ks of
      Found (k :: more) => Done (k ::: more)
      _ => Internal (MkIce "Plan.Catalogue: an insert's key past its heading")
    columnsOf : List Attribute -> Outcome (List1 SqlIdent)
    columnsOf [] = Internal (MkIce "Plan.Catalogue: an insert of no column")
    columnsOf (a :: as) = Done (catAttribute sp.catalogue a.attributeName ::: map (\b => catAttribute sp.catalogue b.attributeName) as)

planInserts : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> CheckedPolicies -> SizeEnv -> WriteIR
           -> List StmtParam -> (irs : List InsertReady) -> {ws : List SeekDemand}
           -> Seeks ixp (insertDemands irs ws) -> Outcome (List (PlannedStmt ixp), Seeks ixp ws)
planInserts _ _ _ _ _ _ [] ss = Done ([], ss)
planInserts names sp cp sz w params (ir :: irs) ss =
  let (mine, rest) = splitSeeks {xs = ir.demands} ss in
  andThen (planInsert names sp cp sz w params ir mine) $ \st =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planInserts names sp cp sz w params irs rest)

planWrites : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> CheckedPolicies -> SizeEnv
          -> (wrs : List (WriteReady v)) -> {ws : List SeekDemand}
          -> Seeks ixp (writesDemands wrs ws) -> Outcome (List (PlannedWrite v ixp))
planWrites _ _ _ _ [] _ = Done []
planWrites names sp cp sz (wr :: wrs) ss =
  let w = provedWriteIR wr.proved
      params = stmtParamsOf w.params in
  andThen (planInserts names sp cp sz w params wr.inserts ss) $ \(sts, rest) =>
  mapOutcome (MkPlannedWrite (provedWriteRef wr.proved) w (provedWriteProofs wr.proved) sts ::)
    (planWrites names sp cp sz wrs rest)

||| Every proved program of the catalogue planned, every refusal gathered: each read made ready (optimized) and each
||| write's statements made ready, then the installation's one index plan over the demands of exactly the terms that
||| run (the reads' ready terms, the writes' inserted queries, the writes' own target reads), then each read and each
||| write planned against it with the seeks that plan made for it.
export
planCatalogue : CheckedSchema -> CheckedPolicies -> LogicalSet -> (ap : AccessProofs) -> Spelling
             -> Outcome (PlannedCatalogue ap)
planCatalogue cs cp ls ap sp =
  andThen (dependenciesOf cs) $ \deps =>
  andThen (catalogueOf cs ls) $ \cat =>
  andThen (gatherAll (ready deps cs ls) (provedReads ap)) $ \rds =>
  andThen (gatherAll (writeReady deps cs cat) (provedWrites ap)) $ \wrs =>
  let ws = concatMap writeDemands (writes (logicalPrograms ls))
      sz = catalogueSizes (\_, _ => NoRowBound) (relationsIR ls) in
  andThen (planIndexes deps (allDemands rds (writesDemands wrs ws))) $ \(MkPlanned ixp seeks) =>
  andThen (namesOf sp.indexName ixp.indexes) $ \names =>
  andThen (planAll names sp rds seeks) $ \(reads, rest) =>
  mapOutcome (MkPlannedCatalogue ixp (namedList names ixp.indexes) reads) (planWrites names sp cp sz wrs rest)
  where
    -- The catalogue's writes, whose own target reads the index plan serves.
    writes : List LogicalProgram -> List WriteIR
    writes [] = []
    writes (WriteLogical w :: ps) = w :: writes ps
    writes (ReadLogical _ :: ps) = writes ps
