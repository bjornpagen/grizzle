||| Index planning: every keyed read gets a covering index, by construction.
|||
||| Every read of a table is a `SeekDemand` (the planner has no sequential scan): one relation probed with the columns
||| `eqCols` bound by equality (none: a full walk of an index), then walked in the
||| order `orderCols` (a range column, then order columns). An index serves it when its first |eqCols| columns are exactly
||| `eqCols` and the next ones match `orderCols` forward or backward (`ExactPrefix`), or when it is a key's index whose
||| columns all lie in `eqCols` (`KeyPrefix`: at most one row, the other equalities filter it).
|||
||| `planIndexes` returns, for its demands in order, one `PlannedSeek` each, and a `PlannedSeek` exists only through the
||| private `Covered`, so a plan node (which demands one per index scan) cannot express a keyed read without a covering
||| index. No failure arm exists: every demand is covered.
|||
||| The indexes chosen are the fewest that serve every demand. Every key's index exists (its PRIMARY KEY or UNIQUE
||| constraint), and a demand one of them serves costs nothing. Among unserved shapes, any shape strictly subsumed by
||| another (every index serving the stronger shape necessarily serves the weaker one) is dropped first; on the
||| remaining maximal shapes, two shapes one index can serve have nested equality sets and comparable tails, so the
||| indexes needed are the chains of the transitive order "one index serves both, the second extending the first";
||| the fewest chains covering the maximal shapes are a minimum path cover of that order's graph, |shapes| minus a
||| maximum bipartite matching (Dilworth; Fulkerson 1956), found by augmenting paths (Kuhn): O(V * E) for V shapes of
||| one relation and E compatible pairs. Each chain's index lists its first shape's equality columns, then each next
||| shape's new ones (preserving the previous shape's order columns and relative directions first, flipping the next
||| shape's tail when it aligns backward), then the last shape's aligned order columns.
module Grizzle.Analysis.Index

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Decidable.Equality
import Grizzle.Desc.Ast as Desc
import Grizzle.Check.Schema
import Grizzle.Check.Schema.KeySize
import Grizzle.Schema.Env
import Grizzle.Logical.Rel
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Logical.Scan
import Grizzle.Logical.Expr
import Grizzle.Logical.Tuple
import Grizzle.Check.Catalogue
import Grizzle.Scalar.Registry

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

