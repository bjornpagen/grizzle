||| Collections every pass shares: ordered finite maps (`TotalMap`), explicit memo state (`Memo`), disjoint sets
||| (`DisjointSet`), and directed graphs with a deterministic topological order (`topoSort`) and strongly connected
||| components (`scc`).
|||
||| Every traversal is deterministic: maps iterate in ascending key order, graphs visit neighbours in ascending
||| order. No module state: memo tables travel in an explicit `Memo s` state.
module Grizzle.Base.Collections

import Data.List
import Grizzle.Base.Prelude

%default total

------------------------------------------------------------------------------
-- Ordered finite maps (AVL-balanced, the balance in the type)
------------------------------------------------------------------------------

||| A node's balance: its two subtrees' heights and the higher of them, which differ by at most one.
data Balance : (left : Nat) -> (right : Nat) -> (higher : Nat) -> Type where
  LeftHigh : Balance (S n) n (S n)
  Even : Balance n n n
  RightHigh : Balance n (S n) (S n)

||| An AVL-balanced map of a height: every node's subtrees differ in height by at most one, by construction, so no rotation
||| meets a shape it cannot rebalance.
data Avl : (0 height : Nat) -> Type -> Type -> Type where
  Tip : Avl 0 k v
  Node : {0 hl, hr, h : Nat} -> Balance hl hr h -> Avl hl k v -> k -> v -> Avl hr k v -> Avl (S h) k v

||| A balanced map after an insertion: as high as before, or one higher.
data Inserted : Nat -> Type -> Type -> Type where
  Same : Avl n k v -> Inserted n k v
  Grew : Avl (S n) k v -> Inserted n k v

||| A balanced map after a deletion: as high as before, or one lower.
data Deleted : Nat -> Type -> Type -> Type where
  Kept : Avl n k v -> Deleted n k v
  Shrunk : Avl n k v -> Deleted (S n) k v

||| A node whose left subtree is two higher than its right, rotated: as high as the left subtree, or one higher when
||| the left subtree is even (which only a deletion from the right makes).
rotateRight : Avl (S (S n)) k v -> k -> v -> Avl n k v -> Inserted (S (S n)) k v
rotateRight (Node LeftHigh ll lk lv lr) k v r = Same (Node Even ll lk lv (Node Even lr k v r))
rotateRight (Node Even ll lk lv lr) k v r = Grew (Node RightHigh ll lk lv (Node LeftHigh lr k v r))
rotateRight (Node RightHigh ll lk lv (Node LeftHigh lrl lrk lrv lrr)) k v r =
  Same (Node Even (Node Even ll lk lv lrl) lrk lrv (Node RightHigh lrr k v r))
rotateRight (Node RightHigh ll lk lv (Node Even lrl lrk lrv lrr)) k v r =
  Same (Node Even (Node Even ll lk lv lrl) lrk lrv (Node Even lrr k v r))
rotateRight (Node RightHigh ll lk lv (Node RightHigh lrl lrk lrv lrr)) k v r =
  Same (Node Even (Node LeftHigh ll lk lv lrl) lrk lrv (Node Even lrr k v r))

||| The mirror of `rotateRight`.
rotateLeft : Avl n k v -> k -> v -> Avl (S (S n)) k v -> Inserted (S (S n)) k v
rotateLeft l k v (Node RightHigh rl rk rv rr) = Same (Node Even (Node Even l k v rl) rk rv rr)
rotateLeft l k v (Node Even rl rk rv rr) = Grew (Node LeftHigh (Node RightHigh l k v rl) rk rv rr)
rotateLeft l k v (Node LeftHigh (Node RightHigh rll rlk rlv rlr) rk rv rr) =
  Same (Node Even (Node LeftHigh l k v rll) rlk rlv (Node Even rlr rk rv rr))
rotateLeft l k v (Node LeftHigh (Node Even rll rlk rlv rlr) rk rv rr) =
  Same (Node Even (Node Even l k v rll) rlk rlv (Node Even rlr rk rv rr))
