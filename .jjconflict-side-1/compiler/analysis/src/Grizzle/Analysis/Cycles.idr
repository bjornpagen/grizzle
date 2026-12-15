||| The dangerous cycles of the summary graph under a set of held locks.
|||
||| Architecture section 2.14; EDBT 2023, Theorem 6.4, with the refinement of `Grizzle.Analysis.SummaryGraph`
||| (every cycle of a schedule holds a counterflow edge between two write functions).
|||
||| A cycle may revisit programs and edges, so a dangerous closed walk exists exactly when some strongly
||| connected component of the graph holds, among its internal edges, a non-counterflow edge, a counterflow edge
||| between two write functions, and a dangerous site (an internal edge into a program followed by an internal
||| counterflow edge out of it, forming an adjacent-counterflow or ordered-counterflow pair): the walk enters the
||| site's pair, returns through the component, and detours through the other two edges.
|||
||| The graph is built through hubs, never edge by edge. Under the held locks the members of one access class with
||| one lock status are alike (a subclass); each program points to its subclasses' out-hubs (one per flow), each
||| out-hub to the in-hubs of the subclasses its class links to where the link survives the two statuses, and each
||| in-hub (one per flow and kind of source) to its members' programs. A program reaches another through a hub
||| exactly when the summary graph has that edge, so components, internal edges and sites are the graph's. The
||| hub graph has O(A) member edges for A accesses and a link edge per pair of linked subclasses, bounded by the
||| schema's shapes: the test is O((A + L) log (V + H)) for L subclass links over V programs and H hubs.
module Grizzle.Analysis.Cycles

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph

%default total

-- ===========================================================================================================
-- Subclasses and hubs
-- ===========================================================================================================

||| The members of one class with one lock status.
public export
record Subclass where
  constructor MkSubclass
  ofClass : AccessClass
  status : List TargetMode
  subMembers : List (Nat, Effect)

subclassesOf : Holdings -> AccessClass -> List Subclass
subclassesOf h c =
  map (\(st, ms) => MkSubclass c st ms)
      (mapToList (foldl (\m, (p, e) => insertWithMap (++) (statusOf h p c) [(p, e)] m) emptyMap c.members))

||| A hub: a subclass's out-hub of one flow, or its in-hub of one flow from sources of one kind.
data HubKey : Type where
  OutHub : (cls : Nat) -> (status : List TargetMode) -> (counter : Bool) -> HubKey
  InHub : (cls : Nat) -> (status : List TargetMode) -> (counter : Bool) -> (srcRead : Bool) -> (srcWriter : Bool) -> HubKey

hubTag : HubKey -> Nat
hubTag (OutHub _ _ _) = 0
hubTag (InHub _ _ _ _ _) = 1

boolNat : Bool -> Nat
boolNat True = 1
boolNat False = 0

hubList : HubKey -> (List Nat, List TargetMode)
hubList (OutHub c st f) = ([c, boolNat f], st)
hubList (InHub c st f r w) = ([c, boolNat f, boolNat r, boolNat w], st)

Eq HubKey where
  a == b = andB (hubTag a == hubTag b) (hubList a == hubList b)

Ord HubKey where
  compare a b = case compare (hubTag a) (hubTag b) of
    EQ => compare (hubList a) (hubList b)
    o => o

||| What one program sees of a member edge: an edge in from an in-hub, or a counterflow edge out to an out-hub.
record MemberIn where
  constructor MkMemberIn
  inHub : Nat
  inCounter : Bool
  inSrcRead : Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  inSrcWriter : Bool
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  inPos : Nat
  inWrites : Bool
  inProgram : Nat

record MemberOut where
  constructor MkMemberOut
  outHub : Nat
  outCounter : Bool
  outPos : Nat
  outProgram : Nat

