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
import Den.Lower.Request
import Den.Lower.Admit
import Den.Lower.Payload
import Den.Lower.Spawn
import Den.Lower.Reads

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

aRoot, aTask, aAttempt, aDue, aNext, aUntil, aAt, aHow, aOutcome, aHolder, aSpent, aKind : Name
aSpent = word "spent"
aKind = word "kind"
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
resultChanges : FlowNames -> List ExprDesc -> How -> NonEmpty ChangeDesc
resultChanges ns extra h =
  let outcome = ExprLiteral (howValue ns h)
      result = MkRule [atom ns RClaim heldAttempt, atom ns RTask theTask] ([holds, unresulted ns] ++ extra)
                 (MkNonEmpty (col aRoot (param pRoot))
                   [col aTask (param pTask), col aAttempt (param pAttempt), col aOutcome outcome, col aKind (ExprAttribute 1 aKind)])
      ended = let MkRule as w p = endRule ns ByHolder holds outcome in MkRule as (w ++ extra) p in
  MkNonEmpty (insert ns RAttemptEnd (one ended)) [insert ns RResult (one result)]

||| The flow's untyped failure, `<stem>FailAttempt`, of the kinds that never fail with a value alone (the task's kind
||| one of them: a kind that fails with a value fails through its own typed end, never without its value). None when
||| every kind fails with a value.
failProgram : FlowNames -> Flow -> List UpdateProgramDesc
failProgram ns f = case filter untyped (failureKinds f) of
    [] => []
    (k :: ks) =>
      let ofKind = \(n, _) => ExprSemijoin (SourceRelation (ns.relation RTask))
                     (theTask ++ [bind aKind (ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ETaskKind) SubsetEvery) n.text))])
          guard = case ks of { [] => ofKind k; (k2 :: rest) => ExprOr (MkNonEmpty (ofKind k) (map ofKind (k2 :: rest))) } in
      [MkUpdateProgram (ns.program PFail) ModeCall (paramsOf ByHolder) (resultChanges ns [guard] Failed_) [endedBack ns]
        [MkExpected (ns.constraint CResultOfEnd) alreadyEnded]]
  where
    untyped : (Name, Failure) -> Bool
    untyped (_, NeverFails) = True
    untyped (_, FailsWith _) = False

||| The `n` indices from `k`.
rangeFrom : Nat -> Nat -> List Nat
rangeFrom _ Z = []
rangeFrom k (S n) = k :: rangeFrom (S k) n

-- A kind's commit ---------------------------------------------------------------------------------------------------

||| A term of an edge's bind over a commit: the source's input (its Input row, atom `inAt`), its output (the commit's
||| own parameter of that name), a literal, or a total computation of these.
edgeTerm : Nat -> Proj True NoElement -> ExprDesc
edgeTerm inAt (FromInput n) = ExprAttribute inAt n
edgeTerm _ (FromOutput n) = param n
edgeTerm _ (Literal v) = ExprLiteral v
edgeTerm inAt (Computed fn ps) = ExprCompute fn (assert_total (map (edgeTerm inAt) ps))

||| A term of a by-arm spawn's bind: as an edge's, or an attribute the matched arm carries (the commit's parameter of
||| that name: the arm's fields are parameters of the arm's own commit).
armTerm : Nat -> Proj True ArmElement -> ExprDesc
armTerm inAt (FromInput n) = ExprAttribute inAt n
armTerm _ (FromOutput n) = param n
armTerm _ (FromArmAttribute n) = param n
armTerm _ (Literal v) = ExprLiteral v
armTerm inAt (Computed fn ps) = ExprCompute fn (assert_total (map (armTerm inAt) ps))

||| A term of an each-spawn's bind over a value element (the sequence's row, atom `elAt`, its `value`).
valueTerm : Nat -> Nat -> Proj True ValueElement -> ExprDesc
valueTerm inAt _ (FromInput n) = ExprAttribute inAt n
valueTerm _ _ (FromOutput n) = param n
valueTerm _ elAt FromElement = ExprAttribute elAt (word "value")
valueTerm _ _ (Literal v) = ExprLiteral v
valueTerm inAt elAt (Computed fn ps) = ExprCompute fn (assert_total (map (valueTerm inAt elAt) ps))

