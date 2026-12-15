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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.Logical.Write
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Decidable.Equality
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Logical.Rel
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Logical.Scan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Demands and indexes

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| What a keyed read fetches from each row it finds.
public export
data Fetch : Type where
  ||| A read returning these columns.
  ReadsColumns : List Bits32 -> Fetch
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A write's lookup of its target row (an update's, a delete's, or an insert's conflict arbiter): it locks or
  ||| rewrites the row's heap tuple, so it never scans the index alone.
  TargetRow : Fetch

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A keyed read of `demandRel`: equality on `eqCols`, then `orderCols` in order, fetching `fetch`;
||| `origin` is the program or constraint asking (for the index report) and `originAt` its node (where a refusal of
||| the read is located).
public export
record SeekDemand where
  constructor MkSeekDemand
  demandRel : QualName
  eqCols : List Bits32
  orderCols : List Bits32
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The column a seek ranges over right after its equality prefix (an order comparison bounding it by a value available
||| before the seek: a parameter's, a constant's, an outer row's or the probe's outer atom's), or none.
public export
data SeekRange : (0 s : CheckedSchema) -> (0 rg : Decl (envOf s) KRelation) -> Type where
  NoRange : SeekRange s rg
  RangeOn : Column s rg -> SeekRange s rg

-- A probe's ranged column by its heading position, before it is a column of its relation.
data RangeAt = Unranged | RangedAt Bits32

Eq RangeAt where
  Unranged == Unranged = True
  RangedAt a == RangedAt b = a == b
  _ == _ = False

||| A keyed read of the relation `demandRel` of the checked catalogue `s`: equality on `eqCols`, a range on `range`'s
||| column after them, then `orderCols` in
||| order (columns of that relation, so no column lies past its heading, each with whether it runs against the first
||| order column's direction: `True` where the order mixes directions), fetching `fetch`; `origin` is the program or
||| constraint asking (for the index report) and `originAt` its node (where a refusal of the read is located).
public export
record SeekDemand (0 s : CheckedSchema) where
  constructor MkSeekDemand
  demandRel : Decl (envOf s) KRelation
  eqCols : List (Column s demandRel)
  range : SeekRange s demandRel
  orderCols : List (Column s demandRel, Bool)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fetch : Fetch
  origin : DeclPath
  originAt : JsonPath

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  indexCols : NonEmpty Bits32
  indexKind : IndexKind

isKeyIndex : Index -> Bool
isKeyIndex ix = case ix.indexKind of
                  KeyIndex => True
                  PlannedIndex _ => False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Why an index of the relation `r` exists: its primary key, a UNIQUE beside it (the catalogue's entry, which names
||| its constraint), or the demands it serves.
public export
data IndexKind : (0 s : CheckedSchema) -> (0 rg : Decl (envOf s) KRelation) -> Type where
  PrimaryKeyIndex : IndexKind s rg
  UniqueKeyIndex : UniqueEntry (Column s rg) (Decl (envOf s) KConstraint) -> IndexKind s rg
  ||| A planned index, `descending` its columns stored in descending order (an order mixing directions read as one
  ||| walk; every other column ascending).
  PlannedIndex : (origins : List DeclPath) -> (descending : List (Column s rg)) -> IndexKind s rg

||| A btree index of the checked catalogue `s`: its relation, its key columns in order (that relation's own), and why
||| it exists. No index stores INCLUDE columns: a column in an INCLUDE list that a write updates turns every such update
||| from a heap-only one into one btree insert per index of the relation, and INCLUDE turns off btree deduplication.
public export
record Index (0 s : CheckedSchema) where
  constructor MkIndex
  indexRel : Decl (envOf s) KRelation
  indexCols : NonEmpty (Column s indexRel)
  indexKind : IndexKind s indexRel

export
Eq (IndexKind s rg) where
  PrimaryKeyIndex == PrimaryKeyIndex = True
  UniqueKeyIndex u == UniqueKeyIndex v = u.columns == v.columns
  PlannedIndex a d == PlannedIndex b e = andB (a == b) (d == e)
  _ == _ = False

||| Two indexes are one index: one relation, one column list in order, one reason.
export
Eq (Index s) where
  MkIndex rg c k == MkIndex q d l = case decEq rg q of
    Yes Refl => andB (c == d) (k == l)
    No _ => False

||| A column's heading position: the position space of a probe's residual and fetched columns.
export
columnAt : Column s rg -> Bits32
columnAt c = cast (columnPos c)

||| Whether an index is a key's (its primary key's or a UNIQUE's).
export
isKeyIndex : Index s -> Bool
isKeyIndex ix = case ix.indexKind of
  PrimaryKeyIndex => True
  UniqueKeyIndex _ => True
  PlannedIndex _ _ => False

||| The columns an index stores descending: none of a key's index.
export
descendingOf : (ix : Index s) -> List (Column s ix.indexRel)
descendingOf ix = case ix.indexKind of
  PlannedIndex _ ds => ds
  _ => []

-- An index's columns, each with whether it is stored descending.
indexPairs : (ix : Index s) -> List (Column s ix.indexRel, Bool)
indexPairs ix = map (\c => (c, elem c (descendingOf ix))) (neToList ix.indexCols)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| How an index serves a demand.
public export
data Serving : Type where
  ||| Its first columns are the demand's equality columns, then its order columns.
  ExactPrefix : Serving
  ||| It is a key's index inside the demand's equality columns: at most one row.
  KeyPrefix : Serving

||| The indexes of an installation.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record IndexPlan where
  constructor MkIndexPlan
  indexes : List Index

||| One keyed read's index scan: the index of `plan` serving `d`, how it serves it, and how many leading columns the
||| equality binds. Its constructor is private: only `planIndexes` makes one, from the index it planned for `d`, so a
||| seek's index, serving and prefix are the planner's and no other module can state them.
export
data PlannedSeek : IndexPlan -> SeekDemand -> Type where
  MkPlannedSeek : (ix : Index) -> (sv : Serving) -> (eqLength : Nat) -> PlannedSeek plan d

||| The index a planned seek scans.
export
seekIndex : PlannedSeek plan d -> Index
seekIndex (MkPlannedSeek ix _ _) = ix

||| How the planned seek's index serves its demand.
export
serving : PlannedSeek plan d -> Serving
serving (MkPlannedSeek _ sv _) = sv

||| How many leading index columns the seek's equality binds.
export
eqPrefix : PlannedSeek plan d -> Nat
eqPrefix (MkPlannedSeek _ _ k) = k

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record IndexPlan (0 s : CheckedSchema) where
  constructor MkIndexPlan
  indexes : List (Index s)

||| Each index of a list with its name, spelled once per installation (Ddl.Objects.indexName), aligned with the list,
||| so an index of the plan has its name by its membership there (seekMember), never by a search.
public export
data IndexNames : List (Index s) -> Type where
  NoNames : IndexNames []
  NameFirst : QualIdent -> IndexNames ixs -> IndexNames (ix :: ixs)

||| An index's name, by its membership in the named list.
export
nameAt : IndexNames ixs -> (ix : Index s) -> Elem ix ixs -> QualIdent
nameAt (NameFirst n _) _ Here = n
nameAt (NameFirst _ ns) ix (There p) = nameAt ns ix p

||| Every index of the list named, or the first refusal or internal error of the spelling.
export
namesOf : (Index s -> Outcome QualIdent) -> (ixs : List (Index s)) -> Outcome (IndexNames ixs)
namesOf _ [] = Done NoNames
namesOf f (ix :: ixs) = andThen (f ix) (\n => mapOutcome (NameFirst n) (namesOf f ixs))

||| The named list as pairs, each index beside its name.
export
namedIndexes : {ixs : List (Index s)} -> IndexNames ixs -> List (Index s, QualIdent)
namedIndexes {ixs = []} NoNames = []
namedIndexes {ixs = ix :: _} (NameFirst n ns) = (ix, n) :: namedIndexes ns

||| One keyed read's index scan: the index of `plan` serving `d`, with its membership in the plan's index list, the
||| proof it is an index of the demand's own relation, how it serves it, and how many leading columns the equality
||| binds. Its constructor is private: only `planIndexes` makes one, from the index it planned for `d`, so a seek's
||| index, serving and prefix are the planner's and no other module can state them.
export
data PlannedSeek : IndexPlan s -> SeekDemand s -> Type where
  MkPlannedSeek : (ix : Index s) -> (member : Elem ix plan.indexes) -> (0 onRel : ix.indexRel = d.demandRel)
               -> (sv : Serving) -> (eqLength : Nat) -> PlannedSeek plan d

||| The index a planned seek scans.
export
seekIndex : PlannedSeek {s} plan d -> Index s
seekIndex (MkPlannedSeek ix _ _ _ _) = ix

||| The planned seek's index is one of its plan's: where it stands in the plan's list, so a name of every index of the
||| plan names it with no lookup that could miss.
export
seekMember : (sk : PlannedSeek {s} plan d) -> Elem (seekIndex sk) plan.indexes
seekMember (MkPlannedSeek _ m _ _ _) = m

||| The planned seek's index is on its demand's relation.
export
0 seekOnRelation : (sk : PlannedSeek {s} plan d) -> (seekIndex sk).indexRel = d.demandRel
seekOnRelation (MkPlannedSeek _ _ p _ _) = p

||| How the planned seek's index serves its demand.
export
serving : PlannedSeek {s} plan d -> Serving
serving (MkPlannedSeek _ _ _ sv _) = sv

||| How many leading index columns the seek's equality binds.
export
eqPrefix : PlannedSeek {s} plan d -> Nat
eqPrefix (MkPlannedSeek _ _ _ _ k) = k

||| One planned seek per demand, in the demands' order.
public export
data Seeks : IndexPlan s -> List (SeekDemand s) -> Type where
  Nil : Seeks plan []
  (::) : PlannedSeek plan d -> Seeks plan ds -> Seeks plan (d :: ds)

||| The seeks of two demand lists planned as one: each list's own, in order.
export
splitSeeks : {xs : List (SeekDemand s)} -> Seeks plan (xs ++ ys) -> (Seeks plan xs, Seeks plan ys)
splitSeeks {xs = []} ss = ([], ss)
splitSeeks {xs = _ :: _} (sk :: ss) = let (a, b) = splitSeeks ss in (sk :: a, b)

||| The indexes and every demand's seek.
public export
record Planned (0 s : CheckedSchema) (ds : List (SeekDemand s)) where
  constructor MkPlanned
  plan : IndexPlan s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  seeks : Seeks plan ds

-- ---------------------------------------------------------------------------------------------------------------
-- Shapes: demands without their origins, normalized

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A demand's shape on its relation `r`: its equality columns as a set (ascending by position), then its order columns
-- past them, distinct, in order, each with whether it runs against the first order column's direction.
record ShapeOn (0 s : CheckedSchema) (0 rg : Decl (envOf s) KRelation) where
  constructor MkShapeOn
  shapeEq : List (Column s rg)
  shapeTail : List (Column s rg, Bool)

positions : List (Column s rg) -> List Nat
positions = map columnPos

compareShape : ShapeOn s rg -> ShapeOn s rg -> Ordering
compareShape a b = compare (positions a.shapeEq, tail a) (positions b.shapeEq, tail b)
  where
    tail : ShapeOn s rg -> List (Nat, Bool)
    tail sh = map (\(c, d) => (columnPos c, d)) sh.shapeTail

Eq (ShapeOn s rg) where
  x == y = compareShape x y == EQ

Ord (ShapeOn s rg) where
  compare = compareShape

-- Distinct, ascending by position.
sortedSet : List (Column s rg) -> List (Column s rg)
sortedSet cs = map snd (mapToList (mapFromList (map (\c => (columnPos c, c)) cs)))

||| Distinct by column, in order of first occurrence, dropping the columns `without`.
orderedDistinct : List (Column s rg) -> List (Column s rg, Bool) -> List (Column s rg, Bool)
orderedDistinct without cs = reverse (go cs [])
  where
    go : List (Column s rg, Bool) -> List (Column s rg, Bool) -> List (Column s rg, Bool)
    go [] acc = acc
    go (c :: rest) acc = if elem (fst c) without || elem (fst c) (map fst acc) then go rest acc else go rest (c :: acc)

shapeOf : (d : SeekDemand s) -> ShapeOn s d.demandRel
shapeOf d = let e = sortedSet d.eqCols in MkShapeOn e (orderedDistinct e (rangeFirst d.range d.orderCols))
  where
    -- a ranged column leads the tail; an order the range starts is kept after it, any other the range breaks
    rangeFirst : SeekRange s rg -> List (Column s rg, Bool) -> List (Column s rg, Bool)
    rangeFirst NoRange os = os
    rangeFirst (RangeOn c) ((o, _) :: os) = if o == c then (c, False) :: os else [(c, False)]
    rangeFirst (RangeOn c) [] = [(c, False)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Serving

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| How `ix` serves `s`, with the number of leading columns the equality binds.
servesShape : Index -> Shape -> Lookup (Serving, Nat)
servesShape ix s =
  if ix.indexRel /= s.shapeRel then Missing
    else
      let k = length s.shapeEq
          exact = sortedSet (take k (neToList ix.indexCols)) == s.shapeEq
                    && length (take k (neToList ix.indexCols)) == k
                    && isPrefixOf s.shapeTail (drop k (neToList ix.indexCols))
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How an index of `r` serves a shape of `r`, with the number of leading columns the equality binds.
servesOn : NonEmpty (Column s rg) -> List (Column s rg, Bool) -> (key : Bool) -> ShapeOn s rg -> Lookup (Serving, Nat)
servesOn cols pairs key sh =
  let k = length sh.shapeEq
      cs = neToList cols
      exact = sortedSet (take k cs) == sh.shapeEq
                && length (take k cs) == k
                && isPrefixOf sh.shapeTail (drop k pairs)
   in if exact
        then Found (ExactPrefix, k)
        else if key && all (\c => elem c sh.shapeEq) cs
               then Found (KeyPrefix, length cs)
               else Missing

-- How an index of the shape's relation serves the shape.
servesIndex : (ix : Index s) -> ix.indexRel = rg -> ShapeOn s rg -> Lookup (Serving, Nat)
servesIndex ix@(MkIndex q cols kind) Refl sh = servesOn cols (indexPairs ix) (isKeyIndex ix) sh

-- The first index of the list serving the shape, with where it stands in the list and the proof it is the shape's
-- relation's.
servingIn : (ixs : List (Index s)) -> {rg : Decl (envOf s) KRelation} -> ShapeOn s rg
         -> Lookup (ix : Index s ** (Elem ix ixs, ix.indexRel = rg, Serving, Nat))
servingIn [] _ = Missing
servingIn (ix :: rest) {rg} sh =
  case decEq ix.indexRel rg of
    Yes prf => case servesIndex ix prf sh of
      Found (sv, k) => Found (ix ** (Here, prf, sv, k))
      Missing => further
    No _ => further
  where
    further : Lookup (ix' : Index s ** (Elem ix' (ix :: rest), ix'.indexRel = rg, Serving, Nat))
    further = case servingIn rest sh of
      Found (j ** (m, p, sv, k)) => Found (j ** (There m, p, sv, k))
      Missing => Missing

served : List (Index s) -> {rg : Decl (envOf s) KRelation} -> ShapeOn s rg -> Bool
served ixs sh = isFound (servingIn ixs sh)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Chains

||| Whether one index can serve `lo` and then `hi`, `hi` extending `lo` (see the module header).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
extends : Shape -> Shape -> Bool
=======
extends : ShapeOn s rg -> ShapeOn s rg -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
extends : ShapeOn s rg -> ShapeOn s rg -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
extends : ShapeOn s rg -> ShapeOn s rg -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
extends : ShapeOn s rg -> ShapeOn s rg -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
extends lo hi =
  let e1 = lo.shapeEq
      e2 = hi.shapeEq
   in if not (all (\c => elem c e2) e1) then False
        else if e1 == e2 then isPrefixOf lo.shapeTail hi.shapeTail && lo.shapeTail /= hi.shapeTail
          else
            let block = filter (\c => not (elem c e1)) e2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                p = takeWhile (\c => elem c block) lo.shapeTail
                q = drop (length p) lo.shapeTail
             in isNil q || (sortedSet p == sortedSet block && length p == length block && isPrefixOf q hi.shapeTail)

-- An index's columns: a read binding no column and ordering by none (a full walk) walks any index of its relation, and
-- every relation has a column 0; such a read meets its key's index first, so this index is never built for it.
nonEmptyCols : List Bits32 -> NonEmpty Bits32
nonEmptyCols cs = case neFromList cs of
  HasElements ne => ne
  EmptyList => MkNonEmpty 0 []

||| The index serving a chain of shapes, each extending the one before.
chainIndex : List DeclPath -> List Shape -> Lookup Index
chainIndex _ [] = Missing
chainIndex origins (first :: rest) = Found (MkIndex first.shapeRel (nonEmptyCols (go first first.shapeEq rest)) (PlannedIndex origins))
  where
    go : Shape -> List Bits32 -> List Shape -> List Bits32
    go lastShape cols [] = cols ++ lastShape.shapeTail
    go prev cols (next :: more) =
      let block = filter (\c => not (elem c prev.shapeEq)) next.shapeEq
          p = takeWhile (\c => elem c block) prev.shapeTail
          arranged = p ++ filter (\c => not (elem c p)) block
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                p = takeWhile (\c => elem (fst c) block) lo.shapeTail
                q = drop (length p) lo.shapeTail
             in isNil q || (sortedSet (map fst p) == sortedSet block && length p == length block && isPrefixOf q hi.shapeTail)

-- Columns stored ascending.
ascending : List (Column s rg) -> List (Column s rg, Bool)
ascending = map (\c => (c, False))

-- A planned index of `r` over its columns, each with whether it is stored descending: none for no column (a full
-- walk, which its relation's primary key's index serves).
plannedIndex : (rg : Decl (envOf s) KRelation) -> List DeclPath -> List (Column s rg, Bool) -> Lookup (Index s)
plannedIndex rg origins cols = case neFromList (map fst cols) of
  HasElements ne => Found (MkIndex rg ne (PlannedIndex origins (map fst (filter snd cols))))
  EmptyList => Missing

||| The index of `r` serving a chain of its shapes, each extending the one before: none for a chain of no column (a
||| full walk, which its relation's primary key's index serves).
chainIndex : (rg : Decl (envOf s) KRelation) -> List DeclPath -> List (ShapeOn s rg) -> Lookup (Index s)
chainIndex _ _ [] = Missing
chainIndex rg origins (first :: rest) = plannedIndex rg origins (go first (ascending first.shapeEq) rest)
  where
    go : ShapeOn s rg -> List (Column s rg, Bool) -> List (ShapeOn s rg) -> List (Column s rg, Bool)
    go lastShape cols [] = cols ++ lastShape.shapeTail
    go prev cols (next :: more) =
      let block = filter (\c => not (elem c prev.shapeEq)) next.shapeEq
          -- a column the next shape binds by equality is stored ascending: its direction is no order's there
          p = map (\c => (fst c, False)) (takeWhile (\c => elem (fst c) block) prev.shapeTail)
          arranged = p ++ ascending (filter (\c => not (elem c (map fst p))) block)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
chains : List Shape -> List (List Shape)
chains shapes =
  let ixd = zip (natsUpTo (length shapes)) shapes
      adj = mapFromList (map (\(i, s) => (i, map fst (filter (\(j, t) => i < j && extends s t) ixd))) ixd)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
chains : List (ShapeOn s rg) -> List (List (ShapeOn s rg))
chains shapes =
  let ixd = zip (natsUpTo (length shapes)) shapes
      adj = mapFromList (map (\(i, a) => (i, map fst (filter (\(j, t) => i < j && extends a t) ixd))) ixd)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    follow : TotalMap Nat Shape -> TotalMap Nat Nat -> Nat -> Nat -> List Shape
=======
    follow : TotalMap Nat (ShapeOn s rg) -> TotalMap Nat Nat -> Nat -> Nat -> List (ShapeOn s rg)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    follow : TotalMap Nat (ShapeOn s rg) -> TotalMap Nat Nat -> Nat -> Nat -> List (ShapeOn s rg)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    follow : TotalMap Nat (ShapeOn s rg) -> TotalMap Nat Nat -> Nat -> Nat -> List (ShapeOn s rg)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    follow : TotalMap Nat (ShapeOn s rg) -> TotalMap Nat Nat -> Nat -> Nat -> List (ShapeOn s rg)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    follow _ _ Z _ = []
    follow byIx next (S k) i =
      case lookupMap i byIx of
        Missing => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        Found s => s :: (case lookupMap i next of
=======
        Found sh => sh :: (case lookupMap i next of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        Found sh => sh :: (case lookupMap i next of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        Found sh => sh :: (case lookupMap i next of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Found sh => sh :: (case lookupMap i next of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                           Found j => follow byIx next k j
                           Missing => [])

-- ---------------------------------------------------------------------------------------------------------------
-- Planning

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyIndexes : Dependencies -> List Index
keyIndexes deps =
  concatMap (\(rel, rd) => map (\k => MkIndex rel k KeyIndex) (neToList rd.relKeys)) (mapToList deps.relations)

||| Sorted so a chain only ever runs from an earlier shape to a later one: fewer equality columns first, then a
||| shorter order.
shapeRank : Shape -> Shape -> Ordering
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every unique index the checked catalogue's DDL creates: each relation's primary key's, and each UNIQUE beside it
||| (Keys.uniquesOf: an indexed declared key's, or a native reference's target), as the catalogue holds them. A key the
||| catalogue enforces by another key's index has none of its own, so no seek is planned on one.
export
keyIndexesOf : (s : CheckedSchema) -> List (Index s)
keyIndexesOf s = concatMap relationIndexes (filter own (declarations (envOf s) KRelation))
  where
    -- an imported relation is no table of this installation: it has no index here
    own : Decl (envOf s) KRelation -> Bool
    own rg = case definition s rg of { ImportedFrom _ => False; _ => True }

    relationIndexes : Decl (envOf s) KRelation -> List (Index s)
    relationIndexes rg = MkIndex rg (primaryKey s rg) PrimaryKeyIndex :: map (\u => MkIndex rg u.columns (UniqueKeyIndex u)) (relationUniques s rg)

||| Sorted so a chain only ever runs from an earlier shape to a later one: fewer equality columns first, then a
||| shorter order.
shapeRank : ShapeOn s rg -> ShapeOn s rg -> Ordering
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
shapeRank a b =
  case compare (length a.shapeEq) (length b.shapeEq) of
    EQ => case compare (length a.shapeTail) (length b.shapeTail) of
            EQ => compare a b
            o => o
    o => o

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
ownIndex d = let s = shapeOf d in MkIndex s.shapeRel (nonEmptyCols (s.shapeEq ++ s.shapeTail)) (PlannedIndex [d.origin])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A relation's demands' distinct shapes, each with the origins of its demands, in the demands' order.
record RelShapes (0 s : CheckedSchema) where
  constructor MkRelShapes
  shapeRel : Decl (envOf s) KRelation
  shapes : TotalMap (ShapeOn s shapeRel) (List DeclPath)

-- Demands sorted by their relation, grouped: each run of one relation is that relation's shapes.
groupShapes : List (SeekDemand s) -> List (RelShapes s)
groupShapes = foldr add []
  where
    add : SeekDemand s -> List (RelShapes s) -> List (RelShapes s)
    add (MkSeekDemand q e g t f o at) (MkRelShapes rg m :: gs) = case decEq q rg of
      Yes Refl => MkRelShapes rg (insertWithMap (\new, old => new ++ old) (shapeOf (MkSeekDemand q e g t f o at)) [o] m) :: gs
      No _ => MkRelShapes q (singletonMap (shapeOf (MkSeekDemand q e g t f o at)) [o]) :: MkRelShapes rg m :: gs
    add (MkSeekDemand q e g t f o at) [] = [MkRelShapes q (singletonMap (shapeOf (MkSeekDemand q e g t f o at)) [o])]

-- The fewest indexes beside `keys` serving every demand, relation by relation in the order of their names (the order
-- the DDL creates them in).
plannedFor : (s : CheckedSchema) -> List (SeekDemand s) -> List (Index s) -> List (Index s)
plannedFor s ds keys = concatMap planRelation (groupShapes (sortBy byName ds))
  where
    byName : SeekDemand s -> SeekDemand s -> Ordering
    byName a b = compare (declName (envOf s) a.demandRel) (declName (envOf s) b.demandRel)

    planRelation : RelShapes s -> List (Index s)
    planRelation (MkRelShapes rg m) =
      let unserved = sortBy shapeRank (filter (\sh => not (served keys sh)) (mapKeys m))
       in concatMap (\c => case chainIndex rg (concatMap (\sh => entriesAt sh m) c) c of
                             Found ix => [ix]
                             Missing => []) (chains unserved)

-- The index a demand alone would need (none for a full walk, which its relation's primary key's index serves); the
-- plan holds one for any demand its chains failed to serve (none, by construction), so every demand is covered
-- whatever happens.
ownIndex : SeekDemand s -> List (Index s)
ownIndex d = let sh = shapeOf d in case plannedIndex d.demandRel [d.origin] (ascending sh.shapeEq ++ sh.shapeTail) of
  Found ix => [ix]
  Missing => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Every demand's seek, on the index of the plan serving it. Planning gave every demand one (its chain's index, or its
-- own when no chain covered it), so a demand no planned index covers is the planner's bug: an internal error, never a
-- seek on an index the plan does not hold.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
seeksFor : (plan : IndexPlan) -> (ds : List SeekDemand) -> Outcome (Seeks plan ds)
seeksFor _ [] = Done []
seeksFor plan (d :: rest) =
  case indexServing plan.indexes (shapeOf d) of
    Found (ix, sv, k) => mapOutcome (MkPlannedSeek ix sv k ::) (seeksFor plan rest)
    Missing => Internal (MkIce ("Analysis.Index.planIndexes: no planned index serves a demand of " ++ d.demandRel.name))

-- A column's name, for a refusal; a position past the heading is the planner's bug.
columnName : RelDeps -> Bits32 -> Outcome String
columnName rd c = case indexList (cast c) rd.columnNames of
  Found n => Done n
  Missing => Internal (MkIce ("Analysis.Index: column " ++ show c ++ " is past its relation's heading"))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
seeksFor : (s : CheckedSchema) -> (plan : IndexPlan s) -> (ds : List (SeekDemand s)) -> Outcome (Seeks plan ds)
seeksFor _ _ [] = Done []
seeksFor s plan (d :: rest) =
  case servingIn plan.indexes (shapeOf d) of
    Found (ix ** (m, p, sv, k)) => mapOutcome (MkPlannedSeek ix m p sv k ::) (seeksFor s plan rest)
    Missing => Internal (MkIce InAnalysisIndex (Disagreed IndexMissesDemand (SubjectRelation (declName (envOf s) d.demandRel))))

-- A column's name, for a refusal.
columnText : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> Column s rg -> String
columnText s c = userNameText (columnName s c)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A read that binds a text of no byte bound by equality, or orders by one, and binds no key by its other equalities:
||| no btree entry can hold such a text (a PostgreSQL btree entry holds at most 2,704 bytes, and grizzle never hashes a
||| key silently: a relation that needs a long text's identity declares its SHA-256 digest as a field), so the read
||| must seek by the digest its relation declares (Cover states the digest's equality beside the text's), and is
||| refused otherwise. A demand on a relation the dependencies do not hold is the producer's bug.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
undigested : Dependencies -> SeekDemand -> Outcome ()
undigested deps d =
  case lookupMap d.demandRel deps.relations of
    Missing => Internal (MkIce ("Analysis.Index.planIndexes: a demand reads " ++ d.demandRel.name ++ ", which no dependency holds"))
    Found rd =>
      let texts = sortedSet (filter (\c => elem c rd.noByteBound) (d.eqCols ++ d.orderCols))
          others = filter (\c => not (elem c rd.noByteBound)) d.eqCols
          keyed = any (\k => all (\c => elem c others) (neToList k)) (neToList rd.relKeys)
       in if keyed then Done ()
            else andThen (gatherAll (columnName rd) texts) (\names =>
                   case map (\n => MkRefusal (InDescription d.originAt) (UndigestedText d.demandRel n)) names of
                     [] => Done ()
                     (r :: rs) => Refused (MkNonEmpty r rs))

||| Plans the indexes of an installation: every key's, then the fewest serving every other demand; returns each
||| demand's seek. A demand binding an undigested text (see `undigested`) is refused at its node.
export
planIndexes : Dependencies -> (ds : List SeekDemand) -> Outcome (Planned ds)
planIndexes deps ds =
  andThen (gatherAll (undigested deps) ds) (\_ =>
      let keys = keyIndexes deps
          chosen = keys ++ plannedFor ds keys
          missed = filter (\d => isMissing (indexServing chosen (shapeOf d))) ds
          plan = MkIndexPlan (chosen ++ map ownIndex missed)
       in mapOutcome (MkPlanned plan) (seeksFor plan ds))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
undigested : (s : CheckedSchema) -> Dependencies -> SeekDemand s -> Outcome ()
undigested s deps d =
  let rel = declName (envOf s) d.demandRel in
  case lookupMap rel deps.relations of
    Missing => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel)))
    Found rd =>
      let isText : Column s d.demandRel -> Bool
          isText c = elem (columnAt c) rd.noByteBound
          texts = sortedSet (filter isText (d.eqCols ++ map fst d.orderCols))
          others = map columnAt (filter (not . isText) d.eqCols)
          keyed = any (\k => all (\c => elem c others) (neToList k)) (neToList rd.relKeys)
       in if keyed then Done ()
            else case map (\c => MkRefusal (InDescription d.originAt) (UndigestedText rel (columnText s c))) texts of
                   [] => Done ()
                   (rg :: rs) => Refused (MkNonEmpty rg rs)

||| Plans the indexes of an installation: its unique indexes (keyIndexesOf), then the fewest serving every other
||| demand; returns each demand's seek. A demand binding an undigested text (see `undigested`) is refused at its node.
export
planIndexes : (s : CheckedSchema) -> Dependencies -> (ds : List (SeekDemand s)) -> Outcome (Planned s ds)
planIndexes s deps ds =
  andThen (gatherAll (undigested s deps) ds) (\_ =>
      let keys = keyIndexesOf s
          chosen = keys ++ plannedFor s ds keys
          missed = filter (\d => not (served chosen (shapeOf d))) ds
          plan = MkIndexPlan (chosen ++ concatMap ownIndex missed)
       in mapOutcome (MkPlanned plan) (seeksFor s plan ds))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
indexOnlyCovers : {d : SeekDemand} -> (seek : PlannedSeek plan d) -> IndexOnlyDecision seek
indexOnlyCovers seek =
  case d.fetch of
    TargetRow => VisitsHeap
    ReadsColumns cs =>
      if all (\c => elem c (neToList (seekIndex seek).indexCols)) (d.eqCols ++ d.orderCols ++ cs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
indexOnlyCovers : {d : SeekDemand s} -> (seek : PlannedSeek plan d) -> IndexOnlyDecision seek
indexOnlyCovers seek =
  case d.fetch of
    TargetRow => VisitsHeap
    ReadsColumns p cs =>
      let held = map columnAt (neToList (seekIndex seek).indexCols) in
      if all (\c => elem c held) (map columnAt (d.eqCols ++ map fst d.orderCols) ++ p.residual ++ cs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        then IndexOnly MkIndexOnlyCovers
        else VisitsHeap

-- ---------------------------------------------------------------------------------------------------------------
-- Demands of a region

-- What a region's read of an atom returns: every column. A column the region names is read, and so may be one a
-- correlated region or an enclosing operator reads through the atom's row, which this region does not see; every
-- column is the set that never misses one.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
allColumns : RegionAtom -> List Bits32
=======
allColumns : {0 r : Roster} -> (RegionAtom r) -> List Bits32
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
allColumns : {0 r : Roster} -> (RegionAtom r) -> List Bits32
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
allColumns : {0 r : Roster} -> (RegionAtom r) -> List Bits32
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
allColumns : {0 r : Roster} -> (RegionAtom r) -> List Bits32
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
allColumns atom = go (cast atom.arity) 0
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The keyed reads a region's atoms can make: each table atom probed with the columns its bound classes fix, and with
||| the columns each other atom's row fixes (an index nested loop from that atom). Only tables have indexes: atoms of let
||| bindings, rows parameters, VALUES lists and calls ask none. A text of no byte bound stays in a probe only where the
||| probe binds a key (the text then filters after a keyed seek); it leaves the other probes of an atom that has such a
||| keyed probe (they become walks), and an atom with none is refused UndigestedText at the read's node.
export
demandsOfRegion : Dependencies -> DeclPath -> JsonPath -> Facts q at -> Outcome (List SeekDemand)
demandsOfRegion deps origin node f = mapOutcome concat (gatherAll atomDemands (atomsOf f))
  where
    ice : String -> Outcome a
    ice what = Internal (MkIce ("Analysis.Index.demandsOf: " ++ what))

    atomDemands : AtomAt q at -> Outcome (List SeekDemand)
    atomDemands a =
      case (atomOf a).atomSource of
        Table rel =>
          case lookupMap rel deps.relations of
            Missing => ice (rel.name ++ " is read but no dependency holds it")
            Found rd =>
              let fromOthers = map (\b => fixedColumns f (columnClasses f b) a) (filter (/= a) (atomsOf f))
                  probes = map sortedSet (fixedColumns f [] a :: filter (not . isNil) fromOthers)
                  keyed : List Bits32 -> Bool
                  keyed cs = any (\k => all (\c => elem c cs) (neToList k)) (neToList rd.relKeys)
                  bare : List Bits32 -> List Bits32
                  bare cs = filter (\c => not (elem c rd.noByteBound)) cs
                  texts = filter (\c => elem c rd.noByteBound) (concat probes)
                  shaped = map (\cs => if keyed cs then cs else bare cs) probes
                  eqs = mapKeys (mapFromList (map (\cs => (cs, ())) shaped))
               in if not (isNil texts) && not (any keyed probes)
                    then andThen (gatherAll (columnName rd) (sortedSet texts)) (\names =>
                           case map (\n => MkRefusal (InDescription node) (UndigestedText rel n)) names of
                             [] => Done []
                             (r :: rs) => Refused (MkNonEmpty r rs))
                    else Done (map (\cs => MkSeekDemand rel cs [] (ReadsColumns (allColumns (atomOf a))) origin node) eqs)
        _ => Done []

-- Each table of a region proved empty, walked: the region still runs, no column bound.
walks : DeclPath -> JsonPath -> List RegionAtom -> List SeekDemand
walks origin at = concatMap (\atom => case atom.atomSource of
                                         Table q => [MkSeekDemand q [] [] (ReadsColumns (allColumns atom)) origin at]
                                         _ => [])

||| The keyed reads of every region of a program's term. A region proved empty still runs, each of its tables walked
||| (no column bound); a region the closure refuses (a view naming no slot of its own, never one Logical.Rel builds) is
||| an internal error: dropping its reads would leave them without an index.
export
demandsOfRel : Dependencies -> DeclPath -> JsonPath -> Rel renv cenv h -> Outcome (List SeekDemand)
demandsOfRel deps origin at r =
  andThen (decompose r) (\rs => mapOutcome concat (gatherAll entryDemands rs.regions))
  where
    entryDemands : RegionEntry (whole r) -> Outcome (List SeekDemand)
    entryDemands e = case e.closure of
      Consistent f => demandsOfRegion deps origin at f
      EmptyRegion e => Done (walks origin at (emptyAtoms e))

||| Whether a plan already holds an index serving a demand (for storage decisions that compare a reader's seeks).
export
coveredByPlan : IndexPlan -> SeekDemand -> Bool
coveredByPlan plan d = isFound (indexServing plan.indexes (shapeOf d))

||| The keyed reads of every program of an installation (INTERFACES-V1 section 7).
export
demandsOf : Dependencies -> LogicalSet -> Outcome (List SeekDemand)
demandsOf deps set = mapOutcome concat (gatherAll programDemands (logicalPrograms set))
  where
    -- an update, a delete, a put or a first-writer-wins insert finds its target row by the primary key (the DML's
    -- target lookup, or the insert's conflict arbiter): one demand on the key, which the key's own index answers; a plain insert
    -- finds no row (PostgreSQL's unique indexes refuse a duplicate as they insert)
    targetDemands : LogicalProgram -> List SeekDemand
    targetDemands (ReadLogical _) = []
    targetDemands (WriteLogical w) = concatMap (keyProbe w) (writeChanges w)
      where
        keyed : ChangeOp -> Bool
        keyed (InsertOp FirstWriterWins) = True
        keyed (InsertOp RefuseConflict) = False
        keyed PutOp = True
        keyed UpdateOp = True
        keyed DeleteOp = True

        keyProbe : WriteIR -> Change -> List SeekDemand
        keyProbe w c =
          if keyed c.op
            then case relRefKeys c.target of
                   MkNonEmpty pk _ => [MkSeekDemand (relRefName c.target) (sortedSet (map cast (neToList pk))) [] TargetRow
                                                    w.path w.at]
            else []

    programDemands : LogicalProgram -> Outcome (List SeekDemand)
    programDemands p =
      mapOutcome (\ds => concat ds ++ targetDemands p)
                 (gatherAll (\t => demandsOfRel deps (programPath p) (programAt p) t.someRel) (programTerms p))
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The columns a region's read of an atom returns: every column (allColumns), but none for an existence probe of one
-- relation (ReadsAny), which asks only whether a row exists, so its key index alone answers it (indexOnlyCovers).
returned : Reach -> List Bits32 -> List Bits32
returned ReadsAny _ = []
returned _ cs = cs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Distinct, ascending.
sortedBits : List Bits32 -> List Bits32
sortedBits cs = mapKeys (mapFromList (map (\c => (c, ())) cs))

||| A relation's columns at heading positions; a position past its heading is the producer's bug.
export
columnsAt : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> List Bits32 -> Outcome (List (Column s rg))
columnsAt s rg cs = let held = neToList (columns s rg) in gatherAll (at held) cs
  where
    at : List (Column s rg) -> Bits32 -> Outcome (Column s rg)
    at held c = case indexList (cast c) held of
      Found col => Done col
      Missing => Internal (MkIce InAnalysisIndex (PastItsEnd MColumn (SubjectRelation (declName (envOf s) rg))))

-- The relation a table atom reads, and its dependencies: one the catalogue or the dependencies do not hold is the
-- producer's bug.
tableOf : (s : CheckedSchema) -> Dependencies -> QualName -> Outcome (Decl (envOf s) KRelation, RelDeps)
tableOf s deps q = case (relationNamed s q, lookupMap q deps.relations) of
  (Found rg, Found rd) => Done (rg, rd)
  _ => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation q)))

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
||| equality prefix), so it dominates it; the other atoms keep their probes. A walk binding no column asks one only where
||| the read reaches its first rows alone (`ReadsFirst`, a take of an order): the walk reads its limit's rows, the order's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| index serving it; any other walk binding no column asks none: it would
=======
||| index serving it; or its first row in any order (`ReadsAny`, an existence test of one relation and no predicate): it
||| asks the relation's key order, so its key index serves it and the probe stops at its first entry; any other walk
||| binding no column asks none: it would
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| index serving it; or its first row in any order (`ReadsAny`, an existence test of one relation and no predicate): it
||| asks the relation's key order, so its key index serves it and the probe stops at its first entry; any other walk
||| binding no column asks none: it would
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| index serving it; or its first row in any order (`ReadsAny`, an existence test of one relation and no predicate): it
||| asks the relation's key order, so its key index serves it and the probe stops at its first entry; any other walk
||| binding no column asks none: it would
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| add an index beside its keys' for a read of every row.
export
demandsOfRegion : {0 r : Roster} -> {0 q, sub : SomeRel r} -> {0 at : RegionAt q sub} -> (s : CheckedSchema) -> Dependencies -> DeclPath -> JsonPath -> (region : Nat) -> Want WantedKey -> Reach -> Facts {r} q at
               -> Outcome (List (SeekDemand s))
demandsOfRegion s deps origin node region want reach f = mapOutcome concat (gatherAll atomDemands (atomsOf f))
  where
    -- the atom's columns in the wanted order, when its scan alone delivers it
    orderOf : (Bits32 -> Bool) -> AtomAt {r} q at -> List (Bits32, Bool)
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

    atomDemands : AtomAt {r} q at -> Outcome (List (SeekDemand s))
    atomDemands a =
      case (atomOf a).atomSource of
        Table rel => andThen (tableOf s deps rel) (\(rg, rd) => case rd.storage of
            -- an import's seeks are its publisher's, served by the key indexes of the published relation
            PublishedRows => Done []
            OwnTable =>
              let isText : Bits32 -> Bool
                  isText c = elem c rd.noByteBound
                  keyed : List Bits32 -> Bool
                  keyed cs = any (\k => all (\c => elem c cs) (neToList k)) (neToList rd.relKeys)
                  -- what the atom's own bound classes fix, then what each other atom's row fixes besides
                  -- the column a probe binding `seek` ranges over: one an order comparison bounds by a value it has
                  -- (`ranged`), no text of no byte bound, not bound by equality; the wanted order's first column first
                  rangeOf : List Bits32 -> List Bits32 -> RangeAt
                  rangeOf seek ranged =
                    case filter (\c => andB (not (isText c)) (not (elem c seek))) (sortedBits ranged) of
                      [] => Unranged
                      (c :: cs) => case orderOf isText a of
                                     ((o, _) :: _) => RangedAt (if elem o (c :: cs) then o else c)
                                     [] => RangedAt c
                  -- what the atom's own bound classes fix, then what each other atom's row fixes besides
                  alone = sortedBits (fixedColumns f [] a)
                  byOthers = map (\o => (atomPosition o, sortedBits (fixedColumns f (columnClasses f o) a),
                                          rangedColumns f (columnClasses f o) a)) (filter (/= a) (atomsOf f))
                  aloneSeek = filter (not . isText) alone
                  aloneRange = rangeOf aloneSeek (rangedColumns f [] a)
                  probe : ProbeOuter -> List Bits32 -> RangeAt -> (List Bits32, RangeAt, ReadProbe)
                  probe o cs rg = (filter (not . isText) cs, rg, MkReadProbe region (atomPosition a) o (filter isText cs))
                  -- an outer atom's probe, where its row binds more than the atom's own: a column, or a range
                  byOuter : (Bits32, List Bits32, List Bits32) -> List (List Bits32, RangeAt, ReadProbe)
                  byOuter (b, cs, rgd) =
                    let seek = filter (not . isText) cs
                        rg = rangeOf seek rgd in
                    if andB (seek == aloneSeek) (rg == aloneRange) then [] else [probe (BoundByAtom b) cs rg]
                  probes = probe BoundAlone alone aloneRange :: concatMap byOuter byOthers
                  texts = filter isText (alone ++ concatMap (\(_, cs, _) => cs) byOthers)
                  -- the wanted order, asked of the atom's own probe alone: a probe bound by another atom's row is a nested
                  -- loop's inner side, whose order no plan delivers
                  orderFor : ProbeOuter -> List (Bits32, Bool)
                  orderFor BoundAlone = case (aloneSeek, reach) of
                    ([], ReadsAll) => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
                    -- an existence probe binding nothing walks the key index, stopping at its first entry
                    ([], ReadsAny) => map (\c => (c, False)) (neToList rd.relKeys.neHead)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                    -- an existence probe binding nothing walks the key index, stopping at its first entry
                    ([], ReadsAny) => map (\c => (c, False)) (neToList rd.relKeys.neHead)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                    -- an existence probe binding nothing walks the key index, stopping at its first entry
                    ([], ReadsAny) => map (\c => (c, False)) (neToList rd.relKeys.neHead)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    _ => orderOf isText a
                  orderFor (BoundByAtom _) = []
                  rangeAt : RangeAt -> Outcome (SeekRange s rg)
                  rangeAt Unranged = Done NoRange
                  rangeAt (RangedAt c) = andThen (columnsAt s rg [c]) (\cs => case cs of
                    [col] => Done (RangeOn col)
                    _ => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel))))
                  demandOf : (List Bits32, RangeAt, ReadProbe) -> Outcome (SeekDemand s)
                  demandOf (cs, rgc, p) = andThen (columnsAt s rg cs) (\eqs => andThen (rangeAt rgc) (\ranged => mapOutcome (\ord =>
                                       MkSeekDemand rg eqs ranged ord
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                                         (ReadsColumns p (allColumns (atomOf a))) origin node)
=======
                                         (ReadsColumns p (returned reach (allColumns (atomOf a)))) origin node)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                                         (ReadsColumns p (returned reach (allColumns (atomOf a)))) origin node)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                                         (ReadsColumns p (returned reach (allColumns (atomOf a)))) origin node)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                       (mapOutcome (\cols => zip cols (map snd (orderFor p.outer))) (columnsAt s rg (map fst (orderFor p.outer))))))
               in if not (isNil texts) && not (any (\(cs, _, _) => keyed cs) probes)
                    then andThen (columnsAt s rg (sortedBits texts)) (\named =>
                           case map (\c => MkRefusal (InDescription node) (UndigestedText rel (columnText s c))) named of
                             [] => Done []
                             (x :: xs) => Refused (MkNonEmpty x xs))
                    else gatherAll demandOf probes)
        _ => Done []

||| The table atoms of a region that no keyed probe reaches, each its position and relation: the atoms a plan of the
||| region must read whole. A region's rows are reached from its seeds, the atoms whose rows are bounded without a
||| table walked (a relation parameter's, a VALUES list's, a let binding's, a call's) and the tables whose own probe
||| binds a column, then by every probe that binds a column of an atom from a reached atom's row (the planner's
||| accesses are exactly these probes, demandsOfRegion's). A text of no byte bound binds no seek column (it filters
||| after one), so it reaches nothing. Of the atoms left, a plan must walk one whose rows no other's are included in
||| (an inclusion b ⊆ a over a key of `b`, which the join equates, makes `b` the smaller walk and `a` its probe), the first such in region order: it
||| is named, taken as reached and the rest closed again, so a join of two unbound tables names one alone, the smaller
||| side where the schema's inclusions order them.
export
wholeReads : {0 r : Roster} -> {0 q, sub : SomeRel r} -> {0 at : RegionAt q sub} -> Dependencies -> Facts {r} q at -> List (Bits32, QualName)
wholeReads deps f = go (length (atomsOf f)) (close (length (atomsOf f)) (filter (bindsFrom []) (atomsOf f)))
  where
    -- whether the region's bound classes and `given` fix a seek column of the atom (every atom but a table: its rows
    -- are bounded by its input)
    bindsFrom : List (ClassAt {r} q at) -> AtomAt q at -> Bool
    bindsFrom given a = case (atomOf a).atomSource of
      Table rel => case lookupMap rel deps.relations of
        Found rd => let fixed = fixedColumns f given a in case rd.storage of
          OwnTable => any (\c => not (elem c rd.noByteBound)) fixed
          -- another installation's rows, read through its barrier view by its publisher's key indexes alone (it asks no
          -- seek demand here): bound where a prefix of a declared key is fixed, a range of the publisher's key index
          PublishedRows => any (\k => elem k.neHead fixed) (neToList rd.relKeys)
        Missing => False
      _ => True

    -- the reached atoms closed under probes from a reached atom's row, one round per atom at most
    close : Nat -> List (AtomAt {r} q at) -> List (AtomAt q at)
    close Z reached = reached
    close (S k) reached =
      case filter (\a => andB (not (elem a reached)) (any (\b => bindsFrom (columnClasses f b) a) reached)) (atomsOf f) of
        [] => reached
        more => close k (reached ++ more)

    -- the class of column `c` of atom `a`
    classAt : AtomAt {r} q at -> Bits32 -> Lookup (ClassAt {r} q at)
    classAt a c = indexList (cast c) (columnClasses f a)

    -- whether `b`'s rows map one to one into `a`'s: a declared inclusion b(cs) ⊆ a(ps) whose child columns cover a key
    -- of `b` (so no two rows of `b` share an image) and every pair of which the region equates (so the join pairs each
    -- row of `b` with its image), `b`'s row probing `a`: `b` has at most `a`'s rows
    includedIn : AtomAt {r} q at -> AtomAt {r} q at -> Bool
    includedIn b a = case ((atomOf b).atomSource, (atomOf a).atomSource) of
      (Table rb, Table ra) => case lookupMap rb deps.relations of
        Found rd =>
          andB (bindsFrom (columnClasses f b) a)
               (any (\inc => andB (inc.incDep.from == rb) (andB (inc.incDep.to == ra)
                       (andB (any (\k => all (\c => elem c (fromCols inc.incDep)) (neToList k)) (neToList rd.relKeys))
                             (all (\(cb, ca) => case (classAt b cb, classAt a ca) of
                                                  (Found x, Found y) => x == y
                                                  _ => False) (neToList inc.incDep.pairs))))) deps.inclusions)
        Missing => False
      _ => False

    -- the walk the plan must make among the unreached atoms: one no other unreached atom's rows are included in (its
    -- rows a subset of that atom's, by an inclusion the join states), so the whole read is the smallest the schema's
    -- inclusions allow and the larger side a probe; the first in region order where every one is (a cycle of
    -- inclusions, equal sets)
    walked : List (AtomAt {r} q at) -> Lookup (AtomAt {r} q at)
    walked [] = Missing
    walked un@(first :: _) = case filter (\a => not (any (\b => andB (not (b == a)) (includedIn b a)) un)) un of
      (a :: _) => Found a
      [] => Found first

    go : Nat -> List (AtomAt {r} q at) -> List (Bits32, QualName)
    go Z _ = []
    go (S k) reached = case walked (filter (\a => not (elem a reached)) (atomsOf f)) of
      Missing => []
      Found a =>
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
walks : {0 r : Roster} -> (s : CheckedSchema) -> Dependencies -> DeclPath -> JsonPath -> Nat -> List (RegionAtom r) -> Outcome (List (SeekDemand s))
walks s deps origin at region atoms = mapOutcome concat (gatherAll walk (numbered atoms))
  where
    walk : (Nat, (RegionAtom r)) -> Outcome (List (SeekDemand s))
    walk (i, atom) = case atom.atomSource of
      Table q => mapOutcome (\(rg, _) => [MkSeekDemand rg [] NoRange [] (ReadsColumns (MkReadProbe region (cast i) BoundAlone []) (allColumns atom)) origin at])
                            (tableOf s deps q)
      _ => Done []

