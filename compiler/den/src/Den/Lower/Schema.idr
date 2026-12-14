||| Den.Lower.Schema: a checked flow's attempts as declarations of the app's schema (slice 1 of den's lowering). Every
||| attempt of a task is one claim, ended at most once, and a task has at most one result, by keys, not by care:
|||
|||   <P>Root(root, kind, at)                     key (root)                insert-only: a root is never forgotten
|||   <P>Task(root, task, kind, due)              key (root, task)          in DenRoot
|||   <P>Claim(root, task, attempt, holder, at, until) key (root, task, attempt) in DenRoot: holder names its caller
|||   <P>AttemptEnd(root, task, attempt, how, at) key (root, task, attempt) in DenRoot: an attempt ends once
|||   <P>Result(root, task, attempt, outcome, kind) key (root, task)        in DenRoot: a task has one result; its kind
|||                                               the task's (ResultKind), so a value beside it is held by kind
|||   <P>Requeue(root, task, attempt, next, due)  key (root, task, attempt) in DenRoot: an attempt's one successor and
|||                                               its due; next = framedSha256(attempt), computed in the row
|||   <P>Group(root, group, kind, parent, finish) key (root, group)        in DenRoot: a root's group (group = parent =
|||                                               root) or a group's (spawned in its parent); finish =
|||                                               framedSha256(group, kind), computed in the row: its finish task
|||   <P>Member(root, task, group)                key (root, task)          in DenRoot: the group a task was spawned in
|||   <P>Pending(root, group)                     key (every attribute)     derived: a group with a member of no result,
|||                                               or a child group whose finish has no result
|||   <P>Admission(root, outcome, at)             key (root)                insert-only: what admission decided of a
|||                                               requested root (Admission); every Root is admitted (RootAdmitted)
|||   <P>Spent(root, task, spent)                 key (every attribute)     derived: the task's spent ends already
|||                                               requeued, counted (the end a spend writes is requeued by the
|||                                               statement that reads the count, so it is never its own input)
|||
||| An attempt is named by its predecessor, never counted: a task's first attempt is framedSha256(root, task), each
||| next one framedSha256 of the attempt it follows, so no arithmetic can overflow and the chain is linear by keys (an
||| attempt has at most one Requeue, its key). The retry ladder reads the task's spent ends (Spent), never a counter.
||| A result is an end whose `how` is its outcome (ResultOfEnd), a requeue an end that is not a result
||| (RequeueOfEnd), and a claim other than the first is the attempt a requeue queued (ClaimAfterEnd), so a commit concurrent with a
||| lapse of the same attempt meets on AttemptEnd's key: one ends it, the other's end is refused by the key and read
||| back as AlreadyEnded. Every relation of a root's graph leads its key with the root, under the lock group DenRoot
||| (written once a key), so every program of one root serializes on its lock and decides on what committed before.
module Den.Lower.Schema

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Types
import Grizzle.Refusal
import Den.Flow
import Den.Check
import Den.Lower.Names

%default total

-- What a raised constraint means ----------------------------------------------------------------------------------

||| A conflict a program expects under concurrency: answered on its success channel, read back, never a refusal.
public export
data Conflict = AlreadyClaimed | AlreadyEnded | AlreadyResulted

||| Where an expected conflict is raised: a relation's primary key, or a named constraint. Never "every constraint
||| of a relation": a constraint not listed here is a refusal.
public export
data ConflictSite = PrimaryKeyOf DenRelation | Named DenConstraint

-- Admission -------------------------------------------------------------------------------------------------------

||| What admission decided of a requested root, a row of <P>Admission keyed by the root, which the request's caller
||| reads: admitted (its Root written and its start spawned), or skipped (its exclusive seat was held and its kind
||| skips contention). A request with no Admission row is pending: its window shut, its precondition unmet, or its seat
||| held under a kind that waits; never silently dropped.
public export
data Admission = Admitted | Skipped

public export
admissions : NonEmpty Admission
admissions = MkNonEmpty Admitted [Skipped]

public export
admissionName : Admission -> Name
admissionName Admitted = word "admitted"
admissionName Skipped = word "skipped"

