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
||| form Plan.Rel does not plan yet are refused NotImplemented at the program's node. A guarded write's decision
||| precedes its changes under the program's own proved lock plan.
module Grizzle.Plan.Catalogue

import Decidable.Equality
import Data.List
import Data.Vect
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
import Grizzle.Logical.Program
import Grizzle.Check.Program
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
import Grizzle.Plan.Statement
import Grizzle.Sql.PlPgSql
import Grizzle.Plan.WriteFacts
import Grizzle.Plan.Dml
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Existence
import Grizzle.Logical.Tuple
import Grizzle.Check.Schema.Computed
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Logical.SetWiseCheck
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
  statement : DeclPath -> StatementSpelling
  indexName : Index -> Outcome QualIdent
  ||| A declared constraint's name as the DDL spells it (Ddl.ConstraintName.constraintIdent), the name a refusal of
  ||| its violation carries.
  constraintIdent : ConstraintRef -> Outcome SqlIdent
  ||| A computed attribute's check of a given value, by its relation and attribute
  ||| (Ddl.ConstraintName.computedCheckIdent): the name a write raises 23514 under.
  computedCheckIdent : QualName -> String -> Outcome SqlIdent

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

-- A late lock would move a split read across its declared lock point.
lockedAtEntry : RobustPlan cat -> ProgramIx cat dp -> AC.RelRef -> Bool
lockedAtEntry rp ix src =
  lockPointOf rp ix == 0 && any (\t => takeGroup t == WholeRelation src) (lockTakes rp ix)

data Decision : IndexPlan -> RobustPlan cat -> ProgramIx cat dp -> Type where
  Direct : Decision p rp ix
  Require : (source : AC.RelRef) -> (0 underLock : lockedAtEntry rp ix source = True)
         -> Violation -> Stmt p -> Decision p rp ix

||| A write planned: the program (its reference, its IR), its position in the installation's catalogue (the index its lock
||| statement is proved for), the proofs of every principal serving it, and its statements in Analysis.Catalogue's
||| order, each its part's typed facts (Plan.Statement.PlannedStmt). Built by the planner alone.
export
record PlannedWrite (0 views : PolicyViews) (plan : IndexPlan) (cat : AC.Catalogue) (rp : RobustPlan cat) where
  constructor MkPlannedWrite
  ref : ProgramRef
  ir : WriteIR
  ix : ProgramIx cat ref.path
  proved : NonEmpty (WriteProof views ref)
  decision : Decision plan rp ix
  statements : List (PlannedStmt plan)

export
writeRef : PlannedWrite v p c rp -> ProgramRef
writeRef = (.ref)

export
writeIR : PlannedWrite v p c rp -> WriteIR
writeIR = (.ir)

export
writeProofs : (w : PlannedWrite v p c rp) -> NonEmpty (WriteProof v (writeRef w))
writeProofs w = w.proved

export
writeStatements : PlannedWrite v p c rp -> List (PlannedStmt p)
writeStatements w = case w.decision of
  Direct => w.statements
  Require _ _ v s => GuardBeforeEffects v s :: w.statements

||| The write's program in the installation's catalogue, the index its lock statement is proved for.
export
writeProgramIx : (w : PlannedWrite v p c rp) -> ProgramIx c (writeRef w).path
writeProgramIx w = w.ix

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
catalogueIndexNames : PlannedCatalogue ap -> List (Index, QualIdent)
catalogueIndexNames = indexNames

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
planned at (Left RegionUnclosed) = refuseAt at (NotImplemented "planning a read whose selection admits no row")
planned at (Left _) = Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))

-- A term Logical.Sql refuses to spell is the author's (its refusals); every other fault is the planner's own error.
projected : PlanEntry ip h -> Outcome (SelectStmt, Advice)
projected e = case projectPlan e of
  Projected s a => Done (s, a)
  ProjectionFailed (TermRefused rs) => Refused rs
  ProjectionFailed (TermInternal ice) => Internal ice
  ProjectionFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting WholeInstallation))

-- The atom sizes of a read's outermost term: no let binding encloses it.
topSizes : SizeEnv -> AtomSizes
topSizes sz = MkAtomSizes (const (Unknown UnreadableView)) sz.callRows sz.relationRows

-- The installation's index names, each spelled once (Spelling.indexName, Ddl's), aligned with its plan's list, so
-- an index of the plan has its name by its position there (Analysis.Index.seekMember).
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
  andThen (optimizeProgram (declaredCallBounds cs) (map extentOf (relationsIR ls)) (ReadLogical (provedReadIR pr))) $ \o =>
  case (optimizedProgram o, optimizedRelations o) of
    (ReadLogical ir@(MkReadIR path at _ _ _ (MkNestedPlan {h} root order NoChildren) Unpaged), r :: _) =>
      mapOutcome (\ds => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes r) h root ds)
        (demandsOfRel deps path at root)
    (ReadLogical (MkReadIR _ at _ _ _ (MkNestedPlan _ _ (Child _ _ _ _)) _), _) =>
      refuseAt at (NotImplemented "planning a nested read")
    (ReadLogical (MkReadIR _ at _ _ _ _ (Paged _)), _) => refuseAt at (NotImplemented "planning a paged read")
    _ => Internal (MkIce InPlanCatalogue (Rejected ReadKindChanged (SubjectDecl (provedReadRef pr).path)))

-- A read's parameters in $n order: each scalar parameter one, each field of a relation parameter one array.
stmtParamsOf : List ParamSpec -> List StmtParam
stmtParamsOf = concatMap (\p => case p of
  ScalarParam n t => [ScalarArg n t]
  RowsParam n h => map (RowsField n) h.attributes)

-- The $n of each binding, by its position in the statement's parameters. A name the statement does not bind is an
-- internal error: its terms are its program's own, so it binds every name they read.
export
scalarAt : List StmtParam -> String -> Outcome (SqlExpr NotNull)
scalarAt ps n = go 0 ps
  where
    go : Nat -> List StmtParam -> Outcome (SqlExpr NotNull)
    go _ [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go k (ScalarArg m _ :: rest) = if m == n then Done (EParam k) else go (S k) rest
    go k (_ :: rest) = go (S k) rest

export
rowsAt : List StmtParam -> String -> Heading -> Outcome (List1 (SqlExpr NotNull))
rowsAt ps n _ = case go 0 ps of
  (x :: xs) => Done (x ::: xs)
  [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
  where
    go : Nat -> List StmtParam -> List (SqlExpr NotNull)
    go _ [] = []
    go k (RowsField m _ :: rest) = if m == n then EParam k :: go (S k) rest else go (S k) rest
    go k (_ :: rest) = go (S k) rest

-- Every relation occurrence of a region's chosen plan, with its owner, probe and scan predicates; a fence's
-- occurrences are its chosen plan's. A seek's index is its scan's own element of the installation's index plan.
occurrencesIn : {n : Nat} -> (ixp : IndexPlan) -> List (FencePlan ixp) -> RegionSql -> (fuel : Nat) -> JoinRegion ixp n -> JoinPlan n
             -> Outcome (List (Occurrence ixp))
occurrencesIn ixp fps sql Z _ _ = Internal (MkIce InPlanCatalogue (FuelRanOut FuelFences))
occurrencesIn ixp fps sql (S fuel) region (Join _ _ _ o i) =
  andThen (occurrencesIn ixp fps sql (S fuel) region o) $ \a =>
  mapOutcome (a ++) (occurrencesIn ixp fps sql (S fuel) region i)
occurrencesIn ixp fps sql (S fuel) region (Scan r k) =
  let rr = relAt region r in
  case indexList k (neToList rr.accesses) of
    Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MAccess WholeInstallation))
    Found acc => scanned rr.source acc
  where
    one : Bits32 -> Owner -> Probe ixp -> Outcome (List (Occurrence ixp))
    one occ owner probe = case scanPredicates fps sql region r of
      Right ps => Done [MkOccurrence occ owner probe Unlocked (map MkScanPredicate ps)]
      Left _ => Internal (MkIce InPlanCatalogue (Rejected PredicateUnspelt WholeInstallation))

    -- A table is read by its own index seek, by its type.
    scanned : (source : RelSource) -> Access ixp n source -> Outcome (List (Occurrence ixp))
    scanned (FencedRel f) _ = case indexList f fps of
      Found fp => occurrencesIn ixp fps sql fuel fp.chosen.region fp.chosen.plan
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MFence WholeInstallation))
    scanned (TableRel occ rel spelled) acc = case acc.scan of
      IndexScan ts => one occ (OwnRelation rel spelled) (IndexSeek ts.index ts.member ts.spelled ts.shape)
    scanned (ParamArrays occ _) _ = one occ StatementRows RowsScan
    scanned (DeltaRows occ _) _ = one occ StatementRows RowsScan
    scanned (ImportView occ v _) _ = one occ (Imported v) RowsScan

