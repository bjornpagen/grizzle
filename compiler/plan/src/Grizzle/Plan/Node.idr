||| The physical plan of one statement: its join problems (regions of at most eight relations, PostgreSQL's collapse
||| limits), the fenced sub-problems beside them, each join's method and inner side, each relation's scan, and the
||| plan's worst-case row bound, delivered order and cost. One `PlanEntry h` is printed twice, as SQL and as complete
||| pg_plan_advice (Plan.Project), so the two cannot disagree.
|||
||| Costs are proved worst-case bounds, never estimates: `PlanCost` is lexicographic, its asymptotic class first, so the
||| plan chosen is the best one for every parameter value (the generic plan PostgreSQL caches under
||| `force_generic_plan`).
module Grizzle.Plan.Node

import Data.Bits
import Data.List
import Data.List1
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Refusal
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The analyses' proofs a plan carries, at quantity 0. Each is named once here, so the plan package states which
-- proof it consumes in one spot.

||| Analysis.Index's proof that a keyed seek runs on index `ix`, covering its bound columns: one planned seek of the
||| installation's index plan `ip` (the plan every scan of the statement is indexed by, so no scan proves its seek
||| against another plan), whose index is `ix`.
public export
record SeekProof (0 ip : IndexPlan) (ix : Index) where
  constructor MkSeekProof
  0 demand : SeekDemand
  0 seek : PlannedSeek ip demand
  0 isIndex : seekIndex seek = ix

||| Analysis.Closure's proof that a result's rows are distinct (its output terms hold a key of the region).
public export
record DistinctProof where
  constructor MkDistinctProof
  0 q : SomeRel
  0 sub : SomeRel
  0 at : RegionAt q sub
  0 outs : List (RegionTerm q at)
  0 unique : UniqueOutput q at outs

-- ---------------------------------------------------------------------------------------------------------------
-- Relation sets: bit i stands for the region's relation i, over an Integer, so a region of any width (before fencing)
-- has exact sets; `top` bounds the members (every member is below it), so walking a set takes O(top) and every
-- other operation is one integer operation.

public export
record RelSet where
  constructor MkRelSet
  mask : Integer
  top : Nat

export
Eq RelSet where
  a == b = a.mask == b.mask

export
Ord RelSet where
  compare a b = compare a.mask b.mask

export
noRels : RelSet
noRels = MkRelSet 0 0

export
single : Nat -> RelSet
single i = MkRelSet (bit i) (S i)

export
union : RelSet -> RelSet -> RelSet
union a b = MkRelSet (a.mask .|. b.mask) (max a.top b.top)

export
inter : RelSet -> RelSet -> RelSet
inter a b = MkRelSet (a.mask .&. b.mask) (min a.top b.top)

export
without : RelSet -> RelSet -> RelSet
without a b = MkRelSet (xor a.mask (a.mask .&. b.mask)) a.top

export
isNone : RelSet -> Bool
isNone a = a.mask == 0

export
subsetOf : RelSet -> RelSet -> Bool
subsetOf a b = (a.mask .&. b.mask) == a.mask

export
disjoint : RelSet -> RelSet -> Bool
disjoint a b = (a.mask .&. b.mask) == 0

export
member : Nat -> RelSet -> Bool
member i a = testBit a.mask i

||| 0, 1, ..., n - 1.
export
natsBelow : Nat -> List Nat
natsBelow n = go n []
  where
    go : Nat -> List Nat -> List Nat
    go Z acc = acc
    go (S k) acc = go k (k :: acc)

||| The members of a set, ascending.
export
members : RelSet -> List Nat
members a = filter (\i => member i a) (natsBelow a.top)

||| The members of a set among relations 0 .. n - 1, ascending.
export
membersBelow : Nat -> RelSet -> List Nat
membersBelow n a = filter (\i => member i a) (natsBelow (min n a.top))

export
fromMembers : List Nat -> RelSet
fromMembers = foldl (\s, i => union s (single i)) noRels

||| All relations 0 .. n - 1: one integer.
export
allRels : Nat -> RelSet
allRels n = MkRelSet (bit n - 1) n

export
setSize : RelSet -> Nat
setSize a = length (members a)

||| The least member: `Missing` for the empty set.
export
leastMember : RelSet -> Lookup Nat
leastMember a = findFirst (\i => member i a) (natsBelow a.top)

-- ---------------------------------------------------------------------------------------------------------------
-- Worst-case bounds.

||| The asymptotic class of a plan's work, in the order PlanCost compares first: O(1); O(log n) per key seek driven by
||| a bounded number of probes; output-sensitive (every table touched through an index seek, O(log n) per row
||| produced); a full scan; n log n (a sort or n probes of an index over an unbounded input); super-linear (an
||| unindexed nested loop over two unbounded inputs).
public export
data Growth = OConst | OLogSeek | OOutputSeek | OFullScan | ONLogN | OSuperLinear

