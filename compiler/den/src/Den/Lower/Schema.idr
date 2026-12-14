||| Den.Lower.Schema: a checked flow's roots and attempts as declarations of the app's schema (slice 1 of den's
||| lowering). A root is decided once, every attempt of a task is one claim, ended at most once, and a task has at most
||| one result, by keys, not by care:
|||
|||   <P>Root(root, kind, at)                     key (root)                insert-only: a root is never forgotten
|||   <P>Admission(root, kind, verdict, at)       key (root)                insert-only: a root's one verdict
|||   <P>Task(root, task, kind, due)              key (root, task)          in DenRoot, of an admitted root
|||   <P>Claim(root, task, attempt, holder, at, until) key (root, task, attempt) in DenRoot: holder names its caller
|||   <P>AttemptEnd(root, task, attempt, how, at) key (root, task, attempt) in DenRoot: an attempt ends once
|||   <P>Result(root, task, attempt, outcome)     key (root, task)          in DenRoot: a task has one result
|||   <P>Requeue(root, task, attempt, next, due)  key (root, task, attempt) in DenRoot: the next attempt's due
|||
||| A result is an end whose `how` is its outcome (ResultOfEnd), a requeue an end that is not a result
||| (RequeueOfEnd), and a claim after the first is the attempt a requeue queued (ClaimAfterEnd), so a commit concurrent with a
||| lapse of the same attempt meets on AttemptEnd's key: one ends it, the other's end is refused by the key and read
||| back as AlreadyEnded. Every relation of a root's graph leads its key with the root, under the lock group DenRoot
||| (written once a key), so every program of one root serializes on its lock and decides on what committed before.
|||
||| A flow with an exclusive root kind also lowers its roots' line: a root of such a kind is queued at its seat (the
||| digest den's runtime computes of its kind and its exclusivity key, like a root's or a task's identity) and
||| admitted only at its own turn, once every turn before it has ended, all insert-only (a retired root keeps its turn):
|||
|||   <P>Queue(seat, turn, root)                  key (seat, turn), (root)  turns stamped gapless from 0, request order
|||   <P>Turn(seat, turn, root)                   key (seat, turn), (root)  the turn its admitted root holds
|||   <P>TurnEnd(seat, turn, root, verdict, at)   key (seat, turn), (root)  each turn ends once, carrying its root's verdict:
|||                                                                         admitted (released), skipped or stopped
|||   <P>Passed(seat, turn, next)                 key (seat, turn), (seat, next)  the ended turns, passed in order
|||
||| Two rules hold the line live, each a constraint. A stop ends the root's turn in the same write: a stopped (or skipped) root
||| of an exclusive kind has the turn end of its verdict (EndsTurn) and every turn end's verdict is its root's
||| (TurnEndVerdict), so no stopped root holds a turn the roots behind it wait on. And a turn is held only once every
||| turn before it is passed (TurnAfterPassed), each passed turn ended (PassedEnded) and passed after its predecessor
||| (PassedInOrder), so a seat's held turns are at most one, its admissions in its queue's order. The gates of
||| admission are a root kind's alone (Den.Flow's RootKind: window, precondition, exclusivity), never a root's, since a
||| root held at its line's head by a gate of its own would hold every root behind it.
module Den.Lower.Schema

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Types
import Grizzle.Refusal
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Pause

%default total

-- What a raised constraint means ----------------------------------------------------------------------------------

||| A conflict a program expects under concurrency: answered on its success channel, read back, never a refusal.
public export
data Conflict
  = AlreadyRequested | AlreadyDecided | AlreadyClaimed | AlreadyEnded | AlreadyResulted | AlreadyPaused | AlreadyResumed

||| Where an expected conflict is raised: a relation's primary key, or a named constraint. Never "every constraint
||| of a relation": a constraint not listed here is a refusal.
public export
data ConflictSite = PrimaryKeyOf DenRelation | Named DenConstraint

-- Attribute names and types ----------------------------------------------------------------------------------------

aRoot, aTask, aKind, aAt, aDue, aAttempt, aUntil, aHow, aOutcome, aNext, aHolder, aVerdict, aSeat, aTurn : Name
aRoot = word "root"
aTask = word "task"
aKind = word "kind"
aAt = word "at"
aDue = word "due"
aAttempt = word "attempt"
aUntil = word "until"
aHow = word "how"
aOutcome = word "outcome"
aNext = word "next"
aHolder = word "holder"
aVerdict = word "verdict"
aSeat = word "seat"
aTurn = word "turn"

