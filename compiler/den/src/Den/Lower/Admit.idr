||| Den.Lower.Admit: a flow's admission, `<stem>AdmitRoots`, the one program that turns pending requests into roots.
||| A request is pending while its root has no Admission row. Admission writes, for every pending request whose gates
||| hold, its Root, its Admission (admitted) and its start, in one call under the root's lock group, so a request
||| decides nothing a concurrent request contradicts and a root never starts twice (Root's and Admission's keys). A
||| request whose gates do not hold stays pending, visible to its caller as a request with no Admission row.
|||
||| Gates lowered here: the root kind's window (the UTC hour of the call's transaction-time timestamp in `[opens, closes)`). The exclusive
||| seat (h5, h6) and the Idle precondition (h7) are refused by name until a consumer needs them. A root is the group of
||| its start: admission writes its Group (group = parent = root) and its start's spawns in it (Den.Lower.Spawn: tasks
||| and groups alike); its finish is FinishGroups' (Programs), once nothing of the group is pending.
module Den.Lower.Admit

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Request
import Den.Lower.Payload
import Den.Lower.Spawn
import Den.Check

%default total

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

int4 : Bits32 -> ExprDesc
int4 n = ExprLiteral (ValueTyped (TypeScalar ScalarInt4) (show n))

||| The guards a root kind's window adds: none always; else the call's UTC hour in `[opens, closes)`.
windowGuards : Window -> List ExprDesc
windowGuards Always = []
windowGuards (UtcHours opens closes _) =
  let hour = ExprCompute FnUtcHour [ExprTransactionTime] in
  [ExprCompare CompareGe hour (int4 opens), ExprCompare CompareLt hour (int4 closes)]

||| One request's rows: its Root, its Admission (admitted), its root's Group (the root's own: group = parent = root),
||| and its start's spawns in that group, every input field read from the request's row (Den.Lower.Spawn).
rowsOf : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Request f.sigs -> Outcome Rows
rowsOf at ns f inputs q =
  let r = q.rootKind in
  case (r.exclusive, r.precondition) of
    (ExclusiveBy _ _, _) => refuse at ("den root " ++ r.name.text ++ "'s exclusive seat at admission")
    (_, Idle _) => refuse at ("den root " ++ r.name.text ++ "'s idle precondition at admission")
    (NotExclusive, Unconditional) =>
      let root = requestRoot q
          pending = MkAtom (SourceRelation q.relation.name) []
          unadmitted = absent ns RAdmission [Bind ColRoot root]
          site = MkSite [pending] (unadmitted :: windowGuards r.window) root
          row : (rel : DenRelation) -> {auto 0 ok : HasCol (Fixed rel) ColRoot} -> List (OutOf (Fixed rel)) -> RuleDesc
          row rel cs = ruleDesc (into rel site.atoms site.guards (MkNonEmpty (Out ColRoot root) cs))
          carried = \n => if any (\a => a.name == n) (attributesOf q.relation) then Found (ExprAttribute (safeNat 0) n) else Missing in
      startRows at ns f inputs site f.sigs.nGroups root carried (rootGraphAt f q.root).start `andThen` \starts =>
      Done ([ (ns.relation RRoot, row RRoot [Out ColKind (kindValue ns RootKinds r.name)])
            , (ns.relation RAdmission, row RAdmission [Out ColOutcome (ExprLiteral (admissionValue ns Admitted))])
            , (ns.relation RGroup, row RGroup [Out ColGroup root, Out ColKind (kindValue ns GroupKinds r.name), Out ColParent root]) ]
            ++ starts)
  where
    attributesOf : RelationDesc -> List BaseAttributeDesc
    attributesOf rel = case rel.definition of
      DefinitionBase _ _ as => neToList as
      DefinitionDerived _ _ _ => []
      DefinitionImported _ _ _ => []

||| The flow's admission program, if it has a commanded root: one change a relation it writes.
export
admissionOf : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> List (Request f.sigs) -> Outcome (List UpdateProgramDesc)
admissionOf _ _ _ _ [] = Done []
admissionOf at ns f inputs (q :: qs) = gatherAll (rowsOf at ns f inputs) (q :: qs) `andThen` \rss =>
  case changesOf (concat rss) of
    [] => Internal (MkIce InDenLower (WasEmpty (EmptyOf MWrite) (SubjectNode at)))
    (c :: cs) => Done [MkUpdateProgram (ns.program PAdmit) ModeCall [] (MkNonEmpty c cs) [] []]
