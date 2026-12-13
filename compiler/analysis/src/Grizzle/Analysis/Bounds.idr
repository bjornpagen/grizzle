||| Worst-case cardinality bounds, from structure alone.
|||
||| A bound is symbolic: `factor * prod (max 1 (length a) | a <- arrays) * N ^ tables`, where N is the row count of the
||| largest table (at least 1) and `arrays` are array parameters whose lengths multiply. No statistic enters it: it holds
||| for every database the schema admits, so a plan chosen by it is the best one for every parameter value.
|||
||| `boundOf` bounds the join of any subset of a region's atoms, given the classes already bound, by the AGM bound
||| (Atserias, Grohe and Marx 2008) over the region's classes with each atom's edge expanded by the functional
||| dependencies its own row carries (the classes its row determines within the subset: its keys and applications).
||| Every edge's projection of the join has at most the atom's rows, so Shearer's lemma bounds the join by
||| prod |a| ^ x_a for any fractional edge cover x. The cover minimizing the exponent of N is found exactly: the linear
||| program's dual (a fractional vertex packing, max sum y_v subject to sum over each edge <= its weight) is solved by
||| the simplex method over exact rationals with Bland's rule, from the slack basis, which is feasible; the primal
||| cover is read off the final objective row. Tables weigh 1; constant relations, VALUES lists and arrays weigh 0 and
||| enter the factor or `arrays` when their cover weight is positive (n ^ x <= n for x <= 1, and a cover never needs
||| more than 1). An atom that can hold a row twice carries a private class only its edge covers, so its weight is 1:
||| the bound counts rows, duplicates included.
module Grizzle.Analysis.Bounds

import Data.List
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Closure
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Exact rationals

||| A rational in lowest terms, `den > 0`.
record Q where
  constructor MkQ
  qNum : Integer
  qDen : Integer

gcdInteger : Integer -> Integer -> Integer
gcdInteger a b = go (S (cast (abs b))) (abs a) (abs b)
  where
    -- Euclid's iterations are at most logarithmic in b; `fuel` (b + 1) is never reached.
    go : Nat -> Integer -> Integer -> Integer
    go Z x _ = x
    go (S k) x y = if y == 0 then x else go k y (x `mod` y)

mkQ : Integer -> Integer -> Q
mkQ n d =
  let g = gcdInteger n d
      g' = if g == 0 then 1 else g
      s = if d < 0 then -1 else 1
   in MkQ (s * (n `div` g')) (s * (d `div` g'))

qZero : Q
qZero = MkQ 0 1

qOne : Q
qOne = MkQ 1 1

qAdd : Q -> Q -> Q
qAdd (MkQ a b) (MkQ c d) = mkQ (a * d + c * b) (b * d)

qSub : Q -> Q -> Q
qSub (MkQ a b) (MkQ c d) = mkQ (a * d - c * b) (b * d)

qMul : Q -> Q -> Q
qMul (MkQ a b) (MkQ c d) = mkQ (a * c) (b * d)

qDiv : Q -> Q -> Q
qDiv (MkQ a b) (MkQ c d) = if c == 0 then qZero else mkQ (a * d) (b * c)

qCompare : Q -> Q -> Ordering
qCompare (MkQ a b) (MkQ c d) = compare (a * d) (c * b)

qPositive : Q -> Bool
qPositive (MkQ a _) = a > 0

qNegative : Q -> Bool
qNegative (MkQ a _) = a < 0

-- ---------------------------------------------------------------------------------------------------------------
-- Bounds

||| A non-negative rational exponent in lowest terms, `den >= 1`.
public export
record Exponent where
  constructor MkExponent
  num : Nat
  den : Nat

export
Eq Exponent where
  MkExponent a b == MkExponent c d = a == c && b == d

exponentOf : Q -> Exponent
exponentOf (MkQ n d) = if n <= 0 then MkExponent 0 1 else MkExponent (cast n) (cast d)

compareExponent : Exponent -> Exponent -> Ordering
compareExponent (MkExponent a b) (MkExponent c d) = compare (a * d) (c * b)

