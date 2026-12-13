||| Index planning: every keyed read gets a covering index, by construction.
|||
||| Every read of a table is a `SeekDemand` (the planner has no sequential scan): one relation probed with the columns
||| `eqCols` bound by equality (none: a full walk of an index), then walked in the
||| order `orderCols` (a range column, then order columns). An index serves it when its first |eqCols| columns are exactly
||| `eqCols` and the next ones are `orderCols` (`ExactPrefix`), or when it is a key's index whose columns all lie in `eqCols`
||| (`KeyPrefix`: at most one row, the other equalities filter it).
|||
||| `planIndexes` returns, for its demands in order, one `PlannedSeek` each, and a `PlannedSeek` exists only through the
||| private `Covered`, so a plan node (which demands one per index scan) cannot express a keyed read without a covering
||| index. No failure arm exists: every demand is covered.
|||
||| The indexes chosen are the fewest that serve every demand. Every key's index exists (its PRIMARY KEY or UNIQUE
||| constraint), and a demand one of them serves costs nothing. Two demands one index can serve have nested equality
||| sets, so the indexes needed are the chains of the order "one index serves both, the second extending the first";
||| the fewest chains covering the demands are a minimum path cover of that order's graph, |demands| minus a maximum
||| bipartite matching (Dilworth; Fulkerson 1956), found by augmenting paths (Kuhn): O(V * E) for V demands of one
||| relation and E compatible pairs. Each chain's index lists its first demand's equality columns, then each next
||| demand's new ones (the previous demand's order columns first), then the last demand's order columns.
module Grizzle.Analysis.Index

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Logical.Rel
import Grizzle.Logical.Build

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Demands and indexes

||| A keyed read of `demandRel`: equality on `eqCols`, then `orderCols` in order, returning the columns `returnCols`;
||| `origin` is the program or constraint asking, for the index report.
public export
record SeekDemand where
  constructor MkSeekDemand
  demandRel : QualName
  eqCols : List Bits32
  orderCols : List Bits32
  returnCols : List Bits32
  origin : DeclPath

||| Why an index exists: a key's constraint, or the demands it serves.
public export
data IndexKind : Type where
  KeyIndex : IndexKind
  PlannedIndex : (origins : List DeclPath) -> IndexKind

||| A btree index: its relation, its key columns in order, and why it exists. No index stores INCLUDE columns: a
||| column in an INCLUDE list that a write updates turns every such update from a heap-only one into one btree insert
||| per index of the relation, and INCLUDE turns off btree deduplication.
public export
record Index where
  constructor MkIndex
  indexRel : QualName
  indexCols : List Bits32
  indexKind : IndexKind

isKeyIndex : Index -> Bool
isKeyIndex ix = case ix.indexKind of
                  KeyIndex => True
                  PlannedIndex _ => False

||| How an index serves a demand.
public export
data Serving : Type where
  ||| Its first columns are the demand's equality columns, then its order columns.
  ExactPrefix : Serving
  ||| It is a key's index inside the demand's equality columns: at most one row.
  KeyPrefix : Serving

||| The indexes of an installation.
public export
record IndexPlan where
  constructor MkIndexPlan
  indexes : List Index

||| Proof that `plan` holds an index serving `d`. Minted only here.
export
data Covered : IndexPlan -> SeekDemand -> Type where
  MkCovered : Covered plan d

||| One keyed read's index scan: the index, how it serves, how many leading columns the equality binds, and the proof
||| that the plan holds it.
public export
record PlannedSeek (plan : IndexPlan) (d : SeekDemand) where
  constructor MkPlannedSeek
  seekIndex : Index
  serving : Serving
  eqPrefix : Nat
  0 covered : Covered plan d

||| One planned seek per demand, in the demands' order.
public export
data Seeks : IndexPlan -> List SeekDemand -> Type where
  Nil : Seeks plan []
  (::) : PlannedSeek plan d -> Seeks plan ds -> Seeks plan (d :: ds)

||| The indexes and every demand's seek.
public export
record Planned (ds : List SeekDemand) where
  constructor MkPlanned
  plan : IndexPlan
  seeks : Seeks plan ds

-- ---------------------------------------------------------------------------------------------------------------
-- Shapes: demands without their origins, normalized

record Shape where
  constructor MkShape
  shapeRel : QualName
  shapeEq : List Bits32
  shapeTail : List Bits32