-- The occurrences of a planned statement: its one problem's, or every arm's.
occurrencesOf : (ixp : IndexPlan) -> PlanEntry ixp h -> Outcome (List (Occurrence ixp))
occurrencesOf ixp e = case e.node of
  OneProblem pp => occurrencesIn ixp pp.fences pp.sql (S (length pp.fences)) pp.top.region pp.top.plan
  UnionArms arms _ _ =>
    mapOutcome concat (gatherAll (\(_, pp) => occurrencesIn ixp pp.fences pp.sql (S (length pp.fences)) pp.top.region pp.top.plan)
                                 (forget arms))

-- One ready read planned against the installation's index plan with its own seeks there: its statement and advice
-- projected, its parameters bound $1.. by the planner, and the facts of every occurrence of the chosen plan.
planReady : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> (rd : Ready v) -> Seeks ixp rd.demands
         -> Outcome (PlannedRead v ixp)
planReady names sp rd seeks =
  let path = rd.ref.path
      params = stmtParamsOf rd.ir.readParams
      statement = { stmtParam := \n, _ => scalarAt params n } (sp.statement path)
      inputs = MkPlanInputs path rd.demands seeks (topSizes rd.sizes)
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

-- The native foreign keys out of a relation, in declaration order: each native inclusion the check enforces
-- Immediate (on a key's index); one enforced AtCommit is a commit-time probe, and a set-wise one its own. A write's
-- target the catalogue lacks is an internal error, never a relation with no foreign key to check.
export
nativeFksOf : CheckedSchema -> QualName -> Outcome (List NativeFk)
nativeFksOf cs q = case lookupDecl cs DeclRelation q.name of
  Found r => Done (concatMap native (inclusionsOut r))
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))
  where
    native : CheckedInclusion cs -> List NativeFk
    native (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => [MkNativeFk (declaredRef (nativePath i)) (declName (nativeChild i)) (declName (nativeParent i))
                                 (map (\p => (childPos p, parentPos p)) (neToList (nativePairs i)))
                                 (heading (nativeParent i)) (relRef (nativeParent i))]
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
projNamed : (fs : List Attribute) -> (String -> Lookup (AnyExpr ctx)) -> Lookup (Proj ctx fs)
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

givenOf : (fs : List Attribute) -> Assignment ctx fs -> List (String, Given ctx)
givenOf [] AssignNil = []
givenOf (f :: fs) (AssignFrom e rest) = (attributeName f, Written (MkAnyExpr (attributeTy f) e)) :: givenOf fs rest
givenOf (f :: fs) (AssignChecked e rest) = (attributeName f, CheckedGiven (MkAnyExpr (attributeTy f) e)) :: givenOf fs rest
givenOf (f :: fs) (AssignNow _ rest) = (attributeName f, TransactionNow) :: givenOf fs rest
givenOf (f :: fs) (AssignFilled rest) = (attributeName f, NotGiven) :: givenOf fs rest
givenOf (f :: fs) (AssignStamped fill rest) = (attributeName f, StampFilled fill) :: givenOf fs rest
givenOf (f :: fs) (AssignKept rest) = (attributeName f, NotGiven) :: givenOf fs rest

||| A computed column's term spelled over a statement's row, each stored column given by the caller
||| (Check.Schema.Computed.computedSqlOver).
SpellOver : Type
SpellOver = CatalogRender -> (SqlIdent -> SqlExpr NotNull) -> Outcome (SqlExpr NotNull)

-- A relation's computed attributes, each its term over the stored row (the catalogue's Computed role) and its spelling: none, the
-- stored row its whole heading, or the stored row's heading and each.
computedTerms : (cs : CheckedSchema) -> QualName -> (th : Heading) -> Lookup (sh ** List (String, AnyExpr [sh], SpellOver))
computedTerms cs q th = case relationEntry cs q of
  Missing => Missing
  Found r => case concatMap (computedOf r) (neToList (columns r)) of
    [] => Found (th ** [])
    terms => Found (storedHeading cs r ** terms)
  where
    computedOf : (r : Decl cs DeclRelation) -> Column cs r -> List (String, AnyExpr [storedHeading cs r], SpellOver)
    computedOf r c = case columnRole c of
      Computed rt => [(columnName c, MkAnyExpr (columnType c) rt.term, \cat, col => computedSqlOver cat col rt)]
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
  computed : List (String, AnyExpr [stored])
  computedSql : List (String, SpellOver)
  full : Proj [ih] (attributes th)
  given : Proj [ih] (attributes th)
  differs : List (String, Expr [ih] TyBool)
  ||| The attributes the caller gives (written from the input, or given and checked): what an identical replay repeats.
  callerGiven : List String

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
    Stable => False
  transactionTerm _ = False

  transactionArgs : Args ctx ts -> Bool
  transactionArgs ArgNil = False
  transactionArgs (ArgCons x xs) = transactionTerm x && literalArgs xs

-- Read the given term through its input projection before deciding replay identity.
insertRow : (cs : CheckedSchema) -> QualName -> (ih : Heading) -> (th : Heading) -> Assignment [ih] (attributes th)
         -> Subst [ih] ctx
         -> Outcome (Lookup (InsertRow ih th))
