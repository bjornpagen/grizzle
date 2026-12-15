||| Den.Lower.Schema: a checked flow's attempts as declarations of the app's schema (slice 1 of den's lowering). Every
||| attempt of a task is one claim, ended at most once, and a task has at most one result, by keys, not by care:
|||
|||   <P>Root(root, kind, at)                     key (root)                insert-only: a root is never forgotten
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
|||   <P>Task(root, task, kind, due)              key (root, task)          in DenRoot
|||   <P>Claim(root, task, attempt, holder, at, until) key (root, task, attempt) in DenRoot: holder names its caller
|||   <P>AttemptEnd(root, task, attempt, how, at) key (root, task, attempt) in DenRoot: an attempt ends once
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
|||   <P>Result(root, task, attempt, outcome)     key (root, task)          in DenRoot: a task has one result
|||   <P>Requeue(root, task, attempt, next, due)  key (root, task, attempt) in DenRoot: the next attempt's due
|||
||| A result is an end whose `how` is its outcome (ResultOfEnd), a requeue an end that is not a result
||| (RequeueOfEnd), and a claim after the first is the attempt a requeue queued (ClaimAfterEnd), so a commit concurrent with a
=======
|||   <P>Lease(root, task, attempt, kind,     key (root, task, attempt) mutable in DenRoot: a live claim, written by
|||     holder, until)                        the claim's statement and deleted by its end's, so the claims whose lease
|||                                           passed are an index walk by (kind, until), never a scan of the history;
|||                                           its claim's (LeaseOfClaim), of its task's kind (LeaseKind)
|||   <P>Result(root, task, attempt, outcome, kind) key (root, task)        in DenRoot: a task has one result; its kind
|||                                               the task's (ResultKind), so a value beside it is held by kind
|||   <P>Requeue(root, task, attempt, kind, next, due)  key (root, task, attempt) in DenRoot: an attempt's one successor, its task's kind (RequeueKind), and
|||                                               its due; next = framedSha256(attempt), computed in the row
|||   <P>Group(root, group, kind, parent, finish) key (root, group)        in DenRoot: a root's group (group = parent =
|||                                               root) or a group's (spawned in its parent); finish =
|||                                               framedSha256(group, kind), computed in the row: its finish task
|||   <P>Member(root, task, group)                key (root, task)          in DenRoot: the group a task was spawned in
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||   <P>Task(root, task, kind, due)              key (root, task)          in <P>RootLock
|||   <P>Claim(root, task, attempt, holder, at, until) key (root, task, attempt) in <P>RootLock: holder names its caller
|||   <P>AttemptEnd(root, task, attempt, how, at) key (root, task, attempt) in <P>RootLock: an attempt ends once
|||   <P>Lease(root, task, attempt, kind,     key (root, task, attempt) mutable in <P>RootLock: a live claim, written by
|||     holder, until)                        the claim's statement and deleted by its end's, so the claims whose lease
|||                                           passed are an index walk by (kind, until), never a scan of the history;
|||                                           its claim's (LeaseOfClaim), of its task's kind (LeaseKind)
|||   <P>Result(root, task, attempt, outcome, kind) key (root, task)        in <P>RootLock: a task has one result; its kind
|||                                               the task's (ResultKind), so a value beside it is held by kind
|||   <P>Requeue(root, task, attempt, kind, next, due)  key (root, task, attempt) in <P>RootLock: an attempt's one successor, its task's kind (RequeueKind), and
|||                                               its due; next = framedSha256(attempt), computed in the row
|||   <P>Group(root, group, kind, parent, finish) key (root, group)        in <P>RootLock: a root's group (group = parent =
|||                                               root) or a group's (spawned in its parent); finish =
|||                                               framedSha256(group, kind), computed in the row: its finish task
|||   <P>Member(root, task, group)                key (root, task)          in <P>RootLock: the group a task was spawned in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||   <P>Pending(root, group)                     key (every attribute)     derived: a group with a member of no result,
|||                                               or a child group whose finish has no result
|||   <P>ReadyFirst(root, task, kind, due)    key (root, task)          derived: a task never claimed, of no result
|||   <P>ReadyAgain(root, task, attempt,      key (root, task, attempt) derived: the attempt a requeue queued (its next),
|||     kind, due)                                                      unclaimed, of a task with no result
|||                                           Both stored and kept by their sources' writes, each unique by its source's
|||                                           key (Task's; RequeueNext), so a Due poll walks each by (kind, due), never
|||                                           the task history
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
||| lapse of the same attempt meets on AttemptEnd's key: one ends it, the other's end is refused by the key and read
||| back as AlreadyEnded. Every relation of a root's graph leads its key with the root, under the lock group DenRoot
||| (written once a key), so every program of one root serializes on its lock and decides on what committed before.
module Den.Lower.Schema

import Data.List
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Types
import Grizzle.Refusal
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| lapse of the same attempt never both end it: every relation of a root's graph leads its key with the root, under
||| the flow's lock group <P>RootLock, so every program of one root serializes on its lock and decides on what committed
||| before (the later end reads the earlier one back, `ended`).
module Den.Lower.Schema

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Json
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Logical.Arm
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
import Den.Flow
import Den.Check
import Den.Lower.Names

%default total

-- What a raised constraint means ----------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A conflict a program expects under concurrency: answered on its success channel, read back, never a refusal.
public export
data Conflict = AlreadyClaimed | AlreadyEnded | AlreadyResulted
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A conflict a program expects under concurrency is one of den's arms (Logical.Write's DenArm, the one vocabulary the
-- checker names den's programs' arms by): answered on its success channel, never a refusal.

||| The success arm a program answers a conflict on, as the description spells it.
public export
conflictName : DenArm -> Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
conflictName AlreadyClaimed = MkName "alreadyClaimed" Refl
conflictName AlreadyEnded = MkName "alreadyEnded" Refl
conflictName AlreadyResulted = MkName "alreadyResulted" Refl
conflictName SeatTaken = MkName "seatTaken" Refl
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
conflictName ResourceBusy = MkName "resourceBusy" Refl

export
conflictWordsDistinct : Names.distinctWords (map (\c => (Schema.conflictName c).text) Arm.denArms) = True
conflictWordsDistinct = Refl

||| Each arm spelt as the checker reads it back (Logical.Write.denArmName).
export
conflictNamesRead : map (\c => (Schema.conflictName c).text) Arm.denArms = map (\c => (denArmName c).userNameText) Arm.denArms
conflictNamesRead = Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| Where an expected conflict is raised: a relation's primary key, or a named constraint. Never "every constraint
||| of a relation": a constraint not listed here is a refusal.
public export
data ConflictSite = PrimaryKeyOf DenRelation | Named DenConstraint

<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Attribute names and types ----------------------------------------------------------------------------------------

aRoot, aTask, aKind, aAt, aDue, aAttempt, aUntil, aHow, aOutcome, aNext, aHolder : Name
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
=======
||| The expected conflicts of every attempt program: a second claim of an attempt, a second end of an attempt (by its
||| key, or by a result or requeue whose end another call already made), a second result of a task. The one table a
||| program's expected conflict is read from (`expected`).
public export
conflictTable : NonEmpty (ConflictSite, DenArm)
conflictTable = MkNonEmpty (Named CClaimOnce, AlreadyClaimed)
  [ (Named CLeaseOnce, AlreadyClaimed), (PrimaryKeyOf RAttemptEnd, AlreadyEnded), (Named CResultOfEnd, AlreadyEnded), (Named CRequeueOfEnd, AlreadyEnded)
  , (PrimaryKeyOf RResult, AlreadyResulted), (PrimaryKeyOf RRequeue, AlreadyEnded), (Named CSeatTurn, SeatTaken), (Named CHoldTurn, ResourceBusy) ]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Where an expected conflict is raised: a named key, its unique violation rolling the call back whole. Never "every
||| constraint of a relation": a constraint not listed here is a refusal.
public export
data ConflictSite = Named DenConstraint

||| The expected conflicts of den's programs: a key a concurrent call of another root took first, a resource's slot (a
||| claim). The one table a program's expected conflict is read from (`expected`).
public export
conflictTable : NonEmpty (ConflictSite, DenArm)
conflictTable = MkNonEmpty (Named CHoldTurn, ResourceBusy) []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The conflict the table lists for a named constraint.
public export
namedConflict : DenConstraint -> List (ConflictSite, DenArm) -> Lookup DenArm
namedConflict _ [] = Missing
namedConflict c ((Named d, x) :: rest) = if constraintWord c == constraintWord d then Found x else namedConflict c rest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
namedConflict c ((PrimaryKeyOf _, _) :: rest) = namedConflict c rest
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

public export
listed : Lookup a -> Bool
listed (Found _) = True
listed Missing = False

found : (l : Lookup a) -> (0 _ : listed l = True) -> a
found (Found x) _ = x
found Missing Refl impossible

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
admissionName Admitted = MkName "admitted" Refl
admissionName Skipped = MkName "skipped" Refl

||| An admission outcome as a literal of the type `outcome` holds.
export
admissionValue : FlowNames -> Admission -> ValueDesc
admissionValue ns a = ValueTyped (TypeEnum (ns.enumeration EAdmission) SubsetEvery) (admissionName a).text

-- How an attempt ended ---------------------------------------------------------------------------------------------

||| An end that is the task's result.
public export
data OutcomeHow = Done_ | Failed_

