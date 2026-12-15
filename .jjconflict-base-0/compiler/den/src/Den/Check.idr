||| Den.Check reads a flow from the schema description and refuses what den may not state (architecture section 5,
||| "den's constraints, partitioned", the `Flow` column): names den cannot lower, kinds no group owns, spawns of
||| undeclared kinds or of roots, finishes reading kinds their group never holds, uses of undeclared resources,
||| windows that hold no census tick, schedules whose cron is out of range, projections that reach outside their
||| context, and two flows whose stems would meet. What it admits is a `Flow` (Den.Flow) carrying its proofs at
||| quantity 0; nothing downstream checks any of it again.
|||
||| The one coupling to the description's Idris spelling is the section "Reading the description" below; it reads the
||| node NEXT-API's docs/desc.md section 2.10 states (research/C-DEN/desc-flow-v2.md, accepted 13 Dec 2026).
module Den.Check

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Desc.Ast
import Grizzle.Types
import Grizzle.Refusal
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
import Den.Flow

%default total

-- Refusals -------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What den refuses of a flow, each naming the declaration it is about. Closed: every refusal Den.Check makes is one
||| of these, and `denRefusal` is the one site where they become the compiler's `Refusal`.
public export
data DenRefusal : Type where
  ||| A name den cannot lower: not PascalCase (kinds, edges, resources, pause handles, flows, tags) or camelCase
  ||| (fields, reads), not letters and digits alone, or past 63 bytes.
  DBadName          : (what : String) -> Name -> DenRefusal
  ||| Two declarations of one flow under one name (kinds and finishes, edges, pause targets, reads, fields, tags).
  DTwice            : (what : String) -> Name -> DenRefusal
  ||| A flow that names no root: a graph begins only at a root.
  DNoRoot           : Name -> DenRefusal
  ||| A spawn or an edge naming a kind the flow does not declare, or naming a root.
  DUnknownKind      : (where_ : Name) -> (kind : Name) -> DenRefusal
  DSpawnsRoot       : (where_ : Name) -> (root : Name) -> DenRefusal
  ||| A group whose start reaches itself through the groups it starts.
  DStartsItself     : (group : String) -> DenRefusal
  ||| An edge that spawns nothing.
  DDeadEdge         : (edge : Name) -> DenRefusal
  ||| An edge whose spawn names a kind other than the edge's `to`.
  DEdgeSpawnsOther  : (edge : Name) -> (kind : Name) -> DenRefusal
  ||| A task or group no start spawns and no edge spawns.
  DUnowned          : Name -> DenRefusal
  ||| A finish reading a kind its group never holds.
  DFinishReadsAlien : (group : Name) -> (kind : Name) -> DenRefusal
  ||| A use naming no resource and no pause handle of the flow, or a resource of no seat.
  DUnknownUse       : (kind : Name) -> (use : Name) -> DenRefusal
  DNoSeats          : Name -> DenRefusal
  ||| A window that is empty, reaches past a day, or holds no census tick.
  DBadWindow        : Name -> DenRefusal
  ||| A cron field outside its range, or a schedule member twice.
  DBadCron          : Name -> (field : String) -> DenRefusal
  ||| A scheduled root whose input does not derive from its schedule's key (`at`, a timestamp; `member`, a text).
  DScheduleNotDerived : Name -> DenRefusal
  ||| A due field that is no flat field of the task's input; a delay past den's longest.
  DBadDue           : Name -> DenRefusal
  ||| A projection reaching outside its context: an output where there is none, an element outside an `Each`, a field
  ||| the context does not hold, or a leaf of the description's expressions den's projections do not have.
  DBadProjection    : (where_ : Name) -> (what : String) -> DenRefusal
  ||| A `byArm` spawn over no tagged output field, or naming a tag the field does not have.
  DBadArm           : (where_ : Name) -> (field : Name) -> DenRefusal
  ||| An awaited key field bound to no flat input field, or one input field keying two awaited fields.
  DBadAwait         : (task : Name) -> (relation : Name) -> DenRefusal
  ||| Two flows whose stems would meet: equal, or one a prefix of the other (so `<P><Word>` names could collide).
  DStemsMeet        : Name -> Name -> DenRefusal
  ||| A precondition naming no flow of the installation, its own flow, or closing a cycle of preconditions.
  DBadPrecondition  : (root : Name) -> (flow : Name) -> DenRefusal

||| The compiler's refusal for a den refusal, at the flow's node of the author's description: Grizzle.Refusal's
||| `FlowRefused` kind (GZ0801), each arm by name (Refusal.Format writes the message).
export
denRefusal : (at : JsonPath) -> (flow : Name) -> DenRefusal -> Refusal
denRefusal at flow r = MkRefusal (InDescription at) (FlowRefused flow.text (core r))
  where
    core : DenRefusal -> FlowRefusal
    core (DBadName w n) = BadName w n.text
    core (DTwice w n) = Twice w n.text
    core (DNoRoot _) = NoRoot
    core (DUnknownKind w k) = UnknownKind w.text k.text
    core (DSpawnsRoot w k) = SpawnsRoot w.text k.text
    core (DStartsItself g) = StartsItself g
    core (DDeadEdge e) = DeadEdge e.text
    core (DEdgeSpawnsOther e k) = EdgeSpawnsOther e.text k.text
    core (DUnowned k) = Unowned k.text
    core (DFinishReadsAlien g k) = FinishReadsAlien g.text k.text
    core (DUnknownUse k u) = UnknownUse k.text u.text
    core (DNoSeats p) = NoSeats p.text
    core (DBadWindow r) = BadWindow r.text
    core (DBadCron r w) = BadCron r.text w
    core (DScheduleNotDerived r) = ScheduleNotDerived r.text
    core (DBadDue t) = BadDue t.text
    core (DBadProjection w what) = BadProjection w.text what
    core (DBadArm w a) = BadArm w.text a.text
    core (DBadAwait t rel) = BadAwait t.text rel.text
    core (DStemsMeet a b) = StemsMeet a.text b.text
    core (DBadPrecondition r g) = BadPrecondition r.text g.text
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The compiler's refusal for what den refuses of a flow (Grizzle.Refusal's `FlowRefusal`, every refusal Den.Check
||| makes), at the flow's node of the author's description: the `FlowRefused` kind (GZ0810).
export
denRefusal : (at : JsonPath) -> (flow : Name) -> FlowRefusal -> Refusal
denRefusal at flow r = MkRefusal (InDescription at) (FlowRefused flow r)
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

-- Proofs ---------------------------------------------------------------------------------------------------------

||| The flow `f` passed every check of this module. Its constructor is private: only `checkFlow` makes one.
export
data FlowChecked : Flow -> Type where
  MkFlowChecked : FlowChecked f

||| The stems of the flows `fs` are pairwise prefix-free, so no name `<P><Word>` or `<P><Kind>...` of one flow is a name
||| of another. Private constructor: only `checkFlows` makes one.
export
data DistinctStems : List Flow -> Type where
  MkDistinctStems : DistinctStems fs

||| The preconditions of the flows `fs` name only flows of `fs`, never their own, and form no cycle (so no two
||| admissions read what the other writes under READ COMMITTED). Private constructor.
export
data PreconditionsAcyclic : List Flow -> Type where
  MkPreconditionsAcyclic : PreconditionsAcyclic fs

||| A flow and its proof.
public export
record CheckedFlow where
  constructor MkCheckedFlow
  flow : Flow
  0 checked : FlowChecked flow

||| An installation's flows, each checked, with the proofs assembling them needs.
public export
record CheckedFlows where
  constructor MkCheckedFlows
  flows : List CheckedFlow
  0 stems : DistinctStems (map (.flow) flows)
  0 acyclic : PreconditionsAcyclic (map (.flow) flows)

-- A small result monad over one flow, first refusal wins -----------------------------------------------------------

Check : Type -> Type
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
Check a = Either DenRefusal a

refuse : DenRefusal -> Check a
=======
Check a = Either FlowRefusal a

refuse : FlowRefusal -> Check a
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
Check a = Either FlowRefusal a

refuse : FlowRefusal -> Check a
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
Check a = Either FlowRefusal a

refuse : FlowRefusal -> Check a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
Check a = Either FlowRefusal a

refuse : FlowRefusal -> Check a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
refuse = Left

||| Runs each check of a list, stopping at the first refusal.
each : (a -> Check ()) -> List a -> Check ()
each _ [] = Right ()
each f (x :: xs) = do f x; each f xs

||| Maps each element, stopping at the first refusal.
traverseCheck : (a -> Check b) -> List a -> Check (List b)
traverseCheck _ [] = Right []
traverseCheck f (x :: xs) = do y <- f x; ys <- traverseCheck f xs; Right (y :: ys)

traverseNE : (a -> Check b) -> NonEmpty a -> Check (NonEmpty b)
traverseNE f (MkNonEmpty x xs) = do y <- f x; ys <- traverseCheck f xs; Right (MkNonEmpty y ys)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
when_ : Bool -> DenRefusal -> Check ()
=======
when_ : Bool -> FlowRefusal -> Check ()
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
when_ : Bool -> FlowRefusal -> Check ()
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
when_ : Bool -> FlowRefusal -> Check ()
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
when_ : Bool -> FlowRefusal -> Check ()
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
when_ True r = refuse r
when_ False _ = Right ()

-- Names ----------------------------------------------------------------------------------------------------------

||| PostgreSQL's longest name, NAMEDATALEN - 1 (src/include/pg_config_manual.h: NAMEDATALEN 64).
nameBytes : Nat
nameBytes = 63

alnum : Char -> Bool
alnum c = isAlpha c && ord c < 128 || isDigit c