||| A link between two subclasses that survives their statuses, with the hubs it joins.
public export
record SubLink where
  constructor MkSubLink
  linkFrom : Subclass
  linkTo : Subclass
  counter : Bool
  ||| Whether the link's source is a read as its target sees it (`ClassLink.sourceReads`).
  sourceReads : Bool
  ||| A counterflow link's serializers (none for a non-counterflow one).
  subSerializers : List SerializerAt
  fromHub : Nat
  toHub : Nat

||| The hub graph of the summary graph under held locks.
record HubGraph where
  constructor MkHubGraph
  hubCount : Nat
  ins : List MemberIn
  outs : List MemberOut
  subLinks : List SubLink

record HubIds where
  constructor MkHubIds
  next : Nat
  ids : TotalMap HubKey Nat

hubId : HubKey -> HubIds -> (Nat, HubIds)
hubId k st = case lookupMap k st.ids of
  Found i => (i, st)
  Missing => (st.next, MkHubIds (S st.next) (insertMap k st.next st.ids))

isCounter : LinkFlow -> Bool
isCounter NonCounterflowLink = False
isCounter (CounterflowLink _) = True

survives : Subclass -> Subclass -> LinkFlow -> Bool
survives _ _ NonCounterflowLink = True
survives a b (CounterflowLink ss) = not (linkSerialized a.status b.status ss)

dedupHubs : List (Nat, Bool, Subclass) -> List (Nat, Bool, Subclass)
dedupHubs xs = map snd (mapToList (foldl (\m, (hb, f, a) => insertMap hb (hb, f, a) m) emptyMap xs))

hubGraph : Holdings -> SummaryGraph -> HubGraph
hubGraph h g =
  let subs = foldl (\m, c => insertMap c.classId (subclassesOf h c) m) emptyMap g.classes
      pairs = concatMap (linkPairs subs) g.links
      (st, sls) = foldl addLink (MkHubIds g.programCount emptyMap, []) pairs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
   in MkHubGraph st.next (memberIns st sls) (memberOuts st sls) sls
=======
   in MkHubGraph st.next (memberIns sls) (memberOuts sls) sls
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
   in MkHubGraph st.next (memberIns sls) (memberOuts sls) sls
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
   in MkHubGraph st.next (memberIns sls) (memberOuts sls) sls
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
   in MkHubGraph st.next (memberIns sls) (memberOuts sls) sls
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    subsOf : TotalMap Nat (List Subclass) -> Nat -> List Subclass
    subsOf m i = entriesAt i m

    serializersOfFlow : LinkFlow -> List SerializerAt
    serializersOfFlow NonCounterflowLink = []
    serializersOfFlow (CounterflowLink ss) = ss

    linkPairs : TotalMap Nat (List Subclass) -> ClassLink -> List (Subclass, Subclass, Bool, Bool, List SerializerAt)
    linkPairs m l =
      [ (a, b, isCounter l.linkFlow, l.sourceReads, serializersOfFlow l.linkFlow)
      | a <- subsOf m l.fromClass.classId, b <- subsOf m l.toClass.classId, survives a b l.linkFlow ]

    addLink : (HubIds, List SubLink) -> (Subclass, Subclass, Bool, Bool, List SerializerAt) -> (HubIds, List SubLink)
    addLink (st, acc) (a, b, f, srcRead, ss) =
      let (o, st1) = hubId (OutHub a.ofClass.classId a.status f) st
          writerSrc = not a.ofClass.fromRead
          (i, st2) = hubId (InHub b.ofClass.classId b.status f srcRead writerSrc) st1
       in (st2, MkSubLink a b f srcRead ss o i :: acc)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    memberOuts : HubIds -> List SubLink -> List MemberOut
    memberOuts st sls =
      let hubs = map (\l => (l.fromHub, l.counter, l.linkFrom)) sls
       in concatMap (\(hb, f, a) => map (\(p, e) => MkMemberOut hb f e.pos p) a.subMembers) (dedupHubs hubs)

    memberIns : HubIds -> List SubLink -> List MemberIn
    memberIns st sls =
      let hubs = dedupIns (map (\l => (l.toHub, l)) sls)
       in concatMap (\(hb, l) =>
            map (\(q, e) => MkMemberIn hb l.counter l.sourceReads
                                       (not l.linkFrom.ofClass.fromRead) e.pos e.stmtWrites q) l.linkTo.subMembers) hubs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    memberOuts : List SubLink -> List MemberOut
    memberOuts sls =
      let hubs = map (\l => (l.fromHub, l.counter, l.linkFrom)) sls
       in concatMap (\(hb, f, a) => map (\(p, e) => MkMemberOut hb f e.pos p) a.subMembers) (dedupHubs hubs)

    memberIns : List SubLink -> List MemberIn
    memberIns sls =
      let hubs = dedupIns (map (\l => (l.toHub, l)) sls)
       in concatMap (\(hb, l) =>
            map (\(q, e) => MkMemberIn hb l.counter l.sourceReads e.pos e.stmtWrites q) l.linkTo.subMembers) hubs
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
      where
        dedupIns : List (Nat, SubLink) -> List (Nat, SubLink)
        dedupIns xs = map snd (mapToList (foldl (\m, (hb, l) => insertMap hb (hb, l) m) emptyMap xs))


