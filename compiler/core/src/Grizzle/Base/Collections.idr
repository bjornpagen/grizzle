module Grizzle.Base.Collections

import Data.List
import Grizzle.Base.Prelude

%default total

-- Total AVL-balanced finite map (no optional wrapper; lookups return Lookup)

data MapTree : Type -> Type -> Type where
  Tip : MapTree k v
  Bin : (height : Nat) -> MapTree k v -> k -> v -> MapTree k v -> MapTree k v

treeHeight : MapTree k v -> Nat
treeHeight Tip = 0
treeHeight (Bin h _ _ _ _) = h

mkBin : MapTree k v -> k -> v -> MapTree k v -> MapTree k v
mkBin l k v r = Bin (S (max (treeHeight l) (treeHeight r))) l k v r

rotLeft : MapTree k v -> k -> v -> MapTree k v -> MapTree k v
rotLeft l k v (Bin _ rl rk rv rr) = mkBin (mkBin l k v rl) rk rv rr
rotLeft l k v Tip = mkBin l k v Tip

rotRight : MapTree k v -> k -> v -> MapTree k v -> MapTree k v
rotRight (Bin _ ll lk lv lr) k v r = mkBin ll lk lv (mkBin lr k v r)
rotRight Tip k v r = mkBin Tip k v r

balance : MapTree k v -> k -> v -> MapTree k v -> MapTree k v
balance l k v r =
  let hl = treeHeight l
      hr = treeHeight r
   in if hl > S hr
        then case l of
          Bin _ ll lk lv lr =>
            if treeHeight lr > treeHeight ll
              then rotRight (rotLeft ll lk lv lr) k v r
              else rotRight l k v r
          Tip => mkBin l k v r
        else if hr > S hl
          then case r of
            Bin _ rl rk rv rr =>
              if treeHeight rl > treeHeight rr
                then rotLeft l k v (rotRight rl rk rv rr)
                else rotLeft l k v r
            Tip => mkBin l k v r
          else mkBin l k v r

treeLookup : Ord k => k -> MapTree k v -> Lookup v
treeLookup _ Tip = Missing
treeLookup target (Bin _ l k v r) =
  case compare target k of
    LT => treeLookup target l
    GT => treeLookup target r
    EQ => Found v

