||| Den.Lower.Payload: a kind's input as a relation (PART 3, its first slice: flat fields). Each task kind whose
||| input holds fields gets (a group kind likewise, keyed by its group, within its Group)
|||
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
|||   <P><Task>Input(root, task, f1, ..., fn)   key (root, task)   in DenRoot
=======
|||   <P><Task>Input(root, task, f1, ..., fn)   key (root, task)   in <P>RootLock
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
|||   <P><Task>Input(root, task, f1, ..., fn)   key (root, task)   in <P>RootLock
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
|||   <P><Task>Input(root, task, f1, ..., fn)   key (root, task)   in <P>RootLock
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||     <P><Task>InputOfTask: (root, task) within <P>Task(root, task) of kind Task; <P><Task>InputHeld: the reverse
|||
||| each field at its declared type, so a spawn's binds are typed by the heading they land in; outputs and typed
||| failures likewise beside their results (taskOutputOf). An input's sequence field is a relation of its own beside
||| the input row, `<stem><Node>Input<Field>(root, key, position, prior, e1..en)`; its tagged field and a field of literal
||| values are refused by name until they land; a field taking a reserved column is refused as Twice.
module Den.Lower.Payload

import Data.List
import Data.List.Elem
import Data.Fin

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema

%default total

refuse : JsonPath -> Unimplemented -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

roleWhat : PayloadRole -> String
roleWhat PayloadOutput = "output"
roleWhat PayloadError = "error"

||| The end whose result a role's row stands beside.
export
roleHow : PayloadRole -> OutcomeHow
roleHow PayloadOutput = Done_
roleHow PayloadError = Failed_

||| The first of the columns a composed shape reserves (den's own, beside the author's) some field takes, as
||| PostgreSQL compares unquoted identifiers (case aside), and any more the site names.
clash : List Name -> ComposedShape -> List Name -> Lookup Name
clash names s more = findFirst (\x => any (\n => caseless n.text == caseless x.text) names)
                       (map colName (neToList (composedCols s)) ++ more)

||| Each element of a non-empty list made by `g`.
gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE g (MkNonEmpty x xs) = both (g x) (gatherAll g xs) `andThen` \(y, ys) => Done (MkNonEmpty y ys)

||| A field taking a column den reserves, refused as Twice at the flow (an author's error, never an unlowered form).
twice : JsonPath -> Name -> FlowItemKind -> Name -> Outcome a
twice at stem what x = Refused (MkNonEmpty (denRefusal at stem (Twice what x)) [])

-- Inputs ------------------------------------------------------------------------------------------------------------

||| What an input relation's rows are keyed by beside the root: a task (its owner a Task row), or a group (a Group row).
public export
data InputOwner = OfTask | OfGroup

public export
inputShape : InputOwner -> ComposedShape
inputShape OfTask = STaskInput
inputShape OfGroup = SGroupInput

public export
ownerRelation : InputOwner -> DenRelation
ownerRelation OfTask = RTask
ownerRelation OfGroup = RGroup

||| The column an input's rows are keyed by beside the root, its owner's key column.
export
inputKeyCol : InputOwner -> DenCol
inputKeyCol OfTask = ColTask
inputKeyCol OfGroup = ColGroup

ownerKinds : InputOwner -> KindEnum
ownerKinds OfTask = TaskKinds
ownerKinds OfGroup = GroupKinds

||| An input relation's key, (root, its owner's key column).
inputKey : (o : InputOwner) -> NonEmpty (ColOf (Composed (inputShape o)))
inputKey OfTask = MkNonEmpty (MkCol ColRoot) [MkCol ColTask]
inputKey OfGroup = MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]

||| The owner's key, (root, task) of a Task, (root, group) of a Group.
ownerKey : (o : InputOwner) -> NonEmpty (ColOf (Fixed (ownerRelation o)))
ownerKey OfTask = MkNonEmpty (MkCol ColRoot) [MkCol ColTask]
ownerKey OfGroup = MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]

||| The owner's row is of kind `k`.
ownerOfKind : FlowNames -> (o : InputOwner) -> Name -> Row (Fixed (ownerRelation o)) -> List ExprDesc
ownerOfKind ns OfTask k r = [ExprCompare CompareEq (cell r ColKind) (kindValue ns TaskKinds k)]
ownerOfKind ns OfGroup k r = [ExprCompare CompareEq (cell r ColKind) (kindValue ns GroupKinds k)]

inputHeading : (o : InputOwner) -> Heading (\_ => ColSpec (Composed (inputShape o))) (composedCols (inputShape o))
inputHeading OfTask = MkHeading (Caller sha256) (Caller sha256 :+ HNil)
inputHeading OfGroup = MkHeading (Caller sha256) (Caller sha256 :+ HNil)

||| A node's input sequence field: its name, its relation `<stem><Node>Input<Field>(root, key, position, prior, e1..en)`
||| keyed (root, key, position), and its element's attributes (a value's `value`, or a tuple's).
public export
record InputSeq where
  constructor MkInputSeq
  field    : Name
  relation : Name
  elements : NonEmpty AttributeDesc

||| The shape of an input sequence's relation, by its owner.
public export
seqShape : InputOwner -> ComposedShape
seqShape OfTask = SSeq
seqShape OfGroup = SGroupSeq

||| A task kind's or a group kind's input relation: what its rows are keyed by beside the root, its name,
||| its fields in declaration order, and its declarations.
public export
record TaskInput where
  constructor MkTaskInput
  owner       : InputOwner
  relation    : Name
  fields      : List AttributeDesc
  declared    : RelationDesc
  constraints : List ConstraintDesc
  ||| Its sequence fields, each a relation of its own beside the input row (Of, Dense, Prior among `constraints`).
  sequences   : List InputSeq
  seqRelations : List RelationDesc