-- ===========================================================================================================
-- Components and sites
-- ===========================================================================================================

||| The latest non-counterflow edge into a program (its statement, and whether that statement writes), if any.
data LatestIn : Type where
  NoNcIn : LatestIn
  NcInAt : (pos : Nat) -> (writes : Bool) -> LatestIn

||| The earliest counterflow edge out of a program (its statement), if any.
data EarliestOut : Type where
  NoCfOut : EarliestOut
  CfOutAt : (pos : Nat) -> EarliestOut

||| What one program sees of its internal edges: a counterflow edge in, a non-counterflow edge in from a read,
||| the non-counterflow edge in at its latest statement (writing or not), and the earliest counterflow edge out.
record Site where
  constructor MkSite
  cfIn : Bool
  ncInRead : Bool
  ncInLatest : LatestIn
  cfOutEarliest : EarliestOut

||| The site of a program with no internal edge (every site starts from it, its edges added one by one).
noEdges : Site
noEdges = MkSite False False NoNcIn NoCfOut

later : (Nat, Bool) -> (Nat, Bool) -> Bool
later (p, w) (q, v) = orB (p > q) (andB (p == q) (andB w (not v)))

withIn : MemberIn -> Site -> Site
withIn m s =
  if m.inCounter then { cfIn := True } s
  else
    let s1 = if m.inSrcRead then { ncInRead := True } s else s
     in { ncInLatest := keepLater s1.ncInLatest } s1
  where
    keepLater : LatestIn -> LatestIn
    keepLater NoNcIn = NcInAt m.inPos m.inWrites
    keepLater (NcInAt q v) = if later (m.inPos, m.inWrites) (q, v) then NcInAt m.inPos m.inWrites else NcInAt q v

withOut : MemberOut -> Site -> Site
withOut m s =
  if m.outCounter
    then { cfOutEarliest := earliest s.cfOutEarliest } s
    else s
  where
    earliest : EarliestOut -> EarliestOut
    earliest NoCfOut = CfOutAt m.outPos
    earliest (CfOutAt x) = CfOutAt (min x m.outPos)

||| The dangerous pair at a program (Theorem 6.4): a counterflow edge out preceded by a counterflow edge in
||| (adjacent), or by a non-counterflow edge in from a read, or by a non-counterflow edge in at a later statement
||| than the counterflow edge out leaves from (ordered). At the same statement the pair is ordered when that
||| statement writes: it waits on a row lock of its target and EvalPlanQual re-reads the target row at the commit it
||| waited for, while every other relation it reads (a join, a subquery) keeps the statement's snapshot, taken
||| before that commit (RB-11-2, reproduced on PostgreSQL 19: an `UPDATE .. FROM` applied a joined row the commit
||| it waited for had changed). A statement that only reads makes all its accesses at one snapshot, and its
||| in-edge's commit then precedes its out-edge's (sound and kept out).
siteDanger : Site -> Bool
siteDanger (MkSite cfin ncread nclatest cfout) = case cfout of
  NoCfOut => False
  CfOutAt out =>
    if orB cfin ncread then True
    else case nclatest of
      NoNcIn => False
      NcInAt q writes => orB (out < q) (andB (out == q) writes)