||| The column a seek ranges over right after its equality prefix (an order comparison bounding it by a value available
||| before the seek: a parameter's, a constant's, an outer row's or the probe's outer atom's), or none.
public export
data SeekRange : (0 s : CheckedSchema) -> (0 rg : Decl (envOf s) KRelation) -> Type where
  NoRange : SeekRange s rg
  RangeOn : Column s rg -> SeekRange s rg

||| A literal bound of a column of relation `rg`: the column, compared by `boundOp` with a literal at its type
||| (`boundLiteral`, at the column's type: the comparison is at one type; `boundCanonical` when its type's equality is the
||| literal's, Logical.Expr.litIdentity), as a statement's text states it, so PostgreSQL's own predicate test sees it in
||| a generic plan. A seek's literal bounds decide which partial indexes serve it; a partial index's selection is a
||| conjunction of them.
public export
record LiteralBound (0 s : CheckedSchema) (0 rg : Decl (envOf s) KRelation) where
  constructor MkLiteralBound
  boundCol : Column s rg
  boundOp : CmpOp
  boundCanonical : Bool
  boundLiteral : Literal

-- A comparison's place among the six, for equality and order.
opRank : CmpOp -> Nat
opRank CmpEq = 0
opRank CmpNe = 1
opRank CmpLt = 2
opRank CmpLe = 3
opRank CmpGt = 4
opRank CmpGe = 5

-- A literal bound as an ordered key: its column's position, its comparison's place and its constant.
boundKey : LiteralBound s rg -> (Nat, Nat, Bool, Literal)
boundKey b = (columnPos b.boundCol, opRank b.boundOp, b.boundCanonical, b.boundLiteral)

export
Eq (LiteralBound s rg) where
  a == b = boundKey a == boundKey b

-- Whether `v op k` holds, decided at compile time from the two literals alone: equality and inequality of two
-- canonical constants of one type (equal exactly when their literals are), and the order of two integers. Anything
-- else is not decided, so it implies nothing.
holdsBetween : CmpOp -> LiteralBound s rg -> LiteralBound s rg -> Bool
holdsBetween op v k = andB (andB v.boundCanonical k.boundCanonical) (decided op v.boundLiteral k.boundLiteral)
  where
    ordered : CmpOp -> Ordering -> Bool
    ordered CmpLt o = o == LT
    ordered CmpLe o = o /= GT
    ordered CmpGt o = o == GT
    ordered CmpGe o = o /= LT
    ordered CmpEq o = o == EQ
    ordered CmpNe o = o /= EQ

    decided : CmpOp -> Literal -> Literal -> Bool
    decided CmpEq x y = x == y
    decided CmpNe x y = not (x == y)
    decided o (LitInteger x) (LitInteger y) = ordered o (compare x y)
    decided _ _ _ = False

||| Whether a seek's literal bounds imply a conjunct of a partial index's selection, structurally: the seek states the
||| conjunct itself (its column, comparison and literal), or binds its column to a literal `c` by equality and `c op k`
||| holds (holdsBetween). A column bound by a parameter implies nothing: a generic plan's predicate test sees only the
||| statement's literals.
export
impliesBound : List (LiteralBound s rg) -> LiteralBound s rg -> Bool
impliesBound bs k =
  any (== k) bs || any (\b => andB (b.boundCol == k.boundCol) (andB (opRank b.boundOp == 0) (holdsBetween k.boundOp b k))) bs

-- A probe's ranged column by its heading position, before it is a column of its relation.
data RangeAt = Unranged | RangedAt Bits32

Eq RangeAt where
  Unranged == Unranged = True
  RangedAt a == RangedAt b = a == b
  _ == _ = False

||| Whether a seek probes a B-tree index (equality/range/order) or a GIN index (`Contains` via `pg_trgm` or
||| `WebsearchMatches` / `PlainMatches` via built-in `tsvector_ops`). A `GinSeek` carries its lead `GinKind` and any
||| companion `(column, GinKind)` entries of the same disjunction, so `planIndexes` creates a GIN index for every arm
||| in the disjunction and `Plan.Catalogue` retains them together.
public export
data SeekKind : (0 s : CheckedSchema) -> (0 rg : Decl (envOf s) KRelation) -> Type where
  BtreeSeek : SeekKind s rg
  GinSeek : (ginKind : GinKind) -> (companions : List (Column s rg, GinKind)) -> SeekKind s rg
  SumFieldSeek : (tag : Desc.Name) -> (field : Desc.Name) -> SeekKind s rg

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
  fetch : Fetch
  origin : DeclPath
  originAt : JsonPath
  ||| Its literal bounds: what the statement's text states of the relation's columns before the seek reads them.
  literals : List (LiteralBound s demandRel)
  ||| Whether this demand seeks a B-tree index or a GIN index.
  seekKind : SeekKind s demandRel

||| Why an index of the relation `r` exists: its primary key, a UNIQUE beside it (the catalogue's entry, which names
||| its constraint), or the demands it serves.
public export
data IndexKind : (0 s : CheckedSchema) -> (0 rg : Decl (envOf s) KRelation) -> Type where
  PrimaryKeyIndex : IndexKind s rg
  UniqueKeyIndex : UniqueEntry (Column s rg) (Decl (envOf s) KConstraint) -> IndexKind s rg
  ||| A planned index, `descending` its columns stored in descending order (an order mixing directions read as one
  ||| walk; every other column ascending).
  PlannedIndex : (origins : List DeclPath) -> (descending : List (Column s rg)) -> IndexKind s rg
  ||| A key over the relation's selected rows (Check.Catalogue's PartialKeyOf): a partial unique index, named as its
  ||| constraint, whose selection is a conjunction of literal bounds; it serves a seek whose own literal bounds imply
  ||| every conjunct (impliesBound).
  PartialKeyIndex : (key : Decl (envOf s) KConstraint) -> (selection : NonEmpty (LiteralBound s rg)) -> IndexKind s rg
  ||| A partial unique key over a single sum-arm field whose selection is solely `ESumTag(col) = tag`: created by
  ||| `Ddl.Objects.partialKeyIndexes`, serves `SumFieldSeek tag field` on `col` as `KeyPrefix`.
  PartialSumKeyIndex : (key : Decl (envOf s) KConstraint) -> (tag : Desc.Name) -> (field : Desc.Name) -> IndexKind s rg
  ||| A GIN index (`GinTrigram`: `pg_trgm` `gin_trgm_ops`; `GinSearch`: built-in `tsvector` GIN) with `fastupdate = off`.
  GinIndexKind : (ginKind : GinKind) -> (origins : List DeclPath) -> IndexKind s rg
  ||| A partial B-tree expression index on one sum-arm field: `ON tbl ((((col).slot).field)) WHERE ((col).tag = tagCode)`.
  SumFieldIndexKind : (tag : Desc.Name) -> (field : Desc.Name) -> (origins : List DeclPath) -> IndexKind s rg

||| An index of the checked catalogue `s`: its relation, its key columns in order (that relation's own), and why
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
  PartialKeyIndex k a == PartialKeyIndex l b = case decEq k l of
    Yes _ => neToList a == neToList b
    No _ => False
  PartialSumKeyIndex k ta fa == PartialSumKeyIndex l tb fb = case decEq k l of
    Yes _ => andB (ta == tb) (fa == fb)
    No _ => False
  GinIndexKind ka a == GinIndexKind kb b = andB (ka == kb) (a == b)
  SumFieldIndexKind ta fa oa == SumFieldIndexKind tb fb ob = andB (ta == tb) (andB (fa == fb) (oa == ob))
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
  PartialKeyIndex _ _ => True
  PartialSumKeyIndex _ _ _ => True
  PlannedIndex _ _ => False
  GinIndexKind _ _ => False
  SumFieldIndexKind _ _ _ => False

||| The columns an index stores descending: none of a key's index.
export
descendingOf : (ix : Index s) -> List (Column s ix.indexRel)
descendingOf ix = case ix.indexKind of
  PlannedIndex _ ds => ds
  _ => []

-- An index's columns, each with whether it is stored descending.
indexPairs : (ix : Index s) -> List (Column s ix.indexRel, Bool)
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

||| One planned seek per demand, in the demands' order, or none for a candidate probe the plan lost: a probe of a region's
||| atom (demandsOfRegion asks every probe an atom could make) that no statement planned against the plan before this
||| one chose, so no index serves it (prunedPlan) and it is no access (probesOf skips it).
public export
data Seeks : IndexPlan s -> List (SeekDemand s) -> Type where
  Nil : Seeks plan []
  (::) : PlannedSeek plan d -> Seeks plan ds -> Seeks plan (d :: ds)
  Lost : Seeks plan ds -> Seeks plan (d :: ds)

||| The seeks of two demand lists planned as one: each list's own, in order.
export
splitSeeks : {xs : List (SeekDemand s)} -> Seeks plan (xs ++ ys) -> (Seeks plan xs, Seeks plan ys)
splitSeeks {xs = []} ss = ([], ss)
splitSeeks {xs = _ :: _} (sk :: ss) = let (a, b) = splitSeeks ss in (sk :: a, b)
splitSeeks {xs = _ :: _} (Lost ss) = let (a, b) = splitSeeks ss in (Lost a, b)

||| The indexes and every demand's seek.
public export
record Planned (0 s : CheckedSchema) (ds : List (SeekDemand s)) where
  constructor MkPlanned
  plan : IndexPlan s
  seeks : Seeks plan ds

-- ---------------------------------------------------------------------------------------------------------------
-- Shapes: demands without their origins, normalized

data SeekTag : Type where
  TagBtree : SeekTag
  TagGin : GinKind -> SeekTag
  TagSumField : Desc.Name -> Desc.Name -> SeekTag

-- A demand's shape on its relation `r`: its equality columns as a set (ascending by position), then its order columns
-- past them, distinct, in order, each with whether it runs against the first order column's direction.
record ShapeOn (0 s : CheckedSchema) (0 rg : Decl (envOf s) KRelation) where
  constructor MkShapeOn
  shapeEq : List (Column s rg)
  shapeTail : List (Column s rg, Bool)
  ||| Its literal bounds, distinct, ordered: which partial indexes serve it.
  shapeBounds : List (LiteralBound s rg)
  ||| Whether this shape seeks a B-tree index, a GIN index, or a partial sum-arm field expression index.
  shapeTag : SeekTag

positions : List (Column s rg) -> List Nat
positions = map columnPos

seekTagKey : SeekTag -> (Nat, String, String)
seekTagKey TagBtree = (0, "", "")
seekTagKey (TagGin GinTrigram) = (1, "", "")
seekTagKey (TagGin GinSearch) = (2, "", "")
seekTagKey (TagSumField tg fl) = (3, tg.text, fl.text)

compareShape : ShapeOn s rg -> ShapeOn s rg -> Ordering
compareShape a b = compare (seekTagKey a.shapeTag, positions a.shapeEq, tail a, map boundKey a.shapeBounds) (seekTagKey b.shapeTag, positions b.shapeEq, tail b, map boundKey b.shapeBounds)
  where
    tail : ShapeOn s rg -> List (Nat, Bool)
    tail sh = map (\(c, d) => (columnPos c, d)) sh.shapeTail

Eq (ShapeOn s rg) where
  x == y = compareShape x y == EQ

Ord (ShapeOn s rg) where
  compare = compareShape

-- Distinct, ordered by column, comparison and constant.
sortedBounds : List (LiteralBound s rg) -> List (LiteralBound s rg)
sortedBounds bs = map snd (mapToList (mapFromList (map (\b => (boundKey b, b)) bs)))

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

seekTagOf : SeekDemand s -> SeekTag
seekTagOf d = case d.seekKind of
  BtreeSeek => TagBtree
  GinSeek gk _ => TagGin gk
  SumFieldSeek tg fl => TagSumField tg fl

isGinDemand : SeekDemand s -> Bool
isGinDemand d = case d.seekKind of
  GinSeek _ _ => True
  _ => False

isSumFieldDemand : SeekDemand s -> Bool
isSumFieldDemand d = case d.seekKind of
  SumFieldSeek _ _ => True
  _ => False

isSpecialDemand : SeekDemand s -> Bool
isSpecialDemand d = case d.seekKind of
  BtreeSeek => False
  _ => True

-- Flip every column direction in an order tail (a backward B-tree scan delivers the flipped directions).
flipTail : List (Column s rg, Bool) -> List (Column s rg, Bool)
flipTail = map (\(c, d) => (c, not d))

-- Canonicalize an order tail so its leading column (if any) runs ascending (False): a B-tree index can be scanned
-- forward or backward, so flipping every direction in the tail states the same order requirement.
canonicalTail : List (Column s rg, Bool) -> List (Column s rg, Bool)
canonicalTail [] = []
canonicalTail ts@((_, False) :: _) = ts
canonicalTail ts@((_, True) :: _) = flipTail ts

-- Whether `sub` matches a prefix of `full` in either forward or backward B-tree scan direction.
tailMatchesPrefix : List (Column s rg, Bool) -> List (Column s rg, Bool) -> Bool
tailMatchesPrefix sub full = isPrefixOf sub full || isPrefixOf (flipTail sub) full

-- Align `tail` so `q` is its forward prefix (using `flipTail` when `q` matches `tail` backward).
alignTail : List (Column s rg, Bool) -> List (Column s rg, Bool) -> List (Column s rg, Bool)
alignTail q tail = if isPrefixOf q tail then tail else flipTail tail

shapeOf : (d : SeekDemand s) -> ShapeOn s d.demandRel
shapeOf d = let e = sortedSet d.eqCols in MkShapeOn e (canonicalTail (orderedDistinct e (rangeFirst d.range d.orderCols))) (sortedBounds d.literals) (seekTagOf d)
  where
    -- a ranged column leads the tail; an order the range starts is kept after it, any other the range breaks
    rangeFirst : SeekRange s rg -> List (Column s rg, Bool) -> List (Column s rg, Bool)
    rangeFirst NoRange os = os
    rangeFirst (RangeOn c) ((o, dir0) :: os) = if o == c then canonicalTail ((o, dir0) :: os) else [(c, False)]
    rangeFirst (RangeOn c) [] = [(c, False)]

-- ---------------------------------------------------------------------------------------------------------------
-- Serving

||| How an index of `r` serves a shape of `r`, with the number of leading columns the equality binds.
servesOn : NonEmpty (Column s rg) -> List (Column s rg, Bool) -> (key : Bool) -> ShapeOn s rg -> Lookup (Serving, Nat)
servesOn cols pairs key sh =
  let k = length sh.shapeEq
      cs = neToList cols
      exact = sortedSet (take k cs) == sh.shapeEq
                && length (take k cs) == k
                && tailMatchesPrefix sh.shapeTail (drop k pairs)
   in if exact
        then Found (ExactPrefix, k)
        else if key && all (\c => elem c sh.shapeEq) cs
               then Found (KeyPrefix, length cs)
               else Missing

-- How an index of the shape's relation serves the shape.
servesIndex : (ix : Index s) -> ix.indexRel = rg -> ShapeOn s rg -> Lookup (Serving, Nat)
servesIndex ix@(MkIndex q cols kind) Refl sh = let pairs = indexPairs ix in case (kind, sh.shapeTag) of
  (GinIndexKind gk _, TagGin sk) =>
    if gk == sk then (case (cols, sh.shapeEq) of
      (MkNonEmpty c [], [c']) => if c == c' then Found (ExactPrefix, 1) else Missing
      _ => Missing)
    else Missing
  (PartialSumKeyIndex _ tg fl, TagSumField stg sfl) =>
    if andB (tg == stg) (fl == sfl) then (case (cols, sh.shapeEq) of
      (MkNonEmpty c [], [c']) => if c == c' then Found (KeyPrefix, 1) else Missing
      _ => Missing)
    else Missing
  (SumFieldIndexKind tg fl _, TagSumField stg sfl) =>
    if andB (tg == stg) (fl == sfl) then (case (cols, sh.shapeEq) of
      (MkNonEmpty c [], [c']) => if c == c' then Found (ExactPrefix, 1) else Missing
      _ => Missing)
    else Missing
  (GinIndexKind _ _, _) => Missing
  (PartialSumKeyIndex _ _ _, _) => Missing
  (SumFieldIndexKind _ _ _, _) => Missing
  (_, TagGin _) => Missing
  (_, TagSumField _ _) => Missing
  (PartialKeyIndex _ sel, TagBtree) =>
    -- its selection implied by the seek's literal bounds, it serves the seek as its key does, the columns its selection
    -- binds by equality that the index itself does not hold left out of the seek's equality prefix (its rows all agree there)
    if all (impliesBound sh.shapeBounds) (neToList sel)
      then let cs = neToList cols
               fixed = filter (\c => not (elem c cs)) (map (.boundCol) (filter (\b => opRank b.boundOp == 0) (neToList sel))) in
           servesOn cols pairs True ({ shapeEq $= filter (\c => not (elem c fixed)) } sh)
      else Missing
  (_, TagBtree) => servesOn cols pairs (isKeyIndex ix) sh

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

-- ---------------------------------------------------------------------------------------------------------------
-- Chains

||| Whether every B-tree index serving `strong` via `ExactPrefix` necessarily also serves `weak` via `ExactPrefix`:
||| `strong.shapeEq ⊆ weak.shapeEq`, the extra equality columns `weak.shapeEq \ strong.shapeEq` form the exact leading
||| prefix of `strong.shapeTail`, and `weak.shapeTail` matches a prefix of the remaining tail of `strong.shapeTail`
||| (forward or backward).
subsumes : ShapeOn s rg -> ShapeOn s rg -> Bool
subsumes strong weak =
  let e1 = strong.shapeEq
      e2 = weak.shapeEq
   in if not (all (\c => elem c e2) e1) then False
        else
          let diff = filter (\c => not (elem c e1)) e2
              d = length diff
              p = take d strong.shapeTail
              q = drop d strong.shapeTail
           in length p == d && sortedSet (map fst p) == sortedSet diff && tailMatchesPrefix weak.shapeTail q

||| Whether one index can serve `lo` and then `hi`, `hi` extending `lo` (see the module header). On maximal
||| (non-subsumed) shapes, `extends` is a strict partial order and `extends lo hi || extends hi lo` holds iff a single
||| B-tree index can serve both `lo` and `hi` via `ExactPrefix`.
extends : ShapeOn s rg -> ShapeOn s rg -> Bool
extends lo hi =
  let e1 = lo.shapeEq
      e2 = hi.shapeEq
   in if not (all (\c => elem c e2) e1) then False
        else if e1 == e2 then tailMatchesPrefix lo.shapeTail hi.shapeTail && lo.shapeTail /= hi.shapeTail
          else
            let block = filter (\c => not (elem c e1)) e2
                p = takeWhile (\c => elem (fst c) block) lo.shapeTail
                q = drop (length p) lo.shapeTail
             in isNil q || (sortedSet (map fst p) == sortedSet block && length p == length block && tailMatchesPrefix q hi.shapeTail)

-- Columns stored ascending.
ascending : List (Column s rg) -> List (Column s rg, Bool)
ascending = map (\c => (c, False))

-- Proof-gated builder for a planned secondary B-tree index: a `PlannedIndex` is minted only with a proof that its
-- columns fit within PostgreSQL's B-tree limits (`pgBtreeMaxItemBytes` = 2,704 bytes and `pgIndexMaxKeys` = 32),
-- making any wider secondary B-tree index unrepresentable in `planIndexes`.
mkPlannedIndex : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> (cols : NonEmpty (Column s rg))
              -> List DeclPath -> List (Column s rg)
              -> (0 fits : columnsFitBtree s (neToList cols) = True) -> Index s
mkPlannedIndex _ rg cols origins desc _ = MkIndex rg cols (PlannedIndex origins desc)

-- A planned index of `r` over its columns, each with whether it is stored descending: none for no column (a full
-- walk, which its relation's primary key's index serves) or for columns exceeding PostgreSQL's B-tree limits.
plannedIndex : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> List DeclPath -> List (Column s rg, Bool) -> Lookup (Index s)
plannedIndex s rg origins cols = case neFromList (map fst cols) of
  HasElements ne => case decEq (columnsFitBtree s (neToList ne)) True of
    Yes prf => Found (mkPlannedIndex s rg ne origins (map fst (filter snd cols)) prf)
    No _ => Missing
  EmptyList => Missing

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
chains : List (ShapeOn s rg) -> List (List (ShapeOn s rg))
chains shapes =
  let ixd = zip (natsUpTo (length shapes)) shapes
      adj = mapFromList (map (\(i, a) => (i, map fst (filter (\(j, t) => i < j && extends a t) ixd))) ixd)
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

    follow : TotalMap Nat (ShapeOn s rg) -> TotalMap Nat Nat -> Nat -> Nat -> List (ShapeOn s rg)
    follow _ _ Z _ = []
    follow byIx next (S k) i =
      case lookupMap i byIx of
        Missing => []
        Found sh => sh :: (case lookupMap i next of
                           Found j => follow byIx next k j
                           Missing => [])

-- ---------------------------------------------------------------------------------------------------------------
-- Planning

-- Whether a literal's type compares it by its value (Logical.Expr.litIdentity): its literal is then its value's one
-- spelling, so two literals agree exactly when their values do.
canonicalAt : ScalarTy r -> Literal -> Bool
canonicalAt t v = case litIdentity t v of
  ValueClass => True
  SpellingOnly => False

||| A partial key's selection as a conjunction of literal bounds: each conjunct a comparison of one of the relation's
||| columns with a literal (`=`, `<>`, `<`, `<=`, `>`, `>=`, Logical.Rel.literalComparisonRead), or a boolean column
||| alone (`= true`). A selection with any other conjunct (a disjunction, a negation, a function of a column, a
||| comparison of two columns) is none: its index serves no seek, since deciding it would need a prover.
export
selectionBounds : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) rg)
               -> Lookup (NonEmpty (LiteralBound s rg))
selectionBounds s rg sel = case boundsOf (conjuncts (tupleCheckPred sel)) of
  Found (b :: bs) => Found (MkNonEmpty b bs)
  _ => Missing
  where
    colAt : Nat -> Lookup (Column s rg)
    colAt p = indexList p (neToList (columns s rg))

    boundOf : Expr {r = rosterOf (envOf s)} [heading (envOf s) rg] TyBool -> Lookup (LiteralBound s rg)
    boundOf e = case literalComparisonRead e of
      AgainstLiteral (ECol _ (MkColIx p _ _)) op t v => mapLookup (\c => MkLiteralBound c op (canonicalAt t v) v) (colAt p)
      AgainstLiteral _ _ _ _ => Missing
      NotAgainstLiteral => case e of
        ECol _ (MkColIx p _ _) => mapLookup (\c => MkLiteralBound c CmpEq (canonicalAt {r = rosterOf (envOf s)} TyBool (LitBool True)) (LitBool True)) (colAt p)
        _ => Missing

    boundsOf : List (Expr {r = rosterOf (envOf s)} [heading (envOf s) rg] TyBool) -> Lookup (List (LiteralBound s rg))
    boundsOf [] = Found []
    boundsOf (e :: es) = case (boundOf e, boundsOf es) of
      (Found b, Found bs) => Found (b :: bs)
      _ => Missing

-- Whether a partial key's selection consists solely of `ESumTag(col) = tag` conjuncts (one or more identical tag
-- guards, with no other unproved predicates).
soleSumTagSelection : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation)
                   -> Column s rg -> Desc.Name -> TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) rg) -> Bool
soleSumTagSelection s rg col tg sel = case conjuncts (tupleCheckPred sel) of
  [] => False
  (e :: es) => all isTagConjunct (e :: es)
  where
    litMatchesHandle : Desc.Name -> Literal -> Bool
    litMatchesHandle h (LitText t) = t == h.text
    litMatchesHandle h (LitTyped t) = t == h.text
    litMatchesHandle _ _ = False

    isTagConjunct : Expr {r = rosterOf (envOf s)} [heading (envOf s) rg] TyBool -> Bool
    isTagConjunct expr = case literalComparisonRead expr of
      AgainstLiteral (ESumTag _ (ECol _ (MkColIx p _ _))) CmpEq (TyEnum _) lit =>
        p == columnPos col && litMatchesHandle tg lit
      _ => case expr of
        EIn (ESumTag _ (ECol _ (MkColIx p _ _))) lit [] =>
          p == columnPos col && litMatchesHandle tg lit
        _ => False

-- The partial keys of a relation whose selection is a conjunction of literal bounds (selectionBounds) or a sole sum-tag
-- guard over a single sum-arm field (`PartialSumKeyIndex`), each its index; a partial key of any other selection stays
-- its DDL's alone (Ddl.Objects.partialKeyIndexes) and serves no seek.
partialKeysOn : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> List (Index s)
partialKeysOn s rg = concatMap one (declarations (envOf s) KConstraint)
  where
    one : Decl (envOf s) KConstraint -> List (Index s)
    one k = case constraintRole s k of
      PartialKeyOf q terms sel => case decEq q rg of
        Yes _ => case terms of
          MkNonEmpty (KeySumField c tg fl) [] =>
            if soleSumTagSelection s q c tg sel
              then [MkIndex q (MkNonEmpty c []) (PartialSumKeyIndex k tg fl)]
              else []
          _ => case (allPlainKeyTerms terms, selectionBounds s q sel) of
            (Found cols, Found bs) => [MkIndex q cols (PartialKeyIndex k bs)]
            _ => []
        No _ => []
      -- a hierarchy's slots over its members (its partial unique index, Ddl.Objects.partialKeyIndexes)
      HierarchyOf h => case decEq h.relation rg of
        Yes _ => case selectionBounds s h.relation h.members of
          Found bs => [MkIndex h.relation h.slots (PartialKeyIndex k bs)]
          Missing => []
        No _ => []
      _ => []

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
                           ++ partialKeysOn s rg

||| Sorted so a chain only ever runs from an earlier shape to a later one: fewer equality columns first, then a
||| shorter order.
shapeRank : ShapeOn s rg -> ShapeOn s rg -> Ordering
shapeRank a b =
  case compare (length a.shapeEq) (length b.shapeEq) of
    EQ => case compare (length a.shapeTail) (length b.shapeTail) of
            EQ => compare a b
            o => o
    o => o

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
    add (MkSeekDemand q e g t f o at l sk) (MkRelShapes rg m :: gs) = case decEq q rg of
      Yes Refl => MkRelShapes rg (insertWithMap (\new, old => new ++ old) (shapeOf (MkSeekDemand q e g t f o at l sk)) [o] m) :: gs
      No _ => MkRelShapes q (singletonMap (shapeOf (MkSeekDemand q e g t f o at l sk)) [o]) :: MkRelShapes rg m :: gs
    add (MkSeekDemand q e g t f o at l sk) [] = [MkRelShapes q (singletonMap (shapeOf (MkSeekDemand q e g t f o at l sk)) [o])]

-- GIN indexes for every GIN demand (both the lead column and every companion column in a disjunction),
-- deduplicated per (relation, column, GinKind) and ordered by relation name then (column position, GinKind).
record RelGins (0 s : CheckedSchema) where
  constructor MkRelGins
  ginRel : Decl (envOf s) KRelation
  ginCols : TotalMap (Nat, GinKind) (Column s ginRel, List DeclPath)

plannedGins : (s : CheckedSchema) -> List (SeekDemand s) -> List (Index s)
plannedGins s ds = concatMap buildRel (foldr add [] (sortBy byName (filter isGinDemand ds)))
  where
    byName : SeekDemand s -> SeekDemand s -> Ordering
    byName a b = compare (declName (envOf s) a.demandRel) (declName (envOf s) b.demandRel)

    allCols : {0 q : Decl (envOf s) KRelation} -> List (Column s q) -> SeekKind s q -> List (Column s q, GinKind)
    allCols eqs (GinSeek gk comps) = map (\c => (c, gk)) eqs ++ comps
    allCols _ _ = []

    insertCols : DeclPath -> List (Column s rg, GinKind) -> TotalMap (Nat, GinKind) (Column s rg, List DeclPath) -> TotalMap (Nat, GinKind) (Column s rg, List DeclPath)
    insertCols o cs m = foldl (\acc, (c, gk) => insertWithMap (\(_, n), (oldC, oldOs) => (oldC, nub (oldOs ++ n))) (columnPos c, gk) (c, [o]) acc) m cs

    add : SeekDemand s -> List (RelGins s) -> List (RelGins s)
    add (MkSeekDemand q e _ _ _ o _ _ sk) (MkRelGins rg m :: gs) = case decEq q rg of
      Yes Refl => MkRelGins rg (insertCols o (allCols e sk) m) :: gs
      No _ => MkRelGins q (insertCols o (allCols e sk) emptyMap) :: MkRelGins rg m :: gs
    add (MkSeekDemand q e _ _ _ o _ _ sk) [] = [MkRelGins q (insertCols o (allCols e sk) emptyMap)]

    buildRel : RelGins s -> List (Index s)
    buildRel (MkRelGins rg m) = map (\((_, gk), (c, os)) => MkIndex rg (MkNonEmpty c []) (GinIndexKind gk os)) (mapToList m)

record RelSumFields (0 s : CheckedSchema) where
  constructor MkRelSumFields
  sfRel : Decl (envOf s) KRelation
  sfCols : TotalMap (Nat, String, String) (Column s sfRel, Desc.Name, Desc.Name, List DeclPath)

plannedSumFields : (s : CheckedSchema) -> List (Index s) -> List (SeekDemand s) -> List (Index s)
plannedSumFields s keys ds =
  concatMap buildRel (foldr add [] (sortBy byName (filter (\d => isSumFieldDemand d && not (served keys (shapeOf d))) ds)))
  where
    byName : SeekDemand s -> SeekDemand s -> Ordering
    byName a b = compare (declName (envOf s) a.demandRel) (declName (envOf s) b.demandRel)

    insertOne : DeclPath -> List (Column s rg) -> SeekKind s rg
             -> TotalMap (Nat, String, String) (Column s rg, Desc.Name, Desc.Name, List DeclPath)
             -> TotalMap (Nat, String, String) (Column s rg, Desc.Name, Desc.Name, List DeclPath)
    insertOne o [c] (SumFieldSeek tg fl) m =
      insertWithMap (\(_, _, _, n), (oldC, oldTg, oldFl, oldOs) => (oldC, oldTg, oldFl, nub (oldOs ++ n)))
        (columnPos c, tg.text, fl.text) (c, tg, fl, [o]) m
    insertOne _ _ _ m = m

    add : SeekDemand s -> List (RelSumFields s) -> List (RelSumFields s)
    add (MkSeekDemand q e _ _ _ o _ _ sk) (MkRelSumFields rg m :: gs) = case decEq q rg of
      Yes Refl => MkRelSumFields rg (insertOne o e sk m) :: gs
      No _ => MkRelSumFields q (insertOne o e sk emptyMap) :: MkRelSumFields rg m :: gs
    add (MkSeekDemand q e _ _ _ o _ _ sk) [] = [MkRelSumFields q (insertOne o e sk emptyMap)]

    buildRel : RelSumFields s -> List (Index s)
    buildRel (MkRelSumFields rg m) =
      map (\(_, (c, tg, fl, os)) => MkIndex rg (MkNonEmpty c []) (SumFieldIndexKind tg fl os)) (mapToList m)

||| An existing non-unique, non-partial B-tree index carried from a committed snapshot: its relation and ordered
||| `(column name, descending)` pairs.
public export
record PriorIndex where
  constructor MkPriorIndex
  priorRel : QualName
  priorCols : List (IdentName, Bool)

||| How `planIndexesWith` incorporates prior non-unique, non-partial B-tree indexes from a committed snapshot:
||| - `FreshIndexes`: stateless fresh compile with no committed snapshot.
||| - `PreserveOrder`: keep column-order permutation stability while emitting exact-width indexes (`--contract`,
|||   retiring obsolete wider indexes in favor of minimal prefixes).
||| - `ReuseWider`: keep column-order permutation stability and reuse a wider prior B-tree index whose leading
|||   columns serve a chain (expand-only migrations and `generate`, fixed-point idempotent against the committed
|||   snapshot).
public export
data IndexHistory : Type where
  FreshIndexes  : IndexHistory
  PreserveOrder : List PriorIndex -> IndexHistory
  ReuseWider    : List PriorIndex -> IndexHistory

-- A validated candidate secondary B-tree index on `rg` carrying its B-tree width proof.
record Candidate (0 s : CheckedSchema) (0 rg : Decl (envOf s) KRelation) where
  constructor MkCandidate
  candNe : NonEmpty (Column s rg)
  candPairs : List (Column s rg, Bool)
  0 candFits : columnsFitBtree s (neToList candNe) = True

-- Canonical ordering key for candidates on one relation: narrowest width first, then ascending heading position and
-- direction (`False < True`), inducing a strict total order on distinct physical B-tree key definitions.
candidateKey : List (Column s rg, Bool) -> (Nat, List (Nat, Bool))
candidateKey ps = (length ps, map (\(c, d) => (columnPos c, d)) ps)

-- Validate a non-empty, duplicate-free list of `(column, descending)` pairs against PostgreSQL's B-tree limits.
candOf : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> List (Column s rg, Bool) -> Lookup (Candidate s rg)
candOf s rg pairs =
  let cols = map fst pairs in
  if length (sortedSet cols) /= length cols then Missing
  else case neFromList cols of
    EmptyList => Missing
    HasElements ne => case decEq (columnsFitBtree s (neToList ne)) True of
      Yes prf => Found (MkCandidate ne pairs prf)
      No _ => Missing

-- Whether a candidate B-tree index serves every shape in a chain.
servesChain : Candidate s rg -> List (ShapeOn s rg) -> Bool
servesChain cand = all (\sh => isFound (servesOn cand.candNe cand.candPairs False sh))

-- Resolve prior snapshot indexes belonging to `rg` into deduplicated, canonically ordered candidates. Columns
-- absent from `rg` or indexes exceeding PostgreSQL's B-tree limits are skipped.
resolvedPriors : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> List PriorIndex -> List (Candidate s rg)
resolvedPriors s rg priors =
  let relName = declName (envOf s) rg
      relCols = neToList (columns s rg)
      colNamed : IdentName -> Lookup (Column s rg)
      colNamed nm = findFirst (\c => columnName s c == nm) relCols
      resolvePairs : List (IdentName, Bool) -> Lookup (List (Column s rg, Bool))
      resolvePairs [] = Found []
      resolvePairs ((nm, desc) :: rest) = case (colNamed nm, resolvePairs rest) of
        (Found c, Found cs) => Found ((c, desc) :: cs)
        _ => Missing
      resolveOne : PriorIndex -> List (Candidate s rg)
      resolveOne p =
        if p.priorRel /= relName then []
        else case resolvePairs p.priorCols of
          Found pairs => case candOf s rg pairs of
            Found cand => [cand]
            Missing => []
          Missing => []
      byKey = foldl (\acc, c => insertWithMap (\_, old => old) (candidateKey c.candPairs) c acc)
                    emptyMap (concatMap resolveOne priors)
   in map snd (mapToList byKey)

-- Order a free equality block `blk` right after `pref` using the canonically smallest prior index whose columns
-- agree on `pref` and either permute `blk` whole (all ascending) or lead with an ascending subset of `blk`;
-- otherwise fall back to heading-position order (`ascending blk`).
arrangeBlock : List (List (Column s rg, Bool)) -> List (Column s rg, Bool) -> List (Column s rg) -> List (Column s rg, Bool)
arrangeBlock _ _ [] = []
arrangeBlock _ _ [c] = [(c, False)]
arrangeBlock ps pref blk =
  let prefLen = length pref
      blkLen = length blk
      targetSet = sortedSet blk
      exactPerm : List (Column s rg, Bool) -> Lookup (List (Column s rg, Bool))
      exactPerm cols =
        if length cols < prefLen + blkLen || take prefLen cols /= pref then Missing
        else
          let seg = take blkLen (drop prefLen cols) in
          if all (not . snd) seg && sortedSet (map fst seg) == targetSet
            then Found seg
            else Missing
      prefSub : List (Column s rg, Bool) -> Lookup (List (Column s rg, Bool))
      prefSub cols =
        if length cols <= prefLen || length cols >= prefLen + blkLen || take prefLen cols /= pref then Missing
        else
          let seg = drop prefLen cols
              segCols = map fst seg in
          if all (not . snd) seg && length (sortedSet segCols) == length segCols && all (\c => elem c blk) segCols
            then Found (seg ++ ascending (filter (\c => not (elem c segCols)) blk))
            else Missing
   in case firstFound exactPerm ps of
        Found seg => seg
        Missing => case firstFound prefSub ps of
          Found seg => seg
          Missing => ascending blk

-- Ordered `(column, descending)` list for a chain, aligning free equality blocks against prior indexes when present
-- and preserving `effTail` relative directions across equality transitions.
chainColsWithPriors : List (List (Column s rg, Bool)) -> List (ShapeOn s rg) -> List (Column s rg, Bool)
chainColsWithPriors _ [] = []
chainColsWithPriors ps (first :: rest) = go first first.shapeTail (arrangeBlock ps [] first.shapeEq) rest
  where
    go : ShapeOn s rg -> List (Column s rg, Bool) -> List (Column s rg, Bool) -> List (ShapeOn s rg) -> List (Column s rg, Bool)
    go _ effTail cols [] = cols ++ effTail
    go prev effTail cols (next :: more) =
      let block = filter (\c => not (elem c prev.shapeEq)) next.shapeEq
          -- preserve each column's direction from `effTail`: `next` binds `block` by equality (insensitive to
          -- ASC/DESC), while `prev` requires its order tail's exact relative directions
          p = takeWhile (\c => elem (fst c) block) effTail
          q = drop (length p) effTail
          rem = filter (\c => not (elem c (map fst p))) block
          arranged = p ++ arrangeBlock ps (cols ++ p) rem
          nextTail = alignTail q next.shapeTail
       in go next nextTail (cols ++ arranged) more

-- The smallest candidate under `candidateKey` (narrowest first, then lexicographically by column positions and dirs).
minCandidate : List (Candidate s rg) -> Lookup (Candidate s rg)
minCandidate [] = Missing
minCandidate (x :: xs) = Found (foldl (\best, c => if candidateKey c.candPairs < candidateKey best.candPairs then c else best) x xs)

-- Deduplicate resolved chain candidates by physical key, preserving first-occurrence (`chains`) order and merging
-- origins from every chain served by the same candidate.
dedupCandidates : List (Candidate s rg, List DeclPath) -> List (Candidate s rg, List DeclPath)
dedupCandidates items =
  let originsByKey = foldl (\acc, (c, os) => insertWithMap (\new, old => nub (old ++ new)) (candidateKey c.candPairs) os acc)
                           emptyMap items
   in go emptyMap originsByKey items
  where
    go : TotalMap (Nat, List (Nat, Bool)) () -> TotalMap (Nat, List (Nat, Bool)) (List DeclPath)
      -> List (Candidate s rg, List DeclPath) -> List (Candidate s rg, List DeclPath)
    go _ _ [] = []
    go seen osMap ((c, _) :: rest) =
      let k = candidateKey c.candPairs in
      if memberMap k seen then go seen osMap rest
        else (c, entriesAt k osMap) :: go (insertMap k () seen) osMap rest

-- The fewest indexes beside `keys` serving every demand, relation by relation in the order of their names (the order
-- the DDL creates them in), preserving prior column-order permutations and (under `ReuseWider`) reusing wider prior
-- B-tree indexes.
plannedForWith : IndexHistory -> (s : CheckedSchema) -> List (SeekDemand s) -> List (Index s) -> List (Index s)
plannedForWith hist s ds keys =
  concatMap planRelation (groupShapes (sortBy byName (filter (not . isSpecialDemand) ds))) ++ plannedGins s ds ++ plannedSumFields s keys ds
  where
    byName : SeekDemand s -> SeekDemand s -> Ordering
    byName a b = compare (declName (envOf s) a.demandRel) (declName (envOf s) b.demandRel)

    eligible : {0 rg : Decl (envOf s) KRelation} -> Bool -> Nat -> List (ShapeOn s rg) -> List (Candidate s rg) -> List (Candidate s rg)
    eligible allowWider w ch pool =
      filter (\cand => (if allowWider then length cand.candPairs >= w else length cand.candPairs == w)
                         && servesChain cand ch) pool

    planRelation : RelShapes s -> List (Index s)
    -- the shapes no key serves, their literal bounds dropped: a bound decides only which partial key serves a seek, so
    -- two shapes differing in their bounds alone are one planned index's; any shape strictly subsumed by another
    -- unserved shape is dropped first (its origins attached to the subsuming shape) so the chain cover runs on maximal
    -- shapes alone
    planRelation (MkRelShapes rg m) =
      let unbounded = foldr (\(sh, os), acc => insertWithMap (++) ({ shapeBounds := [] } sh) os acc) emptyMap
                        (filter (\(sh, _) => not (served keys sh)) (mapToList m))
          allUnserved = sortBy shapeRank (mapKeys unbounded)
          unserved = filter (\sh => not (any (\other => other /= sh && subsumes other sh) allUnserved)) allUnserved
          originsMap = foldl (\acc, sh =>
                         if elem sh unserved then acc
                           else case findFirst (\hi => subsumes hi sh) unserved of
                             Found hi => insertWithMap (\new, old => old ++ new) hi (entriesAt sh unbounded) acc
                             Missing => acc) unbounded allUnserved
          cs = chains unserved
          (priors, allowWider) = case hist of
            FreshIndexes => (the (List (Candidate s rg)) [], False)
            PreserveOrder ps => (resolvedPriors s rg ps, False)
            ReuseWider ps => (resolvedPriors s rg ps, True)
          priorPairsList = map (.candPairs) priors
          measured = map (\ch => (ch, length (chainColsWithPriors [] ch), concatMap (\sh => entriesAt sh originsMap) ch)) cs
          -- Pass 1: synthesize exact-width candidates for chains with no eligible prior index.
          newCands = concatMap (\(ch, w, _) =>
            if null (eligible allowWider w ch priors)
              then case candOf s rg (chainColsWithPriors priorPairsList ch) of
                     Found cand => [cand]
                     Missing => []
              else []) measured
          pool = priors ++ newCands
          -- Pass 2: select the canonically narrowest eligible candidate from `pool` for every chain, preserving
          -- `chains` order and merging origins when multiple chains share one candidate.
          picked = concatMap (\(ch, w, os) =>
            case minCandidate (eligible allowWider w ch pool) of
              Found best => [(best, os)]
              Missing => []) measured
       in map (\(cand, os) => mkPlannedIndex s rg cand.candNe os (map fst (filter snd cand.candPairs)) cand.candFits)
              (dedupCandidates picked)

-- The index a demand alone would need (none for a full walk, which its relation's primary key's index serves); the
-- plan holds one for any demand its chains failed to serve (none, by construction), so every demand is covered
-- whatever happens.
ownIndex : (s : CheckedSchema) -> SeekDemand s -> List (Index s)
ownIndex s d = case d.seekKind of
  GinSeek gk _ => case d.eqCols of
    [c] => [MkIndex d.demandRel (MkNonEmpty c []) (GinIndexKind gk [d.origin])]
    _ => []
  SumFieldSeek tg fl => case d.eqCols of
    [c] => [MkIndex d.demandRel (MkNonEmpty c []) (SumFieldIndexKind tg fl [d.origin])]
    _ => []
  BtreeSeek => let sh = shapeOf d in case plannedIndex s d.demandRel [d.origin] (ascending sh.shapeEq ++ sh.shapeTail) of
    Found ix => [ix]
    Missing => []

-- Every demand's seek, on the index of the plan serving it. Planning gave every demand one (its chain's index, or its
-- own when no chain covered it), so a demand no planned index covers is the planner's bug: an internal error, never a
-- seek on an index the plan does not hold.
seeksFor : (s : CheckedSchema) -> (plan : IndexPlan s) -> (ds : List (SeekDemand s)) -> Outcome (Seeks plan ds)
seeksFor _ _ [] = Done []
seeksFor s plan (d :: rest) =
  case servingIn plan.indexes (shapeOf d) of
    Found (ix ** (m, p, sv, k)) => mapOutcome (MkPlannedSeek ix m p sv k ::) (seeksFor s plan rest)
    Missing => Internal (MkIce InAnalysisIndex (Disagreed IndexMissesDemand (SubjectRelation (declName (envOf s) d.demandRel))))

