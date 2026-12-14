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
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Logical.Rel
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Logical.Scan

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Demands and indexes

||| The row whose columns bind a region's probe of an atom: none (the region's bound classes alone), or another atom's
||| row, one probe per outer row (an index nested loop from that atom).
public export
data ProbeOuter : Type where
  BoundAlone : ProbeOuter
  BoundByAtom : (outer : Bits32) -> ProbeOuter

||| Where a region's read probes, as Analysis.Index derived it, once: the region (Analysis.Closure.decompose's order),
||| the atom probed (its position in the region), the row binding the probe, and the residual: the columns the region
||| binds by equality that the seek leaves to a filter after it (texts of no byte bound, which no btree entry holds).
||| The planner reads the probe as it is, and never derives a seek's columns, outer atom or residual again.
public export
record ReadProbe where
  constructor MkReadProbe
  region : Nat
  atom : Bits32
  outer : ProbeOuter
  residual : List Bits32

||| What a keyed read fetches from each row it finds.
public export
data Fetch : Type where
  ||| A region's read, probing as `probe` states, returning these columns.
  ReadsColumns : (probe : ReadProbe) -> List Bits32 -> Fetch
  ||| A write's lookup of its target row (an update's, a delete's, or an insert's conflict arbiter): it locks or
  ||| rewrites the row's heap tuple, so it never scans the index alone.
  TargetRow : Fetch

