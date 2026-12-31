||| The decision of Migrate.Sequence's order: the specification's steps run over maps, O(log n) per operation, with an
||| erased proof that each map step mirrors the specification's step over the sorted catalog. A plan of m changes over
||| v installed objects and e dependency edges is decided in O((v + e + m) log v): each edge is counted when its object
||| is created and released when it is dropped, each object's attached keys are read once when it is dropped, and the
||| end catalog is compared once, linearly.
|||
||| The proof rests on Base.Collections' lemmas (a map's entries are its sorted list's) under the key order's laws,
||| which it takes as a parameter (`OrdLaws`): the decision proves `OrdLaws -> Ordered`, never postulating them.
module Grizzle.Migrate.Sequencing

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Sequence

%default total

-- The store over maps ---------------------------------------------------------------------------------------------

||| A catalog held in maps: each object's entry by key, its attached keys a set.
public export
FastCatalog : Type -> Type
FastCatalog k = TotalMap k (Entry k (TotalMap k ()))

||| An object's dependencies as a key set, through a map: O(d log d).
public export
fastCanon : Ord k => k -> List k -> KeySet k
fastCanon x ds = mapToList (deleteMap x (mapFromList (unitKeys ds)))

public export
fastStore : Ord k => Store k (FastCatalog k) (TotalMap k ())
fastStore =
  MkStore emptyMap lookupMap (insertWithMap Prelude.const) deleteMap mapToList emptyMap (\x, a => insertWithMap Prelude.const x () a) deleteMap
    memberMap (\a => map fst (mapToList a)) fastCanon

||| An entry as the specification holds it: its attached keys as their sorted list.
public export
viewEntry : Entry k (TotalMap k ()) -> Entry k (KeySet k)
viewEntry (MkEntry o d u a) = MkEntry o d u (mapToList a)

||| A catalog held in maps, as the specification holds it.
public export
view : FastCatalog k -> Catalog k
view m = mapEntryValues viewEntry (mapToList m)

-- Equal catalogs, decided ---------------------------------------------------------------------------------------------

public export
sameKey : Ord k => k -> k -> Bool
sameKey a b = case compare a b of
  EQ => True
  _ => False

public export
sameKeys : Ord k => KeySet k -> KeySet k -> Bool
sameKeys [] [] = True
sameKeys ((a, ()) :: as) ((b, ()) :: bs) = sameKey a b && sameKeys as bs
sameKeys _ _ = False

public export
sameOwner : Ord k => EntryOwner k -> EntryOwner k -> Bool
sameOwner Freestanding Freestanding = True
sameOwner (AttachedTo a) (AttachedTo b) = sameKey a b
sameOwner _ _ = False

public export
sameCatalog : Ord k => Catalog k -> Catalog k -> Bool
sameCatalog [] [] = True
sameCatalog ((a, MkEntry o1 d1 u1 t1) :: as) ((b, MkEntry o2 d2 u2 t2) :: bs) =
  sameKey a b && sameOwner o1 o2 && sameKeys d1 d2 && u1 == u2 && sameKeys t1 t2 && sameCatalog as bs
sameCatalog _ _ = False

0 andLeft : (a && b) = True -> a = True
andLeft {a = True} _ = Refl
andLeft {a = False} p = absurd p

0 andRight : (a && b) = True -> b = True
andRight {a = True} p = p
andRight {a = False} p = absurd p

0 sameKeyEq : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (a, b : k) -> sameKey a b = True -> a = b
sameKeyEq laws a b p with (compare a b) proof e
  _ | EQ = laws.eqIsEq a b e
  _ | LT = absurd p
  _ | GT = absurd p

0 sameKeysEq : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, y : KeySet k) -> sameKeys x y = True -> x = y
sameKeysEq _ [] [] _ = Refl
sameKeysEq laws ((a, ()) :: as) ((b, ()) :: bs) p =
  rewrite sameKeyEq laws a b (andLeft p) in cong ((b, ()) ::) (sameKeysEq laws as bs (andRight p))
sameKeysEq _ [] ((_, ()) :: _) p = absurd p
sameKeysEq _ ((_, ()) :: _) [] p = absurd p

0 sameOwnerEq : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, y : EntryOwner k) -> sameOwner x y = True -> x = y
sameOwnerEq _ Freestanding Freestanding _ = Refl
sameOwnerEq laws (AttachedTo a) (AttachedTo b) p = cong AttachedTo (sameKeyEq laws a b p)
sameOwnerEq _ Freestanding (AttachedTo _) p = absurd p
sameOwnerEq _ (AttachedTo _) Freestanding p = absurd p

0 natEq : (a, b : Nat) -> (a == b) = True -> a = b
natEq Z Z _ = Refl
natEq (S a) (S b) p = cong S (natEq a b p)
natEq Z (S _) p = absurd p
natEq (S _) Z p = absurd p

0 sameCatalogEq : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, y : Catalog k) -> sameCatalog x y = True -> x = y
sameCatalogEq _ [] [] _ = Refl
sameCatalogEq laws ((a, MkEntry o1 d1 u1 t1) :: as) ((b, MkEntry o2 d2 u2 t2) :: bs) p =
  let p1 = andLeft p
      p2 = andRight p
      p3 = andRight p2
      p4 = andRight p3
      p5 = andRight p4
      p6 = andRight p5 in
  rewrite sameKeyEq laws a b p1 in
  rewrite sameOwnerEq laws o1 o2 (andLeft p2) in
  rewrite sameKeysEq laws d1 d2 (andLeft p3) in
  rewrite natEq u1 u2 (andLeft p4) in
  rewrite sameKeysEq laws t1 t2 (andLeft p5) in
  cong ((b, MkEntry o2 d2 u2 t2) ::) (sameCatalogEq laws as bs p6)
sameCatalogEq _ [] ((_, MkEntry _ _ _ _) :: _) p = absurd p
sameCatalogEq _ ((_, MkEntry _ _ _ _) :: _) [] p = absurd p

-- The mirror: a map catalog and the specification's ---------------------------------------------------------------------

||| Each entry's attached keys ascend.
public export
AttachedAscend : Ord k => List (k, Entry k (TotalMap k ())) -> Type
AttachedAscend [] = ()
AttachedAscend ((_, e) :: es) = (KeysAscend Prelude.compare (mapToList (attached e)), AttachedAscend es)

||| What every map catalog the decision builds holds: its keys ascend, and each entry's attached keys ascend.
public export
Inv : Ord k => FastCatalog k -> Type
Inv m = (KeysAscend Prelude.compare (mapToList m), AttachedAscend (mapToList m))

||| A map lookup and the specification's, related: both missing, or both found with the same entry.
public export
data FindRel : (cmp : k -> k -> Ordering) -> Lookup (Entry k (TotalMap k ())) -> Lookup (Entry k (KeySet k)) -> Type where
  BothMissing : FindRel cmp Missing Missing
  BothFound : {0 own : EntryOwner k} -> {0 deps : KeySet k} -> {0 cnt : Nat} -> {0 att : TotalMap k ()}
           -> KeysAscend cmp (mapToList att) -> FindRel cmp (Found (MkEntry own deps cnt att)) (Found (MkEntry own deps cnt (mapToList att)))

0 findList : {auto o : Ord k} -> (x : k) -> (xs : List (k, Entry k (TotalMap k ()))) -> AttachedAscend xs
          -> FindRel Prelude.compare (lookupEntry x xs) (lookupEntry x (mapEntryValues Sequencing.viewEntry xs))
