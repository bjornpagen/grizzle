||| Worst-case cardinality bounds, from structure alone, each either proved, estimated or unknown.
|||
||| A bound is symbolic: `factor * prod (max 1 (length a) | a <- arrays) * N ^ tables`, where N is the row count of the
||| largest stored table (at least 1) and `arrays` are array and relation parameters whose lengths multiply. A `Size`
||| says what the bound is:
|||
||| - `Proved`: a `Certified` bound holds for every database the schema admits and every parameter value. Only this
|||   module mints one, from facts the checked schema enforces (a table's rows, a key's unique index, a literal's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
|||   rows, a parameter's length, a literal LIMIT, a call's row bound that the emitted SQL checks as the call runs),
|||   each named in its basis.
=======
|||   rows, a parameter's length, a literal LIMIT, a call's row bound that the emitted SQL checks as the call runs).
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
|||   rows, a parameter's length, a literal LIMIT, a call's row bound that the emitted SQL checks as the call runs).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
|||   rows, a parameter's length, a literal LIMIT, a call's row bound that the emitted SQL checks as the call runs).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
|||   rows, a parameter's length, a literal LIMIT, a call's row bound that the emitted SQL checks as the call runs).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| - `Estimated`: a ranking input that rests on something nothing enforces (a call's declared but unchecked row
|||   bound, a VALUES list whose row count the view does not carry, a let whose bound relation has no bound), each
|||   named. It never becomes a proof.
||| - `Unknown`: no bound, and why.
|||
||| A region's bound is the AGM bound (Atserias, Grohe and Marx 2008, Shearer's lemma) over its classes, each atom's
||| edge expanded by the functional dependencies within the joined atoms (Gottlob, Lee, Valiant and Valiant 2012):
||| every tuple's values on an atom's closure are a function of its values on the atom's own classes, so the join's
||| projection onto the closure has at most the atom's rows, and for any fractional edge cover x,
||| |join| <= prod_a |a| ^ x_a. Bags: an atom that can hold a row twice carries a private row variable only its own
||| edge covers, so its weight is 1 and the bound counts its duplicates; a keyed atom's row is a function of its classes.
|||
||| The cover is a CERTIFICATE: the simplex below proposes one (the dual packing solved over exact rationals with
||| Bland's rule), and `checkCover`, a single pass in exact arithmetic, accepts it (every weight in [0, 1], every
||| variable covered) and computes the bound from the weights themselves. The simplex is outside the trusted base: a
||| wrong proposal is refused and the integral cover (every weight 1), checked the same way, stands in. For x <= 1,
||| b ^ x <= factor * prod arrays * N ^ (e x) when b <= factor * prod arrays * N ^ e (factor and lengths counted at
||| least 1, or factor 0 and the join empty).
module Grizzle.Analysis.Bounds