rotateLeft l k v (Node LeftHigh (Node LeftHigh rll rlk rlv rlr) rk rv rr) =
  Same (Node Even (Node Even l k v rll) rlk rlv (Node RightHigh rlr rk rv rr))

||| A node whose left subtree grew.
leftGrew : Balance hl hr h -> Avl (S hl) k v -> k -> v -> Avl hr k v -> Inserted (S h) k v
leftGrew LeftHigh l k v r = rotateRight l k v r
leftGrew Even l k v r = Grew (Node LeftHigh l k v r)
leftGrew RightHigh l k v r = Same (Node Even l k v r)

||| A node whose right subtree grew.
rightGrew : Balance hl hr h -> Avl hl k v -> k -> v -> Avl (S hr) k v -> Inserted (S h) k v
rightGrew RightHigh l k v r = rotateLeft l k v r
rightGrew Even l k v r = Grew (Node RightHigh l k v r)
rightGrew LeftHigh l k v r = Same (Node Even l k v r)

||| A node whose left subtree shrank.
leftShrank : Balance (S x) hr h -> Avl x k v -> k -> v -> Avl hr k v -> Deleted (S h) k v
leftShrank LeftHigh l k v r = Shrunk (Node Even l k v r)
leftShrank Even l k v r = Kept (Node RightHigh l k v r)
leftShrank RightHigh l k v r = case rotateLeft l k v r of
  Same t => Shrunk t
  Grew t => Kept t

||| A node whose right subtree shrank.
rightShrank : Balance hl (S x) h -> Avl hl k v -> k -> v -> Avl x k v -> Deleted (S h) k v
rightShrank RightHigh l k v r = Shrunk (Node Even l k v r)
rightShrank Even l k v r = Kept (Node LeftHigh l k v r)
rightShrank LeftHigh l k v r = case rotateRight l k v r of
  Same t => Shrunk t
  Grew t => Kept t

||| A node whose left subtree was deleted from.
leftDeleted : Balance hl hr h -> Deleted hl k v -> k -> v -> Avl hr k v -> Deleted (S h) k v
leftDeleted b (Kept l) k v r = Kept (Node b l k v r)
leftDeleted b (Shrunk l) k v r = leftShrank b l k v r

||| A node whose right subtree was deleted from.
rightDeleted : Balance hl hr h -> Avl hl k v -> k -> v -> Deleted hr k v -> Deleted (S h) k v
rightDeleted b l k v (Kept r) = Kept (Node b l k v r)
rightDeleted b l k v (Shrunk r) = rightShrank b l k v r

avlLookup : Ord k => k -> Avl h k v -> Lookup v
avlLookup _ Tip = Missing
avlLookup x (Node _ l k v r) = case compare x k of
  LT => avlLookup x l
  GT => avlLookup x r
  EQ => Found v

||| What an insertion did: added a key, or combined with the value stored under it.
data Insertion : Nat -> Type -> Type -> Type where
  Added : Inserted h k v -> Insertion h k v
  Combined : Avl h k v -> Insertion h k v

||| Insert, combining with the stored value (new first) when the key is present.
avlInsert : Ord k => (v -> v -> v) -> k -> v -> Avl h k v -> Insertion h k v
avlInsert _ x y Tip = Added (Grew (Node Even Tip x y Tip))
avlInsert f x y (Node b l k v r) = case compare x k of
  LT => case avlInsert f x y l of
    Combined l' => Combined (Node b l' k v r)
    Added (Same l') => Added (Same (Node b l' k v r))
    Added (Grew l') => Added (leftGrew b l' k v r)
  GT => case avlInsert f x y r of
    Combined r' => Combined (Node b l k v r')
    Added (Same r') => Added (Same (Node b l k v r'))
    Added (Grew r') => Added (rightGrew b l k v r')
  EQ => Combined (Node b l k (f y v) r)

