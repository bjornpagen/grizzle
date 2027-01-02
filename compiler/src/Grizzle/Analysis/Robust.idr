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
||| touches, exclusively where it writes tuples (`modifiesTuple`) and shared where it only reads or locking-reads)
||| is robust and deadlock free for every catalogue: no counterflow edge between two write functions survives it
||| (both hold the edge's relation, the target exclusively, since two locking reads never conflict in `SummaryGraph`
||| and every counterflow edge ends at a tuple-modifying write), and no row lock is exposed (every conflicting pair
||| of row locks includes at least one tuple-modifying write, which holds the relation exclusively). It is the
||| tests' oracle: `checkPlan` must accept it for every catalogue.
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
import Grizzle.Json

%default total

-- ===========================================================================================================
-- Context: the catalogue's summary graph and each program's effects
-- ===========================================================================================================

-- Ordered wrapper around `LockTarget` for `TotalMap` indexing inside this module.
record TargetKey where
  constructor MkTargetKey
  rawTarget : LockTarget

Eq TargetKey where
  MkTargetKey a == MkTargetKey b = a == b

Ord TargetKey where
  compare (MkTargetKey (GroupAt g1 k1)) (MkTargetKey (GroupAt g2 k2)) =
    thenCompare (compare g1 g2) (compare k1 k2)
  compare (MkTargetKey (GroupAt _ _)) (MkTargetKey (RelationLock _)) = LT
  compare (MkTargetKey (RelationLock _)) (MkTargetKey (GroupAt _ _)) = GT
  compare (MkTargetKey (RelationLock r1)) (MkTargetKey (RelationLock r2)) = compare r1 r2

