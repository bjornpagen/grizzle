||| The plans of an installation's proved reads: every read program the access proofs hold, optimized
||| (Opt.Passes.optimizeRead; Logical.Build hands every root already ordered as its result leaves the database, and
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
||| form Plan.Rel does not plan yet are refused NotImplemented at the program's node. A guarded write's decision
||| precedes its changes under the program's own proved lock plan.
module Grizzle.Plan.Catalogue

import Decidable.Equality
import Data.List
import Data.Vect
import Data.List1
import Data.Fin
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Logical.Rel
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Check.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Logical.Scan
import Grizzle.Check.Schema
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Access.ReadWrite
import Grizzle.Access.Endpoint
import Grizzle.Opt.Passes
import Grizzle.Plan.Node
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Plan.Rel
import Grizzle.Plan.Statement
import Grizzle.Sql.PlPgSql
import Grizzle.Plan.WriteFacts
import Grizzle.Plan.Dml
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Existence
import Grizzle.Opt.Rewrite
import Grizzle.Logical.Tuple
import Grizzle.Check.Schema.Computed
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.SetWiseCheck
import Grizzle.Logical.Definitions
import Grizzle.Desc.Ast
import Grizzle.Analysis.Catalogue as AC
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Scalar.Registry

%default total

||| What the planner reads of the lowering: the catalogue's spelling (Logical.Build.baseRender), each read's statement
||| half for its claims, stamp and correlation rows, and each planned index's name (Ddl.Objects.indexName). A read's
||| parameters are the planner's own: it binds them $1, $2, ... in the read's parameter order (each field of a relation
||| parameter one array) and states that order as the read's params, so no lowering spells a parameter.
public export
record Spelling where
  constructor MkSpelling
  catalogue : CatalogRender
  ||| A statement's half, by the claims side its program reads: a read's ReaderClaims, a write function's WriterClaims.
  statement : {0 a : Nat} -> ClaimSide -> StatementSpelling a
  indexName : Index -> Outcome QualIdent
  ||| A declared constraint's name as the DDL spells it (Ddl.ConstraintName.constraintIdent), the name a refusal of
  ||| its violation carries.
  constraintIdent : ConstraintRef -> Outcome SqlIdent
  ||| A computed attribute's check of a given value, by its relation and attribute
  ||| (Ddl.ConstraintName.computedCheckIdent): the name a write raises 23514 under.
  computedCheckIdent : QualName -> UserName -> Outcome SqlIdent

||| A child statement's leading column: the 1-based ordinal of the parent row (in the order its parent rows are sent,
||| Logical.Rel's RowsOfParent) each child row belongs to, int8 (`unnest(...) WITH ORDINALITY`). The runtime groups the
||| child's rows by it and strips it.
export
nestOrdinal : SqlIdent
nestOrdinal = spell (Fixed NestOrdinal)

||| One child of a nested read planned as its own statement, driven by its parent's rows: its name and cardinality (the
||| OutChild's), the parent's result columns it reads (`parent`, in heading order) and their positions in the parent's
||| result heading (the read's root heading for a child, its parent child's `chosenHead` for a grandchild), its
||| parameters (the read's own, then a `ParentField` per `parent` column), its printed statement (leading
||| `nestOrdinal`, then `chosenHead`'s columns, ordered by the ordinal then the child's result order), its occurrences
||| and its chosen plan, and its own children, each driven by this child's rows. Public, so a lowering recurses on
||| `children` structurally.
public export
record PlannedChild (plan : IndexPlan) where
  constructor MkPlannedChild
  name : String
  card : Cardinality
  parent : Heading
  parentPositions : List Nat
  params : List StmtParam
  printed : PrintedSelect (length params)
  occurrences : List (Occurrence plan)
  chosenHead : Heading
  chosen : PlanEntry plan chosenHead
  children : List (PlannedChild plan)

||| One read planned: the program it plans (its path and the digest its proofs are indexed by), the proofs of every
||| principal serving it (Access.Endpoint's ProvedRead: each at that same reference, by its type), its statement and its
||| advice. Built by `planCatalogue` alone, read through its fields.
||| A keyset page's statement after an anchor: its parameters (the read's, then the page's rows, then each part of the
||| anchor), its statement printed with its advice (Plan.Dml.PrintedSelect, B10), its occurrences and its chosen plan,
||| as the first page's are in PlannedRead.
export
record AfterAnchorStmt (plan : IndexPlan) where
  constructor MkAfterAnchorStmt
  params : List StmtParam
  printed : PrintedSelect (length params)
  occurrences : List (Occurrence plan)
  chosenHead : Heading
  chosen : PlanEntry plan chosenHead

||| How a read is paged: not at all, its one statement its whole result; or by keyset, its statement the first page
||| (its read's parameters, then the page's rows) and `after` the page past an anchor, over its cursor: the result's
||| columns the page's order reads, in that order, each anchor part one of them.
public export
data PlannedPage : IndexPlan -> Type where
  NoPage : PlannedPage plan
  KeysetPage : (after : AfterAnchorStmt plan) -> (cursor : List1 Attribute) -> PlannedPage plan

export
record PlannedRead (0 views : PolicyViews) (plan : IndexPlan) where
  constructor MkPlannedRead
  ref : ProgramRef
  ||| The read as it runs (optimized): its parameters, result type, cardinality and node, which its lowering spells
  ||| beside the statement, never re-derived from it.
  ir : ReadIR
  proved : NonEmpty (ReadProof views ref)
  ||| The parameters the statement binds, in $n order.
  params : List StmtParam
  statement : SelectStmt (length params)
  advice : Advice
  ||| That its advice is its plan's (Plan.Dml.projectSelect printed both; B10).
  0 advised : PlanAdvised (StmtSelect statement) advice
  page : PlannedPage plan
  ||| Each relation occurrence of the chosen plan: its owner, its probe, its lock and its scan predicates.
  occurrences : List (Occurrence plan)
  ||| The chosen plan itself, over the read's result heading: every problem's join plan, its sort and its bound, so a
  ||| read's plan is held by what it is (a plan contract), never re-derived from its printed statement.
  chosenHead : Heading
  chosen : PlanEntry plan chosenHead
  ||| Each child of a nested read, planned as its own statement over this read's rows (none for a flat read).
  children : List (PlannedChild plan)

-- A late lock would move a split read across its declared lock point.
lockedAtEntry : RobustPlan cat -> ProgramIx cat dp -> AC.RelRef -> Bool
lockedAtEntry rp ix src =
  lockPointOf rp ix == 0 && any (\t => takeGroup t == WholeRelation src) (lockTakes rp ix)

data Decision : IndexPlan -> RobustPlan cat -> ProgramIx cat dp -> Nat -> Type where
  Direct : Decision p rp ix ar
  Require : (source : AC.RelRef) -> (0 underLock : lockedAtEntry rp ix source = True)
         -> Violation -> Stmt p ar -> Decision p rp ix ar

||| A write's read-back planned: a read of the state after its changes, run in the write's transaction after its call
||| (Lower.Program appends its statement to the write's one pipeline, before COMMIT), so it reads the write's rows. Its
||| parameters are the call's own, in $n order, and it reads under the reader's claims, as any read does.
public export
record PlannedReadBack (plan : IndexPlan) where
  constructor MkPlannedReadBack
  name : UserName
  head : Heading
  params : List StmtParam
  statement : SelectStmt (length params)
  advice : Advice
  ||| That its advice is its plan's (Plan.Dml.projectSelect printed both; B10).
  0 advised : PlanAdvised (StmtSelect statement) advice
  ||| Each relation occurrence of the chosen plan.
  occurrences : List (Occurrence plan)

||| A write planned: the program (its reference, its IR), its position in the installation's catalogue (the index its lock
||| statement is proved for), the proofs of every principal serving it, the parameters every statement of it binds (one
||| list, in $n order), its body's statements in Analysis.Catalogue's order, each its part's typed facts
||| (Plan.Statement.PlannedStmt), and its commit-time probes. Built by the planner alone.
export
record PlannedWrite (0 views : PolicyViews) (plan : IndexPlan) (cat : AC.Catalogue) (rp : RobustPlan cat) where
  constructor MkPlannedWrite
  ref : ProgramRef
  ir : WriteIR
  ix : ProgramIx cat ref.path
  proved : NonEmpty (WriteProof views ref)
  params : List StmtParam
  decision : Decision plan rp ix (length params)
  ||| The stored rows each split change writes from, in change order.
  splitReads : List (SplitRead plan (length params))
  statements : List (PlannedStmt plan (length params))
  probes : List (PlannedProbe plan (length params))
  ||| Its read-backs, in the program's order, each run after the call.
  readBacks : List (PlannedReadBack plan)

export
writeRef : PlannedWrite v p c rp -> ProgramRef
writeRef = (.ref)

export
writeIR : PlannedWrite v p c rp -> WriteIR
writeIR = (.ir)

export
writeProofs : (w : PlannedWrite v p c rp) -> NonEmpty (WriteProof v (writeRef w))
writeProofs w = w.proved

||| The parameters every statement of the write binds, in $n order.
export
writeParams : PlannedWrite v p c rp -> List StmtParam
writeParams = (.params)

export
writeStatements : (w : PlannedWrite v p c rp) -> List (PlannedStmt p (length (writeParams w)))
writeStatements w = case w.decision of
  Direct => w.statements
  Require _ _ v s => GuardBeforeEffects v s :: w.statements

||| The write's split reads, in change order (each `SplitColumn n` parameter names the n-th).
export
writeSplitReads : (w : PlannedWrite v p c rp) -> List (SplitRead p (length (writeParams w)))
writeSplitReads w = w.splitReads

||| The write's commit-time probes, run after its body.
export
writeProbes : (w : PlannedWrite v p c rp) -> List (PlannedProbe p (length (writeParams w)))
writeProbes = (.probes)

||| The write's read-backs, in the program's order.
export
writeReadBacks : PlannedWrite v p c rp -> List (PlannedReadBack p)
writeReadBacks = (.readBacks)

||| The write's program in the installation's catalogue, the index its lock statement is proved for.
export
writeProgramIx : (w : PlannedWrite v p c rp) -> ProgramIx c (writeRef w).path
writeProgramIx w = w.ix

export
readParams : PlannedRead v p -> List StmtParam
readParams r = r.params

export
readPage : PlannedRead v p -> PlannedPage p
readPage = (.page)

||| An after-anchor statement's parts, read through its fields.
export
afterParams : AfterAnchorStmt p -> List StmtParam
afterParams = (.params)

export
afterStatement : (a : AfterAnchorStmt p) -> SelectStmt (length (afterParams a))
afterStatement a = a.printed.statement

export
afterAdvice : AfterAnchorStmt p -> Advice
afterAdvice a = a.printed.advice

export
afterHead : AfterAnchorStmt p -> Heading
afterHead = (.chosenHead)

export
afterPlan : (a : AfterAnchorStmt p) -> PlanEntry p (afterHead a)
afterPlan a = a.chosen

export
readOccurrences : PlannedRead v p -> List (Occurrence p)
readOccurrences = (.occurrences)

||| The read's result heading, as its chosen plan delivers it.
export
readHead : PlannedRead v p -> Heading
readHead = (.chosenHead)

||| The read's chosen plan.
export
readPlan : (r : PlannedRead v p) -> PlanEntry p (readHead r)
readPlan r = r.chosen

||| A nested read's children, each its own statement over the read's rows (none for a flat read).
export
readChildren : PlannedRead v p -> List (PlannedChild p)
readChildren = (.children)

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
readStatement : (r : PlannedRead v p) -> SelectStmt (length (readParams r))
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
  indexNames : IndexNames installationIndexes.indexes
  reads : List (PlannedRead (proofViews ap) installationIndexes)
  ||| The installation's catalogue (Analysis.Catalogue.catalogueOf) and its lock plan (Analysis.Robust.planLocks), built
  ||| once here: every lowering reads them, none derives them again.
  catalogue : AC.Catalogue
  robust : RobustPlan catalogue
  writes : List (PlannedWrite (proofViews ap) installationIndexes catalogue robust)

||| The installation's index plan: the indexes the DDL creates, the ones every planned read seeks.
export
catalogueIndexes : PlannedCatalogue ap -> IndexPlan
catalogueIndexes = installationIndexes

||| Each index of the plan with the one name its advice and its DDL spell.
export
catalogueIndexNames : (pc : PlannedCatalogue ap) -> IndexNames (catalogueIndexes pc).indexes
catalogueIndexNames pc = pc.indexNames

||| Every planned read, in the catalogue's program order.
export
plannedReads : (pc : PlannedCatalogue ap) -> List (PlannedRead (proofViews ap) (catalogueIndexes pc))
plannedReads pc = pc.reads

||| The installation's catalogue, as the planner built it.
export
plannedCatalogueOf : PlannedCatalogue ap -> AC.Catalogue
plannedCatalogueOf = (.catalogue)

||| The installation's lock plan over that catalogue.
export
plannedRobust : (pc : PlannedCatalogue ap) -> RobustPlan (plannedCatalogueOf pc)
plannedRobust pc = pc.robust

||| Every planned write, in the catalogue's program order.
export
plannedWrites : (pc : PlannedCatalogue ap) ->
  List (PlannedWrite (proofViews ap) (catalogueIndexes pc) (plannedCatalogueOf pc) (plannedRobust pc))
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
planned at (Left RegionUnclosed) = refuseAt at (NotImplemented PlanUnclosedSelection)
planned at (Left _) = Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))

-- A term Logical.Sql refuses to spell is the author's (its refusals); every other fault is the planner's own error.
projected : {0 ar : Nat} -> StatementSpelling ar -> SelectShape ar -> PlanEntry ip h -> Outcome (PrintedSelect ar)
projected st shape e = case projectSelect st shape e of
  Right p => Done p
  Left (TermRefused rs) => Refused rs
  Left (TermInternal ice) => Internal ice
  Left _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting WholeInstallation))

-- The atom sizes of a read's outermost term: no let binding encloses it.
topSizes : SizeEnv -> AtomSizes
topSizes sz = MkAtomSizes (const (Unknown UnreadableView)) sz.callRows sz.relationRows

-- A read made ready to plan: optimized (its root as Logical.Build ordered it), its keyed reads, its node
-- and the proofs of every principal serving it.
-- How a ready read is planned: as one statement, its whole result, or as a keyset page's two.
data ReadPaging = WholeRead | KeysetRead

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
  paged : ReadPaging