||| What a node's input lowers to, by its value: no relation for a value of no field, its input relation otherwise.
public export
data NodeInput : InputOwner -> Value -> Type where
  NoInput : NodeInput o (MkValue [])
  HasInput : TaskInput -> NodeInput o (MkValue (p :: ps))

||| The owner of a node's input rows.
public export
nodeOwner : NodeIx s -> InputOwner
nodeOwner (TaskIx _) = OfTask
nodeOwner (GroupIx _) = OfGroup

||| An atom of an input relation at its root and its owner's key.
export
inputAtom : TaskInput -> (root : ExprDesc) -> (key : ExprDesc) -> AtomDesc
inputAtom i root key = MkAtom (SourceRelation i.relation) (map bindingOf (keyBinds i.owner))
  where
    keyBinds : (o : InputOwner) -> List (BindingOf (Composed (inputShape o)))
    keyBinds OfTask = [Bind ColRoot root, Bind ColTask key]
    keyBinds OfGroup = [Bind ColRoot root, Bind ColGroup key]

||| An input row: its root, its owner's key, then its fields.
export
inputRow : TaskInput -> List AtomDesc -> List ExprDesc -> (root : ExprDesc) -> (key : ExprDesc) -> List (Name, ExprDesc)
        -> RuleDesc
inputRow i as gs root key fs = ruleDesc (head i.owner)
  where
    fields : {0 k : ComposedShape} -> List (OutOf (Composed k))
    fields = map (\(n, e) => OutField n e) fs
    head : (o : InputOwner) -> RuleOf (Composed (inputShape o))
    head OfTask = rule as gs (MkNonEmpty (Out ColRoot root) (Out ColTask key :: fields))
    head OfGroup = rule as gs (MkNonEmpty (Out ColRoot root) (Out ColGroup key :: fields))

-- Literal values --------------------------------------------------------------------------------------------------

||| The enumerated types a flow derives for its fields of literal values (`den.values`): each distinct list of values,
||| in its order, with the type the first field stating it names (FieldValues), and the declarations of those types.
public export
record FlowValues where
  constructor MkFlowValues
  types        : List (NonEmpty Name, Name)
  enumerations : List EnumerationDesc

||| A value's fields of literal values, each with the declaration naming its type were it the first to state its
||| values: a flat field's in the owner relation (`owner`), an arm's in the arm's relation, a sequence element's in the
||| sequence's relation (a value element's column `value`). `arm` and `seq` name the relations of a tagged field's
||| arms and of a sequence field; an input states no tagged field (Payload.inputParts refuses one).
valueSites : (owner : ComposedName s) -> (seq : Name -> ComposedName s) -> (arm : Name -> Name -> ComposedName s)
          -> Value -> List (NonEmpty Name, ComposedName s)
valueSites owner seq arm v = concatMap site v.fields
  where
    handles : ComposedName s -> PayloadAttribute -> List (NonEmpty Name, ComposedName s)
    handles c (MkFlowAttr n (Handles hs)) = [(hs, FieldValues c n)]
    handles _ (MkFlowAttr _ (Typed _)) = []
    site : Payload -> List (NonEmpty Name, ComposedName s)
    site (Flat a) = handles owner a
    site (Sequence n (SeqValue t)) = handles (seq n) (MkFlowAttr (colName ColValue) t)
    site (Sequence n (SeqTuple as)) = concatMap (handles (seq n)) (neToList as)
    site (Tagged t arms) = concatMap (\a => concatMap (handles (arm t a.tag)) a.attributes) (neToList arms)

||| Every field of literal values of a flow, in declaration order: each task's input, output and typed failure, then
||| each group's input and its finish's, then each root's finish's.
flowValueSites : (s : FlowSigs) -> List (NonEmpty Name, ComposedName s)
flowValueSites s =
  concatMap (\i => inputSites (TaskIx i) ++ kindSites (TaskKindIx i)) (taskIxs s)
  ++ concatMap (\i => inputSites (GroupIx i) ++ kindSites (GroupFinishIx i)) (groupIxs s)
  ++ concatMap (\i => rootSites i ++ kindSites (RootFinishIx i)) (rootIxs s)
  where
    -- a given root's input stands in its request relation, a derived root's key likewise
    rootSites : Fin (S s.nExtraRoots) -> List (NonEmpty Name, ComposedName s)
    rootSites i =
      let r = rootAt s i
          inRequest = valueSites (RequestRelation i) (\f => RequestSeqDecl i f SeqRelation) (\_, _ => RequestRelation i) in
      case r.entry of
        Commanded Given => inRequest r.input
        Commanded (Derived ks _) => inRequest (MkValue (map Flat (neToList ks)))
        Scheduled _ _ => []
    inputSites : NodeIx s -> List (NonEmpty Name, ComposedName s)
    inputSites n = valueSites (InputDecl n InputRelation) (\f => InputSeqDecl n f SeqRelation)
                     (\t, _ => InputDecl n InputRelation) (nodeInput s n)
    roleSites : KindIx s -> PayloadRole -> Value -> List (NonEmpty Name, ComposedName s)
    roleSites k r = valueSites (ValueDecl k r ValueRelation) (\f => SeqDecl k r f SeqRelation) (\t, a => ArmDecl k r t a ArmRelation)
    kindSites : KindIx s -> List (NonEmpty Name, ComposedName s)
    kindSites k = roleSites k PayloadOutput (kindOutput s k) ++ case kindFailure s k of
      NeverFails => []
      FailsWith v => roleSites k PayloadError v

||| A flow's enumerated types of literal values: one a distinct list of values, named by the first field stating it,
||| so every field of those values, wherever it stands, is of the one type and a spawn binds one from another as is.
export
valuesOf : JsonPath -> (f : Flow) -> Outcome FlowValues
valuesOf at f = go (flowValueSites f.sigs) (MkFlowValues [] [])
  where
    go : List (NonEmpty Name, ComposedName f.sigs) -> FlowValues -> Outcome FlowValues
    go [] acc = Done acc
    go ((hs, c) :: rest) acc = case findFirst (\(xs, _) => xs == hs) acc.types of
      Found _ => go rest acc
      Missing => mintComposed at f.stem f.sigs c `andThen` \n =>
        go rest (MkFlowValues (acc.types ++ [(hs, n)]) (acc.enumerations ++ [MkEnumeration n (ValuesOrdered hs)]))