insertRow cs q ih th asg through = case computedTerms cs q th of
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))
  Found (sh ** terms) =>
    let gs = givenOf (attributes th) asg in
    case projNamed (attributes sh) (\n => case lookupAssoc n gs of { Found (Written e) => Found e; Found TransactionNow => Found now; _ => Missing }) of
      Missing => Done Missing
      Found written =>
        let sigma : Subst [sh] [ih]
            sigma = SubstRow written (SubstThin (Drop ThinId))
            computedAt : String -> Lookup (AnyExpr [ih])
            computedAt n = mapLookup (\(MkAnyExpr t e) => MkAnyExpr t (substExpr sigma e)) (lookupAssoc n (map (\(a, e, _) => (a, e)) terms))
            fullAt : String -> Lookup (AnyExpr [ih])
            fullAt n = case lookupAssoc n gs of { Found (Written e) => Found e; Found TransactionNow => Found now; _ => computedAt n }
            givenAt : String -> Lookup (AnyExpr [ih])
            givenAt n = case lookupAssoc n gs of
              Found (Written e) => Found e
              Found (CheckedGiven e) => Found e
              Found TransactionNow => Found now
              _ => computedAt n
            checked = concatMap (\(n, g) => case g of { CheckedGiven e => the (List _) [(n, e)]; _ => [] }) gs in
        Done (case (projNamed (attributes th) fullAt, projNamed (attributes th) givenAt, everyFound (differ computedAt) checked) of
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
    differ : (String -> Lookup (AnyExpr [ih])) -> (String, AnyExpr [ih]) -> Lookup (String, Expr [ih] TyBool)
    differ computedAt (n, MkAnyExpr t e) = case computedAt n of
      Found c => case applyFn (FnCompare CmpNe t) [MkAnyExpr t e, c] of
        Found ne => case asTyped TyBool ne of
          IsTyped b => Found (n, b)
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
    Found attrs => case mkHeading ch.relation attrs of
      AttributeTwice _ => Missing
      HeadingOk kh => mapLookup (\p => (kh ** p)) (go kh.attributes)
  where
    go : (fs : List Attribute) -> Lookup (Proj [ch] fs)
    go [] = Found ProjNil
    go (f :: fs) = case lookupColNamed ch (attributeName f) of
      ColFound t c => case asTyped (attributeTy f) (MkAnyExpr t (ECol (MkRowIx 0 Refl) c)) of
        IsTyped e => mapLookup (ProjCons e) (go fs)
        NotTyped _ => Missing
      ColMissing => Missing

||| A probe's term: `let a = (arrivals ▷ σ_pairs parent) in π_named a` (an antijoin: the arrivals no parent row holds) or
||| `let a = (arrivals ⋉ σ_(pairs ∧ differs) parent) in π_named a` (a semijoin: the arrivals some row of it matches and
||| differs from), the arrivals the insert reads, the counterexamples named by the given columns of an arrival.
public export
data ProbeKind = NoParentHolds | StoredRowDiffers

probeTerm : ProbeKind -> (ch : Heading) -> Rel [] [] ch -> (ph : Heading) -> RelRef ph -> List (Nat, Nat)
         -> (differs : List (Expr [ph, ch] TyBool)) -> (named : List Nat) -> Lookup (kh ** Rel [] [] kh)
probeTerm kind ch arrivals ph parentRef pairs differs named =
  case (pairedWith CmpEq ph ch pairs, keyHeadOf ch named) of
    (Found eqs, Found (kh ** proj)) =>
      let parent = mkJoin ph (AtomsSnoc AtomsNil (AtomRel parentRef)) (eqs ++ differs) (identityProj {ctx = [ch]} ph) BagHead
          body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] proj BagHead in
      Found (kh ** mkLet (case kind of
                            NoParentHolds => mkDJoin DAnti arrivals parent AntiOut
                            StoredRowDiffers => mkDJoin DSemi arrivals parent SemiOut) body)
    _ => Missing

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
data ConflictReady = KeyAlone | ReplayProbe ProbeTerm | ReplaceProbe (List1 String) ProbeTerm

||| One key column of a spelled order: a written column (its select-list term), or a computed one (its term over them).
data KeySpelling = WrittenKey SqlIdent | ComputedKey SpellOver

||| How a batch insert puts its rows in its key's order (the order its row locks are taken in, Analysis.Catalogue's
||| KeyOrder): by its planned query's own ORDER BY (every key column one it writes), or by an ORDER BY its SELECT states
||| over its select list, a key column the database computes spelled by its term over the written columns (the key's
||| btree order is its value's, so the rows lock in the key index's order).
data BatchOrder = QueryOrdered | SpelledOrder (List1 KeySpelling)

||| How many rows an insert writes: one (which needs no order), or a batch, put in its key's order.
data InsertArity = OneRowInsert | BatchInsert BatchOrder

data InputRule = SuppliedComputed String | TupleRule ConstraintRef

record InputCheckReady where
  constructor MkInputCheckReady
  rule : InputRule
  probe : ProbeTerm

-- A declared CHECK is on the row PostgreSQL will store, including its computed fields.
-- Substitute the full row into that same checked predicate before projecting the failing input keys.
tupleFailures : (cs : CheckedSchema) -> QualName -> {ih, th : Heading} -> InsertRow ih th
             -> Outcome (List (InputRule, Expr [ih] TyBool))
tupleFailures cs q row = case relationEntry cs q of
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))
  Found r => case decEq (heading r) th of
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation q))))
    Yes eq =>
      let sigma : Subst [th] [ih]
          sigma = SubstRow row.full (SubstThin (Drop ThinId))
          failure : (Decl cs DeclConstraint, TupleCheck (heading r)) -> (InputRule, Expr [ih] TyBool)
          failure (d, tc) = (TupleRule (declaredRef d),
                        exprNot (substExpr sigma (rewrite sym eq in tupleCheckPred tc))) in
      Done (map failure (tupleConstraints r))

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

||| What a keyed change does to the stored rows of its submitted keys: sets some of their caller-written columns, or
||| deletes them.
data KeyedKind = SetColumns (List1 String) | DeleteRows

||| An update or delete of a mutable relation by its key, made ready: its input rows ordered by the key (the order the
||| stored rows are reached and row-locked in), the key's columns (named alike in the input and the relation), and what
||| it does to them.
-- Which keyed operation a change is.
data KeyedKindOf = UpdateOf | DeleteOf

record KeyedReady where
  constructor MkKeyedReady
  change : Nat
  target : QualName
  input : Heading
  term : Rel [] [] input
  key : List1 String
  kind : KeyedKind
  demands : List SeekDemand
  fact : ChangeFact

||| A change made ready: an insert, or an update or delete by key.
data ChangeReady = InsertChange InsertReady | KeyedChange KeyedReady

