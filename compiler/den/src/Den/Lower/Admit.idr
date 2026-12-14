||| Den.Lower.Admit: a flow's admission, `<stem>AdmitRoots`, the one program that turns pending requests into roots.
||| A request is pending while its root has no Admission row. Admission writes, for every pending request whose gates
||| hold, its Root, its Admission (admitted) and its start, in one call under the root's lock group, so a request
||| decides nothing a concurrent request contradicts and a root never starts twice (Root's and Admission's keys). A
||| request whose gates do not hold stays pending, visible to its caller as a request with no Admission row.
|||
||| Gates lowered here: the root kind's window (the UTC hour of the call's instant in `[opens, closes)`). The exclusive
||| seat (h5, h6) and the Idle precondition (h7) are refused by name until a consumer needs them. A root's start spawns
||| each task it names (task framedSha256(root, kind, position), due as the kind says, its input row bound field by
||| field), and a root of no start spawns its finish, due at once; a start of a group, or of each of a sequence, is
||| refused by name until it lands.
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
import Den.Check

%default total

aRoot, aKind, aTask, aDue, aOutcome, aAt : Name
aRoot = word "root"
aKind = word "kind"
aTask = word "task"
aDue = word "due"
aOutcome = word "outcome"
aAt = word "at"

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

||| One request's arms: of Root, of Admission, of Task (each start spawn, or the finish for a root of no start), and of
||| each spawned task kind's input relation (by the relation's name).
record Arms where
  constructor MkArms
  root : RuleDesc
  admission : RuleDesc
  tasks : List RuleDesc
  inputs : List (Name, RuleDesc)

||| A projection of a start spawn's bind, over the request's row (the rule's atom 0): an input field, a literal, or a
||| total computation of these. A start reaches no output and no element (its type says so).
projOf : Proj False NoElement -> ExprDesc
projOf (FromInput n) = own n
projOf (Literal v) = ExprLiteral v
projOf (Computed fn ps) = ExprCompute fn (assert_total (map projOf ps))

natural : Nat -> ExprDesc
natural n = ExprLiteral (ValueTyped (TypeScalar ScalarNatural) (show n))

armsOf : JsonPath -> FlowNames -> Flow -> List TaskInput -> Request -> Outcome Arms
armsOf at ns f inputs q =
  let r = q.rootKind in
  case (r.exclusive, r.precondition) of
    (ExclusiveBy _ _, _) => refuse at ("den root " ++ r.name.text ++ "'s exclusive seat at admission")
    (_, Idle _) => refuse at ("den root " ++ r.name.text ++ "'s idle precondition at admission")
    (NotExclusive, Unconditional) =>
      let pending = MkAtom (SourceRelation q.relation.name) []
          unadmitted = ExprAntijoin (SourceRelation (ns.relation RAdmission)) [MkBinding aRoot (own aRoot)]
          guards = unadmitted :: windowGuards r.window
          rule = \ps => MkRule [pending] guards ps
          taskKind = \k => ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ETaskKind) SubsetEvery) k.text)
          rootKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ERootKind) SubsetEvery) r.name.text)
          taskId = \k, i => ExprCompute FnFramedSha256 [own aRoot, taskKind k, natural i]
          finish = rule (MkNonEmpty (col aRoot (own aRoot))
                     [col aTask (taskId r.finish.kind 0), col aKind (taskKind r.finish.kind), col aDue ExprTransactionTime]) in
      spawns rule taskKind taskId 0 r.start `andThen` \(ts, is) =>
      Done (MkArms
        (rule (MkNonEmpty (col aRoot (own aRoot)) [col aKind rootKind]))
        (rule (MkNonEmpty (col aRoot (own aRoot)) [col aOutcome (ExprLiteral (admissionValue ns Admitted))]))
        (case r.start of { [] => [finish]; _ => ts }) is)
  where
    boundTo : List (Bind False NoElement) -> Name -> Lookup ExprDesc
    boundTo bs n = mapLookup (\b => projOf b.value) (findFirst (\b => b.field == n) bs)

    dueOf : TaskKind -> List (Bind False NoElement) -> Outcome ExprDesc
    dueOf t bs = case t.due of
      AtSpawn => Done ExprTransactionTime
      AfterMillis ms _ => Done (ExprCompute FnPlusMillis [ExprTransactionTime, literalNatural (show ms)])
      AtAttribute n => case boundTo bs n of
        Found e => Done e
        Missing => Internal (MkIce ("den task " ++ t.name.text ++ "'s due field " ++ n.text ++ " is bound by no spawn"))

    -- Each start spawn: its task row (the task named by its root, kind and position in the start) and, for a kind of
    -- input fields, its input row, each field the projection its bind gives.
    spawns : (NonEmpty ProjectedDesc -> RuleDesc) -> (Name -> ExprDesc) -> (Name -> Nat -> ExprDesc) -> Nat
          -> List StartSpawn -> Outcome (List RuleDesc, List (Name, RuleDesc))
    spawns _ _ _ _ [] = Done ([], [])
    spawns rule kindOf idOf i (StartEach _ _ t _ :: _) =
      refuse at ("den root " ++ q.rootKind.name.text ++ "'s start spawning each of a sequence into " ++ t.text)
    spawns rule kindOf idOf i (StartOne t bs :: rest) = case nodeIn f.tasks f.groups t of
      Missing => Internal (MkIce ("den start target " ++ t.text ++ " is no kind of its flow"))
      Found (GroupNode _) => refuse at ("den root " ++ q.rootKind.name.text ++ "'s start of the group " ++ t.text)
      Found (TaskNode k) =>
        both (dueOf k bs) (spawns rule kindOf idOf (S i) rest) `andThen` \(due, (ts, is)) =>
        let task = rule (MkNonEmpty (col aRoot (own aRoot)) [col aTask (idOf t i), col aKind (kindOf t), col aDue due])
            input = case findFirst (\x => x.task == t) inputs of
              Missing => Done []
              Found ti => gatherAll (\fd => case boundTo bs fd.name of
                  Found e => Done (col fd.name e)
                  Missing => Internal (MkIce ("den task " ++ t.text ++ "'s input field " ++ fd.name.text ++ " is bound by no spawn")))
                ti.fields `andThen` \cols =>
                Done [(ti.relation, rule (MkNonEmpty (col aRoot (own aRoot)) (col aTask (idOf t i) :: cols)))] in
        input `andThen` \ir => Done (task :: ts, ir ++ is)

