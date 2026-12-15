||| Join enumeration: the fence partitioner, which splits a region past eight relations into fenced sub-problems
||| (PostgreSQL's join_collapse_limit and from_collapse_limit are 8, so no join problem the server sees is larger and
||| GEQO, at 12, never runs), and DPhyp (Moerkotte and Neumann, SIGMOD 2008) over each region's hypergraph, extended
||| with interesting orders, parameterized index probes and the eligibility sets of semijoins and antijoins.
|||
||| DPhyp enumerates each connected-subgraph / connected-complement pair once; the pairs are then combined in order of
||| their union's size, so every subset's plans are complete before a larger subset reads them, whatever order the
||| enumeration produced them in.
module Grizzle.Plan.Enumerate

import Data.Bits
import Data.List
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
import Data.List1
import Data.List.Elem
import Data.Fin
import Data.Vect
import Control.WellFounded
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
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Analysis.Bounds
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Plan.Node

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The width of a join problem PostgreSQL plans exhaustively: join_collapse_limit and from_collapse_limit (both 8 by
||| default, read and never set at the session handshake).
public export
joinProblemCap : Nat
joinProblemCap = 8

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ---------------------------------------------------------------------------------------------------------------
-- Sets.

||| Every subset of the given members, each before its supersets.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
subsetsOf : List Nat -> List RelSet
=======
subsetsOf : List (Fin n) -> List (RelSet n)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
subsetsOf : List (Fin n) -> List (RelSet n)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
subsetsOf : List (Fin n) -> List (RelSet n)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
subsetsOf : List (Fin n) -> List (RelSet n)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
subsetsOf [] = [noRels]
subsetsOf (x :: xs) =
  let rest = subsetsOf xs
   in rest ++ map (union (single x)) rest

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
nonEmptySubsets : List Nat -> List RelSet
nonEmptySubsets ms = filter (\t => not (isNone t)) (subsetsOf ms)

||| {w | w <= v}.
upTo : Nat -> RelSet
upTo v = fromMembers (natsBelow (S v))

||| A hyperedge stands between `a` and `b` when one of its sides lies in each.
export
crosses : Edge -> RelSet -> RelSet -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nonEmptySubsets : List (Fin n) -> List (RelSet n)
nonEmptySubsets ms = filter (\t => not (isNone t)) (subsetsOf ms)

||| {w | w <= v}.
upTo : Fin n -> RelSet n
upTo v = union (before v) (single v)

||| A hyperedge stands between `a` and `b` when one of its sides lies in each.
export
crosses : Edge {r} n -> RelSet n -> RelSet n -> Bool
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
crosses e a b =
  orB (andB (subsetOf e.left a) (subsetOf e.right b))
      (andB (subsetOf e.left b) (subsetOf e.right a))

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
connectedTo : List Edge -> RelSet -> RelSet -> Bool
connectedTo es a b = any (\e => crosses e a b) es

||| Edges with both sides present: a side-less edge connects nothing.
properEdges : List Edge -> List Edge
properEdges = filter (\e => andB (not (isNone e.left)) (not (isNone e.right)))

=======
connectedTo : List (Edge {r} n) -> RelSet n -> RelSet n -> Bool
connectedTo es a b = any (\e => crosses e a b) es

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
connectedTo : List (Edge {r} n) -> RelSet n -> RelSet n -> Bool
connectedTo es a b = any (\e => crosses e a b) es

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
connectedTo : List (Edge {r} n) -> RelSet n -> RelSet n -> Bool
connectedTo es a b = any (\e => crosses e a b) es

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
connectedTo : List (Edge {r} n) -> RelSet n -> RelSet n -> Bool
connectedTo es a b = any (\e => crosses e a b) es

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A map's value at a key, or `d` where the key is absent.
findOr : v -> Integer -> TotalMap Integer v -> v
findOr d k m = lookupOr d (lookupMap k m)

-- ---------------------------------------------------------------------------------------------------------------
-- The hypergraph and its connected subsets.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Hypergraph where
  constructor MkHypergraph
  width : Nat
  edges : List Edge
  connected : TotalMap Integer Bool

isConnected : Hypergraph -> RelSet -> Bool
isConnected g s = findOr False s.mask g.connected

||| The connected subsets of 0 .. n - 1, decided for every subset, each after its subsets: a single relation is
||| connected, and a larger set is when it splits into two connected sets a hyperedge stands between.
connectedTable : Nat -> List Edge -> TotalMap Integer Bool
connectedTable n es = foldl decide emptyMap (subsetsOf (natsBelow n))
  where
    known : TotalMap Integer Bool -> RelSet -> Bool
    known m s = findOr False s.mask m

    splits : TotalMap Integer Bool -> RelSet -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Hypergraph {0 r : Roster} (n : Nat) where
  constructor MkHypergraph
  edges : List (Edge {r} n)
  connected : TotalMap Integer Bool

isConnected : Hypergraph {r} n -> RelSet n -> Bool
isConnected g s = findOr False (setKey s) g.connected

