||| den's flows as the compiler holds them once Den.Check has read them from the schema description: every
||| declaration of a flow (architecture section 5) as plain, closed data, so each lowering function matches on a
||| closed sum and never on a name. A value here is only ever built by Den.Check, which refuses what the flow may not
||| state; this module states the shapes and the constants den's runtime and its lowering share.
module Den.Flow

import Grizzle.Base.Prelude
import Grizzle.Desc.Ast

%default total

-- Names ----------------------------------------------------------------------------------------------------------

-- A name a flow declares is the description's `Name` (Grizzle.Desc.Ast), a non-empty text; Den.Check admits only
-- names den can lower into PostgreSQL names (letters and digits, at most 63 bytes).

||| A name den composes from a literal it states (its own words): non-empty by construction.
public export
word : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
word s = MkName s ok

-- Payloads -------------------------------------------------------------------------------------------------------

||| What one attribute of a payload holds: a type of the schema description, or a literal union of texts, for which den
||| derives an enumerated type of its own (its handles in the order written).
public export
data AttributeType : Type where
  Typed   : TypeDesc -> AttributeType
  Handles : NonEmpty Name -> AttributeType

public export
record PayloadAttribute where
  constructor MkFlowAttr
  name : Name
  type : AttributeType

||| What a sequence field holds at each position: one value, or a row of attributes.
public export
data Element : Type where
  SeqValue : AttributeType -> Element
  SeqTuple : NonEmpty PayloadAttribute -> Element

||| One arm of a tagged field: its tag and the attributes it carries (none for an arm that carries nothing).
public export
record Arm where
  constructor MkArm
  tag     : Name
  attributes : List PayloadAttribute

||| One field of a payload. `Flat` is an attribute of the payload's own row; `Sequence` an ordered sequence of values or
||| rows, positions dense from 0, lowered to its own relation keyed by its owner and position; `Tagged` a sum of arms,
||| lowered to a tag attribute of the owner's row and one relation per arm holding exactly the rows whose tag names it.
||| A value that may be missing is a `Tagged` field whose arms name what its absence means.
public export
data Payload : Type where
  Flat     : PayloadAttribute -> Payload
  Sequence : Name -> Element -> Payload
  Tagged   : Name -> NonEmpty Arm -> Payload

||| A task's, a group's or a root's value: a struct of payload fields (the struct of no field is `MkValue []`).
public export
record Value where
  constructor MkValue
  fields : List Payload

||| What a task or a finish fails with: nothing typed, or a value.
public export
data Failure : Type where
  NeverFails : Failure
  FailsWith  : Value -> Failure

-- Timing ---------------------------------------------------------------------------------------------------------

||| Whether a task goes again after a turn that ended without a result: until its call settles, or never (its first
||| such end fails it, recorded exhausted). No count bounds a retry (Bjorn, 2026-11-21: no arbitrary retries).
public export
data Again = UntilSettled | Once

||| den's longest delay: the room bigint leaves above PostgreSQL's latest timestamptz in milliseconds
||| (9223372036854775807 - 9224318015999999), so a timestamp computed as a clock reading plus a delay never overflows.
public export
longestDelayMillis : Bits64
longestDelayMillis = 9214147718838775808