||| The least entry of a node, and the node without it.
avlRemoveMin : Balance hl hr h -> Avl hl k v -> k -> v -> Avl hr k v -> (k, v, Deleted (S h) k v)
avlRemoveMin Even Tip k v r = (k, v, Shrunk r)
avlRemoveMin RightHigh Tip k v r = (k, v, Shrunk r)
avlRemoveMin b (Node bl ll lk lv lr) k v r =
  let (mk, mv, l') = avlRemoveMin bl ll lk lv lr in (mk, mv, leftDeleted b l' k v r)

||| A node without its own entry: its left subtree when its right is empty, else its right subtree's least entry in
||| its stead.
withoutRoot : Balance hl hr h -> Avl hl k v -> Avl hr k v -> Deleted (S h) k v
withoutRoot LeftHigh l Tip = Shrunk l
withoutRoot Even l Tip = Shrunk l
withoutRoot b l (Node br rl rk rv rr) = let (sk, sv, r') = avlRemoveMin br rl rk rv rr in rightDeleted b l sk sv r'

||| What a deletion did: removed the key, or found it absent.
data Deletion : Nat -> Type -> Type -> Type where
  Removed : Deleted h k v -> Deletion h k v
  Absent : Deletion h k v

avlDelete : Ord k => k -> Avl h k v -> Deletion h k v
avlDelete _ Tip = Absent
avlDelete x (Node b l k v r) = case compare x k of
  LT => case avlDelete x l of
    Removed l' => Removed (leftDeleted b l' k v r)
    Absent => Absent
  GT => case avlDelete x r of
    Removed r' => Removed (rightDeleted b l k v r')
    Absent => Absent
  EQ => Removed (withoutRoot b l r)

avlMap : (a -> b) -> Avl h k a -> Avl h k b
avlMap _ Tip = Tip
avlMap f (Node b l k v r) = Node b (avlMap f l) k (f v) (avlMap f r)

avlKeysOnto : Avl h k v -> List k -> List k
avlKeysOnto Tip acc = acc
avlKeysOnto (Node _ l k _ r) acc = avlKeysOnto l (k :: avlKeysOnto r acc)

avlMin : Avl h k v -> Lookup (k, v)
avlMin Tip = Missing
avlMin (Node _ Tip k v _) = Found (k, v)
avlMin (Node _ l@(Node _ _ _ _ _) _ _ _) = avlMin l

avlToListOnto : Avl h k v -> List (k, v) -> List (k, v)
avlToListOnto Tip acc = acc
avlToListOnto (Node _ l k v r) acc = avlToListOnto l ((k, v) :: avlToListOnto r acc)

avlReduce : (acc -> k -> v -> acc) -> acc -> Avl h k v -> acc
avlReduce _ acc Tip = acc
avlReduce f acc (Node _ l k v r) = avlReduce f (f (avlReduce f acc l) k v) r

||| An ordered finite map: lookups return `Lookup`, iteration is in ascending key order.
export
data TotalMap : Type -> Type -> Type where
  MkTotalMap : (size : Nat) -> {0 h : Nat} -> Avl h k v -> TotalMap k v

export
emptyMap : TotalMap k v
emptyMap = MkTotalMap 0 Tip

export
singletonMap : k -> v -> TotalMap k v
singletonMap k v = MkTotalMap 1 (Node Even Tip k v Tip)

export
mapSize : TotalMap k v -> Nat
mapSize (MkTotalMap n _) = n

export
lookupMap : Ord k => k -> TotalMap k v -> Lookup v
lookupMap k (MkTotalMap _ t) = avlLookup k t

||| The entries a map to lists files under a key: none at a key it does not store. For a map whose values are the
||| entries filed under each key (successors, the members of a class, the programs at a site), where filing nothing is
||| what an absent key means; a map whose absent key is a fault reads it with `lookupMap` and names the fault.
export
entriesAt : Ord k => k -> TotalMap k (List v) -> List v
entriesAt k m = case lookupMap k m of
  Found vs => vs
  Missing => []

export
memberMap : Ord k => k -> TotalMap k v -> Bool
memberMap k m = isFound (lookupMap k m)