compareShape : Shape -> Shape -> Ordering
compareShape (MkShape r1 e1 t1) (MkShape r2 e2 t2) =
  case compare r1 r2 of
    EQ => case compare e1 e2 of
            EQ => compare t1 t2
            o => o
    o => o

Eq Shape where
  x == y = compareShape x y == EQ

Ord Shape where
  compare = compareShape

sortedSet : List Bits32 -> List Bits32
sortedSet cs = mapKeys (mapFromList (map (\c => (c, ())) cs))

||| Distinct, in order of first occurrence, dropping `without`.
orderedDistinct : List Bits32 -> List Bits32 -> List Bits32
orderedDistinct without cs = reverse (go cs [])
  where
    go : List Bits32 -> List Bits32 -> List Bits32
    go [] acc = acc
    go (c :: rest) acc = if elem c without || elem c acc then go rest acc else go rest (c :: acc)

shapeOf : SeekDemand -> Shape
shapeOf d = let e = sortedSet d.eqCols in MkShape d.demandRel e (orderedDistinct e d.orderCols)

-- ---------------------------------------------------------------------------------------------------------------
-- Serving

||| How `ix` serves `s`, with the number of leading columns the equality binds.
servesShape : Index -> Shape -> Lookup (Serving, Nat)
servesShape ix s =
  if ix.indexRel /= s.shapeRel then Missing
    else
      let k = length s.shapeEq
          exact = sortedSet (take k ix.indexCols) == s.shapeEq
                    && length (take k ix.indexCols) == k
                    && isPrefixOf s.shapeTail (drop k ix.indexCols)
       in if exact
            then Found (ExactPrefix, k)
            else if isKeyIndex ix && all (\c => elem c s.shapeEq) ix.indexCols && not (isNil ix.indexCols)
                   then Found (KeyPrefix, length ix.indexCols)
                   else Missing

indexServing : List Index -> Shape -> Lookup (Index, Serving, Nat)
indexServing [] _ = Missing
indexServing (ix :: rest) s =
  case servesShape ix s of
    Found (sv, k) => Found (ix, sv, k)
    Missing => indexServing rest s

-- ---------------------------------------------------------------------------------------------------------------
-- Chains

||| Whether one index can serve `lo` and then `hi`, `hi` extending `lo` (see the module header).
extends : Shape -> Shape -> Bool
extends lo hi =
  let e1 = lo.shapeEq
      e2 = hi.shapeEq
   in if not (all (\c => elem c e2) e1) then False
        else if e1 == e2 then isPrefixOf lo.shapeTail hi.shapeTail && lo.shapeTail /= hi.shapeTail
          else
            let block = filter (\c => not (elem c e1)) e2
                p = takeWhile (\c => elem c block) lo.shapeTail
                q = drop (length p) lo.shapeTail
             in isNil q || (sortedSet p == sortedSet block && length p == length block && isPrefixOf q hi.shapeTail)

||| The index serving a chain of shapes, each extending the one before.
chainIndex : List DeclPath -> List Shape -> Lookup Index
chainIndex _ [] = Missing
chainIndex origins (first :: rest) = Found (MkIndex first.shapeRel (go first first.shapeEq rest) (PlannedIndex origins))
  where
    go : Shape -> List Bits32 -> List Shape -> List Bits32
    go lastShape cols [] = cols ++ lastShape.shapeTail
    go prev cols (next :: more) =
      let block = filter (\c => not (elem c prev.shapeEq)) next.shapeEq
          p = takeWhile (\c => elem c block) prev.shapeTail
          arranged = p ++ filter (\c => not (elem c p)) block
       in go next (cols ++ arranged) more

-- Maximum bipartite matching by augmenting paths (Kuhn). Left and right copies of the shapes 0..n-1; `adj u` the shapes
-- extending u. `fuel` bounds an augmenting path's length: each call marks a fresh right vertex, so n + 1 is never
-- reached, and running out only leaves the matching smaller (more indexes), never wrong.
record Matching where
  constructor MkMatching
  rightOf : TotalMap Nat Nat
  visited : TotalMap Nat ()

