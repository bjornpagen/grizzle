||| The DDL builders' generic Outcome helpers: a traversal stopping at the first refusal, a gathering of every
||| refusal, and a list's positions.
module Grizzle.Ddl.Outcomes

import Grizzle.Base.Prelude
import Grizzle.Refusal

%default total

||| Each element's result, or the first refusal.
export
traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ []        = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

||| Every refusal of every element, or all their results.
export
gather : List (Outcome (List b)) -> Outcome (List b)
gather []        = Done []
gather (o :: os) = mapOutcome (\(x, y) => x ++ y) (both o (gather os))

||| A list's elements with their positions from `i`.
export
indexedFrom : Nat -> List a -> List (Nat, a)
indexedFrom _ []        = []
indexedFrom i (x :: xs) = (i, x) :: indexedFrom (S i) xs

||| A list's elements with their positions.
export
indexed : List a -> List (Nat, a)
indexed = indexedFrom 0
