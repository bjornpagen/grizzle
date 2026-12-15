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
||| Aborted calls (RB-11-5). The theorems cover committed transactions, yet a call that fails a check (23514,
||| 23505, a refusal) is observable. An aborted call is treated as the committed, read-only prefix of its program up
||| to the statement that failed: its reads stay in the summary graph (every access of the program is in it,
||| whatever statement fails), its writes are never seen, so any cycle its observation could close is a cycle of
||| SuG(P) already, and RobustRC covers what an aborted call observed as well.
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Json
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Json
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Json
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Json
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total
-- ===========================================================================================================
-- Context: the catalogue's summary graph and each program's effects
-- ===========================================================================================================

record Context where
  constructor MkContext
  graph : SummaryGraph
  effects : TotalMap Nat EffectSet
  lockers : RowLockers
  ||| Each program's classes.
  classesOfProgram : TotalMap Nat (List AccessClass)
  ||| The counterflow links out of and into each class, and the row links at each class.
  cfFrom : TotalMap Nat (List ClassLink)
  cfTo : TotalMap Nat (List ClassLink)
  rowAt : TotalMap Nat (List RowLink)
  ||| For each class, the member counts of the classes its counterflow links reach (their sum is the program edges at
  ||| one member).
  linkedSize : TotalMap Nat (List Nat)
  ||| The catalogue's accesses.
  accessCount : Nat

contextOfGraph : SummaryGraph -> Context
contextOfGraph g =
  let es = foldl (\m, s => insertMap s.program s m) emptyMap g.effectSets
      byProgram = foldl (\m, c => foldl (\acc, (p, _) => insertWithMap (++) p [c] acc) m c.members) emptyMap g.classes
      cfs = filter (\l => case l.linkFlow of { CounterflowLink _ => True; NonCounterflowLink => False }) g.links
      rl = rowLockers g
      rows = foldl (\m, l => insertWithMap (++) l.toClass [l] (insertWithMap (++) l.fromClass [l] m)) emptyMap (rowLinksOf rl)
      linked = foldl (\m, l => insertWithMap (++) l.toClass.classId [length l.fromClass.members]
                                 (insertWithMap (++) l.fromClass.classId [length l.toClass.members] m)) emptyMap cfs
   in MkContext g es rl (map nub byProgram)
        (foldl (\m, l => insertWithMap (++) l.fromClass.classId [l] m) emptyMap cfs)
        (foldl (\m, l => insertWithMap (++) l.toClass.classId [l] m) emptyMap cfs) rows linked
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
breakCycles : Context -> Nat -> (List LockNeed, Nat) -> (List LockNeed, Nat)
breakCycles _ Z done = done
breakCycles ctx (S fuel) (ns, passes) = case dangerousCycles (holdingsOfNeeds ctx ns) ctx.graph of
  [] => (ns, S passes)
  cs =>
    let ns' = distinctNeeds (foldl serveLink ns (concatMap (\c => neToList c.writerLinks) cs))
     in if length ns' == length (distinctNeeds ns) then (ns', S passes) else breakCycles ctx fuel (ns', S passes)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                else commonGroup (if any (\c => insertsRows c.sample.op) lockers then declaredOnly else groupsOf) lockers
=======
                else commonGroup (if any (\c => opInserts c.sample.op) lockers then declaredOnly else groupsOf) lockers
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                else commonGroup (if any (\c => opInserts c.sample.op) lockers then declaredOnly else groupsOf) lockers
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                else commonGroup (if any (\c => opInserts c.sample.op) lockers then declaredOnly else groupsOf) lockers
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                else commonGroup (if any (\c => opInserts c.sample.op) lockers then declaredOnly else groupsOf) lockers
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in foldl (\acc, c => foldl (\a, n => addNeed n a) acc (needOf byGroup c)) ns lockers
  where
    -- The class's lockable groups, read off its targets (never its sample's bindings: a binding whose key is not
    -- known at the lock point is not among the targets).
    groupsOf : AccessClass -> List GroupId
    groupsOf c = case c.lockable of
      BeforeLockPoint => []
      AfterLockPoint gs _ => map fst gs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    -- an insert's key wait is serialized only by a group leading the relation's key (`RowOrder.keyWaitServes`)
    declaredOnly : AccessClass -> List GroupId
    declaredOnly c = filter (\g => case g of { Declared _ => True; ConstraintKey _ => False }) (groupsOf c)

    insertsRows : AccessOp -> Bool
    insertsRows (Ins _ _) = True
    insertsRows _ = False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- an insert's key wait is serialized only by a group leading the relation's key, or a grain of one
    -- (`RowOrder.keyWaitServes`)
    declaredOnly : AccessClass -> List GroupId
    declaredOnly c = filter (\g => case g of { Declared _ => True; GrainOf _ _ => True; ConstraintKey _ => False }) (groupsOf c)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        groupNeed : GroupId -> LockNeed -> Nat -> List (GroupId, NonEmpty KeyTerm) -> LockNeed