-- A column's name, for a refusal.
columnText : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> Column s rg -> String
columnText s c = identNameText (columnName s c)

-- A Nat saturated to Bits32 (matching Check.Schema.KeySize's saturation for limit comparisons).
saturateCount : Nat -> Bits32
saturateCount n = let i = the Integer (cast n) in if i > 4294967295 then 4294967295 else fromInteger i

-- The widest sized column's name, for KeyTooWide refusals.
widestColumn : List (IdentName, Nat, Align) -> Lookup IdentName
widestColumn = go Missing 0
  where
    go : Lookup IdentName -> Nat -> List (IdentName, Nat, Align) -> Lookup IdentName
    go best _ [] = best
    go best w ((k, b, al) :: rest) = if b + alignPad al > w then go (Found k) (b + alignPad al) rest else go best w rest

-- A seek range's column, if any.
rangeCols : SeekRange s rg -> List (Column s rg)
rangeCols NoRange = []
rangeCols (RangeOn c) = [c]

||| A read that binds a column exceeding a single PostgreSQL B-tree entry by equality, ranges over one or orders by
||| one, and binds no key by its other equalities: no btree entry can hold such a column (a PostgreSQL btree entry
||| holds at most 2,704 bytes, and grizzle never hashes a key silently: a relation that needs a long value's identity
||| declares its SHA-256 digest as a field), so the read must seek by the digest its relation declares, and is refused
||| otherwise. A demand on a relation the dependencies do not hold is the producer's bug.
undigested : (s : CheckedSchema) -> Dependencies -> SeekDemand s -> Outcome ()
undigested s deps d =
  if isSpecialDemand d then Done () else
  let rel = declName (envOf s) d.demandRel in
  case lookupMap rel deps.relations of
    Missing => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel)))
    Found rd =>
      let isText : Column s d.demandRel -> Bool
          isText c = elem (columnAt c) rd.noByteBound
          texts = sortedSet (filter isText (d.eqCols ++ rangeCols d.range ++ map fst d.orderCols))
          others = map columnAt (filter (not . isText) d.eqCols)
          keyed = any (\k => all (\c => elem c others) (neToList k)) (neToList rd.relKeys)
       in if keyed then Done ()
            else case map (\c => MkRefusal (InDescription d.originAt) (UndigestedText rel (columnText s c))) texts of
                   [] => Done ()
                   (rg :: rs) => Refused (MkNonEmpty rg rs)