-- A change made ready to plan as an insert of its input's rows, or its refusal: this slice plans an insert that
-- refuses a key conflict, of one match region (a relation parameter's rows, its parameters, or a join), unguarded.
insertReady : Dependencies -> CheckedSchema -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change
           -> Outcome InsertReady
insertReady deps cs at path i fact c = case (c.op, c.guards, c.input) of
  (InsertOp FirstWriterWins, _, _) => refuseAt at (NotImplemented "planning a first-writer-wins insert")
  (UpdateOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Update) (SubjectDecl path)))
  (DeleteOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
  -- an insert, or a put (INSERT ... ON CONFLICT (key) DO UPDATE, its guarded write's decision taken before it)
  (_, [], Join _ atoms sel proj sob _) =>
    let q = relRefName c.target
        through = throughHead atoms proj in
    andThen (insertRow cs q c.inputHeading c.targetHeading c.assignment through) $ \found => case found of
      Missing => refuseAt at (NotImplemented "planning an insert into a relation with a filled attribute other than a computed one or a timestamp transaction time")
      Found row =>
        let region = mkJoin row.stored atoms sel (substProj through row.written) sob
            MkNonEmpty key _ = relRefKeys c.target
            arrivals = mkJoin c.targetHeading atoms sel (substProj through row.full) BagHead in
        -- a batch inserts its rows in its key's order, the order its row locks are taken in (Analysis.Catalogue's
        -- KeyOrder), a computed key column by its term over the written row; one row needs none
        andThen (insertOrder row (neToList key) region) $ \(term, arity) =>
        andThen (demandsOfRel deps path at term) $ \ds =>
        andThen (nativeFksOf cs q) $ \checks =>
        andThen (gatherAll (foreignKey key arrivals) checks) $ \fks =>
        andThen (tupleFailures cs q row) $ \rules =>
        let given = map (\(a, e) => (SuppliedComputed a, e)) row.differs in
        andThen (gatherAll (inputCheck atoms sel through row (neToList key)) (given ++ rules)) $ \ccs =>
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored term arrivals (neToList key) ds fact fks cf ccs arity)
          (conflictOf row.callerGiven arrivals (neToList key))
  (_, _ :: _, _) => refuseAt at (NotImplemented "a write with unplanned guards")
  (_, [], _) => refuseAt at (NotImplemented "a write of a term other than one match region")
  where
    -- a batch's key order: the planned query's ORDER BY where every key column is written, else its SELECT's ORDER BY
    -- over the select list, a computed key column by its term (the planner orders by output columns alone)
    insertOrder : (row : InsertRow c.inputHeading c.targetHeading) -> List Nat -> Rel [] [] row.stored
               -> Outcome (Rel [] [] row.stored, InsertArity)
    insertOrder row cols r =
      if fact.oneRow then Done (r, OneRowInsert)
      else case everyFound (\p => indexList p (attributes c.targetHeading)) cols of
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
        Found as => case everyFound written as of
          Found (k :: ks) => Done (mkOrderLimit ExactOrder r (MkOrderBy k ks) Unlimited, BatchInsert QueryOrdered)
          _ => case everyFound spelled as of
            Found (k :: ks) => Done (r, BatchInsert (SpelledOrder (k ::: ks)))
            _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectRelation (relRefName c.target)))))
      where
        written : Attribute -> Lookup (OrderKey [row.stored])
        written a = case lookupColNamed row.stored (attributeName a) of
          ColFound t ix => Found (MkOrderKey (MkAnyExpr t (ECol (MkRowIx 0 Refl) ix)) Asc)
          ColMissing => Missing
        spelled : Attribute -> Lookup KeySpelling
        spelled a = case lookupColNamed row.stored (attributeName a) of
          ColFound _ _ => case userName (attributeName a) of
            IsUserName u => Found (WrittenKey (spell (UserColumn u)))
            NotUserName _ _ => Missing
          ColMissing => mapLookup ComputedKey (lookupAssoc (attributeName a) row.computedSql)

    -- the submitted keys (as given) whose rows fail the rule
    inputCheck : Atoms [] [] out -> List (Expr out TyBool) -> Subst [c.inputHeading] out
              -> InsertRow c.inputHeading c.targetHeading -> List Nat -> (InputRule, Expr [c.inputHeading] TyBool)
              -> Outcome InputCheckReady
    inputCheck atoms sel through row key (rule, fails) = case keyHeadOf c.targetHeading key of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation (relRefName c.target))))
      Found (kh ** keyProj) =>
        let named = substProj (SubstRow row.given (SubstThin (Drop ThinId))) keyProj
            term = mkJoin kh atoms (sel ++ [substExpr through fails]) (substProj through named) BagHead in
        mapOutcome (\ds => MkInputCheckReady rule (MkProbeTerm kh term ds)) (demandsOfRel deps path at term)

    readyProbe : Subject -> Lookup (kh ** Rel [] [] kh) -> Outcome ProbeTerm
    readyProbe _ (Found (kh ** t)) = mapOutcome (MkProbeTerm kh t) (demandsOfRel deps path at t)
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
    replayOf : List String -> Rel [] [] c.targetHeading -> List Nat -> Outcome ConflictReady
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
    conflictOf : List String -> Rel [] [] c.targetHeading -> List Nat -> Outcome ConflictReady
    conflictOf given arrivals key = case siteOf c of
      InsertSite _ => replayOf given arrivals key
      InsertOrSelectSite _ _ => refuseAt at (NotImplemented "planning a first-writer-wins insert")
      PutSite _ _ [] => refuseAt at (NotImplemented "a put of a key with no values")
      PutSite _ _ (f :: fs) => case (arrivals, keyHeadOf c.targetHeading key) of
        (Join _ atoms sel proj BagHead _, Found (kh ** keys)) =>
          let term = mkJoin kh atoms sel (substProj (throughHead atoms proj) keys) BagHead in
          mapOutcome (\ds => ReplaceProbe (f ::: fs) (MkProbeTerm kh term ds)) (demandsOfRel deps path at term)
        _ => Internal (MkIce InPlanCatalogue (Unproduced ShapeBag (SubjectRelation (relRefName c.target))))
      UpdateSite _ _ _ => refuseAt at (NotImplemented "planning an update")
      DeleteSite _ _ => refuseAt at (NotImplemented "planning a delete")

-- An update or delete by key made ready: its input region over its relation parameter, unguarded, ordered by the key
-- columns (named alike in the input, Check.Program), the columns an update sets (from its input, by name).
keyedReady : Dependencies -> CheckedSchema -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change -> KeyedKindOf -> Outcome KeyedReady
keyedReady deps cs at path i fact c op = case (c.guards, c.input) of
  ([], input@(Join _ _ _ _ _ _)) =>
    let MkNonEmpty key _ = relRefKeys c.target in
    case everyFound (\p => indexList p (attributes c.targetHeading)) (neToList key) of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
      Found [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation (relRefName c.target))))
      Found (k :: ks) =>
        let names = attributeName k ::: map attributeName ks in
        case everyFound (\n => case lookupColNamed c.inputHeading n of
                                  ColFound t ix => Found (MkOrderKey (MkAnyExpr t (ECol (MkRowIx 0 Refl) ix)) Asc)
                                  ColMissing => Missing) (forget names) of
          Found (o :: os) =>
            let term = mkOrderLimit ExactOrder input (MkOrderBy o os) Unlimited in
            andThen (kindOf names) $ \kind =>
            mapOutcome (\ds => MkKeyedReady i (relRefName c.target) c.inputHeading term names kind ds fact)
              (demandsOfRel deps path at term)
          _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectDecl path))))
  (_ :: _, _) => refuseAt at (NotImplemented "planning a guarded update or delete")
  _ => refuseAt at (NotImplemented "planning an update or delete of a term other than one match region")
  where
    kindOf : List1 String -> Outcome KeyedKind
    kindOf names = case op of
      DeleteOf => Done DeleteRows
      UpdateOf => case filter (\n => not (elem n (forget names))) (assignedNames (attributes c.targetHeading) c.assignment) of
        (s :: ss) => Done (SetColumns (s ::: ss))
        [] => refuseAt at (NotImplemented "planning an update that sets no column")

-- A change made ready by its operation.
changeReady : Dependencies -> CheckedSchema -> JsonPath -> DeclPath -> Nat -> ChangeFact -> Change -> Outcome ChangeReady
changeReady deps cs at path i fact c = case c.op of
  UpdateOp => mapOutcome KeyedChange (keyedReady deps cs at path i fact c UpdateOf)
  DeleteOp => mapOutcome KeyedChange (keyedReady deps cs at path i fact c DeleteOf)
  _ => mapOutcome InsertChange (insertReady deps cs at path i fact c)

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

probeReady : Dependencies -> (cs : CheckedSchema) -> LogicalSet -> WriteIR -> List InsertReady -> CommitProbe cs
          -> Outcome ProbeReady