-- One proved read made ready: optimized (Opt.Passes), a flat unpaged root, its demands read off the term that runs
-- (so the installation's index plan serves exactly what runs). Its proofs are its own by their type.
ready : Dependencies -> CheckedSchema -> LogicalSet -> ProvedRead v -> Outcome (Ready v)
ready deps cs ls pr =
  andThen (optimizeRead (declaredCallBounds cs) (map extentOf (relationsIR ls)) (provedReadIR pr)) $ \o =>
  case optimizedRead o of
    ir@(MkReadIR path at _ _ _ (MkNestedPlan {h} root order NoChildren) Unpaged _ scans) =>
      mapOutcome (\ds => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes o) h root ds WholeRead)
        (demandsOfRel deps scans path at root)
    ir@(MkReadIR path at _ _ _ (MkNestedPlan {h} root order NoChildren) (Paged PageKeyset) _ scans) =>
      mapOutcome (\ds => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes o) h root ds KeysetRead)
        (demandsOfRel deps scans path at root)
    MkReadIR _ at _ _ _ (MkNestedPlan _ _ (Child _ _ _ _)) _ _ _ => refuseAt at (NotImplemented PlanNestedRead)
    MkReadIR _ at _ _ _ _ (Paged PageBidirectional) _ _ => refuseAt at (NotImplemented PlanBidirectionalPage)
    MkReadIR _ at _ _ _ _ (Paged PagePositioned) _ _ => refuseAt at (NotImplemented PlanPositionedPage)

-- A read's parameters in $n order: each scalar parameter one, each field of a relation parameter one array.
stmtParamsOf : List ParamSpec -> List StmtParam
stmtParamsOf = concatMap (\p => case p of
  ScalarParam n t => [ScalarArg n t]
  RowsParam n h => map (RowsField n) h.attributes)

||| The rows split read n feeds its change: its columns (`SplitColumn n`), named by a rows name no author's parameter
||| can spell (`#` is no name character).
public export
data SplitRows = MkSplitRows Nat

export
Show SplitRows where
  show (MkSplitRows n) = "#split" ++ show n

-- The $n of each binding, by its position in the statement's parameters: a scalar parameter's one slot, of the type
-- its term states; a relation parameter's one array per field, exactly its heading's fields in its heading's order.
-- A name the statement does not bind, or binds at another type or heading, is an internal error: its terms are its
-- program's own, typed by the same check that made its parameters.
export
paramAt : (ps : List StmtParam) -> ParamKey -> (k : ParamKind) -> Outcome (ParamSql (length ps) k)
paramAt ps key (ParamScalar t) = mapOutcome EParam (go ps)
  where
    go : (qs : List StmtParam) -> Outcome (Fin (length qs))
    go [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go (ScalarArg m t' :: rest) =
      if ByName m == key
        then if t' == t then Done FZ else Internal (MkIce InPlanCatalogue (Mistyping (TermType (spellTy t) (spellTy t'))))
        else mapOutcome FS (go rest)
    go (_ :: rest) = mapOutcome FS (go rest)
paramAt ps _ (ParamPage pp) = mapOutcome EParam (go ps)
  where
    go : (qs : List StmtParam) -> Outcome (Fin (length qs))
    go [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go (PageArg pp' :: rest) = if pp' == pp then Done FZ else mapOutcome FS (go rest)
    go (_ :: rest) = mapOutcome FS (go rest)
paramAt ps key (ParamRows h) = case go ps of
  (f :: fs) => if map fst (f :: fs) == h.attributes
                 then Done (map (EParam . snd) (f ::: fs))
                 else Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings WholeInstallation)))
  [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
  where
    go : (qs : List StmtParam) -> List (Attribute, Fin (length qs))
    go [] = []
    go (RowsField m a :: rest) = if ByName m == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (SplitColumn r a :: rest) = if ByName (show (MkSplitRows r)) == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (ParentField a :: rest) = if ParentKey == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (_ :: rest) = map (map FS) (go rest)

-- A statement's spelling over its parameters: the program's claims and stamp (the lowering's), each parameter the
-- `$n` its position binds.
paramSpelling : Spelling -> ClaimSide -> (ps : List StmtParam) -> StatementSpelling (length ps)
paramSpelling sp side ps = { stmtParam := paramAt ps } (sp.statement side)

-- Every relation occurrence of a region's chosen plan, with its owner, probe and scan predicates; a fence's
-- occurrences are its chosen plan's, found by walking the fences before the region reading it, each move into a
-- shorter telescope. A seek's index is its scan's own element of the installation's index plan.
mutual
  occurrencesIn : {n, fv : Nat} -> (ixp : IndexPlan) -> Tele (FencePlan ixp) fv -> (region : JoinRegion ixp fv n) -> JoinPlan region
               -> Outcome (List (Occurrence ixp))
  occurrencesIn ixp env region (Join _ _ _ o i) =
    andThen (occurrencesIn ixp env region o) $ \a =>
    mapOutcome (a ++) (occurrencesIn ixp env region i)
  occurrencesIn ixp env region (Scan r k) =
    scanned (relAt region r).source (accessAt (relAt region r).accesses k)
    where
      one : OccId -> Owner -> Probe ixp -> Outcome (List (Occurrence ixp))
      one occ owner probe = Done [MkOccurrence occ owner probe Unlocked (map MkScanPredicate (scanPredicates region r))]
  
      -- A table is read by its own index seek, by its type.
      scanned : (source : RelSource fv) -> Access ixp n source -> Outcome (List (Occurrence ixp))
      scanned (FencedRel _ f) _ = fenceOccurrences ixp env f
      scanned (TableRel occ rel spelled) acc = case acc.scan of
        IndexScan ts => one occ (OwnRelation rel spelled) (IndexSeek ts.index ts.member ts.spelled ts.shape)
      scanned (ParamArrays occ _) _ = one occ StatementRows RowsScan
      scanned (DeltaRows occ _) _ = one occ StatementRows RowsScan
      scanned (BuiltinRows occ _) _ = one occ StatementRows RowsScan
      scanned (ImportView occ _ v _) _ = one occ (Imported v) RowsScan

  fenceOccurrences : {fv : Nat} -> (ixp : IndexPlan) -> Tele (FencePlan ixp) fv -> Fin fv -> Outcome (List (Occurrence ixp))
  fenceOccurrences {fv = Z} _ Lin f = absurd f
  fenceOccurrences {fv = S j} ixp (t :< fp) f = case peel f of
    LastOne => occurrencesIn ixp t fp.chosen.region fp.chosen.plan
    Earlier e => fenceOccurrences ixp t e

-- The occurrences of a planned statement: its one problem's (a grouped statement's inner one), every arm's, or none (a
-- statement reading no relation); a problem's are its join plan's, then its constant probes' (each its relation's own
-- key seek).
occurrencesOf : (ixp : IndexPlan) -> PlanEntry ixp h -> Outcome (List (Occurrence ixp))
occurrencesOf ixp e = case e.node of
  OneProblem pp => problemOccurrences pp
  UnionArms arms _ _ _ => mapOutcome concat (gatherAll (\(_, pp) => problemOccurrences pp) (forget arms))
  OneRow _ _ _ => Done []
  Grouped pp _ _ _ => problemOccurrences pp
  where
    probeOccurrence : ConstProbe ixp -> Occurrence ixp
    probeOccurrence p = MkOccurrence p.occurrence (OwnRelation p.relation p.table)
                          (IndexSeek p.seek.index p.seek.member p.seek.spelled p.seek.shape) Unlocked [MkScanPredicate p.pred.spell]
    problemOccurrences : ProblemPlan ixp h' -> Outcome (List (Occurrence ixp))
    problemOccurrences pp = mapOutcome (++ map probeOccurrence pp.top.region.probes) (occurrencesIn ixp pp.fences pp.top.region pp.top.plan)

-- A keyset page's cursor: the result columns its root region's wanted order reads (Analysis.Closure's, each key
-- the output column it orders by), in that order; the planner's anchor compares its parts with exactly these keys.
cursorOf : JsonPath -> (h : Heading) -> Rel [] [] h -> Outcome (List1 Attribute)
cursorOf at h r = andThen (decompose r) (\rs => case rs.regions of
  (e :: _) => case e.want of
    Wants ks => andThen (gatherAll (\k => case indexList (keyOutput k) h.attributes of
                                            Found a => Done a
                                            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectNode at)))) ks) (\as =>
      case as of
        (a :: rest) => Done (a ::: rest)
        [] => refuseAt at (NotImplemented PageOfAtMostOneRow))
    WantUnplanned _ => refuseAt at (NotImplemented PageOrderOfNoColumn)
  [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MRegion) WholeInstallation)))

||| One import's barrier views: its publisher, the publication it reads, each offered principal's view by the
||| principal's name, the publisher's index of the key the import binds, and that key's positions in the import.
public export
record ImportBarriers where
  constructor MkImportBarriers
  publisher : String
  publication : QualName
  views : TotalMap String QualIdent
  keyIndex : QualIdent
  key : List Bits32

||| Each imported relation's barrier views (Ddl.Published, one per principal its publication is offered to): its
||| publisher, and each offered principal's view by the principal's name. An installation importing nothing has none.
public export
record ImportViews where
  constructor MkImportViews
  consumer : String
  byRelation : TotalMap QualName ImportBarriers

||| No import.
export
noImports : String -> ImportViews
noImports root = MkImportViews root emptyMap

