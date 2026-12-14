||| Ascending keyed lists and the one sort the wire uses: a set's elements are written ascending by their canonical
||| text, an element whose text equals an earlier one's dropped. The sort is a bottom-up merge sort over a binary
||| counter of runs, structural throughout (no fuel), O(n log n) comparisons; that its output ascends is proved here
||| from the comparison's cmpK laws, which the caller supplies (for texts, an assumption of the backend's comparison).
module Grizzle.Desc.Wire.Order

import Data.Nat

%default total

||| A strict total cmpK: what the proofs need of a comparison.
public export
record OrderLaws (k : Type) (cmpK : k -> k -> Ordering) where
  constructor MkOrderLaws
  eqIsEq : (a, b : k) -> cmpK a b = EQ -> a = b
  flipGT : (a, b : k) -> cmpK a b = GT -> cmpK b a = LT

||| Keys strictly ascending.
public export
data Ascending : (cmpK : k -> k -> Ordering) -> List (k, v) -> Type where
  AscNil : Ascending cmpK []
  AscOne : Ascending cmpK [x]
  AscCons : cmpK (fst x) (fst y) = LT -> Ascending cmpK (y :: ys) -> Ascending cmpK (x :: y :: ys)
mutual
  ||| Two ascending lists merged, of equal keys the left element kept once. Structural: on the left list, and for a
  ||| fixed left head, on the right list.
  public export
  merge : (cmpK : k -> k -> Ordering) -> List (k, v) -> List (k, v) -> List (k, v)
  merge cmpK [] ys = ys
  merge cmpK (x :: xs) ys = mergeHead cmpK x xs ys

  public export
  mergeHead : (cmpK : k -> k -> Ordering) -> (k, v) -> List (k, v) -> List (k, v) -> List (k, v)
  mergeHead cmpK x xs [] = x :: xs
  mergeHead cmpK x xs (y :: ys) = mergeOn cmpK (cmpK (fst x) (fst y)) x xs y ys

  public export
  mergeOn : (cmpK : k -> k -> Ordering) -> Ordering -> (k, v) -> List (k, v) -> (k, v) -> List (k, v) -> List (k, v)
  mergeOn cmpK LT x xs y ys = x :: merge cmpK xs (y :: ys)
  mergeOn cmpK EQ x xs y ys = x :: merge cmpK xs ys
  mergeOn cmpK GT x xs y ys = y :: mergeHead cmpK x xs ys

public export
reHead : {0 cmpK : k -> k -> Ordering} -> {x, y : (k, v)} -> fst x = fst y -> Ascending cmpK (y :: ys) -> Ascending cmpK (x :: ys)
reHead e AscOne = AscOne
reHead e (AscCons p a) = AscCons (rewrite e in p) a

mutual
  ||| Below z: z then the merge of two lists each ascending after z is ascending.
  export
  mergeAsc : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (z : (k, v)) -> (xs, ys : List (k, v))
          -> Ascending cmpK (z :: xs) -> Ascending cmpK (z :: ys) -> Ascending cmpK (z :: merge cmpK xs ys)
  mergeAsc l z [] ys _ ay = ay
  mergeAsc l z (x :: xs) ys (AscCons zx ax) ay = headAsc l z x xs ys zx ax ay

  export
  headAsc : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (z, x : (k, v)) -> (xs, ys : List (k, v))
         -> cmpK (fst z) (fst x) = LT -> Ascending cmpK (x :: xs) -> Ascending cmpK (z :: ys)
         -> Ascending cmpK (z :: mergeHead cmpK x xs ys)
  headAsc l z x xs [] zx ax _ = AscCons zx ax
  headAsc l z x xs (y :: ys) zx ax (AscCons zy ay) = onAsc l z x xs y ys (cmpK (fst x) (fst y)) Refl zx ax zy ay

  export
  onAsc : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (z, x : (k, v)) -> (xs : List (k, v)) -> (y : (k, v)) -> (ys : List (k, v))
       -> (o : Ordering) -> cmpK (fst x) (fst y) = o
       -> cmpK (fst z) (fst x) = LT -> Ascending cmpK (x :: xs) -> cmpK (fst z) (fst y) = LT -> Ascending cmpK (y :: ys)
       -> Ascending cmpK (z :: mergeOn cmpK o x xs y ys)
  onAsc l z x xs y ys LT c zx ax zy ay = AscCons zx (mergeAsc l x xs (y :: ys) ax (AscCons c ay))
  onAsc l z x xs y ys EQ c zx ax zy ay = AscCons zx (mergeAsc l x xs ys ax (reHead (l.eqIsEq (fst x) (fst y) c) ay))
  onAsc l z x xs y ys GT c zx ax zy ay = AscCons zy (headAsc l y x xs ys (l.flipGT (fst x) (fst y) c) ax ay)

||| A merge of two ascending lists is ascending.
public export
mergeAscending : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (xs, ys : List (k, v))
              -> Ascending cmpK xs -> Ascending cmpK ys -> Ascending cmpK (merge cmpK xs ys)