||| An admission outcome as a literal of the type `outcome` holds.
export
admissionValue : FlowNames -> Admission -> ValueDesc
admissionValue ns a = ValueTyped (TypeEnum (ns.enumeration EAdmission) SubsetEvery) (admissionName a).text

-- Attribute names and types ----------------------------------------------------------------------------------------

aRoot, aTask, aKind, aAt, aDue, aAttempt, aUntil, aHow, aOutcome, aNext, aHolder, aSpent, aGroup, aParent, aFinish : Name
aGroup = word "group"
aParent = word "parent"
aFinish = word "finish"
aSpent = word "spent"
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

||| A handle of `How` as a literal of the type `how` holds.
export
howValue : FlowNames -> How -> ValueDesc
howValue ns h = ValueTyped (TypeEnum (ns.enumeration EHow) SubsetEvery) (howName h).text

||| A timestamp `ms` milliseconds after `t` (plusMillis takes its milliseconds as an int8; den's delays are naturals,
||| each read as an int8, which every natural is).
export
plusMillis : ExprDesc -> ExprDesc -> ExprDesc
plusMillis t ms = ExprCompute FnPlusMillis [t, ExprCast (TypeScalar ScalarInt8) ms]

||| An outcome (done or failed) as a literal of the type Result's `outcome` holds.
export
outcomeValue : FlowNames -> How -> ExprDesc
outcomeValue ns h = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration EHow) (SubsetSome (neMap howName outcomes))) (howName h).text)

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

||| Every kind of group: each root kind (a root is the group of its start) and each group kind.
export
groupKinds : Flow -> NonEmpty Name
groupKinds f = let MkNonEmpty r rs = f.roots in MkNonEmpty r.name (map (.name) rs ++ map (.name) f.groups)

enumerations : FlowNames -> Flow -> List EnumerationDesc
enumerations ns f =
  [ MkEnumeration (ns.enumeration ETaskKind) (ValuesUnordered (taskKinds f))
  , MkEnumeration (ns.enumeration ERootKind) (ValuesUnordered (neMap (.name) f.roots))
  , MkEnumeration (ns.enumeration EHow) (ValuesUnordered (neMap howName hows))
  , MkEnumeration (ns.enumeration EAdmission) (ValuesUnordered (neMap admissionName admissions))
  , MkEnumeration (ns.enumeration EGroupKind) (ValuesUnordered (groupKinds f)) ]