||| A keyed read of `demandRel`: equality on `eqCols`, then `orderCols` in order (each column with whether it runs
||| against the first order column's direction: `True` where the order mixes directions), fetching `fetch`;
||| `origin` is the program or constraint asking (for the index report) and `originAt` its node (where a refusal of
||| the read is located).
public export
record SeekDemand where
  constructor MkSeekDemand
  demandRel : QualName
  eqCols : List Bits32
  orderCols : List (Bits32, Bool)
  fetch : Fetch
  origin : DeclPath
  originAt : JsonPath

||| Why an index exists: a key's constraint (the primary key's or a UNIQUE's), or the demands it serves.
public export
data IndexKind : Type where
  KeyIndex : IndexKind
  ||| A planned index, `descending` its columns stored in descending order (an order mixing directions read as
  ||| one walk; every other column ascending).
  PlannedIndex : (origins : List DeclPath) -> (descending : List Bits32) -> IndexKind

||| A btree index: its relation, its key columns in order, and why it exists. No index stores INCLUDE columns: a
||| column in an INCLUDE list that a write updates turns every such update from a heap-only one into one btree insert
||| per index of the relation, and INCLUDE turns off btree deduplication.
public export
record Index where
  constructor MkIndex
  indexRel : QualName
  indexCols : NonEmpty Bits32
  indexKind : IndexKind

export
Eq IndexKind where
  KeyIndex == KeyIndex = True
  PlannedIndex a d == PlannedIndex b e = andB (a == b) (d == e)
  _ == _ = False

||| Two indexes are one index: one relation, one column list in order, one reason.
export
Eq Index where
  MkIndex r c k == MkIndex q d l = andB (r == q) (andB (c == d) (k == l))

isKeyIndex : Index -> Bool
isKeyIndex ix = case ix.indexKind of
                  KeyIndex => True
                  PlannedIndex _ _ => False

||| The columns an index stores descending: none of a key's index.
export
descendingOf : Index -> List Bits32
descendingOf ix = case ix.indexKind of
  KeyIndex => []
  PlannedIndex _ ds => ds

-- An index's columns, each with whether it is stored descending.
indexPairs : Index -> List (Bits32, Bool)
indexPairs ix = map (\c => (c, elem c (descendingOf ix))) (neToList ix.indexCols)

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

||| Each index of a list with its name, spelled once per installation (Ddl.Objects.indexName), aligned with the list,
||| so an index of the plan has its name by its membership there (seekMember), never by a search.
public export
data IndexNames : List Index -> Type where
  NoNames : IndexNames []
  NameFirst : QualIdent -> IndexNames ixs -> IndexNames (ix :: ixs)

||| An index's name, by its membership in the named list.
export
nameAt : IndexNames ixs -> (ix : Index) -> Elem ix ixs -> QualIdent
nameAt (NameFirst n _) _ Here = n
nameAt (NameFirst _ ns) ix (There p) = nameAt ns ix p

||| Every index of the list named, or the first refusal or internal error of the spelling.
export
namesOf : (Index -> Outcome QualIdent) -> (ixs : List Index) -> Outcome (IndexNames ixs)
namesOf _ [] = Done NoNames
namesOf f (ix :: ixs) = andThen (f ix) (\n => mapOutcome (NameFirst n) (namesOf f ixs))

||| The named list as pairs, each index beside its name.
export
namedIndexes : {ixs : List Index} -> IndexNames ixs -> List (Index, QualIdent)
namedIndexes {ixs = []} NoNames = []
namedIndexes {ixs = ix :: _} (NameFirst n ns) = (ix, n) :: namedIndexes ns

||| One keyed read's index scan: the index of `plan` serving `d`, with its membership in the plan's index list, how it
||| serves it, and how many leading columns the equality binds. Its constructor is private: only `planIndexes` makes
||| one, from the index it planned for `d`, so a seek's index, serving and prefix are the planner's and no other module
||| can state them.
export
data PlannedSeek : IndexPlan -> SeekDemand -> Type where
  MkPlannedSeek : (ix : Index) -> (member : Elem ix plan.indexes) -> (sv : Serving) -> (eqLength : Nat) -> PlannedSeek plan d

||| The index a planned seek scans.
export
seekIndex : PlannedSeek plan d -> Index
seekIndex (MkPlannedSeek ix _ _ _) = ix

||| The planned seek's index is one of its plan's: where it stands in the plan's list, so a name of every index of the
||| plan names it with no lookup that could miss.
export
seekMember : (s : PlannedSeek plan d) -> Elem (seekIndex s) plan.indexes
seekMember (MkPlannedSeek _ m _ _) = m

||| How the planned seek's index serves its demand.
export
serving : PlannedSeek plan d -> Serving
serving (MkPlannedSeek _ _ sv _) = sv

||| How many leading index columns the seek's equality binds.
export
eqPrefix : PlannedSeek plan d -> Nat
eqPrefix (MkPlannedSeek _ _ _ k) = k

||| One planned seek per demand, in the demands' order.
public export
data Seeks : IndexPlan -> List SeekDemand -> Type where
  Nil : Seeks plan []
  (::) : PlannedSeek plan d -> Seeks plan ds -> Seeks plan (d :: ds)

||| The seeks of two demand lists planned as one: each list's own, in order.
export
splitSeeks : {xs : List SeekDemand} -> Seeks plan (xs ++ ys) -> (Seeks plan xs, Seeks plan ys)
splitSeeks {xs = []} ss = ([], ss)
splitSeeks {xs = _ :: _} (s :: ss) = let (a, b) = splitSeeks ss in (s :: a, b)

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
  shapeTail : List (Bits32, Bool)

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

||| Distinct by column, in order of first occurrence, dropping the columns `without`.
orderedDistinct : List Bits32 -> List (Bits32, Bool) -> List (Bits32, Bool)
orderedDistinct without cs = reverse (go cs [])
  where
    go : List (Bits32, Bool) -> List (Bits32, Bool) -> List (Bits32, Bool)
    go [] acc = acc
    go (c :: rest) acc = if elem (fst c) without || elem (fst c) (map fst acc) then go rest acc else go rest (c :: acc)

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
          exact = sortedSet (take k (neToList ix.indexCols)) == s.shapeEq
                    && length (take k (neToList ix.indexCols)) == k
                    && isPrefixOf s.shapeTail (drop k (indexPairs ix))
       in if exact
            then Found (ExactPrefix, k)
            else if isKeyIndex ix && all (\c => elem c s.shapeEq) (neToList ix.indexCols) && not (isNil (neToList ix.indexCols))
                   then Found (KeyPrefix, length (neToList ix.indexCols))
                   else Missing

indexServing : List Index -> Shape -> Lookup (Index, Serving, Nat)
indexServing [] _ = Missing
indexServing (ix :: rest) s =
  case servesShape ix s of
    Found (sv, k) => Found (ix, sv, k)
    Missing => indexServing rest s

-- The first index of the list serving the shape, with where it stands in the list.
servingIn : (ixs : List Index) -> Shape -> Lookup (ix : Index ** (Elem ix ixs, Serving, Nat))
servingIn [] _ = Missing
servingIn (ix :: rest) s =
  case servesShape ix s of
    Found (sv, k) => Found (ix ** (Here, sv, k))
    Missing => case servingIn rest s of
      Found (j ** (m, sv, k)) => Found (j ** (There m, sv, k))
      Missing => Missing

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
                p = takeWhile (\c => elem (fst c) block) lo.shapeTail
                q = drop (length p) lo.shapeTail
             in isNil q || (sortedSet (map fst p) == sortedSet block && length p == length block && isPrefixOf q hi.shapeTail)

-- An index's columns: a read binding no column and ordering by none (a full walk) walks any index of its relation, and
-- every relation has a column 0; such a read meets its key's index first, so this index is never built for it.
nonEmptyCols : List Bits32 -> NonEmpty Bits32
nonEmptyCols cs = case neFromList cs of
  HasElements ne => ne
  EmptyList => MkNonEmpty 0 []

-- Columns stored ascending.
ascending : List Bits32 -> List (Bits32, Bool)
ascending = map (\c => (c, False))

-- A planned index of its columns, each with whether it is stored descending.
plannedIndex : QualName -> List DeclPath -> List (Bits32, Bool) -> Index
plannedIndex rel origins cols = MkIndex rel (nonEmptyCols (map fst cols)) (PlannedIndex origins (map fst (filter snd cols)))

||| The index serving a chain of shapes, each extending the one before.
chainIndex : List DeclPath -> List Shape -> Lookup Index
chainIndex _ [] = Missing
chainIndex origins (first :: rest) = Found (plannedIndex first.shapeRel origins (go first (ascending first.shapeEq) rest))
  where
    go : Shape -> List (Bits32, Bool) -> List Shape -> List (Bits32, Bool)
    go lastShape cols [] = cols ++ lastShape.shapeTail
    go prev cols (next :: more) =
      let block = filter (\c => not (elem c prev.shapeEq)) next.shapeEq
          -- a column the next shape binds by equality is stored ascending: its direction is no order's there
          p = map (\c => (fst c, False)) (takeWhile (\c => elem (fst c) block) prev.shapeTail)
          arranged = p ++ ascending (filter (\c => not (elem c (map fst p))) block)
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
  augment adj (S k) u m = tryEach adj k (entriesAt u adj) u m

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

||| Every unique index the checked catalogue's DDL creates: each relation's primary key's, and each UNIQUE beside it
||| (Keys.uniquesOf: an indexed declared key's, or a native reference's target), as the catalogue holds them, in heading
||| positions. A key the catalogue enforces by another key's index has none of its own, so no seek is planned on one.
export
keyIndexesOf : (s : CheckedSchema) -> List Index
keyIndexesOf s = concatMap relationIndexes (filter own (declarations (envOf s) KRelation))
  where
    positions : NonEmpty (Column s r) -> NonEmpty Bits32
    positions = neMap (\c => cast (columnPos c))

    -- an imported relation is no table of this installation: it has no index here
    own : Decl (envOf s) KRelation -> Bool
    own r = case definition s r of { ImportedFrom _ => False; _ => True }

    relationIndexes : Decl (envOf s) KRelation -> List Index
    relationIndexes r =
      MkIndex (declName (envOf s) r) (positions (primaryKey s r)) KeyIndex
        :: map (\u => MkIndex (declName (envOf s) r) (positions u.columns) KeyIndex) (relationUniques s r)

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
ownIndex d = let s = shapeOf d in plannedIndex s.shapeRel [d.origin] (ascending s.shapeEq ++ s.shapeTail)

-- Every demand's seek, on the index of the plan serving it. Planning gave every demand one (its chain's index, or its
-- own when no chain covered it), so a demand no planned index covers is the planner's bug: an internal error, never a
-- seek on an index the plan does not hold.
seeksFor : (plan : IndexPlan) -> (ds : List SeekDemand) -> Outcome (Seeks plan ds)
seeksFor _ [] = Done []
seeksFor plan (d :: rest) =
  case servingIn plan.indexes (shapeOf d) of
    Found (ix ** (m, sv, k)) => mapOutcome (MkPlannedSeek ix m sv k ::) (seeksFor plan rest)
    Missing => Internal (MkIce InAnalysisIndex (Disagreed IndexMissesDemand (SubjectRelation d.demandRel)))

