||| Exhaustive checks of Grizzle.Oracle.Semantics against the pointwise definitions of the ℕ-relation operators: every
||| bag of at most four rows over {0, 1, 2} (35 bags, 1,225 pairs) is built, each operator's multiplicity at every row
||| is compared with its definition (Green et al. 2007: union adds, join multiplies, ...), and every operator's result is
||| checked canonical. The recursive rule is checked against Warshall's transitive closure on every directed graph over
||| three nodes. Any failure exits 1.
module SemanticsTest

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Oracle.Semantics
import System

%default total

values : List Int
values = [0, 1, 2]

-- Every bag of at most four rows over the values, as its rows in ascending order: one list per multiplicity vector.
bags : List (List Int)
bags =
  [ replicate c0 0 ++ replicate c1 1 ++ replicate c2 2
  | c0 <- [0 .. 4], c1 <- [0 .. 4], c2 <- [0 .. 4], c0 + c1 + c2 <= 4 ]

-- Each bag in two more orders, so building a relation is checked independent of its input order.
orders : List Int -> List (List Int)
orders xs = [xs, reverse xs, drop 1 xs ++ take 1 xs]

occurrences : Int -> List Int -> Nat
occurrences v xs = length (filter (== v) xs)

-- The rows the checks probe: every value, every join result, and rows no relation holds.
probes : List Int
probes = [-1 .. 5]

strictlyAscending : List Int -> Bool
strictlyAscending (x :: y :: rest) = if x < y then strictlyAscending (y :: rest) else False
strictlyAscending _ = True

record Failure where
  constructor MkFailure
  property : String
  input : String

failIf : Bool -> String -> String -> List Failure
failIf bad property input = if bad then [MkFailure property input] else []

pointwise : String -> String -> NRel Int -> (Int -> Nat) -> List Failure
pointwise property input got want =
  failIf (not (strictlyAscending (support got))) (property ++ " is canonical") input
  ++ concatMap (\v => failIf (mult got v /= want v) property (input ++ " at " ++ show v)) probes

-- The groups of a relation are partitioned correctly: keys strictly ascending, each member has its group's key, and
-- the members reassembled are the relation.
checkGroups : String -> NRel Int -> List Failure
checkGroups input r =
  let groups = groupBy (\v => v < 2) r
      keys = map (.groupKey) groups
      members = concatMap (\g => neToList g.members) groups in
  failIf (not (ascendingKeys keys)) "group keys ascend" input
  ++ failIf (any (\g => any (\e => (e.row < 2) /= g.groupKey) (neToList g.members)) groups)
       "members have their group's key" input
  ++ failIf (fromEntries members /= r) "groups reassemble the relation" input
  where
    ascendingKeys : List Bool -> Bool
    ascendingKeys (False :: True :: rest) = ascendingKeys (True :: rest)
    ascendingKeys (_ :: _ :: _) = False
    ascendingKeys _ = True

checkOne : List Int -> List Failure
checkOne xs =
  let r = fromRows xs
      input = show xs in
  pointwise "fromRows counts occurrences" input r (\v => occurrences v xs)
  ++ concatMap (\ys => failIf (fromRows ys /= r) "fromRows ignores order" (show ys)) (orders xs)
  ++ failIf (expand r /= sort xs) "expand is the sorted bag" input
  ++ failIf (cardinality r /= length xs) "cardinality counts rows" input
  ++ pointwise "distinct is the support" input (distinct r) (\v => if occurrences v xs == 0 then 0 else 1)
  ++ pointwise "select keeps multiplicities" input (select (/= 1) r) (\v => if v == 1 then 0 else occurrences v xs)
  ++ pointwise "image adds collapsed rows" input (image (\v => if v == 2 then 0 else v) r)
       (\v => if v == 0 then occurrences 0 xs + occurrences 2 xs else if v == 2 then 0 else occurrences v xs)
  ++ failIf (ordered (\a, b => compare b a) r /= reverse (sort xs)) "ordered descending" input
  ++ failIf (limit 2 (ordered compare r) /= take 2 (sort xs)) "limit takes a prefix" input
  ++ checkGroups input r

-- The join's combiner is not injective (a + b), so pairs giving one row must add their multiplicities.
checkPair : List Int -> List Int -> List Failure
checkPair xs ys =
  let r = fromRows xs
      s = fromRows ys
      input = show xs ++ " " ++ show ys
      pairs = [a + b | a <- xs, b <- ys, a <= b]
      inner = \a => fromRows (filter (>= a) ys)
      lateral = [a + b | a <- xs, b <- ys, b >= a] in
  pointwise "union adds" input (union r s) (\v => occurrences v xs + occurrences v ys)
  ++ pointwise "unionAll adds" input (unionAll [r, s, r]) (\v => 2 * occurrences v xs + occurrences v ys)
  ++ pointwise "difference subtracts" input (difference r s) (\v => minus (occurrences v xs) (occurrences v ys))
  ++ pointwise "intersection is the minimum" input (intersection r s) (\v => min (occurrences v xs) (occurrences v ys))
  ++ pointwise "thetaJoin multiplies and adds" input (thetaJoin (<=) (+) r s) (\v => occurrences v pairs)
  ++ pointwise "semijoin keeps related rows" input (semijoin (==) r s)
       (\v => if occurrences v ys == 0 then 0 else occurrences v xs)
  ++ pointwise "antijoin keeps unrelated rows" input (antijoin (==) r s)
       (\v => if occurrences v ys == 0 then occurrences v xs else 0)
  ++ pointwise "dependentJoin pairs each left row with its inner rows" input (dependentJoin inner (+) r)
       (\v => occurrences v lateral)

-- A directed graph over nodes 0..2 as its edge list, encoded as rows a * 3 + b.
allEdges : List Int
allEdges = [0 .. 8]

subsets : List Int -> List (List Int)
subsets [] = [[]]
subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

-- Warshall's transitive closure, the reference for the recursive rule.
warshall : List Int -> List Int
warshall es = [a * 3 + b | a <- [0, 1, 2], b <- [0, 1, 2], reach 3 a b]
  where
    reach : Nat -> Int -> Int -> Bool
    reach Z a b = elem (a * 3 + b) es
    reach (S k) a b = reach k a b || (reach k a (cast k) && reach k (cast k) b)

-- Paths a->b and b->c composed into a->c.
composes : Int -> Int -> Bool
composes p q = mod p 3 == div q 3

compose : Int -> Int -> Int
compose p q = div p 3 * 3 + mod q 3

checkClosure : List Int -> List Failure
checkClosure edges =
  let base = fromRows edges in
  case leastFixpoint 20 base (\x => thetaJoin composes compose x base) of
    Reached closure => failIf (closure /= fromRows (warshall edges)) "recursive rule is the closure" (show edges)
    BudgetSpent _ => [MkFailure "recursive rule converges" (show edges)]

export
main : IO ()
main = do
  let failures = concatMap checkOne bags
        ++ concatMap (\xs => concatMap (checkPair xs) bags) bags
        ++ concatMap checkClosure (subsets allEdges)
  case failures of
    [] => putStrLn "semantics: all checks hold"
    _ => do
      traverse_ (\f => putStrLn ("FAIL " ++ f.property ++ ": " ++ f.input)) failures
      putStrLn ("semantics: " ++ show (length failures) ++ " failures")
      exitFailure