||| A name of letters and digits, its first letter upper case (`pascal`) or lower case, at most 63 bytes. Every
||| character admitted is ASCII, so its UTF-8 length is its length.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
named : (pascal : Bool) -> String -> Name -> Check ()
named pascal what n = case unpack n.text of
  [] => refuse (DBadName what n)
  (c :: cs) =>
    let first = if pascal then isUpper c else isLower c in
    when_ (not (first && all alnum cs && length n.text <= nameBytes)) (DBadName what n)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
named : (pascal : Bool) -> FlowItemKind -> Name -> Check ()
named pascal what n = case unpack n.text of
  [] => refuse (BadName what n)
  (c :: cs) =>
    let first = if pascal then isUpper c else isLower c in
    when_ (not (first && all alnum cs && length n.text <= nameBytes)) (BadName what n)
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

||| The least name of a list that occurs twice: sorted, then adjacent pairs compared, O(n log n).
firstTwice : List Name -> Lookup Name
firstTwice ns = adjacent (sortBy (\a, b => compare a.text b.text) ns)
  where
    adjacent : List Name -> Lookup Name
    adjacent (a :: b :: rest) = if a == b then Found a else adjacent (b :: rest)
    adjacent _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
distinct : String -> List Name -> Check ()
distinct what ns = case firstTwice ns of
  Found n => refuse (DTwice what n)
=======
distinct : FlowItemKind -> List Name -> Check ()
distinct what ns = case firstTwice ns of
  Found n => refuse (Twice what n)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
distinct : FlowItemKind -> List Name -> Check ()
distinct what ns = case firstTwice ns of
  Found n => refuse (Twice what n)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
distinct : FlowItemKind -> List Name -> Check ()
distinct what ns = case firstTwice ns of
  Found n => refuse (Twice what n)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
distinct : FlowItemKind -> List Name -> Check ()
distinct what ns = case firstTwice ns of
  Found n => refuse (Twice what n)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Missing => Right ()

-- Reading the description ------------------------------------------------------------------------------------------
--
-- The node of docs/desc.md section 2.10, as Grizzle.Desc.Ast spells it: one record per node whose fields are its
-- members, one constructor per arm named `<Node><Arm>`. This section is the only code that knows that spelling.

readType : FlowTypeDesc -> AttributeType
readType (FlowTypeOf t) = Typed t
readType (FlowTypeValues hs) = Handles hs

readAttribute : FlowAttributeDesc -> PayloadAttribute
readAttribute a = MkFlowAttr a.name (readType a.type)

readArm : TaggedArmDesc -> Arm
readArm a = MkArm a.tag (map readAttribute a.attributes)

readPayload : PayloadAttributeDesc -> Payload
readPayload (PayloadFlat n t) = Flat (MkFlowAttr n (readType t))
readPayload (PayloadSequence n (ElementValue t)) = Sequence n (SeqValue (readType t))
readPayload (PayloadSequence n (ElementTuple as)) = Sequence n (SeqTuple (neMap readAttribute as))
readPayload (PayloadTagged n arms) = Tagged n (neMap readArm arms)

readValue : PayloadDesc -> Value
readValue p = MkValue (map readPayload p.attributes)

readFailure : ErrorPayloadDesc -> Failure
readFailure ErrorNever = NeverFails
readFailure (ErrorPayload p) = FailsWith (readValue p)

readAgain : AgainDesc -> Again
readAgain AgainUntilSettled = UntilSettled
readAgain AgainOnce = Once

readCommit : CommitDesc -> Commit
readCommit CommitNothing = CommitsNothing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
readCommit (CommitThrough u clock) = Through u (map readClock clock)
=======
readCommit (CommitThrough u clock _) = Through u (map readClock clock)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    readClock : ClockEntryDesc -> ClockEntry
    readClock c = MkClock c.param
                    (case c.resolution of { ResolutionMillis => Millis; ResolutionMicros => Micros })

-- Payload shapes, as a context reads them

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fieldName : Payload -> Name
fieldName (Flat a) = a.name
fieldName (Sequence n _) = n
fieldName (Tagged n _) = n

fieldNames : Value -> List Name
fieldNames v = map fieldName v.fields

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What an `Each` over the sequence field `n` of `v` ranges over: a value element, or a tuple's attributes.
data ElementShape = ValueShape | TupleShape (List Name)

sequenceElement : Value -> Name -> Lookup ElementShape
sequenceElement v n = go v.fields
  where
    go : List Payload -> Lookup ElementShape
    go [] = Missing
    go (Sequence m (SeqValue _) :: rest) = if m == n then Found ValueShape else go rest
    go (Sequence m (SeqTuple as) :: rest) =
      if m == n then Found (TupleShape (map (.name) (neToList as))) else go rest
    go (_ :: rest) = go rest

taggedArms : Value -> Name -> Lookup (List Arm)
taggedArms v n = go v.fields
  where
    go : List Payload -> Lookup (List Arm)
    go [] = Missing
    go (Tagged m arms :: rest) = if m == n then Found (neToList arms) else go rest
    go (_ :: rest) = go rest

isTimestamp : AttributeType -> Bool
isTimestamp (Typed (TypeScalar ScalarTimestamp)) = True
isTimestamp _ = False

isFlatTimestamp : Value -> Name -> Bool
isFlatTimestamp v n = any hit v.fields
  where
    hit : Payload -> Bool
    hit (Flat a) = a.name == n && isTimestamp a.type
    hit _ = False

isFlat : Value -> Name -> Bool
isFlat v n = any hit v.fields
  where
    hit : Payload -> Bool
    hit (Flat a) = a.name == n
    hit _ = False

-- Projections, read into the context they stand in

||| What a projection's context holds: the input's fields, the output's (an edge's), and the element's or the arm's
||| attributes. Its indices are the projection's.
record Context (o : Bool) (e : Elem) where
  constructor MkContext
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  owner   : Name
=======
  owner   : FlowSite
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  owner   : FlowSite
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  owner   : FlowSite
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  owner   : FlowSite
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  input   : List Name
  output  : List Name
  element : List Name

outOf : (o : Bool) -> Context o e -> Name -> Check (Proj o e)
outOf True ctx f =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  if elem f ctx.output then Right (FromOutput f)
  else refuse (DBadProjection ctx.owner ("no output it may read holds a field " ++ f.text))
outOf False ctx _ = refuse (DBadProjection ctx.owner "it has no output to read")

elementOf : (e : Elem) -> Context o e -> Check (Proj o e)
elementOf ValueElement _ = Right FromElement
elementOf _ ctx = refuse (DBadProjection ctx.owner "it ranges over no sequence of values")

elementAttributeOf : (e : Elem) -> Context o e -> Name -> Check (Proj o e)
elementAttributeOf TupleElement ctx f =
  if elem f ctx.element then Right (FromElementAttribute f)
  else refuse (DBadProjection ctx.owner ("its element holds no attribute " ++ f.text))
elementAttributeOf _ ctx _ = refuse (DBadProjection ctx.owner "it ranges over no sequence of tuples")

armAttributeOf : (o : Bool) -> (e : Elem) -> Context o e -> Name -> Check (Proj o e)
armAttributeOf True ArmElement ctx f =
  if elem f ctx.element then Right (FromArmAttribute f)
  else refuse (DBadProjection ctx.owner ("its arm carries no attribute " ++ f.text))
armAttributeOf _ _ ctx _ = refuse (DBadProjection ctx.owner "it matches no arm")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  if elem f ctx.output then Right (Reach (FromOutput f))
  else refuse (BadProjection ctx.owner (NoOutputField f))
outOf False ctx _ = refuse (BadProjection ctx.owner NoOutput)

elementOf : (e : Elem) -> Context o e -> Check (Proj o e)
elementOf ValueElement _ = Right (Reach FromElement)
elementOf _ ctx = refuse (BadProjection ctx.owner NoValueSequence)

elementAttributeOf : (e : Elem) -> Context o e -> Name -> Check (Proj o e)
elementAttributeOf TupleElement ctx f =
  if elem f ctx.element then Right (Reach (FromElementAttribute f))
  else refuse (BadProjection ctx.owner (NoElementAttribute f))
elementAttributeOf _ ctx _ = refuse (BadProjection ctx.owner NoTupleSequence)

armAttributeOf : (o : Bool) -> (e : Elem) -> Context o e -> Name -> Check (Proj o e)
armAttributeOf True ArmElement ctx f =
  if elem f ctx.element then Right (Reach (FromArmAttribute f))
  else refuse (BadProjection ctx.owner (NoArmAttribute f))
armAttributeOf _ _ ctx _ = refuse (BadProjection ctx.owner NoArmMatched)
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

mutual
  ||| A projection of the description's expression, refused outside den's projection language or its context.
  readProj : (o : Bool) -> (e : Elem) -> Context o e -> ExprDesc -> Check (Proj o e)
  readProj o e ctx (ExprInput f) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    if elem f ctx.input then Right (FromInput f)
    else refuse (DBadProjection ctx.owner ("its input holds no field " ++ f.text))
=======
    if elem f ctx.input then Right (Reach (FromInput f))
    else refuse (BadProjection ctx.owner (NoInputField f))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    if elem f ctx.input then Right (Reach (FromInput f))
    else refuse (BadProjection ctx.owner (NoInputField f))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    if elem f ctx.input then Right (Reach (FromInput f))
    else refuse (BadProjection ctx.owner (NoInputField f))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    if elem f ctx.input then Right (Reach (FromInput f))
    else refuse (BadProjection ctx.owner (NoInputField f))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  readProj o e ctx (ExprOutput f) = outOf o ctx f
  readProj o e ctx ExprElement = elementOf e ctx
  -- inside a `byArm` spawn, an element attribute is an attribute the matched arm carries
  readProj o e ctx (ExprElementAttribute f) = case e of
    ArmElement => armAttributeOf o e ctx f
    _ => elementAttributeOf e ctx f
  readProj o e ctx (ExprLiteral v) = Right (Literal v)
  readProj o e ctx (ExprCompute fn args) = do ps <- readProjs o e ctx args; Right (Computed fn ps)
  readProj o e ctx _ =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    refuse (DBadProjection ctx.owner "a projection is an input, output, element or arm field, a literal or a computation")
