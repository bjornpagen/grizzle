module Grizzle.Base.Prelude

%default total

-- The result of a key or element lookup: found, or missing (the compiler has no optional type).
public export
data Lookup : Type -> Type where
  Found   : a -> Lookup a
  Missing : Lookup a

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
export
Uninhabited (Missing = Found x) where
  uninhabited Refl impossible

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
public export
isFound : Lookup a -> Bool
isFound (Found _) = True
isFound Missing   = False

public export
isMissing : Lookup a -> Bool
isMissing (Found _) = False
isMissing Missing   = True

export
Eq a => Eq (Lookup a) where
  Found x == Found y = x == y
  Missing == Missing = True
  _       == _       = False

export
Show a => Show (Lookup a) where
  show (Found x) = "Found (" ++ show x ++ ")"
  show Missing   = "Missing"

export
mapLookup : (a -> b) -> Lookup a -> Lookup b
mapLookup f (Found x) = Found (f x)
mapLookup _ Missing   = Missing

export
lookupOr : a -> Lookup a -> a
lookupOr _ (Found x) = x
lookupOr d Missing   = d

export
lookupElim : b -> (a -> b) -> Lookup a -> b
lookupElim _ f (Found x) = f x
lookupElim d _ Missing   = d

-- Structural length that reduces in erased index bounds.
public export
listLen : List a -> Nat
listLen []        = Z
listLen (_ :: xs) = S (listLen xs)

-- Non-empty sequence with O(1) head, tail, and List conversion.
public export
record NonEmpty (a : Type) where
  constructor MkNonEmpty
  neHead : a
  neTail : List a

mapList : (a -> b) -> List a -> List b
mapList _ []        = []
mapList f (x :: xs) = f x :: mapList f xs

reduceLeftList : (acc -> a -> acc) -> acc -> List a -> acc
reduceLeftList _ z []        = z
reduceLeftList f z (x :: xs) = reduceLeftList f (f z x) xs

reduceRightList : (a -> acc -> acc) -> acc -> List a -> acc
reduceRightList _ z []        = z
reduceRightList f z (x :: xs) = f x (reduceRightList f z xs)

flattenNE : List (NonEmpty a) -> List a
flattenNE []                        = []
flattenNE (MkNonEmpty y ys :: rest) = y :: (ys ++ flattenNE rest)

eqList : Eq a => List a -> List a -> Bool
eqList [] [] = True
eqList (x :: xs) (y :: ys) = if x == y then eqList xs ys else False
eqList _ _ = False

export
Eq a => Eq (NonEmpty a) where
  MkNonEmpty x xs == MkNonEmpty y ys = if x == y then eqList xs ys else False

export
Show a => Show (NonEmpty a) where
  show (MkNonEmpty x xs) = "MkNonEmpty " ++ show x ++ " " ++ show xs

export
Semigroup (NonEmpty a) where
  MkNonEmpty x xs <+> MkNonEmpty y ys = MkNonEmpty x (xs ++ (y :: ys))

export
neSingleton : a -> NonEmpty a
neSingleton x = MkNonEmpty x []

public export
neToList : NonEmpty a -> List a
neToList (MkNonEmpty x xs) = x :: xs

||| A list checked to be non-empty: empty, or its elements as a non-empty sequence.
public export
data NonEmptyCheck : Type -> Type where
  EmptyList : NonEmptyCheck a
  HasElements : NonEmpty a -> NonEmptyCheck a

export
neFromList : List a -> NonEmptyCheck a
neFromList []        = EmptyList
neFromList (x :: xs) = HasElements (MkNonEmpty x xs)

public export
neLength : NonEmpty a -> Nat
neLength (MkNonEmpty _ xs) = S (listLen xs)

export
neCons : a -> NonEmpty a -> NonEmpty a
neCons x (MkNonEmpty y ys) = MkNonEmpty x (y :: ys)

