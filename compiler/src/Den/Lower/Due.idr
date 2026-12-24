||| Den.Lower.Due: the two reads den's runtime polls, each the earliest first and at most `limit` rows, so a poll is one
||| bounded read and never a scan of the backlog:
|||
|||   <P>Due<Kind>(limit)  the tasks of a kind ClaimAttempt would claim now: a task never claimed (ReadyFirst) or the
|||                        attempt a requeue queued, unclaimed (ReadyAgain), of no Result, whose due has come, unpaused,
|||                        not awaiting, not starved; each with its root, task, due and the kind's input fields. Both are
|||                        stored, so each arm is one walk of its relation's (kind, due) index from its head, merged.
|||   <P>Expired<Kind>(limit)  the live claims of a kind whose lease passed (LapseAttempt's to end): root, task,
|||                        attempt, until. A live claim is a Lease row (deleted by its attempt's end), so the read is
|||                        one walk of Lease's (kind, until) index from its head: O(log n + limit), whatever the history.
|||
||| Both read only rows of den's own relations, under the flow's writer, so the runtime holds no state between polls.
module Den.Lower.Due

import Data.List
import Data.List.Elem
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Payload
import Den.Lower.Schema

%default total

now : ExprDesc
now = ExprTransactionTime

||| A projected column of den's.
den : DenCol -> ExprDesc -> ProjectedDesc
den c e = MkProjected (colName c) (HeadTerm e)

||| The poll's bound: at most `limit` rows, the earliest first by `by`.
bounded : NonEmpty RuleDesc -> DenCol -> RelationExprDesc
bounded arms by = RelTake (RelOrder (RelRules arms) (MkNonEmpty (MkOrdering (colName by) Ascending) [])) (CountParam (paramName PLimit))

limitParam : ParamDesc
limitParam = typed (TypeScalar ScalarInt8) PLimit

||| A kind's input over its ready row (atom 0, ReadyFirst's or ReadyAgain's): its input row (atom 1) and fields.
inputParts : NodeInput o v -> (List AtomDesc, List ProjectedDesc)
inputParts NoInput = ([], [])
inputParts (HasInput ti) =
  ( [inputAtom ti (ExprAttribute (safeNat 0) (colName ColRoot)) (ExprAttribute (safeNat 0) (colName ColTask))]
  , map (\f => MkProjected f.name (HeadTerm (ExprAttribute (safeNat 1) f.name))) ti.fields )

||| A kind's input, as the lowered inputs hold it: a task kind's own; a finish has none.
kindInput : FlowInputs s -> KindIx s -> (List AtomDesc, List ProjectedDesc)
kindInput ins (TaskKindIx i) = inputParts (inputAt ins (TaskIx i))
kindInput _ (GroupFinishIx _) = ([], [])
kindInput _ (RootFinishIx _) = ([], [])

||| A read of the claim cycle, walked by key: it has no scans to state, so the query it makes states none, and a whole
||| read of a relation in it is refused by the analysis (GZ0307) rather than paid for.
public export
record KeyedRead where
  constructor MkKeyedRead
  name   : Name
  params : List ParamDesc
  body   : RelationExprDesc

export
keyedQuery : KeyedRead -> QueryDesc
keyedQuery r = MkQuery r.name Many r.params r.body [] [] PremiseNone

||| `<stem>Due<Kind>(limit)`: the kind's ready attempts, each arm by the equality on the kind and one range seek on `due`
||| after it, each with its input row (atom 1). It declares no scan.
export
dueQuery : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> KindIx f.sigs -> Outcome QueryDesc
dueQuery at ns f ins k = mintComposed at f.stem f.sigs (DueQuery k) `andThen` \name =>
  let (inAtoms, inCols) = kindInput ins k
      kind = kindValue ns TaskKinds (kindName f.sigs k)
      first : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RReadyFirst) c} -> ExprDesc
      first = attrOf (Fixed RReadyFirst) (safeNat 0)
      again : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RReadyAgain) c} -> ExprDesc
      again = attrOf (Fixed RReadyAgain) (safeNat 0)
      -- a kind using a paused target is not due (ClaimAttempt would not claim it), nor a task of a paused root kind,
      -- nor a task awaiting a fact, nor a task of a kind one of whose resources has no free slot; omit statically empty
      -- antijoins when this kind uses no pause targets, awaits no facts, or holds no resource seats
      kindAwaits : Bool
      kindAwaits = case k of
        TaskKindIx i => not (isNil (taskAt f.sigs i).awaits)
        GroupFinishIx _ => False
        RootFinishIx _ => False
      unpaused : ExprDesc -> ExprDesc -> List ExprDesc
      unpaused root task =
        (if isNil (kindTargets f.sigs k) then [] else [absent ns RPausedKind [Bind ColKind kind]])
        ++ [absent ns RPausedRoot [Bind ColRoot root]]
        ++ (if kindAwaits then [absent ns RAwaiting [Bind ColRoot root, Bind ColTask task]] else [])
        ++ (if isNil (kindResources f.sigs k) then [] else [absent ns RStarved [Bind ColKind kind]])
      firstArm = MkRule (atom ns RReadyFirst [Bind ColKind kind] :: inAtoms)
                   (ExprCompare CompareLe (first ColDue) now :: unpaused (first ColRoot) (first ColTask))
                   (MkNonEmpty (den ColRoot (first ColRoot)) (den ColTask (first ColTask) :: den ColDue (first ColDue) :: inCols))
      againArm = MkRule (atom ns RReadyAgain [Bind ColKind kind] :: inAtoms)
                   (ExprCompare CompareLe (again ColDue) now :: unpaused (again ColRoot) (again ColTask))
                   (MkNonEmpty (den ColRoot (again ColRoot)) (den ColTask (again ColTask) :: den ColDue (again ColDue) :: inCols)) in
  Done (keyedQuery (MkKeyedRead name [limitParam] (bounded (MkNonEmpty firstArm [againArm]) ColDue)))

||| `<stem>Expired<Kind>(limit)`: the kind's leases whose `until` passed, by the equality on the kind (a real fact of the
||| lease, its task's, held by LeaseKind) and one range seek on `until` after it. It declares no scan.
export
expiredQuery : JsonPath -> FlowNames -> (f : Flow) -> KindIx f.sigs -> Outcome QueryDesc
expiredQuery at ns f k = mintComposed at f.stem f.sigs (ExpiredQuery k) `andThen` \name =>
  let lease : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RLease) c} -> ExprDesc
      lease c = attrOf (Fixed RLease) (safeNat 0) c
      rule = MkRule [atom ns RLease [Bind ColKind (kindValue ns TaskKinds (kindName f.sigs k))]]
               [ExprCompare CompareLt (lease ColUntil) now]
               (MkNonEmpty (den ColRoot (lease ColRoot))
                 [den ColTask (lease ColTask), den ColAttempt (lease ColAttempt), den ColUntil (lease ColUntil)]) in
  Done (keyedQuery (MkKeyedRead name [limitParam] (bounded (MkNonEmpty rule []) ColUntil)))