mutual
  augment : TotalMap Nat (List Nat) -> Nat -> Nat -> Matching -> (Bool, Matching)
  augment _ Z _ m = (False, m)
  augment adj (S k) u m = tryEach adj k (lookupOr [] (lookupMap u adj)) u m

  tryEach : TotalMap Nat (List Nat) -> Nat -> List Nat -> Nat -> Matching -> (Bool, Matching)
  tryEach _ _ [] _ m = (False, m)
  tryEach adj k (v :: vs) u m =
    if memberMap v m.visited
      then tryEach adj k vs u m
      else
        let m1 = { visited $= insertMap v () } m
         in case lookupMap v m1.rightOf of
              Missing => (True, { rightOf $= insertMap v u } m1)
              Found u' => case augment adj k u' m1 of
                            (True, m2) => (True, { rightOf $= insertMap v u } m2)
                            (False, m2) => tryEach adj k vs u m2

maximumMatching : Nat -> TotalMap Nat (List Nat) -> TotalMap Nat Nat
maximumMatching n adj = (foldl (\m, u => snd (augment adj (S n) u ({ visited := emptyMap } m))) (MkMatching emptyMap emptyMap) (natsBelow n)).rightOf
  where
    natsBelow : Nat -> List Nat
    natsBelow k = go k 0
      where
        go : Nat -> Nat -> List Nat
        go Z _ = []
        go (S j) i = i :: go j (S i)

||| The fewest chains covering `shapes` (sorted so each chain runs forward), each a list of shapes.
chains : List Shape -> List (List Shape)
chains shapes =
  let ixd = zip (natsUpTo (length shapes)) shapes
      adj = mapFromList (map (\(i, s) => (i, map fst (filter (\(j, t) => i < j && extends s t) ixd))) ixd)
      rightOf = maximumMatching (length shapes) adj
      next = mapFromList (map (\(v, u) => (u, v)) (mapToList rightOf))
      starts = filter (\(i, _) => not (memberMap i rightOf)) ixd
      byIx = mapFromList ixd
   in map (\(i, _) => follow byIx next (length shapes) i) starts
  where
    natsUpTo : Nat -> List Nat
    natsUpTo k = go k 0
      where
        go : Nat -> Nat -> List Nat
        go Z _ = []
        go (S j) i = i :: go j (S i)

    follow : TotalMap Nat Shape -> TotalMap Nat Nat -> Nat -> Nat -> List Shape
    follow _ _ Z _ = []
    follow byIx next (S k) i =
      case lookupMap i byIx of
        Missing => []
        Found s => s :: (case lookupMap i next of
                           Found j => follow byIx next k j
                           Missing => [])

-- ---------------------------------------------------------------------------------------------------------------
-- Planning

keyIndexes : Dependencies -> List Index
keyIndexes deps =
  concatMap (\(rel, rd) => map (\k => MkIndex rel (neToList k) KeyIndex) rd.relKeys) (mapToList deps.relations)

||| Sorted so a chain only ever runs from an earlier shape to a later one: fewer equality columns first, then a
||| shorter order.
shapeRank : Shape -> Shape -> Ordering
shapeRank a b =
  case compare (length a.shapeEq) (length b.shapeEq) of
    EQ => case compare (length a.shapeTail) (length b.shapeTail) of
            EQ => compare a b
            o => o
    o => o

plannedFor : List SeekDemand -> List Index -> List Index
plannedFor ds keys =
  let shapes = mapKeys (mapFromList (map (\d => (shapeOf d, ())) ds))
      unserved = filter (\s => isMissing (indexServing keys s)) shapes
      originsOf : Shape -> List DeclPath
      originsOf s = map (.origin) (filter (\d => shapeOf d == s) ds)
      rels = mapKeys (mapFromList (map (\s => (s.shapeRel, ())) unserved))
      perRel = map (\r => sortBy shapeRank (filter (\s => s.shapeRel == r) unserved)) rels
   in concatMap (\ss => concatMap (\c => case chainIndex (concatMap originsOf c) c of
                                            Found ix => [ix]
                                            Missing => []) (chains ss)) perRel

||| The index a demand alone would need; the plan holds one for any demand its chains failed to serve (none, by
||| construction), so every demand is covered whatever happens.
ownIndex : SeekDemand -> Index
ownIndex d = let s = shapeOf d in MkIndex s.shapeRel (s.shapeEq ++ s.shapeTail) (PlannedIndex [d.origin])

seeksFor : (plan : IndexPlan) -> (ds : List SeekDemand) -> Seeks plan ds
seeksFor _ [] = []
seeksFor plan (d :: rest) =
  let seek = case indexServing plan.indexes (shapeOf d) of
               Found (ix, sv, k) => MkPlannedSeek ix sv k MkCovered
               Missing => MkPlannedSeek (ownIndex d) ExactPrefix (length (shapeOf d).shapeEq) MkCovered
   in seek :: seeksFor plan rest

