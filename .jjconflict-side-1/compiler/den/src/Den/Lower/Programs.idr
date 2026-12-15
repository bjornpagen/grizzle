<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `lowerFlows`, the pass that
=======
||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `expandFlows`, the pass that
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `expandFlows`, the pass that
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `expandFlows`, the pass that
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `expandFlows`, the pass that
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| expands an installation's flows into ordinary declarations of the schema description.
|||
||| Each program decides in the statement that writes, never on an earlier reading, and every row it writes is
||| guarded only by relations the program does not write and by its own absence, so its rows agree whatever order or
||| snapshot its statements run in:
|||
|||   ClaimAttempt(root, task, holder,  a Claim, only of a task with no Result, due (its Task's due for attempt 0, else
|||     lease)                          the due of the Requeue that queued it) and not claimed at that attempt; `holder`
|||                                     is a digest the caller mints per claim, the claim's to end. Reads back the
|||                                     holder's unended claim, another's, the task's Result, or when it is next due.
|||   CommitAttempt / FailAttempt       AttemptEnd(done | failed) and the task's Result, only for a claim whose lease
|||     (root, task, attempt, holder)   holds (until >= now), held by `holder`, not ended, of a task with no Result.
|||   RequeueAttempt(root, task,        AttemptEnd(how) and its Requeue, likewise only while the lease holds.
|||     attempt, how, delay)
|||   LapseAttempt(root, task, attempt) AttemptEnd(lapsed) and its Requeue due now, only once the lease has passed
|||                                     (until < now), never of a task with a Result.
|||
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
||| A claim writes its Lease beside its Claim (the live claim, its kind its task's), and every end deletes the attempt's
||| Lease in the statement that writes its AttemptEnd, under the same guards, so Lease holds exactly the claims no end
||| ended and Expired<Kind> walks it by key.
|||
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
||| `until >= now` and `until < now` are disjoint, so a lapse and an end of one attempt never both pass their guards at
||| one reading; across readings they meet on AttemptEnd's key (Den.Lower.Schema), and the loser's raised key or
||| inclusion is an expected conflict the module names, read back, never a refusal.
module Den.Lower.Programs

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
import Data.List.Elem
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
import Data.List.Elem
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
import Data.List.Elem
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
import Data.List.Elem
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Located
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Located
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Located
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Located
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema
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

%default total

-- Terms ------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
pRoot, pTask, pAttempt, pLease, pHow, pDelay, pHolder : Name
pRoot = word "root"
pTask = word "task"
pAttempt = word "attempt"
pLease = word "lease"
pHow = word "how"
pDelay = word "delay"
pHolder = word "holder"

aRoot, aTask, aAttempt, aDue, aNext, aUntil, aAt, aHow, aOutcome, aHolder : Name
aRoot = word "root"
aTask = word "task"
aAttempt = word "attempt"
aDue = word "due"
aNext = word "next"
aUntil = word "until"
aAt = word "at"
aHow = word "how"
aOutcome = word "outcome"
aHolder = word "holder"

now : ExprDesc
now = ExprTransactionTime

param : Name -> ExprDesc
param = ExprParam

||| An attribute of the rule's first (and only) atom.
own : Name -> ExprDesc
own = ExprAttribute 0

bind : Name -> ExprDesc -> BindingDesc
bind = MkBinding

||| The call's task: its root and task bound to the program's parameters.
theTask : List BindingDesc
theTask = [bind aRoot (param pRoot), bind aTask (param pTask)]

||| The call's attempt.
theAttempt : List BindingDesc
theAttempt = theTask ++ [bind aAttempt (param pAttempt)]

||| The call's attempt, as its holder claimed it: a worker ends only a claim it holds.
heldAttempt : List BindingDesc
heldAttempt = theAttempt ++ [bind aHolder (param pHolder)]

atom : FlowNames -> DenRelation -> List BindingDesc -> AtomDesc
atom ns r bs = MkAtom (SourceRelation (ns.relation r)) bs

absent : FlowNames -> DenRelation -> List BindingDesc -> ExprDesc
absent ns r bs = ExprAntijoin (SourceRelation (ns.relation r)) bs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
now : ExprDesc
now = ExprTransactionTime

||| Column `c` of the rule's first atom, over relation `r`.
own : (r : DenRelation) -> (c : DenCol) -> {auto 0 ok : HasCol (Fixed r) c} -> ExprDesc
own r = attrOf (Fixed r) (safeNat 0)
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

cmp : CompareOp -> ExprDesc -> ExprDesc -> ExprDesc
cmp = ExprCompare

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
col : Name -> ExprDesc -> ProjectedDesc
col n e = MkProjected n (HeadTerm e)

insert : FlowNames -> DenRelation -> NonEmpty RuleDesc -> ChangeDesc
insert ns r arms = MkChange ChangeInsert (ns.relation r) (TuplesExpr (RelRules arms)) []

one : a -> NonEmpty a
one x = MkNonEmpty x []

typed : TypeDesc -> Name -> ParamDesc
typed t n = MkParam n (ParamScalar t)

sha256, natural : TypeDesc
sha256 = TypeScalar ScalarSha256
natural = TypeScalar ScalarNatural

attemptParams : List ParamDesc
attemptParams = [typed sha256 pRoot, typed sha256 pTask, typed natural pAttempt]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| The call's task has no Result.
unresulted : FlowNames -> ExprDesc
unresulted ns = absent ns RResult theTask

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The success arm a program answers when another call ended its attempt first (Den.Lower.Schema's AlreadyEnded).
||| The primary keys' conflicts stay in DenModule's table until the description names a primary key's constraint.
alreadyEnded : Name
alreadyEnded = word "alreadyEnded"

-- Claim -------------------------------------------------------------------------------------------------------------

claimProgram : FlowNames -> UpdateProgramDesc
claimProgram ns =
  let until = ExprCompute FnPlusMillis [now, param pLease]
      first = MkRule [atom ns RTask theTask]
                [cmp CompareLe (own aDue) now, absent ns RClaim theTask, unresulted ns]
                (MkNonEmpty (col aRoot (param pRoot))
                  [col aTask (param pTask), col aAttempt (literalNatural "0"), col aHolder (param pHolder), col aUntil until])
      again = MkRule [atom ns RRequeue theTask]
                [ cmp CompareLe (own aDue) now
                , absent ns RClaim (theTask ++ [bind aAttempt (own aNext)]), unresulted ns ]
                (MkNonEmpty (col aRoot (param pRoot))
                  [col aTask (param pTask), col aAttempt (own aNext), col aHolder (param pHolder), col aUntil until])
      mine = MkRule [atom ns RClaim (theTask ++ [bind aHolder (param pHolder)])]
               [absent ns RAttemptEnd (theTask ++ [bind aAttempt (own aAttempt)])]
               (MkNonEmpty (col aAttempt (own aAttempt)) [col aUntil (own aUntil)])
      held = MkRule [atom ns RClaim theTask]
               [cmp CompareNe (own aHolder) (param pHolder), absent ns RAttemptEnd (theTask ++ [bind aAttempt (own aAttempt)])]
               (MkNonEmpty (col aAttempt (own aAttempt)) [col aUntil (own aUntil)])
      firstDue = MkRule [atom ns RTask theTask] [absent ns RClaim theTask] (one (col aDue (own aDue)))
      againDue = MkRule [atom ns RRequeue theTask] [absent ns RClaim (theTask ++ [bind aAttempt (own aNext)])]
               (one (col aDue (own aDue)))
      resulted = MkRule [atom ns RResult theTask] []
               (MkNonEmpty (col aAttempt (own aAttempt)) [col aOutcome (own aOutcome)]) in
  MkUpdateProgram (ns.program PClaim) ModeCall
    [typed sha256 pRoot, typed sha256 pTask, typed sha256 pHolder, typed natural pLease]
    (one (insert ns RClaim (MkNonEmpty first [again])))
    [ MkReadBack (word "claimed") (RelRules (one mine))
    , MkReadBack (word "held") (RelRules (one held))
    , MkReadBack (word "resulted") (RelRules (one resulted))
    , MkReadBack (word "due") (RelRules (MkNonEmpty firstDue [againDue])) ]
    []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The row a program writes for the call's task: its root and task, then the rest.
ofTheTask : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> List (OutOf s)
         -> NonEmpty (OutOf s)
ofTheTask cs = MkNonEmpty (Out ColRoot (param PRoot)) (Out ColTask (param PTask) :: cs)

-- Claim -------------------------------------------------------------------------------------------------------------

claimProgram : FlowNames -> Awaiting -> Bounding -> UpdateProgramDesc
claimProgram ns awaiting bounding =
  oneStratumProgram (ns.program PClaim) ModeCall
    [typed sha256 PRoot, typed sha256 PTask, typed sha256 PHolder, typed natural PLease]
    (MkNonEmpty (insert ns RClaim (MkNonEmpty first [again])) (insert ns RLease (MkNonEmpty firstLease [againLease]) :: holdChanges))
    [ MkReadBack (claimChannelName RbClaimed) (RelRules (one mine))
    , MkReadBack (claimChannelName RbHeld) (RelRules (one held))
    , MkReadBack (claimChannelName RbResulted) (RelRules (one resulted))
    , MkReadBack (claimChannelName RbDue) (RelRules (MkNonEmpty firstDue [againDue])) ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (expected ns CClaimOnce :: expected ns CLeaseOnce :: case bounding of { Unbounded => []; Bounded => [expected ns CHoldTurn] }) []
=======
    (case bounding of { Unbounded => []; Bounded => [expected ns CHoldTurn] }) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (case bounding of { Unbounded => []; Bounded => [expected ns CHoldTurn] }) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (case bounding of { Unbounded => []; Bounded => [expected ns CHoldTurn] }) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    until : ExprDesc
    until = plusMillis now (param PLease)
    -- a kind using a paused target is not claimed, nor a task of a root whose kind is paused (claims already held run on)
    unpaused : ExprDesc -> List ExprDesc
    unpaused kind = [absent ns RPausedKind [Bind ColKind kind], absent ns RPausedRoot [Bind ColRoot (param PRoot)]]
      -- nor a task whose awaited fact does not exist yet
      ++ (case awaiting of
        Unawaited => []
        Awaits => [absent ns RAwaiting theTask])
      -- nor a task of a kind one of whose resources has no free slot: a claim takes every slot it needs or none
      ++ (case bounding of
        Unbounded => []
        Bounded => [absent ns RStarved [Bind ColKind kind]])
    firstGuards : List ExprDesc
    firstGuards = [cmp CompareLe (own RTask ColDue) now, absent ns RClaim theTask, unresulted ns] ++ unpaused (own RTask ColKind)
    againGuards : List ExprDesc
    againGuards = [ cmp CompareLe (own RRequeue ColDue) now
                  , absent ns RClaim (withTask [Bind ColAttempt (own RRequeue ColNext)]), unresulted ns ]
                  ++ unpaused (attrOf (Fixed RTask) (safeNat 1) ColKind)
    -- each resource the kind needs (atom k) and its first free slot with that slot's free turn (k + 1, FirstFreeSlot
    -- called at the resource), held by the claimed attempt: one Hold a resource, under the claim's own guards, in the
    -- claim's statement
    holdRule : List AtomDesc -> List ExprDesc -> ExprDesc -> ExprDesc -> SafeNat -> SafeNat -> RuleOf (Fixed RHold)
    holdRule base gs kind attempt k ff =
      into RHold (base ++ [ atom ns RKindNeeds [Bind ColKind kind]
                        , MkAtom (SourceQuery (ns.relation RFirstFree)
                            [MkArgument (colName ColResource) (attrOf (Fixed RKindNeeds) k ColResource)] []) [] ])
        gs
        (ofTheTask [ Out ColAttempt attempt, Out ColResource (attrOf (Fixed RKindNeeds) k ColResource)
                   , Out ColSlot (attrOf (Fixed RFirstFree) ff ColSlot), Out ColTurn (attrOf (Fixed RFirstFree) ff ColTurn) ])
    holdChanges : List ChangeDesc
    holdChanges = case bounding of
      Unbounded => []
      Bounded => [insert ns RHold (MkNonEmpty
        (holdRule [atom ns RTask theTask] firstGuards (own RTask ColKind) (firstAttempt (param PRoot) (param PTask))
           (safeNat 1) (safeNat 2))
        [holdRule [atom ns RRequeue theTask, atom ns RTask theTask] againGuards (attrOf (Fixed RTask) (safeNat 1) ColKind)
           (own RRequeue ColNext) (safeNat 2) (safeNat 3)])]
    first : RuleOf (Fixed RClaim)
    first = into RClaim [atom ns RTask theTask] firstGuards
              (ofTheTask [ Out ColAttempt (firstAttempt (param PRoot) (param PTask)), Out ColHolder (param PHolder)
                         , Out ColUntil until ])
    again : RuleOf (Fixed RClaim)
    again = into RClaim [atom ns RRequeue theTask, atom ns RTask theTask] againGuards
              (ofTheTask [Out ColAttempt (own RRequeue ColNext), Out ColHolder (param PHolder), Out ColUntil until])
    -- the live claim beside each claim, under the claim's own guards: the attempt, its task's kind, holder and lease
    firstLease : RuleOf (Fixed RLease)
    firstLease = into RLease [atom ns RTask theTask] firstGuards
                   (ofTheTask [ Out ColAttempt (firstAttempt (param PRoot) (param PTask)), Out ColKind (own RTask ColKind)
                              , Out ColHolder (param PHolder), Out ColUntil until ])
    againLease : RuleOf (Fixed RLease)
    againLease = into RLease [atom ns RRequeue theTask, atom ns RTask theTask] againGuards
                   (ofTheTask [ Out ColAttempt (own RRequeue ColNext), Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind)
                              , Out ColHolder (param PHolder), Out ColUntil until ])
    mine : RuleDesc
    mine = MkRule [atom ns RClaim (withTask [Bind ColHolder (param PHolder)])]
             [cmp CompareGe (own RClaim ColUntil) now, absent ns RAttemptEnd (withTask [Bind ColAttempt (own RClaim ColAttempt)])]
             (MkNonEmpty (back ColAttempt (own RClaim ColAttempt)) [back ColUntil (own RClaim ColUntil)])
    held : RuleDesc
    held = MkRule [atom ns RClaim theTask]
             [cmp CompareNe (own RClaim ColHolder) (param PHolder), absent ns RAttemptEnd (withTask [Bind ColAttempt (own RClaim ColAttempt)])]
             (MkNonEmpty (back ColAttempt (own RClaim ColAttempt)) [back ColUntil (own RClaim ColUntil)])
    firstDue : RuleDesc
    firstDue = MkRule [atom ns RTask theTask] [absent ns RClaim theTask] (one (back ColDue (own RTask ColDue)))
    againDue : RuleDesc
    againDue = MkRule [atom ns RRequeue theTask] [absent ns RClaim (withTask [Bind ColAttempt (own RRequeue ColNext)])]
                 (one (back ColDue (own RRequeue ColDue)))
    resulted : RuleDesc
    resulted = MkRule [atom ns RResult theTask] []
                 (MkNonEmpty (back ColAttempt (own RResult ColAttempt)) [back ColOutcome (own RResult ColOutcome)])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

-- Ends --------------------------------------------------------------------------------------------------------------

||| What every end reads back: the attempt's end, whoever made it (its `at` is now when this call made it).
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
endedBack : FlowNames -> ReadBackDesc
endedBack ns = MkReadBack (word "ended") (RelRules (one (MkRule [atom ns RAttemptEnd theAttempt] []
  (MkNonEmpty (col aHow (own aHow)) [col aAt (own aAt)]))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======

-- Ends --------------------------------------------------------------------------------------------------------------

||| `<stem>Ended(root, task, attempt) -> (how)`: the attempt's end, whoever made it, read after a commit through a load
||| (a load reads nothing back) for what the end came to: ended `how`, or the holder's lease passed where none is.
endedQuery : FlowNames -> QueryDesc
endedQuery ns = MkQuery (ns.relation REnded) Many [typed sha256 PRoot, typed sha256 PTask, typed sha256 PAttempt]
  (RelRules (one (MkRule [atom ns RAttemptEnd theAttempt] [] (one (MkProjected (colName ColHow) (HeadTerm (own RAttemptEnd ColHow)))))))
  [] [] PremiseNone

||| What every end reads back: the attempt's end, whoever made it (its `at` is now when this call made it).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| Which claim an end is written for: the holder's own (commit, fail, requeue: the lease is its holder's, so a worker
||| ends only a claim it holds), or the attempt's whoever holds it (a lapse, once its lease has passed).
data Ender = ByHolder | ByAnyone

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
claimOf : Ender -> List BindingDesc
=======
claimOf : Ender -> List (BindingOf (Fixed RClaim))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
claimOf : Ender -> List (BindingOf (Fixed RClaim))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
claimOf : Ender -> List (BindingOf (Fixed RClaim))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
claimOf : Ender -> List (BindingOf (Fixed RClaim))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
claimOf ByHolder = heldAttempt
claimOf ByAnyone = theAttempt

paramsOf : Ender -> List ParamDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
paramsOf ByHolder = attemptParams ++ [typed sha256 pHolder]
paramsOf ByAnyone = attemptParams

||| The end row: this attempt, ended `how`, guarded by `lease` and the attempt's own absence of an end. A claim with no
||| end belongs to an unresulted task (a Result's attempt is ended, and a later claim follows a requeueing end), so the
||| row reads no relation a sibling change writes.
endRule : FlowNames -> Ender -> ExprDesc -> ExprDesc -> RuleDesc
endRule ns e lease how = MkRule [atom ns RClaim (claimOf e)]
  [lease, absent ns RAttemptEnd theAttempt]
  (MkNonEmpty (col aRoot (param pRoot)) [col aTask (param pTask), col aAttempt (param pAttempt), col aHow how])

holds, passed : ExprDesc
holds = cmp CompareGe (own aUntil) now
passed = cmp CompareLt (own aUntil) now

||| A result's end: AttemptEnd(outcome) and Result(outcome) under the holder's lease. The Result is guarded by its own
||| absence alone; if the attempt was already ended otherwise, its ResultOfEnd is the expected conflict AlreadyEnded.
resultProgram : FlowNames -> DenProgram -> How -> UpdateProgramDesc
resultProgram ns p h =
  let outcome = ExprLiteral (howValue ns h)
      result = MkRule [atom ns RClaim heldAttempt] [holds, unresulted ns]
                 (MkNonEmpty (col aRoot (param pRoot))
                   [col aTask (param pTask), col aAttempt (param pAttempt), col aOutcome outcome]) in
  MkUpdateProgram (ns.program p) ModeCall (paramsOf ByHolder)
    (MkNonEmpty (insert ns RAttemptEnd (one (endRule ns ByHolder holds outcome))) [insert ns RResult (one result)])
    [endedBack ns]
    [MkExpected (ns.constraint CResultOfEnd) alreadyEnded]

||| A requeueing end: AttemptEnd(how) and its Requeue, due `due`, under the guard `lease` of the claim `e` names.
requeueing : FlowNames -> DenProgram -> Ender -> List ParamDesc -> ExprDesc -> ExprDesc -> ExprDesc -> UpdateProgramDesc
requeueing ns p e ps lease how due =
  let requeue = MkRule [atom ns RClaim (claimOf e)] [lease, absent ns RRequeue theAttempt, unresulted ns]
                  (MkNonEmpty (col aRoot (param pRoot))
                    [col aTask (param pTask), col aAttempt (param pAttempt), col aDue due]) in
  MkUpdateProgram (ns.program p) ModeCall (paramsOf e ++ ps)
    (MkNonEmpty (insert ns RAttemptEnd (one (endRule ns e lease how))) [insert ns RRequeue (one requeue)])
    [endedBack ns]
    [MkExpected (ns.constraint CRequeueOfEnd) alreadyEnded]

||| The ends a live attempt asks for itself, never `lapsed` (the lapse program's alone).
asked : NonEmpty How
asked = MkNonEmpty Spent [Transient, Later, Fenced]

requeueProgram : FlowNames -> UpdateProgramDesc
requeueProgram ns =
  let howType = TypeEnum (ns.enumeration EHow) (SubsetSome (neMap howName asked)) in
  requeueing ns PRequeue ByHolder [typed howType pHow, typed natural pDelay] holds (param pHow)
    (ExprCompute FnPlusMillis [now, param pDelay])

lapseProgram : FlowNames -> UpdateProgramDesc
lapseProgram ns = requeueing ns PLapse ByAnyone [] passed (ExprLiteral (howValue ns Lapsed)) now
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| The kind test over atom 1 (the task's row): an equality per kind, a disjunction of several (N-KEYS' one key seek).
kindSelection : FlowNames -> KindGuard -> List ExprDesc
kindSelection _ AnyKind = []
kindSelection ns (OfKinds (MkNonEmpty k ks)) = case ks of
    [] => [isKind k]
    _ => [ExprOr (MkNonEmpty (isKind k) (map isKind ks))]
  where
    isKind : Name -> ExprDesc
    isKind n = ExprCompare CompareEq (attrOf (Fixed RTask) (safeNat 1) ColKind) (kindValue ns TaskKinds n)

||| The end row: this attempt, ended `how`, guarded by `lease`, the attempt's own absence of an end and its kind guard. A
||| claim with no end belongs to an unresulted task (a Result's attempt is ended, and a later claim follows a requeueing
||| end), so the row reads no relation a sibling change writes.
endRule : FlowNames -> Ender -> ExprDesc -> ExprDesc -> KindGuard -> RuleOf (Fixed RAttemptEnd)
endRule ns e lease how g = into RAttemptEnd (atom ns RClaim (claimOf e) :: kindAtoms ns g)
  ([lease, absent ns RAttemptEnd theAttempt] ++ kindSelection ns g)
  (ofTheTask [Out ColAttempt (param PAttempt), Out ColHow how])

||| The end of the attempt's lease: its Lease row deleted under the end's own guards (the claim `e` names, `lease`, the
||| attempt's absence of an end, the kind guard), so it leaves exactly when the attempt's AttemptEnd is written.
leaseEnd : FlowNames -> Ender -> ExprDesc -> KindGuard -> ChangeDesc
leaseEnd ns e lease g = oneBranch ChangeDelete (ns.relation RLease)
  (TuplesExpr (RelRules (one (ruleDesc (into RLease (atom ns RClaim (claimOf e) :: kindAtoms ns g)
    ([lease, absent ns RAttemptEnd theAttempt] ++ kindSelection ns g) (ofTheTask [Out ColAttempt (param PAttempt)])))))) []

holds, passed : ExprDesc
holds = cmp CompareGe (own RClaim ColUntil) now
passed = cmp CompareLt (own RClaim ColUntil) now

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
    ([holds, unresulted ns] ++ kindSelection ns g)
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

||| A result's end: AttemptEnd(outcome) and Result(outcome) under the holder's lease, and the seat's release where it may
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| end an exclusive root. The Result is guarded by its own absence alone; if the attempt was already ended otherwise,
||| its ResultOfEnd is the expected conflict AlreadyEnded.
resultChanges : FlowNames -> Bounding -> KindGuard -> Releasing -> OutcomeHow -> NonEmpty ChangeDesc
resultChanges ns b g rel h =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
            ([lease, unresulted ns] ++ kindSelection ns g)
            (MkNonEmpty (Out ColRoot (param PRoot)) [Out ColFlow fv])))))) []]
    else []

