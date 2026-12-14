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

aRoot, aTask, aAttempt, aDue, aNext, aUntil, aAt, aHow, aOutcome, aHolder, aSpent : Name
aSpent = word "spent"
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
attemptParams = [typed sha256 pRoot, typed sha256 pTask, typed sha256 pAttempt]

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
                  [ col aTask (param pTask), col aAttempt (firstAttempt (param pRoot) (param pTask)), col aHolder (param pHolder)
                  , col aUntil until ])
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

||| The ends a live attempt asks for itself with a delay: never `spent` (its due is the ladder's, the spend program's)
||| nor `lapsed` (the lapse program's alone).
asked : NonEmpty How
asked = MkNonEmpty Transient [Later, Fenced]

-- The retry ladder --------------------------------------------------------------------------------------------------

||| den's retry ladder as a closed table over a task's prior spent ends `c`: the end being written is spent end c + 1,
||| due after `rungMillis denLadder (c + 1)`. One arm per rung below the last, then the last rung for every count
||| past them. Doubling a positive Bits64 reaches the last rung (at most 2^63) within 64 steps, the type's width,
||| so the table is complete when the walk stops.
ladderRungs : List (Nat, Bits64)
ladderRungs = go 64 0
  where
    go : Nat -> Nat -> List (Nat, Bits64)
    go Z _ = []
    go (S fuel) c = let r = rungMillis denLadder (S c) in
      if r >= denLadder.lastMillis then [] else (c, r) :: go fuel (S c)

millis : Bits64 -> ExprDesc
millis b = literalNatural (show b)

||| The rung after `count` prior spent ends, as a term: the ladder's table, its last rung past every arm.
rungOf : ExprDesc -> ExprDesc
rungOf count = foldr (\(c, r), rest => ExprCond (cmp CompareEq count (literalNatural (show c))) (millis r) rest)
                     (millis denLadder.lastMillis) ladderRungs

||| A spent end: AttemptEnd(spent) and its Requeue, due now plus the ladder's rung for the task's prior spent ends
||| (Spent; a task with none has no Spent row, its first rung), under the holder's lease.
spendProgram : FlowNames -> UpdateProgramDesc
spendProgram ns =
  let requeueRow = \due => MkNonEmpty (col aRoot (param pRoot))
                     [col aTask (param pTask), col aAttempt (param pAttempt), col aDue due]
      guards = [holds, absent ns RRequeue theAttempt, unresulted ns]
      counted = MkRule [atom ns RClaim heldAttempt, atom ns RSpent theTask] guards
                  (requeueRow (ExprCompute FnPlusMillis [now, rungOf (ExprAttribute 1 aSpent)]))
      first = MkRule [atom ns RClaim heldAttempt] (absent ns RSpent theTask :: guards)
                (requeueRow (ExprCompute FnPlusMillis [now, rungOf (literalNatural "0")])) in
  MkUpdateProgram (ns.program PSpend) ModeCall (paramsOf ByHolder)
    (MkNonEmpty (insert ns RAttemptEnd (one (endRule ns ByHolder holds (ExprLiteral (howValue ns Spent)))))
      [insert ns RRequeue (MkNonEmpty counted [first])])
    [endedBack ns]
    [MkExpected (ns.constraint CRequeueOfEnd) alreadyEnded]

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
    , (PSpend, spendProgram ns), (PRequeue, requeueProgram ns), (PLapse, lapseProgram ns) ]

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

-- Requests ------------------------------------------------------------------------------------------------------------

pKey : Name
pKey = word "key"

aKind, aKey : Name
aKind = word "kind"
aKey = word "key"

||| A commanded root kind's request, `<stem>Request<Root>(key)`: the root's row, its kind this one and its key the
||| call's, its scope computed in the row (Den.Lower.Schema's Root: framedSha256(kind, key)), so no caller names a
||| digest. A request of a key already requested with the same row is the planner's identical replay.
requestProgram : FlowNames -> (name : Name) -> RootKind -> UpdateProgramDesc
requestProgram ns n r =
  let kind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ERootKind) SubsetEvery) r.name.text)
      row = MkRule [] [] (MkNonEmpty (col aKind kind) [col aKey (param pKey)]) in
  MkUpdateProgram n ModeCall [typed (TypeText [] BytesUnbounded) pKey] (one (insert ns RRoot (one row))) [] []

