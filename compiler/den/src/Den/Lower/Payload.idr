||| Den.Lower.Payload: a kind's input as a relation (PART 3, its first slice: flat fields). Each task kind whose
||| input holds fields gets (a group kind likewise, keyed by its group, within its Group)
|||
|||   <P><Task>Input(root, task, f1, ..., fn)   key (root, task)   in DenRoot
|||     <P><Task>InputOfTask: (root, task) within <P>Task(root, task) of kind Task; <P><Task>InputHeld: the reverse
|||
||| each field at its declared type, so a spawn's binds are typed by the heading they land in; outputs and typed
||| failures likewise beside their results (taskOutputOf). An input's sequence or tagged field and a field of literal
||| values are refused by name until they land; a field taking a reserved column is refused as Twice.
module Den.Lower.Payload

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema

%default total

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| Which value of a kind a relation holds: its output (written by its done ends) or its typed failure (by its failed
||| ends).
public export
data Role = OutputRole | ErrorRole

public export
roleWord : Role -> String
roleWord OutputRole = "Output"
roleWord ErrorRole = "Error"

roleWhat : Role -> String
roleWhat OutputRole = "output"
roleWhat ErrorRole = "error"

||| The end whose result a role's row stands beside.
export
roleHow : Role -> OutcomeHow
roleHow OutputRole = Done_
roleHow ErrorRole = Failed_

||| The first of the columns a composed shape reserves (den's own, beside the author's) some field takes, as
||| PostgreSQL compares unquoted identifiers (case aside), and any more the site names.
clash : List Name -> ComposedShape -> List Name -> Lookup Name
clash names s more = findFirst (\x => any (\n => caseless n.text == caseless x.text) names)
                       (map colName (neToList (composedCols s)) ++ more)