||| The connected subsets of 0 .. n - 1, decided for every subset, each after its subsets: a single relation is
||| connected, and a larger set is when it splits into two connected sets a hyperedge stands between.
connectedTable : {n : Nat} -> List (Edge {r} n) -> TotalMap Integer Bool
connectedTable es = foldl decide emptyMap (subsetsOf (everyRel n))
  where
    known : TotalMap Integer Bool -> RelSet n -> Bool
    known m s = findOr False (setKey s) m

    splits : TotalMap Integer Bool -> RelSet n -> Bool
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
    splits m s =
      any (\t => let u = without s t
                  in andB (not (isNone t)) (andB (not (isNone u))
                       (andB (known m t) (andB (known m u) (connectedTo es t u)))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          (subsetsOf (membersBelow n s))

    decide : TotalMap Integer Bool -> RelSet -> TotalMap Integer Bool
    decide m s = case setSize s of
      Z => insertMap s.mask False m
      S Z => insertMap s.mask True m
      _ => insertMap s.mask (splits m s) m

mkHypergraph : JoinRegion -> Hypergraph
mkHypergraph r =
  let es = properEdges r.edges
   in MkHypergraph (regionWidth r) es (connectedTable (regionWidth r) es)

||| DPhyp's neighbourhood of `s` excluding `x`: for each hyperedge with one side in `s` and the other clear of
||| `s` and `x`, that side's least relation, which stands for the side.
neighbours : Hypergraph -> RelSet -> RelSet -> RelSet
neighbours g s x = foldl (\acc, e => union acc (sideOf e)) noRels g.edges
  where
    least : RelSet -> RelSet
    least t = case leastMember t of
      Found i => single i
      Missing => noRels

    sideOf : Edge -> RelSet
    sideOf e =
      let clear = union s x
       in if andB (subsetOf e.left s) (disjoint e.right clear) then least e.right
          else if andB (subsetOf e.right s) (disjoint e.left clear) then least e.left
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          (subsetsOf (members s))

    decide : TotalMap Integer Bool -> RelSet n -> TotalMap Integer Bool
    decide m s = case setSize s of
      Z => insertMap (setKey s) False m
      S Z => insertMap (setKey s) True m
      _ => insertMap (setKey s) (splits m s) m

mkHypergraph : {n : Nat} -> JoinRegion {r} ip fv n -> Hypergraph {r} n
mkHypergraph rg =
  let es = rg.edges
   in MkHypergraph es (connectedTable es)

||| DPhyp's neighbourhood of `s` excluding `x`: for each hyperedge with one side in `s` and the other clear of
||| `s` and `x`, that side's least relation, which stands for the side.
neighbours : {n : Nat} -> Hypergraph {r} n -> RelSet n -> RelSet n -> RelSet n
neighbours {r} g s x = foldl (\acc, e => union acc (sideOf e)) noRels g.edges
  where
    sideOf : Edge {r} n -> RelSet n
    sideOf e =
      let clear = union s x
       in if andB (subsetOf e.left s) (disjoint e.right clear) then leastRel e.right
          else if andB (subsetOf e.right s) (disjoint e.left clear) then leastRel e.left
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
          else noRels

||| EnumerateCmpRec: grow the complement `s2` of `s1` through its neighbours outside `x`. `x` grows by a non-empty
||| neighbourhood on every call, so `fuel` (the region's width) bounds the depth.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
enumerateCmp : Hypergraph -> (fuel : Nat) -> RelSet -> RelSet -> RelSet -> List (RelSet, RelSet)
enumerateCmp _ Z _ _ _ = []
enumerateCmp g (S fuel) s1 s2 x =
  let nb = neighbours g s2 x
      grown = nonEmptySubsets (membersBelow g.width nb)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
enumerateCmp : {n : Nat} -> Hypergraph {r} n -> (fuel : Nat) -> RelSet n -> RelSet n -> RelSet n -> List (RelSet n, RelSet n)
enumerateCmp _ Z _ _ _ = []
enumerateCmp g (S fuel) s1 s2 x =
  let nb = neighbours g s2 x
      grown = nonEmptySubsets (members nb)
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
      here = concatMap (\t => let s2' = union s2 t
                               in if andB (isConnected g s2') (connectedTo g.edges s1 s2')
                                    then [(s1, s2')] else []) grown
      deeper = concatMap (\t => enumerateCmp g fuel s1 (union s2 t) (union x nb)) grown
   in here ++ deeper

||| EmitCsg: every connected complement of the connected set `s1` whose least relation is above `s1`'s.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
emitCsg : Hypergraph -> RelSet -> List (RelSet, RelSet)
emitCsg g s1 =
  let x = union s1 (case leastMember s1 of
                      Found m => upTo m
                      Missing => noRels)
      nb = neighbours g s1 x
   in concatMap (\v => let s2 = single v
                           here = if connectedTo g.edges s1 s2 then [(s1, s2)] else []
                        in here ++ enumerateCmp g (S g.width) s1 s2 (union x (inter (upTo v) nb)))
                (reverse (membersBelow g.width nb))

||| EnumerateCsgRec: grow the connected set `s1` through its neighbours outside `x`, emitting each connected set's
||| complements.
enumerateCsg : Hypergraph -> (fuel : Nat) -> RelSet -> RelSet -> List (RelSet, RelSet)
enumerateCsg _ Z _ _ = []
enumerateCsg g (S fuel) s1 x =
  let nb = neighbours g s1 x
      grown = nonEmptySubsets (membersBelow g.width nb)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
emitCsg : {n : Nat} -> Hypergraph {r} n -> RelSet n -> List (RelSet n, RelSet n)
emitCsg g s1 =
  let x = union s1 (throughLeast s1)
      nb = neighbours g s1 x
   in concatMap (\v => let s2 = single v
                           here = if connectedTo g.edges s1 s2 then [(s1, s2)] else []
                        in here ++ enumerateCmp g (S n) s1 s2 (union x (inter (upTo v) nb)))
                (reverse (members nb))

||| EnumerateCsgRec: grow the connected set `s1` through its neighbours outside `x`, emitting each connected set's
||| complements.
enumerateCsg : {n : Nat} -> Hypergraph {r} n -> (fuel : Nat) -> RelSet n -> RelSet n -> List (RelSet n, RelSet n)
enumerateCsg _ Z _ _ = []
enumerateCsg g (S fuel) s1 x =
  let nb = neighbours g s1 x
      grown = nonEmptySubsets (members nb)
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
      here = concatMap (\t => let s = union s1 t
                               in if isConnected g s then emitCsg g s else []) grown
      deeper = concatMap (\t => enumerateCsg g fuel (union s1 t) (union x nb)) grown
   in here ++ deeper

||| Every connected-subgraph / connected-complement pair of the region, once each (unordered).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
csgCmpPairs : JoinRegion -> List (RelSet, RelSet)
csgCmpPairs r =
  let g = mkHypergraph r
   in concatMap (\v => emitCsg g (single v) ++ enumerateCsg g (S g.width) (single v) (upTo v))
                (reverse (natsBelow g.width))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
csgCmpPairs : {n : Nat} -> JoinRegion {r} ip fv n -> List (RelSet n, RelSet n)
csgCmpPairs rg =
  let g = mkHypergraph rg
   in concatMap (\v => emitCsg g (single v) ++ enumerateCsg g (S n) (single v) (upTo v))
                (reverse (everyRel n))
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
-- Candidates.

||| A plan of the relations `rels`: `params` are the relations outside them its probes read (only a nested loop with
||| them on its outer side may run it); `consumed` are the inner sides of the semijoins and antijoins inside it, whose
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| rows it filters by and never outputs; `rows` bounds its rows per binding of `params`.
public export
record Cand where
  constructor MkCand
  plan : JoinPlan
  rels : RelSet
  params : RelSet
  consumed : RelSet
  rows : CardBound
  ordering : List SortKey
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| rows it filters by and never outputs; `rows` bounds its rows per binding of `params`, and `sized` states them over
||| the work's sizes (Plan.Node.Degree: each scan's own size, never N), which a nested loop above it runs its inner side
||| per.
public export
record Cand {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} {0 n : Nat} (0 rg : JoinRegion {r} ip fv n) where
  constructor MkCand
  plan : JoinPlan {r} rg
  rels : RelSet n
  params : RelSet n
  consumed : RelSet n
  rows : CardBound
  sized : Monomial
  ordering : List (SortKey n)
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
  cost : PlanCost
  ||| The alternative each fence its fenced scans read takes, by (fence, alternative): the fence's own plan is chosen
  ||| with the plan reading it, from the fence's frontier.
  fenceChoice : List (Nat, Nat)

||| The rows of a candidate over `s`, given `p`, that consumed `c`: semijoins and antijoins only remove rows, so the
||| join of the relations it outputs bounds it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rowsOfCand : JoinRegion -> RelSet -> RelSet -> RelSet -> CardBound
rowsOfCand r s p c = r.rowsOf (without s c) p

||| A fenced scan's cost under a fence alternative of cost `fc`: the fence's plan run once (materialized) or once per
||| probe (lateral), its worst rows at least the scan's, its code the scan's followed by the fence plan's (both
||| prefix-free, so two alternatives never tie).
fencedCost : CardBound -> JoinPlan -> PlanCost -> PlanCost
fencedCost rows plan fc = { worstRows := largerBound fc.worstRows rows, tieBreak := planCode plan ++ fc.tieBreak } fc

||| The candidates scanning relation `i` by its access number `k`: one, or for a fenced scan one per alternative of
||| its fence's frontier (`fenceAlts` by fence index; a fence with none yields none).
leafCand : JoinRegion -> List (List PlanCost) -> Nat -> Nat -> Access -> List Cand
leafCand r fenceAlts i k a =
  let rows = r.rowsOf (single i) a.needs
      plan = Scan i k
      mk = \c, ch => MkCand plan (single i) a.needs noRels rows a.order c ch
   in case a.method of
        FencedScan f => case indexList f fenceAlts of
          Found fcs => zipWith (\j, fc => mk (fencedCost rows plan fc) [(f, j)]) (natsBelow (length fcs)) fcs
          Missing => []
        _ =>
          let g = accessGrowth OConst a
           in [mk (MkPlanCost g (largerBound a.visits rows) (if g == OFullScan then 1 else 0) 0
                     (if fetchesHeap a then 1 else 0) 0 0 (planCode plan)) []]

||| The scan candidates of relation `i`: one per planned access and fence alternative.
leafCands : JoinRegion -> List (List PlanCost) -> Nat -> List Cand
leafCands r fenceAlts i =
  case indexList i r.rels of
    Missing => []
    Found rr => concat (zipWith (leafCand r fenceAlts i) (natsBelow (length (neToList rr.accesses))) (neToList rr.accesses))

||| The class of a join by method `m` of an outer side of class `go` whose rows are bounded when `outerBounded`, and an
||| inner side of class `gi` whose rows are bounded when `innerBounded`; `probed` holds when the inner side is a
||| parameterized probe of the outer side's rows. Monotone in `go` and `gi` for every fixed method and flags
||| (PlanSearchTest checks every case), which the frontier's dominance rests on.
export
joinGrowthOf : JoinMethod -> (probed : Bool) -> (outerBounded : Bool) -> (innerBounded : Bool) -> Growth -> Growth -> Growth
joinGrowthOf m probed outerBounded innerBounded go gi =
  let both = maxGrowth go gi
   in case m of
        HashJoin => both
        MergeJoinPlain => both
        MergeJoinMaterialize => both
        _ =>
          if outerBounded then both
          else if probed then
            (if growthRank gi >= growthRank OFullScan then OSuperLinear
             else if growthRank go <= growthRank OOutputSeek then maxGrowth OOutputSeek both
             else maxGrowth go (if growthRank gi >= growthRank OLogSeek then ONLogN else gi))
          else if andB innerBounded (orB (m == NestedLoopMaterialize) (growthRank gi <= growthRank OOutputSeek))
            then both
          else OSuperLinear

joinGrowth : JoinMethod -> Bool -> Cand -> Cand -> Growth
joinGrowth m probed o i = joinGrowthOf m probed (isBounded o.rows) (isBounded i.rows) o.cost.growth i.cost.growth
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rowsOfCand : JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> RelSet n -> CardBound
rowsOfCand rg s p c = rg.rowsOf (without s c) p

||| A fenced scan's cost under a fence alternative `j` of fence `f`, of cost `fc`: the fence's plan run once
||| (materialized) or once per probe (lateral), its worst rows at least the scan's, its work one run of the fence's plan
||| and the fence's rows (each its own size), its code the scan's followed by the fence plan's (both prefix-free, so
||| two alternatives never tie).
fencedCost : CardBound -> Fin n -> AccessRef as -> Nat -> Nat -> PlanCost -> PlanCost
fencedCost rows i k f j fc =
  { worstRows := largerBound fc.worstRows rows
  , work := addWork (oneWork (MkMonomial 1 [FenceRun f j])) (oneWork (monomialOf (FenceRows f j) rows))
  , tieBreak := FencedKey (finToNat i) (accessNumber k) fc.tieBreak } fc

||| The size one probe of relation `i` by access `a` counts in (Plan.Node.Degree): its relation's place, its index, its
||| seek's shape and the index columns after its bound prefix (those the access delivers in order: a longer prefix bound,
||| fewer rows); a read of the relation whole, by a sequential scan or the walk of any index, its relation's place alone
||| (the same rows, one size).
degreeOf : Fin n -> Access {r} ip n source -> Degree
degreeOf i a = case a.scan of
  IndexScan ts => if ts.shape == IndexWalk then whole else ScanDegree (finToNat i) (S (elemToNat ts.member)) (shapeNumber ts.shape) (length a.order)
  _ => whole
  where
    shapeNumber : SeekShape -> Nat
    shapeNumber KeySeek = 0
    shapeNumber PrefixSeek = 1
    shapeNumber RangeSeek = 2
    shapeNumber FilteredSeek = 3
    shapeNumber IndexWalk = 4

    -- a read of the relation whole (a sequential scan, or the walk of any of its indexes): its rows, one size
    whole : Degree
    whole = ScanDegree (finToNat i) 0 0 0

||| The candidates scanning relation `i` by its access number `k`: one, or for a fenced scan one per alternative of
||| its fence's frontier (`fenceAlts`, one per fence the region may read).
leafCand : (rg : JoinRegion {r} ip fv n) -> Vect fv (List PlanCost) -> (i : Fin n) -> AccessRef (relAt rg i).accesses -> List (Cand {r} rg)
leafCand rg fenceAlts i k =
  let ra = accessOf rg i k
      a = ra.access
      rows = rg.rowsOf (single i) a.needs
      plan = Scan i k
      own = degreeOf i a
      mk = \sz, c, ch => MkCand plan (single i) a.needs noRels rows sz a.order c ch
   in case ra.rel.source of
        FencedRel _ f => let fcs = index f fenceAlts in
          zipWith (\j, fc => mk (monomialOf (FenceRows (finToNat f) j) rows) (fencedCost rows i k (finToNat f) j fc) [(finToNat f, j)])
            (natsBelow (length fcs)) fcs
        _ =>
          let g = accessGrowth OConst a
           in [mk (monomialOf own rows) (MkPlanCost g (largerBound a.visits rows) (oneWork (monomialOf own a.visits)) (if g == OFullScan then 1 else 0) 0
                     (if fetchesHeap a then 1 else 0) 0 0 (planKey plan)) []]

||| The scan candidates of relation `i`: one per planned access and fence alternative.
leafCands : (rg : JoinRegion {r} ip fv n) -> Vect fv (List PlanCost) -> Fin n -> List (Cand {r} rg)
leafCands rg fenceAlts i =
  concatMap (\ka => leafCand rg fenceAlts i (fst ka)) (accessRefs (relAt rg i).accesses)

||| Whether a join's inner side is a parameterized probe of its outer side's rows.
public export
data ProbeMode = Probed | NotProbed

||| Whether a side's rows are bounded independently of every table's size (Analysis.Bounds' bound has no N factor).
public export
data RowsClass = BoundedRows | UnboundedRows

export
rowsClass : CardBound -> RowsClass
rowsClass b = if isBounded b then BoundedRows else UnboundedRows

||| What a probed inner side reads first each time its outer side runs it: its leading scan (its leftmost leaf, the
||| first scan of every run) reads the outer side's rows or a bounded number of rows, so the rows each run visits are
||| ones its outer row reaches (Driven); or it reads unbounded rows needing nothing of the outer side, the same rows
||| again for every outer row (Rereads).
public export
data InnerLead = Driven | Rereads

||| A plan's leading scan (its leftmost leaf, the first scan of every run): the relations its probe needs, and whether
||| it visits unbounded rows.
public export
record Lead (n : Nat) where
  constructor MkLead
  leadNeeds : RelSet n
  leadUnbounded : Bool

export
leadOf : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Lead n
leadOf rg (Scan rel k) = let a = (accessOf rg rel k).access in MkLead a.needs (not (isBounded a.visits))
leadOf rg (Join _ _ _ x _) = leadOf rg x

||| An inner plan's lead under outer relations `o`: Rereads where its leading scan needs none of `o` and visits
||| unbounded rows.
export
innerLead : (rg : JoinRegion {r} ip fv n) -> RelSet n -> JoinPlan {r} rg -> InnerLead
innerLead rg o p = let l = leadOf rg p in if andB (disjoint l.leadNeeds o) l.leadUnbounded then Rereads else Driven

||| Whether plan `a`'s lead rereads under no outer side where plan `b`'s does not: a leading scan of bounded visits, or
||| both unbounded and `a`'s needing every relation `b`'s does (so any outer side `a`'s needs miss, `b`'s miss too).
export
leadNoWorse : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> JoinPlan {r} rg -> Bool
leadNoWorse rg a b =
  let la = leadOf rg a
      lb = leadOf rg b in
  orB (not la.leadUnbounded) (andB lb.leadUnbounded (subsetOf lb.leadNeeds la.leadNeeds))

||| The class of a join by method `m` of an outer side of growth `go` and rows `outer`, and an inner side of growth
||| `gi` and rows `inner`, probed or not by the outer side's rows, led as `lead` says. Monotone in `go` and `gi` for
||| every fixed method, probe mode, lead and rows classes (PlanSearchTest checks every case), which the frontier's
||| dominance rests on. A probed inner side under unbounded outer rows whose lead rereads unbounded rows for every
||| outer row is |outer| x N, super-linear, however output-sensitive the inner side is alone.
export
joinGrowthOf : JoinMethod -> ProbeMode -> InnerLead -> (outer : RowsClass) -> (inner : RowsClass) -> Growth -> Growth -> Growth
joinGrowthOf HashJoin _ _ _ _ go gi = maxGrowth go gi
joinGrowthOf MergeJoinPlain _ _ _ _ go gi = maxGrowth go gi
joinGrowthOf MergeJoinMaterialize _ _ _ _ go gi = maxGrowth go gi
joinGrowthOf _ _ _ BoundedRows _ go gi = maxGrowth go gi
joinGrowthOf _ Probed Rereads UnboundedRows _ _ _ = OSuperLinear
joinGrowthOf _ Probed Driven UnboundedRows _ go gi =
  if growthRank gi >= growthRank OFullScan then OSuperLinear
  else if growthRank go <= growthRank OOutputSeek then maxGrowth OOutputSeek (maxGrowth go gi)
  else maxGrowth go (if growthRank gi >= growthRank OLogSeek then ONLogN else gi)
joinGrowthOf m NotProbed _ UnboundedRows BoundedRows go gi =
  if orB (m == NestedLoopMaterialize) (growthRank gi <= growthRank OOutputSeek) then maxGrowth go gi else OSuperLinear
joinGrowthOf _ NotProbed _ UnboundedRows UnboundedRows _ _ = OSuperLinear

joinGrowth : (rg : JoinRegion {r} ip fv n) -> JoinMethod -> ProbeMode -> Cand {r} rg -> Cand {r} rg -> Growth
joinGrowth rg m probed o i =
  joinGrowthOf m probed (innerLead rg o.rels i.plan) (rowsClass o.rows) (rowsClass i.rows) o.cost.growth i.cost.growth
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

materializes : JoinMethod -> Nat
materializes HashJoin = 1
materializes NestedLoopMaterialize = 1
materializes NestedLoopMemoize = 1
materializes MergeJoinMaterialize = 1
materializes _ = 0

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
joinCost : JoinPlan -> JoinMethod -> JoinShape -> Bool -> CardBound -> Cand -> Cand -> PlanCost
joinCost plan m sh probed rows o i =
  MkPlanCost
    (joinGrowth m probed o i)
    (largerBound rows (largerBound o.cost.worstRows i.cost.worstRows))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
joinCost : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> JoinMethod -> JoinShape -> ProbeMode -> CardBound -> Cand {r} rg -> Cand {r} rg -> PlanCost
joinCost rg plan m sh probed rows o i =
  MkPlanCost
    (joinGrowth rg m probed o i)
    (largerBound rows (largerBound o.cost.worstRows i.cost.worstRows))
    (addWork o.cost.work (innerWork m))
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
    (o.cost.unboundedPasses + i.cost.unboundedPasses + (if andB (m == HashJoin) (not (isBounded i.rows)) then 1 else 0))
    (o.cost.cappedWork + i.cost.cappedWork + (if isConstantBound o.rows then o.rows.factor else 0))
    (o.cost.heapFetches + i.cost.heapFetches)
    (o.cost.materializations + i.cost.materializations + materializes m + (if madeUnique sh then 1 else 0))
    (o.cost.methodRank + i.cost.methodRank + methodCost m)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (planCode plan)

ascending : List ColRef -> List SortKey
ascending = map (\c => MkSortKey c SortAsc)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (planKey plan)
  where
    -- the rows the inner side visits under this join: once per outer row for a plain or memoized nested loop (a
    -- memoized one at most so often), once into a materialization the outer rows then scan, once for a hash or merge join
    innerWork : JoinMethod -> Work
    innerWork NestedLoopPlain = timesWork o.sized i.cost.work
    innerWork NestedLoopMemoize = timesWork o.sized i.cost.work
    innerWork NestedLoopMaterialize = addWork i.cost.work (oneWork (timesMonomial o.sized i.sized))
    innerWork _ = i.cost.work

ascending : List (ColRef n) -> List (SortKey n)
ascending = map (\c => MkSortKey (SortColumn c) SortAsc)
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

||| A join shape the edges between `o` (outer) and `i` (inner) admit, with the predicates it applies and the relations
||| it consumes. A semijoin or antijoin runs only with its whole inner side as the join's inner side; a semijoin whose
||| predicate is exactly its keys may also run as an inner join over its inner side made unique, on either side.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record Shaped where
  constructor MkShaped
  shape : JoinShape
  preds : List Nat
  consumes : RelSet

shapes : JoinRegion -> RelSet -> RelSet -> List Shaped
shapes r so si =
  let s = union so si
      conn = filter (\e => crosses e so si) (properEdges r.edges)
      applied = concatMap (\e => edgePreds e.pred)
                  (filter (\e => let es = union e.left e.right
                                 in andB (e.kind == JoinInner)
                                      (andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))))
                          (properEdges r.edges))
   in case filter (\e => not (e.kind == JoinInner)) conn of
        [] => if isNil conn then [] else [MkShaped ShapeInner applied noRels]
        [e] =>
          let ps = edgePreds e.pred ++ applied
              uniqueOk = andB (e.kind == JoinSemi) (andB e.keysOnly (andB (not (isNil e.keys)) (andB (orB e.hashable e.mergeable)
                           (isNil applied))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Shaped {0 r : Roster} (n : Nat) where
  constructor MkShaped
  shape : JoinShape
  preds : List (PredRef r)
  consumes : RelSet n

shapes : JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> List (Shaped {r} n)
shapes rg so si =
  let s = union so si
      conn = filter (\e => crosses e so si) rg.edges
      applied = concatMap (\e => edgePreds e)
                  (filter (\e => let es = union e.left e.right
                                 in andB (e.kind == JoinInner)
                                      (andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))))
                          rg.edges)
   in case filter (\e => not (e.kind == JoinInner)) conn of
        [] => if isNil conn then [] else [MkShaped ShapeInner applied noRels]
        [e] =>
          let ps = edgePreds e ++ applied
              uniqueOk = andB (e.kind == JoinSemi) (andB (hasEquiKeys e) (isNil applied))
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
              direct = if andB (e.right == si) (subsetOf e.left so)
                         then [MkShaped (if e.kind == JoinSemi then ShapeSemi else ShapeAnti) ps e.right]
                              ++ (if uniqueOk then [MkShaped ShapeSemiUniqueInner ps e.right] else [])
                         else []
              swapped = if andB uniqueOk (andB (e.right == so) (subsetOf e.left si))
                          then [MkShaped ShapeSemiUniqueOuter ps e.right]
                          else []
           in direct ++ swapped
        _ => []

||| The candidate joining `o` (outer) to `i` (inner) by method `m` in shape `sh`.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
joinWith : JoinRegion -> JoinMethod -> Shaped -> Cand -> Cand -> Cand
joinWith r m sh o i =
  let s = union o.rels i.rels
      probed = not (disjoint i.params o.rels)
      params = without (union o.params i.params) s
      consumed = union (union o.consumed i.consumed) sh.consumes
      rows = rowsOfCand r s params consumed
      plan = Join m sh.shape sh.preds o.plan i.plan
   in MkCand plan s params consumed rows (deliveredOrder r plan) (joinCost plan m sh.shape probed rows o i)
        (o.fenceChoice ++ i.fenceChoice)

||| Every candidate joining `o` (outer) to `i` (inner).
joinCands : JoinRegion -> Cand -> Cand -> List Cand
joinCands r o i =
  if not (disjoint o.params i.rels) then [] else concatMap byShape (shapes r o.rels i.rels)
  where
    byShape : Shaped -> List Cand
    byShape sh = map (\m => joinWith r m sh o i) (filter (\m => methodViable r m sh.shape o.plan i.plan) joinMethods)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
joinWith : (rg : JoinRegion {r} ip fv n) -> JoinMethod -> Shaped {r} n -> Cand {r} rg -> Cand {r} rg -> Cand {r} rg
joinWith rg m sh o i =
  let s = union o.rels i.rels
      probed = if disjoint i.params o.rels then NotProbed else Probed
      params = without (union o.params i.params) s
      consumed = union (union o.consumed i.consumed) sh.consumes
      rows = rowsOfCand rg s params consumed
      plan = Join m sh.shape sh.preds o.plan i.plan
   in MkCand plan s params consumed rows (sizedOf sh.shape) (deliveredOrder rg plan) (joinCost rg plan m sh.shape probed rows o i)
        (o.fenceChoice ++ i.fenceChoice)
  where
    -- its rows over the work's sizes: an inner join's both sides' (each inner row per outer row, or the product of
    -- two independent sides); a semijoin's or antijoin's outer side's (its inner side only filters); a semijoin run
    -- over its outer side made unique, its inner side's
    sizedOf : JoinShape -> Monomial
    sizedOf ShapeInner = timesMonomial o.sized i.sized
    sizedOf ShapeSemiUniqueOuter = i.sized
    sizedOf _ = o.sized

