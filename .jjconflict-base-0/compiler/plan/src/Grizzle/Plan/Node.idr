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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List.Elem
import Data.List.Quantifiers
import Data.Fin
import Data.Vect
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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
-- The analyses' proofs a plan carries, at quantity 0. Each is named once here, so the plan package states which
-- proof it consumes in one spot.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Analysis.Index's proof that a keyed seek runs on index `ix`, covering its bound columns: one planned seek of an
||| index plan (its `Covered` proof private to Analysis.Index) whose index is `ix`. The index's spelled name beside it
||| in the scan is the one Ddl spells for that same index, so the advised index is the planned one.
public export
record SeekProof (ix : Index) where
  constructor MkSeekProof
  0 indexPlan : IndexPlan
  0 demand : SeekDemand
  0 seek : PlannedSeek indexPlan demand
  0 isIndex : seekIndex seek = ix

||| Analysis.Closure's proof that a result's rows are distinct (its output terms hold a key of the region).
public export
record DistinctProof where
  constructor MkDistinctProof
  0 q : SomeRel
  0 sub : SomeRel
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| column), which reads its limit's rows of the index, O(limit · log n).
=======
  ||| column), which reads its limit's rows of the index, O(limit · log n); or an existence probe of one relation and no
  ||| predicate (ReadsAny), asked the key order, which stops at the key index's first entry, O(log n).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| column), which reads its limit's rows of the index, O(limit · log n); or an existence probe of one relation and no
  ||| predicate (ReadsAny), asked the key order, which stops at the key index's first entry, O(log n).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| column), which reads its limit's rows of the index, O(limit · log n); or an existence probe of one relation and no
  ||| predicate (ReadsAny), asked the key order, which stops at the key index's first entry, O(log n).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  0 at : RegionAt q sub
  0 outs : List (RegionTerm q at)
  0 unique : UniqueOutput q at outs

-- ---------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| 0, 1, ..., n - 1.
export
natsBelow : Nat -> List Nat
natsBelow n = go n []
  where
    go : Nat -> List Nat -> List Nat
    go Z acc = acc
    go (S k) acc = go k (k :: acc)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every relation of a region of width n, ascending.
export
everyRel : (n : Nat) -> List (Fin n)
everyRel Z = []
everyRel (S k) = FZ :: map FS (everyRel k)

||| The members of a set, ascending.
export
members : {n : Nat} -> RelSet n -> List (Fin n)
members a = filter (\i => member i a) (everyRel n)

export
fromMembers : List (Fin n) -> RelSet n
fromMembers = foldl (\s, i => union s (single i)) noRels

||| All relations of a region of width n: one integer.
export
allRels : (n : Nat) -> RelSet n
allRels n = MkRelSet (bit n - 1)

export
setSize : {n : Nat} -> RelSet n -> Nat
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
setSize a = length (members a)

||| The least member: `Missing` for the empty set.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
leastMember : RelSet -> Lookup Nat
leastMember a = findFirst (\i => member i a) (natsBelow a.top)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leastMember : {n : Nat} -> RelSet n -> Lookup (Fin n)
leastMember a = findFirst (\i => member i a) (everyRel n)

||| The least member as a set: none of the empty set.
export
leastRel : {n : Nat} -> RelSet n -> RelSet n
leastRel a = case leastMember a of
  Found i => single i
  Missing => noRels

||| The one member of a set of exactly one relation.
export
onlyMember : {n : Nat} -> RelSet n -> Lookup (Fin n)
onlyMember a = case members a of
  [i] => Found i
  _ => Missing

||| The relations at or below a set's least member: none for the empty set.
export
throughLeast : {n : Nat} -> RelSet n -> RelSet n
throughLeast a = case leastMember a of
  Found i => union (before i) (single i)
  Missing => noRels

||| The set of a region of width m that `s` maps to, each member `i` of `s` landing at `land i`.
export
mapSet : {n : Nat} -> (Fin n -> Fin m) -> RelSet n -> RelSet m
mapSet land s = fromMembers (map land (members s))