insert : FlowNames -> DenRelation -> NonEmpty RuleDesc -> ChangeDesc
insert ns r arms = MkChange ChangeInsert (ns.relation r) (TuplesExpr (RelRules arms)) []

||| The flow's admission program, if it has a commanded root; its writer's grants on the relations it writes.
export
admissionOf : JsonPath -> FlowNames -> Flow -> List TaskInput -> List Request -> Outcome (List UpdateProgramDesc, List PolicyDesc)
admissionOf _ _ _ _ [] = Done ([], [])
admissionOf at ns f inputs (q :: qs) = gatherAll (armsOf at ns f inputs) (q :: qs) `andThen` \as => case as of
  [] => Internal (MkIce "den's admission lost its requests")
  (a :: rest) => case concatMap (.tasks) (a :: rest) of
    [] => Internal (MkIce "den's admission spawns no task")
    (t :: ts) =>
      let arms = \sel => MkNonEmpty (sel a) (map sel rest)
          inputArms = concatMap (.inputs) (a :: rest)
          inputChanges = concatMap (\ti => case map snd (filter (\x => fst x == ti.relation) inputArms) of
                           [] => []
                           (x :: xs) => [MkChange ChangeInsert ti.relation (TuplesExpr (RelRules (MkNonEmpty x xs))) []])
                         inputs
          program = MkUpdateProgram (ns.program PAdmit) ModeCall []
            (MkNonEmpty (insert ns RRoot (arms (.root)))
              ([insert ns RAdmission (arms (.admission)), insert ns RTask (MkNonEmpty t ts)] ++ inputChanges)) [] []
          grant = \r, seen => [ MkPolicy f.writer r (RuleInsert PolicyAll), MkPolicy f.writer r (RuleRead seen PolicyAll) ] in
      Done ([program], grant (ns.relation RRoot) (MkNonEmpty aRoot [aKind, aAt])
                       ++ grant (ns.relation RAdmission) (MkNonEmpty aRoot [aOutcome, aAt])
                       ++ grant (ns.relation RTask) (MkNonEmpty aRoot [aTask, aKind, aDue])
                       ++ concatMap (\ti => grant ti.relation (MkNonEmpty aRoot (aTask :: map (.name) ti.fields))) inputs)
