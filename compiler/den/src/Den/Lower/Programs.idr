||| Den.Lower.Programs: a checked flow's attempt programs (slice 1 of den's lowering), and `lowerFlows`, the pass that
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
||| `until >= now` and `until < now` are disjoint, so a lapse and an end of one attempt never both pass their guards at
||| one reading; across readings they meet on AttemptEnd's key (Den.Lower.Schema), and the loser's raised key or
||| inclusion is an expected conflict the module names, read back, never a refusal.
module Den.Lower.Programs

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema

%default total

-- Terms ------------------------------------------------------------------------------------------------------------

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

cmp : CompareOp -> ExprDesc -> ExprDesc -> ExprDesc
cmp = ExprCompare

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

||| The call's task has no Result.
unresulted : FlowNames -> ExprDesc
unresulted ns = absent ns RResult theTask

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

-- Ends --------------------------------------------------------------------------------------------------------------

||| What every end reads back: the attempt's end, whoever made it (its `at` is now when this call made it).
endedBack : FlowNames -> ReadBackDesc
endedBack ns = MkReadBack (word "ended") (RelRules (one (MkRule [atom ns RAttemptEnd theAttempt] []
  (MkNonEmpty (col aHow (own aHow)) [col aAt (own aAt)]))))

||| Which claim an end is written for: the holder's own (commit, fail, requeue: the lease is its holder's, so a worker
||| ends only a claim it holds), or the attempt's whoever holds it (a lapse, once its lease has passed).
data Ender = ByHolder | ByAnyone

claimOf : Ender -> List BindingDesc
claimOf ByHolder = heldAttempt
claimOf ByAnyone = theAttempt

paramsOf : Ender -> List ParamDesc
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
    [MkExpected (TargetConstraint (ns.constraint CResultOfEnd)) alreadyEnded]

||| A requeueing end: AttemptEnd(how) and its Requeue, due `due`, under the guard `lease` of the claim `e` names.
requeueing : FlowNames -> DenProgram -> Ender -> List ParamDesc -> ExprDesc -> ExprDesc -> ExprDesc -> UpdateProgramDesc
requeueing ns p e ps lease how due =
  let requeue = MkRule [atom ns RClaim (claimOf e)] [lease, absent ns RRequeue theAttempt, unresulted ns]
                  (MkNonEmpty (col aRoot (param pRoot))
                    [col aTask (param pTask), col aAttempt (param pAttempt), col aDue due]) in
  MkUpdateProgram (ns.program p) ModeCall (paramsOf e ++ ps)
    (MkNonEmpty (insert ns RAttemptEnd (one (endRule ns e lease how))) [insert ns RRequeue (one requeue)])
    [endedBack ns]
    [MkExpected (TargetConstraint (ns.constraint CRequeueOfEnd)) alreadyEnded]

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

-- The module's programs ---------------------------------------------------------------------------------------------

||| Every attempt program of a flow's module, each by the program it is.
export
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

public export
record Expanded where
  constructor MkExpanded
  description : SemanticDesc
  origin      : Origin
  den         : List FlowPrograms

||| The author's node an expanded description's node came from: the flow a node lowering inserted stands for, for the
||| node itself or any node inside it; every other node is its own. Lowering appends after the author's nodes of each
||| set, so no author's node moves.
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