mergeAscending l [] ys _ ay = ay
mergeAscending l (x :: xs) [] ax _ = ax
mergeAscending l (x :: xs) (y :: ys) ax ay = onTop (cmpK (fst x) (fst y)) Refl
  where
    tailOf : {0 z : (k, v)} -> {zs : List (k, v)} -> Ascending cmpK (z :: zs) -> Ascending cmpK zs
    tailOf AscOne = AscNil
    tailOf (AscCons _ a) = a
    onTop : (o : Ordering) -> cmpK (fst x) (fst y) = o -> Ascending cmpK (mergeOn cmpK o x xs y ys)
    onTop LT c = case ax of
      AscOne => AscCons c ay
      AscCons xx ax' => mergeAsc l x xs (y :: ys) ax (AscCons c ay)
    onTop EQ c = mergeAsc l x xs ys ax (reHead (l.eqIsEq (fst x) (fst y) c) ay)
    onTop GT c = case ay of
      AscOne => AscCons (l.flipGT (fst x) (fst y) c) ax
      AscCons yy ay' => headAsc l y x xs ys (l.flipGT (fst x) (fst y) c) ax ay

||| A binary counter of ascending runs: digit i empty, or a run merged from 2^i elements.
public export
data Digit k v = Empty | Run (List (k, v))

||| Carry one run into the counter: structural on the counter.
public export
carry : (cmpK : k -> k -> Ordering) -> List (k, v) -> List (Digit k v) -> List (Digit k v)
carry cmpK r [] = [Run r]
carry cmpK r (Empty :: ds) = Run r :: ds
carry cmpK r (Run older :: ds) = Empty :: carry cmpK (merge cmpK older r) ds

public export
collapse : (cmpK : k -> k -> Ordering) -> List (Digit k v) -> List (k, v) -> List (k, v)
collapse cmpK [] acc = acc
collapse cmpK (Empty :: ds) acc = collapse cmpK ds acc
collapse cmpK (Run r :: ds) acc = collapse cmpK ds (merge cmpK r acc)

public export
sortFrom : (cmpK : k -> k -> Ordering) -> List (k, v) -> List (Digit k v) -> List (k, v)
sortFrom cmpK [] ds = collapse cmpK ds []
sortFrom cmpK (x :: rest) ds = sortFrom cmpK rest (carry cmpK [x] ds)

||| Sorted by key, ascending, an element whose key equals an earlier one's dropped: O(n log n) comparisons.
public export
sortSet : (cmpK : k -> k -> Ordering) -> List (k, v) -> List (k, v)
sortSet cmpK xs = sortFrom cmpK xs []

public export
data Runs : (cmpK : k -> k -> Ordering) -> List (Digit k v) -> Type where
  RNil : Runs cmpK []
  REmpty : Runs cmpK ds -> Runs cmpK (Empty :: ds)
  RRun : Ascending cmpK r -> Runs cmpK ds -> Runs cmpK (Run r :: ds)

public export
carryRuns : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (r : List (k, v)) -> (ds : List (Digit k v))
         -> Ascending cmpK r -> Runs cmpK ds -> Runs cmpK (carry cmpK r ds)
carryRuns l r [] a RNil = RRun a RNil
carryRuns l r (Empty :: ds) a (REmpty rs) = RRun a rs
carryRuns l r (Run o :: ds) a (RRun ao rs) = REmpty (carryRuns l (merge cmpK o r) ds (mergeAscending l o r ao a) rs)

public export
collapseAsc : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (ds : List (Digit k v)) -> (acc : List (k, v))
           -> Runs cmpK ds -> Ascending cmpK acc -> Ascending cmpK (collapse cmpK ds acc)
collapseAsc l [] acc RNil a = a
collapseAsc l (Empty :: ds) acc (REmpty rs) a = collapseAsc l ds acc rs a
collapseAsc l (Run r :: ds) acc (RRun ar rs) a = collapseAsc l ds (merge cmpK r acc) rs (mergeAscending l r acc ar a)

export
sortSetAscending : {cmpK : k -> k -> Ordering} -> OrderLaws k cmpK -> (xs : List (k, v)) -> Ascending cmpK (sortSet cmpK xs)
sortSetAscending l xs = fromAsc xs [] RNil
  where
    fromAsc : (ys : List (k, v)) -> (ds : List (Digit k v)) -> Runs cmpK ds -> Ascending cmpK (sortFrom cmpK ys ds)
    fromAsc [] ds rs = collapseAsc l ds [] rs AscNil
    fromAsc (y :: ys) ds rs = fromAsc ys (carry cmpK [y] ds) (carryRuns l [y] ds AscOne rs)

------------------------------------------------------------------------------------------------------------------------
-- A stable sort keeping every element
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| Two lists each in cmpK merged, every element kept, of equal elements the left list's first: structural, as `merge`.
  public export
  mergeAll : (cmpK : a -> a -> Ordering) -> List a -> List a -> List a
  mergeAll cmpK [] ys = ys
  mergeAll cmpK (x :: xs) ys = mergeAllHead cmpK x xs ys

  public export
  mergeAllHead : (cmpK : a -> a -> Ordering) -> a -> List a -> List a -> List a
  mergeAllHead cmpK x xs [] = x :: xs
  mergeAllHead cmpK x xs (y :: ys) = case cmpK y x of
    LT => y :: mergeAllHead cmpK x xs ys
    _ => x :: mergeAll cmpK xs (y :: ys)

