||| Compile-time verification of schema action budgets (`g.actionBudget`, `GZ0311` `ActionBudgetExceeded`) and
||| foreign-root isolation laws (`g.noForeignRoot`, `GZ1112` `ForeignRootRead`) over finalized planned catalogues.
module Grizzle.Plan.Budget

import Data.List
import Data.List1
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Program
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Plan.Dml
import Grizzle.Plan.Statement
import Grizzle.Sql.Ast

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Statement cost extraction from chosen PlanEntry and DML shapes

budgetSortedGrowth : Growth -> Growth
budgetSortedGrowth g = if growthRank g <= growthRank OOutputSeek then OOutputSeek else maxGrowth g ONLogN

probeSeeks : List (ConstProbe {r} ip) -> Nat
probeSeeks [] = 0
probeSeeks (BySeek _ :: xs) = S (probeSeeks xs)
probeSeeks (_ :: xs) = probeSeeks xs

markSeeks : List (MarkSql ip) -> Nat
markSeeks [] = 0
markSeeks (MarkBySeek _ _ _ _ :: xs) = S (markSeeks xs)
markSeeks (_ :: xs) = markSeeks xs

data SeekTable : Nat -> Type where
  STNil : SeekTable Z
  STSnoc : SeekTable k -> Nat -> SeekTable (S k)

lookupSeek : {k : Nat} -> SeekTable k -> Fin k -> Nat
lookupSeek STNil f = absurd f
lookupSeek (STSnoc prev n) f = case peel f of
  LastOne => n
  Earlier e => lookupSeek prev e

scanSeeks : {fv : Nat} -> SeekTable fv -> (src : RelSource {r} fv) -> ScanFor {r} ip src -> Nat
scanSeeks st (FencedRel _ f) FencedScan = lookupSeek st f
scanSeeks _ (TableRel _ _ _) (IndexScan _) = 1
scanSeeks _ (TableRel _ _ _) (WholeScan _) = 0
scanSeeks _ _ _ = 0

planSeeksIn : {n, fv : Nat} -> SeekTable fv -> (region : JoinRegion {r} ip fv n) -> JoinPlan {r} region -> Nat
planSeeksIn st region (Join _ _ _ o i) = planSeeksIn st region o + planSeeksIn st region i
planSeeksIn st region (Scan rg k) =
  scanSeeks st (relAt region rg).source (accessAt (relAt region rg).accesses k).scan

fenceExtraProbes : {fv : Nat} -> Tele (FencePlan {r} ip) fv -> Nat
fenceExtraProbes Lin = 0
fenceExtraProbes (t :< MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp)) =
  fenceExtraProbes t + probeSeeks rp.region.probes
fenceExtraProbes (t :< MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement) =
  fenceExtraProbes t

