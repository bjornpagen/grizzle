||| Ascending keyed lists and the one sort the wire uses: a set's elements are written ascending by their canonical
||| text, an element whose text equals an earlier one's dropped. The sort is a bottom-up merge sort over a binary
||| counter of runs, structural throughout (no fuel), O(n log n) comparisons; that its output ascends is proved here
||| from the comparison's order laws, which the caller supplies (for texts, an assumption of the backend's comparison).
module Grizzle.Desc.Wire.Order

%default total

||| A strict total order: what the proofs need of a comparison.
public export
record OrderLaws (k : Type) (cmp : k -> k -> Ordering) where
  constructor MkOrderLaws
  eqIsEq : (a, b : k) -> cmp a b = EQ -> a = b
  flipGT : (a, b : k) -> cmp a b = GT -> cmp b a = LT

||| Keys strictly ascending.
public export
data Ascending : (cmp : k -> k -> Ordering) -> List (k, v) -> Type where
  AscNil : Ascending cmp []
  AscOne : Ascending cmp [x]
  AscCons : cmp (fst x) (fst y) = LT -> Ascending cmp (y :: ys) -> Ascending cmp (x :: y :: ys)
mutual
  ||| Two ascending lists merged, of equal keys the left element kept once. Structural: on the left list, and for a
  ||| fixed left head, on the right list.
  public export
  merge : (cmp : k -> k -> Ordering) -> List (k, v) -> List (k, v) -> List (k, v)
  merge cmp [] ys = ys
  merge cmp (x :: xs) ys = mergeHead cmp x xs ys

  public export
  mergeHead : (cmp : k -> k -> Ordering) -> (k, v) -> List (k, v) -> List (k, v) -> List (k, v)
  mergeHead cmp x xs [] = x :: xs
  mergeHead cmp x xs (y :: ys) = mergeOn cmp (cmp (fst x) (fst y)) x xs y ys

  public export
  mergeOn : (cmp : k -> k -> Ordering) -> Ordering -> (k, v) -> List (k, v) -> (k, v) -> List (k, v) -> List (k, v)
  mergeOn cmp LT x xs y ys = x :: merge cmp xs (y :: ys)
  mergeOn cmp EQ x xs y ys = x :: merge cmp xs ys
  mergeOn cmp GT x xs y ys = y :: mergeHead cmp x xs ys

public export
reHead : {0 cmp : k -> k -> Ordering} -> {x, y : (k, v)} -> fst x = fst y -> Ascending cmp (y :: ys) -> Ascending cmp (x :: ys)
reHead e AscOne = AscOne
reHead e (AscCons p a) = AscCons (rewrite e in p) a

mutual
  ||| Below z: z then the merge of two lists each ascending after z is ascending.
  export
  mergeAsc : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (z : (k, v)) -> (xs, ys : List (k, v))
          -> Ascending cmp (z :: xs) -> Ascending cmp (z :: ys) -> Ascending cmp (z :: merge cmp xs ys)
  mergeAsc l z [] ys _ ay = ay
  mergeAsc l z (x :: xs) ys (AscCons zx ax) ay = headAsc l z x xs ys zx ax ay

  export
  headAsc : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (z, x : (k, v)) -> (xs, ys : List (k, v))
         -> cmp (fst z) (fst x) = LT -> Ascending cmp (x :: xs) -> Ascending cmp (z :: ys)
         -> Ascending cmp (z :: mergeHead cmp x xs ys)
  headAsc l z x xs [] zx ax _ = AscCons zx ax
  headAsc l z x xs (y :: ys) zx ax (AscCons zy ay) = onAsc l z x xs y ys (cmp (fst x) (fst y)) Refl zx ax zy ay

  export
  onAsc : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (z, x : (k, v)) -> (xs : List (k, v)) -> (y : (k, v)) -> (ys : List (k, v))
       -> (o : Ordering) -> cmp (fst x) (fst y) = o
       -> cmp (fst z) (fst x) = LT -> Ascending cmp (x :: xs) -> cmp (fst z) (fst y) = LT -> Ascending cmp (y :: ys)
       -> Ascending cmp (z :: mergeOn cmp o x xs y ys)
  onAsc l z x xs y ys LT c zx ax zy ay = AscCons zx (mergeAsc l x xs (y :: ys) ax (AscCons c ay))
  onAsc l z x xs y ys EQ c zx ax zy ay = AscCons zx (mergeAsc l x xs ys ax (reHead (l.eqIsEq (fst x) (fst y) c) ay))
  onAsc l z x xs y ys GT c zx ax zy ay = AscCons zy (headAsc l y x xs ys (l.flipGT (fst x) (fst y) c) ax ay)