||| A field's attribute at its declared type, a field of literal values at its flow's enumerated type of them.
export
flatField : JsonPath -> FlowValues -> PayloadAttribute -> Outcome AttributeDesc
flatField at vs (MkFlowAttr n (Typed ty)) = Done (MkAttribute n ty)
flatField at vs (MkFlowAttr n (Handles hs)) = case findFirst (\(xs, _) => xs == hs) vs.types of
  Found (_, e) => Done (MkAttribute n (TypeEnum e SubsetEvery))
  -- valuesOf visits every field of the flow's values, so each list of values has its type
  Missing => Internal (MkIce InDenLower (Missed (LookupKind DeclEnumeration)))

||| A sequence field's element as the attributes of its relation: a value is den's one column `value`; a tuple its
||| attributes (flat).
export
elementFields : JsonPath -> FlowValues -> Name -> Element -> Outcome (NonEmpty AttributeDesc)
elementFields at vs k (SeqValue t) =
  flatField at vs (MkFlowAttr (colName ColValue) t) `andThen` \a => Done (MkNonEmpty a [])
elementFields at vs k (SeqTuple (MkNonEmpty a as)) =
  both (flatField at vs a) (gatherAll (flatField at vs) as) `andThen` \(x, xs) =>
  Done (MkNonEmpty x xs)

||| An input's flat fields and its sequence fields; a tagged input field is refused by name until it lands.
inputParts : JsonPath -> FlowValues -> Name -> List Payload -> Outcome (List AttributeDesc, List (Name, Element))
inputParts _ _ _ [] = Done ([], [])
inputParts at vs t (Flat a :: rest) =
  both (flatField at vs a) (inputParts at vs t rest) `andThen` \(f, (fs, qs)) => Done (f :: fs, qs)
inputParts at vs t (Sequence n e :: rest) = inputParts at vs t rest `andThen` \(fs, qs) => Done (fs, (n, e) :: qs)
inputParts at vs t (Tagged n _ :: _) = refuse at (DenInputTaggedField t n)

||| A sequence relation keyed (root, key, position) within its owner's rows (`ownerSide`, by (root, key)), dense from 0
||| (each position past 0 has its predecessor `prior`) and `prior` the position before (0 at 0), as an output's
||| sequence is (seqOf).
seqDecls : (sh : ComposedShape) -> (key : DenCol)
        -> {auto 0 r : HasCol (Composed sh) ColRoot} -> {auto 0 k : HasCol (Composed sh) key}
        -> {auto 0 p : HasCol (Composed sh) ColPosition} -> {auto 0 q : HasCol (Composed sh) ColPrior}
        -> Heading (\_ => ColSpec (Composed sh)) (composedCols sh)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        -> (rel, ofC, denseC, priorC : Name) -> SideDesc -> NonEmpty AttributeDesc -> (RelationDesc, List ConstraintDesc)
seqDecls sh key h rel ofC denseC priorC ownerSide es =
=======
        -> (root : WriteModeDesc) -> (rel, ofC, denseC, priorC : Name) -> SideDesc -> NonEmpty AttributeDesc -> (RelationDesc, List ConstraintDesc)
seqDecls sh key h root rel ofC denseC priorC ownerSide es =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        -> (root : WriteModeDesc) -> (rel, ofC, denseC, priorC : Name) -> SideDesc -> NonEmpty AttributeDesc -> (RelationDesc, List ConstraintDesc)
seqDecls sh key h root rel ofC denseC priorC ownerSide es =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        -> (root : WriteModeDesc) -> (rel, ofC, denseC, priorC : Name) -> SideDesc -> NonEmpty AttributeDesc -> (RelationDesc, List ConstraintDesc)
seqDecls sh key h root rel ofC denseC priorC ownerSide es =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let zero = literalNatural 0
      successive : Row (Composed sh) -> ExprDesc
      successive r = ExprOr (MkNonEmpty
        (ExprAnd (MkNonEmpty (ExprCompare CompareEq (cell r ColPosition) zero) [ExprCompare CompareEq (cell r ColPrior) zero]))
        [ExprCompare CompareEq (ExprCompute FnSub [cell r ColPosition, cell r ColPrior]) (literalInt8 1)])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      relation = composed sh rel (MkNonEmpty (MkCol ColRoot) [MkCol key, MkCol ColPosition]) inRoot h (map field (neToList es))
=======
      relation = composed sh rel (MkNonEmpty (MkCol ColRoot) [MkCol key, MkCol ColPosition]) root h (map field (neToList es))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      relation = composed sh rel (MkNonEmpty (MkCol ColRoot) [MkCol key, MkCol ColPosition]) root h (map field (neToList es))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      relation = composed sh rel (MkNonEmpty (MkCol ColRoot) [MkCol key, MkCol ColPosition]) root h (map field (neToList es))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      cs = [ MkConstraint ofC Hidden (RuleInclusion (sideOf (Composed sh) rel (MkNonEmpty (MkCol ColRoot) [MkCol key]) whole) ownerSide)
           , MkConstraint denseC Hidden (RuleInclusion
               (sideOf (Composed sh) rel (MkNonEmpty (MkCol ColRoot) [MkCol key, MkCol ColPrior]) (\r => [ExprCompare CompareGt (cell r ColPosition) zero]))
               (sideOf (Composed sh) rel (MkNonEmpty (MkCol ColRoot) [MkCol key, MkCol ColPosition]) whole))
           , MkConstraint priorC Hidden (tupleOn (Composed sh) rel successive) ] in
  (relation, cs)