||| A field taking a column den reserves, refused as Twice at the flow (an author's error, never an unlowered form).
twice : JsonPath -> Name -> String -> Name -> Outcome a
twice at stem what x = Refused (MkNonEmpty (denRefusal at stem (DTwice what x)) [])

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

ownerWord : InputOwner -> String
ownerWord OfTask = "Task"
ownerWord OfGroup = "Group"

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
inputHeading OfTask = MkHeading (Caller sha256) [Caller sha256]
inputHeading OfGroup = MkHeading (Caller sha256) [Caller sha256]

||| A task kind's or a group kind's input relation: the kind, what its rows are keyed by beside the root, its name,
||| its fields in declaration order, and its declarations.
public export
record TaskInput where
  constructor MkTaskInput
  task        : Name
  owner       : InputOwner
  relation    : Name
  fields      : List AttributeDesc
  declared    : RelationDesc
  constraints : List ConstraintDesc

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

fieldOf : JsonPath -> Name -> Payload -> Outcome AttributeDesc
fieldOf at t (Flat (MkFlowAttr n (Typed ty))) = Done (MkAttribute n ty)
fieldOf at t (Flat (MkFlowAttr n (Handles _))) =
  refuse at ("den kind " ++ t.text ++ "'s input field " ++ n.text ++ " of literal values")
fieldOf at t (Sequence n _) = refuse at ("den kind " ++ t.text ++ "'s input sequence field " ++ n.text)
fieldOf at t (Tagged n _) = refuse at ("den kind " ++ t.text ++ "'s input tagged field " ++ n.text)

||| The input relation of a kind of at least one input field, `<stem><K>Input(root, key, f1..fn)` keyed (root, key),
||| within its owner's rows of that kind (`<K>InputOf<Task|Group>`) and held by every one of them (`<K>InputHeld`),
||| so an owner of kind `k` has exactly one input row and no owner of another kind has one; none for a kind of no field.
inputOf : JsonPath -> FlowNames -> Name -> Name -> InputOwner -> Value -> Outcome (Lookup TaskInput)
inputOf at ns stem k o v = case v.fields of
  [] => Done Missing
  (_ :: _) => gatherAll (fieldOf at k) v.fields `andThen` \fs =>
    case clash (map (.name) fs) (inputShape o) [] of
      Found x => twice at stem "input attribute" x
      Missing => gatherAll (mintComposed at stem) [k.text ++ "Input", k.text ++ "InputOf" ++ ownerWord o, k.text ++ "InputHeld"]
        `andThen` \names => case names of
          [rel, ofC, heldC] =>
            let relation = composed (inputShape o) rel (inputKey o) inRoot (inputHeading o) (map field fs)
                mine = sideOf (Composed (inputShape o)) rel (inputKey o) whole
                owner = sideOf (Fixed (ownerRelation o)) (ns.relation (ownerRelation o)) (ownerKey o) (ownerOfKind ns o k)
                cs = [ MkConstraint ofC Hidden (RuleInclusion mine owner)
                     , MkConstraint heldC Hidden (RuleInclusion owner mine) ] in
            Done (Found (MkTaskInput k o rel fs relation cs))
          _ => Internal (MkIce InDenLower (LengthsDiffer PairNames (SubjectNode at)))

||| Every task kind's and group kind's input relation of a flow.
export
taskInputsOf : JsonPath -> FlowNames -> Flow -> Outcome (List TaskInput)
taskInputsOf at ns f =
  both (gatherAll (\t => inputOf at ns f.stem t.name OfTask t.input) f.tasks)
       (gatherAll (\g => inputOf at ns f.stem g.name OfGroup g.input) f.groups) `andThen` \(ts, gs) =>
  Done (concatMap found (ts ++ gs))
  where
    found : Lookup TaskInput -> List TaskInput
    found (Found x) = [x]
    found Missing = []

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
||| keyed (root, task), its flat fields, at most one tagged field `t` (its tag a column of the owner, its arms' fields
||| each in the arm's relation) and its sequences. Two tagged fields of one value are refused by name.
public export
record TaskOutput where
  constructor MkTaskOutput
  role         : Role
  kind         : Name
  relation     : Name
  fields       : List AttributeDesc
  tagged       : Lookup OutputTag
  enumerations : List EnumerationDesc
  relations    : List RelationDesc
  constraints  : List ConstraintDesc
  sequences    : List OutputSeq

flatField : JsonPath -> Name -> String -> PayloadAttribute -> Outcome AttributeDesc
flatField at k what (MkFlowAttr n (Typed ty)) = Done (MkAttribute n ty)
flatField at k what (MkFlowAttr n (Handles _)) =
  refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " field " ++ n.text ++ " of literal values")

||| A value's flat fields, its tagged fields' arms (their fields flat), and its sequence fields.
outputParts : JsonPath -> Name -> String -> Value -> Outcome (List AttributeDesc, List (Name, NonEmpty Arm), List (Name, Element))
outputParts at k what v = go v.fields
  where
    go : List Payload -> Outcome (List AttributeDesc, List (Name, NonEmpty Arm), List (Name, Element))
    go [] = Done ([], [], [])
    go (Flat a :: rest) = both (flatField at k what a) (go rest) `andThen` \(f, (fs, ts, qs)) => Done (f :: fs, ts, qs)
    go (Tagged n arms :: rest) = go rest `andThen` \(fs, ts, qs) => Done (fs, (n, arms) :: ts, qs)
    go (Sequence n e :: rest) = go rest `andThen` \(fs, ts, qs) => Done (fs, ts, (n, e) :: qs)

||| A sequence field's element as the attributes of its relation: a value is den's one column `value`; a tuple its
||| attributes (flat).
elementFields : JsonPath -> Name -> Element -> Outcome (NonEmpty AttributeDesc)
elementFields at k (SeqValue t) =
  flatField at k "sequence element" (MkFlowAttr (colName ColValue) t) `andThen` \a => Done (MkNonEmpty a [])
elementFields at k (SeqTuple (MkNonEmpty a as)) =
  both (flatField at k "sequence element" a) (gatherAll (flatField at k "sequence element") as) `andThen` \(x, xs) =>
  Done (MkNonEmpty x xs)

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
seqOf : JsonPath -> FlowNames -> Name -> Role -> Name -> Name -> (Name, Element)
     -> Outcome (OutputSeq, RelationDesc, List ConstraintDesc)
seqOf at ns stem role k owner (n, e) = elementFields at k e `andThen` \es =>
  case clash (map (.name) (neToList es)) SSeq [] of
    Found x => twice at stem (roleWhat role ++ " sequence attribute") x
    Missing =>
      let base = k.text ++ roleWord role ++ capitalised n in
      gatherAll (mintComposed at stem) [base, base ++ "Of", base ++ "Dense", base ++ "Prior"] `andThen` \names => case names of
        [rel, ofC, denseC, priorC] =>
          let nat = TypeScalar ScalarNatural
              zero = ExprLiteral (ValueTyped nat "0")
              one' = ExprLiteral (ValueTyped (TypeScalar ScalarInt8) "1")
              successive = \r => ExprOr (MkNonEmpty
                (ExprAnd (MkNonEmpty (ExprCompare CompareEq (cell r ColPosition) zero) [ExprCompare CompareEq (cell r ColPrior) zero]))
                [ExprCompare CompareEq (ExprCompute FnSub [cell r ColPosition, cell r ColPrior]) one'])
              relation = composed SSeq rel (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) inRoot
                (MkHeading (Caller sha256) [Caller sha256, Caller nat, Caller nat]) (map field (neToList es))
              mine = \cols => sideOf (Composed SSeq) rel cols
              cs = [ MkConstraint ofC Hidden (RuleInclusion (mine ownerKey' whole) (sideOf (Composed SValueOwner) owner ownerKey' whole))
                   , MkConstraint denseC Hidden (RuleInclusion
                       (mine (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPrior]) (\r => [ExprCompare CompareGt (cell r ColPosition) zero]))
                       (mine (MkNonEmpty (MkCol ColRoot) [MkCol ColTask, MkCol ColPosition]) whole))
                   , MkConstraint priorC Hidden (tupleOn (Composed SSeq) rel successive) ] in
          Done (MkOutputSeq n rel es, relation, cs)
        _ => Internal (MkIce InDenLower (LengthsDiffer PairNames (SubjectNode at)))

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
taskOutputOf : JsonPath -> FlowNames -> Name -> Role -> Name -> Value -> Outcome (Lookup TaskOutput)
taskOutputOf at ns stem role k v = case v.fields of
  [] => Done Missing
  (_ :: _) => outputParts at k (roleWhat role) v `andThen` \(fs, ts, qs) =>
    case clash (map (.name) fs ++ map fst ts) SValueOwner [] of
      Found x => twice at stem (roleWhat role ++ " attribute") x
      Missing =>
        gatherAll (mintComposed at stem) [k.text ++ roleWord role, k.text ++ roleWord role ++ "OfResult", k.text ++ roleWord role ++ "Held"]
        `andThen` \names => case names of
          [rel, inc, held] =>
            both (gatherAll (seqOf at ns stem role k rel) qs) (case ts of
                [] => Done (owner rel inc held fs Missing [] [] [])
                [(t, arms)] => tagged rel inc held fs t arms
                (_ :: (t, _) :: _) => refuse at ("den kind " ++ k.text ++ "'s second tagged " ++ roleWhat role ++ " field " ++ t.text))
              `andThen` \(sqs, o) => Done (Found ({ relations $= (++ map (\(_, r, _) => r) sqs)
                                                  , constraints $= (++ concatMap (\(_, _, c) => c) sqs)
                                                  , sequences := map (\(q, _, _) => q) sqs } o))
          _ => Internal (MkIce InDenLower (LengthsDiffer PairNames (SubjectNode at)))
  where
    shaCols : {s : ComposedShape} -> Heading (\_ => ColSpec (Composed s)) (MkNonEmpty ColRoot [ColTask])
    shaCols = MkHeading (Caller sha256) [Caller sha256]

    owner : Name -> Name -> Name -> List AttributeDesc -> Lookup OutputTag -> List EnumerationDesc -> List RelationDesc
         -> List ConstraintDesc -> TaskOutput
    owner rel inc held fs tag es rs cs =
      let tagAttr = lookupElim [] (\t => [MkBaseAttribute t.field (TypeEnum t.enumeration SubsetEvery) WritingCaller]) tag
          relation = composed SValueOwner rel ownerKey' inRoot shaCols (map field fs ++ tagAttr)
          ended = \r => [ ExprCompare CompareEq (cell r ColOutcome) (outcomeValue ns (roleHow role))
                        , ExprCompare CompareEq (cell r ColKind) (kindValue ns TaskKinds k) ]
          mine = sideOf (Composed SValueOwner) rel ownerKey' whole
          ofResult = MkConstraint inc Hidden (RuleInclusion mine (side ns RResult taskKey ended))
          heldBy = MkConstraint held Hidden (RuleInclusion (side ns RResult taskKey ended) mine) in
      MkTaskOutput role k rel fs tag es (relation :: rs) (ofResult :: heldBy :: cs) []

    tagged : Name -> Name -> Name -> List AttributeDesc -> Name -> NonEmpty Arm -> Outcome TaskOutput
    tagged rel inc held fs t arms =
      let base = k.text ++ roleWord role ++ capitalised t in
      mintComposed at stem base `andThen` \enumName =>
      let tagType = TypeEnum enumName SubsetEvery
          tagValue = \a => ExprLiteral (ValueTyped tagType a.text) in
      gatherAll (\a => gatherAll (flatField at k (roleWhat role ++ " arm")) a.attributes `andThen` \afs =>
          case clash (map (.name) afs) SArm [t] of
            Found x => twice at stem (roleWhat role ++ " arm attribute") x
            Missing => case afs of
              [] => Done (BareArm a.tag, the (List RelationDesc) [], the (List ConstraintDesc) [])
              (f0 :: frest) =>
                let armBase = base ++ a.tag.text in
                gatherAll (mintComposed at stem) [armBase, armBase ++ "Tag", armBase ++ "Of", armBase ++ "Held"] `andThen` \ns' =>
                case ns' of
                  [armRel, tagC, ofC, heldC] =>
                    let relation = composed SArm armRel ownerKey' inRoot shaCols
                                     (MkBaseAttribute t tagType WritingCaller :: map field afs)
                        isTag : {0 sh : ComposedShape} -> Row (Composed sh) -> ExprDesc
                        isTag r = ExprCompare CompareEq (fieldCell r t) (tagValue a.tag)
                        cs = [ MkConstraint tagC Hidden (tupleOn (Composed SArm) armRel isTag)
                             , MkConstraint ofC Hidden (RuleInclusion (sideWith (Composed SArm) armRel ownerKey' [t] whole)
                                 (sideWith (Composed SValueOwner) rel ownerKey' [t] whole))
                             , MkConstraint heldC Hidden (RuleInclusion (sideOf (Composed SValueOwner) rel ownerKey' (\r => [isTag r]))
                                 (sideOf (Composed SArm) armRel ownerKey' whole)) ] in
                    Done (FieldArm a.tag armRel (MkNonEmpty f0 frest), [relation], cs)
                  _ => Internal (MkIce InDenLower (LengthsDiffer PairNames (SubjectNode at))))
        (neToList arms) `andThen` \parts => case parts of
          [] => Internal (MkIce InDenLower (WasEmpty (EmptyOf MArm) (SubjectNode at)))
          (p :: ps) =>
            let (MkNonEmpty a0 as) = neMap fst (MkNonEmpty p ps)
                enum = MkEnumeration enumName (ValuesOrdered (neMap (.tag) arms)) in
            Done (owner rel inc held fs (Found (MkOutputTag t enumName (MkNonEmpty a0 as))) [enum]
              (concatMap (\(_, r, _) => r) (p :: ps)) (concatMap (\(_, _, c) => c) (p :: ps)))

||| Every kind of a flow with its output: each task kind, each group's and each root's finish.
export
outputKinds : Flow -> List (Name, Value)
outputKinds f = map (\t => (t.name, t.output)) f.tasks ++ map (\g => (g.finish.kind, g.finish.output)) f.groups
             ++ map (\r => (r.finish.kind, r.finish.output)) (neToList f.roots)

||| Every kind of a flow with its failure: each task kind, each group's and each root's finish.
export
failureKinds : Flow -> List (Name, Failure)
failureKinds f = map (\t => (t.name, t.failure)) f.tasks ++ map (\g => (g.finish.kind, g.finish.failure)) f.groups
              ++ map (\r => (r.finish.kind, r.finish.failure)) (neToList f.roots)

||| Every output and every typed failure of a flow.
export
taskOutputsOf : JsonPath -> FlowNames -> Flow -> Outcome (List TaskOutput)
taskOutputsOf at ns f =
  both (gatherAll (\(k, v) => taskOutputOf at ns f.stem OutputRole k v) (outputKinds f))
       (gatherAll errorOf (failureKinds f)) `andThen` \(os, es) =>
  Done (concatMap (\l => case l of { Found x => [x]; Missing => [] }) (os ++ es))
  where
    errorOf : (Name, Failure) -> Outcome (Lookup TaskOutput)
    errorOf (_, NeverFails) = Done Missing
    errorOf (k, FailsWith v) = taskOutputOf at ns f.stem ErrorRole k v