-- Verifies that any demand not already served by a key index can be covered by a PostgreSQL B-tree secondary index
-- (at most `pgIndexMaxKeys` = 32 columns, every column sized, and combined `entryBytes <= pgBtreeMaxItemBytes` = 2,704).
-- Demands produced by `demandsOfRegion` are already trimmed to fit; a direct demand that exceeds PostgreSQL's B-tree
-- limits is refused cleanly before synthesis, so `seeksFor` can never hit `IndexMissesDemand`.
demandFits : (s : CheckedSchema) -> List (Index s) -> SeekDemand s -> Outcome ()
demandFits s keys d = case d.seekKind of
  GinSeek _ _ => Done ()
  SumFieldSeek tg fl =>
    if served keys (shapeOf d) then Done ()
    else
      let rel = declName (envOf s) d.demandRel in
      case d.eqCols of
        [c] => case sumFieldDatum s c tg fl of
          Datum b al =>
            let bytes = entryBytes [(b, al)] in
            case checkBool (pgBtreeMaxItemBytes < saturateCount bytes) of
              IsTrue past => Refused (MkNonEmpty (MkRefusal (InDescription d.originAt) (KeyTooWide rel (columnText s c) (saturateCount bytes) pgBtreeMaxItemBytes past)) [])
              IsFalse _ => Done ()
          _ => Refused (MkNonEmpty (MkRefusal (InDescription d.originAt) (UndigestedText rel (columnText s c))) [])
        _ => Done ()
  BtreeSeek =>
    let sh = shapeOf d in
    if served keys sh then Done ()
      else
        let rel = declName (envOf s) d.demandRel
            cols = sh.shapeEq ++ map fst sh.shapeTail
            count = length cols
            tooMany = case checkBool (pgIndexMaxKeys < saturateCount count) of
                        IsTrue past => [MkRefusal (InDescription d.originAt) (KeyTooManyAttributes rel (saturateCount count) pgIndexMaxKeys past)]
                        IsFalse _ => []
            datums = map (\c => (columnName s c, columnDatum s c)) cols
            unsized = concatMap (\(nm, kd) => case kd of
                        Datum _ _ => []
                        _ => [MkRefusal (InDescription d.originAt) (UndigestedText rel (identNameText nm))]) datums
            sized = concatMap (\(nm, kd) => case kd of { Datum b al => [(nm, b, al)]; _ => [] }) datums
            bytes = entryBytes (map (\(_, b, al) => (b, al)) sized)
            tooWide = if null unsized
                        then (case checkBool (pgBtreeMaxItemBytes < saturateCount bytes) of
                                IsTrue past => [MkRefusal (InDescription d.originAt) (KeyTooWide rel (lookupElim "" identNameText (widestColumn sized)) (saturateCount bytes) pgBtreeMaxItemBytes past)]
                                IsFalse _ => [])
                        else []
         in case tooMany ++ unsized ++ tooWide of
              [] => Done ()
              (r :: rs) => Refused (MkNonEmpty r rs)

