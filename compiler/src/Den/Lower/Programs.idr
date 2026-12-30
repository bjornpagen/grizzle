||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `expandFlows`, the pass that
||| expands an installation's flows into ordinary declarations of the schema description.
|||
||| Each program decides in the statement that writes, never on an earlier reading, and every row it writes is
||| guarded only by relations the program does not write and by its own absence, so its rows agree whatever order or
||| snapshot its statements run in:
|||
|||   ClaimAttempt(root, task, holder,  a Claim, only of a task with no Result, due (its Task's due for attempt 0, else
|||     lease)                          the due of the Requeue that queued it) and not claimed at that attempt; `holder`
|||                                     is a digest the caller mints per claim, the claim's to end. Reads back the
|||                                     holder's unended claim, another's, the task's Result, when it is next due, or
|||                                     (for a flow bounding a resource) whether its kind is starved for a free slot.
|||   CommitAttempt / FailAttempt       AttemptEnd(done | failed) and the task's Result, only for a claim whose lease
|||     (root, task, attempt, holder)   holds (until >= now), held by `holder`, not ended, of a task with no Result.
|||   RequeueAttempt(root, task,        AttemptEnd(how) and its Requeue, likewise only while the lease holds.
|||     attempt, how, delay)
|||   LapseAttempt(root, task, attempt) AttemptEnd(lapsed) and its Requeue due now, only once the lease has passed
|||                                     (until < now), never of a task with a Result.
|||
||| A claim writes its Lease beside its Claim (the live claim, its kind its task's), and every end deletes the attempt's
||| Lease in the statement that writes its AttemptEnd, under the same guards, so Lease holds exactly the claims no end
||| ended and Expired<Kind> walks it by key.
|||
||| `until >= now` and `until < now` are disjoint, so a lapse and an end of one attempt never both pass their guards at
||| one reading; across readings they meet on AttemptEnd's key (Den.Lower.Schema), and the loser's raised key or
||| inclusion is an expected conflict the module names, read back, never a refusal.
module Den.Lower.Programs

import Data.List
import Data.Fin
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Arm
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Request
import Den.Lower.Admit
import Den.Lower.Payload
import Den.Lower.Spawn
import Den.Lower.Requests
import Den.Lower.Reads
import Den.Lower.Due
import Den.Lower.Forms
import Den.Lower.Manifest
import Den.Lower.Endings
import Den.Lower.Standing

%default total

-- Terms ------------------------------------------------------------------------------------------------------------

now : ExprDesc
now = ExprTransactionTime

||| Column `c` of the rule's first atom, over relation `r`.
own : (r : DenRelation) -> (c : DenCol) -> {auto 0 ok : HasCol (Fixed r) c} -> ExprDesc
own r = attrOf (Fixed r) (safeNat 0)

cmp : CompareOp -> ExprDesc -> ExprDesc -> ExprDesc
cmp = ExprCompare

one : a -> NonEmpty a
one x = MkNonEmpty x []

||| The call's task: its root and task bound to the program's parameters.
theTask : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> List (BindingOf s)
theTask = [Bind ColRoot (param PRoot), Bind ColTask (param PTask)]

||| The call's task, then more bindings of the same relation.
withTask : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> List (BindingOf s)
        -> List (BindingOf s)
withTask bs = Bind ColRoot (param PRoot) :: Bind ColTask (param PTask) :: bs

||| The call's attempt.
theAttempt : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask}
          -> {auto 0 a : HasCol s ColAttempt} -> List (BindingOf s)
theAttempt = withTask [Bind ColAttempt (param PAttempt)]

||| The call's attempt, as its holder claimed it: a worker ends only a claim it holds.
heldAttempt : List (BindingOf (Fixed RClaim))
heldAttempt = withTask [Bind ColAttempt (param PAttempt), Bind ColHolder (param PHolder)]

attemptParams : List ParamDesc
attemptParams = [typed sha256 PRoot, typed sha256 PTask, typed sha256 PAttempt]

||| The call's task has no Result.
unresulted : FlowNames -> ExprDesc
unresulted ns = absent ns RResult theTask

||| The row a program writes for the call's task: its root and task, then the rest.
ofTheTask : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> List (OutOf s)
         -> NonEmpty (OutOf s)
ofTheTask cs = MkNonEmpty (Out ColRoot (param PRoot)) (Out ColTask (param PTask) :: cs)

-- Claim -------------------------------------------------------------------------------------------------------------

export
claimProgram : FlowNames -> Awaiting -> Bounding -> UpdateProgramDesc
claimProgram ns awaiting bounding =
  let readyName = word "ready"
      readyLet = MkLetDesc readyName (RelRules (MkNonEmpty firstReady [againReady]))
      readyAtom = MkAtom (SourceLet readyName) []
      elAttempt = ExprAttribute (safeNat 0) (colName ColAttempt)
      elKind = ExprAttribute (safeNat 0) (colName ColKind)
      claimChange = insert ns RClaim (one (into RClaim [readyAtom] []
                      (ofTheTask [Out ColAttempt elAttempt, Out ColHolder (param PHolder), Out ColUntil until])))
      leaseChange = insert ns RLease (one (into RLease [readyAtom] []
                      (ofTheTask [Out ColAttempt elAttempt, Out ColKind elKind, Out ColHolder (param PHolder), Out ColUntil until])))
      holdChanges = case bounding of
        Unbounded => []
        Bounded => [insert ns RHold (one (into RHold
          [ readyAtom
          , atom ns RKindNeeds [Bind ColKind elKind]
          , MkAtom (SourceQuery (ns.relation RFirstFree)
              [MkArgument (colName ColResource) (attrOf (Fixed RKindNeeds) (safeNat 1) ColResource)] []) [] ]
          []
          (ofTheTask [ Out ColAttempt elAttempt, Out ColResource (attrOf (Fixed RKindNeeds) (safeNat 1) ColResource)
                     , Out ColSlot (attrOf (Fixed RFirstFree) (safeNat 2) ColSlot)
                     , Out ColTurn (attrOf (Fixed RFirstFree) (safeNat 2) ColTurn) ])))] in
  MkUpdateProgram (ns.program PClaim) ModeCall
    [typed sha256 PRoot, typed sha256 PTask, typed sha256 PHolder, typed natural PLease]
    (one (MkStratumDesc [readyLet] (MkNonEmpty claimChange (leaseChange :: holdChanges))))
    ([ MkReadBack (claimChannelName RbClaimed) (RelRules (one mine))
     , MkReadBack (claimChannelName RbHeld) (RelRules (one held))
     , MkReadBack (claimChannelName RbResulted) (RelRules (one resulted))
     , MkReadBack (claimChannelName RbDue) (RelRules (MkNonEmpty firstDue [againDue])) ]
     ++ starvedBack)
    (case bounding of { Unbounded => []; Bounded => [expected ns CHoldTurn] }) [] []
  where
    until : ExprDesc
    until = plusMillis now (param PLease)
    -- a kind one of whose resources has no free slot is starved: not claimed, not reported due, reported on `starved`
    unstarved : ExprDesc -> List ExprDesc
    unstarved kind = case bounding of
      Unbounded => []
      Bounded => [absent ns RStarved [Bind ColKind kind]]
    -- a kind using a paused target is not claimed, nor a task of a root whose kind is paused (claims already held run on)
    unpaused : ExprDesc -> List ExprDesc
    unpaused kind = [absent ns RPausedKind [Bind ColKind kind], absent ns RPausedRoot [Bind ColRoot (param PRoot)]]
      -- nor a task whose awaited fact does not exist yet
      ++ (case awaiting of
        Unawaited => []
        Awaits => [absent ns RAwaiting theTask])
      -- nor a task of a kind one of whose resources has no free slot: a claim takes every slot it needs or none
      ++ unstarved kind
    -- stored ReadyFirst / ReadyAgain each hold at most one unclaimed, unresulted row per (root, task); gating
    -- `due <= now` here short-circuits pause/starved/root checks when not yet due and reuses ReadyAgain's (root, task, due) index
    firstReady : RuleDesc
    firstReady = MkRule [atom ns RReadyFirst theTask]
      (cmp CompareLe (own RReadyFirst ColDue) now :: unpaused (own RReadyFirst ColKind))
      (MkNonEmpty (back ColAttempt (firstAttempt (param PRoot) (param PTask)))
        [back ColKind (own RReadyFirst ColKind)])
    againReady : RuleDesc
    againReady = MkRule [atom ns RReadyAgain theTask]
      (cmp CompareLe (own RReadyAgain ColDue) now :: unpaused (own RReadyAgain ColKind))
      (MkNonEmpty (back ColAttempt (own RReadyAgain ColAttempt))
        [back ColKind (own RReadyAgain ColKind)])
    -- Lease holds exactly the unended claims (at most one per task), so claimed/held read-backs are O(1) seeks on Lease
    -- rather than scans of the append-only Claim history anti-joined against AttemptEnd
    mine : RuleDesc
    mine = MkRule [atom ns RLease (withTask [Bind ColHolder (param PHolder)])]
             [cmp CompareGe (own RLease ColUntil) now]
             (MkNonEmpty (back ColAttempt (own RLease ColAttempt)) [back ColUntil (own RLease ColUntil)])
    held : RuleDesc
    held = MkRule [atom ns RLease theTask]
             [cmp CompareNe (own RLease ColHolder) (param PHolder)]
             (MkNonEmpty (back ColAttempt (own RLease ColAttempt)) [back ColUntil (own RLease ColUntil)])
    -- Read-backs run after stratum 0's inserts and stored derived maintenance, so ReadyFirst/ReadyAgain already exclude
    -- any attempt just claimed and hold at most one row per (root, task), never scanning historical Requeue rows
    firstDue : RuleDesc
    firstDue = MkRule [atom ns RReadyFirst theTask] (unstarved (own RReadyFirst ColKind))
                 (one (back ColDue (own RReadyFirst ColDue)))
    againDue : RuleDesc
    againDue = MkRule [atom ns RReadyAgain theTask] (unstarved (own RReadyAgain ColKind))
                 (one (back ColDue (own RReadyAgain ColDue)))
    firstStarved : RuleDesc
    firstStarved = MkRule [atom ns RReadyFirst theTask]
                     [present ns RStarved [Bind ColKind (own RReadyFirst ColKind)]]
                     (one (back ColKind (own RReadyFirst ColKind)))
    againStarved : RuleDesc
    againStarved = MkRule [atom ns RReadyAgain theTask]
                     [present ns RStarved [Bind ColKind (own RReadyAgain ColKind)]]
                     (one (back ColKind (own RReadyAgain ColKind)))
    starvedBack : List ReadBackDesc
    starvedBack = case bounding of
      Unbounded => []
      Bounded => [MkReadBack (claimChannelName RbStarved) (RelRules (MkNonEmpty firstStarved [againStarved]))]
    resulted : RuleDesc
    resulted = MkRule [atom ns RResult theTask] []
                 (MkNonEmpty (back ColAttempt (own RResult ColAttempt)) [back ColOutcome (own RResult ColOutcome)])

-- Ends --------------------------------------------------------------------------------------------------------------

||| `<stem>Ended(root, task, attempt) -> (how)`: the attempt's end, whoever made it, read after a commit through a load
||| (a load reads nothing back) for what the end came to: ended `how`, or the holder's lease passed where none is.
endedQuery : FlowNames -> QueryDesc
endedQuery ns = MkQuery (ns.relation REnded) Many [typed sha256 PRoot, typed sha256 PTask, typed sha256 PAttempt]
  (RelRules (one (MkRule [atom ns RAttemptEnd theAttempt] [] (one (MkProjected (colName ColHow) (HeadTerm (own RAttemptEnd ColHow)))))))
  [] [] PremiseNone

||| What every end reads back: the attempt's end, whoever made it (its `at` is now when this call made it).
||| A holder's end whose lease had passed reads back its claim's `until`: the end wrote nothing (its guards were false).
leaseLostBack : FlowNames -> ReadBackDesc
leaseLostBack ns = MkReadBack leaseLostChannel (RelRules (one (MkRule [atom ns RClaim heldAttempt] [cmp CompareLt (own RClaim ColUntil) now]
  (one (back ColUntil (own RClaim ColUntil))))))

endedBack : FlowNames -> ReadBackDesc
endedBack ns = MkReadBack endedChannel (RelRules (one (MkRule [atom ns RAttemptEnd theAttempt] []
  (MkNonEmpty (back ColHow (own RAttemptEnd ColHow)) [back ColAt (own RAttemptEnd ColAt)]))))

||| What a holder's end reads back: the attempt's end, whoever made it, and its own lost lease.
holderBacks : FlowNames -> List ReadBackDesc
holderBacks ns = [endedBack ns, leaseLostBack ns]

||| Which claim an end is written for: the holder's own (commit, fail, requeue: the lease is its holder's, so a worker
||| ends only a claim it holds), or the attempt's whoever holds it (a lapse, once its lease has passed).
data Ender = ByHolder | ByAnyone

claimOf : Ender -> List (BindingOf (Fixed RClaim))
claimOf ByHolder = heldAttempt
claimOf ByAnyone = theAttempt

paramsOf : Ender -> List ParamDesc
paramsOf ByHolder = attemptParams ++ [typed sha256 PHolder]
paramsOf ByAnyone = attemptParams

||| Which tasks an end may end: any task of its flow, or only one of these kinds. A guard is a kind set, never an
||| expression: every rule it guards reads the task's own row as its atom 1 (`kindAtoms`) and compares its kind there
||| (`kindSelection`), so no guard names an atom its rule does not hold.
data KindGuard = AnyKind | OfKinds (NonEmpty Name)