resultChanges : FlowNames -> Bounding -> Closing -> (ending : List Name) -> KindGuard -> Releasing -> OutcomeHow -> NonEmpty ChangeDesc
resultChanges ns b cl ending g rel h =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let outcome = ExprLiteral (howValue ns (Resulted h))
      result = into RResult [atom ns RClaim heldAttempt, atom ns RTask theTask] ([holds, unresulted ns] ++ kindSelection ns g)
                 (ofTheTask [Out ColAttempt (param PAttempt), Out ColOutcome outcome, Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind)]) in
  MkNonEmpty (insert ns RAttemptEnd (one (endRule ns ByHolder holds outcome g)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (leaseEnd ns ByHolder holds g :: insert ns RResult (one result) :: release rel ++ holdReleases ns b ByHolder holds g)
=======
    (leaseEnd ns ByHolder holds g :: insert ns RResult (one result) :: release rel ++ holdReleases ns b ByHolder holds g
       ++ openEnds ns cl (atom ns RClaim heldAttempt) holds g ending)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (leaseEnd ns ByHolder holds g :: insert ns RResult (one result) :: release rel ++ holdReleases ns b ByHolder holds g
       ++ openEnds ns cl (atom ns RClaim heldAttempt) holds g ending)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (leaseEnd ns ByHolder holds g :: insert ns RResult (one result) :: release rel ++ holdReleases ns b ByHolder holds g
       ++ openEnds ns cl (atom ns RClaim heldAttempt) holds g ending)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    release : Releasing -> List ChangeDesc
    release Holds = []
    release Releases = [releaseChange ns g]

||| The flow's untyped failure, `<stem>FailAttempt`, of the kinds that never fail with a value alone (the task's kind
||| one of them: a kind that fails with a value fails through its own typed end, never without its value). None when
||| every kind fails with a value.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
failProgram : FlowNames -> Flow -> List UpdateProgramDesc
failProgram ns f = case filter untyped (failureKinds f) of
    [] => []
    (k :: ks) =>
      [oneStratumProgram (ns.program PFail) ModeCall (paramsOf ByHolder) (resultChanges ns (boundingOf f) (OfKinds (MkNonEmpty (fst k) (map fst ks))) (releasingOf f (map fst (k :: ks))) Failed_) (holderBacks ns)
        [expected ns CResultOfEnd] []]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
failProgram : FlowNames -> Closing -> Flow -> List UpdateProgramDesc
failProgram ns cl f = case filter untyped (failureKinds f) of
    [] => []
    (k :: ks) =>
      [oneStratumProgram (ns.program PFail) ModeCall (paramsOf ByHolder) (resultChanges ns (boundingOf f) cl (map fst (k :: ks)) (OfKinds (MkNonEmpty (fst k) (map fst ks))) (releasingOf f (map fst (k :: ks))) Failed_) (holderBacks ns)
        [] []]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A leaf of a by-arm spawn's bind: as an edge's, or an attribute the matched arm carries (the commit's parameter of
||| that name: the arm's fields are parameters of the arm's own commit).
armLeaf : SafeNat -> Leaf True ArmElement -> ExprDesc
armLeaf inAt (FromInput n) = ExprAttribute inAt n
armLeaf _ (FromOutput n) = ExprParam n
armLeaf _ (FromArmAttribute n) = ExprParam n
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

||| The end of kind `k` (of arm `arm`), `<stem><Commit|Fail><k>[<Tag>](root, task, attempt, holder, v1..vn[, a1..am])`:
||| AttemptEnd and Result under the holder's lease, its value row (each field its parameter, the tag this arm's), the
||| arm's row when the arm carries fields, and, for a done end, each edge leaving the kind (a task kind's, or a group's at
||| its finish): every EdgeOne spawn and every spawn of the matching arm of a by-arm edge, through Den.Lower.Spawn in
||| the source's group (a task's own; a group's parent), bound from the source's input, output and arm.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
commitProgram : JsonPath -> FlowNames -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> End -> Lookup TaskOutput
             -> KindIx f.sigs -> CommitArms -> Outcome UpdateProgramDesc