||| Every candidate joining `o` (outer) to `i` (inner): none where the outer side reads the inner's rows, and none
||| where the join reads an outer row PostgreSQL would not hand it (`paramsReachable`: a join of two relations or more
||| is parameterized only inside a semijoin's or antijoin's inner side, or by its lateral reads), so a relation sought
||| by another's rows joins it first and the tests on it stack above (left-deep), never inside a unit its seek's source
||| joins from outside.
joinCands : (rg : JoinRegion {r} ip fv n) -> Cand {r} rg -> Cand {r} rg -> List (Cand {r} rg)
joinCands {r} rg o i =
  let s = union o.rels i.rels in
  if not (disjoint o.params i.rels) then []
  else if not (paramsReachable rg s (without (union o.params i.params) s)) then []
  else concatMap byShape (shapes rg o.rels i.rels)
  where
    byShape : Shaped {r} n -> List (Cand {r} rg)
    byShape sh = map (\m => joinWith rg m sh o i) (filter (\m => methodViable rg m sh.shape o.plan i.plan) joinMethods)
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

||| The candidate of a given join plan under fence choice `choice`, computed afresh by the same rules the enumeration
||| used: Plan.Select takes a chosen plan's rows, order and cost from here, never from the enumeration's copy.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
candOf : JoinRegion -> List (List PlanCost) -> List (Nat, Nat) -> JoinPlan -> Lookup Cand
candOf r fenceAlts choice (Scan i k) = case accessOf r i k of
  Found a => case filter chosen (leafCand r fenceAlts i k a) of
    [c] => Found c
    _ => Missing
  Missing => Missing
  where
    chosen : Cand -> Bool
    chosen c = all (\fj => elem fj choice) c.fenceChoice
candOf r fenceAlts choice (Join m sh ps o i) =
  case (candOf r fenceAlts choice o, candOf r fenceAlts choice i) of
    (Found co, Found ci) => Found (joinWith r m (MkShaped sh ps (consumesOf sh co ci)) co ci)
    _ => Missing
  where
    consumesOf : JoinShape -> Cand -> Cand -> RelSet
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
candOf : (rg : JoinRegion {r} ip fv n) -> Vect fv (List PlanCost) -> List (Nat, Nat) -> JoinPlan {r} rg -> Lookup (Cand {r} rg)
candOf {r} rg fenceAlts choice (Scan i k) = case filter chosen (leafCand rg fenceAlts i k) of
  [c] => Found c
  _ => Missing
  where
    chosen : Cand {r} rg -> Bool
    chosen c = all (\fj => elem fj choice) c.fenceChoice
candOf {r} rg fenceAlts choice (Join m sh ps o i) =
  case (candOf rg fenceAlts choice o, candOf rg fenceAlts choice i) of
    (Found co, Found ci) => Found (joinWith rg m (MkShaped sh ps (consumesOf sh co ci)) co ci)
    _ => Missing
  where
    consumesOf : JoinShape -> Cand {r} rg -> Cand {r} rg -> RelSet n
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
    consumesOf ShapeInner _ _ = noRels
    consumesOf ShapeSemiUniqueOuter co _ = co.rels
    consumesOf _ _ ci = ci.rels

-- ---------------------------------------------------------------------------------------------------------------
-- The table.