||| An end a live attempt asks for itself with a delay: transient (due now), later (due after the delay it asked),
||| fenced (its credentials were refused).
public export
data AskedHow = Transient | Later | Fenced

||| An end that queues a next attempt: spent (the call failed and its next attempt is due at the ladder's rung), one a
||| live attempt asked for, or lapsed (its lease ran out before it ended).
public export
data RequeueHow = Spent | Asked AskedHow | Lapsed

||| How an attempt ended: with the task's result, or requeued.
public export
data How = Resulted OutcomeHow | Requeued RequeueHow

public export
outcomeHows : NonEmpty OutcomeHow
outcomeHows = MkNonEmpty Done_ [Failed_]

public export
askedHows : NonEmpty AskedHow
askedHows = MkNonEmpty Transient [Later, Fenced]

public export
requeueHows : NonEmpty RequeueHow
requeueHows = MkNonEmpty Spent [Asked Transient, Asked Later, Asked Fenced, Lapsed]

public export
hows : NonEmpty How
hows = MkNonEmpty (Resulted Done_) (Resulted Failed_ :: map Requeued (neToList requeueHows))

public export
outcomeName : OutcomeHow -> Name
outcomeName Done_ = MkName "done" Refl
outcomeName Failed_ = MkName "failed" Refl

public export
askedName : AskedHow -> Name
askedName Transient = MkName "transient" Refl
askedName Later = MkName "later" Refl
askedName Fenced = MkName "fenced" Refl

public export
requeueName : RequeueHow -> Name
requeueName Spent = MkName "spent" Refl
requeueName (Asked a) = askedName a
requeueName Lapsed = MkName "lapsed" Refl

public export
howName : How -> Name
howName (Resulted o) = outcomeName o
howName (Requeued r) = requeueName r

export
howWordsDistinct : Names.distinctWords (map (\h => (Schema.howName h).text) (neToList Schema.hows)) = True
howWordsDistinct = Refl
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

||| A handle of `How` as a literal of the type `how` holds.
export
howValue : FlowNames -> How -> ValueDesc
howValue ns h = ValueTyped (TypeEnum (ns.enumeration EHow) SubsetEvery) (howName h).text

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A timestamp `ms` milliseconds after `t` (plusMillis takes its milliseconds as an int8; den's delays are naturals,
||| each read as an int8, which every natural is).
export
plusMillis : ExprDesc -> ExprDesc -> ExprDesc
plusMillis t ms = ExprCompute FnPlusMillis [t, ExprCast (TypeScalar ScalarInt8) ms]

||| The type Result's `outcome` holds: the ends that are a result.
export
outcomeType : FlowNames -> TypeDesc
outcomeType ns = TypeEnum (ns.enumeration EHow) (SubsetSome (neMap outcomeName outcomeHows))

||| The type a requeue's `how` parameter holds: the ends a live attempt asks for.
export
askedType : FlowNames -> TypeDesc
askedType ns = TypeEnum (ns.enumeration EHow) (SubsetSome (neMap askedName askedHows))

||| An outcome as a literal of the type Result's `outcome` holds.
export
outcomeValue : FlowNames -> OutcomeHow -> ExprDesc
outcomeValue ns o = ExprLiteral (ValueTyped (outcomeType ns) (outcomeName o).text)

||| A natural number literal, typed (`ValueTyped`), so the checker reads its text against the type it states: its text is
||| the number's own, never a caller's.
export
literalNatural : Nat -> ExprDesc
literalNatural n = ExprLiteral (ValueTyped (TypeScalar ScalarNatural) (show n))

||| A count of milliseconds as a natural literal.
export
literalMillis : Bits64 -> ExprDesc
literalMillis n = ExprLiteral (ValueTyped (TypeScalar ScalarNatural) (show n))

||| An int4 literal.
export
literalInt4 : Bits32 -> ExprDesc
literalInt4 n = ExprLiteral (ValueTyped (TypeScalar ScalarInt4) (show n))

||| An int8 literal.
export
literalInt8 : Int8 -> ExprDesc
literalInt8 n = ExprLiteral (ValueTyped (TypeScalar ScalarInt8) (show n))

-- Columns, as the relation that holds them -------------------------------------------------------------------------

||| A row of relation `s`, as a constraint's `where` and a computed column read it.
export
data Row : RelShape -> Type where
  TheRow : Row s

||| Column `c` of the row.
export
cell : Row s -> (c : DenCol) -> {auto 0 ok : HasCol s c} -> ExprDesc
cell _ c = ExprRow (colName c)

||| Column `c` of the rule's atom `i`, which ranges over relation `s`.
export
attrOf : (s : RelShape) -> (i : SafeNat) -> (c : DenCol) -> {auto 0 ok : HasCol s c} -> ExprDesc
attrOf _ i c = ExprAttribute i (colName c)

||| A binding of column `c` of relation `s` (an atom's, or an antijoin's).
public export
data BindingOf : RelShape -> Type where
  Bind : (c : DenCol) -> {auto 0 ok : HasCol s c} -> ExprDesc -> BindingOf s

export
bindingOf : BindingOf s -> BindingDesc
bindingOf (Bind c e) = MkBinding (colName c) e

||| A rule's projected column of the relation it writes: one of den's (a term, or a count), or an author's field (of a
||| composed relation).
public export
data OutOf : RelShape -> Type where
  Out : (c : DenCol) -> {auto 0 ok : HasCol s c} -> ExprDesc -> OutOf s
  OutCount : (c : DenCol) -> {auto 0 ok : HasCol s c} -> OutOf s
  OutAggregate : (c : DenCol) -> {auto 0 ok : HasCol s c} -> AggregateFn -> ExprDesc -> OutOf s
  OutField : Name -> ExprDesc -> OutOf (Composed k)

export
projectedOf : OutOf s -> ProjectedDesc
projectedOf (Out c e) = MkProjected (colName c) (HeadTerm e)
projectedOf (OutCount c) = MkProjected (colName c) HeadCount
projectedOf (OutAggregate c fn e) = MkProjected (colName c) (HeadAggregate fn e)
projectedOf (OutField n e) = MkProjected n (HeadTerm e)

||| A rule writing relation `s`: its projection is `s`'s row. Built only by `rule`.
export
data RuleOf : RelShape -> Type where
  MkRuleOf : RuleDesc -> RuleOf s

export
ruleDesc : RuleOf s -> RuleDesc
ruleDesc (MkRuleOf r) = r

||| A rule writing relation `s`: its atoms, its guards, and the row it projects.
export
rule : List AtomDesc -> List ExprDesc -> NonEmpty (OutOf s) -> RuleOf s
rule as gs ps = MkRuleOf (MkRule as gs (neMap projectedOf ps))

||| A rule writing one of den's relations.
export
into : (r : DenRelation) -> List AtomDesc -> List ExprDesc -> NonEmpty (OutOf (Fixed r)) -> RuleOf (Fixed r)
into _ = rule

||| A rule writing a relation den composes, of shape `s`.
export
intoComposed : (s : ComposedShape) -> List AtomDesc -> List ExprDesc -> NonEmpty (OutOf (Composed s)) -> RuleOf (Composed s)
intoComposed _ = rule

||| Rows inserted into a relation den composes, named `n`, of shape `s`, one rule an arm.
export
insertComposed : (s : ComposedShape) -> Name -> NonEmpty (RuleOf (Composed s)) -> ChangeDesc
insertComposed _ n arms = oneBranch ChangeInsert n (TuplesExpr (RelRules (neMap ruleDesc arms))) []

||| A projected column of a read-back's heading, den's column of the same name.
export
back : DenCol -> ExprDesc -> ProjectedDesc
back c e = MkProjected (colName c) (HeadTerm e)

||| One of den's own parameters, as a term.
export
param : DenParam -> ExprDesc
param p = ExprParam (paramName p)

||| One of den's own parameters, declared at its type.
export
typed : TypeDesc -> DenParam -> ParamDesc
typed t p = MkParam (paramName p) (ParamScalar t)

||| An atom of one of den's relations, its bindings that relation's columns.
export
atom : FlowNames -> (r : DenRelation) -> List (BindingOf (Fixed r)) -> AtomDesc
atom ns r bs = MkAtom (SourceRelation (ns.relation r)) (map bindingOf bs)

||| No row of one of den's relations at these bindings.
export
absent : FlowNames -> (r : DenRelation) -> List (BindingOf (Fixed r)) -> ExprDesc
absent ns r bs = ExprAntijoin (SourceRelation (ns.relation r)) (map bindingOf bs)

||| A row of one of den's relations at these bindings.
export
present : FlowNames -> (r : DenRelation) -> List (BindingOf (Fixed r)) -> ExprDesc
present ns r bs = ExprSemijoin (SourceRelation (ns.relation r)) (map bindingOf bs)

||| Rows inserted into one of den's relations, one rule an arm.
export
insert : FlowNames -> (r : DenRelation) -> NonEmpty (RuleOf (Fixed r)) -> ChangeDesc
insert ns r arms = oneBranch ChangeInsert (ns.relation r) (TuplesExpr (RelRules (neMap ruleDesc arms))) []

||| An author's field of a composed relation's row.
export
fieldCell : Row (Composed k) -> Name -> ExprDesc
fieldCell _ n = ExprRow n

