||| Den.Lower.Spawn: the rows one spawn writes, for every site of a spawn (a root's start at admission, an edge
||| at its source's commit, a group's own start): a task's Task, its Member (the group it was spawned in) and its
||| Input; a group's Group (its parent the spawning group, its finish computed in the row), its Input, and its start's
||| spawns in the group's group, each bound from the group's own bound input. One implementation, so a task spawned at
||| admission and one spawned by an edge are the same rows.
module Den.Lower.Spawn

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Payload

%default total

||| The rule context a spawn's rows are written in: the spawning row's atoms and guards, and its root.
public export
record Site where
  constructor MkSite
  atoms  : List AtomDesc
  guards : List ExprDesc
  root   : ExprDesc

||| Rows by the relation they insert into; a caller makes one change a relation, its rows the arms.
public export
Rows : Type
Rows = List (Name, RuleDesc)

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

natural : Nat -> ExprDesc
natural n = ExprLiteral (ValueTyped (TypeScalar ScalarNatural) (show n))

||| A start's child: named by its group, its kind and its position in the start.
export
startChild : FlowNames -> ExprDesc -> Name -> Nat -> ExprDesc
startChild ns group k i =
  ExprCompute FnFramedSha256 [group, ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) k.text), natural i]

||| A start bind's term, its input fields read through `resolve` (the spawning group's input as the site states it).
startTerm : (Name -> Lookup ExprDesc) -> Proj False NoElement -> Outcome ExprDesc
startTerm resolve = foldProj leaf (Done . ExprLiteral) (\fn, xs => mapOutcome (ExprCompute fn) (gatherAll id xs))
  where
    leaf : Leaf False NoElement -> Outcome ExprDesc
    leaf (FromInput n) = case resolve n of
      Found e => Done e
      Missing => Internal (MkIce InDenLower (Missed (LookupMember MField WholeInstallation)))

mutual
  ||| The rows spawning `target` named `id` in `group` write, its input bound by `binds`. A group spawns its start in
  ||| its own group; `fuel` is the flow's group count, which bounds a start's nesting (Den.Check refuses a group whose
  ||| start reaches itself), so the walk ends.
  export
  spawnNode : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Site -> (fuel : Nat) -> (group : ExprDesc)
           -> (id : ExprDesc) -> (target : NodeIx f.sigs) -> (binds : List (Name, ExprDesc)) -> Outcome Rows
  spawnNode at ns f inputs site fuel group id target binds = case target of
      TaskIx ti =>
        let t = taskAt f.sigs ti in
        let due = case t.due of
              AtSpawn => Done ExprTransactionTime
              AfterMillis ms _ => Done (plusMillis ExprTransactionTime (literalNatural (show ms)))
              AtAttribute n => case bound n of
                Found x => Done x
                Missing => Internal (MkIce InDenLower (Missed (LookupMember MBinding (SubjectNode at)))) in
        both due (inputRows (TaskIx ti)) `andThen` \(d, ins) =>
        Done ([ (ns.relation RTask, row RTask [Out ColTask id, Out ColKind (kindValue ns TaskKinds t.name), Out ColDue d])
              , (ns.relation RMember, row RMember [Out ColTask id, Out ColGroup group]) ] ++ ins)
      GroupIx gi => let g = groupAt f.sigs gi in case fuel of
        Z => Internal (MkIce InDenLower (FuelRanOut FuelGroupNesting))
        S fuel' =>
          both (inputRows (GroupIx gi)) (startRows at ns f inputs site fuel' id bound (groupGraphAt f gi).start) `andThen` \(ins, starts) =>
          Done ((ns.relation RGroup, row RGroup [Out ColGroup id, Out ColKind (kindValue ns GroupKinds g.name), Out ColParent group])
                :: ins ++ starts)
    where
      row : (r : DenRelation) -> {auto 0 ok : HasCol (Fixed r) ColRoot} -> List (OutOf (Fixed r)) -> RuleDesc
      row r cs = ruleDesc (into r site.atoms site.guards (MkNonEmpty (Out ColRoot site.root) cs))

      bound : Name -> Lookup ExprDesc
      bound n = mapLookup snd (findFirst (\b => fst b == n) binds)

      inputRows : NodeIx f.sigs -> Outcome Rows
      inputRows n = rowsOf (inputAt inputs n)
        where
          rowsOf : NodeInput o v -> Outcome Rows
          rowsOf NoInput = Done []
          rowsOf (HasInput ti) = gatherAll (\fd => case bound fd.name of
              Found x => Done (fd.name, x)
              Missing => Internal (MkIce InDenLower (Missed (LookupMember MBinding (SubjectNode at)))))
            ti.fields `andThen` \cols => Done [(ti.relation, inputRow ti site.atoms site.guards site.root id cols)]

  ||| The rows of a group's start, each child named by the group, its kind and its position, in that group, its binds
  ||| reading the group's input through `resolve`. A start of each of a sequence is refused by name.
  export
  startRows : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Site -> (fuel : Nat) -> (group : ExprDesc)
           -> (resolve : Name -> Lookup ExprDesc) -> List (StartSpawn f.sigs) -> Outcome Rows
  startRows at ns f inputs site fuel group resolve ss = go 0 ss
    where
      go : Nat -> List (StartSpawn f.sigs) -> Outcome Rows
      go _ [] = Done []
      go i (StartEach _ _ t _ :: _) = refuse at ("den start spawning each of a sequence into " ++ (nodeName f.sigs t).text)
      go i (StartOne t bs :: rest) =
        gatherAll (\b => mapOutcome (\e => (b.field, e)) (startTerm resolve b.value)) bs `andThen` \binds =>
        both (spawnNode at ns f inputs site fuel group (startChild ns group (nodeName f.sigs t) i) t binds) (go (S i) rest)
        `andThen` \(xs, ys) => Done (xs ++ ys)

||| One change a relation, its rows the arms, in the order the relations first appear.
export
changesOf : Rows -> List ChangeDesc
changesOf rows = go (nub (map fst rows))
  where
    go : List Name -> List ChangeDesc
    go [] = []
    go (r :: rs) = case map snd (filter (\x => fst x == r) rows) of
      [] => go rs
      (x :: xs) => MkChange ChangeInsert r (TuplesExpr (RelRules (MkNonEmpty x xs))) [] :: go rs