||| How an attempt ended: with the task's result (done, failed), or requeued: spent (the call failed and its next
||| attempt is due at the ladder's rung), transient (due now), later (due after the delay it asked), fenced (its
||| credentials were refused), lapsed (its lease ran out before it ended).
public export
data How = Done_ | Failed_ | Spent | Transient | Later | Fenced | Lapsed

public export
hows : NonEmpty How
hows = MkNonEmpty Done_ [Failed_, Spent, Transient, Later, Fenced, Lapsed]

public export
howName : How -> Name
howName Done_ = word "done"
howName Failed_ = word "failed"
howName Spent = word "spent"
howName Transient = word "transient"
howName Later = word "later"
howName Fenced = word "fenced"
howName Lapsed = word "lapsed"

||| The ends that are a task's result.
public export
outcomes : NonEmpty How
outcomes = MkNonEmpty Done_ [Failed_]

||| The ends that queue a next attempt.
public export
requeueing : NonEmpty How
requeueing = MkNonEmpty Spent [Transient, Later, Fenced, Lapsed]

sha256, timestamp, natural : TypeDesc
sha256 = TypeScalar ScalarSha256
timestamp = TypeScalar ScalarTimestamp
natural = TypeScalar ScalarNatural

||| A root's verdict: admitted (its start written; for an exclusive kind, its turn held), skipped (an exclusive kind
||| that does not wait, whose seat was held), or stopped (by its operator, before it was admitted).
public export
data Verdict = Admitted | Skipped | Stopped

public export
verdicts : NonEmpty Verdict
verdicts = MkNonEmpty Admitted [Skipped, Stopped]

public export
verdictName : Verdict -> Name
verdictName Admitted = word "admitted"
verdictName Skipped = word "skipped"
verdictName Stopped = word "stopped"

export
verdictValue : FlowNames -> Verdict -> ValueDesc
verdictValue ns v = ValueTyped (TypeEnum (ns.enumeration EVerdict) SubsetEvery) (verdictName v).text

||| A root kind's name as a literal of the type `kind` holds.
export
rootKindValue : FlowNames -> Name -> ValueDesc
rootKindValue ns k = ValueTyped (TypeEnum (ns.enumeration ERootKind) SubsetEvery) k.text

-- Exclusive lines -------------------------------------------------------------------------------------------------

||| Whether a flow lowers a line: none of its root kinds is exclusive, or these are (each with whether it waits for
||| its seat or skips). A sum of named states: the line's declarations and programs exist exactly for `Lined`.
public export
data Line : Type where
  NoLine : Line
  Lined  : (exclusive : NonEmpty (Name, Contended)) -> Line

export
lineOf : Flow -> Line
lineOf f = case mapMaybeList exclusive (neToList f.roots) of
    [] => NoLine
    (k :: ks) => Lined (MkNonEmpty k ks)
  where
    exclusive : RootKind -> Lookup (Name, Contended)
    exclusive r = case r.exclusive of
      NotExclusive => Missing
      ExclusiveBy _ c => Found (r.name, c)
    mapMaybeList : (a -> Lookup b) -> List a -> List b
    mapMaybeList g [] = []
    mapMaybeList g (x :: xs) = case g x of
      Found y => y :: mapMaybeList g xs
      Missing => mapMaybeList g xs

||| A handle of `How` as a literal of the type `how` holds.
export
howValue : FlowNames -> How -> ValueDesc
howValue ns h = ValueTyped (TypeEnum (ns.enumeration EHow) SubsetEvery) (howName h).text

||| A natural number literal, typed (`ValueTyped`), so the checker reads its text against the type it states.
export
literalNatural : String -> ExprDesc
literalNatural s = ExprLiteral (ValueTyped (TypeScalar ScalarNatural) s)

-- Declarations -------------------------------------------------------------------------------------------------------

caller : Name -> TypeDesc -> BaseAttributeDesc
caller n t = MkBaseAttribute n t WritingCaller

stamped : Name -> BaseAttributeDesc
stamped n = MkBaseAttribute n timestamp WritingTransactionTime

inRoot : Name -> NonEmpty Name -> NonEmpty BaseAttributeDesc -> RelationDesc
inRoot n k as = MkRelation n k (DefinitionBase (WriteMutable rootLockGroup) as)