||| A guarded rule's atoms after its claim (atom 0): the task's own row, atom 1, one key seek.
kindAtoms : FlowNames -> KindGuard -> List AtomDesc
kindAtoms _ AnyKind = []
kindAtoms ns (OfKinds _) = [atom ns RTask theTask]

||| The kind test over a kind expression `col`: an equality per kind, a disjunction of several.
kindSelectionOn : FlowNames -> ExprDesc -> KindGuard -> List ExprDesc
kindSelectionOn _ _ AnyKind = []
kindSelectionOn ns col (OfKinds (MkNonEmpty k ks)) = case ks of
    [] => [isKind k]
    _ => [ExprOr (MkNonEmpty (isKind k) (map isKind ks))]
  where
    isKind : Name -> ExprDesc
    isKind n = ExprCompare CompareEq col (kindValue ns TaskKinds n)

||| The kind test over atom 1 (the task's row): an equality per kind, a disjunction of several (N-KEYS' one key seek).
kindSelection : FlowNames -> KindGuard -> List ExprDesc
kindSelection ns = kindSelectionOn ns (attrOf (Fixed RTask) (safeNat 1) ColKind)

||| The attempt's live lease binding, matching `claimOf` over RLease (which holds the claim's holder, until and task kind).
leaseOf : Ender -> List (BindingOf (Fixed RLease))
leaseOf ByHolder = withTask [Bind ColAttempt (param PAttempt), Bind ColHolder (param PHolder)]
leaseOf ByAnyone = theAttempt

liveName : Name
liveName = word "live"

liveAtom : AtomDesc
liveAtom = MkAtom (SourceLet liveName) []

liveKind : ExprDesc
liveKind = ExprAttribute (safeNat 0) (colName ColKind)

holds, passed : ExprDesc
holds = cmp CompareGe (own RClaim ColUntil) now
passed = cmp CompareLt (own RClaim ColUntil) now

holdsLease, passedLease : ExprDesc
holdsLease = cmp CompareGe (own RLease ColUntil) now
passedLease = cmp CompareLt (own RLease ColUntil) now

||| A ModeCall end program's stratum let (`live`): evaluates the live-lease check once by full primary key on
||| RLease (root, task, attempt) — carrying `kind` directly without joining RTask or scanning append-only RClaim — so
||| every change in the stratum reads `SourceLet live` instead of re-probing Claim, Task, AttemptEnd and Result per
||| target relation.
liveLet : FlowNames -> Ender -> ExprDesc -> KindGuard -> List ExprDesc -> LetDesc
liveLet ns e leaseCond g extra = MkLetDesc liveName (RelRules (one (MkRule
  [atom ns RLease (leaseOf e)]
  ([leaseCond, absent ns RAttemptEnd theAttempt, unresulted ns] ++ extra ++ kindSelectionOn ns (own RLease ColKind) g)
  (one (back ColKind (own RLease ColKind))))))

||| The end row: this attempt, ended `how`, guarded by `lease`, the attempt's own absence of an end and its kind guard. A
||| claim with no end belongs to an unresulted task (a Result's attempt is ended, and a later claim follows a requeueing
||| end), so the row reads no relation a sibling change writes.
endRule : FlowNames -> Ender -> ExprDesc -> ExprDesc -> KindGuard -> RuleOf (Fixed RAttemptEnd)
endRule ns e lease how g = into RAttemptEnd (atom ns RClaim (claimOf e) :: kindAtoms ns g)
  ([lease, absent ns RAttemptEnd theAttempt] ++ kindSelection ns g)
  (ofTheTask [Out ColAttempt (param PAttempt), Out ColHow how])

||| The end row reading the stratum's `live` let.
endRuleLive : FlowNames -> ExprDesc -> KindGuard -> RuleOf (Fixed RAttemptEnd)
endRuleLive ns how g = into RAttemptEnd [liveAtom] (kindSelectionOn ns liveKind g)
  (ofTheTask [Out ColAttempt (param PAttempt), Out ColHow how])

||| The end of the attempt's lease: its Lease row deleted under the end's own guards (the claim `e` names, `lease`, the
||| attempt's absence of an end, the kind guard), so it leaves exactly when the attempt's AttemptEnd is written.
leaseEnd : FlowNames -> Ender -> ExprDesc -> KindGuard -> ChangeDesc
leaseEnd ns e lease g = oneBranch ChangeDelete (ns.relation RLease)
  (TuplesExpr (RelRules (one (ruleDesc (into RLease (atom ns RClaim (claimOf e) :: kindAtoms ns g)
    ([lease, absent ns RAttemptEnd theAttempt] ++ kindSelection ns g) (ofTheTask [Out ColAttempt (param PAttempt)])))))) []

||| The lease delete reading the stratum's `live` let.
leaseEndLive : FlowNames -> ChangeDesc
leaseEndLive ns = oneBranch ChangeDelete (ns.relation RLease)
  (TuplesExpr (RelRules (one (ruleDesc (into RLease [liveAtom] [] (ofTheTask [Out ColAttempt (param PAttempt)])))))) []

||| Whether a result may end an exclusive root: its kind is no exclusive root's finish (it releases nothing), or may be
||| one's (the result releases the root's seat turn, in its own statement).
data Releasing = Holds | Releases

||| A result of a kind among `kinds` releases a seat if one of them is an exclusive root's finish.
releasingOf : Flow -> List Name -> Releasing
releasingOf f kinds = if any seatedFinish (neToList (rootsOf f.sigs)) then Releases else Holds
  where
    seatedFinish : RootKind -> Bool
    seatedFinish r = case r.exclusive of
      NotExclusive => False
      ExclusiveBy _ _ => elem r.finish.kind kinds

||| The release of the root's seat turn by its finish's result: the claim (atom 0), the task (atom 1, its kind guarded as
||| the result's), the root's own group whose finish is this task (atom 2: so only a root's finish releases), the root's
||| seat (atom 3: so only an exclusive root's); next = turn + 1. Guarded as the Result is, so it is written exactly when
||| the Result is.
releaseChange : FlowNames -> KindGuard -> ChangeDesc
releaseChange ns g =
  let seat : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RSeat) c} -> ExprDesc
      seat c = attrOf (Fixed RSeat) (safeNat 3) c in
  insert ns RSeatRelease (one (into RSeatRelease
    [ atom ns RClaim heldAttempt, atom ns RTask theTask
    , atom ns RGroup [Bind ColRoot (param PRoot), Bind ColGroup (param PRoot), Bind ColFinish (param PTask)]
    , atom ns RSeat [Bind ColRoot (param PRoot)] ]
    ([holds, absent ns RAttemptEnd theAttempt, unresulted ns] ++ kindSelection ns g)
    (MkNonEmpty (Out ColKind (seat ColKind)) [Out ColSeat (seat ColSeat), Out ColTurn (seat ColTurn), Out ColNext (turnAfter (seat ColTurn))])))

||| The release of the root's seat turn reading the stratum's `live` let.
releaseChangeLive : FlowNames -> ChangeDesc
releaseChangeLive ns =
  let seat : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RSeat) c} -> ExprDesc
      seat c = attrOf (Fixed RSeat) (safeNat 2) c in
  insert ns RSeatRelease (one (into RSeatRelease
    [ liveAtom
    , atom ns RGroup [Bind ColRoot (param PRoot), Bind ColGroup (param PRoot), Bind ColFinish (param PTask)]
    , atom ns RSeat [Bind ColRoot (param PRoot)] ]
    []
    (MkNonEmpty (Out ColKind (seat ColKind)) [Out ColSeat (seat ColSeat), Out ColTurn (seat ColTurn), Out ColNext (turnAfter (seat ColTurn))])))

||| The release of every resource slot the ended attempt holds, written by the statement that ends it, under the end's
||| own guards (the claim `e` names, `lease`, the attempt's absence of an end, the kind guard): each Hold of the attempt
||| its HoldRelease, next = turn + 1. None where the flow bounds no resource.
holdReleases : FlowNames -> Bounding -> Ender -> ExprDesc -> KindGuard -> List ChangeDesc
holdReleases _ Unbounded _ _ _ = []
holdReleases ns Bounded e lease g =
  let held = atom ns RClaim (claimOf e) :: kindAtoms ns g
      at = case g of { AnyKind => safeNat 1; OfKinds _ => safeNat 2 }
      hold : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RHold) c} -> ExprDesc
      hold c = attrOf (Fixed RHold) at c in
  [insert ns RHoldRelease (one (into RHoldRelease (held ++ [atom ns RHold theAttempt])
    ([lease, absent ns RAttemptEnd theAttempt] ++ kindSelection ns g)
    (MkNonEmpty (Out ColResource (hold ColResource)) [Out ColSlot (hold ColSlot), Out ColTurn (hold ColTurn), Out ColNext (turnAfter (hold ColTurn))])))]

||| The release of every resource slot the ended attempt holds, reading the stratum's `live` let.
holdReleasesLive : FlowNames -> Bounding -> List ChangeDesc
holdReleasesLive _ Unbounded = []
holdReleasesLive ns Bounded =
  let hold : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RHold) c} -> ExprDesc
      hold c = attrOf (Fixed RHold) (safeNat 1) c in
  [insert ns RHoldRelease (one (into RHoldRelease [liveAtom, atom ns RHold theAttempt] []
    (MkNonEmpty (Out ColResource (hold ColResource)) [Out ColSlot (hold ColSlot), Out ColTurn (hold ColTurn), Out ColNext (turnAfter (hold ColTurn))])))]

||| A result's end: AttemptEnd(outcome) and Result(outcome) under the holder's lease, and the seat's release where it may
||| end an exclusive root. The Result is guarded by its own absence alone (the root's lock serializes its ends).
||| Whether a result may end a live root of a watched flow (Schema.Watching): the flow's value and the kinds that finish
||| its roots, or nothing to close (an unwatched flow keeps no <P>Open).
data Closing = Closes ExprDesc (List Name) | Stays

closingOf : Watching -> FlowNames -> Flow -> Closing
closingOf Unwatched _ _ = Stays
closingOf Watched ns f = Closes (flowValue ns f.stem) (map (\r => r.finish.kind) (neToList (rootsOf f.sigs)))

||| The delete of the live root a result of kinds `ending` ends, where one of them finishes a root: its <P>Open row at
||| (flow, root), read as the release of a seat is, over the claim (atom 0), the task (atom 1, its kind guarded as the
||| result's) and the root's own group whose finish is this task (atom 2: so only a root's finish deletes), under the
||| result's own guards, so it is written exactly when the Result is.
openEnds : FlowNames -> Closing -> AtomDesc -> ExprDesc -> KindGuard -> (ending : List Name) -> List ChangeDesc
openEnds _ Stays _ _ _ _ = []
openEnds ns (Closes fv finishes) claim lease g ending =
  if any (\k => elem k finishes) ending
    then [oneBranch ChangeDelete (ns.relation ROpen) (TuplesExpr (RelRules (one (ruleDesc (into ROpen
            [ claim, atom ns RTask theTask
            , atom ns RGroup [Bind ColRoot (param PRoot), Bind ColGroup (param PRoot), Bind ColFinish (param PTask)] ]
            ([lease, absent ns RAttemptEnd theAttempt, unresulted ns] ++ kindSelection ns g)
            (MkNonEmpty (Out ColRoot (param PRoot)) [Out ColFlow fv])))))) []]
    else []

||| The delete of the live root a result of kinds `ending` ends, reading the stratum's `live` let.
openEndsLive : FlowNames -> Closing -> KindGuard -> (ending : List Name) -> List ChangeDesc
openEndsLive _ Stays _ _ = []
openEndsLive ns (Closes fv finishes) g ending =
  if any (\k => elem k finishes) ending
    then [oneBranch ChangeDelete (ns.relation ROpen) (TuplesExpr (RelRules (one (ruleDesc (into ROpen
            [ liveAtom
            , atom ns RGroup [Bind ColRoot (param PRoot), Bind ColGroup (param PRoot), Bind ColFinish (param PTask)] ]
            (kindSelectionOn ns liveKind g)
            (MkNonEmpty (Out ColRoot (param PRoot)) [Out ColFlow fv])))))) []]
    else []

resultChanges : FlowNames -> Bounding -> Closing -> (ending : List Name) -> KindGuard -> Releasing -> OutcomeHow -> NonEmpty ChangeDesc
resultChanges ns b cl ending g rel h =
  let outcome = ExprLiteral (howValue ns (Resulted h))
      result = into RResult [atom ns RClaim heldAttempt, atom ns RTask theTask] ([holds, absent ns RAttemptEnd theAttempt, unresulted ns] ++ kindSelection ns g)
                 (ofTheTask [Out ColAttempt (param PAttempt), Out ColOutcome outcome, Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind)]) in
  MkNonEmpty (insert ns RAttemptEnd (one (endRule ns ByHolder holds outcome g)))
    (leaseEnd ns ByHolder holds g :: insert ns RResult (one result) :: release rel ++ holdReleases ns b ByHolder holds g
       ++ openEnds ns cl (atom ns RClaim heldAttempt) holds g ending)
  where
    release : Releasing -> List ChangeDesc
    release Holds = []
    release Releases = [releaseChange ns g]

resultChangesLive : FlowNames -> Bounding -> Closing -> (ending : List Name) -> Releasing -> OutcomeHow -> NonEmpty ChangeDesc
resultChangesLive ns b cl ending rel h =
  let outcome = ExprLiteral (howValue ns (Resulted h))
      result = into RResult [liveAtom] []
                 (ofTheTask [Out ColAttempt (param PAttempt), Out ColOutcome outcome, Out ColKind liveKind]) in
  MkNonEmpty (insert ns RAttemptEnd (one (endRuleLive ns outcome AnyKind)))
    (leaseEndLive ns :: insert ns RResult (one result) :: release rel ++ holdReleasesLive ns b
       ++ openEndsLive ns cl AnyKind ending)
  where
    release : Releasing -> List ChangeDesc
    release Holds = []
    release Releases = [releaseChangeLive ns]

||| The flow's untyped failure, `<stem>FailAttempt`, of the kinds that never fail with a value alone (the task's kind
||| one of them: a kind that fails with a value fails through its own typed end, never without its value). None when
||| every kind fails with a value.
failProgram : FlowNames -> Closing -> Flow -> List UpdateProgramDesc
failProgram ns cl f = case filter untyped (failureKinds f) of
    [] => []
    (k :: ks) =>
      let ending = map fst (k :: ks)
          g = OfKinds (MkNonEmpty (fst k) (map fst ks)) in
      [MkUpdateProgram (ns.program PFail) ModeCall (paramsOf ByHolder)
        (one (MkStratumDesc [liveLet ns ByHolder holdsLease g []]
          (resultChangesLive ns (boundingOf f) cl ending (releasingOf f ending) Failed_)))
        (holderBacks ns) [] [] []]
  where
    untyped : (Name, Failure) -> Bool
    untyped (_, NeverFails) = True
    untyped (_, FailsWith _) = False

||| The `n` indices from `k`.
rangeFrom : Nat -> Nat -> List Nat
rangeFrom _ Z = []
rangeFrom k (S n) = k :: rangeFrom (S k) n

-- A kind's commit ---------------------------------------------------------------------------------------------------

||| A leaf of an edge's bind over a commit: the source's input (its Input row, atom `inAt`) or its output (the commit's
||| own parameter of that name).
edgeLeaf : SafeNat -> Leaf True NoElement -> ExprDesc
edgeLeaf inAt (FromInput n) = ExprAttribute inAt n
edgeLeaf _ (FromOutput n) = ExprParam n

||| A leaf of a by-arm spawn's bind: as an edge's, or an attribute the matched arm carries (the commit's parameter
||| `param` names for it: the arm's fields are parameters of the arm's own commit, each qualified by its field).
armLeaf : (param : Name -> Name) -> SafeNat -> Leaf True ArmElement -> ExprDesc
armLeaf _ inAt (FromInput n) = ExprAttribute inAt n
armLeaf _ _ (FromOutput n) = ExprParam n
armLeaf param _ (FromArmAttribute n) = ExprParam (param n)

||| An arm attribute's parameter of its end's commit: its tagged field's name, then the attribute's capitalised
||| (`current` and `expiresAt`: `currentExpiresAt`), so two tagged fields whose arms share an attribute's name give the
||| end two parameters, never one name twice.
armParamName : Name -> Name -> Lookup Name
armParamName fld a = case mkName (fld.text ++ capitalised a) of
    IsName n => Found n
    EmptyName => Missing

||| An end's arm attributes, each with its tagged field and its parameter.
ArmParam : Type
ArmParam = (Name, AttributeDesc, Name)

||| A leaf of an each-spawn's bind over a value element (the sequence's row, atom `elAt`, its `value`).
valueLeaf : SafeNat -> SafeNat -> Leaf True ValueElement -> ExprDesc
valueLeaf inAt _ (FromInput n) = ExprAttribute inAt n
valueLeaf _ _ (FromOutput n) = ExprParam n
valueLeaf _ elAt FromElement = attrOf (Composed SSeqValueParam) elAt ColValue