export
growthRank : Growth -> Nat
growthRank OConst = 0
growthRank OLogSeek = 1
growthRank OOutputSeek = 2
growthRank OFullScan = 3
growthRank ONLogN = 4
growthRank OSuperLinear = 5

export
Eq Growth where
  a == b = growthRank a == growthRank b

export
maxGrowth : Growth -> Growth -> Growth
maxGrowth a b = if growthRank a >= growthRank b then a else b

||| Analysis.Bounds' CardBound bounds a row count by `factor * prod |$a| * N^tables` (N the largest table, `tables`
||| a non-negative rational exponent from the AGM bound). Bounded independently of every table's size: no N factor.
export
isBounded : CardBound -> Bool
isBounded b = b.tables.num == 0

||| Bounded by a constant alone.
export
isConstantBound : CardBound -> Bool
isConstantBound b = andB (isBounded b) (isNil b.arrays)

-- ---------------------------------------------------------------------------------------------------------------
-- Columns and orders.

||| A column `col` of the relation occurrence `occurrence`, read in a region through its relation `rel` (the
||| occurrence's own relation, or the fence that exposes it). Fencing changes `rel` only, so a column's identity is
||| its occurrence and name.
public export
record ColRef where
  constructor MkColRef
  rel : Nat
  occurrence : Bits32
  col : SqlIdent

export
Eq ColRef where
  a == b = andB (a.occurrence == b.occurrence) (a.col == b.col)

sortDirEq : SortDir -> SortDir -> Bool
sortDirEq SortAsc SortAsc = True
sortDirEq SortDesc SortDesc = True
sortDirEq _ _ = False

public export
record SortKey where
  constructor MkSortKey
  column : ColRef
  dir : SortDir

export
Eq SortKey where
  a == b = andB (a.column == b.column) (sortDirEq a.dir b.dir)

||| `isOrderPrefix want have`: rows ordered by `have` are ordered by `want`.
export
isOrderPrefix : List SortKey -> List SortKey -> Bool
isOrderPrefix [] _ = True
isOrderPrefix (_ :: _) [] = False
isOrderPrefix (w :: ws) (h :: hs) = andB (w == h) (isOrderPrefix ws hs)

-- ---------------------------------------------------------------------------------------------------------------
-- Scans. Bitmap scans and TID scans have no constructor: no OR shape needs a BitmapOr, and a delete by the current
-- row (`WHERE CURRENT OF`) is a write function's statement, not a join problem.

||| A fence's kind: a CTE `WITH q_k AS MATERIALIZED`, planned once; or `LATERAL (... OFFSET 0) AS q_k`, re-run per
||| row of the parent relations whose columns its probes read (its scan's `needs`, the one spot they are stated, so
||| renumbering a region never leaves a stale copy).
public export
data FenceKind = MaterializedCte | LateralOffsetZero

export
isLateral : FenceKind -> Bool
isLateral LateralOffsetZero = True
isLateral MaterializedCte = False

||| What a region's relation reads: a table, the rows of a relation parameter (`unnest` of its column arrays, as the
||| lowering spells them), or a write function's captured
||| delta of a relation (`unnest(<variable>)`, Name's delta variable, spelled by the region builder), each a relation
||| occurrence with a statement-unique `occurrence` from which its alias is spelled (Name), so no advice target ever
||| needs an occurrence number and none can match a callee's query; or fence `fence` of the problem, read under its
||| plan name.
public export
data RelSource : Type where
  TableRel : (occurrence : Bits32) -> (relation : QualName) -> (spelled : QualIdent) -> RelSource
  ParamArrays : (occurrence : Bits32) -> (arrays : List1 (SqlExpr NotNull)) -> RelSource
  DeltaRows : (occurrence : Bits32) -> (variable : SqlIdent) -> RelSource
  FencedRel : (fence : Nat) -> RelSource
  ||| Another installation's export `view`, read as `(SELECT * FROM view AS q_<occurrence> OFFSET 0) AS g_<occurrence>`:
  ||| OFFSET 0 keeps it from being pulled up into the consumer's join problem (g_<occurrence> is one relation there), the
  ||| security_barrier view stays a subquery planned under q_<occurrence>, and `advice`, the exporter's advice for the
  ||| view's own query (targets relative to it), is printed re-rooted under q_<occurrence>.
  ImportView : (occurrence : Bits32) -> (view : QualIdent) -> (advice : List AdviceItem) -> RelSource

||| What an index seek's bound columns reach: a unique key (at most one row per probe); a non-unique prefix whose rows
||| are all output (every predicate of the relation is in the seek); a prefix whose rows a residual predicate filters;
||| or an ordered walk of the whole index.
public export
data SeekShape = KeySeek | PrefixSeek | FilteredSeek | IndexWalk

export
Eq SeekShape where
  KeySeek == KeySeek = True
  PrefixSeek == PrefixSeek = True
  FilteredSeek == FilteredSeek = True
  IndexWalk == IndexWalk = True
  _ == _ = False

||| A table's index seek in a statement planned against the index plan `ip`: its index, held as the plan's own element
||| (`member`, its position in `ip`'s indexes, so the index a scan seeks is one the DDL creates and nothing reading the
||| plan looks it up), Analysis.Index's planned seek on that very index (an index-only scan has no form until
||| Analysis.Index proves an index returns every column read), the index on the scanned table itself, the index's
||| spelled name (Ddl's), its direction and its shape.
public export
record TableSeek (0 ip : IndexPlan) (0 relation : QualName) where
  constructor MkTableSeek
  index : Index
  member : Elem index ip.indexes
  0 seek : SeekProof ip index
  0 onRelation : index.indexRel = relation
  spelled : QualIdent
  dir : SortDir
  shape : SeekShape

||| A relation's scan, by PostgreSQL's plan node, as its source admits it: a table by an index seek of its own, a
||| relation parameter's arrays or a delta by a values scan, a fence by a CTE or subquery scan of that fence, an import
||| by a subquery scan of its view. No sequential scan stands: every table is read through a planned seek, a constant
||| one included (a two-page seek, never chosen from statistics).
public export
data ScanFor : (0 ip : IndexPlan) -> (0 source : RelSource) -> Type where
  IndexScan : TableSeek ip relation -> ScanFor ip (TableRel occurrence relation table)
  ValuesScan : ScanFor ip (ParamArrays occurrence arrays)
  DeltaScan : ScanFor ip (DeltaRows occurrence variable)
  FencedScan : ScanFor ip (FencedRel fence)
  ||| Another installation's export view, read whole as a subquery under OFFSET 0 (its own plan, the exporter's).
  ViewScan : ScanFor ip (ImportView occurrence view advice)

