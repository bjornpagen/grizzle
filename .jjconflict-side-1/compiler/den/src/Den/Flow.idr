||| den's flows as the compiler holds them once Den.Check has read them from the schema description: every
||| declaration of a flow (architecture section 5) as plain, closed data, so each lowering function matches on a
||| closed sum and never on a name. A value here is only ever built by Den.Check, which refuses what the flow may not
||| state; this module states the shapes and the constants den's runtime and its lowering share.
module Den.Flow

import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
import Data.Vect
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
import Data.Vect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
import Data.Vect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
import Data.Vect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
||| A payload field's name.
public export
payloadName : Payload -> Name
payloadName (Flat a) = a.name
payloadName (Sequence n _) = n
payloadName (Tagged n _) = n

||| A value's field names, in declaration order: the heading a spawn of its kind binds.
public export
fieldNames : Value -> List Name
fieldNames v = map payloadName v.fields

||| A value for each field of a heading, in its order, each under its field's name: a spawn's bindings of its target's
||| input, so a field bound by none, bound twice, or no field of the target is not an environment.
public export
data Env : List Name -> Type -> Type where
  EnvNil : Env [] a
  EnvCons : (field : Name) -> a -> Env fs a -> Env (field :: fs) a

||| The value of the field at a position of the heading.
public export
envAt : Env fs a -> Fin (length fs) -> a
envAt (EnvCons _ x _) FZ = x
envAt (EnvCons _ _ xs) (FS i) = envAt xs i

||| Each value, under its field's name, in the heading's order.
public export
envList : Env fs a -> List (Name, a)
envList EnvNil = []
envList (EnvCons f x xs) = (f, x) :: envList xs