||| A leaf of an each-spawn's bind over a tuple element (the sequence's row, atom `elAt`, its attributes).
tupleLeaf : SafeNat -> SafeNat -> Leaf True TupleElement -> ExprDesc
tupleLeaf inAt _ (FromInput n) = ExprAttribute inAt n
tupleLeaf _ _ (FromOutput n) = ExprParam n
tupleLeaf _ elAt (FromElementAttribute n) = ExprAttribute elAt n

||| A leaf of an edge's bind as what it binds: a sequence field of the source's input (`input`) or output (`output`)
||| binds its rows whole; any other leaf its term (`term`).
seqLeaf : (input, output : Name -> Lookup SeqSource) -> (Leaf True e -> ExprDesc) -> Leaf True e -> Outcome Bound
seqLeaf input _ term l@(FromInput n) = Done (case input n of { Found s => BindRows s; Missing => BindTerm (term l) })
seqLeaf _ output term l@(FromOutput n) = Done (case output n of { Found s => BindRows s; Missing => BindTerm (term l) })
seqLeaf _ _ term l = Done (BindTerm (term l))

||| A spawned task: named by its parent task, the edge and the spawn's position, so a commit replayed spawns nothing new.
childId : Name -> Nat -> List ExprDesc -> ExprDesc
childId edge i extra = ExprCompute FnFramedSha256
  ([param PTask, ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) edge.text), literalNatural i] ++ extra)

||| One end of kind `k`: the arm it writes of each tagged field of its value, in field order (none for a value of no
||| tagged field).
CommitArms : Type
CommitArms = List (OutputTag, OutputArm)

||| Every end a value of tagged fields `ts` has: one an arm of each, in field order (the one end of no arm for none).
armCombos : List OutputTag -> List CommitArms
armCombos [] = [[]]
armCombos (t :: ts) = concatMap (\a => map ((t, a) ::) (armCombos ts)) (neToList t.arms)

endHow : End -> OutcomeHow
endHow Commits = Done_
endHow Fails = Failed_

||| Which vocabulary names a lowered update program's expected conflicts: den's closed `DenArm`, or the author's names
||| carried from a commit-through update program's `expected`.
data ProgramArms = DenArms | AppArms

||| The end of kind `k` (of arm `arm`), `<stem><Commit|Fail><k>[<Tag>](root, task, attempt, holder, v1..vn[, a1..am])`:
||| AttemptEnd and Result under the holder's lease, its value row (each field its parameter, the tag this arm's), the
||| arm's row when the arm carries fields, and, for a done end, each edge leaving the kind (a task kind's, or a group's at
||| its finish): every EdgeOne spawn and every spawn of the matching arm of a by-arm edge, through Den.Lower.Spawn in
||| the source's group (a task's own; a group's parent), bound from the source's input, output and arm. When a commit
||| through an app update program maps any expected conflict arm to `done`, also lowers the den-only fallback program
||| `<stem>Done<k>[<Tag>]` (den's own done end, without the app's rows).
commitProgram : JsonPath -> FlowNames -> Closing -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> End -> Lookup TaskOutput
             -> KindIx f.sigs -> CommitArms -> Outcome (List (ProgramArms, UpdateProgramDesc))