import Data.List
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Logical.Expr
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Logical.Expr
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Logical.Expr
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Expr
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Exact rationals (this module's own; every one has a positive denominator)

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

-- n / d in lowest terms; every caller passes d > 0 (a product of positive denominators, or a checked divisor).
normQ : Integer -> Integer -> Q
normQ n d =
  let g = gcdInteger n d
      g' = if g == 0 then 1 else g
   in MkQ (n `div` g') (d `div` g')

qZero : Q
qZero = MkQ 0 1

qOne : Q
qOne = MkQ 1 1

qInt : Integer -> Q
qInt n = MkQ n 1

qAdd : Q -> Q -> Q
qAdd (MkQ a b) (MkQ c d) = normQ (a * d + c * b) (b * d)

qSub : Q -> Q -> Q
qSub (MkQ a b) (MkQ c d) = normQ (a * d - c * b) (b * d)

qMul : Q -> Q -> Q
qMul (MkQ a b) (MkQ c d) = normQ (a * c) (b * d)

-- x / y for y positive (the simplex's pivots and ratios divide only by positive entries).
qDivPositive : Q -> Q -> Lookup Q
qDivPositive (MkQ a b) (MkQ c d) = if c > 0 then Found (normQ (a * d) (b * c)) else Missing

qCompare : Q -> Q -> Ordering
qCompare (MkQ a b) (MkQ c d) = compare (a * d) (c * b)

qPositive : Q -> Bool
qPositive (MkQ a _) = a > 0

qNegative : Q -> Bool
qNegative (MkQ a _) = a < 0

-- ---------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Bound values
=======
-- (Bound r) values
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- (Bound r) values
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- (Bound r) values
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- (Bound r) values
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A non-negative rational exponent `num / den`, `den` positive.
public export
record Exponent where
  constructor MkExponent
  num : Nat
  den : Nat
  0 denPositive : IsSucc den

||| The exponent 0.
export
exponentZero : Exponent
exponentZero = MkExponent 0 1 ItIsSucc

||| The exponent 1.
export
exponentOne : Exponent
exponentOne = MkExponent 1 1 ItIsSucc

||| The exponent n.
export
exponentNat : Nat -> Exponent
exponentNat n = MkExponent n 1 ItIsSucc

-- A non-negative rational as an exponent (a negative one, which no caller forms, is not an exponent: 0).
exponentOf : Q -> Exponent
exponentOf (MkQ n d) =
  if n <= 0 then exponentZero
    else case cast {to = Nat} d of
           Z => exponentZero
           S k => MkExponent (cast n) (S k) ItIsSucc

exponentQ : Exponent -> Q
exponentQ (MkExponent n d _) = normQ (cast n) (cast d)

export
Eq Exponent where
  MkExponent a b _ == MkExponent c d _ = a * d == c * b

compareExponent : Exponent -> Exponent -> Ordering
compareExponent (MkExponent a b _) (MkExponent c d _) = compare (a * d) (c * b)

addExponent : Exponent -> Exponent -> Exponent
addExponent x y = exponentOf (qAdd (exponentQ x) (exponentQ y))

maxExponent : Exponent -> Exponent -> Exponent
maxExponent x y = case compareExponent x y of
                    LT => y
                    _ => x

||| A worst-case row count's value: `factor * prod (max 1 (length p) | p <- arrays) * N ^ tables`, N the largest
||| stored table's rows (at least 1) and `arrays` the array and relation parameters whose lengths multiply (each as
||| often as it repeats). A value claims nothing by itself: a `Certified` bound or an estimate says what it is.
public export
record CardBound where
  constructor MkCardBound
  factor : Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  arrays : List String
=======
  arrays : List RowsSource
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  arrays : List RowsSource
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  arrays : List RowsSource
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  arrays : List RowsSource
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  tables : Exponent

||| The value of exactly `n` rows at most, independent of every table and array.
export
atMost : Nat -> CardBound
atMost n = MkCardBound n [] exponentZero

-- A value whose factor is 0 is the empty relation's, whatever its arrays and exponent.
normalBound : CardBound -> CardBound
normalBound b = if b.factor == 0 then atMost 0 else b

||| Values ordered by their growth: the exponent of N, then the arrays (by count, then names), then the factor.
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

||| The value of a product (a join of independent parts, or a nested loop).
export
boundProduct : CardBound -> CardBound -> CardBound
boundProduct (MkCardBound f1 a1 t1) (MkCardBound f2 a2 t2) =
  normalBound (MkCardBound (f1 * f2) (a1 ++ a2) (addExponent t1 t2))

||| The value of a concatenation: (c1 + c2) N^max over every array of either, each as often as either side repeats it
||| (c N^e <= c N^max, and each length counts at least 1).
export
boundSum : CardBound -> CardBound -> CardBound
boundSum x y =
  if x.factor == 0 then y else if y.factor == 0 then x
    else MkCardBound (x.factor + y.factor)
                     (concatMap (\(a, n) => replicate n a) (mapToList (unionCounts (counts x.arrays) (counts y.arrays))))
                     (maxExponent x.tables y.tables)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    counts : List String -> TotalMap String Nat
    counts = foldl (\m, a => insertWithMap (+) a 1 m) emptyMap

    unionCounts : TotalMap String Nat -> TotalMap String Nat -> TotalMap String Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    counts : List RowsSource -> TotalMap RowsSource Nat
    counts = foldl (\m, a => insertWithMap (+) a 1 m) emptyMap

    unionCounts : TotalMap RowsSource Nat -> TotalMap RowsSource Nat -> TotalMap RowsSource Nat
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
    unionCounts m n = foldl (\acc, (a, k) => insertWithMap max a k acc) m (mapToList n)

||| The tighter of two values on one relation, by `compareBound`.
export
boundMin : CardBound -> CardBound -> CardBound
boundMin x y = case compareBound x y of
                 GT => y
                 _ => x

||| The constant a value reduces to, when it depends on no table and no array.
export
constantCap : CardBound -> Lookup Nat
constantCap b = if b.tables.num == 0 && isNil b.arrays then Found b.factor else Missing

||| A value's number for a database whose largest stored table has `tableRows` rows and whose array and relation
||| parameters have the given lengths: factor * prod (max 1 length) * ceil (N ^ (num / den)), N = max 1 tableRows. It is
||| at least the value's real number (the root is rounded up), which the exhaustive bound tests compare with a count.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
evalBound : CardBound -> (tableRows : Nat) -> (arrayLength : String -> Nat) -> Nat
=======
evalBound : CardBound -> (tableRows : Nat) -> (arrayLength : RowsSource -> Nat) -> Nat
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
evalBound : CardBound -> (tableRows : Nat) -> (arrayLength : RowsSource -> Nat) -> Nat
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
evalBound : CardBound -> (tableRows : Nat) -> (arrayLength : RowsSource -> Nat) -> Nat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
evalBound : CardBound -> (tableRows : Nat) -> (arrayLength : RowsSource -> Nat) -> Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
evalBound (MkCardBound f as (MkExponent p q _)) tableRows arrayLength =
  let n = max 1 tableRows
      lens = foldl (\acc, a => acc * max 1 (arrayLength a)) 1 as
   in f * lens * ceilRoot (natPow n p) q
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            else let mid = divNatNZ (lo + hi) 2 ItIsSucc
=======
            else let mid = the Nat (cast ((the Integer (cast (lo + hi))) `div` 2))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
            else let mid = the Nat (cast ((the Integer (cast (lo + hi))) `div` 2))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            else let mid = the Nat (cast ((the Integer (cast (lo + hi))) `div` 2))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            else let mid = the Nat (cast ((the Integer (cast (lo + hi))) `div` 2))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                  in if natPow mid q' >= x then search k lo mid else search k (S mid) hi

-- ---------------------------------------------------------------------------------------------------------------
-- What a bound rests on

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A fact a bound rests on, each enforced by the installation: a stored table holds at most N rows; a key's unique
||| index (the rows of an atom of `relation` agreeing on it are one); a constant relation's row count; a parameter's
||| length (exact per call); a literal LIMIT; a call's row bound, checked as the call runs; a grouping's one row over no
||| input; two distinct canonical constants equated (no row satisfies the selection).
public export
data Basis : Type where
  TableRows : (relation : QualName) -> Basis
  KeyOf : (relation : QualName) -> (key : NonEmpty Bits32) -> Basis
  LiteralRows : Nat -> Basis
  ParamLength : (param : String) -> Basis
  LimitRows : Nat -> Basis
  CheckedCallRows : (fn : String) -> (rows : Nat) -> Basis
  OneGroup : Basis
  DistinctConstants : Basis

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Why a term has no bound: a recursive rule can compute values no table holds; a region view the closure refuses; a
||| binding the pass did not compute (only decorrelation reads bounds).
public export
data Unsized : Type where
  RecursiveRows : Unsized
  UnreadableView : Unsized
  NotComputed : Unsized

||| What an estimate rests on that nothing enforces: a call's declared row bound no emitted check holds; a VALUES list
||| whose row count its atom does not carry (ranked as a table); a let whose bound relation has no bound (ranked as a
||| table); an input of unknown size (ranked as a table).
public export
data Unproved : Type where
  PromisedCallRows : (fn : String) -> (rows : Nat) -> Unproved
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  UncountedValues : (rowsKey : String) -> Unproved
  UnboundedLet : (position : Nat) -> Unproved
  UnboundedCall : (fn : String) -> Unproved
  UnsizedInput : Unsized -> Unproved
  UncataloguedRelation : QualName -> Unproved

||| A proved worst-case bound and every fact it rests on. Minted only here.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  UncountedValues : (rows : List (List Literal)) -> Unproved
  UnboundedLet : (position : Nat) -> Unproved
  UnboundedCall : (fn : String) -> Unproved
  ||| A set-returning builtin (split, tokens, series) yields as many rows per call as its arguments' values decide.
  UnboundedBuiltin : (atom : Nat) -> Unproved
  UnsizedInput : Unsized -> Unproved
  UncataloguedRelation : QualName -> Unproved

||| A proved worst-case bound. Minted only here.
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
record Certified where
  constructor MkCertified
  value : CardBound
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  restsOn : List Basis
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A certified bound's value.
export
certifiedValue : Certified -> CardBound
certifiedValue = value

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The facts a certified bound rests on.
export
certifiedBasis : Certified -> List Basis
certifiedBasis = restsOn

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A relation's size: proved, estimated (a ranking input, with what it rests on that nothing enforces), or unknown.
public export
data Size : Type where
  Proved : Certified -> Size
  Estimated : CardBound -> NonEmpty Unproved -> Size
  Unknown : Unsized -> Size

||| Exactly `n` rows at most, proved by a literal: a constant relation's count.
export
literalRows : Nat -> Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
literalRows n = Proved (MkCertified (atMost n) [LiteralRows n])
=======
literalRows n = Proved (MkCertified (atMost n))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
literalRows n = Proved (MkCertified (atMost n))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
literalRows n = Proved (MkCertified (atMost n))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
literalRows n = Proved (MkCertified (atMost n))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| No row: the region equates two distinct canonical constants.
export
noRows : Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
noRows = Proved (MkCertified (atMost 0) [DistinctConstants])

||| The size of a call to `fn` from its row bound: proved when the emitted SQL checks it as the call runs, an estimate
||| when it is only declared, ranked as a table when it declares none (Check refuses such a call). Who constructs `Checked` is a trust boundary: the producer of the call's run-time check.
public export
data CallRows : Type where
  Checked : Nat -> CallRows
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
noRows = Proved (MkCertified (atMost 0))

||| The size of a call to `fn` from its row bound: an estimate when the function declares one (nothing checks it as
||| the call runs yet), ranked as a table when it declares none (Check refuses such a call).
public export
data CallRows : Type where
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
  Declared : Nat -> CallRows
  NoRowBound : CallRows

export
callSize : (fn : String) -> CallRows -> Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
callSize fn (Checked n) = Proved (MkCertified (atMost n) [CheckedCallRows fn n])
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
callSize fn (Declared n) = Estimated (atMost n) (MkNonEmpty (PromisedCallRows fn n) [])
callSize fn NoRowBound = Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedCall fn) [])

