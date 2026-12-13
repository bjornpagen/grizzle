||| Exhaustive checks of Grizzle.Oracle.Semantics against the pointwise definitions of the ℕ-relation operators: every
||| list of at most four rows over {0, 1, 2} (121 relations, 14,641 pairs) is built, and each operator's multiplicity
||| at every row is compared with its definition (Green et al. 2007: union adds, join multiplies, ...). The recursive
||| rule is checked against Warshall's transitive closure on every directed graph over three nodes.
module SemanticsTest

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Oracle.Semantics

%default total

-- Every list of length at most n over the values vs.
listsUpTo : Nat -> List Int -> List (List Int)
listsUpTo Z _ = [[]]
listsUpTo (S n) vs = [] :: concatMap (\x => map (x ::) (listsUpTo n vs)) vs

values : List Int
values = [0, 1, 2]

relations : List (List Int)
relations = listsUpTo 4 values

occurrences : Int -> List Int -> Nat
occurrences v xs = length (filter (== v) xs)

-- The rows the checks probe: every value, and one no relation holds.
probes : List Int
probes = [-1, 0, 1, 2, 3]

-- Whether the entries are strictly ascending (the canonical form's invariant).
strictlyAscending : List Int -> Bool
strictlyAscending (x :: y :: rest) = if x < y then strictlyAscending (y :: rest) else False
strictlyAscending _ = True

insertSorted : Int -> List Int -> List Int
insertSorted x [] = [x]
insertSorted x (y :: ys) = if x <= y then x :: y :: ys else y :: insertSorted x ys

insertionSort : List Int -> List Int
insertionSort [] = []
insertionSort (x :: xs) = insertSorted x (insertionSort xs)

record Failure where
  constructor MkFailure
  property : String
  input : String

failIf : Bool -> String -> String -> List Failure
failIf bad property input = if bad then [MkFailure property input] else []

pointwise : String -> String -> (Int -> Nat) -> (Int -> Nat) -> List Failure
pointwise property input got want =
  concatMap (\v => failIf (got v /= want v) property (input ++ " at " ++ show v)) probes

checkOne : List Int -> List Failure
checkOne xs =
  let r = fromRows xs
      input = show xs in
  pointwise "fromRows counts occurrences" input (mult r) (\v => occurrences v xs)
  ++ failIf (not (strictlyAscending (support r))) "support strictly ascending" input
  ++ failIf (fromRows (reverse xs) /= r) "fromRows ignores order" input
  ++ failIf (expand r /= insertionSort xs) "expand is the sorted bag" input
  ++ failIf (cardinality r /= length xs) "cardinality counts rows" input
  ++ pointwise "distinct is the support" input (mult (distinct r)) (\v => if occurrences v xs == 0 then 0 else 1)
  ++ pointwise "select keeps multiplicities" input (mult (select (/= 1) r))
       (\v => if v == 1 then 0 else occurrences v xs)
  ++ pointwise "image adds collapsed rows" input (mult (image (\v => if v == 2 then 0 else v) r))
       (\v => if v == 0 then occurrences 0 xs + occurrences 2 xs else if v == 2 then 0 else occurrences v xs)
  ++ failIf (ordered (\a, b => compare b a) r /= reverse (insertionSort xs)) "ordered descending" input
  ++ failIf (limit 2 (ordered compare r) /= take 2 (insertionSort xs)) "limit takes a prefix" input
  ++ failIf (sum (map (\g => sum (map (\e => multiplicityNat e.multiplicity) (neToList g.members))) (groupBy (\v => v < 2) r))
       /= length xs) "groups partition the rows" input

-- Pairs whose left row is at most the right, as one row.
pairKeep : Int -> Int -> Lookup Int
pairKeep a b = if a <= b then Found (a * 3 + b) else Missing

checkPair : List Int -> List Int -> List Failure
checkPair xs ys =
  let r = fromRows xs
      s = fromRows ys
      input = show xs ++ " " ++ show ys in
  pointwise "union adds" input (mult (union r s)) (\v => occurrences v xs + occurrences v ys)
  ++ pointwise "difference subtracts" input (mult (difference r s)) (\v => minus (occurrences v xs) (occurrences v ys))
  ++ pointwise "intersection is the minimum" input (mult (intersection r s))
       (\v => min (occurrences v xs) (occurrences v ys))
  ++ failIf (union r s /= union s r) "union commutes" input
  ++ failIf (unionAll [r, s, r] /= union r (union s r)) "unionAll is iterated union" input
  ++ failIf (thetaJoin pairKeep r s
       /= fromRows (concatMap (\a => concatMap (\b => if a <= b then [a * 3 + b] else []) ys) xs))
       "thetaJoin multiplies" input
  ++ failIf (union (semijoin (==) r s) (antijoin (==) r s) /= r) "semijoin and antijoin partition" input
  ++ pointwise "semijoin keeps related rows" input (mult (semijoin (==) r s))
       (\v => if occurrences v ys == 0 then 0 else occurrences v xs)
  ++ failIf (dependentJoin (\a => fromRows (filter (>= a) ys)) (\a, b => a * 3 + b) r
       /= fromRows (concatMap (\a => map (\b => a * 3 + b) (filter (>= a) ys)) xs))
       "dependentJoin pairs each left row with its inner rows" input

-- A directed graph over nodes 0..2 as its edge list, encoded as rows a * 3 + b.
edgesOf : List Int -> List (Int, Int)
edgesOf rows = map (\e => (div e 3, mod e 3)) rows

allEdges : List Int
allEdges = [0, 1, 2, 3, 4, 5, 6, 7, 8]

subsets : List Int -> List (List Int)
subsets [] = [[]]
subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

-- Warshall's transitive closure, the reference for the recursive rule.
warshall : List (Int, Int) -> List Int
warshall es = [a * 3 + b | a <- [0, 1, 2], b <- [0, 1, 2], reach 3 a b]
  where
    edge : Int -> Int -> Bool
    edge a b = any (\e => fst e == a && snd e == b) es

    reach : Nat -> Int -> Int -> Bool
    reach Z a b = edge a b
    reach (S k) a b = reach k a b || (reach k a (cast k) && reach k (cast k) b)

-- Paths a->b and b->c composed into a->c.
compose : Int -> Int -> Lookup Int
compose p q = if mod p 3 == div q 3 then Found (div p 3 * 3 + mod q 3) else Missing

checkClosure : List Int -> List Failure
checkClosure edges =
  let base = fromRows edges in
  case leastFixpoint 20 base (\x => thetaJoin compose x base) of
    Reached closure => failIf (closure /= fromRows (warshall (edgesOf edges))) "recursive rule is the closure" (show edges)
    BudgetSpent _ => [MkFailure "recursive rule converges" (show edges)]

export
main : IO ()
main = do
  let failures = concatMap checkOne relations
        ++ concatMap (\xs => concatMap (checkPair xs) relations) relations
        ++ concatMap checkClosure (subsets allEdges)
  case failures of
    [] => putStrLn "semantics: all checks hold"
    _ => do
      traverse_ (\f => putStrLn ("FAIL " ++ f.property ++ ": " ++ f.input)) failures
      putStrLn ("semantics: " ++ show (length failures) ++ " failures")
