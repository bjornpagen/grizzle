||| Den.Lower.Names: every name den mints for a flow, as closed sums. A name is the flow's stem followed by one word
||| of a sum, so a name is never spelt by string concatenation at a use site: the lowering and the programs name a
||| relation, an enumeration, a constraint or a program by its constructor, and `mint` is the one site that spells it.
|||
||| The census is by construction: within a namespace the words are distinct (`relationWordsDistinct` and the others,
||| proved by `Refl` over the whole sum, so a new constructor whose word repeats one fails to compile), and stems are
||| pairwise prefix-free (Den.Check's `DistinctStems`), so two names den mints in one namespace are equal only when
||| their flow and constructor are. A name past PostgreSQL's 63 bytes is refused at the flow (`NameTooLong`).
module Den.Lower.Names

import Data.List
import Data.List.Elem
import Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Types

%default total

||| den's relations of a flow: a root's record and its one admission verdict; its tasks, each task's claims, each
||| claim's one end, a task's one result, and the next attempt an end that is not a result queues; and an exclusive
||| root's line: its turn in its seat's queue, the turn it holds once admitted, each turn's one end, and the turns
||| passed in order. Relations, queries and programs share the namespace `ProgramsAndRelations`, so relation and query
||| words are nouns and program words are verbs.
public export
data DenRelation
  = RRoot | RTask | RClaim | RAttemptEnd | RResult | RRequeue | RAdmission | RQueue | RTurn | RTurnEnd
  | RPassed | RPaused | RResumed | RKindTarget | RUsesOf

public export
denRelations : List DenRelation
denRelations =
  [ RRoot, RTask, RClaim, RAttemptEnd, RResult, RRequeue, RAdmission, RQueue, RTurn, RTurnEnd, RPassed, RPaused
  , RResumed, RKindTarget, RUsesOf ]

public export
relationWord : DenRelation -> String
relationWord RRoot = "Root"
relationWord RTask = "Task"
relationWord RClaim = "Claim"
relationWord RAttemptEnd = "AttemptEnd"
relationWord RResult = "Result"
relationWord RRequeue = "Requeue"
relationWord RAdmission = "Admission"
relationWord RQueue = "Queue"
relationWord RTurn = "Turn"
relationWord RTurnEnd = "TurnEnd"
relationWord RPassed = "Passed"
relationWord RPaused = "Paused"
relationWord RResumed = "Resumed"
relationWord RKindTarget = "KindTarget"
relationWord RUsesOf = "UsesOf"

||| den's queries of a flow: the turns of a seat's queue before a given turn that have not ended (a turn is admitted
||| only when there is none), and the live pauses that gate a task's claim (its root kind's and its uses').
public export
data DenQuery = QUnendedBefore | QGated

public export
denQueries : List DenQuery
denQueries = [QUnendedBefore, QGated]

public export
queryWord : DenQuery -> String
queryWord QUnendedBefore = "UnendedBefore"
queryWord QGated = "Gated"

||| den's enumerated types of a flow: its task kinds, its root kinds, how an attempt ended, and a root's verdict.
public export
data DenEnumeration
  = ETaskKind | ERootKind | EHow | EVerdict
  | EPausable

public export
denEnumerations : List DenEnumeration
denEnumerations =
  [ETaskKind, ERootKind, EHow, EVerdict, EPausable]

public export
enumerationWord : DenEnumeration -> String
enumerationWord ETaskKind = "TaskKind"
enumerationWord ERootKind = "RootKind"
enumerationWord EHow = "How"
enumerationWord EVerdict = "Verdict"
enumerationWord EPausable = "Pausable"

||| den's named constraints of a flow: its attempts' constraints, and its roots' admission and exclusive lines' constraints
||| (Den.Lower.Schema states each). Each is named so a program can classify the one it raised by name
||| (Den.Lower.Schema's `conflicts`), never by the relation it stands on.
public export
data DenConstraint
  = CTaskOfAdmitted | CClaimOfTask | CClaimAfterEnd | CClaimLease | CEndOfClaim | CResultOfEnd
  | CRequeueOfEnd | CRequeueNext | CAdmissionOfRoot | CQueueOfRoot | CQueueRoot | CQueueDense | CTurnOfQueue
  | CTurnOfAdmitted | CTurnRoot | CAdmittedTurn | CTurnEndOfQueue | CTurnEndVerdict | CTurnEndRoot
  | CEndsTurn | CReleasedTurn | CPassedEnded | CPassedNext | CPassedInOrder | CTurnAfterPassed
  | CResumedOfPaused | CResumedNext | CPausedAfterResumed

public export
denConstraints : List DenConstraint
denConstraints =
  [CTaskOfAdmitted, CClaimOfTask, CClaimAfterEnd, CClaimLease, CEndOfClaim, CResultOfEnd, CRequeueOfEnd,
  CRequeueNext, CAdmissionOfRoot, CQueueOfRoot, CQueueRoot, CQueueDense, CTurnOfQueue, CTurnOfAdmitted, CTurnRoot,
  CAdmittedTurn, CTurnEndOfQueue, CTurnEndVerdict, CTurnEndRoot, CEndsTurn, CReleasedTurn, CPassedEnded,
  CPassedNext, CPassedInOrder, CTurnAfterPassed, CResumedOfPaused, CResumedNext, CPausedAfterResumed]

public export
constraintWord : DenConstraint -> String
constraintWord CTaskOfAdmitted = "TaskOfAdmitted"
constraintWord CClaimOfTask = "ClaimOfTask"
constraintWord CClaimAfterEnd = "ClaimAfterEnd"
constraintWord CClaimLease = "ClaimLease"
constraintWord CEndOfClaim = "EndOfClaim"
constraintWord CResultOfEnd = "ResultOfEnd"
constraintWord CRequeueOfEnd = "RequeueOfEnd"
constraintWord CRequeueNext = "RequeueNext"
constraintWord CAdmissionOfRoot = "AdmissionOfRoot"
constraintWord CQueueOfRoot = "QueueOfRoot"
constraintWord CQueueRoot = "QueueRoot"
constraintWord CQueueDense = "QueueDense"
constraintWord CTurnOfQueue = "TurnOfQueue"
constraintWord CTurnOfAdmitted = "TurnOfAdmitted"
constraintWord CTurnRoot = "TurnRoot"
constraintWord CAdmittedTurn = "AdmittedTurn"
constraintWord CTurnEndOfQueue = "TurnEndOfQueue"
constraintWord CTurnEndVerdict = "TurnEndVerdict"
constraintWord CTurnEndRoot = "TurnEndRoot"
constraintWord CEndsTurn = "EndsTurn"
constraintWord CReleasedTurn = "ReleasedTurn"
constraintWord CPassedEnded = "PassedEnded"
constraintWord CPassedNext = "PassedNext"
constraintWord CPassedInOrder = "PassedInOrder"
constraintWord CTurnAfterPassed = "TurnAfterPassed"
constraintWord CResumedOfPaused = "ResumedOfPaused"
constraintWord CResumedNext = "ResumedNext"
constraintWord CPausedAfterResumed = "PausedAfterResumed"

||| den's programs of a flow: request a root (shared, or queued at its exclusive seat), admit or stop it; claim a task's
||| next attempt, end the claimed attempt with a result (done or failed) or requeued (spent, transient, later, fenced),
||| and lapse an attempt whose lease ran out.
public export
data DenProgram
  = PClaim | PCommit | PFail | PRequeue | PLapse | PRequest | PQueue | PAdmit | PStop
  | PPause | PResume

public export
denPrograms : List DenProgram
denPrograms =
  [PClaim, PCommit, PFail, PRequeue, PLapse, PRequest, PQueue, PAdmit, PStop, PPause, PResume]

public export
programWord : DenProgram -> String
programWord PClaim = "ClaimAttempt"
programWord PCommit = "CommitAttempt"
programWord PFail = "FailAttempt"
programWord PRequeue = "RequeueAttempt"
programWord PLapse = "LapseAttempt"
programWord PRequest = "RequestRoot"
programWord PQueue = "QueueRoot"
programWord PAdmit = "AdmitRoot"
programWord PStop = "StopRoot"
programWord PPause = "PauseTarget"
programWord PResume = "ResumeTarget"

||| Every word of a list distinct, ignoring case, as PostgreSQL compares an unquoted identifier.
||| A word as PostgreSQL compares an unquoted identifier: ASCII letters in lower case.
public export
caseless : String -> String
caseless s = pack (map toLower (unpack s))

public export
distinctWords : List String -> Bool
distinctWords [] = True
distinctWords (w :: ws) = if occurs ws then False else distinctWords ws
  where
    occurs : List String -> Bool
    occurs [] = False
    occurs (v :: vs) = if caseless v == caseless w then True else occurs vs

-- Each census list holds every constructor of its sum: the match is total, so a new constructor fails to compile
-- until it joins its list, and so its word joins the distinctness proofs below.
export
inRelations : (x : DenRelation) -> Elem x Names.denRelations
inRelations RRoot = %search
inRelations RTask = %search
inRelations RClaim = %search
inRelations RAttemptEnd = %search
inRelations RResult = %search
inRelations RRequeue = %search
inRelations RAdmission = %search
inRelations RQueue = %search
inRelations RTurn = %search
inRelations RTurnEnd = %search
inRelations RPassed = %search
inRelations RPaused = %search
inRelations RResumed = %search
inRelations RKindTarget = %search
inRelations RUsesOf = %search

export
inQueries : (x : DenQuery) -> Elem x Names.denQueries
inQueries QUnendedBefore = %search
inQueries QGated = %search

export
inEnumerations : (x : DenEnumeration) -> Elem x Names.denEnumerations
inEnumerations ETaskKind = %search
inEnumerations ERootKind = %search
inEnumerations EHow = %search
inEnumerations EVerdict = %search
inEnumerations EPausable = %search

export
inConstraints : (x : DenConstraint) -> Elem x Names.denConstraints
inConstraints CTaskOfAdmitted = %search
inConstraints CClaimOfTask = %search
inConstraints CClaimAfterEnd = %search
inConstraints CClaimLease = %search
inConstraints CEndOfClaim = %search
inConstraints CResultOfEnd = %search
inConstraints CRequeueOfEnd = %search
inConstraints CRequeueNext = %search
inConstraints CAdmissionOfRoot = %search
inConstraints CQueueOfRoot = %search
inConstraints CQueueRoot = %search
inConstraints CQueueDense = %search
inConstraints CTurnOfQueue = %search
inConstraints CTurnOfAdmitted = %search
inConstraints CTurnRoot = %search
inConstraints CAdmittedTurn = %search
inConstraints CTurnEndOfQueue = %search
inConstraints CTurnEndVerdict = %search
inConstraints CTurnEndRoot = %search
inConstraints CEndsTurn = %search
inConstraints CReleasedTurn = %search
inConstraints CPassedEnded = %search
inConstraints CPassedNext = %search
inConstraints CPassedInOrder = %search
inConstraints CTurnAfterPassed = %search
inConstraints CResumedOfPaused = %search
inConstraints CResumedNext = %search
inConstraints CPausedAfterResumed = %search

export
inPrograms : (x : DenProgram) -> Elem x Names.denPrograms
inPrograms PClaim = %search
inPrograms PCommit = %search
inPrograms PFail = %search
inPrograms PRequeue = %search
inPrograms PLapse = %search
inPrograms PRequest = %search
inPrograms PQueue = %search
inPrograms PAdmit = %search
inPrograms PStop = %search
inPrograms PPause = %search
inPrograms PResume = %search

-- The census: relations, queries and programs share a namespace, so their words together are distinct.
export
relationAndProgramWordsDistinct :
  Names.distinctWords (map Names.relationWord Names.denRelations ++ map Names.queryWord Names.denQueries
    ++ map Names.programWord Names.denPrograms) = True
relationAndProgramWordsDistinct = Refl

export
enumerationWordsDistinct : Names.distinctWords (map Names.enumerationWord Names.denEnumerations) = True
enumerationWordsDistinct = Refl

export
constraintWordsDistinct : Names.distinctWords (map Names.constraintWord Names.denConstraints) = True
constraintWordsDistinct = Refl

||| The lock group of every root's graph, one per installation (not under a stem): keyed by the root, written once a
||| key (a retired root's graph never recurs).
public export
rootLockGroup : Name
rootLockGroup = MkName "DenRoot" Refl

||| PostgreSQL's longest identifier, NAMEDATALEN - 1 bytes.
nameBytes : Nat
nameBytes = 63

||| A flow's name for a word: its stem, then the word. A name past 63 bytes is refused at the flow's node; a minted
||| name is never empty (a stem is a `Name`), so `EmptyName` is the engine's own fault.
mint : (at : JsonPath) -> (stem : Name) -> (word : String) -> Outcome Name
mint at stem w =
  let text = stem.text ++ w in
  if utf8Length text > nameBytes then Refused (MkNonEmpty (MkRefusal (InDescription at) (NameTooLong text)) [])
  else case mkName text of
    IsName n => Done n
    EmptyName => Internal (MkIce ("den minted an empty name from the stem " ++ stem.text))

||| Every name of one flow, minted once (`mintNames`, its one maker: the constructor is private), so the lowering and
||| its programs read them and never spell one.
export
record FlowNames where
  constructor MkFlowNames
  relationOf  : DenRelation -> Name
  queryOf     : DenQuery -> Name
  enumerationOf: DenEnumeration -> Name
  constraintOf: DenConstraint -> Name
  programOf   : DenProgram -> Name

-- Each sum's names, minted once per census entry, so a name is found by its constructor's census proof: no lookup can
-- miss, and no name is minted for a word outside its census.

mintAll : (a -> String) -> JsonPath -> Name -> (xs : List a) -> Outcome (All (\_ => Name) xs)
mintAll w at s [] = Done []
mintAll w at s (x :: xs) = both (mint at s (w x)) (mintAll w at s xs) `andThen` \(n, ns) => Done (n :: ns)

export
mintNames : (at : JsonPath) -> (stem : Name) -> Outcome FlowNames
mintNames at s =
  both (both (both (mintAll relationWord at s denRelations) (mintAll queryWord at s denQueries))
             (mintAll enumerationWord at s denEnumerations))
       (both (mintAll constraintWord at s denConstraints) (mintAll programWord at s denPrograms))
  `andThen` \(((r, q), e), (c, p)) => Done (MkFlowNames
    (\x => indexAll (inRelations x) r) (\x => indexAll (inQueries x) q) (\x => indexAll (inEnumerations x) e)
    (\x => indexAll (inConstraints x) c) (\x => indexAll (inPrograms x) p))

export
(.relation) : FlowNames -> DenRelation -> Name
(.relation) = relationOf

export
(.query) : FlowNames -> DenQuery -> Name
(.query) = queryOf

export
(.enumeration) : FlowNames -> DenEnumeration -> Name
(.enumeration) = enumerationOf

export
(.constraint) : FlowNames -> DenConstraint -> Name
(.constraint) = constraintOf

export
(.program) : FlowNames -> DenProgram -> Name
(.program) = programOf