relations : FlowNames -> List RelationDesc
relations ns =
  let enum = \e => TypeEnum (ns.enumeration e) SubsetEvery
      rootKey = MkNonEmpty aRoot []
      taskKey = MkNonEmpty aRoot [aTask]
      attemptKey = MkNonEmpty aRoot [aTask, aAttempt]
      root = caller aRoot sha256
      task = caller aTask sha256
      attempt = caller aAttempt sha256 in
  [ MkRelation (ns.relation RRoot) rootKey
      (DefinitionBase (WriteInsertOnly ClockOwnRows) (MkNonEmpty root [caller aKind (enum ERootKind), stamped aAt]))
  , inRoot (ns.relation RTask) taskKey (MkNonEmpty root [task, caller aKind (enum ETaskKind), caller aDue timestamp])
  , inRoot (ns.relation RClaim) attemptKey
      (MkNonEmpty root [task, attempt, caller aHolder sha256, stamped aAt, caller aUntil timestamp])
  , inRoot (ns.relation RAttemptEnd) attemptKey (MkNonEmpty root [task, attempt, caller aHow (enum EHow), stamped aAt])
  , inRoot (ns.relation RResult) taskKey
      (MkNonEmpty root [task, attempt, caller aOutcome (TypeEnum (ns.enumeration EHow) (SubsetSome (neMap howName outcomes))), caller aKind (enum ETaskKind)])
  , inRoot (ns.relation RRequeue) attemptKey
      (MkNonEmpty root [task, attempt, caller aDue timestamp,
        MkBaseAttribute aNext sha256 (WritingComputed (ExprCompute FnFramedSha256 [ExprRow aAttempt]))])
  , MkRelation (ns.relation RAdmission) rootKey (DefinitionBase (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty root [caller aOutcome (enum EAdmission), stamped aAt]))
  , inRoot (ns.relation RGroup) (MkNonEmpty aRoot [aGroup]) (MkNonEmpty root
      [ caller aGroup sha256, caller aKind (enum EGroupKind), caller aParent sha256
      , MkBaseAttribute aFinish sha256 (WritingComputed (ExprCompute FnFramedSha256 [ExprRow aGroup, ExprRow aKind])) ])
  , inRoot (ns.relation RMember) taskKey (MkNonEmpty root [task, caller aGroup sha256])
  , MkRelation (ns.relation RPending) (MkNonEmpty aRoot [aGroup]) (DefinitionDerived
      (MkNonEmpty (MkAttribute aRoot sha256) [MkAttribute aGroup sha256])
      (RelRules (MkNonEmpty
        (MkRule [MkAtom (SourceRelation (ns.relation RMember)) []]
          [ExprAntijoin (SourceRelation (ns.relation RResult))
             [MkBinding aRoot (ExprAttribute 0 aRoot), MkBinding aTask (ExprAttribute 0 aTask)]]
          (MkNonEmpty (MkProjected aRoot (HeadTerm (ExprAttribute 0 aRoot))) [MkProjected aGroup (HeadTerm (ExprAttribute 0 aGroup))]))
        [MkRule [MkAtom (SourceRelation (ns.relation RGroup)) []]
          [ ExprCompare CompareNe (ExprAttribute 0 aGroup) (ExprAttribute 0 aParent)
          , ExprAntijoin (SourceRelation (ns.relation RResult))
              [MkBinding aRoot (ExprAttribute 0 aRoot), MkBinding aTask (ExprAttribute 0 aFinish)] ]
          (MkNonEmpty (MkProjected aRoot (HeadTerm (ExprAttribute 0 aRoot))) [MkProjected aGroup (HeadTerm (ExprAttribute 0 aParent))])])))
  , MkRelation (ns.relation RSpent) (MkNonEmpty aRoot [aTask, aSpent]) (DefinitionDerived
      (MkNonEmpty (MkAttribute aRoot sha256) [MkAttribute aTask sha256, MkAttribute aSpent natural])
      (RelRules (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation (ns.relation RAttemptEnd)) []
        , MkAtom (SourceRelation (ns.relation RRequeue))
            (map (\n => MkBinding n (ExprAttribute 0 n)) [aRoot, aTask, aAttempt]) ]
        [ExprCompare CompareEq (ExprAttribute 0 aHow) (ExprLiteral (howValue ns Spent))]
        (MkNonEmpty (MkProjected aRoot (HeadTerm (ExprAttribute 0 aRoot)))
          [MkProjected aTask (HeadTerm (ExprAttribute 0 aTask)), MkProjected aSpent HeadCount])) []))) ]

||| A task's first attempt: framedSha256(root, task), one framing of two values, so no attempt that follows another
||| (framedSha256 of one value) is ever a first.
export
firstAttempt : ExprDesc -> ExprDesc -> ExprDesc
firstAttempt root task = ExprCompute FnFramedSha256 [root, task]

side : FlowNames -> DenRelation -> NonEmpty Name -> List ExprDesc -> SideDesc
side ns r ts w = MkSide (ns.relation r) (neMap TermAttribute ts) w

||| The row's `how` is one of `hs`.
howIn : FlowNames -> NonEmpty How -> ExprDesc
howIn ns hs = ExprIn (ExprRow aHow) (neMap (howValue ns) hs)

||| den's longest lease, as a literal: a claim's `until` is at most this after its `at` (Den.Flow.longestLeaseMillis).
longestLease : ExprDesc
longestLease = literalNatural "800000"

