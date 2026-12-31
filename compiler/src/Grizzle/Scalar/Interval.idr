module Grizzle.Scalar.Interval

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry

%default total

-- The integer interval a scalar term's values lie in, derived from its leaves' types and literals and each function's
-- arithmetic, and what a registry function's preconditions need of it: the proof that a term never raises (no
-- overflow, no narrowing cast out of range, no division by zero). A term of a non-integral type, or a function this
-- module has no exact arithmetic for, has no interval, so no precondition over it is proved by one.

||| The closed interval [low, high] an integral term's values lie in (low <= high: the constructor is this module's,
||| and each operation below keeps it), or Unbounded (no interval derived).
export
data Interval : Type where
  Between : (low : Integer) -> (high : Integer) -> Interval
  Unbounded : Interval

||| The interval of one value.
export
point : Integer -> Interval
point n = Between n n

||| The closed interval [low, high] where low <= high, else Unbounded.
export
between : Integer -> Integer -> Interval
between a b = if a <= b then Between a b else Unbounded

||| Every value at least zero that an int8 holds.
export
nonNegative : Interval
nonNegative = Between 0 9223372036854775807

||| No interval: what a non-integral term, or one no arithmetic here bounds, has.
export
unbounded : Interval
unbounded = Unbounded

||| The interval's bounds, when it has them.
export
bounds : Interval -> Lookup (Integer, Integer)
bounds (Between a b) = Found (a, b)
bounds Unbounded = Missing

-- 10 to the power n.
tenTo : Nat -> Integer
tenTo Z = 1
tenTo (S k) = 10 * tenTo k

||| PostgreSQL's integral types' ranges; a natural is an int8 of at least zero (the domain grizzle stores it in); a
||| numeric(p, 0) the integers of at most p digits its typmod holds (numeric_in refuses any other, 22003).
export
tyInterval : (ScalarTy r) -> Interval
tyInterval TyInt2 = Between (-32768) 32767
tyInterval TyInt4 = Between (-2147483648) 2147483647
tyInterval TyInt8 = Between (-9223372036854775808) 9223372036854775807
tyInterval TyNatural = nonNegative
tyInterval (TyNumeric (NumericFixed p s _)) =
  if s == 0 then let top = tenTo (cast p) - 1 in Between (negate top) top else Unbounded
tyInterval _ = Unbounded

||| Whether a type is integral: its values are the integers of its interval.
export
integral : (ScalarTy r) -> Bool
integral t = case tyInterval t of
  Between _ _ => True
  Unbounded => False

||| Whether every value of a type is an exact integer: bounded integral types (`integral`) and unbounded
||| `TyNumeric NumericIntegral` (finite integers of any size, scale 0).
export
exactInteger : (ScalarTy r) -> Bool
exactInteger (TyNumeric NumericIntegral) = True
exactInteger t = integral t

||| The integers that fit `numeric(p, s)` with neither rounding nor overflow: when `s >= 0`, every integer
||| with `|x| < 10^(p - s)` (only 0 when `p <= s`); none when `s < 0` (a negative scale rounds integers).
export
fixedIntegerInterval : Bits32 -> Int32 -> Interval
fixedIntegerInterval p s =
  if s < 0 then Unbounded
  else let pi = cast {to = Integer} p
           si = cast {to = Integer} s
           top = if pi <= si then 0 else tenTo (cast (pi - si)) - 1 in
       Between (negate top) top

||| Whether the first interval lies within the second.
export
within : Interval -> Interval -> Bool
within (Between a b) (Between c d) = c <= a && b <= d
within _ _ = False

||| Whether an interval excludes zero.
export
excludesZero : Interval -> Bool
excludesZero (Between a b) = 0 < a || b < 0
excludesZero Unbounded = False

||| The least interval holding both.
export
hull : Interval -> Interval -> Interval
hull (Between a b) (Between c d) = Between (if a < c then a else c) (if b > d then b else d)
hull _ _ = Unbounded

