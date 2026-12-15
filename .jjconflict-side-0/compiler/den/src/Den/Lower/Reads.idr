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
import Den.Lower.Bind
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
      -- the app query's declared cardinality, which the check proves of the read (Analysis.Cardinality, GZ0318) from the
      -- claimed task's input row (the premise) and the inclusions its `founded` rows state
      -- and the relations it reads whole, the app query's declared scans (the cost its author stated, read through it)
      _ => Done (MkQuery name q.cardinality params (RelRules (MkNonEmpty rule [])) [] q.scans premise)
  where
    readsInput : Leaf False NoElement -> Bool
    readsInput (FromInput _) = True

||| One read of task kind `t` of an app snapshot, as a snapshot of den's, `<stem>Read<Task><Read>(root, task)`: each body
||| the app's, its every rule (at every depth) reading the task's input row first and the snapshot's parameters bound from
||| it (Den.Lower.Bind.boundRule, the caller binder), so every body reads one snapshot of the task's call. A
||| parameter the read leaves unbound is refused (DenSnapshotParameterUnbound), and a take or a search counted by a
||| parameter (DenSnapshotCountParam): a parameter's bound term is no count.
readSnapshot : JsonPath -> Name -> (s : FlowSigs) -> Fin s.nTasks -> SnapshotDesc -> NodeInput o v -> Read -> Outcome SnapshotDesc
readSnapshot at stem s i snap input r = let t = taskAt s i in
  case filter (\p => not (any (\b => b.field == p.name) r.binds)) snap.params of
    (p :: _) => refuse at (DenSnapshotParameterUnbound t.name snap.name p.name)
    [] => case (inputAtoms input, any (\b => anyLeaf readsInput b.value) r.binds) of
     (([], _, _), True) => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))
     ((atoms, params, _), _) =>
      mintComposed at stem s (ReadQuery i r.name) `andThen` \name =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      let args = MkArguments (map (\b => (b.field.text, lowerProj readLeaf b.value)) r.binds) []
=======
      let args = MkArguments (map (\b => (b.field, lowerProj readLeaf b.value)) r.binds) []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      let args = MkArguments (map (\b => (b.field, lowerProj readLeaf b.value)) r.binds) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      let args = MkArguments (map (\b => (b.field, lowerProj readLeaf b.value)) r.binds) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          count : CountDesc -> Outcome CountDesc
          count = \c => case c of
            CountLiteral n => Done (CountLiteral n)
            CountParam p => refuse at (DenSnapshotCountParam t.name snap.name p)
          body : SnapshotBodyDesc -> Outcome SnapshotBodyDesc
          body = \b => mapOutcome (\r => MkSnapshotBody b.name b.cardinality r b.scans) (eachRule (boundRule atoms args) count b.body) in
      case snap.bodies of
        MkNonEmpty b0 bs => mapOutcome (\(x, xs) => MkSnapshot name params (MkNonEmpty x xs)) (both (body b0) (gatherAll body bs))
  where
    readsInput : Leaf False NoElement -> Bool
    readsInput (FromInput _) = True

||| A task's read of an app program, lowered: a read of an app query as den's query, of an app snapshot as den's
||| snapshot (their names share one namespace, so a read's target is one or the other).
public export
data Lowered = LoweredQuery QueryDesc | LoweredSnapshot SnapshotDesc

readOf : JsonPath -> Name -> (s : FlowSigs) -> Fin s.nTasks -> List QueryDesc -> List SnapshotDesc -> NodeInput o v -> Read
      -> Outcome Lowered
readOf at stem s i app snaps input r = case findFirst (\q => q.name == r.query) snaps of
  Found snap => mapOutcome LoweredSnapshot (readSnapshot at stem s i snap input r)
  Missing => mapOutcome LoweredQuery (readQuery at stem s i app input r)

||| Every read of every task kind of a flow: den's queries and den's snapshots.
export
readsOf : JsonPath -> (f : Flow) -> List QueryDesc -> List SnapshotDesc -> FlowInputs f.sigs
       -> Outcome (List QueryDesc, List SnapshotDesc)
readsOf at f app snaps inputs =
  gatherAll (\i => gatherAll (readOf at f.stem f.sigs i app snaps (inputAt inputs (TaskIx i))) (taskAt f.sigs i).reads) (taskIxs f.sigs)
  `andThen` \ls => Done (concatMap queryOf (concat ls), concatMap snapshotOf (concat ls))
  where
    queryOf : Lowered -> List QueryDesc
    queryOf (LoweredQuery q) = [q]
    queryOf (LoweredSnapshot _) = []
    snapshotOf : Lowered -> List SnapshotDesc
    snapshotOf (LoweredSnapshot n) = [n]
    snapshotOf (LoweredQuery _) = []