=======
    refuse (BadProjection ctx.owner NotAProjection)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    refuse (BadProjection ctx.owner NotAProjection)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    refuse (BadProjection ctx.owner NotAProjection)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    refuse (BadProjection ctx.owner NotAProjection)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  readProjs : (o : Bool) -> (e : Elem) -> Context o e -> List ExprDesc -> Check (List (Proj o e))
  readProjs _ _ _ [] = Right []
  readProjs o e ctx (x :: xs) = do p <- readProj o e ctx x; ps <- readProjs o e ctx xs; Right (p :: ps)

readBind : (o : Bool) -> (e : Elem) -> Context o e -> ArgumentDesc -> Check (Bind o e)
readBind o e ctx (MkArgument n v) = do p <- readProj o e ctx v; Right (MkBind n p)

readBinds : (o : Bool) -> (e : Elem) -> Context o e -> List ArgumentDesc -> Check (List (Bind o e))
readBinds o e ctx = traverseCheck (readBind o e ctx)

-- Spawns

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A start: its context is its group's or root's input alone.
readStart : Name -> Value -> SpawnDesc -> Check StartSpawn
readStart owner input (SpawnOne target args) = do
  bs <- readBinds False NoElement (MkContext owner (fieldNames input) [] []) args
  Right (StartOne target bs)
readStart owner input (SpawnEach OfInput sq target args) = case sequenceElement input sq of
  Missing => refuse (DBadProjection owner ("it ranges over no sequence field " ++ sq.text))
  Found ValueShape => do
    bs <- readBinds False ValueElement (MkContext owner (fieldNames input) [] []) args
    Right (StartEach sq ValueElement target bs)
  Found (TupleShape as) => do
    bs <- readBinds False TupleElement (MkContext owner (fieldNames input) [] as) args
    Right (StartEach sq TupleElement target bs)
readStart owner _ (SpawnEach OfOutput _ _ _) = refuse (DBadProjection owner "a start has no output to range over")
readStart owner _ (SpawnByArm field _) = refuse (DBadArm owner field)

||| The target every spawn of an edge names: the edge's own `to`.
targetIs : Name -> Name -> Name -> Check ()
targetIs edge to target = when_ (target /= to) (DEdgeSpawnsOther edge target)

armTag : ArmSpawns -> Name
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A spawn's target among the flow's kinds: a task or a child group, never a root (refused as SpawnsRoot), never a
||| name the flow does not declare (UnknownKind). The one resolution of a kind's name to its index.
lookupNode : (s : FlowSigs) -> Name -> Lookup (NodeIx s)
lookupNode s n = case findIndex (\t => t.name == n) s.tasks of
  Just i => Found (TaskIx i)
  Nothing => case findIndex (\g => g.name == n) s.groups of
    Just j => Found (GroupIx j)
    Nothing => Missing

targetOf : (s : FlowSigs) -> (owner : FlowSite) -> Name -> Check (NodeIx s)
targetOf s owner n = case lookupNode s n of
  Found x => Right x
  Missing => if any (\r => r.name == n) s.roots then refuse (SpawnsRoot owner n) else refuse (UnknownKind owner n)

||| A spawn's bindings as its target's input, each field bound once, in the heading's order: a binding of a field the
||| target does not hold, a field bound twice, a field bound by none, each refused at the spawn's site.
bindAll : FlowSite -> (target : Name) -> (fs : List Name) -> List (Bind o e) -> Check (Env fs (Proj o e))
bindAll site t fs bs = do
    each (\b => when_ (not (elem b.field fs)) (BadBind site (BindNoField t b.field))) bs
    go fs
  where
    go : (gs : List Name) -> Check (Env gs (Proj o e))
    go [] = Right EnvNil
    go (g :: rest) = case filter (\b => b.field == g) bs of
      [] => refuse (BadBind site (BindUnbound t g))
      [b] => do env <- go rest; Right (EnvCons g b.value env)
      _ => refuse (BadBind site (BindTwice t g))

||| A start: its context is its group's or root's input alone.
readStart : (s : FlowSigs) -> FlowSite -> Value -> SpawnDesc -> Check (StartSpawn s)
readStart s owner input (SpawnOne target args) = do
  bs <- readBinds False NoElement (MkContext owner (fieldNames input) [] []) args
  t <- targetOf s owner target
  env <- bindAll owner (nodeName s t) (fieldNames (nodeInput s t)) bs
  Right (StartOne t env)
readStart s owner input (SpawnEach OfInput sq target args) = case sequenceElement input sq of
  Missing => refuse (BadProjection owner (NoSequenceField sq))
  Found ValueShape => do
    bs <- readBinds False ValueElement (MkContext owner (fieldNames input) [] []) args
    t <- targetOf s owner target
    env <- bindAll owner (nodeName s t) (fieldNames (nodeInput s t)) bs
    Right (StartEach sq ValueElement t env)
  Found (TupleShape as) => do
    bs <- readBinds False TupleElement (MkContext owner (fieldNames input) [] as) args
    t <- targetOf s owner target
    env <- bindAll owner (nodeName s t) (fieldNames (nodeInput s t)) bs
    Right (StartEach sq TupleElement t env)
readStart _ owner _ (SpawnEach OfOutput _ _ _) = refuse (BadProjection owner StartRangesOutput)
readStart _ owner _ (SpawnByArm field _) = refuse (BadArm owner (ArmNoTaggedField field))


||| The target every spawn of an edge names: the edge's own `to`.
targetIs : Name -> Name -> Name -> Check ()
targetIs edge to target = when_ (target /= to) (EdgeSpawnsOther edge target)

armTag : ArmSpawns fs -> Name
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
armTag (MkArmSpawn t _) = t