-- The two sizes' combination: proved when both are; an estimate when either is (both values known); unknown when
-- either is.
combine : (CardBound -> CardBound -> CardBound) -> Size -> Size -> Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
combine f (Proved x) (Proved y) = Proved (MkCertified (f x.value y.value) (x.restsOn ++ y.restsOn))
combine _ (Unknown r) _ = Unknown r
combine _ _ (Unknown r) = Unknown r
=======
combine f (Proved x) (Proved y) = Proved (MkCertified (f x.value y.value))
combine _ (Unknown why) _ = Unknown why
combine _ _ (Unknown why) = Unknown why
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
combine f (Proved x) (Proved y) = Proved (MkCertified (f x.value y.value))
combine _ (Unknown why) _ = Unknown why
combine _ _ (Unknown why) = Unknown why
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
combine f (Proved x) (Proved y) = Proved (MkCertified (f x.value y.value))
combine _ (Unknown why) _ = Unknown why
combine _ _ (Unknown why) = Unknown why
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
combine f (Proved x) (Proved y) = Proved (MkCertified (f x.value y.value))
combine _ (Unknown why) _ = Unknown why
combine _ _ (Unknown why) = Unknown why
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
combine f (Proved x) (Estimated y ry) = Estimated (f x.value y) ry
combine f (Estimated x rx) (Proved y) = Estimated (f x y.value) rx
combine f (Estimated x rx) (Estimated y ry) = Estimated (f x y) (neAppend rx ry)

||| The size of a product: a join of independent parts, a nested loop, an inner dependent join (its right side's
||| size holding for every outer row).
export
sizeProduct : Size -> Size -> Size
sizeProduct = combine boundProduct

||| The size of a concatenation (a union of all rows).
export
sizeSum : Size -> Size -> Size
sizeSum = combine boundSum