-- One ready read planned against the installation's index plan with its own seeks there: its statement and advice
-- projected, its parameters bound $1.. by the planner, and the facts of every occurrence of the chosen plan. A keyset
-- page is two statements: its first page (the read's parameters, then the page's rows) and its page after an anchor
-- (then each anchor part, the cursor's columns at their types), each planned so. A read of an import is planned once
-- per principal, each plan reading that principal's barrier views; any other read once for all its principals.
planReady : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> ImportViews -> (rd : Ready v) -> Seeks ixp rd.demands
         -> Outcome (List (PlannedRead v ixp))
planReady names sp iv rd seeks =
  case reads of
    [] => mapOutcome (\p => [p]) (planFor emptyMap rd.proved)
    _ :: _ => gatherAll (\p => andThen (viewsOf p) (\vs => planFor vs (neSingleton p))) (neToList rd.proved)
  where
    -- the imported relations the read reads (every principal's proof reads the one IR, so the first's touches)
    reads : List QualName
    reads = nub (concatMap (\t => case t of
              TouchRead q _ => case lookupMap q iv.byRelation of { Found _ => [q]; Missing => [] }
              _ => []) (readReport rd.proved.neHead).readTouches)
    -- each import the read reads, through this principal's barrier view: refused where its publication is not
    -- offered to the principal
    viewsOf : ReadProof v rd.ref -> Outcome (TotalMap QualName ImportTarget)
    viewsOf p =
      let u = (readPrincipal p).declName.name in
      mapOutcome mapFromList (gatherAll (\q => case lookupMap q iv.byRelation of
        Found b => case lookupMap u b.views of
          Found view => Done (q, MkImportTarget view b.keyIndex b.key)
          Missing => refuseAt rd.at (NotARecipient iv.consumer u b.publisher b.publication)
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))) reads)
    planOne : TotalMap QualName ImportTarget -> (ps : List StmtParam) -> PageStmt
           -> Outcome (PrintedSelect (length ps), List (Occurrence ixp), PlannedRel ixp rd.head)
    planOne imports ps page =
      let statement = paramSpelling sp ReaderClaims ps
          inputs = MkPlanInputs rd.ref.path rd.ir.readScans rd.demands seeks (topSizes rd.sizes) sp.catalogue (nameAt names) 0 page imports in
      andThen (planned rd.at (planRel inputs rd.term)) $ \pr =>
      andThen (occurrencesOf ixp pr.entry) $ \occs =>
      mapOutcome (\p => (p, occs, pr)) (projected statement AsPlanned pr.entry)
    planFor : TotalMap QualName ImportTarget -> NonEmpty (ReadProof v rd.ref) -> Outcome (PlannedRead v ixp)
    planFor imports proved =
      let base = stmtParamsOf rd.ir.readParams in
      case rd.paged of
        WholeRead =>
          mapOutcome (\(p, occs, pr) => MkPlannedRead rd.ref rd.ir proved base p.statement p.advice p.advised NoPage occs rd.head pr.entry [])
            (planOne imports base WholeResult)
        KeysetRead =>
          let first = base ++ [PageArg PageRows] in
          andThen (cursorOf rd.at rd.head rd.term) $ \cursor =>
          let after = first ++ zipWith (\j, a => PageArg (AnchorPart j a.attributeTy)) (natsBelow (length (forget cursor))) (forget cursor) in
          andThen (planOne imports first FirstPage) $ \(p, occs, pr) =>
          mapOutcome (\(p', occs', pr') =>
                        MkPlannedRead rd.ref rd.ir proved first p.statement p.advice p.advised
                          (KeysetPage (MkAfterAnchorStmt after p' occs' rd.head pr'.entry) cursor) occs rd.head pr.entry [])
            (planOne imports after AfterAnchor)

-- Every read's demands, then the writes': the one demand list the installation's index plan is planned over, each-- read's own seeks split off its front in order (Analysis.Index.splitSeeks).
allDemands : List (Ready v) -> List SeekDemand -> List SeekDemand
allDemands [] ws = ws
allDemands (rd :: rds) ws = rd.demands ++ allDemands rds ws

planAll : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> ImportViews -> (rds : List (Ready v)) -> {ws : List SeekDemand}
       -> Seeks ixp (allDemands rds ws) -> Outcome (List (PlannedRead v ixp), Seeks ixp ws)
planAll _ _ _ [] ss = Done ([], ss)
planAll names sp iv (rd :: rds) ss =
  let (mine, rest) = splitSeeks {xs = rd.demands} ss in
  andThen (planReady names sp iv rd mine) (\p => mapOutcome (\(ps, left) => (p ++ ps, left)) (planAll names sp iv rds rest))

-- A native foreign key PostgreSQL checks as an insert writes its child: the inclusion's declaration, its child and
-- parent, projected once from the catalogue's native Immediate inclusion out of the child.
export
record NativeFk where
  constructor MkNativeFk
  fkConstraint : ConstraintRef
  fkChild : QualName
  fkParent : QualName
  ||| Each (child, parent) position pair, in the constraint's order.
  fkPairs : List (Nat, Nat)
  fkParentHeading : Heading
  fkParentRef : RelRef fkParentHeading

-- The relation a write's target names: the IR names its relations until slice 5 carries their declarations, so a
-- target reaches the catalogue here, at Check.Catalogue's one name boundary (relationNamed).
relationAt : (cs : CheckedSchema) -> QualName -> Outcome (Decl (envOf cs) KRelation)
relationAt cs q = case relationNamed cs q of
  Found r => Done r
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))

-- The native foreign keys out of a relation, in declaration order: each native inclusion the check enforces
-- Immediate (on a key's index); one enforced AtCommit is a commit-time probe, and a set-wise one its own. A write's
-- target is its declaration, so no relation is without its foreign keys.
export
nativeFksOf : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List NativeFk
nativeFksOf cs r = concatMap native (inclusionsOut cs r)
  where
    native : CheckedInclusion cs -> List NativeFk
    native (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => [MkNativeFk (declaredRef cs (nativePath i)) (declName (envOf cs) (nativeChild i)) (declName (envOf cs) (nativeParent i))
                                 (map (\p => (childPos p, parentPos p)) (neToList (nativePairs i)))
                                 (heading (envOf cs) (nativeParent i)) (relRef cs (nativeParent i))]
      AtCommit => []
    native (SetWise _) = []

-- ---------------------------------------------------------------------------------------------------------------
-- Writes

-- Every element found, or Missing.
everyFound : (a -> Lookup b) -> List a -> Lookup (List b)
everyFound _ [] = Found []
everyFound f (x :: xs) = case f x of
  Found y => mapLookup (y ::) (everyFound f xs)
  Missing => Missing

-- Each attribute of `fs` by its name's term, typed at the attribute's type; Missing where a name has none.
projNamed : (fs : List Attribute) -> (AttrName -> Lookup (AnyExpr ctx)) -> Lookup (Proj ctx fs)
projNamed [] _ = Found ProjNil
projNamed (f :: fs) at = case at (attributeName f) of
  Found e => case asTyped (attributeTy f) e of
    IsTyped t => mapLookup (ProjCons t) (projNamed fs at)
    NotTyped _ => Missing
  Missing => Missing

-- What an insert's input gives for one attribute: its term, the term of a computed attribute the write checks, or
-- nothing (the database fills it, or a change other than an insert keeps it).
data Given : List Heading -> Type where
  Written : AnyExpr ctx -> Given ctx
  CheckedGiven : AnyExpr ctx -> Given ctx
  ||| The writing transaction's time, which the insert writes itself.
  TransactionNow : Given ctx
  NotGiven : Given ctx
  ||| A stamp the database fills from its clock's head, its source as the write states it.
  StampFilled : StampFill -> Given ctx

givenOf : (fs : List Attribute) -> Assignment ctx fs -> List (AttrName, Given ctx)
givenOf [] AssignNil = []
givenOf (f :: fs) (AssignFrom e rest) = (attributeName f, Written (MkAnyExpr (attributeTy f) e)) :: givenOf fs rest
givenOf (f :: fs) (AssignChecked e rest) = (attributeName f, CheckedGiven (MkAnyExpr (attributeTy f) e)) :: givenOf fs rest
givenOf (f :: fs) (AssignNow _ rest) = (attributeName f, TransactionNow) :: givenOf fs rest
givenOf (f :: fs) (AssignFilled rest) = (attributeName f, NotGiven) :: givenOf fs rest
givenOf (f :: fs) (AssignStamped fill rest) = (attributeName f, StampFilled fill) :: givenOf fs rest
givenOf (f :: fs) (AssignKept rest) = (attributeName f, NotGiven) :: givenOf fs rest

||| A computed column's term spelled over a statement's row, each stored column given by the caller
||| (Check.Schema.Computed.computedSqlOver).
record SpellOver where
  constructor MkSpellOver
  spellOver : {0 a : Nat} -> CatalogRender -> (SqlIdent -> SqlExpr a NotNull) -> Outcome (SqlExpr a NotNull)

-- A relation's computed attributes, each its term over the stored row (the catalogue's Computed role) and its spelling: none, the
-- stored row its whole heading, or the stored row's heading and each.
computedTerms : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> (th : Heading) -> (sh ** List (UserName, AnyExpr [sh], SpellOver))
computedTerms cs r th = case concatMap computedOf (neToList (columns cs r)) of
    [] => (th ** [])
    terms => (storedHeading (envOf cs) r ** terms)
  where
    computedOf : Column cs r -> List (UserName, AnyExpr [storedHeading (envOf cs) r], SpellOver)
    computedOf c = case columnRole cs c of
      Computed rt => [(columnName cs c, MkAnyExpr (columnType cs c) rt.term, MkSpellOver (\cat, col => computedSqlOver cat col rt))]
      _ => []

||| An insert's rows from its input row (row 0 of `[ih]`): the stored row it writes (each attribute the database does
||| not compute, its input's term), each computed attribute's term over that stored row (the database's to fill), the
||| relation's full row (a computed attribute by its term over the written terms: the value the database stores), the
||| row as the caller gave it (a checked attribute as given), and each checked attribute's given value differing from
||| its computed one.
record InsertRow (ih : Heading) (th : Heading) where
  constructor MkInsertRow
  stored : Heading
  written : Proj [ih] (attributes stored)
  computed : List (UserName, AnyExpr [stored])
  computedSql : List (UserName, SpellOver)
  full : Proj [ih] (attributes th)
  given : Proj [ih] (attributes th)
  differs : List (UserName, Expr [ih] TyBool)
  ||| The attributes the caller gives (written from the input, or given and checked): what an identical replay repeats.
  callerGiven : List AttrName

-- A projected transaction reading is new on replay even when the caller's rows are
-- identical. Only the transaction time itself through immutable operations with
-- literal operands qualifies. A parameter, claim, row or call remains compared.
literalArgs : Args ctx ts -> Bool
literalArgs ArgNil = True
literalArgs (ArgCons (ELit _ _) rest) = literalArgs rest
literalArgs _ = False

mutual
  transactionTerm : Expr ctx t -> Bool
  transactionTerm ETransactionTime = True
  transactionTerm (EApply f args) = case fnVolatility f of
    Immutable => transactionArgs args
    Stable _ => False
  transactionTerm _ = False

  transactionArgs : Args ctx ts -> Bool
  transactionArgs ArgNil = False
  transactionArgs (ArgCons x xs) = transactionTerm x && literalArgs xs

||| Each accumulator of a relation that is a family's owner's (a sequence's count, a fold's end), at the identity of its
||| monoid: what an insert of the owner writes, the value over no member (Check.Catalogue.accumulatorAt).
ownerStarts : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List (UserName, AnyExpr ctx)
ownerStarts cs r = concatMap start (neToList (columns cs r))
  where
    start : Column cs r -> List (UserName, AnyExpr ctx)
    start c = case columnRole cs c of
      Accumulated => case accumulatorAt cs c of
        Found (OwnerAccumulator v) => [(columnName cs c, MkAnyExpr (columnType cs c) (ELit (columnType cs c) (LitInteger v)))]
        _ => []
      _ => []

-- Read the given term through its input projection before deciding replay identity.
insertRow : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> (ih : Heading) -> (th : Heading) -> Assignment [ih] (attributes th)
         -> Subst [ih] ctx
         -> Outcome (Lookup (InsertRow ih th))
insertRow cs r ih th asg through = case computedTerms cs r th of
  (sh ** terms) =>
    let gs = givenOf (attributes th) asg
        starts = ownerStarts cs q in
    case projNamed (attributes sh) (\n => case lookupAssoc n gs of { Found (Written e) => Found e; Found TransactionNow => Found now; Found (StampFilled f) => stampAt gs n f; Found NotGiven => authoredAssoc n starts; _ => Missing }) of
      Missing => Done Missing
      Found written =>
        let sigma : Subst [sh] [ih]
            sigma = SubstRow written (SubstThin (Drop ThinId))
            computedNamed : AttrName -> Lookup (UserName, AnyExpr [ih])
            computedNamed n = mapLookup (\(a, MkAnyExpr t e, _) => (a, MkAnyExpr t (substExpr sigma e))) (findFirst (\(a, _, _) => isAuthored a n) terms)
            computedAt : AttrName -> Lookup (AnyExpr [ih])
            computedAt n = mapLookup snd (computedNamed n)
            -- an owner's accumulator, its identity, else a computed attribute's term
            startOr : AttrName -> Lookup (AnyExpr [ih])
            startOr n = case authoredAssoc n starts of { Found e => Found e; Missing => computedAt n }
            fullAt : AttrName -> Lookup (AnyExpr [ih])
            fullAt n = case lookupAssoc n gs of { Found (Written e) => Found e; Found TransactionNow => Found now; Found (StampFilled f) => stampAt gs n f; Found NotGiven => startOr n; _ => computedAt n }
            givenAt : AttrName -> Lookup (AnyExpr [ih])
            givenAt n = case lookupAssoc n gs of
              Found (Written e) => Found e
              Found (CheckedGiven e) => Found e
              Found TransactionNow => Found now
              Found (StampFilled f) => stampAt gs n f
              Found NotGiven => startOr n
              _ => computedAt n
            checked = concatMap (\(n, g) => case g of { CheckedGiven e => the (List _) [(n, e)]; _ => [] }) gs in
        Done (case (projNamed (attributes th) fullAt, projNamed (attributes th) givenAt, everyFound (differ computedNamed) checked) of
          (Found full, Found given, Found ds) =>
            Found (MkInsertRow sh written (map (\(a, e, _) => (a, e)) terms) (map (\(a, _, sp) => (a, sp)) terms) full given ds
                     (concatMap (\(n, g) => case g of
                                   Written (MkAnyExpr _ e) => if transactionTerm (substExpr through e) then [] else [n]
                                   CheckedGiven _ => [n]
                                   _ => []) gs))
          _ => Missing)
  where

    now : AnyExpr [ih]
    now = MkAnyExpr TyTimestamp ETransactionTime

    argsOfAny : List (AnyExpr [ih]) -> (ts ** Args [ih] ts)
    argsOfAny [] = ([] ** ArgNil)
    argsOfAny (MkAnyExpr t e :: rest) = let (ts ** as) = argsOfAny rest in (t :: ts ** ArgCons e as)

    -- The stamp of attribute `n`: its clock's stamp at the clock key the row's caller-written key columns hold.
    stampAt : List (AttrName, Given [ih]) -> AttrName -> StampFill -> Lookup (AnyExpr [ih])
    stampAt gs n (MkStampFill clk key) =
      case (clockKeyOf clk, everyFound (\c => case userName c of
                                   NotUserName _ _ => Missing
                                   IsUserName u => case lookupAssoc (Authored u) gs of
                                     Found (Written e) => Found e
                                     Found (CheckedGiven e) => Found e
                                     _ => Missing) (neToList key),
            find (\a => attributeName a == n) (attributes th)) of
        (Found k, Found es, Just a) => let (_ ** as) = argsOfAny es in Found (MkAnyExpr (attributeTy a) (EStamp k (attributeTy a) as))
        _ => Missing
    differ : (AttrName -> Lookup (UserName, AnyExpr [ih])) -> (AttrName, AnyExpr [ih]) -> Lookup (UserName, Expr [ih] TyBool)
    differ computedNamed (n, MkAnyExpr t e) = case computedNamed n of
      Found (u, c) => case applyFn (FnCompare CmpNe t) [MkAnyExpr t e, c] of
        Found ne => case asTyped TyBool ne of
          IsTyped b => Found (u, b)
          NotTyped _ => Missing
        Missing => Missing
      Missing => Missing

-- Each pair's comparison of a row of `ph` (row 0, a probed relation's) and a row of `ch` (row 1, the arrivals').
pairedWith : CmpOp -> (ph : Heading) -> (ch : Heading) -> List (Nat, Nat) -> Lookup (List (Expr [ph, ch] TyBool))
pairedWith op ph ch = everyFound pair
  where
    pair : (Nat, Nat) -> Lookup (Expr [ph, ch] TyBool)
    pair (cp, pp) = case (lookupColAt ph pp, lookupColAt ch cp) of
      (ColFound tp pc, ColFound tc cc) =>
        case applyFn (FnCompare op tp) [MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc), MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc)] of
          Found eq => case asTyped TyBool eq of
            IsTyped b => Found b
            NotTyped _ => Missing
          Missing => Missing
      _ => Missing

-- Columns of a row of `ch` (by position) as a heading of their own, each projected from that row (row 0): the
-- submitted projection a probe names.
keyHeadOf : (ch : Heading) -> List Nat -> Lookup (kh ** Proj [ch] (attributes kh))
keyHeadOf ch key =
  case everyFound (\p => indexList p ch.attributes) key of
    Missing => Missing
    Found attrs => case mkHeading attrs of
      AttributeTwice _ => Missing
      HeadingOk kh _ => mapLookup (\p => (kh ** p)) (go kh.attributes)
  where
    go : (fs : List Attribute) -> Lookup (Proj [ch] fs)
    go [] = Found ProjNil
    go (f :: fs) = case lookupColNamed ch (attributeName f) of
      ColFound t c => case asTyped (attributeTy f) (MkAnyExpr t (ECol (MkRowIx 0 Refl) c)) of
        IsTyped e => mapLookup (ProjCons e) (go fs)
        NotTyped _ => Missing
      ColMissing => Missing

||| What a probe finds: the arrivals no parent row holds, or those a stored row matches and differs from.
public export
data ProbeKind = NoParentHolds | StoredRowDiffers

||| A probe over the parent rows each arrival is tested against (correlated by the arrival, row 0): `let a = (arrivals ▷
||| parent) in π_named a` (the arrivals none of them holds) or `let a = (arrivals ⋉ parent) in π_named a` (those one
||| of them matches), the counterexamples named by the given columns of an arrival.
probeOver : ProbeKind -> (ch : Heading) -> Rel renv [] ch -> Rel renv [ch] ph -> (named : List Nat) -> Lookup (kh ** Rel renv [] kh)
probeOver kind ch arrivals parent named = case keyHeadOf ch named of
  Found (kh ** proj) =>
    let body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] proj BagHead in
    Found (kh ** mkLet (case kind of
                          NoParentHolds => mkDJoin DAnti arrivals parent AntiOut
                          StoredRowDiffers => mkDJoin DSemi arrivals parent SemiOut) body)
  Missing => Missing

||| A probe of arrivals against parent rows given as several existence tests (each correlated by the arrival, row 0):
||| `let a = (arrivals ▷ t1 ▷ .. ▷ tn) in π_named a`, the arrivals none of them holds (a union's arms, each one test).
missingFromAll : (ch : Heading) -> Rel [] [] ch -> NonEmpty (Rel [] [ch] ph) -> (named : List Nat) -> Lookup (kh ** Rel [] [] kh)
missingFromAll ch arrivals (MkNonEmpty t ts) named =
  probeOver NoParentHolds ch (foldl (\l, u => mkDJoin DAnti l u AntiOut) arrivals (allButLast (t :: ts))) (lastOf t ts) named
  where
    allButLast : List a -> List a
    allButLast [] = []
    allButLast [_] = []
    allButLast (x :: xs@(_ :: _)) = x :: allButLast xs
    lastOf : a -> List a -> a
    lastOf x [] = x
    lastOf _ (y :: ys) = lastOf y ys

||| A probe's term: `let a = (arrivals ▷ σ_pairs parent) in π_named a` (an antijoin: the arrivals no parent row holds) or
||| `let a = (arrivals ⋉ σ_(pairs ∧ differs) parent) in π_named a` (a semijoin: the arrivals some row of it matches and
||| differs from), the arrivals the insert reads, the counterexamples named by the given columns of an arrival.
probeTerm : ProbeKind -> (ch : Heading) -> Rel [] [] ch -> (ph : Heading) -> RelRef ph -> List (Nat, Nat)
         -> (differs : List (Expr [ph, ch] TyBool)) -> (named : List Nat) -> Lookup (kh ** Rel [] [] kh)
probeTerm kind ch arrivals ph parentRef pairs differs named = case pairedWith CmpEq ph ch pairs of
  Found eqs =>
    probeOver kind ch arrivals (mkJoin ph (AtomsSnoc AtomsNil (AtomRel parentRef)) (eqs ++ differs) (identityProj {ctx = [ch]} ph) BagHead) named
  Missing => Missing

||| One probe made ready: its term (the submitted projection that violates) and the demands its plan reads.
record ProbeTerm where
  constructor MkProbeTerm
  head : Heading
  term : Rel [] [] head
  demands : List SeekDemand

||| A native foreign key out of an insert's relation made ready: the inclusion and its probe, the submitted foreign-key
||| columns no parent row holds.
record ForeignKeyReady where
  constructor MkForeignKeyReady
  inclusion : NativeFk
  probe : ProbeTerm

||| How an insert meets a stored row of its key: the relation stores nothing beyond its key (a row of the key is the
||| submitted row), or the probe of the submitted keys whose stored row differs on some column.
data ConflictReady = KeyAlone | ReplayProbe ProbeTerm | ReplaceProbe (List1 AttrName) ProbeTerm

||| A fold's step, as the advance aggregates it: one per new member (count), or a member column.
public export
data StepSpell = StepCounted | StepValued UserName

||| An end of a family's owner, as the append advances it: its monoid, its identity (the value over no member, what an
||| owner's insert writes), its step, and its column on the owner. A sequence's count is one: the count fold of its
||| members.
public export
record EndSpell where
  constructor MkEndSpell
  monoid : MonoidDesc
  identity : Integer
  step : StepSpell
  end : UserName

||| What an append checks of its new members' positions: that they continue their owner's count (a sequence), or nothing
||| (a counted family's members have none).
public export
data PositionCheck = CheckPositions UserName | UnpositionedMembers

-- The member column a check reads.
checkedNames : PositionCheck -> List UserName
checkedNames (CheckPositions p) = [p]
checkedNames UnpositionedMembers = []

||| A member relation's family, as an insert appending to it advances it: its owner, its group paired in order with the
||| owner's key (member column, owner column), its position, its ends (the count first), and the sequence whose rule
||| its positions' check refuses under, named on the member relation.
public export
record FamilyAppend where
  constructor MkFamilyAppend
  sequence : QualName
  member : QualName
  owner : QualName
  group : List1 (UserName, UserName)
  positions : PositionCheck
  ends : List1 EndSpell

-- A fold's step as the advance aggregates it, and the member column it reads (none for count).
stepSpellOf : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> FoldStep s r m -> StepSpell
stepSpellOf _ StepOneEach = StepCounted
stepSpellOf s (StepOf _ v) = StepValued (columnName s v)

stepNamesOf : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> FoldStep s r m -> List UserName
stepNamesOf _ StepOneEach = []
stepNamesOf s (StepOf _ v) = [columnName s v]

||| What an insert appends to: no family, or its member relation's family, with its owners' locks' term (the arrivals'
||| groups), and the new members' term (the arrivals its member relation does not already hold, by its key: a replay
||| advances nothing), each made ready.
data AppendReady = NoAppend | Appends FamilyAppend ProbeTerm ProbeTerm

appendDemands : AppendReady -> List SeekDemand -> List SeekDemand
appendDemands NoAppend ws = ws
appendDemands (Appends _ groups fresh) ws = groups.demands ++ fresh.demands ++ ws

||| One key column of a spelled order: a written column (by its position among the written columns, its select item's), or
||| a computed one (its term over the written columns' items).
data KeySpelling = WrittenKey Nat | ComputedKey SpellOver


||| How a batch insert puts its rows in its key's order (the order its row locks are taken in, Analysis.Catalogue's
||| KeyOrder): by its planned query's own ORDER BY (every key column one it writes), or by an ORDER BY its SELECT states
||| over its select list, a key column the database computes spelled by its term over the written columns (the key's
||| btree order is its value's, so the rows lock in the key index's order).
data BatchOrder = QueryOrdered | SpelledOrder (List1 KeySpelling)

||| How many rows an insert writes: one (which needs no order), or a batch, put in its key's order.
data InsertArity = OneRowInsert | BatchInsert BatchOrder

data InputRule = SuppliedComputed UserName | TupleRule ConstraintRef

record InputCheckReady where
  constructor MkInputCheckReady
  rule : InputRule
  probe : ProbeTerm

-- A declared CHECK is on the row PostgreSQL will store, including its computed fields.
-- Substitute the full row into that same checked predicate before projecting the failing input keys.
tupleFailures : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> {ih, th : Heading} -> InsertRow ih th
             -> Outcome (List (InputRule, Expr [ih] TyBool))
tupleFailures cs r row = case decEq (heading (envOf cs) r) th of
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (declName (envOf cs) r)))))
    Yes eq =>
      let sigma : Subst [th] [ih]
          sigma = SubstRow row.full (SubstThin (Drop ThinId))
          failure : (Decl (envOf cs) KConstraint, TupleCheck (heading (envOf cs) r)) -> (InputRule, Expr [ih] TyBool)
          failure (d, tc) = (TupleRule (declaredRef cs d),
                        exprNot (substExpr sigma (rewrite sym eq in tupleCheckPred tc))) in
      Done (map failure (tupleConstraints cs r))