||| Plans the indexes of an installation with optional history awareness (`IndexHistory`): its unique indexes
||| (`keyIndexesOf`), then the fewest secondary indexes serving every other demand, preserving prior column-order
||| permutations and (under `ReuseWider`) reusing wider prior B-tree indexes. Returns each demand's seek. A demand
||| binding an undigested column (`undigested`) or exceeding PostgreSQL's B-tree limits (`demandFits`) is refused at
||| its node.
export
planIndexesWith : IndexHistory -> (s : CheckedSchema) -> Dependencies -> (ds : List (SeekDemand s)) -> Outcome (Planned s ds)
planIndexesWith hist s deps ds =
  andThen (gatherAll (undigested s deps) ds) (\_ =>
    let keys = keyIndexesOf s in
    andThen (gatherAll (demandFits s keys) ds) (\_ =>
      let chosen = keys ++ plannedForWith hist s ds keys
          missed = filter (\d => not (served chosen (shapeOf d))) ds
          plan = MkIndexPlan (chosen ++ concatMap (ownIndex s) missed)
       in mapOutcome (MkPlanned plan) (seeksFor s plan ds)))

||| Stateless index planning (`FreshIndexes`): identical to `planIndexesWith FreshIndexes`.
export
planIndexes : (s : CheckedSchema) -> Dependencies -> (ds : List (SeekDemand s)) -> Outcome (Planned s ds)
planIndexes = planIndexesWith FreshIndexes