||| The size of a grouping: its input's groups plus the one row a grouping by no term returns over no input.
export
sizeGrouped : Size -> Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
sizeGrouped s = sizeSum s (Proved (MkCertified (atMost 1) [OneGroup]))
=======
sizeGrouped s = sizeSum s (Proved (MkCertified (atMost 1)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
sizeGrouped s = sizeSum s (Proved (MkCertified (atMost 1)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
sizeGrouped s = sizeSum s (Proved (MkCertified (atMost 1)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sizeGrouped s = sizeSum s (Proved (MkCertified (atMost 1)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The size under a literal LIMIT n: proved at most n whatever the input; a proved input below n keeps its own.
export
sizeLimit : Nat -> Size -> Size
sizeLimit n s =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let capped = MkCertified (atMost n) [LimitRows n]
=======
  let capped = MkCertified (atMost n)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let capped = MkCertified (atMost n)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let capped = MkCertified (atMost n)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let capped = MkCertified (atMost n)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in case s of
        Proved c => case constantCap c.value of
                      Found k => if k <= n then Proved c else Proved capped
                      Missing => Proved capped
        _ => Proved capped

-- ---------------------------------------------------------------------------------------------------------------
-- The cover certificate and its checker

||| A variable of the region's hypergraph: a class, or an atom's private row (for an atom that can repeat a row).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Var : Type where
  ClassVar : Bits32 -> Var
  RowVar : Bits32 -> Var

compareVar : Var -> Var -> Ordering
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Var : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  ClassVar : ClassAt {r} q at -> Var {r} q at
  RowVar : AtomAt {r} q at -> Var {r} q at

compareVar : Var {r} q at -> Var {r} q at -> Ordering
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
compareVar (ClassVar a) (ClassVar b) = compare a b
compareVar (RowVar a) (RowVar b) = compare a b
compareVar (ClassVar _) (RowVar _) = LT
compareVar (RowVar _) (ClassVar _) = GT

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
Eq Var where
  x == y = compareVar x y == EQ

export
Ord Var where
  compare = compareVar

||| An atom's edge: the variables its rows determine within the joined atoms, its size, and the facts the edge rests
||| on (its keys, read by the closure).
record Edge where
  constructor MkEdge
  vars : List Var
  size : Size
  keyBasis : List Basis

||| An edge's size as a weight: factor, arrays and N exponent, the facts it rests on, and what it rests on that
||| nothing enforces. An unknown size ranks as a table (N rows) and leaves the bound an estimate.
record EdgeWeight where
  constructor MkEdgeWeight
  bound : CardBound
  proved : List Basis
  unproved : List Unproved

weightOf : Edge -> EdgeWeight
weightOf e = case e.size of
  Proved c => MkEdgeWeight c.value c.restsOn []
  Estimated b rs => MkEdgeWeight b [] (neToList rs)
  Unknown r => MkEdgeWeight (MkCardBound 1 [] exponentOne) [] [UnsizedInput r]

||| Why a proposed cover is refused: a weight list of the wrong length, a weight outside [0, 1], or a variable whose
||| edges' weights sum below 1.
data CoverRefusal : Type where
  WrongLength : CoverRefusal
  OutOfRange : CoverRefusal
  Uncovered : Var -> CoverRefusal

data CoverCheck : Type where
  CoverHolds : Size -> CoverCheck
  CoverRefused : CoverRefusal -> CoverRefusal -> CoverCheck

-- Each edge's variables once (a variable listed twice in one edge would count its weight twice).
distinctVars : List Var -> List Var
distinctVars vs = mapKeys (foldl (\m, v => insertMap v () m) emptyMap vs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Eq (Var {r} q at) where
  x == y = compareVar x y == EQ

export
Ord (Var {r} q at) where
  compare = compareVar

||| An atom's edge: the variables its rows determine within the joined atoms (a set: each once), and its size.
record Edge {0 r : Roster} (0 q : SomeRel r) {0 sub : SomeRel r} (0 at : RegionAt {r} q sub) where
  constructor MkEdge
  vars : TotalMap (Var {r} q at) ()
  size : Size

||| An edge's size as a weight: factor, arrays and N exponent, and what it rests on that nothing enforces. An unknown
||| size ranks as a table (N rows) and leaves the bound an estimate.
record EdgeWeight where
  constructor MkEdgeWeight
  bound : CardBound
  unproved : List Unproved

weightOf : Edge {r} q at -> EdgeWeight
weightOf e = case e.size of
  Proved c => MkEdgeWeight c.value []
  Estimated b rs => MkEdgeWeight b (neToList rs)
  Unknown why => MkEdgeWeight (MkCardBound 1 [] exponentOne) [UnsizedInput why]

||| Why a proposed cover is refused: a weight list of the wrong length, a weight outside [0, 1], or a variable whose
||| edges' weights sum below 1.
data CoverRefusal : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  WrongLength : CoverRefusal {r} q at
  OutOfRange : CoverRefusal {r} q at
  Uncovered : Var {r} q at -> CoverRefusal {r} q at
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

||| Accepts a fractional edge cover `xs` (one weight per edge, in order) and computes its bound: N to sum e_a x_a, the
||| factors and arrays of the edges it weighs positively, proved when every such edge is. An edge weighed 0 enters
||| nothing, not even its unproved size. One pass over the incidences, exact arithmetic, no search.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checkCover : List Edge -> List Q -> Either CoverRefusal Size
=======
checkCover : List (Edge {r} q at) -> List Q -> Either (CoverRefusal {r} q at) Size
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
checkCover : List (Edge {r} q at) -> List Q -> Either (CoverRefusal {r} q at) Size
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checkCover : List (Edge {r} q at) -> List Q -> Either (CoverRefusal {r} q at) Size
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checkCover : List (Edge {r} q at) -> List Q -> Either (CoverRefusal {r} q at) Size
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkCover es xs =
  if length es /= length xs then Left WrongLength
    else if not (all inRange xs) then Left OutOfRange
    else let pairs = zip es xs
             sums = foldl addEdge emptyMap pairs
          in case findFirst (\(_, s) => qCompare s qOne == LT) (mapToList sums) of
               Found (v, _) => Left (Uncovered v)
               Missing => Right (sizeOf (filter (\(_, x) => qPositive x) pairs))
  where
    inRange : Q -> Bool
    inRange x = x.qDen > 0 && not (qNegative x) && qCompare x qOne /= GT

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    addEdge : TotalMap Var Q -> (Edge, Q) -> TotalMap Var Q
    addEdge m (e, x) = foldl (\acc, v => insertWithMap qAdd v x acc) m (distinctVars e.vars)

    sizeOf : List (Edge, Q) -> Size
    sizeOf used =
      let ws = map (\(e, x) => (weightOf e, e.keyBasis, x)) used
          expo = foldl (\acc, (w, _, x) => qAdd acc (qMul (exponentQ w.bound.tables) x)) qZero ws
          fac = foldl (\acc, (w, _, _) => acc * w.bound.factor) 1 ws
          arr = concatMap (\(w, _, _) => w.bound.arrays) ws
          value = normalBound (MkCardBound fac arr (exponentOf expo))
          unproved = concatMap (\(w, _, _) => w.unproved) ws
       in case unproved of
            [] => Proved (MkCertified value (concatMap (\(w, ks, _) => w.proved ++ ks) ws))
            (r :: rs) => Estimated value (MkNonEmpty r rs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    addEdge : TotalMap (Var {r} q at) Q -> (Edge {r} q at, Q) -> TotalMap (Var {r} q at) Q
    addEdge m (e, x) = foldl (\acc, v => insertWithMap qAdd v x acc) m (mapKeys e.vars)

    sizeOf : List (Edge {r} q at, Q) -> Size
    sizeOf used =
      let ws = map (\(e, x) => (weightOf e, x)) used
          expo = foldl (\acc, (w, x) => qAdd acc (qMul (exponentQ w.bound.tables) x)) qZero ws
          fac = foldl (\acc, (w, _) => acc * w.bound.factor) 1 ws
          arr = concatMap (\(w, _) => w.bound.arrays) ws
          value = normalBound (MkCardBound fac arr (exponentOf expo))
          unproved = concatMap (\(w, _) => w.unproved) ws
       in case unproved of
            [] => Proved (MkCertified value)
            (u :: rs) => Estimated value (MkNonEmpty u rs)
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
-- The proposer: the dual packing LP by the simplex method (untrusted; checkCover accepts or refuses what it proposes)

||| A tableau: constraint rows (coefficients over the variables then the slacks, and the right-hand side), the basis
||| (the variable each row holds), and the objective row (reduced costs).
record Tableau where
  constructor MkTableau
  rows : List (List Q, Q)
  basis : List Nat
  objective : List Q

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go i (x :: xs) = (i, x) :: go (S i) xs

-- An entry of a row this module built at the tableau's width (a column past it is never asked; 0 if it were).
entryAt : Nat -> List Q -> Q
entryAt i xs = case indexList i xs of
  Found q => q
  Missing => qZero

||| Bland's entering column: the first with a negative reduced cost.
entering : List Q -> Lookup Nat
entering obj = mapLookup fst (findFirst (\(_, c) => qNegative c) (indexed obj))

||| Bland's leaving row: the least ratio among rows with a positive entry in `col`, ties to the least basic variable.
leaving : Tableau -> Nat -> Lookup Nat
leaving t col = mapLookup fst (foldl better Missing (indexed (zip t.rows t.basis)))
  where
    better : Lookup (Nat, Q, Nat) -> (Nat, ((List Q, Q), Nat)) -> Lookup (Nat, Q, Nat)
    better acc (i, ((coeffs, rhs), b)) =
      case qDivPositive rhs (entryAt col coeffs) of
        Missing => acc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        Found r => case acc of
                     Missing => Found (i, r, b)
                     Found (_, r', b') => case qCompare r r' of
                                            LT => Found (i, r, b)
                                            EQ => if b < b' then Found (i, r, b) else acc
                                            GT => acc

pivot : Tableau -> Nat -> Nat -> Lookup Tableau
pivot t r col = case indexList r t.rows of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Found rat => case acc of
                     Missing => Found (i, rat, b)
                     Found (_, r', b') => case qCompare rat r' of
                                            LT => Found (i, rat, b)
                                            EQ => if b < b' then Found (i, rat, b) else acc
                                            GT => acc

pivot : Tableau -> Nat -> Nat -> Lookup Tableau
pivot t pr col = case indexList pr t.rows of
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
  Missing => Missing
  Found (prow, prhs) =>
    let a = entryAt col prow in
    case (traverseQ (\x => qDivPositive x a) prow, qDivPositive prhs a) of
      (Found nrow, Found nrhs) =>
        let elim : (List Q, Q) -> (List Q, Q)
            elim (coeffs, rhs) = let k = entryAt col coeffs
                                  in (zipWith (\x, y => qSub x (qMul k y)) coeffs nrow, qSub rhs (qMul k nrhs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            rows' = map (\(i, row) => if i == r then (nrow, nrhs) else elim row) (indexed t.rows)
            k = entryAt col t.objective
            obj' = zipWith (\x, y => qSub x (qMul k y)) t.objective nrow
            basis' = map (\(i, b) => if i == r then col else b) (indexed t.basis)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            rows' = map (\(i, row) => if i == pr then (nrow, nrhs) else elim row) (indexed t.rows)
            k = entryAt col t.objective
            obj' = zipWith (\x, y => qSub x (qMul k y)) t.objective nrow
            basis' = map (\(i, b) => if i == pr then col else b) (indexed t.basis)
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
         in Found (MkTableau rows' basis' obj')
      _ => Missing
  where
    traverseQ : (Q -> Lookup Q) -> List Q -> Lookup (List Q)
    traverseQ _ [] = Found []
    traverseQ g (y :: ys) = case (g y, traverseQ g ys) of
                              (Found z, Found zs) => Found (z :: zs)
                              _ => Missing

||| Runs the simplex method with Bland's rule (which never cycles) for at most `fuel` pivots; the optimal tableau, or
||| nothing (unbounded, out of fuel, or a malformed pivot), when the caller proposes the integral cover instead.
simplex : Nat -> Tableau -> Lookup Tableau
simplex fuel t = case entering t.objective of
  Missing => Found t
  Found col => case fuel of
    Z => Missing
    S k => case leaving t col of
             Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
             Found r => case pivot t r col of
=======
             Found pr => case pivot t pr col of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
             Found pr => case pivot t pr col of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             Found pr => case pivot t pr col of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
             Found pr => case pivot t pr col of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                          Found t' => simplex k t'
                          Missing => Missing

||| The cover the simplex proposes for edges over `vars`: the reduced costs of the slack columns of the optimal dual
||| tableau (max sum y_v subject to, per edge, sum over its variables of y_v <= its N exponent).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
propose : List Var -> List Edge -> Lookup (List Q)
=======
propose : List (Var {r} q at) -> List (Edge {r} q at) -> Lookup (List Q)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
propose : List (Var {r} q at) -> List (Edge {r} q at) -> Lookup (List Q)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
propose : List (Var {r} q at) -> List (Edge {r} q at) -> Lookup (List Q)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
propose : List (Var {r} q at) -> List (Edge {r} q at) -> Lookup (List Q)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
propose vars es =
  let nv = length vars
      m = length es
      slacks = map fst (indexed es)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      row : (Nat, Edge) -> (List Q, Q)
      row (i, e) = let own = foldl (\acc, v => insertMap v () acc) emptyMap e.vars
                    in ( map (\v => if memberMap v own then qOne else qZero) vars
                           ++ map (\j => if j == i then qOne else qZero) slacks
                       , exponentQ (weightOf e).bound.tables )
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      row : (Nat, Edge {r} q at) -> (List Q, Q)
      row (i, e) = ( map (\v => if memberMap v e.vars then qOne else qZero) vars
                     ++ map (\j => if j == i then qOne else qZero) slacks
                   , exponentQ (weightOf e).bound.tables )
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
      t0 = MkTableau (map row (indexed es)) (map (\i => nv + i) slacks)
                     (map (const (qInt (-1))) vars ++ map (const qZero) slacks)
   in mapLookup (\t => map (\q => if qCompare q qOne == GT then qOne else q) (drop nv t.objective))
                (simplex (power2 (nv + m)) t0)
  where
    -- the number of bases is at most 2 ^ (variables + slacks); Bland's rule visits none twice
    power2 : Nat -> Nat
    power2 Z = 1
    power2 (S k) = 2 * power2 k

-- ---------------------------------------------------------------------------------------------------------------
-- The bound of a sub-join

||| What a catalogue relation an atom reads is: a base relation, whose rows a table holds (at most N); a derived
||| relation, whose rows are its definition's (stored or not: a stored one holds exactly its definition's rows), sized by
||| its definition's size; or a name the catalogue does not hold.
public export
data Extent : Type where
  BaseRows : Extent
  DerivedRows : Size -> Extent
  NotCatalogued : Extent

||| The sizes of the atoms a region cannot size itself: a let binding's (by its environment position, innermost
||| first), its bound relation's size; a call's (by function and arguments' key), its row bound; a catalogue
||| relation's, its extent.
public export
record AtomSizes where
  constructor MkAtomSizes
  letRows : Nat -> Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  callRows : String -> String -> CallRows
  relationRows : QualName -> Extent

-- Whether an atom reads a base relation's table (its rows held once each, by its keys' unique indexes).
readsBaseTable : AtomSizes -> RegionAtom -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  callRows : String -> CallRows
  relationRows : QualName -> Extent

-- Whether an atom reads a base relation's table (its rows held once each, by its keys' unique indexes).
readsBaseTable : AtomSizes -> (RegionAtom r) -> Bool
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
readsBaseTable sizes atom = case atom.atomSource of
  Table q => case sizes.relationRows q of
               BaseRows => True
               _ => False
  _ => False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomSize : AtomSizes -> RegionAtom -> Size
atomSize sizes atom = case (atom.atomSource, atom.size) of
  (Table q, _) => case sizes.relationRows q of
    BaseRows => Proved (MkCertified (MkCardBound 1 [] exponentOne) [TableRows q])
    DerivedRows (Unknown r) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnsizedInput r) [])
    DerivedRows s => s
    NotCatalogued => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UncataloguedRelation q) [])
  (_, Rows n) => literalRows n
  (_, ParamRows p) => Proved (MkCertified (MkCardBound 1 [p] exponentZero) [ParamLength p])
  (ConstantRows k, _) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UncountedValues k) [])
  (_, LetRows n) => case sizes.letRows n of
                      Unknown _ => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedLet n) [])
                      s => s
  (_, DeclaredRows fn k) => callSize fn (sizes.callRows fn k)
  (CallRows fn _, Unbounded) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedCall fn) [])
  (RowsParam p, Unbounded) => Proved (MkCertified (MkCardBound 1 [p] exponentZero) [ParamLength p])
  (LetBound n, Unbounded) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedLet n) [])