||| A term of an each-spawn's bind over a tuple element (the sequence's row, atom `elAt`, its attributes).
tupleTerm : Nat -> Nat -> Proj True TupleElement -> ExprDesc
tupleTerm inAt _ (FromInput n) = ExprAttribute inAt n
tupleTerm _ _ (FromOutput n) = param n
tupleTerm _ elAt (FromElementAttribute n) = ExprAttribute elAt n
tupleTerm _ _ (Literal v) = ExprLiteral v
tupleTerm inAt elAt (Computed fn ps) = ExprCompute fn (assert_total (map (tupleTerm inAt elAt) ps))

||| A spawned task: named by its parent task, the edge and the spawn's position, so a commit replayed spawns nothing new.
childId : Name -> Nat -> List ExprDesc -> ExprDesc
childId edge i extra = ExprCompute FnFramedSha256
  ([param pTask, ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) edge.text), ExprLiteral (ValueTyped natural (show i))] ++ extra)

||| One end of kind `k`: which arm of its tagged value it writes, if its value has a tagged field.
data CommitArm = Untagged | ArmOf OutputTag OutputArm

||| A kind's own end: its done end, which writes its output and spawns its edges, or its typed failure, which writes
||| its error value and spawns nothing.
data End = Commits | Fails

endWord : End -> String
endWord Commits = "Commit"
endWord Fails = "Fail"

endHow : End -> How
endHow Commits = Done_
endHow Fails = Failed_

||| Where a kind lives, as its end reads it: a task kind (its group its Member's), a group's finish (the group's group
||| its Group row by its finish task, the group's edges spawning in the group's parent), or a root's finish (no edge
||| leaves a root).
data Locus = OfTask | OfGroup GroupKind | OfRoot

locusKindOf : Flow -> Name -> Locus
locusKindOf f k = case (findFirst (\g => g.finish.kind == k) f.groups, findFirst (\r => r.finish.kind == k) (neToList f.roots)) of
  (Found g, _) => OfGroup g
  (_, Found _) => OfRoot
  _ => OfTask

||| The end of kind `k` (of arm `arm`), `<stem><Commit|Fail><k>[<Tag>](root, task, attempt, holder, v1..vn[, a1..am])`:
||| AttemptEnd and Result under the holder's lease, its value row (each field its parameter, the tag this arm's), the
||| arm's row when the arm carries fields, and, for a done end, each edge leaving the kind (a task kind's, or a group's at
||| its finish): every EdgeOne spawn and every spawn of the matching arm of a by-arm edge, through Den.Lower.Spawn in
||| the source's group (a task's own; a group's parent), bound from the source's input, output and arm.
commitProgram : JsonPath -> FlowNames -> Flow -> List UpdateProgramDesc -> List TaskInput -> End -> Lookup TaskOutput
             -> Name -> CommitArm -> Outcome UpdateProgramDesc