||| One planned way to read a relation of source `source`. `needs` are the region's relations whose columns the scan's
||| bound columns read (a parameterized probe: it stands only on the inner side of a nested loop below them); `visits`
||| bounds the rows one probe reads from the index or heap before any residual predicate (Analysis.Bounds, given the
||| seek's bound columns only); `order` is the order it delivers.
public export
record Access (0 ip : IndexPlan) (0 source : RelSource) where
  constructor MkAccess
  scan : ScanFor ip source
  needs : RelSet
  visits : CardBound
  order : List SortKey

||| The class of one probe of an access: its work is the rows it visits, whatever its output. A fenced scan's class is
||| its fence plan's, which the caller passes.
export
accessGrowth : Growth -> Access ip source -> Growth
accessGrowth fenceGrowth a =
  case a.scan of
    FencedScan => fenceGrowth
    ValuesScan => OConst
    DeltaScan => OConst
    ViewScan => if isBounded a.visits then OConst else OFullScan
    IndexScan ts => case ts.shape of
      KeySeek => OLogSeek
      PrefixSeek => if isBounded a.visits then OLogSeek else OOutputSeek
      FilteredSeek => if isBounded a.visits then OLogSeek else OFullScan
      IndexWalk => OFullScan

||| Whether the scan reads heap pages beside the index.
export
fetchesHeap : Access ip source -> Bool
fetchesHeap a = case a.scan of
  IndexScan _ => True
  ValuesScan => False
  DeltaScan => False
  FencedScan => False
  ViewScan => False

||| Whether the path supports mark and restore, so a plain merge join may have it as its inner side: a btree index
||| scan not parameterized by the outer side (ExecSupportsMarkRestore; CTE, subquery and function scans do not).
export
restorable : Access ip source -> Bool
restorable a = case a.scan of
  IndexScan _ => isNone a.needs
  ValuesScan => False
  DeltaScan => False
  FencedScan => False
  ViewScan => False

-- ---------------------------------------------------------------------------------------------------------------
-- Regions: one join problem.

||| A relation of a region: its source, its heading, its columns (each its occurrence and spelled name, in the heading's
||| order; a fence's columns are those it exposes, in its select list's order) and its planned accesses, each a scan its
||| source admits.
public export
record RegionRel (0 ip : IndexPlan) where
  constructor MkRegionRel
  source : RelSource
  heading : Heading
  columns : List (Bits32, SqlIdent)
  accesses : NonEmpty (Access ip source)

||| A planned access beside the relation it reads.
public export
record RelAccess (0 ip : IndexPlan) where
  constructor MkRelAccess
  rel : RegionRel ip
  access : Access ip rel.source

||| PostgreSQL's join types grizzle plans (JOIN_INNER, JOIN_SEMI, JOIN_ANTI); outer joins do not exist.
public export
data JoinType = JoinInner | JoinSemi | JoinAnti

export
Eq JoinType where
  JoinInner == JoinInner = True
  JoinSemi == JoinSemi = True
  JoinAnti == JoinAnti = True
  _ == _ = False

||| What an edge applies: a predicate, by its ordinal in the region, or nothing (a lateral fence's reference to the
||| relations whose columns its probes read, which orders the join without a predicate of its own).
public export
data EdgePred = Predicate Nat | LateralReference

export
edgePreds : EdgePred -> List Nat
edgePreds (Predicate k) = [k]
edgePreds LateralReference = []

||| One join predicate as a hyperedge (Moerkotte and Neumann's (u, v)). For an inner join `left` and `right` split its
||| relations; for a semijoin or an antijoin `right` is exactly its inner side (one EXISTS or NOT EXISTS sub-select's
||| relations, its whole correlated predicate one edge, which nothing outside it reads) and `left` the outer
||| relations it names. `keys` are its equi-join column pairs (left, right), empty for a predicate no hash or merge
||| join can use; `keysOnly` holds when the predicate is exactly those equalities (a semijoin may then run over its
||| inner side made unique).
public export
record Edge where
  constructor MkEdge
  kind : JoinType
  left : RelSet
  right : RelSet
  pred : EdgePred
  keys : List (ColRef, ColRef)
  keysOnly : Bool
  hashable : Bool
  mergeable : Bool

||| A predicate over one relation, applied at its scan: `pred` is its ordinal.
public export
record LocalPred where
  constructor MkLocalPred
  pred : Nat
  rel : Nat

||| How many of a region's rows the statement keeps: all, or the first rows of its wanted order up to an int8 term (a
||| literal or a parameter, as the lowering spells it).
public export
data RowLimit = AllRows | FirstRows (SqlExpr NotNull)

||| Whether the statement's result is a set its region proves (duplicates are a bug), a set the statement makes by
||| removing duplicates (`SELECT DISTINCT`: a set head whose region's rows may repeat), or a bag.
public export
data RowsKind = SetRows | DedupedRows | BagRows

||| A disjoint split preserves its input's multiplicity. Rules may overlap, so their union removes duplicates.
public export
data ArmRows = ArmSet | ArmBag | RuleSet

public export
armRowsKind : ArmRows -> RowsKind
armRowsKind ArmSet = SetRows
armRowsKind ArmBag = BagRows
armRowsKind RuleSet = DedupedRows

export
unionKind : ArmRows -> UnionKind
unionKind RuleSet = UnionDistinct
unionKind ArmSet = UnionAll
unionKind ArmBag = UnionAll

||| One join problem. `rels` holds at most eight relations once fenced (Plan.Enumerate.partitionFences); `want` is the
||| order the statement must deliver, empty for none; `constants` are the predicates over no relation (parameters
||| alone), applied in the outermost WHERE. `rowsOf s p` is Analysis.Bounds' worst-case bound (AGM, over the region's
||| facts) of the rows of the relations `s` joined, per binding of the columns of the relations `p` (no relation of
||| `p` in `s`): the region builder fills it from `boundOf`, so every subset the enumeration forms takes the tightest
||| proved bound. Semijoin and antijoin inner sides are never in an `s` it is asked about: their rows are filters.
public export
record JoinRegion (0 ip : IndexPlan) where
  constructor MkJoinRegion
  output : Heading
  rowsOf : RelSet -> RelSet -> CardBound
  rels : List (RegionRel ip)
  edges : List Edge
  locals : List LocalPred
  constants : List Nat
  want : List SortKey
  limit : RowLimit
  rowsKind : RowsKind

export
regionWidth : JoinRegion ip -> Nat
regionWidth r = length r.rels

||| The access `k` of relation `rel`, beside its relation.
export
accessOf : JoinRegion ip -> Nat -> Nat -> Lookup (RelAccess ip)
accessOf r rel k = case indexList rel r.rels of
  Found rr => mapLookup (MkRelAccess rr) (indexList k (neToList rr.accesses))
  Missing => Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Fences: a region past eight relations is split into fenced sub-problems, each its own join problem planned under its
-- own `@plan_name`.

||| A fenced sub-problem. `name` is its statement-unique plan name ordinal (Name spells it; PostgreSQL 19 plans a
||| CTE under its CTE name and a subquery under its alias, unchanged when unique, planner.c choose_plan_name). It
||| exposes every column of its relation occurrences, each by its occurrence and name, column n of its select list
||| spelled by Name's fence column n (two occurrences may share a column name).
public export
record Fence (0 ip : IndexPlan) where
  constructor MkFence
  kind : FenceKind
  name : Bits32
  region : JoinRegion ip
  exposes : List (Bits32, SqlIdent)

||| A statement's join problems: the top region and its fences, fence i reading only fences below i.
public export
record Problem (0 ip : IndexPlan) where
  constructor MkProblem
  top : JoinRegion ip
  fences : List (Fence ip)

-- ---------------------------------------------------------------------------------------------------------------
-- The plan.

||| PostgreSQL's six join methods, each named by the advice tag that requests it on the join's inner side.
public export
data JoinMethod
  = HashJoin
  | NestedLoopPlain
  | NestedLoopMaterialize
  | NestedLoopMemoize
  | MergeJoinPlain
  | MergeJoinMaterialize

||| The method's rank in PlanCost: a plain parameterized nested loop first (no materialization), then a hash join, a
||| plain merge join, then the materializing forms.
export
methodCost : JoinMethod -> Nat
methodCost NestedLoopPlain = 0
methodCost HashJoin = 1
methodCost MergeJoinPlain = 2
methodCost NestedLoopMemoize = 3
methodCost NestedLoopMaterialize = 4
methodCost MergeJoinMaterialize = 5

||| Every join method, the list the enumeration filters by `methodViable`.
public export
joinMethods : List JoinMethod
joinMethods = [NestedLoopPlain, HashJoin, MergeJoinPlain, NestedLoopMemoize, NestedLoopMaterialize, MergeJoinMaterialize]

export
Eq JoinMethod where
  a == b = methodCost a == methodCost b

||| What a join is: an inner join; an antijoin; a semijoin run directly (SEMIJOIN_NON_UNIQUE); or an inner join over
||| the semijoin's inner side made unique, that side the join's inner or outer side (SEMIJOIN_UNIQUE names the
||| made-unique side either way, pg_plan_advice's pgpa_semijoin_permits_join).
public export
data JoinShape = ShapeInner | ShapeAnti | ShapeSemi | ShapeSemiUniqueInner | ShapeSemiUniqueOuter

export
shapeCode : JoinShape -> Nat
shapeCode ShapeInner = 0
shapeCode ShapeAnti = 1
shapeCode ShapeSemi = 2
shapeCode ShapeSemiUniqueInner = 3
shapeCode ShapeSemiUniqueOuter = 4

export
Eq JoinShape where
  a == b = shapeCode a == shapeCode b

export
madeUnique : JoinShape -> Bool
madeUnique ShapeSemiUniqueInner = True
madeUnique ShapeSemiUniqueOuter = True
madeUnique _ = False

||| A join problem's plan: a scan of relation `rel` by its planned access number `access` (so a plan can only scan by a
||| planned access), or a join of an outer and an inner side by a method, applying predicates `preds` (their
||| ordinals).
public export
data JoinPlan : Type where
  Scan : (rel : Nat) -> (access : Nat) -> JoinPlan
  Join : JoinMethod -> JoinShape -> (preds : List Nat) -> (outer : JoinPlan) -> (inner : JoinPlan) -> JoinPlan

||| The relations a plan reads.
export
relsOf : JoinPlan -> RelSet
relsOf (Scan r _) = single r
relsOf (Join _ _ _ o i) = union (relsOf o) (relsOf i)

||| The relations in preorder, by an accumulator (linear).
export
preorderRels : JoinPlan -> List Nat
preorderRels p = go p []
  where
    go : JoinPlan -> List Nat -> List Nat
    go (Scan r _) acc = r :: acc
    go (Join _ _ _ o i) acc = go o (go i acc)

||| A plan's structural code: every scan's relation and access, every join's method and shape, in preorder with the
||| join marked, so two plans have one code exactly when they are one plan (the last tie-break).
export
planCode : JoinPlan -> List Nat
planCode p = go p []
  where
    go : JoinPlan -> List Nat -> List Nat
    go (Scan r k) acc = 0 :: r :: k :: acc
    go (Join m sh _ o i) acc = 1 :: methodCost m :: shapeCode sh :: go o (go i acc)

||| What runs above a region's join plan: nothing, or a sort to the wanted order (only where no join order delivers
||| it; incremental sort is never relied on).
public export
data TopSort = Unsorted | SortTo (List1 SortKey)