||| A counterflow link between two write functions: neither end's class is a single-snapshot read's.
writerCounterflow : SubLink -> Bool
writerCounterflow l = all id [l.counter, not l.linkFrom.ofClass.fromRead, not l.linkTo.ofClass.fromRead]

||| A dangerous closed walk, as what makes it: its component's programs, the program where its dangerous pair
||| meets, and every counterflow link between write functions inside the component (the links a lock plan must
||| break there).
public export
record DangerousCycle where
  constructor MkDangerousCycle
  component : List Nat
  site : Nat
  writerLinks : NonEmpty SubLink

natsBelow : Nat -> List Nat
natsBelow n = go n []
  where
    go : Nat -> List Nat -> List Nat
    go Z acc = acc
    go (S k) acc = go k (k :: acc)

||| The hub graph's strongly connected components, numbered in topological order of the condensation, with every
||| program's site over its internal member edges, and per component: whether it holds an internal non-counterflow
||| link, its first program with a dangerous site, and its internal counterflow links between write functions.
record Internal where
  constructor MkInternal
  comps : List (Component Nat)
  compOf : TotalMap Nat Nat
  sites : TotalMap Nat Site
  ncComps : TotalMap Nat ()
  dangerAt : TotalMap Nat Nat
  writerLinks : TotalMap Nat (List SubLink)

||| The component two vertices both lie in, found when they lie in one.
sameComp : TotalMap Nat Nat -> Nat -> Nat -> Lookup Nat
sameComp m a b = case (lookupMap a m, lookupMap b m) of
  (Found x, Found y) => if x == y then Found x else Missing
  _ => Missing

internalOf : HubGraph -> Internal
internalOf hg =
  let memberEdges = map (\m => (m.outProgram, m.outHub)) hg.outs ++ map (\m => (m.inHub, m.inProgram)) hg.ins
      graph = graphFromEdges (natsBelow hg.hubCount) (memberEdges ++ map (\l => (l.fromHub, l.toHub)) hg.subLinks)
      comps = scc graph
      compOf = number 0 comps emptyMap
      insIn = filter (\m => isFoundComp (sameComp compOf m.inHub m.inProgram)) hg.ins
      outsIn = filter (\m => isFoundComp (sameComp compOf m.outProgram m.outHub)) hg.outs
      linksIn = filterMapLookup (\l => mapLookup (\c => (c, l)) (sameComp compOf l.fromHub l.toHub)) hg.subLinks
      insBy = foldl (\m, x => insertWithMap (++) x.inProgram [x] m) emptyMap insIn
      outsBy = foldl (\m, x => insertWithMap (++) x.outProgram [x] m) emptyMap outsIn
      -- the site of every program with an internal member edge, built from those edges (a program with none has no
      -- dangerous pair, and adding an edge at it is left to the full check)
      withEdges = mapToList insBy `mergeKeys` mapToList outsBy
      sites = foldl (\m, p => insertMap p (foldl (flip withOut) (foldl (flip withIn) noEdges (entriesAt p insBy)) (entriesAt p outsBy)) m)
                    emptyMap withEdges
      nc = foldl (\m, (c, l) => if l.counter then m else insertMap c () m) emptyMap linksIn
      wl = foldl (\m, (c, l) => if writerCounterflow l then insertWithMap (++) c [l] m else m) emptyMap linksIn
      danger = foldl (\m, (p, st) => if siteDanger st then firstAt compOf p m else m) emptyMap (mapToList sites)
   in MkInternal comps compOf sites nc danger wl
  where
    number : Nat -> List (Component Nat) -> TotalMap Nat Nat -> TotalMap Nat Nat
    number _ [] m = m
    number i (c :: cs) m = number (S i) cs (foldl (\acc, v => insertMap v i acc) m (neToList (componentMembers c)))

    -- the keys of two maps' ascending entries, each once, ascending
    mergeKeys : List (Nat, a) -> List (Nat, b) -> List Nat
    mergeKeys [] ys = map fst ys
    mergeKeys xs [] = map fst xs
    mergeKeys ((x, a) :: xs) ((y, b) :: ys) =
      if x < y then x :: mergeKeys xs ((y, b) :: ys)
      else if y < x then y :: mergeKeys ((x, a) :: xs) ys
      else x :: mergeKeys xs ys

    isFoundComp : Lookup Nat -> Bool
    isFoundComp (Found _) = True
    isFoundComp Missing = False

    -- a dangerous program's component (every program is a vertex of the hub graph), its first such program kept
    firstAt : TotalMap Nat Nat -> Nat -> TotalMap Nat Nat -> TotalMap Nat Nat
    firstAt compOf p m = case lookupMap p compOf of
      Found c => if memberMap c m then m else insertMap c p m
      Missing => m