commitProgram at ns f app inputs end output k arm =
  unlowered `andThen` \through =>
  mintComposed at f.stem (endWord end ++ k.text ++ armWord arm) `andThen` \name =>
  let outFields = lookupElim [] (.fields) output
      armFields' = case arm of { Untagged => []; ArmOf _ a => armFields a }
      claim = atom ns RClaim heldAttempt
      guards = [holds, unresulted ns]
      rows = lookupElim [] (outputChanges claim guards) output ++ map (seqChange claim guards) (lookupElim [] (.sequences) output)
      (atoms, group, from) = locusOf claim
      site = MkSite atoms guards (param pRoot)
      edges = case (end, from) of
        (Commits, Found n) => filter (\e => e.from == n) f.edges
        _ => [] in
  gatherAll (edgeRows site group) edges `andThen` \spawned =>
  let MkNonEmpty c cs = resultChanges ns [] (endHow end) in
  let (appParams, appChanges, appReads, appExpected) = through
      seqs = lookupElim [] (.sequences) output
      seqParams = map (\q => MkParam q.field (ParamRelation (MkNonEmpty (MkAttribute (word "position") natural)
                    (MkAttribute (word "prior") natural :: neToList q.elements)))) seqs in
  Done (MkUpdateProgram name ModeCall
    (paramsOf ByHolder ++ map (\fd => MkParam fd.name (ParamScalar fd.type)) (outFields ++ armFields') ++ seqParams ++ appParams)
    (MkNonEmpty c (cs ++ rows ++ changesOf (concat spawned) ++ appChanges)) (endedBack ns :: appReads)
    (MkExpected (ns.constraint CResultOfEnd) alreadyEnded :: appExpected))
  where
    -- What a kind's done end writes beside den's facts, through the app's update program of the flow's writer in the
    -- same call: that program's parameters, changes, read-backs and expected conflicts, joined to the end's (Commits
    -- only: a failure writes nothing of the app's). A clock-bound parameter, a load, a program the layer does not
    -- declare, and a parameter named as one of the end's are refused by name.
    unlowered : Outcome (List ParamDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc)
    unlowered =
      let refuse' = \what => the (Outcome (List ParamDesc, List ChangeDesc, List ReadBackDesc, List ExpectedDesc))
                                (Refused (one (MkRefusal (InDescription at) (NotImplemented what))))
          commitOf = case (findFirst (\t => t.name == k) f.tasks, findFirst (\g => g.finish.kind == k) f.groups,
                           findFirst (\r => r.finish.kind == k) (neToList f.roots)) of
            (Found t, _, _) => t.commit
            (_, Found g, _) => g.finish.commit
            (_, _, Found r) => r.finish.commit
            _ => CommitsNothing in
      case commitOf of
        CommitsNothing => Done ([], [], [], [])
        Through u clock => case end of
          Fails => Done ([], [], [], [])
          Commits => case (clock, findFirst (\p => p.name == u) app) of
            (c :: _, _) => refuse' ("den kind " ++ k.text ++ "'s commit binding " ++ c.param.text ++ " to the clock")
            ([], Missing) => Refused (one (MkRefusal (InDescription at) (UnknownDeclaration DeclUpdateProgram u.text NoNearest)))
            ([], Found p) => case p.mode of
              ModeLoad => refuse' ("den kind " ++ k.text ++ "'s commit through the load " ++ u.text)
              ModeCall =>
                let mine = [pRoot, pTask, pAttempt, pHolder] ++ map (.name) (lookupElim [] (.fields) output)
                             ++ (case arm of { Untagged => []; ArmOf _ a => map (.name) (armFields a) }) in
                case filter (\q => any (== q.name) mine) p.params of
                  (q :: _) => refuse' ("den kind " ++ k.text ++ "'s commit through " ++ u.text ++ ", whose parameter "
                                       ++ q.name.text ++ " is one of the end's own")
                  [] => Done (p.params, neToList p.changes, p.reads, p.expected)

    armWord : CommitArm -> String
    armWord Untagged = ""
    armWord (ArmOf _ a) = (armTag a).text

    refuseAt : String -> Outcome b
    refuseAt what = Refused (one (MkRefusal (InDescription at) (NotImplemented what)))

    inputAtom : Name -> Name -> ExprDesc -> List AtomDesc
    inputAtom kind keyAttr key = lookupElim [] (\i => [MkAtom (SourceRelation i.relation) [bind aRoot (param pRoot), bind keyAttr key]])
                                   (findFirst (\i => i.task == kind) inputs)

    -- The end's atoms (the claim at 0, then where the kind lives at 1, then its input at 2), the group its edges
    -- spawn in, and the name edges leave it by.
    locusOf : AtomDesc -> (List AtomDesc, ExprDesc, Lookup Name)
    locusOf claim = case locusKindOf f k of
      OfTask => ( [claim, MkAtom (SourceRelation (ns.relation RMember)) theTask] ++ inputAtom k (word "task") (param pTask)
                , ExprAttribute 1 (word "group"), Found k )
      OfGroup g => ( [claim, MkAtom (SourceRelation (ns.relation RGroup)) [bind aRoot (param pRoot), bind (word "finish") (param pTask)]]
                       ++ inputAtom g.name (word "group") (ExprAttribute 1 (word "group"))
                   , ExprAttribute 1 (word "parent"), Found g.name )
      OfRoot => ([claim], param pRoot, Missing)

    -- A sequence field's rows, each element of the commit's relation parameter of that name at its position.
    seqChange : AtomDesc -> List ExprDesc -> OutputSeq -> ChangeDesc
    seqChange claim guards q = MkChange ChangeInsert q.relation (TuplesExpr (RelRules (one (MkRule
      [claim, MkAtom (SourceRelationParam q.field) []] guards
      (MkNonEmpty (col aRoot (param pRoot)) (col aTask (param pTask) :: map (\a => col a (ExprAttribute 1 a))
        (word "position" :: word "prior" :: map (.name) (neToList q.elements)))))))) []

    rowOf : AtomDesc -> List ExprDesc -> Name -> List ProjectedDesc -> ChangeDesc
    rowOf claim guards rel cols = MkChange ChangeInsert rel (TuplesExpr (RelRules (one (MkRule [claim] guards
      (MkNonEmpty (col aRoot (param pRoot)) (col aTask (param pTask) :: cols)))))) []

    outputChanges : AtomDesc -> List ExprDesc -> TaskOutput -> List ChangeDesc
    outputChanges claim guards o =
      let flat = map (\fd => col fd.name (param fd.name)) o.fields in
      case arm of
        Untagged => [rowOf claim guards o.relation flat]
        ArmOf t a =>
          let tagCol = col t.field (ExprLiteral (ValueTyped (TypeEnum t.enumeration SubsetEvery) (armTag a).text)) in
          rowOf claim guards o.relation (flat ++ [tagCol]) :: case a of
            BareArm _ => []
            FieldArm _ r fs => [rowOf claim guards r (tagCol :: map (\fd => col fd.name (param fd.name)) (neToList fs))]

    -- The spawns an edge makes at this end, numbered across the edge: each with the atoms it adds to the end's (an
    -- each-spawn's sequence parameter), what names it beside its number (the element's position), and its binds.
    spawnsOf : Nat -> Edge -> Outcome (List (List AtomDesc, List ExprDesc, List (Name, ExprDesc)))
    spawnsOf elAt e = gatherAll one' (neToList e.spawns) `andThen` \ls => Done (concat ls)
      where
        each : Name -> Outcome (Lookup OutputSeq)
        each sq = Done (findFirst (\q => q.field == sq) (lookupElim [] (.sequences) output))

        elemAtom : Name -> (List AtomDesc, List ExprDesc)
        elemAtom sq = ([MkAtom (SourceRelationParam sq) []], [ExprAttribute elAt (word "position")])

        one' : EdgeSpawn -> Outcome (List (List AtomDesc, List ExprDesc, List (Name, ExprDesc)))
        one' (EdgeOne bs) = Done [([], [], map (\b => (b.field, edgeTerm 2 b.value)) bs)]
        one' (EdgeEach OfInput sq _ _) = refuseAt ("den edge " ++ e.name.text ++ "'s spawn of each of the input sequence " ++ sq.text)
        one' (EdgeEach OfOutput sq ValueElement bs) = each sq `andThen` \q => case q of
          Missing => refuseAt ("den edge " ++ e.name.text ++ "'s spawn of each of " ++ sq.text ++ ", no sequence of its source's output")
          Found _ => let (as, ix) = elemAtom sq in Done [(as, ix, map (\b => (b.field, valueTerm 2 elAt b.value)) bs)]
        one' (EdgeEach OfOutput sq TupleElement bs) = each sq `andThen` \q => case q of
          Missing => refuseAt ("den edge " ++ e.name.text ++ "'s spawn of each of " ++ sq.text ++ ", no sequence of its source's output")
          Found _ => let (as, ix) = elemAtom sq in Done [(as, ix, map (\b => (b.field, tupleTerm 2 elAt b.value)) bs)]
        one' (EdgeEach OfOutput sq _ _) = Internal (MkIce ("den edge " ++ e.name.text ++ "'s each-spawn over " ++ sq.text ++ " ranges over no element"))
        one' (EdgeByArm fld armSpawns) = case arm of
          Untagged => refuseAt ("den edge " ++ e.name.text ++ "'s spawn by arm of an output with no tagged field")
          ArmOf t a => if fld /= t.field
            then refuseAt ("den edge " ++ e.name.text ++ "'s spawn by arm of " ++ fld.text ++ ", not the output's tagged field")
            else Done (concatMap (\(MkArmSpawn tag bss) => if tag == armTag a
                         then map (\bs => ([], [], map (\b => (b.field, armTerm 2 b.value)) bs)) bss else [])
                       (neToList armSpawns))

    edgeRows : Site -> ExprDesc -> Edge -> Outcome Rows
    edgeRows site group e = spawnsOf (length site.atoms) e `andThen` \sps =>
      gatherAll (\(i, (extra, ix, bs)) =>
          spawnNode at ns f inputs ({ atoms $= (++ extra) } site) (length f.groups) group (childId e.name i ix) e.to bs)
        (zip (rangeFrom 0 (length sps)) sps) `andThen` \rs => Done (concat rs)

||| Every kind's own ends: its commits (one a kind, or one an arm of a kind whose output has a tagged field) and, for
||| a kind that fails with a value, its typed failures likewise. A kind that never fails with a value fails through
||| the flow's FailAttempt.
commitPrograms : JsonPath -> FlowNames -> Flow -> List UpdateProgramDesc -> List TaskInput -> List TaskOutput
              -> Outcome (List UpdateProgramDesc)
commitPrograms at ns f app inputs outputs =
  both (gatherAll (ofKind Commits OutputRole . fst) (outputKinds f))
       (gatherAll (ofKind Fails ErrorRole . fst) (filter typed (failureKinds f))) `andThen` \(cs, fs) =>
  Done (concat cs ++ concat fs)
  where
    typed : (Name, Failure) -> Bool
    typed (_, FailsWith _) = True
    typed (_, NeverFails) = False

    sameRole : Role -> Role -> Bool
    sameRole OutputRole OutputRole = True
    sameRole ErrorRole ErrorRole = True
    sameRole _ _ = False

    ofKind : End -> Role -> Name -> Outcome (List UpdateProgramDesc)
    ofKind end role k =
      let value = findFirst (\o => o.kind == k && sameRole o.role role) outputs in
      case value of
        Found o => case o.tagged of
          Found t => gatherAll (commitProgram at ns f app inputs end value k . ArmOf t) (neToList t.arms)
          Missing => mapOutcome (\p => [p]) (commitProgram at ns f app inputs end value k Untagged)
        Missing => mapOutcome (\p => [p]) (commitProgram at ns f app inputs end value k Untagged)

-- A group's finish --------------------------------------------------------------------------------------------------

||| `<stem>FinishGroups`: each group (a root's or a group's) with nothing pending (Pending) whose finish is not yet
||| spawned gets its finish task, the task its Group row names (finish = framedSha256(group, kind)), due at once; one
||| arm a group kind. A group of no start is finishable as soon as it exists.
finishProgram : FlowNames -> Flow -> UpdateProgramDesc
finishProgram ns f =
  let arm = \(k, fk) =>
        let finishKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ETaskKind) SubsetEvery) fk.text)
            groupKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration EGroupKind) SubsetEvery) k.text) in
        MkRule [MkAtom (SourceRelation (ns.relation RGroup)) [bind aKind groupKind]]
          [ absent ns RPending [bind aRoot (own aRoot), bind (word "group") (own (word "group"))]
          , absent ns RTask [bind aRoot (own aRoot), bind aTask (own (word "finish"))] ]
          (MkNonEmpty (col aRoot (own aRoot)) [col aTask (own (word "finish")), col aKind finishKind, col aDue now])
      MkNonEmpty r rs = f.roots
      kinds = MkNonEmpty (r.name, r.finish.kind) (map (\x => (x.name, x.finish.kind)) rs ++ map (\g => (g.name, g.finish.kind)) f.groups) in
  MkUpdateProgram (ns.program PFinish) ModeCall [] (one (insert ns RTask (neMap arm kinds))) [] []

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
    [ (PSpend, spendProgram ns), (PRequeue, requeueProgram ns), (PLapse, lapseProgram ns) ]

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
||| Every node den inserted, by its path, with the author's node it stands for (what a harness holds as a golden).
export
originEntries : Origin -> List (JsonPath, JsonPath)
originEntries (MkOrigin inserted) = inserted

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