-- An insert's term: its input region with its head the columns the insert writes (the stored row: every attribute
-- but a computed one, in the target's order), each read through the input region's head
-- (Opt.Rules.Region.throughHead), so the planned query yields exactly the INSERT's columns and the database computes
-- the rest.
record InsertReady where
  constructor MkInsertReady
  change : Nat
  target : QualName
  ||| The relation's heading (the arrivals' and the key's).
  head : Heading
  ||| The columns the INSERT names.
  written : Heading
  term : Rel [] [] written
  ||| The rows it inserts, unordered: the arrivals a commit-time probe of a set-wise check out of its relation reads.
  arrivals : Rel [] [] head
  ||| The target key's columns, the order a batch's rows are inserted (and locked) in.
  keyColumns : List Nat
  demands : List SeekDemand
  fact : ChangeFact
  ||| Each native foreign key out of the relation, with its probe.
  foreignKeys : List ForeignKeyReady
  ||| What its insert does with a stored row of a submitted key.
  conflict : ConflictReady
  ||| Check computed values before applying the tuple rules to the full row.
  inputChecks : List InputCheckReady
  ||| How many rows it writes, and how a batch's are put in its key's order.
  arity : InsertArity
  ||| The family its member relation appends to, if any: its owners locked, checked and advanced before the insert.
  append : AppendReady

||| What a keyed change does to the stored rows of its submitted keys: sets some of their caller-written columns, or
||| deletes them.
data KeyedKind = SetColumns (List1 AttrName) | DeleteRows | DeleteUnderRows

||| An update or delete of a mutable relation by its key, made ready: its input rows ordered by the key (the order the
||| stored rows are reached and row-locked in), the key's columns (named alike in the input and the relation), and what
||| it does to them.
-- Which keyed operation a change is.
data KeyedKindOf = UpdateOf | DeleteOf | DeleteUnderOf

record KeyedReady where
  constructor MkKeyedReady
  change : Nat
  target : QualName
  input : Heading
  term : Rel [] [] input
  key : List1 AttrName
  kind : KeyedKind
  demands : List SeekDemand
  fact : ChangeFact
  ||| The family its member relation removes from, if any: its owners locked and their counts undone before the delete.
  remove : AppendReady

||| A change made ready: an insert, or an update or delete by key.
data ChangeReady = InsertChange InsertReady | KeyedChange KeyedReady

