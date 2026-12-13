||| The one prover, with an explicit goal.
|||
||| Every implication question the analyses ask of the schema's dependencies is one `Goal`, and `cover deps g` answers
||| it with a proof `Cover deps g` (private constructors, minted here only, indexed by the dependencies it holds under)
||| or `Missing`:
|||
|||   - `KeyGoal rel cols`: the columns `cols` of `rel` contain a key of `rel` once closed under its functional
|||     dependencies (attribute closure, Beeri and Bernstein 1979: each dependency counts down its distinct left-hand
|||     columns);
|||   - `InclusionGoal inc`: the inclusion dependency follows from the declared ones holding at least as long as it does
|||     (an `Immediate` goal from `Immediate` ones alone) by reflexivity, projection and permutation, and transitivity,
|||     the axioms Casanova, Fagin and Papadimitriou (1984) prove complete for inclusion dependencies; decided by a
|||     breadth-first search over (relation, column sequence) states, each enqueued once;
|||   - `PrefixGoal rel fixed order`: the longest leading run of distinct columns of `order` inside `fixed`, at least one.
|||
||| Keys and inclusion dependencies together have an undecidable implication problem; `cover` never mixes them, so a
||| `Missing` means "not proved", never "false", and every proof is sound.
|||
||| A region's facts reach a goal through `fixedColumns` (the columns of one atom whose classes are available) and
||| `determinedColumns`.
module Grizzle.Analysis.Cover

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Closure
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Refusal

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Dependencies