-- Expansion -----------------------------------------------------------------------------------------------------------

||| What one flow adds to its schema layer: its module's declarations, each commanded root kind's request relation
||| and program (Den.Lower.Request), and what its writer principal is granted: each request program, and inserting
||| and reading each request relation; its admission program (Den.Lower.Admit) and what admission writes.
record FlowDecls where
  constructor MkFlowDecls
  at           : JsonPath
  layer        : Nat
  writer       : Name
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  programs     : List UpdateProgramDesc
  queries      : List QueryDesc
  policies     : List PolicyDesc

||| The layer index of a flow's path `schemas[i].flows[j]`.
layerOf : JsonPath -> Nat
layerOf [AtKey _, AtIndex i, _, _] = i
layerOf _ = 0

||| Every relation and program name den minted for a flow is distinct, as PostgreSQL compares an unquoted identifier
||| (relations and programs share a namespace): the fixed words are distinct by their census, and a name composed
||| from an author's kind (a request's, a task input's) is checked here, refused as Twice at the flow.
distinctNames : JsonPath -> Name -> List Name -> Outcome ()
distinctNames at stem ns = case twice ns of
    Found n => Refused (MkNonEmpty (denRefusal at stem (DTwice "den name" n)) [])
    Missing => Done ()
  where
    twice : List Name -> Lookup Name
    twice [] = Missing
    twice (n :: rest) = if any (\m => caseless m.text == caseless n.text) rest then Found n else twice rest