||| Every kind a claim names: each task kind, then each group's and each root's finish.
taskKinds : Flow -> NonEmpty Name
taskKinds f =
  let MkNonEmpty r rs = f.roots in
  MkNonEmpty r.finish.kind
    (map (\x => x.finish.kind) rs ++ map (\g => g.finish.kind) f.groups ++ map (\t => t.name) f.tasks)

enumerations : FlowNames -> Flow -> List EnumerationDesc
enumerations ns f =
  [ MkEnumeration (ns.enumeration ETaskKind) (ValuesUnordered (taskKinds f))
  , MkEnumeration (ns.enumeration ERootKind) (ValuesUnordered (neMap (.name) f.roots))
  , MkEnumeration (ns.enumeration EHow) (ValuesUnordered (neMap howName hows))
  , MkEnumeration (ns.enumeration EVerdict) (ValuesUnordered (neMap verdictName verdicts)) ]

relations : FlowNames -> List RelationDesc
relations ns =
  let enum = \e => TypeEnum (ns.enumeration e) SubsetEvery
      rootKey = MkNonEmpty aRoot []
      taskKey = MkNonEmpty aRoot [aTask]
      attemptKey = MkNonEmpty aRoot [aTask, aAttempt]
      root = caller aRoot sha256
      task = caller aTask sha256
      attempt = caller aAttempt natural in
  [ MkRelation (ns.relation RRoot) rootKey
      (DefinitionBase WriteInsertOnly (MkNonEmpty root [caller aKind (enum ERootKind), stamped aAt]))
  , MkRelation (ns.relation RAdmission) rootKey
      (DefinitionBase WriteInsertOnly (MkNonEmpty root [caller aKind (enum ERootKind), caller aVerdict (enum EVerdict), stamped aAt]))
  , inRoot (ns.relation RTask) taskKey (MkNonEmpty root [task, caller aKind (enum ETaskKind), caller aDue timestamp])
  , inRoot (ns.relation RClaim) attemptKey
      (MkNonEmpty root [task, attempt, caller aHolder sha256, stamped aAt, caller aUntil timestamp])
  , inRoot (ns.relation RAttemptEnd) attemptKey (MkNonEmpty root [task, attempt, caller aHow (enum EHow), stamped aAt])
  , inRoot (ns.relation RResult) taskKey
      (MkNonEmpty root [task, attempt, caller aOutcome (TypeEnum (ns.enumeration EHow) (SubsetSome (neMap howName outcomes)))])
  , inRoot (ns.relation RRequeue) attemptKey
      (MkNonEmpty root [task, attempt, caller aDue timestamp,
        MkBaseAttribute aNext natural (WritingComputed (ExprCompute FnAdd [ExprRow aAttempt, literalNatural "1"]))]) ]

||| An exclusive line's relations (module header), all insert-only.
lineRelations : FlowNames -> List RelationDesc
lineRelations ns =
  let seat = caller aSeat sha256
      turn = caller aTurn natural
      root = caller aRoot sha256
      turnKey = MkNonEmpty aSeat [aTurn]
      fact = \r, as => MkRelation (ns.relation r) turnKey (DefinitionBase WriteInsertOnly as) in
  [ fact RQueue (MkNonEmpty seat [MkBaseAttribute aTurn natural (WritingPosition PositionUnordered), root])
  , fact RTurn (MkNonEmpty seat [turn, root])
  , fact RTurnEnd (MkNonEmpty seat [turn, root, caller aVerdict (TypeEnum (ns.enumeration EVerdict) SubsetEvery), stamped aAt])
  , fact RPassed (MkNonEmpty seat
      [turn, MkBaseAttribute aNext natural (WritingComputed (ExprCompute FnAdd [ExprRow aTurn, literalNatural "1"]))]) ]

side : FlowNames -> DenRelation -> NonEmpty Name -> List ExprDesc -> SideDesc
side ns r ts w = MkSide (ns.relation r) (neMap TermAttribute ts) w

||| The row's `how` is one of `hs`.
howIn : FlowNames -> NonEmpty How -> ExprDesc
howIn ns hs = ExprIn (ExprRow aHow) (neMap (howValue ns) hs)

||| den's longest lease, as a literal: a claim's `until` is at most this after its `at` (Den.Flow.longestLeaseMillis).
longestLease : ExprDesc
longestLease = literalNatural "800000"

||| The row's `verdict` is one of `vs`.
verdictIn : FlowNames -> NonEmpty Verdict -> ExprDesc
verdictIn ns vs = ExprIn (ExprRow aVerdict) (neMap (verdictValue ns) vs)

