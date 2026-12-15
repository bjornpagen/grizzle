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
||| A double rotation's result after a deletion from its lower side: one lower than before, or as high.
settle : Inserted (S (S n)) k v -> Deleted (S (S (S n))) k v
settle (Same t) = Shrunk t
settle (Grew t) = Kept t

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
||| A node whose left subtree shrank.
leftShrank : Balance (S x) hr h -> Avl x k v -> k -> v -> Avl hr k v -> Deleted (S h) k v
leftShrank LeftHigh l k v r = Shrunk (Node Even l k v r)
leftShrank Even l k v r = Kept (Node RightHigh l k v r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
leftShrank RightHigh l k v r = case rotateLeft l k v r of
  Same t => Shrunk t
  Grew t => Kept t
=======
leftShrank RightHigh l k v r = settle (rotateLeft l k v r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
leftShrank RightHigh l k v r = settle (rotateLeft l k v r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
leftShrank RightHigh l k v r = settle (rotateLeft l k v r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
leftShrank RightHigh l k v r = settle (rotateLeft l k v r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A node whose right subtree shrank.
rightShrank : Balance hl (S x) h -> Avl hl k v -> k -> v -> Avl x k v -> Deleted (S h) k v
rightShrank RightHigh l k v r = Shrunk (Node Even l k v r)
rightShrank Even l k v r = Kept (Node LeftHigh l k v r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
rightShrank LeftHigh l k v r = case rotateRight l k v r of
  Same t => Shrunk t
  Grew t => Kept t
=======
rightShrank LeftHigh l k v r = settle (rotateRight l k v r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
rightShrank LeftHigh l k v r = settle (rotateRight l k v r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
rightShrank LeftHigh l k v r = settle (rotateRight l k v r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
rightShrank LeftHigh l k v r = settle (rotateRight l k v r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A node whose left subtree was deleted from.
leftDeleted : Balance hl hr h -> Deleted hl k v -> k -> v -> Avl hr k v -> Deleted (S h) k v
leftDeleted b (Kept l) k v r = Kept (Node b l k v r)
leftDeleted b (Shrunk l) k v r = leftShrank b l k v r

||| A node whose right subtree was deleted from.
rightDeleted : Balance hl hr h -> Avl hl k v -> k -> v -> Deleted hr k v -> Deleted (S h) k v
rightDeleted b l k v (Kept r) = Kept (Node b l k v r)
rightDeleted b l k v (Shrunk r) = rightShrank b l k v r

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
avlLookup : Ord k => k -> Avl h k v -> Lookup v
avlLookup _ Tip = Missing
avlLookup x (Node _ l k v r) = case compare x k of
  LT => avlLookup x l
  GT => avlLookup x r
  EQ => Found v
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
mutual
  avlLookup : Ord k => k -> Avl h k v -> Lookup v
  avlLookup _ Tip = Missing
  avlLookup x (Node _ l k v r) = lookupAt x (compare x k) l v r

  ||| A lookup at a node, the key's order against the node's decided.
  lookupAt : Ord k => k -> Ordering -> Avl hl k v -> v -> Avl hr k v -> Lookup v
  lookupAt x LT l _ _ = avlLookup x l
  lookupAt _ EQ _ v _ = Found v
  lookupAt x GT _ _ r = avlLookup x r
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

||| What an insertion did: added a key, or combined with the value stored under it.
data Insertion : Nat -> Type -> Type -> Type where
  Added : Inserted h k v -> Insertion h k v
  Combined : Avl h k v -> Insertion h k v

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A node whose left subtree was inserted into.
intoLeft : Balance hl hr h -> Insertion hl k v -> k -> v -> Avl hr k v -> Insertion (S h) k v
intoLeft b (Combined l') k v r = Combined (Node b l' k v r)
intoLeft b (Added (Same l')) k v r = Added (Same (Node b l' k v r))
intoLeft b (Added (Grew l')) k v r = Added (leftGrew b l' k v r)

||| A node whose right subtree was inserted into.
intoRight : Balance hl hr h -> Avl hl k v -> k -> v -> Insertion hr k v -> Insertion (S h) k v
intoRight b l k v (Combined r') = Combined (Node b l k v r')
intoRight b l k v (Added (Same r')) = Added (Same (Node b l k v r'))
intoRight b l k v (Added (Grew r')) = Added (rightGrew b l k v r')

mutual
  ||| Insert, combining with the stored value (new first) when the key is present.
  avlInsert : Ord k => (v -> v -> v) -> k -> v -> Avl h k v -> Insertion h k v
  avlInsert _ x y Tip = Added (Grew (Node Even Tip x y Tip))
  avlInsert f x y (Node b l k v r) = insertAt f x y (compare x k) b l k v r

  ||| An insertion at a node, the key's order against the node's decided.
  insertAt : Ord k => (v -> v -> v) -> k -> v -> Ordering -> Balance hl hr h -> Avl hl k v -> k -> v -> Avl hr k v
          -> Insertion (S h) k v
  insertAt f x y LT b l k v r = intoLeft b (avlInsert f x y l) k v r
  insertAt f x y EQ b l k v r = Combined (Node b l k (f y v) r)
  insertAt f x y GT b l k v r = intoRight b l k v (avlInsert f x y r)

||| A node's least entry, and the node without it.
data MinSplit : Nat -> Type -> Type -> Type where
  MkMinSplit : k -> v -> Deleted n k v -> MinSplit n k v

||| A node whose left subtree's least entry was split off.
afterMin : Balance hl hr h -> MinSplit hl k v -> k -> v -> Avl hr k v -> MinSplit (S h) k v
afterMin b (MkMinSplit mk mv l') k v r = MkMinSplit mk mv (leftDeleted b l' k v r)

||| The least entry of a node, and the node without it.
avlRemoveMin : Avl hl k v -> Balance hl hr h -> k -> v -> Avl hr k v -> MinSplit (S h) k v
avlRemoveMin (Node bl ll lk lv lr) b k v r = afterMin b (avlRemoveMin ll bl lk lv lr) k v r
avlRemoveMin Tip Even k v r = MkMinSplit k v (Shrunk r)
avlRemoveMin Tip RightHigh k v r = MkMinSplit k v (Shrunk r)

||| A node without its own entry, its right subtree's least entry split off: that entry in its stead.
rootFromMin : Balance hl hr h -> Avl hl k v -> MinSplit hr k v -> Deleted (S h) k v
rootFromMin b l (MkMinSplit sk sv r') = rightDeleted b l sk sv r'

||| A node without its own entry: its left subtree when its right is empty, else its right subtree's least entry in
||| its stead.
withoutRoot : Avl hr k v -> Balance hl hr h -> Avl hl k v -> Deleted (S h) k v
withoutRoot (Node br rl rk rv rr) b l = rootFromMin b l (avlRemoveMin rl br rk rv rr)
withoutRoot Tip LeftHigh l = Shrunk l
withoutRoot Tip Even l = Shrunk l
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

||| What a deletion did: removed the key, or found it absent.
data Deletion : Nat -> Type -> Type -> Type where
  Removed : Deleted h k v -> Deletion h k v
  Absent : Deletion h k v

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A node whose left subtree was deleted from.
fromLeft : Balance hl hr h -> Deletion hl k v -> k -> v -> Avl hr k v -> Deletion (S h) k v
fromLeft b (Removed l') k v r = Removed (leftDeleted b l' k v r)
fromLeft _ Absent _ _ _ = Absent

||| A node whose right subtree was deleted from.
fromRight : Balance hl hr h -> Avl hl k v -> k -> v -> Deletion hr k v -> Deletion (S h) k v
fromRight b l k v (Removed r') = Removed (rightDeleted b l k v r')
fromRight _ _ _ _ Absent = Absent

mutual
  avlDelete : Ord k => k -> Avl h k v -> Deletion h k v
  avlDelete _ Tip = Absent
  avlDelete x (Node b l k v r) = deleteAt x (compare x k) b l k v r

  ||| A deletion at a node, the key's order against the node's decided.
  deleteAt : Ord k => k -> Ordering -> Balance hl hr h -> Avl hl k v -> k -> v -> Avl hr k v -> Deletion (S h) k v
  deleteAt x LT b l k v r = fromLeft b (avlDelete x l) k v r
  deleteAt _ EQ b l _ _ r = Removed (withoutRoot r b l)
  deleteAt x GT b l k v r = fromRight b l k v (avlDelete x r)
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
||| A map after an insertion into its tree: one larger when the key was added.
sizedInsertion : Nat -> Insertion h k v -> TotalMap k v
sizedInsertion n (Added (Same t')) = MkTotalMap (S n) t'
sizedInsertion n (Added (Grew t')) = MkTotalMap (S n) t'
sizedInsertion n (Combined t') = MkTotalMap n t'

||| A map after a deletion from its tree: one smaller when the key was removed, the same map when it was absent.
sizedDeletion : Nat -> Avl h k v -> Deletion h k v -> TotalMap k v
sizedDeletion n _ (Removed (Kept t')) = MkTotalMap (minus n 1) t'
sizedDeletion n _ (Removed (Shrunk t')) = MkTotalMap (minus n 1) t'
sizedDeletion n t Absent = MkTotalMap n t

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
insertWithMap f k v (MkTotalMap n t) = case avlInsert f k v t of
  Added (Same t') => MkTotalMap (S n) t'
  Added (Grew t') => MkTotalMap (S n) t'
  Combined t' => MkTotalMap n t'
=======
insertWithMap f k v (MkTotalMap n t) = sizedInsertion n (avlInsert f k v t)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
insertWithMap f k v (MkTotalMap n t) = sizedInsertion n (avlInsert f k v t)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
insertWithMap f k v (MkTotalMap n t) = sizedInsertion n (avlInsert f k v t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
insertWithMap f k v (MkTotalMap n t) = sizedInsertion n (avlInsert f k v t)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
deleteMap k m@(MkTotalMap n t) = case avlDelete k t of
  Removed (Kept t') => MkTotalMap (minus n 1) t'
  Removed (Shrunk t') => MkTotalMap (minus n 1) t'
  Absent => m
=======
deleteMap k (MkTotalMap n t) = sizedDeletion n t (avlDelete k t)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
deleteMap k (MkTotalMap n t) = sizedDeletion n t (avlDelete k t)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
deleteMap k (MkTotalMap n t) = sizedDeletion n t (avlDelete k t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
deleteMap k (MkTotalMap n t) = sizedDeletion n t (avlDelete k t)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
minView : Nat -> MinSplit h k v -> MinView k v
minView n (MkMinSplit mk mv (Kept t)) = MinEntry mk mv (MkTotalMap (minus n 1) t)
minView n (MkMinSplit mk mv (Shrunk t)) = MinEntry mk mv (MkTotalMap (minus n 1) t)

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
||| The least entry and the map without it: O(log n).
export
popMinMap : TotalMap k v -> MinView k v
popMinMap (MkTotalMap _ Tip) = EmptyMap
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
popMinMap (MkTotalMap n (Node b l k v r)) = minView n (avlRemoveMin l b k v r)

||| Every entry of a list inserted into a map, in order: a later value replaces an earlier one.
insertAllMap : Ord k => TotalMap k v -> List (k, v) -> TotalMap k v
insertAllMap acc [] = acc
insertAllMap acc ((z, w) :: es) = insertAllMap (insertMap z w acc) es

export
mapFromList : Ord k => List (k, v) -> TotalMap k v
mapFromList = insertAllMap emptyMap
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
-- A map's entries as a sorted list: what proofs over maps reason about
------------------------------------------------------------------------------

-- A proof about a map's entries reasons over its ascending list of entries (`mapToList`) and the list functions below,
-- which reduce at compile time on concrete lists, while the map itself stays abstract and O(log n). Each map operation's
-- entries are the list function's (`toListInsert`, `toListDelete`, `lookupToList`), under the key order's laws, which
-- a proof takes as an erased parameter (`OrdLaws`): never postulated.

||| What proofs about a map's entries need of its key order: a strict total order.
public export
record OrdLaws (k : Type) (cmp : k -> k -> Ordering) where
  constructor MkOrdLaws
  eqIsEq : (a, b : k) -> cmp a b = EQ -> a = b
  flipLT : (a, b : k) -> cmp a b = LT -> cmp b a = GT
  flipGT : (a, b : k) -> cmp a b = GT -> cmp b a = LT
  transLT : (a, b, c : k) -> cmp a b = LT -> cmp b c = LT -> cmp a c = LT

||| A key below the first key of a list (any key is below the empty list's).
public export
data KeyBelow : {0 k, v : Type} -> (cmp : k -> k -> Ordering) -> k -> List (k, v) -> Type where
  KeyBelowNil : KeyBelow cmp x []
  KeyBelowHead : {0 z : k} -> {0 w : v} -> {0 es : List (k, v)} -> cmp x z = LT -> KeyBelow cmp x ((z, w) :: es)

||| A list of entries whose keys strictly ascend: each below the rest.
public export
data KeysAscend : {0 k, v : Type} -> (cmp : k -> k -> Ordering) -> List (k, v) -> Type where
  AscendNil : KeysAscend cmp []
  AscendCons : {0 z : k} -> {0 w : v} -> {0 es : List (k, v)} -> KeyBelow cmp z es -> KeysAscend cmp es -> KeysAscend cmp ((z, w) :: es)

mutual
  ||| The value stored under a key of an ascending list.
  public export
  lookupEntry : Ord k => k -> List (k, v) -> Lookup v
  lookupEntry _ [] = Missing
  lookupEntry x ((z, w) :: es) = lookupEntryOn x (compare x z) w es

  public export
  lookupEntryOn : Ord k => k -> Ordering -> v -> List (k, v) -> Lookup v
  lookupEntryOn _ LT _ _ = Missing
  lookupEntryOn _ EQ w _ = Found w
  lookupEntryOn x GT _ es = lookupEntry x es

mutual
  ||| An entry inserted into an ascending list, combined (`f new old`) with the value stored under its key.
  public export
  insertEntry : Ord k => (v -> v -> v) -> k -> v -> List (k, v) -> List (k, v)
  insertEntry _ x y [] = [(x, y)]
  insertEntry f x y ((z, w) :: es) = insertEntryOn f x y (compare x z) z w es

  public export
  insertEntryOn : Ord k => (v -> v -> v) -> k -> v -> Ordering -> k -> v -> List (k, v) -> List (k, v)
  insertEntryOn _ x y LT z w es = (x, y) :: (z, w) :: es
  insertEntryOn f _ y EQ z w es = (z, f y w) :: es
  insertEntryOn f x y GT z w es = (z, w) :: insertEntry f x y es

mutual
  ||| An ascending list without the entry of a key.
  public export
  deleteEntry : Ord k => k -> List (k, v) -> List (k, v)
  deleteEntry _ [] = []
  deleteEntry x ((z, w) :: es) = deleteEntryOn x (compare x z) z w es

  public export
  deleteEntryOn : Ord k => k -> Ordering -> k -> v -> List (k, v) -> List (k, v)
  deleteEntryOn _ LT z w es = (z, w) :: es
  deleteEntryOn _ EQ _ _ es = es
  deleteEntryOn x GT z w es = (z, w) :: deleteEntry x es

||| An ascending list's entries, each value mapped.
public export
mapEntryValues : (a -> b) -> List (k, a) -> List (k, b)
mapEntryValues _ [] = []
mapEntryValues f ((z, w) :: es) = (z, f w) :: mapEntryValues f es

||| The entries of a list inserted, in order, into an ascending list, a later value replacing an earlier one.
public export
insertEntries : Ord k => List (k, v) -> List (k, v) -> List (k, v)
insertEntries acc [] = acc
insertEntries acc ((z, w) :: es) = insertEntries (insertEntry const z w acc) es

-- Every key of a list below a key; above it.
AllBelow : (cmp : k -> k -> Ordering) -> List (k, v) -> k -> Type
AllBelow _ [] _ = ()
AllBelow cmp ((z, _) :: es) x = (cmp z x = LT, AllBelow cmp es x)

AllAbove : (cmp : k -> k -> Ordering) -> k -> List (k, v) -> Type
AllAbove _ _ [] = ()
AllAbove cmp x ((z, _) :: es) = (cmp x z = GT, AllAbove cmp x es)

-- The tree's entries in order, before an accumulator.
0 ontoApp : (t : Avl h k v) -> (acc : List (k, v)) -> avlToListOnto t acc = avlToListOnto t [] ++ acc
ontoApp Tip acc = Refl
ontoApp (Node _ l z w r) acc =
  rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
  rewrite ontoApp r acc in
  rewrite ontoApp l ((z, w) :: avlToListOnto r []) in
  appendAssociative (avlToListOnto l []) ((z, w) :: avlToListOnto r []) acc

-- The ascending suffix of an ascending list.
0 ascSuffix : (xs : List (k, v)) -> KeysAscend cmp (xs ++ ys) -> KeysAscend cmp ys
ascSuffix [] a = a
ascSuffix ((_, _) :: xs) (AscendCons _ a) = ascSuffix xs a

-- Every key before an entry of an ascending list is below that entry's key.
0 allBelow : OrdLaws k cmp -> (xs : List (k, v)) -> KeysAscend cmp (xs ++ (z, w) :: ys) -> AllBelow cmp xs z
allBelow _ [] _ = ()
allBelow _ [(a, _)] (AscendCons (KeyBelowHead p) _) = (p, ())
allBelow l ((a, _) :: (b, c) :: xs) (AscendCons (KeyBelowHead p) rest) =
  let (q, qs) = allBelow l ((b, c) :: xs) rest in (l.transLT a b z p q, (q, qs))

-- A key at or above an entry's key is above every key below it.
0 aboveAll : OrdLaws k cmp -> (x, z : k) -> Either (cmp x z = EQ) (cmp x z = GT) -> (xs : List (k, v))
          -> AllBelow cmp xs z -> AllAbove cmp x xs
aboveAll _ _ _ _ [] () = ()
aboveAll l x z o ((a, _) :: xs) (p, ps) = (above o, aboveAll l x z o xs ps)
  where
    above : Either (cmp x z = EQ) (cmp x z = GT) -> cmp x a = GT
    above (Left e) = rewrite l.eqIsEq x z e in l.flipLT a z p
    above (Right g) = l.flipLT a x (l.transLT a z x p (l.flipGT x z g))

-- Past the keys a key is above, the list functions leave them as they are.
0 insertPast : Ord k => (f : v -> v -> v) -> (x : k) -> (y : v) -> (xs, ys : List (k, v)) -> AllAbove Prelude.compare x xs
            -> insertEntry f x y (xs ++ ys) = xs ++ insertEntry f x y ys
insertPast f x y [] ys () = Refl
insertPast f x y ((z, w) :: xs) ys (p, ps) = rewrite p in cong ((z, w) ::) (insertPast f x y xs ys ps)

0 deletePast : Ord k => (x : k) -> (xs, ys : List (k, v)) -> AllAbove Prelude.compare x xs
            -> deleteEntry x (xs ++ ys) = xs ++ deleteEntry x ys
deletePast x [] ys () = Refl
deletePast x ((z, w) :: xs) ys (p, ps) = rewrite p in cong ((z, w) ::) (deletePast x xs ys ps)

0 lookupPast : Ord k => (x : k) -> (xs, ys : List (k, v)) -> AllAbove Prelude.compare x xs
            -> lookupEntry x (xs ++ ys) = lookupEntry x ys
lookupPast x [] ys () = Refl
lookupPast x ((z, w) :: xs) ys (p, ps) = rewrite p in lookupPast x xs ys ps

-- What a rebalancing step leaves in order: the same entries.
insertedOnto : Inserted n k v -> List (k, v) -> List (k, v)
insertedOnto (Same t) acc = avlToListOnto t acc
insertedOnto (Grew t) acc = avlToListOnto t acc

deletedOnto : Deleted n k v -> List (k, v) -> List (k, v)
deletedOnto (Kept t) acc = avlToListOnto t acc
deletedOnto (Shrunk t) acc = avlToListOnto t acc

insertionOnto : Insertion n k v -> List (k, v) -> List (k, v)
insertionOnto (Added i) acc = insertedOnto i acc
insertionOnto (Combined t) acc = avlToListOnto t acc

deletionOnto : Avl n k v -> Deletion n k v -> List (k, v) -> List (k, v)
deletionOnto _ (Removed d) acc = deletedOnto d acc
deletionOnto t Absent acc = avlToListOnto t acc

0 rotateRightOnto : (l : Avl (S (S n)) k v) -> (x : k) -> (y : v) -> (r : Avl n k v) -> (acc : List (k, v))
                 -> insertedOnto (rotateRight l x y r) acc = avlToListOnto l ((x, y) :: avlToListOnto r acc)
rotateRightOnto (Node LeftHigh _ _ _ _) _ _ _ _ = Refl
rotateRightOnto (Node Even _ _ _ _) _ _ _ _ = Refl
rotateRightOnto (Node RightHigh _ _ _ (Node LeftHigh _ _ _ _)) _ _ _ _ = Refl
rotateRightOnto (Node RightHigh _ _ _ (Node Even _ _ _ _)) _ _ _ _ = Refl
rotateRightOnto (Node RightHigh _ _ _ (Node RightHigh _ _ _ _)) _ _ _ _ = Refl

0 rotateLeftOnto : (l : Avl n k v) -> (x : k) -> (y : v) -> (r : Avl (S (S n)) k v) -> (acc : List (k, v))
                -> insertedOnto (rotateLeft l x y r) acc = avlToListOnto l ((x, y) :: avlToListOnto r acc)
rotateLeftOnto _ _ _ (Node RightHigh _ _ _ _) _ = Refl
rotateLeftOnto _ _ _ (Node Even _ _ _ _) _ = Refl
rotateLeftOnto _ _ _ (Node LeftHigh (Node RightHigh _ _ _ _) _ _ _) _ = Refl
rotateLeftOnto _ _ _ (Node LeftHigh (Node Even _ _ _ _) _ _ _) _ = Refl
rotateLeftOnto _ _ _ (Node LeftHigh (Node LeftHigh _ _ _ _) _ _ _) _ = Refl

0 leftGrewOnto : (b : Balance hl hr h) -> (l : Avl (S hl) k v) -> (x : k) -> (y : v) -> (r : Avl hr k v) -> (acc : List (k, v))
              -> insertedOnto (leftGrew b l x y r) acc = avlToListOnto l ((x, y) :: avlToListOnto r acc)
leftGrewOnto LeftHigh l x y r acc = rotateRightOnto l x y r acc
leftGrewOnto Even _ _ _ _ _ = Refl
leftGrewOnto RightHigh _ _ _ _ _ = Refl

0 rightGrewOnto : (b : Balance hl hr h) -> (l : Avl hl k v) -> (x : k) -> (y : v) -> (r : Avl (S hr) k v) -> (acc : List (k, v))
               -> insertedOnto (rightGrew b l x y r) acc = avlToListOnto l ((x, y) :: avlToListOnto r acc)
rightGrewOnto RightHigh l x y r acc = rotateLeftOnto l x y r acc
rightGrewOnto Even _ _ _ _ _ = Refl
rightGrewOnto LeftHigh _ _ _ _ _ = Refl

0 settleOnto : (i : Inserted (S (S n)) k v) -> (acc : List (k, v)) -> deletedOnto (settle i) acc = insertedOnto i acc
settleOnto (Same _) _ = Refl
settleOnto (Grew _) _ = Refl

0 leftDeletedOnto : (b : Balance hl hr h) -> (d : Deleted hl k v) -> (x : k) -> (y : v) -> (r : Avl hr k v)
                 -> (acc : List (k, v)) -> deletedOnto (leftDeleted b d x y r) acc = deletedOnto d ((x, y) :: avlToListOnto r acc)
leftDeletedOnto _ (Kept _) _ _ _ _ = Refl
leftDeletedOnto LeftHigh (Shrunk _) _ _ _ _ = Refl
leftDeletedOnto Even (Shrunk _) _ _ _ _ = Refl
leftDeletedOnto RightHigh (Shrunk l) x y r acc = trans (settleOnto (rotateLeft l x y r) acc) (rotateLeftOnto l x y r acc)

0 rightDeletedOnto : (b : Balance hl hr h) -> (l : Avl hl k v) -> (x : k) -> (y : v) -> (d : Deleted hr k v)
                  -> (acc : List (k, v)) -> deletedOnto (rightDeleted b l x y d) acc = avlToListOnto l ((x, y) :: deletedOnto d acc)
rightDeletedOnto _ _ _ _ (Kept _) _ = Refl
rightDeletedOnto RightHigh _ _ _ (Shrunk _) _ = Refl
rightDeletedOnto Even _ _ _ (Shrunk _) _ = Refl
rightDeletedOnto LeftHigh l x y (Shrunk r) acc = trans (settleOnto (rotateRight l x y r) acc) (rotateRightOnto l x y r acc)

minOnto : MinSplit n k v -> List (k, v) -> List (k, v)
minOnto (MkMinSplit mk mv d) acc = (mk, mv) :: deletedOnto d acc

0 removeMinOnto : (l : Avl hl k v) -> (b : Balance hl hr h) -> (x : k) -> (y : v) -> (r : Avl hr k v) -> (acc : List (k, v))
               -> minOnto (avlRemoveMin l b x y r) acc = avlToListOnto (Node b l x y r) acc
removeMinOnto (Node bl ll lk lv lr) b x y r acc = afterMinOnto (avlRemoveMin ll bl lk lv lr) (removeMinOnto ll bl lk lv lr ((x, y) :: avlToListOnto r acc))
  where
    afterMinOnto : (s : MinSplit hl k v) -> minOnto s ((x, y) :: avlToListOnto r acc) = avlToListOnto (Node bl ll lk lv lr) ((x, y) :: avlToListOnto r acc)
                -> minOnto (afterMin b s x y r) acc = avlToListOnto (Node bl ll lk lv lr) ((x, y) :: avlToListOnto r acc)
    afterMinOnto (MkMinSplit mk mv d) p = rewrite leftDeletedOnto b d x y r acc in p
removeMinOnto Tip Even _ _ _ _ = Refl
removeMinOnto Tip RightHigh _ _ _ _ = Refl

0 withoutRootOnto : (r : Avl hr k v) -> (b : Balance hl hr h) -> (l : Avl hl k v) -> (acc : List (k, v))
                 -> deletedOnto (withoutRoot r b l) acc = avlToListOnto l (avlToListOnto r acc)
withoutRootOnto (Node br rl rk rv rr) b l acc = fromMin (avlRemoveMin rl br rk rv rr) (removeMinOnto rl br rk rv rr acc)
  where
    fromMin : (s : MinSplit hr k v) -> minOnto s acc = avlToListOnto (Node br rl rk rv rr) acc
           -> deletedOnto (rootFromMin b l s) acc = avlToListOnto l (avlToListOnto (Node br rl rk rv rr) acc)
    fromMin (MkMinSplit sk sv d) p = rewrite rightDeletedOnto b l sk sv d acc in cong (avlToListOnto l) p
withoutRootOnto Tip LeftHigh _ _ = Refl
withoutRootOnto Tip Even _ _ = Refl

0 intoLeftOnto : (b : Balance hl hr h) -> (i : Insertion hl k v) -> (x : k) -> (y : v) -> (r : Avl hr k v) -> (acc : List (k, v))
              -> insertionOnto (intoLeft b i x y r) acc = insertionOnto i ((x, y) :: avlToListOnto r acc)
intoLeftOnto _ (Combined _) _ _ _ _ = Refl
intoLeftOnto _ (Added (Same _)) _ _ _ _ = Refl
intoLeftOnto b (Added (Grew l)) x y r acc = leftGrewOnto b l x y r acc

0 intoRightOnto : (b : Balance hl hr h) -> (l : Avl hl k v) -> (x : k) -> (y : v) -> (i : Insertion hr k v) -> (acc : List (k, v))
               -> insertionOnto (intoRight b l x y i) acc = avlToListOnto l ((x, y) :: insertionOnto i acc)
intoRightOnto _ _ _ _ (Combined _) _ = Refl
intoRightOnto _ _ _ _ (Added (Same _)) _ = Refl
intoRightOnto b l x y (Added (Grew r)) acc = rightGrewOnto b l x y r acc

0 fromLeftOnto : (b : Balance hl hr h) -> (l : Avl hl k v) -> (d : Deletion hl k v) -> (x : k) -> (y : v) -> (r : Avl hr k v)
              -> (acc : List (k, v))
              -> deletionOnto (Node b l x y r) (fromLeft b d x y r) acc = deletionOnto l d ((x, y) :: avlToListOnto r acc)
fromLeftOnto b _ (Removed d) x y r acc = leftDeletedOnto b d x y r acc
fromLeftOnto _ _ Absent _ _ _ _ = Refl

0 fromRightOnto : (b : Balance hl hr h) -> (l : Avl hl k v) -> (x : k) -> (y : v) -> (r : Avl hr k v) -> (d : Deletion hr k v)
               -> (acc : List (k, v))
               -> deletionOnto (Node b l x y r) (fromRight b l x y d) acc = avlToListOnto l ((x, y) :: deletionOnto r d acc)
fromRightOnto b l x y _ (Removed d) acc = rightDeletedOnto b l x y d acc
fromRightOnto _ _ _ _ _ Absent _ = Refl

-- An ascending tree-before-accumulator, split at a node: the left subtree's keys below the node's, the rest ascending.
0 leftBelow : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (l : Avl hl k v) -> (z : k) -> (w : v) -> (rest : List (k, v))
          -> KeysAscend Prelude.compare (avlToListOnto l ((z, w) :: rest)) -> AllBelow Prelude.compare (avlToListOnto l []) z
leftBelow laws l z w rest a = allBelow laws (avlToListOnto l []) (replace {p = KeysAscend Prelude.compare} (ontoApp l ((z, w) :: rest)) a)

0 nodeRest : (l : Avl hl k v) -> (z : k) -> (w : v) -> (rest : List (k, v))
         -> KeysAscend cmp (avlToListOnto l ((z, w) :: rest)) -> KeysAscend cmp rest
nodeRest l z w rest a = case ascSuffix {ys = (z, w) :: rest} (avlToListOnto l []) (replace {p = KeysAscend cmp} (ontoApp l ((z, w) :: rest)) a) of
  AscendCons _ a' => a'

0 ascRest : KeysAscend cmp ((z, w) :: rest) -> KeysAscend cmp rest
ascRest (AscendCons _ a) = a

mutual
  0 lookupOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (t : Avl h k v) -> (acc : List (k, v))
              -> KeysAscend Prelude.compare (avlToListOnto t acc) -> KeyBelow Prelude.compare x acc
              -> avlLookup x t = lookupEntry x (avlToListOnto t acc)
  lookupOnto _ x Tip [] _ KeyBelowNil = Refl
  lookupOnto _ x Tip ((z, w) :: es) _ (KeyBelowHead p) = rewrite p in Refl
  lookupOnto laws x (Node b l z w r) acc a below = lookupAtOnto laws x l z w r acc (compare x z) Refl a below

  0 lookupAtOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (l : Avl hl k v) -> (z : k) -> (w : v) -> (r : Avl hr k v) -> (acc : List (k, v))
                -> (c : Ordering) -> compare x z = c
                -> KeysAscend Prelude.compare (avlToListOnto l ((z, w) :: avlToListOnto r acc)) -> KeyBelow Prelude.compare x acc
                -> lookupAt x c l w r = lookupEntry x (avlToListOnto l ((z, w) :: avlToListOnto r acc))
  lookupAtOnto laws x l z w r acc LT e a _ = lookupOnto laws x l ((z, w) :: avlToListOnto r acc) a (KeyBelowHead e)
  lookupAtOnto laws x l z w r acc EQ e a _ =
    let bl = leftBelow laws l z w (avlToListOnto r acc) a in
    rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
    rewrite lookupPast x (avlToListOnto l []) ((z, w) :: avlToListOnto r acc) (aboveAll laws x z (Left e) _ bl) in
    rewrite e in Refl
  lookupAtOnto laws x l z w r acc GT e a below =
    let bl = leftBelow laws l z w (avlToListOnto r acc) a
        ar = nodeRest l z w (avlToListOnto r acc) a in
    rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
    rewrite lookupPast x (avlToListOnto l []) ((z, w) :: avlToListOnto r acc) (aboveAll laws x z (Right e) _ bl) in
    rewrite e in lookupOnto laws x r acc ar below

mutual
  0 insertOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (f : v -> v -> v) -> (x : k) -> (y : v) -> (t : Avl h k v)
              -> (acc : List (k, v)) -> KeysAscend Prelude.compare (avlToListOnto t acc) -> KeyBelow Prelude.compare x acc
              -> insertionOnto (avlInsert f x y t) acc = insertEntry f x y (avlToListOnto t acc)
  insertOnto _ f x y Tip [] _ KeyBelowNil = Refl
  insertOnto _ f x y Tip ((z, w) :: es) _ (KeyBelowHead p) = rewrite p in Refl
  insertOnto laws f x y (Node b l z w r) acc a below = insertAtOnto laws f x y b l z w r acc (compare x z) Refl a below

  0 insertAtOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (f : v -> v -> v) -> (x : k) -> (y : v) -> (b : Balance hl hr h) -> (l : Avl hl k v) -> (z : k) -> (w : v) -> (r : Avl hr k v)
                -> (acc : List (k, v)) -> (c : Ordering) -> compare x z = c -> KeysAscend Prelude.compare (avlToListOnto l ((z, w) :: avlToListOnto r acc))
                -> KeyBelow Prelude.compare x acc
                -> insertionOnto (insertAt f x y c b l z w r) acc
                   = insertEntry f x y (avlToListOnto l ((z, w) :: avlToListOnto r acc))
  insertAtOnto laws f x y b l z w r acc LT e a _ =
    trans (intoLeftOnto b (avlInsert f x y l) z w r acc)
          (insertOnto laws f x y l ((z, w) :: avlToListOnto r acc) a (KeyBelowHead e))
  insertAtOnto laws f x y b l z w r acc EQ e a _ =
    let bl = leftBelow laws l z w (avlToListOnto r acc) a in
    rewrite ontoApp l ((z, f y w) :: avlToListOnto r acc) in
    rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
    rewrite insertPast f x y (avlToListOnto l []) ((z, w) :: avlToListOnto r acc) (aboveAll laws x z (Left e) _ bl) in
    rewrite e in Refl
  insertAtOnto laws f x y b l z w r acc GT e a below =
    let bl = leftBelow laws l z w (avlToListOnto r acc) a
        ar = nodeRest l z w (avlToListOnto r acc) a in
    rewrite intoRightOnto b l z w (avlInsert f x y r) acc in
    rewrite insertOnto laws f x y r acc ar below in
    rewrite ontoApp l ((z, w) :: insertEntry f x y (avlToListOnto r acc)) in
    rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
    rewrite insertPast f x y (avlToListOnto l []) ((z, w) :: avlToListOnto r acc) (aboveAll laws x z (Right e) _ bl) in
    rewrite e in Refl

mutual
  0 deleteOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (t : Avl h k v) -> (acc : List (k, v))
              -> KeysAscend Prelude.compare (avlToListOnto t acc) -> KeyBelow Prelude.compare x acc
              -> deletionOnto t (avlDelete x t) acc = deleteEntry x (avlToListOnto t acc)
  deleteOnto _ x Tip [] _ KeyBelowNil = Refl
  deleteOnto _ x Tip ((z, w) :: es) _ (KeyBelowHead p) = rewrite p in Refl
  deleteOnto laws x (Node b l z w r) acc a below = deleteAtOnto laws x b l z w r acc (compare x z) Refl a below

  0 deleteAtOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (b : Balance hl hr h) -> (l : Avl hl k v) -> (z : k) -> (w : v) -> (r : Avl hr k v)
                -> (acc : List (k, v)) -> (c : Ordering) -> compare x z = c -> KeysAscend Prelude.compare (avlToListOnto l ((z, w) :: avlToListOnto r acc))
                -> KeyBelow Prelude.compare x acc
                -> deletionOnto (Node b l z w r) (deleteAt x c b l z w r) acc
                   = deleteEntry x (avlToListOnto l ((z, w) :: avlToListOnto r acc))
  deleteAtOnto laws x b l z w r acc LT e a _ =
    trans (fromLeftOnto b l (avlDelete x l) z w r acc)
          (deleteOnto laws x l ((z, w) :: avlToListOnto r acc) a (KeyBelowHead e))
  deleteAtOnto laws x b l z w r acc EQ e a _ =
    let bl = leftBelow laws l z w (avlToListOnto r acc) a in
    rewrite withoutRootOnto r b l acc in
    rewrite ontoApp l (avlToListOnto r acc) in
    rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
    rewrite deletePast x (avlToListOnto l []) ((z, w) :: avlToListOnto r acc) (aboveAll laws x z (Left e) _ bl) in
    rewrite e in Refl
  deleteAtOnto laws x b l z w r acc GT e a below =
    let bl = leftBelow laws l z w (avlToListOnto r acc) a
        ar = nodeRest l z w (avlToListOnto r acc) a in
    rewrite fromRightOnto b l z w r (avlDelete x r) acc in
    rewrite deleteOnto laws x r acc ar below in
    rewrite ontoApp l ((z, w) :: deleteEntry x (avlToListOnto r acc)) in
    rewrite ontoApp l ((z, w) :: avlToListOnto r acc) in
    rewrite deletePast x (avlToListOnto l []) ((z, w) :: avlToListOnto r acc) (aboveAll laws x z (Right e) _ bl) in
    rewrite e in Refl

0 sizedInsertionList : (n : Nat) -> (i : Insertion h k v) -> mapToList (sizedInsertion n i) = insertionOnto i []
sizedInsertionList _ (Added (Same _)) = Refl
sizedInsertionList _ (Added (Grew _)) = Refl
sizedInsertionList _ (Combined _) = Refl

0 sizedDeletionList : (n : Nat) -> (t : Avl h k v) -> (d : Deletion h k v) -> mapToList (sizedDeletion n t d) = deletionOnto t d []
sizedDeletionList _ _ (Removed (Kept _)) = Refl
sizedDeletionList _ _ (Removed (Shrunk _)) = Refl
sizedDeletionList _ _ Absent = Refl

||| An insertion's entries: the list function's, over an ascending map.
export
0 toListInsert : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (f : v -> v -> v) -> (x : k) -> (y : v) -> (m : TotalMap k v)
              -> KeysAscend Prelude.compare (mapToList m) -> mapToList (insertWithMap f x y m) = insertEntry f x y (mapToList m)
toListInsert laws f x y (MkTotalMap n t) a =
  trans (sizedInsertionList n (avlInsert f x y t)) (insertOnto laws f x y t [] a KeyBelowNil)

||| A deletion's entries: the list function's, over an ascending map.
export
0 toListDelete : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (m : TotalMap k v)
              -> KeysAscend Prelude.compare (mapToList m) -> mapToList (deleteMap x m) = deleteEntry x (mapToList m)
toListDelete laws x (MkTotalMap n t) a = trans (sizedDeletionList n t (avlDelete x t)) (deleteOnto laws x t [] a KeyBelowNil)

||| A lookup: the list function's, over an ascending map.
export
0 lookupToList : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (m : TotalMap k v)
              -> KeysAscend Prelude.compare (mapToList m) -> lookupMap x m = lookupEntry x (mapToList m)
lookupToList laws x (MkTotalMap _ t) a = lookupOnto laws x t [] a KeyBelowNil

||| Membership: the list lookup's.
export
0 memberToList : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (m : TotalMap k v)
              -> KeysAscend Prelude.compare (mapToList m) -> memberMap x m = isFound (lookupEntry x (mapToList m))
memberToList laws x m a = cong isFound (lookupToList laws x m a)

||| The empty map's entries.
export
0 toListEmpty : mapToList (emptyMap {k} {v}) = []
toListEmpty = Refl

0 ontoMap : (f : a -> b) -> (t : Avl h k a) -> (acc : List (k, a))
         -> avlToListOnto (avlMap f t) (mapEntryValues f acc) = mapEntryValues f (avlToListOnto t acc)
ontoMap f Tip acc = Refl
ontoMap f (Node _ l z w r) acc =
  rewrite ontoMap f r acc in ontoMap f l ((z, w) :: avlToListOnto r acc)

||| A map's values mapped: its entries' values mapped.
export
0 toListValues : (f : a -> b) -> (m : TotalMap k a) -> mapToList (mapValues f m) = mapEntryValues f (mapToList m)
toListValues f (MkTotalMap _ t) = ontoMap f t []

-- KeysAscend lists stay ascending under the list functions.

0 belowInsert : {auto o : Ord k} -> (f : v -> v -> v) -> (x : k) -> (y : v) -> (z : k) -> Prelude.compare z x = LT
             -> (es : List (k, v)) -> KeyBelow Prelude.compare z es -> KeyBelow Prelude.compare z (insertEntry f x y es)
belowInsert f x y z zx [] _ = KeyBelowHead zx
belowInsert f x y z zx ((a, b) :: es) (KeyBelowHead za) = on (compare x a) Refl
  where
    on : (c : Ordering) -> compare x a = c -> KeyBelow Prelude.compare z (insertEntry f x y ((a, b) :: es))
    on LT e = rewrite e in KeyBelowHead zx
    on EQ e = rewrite e in KeyBelowHead za
    on GT e = rewrite e in KeyBelowHead za

||| An insertion into an ascending list is ascending.
export
0 insertAscending : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (f : v -> v -> v) -> (x : k) -> (y : v)
                 -> (es : List (k, v)) -> KeysAscend Prelude.compare es -> KeysAscend Prelude.compare (insertEntry f x y es)
insertAscending laws f x y [] AscendNil = AscendCons KeyBelowNil AscendNil
insertAscending laws f x y ((z, w) :: es) (AscendCons bz a) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c -> KeysAscend Prelude.compare (insertEntry f x y ((z, w) :: es))
    on LT e = rewrite e in AscendCons (KeyBelowHead e) (AscendCons bz a)
    on EQ e = rewrite e in AscendCons bz a
    on GT e = rewrite e in AscendCons (belowInsert f x y z (laws.flipGT x z e) es bz) (insertAscending laws f x y es a)

0 belowTrans : {0 es : List (k, v)} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (z, a : k) -> Prelude.compare z a = LT
            -> KeyBelow Prelude.compare a es -> KeyBelow Prelude.compare z es
belowTrans _ _ _ _ KeyBelowNil = KeyBelowNil
belowTrans laws z a za (KeyBelowHead ac) = KeyBelowHead (laws.transLT z a _ za ac)

0 belowDelete : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (z : k) -> (es : List (k, v))
             -> KeysAscend Prelude.compare es -> KeyBelow Prelude.compare z es -> KeyBelow Prelude.compare z (deleteEntry x es)
belowDelete laws x z [] _ _ = KeyBelowNil
belowDelete laws x z ((a, b) :: es) (AscendCons ba _) (KeyBelowHead za) = on (compare x a) Refl
  where
    on : (c : Ordering) -> compare x a = c -> KeyBelow Prelude.compare z (deleteEntry x ((a, b) :: es))
    on LT e = rewrite e in KeyBelowHead za
    on GT e = rewrite e in KeyBelowHead za
    on EQ e = rewrite e in belowTrans laws z a za ba

||| A deletion from an ascending list is ascending.
export
0 deleteAscending : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (es : List (k, v))
                 -> KeysAscend Prelude.compare es -> KeysAscend Prelude.compare (deleteEntry x es)
deleteAscending laws x [] AscendNil = AscendNil
deleteAscending laws x ((z, w) :: es) (AscendCons bz a) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c -> KeysAscend Prelude.compare (deleteEntry x ((z, w) :: es))
    on LT e = rewrite e in AscendCons bz a
    on EQ e = rewrite e in a
    on GT e = rewrite e in AscendCons (belowDelete laws x z es a bz) (deleteAscending laws x es a)

||| A list inserted into an ascending list is ascending.
export
0 insertAllAscending : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (acc, es : List (k, v))
                    -> KeysAscend Prelude.compare acc -> KeysAscend Prelude.compare (insertEntries acc es)
insertAllAscending laws acc [] a = a
insertAllAscending laws acc ((z, w) :: es) a = insertAllAscending laws _ es (insertAscending laws const z w acc a)

0 insertAllOnto : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (m : TotalMap k v) -> (es : List (k, v))
               -> KeysAscend Prelude.compare (mapToList m) -> mapToList (insertAllMap m es) = insertEntries (mapToList m) es
insertAllOnto laws m [] _ = Refl
insertAllOnto laws m ((z, w) :: es) a =
  let step = toListInsert laws const z w m a in
  rewrite insertAllOnto laws (insertMap z w m) es (rewrite step in insertAscending laws const z w (mapToList m) a) in
  rewrite step in Refl

||| A map from a list: the list's entries inserted, in order, into the empty list.
export
0 toListFromList : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (es : List (k, v))
                -> mapToList (mapFromList es) = insertEntries [] es
toListFromList laws es = insertAllOnto laws emptyMap es AscendNil

------------------------------------------------------------------------------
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A partition of elements into classes (union by rank, each union's two paths compressed): an element no union named
||| is its own class, so every element is one, whatever its value. Every stored parent link was made by a union, and a
||| chain follows distinct links, so it is at most `links` long.
export
record DisjointSet where
  constructor MkDisjointSet
  parents : TotalMap Bits32 Bits32
  ranks   : TotalMap Bits32 Bits32
  links   : Nat

||| Every element its own class.
export
disjointSet : DisjointSet
disjointSet = MkDisjointSet emptyMap emptyMap 0

-- fuel: a parent chain is at most `links` long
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The representative of an element's class (O(log n) by rank; the paths unions walk are compressed there).
export
classRoot : Bits32 -> DisjointSet -> Bits32
classRoot x ds = findRoot (S ds.links) x ds.parents

||| Merge the classes of two elements, their paths compressed; the representative of the merged class.
export
unionClasses : Bits32 -> Bits32 -> DisjointSet -> (Bits32, DisjointSet)
unionClasses a b (MkDisjointSet ps rs n) =
  let fuel = S n
      x = findRoot fuel a ps
      y = findRoot fuel b ps
      ps' = compress fuel y b (compress fuel x a ps)
   in if x == y
        then (x, MkDisjointSet ps' rs n)
        else
          let rankX = lookupElim 0 id (lookupMap x rs)
              rankY = lookupElim 0 id (lookupMap y rs)
           in if rankX < rankY then (y, MkDisjointSet (insertMap x y ps') rs (S n))
              else if rankY < rankX then (x, MkDisjointSet (insertMap y x ps') rs (S n))
              else (x, MkDisjointSet (insertMap y x ps') (insertMap x (rankX + 1) rs) (S n))

||| Whether two elements are in one class.
export
sameClass : Bits32 -> Bits32 -> DisjointSet -> Bool
sameClass a b ds = classRoot a ds == classRoot b ds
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
