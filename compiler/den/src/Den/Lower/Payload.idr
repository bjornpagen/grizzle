||| Den.Lower.Payload: a task kind's input as a relation (PART 3, its first slice: flat fields). Each task kind whose
||| input holds fields gets
|||
|||   <P><Task>Input(root, task, f1, ..., fn)   key (root, task)   in DenRoot, insert-only by its writers
|||     <P><Task>InputOfTask: (root, task) ⊆ <P>Task(root, task)
|||
||| each field at its declared type, so a spawn's binds are typed by the heading they land in. A sequence or a tagged
||| field (PART 3's later relations, keyed by the owner and its position or tag), and a field of literal values, are
||| refused by name until they land; a field named `root` or `task` is refused (Twice).
module Den.Lower.Payload

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names

%default total

aRoot, aTask : Name
aRoot = word "root"
aTask = word "task"

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| A task kind's input relation: its name, its fields in declaration order, and its declarations.
public export
record TaskInput where
  constructor MkTaskInput
  task       : Name
  relation   : Name
  fields     : List AttributeDesc
  declared   : RelationDesc
  inclusion  : ConstraintDesc

fieldOf : JsonPath -> Name -> Payload -> Outcome AttributeDesc
fieldOf at t (Flat (MkFlowAttr n (Typed ty))) = Done (MkAttribute n ty)
fieldOf at t (Flat (MkFlowAttr n (Handles _))) =
  refuse at ("den task " ++ t.text ++ "'s input field " ++ n.text ++ " of literal values")
fieldOf at t (Sequence n _) = refuse at ("den task " ++ t.text ++ "'s input sequence field " ++ n.text)
fieldOf at t (Tagged n _) = refuse at ("den task " ++ t.text ++ "'s input tagged field " ++ n.text)

||| The input relation of a task kind of at least one input field; none for one of no field.
export
taskInputOf : JsonPath -> FlowNames -> Name -> TaskKind -> Outcome (Lookup TaskInput)
taskInputOf at ns stem t = case t.input.fields of
  [] => Done Missing
  (_ :: _) => gatherAll (fieldOf at t.name) t.input.fields `andThen` \fs =>
    case filter (\x => any (\f => f.name == x) fs) [aRoot, aTask] of
      (x :: _) => Refused (MkNonEmpty (denRefusal at stem (DTwice "task input attribute" x)) [])
      [] => mintTaskInput at stem t.name `andThen` \(rel, inc) =>
        let key = MkNonEmpty aRoot [aTask]
            attr = \n, ty => MkBaseAttribute n ty WritingCaller
            sha = TypeScalar ScalarSha256
            relation = MkRelation rel key (DefinitionBase (WriteMutable rootLockGroup)
                         (MkNonEmpty (attr aRoot sha) (attr aTask sha :: map (\f => attr f.name f.type) fs)))
            side = \r => MkSide r (neMap TermAttribute key) []
            constraint = MkConstraint inc Hidden (RuleInclusion (side rel) (side (ns.relation RTask))) in
        Done (Found (MkTaskInput t.name rel fs relation constraint))

||| Every task kind's input relation of a flow.
export
taskInputsOf : JsonPath -> FlowNames -> Flow -> Outcome (List TaskInput)
taskInputsOf at ns f = gatherAll (taskInputOf at ns f.stem) f.tasks `andThen` \ls => Done (concatMap found ls)
  where
    found : Lookup TaskInput -> List TaskInput
    found (Found x) = [x]
    found Missing = []

||| A task kind's output relation (a task's or a finish's): its name, its fields, and its declarations.
public export
record TaskOutput where
  constructor MkTaskOutput
  kind       : Name
  relation   : Name
  fields     : List AttributeDesc
  declared   : RelationDesc
  inclusion  : ConstraintDesc

||| The fields of a value, flat only in this slice.
export
flatFields : JsonPath -> Name -> String -> Value -> Outcome (List AttributeDesc)
flatFields at k what v = gatherAll field v.fields `andThen` \fs =>
    case filter (\x => any (\f => f.name == x) fs) [aRoot, aTask] of
      (x :: _) => Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented ("den kind " ++ k.text ++ "'s " ++ what ++ " field named " ++ x.text))) [])
      [] => Done fs
  where
    field : Payload -> Outcome AttributeDesc
    field (Flat (MkFlowAttr n (Typed ty))) = Done (MkAttribute n ty)
    field (Flat (MkFlowAttr n (Handles _))) = refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " field " ++ n.text ++ " of literal values")
    field (Sequence n _) = refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " sequence field " ++ n.text)
    field (Tagged n _) = refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " tagged field " ++ n.text)

||| The output relation of a kind of at least one output field, `<stem><Kind>Output(root, task, f1..fn)` keyed
||| (root, task), in DenRoot, within the kind's results (`<Kind>OutputOfResult`: (root, task) within Result).
export
taskOutputOf : JsonPath -> FlowNames -> Name -> Name -> Value -> Outcome (Lookup TaskOutput)
taskOutputOf at ns stem k v = case v.fields of
  [] => Done Missing
  (_ :: _) => flatFields at k "output" v `andThen` \fs => mintTaskOutput at stem k `andThen` \(rel, inc) =>
    let key = MkNonEmpty aRoot [aTask]
        attr = \n, ty => MkBaseAttribute n ty WritingCaller
        sha = TypeScalar ScalarSha256
        relation = MkRelation rel key (DefinitionBase (WriteMutable rootLockGroup)
                     (MkNonEmpty (attr aRoot sha) (attr aTask sha :: map (\f => attr f.name f.type) fs)))
        side = \r => MkSide r (neMap TermAttribute key) []
        constraint = MkConstraint inc Hidden (RuleInclusion (side rel) (side (ns.relation RResult))) in
    Done (Found (MkTaskOutput k rel fs relation constraint))

||| Every kind of a flow with its output: each task kind, each group's and each root's finish.
export
outputKinds : Flow -> List (Name, Value)
outputKinds f = map (\t => (t.name, t.output)) f.tasks ++ map (\g => (g.finish.kind, g.finish.output)) f.groups
             ++ map (\r => (r.finish.kind, r.finish.output)) (neToList f.roots)

||| Every output relation of a flow.
export
taskOutputsOf : JsonPath -> FlowNames -> Flow -> Outcome (List TaskOutput)
taskOutputsOf at ns f = gatherAll (\(k, v) => taskOutputOf at ns f.stem k v) (outputKinds f) `andThen` \ls =>
  Done (concatMap (\l => case l of { Found x => [x]; Missing => [] }) ls)