treeInsert : Ord k => (v -> v -> v) -> k -> v -> MapTree k v -> (Bool, MapTree k v)
treeInsert _ target val Tip = (True, Bin 1 Tip target val Tip)
treeInsert combine target val (Bin _ l k v r) =
  case compare target k of
    LT => let (added, l') = treeInsert combine target val l
           in (added, balance l' k v r)
    GT => let (added, r') = treeInsert combine target val r
           in (added, balance l k v r')
    EQ => (False, mkBin l k (combine val v) r)

removeMin : MapTree k v -> k -> v -> MapTree k v -> (k, v, MapTree k v)
removeMin Tip k v r = (k, v, r)
removeMin (Bin _ ll lk lv lr) k v r =
  let (mk, mv, l') = removeMin ll lk lv lr
   in (mk, mv, balance l' k v r)

treeDelete : Ord k => k -> MapTree k v -> (Bool, MapTree k v)
treeDelete _ Tip = (False, Tip)
treeDelete target (Bin _ l k v r) =
  case compare target k of
    LT => let (removed, l') = treeDelete target l
           in (removed, if removed then balance l' k v r else mkBin l k v r)
    GT => let (removed, r') = treeDelete target r
           in (removed, if removed then balance l k v r' else mkBin l k v r)
    EQ => case r of
            Tip => (True, l)
            Bin _ rl rk rv rr =>
              let (sk, sv, r') = removeMin rl rk rv rr
               in (True, balance l sk sv r')

treeMap : (a -> b) -> MapTree k a -> MapTree k b
treeMap _ Tip = Tip
treeMap f (Bin h l k v r) = Bin h (treeMap f l) k (f v) (treeMap f r)

treeToListOnto : MapTree k v -> List (k, v) -> List (k, v)
treeToListOnto Tip acc = acc
treeToListOnto (Bin _ l k v r) acc = treeToListOnto l ((k, v) :: treeToListOnto r acc)

treeFoldl : (acc -> k -> v -> acc) -> acc -> MapTree k v -> acc
treeFoldl _ acc Tip = acc
treeFoldl f acc (Bin _ l k v r) =
  let acc1 = treeFoldl f acc l
      acc2 = f acc1 k v
   in treeFoldl f acc2 r

||| Total ordered finite map backed by an AVL tree.
export
data TotalMap : Type -> Type -> Type where
  MkTotalMap : (sz : Nat) -> (tree : MapTree k v) -> TotalMap k v

export
emptyMap : TotalMap k v
emptyMap = MkTotalMap 0 Tip

export
singletonMap : k -> v -> TotalMap k v
singletonMap k v = MkTotalMap 1 (Bin 1 Tip k v Tip)

export
mapSize : TotalMap k v -> Nat
mapSize (MkTotalMap sz _) = sz

export
mapIsEmpty : TotalMap k v -> Bool
mapIsEmpty (MkTotalMap Z _) = True
mapIsEmpty (MkTotalMap (S _) _) = False

export
lookupMap : Ord k => k -> TotalMap k v -> Lookup v
lookupMap k (MkTotalMap _ t) = treeLookup k t

export
lookupMapOr : Ord k => v -> k -> TotalMap k v -> v
lookupMapOr def k m =
  case lookupMap k m of
    Found v => v
    Missing => def

export
memberMap : Ord k => k -> TotalMap k v -> Bool
memberMap k m =
  case lookupMap k m of
    Found _ => True
    Missing => False

export
insertWithMap : Ord k => (v -> v -> v) -> k -> v -> TotalMap k v -> TotalMap k v
insertWithMap combine k v (MkTotalMap sz t) =
  let (added, t') = treeInsert combine k v t
   in MkTotalMap (if added then S sz else sz) t'

export
insertMap : Ord k => k -> v -> TotalMap k v -> TotalMap k v
insertMap = insertWithMap (\newVal, _ => newVal)

export
deleteMap : Ord k => k -> TotalMap k v -> TotalMap k v
deleteMap k (MkTotalMap sz t) =
  let (removed, t') = treeDelete k t
   in MkTotalMap (if removed then minus sz 1 else sz) t'

export
mapValues : (a -> b) -> TotalMap k a -> TotalMap k b
mapValues f (MkTotalMap sz t) = MkTotalMap sz (treeMap f t)

export
mapToList : TotalMap k v -> List (k, v)
mapToList (MkTotalMap _ t) = treeToListOnto t []

export
mapKeys : TotalMap k v -> List k
mapKeys m = map fst (mapToList m)

export
mapVals : TotalMap k v -> List v
mapVals m = map snd (mapToList m)

export
mapFromList : Ord k => List (k, v) -> TotalMap k v
mapFromList = go emptyMap
  where
    go : TotalMap k v -> List (k, v) -> TotalMap k v
    go acc [] = acc
    go acc ((k, v) :: rest) = go (insertMap k v acc) rest

export
foldlMap : (acc -> k -> v -> acc) -> acc -> TotalMap k v -> acc
foldlMap f acc (MkTotalMap _ t) = treeFoldl f acc t

export
unionMapWith : Ord k => (v -> v -> v) -> TotalMap k v -> TotalMap k v -> TotalMap k v
unionMapWith combine m1 m2 =
  foldlMap (\acc, k, v => insertWithMap (\oldV, newV => combine oldV newV) k v acc) m1 m2

-- Explicit state-threaded memoization (no module-level state)

public export
data MemoRes : Type -> Type -> Type where
  MkMemoRes : (state : s) -> (val : a) -> MemoRes s a

public export
record Memo (s : Type) (a : Type) where
  constructor MkMemo
  runMemo : s -> MemoRes s a

export
evalMemo : s -> Memo s a -> a
evalMemo s m =
  let MkMemoRes _ v = runMemo m s
   in v

export
execMemo : s -> Memo s a -> s
execMemo s m =
  let MkMemoRes s' _ = runMemo m s
   in s'

export
pureMemo : a -> Memo s a
pureMemo x = MkMemo (\s => MkMemoRes s x)

export
mapMemo : (a -> b) -> Memo s a -> Memo s b
mapMemo f m = MkMemo (\s => let MkMemoRes s' a = runMemo m s in MkMemoRes s' (f a))

export
bindMemo : Memo s a -> (a -> Memo s b) -> Memo s b
bindMemo m k = MkMemo (\s => let MkMemoRes s' a = runMemo m s in runMemo (k a) s')

export
getMemo : Memo s s
getMemo = MkMemo (\s => MkMemoRes s s)

export
putMemo : s -> Memo s ()
putMemo s = MkMemo (\_ => MkMemoRes s ())

export
modifyMemo : (s -> s) -> Memo s ()
modifyMemo f = MkMemo (\s => MkMemoRes (f s) ())

export
Functor (Memo s) where
  map = mapMemo

export
Applicative (Memo s) where
  pure = pureMemo
  mf <*> ma = bindMemo mf (\f => mapMemo f ma)

export
Monad (Memo s) where
  (>>=) = bindMemo

export
memoize : Ord k
       => (s -> TotalMap k v)
       -> (TotalMap k v -> s -> s)
       -> k
       -> Memo s v
       -> Memo s v
memoize getTbl setTbl key compute =
  bindMemo getMemo (\st =>
    case lookupMap key (getTbl st) of
      Found v => pureMemo v
      Missing =>
        bindMemo compute (\v =>
          bindMemo getMemo (\st' =>
            bindMemo (putMemo (setTbl (insertMap key v (getTbl st')) st')) (\_ =>
              pureMemo v))))

export
traverseMemo : (a -> Memo s b) -> List a -> Memo s (List b)
traverseMemo _ [] = pureMemo []
traverseMemo f (x :: xs) =
  bindMemo (f x) (\y =>
    bindMemo (traverseMemo f xs) (\ys =>
      pureMemo (y :: ys)))

export
foldMemo : (acc -> a -> Memo s acc) -> acc -> List a -> Memo s acc
foldMemo _ acc [] = pureMemo acc
foldMemo f acc (x :: xs) =
  bindMemo (f acc x) (\acc' => foldMemo f acc' xs)

-- Disjoint-set forest (union by rank, path compression, explicit fuel for totality)

||| Equivalence-class partition over dense Bits32 element identifiers.
export
data DisjointSet : Type where
  MkDisjointSet : (size : Bits32)
               -> (parents : TotalMap Bits32 Bits32)
               -> (ranks : TotalMap Bits32 Bits32)
               -> DisjointSet

public export
data FindRes : Type where
  MkFindRes : (root : Bits32) -> (ds : DisjointSet) -> FindRes

public export
data UnionRes : Type where
  AlreadySame : (root : Bits32) -> (ds : DisjointSet) -> UnionRes
  Merged      : (newRoot : Bits32) -> (oldRoot : Bits32) -> (ds : DisjointSet) -> UnionRes

public export
data SameRes : Type where
  SameClass : (root : Bits32) -> (ds : DisjointSet) -> SameRes
  DiffClass : (rootA : Bits32) -> (rootB : Bits32) -> (ds : DisjointSet) -> SameRes

public export
data AddElemRes : Type where
  MkAddElemRes : (elemId : Bits32) -> (ds : DisjointSet) -> AddElemRes

export
emptyDisjointSet : DisjointSet
emptyDisjointSet = MkDisjointSet 0 emptyMap emptyMap

export
initDisjointSet : (count : Bits32) -> DisjointSet
initDisjointSet count = MkDisjointSet count emptyMap emptyMap

export
dsSize : DisjointSet -> Bits32
dsSize (MkDisjointSet sz _ _) = sz

export
dsAddElem : DisjointSet -> AddElemRes
dsAddElem (MkDisjointSet sz ps rs) = MkAddElemRes sz (MkDisjointSet (sz + 1) ps rs)

findFuel : Nat -> Bits32 -> TotalMap Bits32 Bits32 -> (Bits32, TotalMap Bits32 Bits32)
findFuel Z x ps = (x, ps)
findFuel (S fuel) x ps =
  case lookupMap x ps of
    Missing => (x, ps)
    Found p =>
      if p == x
        then (x, ps)
        else
          let (root, ps1) = findFuel fuel p ps
           in (root, insertMap x root ps1)

findPureFuel : Nat -> Bits32 -> TotalMap Bits32 Bits32 -> Bits32
findPureFuel Z x _ = x
findPureFuel (S fuel) x ps =
  case lookupMap x ps of
    Missing => x
    Found p => if p == x then x else findPureFuel fuel p ps

export
dsFind : Bits32 -> DisjointSet -> FindRes
dsFind x (MkDisjointSet sz ps rs) =
  let (root, ps') = findFuel (S (cast sz)) x ps
   in MkFindRes root (MkDisjointSet sz ps' rs)

export
dsFindReadOnly : Bits32 -> DisjointSet -> Bits32
dsFindReadOnly x (MkDisjointSet sz ps _) = findPureFuel (S (cast sz)) x ps

export
dsUnion : Bits32 -> Bits32 -> DisjointSet -> UnionRes
dsUnion a b ds0 =
  let MkFindRes ra ds1 = dsFind a ds0
      MkFindRes rb (MkDisjointSet sz ps rs) = dsFind b ds1
   in if ra == rb
        then AlreadySame ra (MkDisjointSet sz ps rs)
        else
          let rankA = lookupMapOr 0 ra rs
              rankB = lookupMapOr 0 rb rs
           in if rankA < rankB
                then Merged rb ra (MkDisjointSet sz (insertMap ra rb ps) rs)
                else if rankA > rankB
                  then Merged ra rb (MkDisjointSet sz (insertMap rb ra ps) rs)
                  else Merged ra rb (MkDisjointSet sz (insertMap rb ra ps) (insertMap ra (rankA + 1) rs))

export
dsSame : Bits32 -> Bits32 -> DisjointSet -> SameRes
dsSame a b ds0 =
  let MkFindRes ra ds1 = dsFind a ds0
      MkFindRes rb ds2 = dsFind b ds1
   in if ra == rb then SameClass ra ds2 else DiffClass ra rb ds2

export
dsClasses : DisjointSet -> List (Bits32, List Bits32)
-- HOLE dsClasses_group: group all element ids 0..dsSize-1 by their canonical root in ascending root and member order
dsClasses ds = ?dsClasses_group

-- Directed graphs, topological ordering, and strongly connected components

||| Directed graph stored as an ordered adjacency map (deterministic traversal).
export
data Graph : Type -> Type where
  MkGraph : (adj : TotalMap v (List v)) -> Graph v

export
emptyGraph : Graph v
emptyGraph = MkGraph emptyMap

export
addVertex : Ord v => v -> Graph v -> Graph v
addVertex v (MkGraph adj) =
  case lookupMap v adj of
    Found _ => MkGraph adj
    Missing => MkGraph (insertMap v [] adj)

export
addEdge : Ord v => (src : v) -> (dst : v) -> Graph v -> Graph v
addEdge src dst g0 =
  let MkGraph adj1 = addVertex dst (addVertex src g0)
      cur = lookupMapOr [] src adj1
   in MkGraph (insertMap src (dst :: cur) adj1)

export
graphFromEdges : Ord v => List v -> List (v, v) -> Graph v
graphFromEdges vs es =
  let g1 = foldl (\g, v => addVertex v g) emptyGraph vs
   in foldl (\g, (s, d) => addEdge s d g) g1 es

export
graphVertices : Graph v -> List v
graphVertices (MkGraph adj) = mapKeys adj

export
graphNeighbors : Ord v => v -> Graph v -> List v
graphNeighbors v (MkGraph adj) = lookupMapOr [] v adj

export
graphVertexCount : Graph v -> Nat
graphVertexCount (MkGraph adj) = mapSize adj

export
reverseGraph : Ord v => Graph v -> Graph v
reverseGraph (MkGraph adj) =
  let base = foldl (\g, v => addVertex v g) emptyGraph (mapKeys adj)
   in foldlMap (\g, src, dsts => foldl (\acc, dst => addEdge dst src acc) g dsts) base adj

public export
data TopoResult : Type -> Type where
  TopoOrder : (ordered : List v) -> TopoResult v
  TopoCycle : (cycleHead : v) -> (cycleTail : List v) -> TopoResult v

public export
data SccKind : Type where
  AcyclicSingleton : SccKind
  CyclicComponent  : SccKind

public export
record Scc (v : Type) where
  constructor MkScc
  sccKind : SccKind
  sccHead : v
  sccRest : List v

export
topoSort : Ord v => Graph v -> TopoResult v
-- HOLE topoSort_kahn: deterministic Kahn topological sort (sources before targets, lowest Ord vertex first); on cycle return a non-empty directed cycle in TopoCycle, O((V + E) log V)
topoSort g = ?topoSort_kahn

export
scc : Ord v => Graph v -> List (Scc v)
-- HOLE scc_tarjan: deterministic Tarjan strongly connected components in reverse condensation order (dependencies before dependents), marking self-loops or multi-node SCCs as CyclicComponent, O((V + E) log V)
scc g = ?scc_tarjan

export
hasCycle : Ord v => Graph v -> Bool
hasCycle g =
  case topoSort g of
    TopoOrder _   => False
    TopoCycle _ _ => True
