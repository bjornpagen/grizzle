||| Den.Lower.Request: a commanded root kind's request (N8): one row of its request relation, written by the app's own
||| update program or by den's request program (the program a caller's tool, an MCP tool among them, calls to start a flow
||| through), never by a host that computes den's identities.
|||
|||   <P><Root>Request(root, kind, k1, ..., kn, c1, ..., cm)   key (root)   insert-only
|||     root = framedSha256(kind, k1, ..., kn), computed in the row: the root's group, which no caller names
|||     kind   the root kind, of the one-handle subset of RootKind: no other kind is a value of it
|||     k1..kn its identity: a given root's `key` (a text its caller chooses), a derived root's declared key fields
|||     c1..cm what it carries: a given root's input fields (a derived root carries none; its query reads its input)
|||
||| The caller binds exactly the root kind's fields, each by its own typed attribute (the relation's heading, or the
||| request program's relation parameter of the same heading), so a missing, extra or mistyped field is no row. A
||| request of a key already requested with the same input is the planner's identical replay (accepted, nothing
||| written); the same key with another given input is another row under the stored root, refused whole by the
||| relation's key (v1's RequestedWith). Admission (the root's row, its exclusive seat, its precondition, its start) is den's, from these
||| rows, under the root's lock, so a request decides nothing a concurrent request could contradict.
module Den.Lower.Request

import Data.List
import Data.List.Elem
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Types
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema

%default total

||| A commanded root kind's request heading: the fields its identity digests, then the fields it only carries. A given
||| root is named by its request's key, den's own column `key`, a text the caller chooses (v1's key: the same key asked
||| again is the same root), and carries its input; a derived root is named by its declared key fields and carries
||| nothing (its input is its query's).
public export
data RequestHeading : Type where
  GivenHeading : (carried : List AttributeDesc) -> RequestHeading
  DerivedHeading : (identity : NonEmpty AttributeDesc) -> RequestHeading

||| The shape of a request relation of a heading.
public export
requestShape : RequestHeading -> ComposedShape
requestShape (GivenHeading _) = SGivenRequest
requestShape (DerivedHeading _) = SDerivedRequest

||| One commanded root kind's request: its heading, its relation and its program (its writer's grants are the flow's,
||| Programs).
public export
record Request (0 s : FlowSigs) where
  constructor MkRequest
  root     : Fin (S s.nExtraRoots)
  rootKind : RootKind
  heading  : RequestHeading
  relation : RelationDesc
  program  : UpdateProgramDesc

||| The request row's root, its atom's `root` (the rule's atom 0).
export
requestRoot : Request s -> ExprDesc
requestRoot q = root q.heading
  where
    root : (h : RequestHeading) -> ExprDesc
    root (GivenHeading _) = attrOf (Composed SGivenRequest) (safeNat 0) ColRoot
    root (DerivedHeading _) = attrOf (Composed SDerivedRequest) (safeNat 0) ColRoot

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

||| A commanded root's request heading, by its source.
headingOf : JsonPath -> RootKind -> Source -> Outcome RequestHeading
headingOf at r Given = mapOutcome GivenHeading (gatherAll (payloadField at r) r.input.fields)
headingOf at r (Derived (MkNonEmpty k ks) _) =
  both (fieldOf at r k) (gatherAll (fieldOf at r) ks) `andThen` \(x, xs) => Done (DerivedHeading (MkNonEmpty x xs))

||| The type of a given root's key.
keyType : TypeDesc
keyType = TypeText [] BytesUnbounded

||| The root kind as the value of its own one-handle type.
kindType : FlowNames -> RootKind -> TypeDesc
kindType ns r = TypeEnum (ns.enumeration ERootKind) (SubsetSome (MkNonEmpty r.name []))

requestRelation : FlowNames -> Name -> RootKind -> RequestHeading -> RelationDesc
requestRelation ns n r (GivenHeading carried) =
  composed SGivenRequest n rootKey (WriteInsertOnly ClockOwnRows)
    (MkHeading (FramedOf (MkNonEmpty (MkCol ColKind) [MkCol ColKey]) []) (Caller (kindType ns r) :+ Caller keyType :+ HNil))
    (map field carried)
requestRelation ns n r (DerivedHeading identity) =
  composed SDerivedRequest n rootKey (WriteInsertOnly ClockOwnRows)
    (MkHeading (FramedOf (MkNonEmpty (MkCol ColKind) []) (map (.name) (neToList identity))) (Caller (kindType ns r) :+ HNil))
    (map field (neToList identity))

||| den's request program, `<stem>Request<Root>`: the rows of its relation parameter `requests` (the identity's heading,
||| then the carried fields), each with its kind stated by den.
requestProgram : FlowNames -> (program : Name) -> (relation : Name) -> RootKind -> RequestHeading -> UpdateProgramDesc
requestProgram ns p rel r h =
  let kind = MkProjected (colName ColKind) (HeadTerm (ExprLiteral (ValueTyped (kindType ns r) r.name.text)))
      own : AttributeDesc -> ProjectedDesc
      own f = MkProjected f.name (HeadTerm (ExprAttribute (safeNat 0) f.name))
      change : RuleDesc -> ChangeDesc
      change rule = MkChange ChangeInsert rel (TuplesExpr (RelRules (MkNonEmpty rule []))) []
      fs = case h of
        GivenHeading carried => MkNonEmpty (MkAttribute (colName ColKey) keyType) carried
        DerivedHeading identity => identity in
  MkUpdateProgram p ModeCall [MkParam (paramName PRequests) (ParamRelation fs)]
    (MkNonEmpty (change (MkRule [MkAtom (SourceRelationParam (paramName PRequests)) []] [] (MkNonEmpty kind (map own (neToList fs))))) [])
    [] [] []

||| Each commanded root kind's request. A field named as one of the relation's own columns (`root`, `kind`, and a
||| given root's `key`, case aside) is refused at the flow; two composed names that meet are refused by the flow's one
||| census of names (Programs.distinctNames).
export
requestsOf : JsonPath -> FlowNames -> (f : Flow) -> Outcome (List (Request f.sigs))
requestsOf at ns f = gatherAll one (commanded (rootsIndexed f.sigs))
  where
    commanded : List (Fin (S f.sigs.nExtraRoots), RootKind) -> List (Fin (S f.sigs.nExtraRoots), RootKind, Source)
    commanded [] = []
    commanded ((i, r) :: rs) = case r.entry of
      Commanded _ src => (i, r, src) :: commanded rs
      Scheduled _ _ => commanded rs

    authors : RequestHeading -> List Name
    authors (GivenHeading carried) = map (.name) carried
    authors (DerivedHeading identity) = map (.name) (neToList identity)

    one : (Fin (S f.sigs.nExtraRoots), RootKind, Source) -> Outcome (Request f.sigs)
    one (i, r, src) = headingOf at r src `andThen` \h =>
      case findFirst (\x => any (\a => caseless a.text == caseless x.text) (authors h))
                     (map colName (neToList (composedCols (requestShape h)))) of
        Found x => Refused (MkNonEmpty (denRefusal at f.stem (Twice ItemRequestAttribute x)) [])
        Missing => both (mintComposed at f.stem f.sigs (RequestRelation i)) (mintComposed at f.stem f.sigs (RequestProgram i)) `andThen` \(rel, p) =>
          Done (MkRequest i r h (requestRelation ns rel r h) (requestProgram ns p rel r h))
