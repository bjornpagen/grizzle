||| Den.Lower.Reads: a task's declared reads, each a query of the flow's writer that den's runtime runs for a claimed
||| task: `<stem>Read<Task><Read>(root, task)`, the app's query bound from the task's input row, its heading the app
||| query's. The binding is the task's own input (an input field, a literal, or a total computation of these: a read's
||| type, `Bind False NoElement`, admits nothing else), so a worker passes the task it holds and never the query's
||| parameters.
module Den.Lower.Reads

import Data.List
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Payload
import Den.Lower.Schema

%default total

refuse : JsonPath -> Unimplemented -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

-- A read bind's leaf: a field of the task's input row (atom 0).
readLeaf : Leaf False NoElement -> ExprDesc
readLeaf (FromInput n) = ExprAttribute (safeNat 0) n

||| The heading an app query answers: its rules' projected names (every arm's, the first's order).
headingOf : JsonPath -> Name -> QueryDesc -> Outcome (NonEmpty Name)
headingOf at t q = case q.body of
  RelRules (MkNonEmpty r _) => Done (neMap (.name) r.projection)
  _ => refuse at (DenReadOfNonUnion t q.name)

||| A read's atoms, parameters and the query's atom index over the task's input: its input row at the call's root and
||| task (atom 0, so the query is atom 1), or nothing for a task of no input field.
-- The read's input atom, its parameters, the app query's atom index, and the premise the call states: a task with an
-- input reads its input row (atom 0) at its (root, task) key, a row the claimed task's call holds.
inputAtoms : NodeInput o v -> (List AtomDesc, List ParamDesc, SafeNat, PremiseDesc)
inputAtoms (HasInput i) =
  ([inputAtom i (param PRoot) (param PTask)], [typed sha256 PRoot, typed sha256 PTask], safeNat 1, PremiseHeld i.relation)
inputAtoms NoInput = ([], [], safeNat 0, PremiseNone)

-- A rows leaf, over the sequence's row (atom 0) and the task's input row (atom 1): the value element its `value`
-- column, a tuple element's attribute its own column, an input field the input row's.
rowsLeaf : Leaf False e -> ExprDesc
rowsLeaf (FromInput n) = ExprAttribute (safeNat 1) n
rowsLeaf FromElement = ExprAttribute (safeNat 0) (colName ColValue)
rowsLeaf (FromElementAttribute a) = ExprAttribute (safeNat 0) a

||| A relation parameter bound to the rows of an input sequence field: one row per element of the claimed task's
||| sequence (`<stem><Task>Input<Field>` at the call's root and task), each attribute of the parameter by its term over
||| the element and the task's input row; the engine holds its heading to the parameter's (RowsOfAnotherHeading).
rowsArgument : JsonPath -> NodeInput o v -> RowsBind -> Outcome RowsArgumentDesc
rowsArgument at NoInput _ = Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))
rowsArgument at (HasInput i) rb = case findFirst (\q => q.field == rb.sequence) i.sequences of
  Missing => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))
  Found sq =>
    let seqAtom = MkAtom (SourceRelation sq.relation) [MkBinding (colName ColRoot) (param PRoot), MkBinding (colName ColTask) (param PTask)]
        rule = MkRule [seqAtom, inputAtom i (param PRoot) (param PTask)] []
                 (neMap (\b => MkProjected b.field (HeadTerm (lowerProj rowsLeaf b.value))) rb.tuple) in
    Done (MkRowsArgument rb.param (RelRules (MkNonEmpty rule [])))

||| One read of task kind `t`, as a query of den's.
readQuery : JsonPath -> Name -> (s : FlowSigs) -> Fin s.nTasks -> List QueryDesc -> NodeInput o v -> Read -> Outcome QueryDesc
readQuery at stem s i app input r = let t = taskAt s i in case findFirst (\q => q.name == r.query) app of
  Missing => Refused (MkNonEmpty (MkRefusal (InDescription at) (UnknownDeclaration DeclQuery r.query.text NoNearest)) [])
  Found q => headingOf at t.name q `andThen` \heading =>
    both (mintComposed at stem s (ReadQuery i r.name)) (gatherAll (rowsArgument at input) r.rows) `andThen` \(name, rows) =>
    let args = map (\b => MkArgument b.field (lowerProj readLeaf b.value)) r.binds
        (atoms, params, qAt, premise) = inputAtoms input
        rule = MkRule (atoms ++ [MkAtom (SourceQuery r.query args rows) []]) []
                 (neMap (\a => MkProjected a (HeadTerm (ExprAttribute qAt a))) heading) in
    case (atoms, any (\b => anyLeaf readsInput b.value) r.binds) of
      ([], True) => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))
      _ => Done (MkQuery name Many params (RelRules (MkNonEmpty rule [])) [] [] premise)
  where
    readsInput : Leaf False NoElement -> Bool
    readsInput (FromInput _) = True

||| Every read of every task kind of a flow.
export
readsOf : JsonPath -> (f : Flow) -> List QueryDesc -> FlowInputs f.sigs -> Outcome (List QueryDesc)
readsOf at f app inputs =
  gatherAll (\i => gatherAll (readQuery at f.stem f.sigs i app (inputAt inputs (TaskIx i))) (taskAt f.sigs i).reads) (taskIxs f.sigs) `andThen` \qs => Done (concat qs)