record Context where
  constructor MkContext
  graph : SummaryGraph
  cycleGraph : PreparedCycleGraph
  effects : TotalMap Nat EffectSet
  ||| Per program, the lock targets covered by at least one tuple-modifying write (`modifiesTuple`) of that program:
  ||| O(log k) `modeFor`. Pure reads and locking reads (`KeyLock`/`PredLock`, i.e. `FOR KEY SHARE`/`FOR SHARE`)
  ||| are excluded by construction so they always take `SharedLock`.
  writeTargets : TotalMap Nat (TotalMap TargetKey ())
  lockers : RowLockers
  ||| Each program's classes.
  classesOfProgram : TotalMap Nat (List AccessClass)
  ||| Per program and lock target, the classes of that program that offer that target (so only those classes can change
  ||| lock status when that target is gained or dropped).
  classesByTarget : TotalMap Nat (TotalMap TargetKey (List AccessClass))
  ||| Per classId, its members grouped by program id (each program's effects in that class).
  membersByProgram : TotalMap Nat (TotalMap Nat (List Effect))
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
      wTargets = foldl (\m, s => insertMap s.program (writeTargetsOf s) m) emptyMap g.effectSets
      byProgram = mapValues nubClasses
                    (foldl (\m, c => foldl (\acc, (p, _) => insertWithMap (++) p [c] acc) m c.members) emptyMap g.classes)
      byTarget = mapValues indexTargets byProgram
      membersBy = foldl (\m, c => insertMap c.classId (groupMembers c.members) m) emptyMap g.classes
      cfs = filter (\l => case l.linkFlow of { CounterflowLink _ => True; NonCounterflowLink => False }) g.links
      rl = rowLockers g
      rows = foldl (\m, l => insertWithMap (++) l.toClass [l] (insertWithMap (++) l.fromClass [l] m)) emptyMap (rowLinksOf rl)
      linked = foldl (\m, l => insertWithMap (++) l.toClass.classId [length l.fromClass.members]
                                 (insertWithMap (++) l.fromClass.classId [length l.toClass.members] m)) emptyMap cfs
   in MkContext g (prepareCycleGraph g) es wTargets rl byProgram byTarget membersBy
        (foldl (\m, l => insertWithMap (++) l.fromClass.classId [l] m) emptyMap cfs)
        (foldl (\m, l => insertWithMap (++) l.toClass.classId [l] m) emptyMap cfs) rows linked
        (foldl (\n, c => n + length c.members) 0 g.classes)
  where
    writeTargetsOf : EffectSet -> TotalMap TargetKey ()
    writeTargetsOf s =
      foldl (\m, e =>
        if modifiesTuple e.access.op
          then let m1 = insertMap (MkTargetKey (RelationLock e.access.rel)) () m
                in foldl (\acc, b => insertMap (MkTargetKey (GroupAt b.bindGroup b.bindKey)) () acc) m1 e.access.binds
          else m) emptyMap s.effects

    nubClasses : List AccessClass -> List AccessClass
    nubClasses xs = Prelude.map snd (mapToList (foldl (\acc, c => insertMap c.classId c acc) emptyMap xs))

    indexTargets : List AccessClass -> TotalMap TargetKey (List AccessClass)
    indexTargets cs =
      foldl (\m, c => foldl (\acc, t => insertWithMap (\_, old => c :: old) (MkTargetKey t) [c] acc) m (targets c)) emptyMap cs

    groupMembers : List (Nat, Effect) -> TotalMap Nat (List Effect)
    groupMembers ms =
      foldl (\m, (p, e) => insertWithMap (\_, old => e :: old) p [e] m) emptyMap ms

contextWithCoord : (cat : Catalogue) -> Coordination cat -> TotalMap Nat Nat -> Context
contextWithCoord cat coord lps = contextOfGraph (buildSummaryGraph cat coord lps)

contextOf : Catalogue -> TotalMap Nat Nat -> Context
contextOf cat lps = contextWithCoord cat (decideCoordination cat) lps

covers : LockTarget -> Access -> Bool
covers (GroupAt g k) a = any (\b => andB (b.bindGroup == g) (b.bindKey == k)) a.binds
covers (RelationLock r) a = a.rel == r

||| The mode a program takes a lock in: exclusive where an access the lock covers modifies tuples (`modifiesTuple`:
||| insert, update, delete), shared where every covered access only reads or locking-reads (`KeySel`, `PredSel`,
||| `KeyLock`, `PredLock`). Two locking reads (`FOR KEY SHARE`/`FOR SHARE`) never conflict with each other in
||| `SummaryGraph.blocks` or `RowOrder.rowConflict`, while `SharedLock` vs `ExclusiveLock` serializes every locking
||| read against every tuple-modifying writer.
modeFor : Context -> Nat -> LockTarget -> LockMode
modeFor ctx p t = case lookupMap p ctx.writeTargets of
  Missing => ExclusiveLock
  Found wt => if memberMap (MkTargetKey t) wt then ExclusiveLock else SharedLock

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

addNeedHoldings : Context -> Holdings -> LockNeed -> Holdings
addNeedHoldings ctx h n =
  case lookupMap n.needClass.classId ctx.membersByProgram of
    Missing => foldl (\acc, (p, _) => hold ctx p n.needLock acc) h n.needClass.members
    Found pm => reduceMap (\acc, p, _ => hold ctx p n.needLock acc) h pm

holdingsOfNeeds : Context -> List LockNeed -> Holdings
holdingsOfNeeds ctx ns = foldl (addNeedHoldings ctx) noHoldings ns

addNeed : LockNeed -> List LockNeed -> List LockNeed
addNeed n ns = n :: ns

||| Needs without repeats, in a stable order.
distinctNeeds : List LockNeed -> List LockNeed
distinctNeeds ns = mapKeys (foldl (\m, n => insertMap n () m) emptyMap ns)

-- ===========================================================================================================
-- Robustness: break every dangerous cycle
-- ===========================================================================================================

||| Serve one counterflow link between write functions inside a dangerous component by its finest serializer (a
||| keyed group or conjunctive unique-key serializer both classes bind before the relation's own lock): both classes
||| need every target on their side of it.
serveLink : List LockNeed -> SubLink -> List LockNeed
serveLink ns l = case l.subSerializers of
  [] => ns
  (s :: _) =>
    let withFrom = foldl (\acc, (i, t) => addNeed (MkLockNeed l.linkFrom.ofClass i t) acc) ns (neToList s.fromTargets)
     in foldl (\acc, (j, t) => addNeed (MkLockNeed l.linkTo.ofClass j t) acc) withFrom (neToList s.toTargets)

||| One round serves every counterflow link between write functions inside a dangerous component; fuel bounds the
||| rounds by the links' count, since each round that finds a cycle serves at least one more link.
breakCycles : Context -> Nat -> (TotalMap LockNeed (), Holdings, Nat) -> (List LockNeed, Holdings, Nat, List DangerousCycle)
breakCycles _ Z (seen, h, passes) = (mapKeys seen, h, passes, [])
breakCycles ctx (S fuel) (seen, h, passes) = case dangerousCyclesWith h ctx.cycleGraph of
  [] => (mapKeys seen, h, S passes, [])
  cs =>
    let proposed = foldl serveLink [] (concatMap (\c => neToList c.writerLinks) cs)
        (seen', h', added) = foldl addNew (seen, h, False) proposed
     in if not added then (mapKeys seen', h', S passes, cs) else breakCycles ctx fuel (seen', h', S passes)
     -- a round that serves no new link (its links have no serializer: reads before a lock point) ends the search;
     -- the plan's check then moves those lock points
  where
    addNew : (TotalMap LockNeed (), Holdings, Bool) -> LockNeed -> (TotalMap LockNeed (), Holdings, Bool)
    addNew st@(m, curH, ch) n =
      if memberMap n m then st else (insertMap n () m, addNeedHoldings ctx curH n, True)

-- ===========================================================================================================
-- Deadlock freedom: serialize a relation of each row-order cycle
-- ===========================================================================================================

-- The class's lockable groups, read off its targets (never its sample's bindings: a binding whose key is not
-- known at the lock point is not among the targets).
lockerGroupsOf : AccessClass -> List GroupId
lockerGroupsOf c = case c.lockable of
  BeforeLockPoint => []
  AfterLockPoint gs _ => map fst gs

-- An insert's or unique-index wait is serialized only by a group leading the relation's key, or a grain of one
-- (`RowOrder.keyWaitServes`).
lockerDeclaredOnly : AccessClass -> List GroupId
lockerDeclaredOnly c =
  filter (\g => case g of
    Declared _ => True
    GrainOf _ _ => True
    StoredKey _ => True
    ConstraintKey _ => False
    UniqueKey _ => False
    UniqueExisting _ _ _ => False) (lockerGroupsOf c)

commonLockerGroup : (AccessClass -> List GroupId) -> List AccessClass -> Lookup GroupId
commonLockerGroup _ [] = Missing
commonLockerGroup gs (c :: rest) = headLookup (sort (filter (\g => all (\d => elem g (gs d)) rest) (gs c)))

groupNeedOf : GroupId -> AccessClass -> List LockNeed
groupNeedOf g c = case c.lockable of
  BeforeLockPoint => []
  AfterLockPoint gs r =>
    let wholeNeed = MkLockNeed c (length gs) (RelationLock r)
     in [findG wholeNeed 0 gs]
  where
    findG : LockNeed -> Nat -> List (GroupId, GroupKey) -> LockNeed
    findG none _ [] = none
    findG none i ((h, k) :: rest) = if h == g then MkLockNeed c i (GroupAt h k) else findG none (S i) rest

wholeNeedOf : AccessClass -> List LockNeed
wholeNeedOf c = case c.lockable of
  BeforeLockPoint => []
  AfterLockPoint gs r => [MkLockNeed c (length gs) (RelationLock r)]

targetNeedOf : AccessClass -> LockTarget -> Lookup LockNeed
targetNeedOf c t = mapLookup (\i => MkLockNeed c i t) (indexWhere (== t) (targets c))

resolveNeedList : AccessClass -> List LockTarget -> Lookup (List LockNeed)
resolveNeedList _ [] = Found []
resolveNeedList c (t :: ts) = case (targetNeedOf c t, resolveNeedList c ts) of
  (Found n, Found ns) => Found (n :: ns)
  _ => Missing

||| Tier 0: purely keyed serialization of `r` (ZERO whole-relation locks), available when no locker enters a
||| cross-group secondary unique index and all lockers share a lockable group.
relationKeyedNeeds : Context -> RelRef -> Lookup (List LockNeed)
relationKeyedNeeds ctx r =
  let lockers = lockersOf ctx.lockers r
   in if any (\c => entersSecondaryUnique c.sample.op) lockers then Missing
      else case commonLockerGroup (if any (\c => orB (opInserts c.sample.op) (entersGroupScopedUnique c.sample.op)) lockers then lockerDeclaredOnly else lockerGroupsOf) lockers of
        Missing => Missing
        Found g => Found (foldl (\acc, c => foldl (\a, n => addNeed n a) acc (groupNeedOf g c)) [] lockers)

||| Tier 0.5 (a / b): keyed secondary-unique serialization of `r` (ZERO whole-relation locks), available when every
||| cross-group secondary unique index entered on `r` is plain-column (`KeyableSecondaryUnique`/`KeyableUniqueColumns`),
||| all lockers share a declared/grain/stored group `g`, and every locker requiring Tier-2 unique locks binds them.
||| When `full = False` (Tier 0.5a), ONLY lockers that `entersSecondaryUnique` take Tier-2 unique locks (leaving
||| `NonKeyColumns` updates like `saveSittingAnswers` on 1 single Tier-1 lock). When `full = True` (Tier 0.5b),
||| every modifying locker on `r` takes its Tier-2 `UniqueKey`/`UniqueExisting` lock (eliminating `KeyUpd -> Ins`
||| cross-student cycles on `r` without a whole-table lock).
relationKeyedUniqueNeeds : (full : Bool) -> Context -> RelRef -> Lookup (List LockNeed)
relationKeyedUniqueNeeds full ctx r =
  let lockers = lockersOf ctx.lockers r in
  if not (any (\c => entersSecondaryUnique c.sample.op) lockers)
       || any (\c => entersUnkeyableSecondary c.sample.op) lockers
    then Missing
    else
      let refs = nub (concatMap (\c => case keyableUniqueRefs c.sample.op of { Found xs => neToList xs; Missing => [] }) lockers) in
      case (refs, commonLockerGroup lockerDeclaredOnly lockers) of
        (_ :: _, Found g) => gatherLockers g refs lockers []
        _ => Missing
  where
    gatherLockers : GroupId -> List ConstraintRef -> List AccessClass -> List LockNeed -> Lookup (List LockNeed)
    gatherLockers _ _ [] acc = Found acc
    gatherLockers g refs (c :: cs) acc =
      let base = groupNeedOf g c
          needUnique = if full then modifiesTuple c.sample.op else entersSecondaryUnique c.sample.op in
      if not needUnique
        then gatherLockers g refs cs (foldl (\a, n => addNeed n a) acc base)
        else case allUniqueTargetsFor c.sample refs of
          Missing => Missing
          Found ts => case resolveNeedList c ts of
            Missing => Missing
            Found uNeeds => gatherLockers g refs cs (foldl (\a, n => addNeed n a) acc (base ++ uNeeds))

||| Tier 1: secondary-unique split on `r` when all lockers share a common declared/grain/stored group `g`: every locker
||| takes `GroupAt g` (serializing all heap/PK/group-scoped waits and breaking `S` self-loops), while ONLY lockers that
||| `entersSecondaryUnique` also take `RelationLock r`.
relationSplitNeeds : Context -> RelRef -> Lookup (List LockNeed)
relationSplitNeeds ctx r =
  let lockers = lockersOf ctx.lockers r
   in if not (any (\c => entersSecondaryUnique c.sample.op) lockers) then Missing
      else case commonLockerGroup lockerDeclaredOnly lockers of
        Missing => Missing
        Found g =>
          let forOne : AccessClass -> List LockNeed
              forOne c = if entersSecondaryUnique c.sample.op
                           then wholeNeedOf c ++ groupNeedOf g c
                           else groupNeedOf g c
           in Found (foldl (\acc, c => foldl (\a, n => addNeed n a) acc (forOne c)) [] lockers)

||| Tier 2 (fallback): whole-relation lock on every locker of `r`, eliminating every exposed row lock on `r`.
relationWholeNeeds : Context -> RelRef -> List LockNeed
relationWholeNeeds ctx r =
  foldl (\acc, c => foldl (\a, n => addNeed n a) acc (wholeNeedOf c)) [] (lockersOf ctx.lockers r)

||| Whether applying `ns` adds at least one new lock target to at least one program in `h`.
addsHoldings : Context -> Holdings -> List LockNeed -> Bool
addsHoldings ctx h = any addsOne
  where
    lacks : Nat -> LockTarget -> Bool
    lacks p t = not (any (\x => x.target == t) (holdingsOf h p))
    addsOne : LockNeed -> Bool
    addsOne n = case lookupMap n.needClass.classId ctx.membersByProgram of
      Missing => any (\(p, _) => lacks p n.needLock) n.needClass.members
      Found pm => any (\p => lacks p n.needLock) (mapKeys pm)

||| Choose the finest lock needs that make progress on a precedence cycle:
||| 1. Any relation in the cycle with purely keyed `GroupAt` serialization (zero whole-table locks);
||| 2. Any relation in the cycle with lightweight keyed secondary-unique locks (Tier 0.5a, zero whole-table locks);
||| 3. Any relation in the cycle with full keyed secondary-unique locks (Tier 0.5b, zero whole-table locks);
||| 4. Any relation in the cycle with a secondary-unique split (`GroupAt` on all + `RelationLock` on `entersSecondaryUnique` only);
||| 5. Fallback to whole-table `RelationLock` on a relation of the cycle (eliminating all exposed row locks on it).
pickCycleNeeds : Context -> Holdings -> NonEmpty RelRef -> List LockNeed
pickCycleNeeds ctx h (MkNonEmpty r rs) =
  let cycle = r :: rs
      tryTier : (RelRef -> Lookup (List LockNeed)) -> Lookup (List LockNeed)
      tryTier f = firstFound (\rel => case f rel of
                                Found ns => if addsHoldings ctx h ns then Found ns else Missing
                                Missing => Missing) cycle
   in case tryTier (relationKeyedNeeds ctx) of
        Found ns => ns
        Missing => case tryTier (relationKeyedUniqueNeeds False ctx) of
          Found ns => ns
          Missing => case tryTier (relationKeyedUniqueNeeds True ctx) of
            Found ns => ns
            Missing => case tryTier (relationSplitNeeds ctx) of
              Found ns => ns
              Missing =>
                case firstFound (\rel => let ns = relationWholeNeeds ctx rel in if addsHoldings ctx h ns then Found ns else Missing) cycle of
                  Found ns => ns
                  Missing => relationWholeNeeds ctx r

||| Serialize one relation of a precedence cycle per round until none is left: preferring purely keyed `GroupAt`
||| relations first, then secondary-unique splits, then whole-relation fallback (at most two rounds per relation).
orderRows : Context -> Nat -> (List LockNeed, Holdings, Nat) -> (List LockNeed, Holdings, Nat)
orderRows _ Z done = done
orderRows ctx (S fuel) (ns, h, passes) = case precedenceCycle (precedence ctx.lockers h) of
  Missing => (ns, h, S passes)
  Found cyc =>
    let added = pickCycleNeeds ctx h cyc
        h' = foldl (addNeedHoldings ctx) h added
     in orderRows ctx fuel (added ++ ns, h', S passes)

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
  ||| A program holding `UniqueExisting _ _ g` at key `k` without holding `Exclusive(Declared g, k)` in Tier 1.
  UniqueExistingUnheldGuard : (program : Nat) -> PlanFault
  ||| A rank table that is not the held groups', ascending.
  RanksNotHeld : PlanFault
  ||| A relation ranked twice among the row ranks.
  RowRankRepeats : (rel : RelRef) -> PlanFault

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
        WriteBody strata _ => if andB (n > 0) (n == length (leadingSplitReads strata)) then [] else [PointNotAfterSplitReads p n]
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
              unguarded = if any (\x => case x.target of
                                   GroupAt (UniqueExisting _ _ g) gKey =>
                                     not (any (\y => andB (y.target == GroupAt (Declared g) gKey) (y.heldMode == ExclusiveLock)) xs)
                                   _ => False) xs
                            then [UniqueExistingUnheldGuard p] else []
           in twice ++ unread ++ unguarded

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

||| Check a plan against the catalogue: refuse a plan that is not one of the catalogue (`PlanFault`), rebuild its
||| summary graph, find no dangerous cycle under the held locks, and find every exposed row lock taken in
||| strictly ascending relation rank.
export
checkPlan : (cat : Catalogue) -> (plan : LockPlan) -> PlanCheck cat plan
checkPlan cat plan with (planFaults cat plan) proof wellFormed
  _ | (f :: _) = Malformed f
  _ | [] = checkIn cat plan wellFormed (contextOf cat (planPoints plan)) Refl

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


||| The classes of program `p` that offer lock target `t`: only these classes can change lock status when `p` loses `t`.
classesForTarget : Context -> Nat -> LockTarget -> List AccessClass
classesForTarget ctx p t = case lookupMap p ctx.classesByTarget of
  Missing => []
  Found byT => entriesAt (MkTargetKey t) byT

||| The program edges a drop of lock target `t` on `changed` programs returns: counterflow links at affected classes
||| whose old statuses serialized the link and whose new statuses do not.
returnedEdgesFor : Context -> Holdings -> Holdings -> List Nat -> LockTarget -> List ProgramEdge
returnedEdgesFor ctx h h' changed t =
  let changedSet = foldl (\m, p => insertMap p () m) emptyMap changed
   in concatMap (atProgram changedSet) changed
  where
    sers : ClassLink -> List SerializerAt
    sers l = case l.linkFlow of { CounterflowLink ss => ss; NonCounterflowLink => [] }

    flips : List TargetMode -> List TargetMode -> List TargetMode -> List TargetMode -> List SerializerAt -> Bool
    flips _ _ _ _ [] = False
    flips sa sb sa' sb' ss@(_ :: _) = andB (linkSerialized sa sb ss) (not (linkSerialized sa' sb' ss))

    edge : ClassLink -> AccessClass -> Nat -> Effect -> AccessClass -> Nat -> Effect -> ProgramEdge
    edge l c p e d q f =
      MkProgramEdge p q True e.pos l.sourceReads (not c.fromRead) (not d.fromRead) f.pos f.stmtWrites

    classMembers : Nat -> TotalMap Nat (List Effect)
    classMembers cid = case lookupMap cid ctx.membersByProgram of
      Missing => emptyMap
      Found m => m

    atClass : TotalMap Nat () -> Nat -> AccessClass -> List ProgramEdge
    atClass changedSet p c =
      let sa = statusOf h p c
          sa' = statusOf h' p c
       in if sa == sa' then []
          else
            let mine = entriesAt p (classMembers c.classId)
                outs = concatMap (\l =>
                         let ss = sers l
                             d = l.toClass
                             wp = if andB (not c.fromRead) (isAfterLockPoint c.lockable) then wholeHeldOf h' p else []
                          in if isNil ss then []
                             else concatMap (\(q, qes) =>
                                    let sb = statusOf h q d
                                        sb' = if memberMap q changedSet then statusOf h' q d else sb
                                        wq = if andB (not d.fromRead) (isAfterLockPoint d.lockable) then wholeHeldOf h' q else []
                                     in if andB (flips sa sb sa' sb' ss) (not (globalSerializedFor ss wp wq))
                                          then [ edge l c p em d q en | em <- mine, en <- qes ]
                                          else [])
                                    (mapToList (classMembers d.classId)))
                       (entriesAt c.classId ctx.cfFrom)
                ins = concatMap (\l =>
                        let ss = sers l
                            d = l.fromClass
                            wp = if andB (not c.fromRead) (isAfterLockPoint c.lockable) then wholeHeldOf h' p else []
                         in if isNil ss then []
                            else concatMap (\(q, qes) =>
                                   let sb = statusOf h q d
                                       sb' = if memberMap q changedSet then statusOf h' q d else sb
                                       wq = if andB (not d.fromRead) (isAfterLockPoint d.lockable) then wholeHeldOf h' q else []
                                    in if andB (flips sb sa sb' sa' ss) (not (globalSerializedFor ss wq wp))
                                         then [ edge l d q en c p em | em <- mine, en <- qes ]
                                         else [])
                                   (mapToList (classMembers d.classId)))
                      (entriesAt c.classId ctx.cfTo)
             in outs ++ ins

    atProgram : TotalMap Nat () -> Nat -> List ProgramEdge
    atProgram changedSet p = concatMap (atClass changedSet p) (classesForTarget ctx p t)

||| Whether dropping `RelationLock r` on `changed` can affect `globalSerializedFor` on any relation `rel' /= r`:
||| true only if some `p ∈ changed` and some `q` holding `RelationLock r` in `h` (at least one `ExclusiveLock`)
||| both have post-lock-point accesses on some common relation `rel' /= r`.
globalRelMayCross : Context -> Holdings -> List Nat -> RelRef -> Bool
globalRelMayCross ctx h changed r =
  let rHolders = concatMap (\(q, xs) => case findFirst (\x => x.target == RelationLock r) xs of
                                          Found x => [(q, x.heldMode)]
                                          Missing => []) (mapToList h.held)
      changedRels = foldl (\m, p =>
        let pExcl = any (\(q, md) => andB (q == p) (md == ExclusiveLock)) rHolders in
        foldl (\acc, c =>
          if andB (not c.fromRead) (andB (isAfterLockPoint c.lockable) (c.sample.rel /= r))
            then insertWithMap orB c.sample.rel pExcl acc
            else acc) m (entriesAt p ctx.classesOfProgram)) emptyMap changed
   in if mapSize changedRels == 0 then False
      else any (\(q, qMd) =>
             let qExcl = qMd == ExclusiveLock in
             any (\c =>
               if andB (not c.fromRead) (andB (isAfterLockPoint c.lockable) (c.sample.rel /= r))
                 then case lookupMap c.sample.rel changedRels of
                        Found pExcl => orB pExcl qExcl
                        Missing => False
                 else False) (entriesAt q ctx.classesOfProgram)) rHolders

||| Whether dropping lock target `t` on `changed` programs can un-serialize a row link: for a whole-relation lock
||| that crosses to another relation (`globalRelMayCross`), any row-locking class of any changed program may become
||| exposed; otherwise only a row-locking class offering `t` whose lock status actually changed.
rowsMayReturnFor : Context -> Holdings -> Holdings -> List Nat -> LockTarget -> Bool
rowsMayReturnFor ctx h h' changed t@(RelationLock r) =
  if globalRelMayCross ctx h changed r
    then any (\p => any (\c => not (isNil (entriesAt c.classId ctx.rowAt))) (entriesAt p ctx.classesOfProgram)) changed
    else any (\p => any (\c => andB (not (isNil (entriesAt c.classId ctx.rowAt))) (statusOf h p c /= statusOf h' p c))
                        (classesForTarget ctx p t)) changed
rowsMayReturnFor ctx h h' changed t =
  any (\p => any (\c => andB (not (isNil (entriesAt c.classId ctx.rowAt))) (statusOf h p c /= statusOf h' p c))
                 (classesForTarget ctx p t))
      changed

||| How many program edges deciding a drop of lock target `t` locally would walk: the members of the classes linked to
||| the changed programs' status-changed classes. Where that passes the accesses, one full check (near-linear) is cheaper.
localCostFor : Context -> Holdings -> Holdings -> List Nat -> LockTarget -> Nat
localCostFor ctx h h' changed t = sum (map atProgram changed)
  where
    atProgram : Nat -> Nat
    atProgram p =
      sum (map (\c => if statusOf h p c == statusOf h' p c then 0 else sum (entriesAt c.classId ctx.linkedSize))
               (classesForTarget ctx p t))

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

-- Reference counts of active needs granting each (program, lock target), so dropping one need finds the programs that
-- actually lose `n.needLock` in O(|members| log |targets|) without recomputing every lock of every member.
NeedCounts : Type
NeedCounts = TotalMap Nat (TotalMap TargetKey Nat)

distinctPrograms : List (Nat, Effect) -> List Nat
distinctPrograms ms = map fst (mapToList (foldl (\m, (p, _) => insertMap p () m) emptyMap ms))

initNeedCounts : List LockNeed -> NeedCounts
initNeedCounts = foldl addOne emptyMap
  where
    inc : Nat -> TargetKey -> NeedCounts -> NeedCounts
    inc p k m =
      let inner = case lookupMap p m of { Found t => t; Missing => emptyMap }
       in insertMap p (insertWithMap (+) k 1 inner) m

    addOne : NeedCounts -> LockNeed -> NeedCounts
    addOne m n =
      let k = MkTargetKey n.needLock
       in foldl (\acc, p => inc p k acc) m (distinctPrograms n.needClass.members)

-- Decrement each member program's reference count for `t`, returning the updated counts and the programs whose count
-- hit zero (the exact programs whose holdings lose `t`).
decrementNeed : LockNeed -> NeedCounts -> (NeedCounts, List Nat)
decrementNeed n counts0 =
  let k = MkTargetKey n.needLock
   in go k (distinctPrograms n.needClass.members) counts0 []
  where
    go : TargetKey -> List Nat -> NeedCounts -> List Nat -> (NeedCounts, List Nat)
    go _ [] m lost = (m, reverse lost)
    go k (p :: ps) m lost = case lookupMap p m of
      Missing => go k ps m lost
      Found inner => case lookupMap k inner of
        Found (S Z) => go k ps (insertMap p (deleteMap k inner) m) (p :: lost)
        Found (S c) => go k ps (insertMap p (insertMap k c inner) m) lost
        _ => go k ps m lost

||| Drop each need whose plan still holds without it, whole-relation needs first: the plan is inclusion-minimal in
||| needs. Dropping a need changes the locks of its class's members alone: the counterflow edges that returns are
||| decided against the kept component state (`addEdges`) where they are fewer than the accesses, the row order is
||| ranked again where those members lock rows, and a full check (near-linear) runs where the returned edges would be
||| more, or one runs backward between components. Each need costs at most O((A + L) log), so the planner is
||| O(N (A + L) log) for N needs, both bounded by the classes.
prune : Context -> Holdings -> CycleState -> NeedCounts -> PlanWork -> TotalMap LockNeed () -> List LockNeed -> (TotalMap LockNeed (), PlanWork)
prune _ _ _ _ w kept [] = (kept, w)
prune ctx h st counts w kept (n :: rest) =
  if not (memberMap n kept) then prune ctx h st counts w kept rest
  else
    let without = deleteMap n kept
        (counts', changed) = decrementNeed n counts
     in if isNil changed then prune ctx h st counts' w without rest
        else
          let t = n.needLock
              h' = foldl (\acc, p => withoutTarget p t acc) h changed
           in if not (uniqueGuardOk h' changed t) then prune ctx h st counts w kept rest
              else
                let reranked = rowsMayReturnFor ctx h h' changed t
                    w1 = if reranked then { prunePasses $= S } w else w
                 in if not (rowsHold reranked h') then prune ctx h st counts w1 kept rest
                    else
                      let isGlobalRel = case t of { RelationLock r => globalRelMayCross ctx h changed r; GroupAt _ _ => False }
                          local = andB (not isGlobalRel) (not (localCostFor ctx h h' changed t > ctx.accessCount))
                          edges = if local then returnedEdgesFor ctx h h' changed t else []
                          w2 = if local then { localEdges $= (+ length edges) } w1 else w1
                          full = { prunePasses $= S } w2
                       in case (if local then addEdges st edges else JoinsComponents) of
                            StillSafe st' => prune ctx h' st' counts' w2 without rest
                            MakesDangerous => prune ctx h st counts w2 kept rest
                            JoinsComponents => case cycleStateWith h' ctx.cycleGraph of
                              SafeCycleState st' => prune ctx h' st' counts' full without rest
                              HasDangerousCycle => prune ctx h st counts full kept rest
  where
    withoutTarget : Nat -> LockTarget -> Holdings -> Holdings
    withoutTarget p t acc =
      MkHoldings (insertMap p (filter (\y => not (y.target == t)) (holdingsOf acc p)) acc.held)

    -- Dropping `Declared g` at `gKey` is forbidden while the program still holds `UniqueExisting _ _ g` at `gKey`.
    uniqueGuardOk : Holdings -> List Nat -> LockTarget -> Bool
    uniqueGuardOk h' ps (GroupAt (Declared g) gKey) =
      all (\p => not (any (\y => case y.target of
                                   GroupAt (UniqueExisting _ _ g') k' => andB (g' == g) (k' == gKey)
                                   _ => False) (holdingsOf h' p))) ps
    uniqueGuardOk _ _ _ = True

    rowsHold : Bool -> Holdings -> Bool
    rowsHold reranked h' = if reranked then rowsHoldFast ctx.lockers h' else True

relationWide : Context -> LockNeed -> Bool
relationWide ctx n = case n.needLock of
  RelationLock _ => True
  GroupAt _ _ => False

-- Order needs for pruning so high-contention whole-relation locks (those whose relation the most of their holders write
-- or row-lock, and such needs before pure readers') are dropped first, preserving shared-vs-exclusive patterns like
-- Den's `Shared(Admission)` vs `Exclusive(Admission)`; among keyed needs, `UniqueExisting` is tried before `Declared`.
-- The order reads the accesses, never the modes the locks are taken in: which locks a plan keeps then does not depend on
-- how strongly a locking read takes them, so a generation installed when locking reads held their locks exclusively
-- keeps the same locks as this planner's and the two serve side by side (`checkAcross`).
pruneOrder : Context -> Holdings -> List LockNeed -> List LockNeed
pruneOrder ctx h0 raw =
  let ns = dedupOrder raw
      writeRelsByProg =
        foldl (\m, (p, es) =>
          let rs = foldl (\acc, e => if opWrites e.access.op then insertMap e.access.rel () acc else acc) emptyMap es.effects
           in if mapSize rs == 0 then m else insertMap p rs m) emptyMap (mapToList ctx.effects)
      contention = foldl (\m, (p, xs) =>
                     case lookupMap p writeRelsByProg of
                       Missing => m
                       Found rs =>
                         foldl (\acc, x => case x.target of
                           RelationLock r => if memberMap r rs then insertWithMap (+) r (the Nat 1) acc else acc
                           GroupAt _ _ => acc) m xs) emptyMap (mapToList h0.held)
      wholeNeeds = filter (\n => case n.needLock of { RelationLock _ => True; GroupAt _ _ => False }) ns
      keyedNeeds = filter (\n => case n.needLock of { RelationLock _ => False; GroupAt _ _ => True }) ns
      sortedWhole = sortBy (\a, b => compare (wholeRank contention b) (wholeRank contention a)) wholeNeeds
      uniqueExistNeeds = filter (\n => case n.needLock of { GroupAt (UniqueExisting _ _ _) _ => True; _ => False }) keyedNeeds
      uniqueNewNeeds = filter (\n => case n.needLock of { GroupAt (UniqueKey _) _ => True; _ => False }) keyedNeeds
      otherKeyed = filter (\n => case n.needLock of
                             GroupAt (UniqueExisting _ _ _) _ => False
                             GroupAt (UniqueKey _) _ => False
                             _ => True) keyedNeeds
   in sortedWhole ++ uniqueExistNeeds ++ uniqueNewNeeds ++ otherKeyed
  where
    wholeRank : TotalMap RelRef Nat -> LockNeed -> (Nat, Nat)
    wholeRank cont n = case n.needLock of
      RelationLock r =>
        let c = case lookupMap r cont of { Found k => k; Missing => 0 }
            w = if opWrites n.needClass.sample.op then the Nat 1 else 0
         in (c, w)
      GroupAt _ _ => (0, 0)

    -- Deduplicate needs preserving first-occurrence order.
    dedupOrder : List LockNeed -> List LockNeed
    dedupOrder = go emptyMap []
      where
        go : TotalMap LockNeed () -> List LockNeed -> List LockNeed -> List LockNeed
        go _ acc [] = reverse acc
        go seen acc (x :: xs) =
          if memberMap x seen then go seen acc xs else go (insertMap x () seen) (x :: acc) xs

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
planFaultText (UniqueExistingUnheldGuard p) = "program " ++ show p ++ " holds a UniqueExisting lock without its exclusive Declared guard lock"
planFaultText RanksNotHeld = "the rank table is not the held groups'"
planFaultText (RowRankRepeats r) = "the row ranks hold " ++ r.relName.name.userNameText ++ " twice"

planFault : PlanFault -> Fault
planFault (PointPastPrograms _) = PastItsEnd MProgram WholeInstallation
planFault (PointNotAfterSplitReads _ _) = Rejected KeyReadAfterLock WholeInstallation
planFault (HeldPastPrograms _) = PastItsEnd MProgram WholeInstallation
planFault (SnapshotReadHolds _) = Rejected LockPlanMalformed WholeInstallation
planFault (HeldTwice _) = Rejected LockPlanMalformed WholeInstallation
planFault (KeyUnreadAtPoint _) = Rejected KeyReadAfterLock WholeInstallation
planFault (UniqueExistingUnheldGuard _) = Rejected LockPlanMalformed WholeInstallation
planFault RanksNotHeld = Rejected LockPlanMalformed WholeInstallation
planFault (RowRankRepeats r) = TwoWhereOne TwiceRank (SubjectRelation r.relName)

faultOf : PlanCheck cat pl -> Fault
faultOf (PlanHolds _ _) = Unproduced ShapePassOrder WholeInstallation
faultOf (NotRobust c) =
  Rejected DangerousCycleLeft (SubjectRelation c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName)
faultOf (Malformed f) = planFault f
faultOf (RowOrderBroken a _) = Rejected RowLocksUnordered (SubjectRelation a.relName)

planWithCoord : (cat : Catalogue) -> Coordination cat -> TotalMap Nat Nat -> (LockPlan, PlanWork, List DangerousCycle, Context)
planWithCoord cat coord lps =
  let ctx = contextWithCoord cat coord lps
      (robust, h1, p1, leftCycles) = breakCycles ctx (S (length ctx.graph.links)) (emptyMap, noHoldings, 0)
   in case leftCycles of
        cs@(_ :: _) =>
          let w0 = MkPlanWork (ctx.accessCount + length ctx.graph.links) (length robust) (S p1) 0 0 0
           in (finish ctx h1, w0, cs, ctx)
        [] =>
          let (ordered, h0, p2) = orderRows ctx (S (3 * lockedRelationCount ctx.lockers)) (robust, h1, p1)
              order = pruneOrder ctx h0 ordered
              kept0 = foldl (\m, x => insertMap x () m) emptyMap order
              w0 = MkPlanWork (ctx.accessCount + length ctx.graph.links) (length ordered) (S p2) 0 0 0
           in case cycleStateWith h0 ctx.cycleGraph of
                -- the needs left a dangerous cycle: nothing is pruned, and the plan's check names it
                HasDangerousCycle => (finish ctx h0, w0, dangerousCyclesWith h0 ctx.cycleGraph, ctx)
                SafeCycleState st0 =>
                  let (kept, w) = prune ctx h0 st0 (initNeedCounts (mapKeys kept0)) w0 kept0 order
                   in (finish ctx (holdingsOfNeeds ctx (mapKeys kept)), w, [], ctx)

||| The plan of a catalogue: serve the dangerous cycles' counterflow edges, rank or serialize the row locks,
||| prune to an inclusion-minimal plan, and check it. A plan that fails its own check is an engine fault
||| (`Internal`), never the author's and never hidden behind coarser locks.
export
planWith : Catalogue -> TotalMap Nat Nat -> (LockPlan, PlanWork)
planWith cat lps =
  let (plan, w, _, _) = planWithCoord cat (decideCoordination cat) lps
   in (plan, w)

||| Every write function whose keys need a read, at its latest lock point.
latePoints : Catalogue -> TotalMap Nat Nat
latePoints cat = go 0 cat.programs emptyMap
  where
    go : Nat -> List ProgramFacts -> TotalMap Nat Nat -> TotalMap Nat Nat
    go _ [] m = m
    go i (p :: ps) m = let lp = lateLockPoint p in go (S i) ps (if lp > 0 then insertMap i lp m else m)

planFromPoints : (cat : Catalogue) -> TotalMap Nat Nat -> (Outcome (RobustPlan cat), PlanWork)
planFromPoints cat startLps =
  go (decideCoordination cat) (S (length cat.programs)) startLps (MkPlanWork 0 0 0 0 0 0)
  where
    add : PlanWork -> PlanWork -> PlanWork
    add a b = MkPlanWork (max a.graphSize b.graphSize) (a.needs + b.needs) (a.searchPasses + b.searchPasses)
                (a.prunePasses + b.prunePasses) (a.localEdges + b.localEdges) (a.checks + b.checks)

    go : Coordination cat -> Nat -> TotalMap Nat Nat -> PlanWork -> (Outcome (RobustPlan cat), PlanWork)
    go _ Z _ w = (Internal (MkIce InAnalysisRobust (FuelRanOut FuelLockPoints)), w)
    go coord (S fuel) lps w =
      let (plan, pw, leftCycles, ctx) = planWithCoord cat coord lps
          -- the plan's own check is one more full pass
          w' = add w ({ checks $= S } pw)
       in case leftCycles of
            cs@(_ :: _) =>
              case concatMap (\c => filter (\p => memberMap p lps) c.component) cs of
                early@(_ :: _) => go coord fuel (foldl (\m, p => deleteMap p m) lps early) w'
                [] => checkNow coord fuel lps w' plan
            [] => checkNow coord fuel lps w' plan
      where
        checkNow : Coordination cat -> Nat -> TotalMap Nat Nat -> PlanWork -> LockPlan -> (Outcome (RobustPlan cat), PlanWork)
        checkNow coord' fuel' lps' w' plan = case checkPlan cat plan of
          PlanHolds r d => (Done (MkRobustPlan plan r d), w')
          NotRobust c =>
            case filter (\p => memberMap p lps') c.component of
              [] => (Internal (MkIce InAnalysisRobust (faultOf (the (PlanCheck cat plan) (NotRobust c)))), w')
              early => go coord' fuel' (foldl (\m, p => deleteMap p m) lps' early) w'
          fault => (Internal (MkIce InAnalysisRobust (faultOf fault)), w')

planCounted : (cat : Catalogue) -> (Outcome (RobustPlan cat), PlanWork)
planCounted cat = planFromPoints cat (latePoints cat)

||| The plan of a catalogue: serve the dangerous cycles' counterflow links, rank or serialize the row locks, prune
||| to an inclusion-minimal plan, and check it. A write function whose keys need a read takes its locks after that
||| read; where a dangerous cycle needs a read before that point serialized, those functions take their locks
||| before their first statement instead (their read-keyed locks unused) and the catalogue is planned again, at
||| most once per function. A plan that fails its own check otherwise is an engine fault (`Internal`), never the
||| author's and never hidden behind coarser locks.
export
planLocks : (cat : Catalogue) -> Outcome (RobustPlan cat)
planLocks cat = fst (planCounted cat)

lockPointAt : Context -> Nat -> Nat
lockPointAt ctx p = case lookupMap p ctx.graph.lockPoints of
  Found lp => lp
  Missing => 0

usableDeclaredBindings : Context -> Nat -> Access -> List GroupBinding
usableDeclaredBindings ctx p a =
  let lp = lockPointAt ctx p in
  filter (\b => case b.bindGroup of
                  Declared _ => keyNeedsRead b.bindKey <= lp
                  _ => False) a.binds

||| The smallest declared keyed lock group bound (and usable at each program's lock point) by every
||| write-side effect matching `match` on `src`, if any.
commonDeclared : Context -> (Nat -> RelRef -> Effect -> Bool) -> List EffectSet -> RelRef -> Lookup GroupId
commonDeclared ctx match allWrites src =
  let touches = concatMap (\es => map (\e => (es.program, e)) (filter (match es.program src) es.effects)) allWrites in
  case touches of
    [] => Missing
    ((p0, e0) :: more) =>
      let gs0 = map (.bindGroup) (usableDeclaredBindings ctx p0 e0.access) in
      headLookup (sort (filter (\g => all (\(p, e) => any (\b => b.bindGroup == g) (usableDeclaredBindings ctx p e.access)) more) gs0))

||| Synchronize every write-side effect matching `match` on `src`: by their common declared keyed lock group
||| when one covers every matching effect at its program's lock point, else by `RelationLock src`.
syncSource : Context -> (Nat -> RelRef -> Effect -> Bool) -> List EffectSet -> Holdings -> RelRef -> Holdings
syncSource ctx match allWrites h src = case commonDeclared ctx match allWrites src of
  Found g =>
    foldl (\acc, es =>
      foldl (\acc', e =>
        if match es.program src e
          then case filter (\b => b.bindGroup == g) (usableDeclaredBindings ctx es.program e.access) of
                 [] => hold ctx es.program (RelationLock src) acc'
                 bs => foldl (\a, b => hold ctx es.program (GroupAt b.bindGroup b.bindKey) a) acc' bs
          else acc') acc es.effects) h allWrites
  Missing =>
    foldl (\acc, es =>
      foldl (\acc', e =>
        if match es.program src e then hold ctx es.program (RelationLock src) acc' else acc') acc es.effects) h allWrites

||| Move any write program with a late lock point that reads a source relation before its lock point to lock
||| point 0 and replan, then synchronize every write-side effect matching `match` on each source relation and
||| recheck the resulting plan.
syncSourceLocks : {cat : Catalogue} -> List RelRef -> (Nat -> RelRef -> Effect -> Bool) -> RobustPlan cat -> Outcome (RobustPlan cat)
syncSourceLocks [] _ rp = Done rp
syncSourceLocks rels match rp =
  let sources = nub rels
      sourceMap = mapFromList (map (\r => (r, ())) sources)
      lps0 = planPoints rp.plan
      ctx0 = contextOf cat lps0
      prePoint = \p => case lookupMap p lps0 of
        Missing => False
        Found lp => case lookupMap p ctx0.effects of
          Missing => False
          Found es => any (\e => andB (e.pos < lp) (memberMap e.access.rel sourceMap)) es.effects
      moved = filter prePoint (mapKeys lps0)
      baseOutcome = case moved of
        [] => Done rp
        _ => fst (planFromPoints cat (foldl (\m, p => deleteMap p m) lps0 moved)) in
  andThen baseOutcome (\rpBase =>
    let ctx = contextOf cat (planPoints rpBase.plan)
        allWrites = filter (\es => not es.snapshotRead) (map snd (mapToList ctx.effects))
        plan = finish ctx (foldl (syncSource ctx match allWrites) (planHoldings rpBase.plan) sources) in
    case checkPlan cat plan of
      PlanHolds r d => Done (MkRobustPlan plan r d)
      fault => Internal (MkIce InAnalysisRobust (faultOf fault)))

||| A guard and the writers of its source synchronize even when the graph needs no lock for serializability alone.
||| Any write program with a late lock point that reads a guard source before its lock point is moved to lock point 0
||| and replanned so the guard lock precedes every read of the guard source; whenever every write-side access touching
||| a guard source binds a common declared keyed lock group (`Declared g`) usable at its program's lock point, every
||| touching write takes that keyed lock (shared for readers, exclusive for writers), falling back to `RelationLock`
||| otherwise.
export
guardLocks : {cat : Catalogue} -> List RelRef -> RobustPlan cat -> Outcome (RobustPlan cat)
guardLocks rels rp = syncSourceLocks rels (\_, src, e => e.access.rel == src) rp

||| Pre-state outcome arms and writers of the relations those arms read synchronize even when the summary graph needs no
||| lock for serializability alone, so a pre-state arm's decision stays valid until commit. Whenever every write-side
||| access to a pre-state arm's source relation binds a common declared keyed lock group (`Declared g`) usable at its
||| program's lock point, every touching write takes that keyed lock (shared for readers, exclusive for writers),
||| falling back to `RelationLock` otherwise.
export
preStateLocks : {cat : Catalogue} -> List (DeclPath, List RelRef) -> RobustPlan cat -> Outcome (RobustPlan cat)
preStateLocks [] rp = Done rp
preStateLocks entries rp =
  let prePaths = mapFromList (map (\(p, _) => (p, ())) entries)
      preProgIdx = foldl (\m, (i, pf) => if memberMap pf.path prePaths then insertMap i () m else m)
                         emptyMap (zip [0 .. length cat.programs] cat.programs) in
  syncSourceLocks (concatMap snd entries)
    (\prog, src, e => andB (e.access.rel == src) (orB (modifiesTuple e.access.op) (andB (e.pos == 0) (memberMap prog preProgIdx))))
    rp

||| What planning a catalogue costs, in the terms of its bound (`PlanWork`), summed over its rounds of lock points.
export
planWork : Catalogue -> PlanWork
planWork cat = snd (planCounted cat)

-- ===========================================================================================================
-- Two generations at once
-- ===========================================================================================================

||| A plan of these holdings and lock points, as given: no proof term, so only `checkPlan` decides anything of it (its
||| negative controls build malformed plans with it).
export
planOf : Holdings -> TotalMap Nat Nat -> LockPlan
planOf h lps = MkLockPlan h lps (rankTableOf h) (RanksRows [])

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

||| A conflict between two generations, as the facts its refusal names.
export
besideConflict : ConflictReason -> BesideConflict
besideConflict (AcrossNotRobust c) = BesideNotRobust c.writerLinks.neHead.linkFrom.ofClass.sample.rel.relName.name.userNameText
besideConflict (AcrossRowOrder rs) = BesideRowCycle (neMap (\r => r.relName.name.userNameText) rs)

shiftHoldings : Nat -> Holdings -> Holdings
shiftHoldings n h = MkHoldings (foldl (\m, (p, xs) => insertMap (n + p) xs m) emptyMap (mapToList h.held))

unionHoldings : Holdings -> Holdings -> Holdings
unionHoldings a b = MkHoldings (foldl (\m, (p, xs) => insertMap p xs m) a.held (mapToList b.held))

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
  let n = length old.programs
      -- each generation's checks are coordinated as its own catalogue decided them (its compiled SQL takes
      -- exactly those probes' locks), over the union of the two generations' programs
      sets = effectSetsFrom (decideCoordination old) 0 old.programs ++ effectSetsFrom (decideCoordination new) n new.programs
      lps = foldl (\m, (p, x) => insertMap (n + p) x m) (planPoints oldPlan) (mapToList (planPoints np.plan))
      ctx = contextOfGraph (graphOfEffects (n + length new.programs) lps sets)
      h = unionHoldings (planHoldings oldPlan) (shiftHoldings n (planHoldings np.plan))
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