constraints : FlowNames -> List ConstraintDesc
constraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      taskKey = MkNonEmpty aRoot [aTask]
      attemptKey = MkNonEmpty aRoot [aTask, aAttempt] in
  [ c CTaskOfRoot (RuleInclusion (side ns RTask (MkNonEmpty aRoot []) []) (side ns RRoot (MkNonEmpty aRoot []) []))
  , c CClaimOfTask (RuleInclusion (side ns RClaim taskKey []) (side ns RTask taskKey []))
  , c CClaimAfterEnd (RuleInclusion
      (side ns RClaim attemptKey [ExprCompare CompareNe (ExprRow aAttempt) (firstAttempt (ExprRow aRoot) (ExprRow aTask))])
      (side ns RRequeue (MkNonEmpty aRoot [aTask, aNext]) []))
  , c CClaimLease (RuleTuple (ns.relation RClaim) (ExprAnd (MkNonEmpty
      (ExprCompare CompareGt (ExprRow aUntil) (ExprRow aAt))
      [ExprCompare CompareLe (ExprRow aUntil) (plusMillis (ExprRow aAt) longestLease)])))
  , c CEndOfClaim (RuleInclusion (side ns RAttemptEnd attemptKey []) (side ns RClaim attemptKey []))
  , c CResultOfEnd (RuleInclusion (side ns RResult (MkNonEmpty aRoot [aTask, aAttempt, aOutcome]) [])
      (side ns RAttemptEnd (MkNonEmpty aRoot [aTask, aAttempt, aHow]) []))
  , c CRequeueOfEnd (RuleInclusion (side ns RRequeue attemptKey [])
      (side ns RAttemptEnd attemptKey [howIn ns requeueing]))
  , c CRequeueNext (RuleKey (side ns RRequeue (MkNonEmpty aRoot [aTask, aNext]) []))
  , c CGroupOfRoot (RuleInclusion (side ns RGroup (MkNonEmpty aRoot []) []) (side ns RRoot (MkNonEmpty aRoot []) []))
  , c CGroupParent (RuleInclusion (side ns RGroup (MkNonEmpty aRoot [aParent]) []) (side ns RGroup (MkNonEmpty aRoot [aGroup]) []))
  , c CGroupFinish (RuleKey (side ns RGroup (MkNonEmpty aRoot [aFinish]) []))
  , c CResultKind (RuleInclusion (side ns RResult (MkNonEmpty aRoot [aTask, aKind]) []) (side ns RTask (MkNonEmpty aRoot [aTask, aKind]) []))
  , c CMemberOfTask (RuleInclusion (side ns RMember taskKey []) (side ns RTask taskKey []))
  , c CMemberOfGroup (RuleInclusion (side ns RMember (MkNonEmpty aRoot [aGroup]) []) (side ns RGroup (MkNonEmpty aRoot [aGroup]) []))
  , c CRootAdmitted (RuleInclusion (side ns RRoot (MkNonEmpty aRoot []) [])
      (side ns RAdmission (MkNonEmpty aRoot []) [ExprCompare CompareEq (ExprRow aOutcome) (ExprLiteral (admissionValue ns Admitted))])) ]

-- The module ----------------------------------------------------------------------------------------------------------

||| A flow's attempts as declarations, indexed by the flow they lower. Its constructor is private: only
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another.
export
record DenModule (f : Flow) where
  constructor MkDenModule
  names        : FlowNames
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  conflicts    : NonEmpty (ConflictSite, Conflict)

||| The expected conflicts of every attempt program: a second claim of an attempt, a second end of an attempt (by its
||| key, or by a result or requeue whose end another call already made), a second result of a task.
conflictTable : NonEmpty (ConflictSite, Conflict)
conflictTable = MkNonEmpty (PrimaryKeyOf RClaim, AlreadyClaimed)
  [ (PrimaryKeyOf RAttemptEnd, AlreadyEnded), (Named CResultOfEnd, AlreadyEnded), (Named CRequeueOfEnd, AlreadyEnded)
  , (PrimaryKeyOf RResult, AlreadyResulted), (PrimaryKeyOf RRequeue, AlreadyEnded) ]

export
lowerAttempts : (at : JsonPath) -> (c : CheckedFlow) -> Outcome (DenModule c.flow)
lowerAttempts at c = mintNames at c.flow.stem `andThen` \ns =>
  Done (MkDenModule ns (enumerations ns c.flow) (relations ns) (constraints ns) conflictTable)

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
moduleConflicts : DenModule f -> NonEmpty (ConflictSite, Conflict)
moduleConflicts = (.conflicts)

||| The installation's one lock group of root graphs, declared in each schema layer that holds a flow.
export
rootLockGroupDesc : LockGroupDesc
rootLockGroupDesc = MkLockGroup rootLockGroup (MkNonEmpty (MkAttribute aRoot sha256) []) FirstInsertWriteOnce LockingKeyed