commitProgram at ns cl f app inputs end output ix arms =
  unlowered `andThen` \through =>
  mintComposed at f.stem f.sigs (EndProgram ix end (map (armTag . snd) arms)) `andThen` \name =>
  gatherAll armParamsOf arms `andThen` \armPss =>
  let armPs = concat armPss
      outFields = lookupElim [] (.fields) output
      (mode, appParams, appEarlier, appChanges, appReads, appExpected, appConflicts) = through
      edges = case end of
        Commits => kindEdges f ix
        Fails => []
      bodyFor : ProgramMode -> Outcome (List LetDesc, NonEmpty ChangeDesc)
      bodyFor ModeCall =
        let rows = lookupElim [] (outputChanges armPs liveAtom []) output ++ map (seqChange liveAtom []) (lookupElim [] (.sequences) output)
            (atoms, group) = locusOf liveAtom
            site = MkSite atoms [] (param PRoot) in
        gatherAll (edgeRows armPs site group) edges `andThen` \spawned =>
        let MkNonEmpty c cs = resultChangesLive ns (boundingOf f) cl [k] (releasingOf f [k]) (endHow end) in
        Done ([liveLet ns ByHolder holdsLease AnyKind []], MkNonEmpty c (cs ++ rows ++ changesOf (concat spawned)))
      bodyFor ModeLoad =
        let claim = atom ns RClaim heldAttempt
            guards = [holds, absent ns RAttemptEnd theAttempt, unresulted ns]
            rows = lookupElim [] (outputChanges armPs claim guards) output ++ map (seqChange claim guards) (lookupElim [] (.sequences) output)
            (atoms, group) = locusOf claim
            site = MkSite atoms guards (param PRoot) in
        gatherAll (edgeRows armPs site group) edges `andThen` \spawned =>
        let MkNonEmpty c cs = resultChanges ns (boundingOf f) cl [k] AnyKind (releasingOf f [k]) (endHow end) in
        Done ([], MkNonEmpty c (cs ++ rows ++ changesOf (concat spawned))) in
  bodyFor mode `andThen` \(primLets, baseChanges@(MkNonEmpty c cs)) =>
  let seqs = lookupElim [] (.sequences) output
      seqParams = map (\q => MkParam q.field (ParamRelation (MkNonEmpty (MkAttribute (colName ColPosition) natural)
                    (MkAttribute (colName ColPrior) natural :: neToList q.elements)))) seqs
      baseParams = paramsOf ByHolder ++ map (\fd => MkParam fd.name (ParamScalar fd.type)) outFields
                     ++ map (\(_, fd, q) => MkParam q (ParamScalar fd.type)) armPs ++ seqParams
      -- the program's strata: stratum 0 holds the call's one `live` let (in scope for every later stratum, den's final
      -- stratum and any request-pending marker appended after it); the app's earlier strata run in order, then den's own
      -- facts join the app's last stratum
      strata = case appEarlier of
        [] => one (MkStratumDesc primLets (MkNonEmpty c (cs ++ appChanges)))
        (MkStratumDesc _ cs0 :: ss) =>
          MkNonEmpty (MkStratumDesc primLets cs0) (ss ++ [MkStratumDesc [] (MkNonEmpty c (cs ++ appChanges))])
      -- a commit through a load is a load (its relations staged by COPY), which reads nothing back: its end is read after
      -- it by the flow's Ended query
      primary = MkUpdateProgram name mode
        (baseParams ++ appParams)
        strata
        (case mode of { ModeCall => holderBacks ns ++ appReads; ModeLoad => [] })
        appExpected [] []
      primaryArms = case appExpected of
        [] => DenArms
        (_ :: _) => AppArms in
  if any (\x => case x.end of { ConflictDone => True; ConflictFailed => False }) appConflicts
    then mintComposed at f.stem f.sigs (DoneOnlyProgram ix (map (armTag . snd) arms)) `andThen` \doneName =>
      (case mode of
        ModeCall => Done (primLets, baseChanges)
        ModeLoad => bodyFor ModeCall) `andThen` \(doneLets, doneChanges) =>
      let doneOnly = MkUpdateProgram doneName ModeCall baseParams (one (MkStratumDesc doneLets doneChanges)) (holderBacks ns) [] [] [] in
      Done [(primaryArms, primary), (DenArms, doneOnly)]
    else Done [(primaryArms, primary)]
  where
    k : Name
    k = kindName f.sigs ix

    armParamsOf : (OutputTag, OutputArm) -> Outcome (List ArmParam)
    armParamsOf (t, a) = gatherAll (\fd => case armParamName t.field fd.name of
        Found q => Done (t.field, fd, q)
        Missing => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))) (armFields a)

    -- the parameter of field `fld`'s arm attribute `n`
    armParamOf : List ArmParam -> Name -> Name -> Name
    armParamOf ps fld n = case findFirst (\(f', fd, _) => f' == fld && fd.name == n) ps of
      Found (_, _, q) => q
      Missing => n

  where
    refuseAt : Unimplemented -> Outcome b
    refuseAt what = Refused (one (MkRefusal (InDescription at) (NotImplemented what)))

    -- Whether a change of a program in `mode` reads the call's stratum-0 `live` let for its guard: every change of a
    -- call program (every stratum, every branch) reads that one let, so a commit probes the lease once regardless of
    -- stratum or branch count. A load program holds no `live` let and reads the claim in each rule.
    readsLive : ProgramMode -> Bool
    readsLive ModeCall = True
    readsLive ModeLoad = False

    -- An app change of the end's commit, guarded as den's own rows are, whatever it does to its relation (an insert,
    -- a put, a delete) and however many branches it has: every rule of every branch is guarded, by the call's
    -- stratum-0 `live` let where `readsLive mode` holds, else by the holder's claim at the call's attempt, its lease
    -- holding, the attempt not ended, the task not resulted. So a commit whose lease was lost writes none of the app's
    -- rows either. A branch of the call's rows (a relation parameter) becomes one rule over them; a branch of another
    -- form, which no claim can guard, is refused by name. Every rule gains the same guard, so two branches the engine
    -- proves disjoint as the app wrote them it proves disjoint guarded.
    guardApp : ProgramMode -> Name -> List ParamDesc -> ChangeDesc -> Outcome ChangeDesc
    guardApp mode u ps (MkChange op (TargetRelation rel) branches) =
      gatherNE guardBranch branches `andThen` \bs => Done (MkChange op (TargetRelation rel) bs)
      where
        guardRule : RuleDesc -> Outcome RuleDesc
        guardRule (MkRule as sel proj) = if readsLive mode
          then Done (MkRule (as ++ [liveAtom]) sel proj)
          else case mkSafeNat (length as) of
            IsSafeNat i => Done (MkRule (as ++ [atom ns RClaim heldAttempt])
              (sel ++ [ cmp CompareGe (attrOf (Fixed RClaim) i ColUntil) now, absent ns RAttemptEnd theAttempt, unresulted ns ])
              proj)
            TooLarge => Internal (MkIce InDenLower (Unadmitted (AdmittedRange (SubjectNode at))))

        -- A rule whose every head is a count or an aggregate is one ungrouped aggregation, which yields its row over
        -- no rows: the guard, empty where the lease was lost, would not stop its write, so it is refused by name.
        grouped : RuleDesc -> Outcome RuleDesc
        grouped r@(MkRule _ _ proj) = if any termHead (neToList proj) then Done r else refuseAt (DenCommitChangeUnguarded k u rel)
          where
            termHead : ProjectedDesc -> Bool
            termHead (MkProjected _ (HeadTerm _)) = True
            termHead (MkProjected _ _) = False

        guardBranch : BranchDesc -> Outcome BranchDesc
        guardBranch (MkBranchDesc (TuplesExpr (RelRules rs)) gs) =
          gatherNE (\r => grouped r `andThen` guardRule) rs `andThen` \rs' => Done (MkBranchDesc (TuplesExpr (RelRules rs')) gs)
        guardBranch (MkBranchDesc (TuplesParam q) gs) = case findFirst (\p => p.name == q) ps of
          Found (MkParam _ (ParamRelation h)) =>
            guardRule (MkRule [MkAtom (SourceRelationParam q) []] []
              (neMap (\a => MkProjected a.name (HeadTerm (ExprAttribute (safeNat 0) a.name))) h)) `andThen` \r =>
            Done (MkBranchDesc (TuplesExpr (RelRules (one r))) gs)
          _ => refuseAt (DenCommitChangeReadsNoParameter k u rel q)
        guardBranch (MkBranchDesc _ _) = refuseAt (DenCommitChangeUnguarded k u rel)
    -- the layer's request targets are resolved to their relations before any flow lowers (Den.Lower.Requests)
    guardApp _ _ _ (MkChange _ _ _) = Internal (MkIce InDenLower (Missed (LookupKind DeclFlow)))

    -- a clock binding: its scalar parameter of the program, and the database clock it reads instead (the call's
    -- transaction time, as an epoch count at the binding's resolution)
    clockOf : Name -> List ParamDesc -> ClockEntry -> Outcome (Name, ExprDesc)
    clockOf u ps c = case findFirst (\q => q.name == c.param) ps of
      Found (MkParam _ (ParamScalar _)) =>
        Done (c.param, ExprCompute (FnEpoch (case c.resolution of { Millis => ResolutionMillis; Micros => ResolutionMicros })) [ExprTransactionTime])
      _ => Refused (one (denRefusal at f.stem (ClockOfNoParameter k u c.param)))

    -- the walk reading each clock-bound parameter as its clock, every other node as it stands
    clockWalk : List (Name, ExprDesc) -> Walk
    clockWalk clocks = MkWalk Done leaf Done
      where
        leaf : ExprDesc -> Outcome ExprDesc
        leaf e@(ExprParam n) = case findFirst (\(m, _) => m == n) clocks of
          Found (_, x) => Done x
          Missing => Done e
        leaf e = Done e

    -- A program's strata as those before its last, and its last.
    lastOf : StratumDesc -> List StratumDesc -> (List StratumDesc, StratumDesc)
    lastOf s [] = ([], s)
    lastOf s (t :: ts) = let (before, l) = lastOf t ts in (s :: before, l)

    -- What a kind's done end writes beside den's facts, through the app's update program of the flow's writer in the
    -- same call: that program's parameters, its strata before the last, its last stratum's changes (den's own facts
    -- are written with them, after every earlier stratum has read the attempt still live), its read-backs and expected
    -- conflicts, joined to the end's (Commits only: a failure writes nothing of the app's), with every expected
    -- conflict arm of the program mapped in `conflicts` and no stray arm mapped. Every change of every stratum is
    -- guarded (`guardApp`), reading the call's single stratum-0 `live` let in ModeCall (or the claim per rule in
    -- ModeLoad). A program of lets is refused by name.
    unlowered : Outcome (ProgramMode, List ParamDesc, List StratumDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc, List CommitConflict)
    unlowered =
      let refuse' = \what => the (Outcome (ProgramMode, List ParamDesc, List StratumDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc, List CommitConflict))
                                (Refused (one (MkRefusal (InDescription at) (NotImplemented what)))) in
      case kindCommit f.sigs ix of
        CommitsNothing => Done (ModeCall, [], [], [], [], [], [])
        Through u clock conflicts => case end of
          Fails => Done (ModeCall, [], [], [], [], [], [])
          Commits => case findFirst (\p => p.name == u) app of
            Missing => Refused (one (MkRefusal (InDescription at) (UnknownDeclaration DeclUpdateProgram u.text NoNearest)))
            Found p =>
              let missing = nub (map (.arm) (filter (\e => not (any (\c => c.arm == e.arm) conflicts)) p.expected))
                  unknown = filter (\c => not (any (\e => e.arm == c.arm) p.expected)) conflicts
                  typedFails = case kindFailure f.sigs ix of
                    NeverFails => []
                    FailsWith _ => filter (\c => case c.end of { ConflictFailed => True; ConflictDone => False }) conflicts
                  conflictRefusals = map (\a => denRefusal at f.stem (CommitConflictMissing k u a)) missing
                                  ++ map (\c => denRefusal at f.stem (CommitConflictUnknown k u c.arm)) unknown
                                  ++ map (\c => MkRefusal (InDescription at) (NotImplemented (DenCommitConflictTypedFail k u c.arm))) typedFails in
              case conflictRefusals of
                (r :: rs) => Refused (MkNonEmpty r rs)
                [] =>
                  -- each clock binding a scalar parameter of the program, read as the call's database clock instead
                  gatherAll (clockOf u p.params) clock `andThen` \clocks =>
                  let params = filter (\q => not (any (\(n, _) => n == q.name) clocks)) p.params
                      mine = map paramName [PRoot, PTask, PAttempt, PHolder] ++ map (.name) (lookupElim [] (.fields) output)
                               ++ concatMap (\(t, a) => concatMap (\fd => lookupElim [] (\q => [q]) (armParamName t.field fd.name)) (armFields a)) arms
                               ++ map (.field) (lookupElim [] (.sequences) output)
                      guarded = \c => guardApp p.mode u params c `andThen` rq_change (clockWalk clocks)
                      MkNonEmpty s0 ss = p.strata
                      (before, MkStratumDesc _ lastChanges) = lastOf s0 ss
                      earlier = \s => gatherNE guarded s.changes `andThen` \cs =>
                        Done (MkStratumDesc [] cs) in
                  case filter (\q => any (\m => caseless m.text == caseless q.name.text) mine) params of
                    (q :: _) => refuse' (DenCommitParameterOfEnd k u q.name)
                    [] => if any (\s => not (isNil s.lets)) (s0 :: ss)
                      then refuse' (DenCommitLets k u)
                      else both (gatherAll earlier before) (gatherAll guarded (neToList lastChanges)) `andThen` \(strata, cs) =>
                        Done (p.mode, params, strata, cs, p.reads, p.expected, conflicts)

    inputAtomOf : NodeIx f.sigs -> ExprDesc -> List AtomDesc
    inputAtomOf n key = map (\i => inputAtom i (param PRoot) key) (heldInput (inputAt inputs n))

    -- A sequence of the input rows `ins` hold, by name, over the owner at its key column `keyCol` = `key`.
    seqIn : List TaskInput -> Name -> ExprDesc -> Name -> Lookup SeqSource
    seqIn ins keyCol key n = case findFirst (\q => q.field == n) (concatMap (.sequences) ins) of
      Found q => Found (MkSeqSource (SourceRelation q.relation) [MkBinding (colName ColRoot) (param PRoot), MkBinding keyCol key])
      Missing => Missing

    -- The source's input sequences: a task's own, a group's by its Group row (atom 1); a root's finish has no edge.
    inSeq : Name -> Lookup SeqSource
    inSeq = case ix of
      TaskKindIx i => seqIn (heldInput (inputAt inputs (TaskIx i))) (colName ColTask) (param PTask)
      GroupFinishIx j => seqIn (heldInput (inputAt inputs (GroupIx j))) (colName ColGroup) (attrOf (Fixed RGroup) (safeNat 1) ColGroup)
      RootFinishIx _ => const Missing

    -- The end's output sequences: its relation parameters of those names.
    outSeq : Name -> Lookup SeqSource
    outSeq n = case findFirst (\q => q.field == n) (lookupElim [] (.sequences) output) of
      Found _ => Found (MkSeqSource (SourceRelationParam n) [])
      Missing => Missing

    -- The end's atoms (the claim at 0, then where the kind lives at 1, then its input at 2) and the group its edges
    -- spawn in: a task kind's group is its Member's; a group's finish reads the group's Group row by its finish task,
    -- its edges spawning in the group's parent; a root's finish has no edge.
    locusOf : AtomDesc -> (List AtomDesc, ExprDesc)
    locusOf claim = case ix of
      TaskKindIx i => ( [claim, atom ns RMember theTask] ++ inputAtomOf (TaskIx i) (param PTask), attrOf (Fixed RMember) (safeNat 1) ColGroup )
      GroupFinishIx j => ( [claim, atom ns RGroup [Bind ColRoot (param PRoot), Bind ColFinish (param PTask)]]
                             ++ inputAtomOf (GroupIx j) (attrOf (Fixed RGroup) (safeNat 1) ColGroup)
                         , attrOf (Fixed RGroup) (safeNat 1) ColParent )
      RootFinishIx _ => ([claim], param PRoot)

    -- A sequence field's rows, each element of the commit's relation parameter of that name at its position.
    seqChange : AtomDesc -> List ExprDesc -> OutputSeq -> ChangeDesc
    seqChange claim guards q = insertComposed SSeq q.relation (one (intoComposed SSeq
      [claim, MkAtom (SourceRelationParam q.field) []] guards
      (ofTheTask ([Out ColPosition (attrOf (Composed SSeqParam) (safeNat 1) ColPosition), Out ColPrior (attrOf (Composed SSeqParam) (safeNat 1) ColPrior)]
        ++ map (\a => OutField a.name (ExprAttribute (safeNat 1) a.name)) (neToList q.elements)))))

    fieldOuts : {0 sh : ComposedShape} -> List AttributeDesc -> List (OutOf (Composed sh))
    fieldOuts = map (\fd => OutField fd.name (ExprParam fd.name))

    outputChanges : List ArmParam -> AtomDesc -> List ExprDesc -> TaskOutput -> List ChangeDesc
    outputChanges armPs claim guards o =
      let owner = \cols => insertComposed SValueOwner o.relation (one (intoComposed SValueOwner [claim] guards (ofTheTask cols))) in
      let tagCol : {0 sh : ComposedShape} -> (OutputTag, OutputArm) -> OutOf (Composed sh)
          tagCol (t, a) = OutField t.field (ExprLiteral (ValueTyped (TypeEnum t.enumeration SubsetEvery) (armTag a).text))
          armRow : (OutputTag, OutputArm) -> List ChangeDesc
          armRow (t, a) = case a of
            BareArm _ => []
            FieldArm _ r fs => [insertComposed SArm r (one (intoComposed SArm [claim] guards (ofTheTask (tagCol (t, a)
                                   :: map (\fd => OutField fd.name (ExprParam (armParamOf armPs t.field fd.name))) (neToList fs)))))] in
      owner (fieldOuts o.fields ++ map tagCol arms) :: concatMap armRow arms

    -- The spawns an edge makes at this end, numbered across the edge: each with the atoms it adds to the end's (an
    -- each-spawn's sequence parameter), what names it beside its number (the element's position), and its binds.
    spawnsOf : List ArmParam -> SafeNat -> (e : Edge f.sigs)
            -> Outcome (List (List AtomDesc, List ExprDesc, Env (fieldNames (nodeInput f.sigs e.to)) Bound))
    spawnsOf armPs elAt e = gatherAll one' (neToList e.spawns) `andThen` \ls => Done (concat ls)
      where
        each : Name -> Outcome (Lookup OutputSeq)
        each sq = Done (findFirst (\q => q.field == sq) (lookupElim [] (.sequences) output))

        elemAtom : Name -> (List AtomDesc, List ExprDesc)
        elemAtom sq = ([MkAtom (SourceRelationParam sq) []], [attrOf (Composed SSeqParam) elAt ColPosition])

        k : Name
        k = nodeName f.sigs e.to

        bind : Env fs (Proj True el) -> (Leaf True el -> ExprDesc) -> Outcome (Env fs Bound)
        bind bs term = traverseEnv (boundOf at k (seqLeaf inSeq outSeq term)) bs

        one' : EdgeSpawn (fieldNames (nodeInput f.sigs e.to))
            -> Outcome (List (List AtomDesc, List ExprDesc, Env (fieldNames (nodeInput f.sigs e.to)) Bound))
        one' (EdgeOne bs) = bind bs (edgeLeaf (safeNat 2)) `andThen` \env => Done [([], [], env)]
        one' (EdgeEach OfInput sq ValueElement bs) = case inSeq sq of
          Missing => refuseAt (DenSpawnEachOfMissing e.name sq)
          Found src => bind bs (valueLeaf (safeNat 2) elAt) `andThen` \env =>
            Done [([MkAtom src.source src.binds], [ExprAttribute elAt (colName ColPosition)], env)]
        one' (EdgeEach OfInput sq TupleElement bs) = case inSeq sq of
          Missing => refuseAt (DenSpawnEachOfMissing e.name sq)
          Found src => bind bs (tupleLeaf (safeNat 2) elAt) `andThen` \env =>
            Done [([MkAtom src.source src.binds], [ExprAttribute elAt (colName ColPosition)], env)]
        one' (EdgeEach OfInput sq _ _) = Internal (MkIce InDenLower (Unproduced ShapeNoRow (SubjectNode at)))
        one' (EdgeEach OfOutput sq ValueElement bs) = each sq `andThen` \q => case q of
          Missing => refuseAt (DenSpawnEachOfMissing e.name sq)
          Found _ => let (as, ix) = elemAtom sq in bind bs (valueLeaf (safeNat 2) elAt) `andThen` \env => Done [(as, ix, env)]
        one' (EdgeEach OfOutput sq TupleElement bs) = each sq `andThen` \q => case q of
          Missing => refuseAt (DenSpawnEachOfMissing e.name sq)
          Found _ => let (as, ix) = elemAtom sq in bind bs (tupleLeaf (safeNat 2) elAt) `andThen` \env => Done [(as, ix, env)]
        one' (EdgeEach OfOutput sq _ _) = Internal (MkIce InDenLower (Unproduced ShapeNoRow (SubjectNode at)))
        one' (EdgeByArm fld armSpawns) = case (arms, findFirst (\(t, _) => t.field == fld) arms) of
          ([], _) => refuseAt (DenSpawnByArmUntagged e.name)
          (_ :: _, Missing) => refuseAt (DenSpawnByArmOfOther e.name fld)
          (_ :: _, Found (_, a)) => gatherAll (\bs => bind bs (armLeaf (armParamOf armPs fld) (safeNat 2)) `andThen` \env => Done ([], [], env))
                   (concatMap (\(MkArmSpawn tag bss) => if tag == armTag a then neToList bss else []) (neToList armSpawns))

    edgeRows : List ArmParam -> Site -> ExprDesc -> Edge f.sigs -> Outcome Rows
    -- The element atom stands after the site's atoms: its index is their count, in the description's safe range.
    edgeRows armPs site group e = case mkSafeNat (length site.atoms) of
      TooLarge => Internal (MkIce InDenLower (Unadmitted (AdmittedRange (SubjectNode at))))
      IsSafeNat elAt => spawnsOf armPs elAt e `andThen` \sps =>
        gatherAll (\(i, (extra, ix, bs)) =>
            spawnNode at ns f inputs ({ atoms $= (++ extra) } site) f.sigs.nGroups group (childId e.name i ix) e.to bs)
          (zip (rangeFrom 0 (length sps)) sps) `andThen` \rs => Done (concat rs)