||| Every dangerous cycle of the graph under the held locks, one per component that holds one. Empty exactly when
||| no dangerous closed walk exists.
export
dangerousCycles : Holdings -> SummaryGraph -> List DangerousCycle
dangerousCycles h g =
  let it = internalOf (hubGraph h g)
   in filterMapLookup (dangerIn it) (numbered 0 it.comps)
  where
    numbered : Nat -> List (Component Nat) -> List (Nat, Component Nat)
    numbered _ [] = []
    numbered i (c :: cs) = (i, c) :: numbered (S i) cs

    dangerIn : Internal -> (Nat, Component Nat) -> Lookup DangerousCycle
    dangerIn it (i, c) =
      if not (memberMap i it.ncComps) then Missing
      else case (entriesAt i it.writerLinks, lookupMap i it.dangerAt) of
        ((l :: ls), Found v) =>
          Found (MkDangerousCycle (filter (< g.programCount) (neToList (componentMembers c))) v (MkNonEmpty l ls))
        _ => Missing

-- ===========================================================================================================
-- Adding edges to a graph with no dangerous cycle
-- ===========================================================================================================

||| One edge between two programs, as adding it needs: its ends, flow, positions and kinds.
public export
record ProgramEdge where
  constructor MkProgramEdge
  edgeFrom : Nat
  edgeTo : Nat
  edgeCounter : Bool
  edgeSrcPos : Nat
  edgeSrcRead : Bool
  edgeSrcWriter : Bool
  edgeDstWriter : Bool
  edgeDstPos : Nat
  edgeDstWrites : Bool

||| A graph with no dangerous cycle, kept so that adding program edges can be decided locally: each program's
||| component, numbered in topological order of the condensation (every edge between components runs from a lower
||| number to a higher one), each program's site, and which components hold an internal non-counterflow edge, a
||| dangerous site, a counterflow edge between write functions.
export
record CycleState where
  constructor MkCycleState
  stateComp : TotalMap Nat Nat
  stateSites : TotalMap Nat Site
  ncComps : TotalMap Nat ()
  siteComps : TotalMap Nat ()
  writerCfComps : TotalMap Nat ()

||| The state of a graph under held locks, where it has no dangerous cycle: only a graph whose every component
||| lacks one of an internal non-counterflow edge, a dangerous site and a writers' counterflow edge is a
||| `CycleState`, so adding edges to it starts from a safe graph.
public export
data CycleStateCheck : Type where
  SafeCycleState : CycleState -> CycleStateCheck
  HasDangerousCycle : CycleStateCheck

