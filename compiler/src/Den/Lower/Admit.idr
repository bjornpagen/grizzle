||| Den.Lower.Admit: a flow's admission, `<stem>AdmitRoots`, the one program that turns pending requests into roots.
||| A request is pending while its root has no Admission row: its Unadmitted row (Den.Lower.Request), which admission
||| reads by the root kind and deletes once the root's Admission is written, so a turn reads the pending requests alone. Admission writes, for every pending request whose gates
||| hold, its Root, its Admission (admitted) and its start, in one call under the root's lock group, so a request
||| decides nothing a concurrent request contradicts and a root never starts twice (Root's and Admission's keys). A
||| request whose gates do not hold stays pending, visible to its caller as a request with no Admission row.
|||
||| Gates lowered here: the root kind's window (the UTC hour of the call's transaction-time timestamp in `[opens, closes)`)
||| its exclusive seat (h5, h6: Den.Lower.Schema's chain of turns) and its idle precondition (h7: each named flow has no
||| live root, its <Flow>Open read at the flow, idleGates; a watched flow's admission writes each admitted root's Open). A root is the group of
||| its start: admission writes its Group (group = parent = root) and its start's spawns in it (Den.Lower.Spawn: tasks
||| and groups alike); its finish is FinishGroups' (Programs), once nothing of the group is pending.
module Den.Lower.Admit

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Request
import Den.Lower.Payload
import Den.Lower.Spawn
import Den.Check

%default total

refuse : JsonPath -> Unimplemented -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| The guards a root kind's window adds: none always; else the call's UTC hour in `[opens, closes)`.
windowGuards : Window -> List ExprDesc
windowGuards Always = []
windowGuards (UtcHours opens closes _) =
  let hour = ExprCompute FnUtcHour [ExprTransactionTime] in
  [ExprCompare CompareGe hour (literalInt4 opens), ExprCompare CompareLt hour (literalInt4 closes)]

||| The guards a root kind's precondition adds: none unconditionally; for an idle precondition, that each named flow has
||| no live root, the absence of its <Flow>Open rows at the flow (its stem's names, minted as its own lowering mints
||| them): one seek of Open's key prefix, which the named flow's admissions and root finishes write under its OpenLock,
||| so the test and those writes meet on one lock and a root is admitted only while every named flow is idle.
idleGates : JsonPath -> Precondition -> Outcome (List ExprDesc)
idleGates _ Unconditional = Done []
idleGates at (Idle fs) = gatherAll (\g => mapOutcome (\gs => absent gs ROpen [Bind ColFlow (flowValue gs g)]) (mintNames at g)) (neToList fs)

