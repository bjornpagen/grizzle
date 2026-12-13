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

contextOfGraph : SummaryGraph -> Context
contextOfGraph g =
  let es = foldl (\m, s => insertMap s.program s m) emptyMap g.effectSets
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

contextOf : Catalogue -> TotalMap Nat Nat -> Context
contextOf cat lps = contextOfGraph (buildSummaryGraph cat (decideCoordination cat) lps)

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
  needClass : AccessClass
  ||| The target's index among the class's targets (the need's order) and the target itself.
  needIndex : Nat
  needLock : LockTarget

Eq LockNeed where
  MkLockNeed a b _ == MkLockNeed c d _ = andB (a.classId == c.classId) (b == d)

Ord LockNeed where
  compare (MkLockNeed a b _) (MkLockNeed c d _) = case compare a.classId c.classId of { EQ => compare b d; o => o }

holdingsOfNeeds : Context -> List LockNeed -> Holdings
holdingsOfNeeds ctx ns = foldl (\h, n => foldl (\acc, (p, _) => hold ctx p n.needLock acc) h n.needClass.members) noHoldings ns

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
  (s :: _) => addNeed (MkLockNeed l.linkTo.ofClass s.toTarget s.toLock) (addNeed (MkLockNeed l.linkFrom.ofClass s.fromTarget s.fromLock) ns)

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
      byGroup = if any (\c => entersSecondaryUnique c.sample.op) lockers then Missing
                else commonGroup (if any (\c => insertsRows c.sample.op) lockers then declaredOnly else groupsOf) lockers
   in foldl (\acc, c => foldl (\a, n => addNeed n a) acc (needOf byGroup c)) ns lockers
  where
    -- The class's lockable groups, read off its targets (never its sample's bindings: a binding whose key is not
    -- known at the lock point is not among the targets).
    groupsOf : AccessClass -> List GroupId
    groupsOf c = case c.lockable of
      BeforeLockPoint => []
      AfterLockPoint gs _ => map fst gs

    -- an insert's key wait is serialized only by a group leading the relation's key (`RowOrder.keyWaitServes`)
    declaredOnly : AccessClass -> List GroupId
    declaredOnly c = filter (\g => case g of { Declared _ => True; ConstraintKey _ => False }) (groupsOf c)

    insertsRows : AccessOp -> Bool
    insertsRows (Ins _ _) = True
    insertsRows _ = False

    commonGroup : (AccessClass -> List GroupId) -> List AccessClass -> Lookup GroupId
    commonGroup _ [] = Missing
    commonGroup gs (c :: rest) = headLookup (sort (filter (\g => all (\d => elem g (gs d)) rest) (gs c)))

    -- The class's lock of that group, else its relation's lock, which is always last among a class's targets past
    -- its lock point. A row-locking class is a statement's access, and statements follow the lock point, so the
    -- before-lock-point arm locks nothing because nothing there takes a row lock.
    needOf : Lookup GroupId -> AccessClass -> List LockNeed
    needOf byG c = case c.lockable of
      BeforeLockPoint => []
      AfterLockPoint gs r =>
        let wholeNeed = MkLockNeed c (length gs) (RelationLock r)
         in case byG of
              Missing => [wholeNeed]
              Found g => [groupNeed g wholeNeed 0 gs]
      where
        groupNeed : GroupId -> LockNeed -> Nat -> List (GroupId, NonEmpty KeyTerm) -> LockNeed
        groupNeed _ none _ [] = none
        groupNeed g none i ((h, k) :: rest) = if h == g then MkLockNeed c i (GroupAt h k) else groupNeed g none (S i) rest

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

||| What makes a plan not a plan of its catalogue, whatever its locks prove: a recorded plan read back from a
||| snapshot, or a stale one, is refused here before anything is proved of it.
public export
data PlanFault : Type where
  ||| A lock point for a program the catalogue does not have.
  PointPastPrograms : (program : Nat) -> PlanFault
  ||| A late lock point that is not right after the program's split reads (or a program with none).
  PointNotAfterSplitReads : (program : Nat) -> (point : Nat) -> PlanFault
  ||| Locks held by a program the catalogue does not have.
  HeldPastPrograms : (program : Nat) -> PlanFault
  ||| A single-snapshot read holding a lock (reads never lock).
  SnapshotReadHolds : (program : Nat) -> PlanFault
  ||| A program holding one lock twice.
  HeldTwice : (program : Nat) -> PlanFault
  ||| A held lock whose key reads a split read the program has not run at its lock point.
  KeyUnreadAtPoint : (program : Nat) -> PlanFault
  ||| A rank table that is not the held groups', ascending.
  RanksNotHeld : PlanFault
  ||| A relation ranked twice among the row ranks.
  RowRankRepeats : (rel : RelRef) -> PlanFault