||| The orders worth keeping a costlier plan for: the statement's wanted order and each merge join key's order.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
interestingOrders : JoinRegion -> List (List SortKey)
interestingOrders r =
  (if isNil r.want then [] else [r.want])
  ++ concatMap (\e => if andB e.mergeable (not (isNil e.keys))
                        then [ascending (map fst e.keys), ascending (map snd e.keys)] else []) r.edges

||| The interesting orders a candidate delivers, by their positions.
orderTag : List (List SortKey) -> Cand -> List Nat
orderTag ints c = go 0 ints
  where
    go : Nat -> List (List SortKey) -> List Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
interestingOrders : JoinRegion {r} ip fv n -> List (List (SortKey n))
interestingOrders rg =
  (if isNil rg.want then [] else [rg.want])
  ++ concatMap (\e => case e.equi of
                        HasEquiKeys ks => [ascending (map fst (forget ks)), ascending (map snd (forget ks))]
                        NoEquiKeys => []) rg.edges

||| The interesting orders a candidate delivers, by their positions.
orderTag : {0 rg : JoinRegion {r} ip fv n} -> List (List (SortKey n)) -> Cand {r} rg -> List Nat
orderTag ints c = go 0 ints
  where
    go : Nat -> List (List (SortKey n)) -> List Nat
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
    go _ [] = []
    go k (o :: os) = if isOrderPrefix o c.ordering then k :: go (S k) os else go (S k) os

||| `a` may stand wherever `b` stands: every fact a parent's legality or cost reads of a child is as good for `a`. The
||| relations whose columns it still needs (its parameters) and those it consumed (semijoin and antijoin inner sides;
||| its rows and output relations follow from these and its relation set) are equal; it delivers every interesting order
||| `b` delivers (merge joins and the final sort read nothing else of an order); and it may be a plain merge join's inner
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| side wherever `b` may (a restorable scan).
substitutes : JoinRegion -> List (List SortKey) -> Cand -> Cand -> Bool
substitutes r ints a b =
  andB (a.params == b.params)
    (andB (a.consumed == b.consumed)
      (andB (all (\k => elem k (orderTag ints a)) (orderTag ints b))
        (orB (not (restorableInner r b.plan)) (restorableInner r a.plan))))

compareNats' : List Nat -> List Nat -> Ordering
compareNats' [] [] = EQ
compareNats' [] (_ :: _) = LT
compareNats' (_ :: _) [] = GT
compareNats' (p :: ps) (q :: qs) = case compare p q of
  EQ => compareNats' ps qs
  o => o

||| Cost `x` dominates cost `y` (of a plan `x`'s plan substitutes for): in every parent context the parent over `a` costs no more at the root.
||| Growth and worst rows are combined by monotone maxima (joinGrowthOf, checked case by case in PlanSearchTest, and
||| largerBound under compareBound), so `a` must be no worse in each; the counts (passes, capped work, heap fetches,
||| materializations, method rank) are combined by adding the parent's own, which depend only on facts `substitutes`
||| fixes, and lexicographic order on them is invariant under adding one vector to both, so `a` must be no worse
||| lexicographically; the root compares growth, then worst rows, then the counts, then the structural code, so `a` is
||| no worse there. Where the counts are equal the code must be no greater too, even when growth or worst rows are
||| strictly better: a parent's maxima can erase that advantage and leave the root to the code (prefix-free, so a
||| parent's code orders as its children's do).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| side wherever `b` may (a restorable scan); and its lead rereads under no outer side where `b`'s does not (leadNoWorse:
||| a parent's nested loop prices a rereading lead super-linear).
substitutes : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> Cand {r} rg -> Cand {r} rg -> Bool
substitutes rg ints a b =
  andB (a.params == b.params)
    (andB (a.consumed == b.consumed)
      (andB (all (\k => elem k (orderTag ints a)) (orderTag ints b))
        (andB (orB (not (restorableInner rg b.plan)) (restorableInner rg a.plan)) (leadNoWorse rg a.plan b.plan))))

