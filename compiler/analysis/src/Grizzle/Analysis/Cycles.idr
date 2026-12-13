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
  status : List Nat
  subMembers : List (Nat, Effect)

subclassesOf : Holdings -> AccessClass -> List Subclass
subclassesOf h c =
  map (\(st, ms) => MkSubclass c st ms)
      (mapToList (foldl (\m, (p, e) => insertWithMap (++) (statusOf h p c) [(p, e)] m) emptyMap c.members))

||| A hub: a subclass's out-hub of one flow, or its in-hub of one flow from sources of one kind.
data HubKey : Type where
  OutHub : (cls : Nat) -> (status : List Nat) -> (counter : Bool) -> HubKey
  InHub : (cls : Nat) -> (status : List Nat) -> (counter : Bool) -> (srcRead : Bool) -> (srcWriter : Bool) -> HubKey

hubTag : HubKey -> Nat
hubTag (OutHub _ _ _) = 0
hubTag (InHub _ _ _ _ _) = 1

boolNat : Bool -> Nat
boolNat True = 1
boolNat False = 0

hubList : HubKey -> List Nat
hubList (OutHub c st f) = c :: boolNat f :: st
hubList (InHub c st f r w) = c :: boolNat f :: boolNat r :: boolNat w :: st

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
  inSrcWriter : Bool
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
   in MkHubGraph st.next (memberIns st sls) (memberOuts st sls) sls
  where
    subsOf : TotalMap Nat (List Subclass) -> Nat -> List Subclass
    subsOf m i = lookupOr [] (lookupMap i m)

    serializersOfFlow : LinkFlow -> List SerializerAt
    serializersOfFlow NonCounterflowLink = []
    serializersOfFlow (CounterflowLink ss) = ss

    linkPairs : TotalMap Nat (List Subclass) -> ClassLink -> List (Subclass, Subclass, Bool, Bool, List SerializerAt)
    linkPairs m l =
      [ (a, b, isCounter l.linkFlow, l.sourceReads, serializersOfFlow l.linkFlow)
      | a <- subsOf m l.fromClass, b <- subsOf m l.toClass, survives a b l.linkFlow ]

    addLink : (HubIds, List SubLink) -> (Subclass, Subclass, Bool, Bool, List SerializerAt) -> (HubIds, List SubLink)
    addLink (st, acc) (a, b, f, srcRead, ss) =
      let (o, st1) = hubId (OutHub a.ofClass.classId a.status f) st
          writerSrc = not a.ofClass.fromRead
          (i, st2) = hubId (InHub b.ofClass.classId b.status f srcRead writerSrc) st1
       in (st2, MkSubLink a b f srcRead ss o i :: acc)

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
      where
        dedupIns : List (Nat, SubLink) -> List (Nat, SubLink)
        dedupIns xs = map snd (mapToList (foldl (\m, (hb, l) => insertMap hb (hb, l) m) emptyMap xs))


-- ===========================================================================================================
-- Components and sites
-- ===========================================================================================================

||| What one program sees of its internal edges: a counterflow edge in, a non-counterflow edge in from a read,
||| the non-counterflow edge in at its latest statement (writing or not), and the earliest counterflow edge out.
record Site where
  constructor MkSite
  cfIn : Bool
  ncInRead : Bool
  ncInLatest : Lookup (Nat, Bool)
  cfOutEarliest : Lookup Nat

emptySite : Site
emptySite = MkSite False False Missing Missing

later : (Nat, Bool) -> (Nat, Bool) -> Bool
later (p, w) (q, v) = orB (p > q) (andB (p == q) (andB w (not v)))

withIn : MemberIn -> Site -> Site
withIn m s =
  if m.inCounter then { cfIn := True } s
  else
    let s1 = if m.inSrcRead then { ncInRead := True } s else s
        here = (m.inPos, m.inWrites)
     in { ncInLatest := keepLater here s1.ncInLatest } s1
  where
    keepLater : (Nat, Bool) -> Lookup (Nat, Bool) -> Lookup (Nat, Bool)
    keepLater here (Found x) = Found (if later here x then here else x)
    keepLater here Missing = Found here