||| What `checkPlan` finds.
public export
data PlanCheck : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  PlanHolds : (0 robust : RobustRC cat plan) -> (0 deadlockFree : DeadlockFree cat plan) -> PlanCheck cat plan
  NotRobust : (cycle : DangerousCycle) -> PlanCheck cat plan
  RowOrderBroken : (from : RelRef) -> (to : RelRef) -> PlanCheck cat plan
  Malformed : (fault : PlanFault) -> PlanCheck cat plan

rankIn : List RelRef -> RelRef -> Lookup Nat
rankIn rs r = indexWhere (== r) rs

ascends : List RelRef -> (RelRef, RelRef) -> Bool
ascends rs (a, b) = case (rankIn rs a, rankIn rs b) of
  (Found i, Found j) => i < j
  _ => False

||| Every fault of a plan for its catalogue (`PlanFault`), each program's facts read once.
planFaults : Catalogue -> LockPlan -> List PlanFault
planFaults cat plan =
  let facts = numbered 0 cat.programs emptyMap
      points = planPoints plan
      h = planHoldings plan
      pointFaults = concatMap (pointFault facts) (mapToList points)
      heldFaults = concatMap (heldFault facts points) (mapToList h.held)
      ranks = if map snd (rankedGroups (planRanks plan)) == map snd (rankedGroups (rankTableOf h)) then [] else [RanksNotHeld]
      rows = map RowRankRepeats (repeats (planRowRanks plan))
   in pointFaults ++ heldFaults ++ ranks ++ rows
  where
    numbered : Nat -> List ProgramFacts -> TotalMap Nat ProgramFacts -> TotalMap Nat ProgramFacts
    numbered _ [] m = m
    numbered i (p :: ps) m = numbered (S i) ps (insertMap i p m)

    -- one program's locks are few: each against the ones after it
    heldTwice : List LockTarget -> Bool
    heldTwice [] = False
    heldTwice (t :: ts) = orB (elem t ts) (heldTwice ts)

    -- the relations ranked more than once, each once
    repeats : List RelRef -> List RelRef
    repeats rs = map fst (filter (\(_, n) => n > 1) (mapToList (foldl (\m, r => insertWithMap (+) r (the Nat 1) m) emptyMap rs)))

    pointFault : TotalMap Nat ProgramFacts -> (Nat, Nat) -> List PlanFault
    pointFault facts (p, n) = case lookupMap p facts of
      Missing => [PointPastPrograms p]
      Found f => case f.body of
        WriteBody rs _ => if andB (n > 0) (n == length rs) then [] else [PointNotAfterSplitReads p n]
        SnapshotRead _ => [PointNotAfterSplitReads p n]

    heldFault : TotalMap Nat ProgramFacts -> TotalMap Nat Nat -> (Nat, List Held) -> List PlanFault
    heldFault facts points (p, xs) = case lookupMap p facts of
      Missing => [HeldPastPrograms p]
      Found f =>
        if andB (isSnapshotRead f) (not (isNil xs)) then [SnapshotReadHolds p]
        else
          let point = case lookupMap p points of { Found n => n; Missing => 0 }
              twice = if heldTwice (map (\x => x.target) xs) then [HeldTwice p] else []
              unread = if any (\x => case x.target of { GroupAt _ k => keyNeedsRead k > point; RelationLock _ => False }) xs
                         then [KeyUnreadAtPoint p] else []
           in twice ++ unread