||| A constraint's side over relation `name` of shape `s`: den's columns of its terms, then an author's (a composed
||| relation's), then its `where`, reading the side's own row.
export
sideWith : (s : RelShape) -> Name -> NonEmpty (ColOf s) -> List Name -> (Row s -> List ExprDesc) -> SideDesc
sideWith s n ts fs w =
  let MkNonEmpty t rest = neMap (TermAttribute . colOfName) ts in
  MkSide n (MkNonEmpty t (rest ++ map TermAttribute fs)) (w TheRow)

||| A constraint's side over relation `name` of shape `s`: its terms, then its `where`, reading the side's own row.
export
sideOf : (s : RelShape) -> Name -> NonEmpty (ColOf s) -> (Row s -> List ExprDesc) -> SideDesc
sideOf s n ts = sideWith s n ts []

||| A constraint's side over one of den's relations.
export
side : FlowNames -> (r : DenRelation) -> NonEmpty (ColOf (Fixed r)) -> (Row (Fixed r) -> List ExprDesc) -> SideDesc
side ns r = sideOf (Fixed r) (ns.relation r)

||| A tuple constraint over relation `name` of shape `s`, its predicate reading the row.
export
tupleOn : (s : RelShape) -> Name -> (Row s -> ExprDesc) -> ConstraintRuleDesc
tupleOn _ n p = RuleTuple n (p TheRow)

||| A side with no `where`.
export
whole : Row s -> List ExprDesc
whole _ = []

-- A relation's heading -----------------------------------------------------------------------------------------------

export
sha256, timestamp, natural : TypeDesc
sha256 = TypeScalar ScalarSha256
timestamp = TypeScalar ScalarTimestamp
natural = TypeScalar ScalarNatural

||| How a column of a base relation of shape `s` gets its value: its caller's, at a type; the writing transaction's
||| time; or framedSha256 of columns of its own row (den's, then an author's).
public export
data ColSpec : RelShape -> Type where
  Caller : TypeDesc -> ColSpec s
  Stamped : ColSpec s
  FramedOf : NonEmpty (ColOf s) -> List Name -> ColSpec s
  ||| A column den computes from the row: a request's root, framedSha256 of its kind (a constant of the kind) and its
  ||| key, so a caller writes the key alone.
  Computed : ExprDesc -> ColSpec s

||| Each column of a heading, its spec beside it, the heading's columns exactly (`relCols`), in its order.
public export
data Heading : (DenCol -> Type) -> NonEmpty DenCol -> Type where
  MkHeading : {c : DenCol} -> {cs : List DenCol} -> p c -> AllCols p cs -> Heading p (MkNonEmpty c cs)

specAttr : {s : RelShape} -> DenCol -> ColSpec s -> BaseAttributeDesc
specAttr c (Caller t) = MkBaseAttribute (colName c) t WritingCaller
specAttr c Stamped = MkBaseAttribute (colName c) timestamp WritingTransactionTime
specAttr c (FramedOf cs fs) =
  MkBaseAttribute (colName c) sha256 (WritingComputed (ExprCompute FnFramedSha256 (map (ExprRow . colOfName) (neToList cs) ++ map ExprRow fs)))
specAttr c (Computed e) = MkBaseAttribute (colName c) sha256 (WritingComputed e)

||| Each column of a list with its spec, as base attributes.
export
attrsOf : {cs : List DenCol} -> ((c : DenCol) -> p c -> a) -> AllCols p cs -> List a
attrsOf f HNil = []
attrsOf {cs = c :: _} f (x :+ xs) = f c x :: attrsOf f xs

export
headingOf : {ne : NonEmpty DenCol} -> ((c : DenCol) -> p c -> a) -> Heading p ne -> NonEmpty a
headingOf f (MkHeading {c} x xs) = MkNonEmpty (f c x) (attrsOf f xs)

||| A base relation of shape `s` named `n`: its key, how it is written, and its heading.
export
baseOf : (s : RelShape) -> Name -> NonEmpty (ColOf s) -> WriteModeDesc -> Heading (\_ => ColSpec s) (relCols s) -> RelationDesc
baseOf s n k w h = MkRelation n (DefinitionBase (neMap colOfName k) w (headingOf specAttr h))

||| A base relation of den's, by its constructor.
base : FlowNames -> (r : DenRelation) -> NonEmpty (ColOf (Fixed r)) -> WriteModeDesc
    -> Heading (\_ => ColSpec (Fixed r)) (relCols (Fixed r)) -> RelationDesc
base ns r = baseOf (Fixed r) (ns.relation r)

||| A derived relation of den's: its key, its heading's types, its rules.
derived : FlowNames -> (r : DenRelation) -> NonEmpty (ColOf (Fixed r)) -> Heading (\_ => TypeDesc) (relCols (Fixed r))
       -> NonEmpty (RuleOf (Fixed r)) -> RelationDesc
derived ns r k h rules =
  MkRelation (ns.relation r) (DefinitionDerived (DerivedKeyDeclared (neMap colOfName k)) (headingOf (\c, t => MkAttribute (colName c) t) h) (RelRules (neMap ruleDesc rules)) [])

||| A caller's attribute of an author's field.
export
field : AttributeDesc -> BaseAttributeDesc
field f = MkBaseAttribute f.name f.type WritingCaller

||| A relation den composes for a flow, of shape `s`, named `n`: its key, how it is written, den's columns, then the
||| author's (each its caller's).
export
composed : (s : ComposedShape) -> Name -> NonEmpty (ColOf (Composed s)) -> WriteModeDesc
        -> Heading (\_ => ColSpec (Composed s)) (composedCols s) -> List BaseAttributeDesc -> RelationDesc
composed s n k w h fs =
  let MkNonEmpty a as = headingOf specAttr h in
  MkRelation n (DefinitionBase (neMap colOfName k) w (MkNonEmpty a (as ++ fs)))

||| The writing of every relation of a root's graph but Lease: insert-only (an attempt, an end, a result is a new row),
||| its clock the root's lock group's, whose key (the root) leads its key. Its rows never leave, so an inclusion into it
||| is probed only for arrivals, locking nothing. Lease alone is mutable in the group: the live claims, a row deleted
||| by the end of its attempt.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
inRoot : WriteModeDesc
inRoot = WriteInsertOnly (ClockUnderGroup rootLockGroup)
=======
inRoot : FlowNames -> WriteModeDesc
inRoot ns = WriteInsertOnly (ClockUnderGroup ns.rootLock)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
inRoot : FlowNames -> WriteModeDesc
inRoot ns = WriteInsertOnly (ClockUnderGroup ns.rootLock)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inRoot : FlowNames -> WriteModeDesc
inRoot ns = WriteInsertOnly (ClockUnderGroup ns.rootLock)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The kinds of den's enumerations of kinds: a task kind (each finish's among them), a root kind, a group kind.
public export
data KindEnum = TaskKinds | RootKinds | GroupKinds

public export
kindEnumeration : KindEnum -> DenEnumeration
kindEnumeration TaskKinds = ETaskKind
kindEnumeration RootKinds = ERootKind
kindEnumeration GroupKinds = EGroupKind

||| A kind as a value of its enumeration.
export
kindHandle : FlowNames -> KindEnum -> Name -> ValueDesc
kindHandle ns e k = ValueTyped (TypeEnum (ns.enumeration (kindEnumeration e)) SubsetEvery) k.text

||| A kind as a literal of its enumeration.
export
kindValue : FlowNames -> KindEnum -> Name -> ExprDesc
kindValue ns e k = ExprLiteral (kindHandle ns e k)

-- Declarations ---------------------------------------------------------------------------------------------------------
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

||| Every kind a claim names: each task kind, then each group's and each root's finish.
taskKinds : Flow -> NonEmpty Name
taskKinds f =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let MkNonEmpty r rs = f.roots in
  MkNonEmpty r.finish.kind
    (map (\x => x.finish.kind) rs ++ map (\g => g.finish.kind) f.groups ++ map (\t => t.name) f.tasks)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let MkNonEmpty r rs = rootsOf f.sigs in
  MkNonEmpty r.finish.kind
    (map (\x => x.finish.kind) rs ++ map (\g => g.finish.kind) (groupList f.sigs) ++ map (\t => t.name) (taskList f.sigs))

||| Every kind of group: each root kind (a root is the group of its start) and each group kind.
groupKindNames : Flow -> NonEmpty Name
groupKindNames f = neMap (groupKindName f.sigs) (groupKinds f.sigs)

||| A flow's pause targets, each a value of <P>PauseTarget an operator pauses by name: its resources, its pause handles
||| and its root kinds (at least one, so every flow can be paused; Den.Check holds the targets distinct).
export
pauseTargets : Flow -> NonEmpty Name
pauseTargets f = let MkNonEmpty r rs = rootsOf f.sigs in case map (.name) f.resources ++ f.pauseHandles of
  [] => MkNonEmpty r.name (map (.name) rs)
  (t :: ts) => MkNonEmpty t (ts ++ r.name :: map (.name) rs)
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