||| Plans the indexes of an installation: every key's, then the fewest serving every other demand; returns each
||| demand's seek.
export
planIndexes : Dependencies -> (ds : List SeekDemand) -> Planned ds
planIndexes deps ds =
  let keys = keyIndexes deps
      chosen = keys ++ plannedFor ds keys
      missed = filter (\d => isMissing (indexServing chosen (shapeOf d))) ds
      plan = MkIndexPlan (chosen ++ map ownIndex missed)
   in MkPlanned plan (seeksFor plan ds)

||| Proof that a demand's seek can be answered from its index alone (an Index Only Scan): every column the demand
||| binds, orders by or returns is a key column of the plan's index serving it (a btree returns its key columns). Heap
||| visits for visibility remain wherever a page is not all-visible; that is a cost, never a wrong row. Minted only by
||| `indexOnlyCovers`.
export
data IndexOnlyCovers : IndexPlan -> SeekDemand -> Type where
  MkIndexOnlyCovers : IndexOnlyCovers p d

export
indexOnlyCovers : (plan : IndexPlan) -> (d : SeekDemand) -> Lookup (IndexOnlyCovers plan d)
indexOnlyCovers plan d =
  case indexServing plan.indexes (shapeOf d) of
    Missing => Missing
    Found (ix, _, _) =>
      if all (\c => elem c ix.indexCols) (d.eqCols ++ d.orderCols ++ d.returnCols)
        then Found MkIndexOnlyCovers
        else Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Demands of a region

-- What a region's read of an atom returns: every column. A column the region names is read, and so may be one a
-- correlated region or an enclosing operator reads through the atom's row, which this region does not see; every
-- column is the set that never misses one.
allColumns : RegionAtom -> List Bits32
allColumns atom = go (cast atom.arity) 0
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

||| The keyed reads a region's atoms can make: each atom probed with the columns its bound classes fix, and with the
||| columns each other atom's row fixes (an index nested loop from that atom). Only tables have indexes: atoms of let
||| bindings, rows parameters, VALUES lists and calls ask none.
export
demandsOfRegion : DeclPath -> RegionFacts -> List SeekDemand
demandsOfRegion origin f = concatMap atomDemands atoms
  where
    atoms : List AtomId
    atoms = map MkAtomId (go (atomCount f) 0)
      where
        go : Nat -> Bits32 -> List Bits32
        go Z _ = []
        go (S k) x = x :: go k (x + 1)

    atomDemands : AtomId -> List SeekDemand
    atomDemands a =
      case atomAt f a.atomIx of
        Missing => []
        Found atom =>
          case atom.atomSource of
            Table rel =>
              let fromBound = fixedColumns f [] a
                  fromOthers = map (\b => fixedColumns f (lookupOr [] (atomClasses f b.atomIx)) a) (filter (/= a) atoms)
                  -- the bound-only probe always (with no column bound it is a full walk of an index), and each
                  -- other atom's probe that binds some column
                  eqs = mapKeys (mapFromList (map (\cs => (sortedSet cs, ())) (fromBound :: filter (not . isNil) fromOthers)))
               in map (\cs => MkSeekDemand rel cs [] (allColumns atom) origin) eqs
            _ => []

||| The keyed reads of every region of a program's term.
export
demandsOfRel : DeclPath -> Rel renv cenv h -> List SeekDemand
demandsOfRel origin r = concatMap regionDemands (regionsOf r)
  where
    regionDemands : RegionView -> List SeekDemand
    regionDemands v = case closeView v of
                        Consistent f => demandsOfRegion origin f
                        Empty _ _ => []
                        BadSlot _ => []

||| Whether a plan already holds an index serving a demand (for storage decisions that compare a reader's seeks).
export
coveredByPlan : IndexPlan -> SeekDemand -> Bool
coveredByPlan plan d = isFound (indexServing plan.indexes (shapeOf d))

||| The keyed reads of every program of an installation (INTERFACES-V1 section 7).
export
demandsOf : LogicalSet -> List SeekDemand
demandsOf set = concatMap programDemands (logicalPrograms set)
  where
    programDemands : LogicalProgram -> List SeekDemand
    programDemands p = concatMap (\t => demandsOfRel (programPath p) t.someRel) (programTerms p)