findList x [] _ = BothMissing
findList x ((z, MkEntry eo d u a) :: xs) (asc, rest) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c
      -> FindRel Prelude.compare (lookupEntry x ((z, MkEntry eo d u a) :: xs))
                                 (lookupEntry x (mapEntryValues Sequencing.viewEntry ((z, MkEntry eo d u a) :: xs)))
    on LT e = rewrite e in BothMissing
    on EQ e = rewrite e in BothFound asc
    on GT e = rewrite e in findList x xs rest

0 findSim : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (m : FastCatalog k) -> Inv m
         -> FindRel Prelude.compare (lookupMap x m) (lookupEntry x (view m))
findSim laws x m (asc, att) = rewrite lookupToList laws x m asc in findList x (mapToList m) att

0 valuesInsert : {auto o : Ord k} -> (f : a -> b) -> (x : k) -> (y : a) -> (xs : List (k, a))
              -> mapEntryValues f (insertEntry Prelude.const x y xs) = insertEntry Prelude.const x (f y) (mapEntryValues f xs)
valuesInsert f x y [] = Refl
valuesInsert f x y ((z, w) :: xs) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c
      -> mapEntryValues f (insertEntry Prelude.const x y ((z, w) :: xs)) = insertEntry Prelude.const x (f y) (mapEntryValues f ((z, w) :: xs))
    on LT e = rewrite e in Refl
    on EQ e = rewrite e in Refl
    on GT e = rewrite e in cong ((z, f w) ::) (valuesInsert f x y xs)

0 valuesDelete : {auto o : Ord k} -> (f : a -> b) -> (x : k) -> (xs : List (k, a))
              -> mapEntryValues f (deleteEntry x xs) = deleteEntry x (mapEntryValues f xs)
valuesDelete f x [] = Refl
valuesDelete f x ((z, w) :: xs) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c
      -> mapEntryValues f (deleteEntry x ((z, w) :: xs)) = deleteEntry x (mapEntryValues f ((z, w) :: xs))
    on LT e = rewrite e in Refl
    on EQ e = rewrite e in Refl
    on GT e = rewrite e in cong ((z, f w) ::) (valuesDelete f x xs)

0 attachedInsert : {auto o : Ord k} -> (x : k) -> (e : Entry k (TotalMap k ())) -> (xs : List (k, Entry k (TotalMap k ())))
                -> KeysAscend Prelude.compare (mapToList (attached e)) -> AttachedAscend xs
                -> AttachedAscend (insertEntry Prelude.const x e xs)
attachedInsert x e [] ae _ = (ae, ())
attachedInsert x e ((z, w) :: xs) ae (aw, rest) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c -> AttachedAscend (insertEntry Prelude.const x e ((z, w) :: xs))
    on LT eq = rewrite eq in (ae, (aw, rest))
    on EQ eq = rewrite eq in (ae, rest)
    on GT eq = rewrite eq in (aw, attachedInsert x e xs ae rest)

0 attachedDelete : {auto o : Ord k} -> (x : k) -> (xs : List (k, Entry k (TotalMap k ()))) -> AttachedAscend xs
                -> AttachedAscend (deleteEntry x xs)
attachedDelete x [] _ = ()
attachedDelete x ((z, w) :: xs) (aw, rest) = on (compare x z) Refl
  where
    on : (c : Ordering) -> compare x z = c -> AttachedAscend (deleteEntry x ((z, w) :: xs))
    on LT eq = rewrite eq in (aw, rest)
    on EQ eq = rewrite eq in rest
    on GT eq = rewrite eq in (aw, attachedDelete x xs rest)

||| An entry put into a map catalog: the specification's put of its view, the invariant kept.
0 putSim : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (e : Entry k (TotalMap k ())) -> (m : FastCatalog k)
        -> Inv m -> KeysAscend Prelude.compare (mapToList (attached e))
        -> (view (insertWithMap Prelude.const x e m) = insertEntry Prelude.const x (viewEntry e) (view m), Inv (insertWithMap Prelude.const x e m))
putSim laws x e m (asc, att) ae =
  let step = toListInsert laws Prelude.const x e m asc in
  ( rewrite step in valuesInsert viewEntry x e (mapToList m)
  , (rewrite step in insertAscending laws Prelude.const x e (mapToList m) asc, rewrite step in attachedInsert x e (mapToList m) ae att))

0 removeSim : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (m : FastCatalog k) -> Inv m
           -> (view (deleteMap x m) = deleteEntry x (view m), Inv (deleteMap x m))
removeSim laws x m (asc, att) =
  let step = toListDelete laws x m asc in
  ( rewrite step in valuesDelete viewEntry x (mapToList m)
  , (rewrite step in deleteAscending laws x (mapToList m) asc, rewrite step in attachedDelete x (mapToList m) att))

0 emptySim : {auto o : Ord k} -> (view (emptyMap {k} {v = Entry k (TotalMap k ())}) = [], Inv (emptyMap {k} {v = Entry k (TotalMap k ())}))
emptySim = (rewrite toListEmpty {k} {v = Entry k (TotalMap k ())} in Refl, (rewrite toListEmpty {k} {v = Entry k (TotalMap k ())} in AscendNil, rewrite toListEmpty {k} {v = Entry k (TotalMap k ())} in ()))

0 attachSim : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (a : TotalMap k ()) -> KeysAscend Prelude.compare (mapToList a)
           -> (mapToList (insertWithMap Prelude.const x () a) = insertEntry Prelude.const x () (mapToList a), KeysAscend Prelude.compare (mapToList (insertWithMap Prelude.const x () a)))
attachSim laws x a asc =
  let step = toListInsert laws Prelude.const x () a asc in (step, rewrite step in insertAscending laws Prelude.const x () (mapToList a) asc)

0 detachSim : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (a : TotalMap k ()) -> KeysAscend Prelude.compare (mapToList a)
           -> (mapToList (deleteMap x a) = deleteEntry x (mapToList a), KeysAscend Prelude.compare (mapToList (deleteMap x a)))
detachSim laws x a asc = let step = toListDelete laws x a asc in (step, rewrite step in deleteAscending laws x (mapToList a) asc)