probeReady deps cs ls w irs (MkCommitProbe k SeekParentOfArrivals) = case checkObligation k of
  ProbeArrivals =>
    case filter (\ir => ir.target == declName (checkChild k)) irs of
      [ir] =>
        let MkNonEmpty key _ = keyPositions (checkChild k)
            path = declPath (checkPath k) in
        -- each side's rows as the IR typed them once (Logical.Build.inclusionSides): the arrivals the child's selection
        -- picks, probed against the parent rows its selection picks
        andThen (selectionsOf ls ir.head (heading (checkParent k)) path (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
        andThen (case childSel of
                   [] => Done ir.arrivals
                   (c :: more) => case restrict ir.arrivals (conjoin (c :: more)) of
                     Restricted r => Done r
                     TestStands => Internal (MkIce InPlanCatalogue (Unproduced ShapeNotOneBlock (SubjectDecl path)))) $ \arrivals =>
        case probeTerm NoParentHolds ir.head arrivals (heading (checkParent k)) (relRef (checkParent k)) (neToList (pairedPositions k))
                       (map underArrival parentSel) (neToList key) of
          Found (kh ** term) =>
            mapOutcome (MkProbeReady (declaredRef (checkPath k)) (declName (checkChild k)) kh term) (demandsOfRel deps w.path w.at term)
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
      [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MWrite (SubjectRelation (declName (checkChild k))))))
      _ => refuseAt w.at (NotImplemented "planning a commit-time probe over several inserts into one relation")
  ProbeBothWays _ => refuseAt w.at (NotImplemented "planning a locking commit-time probe")
probeReady _ _ _ w _ (MkCommitProbe _ SeekChildrenOfLeavers) =
  refuseAt w.at (NotImplemented "planning a probe of the children of parent rows a write removes or moves")

-- A semijoin required of every submitted row holds exactly when its antijoin is empty.
-- Substitute away the predicate's one-row term, retaining every typed equality.
data GuardReady = Unguarded | MatchRequired AC.RelRef Violation ProbeTerm

decisionOf : Dependencies -> CheckedSchema -> WriteIR -> Nat -> List Change -> Outcome (GuardReady, List Change)
decisionOf _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs w 1 [MkChange op th target ih
                         input@(Join _ (AtomsSnoc AtomsNil (AtomRows _ _)) [] _ BagHead _)
                         [MkRowPred checked _
                           (DJoin DSemi (Join one AtomsNil [] un SetHead _)
                             (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ ph _))) terms _ SetHead _) SemiOut _)] asg] =
  case (decEq checked ih, relationEntry cs (relRefName target)) of
    (No _, _) => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectDecl w.path))))
    (_, Missing) => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName target)))))
    (Yes Refl, Found owner) =>
      let under : Subst [ph, one, ih] [ph, ih]
          under = SubstKeep (SubstRow un (SubstThin ThinId))
          parent = mkJoin ph (AtomsSnoc AtomsNil (AtomRel ref)) (map (substExpr under) terms)
                     (identityProj {ctx = [ih]} ph) BagHead
          inputKey : Column cs owner -> Lookup Nat
          inputKey c = indexWhere (\a => a.attributeName == columnName c) ih.attributes in
      case everyFound inputKey (neToList (primaryKey owner)) of
        Missing => refuseAt w.at (NotImplemented "a guard on an insert whose key is not submitted")
        Found ks => case keyHeadOf ih ks of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectDecl w.path)))
          Found (kh ** proj) =>
            let body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet ih (MkLetIx 0 Refl))) [] proj BagHead
                term = mkLet (mkDJoin DAnti input parent AntiOut) body
                v = MkViolation (ViolatesGuard w.path.declName)
                          (spell (Fixed GuardConstraint)) (declName owner) in
            mapOutcome (\ds => (MatchRequired (AC.MkRelRef (relRefName ref)) v (MkProbeTerm kh term ds),
                                 [MkChange op th target ih input [] asg]))
                       (demandsOfRel deps w.path w.at term)
decisionOf _ _ w _ _ = refuseAt w.at (NotImplemented "a split read other than a single parameter-fed change's required semijoin")

-- A proved write made ready: the post-lock decision, its changes, then the commit-time probes.
record WriteReady (0 views : PolicyViews) where
  constructor MkWriteReady
  proved : ProvedWrite views
  admission : GuardReady
  changes : List ChangeReady
  probes : List ProbeReady

writeReady : Dependencies -> CheckedSchema -> LogicalSet -> AC.Catalogue -> ProvedWrite v -> Outcome (WriteReady v)
writeReady deps cs ls cat pw =
  let w = provedWriteIR pw in
  case writePartsOf cat w.path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl w.path)))
    Found st =>
      if st.readsBack then refuseAt w.at (NotImplemented "planning a write's read-back")
      else if length st.changes /= length (writeChanges w)
        then Internal (MkIce InPlanCatalogue (LengthsDiffer PairChanges (SubjectDecl w.path)))
        else
          andThen (decisionOf deps cs w st.splitReads (writeChanges w)) $ \(admission, changes) =>
          andThen (gatherAll (\(i, (f, c)) => changeReady deps cs w.at w.path i f c)
                             (zip [0 .. length st.changes] (zip st.changes changes))) $ \irs =>
          andThen (commitProbesOf cs w) $ \cps =>
          if length cps /= st.commitProbes
            then Internal (MkIce InPlanCatalogue (LengthsDiffer PairProbes (SubjectDecl w.path)))
            else mapOutcome (MkWriteReady pw admission irs) (gatherAll (probeReady deps cs ls w (insertsOf irs)) cps)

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
oneInsertDemands ir ws = ir.demands ++ foreignKeyDemands ir.foreignKeys (conflictDemands ir.conflict (inputDemands ir.inputChecks ws))

oneChangeDemands : ChangeReady -> List SeekDemand -> List SeekDemand
oneChangeDemands (InsertChange ir) ws = oneInsertDemands ir ws
oneChangeDemands (KeyedChange kr) ws = kr.demands ++ ws

insertDemands : List ChangeReady -> List SeekDemand -> List SeekDemand
insertDemands [] ws = ws
insertDemands (ir :: irs) ws = oneChangeDemands ir (insertDemands irs ws)

probeDemands : List ProbeReady -> List SeekDemand -> List SeekDemand
probeDemands [] ws = ws
probeDemands (p :: ps) ws = p.demands ++ probeDemands ps ws

guardDemands : GuardReady -> List SeekDemand -> List SeekDemand
guardDemands Unguarded ws = ws
guardDemands (MatchRequired _ _ p) ws = p.demands ++ ws

guardSources : GuardReady -> List AC.RelRef
guardSources Unguarded = []
guardSources (MatchRequired src _ _) = [src]

writesDemands : List (WriteReady v) -> List SeekDemand -> List SeekDemand
writesDemands [] ws = ws
writesDemands (wr :: wrs) ws = guardDemands wr.admission (insertDemands wr.changes (probeDemands wr.probes (writesDemands wrs ws)))

-- The plan's own key index of a relation, with its position: a native foreign key's parent seek.
keyIndexIn : QualName -> (xs : List Index) -> Lookup (y ** Elem y xs)
keyIndexIn _ [] = Missing
keyIndexIn q (y :: ys) = if y.indexRel == q && isKey y.indexKind then Found (y ** Here)
                         else mapLookup (\(z ** e) => (z ** There e)) (keyIndexIn q ys)
  where
    isKey : IndexKind -> Bool
    isKey KeyIndex = True
    isKey (PlannedIndex _) = False

-- A probe planned against the installation's index plan with its own seeks: one SELECT, binding the write's parameters
-- as its insert does, its facts the plan's occurrences.
planProbeStmt : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> List StmtParam
             -> (p : ProbeTerm) -> Seeks ixp p.demands -> Outcome (Stmt ixp)