||| PlanCost, compared lexicographically: the asymptotic class; the largest worst-case row bound of any input or
||| intermediate result (by compareBound, so N^(3/2) beats N^2 within one class); the passes over unbounded inputs;
||| the work bounded by constants; the scans that fetch heap pages; materializations (hash builds, Materialize,
||| Memoize, made-unique sides, sorts); the methods' rank; and the plan's structural code, so equal costs still give
||| one plan.
public export
record PlanCost where
  constructor MkPlanCost
  growth : Growth
  worstRows : CardBound
  unboundedPasses : Nat
  cappedWork : Nat
  heapFetches : Nat
  materializations : Nat
  methodRank : Nat
  tieBreak : List Nat

compareNats : List Nat -> List Nat -> Ordering
compareNats [] [] = EQ
compareNats [] (_ :: _) = LT
compareNats (_ :: _) [] = GT
compareNats (x :: xs) (y :: ys) = case compare x y of
  EQ => compareNats xs ys
  o => o

thenCompare : Ordering -> Ordering -> Ordering
thenCompare EQ o = o
thenCompare o _ = o

export
compareCost : PlanCost -> PlanCost -> Ordering
compareCost a b =
  thenCompare (compare (growthRank a.growth) (growthRank b.growth))
    (thenCompare (compareBound a.worstRows b.worstRows)
      (thenCompare
        (compareNats [a.unboundedPasses, a.cappedWork, a.heapFetches, a.materializations, a.methodRank]
                     [b.unboundedPasses, b.cappedWork, b.heapFetches, b.materializations, b.methodRank])
        (compareNats a.tieBreak b.tieBreak)))