-- A column's name, for a refusal; a position past the heading is the planner's bug.
columnName : RelDeps -> Bits32 -> Outcome String
columnName rd c = case indexList (cast c) rd.columnNames of
  Found n => Done n
  Missing => Internal (MkIce InAnalysisIndex (PastItsEnd MColumn WholeInstallation))

||| A read that binds a text of no byte bound by equality, or orders by one, and binds no key by its other equalities:
||| no btree entry can hold such a text (a PostgreSQL btree entry holds at most 2,704 bytes, and grizzle never hashes a
||| key silently: a relation that needs a long text's identity declares its SHA-256 digest as a field), so the read
||| must seek by the digest its relation declares (Cover states the digest's equality beside the text's), and is
||| refused otherwise. A demand on a relation the dependencies do not hold is the producer's bug.
undigested : Dependencies -> SeekDemand -> Outcome ()
undigested deps d =
  case lookupMap d.demandRel deps.relations of
    Missing => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation d.demandRel)))
    Found rd =>
      let texts = sortedSet (filter (\c => elem c rd.noByteBound) (d.eqCols ++ map fst d.orderCols))
          others = filter (\c => not (elem c rd.noByteBound)) d.eqCols
          keyed = any (\k => all (\c => elem c others) (neToList k)) (neToList rd.relKeys)
       in if keyed then Done ()
            else andThen (gatherAll (columnName rd) texts) (\names =>
                   case map (\n => MkRefusal (InDescription d.originAt) (UndigestedText d.demandRel n)) names of
                     [] => Done ()
                     (r :: rs) => Refused (MkNonEmpty r rs))