public export
mapEnv : (a -> b) -> Env fs a -> Env fs b
mapEnv _ EnvNil = EnvNil
mapEnv g (EnvCons f x xs) = EnvCons f (g x) (mapEnv g xs)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| or at the timestamp its input holds in the named flat attribute.
public export
data Due : Type where
  AtSpawn : Due
  AfterMillis : (ms : Bits64) -> (0 bounded : (1 <= ms && ms <= Den.Flow.longestDelayMillis) = True) -> Due
  AtAttribute : Name -> Due
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| or at the timestamp its input holds in a flat attribute, by its position in the input's heading.
public export
data Due : Value -> Type where
  AtSpawn : Due v
  AfterMillis : (ms : Bits64) -> (0 bounded : (1 <= ms && ms <= Den.Flow.longestDelayMillis) = True) -> Due v
  AtAttribute : Fin (length (fieldNames v)) -> Due v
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A leaf of den's projection language: what the context a spawn, a read or an exclusivity key is written in holds,
||| indexed by that context, so a leaf reaching outside its context is not a value: an input field; an output field
||| (an edge's context alone); the value element or a tuple element's attribute an `Each` spawn ranges over; an
||| attribute the arm a `ByArm` spawn matched carries.
public export
data Leaf : (output : Bool) -> Elem -> Type where
  FromInput            : Name -> Leaf o e
  FromOutput           : Name -> Leaf True e
  FromElement          : Leaf o ValueElement
  FromElementAttribute : Name -> Leaf o TupleElement
  FromArmAttribute     : Name -> Leaf True ArmElement

||| A term of den's projection language: a leaf of its context, a literal, or a total computation of these. Nothing
||| else: complex partitioning belongs in the preceding task's typed output.
public export
data Proj : (output : Bool) -> Elem -> Type where
  Reach    : Leaf o e -> Proj o e
  Literal  : ValueDesc -> Proj o e
  Computed : ComputeFn -> List (Proj o e) -> Proj o e

mutual
  ||| A projection folded: each leaf, literal and computation by its own function, structurally.
  export
  foldProj : (Leaf o e -> a) -> (ValueDesc -> a) -> (ComputeFn -> List a -> a) -> Proj o e -> a
  foldProj l _ _ (Reach x) = l x
  foldProj _ v _ (Literal x) = v x
  foldProj l v c (Computed fn ps) = c fn (foldProjs l v c ps)

  foldProjs : (Leaf o e -> a) -> (ValueDesc -> a) -> (ComputeFn -> List a -> a) -> List (Proj o e) -> List a
  foldProjs _ _ _ [] = []
  foldProjs l v c (p :: ps) = foldProj l v c p :: foldProjs l v c ps

||| A projection as a term of the description, each leaf lowered by the context it stands in.
export
lowerProj : (Leaf o e -> ExprDesc) -> Proj o e -> ExprDesc
lowerProj l = foldProj l ExprLiteral ExprCompute

||| Whether a projection reaches a leaf `p` holds of.
export
anyLeaf : (Leaf o e -> Bool) -> Proj o e -> Bool
anyLeaf p = foldProj p (const False) (\_, bs => any id bs)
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

||| A field bound to a projection: a spawned kind's input field, or a read's query parameter.
public export
record Bind (o : Bool) (e : Elem) where
  constructor MkBind
  field : Name
  value : Proj o e

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A declared read: a named query of the app, its parameters bound from the task's input.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A relation parameter of a read's query bound to the rows of a sequence field of the task's input: one row per
||| element, each attribute of the parameter by a projection over the element (`e`, a value's or a tuple's) and the
||| task's input.
public export
record RowsBind where
  constructor MkRowsBind
  param    : Name
  sequence : Name
  element  : Elem
  tuple    : NonEmpty (Bind False element)

||| A declared read: a named query of the app, its scalar parameters bound from the task's input, its relation
||| parameters to rows of the input's sequence fields.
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
record Read where
  constructor MkRead
  name  : Name
  query : Name
  binds : List (Bind False NoElement)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

||| A fact a task awaits: the row of an app relation whose whole key the task's input names, each key field by the
||| flat input field holding its value. The task is eligible once the row exists.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  rows  : List RowsBind

||| A row of an app relation whose whole key the task's input names, each key field by the flat input field holding its
||| value: a fact the task awaits (eligible once the row exists), or one its input is founded on (its input relation
||| included in the relation, an inclusion constraint).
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
record KeyBind where
  constructor MkKeyBind
  keyField   : Name
  inputField : Name

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Await where
  constructor MkAwaitFact
=======
record RowAt where
  constructor MkRowAt
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record RowAt where
  constructor MkRowAt
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record RowAt where
  constructor MkRowAt
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record RowAt where
  constructor MkRowAt
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Kinds' signatures ------------------------------------------------------------------------------------------------

||| A flow is read in two phases. Its signatures come first: every kind's name, payloads, uses, timing and commit, none
||| naming another kind. Its graph comes second: starts, edges and finishes' endings, each naming kinds by bounded
||| indices into the signatures (`NodeIx`), so a spawn of a kind the flow does not declare is not a value.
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
record TaskKind where
  constructor MkTaskKind
  name    : Name
  input   : Value
  output  : Value
  failure : Failure
  reads   : List Read
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  awaits  : List Await
  uses    : Uses
  retry   : Again
  waits   : Again
  due     : Due
  commit  : Commit

||| A group's or a root's finish: run once every child has ended, reading the endings of the child kinds named.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  awaits  : List RowAt
  founded : List RowAt
  uses    : Uses
  retry   : Again
  waits   : Again
  due     : Due input
  commit  : Commit

||| A group's or a root's finish: run once every child has ended.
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
record Finish where
  constructor MkFinishKind
  ||| The task kind the finish runs as, `<Group>Finish` (Den.Check composes it and holds it to 63 bytes).
  kind    : Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  endings : List Name
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  start  : List StartSpawn
  finish : Finish

||| Who commands a root that no schedule starts: an operator, or the app's own write in its own transaction.
public export
data Command = ByOperator | ByApp

=======
  finish : Finish

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  finish : Finish

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  finish : Finish

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  finish : Finish

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  Commanded : Command -> Source -> Entry
=======
  ||| Requested by a write of its request relation (den's request program, or an app program writing it).
  Commanded : Source -> Entry
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| Requested by a write of its request relation (den's request program, or an app program writing it).
  Commanded : Source -> Entry
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| Requested by a write of its request relation (den's request program, or an app program writing it).
  Commanded : Source -> Entry
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| Requested by a write of its request relation (den's request program, or an app program writing it).
  Commanded : Source -> Entry
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  start        : List StartSpawn
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  finish       : Finish
  exclusive    : Exclusivity
  window       : Window
  precondition : Precondition

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every kind's signature: the tasks, the groups and the roots (at least one: `S nExtraRoots`), in declaration order.
public export
record FlowSigs where
  constructor MkFlowSigs
  nTasks      : Nat
  nGroups     : Nat
  nExtraRoots : Nat
  tasks       : Vect nTasks TaskKind
  groups      : Vect nGroups GroupKind
  roots       : Vect (S nExtraRoots) RootKind

-- Indices ----------------------------------------------------------------------------------------------------------

||| A node of a flow's graph a spawn may target or an edge may leave: a task kind, or a child group kind. A root is
||| never one (only a trigger starts a root). The signatures are erased: an index costs its `Fin`.
public export
data NodeIx : (0 s : FlowSigs) -> Type where
  TaskIx  : Fin s.nTasks -> NodeIx s
  GroupIx : Fin s.nGroups -> NodeIx s

||| Every kind a task runs as: a task kind, a group's finish, a root's finish.
public export
data KindIx : (0 s : FlowSigs) -> Type where
  TaskKindIx    : Fin s.nTasks -> KindIx s
  GroupFinishIx : Fin s.nGroups -> KindIx s
  RootFinishIx  : Fin (S s.nExtraRoots) -> KindIx s

||| Every kind of group: a root (the group of its start) or a child group.
public export
data GroupKindIx : (0 s : FlowSigs) -> Type where
  RootGroupIx  : Fin (S s.nExtraRoots) -> GroupKindIx s
  ChildGroupIx : Fin s.nGroups -> GroupKindIx s

-- Reading a node -----------------------------------------------------------------------------------------------------

export
taskAt : (s : FlowSigs) -> Fin s.nTasks -> TaskKind
taskAt s i = index i s.tasks

export
groupAt : (s : FlowSigs) -> Fin s.nGroups -> GroupKind
groupAt s i = index i s.groups

export
rootAt : (s : FlowSigs) -> Fin (S s.nExtraRoots) -> RootKind
rootAt s i = index i s.roots

public export
nodeName : (s : FlowSigs) -> NodeIx s -> Name
nodeName s (TaskIx i) = (taskAt s i).name
nodeName s (GroupIx i) = (groupAt s i).name

||| What a node is spawned with: a task's input, or a child group's.
public export
nodeInput : (s : FlowSigs) -> NodeIx s -> Value
nodeInput s (TaskIx i) = (taskAt s i).input
nodeInput s (GroupIx i) = (groupAt s i).input

||| What a node gives the edges that leave it and the finish that reads it: a task's output, or a child group's
||| finish's output.
public export
nodeOutput : (s : FlowSigs) -> NodeIx s -> Value
nodeOutput s (TaskIx i) = (taskAt s i).output
nodeOutput s (GroupIx i) = (groupAt s i).finish.output

-- The graph --------------------------------------------------------------------------------------------------------

||| A group's or a root's start: one spawn of `target` from its input, or one per position of a sequence field of its
||| input (in position order), its element reachable.
public export
data StartSpawn : (0 s : FlowSigs) -> Type where
  StartOne  : (target : NodeIx s) -> Env (fieldNames (nodeInput s target)) (Proj False NoElement) -> StartSpawn s
  StartEach : (sequence : Name) -> (e : Elem) -> (target : NodeIx s) -> Env (fieldNames (nodeInput s target)) (Proj False e)
           -> StartSpawn s

mutual
  ||| What an edge spawns, of the edge's one target kind: one, one per position of a sequence field of its source's
  ||| input or output, or the spawns of the arm a tagged output field holds (its attributes reachable).
  public export
  data EdgeSpawn : List Name -> Type where
    EdgeOne   : Env fs (Proj True NoElement) -> EdgeSpawn fs
    EdgeEach  : SpawnOf -> (sequence : Name) -> (e : Elem) -> Env fs (Proj True e) -> EdgeSpawn fs
    EdgeByArm : (field : Name) -> NonEmpty (ArmSpawns fs) -> EdgeSpawn fs

  ||| The spawns of one arm of a tagged output field.
  public export
  data ArmSpawns : List Name -> Type where
    ||| Each spawn of the edge's target this arm makes, at least one (an arm that spawns nothing is not listed), its
    ||| binds reaching the arm's attributes.
    MkArmSpawn : (tag : Name) -> NonEmpty (Env fs (Proj True ArmElement)) -> ArmSpawns fs

||| A spawn edge, held by the node it leaves (a task kind, or a child group kind: its finish's output), to one task or
||| child group kind, in the group its source lives in. A node that fails spawns nothing; an edge spawns something.
public export
record Edge (0 s : FlowSigs) where
  constructor MkEdgeKind
  name   : Name
  to     : NodeIx s
  spawns : NonEmpty (EdgeSpawn (fieldNames (nodeInput s to)))

||| A child group's graph: its start, the kinds its finish reads the endings of, and the edges leaving it.
public export
record GroupGraph (0 s : FlowSigs) where
  constructor MkGroupGraph
  start   : List (StartSpawn s)
  endings : List (NodeIx s)
  edges   : List (Edge s)

||| A root's graph: its start and the kinds its finish reads the endings of (no edge leaves a root).
public export
record RootGraph (0 s : FlowSigs) where
  constructor MkRootGraph
  start   : List (StartSpawn s)
  endings : List (NodeIx s)

||| A flow: its stem (its name, which prefixes every name it lowers to), the app principal its commits run under, its
||| kinds' signatures, its graph (each task's edges, each group's and each root's graph, by index), its resources and
||| pause handles.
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
record Flow where
  constructor MkDenFlow
  stem         : Name
  writer       : Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  sigs         : FlowSigs
  taskEdges    : Vect sigs.nTasks (List (Edge sigs))
  groupGraphs  : Vect sigs.nGroups (GroupGraph sigs)
  rootGraphs   : Vect (S sigs.nExtraRoots) (RootGraph sigs)
  resources    : List ResourceSeats
  pauseHandles : List Name

-- Reading by index -------------------------------------------------------------------------------------------------

||| Every index below `n`, in order.
public export
indices : (n : Nat) -> Vect n (Fin n)
indices = Data.Vect.allFins

||| The indices of each kind of declaration, in order.
export
taskIxs : (s : FlowSigs) -> List (Fin s.nTasks)
taskIxs s = toList (indices s.nTasks)

export
groupIxs : (s : FlowSigs) -> List (Fin s.nGroups)
groupIxs s = toList (indices s.nGroups)

export
rootIxs : (s : FlowSigs) -> List (Fin (S s.nExtraRoots))
rootIxs s = toList (indices (S s.nExtraRoots))

||| A table over the indices below `n`, the type of each slot its index's: what a lowering holds of each kind, typed by
||| that kind's declaration (a kind of no field holds no relation, by its type, not by a lookup that may miss).
public export
data FinVect : (n : Nat) -> (Fin n -> Type) -> Type where
  FVNil : FinVect Z p
  FVCons : p FZ -> FinVect n (\j => p (FS j)) -> FinVect (S n) p

public export
fvIndex : (i : Fin n) -> FinVect n p -> p i
fvIndex FZ (FVCons x _) = x
fvIndex (FS j) (FVCons _ xs) = fvIndex j xs

||| Each slot, read through `g`, in index order.
public export
fvToList : ((i : Fin n) -> p i -> b) -> FinVect n p -> List b
fvToList _ FVNil = []
fvToList g (FVCons x xs) = g FZ x :: fvToList (\j, y => g (FS j) y) xs

||| Every edge of a flow with the node it leaves: each task's, then each group's.
export
allEdges : (f : Flow) -> List (NodeIx f.sigs, Edge f.sigs)
allEdges f =
  concatMap (\i => map (TaskIx i,) (index i f.taskEdges)) (toList (indices f.sigs.nTasks))
  ++ concatMap (\i => map (GroupIx i,) (index i f.groupGraphs).edges) (toList (indices f.sigs.nGroups))

public export
kindName : (s : FlowSigs) -> KindIx s -> Name
kindName s (TaskKindIx i) = (taskAt s i).name
kindName s (GroupFinishIx i) = (groupAt s i).finish.kind
kindName s (RootFinishIx i) = (rootAt s i).finish.kind

public export
kindOutput : (s : FlowSigs) -> KindIx s -> Value
kindOutput s (TaskKindIx i) = (taskAt s i).output
kindOutput s (GroupFinishIx i) = (groupAt s i).finish.output
kindOutput s (RootFinishIx i) = (rootAt s i).finish.output

public export
kindFailure : (s : FlowSigs) -> KindIx s -> Failure
kindFailure s (TaskKindIx i) = (taskAt s i).failure
kindFailure s (GroupFinishIx i) = (groupAt s i).finish.failure
kindFailure s (RootFinishIx i) = (rootAt s i).finish.failure

export
kindCommit : (s : FlowSigs) -> KindIx s -> Commit
kindCommit s (TaskKindIx i) = (taskAt s i).commit
kindCommit s (GroupFinishIx i) = (groupAt s i).finish.commit
kindCommit s (RootFinishIx i) = (rootAt s i).finish.commit

||| The edges a kind's done end spawns: a task kind's own, a group's at its finish; a root's finish spawns nothing.
export
kindEdges : (f : Flow) -> KindIx f.sigs -> List (Edge f.sigs)
kindEdges f (TaskKindIx i) = index i f.taskEdges
kindEdges f (GroupFinishIx i) = (index i f.groupGraphs).edges
kindEdges _ (RootFinishIx _) = []

||| Every kind a task runs as, in declaration order: the tasks, the groups' finishes, the roots' finishes.
export
kinds : (s : FlowSigs) -> List (KindIx s)
kinds s = toList (map TaskKindIx (indices s.nTasks)) ++ toList (map GroupFinishIx (indices s.nGroups))
       ++ toList (map RootFinishIx (indices (S s.nExtraRoots)))

||| Every kind of group: the roots, then the child groups.
export
groupKinds : (s : FlowSigs) -> NonEmpty (GroupKindIx s)
groupKinds s = let (r :: rs) = map RootGroupIx (indices (S s.nExtraRoots)) in
  MkNonEmpty r (toList rs ++ toList (map ChildGroupIx (indices s.nGroups)))

export
groupKindName : (s : FlowSigs) -> GroupKindIx s -> Name
groupKindName s (RootGroupIx i) = (rootAt s i).name
groupKindName s (ChildGroupIx i) = (groupAt s i).name

export
groupFinishName : (s : FlowSigs) -> GroupKindIx s -> Name
groupFinishName s (RootGroupIx i) = (rootAt s i).finish.kind
groupFinishName s (ChildGroupIx i) = (groupAt s i).finish.kind

||| The task kinds of a flow, as a list.
export
taskList : FlowSigs -> List TaskKind
taskList s = toList s.tasks

||| The group kinds of a flow, as a list.
export
groupList : FlowSigs -> List GroupKind
groupList s = toList s.groups

export
groupGraphAt : (f : Flow) -> Fin f.sigs.nGroups -> GroupGraph f.sigs
groupGraphAt f i = index i f.groupGraphs

export
rootGraphAt : (f : Flow) -> Fin (S f.sigs.nExtraRoots) -> RootGraph f.sigs
rootGraphAt f i = index i f.rootGraphs

||| Each root with its index, in declaration order.
export
rootsIndexed : (s : FlowSigs) -> List (Fin (S s.nExtraRoots), RootKind)
rootsIndexed s = toList (zip (indices (S s.nExtraRoots)) s.roots)

||| The roots of a flow, at least one.
export
rootsOf : FlowSigs -> NonEmpty RootKind
rootsOf s = let (r :: rs) = s.roots in MkNonEmpty r (toList rs)

||| A pair as a vector of two, for a two-column VALUES tuple (here, beside Data.Vect, so no module writing List literals
||| imports Vect).
export
vect2 : a -> a -> Vect 2 a
vect2 x y = [x, y]

||| Pairs as vectors of two, for two-column VALUES tuples.
export
pairs2 : List (a, a) -> List (Vect 2 a)
pairs2 = map (\(x, y) => vect2 x y)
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