||| The larger of two bounds by compareBound.
export
largerBound : CardBound -> CardBound -> CardBound
largerBound a b = case compareBound a b of
  LT => b
  _ => a

||| A predicate or output column of a statement, spelled only once the occurrences' columns are bound, after
||| partitioning, by the region that applies it (Plan.Project): `reads` are the occurrences whose columns it reads,
||| each with its columns' names in its heading's order, and `spelling cols` its SQL with `cols o p` the column at
||| attribute position `p` of occurrence `o` as that region reaches it: `g_<o>.col` on its own relation, `q_k.c_n`
||| through the fence exposing it, the enclosing region's alias for a lateral fence's provider. Plan.Project binds
||| every named column of every occurrence of `reads` by its name before it spells, so `cols` answers exactly the
||| positions of those headings.
public export
record Spell where
  constructor MkSpell
  reads : List (Bits32, List SqlIdent)
  spelling : (Bits32 -> Nat -> Outcome (SqlExpr NotNull)) -> Outcome (SqlExpr NotNull)

||| The SQL a statement prints from, one for its top region and every fence: each predicate by its ordinal (an edge's
||| or local predicate's `Predicate k`, wherever partitioning put it) and the output columns, each a Spell.
public export
record RegionSql where
  constructor MkRegionSql
  preds : List Spell
  select : List (SqlIdent, Spell)

||| Why a join plan is not a lowering of its region (Plan.Select's validatePlan reports these; any one is an internal
||| compiler error, since the enumeration only builds valid plans).
public export
data Mismatch
  = LeavesDiffer (List Nat) (List Nat)
  | AccessMissing Nat Nat
  | PredicateLost Nat
  | PredicateTwice Nat
  | PredicateAtWrongJoin Nat
  | LocalOutOfRegion Nat
  | JoinShapeWrong (List Nat)
  | MethodNotViable JoinMethod
  | ProbeUnbound Nat

insertNat : Nat -> List Nat -> List Nat
insertNat x [] = [x]
insertNat x (y :: ys) = if x <= y then x :: y :: ys else y :: insertNat x ys

sortNats : List Nat -> List Nat
sortNats = foldr insertNat []

countOf : Nat -> List Nat -> Nat
countOf k = length . filter (== k)

||| The edge applying predicate k, if any.
edgeOf : JoinRegion ip -> Nat -> Lookup Edge
edgeOf r k = findFirst (\e => elem k (edgePreds e.pred)) r.edges

||| Whether a join of shape `sh` with outer relations `so` and inner `si` may apply edge e: an inner edge where its
||| relations first meet; a semijoin or antijoin edge with its whole inner side on the join's inner side (on its outer
||| side when made unique there) and its outer relations on the other.
appliesHere : Edge -> JoinShape -> RelSet -> RelSet -> Bool
appliesHere e sh so si =
  let es = union e.left e.right
      s = union so si
   in case e.kind of
        JoinInner => andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))
        JoinSemi => case sh of
          ShapeSemi => andB (e.right == si) (subsetOf e.left so)
          ShapeSemiUniqueInner => andB e.keysOnly (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB e.keysOnly (andB (e.right == so) (subsetOf e.left si))
          _ => False
        JoinAnti => case sh of
          ShapeAnti => andB (e.right == si) (subsetOf e.left so)
          _ => False

||| The edges with one side on each side of a join.
export
edgesAcross : JoinRegion ip -> RelSet -> RelSet -> List Edge
edgesAcross r so si =
  filter (\e => andB (not (isNone e.left)) (andB (not (isNone e.right))
                   (orB (andB (subsetOf e.left so) (subsetOf e.right si))
                        (andB (subsetOf e.left si) (subsetOf e.right so))))) r.edges

||| Whether a plan may be a plain merge join's inner side: a scan whose path supports mark and restore.
export
restorableInner : JoinRegion ip -> JoinPlan -> Bool
restorableInner r (Scan rel k) = case accessOf r rel k of
  Found a => restorable a.access
  Missing => False
restorableInner _ (Join _ _ _ _ _) = False

||| The relations whose columns a plan's probes read.
export
needsOf : JoinRegion ip -> JoinPlan -> RelSet
needsOf r (Scan rel k) = case accessOf r rel k of
  Found a => a.access.needs
  Missing => noRels
needsOf r (Join _ _ _ x y) = union (needsOf r x) (needsOf r y)

||| The relations of a plan whose rows it outputs: all but the semijoin and antijoin inner sides it filters by.
export
outputRels : JoinPlan -> RelSet
outputRels (Scan r _) = single r
outputRels (Join _ ShapeInner _ o i) = union (outputRels o) (outputRels i)
outputRels (Join _ ShapeSemiUniqueOuter _ _ i) = outputRels i
outputRels (Join _ _ _ o _) = outputRels o

||| The order a valid join plan delivers: its outer-most scan's access order, kept through nested loops and merge
||| joins (both preserve their outer side's order), lost at a hash join and above an outer side made unique.
export
deliveredOrder : JoinRegion ip -> JoinPlan -> List SortKey
deliveredOrder r (Scan rel k) = case accessOf r rel k of
  Found a => a.access.order
  Missing => []
deliveredOrder r (Join m sh _ o _) =
  case (m, sh) of
    (HashJoin, _) => []
    (_, ShapeSemiUniqueOuter) => []
    _ => deliveredOrder r o

||| Whether both sides of a merge join deliver the order of an edge's keys (outer side by its columns, inner by its),
||| so PostgreSQL sorts neither (a sort would change the outer side's delivered order).
inKeyOrderOf : JoinRegion ip -> JoinPlan -> JoinPlan -> RelSet -> Edge -> Bool
inKeyOrderOf r o i so e =
  let ks = if subsetOf e.left so then e.keys else map (\kv => (snd kv, fst kv)) e.keys
   in andB (isOrderPrefix (map (\c => MkSortKey c SortAsc) (map fst ks)) (deliveredOrder r o))
           (isOrderPrefix (map (\c => MkSortKey c SortAsc) (map snd ks)) (deliveredOrder r i))

||| The viability of a method, the one test the enumeration generates by and the validator checks by: no made-unique
||| inner side is probed (PostgreSQL never parameterizes one); a probed inner side only below a plain or memoizing
||| nested loop (Memoize only with a hashable key and every parameter of the inner side, the relations its probes read
||| outside itself, from the outer side's output); a hash join only
||| with a hashable equi-join key; a merge join only with a mergeable one whose order both sides deliver; a plain merge
||| join only over a restorable inner scan.
export
methodViable : JoinRegion ip -> JoinMethod -> JoinShape -> JoinPlan -> JoinPlan -> Bool
methodViable r m sh o i =
  let params = without (needsOf r i) (relsOf i)
      probed = not (disjoint params (relsOf o))
      across = edgesAcross r (relsOf o) (relsOf i)
      hashOk = any (\e => andB e.hashable (not (isNil e.keys))) across
      mergeOk = any (\e => andB e.mergeable (not (isNil e.keys))) across
      ordered = any (inKeyOrderOf r o i (relsOf o)) (filter (\e => andB e.mergeable (not (isNil e.keys))) across)
   in if andB (sh == ShapeSemiUniqueInner) probed then False else case m of
        NestedLoopPlain => True
        NestedLoopMemoize => andB probed (andB hashOk (subsetOf params (outputRels o)))
        NestedLoopMaterialize => not probed
        HashJoin => andB (not probed) hashOk
        MergeJoinMaterialize => andB (not probed) (andB mergeOk ordered)
        MergeJoinPlain => andB (not probed) (andB mergeOk (andB ordered (restorableInner r i)))

||| A join's shape is one its edges admit: a semijoin or antijoin shape only where such an edge applies, an inner
||| shape only where none does.
export
shapeAdmitted : JoinRegion ip -> JoinShape -> RelSet -> RelSet -> Bool
shapeAdmitted r sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross r so si)
   in case sh of
        ShapeInner => isNil special
        _ => any (\e => appliesHere e sh so si) special

||| Every mismatch of a join plan, `avail` holding the relations whose columns a parameterized probe below may read (the
||| outer sides of the nested loops above it), with every predicate application collected for the count check.
mismatchesBelow : JoinRegion ip -> RelSet -> JoinPlan -> (List Mismatch, List Nat)
mismatchesBelow r avail (Scan rel k) =
  case indexList rel r.rels of
    Missing => ([AccessMissing rel k], [])
    Found rr => case indexList k (neToList rr.accesses) of
      Missing => ([AccessMissing rel k], [])
      Found a =>
        ( (if subsetOf a.needs avail then [] else [ProbeUnbound rel])
        , map (.pred) (filter (\l => l.rel == rel) r.locals) )
mismatchesBelow r avail (Join m sh ps o i) =
  let so = relsOf o
      si = relsOf i
      (mo, po) = mismatchesBelow r avail o
      (mi, pi) = mismatchesBelow r (if orB (m == NestedLoopPlain) (m == NestedLoopMemoize) then union avail (outputRels o) else avail) i
      here = concatMap (\k => case edgeOf r k of
                                Found e => if appliesHere e sh so si then [] else [PredicateAtWrongJoin k]
                                Missing => [PredicateAtWrongJoin k]) ps
      shaped = if shapeAdmitted r sh so si then [] else [JoinShapeWrong ps]
      viable = if methodViable r m sh o i then [] else [MethodNotViable m]
   in (mo ++ mi ++ here ++ shaped ++ viable, po ++ pi ++ ps)

||| Every mismatch of a join plan against its region: its leaves are the region's relations, once each, each scanned by
||| a planned access (one its source admits, by its type); every edge and local predicate is applied exactly once, where
||| it may be (so no semijoin is lost to an inner join's duplicates); every method is viable; every probe runs below the
||| nested loop whose outer side binds it.
export
planMismatches : JoinRegion ip -> JoinPlan -> List Mismatch
planMismatches r p =
  let n = regionWidth r
      expected = natsBelow n
      found = sortNats (preorderRels p)
      leaves = if found == expected then [] else [LeavesDiffer expected found]
      (below, applied) = mismatchesBelow r noRels p
      strays = map (\l => LocalOutOfRegion l.pred) (filter (\l => not (l.rel < n)) r.locals)
      ordinals = concatMap (\e => edgePreds e.pred) r.edges ++ map (.pred) r.locals
      counts = concatMap (\k => case countOf k applied of
                                   Z => [PredicateLost k]
                                   S Z => []
                                   _ => [PredicateTwice k]) ordinals
   in leaves ++ below ++ strays ++ counts

||| A join plan is a valid lowering of its region: decided by `planMismatches`, held at quantity 0 by the plans that
||| are printed.
public export
ValidLowering : JoinRegion ip -> JoinPlan -> Type
ValidLowering r p = isNil (planMismatches r p) = True

||| One region's chosen plan: the plan, valid for its region at quantity 0, what runs above it, its worst-case rows,
||| the order it delivers and its cost.
public export
record RegionPlan (0 ip : IndexPlan) where
  constructor MkRegionPlan
  region : JoinRegion ip
  plan : JoinPlan
  0 valid : ValidLowering region plan
  sort : TopSort
  rows : CardBound
  ordering : List SortKey
  cost : PlanCost

||| A fence's chosen plan beside its fence.
public export
record FencePlan (0 ip : IndexPlan) where
  constructor MkFencePlan
  fence : Fence ip
  chosen : RegionPlan ip

||| One planned problem with output heading h: its top region's plan, its SQL, and its fences' plans.
public export
record ProblemPlan (0 ip : IndexPlan) (h : Heading) where
  constructor MkProblemPlan
  top : RegionPlan ip
  0 heads : top.region.output = h
  sql : RegionSql
  fences : List (FencePlan ip)

||| A statement's plan with output heading h: one problem, a union of rules, or the disjoint arms of a semijoin (C-OPT's
||| split: `σ_p1 L; σ_¬p1∧p2 L; ...; σ_¬p.. (L ⋉ A); σ_¬p.. ((L ▷ A) ⋉ B); ...`, each left row in exactly one arm with
||| its multiplicity, so UNION ALL is exact for a bag), each arm printed `SELECT ... FROM (arm OFFSET 0) AS q_<name>`
||| and planned and advised under its own plan name, the union ordered by its output labels `order`. An EXISTS under OR would stay a SubPlan run per outer row
||| (pull_up_sublinks_qual_recurse recurses only through AND), so no plan ever prints one.
public export
data PlanNode : (0 ip : IndexPlan) -> Heading -> Type where
  OneProblem : ProblemPlan ip h -> PlanNode ip h
  UnionArms : (arms : List1 (Bits32, ProblemPlan ip h)) -> (order : List (SqlIdent, SortDir)) -> (rowsKind : ArmRows)
              -> PlanNode ip h

||| Every problem of a plan, each with the plan name it is planned under: none for a single problem, its arm's for an
||| arm.
public export
data ArmName = NoArm | ArmNamed Bits32

export
problemsOf : PlanNode ip h -> List (ArmName, ProblemPlan ip h)
problemsOf (OneProblem p) = [(NoArm, p)]
problemsOf (UnionArms arms _ _) = map (\np => (ArmNamed (fst np), snd np)) (forget arms)

||| The rows kind of a statement: its top region's, its union's, or the split semijoin's left side's.
public export
topRowsKind : PlanNode ip h -> RowsKind
topRowsKind (OneProblem p) = p.top.region.rowsKind
topRowsKind (UnionArms _ _ rk) = armRowsKind rk

||| Whether a plan's rows are a set: by Analysis.Closure's proof that they are distinct, or a bag.
public export
data RowsDistinct : RowsKind -> Type where
  RowsAreDistinct : (0 p : DistinctProof) -> RowsDistinct SetRows
  ||| The statement removes duplicates itself: distinct by its DISTINCT, no proof of the region's.
  RowsDeduped : RowsDistinct DedupedRows
  RowsMayRepeat : RowsDistinct BagRows

||| A statement's plan entry: the plan, its worst-case rows, the order it delivers, its cost and, at quantity 0, the proof
||| its rows are a set where its region's are. Its index seeks are its scans' own (each an element of `ip`).
public export
record PlanEntry (0 ip : IndexPlan) (h : Heading) where
  constructor MkPlanEntry
  node : PlanNode ip h
  bound : CardBound
  ordering : List SortKey
  cost : PlanCost
  0 distinct : RowsDistinct (topRowsKind node)

export
planBound : PlanEntry ip h -> CardBound
planBound e = e.bound

||| Every fence plan of a plan, across its arms.
export
fencesOf : PlanNode ip h -> List (FencePlan ip)
fencesOf n = concatMap (\ap => (snd ap).fences) (problemsOf n)