mutual
  ||| An edge's spawn, in the context of its source's input and output; each spawn's target is the edge's `to`.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  readEdgeSpawn : (edge : Name) -> (to : Name) -> Value -> Value -> SpawnDesc -> Check EdgeSpawn
  readEdgeSpawn edge to input output (SpawnOne target args) = do
    targetIs edge to target
    bs <- readBinds True NoElement (MkContext edge (fieldNames input) (fieldNames output) []) args
    Right (EdgeOne bs)
  readEdgeSpawn edge to input output (SpawnEach side sq target args) = do
    targetIs edge to target
    let v = case side of { OfInput => input; OfOutput => output }
    case sequenceElement v sq of
      Missing => refuse (DBadProjection edge ("it ranges over no sequence field " ++ sq.text))
      Found ValueShape => do
        bs <- readBinds True ValueElement (MkContext edge (fieldNames input) (fieldNames output) []) args
        Right (EdgeEach side sq ValueElement bs)
      Found (TupleShape as) => do
        bs <- readBinds True TupleElement (MkContext edge (fieldNames input) (fieldNames output) as) args
        Right (EdgeEach side sq TupleElement bs)
  readEdgeSpawn edge to input output (SpawnByArm field arms) = case taggedArms output field of
    Missing => refuse (DBadArm edge field)
    Found declared => do
      as <- readArms edge to input output field declared arms
      distinct "arm" (map armTag (neToList as))
      Right (EdgeByArm field as)

  readEdgeSpawns : Name -> Name -> Value -> Value -> List SpawnDesc -> Check (List EdgeSpawn)
  readEdgeSpawns _ _ _ _ [] = Right []
  readEdgeSpawns e t i o (d :: ds) = do x <- readEdgeSpawn e t i o d; xs <- readEdgeSpawns e t i o ds; Right (x :: xs)

  ||| One arm's spawns, each one spawn of the edge's target whose binds may read the attributes the arm carries.
  readArm1 : Name -> Name -> Value -> Value -> Name -> List Arm -> ArmSpawnsDesc -> Check ArmSpawns
  readArm1 e t i o field declared (MkArmSpawns tag spawns) = case armNamed declared tag of
    Missing => refuse (DBadArm e field)
    Found arm => do
      bss <- readArmOnes e t (MkContext e (fieldNames i) (fieldNames o) (map (.name) arm.attributes)) spawns
      Right (MkArmSpawn tag bss)

  readArmOnes : Name -> Name -> Context True ArmElement -> List SpawnDesc -> Check (List (List (Bind True ArmElement)))
  readArmOnes _ _ _ [] = Right []
  readArmOnes e t ctx (SpawnOne target args :: rest) = do
    targetIs e t target
    bs <- readBinds True ArmElement ctx args
    more <- readArmOnes e t ctx rest
    Right (bs :: more)
  readArmOnes e _ _ (_ :: _) = refuse (DBadProjection e "an arm spawns its edge's target once a spawn")

  readArms : Name -> Name -> Value -> Value -> Name -> List Arm -> NonEmpty ArmSpawnsDesc -> Check (NonEmpty ArmSpawns)
  readArms e t i o f declared (MkNonEmpty a as) = do
    x <- readArm1 e t i o f declared a
    xs <- readArmList e t i o f declared as
    Right (MkNonEmpty x xs)

  readArmList : Name -> Name -> Value -> Value -> Name -> List Arm -> List ArmSpawnsDesc -> Check (List ArmSpawns)
  readArmList _ _ _ _ _ _ [] = Right []
  readArmList e t i o f declared (a :: as) = do
    x <- readArm1 e t i o f declared a
    xs <- readArmList e t i o f declared as
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  readEdgeSpawn : (edge : Name) -> (to : Name) -> (fs : List Name) -> Value -> Value -> SpawnDesc -> Check (EdgeSpawn fs)
  readEdgeSpawn edge to fs input output (SpawnOne target args) = do
    targetIs edge to target
    bs <- readBinds True NoElement (MkContext (SiteEdge edge) (fieldNames input) (fieldNames output) []) args
    env <- bindAll (SiteEdge edge) to fs bs
    Right (EdgeOne env)
  readEdgeSpawn edge to fs input output (SpawnEach side sq target args) = do
    targetIs edge to target
    let v = case side of { OfInput => input; OfOutput => output }
    case sequenceElement v sq of
      Missing => refuse (BadProjection (SiteEdge edge) (NoSequenceField sq))
      Found ValueShape => do
        bs <- readBinds True ValueElement (MkContext (SiteEdge edge) (fieldNames input) (fieldNames output) []) args
        env <- bindAll (SiteEdge edge) to fs bs
        Right (EdgeEach side sq ValueElement env)
      Found (TupleShape as) => do
        bs <- readBinds True TupleElement (MkContext (SiteEdge edge) (fieldNames input) (fieldNames output) as) args
        env <- bindAll (SiteEdge edge) to fs bs
        Right (EdgeEach side sq TupleElement env)
  readEdgeSpawn edge to fs input output (SpawnByArm field arms) = case taggedArms output field of
    Missing => refuse (BadArm (SiteEdge edge) (ArmNoTaggedField field))
    Found declared => do
      as <- readArms edge to fs input output field declared arms
      distinct ItemArm (map armTag (neToList as))
      Right (EdgeByArm field as)

  readEdgeSpawns : Name -> Name -> (fs : List Name) -> Value -> Value -> List SpawnDesc -> Check (List (EdgeSpawn fs))
  readEdgeSpawns _ _ _ _ _ [] = Right []
  readEdgeSpawns e t fs i o (d :: ds) = do x <- readEdgeSpawn e t fs i o d; xs <- readEdgeSpawns e t fs i o ds; Right (x :: xs)

  ||| One arm's spawns, each one spawn of the edge's target whose binds may read the attributes the arm carries.
  readArm1 : Name -> Name -> (fs : List Name) -> Value -> Value -> Name -> List Arm -> ArmSpawnsDesc -> Check (ArmSpawns fs)
  readArm1 e t fs i o field declared (MkArmSpawns tag spawns) = case armNamed declared tag of
    Missing => refuse (BadArm (SiteEdge e) (ArmNoTag field tag))
    Found arm => do
      bss <- readArmOnes e t fs (MkContext (SiteEdge e) (fieldNames i) (fieldNames o) (map (.name) arm.attributes)) spawns
      case bss of
        [] => refuse (BadArm (SiteEdge e) (ArmSpawnsNothing field tag))
        (b :: bs) => Right (MkArmSpawn tag (MkNonEmpty b bs))

  readArmOnes : Name -> Name -> (fs : List Name) -> Context True ArmElement -> List SpawnDesc
             -> Check (List (Env fs (Proj True ArmElement)))
  readArmOnes _ _ _ _ [] = Right []
  readArmOnes e t fs ctx (SpawnOne target args :: rest) = do
    targetIs e t target
    bs <- readBinds True ArmElement ctx args
    env <- bindAll (SiteEdge e) t fs bs
    more <- readArmOnes e t fs ctx rest
    Right (env :: more)
  readArmOnes e _ _ _ (_ :: _) = refuse (BadProjection (SiteEdge e) ArmSpawnsMany)

  readArms : Name -> Name -> (fs : List Name) -> Value -> Value -> Name -> List Arm -> NonEmpty ArmSpawnsDesc -> Check (NonEmpty (ArmSpawns fs))
  readArms e t fs i o f declared (MkNonEmpty a as) = do
    x <- readArm1 e t fs i o f declared a
    xs <- readArmList e t fs i o f declared as
    Right (MkNonEmpty x xs)

  readArmList : Name -> Name -> (fs : List Name) -> Value -> Value -> Name -> List Arm -> List ArmSpawnsDesc -> Check (List (ArmSpawns fs))
  readArmList _ _ _ _ _ _ _ [] = Right []
  readArmList e t fs i o f declared (a :: as) = do
    x <- readArm1 e t fs i o f declared a
    xs <- readArmList e t fs i o f declared as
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
    Right (x :: xs)

  armNamed : List Arm -> Name -> Lookup Arm
  armNamed [] _ = Missing
  armNamed (a :: as) n = if a.tag == n then Found a else armNamed as n


-- Kinds

||| A task's or a finish's uses: each a resource or a pause handle of the flow, each once; its resources in the flow's
||| resource order (one global order).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readUses : FlowDesc -> Name -> List Name -> Check Uses
readUses f owner us = do
  each known us
  distinct "use" us
  Right (MkUses (filter (\r => elem r us) (map (.name) f.resources)) (filter (\h => elem h us) f.pauseHandles))
  where
    known : Name -> Check ()
    known u = when_ (not (elem u (map (.name) f.resources) || elem u f.pauseHandles)) (DUnknownUse owner u)

readDue : Name -> Value -> DueDesc -> Check Due
readDue _ _ DueSpawned = Right AtSpawn
readDue t _ (DueAfter ms) =
  let b = the Bits64 (cast ms.value) in
  case checkBool (1 <= b && b <= longestDelayMillis) of
    IsTrue prf => if ms.value >= 1 then Right (AfterMillis b prf) else refuse (DBadDue t)
    IsFalse _ => refuse (DBadDue t)
readDue t input (DueAt f) = if isFlatTimestamp input f then Right (AtAttribute f) else refuse (DBadDue t)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readUses : FlowDesc -> FlowSite -> List Name -> Check Uses
readUses f owner us = do
  each known us
  distinct ItemUse us
  Right (MkUses (filter (\r => elem r us) (map (.name) f.resources)) (filter (\h => elem h us) f.pauseHandles))
  where
    known : Name -> Check ()
    known u = when_ (not (elem u (map (.name) f.resources) || elem u f.pauseHandles)) (UnknownUse owner u)

readDue : Name -> (input : Value) -> DueDesc -> Check (Due input)
readDue _ _ DueSpawned = Right AtSpawn
readDue t _ (DueAfter ms) =
  if ms.value < 1 then refuse (BadDue t DueNotPositive) else
  -- a safe integer of at least 1 is a Bits64 of at least 1, so only den's longest delay can refuse it here
  let b = the Bits64 (cast ms.value) in
  case checkBool (1 <= b && b <= longestDelayMillis) of
    IsTrue prf => Right (AfterMillis b prf)
    IsFalse _ => refuse (BadDue t DuePastLongestDelay)
readDue t input (DueAt f) = case (isFlatTimestamp input f, findIndex (== f) (fieldNames input)) of
  (True, Just i) => Right (AtAttribute i)
  _ => refuse (BadDue t (DueNotTimestamp f))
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

readTask : FlowDesc -> TaskDesc -> Check TaskKind
readTask f t = do
  let input = readValue t.input
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  rs <- traverseCheck (readRead t.name input) t.reads
  as <- traverseCheck (readAwait t.name input) t.awaits
  us <- readUses f t.name t.uses
  due <- readDue t.name input t.due
  Right (MkTaskKind t.name input (readValue t.output) (readFailure t.error) rs as us
           (readAgain t.retry) (readAgain t.waits) due (readCommit t.commit))
  where
    readRead : Name -> Value -> FlowReadDesc -> Check Read
    readRead owner input r = do
      bs <- readBinds False NoElement (MkContext owner (fieldNames input) [] []) r.bind
      Right (MkRead r.name r.query bs)
    readKey : Name -> Value -> Name -> BindingDesc -> Check KeyBind
    readKey o v rel (MkBinding field (ExprInput i)) =
      if isFlat v i then Right (MkKeyBind field i) else refuse (DBadAwait o rel)
    readKey o _ rel _ = refuse (DBadAwait o rel)
    readAwait : Name -> Value -> AwaitDesc -> Check Await
    readAwait owner input a = do
      ks <- traverseNE (readKey owner input a.relation) a.key
      Right (MkAwaitFact a.relation ks)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  rs <- traverseCheck (readRead (SiteTask t.name) input) t.reads
  as <- traverseCheck (readRow Awaited t.name input) t.awaits
  fs <- traverseCheck (readRow FoundedOn t.name input) t.founded
  distinct ItemFounded (map (.relation) t.founded)
  us <- readUses f (SiteTask t.name) t.uses
  due <- readDue t.name input t.due
  Right (MkTaskKind t.name input (readValue t.output) (readFailure t.error) rs as fs us
           (readAgain t.retry) (readAgain t.waits) due (readCommit t.commit))
  where
    -- a relation parameter bound to the rows of a sequence field: its element is the context's, value or tuple
    readRows : FlowSite -> Value -> Name -> FlowRowsDesc -> Check RowsBind
    readRows owner input r d = case sequenceElement input d.sequence of
      Missing => refuse (RowsOfNoSequence t.name r d.sequence)
      Found ValueShape => do
        bs <- traverseNE (readBind False ValueElement (MkContext owner (fieldNames input) [] [])) d.tuple
        Right (MkRowsBind d.param d.sequence ValueElement bs)
      Found (TupleShape as) => do
        bs <- traverseNE (readBind False TupleElement (MkContext owner (fieldNames input) [] as)) d.tuple
        Right (MkRowsBind d.param d.sequence TupleElement bs)
    readRead : FlowSite -> Value -> FlowReadDesc -> Check Read
    readRead owner input r = do
      bs <- readBinds False NoElement (MkContext owner (fieldNames input) [] []) r.bind
      distinct ItemRowsParam (map (.param) r.rows)
      rs <- traverseCheck (readRows owner input r.name) r.rows
      Right (MkRead r.name r.query bs rs)
    readKey : KeyedUse -> Name -> Value -> Name -> BindingDesc -> Check KeyBind
    readKey u o v rel (MkBinding field (ExprInput i)) =
      if isFlat v i then Right (MkKeyBind field i) else refuse (BadKeyedRow o u rel)
    readKey u o _ rel _ = refuse (BadKeyedRow o u rel)
    readRow : KeyedUse -> Name -> Value -> KeyedRowDesc -> Check RowAt
    readRow u owner input a = do
      ks <- traverseNE (readKey u owner input a.relation) a.key
      distinct ItemField (map (.keyField) (neToList ks))
      Right (MkRowAt a.relation ks)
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