||| A merge of two ascending lists is ascending.
public export
mergeAscending : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (xs, ys : List (k, v))
              -> Ascending cmp xs -> Ascending cmp ys -> Ascending cmp (merge cmp xs ys)
mergeAscending l [] ys _ ay = ay
mergeAscending l (x :: xs) [] ax _ = ax
mergeAscending l (x :: xs) (y :: ys) ax ay = onTop (cmp (fst x) (fst y)) Refl
  where
    tailOf : {0 z : (k, v)} -> {zs : List (k, v)} -> Ascending cmp (z :: zs) -> Ascending cmp zs
    tailOf AscOne = AscNil
    tailOf (AscCons _ a) = a
    onTop : (o : Ordering) -> cmp (fst x) (fst y) = o -> Ascending cmp (mergeOn cmp o x xs y ys)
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
carry : (cmp : k -> k -> Ordering) -> List (k, v) -> List (Digit k v) -> List (Digit k v)
carry cmp r [] = [Run r]
carry cmp r (Empty :: ds) = Run r :: ds
carry cmp r (Run older :: ds) = Empty :: carry cmp (merge cmp older r) ds

public export
collapse : (cmp : k -> k -> Ordering) -> List (Digit k v) -> List (k, v) -> List (k, v)
collapse cmp [] acc = acc
collapse cmp (Empty :: ds) acc = collapse cmp ds acc
collapse cmp (Run r :: ds) acc = collapse cmp ds (merge cmp r acc)

public export
sortFrom : (cmp : k -> k -> Ordering) -> List (k, v) -> List (Digit k v) -> List (k, v)
sortFrom cmp [] ds = collapse cmp ds []
sortFrom cmp (x :: rest) ds = sortFrom cmp rest (carry cmp [x] ds)

||| Sorted by key, ascending, an element whose key equals an earlier one's dropped: O(n log n) comparisons.
public export
sortSet : (cmp : k -> k -> Ordering) -> List (k, v) -> List (k, v)
sortSet cmp xs = sortFrom cmp xs []

public export
data Runs : (cmp : k -> k -> Ordering) -> List (Digit k v) -> Type where
  RNil : Runs cmp []
  REmpty : Runs cmp ds -> Runs cmp (Empty :: ds)
  RRun : Ascending cmp r -> Runs cmp ds -> Runs cmp (Run r :: ds)

public export
carryRuns : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (r : List (k, v)) -> (ds : List (Digit k v))
         -> Ascending cmp r -> Runs cmp ds -> Runs cmp (carry cmp r ds)
carryRuns l r [] a RNil = RRun a RNil
carryRuns l r (Empty :: ds) a (REmpty rs) = RRun a rs
carryRuns l r (Run o :: ds) a (RRun ao rs) = REmpty (carryRuns l (merge cmp o r) ds (mergeAscending l o r ao a) rs)

public export
collapseAsc : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (ds : List (Digit k v)) -> (acc : List (k, v))
           -> Runs cmp ds -> Ascending cmp acc -> Ascending cmp (collapse cmp ds acc)
collapseAsc l [] acc RNil a = a
collapseAsc l (Empty :: ds) acc (REmpty rs) a = collapseAsc l ds acc rs a
collapseAsc l (Run r :: ds) acc (RRun ar rs) a = collapseAsc l ds (merge cmp r acc) rs (mergeAscending l r acc ar a)

export
sortSetAscending : {cmp : k -> k -> Ordering} -> OrderLaws k cmp -> (xs : List (k, v)) -> Ascending cmp (sortSet cmp xs)
sortSetAscending l xs = fromAsc xs [] RNil
  where
    fromAsc : (ys : List (k, v)) -> (ds : List (Digit k v)) -> Runs cmp ds -> Ascending cmp (sortFrom cmp ys ds)
    fromAsc [] ds rs = collapseAsc l ds [] rs AscNil
    fromAsc (y :: ys) ds rs = fromAsc ys (carry cmp [y] ds) (carryRuns l [y] ds AscOne rs)