||| A functional dependency of one relation: `lhs` determines `rhs` (a computed attribute's inputs determine it).
public export
record Fd where
  constructor MkFd
  lhs : List Bits32
  rhs : List Bits32

||| What one relation declares: its columns' names (in heading order), its keys (the primary key first, so never none),
||| its other functional dependencies, and its columns whose values have no byte bound (a text no btree entry holds).
public export
record RelDeps where
  constructor MkRelDeps
  columnNames : List String
  relKeys : NonEmpty (NonEmpty Bits32)
  relFds : List Fd
  noByteBound : List Bits32

||| A relation's column count.
export
relArity : RelDeps -> Bits32
relArity rd = cast (length rd.columnNames)

enforcementTag : InclusionEnforcement -> Nat
enforcementTag Immediate = 0
enforcementTag AtCommit = 1

||| An inclusion dependency `incFrom[f1, f2, ..] ⊆ incTo[t1, t2, ..]`, its column pairs `(f_i, t_i)` in order (one list,
||| so the two sides have one length by construction), and when it holds (Check.Schema's InclusionEnforcement: at
||| every statement, or only at commit, when inside a transaction it is no premise).
public export
record Inclusion where
  constructor MkInclusion
  incFrom : QualName
  incTo : QualName
  incPairs : NonEmpty (Bits32, Bits32)
  incEnforcement : InclusionEnforcement

export
fromCols : Inclusion -> List Bits32
fromCols i = map fst (neToList i.incPairs)

export
toCols : Inclusion -> List Bits32
toCols i = map snd (neToList i.incPairs)

export
Eq Inclusion where
  MkInclusion a b ps t == MkInclusion c d qs u =
    a == c && b == d && neToList ps == neToList qs && enforcementTag t == enforcementTag u

||| The schema's dependencies: each relation's, and the declared inclusion dependencies.
public export
record Dependencies where
  constructor MkDependencies
  relations : TotalMap QualName RelDeps
  inclusions : List Inclusion

||| The dependencies a checked schema declares: each relation's columns, keys (its primary key, then each declared
||| key), its columns of no byte bound, and its inclusion dependencies with their enforcement. A computed attribute
||| states no functional dependency here: inputs equal under PostgreSQL's `=` need not give equal outputs (numeric
||| 1.0 = 1.00, yet their text differs), so its dependency waits on a proof its expression respects `=`. Every name a constraint states resolves (Check.Schema checked it), so one that
||| does not is an internal compiler error, never a dependency quietly dropped.
export
dependenciesOf : CheckedSchema -> Outcome Dependencies
dependenciesOf c =
  let rels = concatMap (\sd => map (\r => MkQualName (MkSchemaName sd.name.text) r.name.text) sd.relations)
                       (neToList (checkedDesc c).schemas)
   in andThen (gatherAll (\q => mapOutcome (\rd => (q, rd)) (relDeps q)) rels) (\entries =>
        mapOutcome (\incs => MkDependencies (mapFromList entries) (concat incs)) (gatherAll inclusionsOut rels))
  where
    ice : String -> Outcome a
    ice what = Internal (MkIce ("Analysis.Cover.dependenciesOf: " ++ what))

    position : List String -> String -> Lookup Bits32
    position names n = go 0 names
      where
        go : Bits32 -> List String -> Lookup Bits32
        go _ [] = Missing
        go i (m :: ms) = if m == n then Found i else go (i + 1) ms

    positions : QualName -> List String -> List String -> Outcome (NonEmpty Bits32)
    positions q names cols =
      case neFromList cols of
        EmptyList => ice ("a constraint of " ++ q.name ++ " names no column")
        HasElements ne => gatherNe (neToList ne)
      where
        gatherNe : List String -> Outcome (NonEmpty Bits32)
        gatherNe ns = andThen (gatherAll (\n => case position names n of
                                                  Found p => Done p
                                                  Missing => ice (q.name ++ "." ++ n ++ " is no column")) ns)
                              (\ps => case neFromList ps of
                                        HasElements k => Done k
                                        EmptyList => ice ("a constraint of " ++ q.name ++ " names no column"))

    keysOf : QualName -> List String -> List SchemaConstraint -> Outcome (List (NonEmpty Bits32))
    keysOf q names cs = gatherAll (\cols => positions q names cols) (concatMap keyCols cs)
      where
        keyCols : SchemaConstraint -> List (List String)
        keyCols (KeyOf _ cols) = [cols]
        keyCols _ = []

    -- each column of no byte bound; a column Check.Schema does not know is an internal error
    unbounded : QualName -> List String -> Outcome (List Bits32)
    unbounded q names = mapOutcome concat (gatherAll one (zip (positionsFrom 0 names) names))
      where
        positionsFrom : Bits32 -> List String -> List Bits32
        positionsFrom _ [] = []
        positionsFrom i (_ :: rest) = i :: positionsFrom (i + 1) rest

        one : (Bits32, String) -> Outcome (List Bits32)
        one (i, n) = case textBoundOf c q n of
          Found NoByteBound => Done [i]
          Found _ => Done []
          Missing => ice (q.name ++ "." ++ n ++ " has no type")

    relDeps : QualName -> Outcome RelDeps
    relDeps q =
      let names = columnNamesOf c q in
      andThen (keysOf q names (relationConstraints c q)) (\ks =>
      andThen (unbounded q names) (\texts =>
        case ks of
          [] => ice (q.name ++ " has no primary key")
          (k :: rest) => Done (MkRelDeps names (MkNonEmpty k rest) [] texts)))

    inclusionsOut : QualName -> Outcome (List Inclusion)
    inclusionsOut q = gatherAll out (concatMap outgoing (relationConstraints c q))
      where
        outgoing : SchemaConstraint -> List (DeclPath, QualName, List (String, String))
        outgoing (InclusionOut path parent pairs) = [(path, parent, pairs)]
        outgoing _ = []

        out : (DeclPath, QualName, List (String, String)) -> Outcome Inclusion
        out (path, parent, pairs) =
          andThen (positions q (columnNamesOf c q) (map fst pairs)) (\fs =>
          andThen (positions parent (columnNamesOf c parent) (map snd pairs)) (\ts =>
          case (inclusionEnforcementOf c path, neFromList (zip (neToList fs) (neToList ts))) of
            (Found e, HasElements ps) =>
              if length (neToList fs) == length (neToList ts) then Done (MkInclusion q parent ps e)
                else ice ("an inclusion dependency of " ++ q.name ++ " pairs columns of two counts")
            (Missing, _) => ice ("an inclusion dependency of " ++ q.name ++ " has no enforcement")
            (_, EmptyList) => ice ("an inclusion dependency of " ++ q.name ++ " pairs no column")))

