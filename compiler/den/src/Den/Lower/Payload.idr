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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema

%default total

aRoot, aTask : Name
aRoot = word "root"
aTask = word "task"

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
roleHow : Role -> How
roleHow OutputRole = Done_
roleHow ErrorRole = Failed_

||| The first of `reserved` some field takes, as PostgreSQL compares unquoted identifiers (case aside).
clash : List Name -> List Name -> Lookup Name
clash names reserved = findFirst (\x => any (\n => caseless n.text == caseless x.text) names) reserved

||| A field taking a column den reserves, refused as Twice at the flow (an author's error, never an unlowered form).
twice : JsonPath -> Name -> String -> Name -> Outcome a
twice at stem what x = Refused (MkNonEmpty (denRefusal at stem (DTwice what x)) [])

||| A kind's own literal, of the kind enumeration its owner relation holds.
kindValue : FlowNames -> DenEnumeration -> Name -> ExprDesc
kindValue ns e k = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration e) SubsetEvery) k.text)

-- Inputs ------------------------------------------------------------------------------------------------------------

||| A task kind's or a group kind's input relation: the kind, the attribute its rows are keyed by beside the root
||| (`task` for a task, `group` for a group), its name, its fields in declaration order, and its declarations.
public export
record TaskInput where
  constructor MkTaskInput
  task        : Name
  keyAttr     : Name
  relation    : Name
  fields      : List AttributeDesc
  declared    : RelationDesc
  constraints : List ConstraintDesc

fieldOf : JsonPath -> Name -> Payload -> Outcome AttributeDesc
fieldOf at t (Flat (MkFlowAttr n (Typed ty))) = Done (MkAttribute n ty)
fieldOf at t (Flat (MkFlowAttr n (Handles _))) =
  refuse at ("den kind " ++ t.text ++ "'s input field " ++ n.text ++ " of literal values")
fieldOf at t (Sequence n _) = refuse at ("den kind " ++ t.text ++ "'s input sequence field " ++ n.text)
fieldOf at t (Tagged n _) = refuse at ("den kind " ++ t.text ++ "'s input tagged field " ++ n.text)

aGroup, aKind : Name
aGroup = word "group"
aKind = word "kind"

||| The input relation of a kind of at least one input field, `<stem><K>Input(root, key, f1..fn)` keyed (root, key),
||| within its owner's rows of that kind (`<K>InputOf<Task|Group>`) and held by every one of them (`<K>InputHeld`),
||| so an owner of kind `k` has exactly one input row and no owner of another kind has one; none for a kind of no field.
inputOf : JsonPath -> FlowNames -> Name -> Name -> Name -> DenRelation -> DenEnumeration -> String -> Value
       -> Outcome (Lookup TaskInput)
inputOf at ns stem k keyAttr owner kinds ownerWord v = case v.fields of
  [] => Done Missing
  (_ :: _) => gatherAll (fieldOf at k) v.fields `andThen` \fs =>
    case clash (map (.name) fs) [aRoot, keyAttr] of
      Found x => twice at stem "input attribute" x
      Missing => gatherAll (mintComposed at stem) [k.text ++ "Input", k.text ++ "InputOf" ++ ownerWord, k.text ++ "InputHeld"]
        `andThen` \names => case names of
          [rel, ofC, heldC] =>
            let key = MkNonEmpty aRoot [keyAttr]
                attr = \n, ty => MkBaseAttribute n ty WritingCaller
                sha = TypeScalar ScalarSha256
                relation = MkRelation rel key (DefinitionBase (WriteMutable rootLockGroup)
                             (MkNonEmpty (attr aRoot sha) (attr keyAttr sha :: map (\f => attr f.name f.type) fs)))
                ofKind = [ExprCompare CompareEq (ExprRow aKind) (kindValue ns kinds k)]
                side = \r, w => MkSide r (MkNonEmpty (TermAttribute aRoot) [TermAttribute keyAttr]) w
                cs = [ MkConstraint ofC Hidden (RuleInclusion (side rel []) (side (ns.relation owner) ofKind))
                     , MkConstraint heldC Hidden (RuleInclusion (side (ns.relation owner) ofKind) (side rel [])) ] in
            Done (Found (MkTaskInput k keyAttr rel fs relation cs))
          _ => Internal (MkIce InDenLower (LengthsDiffer PairNames (SubjectNode at)))