||| What a flow's writer is granted on each relation den declares: inserting and reading every attribute of a base
||| relation (so a key conflict of any den write discloses no row the writer cannot read), reading a derived one.
grantsOf : Name -> RelationDesc -> List PolicyDesc
grantsOf w r = case r.definition of
  DefinitionBase _ as => [MkPolicy w r.name (RuleInsert PolicyAll), MkPolicy w r.name (RuleRead (neMap (.name) as) PolicyAll)]
  DefinitionDerived h _ => [MkPolicy w r.name (RuleRead (neMap (.name) h) PolicyAll)]
  -- den declares no imported relation, so its writer is granted none
  DefinitionImported _ _ => []

flowDecls : List UpdateProgramDesc -> List QueryDesc -> JsonPath -> CheckedFlow -> Outcome FlowDecls
flowDecls appPrograms appQueries at c = lowerAttempts at c `andThen` \m =>
  let ns = moduleNames m
      f = c.flow in
  both (requestsOf at ns f) (both (taskInputsOf at ns f) (taskOutputsOf at ns f)) `andThen` \(rs, (inputs, outputs)) =>
  both (admissionOf at ns f inputs rs) (commitPrograms at ns f appPrograms inputs outputs) `andThen` \(admit, commits) =>
  let relations = moduleRelations m ++ map (.relation) rs ++ map (.declared) inputs ++ concatMap (.relations) outputs
      programs = map snd (neToList (attemptPrograms m)) ++ failProgram ns f ++ commits ++ [finishProgram ns f] ++ map (.program) rs ++ admit
      enumerations = moduleEnumerations m ++ concatMap (.enumerations) outputs
      constraints = moduleConstraints m ++ concatMap (.constraints) inputs ++ concatMap (.constraints) outputs in
  readsOf at f appQueries inputs `andThen` \reads =>
  -- Two censuses: relations, programs, queries and enumerations share one namespace (a relation's row type is a
  -- type beside every enumeration); constraints another (each fixed constraint word and every composed one).
  both (distinctNames at f.stem (map (.name) relations ++ map (.name) programs ++ map (.name) enumerations ++ map (.name) reads))
       (distinctNames at f.stem (map (.name) constraints)) `andThen` \_ =>
  Done (MkFlowDecls at (layerOf at) f.writer enumerations relations constraints programs reads
    (concatMap (grantsOf f.writer) relations))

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
      (qrs, o7) = appended i "queries" s.queries (map (\d => (d.at, d.queries)) ds) (++)
      (qs, o5) = appended i "policies" s.policies (map (\d => (d.at, d.policies)) ds) (++)
      (ls, o6) = appended i "lockGroups" s.lockGroups [(f.at, [rootLockGroupDesc])] (++) in
  grant s.principals ds `andThen` \pr =>
  Done ({ enumerations := es, relations := rs, constraints := cs, updatePrograms := ps, policies := qs
        , lockGroups := ls, principals := pr, queries := qrs } s, o1 ++ o2 ++ o3 ++ o4 ++ o5 ++ o6 ++ o7)
  where
    grant : List PrincipalDesc -> List FlowDecls -> Outcome (List PrincipalDesc)
    grant prs [] = Done prs
    grant prs (d :: rest) =
      if any (\p => p.name == d.writer) prs
        then grant (map (\p => if p.name == d.writer
                           then { updates := p.updates ++ map (.name) d.programs, reads := p.reads ++ map (.name) d.queries } p
                           else p) prs) rest
        else Refused (one (MkRefusal (InDescription d.at)
               (NotImplemented ("den flow writer " ++ d.writer.text ++ " outside its flow's schema layer"))))