-- ---------------------------------------------------------------------------------------------------------------
-- Goals and their proofs

public export
data Goal : Type where
  KeyGoal : (rel : QualName) -> (cols : List Bits32) -> Goal
  InclusionGoal : Inclusion -> Goal
  PrefixGoal : (rel : QualName) -> (fixed : List Bits32) -> (order : List Bits32) -> Goal

||| A proof that a goal holds under `deps`. Minted only by `cover`.
export
data Cover : Dependencies -> Goal -> Type where
  ||| `key` is a key of `rel` inside the closure of `cols`.
  KeyCovered : (key : NonEmpty Bits32) -> Cover deps (KeyGoal rel cols)
  ||| The declared inclusion dependencies composed along `path` (empty: reflexivity) give the goal.
  InclusionImplied : (path : List Inclusion) -> Cover deps (InclusionGoal inc)
  ||| The first `S len` columns of `order` are distinct and fixed.
  PrefixFixed : (len : Nat) -> Cover deps (PrefixGoal rel fixed order)

||| The key a `KeyGoal` was covered by.
export
coveringKey : Cover deps (KeyGoal rel cols) -> NonEmpty Bits32
coveringKey (KeyCovered k) = k

||| The declared inclusion dependencies an `InclusionGoal`'s proof composes, in order.
export
inclusionPath : Cover deps (InclusionGoal inc) -> List Inclusion
inclusionPath (InclusionImplied p) = p

||| The length of a `PrefixGoal`'s fixed prefix (at least 1).
export
prefixLength : Cover deps (PrefixGoal rel fixed order) -> Nat
prefixLength (PrefixFixed n) = S n

-- ---------------------------------------------------------------------------------------------------------------
-- Attribute closure

colSet : List Bits32 -> TotalMap Bits32 ()
colSet cs = mapFromList (map (\c => (c, ())) cs)

subsetOf : List Bits32 -> TotalMap Bits32 () -> Bool
subsetOf xs s = all (\x => memberMap x s) xs

natsFrom : Nat -> Nat -> List Nat
natsFrom _ Z = []
natsFrom i (S k) = i :: natsFrom (S i) k

||| The attribute closure of `start` under `fds` (Beeri and Bernstein's counters: each dependency waits on its distinct
||| left-hand columns; a column learnt counts each waiting dependency down once). Each column enters the worklist once,
||| so `fuel` (the start's columns plus every right-hand side's) is never reached first, and the set it would stop at is
||| sound (only fired dependencies add to it).
export
attributeClosure : List Fd -> List Bits32 -> List Bits32
attributeClosure fds start =
  let indexed = zip (natsFrom 0 (length fds)) (map (\fd => (mapKeys (colSet fd.lhs), fd)) fds)
      waitingOn = foldl (\m, (i, (ls, _)) => foldl (\m', c => insertMap c (i :: lookupOr [] (lookupMap c m')) m') m ls)
                        emptyMap indexed
      counts = mapFromList (map (\(i, (ls, _)) => (i, length ls)) indexed)
      byIx = mapFromList (map (\(i, (_, fd)) => (i, fd)) indexed)
      nullary = concatMap (\(_, (ls, fd)) => if isNil ls then fd.rhs else []) indexed
      seed = mapKeys (colSet (start ++ nullary))
      fuel = S (length seed + sum (map (\fd => length fd.rhs) fds))
   in mapKeys (go byIx waitingOn fuel seed (colSet seed) counts)
  where
    learn : List Bits32 -> TotalMap Bits32 () -> List Bits32 -> (TotalMap Bits32 (), List Bits32)
    learn [] s acc = (s, acc)
    learn (c :: cs) s acc = if memberMap c s then learn cs s acc else learn cs (insertMap c () s) (c :: acc)

    visit : TotalMap Nat Fd -> List Nat -> TotalMap Bits32 () -> TotalMap Nat Nat -> List Bits32
         -> (TotalMap Bits32 (), TotalMap Nat Nat, List Bits32)
    visit _ [] s counts acc = (s, counts, acc)
    visit byIx (i :: is) s counts acc =
      case lookupMap i counts of
        Found (S Z) =>
          case lookupMap i byIx of
            Found fd => let (s', acc') = learn fd.rhs s acc in visit byIx is s' (insertMap i 0 counts) acc'
            Missing => visit byIx is s (insertMap i 0 counts) acc
        Found (S k) => visit byIx is s (insertMap i k counts) acc
        _ => visit byIx is s counts acc

    go : TotalMap Nat Fd -> TotalMap Bits32 (List Nat) -> (fuel : Nat) -> List Bits32 -> TotalMap Bits32 ()
      -> TotalMap Nat Nat -> TotalMap Bits32 ()
    go _ _ _ [] s _ = s
    go _ _ Z _ s _ = s
    go byIx waitingOn (S fuel) (c :: rest) s counts =
      let (s', counts', work) = visit byIx (lookupOr [] (lookupMap c waitingOn)) s counts rest
       in go byIx waitingOn fuel work s' counts'