=======
        groupNeed : GroupId -> LockNeed -> Nat -> List (GroupId, GroupKey) -> LockNeed
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        groupNeed : GroupId -> LockNeed -> Nat -> List (GroupId, GroupKey) -> LockNeed
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        groupNeed : GroupId -> LockNeed -> Nat -> List (GroupId, GroupKey) -> LockNeed
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        groupNeed : GroupId -> LockNeed -> Nat -> List (GroupId, GroupKey) -> LockNeed
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        groupNeed _ none _ [] = none
        groupNeed g none i ((h, k) :: rest) = if h == g then MkLockNeed c i (GroupAt h k) else groupNeed g none (S i) rest

||| Serialize one relation of a precedence cycle per round until none is left; each round leaves its relation
||| with no exposed row lock, so the rounds are at most the relations.
orderRows : Context -> Nat -> (List LockNeed, Nat) -> (List LockNeed, Nat)
orderRows _ Z done = done
orderRows ctx (S fuel) (ns, passes) = case precedenceCycle (precedence ctx.lockers (holdingsOfNeeds ctx ns)) of
  Missing => (ns, S passes)
  Found (MkNonEmpty r _) => orderRows ctx fuel (serializeRelation ctx r ns, S passes)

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
  MkLockPlan : (holdings : Holdings) -> (points : TotalMap Nat Nat) -> (ranks : RankTable) -> (rowRanks : RowRanking)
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
planRowRanks : LockPlan -> RowRanking
planRowRanks (MkLockPlan _ _ _ rr) = rr

rankTableOf : Holdings -> RankTable
rankTableOf h = MkRankTable (dedup (sort (concatMap (\(_, xs) => map (\x => targetGroup x.target) xs) (mapToList h.held))))
  where
    dedup : List LockGroupRef -> List LockGroupRef
    dedup (a :: b :: rest) = if a == b then dedup (b :: rest) else a :: dedup (b :: rest)
    dedup xs = xs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Proof term: every READ COMMITTED schedule of the catalogue under the plan is conflict serializable.
export
data RobustRC : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  MkRobustRC : RobustRC cat plan

||| Proof term: no wait cycle among calls of the catalogue under the plan.
export
data DeadlockFree : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  MkDeadlockFree : DeadlockFree cat plan

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What `checkPlan` finds.
public export
data PlanCheck : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  PlanHolds : (0 robust : RobustRC cat plan) -> (0 deadlockFree : DeadlockFree cat plan) -> PlanCheck cat plan
  NotRobust : (cycle : DangerousCycle) -> PlanCheck cat plan
  RowOrderBroken : (from : RelRef) -> (to : RelRef) -> PlanCheck cat plan
  Malformed : (fault : PlanFault) -> PlanCheck cat plan

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rankIn : List RelRef -> RelRef -> Lookup Nat
rankIn rs r = indexWhere (== r) rs

||| Whether a precedence edge runs from a lower rank to a higher one; no edge ascends where the plan's precedence
||| graph has a cycle.
ascends : RowRanking -> (RelRef, RelRef) -> Bool
ascends RowsCycle _ = False
ascends (RanksRows rs) (a, b) = case (rankIn rs a, rankIn rs b) of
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
      rows = case planRowRanks plan of
        RanksRows rs => map RowRankRepeats (repeats rs)
        RowsCycle => []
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        WriteBody rs _ => if andB (n > 0) (n == length rs) then [] else [PointNotAfterSplitReads p n]
=======
        WriteBody strata _ => if andB (n > 0) (n == length (leadingSplitReads strata)) then [] else [PointNotAfterSplitReads p n]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        WriteBody strata _ => if andB (n > 0) (n == length (leadingSplitReads strata)) then [] else [PointNotAfterSplitReads p n]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        WriteBody strata _ => if andB (n > 0) (n == length (leadingSplitReads strata)) then [] else [PointNotAfterSplitReads p n]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        WriteBody strata _ => if andB (n > 0) (n == length (leadingSplitReads strata)) then [] else [PointNotAfterSplitReads p n]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The first precedence edge that does not ascend the row ranks, if any.
unascended : RowRanking -> List (RelRef, RelRef) -> Lookup (RelRef, RelRef)
unascended rr = findFirst (\e => not (ascends rr e))

||| Proof term: every READ COMMITTED schedule of the catalogue under the plan is conflict serializable. It holds
||| `checkPlan`'s own tests as erased equalities: the plan is its catalogue's (no `PlanFault`), and the summary graph
||| rebuilt from the catalogue at the plan's lock points has no dangerous cycle under the plan's holdings.
export
data RobustRC : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  MkRobustRC : (0 wellFormed : planFaults cat plan = [])
            -> (0 acyclic : dangerousCycles (planHoldings plan) (contextOf cat (planPoints plan)).graph = [])
            -> RobustRC cat plan