||| An input sequence field `fld` of node `n`: its relation, within the node's input row (relation `input`).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
inputSeqOf : JsonPath -> FlowValues -> Name -> (s : FlowSigs) -> NodeIx s -> (o : InputOwner) -> (input : Name) -> (Name, Element)
          -> Outcome (InputSeq, RelationDesc, List ConstraintDesc)
inputSeqOf at vs stem s n o input (fld, e) = let k = nodeName s n in elementFields at vs k e `andThen` \es =>
=======
inputSeqOf : JsonPath -> FlowValues -> FlowNames -> Name -> (s : FlowSigs) -> NodeIx s -> (o : InputOwner) -> (input : Name) -> (Name, Element)
          -> Outcome (InputSeq, RelationDesc, List ConstraintDesc)
inputSeqOf at vs ns stem s n o input (fld, e) = let k = nodeName s n in elementFields at vs k e `andThen` \es =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
inputSeqOf : JsonPath -> FlowValues -> FlowNames -> Name -> (s : FlowSigs) -> NodeIx s -> (o : InputOwner) -> (input : Name) -> (Name, Element)
          -> Outcome (InputSeq, RelationDesc, List ConstraintDesc)
inputSeqOf at vs ns stem s n o input (fld, e) = let k = nodeName s n in elementFields at vs k e `andThen` \es =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inputSeqOf : JsonPath -> FlowValues -> FlowNames -> Name -> (s : FlowSigs) -> NodeIx s -> (o : InputOwner) -> (input : Name) -> (Name, Element)
          -> Outcome (InputSeq, RelationDesc, List ConstraintDesc)
inputSeqOf at vs ns stem s n o input (fld, e) = let k = nodeName s n in elementFields at vs k e `andThen` \es =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case clash (map (.name) (neToList es)) (seqShape o) [] of
    Found x => twice at stem ItemInputAttribute x
    Missing =>
      both (both (mintComposed at stem s (InputSeqDecl n fld SeqRelation)) (mintComposed at stem s (InputSeqDecl n fld SeqOf)))
           (both (mintComposed at stem s (InputSeqDecl n fld SeqDense)) (mintComposed at stem s (InputSeqDecl n fld SeqPrior)))
      `andThen` \((rel, ofC), (denseC, priorC)) =>
        let (relation, cs) = decls o rel ofC denseC priorC es in Done (MkInputSeq fld rel es, relation, cs)
  where
    nat : TypeDesc
    nat = TypeScalar ScalarNatural
    decls : InputOwner -> (rel, ofC, denseC, priorC : Name) -> NonEmpty AttributeDesc -> (RelationDesc, List ConstraintDesc)
    decls OfTask rel ofC denseC priorC es =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      seqDecls SSeq ColTask (MkHeading (Caller sha256) (Caller sha256 :+ Caller nat :+ Caller nat :+ HNil)) rel ofC denseC priorC
        (sideOf (Composed STaskInput) input (MkNonEmpty (MkCol ColRoot) [MkCol ColTask]) whole) es
    decls OfGroup rel ofC denseC priorC es =
      seqDecls SGroupSeq ColGroup (MkHeading (Caller sha256) (Caller sha256 :+ Caller nat :+ Caller nat :+ HNil)) rel ofC denseC priorC
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      seqDecls SSeq ColTask (MkHeading (Caller sha256) (Caller sha256 :+ Caller nat :+ Caller nat :+ HNil)) (inRoot ns) rel ofC denseC priorC
        (sideOf (Composed STaskInput) input (MkNonEmpty (MkCol ColRoot) [MkCol ColTask]) whole) es
    decls OfGroup rel ofC denseC priorC es =
      seqDecls SGroupSeq ColGroup (MkHeading (Caller sha256) (Caller sha256 :+ Caller nat :+ Caller nat :+ HNil)) (inRoot ns) rel ofC denseC priorC
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (sideOf (Composed SGroupInput) input (MkNonEmpty (MkCol ColRoot) [MkCol ColGroup]) whole) es

||| A task input's founding rows: its input relation (`input`) included in each relation it is founded on, by the key
||| its flat input fields bind, an ordinary inclusion constraint of the schema; a group input is founded on none.
foundedOf : JsonPath -> Name -> (s : FlowSigs) -> NodeIx s -> (input : Name) -> Outcome (List ConstraintDesc)
foundedOf _ _ _ (GroupIx _) _ = Done []
foundedOf at stem s (TaskIx i) input = gatherAll one (taskAt s i).founded
  where
    one : RowAt -> Outcome ConstraintDesc
    one r = mintComposed at stem s (InputFounded (TaskIx i) r.relation) `andThen` \c =>
      Done (MkConstraint c Hidden (RuleInclusion (MkSide input (neMap (\k => TermAttribute k.inputField) r.key) [])
                                                 (MkSide r.relation (neMap (\k => TermAttribute k.keyField) r.key) [])))

||| The input relation of a kind of at least one input field, `<stem><K>Input(root, key, f1..fn)` keyed (root, key),
||| within its owner's rows of that kind (`<K>InputOf<Task|Group>`) and held by every one of them (`<K>InputHeld`),
||| so an owner of kind `k` has exactly one input row and no owner of another kind has one; its sequence fields each a
||| relation beside it (inputSeqOf); none for a kind of no field.
inputOf : JsonPath -> FlowValues -> FlowNames -> Name -> (s : FlowSigs) -> NodeIx s -> (o : InputOwner) -> (v : Value) -> Outcome (NodeInput o v)
inputOf at vs ns stem s n o (MkValue []) = Done NoInput
inputOf at vs ns stem s n o (MkValue (p :: ps)) = let k = nodeName s n in inputParts at vs k (p :: ps) `andThen` \(fs, qs) =>
    case clash (map (.name) fs ++ map fst qs) (inputShape o) [] of
      Found x => twice at stem ItemInputAttribute x
      Missing =>
        both (mintComposed at stem s (InputDecl n InputRelation))
             (both (mintComposed at stem s (InputDecl n InputOfOwner)) (mintComposed at stem s (InputDecl n InputHeld))) `andThen` \(rel, (ofC, heldC)) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        both (gatherAll (inputSeqOf at vs stem s n o rel) qs) (foundedOf at stem s n rel) `andThen` \(seqs, founded) =>
            let relation = composed (inputShape o) rel (inputKey o) inRoot (inputHeading o) (map field fs)
