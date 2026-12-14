||| Den.Lower.Request: a commanded root kind's request (N8): one row of its request relation, written by the app's own
||| update program or by den's request program (the door a served caller, an MCP tool among them, starts a flow
||| through), never by a host that computes den's identities.
|||
|||   <P><Root>Request(root, kind, f1, ..., fn)   key (root)   insert-only
|||     root = framedSha256(kind, f1, ..., fn), computed in the row: the root's scope, which no caller names
|||     kind   the root kind, of the one-handle subset of RootKind: no other kind is a value of it
|||     f1..fn the root kind's identity, each at its declared type: a given root's input fields, a derived root's key
|||
||| The caller binds exactly the root kind's fields, each by its own typed attribute (the relation's heading, or the
||| request program's relation parameter of the same heading), so a missing, extra or mistyped field is no row. A
||| request of a key already requested with the same fields is the planner's identical replay (accepted, nothing
||| written); the same key with another given input is another row under the stored root, refused whole by the
||| relation's key. Admission (the root's row, its exclusive seat, its precondition, its start) is den's, from these
||| rows, under the root's lock, so a request decides nothing a concurrent request could contradict.
module Den.Lower.Request

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Types
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names

%default total

aRoot, aKind, pRequests : Name
aRoot = word "root"
aKind = word "kind"
pRequests = word "requests"

||| One commanded root kind's request: its relation, its program, and what its flow's writer is granted on the relation
||| (inserting, and reading every attribute, so a request's key conflict discloses no row the writer cannot read).
public export
record Request where
  constructor MkRequest
  relation : RelationDesc
  program  : UpdateProgramDesc
  policies : List PolicyDesc

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| A field of a root kind's identity, at its declared type. A field of literal values (den's derived enumeration of a
||| payload) and a given input's sequence or tagged field are not lowered yet (h1: a request binds flat fields; a root
||| needing more is derived, its input read by its query).
fieldOf : JsonPath -> RootKind -> PayloadAttribute -> Outcome AttributeDesc
fieldOf at r (MkFlowAttr n (Typed t)) = Done (MkAttribute n t)
fieldOf at r (MkFlowAttr n (Handles _)) =
  refuse at ("den root " ++ r.name.text ++ "'s request field " ++ n.text ++ " of literal values")

payloadField : JsonPath -> RootKind -> Payload -> Outcome AttributeDesc
payloadField at r (Flat a) = fieldOf at r a
payloadField at r (Sequence n _) = refuse at ("den root " ++ r.name.text ++ "'s given sequence field " ++ n.text)
payloadField at r (Tagged n _) = refuse at ("den root " ++ r.name.text ++ "'s given tagged field " ++ n.text)

||| The fields of a commanded root kind's identity, in declaration order; none for a scheduled root (no request).
identityOf : JsonPath -> RootKind -> Outcome (List AttributeDesc)
identityOf at r = case r.entry of
  Commanded _ Given => gatherAll (payloadField at r) r.input.fields
  Commanded _ (Derived key _) => gatherAll (fieldOf at r) (neToList key)
  Scheduled _ _ => Done []

||| The root kind as the value of its own one-handle type.
kindType : FlowNames -> RootKind -> TypeDesc
kindType ns r = TypeEnum (ns.enumeration ERootKind) (SubsetSome (MkNonEmpty r.name []))

requestRelation : FlowNames -> Name -> RootKind -> List AttributeDesc -> RelationDesc
requestRelation ns n r fs =
  let scope = MkBaseAttribute aRoot (TypeScalar ScalarSha256)
                (WritingComputed (ExprCompute FnFramedSha256 (ExprRow aKind :: map (\f => ExprRow f.name) fs)))
      kind = MkBaseAttribute aKind (kindType ns r) WritingCaller
      field = \f => MkBaseAttribute f.name f.type WritingCaller in
  MkRelation n (MkNonEmpty aRoot []) (DefinitionBase WriteInsertOnly (MkNonEmpty scope (kind :: map field fs)))

||| den's request program, `<stem>Request<Root>`: the rows of its relation parameter `requests` (the identity's heading),
||| each with its kind stated by den; a root kind of no identity field takes no parameter and requests its one root.
requestProgram : FlowNames -> (program : Name) -> (relation : Name) -> RootKind -> List AttributeDesc -> UpdateProgramDesc
requestProgram ns p rel r fs =
  let kind = MkProjected aKind (HeadTerm (ExprLiteral (ValueTyped (kindType ns r) r.name.text)))
      own : AttributeDesc -> ProjectedDesc
      own f = MkProjected f.name (HeadTerm (ExprAttribute 0 f.name))
      change : RuleDesc -> ChangeDesc
      change rule = MkChange ChangeInsert rel (TuplesExpr (RelRules (MkNonEmpty rule []))) [] in
  case fs of
    [] => MkUpdateProgram p ModeCall [] (MkNonEmpty (change (MkRule [] [] (MkNonEmpty kind []))) []) [] []
    (f :: rest) =>
      MkUpdateProgram p ModeCall [MkParam pRequests (ParamRelation (MkNonEmpty f rest))]
        (MkNonEmpty (change (MkRule [MkAtom (SourceRelationParam pRequests) []] [] (MkNonEmpty kind (map own fs)))) [])
        [] []

||| Every name an identity's field may not take: the request relation's own attributes.
reserved : List Name
reserved = [aRoot, aKind]

||| Each commanded root kind's request. A field named as the relation's own `root` or `kind`, and two root kinds whose
||| request names meet (a request relation's `<Root>Request` and another's `Request<Root>`, compared as PostgreSQL
||| compares an unquoted identifier), are refused at the flow; every other den name is fresh against them by
||| Names.requestWordFresh and the request word's place.
export
requestsOf : JsonPath -> FlowNames -> Flow -> Outcome (List Request)
requestsOf at ns f = gatherAll one (filter commanded (neToList f.roots)) `andThen` distinct
  where
    commanded : RootKind -> Bool
    commanded r = case r.entry of
      Commanded _ _ => True
      Scheduled _ _ => False

    one : RootKind -> Outcome Request
    one r = identityOf at r `andThen` \fs =>
      case filter (\x => any (\f => f.name == x) fs) reserved of
        (x :: _) => Refused (MkNonEmpty (denRefusal at f.stem (DTwice "request attribute" x)) [])
        [] => both (mintRequestRelation at f.stem r.name) (mintRequest at f.stem r.name) `andThen` \(rel, p) =>
          let heading = MkNonEmpty aRoot (aKind :: map (.name) fs) in
          Done (MkRequest (requestRelation ns rel r fs) (requestProgram ns p rel r fs)
            [ MkPolicy f.writer rel (RuleInsert PolicyAll), MkPolicy f.writer rel (RuleRead heading PolicyAll) ])

    names : List Request -> List Name
    names rs = concatMap (\q => [q.relation.name, q.program.name]) rs

    twice : List Name -> Lookup Name
    twice [] = Missing
    twice (n :: ns') = if any (\m => caseless m.text == caseless n.text) ns' then Found n else twice ns'

    distinct : List Request -> Outcome (List Request)
    distinct rs = case twice (names rs) of
      Found n => Refused (MkNonEmpty (denRefusal at f.stem (DTwice "request name" n)) [])
      Missing => Done rs