export
neSnoc : NonEmpty a -> a -> NonEmpty a
neSnoc (MkNonEmpty x xs) y = MkNonEmpty x (xs ++ [y])

export
neAppend : NonEmpty a -> NonEmpty a -> NonEmpty a
neAppend (MkNonEmpty x xs) (MkNonEmpty y ys) = MkNonEmpty x (xs ++ (y :: ys))

export
neLast : NonEmpty a -> a
neLast (MkNonEmpty x xs) = go x xs
  where
    go : a -> List a -> a
    go cur []        = cur
    go _   (y :: ys) = go y ys

export
neReverse : NonEmpty a -> NonEmpty a
neReverse (MkNonEmpty x xs) = go x [] xs
  where
    go : a -> List a -> List a -> NonEmpty a
    go cur acc []        = MkNonEmpty cur acc
    go cur acc (y :: ys) = go y (cur :: acc) ys

export
neMap : (a -> b) -> NonEmpty a -> NonEmpty b
neMap f (MkNonEmpty x xs) = MkNonEmpty (f x) (mapList f xs)

export
neReduceLeft : (acc -> a -> acc) -> acc -> NonEmpty a -> acc
neReduceLeft f init (MkNonEmpty x xs) = reduceLeftList f (f init x) xs

export
neReduce1 : (a -> a -> a) -> NonEmpty a -> a
neReduce1 f (MkNonEmpty x xs) = reduceLeftList f x xs

export
neReduceRight : (a -> acc -> acc) -> acc -> NonEmpty a -> acc
neReduceRight f init (MkNonEmpty x xs) = f x (reduceRightList f init xs)

export
neConcat : NonEmpty (NonEmpty a) -> NonEmpty a
neConcat (MkNonEmpty (MkNonEmpty x xs) xss) = MkNonEmpty x (xs ++ flattenNE xss)


export
indexBelow : (xs : List a) -> (i : Nat) -> (0 _ : (i < listLen xs) = True) -> a
indexBelow []        Z     Refl impossible
indexBelow []        (S _) Refl impossible
indexBelow (x :: _)  Z     _    = x
indexBelow (_ :: xs) (S k) prf  = indexBelow xs k prf

export
indexList : Nat -> List a -> Lookup a
indexList _     []        = Missing
indexList Z     (x :: _)  = Found x
indexList (S k) (_ :: xs) = indexList k xs

export
headLookup : List a -> Lookup a
headLookup []       = Missing
headLookup (x :: _) = Found x

export
lastLookup : List a -> Lookup a
lastLookup []        = Missing
lastLookup (x :: xs) = Found (neLast (MkNonEmpty x xs))

export
findFirst : (a -> Bool) -> List a -> Lookup a
findFirst _ []        = Missing
findFirst p (x :: xs) = if p x then Found x else findFirst p xs

export
indexWhere : (a -> Bool) -> List a -> Lookup Nat
indexWhere p = go 0
  where
    go : Nat -> List a -> Lookup Nat
    go _ []        = Missing
    go i (x :: xs) = if p x then Found i else go (S i) xs