=======
        both (gatherAll (inputSeqOf at vs ns stem s n o rel) qs) (foundedOf at stem s n rel) `andThen` \(seqs, founded) =>
            let relation = composed (inputShape o) rel (inputKey o) (inRoot ns) (inputHeading o) (map field fs)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        both (gatherAll (inputSeqOf at vs ns stem s n o rel) qs) (foundedOf at stem s n rel) `andThen` \(seqs, founded) =>
            let relation = composed (inputShape o) rel (inputKey o) (inRoot ns) (inputHeading o) (map field fs)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        both (gatherAll (inputSeqOf at vs ns stem s n o rel) qs) (foundedOf at stem s n rel) `andThen` \(seqs, founded) =>
            let relation = composed (inputShape o) rel (inputKey o) (inRoot ns) (inputHeading o) (map field fs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                mine = sideOf (Composed (inputShape o)) rel (inputKey o) whole
                owner = sideOf (Fixed (ownerRelation o)) (ns.relation (ownerRelation o)) (ownerKey o) (ownerOfKind ns o k)
                cs = [ MkConstraint ofC Hidden (RuleInclusion mine owner)
                     , MkConstraint heldC Hidden (RuleInclusion owner mine) ] in
            Done (HasInput (MkTaskInput o rel fs relation (cs ++ concatMap (\(_, _, c) => c) seqs ++ founded)
                    (map (\(q, _, _) => q) seqs) (map (\(_, r, _) => r) seqs)))

||| Every node's input, by its index.
public export
record FlowInputs (0 s : FlowSigs) where
  constructor MkFlowInputs
  ofTasks  : FinVect s.nTasks (\i => NodeInput OfTask (taskAt s i).input)
  ofGroups : FinVect s.nGroups (\i => NodeInput OfGroup (groupAt s i).input)

export
inputAt : FlowInputs s -> (n : NodeIx s) -> NodeInput (nodeOwner n) (nodeInput s n)
inputAt ins (TaskIx i) = fvIndex i ins.ofTasks
inputAt ins (GroupIx i) = fvIndex i ins.ofGroups

||| The input relation a node's input holds, as a list of none or one.
export
heldInput : NodeInput o v -> List TaskInput
heldInput NoInput = []
heldInput (HasInput i) = [i]

||| Every input relation of a flow: the tasks', then the groups'.
export
inputsList : FlowInputs s -> List TaskInput
inputsList ins = concat (fvToList (\_, x => heldInput x) ins.ofTasks) ++ concat (fvToList (\_, x => heldInput x) ins.ofGroups)

||| A table over the indices below `n`, each slot made by `g`.
export
gatherFinVect : {n : Nat} -> {0 p : Fin n -> Type} -> ((i : Fin n) -> Outcome (p i)) -> Outcome (FinVect n p)
gatherFinVect {n = Z} _ = Done FVNil
gatherFinVect {n = S _} g =
  both (g FZ) (gatherFinVect {p = \j => p (FS j)} (\j => g (FS j))) `andThen` \(x, xs) => Done (FVCons x xs)

||| Every task kind's and group kind's input relation of a flow.
export
taskInputsOf : JsonPath -> FlowValues -> FlowNames -> (f : Flow) -> Outcome (FlowInputs f.sigs)
taskInputsOf at vs ns f = both ofTasks ofGroups `andThen` \(ts, gs) => Done (MkFlowInputs ts gs)
  where
    ofTasks : Outcome (FinVect f.sigs.nTasks (\i => NodeInput OfTask (taskAt f.sigs i).input))
    ofTasks = gatherFinVect {p = \i => NodeInput OfTask (taskAt f.sigs i).input} (\i => inputOf at vs ns f.stem f.sigs (TaskIx i) OfTask (taskAt f.sigs i).input)
    ofGroups : Outcome (FinVect f.sigs.nGroups (\i => NodeInput OfGroup (groupAt f.sigs i).input))
    ofGroups = gatherFinVect {p = \i => NodeInput OfGroup (groupAt f.sigs i).input} (\i => inputOf at vs ns f.stem f.sigs (GroupIx i) OfGroup (groupAt f.sigs i).input)

-- Outputs and typed failures ----------------------------------------------------------------------------------------

||| A sequence field of a kind's value: its name, its relation, and its element's attributes (at least one: a value's
||| `value`, or a tuple's).
public export
record OutputSeq where
  constructor MkOutputSeq
  field    : Name
  relation : Name
  elements : NonEmpty AttributeDesc

||| One arm of a kind's tagged field: an arm of no field (the owner's tag says all, so no relation), or an arm of fields
||| and the relation that holds them.
public export
data OutputArm : Type where
  BareArm  : (tag : Name) -> OutputArm
  FieldArm : (tag : Name) -> (relation : Name) -> (fields : NonEmpty AttributeDesc) -> OutputArm

export
armTag : OutputArm -> Name
armTag (BareArm t) = t
armTag (FieldArm t _ _) = t

export
armFields : OutputArm -> List AttributeDesc
armFields (BareArm _) = []
armFields (FieldArm _ _ fs) = neToList fs

||| A kind's tagged field: its name, its enumeration (the arms' tags), and its arms.
public export
record OutputTag where
  constructor MkOutputTag
  field : Name
  enumeration : Name
  arms : NonEmpty OutputArm