withOut : MemberOut -> Site -> Site
withOut m s =
  if m.outCounter
    then { cfOutEarliest := Found (earliest s.cfOutEarliest) } s
    else s
  where
    earliest : Lookup Nat -> Nat
    earliest (Found x) = min x m.outPos
    earliest Missing = m.outPos

||| The dangerous pair at a program (Theorem 6.4): a counterflow edge out preceded by a counterflow edge in
||| (adjacent), or by a non-counterflow edge in from a read, or by a non-counterflow edge in at a later statement
||| than the counterflow edge out leaves from (ordered). At the same statement the pair is ordered when that
||| statement writes: its accesses after the predicate read follow any row lock it waited for, so they can see a
||| commit later than the snapshot its counterflow read was taken at; a statement that only reads makes all its
||| accesses at one snapshot, and its in-edge's commit then precedes its out-edge's (sound and kept out).
siteDanger : Site -> Bool
siteDanger (MkSite cfin ncread nclatest cfout) = case cfout of
  Missing => False
  Found out =>
    if orB cfin ncread then True
    else case nclatest of
      Missing => False
      Found (q, writes) => orB (out < q) (andB (out == q) writes)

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

||| Every dangerous cycle of the graph under the held locks, one per component that holds one. Empty exactly when
||| no dangerous closed walk exists.
export
dangerousCycles : Holdings -> SummaryGraph -> List DangerousCycle
dangerousCycles h g =
  let hg = hubGraph h g
      memberEdges = map (\m => (m.outProgram, m.outHub)) hg.outs ++ map (\m => (m.inHub, m.inProgram)) hg.ins
      linkEdges = map (\l => (l.fromHub, l.toHub)) hg.subLinks
      graph = graphFromEdges (natsBelow hg.hubCount) (memberEdges ++ linkEdges)
      comps = scc graph
      compOf = componentOf comps
      insIn = filter (\m => same compOf m.inHub m.inProgram) hg.ins
      outsIn = filter (\m => same compOf m.outProgram m.outHub) hg.outs
      linksIn = filter (\l => same compOf l.fromHub l.toHub) hg.subLinks
      sites = foldl (\m, x => update x.outProgram (withOut x) m) (foldl (\m, x => update x.inProgram (withIn x) m) emptyMap insIn) outsIn
      ncComps = foldl (\m, l => if l.counter then m else mark (comp compOf l.fromHub) m) emptyMap linksIn
      writerLinks = foldl (\m, l => if writerCounterflow l
                                      then insertWithMap (++) (comp compOf l.fromHub) [l] m else m) emptyMap linksIn
   in filterMapLookup (dangerIn compOf sites ncComps writerLinks) (numbered 0 comps)
  where
    same : TotalMap Nat Nat -> Nat -> Nat -> Bool
    same m a b = case (lookupMap a m, lookupMap b m) of
      (Found x, Found y) => x == y
      _ => False

    comp : TotalMap Nat Nat -> Nat -> Nat
    comp m v = lookupOr 0 (lookupMap v m)

    mark : Nat -> TotalMap Nat () -> TotalMap Nat ()
    mark c m = insertMap c () m

    update : Nat -> (Site -> Site) -> TotalMap Nat Site -> TotalMap Nat Site
    update v f m = insertMap v (f (lookupOr emptySite (lookupMap v m))) m

    componentOf : List (Component Nat) -> TotalMap Nat Nat
    componentOf cs = go 0 cs emptyMap
      where
        go : Nat -> List (Component Nat) -> TotalMap Nat Nat -> TotalMap Nat Nat
        go _ [] m = m
        go i (c :: rest) m = go (S i) rest (foldl (\acc, v => insertMap v i acc) m (neToList (componentMembers c)))

    numbered : Nat -> List (Component Nat) -> List (Nat, Component Nat)
    numbered _ [] = []
    numbered i (c :: cs) = (i, c) :: numbered (S i) cs

    dangerIn : TotalMap Nat Nat -> TotalMap Nat Site -> TotalMap Nat () -> TotalMap Nat (List SubLink)
            -> (Nat, Component Nat) -> Lookup DangerousCycle
    dangerIn compOf sites nc wl (i, c) =
      if not (memberMap i nc) then Missing
      else case lookupOr [] (lookupMap i wl) of
        [] => Missing
        (l :: ls) =>
          let programs = filter (< g.programCount) (neToList (componentMembers c))
           in case findFirst (\v => siteDanger (lookupOr emptySite (lookupMap v sites))) programs of
                Missing => Missing
                Found v => Found (MkDangerousCycle programs v (MkNonEmpty l ls))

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
  let hg = hubGraph h g
      memberEdges = map (\m => (m.outProgram, m.outHub)) hg.outs ++ map (\m => (m.inHub, m.inProgram)) hg.ins
      graph = graphFromEdges (natsBelow hg.hubCount) (memberEdges ++ map (\l => (l.fromHub, l.toHub)) hg.subLinks)
      compOf = numberComps 0 (scc graph) emptyMap
      insIn = filter (\m => sameIn compOf m.inHub m.inProgram) hg.ins
      outsIn = filter (\m => sameIn compOf m.outProgram m.outHub) hg.outs
      linksIn = filter (\l => sameIn compOf l.fromHub l.toHub) hg.subLinks
      sites = foldl (\m, x => upd x.outProgram (withOut x) m) (foldl (\m, x => upd x.inProgram (withIn x) m) emptyMap insIn) outsIn
      nc = foldl (\m, l => if l.counter then m else insertMap (compAt compOf l.fromHub) () m) emptyMap linksIn
      wcf = foldl (\m, l => if writerCounterflow l then insertMap (compAt compOf l.fromHub) () m else m) emptyMap linksIn
      sc = foldl (\m, (v, st) => if siteDanger st then insertMap (compAt compOf v) () m else m) emptyMap (mapToList sites)
   in if any (\(c, _) => andB (memberMap c sc) (memberMap c wcf)) (mapToList nc) then HasDangerousCycle
      else SafeCycleState (MkCycleState compOf sites nc sc wcf)
  where
    numberComps : Nat -> List (Component Nat) -> TotalMap Nat Nat -> TotalMap Nat Nat
    numberComps _ [] m = m
    numberComps i (c :: cs) m = numberComps (S i) cs (foldl (\acc, v => insertMap v i acc) m (neToList (componentMembers c)))

    sameIn : TotalMap Nat Nat -> Nat -> Nat -> Bool
    sameIn m a b = case (lookupMap a m, lookupMap b m) of
      (Found x, Found y) => x == y
      _ => False

    compAt : TotalMap Nat Nat -> Nat -> Nat
    compAt m v = lookupOr 0 (lookupMap v m)

    upd : Nat -> (Site -> Site) -> TotalMap Nat Site -> TotalMap Nat Site
    upd v f m = insertMap v (f (lookupOr emptySite (lookupMap v m))) m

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
      else
        let out = MkMemberOut 0 e.edgeCounter e.edgeSrcPos e.edgeFrom
            inn = MkMemberIn 0 e.edgeCounter e.edgeSrcRead e.edgeSrcWriter e.edgeDstPos e.edgeDstWrites e.edgeTo
            siteU = withOut out (lookupOr emptySite (lookupMap e.edgeFrom st.stateSites))
            sites1 = insertMap e.edgeFrom siteU st.stateSites
            siteV = withIn inn (lookupOr emptySite (lookupMap e.edgeTo sites1))
            st1 = { stateSites := insertMap e.edgeTo siteV sites1
                  , siteComps := if orB (siteDanger siteU) (siteDanger siteV) then insertMap cu () st.siteComps else st.siteComps
                  , ncComps := if e.edgeCounter then st.ncComps else insertMap cu () st.ncComps
                  , writerCfComps := if all id [e.edgeCounter, e.edgeSrcWriter, e.edgeDstWriter] then insertMap cu () st.writerCfComps else st.writerCfComps
                  } st
         in if andB (memberMap cu st1.ncComps) (andB (memberMap cu st1.siteComps) (memberMap cu st1.writerCfComps))
              then MakesDangerous else addEdges st1 rest
    _ => JoinsComponents