enumerations : FlowNames -> Flow -> List EnumerationDesc
enumerations ns f =
  [ MkEnumeration (ns.enumeration ETaskKind) (ValuesUnordered (taskKinds f))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , MkEnumeration (ns.enumeration ERootKind) (ValuesUnordered (neMap (.name) f.roots))
  , MkEnumeration (ns.enumeration EHow) (ValuesUnordered (neMap howName hows)) ]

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
  , inRoot (ns.relation RTask) taskKey (MkNonEmpty root [task, caller aKind (enum ETaskKind), caller aDue timestamp])
  , inRoot (ns.relation RClaim) attemptKey
      (MkNonEmpty root [task, attempt, caller aHolder sha256, stamped aAt, caller aUntil timestamp])
  , inRoot (ns.relation RAttemptEnd) attemptKey (MkNonEmpty root [task, attempt, caller aHow (enum EHow), stamped aAt])
  , inRoot (ns.relation RResult) taskKey
      (MkNonEmpty root [task, attempt, caller aOutcome (TypeEnum (ns.enumeration EHow) (SubsetSome (neMap howName outcomes)))])
  , inRoot (ns.relation RRequeue) attemptKey
      (MkNonEmpty root [task, attempt, caller aDue timestamp,
        MkBaseAttribute aNext natural (WritingComputed (ExprCompute FnAdd [ExprRow aAttempt, literalNatural "1"]))]) ]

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkEnumeration (ns.enumeration ERootKind) (ValuesUnordered (neMap (.name) (rootsOf f.sigs)))
  , MkEnumeration (ns.enumeration EHow) (ValuesUnordered (neMap howName hows))
  , MkEnumeration (ns.enumeration EAdmission) (ValuesUnordered (neMap admissionName admissions))
  , MkEnumeration (ns.enumeration EGroupKind) (ValuesUnordered (groupKindNames f)) ]
  ++ [MkEnumeration (ns.enumeration EPauseTarget) (ValuesUnordered (pauseTargets f))]
  ++ case map (.name) f.resources of
       [] => []
       (r :: rs) => [MkEnumeration (ns.enumeration EResource) (ValuesUnordered (MkNonEmpty r rs))]

||| Root and task: a task's key, and the leading columns of every relation of a task's graph.
export
taskKey : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> NonEmpty (ColOf s)
taskKey = MkNonEmpty (MkCol ColRoot) [MkCol ColTask]

||| Root, task and attempt: an attempt's key.
export
attemptKey : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask}
          -> {auto 0 a : HasCol s ColAttempt} -> NonEmpty (ColOf s)
attemptKey = MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt]

||| The root alone.
export
rootKey : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> NonEmpty (ColOf s)
rootKey = MkNonEmpty (MkCol ColRoot) []

||| A task's first attempt: framedSha256(root, task), one framing of two values, so no attempt that follows another
||| (framedSha256 of one value) is ever a first.
export
firstAttempt : ExprDesc -> ExprDesc -> ExprDesc
firstAttempt root task = ExprCompute FnFramedSha256 [root, task]

relations : FlowNames -> List RelationDesc
relations ns =
  let task0 : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RTask) c} -> ExprDesc
      task0 = attrOf (Fixed RTask) (safeNat 0)
      requeue0 : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RRequeue) c} -> ExprDesc
      requeue0 = attrOf (Fixed RRequeue) (safeNat 0)
      enum : {0 s : RelShape} -> DenEnumeration -> ColSpec s
      enum e = Caller (TypeEnum (ns.enumeration e) SubsetEvery)
      sha : {0 s : RelShape} -> ColSpec s
      sha = Caller sha256 in
  [ base ns RRoot rootKey (WriteInsertOnly ClockOwnRows) (MkHeading sha (enum ERootKind :+ Stamped :+ HNil))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , base ns RTask taskKey inRoot (MkHeading sha (sha :+ enum ETaskKind :+ Caller timestamp :+ HNil))
  , base ns RClaim attemptKey inRoot (MkHeading sha (sha :+ sha :+ sha :+ Stamped :+ Caller timestamp :+ HNil))
  , base ns RAttemptEnd attemptKey inRoot (MkHeading sha (sha :+ sha :+ enum EHow :+ Stamped :+ HNil))
  , base ns RLease attemptKey (WriteMutable rootLockGroup) (MkHeading sha (sha :+ sha :+ enum ETaskKind :+ sha :+ Caller timestamp :+ HNil))
  , base ns RResult taskKey inRoot (MkHeading sha (sha :+ sha :+ Caller (outcomeType ns) :+ enum ETaskKind :+ HNil))
  , base ns RRequeue attemptKey inRoot (MkHeading sha (sha :+ sha :+ enum ETaskKind :+ Caller timestamp :+ FramedOf (MkNonEmpty (MkCol ColAttempt) []) [] :+ HNil))
  , base ns RAdmission rootKey (WriteInsertOnly ClockOwnRows) (MkHeading sha (enum EAdmission :+ Stamped :+ HNil))
  , base ns RGroup (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) inRoot
      (MkHeading sha (sha :+ enum EGroupKind :+ sha :+ FramedOf (MkNonEmpty (MkCol ColGroup) [MkCol ColKind]) [] :+ HNil))
  , base ns RMember taskKey inRoot (MkHeading sha (sha :+ sha :+ HNil))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , base ns RTask taskKey (inRoot ns) (MkHeading sha (sha :+ enum ETaskKind :+ Caller timestamp :+ HNil))
  , base ns RClaim attemptKey (inRoot ns) (MkHeading sha (sha :+ sha :+ sha :+ Stamped :+ Caller timestamp :+ HNil))
  , base ns RAttemptEnd attemptKey (inRoot ns) (MkHeading sha (sha :+ sha :+ enum EHow :+ Stamped :+ HNil))
  , base ns RLease attemptKey (WriteMutable ns.rootLock) (MkHeading sha (sha :+ sha :+ enum ETaskKind :+ sha :+ Caller timestamp :+ HNil))
  , base ns RResult taskKey (inRoot ns) (MkHeading sha (sha :+ sha :+ Caller (outcomeType ns) :+ enum ETaskKind :+ HNil))
  , base ns RRequeue attemptKey (inRoot ns) (MkHeading sha (sha :+ sha :+ enum ETaskKind :+ Caller timestamp :+ FramedOf (MkNonEmpty (MkCol ColAttempt) []) [] :+ HNil))
  , base ns RAdmission rootKey (WriteInsertOnly ClockOwnRows) (MkHeading sha (enum EAdmission :+ Stamped :+ HNil))
  , base ns RGroup (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) (inRoot ns)
      (MkHeading sha (sha :+ enum EGroupKind :+ sha :+ FramedOf (MkNonEmpty (MkCol ColGroup) [MkCol ColKind]) [] :+ HNil))
  , base ns RMember taskKey (inRoot ns) (MkHeading sha (sha :+ sha :+ HNil))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , derived ns RPending (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) (MkHeading sha256 (sha256 :+ HNil))
      (MkNonEmpty
        (rule [MkAtom (SourceRelation (ns.relation RMember)) []]
          [absent ns RResult [Bind ColRoot (attrOf (Fixed RMember) (safeNat 0) ColRoot), Bind ColTask (attrOf (Fixed RMember) (safeNat 0) ColTask)]]
          (MkNonEmpty (Out ColRoot (attrOf (Fixed RMember) (safeNat 0) ColRoot)) [Out ColGroup (attrOf (Fixed RMember) (safeNat 0) ColGroup)]))
        [rule [MkAtom (SourceRelation (ns.relation RGroup)) []]
          [ ExprCompare CompareNe (attrOf (Fixed RGroup) (safeNat 0) ColGroup) (attrOf (Fixed RGroup) (safeNat 0) ColParent)
          , absent ns RResult [Bind ColRoot (attrOf (Fixed RGroup) (safeNat 0) ColRoot), Bind ColTask (attrOf (Fixed RGroup) (safeNat 0) ColFinish)] ]
          (MkNonEmpty (Out ColRoot (attrOf (Fixed RGroup) (safeNat 0) ColRoot)) [Out ColGroup (attrOf (Fixed RGroup) (safeNat 0) ColParent)])])
  , derived ns RReadyFirst taskKey (MkHeading sha256 (sha256 :+ TypeEnum (ns.enumeration ETaskKind) SubsetEvery :+ timestamp :+ HNil))
      (MkNonEmpty
        (rule [MkAtom (SourceRelation (ns.relation RTask)) []]
          [ absent ns RClaim [Bind ColRoot (task0 ColRoot), Bind ColTask (task0 ColTask)]
          , absent ns RResult [Bind ColRoot (task0 ColRoot), Bind ColTask (task0 ColTask)] ]
          (MkNonEmpty (Out ColRoot (task0 ColRoot)) [Out ColTask (task0 ColTask), Out ColKind (task0 ColKind), Out ColDue (task0 ColDue)])) [])
  , derived ns RReadyAgain attemptKey
      (MkHeading sha256 (sha256 :+ sha256 :+ TypeEnum (ns.enumeration ETaskKind) SubsetEvery :+ timestamp :+ HNil))
      (MkNonEmpty
        (rule [MkAtom (SourceRelation (ns.relation RRequeue)) []]
          [ absent ns RClaim [Bind ColRoot (requeue0 ColRoot), Bind ColTask (requeue0 ColTask), Bind ColAttempt (requeue0 ColNext)]
          , absent ns RResult [Bind ColRoot (requeue0 ColRoot), Bind ColTask (requeue0 ColTask)] ]
          (MkNonEmpty (Out ColRoot (requeue0 ColRoot))
            [Out ColTask (requeue0 ColTask), Out ColAttempt (requeue0 ColNext), Out ColKind (requeue0 ColKind), Out ColDue (requeue0 ColDue)])) [])
  , derived ns RSpent (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColSpent]) (MkHeading sha256 (sha256 :+ TypeScalar ScalarInt8 :+ HNil))
      (MkNonEmpty (rule
        [ MkAtom (SourceRelation (ns.relation RAttemptEnd)) []
        , atom ns RRequeue
            [ Bind ColRoot (attrOf (Fixed RAttemptEnd) (safeNat 0) ColRoot), Bind ColTask (attrOf (Fixed RAttemptEnd) (safeNat 0) ColTask)
            , Bind ColAttempt (attrOf (Fixed RAttemptEnd) (safeNat 0) ColAttempt) ] ]
        [ExprCompare CompareEq (attrOf (Fixed RAttemptEnd) (safeNat 0) ColHow) (ExprLiteral (howValue ns (Requeued Spent)))]
        (MkNonEmpty (Out ColRoot (attrOf (Fixed RAttemptEnd) (safeNat 0) ColRoot))
          [Out ColTask (attrOf (Fixed RAttemptEnd) (safeNat 0) ColTask), OutCount ColSpent])) []) ]