||| Every kind's own ends: its commits (one a kind, or one an arm of a kind whose output has a tagged field) and, for
||| a kind that fails with a value, its typed failures likewise. A kind that never fails with a value fails through
||| the flow's FailAttempt.
commitPrograms : JsonPath -> FlowNames -> Closing -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> FlowOutputs f.sigs
              -> Outcome (List (ProgramArms, UpdateProgramDesc))
commitPrograms at ns cl f app inputs outputs =
  both (gatherAll (\k => ofValue Commits k (outputAt outputs k)) (kinds f.sigs))
       (gatherAll (\k => ofFailure k (failureAt outputs k)) (kinds f.sigs))
  `andThen` \(cs, fs) => Done (concat cs ++ concat fs)
  where
    ofValue : End -> KindIx f.sigs -> LoweredValue v -> Outcome (List (ProgramArms, UpdateProgramDesc))
    ofValue end k NoValue = commitProgram at ns cl f app inputs end Missing k []
    ofValue end k (HasValue o) = mapOutcome concat (gatherAll (commitProgram at ns cl f app inputs end (Found o) k) (armCombos o.tags))

    ofFailure : KindIx f.sigs -> LoweredFailure x -> Outcome (List (ProgramArms, UpdateProgramDesc))
    ofFailure _ NoErrorEnd = Done []
    ofFailure k (ErrorEnd v) = ofValue Fails k v


-- A group's finish --------------------------------------------------------------------------------------------------

||| `<stem>FinishGroups`: each group (a root's or a group's) with nothing pending (Pending) whose finish is not yet
||| spawned gets its finish task, the task its Group row names (finish = framedSha256(group, kind)), due at once; one
||| arm a group kind. A group of no start is finishable as soon as it exists.
finishProgram : FlowNames -> Flow -> UpdateProgramDesc
finishProgram ns f =
  let arm = \(k, fk) =>
        into RTask [atom ns RGroup [Bind ColKind (kindValue ns GroupKinds k)]]
          [ absent ns RPending [Bind ColRoot (own RGroup ColRoot), Bind ColGroup (own RGroup ColGroup)]
          , absent ns RTask [Bind ColRoot (own RGroup ColRoot), Bind ColTask (own RGroup ColFinish)] ]
          (MkNonEmpty (Out ColRoot (own RGroup ColRoot))
            [Out ColTask (own RGroup ColFinish), Out ColKind (kindValue ns TaskKinds fk), Out ColDue now])
      groups = neMap (\g => (groupKindName f.sigs g, groupFinishName f.sigs g)) (groupKinds f.sigs) in
  oneStratumProgram (ns.program PFinish) ModeCall [] (one (insert ns RTask (neMap arm groups))) [] [] []

||| Which kinds an attempt's requeueing end (spend, requeue, lapse) requeues: every kind, or, where some kinds go again
||| only once (Den.Flow.Again Once: never tried twice), the others, beside the once kinds, whose such end fails the task
||| instead (AttemptEnd and Result failed under the same guards). Den.Lower.Forms refuses a once kind that fails with a
||| value or finishes an exclusive root, so a once end writes no typed failure and releases no seat.
public export
data Retries = EveryKindRetries | SomeOnce (NonEmpty Name) (List Name)

kindRetry : (s : FlowSigs) -> KindIx s -> Again
kindRetry s (TaskKindIx i) = (taskAt s i).retry
kindRetry s (GroupFinishIx i) = (groupAt s i).finish.retry
kindRetry s (RootFinishIx i) = (rootAt s i).finish.retry

kindWaits : (s : FlowSigs) -> KindIx s -> Again
kindWaits s (TaskKindIx i) = (taskAt s i).waits
kindWaits s (GroupFinishIx i) = (groupAt s i).finish.waits
kindWaits s (RootFinishIx i) = (rootAt s i).finish.waits

||| A flow's retries, by its kinds' `retry` (what a spent or lapsed end, an attempt's failure, does), or its waits, by
||| their `waits` (what an end the attempt asked for itself, transient, later or fenced, does): every kind goes again,
||| or the once kinds' such end fails the task.
againOf : ((s : FlowSigs) -> KindIx s -> Again) -> Flow -> Retries
againOf again f = case filter (onceKind . snd) ks of
    [] => EveryKindRetries
    ((o, _) :: os) => SomeOnce (MkNonEmpty o (map fst os)) (map fst (filter (not . onceKind . snd) ks))
  where
    onceKind : Again -> Bool
    onceKind Once = True
    onceKind UntilSettled = False
    ks : List (Name, Again)
    ks = map (\k => (kindName f.sigs k, again f.sigs k)) (kinds f.sigs)

||| A flow's retries: its spent and lapsed ends' (kindRetry).
retriesOf : Flow -> Retries
retriesOf = againOf kindRetry

||| A flow's waits: its asked ends' (kindWaits).
waitsOf : Flow -> Retries
waitsOf = againOf kindWaits

||| Boolean test that `col` equals one of `ks` (used inside `ExprCond` to keep `RAttemptEnd` a single-arm Join).
isOneOfKinds : FlowNames -> ExprDesc -> NonEmpty Name -> ExprDesc
isOneOfKinds ns col (MkNonEmpty k []) = ExprCompare CompareEq col (kindValue ns TaskKinds k)
isOneOfKinds ns col (MkNonEmpty k (k2 :: ks)) =
  ExprOr (MkNonEmpty (ExprCompare CompareEq col (kindValue ns TaskKinds k))
           (map (\n => ExprCompare CompareEq col (kindValue ns TaskKinds n)) (k2 :: ks)))

||| A requeueing end's changes over the stratum's `live` let: AttemptEnd(how) and the Requeue rows `requeues` gives for
||| the kinds it requeues; for the once kinds AttemptEnd and Result failed; the lease's end and the holds' releases for
||| every kind. Every change reading only `live` is kept to a single rule so it lowers directly without a SplitRead.
retryEndsLive : FlowNames -> Bounding -> Closing -> Retries -> ExprDesc -> (KindGuard -> RuleOf (Fixed RRequeue))
             -> NonEmpty ChangeDesc
retryEndsLive ns b _ EveryKindRetries how requeue =
  MkNonEmpty (insert ns RAttemptEnd (one (endRuleLive ns how AnyKind)))
    (leaseEndLive ns :: insert ns RRequeue (one (requeue AnyKind)) :: holdReleasesLive ns b)
retryEndsLive ns b cl (SomeOnce os rest) how requeue =
  let once = OfKinds os
      failed = ExprLiteral (howValue ns (Resulted Failed_))
      result = into RResult [liveAtom] (kindSelectionOn ns liveKind once)
                 (ofTheTask [Out ColAttempt (param PAttempt), Out ColOutcome failed, Out ColKind liveKind])
      common = leaseEndLive ns :: insert ns RResult (one result) :: holdReleasesLive ns b
                 ++ openEndsLive ns cl once (neToList os) in
  case rest of
    [] => MkNonEmpty (insert ns RAttemptEnd (one (endRuleLive ns failed once))) common
    (k :: ks) => let again = OfKinds (MkNonEmpty k ks)
                     bothEnd = into RAttemptEnd [liveAtom] []
                                 (ofTheTask [Out ColAttempt (param PAttempt), Out ColHow (ExprCond (isOneOfKinds ns liveKind os) failed how)]) in
      MkNonEmpty (insert ns RAttemptEnd (one bothEnd))
        (insert ns RRequeue (one (requeue again)) :: common)

||| A requeueing end: AttemptEnd(how) and its Requeue, due `due`, under the guard `leaseCond` on the attempt's live lease
||| (a once kind's end fails it instead, retryEndsLive).
requeueing : FlowNames -> Bounding -> Closing -> Retries -> DenProgram -> Ender -> List ParamDesc -> ExprDesc -> ExprDesc -> ExprDesc -> UpdateProgramDesc
requeueing ns b cl r p e ps leaseCond how due =
  let requeue = \g => into RRequeue [liveAtom] (kindSelectionOn ns liveKind g)
                  (ofTheTask [Out ColAttempt (param PAttempt), Out ColKind liveKind, Out ColDue due]) in
  MkUpdateProgram (ns.program p) ModeCall (paramsOf e ++ ps)
    (one (MkStratumDesc [liveLet ns e leaseCond AnyKind [absent ns RRequeue theAttempt]]
      (retryEndsLive ns b cl r how requeue)))
    (case e of { ByHolder => holderBacks ns; ByAnyone => [endedBack ns] })
    [] [] []

-- The retry ladder --------------------------------------------------------------------------------------------------

||| den's retry ladder as a closed table over a task's prior spent ends `c`: the end being written is spent end c + 1,
||| due after `rungMillis denLadder (c + 1)`. One arm per rung below the last, then the last rung for every count
||| past them. Doubling a positive Bits64 reaches the last rung (at most 2^63) within 64 doublings, the type's width,
||| so the table is complete when the walk stops.
ladderRungs : List (Nat, Bits64)
ladderRungs = go 64 0
  where
    go : Nat -> Nat -> List (Nat, Bits64)
    go Z _ = []
    go (S fuel) c = let r = rungMillis denLadder (S c) in
      if r >= denLadder.lastMillis then [] else (c, r) :: go fuel (S c)

||| Any prior spent count at or past the ladder's non-terminal rungs maps to `lastMillis`, so SpendAttempt never needs
||| to scan more than `length ladderRungs` prior spent ends.
ladderCap : SafeInt
ladderCap = case mkSafeInt (natToInteger (max 1 (length ladderRungs))) of
  IsSafeInt n => n
  OutOfRange => MkSafeInt 4 Refl

millis : Bits64 -> ExprDesc
millis = literalMillis

||| The rung after `count` prior spent ends, as a term: the ladder's table, its last rung past every arm.
rungOf : ExprDesc -> ExprDesc
rungOf count = foldr (\(c, r), rest => ExprCond (cmp CompareEq count (literalInt8 (cast c))) (millis r) rest)
                     (millis denLadder.lastMillis) ladderRungs

||| A spent end: AttemptEnd(spent) and its Requeue, due now plus the ladder's rung for the task's prior spent ends
||| (capped at `ladderCap` rows via `RelTake` so a task with thousands of historical spent attempts still reads O(1) rows),
||| under the holder's lease.
spendProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
spendProgram ns b cl r =
  let priorName = word "prior"
      spentName = word "spent"
      priorLet = MkLetDesc priorName
        (RelTake
          (RelOrder
            (RelRules (one (MkRule
              [atom ns RAttemptEnd (withTask [Bind ColHow (ExprLiteral (howValue ns (Requeued Spent)))])]
              []
              (one (back ColAttempt (own RAttemptEnd ColAttempt))))))
            (one (MkOrdering (colName ColAttempt) Ascending)))
          (CountLiteral ladderCap))
      spentLet = MkLetDesc spentName
        (RelRules (one (MkRule
          [atom ns RLease (leaseOf ByHolder), MkAtom (SourceLet priorName) []]
          []
          (MkNonEmpty (back ColKind (own RLease ColKind)) [MkProjected (colName ColSpent) HeadCount]))))
      baseGuards = [holdsLease, absent ns RAttemptEnd theAttempt, unresulted ns, absent ns RRequeue theAttempt]
      liveWithDue = MkLetDesc liveName (RelRules (MkNonEmpty
        (MkRule [atom ns RLease (leaseOf ByHolder), MkAtom (SourceLet spentName) []] baseGuards
          (MkNonEmpty (back ColKind (own RLease ColKind))
            [back ColDue (plusMillis now (rungOf (ExprAttribute (safeNat 1) (colName ColSpent))))]))
        [MkRule [atom ns RLease (leaseOf ByHolder)] (ExprAntijoin (SourceLet priorName) [] :: baseGuards)
          (MkNonEmpty (back ColKind (own RLease ColKind))
            [back ColDue (plusMillis now (rungOf (literalInt8 0)))])]))
      requeue : KindGuard -> RuleOf (Fixed RRequeue)
      requeue g = into RRequeue [liveAtom] (kindSelectionOn ns liveKind g)
                    (ofTheTask [ Out ColAttempt (param PAttempt), Out ColKind liveKind
                               , Out ColDue (ExprAttribute (safeNat 0) (colName ColDue)) ])
      lets = case r of
        SomeOnce _ [] => [liveLet ns ByHolder holdsLease AnyKind [absent ns RRequeue theAttempt]]
        _ => [priorLet, spentLet, liveWithDue] in
  MkUpdateProgram (ns.program PSpend) ModeCall (paramsOf ByHolder)
    (one (MkStratumDesc lets (retryEndsLive ns b cl r (ExprLiteral (howValue ns (Requeued Spent))) requeue)))
    (holderBacks ns)
    [] [] []

requeueProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
requeueProgram ns b cl r =
  requeueing ns b cl r PRequeue ByHolder [typed (askedType ns) PHow, typed natural PDelay] holdsLease (param PHow)
    (plusMillis now (param PDelay))

lapseProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
lapseProgram ns b cl r = requeueing ns b cl r PLapse ByAnyone [] passedLease (ExprLiteral (howValue ns (Requeued Lapsed))) now

-- The module's programs ---------------------------------------------------------------------------------------------

||| Every attempt program of a flow's module, each by the program it is.
export
||| <P>Awaiting(root, task): a task of a kind that awaits facts while any of them is absent, each fact the row of an app
||| relation at the key the task's input names (Den.Flow.Await): one rule per await, over the task's row of that kind and
||| its input row (atom 1), the fact's absence a keyed antijoin. No claim takes, and no Due lists, an awaiting task.
awaitingDecls : FlowNames -> (f : Flow) -> FlowInputs f.sigs -> List RelationDesc
awaitingDecls ns f ins = case awaitingOf f of
  Unawaited => []
  Awaits => case concatMap rulesOf (taskIxs f.sigs) of
    [] => []
    (r :: rs) => [MkRelation (ns.relation RAwaiting) (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (colName ColRoot) [colName ColTask]))
                    (MkNonEmpty (MkAttribute (colName ColRoot) sha256) [MkAttribute (colName ColTask) sha256])
                    (RelRules (MkNonEmpty r rs)) [])]
  where
    task : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RTask) c} -> ExprDesc
    task c = attrOf (Fixed RTask) (safeNat 0) c
    rulesOf : Fin f.sigs.nTasks -> List RuleDesc
    rulesOf i = let t = taskAt f.sigs i in case heldInput (inputAt ins (TaskIx i)) of
      [ti] => map (\a => MkRule [ atom ns RTask [Bind ColKind (kindValue ns TaskKinds t.name)], inputAtom ti (task ColRoot) (task ColTask) ]
                       [ExprAntijoin (SourceRelation a.relation) (map (\b => MkBinding b.keyField (ExprAttribute (safeNat 1) b.inputField)) (neToList a.key))]
                       (MkNonEmpty (MkProjected (colName ColRoot) (HeadTerm (task ColRoot))) [MkProjected (colName ColTask) (HeadTerm (task ColTask))]))
                  t.awaits
      _ => []