minOf : Integer -> List Integer -> Integer
minOf x [] = x
minOf x (y :: ys) = minOf (if y < x then y else x) ys

maxOf : Integer -> List Integer -> Integer
maxOf x [] = x
maxOf x (y :: ys) = maxOf (if y > x then y else x) ys

-- PostgreSQL's largest value of any variable-length type (MaxAllocSize, 1 GB less one byte): a text's length in
-- characters, in bytes or in UTF-16 (utf16_length) is at most its byte count.
export
maxVarlenaBytes : Integer
maxVarlenaBytes = 1073741823

||| An interval narrowed to its values of at least k.
export
narrowAtLeast : Integer -> Interval -> Interval
narrowAtLeast k (Between a b) = Between (if k > a then k else a) b
narrowAtLeast k Unbounded = Unbounded

||| An interval narrowed to its values of at most k.
export
narrowAtMost : Integer -> Interval -> Interval
narrowAtMost k (Between a b) = Between a (if k < b then k else b)
narrowAtMost k Unbounded = Unbounded

||| An interval narrowed to k, where it holds k.
export
narrowExactly : Integer -> Interval -> Interval
narrowExactly k (Between a b) = if a <= k && k <= b then Between k k else Between a b
narrowExactly k Unbounded = Between k k

||| An interval without k: narrowed only where k is one of its ends and the interval has more than one integer.
export
narrowExcept : Integer -> Interval -> Interval
narrowExcept k (Between a b) =
  if a == k && a < b then Between (a + 1) b
  else if b == k && a < b then Between a (b - 1)
  else Between a b
narrowExcept _ Unbounded = Unbounded

