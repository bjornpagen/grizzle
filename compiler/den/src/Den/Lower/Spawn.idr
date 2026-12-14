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

refuse : JsonPath -> Unimplemented -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

||| A whole sequence's rows as a site reads them: an atom of its relation (an input's sequence relation, or a commit's
||| relation parameter of an output sequence) at the bindings that pick one owner's rows. Each row holds `position`,
||| `prior` and its element's attributes (a value's `value`, a tuple's own), by those names.
public export
record SeqSource where
  constructor MkSeqSource
  source : SourceDesc
  binds  : List BindingDesc

||| What a spawn binds an input field to: a term (a flat field), or a whole sequence's rows (a sequence field).
public export
data Bound = BindTerm ExprDesc | BindRows SeqSource

||| A bind's projection as what it binds, its leaves resolved by `leaf`: a leaf naming a sequence binds its rows; any
||| other projection is a term, and a sequence inside a computation is refused (as `DenSequenceBinding` of `kind`'s
||| field `field`).
export
boundOf : JsonPath -> (kind : Name) -> (Leaf o e -> Outcome Bound) -> Name -> Proj o e -> Outcome Bound
boundOf at kind leaf field (Reach l) = leaf l
boundOf at kind leaf field p = mapOutcome BindTerm (foldProj term (Done . ExprLiteral) (\fn, xs => mapOutcome (ExprCompute fn) (gatherAll id xs)) p)
  where
    term : Leaf o e -> Outcome ExprDesc
    term l = leaf l `andThen` \b => case b of
      BindTerm x => Done x
      BindRows _ => refuse at (DenSequenceBinding kind field)

||| Each value of an environment made by `g`, with its field's name.
export
traverseEnv : (Name -> a -> Outcome b) -> Env fs a -> Outcome (Env fs b)
traverseEnv _ EnvNil = Done EnvNil
traverseEnv g (EnvCons n x xs) = both (g n x) (traverseEnv g xs) `andThen` \(y, ys) => Done (EnvCons n y ys)

||| A start's child: named by its group, its kind and its position in the start (and, spawned for each element of a
||| sequence, the element's position).
export
startChild : FlowNames -> ExprDesc -> Name -> Nat -> List ExprDesc -> ExprDesc
startChild ns group k i extra =
  ExprCompute FnFramedSha256 ([group, ExprLiteral (ValueTyped (TypeText [] BytesUnbounded) k.text), literalNatural i] ++ extra)

||| A leaf of a start's bind spawning for each element of a sequence (its row the atom `n`): the group's input through
||| `input`, or the element's value or attribute.
eachLeaf : (Name -> Outcome Bound) -> SafeNat -> Leaf False e -> Outcome Bound
eachLeaf input _ (FromInput m) = input m
eachLeaf _ n FromElement = Done (BindTerm (ExprAttribute n (colName ColValue)))
eachLeaf _ n (FromElementAttribute a) = Done (BindTerm (ExprAttribute n a))

||| The value bound to an input field, by its name, for a start reading its group's input.
envLookup : Env fs a -> Name -> Lookup a
envLookup EnvNil _ = Missing
envLookup (EnvCons f x xs) n = if f == n then Found x else envLookup xs n

||| A term a flat field is bound to; a sequence there is refused.
scalarOf : JsonPath -> Name -> Name -> Bound -> Outcome ExprDesc
scalarOf _ _ _ (BindTerm e) = Done e
scalarOf at k fld (BindRows _) = refuse at (DenSequenceBinding k fld)

||| When a spawned task is due: at once, after a delay, or at the timestamp bound to its input field.
dueOf : JsonPath -> Name -> Due v -> Env (fieldNames v) Bound -> Outcome ExprDesc
dueOf _ _ AtSpawn _ = Done ExprTransactionTime
dueOf _ _ (AfterMillis ms _) _ = Done (plusMillis ExprTransactionTime (literalMillis ms))
dueOf at k (AtAttribute i) binds = scalarOf at k k (envAt binds i)

||| A spawn's row of one of den's relations, in its site.
spawnRow : Site -> (r : DenRelation) -> {auto 0 ok : HasCol (Fixed r) ColRoot} -> List (OutOf (Fixed r)) -> RuleDesc
spawnRow site r cs = ruleDesc (into r site.atoms site.guards (MkNonEmpty (Out ColRoot site.root) cs))

||| The index of an atom appended after a site's atoms.
nextAtom : JsonPath -> Site -> Outcome SafeNat
nextAtom at site = case mkSafeNat (length site.atoms) of
  TooLarge => Internal (MkIce InDenLower (Unadmitted (AdmittedRange (SubjectNode at))))
  IsSafeNat n => Done n

||| A sequence field's rows copied whole into a spawned node's sequence relation: each source row at its position.
seqCopy : JsonPath -> Site -> InputOwner -> (id : ExprDesc) -> InputSeq -> SeqSource -> Outcome (Name, RuleDesc)
seqCopy at site o id q src = nextAtom at site `andThen` \n =>
  let as = site.atoms ++ [MkAtom src.source src.binds]
      col = \c => ExprAttribute n (colName c)
      fields : {0 k : ComposedShape} -> List (OutOf (Composed k))
      fields = map (\a => OutField a.name (ExprAttribute n a.name)) (neToList q.elements) in
  Done (q.relation, case o of
    OfTask => ruleDesc (intoComposed SSeq as site.guards
                (MkNonEmpty (Out ColRoot site.root) ([Out ColTask id, Out ColPosition (col ColPosition), Out ColPrior (col ColPrior)] ++ fields)))
    OfGroup => ruleDesc (intoComposed SGroupSeq as site.guards
                (MkNonEmpty (Out ColRoot site.root) ([Out ColGroup id, Out ColPosition (col ColPosition), Out ColPrior (col ColPrior)] ++ fields))))

