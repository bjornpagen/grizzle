||| Den.Lower.Admit: a flow's admission, `<stem>AdmitRoots`, the one program that turns pending requests into roots.
||| A request is pending while its root has no Admission row. Admission writes, for every pending request whose gates
||| hold, its Root, its Admission (admitted) and its start, in one call under the root's lock group, so a request
||| decides nothing a concurrent request contradicts and a root never starts twice (Root's and Admission's keys). A
||| request whose gates do not hold stays pending, visible to its caller as a request with no Admission row.
|||
||| Gates lowered here: the root kind's window (the UTC hour of the call's instant in `[opens, closes)`). The exclusive
||| seat (h5, h6), the Idle precondition (h7) and a start that spawns (its children's payloads) are refused by name
||| until their relations land; a root of no start spawns its finish, due at once.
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

||| One request's arm of each change: its pending rows (no Admission of their root) whose gates hold.
record Arms where
  constructor MkArms
  root : RuleDesc
  admission : RuleDesc
  task : RuleDesc

armsOf : JsonPath -> FlowNames -> Request -> Outcome Arms
armsOf at ns q =
  let r = q.rootKind in
  case (r.exclusive, r.precondition, r.start) of
    (ExclusiveBy _ _, _, _) => refuse at ("den root " ++ r.name.text ++ "'s exclusive seat at admission")
    (_, Idle _, _) => refuse at ("den root " ++ r.name.text ++ "'s idle precondition at admission")
    (_, _, _ :: _) => refuse at ("den root " ++ r.name.text ++ "'s start spawns at admission")
    (NotExclusive, Unconditional, []) =>
      let pending = MkAtom (SourceRelation q.relation.name) []
          unadmitted = ExprAntijoin (SourceRelation (ns.relation RAdmission)) [MkBinding aRoot (own aRoot)]
          guards = unadmitted :: windowGuards r.window
          rule = \ps => MkRule [pending] guards ps
          rootKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ERootKind) SubsetEvery) r.name.text)
          finishKind = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ETaskKind) SubsetEvery) r.finish.kind.text) in
      Done (MkArms
        (rule (MkNonEmpty (col aRoot (own aRoot)) [col aKind rootKind]))
        (rule (MkNonEmpty (col aRoot (own aRoot)) [col aOutcome (ExprLiteral (admissionValue ns Admitted))]))
        (rule (MkNonEmpty (col aRoot (own aRoot))
          [ col aTask (ExprCompute FnFramedSha256 [own aRoot, finishKind]), col aKind finishKind
          , col aDue ExprTransactionTime ])))

insert : FlowNames -> DenRelation -> NonEmpty RuleDesc -> ChangeDesc
insert ns r arms = MkChange ChangeInsert (ns.relation r) (TuplesExpr (RelRules arms)) []

||| The flow's admission program, if it has a commanded root; its writer's grants on the relations it writes.
export
admissionOf : JsonPath -> FlowNames -> Flow -> List Request -> Outcome (List UpdateProgramDesc, List PolicyDesc)
admissionOf _ _ _ [] = Done ([], [])
admissionOf at ns f (q :: qs) = gatherAll (armsOf at ns) (q :: qs) `andThen` \as => case as of
  [] => Internal (MkIce "den's admission lost its requests")
  (a :: rest) =>
    let arms = \sel => MkNonEmpty (sel a) (map sel rest)
        program = MkUpdateProgram (ns.program PAdmit) ModeCall []
          (MkNonEmpty (insert ns RRoot (arms (.root)))
            [insert ns RAdmission (arms (.admission)), insert ns RTask (arms (.task))]) [] []
        grant = \r, seen => [ MkPolicy f.writer (ns.relation r) (RuleInsert PolicyAll)
                            , MkPolicy f.writer (ns.relation r) (RuleRead seen PolicyAll) ] in
    Done ([program], grant RRoot (MkNonEmpty aRoot [aKind, aAt]) ++ grant RAdmission (MkNonEmpty aRoot [aOutcome, aAt])
                     ++ grant RTask (MkNonEmpty aRoot [aTask, aKind, aDue]))