||| The row's `kind` is one of the exclusive kinds `ks`.
kindIn : FlowNames -> NonEmpty (Name, Contended) -> ExprDesc
kindIn ns ks = ExprIn (ExprRow aKind) (neMap (rootKindValue ns . fst) ks)

constraints : FlowNames -> List ConstraintDesc
constraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      taskKey = MkNonEmpty aRoot [aTask]
      attemptKey = MkNonEmpty aRoot [aTask, aAttempt] in
  [ c CAdmissionOfRoot (RuleInclusion (side ns RAdmission (MkNonEmpty aRoot [aKind]) []) (side ns RRoot (MkNonEmpty aRoot [aKind]) []))
  , c CTaskOfAdmitted (RuleInclusion (side ns RTask (MkNonEmpty aRoot []) [])
      (side ns RAdmission (MkNonEmpty aRoot []) [verdictIn ns (MkNonEmpty Admitted [])]))
  , c CClaimOfTask (RuleInclusion (side ns RClaim taskKey []) (side ns RTask taskKey []))
  , c CClaimAfterEnd (RuleInclusion
      (side ns RClaim attemptKey [ExprCompare CompareGe (ExprRow aAttempt) (literalNatural "1")])
      (side ns RRequeue (MkNonEmpty aRoot [aTask, aNext]) []))
  , c CClaimLease (RuleTuple (ns.relation RClaim) (ExprAnd (MkNonEmpty
      (ExprCompare CompareGt (ExprRow aUntil) (ExprRow aAt))
      [ExprCompare CompareLe (ExprRow aUntil) (ExprCompute FnPlusMillis [ExprRow aAt, longestLease])])))
  , c CEndOfClaim (RuleInclusion (side ns RAttemptEnd attemptKey []) (side ns RClaim attemptKey []))
  , c CResultOfEnd (RuleInclusion (side ns RResult (MkNonEmpty aRoot [aTask, aAttempt, aOutcome]) [])
      (side ns RAttemptEnd (MkNonEmpty aRoot [aTask, aAttempt, aHow]) []))
  , c CRequeueOfEnd (RuleInclusion (side ns RRequeue attemptKey [])
      (side ns RAttemptEnd attemptKey [howIn ns requeueing]))
  , c CRequeueNext (RuleKey (side ns RRequeue (MkNonEmpty aRoot [aTask, aNext]) [])) ]

||| An exclusive line's constraints (module header): each turn is its root's own, held only by an admitted root and only once
||| every turn before it is passed; each turn ends once, with its root's verdict; a skipped or stopped root's turn ends
||| in its verdict's write.
lineConstraints : FlowNames -> NonEmpty (Name, Contended) -> List ConstraintDesc
lineConstraints ns ks =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      one = \a => MkNonEmpty a []
      turnKey = MkNonEmpty aSeat [aTurn]
      ofRoot = MkNonEmpty aSeat [aTurn, aRoot]
      later = [ExprCompare CompareGe (ExprRow aTurn) (literalNatural "1")] in
  [ c CQueueOfRoot (RuleInclusion (side ns RQueue (one aRoot) []) (side ns RRoot (one aRoot) [kindIn ns ks]))
  , c CQueueRoot (RuleKey (side ns RQueue (one aRoot) []))
  , c CQueueDense (RuleDenseSequence (ns.relation RQueue) aTurn)
  , c CTurnOfQueue (RuleInclusion (side ns RTurn ofRoot []) (side ns RQueue ofRoot []))
  , c CTurnOfAdmitted (RuleInclusion (side ns RTurn (one aRoot) [])
      (side ns RAdmission (one aRoot) [verdictIn ns (MkNonEmpty Admitted [])]))
  , c CTurnRoot (RuleKey (side ns RTurn (one aRoot) []))
  , c CAdmittedTurn (RuleInclusion (side ns RAdmission (one aRoot) [verdictIn ns (MkNonEmpty Admitted []), kindIn ns ks])
      (side ns RTurn (one aRoot) []))
  , c CTurnEndOfQueue (RuleInclusion (side ns RTurnEnd ofRoot []) (side ns RQueue ofRoot []))
  , c CTurnEndVerdict (RuleInclusion (side ns RTurnEnd (MkNonEmpty aRoot [aVerdict]) [])
      (side ns RAdmission (MkNonEmpty aRoot [aVerdict]) []))
  , c CTurnEndRoot (RuleKey (side ns RTurnEnd (one aRoot) []))
  , c CEndsTurn (RuleInclusion
      (side ns RAdmission (MkNonEmpty aRoot [aVerdict]) [verdictIn ns (MkNonEmpty Skipped [Stopped]), kindIn ns ks])
      (side ns RTurnEnd (MkNonEmpty aRoot [aVerdict]) []))
  , c CReleasedTurn (RuleInclusion (side ns RTurnEnd ofRoot [verdictIn ns (MkNonEmpty Admitted [])]) (side ns RTurn ofRoot []))
  , c CPassedEnded (RuleInclusion (side ns RPassed turnKey []) (side ns RTurnEnd turnKey []))
  , c CPassedNext (RuleKey (side ns RPassed (MkNonEmpty aSeat [aNext]) []))
  , c CPassedInOrder (RuleInclusion (side ns RPassed turnKey later) (side ns RPassed (MkNonEmpty aSeat [aNext]) []))
  , c CTurnAfterPassed (RuleInclusion (side ns RTurn turnKey later) (side ns RPassed (MkNonEmpty aSeat [aNext]) [])) ]