||| Cost `x` dominates cost `y` (of a plan `x`'s plan substitutes for): in every parent context the parent over `a` costs no more at the root.
||| Growth and worst rows are combined by monotone maxima (joinGrowthOf, checked case by case in PlanSearchTest, and
||| largerBound under compareBound), so `a` must be no worse in each; the work is combined by adding the parent's own
||| and multiplying by a side's rows over the work's sizes (Cand.sized, which `dominates` holds not above), so `a`'s less work
||| (workOrder below) dominates, and more never; work the sizes leave apart (workOrder apart, or the same) falls to the
||| order below, as every cost did before the work, so the frontier keeps no more plans than that order keeps; the counts (passes, capped work,
||| heap fetches, materializations, method rank) are combined by adding the parent's own, which depend only on facts
||| `substitutes` fixes, and lexicographic order on them is invariant under adding one vector to both, so `a` must be no
||| worse lexicographically. The root first drops every plan another outranks (Plan.Node.leastPlan: class, worst rows,
||| work), then compares class, worst rows, the counts and the structural code, so `a` is no worse there. Where the
||| counts are equal the code must be no greater too, even when growth or worst rows are strictly better: a parent's
||| maxima can erase that advantage and leave the root to the code (prefix-free, so a parent's code orders as its
||| children's do).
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
costDominates : PlanCost -> PlanCost -> Bool
costDominates x y =
  andB (growthRank x.growth <= growthRank y.growth)
    (andB (not (compareBound x.worstRows y.worstRows == GT))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      (case compareNats' (tail x) (tail y) of
         LT => True
         GT => False
         EQ => not (compareNats' x.tieBreak y.tieBreak == GT)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (case workOrder x.work y.work of
         SizeBelow => True
         SizeAbove => False
         SizeApart => False
         SizeSame => case compare (tail x) (tail y) of
                LT => True
                GT => False
                EQ => not (compareKey x.tieBreak y.tieBreak == GT)))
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
  where
    tail : PlanCost -> List Nat
    tail c = [c.unboundedPasses, c.cappedWork, c.heapFetches, c.materializations, c.methodRank]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
dominates : Cand -> Cand -> Bool
dominates a b = costDominates a.cost b.cost

||| The exact nondominated frontier: a candidate is kept unless a candidate that substitutes for it dominates it, and
||| it removes those it substitutes for and dominates. Incomparable candidates are both kept.
keepBest : JoinRegion -> List (List SortKey) -> List Cand -> Cand -> List Cand
keepBest r ints cs c =
  if any (\d => andB (substitutes r ints d c) (dominates d c)) cs
    then cs
    else c :: filter (\d => not (andB (substitutes r ints c d) (dominates c d))) cs

||| One csg-cmp pair: every join of its two sides' candidates, both ways round, into the table at their union.
combinePair : JoinRegion -> List (List SortKey) -> TotalMap Integer (List Cand) -> (RelSet, RelSet) -> TotalMap Integer (List Cand)
combinePair r ints m (s1, s2) =
  let c1 = findOr [] s1.mask m
      c2 = findOr [] s2.mask m
      made = concatMap (\a => concatMap (\b => joinCands r a b ++ joinCands r b a) c2) c1
      key = (union s1 s2).mask
   in insertMap key (foldl (keepBest r ints) (findOr [] key m) made) m

pairSize : (RelSet, RelSet) -> Nat
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
dominates : Cand {r} rg -> Cand {r} rg -> Bool
dominates a b = case sizedOrder a.sized b.sized of
  SizeAbove => False
  SizeApart => False
  _ => costDominates a.cost b.cost

||| The exact nondominated frontier: a candidate is kept unless a candidate that substitutes for it dominates it, and
||| it removes those it substitutes for and dominates. Incomparable candidates are both kept.
keepBest : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> List (Cand {r} rg) -> Cand {r} rg -> List (Cand {r} rg)
keepBest rg ints cs c =
  if any (\d => andB (substitutes rg ints d c) (dominates d c)) cs
    then cs
    else c :: filter (\d => not (andB (substitutes rg ints c d) (dominates c d))) cs

||| One csg-cmp pair: every join of its two sides' candidates, both ways round, into the table at their union.
combinePair : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> TotalMap Integer (List (Cand {r} rg)) -> (RelSet n, RelSet n) -> TotalMap Integer (List (Cand {r} rg))
combinePair rg ints m (s1, s2) =
  let c1 = findOr [] (setKey s1) m
      c2 = findOr [] (setKey s2) m
      made = concatMap (\a => concatMap (\b => joinCands rg a b ++ joinCands rg b a) c2) c1
      key = setKey (union s1 s2)
   in insertMap key (foldl (keepBest rg ints) (findOr [] key m) made) m

pairSize : {n : Nat} -> (RelSet n, RelSet n) -> Nat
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
pairSize p = setSize (union (fst p) (snd p))

||| DPhyp's table over one region of at most eight relations: each connected relation set's frontier, `fenceAlts`
||| holding each fence's frontier of plan costs by fence index.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
dphypTable : (r : JoinRegion) -> (0 fits : LeNat (regionWidth r) Grizzle.Plan.Enumerate.joinProblemCap) -> List (List PlanCost) -> TotalMap Integer (List Cand)
dphypTable r _ fenceAlts =
  let n = regionWidth r
      ints = interestingOrders r
      start = foldl (\m, i => insertMap (single i).mask (foldl (keepBest r ints) [] (leafCands r fenceAlts i)) m)
                    emptyMap (natsBelow n)
      pairs = sortBy (\a, b => compare (pairSize a) (pairSize b)) (csgCmpPairs r)
   in foldl (combinePair r ints) start pairs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
dphypTable : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> TotalMap Integer (List (Cand {r} rg))
dphypTable rg _ fenceAlts =
  let ints = interestingOrders rg
      start = foldl (\m, i => insertMap (setKey (single i)) (foldl (keepBest rg ints) [] (leafCands rg fenceAlts i)) m)
                    emptyMap (everyRel n)
      pairs = sortBy (\a, b => compare (pairSize a) (pairSize b)) (csgCmpPairs rg)
   in foldl (combinePair rg ints) start pairs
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

||| DPhyp over one region: the frontier of all its relations. A candidate with parameters left is not a plan of the
||| region.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
dphyp : (r : JoinRegion) -> (0 fits : LeNat (regionWidth r) Grizzle.Plan.Enumerate.joinProblemCap) -> List (List PlanCost) -> List Cand
dphyp r fits fenceAlts =
  filter (\c => isNone c.params) (findOr [] (allRels (regionWidth r)).mask (dphypTable r fits fenceAlts))
=======
dphyp : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> List (Cand {r} rg)
dphyp rg fits fenceAlts =
  filter (\c => isNone c.params) (findOr [] (setKey (allRels n)) (dphypTable rg fits fenceAlts))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
dphyp : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> List (Cand {r} rg)
dphyp rg fits fenceAlts =
  filter (\c => isNone c.params) (findOr [] (setKey (allRels n)) (dphypTable rg fits fenceAlts))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
dphyp : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> List (Cand {r} rg)
dphyp rg fits fenceAlts =
  filter (\c => isNone c.params) (findOr [] (setKey (allRels n)) (dphypTable rg fits fenceAlts))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
dphyp : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> List (Cand {r} rg)
dphyp rg fits fenceAlts =
  filter (\c => isNone c.params) (findOr [] (setKey (allRels n)) (dphypTable rg fits fenceAlts))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Fences.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Merge the clusters meeting `touch` into one when the result holds at most `cap` relations.
mergeTouching : Nat -> RelSet -> List RelSet -> List RelSet
mergeTouching cap touch cs =
  let (hit, rest) = partition (\c => not (disjoint c touch)) cs
      merged = foldl union noRels hit
   in if setSize merged <= cap then merged :: rest else cs

||| An edge is a key edge when one side is one relation whose rows per row of the other are at most one: key and
||| inclusion-dependency chains are clustered first.
isKeyEdge : JoinRegion -> Edge -> Bool
isKeyEdge r e =
  andB (e.kind == JoinInner)
    (orB (andB (setSize e.right == 1) (one (r.rowsOf e.right e.left)))
         (andB (setSize e.left == 1) (one (r.rowsOf e.left e.right))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A cluster of a wide region's relations: one relation, kept in the parent as itself, or several, fenced together.
||| A cluster's relations are the region's own by their type, so no cluster lies past its region.
public export
data Cluster : Nat -> Type where
  Alone : Fin n -> Cluster n
  Together : RelSet n -> Cluster n

||| The relations of a cluster.
export
clusterSet : Cluster n -> RelSet n
clusterSet (Alone i) = single i
clusterSet (Together s) = s

||| Merge the clusters meeting `touch` into one when the result holds at most `cap` relations.
mergeTouching : {n : Nat} -> Nat -> RelSet n -> List (Cluster n) -> List (Cluster n)
mergeTouching cap touch cs =
  let (hit, rest) = partition (\c => not (disjoint (clusterSet c) touch)) cs
      merged = foldl (\a, b => union a (clusterSet b)) (the (RelSet n) noRels) hit
   in case hit of
        (_ :: _ :: _) => if setSize merged <= cap then Together merged :: rest else cs
        _ => cs

||| An edge is a key edge when one side is one relation whose rows per row of the other are at most one: key and
||| inclusion-dependency chains are clustered first.
isKeyEdge : {n : Nat} -> JoinRegion {r} ip fv n -> Edge {r} n -> Bool
isKeyEdge rg e =
  andB (e.kind == JoinInner)
    (orB (andB (setSize e.right == 1) (one (rg.rowsOf e.right e.left)))
         (andB (setSize e.left == 1) (one (rg.rowsOf e.left e.right))))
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
  where
    one : CardBound -> Bool
    one b = andB (isConstantBound b) (b.factor <= 1)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The clusters of a wide region: each semijoin's and antijoin's inner side kept whole, then key edges, then the other
||| inner edges, each merging the clusters it touches while they fit; if no edge merges (a disconnected region), the
||| first `cap` relations are merged, so every round shrinks the region.
clusters : Nat -> JoinRegion -> List RelSet
clusters cap r =
  let n = regionWidth r
      es = properEdges r.edges
      start = map single (natsBelow n)
      sides = foldl (\cs, e => if e.kind == JoinInner then cs else mergeTouching cap e.right cs) start es
      keyed = foldl (\cs, e => mergeTouching cap (union e.left e.right) cs) sides (filter (isKeyEdge r) es)
      joined = foldl (\cs, e => if e.kind == JoinInner then mergeTouching cap (union e.left e.right) cs else cs)
                     keyed es
      ordered = sortBy (\a, b => compare (lookupOr 0 (leastMember a)) (lookupOr 0 (leastMember b))) joined
   in if length ordered < n then ordered
      else fromMembers (take cap (natsBelow n)) :: map single (drop cap (natsBelow n))

||| The position of the first element satisfying `p`.
positionWhere : (a -> Bool) -> List a -> Lookup Nat
positionWhere p = go 0
  where
    go : Nat -> List a -> Lookup Nat
    go _ [] = Missing
    go k (x :: xs) = if p x then Found k else go (S k) xs

||| Where relation `i` of the old region lands in the new one: its cluster's position.
landing : Nat -> List RelSet -> Nat -> Nat
landing n cs i = lookupOr 0 (positionWhere (member i) cs)

||| Map a set of old relations to the set of their landings.
landSet : Nat -> List RelSet -> RelSet -> RelSet
landSet n cs s = fromMembers (map (landing n cs) (membersBelow n s))

||| The old relations a set of new relations stands for.
expandSet : List RelSet -> RelSet -> RelSet
expandSet cs s = foldl union noRels (map snd (filter (\kc => member (fst kc) s) (zip (natsBelow (length cs)) cs)))

||| Position of old relation `i` among the members `ms` of a cluster.
inside : List Nat -> Nat -> Nat
inside ms i = lookupOr 0 (positionWhere (== i) ms)

reCol : (Nat -> Nat) -> ColRef -> ColRef
reCol f c = { rel := f c.rel } c

reKey : (Nat -> Nat) -> SortKey -> SortKey
reKey f k = { column := reCol f k.column } k

reEdge : (Nat -> Nat) -> (RelSet -> RelSet) -> Edge -> Edge
reEdge f fs e = { left := fs e.left, right := fs e.right, keys := map (\kv => (reCol f (fst kv), reCol f (snd kv))) e.keys } e

reAccess : (Nat -> Nat) -> (RelSet -> RelSet) -> Access -> Access
reAccess f fs a = { needs := fs a.needs, order := map (reKey f) a.order } a

||| Why a region could not be fenced: a relation of a materialized fence whose every planned access reads a relation
||| outside the fence (it needs a lateral fence its boundary edges do not admit); two exposed columns of one name (an
||| occurrence exposing one column twice).
public export
data FenceRefusal = NoAccessInsideFence Nat | ExposedTwice String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The clusters of a wide region, ordered by their least relations: each semijoin's and antijoin's inner side kept
||| whole, then key edges, then the other inner edges, each merging the clusters it touches while they fit, and only
||| while the region is still wider than `cap` clusters: a relation the parent can hold as itself stays one, so no fence
||| is laid that the width does not need (a fenced join is one more pass over its rows, a CTE written and read). If no
||| edge merges (a disconnected region), the first `cap` relations are merged, so every round shrinks the region.
clusters : {n : Nat} -> Nat -> JoinRegion {r} ip fv n -> List (Cluster n)
clusters cap rg =
  let es = rg.edges
      start = map Alone (everyRel n)
      sides = foldl (\cs, e => if e.kind == JoinInner then cs else narrow e.right cs) start es
      keyed = foldl (\cs, e => narrow (union e.left e.right) cs) sides (filter (isKeyEdge rg) es)
      joined = foldl (\cs, e => if e.kind == JoinInner then narrow (union e.left e.right) cs else cs)
                     keyed es
      -- Disjoint clusters order by their least members exactly as by their member lists.
      ordered = sortBy (\a, b => compare (members (clusterSet a)) (members (clusterSet b))) joined
   in if length ordered < n then ordered
      else Together (fromMembers (take cap (everyRel n))) :: map Alone (drop cap (everyRel n))
  where
    -- the clusters `touch` meets merged, while the region is wider than the cap
    narrow : RelSet n -> List (Cluster n) -> List (Cluster n)
    narrow touch cs = if length cs <= cap then cs else mergeTouching cap touch cs

||| The position of the first element satisfying `p`.
findFin : (a -> Bool) -> Vect m a -> Lookup (Fin m)
findFin _ [] = Missing
findFin p (x :: xs) = if p x then Found FZ else mapLookup FS (findFin p xs)

||| Why a region could not be fenced: a relation of a materialized fence whose every planned access reads a relation
||| outside the fence (it needs a lateral fence its boundary edges do not admit; never a tested fence's, which keeps
||| every access, buildFence); two exposed columns of one name (an occurrence exposing one column twice); a relation
||| no cluster holds, or a column read inside a fence of a relation
||| outside it (each an internal error: the clusters partition the region, and a fence's edges, accesses and
||| predicates read its own relations); a round over a region past the cap that left it no narrower; a fence whose
||| kept accesses leave one of its relations unreached (no plan of its region reaches it: `reached`).
public export
data FenceRefusal : Type where
  NoAccessInsideFence : Nat -> FenceRefusal
  ||| The fence's relations (by their positions in the region) no access of the fence's reaches.
  FenceUngrounded : List Nat -> FenceRefusal
  ExposedTwice : AttrName -> FenceRefusal
  PositionalNameRefused : Bits32 -> Nat -> FenceRefusal
  UnclusteredRelation : Nat -> FenceRefusal
  OutsideItsCluster : Nat -> FenceRefusal
  FencingStalled : Nat -> FenceRefusal
  FenceTooWide : Nat -> FenceRefusal
  ||| An edge whose relations all landed on one parent relation (an internal error: an edge inside one cluster leaves
  ||| the parent).
  EdgeSidesMet : List Nat -> FenceRefusal

||| Where each relation of the region lands in the parent: its cluster's position, one table built once.
landingOf : {n : Nat} -> Vect m (Cluster n) -> Either FenceRefusal (Vect n (Fin m))
landingOf cs =
  traverse (\i => case findFin (\c => member i (clusterSet c)) cs of
                    Found j => Right j
                    Missing => Left (UnclusteredRelation (finToNat i)))
           (Data.Vect.allFins n)

||| The parent's relations a set of the region's meets.
landSet : {m : Nat} -> Vect m (Cluster n) -> RelSet n -> RelSet m
landSet cs s = fromMembers (filter (\j => not (disjoint (clusterSet (index j cs)) s)) (everyRel m))

||| The region's relations a set of the parent's stands for.
expandSet : {m : Nat} -> Vect m (Cluster n) -> RelSet m -> RelSet n
expandSet cs s = foldl union noRels (map (\j => clusterSet (index j cs)) (members s))

||| A renumbering of one region's relations into another's: total (a landing) or refused where a relation has no
||| position (a fence's renumbering of a relation outside it).
Renumber : Nat -> Nat -> Type
Renumber n m = Fin n -> Either FenceRefusal (Fin m)

reCol : Renumber n m -> ColRef n -> Either FenceRefusal (ColRef m)
reCol f c = map (\rg => MkColRef rg c.occurrence c.col) (f c.rel)

reKey : Renumber n m -> SortKey n -> Either FenceRefusal (SortKey m)
reKey f k = case k.term of
  SortColumn c => map (\c' => MkSortKey (SortColumn c') k.dir) (reCol f c)
  SortOutput l => Right (MkSortKey (SortOutput l) k.dir)

reSide : Renumber n m -> (RelSet n -> RelSet m) -> Side n -> Either FenceRefusal (Side m)
reSide f fs s = map (\a => MkSide a (fs s.rest)) (f s.first)

reKeys : Renumber n m -> EquiKeys n -> Either FenceRefusal (EquiKeys m)
reKeys _ NoEquiKeys = Right NoEquiKeys
reKeys f (HasEquiKeys ks) = map HasEquiKeys (traverse (\kv => [| MkPair (reCol f (fst kv)) (reCol f (snd kv)) |]) ks)

reEdge : Renumber n m -> (RelSet n -> RelSet m) -> Edge {r} n -> Either FenceRefusal (Edge {r} m)
reEdge f fs (InnerEdge l rg p k) = [| InnerEdge (reSide f fs l) (reSide f fs rg) (pure p) (reKeys f k) |]
reEdge f fs (SemiEdge l rg p k) = [| SemiEdge (reSide f fs l) (reSide f fs rg) (pure p) (reKeys f k) |]
reEdge f fs (AntiEdge l rg p k) = [| AntiEdge (reSide f fs l) (reSide f fs rg) (pure p) (reKeys f k) |]
reEdge f fs (LateralEdge k l rg) = [| (\a, b => LateralEdge k a b) (reSide f fs l) (reSide f fs rg) |]
reEdge f fs (CrossEdge l rg) = [| CrossEdge (reSide f fs l) (reSide f fs rg) |]

reAccess : (g : Fin a -> Fin b) -> Renumber n m -> (RelSet n -> RelSet m) -> Access {r} ip n source
           -> Either FenceRefusal (Access {r} ip m (liftSource g source))
reAccess g f fs x = map (MkAccess (liftScan g x.scan) (fs x.needs) x.visits) (traverse (reKey f) x.order)

neTraverse : (a -> Either e b) -> NonEmpty a -> Either e (NonEmpty b)
neTraverse f (MkNonEmpty x xs) = [| MkNonEmpty (f x) (traverse f xs) |]

||| A relation of the region read in another (the parent, or a fence), its accesses renumbered and its source read
||| at the other's fences (`g`, each fence's position there).
reRel : (g : Fin a -> Fin b) -> Renumber n m -> (RelSet n -> RelSet m) -> (rr : RegionRel {r} ip a n)
        -> NonEmpty (Access {r} ip n rr.source) -> Either FenceRefusal (RegionRel {r} ip b m)
reRel g f fs rr as = map (MkRegionRel (liftSource g rr.source) rr.heading rr.columns) (neTraverse (reAccess g f fs) as)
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

||| A region partitioned: its problem, whose top region has the region's rows kind and output heading (each round
||| builds the parent over the region's own), or the refusal.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data FenceResult : JoinRegion -> Type where
  Fenced : (p : Problem) -> (0 kind : p.top.rowsKind = r.rowsKind) -> (0 out : p.top.output = r.output) -> FenceResult r
  FenceRefused : FenceRefusal -> FenceResult r

||| One round's parent region, with the region's rows kind and output heading, and the fences so far.
record Round (r : JoinRegion) where
  constructor MkRound
  parent : JoinRegion
  0 kind : parent.rowsKind = r.rowsKind
  0 out : parent.output = r.output
  fences : List Fence

||| A fence's output attributes: each exposed column named by its occurrence and column, typed by its relation's
||| heading (columns are in the heading's attribute order).
exposedAttributes : RegionRel -> List Attribute
exposedAttributes rr =
  zipWith (\col, at => MkAttribute (show (fst col) ++ "_" ++ identText (snd col)) at.attributeTy)
          rr.columns rr.heading.attributes

||| The occurrences and columns a fenced relation exposes.
exposedOf : RegionRel -> List (Bits32, SqlIdent)
exposedOf rr = rr.columns

||| A cluster made a fence: the fence, its relation in the parent, and the boundary edges a lateral fence applies
||| inside itself (they leave the parent).
record Built where
  constructor MkBuilt
  fence : Fence
  parentRel : RegionRel
  inlined : List Edge

traverseEither : (a -> Either e b) -> List a -> Either e (List b)
traverseEither _ [] = Right []
traverseEither f (x :: xs) = case f x of
  Left err => Left err
  Right y => case traverseEither f xs of
    Left err => Left err
    Right ys => Right (y :: ys)

||| A boundary edge's side inside the cluster `c` and its side outside.
probeSide : RelSet -> Edge -> (RelSet, RelSet)
probeSide c e =
  if andB (subsetOf e.right c) (disjoint e.left c) then (e.right, e.left) else (e.left, e.right)

||| A lateral fence needs every boundary edge to be an inner edge from outside relations to one relation inside whose
||| rows per binding of the outside side are bounded (a keyed probe per outer row).
lateralAdmits : JoinRegion -> List RelSet -> RelSet -> List Edge -> Bool
lateralAdmits r cs c boundary =
  andB (not (isNil boundary)) (all admits boundary)
  where
    ||| A provider stays a relation of its own in the parent (never a fence), so no two fences can each be the other's
    ||| provider.
    singletonCluster : Nat -> Bool
    singletonCluster p = any (\cl => andB (member p cl) (setSize cl == 1)) cs

    admits : Edge -> Bool
    admits e =
      let sides = probeSide c e
       in andB (e.kind == JoinInner)
            (andB (setSize (fst sides) == 1)
              (andB (disjoint (snd sides) c)
                (andB (all singletonCluster (members (snd sides))) (isBounded (r.rowsOf (fst sides) (snd sides))))))


||| Fence cluster `c` (relations of `r`) as fence index `k` named `nm`: materialized when its rows are bounded alone
||| (key-bound), lateral when every boundary edge is a keyed probe from outside, else materialized with its boundary
||| edges joined in the parent. A lateral fence's providers are recorded in the parent's relations.
buildFence : JoinRegion -> List RelSet -> Nat -> Bits32 -> RelSet -> Either FenceRefusal Built
buildFence r cs k nm c =
  case traverseEither innerRel ms of
    Left why => Left why
    Right rels => case mkHeading r.output.relation (concatMap exposedAttributes rels) of
     AttributeTwice name => Left (ExposedTwice name)
     HeadingOk heading =>
      let region = MkJoinRegion
                     heading
                     (\s, p => r.rowsOf (lift s) (union (lift p) providers))
                     rels
                     (map (reEdge into intoSet) within)
                     innerLocals [] [] AllRows BagRows
          exposes = concatMap exposedOf rels
          kind = if lateral then LateralOffsetZero else MaterializedCte
          scan = MkAccess (FencedScan k) FenceOk WholeRows (landSet n cs providers) (r.rowsOf c providers) []
       in Right (MkBuilt (MkFence kind nm region exposes)
                         (MkRegionRel (FencedRel k) region.output exposes (MkNonEmpty scan []))
                         (if lateral then boundary else []))
  where
    n : Nat
    n = regionWidth r

    ms : List Nat
    ms = membersBelow n c

    into : Nat -> Nat
    into = inside ms

    intoSet : RelSet -> RelSet
    intoSet s = fromMembers (map into (membersBelow n (inter s c)))

    lift : RelSet -> RelSet
    lift s = fromMembers (map (\j => lookupOr 0 (indexList j ms)) (members s))

    edgesNow : List Edge
    edgesNow = properEdges r.edges

    within : List Edge
    within = filter (\e => subsetOf (union e.left e.right) c) edgesNow

    boundary : List Edge
    boundary = filter (\e => let es = union e.left e.right
                              in andB (not (disjoint es c)) (not (subsetOf es c))) edgesNow

    lateral : Bool
    lateral = andB (not (isBounded (r.rowsOf c noRels))) (lateralAdmits r cs c boundary)

    providers : RelSet
    providers = if lateral then foldl (\acc, e => union acc (snd (probeSide c e))) noRels boundary else noRels

    keepAccess : Access -> Bool
    keepAccess a = subsetOf a.needs (union c providers)

    innerRel : Nat -> Either FenceRefusal RegionRel
    innerRel i = case indexList i r.rels of
      Found rr => case neFromList (filter keepAccess (neToList rr.accesses)) of
        HasElements kept => Right ({ accesses := neMap (reAccess into intoSet) kept } rr)
        EmptyList => Left (NoAccessInsideFence i)
      Missing => Left (NoAccessInsideFence i)

    lateralLocals : List LocalPred
    lateralLocals =
      if lateral
        then concatMap (\e => map (\p => MkLocalPred p (into (lookupOr 0 (leastMember (fst (probeSide c e))))))
                                  (edgePreds e.pred)) boundary
        else []

    innerLocals : List LocalPred
    innerLocals = map (\l => { rel := into l.rel } l) (filter (\l => member l.rel c) r.locals) ++ lateralLocals

||| A lateral fence's reference to its providers, as an edge applying no predicate, so the enumeration joins the
||| fence only below them.
lateralEdge : Nat -> RegionRel -> FenceKind -> List Edge
lateralEdge pos rr LateralOffsetZero =
  map (\p => MkEdge JoinInner (single p) (single pos) LateralReference [] False False False)
      (members rr.accesses.neHead.needs)
lateralEdge _ _ MaterializedCte = []

||| The parent's relations, fences, inlined boundary edges and lateral reference edges, laid out from the clusters: a
||| singleton cluster keeps its relation, a larger one becomes a fence.
record Laid where
  constructor MkLaid
  fences : List Fence
  rels : List RegionRel
  inlined : List Edge
  lateral : List Edge

layClusters : Bits32 -> JoinRegion -> List RelSet -> Nat -> List RelSet -> Laid -> Either FenceRefusal Laid
layClusters _ _ _ _ [] acc = Right acc
layClusters firstName r cs fencesBefore (c :: rest) acc =
  let n = regionWidth r
      relOfCluster = case leastMember c of
                       Found i => indexList i r.rels
                       Missing => Missing
   in if setSize c == 1
        then case relOfCluster of
               Found rr => layClusters firstName r cs fencesBefore rest
                             ({ rels := acc.rels ++ [{ accesses := neMap (reAccess (landing n cs) (landSet n cs)) rr.accesses } rr] } acc)
               Missing => layClusters firstName r cs fencesBefore rest acc
        else let k = fencesBefore + length acc.fences
              in case buildFence r cs k (firstName + fromInteger (natToInteger k)) c of
                   Left why => Left why
                   Right b => layClusters firstName r cs fencesBefore rest
                                (MkLaid (acc.fences ++ [b.fence]) (acc.rels ++ [b.parentRel]) (acc.inlined ++ b.inlined)
                                        (acc.lateral ++ lateralEdge (length acc.rels) b.parentRel b.fence.kind))

||| One round: the region over its clusters, a fence per cluster of two or more relations, the edges inside a
||| cluster and those a lateral fence applies leaving the parent, each lateral fence joined to its providers.
fenceRound : Bits32 -> (r : JoinRegion) -> List Fence -> Either FenceRefusal (Round r)
fenceRound firstName r done =
  case layClusters firstName r cs (length done) cs (MkLaid [] [] [] []) of
    Left why => Left why
    Right laid =>
      let inlinedPreds = concatMap (\e => edgePreds e.pred) laid.inlined
          kept = filter (\e => andB (not (insideOne e)) (not (any (\p => elem p inlinedPreds) (edgePreds e.pred))))
                        (properEdges r.edges)
       in Right (MkRound (MkJoinRegion r.output
                            (\s, p => r.rowsOf (expandSet cs s) (expandSet cs p))
                            laid.rels
                            (map (apart . reEdge (landing n cs) (landSet n cs)) kept ++ laid.lateral)
                            (map (\l => { rel := landing n cs l.rel } l) (filter singletonLocal r.locals))
                            r.constants
                            (map (reKey (landing n cs)) r.want) r.limit r.rowsKind)
                         Refl Refl (done ++ laid.fences))
  where
    n : Nat
    n = regionWidth r

    cs : List RelSet
    cs = clusters joinProblemCap r

    ||| An edge inside one cluster leaves the parent (its fence applies it).
    insideOne : Edge -> Bool
    insideOne e = any (\c => andB (setSize c > 1) (subsetOf (union e.left e.right) c)) cs

    ||| A landed hyperedge whose sides meet in one fence keeps only the right side's relations on the right, so it still
    ||| connects (its predicate is applied where all its relations meet).
    apart : Edge -> Edge
    apart e = { left := without e.left e.right } e

    singletonLocal : LocalPred -> Bool
    singletonLocal l = any (\c => andB (setSize c == 1) (member l.rel c)) cs

||| Split a region into join problems of at most eight relations. Each round fences clusters (key chains first) and
||| shrinks the region, so the region's width bounds the rounds. `firstName` is the first plan name ordinal free in
||| the statement.
export
partitionFences : (firstName : Bits32) -> (r : JoinRegion) -> FenceResult r
partitionFences firstName r0 = rounds (S (regionWidth r0)) r0 []
  where
    carry : {0 r, r' : JoinRegion} -> (0 k : r'.rowsKind = r.rowsKind) -> (0 o : r'.output = r.output) -> FenceResult r' ->
            FenceResult r
    carry k o (Fenced p pk po) = Fenced p (trans pk k) (trans po o)
    carry _ _ (FenceRefused why) = FenceRefused why

    rounds : Nat -> (r : JoinRegion) -> List Fence -> FenceResult r
    rounds Z r fs = Fenced (MkProblem r fs) Refl Refl
    rounds (S fuel) r fs =
      if regionWidth r <= joinProblemCap
        then Fenced (MkProblem r fs) Refl Refl
        else case fenceRound firstName r fs of
               Left why => FenceRefused why
               Right rd => carry rd.kind rd.out (rounds fuel rd.parent rd.fences)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data FenceResult : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> JoinRegion {r} ip fv n -> Type where
  Fenced : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> (p : Problem {r} ip) -> (0 kind : p.top.rowsKind = rg.rowsKind) -> (0 out : p.top.output = rg.output) -> FenceResult {r} rg
  FenceRefused : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> FenceRefusal -> FenceResult {r} rg

||| One round's parent region, of its own width, reading the fences laid so far (its own `laid` of them), with the
||| region's rows kind and output heading.
record Round {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} (rg : JoinRegion {r} ip fv n) where
  constructor MkRound
  {laid : Nat}
  {width : Nat}
  parent : JoinRegion {r} ip laid width
  0 kind : parent.rowsKind = rg.rowsKind
  0 out : parent.output = rg.output
  fences : Tele (Fence {r} ip) laid

||| A fence's output attributes: each exposed column named by its occurrence and its position in the occurrence's
||| heading, `o<occurrence>_<position>` (as Logical.Typing's binding names, a<atom>_<position>), never by the author's
||| attribute name, so no attribute of any length can push a fence column past PostgreSQL's 63 bytes: a positional name
||| is at most 32 bytes (a 10-digit occurrence, a 20-digit position). Typed by its relation's heading (columns are in the
||| heading's attribute order). A positional name the name rule refuses is an internal error.
exposedAttributes : RegionRel {r} ip fv n -> Either FenceRefusal (List (Attribute r))
exposedAttributes {r} rr =
  traverse (\(j, (col, at)) => named (fst col).occNumber j at) (zip (natsBelow (length rr.columns)) (zip rr.columns rr.heading.attributes))
  where
    named : Bits32 -> Nat -> (Attribute r) -> Either FenceRefusal (Attribute r)
    named occ j at = case userName ("o" ++ show occ ++ "_" ++ show j) of
      IsUserName u => Right (MkAttribute (Authored u) at.attributeTy)
      NotUserName _ _ => Left (PositionalNameRefused occ j)

||| A cluster made a fence: the fence, its relation in the parent, the predicates of the boundary edges a lateral or
||| tested fence applies inside itself (they leave the parent), and the parent's reference edges to the fence at its
||| position there: a lateral fence's to each provider, a tested fence's one test of its providers, a materialized
||| fence's none.
record Built {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (lv : Nat) (m : Nat) where
  constructor MkBuilt
  fence : Fence {r} ip lv
  needs : RelSet m
  visits : CardBound
  inlined : List (PredRef r)
  reference : Fin m -> List (Edge {r} m)

||| A boundary edge read as a keyed probe from outside: the one relation inside it probes, and the relations outside
||| whose columns bind the probe.
record Probe {0 r : Roster} (n : Nat) where
  constructor MkProbe
  inside : Fin n
  outside : RelSet n
  edge : Edge {r} n

||| An edge that applies something across a cluster's boundary: a predicate (an inner join's, a semijoin's or an
||| antijoin's test) or a lateral reference (a builtin reading the relations below it). A cross edge (Plan.Rel's
||| crossing of components no predicate connects) applies nothing and reads no column, so it bounds no cluster: it has
||| no `Applies`, and a fence's form is decided over the edges that have one alone.
public export
data Applies : Edge {r} n -> Type where
  AppliesInner : Applies (InnerEdge l rg p k)
  AppliesSemi : Applies (SemiEdge l rg p k)
  AppliesAnti : Applies (AntiEdge l rg p k)
  AppliesLateral : Applies (LateralEdge j l rg)

||| What an edge applies across a boundary, where it applies anything.
export
appliesOf : (e : Edge {r} n) -> Lookup (Applies e)
appliesOf (InnerEdge _ _ _ _) = Found AppliesInner
appliesOf (SemiEdge _ _ _ _) = Found AppliesSemi
appliesOf (AntiEdge _ _ _ _) = Found AppliesAnti
appliesOf (LateralEdge _ _ _) = Found AppliesLateral
appliesOf (CrossEdge _ _) = Missing

||| A boundary edge of a cluster: an edge touching the cluster and leaving it, that applies something across it.
public export
record Bounding {0 r : Roster} (n : Nat) where
  constructor MkBounding
  edge : Edge {r} n
  0 applies : Applies edge

||| A cluster's boundary: each edge applying something (Applies) that touches the cluster `c` and leaves it.
export
boundaryOf : RelSet n -> List (Edge {r} n) -> List (Bounding {r} n)
boundaryOf c es = concatMap bounding es
  where
    bounding : Edge {r} n -> List (Bounding {r} n)
    bounding e = let es' = union e.left e.right in
      if andB (not (disjoint es' c)) (not (subsetOf es' c))
        then (case appliesOf e of
                Found a => [MkBounding e a]
                Missing => [])
        else []

||| The relations of a fence's region its own accesses reach: a relation is reached by an access whose needs inside
||| the fence are all reached (its needs outside it were dropped, or are its providers', bound by its reference), so a
||| region every relation of which is reached has a leaf DPhyp starts from and a plan of every relation. Each step
||| reaches at least one more relation or none ever again, so `k` steps reach every one there is.
export
reached : {k : Nat} -> Vect k (RegionRel {r} ip lv k) -> RelSet k
reached rels = go k noRels
  where
    step : RelSet k -> RelSet k
    step s = fromMembers (filter (\i => any (\a => subsetOf a.needs s) (neToList (index i rels).accesses)) (everyRel k))
    go : Nat -> RelSet k -> RelSet k
    go Z s = s
    go (S f) s = go f (step s)

||| How a cluster is fenced: tested, the cluster an existence test's whole inner side (its one boundary edge the test,
||| whose join, outer side and predicate it carries); lateral, every boundary edge a keyed probe from outside; or
||| materialized.
data FenceForm : {0 r : Roster} -> Nat -> Type where
  TestedForm : JoinType -> (outer : Side n) -> PredRef r -> FenceForm {r} n
  LateralForm : List1 (Probe {r} n) -> FenceForm {r} n
  MaterializedForm : FenceForm {r} n

||| The cluster `c` as the whole inner side of the existence test `e`, its outer side outside it: the test's join, its
||| outer side and its predicate.
testedBy : RelSet n -> Edge {r} n -> Lookup (JoinType, Side n, PredRef r)
testedBy c (SemiEdge l i p _) = if andB (sideSet i == c) (disjoint (sideSet l) c) then Found (JoinSemi, l, p) else Missing
testedBy c (AntiEdge l i p _) = if andB (sideSet i == c) (disjoint (sideSet l) c) then Found (JoinAnti, l, p) else Missing
testedBy _ _ = Missing

||| A boundary edge's side inside the cluster `c` and its side outside.
probeSide : RelSet n -> Edge {r} n -> (RelSet n, RelSet n)
probeSide c e =
  if andB (subsetOf e.right c) (disjoint e.left c) then (e.right, e.left) else (e.left, e.right)

||| A boundary edge as a lateral fence's probe: an inner edge from outside relations to one relation inside whose rows
||| per binding of the outside side are bounded (a keyed probe per outer row). A provider stays a relation of its own
||| in the parent (never a fence), so no two fences can each be the other's provider.
probeOf : {n : Nat} -> JoinRegion {r} ip fv n -> List (Cluster n) -> RelSet n -> Edge {r} n -> Lookup (Probe {r} n)
probeOf rg cs c e =
  let (ins, out) = probeSide c e
   in if andB (e.kind == JoinInner)
           (andB (disjoint out c) (andB (all aloneIn (members out)) (isBounded (rg.rowsOf ins out))))
        then mapLookup (\i => MkProbe i out e) (onlyMember ins)
        else Missing
  where
    aloneIn : Fin n -> Bool
    aloneIn p = any (\cl => case cl of
                              Alone q => q == p
                              Together _ => False) cs

probesOf : List (Lookup a) -> Lookup (List a)
probesOf [] = Found []
probesOf (Missing :: _) = Missing
probesOf (Found x :: xs) = mapLookup (x ::) (probesOf xs)

||| Fence the cluster of relations `ms` (ascending; `c` as a set) of `r` as the fence after the `lv` laid (the region's own
||| fences at `lift`), named `nm`, its relations landing in the parent at `land`: tested when it is an existence test's
||| whole inner side (its one boundary edge the test), materialized when its rows are bounded alone (key-bound),
||| lateral when every boundary edge is a keyed probe from outside, else materialized with its boundary edges joined in
||| the parent. A lateral or tested fence's providers are recorded in the parent's relations. A tested fence's
||| providers are its test's outer side and every relation outside it an access of its relations reads, so it keeps
||| every access of every relation (a test's inner side is keyed by its outer row): no relation of it is left without
||| one.
buildFence : {n, m, k, lv : Nat} -> JoinRegion {r} ip fv n -> List (Cluster n) -> Vect m (Cluster n) -> Vect n (Fin m) -> (Fin fv -> Fin lv)
             -> PlanName -> Vect k (Fin n) -> Either FenceRefusal (Built {r} ip lv m)
buildFence {r} rg cl cs land lift nm ms =
  case traverse innerRel ms of
    Left why => Left why
    Right rels => case the (Either FenceRefusal (as : List (Attribute r) ** HeadingCheck r as)) (map (\as => (as ** mkHeading as)) (map concat (traverse exposedAttributes (shown rels)))) of
     Left why => Left why
     Right (_ ** AttributeTwice name) => Left (ExposedTwice name)
     Right (_ ** HeadingOk heading _) =>
      case ( traverse (reEdge into (restrictTo ms)) within
           , traverse (\l => map (MkLocalPred l.pred) (into l.rel)) (filter (\l => member l.rel c) rg.locals)
           , applied ) of
        (Left why, _, _) => Left why
        (_, Left why, _) => Left why
        (_, _, Left why) => Left why
        (Right inner, Right own, Right (probing, testing)) =>
          let region = MkJoinRegion
                         heading
                         (\s, p => rg.rowsOf (mapSet (\j => index j ms) s) (union (mapSet (\j => index j ms) p) providers))
                         rels (inner ++ testing) (own ++ probing) [] [] [] AllRows BagRows
              exposes = concatMap exposedOf (shown rels)
           in case checkBool (k <= joinProblemCap) of
                IsFalse _ => Left (FenceTooWide k)
                IsTrue fits => case members (without (allRels k) (reached rels)) of
                  -- no plan of the fence's region starts anywhere: refused here, never an empty frontier
                  (u :: us) => Left (FenceUngrounded (map (\j => finToNat (index j ms)) (u :: us)))
                  [] => Right (MkBuilt (MkFence kind nm (RegionBody region fits) exposes) (landSet cs providers)
                                       (rg.rowsOf c providers) inlined reference)
  where
    c : RelSet n
    c = fromMembers (toList ms)

    into : Renumber n k
    into i = case findFin (== i) ms of
      Found j => Right j
      Missing => Left (OutsideItsCluster (finToNat i))

    exposedOf : RegionRel {r} ip lv k -> List (OccId, SqlIdent)
    exposedOf rr = rr.columns

    edgesNow : List (Edge {r} n)
    edgesNow = rg.edges

    within : List (Edge {r} n)
    within = filter (\e => subsetOf (union e.left e.right) c) edgesNow

    -- the relations whose rows the fence's rows are: every one but those on a semijoin's or antijoin's inner side inside
    -- it (read only by its EXISTS or NOT EXISTS, never in the fence's FROM), so it exposes their columns alone
    shown : Vect k (RegionRel {r} ip lv k) -> List (RegionRel {r} ip lv k)
    shown rels = map snd (filter (\ir => not (any (\e => andB (not (e.kind == JoinInner)) (member (fst ir) e.right)) within))
                                 (zip (toList ms) (toList rels)))

    -- the edges applying something across the cluster: a cross edge, applying nothing, never one (boundaryOf)
    boundary : List (Bounding {r} n)
    boundary = boundaryOf c edgesNow

    probed : List (Bounding {r} n) -> FenceForm {r} n
    probed es = if isBounded (rg.rowsOf c noRels) then MaterializedForm
                else case probesOf (map (\b => probeOf rg cl c b.edge) es) of
                       Found (p :: ps) => LateralForm (p ::: ps)
                       _ => MaterializedForm

    form : FenceForm {r} n
    form = case boundary of
      [] => MaterializedForm
      [b] => case testedBy c b.edge of
        Found (j, outer, p) => TestedForm j outer p
        Missing => probed [b]
      es => probed es

    kind : FenceKind
    kind = case form of
      TestedForm _ _ _ => TestedOffsetZero
      LateralForm _ => LateralOffsetZero
      MaterializedForm => MaterializedCte

    -- every relation outside the cluster an access of its relations reads
    readOutside : RelSet n
    readOutside = without (foldl (\acc, i => foldl (\a, x => union a x.needs) acc (neToList (index i rg.rels).accesses))
                                 noRels (toList ms)) c

    providers : RelSet n
    providers = case form of
      TestedForm _ outer _ => union (sideSet outer) readOutside
      LateralForm ps => foldl (\acc, p => union acc p.outside) noRels (forget ps)
      MaterializedForm => noRels

    inlined : List (PredRef r)
    inlined = case form of
      TestedForm _ _ p => [p]
      LateralForm ps => concatMap (\p => edgePreds p.edge) (forget ps)
      MaterializedForm => []

    -- the parent's reference to the fence at its position there
    reference : Fin m -> List (Edge {r} m)
    reference pos = case form of
      TestedForm j outer _ => [LateralEdge j (MkSide (index outer.first land) (landSet cs providers)) (MkSide pos noRels)]
      LateralForm _ => map (\p => LateralEdge JoinInner (MkSide p noRels) (MkSide pos noRels)) (members (landSet cs providers))
      MaterializedForm => []

    -- whether predicate `p` reads a column of relation `i`
    readsOf : PredRef r -> Fin n -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    readsOf p i = any (\ro => any (\col => fst col == fst ro) (index i rg.rels).columns) p.spell.reads
=======
    readsOf p i = any (\ro => any (\col => fst col == fst ro) (index i rg.rels).columns) (predReads p.spell)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    readsOf p i = any (\ro => any (\col => fst col == fst ro) (index i rg.rels).columns) (predReads p.spell)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    readsOf p i = any (\ro => any (\col => fst col == fst ro) (index i rg.rels).columns) (predReads p.spell)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    -- a tested fence's test, applied inside it over the relations of the fence it reads (every one where it reads none):
    -- on its relation where it reads one, else as an inner edge among them, its outer columns its providers'
    testInside : PredRef r -> Either FenceRefusal (List (LocalPred {r} k), List (Edge {r} k))
    testInside p =
      let reading = filter (\j => readsOf p (index j ms)) (everyRel k) in
      case the (List (Fin k)) (if isNil reading then everyRel k else reading) of
        [] => Left (EdgeSidesMet [p.ord])
        [j] => Right ([MkLocalPred p j], [])
        (j :: j' :: js) => Right ([], [InnerEdge (MkSide j (fromMembers (Data.List1.init (j' ::: js)))) (MkSide (Data.List1.last (j' ::: js)) noRels) p NoEquiKeys])

    -- the boundary predicates a lateral or tested fence applies inside itself: a lateral fence's on the relation each
    -- probes, a tested fence's its test
    applied : Either FenceRefusal (List (LocalPred {r} k), List (Edge {r} k))
    applied = case form of
      TestedForm _ _ p => testInside p
      LateralForm ps =>
        map (\ls => (concat ls, [])) (traverse (\p => map (\j => map (\q => MkLocalPred q j) (edgePreds p.edge)) (into p.inside))
                                               (forget ps))
      MaterializedForm => Right ([], [])

    keepAccess : Access {r} ip n source -> Bool
    keepAccess a = subsetOf a.needs (union c providers)

    innerRel : Fin n -> Either FenceRefusal (RegionRel {r} ip lv k)
    innerRel i =
      let rr = index i rg.rels
       in case form of
            TestedForm _ _ _ => reRel lift into (restrictTo ms) rr rr.accesses
            _ => case neFromList (filter keepAccess (neToList rr.accesses)) of
              HasElements kept => reRel lift into (restrictTo ms) rr kept
              EmptyList => Left (NoAccessInsideFence (finToNat i))

||| The parent's relations from its clusters `j` onwards, laid after the `start` fences before them: every fence laid
||| (`final` of them, the earlier ones at `liftFrom`), the parent's relations reading them, the predicates lateral
||| fences apply inside themselves, and the lateral reference edges.
record Laid {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (start : Nat) (m : Nat) (j : Nat) where
  constructor MkLaid
  {final : Nat}
  fences : Tele (Fence {r} ip) final
  liftFrom : Fin start -> Fin final
  rels : Vect j (RegionRel {r} ip final m)
  inlined : List (PredRef r)
  lateral : List (Edge {r} m)

||| The parent laid out from its clusters, in order, after the `lv` fences `env` (the region's own at `lift`): a cluster
||| of one relation keeps it (its accesses landed), a larger one becomes the next fence, read by its position.
layClusters : {n, m, fv, lv : Nat} -> PlanName -> (rg : JoinRegion {r} ip fv n) -> List (Cluster n) -> Vect m (Cluster n)
              -> Vect n (Fin m) -> Tele (Fence {r} ip) lv -> (Fin fv -> Fin lv) -> Vect j (Fin m, Cluster n)
              -> Either FenceRefusal (Laid {r} ip lv m j)
layClusters _ _ _ _ _ env _ [] = Right (MkLaid env id [] [] [])
layClusters firstName rg cl cs land env lift ((_, Alone i) :: rest) =
  case layClusters firstName rg cl cs land env lift rest of
    Left why => Left why
    Right l => case reRel (l.liftFrom . lift) (\x => Right (index x land)) (landSet cs) (relAt rg i) (relAt rg i).accesses of
      Left why => Left why
      Right kept => Right (MkLaid l.fences l.liftFrom (kept :: l.rels) l.inlined l.lateral)
layClusters firstName rg cl cs land env lift ((pos, Together s) :: rest) =
  case buildFence rg cl cs land lift (MkPlanName (firstName.planNumber + fromInteger (natToInteger lv))) (fromList (members s)) of
    Left why => Left why
    Right b => case layClusters firstName rg cl cs land (env :< b.fence) (weaken . lift) rest of
      Left why => Left why
      Right l =>
        let prel = MkRegionRel (FencedRel (sigOf b.fence) (l.liftFrom last)) (fenceOutput b.fence) b.fence.exposes
                     (MkNonEmpty (MkAccess FencedScan b.needs b.visits []) [])
         in Right (MkLaid l.fences (l.liftFrom . weaken) (prel :: l.rels) (b.inlined ++ l.inlined)
                          (b.reference pos ++ l.lateral))

||| One round over the clusters `cs` of `r`: the region over its clusters, a fence per cluster of two or more
||| relations, the edges inside a cluster and those a lateral fence applies leaving the parent, each lateral fence
||| joined to its providers.
roundOver : {n, m, fv : Nat} -> PlanName -> (rg : JoinRegion {r} ip fv n) -> Tele (Fence {r} ip) fv -> List (Cluster n) -> Vect m (Cluster n)
            -> Either FenceRefusal (Round {r} rg)
roundOver {r} firstName rg done cl cs =
  case landingOf cs of
    Left why => Left why
    Right land =>
      case layClusters firstName rg cl cs land done id (zip (Data.Vect.allFins m) cs) of
        Left why => Left why
        Right laid =>
          let landF = \x => Right (index x land)
              kept = filter (\e => andB (not (insideOne e)) (not (any (\p => elem p laid.inlined) (edgePreds e))))
                            rg.edges
           in case (traverse (\e => reEdge landF (landSet cs) e >>= apart) kept, traverse (reKey landF) rg.want) of
                (Left why, _) => Left why
                (_, Left why) => Left why
                (Right landed, Right want) =>
                  Right (MkRound (MkJoinRegion rg.output
                                   (\s, p => rg.rowsOf (expandSet cs s) (expandSet cs p))
                                   laid.rels
                                   (landed ++ laid.lateral)
                                   (map (\l => MkLocalPred l.pred (index l.rel land)) (filter singletonLocal rg.locals))
                                   rg.constants
                                   (map (liftProbe laid.liftFrom) rg.probes)
                                   want rg.limit rg.rowsKind)
                                 Refl Refl laid.fences)
  where
    ||| An edge inside one cluster leaves the parent (its fence applies it).
    insideOne : Edge {r} n -> Bool
    insideOne e = any (\c => case c of
                               Together s => subsetOf (union e.left e.right) s
                               Alone _ => False) cl

    ||| A landed hyperedge whose sides meet in one fence keeps only the right side's relations on the right, so it still
    ||| connects (its predicate is applied where all its relations meet).
    apart : Edge {r} m -> Either FenceRefusal (Edge {r} m)
    apart e = case sideOf (without e.left e.right) of
      Missing => Left (EdgeSidesMet (map (.ord) (edgePreds e)))
      Found l => Right (case e of
        InnerEdge _ rg p k => InnerEdge l rg p k
        SemiEdge _ rg p k => SemiEdge l rg p k
        AntiEdge _ rg p k => AntiEdge l rg p k
        LateralEdge k _ rg => LateralEdge k l rg
        CrossEdge _ rg => CrossEdge l rg)

    singletonLocal : LocalPred {r} n -> Bool
    singletonLocal l = any (\c => case c of
                                    Alone i => i == l.rel
                                    Together _ => False) cl

||| One round: the region's clusters fenced (roundOver).
fenceRound : {n, fv : Nat} -> PlanName -> (rg : JoinRegion {r} ip fv n) -> Tele (Fence {r} ip) fv -> Either FenceRefusal (Round {r} rg)
fenceRound firstName rg done =
  let cl = clusters joinProblemCap rg in roundOver firstName rg done cl (fromList cl)

||| Split a region into join problems of at most eight relations. Each round fences clusters (key chains first) and
||| shrinks the region: the rounds recurse on its width, well-founded, and a round that narrows nothing is refused
||| (FencingStalled), never returned. The region reads the fences `laid` before it (a let's body, a statement fence),
||| fence j named `firstName` + j; each round names the fences it lays after them, so `firstName` is the first plan name
||| ordinal free in the statement before them.
export
partitionFences : {n, fv : Nat} -> (firstName : PlanName) -> (rg : JoinRegion {r} ip fv n) -> (laid : Tele (Fence {r} ip) fv) -> FenceResult {r} rg
partitionFences {r} firstName r0 laid = rounds r0 laid (wellFounded {rel = LT} n)
  where
    carry : {0 a, b, la, lb : Nat} -> {0 rg : JoinRegion {r} ip la a} -> {0 r' : JoinRegion {r} ip lb b} -> (0 k : r'.rowsKind = rg.rowsKind)
            -> (0 o : r'.output = rg.output) -> FenceResult r' -> FenceResult {r} rg
    carry k o (Fenced p pk po) = Fenced p (trans pk k) (trans po o)
    carry _ _ (FenceRefused why) = FenceRefused why

    -- Each round recurses on a strictly narrower region, by the decided `isLT`: a round that narrows nothing is
    -- refused FencingStalled, so the recursion is well-founded on the width, never fuelled.
    rounds : {w, lv : Nat} -> (rg : JoinRegion {r} ip lv w) -> Tele (Fence {r} ip) lv -> (0 acc : Accessible LT w) -> FenceResult {r} rg
    rounds rg fs (Access narrower) =
      case checkBool (w <= joinProblemCap) of
        IsTrue fits => Fenced (MkProblem rg fits fs) Refl Refl
        IsFalse _ => case fenceRound firstName rg fs of
               Left why => FenceRefused why
               Right rd => case isLT rd.width w of
                 Yes lt => carry rd.kind rd.out (rounds rd.parent rd.fences (narrower rd.width lt))
                 No _ => FenceRefused (FencingStalled w)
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