commitProgram at ns f app inputs end output ix arms =
  unlowered `andThen` \through =>
  mintComposed at f.stem f.sigs (EndProgram ix end (map (armTag . snd) arms)) `andThen` \name =>
  let outFields = lookupElim [] (.fields) output
      armFields' = concatMap (armFields . snd) arms
      claim = atom ns RClaim heldAttempt
      guards = [holds, unresulted ns]
      rows = lookupElim [] (outputChanges claim guards) output ++ map (seqChange claim guards) (lookupElim [] (.sequences) output)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
commitProgram : JsonPath -> FlowNames -> Closing -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> End -> Lookup TaskOutput
             -> KindIx f.sigs -> CommitArms -> Outcome UpdateProgramDesc
commitProgram at ns cl f app inputs end output ix arms =
  unlowered `andThen` \through =>
  mintComposed at f.stem f.sigs (EndProgram ix end (map (armTag . snd) arms)) `andThen` \name =>
  gatherAll armParamsOf arms `andThen` \armPss =>
  let armPs = concat armPss
      outFields = lookupElim [] (.fields) output
      claim = atom ns RClaim heldAttempt
      guards = [holds, unresulted ns]
      rows = lookupElim [] (outputChanges armPs claim guards) output ++ map (seqChange claim guards) (lookupElim [] (.sequences) output)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (atoms, group) = locusOf claim
      site = MkSite atoms guards (param PRoot)
      edges = case end of
        Commits => kindEdges f ix
        Fails => [] in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  gatherAll (edgeRows site group) edges `andThen` \spawned =>
  let MkNonEmpty c cs = resultChanges ns (boundingOf f) AnyKind (releasingOf f [k]) (endHow end) in
