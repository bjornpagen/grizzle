||| Den.Lower.Reads: a task's declared reads, each a query of the flow's writer that den's runtime runs for a claimed
||| task: `<stem>Read<Task><Read>(root, task)`, the app's query bound from the task's input row, its heading the app
||| query's. The binding is the task's own input (an input field, a literal, or a total computation of these: a read's
||| type, `Bind False NoElement`, admits nothing else), so a worker passes the task it holds and never the query's
||| parameters.
module Den.Lower.Reads

import Data.List
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Payload
import Den.Lower.Schema

%default total

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

-- A read bind's term over the task's input row (atom 0).
readTerm : Proj False NoElement -> ExprDesc
readTerm (FromInput n) = ExprAttribute (safeNat 0) n
readTerm (Literal v) = ExprLiteral v
readTerm (Computed fn ps) = ExprCompute fn (assert_total (map readTerm ps))

||| The heading an app query answers: its rules' projected names (every arm's, the first's order).
headingOf : JsonPath -> Name -> QueryDesc -> Outcome (NonEmpty Name)
headingOf at t q = case q.body of
  RelRules (MkNonEmpty r _) => Done (neMap (.name) r.projection)
  _ => refuse at ("den task " ++ t.text ++ "'s read of the query " ++ q.name.text ++ ", whose body is no union of rules")

||| A read's atoms, parameters and the query's atom index over the task's input: its input row at the call's root and
||| task (atom 0, so the query is atom 1), or nothing for a task of no input field.
inputAtoms : NodeInput o v -> (List AtomDesc, List ParamDesc, SafeNat)
inputAtoms (HasInput i) = ([inputAtom i (param PRoot) (param PTask)], [typed sha256 PRoot, typed sha256 PTask], safeNat 1)
inputAtoms NoInput = ([], [], safeNat 0)

||| One read of task kind `t`, as a query of den's.
readQuery : JsonPath -> Name -> List QueryDesc -> NodeInput o v -> TaskKind -> Read -> Outcome QueryDesc
readQuery at stem app input t r = case findFirst (\q => q.name == r.query) app of
  Missing => Refused (MkNonEmpty (MkRefusal (InDescription at) (UnknownDeclaration DeclQuery r.query.text NoNearest)) [])
  Found q => headingOf at t.name q `andThen` \heading =>
    mintComposed at stem ("Read" ++ t.name.text ++ capitalised r.name) `andThen` \name =>
    let args = map (\b => MkArgument b.field (readTerm b.value)) r.binds
        (atoms, params, qAt) = inputAtoms input
        rule = MkRule (atoms ++ the (List AtomDesc) [MkAtom (SourceQuery r.query args) []]) []
                 (neMap (\a => MkProjected a (HeadTerm (ExprAttribute qAt a))) heading) in
    case (atoms, any (\b => readsInput b.value) r.binds) of
      ([], True) => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))
      _ => Done (MkQuery name Many params (RelRules (MkNonEmpty rule [])))
  where
    readsInput : Proj False NoElement -> Bool
    readsInput (FromInput _) = True
    readsInput (Literal _) = False
    readsInput (Computed _ ps) = any (assert_total readsInput) ps

||| Every read of every task kind of a flow.
export
readsOf : JsonPath -> (f : Flow) -> List QueryDesc -> FlowInputs f.sigs -> Outcome (List QueryDesc)
readsOf at f app inputs =
  gatherAll (\i => let t = taskAt f.sigs i in gatherAll (readQuery at f.stem app (inputAt inputs (TaskIx i)) t) t.reads) (taskIxs f.sigs) `andThen` \qs => Done (concat qs)