mutual
  fenceSeekTable : {fv : Nat} -> Tele (FencePlan {r} ip) fv -> SeekTable fv
  fenceSeekTable Lin = STNil
  fenceSeekTable (t :< MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp)) =
    let prev = fenceSeekTable t in
    STSnoc prev (planSeeksIn prev rp.region rp.plan + probeSeeks rp.region.probes)
  fenceSeekTable (t :< MkFencePlan (MkFence _ _ (StatementBody _ entry) _) ChosenStatement) =
    STSnoc (fenceSeekTable t) (entryCost entry).indexSeeks

  problemCost : ProblemPlan {r} ip h -> StmtCost
  problemCost (MkProblemPlan top _ _ sql fences _) =
    let fts = fenceSeekTable fences
        extra = probeSeeks top.region.probes + markSeeks sql.marks + fenceExtraProbes fences
        seeks = planSeeksIn fts top.region top.plan + probeSeeks top.region.probes + markSeeks sql.marks
        c = top.cost
        g = if extra > 0 then maxGrowth c.growth OLogSeek else c.growth in
    MkStmtCost seeks (c.heapFetches + extra) g c.unboundedPasses c.materializations

  constRowCost : ConstRow {r} ip -> StmtCost
  constRowCost cr =
    let n = probeSeeks cr.rowProbes + markSeeks cr.rowSql.marks in
    MkStmtCost n n (if n > 0 then OLogSeek else OConst) 0 0

  armCost : ArmPlan {r} ip h rk -> StmtCost
  armCost (ProblemArm _ pp _) = problemCost pp
  armCost (RowArm _ cr _) = constRowCost cr
  armCost (GroupedArm _ pp _ order _ _) =
    let base = problemCost pp in
    if isNil order then base
    else { growth := budgetSortedGrowth base.growth
         , materializations := S base.materializations } base

  armsCost : List (ArmPlan {r} ip h rk) -> StmtCost
  armsCost [] = zeroStmtCost
  armsCost (a :: as) = addStmtCost (armCost a) (armsCost as)

  nodeCost : PlanNode {r} ip h -> StmtCost
  nodeCost (OneProblem pp) = problemCost pp
  nodeCost (OneRow cr) = constRowCost cr
  nodeCost (Grouped pp _ order _) =
    let base = problemCost pp in
    if isNil order then base
    else { growth := budgetSortedGrowth base.growth
         , materializations := S base.materializations } base
  nodeCost (UnionArms rk (a ::: as) order _) =
    let base = addStmtCost (armCost a) (armsCost as)
        sortsOrDedup = not (isNil order) || (case rk of { RuleSet => True; _ => False }) in
    if sortsOrDedup
      then { growth := budgetSortedGrowth base.growth
           , materializations := S base.materializations } base
      else base

  sharedCost : List (SharedTest {r} ip) -> StmtCost
  sharedCost [] = zeroStmtCost
  sharedCost (MkShared _ _ body _ :: rest) =
    let c = entryCost body in
    addStmtCost ({ materializations := S c.materializations } c) (sharedCost rest)
  sharedCost (MkSharedLet _ body :: rest) =
    let c = entryCost body in
    addStmtCost ({ materializations := S c.materializations } c) (sharedCost rest)

  ||| Exact static cost of a planned `PlanEntry`, summing index seeks, heap fetches, unbounded passes, and
  ||| materializations across all problems, fences, union arms, shared CTEs, constant probes, and select-list marks.
  export
  entryCost : PlanEntry {r} ip h -> StmtCost
  entryCost (MkPlanEntry node shared) = addStmtCost (sharedCost shared) (nodeCost node)

||| Additional index seeks and heap fetches performed by a DML statement's own target/parent/child index probes
||| beyond its input query's `PlanEntry`.
export
dmlExtraCost : DmlShape ip ar -> StmtCost
dmlExtraCost (DmlInsert _ _ _ _ _) = zeroStmtCost
dmlExtraCost (DmlUpdate _ _ _ _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlDelete _ _ _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlKeyed _ _ _ _ _ DeleteUnderKeyed) = MkStmtCost 1 1 OOutputSeek 0 0
dmlExtraCost (DmlKeyed _ _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlLockOwners _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlAdvance _ _ _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlGrow _ _ _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlAppendCheck _ _ _ _ _ _ _ _) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlMaintainCall _ _ _ _) = zeroStmtCost
dmlExtraCost (DmlLockingProbe _ _ _ _ _ _ _ _ _ _ (ArrivingRows _)) = MkStmtCost 1 1 OLogSeek 0 0
dmlExtraCost (DmlLockingProbe _ _ _ _ _ _ _ _ _ _ (ChildrenAt _ _ _ _ _ _ _)) = MkStmtCost 2 2 OOutputSeek 0 0
dmlExtraCost (DmlLockingProbe _ _ _ _ _ _ _ _ _ _ (ChildrenOfKeyed _ _ _ _ _ _ _ _)) = MkStmtCost 2 2 OOutputSeek 0 0

-- ---------------------------------------------------------------------------------------------------------------
-- Summary records passed from Plan.Catalogue

||| Static summary of one planned statement for budget & foreign-root verification.
public export
record BudgetStmtSummary where
  constructor MkBudgetStmtSummary
  part : BudgetPart
  cost : StmtCost
  relations : List QualName
  importedRelations : List QualName

||| Static summary of one planned read (`Query` or one body of a `Snapshot`).
public export
record PlannedReadSummary where
  constructor MkPlannedReadSummary
  path : DeclPath
  readAt : JsonPath
  nestDepth : Nat
  firstStmts : List BudgetStmtSummary
  afterStmts : List BudgetStmtSummary

||| Static summary of one planned write (`UpdateProgram`).
public export
record PlannedWriteSummary where
  constructor MkPlannedWriteSummary
  path : DeclPath
  mode : Grizzle.Logical.Write.ProgramMode
  relationParamCount : Nat
  wholeRelationLocks : List QualName
  stmts : List BudgetStmtSummary
  maintainedRels : List QualName
  fkImports : List (QualName, QualName)
  lawProbeImports : List (QualName, List QualName)
  guardImports : List QualName