||| Plans the indexes of an installation: its unique indexes (`keys`, keyIndexesOf of its checked catalogue), then
||| the fewest serving every other demand; returns each demand's seek. A demand binding an undigested text (see `undigested`) is refused at its node.
export
planIndexes : (keys : List Index) -> Dependencies -> (ds : List SeekDemand) -> Outcome (Planned ds)
planIndexes keys deps ds =
  andThen (gatherAll (undigested deps) ds) (\_ =>
      let chosen = keys ++ plannedFor ds keys
          missed = filter (\d => isMissing (indexServing chosen (shapeOf d))) ds
          plan = MkIndexPlan (chosen ++ map ownIndex missed)
       in mapOutcome (MkPlanned plan) (seeksFor plan ds))

||| Proof that a planned seek can be answered from its index alone (an Index Only Scan): every column its demand binds,
||| orders by or returns is a key column of the seek's own index (a btree returns its key columns). Heap visits for
||| visibility remain wherever a page is not all-visible; that is a cost, never a wrong row. Minted only by
||| `indexOnlyCovers`, for the seek it is given.
export
data IndexOnlyCovers : PlannedSeek plan d -> Type where
  MkIndexOnlyCovers : IndexOnlyCovers seek

public export
data IndexOnlyDecision : PlannedSeek plan d -> Type where
  IndexOnly : IndexOnlyCovers seek -> IndexOnlyDecision seek
  ||| A column the demand binds, orders by or returns is not a key column of the index, or the demand fetches a write's
  ||| target row: the scan visits the heap.
  VisitsHeap : IndexOnlyDecision seek

export
indexOnlyCovers : {d : SeekDemand} -> (seek : PlannedSeek plan d) -> IndexOnlyDecision seek
indexOnlyCovers seek =
  case d.fetch of
    TargetRow => VisitsHeap
    ReadsColumns p cs =>
      if all (\c => elem c (neToList (seekIndex seek).indexCols)) (d.eqCols ++ map fst d.orderCols ++ p.residual ++ cs)
        then IndexOnly MkIndexOnlyCovers
        else VisitsHeap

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

