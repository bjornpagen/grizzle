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
import Data.Fin
import Data.Vect
import Den.Flow

%default total

-- Refusals -------------------------------------------------------------------------------------------------------

||| The compiler's refusal for what den refuses of a flow (Grizzle.Refusal's `FlowRefusal`, every refusal Den.Check
||| makes), at the flow's node of the author's description: the `FlowRefused` kind (GZ0810).
export
denRefusal : (at : JsonPath) -> (flow : Name) -> FlowRefusal -> Refusal
denRefusal at flow r = MkRefusal (InDescription at) (FlowRefused flow r)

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
Check a = Either FlowRefusal a

refuse : FlowRefusal -> Check a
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

when_ : Bool -> FlowRefusal -> Check ()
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
named : (pascal : Bool) -> FlowItemKind -> Name -> Check ()
named pascal what n = case unpack n.text of
  [] => refuse (BadName what n)
  (c :: cs) =>
    let first = if pascal then isUpper c else isLower c in
    when_ (not (first && all alnum cs && length n.text <= nameBytes)) (BadName what n)

||| The least name of a list that occurs twice: sorted, then adjacent pairs compared, O(n log n).
firstTwice : List Name -> Lookup Name
firstTwice ns = adjacent (sortBy (\a, b => compare a.text b.text) ns)
  where
    adjacent : List Name -> Lookup Name
    adjacent (a :: b :: rest) = if a == b then Found a else adjacent (b :: rest)
    adjacent _ = Missing

distinct : FlowItemKind -> List Name -> Check ()
distinct what ns = case firstTwice ns of
  Found n => refuse (Twice what n)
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
readCommit (CommitThrough u clock) = Through u (map readClock clock)
  where
    readClock : ClockEntryDesc -> ClockEntry
    readClock c = MkClock c.param
                    (case c.resolution of { ResolutionMillis => Millis; ResolutionMicros => Micros })

-- Payload shapes, as a context reads them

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
  owner   : FlowSite
  input   : List Name
  output  : List Name
  element : List Name

outOf : (o : Bool) -> Context o e -> Name -> Check (Proj o e)
outOf True ctx f =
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

mutual
  ||| A projection of the description's expression, refused outside den's projection language or its context.
  readProj : (o : Bool) -> (e : Elem) -> Context o e -> ExprDesc -> Check (Proj o e)
  readProj o e ctx (ExprInput f) =
    if elem f ctx.input then Right (Reach (FromInput f))
    else refuse (BadProjection ctx.owner (NoInputField f))
  readProj o e ctx (ExprOutput f) = outOf o ctx f
  readProj o e ctx ExprElement = elementOf e ctx
  -- inside a `byArm` spawn, an element attribute is an attribute the matched arm carries
  readProj o e ctx (ExprElementAttribute f) = case e of
    ArmElement => armAttributeOf o e ctx f
    _ => elementAttributeOf e ctx f
  readProj o e ctx (ExprLiteral v) = Right (Literal v)
  readProj o e ctx (ExprCompute fn args) = do ps <- readProjs o e ctx args; Right (Computed fn ps)
  readProj o e ctx _ =
    refuse (BadProjection ctx.owner NotAProjection)

  readProjs : (o : Bool) -> (e : Elem) -> Context o e -> List ExprDesc -> Check (List (Proj o e))
  readProjs _ _ _ [] = Right []
  readProjs o e ctx (x :: xs) = do p <- readProj o e ctx x; ps <- readProjs o e ctx xs; Right (p :: ps)

readBind : (o : Bool) -> (e : Elem) -> Context o e -> ArgumentDesc -> Check (Bind o e)
readBind o e ctx (MkArgument n v) = do p <- readProj o e ctx v; Right (MkBind n p)

readBinds : (o : Bool) -> (e : Elem) -> Context o e -> List ArgumentDesc -> Check (List (Bind o e))
readBinds o e ctx = traverseCheck (readBind o e ctx)

-- Spawns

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
armTag (MkArmSpawn t _) = t

mutual
  ||| An edge's spawn, in the context of its source's input and output; each spawn's target is the edge's `to`.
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
    Right (x :: xs)

  armNamed : List Arm -> Name -> Lookup Arm
  armNamed [] _ = Missing
  armNamed (a :: as) n = if a.tag == n then Found a else armNamed as n


-- Kinds

||| A task's or a finish's uses: each a resource or a pause handle of the flow, each once; its resources in the flow's
||| resource order (one global order).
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

