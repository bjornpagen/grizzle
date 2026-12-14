||| Den.Lower.Due: the two reads den's runtime polls, each the earliest first and at most `limit` rows, so a poll is one
||| bounded read and never a scan of the backlog:
|||
|||   <P>Due<Kind>(limit)  the tasks of a kind ClaimAttempt would claim now: a task never claimed whose due has come
|||                        (ClaimAttempt's first rule), or the attempt a requeue queued, unclaimed, whose due has come
|||                        (its again rule), of no Result; each with its root, task, due and the kind's input fields.
|||   <P>Expired(limit)    the claims whose lease passed with no end (LapseAttempt's to end): root, task, attempt,
|||                        until.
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

||| A kind's input over its Task row (atom 0): its input row (atom 1) and fields, and the next free atom's index.
inputParts : NodeInput o v -> (List AtomDesc, List ProjectedDesc, SafeNat)
inputParts NoInput = ([], [], safeNat 1)
inputParts (HasInput ti) =
  ( [inputAtom ti (attrOf (Fixed RTask) (safeNat 0) ColRoot) (attrOf (Fixed RTask) (safeNat 0) ColTask)]
  , map (\f => MkProjected f.name (HeadTerm (ExprAttribute (safeNat 1) f.name))) ti.fields, safeNat 2 )

||| A kind's input, as the lowered inputs hold it: a task kind's own; a finish has none.
kindInput : FlowInputs s -> KindIx s -> (List AtomDesc, List ProjectedDesc, SafeNat)
kindInput ins (TaskKindIx i) = inputParts (inputAt ins (TaskIx i))
kindInput _ (GroupFinishIx _) = ([], [], safeNat 1)
kindInput _ (RootFinishIx _) = ([], [], safeNat 1)

||| `<stem>Due<Kind>(limit)`. Both arms read the kind's Task row at atom 0, so its input row is atom 1 of either: the
||| first arm reads the Task alone; the again arm reads the Task and then the Requeue that queued its next attempt.
export
dueQuery : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> KindIx f.sigs -> Outcome QueryDesc
dueQuery at ns f ins k = mintComposed at f.stem f.sigs (DueQuery k) `andThen` \name =>
  let (inAtoms, inCols, requeueAt) = kindInput ins k in
  let task : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RTask) c} -> ExprDesc
      task c = attrOf (Fixed RTask) (safeNat 0) c
      theTask : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> List (BindingOf s)
      theTask = [Bind ColRoot (task ColRoot), Bind ColTask (task ColTask)]
      ofKind = atom ns RTask [Bind ColKind (kindValue ns TaskKinds (kindName f.sigs k))]
      -- a kind using a paused target is not due (ClaimAttempt would not claim it), nor a task of a paused root kind
      unpaused : List ExprDesc
      unpaused = [absent ns RPausedKind [Bind ColKind (task ColKind)], absent ns RPausedRoot [Bind ColRoot (task ColRoot)]]
        -- nor a task awaiting a fact
        ++ (case awaitingOf f of
          Unawaited => []
          Awaits => [absent ns RAwaiting theTask])
        -- nor a task of a kind one of whose resources has no free slot
        ++ (case boundingOf f of
          Unbounded => []
          Bounded => [absent ns RStarved [Bind ColKind (task ColKind)]])
      first = MkRule (ofKind :: inAtoms)
                ([ExprCompare CompareLe (task ColDue) now, absent ns RClaim theTask, absent ns RResult theTask] ++ unpaused)
                (MkNonEmpty (den ColRoot (task ColRoot)) (den ColTask (task ColTask) :: den ColDue (task ColDue) :: inCols))
      requeue : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RRequeue) c} -> ExprDesc
      requeue c = attrOf (Fixed RRequeue) requeueAt c
      again = MkRule (ofKind :: inAtoms ++ [atom ns RRequeue theTask])
                ([ ExprCompare CompareLe (requeue ColDue) now
                , absent ns RClaim (theTask ++ [Bind ColAttempt (requeue ColNext)]), absent ns RResult theTask ] ++ unpaused)
                (MkNonEmpty (den ColRoot (task ColRoot)) (den ColTask (task ColTask) :: den ColDue (requeue ColDue) :: inCols)) in
  Done (MkQuery name Many [limitParam] (bounded (MkNonEmpty first [again]) ColDue) [] [] PremiseNone)

||| `<stem>Expired(limit)`.
export
expiredQuery : JsonPath -> FlowNames -> (f : Flow) -> Outcome QueryDesc
expiredQuery at ns f = mintComposed at f.stem f.sigs ExpiredQuery `andThen` \name =>
  let claim : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RClaim) c} -> ExprDesc
      claim c = attrOf (Fixed RClaim) (safeNat 0) c
      rule = MkRule [MkAtom (SourceRelation (ns.relation RClaim)) []]
               [ ExprCompare CompareLt (claim ColUntil) now
               , absent ns RAttemptEnd [Bind ColRoot (claim ColRoot), Bind ColTask (claim ColTask), Bind ColAttempt (claim ColAttempt)] ]
               (MkNonEmpty (den ColRoot (claim ColRoot))
                 [den ColTask (claim ColTask), den ColAttempt (claim ColAttempt), den ColUntil (claim ColUntil)]) in
  -- `until < now` should range a seek on an index led by `until` (a walk from its head); Analysis.Index still counts
  -- equalities alone as a bound read (GZ0307 without it), so the scan is declared until it counts the range
  Done (MkQuery name Many [limitParam] (bounded (MkNonEmpty rule []) ColUntil) [] [ns.relation RClaim] PremiseNone)
