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

||| A start's child: named by its group, its kind and its position in the start.
export
startChild : FlowNames -> ExprDesc -> Name -> Nat -> ExprDesc
startChild ns group k i =
  ExprCompute FnFramedSha256 [group, ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) k.text), literalNatural i]

||| A start bind's term, its input fields read through `resolve` (the spawning group's input as the site states it).
startTerm : (Name -> Lookup ExprDesc) -> Proj False NoElement -> Outcome ExprDesc
startTerm resolve = foldProj leaf (Done . ExprLiteral) (\fn, xs => mapOutcome (ExprCompute fn) (gatherAll id xs))
  where
    leaf : Leaf False NoElement -> Outcome ExprDesc
    leaf (FromInput n) = case resolve n of
      Found e => Done e
      Missing => Internal (MkIce InDenLower (Missed (LookupMember MField WholeInstallation)))

||| Each value of an environment made by `g`.
export
traverseEnv : (a -> Outcome b) -> Env fs a -> Outcome (Env fs b)
traverseEnv _ EnvNil = Done EnvNil
traverseEnv g (EnvCons n x xs) = both (g x) (traverseEnv g xs) `andThen` \(y, ys) => Done (EnvCons n y ys)

||| The value bound to an input field, by its name, for a start reading its group's input.
envLookup : Env fs a -> Name -> Lookup a
envLookup EnvNil _ = Missing
envLookup (EnvCons f x xs) n = if f == n then Found x else envLookup xs n

||| When a spawned task is due: at once, after a delay, or at the timestamp bound to its input field.
dueOf : Due v -> Env (fieldNames v) ExprDesc -> ExprDesc
dueOf AtSpawn _ = ExprTransactionTime
dueOf (AfterMillis ms _) _ = plusMillis ExprTransactionTime (literalMillis ms)
dueOf (AtAttribute i) binds = envAt binds i

||| A spawn's row of one of den's relations, in its site.
spawnRow : Site -> (r : DenRelation) -> {auto 0 ok : HasCol (Fixed r) ColRoot} -> List (OutOf (Fixed r)) -> RuleDesc
spawnRow site r cs = ruleDesc (into r site.atoms site.guards (MkNonEmpty (Out ColRoot site.root) cs))

||| A spawned node's input row, every field its binding: none for a node of no input field.
inputRowsOf : Site -> NodeInput o v -> (id : ExprDesc) -> List (Name, ExprDesc) -> Rows
inputRowsOf _ NoInput _ _ = []
inputRowsOf site (HasInput ti) id cols = [(ti.relation, inputRow ti site.atoms site.guards site.root id cols)]

mutual
  ||| The rows spawning `target` named `id` in `group` write, its input bound by `binds`, one value of each of its input
  ||| fields. A group spawns its start in its own group; `fuel` is the flow's group count, which bounds a start's
  ||| nesting (Den.Check refuses a group whose start reaches itself), so the walk ends.
  export
  spawnNode : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Site -> (fuel : Nat) -> (group : ExprDesc)
           -> (id : ExprDesc) -> (target : NodeIx f.sigs) -> Env (fieldNames (nodeInput f.sigs target)) ExprDesc
           -> Outcome Rows
  spawnNode at ns f inputs site fuel group id (TaskIx ti) binds =
    Done ([ (ns.relation RTask, spawnRow site RTask
                [Out ColTask id, Out ColKind (kindValue ns TaskKinds (taskAt f.sigs ti).name), Out ColDue (dueOf (taskAt f.sigs ti).due binds)])
          , (ns.relation RMember, spawnRow site RMember [Out ColTask id, Out ColGroup group]) ]
          ++ inputRowsOf site (inputAt inputs (TaskIx ti)) id (envList binds))
  spawnNode at ns f inputs site Z group id (GroupIx gi) binds = Internal (MkIce InDenLower (FuelRanOut FuelGroupNesting))
  spawnNode at ns f inputs site (S fuel') group id (GroupIx gi) binds =
    startRows at ns f inputs site fuel' id (envLookup binds) (groupGraphAt f gi).start `andThen` \starts =>
    Done ((ns.relation RGroup, spawnRow site RGroup
             [Out ColGroup id, Out ColKind (kindValue ns GroupKinds (groupAt f.sigs gi).name), Out ColParent group])
          :: inputRowsOf site (inputAt inputs (GroupIx gi)) id (envList binds) ++ starts)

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
        traverseEnv (startTerm resolve) bs `andThen` \binds =>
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