keyBasisOf : AtomSizes -> RegionAtom -> List Basis
keyBasisOf sizes atom = case atom.atomSource of
  Table q => if readsBaseTable sizes atom then map (KeyOf q) atom.keys else []
  _ => []

boundFrom : Seed -> AtomSizes -> Facts q at -> (atoms : List (AtomAt q at)) -> (given : ClassesAt q at) -> Size
boundFrom seedMode sizes f atoms0 given =
  let atoms = nubBy (==) atoms0
      known = determinedWithinAtoms seedMode f atoms (classesToList given)
      es = map (edgeOf atoms known) atoms
      vars = mapKeys (foldl (\m, e => foldl (\acc, v => insertMap v () acc) m e.vars) emptyMap es)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A catalogue relation's rows, by its extent: a table's at most its own, a derived relation's its body's.
extentSize : QualName -> Extent -> Size
extentSize q BaseRows = Proved (MkCertified (MkCardBound 1 [] exponentOne))
extentSize _ (DerivedRows (Unknown why)) = Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnsizedInput why) [])
extentSize _ (DerivedRows s) = s
extentSize q NotCatalogued = Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UncataloguedRelation q) [])

atomSize : AtomSizes -> (RegionAtom r) -> Size
atomSize sizes atom = case (atom.atomSource, atom.size) of
  (Table q, _) => extentSize q (sizes.relationRows q)
  (Derived q, _) => extentSize q (sizes.relationRows q)
  (_, Rows n) => literalRows n
  (_, ParamRows p) => Proved (MkCertified (MkCardBound 1 [p] exponentZero))
  (ConstantRows rows, _) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UncountedValues rows) [])
  (_, LetRows n) => case sizes.letRows n of
                      Unknown _ => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedLet n) [])
                      s => s
  (_, DeclaredRows fn) => callSize fn (sizes.callRows fn)
  (CallRows fn _, Unbounded) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedCall fn) [])
  (BuiltinRowsAt n, Unbounded) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedBuiltin n) [])
  (RowsParam p, Unbounded) => Proved (MkCertified (MkCardBound 1 [p] exponentZero))
  (LetBound n, Unbounded) => Estimated (MkCardBound 1 [] exponentOne) (MkNonEmpty (UnboundedLet n) [])