||| The keyed reads a region's atoms can make: each table atom probed with the columns its bound classes fix, and with
||| the columns each other atom's row fixes (an index nested loop from that atom), each probe stating its region, its
||| atom and its outer atom (ReadProbe). Only tables have indexes: atoms of let bindings, rows parameters, VALUES lists
||| and calls ask none. A text of no byte bound is never a seek column: it is the probe's residual, filtered after the
||| seek. Every text any probe of the atom binds is admitted only where some probe of it binds a key (the text then
||| filters after a keyed seek); an atom with none is refused UndigestedText at the read's node, whichever atom's row
||| binds the text. An outer atom binding no seek column beyond the atom's own asks no probe: the atom's own access
||| serves every order.
|||
||| The order the statement wants the region's rows in (`want`, Analysis.Closure's, its redundant keys dropped) is the
||| order columns of the driving atom's own probe: the atom whose columns carry every key, in any directions (a key
||| running against the first stored descending, the index read forward or backward as a whole) and none a text of no
||| byte bound, when that probe binds a column. The index of its equality columns is planned with those columns
||| after them, so the atom's scan delivers the region's order (one descent, its rows read in order) and the nested
||| loops above it keep it, no sort above them. The ordered probe reads exactly the rows the unordered one would (one
||| equality prefix), so it dominates it; the other atoms keep their probes. A walk binding no column asks none: it would
||| add an index beside its keys' for a read of every row.
export
demandsOfRegion : Dependencies -> DeclPath -> JsonPath -> (region : Nat) -> Want WantedKey -> Facts q at -> Outcome (List SeekDemand)
demandsOfRegion deps origin node region want f = mapOutcome concat (gatherAll atomDemands (atomsOf f))
  where
    -- the atom's columns in the wanted order, when its scan alone delivers it
    orderOf : (Bits32 -> Bool) -> AtomAt q at -> List (Bits32, Bool)
    orderOf isText a = case want of
      Wants (ColumnKey b c o d :: ks) => case gatherOn d (ColumnKey b c o d :: ks) of
        Found cs => cs
        Missing => []
      _ => []
      where
        sameDir : Direction -> Direction -> Bool
        sameDir Asc Asc = True
        sameDir Desc Desc = True
        sameDir _ _ = False

        -- each key a column of this atom, no text of no byte bound: its columns in order, each with whether it runs
        -- against the first key's direction (an index stores it descending, and is read forward for the first key's
        -- ascending, backward for its descending: one walk either way)
        gatherOn : Direction -> List WantedKey -> Lookup (List (Bits32, Bool))
        gatherOn _ [] = Found []
        gatherOn d (ColumnKey b c _ e :: rest) =
          if andB (b == atomPosition a) (not (isText c)) then mapLookup ((c, not (sameDir d e)) ::) (gatherOn d rest) else Missing
        gatherOn _ _ = Missing

    atomDemands : AtomAt q at -> Outcome (List SeekDemand)
    atomDemands a =
      case (atomOf a).atomSource of
        Table rel =>
          case lookupMap rel deps.relations of
            Missing => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel)))
            -- an import's seeks are its publisher's, served by the key indexes of the published relation
            Found (MkRelDeps _ _ _ PublishedRows) => Done []
            Found rd =>
              let isText : Bits32 -> Bool
                  isText c = elem c rd.noByteBound
                  keyed : List Bits32 -> Bool
                  keyed cs = any (\k => all (\c => elem c cs) (neToList k)) (neToList rd.relKeys)
                  -- what the atom's own bound classes fix, then what each other atom's row fixes besides
                  alone = sortedSet (fixedColumns f [] a)
                  byOthers = map (\o => (atomPosition o, sortedSet (fixedColumns f (columnClasses f o) a))) (filter (/= a) (atomsOf f))
                  aloneSeek = filter (not . isText) alone
                  probe : ProbeOuter -> List Bits32 -> (List Bits32, ReadProbe)
                  probe o cs = (filter (not . isText) cs, MkReadProbe region (atomPosition a) o (filter isText cs))
                  probes = probe BoundAlone alone
                           :: concatMap (\(b, cs) => let seek = filter (not . isText) cs in
                                                     if seek == aloneSeek then [] else [probe (BoundByAtom b) cs]) byOthers
                  texts = filter isText (alone ++ concatMap snd byOthers)
                  -- the wanted order, asked of the atom's own probe alone: a probe bound by another atom's row is a nested
                  -- loop's inner side, whose order no plan delivers
                  orderFor : ProbeOuter -> List (Bits32, Bool)
                  orderFor BoundAlone = if isNil aloneSeek then [] else orderOf isText a
                  orderFor (BoundByAtom _) = []
               in if not (isNil texts) && not (any (\(cs, _) => keyed cs) probes)
                    then andThen (gatherAll (columnName rd) (sortedSet texts)) (\names =>
                           case map (\n => MkRefusal (InDescription node) (UndigestedText rel n)) names of
                             [] => Done []
                             (r :: rs) => Refused (MkNonEmpty r rs))
                    else Done (map (\(cs, p) => MkSeekDemand rel cs (orderFor p.outer) (ReadsColumns p (allColumns (atomOf a))) origin node) probes)
        _ => Done []