||| Carry one run into a binary counter of runs (each digit none, or a run merged from 2^i elements).
public export
carryAll : (cmpK : a -> a -> Ordering) -> List a -> List (List a) -> List (List a)
carryAll cmpK r [] = [r]
carryAll cmpK r ([] :: ds) = r :: ds
carryAll cmpK r (older@(_ :: _) :: ds) = [] :: carryAll cmpK (mergeAll cmpK older r) ds

public export
collapseAll : (cmpK : a -> a -> Ordering) -> List (List a) -> List a -> List a
collapseAll cmpK [] acc = acc
collapseAll cmpK (r :: ds) acc = collapseAll cmpK ds (mergeAll cmpK r acc)

public export
sortAllFrom : (cmpK : a -> a -> Ordering) -> List a -> List (List a) -> List a
sortAllFrom cmpK [] ds = collapseAll cmpK ds []
sortAllFrom cmpK (x :: rest) ds = sortAllFrom cmpK rest (carryAll cmpK [x] ds)

||| Sorted, stable, every element kept: O(n log n) comparisons. Its length is its input's (sortAllLength).
public export
sortAll : (cmpK : a -> a -> Ordering) -> List a -> List a
sortAll cmpK xs = sortAllFrom cmpK xs []

||| The elements a counter of runs holds.
public export
held : List (List a) -> Nat
held [] = Z
held (r :: ds) = length r + held ds

mutual
  export
  0 mergeAllLength : (cmpK : a -> a -> Ordering) -> (xs, ys : List a) -> length (mergeAll cmpK xs ys) = length xs + length ys
  mergeAllLength cmpK [] ys = Refl
  mergeAllLength cmpK (x :: xs) ys = mergeAllHeadLength cmpK x xs ys

  export
  0 mergeAllHeadLength : (cmpK : a -> a -> Ordering) -> (x : a) -> (xs, ys : List a)
                      -> length (mergeAllHead cmpK x xs ys) = S (length xs + length ys)
  mergeAllHeadLength cmpK x xs [] = cong S (sym (plusZeroRightNeutral (length xs)))
  mergeAllHeadLength cmpK x xs (y :: ys) with (cmpK y x)
    mergeAllHeadLength cmpK x xs (y :: ys) | LT =
      cong S (trans (mergeAllHeadLength cmpK x xs ys) (plusSuccRightSucc (length xs) (length ys)))
    mergeAllHeadLength cmpK x xs (y :: ys) | EQ = cong S (mergeAllLength cmpK xs (y :: ys))
    mergeAllHeadLength cmpK x xs (y :: ys) | GT = cong S (mergeAllLength cmpK xs (y :: ys))

0 carryAllHeld : (cmpK : a -> a -> Ordering) -> (r : List a) -> (ds : List (List a)) -> held (carryAll cmpK r ds) = length r + held ds
carryAllHeld cmpK r [] = Refl
carryAllHeld cmpK r ([] :: ds) = Refl
carryAllHeld cmpK r ((o :: os) :: ds) =
  rewrite carryAllHeld cmpK (mergeAll cmpK (o :: os) r) ds in rewrite mergeAllLength cmpK (o :: os) r in
  trans (cong (\z => z + held ds) (plusCommutative (S (length os)) (length r))) (sym (plusAssociative (length r) (S (length os)) (held ds)))

0 collapseAllLength : (cmpK : a -> a -> Ordering) -> (ds : List (List a)) -> (acc : List a)
                   -> length (collapseAll cmpK ds acc) = held ds + length acc
collapseAllLength cmpK [] acc = Refl
collapseAllLength cmpK (r :: ds) acc =
  rewrite collapseAllLength cmpK ds (mergeAll cmpK r acc) in rewrite mergeAllLength cmpK r acc in
  rewrite plusCommutative (held ds) (length r + length acc) in
  rewrite sym (plusAssociative (length r) (length acc) (held ds)) in
  rewrite plusCommutative (length acc) (held ds) in plusAssociative (length r) (held ds) (length acc)

0 sortAllFromLength : (cmpK : a -> a -> Ordering) -> (xs : List a) -> (ds : List (List a))
                   -> length (sortAllFrom cmpK xs ds) = length xs + held ds
sortAllFromLength cmpK [] ds = rewrite collapseAllLength cmpK ds [] in plusZeroRightNeutral (held ds)
sortAllFromLength cmpK (x :: rest) ds =
  rewrite sortAllFromLength cmpK rest (carryAll cmpK [x] ds) in rewrite carryAllHeld cmpK [x] ds in sym (plusSuccRightSucc (length rest) (held ds))

||| A sort keeps its input's length.
export
0 sortAllLength : (cmpK : a -> a -> Ordering) -> (xs : List a) -> length (sortAll cmpK xs) = length xs
sortAllLength cmpK xs = trans (sortAllFromLength cmpK xs []) (plusZeroRightNeutral (length xs))