||| An operator's pause and resume of a pause target (a resource or a pause handle), `<stem>Pause(target)` and
||| `<stem>Resume(target)`, each a keyed read at its target, never a MAX over its history: a pause takes the target's first
||| turn where it has none, else the turn its latest resumption names (`next`), the one resumption whose next no pausing
||| has taken; a resume ends the target's open pausing (Paused). Each is a no-op where the target already is paused, or
||| is not.
pausePrograms : FlowNames -> List (DenProgram, UpdateProgramDesc)
pausePrograms ns =
  [ (PPause, oneStratumProgram (ns.program PPause) ModeCall [targetParam]
      (MkNonEmpty (insert ns RPausing (MkNonEmpty (opening RPausing first) [opening RPausing again]))
        [insert ns RPaused (MkNonEmpty (opening RPaused first) [opening RPaused again])])
      [] [] [])
  , (PResume, oneStratumProgram (ns.program PResume) ModeCall [targetParam]
      (MkNonEmpty (insert ns RResumption (one
        (into RResumption [atom ns RPaused [Bind ColTarget (param PTarget)]] []
          (MkNonEmpty (Out ColTarget (param PTarget)) [Out ColTurn openTurn, Out ColNext (turnAfter openTurn)]))))
        [oneBranch ChangeDelete (ns.relation RPaused) (TuplesExpr (RelRules (one (ruleDesc
          (into RPaused [atom ns RPaused [Bind ColTarget (param PTarget)]] [] (MkNonEmpty (Out ColTarget (param PTarget)) [])))))) []])
      [] [] []) ]
  where
    targetParam : ParamDesc
    targetParam = typed (TypeEnum (ns.enumeration EPauseTarget) SubsetEvery) PTarget
    openTurn : ExprDesc
    openTurn = attrOf (Fixed RPaused) (safeNat 0) ColTurn
    -- a pause's turn: the target's first where it has none; else the next of its one resumption no pausing took
    first : (List AtomDesc, List ExprDesc, ExprDesc)
    first = ([], [absent ns RPausing [Bind ColTarget (param PTarget), Bind ColTurn firstTurn]], firstTurn)
    again : (List AtomDesc, List ExprDesc, ExprDesc)
    again = ( [atom ns RResumption [Bind ColTarget (param PTarget)]]
            , [absent ns RPausing [Bind ColTarget (param PTarget), Bind ColTurn (attrOf (Fixed RResumption) (safeNat 0) ColNext)]]
            , attrOf (Fixed RResumption) (safeNat 0) ColNext )
    -- the pausing and the open pause it is, written by one statement under the same guards
    opening : (rel : DenRelation) -> {auto 0 t : HasCol (Fixed rel) ColTarget} -> {auto 0 u : HasCol (Fixed rel) ColTurn}
           -> (List AtomDesc, List ExprDesc, ExprDesc) -> RuleOf (Fixed rel)
    opening rel (as, gs, turn) = into rel as gs (MkNonEmpty (Out ColTarget (param PTarget)) [Out ColTurn turn])

||| The attempt programs: a spent or lapsed end goes again by the kinds' retries, an end the attempt asked for itself
||| (RequeueAttempt) by their waits.
attemptPrograms : DenModule f -> Awaiting -> Bounding -> Closing -> (retries : Retries) -> (waits : Retries) -> NonEmpty (DenProgram, UpdateProgramDesc)
attemptPrograms m awaiting bounding cl retries waits =
  let ns = moduleNames m in
  MkNonEmpty (PClaim, claimProgram ns awaiting bounding)
    ([ (PSpend, spendProgram ns bounding cl retries), (PRequeue, requeueProgram ns bounding cl waits), (PLapse, lapseProgram ns bounding cl retries) ] ++ pausePrograms ns)

-- Expansion ---------------------------------------------------------------------------------------------------------

||| Where each node of an expanded description came from: each node lowering inserted, by its path, and the path of
||| the flow it stands for, plus the paths of lowered commit-through programs whose expected conflicts carry the
||| author's arm names. Built only by `expandFlows`.
export
data Origin : Type where
  MkOrigin : List (JsonPath, JsonPath) -> List JsonPath -> Lazy (List Insertion) -> Origin

public export
record Expanded where
  constructor MkExpanded
  description : SemanticDesc
  origin      : Origin
  den         : List FlowManifest

||| The author's node an expanded description's node came from: the flow a node lowering inserted stands for, for the
||| node itself or any node inside it; every other node is its own. Lowering appends after the author's nodes of each
||| set, so no author's node moves.
||| Every node den inserted, by its path, with the author's node it stands for (what a harness holds as a golden).
export
originEntries : Origin -> List (JsonPath, JsonPath)
originEntries (MkOrigin inserted _ _) = inserted

||| The nodes den inserted whose arms belong to den's closed vocabulary (`DenArm`), excluding commit-through programs
||| that carry their app update program's author-named expected conflicts.
export
denNodesOfOrigin : Origin -> DenNodes
denNodesOfOrigin (MkOrigin inserted appArmed _) =
  MkDenNodes (filter (\p => not (elem p appArmed)) (map fst inserted))

export
originOf : Origin -> JsonPath -> JsonPath
originOf (MkOrigin inserted _ _) p = case findFirst (\(x, _) => isPrefixOf x p) inserted of
  Found (_, q) => q
  Missing => p

||| A place of the expanded description where its author wrote it: a node den inserted, or a node inside one, at the
||| flow it stands for; every other node is the author's own, numbered as the author's description numbers it.
export
renumbered : Origin -> Placed -> Placed
renumbered (MkOrigin _ _ ins) p = renumber ins p

-- Expansion -----------------------------------------------------------------------------------------------------------

||| The sets of a schema layer den appends to, each by its key in the description's path.
data Section = SecEnumerations | SecRelations | SecConstraints | SecUpdatePrograms | SecQueries | SecSnapshots | SecPolicies
             | SecLockGroups | SecFlows | SecPrincipals

sectionSegment : Section -> JsonSegment
sectionSegment SecEnumerations = AtKey "enumerations"
sectionSegment SecRelations = AtKey "relations"
sectionSegment SecConstraints = AtKey "constraints"
sectionSegment SecUpdatePrograms = AtKey "updatePrograms"
sectionSegment SecQueries = AtKey "queries"
sectionSegment SecSnapshots = AtKey "snapshots"
sectionSegment SecPolicies = AtKey "policies"
sectionSegment SecLockGroups = AtKey "lockGroups"
sectionSegment SecFlows = AtKey "flows"
sectionSegment SecPrincipals = AtKey "principals"

||| The path of a node of layer `i`'s set `sec`, at position `j`.
sectionPath : Nat -> Section -> Nat -> JsonPath
sectionPath i sec j = [AtKey "schemas", AtIndex i, sectionSegment sec, AtIndex j]

||| Each flow of a layer, at its path `schemas[i].flows[j]`.
layerFlows : Nat -> SchemaDesc -> List (JsonPath, FlowDesc)
layerFlows i s = zip (map (sectionPath i SecFlows) (rangeFrom 0 (length s.flows))) s.flows

||| Each layer of the description with its index.
indexedLayers : SemanticDesc -> NonEmpty (Nat, SchemaDesc)
indexedLayers d = let MkNonEmpty s ss = layerList d in MkNonEmpty (0, s) (zip (rangeFrom 1 (length ss)) ss)

||| The layers `s` stands on, each once: its bases, theirs, and so on, by name. A description's layers are finite, and
||| each step either takes a layer not yet taken or drops a name already taken, so as many steps as there are layers,
||| times one more than that, cover every base a layer can reach.
basesOf : SemanticDesc -> SchemaDesc -> List SchemaDesc
basesOf d s = go (S (length every) * S (length every)) s.bases.names [s.name]
  where
    every : List SchemaDesc
    every = neToList (layerList d)
    go : Nat -> List Name -> List Name -> List SchemaDesc
    go Z _ _ = []
    go _ [] _ = []
    go (S k) (n :: ns) seen =
      if elem n seen then go k ns seen
      else case findFirst (\l => l.name == n) every of
        Found l => l :: go k (ns ++ l.bases.names) (n :: seen)
        Missing => go k ns (n :: seen)

||| Whether a root kind's idle precondition, of any flow of the description, names the flow `c`.
watchingOf : List CheckedFlow -> CheckedFlow -> Watching
watchingOf all c = if any (\o => any (names . (.precondition)) (neToList (rootsOf o.flow.sigs))) all then Watched else Unwatched
  where
    names : Precondition -> Bool
    names Unconditional = False
    names (Idle fs) = any (== c.flow.stem) (neToList fs)

||| Every flow of the description, layer by layer.
flowPaths : SemanticDesc -> List (JsonPath, FlowDesc)
flowPaths d = concatMap (\(i, s) => layerFlows i s) (neToList (indexedLayers d))