addExponent : Exponent -> Exponent -> Exponent
addExponent (MkExponent a b) (MkExponent c d) = exponentOf (mkQ (cast (a * d + c * b)) (cast (b * d)))

maxExponent : Exponent -> Exponent -> Exponent
maxExponent x y = case compareExponent x y of
                    LT => y
                    _ => x

||| A worst-case row count: `factor * prod (max 1 (length p) | p <- arrays) * N ^ tables`, N the largest table's rows
||| (at least 1) and `arrays` the array and relation parameters whose lengths multiply (each as often as it repeats).
public export
record CardBound where
  constructor MkCardBound
  factor : Nat
  arrays : List String
  tables : Exponent

||| A worst-case count of the rows one probe of an atom returns, given the classes bound before it.
public export
record DegBound where
  constructor MkDegBound
  perProbe : CardBound

||| The bound of exactly `n` rows at most, independent of every table and array.
export
atMost : Nat -> CardBound
atMost n = MkCardBound n [] (MkExponent 0 1)

||| Bounds ordered by their growth: the exponent of N, then the arrays (by count, then ordinals), then the factor.
export
compareBound : CardBound -> CardBound -> Ordering
compareBound (MkCardBound f1 a1 t1) (MkCardBound f2 a2 t2) =
  case compareExponent t1 t2 of
    EQ => case compare (length a1) (length a2) of
            EQ => case compare (sort a1) (sort a2) of
                    EQ => compare f1 f2
                    o => o
            o => o
    o => o

||| The bound of a product (a join of independent parts, or a nested loop): every part's factor, array and exponent.
export
boundProduct : CardBound -> CardBound -> CardBound
boundProduct (MkCardBound f1 a1 t1) (MkCardBound f2 a2 t2) = MkCardBound (f1 * f2) (a1 ++ a2) (addExponent t1 t2)

||| The bound of a concatenation: (c1 + c2) N^max over every array of either, each as often as either side repeats it
||| (each length counted at least 1).
export
boundSum : CardBound -> CardBound -> CardBound
boundSum (MkCardBound f1 a1 t1) (MkCardBound f2 a2 t2) =
  MkCardBound (f1 + f2) (concatMap (\(a, n) => replicate n a) (mapToList (unionMapWith max (counts a1) (counts a2))))
              (maxExponent t1 t2)
  where
    -- arrays are a multiset (a product repeats one): each array as often as either side repeats it
    counts : List String -> TotalMap String Nat
    counts = foldl (\m, a => insertWithMap (+) a 1 m) emptyMap

||| The tighter of two bounds on one relation, by `compareBound` (each is sound; the slower-growing one is kept).
export
boundMin : CardBound -> CardBound -> CardBound
boundMin x y = case compareBound x y of
                 GT => y
                 _ => x

||| The constant a bound reduces to, when it depends on no table and no array.
export
constantCap : CardBound -> Lookup Nat
constantCap b = if b.tables.num == 0 && isNil b.arrays then Found b.factor else Missing

||| A bound under LIMIT n.
export
boundLimit : Nat -> CardBound -> CardBound
boundLimit n b =
  if b.tables.num == 0 && isNil b.arrays && b.factor <= n then b else atMost n

||| A bound's value for a database whose largest table has `tableRows` rows and whose array parameters have the given
||| lengths: ceil (factor * prod lengths * N ^ (num / den)). The oracle checks it never falls below an evaluator's count.
export
evalBound : CardBound -> (tableRows : Nat) -> (arrayLength : String -> Nat) -> Nat
evalBound (MkCardBound f as (MkExponent p q)) tableRows arrayLength =
  let n = max 1 tableRows
      lens = foldl (\acc, a => acc * max 1 (arrayLength a)) 1 as
   in f * lens * ceilRoot (natPow n p) (max 1 q)
  where
    natPow : Nat -> Nat -> Nat
    natPow _ Z = 1
    natPow b (S e) = b * natPow b e

    -- The least m with m ^ q >= x, by bisection over [0, x]; each halving is one fuel, x + 1 of it is never reached.
    ceilRoot : Nat -> Nat -> Nat
    ceilRoot x q' = search (S x) 0 x
      where
        search : Nat -> Nat -> Nat -> Nat
        search Z _ hi = hi
        search (S k) lo hi =
          if lo >= hi then hi
            else let mid = divNatNZ (lo + hi) 2 ItIsSucc
                  in if natPow mid q' >= x then search k lo mid else search k (S mid) hi