=======
  gatherAll (edgeRows armPs site group) edges `andThen` \spawned =>
  let MkNonEmpty c cs = resultChanges ns (boundingOf f) cl [k] AnyKind (releasingOf f [k]) (endHow end) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  gatherAll (edgeRows armPs site group) edges `andThen` \spawned =>
  let MkNonEmpty c cs = resultChanges ns (boundingOf f) cl [k] AnyKind (releasingOf f [k]) (endHow end) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  let (appParams, appChanges, appReads, appExpected) = through
      seqs = lookupElim [] (.sequences) output
      seqParams = map (\q => MkParam q.field (ParamRelation (MkNonEmpty (MkAttribute (colName ColPosition) natural)
                    (MkAttribute (colName ColPrior) natural :: neToList q.elements)))) seqs in
  Done (oneStratumProgram name ModeCall
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (paramsOf ByHolder ++ map (\fd => MkParam fd.name (ParamScalar fd.type)) (outFields ++ armFields') ++ seqParams ++ appParams)
    (MkNonEmpty c (cs ++ rows ++ changesOf (concat spawned) ++ appChanges)) (holderBacks ns ++ appReads)
    (expected ns CResultOfEnd :: appExpected) [])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
    (paramsOf ByHolder ++ map (\fd => MkParam fd.name (ParamScalar fd.type)) outFields
       ++ map (\(_, fd, q) => MkParam q (ParamScalar fd.type)) armPs ++ seqParams ++ appParams)
    (MkNonEmpty c (cs ++ rows ++ changesOf (concat spawned) ++ appChanges)) (holderBacks ns ++ appReads)
    appExpected [])
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  gatherAll (edgeRows armPs site group) edges `andThen` \spawned =>
  let MkNonEmpty c cs = resultChanges ns (boundingOf f) cl [k] AnyKind (releasingOf f [k]) (endHow end) in
  let (mode, appParams, appChanges, appReads, appExpected) = through
      seqs = lookupElim [] (.sequences) output
      seqParams = map (\q => MkParam q.field (ParamRelation (MkNonEmpty (MkAttribute (colName ColPosition) natural)
                    (MkAttribute (colName ColPrior) natural :: neToList q.elements)))) seqs in
  -- a commit through a load is a load (its relations staged by COPY), which reads nothing back: its end is read after
  -- it by the flow's Ended query
  Done (oneStratumProgram name mode
    (paramsOf ByHolder ++ map (\fd => MkParam fd.name (ParamScalar fd.type)) outFields
       ++ map (\(_, fd, q) => MkParam q (ParamScalar fd.type)) armPs ++ seqParams ++ appParams)
    (MkNonEmpty c (cs ++ rows ++ changesOf (concat spawned) ++ appChanges))
    (case mode of { ModeCall => holderBacks ns ++ appReads; ModeLoad => [] })
    appExpected [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    k : Name
    k = kindName f.sigs ix

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    armParamsOf : (OutputTag, OutputArm) -> Outcome (List ArmParam)
    armParamsOf (t, a) = gatherAll (\fd => case armParamName t.field fd.name of
        Found q => Done (t.field, fd, q)
        Missing => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))) (armFields a)

    -- the parameter of field `fld`'s arm attribute `n`
    armParamOf : List ArmParam -> Name -> Name -> Name
    armParamOf ps fld n = case findFirst (\(f', fd, _) => f' == fld && fd.name == n) ps of
      Found (_, _, q) => q
      Missing => n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    refuseAt : Unimplemented -> Outcome b
    refuseAt what = Refused (one (MkRefusal (InDescription at) (NotImplemented what)))

    -- An app change of the end's commit, guarded as den's own rows are: each of its rules also reads the holder's claim
    -- at the call's attempt, its lease holding, the attempt not ended, the task not resulted, so a commit whose lease
    -- was lost writes none of the app's rows either. A change of the call's rows (a relation parameter) becomes one
    -- rule over them; a change of another form, which no claim can guard, is refused by name.
    guardApp : Name -> List ParamDesc -> ChangeDesc -> Outcome ChangeDesc
    guardApp u ps (MkChange ChangeInsert (TargetRelation rel) (MkNonEmpty (MkBranchDesc (TuplesExpr (RelRules rules)) gs) [])) =
      Done (oneBranch ChangeInsert rel (TuplesExpr (RelRules (neMap guardRule rules))) gs)
      where
        guardRule : RuleDesc -> RuleDesc
        guardRule (MkRule as sel proj) = case mkSafeNat (length as) of
          IsSafeNat i => MkRule (as ++ [atom ns RClaim heldAttempt])
            (sel ++ [ cmp CompareGe (attrOf (Fixed RClaim) i ColUntil) now, absent ns RAttemptEnd theAttempt, unresulted ns ])
            proj
          TooLarge => MkRule as sel proj
    guardApp u ps (MkChange ChangeInsert (TargetRelation rel) (MkNonEmpty (MkBranchDesc (TuplesParam q) gs) [])) =
      case findFirst (\p => p.name == q) ps of
        Found (MkParam _ (ParamRelation h)) =>
          Done (oneBranch ChangeInsert rel (TuplesExpr (RelRules (one (MkRule
            [MkAtom (SourceRelationParam q) [], atom ns RClaim heldAttempt]
            [ cmp CompareGe (attrOf (Fixed RClaim) (safeNat 1) ColUntil) now, absent ns RAttemptEnd theAttempt, unresulted ns ]
            (neMap (\a => MkProjected a.name (HeadTerm (ExprAttribute (safeNat 0) a.name))) h))))) gs)
        _ => refuseAt (DenCommitChangeReadsNoParameter k u rel q)
    guardApp u _ (MkChange _ (TargetRelation rel) _) =
      refuseAt (DenCommitChangeUnguarded k u rel)
    -- the layer's request targets are resolved to their relations before any flow lowers (Den.Lower.Requests)
    guardApp _ _ (MkChange _ _ _) = Internal (MkIce InDenLower (Missed (LookupKind DeclFlow)))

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

    -- What a kind's done end writes beside den's facts, through the app's update program of the flow's writer in the
    -- same call: that program's parameters, changes, read-backs and expected conflicts, joined to the end's (Commits
    -- only: a failure writes nothing of the app's). A clock-bound parameter, a load, a program the layer does not
    -- declare, and a parameter named as one of the end's are refused by name.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
    unlowered : Outcome (List ParamDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc)
    unlowered =
      let refuse' = \what => the (Outcome (List ParamDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc))
                                (Refused (one (MkRefusal (InDescription at) (NotImplemented what)))) in
      case kindCommit f.sigs ix of
        CommitsNothing => Done ([], [], [], [])
        Through u clock => case end of
          Fails => Done ([], [], [], [])
          Commits => case findFirst (\p => p.name == u) app of
            Missing => Refused (one (MkRefusal (InDescription at) (UnknownDeclaration DeclUpdateProgram u.text NoNearest)))
            Found p => case p.mode of
              ModeLoad => refuse' (DenCommitThroughLoad k u)
              ModeCall =>
=======
    unlowered : Outcome (ProgramMode, List ParamDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc)
    unlowered =
      let refuse' = \what => the (Outcome (ProgramMode, List ParamDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc))
                                (Refused (one (MkRefusal (InDescription at) (NotImplemented what)))) in
      case kindCommit f.sigs ix of
        CommitsNothing => Done (ModeCall, [], [], [], [])
        Through u clock => case end of
          Fails => Done (ModeCall, [], [], [], [])
          Commits => case findFirst (\p => p.name == u) app of
            Missing => Refused (one (MkRefusal (InDescription at) (UnknownDeclaration DeclUpdateProgram u.text NoNearest)))
            Found p =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                -- each clock binding a scalar parameter of the program, read as the call's database clock instead
                gatherAll (clockOf u p.params) clock `andThen` \clocks =>
                let params = filter (\q => not (any (\(n, _) => n == q.name) clocks)) p.params
                    mine = map paramName [PRoot, PTask, PAttempt, PHolder] ++ map (.name) (lookupElim [] (.fields) output)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                             ++ map (.name) (concatMap (armFields . snd) arms)
=======
                             ++ concatMap (\(t, a) => concatMap (\fd => lookupElim [] (\q => [q]) (armParamName t.field fd.name)) (armFields a)) arms
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                             ++ concatMap (\(t, a) => concatMap (\fd => lookupElim [] (\q => [q]) (armParamName t.field fd.name)) (armFields a)) arms
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                             ++ concatMap (\(t, a) => concatMap (\fd => lookupElim [] (\q => [q]) (armParamName t.field fd.name)) (armFields a)) arms
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                             ++ map (.field) (lookupElim [] (.sequences) output) in
                case filter (\q => any (\m => caseless m.text == caseless q.name.text) mine) params of
                  (q :: _) => refuse' (DenCommitParameterOfEnd k u q.name)
                  [] => case p.strata of
                    MkNonEmpty (MkStratumDesc [] pcs) [] =>
                      gatherAll (\c => guardApp u params c `andThen` rq_change (clockWalk clocks)) (neToList pcs) `andThen` \cs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
                        Done (params, cs, p.reads, p.expected)
=======
                        Done (p.mode, params, cs, p.reads, p.expected)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    _ => refuse' (DenCommitStrata k u)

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    outputChanges : AtomDesc -> List ExprDesc -> TaskOutput -> List ChangeDesc
    outputChanges claim guards o =
=======
    outputChanges : List ArmParam -> AtomDesc -> List ExprDesc -> TaskOutput -> List ChangeDesc
    outputChanges armPs claim guards o =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    outputChanges : List ArmParam -> AtomDesc -> List ExprDesc -> TaskOutput -> List ChangeDesc
    outputChanges armPs claim guards o =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    outputChanges : List ArmParam -> AtomDesc -> List ExprDesc -> TaskOutput -> List ChangeDesc
    outputChanges armPs claim guards o =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let owner = \cols => insertComposed SValueOwner o.relation (one (intoComposed SValueOwner [claim] guards (ofTheTask cols))) in
      let tagCol : {0 sh : ComposedShape} -> (OutputTag, OutputArm) -> OutOf (Composed sh)
          tagCol (t, a) = OutField t.field (ExprLiteral (ValueTyped (TypeEnum t.enumeration SubsetEvery) (armTag a).text))
          armRow : (OutputTag, OutputArm) -> List ChangeDesc
          armRow (t, a) = case a of
            BareArm _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            FieldArm _ r fs => [insertComposed SArm r (one (intoComposed SArm [claim] guards (ofTheTask (tagCol (t, a) :: fieldOuts (neToList fs)))))] in
=======
            FieldArm _ r fs => [insertComposed SArm r (one (intoComposed SArm [claim] guards (ofTheTask (tagCol (t, a)
                                   :: map (\fd => OutField fd.name (ExprParam (armParamOf armPs t.field fd.name))) (neToList fs)))))] in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            FieldArm _ r fs => [insertComposed SArm r (one (intoComposed SArm [claim] guards (ofTheTask (tagCol (t, a)
                                   :: map (\fd => OutField fd.name (ExprParam (armParamOf armPs t.field fd.name))) (neToList fs)))))] in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            FieldArm _ r fs => [insertComposed SArm r (one (intoComposed SArm [claim] guards (ofTheTask (tagCol (t, a)
                                   :: map (\fd => OutField fd.name (ExprParam (armParamOf armPs t.field fd.name))) (neToList fs)))))] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      owner (fieldOuts o.fields ++ map tagCol arms) :: concatMap armRow arms

    -- The spawns an edge makes at this end, numbered across the edge: each with the atoms it adds to the end's (an
    -- each-spawn's sequence parameter), what names it beside its number (the element's position), and its binds.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    spawnsOf : SafeNat -> (e : Edge f.sigs)
            -> Outcome (List (List AtomDesc, List ExprDesc, Env (fieldNames (nodeInput f.sigs e.to)) Bound))
    spawnsOf elAt e = gatherAll one' (neToList e.spawns) `andThen` \ls => Done (concat ls)
=======
    spawnsOf : List ArmParam -> SafeNat -> (e : Edge f.sigs)
            -> Outcome (List (List AtomDesc, List ExprDesc, Env (fieldNames (nodeInput f.sigs e.to)) Bound))
    spawnsOf armPs elAt e = gatherAll one' (neToList e.spawns) `andThen` \ls => Done (concat ls)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    spawnsOf : List ArmParam -> SafeNat -> (e : Edge f.sigs)
            -> Outcome (List (List AtomDesc, List ExprDesc, Env (fieldNames (nodeInput f.sigs e.to)) Bound))
    spawnsOf armPs elAt e = gatherAll one' (neToList e.spawns) `andThen` \ls => Done (concat ls)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    spawnsOf : List ArmParam -> SafeNat -> (e : Edge f.sigs)
            -> Outcome (List (List AtomDesc, List ExprDesc, Env (fieldNames (nodeInput f.sigs e.to)) Bound))
    spawnsOf armPs elAt e = gatherAll one' (neToList e.spawns) `andThen` \ls => Done (concat ls)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          (_ :: _, Found (_, a)) => gatherAll (\bs => bind bs (armLeaf (safeNat 2)) `andThen` \env => Done ([], [], env))
                   (concatMap (\(MkArmSpawn tag bss) => if tag == armTag a then neToList bss else []) (neToList armSpawns))

    edgeRows : Site -> ExprDesc -> Edge f.sigs -> Outcome Rows
    -- The element atom stands after the site's atoms: its index is their count, in the description's safe range.
    edgeRows site group e = case mkSafeNat (length site.atoms) of
      TooLarge => Internal (MkIce InDenLower (Unadmitted (AdmittedRange (SubjectNode at))))
      IsSafeNat elAt => spawnsOf elAt e `andThen` \sps =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          (_ :: _, Found (_, a)) => gatherAll (\bs => bind bs (armLeaf (armParamOf armPs fld) (safeNat 2)) `andThen` \env => Done ([], [], env))
                   (concatMap (\(MkArmSpawn tag bss) => if tag == armTag a then neToList bss else []) (neToList armSpawns))

    edgeRows : List ArmParam -> Site -> ExprDesc -> Edge f.sigs -> Outcome Rows
    -- The element atom stands after the site's atoms: its index is their count, in the description's safe range.
    edgeRows armPs site group e = case mkSafeNat (length site.atoms) of
      TooLarge => Internal (MkIce InDenLower (Unadmitted (AdmittedRange (SubjectNode at))))
      IsSafeNat elAt => spawnsOf armPs elAt e `andThen` \sps =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        gatherAll (\(i, (extra, ix, bs)) =>
            spawnNode at ns f inputs ({ atoms $= (++ extra) } site) f.sigs.nGroups group (childId e.name i ix) e.to bs)
          (zip (rangeFrom 0 (length sps)) sps) `andThen` \rs => Done (concat rs)

||| Every kind's own ends: its commits (one a kind, or one an arm of a kind whose output has a tagged field) and, for
||| a kind that fails with a value, its typed failures likewise. A kind that never fails with a value fails through
||| the flow's FailAttempt.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
commitPrograms : JsonPath -> FlowNames -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> FlowOutputs f.sigs
              -> Outcome (List UpdateProgramDesc)
commitPrograms at ns f app inputs outputs =
=======
commitPrograms : JsonPath -> FlowNames -> Closing -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> FlowOutputs f.sigs
              -> Outcome (List UpdateProgramDesc)
commitPrograms at ns cl f app inputs outputs =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
commitPrograms : JsonPath -> FlowNames -> Closing -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> FlowOutputs f.sigs
              -> Outcome (List UpdateProgramDesc)
commitPrograms at ns cl f app inputs outputs =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
commitPrograms : JsonPath -> FlowNames -> Closing -> (f : Flow) -> List UpdateProgramDesc -> FlowInputs f.sigs -> FlowOutputs f.sigs
              -> Outcome (List UpdateProgramDesc)
commitPrograms at ns cl f app inputs outputs =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  both (gatherAll (\k => ofValue Commits k (outputAt outputs k)) (kinds f.sigs))
       (gatherAll (\k => ofFailure k (failureAt outputs k)) (kinds f.sigs))
  `andThen` \(cs, fs) => Done (concat cs ++ concat fs)
  where
    ofValue : End -> KindIx f.sigs -> LoweredValue v -> Outcome (List UpdateProgramDesc)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    ofValue end k NoValue = mapOutcome (\p => [p]) (commitProgram at ns f app inputs end Missing k [])
    ofValue end k (HasValue o) = gatherAll (commitProgram at ns f app inputs end (Found o) k) (armCombos o.tags)
=======
    ofValue end k NoValue = mapOutcome (\p => [p]) (commitProgram at ns cl f app inputs end Missing k [])
    ofValue end k (HasValue o) = gatherAll (commitProgram at ns cl f app inputs end (Found o) k) (armCombos o.tags)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ofValue end k NoValue = mapOutcome (\p => [p]) (commitProgram at ns cl f app inputs end Missing k [])
    ofValue end k (HasValue o) = gatherAll (commitProgram at ns cl f app inputs end (Found o) k) (armCombos o.tags)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ofValue end k NoValue = mapOutcome (\p => [p]) (commitProgram at ns cl f app inputs end Missing k [])
    ofValue end k (HasValue o) = gatherAll (commitProgram at ns cl f app inputs end (Found o) k) (armCombos o.tags)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    ofFailure : KindIx f.sigs -> LoweredFailure x -> Outcome (List UpdateProgramDesc)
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

||| A requeueing end's changes over the claim `e` names under `lease`: AttemptEnd(how) and the Requeue rows
||| `requeues` gives for the kinds it requeues; for the once kinds AttemptEnd and Result failed; the lease's end and the
||| holds' releases for every kind.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
retryEnds : FlowNames -> Bounding -> Retries -> Ender -> ExprDesc -> ExprDesc -> (KindGuard -> NonEmpty (RuleOf (Fixed RRequeue)))
         -> NonEmpty ChangeDesc
retryEnds ns b EveryKindRetries e lease how requeues =
  MkNonEmpty (insert ns RAttemptEnd (one (endRule ns e lease how AnyKind)))
    (leaseEnd ns e lease AnyKind :: insert ns RRequeue (requeues AnyKind) :: holdReleases ns b e lease AnyKind)
retryEnds ns b (SomeOnce os rest) e lease how requeues =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
retryEnds : FlowNames -> Bounding -> Closing -> Retries -> Ender -> ExprDesc -> ExprDesc -> (KindGuard -> NonEmpty (RuleOf (Fixed RRequeue)))
         -> NonEmpty ChangeDesc
retryEnds ns b _ EveryKindRetries e lease how requeues =
  MkNonEmpty (insert ns RAttemptEnd (one (endRule ns e lease how AnyKind)))
    (leaseEnd ns e lease AnyKind :: insert ns RRequeue (requeues AnyKind) :: holdReleases ns b e lease AnyKind)
retryEnds ns b cl (SomeOnce os rest) e lease how requeues =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let once = OfKinds os
      failed = ExprLiteral (howValue ns (Resulted Failed_))
      result = into RResult [atom ns RClaim (claimOf e), atom ns RTask theTask] ([lease, unresulted ns] ++ kindSelection ns once)
                 (ofTheTask [Out ColAttempt (param PAttempt), Out ColOutcome failed, Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind)])
      onceEnd = endRule ns e lease failed once
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      common = leaseEnd ns e lease AnyKind :: insert ns RResult (one result) :: holdReleases ns b e lease AnyKind in
=======
      common = leaseEnd ns e lease AnyKind :: insert ns RResult (one result) :: holdReleases ns b e lease AnyKind
                 ++ openEnds ns cl (atom ns RClaim (claimOf e)) lease once (neToList os) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      common = leaseEnd ns e lease AnyKind :: insert ns RResult (one result) :: holdReleases ns b e lease AnyKind
                 ++ openEnds ns cl (atom ns RClaim (claimOf e)) lease once (neToList os) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      common = leaseEnd ns e lease AnyKind :: insert ns RResult (one result) :: holdReleases ns b e lease AnyKind
                 ++ openEnds ns cl (atom ns RClaim (claimOf e)) lease once (neToList os) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case rest of
    [] => MkNonEmpty (insert ns RAttemptEnd (one onceEnd)) common
    (k :: ks) => let again = OfKinds (MkNonEmpty k ks) in
      MkNonEmpty (insert ns RAttemptEnd (MkNonEmpty (endRule ns e lease how again) [onceEnd]))
        (insert ns RRequeue (requeues again) :: common)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A requeueing end's expected conflicts: its end's (RequeueOfEnd) where a kind goes again, and a once kind's result's
||| (ResultOfEnd); an end every kind of which goes once writes no Requeue, so it expects no RequeueOfEnd.
retryExpected : FlowNames -> Retries -> List ExpectedDesc
retryExpected ns EveryKindRetries = [expected ns CRequeueOfEnd]
retryExpected ns (SomeOnce _ []) = [expected ns CResultOfEnd]
retryExpected ns (SomeOnce _ (_ :: _)) = [expected ns CRequeueOfEnd, expected ns CResultOfEnd]

||| A requeueing end: AttemptEnd(how) and its Requeue, due `due`, under the guard `lease` of the claim `e` names (a once
||| kind's end fails it instead, retryEnds).
requeueing : FlowNames -> Bounding -> Retries -> DenProgram -> Ender -> List ParamDesc -> ExprDesc -> ExprDesc -> ExprDesc -> UpdateProgramDesc
requeueing ns b r p e ps lease how due =
  let requeue = \g => one (into RRequeue [atom ns RClaim (claimOf e), atom ns RTask theTask]
                  ([lease, absent ns RRequeue theAttempt, unresulted ns] ++ kindSelection ns g)
                  (ofTheTask [Out ColAttempt (param PAttempt), Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind), Out ColDue due])) in
  oneStratumProgram (ns.program p) ModeCall (paramsOf e ++ ps) (retryEnds ns b r e lease how requeue)
    (case e of { ByHolder => holderBacks ns; ByAnyone => [endedBack ns] })
    (retryExpected ns r) []
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A requeueing end: AttemptEnd(how) and its Requeue, due `due`, under the guard `lease` of the claim `e` names (a once
||| kind's end fails it instead, retryEnds).
requeueing : FlowNames -> Bounding -> Closing -> Retries -> DenProgram -> Ender -> List ParamDesc -> ExprDesc -> ExprDesc -> ExprDesc -> UpdateProgramDesc
requeueing ns b cl r p e ps lease how due =
  let requeue = \g => one (into RRequeue [atom ns RClaim (claimOf e), atom ns RTask theTask]
                  ([lease, absent ns RRequeue theAttempt, unresulted ns] ++ kindSelection ns g)
                  (ofTheTask [Out ColAttempt (param PAttempt), Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind), Out ColDue due])) in
  oneStratumProgram (ns.program p) ModeCall (paramsOf e ++ ps) (retryEnds ns b cl r e lease how requeue)
    (case e of { ByHolder => holderBacks ns; ByAnyone => [endedBack ns] })
    [] []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

millis : Bits64 -> ExprDesc
millis = literalMillis

||| The rung after `count` prior spent ends, as a term: the ladder's table, its last rung past every arm.
rungOf : ExprDesc -> ExprDesc
rungOf count = foldr (\(c, r), rest => ExprCond (cmp CompareEq count (literalInt8 (cast c))) (millis r) rest)
                     (millis denLadder.lastMillis) ladderRungs

||| A spent end: AttemptEnd(spent) and its Requeue, due now plus the ladder's rung for the task's prior spent ends
||| (Spent; a task with none has no Spent row, its first rung), under the holder's lease.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
spendProgram : FlowNames -> Bounding -> Retries -> UpdateProgramDesc
spendProgram ns b r =
=======
spendProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
spendProgram ns b cl r =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
spendProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
spendProgram ns b cl r =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
spendProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
spendProgram ns b cl r =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let requeueRow : ExprDesc -> NonEmpty (OutOf (Fixed RRequeue))
      requeueRow due = ofTheTask [Out ColAttempt (param PAttempt), Out ColKind (attrOf (Fixed RTask) (safeNat 1) ColKind), Out ColDue due]
      -- the kinds' rows: the claim (atom 0), the task (atom 1: its kind, guarded where the kinds are), then Spent
      requeues : KindGuard -> NonEmpty (RuleOf (Fixed RRequeue))
      requeues g =
        let guards = [holds, absent ns RRequeue theAttempt, unresulted ns] ++ kindSelection ns g
            counted = into RRequeue [atom ns RClaim heldAttempt, atom ns RTask theTask, atom ns RSpent theTask] guards
                        (requeueRow (plusMillis now (rungOf (attrOf (Fixed RSpent) (safeNat 2) ColSpent))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            first = into RRequeue [atom ns RClaim heldAttempt, atom ns RTask theTask] (absent ns RSpent theTask :: guards)
                      (requeueRow (plusMillis now (rungOf (literalInt8 0)))) in
        MkNonEmpty counted [first] in
  oneStratumProgram (ns.program PSpend) ModeCall (paramsOf ByHolder)
    (retryEnds ns b r ByHolder holds (ExprLiteral (howValue ns (Requeued Spent))) requeues)
    (holderBacks ns)
    (retryExpected ns r) []

requeueProgram : FlowNames -> Bounding -> Retries -> UpdateProgramDesc
requeueProgram ns b r =
  requeueing ns b r PRequeue ByHolder [typed (askedType ns) PHow, typed natural PDelay] holds (param PHow)
    (plusMillis now (param PDelay))

lapseProgram : FlowNames -> Bounding -> Retries -> UpdateProgramDesc
lapseProgram ns b r = requeueing ns b r PLapse ByAnyone [] passed (ExprLiteral (howValue ns (Requeued Lapsed))) now
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            -- a task with no spent end yet: no AttemptEnd of it ended spent, a seek of AttemptEnd's key prefix (Spent, its
            -- count, is read only where it has a row)
            first = into RRequeue [atom ns RClaim heldAttempt, atom ns RTask theTask]
                      (absent ns RAttemptEnd (withTask [Bind ColHow (ExprLiteral (howValue ns (Requeued Spent)))]) :: guards)
                      (requeueRow (plusMillis now (rungOf (literalInt8 0)))) in
        MkNonEmpty counted [first] in
  oneStratumProgram (ns.program PSpend) ModeCall (paramsOf ByHolder)
    (retryEnds ns b cl r ByHolder holds (ExprLiteral (howValue ns (Requeued Spent))) requeues)
    (holderBacks ns)
    [] []

requeueProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
requeueProgram ns b cl r =
  requeueing ns b cl r PRequeue ByHolder [typed (askedType ns) PHow, typed natural PDelay] holds (param PHow)
    (plusMillis now (param PDelay))

lapseProgram : FlowNames -> Bounding -> Closing -> Retries -> UpdateProgramDesc
lapseProgram ns b cl r = requeueing ns b cl r PLapse ByAnyone [] passed (ExprLiteral (howValue ns (Requeued Lapsed))) now
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The module's programs ---------------------------------------------------------------------------------------------

||| Every attempt program of a flow's module, each by the program it is.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
attemptPrograms : DenModule f -> NonEmpty (DenProgram, UpdateProgramDesc)
attemptPrograms m =
  let ns = moduleNames m in
  MkNonEmpty (PClaim, claimProgram ns)
    [ (PCommit, resultProgram ns PCommit Done_), (PFail, resultProgram ns PFail Failed_)
    , (PRequeue, requeueProgram ns), (PLapse, lapseProgram ns) ]

-- lowerFlows ---------------------------------------------------------------------------------------------------------

||| Each flow's programs, by the declaration each lowers to.
public export
record FlowPrograms where
  constructor MkFlowPrograms
  flow     : Name
  programs : NonEmpty (DenProgram, DeclPath)

||| Where each node of an expanded description came from: each node lowering inserted, by its path, and the path of
||| the flow it stands for. Built only by `lowerFlows`.
export
data Origin : Type where
  MkOrigin : List (JsonPath, JsonPath) -> Origin
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
attemptPrograms : DenModule f -> Awaiting -> Bounding -> (retries : Retries) -> (waits : Retries) -> NonEmpty (DenProgram, UpdateProgramDesc)
attemptPrograms m awaiting bounding retries waits =
  let ns = moduleNames m in
  MkNonEmpty (PClaim, claimProgram ns awaiting bounding)
    ([ (PSpend, spendProgram ns bounding retries), (PRequeue, requeueProgram ns bounding waits), (PLapse, lapseProgram ns bounding retries) ] ++ pausePrograms ns)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
attemptPrograms : DenModule f -> Awaiting -> Bounding -> Closing -> (retries : Retries) -> (waits : Retries) -> NonEmpty (DenProgram, UpdateProgramDesc)
attemptPrograms m awaiting bounding cl retries waits =
  let ns = moduleNames m in
  MkNonEmpty (PClaim, claimProgram ns awaiting bounding)
    ([ (PSpend, spendProgram ns bounding cl retries), (PRequeue, requeueProgram ns bounding cl waits), (PLapse, lapseProgram ns bounding cl retries) ] ++ pausePrograms ns)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Expansion ---------------------------------------------------------------------------------------------------------

||| Where each node of an expanded description came from: each node lowering inserted, by its path, and the path of
||| the flow it stands for. Built only by `expandFlows`.
export
data Origin : Type where
  MkOrigin : List (JsonPath, JsonPath) -> List Insertion -> Origin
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

public export
record Expanded where
  constructor MkExpanded
  description : SemanticDesc
  origin      : Origin
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  den         : List FlowPrograms
=======
  den         : List FlowManifest
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  den         : List FlowManifest
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  den         : List FlowManifest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  den         : List FlowManifest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The author's node an expanded description's node came from: the flow a node lowering inserted stands for, for the
||| node itself or any node inside it; every other node is its own. Lowering appends after the author's nodes of each
||| set, so no author's node moves.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
originOf : Origin -> JsonPath -> JsonPath
originOf (MkOrigin inserted) p = case findFirst (\(x, _) => isPrefixOf x p) inserted of
  Found (_, q) => q
  Missing => p

||| The set of every den program's path, built once.
export
denPaths : List FlowPrograms -> TotalMap DeclPath ()
denPaths fps = mapFromList (concatMap (\fp => map (\pr => (snd pr, ())) (neToList fp.programs)) fps)

||| Whether a declaration is one of den's programs, O(log n).
export
isDenProgram : TotalMap DeclPath () -> DeclPath -> Bool
isDenProgram set d = memberMap d set

||| Each flow of the description, at its path `schemas[i].flows[j]`.
flowPaths : SemanticDesc -> List (JsonPath, FlowDesc)
flowPaths d = schemaPaths 0 (neToList d.schemas)
  where
    flowsOf : Nat -> Nat -> List FlowDesc -> List (JsonPath, FlowDesc)
    flowsOf _ _ [] = []
    flowsOf i j (f :: fs) = ([AtKey "schemas", AtIndex i, AtKey "flows", AtIndex j], f) :: flowsOf i (S j) fs
    schemaPaths : Nat -> List SchemaDesc -> List (JsonPath, FlowDesc)
    schemaPaths _ [] = []
    schemaPaths i (s :: ss) = flowsOf i 0 s.flows ++ schemaPaths (S i) ss

||| The flows of an installation, checked (Den.Check) and each lowered to its attempts' module, then refused as a
||| whole: slice 1 lowers attempts alone, and a flow is never compiled without the admission, spawns and payloads that
||| reach its tasks (a typed NotImplemented at the flow's node, never a partial flow). A description holding no flow
||| passes unchanged.
export
lowerFlows : SemanticDesc -> Outcome Expanded
lowerFlows d = case flowPaths d of
  [] => Done (MkExpanded d (MkOrigin []) [])
  (p :: ps) => checkFlows (p :: ps) `andThen` \cs => lowered (zip (map fst (p :: ps)) cs.flows)
  where
    lowered : List (JsonPath, CheckedFlow) -> Outcome Expanded
    lowered [] = Done (MkExpanded d (MkOrigin []) [])
    lowered ((at, c) :: rest) = lowerAttempts at c `andThen` \_ =>
      both (Refused (one (MkRefusal (InDescription at)
              (NotImplemented ("den flow " ++ c.flow.stem.text ++ "'s admission, spawns and payloads")))))
           (lowered rest)
      `andThen` \(e, _) => Done e
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every node den inserted, by its path, with the author's node it stands for (what a harness holds as a golden).
export
originEntries : Origin -> List (JsonPath, JsonPath)
originEntries (MkOrigin inserted _) = inserted

export
originOf : Origin -> JsonPath -> JsonPath
originOf (MkOrigin inserted _) p = case findFirst (\(x, _) => isPrefixOf x p) inserted of
  Found (_, q) => q
  Missing => p

||| A place of the expanded description where its author wrote it: a node den inserted, or a node inside one, at the
||| flow it stands for; every other node is the author's own, numbered as the author's description numbers it.
export
renumbered : Origin -> Placed -> Placed
renumbered (MkOrigin _ ins) p = renumber ins p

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
basesOf d s = go (S (length every) * S (length every)) s.bases.names []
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether a root kind's idle precondition, of any flow of the description, names the flow `c`.
watchingOf : List CheckedFlow -> CheckedFlow -> Watching
watchingOf all c = if any (\o => any (names . (.precondition)) (neToList (rootsOf o.flow.sigs))) all then Watched else Unwatched
  where
    names : Precondition -> Bool
    names Unconditional = False
    names (Idle fs) = any (== c.flow.stem) (neToList fs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| The flow's own lock groups (its pause targets').
=======
  ||| The flow's own lock groups: its roots' graphs' and its pause targets'.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The flow's own lock groups: its roots' graphs' and its pause targets'.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The flow's own lock groups: its roots' graphs' and its pause targets'.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  lockGroups   : List LockGroupDesc

||| Every relation and program name den minted for a flow is distinct, as PostgreSQL compares an unquoted identifier
||| (relations and programs share a namespace): the fixed words are distinct by their census, and a name composed
||| from an author's kind (a request's, a task input's) is checked here, refused as Twice at the flow.
distinctNames : JsonPath -> Name -> List Name -> Outcome ()
distinctNames at stem ns = case twice ns of
    Found n => Refused (MkNonEmpty (denRefusal at stem (Twice ItemDenName n)) [])
    Missing => Done ()
  where
    twice : List Name -> Lookup Name
    twice [] = Missing
    twice (n :: rest) = if any (\m => caseless m.text == caseless n.text) rest then Found n else twice rest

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
flowDecls : List UpdateProgramDesc -> List QueryDesc -> List SnapshotDesc -> JsonPath -> CheckedFlow -> Outcome FlowDecls
flowDecls appPrograms appQueries appSnapshots at c = unlowerable `andThen` \() => lowerAttempts at c `andThen` \m =>
  let ns = moduleNames m
      f = c.flow in
  valuesOf at f `andThen` \vs =>
  both (requestsOf at vs ns f) (both (taskInputsOf at vs ns f) (taskOutputsOf at vs ns f)) `andThen` \(rs, (inputs, outputs)) =>
  both (admissionOf at ns f inputs rs) (commitPrograms at ns f appPrograms inputs outputs)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
flowDecls : List UpdateProgramDesc -> List QueryDesc -> List SnapshotDesc -> JsonPath -> Watching -> CheckedFlow -> Outcome FlowDecls
flowDecls appPrograms appQueries appSnapshots at w c = unlowerable `andThen` \() => lowerAttempts at c w `andThen` \m =>
  let ns = moduleNames m
      f = c.flow
      cl = closingOf w ns f in
  valuesOf at f `andThen` \vs =>
  both (requestsOf at vs ns f) (both (taskInputsOf at vs ns f) (taskOutputsOf at vs ns f)) `andThen` \(rs, (inputs, outputs)) =>
  both (admissionOf at ns w f inputs rs) (commitPrograms at ns cl f appPrograms inputs outputs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  `andThen` \(admit, commits) =>
  let inputList = inputsList inputs
      outputList = outputsList outputs
      relations = moduleRelations m ++ awaitingDecls ns f inputs ++ map (.relation) rs ++ (case rs of { [] => []; _ => [unadmittedRelation ns] }) ++ concatMap (\q => seatDecls q.seat ++ map (.declared) q.sequences) rs ++ map (.declared) inputList ++ concatMap (.seqRelations) inputList ++ concatMap (.relations) outputList
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      programs = map snd (neToList (attemptPrograms m (awaitingOf f) (boundingOf f) (retriesOf f) (waitsOf f))) ++ failProgram ns f ++ commits ++ [finishProgram ns f] ++ map (.program) rs ++ admit
=======
      programs = map snd (neToList (attemptPrograms m (awaitingOf f) (boundingOf f) cl (retriesOf f) (waitsOf f))) ++ failProgram ns cl f ++ commits ++ [finishProgram ns f] ++ map (.program) rs ++ admit
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      programs = map snd (neToList (attemptPrograms m (awaitingOf f) (boundingOf f) cl (retriesOf f) (waitsOf f))) ++ failProgram ns cl f ++ commits ++ [finishProgram ns f] ++ map (.program) rs ++ admit
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      programs = map snd (neToList (attemptPrograms m (awaitingOf f) (boundingOf f) cl (retriesOf f) (waitsOf f))) ++ failProgram ns cl f ++ commits ++ [finishProgram ns f] ++ map (.program) rs ++ admit
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      enumerations = moduleEnumerations m ++ standingEnumerations ns ++ vs.enumerations ++ concatMap (.enumerations) outputList
      constraints = moduleConstraints m ++ concatMap (\q => concatMap (.constraints) q.sequences) rs ++ concatMap (.constraints) inputList ++ concatMap (.constraints) outputList in
  both (readsOf at f appQueries appSnapshots inputs) (both (gatherAll (dueQuery at ns f inputs) (kinds f.sigs)) (gatherAll (expiredQuery at ns f) (kinds f.sigs)))
  `andThen` \((taskReads, snapshotReads), (dues, expired)) =>
  both (endingsOf at ns f inputs outputs) (standingOf at ns f rs) `andThen` \((endingsReads, endingsQueries), (standingReads, standingQueries)) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  let reads = taskReads ++ dues ++ expired ++ (case boundingOf f of { Unbounded => []; Bounded => [firstFreeQuery ns] }) ++ endingsQueries ++ standingQueries in
=======
  let loads = any (\p => case p.mode of { ModeLoad => True; ModeCall => False }) commits
      reads = taskReads ++ dues ++ expired ++ (case boundingOf f of { Unbounded => []; Bounded => [firstFreeQuery ns] }) ++ endingsQueries ++ standingQueries
              ++ (if loads then [endedQuery ns] else []) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  -- Two censuses: relations, programs, queries and enumerations share one namespace (a relation's row type is a
  -- type beside every enumeration); constraints another (each fixed constraint word and every composed one).
  both (distinctNames at f.stem (map (.name) relations ++ map (.name) programs ++ map (.name) enumerations ++ map (.name) reads
                                 ++ map (.name) snapshotReads))
       (distinctNames at f.stem (map (.name) constraints)) `andThen` \_ =>
  manifestOf at ns f outputs (map (\p => (DeclUpdateProgram, p.name)) programs ++ map (\q => (DeclQuery, q.name)) reads
                                ++ map (\s => (DeclSnapshot, s.name)) snapshotReads)
  `andThen` \manifest =>
  Done (MkFlowDecls at f.stem f.writer enumerations relations constraints programs reads snapshotReads
    (concatMap (grantsOf f.writer) relations) ({ endings := endingsReads, standings := standingReads } manifest) (concatMap (\q => q.relation :: map (.declared) q.sequences) rs)
    (case rs of { [] => []; _ => unadmittedRelation ns :: filter (\r => r.name == ns.relation RAdmission) (moduleRelations m) })
    (map (\q => (q.rootKind.name, q.program.name)) rs)
    (\p => foldr (\q, acc => withPending ns q.relation.name q.rootKind q.heading acc) p rs) (moduleLockGroups m))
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A schema layer with its flows' declarations appended (after the author's, so no author's node moves), the root
||| lock group declared once if the layer holds a flow, and each flow's writer granted its requests.
=======
||| A schema layer with its flows' declarations appended (after the author's, so no author's node moves), each flow's
||| lock groups its own, and each flow's writer granted its requests.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A schema layer with its flows' declarations appended (after the author's, so no author's node moves), each flow's
||| lock groups its own, and each flow's writer granted its requests.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A schema layer with its flows' declarations appended (after the author's, so no author's node moves), each flow's
||| lock groups its own, and each flow's writer granted its requests.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
expandLayer : Nat -> SchemaDesc -> List FlowDecls -> Outcome (SchemaDesc, List (JsonPath, JsonPath))
expandLayer _ s [] = Done (s, [])
expandLayer i s (f :: fs) =
  let ds = f :: fs
      (es, o1) = appended i SecEnumerations s.enumerations (map (\d => (d.at, d.enumerations)) ds)
      (rs, o2) = appended i SecRelations s.relations (map (\d => (d.at, d.relations)) ds)
      (cs, o3) = appended i SecConstraints s.constraints (map (\d => (d.at, d.constraints)) ds)
      (ps, o4) = appended i SecUpdatePrograms s.updatePrograms (map (\d => (d.at, d.programs)) ds)
      (qrs, o7) = appended i SecQueries s.queries (map (\d => (d.at, d.queries)) ds)
      (sns, o8) = appended i SecSnapshots s.snapshots (map (\d => (d.at, d.snapshots)) ds)
      (qs, o5) = appended i SecPolicies s.policies (map (\d => (d.at, d.policies)) ds)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      (ls, o6) = appended i SecLockGroups s.lockGroups ((f.at, [rootLockGroupDesc]) :: map (\d => (d.at, d.lockGroups)) ds) in
=======
      (ls, o6) = appended i SecLockGroups s.lockGroups (map (\d => (d.at, d.lockGroups)) ds) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      (ls, o6) = appended i SecLockGroups s.lockGroups (map (\d => (d.at, d.lockGroups)) ds) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      (ls, o6) = appended i SecLockGroups s.lockGroups (map (\d => (d.at, d.lockGroups)) ds) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  grant s.principals ds `andThen` \pr =>
  Done ({ enumerations := es, relations := rs, constraints := cs, updatePrograms := ps, policies := qs
        , lockGroups := ls, principals := pr, queries := qrs, snapshots := sns } s, o1 ++ o2 ++ o3 ++ o4 ++ o5 ++ o6 ++ o7 ++ o8)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- order expandLayer appended them (one FlowDecls per flow of the layer, in flow order; the root lock group once, the
-- layer's first flow's).
=======
-- order expandLayer appended them (one FlowDecls per flow of the layer, in flow order).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- order expandLayer appended them (one FlowDecls per flow of the layer, in flow order).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- order expandLayer appended them (one FlowDecls per flow of the layer, in flow order).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
insertionsOf : (d : SemanticDesc) -> (e : SemanticDesc) -> List (List FlowDecls) -> List Insertion
insertionsOf d e perLayer =
  concat (zipWith3 layerOf (neToList (withPlaces1 _ (places1 (descriptionSchemas (rootAt d)))))
                           (neToList (withPlaces1 _ (places1 (descriptionSchemas (rootAt e))))) perLayer)
  where
    layerOf : (s : SchemaDesc ** At s) -> (x : SchemaDesc ** At x) -> List FlowDecls -> List Insertion
    layerOf (s ** sa) (x ** xa) fds =
      let flows = withPlaces _ (places (schemaFlows sa))
          counts : (FlowDecls -> Nat) -> List ((f : FlowDesc ** At f), Nat)
          counts n = zip flows (map n fds)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          lockCounts = zip flows (case fds of { [] => []; (d :: rest) => (S (length d.lockGroups)) :: map (\x => length x.lockGroups) rest }) in
=======
          lockCounts = zip flows (map (\x => length x.lockGroups) fds) in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          lockCounts = zip flows (map (\x => length x.lockGroups) fds) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          lockCounts = zip flows (map (\x => length x.lockGroups) fds) in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      appendedIn (length s.enumerations) (withPlaces _ (places (schemaEnumerations xa))) (counts (\f => length f.enumerations))
        ++ appendedIn (length s.relations) (withPlaces _ (places (schemaRelations xa))) (counts (\f => length f.relations))
        ++ appendedIn (length s.constraints) (withPlaces _ (places (schemaConstraints xa))) (counts (\f => length f.constraints))
        ++ appendedIn (length s.updatePrograms) (withPlaces _ (places (schemaUpdatePrograms xa))) (counts (\f => length f.programs))
        ++ appendedIn (length s.queries) (withPlaces _ (places (schemaQueries xa))) (counts (\f => length f.queries))
        ++ appendedIn (length s.snapshots) (withPlaces _ (places (schemaSnapshots xa))) (counts (\f => length f.snapshots))
        ++ appendedIn (length s.policies) (withPlaces _ (places (schemaPolicies xa))) (counts (\f => length f.policies))
        ++ appendedIn (length s.lockGroups) (withPlaces _ (places (schemaLockGroups xa))) lockCounts

||| Two flows of one layer declaring a root kind of one name, refused at the later flow: a principal's `requests` entry
||| names a root kind alone, so within a layer each name is one flow's.
rootsMeet : List FlowDecls -> Outcome ()
rootsMeet fds = go [] fds
  where
    -- each root kind seen so far, with the stem of the flow declaring it
    go : List (Name, Name) -> List FlowDecls -> Outcome ()
    go _ [] = Done ()
    go seen (d :: rest) = case met seen d.rootRequests of
        Found (r, other) => Refused (one (denRefusal d.at d.stem (RootsMeet r other)))
        Missing => go (map (\(x, _) => (x, d.stem)) d.rootRequests ++ seen) rest
      where
        -- the first of `rs` some flow seen already declares, with that flow
        met : List (Name, Name) -> List (Name, Name) -> Lookup (Name, Name)
        met _ [] = Missing
        met seen' ((r, _) :: rs) = case findFirst (\(s, _) => s == r) seen' of
          Found (_, other) => Found (r, other)
          Missing => met seen' rs

||| Each principal of layer `i` with the request program of every root kind it names among its `requests` added to its
||| updates: the root resolved to the one flow of the layer declaring it (rootsMeet), refused as RequestOfNoRoot at the
||| entry when no flow of the layer declares it. The principal's `requests` stand as written.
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

||| A flow's requesters: every principal of the layer (but its writer, granted every den relation) whose updates hold a
||| program writing one of the flow's request relations (den's request program, or an app program writing the relation),
||| granted inserting and reading that relation. Who requests a root is this fact, never a list the root states.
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

||| Every flow of the description, checked (Den.Check) and lowered to its declarations, appended to its layer: each
||| layer's flows are checked with every other layer's (their stems prefix-free across the installation), then each
||| is lowered against its own layer's programs and queries (those its commits run through and its tasks read).
||| Its constructor is this module's: the expansion the pipeline checks (Compile.Pipeline.expandedOf) and the milestone harness drives.
export
expandFlows : SemanticDesc -> Outcome Expanded
expandFlows d = case flowPaths d of
  -- no flow declares a root, so a principal requesting one is refused at its entry
  [] => gatherAll (\(i, s) => both (resolvedPrincipals i s.principals []) (resolveLayer i [] s)) (neToList (indexedLayers d)) `andThen` \_ =>
    Done (MkExpanded d (MkOrigin [] []) [])
  (p :: ps) => checkFlows (p :: ps) `andThen` \cs =>
    let MkNonEmpty l ls = indexedLayers d in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    layer l cs.flows `andThen` \(((s0, o0), f0), remaining) =>
    layers ls remaining `andThen` \(rest, origin, fs) =>
=======
    layer cs.flows l cs.flows `andThen` \(((s0, o0), f0), remaining) =>
    layers cs.flows ls remaining `andThen` \(rest, origin, fs) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    layer cs.flows l cs.flows `andThen` \(((s0, o0), f0), remaining) =>
    layers cs.flows ls remaining `andThen` \(rest, origin, fs) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    layer cs.flows l cs.flows `andThen` \(((s0, o0), f0), remaining) =>
    layers cs.flows ls remaining `andThen` \(rest, origin, fs) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- each layer keeps its name and bases, so the expanded layers stack as the description's did
    case stackLayers (MkNonEmpty s0 rest) of
      Right expanded =>
        Done (MkExpanded expanded (MkOrigin (o0 ++ origin) (insertionsOf d expanded (f0 :: fs))) (concatMap (map (.manifest)) (f0 :: fs)))
      Left _ => Internal (MkIce InDenLower (Missed (LookupMember MLayer WholeInstallation)))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- Each layer expanded by its own flows, which `checked` holds in layer order, with its flows' manifests.
    layer : (Nat, SchemaDesc) -> List CheckedFlow
         -> Outcome (((SchemaDesc, List (JsonPath, JsonPath)), List FlowDecls), List CheckedFlow)
    layer (i, s0) checked =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- Each layer expanded by its own flows, which `checked` holds in layer order, with its flows' manifests; `every`
    -- is every flow of the description, whose idle preconditions decide which flows keep their live roots.
    layer : (every : List CheckedFlow) -> (Nat, SchemaDesc) -> List CheckedFlow
         -> Outcome (((SchemaDesc, List (JsonPath, JsonPath)), List FlowDecls), List CheckedFlow)
    layer every (i, s0) checked =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let own = layerFlows i s0
          mine = zip own (take (length own) checked) in
      -- every request the layer names resolved to its relation first, so the flows lower against the app's relations
      gatherAll (\((at, _), c) => rootRelationsOf at c.flow) mine `andThen` \roots =>
      resolveLayer i (concat roots) s0 `andThen` \s =>
      -- a flow's tasks read and commit through the programs of its layer and of every layer it stands on
      let below = basesOf d s0 in
      gatherAll (\((at, _), c) => flowDecls (s.updatePrograms ++ concatMap (.updatePrograms) below)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                                             (s.queries ++ concatMap (.queries) below) (s.snapshots ++ concatMap (.snapshots) below) at c) mine
=======
                                             (s.queries ++ concatMap (.queries) below) (s.snapshots ++ concatMap (.snapshots) below) at
                                             (watchingOf every c) c) mine
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                                             (s.queries ++ concatMap (.queries) below) (s.snapshots ++ concatMap (.snapshots) below) at
                                             (watchingOf every c) c) mine
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                                             (s.queries ++ concatMap (.queries) below) (s.snapshots ++ concatMap (.snapshots) below) at
                                             (watchingOf every c) c) mine
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      `andThen` \fds0 =>
      rootsMeet fds0 `andThen` \() =>
      resolvedPrincipals i s.principals (concatMap (.rootRequests) fds0) `andThen` \prs =>
      -- every app program writing a request relation marks its requests pending in a stratum after its own
      let marked = map (\p => foldr (\d, acc => d.pending acc) p fds0) s.updatePrograms
          progs = marked ++ concatMap (.programs) fds0
          s' = { principals := prs, updatePrograms := marked } s
          fds = map (\d => { policies $= (++ requesterPolicies prs progs d) } d) fds0 in
      expandLayer i s' fds `andThen` \x => Done ((x, fds), drop (length own) checked)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    layers : List (Nat, SchemaDesc) -> List CheckedFlow
          -> Outcome (List SchemaDesc, List (JsonPath, JsonPath), List (List FlowDecls))
    layers [] _ = Done ([], [], [])
    layers (l :: rest) checked = layer l checked `andThen` \(((s', o), f), remaining) =>
      layers rest remaining `andThen` \(rest', o', f') => Done (s' :: rest', o ++ o', f :: f')

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    layers : (every : List CheckedFlow) -> List (Nat, SchemaDesc) -> List CheckedFlow
          -> Outcome (List SchemaDesc, List (JsonPath, JsonPath), List (List FlowDecls))
    layers _ [] _ = Done ([], [], [])
    layers every (l :: rest) checked = layer every l checked `andThen` \(((s', o), f), remaining) =>
      layers every rest remaining `andThen` \(rest', o', f') => Done (s' :: rest', o ++ o', f :: f')

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