planProbeStmt names sp sz w params p seeks =
  let statement = { stmtParam := \n, _ => scalarAt params n } (sp.statement w.path)
      inputs = MkPlanInputs w.path p.demands seeks (topSizes sz)
                 (MkSqlRender sp.catalogue statement) (nameAt names) (rowsAt params) 0 in
  andThen (planned w.at (planRel inputs p.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\(st, adv) => MkStmt (StmtSelect st) adv params occs []) (projected pr.entry)

-- A native foreign key's facts: its violation (its DDL name, its relation, its disclosure), the parent's key seek
-- PostgreSQL's ri_FastPathCheck makes, FOR KEY SHARE, and its probe.
nativeCheck : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> NativeFk -> Stmt ixp
           -> Outcome (NativeCheck ixp)
nativeCheck names sp inc probe =
  andThen (sp.constraintIdent inc.fkConstraint) $ \name =>
  case keyIndexIn inc.fkParent ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation inc.fkParent))))
    Found (ix ** member) =>
      let violation = MkViolation (ViolatesConstraint inc.fkConstraint) name inc.fkChild in
      Done (MkNativeCheck violation
              (MkOccurrence 0 (OwnRelation inc.fkParent (catTable sp.catalogue inc.fkParent))
                 (IndexSeek ix member (nameAt names ix member) KeySeek) KeyShare [])
              (MkNativeProbe violation probe))

-- Each foreign key's probe planned, in order, then its native check.
planForeignKeys : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
               -> List StmtParam -> (fks : List ForeignKeyReady) -> {ws : List SeekDemand}
               -> Seeks ixp (foreignKeyDemands fks ws) -> Outcome (List (NativeCheck ixp), Seeks ixp ws)
planForeignKeys _ _ _ _ _ [] ss = Done ([], ss)
planForeignKeys names sp sz w params (fk :: fks) ss =
  let (mine, rest) = splitSeeks {xs = fk.probe.demands} ss in
  andThen (planProbeStmt names sp sz w params fk.probe mine) $ \st =>
  andThen (nativeCheck names sp fk.inclusion st) $ \nc =>
  mapOutcome (\(ncs, left) => (nc :: ncs, left)) (planForeignKeys names sp sz w params fks rest)

-- A duplicate key in the caller's own column arrays would let one statement replace its row twice.
-- Group the planned key projection before the insert, retaining all its labels, parameters and source advice.
duplicates : Stmt p -> Outcome (Stmt p)
duplicates st = case st.sql of
  StmtSelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items src wh [] NoHaving))
              [] NoLimit NoOffset) =>
    case everyFound column (forget items) of
      Found (k :: ks) =>
        let dup = HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1)))
            q = MkSelectCore SelectAll items src wh (k :: ks) dup in
        Done ({ sql := StmtSelect (MkSelectStmt [] (BodySingle q) [] NoLimit NoOffset) } st)
      _ => Internal (MkIce InPlanCatalogue (Unproduced ShapeBag WholeInstallation))
  _ => Internal (MkIce InPlanCatalogue (Unproduced ShapeBag WholeInstallation))
  where
    column : SelectItem -> Lookup (SqlExpr NotNull)
    column (SelectExpr e (Labelled _)) = Found e
    column _ = Missing

-- The insert's replay probe runs after it. A put's duplicate probe runs before it.
planConflict : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
            -> List StmtParam -> QualName -> (c : ConflictReady) -> {ws : List SeekDemand}
            -> Seeks ixp (conflictDemands c ws) -> Outcome (ConflictRead ixp, Seeks ixp ws)
planConflict _ _ _ _ _ _ KeyAlone ss = Done (IdenticalByKey, ss)
planConflict names sp sz w params target (ReplayProbe p) ss =
  let (mine, rest) = splitSeeks {xs = p.demands} ss
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  andThen (planProbeStmt names sp sz w params p mine) $ \st =>
  Done (ReplayIdentical (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) st), rest)
planConflict names sp sz w params target (ReplaceProbe attrs p) ss =
  let (mine, rest) = splitSeeks {xs = p.demands} ss
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  andThen (planProbeStmt names sp sz w params p mine) $ \st =>
  andThen (duplicates st) $ \dup =>
  Done (ReplaceByKey (map (catAttribute sp.catalogue) attrs)
          (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) dup), rest)

inputViolation : Spelling -> QualName -> InputRule -> Outcome Violation
inputViolation sp q (SuppliedComputed a) = case userName a of
  IsUserName u => mapOutcome (\n => MkViolation (ViolatesComputed q u) n q) (sp.computedCheckIdent q a)
  NotUserName _ _ => Internal (MkIce InPlanCatalogue (Unadmitted (AdmittedName (SubjectRelation q))))
inputViolation sp q (TupleRule c) =
  mapOutcome (\n => MkViolation (ViolatesConstraint c) n q) (sp.constraintIdent c)

planInputChecks : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> List StmtParam -> QualName
              -> (ccs : List InputCheckReady) -> {ws : List SeekDemand} -> Seeks ixp (inputDemands ccs ws)
              -> Outcome (List (InputCheck ixp), Seeks ixp ws)
planInputChecks _ _ _ _ _ _ [] ss = Done ([], ss)
planInputChecks names sp sz w params target (cc :: ccs) ss =
  let (mine, rest) = splitSeeks {xs = cc.probe.demands} ss in
  andThen (inputViolation sp target cc.rule) $ \violation =>
  andThen (planProbeStmt names sp sz w params cc.probe mine) $ \st =>
  mapOutcome (\(cs, left) => (MkInputCheck violation st :: cs, left))
    (planInputChecks names sp sz w params target ccs rest)

-- One insert planned: its query planned against the installation's index plan with its own seeks, projected as
-- INSERT INTO <target> (<columns>) <query> ON CONFLICT (<key>) (Plan.Dml); its facts the query's
-- occurrences, the native foreign keys PostgreSQL checks as it writes (each with its probe), and how it meets a stored
-- row of a submitted key.
planInsert : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
          -> List StmtParam -> (ir : InsertReady) -> {ws : List SeekDemand} -> Seeks ixp (oneInsertDemands ir ws)
          -> Outcome (PlannedStmt ixp, Seeks ixp ws)