-- Truncating integer quotient toward zero (matching PostgreSQL's `/` on integers and `div()` on numeric), defined for
-- any non-zero divisor `y`.
truncQuot : Integer -> Integer -> Integer
truncQuot x y =
  let ax = if x < 0 then negate x else x
      ay = if y < 0 then negate y else y
      q = ax `div` ay
      neg = (x < 0) /= (y < 0) in
  if neg then negate q else q

-- Exact bounded interval of truncating integer quotient `x / y` over `x in [a, b]`, `y in [c, d]` when `0 not in [c, d]`:
-- monotonic in each variable on every sign-fixed quadrant, so the extremes lie among the four corners.
quotInterval : Integer -> Integer -> Integer -> Integer -> Interval
quotInterval a b c d =
  if 0 < c || d < 0 then
    let q0 = truncQuot a c
        qs = [truncQuot a d, truncQuot b c, truncQuot b d] in
    Between (minOf q0 qs) (maxOf q0 qs)
  else Unbounded

-- Tightest interval holding values in both intervals.
intersectInterval : Interval -> Interval -> Interval
intersectInterval (Between a b) (Between c d) =
  let lo = if a > c then a else c
      hi = if b < d then b else d in
  if lo <= hi then Between lo hi else Between a b
intersectInterval (Between a b) Unbounded = Between a b
intersectInterval Unbounded (Between c d) = Between c d
intersectInterval Unbounded Unbounded = Unbounded

||| Safe integer bound well inside PostgreSQL's unconstrained `numeric` format (`10^1000 - 1`, matching
||| `pgNumericMaxPrecision = 1000`, far below `numeric`'s 131,072-digit limit): any exact-integer operation whose
||| result lies within it cannot overflow `numeric`.
export
numericSafeInterval : Interval
numericSafeInterval =
  let p10 = 10000000000
      p20 = p10 * p10
      p40 = p20 * p20
      p80 = p40 * p40
      p160 = p80 * p80
      p320 = p160 * p160
      p640 = p320 * p320
      p1000 = p640 * p320 * p40 - 1 in
  Between (negate p1000) p1000

-- Exact width [1, maxWidth] of a non-empty half-open discrete range `[lower, upper)`:
-- - `daterange`: every finite PG date lies in `[4714-11-24 BC, 5874897-12-31 AD]`, so width is at most 2,147,483,493 days.
-- - refined `int4`/`int8` range with endpoint check `[lo, hi]`: every member lies in `[lo, hi]`, so `lower >= lo` and
--   the canonical exclusive upper bound satisfies `upper <= min(hi + 1, baseMax)`; hence width lies in
--   `[1, min(hi + 1, baseMax) - lo]` when `lo < min(hi + 1, baseMax)`.
rangeWidthInterval : RangeTy r -> RefinedValues -> Interval
rangeWidthInterval e vals = case rangeBase e of
  RangeDate => Between 1 2147483493
  RangeInt4 => refinedWidth 2147483647 vals
  RangeInt8 => refinedWidth 9223372036854775807 vals
  _ => Unbounded
  where
    refinedWidth : Integer -> RefinedValues -> Interval
    refinedWidth baseMax (ValuesWithin lo hi) =
      let hiUpper = if hi + 1 < baseMax then hi + 1 else baseMax
          maxW = hiUpper - lo in
      if 1 <= maxW then Between 1 maxW else Unbounded
    refinedWidth _ _ = Unbounded

||| The exact interval of a function's result, before its result type holds it, from its arguments' intervals in
||| order: interval arithmetic for integer addition, subtraction, negation, multiplication, truncating quotient,
||| integral division, absolute value, and discrete range width, an integral cast's argument's own, a refinement's
||| value at its base intersected with the interval its check states, and a text length's bound. Unbounded for every
||| other function, so its overflow is never proved by an interval it does not compute.
export
applyInterval : (ScalarFn r) -> List Interval -> Interval
applyInterval (FnArith Add _) [Between a b, Between c d] = Between (a + c) (b + d)
applyInterval (FnArith Sub _) [Between a b, Between c d] = Between (a - d) (b - c)
applyInterval (FnArith Neg _) [Between a b] = Between (negate b) (negate a)
applyInterval (FnArith Mul _) [Between a b, Between c d] =
  let ps = [a * d, b * c, b * d] in Between (minOf (a * c) ps) (maxOf (a * c) ps)
applyInterval (FnArith Quot _) [Between a b, Between c d] = quotInterval a b c d
applyInterval (FnArith Div t) [Between a b, Between c d] =
  if exactInteger t then quotInterval a b c d else Unbounded
applyInterval (FnArith Abs _) [Between a b] =
  if 0 <= a then Between a b else if b <= 0 then Between (negate b) (negate a) else Between 0 (maxOf (negate a) [b])
-- the lesser (greater) of two values lies between the lesser (greater) of their lows and of their highs
applyInterval (FnLeast _) [Between a b, Between c d] = Between (minOf a [c]) (minOf b [d])
applyInterval (FnGreatest _) [Between a b, Between c d] = Between (maxOf a [c]) (maxOf b [d])
applyInterval (FnRange (Width vals) e) _ = rangeWidthInterval e vals
applyInterval (FnText CharLength) _ = Between 0 maxVarlenaBytes
applyInterval (FnText OctetLength) _ = Between 0 maxVarlenaBytes
applyInterval (FnText Utf16Length) _ = Between 0 maxVarlenaBytes
applyInterval (FnCast from to) [i] = if exactInteger from && exactInteger to then i else Unbounded
-- a refinement's value at its base lies in the interval its check states (intersected with any tighter argument bound);
-- a base value as a refinement is itself
applyInterval (FnAtBase _ _ (ValuesWithin low high)) [i] = intersectInterval (Between low high) i
applyInterval (FnAtBase _ _ (ValuesWithin low high)) _ = Between low high
applyInterval (FnAtBase _ _ _) [i] = i
applyInterval (FnAsRefinement _ _) [i] = i
applyInterval _ _ = Unbounded

||| A result's interval once its type holds it (a result that would leave its type raises instead, so a term whose
||| preconditions are proved lies within it).
export
clampTo : (ScalarTy r) -> Interval -> Interval
clampTo (TyNumeric NumericIntegral) i = i
clampTo t i = if within i (tyInterval t) then i else tyInterval t