||| A spawned node's input: its row, every flat field its term, and each sequence field's rows copied from the
||| sequence bound to it; none for a node of no input field.
inputRowsOf : JsonPath -> Name -> Site -> NodeInput o v -> (id : ExprDesc) -> Env fs Bound -> Outcome Rows
inputRowsOf _ _ _ NoInput _ _ = Done []
inputRowsOf at k site (HasInput ti) id binds =
  gatherAll flat ti.fields `andThen` \cols =>
  gatherAll copy ti.sequences `andThen` \seqs =>
  Done ((ti.relation, inputRow ti site.atoms site.guards site.root id cols) :: seqs)
  where
    bound : Name -> Outcome Bound
    bound n = case envLookup binds n of
      Found b => Done b
      Missing => Internal (MkIce InDenLower (Missed (LookupMember MField (SubjectNode at))))
    flat : AttributeDesc -> Outcome (Name, ExprDesc)
    flat a = bound a.name `andThen` \b => mapOutcome (a.name,) (scalarOf at k a.name b)
    copy : InputSeq -> Outcome (Name, RuleDesc)
    copy q = bound q.field `andThen` \b => case b of
      BindRows src => seqCopy at site ti.owner id q src
      BindTerm _ => refuse at (DenSequenceBinding k q.field)

mutual
  ||| The rows spawning `target` named `id` in `group` write, its input bound by `binds`, one value of each of its input
  ||| fields. A group spawns its start in its own group; `fuel` is the flow's group count, which bounds a start's
  ||| nesting (Den.Check refuses a group whose start reaches itself), so the walk ends.
  export
  spawnNode : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Site -> (fuel : Nat) -> (group : ExprDesc)
           -> (id : ExprDesc) -> (target : NodeIx f.sigs) -> Env (fieldNames (nodeInput f.sigs target)) Bound
           -> Outcome Rows
  spawnNode at ns f inputs site fuel group id (TaskIx ti) binds =
    let k = (taskAt f.sigs ti).name in
    dueOf at k (taskAt f.sigs ti).due binds `andThen` \due =>
    inputRowsOf at k site (inputAt inputs (TaskIx ti)) id binds `andThen` \ins =>
    Done ([ (ns.relation RTask, spawnRow site RTask [Out ColTask id, Out ColKind (kindValue ns TaskKinds k), Out ColDue due])
          , (ns.relation RMember, spawnRow site RMember [Out ColTask id, Out ColGroup group]) ]
          ++ ins)
  spawnNode at ns f inputs site Z group id (GroupIx gi) binds = Internal (MkIce InDenLower (FuelRanOut FuelGroupNesting))
  spawnNode at ns f inputs site (S fuel') group id (GroupIx gi) binds =
    let k = (groupAt f.sigs gi).name in
    startRows at ns f inputs site fuel' id (envLookup binds) (groupGraphAt f gi).start `andThen` \starts =>
    inputRowsOf at k site (inputAt inputs (GroupIx gi)) id binds `andThen` \ins =>
    Done ((ns.relation RGroup, spawnRow site RGroup [Out ColGroup id, Out ColKind (kindValue ns GroupKinds k), Out ColParent group])
          :: ins ++ starts)

  ||| The rows of a group's start, each child named by the group, its kind and its position, in that group, its binds
  ||| reading the group's input through `resolve`; a start of each element of an input sequence reads the sequence's rows
  ||| (an atom after the site's), each child named also by the element's position.
  export
  startRows : JsonPath -> FlowNames -> (f : Flow) -> FlowInputs f.sigs -> Site -> (fuel : Nat) -> (group : ExprDesc)
           -> (resolve : Name -> Lookup Bound) -> List (StartSpawn f.sigs) -> Outcome Rows
  startRows at ns f inputs site fuel group resolve ss = go 0 ss
    where
      fromInput : Name -> Outcome Bound
      fromInput n = case resolve n of
        Found b => Done b
        Missing => Internal (MkIce InDenLower (Missed (LookupMember MField WholeInstallation)))
      go : Nat -> List (StartSpawn f.sigs) -> Outcome Rows
      go _ [] = Done []
      go i (StartOne t bs :: rest) =
        let k = nodeName f.sigs t in
        traverseEnv (boundOf at k (eachLeaf fromInput (safeNat 0))) bs `andThen` \binds =>
        both (spawnNode at ns f inputs site fuel group (startChild ns group k i []) t binds) (go (S i) rest)
        `andThen` \(xs, ys) => Done (xs ++ ys)
      go i (StartEach sq e t bs :: rest) =
        let k = nodeName f.sigs t in
        fromInput sq `andThen` \b => case b of
          BindTerm _ => refuse at (DenSequenceBinding k sq)
          BindRows src => nextAtom at site `andThen` \n =>
            let site' = { atoms $= (++ [MkAtom src.source src.binds]) } site in
            traverseEnv (boundOf at k (eachLeaf fromInput n)) bs `andThen` \binds =>
            both (spawnNode at ns f inputs site' fuel group (startChild ns group k i [ExprAttribute n (colName ColPosition)]) t binds)
                 (go (S i) rest)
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
      (x :: xs) => oneBranch ChangeInsert r (TuplesExpr (RelRules (MkNonEmpty x xs))) [] :: go rs