||| den's longest lease, as a literal: a claim's `until` is at most this after its `at` (Den.Flow.longestLeaseMillis).
longestLease : ExprDesc
longestLease = literalMillis longestLeaseMillis

||| A lease's claim: its attempt, holder and lease, the columns a lease shares with the claim it is.
leaseClaim : {s : RelShape} -> {auto 0 r : HasCol s ColRoot} -> {auto 0 t : HasCol s ColTask} -> {auto 0 a : HasCol s ColAttempt}
          -> {auto 0 h : HasCol s ColHolder} -> {auto 0 u : HasCol s ColUntil} -> NonEmpty (ColOf s)
leaseClaim = MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColHolder, MkCol ColUntil]

constraints : FlowNames -> List ConstraintDesc
constraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule in
  [ c CTaskOfRoot (RuleInclusion (side ns RTask rootKey whole) (side ns RRoot rootKey whole))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , c CClaimOnce (RuleKey (side ns RClaim attemptKey whole))
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , c CClaimOfTask (RuleInclusion (side ns RClaim taskKey whole) (side ns RTask taskKey whole))
  , c CClaimAfterEnd (RuleInclusion
      (side ns RClaim attemptKey (\r => [ExprCompare CompareNe (cell r ColAttempt) (firstAttempt (cell r ColRoot) (cell r ColTask))]))
      (side ns RRequeue (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColNext]) whole))
  , c CClaimLease (tupleOn (Fixed RClaim) (ns.relation RClaim) (\r => ExprAnd (MkNonEmpty
      (ExprCompare CompareGt (cell r ColUntil) (cell r ColAt))
      [ExprCompare CompareLe (cell r ColUntil) (plusMillis (cell r ColAt) longestLease)])))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , c CLeaseOnce (RuleKey (side ns RLease attemptKey whole))
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , c CRequeueKind (RuleInclusion (side ns RRequeue (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColKind]) whole)
      (side ns RTask (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColKind]) whole))
  , c CLeaseOfClaim (RuleInclusion (side ns RLease leaseClaim whole) (side ns RClaim leaseClaim whole))
  , c CLeaseKind (RuleInclusion (side ns RLease (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColKind]) whole)
      (side ns RTask (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColKind]) whole))
  , c CEndOfClaim (RuleInclusion (side ns RAttemptEnd attemptKey whole) (side ns RClaim attemptKey whole))
  , c CResultOfEnd (RuleInclusion (side ns RResult (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColOutcome]) whole)
      (side ns RAttemptEnd (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColHow]) whole))
  , c CRequeueOfEnd (RuleInclusion (side ns RRequeue attemptKey whole)
      (side ns RAttemptEnd attemptKey (\r => [ExprIn (cell r ColHow) (neMap (howValue ns . Requeued) requeueHows)])))
  , c CRequeueNext (RuleKey (side ns RRequeue (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColNext]) whole))
  , c CGroupOfRoot (RuleInclusion (side ns RGroup rootKey whole) (side ns RRoot rootKey whole))
  , c CGroupParent (RuleInclusion (side ns RGroup (MkNonEmpty (MkCol ColRoot) [MkCol ColParent]) whole)
      (side ns RGroup (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) whole))
  , c CGroupFinish (RuleKey (side ns RGroup (MkNonEmpty (MkCol ColRoot) [MkCol ColFinish]) whole))
  , c CResultKind (RuleInclusion (side ns RResult (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColKind]) whole)
      (side ns RTask (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColKind]) whole))
  , c CMemberOfTask (RuleInclusion (side ns RMember taskKey whole) (side ns RTask taskKey whole))
  , c CMemberOfGroup (RuleInclusion (side ns RMember (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) whole)
      (side ns RGroup (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) whole))
  , c CRootAdmitted (RuleInclusion (side ns RRoot rootKey whole)
      (side ns RAdmission rootKey (\r => [ExprCompare CompareEq (cell r ColOutcome) (ExprLiteral (admissionValue ns Admitted))]))) ]

-- Exclusive seats ------------------------------------------------------------------------------------------------------

||| Whether a flow holds seats: none of its root kinds is exclusive, or one is (and its seat relations are declared).
public export
data Seating = Unseated | Seated

||| A flow's seating, from its root kinds.
export
seatingOf : Flow -> Seating
seatingOf f = if any exclusive (neToList (rootsOf f.sigs)) then Seated else Unseated
  where
    exclusive : RootKind -> Bool
    exclusive r = case r.exclusive of
      NotExclusive => False
      ExclusiveBy _ _ => True

||| A seat's turn, an int8 (no flow takes 2^63 turns of one seat).
export
turnType : TypeDesc
turnType = TypeScalar ScalarInt8

||| The first turn of a seat.
export
firstTurn : ExprDesc
firstTurn = literalInt8 0

||| The turn after `t`.
export
turnAfter : ExprDesc -> ExprDesc
turnAfter t = ExprCompute FnAdd [t, literalInt8 1]

||| A seat is a chain of turns, by keys (an exclusive root kind holds at most one live root per seat):
|||
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
|||   <P>Seat(root, kind, seat, turn, at)      key (root); (kind, seat, turn) SeatTurn, the expected conflict SeatTaken
=======
|||   <P>Seat(root, kind, seat, turn, at)      key (root); (kind, seat, turn) SeatTurn, never met: admissions serialize
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
|||   <P>Seat(root, kind, seat, turn, at)      key (root); (kind, seat, turn) SeatTurn, never met: admissions serialize
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
|||   <P>Seat(root, kind, seat, turn, at)      key (root); (kind, seat, turn) SeatTurn, never met: admissions serialize
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||                                            of two admissions taking one turn; a turn past the first only after the
|||                                            turn before it was released (SeatAfterRelease)
|||   <P>SeatRelease(kind, seat, turn, next)   key (kind, seat, turn); a turn held (ReleaseOfSeat), released once, in
|||                                            the statement writing its root finish's Result; next = turn + 1
|||                                            (ReleaseNext), a key of its own (ReleaseNextKey)
|||   <P>SeatOpen(root, kind, seat, turn)      derived: a seat's turn not released (Seat antijoin SeatRelease), keyed
|||                                            (root) by Seat's key: at most one a seat, the seat's live root
|||   <P>SeatFreed(kind, seat, turn, next)     derived: a seat's released turn whose next no root took (SeatRelease
|||                                            antijoin Seat at next), keyed (kind, seat, turn) by SeatRelease's key: at
|||                                            most one a seat, the turn admission takes next
|||
||| Each is read at (kind, seat), never a MAX over the seat's turns; B1 stores them (antijoin bodies).
|||
||| So a seat's turns are 0..m with every turn but the last released: at most one live root a seat, no turn twice, no gap.
||| Insert-only, their own clocks; no NULL (a first turn's want of a predecessor is the selection turn <> 0).
export
seatRelations : FlowNames -> List RelationDesc
seatRelations ns =
  let sha : {0 s : RelShape} -> ColSpec s
      sha = Caller sha256
      kind : {0 s : RelShape} -> ColSpec s
      kind = Caller (TypeEnum (ns.enumeration ERootKind) SubsetEvery)
      seat0 : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RSeat) c} -> ExprDesc
      seat0 = attrOf (Fixed RSeat) (safeNat 0)
      release0 : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RSeatRelease) c} -> ExprDesc
      release0 = attrOf (Fixed RSeatRelease) (safeNat 0) in
  [ base ns RSeat rootKey (WriteInsertOnly ClockOwnRows) (MkHeading sha (kind :+ sha :+ Caller turnType :+ Stamped :+ HNil))
  , base ns RSeatRelease (MkNonEmpty (MkCol ColKind) [MkCol ColSeat, MkCol ColTurn]) (WriteInsertOnly ClockOwnRows)
      (MkHeading kind (sha :+ Caller turnType :+ Caller turnType :+ HNil))
  , derived ns RSeatOpen rootKey (MkHeading sha256 (TypeEnum (ns.enumeration ERootKind) SubsetEvery :+ sha256 :+ turnType :+ HNil))
      (MkNonEmpty (rule [MkAtom (SourceRelation (ns.relation RSeat)) []]
        [absent ns RSeatRelease [Bind ColKind (seat0 ColKind), Bind ColSeat (seat0 ColSeat), Bind ColTurn (seat0 ColTurn)]]
        (MkNonEmpty (Out ColRoot (seat0 ColRoot)) [Out ColKind (seat0 ColKind), Out ColSeat (seat0 ColSeat), Out ColTurn (seat0 ColTurn)])) [])
  , derived ns RSeatFreed (MkNonEmpty (MkCol ColKind) [MkCol ColSeat, MkCol ColTurn])
      (MkHeading (TypeEnum (ns.enumeration ERootKind) SubsetEvery) (sha256 :+ turnType :+ turnType :+ HNil))
      (MkNonEmpty (rule [MkAtom (SourceRelation (ns.relation RSeatRelease)) []]
        [absent ns RSeat [Bind ColKind (release0 ColKind), Bind ColSeat (release0 ColSeat), Bind ColTurn (release0 ColNext)]]
        (MkNonEmpty (Out ColKind (release0 ColKind)) [Out ColSeat (release0 ColSeat), Out ColTurn (release0 ColTurn), Out ColNext (release0 ColNext)])) []) ]

