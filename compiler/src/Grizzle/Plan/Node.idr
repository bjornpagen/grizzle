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
import Data.List.Quantifiers
import Data.Fin
import Data.String
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Scan
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Logical.Scan
import Grizzle.Desc.Separator
import Grizzle.Check.Schema
import Grizzle.Schema.Env

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The analyses' proofs a plan carries, at quantity 0. Each is named once here, so the plan package states which
-- proof it consumes in one spot.

||| What bounds the rows a table seek reads (keyed restriction, the dual of "a keyed read without a covering index is
||| an internal error"): a column its demand binds, a key or an index prefix, so the seek reads O(log n + rows returned);
||| or its program's declaration that it reads the relation whole (Logical.Scan), all n rows, the cost the program
||| states; or a walk of an index in its demand's order under a read reaching its first rows alone. A seek binding no
||| column of an undeclared relation in no order has no Restricted, so no plan reads a table whole by
||| default.
public export
data Restricted : {0 s : CheckedSchema} -> (0 d : SeekDemand s) -> Type where
  BindsColumn : (0 binds : isNil d.eqCols = False) -> Restricted d
  DeclaredWhole : (0 declared : ScanDeclared (declName (envOf s) d.demandRel)) -> Restricted d
  ||| A walk of an index in its demand's order, binding no column: a read reaching its first rows alone (Analysis.Closure's
  ||| ReadsFirst, a take of an order under a constant limit, the one read Analysis.Index asks an order of with no seek
  ||| column), which reads its limit's rows of the index, O(limit · log n); or an existence probe of one relation and no
  ||| predicate (ReadsAny), asked the key order, which stops at the key index's first entry, O(log n).
  WalksInOrder : (0 ordered : isNil d.orderCols = False) -> Restricted d

||| Analysis.Index's proof that a keyed seek runs on index `ix`, covering its bound columns: one planned seek of the
||| installation's index plan `ip` (the plan every scan of the statement is indexed by, so no scan proves its seek
||| against another plan), whose index is `ix`.
public export
record SeekProof {0 s : CheckedSchema} (0 ip : IndexPlan s) (ix : Index s) where
  constructor MkSeekProof
  0 demand : SeekDemand s
  0 seek : PlannedSeek ip demand
  0 isIndex : seekIndex seek = ix
  0 restricted : Restricted demand

||| Analysis.Closure's proof that the rows of the query `q` are distinct (its output terms hold a key of its region),
||| indexed by that query, so a plan planned from one term carries no other term's proof.
public export
record DistinctProof {0 r : Roster} (0 q : (SomeRel r)) where
  constructor MkDistinctProof
  0 sub : (SomeRel r)
  0 at : RegionAt q sub
  0 outs : List (RegionTerm q at)
  0 unique : UniqueOutput q at outs

-- ---------------------------------------------------------------------------------------------------------------
-- Relation sets: a set of a region's relations, of width n, as an Integer whose bit i stands for relation i, so every
-- operation but a walk is one integer operation. Its constructor is this module's: every set is built from Fin n
-- members, so no member lies past its region and two regions' sets never mix.

export
data RelSet : (n : Nat) -> Type where
  MkRelSet : (mask : Integer) -> RelSet n

maskOf : RelSet n -> Integer
maskOf (MkRelSet m) = m

||| The set as a key of an integer map (one key per set of one region).
export
setKey : RelSet n -> Integer
setKey = maskOf

export
Eq (RelSet n) where
  a == b = maskOf a == maskOf b

export
Ord (RelSet n) where
  compare a b = compare (maskOf a) (maskOf b)

export
noRels : RelSet n
noRels = MkRelSet 0

export
single : Fin n -> RelSet n
single i = MkRelSet (bit (finToNat i))

||| The relations before `i`.
export
before : Fin n -> RelSet n
before i = MkRelSet (bit (finToNat i) - 1)

export
union : RelSet n -> RelSet n -> RelSet n
union a b = MkRelSet (maskOf a .|. maskOf b)

export
inter : RelSet n -> RelSet n -> RelSet n
inter a b = MkRelSet (maskOf a .&. maskOf b)

export
without : RelSet n -> RelSet n -> RelSet n
without a b = MkRelSet (xor (maskOf a) (maskOf a .&. maskOf b))

export
isNone : RelSet n -> Bool
isNone a = maskOf a == 0

export
subsetOf : RelSet n -> RelSet n -> Bool
subsetOf a b = (maskOf a .&. maskOf b) == maskOf a

export
disjoint : RelSet n -> RelSet n -> Bool
disjoint a b = (maskOf a .&. maskOf b) == 0

export
member : Fin n -> RelSet n -> Bool
member i a = testBit (maskOf a) (finToNat i)

||| 0, 1, ..., n - 1.
export
natsBelow : Nat -> List Nat
natsBelow n = go n []
  where
    go : Nat -> List Nat -> List Nat
    go Z acc = acc
    go (S k) acc = go k (k :: acc)

||| Every relation of a region of width n, ascending.
export
everyRel : (n : Nat) -> List (Fin n)
everyRel Z = []
everyRel (S k) = FZ :: map FS (everyRel k)

||| The members of a set, ascending.
export
members : {n : Nat} -> RelSet n -> List (Fin n)
members a = if isNone a then [] else filter (\i => member i a) (everyRel n)

export
fromMembers : List (Fin n) -> RelSet n
fromMembers = foldl (\s, i => union s (single i)) noRels

||| All relations of a region of width n: one integer.
export
allRels : (n : Nat) -> RelSet n
allRels n = MkRelSet (bit n - 1)

export
setSize : {n : Nat} -> RelSet n -> Nat
setSize {n} (MkRelSet m) = go n m 0
  where
    go : Nat -> Integer -> Nat -> Nat
    go Z _ acc = acc
    go (S k) x acc = if x == 0 then acc else go k (x .&. (x - 1)) (S acc)

||| The least member: `Missing` for the empty set.
export
leastMember : {n : Nat} -> RelSet n -> Lookup (Fin n)
leastMember a = if isNone a then Missing else findFirst (\i => member i a) (everyRel n)

||| The least member as a set: none of the empty set.
export
leastRel : {n : Nat} -> RelSet n -> RelSet n
leastRel (MkRelSet m) = MkRelSet (if m == 0 then 0 else m .&. (-m))

||| The one member of a set of exactly one relation.
export
onlyMember : {n : Nat} -> RelSet n -> Lookup (Fin n)
onlyMember a = case members a of
  [i] => Found i
  _ => Missing

||| The relations at or below a set's least member: none for the empty set.
export
throughLeast : {n : Nat} -> RelSet n -> RelSet n
throughLeast (MkRelSet m) = MkRelSet (if m == 0 then 0 else (m .&. (-m)) * 2 - 1)

||| The set of a region of width m that `s` maps to, each member `i` of `s` landing at `land i`.
export
mapSet : {n : Nat} -> (Fin n -> Fin m) -> RelSet n -> RelSet m
mapSet land s = fromMembers (map land (members s))