-- The module ----------------------------------------------------------------------------------------------------------

||| A flow's attempts as declarations, indexed by the flow they lower. Its constructor is private: only
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another.
export
record DenModule (f : Flow) where
  constructor MkDenModule
  names        : FlowNames
  line         : Line
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  conflicts    : NonEmpty (ConflictSite, Conflict)

||| The expected conflicts of every program: a second request of a root; a second verdict of a root (by its key, or a
||| turn held or ended for a root another call decided otherwise); a second claim of an attempt, a second end of an
||| attempt (by its key, or by a result or requeue whose end another call already made), a second result of a task; a
||| second pause or resume of one turn.
conflictTable : NonEmpty (ConflictSite, Conflict)
conflictTable = MkNonEmpty (PrimaryKeyOf RRoot, AlreadyRequested)
  [ (PrimaryKeyOf RAdmission, AlreadyDecided), (Named CTurnOfAdmitted, AlreadyDecided), (Named CTurnEndVerdict, AlreadyDecided)
  , (PrimaryKeyOf RClaim, AlreadyClaimed),  (PrimaryKeyOf RAttemptEnd, AlreadyEnded), (Named CResultOfEnd, AlreadyEnded), (Named CRequeueOfEnd, AlreadyEnded)
  , (PrimaryKeyOf RResult, AlreadyResulted), (PrimaryKeyOf RRequeue, AlreadyEnded)
  , (PrimaryKeyOf RPaused, AlreadyPaused), (PrimaryKeyOf RResumed, AlreadyResumed) ]

export
lowerAttempts : (at : JsonPath) -> (c : CheckedFlow) -> Outcome (DenModule c.flow)
lowerAttempts at c = mintNames at c.flow.stem `andThen` \ns =>
  let line = lineOf c.flow in
  Done (MkDenModule ns line (enumerations ns c.flow ++ [pauseEnumeration ns c.flow])
    (relations ns ++ lineDecls ns line ++ pauseRelations ns c.flow)
    (constraints ns ++ lineConstraintsOf ns line ++ pauseConstraints ns) conflictTable)
  where
    lineDecls : FlowNames -> Line -> List RelationDesc
    lineDecls _ NoLine = []
    lineDecls ns (Lined _) = lineRelations ns
    lineConstraintsOf : FlowNames -> Line -> List ConstraintDesc
    lineConstraintsOf _ NoLine = []
    lineConstraintsOf ns (Lined ks) = lineConstraints ns ks

export
moduleNames : DenModule f -> FlowNames
moduleNames = (.names)

export
moduleEnumerations : DenModule f -> List EnumerationDesc
moduleEnumerations = (.enumerations)

export
moduleRelations : DenModule f -> List RelationDesc
moduleRelations = (.relations)

export
moduleConstraints : DenModule f -> List ConstraintDesc
moduleConstraints = (.constraints)

export
moduleLine : DenModule f -> Line
moduleLine = (.line)

export
moduleConflicts : DenModule f -> NonEmpty (ConflictSite, Conflict)
moduleConflicts = (.conflicts)

||| The installation's one lock group of root graphs, declared in each schema layer that holds a flow.
export
rootLockGroupDesc : LockGroupDesc
rootLockGroupDesc = MkLockGroup rootLockGroup (MkNonEmpty (MkAttribute aRoot sha256) []) FirstInsertWriteOnce LockingKeyed