readTask : FlowDesc -> TaskDesc -> Check TaskKind
readTask f t = do
  let input = readValue t.input
  rs <- traverseCheck (readRead (SiteTask t.name) input) t.reads
  as <- traverseCheck (readAwait t.name input) t.awaits
  us <- readUses f (SiteTask t.name) t.uses
  due <- readDue t.name input t.due
  Right (MkTaskKind t.name input (readValue t.output) (readFailure t.error) rs as us
           (readAgain t.retry) (readAgain t.waits) due (readCommit t.commit))
  where
    readRead : FlowSite -> Value -> FlowReadDesc -> Check Read
    readRead owner input r = do
      bs <- readBinds False NoElement (MkContext owner (fieldNames input) [] []) r.bind
      Right (MkRead r.name r.query bs)
    readKey : Name -> Value -> Name -> BindingDesc -> Check KeyBind
    readKey o v rel (MkBinding field (ExprInput i)) =
      if isFlat v i then Right (MkKeyBind field i) else refuse (BadAwait o rel)
    readKey o _ rel _ = refuse (BadAwait o rel)
    readAwait : Name -> Value -> AwaitDesc -> Check Await
    readAwait owner input a = do
      ks <- traverseNE (readKey owner input a.relation) a.key
      Right (MkAwaitFact a.relation ks)

||| The task kind a group's or root's finish runs as, `<n>Finish`.
finishKindOf : Name -> Check Name
finishKindOf n = case mkName (n.text ++ "Finish") of
  IsName k => Right k
  EmptyName => refuse (BadName ItemFinish n)

readFinish : FlowDesc -> Name -> FlowSite -> FinishDesc -> Check Finish
readFinish f owner site d = do
  k <- finishKindOf owner
  us <- readUses f site d.uses
  Right (MkFinishKind k (readValue d.output) (readFailure d.error) us
           (readAgain d.retry) (readAgain d.waits) (readCommit d.commit))

readGroup : FlowDesc -> TaskGroupDesc -> Check GroupKind
readGroup f g = do
  fin <- readFinish f g.name (SiteGroupFinish g.name) g.finish
  Right (MkGroupKind g.name (readValue g.input) fin)

||| A cron field's bitmask, refused when empty or holding a value outside the field's valid bits.
readCronField : Name -> ScheduleField -> (valid : Bits64) -> CronFieldDesc -> Check (CronField valid)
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
       IsTrue prf => if inRange then Right (MkCronField mask prf) else refuse (BadCron r what)
       IsFalse _ => refuse (BadCron r what)

||| A whole hour of a day, 0 to 24, as the window's bounds.
hourOf : SafeInt -> Lookup Bits32
hourOf h = if 0 <= h.value && h.value <= 24 then Found (cast h.value) else Missing

readRoot : FlowDesc -> RootDesc -> Check RootKind
readRoot f d = do
  let n = d.name
  let input = readValue d.input
  entry <- readEntry n d.trigger d.source
  fin <- readFinish f n (SiteRootFinish n) d.finish
  excl <- readExclusive n input entry d.exclusive
  win <- readWindow n d.window
  Right (MkRootKind n entry input fin excl win (readPrecondition d.precondition))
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
    readEntry _ TriggerOperator s = Right (Commanded ByOperator (readSource s))
    readEntry _ TriggerApp s = Right (Commanded ByApp (readSource s))
    keyFields : Value -> Entry -> List Name
    keyFields v (Commanded _ Given) = fieldNames v
    keyFields _ (Commanded _ (Derived key _)) = map (.name) (neToList key)
    keyFields _ (Scheduled _ _) = [word "at", word "member"]
    readExclusive : Name -> Value -> Entry -> ExclusiveDesc -> Check Exclusivity
    readExclusive _ _ _ Shared = Right NotExclusive
    readExclusive r v e (Exclusive key contended) = do
      p <- readProj False NoElement (MkContext (SiteRootExclusive r) (keyFields v e) [] []) key
      Right (ExclusiveBy p contended)
    readWindow : Name -> WindowDesc -> Check Window
    readWindow _ WindowAlways = Right Always
    readWindow r (WindowUtcHours o c) = case (hourOf o, hourOf c) of
      (Found ob, Found cb) => case checkBool (ob < cb && cb <= 24 && not (ob == 0 && cb == 24)) of
        IsTrue prf => Right (UtcHours ob cb prf)
        IsFalse _ => refuse (BadWindow r (if ob == 0 && cb == 24 then WindowWholeDay else WindowEmpty))
      _ => refuse (BadWindow r WindowHourOutsideDay)
    readPrecondition : PreconditionDesc -> Precondition
    readPrecondition PreconditionNone = Unconditional
    readPrecondition (PreconditionIdle fs) = Idle fs

readResource : FlowResourceDesc -> Check ResourceSeats
readResource d =
  let b = the Bits32 (cast d.seats.value) in
  case checkBool (1 <= b) of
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
    go Z _ seen = seen
    go _ [] seen = seen
    go (S k) (v :: rest) seen =
      if memberMap v seen then go (S k) rest seen
      else go k (next v ++ rest) (insertMap v () seen)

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