0 canonSim : {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (ds : List k) -> fastCanon x ds = canonKeys x ds
canonSim laws x ds =
  let built = toListFromList laws (unitKeys ds)
      asc = replace {p = KeysAscend Prelude.compare} (sym built) (insertAllAscending laws [] (unitKeys ds) AscendNil) in
  rewrite toListDelete laws x (mapFromList (unitKeys ds)) asc in rewrite built in Refl


-- Each step mirrored ------------------------------------------------------------------------------------------------

||| A map step mirrored: whenever it proceeds, the specification's step proceeds to its view, the invariant kept.
public export
Mirrors : {k : Type} -> Ord k => Step k (FastCatalog k) -> Step k (Catalog k) -> Type
Mirrors r1 r2 = (m' : FastCatalog k) -> r1 = Proceeds m' -> (r2 = Proceeds (view m'), Inv m')

||| Two steps that proceed alike.
public export
SameProceeds : {k, t : Type} -> Step k t -> Step k t -> Type
SameProceeds r1 r2 = (y : t) -> r1 = Proceeds y -> r2 = Proceeds y

Uninhabited (Halts f = Proceeds y) where
  uninhabited Refl impossible

0 proceedsMirror : {k : Type} -> {auto o : Ord k} -> {m : FastCatalog k} -> Inv m -> Mirrors (Proceeds m) (Proceeds (view m))
proceedsMirror inv = \m', eq => case eq of Refl => (Refl, inv)

0 haltsMirror : {k : Type} -> {auto o : Ord k} -> {f : Misordered k} -> {r2 : Step k (Catalog k)} -> Mirrors (Halts f) r2
haltsMirror = \_, eq => absurd eq

0 haltsSame : {k, t : Type} -> {f : Misordered k} -> {r2 : Step k t} -> SameProceeds (Halts f) r2
haltsSame = \_, eq => absurd eq

0 mirrorsRight : {k : Type} -> {auto o : Ord k} -> {r1 : Step k (FastCatalog k)} -> {r2, r2' : Step k (Catalog k)}
              -> r2' = r2 -> Mirrors r1 r2' -> Mirrors r1 r2
mirrorsRight Refl h = h

0 mirrorsLeft : {k : Type} -> {auto o : Ord k} -> {r1, r1' : Step k (FastCatalog k)} -> {r2 : Step k (Catalog k)}
             -> r1' = r1 -> Mirrors r1' r2 -> Mirrors r1 r2
mirrorsLeft Refl h = h

0 thenMirror : {k : Type} -> {auto o : Ord k} -> (r1 : Step k (FastCatalog k)) -> (r2 : Step k (Catalog k))
            -> (f : FastCatalog k -> Step k (FastCatalog k)) -> (g : Catalog k -> Step k (Catalog k))
            -> Mirrors r1 r2 -> ((m1 : FastCatalog k) -> Inv m1 -> Mirrors (f m1) (g (view m1)))
            -> Mirrors (thenStep r1 f) (thenStep r2 g)
thenMirror (Proceeds m1) r2 f g h1 h2 = \m', eq =>
  let (e2, inv1) = h1 m1 Refl
      (e3, inv3) = h2 m1 inv1 m' eq in
  (trans (cong (\r => thenStep r g) e2) e3, inv3)
thenMirror (Halts _) _ _ _ _ _ = \_, eq => absurd eq

0 thenSameMirror : {k, t : Type} -> {auto o : Ord k} -> (t1, t2 : Step k t) -> (f : t -> Step k (FastCatalog k))
                -> (g : t -> Step k (Catalog k))
                -> SameProceeds t1 t2 -> ((y : t) -> Mirrors (f y) (g y)) -> Mirrors (thenStep t1 f) (thenStep t2 g)
thenSameMirror (Proceeds y) t2 f g h1 h2 = \m', eq =>
  let (e3, inv3) = h2 y m' eq in (trans (cong (\r => thenStep r g) (h1 y Refl)) e3, inv3)
thenSameMirror (Halts _) _ _ _ _ _ = \_, eq => absurd eq

0 countExt : (p, q : k -> Bool) -> ((d : k) -> p d = q d) -> (xs : List k) -> countWhere p xs = countWhere q xs
countExt p q same [] = Refl
countExt p q same (x :: xs) = rewrite same x in rewrite countExt p q same xs in Refl

0 outsideExt : (p, q : k -> Bool) -> ((d : k) -> p d = q d) -> (xs : List k) -> outside p xs = outside q xs
outsideExt p q same [] = Refl
outsideExt p q same (x :: xs) = rewrite same x in rewrite outsideExt p q same xs in Refl

||| A put into a map catalog, as the step it proceeds with.
0 putMirror : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (d : KeySet k)
           -> (u : Nat) -> (a : TotalMap k ()) -> (sa : KeySet k) -> mapToList a = sa -> KeysAscend Prelude.compare (mapToList a)
           -> (m : FastCatalog k) -> Inv m
           -> Mirrors (Proceeds (insertWithMap Prelude.const x (MkEntry eo d u a) m)) (Proceeds (insertEntry Prelude.const x (MkEntry eo d u sa) (view m)))
putMirror laws x eo d u a sa same asc m inv =
  let (eqv, inv') = putSim laws x (MkEntry eo d u a) m inv asc in
  mirrorsRight (cong Proceeds (trans eqv (cong (\s => insertEntry Prelude.const x (MkEntry eo d u s) (view m)) same))) (proceedsMirror inv')

mutual
  0 requireSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (xs : List k) -> (m : FastCatalog k) -> Inv m
              -> Mirrors (requireAll Sequencing.fastStore xs m) (requireAll Sequence.specStore xs (view m))
  requireSim laws [] m inv = proceedsMirror inv
  requireSim laws (x :: xs) m inv = requireFoundSim laws x xs m inv _ _ (findSim laws x m inv)

  0 requireFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (xs : List k) -> (m : FastCatalog k) -> Inv m
                   -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                   -> Mirrors (requireFound Sequencing.fastStore x xs m r1) (requireFound Sequence.specStore x xs (view m) r2)
  requireFoundSim laws x xs m inv _ _ BothMissing = haltsMirror
  requireFoundSim laws x xs m inv _ _ (BothFound _) = requireSim laws xs m inv

mutual
  0 bumpSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (ds : List k) -> (m : FastCatalog k) -> Inv m
           -> Mirrors (bumpAll Sequencing.fastStore x ds m) (bumpAll Sequence.specStore x ds (view m))
  bumpSim laws x [] m inv = proceedsMirror inv
  bumpSim laws x (d :: ds) m inv = bumpFoundSim laws x d ds m inv _ _ (findSim laws d m inv)

  0 bumpFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, d : k) -> (ds : List k) -> (m : FastCatalog k) -> Inv m
                -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                -> Mirrors (bumpFound Sequencing.fastStore x d ds m r1) (bumpFound Sequence.specStore x d ds (view m) r2)
  bumpFoundSim laws x d ds m inv _ _ BothMissing = haltsMirror
  bumpFoundSim laws x d ds m inv _ _ (BothFound {own} {deps} {cnt} {att} asc) =
    let (eqv, inv') = putSim laws d (MkEntry own deps (S cnt) att) m inv asc in
    mirrorsRight (cong (bumpAll Sequence.specStore x ds) eqv)
      (bumpSim laws x ds (insertWithMap Prelude.const d (MkEntry own deps (S cnt) att) m) inv')

mutual
  0 lowerSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (ds : List k) -> (m : FastCatalog k) -> Inv m
            -> Mirrors (lowerAll Sequencing.fastStore x ds m) (lowerAll Sequence.specStore x ds (view m))
  lowerSim laws x [] m inv = proceedsMirror inv
  lowerSim laws x (d :: ds) m inv = lowerFoundSim laws x d ds m inv _ _ (findSim laws d m inv)

  0 lowerFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, d : k) -> (ds : List k) -> (m : FastCatalog k) -> Inv m
                 -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                 -> Mirrors (lowerFound Sequencing.fastStore x d ds m r1) (lowerFound Sequence.specStore x d ds (view m) r2)
  lowerFoundSim laws x d ds m inv _ _ BothMissing = haltsMirror
  lowerFoundSim laws x d ds m inv _ _ (BothFound {own} {deps} {cnt} {att} asc) =
    let (eqv, inv') = putSim laws d (MkEntry own deps (minus cnt 1) att) m inv asc in
    mirrorsRight (cong (lowerAll Sequence.specStore x ds) eqv)
      (lowerSim laws x ds (insertWithMap Prelude.const d (MkEntry own deps (minus cnt 1) att) m) inv')

0 ownedOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, p : k) -> (m : FastCatalog k) -> Inv m
            -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
            -> Mirrors (ownedOn Sequencing.fastStore x p m r1) (ownedOn Sequence.specStore x p (view m) r2)
ownedOnSim laws x p m inv _ _ BothMissing = haltsMirror
ownedOnSim laws x p m inv _ _ (BothFound {own = AttachedTo _} _) = haltsMirror
ownedOnSim laws x p m inv _ _ (BothFound {own = Freestanding} {deps} {cnt} {att} asc) =
  let (aeq, aasc) = attachSim laws x att asc in
  putMirror laws p Freestanding deps cnt (insertWithMap Prelude.const x () att) _ aeq aasc m inv

0 ownCmpSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, p : k) -> (m : FastCatalog k) -> Inv m -> (c : Ordering)
           -> Mirrors (ownCmp Sequencing.fastStore x p m c) (ownCmp Sequence.specStore x p (view m) c)
ownCmpSim laws x p m inv EQ = haltsMirror
ownCmpSim laws x p m inv LT = ownedOnSim laws x p m inv _ _ (findSim laws p m inv)
ownCmpSim laws x p m inv GT = ownedOnSim laws x p m inv _ _ (findSim laws p m inv)

0 ownSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (m : FastCatalog k) -> Inv m
        -> Mirrors (ownWith Sequencing.fastStore x eo m) (ownWith Sequence.specStore x eo (view m))
ownSim laws x Freestanding m inv = proceedsMirror inv
ownSim laws x (AttachedTo p) m inv = ownCmpSim laws x p m inv (compare p x)

0 emptyAscend : {k : Type} -> {auto o : Ord k} -> KeysAscend Prelude.compare (mapToList (emptyMap {k} {v = ()}))
emptyAscend = rewrite toListEmpty {k} {v = ()} in AscendNil

0 createOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (ds : KeySet k)
             -> (m : FastCatalog k) -> Inv m -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
             -> Mirrors (createOn Sequencing.fastStore x eo ds m r1) (createOn Sequence.specStore x eo ds (view m) r2)
createOnSim laws x eo ds m inv _ _ (BothFound _) = haltsMirror
createOnSim laws x eo ds m inv _ _ BothMissing =
  thenMirror _ _ _ _ (ownSim laws x eo m inv) (\m1, inv1 =>
  thenMirror _ _ _ _ (bumpSim laws x (map fst ds) m1 inv1) (\m2, inv2 =>
    putMirror laws x eo ds 0 emptyMap [] (toListEmpty {k} {v = ()}) emptyAscend m2 inv2))

mutual
  0 tallySim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (inR1, inR2 : k -> Bool) -> ((d : k) -> inR1 d = inR2 d)
            -> (rs : List k) -> (m : FastCatalog k) -> Inv m -> (u, i : Nat)
            -> SameProceeds (tally Sequencing.fastStore inR1 rs m u i) (tally Sequence.specStore inR2 rs (view m) u i)
  tallySim laws inR1 inR2 same [] m inv u i = \_, eq => eq
  tallySim laws inR1 inR2 same (r :: rs) m inv u i = tallyFoundSim laws inR1 inR2 same r rs m inv u i _ _ (findSim laws r m inv)

  0 tallyFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (inR1, inR2 : k -> Bool) -> ((d : k) -> inR1 d = inR2 d)
                 -> (r : k) -> (rs : List k) -> (m : FastCatalog k) -> Inv m -> (u, i : Nat)
                 -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                 -> SameProceeds (tallyFound Sequencing.fastStore inR1 r rs m u i r1) (tallyFound Sequence.specStore inR2 r rs (view m) u i r2)
  tallyFoundSim laws inR1 inR2 same r rs m inv u i _ _ BothMissing = haltsSame
  tallyFoundSim laws inR1 inR2 same r rs m inv u i _ _ (BothFound {deps} {cnt} _) = \y, eq =>
    tallySim laws inR1 inR2 same rs m inv (cnt + u) (countWhere inR2 (map fst deps) + i) y
      (replace {p = \n => tally Sequencing.fastStore inR1 rs m (cnt + u) (n + i) = Proceeds y} (countExt inR1 inR2 same (map fst deps)) eq)

mutual
  0 releaseSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (inR1, inR2 : k -> Bool) -> ((d : k) -> inR1 d = inR2 d)
              -> (rs : List k) -> (m : FastCatalog k) -> Inv m
              -> Mirrors (release Sequencing.fastStore inR1 rs m) (release Sequence.specStore inR2 rs (view m))
  releaseSim laws inR1 inR2 same [] m inv = proceedsMirror inv
  releaseSim laws inR1 inR2 same (r :: rs) m inv = releaseFoundSim laws inR1 inR2 same r rs m inv _ _ (findSim laws r m inv)

  0 releaseFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (inR1, inR2 : k -> Bool) -> ((d : k) -> inR1 d = inR2 d)
                   -> (r : k) -> (rs : List k) -> (m : FastCatalog k) -> Inv m -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                   -> Mirrors (releaseFound Sequencing.fastStore inR1 r rs m r1) (releaseFound Sequence.specStore inR2 r rs (view m) r2)
  releaseFoundSim laws inR1 inR2 same r rs m inv _ _ BothMissing = haltsMirror
  releaseFoundSim laws inR1 inR2 same r rs m inv _ _ (BothFound {deps} _) =
    let lowered = replace {p = \l => Mirrors (lowerAll Sequencing.fastStore r l m) (lowerAll Sequence.specStore r (outside inR2 (map fst deps)) (view m))}
                    (sym (outsideExt inR1 inR2 same (map fst deps))) (lowerSim laws r (outside inR2 (map fst deps)) m inv) in
    thenMirror _ _ _ _ lowered (\m1, inv1 =>
      let (eqv, inv2) = removeSim laws r m1 inv1 in
      mirrorsRight (cong (release Sequence.specStore inR2 rs) eqv) (releaseSim laws inR1 inR2 same rs (deleteMap r m1) inv2))

0 detachOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, p : k) -> (m : FastCatalog k) -> Inv m
             -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
             -> Mirrors (detachOn Sequencing.fastStore x p m r1) (detachOn Sequence.specStore x p (view m) r2)
detachOnSim laws x p m inv _ _ BothMissing = haltsMirror
detachOnSim laws x p m inv _ _ (BothFound {own} {deps} {cnt} {att} asc) =
  let (deq, dasc) = detachSim laws x att asc in
  putMirror laws p own deps cnt (deleteMap x att) _ deq dasc m inv

0 detachWithSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (m : FastCatalog k) -> Inv m
               -> Mirrors (detachWith Sequencing.fastStore x eo m) (detachWith Sequence.specStore x eo (view m))
detachWithSim laws x Freestanding m inv = proceedsMirror inv
detachWithSim laws x (AttachedTo p) m inv = detachOnSim laws x p m inv _ _ (findSim laws p m inv)

0 takenOnSame : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (att : TotalMap k ()) -> KeysAscend Prelude.compare (mapToList att)
             -> (d : k) -> (c : Ordering) -> takenOn Sequencing.fastStore att d c = takenOn Sequence.specStore (mapToList att) d c
takenOnSame laws att asc d EQ = Refl
takenOnSame laws att asc d LT = memberToList laws d att asc
takenOnSame laws att asc d GT = memberToList laws d att asc

0 takenSame : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (att : TotalMap k ())
           -> KeysAscend Prelude.compare (mapToList att)
           -> (d : k) -> takenWith Sequencing.fastStore x att d = takenWith Sequence.specStore x (mapToList att) d
takenSame laws x att asc d = takenOnSame laws att asc d (compare d x)

0 dropWhenSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (inR1, inR2 : k -> Bool)
             -> ((d : k) -> inR1 d = inR2 d) -> (rs : List k) -> (m : FastCatalog k) -> Inv m -> (b : Bool)
             -> Mirrors (dropWhen Sequencing.fastStore x eo inR1 rs m b) (dropWhen Sequence.specStore x eo inR2 rs (view m) b)
dropWhenSim laws x eo inR1 inR2 same rs m inv False = haltsMirror
dropWhenSim laws x eo inR1 inR2 same rs m inv True =
  thenMirror _ _ _ _ (releaseSim laws inR1 inR2 same rs m inv) (\m1, inv1 => detachWithSim laws x eo m1 inv1)

0 afterTallySim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (inR1, inR2 : k -> Bool)
               -> ((d : k) -> inR1 d = inR2 d) -> (rs : List k) -> (m : FastCatalog k) -> Inv m -> (y : (Nat, Nat))
               -> Mirrors (afterTally Sequencing.fastStore x eo inR1 rs m y) (afterTally Sequence.specStore x eo inR2 rs (view m) y)
afterTallySim laws x eo inR1 inR2 same rs m inv (used, internal) = dropWhenSim laws x eo inR1 inR2 same rs m inv (used == internal)

0 dropOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (m : FastCatalog k) -> Inv m
           -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
           -> Mirrors (dropOn Sequencing.fastStore x m r1) (dropOn Sequence.specStore x (view m) r2)
dropOnSim laws x m inv _ _ BothMissing = haltsMirror
dropOnSim laws x m inv _ _ (BothFound {own} {att} asc) =
  thenSameMirror _ _ _ _ (tallySim laws _ _ (takenSame laws x att asc) (x :: map fst (mapToList att)) m inv 0 0)
    (afterTallySim laws x own (takenWith Sequencing.fastStore x att) (takenWith Sequence.specStore x (mapToList att))
      (takenSame laws x att asc) (x :: map fst (mapToList att)) m inv)

0 redepOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (ds : KeySet k) -> (m : FastCatalog k) -> Inv m
            -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
            -> Mirrors (redepOn Sequencing.fastStore x ds m r1) (redepOn Sequence.specStore x ds (view m) r2)
redepOnSim laws x ds m inv _ _ BothMissing = haltsMirror
redepOnSim laws x ds m inv _ _ (BothFound {own} {deps} {cnt} {att} asc) =
  thenMirror _ _ _ _ (lowerSim laws x (map fst deps) m inv) (\m1, inv1 =>
  thenMirror _ _ _ _ (bumpSim laws x (map fst ds) m1 inv1) (\m2, inv2 =>
    putMirror laws x own ds cnt att _ Refl asc m2 inv2))

mutual
  0 checkAbsentSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (ts : List k) -> (m : FastCatalog k) -> Inv m
                  -> SameProceeds (checkAbsentAll Sequencing.fastStore ts m) (checkAbsentAll Sequence.specStore ts (view m))
  checkAbsentSim _ [] _ _ = \_, eq => eq
  checkAbsentSim laws (t :: ts) m inv = checkAbsentFoundSim laws t ts m inv _ _ (findSim laws t m inv)

  0 checkAbsentFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (t : k) -> (ts : List k) -> (m : FastCatalog k) -> Inv m
                       -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                       -> SameProceeds (checkAbsentFound Sequencing.fastStore t ts m r1) (checkAbsentFound Sequence.specStore t ts (view m) r2)
  checkAbsentFoundSim laws _ ts m inv _ _ BothMissing = checkAbsentSim laws ts m inv
  checkAbsentFoundSim _ _ _ _ _ _ _ (BothFound _) = haltsSame

0 buildAttachedSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (f : k -> k) -> (xs : List k)
                  -> (a : TotalMap k ()) -> (sa : KeySet k) -> mapToList a = sa -> KeysAscend Prelude.compare (mapToList a)
                  -> ( mapToList (buildAttached Sequencing.fastStore f xs a) = buildAttached Sequence.specStore f xs sa
                     , KeysAscend Prelude.compare (mapToList (buildAttached Sequencing.fastStore f xs a)) )
buildAttachedSim _ _ [] _ _ same asc = (same, asc)
buildAttachedSim laws f (x :: xs) a sa same asc =
  let (aeq, aasc) = attachSim laws (f x) a asc in
  buildAttachedSim laws f xs (insertWithMap Prelude.const (f x) () a) (insertEntry Prelude.const (f x) () sa)
    (trans aeq (cong (insertEntry Prelude.const (f x) ()) same)) aasc

0 mapExt : (f, g : a -> b) -> ((x : a) -> f x = g x) -> (xs : List a) -> map f xs = map g xs
mapExt _ _ _ [] = Refl
mapExt f g h (x :: xs) = cong2 (::) (h x) (mapExt f g h xs)

0 anyDepRelocatedSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                    -> (from : k) -> (fromAtt : TotalMap k ()) -> KeysAscend Prelude.compare (mapToList fromAtt)
                    -> (ds : KeySet k)
                    -> anyDepRelocated Sequencing.fastStore from fromAtt ds
                       = anyDepRelocated Sequence.specStore from (mapToList fromAtt) ds
anyDepRelocatedSim _ _ _ _ [] = Refl
anyDepRelocatedSim laws from fromAtt fasc ((d, ()) :: ds) with (ordEq d from)
  _ | True = Refl
  _ | False with (memberMap d fromAtt) proof md
    _ | True = rewrite trans (sym (memberToList laws d fromAtt fasc)) md in Refl
    _ | False = rewrite trans (sym (memberToList laws d fromAtt fasc)) md in anyDepRelocatedSim laws from fromAtt fasc ds

0 renameRelocatedSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                    -> (from, to : k) -> (relAtt : k -> k) -> (fromAtt : TotalMap k ())
                    -> KeysAscend Prelude.compare (mapToList fromAtt) -> (d : k)
                    -> renameRelocated Sequencing.fastStore from to relAtt fromAtt d
                       = renameRelocated Sequence.specStore from to relAtt (mapToList fromAtt) d
renameRelocatedSim laws from to relAtt fromAtt fasc d with (ordEq d from)
  _ | True = Refl
  _ | False with (memberMap d fromAtt) proof md
    _ | True = rewrite trans (sym (memberToList laws d fromAtt fasc)) md in Refl
    _ | False = rewrite trans (sym (memberToList laws d fromAtt fasc)) md in Refl

0 relocateFromDepSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                    -> (from, to, oldSch, newSch : k) -> (relAtt : k -> k) -> (fromAtt : TotalMap k ())
                    -> KeysAscend Prelude.compare (mapToList fromAtt) -> (d : k)
                    -> relocateFromDep Sequencing.fastStore from to oldSch newSch relAtt fromAtt d
                       = relocateFromDep Sequence.specStore from to oldSch newSch relAtt (mapToList fromAtt) d
relocateFromDepSim laws from to oldSch newSch relAtt fromAtt fasc d with (ordEq d oldSch)
  _ | True = Refl
  _ | False = renameRelocatedSim laws from to relAtt fromAtt fasc d

0 relocateEntriesSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                    -> (from, to, oldSch, newSch : k) -> (relAtt : k -> k)
                    -> (fromAtt : TotalMap k ()) -> KeysAscend Prelude.compare (mapToList fromAtt)
                    -> (xs : List (k, Entry k (TotalMap k ()))) -> AttachedAscend xs
                    -> (acc : FastCatalog k) -> (accSpec : Catalog k) -> view acc = accSpec -> Inv acc
                    -> ( view (relocateEntries Sequencing.fastStore from to oldSch newSch relAtt fromAtt xs acc)
                         = relocateEntries Sequence.specStore from to oldSch newSch relAtt (mapToList fromAtt) (mapEntryValues Sequencing.viewEntry xs) accSpec
                       , Inv (relocateEntries Sequencing.fastStore from to oldSch newSch relAtt fromAtt xs acc) )
relocateEntriesSim _ _ _ _ _ _ _ _ [] _ _ _ veq inv = (veq, inv)
relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc ((x, MkEntry own deps u att) :: rest) (aasc, arest) acc accSpec veq inv
  with (ordEq x from)
  _ | True =
    let (req, rinv) = removeSim laws from acc inv
        (beq, basc) = buildAttachedSim laws relAtt (map fst (mapToList fromAtt)) emptyMap [] (toListEmpty {k} {v = ()}) emptyAscend
        deq = trans (canonSim laws to (map (relocateFromDep Sequencing.fastStore from to oldSch newSch relAtt fromAtt) (map fst deps)))
                    (cong (canonKeys to) (mapExt _ _ (relocateFromDepSim laws from to oldSch newSch relAtt fromAtt fasc) (map fst deps)))
        (peq, pinv) = putSim laws to
                        (MkEntry Freestanding
                          (fastCanon to (map (relocateFromDep Sequencing.fastStore from to oldSch newSch relAtt fromAtt) (map fst deps)))
                          u
                          (buildAttached Sequencing.fastStore relAtt (map fst (mapToList fromAtt)) emptyMap))
                        (deleteMap from acc) rinv basc
        veq' = trans peq
                 (trans (cong (\d => insertEntry Prelude.const to (MkEntry Freestanding d u (mapToList (buildAttached Sequencing.fastStore relAtt (map fst (mapToList fromAtt)) emptyMap))) (view (deleteMap from acc))) deq)
                        (cong2 (\at, a => insertEntry Prelude.const to (MkEntry Freestanding (canonKeys to (map (relocateFromDep Sequence.specStore from to oldSch newSch relAtt (mapToList fromAtt)) (map fst deps))) u at) a)
                           beq (trans req (cong (deleteEntry from) veq)))) in
    relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc rest arest _ _ veq' pinv
  _ | False with (memberMap x fromAtt) proof mem
    _ | True =
      let (req, rinv) = removeSim laws x acc inv
          deq = trans (canonSim laws (relAtt x) (map (renameRelocated Sequencing.fastStore from to relAtt fromAtt) (map fst deps)))
                      (cong (canonKeys (relAtt x)) (mapExt _ _ (renameRelocatedSim laws from to relAtt fromAtt fasc) (map fst deps)))
          (peq, pinv) = putSim laws (relAtt x)
                          (MkEntry (AttachedTo to) (fastCanon (relAtt x) (map (renameRelocated Sequencing.fastStore from to relAtt fromAtt) (map fst deps))) u att)
                          (deleteMap x acc) rinv aasc
          memS = trans (sym (memberToList laws x fromAtt fasc)) mem
          veq' = trans peq
                   (cong2 (\d, a => insertEntry Prelude.const (relAtt x) (MkEntry (AttachedTo to) d u (mapToList att)) a)
                      deq (trans req (cong (deleteEntry x) veq))) in
      rewrite memS in
      relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc rest arest _ _ veq' pinv
    _ | False with (anyDepRelocated Sequencing.fastStore from fromAtt deps) proof depHit
      _ | True =
        let deq = trans (canonSim laws x (map (renameRelocated Sequencing.fastStore from to relAtt fromAtt) (map fst deps)))
                        (cong (canonKeys x) (mapExt _ _ (renameRelocatedSim laws from to relAtt fromAtt fasc) (map fst deps)))
            (peq, pinv) = putSim laws x (MkEntry own (fastCanon x (map (renameRelocated Sequencing.fastStore from to relAtt fromAtt) (map fst deps))) (relocateUserCount oldSch newSch x u) att) acc inv aasc
            memS = trans (sym (memberToList laws x fromAtt fasc)) mem
            hitS = trans (sym (anyDepRelocatedSim laws from fromAtt fasc deps)) depHit
            veq' = trans peq
                     (cong2 (\d, a => insertEntry Prelude.const x (MkEntry own d (relocateUserCount oldSch newSch x u) (mapToList att)) a)
                        deq veq) in
        rewrite memS in
        rewrite hitS in
        relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc rest arest _ _ veq' pinv
      _ | False with (ordEq x oldSch || ordEq x newSch) proof schHit
        _ | True =
          let (peq, pinv) = putSim laws x (MkEntry own deps (relocateUserCount oldSch newSch x u) att) acc inv aasc
              memS = trans (sym (memberToList laws x fromAtt fasc)) mem
              hitS = trans (sym (anyDepRelocatedSim laws from fromAtt fasc deps)) depHit
              veq' = trans peq (cong (insertEntry Prelude.const x (MkEntry own deps (relocateUserCount oldSch newSch x u) (mapToList att))) veq) in
          rewrite memS in
          rewrite hitS in
          rewrite schHit in
          relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc rest arest _ _ veq' pinv
        _ | False =
          let memS = trans (sym (memberToList laws x fromAtt fasc)) mem
              hitS = trans (sym (anyDepRelocatedSim laws from fromAtt fasc deps)) depHit in
          rewrite memS in
          rewrite hitS in
          rewrite schHit in
          relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc rest arest acc accSpec veq inv

0 relocateOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
               -> (from, to, oldSch, newSch : k) -> (relAtt : k -> k) -> (m : FastCatalog k) -> Inv m
               -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
               -> Mirrors (relocateOn Sequencing.fastStore from to oldSch newSch relAtt m r1)
                          (relocateOn Sequence.specStore from to oldSch newSch relAtt (view m) r2)
relocateOnSim _ _ _ _ _ _ _ _ _ _ BothMissing = haltsMirror
relocateOnSim _ _ _ _ _ _ _ _ _ _ (BothFound {own = AttachedTo _} _) = haltsMirror
relocateOnSim laws from to oldSch newSch relAtt m inv _ _ (BothFound {own = Freestanding} {deps = fromDeps} {att = fromAtt} fasc)
  with (ordEq from to || ordEq oldSch newSch)
  _ | True = haltsMirror
  _ | False with (not (inKeyList oldSch (map fst fromDeps)))
    _ | True = haltsMirror
    _ | False with (not (distinctKeyList (to :: map relAtt (map fst (mapToList fromAtt)))))
      _ | True = haltsMirror
      _ | False =
        thenMirror _ _ _ _ (requireSim laws [oldSch, newSch] m inv) (\m1, inv1 =>
        thenSameMirror _ _ _ _ (checkAbsentSim laws (to :: map relAtt (map fst (mapToList fromAtt))) m1 inv1) (\_ =>
          let (req, rinv) = relocateEntriesSim laws from to oldSch newSch relAtt fromAtt fasc
                              (mapToList m1) (snd inv1) m1 (view m1) Refl inv1 in
          mirrorsRight (cong Proceeds req) (proceedsMirror rinv)))

0 renameAttachedParentSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                         -> (from, to, p : k) -> (ds : KeySet k) -> (m : FastCatalog k) -> Inv m
                         -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                         -> Mirrors (renameAttachedParent Sequencing.fastStore from to p ds m r1)
                                    (renameAttachedParent Sequence.specStore from to p ds (view m) r2)
renameAttachedParentSim _ _ _ _ _ _ _ _ _ BothMissing = haltsMirror
renameAttachedParentSim laws from to p ds m inv _ _ (BothFound {own = po} {deps = pd} {cnt = pu} {att = pat} pasc) =
  let (deq, dasc) = detachSim laws from pat pasc
      (aeq, aasc) = attachSim laws to (deleteMap from pat) dasc
      attEq = trans aeq (cong (insertEntry Prelude.const to ()) deq)
      (peq, pinv) = putSim laws p (MkEntry po pd pu (insertWithMap Prelude.const to () (deleteMap from pat))) m inv aasc
      c1Eq = trans peq (cong (\a => insertEntry Prelude.const p (MkEntry po pd pu a) (view m)) attEq)
      (req, rinv) = removeSim laws from (insertWithMap Prelude.const p (MkEntry po pd pu (insertWithMap Prelude.const to () (deleteMap from pat))) m) pinv
      c2Eq = trans req (cong (deleteEntry from) c1Eq)
      (qeq, qinv) = putSim laws to (MkEntry (AttachedTo p) ds 0 emptyMap) (deleteMap from (insertWithMap Prelude.const p (MkEntry po pd pu (insertWithMap Prelude.const to () (deleteMap from pat))) m)) rinv emptyAscend
      finalEq = trans qeq (cong2 (\a, s => insertEntry Prelude.const to (MkEntry (AttachedTo p) ds 0 a) s) (toListEmpty {k} {v = ()}) c2Eq) in
  mirrorsRight (cong Proceeds finalEq) (proceedsMirror qinv)

0 renameAttachedFreeSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                       -> (from, to, p : k) -> (ds : KeySet k) -> (m : FastCatalog k) -> Inv m
                       -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                       -> Mirrors (renameAttachedFree Sequencing.fastStore from to p ds m r1)
                                  (renameAttachedFree Sequence.specStore from to p ds (view m) r2)
renameAttachedFreeSim _ _ _ _ _ _ _ _ _ (BothFound _) = haltsMirror
renameAttachedFreeSim laws from to p ds m inv _ _ BothMissing =
  renameAttachedParentSim laws from to p ds m inv _ _ (findSim laws p m inv)

0 renameAttachedOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare
                     -> (from, to : k) -> (m : FastCatalog k) -> Inv m
                     -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                     -> Mirrors (renameAttachedOn Sequencing.fastStore from to m r1)
                                (renameAttachedOn Sequence.specStore from to (view m) r2)
renameAttachedOnSim _ _ _ _ _ _ _ BothMissing = haltsMirror
renameAttachedOnSim _ _ _ _ _ _ _ (BothFound {own = Freestanding} _) = haltsMirror
renameAttachedOnSim laws from to m inv _ _ (BothFound {own = AttachedTo p} {deps = ds} {cnt = u} {att = att} _)
  with (ordEq from to)
  _ | True = haltsMirror
  _ | False with (u /= 0 || not (null (map fst (mapToList att))))
    _ | True = haltsMirror
    _ | False = renameAttachedFreeSim laws from to p ds m inv _ _ (findSim laws to m inv)

||| Every effect's map step mirrors the specification's.
export
0 stepSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (e : Effect k) -> (m : FastCatalog k) -> Inv m
         -> Mirrors (stepWith Sequencing.fastStore e m) (stepWith Sequence.specStore e (view m))
stepSim laws (Creates x eo ds) m inv =
  mirrorsLeft (cong (\c => createOn Sequencing.fastStore x eo c m (lookupMap x m)) (sym (canonSim laws x ds)))
    (createOnSim laws x eo (canonKeys x ds) m inv _ _ (findSim laws x m inv))
stepSim laws (Drops x) m inv = dropOnSim laws x m inv _ _ (findSim laws x m inv)
stepSim laws (Redeps x ds) m inv =
  mirrorsLeft (cong (\c => redepOn Sequencing.fastStore x c m (lookupMap x m)) (sym (canonSim laws x ds)))
    (redepOnSim laws x (canonKeys x ds) m inv _ _ (findSim laws x m inv))
stepSim laws (Requires xs) m inv = requireSim laws xs m inv
stepSim laws (Relocates from to oldSch newSch relAtt) m inv =
  relocateOnSim laws from to oldSch newSch relAtt m inv _ _ (findSim laws from m inv)
stepSim laws (RenameAttached from to) m inv =
  renameAttachedOnSim laws from to m inv _ _ (findSim laws from m inv)
stepSim laws (Unmodeled _) m inv = haltsMirror

-- The catalog built, mirrored -----------------------------------------------------------------------------------------

||| A map catalog mirroring the specification's catalog `c`.
public export
MirrorsCatalog : {k : Type} -> Ord k => FastCatalog k -> Catalog k -> Type
MirrorsCatalog m c = (view m = c, Inv m)

0 putCatalog : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (d : KeySet k)
            -> (u : Nat) -> (a : TotalMap k ()) -> (sa : KeySet k) -> mapToList a = sa -> KeysAscend Prelude.compare (mapToList a)
            -> (m : FastCatalog k) -> Inv m
            -> MirrorsCatalog (insertWithMap Prelude.const x (MkEntry eo d u a) m) (insertEntry Prelude.const x (MkEntry eo d u sa) (view m))
putCatalog laws x eo d u a sa same asc m inv =
  let (eqv, inv') = putSim laws x (MkEntry eo d u a) m inv asc in
  (trans eqv (cong (\s => insertEntry Prelude.const x (MkEntry eo d u s) (view m)) same), inv')

0 placeSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (os : List (Described k)) -> (m : FastCatalog k) -> Inv m
          -> MirrorsCatalog (placeAll Sequencing.fastStore os m) (placeAll Sequence.specStore os (view m))
placeSim laws [] m inv = (Refl, inv)
placeSim laws (MkDescribed x eo ds :: os) m inv =
  let (eqv, inv') = putCatalog laws x eo (fastCanon x ds) 0 emptyMap [] (toListEmpty {k} {v = ()}) emptyAscend m inv
      (rest, invr) = placeSim laws os _ inv' in
  (trans rest (cong (placeAll Sequence.specStore os) (trans eqv (cong (\c => insertEntry Prelude.const x (MkEntry eo c 0 []) (view m)) (canonSim laws x ds)))), invr)

mutual
  0 countAllSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (ds : List k) -> (m : FastCatalog k) -> Inv m
               -> MirrorsCatalog (countAll Sequencing.fastStore ds m) (countAll Sequence.specStore ds (view m))
  countAllSim laws [] m inv = (Refl, inv)
  countAllSim laws (d :: ds) m inv = countFoundSim laws d ds m inv _ _ (findSim laws d m inv)

  0 countFoundSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (d : k) -> (ds : List k) -> (m : FastCatalog k) -> Inv m
                 -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
                 -> MirrorsCatalog (countFound Sequencing.fastStore d ds m r1) (countFound Sequence.specStore d ds (view m) r2)
  countFoundSim laws d ds m inv _ _ BothMissing = countAllSim laws ds m inv
  countFoundSim laws d ds m inv _ _ (BothFound {own} {deps} {cnt} {att} asc) =
    let (eqv, inv') = putSim laws d (MkEntry own deps (S cnt) att) m inv asc
        (rest, invr) = countAllSim laws ds _ inv' in
    (trans rest (cong (countAll Sequence.specStore ds) eqv), invr)

0 attachOnSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x, p : k) -> (m : FastCatalog k) -> Inv m
             -> (r1 : _) -> (r2 : _) -> FindRel Prelude.compare r1 r2
             -> MirrorsCatalog (attachOn Sequencing.fastStore x p r1 m) (attachOn Sequence.specStore x p r2 (view m))
attachOnSim laws x p m inv _ _ BothMissing = (Refl, inv)
attachOnSim laws x p m inv _ _ (BothFound {own} {deps} {cnt} {att} asc) =
  let (aeq, aasc) = attachSim laws x att asc in
  putCatalog laws p own deps cnt (insertWithMap Prelude.const x () att) _ aeq aasc m inv

0 attachToSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (x : k) -> (eo : EntryOwner k) -> (m : FastCatalog k) -> Inv m
             -> MirrorsCatalog (attachTo Sequencing.fastStore x eo m) (attachTo Sequence.specStore x eo (view m))
attachToSim laws x Freestanding m inv = (Refl, inv)
attachToSim laws x (AttachedTo p) m inv = attachOnSim laws x p m inv _ _ (findSim laws p m inv)

0 linkSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (os : List (Described k)) -> (m : FastCatalog k) -> Inv m
         -> MirrorsCatalog (linkAll Sequencing.fastStore os m) (linkAll Sequence.specStore os (view m))
linkSim laws [] m inv = (Refl, inv)
linkSim laws (MkDescribed x eo ds :: os) m inv =
  let (ceq, cinv) = countAllSim laws (map fst (fastCanon x ds)) m inv
      (aeq, ainv) = attachToSim laws x eo _ cinv
      (rest, invr) = linkSim laws os _ ainv in
  (trans rest (cong (linkAll Sequence.specStore os)
     (trans aeq (cong (attachTo Sequence.specStore x eo)
       (trans ceq (cong (\c => countAll Sequence.specStore (map fst c) (view m)) (canonSim laws x ds)))))), invr)

||| A catalog built over maps mirrors the one the specification builds.
export
0 catalogSim : {k : Type} -> {auto o : Ord k} -> OrdLaws k Prelude.compare -> (os : List (Described k))
            -> MirrorsCatalog (catalogWith Sequencing.fastStore os) (catalogOf os)
catalogSim laws os =
  let (e0, i0) = emptySim {k}
      (p, ip) = placeSim laws os emptyMap i0
      (l, il) = linkSim laws os _ ip in
  (trans l (cong (linkAll Sequence.specStore os) (trans p (cong (placeAll Sequence.specStore os) e0))), il)

-- The decision ---------------------------------------------------------------------------------------------------------

||| Why a plan is not in order: a change whose step halts (its position, from 1), or a plan ending at a catalog other
||| than its next one.
public export
data Unsequenced : Type -> Type where
  StepOutOfOrder : (position : Nat) -> Misordered k -> Unsequenced k
  EndsElsewhere  : Unsequenced k

||| A list of effects decided: in order from one catalog to another (the proof erased, under the key order's laws), or
||| why not.
public export
data EffectsCheck : {0 k : Type} -> {auto 0 _ : Ord k} -> Catalog k -> List (Effect k) -> Catalog k -> Type where
  EffectsInOrder : {0 k : Type} -> {auto 0 o : Ord k} -> {0 c, c' : Catalog k} -> {0 es : List (Effect k)}
                -> (0 ok : OrdLaws k Prelude.compare -> Sequenced c es c') -> EffectsCheck c es c'
  EffectsOutOfOrder : {0 k : Type} -> {auto 0 o : Ord k} -> {0 c, c' : Catalog k} -> {0 es : List (Effect k)}
                   -> Unsequenced k -> EffectsCheck c es c'

runEffects : {k : Type} -> {auto o : Ord k} -> (position : Nat) -> (m : FastCatalog k)
          -> (0 inv : OrdLaws k Prelude.compare -> Inv m) -> (es : List (Effect k)) -> (target : FastCatalog k)
          -> EffectsCheck (view m) es (view target)
runEffects _ m inv [] target with (sameCatalog (view m) (view target)) proof same
  _ | True = EffectsInOrder (\laws => replace {p = \c => Sequenced (view m) [] c} (sameCatalogEq laws (view m) (view target) same) Settled)
  _ | False = EffectsOutOfOrder EndsElsewhere
runEffects position m inv (e :: es) target with (stepWith Sequencing.fastStore e m) proof stepped
  _ | Halts f = EffectsOutOfOrder (StepOutOfOrder position f)
  _ | Proceeds m' =
    case runEffects (S position) m' (\laws => snd (stepSim laws e m (inv laws) m' stepped)) es target of
      EffectsInOrder ok => EffectsInOrder (\laws => Applies (fst (stepSim laws e m (inv laws) m' stepped)) (ok laws))
      EffectsOutOfOrder u => EffectsOutOfOrder u

||| The order of a list of effects from the catalog of one set of objects to the catalog of another, decided over maps
||| in O((v + e + m) log v).
export
decideEffects : {k : Type} -> {auto o : Ord k} -> (previous, next : List (Described k)) -> (es : List (Effect k))
             -> EffectsCheck (catalogOf previous) es (catalogOf next)
decideEffects previous next es =
  case runEffects 1 (catalogWith Sequencing.fastStore previous) (\laws => snd (catalogSim laws previous)) es
         (catalogWith Sequencing.fastStore next) of
    EffectsInOrder ok => EffectsInOrder (\laws =>
      replace {p = \c => Sequenced c es (catalogOf next)} (fst (catalogSim laws previous))
        (replace {p = \c => Sequenced (view (catalogWith Sequencing.fastStore previous)) es c} (fst (catalogSim laws next)) (ok laws)))
    EffectsOutOfOrder u => EffectsOutOfOrder u

||| A plan decided: in order from the previous snapshot's catalog to the next one's, or why not.
public export
SequenceCheck : {0 ev : Evidence} -> Catalog ObjKey -> List (DdlChange ev) -> Catalog ObjKey -> Type
SequenceCheck c plan c' = EffectsCheck c (map effectOf plan) c'

||| A migration plan's order decided, from the previous snapshot's objects to the next one's.
export
sequenced : {0 ev : Evidence} -> (previous, next : List StoredObject) -> (plan : List (DdlChange ev))
         -> SequenceCheck (storedCatalog previous) plan (storedCatalog next)
sequenced previous next plan = decideEffects (map describeStored previous) (map describeStored next) (map effectOf plan)