||| What one flow adds to its schema layer: its module's declarations, each commanded root kind's request relation
||| and program (Den.Lower.Request), and what its writer principal is granted: each request program, and inserting
||| and reading each request relation; its admission program (Den.Lower.Admit) and what admission writes.
record FlowDecls where
  constructor MkFlowDecls
  at           : JsonPath
  stem         : Name
  writer       : Name
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  programs     : List UpdateProgramDesc
  taggedPrograms : List (ProgramArms, UpdateProgramDesc)
  queries      : List QueryDesc
  snapshots    : List SnapshotDesc
  policies     : List PolicyDesc
  manifest     : FlowManifest
  ||| Each request relation (a root kind's and its sequences'): a principal holding a program that writes one is its
  ||| requester, granted inserting and reading it (requesterPolicies).
  requestRelations : List RelationDesc
  ||| What marking a request pending reads and writes (Request.withPending): Unadmitted (inserted and read) and
  ||| Admission (read), granted to every requester beside its request relations (requesterPolicies).
  pendingRelations : List RelationDesc
  ||| Each root kind of the flow with its request program: a principal of the layer naming the root among its
  ||| `requests` is granted that program (resolvedPrincipals).
  rootRequests : List (Name, Name)
  ||| An app program of the layer with the stratum that marks each request it writes pending (Request.withPending), for
  ||| each request relation of the flow.
  pending      : UpdateProgramDesc -> UpdateProgramDesc
  ||| Commit programs lowered by `commitPrograms`, which may carry app changes inserting into visible flows' request
  ||| relations (marked pending in Pass 3 beside app programs, never double-marking den's own request programs).
  commitNames  : List Name
  ||| The flow's own lock groups: its roots' graphs' and its pause targets'.
  lockGroups   : List LockGroupDesc

||| Every relation and program name den minted for a flow is distinct, as PostgreSQL compares an unquoted identifier
||| (relations and programs share a namespace): the fixed words are distinct by their census, and a name composed
||| from an author's kind (a request's, a task input's) is checked here, refused as Twice at the flow.
distinctNames : JsonPath -> Name -> List Name -> Outcome ()
distinctNames at stem ns =
    let foldName : Name -> Name
        foldName n = case mkName (caseless n.text) of { IsName k => k; EmptyName => n }
        keyed = sortBy (\(k1, i1, _), (k2, i2, _) => case compare k1.text k2.text of { EQ => compare i1 i2; o => o })
                  (zipWith (\i, n => (foldName n, i, n)) (rangeFrom 0 (length ns)) ns) in
    case earliestDup keyed of
      Found (_, n) => Refused (MkNonEmpty (denRefusal at stem (Twice ItemDenName n)) [])
      Missing => Done ()
  where
    earliestDup : List (Name, Nat, Name) -> Lookup (Nat, Name)
    earliestDup ((k1, i1, n1) :: rest@((k2, _, _) :: _)) =
      let next = earliestDup rest in
      if k1 == k2
        then case next of
          Found (j, m) => if i1 < j then Found (i1, n1) else Found (j, m)
          Missing => Found (i1, n1)
        else next
    earliestDup _ = Missing

||| What a flow's writer reaches of each base relation den declares: every row (the operations and attributes its roles
||| hold are derived from den's programs, so a key conflict of any den write discloses no row the writer cannot read). A
||| derived relation takes no policy: a program reading it reads it through its body, under the base relations' rows
||| (Access.Views' undeclared reads), and one no program reads would be a dead policy.
grantsOf : Name -> RelationDesc -> List PolicyDesc
grantsOf w r = case r.definition of
  DefinitionBase _ _ _ => [MkPolicy w r.name PolicyAll]
  DefinitionDerived _ _ _ _ => []
  -- den declares no imported relation, so its writer is granted none
  DefinitionImported _ _ _ => []

flowDecls : List UpdateProgramDesc -> List QueryDesc -> List SnapshotDesc -> JsonPath -> Watching -> CheckedFlow -> Outcome FlowDecls
flowDecls appPrograms appQueries appSnapshots at w c = unlowerable `andThen` \() => lowerAttempts at c w `andThen` \m =>
  let ns = moduleNames m
      f = c.flow
      cl = closingOf w ns f in
  valuesOf at f `andThen` \vs =>
  both (requestsOf at vs ns f) (both (taskInputsOf at vs ns f) (taskOutputsOf at vs ns f)) `andThen` \(rs, (inputs, outputs)) =>
  both (admissionOf at ns w f inputs rs) (commitPrograms at ns cl f appPrograms inputs outputs)
  `andThen` \(admit, commits) =>
  let inputList = inputsList inputs
      outputList = outputsList outputs
      relations = moduleRelations m ++ awaitingDecls ns f inputs ++ map (.relation) rs ++ (case rs of { [] => []; _ => [unadmittedRelation ns] }) ++ concatMap (\q => seatDecls q.seat ++ map (.declared) q.sequences) rs ++ map (.declared) inputList ++ concatMap (.seqRelations) inputList ++ concatMap (.relations) outputList
      taggedProgs = map (\(_, p) => (DenArms, p)) (neToList (attemptPrograms m (awaitingOf f) (boundingOf f) cl (retriesOf f) (waitsOf f)))
                      ++ map (DenArms,) (failProgram ns cl f) ++ commits ++ [(DenArms, finishProgram ns f)]
                      ++ map (\q => (DenArms, q.program)) rs ++ map (DenArms,) admit
      programs = map snd taggedProgs
      enumerations = moduleEnumerations m ++ standingEnumerations ns ++ vs.enumerations ++ concatMap (.enumerations) outputList
      constraints = moduleConstraints m ++ concatMap (\q => concatMap (.constraints) q.sequences) rs ++ concatMap (.constraints) inputList ++ concatMap (.constraints) outputList in
  both (readsOf at f appQueries appSnapshots inputs) (both (gatherAll (dueQuery at ns f inputs) (kinds f.sigs)) (gatherAll (expiredQuery at ns f) (kinds f.sigs)))
  `andThen` \((taskReads, snapshotReads), (dues, expired)) =>
  both (endingsOf at ns f inputs outputs) (standingOf at ns f rs) `andThen` \((endingsReads, endingsQueries), (standingReads, standingQueries)) =>
  let loads = any (\(_, p) => case p.mode of { ModeLoad => True; ModeCall => False }) commits
      reads = taskReads ++ dues ++ expired ++ (case boundingOf f of { Unbounded => []; Bounded => [firstFreeQuery ns] }) ++ endingsQueries ++ standingQueries
              ++ (if loads then [endedQuery ns] else []) in
  -- Two censuses: relations, programs, queries and enumerations share one namespace (a relation's row type is a
  -- type beside every enumeration); constraints another (each fixed constraint word and every composed one).
  both (distinctNames at f.stem (map (.name) relations ++ map (.name) programs ++ map (.name) enumerations ++ map (.name) reads
                                 ++ map (.name) snapshotReads))
       (distinctNames at f.stem (map (.name) constraints)) `andThen` \_ =>
  manifestOf at ns f outputs (map (\p => (DeclUpdateProgram, p.name)) programs ++ map (\q => (DeclQuery, q.name)) reads
                                ++ map (\s => (DeclSnapshot, s.name)) snapshotReads)
  `andThen` \manifest =>
  Done (MkFlowDecls at f.stem f.writer enumerations relations constraints programs taggedProgs reads snapshotReads
    (concatMap (grantsOf f.writer) relations) ({ endings := endingsReads, standings := standingReads } manifest) (concatMap (\q => q.relation :: map (.declared) q.sequences) rs)
    (case rs of { [] => []; _ => unadmittedRelation ns :: filter (\r => r.name == ns.relation RAdmission) (moduleRelations m) })
    (map (\q => (q.rootKind.name, q.program.name)) rs)
    (\p => foldr (\q, acc => withPending ns q.relation.name q.rootKind q.heading acc) p rs)
    (map (\(_, p) => p.name) commits)
    (moduleLockGroups m))
  where
    -- every form of the flow the lowering does not lower yet, refused by name at the flow (Den.Lower.Forms), never dropped
    unlowerable : Outcome ()
    unlowerable = case formsOf c.flow of
      [] => Done ()
      (x :: xs) => Refused (neMap (\y => MkRefusal (InDescription at) (NotImplemented (refusalOf y))) (MkNonEmpty x xs))

||| `xs` appended after `base` at layer `i`'s set `sec`, each appended node's path paired with its flow's.
appended : Nat -> Section -> List a -> List (JsonPath, List a) -> (List a, List (JsonPath, JsonPath))
appended i sec base adds = go (length base) base adds []
  where
    go : Nat -> List a -> List (JsonPath, List a) -> List (JsonPath, JsonPath) -> (List a, List (JsonPath, JsonPath))
    go _ acc [] origin = (acc, origin)
    go k acc ((at, ys) :: rest) origin =
      let here = map (\d => (sectionPath i sec d, at)) (rangeFrom k (length ys)) in
      go (k + length ys) (acc ++ ys) rest (origin ++ here)

||| Update programs appended after `base` at layer `i`: every appended program's path paired with its flow's, plus
||| the paths of programs tagged `AppArms` (commit-through programs carrying author-named expected conflicts).
appendedPrograms : Nat -> List UpdateProgramDesc -> List (JsonPath, List (ProgramArms, UpdateProgramDesc))
                -> (List UpdateProgramDesc, List (JsonPath, JsonPath), List JsonPath)
appendedPrograms i base adds = go (length base) base adds [] []
  where
    go : Nat -> List UpdateProgramDesc -> List (JsonPath, List (ProgramArms, UpdateProgramDesc))
      -> List (JsonPath, JsonPath) -> List JsonPath
      -> (List UpdateProgramDesc, List (JsonPath, JsonPath), List JsonPath)
    go _ acc [] origin appArmed = (acc, origin, appArmed)
    go k acc ((at, ys) :: rest) origin appArmed =
      let indexedYs = zip (rangeFrom k (length ys)) ys
          here = map (\(d, _) => (sectionPath i SecUpdatePrograms d, at)) indexedYs
          hereApp = mapMaybe (\(d, (arms, _)) => case arms of { AppArms => Just (sectionPath i SecUpdatePrograms d); DenArms => Nothing }) indexedYs in
      go (k + length ys) (acc ++ map snd ys) rest (origin ++ here) (appArmed ++ hereApp)

||| A schema layer with its flows' declarations appended (after the author's, so no author's node moves), any requester
||| policies for base-layer flows appended to its policies, each flow's lock groups its own, and each flow's writer
||| granted its requests.
expandLayer : Nat -> SchemaDesc -> List FlowDecls -> List (JsonPath, List PolicyDesc)
           -> Outcome (SchemaDesc, List (JsonPath, JsonPath), List JsonPath)
expandLayer _ s [] [] = Done (s, [], [])
expandLayer i s ds extraPolicies =
  let (es, o1) = appended i SecEnumerations s.enumerations (map (\d => (d.at, d.enumerations)) ds)
      (rs, o2) = appended i SecRelations s.relations (map (\d => (d.at, d.relations)) ds)
      (cs, o3) = appended i SecConstraints s.constraints (map (\d => (d.at, d.constraints)) ds)
      (ps, o4, appArmed) = appendedPrograms i s.updatePrograms (map (\d => (d.at, d.taggedPrograms)) ds)
      (qrs, o7) = appended i SecQueries s.queries (map (\d => (d.at, d.queries)) ds)
      (sns, o8) = appended i SecSnapshots s.snapshots (map (\d => (d.at, d.snapshots)) ds)
      (qs, o5) = appended i SecPolicies s.policies (map (\d => (d.at, d.policies)) ds ++ extraPolicies)
      (ls, o6) = appended i SecLockGroups s.lockGroups (map (\d => (d.at, d.lockGroups)) ds) in
  grant s.principals ds `andThen` \pr =>
  Done ({ enumerations := es, relations := rs, constraints := cs, updatePrograms := ps, policies := qs
        , lockGroups := ls, principals := pr, queries := qrs, snapshots := sns } s, o1 ++ o2 ++ o3 ++ o4 ++ o5 ++ o6 ++ o7 ++ o8, appArmed)
  where
    grant : List PrincipalDesc -> List FlowDecls -> Outcome (List PrincipalDesc)
    grant prs [] = Done prs
    grant prs (d :: rest) =
      if any (\p => p.name == d.writer) prs
        then grant (map (\p => if p.name == d.writer
                               then { updates := p.updates ++ map (.name) d.programs, reads := p.reads ++ map (.name) d.queries ++ map (.name) d.snapshots } p
                               else p) prs) rest
        else Refused (one (MkRefusal (InDescription d.at)
               (NotImplemented (DenWriterOutsideLayer d.writer))))

-- Each declaration den appended to a set of a layer, at its place in the expanded description, beside its flow's place
-- in the author's: the author's count of the set is passed over, then each flow's declarations in flow order, as
-- expandLayer appends them.
appendedIn : Encoded a => Nat -> List (x : a ** At x) -> List ((f : FlowDesc ** At f), Nat) -> List Insertion
appendedIn k es fs = go (drop k es) fs
  where
    go : List (x : a ** At x) -> List ((f : FlowDesc ** At f), Nat) -> List Insertion
    go _ [] = []
    go xs (((_ ** fa), n) :: rest) = map (\(x ** xa) => insertion {x} xa fa) (take n xs) ++ go (drop n xs) rest

-- Every declaration den inserted into the expanded description `e` of the author's `d`, each layer's flows' in the
-- order expandLayer appended them (one FlowDecls per flow of the layer, in flow order, plus any cross-layer requester
-- policies attributed to the base layer's flow that owns the request relation). Layers and sections with no appended
-- declarations are skipped without forcing Desc.Located encoding.
insertionsOf : (d : SemanticDesc) -> (e : SemanticDesc) -> List (List FlowDecls, List (JsonPath, List PolicyDesc)) -> List Insertion
insertionsOf d e perLayer =
  let origLayers = neToList (withPlaces1 _ (places1 (descriptionSchemas (rootAt d))))
      expLayers  = neToList (withPlaces1 _ (places1 (descriptionSchemas (rootAt e))))
      allFlows : List (JsonPath, (f : FlowDesc ** At f))
      allFlows = concatMap (\(i, (s ** sa)) =>
                   if isNil s.flows then []
                   else let fls = withPlaces _ (places (schemaFlows sa)) in
                        zip (map (sectionPath i SecFlows) (rangeFrom 0 (length fls))) fls)
                   (zip (rangeFrom 0 (length origLayers)) origLayers) in
  concat (zipWith3 (layerOf allFlows) origLayers expLayers perLayer)
  where
    sectionOf : Encoded a => Nat -> Lazy (List (x : a ** At x)) -> List ((f : FlowDesc ** At f), Nat) -> List Insertion
    sectionOf k es cs = if all (\(_, n) => n == 0) cs then [] else appendedIn k es cs

    layerOf : List (JsonPath, (f : FlowDesc ** At f)) -> (s : SchemaDesc ** At s) -> (x : SchemaDesc ** At x)
           -> (List FlowDecls, List (JsonPath, List PolicyDesc)) -> List Insertion
    layerOf _ _ _ ([], []) = []
    layerOf allFlows (s ** sa) (_ ** xa) (fds, extraPolicies) =
      let flows = if isNil fds then [] else withPlaces _ (places (schemaFlows sa))
          counts : (FlowDecls -> Nat) -> List ((f : FlowDesc ** At f), Nat)
          counts n = zip flows (map n fds)
          extraCounts : List ((f : FlowDesc ** At f), Nat)
          extraCounts = concatMap (\(at, ps) => case findFirst (\(p, _) => p == at) allFlows of
                                                  Found (_, flowAt) => [(flowAt, length ps)]
                                                  Missing => []) extraPolicies
          lockCounts = zip flows (map (\f => length f.lockGroups) fds) in
      sectionOf (length s.enumerations) (withPlaces _ (places (schemaEnumerations xa))) (counts (\f => length f.enumerations))
        ++ sectionOf (length s.relations) (withPlaces _ (places (schemaRelations xa))) (counts (\f => length f.relations))
        ++ sectionOf (length s.constraints) (withPlaces _ (places (schemaConstraints xa))) (counts (\f => length f.constraints))
        ++ sectionOf (length s.updatePrograms) (withPlaces _ (places (schemaUpdatePrograms xa))) (counts (\f => length f.programs))
        ++ sectionOf (length s.queries) (withPlaces _ (places (schemaQueries xa))) (counts (\f => length f.queries))
        ++ sectionOf (length s.snapshots) (withPlaces _ (places (schemaSnapshots xa))) (counts (\f => length f.snapshots))
        ++ sectionOf (length s.policies) (withPlaces _ (places (schemaPolicies xa))) (counts (\f => length f.policies) ++ extraCounts)
        ++ sectionOf (length s.lockGroups) (withPlaces _ (places (schemaLockGroups xa))) lockCounts

||| Each principal of layer `i` with the request program of every root kind it names among its `requests` added to its
||| updates: the root resolved to the one flow visible to the layer (its own or a transitive base layer's, unique by
||| `visibleRoots`), refused as RequestOfNoRoot at the entry when no visible flow declares it. The principal's
||| `requests` stand as written.
resolvedPrincipals : Nat -> List PrincipalDesc -> List (Name, Name) -> Outcome (List PrincipalDesc)
resolvedPrincipals i prs roots = gatherAll principal (zip (rangeFrom 0 (length prs)) prs)
  where
    program : Nat -> PrincipalDesc -> (Nat, Name) -> Outcome Name
    program j p (k, r) = case findFirst (\(n, _) => n == r) roots of
      Found (_, prog) => Done prog
      Missing => Refused (one (MkRefusal (InDescription (sectionPath i SecPrincipals j ++ [AtKey "requests", AtIndex k]))
                                         (RequestOfNoRoot p.name r)))
    principal : (Nat, PrincipalDesc) -> Outcome PrincipalDesc
    principal (j, p) = gatherAll (program j p) (zip (rangeFrom 0 (length p.requests)) p.requests) `andThen` \progs =>
      Done ({ updates := p.updates ++ filter (\g => not (elem g p.updates)) progs } p)

||| A flow's requesters: every principal of a layer (but the flow's writer, granted every den relation) whose updates
||| hold a program writing one of the flow's request relations (den's request program, or an app program writing the
||| relation), granted inserting and reading that relation. Who requests a root is this fact, never a list the root
||| states.
requesterPolicies : List PrincipalDesc -> List UpdateProgramDesc -> FlowDecls -> List PolicyDesc
requesterPolicies prs progs d =
    concatMap (\p => if p.name == d.writer then [] else requested p (filter (writtenBy p) d.requestRelations)) prs
  where
    writesTo : ChangeTarget -> Name -> Bool
    writesTo (TargetRelation m) n = m == n
    writesTo _ _ = False
    writes : UpdateProgramDesc -> Name -> Bool
    writes g n = any (\st => any (\c => writesTo c.target n) (neToList st.changes)) (neToList g.strata)
    writtenBy : PrincipalDesc -> RelationDesc -> Bool
    writtenBy p r = any (\pn => any (\g => g.name == pn && writes g r.name) progs) p.updates
    -- a requester's grants: each request relation it writes, and what marking those requests pending touches
    requested : PrincipalDesc -> List RelationDesc -> List PolicyDesc
    requested _ [] = []
    requested p rs = concatMap (grantsOf p.name) (rs ++ d.pendingRelations)

||| A layer paired with its own checked flows.
record LayerFlows where
  constructor MkLayerFlows
  index  : Nat
  schema : SchemaDesc
  flows  : List ((JsonPath, FlowDesc), CheckedFlow)

||| A layer with its own flows' root relations computed (Pass 1a).
record LayerRoots where
  constructor MkLayerRoots
  layer : LayerFlows
  roots : List FlowRoots

||| A layer after its own flows have been lowered to FlowDecls (Pass 2).
record LayerLowered where
  constructor MkLayerLowered
  index  : Nat
  schema : SchemaDesc
  decls  : List FlowDecls

||| A layer with its app update programs marked pending across all visible flows (Pass 3a).
record LayerMarked where
  constructor MkLayerMarked
  index  : Nat
  schema : SchemaDesc
  decls  : List FlowDecls
  marked : List UpdateProgramDesc

||| One layer's expanded result: its expanded schema, origin entries, own FlowDecls, and base-flow requester policies.
record LayerExpanded where
  constructor MkLayerExpanded
  schema        : SchemaDesc
  origin        : List (JsonPath, JsonPath)
  appArmed      : List JsonPath
  decls         : List FlowDecls
  extraPolicies : List (JsonPath, List PolicyDesc)

||| Every flow of the description, checked (Den.Check) and lowered to its declarations, appended to its layer: each
||| layer's flows are checked with every other layer's (their stems prefix-free across the installation); every layer's
||| request sources and targets resolve against its own flows and its transitive base layers' flows (`visibleRoots`,
||| refusing any root-name collision); each flow lowers against the resolved programs and queries of its layer and its
||| bases; and every app program writing a request relation of its own or a base layer marks its requests pending and
||| grants its calling principals requester policies.
||| Its constructor is this module's: the expansion the pipeline checks (Compile.Pipeline.expandedOf) and the milestone harness drives.
export
expandFlows : SemanticDesc -> Outcome Expanded
expandFlows d = case flowPaths d of
  -- no flow declares a root, so a principal requesting one is refused at its entry
  [] => gatherAll (\(i, s) => both (resolvedPrincipals i s.principals []) (resolveLayer i noVisibleRoots s)) (neToList (indexedLayers d)) `andThen` \_ =>
    Done (MkExpanded d (MkOrigin [] [] []) [])
  (p :: ps) => checkFlows (p :: ps) `andThen` \cs =>
    let paired = splitChecked (neToList (indexedLayers d)) cs.flows in
    -- Pass 1: per-layer own FlowRoots, then resolve every layer against its transitive bases' + own FlowRoots
    gatherAll (\lf =>
      gatherAll (\((at, _), c) => mapOutcome (MkFlowRoots at c.flow.stem) (rootRelationsOf at c.flow)) lf.flows
      `andThen` \own => Done (MkLayerRoots lf own)) paired `andThen` \withRoots =>
    gatherAll (\lr =>
      let vis = concatMap (\b => rootsOf withRoots b.name) (basesOf d lr.layer.schema) ++ lr.roots in
      visibleRoots vis `andThen` \vr =>
      resolveLayer lr.layer.index vr lr.layer.schema `andThen` \s =>
      Done (MkLayerFlows lr.layer.index s lr.layer.flows)) withRoots `andThen` \resolved =>
    -- Pass 2: lower each layer's flows against resolved programs/queries/snapshots of itself and its transitive bases
    gatherAll (\lf =>
      let below = concatMap (\b => resolvedOf resolved b.name) (basesOf d lf.schema) in
      gatherAll (\((at, _), c) => flowDecls (lf.schema.updatePrograms ++ concatMap (.updatePrograms) below)
                                             (lf.schema.queries ++ concatMap (.queries) below) (lf.schema.snapshots ++ concatMap (.snapshots) below) at
                                             (watchingOf cs.flows c) c) lf.flows
      `andThen` \fds0 => Done (MkLayerLowered lf.index lf.schema fds0)) resolved `andThen` \lowered =>
    -- Pass 3: mark every app program and every flow's commit-through program writing any visible request relation
    -- pending, resolve principals' `requests`, attach requester policies (including flow writers whose commit-through
    -- programs write another flow's request relations; own flows in `fds`, base flows in `extraPolicies`), and expand
    -- each layer
    let markedAll = map (\ll =>
          let visFds = concatMap (\b => fds0Of lowered b.name) (basesOf d ll.schema) ++ ll.decls
              mark = \pr => foldr (\fd, acc => fd.pending acc) pr visFds
              decls' = map (markFlowCommits mark) ll.decls in
          MkLayerMarked ll.index ll.schema decls' (map mark ll.schema.updatePrograms)) lowered in
    gatherAll (\lm =>
      let baseFds = concatMap (\b => declsOf markedAll b.name) (basesOf d lm.schema)
          visFds  = baseFds ++ lm.decls in
      resolvedPrincipals lm.index lm.schema.principals (concatMap (.rootRequests) visFds) `andThen` \prs =>
      let prsWithFlows = foldl (\ps, fd => map (\p => if p.name == fd.writer
                                                      then { updates := p.updates ++ map (.name) fd.programs } p
                                                      else p) ps) prs lm.decls
          visProgs = lm.marked ++ concatMap (\b => markedOf markedAll b.name) (basesOf d lm.schema) ++ concatMap (.programs) visFds
          fds = map (\fd => { policies $= (++ requesterPolicies prsWithFlows visProgs fd) } fd) lm.decls
          extraPolicies = concatMap (\fd => case requesterPolicies prsWithFlows visProgs fd of
                                              [] => []
                                              ep => [(fd.at, ep)]) baseFds
          s' = { principals := prs, updatePrograms := lm.marked } lm.schema in
      expandLayer lm.index s' fds extraPolicies `andThen` \(sOut, oOut, appOut) =>
      Done (MkLayerExpanded sOut oOut appOut fds extraPolicies)) markedAll
    `andThen` \expandedLayers =>
    case expandedLayers of
      [] => Internal (MkIce InDenLower (Missed (LookupMember MLayer WholeInstallation)))
      (e0 :: rest) =>
        -- each layer keeps its name, bases, and pgSchema layout, so the expanded layers stack as the description's did
        case stackLayersWith (pgLayout d) (MkNonEmpty e0.schema (map (.schema) rest)) of
          Right expanded =>
            let allExp = e0 :: rest
                origin = concatMap (.origin) allExp
                appArmed = concatMap (.appArmed) allExp
                perLayer = map (\le => (le.decls, le.extraPolicies)) allExp
                manifests = concatMap (map (.manifest) . (.decls)) allExp in
            Done (MkExpanded expanded (MkOrigin origin appArmed (insertionsOf d expanded perLayer)) manifests)
          Left _ => Internal (MkIce InDenLower (Missed (LookupMember MLayer WholeInstallation)))
  where
    splitChecked : List (Nat, SchemaDesc) -> List CheckedFlow -> List LayerFlows
    splitChecked [] _ = []
    splitChecked ((i, s0) :: rest) checked =
      let own = layerFlows i s0 in
      MkLayerFlows i s0 (zip own (take (length own) checked)) :: splitChecked rest (drop (length own) checked)

    rootsOf : List LayerRoots -> Name -> List FlowRoots
    rootsOf rs n = concatMap (\lr => if lr.layer.schema.name == n then lr.roots else []) rs

    resolvedOf : List LayerFlows -> Name -> List SchemaDesc
    resolvedOf rs n = concatMap (\lf => if lf.schema.name == n then [lf.schema] else []) rs

    fds0Of : List LayerLowered -> Name -> List FlowDecls
    fds0Of ls n = concatMap (\ll => if ll.schema.name == n then ll.decls else []) ls

    declsOf : List LayerMarked -> Name -> List FlowDecls
    declsOf ms n = concatMap (\lm => if lm.schema.name == n then lm.decls else []) ms

    markFlowCommits : (UpdateProgramDesc -> UpdateProgramDesc) -> FlowDecls -> FlowDecls
    markFlowCommits mark fd =
      let tagged = map (\(a, p) => (a, if elem p.name fd.commitNames then mark p else p)) fd.taggedPrograms in
      { taggedPrograms := tagged, programs := map snd tagged } fd

    markedOf : List LayerMarked -> Name -> List UpdateProgramDesc
    markedOf ms n = concatMap (\lm => if lm.schema.name == n then lm.marked else []) ms