||| Proof term: no wait cycle among calls of the catalogue under the plan. It holds, as an erased equality, that
||| every precedence edge of the exposed row locks under the plan's holdings ascends the plan's row ranks.
export
data DeadlockFree : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  MkDeadlockFree : (0 ranked : unascended (planRowRanks plan)
                                 (precedence (contextOf cat (planPoints plan)).lockers (planHoldings plan)) = Missing)
                -> DeadlockFree cat plan

||| What `checkPlan` finds.
public export
data PlanCheck : (cat : Catalogue) -> (plan : LockPlan) -> Type where
  PlanHolds : (0 robust : RobustRC cat plan) -> (0 deadlockFree : DeadlockFree cat plan) -> PlanCheck cat plan
  NotRobust : (cycle : DangerousCycle) -> PlanCheck cat plan
  RowOrderBroken : (from : RelRef) -> (to : RelRef) -> PlanCheck cat plan
  Malformed : (fault : PlanFault) -> PlanCheck cat plan

-- The checks past the plan's faults, over the summary graph `ctx` rebuilt once (`same` ties it to the catalogue's).
checkIn : (cat : Catalogue) -> (plan : LockPlan) -> (0 wellFormed : planFaults cat plan = [])
       -> (ctx : Context) -> (0 same : contextOf cat (planPoints plan) = ctx) -> PlanCheck cat plan
checkIn cat plan wf ctx same with (dangerousCycles (planHoldings plan) ctx.graph) proof acyclic
  _ | (c :: _) = NotRobust c
  _ | [] with (unascended (planRowRanks plan) (precedence ctx.lockers (planHoldings plan))) proof ranked
    _ | Found (a, b) = RowOrderBroken a b
    _ | Missing =
      PlanHolds (MkRobustRC wf (replace {p = \c => dangerousCycles (planHoldings plan) c.graph = []} (sym same) acyclic))
        (MkDeadlockFree (replace {p = \c => unascended (planRowRanks plan) (precedence c.lockers (planHoldings plan)) = Missing}
                           (sym same) ranked))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Check a plan against the catalogue: refuse a plan that is not one of the catalogue (`PlanFault`), rebuild its
||| summary graph, find no dangerous cycle under the held locks, and find every exposed row lock taken in
||| strictly ascending relation rank.
export
checkPlan : (cat : Catalogue) -> (plan : LockPlan) -> PlanCheck cat plan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
checkPlan cat plan with (planFaults cat plan) proof wellFormed
  _ | (f :: _) = Malformed f
  _ | [] = checkIn cat plan wellFormed (contextOf cat (planPoints plan)) Refl
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
checkPlan cat plan with (planFaults cat plan) proof wellFormed
  _ | (f :: _) = Malformed f
  _ | [] = checkIn cat plan wellFormed (contextOf cat (planPoints plan)) Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checkPlan cat plan with (planFaults cat plan) proof wellFormed
  _ | (f :: _) = Malformed f
  _ | [] = checkIn cat plan wellFormed (contextOf cat (planPoints plan)) Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checkPlan cat plan with (planFaults cat plan) proof wellFormed
  _ | (f :: _) = Malformed f
  _ | [] = checkIn cat plan wellFormed (contextOf cat (planPoints plan)) Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
finish : Context -> Holdings -> LockPlan
finish ctx h =
  let edges = precedence ctx.lockers h
   in MkLockPlan h ctx.graph.lockPoints (rankTableOf h) (rowRanksOf edges)

holdsAll : Context -> Holdings -> Bool
holdsAll ctx h = case dangerousCycles h ctx.graph of
  (_ :: _) => False
  [] => ranks (rowRanksOf (precedence ctx.lockers h))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A writer of single keys of a bulk group never holds the group's grain exclusively: where every write a program's