||| The state of the graph under held locks: the hub graph's components restricted to programs (program
||| reachability is the hub graph's), its internal member edges' sites and its components' facts.
export
cycleState : Holdings -> SummaryGraph -> CycleStateCheck
cycleState h g =
  let it = internalOf (hubGraph h g)
      sc = foldl (\m, (c, _) => insertMap c () m) emptyMap (mapToList it.dangerAt)
      wcf = foldl (\m, (c, _) => insertMap c () m) emptyMap (mapToList it.writerLinks)
   in if any (\(c, _) => andB (memberMap c sc) (memberMap c wcf)) (mapToList it.ncComps) then HasDangerousCycle
      else SafeCycleState (MkCycleState it.compOf it.sites it.ncComps sc wcf)

||| What adding edges does to a graph with no dangerous cycle.
public export
data EdgeAddition : Type where
  ||| Every added edge runs forward between components or inside one, which stays without a dangerous cycle.
  StillSafe : CycleState -> EdgeAddition
  ||| An added edge inside a component completes a dangerous cycle there.
  MakesDangerous : EdgeAddition
  ||| An added edge runs backward between components and may join them: only a full check decides.
  JoinsComponents : EdgeAddition

||| Decide added edges against the state. A forward edge between components joins none (the condensation stays
||| acyclic); an edge inside a component leaves the components as they are and updates its ends' sites and the
||| component's facts; a backward edge is left to a full check. O(k log V) for k edges.
export
addEdges : CycleState -> List ProgramEdge -> EdgeAddition
addEdges st [] = StillSafe st
addEdges st (e :: rest) =
  case (lookupMap e.edgeFrom st.stateComp, lookupMap e.edgeTo st.stateComp) of
    (Found cu, Found cv) =>
      if cu < cv then addEdges st rest
      else if cu > cv then JoinsComponents
      else case (lookupMap e.edgeFrom st.stateSites, lookupMap e.edgeTo st.stateSites) of
        -- every program has its site; an end that is not a program is decided by the full check
        (Found su, Found sv) =>
          let out = MkMemberOut 0 e.edgeCounter e.edgeSrcPos e.edgeFrom
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
              inn = MkMemberIn 0 e.edgeCounter e.edgeSrcRead e.edgeSrcWriter e.edgeDstPos e.edgeDstWrites e.edgeTo
=======
              inn = MkMemberIn 0 e.edgeCounter e.edgeSrcRead e.edgeDstPos e.edgeDstWrites e.edgeTo
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
              inn = MkMemberIn 0 e.edgeCounter e.edgeSrcRead e.edgeDstPos e.edgeDstWrites e.edgeTo
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              inn = MkMemberIn 0 e.edgeCounter e.edgeSrcRead e.edgeDstPos e.edgeDstWrites e.edgeTo
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              inn = MkMemberIn 0 e.edgeCounter e.edgeSrcRead e.edgeDstPos e.edgeDstWrites e.edgeTo
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              siteU = withOut out su
              sv' = if e.edgeFrom == e.edgeTo then siteU else sv
              siteV = withIn inn sv'
              sites1 = insertMap e.edgeFrom siteU st.stateSites
              st1 = { stateSites := insertMap e.edgeTo siteV sites1
                  , siteComps := if orB (siteDanger siteU) (siteDanger siteV) then insertMap cu () st.siteComps else st.siteComps
                  , ncComps := if e.edgeCounter then st.ncComps else insertMap cu () st.ncComps
                  , writerCfComps := if all id [e.edgeCounter, e.edgeSrcWriter, e.edgeDstWriter] then insertMap cu () st.writerCfComps else st.writerCfComps
                    } st
           in if andB (memberMap cu st1.ncComps) (andB (memberMap cu st1.siteComps) (memberMap cu st1.writerCfComps))
                then MakesDangerous else addEdges st1 rest
        _ => JoinsComponents
    _ => JoinsComponents