||| Static summary of one planned stored-derived maintenance function (`m__*`).
public export
record PlannedMaintSummary where
  constructor MkPlannedMaintSummary
  relation : QualName
  stmts : List BudgetStmtSummary
  cascades : List QualName

-- ---------------------------------------------------------------------------------------------------------------
-- Growth comparison helpers

actualGrowthOf : Growth -> ActualGrowth
actualGrowthOf OConst = ActualConst
actualGrowthOf OLogSeek = ActualLogSeek
actualGrowthOf OOutputSeek = ActualOutputSeek
actualGrowthOf OFullScan = ActualFullScan
actualGrowthOf ONLogN = ActualLogLinear
actualGrowthOf OSuperLinear = ActualSuperLinear

maxGrowthRank : MaxGrowthDesc -> Nat
maxGrowthRank BudgetConst = 0
maxGrowthRank BudgetLog = 1
maxGrowthRank BudgetOutputSeek = 2
maxGrowthRank BudgetLinear = 3
maxGrowthRank BudgetLogLinear = 4
maxGrowthRank BudgetSuperLinear = 5

-- ---------------------------------------------------------------------------------------------------------------
-- Offending site selection

siteOf : BudgetStmtSummary -> BudgetSite
siteOf s = case s.relations of
  (r :: _) => BudgetAtRelation s.part r
  [] => BudgetAtProgram s.part

worstBy : (BudgetStmtSummary -> Nat) -> BudgetPart -> List BudgetStmtSummary -> BudgetSite
worstBy _ fallback [] = BudgetAtProgram fallback
worstBy score _ (x :: xs) = siteOf (foldl (\best, cur => if score cur > score best then cur else best) x xs)

tripSite : BudgetPart -> List BudgetStmtSummary -> BudgetSite
tripSite fallback ss = case findFirst (\s => case s.part of { PartNestedChild => True; _ => False }) ss of
  Found s => siteOf s
  Missing => case ss of
    (s :: _) => siteOf s
    [] => BudgetAtProgram fallback

lastSite : BudgetPart -> List BudgetStmtSummary -> BudgetSite
lastSite fallback [] = BudgetAtProgram fallback
lastSite _ (x :: xs) = siteOf (foldl (\_, cur => cur) x xs)

-- ---------------------------------------------------------------------------------------------------------------
-- Transitive maintenance expansion for a write

maintByRel : List PlannedMaintSummary -> TotalMap QualName PlannedMaintSummary
maintByRel = foldl (\m, pm => insertMap pm.relation pm m) emptyMap

collectMaint : Nat -> TotalMap QualName PlannedMaintSummary -> TotalMap QualName () -> List QualName -> List PlannedMaintSummary
collectMaint Z _ _ _ = []
collectMaint _ _ _ [] = []
collectMaint (S fuel) byRel seen (r :: rs) =
  if memberMap r seen then collectMaint (S fuel) byRel seen rs
  else case lookupMap r byRel of
    Found pm => pm :: collectMaint fuel byRel (insertMap r () seen) (rs ++ pm.cascades)
    Missing => collectMaint (S fuel) byRel (insertMap r () seen) rs

-- ---------------------------------------------------------------------------------------------------------------
-- Action budget evaluation (GZ0311)

record MeasuredAction where
  constructor MkMeasuredAction
  trips : Nat
  statements : Nat
  cost : StmtCost
  stmts : List BudgetStmtSummary
  wholeLocks : List QualName
  defaultPart : BudgetPart

sumStmts : List BudgetStmtSummary -> StmtCost
sumStmts = foldl (\acc, s => addStmtCost acc s.cost) zeroStmtCost