||| A term's keyed reads and the relations it reads whole: each a table of a region that no keyed probe reaches
||| (wholeReads) or one a demand binding no equality column in no order seeks; the one pass from which a program's
||| demands and its scans' uses are both read.
public export
record TermReads (s : CheckedSchema) where
  constructor MkTermReads
  demands : List (SeekDemand s)
  wholes : List QualName

||| The keyed reads of every region of a program's term, each probe stating its region by its position in
||| Analysis.Closure.decompose's list, and the relations the term reads whole. A region proved empty still runs, each of
||| its tables walked (no column bound) and read whole by none; a region the closure refuses (a view naming no slot of
||| its own, never one Logical.Rel builds) is an internal error: dropping its reads would leave them without an index. A
||| region one of whose tables no keyed probe reaches (wholeReads) reads it whole, which only a program declaring that
||| scan may do (`scans`, its description's): any other is refused UndeclaredScan at the read's node, naming the program
||| and the relation.
export
termReads : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> (s : CheckedSchema) -> Dependencies -> DeclaredScans -> DeclPath -> JsonPath -> Rel {r} renv cenv h -> Outcome (TermReads s)
termReads s deps scans origin at rg =
  andThen (decompose rg) (\rs => mapOutcome merged (gatherAll entryReads (numbered rs.regions)))
  where
    undeclared : QualName -> Bool
    undeclared rel = case scanDecision scans rel of
      Declared _ => False
      Undeclared => True

    -- a region whose read reaches its first rows alone, walked by an index its demands ask in its wanted order, reads
    -- its limit's rows, never its relation whole; one whose order no index serves (no ordered demand) still does
    walksInOrder : Reach -> List (SeekDemand s) -> Bool
    walksInOrder ReadsFirst ds = any (\d => not (isNil d.orderCols)) ds
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    walksInOrder ReadsAny ds = any (\d => not (isNil d.orderCols)) ds
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    walksInOrder ReadsAny ds = any (\d => not (isNil d.orderCols)) ds
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    walksInOrder ReadsAny ds = any (\d => not (isNil d.orderCols)) ds
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    walksInOrder ReadsAll _ = False

    -- the relations of the demands binding no equality column in no order: each seeks its relation under its declared
    -- scan alone (Plan.Rel restrictionsOf), so it is a read a declaration pays for, as each of wholeReads' relations is
    unbound : List (SeekDemand s) -> List QualName
    unbound ds = nub (map (\d => declName (envOf s) d.demandRel) (filter (\d => isNil d.eqCols && isNil d.orderCols) ds))

    merged : List (TermReads s) -> TermReads s
    merged ts = MkTermReads (concatMap (.demands) ts) (concatMap (.wholes) ts)

    entryReads : (Nat, RegionEntry (whole rg)) -> Outcome (TermReads s)
    entryReads (k, e) = case e.closure of
      Consistent f => andThen (demandsOfRegion s deps origin at k e.want e.reach f) $ \ds =>
        let ws = nub (map snd (if walksInOrder e.reach ds then [] else wholeReads deps f)) in
        case filter undeclared ws of
          [] => Done (MkTermReads ds (nub (ws ++ unbound ds)))
          (w :: ws') => Refused (neMap (\rel => MkRefusal (InDescription at) (UndeclaredScan origin.declName rel)) (MkNonEmpty w ws'))
      EmptyRegion e => mapOutcome (\ds => MkTermReads ds (unbound ds)) (walks s deps origin at k (emptyAtoms e))