||| The relations of `ms` (a region's relations, in their order there) that lie in `s`, as a set of that region.
export
restrictTo : {k : Nat} -> Vect k (Fin n) -> RelSet n -> RelSet k
restrictTo ms s = fromMembers (filter (\j => member (index j ms) s) (everyRel k))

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

||| A relation occurrence of a statement, its alias `g_<n>` spelled from it; allocated once per statement by the region
||| builder (Plan.Rel), never taken for a plan name.
public export
record OccId where
  constructor MkOccId
  occNumber : Bits32

export
Eq OccId where
  a == b = a.occNumber == b.occNumber

||| A plan name of a statement, a fence's or a union arm's subquery `q_<n>`; allocated once per statement by the
||| region builder, past its occurrences.
public export
record PlanName where
  constructor MkPlanName
  planNumber : Bits32

export
Eq PlanName where
  a == b = a.planNumber == b.planNumber

||| A column `col` of the relation occurrence `occurrence`, read in a region through its relation `rel` (the
||| occurrence's own relation, or the fence that exposes it). Fencing changes `rel` only, so a column's identity is
||| its occurrence and name.
public export
record ColRef (n : Nat) where
  constructor MkColRef
  rel : Fin n
  occurrence : OccId
  col : SqlIdent

export
Eq (ColRef n) where
  a == b = andB (a.occurrence == b.occurrence) (a.col == b.col)

sortDirEq : SortDir -> SortDir -> Bool
sortDirEq SortAsc SortAsc = True
sortDirEq SortDesc SortDesc = True
sortDirEq _ _ = False

||| What a key of order sorts by: a column of a region's relation (which an index scan can deliver), a column of a
||| region's relation paired with its output column label (delivered by an index scan on the column, and spelled by its
||| output label under `SELECT DISTINCT` so PostgreSQL's 42P10 select-list rule holds even when `unifyWant` rewrites the
||| column to an equivalent atom), or an output column of the statement by its label (a computed term no scan delivers).
public export
data SortTerm : Nat -> Type where
  SortColumn : ColRef n -> SortTerm n
  SortColumnAs : ColRef n -> SqlIdent -> SortTerm n
  SortOutput : SqlIdent -> SortTerm n

export
Eq (SortTerm n) where
  SortColumn a == SortColumn b = a == b
  SortColumn a == SortColumnAs b _ = a == b
  SortColumnAs a _ == SortColumn b = a == b
  SortColumnAs a _ == SortColumnAs b _ = a == b
  SortOutput a == SortOutput b = a == b
  _ == _ = False

public export
record SortKey (n : Nat) where
  constructor MkSortKey
  term : SortTerm n
  dir : SortDir

export
Eq (SortKey n) where
  a == b = andB (a.term == b.term) (sortDirEq a.dir b.dir)

||| `isOrderPrefix want have`: rows ordered by `have` are ordered by `want`.
public export
isOrderPrefix : List (SortKey n) -> List (SortKey n) -> Bool
isOrderPrefix [] _ = True
isOrderPrefix (_ :: _) [] = False
isOrderPrefix (w :: ws) (h :: hs) = andB (w == h) (isOrderPrefix ws hs)

-- ---------------------------------------------------------------------------------------------------------------
-- Scans. Bitmap scans and TID scans have no constructor: no OR shape needs a BitmapOr, and a delete by the current
-- row (`WHERE CURRENT OF`) is a write function's statement, not a join problem.

||| A fence's kind: a CTE `WITH q_k AS MATERIALIZED`, planned once; `LATERAL (... OFFSET 0) AS q_k`, re-run per row
||| of the parent relations whose columns its probes read (its scan's `needs`, the one spot they are stated, so
||| renumbering a region never leaves a stale copy); an existence test's whole inner side, `[NOT] EXISTS (SELECT 1
||| FROM LATERAL (... OFFSET 0) AS q_k)`, its correlation inside it: PostgreSQL never pulls a sub-select whose FROM
||| reads the parent up into a join (subselect.c convert_EXISTS_sublink_to_join), so it runs the test as the SubPlan
||| exists_<n> once per row of its providers, its relations keyed by their columns, and the region reading it joins no
||| relation for it (Plan.Project's `sublinked`). A test reading no row of its region reads no fence: its statement is
||| one of the statement's shared tests (SharedTest), probed by name (ConstProbe's ByShared).
public export
data FenceKind = MaterializedCte | LateralOffsetZero | TestedOffsetZero

export
isLateral : FenceKind -> Bool
isLateral LateralOffsetZero = True
isLateral TestedOffsetZero = True
isLateral MaterializedCte = False

export
Eq FenceKind where
  MaterializedCte == MaterializedCte = True
  LateralOffsetZero == LateralOffsetZero = True
  TestedOffsetZero == TestedOffsetZero = True
  _ == _ = False

||| A predicate or output column of a statement, spelled only once the occurrences' columns are bound, after
||| partitioning, by the region that applies it (Plan.Project): `reads` are the occurrences whose columns it reads,
||| each with its columns' names in its heading's order, and `spelling cols` its SQL with `cols o p` the column at
||| attribute position `p` of occurrence `o` as that region reaches it: `g_<o>.col` on its own relation, `q_k.c_n`
||| through the fence exposing it, the enclosing region's alias for a lateral fence's provider. Plan.Project binds
||| every named column of every occurrence of `reads` by its name before it spells, so `cols` answers exactly the
||| positions of those headings. It is spelled under the statement that prints it (`(StatementSpelling r)`: its
||| parameters, claims and stamp), so a plan holds no statement's parameter numbering.
public export
record Spell (0 r : Roster) where
  constructor MkSpell
  reads : List (OccId, List SqlIdent)
  spelling : {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)

||| A select item's term, as a (Spell r) is a term: the occurrences it reads and its spelling once they are bound, spelled
||| as Sql.Ast's ItemExpr, so a mark (EXISTS as a value) is printed in a select list and nowhere else.
public export
record ItemSpell (0 r : Roster) where
  constructor MkItemSpell
  reads : List (OccId, List SqlIdent)
  ||| Its spelling, its occurrences' columns bound, and the EXISTS body of each shared test it marks by (by the shared test's CTE name).
  spelling : {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull)) -> (PlanName -> Outcome (SelectStmt a))
          -> Outcome (ItemExpr a)

||| A term's spelling as a select item that prints no mark.
public export
itemOf : Spell r -> ItemSpell r
itemOf sp = MkItemSpell sp.reads (\st, cols, _ => mapOutcome ItemPlain (sp.spelling st cols))

||| A set-returning builtin's call as its FROM item reads it (Logical.Rel's Builtin), each argument a term of its region
||| (a (Spell r), bound where Plan.Project prints the item, so it reads its providers' columns there).
public export
data BuiltinCall : (0 r : Roster) -> Type where
  CallRest : (text : (Spell r)) -> (start : (Spell r)) -> (BuiltinCall r)
  CallSplit : (text : (Spell r)) -> Separator -> (BuiltinCall r)
  CallSplitLast : (text : (Spell r)) -> Separator -> (BuiltinCall r)
  CallTokens : (text : (Spell r)) -> (BuiltinCall r)
  CallSeries : (low : (Spell r)) -> (high : (Spell r)) -> (BuiltinCall r)
  ||| A sum's arm read as rows: its cell, and how its FROM item unnests the arm (Logical.Sql's ArmUnnest, from the
  ||| installation's sum spelling; an internal error there stays one at the item).
  CallSumArm : (cell : (Spell r)) -> (arm : Outcome ArmUnnest) -> (BuiltinCall r)

||| The terms a builtin's call reads, in its arguments' order.
export
callArgs : (BuiltinCall r) -> List (Spell r)
callArgs (CallRest t s) = [t, s]
callArgs (CallSplit t _) = [t]
callArgs (CallSplitLast t _) = [t]
callArgs (CallTokens t) = [t]
callArgs (CallSeries l h) = [l, h]
callArgs (CallSumArm c _) = [c]

||| Whose rows an array scan reads: a relation parameter's or a nested read child's parent rows (`OfRows`), bound by
||| the statement, or a values list's, its constants written in the statement (`OfConstants`).
public export
data RowsOrigin = OfRows RowsSource | OfConstants

||| Rows read as column arrays, as a FROM item (Plan.Project's arraysItem): a relation parameter's, spelled under the
||| statement that binds them (its `stmtParam`), or a values list's constants as array literals; its alias and columns,
||| so a plan holds no statement's parameter numbering and no parameter name. `origin` is whose rows they are: a nested
||| read child's parent rows are numbered (Plan.Project.nestOrdinal), and its statement reads that number off this
||| occurrence.
public export
record RowsSpell (0 r : Roster) where
  constructor MkRowsSpell
  origin : RowsOrigin
  item : {0 a : Nat} -> (StatementSpelling r) a -> (alias : SqlIdent) -> (columns : List SqlIdent) -> Outcome (FromItem a)

||| A statement fence's correlation row: none, for a CTE planned once (`WITH q_k AS MATERIALIZED`); or, for a lateral
||| or tested one (`LATERAL (... OFFSET 0) AS q_k`), sparse outer-row column spells at correlation depth `depth` (0 for
||| direct correlated sets and `sideUnder` tests, 1 for `armBelow` tests under a 0-column chain row): each `(colPos,
||| spell)` binds column `colPos` of correlation row `depth` to `spell` evaluated in the reader's region, shifting
||| correlation rows past `depth` down to the reader's statement spelling.
public export
data FenceRow : (0 r : Roster) -> Type where
  NoRow : FenceRow r
  RowAt : (depth : Nat) -> List (Nat, Spell r) -> FenceRow r

||| How a region names a fence's columns: by ordinal (`q_k.c_n`, a region fence's select list or a CTE's column list), or
||| by the labels its own statement gives them (`q_k.<label>`, a lateral statement fence, whose statement, a union
||| ordering by its labels among them, keeps its own).
public export
data FenceLabels = ByOrdinal | ByOwnLabel

||| What a region reading a fence knows of it: its kind, its plan name, the columns it exposes (occurrence and name,
||| in its select list's order) and how it names them, the fence's own, stated where the fence is laid.
public export
record FenceSig where
  constructor MkFenceSig
  kind : FenceKind
  name : PlanName
  exposes : List (OccId, SqlIdent)
  labels : FenceLabels

||| A telescope: item j reads only the j before it, read only by items after it, so a walk into an earlier item recurses on a
||| shorter telescope.
public export
data Tele : (Nat -> Type) -> Nat -> Type where
  Lin : Tele f 0
  (:<) : Tele f k -> f k -> Tele f (S k)

||| A position of Fin (S k): the last, or one of the first k.
public export
data Peeled : Nat -> Type where
  LastOne : Peeled k
  Earlier : Fin k -> Peeled k

export
peel : {k : Nat} -> Fin (S k) -> Peeled k
peel {k = Z} FZ = LastOne
peel {k = Z} (FS i) = absurd i
peel {k = S j} FZ = Earlier FZ
peel {k = S j} (FS i) = case peel i of
  LastOne => LastOne
  Earlier e => Earlier (FS e)

||| Item `i` of a telescope (0 the first laid) beside the items before it.
public export
record TeleAt (f : Nat -> Type) where
  constructor MkTeleAt
  {depth : Nat}
  below : Tele f depth
  item : f depth

export
teleAt : {k : Nat} -> Tele f k -> Fin k -> TeleAt f
teleAt {k = Z} Lin i = absurd i
teleAt {k = S j} (t :< x) i = case peel i of
  LastOne => MkTeleAt t x
  Earlier e => teleAt t e

||| Every item, first laid first, each beside the items before it.
export
teleItems : {k : Nat} -> Tele f k -> List (TeleAt f)
teleItems Lin = []
teleItems {k = S j} (t :< x) = teleItems t ++ [MkTeleAt t x]

||| A telescope's items mapped item by item.
export
teleMap : ({0 j : Nat} -> f j -> g j) -> Tele f k -> Tele g k
teleMap _ Lin = Lin
teleMap h (t :< x) = teleMap h t :< h x

||| How a read of imported relation `relation` scans the publisher's relation under its barrier view: a seek of the
||| publisher's key index the read binds (its spelled name), or a whole scan, written only under the program's declared
||| scan of the import (PostgreSQL builds no index path for a subquery's scan no qual or order reaches, so a whole read
||| is a sequential scan, sorted above).
public export
data ImportRead : (0 relation : QualName) -> Type where
  KeyedImport : QualIdent -> ImportRead relation
  WholeImport : (0 declared : ScanDeclared relation) -> ImportRead relation
  ||| A publication of a derived relation, read whole under the program's declared scan: its publisher's planned read's
  ||| advice (Plan.Catalogue's publication read), each target re-rooted under the barrier view's body subplan.
  DerivedImport : (advice : List AdviceItem) -> (0 declared : ScanDeclared relation) -> ImportRead relation
  ||| A publication of a derived relation read at its declared key: its publisher's planned keyed read's advice, re-rooted
  ||| as a whole read's is.
  KeyedDerivedImport : (advice : List AdviceItem) -> ImportRead relation

||| What a region's relation reads: a table, or rows read as column arrays (`unnest` of a relation parameter's arrays, as
||| its statement binds them, of the tuples a write added, as its function captured them, or of a values list's
||| constants), each a relation
||| occurrence with a statement-unique `occurrence` from which its alias is spelled (Name), so no advice target ever
||| needs an occurrence number and none can match a callee's query; or fence `fence` of the problem, one of the `fv`
||| fences laid before the region reading it (so no region reads itself or a later fence), beside its signature, the
||| kind, plan name and exposed columns it is read by.
public export
data RelSource : {0 r : Roster} -> (fv : Nat) -> Type where
  TableRel : (occurrence : OccId) -> (relation : QualName) -> (spelled : QualIdent) -> RelSource {r} fv
  ArrayRows : (occurrence : OccId) -> (rows : (RowsSpell r)) -> RelSource {r} fv
  FencedRel : (sig : FenceSig) -> (fence : Fin fv) -> RelSource {r} fv
  ||| A set-returning builtin's rows, `ROWS FROM (...) AS g_<occurrence>(columns)` joined below the relations its
  ||| arguments read (its access's `needs`), so it stands only on the inner side of a join below them.
  BuiltinRows : (occurrence : OccId) -> (call : (BuiltinCall r)) -> RelSource {r} fv
  ||| An imported relation, read through the calling principal's view as `view AS g_<occurrence>`: when `barrier` is
  ||| `Barriered`, PostgreSQL keeps the `security_barrier` view a subquery named `g_<occurrence>` and pushes only
  ||| leakproof local/lateral predicates into it; when `barrier` is `Barrierless` (pure column-projection views),
  ||| PostgreSQL pulls up both views and pushes join keys directly into the publisher's B-tree index. `read` is how
  ||| that scan is advised.
  ImportView : (occurrence : OccId) -> (relation : QualName) -> (view : QualIdent) -> (read : ImportRead relation) -> (barrier : ViewBarrier) -> RelSource {r} fv
  ||| A scan of an enclosing statement's hoisted `MkSharedLet` CTE `cte`, aliased uniquely as `g_<occurrence>`:
  ||| printed `FROM q_<cte> AS g_<occurrence>`, its columns named by the CTE's output heading labels; `carriesParent`
  ||| is true when the CTE reads parent rows and exposes `nestOrdinal` under `ModeCarryParents`.
  CteRel : (occurrence : OccId) -> (cte : PlanName) -> (carriesParent : Bool) -> RelSource {r} fv

||| What an index seek's bound columns reach: a unique key (at most one row per probe); a non-unique prefix whose rows
||| are all output (every predicate of the relation is in the seek); the same prefix read from a keyset page's anchor on,
||| the anchor an index condition on the columns after it (every row output); a prefix whose rows a residual predicate
||| filters; or an ordered walk of the whole index.
||| What a seek reads of a row it finds: the row from the heap, or nothing past the index entry (index-only).
public export
data SeekReads = HeapRows | IndexEntries

public export
data SeekShape = KeySeek | PrefixSeek | RangeSeek | FilteredSeek | IndexWalk

export
Eq SeekShape where
  KeySeek == KeySeek = True
  PrefixSeek == PrefixSeek = True
  RangeSeek == RangeSeek = True
  FilteredSeek == FilteredSeek = True
  IndexWalk == IndexWalk = True
  _ == _ = False

||| A table's index seek in a statement planned against the index plan `ip`: its index, held as the plan's own element
||| (`member`, its position in `ip`'s indexes, so the index a scan seeks is one the DDL creates and nothing reading the
||| plan looks it up), Analysis.Index's planned seek on that very index (an index-only scan has no form until
||| Analysis.Index proves an index returns every column read), the index on the scanned table itself, the index's
||| spelled name (Ddl's), its direction and its shape.
public export
record TableSeek {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 relation : QualName) where
  constructor MkTableSeek
  index : Index s
  member : Elem index ip.indexes
  0 seek : SeekProof ip index
  0 onRelation : declName (envOf s) index.indexRel = relation
  spelled : QualIdent
  dir : SortDir
  shape : SeekShape
  ||| Whether the scan reads the heap or its index alone: an existence probe of one relation (Analysis.Closure's
  ||| ReadsAny) returns no column, its key index covering it, so it is an Index Only Scan, which PostgreSQL builds for a
  ||| scan of no condition and no order; every other seek visits the heap for its row.
  reads : SeekReads
  ||| Leading index columns bound by equality (`Analysis.Index.eqPrefix`), used to rank selectivity of unbounded scans.
  eqCount : Nat

||| A relation's scan, by PostgreSQL's plan node, as its source admits it: a table by an index seek of its own, a
||| column arrays (a relation parameter's, a write's added tuples or a values list's) by a values scan, a fence by a CTE or subquery scan of that fence, an import
||| by a subquery scan of its view. A sequential scan stands only as a program's declared whole read (WholeScan); every
||| other table read is a planned seek, a constant one included (a two-page seek, never chosen from statistics).
public export
data ScanFor : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (0 source : RelSource {r} fv) -> Type where
  IndexScan : TableSeek ip relation -> ScanFor {r} ip (TableRel occurrence relation table)
  ||| A table read whole by a sequential scan, only under its program's declared scan of it (Logical.Scan): the read of
  ||| all n rows the program states. PostgreSQL builds a full index path only for an order the statement uses, so a
  ||| whole read delivering no order is advised SEQ_SCAN, never a walk of an index it would not follow.
  WholeScan : (0 declared : ScanDeclared relation) -> ScanFor {r} ip (TableRel occurrence relation table)
  ValuesScan : ScanFor {r} ip (ArrayRows occurrence rows)
  FencedScan : ScanFor {r} ip (FencedRel sig fence)
  ||| A builtin's rows, by a function scan of its call under each row of the relations it needs.
  FunctionScan : ScanFor {r} ip (BuiltinRows occurrence call)
  ||| An imported relation's view, carrying the leading key-prefix equality count (`0` for whole-import scans) so
  ||| `accessMinUnboundedEq` ranks unbounded partial-prefix import scans symmetrically with local table index scans.
  ViewScan : (eqCount : Nat) -> ScanFor {r} ip (ImportView occurrence relation view read barrier)
  ||| A scan of a hoisted materialized `Let` CTE, carrying the CTE body's planned worst-case growth class.
  CteScan : (growth : Growth) -> ScanFor {r} ip (CteRel occurrence cte carriesParent)

||| A source read at another region's fences: a fence by its position there (`g`), every other source as itself.
public export
liftSource : (Fin a -> Fin b) -> RelSource {r} a -> RelSource {r} b
liftSource _ (TableRel o rg s) = TableRel o rg s
liftSource _ (ArrayRows o rs) = ArrayRows o rs
liftSource g (FencedRel sig f) = FencedRel sig (g f)
liftSource _ (BuiltinRows o c) = BuiltinRows o c
liftSource _ (ImportView o q v rg b) = ImportView o q v rg b
liftSource _ (CteRel o c p) = CteRel o c p

||| A scan of a source, of that source read at another region's fences.
export
liftScan : (g : Fin a -> Fin b) -> ScanFor {r} ip s -> ScanFor {r} ip (liftSource g s)
liftScan _ (IndexScan ts) = IndexScan ts
liftScan _ (WholeScan d) = WholeScan d
liftScan _ ValuesScan = ValuesScan
liftScan _ FencedScan = FencedScan
liftScan _ FunctionScan = FunctionScan
liftScan _ (ViewScan eq) = ViewScan eq
liftScan _ (CteScan gr) = CteScan gr

||| How an access's own seek keys (independent of `needs`) are dynamically pinned:
||| - `NoPin`: no dynamic term binds any seek key of this access (bare constant filter, `WholeScan`, `IndexWalk`,
|||   constant `OfConstants` array, `<>`, `OR`, or bare `now()`).
||| - `DirectPin`: a write delta / rows parameter (`OfRows _`), statement parameter, runtime claim, or page anchor
|||   binds a seek key of this access by equality or range (or a dynamic trigram needle).
||| - `OuterPin rows`: an enclosing correlation row (at de Bruijn depth in `rows`) binds a seek key of this access;
|||   pinned iff at least one referenced outer row is dynamically pinned.
||| - `ProviderPin`: the enclosing lateral/tested region fence's providers (`provs`) bind a seek key of this access;
|||   pinned iff every provider of that fence is dynamically pinned in its parent region.
public export
data AccessPin : Type where
  NoPin : AccessPin
  DirectPin : AccessPin
  OuterPin : (outerRows : List Nat) -> AccessPin
  ProviderPin : AccessPin
  OuterOrProviderPin : (outerRows : List Nat) -> AccessPin

export
combineAccessPin : AccessPin -> AccessPin -> AccessPin
combineAccessPin DirectPin _ = DirectPin
combineAccessPin _ DirectPin = DirectPin
combineAccessPin NoPin y = y
combineAccessPin x NoPin = x
combineAccessPin ProviderPin ProviderPin = ProviderPin
combineAccessPin ProviderPin (OuterPin ys) = OuterOrProviderPin ys
combineAccessPin ProviderPin (OuterOrProviderPin ys) = OuterOrProviderPin ys
combineAccessPin (OuterPin xs) ProviderPin = OuterOrProviderPin xs
combineAccessPin (OuterOrProviderPin xs) ProviderPin = OuterOrProviderPin xs
combineAccessPin (OuterPin xs) (OuterPin ys) = OuterPin (nub (xs ++ ys))
combineAccessPin (OuterPin xs) (OuterOrProviderPin ys) = OuterOrProviderPin (nub (xs ++ ys))
combineAccessPin (OuterOrProviderPin xs) (OuterPin ys) = OuterOrProviderPin (nub (xs ++ ys))
combineAccessPin (OuterOrProviderPin xs) (OuterOrProviderPin ys) = OuterOrProviderPin (nub (xs ++ ys))

export
fromDynPin : (Nat -> Lookup Nat) -> DynPin -> AccessPin
fromDynPin _ NoDynPin = NoPin
fromDynPin _ DirectDynPin = DirectPin
fromDynPin mapRow (OuterDynPin rs) =
  case filterMapLookup mapRow rs of
    [] => NoPin
    ms => OuterPin (nub ms)

||| How an access, relation, probe, or subplan is bounded in a write judge:
||| - `PinUnpinned`: scans unboundedly (not dynamically pinned and not O(1) constant-bounded).
||| - `PinConst`: O(1) constant-bounded (constant VALUES, key seek by constants, or key seek driven solely by `PinConst` rows).
||| - `PinDyn`: bounded by a dynamic term (delta/rows parameter, statement parameter, claim, page anchor, or seek driven by a `PinDyn` row).
public export
data PinLevel = PinUnpinned | PinConst | PinDyn

export
Eq PinLevel where
  PinUnpinned == PinUnpinned = True
  PinUnpinned == PinConst = False
  PinUnpinned == PinDyn = False
  PinConst == PinUnpinned = False
  PinConst == PinConst = True
  PinConst == PinDyn = False
  PinDyn == PinUnpinned = False
  PinDyn == PinConst = False
  PinDyn == PinDyn = True

||| Whether a `PinLevel` satisfies the write-judge pin invariant (`PinConst` or `PinDyn`) or scans unboundedly (`PinUnpinned`).
public export
data PinStatus = IsUnpinned | IsPinned

export
pinStatus : PinLevel -> PinStatus
pinStatus PinUnpinned = IsUnpinned
pinStatus PinConst = IsPinned
pinStatus PinDyn = IsPinned

||| Whether a scan reads its source whole (`WholeScan`, `IndexWalk`, whole import) or probes a key/prefix/range/trigram.
public export
data ScanCoverage = ScansWhole | ScansBounded

export
maxPinLevel : PinLevel -> PinLevel -> PinLevel
maxPinLevel PinDyn _ = PinDyn
maxPinLevel _ PinDyn = PinDyn
maxPinLevel PinConst _ = PinConst
maxPinLevel _ PinConst = PinConst
maxPinLevel PinUnpinned PinUnpinned = PinUnpinned

export
minPinLevel : PinLevel -> PinLevel -> PinLevel
minPinLevel PinUnpinned _ = PinUnpinned
minPinLevel _ PinUnpinned = PinUnpinned
minPinLevel PinConst _ = PinConst
minPinLevel _ PinConst = PinConst
minPinLevel PinDyn PinDyn = PinDyn

export
shiftOuterLevel : Nat -> PinLevel -> (Nat -> PinLevel) -> Nat -> PinLevel
shiftOuterLevel depth provHere outerLvl d = case compare d depth of
  EQ => provHere
  GT => outerLvl (minus d (S depth))
  LT => PinUnpinned

||| The ONE ambient pin-level environment shared by the planner (`Plan.Rel`, `Plan.Enumerate`), the plan checker
||| (`Plan.Node.checkPlanEntryIn`), and the refusal oracle (`Plan.Node.regionPinOracle`):
||| - `outerLevel`: `PinLevel` of each enclosing outer correlation row (0 = innermost live correlation row).
||| - `provLevel`: `PinLevel` of an enclosing region-body lateral fence's provider(s) (`PinUnpinned` outside one).
||| - `cteLevel`: `PinLevel` of each hoisted `MkSharedLet` CTE in scope (`Missing` if not a hoisted CTE).
public export
record PinEnv where
  constructor MkPinEnv
  outerLevel : Nat -> PinLevel
  provLevel  : PinLevel
  cteLevel   : PlanName -> Lookup PinLevel

export
topPinEnv : PinEnv
topPinEnv = MkPinEnv (const PinUnpinned) PinUnpinned (const Missing)

export
withProvLevel : PinLevel -> PinEnv -> PinEnv
withProvLevel lv env = { provLevel := lv } env

export
withOuterRow : Nat -> PinLevel -> PinEnv -> PinEnv
withOuterRow depth provHere env =
  MkPinEnv (shiftOuterLevel depth provHere env.outerLevel) PinUnpinned env.cteLevel

export
withCteLevel : PlanName -> PinLevel -> PinEnv -> PinEnv
withCteLevel nm lv env =
  { cteLevel := \k => if k == nm then Found lv else env.cteLevel k } env

||| Resolve an `AccessPin` against enclosing outer-row levels (`outerLevel`) and a lateral fence's provider level (`provLevel`).
export
resolveAccessPin : (outerLevel : Nat -> PinLevel) -> (provLevel : PinLevel) -> AccessPin -> PinLevel
resolveAccessPin _ _ NoPin = PinUnpinned
resolveAccessPin _ _ DirectPin = PinDyn
resolveAccessPin _ provLevel ProviderPin = provLevel
resolveAccessPin outerLevel _ (OuterPin rows) = foldl (\acc, r => maxPinLevel acc (outerLevel r)) PinUnpinned rows
resolveAccessPin outerLevel provLevel (OuterOrProviderPin rows) =
  maxPinLevel provLevel (foldl (\acc, r => maxPinLevel acc (outerLevel r)) PinUnpinned rows)

||| Combined `PinLevel` of a non-empty set of provider relations `needs`:
||| - `PinUnpinned` if `needs` is empty or any needed relation is `PinUnpinned`;
||| - `PinDyn` if every needed relation is bounded and at least one is `PinDyn`;
||| - `PinConst` if every needed relation is `PinConst`.
export
needsPinLevel : {n : Nat} -> (Fin n -> PinLevel) -> RelSet n -> PinLevel
needsPinLevel relLevel needs = case members needs of
  [] => PinUnpinned
  (m :: ms) => go (relLevel m) ms
  where
    go : PinLevel -> List (Fin n) -> PinLevel
    go PinUnpinned _ = PinUnpinned
    go acc [] = acc
    go acc (x :: xs) = case relLevel x of
      PinUnpinned => PinUnpinned
      PinConst => go acc xs
      PinDyn => go PinDyn xs

||| The ONE unified pin decision for a seek/probe's own binding (`pin` and `visits`):
||| - `ScansWhole` is always `PinUnpinned`.
||| - `DirectPin` or a `PinDyn` outer/provider pin yields `PinDyn`.
||| - A `PinConst` outer/provider pin OR `NoPin` yields `PinConst` iff `isConstantBound visits` (O(1) key seek or constant rows), else `PinUnpinned`.
||| - An unsatisfied `OuterPin`/`ProviderPin` (`PinUnpinned`) yields `PinUnpinned` even if `visits` is constant per probe (probing once per unpinned outer row is O(n)).
export
standalonePinLevel : (outerLevel : Nat -> PinLevel) -> (provLevel : PinLevel)
                  -> ScanCoverage -> (visits : CardBound) -> (pin : AccessPin) -> PinLevel
standalonePinLevel _ _ ScansWhole _ _ = PinUnpinned
standalonePinLevel outerLevel provLevel ScansBounded visits pin =
  case pin of
    NoPin => if isConstantBound visits then PinConst else PinUnpinned
    _ => case resolveAccessPin outerLevel provLevel pin of
      PinDyn => PinDyn
      PinConst => if isConstantBound visits then PinConst else PinUnpinned
      PinUnpinned => PinUnpinned

||| Summary of which relations in an unfenced join region are structurally unpinned under `accessPinLevel`
||| (before `Plan.Enumerate.partitionFences` fences or selects a join order), independent of `IndexPlan` so
||| Round-2 index pruning (`SeekLifter`) preserves it in O(1).
public export
record RegionPinOracle where
  constructor MkRegionPinOracle
  unfencedUnpinned : PinEnv -> List (QualName, WholeCheckReason)

export
emptyPinOracle : RegionPinOracle
emptyPinOracle = MkRegionPinOracle (const [])

||| Whether wide-region fencing (`Plan.Enumerate`) uses default self-grounded clustering (non-judge reads) or
||| dynamic-pin-seeded clustering carrying the ONE ambient `PinEnv` shared with the checker (delta-bearing writes
||| and write judges, preventing whole-table materializations).
public export
data FenceSeeding = DefaultSeeding | PinSeeding PinEnv

||| Whether a parameterized probe's `needs` binds at least one equality key column (`NeedsEquality`) or supplies only an
||| order-range bound (`NeedsRangeOnly`, whose scan width is unbounded without an equality pin of its own).
public export
data NeedsPinKind = NeedsEquality | NeedsRangeOnly

export
Eq NeedsPinKind where
  NeedsEquality == NeedsEquality = True
  NeedsEquality == NeedsRangeOnly = False
  NeedsRangeOnly == NeedsEquality = False
  NeedsRangeOnly == NeedsRangeOnly = True

||| One planned way to read a relation of source `source`. `needs` are the region's relations whose columns the scan's
||| bound columns read (a parameterized probe: it stands only on the inner side of a nested loop below them); `needsKind`
||| distinguishes equality-bound probes (`NeedsEquality`) from range-only probes (`NeedsRangeOnly`); `visits` bounds the
||| rows one probe reads from the index or heap before any residual predicate (Analysis.Bounds, given the seek's bound
||| columns only); `order` is the order it delivers; `pin` records whether a dynamic term binds this access's own seek
||| keys on its own.
public export
record Access {0 r : Roster} {0 fv : Nat} {0 s : CheckedSchema} (0 ip : IndexPlan s) (n : Nat) (0 source : RelSource {r} fv) where
  constructor MkAccess
  scan : ScanFor {r} ip source
  needs : RelSet n
  needsKind : NeedsPinKind
  visits : CardBound
  order : List (SortKey n)
  pin : AccessPin

||| Whether an import read scans its relation whole (no key or derived prefix seek).
export
isWholeImportRead : ImportRead rel -> Bool
isWholeImportRead (WholeImport _) = True
isWholeImportRead (DerivedImport _ _) = True
isWholeImportRead _ = False

||| Whether a scan reads its source whole without seek keys (`ScansWhole`: sequential scan, full index walk, or whole
||| import scan) or probes via key/prefix/range/trigram (`ScansBounded`).
export
scanCoverageFor : (src : RelSource {r} fv) -> ScanFor {r} ip src -> ScanCoverage
scanCoverageFor _ (WholeScan _) = ScansWhole
scanCoverageFor _ (IndexScan ts) = if ts.shape == IndexWalk then ScansWhole else ScansBounded
scanCoverageFor (ImportView _ _ _ rd _) (ViewScan _) = if isWholeImportRead rd then ScansWhole else ScansBounded
scanCoverageFor _ _ = ScansBounded

||| THE ONE UNIFIED PIN DECISION shared by the planner (`Plan.Rel`, `Plan.Enumerate`), the plan checker
||| (`checkPlanEntryIn`), and the refusal classifier (`regionPinOracle` / `Plan.Catalogue.checkJudgePin`):
||| - Hoisted `CteRel` resolves from `env.cteLevel` when present.
||| - Whole scans (`WholeScan`, `IndexWalk`, whole imports) are always `PinUnpinned`.
||| - When `needs = noRels`, delegates to `standalonePinLevel`.
||| - When `needs /= noRels`, combines `needsPinLevel relLevel a.needs` with `a.needsKind` and the access's own dynamic pin (`a.pin`):
|||   - `PinUnpinned` => `PinUnpinned` (probing once per unpinned outer row is O(n) even for a key seek);
|||   - `PinDyn` with `NeedsEquality` => `PinDyn` (driven by at least one equality-joined `PinDyn` relation and zero `PinUnpinned` relations);
|||   - `PinDyn` with `NeedsRangeOnly` => delegates to `standalonePinLevel` (a range-only join without an equality pin does not bound scan width);
|||   - `PinConst` => delegates to `standalonePinLevel` on `(a.visits, a.pin)`, so an access's own dynamic key
|||     (`DirectPin` / `PinDyn` outer/provider) yields `PinDyn` even alongside `PinConst` needed relations, while a
|||     constant-only key seek (`isConstantBound a.visits`) yields `PinConst` and an unbounded constant seek stays `PinUnpinned`.
export
accessPinLevel : {n : Nat} -> PinEnv -> (relLevel : Fin n -> PinLevel)
              -> (src : RelSource {r} fv) -> Access {r} ip n src -> PinLevel
accessPinLevel env relLevel src a =
  case src of
    CteRel _ cte _ => case env.cteLevel cte of
      Found lv => lv
      Missing => evalAccess
    _ => evalAccess
  where
    evalAccess : PinLevel
    evalAccess = case scanCoverageFor src a.scan of
      ScansWhole => PinUnpinned
      ScansBounded =>
        if isNone a.needs
          then standalonePinLevel env.outerLevel env.provLevel ScansBounded a.visits a.pin
          else case needsPinLevel relLevel a.needs of
            PinUnpinned => PinUnpinned
            PinDyn => case a.needsKind of
              NeedsEquality => PinDyn
              NeedsRangeOnly => standalonePinLevel env.outerLevel env.provLevel ScansBounded a.visits a.pin
            PinConst => standalonePinLevel env.outerLevel env.provLevel ScansBounded a.visits a.pin

||| The class of one probe of an access: its work is the rows it visits, whatever its output. A fenced scan's class is
||| its fence plan's, which the caller passes.
export
accessGrowth : Growth -> (src : RelSource {r} fv) -> Access {r} ip n src -> Growth
accessGrowth fenceGrowth src a =
  let cov = scanCoverageFor src a.scan in
  case a.scan of
    FencedScan => fenceGrowth
    CteScan gr => gr
    FunctionScan => if isBounded a.visits then OConst else OOutputSeek
    ValuesScan => OConst
    ViewScan _ => if isBounded a.visits then OConst else case cov of { ScansWhole => OFullScan; ScansBounded => OOutputSeek }
    WholeScan _ => OFullScan
    IndexScan ts => case ts.index.indexKind of
      GinIndexKind _ _ => OOutputSeek
      _ => case ts.shape of
        KeySeek => OLogSeek
        PrefixSeek => if isBounded a.visits then OLogSeek else OOutputSeek
        RangeSeek => if isBounded a.visits then OLogSeek else OOutputSeek
        FilteredSeek => if isBounded a.visits then OLogSeek else OFullScan
        IndexWalk => OFullScan

||| Least equality-prefix count of an unbounded table or import scan (`Nothing` for bounded scans or non-table sources).
export
accessMinUnboundedEq : Access {r} ip n source -> Maybe Nat
accessMinUnboundedEq a =
  if isBounded a.visits then Nothing
  else case a.scan of
    IndexScan ts => Just ts.eqCount
    WholeScan _ => Just 0
    ViewScan eq => Just eq
    _ => Nothing

||| Equality-prefix count of an index or import scan (`0` for non-indexed scans).
export
accessEqCount : Access {r} ip n source -> Nat
accessEqCount a = case a.scan of
  IndexScan ts => ts.eqCount
  ViewScan eq => eq
  _ => 0

||| Whether the scan reads heap pages beside the index.
export
fetchesHeap : Access {r} ip n source -> Bool
fetchesHeap a = case a.scan of
  IndexScan _ => True
  WholeScan _ => True
  ValuesScan => False
  FunctionScan => False
  FencedScan => False
  ViewScan _ => False
  CteScan _ => False

||| Whether the access scans a GIN index (a bitmap heap scan, never an ordered B-tree walk).
export
isGinAccess : Access {r} ip n source -> Bool
isGinAccess a = case a.scan of
  IndexScan ts => case ts.index.indexKind of
    GinIndexKind _ _ => True
    _ => False
  WholeScan _ => False
  ValuesScan => False
  FencedScan => False
  ViewScan _ => False
  FunctionScan => False
  CteScan _ => False

||| Whether the access scans a `pg_trgm` trigram GIN index.
export
isTrigramAccess : Access {r} ip n source -> Bool
isTrigramAccess a = case a.scan of
  IndexScan ts => case ts.index.indexKind of
    GinIndexKind GinTrigram _ => True
    _ => False
  WholeScan _ => False
  ValuesScan => False
  FencedScan => False
  ViewScan _ => False
  FunctionScan => False
  CteScan _ => False

||| Whether the path supports mark and restore, so a plain merge join may have it as its inner side: a btree index
||| scan not parameterized by the outer side (ExecSupportsMarkRestore; CTE, subquery and function scans do not).
export
restorable : Access {r} ip n source -> Bool
restorable a = case a.scan of
  IndexScan ts => case ts.index.indexKind of
    GinIndexKind _ _ => False
    _ => isNone a.needs
  WholeScan _ => False
  ValuesScan => False
  FencedScan => False
  ViewScan _ => False
  FunctionScan => False
  CteScan _ => False

-- ---------------------------------------------------------------------------------------------------------------
-- Regions: one join problem.

||| A relation of a region: its source, its heading, its columns (each its occurrence and spelled name, in the heading's
||| order; a fence's columns are those it exposes, in its select list's order) and its planned accesses, each a scan its
||| source admits.
public export
record RegionRel {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) (n : Nat) where
  constructor MkRegionRel
  source : RelSource {r} fv
  heading : (Heading r)
  columns : List (OccId, SqlIdent)
  accesses : NonEmpty (Access {r} ip n source)

||| A planned access beside the relation it reads.
public export
record RelAccess {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) (n : Nat) where
  constructor MkRelAccess
  rel : RegionRel {r} ip fv n
  access : Access {r} ip n rel.source

||| PostgreSQL's join types grizzle plans (JOIN_INNER, JOIN_SEMI, JOIN_ANTI); outer joins do not exist.
public export
data JoinType = JoinInner | JoinSemi | JoinAnti

export
Eq JoinType where
  JoinInner == JoinInner = True
  JoinSemi == JoinSemi = True
  JoinAnti == JoinAnti = True
  _ == _ = False

||| A predicate's SQL: a condition (a boolean term), or a positioned page's anchor, its order's columns at or past the
||| row its rank index's Select finds (Sql.Ast's AtOrPast conjunct, which holds for no row where the Select finds none):
||| `reads` the occurrences it reads, as a (Spell r)'s, and its spelling the side, the columns and the Select.
public export
data PredSpell : (0 r : Roster) -> Type where
  Condition : (Spell r) -> PredSpell r
  RowAtOrPast : RowSide -> (reads : List (OccId, List SqlIdent))
             -> (spelling : {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull))
                           -> Outcome (List1 (SqlExpr a NotNull), SelectStmt a))
             -> PredSpell r

||| The occurrences a predicate reads.
public export
predReads : PredSpell r -> List (OccId, List SqlIdent)
predReads (Condition sp) = sp.reads
predReads (RowAtOrPast _ rs _) = rs

||| A predicate of a statement where it is applied: its ordinal in the statement (its identity, by which a plan's
||| applications are counted) and its SQL. The predicate is held by the edge, local predicate or constant applying it,
||| so it is spelled from there, never looked up in a table by its ordinal.
public export
record PredRef (0 r : Roster) where
  constructor MkPredRef
  ord : Nat
  spell : PredSpell r

export
Eq (PredRef r) where
  a == b = a.ord == b.ord

||| A non-empty set of a region's relations: one relation and any others, so no side of an edge is empty.
public export
record Side (n : Nat) where
  constructor MkSide
  first : Fin n
  rest : RelSet n

export
sideSet : Side n -> RelSet n
sideSet s = union (single s.first) s.rest

||| A non-empty set as a side: its least relation and the others; none for the empty set.
export
sideOf : {n : Nat} -> RelSet n -> Lookup (Side n)
sideOf s = mapLookup (\i => MkSide i (without s (single i))) (leastMember s)

||| One equi-join key of an edge: its first side's column, its second side's, and the relations whose columns share
||| their class (the equalities of the region's edges, transitively). PostgreSQL joins by the equality only where every
||| member of that class is a relation it joins: one fixed by a constant, a parameter or an outer row makes each side a
||| filter by that value and leaves no join clause, so no key is formed over such a class (Plan.Rel), and a fence keeps a
||| key only where its class lies inside the fence (its providers are its parameters).
public export
record EquiPair (n : Nat) where
  constructor MkEquiPair
  keyLeft : ColRef n
  keyRight : ColRef n
  classRels : RelSet n

||| An edge's equi-join keys: none, or its column pairs (its first side's column first), its predicate exactly their
||| equalities, so a hash or merge join may join by them and a semijoin over them may run over its inner side made
||| unique.
public export
data EquiKeys : Nat -> Type where
  NoEquiKeys : EquiKeys n
  HasEquiKeys : List1 (EquiPair n) -> EquiKeys n

||| One join predicate as a hyperedge (Moerkotte and Neumann's (u, v)), by what it joins: an inner join's predicate
||| between its two sides; a semijoin's or antijoin's correlated predicate (one EXISTS or NOT EXISTS sub-select), its
||| inner side exactly that sub-select's relations, which nothing outside it reads, its outer side the relations it
||| names; or a lateral fence's reference to the providers whose columns its probes read, which orders the join and
||| applies no predicate: an inner join for a lateral fence or a builtin's call, a semijoin or antijoin for a tested
||| fence (an existence test's inner side, its predicate inside it). Every side is non-empty, by its type.
public export
data Edge : {0 r : Roster} -> Nat -> Type where
  InnerEdge : (left : Side n) -> (right : Side n) -> (PredRef r) -> EquiKeys n -> Edge {r} n
  SemiEdge : (outer : Side n) -> (inner : Side n) -> (PredRef r) -> EquiKeys n -> Edge {r} n
  AntiEdge : (outer : Side n) -> (inner : Side n) -> (PredRef r) -> EquiKeys n -> Edge {r} n
  LateralEdge : JoinType -> (providers : Side n) -> (fence : Side n) -> Edge {r} n
  ||| A cross product between two parts of a region no predicate connects (Plan.Rel joins its components so): an
  ||| inner join applying no predicate, `ON true`.
  CrossEdge : (left : Side n) -> (right : Side n) -> Edge {r} n

||| The join an edge makes: a lateral reference joins as its join type states.
public export
(.kind) : Edge {r} n -> JoinType
(.kind) (InnerEdge _ _ _ _) = JoinInner
(.kind) (SemiEdge _ _ _ _) = JoinSemi
(.kind) (AntiEdge _ _ _ _) = JoinAnti
(.kind) (LateralEdge k _ _) = k
(.kind) (CrossEdge _ _) = JoinInner

||| An edge's first side (an inner edge's left, a semijoin's or antijoin's outer side, a lateral fence's providers).
export
(.left) : Edge {r} n -> RelSet n
(.left) (InnerEdge l _ _ _) = sideSet l
(.left) (SemiEdge l _ _ _) = sideSet l
(.left) (AntiEdge l _ _ _) = sideSet l
(.left) (LateralEdge _ l _) = sideSet l
(.left) (CrossEdge l _) = sideSet l

||| An edge's second side (a semijoin's or antijoin's inner side, the lateral fence).
export
(.right) : Edge {r} n -> RelSet n
(.right) (InnerEdge _ rg _ _) = sideSet rg
(.right) (SemiEdge _ rg _ _) = sideSet rg
(.right) (AntiEdge _ rg _ _) = sideSet rg
(.right) (LateralEdge _ _ rg) = sideSet rg
(.right) (CrossEdge _ rg) = sideSet rg

export
(.equi) : Edge {r} n -> EquiKeys n
(.equi) (InnerEdge _ _ _ k) = k
(.equi) (SemiEdge _ _ _ k) = k
(.equi) (AntiEdge _ _ _ k) = k
(.equi) (LateralEdge _ _ _) = NoEquiKeys
(.equi) (CrossEdge _ _) = NoEquiKeys

export
hasEquiKeys : Edge {r} n -> Bool
hasEquiKeys e = case e.equi of
  HasEquiKeys _ => True
  NoEquiKeys => False

||| The predicates an edge applies: its one, or none for a lateral reference.
export
edgePreds : Edge {r} n -> List (PredRef r)
edgePreds (InnerEdge _ _ p _) = [p]
edgePreds (SemiEdge _ _ p _) = [p]
edgePreds (AntiEdge _ _ p _) = [p]
edgePreds (LateralEdge _ _ _) = []
edgePreds (CrossEdge _ _) = []

||| A predicate over one relation, applied at its scan: `pred` is its ordinal.
public export
record LocalPred {0 r : Roster} (n : Nat) where
  constructor MkLocalPred
  pred : (PredRef r)
  rel : Fin n

||| How many of a region's rows the statement keeps: all, or the first rows of its wanted order up to an int8 term (a
||| literal or a parameter, spelled under its statement).
public export
data RowLimit : (0 r : Roster) -> Type where
  AllRows : RowLimit r
  FirstRows : Spell r -> RowLimit r

||| Whether the statement's result is a set its region proves (duplicates are a bug), a set the statement makes by
||| removing duplicates (`SELECT DISTINCT`: a set head whose region's rows may repeat), or a bag.
public export
data RowsKind = SetRows | DedupedRows | BagRows

||| Whether the rows of the query `q` are a set: by Analysis.Closure's proof that they are distinct, or a bag.
public export
data RowsDistinct : {0 r : Roster} -> (0 q : (SomeRel r)) -> RowsKind -> Type where
  RowsAreDistinct : (0 p : DistinctProof q) -> RowsDistinct {r} q SetRows
  ||| The statement removes duplicates itself: distinct by its DISTINCT or its GROUP BY, no proof of the region's.
  RowsDeduped : RowsDistinct {r} q DedupedRows
  RowsMayRepeat : RowsDistinct {r} q BagRows

||| A disjoint split preserves its input's multiplicity. Rules may overlap, so their union removes duplicates.
public export
data ArmRows = ArmSet | ArmBag | RuleSet

public export
armRowsKind : ArmRows -> RowsKind
armRowsKind ArmSet = SetRows
armRowsKind ArmBag = BagRows
armRowsKind RuleSet = DedupedRows

public export
unionKind : ArmRows -> UnionKind
unionKind RuleSet = UnionDistinct
unionKind ArmSet = UnionAll
unionKind ArmBag = UnionAll

||| What an existence test keeps of its region's rows: those its inner side holds a row for, or those it holds none for.
public export
data Probed = ProbeHolds | ProbeAbsent

||| An existence test over one relation that reads none of its region's relations, its seek bound by parameters alone
||| (den's absence guards): a constant predicate PostgreSQL runs once, as an InitPlan under its sublink plan name
||| exists_<n> (Plan.Project numbers them in planning order for the advice), printed `[NOT] EXISTS (SELECT 1 FROM (SELECT
||| 1 FROM t AS g_o WHERE pred OFFSET 0) AS q_o)`, its relation read by its planned key seek `seek` under the plan name
||| q_<its occurrence>. A probe with no planned seek is not written: its region builder refuses it (SeekNotPlanned).
public export
record SeekProbe {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkSeekProbe
  probed : Probed
  occurrence : OccId
  relation : QualName
  table : QualIdent
  seek : TableSeek ip relation
  pred : (PredRef r)
  visits : CardBound
  pin : AccessPin

||| An existence test over one imported relation that reads none of its region's relations, its key seek (or declared
||| whole scan) bound by parameters and constants alone: a constant predicate PostgreSQL runs once, as an InitPlan under
||| its sublink plan name `exists_<n>`, printed `[NOT] EXISTS (SELECT 1 FROM (SELECT 1 FROM <view> AS g_<o> WHERE pred
||| OFFSET 0) AS q_<o>)`, its barrier view planned under `q_<o>` and its publisher's relation under `<view>` (or
||| `<view>_<k>` when repeated in the statement), advised by `read`.
public export
record ImportProbe (0 r : Roster) where
  constructor MkImportProbe
  probed : Probed
  occurrence : OccId
  relation : QualName
  view : QualIdent
  read : ImportRead relation
  pred : (PredRef r)
  visits : CardBound
  pin : AccessPin
  barrier : ViewBarrier

||| An existence test reading none of its region's relations: over one local relation by its key seek (SeekProbe), over
||| one imported relation through its barrier view (ImportProbe), or over an inner side of several relations, nested
||| tests or a union that reads no row of the region at all: a constant, the statement's shared test whose CTE `shared`
||| names (SharedTest, computed once for the whole statement, however many arms test it), printed `[NOT] EXISTS (SELECT 1
||| FROM q_<shared>)` and run once, as an InitPlan.
public export
data ConstProbe : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
  BySeek : SeekProbe {r} ip -> ConstProbe {r} ip
  ByImport : ImportProbe r -> ConstProbe {r} ip
  ByShared : Probed -> (shared : PlanName) -> ConstProbe {r} ip

||| An existence test over a relation parameter's rows that reads no relation of its region (an uncorrelated EXISTS,
||| which PostgreSQL runs once, as an InitPlan exists_<n>): its predicate ordinal, whether a row must exist, the
||| occurrence its unnest is read under (advised NO_GATHER under exists_<n>), and its sub-select, spelled under the
||| statement that prints it.
public export
record ConstTest (0 r : Roster) where
  constructor MkConstTest
  ord : Nat
  probed : Probed
  occurrence : OccId
  body : {0 a : Nat} -> (StatementSpelling r) a -> Outcome (SelectStmt a)

||| A predicate over no relation, applied in the outermost WHERE: a condition, or an existence test (a sublink, which a
||| WHERE alone holds, as a conjunct).
public export
data ConstPred : (0 r : Roster) -> Type where
  Holding : PredRef r -> ConstPred r
  Testing : ConstTest r -> ConstPred r

||| A constant predicate's ordinal in its statement.
public export
constOrd : (ConstPred r) -> Nat
constOrd (Holding p) = p.ord
constOrd (Testing t) = t.ord

||| One join problem over `n` relations. `rels` holds at most eight relations once fenced (Plan.Enumerate.partitionFences); `want` is the
||| order the statement must deliver, empty for none; `constants` are the predicates over no relation (parameters
||| alone), applied in the outermost WHERE. `probes` are its existence tests over a relation that reads none of its
||| own (ConstProbe), applied there too. `rowsOf s p` is Analysis.Bounds' worst-case bound (AGM, over the region's
||| facts) of the rows of the relations `s` joined, per binding of the columns of the relations `p` (no relation of
||| `p` in `s`): the region builder fills it from `boundOf`, so every subset the enumeration forms takes the tightest
||| proved bound. Semijoin and antijoin inner sides are never in an `s` it is asked about: their rows are filters.
public export
record JoinRegion {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) (n : Nat) where
  constructor MkJoinRegion
  output : (Heading r)
  rowsOf : RelSet n -> RelSet n -> CardBound
  rels : Vect n (RegionRel {r} ip fv n)
  edges : List (Edge {r} n)
  locals : List (LocalPred {r} n)
  constants : List (ConstPred r)
  probes : List (ConstProbe {r} ip)
  want : List (SortKey n)
  limit : (RowLimit r)
  rowsKind : RowsKind

export
regionWidth : {n : Nat} -> JoinRegion {r} ip fv n -> Nat
regionWidth _ = n

||| Relation `rel` of a region.
public export
relAt : JoinRegion {r} ip fv n -> Fin n -> RegionRel {r} ip fv n
relAt rg rel = index rel rg.rels

||| One planned access of a relation: its first, or a later one by its position among the rest. A plan scans a
||| relation by a reference to one of its own accesses, so no plan names an access its relation lacks.
public export
data AccessRef : Grizzle.Base.Prelude.NonEmpty a -> Type where
  FirstAccess : AccessRef (MkNonEmpty x xs)
  LaterAccess : Fin (length xs) -> AccessRef (MkNonEmpty x xs)

||| The access a reference names.
public export
accessAt : (as : Grizzle.Base.Prelude.NonEmpty a) -> AccessRef as -> a
accessAt (MkNonEmpty x _) FirstAccess = x
accessAt (MkNonEmpty _ xs) (LaterAccess i) = index' xs i

||| An access's number among its relation's (0 the first), for plan codes and reports.
export
accessNumber : AccessRef as -> Nat
accessNumber FirstAccess = 0
accessNumber (LaterAccess i) = S (finToNat i)

||| Every access of a relation beside its reference, in order.
export
accessRefs : (as : Grizzle.Base.Prelude.NonEmpty a) -> List (AccessRef as, a)
accessRefs (MkNonEmpty x xs) = (FirstAccess, x) :: zipWith (\i, y => (LaterAccess i, y)) (everyRel (length xs)) xs

||| The access `k` of relation `rel`, beside its relation.
public export
accessOf : (rg : JoinRegion {r} ip fv n) -> (rel : Fin n) -> AccessRef (relAt rg rel).accesses -> RelAccess {r} ip fv n
accessOf rg rel k = MkRelAccess (relAt rg rel) (accessAt (relAt rg rel).accesses k)

-- ---------------------------------------------------------------------------------------------------------------
-- Fences: a region past eight relations is split into fenced sub-problems, each its own join problem planned under its
-- own `@plan_name`.

||| The width of a join problem PostgreSQL plans exhaustively: join_collapse_limit and from_collapse_limit (both 8 by
||| default, read and never set at the session handshake). Every fenced region is within it by its type (Fence.fits,
||| Problem.topFits), which only Plan.Enumerate.partitionFences proves. Past it PostgreSQL splits the join problem
||| itself, and a JOIN_ORDER over the whole region is reported "matched, failed" (PG19, qti-pie Checks'
||| currentRefusedCounts at sixteen relations, lane R4-ICE).
|||
||| @limitKind published
||| @owner PostgreSQL 19, the planner's join_collapse_limit and from_collapse_limit
||| @unit FROM items of one join problem
||| @scope one query level's join search (deconstruct_jointree)
||| @constraint default the handshake reads and grizzle never sets
||| @source src/backend/utils/misc/guc_parameters.dat (join_collapse_limit, from_collapse_limit)
||| @quote The planner will flatten explicit JOIN constructs into lists of FROM items whenever a list of no more than this many items would result.
||| @verified 2026-12-15
public export
joinProblemCap : Nat
joinProblemCap = 8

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

||| A join problem's plan, of its region `r`: a scan of relation `rel` by a reference to one of its planned accesses (so a
||| plan can only scan by a planned access), or a join of an outer and an inner side by a method, applying predicates `preds` (their
||| ordinals).
public export
data JoinPlan : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (0 rg : JoinRegion {r} ip fv n) -> Type where
  Scan : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> (rel : Fin n) -> (access : AccessRef (relAt rg rel).accesses) -> JoinPlan {r} rg
  Join : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> JoinMethod -> JoinShape -> (preds : List (PredRef r)) -> (outer : JoinPlan {r} rg) -> (inner : JoinPlan {r} rg) -> JoinPlan {r} rg

||| The relations a plan reads.
export
relsOf : {0 rg : JoinRegion {r} ip fv n} -> JoinPlan {r} rg -> RelSet n
relsOf (Scan rel _) = single rel
relsOf (Join _ _ _ o i) = union (relsOf o) (relsOf i)

||| The relations in preorder, by an accumulator (linear).
export
preorderRels : {0 rg : JoinRegion {r} ip fv n} -> JoinPlan {r} rg -> List (Fin n)
preorderRels {r} p = go p []
  where
    go : JoinPlan {r} rg -> List (Fin n) -> List (Fin n)
    go (Scan rel _) acc = rel :: acc
    go (Join _ _ _ o i) acc = go o (go i acc)

||| A plan's structural key, the last tie-break between equal costs: a scan by its relation and access, a fenced scan
||| beside the key of the fence plan it reads, a join by its method and shape and its two sides, a union by its arms'
||| keys in order. Ordered as the preorder code it replaces (scan before join, fields in order, a key before any it is
||| a prefix of), so the plan chosen among equal costs is unchanged.
public export
data PlanKey : Type where
  ScanKey : (rel : Nat) -> (access : Nat) -> PlanKey
  FencedKey : (rel : Nat) -> (access : Nat) -> (fence : PlanKey) -> PlanKey
  JoinKey : (method : Nat) -> (shape : Nat) -> (outer : PlanKey) -> (inner : PlanKey) -> PlanKey
  ArmsKey : List PlanKey -> PlanKey

thenOrd : Ordering -> Lazy Ordering -> Ordering
thenOrd EQ o = o
thenOrd o _ = o

mutual
  export
  compareKey : PlanKey -> PlanKey -> Ordering
  compareKey (ScanKey rg a) (ScanKey r' a') = thenOrd (compare rg r') (compare a a')
  compareKey (ScanKey rg a) (FencedKey r' a' _) = thenOrd (compare rg r') (thenOrd (compare a a') LT)
  compareKey (FencedKey rg a _) (ScanKey r' a') = thenOrd (compare rg r') (thenOrd (compare a a') GT)
  compareKey (FencedKey rg a f) (FencedKey r' a' f') = thenOrd (compare rg r') (thenOrd (compare a a') (compareKey f f'))
  compareKey (JoinKey m s o i) (JoinKey m' s' o' i') =
    thenOrd (compare m m') (thenOrd (compare s s') (thenOrd (compareKey o o') (compareKey i i')))
  compareKey (ArmsKey xs) (ArmsKey ys) = compareKeys xs ys
  compareKey (JoinKey _ _ _ _) (ScanKey _ _) = GT
  compareKey (JoinKey _ _ _ _) (FencedKey _ _ _) = GT
  compareKey (ScanKey _ _) (JoinKey _ _ _ _) = LT
  compareKey (FencedKey _ _ _) (JoinKey _ _ _ _) = LT
  compareKey (ArmsKey _) _ = GT
  compareKey _ (ArmsKey _) = LT

  compareKeys : List PlanKey -> List PlanKey -> Ordering
  compareKeys [] [] = EQ
  compareKeys [] (_ :: _) = LT
  compareKeys (_ :: _) [] = GT
  compareKeys (x :: xs) (y :: ys) = thenOrd (compareKey x y) (compareKeys xs ys)

export
Eq PlanKey where
  a == b = compareKey a b == EQ

export
Ord PlanKey where
  compare = compareKey

||| Two arms' keys side by side, in order.
export
armsKey : PlanKey -> PlanKey -> PlanKey
armsKey (ArmsKey xs) k = ArmsKey (xs ++ [k])
armsKey k k' = ArmsKey [k, k']

||| A plan's structural key: every scan's relation and access, every join's method and shape, so two plans have one key
||| exactly when they are one plan.
export
planKey : JoinPlan {r} rg -> PlanKey
planKey (Scan rel k) = ScanKey (finToNat rel) (accessNumber k)
planKey (Join m sh _ o i) = JoinKey (methodCost m) (shapeCode sh) (planKey o) (planKey i)

||| A size a plan's work is counted in: the rows one probe of a scan visits, unbounded by any constant (each scan's own
||| variable, never N: two fan-outs are two sizes, a course's
||| classes are not a standing's learners); a scan's size is its relation's place, its index,
||| its seek's shape and the index columns left after its bound prefix (whatever relations bind it: a column bound by either of two equal columns gives the same rows),
||| the rows a probe of it gives and visits alike; an array or relation parameter's length; a fence's rows, and one run of its
||| plan. Every one is at least 1 where the work is compared (asymptotically).
public export
data Degree = ScanDegree Nat Nat Nat Nat | ArrayLength RowsSource | FenceRows Nat Nat | FenceRun Nat Nat

compareRowsSource : RowsSource -> RowsSource -> Ordering
compareRowsSource RowsOfParent RowsOfParent = EQ
compareRowsSource RowsOfParent _ = LT
compareRowsSource _ RowsOfParent = GT
compareRowsSource (RowsOfParam a) (RowsOfParam b) = compare a b
compareRowsSource (RowsOfParam _) _ = LT
compareRowsSource _ (RowsOfParam _) = GT
compareRowsSource (RowsAdded a) (RowsAdded b) =
  case compare a.schema.schemaText b.schema.schemaText of
    EQ => compare a.name.userNameText b.name.userNameText
    o => o

eqRowsSource : RowsSource -> RowsSource -> Bool
eqRowsSource RowsOfParent RowsOfParent = True
eqRowsSource (RowsOfParam a) (RowsOfParam b) = a == b
eqRowsSource (RowsAdded a) (RowsAdded b) =
  a.schema.schemaText == b.schema.schemaText && a.name.userNameText == b.name.userNameText
eqRowsSource _ _ = False

compareDegree : Degree -> Degree -> Ordering
compareDegree (ScanDegree a1 b1 c1 d1) (ScanDegree a2 b2 c2 d2) =
  case compare a1 a2 of
    EQ => case compare b1 b2 of
      EQ => case compare c1 c2 of
        EQ => compare d1 d2
        o => o
      o => o
    o => o
compareDegree (ScanDegree _ _ _ _) _ = LT
compareDegree _ (ScanDegree _ _ _ _) = GT
compareDegree (ArrayLength a) (ArrayLength b) = compareRowsSource a b
compareDegree (ArrayLength _) _ = LT
compareDegree _ (ArrayLength _) = GT
compareDegree (FenceRows a1 b1) (FenceRows a2 b2) =
  case compare a1 a2 of
    EQ => compare b1 b2
    o => o
compareDegree (FenceRows _ _) _ = LT
compareDegree _ (FenceRows _ _) = GT
compareDegree (FenceRun a1 b1) (FenceRun a2 b2) =
  case compare a1 a2 of
    EQ => compare b1 b2
    o => o

eqDegree : Degree -> Degree -> Bool
eqDegree (ScanDegree a1 b1 c1 d1) (ScanDegree a2 b2 c2 d2) =
  a1 == a2 && b1 == b2 && c1 == c2 && d1 == d2
eqDegree (ArrayLength a) (ArrayLength b) = eqRowsSource a b
eqDegree (FenceRows a1 b1) (FenceRows a2 b2) = a1 == a2 && b1 == b2
eqDegree (FenceRun a1 b1) (FenceRun a2 b2) = a1 == a2 && b1 == b2
eqDegree _ _ = False

compareDegreeList : List Degree -> List Degree -> Ordering
compareDegreeList [] [] = EQ
compareDegreeList [] (_ :: _) = LT
compareDegreeList (_ :: _) [] = GT
compareDegreeList (x :: xs) (y :: ys) = case compareDegree x y of
  EQ => compareDegreeList xs ys
  o => o

export
eqDegreeList : List Degree -> List Degree -> Bool
eqDegreeList [] [] = True
eqDegreeList (x :: xs) (y :: ys) = eqDegree x y && eqDegreeList xs ys
eqDegreeList _ _ = False

export
Eq Degree where
  x == y = eqDegree x y

export
Ord Degree where
  compare x y = compareDegree x y

degreeHash : Degree -> Integer
degreeHash (ScanDegree a b c d) =
  let x = cast a * 131 + cast b
      y = x * 131 + cast c
   in (y * 131 + cast d) .&. 0x1FFFFFFFFFFFFF
degreeHash (ArrayLength RowsOfParent) = 7919
degreeHash (ArrayLength (RowsOfParam s)) =
  foldl (\acc, ch => ((acc * 131 + cast (ord ch)) .&. 0x1FFFFFFFFFFFFF)) 104729 (fastUnpack s)
degreeHash (ArrayLength (RowsAdded q)) =
  let h1 = foldl (\acc, ch => ((acc * 131 + cast (ord ch)) .&. 0x1FFFFFFFFFFFFF)) 224737 (fastUnpack q.schema.schemaText)
   in foldl (\acc, ch => ((acc * 131 + cast (ord ch)) .&. 0x1FFFFFFFFFFFFF)) h1 (fastUnpack q.name.userNameText)
degreeHash (FenceRows a b) = ((2 * 1000003 + cast a) * 1000003 + cast b) .&. 0x1FFFFFFFFFFFFF
degreeHash (FenceRun a b) = ((3 * 1000003 + cast a) * 1000003 + cast b) .&. 0x1FFFFFFFFFFFFF

||| Deterministic bounded integer hash of a sorted multiset of `Degree` sizes (for bucketing equal-degree monomials).
export
hashSizes : List Degree -> Integer
hashSizes = foldl (\acc, d => ((acc * 65599 + degreeHash d) .&. 0x1FFFFFFFFFFFFF)) 17

||| A product of sizes times a positive count, its sizes sorted (a multiset), with cached degree (`length sizes`).
public export
record Monomial where
  constructor MkMonomial
  count : Nat
  deg : Nat
  sizes : List Degree

||| The count 1, of no size.
export
unitMonomial : Monomial
unitMonomial = MkMonomial 1 0 []

-- Two sorted multisets merged.
mergeSizes : List Degree -> List Degree -> List Degree
mergeSizes [] ys = ys
mergeSizes xs [] = xs
mergeSizes (x :: xs) (y :: ys) = case compareDegree x y of
  GT => y :: mergeSizes (x :: xs) ys
  _ => x :: mergeSizes xs (y :: ys)

||| The product of two monomials.
export
timesMonomial : Monomial -> Monomial -> Monomial
timesMonomial a b =
  if a.deg == 0 then (if a.count == 1 then b else { count := a.count * b.count } b)
  else if b.deg == 0 then (if b.count == 1 then a else { count := a.count * b.count } a)
  else MkMonomial (a.count * b.count) (a.deg + b.deg) (mergeSizes a.sizes b.sizes)

||| A scan's rows per probe as a monomial: a constant count, the arrays' lengths, and, where the bound grows with N, the
||| scan's own size (`own`) in place of N.
export
monomialOf : Degree -> CardBound -> Monomial
monomialOf own b =
  let ds = foldr (\a, acc => mergeSizes [ArrayLength a] acc) (if b.tables.num == 0 then [] else [own]) b.arrays in
  MkMonomial b.factor (length ds) ds

||| The work of a plan: the rows its scans visit in all, normalized by dropping monomials strictly divided by a term of
||| degree >= 3 (`terms`, sorted ascending by `(deg, sizes)`, positive counts) paired with its exact univariate degree
||| profile (`profile`, sorted descending by `deg`, positive counts). Both components are exact semiring homomorphisms
||| under `addWork` and `timesWork`, remaining identical to exact `Work` on every degree <= 2 plan while preserving
||| probe-early vs probe-late ordering and collapsing n! prefix chains on wide cliques.
public export
record Work where
  constructor MkWork
  terms : List Monomial
  profile : List (Nat, Nat)

||| No work.
export
noWork : Work
noWork = MkWork [] []

compareMonomialKey : Monomial -> Monomial -> Ordering
compareMonomialKey a b = case compare a.deg b.deg of
  EQ => compareDegreeList a.sizes b.sizes
  o => o

-- Insert a monomial into a strictly-ascending-by-(deg, sizes) list, merging counts on equal keys.
addMonomial : Monomial -> List Monomial -> List Monomial
addMonomial m ms = if m.count == 0 then ms else go ms
  where
    go : List Monomial -> List Monomial
    go [] = [m]
    go (x :: rest) = case compareMonomialKey m x of
      LT => m :: x :: rest
      EQ => { count := x.count + m.count } x :: rest
      GT => x :: go rest

-- Linear-time merge of two strictly-ascending-by-(deg, sizes) monomial lists.
mergeMonomials : List Monomial -> List Monomial -> List Monomial
mergeMonomials [] ys = ys
mergeMonomials xs [] = xs
mergeMonomials (x :: xs) (y :: ys) = case compareMonomialKey x y of
  LT => x :: mergeMonomials xs (y :: ys)
  GT => y :: mergeMonomials (x :: xs) ys
  EQ => { count := x.count + y.count } x :: mergeMonomials xs ys

-- Merge two descending-by-degree univariate profiles, summing counts on equal degrees.
addProfile : List (Nat, Nat) -> List (Nat, Nat) -> List (Nat, Nat)
addProfile [] ys = ys
addProfile xs [] = xs
addProfile ((d1, c1) :: xs) ((d2, c2) :: ys) = case compare d1 d2 of
  GT => (d1, c1) :: addProfile xs ((d2, c2) :: ys)
  LT => (d2, c2) :: addProfile ((d1, c1) :: xs) ys
  EQ => (d1, c1 + c2) :: addProfile xs ys

timesProfile : Monomial -> List (Nat, Nat) -> List (Nat, Nat)
timesProfile m ps = if m.count == 0 then [] else map (\(d, c) => (m.deg + d, m.count * c)) ps

-- Lexicographic comparison of descending-by-degree univariate profiles (exact asymptotic order of W(N, ..., N)).
compareProfile : List (Nat, Nat) -> List (Nat, Nat) -> Ordering
compareProfile [] [] = EQ
compareProfile [] (_ :: _) = LT
compareProfile (_ :: _) [] = GT
compareProfile ((d1, c1) :: xs) ((d2, c2) :: ys) = case compare d1 d2 of
  EQ => case compare c1 c2 of
    EQ => compareProfile xs ys
    o => o
  o => o

||| One monomial's work.
export
oneWork : Monomial -> Work
oneWork m = if m.count == 0 then noWork else MkWork [m] [(m.deg, m.count)]

-- Whether multiset `xs` is a proper sub-multiset of `ys` (both sorted ascending).
export
properSub : List Degree -> List Degree -> Bool
properSub = go False
  where
    go : Bool -> List Degree -> List Degree -> Bool
    go strict [] [] = strict
    go _ [] (_ :: _) = True
    go _ (_ :: _) [] = False
    go strict (a :: as) (b :: bs) = case compareDegree a b of
      EQ => go strict as bs
      GT => go True (a :: as) bs
      LT => False

-- Drop monomials strictly divided by a monomial of degree >= 3 in an ascending-by-(deg, sizes) list: exact semiring
-- homomorphism under both `addWork` and `timesWork` (multiplying by any monomial preserves `y.deg >= 3` and
-- `properSub`), leaving every degree <= 2 polynomial untouched while collapsing wide-clique prefix chains.
maximalMonomials : List Monomial -> List Monomial
maximalMonomials xs = fst (go xs)
  where
    go : List Monomial -> (List Monomial, Bool)
    go [] = ([], False)
    go (x :: rest) =
      let (rs, has3) = go rest in
      if not has3 then (x :: rs, x.deg >= 3)
      else if any (\y => y.deg >= 3 && x.deg < y.deg && properSub x.sizes y.sizes) rs
        then (rs, True)
        else (x :: rs, True)

||| The sum of two works, preserving maximal high-degree monomials and exact degree profile.
export
addWork : Work -> Work -> Work
addWork (MkWork [] _) w = w
addWork w (MkWork [] _) = w
addWork (MkWork a pa) (MkWork b pb) =
  let p = addProfile pa pb
      ms = mergeMonomials a b
   in case p of
        ((maxD, _) :: _) => MkWork (if maxD < 3 then ms else maximalMonomials ms) p
        [] => MkWork ms p

||| A work run once per row of `m`: each term times `m`. Since `ts` is strictly ascending by `(deg, sizes)` and
||| multiset union with a fixed sorted list `m.sizes` strictly preserves lexicographic order on equal-length lists,
||| `map (timesMonomial m) ts` stays strictly ascending in O(|ts|) without quadratic re-insertion.
export
timesWork : Monomial -> Work -> Work
timesWork m w@(MkWork ts ps) =
  if m.count == 0 then noWork
  else if m.deg == 0 && m.count == 1 then w
  else if m.deg == 0 then MkWork (map (\t => { count := m.count * t.count } t) ts) (timesProfile m ps)
  else MkWork (map (timesMonomial m) ts) (timesProfile m ps)

-- Cancel matching monomials between two sorted lists in one O(|a| + |b|) pass, returning (a - b, maxDeg(a - b), b - a, maxDeg(b - a)).
cancelBothMax : List Monomial -> List Monomial -> (List Monomial, Nat, List Monomial, Nat)
cancelBothMax [] ys = ([], 0, ys, maxDeg ys)
  where
    maxDeg : List Monomial -> Nat
    maxDeg [] = 0
    maxDeg (z :: zs) = foldl (\acc, m => if m.deg > acc then m.deg else acc) z.deg zs
cancelBothMax xs [] = (xs, maxDeg xs, [], 0)
  where
    maxDeg : List Monomial -> Nat
    maxDeg [] = 0
    maxDeg (z :: zs) = foldl (\acc, m => if m.deg > acc then m.deg else acc) z.deg zs
cancelBothMax (x :: xs) (y :: ys) = case compareMonomialKey x y of
  LT => let (ax, ma, by, mb) = cancelBothMax xs (y :: ys) in (x :: ax, if x.deg > ma then x.deg else ma, by, mb)
  GT => let (ax, ma, by, mb) = cancelBothMax (x :: xs) ys in (ax, ma, y :: by, if y.deg > mb then y.deg else mb)
  EQ =>
    let (ax, ma, by, mb) = cancelBothMax xs ys in
    if x.count > y.count then ({ count := minus x.count y.count } x :: ax, if x.deg > ma then x.deg else ma, by, mb)
    else if y.count > x.count then (ax, ma, { count := minus y.count x.count } y :: by, if y.deg > mb then y.deg else mb)
    else (ax, ma, by, mb)

-- Whether every monomial in `as` properly divides some monomial in `bs` (checking cached degree strictly first).
allProperlyDivide : List Monomial -> List Monomial -> Bool
allProperlyDivide [] _ = True
allProperlyDivide (m :: ms) bs =
  if any (\n => m.deg < n.deg && properSub m.sizes n.sizes) bs
    then allProperlyDivide ms bs
    else False

-- Zero-allocation tail-recursive cancellation summary returning (hasA, maxDegA, hasB, maxDegB) for (a - b, b - a).
cancelSummary : List Monomial -> List Monomial -> Bool -> Nat -> Bool -> Nat -> (Bool, Nat, Bool, Nat)
cancelSummary [] [] ha ma hb mb = (ha, ma, hb, mb)
cancelSummary [] (y :: ys) ha ma _ mb = cancelSummary [] ys ha ma True (if y.deg > mb then y.deg else mb)
cancelSummary (x :: xs) [] _ ma hb mb = cancelSummary xs [] True (if x.deg > ma then x.deg else ma) hb mb
cancelSummary (x :: xs) (y :: ys) ha ma hb mb = case compareMonomialKey x y of
  LT => cancelSummary xs (y :: ys) True (if x.deg > ma then x.deg else ma) hb mb
  GT => cancelSummary (x :: xs) ys ha ma True (if y.deg > mb then y.deg else mb)
  EQ =>
    if x.count > y.count then cancelSummary xs ys True (if x.deg > ma then x.deg else ma) hb mb
    else if y.count > x.count then cancelSummary xs ys ha ma True (if y.deg > mb then y.deg else mb)
    else cancelSummary xs ys ha ma hb mb

||| How two works or two row counts compare asymptotically: below, the same, above, or apart (no sizes decide them).
public export
data SizeOrder = SizeBelow | SizeSame | SizeAbove | SizeApart

maxWorkOrder : List Monomial -> List Monomial -> SizeOrder
maxWorkOrder a b = case cancelSummary a b False 0 False 0 of
  (False, _, False, _) => SizeSame
  (False, _, True, _) => SizeBelow
  (True, _, False, _) => SizeAbove
  (True, maxA, True, maxB) => case compare maxA maxB of
    EQ => SizeApart
    LT => let (a', _, b', _) = cancelBothMax a b in if allProperlyDivide a' b' then SizeBelow else SizeApart
    GT => let (a', _, b', _) = cancelBothMax a b in if allProperlyDivide b' a' then SizeAbove else SizeApart

maxWorkDomOrder : List Monomial -> List Monomial -> SizeOrder
maxWorkDomOrder a b = case cancelSummary a b False 0 False 0 of
  (False, _, False, _) => SizeSame
  (False, _, True, _) => SizeBelow
  (True, _, False, _) => SizeAbove
  (True, maxA, True, maxB) =>
    if maxA < maxB
      then let (a', _, b', _) = cancelBothMax a b in if allProperlyDivide a' b' then SizeBelow else SizeApart
      else SizeApart

||| Two works compared lexicographically on `(terms, univariate degree profile)`.
export
workOrder : Work -> Work -> SizeOrder
workOrder (MkWork a pa) (MkWork b pb) = case maxWorkOrder a b of
  SizeBelow => SizeBelow
  SizeAbove => SizeAbove
  SizeApart => SizeApart
  SizeSame => case compareProfile pa pb of
    LT => SizeBelow
    GT => SizeAbove
    EQ => SizeSame

||| Work `a` is asymptotically less than work `b` (strictly below in `workOrder`).
export
workBelow : Work -> Work -> Bool
workBelow a b = case workOrder a b of
  SizeBelow => True
  _ => False

||| Bellman-sound dominance verdict between two works: `WorkDomBelow` means `a` strictly beats `b` in every parent
||| context (`max(a) <= max(b)` and `profile(a) < profile(b)`), `WorkDomSame` means equal profile and `max(a) <= max(b)`
||| (falls through to counts/tieBreak), and `WorkDomNot` means `a` cannot dominate `b`.
public export
data WorkDom = WorkDomBelow | WorkDomSame | WorkDomNot

-- True iff `maxWorkDomOrder a b` is `SizeSame` or `SizeBelow`. Zero-allocation fast pass with instant exit on any
-- excess term of `a - b` of degree >= `maxDegB` (which can never be properly divided by any term of `b`).
workLeq : Nat -> List Monomial -> List Monomial -> Bool
workLeq maxDegB a b = go a b False 0 False 0
  where
    go : List Monomial -> List Monomial -> Bool -> Nat -> Bool -> Nat -> Bool
    go [] [] ha ma hb mb =
      if not ha then True
      else if not hb || ma >= mb then False
      else let (a', _, b', _) = cancelBothMax a b in allProperlyDivide a' b'
    go [] (y :: ys) ha ma _ mb = go [] ys ha ma True (if y.deg > mb then y.deg else mb)
    go (x :: xs) [] _ ma hb mb =
      if x.deg >= maxDegB then False
      else go xs [] True (if x.deg > ma then x.deg else ma) hb mb
    go (x :: xs) (y :: ys) ha ma hb mb = case compareMonomialKey x y of
      LT => if x.deg >= maxDegB then False
            else go xs (y :: ys) True (if x.deg > ma then x.deg else ma) hb mb
      GT => go (x :: xs) ys ha ma True (if y.deg > mb then y.deg else mb)
      EQ =>
        if x.count > y.count then
          if x.deg >= maxDegB then False
          else go xs ys True (if x.deg > ma then x.deg else ma) hb mb
        else if y.count > x.count then
          go xs ys ha ma True (if y.deg > mb then y.deg else mb)
        else go xs ys ha ma hb mb

export
workDomCheck : Work -> Work -> WorkDom
workDomCheck (MkWork a pa) (MkWork b pb) = case compareProfile pa pb of
  GT => WorkDomNot
  LT =>
    let maxDegB = case pb of { ((d, _) :: _) => d; [] => 0 } in
    if workLeq maxDegB a b then WorkDomBelow else WorkDomNot
  EQ =>
    let maxDegB = case pb of { ((d, _) :: _) => d; [] => 0 } in
    if workLeq maxDegB a b then WorkDomSame else WorkDomNot

||| Two row counts compared: one product of sizes by its count, a proper divisor below, else apart.
export
sizedOrder : Monomial -> Monomial -> SizeOrder
sizedOrder a b = case compare a.deg b.deg of
  EQ => if eqDegreeList a.sizes b.sizes then (case compare a.count b.count of
                                       LT => SizeBelow
                                       EQ => SizeSame
                                       GT => SizeAbove)
        else SizeApart
  LT => if properSub a.sizes b.sizes then SizeBelow else SizeApart
  GT => if properSub b.sizes a.sizes then SizeAbove else SizeApart

||| Least number of equality columns bound by any unbounded table scan in a plan: `Nothing` when every table scan is
||| bounded (O(1) key seek, values, etc.), or `Just k` where a larger `k` is strictly narrower (better). Ordered as a
||| monotone cost component: `Nothing < Just k2 < Just k1` whenever `k2 > k1`.
export
compareUnboundedEq : Maybe Nat -> Maybe Nat -> Ordering
compareUnboundedEq Nothing Nothing = EQ
compareUnboundedEq Nothing (Just _) = LT
compareUnboundedEq (Just _) Nothing = GT
compareUnboundedEq (Just a) (Just b) = compare b a

||| Monotone semilattice join of two plans' worst (least-selective) unbounded table scan equality prefix lengths.
export
worseUnboundedEq : Maybe Nat -> Maybe Nat -> Maybe Nat
worseUnboundedEq Nothing y = y
worseUnboundedEq x Nothing = x
worseUnboundedEq (Just a) (Just b) = Just (min a b)

||| PlanCost: the asymptotic class; the largest worst-case row bound of any input or intermediate result (by
||| compareBound, so N^(3/2) beats N^2 within one class); the least equality-prefix width of any unbounded table scan
||| (`minUnboundedEq`, so narrower prefix seeks beat wider ones before sort-avoidance); the work, the rows its scans
||| visit in all (each scan's visits per run times its runs, a nested loop's inner side running once per outer row), a
||| polynomial over sizes, ordered only partially (workBelow); joins driven by an unbounded outer side (`unboundedOuters`,
||| so O(1) key lookups always lead joins before unbounded prefix seeks); the passes over unbounded inputs; the work
||| bounded by constants; the scans that fetch heap pages; materializations (hash builds, Materialize, Memoize,
||| made-unique sides, sorts); the methods' rank; and the plan's structural code, so equal costs still give one plan.
||| A plan is chosen in two steps: the plans no other plan outranks (`outranks`: no worse class, worst rows and
||| unbounded selectivity, and less work) stand, and of those the least by compareCost, a total order over every field
||| but the work, wins.
public export
record PlanCost where
  constructor MkPlanCost
  growth : Growth
  worstRows : CardBound
  minUnboundedEq : Maybe Nat
  work : Work
  unboundedOuters : Nat
  unboundedPasses : Nat
  cappedWork : Nat
  heapFetches : Nat
  materializations : Nat
  methodRank : Nat
  tieBreak : PlanKey


||| The total order of the second step: class, worst rows, unbounded scan selectivity, the counts, the structural code
||| (the work is the first step's, `outranks`).
export
compareCost : PlanCost -> PlanCost -> Ordering
compareCost a b =
  thenCompare (compare (growthRank a.growth) (growthRank b.growth))
    (thenCompare (compareBound a.worstRows b.worstRows)
      (thenCompare (compareUnboundedEq a.minUnboundedEq b.minUnboundedEq)
        (thenCompare (compare a.unboundedOuters b.unboundedOuters)
          (thenCompare (compare a.unboundedPasses b.unboundedPasses)
            (thenCompare (compare a.cappedWork b.cappedWork)
              (thenCompare (compare a.heapFetches b.heapFetches)
                (thenCompare (compare a.materializations b.materializations)
                  (thenCompare (compare a.methodRank b.methodRank)
                    (compareKey a.tieBreak b.tieBreak)))))))))

||| Cost `x` outranks cost `y`: no worse class, no larger worst rows, no wider unbounded scan, and less work
||| (workBelow). A strict partial order (a product of orders), so of any plans some are outranked by none.
export
outranks : PlanCost -> PlanCost -> Bool
outranks x y =
  if growthRank x.growth > growthRank y.growth then False
  else if compareBound x.worstRows y.worstRows == GT then False
  else if compareUnboundedEq x.minUnboundedEq y.minUnboundedEq == GT then False
  else workBelow x.work y.work

||| The least of plans in two steps: those no other outranks, then the least of them by compareCost.
export
leastPlan : (a -> PlanCost) -> List1 a -> a
leastPlan costOf xs@(x ::: _) =
  let all' = forget xs
      standing = filter (\y => not (any (\z => outranks (costOf z) (costOf y)) all')) all' in
  case standing of
    (s :: ss) => foldl (\b, y => if compareCost (costOf y) (costOf b) == LT then y else b) s ss
    [] => x

||| The larger of two bounds by compareBound.
export
largerBound : CardBound -> CardBound -> CardBound
largerBound a b = case compareBound a b of
  LT => b
  _ => a

||| A mark its select list prints (Plan.Rel's mark sublinks), PostgreSQL's SubPlan or InitPlan exists_<n>: one local
||| relation read under its occurrence by its planned index seek (so Plan.Catalogue's markOccurrence records the seek
||| and the index plan's fixed point retains its index), one imported relation read through its barrier view under its
||| occurrence, or a closed side, a statement of its own read as its statement's shared test, by its CTE name (once per
||| statement).
public export
data MarkSql : {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
  MarkBySeek : (occurrence : OccId) -> (relation : QualName) -> (table : QualIdent) -> (seek : TableSeek ip relation) -> MarkSql ip
  MarkByImport : (occurrence : OccId) -> (relation : QualName) -> (view : QualIdent) -> (read : ImportRead relation) -> (barrier : ViewBarrier) -> MarkSql ip
  MarkOfShared : (shared : PlanName) -> MarkSql ip

||| The output columns a statement prints, each a (Spell r) (its predicates are held where they are applied, (PredRef r)),
||| and the marks they print, in the order they print them (the select list's, each term's in its own: a term reading a
||| mark twice prints it twice, each a SubPlan of its own): PostgreSQL plans the select list before the WHERE, so these
||| are the first sublinks of their problem.
public export
record RegionSql {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkRegionSql
  select : List (SqlIdent, ItemSpell r)
  marks : List (MarkSql ip)

||| Why a join plan is not a lowering of its region (Plan.Select's validatePlan reports these; any one is an internal
||| compiler error, since the enumeration only builds valid plans).
public export
data Mismatch
  = LeavesDiffer (List Nat) (List Nat)
  | PredicateLost Nat
  | PredicateTwice Nat
  | PredicateAtWrongJoin Nat
  | JoinShapeWrong (List Nat)
  | MethodNotViable JoinMethod
  | ProbeUnbound Nat
  | JoinParamsUnreachable (List Nat)
  | ImportSeekUnpushed Nat

insertNat : Nat -> List Nat -> List Nat
insertNat x [] = [x]
insertNat x (y :: ys) = if x <= y then x :: y :: ys else y :: insertNat x ys

sortNats : List Nat -> List Nat
sortNats = foldr insertNat []

countOf : Nat -> List Nat -> Nat
countOf k = length . filter (== k)

||| The edge applying predicate k, if any.
edgeOf : JoinRegion {r} ip fv n -> (PredRef r) -> Lookup (Edge {r} n)
edgeOf rg k = findFirst (\e => elem k (edgePreds e)) rg.edges

||| Whether a join of shape `sh` with outer relations `so` and inner `si` may apply edge e: an inner edge where its
||| relations first meet; a semijoin or antijoin edge with its whole inner side on the join's inner side (on its outer
||| side when made unique there) and its outer relations on the other.
appliesHere : Edge {r} n -> JoinShape -> RelSet n -> RelSet n -> Bool
appliesHere e sh so si =
  let es = union e.left e.right
      s = union so si
   in case e.kind of
        JoinInner => andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))
        JoinSemi => case sh of
          ShapeSemi => andB (e.right == si) (subsetOf e.left so)
          ShapeSemiUniqueInner => andB (hasEquiKeys e) (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB (hasEquiKeys e) (andB (e.right == so) (subsetOf e.left si))
          _ => False
        JoinAnti => case sh of
          ShapeAnti => andB (e.right == si) (subsetOf e.left so)
          _ => False

||| The edges with one side on each side of a join.
export
edgesAcross : JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> List (Edge {r} n)
edgesAcross rg so si =
  filter (\e => orB (andB (subsetOf e.left so) (subsetOf e.right si))
                    (andB (subsetOf e.left si) (subsetOf e.right so))) rg.edges

||| Whether a plan may be a plain merge join's inner side: a scan whose path supports mark and restore.
export
restorableInner : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Bool
restorableInner rg (Scan rel k) = restorable (accessOf rg rel k).access
restorableInner _ (Join _ _ _ _ _) = False

||| The relations whose columns a plan's probes read.
export
needsOf : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> RelSet n
needsOf rg (Scan rel k) = (accessOf rg rel k).access.needs
needsOf rg (Join _ _ _ x y) = union (needsOf rg x) (needsOf rg y)

||| The relations of a plan whose rows it outputs: all but the semijoin and antijoin inner sides it filters by.
export
outputRels : {0 rg : JoinRegion {r} ip fv n} -> JoinPlan {r} rg -> RelSet n
outputRels (Scan rel _) = single rel
outputRels (Join _ ShapeInner _ o i) = union (outputRels o) (outputRels i)
outputRels (Join _ ShapeSemiUniqueOuter _ _ i) = outputRels i
outputRels (Join _ _ _ o _) = outputRels o

||| The order a valid join plan delivers: its outer-most scan's access order, kept through nested loops and merge
||| joins (both preserve their outer side's order), lost at a hash join and above an outer side made unique.
public export
deliveredOrder : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> List (SortKey n)
deliveredOrder rg (Scan rel k) = (accessOf rg rel k).access.order
deliveredOrder rg (Join m sh _ o _) =
  case (m, sh) of
    (HashJoin, _) => []
    (_, ShapeSemiUniqueOuter) => []
    _ => deliveredOrder rg o

||| What runs above a region's join plan `p`: nothing, where the plan delivers the wanted order (its proof, erased, so a
||| plan claiming no sort over an order its scans do not deliver is not a program), or a sort to the wanted order (only
||| where no join order delivers it; incremental sort is never relied on).
public export
data TopSort : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (p : JoinPlan {r} rg) -> Type where
  Unsorted : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> {0 p : JoinPlan {r} rg} -> (0 delivers : isOrderPrefix rg.want (deliveredOrder rg p) = True) -> TopSort {r} rg p
  SortTo : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> {0 p : JoinPlan {r} rg} -> List1 (SortKey n) -> TopSort {r} rg p

||| The top of plan `p`: none where it delivers the region's wanted order (an empty want included), else a sort to it.
export
topSortOf : (rg : JoinRegion {r} ip fv n) -> (p : JoinPlan {r} rg) -> TopSort {r} rg p
topSortOf rg p with (isOrderPrefix rg.want (deliveredOrder rg p)) proof delivers
  _ | True = Unsorted delivers
  _ | False = sortTo rg.want Refl
  where
    sortTo : (want : List (SortKey n)) -> want = rg.want -> TopSort {r} rg p
    sortTo [] eq = Unsorted (rewrite sym eq in Refl)
    sortTo (k :: ks) _ = SortTo (k ::: ks)

||| Whether both sides of a merge join deliver the order of an edge's keys (outer side by its columns, inner by its),
||| so PostgreSQL sorts neither (a sort would change the outer side's delivered order).
inKeyOrderOf : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> JoinPlan {r} rg -> RelSet n -> Edge {r} n -> List1 (ColRef n, ColRef n) -> Bool
inKeyOrderOf rg o i so e keys =
  let ks = if subsetOf e.left so then forget keys else map (\kv => (snd kv, fst kv)) (forget keys)
   in andB (isOrderPrefix (map (\c => MkSortKey (SortColumn c) SortAsc) (map fst ks)) (deliveredOrder rg o))
           (isOrderPrefix (map (\c => MkSortKey (SortColumn c) SortAsc) (map snd ks)) (deliveredOrder rg i))

||| The viability of a method, the one test the enumeration generates by and the validator checks by: no made-unique
||| inner side is probed (PostgreSQL never parameterizes one); a probed inner side only below a plain or memoizing
||| nested loop (Memoize only with a hashable key and every parameter of the inner side, the relations its probes read
||| outside itself, from the outer side's output); a hash join only
||| with a hashable equi-join key; a merge join only with a mergeable one whose order both sides deliver; a plain merge
||| join only over a restorable inner scan.
||| Whether a join plan is a bare scan of a `MaterializedCte` fence: PostgreSQL 19 never places a `Materialize` node
||| above a `CteScan` (`AS MATERIALIZED` is already materialized in a tuplestore), so `NESTED_LOOP_MATERIALIZE` over
||| it cannot be enforced (`pg_plan_advice` reports `"matched, failed"`).
export
isMaterializedCteScan : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Bool
isMaterializedCteScan rg (Scan rel _) = case (index rel rg.rels).source of
  FencedRel sig _ => sig.kind == MaterializedCte
  CteRel _ _ _ => True
  _ => False
isMaterializedCteScan _ _ = False

export
methodViable : (rg : JoinRegion {r} ip fv n) -> JoinMethod -> JoinShape -> JoinPlan {r} rg -> JoinPlan {r} rg -> Bool
methodViable rg m sh o i =
  let params = without (needsOf rg i) (relsOf i)
      probed = not (disjoint params (relsOf o))
      across = edgesAcross rg (relsOf o) (relsOf i)
      hashOk = any hasEquiKeys across
   in if andB (sh == ShapeSemiUniqueInner) probed then False else case m of
        NestedLoopPlain => True
        NestedLoopMemoize => andB probed (andB hashOk (subsetOf params (outputRels o)))
        NestedLoopMaterialize => andB (not probed) (not (isMaterializedCteScan rg i))
        HashJoin => andB (not probed) hashOk
        MergeJoinMaterialize => andB (not probed) (andB hashOk (isOrdered across))
        MergeJoinPlain => andB (not probed) (andB hashOk (andB (restorableInner rg i) (isOrdered across)))
  where
    isOrdered : List (Edge {r} n) -> Bool
    isOrdered across = any (\e => case e.equi of
      HasEquiKeys ks => inKeyOrderOf rg o i (relsOf o) e (map (\kp => (kp.keyLeft, kp.keyRight)) ks)
      NoEquiKeys => False) across

||| A join's shape is one its edges admit: a semijoin or antijoin shape only where such an edge applies, an inner
||| shape only where none does.
export
shapeAdmitted : JoinRegion {r} ip fv n -> JoinShape -> RelSet n -> RelSet n -> Bool
shapeAdmitted rg sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross rg so si)
   in case sh of
        ShapeInner => isNil special
        _ => any (\e => appliesHere e sh so si) special

||| Whether a join over `s`, reading its probes' parameters from the relations `p` outside it, is one PostgreSQL runs
||| parameterized. It builds a parameterized path of a join relation only where a join-order restriction calls for one
||| (joinpath.c's param_source_rels): from the relations a lateral read inside `s` names (its lateral_relids), and,
||| where `s` lies inside a semijoin's or antijoin's inner side, from relations outside that side (the innermost such
||| side: the sides holding `s` nest). Anywhere else a join of two relations or more seeks nothing by an outer row: it
||| is read unparameterized, its relations whole, so a probe below it that reads `p` never runs as a seek.
export
paramsReachable : JoinRegion {r} ip fv n -> (s : RelSet n) -> (p : RelSet n) -> Bool
paramsReachable rg s p =
  let rest = without p (foldl (\acc, e => union acc (lateralOf e)) noRels rg.edges) in
  orB (isNone rest) (any (\e => andB (testSide e) (andB (subsetOf s e.right) (disjoint rest e.right))) rg.edges)
  where
    lateralOf : Edge {r} n -> RelSet n
    lateralOf (LateralEdge _ l f) = if disjoint (sideSet f) s then noRels else sideSet l
    lateralOf _ = noRels

    testSide : Edge {r} n -> Bool
    testSide e = not (e.kind == JoinInner)

||| Every mismatch of a join plan, `avail` holding the relations whose columns a parameterized probe below may read (the
||| outer sides of the nested loops above it), with every predicate application collected for the count check.
mismatchesBelow : (rg : JoinRegion {r} ip fv n) -> RelSet n -> JoinPlan {r} rg -> (List Mismatch, List Nat)
mismatchesBelow rg avail (Scan rel k) =
  let a = (accessOf rg rel k).access
      unbound = if subsetOf a.needs avail then [] else [ProbeUnbound (finToNat rel)]
      barrierUnpushed = case (index rel rg.rels).source of
        ImportView _ _ _ _ Barriered => if isNone a.needs then [] else [ImportSeekUnpushed (finToNat rel)]
        _ => []
   in ( unbound ++ barrierUnpushed
      , map (\l => l.pred.ord) (filter (\l => l.rel == rel) rg.locals) )
mismatchesBelow rg avail (Join m sh ps o i) =
  let so = relsOf o
      si = relsOf i
      (mo, po) = mismatchesBelow rg avail o
      (mi, pi) = mismatchesBelow rg (if orB (m == NestedLoopPlain) (m == NestedLoopMemoize) then union avail (outputRels o) else avail) i
      here = concatMap (\k => case edgeOf rg k of
                                Found e => if appliesHere e sh so si then [] else [PredicateAtWrongJoin k.ord]
                                Missing => [PredicateAtWrongJoin k.ord]) ps
      shaped = if shapeAdmitted rg sh so si then [] else [JoinShapeWrong (map (.ord) ps)]
      viable = if methodViable rg m sh o i then [] else [MethodNotViable m]
      s = union so si
      reached = if paramsReachable rg s (without (union (needsOf rg o) (needsOf rg i)) s) then []
                  else [JoinParamsUnreachable (map (.ord) ps)]
   in (mo ++ mi ++ here ++ shaped ++ viable ++ reached, po ++ pi ++ map (.ord) ps)

||| Every mismatch of a join plan against its region: its leaves are the region's relations, once each, each scanned by
||| a planned access (one its source admits, by its type); every edge and local predicate is applied exactly once, where
||| it may be (so no semijoin is lost to an inner join's duplicates); every method is viable; every join of two relations
||| or more reads an outer row only where PostgreSQL parameterizes it (`paramsReachable`); every probe runs below the
||| nested loop whose outer side binds it.
export
planMismatches : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> List Mismatch
planMismatches rg p =
  let expected = natsBelow (length rg.rels)
      found = sortNats (map finToNat (preorderRels p))
      leaves = if found == expected then [] else [LeavesDiffer expected found]
      (below, applied) = mismatchesBelow rg noRels p
      ordinals = map (.ord) (concatMap (\e => edgePreds e) rg.edges ++ map (.pred) rg.locals)
      counts = concatMap (\k => case countOf k applied of
                                   Z => [PredicateLost k]
                                   S Z => []
                                   _ => [PredicateTwice k]) ordinals
   in leaves ++ below ++ counts

||| A join plan is a valid lowering of its region: decided by `planMismatches`, held at quantity 0 by the plans that
||| are printed.
public export
ValidLowering : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Type
ValidLowering rg p = isNil (planMismatches rg p) = True

||| One region's chosen plan: the plan, valid for its region at quantity 0, what runs above it, its worst-case rows
||| and its cost.
public export
record RegionPlan {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) (n : Nat) where
  constructor MkRegionPlan
  region : JoinRegion {r} ip fv n
  plan : JoinPlan {r} region
  0 valid : ValidLowering region plan
  sort : TopSort {r} region plan
  rows : CardBound
  cost : PlanCost

||| One output column of a grouped statement, the attribute `f` of its heading, over the inner problem's output `inner`:
||| a group key (a column of the inner output, of the attribute's type), the count of the group's rows, or an aggregate
||| of a column of the inner output at a typing PostgreSQL defines whose result is the attribute's type. `label` is the
||| attribute's SQL name. Each column is a typed position of the inner heading, never a spelled name.
public export
data GroupItems : {0 r : Roster} -> (inner : (Heading r)) -> List (Attribute r) -> Type where
  NoGroupItems : GroupItems {r} inner []
  GroupKeyItem : (label : SqlIdent) -> ColIx {r} inner (attributeTy f) -> GroupItems {r} inner fs -> GroupItems {r} inner (f :: fs)
  GroupCountItem : (label : SqlIdent) -> (0 isCount : CountTy {r} (attributeTy f)) -> GroupItems {r} inner fs
                -> GroupItems {r} inner (f :: fs)
  GroupAggItem : (label : SqlIdent) -> (fn : AggFn) -> {a : (ScalarTy r)} -> ColIx {r} inner a
              -> (0 typing : AggTyping {r} fn a (attributeTy f)) -> GroupItems {r} inner fs -> GroupItems {r} inner (f :: fs)

||| The inner columns a grouped statement groups by, in its heading's order.
export
groupKeyColumns : GroupItems {r} inner fs -> List Nat
groupKeyColumns NoGroupItems = []
groupKeyColumns (GroupKeyItem _ c rest) = colPos c :: groupKeyColumns rest
groupKeyColumns (GroupCountItem _ _ rest) = groupKeyColumns rest
groupKeyColumns (GroupAggItem _ _ _ _ rest) = groupKeyColumns rest

||| The output SQL labels of a grouped statement's items, in its heading's order.
export
groupItemLabels : GroupItems {r} inner fs -> List SqlIdent
groupItemLabels NoGroupItems = []
groupItemLabels (GroupKeyItem l _ rest) = l :: groupItemLabels rest
groupItemLabels (GroupCountItem l _ rest) = l :: groupItemLabels rest
groupItemLabels (GroupAggItem l _ _ _ rest) = l :: groupItemLabels rest

||| A rule reading no relation: the one row of its select list's terms (parameters, literals and functions of them),
||| kept where its constant conjuncts hold and its constant probes find (or miss) their rows, up to its limit, printed
||| with no FROM. It is no join problem (a problem of no relation has no plan: no Scan of a Fin 0 exists), so none is
||| built of it: Plan.Rel's planRegionOf builds this where a region and its tests read no relation, a rule standing
||| alone, beside its existence tests or as a union's arm.
public export
record ConstRow {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkConstRow
  rowSql : RegionSql {r} ip
  rowConstants : List (ConstPred r)
  rowProbes : List (ConstProbe {r} ip)
  rowLimit : RowLimit r
  rowPin : AccessPin

||| What a union's kind of rows asks of each arm's: a set for a union of disjoint sets, nothing for a deduplicated
||| union or a bag.
public export
ArmFits : ArmRows -> RowsKind -> Type
ArmFits ArmSet k = k = SetRows
ArmFits RuleSet _ = ()
ArmFits ArmBag _ = ()

mutual
  ||| What a fence is: a part of its statement's join problem, a region of the statement's own relations (Plan.Enumerate's
  ||| partition, within joinProblemCap), or a statement planned before it, its whole plan (a set a read binds,
  ||| Check.Program's set let: one problem, union arms, a grouping or one row), read where its region reads it as one
  ||| relation of the statement's output heading. So a set a read binds is a fence like any other, and a region over it
  ||| counts its rows.
  public export
  data FenceBody : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (fv : Nat) -> Type where
    RegionBody : {width : Nat} -> (region : JoinRegion {r} ip fv width) -> (0 fits : LeNat width Grizzle.Plan.Node.joinProblemCap)
              -> FenceBody {r} ip fv
    StatementBody : {h : Heading r} -> (row : FenceRow r) -> (entry : PlanEntry {r} ip h) -> FenceBody {r} ip fv

  ||| A fenced sub-problem. `name` is its statement-unique plan name ordinal (Name spells it; PostgreSQL 19 plans a
  ||| CTE under its CTE name and a subquery under its alias, unchanged when unique, planner.c choose_plan_name). It
  ||| exposes every column of its body, each by its occurrence and name, column n spelled by Name's fence column n
  ||| (two occurrences may share a column name). Its printed select list keeps of them the columns its statement
  ||| reads (Sql.Narrow), so the statement names no column of a table that no term of it reads.
  public export
  record Fence {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) where
    constructor MkFence
    kind : FenceKind
    name : PlanName
    body : FenceBody {r} ip fv
    exposes : List (OccId, SqlIdent)

  ||| A fence body's chosen plan: a region's plan of that very region, or none for a statement (its entry is its plan).
  public export
  data ChosenBody : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv : Nat} -> FenceBody {r} ip fv -> Type where
    ChosenRegion : {width : Nat} -> {0 fits : LeNat width Grizzle.Plan.Node.joinProblemCap} -> (rp : RegionPlan {r} ip fv width)
                -> ChosenBody {r} (RegionBody rp.region fits)
    ChosenStatement : {h : Heading r} -> {0 row : FenceRow r} -> {0 entry : PlanEntry {r} ip h} -> ChosenBody {r} (StatementBody row entry)

  ||| A fence's chosen plan beside its fence.
  public export
  record FencePlan {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) where
    constructor MkFencePlan
    fence : Fence {r} ip fv
    chosen : ChosenBody {r} fence.body

  ||| One planned problem with output heading h: its top region's plan, its SQL, its fences' plans, and the unfenced
  ||| region's pin oracle (computed before fencing/join selection via `accessPinLevel`).
  public export
  record ProblemPlan {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
    constructor MkProblemPlan
    {fenceCount : Nat}
    {width : Nat}
    top : RegionPlan {r} ip fenceCount width
    0 heads : top.region.output = h
    ||| The term this problem was planned from, and the proof its rows are a set where its region's are.
    {0 query : (SomeRel r)}
    0 distinct : RowsDistinct {r} query top.region.rowsKind
    sql : RegionSql {r} ip
    fences : Tele (FencePlan {r} ip) fenceCount
    pinOracle : RegionPinOracle

  ||| One arm of a union, planned under its own plan name, with its rows as the union's kind asks of them (ArmFits): a
  ||| join problem, a rule reading no relation (one row, which is a set), or a grouped aggregation (distinct by its
  ||| group keys, or one row ungrouped, which is also a set).
  public export
  data ArmPlan : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (h : Heading r) -> (0 rk : ArmRows) -> Type where
    ProblemArm : (armName : PlanName) -> (pp : ProblemPlan {r} ip h) -> (0 fits : ArmFits rk pp.top.region.rowsKind) -> ArmPlan {r} ip h rk
    RowArm : (armName : PlanName) -> (row : ConstRow {r} ip) -> (0 fits : ArmFits rk SetRows) -> ArmPlan {r} ip h rk
    GroupedArm : {inner : Heading r} -> (armName : PlanName) -> (pp : ProblemPlan {r} ip inner)
              -> (items : GroupItems {r} inner (attributes h)) -> (order : List (SqlIdent, SortDir))
              -> (limit : RowLimit r) -> (0 fits : ArmFits rk SetRows) -> ArmPlan {r} ip h rk

  ||| A statement's plan with output heading h: one problem, a union of rules, or the disjoint arms of a semijoin (C-OPT's
  ||| split: `σ_p1 L; σ_¬p1∧p2 L; ...; σ_¬p.. (L ⋉ A); σ_¬p.. ((L ▷ A) ⋉ B); ...`, each left row in exactly one arm with
  ||| its multiplicity, so UNION ALL is exact for a bag), each arm printed `SELECT ... FROM (arm OFFSET 0) AS q_<name>`
  ||| and planned and advised under its own plan name, the union ordered by its output labels `order`. An EXISTS under OR would stay a SubPlan run per outer row
  ||| (pull_up_sublinks_qual_recurse recurses only through AND), so no plan ever prints one.
  public export
  data PlanNode : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (Heading r) -> Type where
    OneProblem : ProblemPlan {r} ip h -> PlanNode {r} ip h
    UnionArms : (rowsKind : ArmRows) -> (arms : List1 (ArmPlan {r} ip h rowsKind)) -> (order : List (SqlIdent, SortDir))
                -> (limit : RowLimit r) -> PlanNode {r} ip h
    ||| A statement that reads no relation (ConstRow).
    OneRow : ConstRow {r} ip -> PlanNode {r} ip h
    ||| An aggregation (γ) over one planned problem: its rows grouped by the group key items' inner columns (GROUP BY
    ||| them, in the statement's own SELECT over the problem's FROM and WHERE, so a key read stays index-covered), each
    ||| output column a key, a count or an aggregate, ordered by `order` (output labels) and limited by `limit`. A set a
    ||| read binds is one of the problem's fences (a statement body), so an aggregation over it counts the set. Its rows
    ||| are distinct by their keys, which GROUP BY forms; with no key it is one row, also over no input, unless it holds a
    ||| mean, min or max, which has a value only over some row (then one row where the input holds one, none elsewhere).
    Grouped : {inner : (Heading r)} -> (problem : ProblemPlan {r} ip inner) -> (items : GroupItems {r} inner (attributes h))
           -> (order : List (SqlIdent, SortDir)) -> (limit : (RowLimit r)) -> PlanNode {r} ip h

  ||| A statement's plan entry: its plan, each problem holding the proof its own rows are a set where its region's are,
  ||| and its shared tests, each closed test its regions probe (ConstProbe's ByShared) computed once for the whole
  ||| statement, however many of its arms or regions test it. Its index seeks are its scans' own (each an element of `ip`).
  public export
  record PlanEntry {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
    constructor MkPlanEntry
    node : PlanNode {r} ip h
    shared : List (SharedTest {r} ip)

  ||| A shared CTE hoisted into its statement's `WITH` list, computed once and referenced by name across all arms,
  ||| regions, existence tests, and subqueries in scope:
  ||| - `MkShared`: a closed existence test (`WITH q_<name> AS MATERIALIZED (SELECT 1 FROM (<body> OFFSET 0) AS q_<bodyName> LIMIT 1)`),
  |||   probed via `[NOT] EXISTS (SELECT 1 FROM q_<name>)`;
  ||| - `MkSharedLet`: a hoisted `Let` binding (`WITH q_<name> AS MATERIALIZED (<body>)`), scanned via `CteRel`
  |||   (`FROM q_<name> AS g_<occurrence>`), avoiding exponential duplication across multi-use DAGs.
  public export
  data SharedTest : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
    MkShared : (name : PlanName) -> (bodyName : PlanName) -> {bodyHeading : Heading r}
            -> (body : PlanEntry {r} ip bodyHeading) -> (0 tested : ExistenceShaped body.node)
            -> SharedTest {r} ip
    MkSharedLet : (name : PlanName) -> {bodyHeading : Heading r}
               -> (body : PlanEntry {r} ip bodyHeading)
               -> SharedTest {r} ip

  ||| A statement shaped for an existence test (a shared test's body): a union only as UNION ALL in no order (a
  ||| deduplicating or ordered union would sort or hash every arm's rows before the first could answer); any other plan as
  ||| planned.
  public export
  data ExistenceShaped : PlanNode {r} ip h -> Type where
    UnionAsBag : {0 arms : List1 (ArmPlan {r} ip h rk)} -> (0 all : unionKind rk = UnionAll) -> ExistenceShaped (UnionArms rk arms [] lim)
    ProblemTested : ExistenceShaped (OneProblem p)
    RowTested : ExistenceShaped (OneRow row)
    GroupsTested : ExistenceShaped (Grouped p items order lim)

||| The plan name of a shared CTE (existence test or hoisted `Let`).
public export
sharedCteName : SharedTest {r} ip -> PlanName
sharedCteName (MkShared nm _ _ _) = nm
sharedCteName (MkSharedLet nm _) = nm

||| What a region reading a fence knows of it.
export
sigOf : Fence {r} ip fv -> FenceSig
sigOf f = MkFenceSig f.kind f.name f.exposes (case f.body of
  StatementBody (RowAt _ _) _ => ByOwnLabel
  _ => ByOrdinal)

||| A fence's output heading: its region's or its statement's.
export
fenceOutput : Fence {r} ip fv -> Heading r
fenceOutput f = case f.body of
  RegionBody region _ => region.output
  StatementBody {h} _ _ => h

||| A statement's join problems: its fences, a telescope (fence i reading only fences before it), the top region,
||| reading any of them, and the unfenced region's pin oracle (captured before fencing via `accessPinLevel`).
public export
record Problem {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkProblem
  {fenceCount : Nat}
  {width : Nat}
  top : JoinRegion {r} ip fenceCount width
  0 topFits : LeNat width Grizzle.Plan.Node.joinProblemCap
  fences : Tele (Fence {r} ip) fenceCount
  pinOracle : RegionPinOracle

||| One planned part of a statement: a join problem of some output heading (a grouped statement's inner problem has its
||| own heading, not the statement's), or a rule reading no relation.
public export
data PlanPart : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
  ProblemPart : {0 output : Heading r} -> ProblemPlan {r} ip output -> PlanPart {r} ip
  RowPart : ConstRow {r} ip -> PlanPart {r} ip
  ||| A shared test's own query, planned as the CTE q_<cte>: the subquery q_<body> its body is planned under, read once,
  ||| and, where its body is a union (UNION ALL: ExistenceShaped), the append of its `arms` under q_<body>.
  SharedPart : (cte : PlanName) -> (body : PlanName) -> (arms : List PlanName) -> PlanPart {r} ip

||| A statement read only for whether it holds a row (a shared test's body), shaped so (ExistenceShaped): a union as
||| UNION ALL in no order, its arms' rows a bag (whether a union holds a row is whether an arm does, so neither its
||| deduplication nor its order is any part of the answer); any other plan as planned.
export
forExistence : PlanEntry {r} ip h -> (e : PlanEntry {r} ip h ** ExistenceShaped e.node)
forExistence (MkPlanEntry (UnionArms _ arms _ lim) shared) = (MkPlanEntry (UnionArms ArmBag (map asBag arms) [] lim) shared ** UnionAsBag Refl)
  where
    asBag : ArmPlan {r} ip h rk -> ArmPlan {r} ip h ArmBag
    asBag (ProblemArm nm pp _) = ProblemArm nm pp ()
    asBag (RowArm nm row _) = RowArm nm row ()
    asBag (GroupedArm nm pp items order lim _) = GroupedArm nm pp items order lim ()
forExistence (MkPlanEntry (OneProblem p) shared) = (MkPlanEntry (OneProblem p) shared ** ProblemTested)
forExistence (MkPlanEntry (OneRow row) shared) = (MkPlanEntry (OneRow row) shared ** RowTested)
forExistence (MkPlanEntry (Grouped p items order lim) shared) = (MkPlanEntry (Grouped p items order lim) shared ** GroupsTested)

||| The plan name an arm is planned under.
public export
armNameOf : ArmPlan {r} ip h rk -> PlanName
armNameOf (ProblemArm nm _ _) = nm
armNameOf (RowArm nm _ _) = nm
armNameOf (GroupedArm nm _ _ _ _ _) = nm

||| The plan names of a union's arms; none for any other plan.
unionArmNames : PlanNode {r} ip h -> List PlanName
unionArmNames (UnionArms _ arms _ _) = map armNameOf (forget arms)
unionArmNames _ = []

||| Every part of a plan, each with the plan name it is planned under: none for a single problem or row, its arm's for
||| an arm, a statement fence's for the parts of the statement it fences.
public export
data ArmName = NoArm | ArmNamed PlanName

mutual
  ||| Every part of a statement, in the order PostgreSQL plans them: its shared tests' first (CTEs of its top, planned
  ||| before the query reading them), each its CTE's query, then its body's parts under the body's plan name; then its
  ||| plan's.
  export
  entryProblems : PlanEntry {r} ip h -> List (ArmName, PlanPart {r} ip)
  entryProblems (MkPlanEntry node shared) = planParts node shared

  planParts : PlanNode {r} ip h -> List (SharedTest {r} ip) -> List (ArmName, PlanPart {r} ip)
  planParts node shared = sharedProblems shared ++ problemsOf node

  sharedProblems : List (SharedTest {r} ip) -> List (ArmName, PlanPart {r} ip)
  sharedProblems [] = []
  sharedProblems (MkShared name bodyName body _ :: ts) =
    ((ArmNamed name, SharedPart name bodyName (unionArmNames body.node)) :: map (\(a, p) => (under bodyName a, p)) (entryProblems body)) ++ sharedProblems ts
  sharedProblems (MkSharedLet name body :: ts) =
    map (\(a, p) => (under name a, p)) (entryProblems body) ++ sharedProblems ts

  ||| A plan's parts, in the order PostgreSQL plans them: each statement fence's first (a CTE is planned before the
  ||| query reading it), under the fence's plan name, then its own.
  problemsOf : PlanNode {r} ip h -> List (ArmName, PlanPart {r} ip)
  problemsOf (OneProblem p) = withFences NoArm p
  problemsOf (UnionArms _ (a ::: as) _ _) = armProblems a ++ armsProblems as
  problemsOf (OneRow row) = [(NoArm, RowPart row)]
  problemsOf (Grouped p _ _ _) = withFences NoArm p

  armsProblems : List (ArmPlan {r} ip h rk) -> List (ArmName, PlanPart {r} ip)
  armsProblems [] = []
  armsProblems (a :: rest) = armProblems a ++ armsProblems rest

  armProblems : ArmPlan {r} ip h rk -> List (ArmName, PlanPart {r} ip)
  armProblems (ProblemArm nm p _) = withFences (ArmNamed nm) p
  armProblems (RowArm nm row _) = [(ArmNamed nm, RowPart row)]
  armProblems (GroupedArm nm p _ _ _ _) = withFences (ArmNamed nm) p

  withFences : ArmName -> ProblemPlan {r} ip h -> List (ArmName, PlanPart {r} ip)
  withFences a pp@(MkProblemPlan _ _ _ _ fences _) =
    statementProblems fences ++ [(a, ProblemPart pp)]

  statementProblems : Tele (FencePlan {r} ip) k -> List (ArmName, PlanPart {r} ip)
  statementProblems Lin = []
  statementProblems (fs :< MkFencePlan (MkFence _ nm (StatementBody _ (MkPlanEntry node shared)) _) _) =
    statementProblems fs ++ map (\(a, p) => (under nm a, p)) (planParts node shared)
  statementProblems (fs :< MkFencePlan (MkFence _ _ (RegionBody _ _) _) _) = statementProblems fs

  under : PlanName -> ArmName -> ArmName
  under nm NoArm = ArmNamed nm
  under _ a = a

||| The rows kind of a statement: its top region's, its union's, or the split semijoin's left side's.
public export
topRowsKind : PlanNode {r} ip h -> RowsKind
topRowsKind (OneProblem p) = p.top.region.rowsKind
topRowsKind (UnionArms rk _ _ _) = armRowsKind rk
topRowsKind (OneRow _) = BagRows
topRowsKind (Grouped _ _ _ _) = DedupedRows

-- ---------------------------------------------------------------------------------------------------------------
-- Unified judge pin invariant (planner, checker, and refusal classifier share the ONE `PinEnv`, `accessPinLevel`,
-- `standalonePinLevel`, `regionPinLevelsWith`, `fenceLevelOf`, and `extendSharedPinEnv`, so they cannot drift).

||| One unpinned whole-table scan detected inside a planned statement: its enclosing block kind, scanned relation,
||| and why the scan is unpinned (`UnpinnedScan` vs `UnprovenTrigramNeedle`).
public export
record UnpinnedBlock where
  constructor MkUnpinnedBlock
  block : JudgeBlockKind
  relation : QualName
  reason : WholeCheckReason

||| Complete pin-check outcome of a planned statement under `accessPinLevel`:
||| - `pinLevel`: overall bound level of the statement (`PinUnpinned`, `PinConst`, or `PinDyn`).
||| - `accessPin`: dynamic `AccessPin` propagated onto hoisted CTEs / closed statement bodies.
||| - `actualUnpinned`: unpinned base-table/import blocks in the chosen plan.
||| - `structuralUnpinned`: base-table/import relations unreachable by any bounded/pinned access chain in the
|||   unfenced problem(s) (computed via the exact same `accessPinLevel` and `PinEnv`, deciding `GZ0409` vs ICE).
public export
record JudgePinReport where
  constructor MkJudgePinReport
  pinLevel : PinLevel
  accessPin : AccessPin
  actualUnpinned : List UnpinnedBlock
  structuralUnpinned : List (QualName, WholeCheckReason)

isNoPin : AccessPin -> Bool
isNoPin NoPin = True
isNoPin DirectPin = False
isNoPin (OuterPin _) = False
isNoPin ProviderPin = False
isNoPin (OuterOrProviderPin _) = False

scanUnpinnedReason : ScanFor {r} ip src -> AccessPin -> WholeCheckReason
scanUnpinnedReason (IndexScan ts) pin = case ts.index.indexKind of
  GinIndexKind GinTrigram _ => if isNoPin pin then UnprovenTrigramNeedle else UnpinnedScan
  _ => UnpinnedScan
scanUnpinnedReason _ _ = UnpinnedScan

accessesUnpinnedReason : List (Access {r} ip n src) -> WholeCheckReason
accessesUnpinnedReason accs =
  if any (\a => isTrigramAccess a && isNoPin a.pin) accs
    then UnprovenTrigramNeedle
    else UnpinnedScan

mergeUnf : List (QualName, WholeCheckReason) -> List (QualName, WholeCheckReason) -> List (QualName, WholeCheckReason)
mergeUnf xs ys = foldl add xs ys
  where
    preferReason : WholeCheckReason -> WholeCheckReason -> WholeCheckReason
    preferReason UnprovenTrigramNeedle _ = UnprovenTrigramNeedle
    preferReason _ UnprovenTrigramNeedle = UnprovenTrigramNeedle
    preferReason UnpinnedScan UnpinnedScan = UnpinnedScan

    add : List (QualName, WholeCheckReason) -> (QualName, WholeCheckReason) -> List (QualName, WholeCheckReason)
    add [] p = [p]
    add ((q, r) :: rest) (q', r') =
      if q == q' then (q, preferReason r r') :: rest else (q, r) :: add rest (q', r')

lookupCtePin : PlanName -> List (PlanName, AccessPin) -> Lookup AccessPin
lookupCtePin _ [] = Missing
lookupCtePin nm ((k, p) :: rest) = if nm == k then Found p else lookupCtePin nm rest

||| Check constant existence probes using the exact same `standalonePinLevel` rule as `accessPinLevel`.
export
checkConstProbes : PinEnv -> JudgeBlockKind -> List (ConstProbe {r} ip) -> List UnpinnedBlock
checkConstProbes _ _ [] = []
checkConstProbes env here (BySeek sp :: ps) =
  let cov = if sp.seek.shape == IndexWalk then ScansWhole else ScansBounded
      lvl = standalonePinLevel env.outerLevel env.provLevel cov sp.visits sp.pin
      rsn = case sp.seek.index.indexKind of
              GinIndexKind GinTrigram _ => if isNoPin sp.pin then UnprovenTrigramNeedle else UnpinnedScan
              _ => UnpinnedScan
      bad = case pinStatus lvl of
              IsPinned => []
              IsUnpinned => [MkUnpinnedBlock here sp.relation rsn] in
  bad ++ checkConstProbes env here ps
checkConstProbes env here (ByImport ip' :: ps) =
  let cov = if isWholeImportRead ip'.read then ScansWhole else ScansBounded
      lvl = standalonePinLevel env.outerLevel env.provLevel cov ip'.visits ip'.pin
      bad = case pinStatus lvl of
              IsPinned => []
              IsUnpinned => [MkUnpinnedBlock here ip'.relation UnpinnedScan] in
  bad ++ checkConstProbes env here ps
checkConstProbes env here (ByShared _ _ :: ps) =
  checkConstProbes env here ps

||| Fixpoint of the highest `PinLevel` achievable by each relation in `c` using `accessPinLevel` and `fenceLevel`,
||| starting from `seedLevel`: shared by `Plan.Enumerate` (planner), `fenceLevelOf`, and `regionPinOracle` (refusal oracle).
export
regionPinLevelsWith : {n, fv : Nat}
                   -> PinEnv
                   -> (seedLevel : Fin n -> PinLevel)
                   -> (fenceLevel : Fin fv -> PinLevel -> PinLevel)
                   -> JoinRegion {r} ip fv n -> RelSet n -> Vect n PinLevel
regionPinLevelsWith {n} env seedLevel fenceLevel rg c =
  go (setSize c + setSize c) (map seedLevel (Data.Vect.allFins n))
  where
    relAccLevel : (Fin n -> PinLevel) -> RegionRel {r} ip fv n -> PinLevel
    relAccLevel cur rr = case rr.source of
      FencedRel sig f =>
        foldl (\acc, a =>
          let lv = if isLateral sig.kind
                     then fenceLevel f (needsPinLevel cur a.needs)
                     else fenceLevel f PinUnpinned in
          maxPinLevel acc lv) PinUnpinned (neToList rr.accesses)
      _ => foldl (\acc, a => maxPinLevel acc (accessPinLevel env cur rr.source a))
                 PinUnpinned (neToList rr.accesses)

    step : Vect n PinLevel -> Vect n PinLevel
    step cur =
      let curF = \j => index j cur in
      map (\i => if member i c
                   then maxPinLevel (curF i) (relAccLevel curF (index i rg.rels))
                   else curF i) (Data.Vect.allFins n)

    go : Nat -> Vect n PinLevel -> Vect n PinLevel
    go Z cur = cur
    go (S f) cur =
      let next = step cur in
      if next == cur then cur else go f next

checkRegionPlan : {fv, n : Nat}
               -> PinEnv -> List (PlanName, AccessPin)
               -> (Fin fv -> PinLevel -> JudgePinReport)
               -> JudgeBlockKind -> RegionPlan {r} ip fv n -> JudgePinReport
checkRegionPlan env ctePins fCheck here rp =
  let rg = rp.region
      (lOut, pinTop, badPlan, stmtUnf) = walk (const PinUnpinned) rp.plan
      badProbes = checkConstProbes env here rg.probes
      allBad = badPlan ++ badProbes
      outLvl = if not (isNil allBad)
                 then PinUnpinned
                 else let outs = outputRels rp.plan in
                      if isNone outs then PinConst else needsPinLevel lOut outs in
  MkJudgePinReport outLvl pinTop allBad stmtUnf
  where
    setLvl : Fin n -> PinLevel -> (Fin n -> PinLevel) -> (Fin n -> PinLevel)
    setLvl r lv f j = if j == r then maxPinLevel lv (f j) else f j

    mergeLvls : (Fin n -> PinLevel) -> (Fin n -> PinLevel) -> (Fin n -> PinLevel)
    mergeLvls f g j = maxPinLevel (f j) (g j)

    restrictLvls : RelSet n -> (Fin n -> PinLevel) -> (Fin n -> PinLevel)
    restrictLvls s f j = if member j s then f j else PinUnpinned

    dynOwnPin : PinLevel -> AccessPin -> AccessPin
    dynOwnPin PinDyn p = case resolveAccessPin env.outerLevel env.provLevel p of
      PinDyn => p
      PinConst => NoPin
      PinUnpinned => NoPin
    dynOwnPin PinConst _ = NoPin
    dynOwnPin PinUnpinned _ = NoPin

    walk : (Fin n -> PinLevel) -> JoinPlan {r} rp.region -> (Fin n -> PinLevel, AccessPin, List UnpinnedBlock, List (QualName, WholeCheckReason))
    walk availLvl (Scan rel k) =
      let MkRelAccess rr a = accessOf rp.region rel k in
      case rr.source of
        FencedRel sig f =>
          if isLateral sig.kind
            then
              let provHere = needsPinLevel availLvl a.needs
                  rep = fCheck f provHere
                  relLv = if isNil rep.actualUnpinned then rep.pinLevel else PinUnpinned
                  fPin = case pinStatus provHere of { IsPinned => NoPin; IsUnpinned => rep.accessPin } in
              (setLvl rel relLv (const PinUnpinned), fPin, rep.actualUnpinned, rep.structuralUnpinned)
            else
              let rep = fCheck f PinUnpinned
                  relLv = if isNil rep.actualUnpinned then rep.pinLevel else PinUnpinned in
              (setLvl rel relLv (const PinUnpinned), rep.accessPin, rep.actualUnpinned, rep.structuralUnpinned)
        CteRel _ cte _ =>
          let lv = accessPinLevel env availLvl rr.source a
              cPin = case lookupCtePin cte ctePins of
                       Found p => p
                       Missing => a.pin in
          (setLvl rel lv (const PinUnpinned), cPin, [], [])
        TableRel _ relName _ =>
          let lv = accessPinLevel env availLvl rr.source a
              resPin = dynOwnPin lv a.pin
              bad = case pinStatus lv of
                      IsPinned => []
                      IsUnpinned => [MkUnpinnedBlock here relName (scanUnpinnedReason a.scan a.pin)] in
          (setLvl rel lv (const PinUnpinned), resPin, bad, [])
        ImportView _ relName _ _ _ =>
          let lv = accessPinLevel env availLvl rr.source a
              resPin = dynOwnPin lv a.pin
              bad = case pinStatus lv of
                      IsPinned => []
                      IsUnpinned => [MkUnpinnedBlock here relName UnpinnedScan] in
          (setLvl rel lv (const PinUnpinned), resPin, bad, [])
        ArrayRows _ _ =>
          let lv = accessPinLevel env availLvl rr.source a
              resPin = dynOwnPin lv a.pin in
          (setLvl rel lv (const PinUnpinned), resPin, [], [])
        BuiltinRows _ _ =>
          let lv = accessPinLevel env availLvl rr.source a
              resPin = dynOwnPin lv a.pin in
          (setLvl rel lv (const PinUnpinned), resPin, [], [])
    walk availLvl (Join m sh _ o i) =
      let (lO, pinO, badO, unfO) = walk availLvl o
          availInner = if orB (m == NestedLoopPlain) (m == NestedLoopMemoize)
                         then mergeLvls availLvl (restrictLvls (outputRels o) lO)
                         else availLvl
          (lI, pinI, badI, unfI) = walk availInner i
          lOut = case sh of
                   ShapeInner => mergeLvls lO lI
                   ShapeSemiUniqueOuter => lI
                   _ => lO
          pinOut = case sh of
                     ShapeInner => combineAccessPin pinO pinI
                     ShapeSemiUniqueOuter => pinI
                     _ => pinO in
      (lOut, pinOut, badO ++ badI, mergeUnf unfO unfI)

shiftAccessPin : Nat -> AccessPin -> AccessPin
shiftAccessPin _ NoPin = NoPin
shiftAccessPin _ DirectPin = DirectPin
shiftAccessPin _ ProviderPin = NoPin
shiftAccessPin depth (OuterPin rows) = shiftOuterRows depth rows
  where
    shiftOuterRows : Nat -> List Nat -> AccessPin
    shiftOuterRows dp rs =
      case mapMaybe (\d => case compare d dp of { GT => Just (minus d (S dp)); _ => Nothing }) rs of
        [] => NoPin
        xs => OuterPin (nub xs)
shiftAccessPin depth (OuterOrProviderPin rows) =
  case mapMaybe (\d => case compare d depth of { GT => Just (minus d (S depth)); _ => Nothing }) rows of
    [] => NoPin
    xs => OuterPin (nub xs)

bothAccessPin : AccessPin -> AccessPin -> AccessPin
bothAccessPin NoPin _ = NoPin
bothAccessPin _ NoPin = NoPin
bothAccessPin DirectPin y = y
bothAccessPin x DirectPin = x
bothAccessPin ProviderPin ProviderPin = ProviderPin
bothAccessPin ProviderPin (OuterOrProviderPin _) = ProviderPin
bothAccessPin (OuterOrProviderPin _) ProviderPin = ProviderPin
bothAccessPin ProviderPin (OuterPin _) = NoPin
bothAccessPin (OuterPin _) ProviderPin = NoPin
bothAccessPin (OuterPin xs) (OuterPin ys) =
  case filter (\x => elem x ys) xs of
    [] => NoPin
    zs => OuterPin zs
bothAccessPin (OuterPin xs) (OuterOrProviderPin ys) =
  case filter (\x => elem x ys) xs of
    [] => NoPin
    zs => OuterPin zs
bothAccessPin (OuterOrProviderPin xs) (OuterPin ys) =
  case filter (\x => elem x ys) xs of
    [] => NoPin
    zs => OuterPin zs
bothAccessPin (OuterOrProviderPin xs) (OuterOrProviderPin ys) =
  case filter (\x => elem x ys) xs of
    [] => ProviderPin
    zs => OuterOrProviderPin zs

mutual
  checkOneFence : {fv : Nat} -> PinEnv -> List (PlanName, AccessPin)
               -> (Fin fv -> PinLevel -> JudgePinReport)
               -> FencePlan {r} ip fv -> PinLevel -> JudgePinReport
  checkOneFence env ctePins earlier (MkFencePlan (MkFence kind nm (RegionBody _ _) _) (ChosenRegion rp)) provHere =
    let bk = if isLateral kind then JudgeLateralSubquery nm.planNumber else JudgeMaterializedCte nm.planNumber
        innerEnv = if isLateral kind then withProvLevel provHere env else withProvLevel PinUnpinned env in
    checkRegionPlan innerEnv ctePins earlier bk rp
  checkOneFence env ctePins _ (MkFencePlan (MkFence kind nm (StatementBody NoRow entry) _) _) _ =
    let bk = if isLateral kind then JudgeLateralSubquery nm.planNumber else JudgeMaterializedCte nm.planNumber in
    checkPlanEntryIn (withProvLevel PinUnpinned env) ctePins bk entry
  checkOneFence env ctePins _ (MkFencePlan (MkFence kind nm (StatementBody (RowAt depth _) entry) _) _) provHere =
    let bk = if isLateral kind then JudgeLateralSubquery nm.planNumber else JudgeMaterializedCte nm.planNumber
        rep = checkPlanEntryIn (withOuterRow depth provHere env) ctePins bk entry in
    MkJudgePinReport rep.pinLevel (shiftAccessPin depth rep.accessPin) rep.actualUnpinned rep.structuralUnpinned

  fenceChecks : {fv : Nat} -> PinEnv -> List (PlanName, AccessPin) -> Tele (FencePlan {r} ip) fv
             -> (Fin fv -> PinLevel -> JudgePinReport)
  fenceChecks _ _ Lin = \f, _ => absurd f
  fenceChecks {fv = S k} env ctePins (fs :< fp) =
    let earlier = fenceChecks env ctePins fs
        matRes = case fp.fence.kind of
                   MaterializedCte => Just (checkOneFence env ctePins earlier fp PinUnpinned)
                   _ => Nothing in
    \f, provHere => case peel f of
      Earlier e => earlier e provHere
      LastOne => case matRes of
        Just res => res
        Nothing => checkOneFence env ctePins earlier fp provHere

  checkProblem : PinEnv -> List (PlanName, AccessPin) -> JudgeBlockKind -> ProblemPlan {r} ip h -> JudgePinReport
  checkProblem env ctePins here (MkProblemPlan top _ _ _ fences oracle) =
    let topEnv = withProvLevel PinUnpinned env
        fCheck = fenceChecks topEnv ctePins fences
        rep = checkRegionPlan topEnv ctePins fCheck here top
        ownUnf = oracle.unfencedUnpinned topEnv in
    MkJudgePinReport rep.pinLevel rep.accessPin rep.actualUnpinned (mergeUnf ownUnf rep.structuralUnpinned)

  checkConstRow : PinEnv -> JudgeBlockKind -> ConstRow {r} ip -> JudgePinReport
  checkConstRow env here row =
    let rowEnv = withProvLevel PinUnpinned env
        bad = checkConstProbes rowEnv here row.rowProbes
        lvl = if not (isNil bad)
                then PinUnpinned
                else case resolveAccessPin rowEnv.outerLevel PinUnpinned row.rowPin of
                  PinDyn => PinDyn
                  PinConst => PinConst
                  PinUnpinned => PinConst in
    MkJudgePinReport lvl row.rowPin bad (map (\b => (b.relation, b.reason)) bad)

  checkArm : PinEnv -> List (PlanName, AccessPin) -> JudgeBlockKind -> ArmPlan {r} ip h rk -> JudgePinReport
  checkArm env ctePins here (ProblemArm _ pp _) = checkProblem env ctePins here pp
  checkArm env _ here (RowArm _ row _) = checkConstRow env here row
  checkArm env ctePins here (GroupedArm _ pp _ _ _ _) = checkProblem env ctePins here pp

  checkArms : PinEnv -> List (PlanName, AccessPin) -> JudgeBlockKind -> List (ArmPlan {r} ip h rk) -> JudgePinReport
  checkArms _ _ _ [] = MkJudgePinReport PinDyn DirectPin [] []
  checkArms env ctePins here (a :: as) =
    let ra = checkArm env ctePins here a
        rs = checkArms env ctePins here as in
    MkJudgePinReport (minPinLevel ra.pinLevel rs.pinLevel) (bothAccessPin ra.accessPin rs.accessPin)
                     (ra.actualUnpinned ++ rs.actualUnpinned) (mergeUnf ra.structuralUnpinned rs.structuralUnpinned)

  checkNode : PinEnv -> List (PlanName, AccessPin) -> JudgeBlockKind -> PlanNode {r} ip h -> JudgePinReport
  checkNode env ctePins here (OneProblem pp) = checkProblem env ctePins here pp
  checkNode env ctePins here (UnionArms _ (a ::: []) _ _) = checkArm env ctePins here a
  checkNode env ctePins here (UnionArms _ (a ::: (b :: bs)) _ _) =
    let ra = checkArm env ctePins here a
        rs = checkArms env ctePins here (b :: bs) in
    MkJudgePinReport (minPinLevel ra.pinLevel rs.pinLevel) (bothAccessPin ra.accessPin rs.accessPin)
                     (ra.actualUnpinned ++ rs.actualUnpinned) (mergeUnf ra.structuralUnpinned rs.structuralUnpinned)
  checkNode env _ here (OneRow row) = checkConstRow env here row
  checkNode env ctePins here (Grouped pp _ _ _) = checkProblem env ctePins here pp

  ||| Advance `(PinEnv, ctePins)` across a statement's hoisted `SharedTest` CTEs: shared by BOTH `checkPlanEntryIn`
  ||| (checker) and `Plan.Rel.hoistLet` (planner), so CTE pin levels are built by one function in one way.
  export
  extendSharedPinEnv : PinEnv -> List (PlanName, AccessPin) -> List (SharedTest {r} ip)
                    -> (PinEnv, List (PlanName, AccessPin), List UnpinnedBlock, List (QualName, WholeCheckReason))
  extendSharedPinEnv env ctePins [] = (env, ctePins, [], [])
  extendSharedPinEnv env ctePins (MkShared nm _ body _ :: ts) =
    let rep = checkPlanEntryIn env ctePins (JudgeSharedTestCte nm.planNumber) body
        (env', pins', badRest, unfRest) = extendSharedPinEnv env ctePins ts in
    (env', pins', rep.actualUnpinned ++ badRest, mergeUnf rep.structuralUnpinned unfRest)
  extendSharedPinEnv env ctePins (MkSharedLet nm body :: ts) =
    let rep = checkPlanEntryIn env ctePins (JudgeMaterializedCte nm.planNumber) body
        lvlHere = if isNil rep.actualUnpinned then rep.pinLevel else PinUnpinned
        pinHere = if isNil rep.actualUnpinned then rep.accessPin else NoPin
        (env', pins', badRest, unfRest) = extendSharedPinEnv (withCteLevel nm lvlHere env) ((nm, pinHere) :: ctePins) ts in
    (env', pins', rep.actualUnpinned ++ badRest, mergeUnf rep.structuralUnpinned unfRest)

  ||| Check a planned entry under an explicit `PinEnv` (shared by `judgePinReport`, `fenceLevelOf`, and `Plan.Rel`).
  export
  checkPlanEntryIn : PinEnv -> List (PlanName, AccessPin) -> JudgeBlockKind -> PlanEntry {r} ip h -> JudgePinReport
  checkPlanEntryIn env ctePins here (MkPlanEntry node shared) =
    let (env', pins', sharedBad, sharedUnf) = extendSharedPinEnv env ctePins shared
        nRep = checkNode env' pins' here node in
    MkJudgePinReport nRep.pinLevel nRep.accessPin (sharedBad ++ nRep.actualUnpinned) (mergeUnf sharedUnf nRep.structuralUnpinned)

||| Resolve the `PinLevel` of every fence in `laid : Tele (Fence ip) fv` under `env : PinEnv`, shared by
||| `Plan.Enumerate` (planner) and `regionPinOracle` (refusal oracle) so fenced CTEs, laterals, and nested regions
||| receive the exact same levels in both.
export
fenceLevelOf : {fv : Nat} -> PinEnv -> Tele (Fence {r} ip) fv -> Fin fv -> PinLevel -> PinLevel
fenceLevelOf _ Lin f _ = absurd f
fenceLevelOf {fv = S k} env (fs :< fp) f provHere =
  let earlier = fenceLevelOf env fs
      matRes = case fp.kind of
                 MaterializedCte => Just (evalOne env earlier fp PinUnpinned)
                 _ => Nothing in
  case peel f of
    Earlier e => earlier e provHere
    LastOne => case matRes of
      Just lv => lv
      Nothing => evalOne env earlier fp provHere
  where
    regionOutLevel : {w : Nat} -> PinEnv -> (Fin k -> PinLevel -> PinLevel) -> JoinRegion {r} ip k w -> PinLevel
    regionOutLevel {w} rEnv earl rg =
      let levels = regionPinLevelsWith rEnv (const PinUnpinned) earl rg (allRels w)
          hasBadRel = any (\i => case (index i rg.rels).source of
                        TableRel _ _ _ => case pinStatus (index i levels) of { IsPinned => False; IsUnpinned => True }
                        ImportView _ _ _ _ _ => case pinStatus (index i levels) of { IsPinned => False; IsUnpinned => True }
                        _ => False) (everyRel w)
          hasBadProbe = not (isNil (checkConstProbes rEnv JudgeTopBlock rg.probes)) in
      if hasBadRel || hasBadProbe then PinUnpinned
      else
        let hidden = foldl (\acc, e => case e.kind of
                             JoinInner => acc
                             JoinSemi => union acc e.right
                             JoinAnti => union acc e.right) noRels rg.edges
            outs = without (allRels w) hidden in
        if isNone outs then PinConst else needsPinLevel (\j => index j levels) outs

    evalOne : PinEnv -> (Fin k -> PinLevel -> PinLevel) -> Fence {r} ip k -> PinLevel -> PinLevel
    evalOne e0 earl (MkFence kind nm (RegionBody rg _) _) pHere =
      let innerEnv = if isLateral kind then withProvLevel pHere e0 else withProvLevel PinUnpinned e0 in
      regionOutLevel innerEnv earl rg
    evalOne e0 _ (MkFence _ nm (StatementBody NoRow entry) _) _ =
      let rep = checkPlanEntryIn (withProvLevel PinUnpinned e0) [] (JudgeMaterializedCte nm.planNumber) entry in
      if isNil rep.actualUnpinned then rep.pinLevel else PinUnpinned
    evalOne e0 _ (MkFence _ nm (StatementBody (RowAt depth _) entry) _) pHere =
      let rep = checkPlanEntryIn (withOuterRow depth pHere e0) [] (JudgeLateralSubquery nm.planNumber) entry in
      if isNil rep.actualUnpinned then rep.pinLevel else PinUnpinned

||| Capture the unfenced join region's structural pin reachability under `accessPinLevel` and `fenceLevelOf` before
||| `partitionFences` fences or `selectPlan` picks a join order.
export
regionPinOracle : {n, fv : Nat} -> JoinRegion {r} ip fv n -> Tele (Fence {r} ip) fv -> RegionPinOracle
regionPinOracle {n} rg laid = MkRegionPinOracle $ \env =>
  let fenceLvl = fenceLevelOf env laid
      levels = regionPinLevelsWith env (const PinUnpinned) fenceLvl rg (allRels n)
      unpRels = concatMap (\i =>
                  let rr = index i rg.rels in
                  case rr.source of
                    TableRel _ q _ => case pinStatus (index i levels) of
                      IsPinned => []
                      IsUnpinned => [(q, accessesUnpinnedReason (neToList rr.accesses))]
                    ImportView _ q _ _ _ => case pinStatus (index i levels) of
                      IsPinned => []
                      IsUnpinned => [(q, UnpinnedScan)]
                    _ => []) (everyRel n)
      unpProbes = map (\b => (b.relation, b.reason)) (checkConstProbes env JudgeTopBlock rg.probes) in
  mergeUnf unpRels unpProbes

||| Complete unified pin report for a closed planned write statement (using the ONE `PinEnv` and `accessPinLevel`
||| decision for both the chosen plan's `actualUnpinned` and the unfenced problem's `structuralUnpinned`).
export
judgePinReport : PlanEntry {r} ip h -> JudgePinReport
judgePinReport entry = checkPlanEntryIn topPinEnv [] JudgeTopBlock entry

||| Every unpinned whole-table scan anywhere inside a planned write judge (top-level region, materialized CTE,
||| lateral/tested fence, closed LIMIT 1 shared test not proved constant-bounded, or constant existence probe).
export
unpinnedJudgeBlocks : PlanEntry {r} ip h -> List UnpinnedBlock
unpinnedJudgeBlocks entry = (judgePinReport entry).actualUnpinned

-- ---------------------------------------------------------------------------------------------------------------
-- Re-indexing a planned statement (`PlanEntry`) from one `IndexPlan` to a pruned subsequence `IndexPlan` when every
-- seek in the statement is unchanged, preserving all formal proofs (`TableSeek`, `ValidLowering`, `TopSort`,
-- `RowsDistinct`, `ArmFits`, `ExistenceShaped`) without re-running decomposition, DPhyp, or projection.

public export
record SeekLifter {0 s : CheckedSchema} (0 ip1, ip2 : IndexPlan s) where
  constructor MkSeekLifter
  liftTableSeek : {0 rel : QualName} -> TableSeek ip1 rel -> Lookup (TableSeek ip2 rel)
  remapIndexPos : Nat -> Nat

remapDegree : (Nat -> Nat) -> Degree -> Degree
remapDegree f (ScanDegree rel (S idx) sh ord) = ScanDegree rel (S (f idx)) sh ord
remapDegree _ d = d

remapMonomial : (Nat -> Nat) -> Monomial -> Monomial
remapMonomial f (MkMonomial c d szs) = MkMonomial c d (map (remapDegree f) szs)

remapWork : (Nat -> Nat) -> Work -> Work
remapWork f (MkWork ts ps) = MkWork (map (remapMonomial f) ts) ps

remapCost : (Nat -> Nat) -> PlanCost -> PlanCost
remapCost f c = { work $= remapWork f } c

traverseLookupList : (a -> Lookup b) -> List a -> Lookup (List b)
traverseLookupList _ [] = Found []
traverseLookupList f (x :: xs) = case f x of
  Missing => Missing
  Found y => mapLookup (y ::) (traverseLookupList f xs)

liftScanFor : SeekLifter ip1 ip2 -> ScanFor {r} ip1 src -> Lookup (ScanFor {r} ip2 src)
liftScanFor l (IndexScan ts) = mapLookup IndexScan (l.liftTableSeek ts)
liftScanFor _ (WholeScan d) = Found (WholeScan d)
liftScanFor _ ValuesScan = Found ValuesScan
liftScanFor _ FencedScan = Found FencedScan
liftScanFor _ FunctionScan = Found FunctionScan
liftScanFor _ (ViewScan eq) = Found (ViewScan eq)
liftScanFor _ (CteScan gr) = Found (CteScan gr)

liftAccess : SeekLifter ip1 ip2 -> Access {r} ip1 n src -> Lookup (Access {r} ip2 n src)
liftAccess l (MkAccess sc needs nk visits ord pin) =
  mapLookup (\sc' => MkAccess sc' needs nk visits ord pin) (liftScanFor l sc)

liftAccessList : SeekLifter ip1 ip2 -> List (Access {r} ip1 n src)
              -> (ys : List (Access {r} ip2 n src) ** (Nat -> Lookup (Fin (length ys))))
liftAccessList _ [] = ([] ** \_ => Missing)
liftAccessList l (x :: xs) =
  let (ys ** f) = liftAccessList l xs in
  case liftAccess l x of
    Missing => (ys ** \k => case k of { Z => Missing; S j => f j })
    Found y => (y :: ys ** \k => case k of { Z => Found FZ; S j => mapLookup FS (f j) })

liftNonEmptyAccess : SeekLifter ip1 ip2 -> (as : Grizzle.Base.Prelude.NonEmpty (Access {r} ip1 n src))
                  -> Lookup (as' : Grizzle.Base.Prelude.NonEmpty (Access {r} ip2 n src) ** (AccessRef as -> Lookup (AccessRef as')))
liftNonEmptyAccess l (MkNonEmpty x xs) = case liftAccessList l (x :: xs) of
  ([] ** _) => Missing
  ((y :: ys) ** f) => Found (MkNonEmpty y ys ** \ref => mapLookup toRef (f (accessNumber ref)))
  where
    toRef : {0 y0 : Access {r} ip2 n src} -> {0 ys0 : List (Access {r} ip2 n src)} -> Fin (S (length ys0)) -> AccessRef (MkNonEmpty y0 ys0)
    toRef FZ = FirstAccess
    toRef (FS j) = LaterAccess j

liftRegionRel : SeekLifter ip1 ip2 -> (rr : RegionRel {r} ip1 fv n)
             -> Lookup (rr' : RegionRel {r} ip2 fv n ** (AccessRef rr.accesses -> Lookup (AccessRef rr'.accesses)))
liftRegionRel l (MkRegionRel src hd cols accs) =
  mapLookup (\(accs' ** f) => (MkRegionRel src hd cols accs' ** f)) (liftNonEmptyAccess l accs)

liftRelsVect : SeekLifter ip1 ip2 -> (rs : Vect k (RegionRel {r} ip1 fv n))
            -> Lookup (rs' : Vect k (RegionRel {r} ip2 fv n) ** ((i : Fin k) -> AccessRef (index i rs).accesses -> Lookup (AccessRef (index i rs').accesses)))
liftRelsVect _ [] = Found ([] ** \i => absurd i)
liftRelsVect l (rr :: rest) = case liftRegionRel l rr of
  Missing => Missing
  Found (rr' ** f0) => case liftRelsVect l rest of
    Missing => Missing
    Found (rest' ** fs) => Found (rr' :: rest' ** \i => case i of { FZ => f0; FS j => fs j })

liftConstProbe : SeekLifter ip1 ip2 -> ConstProbe {r} ip1 -> Lookup (ConstProbe {r} ip2)
liftConstProbe l (BySeek (MkSeekProbe pr occ rel tbl sk pd vis pin)) =
  mapLookup (\sk' => BySeek (MkSeekProbe pr occ rel tbl sk' pd vis pin)) (l.liftTableSeek sk)
liftConstProbe _ (ByImport ip') = Found (ByImport ip')
liftConstProbe _ (ByShared pr nm) = Found (ByShared pr nm)

liftMarkSql : SeekLifter ip1 ip2 -> MarkSql ip1 -> Lookup (MarkSql ip2)
liftMarkSql l (MarkBySeek occ rel tbl sk) = mapLookup (MarkBySeek occ rel tbl) (l.liftTableSeek sk)
liftMarkSql _ (MarkByImport occ rel v rd b) = Found (MarkByImport occ rel v rd b)
liftMarkSql _ (MarkOfShared nm) = Found (MarkOfShared nm)

liftRegionSql : SeekLifter ip1 ip2 -> RegionSql {r} ip1 -> Lookup (RegionSql {r} ip2)
liftRegionSql l (MkRegionSql sel ms) = mapLookup (MkRegionSql sel) (traverseLookupList (liftMarkSql l) ms)

liftConstRow : SeekLifter ip1 ip2 -> ConstRow {r} ip1 -> Lookup (ConstRow {r} ip2)
liftConstRow l (MkConstRow sql cs ps lim rpin) = case liftRegionSql l sql of
  Missing => Missing
  Found sql' => mapLookup (\ps' => MkConstRow sql' cs ps' lim rpin) (traverseLookupList (liftConstProbe l) ps)

record LiftedJoinRegion {0 r : Roster} {0 s : CheckedSchema} {0 ip1, ip2 : IndexPlan s} {fv, n : Nat} (0 rg : JoinRegion {r} ip1 fv n) where
  constructor MkLiftedJoinRegion
  region : JoinRegion {r} ip2 fv n
  0 outEq : region.output = rg.output
  0 rkEq : region.rowsKind = rg.rowsKind
  mapRef : (i : Fin n) -> AccessRef (relAt rg i).accesses -> Lookup (AccessRef (relAt region i).accesses)

liftJoinRegion : SeekLifter ip1 ip2 -> (rg : JoinRegion {r} ip1 fv n) -> Lookup (LiftedJoinRegion {ip2} rg)
liftJoinRegion l (MkJoinRegion out rOf rels edges locals consts probes want lim rk) =
  case liftRelsVect l rels of
    Missing => Missing
    Found (rels' ** mapRef) => case traverseLookupList (liftConstProbe l) probes of
      Missing => Missing
      Found probes' =>
        Found (MkLiftedJoinRegion (MkJoinRegion out rOf rels' edges locals consts probes' want lim rk) Refl Refl mapRef)

liftJoinPlan : {0 rg1 : JoinRegion {r} ip1 fv n} -> {0 rg2 : JoinRegion {r} ip2 fv n}
            -> ((i : Fin n) -> AccessRef (relAt rg1 i).accesses -> Lookup (AccessRef (relAt rg2 i).accesses))
            -> JoinPlan {r} rg1 -> Lookup (JoinPlan {r} rg2)
liftJoinPlan mapRef (Scan i k) = mapLookup (Scan i) (mapRef i k)
liftJoinPlan mapRef (Join m sh ps o i) = case liftJoinPlan mapRef o of
  Missing => Missing
  Found o' => mapLookup (Join m sh ps o') (liftJoinPlan mapRef i)

record LiftedRegionPlan {0 r : Roster} {0 s : CheckedSchema} (0 ip2 : IndexPlan s) (fv, n : Nat) (0 out : Heading r) (0 rk : RowsKind) where
  constructor MkLiftedRegionPlan
  plan : RegionPlan {r} ip2 fv n
  0 outEq : plan.region.output = out
  0 rkEq : plan.region.rowsKind = rk

liftRegionPlan : {n : Nat} -> SeekLifter ip1 ip2 -> (rp : RegionPlan {r} ip1 fv n) -> Lookup (LiftedRegionPlan {r} ip2 fv n rp.region.output rp.region.rowsKind)
liftRegionPlan l (MkRegionPlan rg plan _ _ rows cost) =
  case liftJoinRegion l rg of
    Missing => Missing
    Found (MkLiftedJoinRegion rg' outEq rkEq mapRef) => case liftJoinPlan mapRef plan of
      Missing => Missing
      Found p' => checkValid rg' p' outEq rkEq
  where
    checkValid : (rg' : JoinRegion {r} ip2 fv n) -> (p' : JoinPlan {r} rg')
              -> (0 outEq : rg'.output = rg.output) -> (0 rkEq : rg'.rowsKind = rg.rowsKind)
              -> Lookup (LiftedRegionPlan {r} ip2 fv n rg.output rg.rowsKind)
    checkValid rg' p' outEq rkEq with (isNil (planMismatches rg' p')) proof ok
      _ | True = Found (MkLiftedRegionPlan (MkRegionPlan rg' p' ok (topSortOf rg' p') rows (remapCost l.remapIndexPos cost)) outEq rkEq)
      _ | False = Missing

record LiftedProblemPlan {0 r : Roster} {0 s : CheckedSchema} {0 ip1, ip2 : IndexPlan s} {0 h : Heading r} (0 pp : ProblemPlan {r} ip1 h) where
  constructor MkLiftedProblemPlan
  problem : ProblemPlan {r} ip2 h
  0 rkEq : problem.top.region.rowsKind = pp.top.region.rowsKind

record LiftedNode {0 r : Roster} {0 s : CheckedSchema} {0 ip1, ip2 : IndexPlan s} {0 h : Heading r} (0 nd : PlanNode {r} ip1 h) where
  constructor MkLiftedNode
  node : PlanNode {r} ip2 h
  0 preserves : ExistenceShaped nd -> ExistenceShaped node

mutual
  liftFencePlan : SeekLifter ip1 ip2 -> FencePlan {r} ip1 fv -> Lookup (FencePlan {r} ip2 fv)
  liftFencePlan l (MkFencePlan (MkFence kind nm (RegionBody {width} _ fits) ex) (ChosenRegion rp)) =
    case liftRegionPlan l rp of
      Missing => Missing
      Found (MkLiftedRegionPlan rp' _ _) => Found (MkFencePlan (MkFence kind nm (RegionBody rp'.region fits) ex) (ChosenRegion rp'))
  liftFencePlan l (MkFencePlan (MkFence kind nm (StatementBody row ent) ex) ChosenStatement) =
    case liftPlanEntry l ent of
      Missing => Missing
      Found ent' => Found (MkFencePlan (MkFence kind nm (StatementBody row ent') ex) ChosenStatement)

  liftFences : SeekLifter ip1 ip2 -> Tele (FencePlan {r} ip1) k -> Lookup (Tele (FencePlan {r} ip2) k)
  liftFences _ Lin = Found Lin
  liftFences l (fs :< fp) = case liftFences l fs of
    Missing => Missing
    Found fs' => mapLookup (fs' :<) (liftFencePlan l fp)

  liftProblemPlan : SeekLifter ip1 ip2 -> (pp : ProblemPlan {r} ip1 h) -> Lookup (LiftedProblemPlan {ip2} pp)
  liftProblemPlan l (MkProblemPlan {fenceCount} {width} {query} top heads distinct sql fences oracle) =
    case liftRegionPlan l top of
      Missing => Missing
      Found (MkLiftedRegionPlan top' outEq rkEq) => case liftRegionSql l sql of
        Missing => Missing
        Found sql' => case liftFences l fences of
          Missing => Missing
          Found fences' =>
            Found (MkLiftedProblemPlan (MkProblemPlan top' (trans outEq heads) (replace {p = RowsDistinct {r} query} (sym rkEq) distinct) sql' fences' oracle) rkEq)

  liftArmPlan : SeekLifter ip1 ip2 -> ArmPlan {r} ip1 h rk -> Lookup (ArmPlan {r} ip2 h rk)
  liftArmPlan l (ProblemArm nm pp fits) = case liftProblemPlan l pp of
    Missing => Missing
    Found (MkLiftedProblemPlan pp' rkEq) => Found (ProblemArm nm pp' (replace {p = ArmFits rk} (sym rkEq) fits))
  liftArmPlan l (RowArm nm row fits) = mapLookup (\r' => RowArm nm r' fits) (liftConstRow l row)
  liftArmPlan l (GroupedArm nm pp items ord lim fits) =
    mapLookup (\(MkLiftedProblemPlan pp' _) => GroupedArm nm pp' items ord lim fits) (liftProblemPlan l pp)

  liftArms : SeekLifter ip1 ip2 -> List (ArmPlan {r} ip1 h rk) -> Lookup (List (ArmPlan {r} ip2 h rk))
  liftArms _ [] = Found []
  liftArms l (a :: as) = case liftArmPlan l a of
    Missing => Missing
    Found a' => mapLookup (a' ::) (liftArms l as)

  liftPlanNode : SeekLifter ip1 ip2 -> (nd : PlanNode {r} ip1 h) -> Lookup (LiftedNode {ip2} nd)
  liftPlanNode l (OneProblem pp) =
    mapLookup (\(MkLiftedProblemPlan pp' _) => MkLiftedNode (OneProblem pp') (\ProblemTested => ProblemTested)) (liftProblemPlan l pp)
  liftPlanNode l (UnionArms rk (a ::: as) [] lim) = case liftArmPlan l a of
    Missing => Missing
    Found a' => mapLookup (\as' => MkLiftedNode (UnionArms rk (a' ::: as') [] lim) (\(UnionAsBag prf) => UnionAsBag prf)) (liftArms l as)
  liftPlanNode l (UnionArms rk (a ::: as) ord@(_ :: _) lim) = case liftArmPlan l a of
    Missing => Missing
    Found a' => mapLookup (\as' => MkLiftedNode (UnionArms rk (a' ::: as') ord lim) (\x => case x of {})) (liftArms l as)
  liftPlanNode l (OneRow row) =
    mapLookup (\r' => MkLiftedNode (OneRow r') (\RowTested => RowTested)) (liftConstRow l row)
  liftPlanNode l (Grouped pp items ord lim) =
    mapLookup (\(MkLiftedProblemPlan pp' _) => MkLiftedNode (Grouped pp' items ord lim) (\GroupsTested => GroupsTested)) (liftProblemPlan l pp)

  liftSharedTest : SeekLifter ip1 ip2 -> SharedTest {r} ip1 -> Lookup (SharedTest {r} ip2)
  liftSharedTest l (MkShared nm bnm (MkPlanEntry nd sh) tested) =
    case liftPlanNode l nd of
      Missing => Missing
      Found (MkLiftedNode nd' pres) => case liftSharedTests l sh of
        Missing => Missing
        Found sh' => Found (MkShared nm bnm (MkPlanEntry nd' sh') (pres tested))
  liftSharedTest l (MkSharedLet nm (MkPlanEntry nd sh)) =
    case liftPlanNode l nd of
      Missing => Missing
      Found (MkLiftedNode nd' _) => case liftSharedTests l sh of
        Missing => Missing
        Found sh' => Found (MkSharedLet nm (MkPlanEntry nd' sh'))

  liftSharedTests : SeekLifter ip1 ip2 -> List (SharedTest {r} ip1) -> Lookup (List (SharedTest {r} ip2))
  liftSharedTests _ [] = Found []
  liftSharedTests l (st :: rest) = case liftSharedTest l st of
    Missing => Missing
    Found st' => mapLookup (st' ::) (liftSharedTests l rest)

  ||| Lift a complete `PlanEntry` from `ip1` to `ip2` by remapping every `TableSeek` and re-validating every region plan.
  export
  liftPlanEntry : SeekLifter ip1 ip2 -> PlanEntry {r} ip1 h -> Lookup (PlanEntry {r} ip2 h)
  liftPlanEntry l (MkPlanEntry nd sh) = case liftPlanNode l nd of
    Missing => Missing
    Found (MkLiftedNode nd' _) => mapLookup (MkPlanEntry nd') (liftSharedTests l sh)



