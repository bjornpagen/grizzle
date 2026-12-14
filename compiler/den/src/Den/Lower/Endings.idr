||| Den.Lower.Endings: what a group's or a root's finish sees of its children, read by the finish's own task (its
||| (root, task), the Group whose `finish` it is): for each child kind the finish declares it reads,
|||   `<stem>Endings<Finish><Child>(root, task)`  every ended child of that kind: its task (a task kind's) or group (a
|||                                              child group's), and its outcome (a group's is its finish's Result)
|||   `<stem>Outputs<Finish><Child>(root, task)`  every done child of that kind with its output's flat fields and its
|||                                              tagged field's tag, where the kind outputs anything
||| A child with no ending yet has no row; a failed child no output row: no row stands for a maybe.
module Den.Lower.Endings

import Data.List
import Data.List.Elem
import Data.Fin
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Payload

%default total

||| What a finish's endings of one child kind lowered to: the endings read, and the outputs read where the child kind
||| outputs any field.
public export
data ChildOutputs = NoOutputs | OutputsRead Name

public export
record EndingsReads where
  constructor MkEndingsReads
  finish  : Name
  child   : Name
  endings : Name
  outputs : ChildOutputs

-- One child kind of a finish, over the finish's Group (atom 0): its atoms after it, the guards they need, the child's
-- id (its task, or its group) under its column's name, and the task whose Result and output rows hold its ending.
record Child where
  constructor MkChild
  atoms  : List AtomDesc
  guards : List ExprDesc
  idCol  : DenCol
  id     : ExprDesc
  task   : ExprDesc
  next   : SafeNat

childOf : FlowNames -> (s : FlowSigs) -> NodeIx s -> Child
childOf ns s (TaskIx i) =
  MkChild [ atom ns RMember [Bind ColRoot (param PRoot), Bind ColGroup (attrOf (Fixed RGroup) (safeNat 0) ColGroup)]
          , atom ns RTask [ Bind ColRoot (param PRoot), Bind ColTask (attrOf (Fixed RMember) (safeNat 1) ColTask)
                          , Bind ColKind (kindValue ns TaskKinds (taskAt s i).name) ] ]
    [] ColTask (attrOf (Fixed RMember) (safeNat 1) ColTask) (attrOf (Fixed RMember) (safeNat 1) ColTask) (safeNat 3)
childOf ns s (GroupIx i) =
  MkChild [ atom ns RGroup [ Bind ColRoot (param PRoot), Bind ColParent (attrOf (Fixed RGroup) (safeNat 0) ColGroup)
                           , Bind ColKind (kindValue ns GroupKinds (groupAt s i).name) ] ]
    -- a root's own group is its own parent: a child group is any other
    [ExprCompare CompareNe (attrOf (Fixed RGroup) (safeNat 1) ColGroup) (attrOf (Fixed RGroup) (safeNat 1) ColParent)]
    ColGroup (attrOf (Fixed RGroup) (safeNat 1) ColGroup) (attrOf (Fixed RGroup) (safeNat 1) ColFinish) (safeNat 2)

||| The child kind's output, as its lowered value holds it.
nodeKind : NodeIx s -> KindIx s
nodeKind (TaskIx i) = TaskKindIx i
nodeKind (GroupIx i) = GroupFinishIx i

endingsOfChild : JsonPath -> FlowNames -> (f : Flow) -> FlowOutputs f.sigs -> KindIx f.sigs -> NodeIx f.sigs
              -> Outcome (EndingsReads, List QueryDesc)
endingsOfChild at ns f outputs k n =
  both (mintComposed at f.stem f.sigs (EndingsQuery k n)) (mintComposed at f.stem f.sigs (OutputsQuery k n)) `andThen` \(en, on) =>
  let c = childOf ns f.sigs n
      params = [typed sha256 PRoot, typed sha256 PTask]
      base = atom ns RGroup [Bind ColRoot (param PRoot), Bind ColFinish (param PTask)] :: c.atoms
      result = atom ns RResult [Bind ColRoot (param PRoot), Bind ColTask c.task]
      idOut = MkProjected (colName c.idCol) (HeadTerm c.id)
      endingsRule = MkRule (base ++ [result]) c.guards
                      (MkNonEmpty idOut [MkProjected (colName ColOutcome) (HeadTerm (attrOf (Fixed RResult) c.next ColOutcome))])
      endings = MkQuery en Many params (RelRules (MkNonEmpty endingsRule [])) [] [] PremiseNone in
  case heldValue (outputAt outputs (nodeKind n)) of
    [] => Done (MkEndingsReads (kindName f.sigs k) (nodeName f.sigs n) en NoOutputs, [endings])
    (o :: _) =>
      let oAt = c.next
          owner = MkAtom (SourceRelation o.relation) [MkBinding (colName ColRoot) (param PRoot), MkBinding (colName ColTask) c.task]
          tagCols = case o.tagged of
            Found t => [MkProjected t.field (HeadTerm (ExprAttribute oAt t.field))]
            Missing => []
          outputsRule = MkRule (base ++ [owner]) c.guards
                          (MkNonEmpty idOut (map (\a => MkProjected a.name (HeadTerm (ExprAttribute oAt a.name))) o.fields ++ tagCols))
          outs = MkQuery on Many params (RelRules (MkNonEmpty outputsRule [])) [] [] PremiseNone in
      Done (MkEndingsReads (kindName f.sigs k) (nodeName f.sigs n) en (OutputsRead on), [endings, outs])

||| Every finish's endings and outputs reads, each group's then each root's, each child kind it reads in its order.
export
endingsOf : JsonPath -> FlowNames -> (f : Flow) -> FlowOutputs f.sigs -> Outcome (List EndingsReads, List QueryDesc)
endingsOf at ns f outputs =
  let finishes : List (KindIx f.sigs, List (NodeIx f.sigs))
      finishes = map (\i => (GroupFinishIx i, (groupGraphAt f i).endings)) (groupIxs f.sigs)
              ++ map (\i => (RootFinishIx i, (rootGraphAt f i).endings)) (rootIxs f.sigs) in
  gatherAll (\(k, ns') => gatherAll (endingsOfChild at ns f outputs k) ns') finishes `andThen` \xss =>
  let xs = concat xss in Done (map (\(e, _) => e) xs, concatMap (\(_, q) => q) xs)