-- A change made ready to plan as an insert of its input's rows, or its refusal: this slice plans an insert that
-- refuses a key conflict, of one match region (a relation parameter's rows, its parameters, or a join), unguarded.
insertReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change
           -> Outcome InsertReady
insertReady deps sc cs at path i fact c = case (c.op, c.guards, c.input) of
  (InsertOp FirstWriterWins, _, _) => refuseAt at (NotImplemented PlanFirstWriterWins)
  (UpdateOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Update) (SubjectDecl path)))
  (DeleteOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
  (DeleteUnderOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
  -- an insert, or a put (INSERT ... ON CONFLICT (key) DO UPDATE, its guarded write's decision taken before it)
  (_, [], Join _ atoms sel proj sob _) =>
    let q = relRefName c.target
        through = throughHead atoms proj in
    andThen (relationAt cs q) $ \r =>
    andThen (insertRow cs r c.inputHeading c.targetHeading c.assignment through) $ \found => case found of
      Missing => refuseAt at (NotImplemented PlanInsertOtherFill)
      Found row =>
        let region = mkJoin row.stored atoms sel (substProj through row.written) sob
            MkNonEmpty key _ = relRefKeys c.target
            arrivals = mkJoin c.targetHeading atoms sel (substProj through row.full) BagHead in
        -- a batch inserts its rows in its key's order, the order its row locks are taken in (Analysis.Catalogue's
        -- KeyOrder), a computed key column by its term over the written row; one row needs none
        andThen (insertOrder row (neToList key) region) $ \(term, arity) =>
        andThen (demandsOfRel deps sc path at term) $ \ds =>
        andThen (gatherAll (foreignKey key arrivals) (nativeFksOf cs r)) $ \fks =>
        andThen (tupleFailures cs r row) $ \rules =>
        let given = map (\(a, e) => (SuppliedComputed a, e)) row.differs in
        andThen (gatherAll (inputCheck atoms sel through row (neToList key)) (given ++ rules)) $ \ccs =>
        andThen (appendOf r atoms sel through row arrivals) $ \ap =>
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored term arrivals (neToList key) ds fact (filter (not . checkedBy ap) fks) cf ccs arity ap)
          (conflictOf row.callerGiven arrivals (neToList key))
  (_, _ :: _, _) => refuseAt at (NotImplemented WriteUnplannedGuards)
  (_, [], _) => refuseAt at (NotImplemented WriteBeyondOneRegion)
  where
    -- a sequence's own inclusion, when its new members' positions are checked: the check refuses a member of no owner
    -- (23514 under the sequence) before the insert, so its native foreign key never fires and no probe is planned
    checkedBy : AppendReady -> ForeignKeyReady -> Bool
    checkedBy (Appends fa _ _) fk = case (fa.positions, fk.inclusion.fkConstraint) of
      (CheckPositions _, ConstraintDecl q) => q == fa.sequence
      _ => False
    checkedBy NoAppend _ = False
    -- the family its member relation appends to: none, or its sequence's owner, group, position and ends (the count
    -- first, then each fold's), with the arrivals' groups (whose owners it locks) and its new members (the arrivals the
    -- relation does not hold by its key), each made ready. A drawn position, a fold's running pair and a put into the
    -- members are not yet appended to, refused at the change.
    appendOf : Decl (envOf cs) KRelation -> Atoms [] [] out -> List (Expr out TyBool) -> Subst [c.inputHeading] out
            -> InsertRow c.inputHeading c.targetHeading -> Rel [] [] c.targetHeading -> Outcome AppendReady
    appendOf r atoms sel through row arrivals = case sequenceOf cs r of
      Missing => Done NoAppend
      Found sq => case (c.op, sq.ordering) of
        (InsertOp RefuseConflict, PositionedAt pos) => case (columnRole cs pos, any running (foldsOver cs sq)) of
          (ByCaller, False) => familyOf sq (CheckPositions (columnName cs pos))
          (ByCaller, True) => refuseAt at (NotImplemented FoldRunningPairAppended)
          _ => refuseAt at (NotImplemented SequenceDrawingPositions)
        -- a counted family's members: inserted, or put where its group lies in the key, so a replaced row keeps its
        -- owner and only a new key appends
        (InsertOp RefuseConflict, Unpositioned) => familyOf sq UnpositionedMembers
        (PutOp, Unpositioned) =>
          if groupInKey sq then familyOf sq UnpositionedMembers else refuseAt at (NotImplemented PutIntoSequenceMembers)
        _ => refuseAt at (NotImplemented PutIntoSequenceMembers)
      where
        running : CheckedFold cs -> Bool
        running f = case f.pair of
          Running _ _ => True
          NoRunning => False
        endOf : CheckedFold cs -> EndSpell
        endOf f = MkEndSpell f.monoid (identity f.admits)
                    (stepSpellOf cs f.step) (columnName cs f.end)
        stepNames : CheckedFold cs -> List UserName
        stepNames f = stepNamesOf cs f.step
        positionOf : UserName -> Lookup Nat
        positionOf n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.targetHeading)
        made : Lookup (kh ** Rel [] [] kh) -> Outcome ProbeTerm
        made (Found (kh ** t)) = mapOutcome (MkProbeTerm kh t) (demandsOfRel deps sc path at t)
        made Missing = Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
        -- every group column of a counted family's member lies in its primary key
        groupInKey : CheckedSequence cs -> Bool
        groupInKey sq = all (\pr => any (\k => columnName cs k == columnName cs (childColumn pr)) (neToList (primaryKey cs sq.member)))
                            (neToList (nativePairs sq.inclusion))
        familyOf : CheckedSequence cs -> PositionCheck -> Outcome AppendReady
        familyOf sq check =
          let MkNonEmpty p0 ps = nativePairs sq.inclusion
              pairName = \pr => (columnName cs (childColumn pr), columnName cs (parentColumn pr))
              group = pairName p0 ::: map pairName ps
              folds = foldsOver cs sq
              ends = MkEndSpell MonoidCount 0 StepCounted (columnName cs sq.count) ::: map endOf folds
              named = nub (map fst (forget group) ++ concatMap stepNames folds ++ checkedNames check)
              MkNonEmpty primaryKey _ = relRefKeys c.target
              keyPairs = map (\k => (k, k)) (neToList primaryKey) in
          case (everyFound positionOf (map fst (forget group)), everyFound positionOf named) of
            (Found gpos, Found npos) =>
              -- the arrivals' groups, read from the change's own region (as an input check reads its keys)
              andThen (made (mapLookup (\(kh ** keyProj) => (kh ** mkJoin kh atoms sel (substProj through (substProj (SubstRow row.full (SubstThin (Drop ThinId))) keyProj)) BagHead)) (keyHeadOf c.targetHeading gpos))) $ \groups =>
              mapOutcome (\fresh => Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                              group check ends) groups fresh)
                (made (probeTerm NoParentHolds c.targetHeading arrivals c.targetHeading c.target keyPairs [] npos))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))

    -- a batch's key order: the planned query's ORDER BY where every key column is written, else its SELECT's ORDER BY
    -- over the select list, a computed key column by its term (the planner orders by output columns alone)
    insertOrder : (row : InsertRow c.inputHeading c.targetHeading) -> List Nat -> Rel [] [] row.stored
               -> Outcome (Rel [] [] row.stored, InsertArity)
    insertOrder row cols r =
      if fact.oneRow then Done (r, OneRowInsert)
      else case everyFound (\p => indexList p (attributes c.targetHeading)) cols of
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
        -- a stamp is no order key: its clock's key leads the key before it, and one call stamps a clock key alike, so
        -- the columns before it order the rows (and their locks) already
        Found as' => let as = filter (not . stamped) as' in case everyFound written as of
          Found (k :: ks) => Done (mkOrderLimit r (ExactOrder (MkOrderBy k ks) Unlimited), BatchInsert QueryOrdered)
          _ => case everyFound spelled as of
            Found (k :: ks) => Done (r, BatchInsert (SpelledOrder (k ::: ks)))
            _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectRelation (relRefName c.target)))))
      where
        stamped : Attribute -> Bool
        stamped a = case lookupAssoc (attributeName a) (givenOf (attributes c.targetHeading) c.assignment) of
          Found (StampFilled _) => True
          _ => False
        written : Attribute -> Lookup (OrderKey [row.stored])
        written a = case lookupColNamed row.stored (attributeName a) of
          ColFound t ix => Found (MkOrderKey (ECol (MkRowIx 0 Refl) ix) Asc)
          ColMissing => Missing
        spelled : Attribute -> Lookup KeySpelling
        spelled a = case lookupColNamed row.stored (attributeName a) of
          ColFound _ ix => Found (WrittenKey (colPos ix))
          ColMissing => mapLookup ComputedKey (authoredAssoc (attributeName a) row.computedSql)

    -- the submitted keys (as given) whose rows fail the rule
    inputCheck : Atoms [] [] out -> List (Expr out TyBool) -> Subst [c.inputHeading] out
              -> InsertRow c.inputHeading c.targetHeading -> List Nat -> (InputRule, Expr [c.inputHeading] TyBool)
              -> Outcome InputCheckReady
    inputCheck atoms sel through row key (rule, fails) = case keyHeadOf c.targetHeading key of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation (relRefName c.target))))
      Found (kh ** keyProj) =>
        let named = substProj (SubstRow row.given (SubstThin (Drop ThinId))) keyProj
            term = mkJoin kh atoms (sel ++ [substExpr through fails]) (substProj through named) BagHead in
        mapOutcome (\ds => MkInputCheckReady rule (MkProbeTerm kh term ds)) (demandsOfRel deps sc path at term)

    readyProbe : Subject -> Lookup (kh ** Rel [] [] kh) -> Outcome ProbeTerm
    readyProbe _ (Found (kh ** t)) = mapOutcome (MkProbeTerm kh t) (demandsOfRel deps sc path at t)
    readyProbe what Missing = Internal (MkIce InPlanCatalogue (PastItsEnd MColumn what))

    -- the submitted foreign-key columns no parent row holds
    -- The pairs find a parent. The child's primary key identifies each violating row.
    foreignKey : NonEmpty Nat -> Rel [] [] c.targetHeading -> NativeFk -> Outcome ForeignKeyReady
    foreignKey key arrivals inc =
      mapOutcome (MkForeignKeyReady inc)
        (readyProbe (SubjectDecl (constraintPath inc.fkConstraint))
           (probeTerm NoParentHolds c.targetHeading arrivals inc.fkParentHeading inc.fkParentRef inc.fkPairs [] (neToList key)))

    -- the submitted keys whose stored row differs on some column beyond the key
    -- a replay is identical where every column the caller gives is: a computed column follows them, and the
    -- transaction time is the replay's own
    replayOf : List AttrName -> Rel [] [] c.targetHeading -> List Nat -> Outcome ConflictReady
    replayOf given arrivals key =
      let others = map fst (filter (\(p, a) => not (elem p key) && elem (attributeName a) given)
                                   (zip (indexes 0 c.targetHeading.attributes) c.targetHeading.attributes))
          ref = c.target in
      case pairedWith CmpNe c.targetHeading c.targetHeading (map (\p => (p, p)) others) of
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName ref))))
        Found [] => Done KeyAlone
        Found (d :: ds) => mapOutcome ReplayProbe
          (readyProbe (SubjectRelation (relRefName ref))
             (probeTerm StoredRowDiffers c.targetHeading arrivals c.targetHeading ref (map (\p => (p, p)) key) [disjoin (MkNonEmpty d ds)] key))
      where
        indexes : Nat -> List a -> List Nat
        indexes _ [] = []
        indexes n (_ :: xs) = n :: indexes (S n) xs

    -- A put writes each key once. Its duplicate probe projects the submitted keys as a bag.
    conflictOf : List AttrName -> Rel [] [] c.targetHeading -> List Nat -> Outcome ConflictReady
    conflictOf given arrivals key = case siteOf c of
      InsertSite _ => replayOf given arrivals key
      InsertOrSelectSite _ _ => refuseAt at (NotImplemented PlanFirstWriterWins)
      PutSite _ _ [] => refuseAt at (NotImplemented PutOfNoValues)
      PutSite _ _ (f :: fs) => case (arrivals, keyHeadOf c.targetHeading key) of
        (Join _ atoms sel proj BagHead _, Found (kh ** keys)) =>
          let term = mkJoin kh atoms sel (substProj (throughHead atoms proj) keys) BagHead in
          mapOutcome (\ds => ReplaceProbe (f ::: fs) (MkProbeTerm kh term ds)) (demandsOfRel deps sc path at term)
        _ => Internal (MkIce InPlanCatalogue (Unproduced ShapeBag (SubjectRelation (relRefName c.target))))
      UpdateSite _ _ _ => refuseAt at (NotImplemented PlanUpdate)
      DeleteSite _ _ => refuseAt at (NotImplemented PlanDelete)

-- An update or delete by key made ready: its input region over its relation parameter, unguarded, ordered by the key
-- columns (named alike in the input, Check.Program), the columns an update sets (from its input, by name).
keyedReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change -> KeyedKindOf -> Outcome KeyedReady
keyedReady deps sc cs at path i fact c op = case (c.guards, c.input) of
  ([], input@(Join _ _ _ _ _ _)) =>
    let MkNonEmpty key _ = relRefKeys c.target in
    -- a delete under a key reaches its rows by the key's lead, the input's columns
    let reach = case op of { DeleteUnderOf => take (length (attributes c.inputHeading)) (neToList key); _ => neToList key } in
    case everyFound (\p => indexList p (attributes c.targetHeading)) reach of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
      Found [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation (relRefName c.target))))
      Found (k :: ks) =>
        let names = attributeName k ::: map attributeName ks in
        case everyFound (\n => case lookupColNamed c.inputHeading n of
                                  ColFound t ix => Found (MkOrderKey (ECol (MkRowIx 0 Refl) ix) Asc)
                                  ColMissing => Missing) (forget names) of
          Found (o :: os) =>
            let term = mkOrderLimit input (ExactOrder (MkOrderBy o os) Unlimited) in
            andThen (kindOf names) $ \kind =>
            andThen (removeOf term) $ \remove =>
            mapOutcome (\ds => MkKeyedReady i (relRefName c.target) c.inputHeading term names kind ds fact remove)
              (demandsOfRel deps sc path at term)
          _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectDecl path))))
  (_ :: _, _) => refuseAt at (NotImplemented PlanGuardedUpdateOrDelete)
  _ => refuseAt at (NotImplemented PlanUpdateOrDeleteBeyondOneRegion)
  where
    -- the family its member relation removes from: none; a counted family whose every fold counts, its stored members
    -- of the submitted keys (the input semijoin the relation, by its key) the owners it locks and undoes, each count
    -- less their number (a group, Check.Schema.Fold.Maintains MonoidCount RemoveMember). A sequence's member, a member
    -- a fold reads a value of, and a delete under a key are refused at the change, never guessed.
    removeOf : Rel [] [] c.inputHeading -> Outcome AppendReady
    removeOf term = case relationNamed cs (relRefName c.target) of
      Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))
      Found r => case sequenceOf cs r of
        Missing => Done NoAppend
        Found sq => case (op, sq.ordering, all counting (foldsOver cs sq)) of
          (DeleteOf, Unpositioned, True) => removal sq
          (UpdateOf, _, True) => Done NoAppend
          (_, PositionedAt _, _) => refuseAt at (NotImplemented RemovingSequenceMember)
          _ => refuseAt at (NotImplemented ChangingValuedFoldMember)
      where
        counting : CheckedFold cs -> Bool
        counting f = case f.monoid of
          MonoidCount => True
          _ => False
        inputAt : UserName -> Lookup Nat
        inputAt n = indexWhere (\a => a.attributeName == n) (attributes c.inputHeading)
        removal : CheckedSequence cs -> Outcome AppendReady
        removal sq =
          let MkNonEmpty p0 ps = nativePairs sq.inclusion
              pairName = \pr => (columnName cs (childColumn pr), columnName cs (parentColumn pr))
              group = pairName p0 ::: map pairName ps
              ends = MkEndSpell MonoidCount 0 StepCounted (columnName cs sq.count)
                       ::: map (\f => MkEndSpell f.monoid (identity f.admits) (stepSpellOf cs f.step) (columnName cs f.end)) (foldsOver cs sq)
              MkNonEmpty primaryKey _ = relRefKeys c.target in
          case (everyFound inputAt (map fst (forget group)),
                everyFound (\k => case indexList k (attributes c.targetHeading) of
                                     Found a => mapLookup (\i => (i, k)) (inputAt a.attributeName)
                                     Missing => Missing)
                  (neToList primaryKey)) of
            (Found gpos, Found keyPairs) =>
              case probeTerm StoredRowDiffers c.inputHeading term c.targetHeading c.target keyPairs [] gpos of
                Found (kh ** t) =>
                  mapOutcome (\ds => let gone = MkProbeTerm kh t ds in
                                     Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                                group UnpositionedMembers ends) gone gone)
                    (demandsOfRel deps sc path at t)
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
            _ => refuseAt at (NotImplemented ChangingValuedFoldMember)
    kindOf : List1 AttrName -> Outcome KeyedKind
    kindOf names = case op of
      DeleteOf => Done DeleteRows
      DeleteUnderOf => Done DeleteUnderRows
      UpdateOf => case filter (\n => not (elem n (forget names))) (assignedNames (attributes c.targetHeading) c.assignment) of
        (s :: ss) => Done (SetColumns (s ::: ss))
        [] => refuseAt at (NotImplemented PlanUpdateSettingNothing)

-- A change made ready by its operation.
changeReady : Dependencies -> DeclaredScans -> CheckedSchema -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change -> Outcome ChangeReady
changeReady deps sc cs at path i fact c = case c.op of
  UpdateOp => mapOutcome KeyedChange (keyedReady deps sc cs at path i fact c UpdateOf)
  DeleteOp => mapOutcome KeyedChange (keyedReady deps sc cs at path i fact c DeleteOf)
  DeleteUnderOp => mapOutcome KeyedChange (keyedReady deps sc cs at path i fact c DeleteUnderOf)
  _ => mapOutcome InsertChange (insertReady deps sc cs at path i fact c)

insertsOf : List ChangeReady -> List InsertReady
insertsOf = concatMap (\cr => case cr of { InsertChange ir => [ir]; KeyedChange _ => [] })

-- A commit-time probe made ready: the inclusion dependency it checks (its constraint and child relation) and its term, the
-- arrivals no parent row holds: `let a = (arrivals ▷ σ_pairs parent) in π_key a`, the arrivals the insert of the
-- child's rows reads (Plan.Rel plans the antijoin's inner side by its own planned seek of the parent), each counterexample
-- named by the child's primary key (the rows a refusal names); its demands read off that term.
record ProbeReady where
  constructor MkProbeReady
  inclusion : ConstraintRef
  child : QualName
  head : Heading
  term : Rel [] [] head
  demands : List SeekDemand

-- A write's commit-time probe made ready, or its refusal: this slice plans the probe a set-wise check's arriving child
-- rows need (SeekParentOfArrivals), the parent read plainly, neither side selected, its arrivals one insert's rows.
-- A side's typed selection as a predicate over a row of `h`: none (every row), or its TupleCheck's, the side's own
-- heading the given one (Logical.Build typed it over the same relation's heading; another is the pipeline's error).
sideCondition : (h : Heading) -> (sh : Heading) -> SideRowsIR sh -> Lookup (List (Expr [h] TyBool))
sideCondition _ _ EveryRowIR = Found []
sideCondition h sh (SelectedIR tc) = case decEq sh h of
  Yes prf => Found [rewrite sym prf in tupleCheckPred tc]
  No _ => Missing

-- A parent row's condition read under the antijoin's correlation: the parent row is row 0, the arrival row 1.
underArrival : Expr [ph] TyBool -> Expr [ph, ch] TyBool
underArrival e = substExpr (SubstKeep (SubstThin (Drop ThinId))) e

-- An inclusion's sides' selections over its child's and parent's rows: none where both sides name every row, else the
-- ones the logical set typed for its path.
selectionsOf : LogicalSet -> (ch : Heading) -> (ph : Heading) -> DeclPath -> (childReads : List Nat) -> (parentReads : List Nat)
            -> Outcome (List (Expr [ch] TyBool), List (Expr [ph] TyBool))
selectionsOf _ _ _ _ [] [] = Done ([], [])
selectionsOf ls ch ph path _ _ = case inclusionSides ls path of
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
  Found sides => case (sideCondition ch sides.childHeading sides.childRows, sideCondition ph sides.parentHeading sides.parentRows) of
    (Found c, Found p) => Done (c, p)
    _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectDecl path))))