planInsert names sp sz w params ir ss =
  let (seeks, afterQuery) = splitSeeks {xs = ir.demands} ss
      statement = { stmtParam := \n, _ => scalarAt params n } (sp.statement w.path)
      inputs = MkPlanInputs w.path ir.demands seeks (topSizes sz)
                 (MkSqlRender sp.catalogue statement) (nameAt names) (rowsAt params) 0 in
  andThen (planned w.at (planRel inputs ir.term)) $ \pr =>
  andThen (columnsOf ir.written.attributes) $ \cols =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (planForeignKeys names sp sz w params ir.foreignKeys afterQuery) $ \(checks, afterKeys) =>
  andThen (planConflict names sp sz w params ir.target ir.conflict afterKeys) $ \(conflict, afterConflict) =>
  andThen (planInputChecks names sp sz w params ir.target ir.inputChecks afterConflict) $ \(inputChecks, rest) =>
  andThen (keyIdents ir.head ir.keyColumns) $ \keys =>
  let onKey = case conflict of
        ReplaceByKey attrs _ => ReplaceConflict keys attrs
        _ => SkipConflict keys in
  case projectDml (DmlInsert (catTable sp.catalogue ir.target) pr.nextFree cols onKey NoRowsReturned) pr.entry of
    DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    DmlProjected stmt advice =>
      andThen (arranged cols keys ir.arity stmt) $ \(arity, stmt') =>
      Done (ChangeStmt ir.change (InsertRows arity OnPrimaryKey conflict inputChecks)
              (MkStmt stmt' advice params occs ir.fact.binds) checks, rest)
  where
    keyIdents : Heading -> List Nat -> Outcome (List1 SqlIdent)
    keyIdents h ks = case everyFound (\k => mapLookup (\a => catAttribute sp.catalogue a.attributeName) (indexList k h.attributes)) ks of
      Found (k :: more) => Done (k ::: more)
      _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation ir.target)))
    -- the SELECT's ORDER BY over its select list (each item labelled by the column it writes), where the order is
    -- spelled; every written column is an item of that list (Plan.Rel.selectList labels each), checked first, so the
    -- spelling's column lookup never misses
    ordered : List1 SqlIdent -> List1 KeySpelling -> SqlStmt -> Outcome SqlStmt
    ordered cols ks (StmtInsert (MkInsertStmt ctes t al cs (InsertSelect (MkSelectStmt qctes (BodySingle core) [] lim off)) oc ret)) =
      let MkSelectCore _ items _ _ _ _ = core
          labelled : List (SqlIdent, SqlExpr NotNull)
          labelled = concatMap (\it => case it of { SelectExpr e (Labelled l) => [(l, e)]; _ => [] }) (forget items)
          itemOf : SqlIdent -> SqlExpr NotNull
          itemOf n = case lookupAssoc n labelled of
            Found e => e
            Missing => EUnqualCol n in
      if not (all (\c => case lookupAssoc c labelled of { Found _ => True; Missing => False }) (forget cols))
        then Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectRelation ir.target))))
      else andThen (gatherAll (\k => case k of
                             WrittenKey n => Done (itemOf n)
                             ComputedKey sp' => sp' sp.catalogue itemOf) (forget ks)) $ \es =>
      Done (StmtInsert (MkInsertStmt ctes t al cs (InsertSelect (MkSelectStmt qctes (BodySingle core)
              (map (\e => MkOrderItem e SortAsc) es) lim off)) oc ret))
    ordered _ _ _ = Internal (MkIce InPlanCatalogue (Unproduced ShapeNotOneBlock (SubjectRelation ir.target)))
    -- the statement's arity: one row as it stands, a batch in its key's order (its query's own, or spelled on its SELECT)
    arranged : List1 SqlIdent -> List1 SqlIdent -> InsertArity -> SqlStmt -> Outcome (WriteArity, SqlStmt)
    arranged _ _ OneRowInsert stmt = Done (OneRowWritten, stmt)
    arranged _ keys (BatchInsert QueryOrdered) stmt = Done (InKeyOrder keys, stmt)
    arranged cols keys (BatchInsert (SpelledOrder ks)) stmt = mapOutcome (\s => (InKeyOrder keys, s)) (ordered cols ks stmt)

    columnsOf : List Attribute -> Outcome (List1 SqlIdent)
    columnsOf [] = Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation ir.target)))
    columnsOf (a :: as) = Done (catAttribute sp.catalogue a.attributeName ::: map (\b => catAttribute sp.catalogue b.attributeName) as)

-- An update or delete by key planned as ONE statement, one snapshot (the write-breadth design's review): its input rows
-- materialized once in their key's order, the change reaching each stored row by the relation's key index and
-- returning the keys it touched, and the submitted keys no stored row held, the statement's rows (the lowering refuses
-- the call on any):
--   WITH q_s AS MATERIALIZED (<input ORDER BY key>),
--        q_t AS (UPDATE <target> AS g SET c = q_s.c ... FROM q_s AS q_s WHERE g.k = q_s.k RETURNING g.k)
--                | DELETE FROM <target> AS g USING q_s AS q_s WHERE g.k = q_s.k RETURNING g.k)
--   SELECT q_s.k FROM q_s AS q_s WHERE NOT EXISTS (SELECT 1 FROM q_t AS q_t WHERE q_t.k = q_s.k) ORDER BY q_s.k
-- Its advice: the input's under q_s, and the change's under q_t (q_s drives, the target the plain nested loop's
-- inner side by its key index). Names: the target's alias the statement's next free number, q_s and q_t the two after.
planKeyed : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> List StmtParam
         -> (kr : KeyedReady) -> {ws : List SeekDemand} -> Seeks ixp (kr.demands ++ ws)
         -> Outcome (PlannedStmt ixp, Seeks ixp ws)