-- Whether an atom's rows are their column values, so no private row variable counts them: a base table's (its keys'
-- unique indexes) and a rows parameter's (a set by construction); any other atom's, a derived relation's included,
-- are counted as a bag.
rowsAreValues : AtomSizes -> (RegionAtom r) -> Bool
rowsAreValues sizes atom = case (atom.distinctRows, atom.atomSource) of
  (Distinct, RowsParam _) => True
  (Distinct, _) => readsBaseTable sizes atom
  (Duplicates, _) => False

boundFrom : Seed -> AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at) -> Size
boundFrom seedMode sizes f atoms0 given =
  let atoms = mapKeys (mapFromList (map (\a => (a, ())) atoms0))
      known = determinedWithinAtoms seedMode f atoms (classesToList given)
      es = map (edgeOf atoms known) atoms
      vars = mapKeys (foldl (\m, e => unionMapWith const m e.vars) emptyMap es)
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
   in case findFirst (\e => isEmpty e.size) es of
        Found e => emptyJoin e.size
        Missing => certify vars es
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    edgeOf : List (AtomAt q at) -> ClassesAt q at -> AtomAt q at -> Edge
=======
    edgeOf : List (AtomAt {r} q at) -> ClassesAt {r} q at -> AtomAt {r} q at -> Edge {r} q at
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    edgeOf : List (AtomAt {r} q at) -> ClassesAt {r} q at -> AtomAt {r} q at -> Edge {r} q at
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    edgeOf : List (AtomAt {r} q at) -> ClassesAt {r} q at -> AtomAt {r} q at -> Edge {r} q at
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    edgeOf : List (AtomAt {r} q at) -> ClassesAt {r} q at -> AtomAt {r} q at -> Edge {r} q at
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    edgeOf atoms known a =
      let atom = atomOf a
          own = determinedWithinAtoms seedMode f atoms (columnClasses f a ++ classesToList given)
          free = filter (\c => not (memberOf c known)) (classesToList own)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          -- a row of a base table is its column values (its keys' unique indexes); any other atom's rows, a derived
          -- relation's included, are counted as a bag by a private row variable, so its own size weighs fully
          row = case (atom.distinctRows, readsBaseTable sizes atom) of
                  (Distinct, True) => []
                  _ => [RowVar (atomPosition a)]
       in MkEdge (map (ClassVar . classKey) free ++ row) (atomSize sizes atom) (keyBasisOf sizes atom)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          -- a row of a base table or a rows parameter is its column values; any other atom's rows, a derived
          -- relation's included, are counted as a bag by a private row variable, so its own size weighs fully
          row = if rowsAreValues sizes atom then [] else [RowVar a]
       in MkEdge (mapFromList (map (\v => (v, ())) (map ClassVar free ++ row))) (atomSize sizes atom)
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

    -- an atom whose size is 0 rows makes the join empty
    isEmpty : Size -> Bool
    isEmpty (Proved c) = c.value.factor == 0
    isEmpty (Estimated b _) = b.factor == 0
    isEmpty (Unknown _) = False

    emptyJoin : Size -> Size
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    emptyJoin (Proved c) = Proved (MkCertified (atMost 0) c.restsOn)
    emptyJoin (Estimated _ rs) = Estimated (atMost 0) rs
    emptyJoin (Unknown r) = Unknown r

    certify : List Var -> List Edge -> Size
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    emptyJoin (Proved c) = Proved (MkCertified (atMost 0))
    emptyJoin (Estimated _ rs) = Estimated (atMost 0) rs
    emptyJoin (Unknown why) = Unknown why

    certify : List (Var {r} q at) -> List (Edge {r} q at) -> Size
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
    certify vars es =
      let integral = map (const qOne) es
          proposal = case propose vars es of
                       Found xs => xs
                       Missing => integral
       in case checkCover es proposal of
            Right s => s
            Left _ => case checkCover es integral of
                        Right s => s
                        -- every variable is in its own edge, so the integral cover is never refused
                        Left _ => Unknown NotComputed

||| The size of the join of `atoms` (positions in the region), given the classes `given` and the region's bound
||| classes (its constants, parameters, claims and outer columns).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
regionSizeOf : AtomSizes -> Facts q at -> (atoms : List (AtomAt q at)) -> (given : ClassesAt q at) -> Size
regionSizeOf = boundFrom WithBound

||| A proof that the join of some atoms holds at most one row for each value of the given classes: a certified bound
||| of a constant at most 1, resting on the keys' unique indexes (or literals) its basis names. Minted only here.
export
data OneRowPer : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> (0 atoms : List (AtomAt q at)) -> Type where
  MkOneRowPer : Certified -> OneRowPer q at atoms

||| What an `OneRowPer` rests on.
export
oneRowBasis : OneRowPer q at atoms -> List Basis
oneRowBasis (MkOneRowPer c) = certifiedBasis c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
regionSizeOf : AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at) -> Size
regionSizeOf = boundFrom WithBound