-- A derived side's definition at the side's own heading (Logical.Build built it over that heading).
definitionAt : Definitions -> QualName -> (h : Heading) -> Outcome (Rel [] [] h)
definitionAt d q h = case lookupMap q d of
  Found def => case decEq def.defHeading h of
    Yes Refl => Done def.defBody
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation q))))
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))

-- Each arm of a term bound by a correlation row that reads one relation, as the existence test of it; Missing where an
-- arm reads several, or the term is no union of such arms.
singleArms : Rel renv cenv h -> Lookup (List (Rel renv cenv h))
singleArms r@(Join _ (AtomsSnoc AtomsNil (AtomRel _)) _ _ _ _) = Found [r]
singleArms (FacetUnion a b rest _) = case (singleArms a, singleArms b, allArms rest) of
    (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
    _ => Missing
  where
    allArms : List (Rel renv cenv h) -> Lookup (List (Rel renv cenv h))
    allArms [] = Found []
    allArms (x :: xs) = case (singleArms x, allArms xs) of
      (Found y, Found ys) => Found (y ++ ys)
      _ => Missing
singleArms _ = Missing

-- A let's bound match region set into the term that reads it once: into a region (Opt.Rules.Region.regionFusion), or
-- into the left side of an existence test (its right side never reads it). Missing where neither holds.
fuseInto : Rel [] [] l -> Rel [l] [] h -> Lookup (Rel [] [] h)
fuseInto bound body@(Join _ _ _ _ _ _) = case regionFusion (mkLet bound body) of
  Contractum r _ _ => Found r
  _ => Missing
fuseInto bound (DJoin DSemi left right SemiOut _) = case (fuseInto bound left, dropLet right) of
  (Found l, Dropped r) => Found (mkDJoin DSemi l r SemiOut)
  _ => Missing
fuseInto bound (DJoin DAnti left right AntiOut _) = case (fuseInto bound left, dropLet right) of
  (Found l, Dropped r) => Found (mkDJoin DAnti l r AntiOut)
  _ => Missing
fuseInto _ _ = Missing

-- A term of arrivals read as a bag: a probe names each counterexample once whatever its multiplicity, so a set head's
-- deduplication is dropped from the region under the existence tests.
asBag : Rel renv cenv h -> Rel renv cenv h
asBag (Join hd atoms sel p _ _) = mkJoin hd atoms sel p BagHead
asBag (DJoin DSemi left right SemiOut _) = mkDJoin DSemi (asBag left) right SemiOut
asBag (DJoin DAnti left right AntiOut _) = mkDJoin DAnti (asBag left) right AntiOut
asBag r = r

-- A term of arrivals (Logical.Definitions.arrivalsThrough: each read of the inserted rows, or of a derived relation's
-- arrivals, a let) as one match region under its existence tests, each let fused where it is read.
fused : Rel [] [] h -> Lookup (Rel [] [] h)
fused (Let bound body _) = case fused bound of
  Found b => fuseInto b body
  Missing => Missing
fused r = Found r

||| The probes of a set-wise check over a derived side that the write's inserts make child rows arrive in: for each
||| insert into a relation the child reads positively, the child rows it adds (the child's own inserted rows, or each
||| term of its definition's arrivals, Logical.Definitions.arrivalsThrough, fused into one match region), each sought
||| in the parent at the paired columns: a table parent by its paired columns, a derived one through its definition
||| restricted to the arrival's values (Logical.Definitions.restrictTo), one existence test per arm, each a seek of its
||| one relation bound by the arrival (the planner's seek demand, covered by the index plan). A derived relation has no
||| table of its own, so it is never read by name. Each counterexample is named by the child's key.
definedArrivals : Dependencies -> (cs : CheckedSchema) -> LogicalSet -> WriteIR -> List InsertReady -> SetWiseCheck cs
               -> Outcome (List ProbeReady)
definedArrivals deps cs ls w irs k =
  let d = definitionsOf ls
      child = declName (envOf cs) (checkChild k)
      ch = heading (envOf cs) (checkChild k)
      path = declPath (envOf cs) (checkPath k)
      pairs = neToList (pairedPositions k)
      MkNonEmpty key _ = keyPositions cs (checkChild k)
      readPositively = \q => any (\(r, how) => andB (r == q) (how == ReadsPositively)) (sideReadsOf d child)
  in case (sideReads (checkChildRows k), sideReads (checkParentRows k)) of
       ([], []) =>
         andThen (parentTests d ch pairs) $ \tests =>
         andThen (gatherAll (arrivalsOf d child ch) (filter (\ir => readPositively ir.target) irs)) $ \arrivals =>
         gatherAll (\a => case missingFromAll ch a tests (neToList key) of
                            Found (kh ** term) =>
                              mapOutcome (MkProbeReady (declaredRef cs (checkPath k)) child kh term) (demandsOfRel deps w.scans w.path w.at term)
                            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
                   (concat arrivals)
       -- a selection the probe would test on a definition's rows
       _ => refuseAt w.at (NotImplemented ProbeSelectedDerivedSide)
  where
    -- the parent rows an arrival (correlation row 0) is tested against, as existence tests of one relation each: a
    -- table's by its paired columns; a derived one's definition restricted to the arrival's values, each arm of it
    parentTests : Definitions -> (ch : Heading) -> List (Nat, Nat) -> Outcome (NonEmpty (Rel [] [ch] (heading (envOf cs) (checkParent k))))
    parentTests d ch pairs = case lookupMap (declName (envOf cs) (checkParent k)) d of
      Missing => case pairedWith CmpEq (heading (envOf cs) (checkParent k)) ch pairs of
        Found eqs => Done (MkNonEmpty (mkJoin (heading (envOf cs) (checkParent k)) (AtomsSnoc AtomsNil (AtomRel (relRef cs (checkParent k)))) eqs
                                              (identityProj {ctx = [ch]} (heading (envOf cs) (checkParent k))) BagHead) [])
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf cs) (checkPath k)))))
      Found _ =>
        andThen (definitionAt d (declName (envOf cs) (checkParent k)) (heading (envOf cs) (checkParent k))) $ \body =>
        case (case restrictTo ch (MkRowIx 0 Refl) (map (\(c, p) => (p, c)) pairs) (thinRel (Drop ThinId) body) of
                Found restricted => singleArms restricted
                Missing => Missing) of
          Found (t :: ts) => Done (MkNonEmpty t ts)
          -- an arm joining several relations, or under an existence test, a grouping, an order, a recursion, a VALUES list
          _ => refuseAt w.at (NotImplemented ProbeJoinedDerivedParent)
    -- the child rows an insert makes arrive: its rows where the child is the relation inserted into, else each term of
    -- the child definition's arrivals, fused into one match region
    arrivalsOf : Definitions -> QualName -> (ch : Heading) -> InsertReady -> Outcome (List (Rel [] [] ch))
    arrivalsOf d child ch ir = case lookupMap child d of
      Missing => case decEq ir.head ch of
        Yes Refl => Done [ir.arrivals]
        No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation child))))
      Found _ =>
        andThen (definitionAt d child ch) $ \body =>
        gatherAll (\t => case fused t of
                           Found r => Done (asBag r)
                           -- a union of arms each reading the inserted relation, a grouping, an order, a lateral join
                           Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals))
                  (arrivalsThrough d ir.target ir.head ir.arrivals body)

probeReady : Dependencies -> (cs : CheckedSchema) -> LogicalSet -> WriteIR -> List InsertReady -> CommitProbe cs
          -> Outcome (List ProbeReady)
probeReady deps cs ls w irs (MkCommitProbe k SeekParentOfArrivals) = case checkObligation k of
  ProbeThroughDefinitions => definedArrivals deps cs ls w irs k
  ProbeArrivals => mapOutcome (\p => [p]) $
    case filter (\ir => ir.target == declName (envOf cs) (checkChild k)) irs of
      [ir] =>
        let MkNonEmpty key _ = keyPositions cs (checkChild k)
            path = declPath (envOf cs) (checkPath k) in
        -- each side's rows as the IR typed them once (Logical.Build.inclusionSides): the arrivals the child's selection
        -- picks, probed against the parent rows its selection picks
        andThen (selectionsOf ls ir.head (heading (envOf cs) (checkParent k)) path (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
        andThen (case childSel of
                   [] => Done ir.arrivals
                   (c :: more) => case restrict ir.arrivals (conjoin (c :: more)) of
                     Restricted r _ => Done r
                     RestrictedEmpty _ => Done (emptyOf ir.head)
                     TestStands => Internal (MkIce InPlanCatalogue (Unproduced ShapeNotOneBlock (SubjectDecl path)))) $ \arrivals =>
        case probeTerm NoParentHolds ir.head arrivals (heading (envOf cs) (checkParent k)) (relRef cs (checkParent k)) (neToList (pairedPositions k))
                       (map underArrival parentSel) (neToList key) of
          Found (kh ** term) =>
            mapOutcome (MkProbeReady (declaredRef cs (checkPath k)) (declName (envOf cs) (checkChild k)) kh term) (demandsOfRel deps w.scans w.path w.at term)
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
      [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MWrite (SubjectRelation (declName (envOf cs) (checkChild k))))))
      _ => refuseAt w.at (NotImplemented PlanProbeOverSeveralInserts)
  ProbeBothWays _ => refuseAt w.at (NotImplemented PlanLockingProbe)
probeReady _ _ _ w _ (MkCommitProbe k SeekChildrenOfLeavers) = case checkObligation k of
  ProbeThroughDefinitions =>
    refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
  _ => refuseAt w.at (NotImplemented PlanChildrenProbe)

-- A semijoin required of every submitted row holds exactly when its antijoin is empty.
-- Substitute away the predicate's one-row term, retaining every typed equality.
data GuardReady = Unguarded | MatchRequired AC.RelRef Violation ProbeTerm

decisionOf : Dependencies -> (cs : CheckedSchema) -> WriteIR -> Nat -> List Change -> Outcome (GuardReady, List Change)
decisionOf _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs w 1 [MkChange op th target ih
                         input@(Join _ (AtomsSnoc AtomsNil (AtomRows _ _)) [] _ BagHead _)
                         [MkRowPred _
                           (DJoin DSemi (Join one AtomsNil [] un SetHead _)
                             (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ ph _ _))) terms _ SetHead _) SemiOut _)] asg] =
  andThen (relationAt cs (relRefName target)) $ \owner =>
      let under : Subst [ph, one, ih] [ph, ih]
          under = SubstKeep (SubstRow un (SubstThin ThinId))
          parent = mkJoin ph (AtomsSnoc AtomsNil (AtomRel ref)) (map (substExpr under) terms)
                     (identityProj {ctx = [ih]} ph) BagHead
          inputKey : Column cs owner -> Lookup Nat
          inputKey c = indexWhere (\a => isAuthored (columnName cs c) a.attributeName) ih.attributes in
      case everyFound inputKey (neToList (primaryKey cs owner)) of
        Missing => refuseAt w.at (NotImplemented GuardOnUnsubmittedKey)
        Found ks => case keyHeadOf ih ks of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectDecl w.path)))
          Found (kh ** proj) =>
            let body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet ih (MkLetIx 0 Refl))) [] proj BagHead
                term = mkLet (mkDJoin DAnti input parent AntiOut) body
                v = MkViolation (ViolatesGuard w.path.declName)
                          (spell (Fixed GuardConstraint)) (declName (envOf cs) owner) in
            mapOutcome (\ds => (MatchRequired (AC.MkRelRef (relRefName ref)) v (MkProbeTerm kh term ds),
                                 [MkChange op th target ih input [] asg]))
                       (demandsOfRel deps w.scans w.path w.at term)
decisionOf _ _ w _ _ = refuseAt w.at (NotImplemented SplitReadBeyondSemijoin)

-- A split change made ready: its index, its input's heading and the read of its stored rows.
record SplitReady where
  constructor MkSplitReady
  change : Nat
  read : ProbeTerm

-- A change written from stored rows (Analysis.Catalogue's split read): its input read by its own statement, and the
-- change itself fed by that read's rows, as a parameter-fed change is by its parameter's. Only an unguarded change is
-- split this way; a guarded parameter-fed one is the guard decision's (decisionOf).
splitChanges : Dependencies -> WriteIR -> (split : List Nat) -> List Change -> Outcome (List SplitReady, List Change)
splitChanges deps w split cs = go 0 0 cs
  where
    go : Nat -> Nat -> List Change -> Outcome (List SplitReady, List Change)
    go _ _ [] = Done ([], [])
    go i n (c@(MkChange op th target ih input guards asg) :: rest) =
      if not (elem i split) then mapOutcome (\(ss, cs') => (ss, c :: cs')) (go (S i) n rest)
      else case guards of
        (_ :: _) => refuseAt w.at (NotImplemented GuardedChangeFromStoredRows)
        [] =>
          let fed = mkJoin ih (AtomsSnoc AtomsNil (AtomRows (RowsOfParam (show (MkSplitRows n))) ih)) [] (identityProj {ctx = []} ih) BagHead in
          andThen (demandsOfRel deps w.scans w.path w.at input) $ \ds =>
          mapOutcome (\(ss, cs') => (MkSplitReady i (MkProbeTerm ih input ds) :: ss, MkChange op th target ih fed [] asg :: cs'))
            (go (S i) (S n) rest)

||| A write's read-back made ready: optimized as a read is (Opt.Passes.optimizeRead), a flat root, its demands read off
||| the term that runs.
record ReadBackReady where
  constructor MkReadBackReady
  name : UserName
  sizes : SizeEnv
  head : Heading
  term : Rel [] [] head
  demands : List SeekDemand

readBackReady : Dependencies -> CheckedSchema -> LogicalSet -> WriteIR -> ReadBack -> Outcome ReadBackReady
readBackReady deps cs ls w (MkReadBack n ty plan) =
  andThen (optimizeRead (declaredCallBounds cs) (map extentOf (relationsIR ls)) (MkReadIR w.path w.at Many w.params ty plan Unpaged [] w.scans)) $ \o =>
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h} root _ NoChildren) _ _ _ =>
      mapOutcome (MkReadBackReady n (optimizedSizes o) h root) (demandsOfRel deps w.scans path at root)
    _ => refuseAt w.at (NotImplemented PlanNestedReadBack)

readBackDemands : List ReadBackReady -> List SeekDemand -> List SeekDemand
readBackDemands [] ws = ws
readBackDemands (rb :: rbs) ws = rb.demands ++ readBackDemands rbs ws

-- A proved write made ready: the post-lock decision, its changes, then the commit-time probes.
record WriteReady (0 views : PolicyViews) where
  constructor MkWriteReady
  proved : ProvedWrite views
  admission : GuardReady
  splits : List SplitReady
  changes : List ChangeReady
  probes : List ProbeReady
  readBacks : List ReadBackReady