coverKey : Dependencies -> QualName -> List Bits32 -> Lookup (NonEmpty Bits32)
coverKey deps rel cols =
  case lookupMap rel deps.relations of
    Missing => Missing
    Found rd =>
      let closure = colSet (attributeClosure rd.relFds (filter (< (relArity rd)) cols))
       in findFirst (\k => subsetOf (neToList k) closure) (neToList rd.relKeys)

-- ---------------------------------------------------------------------------------------------------------------
-- Inclusion dependencies

||| A search state: a relation and a column sequence of it.
stateKey : QualName -> List Bits32 -> (String, String, List Bits32)
stateKey q cs = (q.schema.schemaText, q.name, cs)

||| Every image of the column sequence `cols` of `inc.incFrom` under `inc` (a column the inclusion lists twice on its
||| left has each of its images), when every column is among its left columns.
carry : Inclusion -> List Bits32 -> List (List Bits32)
carry inc [] = [[]]
carry inc (c :: cs) =
  let images : List Bits32
      images = map snd (filter (\(f, _) => f == c) (neToList inc.incPairs))
      rests = carry inc cs
   in concatMap (\t => map (t ::) rests) images

||| A first-in first-out queue as two lists (amortized O(1) per operation).
record Queue a where
  constructor MkQueue
  front : List a
  back : List a

pop : Queue a -> Lookup (a, Queue a)
pop (MkQueue (x :: xs) back) = Found (x, MkQueue xs back)
pop (MkQueue [] back) = case reverse back of
                          [] => Missing
                          (x :: xs) => Found (x, MkQueue xs [])

pushAll : List a -> Queue a -> Queue a
pushAll xs (MkQueue f b) = MkQueue f (reverse xs ++ b)

-- Whether a premise (first) holds whenever the goal (second) must: an immediate one at every statement, so for any
-- goal; one enforced only at commit, for a goal that holds only at commit (inside a transaction it is no premise).
holdsAsLong : InclusionEnforcement -> InclusionEnforcement -> Bool
holdsAsLong Immediate _ = True
holdsAsLong AtCommit AtCommit = True
holdsAsLong AtCommit Immediate = False

