||| Den.Lower.Payload: a kind's input as a relation (PART 3, its first slice: flat fields). Each task kind whose
||| input holds fields gets (a group kind likewise, keyed by its scope, within its Scope)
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
import Den.Lower.Schema

%default total

aRoot, aTask : Name
aRoot = word "root"
aTask = word "task"

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| A task kind's or a group kind's input relation: the kind, the attribute its rows are keyed by beside the root
||| (`task` for a task, `scope` for a group), its name, its fields in declaration order, and its declarations.
public export
record TaskInput where
  constructor MkTaskInput
  task       : Name
  keyAttr    : Name
  relation   : Name
  fields     : List AttributeDesc
  declared   : RelationDesc
  inclusion  : ConstraintDesc

fieldOf : JsonPath -> Name -> Payload -> Outcome AttributeDesc
fieldOf at t (Flat (MkFlowAttr n (Typed ty))) = Done (MkAttribute n ty)
fieldOf at t (Flat (MkFlowAttr n (Handles _))) =
  refuse at ("den kind " ++ t.text ++ "'s input field " ++ n.text ++ " of literal values")
fieldOf at t (Sequence n _) = refuse at ("den kind " ++ t.text ++ "'s input sequence field " ++ n.text)
fieldOf at t (Tagged n _) = refuse at ("den kind " ++ t.text ++ "'s input tagged field " ++ n.text)

aScope : Name
aScope = word "scope"

||| The input relation of a kind of at least one input field, keyed (root, `keyAttr`) and within `owner`'s rows of that
||| key (a task's Task, a group's Scope); none for a kind of no field.
inputOf : JsonPath -> FlowNames -> Name -> Name -> Name -> DenRelation -> Value -> Outcome (Lookup TaskInput)
inputOf at ns stem k keyAttr owner v = case v.fields of
  [] => Done Missing
  (_ :: _) => gatherAll (fieldOf at k) v.fields `andThen` \fs =>
    case filter (\x => any (\f => f.name == x) fs) [aRoot, keyAttr] of
      (x :: _) => Refused (MkNonEmpty (denRefusal at stem (DTwice "input attribute" x)) [])
      [] => mintTaskInput at stem k `andThen` \(rel, inc) =>
        let key = MkNonEmpty aRoot [keyAttr]
            attr = \n, ty => MkBaseAttribute n ty WritingCaller
            sha = TypeScalar ScalarSha256
            relation = MkRelation rel key (DefinitionBase (WriteMutable rootLockGroup)
                         (MkNonEmpty (attr aRoot sha) (attr keyAttr sha :: map (\f => attr f.name f.type) fs)))
            side = \r, kn => MkSide r (MkNonEmpty (TermAttribute aRoot) [TermAttribute kn]) []
            constraint = MkConstraint inc Hidden (RuleInclusion (side rel keyAttr) (side (ns.relation owner) keyAttr)) in
        Done (Found (MkTaskInput k keyAttr rel fs relation constraint))

||| Every task kind's and group kind's input relation of a flow.
export
taskInputsOf : JsonPath -> FlowNames -> Flow -> Outcome (List TaskInput)
taskInputsOf at ns f =
  both (gatherAll (\t => inputOf at ns f.stem t.name aTask RTask t.input) f.tasks)
       (gatherAll (\g => inputOf at ns f.stem g.name aScope RScope g.input) f.groups) `andThen` \(ts, gs) =>
  Done (concatMap found (ts ++ gs))
  where
    found : Lookup TaskInput -> List TaskInput
    found (Found x) = [x]
    found Missing = []

||| A sequence field of a kind's value: its name, its relation, and its element's attributes.
public export
record OutputSeq where
  constructor MkOutputSeq
  field    : Name
  relation : Name
  elements : List AttributeDesc

||| One arm of a kind's tagged output field: its tag, its fields (flat), and its relation when it carries any (an arm
||| of no field has none: the owner's tag says all, Neon's PART 3 review).
public export
record OutputArm where
  constructor MkOutputArm
  tag : Name
  fields : List AttributeDesc
  relation : Lookup Name

||| A kind's tagged output field: its name, its enumeration (the arms' tags), and its arms.
public export
record OutputTag where
  constructor MkOutputTag
  field : Name
  enumeration : Name
  arms : NonEmpty OutputArm

||| Which value of a kind a relation holds: its output (written by its done ends) or its typed failure (by its failed
||| ends).
public export
data Role = OutputRole | ErrorRole

public export
roleWord : Role -> String
roleWord OutputRole = "Output"
roleWord ErrorRole = "Error"

||| The end whose result a role's row stands beside.
roleHow : Role -> How
roleHow OutputRole = Done_
roleHow ErrorRole = Failed_

||| A kind's output or typed failure, when it has any field: its relation `<stem><Kind><Role>(root, task, o1..on[, t])`
||| keyed (root, task) within its results of that end (`...OfResult`), its flat fields, and at most one tagged field
||| `t` (its tag a column of the owner, its arms' fields each in the arm's relation). Two tagged fields of one value are
||| refused by name.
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