||| The planned indexes (no key's: a key's index enforces its key, sought or not) of a plan that no index of `used`
||| is: indexes no statement seeks, which every write would pay to maintain.
export
unusedIndexes : IndexPlan s -> List (Index s) -> List (Index s)
unusedIndexes plan used = filter (\ix => not (isKeyIndex ix || elem ix used)) plan.indexes

||| A plan cut to its keys' indexes and the ones `used` names, in its own order: the plan the statements are planned
||| against again once a round of them left a planned index unsought (Plan.Catalogue.planCatalogue). Each kept index
||| stands where it stood, so a demand the first serving index of the plan served is served by the same one here.
export
prunedPlan : IndexPlan s -> List (Index s) -> IndexPlan s
prunedPlan plan used = MkIndexPlan (filter (\ix => isKeyIndex ix || elem ix used) plan.indexes)

||| Every demand's seek on a pruned plan (prunedPlan), on the first of its indexes serving it, as planIndexes seeks: a
||| demand none serves is a candidate probe no statement of the round before chose, Lost (no access).
export
reseek : (plan : IndexPlan s) -> (ds : List (SeekDemand s)) -> Seeks plan ds
reseek _ [] = []
reseek plan (d :: rest) = case servingIn plan.indexes (shapeOf d) of
  Found (ix ** (m, p, sv, k)) => MkPlannedSeek ix m p sv k :: reseek plan rest
  Missing => Lost (reseek plan rest)