||| Insert, combining with the present value (`f new old`) when the key is present.
export
insertWithMap : Ord k => (v -> v -> v) -> k -> v -> TotalMap k v -> TotalMap k v
insertWithMap f k v (MkTotalMap n t) = case avlInsert f k v t of
  Added (Same t') => MkTotalMap (S n) t'
  Added (Grew t') => MkTotalMap (S n) t'
  Combined t' => MkTotalMap n t'

||| Insert, replacing a present value.
export
insertMap : Ord k => k -> v -> TotalMap k v -> TotalMap k v
insertMap = insertWithMap const

||| The elements of the first list the second lacks, each once, in their first order: O((m + n) log n), the second
||| list and the elements already taken held as ordered sets.
export
missingFrom : Ord a => List a -> List a -> List a
missingFrom xs ys = go (setOf ys) [] xs
  where
    setOf : List a -> TotalMap a ()
    setOf = foldl (\m, y => insertMap y () m) emptyMap
    go : TotalMap a () -> List a -> List a -> List a
    go _ acc [] = reverse acc
    go seen acc (x :: rest) = if memberMap x seen then go seen acc rest else go (insertMap x () seen) (x :: acc) rest

||| The second list, then each element of the first it lacks, each once, in order.
export
unionInto : Ord a => List a -> List a -> List a
unionInto xs ys = ys ++ missingFrom xs ys

export
deleteMap : Ord k => k -> TotalMap k v -> TotalMap k v
deleteMap k m@(MkTotalMap n t) = case avlDelete k t of
  Removed (Kept t') => MkTotalMap (minus n 1) t'
  Removed (Shrunk t') => MkTotalMap (minus n 1) t'
  Absent => m

export
mapValues : (a -> b) -> TotalMap k a -> TotalMap k b
mapValues f (MkTotalMap n t) = MkTotalMap n (avlMap f t)

||| The entries, ascending by key.
export
mapToList : TotalMap k v -> List (k, v)
mapToList (MkTotalMap _ t) = avlToListOnto t []

||| The keys, ascending.
export
mapKeys : TotalMap k v -> List k
mapKeys (MkTotalMap _ t) = avlKeysOnto t []

||| The least entry: O(log n).
export
lookupMinMap : TotalMap k v -> Lookup (k, v)
lookupMinMap (MkTotalMap _ t) = avlMin t

||| A map split at its least entry.
public export
data MinView : Type -> Type -> Type where
  EmptyMap : MinView k v
  MinEntry : k -> v -> TotalMap k v -> MinView k v

||| The least entry and the map without it: O(log n).
export
popMinMap : TotalMap k v -> MinView k v
popMinMap (MkTotalMap _ Tip) = EmptyMap
popMinMap (MkTotalMap n (Node b l k v r)) = case avlRemoveMin b l k v r of
  (mk, mv, Kept t) => MinEntry mk mv (MkTotalMap (minus n 1) t)
  (mk, mv, Shrunk t) => MinEntry mk mv (MkTotalMap (minus n 1) t)

export
mapFromList : Ord k => List (k, v) -> TotalMap k v
mapFromList = go emptyMap
  where
    go : TotalMap k v -> List (k, v) -> TotalMap k v
    go acc [] = acc
    go acc ((k, v) :: rest) = go (insertMap k v acc) rest

||| Reduce the entries in ascending key order.
export
reduceMap : (acc -> k -> v -> acc) -> acc -> TotalMap k v -> acc
reduceMap f acc (MkTotalMap _ t) = avlReduce f acc t

||| Union, combining the values of a key both hold (`f left right`): the smaller map is inserted into the larger,
||| O(m log (n + m)) for the smaller size m.
export
unionMapWith : Ord k => (v -> v -> v) -> TotalMap k v -> TotalMap k v -> TotalMap k v
unionMapWith f left right =
  if mapSize left >= mapSize right
    then reduceMap (\acc, k, v => insertWithMap (\new, old => f old new) k v acc) left right
    else reduceMap (\acc, k, v => insertWithMap (\new, old => f new old) k v acc) right left

------------------------------------------------------------------------------
-- Explicit memo state
------------------------------------------------------------------------------

||| A computation over an explicit state `s` (a pass's memo tables), yielding an `a`.
export
data Memo : Type -> Type -> Type where
  MkMemo : (s -> (s, a)) -> Memo s a

||| Run a computation from a state: the final state and the result.
export
runMemo : s -> Memo s a -> (s, a)
runMemo s (MkMemo f) = f s

export
pureMemo : a -> Memo s a
pureMemo x = MkMemo (\s => (s, x))

export
bindMemo : Memo s a -> (a -> Memo s b) -> Memo s b
bindMemo m f = MkMemo (\s => let (s', x) = runMemo s m in runMemo s' (f x))

export
mapMemo : (a -> b) -> Memo s a -> Memo s b
mapMemo f m = MkMemo (\s => let (s', x) = runMemo s m in (s', f x))

export
getMemo : Memo s s
getMemo = MkMemo (\s => (s, s))

export
putMemo : s -> Memo s ()
putMemo s = MkMemo (\_ => (s, ()))

export
evalMemo : s -> Memo s a -> a
evalMemo s m = snd (runMemo s m)

export
Functor (Memo s) where
  map = mapMemo

export
Applicative (Memo s) where
  pure = pureMemo
  mf <*> mx = bindMemo mf (\f => mapMemo f mx)

export
Monad (Memo s) where
  (>>=) = bindMemo

||| A memoized computation: the table's value for the key, or else the computation's (built only then, from its
||| thunk, since evaluation is eager), stored in the table.
export
memoize : Ord k => (s -> TotalMap k v) -> (TotalMap k v -> s -> s) -> k -> (() -> Memo s v) -> Memo s v
memoize getTable setTable key compute = MkMemo (\st => case lookupMap key (getTable st) of
  Found v => (st, v)
  Missing =>
    let (st', v) = runMemo st (compute ())
     in (setTable (insertMap key v (getTable st')) st', v))

||| Run a computation for each element in order, threading the state.
export
traverseMemo : (a -> Memo s b) -> List a -> Memo s (List b)
traverseMemo f xs = MkMemo (\s => go s xs [])
  where
    go : s -> List a -> List b -> (s, List b)
    go st [] acc = (st, reverse acc)
    go st (x :: rest) acc = let (st', y) = runMemo st (f x) in go st' rest (y :: acc)

------------------------------------------------------------------------------
-- Disjoint sets
------------------------------------------------------------------------------

||| A partition of the elements 0 .. size - 1 into classes (union by rank, path compression). Every parent stored
||| is an element below the size, and every chain ends at a root, so a chain is at most `size` long.
export
data DisjointSet : Bits32 -> Type where
  MkDisjointSet : (parents : TotalMap Bits32 Bits32) -> (ranks : TotalMap Bits32 Bits32) -> DisjointSet size

||| Every element its own class.
export
disjointSet : (size : Bits32) -> DisjointSet size
disjointSet _ = MkDisjointSet emptyMap emptyMap

-- fuel: a parent chain is at most `size` long
findRoot : Nat -> Bits32 -> TotalMap Bits32 Bits32 -> Bits32
findRoot Z x _ = x
findRoot (S f) x ps = case lookupMap x ps of
  Missing => x
  Found p => if p == x then x else findRoot f p ps

compress : Nat -> Bits32 -> Bits32 -> TotalMap Bits32 Bits32 -> TotalMap Bits32 Bits32
compress Z _ _ ps = ps
compress (S f) root x ps = case lookupMap x ps of
  Missing => ps
  Found p => if p == root then ps else compress f root p (insertMap x root ps)

||| The representative of an element's class, and the set with the element's chain compressed.
export
classOf : {size : Bits32} -> Below32 size -> DisjointSet size -> (Below32 size, DisjointSet size)
classOf (MkBelow32 x prf) (MkDisjointSet ps rs) =
  let fuel = S (cast size)
      root = findRoot fuel x ps
   in case mkBelow32 root size of
        FitsBelow32 r => (r, MkDisjointSet (compress fuel (value r) x ps) rs)
        ExceedsBelow32 _ _ => (MkBelow32 x prf, MkDisjointSet ps rs)

||| Merge the classes of two elements; the representative of the merged class.
export
unionClasses : {size : Bits32} -> Below32 size -> Below32 size -> DisjointSet size -> (Below32 size, DisjointSet size)
unionClasses a b ds0 =
  let (ra, ds1) = classOf a ds0
      (rb, MkDisjointSet ps rs) = classOf b ds1
      x = value ra
      y = value rb
   in if x == y
        then (ra, MkDisjointSet ps rs)
        else
          let rankX = lookupElim 0 id (lookupMap x rs)
              rankY = lookupElim 0 id (lookupMap y rs)
           in if rankX < rankY then (rb, MkDisjointSet (insertMap x y ps) rs)
              else if rankY < rankX then (ra, MkDisjointSet (insertMap y x ps) rs)
              else (ra, MkDisjointSet (insertMap y x ps) (insertMap x (rankX + 1) rs))

||| Whether two elements are in one class.
export
sameClass : {size : Bits32} -> Below32 size -> Below32 size -> DisjointSet size -> Bool
sameClass (MkBelow32 a _) (MkBelow32 b _) (MkDisjointSet ps _) =
  findRoot (S (cast size)) a ps == findRoot (S (cast size)) b ps

||| The classes, each its members ascending (the least first), ordered by least member.
export
classes : {size : Bits32} -> DisjointSet size -> List (NonEmpty Bits32)
classes (MkDisjointSet ps _) =
  let fuel = S (cast size)
      byRoot = elements (cast size) 0 emptyMap fuel
      groups = map (\(_, ne) => neReverse ne) (mapToList byRoot)
   in map snd (mapToList (mapFromList (map (\g => (neHead g, g)) groups)))
  where
    -- each element joins its root's class; members arrive ascending, so each class is kept reversed
    elements : Nat -> Bits32 -> TotalMap Bits32 (NonEmpty Bits32) -> Nat -> TotalMap Bits32 (NonEmpty Bits32)
    elements Z _ acc _ = acc
    elements (S k) x acc fuel =
      let root = findRoot fuel x ps
       in elements k (x + 1) (insertWithMap (\_, old => neCons x old) root (singletonNE x) acc) fuel
      where
        singletonNE : Bits32 -> NonEmpty Bits32
        singletonNE e = MkNonEmpty e []

------------------------------------------------------------------------------
-- Directed graphs
------------------------------------------------------------------------------

||| A directed graph: each vertex and the set of its successors.
export
data Graph : Type -> Type where
  MkGraph : TotalMap v (TotalMap v ()) -> Graph v

export
emptyGraph : Graph v
emptyGraph = MkGraph emptyMap

export
addVertex : Ord v => v -> Graph v -> Graph v
addVertex x (MkGraph adj) = MkGraph (insertWithMap (\_, old => old) x emptyMap adj)

||| Add an edge (and its vertices): O(log V).
export
addEdge : Ord v => (from : v) -> (to : v) -> Graph v -> Graph v
addEdge a b (MkGraph adj) =
  let adj' = insertWithMap (\_, old => old) b emptyMap adj
   in MkGraph (insertWithMap (\_, old => insertMap b () old) a (singletonMap b ()) adj')

export
graphFromEdges : Ord v => List v -> List (v, v) -> Graph v
graphFromEdges vs es = goE es (goV vs emptyGraph)
  where
    goV : List v -> Graph v -> Graph v
    goV [] g = g
    goV (x :: xs) g = goV xs (addVertex x g)
    goE : List (v, v) -> Graph v -> Graph v
    goE [] g = g
    goE ((a, b) :: rest) g = goE rest (addEdge a b g)

||| The vertices, ascending.
export
vertices : Graph v -> List v
vertices (MkGraph adj) = mapKeys adj

export
hasVertex : Ord v => v -> Graph v -> Bool
hasVertex x (MkGraph adj) = memberMap x adj

||| A vertex's successors, ascending; missing for a vertex the graph does not hold.
export
lookupSuccessors : Ord v => v -> Graph v -> Lookup (List v)
lookupSuccessors x (MkGraph adj) = mapLookup mapKeys (lookupMap x adj)

-- the successors of a vertex the traversal took from the graph itself
successorsOf : Ord v => v -> TotalMap v (TotalMap v ()) -> List v
successorsOf x adj = case lookupMap x adj of
  Found ss => mapKeys ss
  Missing => []

hasEdge : Ord v => v -> v -> TotalMap v (TotalMap v ()) -> Bool
hasEdge a b adj = case lookupMap a adj of
  Found ss => memberMap b ss
  Missing => False

export
edgeCount : Graph v -> Nat
edgeCount (MkGraph adj) = reduceMap (\n, _, ss => n + mapSize ss) 0 adj

||| The graph with every edge reversed: O((V + E) log V).
export
reverseGraph : Ord v => Graph v -> Graph v
reverseGraph (MkGraph adj) =
  MkGraph (reduceMap (\acc, a, ss => reduceMap (\acc', b, _ => insertWithMap (\_, old => insertMap a () old) b (singletonMap a ()) acc') acc ss)
    (mapValues (const emptyMap) adj) adj)

||| A topological order (every edge from earlier to later, least vertex first among the ready), or a cycle.
public export
data TopoOrder : Type -> Type where
  Ordered : List v -> TopoOrder v
  ||| A cycle: each vertex has an edge to the next, and the last to the first.
  Cyclic : NonEmpty v -> TopoOrder v

||| Kahn's algorithm, the ready vertices taken least first: O((V + E) log V).
export
topoSort : Ord v => Graph v -> TopoOrder v
topoSort (MkGraph adj) =
  let indegree = reduceMap (\m, _, ss => reduceMap (\m', b, _ => insertWithMap (\_, old => S old) b 1 m') m ss) (mapValues (const 0) adj) adj
      ready = reduceMap (\m, x, d => if d == 0 then insertMap x () m else m) emptyMap indegree
   in kahn (S (mapSize adj)) ready indegree []
  where
    release : List v -> TotalMap v Nat -> TotalMap v () -> (TotalMap v Nat, TotalMap v ())
    release [] d r = (d, r)
    release (s :: ss) d r = case lookupMap s d of
      Found (S Z) => release ss (insertMap s 0 d) (insertMap s () r)
      Found (S k) => release ss (insertMap s k d) r
      _ => release ss d r
    -- Walk predecessors inside the vertices Kahn could not order (each has a predecessor among them, since its
    -- in-degree stayed positive) until one repeats; the path then holds the cycle in edge order.
    walk : Nat -> TotalMap v (TotalMap v ()) -> v -> List v -> TotalMap v Nat -> Nat -> NonEmpty v
    walk Z _ x _ _ _ = MkNonEmpty x []
    walk (S f) preds x path seen i = case lookupMap x seen of
      Found j => case neFromList (take (minus i j) path) of
        HasElements c => c
        EmptyList => MkNonEmpty x []
      Missing => case successorsOf x preds of
        [] => MkNonEmpty x []
        (p :: _) => walk f preds p (x :: path) (insertMap x i seen) (S i)
    -- fuel: one vertex leaves `ready` each time round
    kahn : Nat -> TotalMap v () -> TotalMap v Nat -> List v -> TopoOrder v
    kahn Z _ _ acc = Ordered (reverse acc)
    kahn (S f) ready d acc = case popMinMap ready of
      MinEntry x _ ready' =>
        let (d', ready'') = release (successorsOf x adj) d ready'
         in kahn f ready'' d' (x :: acc)
      EmptyMap =>
        let left = reduceMap (\m, x, k => if k > 0 then insertMap x () m else m) emptyMap d
         in case lookupMinMap left of
              Missing => Ordered (reverse acc)
              Found (x, _) =>
                let preds = reduceMap (\m, a, ss => if memberMap a left
                                                      then reduceMap (\m', b, _ => if memberMap b left then insertWithMap (\_, old => insertMap a () old) b (singletonMap a ()) m' else m') m ss
                                                      else m) emptyMap adj
                 in Cyclic (walk (S (mapSize left)) preds x [] emptyMap 0)

||| Depth-first finishing order of every vertex, roots taken ascending.
finishOrder : Ord v => TotalMap v (TotalMap v ()) -> List v
finishOrder adj = go (S (2 * mapSize adj + reduceMap (\n, _, ss => n + mapSize ss) 0 adj)) (mapKeys adj) [] emptyMap []
  where
    -- the stack holds each unfinished vertex and the successors it has yet to visit
    go : Nat -> List v -> List (v, List v) -> TotalMap v () -> List v -> List v
    go Z _ _ _ out = out
    go (S f) roots [] seen out = case roots of
      [] => out
      (r :: rs) => if memberMap r seen then go f rs [] seen out else go f rs [(r, successorsOf r adj)] (insertMap r () seen) out
    go (S f) roots ((x, []) :: stack) seen out = go f roots stack seen (x :: out)
    go (S f) roots ((x, s :: ss) :: stack) seen out =
      if memberMap s seen then go f roots ((x, ss) :: stack) seen out
      else go f roots ((s, successorsOf s adj) :: (x, ss) :: stack) (insertMap s () seen) out

||| A strongly connected component: one vertex with no edge to itself, or a cycle (its vertices ascending).
public export
data Component : Type -> Type where
  Acyclic : v -> Component v
  CyclicComponent : NonEmpty v -> Component v

||| A component's vertices, ascending.
export
componentMembers : Component v -> NonEmpty v
componentMembers (Acyclic x) = MkNonEmpty x []
componentMembers (CyclicComponent ne) = ne

||| The strongly connected components (Kosaraju), in topological order of the condensation: an edge from one
||| component to another puts the first earlier. O((V + E) log V).
export
scc : Ord v => Graph v -> List (Component v)
scc g@(MkGraph adj) =
  let MkGraph rev = reverseGraph g
      order = finishOrder adj
   in reverse (collect (S (2 * length order + edgeCount g)) rev order emptyMap [])
  where
    -- gather the vertices reachable in the reverse graph from a root, not yet assigned
    gather : Nat -> TotalMap v (TotalMap v ()) -> List v -> TotalMap v () -> TotalMap v () -> (TotalMap v (), TotalMap v ())
    gather Z _ _ seen acc = (acc, seen)
    gather (S f) rev [] seen acc = (acc, seen)
    gather (S f) rev (x :: todo) seen acc =
      let fresh = filter (\s => not (memberMap s seen)) (successorsOf x rev)
          seen' = reduceList fresh seen
       in gather f rev (fresh ++ todo) seen' (insertMap x () acc)
      where
        reduceList : List v -> TotalMap v () -> TotalMap v ()
        reduceList [] m = m
        reduceList (y :: ys) m = reduceList ys (insertMap y () m)
    component : TotalMap v () -> v -> Component v
    component members r = case mapKeys members of
      [x] => if hasEdge x x adj then CyclicComponent (MkNonEmpty x []) else Acyclic x
      (x :: xs) => CyclicComponent (MkNonEmpty x xs)
      [] => Acyclic r
    collect : Nat -> TotalMap v (TotalMap v ()) -> List v -> TotalMap v () -> List (Component v) -> List (Component v)
    collect Z _ _ _ acc = acc
    collect (S f) rev [] seen acc = acc
    collect (S f) rev (r :: rs) seen acc =
      if memberMap r seen then collect f rev rs seen acc
      else
        let (members, seen') = gather f rev [r] (insertMap r () seen) emptyMap
         in collect f rev rs seen' (component members r :: acc)