writeReady : Dependencies -> (cs : CheckedSchema) -> LogicalSet -> AC.Catalogue -> List (SetWiseCheck cs) -> ProvedWrite v
          -> Outcome (WriteReady v)
writeReady deps cs ls cat checks pw =
  let w = provedWriteIR pw in
  case writePartsOf cat w.path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl w.path)))
    Found st =>
      if length st.changes /= length (writeChanges w)
        then Internal (MkIce InPlanCatalogue (LengthsDiffer PairChanges (SubjectDecl w.path)))
        else
          andThen (decided st.splitChanges (writeChanges w)) $ \(admission, splits, changes) =>
          andThen (gatherAll (\(i, (f, c)) => changeReady deps w.scans cs w.at w.path i f c)
                             (zip [0 .. length st.changes] (zip st.changes changes))) $ \irs =>
          andThen (mapOutcome concat (gatherAll (probeReady deps cs ls w (insertsOf irs)) (commitProbesOf (definitionsOf ls) checks w))) $ \prs =>
          mapOutcome (MkWriteReady pw admission splits irs prs) (gatherAll (readBackReady deps cs ls w) w.readBacks)
  where
    -- the changes the catalogue reads stored rows for: a lone guarded change's read is the guard decision's, every
    -- other such change is written from its split read
    decided : List Nat -> List Change -> Outcome (GuardReady, List SplitReady, List Change)
    decided split changes = case changes of
      [MkChange _ _ _ _ _ (_ :: _) _] => mapOutcome (\(g, cs') => (g, [], cs')) (decisionOf deps cs (provedWriteIR pw) (length split) changes)
      _ => mapOutcome (\(ss, cs') => (Unguarded, ss, cs')) (splitChanges deps (provedWriteIR pw) split changes)

foreignKeyDemands : List ForeignKeyReady -> List SeekDemand -> List SeekDemand
foreignKeyDemands [] ws = ws
foreignKeyDemands (fk :: fks) ws = fk.probe.demands ++ foreignKeyDemands fks ws

inputDemands : List InputCheckReady -> List SeekDemand -> List SeekDemand
inputDemands [] ws = ws
inputDemands (cc :: ccs) ws = cc.probe.demands ++ inputDemands ccs ws

conflictDemands : ConflictReady -> List SeekDemand -> List SeekDemand
conflictDemands KeyAlone ws = ws
conflictDemands (ReplayProbe p) ws = p.demands ++ ws
conflictDemands (ReplaceProbe _ p) ws = p.demands ++ ws

-- An insert's demands, in the order its plan splits them: its query's, each foreign key probe's, its conflict probe's.
oneInsertDemands : InsertReady -> List SeekDemand -> List SeekDemand
oneInsertDemands ir ws = ir.demands ++ foreignKeyDemands ir.foreignKeys (conflictDemands ir.conflict (inputDemands ir.inputChecks (appendDemands ir.append ws)))

oneChangeDemands : ChangeReady -> List SeekDemand -> List SeekDemand
oneChangeDemands (InsertChange ir) ws = oneInsertDemands ir ws
oneChangeDemands (KeyedChange kr) ws = kr.demands ++ appendDemands kr.remove ws

insertDemands : List ChangeReady -> List SeekDemand -> List SeekDemand
insertDemands [] ws = ws
insertDemands (ir :: irs) ws = oneChangeDemands ir (insertDemands irs ws)

probeDemands : List ProbeReady -> List SeekDemand -> List SeekDemand
probeDemands [] ws = ws
probeDemands (p :: ps) ws = p.demands ++ probeDemands ps ws

splitDemands : List SplitReady -> List SeekDemand -> List SeekDemand
splitDemands [] ws = ws
splitDemands (s :: ss) ws = s.read.demands ++ splitDemands ss ws

guardDemands : GuardReady -> List SeekDemand -> List SeekDemand
guardDemands Unguarded ws = ws
guardDemands (MatchRequired _ _ p) ws = p.demands ++ ws

guardSources : GuardReady -> List AC.RelRef
guardSources Unguarded = []
guardSources (MatchRequired src _ _) = [src]

writesDemands : List (WriteReady v) -> List SeekDemand -> List SeekDemand
writesDemands [] ws = ws
writesDemands (wr :: wrs) ws =
  guardDemands wr.admission (splitDemands wr.splits (insertDemands wr.changes (probeDemands wr.probes
    (readBackDemands wr.readBacks (writesDemands wrs ws)))))

-- The plan's own key index of a relation, with its position: a native foreign key's parent seek.
keyIndexIn : QualName -> (xs : List Index) -> Lookup (y ** Elem y xs)
keyIndexIn _ [] = Missing
keyIndexIn q (y :: ys) = if y.indexRel == q && isKey y.indexKind then Found (y ** Here)
                         else mapLookup (\(z ** e) => (z ** There e)) (keyIndexIn q ys)
  where
    isKey : IndexKind -> Bool
    isKey KeyIndex = True
    isKey (PlannedIndex _ _) = False

-- A probe planned against the installation's index plan with its own seeks: one SELECT of the shape its caller states,
-- binding the write's parameters as its insert does, its facts the plan's occurrences.
planProbeStmt : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> (params : List StmtParam)
             -> SelectShape (length params) -> (p : ProbeTerm) -> Seeks ixp p.demands -> Outcome (Stmt ixp (length params))
planProbeStmt names sp sz w params shape p seeks =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs w.path w.scans p.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap in
  andThen (planned w.at (planRel inputs p.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => MkStmt (StmtSelect p.statement) p.advice p.advised occs []) (projected statement shape pr.entry)

-- A native foreign key's facts: its violation (its DDL name, its relation, its disclosure), the parent's key seek
-- PostgreSQL's ri_FastPathCheck makes, FOR KEY SHARE, and its probe.
nativeCheck : {ixp : IndexPlan} -> {0 ar : Nat} -> IndexNames ixp.indexes -> Spelling -> NativeFk -> Stmt ixp ar
           -> Outcome (NativeCheck ixp ar)
nativeCheck names sp inc probe =
  andThen (sp.constraintIdent inc.fkConstraint) $ \name =>
  case keyIndexIn inc.fkParent ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation inc.fkParent))))
    Found (ix ** member) =>
      let violation = MkViolation (ViolatesConstraint inc.fkConstraint) name inc.fkChild in
      Done (MkNativeCheck violation
              (MkOccurrence (MkOccId 0) (OwnRelation inc.fkParent (catTable sp.catalogue inc.fkParent))
                 (IndexSeek ix member (nameAt names ix member) KeySeek) KeyShare [])
              (MkNativeProbe violation probe))

-- Each foreign key's probe planned, in order, then its native check.
planForeignKeys : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
               -> (params : List StmtParam) -> (fks : List ForeignKeyReady) -> {ws : List SeekDemand}
               -> Seeks ixp (foreignKeyDemands fks ws) -> Outcome (List (NativeCheck ixp (length params)), Seeks ixp ws)
planForeignKeys _ _ _ _ _ [] ss = Done ([], ss)
planForeignKeys names sp sz w params (fk :: fks) ss =
  let (mine, rest) = splitSeeks {xs = fk.probe.demands} ss in
  andThen (planProbeStmt names sp sz w params AsPlanned fk.probe mine) $ \st =>
  andThen (nativeCheck names sp fk.inclusion st) $ \nc =>
  mapOutcome (\(ncs, left) => (nc :: ncs, left)) (planForeignKeys names sp sz w params fks rest)

-- The insert's replay probe runs after it. A put's duplicate probe runs before it.
planConflict : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
            -> (params : List StmtParam) -> QualName -> (c : ConflictReady) -> {ws : List SeekDemand}
            -> Seeks ixp (conflictDemands c ws) -> Outcome (ConflictRead ixp (length params), Seeks ixp ws)
planConflict _ _ _ _ _ _ KeyAlone ss = Done (IdenticalByKey, ss)
planConflict names sp sz w params target (ReplayProbe p) ss =
  let (mine, rest) = splitSeeks {xs = p.demands} ss
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  andThen (planProbeStmt names sp sz w params AsPlanned p mine) $ \st =>
  Done (ReplayIdentical (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) st), rest)
planConflict names sp sz w params target (ReplaceProbe attrs p) ss =
  let (mine, rest) = splitSeeks {xs = p.demands} ss
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  -- a duplicate key in the caller's own rows would let one statement replace its row twice: its probe answers each key
  -- more than one submitted row holds
  andThen (planProbeStmt names sp sz w params DuplicateItems p mine) $ \dup =>
  Done (ReplaceByKey (map (catAttribute sp.catalogue) attrs)
          (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) dup), rest)

inputViolation : Spelling -> QualName -> InputRule -> Outcome Violation
inputViolation sp q (SuppliedComputed a) = mapOutcome (\n => MkViolation (ViolatesComputed q a) n q) (sp.computedCheckIdent q a)
inputViolation sp q (TupleRule c) =
  mapOutcome (\n => MkViolation (ViolatesConstraint c) n q) (sp.constraintIdent c)

planInputChecks : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> (params : List StmtParam) -> QualName
              -> (ccs : List InputCheckReady) -> {ws : List SeekDemand} -> Seeks ixp (inputDemands ccs ws)
              -> Outcome (List (InputCheck ixp (length params)), Seeks ixp ws)
planInputChecks _ _ _ _ _ _ [] ss = Done ([], ss)
planInputChecks names sp sz w params target (cc :: ccs) ss =
  let (mine, rest) = splitSeeks {xs = cc.probe.demands} ss in
  andThen (inputViolation sp target cc.rule) $ \violation =>
  andThen (planProbeStmt names sp sz w params AsPlanned cc.probe mine) $ \st =>
  mapOutcome (\(cs, left) => (MkInputCheck violation st :: cs, left))
    (planInputChecks names sp sz w params target ccs rest)

-- One insert planned: its query planned against the installation's index plan with its own seeks, projected as
-- INSERT INTO <target> (<columns>) <query> ON CONFLICT (<key>) (Plan.Dml); its facts the query's
-- occurrences, the native foreign keys PostgreSQL checks as it writes (each with its probe), and how it meets a stored
-- row of a submitted key.
-- An insert appending to a family planned, before the insert: its owners locked in key order, its new members'
-- positions checked against their owners' counts, then its owners advanced (Plan.Dml's DmlLockOwners, DmlAppendCheck
-- and DmlAdvance), each over its own planned rows: the arrivals' groups, or the new members (the arrivals the member
-- relation does not hold by its key, read after the locks, so a replay advances nothing). One keyed update an owner,
-- each member read once: O(1) work per appended member, whatever its family holds.
planAppend : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> (params : List StmtParam)
          -> (change : Nat) -> AdvanceDirection -> (a : AppendReady) -> {ws : List SeekDemand} -> Seeks ixp (appendDemands a ws)
          -> Outcome (List (PlannedStmt ixp (length params)), Seeks ixp ws)
planAppend _ _ _ _ _ _ _ NoAppend ss = Done ([], ss)
planAppend names sp sz w params change direction (Appends fa groups fresh) ss =
  let (gSeeks, rest1) = splitSeeks {xs = groups.demands} ss
      (fSeeks, rest) = splitSeeks {xs = fresh.demands} rest1
      statement = paramSpelling sp WriterClaims params
      col = catAttribute sp.catalogue . Authored
      owner = catTable sp.catalogue fa.owner
      group = map (\(m, o) => (col m, col o)) fa.group
      count = col (head fa.ends).end in
  case keyIndexIn fa.owner ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation fa.owner))))
    Found (ix ** member) =>
      let ixName = nameAt names ix member in
      andThen (planned w.at (planRel (MkPlanInputs w.path w.scans groups.demands gSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap) groups.term)) $ \gp =>
      andThen (planned w.at (planRel (MkPlanInputs w.path w.scans fresh.demands fSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap) fresh.term)) $ \fp =>
      andThen (occurrencesOf ixp gp.entry) $ \gOccs =>
      andThen (occurrencesOf ixp fp.entry) $ \fOccs =>
      andThen (sp.constraintIdent (ConstraintDecl fa.sequence)) $ \seqName =>
      let violation = MkViolation (ViolatesConstraint (ConstraintDecl fa.sequence)) seqName fa.member in
      andThen (projected (projectDml statement (DmlLockOwners owner (MkOccId gp.nextFree) ix ixName member group count) gp.entry) gOccs) $ \lock =>
      andThen (case fa.positions of
                 CheckPositions p =>
                   mapOutcome (\st => [AppendCheck change violation st])
                     (projected (projectDml statement (DmlAppendCheck owner (MkOccId fp.nextFree) ix ixName member group (col p) count) fp.entry) fOccs)
                 UnpositionedMembers => Done []) $ \checks =>
      mapOutcome (\advance => (AppendRun change lock :: checks ++ [AppendRun change advance], rest))
        (projected (projectDml statement (DmlAdvance owner (MkOccId fp.nextFree) ix ixName member group (map endOf fa.ends) direction) fp.entry) fOccs)
  where
    projected : DmlProjection (length params) -> List (Occurrence ixp) -> Outcome (Stmt ixp (length params))
    projected (DmlProjected s a adv) occs = Done (MkStmt s a adv occs [])
    projected (DmlFailed (TermRefused rs)) _ = Refused rs
    projected (DmlFailed (TermInternal ice)) _ = Internal ice
    projected (DmlFailed _) _ = Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    endOf : EndSpell -> OwnerEnd
    endOf e = MkOwnerEnd (catAttribute sp.catalogue (Authored e.end)) (case (e.monoid, e.step) of
      (_, StepCounted) => AdvanceCount
      (MonoidMax, StepValued v) => AdvanceMax (catAttribute sp.catalogue (Authored v)) e.identity
      (_, StepValued v) => AdvanceSum (catAttribute sp.catalogue (Authored v)))

planInsert : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
          -> (params : List StmtParam) -> (ir : InsertReady) -> {ws : List SeekDemand} -> Seeks ixp (oneInsertDemands ir ws)
          -> Outcome (List (PlannedStmt ixp (length params)), Seeks ixp ws)