||| Names: kinds, edges, resources, pause handles and tags PascalCase; fields and reads camelCase; each declared once.
checkNames : Flow -> Check ()
checkNames f = do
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
    ||| A literal union's handles: each once, each within a PostgreSQL name's 63 bytes (an enumerated type's value).
    handlesOk : AttributeType -> Check ()
    handlesOk (Typed _) = Right ()
    handlesOk (Handles hs) = do
      distinct ItemHandle (neToList hs)
      each (\h => when_ (utf8Length h.text > nameBytes) (BadName ItemHandle h)) (neToList hs)
    attrNames : List PayloadAttribute -> Check ()
    attrNames as = do
      each (named False ItemField) (map (.name) as)
      distinct ItemField (map (.name) as)
      each (\a => handlesOk a.type) as
    payloadNames : Payload -> Check ()
    payloadNames (Flat a) = handlesOk a.type
    payloadNames (Sequence _ (SeqValue t)) = handlesOk t
    payloadNames (Sequence _ (SeqTuple as)) = attrNames (neToList as)
    payloadNames (Tagged _ arms) = do
      each (named True ItemTag) (map (.tag) (neToList arms))
      distinct ItemTag (map (.tag) (neToList arms))
      each (\a => attrNames a.attributes) (neToList arms)
    valueNames : Value -> Check ()
    valueNames v = do
      each (named False ItemField) (map fieldNameOf v.fields)
      distinct ItemField (map fieldNameOf v.fields)
      each payloadNames v.fields
      where
        fieldNameOf : Payload -> Name
        fieldNameOf (Flat a) = a.name
        fieldNameOf (Sequence n _) = n
        fieldNameOf (Tagged n _) = n
    entryNames : Entry -> Check ()
    entryNames (Commanded _ (Derived key _)) = attrNames (neToList key)
    entryNames _ = Right ()
    failureNames : Failure -> Check ()
    failureNames NeverFails = Right ()
    failureNames (FailsWith v) = valueNames v
    finishNames : Finish -> Check ()
    finishNames fin = do valueNames fin.output; failureNames fin.failure

||| No group starts itself through its own start, directly or through the groups it starts (each group a call
||| admits opens its start's children in the same call, so a cycle would never end): the graph of groups by their
||| starts has a topological order, O((V + E) log V).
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
-- Erasure --------------------------------------------------------------------------------------------------------

||| The installation's erasable identities as den reads them: each erasable lock group's identity (a refinement) with
||| its group, and every sum, whose arms may hold one. A name is one declaration of the installation, so a payload
||| type's name is the declaration it is.
export
record Erasables where
  constructor MkErasables
  identities : List (Name, Name)
  sums : List SumTypeDesc

||| The erasable identities of an installation's layers.
export
erasablesOf : NonEmpty SchemaDesc -> Erasables
erasablesOf ss = MkErasables (concatMap groups (neToList ss)) (concatMap (.sums) (neToList ss))
  where
    groups : SchemaDesc -> List (Name, Name)
    groups s = concatMap (\g => case g.retention of
                 RetentionErasable i _ => [(i, g.name)]
                 RetentionKept => []) s.lockGroups

||| The erasable group whose identity a type holds: the identity's refinement, or a sum an arm of which holds it, at
||| any depth below the sums' count (deeper, a sum would hold itself, which the catalogue refuses).
heldGroup : Erasables -> TypeDesc -> Lookup Name
heldGroup es = go (length es.sums)
  where
    go : Nat -> TypeDesc -> Lookup Name
    go _ (TypeRefinement n) = case findFirst (\(i, _) => i == n) es.identities of
      Found (_, g) => Found g
      Missing => Missing
    go (S k) (TypeSum n) = case findFirst (\s => s.name == n) es.sums of
      Found s => firstFound (firstFound (\a => go k a.type) . (.attributes)) (neToList s.arms)
      Missing => Missing
    go _ _ = Missing

attributeGroup : Erasables -> AttributeType -> Lookup Name
attributeGroup es (Typed t) = heldGroup es t
attributeGroup _ (Handles _) = Missing

payloadGroup : Erasables -> Payload -> Lookup Name
payloadGroup es (Flat a) = attributeGroup es a.type
payloadGroup es (Sequence _ (SeqValue t)) = attributeGroup es t
payloadGroup es (Sequence _ (SeqTuple as)) = firstFound (attributeGroup es . (.type)) (neToList as)
payloadGroup es (Tagged _ arms) = firstFound (firstFound (attributeGroup es . (.type)) . (.attributes)) (neToList arms)

||| No field of a value holds an erasable identity: den's rows outlive every erase (they stay in den's own graph), so a
||| flow carries what names a row of the group's relations, never the identity.
valueErasure : Erasables -> FlowSite -> Value -> Check ()
valueErasure es site v = each field v.fields
  where
    field : Payload -> Check ()
    field p = case payloadGroup es p of
      Found g => refuse (CarriesErasable site (payloadName p) g)
      Missing => Right ()

failureErasure : Erasables -> FlowSite -> Failure -> Check ()
failureErasure _ _ NeverFails = Right ()
failureErasure es site (FailsWith v) = valueErasure es site v

finishErasure : Erasables -> FlowSite -> Finish -> Check ()
finishErasure es site f = do
  valueErasure es site f.output
  failureErasure es site f.failure

||| Every payload of a flow, each kind's input, output and typed failure, a derived root's key, and each finish's:
||| none holds an erasable identity.
checkErasure : Erasables -> Flow -> Check ()
checkErasure es f = do
    each task (toList f.sigs.tasks)
    each group (toList f.sigs.groups)
    each root (toList f.sigs.roots)
  where
    task : TaskKind -> Check ()
    task t = do
      valueErasure es (SiteTask t.name) t.input
      valueErasure es (SiteTask t.name) t.output
      failureErasure es (SiteTask t.name) t.failure
    group : GroupKind -> Check ()
    group g = do
      valueErasure es (SiteGroupStart g.name) g.input
      finishErasure es (SiteGroupFinish g.name) g.finish
    root : RootKind -> Check ()
    root r = do
      valueErasure es (SiteRootStart r.name) r.input
      case r.entry of
        Commanded _ (Derived key _) => valueErasure es (SiteRootStart r.name) (MkValue (map Flat (neToList key)))
        _ => Right ()
      finishErasure es (SiteRootFinish r.name) r.finish

export
checkFlow : Erasables -> (at : JsonPath) -> FlowDesc -> Outcome CheckedFlow
checkFlow es at d = case go of
    Left r => Refused (MkNonEmpty (denRefusal at d.name r) [])
    Right f => Done (MkCheckedFlow f MkFlowChecked)
  where
    go : Check Flow
    go = do
      tasks <- traverseCheck (readTask d) d.tasks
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
      checkErasure es f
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
idleOf f = concatMap rootIdle (toList f.sigs.roots)
  where
    rootIdle : RootKind -> List (Name, Name)
    rootIdle r = case r.precondition of
      Unconditional => []
      Idle fs => map (\g => (r.name, g)) (neToList fs)

||| A precondition naming a flow absent from the installation or its own flow, or a cycle of preconditions (the graph
||| of flows by the flows their roots name has no topological order): O((F + P) log F). Each is the flow's path and
||| stem, the root stating the precondition, and its fault.
badPrecondition : List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
badPrecondition fs = case direct fs of
    Found x => Found x
    Missing => case topoSort graph of
      Ordered _ => Missing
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
        [] => direct rest
    graph : Graph String
    graph = graphFromEdges (map (\(_, f) => f.stem.text) fs)
              (concatMap (\(_, f) => map (\(_, g) => (f.stem.text, g.text)) (idleOf f)) fs)
    ||| The cycle's flow `v` and its precondition naming the cycle's next flow, `next`.
    cycleAt : String -> String -> List (JsonPath, Flow) -> Lookup (JsonPath, Name, Name, PreconditionFault)
    cycleAt _ _ [] = Missing
    cycleAt v next ((at, f) :: rest) =
      if f.stem.text == v then case filter (\(_, g) => g.text == next) (idleOf f) of
           ((r, g) :: _) => Found (at, f.stem, r, PreconditionCycle g)
           [] => cycleAt v next rest
      else cycleAt v next rest

||| Reads and checks an installation's flows: each flow, then that their stems are prefix-free and their
||| preconditions acyclic. Each refusal is at the path of the flow it is about.
export
checkFlows : Erasables -> List (JsonPath, FlowDesc) -> Outcome CheckedFlows
checkFlows es ds = collect ds []
  where
    whole : List (JsonPath, CheckedFlow) -> Outcome CheckedFlows
    whole cs =
      let fs = map (\(at, c) => (at, c.flow)) cs in
      case firstMeeting fs of
        Found (at, a, b) => Refused (MkNonEmpty (denRefusal at b (StemsMeet a b)) [])
        Missing => case badPrecondition fs of
          Found (at, f, r, p) => Refused (MkNonEmpty (denRefusal at f (BadPrecondition r p)) [])
          Missing => Done (MkCheckedFlows (map snd cs) MkDistinctStems MkPreconditionsAcyclic)
    collect : List (JsonPath, FlowDesc) -> List (JsonPath, CheckedFlow) -> Outcome CheckedFlows
    collect [] acc = whole (reverse acc)
    collect ((at, d) :: rest) acc = case checkFlow es at d of
      Done c => collect rest ((at, c) :: acc)
      Refused rs => Refused rs
      Internal ice => Internal ice