||| Each commanded root kind's request program, by its name. A root kind given an input is refused until its input
||| has a relation to land in; a derived root's request is the app's own change (N8), not a program of den's.
requestPrograms : JsonPath -> FlowNames -> Flow -> Outcome (List UpdateProgramDesc)
requestPrograms at ns f = go (neToList f.roots)
  where
    go : List RootKind -> Outcome (List UpdateProgramDesc)
    go [] = Done []
    go (r :: rs) = case (r.entry, r.input.fields) of
      (Commanded _ Given, []) =>
        both (mintRequest at f.stem r.name) (go rs) `andThen` \(n, ps) => Done (requestProgram ns n r :: ps)
      (Commanded _ Given, _ :: _) => Refused (one (MkRefusal (InDescription at)
        (NotImplemented ("den root " ++ r.name.text ++ "'s given input"))))
      (Commanded _ (Derived _ _), _) => Refused (one (MkRefusal (InDescription at)
        (NotImplemented ("den root " ++ r.name.text ++ "'s derived request"))))
      (Scheduled _ _, _) => go rs

-- Expansion -----------------------------------------------------------------------------------------------------------

||| What one flow adds to its schema layer: its module's declarations, its request programs, and what its writer
||| principal is granted: each request program, inserting roots, and reading them (so a request's key conflict
||| discloses no row its principal cannot read).
record FlowDecls where
  constructor MkFlowDecls
  at           : JsonPath
  layer        : Nat
  writer       : Name
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  programs     : List UpdateProgramDesc
  policies     : List PolicyDesc

||| The layer index of a flow's path `schemas[i].flows[j]`.
layerOf : JsonPath -> Nat
layerOf [AtKey _, AtIndex i, _, _] = i
layerOf _ = 0

flowDecls : JsonPath -> CheckedFlow -> Outcome FlowDecls
flowDecls at c = lowerAttempts at c `andThen` \m =>
  let ns = moduleNames m in
  requestPrograms at ns c.flow `andThen` \rs =>
  Done (MkFlowDecls at (layerOf at) c.flow.writer (moduleEnumerations m) (moduleRelations m) (moduleConstraints m) rs
    [ MkPolicy c.flow.writer (ns.relation RRoot) (RuleInsert PolicyAll)
    , MkPolicy c.flow.writer (ns.relation RRoot) (RuleRead (MkNonEmpty aRoot [aKind, aKey, word "at"]) PolicyAll) ])

||| The `n` indices from `k`.
rangeFrom : Nat -> Nat -> List Nat
rangeFrom _ Z = []
rangeFrom k (S n) = k :: rangeFrom (S k) n

||| `xs` appended after `base` at `schemas[i].<set>`, each appended node's path paired with its flow's.
appended : Nat -> String -> List a -> List (JsonPath, List b) -> (List a -> List b -> List a) -> (List a, List (JsonPath, JsonPath))
appended i set base adds join = go (length base) base adds []
  where
    go : Nat -> List a -> List (JsonPath, List b) -> List (JsonPath, JsonPath) -> (List a, List (JsonPath, JsonPath))
    go _ acc [] origin = (acc, origin)
    go k acc ((at, ys) :: rest) origin =
      let here = map (\d => ([AtKey "schemas", AtIndex i, AtKey set, AtIndex d], at)) (rangeFrom k (length ys)) in
      go (k + length ys) (join acc ys) rest (origin ++ here)