||| Every task kind's and group kind's input relation of a flow.
export
taskInputsOf : JsonPath -> FlowNames -> Flow -> Outcome (List TaskInput)
taskInputsOf at ns f =
  both (gatherAll (\t => inputOf at ns f.stem t.name aTask RTask ETaskKind "Task" t.input) f.tasks)
       (gatherAll (\g => inputOf at ns f.stem g.name aGroup RGroup EGroupKind "Group" g.input) f.groups) `andThen` \(ts, gs) =>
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

aPosition, aPrior, aValue : Name
aPosition = word "position"
aPrior = word "prior"
aValue = word "value"

||| A side of (root, task, extra...) of `r`, under `w`.
keySide : Name -> List Name -> List ExprDesc -> SideDesc
keySide r extra w = MkSide r (MkNonEmpty (TermAttribute aRoot) (map TermAttribute (aTask :: extra))) w

||| A sequence field's element as the attributes of its relation: a value is the one attribute `value`; a tuple its
||| attributes (flat).
elementFields : JsonPath -> Name -> Element -> Outcome (NonEmpty AttributeDesc)
elementFields at k (SeqValue t) = flatField at k "sequence element" (MkFlowAttr aValue t) `andThen` \a => Done (MkNonEmpty a [])
elementFields at k (SeqTuple (MkNonEmpty a as)) =
  both (flatField at k "sequence element" a) (gatherAll (flatField at k "sequence element") as) `andThen` \(x, xs) =>
  Done (MkNonEmpty x xs)