-- ---------------------------------------------------------------------------------------------------------------
-- The linear program

||| A tableau: constraint rows (coefficients over the variables then the slacks, and the right-hand side), the basis
||| (the variable each row holds), and the objective row (reduced costs, and the objective's value).
record Tableau where
  constructor MkTableau
  rows : List (List Q, Q)
  basis : List Nat
  objective : List Q
  value : Q

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go i (x :: xs) = (i, x) :: go (S i) xs

entryAt : Nat -> List Q -> Q
entryAt i xs = lookupOr qZero (indexList i xs)

||| Bland's entering column: the first with a negative reduced cost.
entering : List Q -> Lookup Nat
entering obj = mapLookup fst (findFirst (\(_, c) => qNegative c) (indexed obj))

||| Bland's leaving row: the least ratio among rows with a positive entry in `col`, ties to the least basic variable.
leaving : Tableau -> Nat -> Lookup Nat
leaving t col = mapLookup fst (foldl better Missing (indexed (zip t.rows t.basis)))
  where
    better : Lookup (Nat, Q, Nat) -> (Nat, ((List Q, Q), Nat)) -> Lookup (Nat, Q, Nat)
    better acc (i, ((coeffs, rhs), b)) =
      let a = entryAt col coeffs
       in if not (qPositive a) then acc
            else let r = qDiv rhs a
                  in case acc of
                       Missing => Found (i, r, b)
                       Found (_, r', b') => case qCompare r r' of
                                              LT => Found (i, r, b)
                                              EQ => if b < b' then Found (i, r, b) else acc
                                              GT => acc

pivot : Tableau -> Nat -> Nat -> Tableau
pivot t r col =
  case indexList r t.rows of
    Missing => t
    Found (prow, prhs) =>
      let a = entryAt col prow
          nrow = map (\x => qDiv x a) prow
          nrhs = qDiv prhs a
          elim : (List Q, Q) -> (List Q, Q)
          elim (coeffs, rhs) = let k = entryAt col coeffs
                                in (zipWith (\x, y => qSub x (qMul k y)) coeffs nrow, qSub rhs (qMul k nrhs))
          rows' = map (\(i, row) => if i == r then (nrow, nrhs) else elim row) (indexed t.rows)
          k = entryAt col t.objective
          obj' = zipWith (\x, y => qSub x (qMul k y)) t.objective nrow
          val' = qSub t.value (qMul k nrhs)
          basis' = map (\(i, b) => if i == r then col else b) (indexed t.basis)
       in MkTableau rows' basis' obj' val'

data Solved : Type where
  Optimal : Tableau -> Solved
  NoOptimum : Solved

||| Runs the simplex method with Bland's rule, which never cycles: `fuel` (the number of bases, at most 2^(m+n)) is
||| never reached, and running out answers NoOptimum, which the caller meets with a sound integral cover.
simplex : Nat -> Tableau -> Solved
simplex Z _ = NoOptimum
simplex (S fuel) t =
  case entering t.objective of
    Missing => Optimal t
    Found col => case leaving t col of
                   Missing => NoOptimum
                   Found r => simplex fuel (pivot t r col)

-- ---------------------------------------------------------------------------------------------------------------
-- The bound of a sub-join

||| What an atom weighs in the cover: a table weighs 1 in the exponent; a constant relation and a parameter weigh 0
||| and enter the factor or the arrays; an atom of its own bound weighs that bound's exponent and enters its factor and
||| arrays (b ^ x <= factor * prod arrays * N ^ (exponent * x) for x <= 1).
data Weight : Type where
  TableWeight : Weight
  RowsWeight : Nat -> Weight
  ParamWeight : String -> Weight
  SizedWeight : CardBound -> Weight

||| The bounds of the atoms a region cannot size itself: a let binding's (by its environment position, innermost
||| first), its bound relation's bound; and a call's (by function and arguments' key), the row bound its declaration
||| states (Check refuses a call that declares none).
public export
record AtomSizes where
  constructor MkAtomSizes
  letRows : Nat -> CardBound
  callRows : String -> String -> CardBound

weightOf : AtomSizes -> AtomSize -> Weight
weightOf _ Unbounded = TableWeight
weightOf _ (Rows n) = RowsWeight n
weightOf _ (ParamRows p) = ParamWeight p
weightOf sizes (LetRows n) = SizedWeight (sizes.letRows n)
weightOf sizes (DeclaredRows fn k) = SizedWeight (sizes.callRows fn k)

costOf : Weight -> Q
costOf TableWeight = qOne
costOf (SizedWeight b) = mkQ (cast b.tables.num) (cast (max 1 b.tables.den))
costOf _ = qZero

||| A variable of the program: a class of the region, or an atom's private row class (for an atom with duplicates).
data Var : Type where
  ClassVar : ClassId -> Var
  RowVar : AtomId -> Var

compareVar : Var -> Var -> Ordering
compareVar (ClassVar a) (ClassVar b) = compare a b
compareVar (RowVar a) (RowVar b) = compare a b
compareVar (ClassVar _) (RowVar _) = LT
compareVar (RowVar _) (ClassVar _) = GT

Eq Var where
  x == y = compareVar x y == EQ

Ord Var where
  compare = compareVar

||| The integral cover of every atom: x_a = 1 each. Sound always; the fallback.
everyAtom : List (AtomId, Weight) -> CardBound
everyAtom ws = foldl (\b, (_, w) => boundProduct b (atomBound w)) (atMost 1) ws
  where
    atomBound : Weight -> CardBound
    atomBound TableWeight = MkCardBound 1 [] (MkExponent 1 1)
    atomBound (RowsWeight n) = atMost n
    atomBound (ParamWeight p) = MkCardBound 1 [p] (MkExponent 0 1)
    atomBound (SizedWeight b) = b

||| The bound read off a cover: N to the tables' weights, the factor and arrays of the weight-0 atoms it uses.
fromCover : List (AtomId, Weight) -> List Q -> Q -> CardBound
fromCover ws xs optimum =
  let used = filter (\((_, _), x) => qPositive x) (zip ws xs)
      fac = foldl (\acc, ((_, w), _) => case w of { RowsWeight n => acc * n; SizedWeight b => acc * b.factor; _ => acc }) 1 used
      arr = concatMap (\((_, w), _) => case w of { ParamWeight p => [p]; SizedWeight b => b.arrays; _ => [] }) used
   in MkCardBound fac arr (exponentOf optimum)

boundFrom : Seed -> AtomSizes -> RegionFacts -> (atoms : List AtomId) -> (given : ClassSet) -> CardBound
boundFrom seedMode sizes f atoms given =
  let known = determinedWithin seedMode f atoms (classSetToList given)
      sized = map (\a => (a, atomAt f a.atomIx)) atoms
   in if any (\(_, l) => case l of { Found atom => isEmptyRows atom.size; Missing => False }) sized
        then atMost 0
        else solve (map (\(a, l) => (a, l)) sized) known
  where
    isEmptyRows : AtomSize -> Bool
    isEmptyRows (Rows Z) = True
    isEmptyRows _ = False

    edgeOf : ClassSet -> AtomId -> RegionAtom -> List Var
    edgeOf known a atom =
      let own = determinedWithin seedMode f atoms (lookupOr [] (atomClasses f a.atomIx) ++ classSetToList given)
          cls = filter (\c => not (inClassSet c known)) (classSetToList own)
          row = case atom.distinctRows of
                  Duplicates => [RowVar a]
                  Distinct => []
       in map ClassVar cls ++ row

    solve : List (AtomId, Lookup RegionAtom) -> ClassSet -> CardBound
    solve sized known =
      let present = concatMap (\(a, l) => case l of { Found atom => [(a, atom)]; Missing => [] }) sized
          ws = map (\(a, atom) => (a, weightOf sizes atom.size)) present
          edges = map (\(a, atom) => edgeOf known a atom) present
          vars = mapKeys (mapFromList (map (\v => (v, ())) (concat edges)))
          nv = length vars
          m = length present
          slacks = map fst (indexed present)
          -- rows: one per atom: sum over its edge's variables of y_v, plus its slack, <= its weight
          row : (Nat, (List Var, (AtomId, Weight))) -> (List Q, Q)
          row (i, (edge, (_, w))) =
            ( map (\v => if elem v edge then qOne else qZero) vars
                ++ map (\j => if j == i then qOne else qZero) (slacks)
            , costOf w )
          t0 = MkTableau (map row (indexed (zip edges ws)))
                         (map (\i => nv + i) (slacks))
                         (map (const (MkQ (-1) 1)) vars ++ map (const qZero) (slacks))
                         qZero
       in if nv == 0
            then atMost 1
            else case simplex (power2 (nv + m)) t0 of
                   NoOptimum => everyAtom ws
                   Optimal t => fromCover ws (map (\i => entryAt (nv + i) t.objective) (slacks)) t.value
      where
        power2 : Nat -> Nat
        power2 Z = 1
        power2 (S k) = 2 * power2 k

||| The AGM bound of the join of `atoms` (positions in the region), given the classes `given` and the region's bound
||| classes (its constants, parameters, claims and outer columns).
export
boundOf : AtomSizes -> RegionFacts -> (atoms : List AtomId) -> (given : ClassSet) -> CardBound
boundOf = boundFrom WithBound

||| The rows one probe of atom `a` returns given the classes bound before it: 1 when they fix a key of `a`, its size
||| otherwise.
export
degreeOf : AtomSizes -> RegionFacts -> AtomId -> ClassSet -> DegBound
degreeOf sizes f a given = MkDegBound (boundOf sizes f [a] given)

||| The bound of a whole region, given its bound classes alone.
export
regionBound : AtomSizes -> RegionFacts -> CardBound
regionBound sizes f = boundOf sizes f (map MkAtomId (range (atomCount f))) (classSetFromList [])
  where
    range : Nat -> List Bits32
    range n = go n 0
      where
        go : Nat -> Bits32 -> List Bits32
        go Z _ = []
        go (S k) x = x :: go k (x + 1)

||| The rows one probe of atom `a` visits when only the columns `bound` are bound (an index seek's equality columns),
||| before any residual predicate: 1 when they hold a key of `a`, its size otherwise.
export
seekVisits : AtomSizes -> RegionFacts -> AtomId -> (bound : List Bits32) -> CardBound
seekVisits sizes f a bound =
  let cls = lookupOr [] (atomClasses f a.atomIx)
      picked : List ClassId
      picked = map snd (filter (\(i, _) => elem i bound) (zip (cols 0 cls) cls))
   in boundFrom GivenOnly sizes f [a] (classSetFromList picked)
  where
    cols : Bits32 -> List ClassId -> List Bits32
    cols _ [] = []
    cols i (_ :: rest) = i :: cols (i + 1) rest

-- ---------------------------------------------------------------------------------------------------------------
-- The bound of a term

limitCap : Limit cenv -> Lookup Nat
limitCap (LimitTo (ELit _ (LitInteger n))) = if n >= 0 then Found (cast n) else Found 0
limitCap _ = Missing

||| A term's bound, or none: a recursive rule can compute values no table holds, and a let whose bound relation has
||| none passes none on.
public export
data TermBound : Type where
  Bounded : CardBound -> TermBound
  NotBounded : TermBound

both : (CardBound -> CardBound -> CardBound) -> TermBound -> TermBound -> TermBound
both f (Bounded x) (Bounded y) = Bounded (f x y)
both _ _ _ = NotBounded

||| A relation binding enclosing a term: one bounded by a bound, or one no bound holds (a recursive rule's rows so far,
||| which can be values no table holds; a let whose bound relation has no bound).
public export
data Binding : Type where
  BoundedBy : CardBound -> Binding
  NoBound : Binding

-- The binding at an environment position (innermost first), when it is bounded.
letsIn : List Binding -> Nat -> Lookup CardBound
letsIn env n = case indexList n env of
  Found (BoundedBy b) => Found b
  _ => Missing

viewBound : (String -> String -> CardBound) -> List Binding -> RegionView -> TermBound
viewBound calls env v =
  if not (all letKnown v.viewAtoms) then NotBounded
    else case closeView v of
           Consistent f => Bounded (regionBound (MkAtomSizes (\n => lookupOr (atMost 0) (letsIn env n)) calls) f)
           Empty _ _ => Bounded (atMost 0)
           -- a view the closure refuses (never one Logical.Rel builds): each atom read in full
           BadSlot _ => Bounded (MkCardBound 1 [] (MkExponent (length v.viewAtoms) 1))
  where
    -- a let binding's atom reads an enclosing binding (Logical.Rel's positions always are)
    letKnown : ViewAtom -> Bool
    letKnown a = case a.identity of
                   OfLet n => isFound (letsIn env n)
                   _ => True

mutual
  boundIn : (String -> String -> CardBound) -> List Binding -> Rel renv cenv h -> TermBound
  boundIn calls env (Join _ atoms sel proj _ _) = viewBound calls env (regionView atoms sel proj)
  boundIn calls env (GroupBy _ r _ _) = both boundSum (boundIn calls env r) (Bounded (atMost 1))
  boundIn calls env (OrderLimit _ r _ lim _) = case (limitCap lim, boundIn calls env r) of
                                                 (Found n, Bounded b) => Bounded (boundLimit n b)
                                                 (Found n, NotBounded) => Bounded (atMost n)
                                                 (Missing, b) => b
  boundIn calls env (FacetUnion a b cs _) =
    foldl (both boundSum) (both boundSum (boundIn calls env a) (boundIn calls env b)) (boundsIn calls env cs)
  boundIn _ _ (Fix _ _ _) = NotBounded
  boundIn calls env (Let def body _) = case boundIn calls env def of
                                         Bounded b => boundIn calls (BoundedBy b :: env) body
                                         NotBounded => boundIn calls (NoBound :: env) body
  boundIn calls env (DJoin DSemi l _ _ _) = boundIn calls env l
  boundIn calls env (DJoin DAnti l _ _ _) = boundIn calls env l
  boundIn calls env (DJoin DOne l _ _ _) = boundIn calls env l
  boundIn calls env (DJoin DInner l r _ _) = both boundProduct (boundIn calls env l) (boundIn calls env r)

  boundsIn : (String -> String -> CardBound) -> List Binding -> List (Rel renv cenv h) -> List TermBound
  boundsIn _ _ [] = []
  boundsIn calls env (r :: rs) = boundIn calls env r :: boundsIn calls env rs

||| A worst-case bound on a term's rows under its enclosing relation bindings (`lets`, innermost first; reading a
||| binding no bound holds, or one past the list, leaves the term unbounded),
||| or none: a match region's AGM bound (each let binding's atom sized by
||| its bound relation's bound, each call's by `calls`, its declared row bound); a grouping's its input's plus one (a
||| grouping by no term is one row even over no input); an order's its input's, capped by a literal limit; a union's
||| the sum of its arms'; a let's its body's; a semijoin's, an antijoin's and a one-row dependent join's their left
||| side's; an inner dependent join's the product. A recursive rule has none: it can compute values no table holds.
export
relBound : (calls : String -> String -> CardBound) -> (lets : List Binding) -> Rel renv cenv h -> TermBound
relBound = boundIn

||| The binding a let's bound relation makes, from that relation's bound.
export
bindingOf : TermBound -> Binding
bindingOf (Bounded b) = BoundedBy b
bindingOf NotBounded = NoBound

||| Whether a term has a constant cap (a bound independent of every table and array): a dependent join stays correlated
||| only under one (Opt.Decorrelate).
public export
data CapDecision : Type where
  ProvedCap : (n : Nat) -> CapDecision
  NoCap : CapDecision

export
outerCap : (calls : String -> String -> CardBound) -> (lets : List Binding) -> Rel renv cenv h -> CapDecision
outerCap calls lets r = case relBound calls lets r of
  Bounded b => case constantCap b of
                 Found n => ProvedCap n
                 Missing => NoCap
  NotBounded => NoCap