||| A program's term's keyed reads (termReads), its whole reads each declared.
export
demandsOfRel : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> (s : CheckedSchema) -> Dependencies -> DeclaredScans -> DeclPath -> JsonPath -> Rel {r} renv cenv h -> Outcome (List (SeekDemand s))
demandsOfRel s deps scans origin at rg = mapOutcome (.demands) (termReads s deps scans origin at rg)

||| A region's probes of one atom and their planned seeks, in the demands' order: each demand whose probe is the
||| region's of that atom, with its probe and its seek. The planner takes an atom's accesses from these alone.
export
probesOf : (ds : List (SeekDemand s)) -> Seeks plan ds -> (region : Nat) -> (atom : Bits32)
        -> List (d : SeekDemand s ** (ReadProbe, PlannedSeek plan d))
probesOf [] [] _ _ = []
probesOf (d :: ds) (sk :: ss) region atom =
  let rest = probesOf ds ss region atom in
  case d.fetch of
    ReadsColumns p _ => if andB (p.region == region) (p.atom == atom) then (d ** (p, sk)) :: rest else rest
    TargetRow => rest

||| Whether a plan already holds an index serving a demand (for storage decisions that compare a reader's seeks).
export
coveredByPlan : IndexPlan s -> SeekDemand s -> Bool
coveredByPlan plan d = served plan.indexes (shapeOf d)

||| A write's own reads of its target rows: an update, a delete, a put or a first-writer-wins insert finds its target
||| row by the primary key (the DML's target lookup, or the insert's conflict arbiter), one demand on the key, which the
||| key's own index answers; a plain insert finds no row (PostgreSQL's unique indexes refuse a duplicate as they
||| insert). Its other reads are its terms' (demandsOfRel).
export
writeDemands : {0 r : Roster} -> (s : CheckedSchema) -> (WriteIR r) -> Outcome (List (SeekDemand s))
writeDemands s w = mapOutcome concat (gatherAll keyProbe (writeChanges w))
  where
    keyed : ChangeOp -> Bool
    keyed (InsertOp FirstWriterWins) = True
    keyed (InsertOp RefuseConflict) = False
    keyed PutOp = True
    keyed UpdateOp = True
    keyed DeleteOp = True
    keyed DeleteUnderOp = True

    keyProbe : (Change r ls) -> Outcome (List (SeekDemand s))
    keyProbe c =
      if keyed c.op
        then case relRefKeys c.target of
               -- a delete under a key seeks the target's key by its lead alone (the input row's columns)
               MkNonEmpty pk _ =>
                 let q = relRefName c.target in
                 case relationNamed s q of
                   Missing => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation q)))
                   Found rg => mapOutcome (\eqs => [MkSeekDemand rg eqs NoRange [] TargetRow w.path w.at])
                                (columnsAt s rg (sortedBits (map cast (seekOf c.op (neToList pk)))))
        else Done []
      where
        seekOf : ChangeOp -> List Nat -> List Nat
        seekOf DeleteUnderOp pk = take (length (attributes c.inputHeading)) pk
        seekOf _ pk = pk

||| A program's declared scans, each paid by one of its terms: one of the relations it covers (itself, or one its
||| definition reads) read whole (`used`, the terms' termReads wholes). A declaration none of whose relations a term reads
||| whole states a cost no statement pays, dead configuration as a policy no login holds is (DeadPolicy), and is refused
||| UnusedScan at the program's node, naming the program and the relation it names.
export
scansUsed : DeclPath -> JsonPath -> DeclaredScans -> List QualName -> Outcome ()
scansUsed origin at scans used = case filter (\d => not (any (\q => elem q used) d.covers)) (scanDeclarations scans) of
  [] => Done ()
  (u :: us) => Refused (neMap (\d => MkRefusal (InDescription at) (UnusedScan origin.declName d.named)) (MkNonEmpty u us))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