export
seatConstraints : FlowNames -> List ConstraintDesc
seatConstraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      turnKey : {s : RelShape} -> {auto 0 k : HasCol s ColKind} -> {auto 0 e : HasCol s ColSeat} -> {auto 0 t : HasCol s ColTurn} -> NonEmpty (ColOf s)
      turnKey = MkNonEmpty (MkCol ColKind) [MkCol ColSeat, MkCol ColTurn] in
  [ c CSeatOfRoot (RuleInclusion (side ns RSeat rootKey whole) (side ns RRoot rootKey whole))
  , c CSeatTurn (RuleKey (side ns RSeat turnKey whole))
  , c CSeatAfterRelease (RuleInclusion
      (side ns RSeat turnKey (\r => [ExprCompare CompareNe (cell r ColTurn) firstTurn]))
      (side ns RSeatRelease (MkNonEmpty (MkCol ColKind) [MkCol ColSeat, MkCol ColNext]) whole))
  , c CReleaseOfSeat (RuleInclusion (side ns RSeatRelease turnKey whole) (side ns RSeat turnKey whole))
  , c CReleaseNext (tupleOn (Fixed RSeatRelease) (ns.relation RSeatRelease) (\r => ExprAnd (MkNonEmpty
      (ExprCompare CompareGe (cell r ColTurn) firstTurn) [ExprCompare CompareEq (cell r ColNext) (turnAfter (cell r ColTurn))])))
  , c CReleaseNextKey (RuleKey (side ns RSeatRelease (MkNonEmpty (MkCol ColKind) [MkCol ColSeat, MkCol ColNext]) whole)) ]

-- Awaits ----------------------------------------------------------------------------------------------------------------

||| Whether a flow's tasks await facts: none does, or one does (and <P>Awaiting is declared).
public export
data Awaiting = Unawaited | Awaits

||| A flow's awaiting, from its task kinds.
export
awaitingOf : Flow -> Awaiting
awaitingOf f = if any (\t => not (isNil t.awaits)) (taskList f.sigs) then Awaits else Unawaited

-- Pausing ---------------------------------------------------------------------------------------------------------------


||| What a kind uses, as pause targets: its resources and its pause handles.
export
kindTargets : (s : FlowSigs) -> KindIx s -> List Name
kindTargets s k = let u = usesOf k in u.resources ++ u.handles
  where
    usesOf : KindIx s -> Uses
    usesOf (TaskKindIx i) = (taskAt s i).uses
    usesOf (GroupFinishIx i) = (groupAt s i).finish.uses
    usesOf (RootFinishIx i) = (rootAt s i).finish.uses

||| A pause target as a value of its enumeration.
export
targetValue : FlowNames -> Name -> ValueDesc
targetValue ns t = ValueTyped (TypeEnum (ns.enumeration EPauseTarget) SubsetEvery) t.text

||| A pause is a chain of turns per target, as a seat is (Seat, SeatRelease):
|||
|||   <P>Pausing(target, turn, at)            key (target, turn); a turn past 0 only after the one before it was
|||                                           resumed (PausingAfterResumption)
|||   <P>Resumption(target, turn, next, at)   key (target, turn), a pausing's (ResumptionOfPausing); next = turn + 1
|||                                           (ResumptionNext), a key of its own (ResumptionNextKey)
|||   <P>Paused(target, turn)                 key (target), mutable in the flow's PauseLock: a target's open pausing,
|||                                           written by the pause that opens it and deleted by the resume that ends
|||                                           it (its Pausing's, PausedPausing), so a claim's or a Due's pause probe
|||                                           is one seek by target, never a walk of the pause history
|||   <P>KindUses(kind, target)               derived, constant: each kind and each target it uses
|||   <P>PausedKind(kind)                     derived: a kind using a paused target, which no claim takes
|||   <P>RootTargets(kind, target)            derived, constant: each root kind and the target that pauses it (its name)
|||   <P>PausedRoot(root)                     derived: a root of a paused root kind, none of whose tasks a claim takes
export
pauseRelations : FlowNames -> (lock : Name) -> Flow -> List RelationDesc
pauseRelations ns lock f =
  let target : {0 s : RelShape} -> ColSpec s
      target = Caller (TypeEnum (ns.enumeration EPauseTarget) SubsetEvery)
      targetTy = TypeEnum (ns.enumeration EPauseTarget) SubsetEvery
      kindTy = TypeEnum (ns.enumeration ETaskKind) SubsetEvery
      rootTy = TypeEnum (ns.enumeration ERootKind) SubsetEvery
      rootRows = pairs2 (map (\r => (ValueTyped rootTy r.name.text, ValueTyped targetTy r.name.text)) (neToList (rootsOf f.sigs)))
      uses = concatMap (\k => map (\t => (kindName f.sigs k, t)) (kindTargets f.sigs k)) (kinds f.sigs) in
  [ base ns RPausing (MkNonEmpty (MkCol ColTarget) [MkCol ColTurn]) (WriteInsertOnly ClockOwnRows)
      (MkHeading target (Caller turnType :+ Stamped :+ HNil))
  , base ns RResumption (MkNonEmpty (MkCol ColTarget) [MkCol ColTurn]) (WriteInsertOnly ClockOwnRows)
      (MkHeading target (Caller turnType :+ Caller turnType :+ Stamped :+ HNil))
  , base ns RPaused (MkNonEmpty (MkCol ColTarget) []) (WriteMutable lock) (MkHeading target (Caller turnType :+ HNil))
  , MkRelation (ns.relation RKindUses) (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (colName ColKind) [colName ColTarget]))
      (MkNonEmpty (MkAttribute (colName ColKind) kindTy) [MkAttribute (colName ColTarget) targetTy])
      (RelValues (MkNonEmpty (MkAttribute (colName ColKind) kindTy) [MkAttribute (colName ColTarget) targetTy]) Refl
        (map (\(k, t) => vect2 (ValueTyped kindTy k.text) (ValueTyped targetTy t.text)) uses)) [])
  , derived ns RPausedKind (MkNonEmpty (MkCol ColKind) []) (MkHeading kindTy HNil)
      (MkNonEmpty (rule [ MkAtom (SourceRelation (ns.relation RKindUses)) []
                        , atom ns RPaused [Bind ColTarget (attrOf (Fixed RKindUses) (safeNat 0) ColTarget)] ] []
        (MkNonEmpty (Out ColKind (attrOf (Fixed RKindUses) (safeNat 0) ColKind)) [])) [])
  , MkRelation (ns.relation RRootTargets) (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (colName ColKind) []))
      (MkNonEmpty (MkAttribute (colName ColKind) rootTy) [MkAttribute (colName ColTarget) targetTy])
      (RelValues (MkNonEmpty (MkAttribute (colName ColKind) rootTy) [MkAttribute (colName ColTarget) targetTy]) Refl
        rootRows) [])
  , derived ns RPausedRoot (MkNonEmpty (MkCol ColRoot) []) (MkHeading sha256 HNil)
      (MkNonEmpty (rule [ MkAtom (SourceRelation (ns.relation RRoot)) []
                        , atom ns RRootTargets [Bind ColKind (attrOf (Fixed RRoot) (safeNat 0) ColKind)]
                        , atom ns RPaused [Bind ColTarget (attrOf (Fixed RRootTargets) (safeNat 1) ColTarget)] ] []
        (MkNonEmpty (Out ColRoot (attrOf (Fixed RRoot) (safeNat 0) ColRoot)) [])) []) ]

export
pauseConstraints : FlowNames -> List ConstraintDesc
pauseConstraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      turnKey : {s : RelShape} -> {auto 0 t : HasCol s ColTarget} -> {auto 0 u : HasCol s ColTurn} -> NonEmpty (ColOf s)
      turnKey = MkNonEmpty (MkCol ColTarget) [MkCol ColTurn] in
  [ c CPausedPausing (RuleInclusion (side ns RPaused turnKey whole) (side ns RPausing turnKey whole))
  , c CResumptionOfPausing (RuleInclusion (side ns RResumption turnKey whole) (side ns RPausing turnKey whole))
  , c CPausingAfterResumption (RuleInclusion
      (side ns RPausing turnKey (\r => [ExprCompare CompareNe (cell r ColTurn) firstTurn]))
      (side ns RResumption (MkNonEmpty (MkCol ColTarget) [MkCol ColNext]) whole))
  , c CResumptionNext (tupleOn (Fixed RResumption) (ns.relation RResumption) (\r => ExprAnd (MkNonEmpty
      (ExprCompare CompareGe (cell r ColTurn) firstTurn) [ExprCompare CompareEq (cell r ColNext) (turnAfter (cell r ColTurn))])))
  , c CResumptionNextKey (RuleKey (side ns RResumption (MkNonEmpty (MkCol ColTarget) [MkCol ColNext]) whole)) ]