||| The indexes a list of seeks scans, in order (a lost demand's none).
export
seekIndexes : Seeks {s} plan ds -> List (Index s)
seekIndexes [] = []
seekIndexes (sk :: ss) = seekIndex sk :: seekIndexes ss
seekIndexes (Lost ss) = seekIndexes ss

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
indexOnlyCovers : {d : SeekDemand s} -> (seek : PlannedSeek plan d) -> IndexOnlyDecision seek
indexOnlyCovers seek = case (seekIndex seek).indexKind of
  GinIndexKind _ _ => VisitsHeap
  PartialSumKeyIndex _ _ _ => VisitsHeap
  SumFieldIndexKind _ _ _ => VisitsHeap
  _ =>
    case d.fetch of
      TargetRow => VisitsHeap
      ReadsColumns p cs =>
        let held = map columnAt (neToList (seekIndex seek).indexCols) in
        if all (\c => elem c held) (map columnAt (d.eqCols ++ map fst d.orderCols) ++ p.residual ++ cs)
          then IndexOnly MkIndexOnlyCovers
          else VisitsHeap

-- ---------------------------------------------------------------------------------------------------------------
-- Demands of a region

-- What a region's read of an atom returns: every column. A column the region names is read, and so may be one a
-- correlated region or an enclosing operator reads through the atom's row, which this region does not see; every
-- column is the set that never misses one.
allColumns : {0 r : Roster} -> (RegionAtom r) -> List Bits32
allColumns atom = go (cast atom.arity) 0
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

-- The columns a region's read of an atom returns: every column (allColumns), but none for an existence probe of one
-- relation, which asks only whether a row exists: none (ReadsAny), or the columns its predicates read (ReadsExists), so an
-- index covering what it binds and tests answers it alone (indexOnlyCovers).
returned : Reach -> List Bits32 -> List Bits32
returned ReadsAny _ = []
returned (ReadsExists cs) _ = map cast cs
returned _ cs = cs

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

-- Worst-case datum size in a B-tree entry (datum bytes plus worst alignment padding), ranking unsized/unbounded
-- columns first and breaking ties by highest heading position, so wide columns move to residual before narrow ones.
colBtreeCost : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> Column s rg -> (Bool, Nat, Nat)
colBtreeCost s c = case columnDatum s c of
  Datum b al => (False, b + alignPad al, columnPos c)
  _ => (True, 0, columnPos c)

-- Removes the widest column from a list, returning (kept, dropped).
dropWidest : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> List (Column s rg) -> (List (Column s rg), List (Column s rg))
dropWidest _ [] = ([], [])
dropWidest s (x :: xs) =
  let worst = foldl (\best, c => if colBtreeCost s c > colBtreeCost s best then c else best) x xs
   in (filter (/= worst) (x :: xs), [worst])

-- Moves excess wide equality columns to residual until the remaining equality columns fit within PostgreSQL's B-tree
-- limits (`pgBtreeMaxItemBytes` = 2,704 bytes and `pgIndexMaxKeys` = 32).
fitEqs : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> List (Column s rg) -> (List (Column s rg), List (Column s rg))
fitEqs s cs = go (length cs) cs []
  where
    go : Nat -> List (Column s rg) -> List (Column s rg) -> (List (Column s rg), List (Column s rg))
    go Z kept dropped = (kept, dropped)
    go (S k) kept dropped =
      if columnsFitBtree s kept
        then (kept, dropped)
        else case dropWidest s kept of
          (kept', moved) => go k kept' (moved ++ dropped)

-- Keeps a probe's ranged column only if it fits beside the equality columns in one B-tree entry.
fitRange : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> List (Column s rg) -> SeekRange s rg -> SeekRange s rg
fitRange _ _ NoRange = NoRange
fitRange s eqs (RangeOn c) =
  if elem c eqs || columnsFitBtree s (c :: eqs)
    then RangeOn c
    else NoRange

-- Keeps the longest prefix of order columns whose distinct union with `used` fits in one B-tree entry.
fitOrder : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> List (Column s rg) -> List (Column s rg, Bool) -> List (Column s rg, Bool)
fitOrder _ _ [] = []
fitOrder s used ((c, desc) :: rest) =
  if elem c used
    then (c, desc) :: fitOrder s used rest
    else if columnsFitBtree s (c :: used)
      then (c, desc) :: fitOrder s (c :: used) rest
      else []

-- Trims a non-keyed probe's seek columns so its synthesized secondary B-tree index fits within `pgBtreeMaxItemBytes`
-- and `pgIndexMaxKeys`: excess wide equality columns move to residual, a range column that cannot fit drops to residual,
-- and order columns keep the longest fitting prefix.
fitProbe : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation}
        -> List (Column s rg) -> SeekRange s rg -> List (Column s rg, Bool)
        -> (List (Column s rg), SeekRange s rg, List (Column s rg, Bool), List (Column s rg))
fitProbe s eqs ranged ord =
  let (eqs', dropped) = fitEqs s eqs
      ranged' = fitRange s eqs' ranged
      base = case ranged' of
               NoRange => eqs'
               RangeOn rc => if elem rc eqs' then eqs' else rc :: eqs'
      ord' = fitOrder s base ord
   in (eqs', ranged', ord', dropped)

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
||| index serving it; or its first row in any order (`ReadsAny`, an existence test of one relation and no predicate): it
||| asks the relation's key order, so its key index serves it and the probe stops at its first entry; any other walk
||| binding no column asks none: it would
||| add an index beside its keys' for a read of every row.
-- Whether the region's bound classes and `given` fix a seek column of the atom (every atom but a table: its rows
-- are bounded by its input).
bindsFrom : {0 r : Roster} -> {0 q, sub : SomeRel r} -> {0 at : RegionAt q sub}
         -> Dependencies -> Facts {r} q at -> List (ClassAt {r} q at) -> AtomAt q at -> Bool
bindsFrom deps f given a = case (atomOf a).atomSource of
  Table rel => case lookupMap rel deps.relations of
    Found rd => let fixed = fixedColumns f given a in case rd.storage of
      OwnTable => any (\c => not (elem c rd.noByteBound)) fixed || not (isNil (ginGroups f a)) || not (isNil (fixedSumFields f given a))
      -- another installation's rows, read through its barrier view by its publisher's key indexes alone (it asks no
      -- seek demand here): bound where a prefix of a declared key is fixed, a range of the publisher's key index
      PublishedRows => any (\k => elem k.neHead fixed) (neToList rd.relKeys)
    Missing => False
  _ => True

-- The reached atoms closed under probes from a reached atom's row, one round per atom at most.
closeReached : {0 r : Roster} -> {0 q, sub : SomeRel r} -> {0 at : RegionAt q sub}
            -> Dependencies -> Facts {r} q at -> Nat -> List (AtomAt {r} q at) -> List (AtomAt q at)
closeReached _ _ Z reached = reached
closeReached deps f (S k) reached =
  case filter (\a => andB (not (elem a reached)) (any (\b => bindsFrom deps f (atomProbeClasses f b) a) reached)) (atomsOf f) of
    [] => reached
    more => closeReached deps f k (reached ++ more)

||| Atom positions of a region reachable from its keyed seeds (non-table atoms or tables binding a seek column alone)
||| via keyed probes. Any table atom in this set is reached without a whole-table scan, so declaring `.scans(Rel)` on it
||| alone is unused (`UnusedScan`).
export
keyedAtoms : {0 r : Roster} -> {0 q, sub : SomeRel r} -> {0 at : RegionAt q sub} -> Dependencies -> Facts {r} q at -> List Bits32
keyedAtoms deps f = map atomPosition (closeReached deps f (length (atomsOf f)) (filter (bindsFrom deps f []) (atomsOf f)))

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
        sameDir : Grizzle.Logical.Rel.Direction -> Grizzle.Logical.Rel.Direction -> Bool
        sameDir Asc Asc = True
        sameDir Desc Desc = True
        sameDir _ _ = False

        -- each key a column of this atom, no text of no byte bound: its columns in order, each with whether it runs
        -- against the first key's direction (an index stores it descending, and is read forward for the first key's
        -- ascending, backward for its descending: one walk either way)
        gatherOn : Grizzle.Logical.Rel.Direction -> List WantedKey -> Lookup (List (Bits32, Bool))
        gatherOn _ [] = Found []
        gatherOn d (ColumnKey b c _ e :: rest) =
          if andB (b == atomPosition a) (not (isText c)) then mapLookup ((c, not (sameDir d e)) ::) (gatherOn d rest) else Missing
        gatherOn _ _ = Missing

    keyedPos : List Bits32
    keyedPos = keyedAtoms deps f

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
                  byOthers = map (\o => let given = atomProbeClasses f o in
                                        (atomPosition o, sortedBits (fixedColumns f given a),
                                         rangedColumns f given a)) (filter (/= a) (atomsOf f))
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
                  -- Existing non-partial B-tree key indexes of `rg` (primary key and declared UNIQUE keys, all stored
                  -- ascending): an unkeyed ReadsAll scan whose wanted order matches a uniform-direction prefix of one
                  -- walks that key index directly (zero new secondary indexes, avoiding SEQ_SCAN + Sort).
                  nonPartialKeyCols : List (List Bits32)
                  nonPartialKeyCols =
                    map columnAt (neToList (primaryKey s rg))
                      :: map (\u => map columnAt (neToList u.columns)) (relationUniques s rg)
                  servedByKeyOrder : List (Bits32, Bool) -> Bool
                  servedByKeyOrder [] = False
                  servedByKeyOrder ord =
                    all (not . snd) ord && any (\kcols => isPrefixOf (map fst ord) kcols) nonPartialKeyCols
                  -- the wanted order, asked of the atom's own probe alone: a probe bound by another atom's row is a nested
                  -- loop's inner side, whose order no plan delivers
                  orderFor : ProbeOuter -> List (Bits32, Bool)
                  orderFor BoundAlone = case (aloneSeek, reach) of
                    ([], ReadsAll) =>
                      if elem (atomPosition a) keyedPos then []
                      else let ord = orderOf isText a in
                           if servedByKeyOrder ord then ord else []
                    ([], ReadsExists _) => []
                    -- an existence probe binding nothing walks the key index, stopping at its first entry
                    ([], ReadsAny) => map (\c => (c, False)) (neToList rd.relKeys.neHead)
                    _ => orderOf isText a
                  orderFor (BoundByAtom _) = []
                  ggs = ginGroups f a
                  rawAloneSfs = fixedSumFields f [] a
                  rawByOtherSfs = concatMap (\o =>
                                    let given = atomProbeClasses f o
                                        more = filter (\x => not (elem x rawAloneSfs)) (fixedSumFields f given a) in
                                    map (\x => (BoundByAtom (atomPosition o), x)) more) (filter (/= a) (atomsOf f))
                  sumFieldFitsAt : (Bits32, Desc.Name, Desc.Name) -> Bool
                  sumFieldFitsAt (c, tg, fl) = case indexList (cast c) (neToList (columns s rg)) of
                    Found col => case sumFieldDatum s col tg fl of
                      Datum b al => not (pgBtreeMaxItemBytes < saturateCount (entryBytes [(b, al)]))
                      _ => False
                    Missing => False
                  validAloneSfs = filter sumFieldFitsAt rawAloneSfs
                  validByOtherSfs = filter (\(_, x) => sumFieldFitsAt x) rawByOtherSfs
                  otherBtrees = concatMap byOuter byOthers
                  hasAnyOtherSeek = not (isNil aloneSeek) || aloneRange /= Unranged || not (isNil (orderFor BoundAlone))
                                    || not (isNil ggs) || not (isNil otherBtrees)
                                    || not (isNil validAloneSfs) || not (isNil validByOtherSfs)
                  keptAloneSfs = if hasAnyOtherSeek then validAloneSfs else rawAloneSfs
                  keptByOtherSfs = if hasAnyOtherSeek then validByOtherSfs else rawByOtherSfs
                  allSfs = map (\x => (BoundAlone, x)) keptAloneSfs ++ keptByOtherSfs
                  keepAloneBtree = not (isNil aloneSeek) || aloneRange /= Unranged || not (isNil (orderFor BoundAlone)) || (isNil ggs && isNil keptAloneSfs)
                  probes = (if keepAloneBtree then [probe BoundAlone alone aloneRange] else []) ++ otherBtrees
                  partialKeys = partialKeysOn s rg
                  sfKeyed = any (\(_, (c, tg, fl)) => case indexList (cast c) (neToList (columns s rg)) of
                    Found col => served partialKeys (MkShapeOn [col] [] [] (TagSumField tg fl))
                    Missing => False) allSfs
                  texts = filter isText (alone ++ concatMap (\(_, cs, _) => cs) byOthers)
                  allOtherSeek = filter (not . isText) (sortedBits (fixedColumns f (concatMap (atomProbeClasses f) (filter (/= a) (atomsOf f))) a))
                  rangeAt : RangeAt -> Outcome (SeekRange s rg)
                  rangeAt Unranged = Done NoRange
                  rangeAt (RangedAt c) = andThen (columnsAt s rg [c]) (\cs => case cs of
                    [col] => Done (RangeOn col)
                    _ => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel))))
                  -- the atom's literal bounds, the statement's text's: every probe of it knows them before it reads
                  bounded : List (Bits32, CmpOp, Constant r)
                  bounded = literalBounds f a
                  boundsOf : Outcome (List (LiteralBound s rg))
                  boundsOf = mapOutcome (\cols => zipWith (\col, (_, op, c) => case c of
                                                     Canonical _ v => MkLiteralBound col op True v
                                                     Syntactic _ v => MkLiteralBound col op False v) cols bounded)
                               (columnsAt s rg (map fst bounded))
                  demandOf : List (LiteralBound s rg) -> (List Bits32, RangeAt, ReadProbe) -> Outcome (SeekDemand s)
                  demandOf lits (cs, rgc, p) = andThen (columnsAt s rg cs) (\eqs => andThen (rangeAt rgc) (\ranged => mapOutcome (\ord =>
                                       let rawDemand = MkSeekDemand rg eqs ranged ord
                                                         (ReadsColumns p (returned reach (allColumns (atomOf a)))) origin node lits BtreeSeek
                                           keyCovered = keyed cs || (not (isNil lits) && served partialKeys (shapeOf rawDemand))
                                        in if keyCovered then rawDemand
                                             else let (eqs', ranged', ord', dropped) = fitProbe s eqs ranged ord
                                                      p' = { residual := sortedBits (p.residual ++ map columnAt dropped) } p
                                                   in MkSeekDemand rg eqs' ranged' ord'
                                                        (ReadsColumns p' (returned reach (allColumns (atomOf a)))) origin node lits BtreeSeek)
                                       (mapOutcome (\cols => zip cols (map snd (orderFor p.outer))) (columnsAt s rg (map fst (orderFor p.outer))))))
                  ginDemandOf : NonEmpty (Bits32, GinKind) -> Outcome (SeekDemand s)
                  ginDemandOf (MkNonEmpty (c0, gk0) gs) = andThen (columnsAt s rg (c0 :: map fst gs)) (\cols => case cols of
                    (col0 :: restCols) =>
                      Done (MkSeekDemand rg [col0] NoRange []
                              (ReadsColumns (MkReadProbe region (atomPosition a) BoundAlone []) (returned reach (allColumns (atomOf a))))
                              origin node [] (GinSeek gk0 (zip restCols (map snd gs))))
                    [] => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel))))
                  sumFieldDemandOf : (ProbeOuter, (Bits32, Desc.Name, Desc.Name)) -> Outcome (SeekDemand s)
                  sumFieldDemandOf (outer, (c, tg, fl)) = andThen (columnsAt s rg [c]) (\cols => case cols of
                    [col] =>
                      Done (MkSeekDemand rg [col] NoRange []
                              (ReadsColumns (MkReadProbe region (atomPosition a) outer []) (returned reach (allColumns (atomOf a))))
                              origin node [] (SumFieldSeek tg fl))
                    _ => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation rel))))
               in if not (isNil texts) && not (keyed allOtherSeek || sfKeyed || any (\(cs, _, _) => keyed cs) probes)
                    then andThen (columnsAt s rg (sortedBits texts)) (\named =>
                           case map (\c => MkRefusal (InDescription node) (UndigestedText rel (columnText s c))) named of
                             [] => Done []
                             (x :: xs) => Refused (MkNonEmpty x xs))
                    else andThen boundsOf (\lits =>
                           andThen (gatherAll (demandOf lits) probes) (\btrees =>
                           andThen (gatherAll ginDemandOf ggs) (\gins =>
                           mapOutcome ((btrees ++ gins) ++) (gatherAll sumFieldDemandOf allSfs)))))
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
wholeReads deps f = go (length (atomsOf f)) (closeReached deps f (length (atomsOf f)) (filter (bindsFrom deps f []) (atomsOf f)))
  where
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
          andB (bindsFrom deps f (atomProbeClasses f b) a)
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
        let rest = go k (closeReached deps f (length (atomsOf f)) (a :: reached)) in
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
      Table q => mapOutcome (\(rg, _) => [MkSeekDemand rg [] NoRange [] (ReadsColumns (MkReadProbe region (cast i) BoundAlone []) (allColumns atom)) origin at [] BtreeSeek])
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
    walksInOrder ReadsAny ds = any (\d => not (isNil d.orderCols)) ds
    walksInOrder ReadsAll _ = False
    walksInOrder (ReadsExists _) _ = False

    -- the relations of the demands binding no equality column on an atom NOT reached by any keyed probe: under
    -- ReadsFirst/ReadsAny with walksInOrder, the walk reads only its limit's rows (never pays for a declared whole
    -- scan); otherwise each unkeyed atom's BoundAlone walk is a whole read that pays for `.scans(...)`, while stale
    -- `.scans(Rel)` on keyed-reached atoms is refused `UnusedScan`.
    unboundFor : Reach -> List Bits32 -> List (SeekDemand s) -> List QualName
    unboundFor reach keyed ds =
      if walksInOrder reach ds then []
      else nub (map (\d => declName (envOf s) d.demandRel) (filter isUnkeyedWhole ds))
      where
        isUnkeyedWhole : SeekDemand s -> Bool
        isUnkeyedWhole d = isNil d.eqCols && case d.fetch of
          ReadsColumns p _ => not (elem p.atom keyed)
          TargetRow => False

    merged : List (TermReads s) -> TermReads s
    merged ts = MkTermReads (concatMap (.demands) ts) (concatMap (.wholes) ts)

    entryReads : (Nat, RegionEntry (whole rg)) -> Outcome (TermReads s)
    entryReads (k, e) = case e.closure of
      Consistent f => andThen (demandsOfRegion s deps origin at k e.want e.reach f) $ \ds =>
        let keyed = keyedAtoms deps f
            ws = nub (map snd (if walksInOrder e.reach ds then [] else wholeReads deps f)) in
        case filter undeclared ws of
          [] => Done (MkTermReads ds (nub (ws ++ unboundFor e.reach keyed ds)))
          (w :: ws') => Refused (neMap (\rel => MkRefusal (InDescription at) (UndeclaredScan origin.declName rel)) (MkNonEmpty w ws'))
      EmptyRegion e => mapOutcome (\ds => MkTermReads ds (unboundFor ReadsAll [] ds)) (walks s deps origin at k (emptyAtoms e))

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
probesOf (_ :: ds) (Lost ss) region atom = probesOf ds ss region atom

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
    keyed : Grizzle.Logical.Write.ChangeOp -> Bool
    keyed (InsertOp FirstWriterWins) = True
    keyed (InsertOp RefuseConflict) = False
    keyed PutOp = True
    keyed UpdateOp = True
    keyed DeleteOp = True
    keyed (DeleteUnderOp _) = True

    keyProbe : (Change r ls) -> Outcome (List (SeekDemand s))
    keyProbe c =
      if keyed c.op
        then case relRefKeys c.target of
               -- a delete under a key seeks the target's key by its lead alone, or by its declared secondary columns
               MkNonEmpty pk _ =>
                 let q = relRefName c.target in
                 case relationNamed s q of
                   Missing => Internal (MkIce InAnalysisIndex (Disagreed DemandUnheld (SubjectRelation q)))
                   Found rg => mapOutcome (\eqs => [MkSeekDemand rg eqs NoRange [] TargetRow w.path w.at [] BtreeSeek])
                                (columnsAt s rg (sortedBits (map cast (seekOf c.op (neToList pk)))))
        else Done []
      where
        seekOf : Grizzle.Logical.Write.ChangeOp -> List Nat -> List Nat
        seekOf (DeleteUnderOp UnderPrimaryLead) pk = take (length (attributes c.inputHeading)) pk
        seekOf (DeleteUnderOp (UnderSecondaryCols cols)) _ = neToList cols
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