||| A proof that the join of some atoms holds at most one row for each value of the given classes: a certified bound
||| of a constant at most 1. Minted only here.
export
data OneRowPer : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> (0 atoms : List (AtomAt {r} q at))
             -> (0 given : ClassesAt {r} q at) -> Type where
  MkOneRowPer : Certified -> OneRowPer {r} q at atoms given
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

||| Whether the join of `atoms` holds at most one row per value of `given` (and the region's bound classes), decided from
||| the region's certified size, never from an estimate: the proof, or the size that does not give it. A planner's key
||| edge.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data OneRowDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> (0 atoms : List (AtomAt q at)) -> Type where
  IsOneRowPer : OneRowPer q at atoms -> OneRowDecision q at atoms
  NotOneRowPer : Size -> OneRowDecision q at atoms

export
oneRowPer : AtomSizes -> Facts q at -> (atoms : List (AtomAt q at)) -> (given : ClassesAt q at) -> OneRowDecision q at atoms
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data OneRowDecision : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> (0 atoms : List (AtomAt {r} q at))
                  -> (0 given : ClassesAt {r} q at) -> Type where
  IsOneRowPer : OneRowPer {r} q at atoms given -> OneRowDecision {r} q at atoms given
  NotOneRowPer : Size -> OneRowDecision {r} q at atoms given

export
oneRowPer : AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at)
         -> OneRowDecision {r} q at atoms given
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
oneRowPer sizes f atoms given = case regionSizeOf sizes f atoms given of
  Proved c => case constantCap (certifiedValue c) of
                Found k => if k <= 1 then IsOneRowPer (MkOneRowPer c) else NotOneRowPer (Proved c)
                Missing => NotOneRowPer (Proved c)
  s => NotOneRowPer s