||| exclusive grain lock covers also binds the group at a key of one call (a bulk group offers its key only so,
||| Analysis.Catalogue `bindingOf`), the program holds the grain shared and each of those keys exclusively instead.
||| Every link the exclusive grain served stays served: against a batch writer (which holds the grain exclusively, the
||| only group its writes bind) by the grain, and against another writer of single keys (which holds its keys
||| exclusively by this same split) by the group at the key, which both writes bind. `checkPlan` proves the plan again.
splitGrains : Context -> Holdings -> Holdings
splitGrains ctx h = MkHoldings (foldl (\m, (p, xs) => insertMap p (splitAt p xs) m) emptyMap (mapToList h.held))
  where
    writesOf : Nat -> List Access
    writesOf p = case lookupMap p ctx.effects of
      Missing => []
      Found es => map (\e => e.access) (filter (\e => opWrites e.access.op) es.effects)

    -- the keys of one call each write under the grain lock binds its group at, or none where one binds no such key
    singleKeys : Nat -> QualName -> GroupId -> GroupKey -> List GroupKey
    singleKeys p q gid gk =
      let ws = filter (\a => any (\b => andB (b.bindGroup == gid) (b.bindKey == gk)) a.binds) (writesOf p)
          keyed = map (\a => [ b.bindKey | b <- a.binds, b.bindGroup == Declared q ]) ws
       in if any isNil keyed then [] else concat keyed

    expand : Nat -> Held -> List Held
    expand p x = case (x.heldMode, x.target) of
      (ExclusiveLock, GroupAt gid@(GrainOf q _) gk) => case singleKeys p q gid gk of
        [] => [x]
        ks => MkHeld x.target SharedLock :: map (\k => MkHeld (GroupAt (Declared q) k) ExclusiveLock) ks
      _ => [x]

    -- one lock once, in its strongest mode
    place : List Held -> Held -> List Held
    place acc y =
      if any (\z => z.target == y.target) acc
        then map (\z => if z.target == y.target
                           then MkHeld z.target (if z.heldMode == ExclusiveLock then ExclusiveLock else y.heldMode)
                           else z) acc
        else acc ++ [y]

    splitAt : Nat -> List Held -> List Held
    splitAt p xs = foldl place [] (concatMap (expand p) xs)

finish : Context -> Holdings -> LockPlan
finish ctx h0 =
  let h = splitGrains ctx h0
      edges = precedence ctx.lockers h
   in MkLockPlan h ctx.graph.lockPoints (rankTableOf h) (rowRanksOf edges)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A program's locks under a set of needs: each target some need of one of its classes names.
programHolds : Context -> TotalMap LockNeed () -> Nat -> List Held
programHolds ctx needs p =
  holdingsOf (foldl add noHoldings (entriesAt p ctx.classesOfProgram)) p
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
    sers : ClassLink -> List SerializerAt
    sers l = case l.linkFlow of { CounterflowLink ss => ss; NonCounterflowLink => [] }

    flips : List TargetMode -> List TargetMode -> List TargetMode -> List TargetMode -> List SerializerAt -> Bool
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
          outs = concatMap (\l => let d = l.toClass in
                   [ edge l c m d n | m <- mine, n <- d.members
                   , flips sa (statusOf h (fst n) d) sa' (statusOf h' (fst n) d) (sers l) ])
                 (entriesAt c.classId ctx.cfFrom)
          ins = concatMap (\l => let d = l.fromClass in
                  [ edge l d n c m | m <- mine, n <- d.members
                  , flips (statusOf h (fst n) d) sa (statusOf h' (fst n) d) sa' (sers l) ])
                (entriesAt c.classId ctx.cfTo)
       in if sa == sa' then [] else outs ++ ins

    atProgram : Nat -> List ProgramEdge
    atProgram p = concatMap (atClass p) (entriesAt p ctx.classesOfProgram)

||| Whether a change of holdings can un-serialize a row link: a changed program has a row-locking class (the row
||| order is then ranked again in full, O(A + L)).
rowsMayReturn : Context -> List Nat -> Bool
rowsMayReturn ctx changed =
  any (\p => any (\c => not (isNil (entriesAt c.classId ctx.rowAt))) (entriesAt p ctx.classesOfProgram))
      changed

||| How many program edges deciding a change locally would walk: the members of the classes linked to the changed
||| programs' classes. Where that passes the accesses, one full check (near-linear) is cheaper.
localCost : Context -> List Nat -> Nat
localCost ctx changed = sum (map atProgram changed)
  where
    atProgram : Nat -> Nat
    atProgram p = sum (map (\c => sum (entriesAt c.classId ctx.linkedSize)) (entriesAt p ctx.classesOfProgram))

||| What planning did, counted in the terms its cost bound is stated in: full passes over the summary graph (a
||| dangerous-cycle search, a component state, a row ranking, a plan check: each O((A + L) log A)), the program edges
||| decided locally against a kept state (each O(log A)), and the graph's size A + L. The planner's budget is a
||| bound on these counts (deterministic: no clock), `planWork`.
public export
record PlanWork where
  constructor MkPlanWork
  graphSize : Nat
  needs : Nat
  ||| The search's passes: a round of breaking cycles or of ordering rows each, and the pruning's start state.
  searchPasses : Nat
  ||| The pruning's full passes: at most three per need (a row ranking, a cycle search, a component state).
  prunePasses : Nat
  ||| The program edges the pruning decided locally: at most the accesses per need (`localCost`).
  localEdges : Nat
  ||| The plan checks: one per round of lock points.
  checks : Nat

||| The work, in walks of the graph's size: every full pass walks the graph once, every local edge one entry.
export
graphWork : PlanWork -> Nat
graphWork w = (w.searchPasses + w.prunePasses + w.checks) * w.graphSize + w.localEdges

||| Drop each need whose plan still holds without it, whole-relation needs first: the plan is inclusion-minimal in
||| needs. Dropping a need changes the locks of its class's members alone: the counterflow edges that returns are
||| decided against the kept component state (`addEdges`) where they are fewer than the accesses, the row order is
||| ranked again where those members lock rows, and a full check (near-linear) runs where the returned edges would be
||| more, or one runs backward between components. Each need costs at most O((A + L) log), so the planner is
||| O(N (A + L) log) for N needs, both bounded by the classes.
prune : Context -> Holdings -> CycleState -> PlanWork -> TotalMap LockNeed () -> List LockNeed -> (TotalMap LockNeed (), PlanWork)
prune _ _ _ w kept [] = (kept, w)
prune ctx h st w kept (n :: rest) =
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
      reranked = rowsMayReturn ctx changed
      w1 = if reranked then { prunePasses $= S } w else w
   in if isNil changed then prune ctx h st w without rest
      else if not (rowsHold reranked h') then prune ctx h st w1 kept rest
      else
        let local = not (localCost ctx changed > ctx.accessCount)
            edges = if local then returnedEdges ctx h h' changed else []
            w2 = if local then { localEdges $= (+ length edges) } w1 else w1
            full = { prunePasses $= (+ 2) } w2
         in case (if local then addEdges st edges else JoinsComponents) of
              StillSafe st' => prune ctx h' st' w2 without rest
              MakesDangerous => prune ctx h st w2 kept rest
              JoinsComponents => case dangerousCycles h' ctx.graph of
                [] => case cycleState h' ctx.graph of
                  SafeCycleState st' => prune ctx h' st' full without rest
                  HasDangerousCycle => prune ctx h st full kept rest
                _ => prune ctx h st full kept rest
  where
    rowsHold : Bool -> Holdings -> Bool
    rowsHold reranked h' = if reranked then ranks (rowRanksOf (precedence ctx.lockers h')) else True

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
faultOf : PlanCheck cat pl -> String
faultOf (PlanHolds _ _) = "the plan holds"
faultOf (NotRobust c) =
  "lock planning left a dangerous cycle over programs " ++ show c.component ++ " (site at program " ++ show c.site
    ++ "): a counterflow link on " ++ c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName.name