-- Resource seats ---------------------------------------------------------------------------------------------------------

||| Whether a flow bounds concurrency: no kind holds a seat of a resource, or one does (and the slots are declared).
public export
data Bounding = Unbounded | Bounded

||| A flow's bounding, from its kinds' uses.
export
boundingOf : Flow -> Bounding
boundingOf f = if any (\k => not (isNil (kindResources f.sigs k))) (kinds f.sigs) then Bounded else Unbounded
  where
    kindResources : (s : FlowSigs) -> KindIx s -> List Name
    kindResources s (TaskKindIx i) = (taskAt s i).uses.resources
    kindResources s (GroupFinishIx i) = (groupAt s i).finish.uses.resources
    kindResources s (RootFinishIx i) = (rootAt s i).finish.uses.resources

||| A resource of the flow as a value of its enumeration.
export
resourceValue : FlowNames -> Name -> ValueDesc
resourceValue ns r = ValueTyped (TypeEnum (ns.enumeration EResource) SubsetEvery) r.text

||| A resource of N seats is N slots, each a chain of turns, as an exclusive seat is (Seat, SeatRelease):
|||
|||   <P>Slot(resource, slot)                          derived, constant: slots 0 .. N-1 of each resource
|||   <P>Hold(root, task, attempt, resource, slot, turn, at)  key (root, task, attempt, resource): an attempt holds one
|||                                                    slot of each resource its kind uses; (resource, slot, turn) the
|||                                                    named key HoldTurn, its conflict the expected ResourceBusy; within
|||                                                    its claim (HoldOfClaim); a turn past 0 only after the one before
|||                                                    was released (HoldAfterRelease)
|||   <P>HoldRelease(resource, slot, turn, next)       key (resource, slot, turn), a hold's (HoldReleaseOf), written by
|||                                                    the statement that ends the attempt (any end, lapse included);
|||                                                    next = turn + 1 (HoldReleaseNext), a key of its own
|||   <P>FreeFirstSlot(resource, slot)                 derived: a slot never held (its turn 0 untaken), keyed by Slot's key
|||   <P>FreeAgainSlot(resource, slot, turn, next)     derived: a slot's released turn whose next no hold took
|||                                                    (HoldRelease antijoin Hold at next), keyed by HoldRelease's key
|||   <P>FirstFreeSlot(resource) -> (slot, turn)       a query: the resource's free slot of least number, its free turn
|||                                                    (0, or the release's next), ordered by slot and limited to one, so
|||                                                    a claim reads its slots by key, never a MAX or MIN over the holds
|||   <P>KindNeeds(kind, resource)                     derived, constant: each kind and each resource it uses
|||   <P>Starved(kind)                                 derived: a kind one of whose resources has no free slot
|||
||| A claim takes, in its own statement, the first free slot of every resource its kind uses, or claims nothing (a
||| starved kind is not claimed or listed due): all or none. Two claims taking one slot meet on HoldTurn.
export
holdRelations : FlowNames -> Flow -> List RelationDesc
holdRelations ns f =
  let resourceTy = TypeEnum (ns.enumeration EResource) SubsetEvery
      kindTy = TypeEnum (ns.enumeration ETaskKind) SubsetEvery
      resource : {0 s : RelShape} -> ColSpec s
      resource = Caller resourceTy
      sha : {0 s : RelShape} -> ColSpec s
      sha = Caller sha256
      slots = pairs2 (concatMap (\r => map (\i => (resourceValue ns r.name, ValueTyped turnType (show i))) (indexList r.seats)) f.resources)
      needs = pairs2 (concatMap (\k => map (\r => (ValueTyped kindTy (kindName f.sigs k).text, resourceValue ns r))
                                   (kindResourcesOf k)) (kinds f.sigs))
      slotKey : {s : RelShape} -> {auto 0 a : HasCol s ColResource} -> {auto 0 b : HasCol s ColSlot} -> NonEmpty (ColOf s)
      slotKey = MkNonEmpty (MkCol ColResource) [MkCol ColSlot]
      held : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RHold) c} -> ExprDesc
      held c = attrOf (Fixed RHold) (safeNat 0) c
      release : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RHoldRelease) c} -> ExprDesc
      release c = attrOf (Fixed RHoldRelease) (safeNat 0) c
      slot : (c : DenCol) -> {auto 0 ok : HasCol (Fixed RSlot) c} -> ExprDesc
      slot c = attrOf (Fixed RSlot) (safeNat 0) c in
  [ MkRelation (ns.relation RSlot) (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (colName ColResource) [colName ColSlot]))
      (MkNonEmpty (MkAttribute (colName ColResource) resourceTy) [MkAttribute (colName ColSlot) turnType])
      (RelValues (MkNonEmpty (MkAttribute (colName ColResource) resourceTy) [MkAttribute (colName ColSlot) turnType]) Refl slots) [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  , base ns RHold (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColResource]) (WriteInsertOnly (ClockUnderGroup rootLockGroup))
=======
  , base ns RHold (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColResource]) (WriteInsertOnly (ClockUnderGroup ns.rootLock))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , base ns RHold (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColResource]) (WriteInsertOnly (ClockUnderGroup ns.rootLock))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , base ns RHold (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColAttempt, MkCol ColResource]) (WriteInsertOnly (ClockUnderGroup ns.rootLock))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (MkHeading sha (sha :+ sha :+ resource :+ Caller turnType :+ Caller turnType :+ Stamped :+ HNil))
  , base ns RHoldRelease (MkNonEmpty (MkCol ColResource) [MkCol ColSlot, MkCol ColTurn]) (WriteInsertOnly ClockOwnRows)
      (MkHeading resource (Caller turnType :+ Caller turnType :+ Caller turnType :+ HNil))
  , derived ns RFreeFirst slotKey (MkHeading resourceTy (turnType :+ HNil))
      (MkNonEmpty (rule [MkAtom (SourceRelation (ns.relation RSlot)) []]
        [absent ns RHold [Bind ColResource (slot ColResource), Bind ColSlot (slot ColSlot), Bind ColTurn firstTurn]]
        (MkNonEmpty (Out ColResource (slot ColResource)) [Out ColSlot (slot ColSlot)])) [])
  , derived ns RFreeAgain (MkNonEmpty (MkCol ColResource) [MkCol ColSlot, MkCol ColTurn]) (MkHeading resourceTy (turnType :+ turnType :+ turnType :+ HNil))
      (MkNonEmpty (rule [MkAtom (SourceRelation (ns.relation RHoldRelease)) []]
        [absent ns RHold [Bind ColResource (release ColResource), Bind ColSlot (release ColSlot), Bind ColTurn (release ColNext)]]
        (MkNonEmpty (Out ColResource (release ColResource)) [Out ColSlot (release ColSlot), Out ColTurn (release ColTurn), Out ColNext (release ColNext)])) [])
  , MkRelation (ns.relation RKindNeeds) (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (colName ColKind) [colName ColResource]))
      (MkNonEmpty (MkAttribute (colName ColKind) kindTy) [MkAttribute (colName ColResource) resourceTy])
      (RelValues (MkNonEmpty (MkAttribute (colName ColKind) kindTy) [MkAttribute (colName ColResource) resourceTy]) Refl needs) [])
  , derived ns RStarved (MkNonEmpty (MkCol ColKind) []) (MkHeading kindTy HNil)
      (MkNonEmpty (rule [MkAtom (SourceRelation (ns.relation RKindNeeds)) []]
        [ absent ns RFreeFirst [Bind ColResource (attrOf (Fixed RKindNeeds) (safeNat 0) ColResource)]
        , absent ns RFreeAgain [Bind ColResource (attrOf (Fixed RKindNeeds) (safeNat 0) ColResource)] ]
        (MkNonEmpty (Out ColKind (attrOf (Fixed RKindNeeds) (safeNat 0) ColKind)) [])) []) ]
  where
    indexList : Bits32 -> List Nat
    indexList n = go (cast n) 0
      where
        go : Nat -> Nat -> List Nat
        go Z _ = []
        go (S k) i = i :: go k (S i)
    kindResourcesOf : KindIx f.sigs -> List Name
    kindResourcesOf (TaskKindIx i) = (taskAt f.sigs i).uses.resources
    kindResourcesOf (GroupFinishIx i) = (groupAt f.sigs i).finish.uses.resources
    kindResourcesOf (RootFinishIx i) = (rootAt f.sigs i).finish.uses.resources

export
holdConstraints : FlowNames -> List ConstraintDesc
holdConstraints ns =
  let c = \k, rule => MkConstraint (ns.constraint k) Hidden rule
      turnKey : {s : RelShape} -> {auto 0 a : HasCol s ColResource} -> {auto 0 b : HasCol s ColSlot} -> {auto 0 t : HasCol s ColTurn}
             -> NonEmpty (ColOf s)
      turnKey = MkNonEmpty (MkCol ColResource) [MkCol ColSlot, MkCol ColTurn] in
  [ c CHoldTurn (RuleKey (side ns RHold turnKey whole))
  , c CHoldOfClaim (RuleInclusion (side ns RHold attemptKey whole) (side ns RClaim attemptKey whole))
  , c CHoldAfterRelease (RuleInclusion
      (side ns RHold turnKey (\r => [ExprCompare CompareNe (cell r ColTurn) firstTurn]))
      (side ns RHoldRelease (MkNonEmpty (MkCol ColResource) [MkCol ColSlot, MkCol ColNext]) whole))
  , c CHoldReleaseOf (RuleInclusion (side ns RHoldRelease turnKey whole) (side ns RHold turnKey whole))
  , c CHoldReleaseNext (tupleOn (Fixed RHoldRelease) (ns.relation RHoldRelease) (\r => ExprAnd (MkNonEmpty
      (ExprCompare CompareGe (cell r ColTurn) firstTurn) [ExprCompare CompareEq (cell r ColNext) (turnAfter (cell r ColTurn))])))
  , c CHoldReleaseNextKey (RuleKey (side ns RHoldRelease (MkNonEmpty (MkCol ColResource) [MkCol ColSlot, MkCol ColNext]) whole)) ]