||| Check a plan against the catalogue: refuse a plan that is not one of the catalogue (`PlanFault`), rebuild its
||| summary graph, find no dangerous cycle under the held locks, and find every exposed row lock taken in
||| strictly ascending relation rank.
export
checkPlan : (cat : Catalogue) -> (plan : LockPlan) -> PlanCheck cat plan
checkPlan cat plan = case planFaults cat plan of
  (f :: _) => Malformed f
  [] =>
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
    add h c = foldl (\acc, (i, t) => if memberMap (MkLockNeed c i t) needs then hold ctx p t acc else acc) h (indexed 0 (targets c))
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

    edge : ClassLink -> AccessClass -> (Nat, Effect) -> AccessClass -> (Nat, Effect) -> ProgramEdge
    edge l c (p, e) d (q, f) =
      MkProgramEdge p q True e.pos l.sourceReads (not c.fromRead) (not d.fromRead) f.pos f.stmtWrites

    atClass : Nat -> AccessClass -> List ProgramEdge
    atClass p c =
      let mine = filter (\(q, _) => q == p) c.members
          sa = statusOf h p c
          sa' = statusOf h' p c
          outs = concatMap (\l => case classOf l.toClass of
                   Missing => []
                   Found d => [ edge l c m d n | m <- mine, n <- d.members
                              , flips sa (statusOf h (fst n) d) sa' (statusOf h' (fst n) d) (sers l) ])
                 (lookupOr [] (lookupMap c.classId ctx.cfFrom))
          ins = concatMap (\l => case classOf l.fromClass of
                  Missing => []
                  Found d => [ edge l d n c m | m <- mine, n <- d.members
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
      members = nubNat (map fst n.needClass.members)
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
          [] => case cycleState h' ctx.graph of
            SafeCycleState st' => prune ctx h' st' without rest
            HasDangerousCycle => prune ctx h st kept rest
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
relationWide ctx n = case n.needLock of
  RelationLock _ => True
  GroupAt _ _ => False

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

export
planFaultText : PlanFault -> String
planFaultText (PointPastPrograms p) = "a lock point for program " ++ show p ++ ", which the catalogue does not have"
planFaultText (PointNotAfterSplitReads p n) = "program " ++ show p ++ "'s lock point " ++ show n ++ " is not right after its split reads"
planFaultText (HeldPastPrograms p) = "locks held by program " ++ show p ++ ", which the catalogue does not have"
planFaultText (SnapshotReadHolds p) = "the single-snapshot read " ++ show p ++ " holds a lock"
planFaultText (HeldTwice p) = "program " ++ show p ++ " holds one lock twice"
planFaultText (KeyUnreadAtPoint p) = "program " ++ show p ++ " locks a key read after its lock point"
planFaultText RanksNotHeld = "the rank table is not the held groups'"
planFaultText (RowRankRepeats r) = "the row ranks hold " ++ r.relName.name ++ " twice"

faultOf : PlanCheck cat pl -> String
faultOf (PlanHolds _ _) = "the plan holds"
faultOf (NotRobust c) =
  "lock planning left a dangerous cycle over programs " ++ show c.component ++ " (site at program " ++ show c.site
    ++ "): a counterflow link on " ++ c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName.name
faultOf (Malformed f) = "lock planning made a plan that is not its catalogue's: " ++ planFaultText f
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
   in case cycleState h0 ctx.graph of
        -- the needs left a dangerous cycle: nothing is pruned, and the plan's check names it
        HasDangerousCycle => finish ctx h0
        SafeCycleState st0 =>
          finish ctx (holdingsOfNeeds ctx (mapKeys (prune ctx h0 st0 (foldl (\m, x => insertMap x () m) emptyMap ordered) order)))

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
||| once: the union of the two generations' programs, every program under its own generation's coordination and
||| locks, has no dangerous cycle and a row order. Advisory locks order by lock id alone, so the two lock statements never wait in a cycle.
export
checkAcross : (old : Catalogue) -> (oldPlan : LockPlan) -> {new : Catalogue} -> RobustPlan new -> AcrossCheck
checkAcross old oldPlan rp =
  let n = length old.programs
      -- each generation's checks are coordinated as its own catalogue decided them (its compiled SQL takes
      -- exactly those probes' locks), over the union of the two generations' programs
      sets = effectSetsFrom (decideCoordination old) 0 old.programs ++ effectSetsFrom (decideCoordination new) n new.programs
      -- the old plan's entries for programs old does not have are not old's: they never reach new's programs
      oldPoints = foldl (\m, (p, x) => if p < n then insertMap p x m else m) emptyMap (mapToList (planPoints oldPlan))
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) oldPoints (mapToList (planPoints rp.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      oldHeld = MkHoldings (foldl (\m, (p, xs) => if p < n then insertMap p xs m else m) emptyMap (mapToList (planHoldings oldPlan).held))
      h = unionHoldings oldHeld (shiftHoldings n (planHoldings rp.plan))
      cycles = map AcrossNotRobust (dangerousCycles h ctx.graph)
      rows = case precedenceCycle (precedence ctx.lockers h) of
        Found rs => [AcrossRowOrder rs]
        Missing => []
   in case cycles ++ rows of
        [] => RunsTogether
        (r :: rs) => Conflicts (MkNonEmpty r rs)

||| A plan with one lock removed, for the negative controls: `checkPlan` must refuse it.
export
dropLock : LockPlan -> Nat -> Held -> LockPlan
dropLock (MkLockPlan h lp _ rr) p x = let h' = withoutHeld p x h in MkLockPlan h' lp (rankTableOf h') rr

||| Every lock of a plan, by program.
export
planLocksHeld : LockPlan -> List (Nat, Held)
planLocksHeld plan = concatMap (\(p, xs) => map (\x => (p, x)) xs) (mapToList (planHoldings plan).held)