||| A sequence field `s` of a kind's value: `<stem><Kind><Role><S>(root, task, position, prior, e1..en)` keyed
||| (root, task, position), within its owner (`...Of`), its positions dense from 0 (`...Dense`: each position past 0
||| has its predecessor, `prior`, and the positive filter `position > 0` keeps the head out of the inclusion, so a contiguous
||| zero-rooted chain is every owner's). `prior` is its writer's, held to the position before by `...Prior` (0 at 0,
||| else position - prior = 1, an int8 difference of naturals, which never overflows), until the typer states that
||| position - 1 under position > 0 is a natural (N-CONSTR2), when it becomes a computed column.
seqOf : JsonPath -> FlowNames -> Name -> Role -> Name -> Name -> (Name, Element)
     -> Outcome (OutputSeq, RelationDesc, List ConstraintDesc)
seqOf at ns stem role k owner (n, e) = elementFields at k e `andThen` \es =>
  case clash (map (.name) (neToList es)) [aRoot, aTask, aPosition, aPrior] of
    Found x => twice at stem (roleWhat role ++ " sequence attribute") x
    Missing =>
      let base = k.text ++ roleWord role ++ capitalised n in
      gatherAll (mintComposed at stem) [base, base ++ "Of", base ++ "Dense", base ++ "Prior"] `andThen` \names => case names of
        [rel, ofC, denseC, priorC] =>
          let nat = TypeScalar ScalarNatural
              sha = TypeScalar ScalarSha256
              attr = \a, ty => MkBaseAttribute a ty WritingCaller
              zero = ExprLiteral (ValueTyped nat "0")
              one' = ExprLiteral (ValueTyped (TypeScalar ScalarInt8) "1")
              successive = ExprOr (MkNonEmpty
                (ExprAnd (MkNonEmpty (ExprCompare CompareEq (ExprRow aPosition) zero) [ExprCompare CompareEq (ExprRow aPrior) zero]))
                [ExprCompare CompareEq (ExprCompute FnSub [ExprRow aPosition, ExprRow aPrior]) one'])
              relation = MkRelation rel (MkNonEmpty aRoot [aTask, aPosition]) (DefinitionBase (WriteMutable rootLockGroup)
                (MkNonEmpty (attr aRoot sha) ([attr aTask sha, attr aPosition nat, attr aPrior nat]
                  ++ map (\f => attr f.name f.type) (neToList es))))
              cs = [ MkConstraint ofC Hidden (RuleInclusion (keySide rel [] []) (keySide owner [] []))
                   , MkConstraint denseC Hidden (RuleInclusion
                       (keySide rel [aPrior] [ExprCompare CompareGt (ExprRow aPosition) zero]) (keySide rel [aPosition] []))
                   , MkConstraint priorC Hidden (RuleTuple rel successive) ] in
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
    case clash (map (.name) fs ++ map fst ts) [aRoot, aTask] of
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
    key : NonEmpty Name
    key = MkNonEmpty aRoot [aTask]
    sha : TypeDesc
    sha = TypeScalar ScalarSha256
    attr : Name -> TypeDesc -> BaseAttributeDesc
    attr n ty = MkBaseAttribute n ty WritingCaller
    side : Name -> List Name -> List ExprDesc -> SideDesc
    side r extra w = MkSide r (MkNonEmpty (TermAttribute aRoot) (map TermAttribute (aTask :: extra))) w

    owner : Name -> Name -> Name -> List AttributeDesc -> Lookup OutputTag -> List EnumerationDesc -> List RelationDesc
         -> List ConstraintDesc -> TaskOutput
    owner rel inc held fs tag es rs cs =
      let tagAttr = lookupElim [] (\t => [attr t.field (TypeEnum t.enumeration SubsetEvery)]) tag
          relation = MkRelation rel key (DefinitionBase (WriteMutable rootLockGroup)
                       (MkNonEmpty (attr aRoot sha) (attr aTask sha :: map (\f => attr f.name f.type) fs ++ tagAttr)))
          ended = [ ExprCompare CompareEq (ExprRow (word "outcome")) (outcomeValue ns (roleHow role))
                  , ExprCompare CompareEq (ExprRow aKind) (kindValue ns ETaskKind k) ]
          ofResult = MkConstraint inc Hidden (RuleInclusion (side rel [] []) (side (ns.relation RResult) [] ended))
          heldBy = MkConstraint held Hidden (RuleInclusion (side (ns.relation RResult) [] ended) (side rel [] [])) in
      MkTaskOutput role k rel fs tag es (relation :: rs) (ofResult :: heldBy :: cs) []

    tagged : Name -> Name -> Name -> List AttributeDesc -> Name -> NonEmpty Arm -> Outcome TaskOutput
    tagged rel inc held fs t arms =
      let base = k.text ++ roleWord role ++ capitalised t in
      mintComposed at stem base `andThen` \enumName =>
      let tagType = TypeEnum enumName SubsetEvery
          tagValue = \a => ExprLiteral (ValueTyped tagType a.text) in
      gatherAll (\a => gatherAll (flatField at k (roleWhat role ++ " arm")) a.attributes `andThen` \afs =>
          case clash (map (.name) afs) [aRoot, aTask, t] of
            Found x => twice at stem (roleWhat role ++ " arm attribute") x
            Missing => case afs of
              [] => Done (BareArm a.tag, [], [])
              (f0 :: frest) =>
                let armBase = base ++ a.tag.text in
                gatherAll (mintComposed at stem) [armBase, armBase ++ "Tag", armBase ++ "Of", armBase ++ "Held"] `andThen` \ns' =>
                case ns' of
                  [armRel, tagC, ofC, heldC] =>
                    let relation = MkRelation armRel key (DefinitionBase (WriteMutable rootLockGroup)
                                     (MkNonEmpty (attr aRoot sha) (attr aTask sha :: attr t tagType :: map (\f => attr f.name f.type) afs)))
                        isTag = ExprCompare CompareEq (ExprRow t) (tagValue a.tag)
                        cs = [ MkConstraint tagC Hidden (RuleTuple armRel isTag)
                             , MkConstraint ofC Hidden (RuleInclusion (side armRel [t] []) (side rel [t] []))
                             , MkConstraint heldC Hidden (RuleInclusion (side rel [] [isTag]) (side armRel [] [])) ] in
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
