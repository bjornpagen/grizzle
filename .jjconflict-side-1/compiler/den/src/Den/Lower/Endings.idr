||| Den.Lower.Endings: what a group's or a root's finish sees of its children. A group's finish is read by its own task,
||| (root, task), the Group whose `finish` it is; a root's by the root alone (its one Group, group = root, names its one
||| finish), so a caller states the root and derives nothing. For each child kind the finish declares it reads,
|||   `<stem>Endings<Finish><Child>`          every ended child of that kind: its task (a task kind's) or group (a child
|||                                           group's), its outcome (a group's is its finish's Result), and its input's
|||                                           flat fields
|||   `<stem>Outputs<Finish><Child>`          every done child of that kind with its output's flat fields and the tag of
|||                                           each tagged field, where the kind outputs anything
|||   `<stem>Outputs<Finish><Child><F><Arm>`  every done child whose tagged field F holds Arm, with that arm's fields,
|||                                           one read an arm of fields (an arm of none is its tag in the read above)
|||   `<stem>Outputs<Finish><Child><F>`       every done child's sequence field F, one row an element: its position and
|||                                           the element's attributes
||| A child with no ending yet has no row; a failed child no output row; an arm a child did not take no arm row: no row
||| stands for a maybe, and no fact is stored twice (each read joins the relation that holds it).
module Den.Lower.Endings

import Data.List
import Data.List.Elem
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Check
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Payload

%default total

||| What a finish's endings of one child kind lowered to: the endings read, and the outputs read where the child kind
||| outputs any field.
public export
data ChildOutputs = NoOutputs | OutputsRead Name

||| One read of a finish's children's arm of a tagged output field: the field, the arm and the read.
public export
record ArmRead where
  constructor MkArmRead
  field : Name
  tag   : Name
  read  : Name

||| One read of a finish's children's output sequence field: the field and the read.
public export
record SeqRead where
  constructor MkSeqRead
  field : Name
  read  : Name

||| How a finish's reads are keyed: a group's finish by its own (root, task), a root's finish by its root.
public export
data FinishKey = ByFinishTask | ByRoot

public export
record EndingsReads where
  constructor MkEndingsReads
  finish    : Name
  child     : Name
  key       : FinishKey
  endings   : Name
  outputs   : ChildOutputs
  arms      : List ArmRead
  sequences : List SeqRead

-- One child kind of a finish, over the finish's Group (atom 0): its atoms after it, the guards they need, the child's
-- id (its task, or its group) under its column's name, the task whose Result and output rows hold its ending, and the
-- next two atom indices after its own.
record Child where
  constructor MkChild
  atoms  : List AtomDesc
  guards : List ExprDesc
  idCol  : DenCol
  id     : ExprDesc
  task   : ExprDesc
  next   : SafeNat
  next1  : SafeNat

childOf : FlowNames -> (s : FlowSigs) -> NodeIx s -> Child
childOf ns s (TaskIx i) =
  MkChild [ atom ns RMember [Bind ColRoot (param PRoot), Bind ColGroup (attrOf (Fixed RGroup) (safeNat 0) ColGroup)]
          , atom ns RTask [ Bind ColRoot (param PRoot), Bind ColTask (attrOf (Fixed RMember) (safeNat 1) ColTask)
                          , Bind ColKind (kindValue ns TaskKinds (taskAt s i).name) ] ]
    [] ColTask (attrOf (Fixed RMember) (safeNat 1) ColTask) (attrOf (Fixed RMember) (safeNat 1) ColTask) (safeNat 3) (safeNat 4)
childOf ns s (GroupIx i) =
  MkChild [ atom ns RGroup [ Bind ColRoot (param PRoot), Bind ColParent (attrOf (Fixed RGroup) (safeNat 0) ColGroup)
                           , Bind ColKind (kindValue ns GroupKinds (groupAt s i).name) ] ]
    -- a root's own group is its own parent: a child group is any other
    [ExprCompare CompareNe (attrOf (Fixed RGroup) (safeNat 1) ColGroup) (attrOf (Fixed RGroup) (safeNat 1) ColParent)]
    ColGroup (attrOf (Fixed RGroup) (safeNat 1) ColGroup) (attrOf (Fixed RGroup) (safeNat 1) ColFinish) (safeNat 2) (safeNat 3)

||| The child kind's output, as its lowered value holds it.
nodeKind : NodeIx s -> KindIx s
nodeKind (TaskIx i) = TaskKindIx i
nodeKind (GroupIx i) = GroupFinishIx i

||| How a finish kind's reads are keyed.
finishKey : KindIx s -> FinishKey
finishKey (RootFinishIx _) = ByRoot
finishKey _ = ByFinishTask

endingsOfChild : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> FlowOutputs f.sigs -> KindIx f.sigs -> NodeIx f.sigs
              -> Outcome (EndingsReads, List QueryDesc)
endingsOfChild at ns f inputs outputs k n =
  both (mintComposed at f.stem f.sigs (EndingsQuery k n)) (mintComposed at f.stem f.sigs (OutputsQuery k n)) `andThen` \(en, on) =>
  let c = childOf ns f.sigs n
      key = finishKey k
      (params, base) = case key of
        ByFinishTask => ([typed sha256 PRoot, typed sha256 PTask],
                         atom ns RGroup [Bind ColRoot (param PRoot), Bind ColFinish (param PTask)])
        ByRoot => ([typed sha256 PRoot], atom ns RGroup [Bind ColRoot (param PRoot), Bind ColGroup (param PRoot)])
      atoms0 = base :: c.atoms
      idOut = MkProjected (colName c.idCol) (HeadTerm c.id)
      ins = heldInput (inputAt inputs n)
      inFields = concatMap (.fields) ins
      -- the child's input row stands at c.next when it has one, its Result after it
      (inAtoms, resultAt) = case ins of
        [] => ([], c.next)
        (i :: _) => ([inputAtom i (param PRoot) c.id], c.next1)
      inOuts = map (\a => MkProjected a.name (HeadTerm (ExprAttribute c.next a.name))) inFields
      result = atom ns RResult [Bind ColRoot (param PRoot), Bind ColTask c.task]
      endingsRule = MkRule (atoms0 ++ inAtoms ++ [result]) c.guards
                      (MkNonEmpty idOut (MkProjected (colName ColOutcome) (HeadTerm (attrOf (Fixed RResult) resultAt ColOutcome)) :: inOuts))
      endings = MkQuery en Many params (RelRules (MkNonEmpty endingsRule [])) [] [] PremiseNone
      -- a read of the done child's rows of the relation `rel` (keyed by its root and task) at c.next
      ownRule = \rel, cols => MkRule (atoms0 ++ [MkAtom (SourceRelation rel) [MkBinding (colName ColRoot) (param PRoot), MkBinding (colName ColTask) c.task]])
                                c.guards (MkNonEmpty idOut (map (\x => MkProjected x (HeadTerm (ExprAttribute c.next x))) cols))
      ownQuery = \qn, rel, cols => MkQuery qn Many params (RelRules (MkNonEmpty (ownRule rel cols) [])) [] [] PremiseNone in
  case findFirst (\a => any (\x => caseless x.text == caseless a.name.text) [colName c.idCol, colName ColOutcome]) inFields of
    Found a => Refused (MkNonEmpty (denRefusal at f.stem (Twice ItemInputAttribute a.name)) [])
    Missing => case heldValue (outputAt outputs (nodeKind n)) of
      [] => Done (MkEndingsReads (kindName f.sigs k) (nodeName f.sigs n) key en NoOutputs [] [], [endings])
      (o :: _) =>
        let outs = ownQuery on o.relation (map (.name) o.fields ++ map (.field) o.tags)
            armsOf = \t => concatMap (\a => case a of { BareArm _ => []; FieldArm tag r fs => [(t.field, tag, r, fs)] }) (neToList t.arms) in
        gatherAll (\(fld, tag, r, fs) => mintComposed at f.stem f.sigs (OutputsArmQuery k n fld tag) `andThen` \qn =>
                      Done (MkArmRead fld tag qn, ownQuery qn r (map (.name) (neToList fs))))
                  (concatMap armsOf o.tags) `andThen` \armReads =>
        gatherAll (\q => mintComposed at f.stem f.sigs (OutputsSeqQuery k n q.field) `andThen` \qn =>
                      Done (MkSeqRead q.field qn, ownQuery qn q.relation (colName ColPosition :: map (.name) (neToList q.elements))))
                  o.sequences `andThen` \seqReads =>
        Done (MkEndingsReads (kindName f.sigs k) (nodeName f.sigs n) key en (OutputsRead on) (map fst armReads) (map fst seqReads),
              endings :: outs :: map snd armReads ++ map snd seqReads)

||| Every finish's endings and outputs reads, each group's then each root's, each child kind it reads in its order.
export
endingsOf : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> FlowOutputs f.sigs -> Outcome (List EndingsReads, List QueryDesc)
endingsOf at ns f inputs outputs =
  let finishes : List (KindIx f.sigs, List (NodeIx f.sigs))
      finishes = map (\i => (GroupFinishIx i, (groupGraphAt f i).endings)) (groupIxs f.sigs)
              ++ map (\i => (RootFinishIx i, (rootGraphAt f i).endings)) (rootIxs f.sigs) in
  gatherAll (\(k, ns') => gatherAll (endingsOfChild at ns f inputs outputs k) ns') finishes `andThen` \xss =>
  let xs = concat xss in Done (map (\(e, _) => e) xs, concatMap (\(_, q) => q) xs)