export
lookupAssocBy : (k -> k -> Bool) -> k -> List (k, v) -> Lookup v
lookupAssocBy _  _ []              = Missing
lookupAssocBy eq k ((k', v) :: xs) = if eq k k' then Found v else lookupAssocBy eq k xs

export
lookupAssoc : Eq k => k -> List (k, v) -> Lookup v
lookupAssoc _ []              = Missing
lookupAssoc k ((k', v) :: xs) = if k == k' then Found v else lookupAssoc k xs

export
filterMapLookup : (a -> Lookup b) -> List a -> List b
filterMapLookup f = go []
  where
    go : List b -> List a -> List b
    go acc [] = reverse acc
    go acc (x :: xs) = case f x of
      Found y => go (y :: acc) xs
      Missing => go acc xs

export
firstFound : (a -> Lookup b) -> List a -> Lookup b
firstFound _ []        = Missing
firstFound f (x :: xs) = case f x of
  Found y => Found y
  Missing => firstFound f xs

-- Eager boolean connectives avoid delayed thunks in the strict subset.
public export
andB : Bool -> Bool -> Bool
andB True  b = b
andB False _ = False

public export
orB : Bool -> Bool -> Bool
orB True  _ = True
orB False b = b

-- Captures the erased equality from a runtime boolean branch without rewriting.
public export
data BoolCheck : Bool -> Type where
  IsTrue  : (0 prf : b = True)  -> BoolCheck b
  IsFalse : (0 prf : b = False) -> BoolCheck b

export
checkBool : (b : Bool) -> BoolCheck b
checkBool True  = IsTrue Refl
checkBool False = IsFalse Refl

export
0 boolTrueNotFalse : True = False -> Void
boolTrueNotFalse Refl impossible

export
0 boolFalseNotTrue : False = True -> Void
boolFalseNotTrue Refl impossible

export
0 andBIntro : {a, b : Bool} -> a = True -> b = True -> andB a b = True
andBIntro {a = True}  {b = True}  Refl Refl = Refl
andBIntro {a = False} {b = _}     Refl _    impossible
andBIntro {a = True}  {b = False} _    Refl impossible

export
0 andBLeft : {a, b : Bool} -> andB a b = True -> a = True
andBLeft {a = True}  _    = Refl
andBLeft {a = False} Refl impossible

export
0 andBRight : {a, b : Bool} -> andB a b = True -> b = True
andBRight {a = True}  {b = True}  _    = Refl
andBRight {a = True}  {b = False} Refl impossible
andBRight {a = False} {b = _}     Refl impossible

export
0 orBIntroL : {a, b : Bool} -> a = True -> orB a b = True
orBIntroL {a = True}  Refl = Refl
orBIntroL {a = False} Refl impossible

export
0 orBIntroR : {a, b : Bool} -> b = True -> orB a b = True
orBIntroR {a = True}  {b = _}     _    = Refl
orBIntroR {a = False} {b = True}  Refl = Refl
orBIntroR {a = False} {b = False} Refl impossible

export
0 notBTrue : {b : Bool} -> not b = True -> b = False
notBTrue {b = False} _    = Refl
notBTrue {b = True}  Refl impossible

export
0 notBFalse : {b : Bool} -> not b = False -> b = True
notBFalse {b = True}  _    = Refl
notBFalse {b = False} Refl impossible

-- Erased boolean bound proofs; avoids unary inequality proof chains.
public export LeNat : Nat -> Nat -> Type
LeNat x n = (x <= n) = True

public export LtNat : Nat -> Nat -> Type
LtNat x n = (x < n) = True

public export Le32 : Bits32 -> Bits32 -> Type
Le32 x n = (x <= n) = True

public export Lt32 : Bits32 -> Bits32 -> Type
Lt32 x n = (x < n) = True

public export Le64 : Bits64 -> Bits64 -> Type
Le64 x n = (x <= n) = True

public export Lt64 : Bits64 -> Bits64 -> Type
Lt64 x n = (x < n) = True

export
0 natLeRefl : (x : Nat) -> (x <= x) = True
natLeRefl Z     = Refl
natLeRefl (S k) = natLeRefl k

export
0 natLeZero : (x : Nat) -> (0 <= x) = True
natLeZero Z     = Refl
natLeZero (S _) = Refl

export
0 natLeTrans : {x, y, z : Nat} -> (x <= y) = True -> (y <= z) = True -> (x <= z) = True
natLeTrans {x = Z}   {y = _}   {z = Z}   _    _    = Refl
natLeTrans {x = Z}   {y = _}   {z = S _} _    _    = Refl
natLeTrans {x = S _} {y = Z}   {z = _}   Refl _    impossible
natLeTrans {x = S _} {y = S _} {z = Z}   _    Refl impossible
natLeTrans {x = S _} {y = S _} {z = S _} p    q    = natLeTrans p q

export
0 natLeAntisym : {x, y : Nat} -> (x <= y) = True -> (y <= x) = True -> x = y
natLeAntisym {x = Z}   {y = Z}   _    _    = Refl
natLeAntisym {x = Z}   {y = S _} _    Refl impossible
natLeAntisym {x = S _} {y = Z}   Refl _    impossible
natLeAntisym {x = S _} {y = S _} p    q    = cong S (natLeAntisym p q)

export
0 natLeSuccR : {x, n : Nat} -> (x <= n) = True -> (x <= S n) = True
natLeSuccR {x = Z}   {n = _}   _    = Refl
natLeSuccR {x = S _} {n = Z}   Refl impossible
natLeSuccR {x = S _} {n = S _} p    = natLeSuccR p

export
0 natLtIrrefl : (x : Nat) -> (x < x) = False
natLtIrrefl Z     = Refl
natLtIrrefl (S k) = natLtIrrefl k

export
0 natLtToLe : {x, n : Nat} -> (x < n) = True -> (x <= n) = True
natLtToLe {x = Z}   {n = Z}   Refl impossible
natLtToLe {x = Z}   {n = S _} _    = Refl
natLtToLe {x = S _} {n = Z}   Refl impossible
natLtToLe {x = S _} {n = S _} p    = natLtToLe p

export
0 natLtToSuccLe : {x, n : Nat} -> (x < n) = True -> (S x <= n) = True
natLtToSuccLe {x = Z}   {n = Z}       Refl impossible
natLtToSuccLe {x = Z}   {n = S Z}     _    = Refl
natLtToSuccLe {x = Z}   {n = S (S _)} _    = Refl
natLtToSuccLe {x = S _} {n = Z}       Refl impossible
natLtToSuccLe {x = S _} {n = S _}     p    = natLtToSuccLe p

export
0 natSuccLeToLt : {x, n : Nat} -> (S x <= n) = True -> (x < n) = True
natSuccLeToLt {x = Z}   {n = Z}   Refl impossible
natSuccLeToLt {x = Z}   {n = S _} _    = Refl
natSuccLeToLt {x = S _} {n = Z}   Refl impossible
natSuccLeToLt {x = S _} {n = S _} p    = natSuccLeToLt p

export
0 natLtSuccToLe : {x, n : Nat} -> (x < S n) = True -> (x <= n) = True
natLtSuccToLe {x = Z}       {n = Z}   _    = Refl
natLtSuccToLe {x = Z}       {n = S _} _    = Refl
natLtSuccToLe {x = S Z}     {n = Z}   Refl impossible
natLtSuccToLe {x = S (S _)} {n = Z}   Refl impossible
natLtSuccToLe {x = S _}     {n = S _} p    = natLtSuccToLe p

export
0 natLeToLtSucc : {x, n : Nat} -> (x <= n) = True -> (x < S n) = True
natLeToLtSucc {x = Z}   {n = _}   _    = Refl
natLeToLtSucc {x = S _} {n = Z}   Refl impossible
natLeToLtSucc {x = S _} {n = S _} p    = natLeToLtSucc p

export
0 natLtTrans : {x, y, z : Nat} -> (x < y) = True -> (y < z) = True -> (x < z) = True
natLtTrans {x = Z}   {y = Z}   {z = _}   Refl _    impossible
natLtTrans {x = Z}   {y = S _} {z = Z}   _    Refl impossible
natLtTrans {x = Z}   {y = S _} {z = S _} _    _    = Refl
natLtTrans {x = S _} {y = Z}   {z = _}   Refl _    impossible
natLtTrans {x = S _} {y = S _} {z = Z}   _    Refl impossible
natLtTrans {x = S _} {y = S _} {z = S _} p    q    = natLtTrans p q

export
0 natLtLeTrans : {x, y, z : Nat} -> (x < y) = True -> (y <= z) = True -> (x < z) = True
natLtLeTrans {x = Z}   {y = Z}   {z = _}   Refl _    impossible
natLtLeTrans {x = Z}   {y = S _} {z = Z}   _    Refl impossible
natLtLeTrans {x = Z}   {y = S _} {z = S _} _    _    = Refl
natLtLeTrans {x = S _} {y = Z}   {z = _}   Refl _    impossible
natLtLeTrans {x = S _} {y = S _} {z = Z}   _    Refl impossible
natLtLeTrans {x = S _} {y = S _} {z = S _} p    q    = natLtLeTrans p q

export
0 natLeLtTrans : {x, y, z : Nat} -> (x <= y) = True -> (y < z) = True -> (x < z) = True
natLeLtTrans {x = Z}   {y = Z}   {z = Z}   _    Refl impossible
natLeLtTrans {x = Z}   {y = S _} {z = Z}   _    Refl impossible
natLeLtTrans {x = Z}   {y = _}   {z = S _} _    _    = Refl
natLeLtTrans {x = S _} {y = Z}   {z = _}   Refl _    impossible
natLeLtTrans {x = S _} {y = S _} {z = Z}   _    Refl impossible
natLeLtTrans {x = S _} {y = S _} {z = S _} p    q    = natLeLtTrans p q

export
0 natNotLeToLt : {x, y : Nat} -> (x <= y) = False -> (y < x) = True
natNotLeToLt {x = Z}   {y = Z}   Refl impossible
natNotLeToLt {x = Z}   {y = S _} Refl impossible
natNotLeToLt {x = S _} {y = Z}   _    = Refl
natNotLeToLt {x = S _} {y = S _} p    = natNotLeToLt p

export
0 natNotLtToLe : {x, y : Nat} -> (x < y) = False -> (y <= x) = True
natNotLtToLe {x = Z}   {y = Z}   _    = Refl
natNotLtToLe {x = Z}   {y = S _} Refl impossible
natNotLtToLe {x = S _} {y = Z}   _    = Refl
natNotLtToLe {x = S _} {y = S _} p    = natNotLtToLe p

export
0 natLeAddR : (x, y : Nat) -> (x <= x + y) = True
natLeAddR Z     Z     = Refl
natLeAddR Z     (S _) = Refl
natLeAddR (S k) y     = natLeAddR k y

export
0 natLeAddL : (x, y : Nat) -> (y <= x + y) = True
natLeAddL Z     y = natLeRefl y
natLeAddL (S k) y = natLeSuccR (natLeAddL k y)

export
0 natLeAddMono : {a, b, c, d : Nat} -> (a <= b) = True -> (c <= d) = True -> (a + c <= b + d) = True
natLeAddMono {a = Z}   {b = Z}   {c} {d} _    q = q
natLeAddMono {a = Z}   {b = S k} {c} {d} _    q = natLeSuccR (natLeAddMono {a = Z} {b = k} (natLeZero k) q)
natLeAddMono {a = S _} {b = Z}   {c} {d} Refl _ impossible
natLeAddMono {a = S k} {b = S m} {c} {d} p    q = natLeAddMono {a = k} {b = m} p q

export
0 natLeMultMono : {a, b, c, d : Nat} -> (a <= b) = True -> (c <= d) = True -> (a * c <= b * d) = True
natLeMultMono {a = Z}   {b}     {c} {d} _    _ = natLeZero (b * d)
natLeMultMono {a = S _} {b = Z} {c} {d} Refl _ impossible
natLeMultMono {a = S k} {b = S m} {c} {d} p  q = natLeAddMono q (natLeMultMono {a = k} {b = m} p q)

export
0 neLengthPos : (xs : NonEmpty a) -> (1 <= neLength xs) = True
neLengthPos (MkNonEmpty _ ys) = natLeZero (listLen ys)

-- Inclusive upper-bounded numbers with erased proof (zero runtime overhead).
public export
record Bounded (limit : Nat) where
  constructor MkBounded
  value : Nat
  0 boundPrf : (value <= limit) = True

public export
record Bounded32 (limit : Bits32) where
  constructor MkBounded32
  value : Bits32
  0 boundPrf : (value <= limit) = True

public export
record Bounded64 (limit : Bits64) where
  constructor MkBounded64
  value : Bits64
  0 boundPrf : (value <= limit) = True

-- Strict upper-bounded indices for arrays, bitsets, and graphs.
public export
record Below (limit : Nat) where
  constructor MkBelow
  value : Nat
  0 belowPrf : (value < limit) = True

public export
record Below32 (limit : Bits32) where
  constructor MkBelow32
  value : Bits32
  0 belowPrf : (value < limit) = True

public export
record Below64 (limit : Bits64) where
  constructor MkBelow64
  value : Bits64
  0 belowPrf : (value < limit) = True

export Eq (Bounded n)   where MkBounded x _   == MkBounded y _   = x == y
export Eq (Bounded32 n) where MkBounded32 x _ == MkBounded32 y _ = x == y
export Eq (Bounded64 n) where MkBounded64 x _ == MkBounded64 y _ = x == y
export Eq (Below n)     where MkBelow x _     == MkBelow y _     = x == y
export Eq (Below32 n)   where MkBelow32 x _   == MkBelow32 y _   = x == y
export Eq (Below64 n)   where MkBelow64 x _   == MkBelow64 y _   = x == y

export Ord (Bounded n)   where compare (MkBounded x _)   (MkBounded y _)   = compare x y
export Ord (Bounded32 n) where compare (MkBounded32 x _) (MkBounded32 y _) = compare x y
export Ord (Bounded64 n) where compare (MkBounded64 x _) (MkBounded64 y _) = compare x y
export Ord (Below n)     where compare (MkBelow x _)     (MkBelow y _)     = compare x y
export Ord (Below32 n)   where compare (MkBelow32 x _)   (MkBelow32 y _)   = compare x y
export Ord (Below64 n)   where compare (MkBelow64 x _)   (MkBelow64 y _)   = compare x y

export Show (Bounded n)   where show (MkBounded x _)   = show x
export Show (Bounded32 n) where show (MkBounded32 x _) = show x
export Show (Bounded64 n) where show (MkBounded64 x _) = show x
export Show (Below n)     where show (MkBelow x _)     = show x
export Show (Below32 n)   where show (MkBelow32 x _)   = show x
export Show (Below64 n)   where show (MkBelow64 x _)   = show x

export
Ord a => Ord (Lookup a) where
  compare Missing   Missing   = EQ
  compare Missing   (Found _) = LT
  compare (Found _) Missing   = GT
  compare (Found x) (Found y) = compare x y

export
Ord a => Ord (NonEmpty a) where
  compare (MkNonEmpty x xs) (MkNonEmpty y ys) = case compare x y of
    EQ  => compare xs ys
    ord => ord

-- Named sums for checked construction of bounded values.
public export
data BoundedCheck : Nat -> Type where
  FitsBounded    : Bounded n -> BoundedCheck n
  ExceedsBounded : (x : Nat) -> (0 _ : (x <= n) = False) -> BoundedCheck n

public export
data Bounded32Check : Bits32 -> Type where
  FitsBounded32    : Bounded32 n -> Bounded32Check n
  ExceedsBounded32 : (x : Bits32) -> (0 _ : (x <= n) = False) -> Bounded32Check n

public export
data Bounded64Check : Bits64 -> Type where
  FitsBounded64    : Bounded64 n -> Bounded64Check n
  ExceedsBounded64 : (x : Bits64) -> (0 _ : (x <= n) = False) -> Bounded64Check n

public export
data BelowCheck : Nat -> Type where
  FitsBelow    : Below n -> BelowCheck n
  ExceedsBelow : (x : Nat) -> (0 _ : (x < n) = False) -> BelowCheck n

public export
data Below32Check : Bits32 -> Type where
  FitsBelow32    : Below32 n -> Below32Check n
  ExceedsBelow32 : (x : Bits32) -> (0 _ : (x < n) = False) -> Below32Check n

public export
data Below64Check : Bits64 -> Type where
  FitsBelow64    : Below64 n -> Below64Check n
  ExceedsBelow64 : (x : Bits64) -> (0 _ : (x < n) = False) -> Below64Check n

export
mkBounded : (x : Nat) -> (limit : Nat) -> BoundedCheck limit
mkBounded x limit = case checkBool (x <= limit) of
  IsTrue prf => FitsBounded (MkBounded x prf)
  IsFalse prf => ExceedsBounded x prf

export
mkBounded32 : (x : Bits32) -> (limit : Bits32) -> Bounded32Check limit
mkBounded32 x limit = case checkBool (x <= limit) of
  IsTrue prf => FitsBounded32 (MkBounded32 x prf)
  IsFalse prf => ExceedsBounded32 x prf

export
mkBounded64 : (x : Bits64) -> (limit : Bits64) -> Bounded64Check limit
mkBounded64 x limit = case checkBool (x <= limit) of
  IsTrue prf => FitsBounded64 (MkBounded64 x prf)
  IsFalse prf => ExceedsBounded64 x prf

export
mkBelow : (x : Nat) -> (limit : Nat) -> BelowCheck limit
mkBelow x limit = case checkBool (x < limit) of
  IsTrue prf => FitsBelow (MkBelow x prf)
  IsFalse prf => ExceedsBelow x prf

export
mkBelow32 : (x : Bits32) -> (limit : Bits32) -> Below32Check limit
mkBelow32 x limit = case checkBool (x < limit) of
  IsTrue prf => FitsBelow32 (MkBelow32 x prf)
  IsFalse prf => ExceedsBelow32 x prf

export
mkBelow64 : (x : Bits64) -> (limit : Bits64) -> Below64Check limit
mkBelow64 x limit = case checkBool (x < limit) of
  IsTrue prf => FitsBelow64 (MkBelow64 x prf)
  IsFalse prf => ExceedsBelow64 x prf

export
boundedZero : (0 limit : Nat) -> Bounded limit
boundedZero limit = MkBounded Z (natLeZero limit)

export
boundedMax : (limit : Nat) -> Bounded limit
boundedMax limit = MkBounded limit (natLeRefl limit)

export
widenBounded : Bounded m -> (0 _ : (m <= n) = True) -> Bounded n
widenBounded (MkBounded x p) q = MkBounded x (natLeTrans p q)

export
widenBelow : Below m -> (0 _ : (m <= n) = True) -> Below n
widenBelow (MkBelow x p) q = MkBelow x (natLtLeTrans p q)

export
belowToBounded : Below n -> Bounded n
belowToBounded (MkBelow x p) = MkBounded x (natLtToLe p)

export
belowToBoundedPred : Below (S n) -> Bounded n
belowToBoundedPred (MkBelow x p) = MkBounded x (natLtSuccToLe p)

export
boundedToBelowSucc : Bounded n -> Below (S n)
boundedToBelowSucc (MkBounded x p) = MkBelow x (natLeToLtSucc p)

-- List membership and set operations over lists, by an equality (for the short lists of a declaration; sets of
-- schema scale are TotalMap or BitSet).

||| Whether the list holds the element; stops at the first match.
export
memberOf : Eq a => a -> List a -> Bool
memberOf _ [] = False
memberOf x (y :: ys) = if x == y then True else memberOf x ys

||| Whether a number lies in a closed range: lo <= n <= hi (strict, short-circuiting).
public export
inRange : Int -> Int -> Int -> Bool
inRange lo hi n = if n >= lo then n <= hi else False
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

||| Lexicographic order: the first difference decides, and the rest is read only on a tie.
public export
thenCompare : Ordering -> Lazy Ordering -> Ordering
thenCompare EQ o = o
thenCompare o _ = o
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
