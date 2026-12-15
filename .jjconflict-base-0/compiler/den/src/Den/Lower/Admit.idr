||| Den.Lower.Admit: a flow's admission, `<stem>AdmitRoots`, the one program that turns pending requests into roots.
||| A request is pending while its root has no Admission row: its Unadmitted row (Den.Lower.Request), which admission
||| reads by the root kind and deletes once the root's Admission is written, so a turn reads the pending requests alone. Admission writes, for every pending request whose gates
||| hold, its Root, its Admission (admitted) and its start, in one call under the root's lock group, so a request
||| decides nothing a concurrent request contradicts and a root never starts twice (Root's and Admission's keys). A
||| request whose gates do not hold stays pending, visible to its caller as a request with no Admission row.
|||
||| Gates lowered here: the root kind's window (the UTC hour of the call's transaction-time timestamp in `[opens, closes)`)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| and its exclusive seat (h5, h6: Den.Lower.Schema's chain of turns). The Idle precondition (h7) is refused by name
||| until a consumer needs it. A root is the group of
=======
||| its exclusive seat (h5, h6: Den.Lower.Schema's chain of turns) and its idle precondition (h7: each named flow has no
||| live root, its <Flow>Open read at the flow, idleGates; a watched flow's admission writes each admitted root's Open). A root is the group of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| its exclusive seat (h5, h6: Den.Lower.Schema's chain of turns) and its idle precondition (h7: each named flow has no
||| live root, its <Flow>Open read at the flow, idleGates; a watched flow's admission writes each admitted root's Open). A root is the group of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| its exclusive seat (h5, h6: Den.Lower.Schema's chain of turns) and its idle precondition (h7: each named flow has no
||| live root, its <Flow>Open read at the flow, idleGates; a watched flow's admission writes each admitted root's Open). A root is the group of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The guards a root kind's precondition adds: none unconditionally; for an idle precondition, that each named flow has
||| no live root, the absence of its <Flow>Open rows at the flow (its stem's names, minted as its own lowering mints
||| them): one seek of Open's key prefix, which the named flow's admissions and root finishes write under its OpenLock,
||| so the test and those writes meet on one lock and a root is admitted only while every named flow is idle.
idleGates : JsonPath -> Precondition -> Outcome (List ExprDesc)
idleGates _ Unconditional = Done []
idleGates at (Idle fs) = gatherAll (\g => mapOutcome (\gs => absent gs ROpen [Bind ColFlow (flowValue gs g)]) (mintNames at g)) (neToList fs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One request's rows: its Root, its Admission (admitted), its root's Group (the root's own: group = parent = root),
||| and its start's spawns in that group, every input field read from the request's row (Den.Lower.Spawn). An exclusive
||| root's request is admitted only as its seat's contender (the seat's pending request of least root), taking the
||| seat's first turn where it has none (no Seat at turn 0), else the next its freed turn names (SeatFreed: a release
||| whose next no root took); an open seat (SeatOpen: a turn not released), or a contender of another root, leaves it
||| pending (wait) or writes its Admission skipped (skip). Two
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| admissions taking one turn meet on SeatTurn, the expected conflict SeatTaken.
rowsOf : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Request f.sigs -> Outcome Rows
rowsOf at ns f inputs q =
  let r = q.rootKind in
  case r.precondition of
    Idle _ => refuse at (DenIdleAtAdmission r.name)
    Unconditional =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| admissions never take one turn: each deletes Unadmitted under its lock group exclusively, which every request
||| takes shared, so admissions serialize and SeatTurn is never met.
rowsOf : JsonPath -> FlowNames -> Watching -> (f : Flow) -> FlowInputs f.sigs -> Request f.sigs -> Outcome Rows
rowsOf at ns w f inputs q =
  let r = q.rootKind in
  idleGates at r.precondition `andThen` \idle =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let root = requestRoot q
          pending = MkAtom (SourceRelation q.relation.name) []
          -- the request is pending (atom 1): its Unadmitted row, read by the root kind
          unadmitted = atom ns RUnadmitted [Bind ColKind (kindValue ns RootKinds r.name), Bind ColRoot root]
          -- a derived root reads its input through its query at its key (atom 2); the seat's atoms follow
          (derivedAtoms, cAt, tAt) = derivation q.heading
          base = pending :: unadmitted :: derivedAtoms
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          gates = windowGuards r.window
=======
          gates = windowGuards r.window ++ idle
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          gates = windowGuards r.window ++ idle
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          gates = windowGuards r.window ++ idle
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          carried = \n => case findFirst (\s => s.field == n) q.sequences of
            Found s => Found (BindRows (MkSeqSource (SourceRelation s.relation) [MkBinding (colName ColRoot) root]))
            Missing => if any (\a => a.name == n) (attributesOf q.relation) then Found (BindTerm (ExprAttribute (safeNat 0) n))
                       else derivedInput q.heading n
          admitted : Site -> Rows -> Outcome Rows
          admitted site extra =
            let row : (rel : DenRelation) -> {auto 0 ok : HasCol (Fixed rel) ColRoot} -> List (OutOf (Fixed rel)) -> (Name, RuleDesc)
                row rel cs = (ns.relation rel, ruleDesc (into rel site.atoms site.guards (MkNonEmpty (Out ColRoot root) cs))) in
            startRows at ns f inputs site f.sigs.nGroups root carried (rootGraphAt f q.root).start `andThen` \starts =>
            Done ([ row RRoot [Out ColKind (kindValue ns RootKinds r.name)]
                  , row RAdmission [Out ColOutcome (ExprLiteral (admissionValue ns Admitted))]
                  , row RGroup [Out ColGroup root, Out ColKind (kindValue ns GroupKinds r.name), Out ColParent root] ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                  ++ extra ++ starts) in
=======
                  ++ opened w (row ROpen [Out ColFlow (flowValue ns f.stem)]) ++ extra ++ starts) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                  ++ opened w (row ROpen [Out ColFlow (flowValue ns f.stem)]) ++ extra ++ starts) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                  ++ opened w (row ROpen [Out ColFlow (flowValue ns f.stem)]) ++ extra ++ starts) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      case q.seat of
        SharedRoot => admitted (MkSite base gates root) []
        SeatedRoot contender contended =>
          let seat = ExprAttribute (safeNat 0) (colName ColSeat)
              kind = kindValue ns RootKinds r.name
              -- atom 1: this request as its seat's contender; or (`rival`) its seat's contender, whoever it is
              mine = MkAtom (SourceRelation contender.name) [MkBinding (colName ColSeat) seat, MkBinding (colName ColRoot) root]
              rival = MkAtom (SourceRelation contender.name) [MkBinding (colName ColSeat) seat]
              -- atom 2: the seat's released turn whose next no root took (SeatFreed), naming the turn to take; or the
              -- seat's turn not released (SeatOpen), its live root: each read at (kind, seat), never a MAX of its turns
              freed = atom ns RSeatFreed [Bind ColKind kind, Bind ColSeat seat]
              open' = atom ns RSeatOpen [Bind ColKind kind, Bind ColSeat seat]
              first = MkSite (base ++ [mine]) (gates ++ [absent ns RSeat [Bind ColKind kind, Bind ColSeat seat, Bind ColTurn firstTurn]]) root
              next = MkSite (base ++ [mine, freed]) gates root
              seatRow : Site -> ExprDesc -> (Name, RuleDesc)
              seatRow site turn = (ns.relation RSeat, ruleDesc (into RSeat site.atoms site.guards
                                    (MkNonEmpty (Out ColRoot root) [Out ColKind kind, Out ColSeat seat, Out ColTurn turn])))
              skipped : List AtomDesc -> List ExprDesc -> (Name, RuleDesc)
              skipped as gs = (ns.relation RAdmission, ruleDesc (into RAdmission as gs
                                (MkNonEmpty (Out ColRoot root) [Out ColOutcome (ExprLiteral (admissionValue ns Skipped))])))
              skips : Contended -> Rows
              skips ContendedWait = []
              skips ContendedSkip =
                [ skipped (base ++ [mine, open']) gates
                , skipped (base ++ [rival]) (gates ++ [ExprCompare CompareNe (ExprAttribute cAt (colName ColRoot)) root]) ] in
          admitted first [seatRow first firstTurn] `andThen` \a =>
          admitted next [seatRow next (attrOf (Fixed RSeatFreed) tAt ColNext)] `andThen` \b =>
          Done (a ++ b ++ skips contended)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a watched flow's admitted root is live: its Open row, deleted by its finish's result
    opened : Watching -> (Name, RuleDesc) -> Rows
    opened Watched x = [x]
    opened Unwatched _ = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- A derived root's query, called at its key (the request row's identity fields), as an atom after the request:
    -- its heading is the root's input. The seat's contender and its freed or open turn follow.
    derivation : RequestHeading -> (List AtomDesc, SafeNat, SafeNat)
    derivation (GivenHeading _ _) = ([], safeNat 2, safeNat 3)
    derivation (DerivedHeading identity query) =
      ([MkAtom (SourceQuery query (map (\a => MkArgument a.name (ExprAttribute (safeNat 0) a.name)) (neToList identity)) []) []],
       safeNat 3, safeNat 4)
    -- A derived root's input field, its query's attribute (atom 1); a given root's every field is its request's.
    derivedInput : RequestHeading -> Name -> Lookup Bound
    derivedInput (GivenHeading _ _) _ = Missing
    derivedInput (DerivedHeading _ _) n = Found (BindTerm (ExprAttribute (safeNat 2) n))
    attributesOf : RelationDesc -> List BaseAttributeDesc
    attributesOf rel = case rel.definition of
      DefinitionBase _ _ as => neToList as
      DefinitionDerived _ _ _ _ => []
      DefinitionImported _ _ _ => []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| The flow's admission program, if it has a commanded root: one change a relation it writes; two admissions taking
||| one turn of a seat meet on SeatTurn, read back as SeatTaken.
export
admissionOf : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> List (Request f.sigs) -> Outcome (List UpdateProgramDesc)
admissionOf _ _ _ _ [] = Done []
admissionOf at ns f inputs (q :: qs) = gatherAll (rowsOf at ns f inputs) (q :: qs) `andThen` \rss =>
  case changesOf (concat rss) of
    [] => Internal (MkIce InDenLower (WasEmpty (EmptyOf MWrite) (SubjectNode at)))
    -- admission reads each root kind's Unadmitted rows by the kind and each request by its root, then (its second
    -- stratum) deletes the Unadmitted row of every root an Admission now names: it states no scan
    (c :: cs) => Done [{ strata $= (\(MkNonEmpty s0 _) => MkNonEmpty s0 [MkStratumDesc [] (MkNonEmpty settled [])]) }
                         (oneStratumProgram (ns.program PAdmit) ModeCall [] (MkNonEmpty c cs) [] (seatTaken (seatingOf f)) [])]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The flow's admission program, if it has a commanded root: one change a relation it writes, expecting no conflict
||| (admissions serialize on Unadmitted's lock group).
export
admissionOf : JsonPath -> FlowNames -> Watching -> (f : Flow) -> FlowInputs f.sigs -> List (Request f.sigs) -> Outcome (List UpdateProgramDesc)
admissionOf _ _ _ _ _ [] = Done []
admissionOf at ns w f inputs (q :: qs) = gatherAll (rowsOf at ns w f inputs) (q :: qs) `andThen` \rss =>
  case changesOf (concat rss) of
    [] => Internal (MkIce InDenLower (WasEmpty (EmptyOf MWrite) (SubjectNode at)))
    -- admission reads each root kind's Unadmitted rows by the kind and each request by its root, then (its second
    -- stratum) deletes the Unadmitted row of every root an Admission now names
    (c :: cs) =>
      Done [{ strata $= (\(MkNonEmpty s0 _) => MkNonEmpty s0 [MkStratumDesc [] (MkNonEmpty settled [])]) }
              (oneStratumProgram (ns.program PAdmit) ModeCall [] (MkNonEmpty c cs) [] [] [])]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    settledOf : Request f.sigs -> RuleDesc
    settledOf x = let root = attrOf (Fixed RUnadmitted) (safeNat 0) ColRoot in
      ruleDesc (into RUnadmitted [atom ns RUnadmitted [Bind ColKind (kindValue ns RootKinds x.rootKind.name)]]
        [present ns RAdmission [Bind ColRoot root]] (MkNonEmpty (Out ColRoot root) []))
    -- each root kind's Unadmitted rows whose root has an Admission: admitted or skipped by this call, or a replay's
    settled : ChangeDesc
    settled = oneBranch ChangeDelete (ns.relation RUnadmitted) (TuplesExpr (RelRules (neMap settledOf (MkNonEmpty q qs)))) []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    seatTaken : Seating -> List ExpectedDesc
    seatTaken Unseated = []
    seatTaken Seated = [expected ns CSeatTurn]
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