||| Every flow of the description, checked (Den.Check) and lowered to its declarations, appended to its layer.
||| Its constructor is this module's: the expansion `lowerFlows` gates and the milestone harness drives.
export
expandFlows : SemanticDesc -> Outcome Expanded
expandFlows d = case flowPaths d of
  [] => Done (MkExpanded d (MkOrigin []) [])
  (p :: ps) => checkFlows (p :: ps) `andThen` \cs =>
    gatherAll (\(at, c) => flowDecls (layerPrograms (layerOf at)) (layerQueries (layerOf at)) at c) (zip (map fst (p :: ps)) cs.flows) `andThen` \fds =>
    layers 0 (neToList d.schemas) fds `andThen` \(ss, origin) => case ss of
      [] => Internal (MkIce "den's expansion lost every schema layer")
      (s :: rest) => Done (MkExpanded ({ schemas := MkNonEmpty s rest } d) (MkOrigin origin) [])
  where
    -- The update programs of the layer a flow is declared in: those its commits may run through.
    layerAt : Nat -> List SchemaDesc -> Lookup SchemaDesc
    layerAt _ [] = Missing
    layerAt Z (s :: _) = Found s
    layerAt (S j) (_ :: rest) = layerAt j rest

    layerPrograms : Nat -> List UpdateProgramDesc
    layerPrograms i = lookupElim [] (.updatePrograms) (layerAt i (neToList d.schemas))

    -- The queries of the layer a flow is declared in: those its tasks may read.
    layerQueries : Nat -> List QueryDesc
    layerQueries i = lookupElim [] (.queries) (layerAt i (neToList d.schemas))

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
