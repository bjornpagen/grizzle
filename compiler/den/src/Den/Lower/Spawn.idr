||| Den.Lower.Spawn: the rows one spawn writes, for every place a spawn happens (a root's start at admission, an edge
||| at its source's commit, a group's own start): a task's Task, its Member (the scope it was spawned in) and its
||| Input; a group's Scope (its parent the spawning scope, its finish computed in the row), its Input, and its start's
||| spawns in the group's scope, each bound from the group's own bound input. One implementation, so a task spawned at
||| admission and one spawned by an edge are the same rows.
module Den.Lower.Spawn

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Den.Flow
import Den.Lower.Names
import Den.Lower.Schema
import Den.Lower.Payload

%default total

aRoot, aTask, aKind, aDue, aScope, aParent : Name
aRoot = word "root"
aTask = word "task"
aKind = word "kind"
aDue = word "due"
aScope = word "scope"
aParent = word "parent"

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

col : Name -> ExprDesc -> ProjectedDesc
col n e = MkProjected n (HeadTerm e)

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

natural : Nat -> ExprDesc
natural n = ExprLiteral (ValueTyped (TypeScalar ScalarNatural) (show n))

||| A start's child: named by its scope, its kind and its position in the start.
export
startChild : FlowNames -> ExprDesc -> Name -> Nat -> ExprDesc
startChild ns scope k i =
  ExprCompute FnFramedSha256 [scope, ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) k.text), natural i]

||| A start bind's term, its input fields read through `resolve` (the spawning scope's input as the site states it).
startTerm : (Name -> Lookup ExprDesc) -> Proj False NoElement -> Outcome ExprDesc
startTerm resolve (FromInput n) = case resolve n of
  Found e => Done e
  Missing => Internal (MkIce ("den start bind reads the input field " ++ n.text ++ " its scope does not hold"))
startTerm _ (Literal v) = Done (ExprLiteral v)
startTerm resolve (Computed fn ps) = mapOutcome (ExprCompute fn) (assert_total (gatherAll (startTerm resolve) ps))

mutual
  ||| The rows spawning `target` named `id` in `scope` write, its input bound by `binds`. A group spawns its start in
  ||| its own scope; `fuel` is the flow's group count, which bounds a start's nesting (Den.Check refuses a group whose
  ||| start reaches itself), so the walk ends.
  export
  spawnNode : JsonPath -> FlowNames -> Flow -> List TaskInput -> Site -> (fuel : Nat) -> (scope : ExprDesc)
           -> (id : ExprDesc) -> (target : Name) -> (binds : List (Name, ExprDesc)) -> Outcome Rows
  spawnNode at ns f inputs site fuel scope id target binds = case nodeIn f.tasks f.groups target of
      Missing => Internal (MkIce ("den spawn target " ++ target.text ++ " is no kind of its flow"))
      Found (TaskNode t) =>
        let kindLit = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration ETaskKind) SubsetEvery) t.name.text)
            due = case t.due of
              AtSpawn => Done ExprTransactionTime
              AfterMillis ms _ => Done (ExprCompute FnPlusMillis [ExprTransactionTime, literalNatural (show ms)])
              AtAttribute n => case bound n of
                Found x => Done x
                Missing => Internal (MkIce ("den task " ++ t.name.text ++ "'s due field is bound by no spawn")) in
        both due (inputRows t.name aTask) `andThen` \(d, ins) =>
        Done ([ (ns.relation RTask, row [col aTask id, col aKind kindLit, col aDue d])
              , (ns.relation RMember, row [col aTask id, col aScope scope]) ] ++ ins)
      Found (GroupNode g) => case fuel of
        Z => Internal (MkIce ("den group " ++ g.name.text ++ "'s start nests past the flow's groups"))
        S fuel' =>
          let kindLit = ExprLiteral (ValueTyped (TypeEnum (ns.enumeration EScopeKind) SubsetEvery) g.name.text) in
          both (inputRows g.name aScope) (startRows at ns f inputs site fuel' id bound g.start) `andThen` \(ins, starts) =>
          Done ((ns.relation RScope, row [col aScope id, col aKind kindLit, col aParent scope]) :: ins ++ starts)
    where
      row : List ProjectedDesc -> RuleDesc
      row cs = MkRule site.atoms site.guards (MkNonEmpty (col aRoot site.root) cs)

      bound : Name -> Lookup ExprDesc
      bound n = mapLookup snd (findFirst (\b => fst b == n) binds)

      inputRows : Name -> Name -> Outcome Rows
      inputRows k keyAttr = case findFirst (\x => x.task == k) inputs of
        Missing => Done []
        Found ti => gatherAll (\fd => case bound fd.name of
            Found x => Done (col fd.name x)
            Missing => Internal (MkIce ("den kind " ++ k.text ++ "'s input field " ++ fd.name.text ++ " is bound by no spawn")))
          ti.fields `andThen` \cols => Done [(ti.relation, row (col keyAttr id :: cols))]

  ||| The rows of a scope's start, each child named by the scope, its kind and its position, in that scope, its binds
  ||| reading the scope's input through `resolve`. A start of each of a sequence is refused by name.
  export
  startRows : JsonPath -> FlowNames -> Flow -> List TaskInput -> Site -> (fuel : Nat) -> (scope : ExprDesc)
           -> (resolve : Name -> Lookup ExprDesc) -> List StartSpawn -> Outcome Rows
  startRows at ns f inputs site fuel scope resolve ss = go 0 ss
    where
      go : Nat -> List StartSpawn -> Outcome Rows
      go _ [] = Done []
      go i (StartEach _ _ t _ :: _) = refuse at ("den start spawning each of a sequence into " ++ t.text)
      go i (StartOne t bs :: rest) =
        gatherAll (\b => mapOutcome (\e => (b.field, e)) (startTerm resolve b.value)) bs `andThen` \binds =>
        both (spawnNode at ns f inputs site fuel scope (startChild ns scope t i) t binds) (go (S i) rest)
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
