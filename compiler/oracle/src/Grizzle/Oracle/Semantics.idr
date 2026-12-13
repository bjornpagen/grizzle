||| The one semantics grizzle's logical IR is checked against (architecture section 3.4): finite ℕ-relations, Green,
||| Karvounarakis and Tannen's K-relations (PODS 2007) at K = ℕ, which are PostgreSQL's bags. A relation is its rows in
||| ascending order, each once, each with a positive multiplicity, so two relations are equal exactly when their entry
||| lists are equal: equality is structural, and the canonical form is the only form (the constructor is private and
||| every operation ends in it).
|||
||| Every operator here is stated as plainly as its definition in the literature, with no index, no hashing and no
||| early exit, because it is the specification the optimizer, the lowering and PostgreSQL 19 are compared with. Costs
||| are the naive ones and stated per operator; the oracle runs on generated corpora and small bounded domains, never on
||| the hot path.
module Grizzle.Oracle.Semantics

import Grizzle.Base.Prelude

%default total

------------------------------------------------------------------------------------------------------------------------
-- Multiplicities
------------------------------------------------------------------------------------------------------------------------

||| A positive multiplicity, held as its predecessor so that a zero multiplicity cannot be written: a row of
||| multiplicity zero is a row the relation does not hold, and the canonical form never lists it.
public export
record Multiplicity where
  constructor MkMultiplicity
  predecessor : Nat

||| The multiplicity as a number, at least 1.
public export
multiplicityNat : Multiplicity -> Nat
multiplicityNat m = S m.predecessor

||| Multiplicity 1: a row held once.
public export
once : Multiplicity
once = MkMultiplicity Z

||| The multiplicity of n + 1 copies.
public export
copies : Nat -> Multiplicity
copies n = MkMultiplicity n

||| Addition, the semiring's sum (bag union): (1 + a) + (1 + b) = 1 + (a + b + 1).
public export
multPlus : Multiplicity -> Multiplicity -> Multiplicity
multPlus a b = MkMultiplicity (S (a.predecessor + b.predecessor))

||| Multiplication, the semiring's product (join): (1 + a)(1 + b) = 1 + (a·b + a + b).
public export
multTimes : Multiplicity -> Multiplicity -> Multiplicity
multTimes a b = MkMultiplicity (a.predecessor * b.predecessor + a.predecessor + b.predecessor)