||| The task kind a group's or root's finish runs as, `<n>Finish`.
finishKindOf : Name -> Check Name
finishKindOf n = case mkName (n.text ++ "Finish") of
  IsName k => Right k
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  EmptyName => refuse (DBadName "finish" n)

readFinish : FlowDesc -> Name -> FinishDesc -> Check Finish
readFinish f owner d = do
  k <- finishKindOf owner
  us <- readUses f owner d.uses
  Right (MkFinishKind k d.reads (readValue d.output) (readFailure d.error) us
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  EmptyName => refuse (BadName ItemFinish n)

readFinish : FlowDesc -> Name -> FlowSite -> FinishDesc -> Check Finish
readFinish f owner site d = do
  k <- finishKindOf owner
  us <- readUses f site d.uses
  Right (MkFinishKind k (readValue d.output) (readFailure d.error) us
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
           (readAgain d.retry) (readAgain d.waits) (readCommit d.commit))

readGroup : FlowDesc -> TaskGroupDesc -> Check GroupKind
readGroup f g = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let input = readValue g.input
  start <- traverseCheck (readStart g.name input) g.start
  fin <- readFinish f g.name g.finish
  Right (MkGroupKind g.name input start fin)

||| A cron field's bitmask, refused when empty or holding a value outside the field's valid bits.
readCronField : Name -> String -> (valid : Bits64) -> CronFieldDesc -> Check (CronField valid)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fin <- readFinish f g.name (SiteGroupFinish g.name) g.finish
  Right (MkGroupKind g.name (readValue g.input) fin)

||| A cron field's bitmask, refused when empty or holding a value outside the field's valid bits.
readCronField : Name -> ScheduleField -> (valid : Bits64) -> CronFieldDesc -> Check (CronField valid)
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
readCronField r what valid d =
  let values : List Integer
      values = case d of { CronEvery => []; CronAt vs => map (.value) (neToList vs) }
      inRange = all (\v => 0 <= v && v < 64) values
      bit : Integer -> Bits64
      bit v = prim__shl_Bits64 1 (cast v)
      mask : Bits64
      mask = case d of
        CronEvery => valid
        CronAt _ => foldl (\m, v => prim__or_Bits64 m (bit v)) 0 values
  in case checkBool (mask /= 0 && (mask `prim__and_Bits64` valid) == mask) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
       IsTrue prf => if inRange then Right (MkCronField mask prf) else refuse (DBadCron r what)
       IsFalse _ => refuse (DBadCron r what)
=======
       IsTrue prf => if inRange then Right (MkCronField mask prf) else refuse (BadCron r what)
       IsFalse _ => refuse (BadCron r what)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
       IsTrue prf => if inRange then Right (MkCronField mask prf) else refuse (BadCron r what)
       IsFalse _ => refuse (BadCron r what)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
       IsTrue prf => if inRange then Right (MkCronField mask prf) else refuse (BadCron r what)
       IsFalse _ => refuse (BadCron r what)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
       IsTrue prf => if inRange then Right (MkCronField mask prf) else refuse (BadCron r what)
       IsFalse _ => refuse (BadCron r what)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A whole hour of a day, 0 to 24, as the window's bounds.
hourOf : SafeInt -> Lookup Bits32
hourOf h = if 0 <= h.value && h.value <= 24 then Found (cast h.value) else Missing

readRoot : FlowDesc -> RootDesc -> Check RootKind
readRoot f d = do
  let n = d.name
  let input = readValue d.input
  entry <- readEntry n d.trigger d.source
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  start <- traverseCheck (readStart n input) d.start
  fin <- readFinish f n d.finish
  excl <- readExclusive n input entry d.exclusive
  win <- readWindow n d.window
  Right (MkRootKind n entry input start fin excl win (readPrecondition d.precondition))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fin <- readFinish f n (SiteRootFinish n) d.finish
  excl <- readExclusive n input entry d.exclusive
  win <- readWindow n d.window
  Right (MkRootKind n entry input fin excl win (readPrecondition d.precondition))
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
  where
    isText : AttributeType -> Bool
    isText (Typed (TypeText _ _)) = True
    isText _ = False
    readSource : RootSourceDesc -> Source
    readSource RootGiven = Given
    readSource (RootDerived key q) = Derived (neMap readAttribute key) q
    ||| A scheduled root's source is derived from the schedule's key, `at` (a timestamp) and `member` (a text); a
    ||| commanded root's is given or derived from any key.
    readEntry : Name -> TriggerDesc -> RootSourceDesc -> Check Entry
    readEntry r (TriggerSchedule c members) (RootDerived (MkNonEmpty a [b]) q) = do
      when_ (not (a.name.text == "at" && isTimestamp (readType a.type)
                  && b.name.text == "member" && isText (readType b.type)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            (DScheduleNotDerived r)
      mi <- readCronField r "minute" minuteBits c.minute
      ho <- readCronField r "hour" hourBits c.hour
      dm <- readCronField r "dayOfMonth" dayOfMonthBits c.dayOfMonth
      mo <- readCronField r "month" monthBits c.month
      dw <- readCronField r "dayOfWeek" dayOfWeekBits c.dayOfWeek
      when_ (not (all (\m => all alnum (unpack m.text)) (neToList members))) (DBadCron r "members")
      distinct "schedule member" (neToList members)
      Right (Scheduled (MkSchedule (MkCronMasks mi ho dm mo dw) members) q)
    readEntry r (TriggerSchedule _ _) _ = refuse (DScheduleNotDerived r)
    readEntry _ TriggerOperator s = Right (Commanded ByOperator (readSource s))
    readEntry _ TriggerApp s = Right (Commanded ByApp (readSource s))
    keyFields : Value -> Entry -> List Name
    keyFields v (Commanded _ Given) = fieldNames v
    keyFields _ (Commanded _ (Derived key _)) = map (.name) (neToList key)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            (ScheduleNotDerived r)
      mi <- readCronField r CronMinute minuteBits c.minute
      ho <- readCronField r CronHour hourBits c.hour
      dm <- readCronField r CronDayOfMonth dayOfMonthBits c.dayOfMonth
      mo <- readCronField r CronMonth monthBits c.month
      dw <- readCronField r CronDayOfWeek dayOfWeekBits c.dayOfWeek
      case findFirst (\m => not (all alnum (unpack m.text))) (neToList members) of
        Found m => refuse (BadScheduleMember r m)
        Missing => Right ()
      distinct ItemScheduleMember (neToList members)
      Right (Scheduled (MkSchedule (MkCronMasks mi ho dm mo dw) members) q)
    readEntry r (TriggerSchedule _ _) _ = refuse (ScheduleNotDerived r)
    readEntry _ TriggerCommanded s = Right (Commanded (readSource s))
    keyFields : Value -> Entry -> List Name
    keyFields v (Commanded Given) = fieldNames v
    keyFields _ (Commanded (Derived key _)) = map (.name) (neToList key)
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
    keyFields _ (Scheduled _ _) = [word "at", word "member"]
    readExclusive : Name -> Value -> Entry -> ExclusiveDesc -> Check Exclusivity
    readExclusive _ _ _ Shared = Right NotExclusive
    readExclusive r v e (Exclusive key contended) = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      p <- readProj False NoElement (MkContext r (keyFields v e) [] []) key
=======
      p <- readProj False NoElement (MkContext (SiteRootExclusive r) (keyFields v e) [] []) key
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      p <- readProj False NoElement (MkContext (SiteRootExclusive r) (keyFields v e) [] []) key
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      p <- readProj False NoElement (MkContext (SiteRootExclusive r) (keyFields v e) [] []) key
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      p <- readProj False NoElement (MkContext (SiteRootExclusive r) (keyFields v e) [] []) key
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Right (ExclusiveBy p contended)
    readWindow : Name -> WindowDesc -> Check Window
    readWindow _ WindowAlways = Right Always
    readWindow r (WindowUtcHours o c) = case (hourOf o, hourOf c) of
      (Found ob, Found cb) => case checkBool (ob < cb && cb <= 24 && not (ob == 0 && cb == 24)) of
        IsTrue prf => Right (UtcHours ob cb prf)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        IsFalse _ => refuse (DBadWindow r)
      _ => refuse (DBadWindow r)
=======
        IsFalse _ => refuse (BadWindow r (if ob == 0 && cb == 24 then WindowWholeDay else WindowEmpty))
      _ => refuse (BadWindow r WindowHourOutsideDay)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        IsFalse _ => refuse (BadWindow r (if ob == 0 && cb == 24 then WindowWholeDay else WindowEmpty))
      _ => refuse (BadWindow r WindowHourOutsideDay)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        IsFalse _ => refuse (BadWindow r (if ob == 0 && cb == 24 then WindowWholeDay else WindowEmpty))
      _ => refuse (BadWindow r WindowHourOutsideDay)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        IsFalse _ => refuse (BadWindow r (if ob == 0 && cb == 24 then WindowWholeDay else WindowEmpty))
      _ => refuse (BadWindow r WindowHourOutsideDay)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    readPrecondition : PreconditionDesc -> Precondition
    readPrecondition PreconditionNone = Unconditional
    readPrecondition (PreconditionIdle fs) = Idle fs

readResource : FlowResourceDesc -> Check ResourceSeats
readResource d =
  let b = the Bits32 (cast d.seats.value) in
  case checkBool (1 <= b) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    IsTrue prf => if d.seats.value <= 4294967295 then Right (MkResourceSeats d.name b prf) else refuse (DNoSeats d.name)
    IsFalse _ => refuse (DNoSeats d.name)

readEdge : List TaskKind -> List GroupKind -> EdgeDesc -> Check Edge
readEdge tasks groups e =
  case nodeIn tasks groups e.from of
    Missing => refuse (DUnknownKind e.name e.from)
    Found node => case e.spawns of
      [] => refuse (DDeadEdge e.name)
      (d :: ds) => do
        x <- readEdgeSpawn e.name e.to (nodeInput node) (nodeOutput node) d
        xs <- readEdgeSpawns e.name e.to (nodeInput node) (nodeOutput node) ds
        Right (MkEdgeKind e.name e.from e.to (MkNonEmpty x xs))

-- The flow's own checks, over what was read -------------------------------------------------------------------------

startTarget : StartSpawn -> Name
startTarget (StartOne t _) = t
startTarget (StartEach _ _ t _) = t

startTargets : List StartSpawn -> List Name
startTargets = map startTarget

taskNames : List TaskKind -> List Name
taskNames = map (.name)

groupNames : List GroupKind -> List Name
groupNames = map (.name)

rootNames : List RootKind -> List Name
rootNames = map (.name)

||| The vertices reachable in `g` from `from`: a worklist over a set, each vertex taken once, O((V + E) log V). The
||| fuel is the edge count plus the start, which bounds how many vertices the worklist can ever hold.
reachable : Graph String -> List String -> TotalMap String ()
reachable g from = go (length from + edgeCount g) from emptyMap
  where
    next : String -> List String
    next v = case lookupSuccessors v g of
      Found vs => vs
      Missing => []
    go : Nat -> List String -> TotalMap String () -> TotalMap String ()
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    IsTrue prf => if d.seats.value <= 4294967295 then Right (MkResourceSeats d.name b prf) else refuse (NoSeats d.name)
    IsFalse _ => refuse (NoSeats d.name)

||| The kinds a finish reads the endings of: each a task or child group of the flow (a root, or a name the flow does
||| not declare, is no kind a group holds: FinishReadsAlien).
readEndings : (s : FlowSigs) -> Name -> List Name -> Check (List (NodeIx s))
readEndings s owner = traverseCheck (\k => case lookupNode s k of
  Found x => Right x
  Missing => refuse (FinishReadsAlien owner k))

||| An edge, with the node it leaves: its source a task or child group of the flow, its target likewise.
readEdge : (s : FlowSigs) -> EdgeDesc -> Check (NodeIx s, Edge s)
readEdge s e =
  case lookupNode s e.from of
    Missing => refuse (UnknownKind (SiteEdge e.name) e.from)
    Found from => case e.spawns of
      [] => refuse (DeadEdge e.name)
      (d :: ds) => do
        to <- targetOf s (SiteEdge e.name) e.to
        x <- readEdgeSpawn e.name e.to (fieldNames (nodeInput s to)) (nodeInput s from) (nodeOutput s from) d
        xs <- readEdgeSpawns e.name e.to (fieldNames (nodeInput s to)) (nodeInput s from) (nodeOutput s from) ds
        Right (from, MkEdgeKind e.name to (MkNonEmpty x xs))

||| Each node's edges, in declaration order.
bySource : {s : FlowSigs} -> List (NodeIx s, Edge s) -> (Vect s.nTasks (List (Edge s)), Vect s.nGroups (List (Edge s)))
bySource = foldr add (replicate s.nTasks [], replicate s.nGroups [])
  where
    add : (NodeIx s, Edge s) -> (Vect s.nTasks (List (Edge s)), Vect s.nGroups (List (Edge s)))
       -> (Vect s.nTasks (List (Edge s)), Vect s.nGroups (List (Edge s)))
    add (TaskIx i, e) (ts, gs) = (updateAt i (e ::) ts, gs)
    add (GroupIx j, e) (ts, gs) = (ts, updateAt j (e ::) gs)

-- The flow's own checks, over what was read -------------------------------------------------------------------------

startTarget : StartSpawn s -> NodeIx s
startTarget (StartOne t _) = t
startTarget (StartEach _ _ t _) = t

||| A vertex of the flow's graph: a node, or a root (which only a trigger starts).
data Vertex = VNode Nat | VRoot Nat

vertexCode : Vertex -> Nat
vertexCode (VNode n) = 2 * n
vertexCode (VRoot n) = S (2 * n)

Eq Vertex where
  a == b = vertexCode a == vertexCode b

Ord Vertex where
  compare a b = compare (vertexCode a) (vertexCode b)

nodeVertex : {s : FlowSigs} -> NodeIx s -> Vertex
nodeVertex (TaskIx i) = VNode (finToNat i)
nodeVertex (GroupIx j) = VNode (s.nTasks + finToNat j)

nodes : (s : FlowSigs) -> List (NodeIx s)
nodes s = toList (map TaskIx (indices s.nTasks)) ++ toList (map GroupIx (indices s.nGroups))

||| The vertices reachable in `g` from `from`: a worklist over a set, each vertex taken once, O((V + E) log V). The
||| fuel is the edge count plus the start, which bounds how many vertices the worklist can ever hold.
reachable : Graph Vertex -> List Vertex -> TotalMap Vertex ()
reachable g from = go (length from + edgeCount g) from emptyMap
  where
    next : Vertex -> List Vertex
    next v = case lookupSuccessors v g of
      Found vs => vs
      Missing => []
    go : Nat -> List Vertex -> TotalMap Vertex () -> TotalMap Vertex ()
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
    go Z _ seen = seen
    go _ [] seen = seen
    go (S k) (v :: rest) seen =
      if memberMap v seen then go (S k) rest seen
      else go k (next v ++ rest) (insertMap v () seen)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Every spawn target is a declared task or group (never a root), and every task and group is reachable from a root:
||| through a start (a root's, or a reachable group's) or an edge from a reachable node. A kind no root reaches has no
||| owning group, however many edges name it.
checkOwnership : List TaskKind -> List GroupKind -> List RootKind -> List Edge -> Check ()
checkOwnership tasks groups roots edges = do
  each (\e => targetsDeclared e.name [e.to]) edges
  each (\g => targetsDeclared g.name (startTargets g.start)) groups
  each (\r => targetsDeclared r.name (startTargets r.start)) roots
  let reached = reachable graph (map (\r => r.name.text) roots)
  each (\k => when_ (not (memberMap k.text reached)) (DUnowned k)) nodes
  where
    nodes : List Name
    nodes = taskNames tasks ++ groupNames groups
    graph : Graph String
    graph = graphFromEdges (map (.text) nodes ++ map (\r => r.name.text) roots)
              (concatMap (\r => map (\k => (r.name.text, k.text)) (startTargets r.start)) roots
               ++ concatMap (\g => map (\k => (g.name.text, k.text)) (startTargets g.start)) groups
               ++ map (\e => (e.from.text, e.to.text)) edges)
    targetsDeclared : Name -> List Name -> Check ()
    targetsDeclared w = each (\k =>
      if elem k (rootNames roots) then refuse (DSpawnsRoot w k)
      else when_ (not (elem k nodes)) (DUnknownKind w k))

||| The kinds a group holds: what its start spawns, and what edges from those spawn, transitively, in the same group
||| (an edge from a child group spawns in the group holding it). A fixpoint over the flow's finite set of node names:
||| each round adds at least one name or stops, so the rounds are bounded by the number of nodes, which `fuel` counts.
membersOf : List Edge -> List Name -> List Name -> List Name
membersOf edges nodes start = grow (length nodes) (nub start)
  where
    widen : List Name -> List Name
    widen found = nub (found ++ concatMap (\e => if elem e.from found then [e.to] else []) edges)
    grow : Nat -> List Name -> List Name
    grow Z found = found
    grow (S k) found = let next = widen found in
      if length next == length found then found else grow k next

checkFinishes : List TaskKind -> List GroupKind -> List RootKind -> List Edge -> Check ()
checkFinishes tasks groups roots edges = do
  each (\g => readsHeld g.name (startTargets g.start) g.finish) groups
  each (\r => readsHeld r.name (startTargets r.start) r.finish) roots
  where
    nodes : List Name
    nodes = taskNames tasks ++ groupNames groups
    readsHeld : Name -> List Name -> Finish -> Check ()
    readsHeld g start fin =
      let held = membersOf edges nodes start in
      each (\k => when_ (not (elem k held)) (DFinishReadsAlien g k)) fin.endings
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every task and group is reachable from a root: through a start (a root's, or a reachable group's) or an edge from a
||| reachable node. A kind no root reaches has no owning group, however many edges name it.
checkOwnership : Flow -> Check ()
checkOwnership f =
  let roots = toList (indices (S f.sigs.nExtraRoots))
      graph = graphFromEdges (map nodeVertex (nodes f.sigs) ++ map (VRoot . finToNat) roots)
                (concatMap (\i => map (\t => (VRoot (finToNat i), nodeVertex (startTarget t))) (index i f.rootGraphs).start) roots
                 ++ concatMap (\j => map (\t => (nodeVertex (GroupIx j), nodeVertex (startTarget t))) (index j f.groupGraphs).start)
                      (toList (indices f.sigs.nGroups))
                 ++ map (\(from, e) => (nodeVertex from, nodeVertex e.to)) (allEdges f))
      reached = reachable graph (map (VRoot . finToNat) roots) in
  each (\n => when_ (not (memberMap (nodeVertex n) reached)) (Unowned (nodeName f.sigs n))) (nodes f.sigs)

||| The kinds a group holds: what its start spawns, and what edges from those spawn, transitively, in the same group
||| (an edge from a child group spawns in the group holding it). A fixpoint over the flow's finite set of nodes: each
||| round adds at least one node or stops, so the rounds are bounded by the number of nodes, which `fuel` counts.
membersOf : (f : Flow) -> List (NodeIx f.sigs) -> TotalMap Vertex ()
membersOf f start = grow (length (nodes f.sigs)) (mapFromList (map (\n => (nodeVertex n, ())) start))
  where
    widen : TotalMap Vertex () -> TotalMap Vertex ()
    widen found = foldl (\m, (from, e) => if memberMap (nodeVertex from) found then insertMap (nodeVertex e.to) () m else m)
                        found (allEdges f)
    grow : Nat -> TotalMap Vertex () -> TotalMap Vertex ()
    grow Z found = found
    grow (S k) found = let next = widen found in
      if mapSize next == mapSize found then found else grow k next

||| Every kind a finish reads the endings of is one its group holds.
checkFinishes : Flow -> Check ()
checkFinishes f = do
  each (\j => let g = index j f.groupGraphs in readsHeld (index j f.sigs.groups).name g.start g.endings) (toList (indices f.sigs.nGroups))
  each (\i => let r = index i f.rootGraphs in readsHeld (index i f.sigs.roots).name r.start r.endings) (toList (indices (S f.sigs.nExtraRoots)))
  where
    readsHeld : Name -> List (StartSpawn f.sigs) -> List (NodeIx f.sigs) -> Check ()
    readsHeld g start endings =
      let held = membersOf f (map startTarget start) in
      each (\k => when_ (not (memberMap (nodeVertex k) held)) (FinishReadsAlien g (nodeName f.sigs k))) endings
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

||| Names: kinds, edges, resources, pause handles and tags PascalCase; fields and reads camelCase; each declared once.
checkNames : Flow -> Check ()
checkNames f = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  named True "flow" f.stem
  each (named True "task") (taskNames f.tasks)
  each (named True "group") (groupNames f.groups)
  each (named True "root") (rootNames (neToList f.roots))
  each (named True "edge") (map (.name) f.edges)
  each (named True "resource") (map (.name) f.resources)
  each (named True "pause handle") f.pauseHandles
  -- a finish runs as the task kind `<Join>Finish`, a handle of the flow's enumerated type of kinds
  each (named True "finish") finishes
  distinct "kind" (taskNames f.tasks ++ groupNames f.groups ++ rootNames (neToList f.roots) ++ finishes)
  distinct "edge" (map (.name) f.edges)
  -- each pause target (a resource, a pause handle, a root) one name: an operator pauses it by that name
  distinct "pause target" (map (.name) f.resources ++ f.pauseHandles ++ rootNames (neToList f.roots))
  each (\t => do valueNames t.input; valueNames t.output; failureNames t.failure
                 each (named False "read") (map (.name) t.reads)
                 distinct "read" (map (.name) t.reads)) f.tasks
  each (\g => do valueNames g.input; finishNames g.finish) f.groups
  each (\r => do valueNames r.input; finishNames r.finish; entryNames r.entry) (neToList f.roots)
  where
    finishes : List Name
    finishes = map (\g => g.finish.kind) f.groups ++ map (\r => r.finish.kind) (neToList f.roots)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  named True ItemFlow f.stem
  each (named True ItemTask) taskNames
  each (named True ItemGroup) groupNames
  each (named True ItemRoot) rootNames
  each (named True ItemEdge) (map (\(_, e) => e.name) (allEdges f))
  each (named True ItemResource) (map (.name) f.resources)
  each (named True ItemPauseHandle) f.pauseHandles
  -- a finish runs as the task kind `<Join>Finish`, a handle of the flow's enumerated type of kinds
  each (named True ItemFinish) finishes
  distinct ItemKind (taskNames ++ groupNames ++ rootNames ++ finishes)
  distinct ItemEdge (map (\(_, e) => e.name) (allEdges f))
  -- each pause target (a resource, a pause handle, a root) one name: an operator pauses it by that name
  distinct ItemPauseTarget (map (.name) f.resources ++ f.pauseHandles ++ rootNames)
  each (\t => do valueNames t.input; valueNames t.output; failureNames t.failure
                 each (named False ItemRead) (map (.name) t.reads)
                 distinct ItemRead (map (.name) t.reads)) (toList f.sigs.tasks)
  each (\g => do valueNames g.input; finishNames g.finish) (toList f.sigs.groups)
  each (\r => do valueNames r.input; finishNames r.finish; entryNames r.entry) (toList f.sigs.roots)
  where
    taskNames : List Name
    taskNames = map (.name) (toList f.sigs.tasks)
    groupNames : List Name
    groupNames = map (.name) (toList f.sigs.groups)
    rootNames : List Name
    rootNames = map (.name) (toList f.sigs.roots)
    finishes : List Name
    finishes = map (\g => g.finish.kind) (toList f.sigs.groups) ++ map (\r => r.finish.kind) (toList f.sigs.roots)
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
    ||| A literal union's handles: each once, each within a PostgreSQL name's 63 bytes (an enumerated type's value).
    handlesOk : AttributeType -> Check ()
    handlesOk (Typed _) = Right ()
    handlesOk (Handles hs) = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      distinct "handle" (neToList hs)
      each (\h => when_ (utf8Length h.text > nameBytes) (DBadName "handle" h)) (neToList hs)
    attrNames : List PayloadAttribute -> Check ()
    attrNames as = do
      each (named False "field") (map (.name) as)
      distinct "field" (map (.name) as)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      distinct ItemHandle (neToList hs)
      each (\h => when_ (utf8Length h.text > nameBytes) (BadName ItemHandle h)) (neToList hs)
    attrNames : List PayloadAttribute -> Check ()
    attrNames as = do
      each (named False ItemField) (map (.name) as)
      distinct ItemField (map (.name) as)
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
      each (\a => handlesOk a.type) as
    payloadNames : Payload -> Check ()
    payloadNames (Flat a) = handlesOk a.type
    payloadNames (Sequence _ (SeqValue t)) = handlesOk t
    payloadNames (Sequence _ (SeqTuple as)) = attrNames (neToList as)
    payloadNames (Tagged _ arms) = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      each (named True "tag") (map (.tag) (neToList arms))
      distinct "tag" (map (.tag) (neToList arms))
      each (\a => attrNames a.attributes) (neToList arms)
    valueNames : Value -> Check ()
    valueNames v = do
      each (named False "field") (map fieldNameOf v.fields)
      distinct "field" (map fieldNameOf v.fields)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      each (named True ItemTag) (map (.tag) (neToList arms))
      distinct ItemTag (map (.tag) (neToList arms))
      each (\a => attrNames a.attributes) (neToList arms)
    valueNames : Value -> Check ()
    valueNames v = do
      each (named False ItemField) (map fieldNameOf v.fields)
      distinct ItemField (map fieldNameOf v.fields)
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
      each payloadNames v.fields
      where
        fieldNameOf : Payload -> Name
        fieldNameOf (Flat a) = a.name
        fieldNameOf (Sequence n _) = n
        fieldNameOf (Tagged n _) = n
    entryNames : Entry -> Check ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    entryNames (Commanded _ (Derived key _)) = attrNames (neToList key)
=======
    entryNames (Commanded (Derived key _)) = attrNames (neToList key)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    entryNames (Commanded (Derived key _)) = attrNames (neToList key)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    entryNames (Commanded (Derived key _)) = attrNames (neToList key)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    entryNames (Commanded (Derived key _)) = attrNames (neToList key)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    entryNames _ = Right ()
    failureNames : Failure -> Check ()
    failureNames NeverFails = Right ()
    failureNames (FailsWith v) = valueNames v
    finishNames : Finish -> Check ()
    finishNames fin = do valueNames fin.output; failureNames fin.failure

||| No group starts itself through its own start, directly or through the groups it starts (each group a call
||| admits opens its start's children in the same call, so a cycle would never end): the graph of groups by their
||| starts has a topological order, O((V + E) log V).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checkStartsAcyclic : List GroupKind -> Check ()
checkStartsAcyclic groups = case topoSort graph of
    Ordered _ => Right ()
    Cyclic (MkNonEmpty g _) => refuse (DStartsItself g)
  where
    names : List String
    names = map (\g => g.name.text) groups
    graph : Graph String
    graph = graphFromEdges names
              (concatMap (\g => map (\k => (g.name.text, k.text))
                                    (filter (\k => elem k.text names) (startTargets g.start))) groups)

||| Reads and checks one flow of the description.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkStartsAcyclic : Flow -> Check ()
checkStartsAcyclic f = case topoSort graph of
    Ordered _ => Right ()
    Cyclic (MkNonEmpty g _) => refuse (StartsItself (index g f.sigs.groups).name)
  where
    groups : List (Fin f.sigs.nGroups)
    groups = toList (indices f.sigs.nGroups)
    childGroups : List (StartSpawn f.sigs) -> List (Fin f.sigs.nGroups)
    childGroups ss = concatMap (\t => case startTarget t of { GroupIx j => [j]; TaskIx _ => [] }) ss
    graph : Graph (Fin f.sigs.nGroups)
    graph = graphFromEdges groups (concatMap (\j => map (j,) (childGroups (index j f.groupGraphs).start)) groups)

traverseV : (a -> Check b) -> Vect n a -> Check (Vect n b)
traverseV _ [] = Right []
traverseV f (x :: xs) = do y <- f x; ys <- traverseV f xs; Right (y :: ys)

||| A flow's graph over its signatures: each group's and each root's start and endings, then its edges, by source.
assemble : FlowDesc -> (s : FlowSigs) -> Vect s.nGroups TaskGroupDesc -> Vect (S s.nExtraRoots) RootDesc -> Check Flow
assemble d s gds rds = do
  groupParts <- traverseV (\g => do
      start <- traverseCheck (readStart s (SiteGroupStart g.name) (readValue g.input)) g.start
      endings <- readEndings s g.name g.finish.reads
      Right (start, endings)) gds
  rootGraphs <- traverseV (\r => do
      start <- traverseCheck (readStart s (SiteRootStart r.name) (readValue r.input)) r.start
      endings <- readEndings s r.name r.finish.reads
      Right (MkRootGraph start endings)) rds
  edges <- traverseCheck (readEdge s) d.edges
  pools <- traverseCheck readResource d.resources
  let (taskEdges, groupEdges) = bySource edges
  Right (MkDenFlow d.name d.writer s taskEdges
           (zipWith (\(st, en), es => MkGroupGraph st en es) groupParts groupEdges) rootGraphs pools d.pauseHandles)

||| Reads and checks one flow of the description: its kinds' signatures, then its graph over them.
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
checkFlow : (at : JsonPath) -> FlowDesc -> Outcome CheckedFlow
checkFlow at d = case go of
    Left r => Refused (MkNonEmpty (denRefusal at d.name r) [])
    Right f => Done (MkCheckedFlow f MkFlowChecked)
  where
    go : Check Flow
    go = do
      tasks <- traverseCheck (readTask d) d.tasks
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      groups <- traverseCheck (readGroup d) d.groups
      roots <- traverseCheck (readRoot d) d.roots
      -- kind names distinct before any edge resolves a node by name (Den.Flow.nodeIn's precondition)
      distinct "kind" (taskNames tasks ++ groupNames groups ++ rootNames roots)
      edges <- traverseCheck (readEdge tasks groups) d.edges
      rs <- case roots of
        [] => refuse (DNoRoot d.name)
        (r :: rest) => Right (MkNonEmpty r rest)
      pools <- traverseCheck readResource d.resources
      let f = MkDenFlow d.name d.writer tasks groups rs edges pools d.pauseHandles
      checkNames f
      checkOwnership tasks groups roots edges
      checkFinishes tasks groups roots edges
      checkStartsAcyclic groups
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      groups <- traverseCheck (\g => do k <- readGroup d g; Right (k, g)) d.groups
      roots <- traverseCheck (\r => do k <- readRoot d r; Right (k, r)) d.roots
      -- kind names distinct before any spawn resolves a kind by name (lookupNode's precondition)
      distinct ItemKind (map (.name) tasks ++ map (.name . fst) groups ++ map (.name . fst) roots)
      f <- case roots of
        [] => refuse NoRoot
        (r :: rest) =>
          let gv = fromList groups
              rv = fromList (r :: rest) in
          assemble d (MkFlowSigs (length tasks) (length groups) (length rest) (fromList tasks) (map fst gv) (map fst rv))
            (map snd gv) (map snd rv)
      checkNames f
      checkOwnership f
      checkFinishes f
      checkStartsAcyclic f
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
      Right f

-- An installation's flows ----------------------------------------------------------------------------------------

||| A stem as PostgreSQL compares an unquoted identifier: ASCII letters in lower case.
caseless : Name -> String
caseless n = pack (map toLower (unpack n.text))

||| Two flows whose stems meet: one stem, lower-cased, a prefix of the other's, so `<P><Word>` of one could spell a name
||| of the other. Sorted, a prefix of any later stem is a prefix of the next one, so adjacent pairs decide it:
||| O(F log F).
firstMeeting : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name)
firstMeeting fs = case sortBy (\a, b => compare (caseless (snd a).stem) (caseless (snd b).stem)) fs of
    [] => Missing
    (x :: rest) => adjacent (snd x) rest
  where
    adjacent : Flow -> List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name)
    adjacent _ [] = Missing
    adjacent x ((at, y) :: rest) =
      if isPrefixOf (unpack (caseless x.stem)) (unpack (caseless y.stem)) then Found (at, x.stem, y.stem)
      else adjacent y rest

||| Each precondition of a flow's roots: the root that states it and the flow it names.
idleOf : Flow -> List (Name, Name)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
idleOf f = concatMap rootIdle (neToList f.roots)
=======
idleOf f = concatMap rootIdle (toList f.sigs.roots)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
idleOf f = concatMap rootIdle (toList f.sigs.roots)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
idleOf f = concatMap rootIdle (toList f.sigs.roots)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
idleOf f = concatMap rootIdle (toList f.sigs.roots)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    rootIdle : RootKind -> List (Name, Name)
    rootIdle r = case r.precondition of
      Unconditional => []
      Idle fs => map (\g => (r.name, g)) (neToList fs)

||| A precondition naming a flow absent from the installation or its own flow, or a cycle of preconditions (the graph
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| of flows by the flows their roots name has no topological order): O((F + P) log F).
badPrecondition : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, Name)
=======
||| of flows by the flows their roots name has no topological order): O((F + P) log F). Each is the flow's path and
||| stem, the root stating the precondition, and its fault.
badPrecondition : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| of flows by the flows their roots name has no topological order): O((F + P) log F). Each is the flow's path and
||| stem, the root stating the precondition, and its fault.
badPrecondition : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| of flows by the flows their roots name has no topological order): O((F + P) log F). Each is the flow's path and
||| stem, the root stating the precondition, and its fault.
badPrecondition : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| of flows by the flows their roots name has no topological order): O((F + P) log F). Each is the flow's path and
||| stem, the root stating the precondition, and its fault.
badPrecondition : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
badPrecondition fs = case direct fs of
    Found x => Found x
    Missing => case topoSort graph of
      Ordered _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      Cyclic (MkNonEmpty v _) => cycleAt v fs
  where
    stems : TotalMap String ()
    stems = mapFromList (map (\(_, f) => (f.stem.text, ())) fs)
    direct : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, Name)
    direct [] = Missing
    direct ((at, f) :: rest) =
      case filter (\(_, g) => not (memberMap g.text stems) || g == f.stem) (idleOf f) of
        ((r, g) :: _) => Found (at, f.stem, r, g)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Cyclic (MkNonEmpty v rest) => cycleAt v (case rest of { [] => v; (w :: _) => w }) fs
  where
    stems : TotalMap String ()
    stems = mapFromList (map (\(_, f) => (f.stem.text, ())) fs)
    fault : Flow -> Name -> PreconditionFault
    fault f g = if g == f.stem then PreconditionOwnFlow else PreconditionUnknownFlow g
    direct : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
    direct [] = Missing
    direct ((at, f) :: rest) =
      case filter (\(_, g) => not (memberMap g.text stems) || g == f.stem) (idleOf f) of
        ((r, g) :: _) => Found (at, f.stem, r, fault f g)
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
        [] => direct rest
    graph : Graph String
    graph = graphFromEdges (map (\(_, f) => f.stem.text) fs)
              (concatMap (\(_, f) => map (\(_, g) => (f.stem.text, g.text)) (idleOf f)) fs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ||| The flow on the cycle, and its first precondition into the cycle's next flow.
    cycleAt : String -> List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, Name)
    cycleAt _ [] = Missing
    cycleAt v ((at, f) :: rest) =
      if f.stem.text == v then case idleOf f of
           ((r, g) :: _) => Found (at, f.stem, r, g)
           [] => cycleAt v rest
      else cycleAt v rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ||| The cycle's flow `v` and its precondition naming the cycle's next flow, `next`.
    cycleAt : String -> String -> List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
    cycleAt _ _ [] = Missing
    cycleAt v next ((at, f) :: rest) =
      if f.stem.text == v then case filter (\(_, g) => g.text == next) (idleOf f) of
           ((r, g) :: _) => Found (at, f.stem, r, PreconditionCycle g)
           [] => cycleAt v next rest
      else cycleAt v next rest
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