||| The fields of a value, flat only (a value in a task's input or a finish's output that holds a tagged field is
||| `outputParts`').
export
flatFields : JsonPath -> Name -> String -> Value -> Outcome (List AttributeDesc)
flatFields at k what v = gatherAll field v.fields `andThen` \fs =>
    case filter (\x => any (\f => f.name == x) fs) [aRoot, aTask] of
      (x :: _) => refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " field named " ++ x.text)
      [] => Done fs
  where
    field : Payload -> Outcome AttributeDesc
    field (Flat a) = flatField at k what a
    field (Sequence n _) = refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " sequence field " ++ n.text)
    field (Tagged n _) = refuse at ("den kind " ++ k.text ++ "'s " ++ what ++ " tagged field " ++ n.text)

||| An output's flat fields, its tagged fields' arms (their fields flat), and its sequence fields.
outputParts : JsonPath -> Name -> Value -> Outcome (List AttributeDesc, List (Name, NonEmpty Arm), List (Name, Element))
outputParts at k v = go v.fields
  where
    go : List Payload -> Outcome (List AttributeDesc, List (Name, NonEmpty Arm), List (Name, Element))
    go [] = Done ([], [], [])
    go (Flat a :: rest) = both (flatField at k "output" a) (go rest) `andThen` \(f, (fs, ts, qs)) => Done (f :: fs, ts, qs)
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
elementFields : JsonPath -> Name -> Element -> Outcome (List AttributeDesc)
elementFields at k (SeqValue t) = flatField at k "sequence element" (MkFlowAttr aValue t) `andThen` \a => Done [a]
elementFields at k (SeqTuple as) = gatherAll (flatField at k "sequence element") (neToList as)