faultOf (Malformed f) = "lock planning made a plan that is not its catalogue's: " ++ planFaultText f
faultOf (RowOrderBroken a b) =
  "lock planning left exposed row locks of " ++ a.relName.name ++ " before " ++ b.relName.name
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planFault : PlanFault -> Fault
planFault (PointPastPrograms _) = PastItsEnd MProgram WholeInstallation
planFault (PointNotAfterSplitReads _ _) = Rejected KeyReadAfterLock WholeInstallation
planFault (HeldPastPrograms _) = PastItsEnd MProgram WholeInstallation
planFault (SnapshotReadHolds _) = Rejected LockPlanMalformed WholeInstallation
planFault (HeldTwice _) = Rejected LockPlanMalformed WholeInstallation
planFault (KeyUnreadAtPoint _) = Rejected KeyReadAfterLock WholeInstallation
planFault RanksNotHeld = Rejected LockPlanMalformed WholeInstallation
planFault (RowRankRepeats r) = TwoWhereOne TwiceRank (SubjectRelation r.relName)

faultOf : PlanCheck cat pl -> Fault
faultOf (PlanHolds _ _) = Unproduced ShapePassOrder WholeInstallation
faultOf (NotRobust c) =
  Rejected DangerousCycleLeft (SubjectRelation c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName)
faultOf (Malformed f) = planFault f
faultOf (RowOrderBroken a _) = Rejected RowLocksUnordered (SubjectRelation a.relName)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The plan of a catalogue: serve the dangerous cycles' counterflow edges, rank or serialize the row locks,
||| prune to an inclusion-minimal plan, and check it. A plan that fails its own check is an engine fault
||| (`Internal`), never the author's and never hidden behind coarser locks.
export
planWith : Catalogue -> TotalMap Nat Nat -> (LockPlan, PlanWork)
planWith cat lps =
  let ctx = contextOf cat lps
      (robust, p1) = breakCycles ctx (S (length ctx.graph.links)) ([], 0)
      (ordered, p2) = orderRows ctx (S (lockedRelationCount ctx.lockers)) (robust, p1)
      order = filter (relationWide ctx) ordered ++ filter (not . relationWide ctx) ordered
      h0 = holdingsOfNeeds ctx ordered
      w0 = MkPlanWork (ctx.accessCount + length ctx.graph.links) (length ordered) (S p2) 0 0 0
   in case cycleState h0 ctx.graph of
        -- the needs left a dangerous cycle: nothing is pruned, and the plan's check names it
        HasDangerousCycle => (finish ctx h0, w0)
        SafeCycleState st0 =>
          let (kept, w) = prune ctx h0 st0 w0 (foldl (\m, x => insertMap x () m) emptyMap ordered) order
           in (finish ctx (holdingsOfNeeds ctx (mapKeys kept)), w)