||| One request's rows: its Root, its Admission (admitted), its root's Group (the root's own: group = parent = root),
||| and its start's spawns in that group, every input field read from the request's row (Den.Lower.Spawn). An exclusive
||| root's request is admitted only as its seat's contender (the seat's pending request of least root), taking the
||| seat's first turn where it has none (no Seat at turn 0), else the next its freed turn names (SeatFreed: a release
||| whose next no root took); an open seat (SeatOpen: a turn not released), or a contender of another root, leaves it
||| pending (wait) or writes its Admission skipped (skip). Two
||| admissions never take one turn: each deletes Unadmitted under its lock group exclusively, which every request
||| takes shared, so admissions serialize and SeatTurn is never met.
||| One commanded root kind's admission pieces: its rules for the unified `admit` let (`(root, kind, groupKind)`), any
||| seated-turn rules for the `admitSeat` let (`(root, kind, seat, turn)`), its start-spawn rows (reading `admit`), and
||| any contention-skip `Admission` rows.
record RootAdmit where
  constructor MkRootAdmit
  admitRules : NonEmpty RuleDesc
  seatRules  : List RuleDesc
  startRows' : Rows
  skipRows   : Rows

admitLetName : Name
admitLetName = word "admit"

admitSeatLetName : Name
admitSeatLetName = word "admitSeat"

groupKindCol : Name
groupKindCol = word "groupKind"

rootAdmitOf : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Request f.sigs -> Outcome RootAdmit
rootAdmitOf at ns f inputs q =
  let r = q.rootKind in
  idleGates at r.precondition `andThen` \idle =>
      let root = requestRoot q
          pending = MkAtom (SourceRelation q.relation.name) []
          -- the request is pending (atom 1): its Unadmitted row, read by the root kind
          unadmitted = atom ns RUnadmitted [Bind ColKind (kindValue ns RootKinds r.name), Bind ColRoot root]
          -- a derived root reads its input through its query at its key (atom 2); the seat's atoms follow
          (derivedAtoms, cAt, tAt) = derivation q.heading
          base = pending :: unadmitted :: derivedAtoms
          gates = windowGuards r.window ++ idle
          rKind = kindValue ns RootKinds r.name
          gKind = kindValue ns GroupKinds r.name
          admitProj = MkNonEmpty (MkProjected (colName ColRoot) (HeadTerm root))
                        [MkProjected (colName ColKind) (HeadTerm rKind), MkProjected groupKindCol (HeadTerm gKind)]
          admitAtom = MkAtom (SourceLet admitLetName) []
          letRoot = ExprAttribute (safeNat 0) (colName ColRoot)
          letKind = ExprAttribute (safeNat 0) (colName ColKind)
          reqAt = MkAtom (SourceRelation q.relation.name) [MkBinding (colName ColRoot) letRoot]
          kindMatch = [ExprCompare CompareEq letKind rKind]
          startSite : (Site, Name -> Lookup Bound)
          startSite = case q.heading of
            GivenHeading [] [] => (MkSite [admitAtom, reqAt] kindMatch letRoot, const Missing)
            GivenHeading _ _ =>
              let carried = \n => case findFirst (\s => s.field == n) q.sequences of
                    Found s => Found (BindRows (MkSeqSource (SourceRelation s.relation) [MkBinding (colName ColRoot) letRoot]))
                    Missing => if any (\a => a.name == n) (attributesOf q.relation) then Found (BindTerm (ExprAttribute (safeNat 1) n))
                               else Missing in
              (MkSite [admitAtom, reqAt] kindMatch letRoot, carried)
            DerivedHeading identity query =>
              let qAtom = MkAtom (SourceQuery query (map (\a => MkArgument a.name (ExprAttribute (safeNat 1) a.name)) (neToList identity)) []) []
                  carried = \n => if any (\a => a.name == n) (attributesOf q.relation) then Found (BindTerm (ExprAttribute (safeNat 1) n))
                                  else Found (BindTerm (ExprAttribute (safeNat 2) n)) in
              (MkSite [admitAtom, reqAt, qAtom] kindMatch letRoot, carried)
          startsOf : Outcome Rows
          startsOf = case (rootGraphAt f q.root).start of
            [] => Done []
            ss => let (site, carried) = startSite in
                  startRows at ns f inputs site f.sigs.nGroups letRoot carried ss in
      startsOf `andThen` \starts =>
      case q.seat of
        SharedRoot =>
          Done (MkRootAdmit (MkNonEmpty (MkRule base gates admitProj) []) [] starts [])
        SeatedRoot contender contended =>
          let seat = ExprAttribute (safeNat 0) (colName ColSeat)
              -- atom cAt: this request as its seat's contender; or (`rival`) its seat's contender, whoever it is
              mine = MkAtom (SourceRelation contender.name) [MkBinding (colName ColSeat) seat, MkBinding (colName ColRoot) root]
              rival = MkAtom (SourceRelation contender.name) [MkBinding (colName ColSeat) seat]
              -- atom tAt: the seat's released turn whose next no root took (SeatFreed), naming the turn to take; or the
              -- seat's turn not released (SeatOpen), its live root: each read at (kind, seat), never a MAX of its turns
              freed = atom ns RSeatFreed [Bind ColKind rKind, Bind ColSeat seat]
              open' = atom ns RSeatOpen [Bind ColKind rKind, Bind ColSeat seat]
              firstAs = base ++ [mine]
              firstGs = gates ++ [absent ns RSeat [Bind ColKind rKind, Bind ColSeat seat, Bind ColTurn firstTurn]]
              nextAs = base ++ [mine, freed]
              seatProj : ExprDesc -> NonEmpty ProjectedDesc
              seatProj turn = MkNonEmpty (MkProjected (colName ColRoot) (HeadTerm root))
                                [ MkProjected (colName ColKind) (HeadTerm rKind)
                                , MkProjected groupKindCol (HeadTerm gKind)
                                , MkProjected (colName ColSeat) (HeadTerm seat)
                                , MkProjected (colName ColTurn) (HeadTerm turn) ]
              firstSeat = MkRule firstAs firstGs (seatProj firstTurn)
              nextSeat = MkRule nextAs gates (seatProj (attrOf (Fixed RSeatFreed) tAt ColNext))
              skipped : List AtomDesc -> List ExprDesc -> (Name, RuleDesc)
              skipped as gs = (ns.relation RAdmission, ruleDesc (into RAdmission as gs
                                (MkNonEmpty (Out ColRoot root) [Out ColOutcome (ExprLiteral (admissionValue ns Skipped))])))
              skips : Contended -> Rows
              skips ContendedWait = []
              skips ContendedSkip =
                [ skipped (base ++ [mine, open']) gates
                , skipped (base ++ [rival]) (gates ++ [ExprCompare CompareNe (ExprAttribute cAt (colName ColRoot)) root]) ] in
          Done (MkRootAdmit (MkNonEmpty (MkRule firstAs firstGs admitProj) [MkRule nextAs gates admitProj])
                  [firstSeat, nextSeat] starts (skips contended))
  where
    -- A derived root's query, called at its key (the request row's identity fields), as an atom after the request:
    -- its heading is the root's input. The seat's contender and its freed or open turn follow.
    derivation : RequestHeading -> (List AtomDesc, SafeNat, SafeNat)
    derivation (GivenHeading _ _) = ([], safeNat 2, safeNat 3)
    derivation (DerivedHeading identity query) =
      ([MkAtom (SourceQuery query (map (\a => MkArgument a.name (ExprAttribute (safeNat 0) a.name)) (neToList identity)) []) []],
       safeNat 3, safeNat 4)
    attributesOf : RelationDesc -> List BaseAttributeDesc
    attributesOf rel = case rel.definition of
      DefinitionBase _ _ as => neToList as
      DefinitionDerived _ _ _ _ => []
      DefinitionImported _ _ _ => []

||| The flow's admission program, if it has a commanded root: one change a relation it writes, expecting no conflict
||| (admissions serialize on Unadmitted's lock group). Evaluates the admitted roots once in stratum 0's `admit` let
||| (rather than repeating the admission query per target table), writes Root/Admission/Group/Open/Seat and starts from
||| that let, then (stratum 1) deletes the Unadmitted row of every root an Admission now names.
export
admissionOf : JsonPath -> FlowNames -> Watching -> (f : Flow) -> FlowInputs f.sigs -> List (Request f.sigs) -> Outcome (List UpdateProgramDesc)
admissionOf _ _ _ _ _ [] = Done []
admissionOf at ns w f inputs (q :: qs) =
  gatherAll (rootAdmitOf at ns f inputs) (q :: qs) `andThen` \parts =>
  let allSeated = all (\p => not (isNil p.seatRules)) parts
      admitRulesAll = concatMap (neToList . (.admitRules)) parts
      seatRulesAll = concatMap (.seatRules) parts
      (lets, seatSrc) = case (allSeated, seatRulesAll) of
        -- when every commanded root is seated, one single `admit` let carries (root, kind, groupKind, seat, turn)
        (True, s0 :: ss) => ([MkLetDesc admitLetName (RelRules (MkNonEmpty s0 ss))], Just admitLetName)
        -- when no root is seated, one single `admit` let carries (root, kind, groupKind)
        (_, []) => case admitRulesAll of
          (a0 :: as) => ([MkLetDesc admitLetName (RelRules (MkNonEmpty a0 as))], Nothing)
          [] => ([], Nothing)
        -- mixed shared and seated roots: `admit` carries all roots and `admitSeat` carries the seated turns
        (False, s0 :: ss) => case admitRulesAll of
          (a0 :: as) => ([MkLetDesc admitLetName (RelRules (MkNonEmpty a0 as)), MkLetDesc admitSeatLetName (RelRules (MkNonEmpty s0 ss))], Just admitSeatLetName)
          [] => ([MkLetDesc admitSeatLetName (RelRules (MkNonEmpty s0 ss))], Just admitSeatLetName)
      admitAtom = MkAtom (SourceLet admitLetName) []
      letRoot = ExprAttribute (safeNat 0) (colName ColRoot)
      letKind = ExprAttribute (safeNat 0) (colName ColKind)
      letGroupKind = ExprAttribute (safeNat 0) groupKindCol
      rowFromLet : (rel : DenRelation) -> {auto 0 ok : HasCol (Fixed rel) ColRoot} -> List (OutOf (Fixed rel)) -> (Name, RuleDesc)
      rowFromLet rel cs = (ns.relation rel, ruleDesc (into rel [admitAtom] [] (MkNonEmpty (Out ColRoot letRoot) cs)))
      seatRows : Rows
      seatRows = case seatSrc of
        Nothing => []
        Just sn =>
          let sAtom = MkAtom (SourceLet sn) []
              sRoot = ExprAttribute (safeNat 0) (colName ColRoot)
              sKind = ExprAttribute (safeNat 0) (colName ColKind)
              sSeat = ExprAttribute (safeNat 0) (colName ColSeat)
              sTurn = ExprAttribute (safeNat 0) (colName ColTurn) in
          [(ns.relation RSeat, ruleDesc (into RSeat [sAtom] []
            (MkNonEmpty (Out ColRoot sRoot) [Out ColKind sKind, Out ColSeat sSeat, Out ColTurn sTurn])))]
      opened : Watching -> (Name, RuleDesc) -> Rows
      opened Watched x = [x]
      opened Unwatched _ = []
      commonRows : Rows
      commonRows =
        [ rowFromLet RRoot [Out ColKind letKind]
        , rowFromLet RAdmission [Out ColOutcome (ExprLiteral (admissionValue ns Admitted))]
        , rowFromLet RGroup [Out ColGroup letRoot, Out ColKind letGroupKind, Out ColParent letRoot] ]
        ++ opened w (rowFromLet ROpen [Out ColFlow (flowValue ns f.stem)])
        ++ seatRows
        ++ concatMap (.startRows') parts
        ++ concatMap (.skipRows) parts in
  case changesOf commonRows of
    [] => Internal (MkIce InDenLower (WasEmpty (EmptyOf MWrite) (SubjectNode at)))
    (c :: cs) =>
      Done [MkUpdateProgram (ns.program PAdmit) ModeCall []
              (MkNonEmpty (MkStratumDesc lets (MkNonEmpty c cs)) [MkStratumDesc [] (MkNonEmpty settled [])])
              [] [] [] []]
  where
    settledOf : Request f.sigs -> RuleDesc
    settledOf x = let root = attrOf (Fixed RUnadmitted) (safeNat 0) ColRoot in
      ruleDesc (into RUnadmitted [atom ns RUnadmitted [Bind ColKind (kindValue ns RootKinds x.rootKind.name)]]
        [present ns RAdmission [Bind ColRoot root]] (MkNonEmpty (Out ColRoot root) []))
    -- each root kind's Unadmitted rows whose root has an Admission: admitted or skipped by this call, or a replay's
    settled : ChangeDesc
    settled = oneBranch ChangeDelete (ns.relation RUnadmitted) (TuplesExpr (RelRules (neMap settledOf (MkNonEmpty q qs)))) []