checkMetrics : JsonPath -> QualName -> DeclPath -> ActionBudgetSpec -> MeasuredAction -> List Refusal
checkMetrics at rule prog spec m =
  let refuse : BudgetMetric -> BudgetSite -> List Refusal
      refuse met site = [MkRefusal (InDescription at) (ActionBudgetExceeded rule prog met site)]
      rTrips : List Refusal
      rTrips = if m.trips > spec.maxTrips
                 then refuse (BudgetTrips m.trips spec.maxTrips) (tripSite m.defaultPart m.stmts)
                 else []
      rSeeks : List Refusal
      rSeeks = if m.cost.indexSeeks > spec.maxIndexSeeks
                 then refuse (BudgetIndexSeeks m.cost.indexSeeks spec.maxIndexSeeks) (worstBy (\s => s.cost.indexSeeks) m.defaultPart m.stmts)
                 else []
      rHeap : List Refusal
      rHeap = if m.cost.heapFetches > spec.maxHeapFetches
                then refuse (BudgetHeapFetches m.cost.heapFetches spec.maxHeapFetches) (worstBy (\s => s.cost.heapFetches) m.defaultPart m.stmts)
                else []
      rGrowth : List Refusal
      rGrowth = if growthRank m.cost.growth > maxGrowthRank spec.maxGrowth
                  then refuse (BudgetGrowth (actualGrowthOf m.cost.growth) spec.maxGrowth) (worstBy (\s => growthRank s.cost.growth) m.defaultPart m.stmts)
                  else []
      rPasses : List Refusal
      rPasses = if m.cost.unboundedPasses > spec.maxUnboundedPasses
                  then refuse (BudgetUnboundedPasses m.cost.unboundedPasses spec.maxUnboundedPasses) (worstBy (\s => s.cost.unboundedPasses) m.defaultPart m.stmts)
                  else []
      rMats : List Refusal
      rMats = if m.cost.materializations > spec.maxMaterializations
                then refuse (BudgetMaterializations m.cost.materializations spec.maxMaterializations) (worstBy (\s => s.cost.materializations) m.defaultPart m.stmts)
                else []
      rStmts : List Refusal
      rStmts = if m.statements > spec.maxStatements
                 then refuse (BudgetStatements m.statements spec.maxStatements) (lastSite m.defaultPart m.stmts)
                 else []
      rLocks : List Refusal
      rLocks = case spec.lockScope of
                 LockAllowWholeRelation => []
                 LockKeyedOnly => concatMap (\rel => refuse BudgetWholeRelationLock (BudgetAtRelation PartAdvisoryLock rel)) (nub m.wholeLocks) in
  rTrips ++ rSeeks ++ rHeap ++ rGrowth ++ rPasses ++ rMats ++ rStmts ++ rLocks

measureReadBranch : BudgetPart -> Nat -> List BudgetStmtSummary -> MeasuredAction
measureReadBranch part depth ss = MkMeasuredAction (S depth) (length ss) (sumStmts ss) ss [] part

measureRead : BudgetPart -> PlannedReadSummary -> List MeasuredAction
measureRead part rd =
  let first = measureReadBranch part rd.nestDepth rd.firstStmts in
  case rd.afterStmts of
    [] => [first]
    (_ :: _) => [first, measureReadBranch part rd.nestDepth rd.afterStmts]

-- Group snapshot body summaries by their body node (`readAt`), preserving one representative per principal
-- (worst-case per metric when multiple principals plan the same body) and summing across distinct bodies.
measureSnapshot : List PlannedReadSummary -> MeasuredAction
measureSnapshot bodies =
  let byAt : TotalMap JsonPath (List PlannedReadSummary)
      byAt = foldl (\m, rd => insertWithMap (++) rd.readAt [rd] m) emptyMap bodies
      perBody : List (Nat, Nat, StmtCost, List BudgetStmtSummary)
      perBody = map (\(_, rds) =>
                  foldl (\(d, n, c, ss), rd =>
                    let c1 = sumStmts rd.firstStmts
                        n1 = length rd.firstStmts in
                    (max d rd.nestDepth, max n n1, maxStmtCost c c1, ss ++ rd.firstStmts))
                    (0, 0, zeroStmtCost, []) rds) (mapToList byAt)
      maxDepth = foldl (\acc, (d, _, _, _) => max acc d) 0 perBody
      totStmts = foldl (\acc, (_, n, _, _) => acc + n) 0 perBody
      totCost = foldl (\acc, (_, _, c, _) => addStmtCost acc c) zeroStmtCost perBody
      allSs = concatMap (\(_, _, _, ss) => ss) perBody in
  MkMeasuredAction (S maxDepth) totStmts totCost allSs [] PartSnapshotBody