||| A schema layer with its flows' declarations appended (after the author's, so no author's node moves), the root
||| lock group declared once if the layer holds a flow, and each flow's writer granted its requests.
expandLayer : Nat -> SchemaDesc -> List FlowDecls -> Outcome (SchemaDesc, List (JsonPath, JsonPath))
expandLayer _ s [] = Done (s, [])
expandLayer i s (f :: fs) =
  let ds = f :: fs
      (es, o1) = appended i "enumerations" s.enumerations (map (\d => (d.at, d.enumerations)) ds) (++)
      (rs, o2) = appended i "relations" s.relations (map (\d => (d.at, d.relations)) ds) (++)
      (cs, o3) = appended i "constraints" s.constraints (map (\d => (d.at, d.constraints)) ds) (++)
      (ps, o4) = appended i "updatePrograms" s.updatePrograms (map (\d => (d.at, d.programs)) ds) (++)
      (qs, o5) = appended i "policies" s.policies (map (\d => (d.at, d.policies)) ds) (++)
      (ls, o6) = appended i "lockGroups" s.lockGroups [(f.at, [rootLockGroupDesc])] (++) in
  grant s.principals ds `andThen` \pr =>
  Done ({ enumerations := es, relations := rs, constraints := cs, updatePrograms := ps, policies := qs
        , lockGroups := ls, principals := pr } s, o1 ++ o2 ++ o3 ++ o4 ++ o5 ++ o6)
  where
    grant : List PrincipalDesc -> List FlowDecls -> Outcome (List PrincipalDesc)
    grant prs [] = Done prs
    grant prs (d :: rest) =
      if any (\p => p.name == d.writer) prs
        then grant (map (\p => if p.name == d.writer then { updates := p.updates ++ map (.name) d.programs } p else p) prs) rest
        else Refused (one (MkRefusal (InDescription d.at)
               (NotImplemented ("den flow writer " ++ d.writer.text ++ " outside its flow's schema layer"))))

||| Every flow of the description, checked (Den.Check) and lowered to its declarations, appended to its layer.
||| Its constructor is this module's: the expansion `lowerFlows` gates and the milestone harness drives.
export
expandFlows : SemanticDesc -> Outcome Expanded
expandFlows d = case flowPaths d of
  [] => Done (MkExpanded d (MkOrigin []) [])
  (p :: ps) => checkFlows (p :: ps) `andThen` \cs =>
    gatherAll (\(at, c) => flowDecls at c) (zip (map fst (p :: ps)) cs.flows) `andThen` \fds =>
    layers 0 (neToList d.schemas) fds `andThen` \(ss, origin) => case ss of
      [] => Internal (MkIce "den's expansion lost every schema layer")
      (s :: rest) => Done (MkExpanded ({ schemas := MkNonEmpty s rest } d) (MkOrigin origin) [])
  where
    layers : Nat -> List SchemaDesc -> List FlowDecls -> Outcome (List SchemaDesc, List (JsonPath, JsonPath))
    layers _ [] _ = Done ([], [])
    layers i (s :: rest) fds =
      both (expandLayer i s (filter (\f => f.layer == i) fds)) (layers (S i) rest fds)
      `andThen` \((s', o), (rest', o')) => Done (s' :: rest', o ++ o')

||| The flows of an installation, expanded (`expandFlows`), then refused as a whole: a flow is never compiled without
||| the admission, spawns and payloads that reach its tasks (a typed NotImplemented at the flow's node, never a
||| partial flow). A description holding no flow passes unchanged.
export
lowerFlows : SemanticDesc -> Outcome Expanded
lowerFlows d = case flowPaths d of
  [] => Done (MkExpanded d (MkOrigin []) [])
  ps => expandFlows d `andThen` \_ => refuseAll ps
  where
    refuseAll : List (JsonPath, FlowDesc) -> Outcome Expanded
    refuseAll [] = Done (MkExpanded d (MkOrigin []) [])
    refuseAll ((at, f) :: rest) =
      both (Refused (one (MkRefusal (InDescription at)
              (NotImplemented ("den flow " ++ f.name.text ++ "'s admission, spawns and payloads")))))
           (refuseAll rest)
      `andThen` \(e, _) => Done e