||| Breadth-first search from the goal's left side to its right side over the declared inclusions holding at least as
||| long as the goal, each state enqueued once; returns the path. The states are at most the relations (two per
||| inclusion, and the goal's) times w^k sequences (w the distinct columns any inclusion or the goal names, k the
||| goal's width); `fuel` counts the pops, one per state, so it is never reached first, and running out would answer
||| `Missing` (not proved), which is sound.
implies : List Inclusion -> Inclusion -> Lookup (List Inclusion)
implies decl0 goal =
  if goal.incFrom == goal.incTo && fromCols goal == toCols goal
    then Found []
    else bfs fuel (MkQueue [(goal.incFrom, fromCols goal, [])] []) (insertMap (stateKey goal.incFrom (fromCols goal)) () emptyMap)
  where
    decl : List Inclusion
    decl = filter (\i => holdsAsLong i.incEnforcement goal.incEnforcement) decl0

    natPow : Nat -> Nat -> Nat
    natPow _ Z = 1
    natPow b (S e) = b * natPow b e

    alphabet : Nat
    alphabet = length (mapKeys (colSet (concatMap (\i => fromCols i ++ toCols i) (goal :: decl))))

    fuel : Nat
    fuel = S (S (2 * length decl) * natPow alphabet (length (fromCols goal)))

    reached : QualName -> List Bits32 -> Bool
    reached q cs = q == goal.incTo && cs == toCols goal

    nextStates : QualName -> List Bits32 -> List Inclusion -> List Inclusion
              -> List (QualName, List Bits32, List Inclusion)
    nextStates _ _ _ [] = []
    nextStates q cs path (inc :: rest) =
      if inc.incFrom == q
        then map (\cs' => (inc.incTo, cs', inc :: path)) (carry inc cs) ++ nextStates q cs path rest
        else nextStates q cs path rest

    enqueue : List (QualName, List Bits32, List Inclusion) -> TotalMap (String, String, List Bits32) ()
           -> List (QualName, List Bits32, List Inclusion) -> (List (QualName, List Bits32, List Inclusion), TotalMap (String, String, List Bits32) ())
    enqueue [] seen acc = (reverse acc, seen)
    enqueue ((q, cs, p) :: rest) seen acc =
      if memberMap (stateKey q cs) seen then enqueue rest seen acc
        else enqueue rest (insertMap (stateKey q cs) () seen) ((q, cs, p) :: acc)

    bfs : Nat -> Queue (QualName, List Bits32, List Inclusion) -> TotalMap (String, String, List Bits32) ()
       -> Lookup (List Inclusion)
    bfs Z _ _ = Missing
    bfs (S k) queue seen =
      case pop queue of
        Missing => Missing
        Found ((q, cs, path), queue') =>
          if reached q cs
            then Found (reverse path)
            else let (next, seen') = enqueue (nextStates q cs path decl) seen []
                  in bfs k (pushAll next queue') seen'

-- ---------------------------------------------------------------------------------------------------------------
-- The prover

||| The leading run of distinct columns of `order` inside `fixed`.
leadingFixed : TotalMap Bits32 () -> TotalMap Bits32 () -> List Bits32 -> Nat
leadingFixed _ _ [] = Z
leadingFixed fixed seen (c :: cs) =
  if memberMap c fixed && not (memberMap c seen) then S (leadingFixed fixed (insertMap c () seen) cs) else Z

||| Answers a goal under the schema's dependencies.
export
cover : (deps : Dependencies) -> (g : Goal) -> Lookup (Cover deps g)
cover deps (KeyGoal rel cols) = mapLookup KeyCovered (coverKey deps rel cols)
cover deps (InclusionGoal inc) = mapLookup InclusionImplied (implies deps.inclusions inc)
cover deps (PrefixGoal rel fixed order) =
  case lookupMap rel deps.relations of
    Missing => Missing
    Found rd => case leadingFixed (colSet (filter (< (relArity rd)) fixed)) emptyMap order of
                  Z => Missing
                  S n => Found (PrefixFixed n)

-- ---------------------------------------------------------------------------------------------------------------
-- From a region's facts to a goal's columns

columnsIn : RegionFacts -> ClassSet -> AtomId -> List Bits32
columnsIn f s (MkAtomId a) =
  let cls = lookupOr [] (atomClasses f a)
   in map fst (filter (\(_, c) => inClassSet c s) (zip (colsFrom 0 cls) cls))
  where
    colsFrom : Bits32 -> List ClassId -> List Bits32
    colsFrom _ [] = []
    colsFrom i (_ :: rest) = i :: colsFrom (i + 1) rest

||| The columns of atom `a` whose values are available from `given` (and the bound classes) before `a` is read: the
||| columns an index seek on `a` can bind by equality.
export
fixedColumns : RegionFacts -> (given : List ClassId) -> AtomId -> List Bits32
fixedColumns f given a = columnsIn f (available f given) a

||| The columns of atom `a` that `given` (and the bound classes) determine, under every key and application.
export
determinedColumns : RegionFacts -> (given : List ClassId) -> AtomId -> List Bits32
determinedColumns f given a = columnsIn f (determined f given) a