planInsert names sp sz w params ir ss =
  let (seeks, afterQuery) = splitSeeks {xs = ir.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs w.path w.scans ir.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap in
  andThen (planned w.at (planRel inputs ir.term)) $ \pr =>
  andThen (columnsOf ir.written.attributes) $ \cols =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (planForeignKeys names sp sz w params ir.foreignKeys afterQuery) $ \(checks, afterKeys) =>
  andThen (planConflict names sp sz w params ir.target ir.conflict afterKeys) $ \(conflict, afterConflict) =>
  andThen (planInputChecks names sp sz w params ir.target ir.inputChecks afterConflict) $ \(inputChecks, afterChecks) =>
  andThen (planAppend names sp sz w params ir.change Appending ir.append afterChecks) $ \(appends, rest) =>
  andThen (keyIdents ir.head ir.keyColumns) $ \keys =>
  let onKey = case conflict of
        ReplaceByKey attrs _ => ReplaceConflict keys attrs
        _ => SkipConflict keys in
  case projectDml statement (DmlInsert (catTable sp.catalogue ir.target) (MkOccId pr.nextFree) cols onKey NoRowsReturned (shapeOf cols ir.arity)) pr.entry of
    DmlFailed (TermRefused rs) => Refused rs
    DmlFailed (TermInternal ice) => Internal ice
    DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    DmlProjected stmt advice adv =>
      Done (appends ++ [ChangeStmt ir.change (InsertRows (arityOf keys ir.arity) OnPrimaryKey conflict inputChecks)
                         (MkStmt stmt advice adv occs ir.fact.binds) checks], rest)
  where
    keyIdents : Heading -> List Nat -> Outcome (List1 SqlIdent)
    keyIdents h ks = case everyFound (\k => mapLookup (\a => catAttribute sp.catalogue a.attributeName) (indexList k h.attributes)) ks of
      Found (k :: more) => Done (k ::: more)
      _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation ir.target)))
    -- the statement's arity: one row, or a batch in its key's order
    arityOf : List1 SqlIdent -> InsertArity -> WriteArity
    arityOf _ OneRowInsert = OneRowWritten
    arityOf keys (BatchInsert _) = InKeyOrder keys
    -- a spelled order's terms over the SELECT's items, given in the written columns' order: a written key column its
    -- item, a computed one its term over the items (each written column by its item)
    spelledOrder : List1 SqlIdent -> List1 KeySpelling -> List1 (SqlExpr (length params) NotNull) -> Either ProjectionFault (List1 (SqlExpr (length params) NotNull))
    spelledOrder cols (k ::: ks) items = case (keyTerm k, traverseKeys ks) of
        (Right e, Right es) => Right (e ::: es)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
        itemOf : SqlIdent -> SqlExpr (length params) NotNull
        itemOf n = case lookupAssoc n (zip (forget cols) (forget items)) of
          Found e => e
          Missing => EUnqualCol n
        keyTerm : KeySpelling -> Either ProjectionFault (SqlExpr (length params) NotNull)
        keyTerm (WrittenKey p) = case indexList p (forget items) of
          Found e => Right e
          Missing => Left (WrittenKeyPast p)
        keyTerm (ComputedKey spell') = case spell'.spellOver sp.catalogue itemOf of
          Done e => Right e
          Refused rs => Left (TermRefused rs)
          Internal ice => Left (TermInternal ice)
        traverseKeys : List KeySpelling -> Either ProjectionFault (List (SqlExpr (length params) NotNull))
        traverseKeys [] = Right []
        traverseKeys (x :: xs) = case (keyTerm x, traverseKeys xs) of
          (Right e, Right es) => Right (e :: es)
          (Left why, _) => Left why
          (_, Left why) => Left why
    -- the SELECT's shape: as planned for one row or a query that orders itself, else ordered by its spelled key terms
    shapeOf : List1 SqlIdent -> InsertArity -> SelectShape (length params)
    shapeOf _ OneRowInsert = AsPlanned
    shapeOf _ (BatchInsert QueryOrdered) = AsPlanned
    shapeOf cols (BatchInsert (SpelledOrder ks)) = OrderedByItems (spelledOrder cols ks)

    columnsOf : List Attribute -> Outcome (List1 SqlIdent)
    columnsOf [] = Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation ir.target)))
    columnsOf (a :: as) = Done (catAttribute sp.catalogue a.attributeName ::: map (\b => catAttribute sp.catalogue b.attributeName) as)

-- An update or delete by key planned as ONE statement, one snapshot (Plan.Dml's DmlKeyed prints it and its advice):
-- its input rows in their key's order, the change reaching each stored row by the relation's key index, and the
-- submitted keys no stored row held or submitted twice, its rows (the lowering refuses the call on any). The target's
-- alias is the statement's next free number.
planKeyed : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> (params : List StmtParam)
         -> (kr : KeyedReady) -> {ws : List SeekDemand} -> Seeks ixp (kr.demands ++ appendDemands kr.remove ws)
         -> Outcome (List (PlannedStmt ixp (length params)), Seeks ixp ws)
planKeyed names sp sz w params kr ss =
  let (seeks, afterKeyed) = splitSeeks {xs = kr.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs w.path w.scans kr.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap in
  andThen (planned w.at (planRel inputs kr.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (planAppend names sp sz w params kr.change Removing kr.remove afterKeyed) $ \(removes, rest) =>
  case keyIndexIn kr.target ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation kr.target))))
    Found (ix ** member) =>
      let col = \n => catAttribute sp.catalogue n
          change = case kr.kind of
            SetColumns sets => SetKeyed (map col sets)
            DeleteRows => DeleteKeyed
            DeleteUnderRows => DeleteUnderKeyed
          keyRef = PrimaryKeyOf kr.target in
      andThen (sp.constraintIdent keyRef) $ \keyName =>
      let violation = MkViolation (ViolatesConstraint keyRef) keyName kr.target
          refusals = MkKeyedRefusals violation violation
          arity = if kr.fact.oneRow then OneRowWritten else InKeyOrder (map col kr.key)
          access = case kr.kind of
            SetColumns _ => UpdateByKey arity NonKeyColumns refusals
            DeleteRows => DeleteByKey arity refusals
            DeleteUnderRows => DeleteByKey arity refusals in
      case projectDml statement (DmlKeyed (catTable sp.catalogue kr.target) (MkOccId pr.nextFree) ix (nameAt names ix member)
                                          member (map col kr.key) change) pr.entry of
        DmlProjected stmt advice adv => Done (removes ++ [ChangeStmt kr.change access (MkStmt stmt advice adv occs kr.fact.binds) []], rest)
        DmlFailed (TermRefused rs) => Refused rs
        DmlFailed (TermInternal ice) => Internal ice
        DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

planInserts : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
           -> (params : List StmtParam) -> (irs : List ChangeReady) -> {ws : List SeekDemand}
           -> Seeks ixp (insertDemands irs ws) -> Outcome (List (PlannedStmt ixp (length params)), Seeks ixp ws)
planInserts _ _ _ _ _ [] ss = Done ([], ss)
planInserts names sp sz w params (InsertChange ir :: irs) ss =
  andThen (planInsert names sp sz w params ir ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st ++ sts, left)) (planInserts names sp sz w params irs rest)
planInserts names sp sz w params (KeyedChange kr :: irs) ss =
  andThen (planKeyed names sp sz w params kr ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st ++ sts, left)) (planInserts names sp sz w params irs rest)

-- One commit-time probe planned against the installation's index plan with its own seeks: its statement the
-- arrivals no parent holds (SELECT, the antijoin a NOT EXISTS over the parent's planned seek), binding the write's
-- parameters as its insert does; its facts the plan's occurrences (the parent's seek unlocked: a plain probe), and
-- the violation a returned row is a counterexample of.
planProbe : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
         -> (params : List StmtParam) -> (p : ProbeReady) -> Seeks ixp p.demands -> Outcome (PlannedProbe ixp (length params))
planProbe names sp sz w params p seeks =
  andThen (sp.constraintIdent p.inclusion) $ \name =>
  mapOutcome (MkPlannedProbe (MkViolation (ViolatesConstraint p.inclusion) name p.child))
    (planProbeStmt names sp sz w params AsPlanned (MkProbeTerm p.head p.term p.demands) seeks)

planProbes : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
          -> (params : List StmtParam) -> (ps : List ProbeReady) -> {ws : List SeekDemand}
          -> Seeks ixp (probeDemands ps ws) -> Outcome (List (PlannedProbe ixp (length params)), Seeks ixp ws)
planProbes _ _ _ _ _ [] ss = Done ([], ss)
planProbes names sp sz w params (p :: ps) ss =
  let (mine, rest) = splitSeeks {xs = p.demands} ss in
  andThen (planProbe names sp sz w params p mine) $ \st =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planProbes names sp sz w params ps rest)

-- Each split read planned, in change order: one SELECT of its stored rows, projecting its heading.
planSplits : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> (params : List StmtParam)
          -> (ss : List SplitReady) -> {ws : List SeekDemand}
          -> Seeks ixp (splitDemands ss ws) -> Outcome (List (SplitRead ixp (length params)), Seeks ixp ws)
planSplits _ _ _ _ _ [] ss = Done ([], ss)
planSplits names sp sz w params (s :: rest) seeks =
  let (mine, others) = splitSeeks {xs = s.read.demands} seeks in
  andThen (planProbeStmt names sp sz w params AsPlanned s.read mine) $ \st =>
  mapOutcome (\(rs, left) => (MkSplitRead s.change s.read.head st :: rs, left)) (planSplits names sp sz w params rest others)

-- One read-back planned against the installation's index plan with its own seeks: a read's SELECT under the reader's
-- claims, binding the write's call parameters, its facts the plan's occurrences.
planReadBack : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> WriteIR -> (rb : ReadBackReady)
            -> Seeks ixp rb.demands -> Outcome (PlannedReadBack ixp)
planReadBack names sp w rb seeks =
  let params = stmtParamsOf w.params
      statement = paramSpelling sp ReaderClaims params
      inputs = MkPlanInputs w.path w.scans rb.demands seeks (topSizes rb.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap in
  andThen (planned w.at (planRel inputs rb.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => MkPlannedReadBack rb.name rb.head params p.statement p.advice p.advised occs) (projected statement AsPlanned pr.entry)

planReadBacks : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> WriteIR
             -> (rbs : List ReadBackReady) -> {ws : List SeekDemand}
             -> Seeks ixp (readBackDemands rbs ws) -> Outcome (List (PlannedReadBack ixp), Seeks ixp ws)
planReadBacks _ _ _ [] ss = Done ([], ss)
planReadBacks names sp w (rb :: rbs) ss =
  let (mine, rest) = splitSeeks {xs = rb.demands} ss in
  andThen (planReadBack names sp w rb mine) $ \b =>
  mapOutcome (\(bs, left) => (b :: bs, left)) (planReadBacks names sp w rbs rest)

planGuard : {ixp : IndexPlan} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> (ix : ProgramIx cat dp)
         -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> (params : List StmtParam)
         -> (g : GuardReady) -> {ws : List SeekDemand} -> Seeks ixp (guardDemands g ws)
         -> Outcome (Decision ixp rp ix (length params), Seeks ixp ws)
planGuard _ _ _ _ _ _ _ Unguarded ss = Done (Direct, ss)
planGuard rp ix names sp sz w params (MatchRequired src v p) ss with (lockedAtEntry rp ix src) proof ok
  _ | False = refuseAt w.at (NotImplemented GuardWithoutSourceLock)
  _ | True =
    let (mine, rest) = splitSeeks {xs = p.demands} ss in
    mapOutcome (\st => (Require src ok v st, rest)) (planProbeStmt names sp sz w params AsPlanned p mine)

planWrites : {ixp : IndexPlan} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> IndexNames ixp.indexes -> Spelling
          -> SizeEnv -> (wrs : List (WriteReady v)) -> {ws : List SeekDemand}
          -> Seeks ixp (writesDemands wrs ws) -> Outcome (List (PlannedWrite v ixp cat rp))
planWrites _ _ _ _ [] _ = Done []
planWrites rp names sp sz (wr :: wrs) ss =
  let w = provedWriteIR wr.proved
      params = stmtParamsOf w.params
                 ++ concatMap (\(n, s) => map (SplitColumn n) s.read.head.attributes) (zip [0 .. length wr.splits] wr.splits) in
  case programIx rp (provedWriteRef wr.proved).path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (provedWriteRef wr.proved).path)))
    Found ix =>
      andThen (planGuard rp ix names sp sz w params wr.admission ss) $ \(decision, afterDecision) =>
      andThen (planSplits names sp sz w params wr.splits afterDecision) $ \(splits, afterSplits) =>
      andThen (planInserts names sp sz w params wr.changes afterSplits) $ \(sts, afterInserts) =>
      andThen (planProbes names sp sz w params wr.probes afterInserts) $ \(probes, afterProbes) =>
      andThen (planReadBacks names sp w wr.readBacks afterProbes) $ \(backs, rest) =>
      mapOutcome (MkPlannedWrite (provedWriteRef wr.proved) w ix (provedWriteProofs wr.proved) params decision splits sts probes backs ::)
        (planWrites rp names sp sz wrs rest)

||| Every proved program of the catalogue planned, every refusal gathered: each read made ready (optimized) and each||| write's statements made ready, then the installation's one index plan over the demands of exactly the terms that
||| run (the reads' ready terms, the writes' inserted queries, the writes' own target reads), then each read and each||| write planned against it with the seeks that plan made for it.
export
planCatalogue : CheckedSchema -> LogicalSet -> (ap : AccessProofs) -> Spelling -> ImportViews
             -> Outcome (PlannedCatalogue ap)
planCatalogue cs ls ap sp iv =
  andThen (dependenciesOf cs) $ \deps =>
  andThen (orderedChecks cs) $ \checks =>
  andThen (catalogueOf cs checks ls) $ \cat =>
  andThen (planLocks cat) $ \prior =>
  andThen (gatherAll (ready deps cs ls) (provedReads ap)) $ \rds =>
  andThen (gatherAll (writeReady deps cs ls cat checks) (provedWrites ap)) $ \wrs =>
  andThen (guardLocks (concatMap (guardSources . admission) wrs) prior) $ \rp =>
  let ws = concatMap writeDemands (writes (logicalPrograms ls))
      sz = catalogueSizes (\_ => NoRowBound) (map extentOf (relationsIR ls)) in
  andThen (planIndexes (keyIndexesOf cs) deps (allDemands rds (writesDemands wrs ws))) $ \(MkPlanned ixp seeks) =>
  andThen (namesOf sp.indexName ixp.indexes) $ \names =>
  andThen (planAll names sp iv rds seeks) $ \(reads, rest) =>
  mapOutcome (MkPlannedCatalogue ixp names reads cat rp) (planWrites rp names sp sz wrs rest)
  where
    -- The catalogue's writes, whose own target reads the index plan serves.
    writes : List LogicalProgram -> List WriteIR
    writes [] = []
    writes (WriteLogical w :: ps) = w :: writes ps
    writes (ReadLogical _ :: ps) = writes ps