||| The table atoms of a region that no keyed probe reaches, each its position and relation: the atoms a plan of the
||| region must read whole. A region's rows are reached from its seeds, the atoms whose rows are bounded without a
||| table walked (a relation parameter's, a VALUES list's, a let binding's, a call's) and the tables whose own probe
||| binds a column, then by every probe that binds a column of an atom from a reached atom's row (the planner's
||| accesses are exactly these probes, demandsOfRegion's). A text of no byte bound binds no seek column (it filters
||| after one), so it reaches nothing. Of the atoms left, the first in region order is one a plan must walk: it is
||| named, taken as reached and the rest closed again, so a join of two unbound tables names the first alone.
export
wholeReads : Dependencies -> Facts q at -> List (Bits32, QualName)
wholeReads deps f = go (length (atomsOf f)) (close (length (atomsOf f)) (filter (bindsFrom []) (atomsOf f)))
  where
    -- whether the region's bound classes and `given` fix a seek column of the atom (every atom but a table: its rows
    -- are bounded by its input)
    bindsFrom : List (ClassAt q at) -> AtomAt q at -> Bool
    bindsFrom given a = case (atomOf a).atomSource of
      Table rel => case lookupMap rel deps.relations of
        Found rd => let fixed = fixedColumns f given a in case rd.storage of
          OwnTable => any (\c => not (elem c rd.noByteBound)) fixed
          -- another installation's rows, read through its barrier view by its publisher's key indexes alone (it asks no
          -- seek demand here): bound only where a whole declared key is fixed
          PublishedRows => any (\k => all (\c => elem c fixed) (neToList k)) (neToList rd.relKeys)
        Missing => False
      _ => True

    -- the reached atoms closed under probes from a reached atom's row, one round per atom at most
    close : Nat -> List (AtomAt q at) -> List (AtomAt q at)
    close Z reached = reached
    close (S k) reached =
      case filter (\a => andB (not (elem a reached)) (any (\b => bindsFrom (columnClasses f b) a) reached)) (atomsOf f) of
        [] => reached
        more => close k (reached ++ more)

    go : Nat -> List (AtomAt q at) -> List (Bits32, QualName)
    go Z _ = []
    go (S k) reached = case filter (\a => not (elem a reached)) (atomsOf f) of
      [] => []
      (a :: _) =>
        let rest = go k (close (length (atomsOf f)) (a :: reached)) in
        case (atomOf a).atomSource of
          Table rel => (atomPosition a, rel) :: rest
          _ => rest

-- Each element with its position in the list.
numbered : List a -> List (Nat, a)
numbered = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go k (x :: xs) = (k, x) :: go (S k) xs

-- Each table of a region proved empty, walked: the region still runs, no column bound.
walks : DeclPath -> JsonPath -> Nat -> List RegionAtom -> List SeekDemand
walks origin at region atoms =
  concatMap (\(i, atom) => case atom.atomSource of
                              Table q => [MkSeekDemand q [] [] (ReadsColumns (MkReadProbe region (cast i) BoundAlone []) (allColumns atom)) origin at]
                              _ => []) (numbered atoms)