||| When a task is first due: when spawned, a positive delay in milliseconds after its spawn (at most den's longest),
||| or at the timestamp its input holds in the named flat attribute.
public export
data Due : Type where
  AtSpawn : Due
  AfterMillis : (ms : Bits64) -> (0 bounded : (1 <= ms && ms <= Den.Flow.longestDelayMillis) = True) -> Due
  AtAttribute : Name -> Due

||| One field of a cron schedule, in UTC: the non-empty set of values it matches, as a bitmask whose bit `v` is value
||| `v`, within the field's valid bits. One form per meaning: "every value" is the full mask.
public export
record CronField (valid : Bits64) where
  constructor MkCronField
  mask : Bits64
  0 within : (mask /= 0 && (mask `prim__and_Bits64` valid) == mask) = True

||| The valid bits of each field: minutes 0-59, hours 0-23, days of month 1-31, months 1-12, days of week 0-6.
public export
minuteBits, hourBits, dayOfMonthBits, monthBits, dayOfWeekBits : Bits64
minuteBits = 0x0FFFFFFFFFFFFFFF
hourBits = 0x0000000000FFFFFF
dayOfMonthBits = 0x00000000FFFFFFFE
monthBits = 0x0000000000001FFE
dayOfWeekBits = 0x000000000000007F

public export
record Cron where
  constructor MkCronMasks
  minute     : CronField Den.Flow.minuteBits
  hour       : CronField Den.Flow.hourBits
  dayOfMonth : CronField Den.Flow.dayOfMonthBits
  month      : CronField Den.Flow.monthBits
  dayOfWeek  : CronField Den.Flow.dayOfWeekBits

||| A schedule: a root for each member at every moment the cron matches, keyed by that moment (`at`) and the member.
public export
record Schedule where
  constructor MkSchedule
  cron    : Cron
  members : NonEmpty Name

||| When a root's work may run: always, or inside the UTC hours `[opens, closes)` of each day, a proper part of it.
||| Whole hours, so a window holds at least an hour, past the census's period: it always holds a tick.
public export
data Window : Type where
  Always   : Window
  UtcHours : (opens : Bits32) -> (closes : Bits32)
          -> (0 proper : (opens < closes && closes <= 24 && not (opens == 0 && closes == 24)) = True) -> Window

||| The census's period: Vercel Cron's shortest interval on the Pro and Enterprise plans (one tick a minute,
||| https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing, read 2026-11-16). A window holds at least one tick.
public export
censusPeriodMillis : Bits64
censusPeriodMillis = 60000

||| The longest a function invocation lives (Vercel Fluid compute, Pro and Enterprise, 800 s), so the longest lease.
public export
longestLeaseMillis : Bits64
longestLeaseMillis = 800000

||| den's retry ladder, data the lowered programs compute each retry's due timestamp from: the first rung, doubling
||| per spent attempt, never past the last.
public export
record RetryLadder where
  constructor MkRetryLadder
  firstMillis : Bits64
  lastMillis  : Bits64
  0 ordered   : (1 <= firstMillis && firstMillis <= lastMillis && lastMillis <= Den.Flow.longestLeaseMillis) = True

||| den's ladder: one census period first (a lost delayed wake costs at most one more rung), the longest lease last
||| (never due later than a dead holder's task is reclaimed).
public export
denLadder : RetryLadder
denLadder = MkRetryLadder censusPeriodMillis longestLeaseMillis Refl

||| The rung after `spent` spent attempts (at least one): the first rung doubled `spent - 1` times, never past the
||| last. Doubling stops once the next would pass the last, so it never overflows.
export
rungMillis : RetryLadder -> (spent : Nat) -> Bits64
rungMillis l Z = l.firstMillis
rungMillis l (S k) = go l.firstMillis k
  where
    go : Bits64 -> Nat -> Bits64
    go cur Z = cur
    go cur (S j) = if cur > l.lastMillis `div` 2 then l.lastMillis else go (cur * 2) j

-- Uses, reads and commits ------------------------------------------------------------------------------------------

||| A flow resource: a named bottleneck whose capacity is its seats, at least one.
public export
record ResourceSeats where
  constructor MkResourceSeats
  name  : Name
  seats : Bits32
  0 some : (1 <= seats) = True

||| What a task or a finish uses: the resources it holds a seat of, in the flow's resource order (one global order,
||| so two claims never wait on each other's seats), and the pause handles it is held by (no seat). Each once.
public export
record Uses where
  constructor MkUses
  resources : List Name
  handles   : List Name

||| Where a projection may reach: whether its context has an output (an edge's), and which element it ranges over.
public export
data Elem = NoElement | ValueElement | TupleElement | ArmElement

||| A term of den's projection language over the context a spawn, a read or an exclusivity key is written in, indexed
||| by what that context holds, so a projection reaching outside its context is not a value: an input field; an
||| output field (an edge's context alone); the value element or a tuple element's attribute an `Each` spawn ranges
||| over; an attribute the arm a `ByArm` spawn matched carries; a literal; or a total computation of these. Nothing
||| else: complex partitioning belongs in the preceding task's typed output.
public export
data Proj : (output : Bool) -> Elem -> Type where
  FromInput            : Name -> Proj o e
  FromOutput           : Name -> Proj True e
  FromElement          : Proj o ValueElement
  FromElementAttribute : Name -> Proj o TupleElement
  FromArmAttribute     : Name -> Proj True ArmElement
  Literal              : ValueDesc -> Proj o e
  Computed             : ComputeFn -> List (Proj o e) -> Proj o e

||| A field bound to a projection: a spawned kind's input field, or a read's query parameter.
public export
record Bind (o : Bool) (e : Elem) where
  constructor MkBind
  field : Name
  value : Proj o e

||| A declared read: a named query of the app, its parameters bound from the task's input.
public export
record Read where
  constructor MkRead
  name  : Name
  query : Name
  binds : List (Bind False NoElement)

||| A fact a task awaits: the row of an app relation whose whole key the task's input names, each key field by the
||| flat input field holding its value. The task is eligible once the row exists.
public export
record KeyBind where
  constructor MkKeyBind
  keyField   : Name
  inputField : Name

public export
record Await where
  constructor MkAwaitFact
  relation : Name
  key      : NonEmpty KeyBind

public export
data ClockResolution = Millis | Micros

||| A parameter of the app's update program a commit binds to the database's clock, at the resolution stated.
public export
record ClockEntry where
  constructor MkClock
  param      : Name
  resolution : ClockResolution

||| What a task's or a finish's commit writes beside den's own facts: nothing, or an update program of the flow's
||| writer principal, in the same call and transaction.
public export
data Commit : Type where
  CommitsNothing : Commit
  Through        : (updateProgram : Name) -> List ClockEntry -> Commit

-- Spawns ---------------------------------------------------------------------------------------------------------

||| A group's or a root's start: one spawn of `target` from its input, or one per position of a sequence field of its
||| input (in position order), its element reachable.
public export
data StartSpawn : Type where
  StartOne  : (target : Name) -> List (Bind False NoElement) -> StartSpawn
  StartEach : (sequence : Name) -> (e : Elem) -> (target : Name) -> List (Bind False e) -> StartSpawn

mutual
  ||| What an edge spawns, of the edge's one target kind: one, one per position of a sequence field of its source's
  ||| input or output, or the spawns of the arm a tagged output field holds (its attributes reachable).
  public export
  data EdgeSpawn : Type where
    EdgeOne   : List (Bind True NoElement) -> EdgeSpawn
    EdgeEach  : SpawnOf -> (sequence : Name) -> (e : Elem) -> List (Bind True e) -> EdgeSpawn
    EdgeByArm : (field : Name) -> NonEmpty ArmSpawns -> EdgeSpawn

  ||| The spawns of one arm of a tagged output field.
  public export
  data ArmSpawns : Type where
    ||| Each spawn of the edge's target this arm makes, its binds reaching the arm's attributes.
    MkArmSpawn : (tag : Name) -> List (List (Bind True ArmElement)) -> ArmSpawns

-- Kinds ----------------------------------------------------------------------------------------------------------

public export
record TaskKind where
  constructor MkTaskKind
  name    : Name
  input   : Value
  output  : Value
  failure : Failure
  reads   : List Read
  awaits  : List Await
  uses    : Uses
  retry   : Again
  waits   : Again
  due     : Due
  commit  : Commit

||| A group's or a root's finish: run once every child has ended, reading the endings of the child kinds named.
public export
record Finish where
  constructor MkFinishKind
  ||| The task kind the finish runs as, `<Group>Finish` (Den.Check composes it and holds it to 63 bytes).
  kind    : Name
  endings : List Name
  output  : Value
  failure : Failure
  uses    : Uses
  retry   : Again
  waits   : Again
  commit  : Commit

public export
record GroupKind where
  constructor MkGroupKind
  name   : Name
  input  : Value
  start  : List StartSpawn
  finish : Finish

||| Who commands a root that no schedule starts: an operator, or the app's own write in its own transaction.
public export
data Command = ByOperator | ByApp

||| Where a commanded root's input comes from: given by its request (recorded, so a key requested again with another
||| input is refused), or derived from its key by a query of the app (at most one row a key; nothing recorded).
public export
data Source : Type where
  Given   : Source
  Derived : (key : NonEmpty PayloadAttribute) -> (query : Name) -> Source

||| How a root begins: on a schedule, its input derived by `query` from its key, the moment the cron matched (`at`, a
||| timestamp) and the member (a text), the only key a scheduled root has; or by a command, from its source.
public export
data Entry : Type where
  Scheduled : Schedule -> (query : Name) -> Entry
  Commanded : Command -> Source -> Entry

||| Whether a root holds a seat for its whole life: shared (no), or one live root of its kind per key projected from
||| its input (or its derived key).
public export
data Exclusivity : Type where
  NotExclusive : Exclusivity
  ExclusiveBy  : Proj False NoElement -> Contended -> Exclusivity

||| What must hold to admit a root: nothing, or that every named flow has no task pending.
public export
data Precondition : Type where
  Unconditional : Precondition
  Idle          : NonEmpty Name -> Precondition

public export
record RootKind where
  constructor MkRootKind
  name         : Name
  entry        : Entry
  input        : Value
  start        : List StartSpawn
  finish       : Finish
  exclusive    : Exclusivity
  window       : Window
  precondition : Precondition

||| A spawn edge: from a task kind or a child group kind (its finish's output), to one task or child group kind, in
||| the group its source lives in. A node that fails spawns nothing; an edge spawns something.
public export
record Edge where
  constructor MkEdgeKind
  name   : Name
  from   : Name
  to     : Name
  spawns : NonEmpty EdgeSpawn

||| A flow: its stem (its name, which prefixes every name it lowers to), the app principal its commits run under, its
||| kinds, edges, resources and pause handles.
public export
record Flow where
  constructor MkDenFlow
  stem         : Name
  writer       : Name
  tasks        : List TaskKind
  groups       : List GroupKind
  roots        : NonEmpty RootKind
  edges        : List Edge
  resources    : List ResourceSeats
  pauseHandles : List Name

-- Kinds by name ----------------------------------------------------------------------------------------------------

||| A node of a flow's graph a spawn may target or an edge may leave: a task kind, or a child group kind. A root is
||| never one (only a trigger starts a root).
public export
data Node : Type where
  TaskNode  : TaskKind -> Node
  GroupNode : GroupKind -> Node

export
nodeName : Node -> Name
nodeName (TaskNode s)  = s.name
nodeName (GroupNode s) = s.name

||| What a node is spawned with: a task's input, or a child group's.
export
nodeInput : Node -> Value
nodeInput (TaskNode s)  = s.input
nodeInput (GroupNode s) = s.input

||| What a node gives the edges that leave it and the finish that reads it: a task's output, or a child group's
||| finish's output.
export
nodeOutput : Node -> Value
nodeOutput (TaskNode s)  = s.output
nodeOutput (GroupNode s) = s.finish.output

||| The node named `n` among the tasks and groups given (names are distinct across them, Den.Check's `Twice`).
export
nodeIn : List TaskKind -> List GroupKind -> Name -> Lookup Node
nodeIn ts gs n = case tasks ts of
    Found x => Found x
    Missing => groups gs
  where
    tasks : List TaskKind -> Lookup Node
    tasks [] = Missing
    tasks (s :: rest) = if s.name == n then Found (TaskNode s) else tasks rest
    groups : List GroupKind -> Lookup Node
    groups [] = Missing
    groups (s :: rest) = if s.name == n then Found (GroupNode s) else groups rest

||| The node of a flow named `n`.
export
nodeNamed : Flow -> Name -> Lookup Node
nodeNamed f = nodeIn f.tasks f.groups