||| The relations of `ms` (a region's relations, in their order there) that lie in `s`, as a set of that region.
export
restrictTo : {k : Nat} -> Vect k (Fin n) -> RelSet n -> RelSet k
restrictTo ms s = fromMembers (filter (\j => member (index j ms) s) (everyRel k))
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
||| A column `col` of the relation occurrence `occurrence`, read in a region through its relation `rel` (the
||| occurrence's own relation, or the fence that exposes it). Fencing changes `rel` only, so a column's identity is
||| its occurrence and name.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record ColRef where
  constructor MkColRef
  rel : Nat
  occurrence : Bits32
  col : SqlIdent

export
Eq ColRef where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record ColRef (n : Nat) where
  constructor MkColRef
  rel : Fin n
  occurrence : OccId
  col : SqlIdent

export
Eq (ColRef n) where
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
  a == b = andB (a.occurrence == b.occurrence) (a.col == b.col)

sortDirEq : SortDir -> SortDir -> Bool
sortDirEq SortAsc SortAsc = True
sortDirEq SortDesc SortDesc = True
sortDirEq _ _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a key of order sorts by: a column of a region's relation (which an index scan can deliver), or an output column
||| of the statement by its label (a term the statement computes, which no scan delivers).
public export
data SortTerm : Nat -> Type where
  SortColumn : ColRef n -> SortTerm n
  SortOutput : SqlIdent -> SortTerm n

export
Eq (SortTerm n) where
  SortColumn a == SortColumn b = a == b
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
isOrderPrefix [] _ = True
isOrderPrefix (_ :: _) [] = False
isOrderPrefix (w :: ws) (h :: hs) = andB (w == h) (isOrderPrefix ws hs)

-- ---------------------------------------------------------------------------------------------------------------
-- Scans. Bitmap scans and TID scans have no constructor: no OR shape needs a BitmapOr, and a delete by the current
-- row (`WHERE CURRENT OF`) is a write function's statement, not a join problem.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A fence's kind: a CTE `WITH q_k AS MATERIALIZED`, planned once; or `LATERAL (... OFFSET 0) AS q_k`, re-run per
||| row of the parent relations whose columns its probes read (its scan's `needs`, the one spot they are stated, so
||| renumbering a region never leaves a stale copy).
public export
data FenceKind = MaterializedCte | LateralOffsetZero
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A fence's kind: a CTE `WITH q_k AS MATERIALIZED`, planned once; `LATERAL (... OFFSET 0) AS q_k`, re-run per row
||| of the parent relations whose columns its probes read (its scan's `needs`, the one spot they are stated, so
||| renumbering a region never leaves a stale copy); an existence test's whole inner side, `[NOT] EXISTS (SELECT 1
||| FROM LATERAL (... OFFSET 0) AS q_k)`, its correlation inside it: PostgreSQL never pulls a sub-select whose FROM
||| reads the parent up into a join (subselect.c convert_EXISTS_sublink_to_join), so it runs the test as the SubPlan
||| exists_<n> once per row of its providers, its relations keyed by their columns, and the region reading it joins no
||| relation for it (Plan.Project's `sublinked`); or the statement an existence test reading no row of its region tests,
||| read by no relation: `[NOT] EXISTS (SELECT 1 FROM (... OFFSET 0) AS q_k)`, run once as an InitPlan (ConstProbe's
||| ByFence).
public export
data FenceKind = MaterializedCte | LateralOffsetZero | TestedOffsetZero | SublinkExists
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

export
isLateral : FenceKind -> Bool
isLateral LateralOffsetZero = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
isLateral MaterializedCte = False

||| A relation's scan, by PostgreSQL's plan node. `FencedScan f` reads fence `f` (a CTE scan or a subquery scan).
public export
data ScanMethod : Type where
  IndexScan : (index : Index) -> (spelled : QualIdent) -> SortDir -> ScanMethod
  ValuesScan : ScanMethod
  FencedScan : (fence : Nat) -> ScanMethod
  ||| Another installation's export view, read whole as a subquery under OFFSET 0 (its own plan, the exporter's).
  ViewScan : ScanMethod

||| Why a scan may stand: an index scan only on Analysis.Index's planned seek on that very index (an index-only scan
||| has no constructor until Analysis.Index proves an index returns every column read); a values scan and a fenced scan read no table (the validator
||| ties each to its relation's source). No sequential scan stands: every table is read through a planned seek, a
||| constant one included (a two-page seek, never chosen from statistics).
public export
data AccessOk : ScanMethod -> Type where
  SeekPlanned : (0 p : SeekProof ix) -> AccessOk (IndexScan ix q d)
  ValuesOk : AccessOk ValuesScan
  FenceOk : AccessOk (FencedScan f)
  ViewOk : AccessOk ViewScan

||| What a scan's bound columns reach: a unique key (at most one row per probe); a non-unique prefix whose rows are
||| all output (every predicate of the relation is in the seek); a prefix whose rows a residual predicate filters; an
||| ordered walk of the whole index; or rows read whole (values, a fence).
public export
data SeekShape = KeySeek | PrefixSeek | FilteredSeek | IndexWalk | WholeRows
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isLateral TestedOffsetZero = True
isLateral MaterializedCte = False
isLateral SublinkExists = False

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
  spelling : {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull)) -> Outcome (ItemExpr a)

||| A term's spelling as a select item that prints no mark.
public export
itemOf : Spell r -> ItemSpell r
itemOf sp = MkItemSpell sp.reads (\st, cols => mapOutcome ItemPlain (sp.spelling st cols))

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
||| one (`LATERAL (... OFFSET 0) AS q_k`, a correlated set Check.Program joins dependently), the terms of its reader's
||| region that row's columns are, in its heading's order, each spelled where the fence is read: its statement reads its
||| correlation row 0 through them, every row past it as the reader's statement does.
public export
data FenceRow : (0 r : Roster) -> Type where
  NoRow : FenceRow r
  RowOf : List (Spell r) -> FenceRow r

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
  ||| An imported relation, read through the calling principal's barrier `view` as `view AS g_<occurrence>`: PostgreSQL
  ||| keeps the security_barrier view a subplan named g_<occurrence>, pushes the read's leakproof predicates into it, and
  ||| flattens the publisher's source view under it, so the publisher's relation is scanned there as g__0 in subplan
  ||| `view.name` (the barrier view's body alias). `read` is how that scan is advised.
  ImportView : (occurrence : OccId) -> (relation : QualName) -> (view : QualIdent) -> (read : ImportRead relation) -> RelSource {r} fv

||| What an index seek's bound columns reach: a unique key (at most one row per probe); a non-unique prefix whose rows
||| are all output (every predicate of the relation is in the seek); the same prefix read from a keyset page's anchor on,
||| the anchor an index condition on the columns after it (every row output); a prefix whose rows a residual predicate
||| filters; or an ordered walk of the whole index.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
public export
data SeekShape = KeySeek | PrefixSeek | RangeSeek | FilteredSeek | IndexWalk
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a seek reads of a row it finds: the row from the heap, or nothing past the index entry (index-only).
public export
data SeekReads = HeapRows | IndexEntries

public export
data SeekShape = KeySeek | PrefixSeek | RangeSeek | FilteredSeek | IndexWalk
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
Eq SeekShape where
  KeySeek == KeySeek = True
  PrefixSeek == PrefixSeek = True
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  FilteredSeek == FilteredSeek = True
  IndexWalk == IndexWalk = True
  WholeRows == WholeRows = True
  _ == _ = False

||| One planned way to read a relation. `needs` are the region's relations whose columns the scan's bound columns read
||| (a parameterized probe: it stands only on the inner side of a nested loop below them); `visits` bounds the rows
||| one probe reads from the index or heap before any residual predicate (Analysis.Bounds, given the seek's bound
||| columns only); `order` is the order it delivers.
public export
record Access where
  constructor MkAccess
  method : ScanMethod
  0 ok : AccessOk method
  shape : SeekShape
  needs : RelSet
  visits : CardBound
  order : List SortKey
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Whether the scan reads the heap or its index alone: an existence probe of one relation (Analysis.Closure's
  ||| ReadsAny) returns no column, its key index covering it, so it is an Index Only Scan, which PostgreSQL builds for a
  ||| scan of no condition and no order; every other seek visits the heap for its row.
  reads : SeekReads
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
  ||| An imported relation's barrier view, its plan the publisher's under the read's pushed predicates.
  ViewScan : ScanFor {r} ip (ImportView occurrence relation view read)

||| A source read at another region's fences: a fence by its position there (`g`), every other source as itself.
public export
liftSource : (Fin a -> Fin b) -> RelSource {r} a -> RelSource {r} b
liftSource _ (TableRel o rg s) = TableRel o rg s
liftSource _ (ArrayRows o rs) = ArrayRows o rs
liftSource g (FencedRel sig f) = FencedRel sig (g f)
liftSource _ (BuiltinRows o c) = BuiltinRows o c
liftSource _ (ImportView o q v rg) = ImportView o q v rg

||| A scan of a source, of that source read at another region's fences.
export
liftScan : (g : Fin a -> Fin b) -> ScanFor {r} ip s -> ScanFor {r} ip (liftSource g s)
liftScan _ (IndexScan ts) = IndexScan ts
liftScan _ (WholeScan d) = WholeScan d
liftScan _ ValuesScan = ValuesScan
liftScan _ FencedScan = FencedScan
liftScan _ FunctionScan = FunctionScan
liftScan _ ViewScan = ViewScan

||| One planned way to read a relation of source `source`. `needs` are the region's relations whose columns the scan's
||| bound columns read (a parameterized probe: it stands only on the inner side of a nested loop below them); `visits`
||| bounds the rows one probe reads from the index or heap before any residual predicate (Analysis.Bounds, given the
||| seek's bound columns only); `order` is the order it delivers.
public export
record Access {0 r : Roster} {0 fv : Nat} {0 s : CheckedSchema} (0 ip : IndexPlan s) (n : Nat) (0 source : RelSource {r} fv) where
  constructor MkAccess
  scan : ScanFor {r} ip source
  needs : RelSet n
  visits : CardBound
  order : List (SortKey n)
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

||| The class of one probe of an access: its work is the rows it visits, whatever its output. A fenced scan's class is
||| its fence plan's, which the caller passes.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
accessGrowth : Growth -> Access -> Growth
accessGrowth fenceGrowth a =
  case a.method of
    FencedScan _ => fenceGrowth
    ValuesScan => OConst
    ViewScan => if isBounded a.visits then OConst else OFullScan
    _ => case a.shape of
           KeySeek => OLogSeek
           PrefixSeek => if isBounded a.visits then OLogSeek else OOutputSeek
           FilteredSeek => if isBounded a.visits then OLogSeek else OFullScan
           IndexWalk => OFullScan
           WholeRows => OFullScan

||| Whether the scan reads heap pages beside the index.
export
fetchesHeap : Access -> Bool
fetchesHeap a = case a.method of
  IndexScan _ _ _ => True
  _ => False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
accessGrowth : Growth -> Access {r} ip n source -> Growth
accessGrowth fenceGrowth a =
  case a.scan of
    FencedScan => fenceGrowth
    FunctionScan => if isBounded a.visits then OConst else OOutputSeek
    ValuesScan => OConst
    ViewScan => if isBounded a.visits then OConst else OFullScan
    WholeScan _ => OFullScan
    IndexScan ts => case ts.shape of
      KeySeek => OLogSeek
      PrefixSeek => if isBounded a.visits then OLogSeek else OOutputSeek
      RangeSeek => if isBounded a.visits then OLogSeek else OOutputSeek
      FilteredSeek => if isBounded a.visits then OLogSeek else OFullScan
      IndexWalk => OFullScan

||| Whether the scan reads heap pages beside the index.
export
fetchesHeap : Access {r} ip n source -> Bool
fetchesHeap a = case a.scan of
  IndexScan _ => True
  WholeScan _ => True
  ValuesScan => False
  FunctionScan => False
  FencedScan => False
  ViewScan => False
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

||| Whether the path supports mark and restore, so a plain merge join may have it as its inner side: a btree index
||| scan not parameterized by the outer side (ExecSupportsMarkRestore; CTE, subquery and function scans do not).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
restorable : Access -> Bool
restorable a = case a.method of
  IndexScan _ _ _ => isNone a.needs
  _ => False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
restorable : Access {r} ip n source -> Bool
restorable a = case a.scan of
  IndexScan _ => isNone a.needs
  WholeScan _ => False
  ValuesScan => False
  FencedScan => False
  ViewScan => False
  FunctionScan => False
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
-- Regions: one join problem.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

||| A relation of a region: its source, its heading, its columns (each its occurrence and spelled name, in the heading's
||| order; a fence's columns are those it exposes, in its select list's order) and its planned accesses.
public export
record RegionRel where
  constructor MkRegionRel
  source : RelSource
  heading : Heading
  columns : List (Bits32, SqlIdent)
  accesses : NonEmpty Access

||| Whether an access's scan is one its relation's source admits: an index scan of a table, a values
||| scan of array parameters or a delta, the fenced scan of its own fence.
export
methodFits : RelSource -> ScanMethod -> Bool
methodFits (TableRel _ n _) (IndexScan ix _ _) = ix.indexRel == n
methodFits (ParamArrays _ _) ValuesScan = True
methodFits (DeltaRows _ _) ValuesScan = True
methodFits (FencedRel f) (FencedScan g) = f == g
methodFits (ImportView _ _ _) ViewScan = True
methodFits _ _ = False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| PostgreSQL's join types grizzle plans (JOIN_INNER, JOIN_SEMI, JOIN_ANTI); outer joins do not exist.
public export
data JoinType = JoinInner | JoinSemi | JoinAnti

export
Eq JoinType where
  JoinInner == JoinInner = True
  JoinSemi == JoinSemi = True
  JoinAnti == JoinAnti = True
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

||| Whether the statement's result is a set (duplicates are a bug) or a bag.
public export
data RowsKind = SetRows | BagRows

||| One join problem. `rels` holds at most eight relations once fenced (Plan.Enumerate.partitionFences); `want` is the
||| order the statement must deliver, empty for none; `constants` are the predicates over no relation (parameters
||| alone), applied in the outermost WHERE. `rowsOf s p` is Analysis.Bounds' worst-case bound (AGM, over the region's
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A predicate of a statement where it is applied: its ordinal in the statement (its identity, by which a plan's
||| applications are counted) and its SQL. The predicate is held by the edge, local predicate or constant applying it,
||| so it is spelled from there, never looked up in a table by its ordinal.
public export
record PredRef (0 r : Roster) where
  constructor MkPredRef
  ord : Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  spell : (Spell r)
=======
  spell : PredSpell r
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  spell : PredSpell r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  spell : PredSpell r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

||| An edge's equi-join keys: none, or its column pairs (its first side's column first), its predicate exactly their
||| equalities, so a hash or merge join may join by them and a semijoin over them may run over its inner side made
||| unique.
public export
data EquiKeys : Nat -> Type where
  NoEquiKeys : EquiKeys n
  HasEquiKeys : List1 (ColRef n, ColRef n) -> EquiKeys n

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

export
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

||| An existence test reading none of its region's relations: over one relation by its key seek (SeekProbe), or over
||| an inner side of several relations, nested tests or a union that reads no row of the region at all, planned as a
||| statement of its own, the region's fence `fence` (of kind SublinkExists), printed `[NOT] EXISTS (SELECT 1 FROM
||| (<its statement> OFFSET 0) AS q_<fence>)` and run once, as an InitPlan.
public export
data ConstProbe : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (fv : Nat) -> Type where
  BySeek : SeekProbe {r} ip -> ConstProbe {r} ip fv
  ByFence : Probed -> (fence : Fin fv) -> ConstProbe {r} ip fv

||| A constant probe read at another telescope of fences (`g`, each fence's position there).
export
liftProbe : (Fin a -> Fin b) -> ConstProbe {r} ip a -> ConstProbe {r} ip b
liftProbe _ (BySeek p) = BySeek p
liftProbe g (ByFence k f) = ByFence k (g f)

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
||| facts) of the rows of the relations `s` joined, per binding of the columns of the relations `p` (no relation of
||| `p` in `s`): the region builder fills it from `boundOf`, so every subset the enumeration forms takes the tightest
||| proved bound. Semijoin and antijoin inner sides are never in an `s` it is asked about: their rows are filters.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record JoinRegion where
  constructor MkJoinRegion
  output : Heading
  rowsOf : RelSet -> RelSet -> CardBound
  rels : List RegionRel
  edges : List Edge
  locals : List LocalPred
  constants : List Nat
  want : List SortKey
  limit : RowLimit
  rowsKind : RowsKind

export
regionWidth : JoinRegion -> Nat
regionWidth r = length r.rels

||| The access `k` of relation `rel`.
export
accessOf : JoinRegion -> Nat -> Nat -> Lookup Access
accessOf r rel k = case indexList rel r.rels of
  Found rr => indexList k (neToList rr.accesses)
  Missing => Missing
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record JoinRegion {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (fv : Nat) (n : Nat) where
  constructor MkJoinRegion
  output : (Heading r)
  rowsOf : RelSet n -> RelSet n -> CardBound
  rels : Vect n (RegionRel {r} ip fv n)
  edges : List (Edge {r} n)
  locals : List (LocalPred {r} n)
  constants : List (ConstPred r)
  probes : List (ConstProbe {r} ip fv)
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
-- Fences: a region past eight relations is split into fenced sub-problems, each its own join problem planned under its
-- own `@plan_name`.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A fenced sub-problem. `name` is its statement-unique plan name ordinal (Name spells it; PostgreSQL 19 plans a
||| CTE under its CTE name and a subquery under its alias, unchanged when unique, planner.c choose_plan_name). It
||| exposes every column of its relation occurrences, each by its occurrence and name, column n of its select list
||| spelled by Name's fence column n (two occurrences may share a column name).
public export
record Fence where
  constructor MkFence
  kind : FenceKind
  name : Bits32
  region : JoinRegion
  exposes : List (Bits32, SqlIdent)

||| A statement's join problems: the top region and its fences, fence i reading only fences below i.
public export
record Problem where
  constructor MkProblem
  top : JoinRegion
  fences : List Fence
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
relsOf (Join _ _ _ o i) = union (relsOf o) (relsOf i)

||| The relations in preorder, by an accumulator (linear).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

degreeKey : Degree -> (Nat, Nat, Nat, Nat, Nat)
degreeKey (ScanDegree a b c d) = (0, a, b, c, d)
degreeKey (ArrayLength _) = (1, 0, 0, 0, 0)
degreeKey (FenceRows a b) = (2, a, b, 0, 0)
degreeKey (FenceRun a b) = (3, a, b, 0, 0)

export
Eq Degree where
  ArrayLength a == ArrayLength b = a == b
  x == y = degreeKey x == degreeKey y

export
Ord Degree where
  compare (ArrayLength a) (ArrayLength b) = compare a b
  compare x y = compare (degreeKey x) (degreeKey y)

||| A product of sizes times a positive count, its sizes sorted (a multiset).
public export
record Monomial where
  constructor MkMonomial
  count : Nat
  sizes : List Degree

||| The count 1, of no size.
export
unitMonomial : Monomial
unitMonomial = MkMonomial 1 []

-- Two sorted multisets merged.
mergeSizes : List Degree -> List Degree -> List Degree
mergeSizes [] ys = ys
mergeSizes xs [] = xs
mergeSizes (x :: xs) (y :: ys) = if x <= y then x :: mergeSizes xs (y :: ys) else y :: mergeSizes (x :: xs) ys

||| The product of two monomials.
export
timesMonomial : Monomial -> Monomial -> Monomial
timesMonomial a b = MkMonomial (a.count * b.count) (mergeSizes a.sizes b.sizes)

||| A scan's rows per probe as a monomial: a constant count, the arrays' lengths, and, where the bound grows with N, the
||| scan's own size (`own`) in place of N.
export
monomialOf : Degree -> CardBound -> Monomial
monomialOf own b =
  MkMonomial b.factor (foldr (\a, ds => mergeSizes [ArrayLength a] ds) (if b.tables.num == 0 then [] else [own]) b.arrays)

||| The work of a plan: the rows its scans visit in all, a sum of monomials, at most one of each multiset of sizes,
||| every count positive.
public export
record Work where
  constructor MkWork
  terms : List Monomial

||| No work.
export
noWork : Work
noWork = MkWork []

addMonomial : Monomial -> List Monomial -> List Monomial
addMonomial m ms = if m.count == 0 then ms else go ms
  where
    go : List Monomial -> List Monomial
    go [] = [m]
    go (x :: rest) = if x.sizes == m.sizes then { count := x.count + m.count } x :: rest else x :: go rest

||| One monomial's work.
export
oneWork : Monomial -> Work
oneWork m = MkWork (addMonomial m [])

||| The sum of two works.
export
addWork : Work -> Work -> Work
addWork (MkWork a) (MkWork b) = MkWork (foldr addMonomial a b)

||| A work run once per row of `m`: each term times `m`.
export
timesWork : Monomial -> Work -> Work
timesWork m (MkWork ts) = MkWork (foldr (\t => addMonomial (timesMonomial m t)) [] ts)

-- Whether multiset `xs` is a proper sub-multiset of `ys` (both sorted).
properSub : List Degree -> List Degree -> Bool
properSub xs ys = andB (sub xs ys) (length xs < length ys)
  where
    sub : List Degree -> List Degree -> Bool
    sub [] _ = True
    sub (_ :: _) [] = False
    sub (a :: as) (b :: bs) = case compare a b of
      EQ => sub as bs
      GT => sub (a :: as) bs
      LT => False

-- Each term of `a` with the counts of `b`'s term of its sizes taken off (none where `b`'s is as large).
cancel : List Monomial -> List Monomial -> List Monomial
cancel a b = concatMap (\m => case filter (\n => n.sizes == m.sizes) b of
                                (n :: _) => if m.count > n.count then [{ count := minus m.count n.count } m] else []
                                [] => [m]) a

||| Work `a` is asymptotically less than work `b`, every size at least 1 and growing: their common terms cancelled, what
||| is left of `a` is less than what is left of `b` for all large enough sizes, which holds exactly when something of
||| `b` is left and each term left of `a` divides properly some term left of `b` (a product of more sizes). Where
||| neither is less the two are apart: no sizes decide them, and nothing orders them here.
export
workBelow : Work -> Work -> Bool
workBelow (MkWork a) (MkWork b) =
  let a' = cancel a b
      b' = cancel b a in
  andB (not (isNil b')) (all (\m => any (\n => properSub m.sizes n.sizes) b') a')

||| How two works or two row counts compare asymptotically: below, the same, above, or apart (no sizes decide them).
public export
data SizeOrder = SizeBelow | SizeSame | SizeAbove | SizeApart

||| Two works compared (workBelow both ways).
export
workOrder : Work -> Work -> SizeOrder
workOrder x@(MkWork a) y@(MkWork b) =
  if andB (isNil (cancel a b)) (isNil (cancel b a)) then SizeSame
    else if workBelow x y then SizeBelow
    else if workBelow y x then SizeAbove
    else SizeApart

||| Two row counts compared: one product of sizes by its count, a proper divisor below, else apart.
export
sizedOrder : Monomial -> Monomial -> SizeOrder
sizedOrder a b =
  if a.sizes == b.sizes then (case compare a.count b.count of
                                LT => SizeBelow
                                EQ => SizeSame
                                GT => SizeAbove)
    else if properSub a.sizes b.sizes then SizeBelow
    else if properSub b.sizes a.sizes then SizeAbove
    else SizeApart

||| PlanCost: the asymptotic class; the largest worst-case row bound of any input or intermediate result (by
||| compareBound, so N^(3/2) beats N^2 within one class); the work, the rows its scans visit in all (each scan's visits per
||| run times its runs, a nested loop's inner side running once per outer row), a polynomial over sizes, ordered only
||| partially (workBelow); the passes over unbounded inputs; the work bounded by constants; the scans that fetch heap
||| pages; materializations (hash builds, Materialize, Memoize, made-unique sides, sorts); the methods' rank; and the
||| plan's structural code, so equal costs still give one plan. A plan is chosen in two steps: the plans no other plan
||| outranks (`outranks`: no worse class and worst rows, and less work) stand, and of those the least by compareCost,
||| a total order over every field but the work, wins.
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
public export
record PlanCost where
  constructor MkPlanCost
  growth : Growth
  worstRows : CardBound
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  work : Work
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  work : Work
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  work : Work
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  work : Work
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  unboundedPasses : Nat
  cappedWork : Nat
  heapFetches : Nat
  materializations : Nat
  methodRank : Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  tieBreak : PlanKey


||| The total order of the second step: class, worst rows, the counts, the structural code (the work is the first
||| step's, `outranks`).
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
export
compareCost : PlanCost -> PlanCost -> Ordering
compareCost a b =
  thenCompare (compare (growthRank a.growth) (growthRank b.growth))
    (thenCompare (compareBound a.worstRows b.worstRows)
      (thenCompare
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (compareNats [a.unboundedPasses, a.cappedWork, a.heapFetches, a.materializations, a.methodRank]
                     [b.unboundedPasses, b.cappedWork, b.heapFetches, b.materializations, b.methodRank])
        (compareNats a.tieBreak b.tieBreak)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (compare (the (List Nat) [a.unboundedPasses, a.cappedWork, a.heapFetches, a.materializations, a.methodRank])
                 (the (List Nat) [b.unboundedPasses, b.cappedWork, b.heapFetches, b.materializations, b.methodRank]))
        (compareKey a.tieBreak b.tieBreak)))

||| Cost `x` outranks cost `y`: no worse class, no larger worst rows, and less work (workBelow). A strict partial order
||| (a product of orders), so of any plans some are outranked by none.
export
outranks : PlanCost -> PlanCost -> Bool
outranks x y =
  andB (growthRank x.growth <= growthRank y.growth)
    (andB (not (compareBound x.worstRows y.worstRows == GT)) (workBelow x.work y.work))

||| The least of plans in two steps: those no other outranks, then the least of them by compareCost.
export
leastPlan : (a -> PlanCost) -> List1 a -> a
leastPlan costOf xs@(x ::: _) =
  let all' = forget xs
      standing = filter (\y => not (any (\z => outranks (costOf z) (costOf y)) all')) all' in
  case standing of
    (s :: ss) => foldl (\b, y => if compareCost (costOf y) (costOf b) == LT then y else b) s ss
    [] => x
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

||| The larger of two bounds by compareBound.
export
largerBound : CardBound -> CardBound -> CardBound
largerBound a b = case compareBound a b of
  LT => b
  _ => a

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
  spelling : (Bits32 -> Nat -> SqlExpr NotNull) -> Outcome (SqlExpr NotNull)

||| The SQL a statement prints from, one for its top region and every fence: each predicate by its ordinal (an edge's
||| or local predicate's `Predicate k`, wherever partitioning put it) and the output columns, each a Spell.
public export
record RegionSql where
  constructor MkRegionSql
  preds : List Spell
  select : List (SqlIdent, Spell)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A mark its select list prints (Plan.Rel's mark sublinks): PostgreSQL's SubPlan exists_<n>, its relation read under its
||| occurrence by the index seek `index`.
public export
record MarkSql where
  constructor MkMarkSql
  occurrence : OccId
  index : QualIdent

||| The output columns a statement prints, each a (Spell r) (its predicates are held where they are applied, (PredRef r)),
||| and the marks they print, in the order they print them (the select list's, each term's in its own: a term reading a
||| mark twice prints it twice, each a SubPlan of its own): PostgreSQL plans the select list before the WHERE, so these
||| are the first sublinks of their problem.
public export
record RegionSql (0 r : Roster) where
  constructor MkRegionSql
  select : List (SqlIdent, ItemSpell r)
  marks : List MarkSql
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

||| Why a join plan is not a lowering of its region (Plan.Select's validatePlan reports these; any one is an internal
||| compiler error, since the enumeration only builds valid plans).
public export
data Mismatch
  = LeavesDiffer (List Nat) (List Nat)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  | AccessMissing Nat Nat
  | AccessWrongForSource Nat
  | PredicateLost Nat
  | PredicateTwice Nat
  | PredicateAtWrongJoin Nat
  | LocalOutOfRegion Nat
  | JoinShapeWrong (List Nat)
  | MethodNotViable JoinMethod
  | ProbeUnbound Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  | PredicateLost Nat
  | PredicateTwice Nat
  | PredicateAtWrongJoin Nat
  | JoinShapeWrong (List Nat)
  | MethodNotViable JoinMethod
  | ProbeUnbound Nat
  | JoinParamsUnreachable (List Nat)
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

insertNat : Nat -> List Nat -> List Nat
insertNat x [] = [x]
insertNat x (y :: ys) = if x <= y then x :: y :: ys else y :: insertNat x ys

sortNats : List Nat -> List Nat
sortNats = foldr insertNat []

countOf : Nat -> List Nat -> Nat
countOf k = length . filter (== k)

||| The edge applying predicate k, if any.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
edgeOf : JoinRegion -> Nat -> Lookup Edge
edgeOf r k = findFirst (\e => elem k (edgePreds e.pred)) r.edges
=======
edgeOf : JoinRegion {r} ip fv n -> (PredRef r) -> Lookup (Edge {r} n)
edgeOf rg k = findFirst (\e => elem k (edgePreds e)) rg.edges
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
edgeOf : JoinRegion {r} ip fv n -> (PredRef r) -> Lookup (Edge {r} n)
edgeOf rg k = findFirst (\e => elem k (edgePreds e)) rg.edges
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
edgeOf : JoinRegion {r} ip fv n -> (PredRef r) -> Lookup (Edge {r} n)
edgeOf rg k = findFirst (\e => elem k (edgePreds e)) rg.edges
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
edgeOf : JoinRegion {r} ip fv n -> (PredRef r) -> Lookup (Edge {r} n)
edgeOf rg k = findFirst (\e => elem k (edgePreds e)) rg.edges
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether a join of shape `sh` with outer relations `so` and inner `si` may apply edge e: an inner edge where its
||| relations first meet; a semijoin or antijoin edge with its whole inner side on the join's inner side (on its outer
||| side when made unique there) and its outer relations on the other.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
appliesHere : Edge -> JoinShape -> RelSet -> RelSet -> Bool
=======
appliesHere : Edge {r} n -> JoinShape -> RelSet n -> RelSet n -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
appliesHere : Edge {r} n -> JoinShape -> RelSet n -> RelSet n -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
appliesHere : Edge {r} n -> JoinShape -> RelSet n -> RelSet n -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
appliesHere : Edge {r} n -> JoinShape -> RelSet n -> RelSet n -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
appliesHere e sh so si =
  let es = union e.left e.right
      s = union so si
   in case e.kind of
        JoinInner => andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))
        JoinSemi => case sh of
          ShapeSemi => andB (e.right == si) (subsetOf e.left so)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          ShapeSemiUniqueInner => andB e.keysOnly (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB e.keysOnly (andB (e.right == so) (subsetOf e.left si))
=======
          ShapeSemiUniqueInner => andB (hasEquiKeys e) (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB (hasEquiKeys e) (andB (e.right == so) (subsetOf e.left si))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
          ShapeSemiUniqueInner => andB (hasEquiKeys e) (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB (hasEquiKeys e) (andB (e.right == so) (subsetOf e.left si))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          ShapeSemiUniqueInner => andB (hasEquiKeys e) (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB (hasEquiKeys e) (andB (e.right == so) (subsetOf e.left si))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          ShapeSemiUniqueInner => andB (hasEquiKeys e) (andB (e.right == si) (subsetOf e.left so))
          ShapeSemiUniqueOuter => andB (hasEquiKeys e) (andB (e.right == so) (subsetOf e.left si))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          _ => False
        JoinAnti => case sh of
          ShapeAnti => andB (e.right == si) (subsetOf e.left so)
          _ => False

||| The edges with one side on each side of a join.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
edgesAcross : JoinRegion -> RelSet -> RelSet -> List Edge
edgesAcross r so si =
  filter (\e => andB (not (isNone e.left)) (andB (not (isNone e.right))
                   (orB (andB (subsetOf e.left so) (subsetOf e.right si))
                        (andB (subsetOf e.left si) (subsetOf e.right so))))) r.edges

||| Whether a plan may be a plain merge join's inner side: a scan whose path supports mark and restore.
export
restorableInner : JoinRegion -> JoinPlan -> Bool
restorableInner r (Scan rel k) = case accessOf r rel k of
  Found a => restorable a
  Missing => False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
edgesAcross : JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> List (Edge {r} n)
edgesAcross rg so si =
  filter (\e => orB (andB (subsetOf e.left so) (subsetOf e.right si))
                    (andB (subsetOf e.left si) (subsetOf e.right so))) rg.edges

||| Whether a plan may be a plain merge join's inner side: a scan whose path supports mark and restore.
export
restorableInner : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Bool
restorableInner rg (Scan rel k) = restorable (accessOf rg rel k).access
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
restorableInner _ (Join _ _ _ _ _) = False

||| The relations whose columns a plan's probes read.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
needsOf : JoinRegion -> JoinPlan -> RelSet
needsOf r (Scan rel k) = case accessOf r rel k of
  Found a => a.needs
  Missing => noRels
needsOf r (Join _ _ _ x y) = union (needsOf r x) (needsOf r y)

||| The relations of a plan whose rows it outputs: all but the semijoin and antijoin inner sides it filters by.
export
outputRels : JoinPlan -> RelSet
outputRels (Scan r _) = single r
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
needsOf : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> RelSet n
needsOf rg (Scan rel k) = (accessOf rg rel k).access.needs
needsOf rg (Join _ _ _ x y) = union (needsOf rg x) (needsOf rg y)

||| The relations of a plan whose rows it outputs: all but the semijoin and antijoin inner sides it filters by.
export
outputRels : {0 rg : JoinRegion {r} ip fv n} -> JoinPlan {r} rg -> RelSet n
outputRels (Scan rel _) = single rel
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
outputRels (Join _ ShapeInner _ o i) = union (outputRels o) (outputRels i)
outputRels (Join _ ShapeSemiUniqueOuter _ _ i) = outputRels i
outputRels (Join _ _ _ o _) = outputRels o

||| The order a valid join plan delivers: its outer-most scan's access order, kept through nested loops and merge
||| joins (both preserve their outer side's order), lost at a hash join and above an outer side made unique.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
deliveredOrder : JoinRegion -> JoinPlan -> List SortKey
deliveredOrder r (Scan rel k) = case accessOf r rel k of
  Found a => a.order
  Missing => []
deliveredOrder r (Join m sh _ o _) =
  case (m, sh) of
    (HashJoin, _) => []
    (_, ShapeSemiUniqueOuter) => []
    _ => deliveredOrder r o

||| Whether both sides of a merge join deliver the order of an edge's keys (outer side by its columns, inner by its),
||| so PostgreSQL sorts neither (a sort would change the outer side's delivered order).
inKeyOrderOf : JoinRegion -> JoinPlan -> JoinPlan -> RelSet -> Edge -> Bool
inKeyOrderOf r o i so e =
  let ks = if subsetOf e.left so then e.keys else map (\kv => (snd kv, fst kv)) e.keys
   in andB (isOrderPrefix (map (\c => MkSortKey c SortAsc) (map fst ks)) (deliveredOrder r o))
           (isOrderPrefix (map (\c => MkSortKey c SortAsc) (map snd ks)) (deliveredOrder r i))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| The viability of a method, the one test the enumeration generates by and the validator checks by: no made-unique
||| inner side is probed (PostgreSQL never parameterizes one); a probed inner side only below a plain or memoizing
||| nested loop (Memoize only with a hashable key and every parameter of the inner side, the relations its probes read
||| outside itself, from the outer side's output); a hash join only
||| with a hashable equi-join key; a merge join only with a mergeable one whose order both sides deliver; a plain merge
||| join only over a restorable inner scan.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
methodViable : JoinRegion -> JoinMethod -> JoinShape -> JoinPlan -> JoinPlan -> Bool
methodViable r m sh o i =
  let params = without (needsOf r i) (relsOf i)
      probed = not (disjoint params (relsOf o))
      across = edgesAcross r (relsOf o) (relsOf i)
      hashOk = any (\e => andB e.hashable (not (isNil e.keys))) across
      mergeOk = any (\e => andB e.mergeable (not (isNil e.keys))) across
      ordered = any (inKeyOrderOf r o i (relsOf o)) (filter (\e => andB e.mergeable (not (isNil e.keys))) across)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
methodViable : (rg : JoinRegion {r} ip fv n) -> JoinMethod -> JoinShape -> JoinPlan {r} rg -> JoinPlan {r} rg -> Bool
methodViable rg m sh o i =
  let params = without (needsOf rg i) (relsOf i)
      probed = not (disjoint params (relsOf o))
      across = edgesAcross rg (relsOf o) (relsOf i)
      hashOk = any hasEquiKeys across
      mergeOk = hashOk
      ordered = any (\e => case e.equi of
                            HasEquiKeys ks => inKeyOrderOf rg o i (relsOf o) e ks
                            NoEquiKeys => False) across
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
   in if andB (sh == ShapeSemiUniqueInner) probed then False else case m of
        NestedLoopPlain => True
        NestedLoopMemoize => andB probed (andB hashOk (subsetOf params (outputRels o)))
        NestedLoopMaterialize => not probed
        HashJoin => andB (not probed) hashOk
        MergeJoinMaterialize => andB (not probed) (andB mergeOk ordered)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        MergeJoinPlain => andB (not probed) (andB mergeOk (andB ordered (restorableInner r i)))
=======
        MergeJoinPlain => andB (not probed) (andB mergeOk (andB ordered (restorableInner rg i)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        MergeJoinPlain => andB (not probed) (andB mergeOk (andB ordered (restorableInner rg i)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        MergeJoinPlain => andB (not probed) (andB mergeOk (andB ordered (restorableInner rg i)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        MergeJoinPlain => andB (not probed) (andB mergeOk (andB ordered (restorableInner rg i)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A join's shape is one its edges admit: a semijoin or antijoin shape only where such an edge applies, an inner
||| shape only where none does.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
shapeAdmitted : JoinRegion -> JoinShape -> RelSet -> RelSet -> Bool
shapeAdmitted r sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross r so si)
=======
shapeAdmitted : JoinRegion {r} ip fv n -> JoinShape -> RelSet n -> RelSet n -> Bool
shapeAdmitted rg sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross rg so si)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
shapeAdmitted : JoinRegion {r} ip fv n -> JoinShape -> RelSet n -> RelSet n -> Bool
shapeAdmitted rg sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross rg so si)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
shapeAdmitted : JoinRegion {r} ip fv n -> JoinShape -> RelSet n -> RelSet n -> Bool
shapeAdmitted rg sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross rg so si)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
shapeAdmitted : JoinRegion {r} ip fv n -> JoinShape -> RelSet n -> RelSet n -> Bool
shapeAdmitted rg sh so si =
  let special = filter (\e => not (e.kind == JoinInner)) (edgesAcross rg so si)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in case sh of
        ShapeInner => isNil special
        _ => any (\e => appliesHere e sh so si) special

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Every mismatch of a join plan, `avail` holding the relations whose columns a parameterized probe below may read (the
||| outer sides of the nested loops above it), with every predicate application collected for the count check.
mismatchesBelow : JoinRegion -> RelSet -> JoinPlan -> (List Mismatch, List Nat)
mismatchesBelow r avail (Scan rel k) =
  case indexList rel r.rels of
    Missing => ([AccessMissing rel k], [])
    Found rr => case indexList k (neToList rr.accesses) of
      Missing => ([AccessMissing rel k], [])
      Found a =>
        ( (if methodFits rr.source a.method then [] else [AccessWrongForSource rel])
          ++ (if subsetOf a.needs avail then [] else [ProbeUnbound rel])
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
||| a planned access its source admits; every edge and local predicate is applied exactly once, where it may be (so
||| no semijoin is lost to an inner join's duplicates); every method is viable; every probe runs below the nested
||| loop whose outer side binds it.
export
planMismatches : JoinRegion -> JoinPlan -> List Mismatch
planMismatches r p =
  let n = regionWidth r
      expected = natsBelow n
      found = sortNats (preorderRels p)
      leaves = if found == expected then [] else [LeavesDiffer expected found]
      (below, applied) = mismatchesBelow r noRels p
      strays = map (\l => LocalOutOfRegion l.pred) (filter (\l => not (l.rel < n)) r.locals)
      ordinals = concatMap (\e => edgePreds e.pred) r.edges ++ map (.pred) r.locals
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  let a = (accessOf rg rel k).access in
    ( (if subsetOf a.needs avail then [] else [ProbeUnbound (finToNat rel)])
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
      counts = concatMap (\k => case countOf k applied of
                                   Z => [PredicateLost k]
                                   S Z => []
                                   _ => [PredicateTwice k]) ordinals
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
   in leaves ++ below ++ strays ++ counts
=======
   in leaves ++ below ++ counts
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
   in leaves ++ below ++ counts
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
   in leaves ++ below ++ counts
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
   in leaves ++ below ++ counts
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A join plan is a valid lowering of its region: decided by `planMismatches`, held at quantity 0 by the plans that
||| are printed.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ValidLowering : JoinRegion -> JoinPlan -> Type
ValidLowering r p = isNil (planMismatches r p) = True

||| One region's chosen plan: the plan, valid for its region at quantity 0, what runs above it, its worst-case rows,
||| the order it delivers and its cost.
public export
record RegionPlan where
  constructor MkRegionPlan
  region : JoinRegion
  plan : JoinPlan
  0 valid : ValidLowering region plan
  sort : TopSort
  rows : CardBound
  ordering : List SortKey
  cost : PlanCost

||| A fence's chosen plan beside its fence.
public export
record FencePlan where
  constructor MkFencePlan
  fence : Fence
  chosen : RegionPlan

||| One planned problem with output heading h: its top region's plan, its SQL, and its fences' plans.
public export
record ProblemPlan (h : Heading) where
  constructor MkProblemPlan
  top : RegionPlan
  0 heads : top.region.output = h
  sql : RegionSql
  fences : List FencePlan

||| A statement's plan with output heading h: one problem, or the disjoint arms of a semijoin over a union (C-OPT's
||| split: `σ_p1 L; σ_¬p1∧p2 L; ...; σ_¬p.. (L ⋉ A); σ_¬p.. ((L ▷ A) ⋉ B); ...`, each left row in exactly one arm with
||| its multiplicity, so UNION ALL is exact for a bag), each arm printed `SELECT ... FROM (arm OFFSET 0) AS q_<name>`
||| and planned and advised under its own plan name, the union ordered by its output labels `order`. An EXISTS under OR would stay a SubPlan run per outer row
||| (pull_up_sublinks_qual_recurse recurses only through AND), so no plan ever prints one.
public export
data PlanNode : Heading -> Type where
  OneProblem : ProblemPlan h -> PlanNode h
  UnionAllArms : (arms : List1 (Bits32, ProblemPlan h)) -> (order : List (SqlIdent, SortDir)) -> (rowsKind : RowsKind)
              -> PlanNode h

||| Every problem of a plan, each with the plan name it is planned under: none for a single problem, its arm's for an
||| arm.
public export
data ArmName = NoArm | ArmNamed Bits32

export
problemsOf : PlanNode h -> List (ArmName, ProblemPlan h)
problemsOf (OneProblem p) = [(NoArm, p)]
problemsOf (UnionAllArms arms _ _) = map (\np => (ArmNamed (fst np), snd np)) (forget arms)

||| The rows kind of a statement: its problem's top region's, or the split semijoin's left side's (each arm keeps
||| each left row's multiplicity).
public export
topRowsKind : PlanNode h -> RowsKind
topRowsKind (OneProblem p) = p.top.region.rowsKind
topRowsKind (UnionAllArms _ _ rk) = rk

||| Whether a plan's rows are a set: by Analysis.Closure's proof that they are distinct, or a bag.
public export
data RowsDistinct : RowsKind -> Type where
  RowsAreDistinct : (0 p : DistinctProof) -> RowsDistinct SetRows
  RowsMayRepeat : RowsDistinct BagRows

||| The index seeks a plan makes, for the plan report: each its relation occurrence and index.
public export
record SeekRef where
  constructor MkSeekRef
  occurrence : Bits32
  index : QualIdent

||| A statement's plan entry: the plan, its worst-case rows, the order it delivers, its cost, its index seeks (each
||| scan's `AccessOk` proves it planned) and, at quantity 0, the proof its rows are a set where its region's are.
public export
record PlanEntry (h : Heading) where
  constructor MkPlanEntry
  node : PlanNode h
  bound : CardBound
  ordering : List SortKey
  cost : PlanCost
  seeks : List SeekRef
  0 distinct : RowsDistinct (topRowsKind node)

export
planBound : PlanEntry h -> CardBound
planBound e = e.bound

||| Every fence plan of a plan, across its arms.
export
fencesOf : PlanNode h -> List FencePlan
fencesOf n = concatMap (\ap => (snd ap).fences) (problemsOf n)

||| The index seeks of a region's join plan, by occurrence.
export
seeksOfPlan : JoinRegion -> JoinPlan -> List SeekRef
seeksOfPlan r (Scan rel k) =
  case (indexList rel r.rels, accessOf r rel k) of
    (Found rr, Found a) => case (rr.source, a.method) of
      (TableRel o _ _, IndexScan _ i _) => [MkSeekRef o i]
      _ => []
    _ => []
seeksOfPlan r (Join _ _ _ o i) = seeksOfPlan r o ++ seeksOfPlan r i
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  GroupCountItem : (label : SqlIdent) -> (0 isInt8 : attributeTy f = TyInt8) -> GroupItems {r} inner fs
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

||| A rule reading no relation: the one row of its select list's terms (parameters, literals and functions of them),
||| kept where its constant conjuncts hold and its constant probes find (or miss) their rows, up to its limit, printed
||| with no FROM. It is no join problem (a problem of no relation has no plan: no Scan of a Fin 0 exists), so none is
||| built of it: Plan.Rel's planRegionOf builds this where a region and its tests read no relation, a rule standing
||| alone, beside its existence tests or as a union's arm.
public export
record ConstRow {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkConstRow
  rowSql : RegionSql r
  rowConstants : List (ConstPred r)
  rowProbes : List (ConstProbe {r} ip 0)
  rowLimit : RowLimit r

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
  ||| exposes every column of its body, each by its occurrence and name, column n of its select list spelled by Name's
  ||| fence column n (two occurrences may share a column name).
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

  ||| One planned problem with output heading h: its top region's plan, its SQL, and its fences' plans.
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
    sql : (RegionSql r)
    fences : Tele (FencePlan {r} ip) fenceCount

  ||| One arm of a union, planned under its own plan name, with its rows as the union's kind asks of them (ArmFits): a
  ||| join problem, or a rule reading no relation, one row, which is a set (so it fits every kind).
  public export
  data ArmPlan : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (h : Heading r) -> (0 rk : ArmRows) -> Type where
    ProblemArm : (armName : PlanName) -> (pp : ProblemPlan {r} ip h) -> (0 fits : ArmFits rk pp.top.region.rowsKind) -> ArmPlan {r} ip h rk
    RowArm : (armName : PlanName) -> (row : ConstRow {r} ip) -> (0 fits : ArmFits rk SetRows) -> ArmPlan {r} ip h rk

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

  ||| A statement's plan entry: its plan, each problem holding the proof its own rows are a set where its region's are.
  ||| Its index seeks are its scans' own (each an element of `ip`).
  public export
  record PlanEntry {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
    constructor MkPlanEntry
    node : PlanNode {r} ip h

||| What a region reading a fence knows of it.
export
sigOf : Fence {r} ip fv -> FenceSig
sigOf f = MkFenceSig f.kind f.name f.exposes (case f.body of
  StatementBody (RowOf _) _ => ByOwnLabel
  _ => ByOrdinal)

||| A fence's output heading: its region's or its statement's.
export
fenceOutput : Fence {r} ip fv -> Heading r
fenceOutput f = case f.body of
  RegionBody region _ => region.output
  StatementBody {h} _ _ => h

||| A statement's join problems: its fences, a telescope (fence i reading only fences before it), and the top region,
||| reading any of them.
public export
record Problem {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkProblem
  {fenceCount : Nat}
  {width : Nat}
  top : JoinRegion {r} ip fenceCount width
  0 topFits : LeNat width Grizzle.Plan.Node.joinProblemCap
  fences : Tele (Fence {r} ip) fenceCount

||| One planned part of a statement: a join problem of some output heading (a grouped statement's inner problem has its
||| own heading, not the statement's), or a rule reading no relation.
public export
data PlanPart : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
  ProblemPart : {0 output : Heading r} -> ProblemPlan {r} ip output -> PlanPart {r} ip
  RowPart : ConstRow {r} ip -> PlanPart {r} ip

||| Every part of a plan, each with the plan name it is planned under: none for a single problem or row, its arm's for
||| an arm, a statement fence's for the parts of the statement it fences.
public export
data ArmName = NoArm | ArmNamed PlanName

mutual
  ||| Every part of a statement, in the order PostgreSQL plans them: each statement fence's first (a CTE is planned
  ||| before the query reading it), under the fence's plan name, then its own.
  export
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

  withFences : ArmName -> ProblemPlan {r} ip h -> List (ArmName, PlanPart {r} ip)
  withFences a (MkProblemPlan top heads distinct sql fences) =
    statementProblems fences ++ [(a, ProblemPart (MkProblemPlan top heads distinct sql fences))]

  statementProblems : Tele (FencePlan {r} ip) k -> List (ArmName, PlanPart {r} ip)
  statementProblems Lin = []
  statementProblems (fs :< MkFencePlan (MkFence _ nm (StatementBody _ (MkPlanEntry node)) _) _) =
    statementProblems fs ++ map (\(a, p) => (under nm a, p)) (problemsOf node)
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

||| The plan name an arm is planned under.
public export
armNameOf : ArmPlan {r} ip h rk -> PlanName
armNameOf (ProblemArm nm _ _) = nm
armNameOf (RowArm nm _ _) = nm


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