||| The keyed reads of every region of a program's term, each probe stating its region by its position in
||| Analysis.Closure.decompose's list. A region proved empty still runs, each of its tables walked (no column bound); a
||| region the closure refuses (a view naming no slot of its own, never one Logical.Rel builds) is an internal error:
||| dropping its reads would leave them without an index. A region one of whose tables no keyed probe reaches
||| (wholeReads) reads it whole, which only a program declaring that scan may do (`scans`, its description's): any
||| other is refused UndeclaredScan at the read's node, naming the program and the relation.
export
demandsOfRel : Dependencies -> DeclaredScans -> DeclPath -> JsonPath -> Rel renv cenv h -> Outcome (List SeekDemand)
demandsOfRel deps scans origin at r =
  andThen (decompose r) (\rs => mapOutcome concat (gatherAll entryDemands (numbered rs.regions)))
  where
    undeclared : QualName -> Bool
    undeclared rel = case scanDecision scans rel of
      Declared _ => False
      Undeclared => True

    entryDemands : (Nat, RegionEntry (whole r)) -> Outcome (List SeekDemand)
    entryDemands (k, e) = case e.closure of
      Consistent f => andThen (demandsOfRegion deps origin at k e.want f) $ \ds => case nub (filter undeclared (map snd (wholeReads deps f))) of
        [] => Done ds
        (w :: ws) => Refused (neMap (\rel => MkRefusal (InDescription at) (UndeclaredScan origin.declName rel)) (MkNonEmpty w ws))
      EmptyRegion e => Done (walks origin at k (emptyAtoms e))

||| A region's probes of one atom and their planned seeks, in the demands' order: each demand whose probe is the
||| region's of that atom, with its probe and its seek. The planner takes an atom's accesses from these alone.
export
probesOf : (ds : List SeekDemand) -> Seeks plan ds -> (region : Nat) -> (atom : Bits32)
        -> List (d : SeekDemand ** (ReadProbe, PlannedSeek plan d))
probesOf [] [] _ _ = []
probesOf (d :: ds) (s :: ss) region atom =
  let rest = probesOf ds ss region atom in
  case d.fetch of
    ReadsColumns p _ => if andB (p.region == region) (p.atom == atom) then (d ** (p, s)) :: rest else rest
    TargetRow => rest

||| Whether a plan already holds an index serving a demand (for storage decisions that compare a reader's seeks).
export
coveredByPlan : IndexPlan -> SeekDemand -> Bool
coveredByPlan plan d = isFound (indexServing plan.indexes (shapeOf d))

||| A write's own reads of its target rows: an update, a delete, a put or a first-writer-wins insert finds its target
||| row by the primary key (the DML's target lookup, or the insert's conflict arbiter), one demand on the key, which the
||| key's own index answers; a plain insert finds no row (PostgreSQL's unique indexes refuse a duplicate as they
||| insert). Its other reads are its terms' (demandsOfRel).
export
writeDemands : WriteIR -> List SeekDemand
writeDemands w = concatMap keyProbe (writeChanges w)
  where
    keyed : ChangeOp -> Bool
    keyed (InsertOp FirstWriterWins) = True
    keyed (InsertOp RefuseConflict) = False
    keyed PutOp = True
    keyed UpdateOp = True
    keyed DeleteOp = True
    keyed DeleteUnderOp = True

    keyProbe : Change -> List SeekDemand
    keyProbe c =
      if keyed c.op
        then case relRefKeys c.target of
               -- a delete under a key seeks the target's key by its lead alone (the input row's columns)
               MkNonEmpty pk _ => [MkSeekDemand (relRefName c.target) (sortedSet (map cast (seekOf c.op (neToList pk)))) [] TargetRow
                                                w.path w.at]
        else []
      where
        seekOf : ChangeOp -> List Nat -> List Nat
        seekOf DeleteUnderOp pk = take (length (attributes c.inputHeading)) pk
        seekOf _ pk = pk

||| The keyed reads of every program of an installation (INTERFACES-V1 section 7).
export
demandsOf : Dependencies -> LogicalSet -> Outcome (List SeekDemand)
demandsOf deps set = mapOutcome concat (gatherAll programDemands (logicalPrograms set))
  where
    -- a write's target rows (writeDemands)
    targetDemands : LogicalProgram -> List SeekDemand
    targetDemands (ReadLogical _) = []
    targetDemands (WriteLogical w) = writeDemands w

    programDemands : LogicalProgram -> Outcome (List SeekDemand)
    programDemands p =
      mapOutcome (\ds => concat ds ++ targetDemands p)
                 (gatherAll (\t => demandsOfRel deps (programScans p) (programPath p) (programAt p) t.someRel) (programTerms p))