measureWrite : TotalMap QualName PlannedMaintSummary -> Nat -> PlannedWriteSummary -> MeasuredAction
measureWrite byRel maintFuel w =
  let reachedMaints = collectMaint maintFuel byRel emptyMap w.maintainedRels
      maintStmts = concatMap (\pm =>
                     map (\s => if isNil s.relations then { relations := [pm.relation] } s else s) pm.stmts) reachedMaints
      allStmts = w.stmts ++ maintStmts
      trips = case w.mode of
                CallMode => 1
                LoadMode => 1 + w.relationParamCount in
  MkMeasuredAction trips (length allStmts) (sumStmts allStmts) allStmts w.wholeRelationLocks PartWriteChange

dedupBudgetRefusals : List Refusal -> List Refusal
dedupBudgetRefusals = go []
  where
    sameMetric : BudgetMetric -> BudgetMetric -> Bool
    sameMetric (BudgetTrips _ _) (BudgetTrips _ _) = True
    sameMetric (BudgetIndexSeeks _ _) (BudgetIndexSeeks _ _) = True
    sameMetric (BudgetHeapFetches _ _) (BudgetHeapFetches _ _) = True
    sameMetric (BudgetGrowth _ _) (BudgetGrowth _ _) = True
    sameMetric (BudgetUnboundedPasses _ _) (BudgetUnboundedPasses _ _) = True
    sameMetric (BudgetMaterializations _ _) (BudgetMaterializations _ _) = True
    sameMetric (BudgetStatements _ _) (BudgetStatements _ _) = True
    sameMetric BudgetWholeRelationLock BudgetWholeRelationLock = True
    sameMetric _ _ = False

    sameSite : BudgetSite -> BudgetSite -> Bool
    sameSite (BudgetAtProgram _) (BudgetAtProgram _) = True
    sameSite (BudgetAtRelation _ r1) (BudgetAtRelation _ r2) = r1 == r2
    sameSite _ _ = False

    sameRefusal : Refusal -> Refusal -> Bool
    sameRefusal (MkRefusal _ (ActionBudgetExceeded r1 p1 m1 s1)) (MkRefusal _ (ActionBudgetExceeded r2 p2 m2 s2)) =
      r1 == r2 && p1 == p2 && sameMetric m1 m2 && sameSite s1 s2
    sameRefusal _ _ = False

    go : List Refusal -> List Refusal -> List Refusal
    go _ [] = []
    go seen (x :: xs) = if any (sameRefusal x) seen then go seen xs else x :: go (x :: seen) xs

checkActionBudgets : (cs : CheckedSchema) -> List PlannedReadSummary -> List PlannedWriteSummary -> List PlannedMaintSummary -> List Refusal
checkActionBudgets cs reads writes maints =
  let byRel = maintByRel maints
      maintFuel = S (length maints) in
  concatMap (one byRel maintFuel) (checkedActionBudgets cs)
  where
    one : TotalMap QualName PlannedMaintSummary -> Nat -> CheckedActionBudget cs -> List Refusal
    one byRel maintFuel b =
      let at = declAt (envOf cs) b.constraint
          rule = declName (envOf cs) b.constraint in
      dedupBudgetRefusals $ case b.target of
        TargetQuery q =>
          let dp = declPath (envOf cs) q
              matching = filter (\r => r.path == dp) reads in
          concatMap (\rd => concatMap (checkMetrics at rule dp b.spec) (measureRead PartReadQuery rd)) matching
        TargetSnapshot sn =>
          let dp = declPath (envOf cs) sn
              matching = filter (\r => r.path == dp) reads in
          case matching of
            [] => []
            _ :: _ => checkMetrics at rule dp b.spec (measureSnapshot matching)
        TargetUpdate u =>
          let dp = declPath (envOf cs) u
              matching = filter (\w => w.path == dp) writes in
          concatMap (\w => checkMetrics at rule dp b.spec (measureWrite byRel maintFuel w)) matching

-- ---------------------------------------------------------------------------------------------------------------
-- Foreign-root isolation verification (GZ1112)

record ImportFinding where
  constructor MkImportFinding
  imported : QualName
  publisher : RootName
  via : ForeignRootReach
  chain : List QualName

sameReach : ForeignRootReach -> ForeignRootReach -> Bool
sameReach ReachDirect ReachDirect = True
sameReach ReachDerived ReachDerived = True
sameReach ReachGuard ReachGuard = True
sameReach ReachForeignKey ReachForeignKey = True
sameReach ReachLawProbe ReachLawProbe = True
sameReach ReachMaintenance ReachMaintenance = True
sameReach _ _ = False