||| Reads and checks an installation's flows: each flow, then that their stems are prefix-free and their
||| preconditions acyclic. Each refusal is at the path of the flow it is about.
export
checkFlows : List (JsonPath, FlowDesc) -> Outcome CheckedFlows
checkFlows ds = collect ds []
  where
    whole : List (JsonPath, CheckedFlow) -> Outcome CheckedFlows
    whole cs =
      let fs = map (\(at, c) => (at, c.flow)) cs in
      case firstMeeting fs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        Found (at, a, b) => Refused (MkNonEmpty (denRefusal at b (DStemsMeet a b)) [])
        Missing => case badPrecondition fs of
          Found (at, f, r, g) => Refused (MkNonEmpty (denRefusal at f (DBadPrecondition r g)) [])
=======
        Found (at, a, b) => Refused (MkNonEmpty (denRefusal at b (StemsMeet a b)) [])
        Missing => case badPrecondition fs of
          Found (at, f, r, p) => Refused (MkNonEmpty (denRefusal at f (BadPrecondition r p)) [])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        Found (at, a, b) => Refused (MkNonEmpty (denRefusal at b (StemsMeet a b)) [])
        Missing => case badPrecondition fs of
          Found (at, f, r, p) => Refused (MkNonEmpty (denRefusal at f (BadPrecondition r p)) [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        Found (at, a, b) => Refused (MkNonEmpty (denRefusal at b (StemsMeet a b)) [])
        Missing => case badPrecondition fs of
          Found (at, f, r, p) => Refused (MkNonEmpty (denRefusal at f (BadPrecondition r p)) [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Found (at, a, b) => Refused (MkNonEmpty (denRefusal at b (StemsMeet a b)) [])
        Missing => case badPrecondition fs of
          Found (at, f, r, p) => Refused (MkNonEmpty (denRefusal at f (BadPrecondition r p)) [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          Missing => Done (MkCheckedFlows (map snd cs) MkDistinctStems MkPreconditionsAcyclic)
    collect : List (JsonPath, FlowDesc) -> List (JsonPath, CheckedFlow) -> Outcome CheckedFlows
    collect [] acc = whole (reverse acc)
    collect ((at, d) :: rest) acc = case checkFlow at d of
      Done c => collect rest ((at, c) :: acc)
      Refused rs => Refused rs
      Internal ice => Internal ice