||| The size of a whole region, given its bound classes alone.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
regionSize : AtomSizes -> Facts q at -> Size
=======
regionSize : AtomSizes -> Facts {r} q at -> Size
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
regionSize : AtomSizes -> Facts {r} q at -> Size
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
regionSize : AtomSizes -> Facts {r} q at -> Size
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
regionSize : AtomSizes -> Facts {r} q at -> Size
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
regionSize sizes f = regionSizeOf sizes f (atomsOf f) noClasses

-- A ranking value for a planner: the size's value; an unknown size ranks as each atom read in full.
rankOf : Nat -> Size -> CardBound
rankOf _ (Proved c) = c.value
rankOf _ (Estimated b _) = b
rankOf atoms (Unknown _) = MkCardBound 1 [] (exponentNat atoms)

||| The planner's ranking value for the join of `atoms` given the classes `given`: the proved bound, or the estimate
||| (never a guarantee; `regionSizeOf` says which).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
boundOf : AtomSizes -> Facts q at -> (atoms : List (AtomAt q at)) -> (given : ClassesAt q at) -> CardBound
=======
boundOf : AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at) -> CardBound
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
boundOf : AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at) -> CardBound
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
boundOf : AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at) -> CardBound
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
boundOf : AtomSizes -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at) -> CardBound
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
boundOf sizes f atoms given = rankOf (length atoms) (regionSizeOf sizes f atoms given)

||| The planner's ranking value for the rows one probe of atom `a` visits when only the columns `bound` are bound (an
||| index seek's equality columns), before any residual predicate: 1 when they hold a key of `a` (its unique index),
||| the atom's size otherwise. Residual equalities the closure merged into those columns filter after the visit, so
||| the key test reads the columns themselves, never their classes.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
seekVisits : AtomSizes -> Facts q at -> AtomAt q at -> (bound : List Bits32) -> CardBound
=======
seekVisits : AtomSizes -> Facts {r} q at -> AtomAt {r} q at -> (bound : List Bits32) -> CardBound
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
seekVisits : AtomSizes -> Facts {r} q at -> AtomAt {r} q at -> (bound : List Bits32) -> CardBound
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
seekVisits : AtomSizes -> Facts {r} q at -> AtomAt {r} q at -> (bound : List Bits32) -> CardBound
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
seekVisits : AtomSizes -> Facts {r} q at -> AtomAt {r} q at -> (bound : List Bits32) -> CardBound
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
seekVisits sizes f a bound =
  if any (\k => all (\c => elem c bound) (neToList k)) (atomOf a).keys
    then atMost 1
    else rankOf 1 (boundFrom GivenOnly sizes f [a] noClasses)