||| A kind's output or typed failure, when it has any field: its relation `<stem><Kind><Role>(root, task, o1..on[, t])`
||| keyed (root, task), its flat fields, its tagged fields (each one's tag a column of the owner, its arms' fields each
||| in the arm's relation), in field order, and its sequences.
public export
record TaskOutput where
  constructor MkTaskOutput
  relation     : Name
  fields       : List AttributeDesc
  tags         : List OutputTag
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  sequences    : List OutputSeq

||| What a kind's value lowers to, by the value: no relation for a value of no field, its owner relation otherwise.
public export
data LoweredValue : Value -> Type where
  NoValue : LoweredValue (MkValue [])
  HasValue : TaskOutput -> LoweredValue (MkValue (p :: ps))

||| What a kind's failure lowers to: no typed end for a kind that never fails with a value, its value's otherwise.
public export
data LoweredFailure : Failure -> Type where
  NoErrorEnd : LoweredFailure NeverFails
  ErrorEnd : LoweredValue v -> LoweredFailure (FailsWith v)

||| The owner relation a value holds, as a list of none or one.
export
heldValue : LoweredValue v -> List TaskOutput
heldValue NoValue = []
heldValue (HasValue o) = [o]

heldFailure : LoweredFailure x -> List TaskOutput
heldFailure NoErrorEnd = []
heldFailure (ErrorEnd v) = heldValue v

||| A value's flat fields, its tagged fields' arms (their fields flat), and its sequence fields.
outputParts : JsonPath -> FlowValues -> Value -> Outcome (List AttributeDesc, List (Name, NonEmpty Arm), List (Name, Element))
outputParts at vs v = go v.fields
  where
    go : List Payload -> Outcome (List AttributeDesc, List (Name, NonEmpty Arm), List (Name, Element))
    go [] = Done ([], [], [])
    go (Flat a :: rest) = both (flatField at vs a) (go rest) `andThen` \(f, (fs, ts, qs)) => Done (f :: fs, ts, qs)
    go (Tagged n arms :: rest) = go rest `andThen` \(fs, ts, qs) => Done (fs, (n, arms) :: ts, qs)
    go (Sequence n e :: rest) = go rest `andThen` \(fs, ts, qs) => Done (fs, ts, (n, e) :: qs)

||| A value owner's or an arm's key, (root, task).
ownerKey' : {s : ComposedShape} -> {auto 0 r : HasCol (Composed s) ColRoot} -> {auto 0 t : HasCol (Composed s) ColTask}
         -> NonEmpty (ColOf (Composed s))
ownerKey' = MkNonEmpty (MkCol ColRoot) [MkCol ColTask]

||| A sequence field `s` of a kind's value: `<stem><Kind><Role><S>(root, task, position, prior, e1..en)` keyed
||| (root, task, position), within its owner (`...Of`), its positions dense from 0 (`...Dense`: each position past 0
||| has its predecessor, `prior`, and the positive filter `position > 0` keeps the head out of the inclusion, so a contiguous
||| zero-rooted chain is every owner's). `prior` is its writer's, held to the position before by `...Prior` (0 at 0,
||| else position - prior = 1, an int8 difference of naturals, which never overflows), until the typer states that
||| position - 1 under position > 0 is a natural (N-CONSTR2), when it becomes a computed column.
seqOf : JsonPath -> FlowValues -> FlowNames -> Name -> (s : FlowSigs) -> KindIx s -> PayloadRole -> Name -> (Name, Element)
     -> Outcome (OutputSeq, RelationDesc, List ConstraintDesc)
seqOf at vs ns stem s kx role owner (n, e) = let k = kindName s kx in elementFields at vs k e `andThen` \es =>
  case clash (map (.name) (neToList es)) SSeq [] of
    Found x => twice at stem (ItemPayloadAttribute role SequencePart) x
    Missing =>
      both (both (mintComposed at stem s (SeqDecl kx role n SeqRelation)) (mintComposed at stem s (SeqDecl kx role n SeqOf)))
           (both (mintComposed at stem s (SeqDecl kx role n SeqDense)) (mintComposed at stem s (SeqDecl kx role n SeqPrior)))
      `andThen` \((rel, ofC), (denseC, priorC)) =>
          let nat = TypeScalar ScalarNatural
              zero = literalNatural 0
              one' = literalInt8 1
              successive = \r => ExprOr (MkNonEmpty
                (ExprAnd (MkNonEmpty (ExprCompare CompareEq (cell r ColPosition) zero) [ExprCompare CompareEq (cell r ColPrior) zero]))
                [ExprCompare CompareEq (ExprCompute FnSub [cell r ColPosition, cell r ColPrior]) one'])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              relation = composed SSeq rel (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) inRoot
=======
              relation = composed SSeq rel (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) (inRoot ns)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              relation = composed SSeq rel (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) (inRoot ns)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              relation = composed SSeq rel (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) (inRoot ns)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                (MkHeading (Caller sha256) (Caller sha256 :+ Caller nat :+ Caller nat :+ HNil)) (map field (neToList es))
              mine = \cols => sideOf (Composed SSeq) rel cols
              cs = [ MkConstraint ofC Hidden (RuleInclusion (mine ownerKey' whole) (sideOf (Composed SValueOwner) owner ownerKey' whole))
                   , MkConstraint denseC Hidden (RuleInclusion
                       (mine (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPrior]) (\r => [ExprCompare CompareGt (cell r ColPosition) zero]))
                       (mine (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) whole))
                   , MkConstraint priorC Hidden (tupleOn (Composed SSeq) rel successive) ] in
          Done (MkOutputSeq n rel es, relation, cs)

||| The value of role `role` of a kind `k` of at least one field. Its owner `<stem><Kind><Role>` sits beside exactly
||| the results of that end and kind: within them (`...OfResult`: the result's outcome this role's end, its kind `k`)
||| and held by every one (`...Held`), so a done task of `k` has exactly one output row and a task of another kind or
||| end none. A tagged field `t` of arms a1..an is the owner's column `t` of the enumeration `<stem><Kind><Role><T>`
||| (the arms' tags, in their order); the arms reference the owner's (root, task, t), which holds its primary key, so
||| grizzle builds the UNIQUE that target needs (Keys.targetKeyOf's HoldsPrimary). Each arm of fields is
||| `<stem><Kind><Role><T><Tag>(root, task, t, f1..fm)` keyed (root, task), its `t` this arm's tag (`...Tag`, a tuple
||| constraint), within the owner at that tag (`...Of`), and held by every owner of that tag (`...Held`), so an
||| owner's arm row exists exactly when its tag names it. A field (flat, tagged or an arm's) taking a reserved column
||| (`root`, `task`, or an arm's tag `t`, case aside) is refused as Twice.
export
taskOutputOf : JsonPath -> FlowValues -> FlowNames -> Name -> (s : FlowSigs) -> KindIx s -> PayloadRole -> (v : Value) -> Outcome (LoweredValue v)
taskOutputOf at vs ns stem s kx role (MkValue []) = Done NoValue
taskOutputOf at vs ns stem s kx role (MkValue (p :: ps)) = outputParts at vs (MkValue (p :: ps)) `andThen` \(fs, ts, qs) =>
    case clash (map (.name) fs ++ map fst ts) SValueOwner [] of
      Found x => twice at stem (ItemPayloadAttribute role FlatPart) x
      Missing =>
        both (mintComposed at stem s (ValueDecl kx role ValueRelation))
             (both (mintComposed at stem s (ValueDecl kx role ValueOfResult)) (mintComposed at stem s (ValueDecl kx role ValueHeld)))
        `andThen` \(rel, (inc, held)) =>
            both (gatherAll (seqOf at vs ns stem s kx role rel) qs)
                 (gatherAll (\(t, arms) => tagged rel t arms) ts `andThen` \tgs =>
                    Done (owner rel inc held fs (map (\(x, _, _, _) => x) tgs) (concatMap (\(_, e, _, _) => e) tgs)
                            (concatMap (\(_, _, r, _) => r) tgs) (concatMap (\(_, _, _, c) => c) tgs)))
              `andThen` \(sqs, o) => Done (HasValue ({ relations $= (++ map (\(_, r, _) => r) sqs)
                                                  , constraints $= (++ concatMap (\(_, _, c) => c) sqs)
                                                  , sequences := map (\(q, _, _) => q) sqs } o))
  where
    k : Name
    k = kindName s kx

    shaCols : {s : ComposedShape} -> Heading (\_ => ColSpec (Composed s)) (MkNonEmpty ColRoot [ColTask])
    shaCols = MkHeading (Caller sha256) (Caller sha256 :+ HNil)

    owner : Name -> Name -> Name -> List AttributeDesc -> List OutputTag -> List EnumerationDesc -> List RelationDesc
         -> List ConstraintDesc -> TaskOutput
    owner rel inc held fs tags es rs cs =
      let tagAttr = map (\t => MkBaseAttribute t.field (TypeEnum t.enumeration SubsetEvery) WritingCaller) tags
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          relation = composed SValueOwner rel ownerKey' inRoot shaCols (map field fs ++ tagAttr)
=======
          relation = composed SValueOwner rel ownerKey' (inRoot ns) shaCols (map field fs ++ tagAttr)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          relation = composed SValueOwner rel ownerKey' (inRoot ns) shaCols (map field fs ++ tagAttr)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          relation = composed SValueOwner rel ownerKey' (inRoot ns) shaCols (map field fs ++ tagAttr)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          ended = \r => [ ExprCompare CompareEq (cell r ColOutcome) (outcomeValue ns (roleHow role))
                        , ExprCompare CompareEq (cell r ColKind) (kindValue ns TaskKinds k) ]
          mine = sideOf (Composed SValueOwner) rel ownerKey' whole
          ofResult = MkConstraint inc Hidden (RuleInclusion mine (side ns RResult taskKey ended))
          heldBy = MkConstraint held Hidden (RuleInclusion (side ns RResult taskKey ended) mine) in
      MkTaskOutput rel fs tags es (relation :: rs) (ofResult :: heldBy :: cs) []

    -- A tagged field `t` of the owner `rel`: its tag, its enumeration, its arms' relations and their constraints.
    tagged : Name -> Name -> NonEmpty Arm -> Outcome (OutputTag, List EnumerationDesc, List RelationDesc, List ConstraintDesc)
    tagged rel t arms =
      mintComposed at stem s (TagEnumeration kx role t) `andThen` \enumName =>
      let tagType = TypeEnum enumName SubsetEvery
          tagValue = \a => ExprLiteral (ValueTyped tagType a.text) in
      gatherNE (\a => gatherAll (flatField at vs) a.attributes `andThen` \afs =>
          case clash (map (.name) afs) SArm [t] of
            Found x => twice at stem (ItemPayloadAttribute role ArmPart) x
            Missing => case afs of
              [] => Done (BareArm a.tag, [], [])
              (f0 :: frest) =>
                both (both (mintComposed at stem s (ArmDecl kx role t a.tag ArmRelation)) (mintComposed at stem s (ArmDecl kx role t a.tag ArmTag)))
                     (both (mintComposed at stem s (ArmDecl kx role t a.tag ArmOf)) (mintComposed at stem s (ArmDecl kx role t a.tag ArmHeld))) `andThen` \((armRel, tagC), (ofC, heldC)) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                    let relation = composed SArm armRel ownerKey' inRoot shaCols
=======
                    let relation = composed SArm armRel ownerKey' (inRoot ns) shaCols
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                    let relation = composed SArm armRel ownerKey' (inRoot ns) shaCols
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                    let relation = composed SArm armRel ownerKey' (inRoot ns) shaCols
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                     (MkBaseAttribute t tagType WritingCaller :: map field afs)
                        isTag : {0 sh : ComposedShape} -> Row (Composed sh) -> ExprDesc
                        isTag r = ExprCompare CompareEq (fieldCell r t) (tagValue a.tag)
                        cs = [ MkConstraint tagC Hidden (tupleOn (Composed SArm) armRel isTag)
                             , MkConstraint ofC Hidden (RuleInclusion (sideWith (Composed SArm) armRel ownerKey' [t] whole)
                                 (sideWith (Composed SValueOwner) rel ownerKey' [t] whole))
                             , MkConstraint heldC Hidden (RuleInclusion (sideOf (Composed SValueOwner) rel ownerKey' (\r => [isTag r]))
                                 (sideOf (Composed SArm) armRel ownerKey' whole)) ] in
                    Done (FieldArm a.tag armRel (MkNonEmpty f0 frest), [relation], cs))
        arms `andThen` \(MkNonEmpty p ps) =>
            let (MkNonEmpty a0 as) = neMap fst (MkNonEmpty p ps)
                enum = MkEnumeration enumName (ValuesOrdered (neMap (.tag) arms)) in
            Done (MkOutputTag t enumName (MkNonEmpty a0 as), [enum],
              concatMap (\(_, r, _) => r) (p :: ps), concatMap (\(_, _, c) => c) (p :: ps))

||| Every kind's output and typed failure, by its index.
public export
record FlowOutputs (0 s : FlowSigs) where
  constructor MkFlowOutputs
  outTasks  : FinVect s.nTasks (\i => LoweredValue (taskAt s i).output)
  outGroups : FinVect s.nGroups (\i => LoweredValue (groupAt s i).finish.output)
  outRoots  : FinVect (S s.nExtraRoots) (\i => LoweredValue (rootAt s i).finish.output)
  errTasks  : FinVect s.nTasks (\i => LoweredFailure (taskAt s i).failure)
  errGroups : FinVect s.nGroups (\i => LoweredFailure (groupAt s i).finish.failure)
  errRoots  : FinVect (S s.nExtraRoots) (\i => LoweredFailure (rootAt s i).finish.failure)

export
outputAt : FlowOutputs s -> (k : KindIx s) -> LoweredValue (kindOutput s k)
outputAt os (TaskKindIx i) = fvIndex i os.outTasks
outputAt os (GroupFinishIx i) = fvIndex i os.outGroups
outputAt os (RootFinishIx i) = fvIndex i os.outRoots

export
failureAt : FlowOutputs s -> (k : KindIx s) -> LoweredFailure (kindFailure s k)
failureAt os (TaskKindIx i) = fvIndex i os.errTasks
failureAt os (GroupFinishIx i) = fvIndex i os.errGroups
failureAt os (RootFinishIx i) = fvIndex i os.errRoots

||| Every output relation of a flow, then every typed failure's, each in kind order (tasks, groups, roots).
export
outputsList : FlowOutputs s -> List TaskOutput
outputsList os =
  concat (fvToList (\_, x => heldValue x) os.outTasks) ++ concat (fvToList (\_, x => heldValue x) os.outGroups) ++ concat (fvToList (\_, x => heldValue x) os.outRoots)
  ++ concat (fvToList (\_, x => heldFailure x) os.errTasks) ++ concat (fvToList (\_, x => heldFailure x) os.errGroups)
  ++ concat (fvToList (\_, x => heldFailure x) os.errRoots)

||| Every kind of a flow with its failure, in declaration order.
export
failureKinds : Flow -> List (Name, Failure)
failureKinds f = map (\k => (kindName f.sigs k, kindFailure f.sigs k)) (kinds f.sigs)

||| Every output and every typed failure of a flow.
export
taskOutputsOf : JsonPath -> FlowValues -> FlowNames -> (f : Flow) -> Outcome (FlowOutputs f.sigs)
taskOutputsOf at vs ns f =
  both (both outTasks (both outGroups outRoots)) (both errTasks (both errGroups errRoots))
  `andThen` \((ot, (og, or)), (et, (eg, er))) => Done (MkFlowOutputs ot og or et eg er)
  where
    out : KindIx f.sigs -> (v : Value) -> Outcome (LoweredValue v)
    out k v = taskOutputOf at vs ns f.stem f.sigs k PayloadOutput v
    errorOf : KindIx f.sigs -> (x : Failure) -> Outcome (LoweredFailure x)
    errorOf _ NeverFails = Done NoErrorEnd
    errorOf k (FailsWith v) = mapOutcome ErrorEnd (taskOutputOf at vs ns f.stem f.sigs k PayloadError v)
    outTasks : Outcome (FinVect f.sigs.nTasks (\i => LoweredValue (taskAt f.sigs i).output))
    outTasks = gatherFinVect (\i => out (TaskKindIx i) (taskAt f.sigs i).output)
    outGroups : Outcome (FinVect f.sigs.nGroups (\i => LoweredValue (groupAt f.sigs i).finish.output))
    outGroups = gatherFinVect (\i => out (GroupFinishIx i) (groupAt f.sigs i).finish.output)
    outRoots : Outcome (FinVect (S f.sigs.nExtraRoots) (\i => LoweredValue (rootAt f.sigs i).finish.output))
    outRoots = gatherFinVect (\i => out (RootFinishIx i) (rootAt f.sigs i).finish.output)
    errTasks : Outcome (FinVect f.sigs.nTasks (\i => LoweredFailure (taskAt f.sigs i).failure))
    errTasks = gatherFinVect (\i => errorOf (TaskKindIx i) (taskAt f.sigs i).failure)
    errGroups : Outcome (FinVect f.sigs.nGroups (\i => LoweredFailure (groupAt f.sigs i).finish.failure))
    errGroups = gatherFinVect (\i => errorOf (GroupFinishIx i) (groupAt f.sigs i).finish.failure)
    errRoots : Outcome (FinVect (S f.sigs.nExtraRoots) (\i => LoweredFailure (rootAt f.sigs i).finish.failure))
    errRoots = gatherFinVect (\i => errorOf (RootFinishIx i) (rootAt f.sigs i).finish.failure)
