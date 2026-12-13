||| The lock plan, and the proof that the catalogue is robust against READ COMMITTED under it.
|||
||| Architecture section 2.14. `RobustRC cat plan`: every READ COMMITTED schedule of the catalogue's programs, each
||| write function taking its planned locks in one statement before its first read, is conflict serializable, the
||| guarantee SERIALIZABLE would give, obtained statically, with no 40001 and no retry. `DeadlockFree cat plan`:
||| no two calls wait on each other in a cycle (no 40P01). Both are minted only by `checkPlan`, which rebuilds the
||| summary graph from the catalogue and checks the plan against it, independently of the search that chose it.
|||
||| The search (`planLocks`) is total for every catalogue. A dangerous cycle always holds a counterflow edge
||| between two write functions (`Grizzle.Analysis.SummaryGraph`), and a relation's whole-relation lock
||| serializes any two accesses to it; a cycle of row-lock order is broken the same way, by serializing every
||| row lock of one relation on it. So a catalogue is never refused: a catalogue the analysis cannot prove
||| robust without locks gets locks; only a fault of the planner itself is answered, as an internal compiler
||| error. The plan is inclusion-minimal: dropping any one lock fails `checkPlan` (the
||| negative control). A minimum-size plan is a hitting set of the dangerous cycles, NP-hard in general; the
||| inclusion-minimal plan (in lock needs: a class's members taking one of its targets) costs O(N x (A + L) log)
||| for N needs, A accesses and L links between subclasses, the needs and links bounded by the schema's shapes.
|||
||| The coarse plan (`coarsePlan`: every write function holds the whole-relation lock of every relation it
||| touches, exclusively where it writes or row-locks) is robust and deadlock free for every catalogue: no
||| counterflow edge between two write functions survives it (both hold the edge's relation, the target
||| exclusively, since a counterflow edge ends at a write or a locking read), and no row lock is exposed (every
||| row lock's relation is held exclusively by both calls). It is the tests' oracle: `checkPlan` must accept it
||| for every catalogue.
|||
||| Deadlock freedom: the lock statement takes its advisory locks in ascending lock id (one canonical order over
||| stable identities, the same in every generation), and `Grizzle.Analysis.RowOrder` ranks the row locks no held
||| lock serializes. Two generations of write functions installed side by side are decided by `checkAcross` over
||| the union of their catalogues, each program under its own generation's locks.
|||
||| Cost: the summary graph is the accesses plus the links between access classes (`Grizzle.Analysis.SummaryGraph`),
||| and the planner decides lock needs per access class, each checked in at most one near-linear pass, so a catalogue of
||| A accesses plans in O(N (A + L) log A) for N needs and L subclass links, both set by the schema's shapes.
||| Measured on metis-box (stock Idris 2 on Chez, CPU time): one relation's accesses doubled at fixed shapes cost
||| 2.1x (the O(A log A) bound is 2.2x); 150 write functions of diverse shapes over 60 relations plan in 180 ms.
module Grizzle.Analysis.Robust

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Confluence
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Cycles
import Grizzle.Analysis.RowOrder
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql

%default total
-- ===========================================================================================================
-- Context: the catalogue's summary graph and each program's effects
-- ===========================================================================================================

record Context where
  constructor MkContext
  graph : SummaryGraph
  effects : TotalMap Nat EffectSet
  lockers : RowLockers
  classAt : TotalMap Nat AccessClass
  ||| Each program's classes.
  classesOfProgram : TotalMap Nat (List AccessClass)
  ||| The counterflow links out of and into each class, and the row links at each class.
  cfFrom : TotalMap Nat (List ClassLink)
  cfTo : TotalMap Nat (List ClassLink)
  rowAt : TotalMap Nat (List RowLink)
  ||| For each class, the members of the classes its counterflow links reach (the program edges at one member).
  linkedSize : TotalMap Nat Nat
  ||| The catalogue's accesses.
  accessCount : Nat

contextOf : Catalogue -> TotalMap Nat Nat -> Context
contextOf cat lps =
  let g = buildSummaryGraph cat (decideCoordination cat) lps
      es = foldl (\m, s => insertMap s.program s m) emptyMap g.effectSets
      cs = foldl (\m, c => insertMap c.classId c m) emptyMap g.classes
      byProgram = foldl (\m, c => foldl (\acc, (p, _) => insertWithMap (++) p [c] acc) m c.members) emptyMap g.classes
      cfs = filter (\l => case l.linkFlow of { CounterflowLink _ => True; NonCounterflowLink => False }) g.links
      rl = rowLockers g
      rows = foldl (\m, l => insertWithMap (++) l.toClass [l] (insertWithMap (++) l.fromClass [l] m)) emptyMap (rowLinksOf rl)
      sizes = foldl (\m, c => insertMap c.classId (length c.members) m) emptyMap g.classes
      sizeOf = \i => lookupOr 0 (lookupMap i sizes)
      linked = foldl (\m, l => insertWithMap (+) l.toClass (sizeOf l.fromClass) (insertWithMap (+) l.fromClass (sizeOf l.toClass) m)) emptyMap cfs
   in MkContext g es rl cs (map nub byProgram)
        (foldl (\m, l => insertWithMap (++) l.fromClass [l] m) emptyMap cfs)
        (foldl (\m, l => insertWithMap (++) l.toClass [l] m) emptyMap cfs) rows linked
        (foldl (\n, c => n + length c.members) 0 g.classes)
  where
    map : (List AccessClass -> List AccessClass) -> TotalMap Nat (List AccessClass) -> TotalMap Nat (List AccessClass)
    map f m = mapValues f m
    nub : List AccessClass -> List AccessClass
    nub xs = Prelude.map snd (mapToList (foldl (\acc, c => insertMap c.classId c acc) emptyMap xs))

covers : LockTarget -> Access -> Bool
covers (GroupAt g k) a = any (\b => andB (b.bindGroup == g) (b.bindKey == k)) a.binds
covers (RelationLock r) a = a.rel == r

||| The mode a program takes a lock in: exclusive where an access the lock covers writes or row-locks (a locking
||| read is an update of what it reads in the summary graph, so it takes the lock as a writer does), shared where
||| every such access only reads.
modeFor : Context -> Nat -> LockTarget -> LockMode
modeFor ctx p t = case lookupMap p ctx.effects of
  Missing => ExclusiveLock
  Found es =>
    if any (\e => andB (opWrites e.access.op) (covers t e.access)) es.effects then ExclusiveLock else SharedLock

hold : Context -> Nat -> LockTarget -> Holdings -> Holdings
hold ctx p t h =
  let cur = holdingsOf h p
   in if any (\x => x.target == t) cur then h
      else MkHoldings (insertMap p (MkHeld t (modeFor ctx p t) :: cur) h.held)

-- ===========================================================================================================
-- Lock needs: a class's members take one of its targets
-- ===========================================================================================================

||| A lock need: every member of an access class takes one of the class's targets (its own key of a bound group,
||| or the relation's lock). The planner decides needs, never single programs' locks: members of one class are
||| alike, so a decision for one is a decision for all, and the planner's work stays with the classes.
public export
record LockNeed where
  constructor MkLockNeed
  needClass : Nat
  needTarget : Nat

Eq LockNeed where
  MkLockNeed a b == MkLockNeed c d = andB (a == c) (b == d)

Ord LockNeed where
  compare (MkLockNeed a b) (MkLockNeed c d) = case compare a c of { EQ => compare b d; o => o }

holdingsOfNeeds : Context -> List LockNeed -> Holdings
holdingsOfNeeds ctx ns = foldl addNeed noHoldings ns
  where
    addNeed : Holdings -> LockNeed -> Holdings
    addNeed h n = case lookupMap n.needClass ctx.classAt of
      Missing => h
      Found c => case indexList n.needTarget c.targets of
        Missing => h
        Found t => foldl (\acc, (p, _) => hold ctx p t acc) h c.members

addNeed : LockNeed -> List LockNeed -> List LockNeed
addNeed n ns = n :: ns

||| Needs without repeats, in a stable order.
distinctNeeds : List LockNeed -> List LockNeed
distinctNeeds ns = mapKeys (foldl (\m, n => insertMap n () m) emptyMap ns)

-- ===========================================================================================================
-- Robustness: break every dangerous cycle
-- ===========================================================================================================

||| Serve one counterflow link between write functions inside a dangerous component by its finest serializer (a
||| keyed group both classes bind before the relation's own lock): both classes need their side of it.
serveLink : List LockNeed -> SubLink -> List LockNeed
serveLink ns l = case l.subSerializers of
  [] => ns
  (s :: _) => addNeed (MkLockNeed l.linkTo.ofClass.classId s.toTarget) (addNeed (MkLockNeed l.linkFrom.ofClass.classId s.fromTarget) ns)

||| One round serves every counterflow link between write functions inside a dangerous component; fuel bounds the
||| rounds by the links' count, since each round that finds a cycle serves at least one more link.
breakCycles : Context -> Nat -> List LockNeed -> List LockNeed
breakCycles _ Z ns = ns
breakCycles ctx (S fuel) ns = case dangerousCycles (holdingsOfNeeds ctx ns) ctx.graph of
  [] => ns
  cs =>
    let ns' = distinctNeeds (foldl serveLink ns (concatMap (\c => neToList c.writerLinks) cs))
     in if length ns' == length (distinctNeeds ns) then ns' else breakCycles ctx fuel ns'
     -- a round that serves no new link (its links have no serializer: reads before a lock point) ends the search;
     -- the plan's check then moves those lock points

-- ===========================================================================================================
-- Deadlock freedom: serialize a relation of each row-order cycle
-- ===========================================================================================================

||| Serialize every row lock of one relation: by a keyed group every row-locking class binds (each member at the
||| key its class binds), else by the relation's own lock; never a group where a wait is in a secondary unique index.
serializeRelation : Context -> RelRef -> List LockNeed -> List LockNeed
serializeRelation ctx r ns =
  let lockers = lockersOf ctx.lockers r
      byGroup = if any (\c => entersSecondaryUnique c.sample.op) lockers then Missing else commonGroup lockers
   in foldl (\acc, c => addNeed (MkLockNeed c.classId (targetIndex byGroup c)) acc) ns lockers
  where
    -- The class's lockable groups, read off its targets (never its sample's bindings: a binding whose key is not
    -- known at the lock point is not among the targets, and indexes must agree with the targets).
    groupsOf : AccessClass -> List GroupId
    groupsOf c = concatMap (\t => case t of { RelationLock _ => []; GroupAt gid _ => [gid] }) c.targets

    commonGroup : List AccessClass -> Lookup GroupId
    commonGroup [] = Missing
    commonGroup (c :: rest) = headLookup (sort (filter (\g => all (\d => elem g (groupsOf d)) rest) (groupsOf c)))

    targetIndex : Lookup GroupId -> AccessClass -> Nat
    targetIndex (Found g) c =
      lookupOr (length c.targets `minus` 1) (indexWhere (\t => case t of { RelationLock _ => False; GroupAt h _ => h == g }) c.targets)
    targetIndex Missing c = length c.targets `minus` 1

||| Serialize one relation of a precedence cycle per round until none is left; each round leaves its relation
||| with no exposed row lock, so the rounds are at most the relations.
orderRows : Context -> Nat -> List LockNeed -> List LockNeed
orderRows _ Z ns = ns
orderRows ctx (S fuel) ns = case precedenceCycle (precedence ctx.lockers (holdingsOfNeeds ctx ns)) of
  Missing => ns
  Found (MkNonEmpty r _) => orderRows ctx fuel (serializeRelation ctx r ns)

-- ===========================================================================================================
-- The plan and its proof terms
-- ===========================================================================================================

||| The plan's group ranks: every lock group some program holds, ascending by `Ord LockGroupRef` (keyed groups,
||| then whole relations, each by name). A rank groups a program's locks into takes, one per group, which
||| `LockOrder` checks against the plan; the lock statement itself orders by lock id, not by rank.
export
data RankTable : Type where
  MkRankTable : (groups : List LockGroupRef) -> RankTable

export
rankedGroups : RankTable -> List (Bits32, LockGroupRef)
rankedGroups (MkRankTable gs) = go 0 gs
  where
    go : Bits32 -> List LockGroupRef -> List (Bits32, LockGroupRef)
    go _ [] = []
    go i (g :: rest) = (i, g) :: go (i + 1) rest

export
rankOf : RankTable -> LockGroupRef -> Lookup Bits32
rankOf rt g = lookupAssocBy (==) g (map (\(i, x) => (x, i)) (rankedGroups rt))

||| The locks of every program, the group ranks, and the relation ranks of the exposed row locks.
||| The locks of every program, where each write function takes them (its lock point: before its first statement,
||| or right after the read statements its keys need), the group ranks, and the relation ranks of the exposed row
||| locks.
export
data LockPlan : Type where
  MkLockPlan : (holdings : Holdings) -> (points : TotalMap Nat Nat) -> (ranks : RankTable) -> (rowRanks : List RelRef)
            -> LockPlan

export
planHoldings : LockPlan -> Holdings
planHoldings (MkLockPlan h _ _ _) = h

export
planPoints : LockPlan -> TotalMap Nat Nat
planPoints (MkLockPlan _ lp _ _) = lp

export
planRanks : LockPlan -> RankTable
planRanks (MkLockPlan _ _ r _) = r

export
planRowRanks : LockPlan -> List RelRef
planRowRanks (MkLockPlan _ _ _ rr) = rr

rankTableOf : Holdings -> RankTable
rankTableOf h = MkRankTable (dedup (sort (concatMap (\(_, xs) => map (\x => targetGroup x.target) xs) (mapToList h.held))))
  where
    dedup : List LockGroupRef -> List LockGroupRef
    dedup (a :: b :: rest) = if a == b then dedup (b :: rest) else a :: dedup (b :: rest)
    dedup xs = xs

||| Proof term: every READ COMMITTED schedule of the catalogue under the plan is conflict serializable.
export
data RobustRC : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  MkRobustRC : RobustRC cat plan

||| Proof term: no wait cycle among calls of the catalogue under the plan.
export
data DeadlockFree : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  MkDeadlockFree : DeadlockFree cat plan

||| What `checkPlan` finds.
public export
data PlanCheck : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  PlanHolds : (0 robust : RobustRC cat plan) -> (0 deadlockFree : DeadlockFree cat plan) -> PlanCheck cat plan
  NotRobust : (cycle : DangerousCycle) -> PlanCheck cat plan
  RowOrderBroken : (from : RelRef) -> (to : RelRef) -> PlanCheck cat plan

rankIn : List RelRef -> RelRef -> Lookup Nat
rankIn rs r = indexWhere (== r) rs

ascends : List RelRef -> (RelRef, RelRef) -> Bool
ascends rs (a, b) = case (rankIn rs a, rankIn rs b) of
  (Found i, Found j) => i < j
  _ => False

||| Check a plan against the catalogue: rebuild its summary graph, find no dangerous cycle under the held locks,
||| and find every exposed row lock taken in strictly ascending relation rank.
export
checkPlan : (cat : Catalogue) -> (plan : LockPlan) -> PlanCheck cat plan
checkPlan cat plan =
  let ctx = contextOf cat (planPoints plan)
      h = planHoldings plan
   in case dangerousCycles h ctx.graph of
        (c :: _) => NotRobust c
        [] => case findFirst (\e => not (ascends (planRowRanks plan) e)) (precedence ctx.lockers h) of
          Found (a, b) => RowOrderBroken a b
          Missing => PlanHolds MkRobustRC MkDeadlockFree

-- ===========================================================================================================
-- Planning
-- ===========================================================================================================

||| The plan of the catalogue with its proof terms. Its rank table is the plan's (`planRanks`).
public export
record RobustPlan (cat : Catalogue) where
  constructor MkRobustPlan
  plan : LockPlan
  0 robust : RobustRC cat plan
  0 deadlockFree : DeadlockFree cat plan

withoutHeld : Nat -> Held -> Holdings -> Holdings
withoutHeld p x h =
  MkHoldings (insertMap p (filter (\y => not (y.target == x.target)) (holdingsOf h p)) h.held)

finish : Context -> Holdings -> LockPlan
finish ctx h =
  let edges = precedence ctx.lockers h
   in MkLockPlan h ctx.graph.lockPoints (rankTableOf h) (lookupOr [] (rowRanksOf edges))

holdsAll : Context -> Holdings -> Bool
holdsAll ctx h = case dangerousCycles h ctx.graph of
  (_ :: _) => False
  [] => isFound (rowRanksOf (precedence ctx.lockers h))

||| A program's locks under a set of needs: each target some need of one of its classes names.
programHolds : Context -> TotalMap LockNeed () -> Nat -> List Held
programHolds ctx needs p =
  holdingsOf (foldl add noHoldings (lookupOr [] (lookupMap p ctx.classesOfProgram))) p
  where
    add : Holdings -> AccessClass -> Holdings
    add h c = foldl (\acc, (i, t) => if memberMap (MkLockNeed c.classId i) needs then hold ctx p t acc else acc) h (indexed 0 c.targets)
      where
        indexed : Nat -> List LockTarget -> List (Nat, LockTarget)
        indexed _ [] = []
        indexed i (x :: xs) = (i, x) :: indexed (S i) xs

sameHeld : List Held -> List Held -> Bool
sameHeld a b = andB (length a == length b) (all (\x => any (\y => andB (x.target == y.target) (x.heldMode == y.heldMode)) b) a)

||| The program edges a change of holdings returns: counterflow links at a changed program's classes that the
||| old statuses serialized and the new ones do not.
returnedEdges : Context -> Holdings -> Holdings -> List Nat -> List ProgramEdge
returnedEdges ctx h h' changed = concatMap atProgram changed
  where
    classOf : Nat -> Lookup AccessClass
    classOf i = lookupMap i ctx.classAt

    sers : ClassLink -> List SerializerAt
    sers l = case l.linkFlow of { CounterflowLink ss => ss; NonCounterflowLink => [] }

    flips : List Nat -> List Nat -> List Nat -> List Nat -> List SerializerAt -> Bool
    flips sa sb sa' sb' [] = False
    flips sa sb sa' sb' (x :: xs) =
      let ss = x :: xs in andB (linkSerialized sa sb ss) (not (linkSerialized sa' sb' ss))

    edge : AccessClass -> (Nat, Effect) -> AccessClass -> (Nat, Effect) -> ProgramEdge
    edge c (p, e) d (q, f) =
      MkProgramEdge p q True e.pos (readTypeOf c.sample.op) (not c.fromRead) f.pos f.stmtWrites

    atClass : Nat -> AccessClass -> List ProgramEdge
    atClass p c =
      let mine = filter (\(q, _) => q == p) c.members
          sa = statusOf h p c
          sa' = statusOf h' p c
          outs = concatMap (\l => case classOf l.toClass of
                   Missing => []
                   Found d => [ edge c m d n | m <- mine, n <- d.members
                              , flips sa (statusOf h (fst n) d) sa' (statusOf h' (fst n) d) (sers l) ])
                 (lookupOr [] (lookupMap c.classId ctx.cfFrom))
          ins = concatMap (\l => case classOf l.fromClass of
                  Missing => []
                  Found d => [ edge d n c m | m <- mine, n <- d.members
                             , flips (statusOf h (fst n) d) sa (statusOf h' (fst n) d) sa' (sers l) ])
                (lookupOr [] (lookupMap c.classId ctx.cfTo))
       in if sa == sa' then [] else outs ++ ins

    atProgram : Nat -> List ProgramEdge
    atProgram p = concatMap (atClass p) (lookupOr [] (lookupMap p ctx.classesOfProgram))

||| Whether a change of holdings can un-serialize a row link: a changed program has a row-locking class (the row
||| order is then ranked again in full, O(A + L)).
rowsMayReturn : Context -> List Nat -> Bool
rowsMayReturn ctx changed =
  any (\p => any (\c => not (isNil (lookupOr [] (lookupMap c.classId ctx.rowAt)))) (lookupOr [] (lookupMap p ctx.classesOfProgram)))
      changed

||| How many program edges deciding a change locally would walk: the members of the classes linked to the changed
||| programs' classes. Where that passes the accesses, one full check (near-linear) is cheaper.
localCost : Context -> List Nat -> Nat
localCost ctx changed = sum (map atProgram changed)
  where
    atProgram : Nat -> Nat
    atProgram p = sum (map (\c => lookupOr 0 (lookupMap c.classId ctx.linkedSize)) (lookupOr [] (lookupMap p ctx.classesOfProgram)))

||| Drop each need whose plan still holds without it, whole-relation needs first: the plan is inclusion-minimal in
||| needs. Dropping a need changes the locks of its class's members alone: the counterflow edges that returns are
||| decided against the kept component state (`addEdges`) where they are fewer than the accesses, the row order is
||| ranked again where those members lock rows, and a full check (near-linear) runs where the returned edges would be
||| more, or one runs backward between components. Each need costs at most O((A + L) log), so the planner is
||| O(N (A + L) log) for N needs, both bounded by the classes.
prune : Context -> Holdings -> CycleState -> TotalMap LockNeed () -> List LockNeed -> TotalMap LockNeed ()
prune _ _ _ kept [] = kept
prune ctx h st kept (n :: rest) =
  let without = deleteMap n kept
      needSet = without
      members = nubNat (map fst (lookupOr [] (mapLookup (\c => c.members) (lookupMap n.needClass ctx.classAt))))
      newHeld : List (Nat, List Held)
      newHeld = map (\p => (p, programHolds ctx needSet p)) members
      changedHeld : List (Nat, List Held)
      changedHeld = filter (\(p, xs) => not (sameHeld xs (holdingsOf h p))) newHeld
      changed : List Nat
      changed = map fst changedHeld
      h' = foldl (\acc, (p, xs) => MkHoldings (insertMap p xs acc.held)) h changedHeld
   in if isNil changed then prune ctx h st without rest
      else if not (rowsHold changed h') then prune ctx h st kept rest
      else case decide changed h' of
        StillSafe st' => prune ctx h' st' without rest
        MakesDangerous => prune ctx h st kept rest
        JoinsComponents => case dangerousCycles h' ctx.graph of
          [] => prune ctx h' (cycleState h' ctx.graph) without rest
          _ => prune ctx h st kept rest
  where
    rowsHold : List Nat -> Holdings -> Bool
    rowsHold changed h' = if rowsMayReturn ctx changed then isFound (rowRanksOf (precedence ctx.lockers h')) else True

    decide : List Nat -> Holdings -> EdgeAddition
    decide changed h' =
      if localCost ctx changed > ctx.accessCount then JoinsComponents else addEdges st (returnedEdges ctx h h' changed)

    nubNat : List Nat -> List Nat
    nubNat xs = map fst (mapToList (foldl (\m, x => insertMap x () m) emptyMap xs))

relationWide : Context -> LockNeed -> Bool
relationWide ctx n = case lookupMap n.needClass ctx.classAt of
  Found c => n.needTarget + 1 == length c.targets
  Missing => False

||| The coarse plan: every write function holds every relation it touches.
coarseHoldings : Context -> Holdings
coarseHoldings ctx = foldl addSet noHoldings (map snd (mapToList ctx.effects))
  where
    addSet : Holdings -> EffectSet -> Holdings
    addSet h es =
      if es.snapshotRead then h
      else foldl (\acc, e => hold ctx es.program (RelationLock e.access.rel) acc) h es.effects

export
coarsePlan : Catalogue -> LockPlan
coarsePlan cat = let ctx = contextOf cat emptyMap in finish ctx (coarseHoldings ctx)

faultOf : PlanCheck cat pl -> String
faultOf (PlanHolds _ _) = "the plan holds"
faultOf (NotRobust c) =
  "lock planning left a dangerous cycle over programs " ++ show c.component ++ " (site at program " ++ show c.site
    ++ "): a counterflow link on " ++ c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName.name
faultOf (RowOrderBroken a b) =
  "lock planning left exposed row locks of " ++ a.relName.name ++ " before " ++ b.relName.name

||| The plan of a catalogue: serve the dangerous cycles' counterflow edges, rank or serialize the row locks,
||| prune to an inclusion-minimal plan, and check it. A plan that fails its own check is an engine fault
||| (`Internal`), never the author's and never hidden behind coarser locks.
export
planWith : Catalogue -> TotalMap Nat Nat -> LockPlan
planWith cat lps =
  let ctx = contextOf cat lps
      robust = breakCycles ctx (S (length ctx.graph.links)) []
      ordered = orderRows ctx (S (lockedRelationCount ctx.lockers)) robust
      order = filter (relationWide ctx) ordered ++ filter (not . relationWide ctx) ordered
      h0 = holdingsOfNeeds ctx ordered
      kept = prune ctx h0 (cycleState h0 ctx.graph) (foldl (\m, x => insertMap x () m) emptyMap ordered) order
   in finish ctx (holdingsOfNeeds ctx (mapKeys kept))

||| Every write function whose keys need a read, at its latest lock point.
latePoints : Catalogue -> TotalMap Nat Nat
latePoints cat = go 0 cat.programs emptyMap
  where
    go : Nat -> List ProgramFacts -> TotalMap Nat Nat -> TotalMap Nat Nat
    go _ [] m = m
    go i (p :: ps) m = let lp = lateLockPoint p in go (S i) ps (if lp > 0 then insertMap i lp m else m)

||| The plan of a catalogue: serve the dangerous cycles' counterflow links, rank or serialize the row locks, prune
||| to an inclusion-minimal plan, and check it. A write function whose keys need a read takes its locks after that
||| read; where a dangerous cycle needs a read before that point serialized, those functions take their locks
||| before their first statement instead (their read-keyed locks unused) and the catalogue is planned again, at
||| most once per function. A plan that fails its own check otherwise is an engine fault (`Internal`), never the
||| author's and never hidden behind coarser locks.
export
planLocks : (cat : Catalogue) -> Outcome (RobustPlan cat)
planLocks cat = go (S (length cat.programs)) (latePoints cat)
  where
    go : Nat -> TotalMap Nat Nat -> Outcome (RobustPlan cat)
    go Z _ = Internal (MkIce "lock planning ran out of lock points to move")
    go (S fuel) lps =
      let plan = planWith cat lps
       in case checkPlan cat plan of
            PlanHolds r d => Done (MkRobustPlan plan r d)
            NotRobust c =>
              case filter (\p => memberMap p lps) c.component of
                [] => Internal (MkIce (faultOf (the (PlanCheck cat plan) (NotRobust c))))
                early => go fuel (foldl (\m, p => deleteMap p m) lps early)
            fault => Internal (MkIce (faultOf fault))

-- ===========================================================================================================
-- Two generations at once
-- ===========================================================================================================

||| A recorded plan (the snapshot's), whose locks the installed write functions take. It holds no proof term:
||| only `checkPlan` or `checkAcross` decide anything of it.
export
recordedPlan : Holdings -> TotalMap Nat Nat -> LockPlan
recordedPlan h lps = MkLockPlan h lps (rankTableOf h) []

||| Why two generations of write functions cannot run side by side.
public export
data ConflictReason : Type where
  ||| A dangerous cycle of the union of the two catalogues under their own locks.
  AcrossNotRobust : (cycle : DangerousCycle) -> ConflictReason
  ||| A cycle of the exposed row locks of the union.
  AcrossRowOrder : (relations : NonEmpty RelRef) -> ConflictReason

public export
data AcrossCheck : Type where
  RunsTogether : AcrossCheck
  Conflicts : (reasons : NonEmpty ConflictReason) -> AcrossCheck

relNames : List RelRef -> String
relNames [] = ""
relNames [r] = r.relName.name
relNames (r :: rs) = r.relName.name ++ ", " ++ relNames rs

||| A conflict between two generations, as the migration plan prints it.
export
renderConflict : ConflictReason -> String
renderConflict (AcrossNotRobust c) =
  "the old and the new write functions together are not robust under READ COMMITTED: a counterflow link on "
    ++ c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName.name ++ " lies on a dangerous cycle"
renderConflict (AcrossRowOrder rs) =
  "the old and the new write functions together take row locks of " ++ relNames (neToList rs)
    ++ " in a cycle, so they can deadlock"

shiftHoldings : Nat -> Holdings -> Holdings
shiftHoldings n h = MkHoldings (foldl (\m, (p, xs) => insertMap (n + p) xs m) emptyMap (mapToList h.held))

unionHoldings : Holdings -> Holdings -> Holdings
unionHoldings a b = MkHoldings (foldl (\m, (p, xs) => insertMap p xs m) a.held (mapToList b.held))

||| Whether the installed generation (its catalogue and recorded plan) and a new one (with its plan) can run at
||| once: the union of the two catalogues, every program under its own generation's locks, has no dangerous cycle
||| and a row order. Advisory locks order by lock id alone, so the two lock statements never wait in a cycle.
export
checkAcross : (old : Catalogue) -> (oldPlan : LockPlan) -> {new : Catalogue} -> RobustPlan new -> AcrossCheck
checkAcross old oldPlan rp =
  let union = MkCatalogue (old.programs ++ new.programs) (old.constraints ++ new.constraints)
      ctx = contextOf union (foldl (\m, (p, x) => insertMap (length old.programs + p) x m) (planPoints oldPlan) (mapToList (planPoints rp.plan)))
      h = unionHoldings (planHoldings oldPlan) (shiftHoldings (length old.programs) (planHoldings rp.plan))
      cycles = map AcrossNotRobust (dangerousCycles h ctx.graph)
      rows = case precedenceCycle (precedence ctx.lockers h) of
        Found rs => [AcrossRowOrder rs]
        Missing => []
   in case cycles ++ rows of
        [] => RunsTogether
        (r :: rs) => Conflicts (MkNonEmpty r rs)

-- ===========================================================================================================
-- What lowering and the report read
-- ===========================================================================================================

||| A program of the catalogue at its path: minted only by `programIx` (and the report), so a lock statement's
||| proof names the program it was checked for and no index outside the catalogue exists.
export
data ProgramIx : (cat : Catalogue) -> (dp : DeclPath) -> Type where
  MkProgramIx : (programIndex : Nat) -> ProgramIx cat dp

export
programIndexOf : ProgramIx cat dp -> Nat
programIndexOf (MkProgramIx i) = i

export
programIx : {cat : Catalogue} -> RobustPlan cat -> (dp : DeclPath) -> Lookup (ProgramIx cat dp)
programIx _ dp =
  mapLookup MkProgramIx (indexWhere (\p => p.path == dp) cat.programs)

||| What one take locks: a whole relation (one lock, its id the relation's tag), or a keyed group at each key
||| the program binds it at (one lock per key; per row of a batch input where a key term is a batch field).
public export
data TakeTarget : Type where
  RelationTake : (rel : RelRef) -> TakeTarget
  GroupTake : (group : GroupId) -> (keys : NonEmpty (NonEmpty KeyTerm)) -> TakeTarget

||| One take of a program's lock statement: one lock group at its rank, in one mode (exclusive where any of its
||| locks is held exclusively).
public export
record LockTake where
  constructor MkLockTake
  target : TakeTarget
  rank : Bits32
  mode : LockMode

export
takeGroup : LockTake -> LockGroupRef
takeGroup t = case t.target of
  RelationTake r => WholeRelation r
  GroupTake g _ => KeyedGroup g

takeOf : List Held -> (Bits32, LockGroupRef) -> Lookup LockTake
takeOf held (rank, g) =
  case filter (\x => targetGroup x.target == g) held of
    [] => Missing
    (x :: xs) =>
      let mode = if any (\y => y.heldMode == ExclusiveLock) (x :: xs) then ExclusiveLock else SharedLock
       in mapLookup (\t => MkLockTake t rank mode) (targetOf g (x :: xs))
  where
    keyOf : Held -> List (NonEmpty KeyTerm)
    keyOf y = case y.target of
      GroupAt _ k => [k]
      RelationLock _ => []

    targetOf : LockGroupRef -> List Held -> Lookup TakeTarget
    targetOf (WholeRelation r) _ = Found (RelationTake r)
    targetOf (KeyedGroup gid) ys = case neFromList (nub (concatMap keyOf ys)) of
      HasElements ks => Found (GroupTake gid ks)
      EmptyList => Missing

takesAt : RobustPlan cat -> Nat -> List LockTake
takesAt rp p =
  let held = holdingsOf (planHoldings rp.plan) p
   in filterMapLookup (takeOf held) (rankedGroups (planRanks rp.plan))

||| A program's lock statement, by ascending rank; empty for a program that takes no lock.
export
lockTakes : RobustPlan cat -> ProgramIx cat dp -> List LockTake
lockTakes rp ix = takesAt rp (programIndexOf ix)

||| The advisory locks one call takes: a fixed count, plus counts per row of a batch input (the product of the
||| named inputs' rows where a key draws on several).
public export
record LockCount where
  constructor MkLockCount
  fixedLocks : Nat
  perRows : List (NonEmpty String, Nat)

batchesOf : NonEmpty KeyTerm -> List String
batchesOf k = sort (nub (concatMap batch (neToList k)))
  where
    batch : KeyTerm -> List String
    batch (KeyBatchField b _) = [b]
    batch (KeyParam _) = []
    batch (KeyClaim _) = []
    batch (KeyConst _ _) = []
    batch (KeyFromRead _ _) = []

addScaled : NonEmpty String -> List (NonEmpty String, Nat) -> List (NonEmpty String, Nat)
addScaled bs [] = [(bs, 1)]
addScaled bs ((cs, n) :: rest) = if bs == cs then (cs, S n) :: rest else (cs, n) :: addScaled bs rest

||| The count of what the lock statement takes, summed over its takes.
countTakes : List LockTake -> LockCount
countTakes ts = foldl add (MkLockCount 0 []) ts
  where
    addKey : LockCount -> NonEmpty KeyTerm -> LockCount
    addKey c k = case batchesOf k of
      [] => { fixedLocks $= S } c
      (b :: bs) => { perRows $= addScaled (MkNonEmpty b bs) } c

    add : LockCount -> LockTake -> LockCount
    add c t = case t.target of
      RelationTake _ => { fixedLocks $= S } c
      GroupTake _ ks => foldl addKey c (neToList ks)

export
lockCountOf : RobustPlan cat -> ProgramIx cat dp -> LockCount
lockCountOf rp ix = countTakes (lockTakes rp ix)

||| One program's locks, as the lock report prints them.
public export
record ProgramLockReport where
  constructor MkProgramLockReport
  program : DeclPath
  takes : List LockTake
  count : LockCount

||| Every program's lock statement and lock count, in catalogue order; the global order is `rankedGroups`.
export
lockReport : {cat : Catalogue} -> RobustPlan cat -> List ProgramLockReport
lockReport rp = go 0 cat.programs
  where
    go : Nat -> List ProgramFacts -> List ProgramLockReport
    go _ [] = []
    go i (p :: ps) = let ts = takesAt rp i in MkProgramLockReport p.path ts (countTakes ts) :: go (S i) ps

||| A plan with one lock removed, for the negative controls: `checkPlan` must refuse it.
export
dropLock : LockPlan -> Nat -> Held -> LockPlan
dropLock (MkLockPlan h lp r rr) p x = MkLockPlan (withoutHeld p x h) lp r rr

||| Every lock of a plan, by program.
export
planLocksHeld : LockPlan -> List (Nat, Held)
planLocksHeld plan = concatMap (\(p, xs) => map (\x => (p, x)) xs) (mapToList (planHoldings plan).held)

-- ===========================================================================================================
-- The lock statement's proof
-- ===========================================================================================================

||| Proof term: these lock keys are the program's lock statement under the plan: one per take, in its order
||| (strictly ascending rank), each in its take's mode and with the lock ids the lowering resolved for that take.
||| Minted only by `orderLocks`, which builds the keys itself.
export
data LockOrder : RobustPlan cat -> ProgramIx cat dp -> List LockKey -> Type where
  MkLockOrder : LockOrder rp ix ks

||| The lock ids of one take, as the lowering resolves its key terms inside the function (parameters, claims,
||| a batch input's rows), or why it cannot (an engine fault: the function lacks a term the plan binds).
public export
data TakeSql : Type where
  TakeSelect : SelectStmt -> TakeSql
  TakeUnresolved : (reason : String) -> TakeSql

||| The installation's one lock proof term, `lockEv` of every write and apply function: the keys are the lock
||| statement the plan gives the function's own program (its path).
export
data InstallationLocks : RobustPlan cat -> DeclPath -> List LockKey -> Type where
  ProgramLocks : {0 ix : ProgramIx cat dp} -> (0 ordered : LockOrder rp ix ks) -> InstallationLocks rp dp ks

||| What `orderLocks` gives: the lock statement's keys with their proof terms, or the take the lowering could
||| not resolve.
public export
data LockOrdering : (rp : RobustPlan cat) -> (dp : DeclPath) -> Type where
  LocksOrdered : (keys : List LockKey) -> (0 ordered : InstallationLocks rp dp keys) -> LockOrdering rp dp
  LockUnresolved : (at : Nat) -> (reason : String) -> LockOrdering rp dp

advisoryMode : LockMode -> AdvisoryMode
advisoryMode ExclusiveLock = LockExclusive
advisoryMode SharedLock = LockShared

data Resolved : Type where
  AllResolved : List LockKey -> Resolved
  Unresolved : Nat -> String -> Resolved

resolveAll : (LockTake -> TakeSql) -> Nat -> List LockTake -> Resolved
resolveAll _ _ [] = AllResolved []
resolveAll f i (t :: ts) = case f t of
  TakeUnresolved why => Unresolved i why
  TakeSelect sel => case resolveAll f (S i) ts of
    Unresolved j why => Unresolved j why
    AllResolved ks => AllResolved (MkLockKey t.rank (advisoryMode t.mode) sel :: ks)

||| The program's lock statement: its takes in rank order, each resolved to its lock ids by the lowering, the
||| keys built here so they match the takes one for one in rank and mode. A program the plan gives no lock has
||| the empty statement, proved too (every write function's lock statement is mandatory).
export
orderLocks : (rp : RobustPlan cat) -> (ix : ProgramIx cat dp) -> (resolve : LockTake -> TakeSql)
          -> LockOrdering rp dp
orderLocks rp ix resolve = case resolveAll resolve 0 (lockTakes rp ix) of
  Unresolved i why => LockUnresolved i why
  AllResolved ks => LocksOrdered ks (ProgramLocks {ix} MkLockOrder)

||| Where a program's lock statement stands: before its first statement (0), or right after its split reads (the
||| length of `splitReadsOf`); never elsewhere.
export
lockPointOf : RobustPlan cat -> ProgramIx cat dp -> Nat
lockPointOf rp ix = lookupOr 0 (lookupMap (programIndexOf ix) (planPoints rp.plan))

||| A plan as the snapshot holds it (`locks`): every program's locks and lock point.
export
lockPlanJson : LockPlan -> Json
lockPlanJson plan = JObject
  [ ("holdings", holdingsJson (planHoldings plan))
  , ("points", JArray (map (\(p, n) => JObject [("point", natJson n), ("program", natJson p)]) (mapToList (planPoints plan)))) ]

||| The plan a snapshot holds, without proof terms (`checkAcross` decides it).
export
lockPlanFromJson : Json -> Lookup LockPlan
lockPlanFromJson j =
  readThen (field "holdings" holdingsFromJson j) (\h =>
  mapLookup (\ps => recordedPlan h (foldl (\m, (p, n) => insertMap p n m) emptyMap ps)) (field "points" (readEach point) j))
  where
    point : Json -> Lookup (Nat, Nat)
    point e = readThen (field "program" readNat e) (\p => mapLookup (\n => (p, n)) (field "point" readNat e))

||| The Changes whose source queries a program reads before its lock statement, in Change order: split read n is
||| Change n of this list. Its length is the program's lock point where that point is late; at lock point 0 the
||| split reads still run, after the lock statement (the catalogue's statements, and so their positions, never
||| depend on the plan).
export
splitReadsOf : {cat : Catalogue} -> RobustPlan cat -> ProgramIx cat dp -> List Nat
splitReadsOf _ ix = case indexList (programIndexOf ix) cat.programs of
  Found p => case p.body of
    WriteBody rs _ => map (\r => r.change) rs
    SnapshotRead _ => []
  Missing => []
