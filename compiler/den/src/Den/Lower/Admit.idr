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

aRoot, aKind, aOutcome, aGroup, aParent : Name
aGroup = word "group"
aParent = word "parent"
aRoot = word "root"
aKind = word "kind"
aOutcome = word "outcome"

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

col : Name -> ExprDesc -> ProjectedDesc
col n e = MkProjected n (HeadTerm e)

own : Name -> ExprDesc
own = ExprAttribute 0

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
rowsOf : JsonPath -> FlowNames -> Flow -> List TaskInput -> Request -> Outcome Rows
rowsOf at ns f inputs q =
  let r = q.rootKind in
  case (r.exclusive, r.precondition) of
    (ExclusiveBy _ _, _) => refuse at ("den root " ++ r.name.text ++ "'s exclusive seat at admission")
    (_, Idle _) => refuse at ("den root " ++ r.name.text ++ "'s idle precondition at admission")
    (NotExclusive, Unconditional) =>
      let pending = MkAtom (SourceRelation q.relation.name) []
          unadmitted = ExprAntijoin (SourceRelation (ns.relation RAdmission)) [MkBinding aRoot (own aRoot)]
          site = MkSite [pending] (unadmitted :: windowGuards r.window) (own aRoot)
          row = \cs => MkRule site.atoms site.guards (MkNonEmpty (col aRoot (own aRoot)) cs)
          rootKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ERootKind) SubsetEvery) r.name.text)
          groupKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration EGroupKind) SubsetEvery) r.name.text)
          carried = \n => if any (\a => a.name == n) (attributesOf q.relation) then Found (own n) else Missing in
      startRows at ns f inputs site (length f.groups) (own aRoot) carried r.start `andThen` \starts =>
      Done ([ (ns.relation RRoot, row [col aKind rootKind])
            , (ns.relation RAdmission, row [col aOutcome (ExprLiteral (admissionValue ns Admitted))])
            , (ns.relation RGroup, row [col aGroup (own aRoot), col aKind groupKind, col aParent (own aRoot)]) ] ++ starts)
  where
    attributesOf : RelationDesc -> List BaseAttributeDesc
    attributesOf rel = case rel.definition of
      DefinitionBase _ as => neToList as
      DefinitionDerived _ _ => []
      DefinitionImported _ _ => []

||| The flow's admission program, if it has a commanded root: one change a relation it writes.
export
admissionOf : JsonPath -> FlowNames -> Flow -> List TaskInput -> List Request -> Outcome (List UpdateProgramDesc)
admissionOf _ _ _ _ [] = Done []
admissionOf at ns f inputs (q :: qs) = gatherAll (rowsOf at ns f inputs) (q :: qs) `andThen` \rss =>
  case changesOf (concat rss) of
    [] => Internal (MkIce InDenLower (WasEmpty (EmptyOf MWrite) (SubjectNode at)))
    (c :: cs) => Done [MkUpdateProgram (ns.program PAdmit) ModeCall [] (MkNonEmpty c cs) [] []]