||| `<stem>FirstFreeSlot(resource)`: the resource's free slot of least number and the turn it is free at (FreeFirstSlot's
||| at turn 0, or FreeAgainSlot's at its release's next), ordered by slot and limited to one: a seek of each by the
||| resource, never an aggregate. A claim reads it as an atom at each resource its kind needs.
export
firstFreeQuery : FlowNames -> QueryDesc
firstFreeQuery ns =
  let resource = ExprParam (colName ColResource)
      first = MkRule [atom ns RFreeFirst [Bind ColResource resource]] []
                (MkNonEmpty (MkProjected (colName ColSlot) (HeadTerm (attrOf (Fixed RFreeFirst) (safeNat 0) ColSlot)))
                  [MkProjected (colName ColTurn) (HeadTerm firstTurn)])
      again = MkRule [atom ns RFreeAgain [Bind ColResource resource]] []
                (MkNonEmpty (MkProjected (colName ColSlot) (HeadTerm (attrOf (Fixed RFreeAgain) (safeNat 0) ColSlot)))
                  [MkProjected (colName ColTurn) (HeadTerm (attrOf (Fixed RFreeAgain) (safeNat 0) ColNext))]) in
  MkQuery (ns.relation RFirstFree) Many [MkParam (colName ColResource) (ParamScalar (TypeEnum (ns.enumeration EResource) SubsetEvery))]
    (RelTake (RelOrder (RelRules (MkNonEmpty first [again])) (MkNonEmpty (MkOrdering (colName ColSlot) Ascending) [])) (CountLiteral (MkSafeInt 1 Refl)))
    [] [] PremiseNone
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

-- The module ----------------------------------------------------------------------------------------------------------

||| A flow's attempts as declarations, indexed by the flow they lower. Its constructor is private: only
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another.
=======
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another. Its expected
||| conflicts are `conflictTable`, the one table.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another. Its expected
||| conflicts are `conflictTable`, the one table.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another. Its expected
||| conflicts are `conflictTable`, the one table.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| `lowerAttempts` makes one, from a checked flow, so a module of one flow is never passed for another. Its expected
||| conflicts are `conflictTable`, the one table.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
record DenModule (f : Flow) where
  constructor MkDenModule
  names        : FlowNames
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
  lockGroups   : List LockGroupDesc

export
lowerAttempts : (at : JsonPath) -> (c : CheckedFlow) -> Outcome (DenModule c.flow)
lowerAttempts at c = mintNames at c.flow.stem `andThen` \ns => mintComposed at c.flow.stem c.flow.sigs PauseLock `andThen` \lock =>
  Done (MkDenModule ns (enumerations ns c.flow) (relations ns ++ seated (seatRelations ns) ++ pauseRelations ns lock c.flow ++ bounded (holdRelations ns c.flow))
    (constraints ns ++ seated (seatConstraints ns) ++ pauseConstraints ns ++ bounded (holdConstraints ns))
    [MkLockGroup lock (MkNonEmpty (MkAttribute (colName ColTarget) (TypeEnum (ns.enumeration EPauseTarget) SubsetEvery)) []) FirstInsertAny LockingKeyed RetentionKept])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  lockGroups   : List LockGroupDesc

||| The flow's lock group of its roots' graphs, `<stem>RootLock`, declared with the flow's relations: keyed by the root,
||| its first insert of a key any statement's (a root's graph grows after its founding; that a root is founded once is
||| <P>Root's key).
rootLockGroupDesc : FlowNames -> LockGroupDesc
rootLockGroupDesc ns = MkLockGroup ns.rootLock (MkNonEmpty (MkAttribute (colName ColRoot) sha256) []) FirstInsertAny LockingKeyed RetentionKept

-- Watched flows ------------------------------------------------------------------------------------------------------

||| Whether a root kind's idle precondition names the flow (`watched`): only then does it keep its live roots, each an
||| <P>Open row from its admission to its finish's result, so the precondition is one keyed probe of <P>Open by the flow.
public export
data Watching = Watched | Unwatched

||| The flow's own enumeration of itself (`<P>Flow`, its stem the one value): the leading key column of <P>Open and the
||| key of <P>OpenLock.
export
flowType : FlowNames -> TypeDesc
flowType ns = TypeEnum (ns.enumeration EFlow) SubsetEvery

||| The flow's value of its own enumeration.
export
flowValue : FlowNames -> Name -> ExprDesc
flowValue ns stem = ExprLiteral (ValueTyped (flowType ns) stem.text)

||| A watched flow's live roots:
|||   <P>Open(root, flow)   key (flow, root), mutable in <P>OpenLock (keyed by the flow): written by the admission that
|||                         admits the root, deleted by the result of its finish, so a flow holds a row exactly while a
|||                         root of it is live, and "no live root" is one seek of the key's prefix by the flow
||| with its enumeration and lock group; nothing for an unwatched flow.
watchedDecls : FlowNames -> Name -> Watching -> (List EnumerationDesc, List RelationDesc, List LockGroupDesc)
watchedDecls _ _ Unwatched = ([], [], [])
watchedDecls ns stem Watched =
  ( [MkEnumeration (ns.enumeration EFlow) (ValuesUnordered (MkNonEmpty stem []))]
  , [base ns ROpen (MkNonEmpty (MkCol ColFlow) [MkCol ColRoot]) (WriteMutable ns.openLock) (MkHeading (Caller sha256) (Caller (flowType ns) :+ HNil))]
  , [MkLockGroup ns.openLock (MkNonEmpty (MkAttribute (colName ColFlow) (flowType ns)) []) FirstInsertAny LockingKeyed RetentionKept] )

export
lowerAttempts : (at : JsonPath) -> (c : CheckedFlow) -> Watching -> Outcome (DenModule c.flow)
lowerAttempts at c w = mintNames at c.flow.stem `andThen` \ns => mintComposed at c.flow.stem c.flow.sigs PauseLock `andThen` \lock =>
  let (wEnums, wRels, wLocks) = watchedDecls ns c.flow.stem w in
  Done (MkDenModule ns (enumerations ns c.flow ++ wEnums) (relations ns ++ seated (seatRelations ns) ++ pauseRelations ns lock c.flow ++ bounded (holdRelations ns c.flow) ++ wRels)
    (constraints ns ++ seated (seatConstraints ns) ++ pauseConstraints ns ++ bounded (holdConstraints ns))
    ([rootLockGroupDesc ns, MkLockGroup lock (MkNonEmpty (MkAttribute (colName ColTarget) (TypeEnum (ns.enumeration EPauseTarget) SubsetEvery)) []) FirstInsertAny LockingKeyed RetentionKept] ++ wLocks))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    bounded : List a -> List a
    bounded xs = case boundingOf c.flow of
      Unbounded => []
      Bounded => xs
    seated : List a -> List a
    seated xs = case seatingOf c.flow of
      Unseated => []
      Seated => xs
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
moduleConflicts : DenModule f -> NonEmpty (ConflictSite, Conflict)
moduleConflicts = (.conflicts)

||| The installation's one lock group of root graphs, declared in each schema layer that holds a flow.
export
rootLockGroupDesc : LockGroupDesc
rootLockGroupDesc = MkLockGroup rootLockGroup (MkNonEmpty (MkAttribute aRoot sha256) []) FirstInsertWriteOnce LockingKeyed
=======
||| The flow's own lock groups (its pause targets'), beside the installation's DenRoot.
=======
||| The flow's own lock groups: its roots' graphs' (`<stem>RootLock`) and its pause targets'.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| The flow's own lock groups: its roots' graphs' (`<stem>RootLock`) and its pause targets'.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| The flow's own lock groups: its roots' graphs' (`<stem>RootLock`) and its pause targets'.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
moduleLockGroups : DenModule f -> List LockGroupDesc
moduleLockGroups = (.lockGroups)

||| A program's expected conflict on a named constraint, its arm the one `conflictTable` lists for it: a constraint
||| the table does not list is no expected conflict (its proof is not `Refl`).
export
expected : FlowNames -> (c : DenConstraint) -> {auto 0 ok : listed (namedConflict c (neToList Schema.conflictTable)) = True}
        -> ExpectedDesc
expected ns c {ok} = MkExpected (ns.constraint c) (conflictName (found (namedConflict c (neToList Schema.conflictTable)) ok))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| The installation's one lock group of root graphs, declared in each schema layer that holds a flow: keyed by the
||| root, its first insert of a key any statement's (a root's graph grows after its founding; that a root is founded
||| once is <P>Root's key).
export
rootLockGroupDesc : LockGroupDesc
rootLockGroupDesc = MkLockGroup rootLockGroup (MkNonEmpty (MkAttribute (colName ColRoot) sha256) []) FirstInsertAny LockingKeyed RetentionKept
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