||| What is left of a after taking b (bag difference, PostgreSQL's EXCEPT ALL): a sum naming the two outcomes, since a
||| left-over of zero is no multiplicity at all.
public export
data Remainder : Type where
  Remains : Multiplicity -> Remainder
  Exhausted : Remainder

||| Truncated subtraction: (1 + a) - (1 + b) is 1 + (a - b - 1) when a > b, and nothing otherwise.
public export
multMonus : Multiplicity -> Multiplicity -> Remainder
multMonus a b =
  if b.predecessor < a.predecessor
    then Remains (MkMultiplicity (minus a.predecessor (S b.predecessor)))
    else Exhausted

||| The smaller of two multiplicities (bag intersection, PostgreSQL's INTERSECT ALL).
public export
multLeast : Multiplicity -> Multiplicity -> Multiplicity
multLeast a b = if a.predecessor <= b.predecessor then a else b

export
Eq Multiplicity where
  a == b = a.predecessor == b.predecessor

------------------------------------------------------------------------------------------------------------------------
-- List helpers (stated here so the module depends on Prelude's interfaces alone, with no name shared with Data.List)
------------------------------------------------------------------------------------------------------------------------

-- The elements a predicate holds of, in order.
keepIf : (e -> Bool) -> List e -> List e
keepIf _ [] = []
keepIf p (x :: xs) = if p x then x :: keepIf p xs else keepIf p xs

-- n copies of a value.
copiesOf : Nat -> e -> List e
copiesOf Z _ = []
copiesOf (S n) x = x :: copiesOf n x

-- The first n elements.
prefixOf : Nat -> List e -> List e
prefixOf Z _ = []
prefixOf _ [] = []
prefixOf (S n) (x :: xs) = x :: prefixOf n xs

------------------------------------------------------------------------------------------------------------------------
-- The canonical form
------------------------------------------------------------------------------------------------------------------------

||| One row of a relation and how many times the relation holds it.
public export
record Entry a where
  constructor MkEntry
  row : a
  multiplicity : Multiplicity

||| A finite ℕ-relation over rows of type `a` ordered by `Ord a`: its entries in strictly ascending row order. The
||| constructor is private to this module; every relation is built by `fromEntries` or by an operator below, each of
||| which returns the canonical form, so equal relations have equal entry lists.
export
record NRel a where
  constructor MkNRel
  entries : List (Entry a)

||| The entries of a relation, rows strictly ascending, multiplicities positive.
export
entriesOf : NRel a -> List (Entry a)
entriesOf r = r.entries

-- Merging two canonical entry lists, adding the multiplicities of a row both hold. The result is canonical when both
-- inputs are: it emits the smaller head each time, and a row both hold once.
mergeSum : Ord a => List (Entry a) -> List (Entry a) -> List (Entry a)
mergeSum [] ys = ys
mergeSum xs [] = xs
mergeSum (x :: xs) (y :: ys) =
  case compare x.row y.row of
    LT => x :: mergeSum xs (y :: ys)
    GT => y :: mergeSum (x :: xs) ys
    EQ => MkEntry x.row (multPlus x.multiplicity y.multiplicity) :: mergeSum xs ys

-- One pass of a bottom-up merge sort: neighbouring runs merged pairwise, so the number of runs halves (rounding up).
mergePairs : Ord a => List (List (Entry a)) -> List (List (Entry a))
mergePairs (r :: s :: rest) = mergeSum r s :: mergePairs rest
mergePairs runs = runs

-- Passes until one run is left. The run count halves each pass, so `length runs` passes are always enough; the
-- exhausted-budget arm merges the rest one run at a time, which gives the same canonical list, so the result never
-- depends on the budget.
mergeRuns : Ord a => (budget : Nat) -> List (List (Entry a)) -> List (Entry a)
mergeRuns _ [] = []
mergeRuns _ [r] = r
mergeRuns Z (r :: rest) = mergeSum r (mergeRuns Z rest)
mergeRuns (S k) runs = mergeRuns k (mergePairs runs)

singletonRun : Entry a -> List (Entry a)
singletonRun e = [e]

||| The relation holding each given row with the given multiplicity, multiplicities of a repeated row added, in
||| O(n log n) comparisons.
export
fromEntries : Ord a => List (Entry a) -> NRel a
fromEntries es = MkNRel (mergeRuns (length es) (map singletonRun es))

||| The relation holding each listed row once per occurrence (a bag read off a result set), in O(n log n).
export
fromRows : Ord a => List a -> NRel a
fromRows rows = fromEntries (map (\row => MkEntry row once) rows)

||| The empty relation.
export
emptyRel : NRel a
emptyRel = MkNRel []

||| The relation holding one row once.
export
singleton : a -> NRel a
singleton row = MkNRel [MkEntry row once]

||| The multiplicity of a row in a relation, 0 when it does not hold it: the relation as a function from rows to ℕ,
||| which is what a K-relation is. O(n).
export
mult : Ord a => NRel a -> a -> Nat
mult r row = go r.entries
  where
    go : List (Entry a) -> Nat
    go [] = Z
    go (e :: es) =
      case compare e.row row of
        LT => go es
        EQ => multiplicityNat e.multiplicity
        GT => Z

||| Every row with its multiplicity spelled out, in ascending row order: the result set PostgreSQL returns for the
||| relation under the canonical result order. O(Σ multiplicities).
export
expand : NRel a -> List a
expand r = concatMap spell r.entries
  where
    spell : Entry a -> List a
    spell e = copiesOf (multiplicityNat e.multiplicity) e.row

||| The rows the relation holds, each once, ascending: its support.
export
support : NRel a -> List a
support r = map (.row) r.entries

||| The number of rows counted with multiplicity: what `count(*)` returns over the relation.
export
cardinality : NRel a -> Nat
cardinality r = sum (map (\e => multiplicityNat e.multiplicity) r.entries)

||| Whether the relation holds no row.
export
isEmpty : NRel a -> Bool
isEmpty r = case r.entries of
  [] => True
  _ :: _ => False

eqEntries : Eq a => List (Entry a) -> List (Entry a) -> Bool
eqEntries [] [] = True
eqEntries (x :: xs) (y :: ys) =
  if x.row == y.row
    then (if x.multiplicity == y.multiplicity then eqEntries xs ys else False)
    else False
eqEntries _ _ = False

||| Equality of relations: equality of canonical forms, which is equality of `mult` at every row.
export
Eq a => Eq (NRel a) where
  r == s = eqEntries r.entries s.entries

------------------------------------------------------------------------------------------------------------------------
-- The operators of bag relational algebra
------------------------------------------------------------------------------------------------------------------------

||| Bag union (⊎, PostgreSQL's UNION ALL): multiplicities add. O(n + m).
export
union : Ord a => NRel a -> NRel a -> NRel a
union r s = MkNRel (mergeSum r.entries s.entries)

||| The bag union of many relations. O(N log k) for k relations of N entries in all.
export
unionAll : Ord a => List (NRel a) -> NRel a
unionAll rs = MkNRel (mergeRuns (length rs) (map (.entries) rs))

||| Bag difference (PostgreSQL's EXCEPT ALL): multiplicities subtract, truncated at zero. O(n + m).
export
difference : Ord a => NRel a -> NRel a -> NRel a
difference r s = MkNRel (go r.entries s.entries)
  where
    go : List (Entry a) -> List (Entry a) -> List (Entry a)
    go [] _ = []
    go xs [] = xs
    go (x :: xs) (y :: ys) =
      case compare x.row y.row of
        LT => x :: go xs (y :: ys)
        GT => go (x :: xs) ys
        EQ => case multMonus x.multiplicity y.multiplicity of
          Remains m => MkEntry x.row m :: go xs ys
          Exhausted => go xs ys

||| Bag intersection (PostgreSQL's INTERSECT ALL): the smaller multiplicity of a row both hold. O(n + m).
export
intersection : Ord a => NRel a -> NRel a -> NRel a
intersection r s = MkNRel (go r.entries s.entries)
  where
    go : List (Entry a) -> List (Entry a) -> List (Entry a)
    go [] _ = []
    go _ [] = []
    go (x :: xs) (y :: ys) =
      case compare x.row y.row of
        LT => go xs (y :: ys)
        GT => go (x :: xs) ys
        EQ => MkEntry x.row (multLeast x.multiplicity y.multiplicity) :: go xs ys

||| Duplicate elimination (δ, DISTINCT): every held row once. O(n); the order is kept, so the result is canonical.
export
distinct : NRel a -> NRel a
distinct r = MkNRel (map (\e => MkEntry e.row once) r.entries)

||| Selection (σ, WHERE): the rows the predicate holds of, multiplicities kept. O(n).
export
select : (a -> Bool) -> NRel a -> NRel a
select keep r = MkNRel (keepIf (\e => keep e.row) r.entries)

||| The image of a relation under a row map (bag projection π, the select list): every row mapped, the multiplicities
||| of rows that map to one row added (no duplicate elimination; that is `distinct`). O(n log n).
export
image : Ord b => (a -> b) -> NRel a -> NRel b
image f r = fromEntries (map (\e => MkEntry (f e.row) e.multiplicity) r.entries)

||| The θ-join of two relations (⋈, and × when every pair is kept): each pair of rows the combiner keeps gives the
||| combined row with the product of their multiplicities. O(n·m) combiner calls, O(k log k) for the k kept pairs.
export
thetaJoin : Ord c => (a -> b -> Lookup c) -> NRel a -> NRel b -> NRel c
thetaJoin combine r s = fromEntries (concatMap pairsOf r.entries)
  where
    pairWith : Entry a -> Entry b -> List (Entry c)
    pairWith x y = case combine x.row y.row of
      Found row => [MkEntry row (multTimes x.multiplicity y.multiplicity)]
      Missing => []

    pairsOf : Entry a -> List (Entry c)
    pairsOf x = concatMap (pairWith x) s.entries

||| The dependent join (the correlated join, LATERAL): each left row paired with every row the right side gives for
||| it, multiplicities multiplied. `inner` is evaluated once per held left row. O(Σ |inner l| log).
export
dependentJoin : Ord c => (a -> NRel b) -> (a -> b -> c) -> NRel a -> NRel c
dependentJoin inner combine r = fromEntries (concatMap pairsOf r.entries)
  where
    pairsOf : Entry a -> List (Entry c)
    pairsOf x =
      map (\y => MkEntry (combine x.row y.row) (multTimes x.multiplicity y.multiplicity)) (inner x.row).entries

-- Whether some entry's row is related to the row; plain recursion, so nothing is delayed.
relatedToAny : (a -> b -> Bool) -> a -> List (Entry b) -> Bool
relatedToAny _ _ [] = False
relatedToAny related x (y :: ys) = if related x y.row then True else relatedToAny related x ys

||| The semijoin (⋉, EXISTS): the left rows related to some right row, each with its own multiplicity, however many right
||| rows it is related to. O(n·m).
export
semijoin : (a -> b -> Bool) -> NRel a -> NRel b -> NRel a
semijoin related r s = MkNRel (keepIf (\x => relatedToAny related x.row s.entries) r.entries)

||| The antijoin (▷, NOT EXISTS): the left rows related to no right row, each with its own multiplicity. O(n·m).
export
antijoin : (a -> b -> Bool) -> NRel a -> NRel b -> NRel a
antijoin related r s = MkNRel (keepIf (\x => not (relatedToAny related x.row s.entries)) r.entries)

||| One group of an aggregation: its grouping key and the entries of the rows that have it, at least one (a group
||| is formed only by a row that has its key).
public export
record Group k a where
  constructor MkGroup
  groupKey : k
  members : NonEmpty (Entry a)

-- Grouping keyed entries that are sorted by key: neighbours with one key gathered, the key order kept.
gatherSorted : Eq k => List (k, Entry a) -> List (Group k a)
gatherSorted [] = []
gatherSorted ((key, e) :: rest) = joinGroup (gatherSorted rest)
  where
    joinGroup : List (Group k a) -> List (Group k a)
    joinGroup (MkGroup next es :: groups) =
      if key == next
        then MkGroup key (neCons e es) :: groups
        else MkGroup key (neSingleton e) :: MkGroup next es :: groups
    joinGroup [] = [MkGroup key (neSingleton e)]

-- A stable merge of key-sorted lists (the left list first among equal keys), so the members of a group stay in
-- ascending row order.
mergeByKey : Ord k => List (k, e) -> List (k, e) -> List (k, e)
mergeByKey [] ys = ys
mergeByKey xs [] = xs
mergeByKey ((kx, ex) :: xs) ((ky, ey) :: ys) =
  case compare kx ky of
    GT => (ky, ey) :: mergeByKey ((kx, ex) :: xs) ys
    _ => (kx, ex) :: mergeByKey xs ((ky, ey) :: ys)

mergeKeyPairs : Ord k => List (List (k, e)) -> List (List (k, e))
mergeKeyPairs (r :: s :: rest) = mergeByKey r s :: mergeKeyPairs rest
mergeKeyPairs runs = runs

mergeKeyRuns : Ord k => (budget : Nat) -> List (List (k, e)) -> List (k, e)
mergeKeyRuns _ [] = []
mergeKeyRuns _ [r] = r
mergeKeyRuns Z (r :: rest) = mergeByKey r (mergeKeyRuns Z rest)
mergeKeyRuns (S n) runs = mergeKeyRuns n (mergeKeyPairs runs)

singletonKeyRun : (k, e) -> List (k, e)
singletonKeyRun p = [p]

||| The groups of an aggregation (γ, GROUP BY): the held rows partitioned by their key, groups in ascending key order,
||| each group's members in ascending row order with their multiplicities. Only keys some row has form a group, as in
||| PostgreSQL's GROUP BY, so an empty relation has no group. An aggregation with no grouping columns is one row
||| even over no input (`count(*)` is 0); the denotation of the IR states that case, not this partition. O(n log n).
export
groupBy : Ord k => (a -> k) -> NRel a -> List (Group k a)
groupBy key r =
  let keyed = map (\e => (key e.row, e)) r.entries in
  gatherSorted (mergeKeyRuns (length keyed) (map singletonKeyRun keyed))

------------------------------------------------------------------------------------------------------------------------
-- Order and limit
------------------------------------------------------------------------------------------------------------------------

-- A stable merge of rows by a comparison: among rows the comparison ties, the left list first.
mergeOrdered : (a -> a -> Ordering) -> List a -> List a -> List a
mergeOrdered _ [] ys = ys
mergeOrdered _ xs [] = xs
mergeOrdered cmp (x :: xs) (y :: ys) =
  case cmp x y of
    GT => y :: mergeOrdered cmp (x :: xs) ys
    _ => x :: mergeOrdered cmp xs (y :: ys)

mergeOrderedPairs : (a -> a -> Ordering) -> List (List a) -> List (List a)
mergeOrderedPairs cmp (r :: s :: rest) = mergeOrdered cmp r s :: mergeOrderedPairs cmp rest
mergeOrderedPairs _ runs = runs

mergeOrderedRuns : (a -> a -> Ordering) -> (budget : Nat) -> List (List a) -> List a
mergeOrderedRuns _ _ [] = []
mergeOrderedRuns _ _ [r] = r
mergeOrderedRuns cmp Z (r :: rest) = mergeOrdered cmp r (mergeOrderedRuns cmp Z rest)
mergeOrderedRuns cmp (S n) runs = mergeOrderedRuns cmp n (mergeOrderedPairs cmp runs)

singletonList : a -> List a
singletonList x = [x]

||| The rows of a relation, multiplicities spelled out, in the order `cmp` gives (ORDER BY), rows `cmp` ties left in
||| ascending row order. A query's order is total on its result (`TotalOrder`), so ties occur only between copies of
||| one row, and the sequence is the one PostgreSQL returns. O(N log N) for N rows with multiplicity.
export
ordered : (a -> a -> Ordering) -> NRel a -> List a
ordered cmp r = let rows = expand r in mergeOrderedRuns cmp (length rows) (map singletonList rows)

||| The first n rows of the ordered sequence (ORDER BY ... LIMIT n).
export
limit : Nat -> List a -> List a
limit = prefixOf

------------------------------------------------------------------------------------------------------------------------
-- The least fixpoint (μ, WITH RECURSIVE ... UNION)
------------------------------------------------------------------------------------------------------------------------

||| The outcome of iterating a recursive rule: its least fixpoint, or the iteration budget spent before the iterates
||| stopped growing (a recursion whose fixpoint is infinite, or a budget too small for the data), which the evaluator
||| reports rather than guesses.
public export
data Fixpoint a : Type where
  Reached : NRel a -> Fixpoint a
  BudgetSpent : (lastIterate : NRel a) -> Fixpoint a

||| The least fixpoint of X = δ(base ⊎ recur X) by naive iteration from the empty relation: the set semantics of a
||| recursive rule (grizzle's recursion is a union, PostgreSQL's WITH RECURSIVE ... UNION). For a monotone `recur` the
||| iterates ascend, and they are equal to PostgreSQL's working-table (semi-naive) iterates' running union for the
||| linear recursion PostgreSQL admits. That agreement needs `recur` strict (`recur` of the empty relation is empty),
||| which a recursive rule whose self atom is joined (never negated, aggregated or outer-joined) is: PostgreSQL stops
||| when its working table is empty, so a base of no rows gives no rows in both. Each iterate is compared with the one before; equal iterates are the fixpoint.
||| At most `budget` applications of `recur`.
export
leastFixpoint : Ord a => (budget : Nat) -> (base : NRel a) -> (recur : NRel a -> NRel a) -> Fixpoint a
leastFixpoint budget base recur = go budget emptyRel
  where
    go : Nat -> NRel a -> Fixpoint a
    go Z current = BudgetSpent current
    go (S k) current =
      let next = distinct (union base (recur current)) in
      if next == current then Reached current else go k next