||| Every write function whose keys need a read, at its latest lock point.
latePoints : Catalogue -> TotalMap Nat Nat
latePoints cat = go 0 cat.programs emptyMap
  where
    go : Nat -> List ProgramFacts -> TotalMap Nat Nat -> TotalMap Nat Nat
    go _ [] m = m
    go i (p :: ps) m = let lp = lateLockPoint p in go (S i) ps (if lp > 0 then insertMap i lp m else m)

planCounted : (cat : Catalogue) -> (Outcome (RobustPlan cat), PlanWork)
planCounted cat = go (S (length cat.programs)) (latePoints cat) (MkPlanWork 0 0 0 0 0 0)
  where
    add : PlanWork -> PlanWork -> PlanWork
    add a b = MkPlanWork (max a.graphSize b.graphSize) (a.needs + b.needs) (a.searchPasses + b.searchPasses)
                (a.prunePasses + b.prunePasses) (a.localEdges + b.localEdges) (a.checks + b.checks)

    go : Nat -> TotalMap Nat Nat -> PlanWork -> (Outcome (RobustPlan cat), PlanWork)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    go Z _ w = (Internal (MkIce "lock planning ran out of lock points to move"), w)
=======
    go Z _ w = (Internal (MkIce InAnalysisRobust (FuelRanOut FuelLockPoints)), w)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    go Z _ w = (Internal (MkIce InAnalysisRobust (FuelRanOut FuelLockPoints)), w)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    go Z _ w = (Internal (MkIce InAnalysisRobust (FuelRanOut FuelLockPoints)), w)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    go Z _ w = (Internal (MkIce InAnalysisRobust (FuelRanOut FuelLockPoints)), w)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go (S fuel) lps w =
      let (plan, pw) = planWith cat lps
          -- the plan's own check is one more full pass
          w' = add w ({ checks $= S } pw)
       in case checkPlan cat plan of
            PlanHolds r d => (Done (MkRobustPlan plan r d), w')
            NotRobust c =>
              case filter (\p => memberMap p lps) c.component of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                [] => (Internal (MkIce (faultOf (the (PlanCheck cat plan) (NotRobust c)))), w')
                early => go fuel (foldl (\m, p => deleteMap p m) lps early) w'
            fault => (Internal (MkIce (faultOf fault)), w')
=======
                [] => (Internal (MkIce InAnalysisRobust (faultOf (the (PlanCheck cat plan) (NotRobust c)))), w')
                early => go fuel (foldl (\m, p => deleteMap p m) lps early) w'
            fault => (Internal (MkIce InAnalysisRobust (faultOf fault)), w')
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                [] => (Internal (MkIce InAnalysisRobust (faultOf (the (PlanCheck cat plan) (NotRobust c)))), w')
                early => go fuel (foldl (\m, p => deleteMap p m) lps early) w'
            fault => (Internal (MkIce InAnalysisRobust (faultOf fault)), w')
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                [] => (Internal (MkIce InAnalysisRobust (faultOf (the (PlanCheck cat plan) (NotRobust c)))), w')
                early => go fuel (foldl (\m, p => deleteMap p m) lps early) w'
            fault => (Internal (MkIce InAnalysisRobust (faultOf fault)), w')
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                [] => (Internal (MkIce InAnalysisRobust (faultOf (the (PlanCheck cat plan) (NotRobust c)))), w')
                early => go fuel (foldl (\m, p => deleteMap p m) lps early) w'
            fault => (Internal (MkIce InAnalysisRobust (faultOf fault)), w')
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The plan of a catalogue: serve the dangerous cycles' counterflow links, rank or serialize the row locks, prune
||| to an inclusion-minimal plan, and check it. A write function whose keys need a read takes its locks after that
||| read; where a dangerous cycle needs a read before that point serialized, those functions take their locks
||| before their first statement instead (their read-keyed locks unused) and the catalogue is planned again, at
||| most once per function. A plan that fails its own check otherwise is an engine fault (`Internal`), never the
||| author's and never hidden behind coarser locks.
export
planLocks : (cat : Catalogue) -> Outcome (RobustPlan cat)
planLocks cat = fst (planCounted cat)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A guard and the writers of its source synchronize even when the graph needs no lock for
||| serializability alone. Keep every planned hold and its placement, then recheck the whole plan.
export
guardLocks : {cat : Catalogue} -> List RelRef -> RobustPlan cat -> Outcome (RobustPlan cat)
guardLocks [] rp = Done rp
guardLocks rels rp =
  let ctx = contextOf cat (planPoints rp.plan)
      sources = mapFromList (map (\r => (r, ())) rels)
      takeFor = \h, es => if es.snapshotRead then h else
        foldl (\acc, e => if memberMap e.access.rel sources
                            then hold ctx es.program (RelationLock e.access.rel) acc
                            else acc) h es.effects
      plan = finish ctx (foldl takeFor (planHoldings rp.plan) (map snd (mapToList ctx.effects))) in
  case checkPlan cat plan of
    PlanHolds r d => Done (MkRobustPlan plan r d)
    fault => Internal (MkIce InAnalysisRobust (faultOf fault))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What planning a catalogue costs, in the terms of its bound (`PlanWork`), summed over its rounds of lock points.
export
planWork : Catalogue -> PlanWork
planWork cat = snd (planCounted cat)

-- ===========================================================================================================
-- Two generations at once
-- ===========================================================================================================

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A recorded plan (the snapshot's), whose locks the installed write functions take. It holds no proof term:
||| only `checkPlan` or `checkAcross` decide anything of it.
export
recordedPlan : Holdings -> TotalMap Nat Nat -> LockPlan
recordedPlan h lps = MkLockPlan h lps (rankTableOf h) (RanksRows [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A plan of these holdings and lock points, as given: no proof term, so only `checkPlan` decides anything of it (its
||| negative controls build malformed plans with it).
export
planOf : Holdings -> TotalMap Nat Nat -> LockPlan
planOf h lps = MkLockPlan h lps (rankTableOf h) (RanksRows [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A conflict between two generations, as the facts its refusal names.
export
besideConflict : ConflictReason -> BesideConflict
besideConflict (AcrossNotRobust c) = BesideNotRobust c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName.name
besideConflict (AcrossRowOrder rs) = BesideRowCycle (neMap (\r => r.relName.name) rs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

shiftHoldings : Nat -> Holdings -> Holdings
shiftHoldings n h = MkHoldings (foldl (\m, (p, xs) => insertMap (n + p) xs m) emptyMap (mapToList h.held))

unionHoldings : Holdings -> Holdings -> Holdings
unionHoldings a b = MkHoldings (foldl (\m, (p, xs) => insertMap p xs m) a.held (mapToList b.held))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Whether the installed generation (its catalogue and recorded plan) and a new one (with its plan) can run at
||| once: the union of the two generations' programs, every program under its own generation's coordination and
||| locks, has no dangerous cycle and a row order. Advisory locks order by lock id alone, so the two lock statements never wait in a cycle.
export
checkAcross : (old : Catalogue) -> (oldPlan : LockPlan) -> {new : Catalogue} -> RobustPlan new -> AcrossCheck
checkAcross old oldPlan rp =
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A generation as it was installed: its catalogue (its programs' accesses, columns by name) and the locks its write
||| functions take (its plan's holdings and lock points). Recorded with the installation, so a later generation is
||| judged against the locks the deployed code takes, never a re-plan by a later compiler. Minted from a checked plan
||| (`recordGeneration`) or read back (`recordedGenerationFromJson`), which refuses a plan with a `PlanFault` against
||| its own catalogue.
export
record RecordedGeneration where
  constructor MkRecordedGeneration
  recordedCatalogue : Catalogue
  recordedPlan : LockPlan

export
recordGeneration : {cat : Catalogue} -> RobustPlan cat -> RecordedGeneration
recordGeneration rp = MkRecordedGeneration cat rp.plan

-- The snapshot's text of a lock target, a mode, a program's holdings and its lock point.
targetJson : LockTarget -> Json
targetJson (GroupAt g k) = tagged "group" [("group", groupIdJson g), ("key", keyJson k)]
targetJson (RelationLock r) = tagged "relation" [("relation", relJsonOf r)]

modeJson : LockMode -> Json
modeJson SharedLock = JString "shared"
modeJson ExclusiveLock = JString "exclusive"

readTarget : Json -> Lookup LockTarget
readTarget j = readThen (field "kind" Found j) pick
  where
    pick : Json -> Lookup LockTarget
    pick (JString "group") = readThen (field "group" readGroupId j) (\g => mapLookup (GroupAt g) (field "key" readKey j))
    pick (JString "relation") = mapLookup RelationLock (field "relation" readRelOf j)
    pick _ = Missing

readMode : Json -> Lookup LockMode
readMode (JString "shared") = Found SharedLock
readMode (JString "exclusive") = Found ExclusiveLock
readMode _ = Missing

||| A recorded generation as canonical JSON: its catalogue, and per program (by its place in that catalogue) the locks
||| it holds and its lock point.
export
recordedGenerationJson : RecordedGeneration -> Json
recordedGenerationJson g = JObject
  [ ("catalogue", catalogueJson g.recordedCatalogue)
  , ("holdings", JArray (map (\(p, xs) => JObject [("locks", JArray (map heldJson xs)), ("program", natJson p)])
                             (mapToList (planHoldings g.recordedPlan).held)))
  , ("points", JArray (map (\(p, n) => JObject [("point", natJson n), ("program", natJson p)])
                           (mapToList (planPoints g.recordedPlan)))) ]
  where
    heldJson : Held -> Json
    heldJson x = JObject [("mode", modeJson x.heldMode), ("target", targetJson x.target)]

||| Why a recorded generation's text is none: not one, a program given twice, or a plan that is not its catalogue's.
public export
data RecordedFault : Type where
  NotRecorded : RecordedFault
  ProgramTwice : (program : Nat) -> RecordedFault
  NotItsPlan : (fault : PlanFault) -> RecordedFault

||| A recorded generation read back, its plan checked against its own catalogue (`PlanFault`).
export
recordedGenerationFromJson : Json -> Either RecordedFault RecordedGeneration
recordedGenerationFromJson j =
  case ( field "catalogue" catalogueFromJson j
       , field "holdings" (readEach holding) j
       , field "points" (readEach point) j ) of
    (Found cat, Found hs, Found ps) => case (byProgram hs, byProgram ps) of
      (Right h, Right lps) =>
        let plan = planOf (MkHoldings h) lps in
        case planFaults cat plan of
          [] => Right (MkRecordedGeneration cat plan)
          (fault :: _) => Left (NotItsPlan fault)
      (Left p, _) => Left (ProgramTwice p)
      (_, Left p) => Left (ProgramTwice p)
    _ => Left NotRecorded
  where
    readHeld : Json -> Lookup Held
    readHeld x = readThen (field "target" readTarget x) (\t => mapLookup (MkHeld t) (field "mode" readMode x))

    holding : Json -> Lookup (Nat, List Held)
    holding x = readThen (field "program" readNat x) (\p => mapLookup (\v => (p, v)) (field "locks" (readEach readHeld) x))

    point : Json -> Lookup (Nat, Nat)
    point x = readThen (field "program" readNat x) (\p => mapLookup (\v => (p, v)) (field "point" readNat x))

    byProgram : List (Nat, a) -> Either Nat (TotalMap Nat a)
    byProgram = foldl (\acc, (p, v) => case acc of
                         Left q => Left q
                         Right m => if memberMap p m then Left p else Right (insertMap p v m)) (Right emptyMap)

||| Whether the installed generation, as it was recorded (its catalogue and the locks its deployed functions take), and
||| a new one with its checked plan can run at once: the union of the two generations' programs, every program under
||| its own generation's coordination and locks, has no dangerous cycle and a row order. The recorded plan holds and
||| places locks only for its own catalogue's programs (its reading refused any other), so the union needs no filter;
||| both catalogues name columns, so no ordinal a new column shifts is compared. Advisory locks order by lock id alone,
||| so the two lock statements never wait in a cycle.
export
checkAcross : RecordedGeneration -> {new : Catalogue} -> RobustPlan new -> AcrossCheck
checkAcross (MkRecordedGeneration old oldPlan) np =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let n = length old.programs
      -- each generation's checks are coordinated as its own catalogue decided them (its compiled SQL takes
      -- exactly those probes' locks), over the union of the two generations' programs
      sets = effectSetsFrom (decideCoordination old) 0 old.programs ++ effectSetsFrom (decideCoordination new) n new.programs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      -- the old plan's entries for programs old does not have are not old's: they never reach new's programs
      oldPoints = foldl (\m, (p, x) => if p < n then insertMap p x m else m) emptyMap (mapToList (planPoints oldPlan))
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) oldPoints (mapToList (planPoints rp.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      oldHeld = MkHoldings (foldl (\m, (p, xs) => if p < n then insertMap p xs m else m) emptyMap (mapToList (planHoldings oldPlan).held))
      h = unionHoldings oldHeld (shiftHoldings n (planHoldings rp.plan))
=======
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) (planPoints oldPlan) (mapToList (planPoints np.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      h = unionHoldings (planHoldings oldPlan) (shiftHoldings n (planHoldings np.plan))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) (planPoints oldPlan) (mapToList (planPoints np.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      h = unionHoldings (planHoldings oldPlan) (shiftHoldings n (planHoldings np.plan))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) (planPoints oldPlan) (mapToList (planPoints np.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      h = unionHoldings (planHoldings oldPlan) (shiftHoldings n (planHoldings np.plan))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) (planPoints oldPlan) (mapToList (planPoints np.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      h = unionHoldings (planHoldings oldPlan) (shiftHoldings n (planHoldings np.plan))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