dedupFindings : List ImportFinding -> List ImportFinding
dedupFindings = go []
  where
    seenMatch : ImportFinding -> ImportFinding -> Bool
    seenMatch a b = a.imported == b.imported && sameReach a.via b.via && a.chain == b.chain

    go : List ImportFinding -> List ImportFinding -> List ImportFinding
    go _ [] = []
    go seen (x :: xs) = if any (seenMatch x) seen then go seen xs else x :: go (x :: seen) xs

-- Every imported relation reachable from relation `r`, with the intermediate derived chain leading to it.
-- Empty chain means `r` itself is `ImportedFrom`; non-empty chain `[r, ...]` means `r` is derived and reaches it.
importsOfRelWithChain : (cs : CheckedSchema) -> Nat -> Decl (envOf cs) KRelation -> List (QualName, RootName, List QualName)
importsOfRelWithChain _ Z _ = []
importsOfRelWithChain cs (S fuel) r =
  let q = declName (envOf cs) r in
  case definition cs r of
    ImportedFrom src => [(q, src.installation, [])]
    DerivedBody _ =>
      concatMap (\b => case b of
        ReadsRelationOf r' =>
          map (\(imp, pub, ch) => (imp, pub, q :: ch)) (importsOfRelWithChain cs fuel r')
        _ => []) (derivedReadsOf cs r)
    _ => []

importsOfQual : (cs : CheckedSchema) -> Nat -> QualName -> List (QualName, RootName, List QualName)
importsOfQual cs fuel q = case relationNamed cs q of
  Found r => importsOfRelWithChain cs fuel r
  Missing => []

publisherOfImport : (cs : CheckedSchema) -> QualName -> Lookup RootName
publisherOfImport cs q = case relationNamed cs q of
  Found r => case definition cs r of
    ImportedFrom src => Found src.installation
    _ => Missing
  Missing => Missing

findingsFromRel : (cs : CheckedSchema) -> Nat -> ForeignRootReach -> ForeignRootReach -> Decl (envOf cs) KRelation -> List ImportFinding
findingsFromRel cs fuel directVia derivedVia r =
  map (\(imp, pub, ch) => MkImportFinding imp pub (if isNil ch then directVia else derivedVia) ch)
      (importsOfRelWithChain cs fuel r)

findingsFromFallback : (cs : CheckedSchema) -> List ImportFinding -> List QualName -> List ImportFinding
findingsFromFallback cs primary imps =
  let covered = map (.imported) primary in
  concatMap (\q =>
    if elem q covered then []
    else case publisherOfImport cs q of
      Found pub => [MkImportFinding q pub ReachDirect []]
      Missing => []) imps

findingsOfQuery : (ls : LogicalSet) -> List PlannedReadSummary -> Decl (envOf (schemaOf ls)) KQuery -> List ImportFinding
findingsOfQuery ls reads q =
  let fuel = S (declarationCount (envOf (schemaOf ls)) KRelation)
      dp = declPath (envOf (schemaOf ls)) q
      authored = allQueryAuthoredReads (admittedOf ls) q
      primary = dedupFindings (concatMap (findingsFromRel (schemaOf ls) fuel ReachDirect ReachDerived) authored)
      plannedImps = concatMap (\rd => concatMap (.importedRelations) (rd.firstStmts ++ rd.afterStmts))
                      (filter (\r => r.path == dp) reads) in
  dedupFindings (primary ++ findingsFromFallback (schemaOf ls) primary plannedImps)

findingsOfSnapshot : (ls : LogicalSet) -> List PlannedReadSummary -> Decl (envOf (schemaOf ls)) KSnapshot -> List ImportFinding
findingsOfSnapshot ls reads sn =
  let fuel = S (declarationCount (envOf (schemaOf ls)) KRelation)
      dp = declPath (envOf (schemaOf ls)) sn
      authored = case admittedSnapshot (admittedOf ls) sn of
                   Found adm => snapshotAuthoredReads adm
                   Missing => []
      primary = dedupFindings (concatMap (findingsFromRel (schemaOf ls) fuel ReachDirect ReachDerived) authored)
      plannedImps = concatMap (\rd => concatMap (.importedRelations) (rd.firstStmts ++ rd.afterStmts))
                      (filter (\r => r.path == dp) reads) in
  dedupFindings (primary ++ findingsFromFallback (schemaOf ls) primary plannedImps)

findingsOfWrite : (ls : LogicalSet) -> TotalMap QualName PlannedMaintSummary -> Nat -> List PlannedWriteSummary
               -> Decl (envOf (schemaOf ls)) KUpdate -> List ImportFinding
findingsOfWrite ls byRel maintFuel writes u =
  let fuel = S (declarationCount (envOf (schemaOf ls)) KRelation)
      dp = declPath (envOf (schemaOf ls)) u
      matching = filter (\w => w.path == dp) writes
      (bodyRels, guardRels, writtenRels) = case admittedWrite (admittedOf ls) u of
        Found adm =>
          let ir = writeOf adm
              writesFk : Grizzle.Logical.Write.ChangeOp -> Bool
              writesFk (InsertOp _) = True
              writesFk PutOp = True
              writesFk UpdateOp = True
              writesFk DeleteOp = False
              writesFk (DeleteUnderOp _) = False
              targets : List QualName
              targets = concatMap (\c => if writesFk c.op then the (List QualName) [relRefName c.target] else []) (writeChanges ir)
              eraseRels : List (Decl (envOf (schemaOf ls)) KRelation)
              eraseRels = concatMap (\eg => case relationNamed (schemaOf ls) eg.blocker of { Found r => the (List _) [r]; Missing => [] }) ir.eraseGuards in
          (writeAuthoredBodyReads adm, writeAuthoredGuardReads adm ++ eraseRels, targets)
        Missing => ([], [], [])
      -- 1. Body reads (lets, change sources, read-backs, outcome arms)
      bodyFindings = concatMap (findingsFromRel (schemaOf ls) fuel ReachDirect ReachDerived) bodyRels
      -- 2. Guard reads (u.guard, t.guard, branch .where guards, eraseGuards, planned decision guards)
      plannedGuardRels = concatMap (\w => w.guardImports) matching
      guardFindings =
        concatMap (findingsFromRel (schemaOf ls) fuel ReachGuard ReachGuard) guardRels
        ++ concatMap (\q => map (\(imp, pub, ch) => MkImportFinding imp pub ReachGuard ch) (importsOfQual (schemaOf ls) fuel q)) plannedGuardRels
      -- 3. Outgoing cross-root foreign keys (`importReferences` on written relations + planned `NativeCheck` imports)
      schemaFkOf : ImportReference (schemaOf ls) -> List ImportFinding
      schemaFkOf ir =
        if elem (declName (envOf (schemaOf ls)) ir.child) writtenRels
          then case definition (schemaOf ls) ir.parent of
            ImportedFrom src => [MkImportFinding (declName (envOf (schemaOf ls)) ir.parent) src.installation ReachForeignKey [declName (envOf (schemaOf ls)) ir.constraint]]
            _ => []
          else []
      schemaFkFindings = concatMap schemaFkOf (importReferences (schemaOf ls))
      plannedFkOf : (QualName, QualName) -> List ImportFinding
      plannedFkOf (con, par) = case publisherOfImport (schemaOf ls) par of
        Found pub => [MkImportFinding par pub ReachForeignKey [con]]
        Missing => []
      plannedFkFindings = concatMap (\w => concatMap plannedFkOf w.fkImports) matching
      -- 4. Commit-time set-wise / denial / derived law probes (`lawImportTargets`)
      lawProbeFindings =
        concatMap (\w => concatMap (\(con, rels) =>
          concatMap (\q => map (\(imp, pub, ch) => MkImportFinding imp pub ReachLawProbe (con :: ch))
                               (importsOfQual (schemaOf ls) fuel q)) rels) w.lawProbeImports) matching
      -- 5. Triggered stored-derived maintenance (`m__*` + transitive cascades)
      maintRels = nub (concatMap (.maintainedRels) matching)
      reachedMaints = collectMaint maintFuel byRel emptyMap maintRels
      maintFindings =
        concatMap (\pm =>
          let fromDef = map (\(imp, pub, ch) => MkImportFinding imp pub ReachMaintenance ch) (importsOfQual (schemaOf ls) fuel pm.relation)
              fromStmts = concatMap (\s => concatMap (\q => map (\(imp, pub, ch) => MkImportFinding imp pub ReachMaintenance (pm.relation :: ch)) (importsOfQual (schemaOf ls) fuel q))
                                                     (s.importedRelations ++ s.relations)) pm.stmts in
          fromDef ++ fromStmts) reachedMaints
      primary = dedupFindings (bodyFindings ++ guardFindings ++ schemaFkFindings ++ plannedFkFindings ++ lawProbeFindings ++ maintFindings)
      -- 6. Defense-in-depth scan over all planned statement occurrences
      allPlannedImps = concatMap (\w => concatMap (.importedRelations) w.stmts) matching in
  dedupFindings (primary ++ findingsFromFallback (schemaOf ls) primary allPlannedImps)

checkNoForeignRoots : (ls : LogicalSet) -> List PlannedReadSummary -> List PlannedWriteSummary -> List PlannedMaintSummary -> List Refusal
checkNoForeignRoots ls reads writes maints =
  let byRel = maintByRel maints
      maintFuel = S (length maints)
      relFuel = S (declarationCount (envOf (schemaOf ls)) KRelation) in
  concatMap (one byRel maintFuel relFuel) (checkedNoForeignRoots (schemaOf ls))
  where
    emit : JsonPath -> QualName -> ForeignRootScope -> List ImportFinding -> List Refusal
    emit at rule scope = map (\f => MkRefusal (InDescription at) (ForeignRootRead rule scope f.imported f.publisher f.via f.chain))

    checkProgram : TotalMap QualName PlannedMaintSummary -> Nat
                -> JsonPath -> QualName -> (DeclPath -> ForeignRootScope) -> ProgramTarget (schemaOf ls) -> List Refusal
    checkProgram _ _ at rule mkScope (TargetQuery q) =
      emit at rule (mkScope (declPath (envOf (schemaOf ls)) q)) (findingsOfQuery ls reads q)
    checkProgram _ _ at rule mkScope (TargetSnapshot sn) =
      emit at rule (mkScope (declPath (envOf (schemaOf ls)) sn)) (findingsOfSnapshot ls reads sn)
    checkProgram byRel maintFuel at rule mkScope (TargetUpdate u) =
      emit at rule (mkScope (declPath (envOf (schemaOf ls)) u)) (findingsOfWrite ls byRel maintFuel writes u)

    one : TotalMap QualName PlannedMaintSummary -> Nat -> Nat -> CheckedNoForeignRoot (schemaOf ls) -> List Refusal
    one byRel maintFuel relFuel nfr =
      let at = declAt (envOf (schemaOf ls)) nfr.constraint
          rule = declName (envOf (schemaOf ls)) nfr.constraint in
      case nfr.target of
        IsolateProgram pt => checkProgram byRel maintFuel at rule ScopeProgram pt
        IsolatePrincipal prin =>
          let prinPath = declPath (envOf (schemaOf ls)) prin
              fromReads = concatMap (\rt => case rt of
                ReadsQuery q => checkProgram byRel maintFuel at rule (ScopePrincipal prinPath) (TargetQuery q)
                ReadsSnapshot sn => checkProgram byRel maintFuel at rule (ScopePrincipal prinPath) (TargetSnapshot sn)
                ReadsRelation r =>
                  emit at rule (ScopePrincipal prinPath (declPath (envOf (schemaOf ls)) r))
                    (dedupFindings (findingsFromRel (schemaOf ls) relFuel ReachDirect ReachDerived r))) (principalReads (schemaOf ls) prin)
              fromUpdates = concatMap (\u => checkProgram byRel maintFuel at rule (ScopePrincipal prinPath) (TargetUpdate u))
                              (principalUpdates (schemaOf ls) prin)
              fromReleases = concatMap (\(r, _) =>
                emit at rule (ScopePrincipal prinPath (declPath (envOf (schemaOf ls)) r))
                  (dedupFindings (findingsFromRel (schemaOf ls) relFuel ReachDirect ReachDerived r))) (principalReleases (schemaOf ls) prin) in
          fromReads ++ fromUpdates ++ fromReleases

-- ---------------------------------------------------------------------------------------------------------------
-- Entry point invoked by Plan.Catalogue on the finalized PlannedCatalogue

||| Verify all declared `g.actionBudget` (`GZ0311`) and `g.noForeignRoot` (`GZ1112`) laws over a finalized planned
||| catalogue, gathering every refusal across both laws.
export
checkCatalogueLaws : (ls : LogicalSet) -> List PlannedReadSummary -> List PlannedWriteSummary -> List PlannedMaintSummary -> Outcome ()
checkCatalogueLaws ls reads writes maints =
  let cs = schemaOf ls
      rs = checkActionBudgets cs reads writes maints ++ checkNoForeignRoots ls reads writes maints in
  case rs of
    [] => Done ()
    (x :: xs) => Refused (MkNonEmpty x xs)