planKeyed names sp sz w params kr ss =
  let (seeks, rest) = splitSeeks {xs = kr.demands} ss
      statement = { stmtParam := \n, _ => scalarAt params n } (sp.statement w.path)
      inputs = MkPlanInputs w.path kr.demands seeks (topSizes sz)
                 (MkSqlRender sp.catalogue statement) (nameAt names) (rowsAt params) 0 in
  andThen (planned w.at (planRel inputs kr.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  case keyIndexIn kr.target ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation kr.target))))
    Found (ix ** member) =>
      let target = catTable sp.catalogue kr.target
          g = aliasIdent pr.nextFree
          qs = fenceIdent (pr.nextFree + 1)
          qt = fenceIdent (pr.nextFree + 2)
          -- the input's rows as the change reads them, an alias of their own (one alias per scan, as advice targets them)
          qsIn = aliasIdent (pr.nextFree + 3)
          col = \n => catAttribute sp.catalogue n
          keyEq = \a, b => conjAll1 (map (\k => EBinOp OpEq (ECol a (col k)) (ECol b (col k))) kr.key)
          returning = map (\k => SelectExpr (ECol g (col k)) (Labelled (col k))) kr.key
          touched = case kr.kind of
            SetColumns sets => BodyUpdate (MkUpdateStmt [] target g (map (\c => MkSetAssign (col c) (ECol qsIn (col c))) sets)
                                 [FromCte qs qsIn] (DmlWhereExpr (keyEq g qsIn)) (ReturningItems DefaultReturningAliases returning))
            DeleteRows => BodyDelete (MkDeleteStmt [] target g [FromCte qs qsIn] (DmlWhereExpr (keyEq g qsIn)) (ReturningRows returning))
          srcT = MkAdviceTarget qsIn (Subplan qt)
          tgtT = MkAdviceTarget g (Subplan qt)
          changeAdvice = [ JoinOrder (OrderRel srcT ::: [OrderRel tgtT]), JoinMethodItem NestedLoopPlainTag (InnerRel tgtT)
                         , IndexScanItem tgtT (nameAt names ix member), NoGatherItem tgtT ]
          -- the statement's rows: each submitted key no stored row held (KeyUnheld) or submitted twice (KeyTwice), beside
          -- its reason's code (PlPgSql.keyedFailureCode, the code the call's FILTER gathers each reason's keys by)
          keyItems = map (\k => SelectExpr (ECol qs (col k)) (Labelled (col k))) kr.key
          reasonLabel = spell (FenceColumn 0)
          reason = \f => SelectExpr (ELit (LitInt (natToInteger (keyedFailureCode f)))) (Labelled reasonLabel)
          unheld = MkSelectCore SelectAll (appendList1 keyItems [reason KeyUnheld]) [FromCte qs qs]
                     (WhereExpr (ENotExists (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                        [FromCte qt qt] (WhereExpr (keyEq qt qs)) [] NoHaving)) [] NoLimit NoOffset))) [] NoHaving
          twice = MkSelectCore SelectAll (appendList1 keyItems [reason KeyTwice]) [FromCte qs qs] NoWhere
                    (map (\k => ECol qs (col k)) (forget kr.key)) (HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))))
          missing = \withs => MkSelectStmt withs (BodyUnion UnionAll unheld (twice ::: []))
                      (MkOrderItem (EUnqualCol reasonLabel) SortAsc :: map (\k => MkOrderItem (EUnqualCol (col k)) SortAsc) (forget kr.key))
                      NoLimit NoOffset in
      let keyRef = PrimaryKeyOf kr.target in
      andThen (sp.constraintIdent keyRef) $ \keyName =>
      let violation = MkViolation (ViolatesConstraint keyRef) keyName kr.target
          refusals = MkKeyedRefusals violation violation in
      case (statementOf NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
        (Right src, Right srcAdvice) =>
          let stmt = StmtSelect (missing [MkCte qs [] CteMaterialized (BodySelect src), MkCte qt [] CteDefault touched])
              arity = if kr.fact.oneRow then OneRowWritten else InKeyOrder (map col kr.key)
              access = case kr.kind of
                SetColumns _ => UpdateByKey arity NonKeyColumns refusals
                DeleteRows => DeleteByKey arity refusals in
          Done (ChangeStmt kr.change access (MkStmt stmt (MkAdvice (srcAdvice ++ changeAdvice)) params occs kr.fact.binds) [], rest)
        _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
  where
    appendList1 : List1 a -> List a -> List1 a
    appendList1 (x ::: xs) ys = x ::: (xs ++ ys)
    conjAll1 : List1 (SqlExpr NotNull) -> SqlExpr NotNull
    conjAll1 (e ::: es) = foldl (EBinOp OpAnd) e es

planInserts : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
           -> List StmtParam -> (irs : List ChangeReady) -> {ws : List SeekDemand}
           -> Seeks ixp (insertDemands irs ws) -> Outcome (List (PlannedStmt ixp), Seeks ixp ws)
planInserts _ _ _ _ _ [] ss = Done ([], ss)
planInserts names sp sz w params (InsertChange ir :: irs) ss =
  andThen (planInsert names sp sz w params ir ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planInserts names sp sz w params irs rest)
planInserts names sp sz w params (KeyedChange kr :: irs) ss =
  andThen (planKeyed names sp sz w params kr ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planInserts names sp sz w params irs rest)

-- One commit-time probe planned against the installation's index plan with its own seeks: its statement the
-- arrivals no parent holds (SELECT, the antijoin a NOT EXISTS over the parent's planned seek), binding the write's
-- parameters as its insert does; its facts the plan's occurrences (the parent's seek unlocked: a plain probe), and
-- the violation a returned row is a counterexample of.
planProbe : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
         -> List StmtParam -> (p : ProbeReady) -> Seeks ixp p.demands -> Outcome (PlannedStmt ixp)
planProbe names sp sz w params p seeks =
  andThen (sp.constraintIdent p.inclusion) $ \name =>
  mapOutcome (CommitProbeOf (MkViolation (ViolatesConstraint p.inclusion) name p.child))
    (planProbeStmt names sp sz w params (MkProbeTerm p.head p.term p.demands) seeks)

planProbes : {ixp : IndexPlan} -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR
          -> List StmtParam -> (ps : List ProbeReady) -> {ws : List SeekDemand}
          -> Seeks ixp (probeDemands ps ws) -> Outcome (List (PlannedStmt ixp), Seeks ixp ws)
planProbes _ _ _ _ _ [] ss = Done ([], ss)
planProbes names sp sz w params (p :: ps) ss =
  let (mine, rest) = splitSeeks {xs = p.demands} ss in
  andThen (planProbe names sp sz w params p mine) $ \st =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planProbes names sp sz w params ps rest)

planGuard : {ixp : IndexPlan} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> (ix : ProgramIx cat dp)
         -> IndexNames ixp.indexes -> Spelling -> SizeEnv -> WriteIR -> List StmtParam
         -> (g : GuardReady) -> {ws : List SeekDemand} -> Seeks ixp (guardDemands g ws)
         -> Outcome (Decision ixp rp ix, Seeks ixp ws)
planGuard _ _ _ _ _ _ _ Unguarded ss = Done (Direct, ss)
planGuard rp ix names sp sz w params (MatchRequired src v p) ss with (lockedAtEntry rp ix src) proof ok
  _ | False = refuseAt w.at (NotImplemented "a guard without its source lock before the first read")
  _ | True =
    let (mine, rest) = splitSeeks {xs = p.demands} ss in
    mapOutcome (\st => (Require src ok v st, rest)) (planProbeStmt names sp sz w params p mine)

planWrites : {ixp : IndexPlan} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> IndexNames ixp.indexes -> Spelling
          -> SizeEnv -> (wrs : List (WriteReady v)) -> {ws : List SeekDemand}
          -> Seeks ixp (writesDemands wrs ws) -> Outcome (List (PlannedWrite v ixp cat rp))
planWrites _ _ _ _ [] _ = Done []
planWrites rp names sp sz (wr :: wrs) ss =
  let w = provedWriteIR wr.proved
      params = stmtParamsOf w.params in
  case programIx rp (provedWriteRef wr.proved).path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (provedWriteRef wr.proved).path)))
    Found ix =>
      andThen (planGuard rp ix names sp sz w params wr.admission ss) $ \(decision, afterDecision) =>
      andThen (planInserts names sp sz w params wr.changes afterDecision) $ \(sts, afterInserts) =>
      andThen (planProbes names sp sz w params wr.probes afterInserts) $ \(probes, rest) =>
      mapOutcome (MkPlannedWrite (provedWriteRef wr.proved) w ix (provedWriteProofs wr.proved) decision (sts ++ probes) ::)
        (planWrites rp names sp sz wrs rest)

||| Every proved program of the catalogue planned, every refusal gathered: each read made ready (optimized) and each
||| write's statements made ready, then the installation's one index plan over the demands of exactly the terms that
||| run (the reads' ready terms, the writes' inserted queries, the writes' own target reads), then each read and each
||| write planned against it with the seeks that plan made for it.
export
planCatalogue : CheckedSchema -> LogicalSet -> (ap : AccessProofs) -> Spelling
             -> Outcome (PlannedCatalogue ap)
planCatalogue cs ls ap sp =
  andThen (dependenciesOf cs) $ \deps =>
  andThen (catalogueOf cs ls) $ \cat =>
  andThen (planLocks cat) $ \prior =>
  andThen (gatherAll (ready deps cs ls) (provedReads ap)) $ \rds =>
  andThen (gatherAll (writeReady deps cs ls cat) (provedWrites ap)) $ \wrs =>
  andThen (guardLocks (concatMap (guardSources . admission) wrs) prior) $ \rp =>
  let ws = concatMap writeDemands (writes (logicalPrograms ls))
      sz = catalogueSizes (\_ => NoRowBound) (map extentOf (relationsIR ls)) in
  andThen (planIndexes (keyIndexesOf cs) deps (allDemands rds (writesDemands wrs ws))) $ \(MkPlanned ixp seeks) =>
  andThen (namesOf sp.indexName ixp.indexes) $ \names =>
  andThen (planAll names sp rds seeks) $ \(reads, rest) =>
  mapOutcome (MkPlannedCatalogue ixp (namedList names ixp.indexes) reads cat rp) (planWrites rp names sp sz wrs rest)
  where
    -- The catalogue's writes, whose own target reads the index plan serves.
    writes : List LogicalProgram -> List WriteIR
    writes [] = []
    writes (WriteLogical w :: ps) = w :: writes ps
    writes (ReadLogical _ :: ps) = writes ps