||| A sequence field `s` of a kind's value: `<stem><Kind><Role><S>(root, task, position, prior, e1..en)` keyed
||| (root, task, position), within its owner (`...Of`), its positions dense from 0 (`...Dense`: each position past 0
||| has its predecessor, `prior`, and the positive filter `position > 0` keeps the head out of the law, so a contiguous
||| zero-rooted chain is every owner's). `prior` is its writer's, held to the position before by `...Prior` (0 at 0,
||| else position - prior = 1, an int8 difference of naturals, which never overflows): a natural minus one is an int8,
||| so no computed natural column can state it.
seqOf : JsonPath -> FlowNames -> Name -> Role -> Name -> Name -> (Name, Element)
     -> Outcome (OutputSeq, RelationDesc, List ConstraintDesc)
seqOf at ns stem role k owner (n, e) = elementFields at k e `andThen` \es =>
  case filter (\x => any (\f => f.name == x) es) [aRoot, aTask, aPosition, aPrior] of
    (x :: _) => refuse at ("den kind " ++ k.text ++ "'s sequence " ++ n.text ++ " field named " ++ x.text)
    [] =>
      let base = k.text ++ roleWord role ++ capitalised n in
      gatherAll (mintComposed at stem) [base, base ++ "Of", base ++ "Dense", base ++ "Prior"] `andThen` \names => case names of
        [rel, ofC, denseC, priorC] =>
          let nat = TypeScalar ScalarNatural
              sha = TypeScalar ScalarSha256
              attr = \a, ty => MkBaseAttribute a ty WritingCaller
              zero = ExprLiteral (ValueTyped nat "0")
              one' = ExprLiteral (ValueTyped (TypeScalar ScalarInt8) "1")
              stepped = ExprOr (MkNonEmpty
                (ExprAnd (MkNonEmpty (ExprCompare CompareEq (ExprRow aPosition) zero) [ExprCompare CompareEq (ExprRow aPrior) zero]))
                [ExprCompare CompareEq (ExprCompute FnSub [ExprRow aPosition, ExprRow aPrior]) one'])
              relation = MkRelation rel (MkNonEmpty aRoot [aTask, aPosition]) (DefinitionBase (WriteMutable rootLockGroup)
                (MkNonEmpty (attr aRoot sha) ([attr aTask sha, attr aPosition nat, attr aPrior nat]
                  ++ map (\f => attr f.name f.type) es)))
              cs = [ MkConstraint ofC Hidden (RuleInclusion (keySide rel [] []) (keySide owner [] []))
                   , MkConstraint denseC Hidden (RuleInclusion
                       (keySide rel [aPrior] [ExprCompare CompareGt (ExprRow aPosition) zero]) (keySide rel [aPosition] []))
                   , MkConstraint priorC Hidden (RuleTuple rel stepped) ] in
          Done (MkOutputSeq n rel es, relation, cs)
        _ => Internal (MkIce "den minted the wrong number of sequence names")

||| The output of a kind of at least one output field. A tagged field `t` of arms a1..an is the owner's column `t` of
||| the enumeration `<stem><Kind><T>` (the arms' tags, in their order), with `<stem><Kind>Output` keyed again by
||| (root, task, t) as the arms' reference target; each arm of fields is `<stem><Kind><T><Tag>(root, task, t, f1..fm)`
||| keyed (root, task), its `t` this arm's tag (`...Tag`, a tuple constraint), within the owner at that tag (`...Of`:
||| (root, task, t) within the owner's (root, task, t)), and held by every owner of that tag (`...Held`: the owner's
||| (root, task) where t is this tag, within the arm's), so an owner's arm row exists exactly when its tag names it.
export
taskOutputOf : JsonPath -> FlowNames -> Name -> Role -> Name -> Value -> Outcome (Lookup TaskOutput)
taskOutputOf at ns stem role k v = case v.fields of
  [] => Done Missing
  (_ :: _) => outputParts at k v `andThen` \(fs, ts, qs) =>
    both (mintComposed at stem (k.text ++ roleWord role)) (mintComposed at stem (k.text ++ roleWord role ++ "OfResult"))
    `andThen` \(rel, inc) =>
    case filter (\x => any (\f => f.name == x) fs) [aRoot, aTask] of
      (x :: _) => refuse at ("den kind " ++ k.text ++ "'s output field named " ++ x.text)
      [] => both (gatherAll (seqOf at ns stem role k rel) qs) (case ts of
          [] => Done (Found (owner rel inc fs Missing [] [] []))
          [(t, arms)] => tagged rel inc fs t arms
          (_ :: (t, _) :: _) => refuse at ("den kind " ++ k.text ++ "'s second tagged output field " ++ t.text))
        `andThen` \(sqs, o) => Done (mapLookup (\x => { relations $= (++ map (\(_, r, _) => r) sqs)
                                                        , constraints $= (++ concatMap (\(_, _, c) => c) sqs)
                                                        , sequences := map (\(q, _, _) => q) sqs } x) o)
  where
    key : NonEmpty Name
    key = MkNonEmpty aRoot [aTask]
    sha : TypeDesc
    sha = TypeScalar ScalarSha256
    attr : Name -> TypeDesc -> BaseAttributeDesc
    attr n ty = MkBaseAttribute n ty WritingCaller
    side : Name -> List Name -> List ExprDesc -> SideDesc
    side r extra w = MkSide r (MkNonEmpty (TermAttribute aRoot) (map TermAttribute (aTask :: extra))) w

    owner : Name -> Name -> List AttributeDesc -> Lookup OutputTag -> List EnumerationDesc -> List RelationDesc
         -> List ConstraintDesc -> TaskOutput
    owner rel inc fs tag es rs cs =
      let tagAttr = lookupElim [] (\t => [attr t.field (TypeEnum t.enumeration SubsetEvery)]) tag
          relation = MkRelation rel key (DefinitionBase (WriteMutable rootLockGroup)
                       (MkNonEmpty (attr aRoot sha) (attr aTask sha :: map (\f => attr f.name f.type) fs ++ tagAttr)))
          ended = ExprCompare CompareEq (ExprRow (word "outcome")) (ExprLiteral (howValue ns (roleHow role)))
          ofResult = MkConstraint inc Hidden (RuleInclusion (side rel [] []) (side (ns.relation RResult) [] [ended])) in
      MkTaskOutput role k rel fs tag es (relation :: rs) (ofResult :: cs) []

    tagged : Name -> Name -> List AttributeDesc -> Name -> NonEmpty Arm -> Outcome (Lookup TaskOutput)
    tagged rel inc fs t arms =
      let base = k.text ++ roleWord role ++ capitalised t in
      both (mintComposed at stem base) (mintComposed at stem (base ++ "Tagged")) `andThen` \(enumName, ownerKey) =>
      let tagType = TypeEnum enumName SubsetEvery
          tagValue = \a => ExprLiteral (ValueTyped tagType a.text) in
      gatherAll (\a => gatherAll (flatField at k "output arm") a.attributes `andThen` \afs =>
          case filter (\x => any (\f => f.name == x) afs) [aRoot, aTask, t] of
            (x :: _) => refuse at ("den kind " ++ k.text ++ "'s arm " ++ a.tag.text ++ " field named " ++ x.text)
            [] => case afs of
              [] => Done (MkOutputArm a.tag [] Missing, [], [])
              (_ :: _) =>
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
                    Done (MkOutputArm a.tag afs (Found armRel), [relation], cs)
                  _ => Internal (MkIce "den minted the wrong number of arm names"))
        (neToList arms) `andThen` \parts => case parts of
          [] => Internal (MkIce "den lost a tagged field's arms")
          (p :: ps) =>
            let (MkNonEmpty a0 as) = neMap fst (MkNonEmpty p ps)
                enum = MkEnumeration enumName (ValuesOrdered (neMap (.tag) arms))
                ownerKeyC = MkConstraint ownerKey Hidden (RuleKey (side rel [t] [])) in
            Done (Found (owner rel inc fs (Found (MkOutputTag t enumName (MkNonEmpty a0 as))) [enum]
              (concatMap (\(_, r, _) => r) (p :: ps)) (ownerKeyC :: concatMap (\(_, _, c) => c) (p :: ps))))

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
