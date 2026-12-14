||| The optimizer's first mechanized theory (directive section 6, first formal milestone): selection, projection,
||| inner join and union-all rewrites preserve every row's multiplicity, for arbitrary finite inputs.
|||
||| A query of the theory (`Q env a`) reads the base relations of a database (`Env env`, one list per relation) and
||| denotes a bag, written as a list (`eval`). Bag equality is permutation (`Perm`); a permutation keeps every row's
||| count (`permCount`), and two bags holding every row equally often are permutations (`countPerm`): bag equality is
||| exactly equal multiplicities. `Rewrite q q'` is the theory's
||| derivation: one constructor per rule, each indexed by its redex and its exact contractum, plus congruence under every
||| operator and transitivity, nothing else. `sound` proves every derivation preserves the bag at every database, so
||| `multiplicities` holds for arbitrary finite inputs.
|||
||| Assumptions, named: a predicate and a projection are total pure functions of their row (`holds`: no failure, no
||| call, no volatility), so neither evaluation order nor the number of evaluations is observable here; row equality is
||| Idris's propositional equality (`DecEq` for counting), standing for a value equality with no scale, collation or
||| NaN subtlety; counts are unbounded `Nat`. The IR's terms meet these only where `Opt.Rewrite` states them of the IR
||| (every scalar total, every discarded subterm call-free). The theory has no order, no NULL and no failure: a proof
||| about it covers no SQL construct outside it. A conjunction is kept guard first (`SelectFuse` puts the inner
||| selection's predicate first), as the IR's fusion does.
|||
||| Beyond the milestone: existence by support (a semijoin or antijoin reads only which rows its right side holds, so
||| any two right sides of one support agree), one aggregate (count over union-all is the sum, a global count over no
||| row is one row holding zero), self-join collapse by a unique key (`selfJoinByKey`, and `selfJoinNeedsKey`: false
||| without it), one order-sensitive rule (a limit of a limit, `limitOfLimit`, a sequence equality),
||| and where the bag proof stops: `take` (LIMIT) is not a congruence of bag equality (`limitBreaksBags`), so no rewrite
||| proved here may be applied under an order and limit unless no two distinct rows tie on the order.
module BagTheory

import Data.List
import Data.List.Elem
import Data.Nat
import Decidable.Equality

%default total

--------------------------------------------------------------------------------------------------------------------
-- Bags

||| Bag equality: one list a permutation of the other (`permCount`: it keeps every row's count).
public export
data Perm : List a -> List a -> Type where
  PNil   : Perm [] []
  PSkip  : (x : a) -> Perm xs ys -> Perm (x :: xs) (x :: ys)
  PSwap  : (x, y : a) -> (zs : List a) -> Perm (x :: y :: zs) (y :: x :: zs)
  PTrans : Perm xs ys -> Perm ys zs -> Perm xs zs

export
0 permRefl : (xs : List a) -> Perm xs xs
permRefl []        = PNil
permRefl (x :: xs) = PSkip x (permRefl xs)

export
0 permSym : Perm xs ys -> Perm ys xs
permSym PNil           = PNil
permSym (PSkip x p)    = PSkip x (permSym p)
permSym (PSwap x y zs) = PSwap y x zs
permSym (PTrans p q)   = PTrans (permSym q) (permSym p)

0 permAppLeft : Perm xs ys -> (zs : List a) -> Perm (xs ++ zs) (ys ++ zs)
permAppLeft PNil zs           = permRefl zs
permAppLeft (PSkip x p) zs    = PSkip x (permAppLeft p zs)
permAppLeft (PSwap x y ws) zs = PSwap x y (ws ++ zs)
permAppLeft (PTrans p q) zs   = PTrans (permAppLeft p zs) (permAppLeft q zs)

0 permAppRight : (zs : List a) -> Perm xs ys -> Perm (zs ++ xs) (zs ++ ys)
permAppRight []        p = p
permAppRight (z :: zs) p = PSkip z (permAppRight zs p)

||| Union-all is a congruence of bag equality.
export
0 permApp : {a', b : List x} -> Perm a a' -> Perm b b' -> Perm (a ++ b) (a' ++ b')
permApp p q = PTrans (permAppLeft p b) (permAppRight a' q)

0 permMiddle : (x : a) -> (xs, ys : List a) -> Perm (x :: (xs ++ ys)) (xs ++ (x :: ys))
permMiddle x []        ys = permRefl (x :: ys)
permMiddle x (z :: zs) ys = PTrans (PSwap x z (zs ++ ys)) (PSkip z (permMiddle x zs ys))

||| Union-all is commutative on bags.
export
0 permAppComm : (xs, ys : List a) -> Perm (xs ++ ys) (ys ++ xs)
permAppComm [] ys = rewrite appendNilRightNeutral ys in permRefl ys
permAppComm (x :: xs) ys = PTrans (PSkip x (permAppComm xs ys)) (permMiddle x ys xs)

||| One more occurrence where the row matches.
public export
bump : Dec p -> Nat -> Nat
bump (Yes _) n = S n
bump (No _)  n = n

||| A row's multiplicity in a bag.
public export
count : DecEq a => a -> List a -> Nat
count x []        = 0
count x (y :: ys) = bump (decEq x y) (count x ys)

0 bumpSwap : (d : Dec p) -> (e : Dec q) -> (n : Nat) -> bump d (bump e n) = bump e (bump d n)
bumpSwap (Yes _) (Yes _) n = Refl
bumpSwap (Yes _) (No _)  n = Refl
bumpSwap (No _)  (Yes _) n = Refl
bumpSwap (No _)  (No _)  n = Refl

||| Bag equality keeps every row's multiplicity.
export
0 permCount : DecEq a => (v : a) -> Perm xs ys -> count v xs = count v ys
permCount v PNil           = Refl
permCount v (PSkip x p)    = cong (bump (decEq v x)) (permCount v p)
permCount v (PSwap x y zs) = bumpSwap (decEq v x) (decEq v y) (count v zs)
permCount v (PTrans p q)   = trans (permCount v p) (permCount v q)

--------------------------------------------------------------------------------------------------------------------
-- The theory

||| A predicate of a row, by its form: the two literals, a total pure test, a conjunction, a predicate of a pair's left
||| or right row, and a predicate read through a projection.
public export
data Pred : Type -> Type where
  PTrue  : Pred a
  PFalse : Pred a
  PAtom  : (a -> Bool) -> Pred a
  PAnd   : Pred a -> Pred a -> Pred a
  PLeft  : Pred a -> Pred (a, b)
  PRight : Pred b -> Pred (a, b)
  PComap : (a -> b) -> Pred b -> Pred a
  ||| The two rows of a pair agree on a key (an equijoin on the key's columns).
  PEqOn  : DecEq k => (a -> k) -> Pred (a, a)

||| Whether a decision is yes.
public export
decided : Dec p -> Bool
decided (Yes _) = True
decided (No _)  = False

public export
holds : Pred a -> a -> Bool
holds PTrue        _      = True
holds PFalse       _      = False
holds (PAtom f)    x      = f x
holds (PAnd p q)   x      = holds p x && holds q x
holds (PLeft p)    (x, _) = holds p x
holds (PRight p)   (_, y) = holds p y
holds (PComap f p) x      = holds p (f x)
holds (PEqOn key)  (x, y) = decided (decEq (key x) (key y))

||| A database: one bag per base relation of its schema `env` (the row type of each).
public export
data Env : List Type -> Type where
  ENil  : Env []
  ECons : List a -> Env as -> Env (a :: as)

||| The bag a database holds for one of its relations.
public export
lookupEnv : Elem a env -> Env env -> List a
lookupEnv Here      (ECons xs _)    = xs
lookupEnv (There i) (ECons _ rest)  = lookupEnv i rest

||| A query of the theory over the relations of `env`: a base relation, a selection, a projection (the select list),
||| a product (an inner join is a selection of one), a union-all, the empty bag and a constant relation.
public export
data Q : List Type -> Type -> Type where
  Base     : Elem a env -> Q env a
  Select   : Pred a -> Q env a -> Q env a
  Project  : (a -> b) -> Q env a -> Q env b
  Product  : Q env a -> Q env b -> Q env (a, b)
  UnionAll : Q env a -> Q env a -> Q env a
  Empty    : Q env a
  ||| A constant relation written in the query (the IR's `AtomValues`).
  Values   : List a -> Q env a
  ||| Duplicates removed (a set head; a set union is the distinct of a union-all).
  Distinct : DecEq a => Q env a -> Q env a
  ||| A dependent join (LATERAL): each left row paired with every row of the right side evaluated at it.
  FlatMap  : Q env a -> (a -> Q env b) -> Q env (a, b)
  ||| A semijoin (EXISTS): the left rows at which the right side holds a row, each kept as often as it is held.
  Exists   : Q env a -> (a -> Q env b) -> Q env a
  ||| An antijoin (NOT EXISTS): the left rows at which the right side holds none.
  NotExists : Q env a -> (a -> Q env b) -> Q env a
  ||| A relation bound once and read by the body as relation 0 (`Base Here`).
  Let      : Q env l -> Q (l :: env) a -> Q env a
  ||| An aggregation grouped by a key: one row per key the input holds, with how many input rows hold it.
  GroupCount : DecEq k => (a -> k) -> Q env a -> Q env (k, Nat)
  ||| An aggregation with no grouping term: exactly one row, how many input rows there are.
  GlobalCount : Q env a -> Q env Nat

public export
pairs : List a -> List b -> List (a, b)
pairs []        _  = []
pairs (x :: xs) ys = map (\y => (x, y)) ys ++ pairs xs ys

||| A row kept where no later row is it.
public export
keepIf : Nat -> a -> List a -> List a
keepIf Z     y r = y :: r
keepIf (S _) _ r = r

||| A bag with each row once: a row is kept at its last occurrence. Sets come after bags: `Distinct` is a query of the
||| theory like any other, and every set theorem (`DistinctIdem`, `DistinctUnionSelf`, `SelectDistinct`,
||| `UnderDistinct`) is proved through the bag counts (`countDedup`, `countPerm`).
public export
dedup : DecEq a => List a -> List a
dedup []        = []
dedup (x :: xs) = keepIf (count x xs) x (dedup xs)

||| Whether a bag holds a row.
public export
holdsRow : List a -> Bool
holdsRow []      = False
holdsRow (_ :: _) = True

||| One row per key a bag holds, with how many rows hold it.
public export
groups : DecEq k => (a -> k) -> List a -> List (k, Nat)
groups key xs = map (\k => (k, count k (map key xs))) (dedup (map key xs))

mutual
  ||| The bag a query denotes at a database.
  public export
  eval : Env env -> Q env a -> List a
  eval db (Base i)       = lookupEnv i db
  eval db (Select p q)   = filter (holds p) (eval db q)
  eval db (Project f q)  = map f (eval db q)
  eval db (Product a b)  = pairs (eval db a) (eval db b)
  eval db (UnionAll a b) = eval db a ++ eval db b
  eval db Empty          = []
  eval db (Values xs)    = xs
  eval db (Distinct q)   = dedup (eval db q)
  eval db (FlatMap l f)  = lateral db f (eval db l)
  eval db (Exists l f)   = filter (\x => holdsRow (eval db (f x))) (eval db l)
  eval db (NotExists l f) = filter (\x => not (holdsRow (eval db (f x)))) (eval db l)
  eval db (Let b y)      = eval (ECons (eval db b) db) y
  eval db (GroupCount key q) = groups key (eval db q)
  eval db (GlobalCount q) = [length (eval db q)]

  ||| Each left row paired with the right side's rows at it.
  public export
  lateral : Env env -> (a -> Q env b) -> List a -> List (a, b)
  lateral db f []        = []
  lateral db f (x :: xs) = map (\y => (x, y)) (eval db (f x)) ++ lateral db f xs

--------------------------------------------------------------------------------------------------------------------
-- Renaming and substitution of base relations (what a let binds is a relation of the database the body reads)

||| A renaming: each relation of one schema is a relation of another.
public export
0 Renaming : List Type -> List Type -> Type
Renaming env env' = {0 t : Type} -> Elem t env -> Elem t env'

public export
liftRenaming : Renaming env env' -> Renaming (l :: env) (l :: env')
liftRenaming r Here      = Here
liftRenaming r (There i) = There (r i)

public export
rename : Renaming env env' -> Q env a -> Q env' a
rename r (Base i)       = Base (r i)
rename r (Select p q)   = Select p (rename r q)
rename r (Project f q)  = Project f (rename r q)
rename r (Product a b)  = Product (rename r a) (rename r b)
rename r (UnionAll a b) = UnionAll (rename r a) (rename r b)
rename r Empty          = Empty
rename r (Values xs)    = Values xs
rename r (Distinct q)   = Distinct (rename r q)
rename r (FlatMap l f)  = FlatMap (rename r l) (\x => rename r (f x))
rename r (Exists l f)   = Exists (rename r l) (\x => rename r (f x))
rename r (NotExists l f) = NotExists (rename r l) (\x => rename r (f x))
rename r (Let b y)      = Let (rename r b) (rename (liftRenaming r) y)
rename r (GroupCount key q) = GroupCount key (rename r q)
rename r (GlobalCount q) = GlobalCount (rename r q)

||| A substitution: each relation of one schema is a query over another.
public export
0 Substitution : List Type -> List Type -> Type
Substitution env env' = {0 t : Type} -> Elem t env -> Q env' t

public export
liftSubstitution : Substitution env env' -> Substitution (l :: env) (l :: env')
liftSubstitution s Here      = Base Here
liftSubstitution s (There i) = rename There (s i)

public export
substitute : Substitution env env' -> Q env a -> Q env' a
substitute s (Base i)       = s i
substitute s (Select p q)   = Select p (substitute s q)
substitute s (Project f q)  = Project f (substitute s q)
substitute s (Product a b)  = Product (substitute s a) (substitute s b)
substitute s (UnionAll a b) = UnionAll (substitute s a) (substitute s b)
substitute s Empty          = Empty
substitute s (Values xs)    = Values xs
substitute s (Distinct q)   = Distinct (substitute s q)
substitute s (FlatMap l f)  = FlatMap (substitute s l) (\x => substitute s (f x))
substitute s (Exists l f)   = Exists (substitute s l) (\x => substitute s (f x))
substitute s (NotExists l f) = NotExists (substitute s l) (\x => substitute s (f x))
substitute s (Let b y)      = Let (substitute s b) (substitute (liftSubstitution s) y)
substitute s (GroupCount key q) = GroupCount key (substitute s q)
substitute s (GlobalCount q) = GlobalCount (substitute s q)

||| A body read with no let: its relations shifted past the binding.
public export
weaken : Q env a -> Q (l :: env) a
weaken = rename There

||| The substitution reading relation 0 as a bound query and every other relation as itself.
public export
bindHere : Q env l -> Substitution (l :: env) env
bindHere b Here      = b
bindHere b (There j) = Base j

||| The let's bound query substituted for its reads.
public export
inline : Q env l -> Q (l :: env) a -> Q env a
inline b = substitute (bindHere b)

--------------------------------------------------------------------------------------------------------------------
-- Derivations

||| A rewrite of the theory. Each rule constructor fixes its redex and its exact contractum in its indices, so no rule
||| can be paired with another result; congruence carries a rewrite under each operator, and transitivity chains them.
public export
data Rewrite : Q env a -> Q env a -> Type where
  ||| σ_true q = q
  SelectTrue    : Rewrite (Select PTrue q) q
  ||| σ_false q = ∅ (the theory has no failure, so dropping q's evaluation drops nothing observable)
  SelectFalse   : Rewrite (Select PFalse q) Empty
  ||| σ_p σ_p' q = σ_(p' ∧ p) q: the inner predicate, a guard of the outer one, stays first
  SelectFuse    : Rewrite (Select p (Select p' q)) (Select (PAnd p' p) q)
  ||| σ_(p ∧ p') q = σ_p' σ_p q: a conjunction split, its first conjunct inner
  SelectSplit   : Rewrite (Select (PAnd p p') q) (Select p' (Select p q))
  ||| σ_p (a ⊎ b) = σ_p a ⊎ σ_p b
  SelectUnion   : Rewrite (Select p (UnionAll a b)) (UnionAll (Select p a) (Select p b))
  ||| σ_(p of the left row) (a × b) = σ_p a × b
  SelectLeft    : Rewrite (Select (PLeft p) (Product a b)) (Product (Select p a) b)
  ||| σ_(p of the right row) (a × b) = a × σ_p b
  SelectRight   : Rewrite (Select (PRight p) (Product a b)) (Product a (Select p b))
  ||| σ_p π_f q = π_f σ_(p ∘ f) q
  SelectProject : Rewrite (Select p (Project f q)) (Project f (Select (PComap f p) q))
  ||| π_f π_g q = π_(f ∘ g) q
  ProjectFuse   : Rewrite (Project f (Project g q)) (Project (f . g) q)
  ||| π_f (a ⊎ b) = π_f a ⊎ π_f b
  ProjectUnion  : Rewrite (Project f (UnionAll a b)) (UnionAll (Project f a) (Project f b))
  ||| (a ⊎ b) × c = (a × c) ⊎ (b × c)
  ProductUnion  : Rewrite (Product (UnionAll a b) c) (UnionAll (Product a c) (Product b c))
  ||| ∅ × b = ∅
  ProductEmpty  : Rewrite (Product Empty b) Empty
  ||| a × ∅ = ∅ (a region with an atom of no row is empty, wherever the atom stands)
  ProductEmptyR : Rewrite (Product a Empty) Empty
  ||| q × {c} = π_(x ↦ (x, c)) q: a one-row constant factor is its row, read beside every row (the IR's ConstantRow)
  ConstantRight : Rewrite (Product q (Values [c])) (Project (\x => (x, c)) q)
  ||| {c} × q = π_(y ↦ (c, y)) q
  ConstantLeft  : Rewrite (Product (Values [c]) q) (Project (\y => (c, y)) q)
  ||| {} = ∅: a constant relation of no row is the empty bag (the IR's empty form)
  ValuesNone    : Rewrite (Values []) Empty
  ||| a ⊎ ∅ = a
  UnionEmptyR   : Rewrite (UnionAll a Empty) a
  ||| δ δ q = δ q
  DistinctIdem  : {auto eq : DecEq a} -> Rewrite (Distinct @{eq} (Distinct @{eq} q)) (Distinct @{eq} q)
  ||| δ (q ⊎ q) = δ q: a set forgets how often (the bag theorem noSetCollapse says a bag does not)
  DistinctUnionSelf : {auto eq : DecEq a} -> Rewrite (Distinct @{eq} (UnionAll q q)) (Distinct @{eq} q)
  ||| σ_p δ q = δ σ_p q (a selection keeps a row or drops it, so it commutes with removing duplicates)
  SelectDistinct : {auto eq : DecEq a} -> Rewrite (Select p (Distinct @{eq} q)) (Distinct @{eq} (Select p q))
  ||| σ_(p ∧ p) q = σ_p q (a conjunct twice is once)
  SelectIdem    : Rewrite (Select (PAnd p p) q) (Select p q)
  ||| a ⊎ b = b ⊎ a (bags only: the order of the rows changes)
  UnionComm     : Rewrite (UnionAll a b) (UnionAll b a)
  ||| (a ⊎ b) ⊎ c = a ⊎ (b ⊎ c)
  UnionAssoc    : Rewrite (UnionAll (UnionAll a b) c) (UnionAll a (UnionAll b c))
  ||| ∅ ⊎ a = a
  UnionEmpty    : Rewrite (UnionAll Empty a) a
  Done          : Rewrite q q
  Then          : Rewrite q q' -> Rewrite q' q'' -> Rewrite q q''
  UnderSelect   : Rewrite q q' -> Rewrite (Select p q) (Select p q')
  UnderProject  : Rewrite q q' -> Rewrite (Project f q) (Project f q')
  UnderProductL : Rewrite a a' -> Rewrite (Product a b) (Product a' b)
  UnderProductR : Rewrite b b' -> Rewrite (Product a b) (Product a b')
  UnderUnionL   : Rewrite a a' -> Rewrite (UnionAll a b) (UnionAll a' b)
  UnderUnionR   : Rewrite b b' -> Rewrite (UnionAll a b) (UnionAll a b')
  ||| A dependent join whose right side reads nothing of the left row is the product (the IR's DecorrelateIndependent).
  FlatMapConst  : Rewrite (FlatMap l (\_ => r)) (Product l r)
  ||| A dependent join over no left row, or with no right row at any, is empty (the IR's EmptyDependentJoin).
  FlatMapEmptyL : Rewrite (FlatMap Empty f) Empty
  FlatMapEmptyR : Rewrite (FlatMap l (\_ => Empty)) Empty
  ||| Lateral region fusion: a right side that is a selection, by a predicate of the pair, of a relation reading no
  ||| left row, is that selection of the product (the IR's DecorrelateLateral, its bag equation).
  FlatMapSelect : Rewrite (FlatMap l (\x => Select (PComap (\y => (x, y)) p) r)) (Select p (Product l r))
  ||| A test over no right row (the IR's EmptyDependentJoin on semijoins and antijoins).
  ExistsEmpty    : Rewrite (Exists l (\_ => Empty)) Empty
  NotExistsEmpty : Rewrite (NotExists l (\_ => Empty)) l
  ||| A test whose right side holds one row exactly where p holds of the left row is the selection by p, or by its
  ||| negation (the IR's SemijoinOneRow).
  ExistsOneRow    : Rewrite (Exists l (\x => Select (PAtom (\_ => holds p x)) (Values [u]))) (Select p l)
  NotExistsOneRow : Rewrite (NotExists l (\x => Select (PAtom (\_ => holds p x)) (Values [u])))
                            (Select (PAtom (\x => not (holds p x))) l)
  ||| A let is its bound query substituted for its reads (the IR's RegionFusion, EmptyBinding: a let's value is a bag, read
  ||| as itself wherever it is read).
  LetInline     : Rewrite (Let b y) (inline b y)
  ||| A let its body never reads is the body (the IR's LetDead).
  LetDead       : Rewrite (Let b (weaken y)) y
  ||| A grouped aggregation over no row is no row; a global one is one row holding 0 (the IR's EmptyInput, and why it
  ||| needs a grouping term).
  GroupEmpty    : {auto eq : DecEq k} -> Rewrite (GroupCount @{eq} key (the (Q env a) Empty)) Empty
  GlobalEmpty   : Rewrite (GlobalCount (the (Q env a) Empty)) (Values [0])
  ||| Bag-equal inputs have one set: the set theorems are built on the bag ones.
  UnderDistinct : {auto eq : DecEq a} -> Rewrite q q' -> Rewrite (Distinct @{eq} q) (Distinct @{eq} q')
  UnderFlatMapL : Rewrite l l' -> Rewrite (FlatMap l f) (FlatMap l' f)
  UnderFlatMapR : ((x : a) -> Rewrite (f x) (g x)) -> Rewrite (FlatMap l f) (FlatMap l g)
  UnderExistsL  : Rewrite l l' -> Rewrite (Exists l f) (Exists l' f)
  UnderExistsR  : ((x : a) -> Rewrite (f x) (g x)) -> Rewrite (Exists l f) (Exists l g)
  UnderNotExistsL : Rewrite l l' -> Rewrite (NotExists l f) (NotExists l' f)
  UnderNotExistsR : ((x : a) -> Rewrite (f x) (g x)) -> Rewrite (NotExists l f) (NotExists l g)
  UnderLetBound : Rewrite b b' -> Rewrite (Let b y) (Let b' y)
  UnderLetBody  : Rewrite y y' -> Rewrite (Let b y) (Let b y')
  UnderGroup    : {auto eq : DecEq k} -> Rewrite q q' -> Rewrite (GroupCount @{eq} key q) (GroupCount @{eq} key q')
  UnderGlobal   : Rewrite q q' -> Rewrite (GlobalCount q) (GlobalCount q')

--------------------------------------------------------------------------------------------------------------------
-- Lemmas over lists

0 filterApp : (p : a -> Bool) -> (xs, ys : List a) -> filter p (xs ++ ys) = filter p xs ++ filter p ys
filterApp p []        ys = Refl
filterApp p (x :: xs) ys with (p x)
  filterApp p (x :: xs) ys | True  = cong (x ::) (filterApp p xs ys)
  filterApp p (x :: xs) ys | False = filterApp p xs ys

0 filterAnd : (p, q : a -> Bool) -> (xs : List a) -> filter p (filter q xs) = filter (\x => q x && p x) xs
filterAnd p q [] = Refl
filterAnd p q (x :: xs) with (q x)
  filterAnd p q (x :: xs) | True with (p x)
    filterAnd p q (x :: xs) | True | True  = cong (x ::) (filterAnd p q xs)
    filterAnd p q (x :: xs) | True | False = filterAnd p q xs
  filterAnd p q (x :: xs) | False = filterAnd p q xs

0 filterTrue : (xs : List a) -> filter (\_ => True) xs = xs
filterTrue []        = Refl
filterTrue (x :: xs) = cong (x ::) (filterTrue xs)

0 filterFalse : (xs : List a) -> filter (\_ => False) xs = []
filterFalse []        = Refl
filterFalse (x :: xs) = filterFalse xs

0 filterMap : (p : b -> Bool) -> (f : a -> b) -> (xs : List a) -> filter p (map f xs) = map f (filter (p . f) xs)
filterMap p f [] = Refl
filterMap p f (x :: xs) with (p (f x))
  filterMap p f (x :: xs) | True  = cong (f x ::) (filterMap p f xs)
  filterMap p f (x :: xs) | False = filterMap p f xs

0 mapApp : (f : a -> b) -> (xs, ys : List a) -> map f (xs ++ ys) = map f xs ++ map f ys
mapApp f []        ys = Refl
mapApp f (x :: xs) ys = cong (f x ::) (mapApp f xs ys)

0 mapFuse : (f : b -> c) -> (g : a -> b) -> (xs : List a) -> map f (map g xs) = map (f . g) xs
mapFuse f g []        = Refl
mapFuse f g (x :: xs) = cong (f (g x) ::) (mapFuse f g xs)

0 appAssoc : (xs, ys, zs : List a) -> (xs ++ ys) ++ zs = xs ++ (ys ++ zs)
appAssoc xs ys zs = sym (appendAssociative xs ys zs)

0 pairsApp : (xs, ys : List a) -> (zs : List b) -> pairs (xs ++ ys) zs = pairs xs zs ++ pairs ys zs
pairsApp []        ys zs = Refl
pairsApp (x :: xs) ys zs =
  rewrite pairsApp xs ys zs in appendAssociative (map (\y => (x, y)) zs) (pairs xs zs) (pairs ys zs)

||| A predicate of the left row keeps a row's whole block of pairs or none of it.
0 filterLeftBlock : (p : Pred a) -> (x : a) -> (ys : List b)
                 -> filter (holds (PLeft p)) (map (\y => (x, y)) ys) = (if holds p x then map (\y => (x, y)) ys else [])
filterLeftBlock p x [] with (holds p x)
  filterLeftBlock p x [] | True  = Refl
  filterLeftBlock p x [] | False = Refl
filterLeftBlock p x (y :: ys) with (holds p x) proof hx
  filterLeftBlock p x (y :: ys) | True  =
    cong ((x, y) ::) (trans (filterLeftBlock p x ys) (rewrite hx in Refl))
  filterLeftBlock p x (y :: ys) | False = trans (filterLeftBlock p x ys) (rewrite hx in Refl)

0 filterLeft : (p : Pred a) -> (xs : List a) -> (ys : List b)
            -> filter (holds (PLeft p)) (pairs xs ys) = pairs (filter (holds p) xs) ys
filterLeft p []        ys = Refl
filterLeft p (x :: xs) ys with (holds p x) proof hx
  filterLeft p (x :: xs) ys | True =
    rewrite filterApp (holds (PLeft p)) (map (\y => (x, y)) ys) (pairs xs ys) in
    rewrite filterLeftBlock p x ys in
    rewrite hx in cong (map (\y => (x, y)) ys ++) (filterLeft p xs ys)
  filterLeft p (x :: xs) ys | False =
    rewrite filterApp (holds (PLeft p)) (map (\y => (x, y)) ys) (pairs xs ys) in
    rewrite filterLeftBlock p x ys in
    rewrite hx in filterLeft p xs ys

0 filterRightBlock : (p : Pred b) -> (x : a) -> (ys : List b)
                  -> filter (holds (PRight p)) (map (\y => (x, y)) ys) = map (\y => (x, y)) (filter (holds p) ys)
filterRightBlock p x [] = Refl
filterRightBlock p x (y :: ys) with (holds p y)
  filterRightBlock p x (y :: ys) | True  = cong ((x, y) ::) (filterRightBlock p x ys)
  filterRightBlock p x (y :: ys) | False = filterRightBlock p x ys

0 filterRight : (p : Pred b) -> (xs : List a) -> (ys : List b)
             -> filter (holds (PRight p)) (pairs xs ys) = pairs xs (filter (holds p) ys)
filterRight p []        ys = Refl
filterRight p (x :: xs) ys =
  rewrite filterApp (holds (PRight p)) (map (\y => (x, y)) ys) (pairs xs ys) in
  rewrite filterRightBlock p x ys in cong (map (\y => (x, y)) (filter (holds p) ys) ++) (filterRight p xs ys)

0 pairsNil : (xs : List a) -> pairs xs (the (List b) []) = []
pairsNil []        = Refl
pairsNil (x :: xs) = pairsNil xs

0 pairsOne : (xs : List a) -> (c : b) -> pairs xs [c] = map (\x => (x, c)) xs
pairsOne []        c = Refl
pairsOne (x :: xs) c = cong ((x, c) ::) (pairsOne xs c)

0 andSelf : (b : Bool) -> b && b = b
andSelf True  = Refl
andSelf False = Refl

0 filterExt : {f, g : a -> Bool} -> ((x : a) -> f x = g x) -> (xs : List a) -> filter f xs = filter g xs
filterExt fg [] = Refl
filterExt fg (x :: xs) with (f x) proof fx
  filterExt fg (x :: xs) | True  = rewrite trans (sym (fg x)) fx in cong (x ::) (filterExt fg xs)
  filterExt fg (x :: xs) | False = rewrite trans (sym (fg x)) fx in filterExt fg xs

0 permOfEq : xs = ys -> Perm xs ys
permOfEq Refl = permRefl _

--------------------------------------------------------------------------------------------------------------------
-- Congruence of the operators on bags

0 permFilter : (p : a -> Bool) -> Perm xs ys -> Perm (filter p xs) (filter p ys)
permFilter p PNil = PNil
permFilter p (PSkip x q) with (p x)
  permFilter p (PSkip x q) | True  = PSkip x (permFilter p q)
  permFilter p (PSkip x q) | False = permFilter p q
permFilter p (PSwap x y zs) with (p x) proof px
  permFilter p (PSwap x y zs) | True with (p y)
    permFilter p (PSwap x y zs) | True | True  = rewrite px in PSwap x y (filter p zs)
    permFilter p (PSwap x y zs) | True | False = rewrite px in permRefl _
  permFilter p (PSwap x y zs) | False with (p y)
    permFilter p (PSwap x y zs) | False | True  = rewrite px in permRefl _
    permFilter p (PSwap x y zs) | False | False = rewrite px in permRefl _
permFilter p (PTrans q r) = PTrans (permFilter p q) (permFilter p r)

0 permMap : (f : a -> b) -> Perm xs ys -> Perm (map f xs) (map f ys)
permMap f PNil           = PNil
permMap f (PSkip x q)    = PSkip (f x) (permMap f q)
permMap f (PSwap x y zs) = PSwap (f x) (f y) (map f zs)
permMap f (PTrans q r)   = PTrans (permMap f q) (permMap f r)

0 swapBlocks : (bx, by, rest : List c) -> Perm (bx ++ (by ++ rest)) (by ++ (bx ++ rest))
swapBlocks bx by rest =
  rewrite appendAssociative bx by rest in rewrite appendAssociative by bx rest in permAppLeft (permAppComm bx by) rest

0 permPairsLeft : (zs : List b) -> Perm xs ys -> Perm (pairs xs zs) (pairs ys zs)
permPairsLeft zs PNil = PNil
permPairsLeft zs (PSkip x q) = permAppRight (map (\y => (x, y)) zs) (permPairsLeft zs q)
permPairsLeft zs (PSwap x y ws) = swapBlocks (map (\z => (x, z)) zs) (map (\z => (y, z)) zs) (pairs ws zs)
permPairsLeft zs (PTrans q r) = PTrans (permPairsLeft zs q) (permPairsLeft zs r)

0 permPairsRight : (xs : List a) -> Perm ys zs -> Perm (pairs xs ys) (pairs xs zs)
permPairsRight []        p = PNil
permPairsRight (x :: xs) p = permApp (permMap (\y => (x, y)) p) (permPairsRight xs p)

0 bumpYes : (d : Dec (x = x)) -> (n : Nat) -> bump d n = S n
bumpYes (Yes _) n = Refl
bumpYes (No ne) n = absurd (ne Refl)

0 bumpNo : Not (x = z) -> (d : Dec (x = z)) -> (n : Nat) -> bump d n = n
bumpNo ne (Yes eq) n = absurd (ne eq)
bumpNo ne (No _)   n = Refl

||| A row's multiplicity kept where a predicate holds of it, none elsewhere.
public export
keepCount : Bool -> Nat -> Nat
keepCount True  n = n
keepCount False _ = 0

||| A selection keeps a row's whole multiplicity where its predicate holds of the row and none of it elsewhere.
export
0 countFilter : DecEq a => (f : a -> Bool) -> (x : a) -> (xs : List a) -> count x (filter f xs) = keepCount (f x) (count x xs)
countFilter f x [] with (f x)
  countFilter f x [] | True  = Refl
  countFilter f x [] | False = Refl
countFilter f x (z :: zs) with (decEq x z)
  countFilter f x (x :: zs) | Yes Refl with (f x) proof fx
    countFilter f x (x :: zs) | Yes Refl | True =
      rewrite bumpYes (decEq x x) (count x (filter f zs)) in cong S (trans (countFilter f x zs) (rewrite fx in Refl))
    countFilter f x (x :: zs) | Yes Refl | False =
      trans (countFilter f x zs) (rewrite fx in Refl)
  countFilter f x (z :: zs) | No ne with (f z)
    countFilter f x (z :: zs) | No ne | True =
      rewrite bumpNo ne (decEq x z) (count x (filter f zs)) in countFilter f x zs
    countFilter f x (z :: zs) | No ne | False =
      countFilter f x zs

export
0 countBag : Perm xs ys -> length xs = length ys
countBag PNil           = Refl
countBag (PSkip _ q)    = cong S (countBag q)
countBag (PSwap _ _ _)  = Refl
countBag (PTrans q r)   = trans (countBag q) (countBag r)

--------------------------------------------------------------------------------------------------------------------
-- Sets on bags: a set is a bag of multiplicities at most one, and two bags of one count per row are bag-equal

0 bumpInjective : (d : Dec p) -> bump d m = bump d n -> m = n
bumpInjective (Yes _) Refl = Refl
bumpInjective (No _)  eq = eq

||| How many of a row a set holds: one where the bag holds any.
public export
atMostOne : Nat -> Nat
atMostOne Z     = Z
atMostOne (S _) = 1

0 countDedup : DecEq a => (v : a) -> (xs : List a) -> count v (dedup xs) = atMostOne (count v xs)
countDedup v [] = Refl
countDedup v (x :: xs) with (decEq v x)
  countDedup v (v :: xs) | Yes Refl with (count v xs) proof cv
    countDedup v (v :: xs) | Yes Refl | Z =
      rewrite bumpYes (decEq v v) (count v (dedup xs)) in cong S (trans (countDedup v xs) (rewrite cv in Refl))
    countDedup v (v :: xs) | Yes Refl | (S k) =
      trans (countDedup v xs) (rewrite cv in Refl)
  countDedup v (x :: xs) | No ne with (count x xs)
    countDedup v (x :: xs) | No ne | Z     = rewrite bumpNo ne (decEq v x) (count v (dedup xs)) in countDedup v xs
    countDedup v (x :: xs) | No ne | (S _) = countDedup v xs

0 elemOfCount : DecEq a => (x : a) -> (ys : List a) -> count x ys = S k -> Elem x ys
elemOfCount x [] prf = absurd prf
elemOfCount x (y :: ys) prf with (decEq x y)
  elemOfCount x (x :: ys) prf | Yes Refl = Here
  elemOfCount x (y :: ys) prf | No _     = There (elemOfCount x ys prf)

||| The first occurrence taken out, or the rest kept.
public export
pick : Dec p -> a -> List a -> List a -> List a
pick (Yes _) _ ys _ = ys
pick (No _)  y _  r = y :: r

||| A bag without its first occurrence of a row.
public export
remove : DecEq a => a -> List a -> List a
remove x []        = []
remove x (y :: ys) = pick (decEq x y) y ys (remove x ys)

0 permRemove : DecEq a => (x : a) -> (ys : List a) -> Elem x ys -> Perm ys (x :: remove x ys)
permRemove x (x :: ys) Here with (decEq x x)
  permRemove x (x :: ys) Here | Yes Refl = permRefl _
  permRemove x (x :: ys) Here | No ne    = absurd (ne Refl)
permRemove x (y :: ys) (There e) with (decEq x y)
  permRemove x (x :: ys) (There e) | Yes Refl = permRefl _
  permRemove x (y :: ys) (There e) | No _     = PTrans (PSkip y (permRemove x ys e)) (PSwap y x (remove x ys))

||| Bag equality is exactly equal counts: two bags holding each row equally often are permutations of each other.
export
0 countPerm : DecEq a => (xs, ys : List a) -> ((v : a) -> count v xs = count v ys) -> Perm xs ys
countPerm [] [] _ = PNil
countPerm [] (y :: ys) h = absurd (trans (h y) (bumpYes (decEq y y) (count y ys)))
countPerm (x :: xs) ys h =
  let present = elemOfCount x ys (trans (sym (h x)) (bumpYes (decEq x x) (count x xs)))
      pr = permRemove x ys present
      rest : (v : a) -> count v xs = count v (remove x ys)
      rest v = bumpInjective (decEq v x) (trans (h v) (permCount v pr))
  in PTrans (PSkip x (countPerm xs (remove x ys) rest)) (permSym pr)

0 bumpPlus : (d : Dec p) -> (m, n : Nat) -> bump d (m + n) = bump d m + n
bumpPlus (Yes _) m n = Refl
bumpPlus (No _)  m n = Refl

0 countApp : DecEq a => (v : a) -> (xs, ys : List a) -> BagTheory.count v (xs ++ ys) = BagTheory.count v xs + BagTheory.count v ys
countApp v []        ys = Refl
countApp v (x :: xs) ys = rewrite countApp v xs ys in bumpPlus (decEq v x) (count v xs) (count v ys)

0 atMostOneTwice : (n : Nat) -> atMostOne (n + n) = atMostOne n
atMostOneTwice Z     = Refl
atMostOneTwice (S _) = Refl

0 atMostOneIdem : (n : Nat) -> atMostOne (atMostOne n) = atMostOne n
atMostOneIdem Z     = Refl
atMostOneIdem (S _) = Refl

0 keepAtMostOne : (b : Bool) -> (n : Nat) -> keepCount b (atMostOne n) = atMostOne (keepCount b n)
keepAtMostOne True  n = Refl
keepAtMostOne False n = Refl

--------------------------------------------------------------------------------------------------------------------
-- Dependent joins and tests

0 lateralConst : (db : Env env) -> (r : Q env b) -> (xs : List a) -> lateral db (\_ => r) xs = pairs xs (eval db r)
lateralConst db r []        = Refl
lateralConst db r (x :: xs) = cong (map (\y => (x, y)) (eval db r) ++) (lateralConst db r xs)

0 lateralEmpty : (db : Env env) -> (xs : List a) -> lateral db (\_ => the (Q env b) Empty) xs = []
lateralEmpty db []        = Refl
lateralEmpty db (x :: xs) = lateralEmpty db xs

0 lateralSelect : (db : Env env) -> (p : Pred (a, b)) -> (r : Q env b) -> (xs : List a)
               -> lateral db (\x => Select (PComap (\y => (x, y)) p) r) xs = filter (holds p) (pairs xs (eval db r))
lateralSelect db p r []        = Refl
lateralSelect db p r (x :: xs) =
  rewrite filterApp (holds p) (map (\y => (x, y)) (eval db r)) (pairs xs (eval db r)) in
  rewrite filterMap (holds p) (\y => (x, y)) (eval db r) in
  cong (map (\y => (x, y)) (filter (\y => holds p (x, y)) (eval db r)) ++) (lateralSelect db p r xs)

0 permLateralLeft : (db : Env env) -> (f : a -> Q env b) -> Perm xs ys -> Perm (lateral db f xs) (lateral db f ys)
permLateralLeft db f PNil = PNil
permLateralLeft db f (PSkip x q) = permAppRight (map (\y => (x, y)) (eval db (f x))) (permLateralLeft db f q)
permLateralLeft db f (PSwap x z ws) =
  swapBlocks (map (\y => (x, y)) (eval db (f x))) (map (\y => (z, y)) (eval db (f z))) (lateral db f ws)
permLateralLeft db f (PTrans q r) = PTrans (permLateralLeft db f q) (permLateralLeft db f r)

0 permLateralRight : (db : Env env) -> (xs : List a) -> ((x : a) -> Perm (eval db (f x)) (eval db (g x)))
                  -> Perm (lateral db f xs) (lateral db g xs)
permLateralRight db []        h = PNil
permLateralRight db (x :: xs) h = permApp (permMap (\y => (x, y)) (h x)) (permLateralRight db xs h)

0 holdsRowBag : Perm xs ys -> holdsRow xs = holdsRow ys
holdsRowBag PNil          = Refl
holdsRowBag (PSkip _ _)   = Refl
holdsRowBag (PSwap _ _ _) = Refl
holdsRowBag (PTrans p q)  = trans (holdsRowBag p) (holdsRowBag q)

0 oneRowHolds : (b : Bool) -> (u : c) -> holdsRow (filter (\_ => b) [u]) = b
oneRowHolds True  u = Refl
oneRowHolds False u = Refl

--------------------------------------------------------------------------------------------------------------------
-- Renaming and substitution keep a query's bag

mutual
  0 renameEval : (r : Renaming env env') -> (db : Env env) -> (db' : Env env')
              -> ({0 t : Type} -> (i : Elem t env) -> lookupEnv (r i) db' = lookupEnv i db)
              -> (q : Q env a) -> eval db' (rename r q) = eval db q
  renameEval r db db' h (Base i)       = h i
  renameEval r db db' h (Select p q)   = cong (filter (holds p)) (renameEval r db db' h q)
  renameEval r db db' h (Project f q)  = cong (map f) (renameEval r db db' h q)
  renameEval r db db' h (Product a b)  = rewrite renameEval r db db' h a in rewrite renameEval r db db' h b in Refl
  renameEval r db db' h (UnionAll a b) = rewrite renameEval r db db' h a in rewrite renameEval r db db' h b in Refl
  renameEval r db db' h Empty          = Refl
  renameEval r db db' h (Values xs)    = Refl
  renameEval r db db' h (Distinct q)   = cong dedup (renameEval r db db' h q)
  renameEval r db db' h (FlatMap l f)  =
    rewrite renameEval r db db' h l in renameLateral r db db' h f (eval db l)
  renameEval r db db' h (Exists l f)   =
    rewrite renameEval r db db' h l in
    filterExt (\x => cong holdsRow (renameEval r db db' h (f x))) (eval db l)
  renameEval r db db' h (NotExists l f) =
    rewrite renameEval r db db' h l in
    filterExt (\x => cong (not . holdsRow) (renameEval r db db' h (f x))) (eval db l)
  renameEval r db db' h (GroupCount key q) = cong (groups key) (renameEval r db db' h q)
  renameEval r db db' h (GlobalCount q) = cong (\xs => [length xs]) (renameEval r db db' h q)
  renameEval r db db' h (Let b y) =
    rewrite renameEval r db db' h b in
    renameEval (liftRenaming r) (ECons (eval db b) db) (ECons (eval db b) db') (liftHyp h) y
    where
      liftHyp : ({0 t : Type} -> (i : Elem t env) -> lookupEnv (r i) db' = lookupEnv i db)
             -> {0 t : Type} -> (i : Elem t (l :: env))
             -> lookupEnv (liftRenaming r i) (ECons xs db') = lookupEnv i (ECons xs db)
      liftHyp h' Here      = Refl
      liftHyp h' (There i) = h' i

  0 renameLateral : (r : Renaming env env') -> (db : Env env) -> (db' : Env env')
                 -> ({0 t : Type} -> (i : Elem t env) -> lookupEnv (r i) db' = lookupEnv i db)
                 -> (f : a -> Q env b) -> (xs : List a)
                 -> lateral db' (\x => rename r (f x)) xs = lateral db f xs
  renameLateral r db db' h f []        = Refl
  renameLateral r db db' h f (x :: xs) =
    rewrite renameEval r db db' h (f x) in cong (map (\y => (x, y)) (eval db (f x)) ++) (renameLateral r db db' h f xs)

mutual
  0 substituteEval : (s : Substitution env env') -> (db : Env env) -> (db' : Env env')
                  -> ({0 t : Type} -> (i : Elem t env) -> eval db' (s i) = lookupEnv i db)
                  -> (q : Q env a) -> eval db' (substitute s q) = eval db q
  substituteEval s db db' h (Base i)       = h i
  substituteEval s db db' h (Select p q)   = cong (filter (holds p)) (substituteEval s db db' h q)
  substituteEval s db db' h (Project f q)  = cong (map f) (substituteEval s db db' h q)
  substituteEval s db db' h (Product a b)  =
    rewrite substituteEval s db db' h a in rewrite substituteEval s db db' h b in Refl
  substituteEval s db db' h (UnionAll a b) =
    rewrite substituteEval s db db' h a in rewrite substituteEval s db db' h b in Refl
  substituteEval s db db' h Empty          = Refl
  substituteEval s db db' h (Values xs)    = Refl
  substituteEval s db db' h (Distinct q)   = cong dedup (substituteEval s db db' h q)
  substituteEval s db db' h (FlatMap l f)  =
    rewrite substituteEval s db db' h l in substituteLateral s db db' h f (eval db l)
  substituteEval s db db' h (Exists l f)   =
    rewrite substituteEval s db db' h l in
    filterExt (\x => cong holdsRow (substituteEval s db db' h (f x))) (eval db l)
  substituteEval s db db' h (NotExists l f) =
    rewrite substituteEval s db db' h l in
    filterExt (\x => cong (not . holdsRow) (substituteEval s db db' h (f x))) (eval db l)
  substituteEval s db db' h (GroupCount key q) = cong (groups key) (substituteEval s db db' h q)
  substituteEval s db db' h (GlobalCount q) = cong (\xs => [length xs]) (substituteEval s db db' h q)
  substituteEval s db db' h (Let b y) =
    rewrite substituteEval s db db' h b in
    substituteEval (liftSubstitution s) (ECons (eval db b) db) (ECons (eval db b) db') (liftHyp h) y
    where
      liftHyp : ({0 t : Type} -> (i : Elem t env) -> eval db' (s i) = lookupEnv i db)
             -> {0 t : Type} -> (i : Elem t (l :: env))
             -> eval (ECons xs db') (liftSubstitution s i) = lookupEnv i (ECons xs db)
      liftHyp h' Here      = Refl
      liftHyp h' (There i) = trans (renameEval There db' (ECons xs db') (\_ => Refl) (s i)) (h' i)

  0 substituteLateral : (s : Substitution env env') -> (db : Env env) -> (db' : Env env')
                     -> ({0 t : Type} -> (i : Elem t env) -> eval db' (s i) = lookupEnv i db)
                     -> (f : a -> Q env b) -> (xs : List a)
                     -> lateral db' (\x => substitute s (f x)) xs = lateral db f xs
  substituteLateral s db db' h f []        = Refl
  substituteLateral s db db' h f (x :: xs) =
    rewrite substituteEval s db db' h (f x) in
    cong (map (\y => (x, y)) (eval db (f x)) ++) (substituteLateral s db db' h f xs)

0 inlineEval : (db : Env env) -> (b : Q env l) -> (y : Q (l :: env) a)
            -> eval db (inline b y) = eval (ECons (eval db b) db) y
inlineEval db b y = substituteEval (bindHere b) (ECons (eval db b) db) db hyp y
  where
    hyp : {0 t : Type} -> (i : Elem t (l :: env)) -> eval db (bindHere b i) = lookupEnv i (ECons (eval db b) db)
    hyp Here      = Refl
    hyp (There j) = Refl

0 weakenEval : (db : Env env) -> (xs : List l) -> (y : Q env a) -> eval (ECons xs db) (weaken y) = eval db y
weakenEval db xs y = renameEval There db (ECons xs db) (\_ => Refl) y

0 mapExt : {f, g : a -> b} -> ((x : a) -> f x = g x) -> (xs : List a) -> map f xs = map g xs
mapExt fg []        = Refl
mapExt fg (x :: xs) = rewrite fg x in cong (g x ::) (mapExt fg xs)

||| Bag-equal inputs have bag-equal groupings: the same keys, each counted as often.
0 groupsBag : DecEq k => (key : a -> k) -> Perm xs ys -> Perm (groups key xs) (groups key ys)
groupsBag key {xs} {ys} p =
  let keys = permMap key p
      sets = countPerm (dedup (map key xs)) (dedup (map key ys))
               (\v => trans (countDedup v (map key xs)) (trans (cong atMostOne (permCount v keys)) (sym (countDedup v (map key ys)))))
  in PTrans (permOfEq (mapExt (\k => cong (\n => (k, n)) (permCount k keys)) (dedup (map key xs))))
            (permMap (\k => (k, count k (map key ys))) sets)

-- Two databases holding bag-equal relations give every query bag-equal answers: a let's bound query may be rewritten
-- under its body.
mutual
  0 evalBag : (db, db' : Env env) -> ({0 t : Type} -> (i : Elem t env) -> Perm (lookupEnv i db) (lookupEnv i db'))
           -> (q : Q env a) -> Perm (eval db q) (eval db' q)
  evalBag db db' h (Base i)       = h i
  evalBag db db' h (Select p q)   = permFilter (holds p) (evalBag db db' h q)
  evalBag db db' h (Project f q)  = permMap f (evalBag db db' h q)
  evalBag db db' h (Product a b)  =
    PTrans (permPairsLeft (eval db b) (evalBag db db' h a)) (permPairsRight (eval db' a) (evalBag db db' h b))
  evalBag db db' h (UnionAll a b) = permApp (evalBag db db' h a) (evalBag db db' h b)
  evalBag db db' h Empty          = PNil
  evalBag db db' h (Values xs)    = permRefl xs
  evalBag db db' h (Distinct q)   =
    countPerm _ _ (\v => trans (countDedup v (eval db q))
                         (trans (cong atMostOne (permCount v (evalBag db db' h q))) (sym (countDedup v (eval db' q)))))
  evalBag db db' h (FlatMap l f)  =
    PTrans (permLateralLeft db f (evalBag db db' h l)) (lateralBag db db' h f (eval db' l))
  evalBag db db' h (Exists l f)   =
    PTrans (permFilter _ (evalBag db db' h l))
           (permOfEq (filterExt (\x => holdsRowBag (evalBag db db' h (f x))) (eval db' l)))
  evalBag db db' h (NotExists l f) =
    PTrans (permFilter _ (evalBag db db' h l))
           (permOfEq (filterExt (\x => cong not (holdsRowBag (evalBag db db' h (f x)))) (eval db' l)))
  evalBag db db' h (GroupCount key q) = groupsBag key (evalBag db db' h q)
  evalBag db db' h (GlobalCount q) = permOfEq (cong (\n => [n]) (countBag (evalBag db db' h q)))
  evalBag db db' h (Let b y) =
    evalBag (ECons (eval db b) db) (ECons (eval db' b) db') (liftHyp (evalBag db db' h b)) y
    where
      liftHyp : Perm xs ys -> {0 t : Type} -> (i : Elem t (l :: env)) -> Perm (lookupEnv i (ECons xs db)) (lookupEnv i (ECons ys db'))
      liftHyp p Here      = p
      liftHyp p (There i) = h i

  0 lateralBag : (db, db' : Env env) -> ({0 t : Type} -> (i : Elem t env) -> Perm (lookupEnv i db) (lookupEnv i db'))
              -> (f : a -> Q env b) -> (xs : List a) -> Perm (lateral db f xs) (lateral db' f xs)
  lateralBag db db' h f []        = PNil
  lateralBag db db' h f (x :: xs) = permApp (permMap (\y => (x, y)) (evalBag db db' h (f x))) (lateralBag db db' h f xs)

||| A database with a bag-equal relation bound in front.
0 bindPerm : Perm xs ys -> {0 t : Type} -> (i : Elem t (l :: env)) -> Perm (lookupEnv i (ECons xs db)) (lookupEnv i (ECons ys db))
bindPerm p Here      = p
bindPerm p (There i) = permRefl _

--------------------------------------------------------------------------------------------------------------------
-- Soundness

||| Every derivation preserves the bag its query denotes, at every database.
export
0 sound : (db : Env env) -> Rewrite q q' -> Perm (eval db q) (eval db q')
sound db (SelectTrue {q})            = permOfEq (filterTrue (eval db q))
sound db (SelectFalse {q})           = permOfEq (filterFalse (eval db q))
sound db (SelectFuse {p} {p'} {q})   = permOfEq (filterAnd (holds p) (holds p') (eval db q))
sound db (SelectSplit {p} {p'} {q})  = permOfEq (sym (filterAnd (holds p') (holds p) (eval db q)))
sound db (SelectUnion {p} {a} {b})   = permOfEq (filterApp (holds p) (eval db a) (eval db b))
sound db (SelectLeft {p} {a} {b})    = permOfEq (filterLeft p (eval db a) (eval db b))
sound db (SelectRight {p} {a} {b})   = permOfEq (filterRight p (eval db a) (eval db b))
sound db (SelectProject {p} {f} {q}) = permOfEq (filterMap (holds p) f (eval db q))
sound db (ProjectFuse {f} {g} {q})   = permOfEq (mapFuse f g (eval db q))
sound db (ProjectUnion {f} {a} {b})  = permOfEq (mapApp f (eval db a) (eval db b))
sound db (ProductUnion {a} {b} {c})  = permOfEq (pairsApp (eval db a) (eval db b) (eval db c))
sound db ProductEmpty                = PNil
sound db (ProductEmptyR {a})         = permOfEq (pairsNil (eval db a))
sound db (ConstantRight {q} {c})     = permOfEq (pairsOne (eval db q) c)
sound db (ConstantLeft {q} {c})      = permOfEq (appendNilRightNeutral (map (\y => (c, y)) (eval db q)))
sound db ValuesNone                  = PNil
sound db (UnionEmptyR {a})           = permOfEq (appendNilRightNeutral (eval db a))
sound db (DistinctIdem @{eq} {q})    =
  countPerm _ _ (\v => trans (countDedup v (dedup (eval db q))) (trans (cong atMostOne (countDedup v (eval db q)))
                                                                    (trans (atMostOneIdem _) (sym (countDedup v (eval db q))))))
sound db (DistinctUnionSelf @{eq} {q}) =
  countPerm _ _ (\v => trans (countDedup v (eval db q ++ eval db q))
                       (trans (cong atMostOne (countApp v (eval db q) (eval db q)))
                       (trans (atMostOneTwice _) (sym (countDedup v (eval db q))))))
sound db (SelectDistinct @{eq} {p} {q}) =
  countPerm _ _ (\v => trans (countFilter (holds p) v (dedup (eval db q)))
                       (trans (cong (keepCount (holds p v)) (countDedup v (eval db q)))
                       (trans (keepAtMostOne (holds p v) (count v (eval db q)))
                       (trans (cong atMostOne (sym (countFilter (holds p) v (eval db q))))
                              (sym (countDedup v (filter (holds p) (eval db q))))))))
sound db (FlatMapConst {l} {r})      = permOfEq (lateralConst db r (eval db l))
sound db FlatMapEmptyL               = PNil
sound db (FlatMapEmptyR {l})         = permOfEq (lateralEmpty db (eval db l))
sound db (FlatMapSelect {l} {p} {r}) = permOfEq (lateralSelect db p r (eval db l))
sound db (ExistsEmpty {l})           = permOfEq (filterFalse (eval db l))
sound db (NotExistsEmpty {l})        = permOfEq (filterTrue (eval db l))
sound db (ExistsOneRow {l} {p} {u})  = permOfEq (filterExt (\x => oneRowHolds (holds p x) u) (eval db l))
sound db (NotExistsOneRow {l} {p} {u}) =
  permOfEq (filterExt (\x => cong not (oneRowHolds (holds p x) u)) (eval db l))
sound db (LetInline {b} {y})         = permOfEq (sym (inlineEval db b y))
sound db (LetDead {b} {y})           = permOfEq (weakenEval db (eval db b) y)
sound db GroupEmpty                  = PNil
sound db GlobalEmpty                 = permRefl _
sound db (SelectIdem {p} {q})        = permOfEq (filterExt (\x => andSelf (holds p x)) (eval db q))
sound db (UnionComm {a} {b})         = permAppComm (eval db a) (eval db b)
sound db (UnionAssoc {a} {b} {c})    = permOfEq (appAssoc (eval db a) (eval db b) (eval db c))
sound db UnionEmpty                  = permRefl _
sound db Done                        = permRefl _
sound db (Then r s)                  = PTrans (sound db r) (sound db s)
sound db (UnderSelect {p} r)         = permFilter (holds p) (sound db r)
sound db (UnderProject {f} r)        = permMap f (sound db r)
sound db (UnderProductL {b} r)       = permPairsLeft (eval db b) (sound db r)
sound db (UnderProductR {a} r)       = permPairsRight (eval db a) (sound db r)
sound db (UnderUnionL r)             = permApp (sound db r) (permRefl _)
sound db (UnderUnionR {a} r)         = permAppRight (eval db a) (sound db r)
sound db (UnderDistinct @{eq} {q} {q'} r) =
  countPerm _ _ (\v => trans (countDedup v (eval db q))
                       (trans (cong atMostOne (permCount v (sound db r))) (sym (countDedup v (eval db q')))))
sound db (UnderFlatMapL {f} r)    = permLateralLeft db f (sound db r)
sound db (UnderFlatMapR {l} h)    = permLateralRight db (eval db l) (\x => sound db (h x))
sound db (UnderExistsL r)         = permFilter _ (sound db r)
sound db (UnderExistsR {l} h)     = permOfEq (filterExt (\x => holdsRowBag (sound db (h x))) (eval db l))
sound db (UnderNotExistsL r)      = permFilter _ (sound db r)
sound db (UnderNotExistsR {l} h)  = permOfEq (filterExt (\x => cong not (holdsRowBag (sound db (h x)))) (eval db l))
sound db (UnderLetBound {y} r)       = evalBag _ _ (bindPerm (sound db r)) y
sound db (UnderLetBody {b} r)        = sound (ECons (eval db b) db) r
sound db (UnderGroup @{eq} {key} r)  = groupsBag key (sound db r)
sound db (UnderGlobal r)             = permOfEq (cong (\n => [n]) (countBag (sound db r)))

||| The milestone: a derivation preserves the multiplicity of every row at every database, so for arbitrary finite
||| inputs.
export
0 multiplicities : DecEq a => {q, q' : Q env a} -> Rewrite q q' -> (db : Env env) -> (x : a)
                -> count x (eval db q) = count x (eval db q')
multiplicities r db x = permCount x (sound db r)

--------------------------------------------------------------------------------------------------------------------
-- Wrong constructions: each is rejected by the checker (a `failing` block, with the error it must fail with) or proved
-- uninhabited (soundness at one database, then a row whose count differs). The schema: two relations of booleans.

Two : List Type
Two = [Bool, Bool]

||| The first relation holds True, the second False.
db1 : Env Two
db1 = ECons [True] (ECons [False] ENil)

-- Wrong output of the same heading: selection elimination paired with another relation's bag.
failing "Mismatch between: There Here and Here"
  wrongOutput : Rewrite {env = Two} (Select PTrue (Base Here)) (Base (There Here))
  wrongOutput = SelectTrue

-- Wrong heading: a rewrite between queries of two row types is not a type.
failing "Mismatch between: Nat and Bool"
  wrongHeading : Type
  wrongHeading = Rewrite {env = Two} (Select PTrue (Base Here)) (Project (const Z) (Base Here))

-- Wrong input: a rule applied at a redex it does not match.
failing "Mismatch between: PTrue and PFalse"
  wrongInput : Rewrite {env = Two} (Select PFalse (Base Here)) (Base Here)
  wrongInput = SelectTrue

-- Wrong environment: a rewrite relates queries over one schema; a query over another is not its argument.
failing "Mismatch between: [Bool] and []"
  wrongEnvironment : Type
  wrongEnvironment = Rewrite {env = Two} (Select PTrue (Base Here)) (Base {env = [Bool]} Here)

||| No derivation of any shape (congruence and transitivity included) relates σ_true R1 to R2: at `db1` R1 holds True
||| once and R2 never.
export
0 noWrongOutput : Not (Rewrite {env = Two} (Select PTrue (Base Here)) (Base (There Here)))
noWrongOutput r = case the (1 = 0) (multiplicities r db1 True) of Refl impossible

||| Nor σ_false R1 to R1: emptying is not the identity.
export
0 noWrongInput : Not (Rewrite {env = Two} (Select PFalse (Base Here)) (Base Here))
noWrongInput r = case the (0 = 1) (multiplicities r db1 True) of Refl impossible

||| Nor a union-all to its set union: a duplicate counts (a bag rewrite is no set rewrite in reverse).
export
0 noSetCollapse : Not (Rewrite {env = Two} (UnionAll (Base Here) (Base Here)) (Base Here))
noSetCollapse r = case the (2 = 1) (multiplicities r db1 True) of Refl impossible

--------------------------------------------------------------------------------------------------------------------
-- Beyond the milestone: existence by support, one aggregate, and where bags stop

||| The rows of `a` whose pair with some row of `b` satisfies `p` (EXISTS).
public export
semijoin : (p : a -> b -> Bool) -> List a -> List b -> List a
semijoin p xs ys = filter (\x => any (p x) ys) xs

||| The rows of `a` whose pair with no row of `b` satisfies `p` (NOT EXISTS).
public export
antijoin : (p : a -> b -> Bool) -> List a -> List b -> List a
antijoin p xs ys = filter (\x => not (any (p x) ys)) xs

||| Two right sides of one support: each row of either is a row of the other.
public export
SameSupport : {b : Type} -> List b -> List b -> Type
SameSupport ys zs = ((y : b) -> Elem y ys -> Elem y zs, (z : b) -> Elem z zs -> Elem z ys)

0 anyElem : (f : b -> Bool) -> (ys : List b) -> any f ys = True -> (y ** (Elem y ys, f y = True))
anyElem f [] prf = absurd prf
anyElem f (y :: ys) prf with (f y) proof fy
  anyElem f (y :: ys) prf | True  = (y ** (Here, fy))
  anyElem f (y :: ys) prf | False = case anyElem f ys prf of
    (w ** (el, fw)) => (w ** (There el, fw))

0 elemAny : (f : b -> Bool) -> Elem y ys -> f y = True -> any f ys = True
elemAny f {ys = y :: _} Here fy = rewrite fy in Refl
elemAny f {ys = z :: _} (There el) fy with (f z)
  elemAny f (There el) fy | True  = Refl
  elemAny f (There el) fy | False = elemAny f el fy

0 anySupport : (f : b -> Bool) -> SameSupport ys zs -> any f ys = any f zs
anySupport f (to, from) with (any f ys) proof py
  anySupport f (to, from) | True = case anyElem f ys py of
    (y ** (el, fy)) => sym (elemAny f (to y el) fy)
  anySupport f (to, from) | False with (any f zs) proof pz
    anySupport f (to, from) | False | False = Refl
    anySupport f (to, from) | False | True = case anyElem f zs pz of
      (z ** (el, fz)) => absurd (trans (sym py) (elemAny f (from z el) fz))

||| A semijoin reads only its right side's support: duplicates there, or any other right side of the same support,
||| keep every left row's multiplicity. (So a set rewrite of a semijoin's right side is sound; one of its left side is
||| not, `noSetCollapse`.)
export
0 semijoinSupport : (p : a -> b -> Bool) -> (xs : List a) -> SameSupport ys zs
                 -> semijoin p xs ys = semijoin p xs zs
semijoinSupport p xs s = filterExt (\x => anySupport (p x) s) xs

export
0 antijoinSupport : (p : a -> b -> Bool) -> (xs : List a) -> SameSupport ys zs
                 -> antijoin p xs ys = antijoin p xs zs
antijoinSupport p xs s = filterExt (\x => cong not (anySupport (p x) s)) xs

||| A semijoin keeps a left row's whole multiplicity where some right row matches it and drops it otherwise: it never
||| repeats a row (unlike a join, which repeats it once per match).
export
0 semijoinCount : DecEq a => (p : a -> b -> Bool) -> (x : a) -> (xs : List a) -> (ys : List b)
               -> count x (semijoin p xs ys) = keepCount (any (p x) ys) (count x xs)
semijoinCount p x xs ys = countFilter _ x xs

||| count(*) over a union-all is the sum of the arms' counts, and a bag's count is its own (`Perm` keeps length).
export
0 countUnion : (xs, ys : List a) -> length (xs ++ ys) = length xs + length ys
countUnion []        ys = Refl
countUnion (x :: xs) ys = cong S (countUnion xs ys)



||| One order-sensitive rule, a sequence equality (not a bag one): a limit of a limit is the smaller limit.
export
0 limitOfLimit : (k, j : Nat) -> (xs : List a) -> take k (take j xs) = take (minimum k j) xs
limitOfLimit Z     j     xs        = Refl
limitOfLimit (S k) Z     xs        = Refl
limitOfLimit (S k) (S j) []        = Refl
limitOfLimit (S k) (S j) (x :: xs) = cong (x ::) (limitOfLimit k j xs)

||| Where bags stop: LIMIT is not a congruence of bag equality. Two orders of one bag keep different first rows, so a
||| bag rewrite under an order and limit is unsound unless no two distinct rows tie on the order (two equal rows may
||| tie: they are interchangeable).
export
0 limitBreaksBags : Not ((xs, ys : List Bool) -> Perm xs ys -> Perm (take 1 xs) (take 1 ys))
limitBreaksBags f = case the (1 = 0) (permCount True (f [True, False] [False, True] (PSwap True False []))) of Refl impossible

--------------------------------------------------------------------------------------------------------------------
-- Self-join collapse by key (RW-6-8): the theorem behind Opt.Rules.Region.selfJoinCollapse, and why it needs the key

||| No two rows of a bag share a key: the key is unique (what `AxUniqueKey` makes PostgreSQL enforce of a base table).
public export
data NoDup : List k -> Type where
  NoDupNil  : NoDup []
  NoDupCons : Not (Elem x xs) -> NoDup xs -> NoDup (x :: xs)

||| A database whose relation `i` holds no two rows of one key.
public export
KeyHolds : (key : a -> k) -> Elem a env -> Env env -> Type
KeyHolds key i db = NoDup (map key (lookupEnv i db))

||| Each row paired with itself.
public export
twice : a -> (a, a)
twice x = (x, x)

||| The rows of a bag of unique keys that share a key with an element of it: that element alone.
0 keyMatches : DecEq k => (key : a -> k) -> (zs : List a) -> NoDup (map key zs) -> Elem x zs
            -> filter (\y => decided (decEq (key x) (key y))) zs = [x]
keyMatches key (x :: zs) (NoDupCons out nd) Here with (decEq (key x) (key x))
  keyMatches key (x :: zs) (NoDupCons out nd) Here | Yes _ = cong (x ::) (none zs out)
    where
      none : (ws : List a) -> Not (Elem (key x) (map key ws)) -> filter (\y => decided (decEq (key x) (key y))) ws = []
      none [] _ = Refl
      none (w :: ws) notIn with (decEq (key x) (key w))
        none (w :: ws) notIn | Yes eq = absurd (notIn (rewrite eq in Here))
        none (w :: ws) notIn | No _   = none ws (\e => notIn (There e))
  keyMatches key (x :: zs) (NoDupCons out nd) Here | No ne = absurd (ne Refl)
keyMatches key (z :: zs) (NoDupCons out nd) (There e) with (decEq (key x) (key z))
  keyMatches key (z :: zs) (NoDupCons out nd) (There e) | Yes eq = absurd (out (rewrite sym eq in Data.List.Elem.elemMap key e))
  keyMatches key (z :: zs) (NoDupCons out nd) (There e) | No _   = keyMatches key zs nd e

0 eqOnBlock : DecEq k => (key : a -> k) -> (x : a) -> (ys : List a)
           -> filter (holds (PEqOn key)) (map (\y => (x, y)) ys)
            = map (\y => (x, y)) (filter (\y => decided (decEq (key x) (key y))) ys)
eqOnBlock key x [] = Refl
eqOnBlock key x (y :: ys) with (decEq (key x) (key y))
  eqOnBlock key x (y :: ys) | Yes _ = cong ((x, y) ::) (eqOnBlock key x ys)
  eqOnBlock key x (y :: ys) | No _  = eqOnBlock key x ys

||| Every row of `xs` is a row of `zs`.
public export
data Within : List a -> List a -> Type where
  WithinNil  : Within [] zs
  WithinCons : Elem x zs -> Within xs zs -> Within (x :: xs) zs

0 withinSelf : (zs : List a) -> Within zs zs
withinSelf zs = go zs (\e => e)
  where
    go : (xs : List a) -> ({0 y : a} -> Elem y xs -> Elem y zs) -> Within xs zs
    go []        _   = WithinNil
    go (x :: xs) sub = WithinCons (sub Here) (go xs (\e => sub (There e)))

0 pairsByKey : DecEq k => (key : a -> k) -> (xs, zs : List a) -> NoDup (map key zs) -> Within xs zs
            -> filter (holds (PEqOn key)) (pairs xs zs) = map BagTheory.twice xs
pairsByKey key [] zs nd WithinNil = Refl
pairsByKey key (x :: xs) zs nd (WithinCons e w) =
  rewrite filterApp (holds (PEqOn key)) (map (\y => (x, y)) zs) (pairs xs zs) in
  rewrite eqOnBlock key x zs in
  rewrite keyMatches key zs nd e in cong ((x, x) ::) (pairsByKey key xs zs nd w)

||| Self-join collapse by key: a relation joined with itself on a key it holds unique is the relation, each row paired
||| with itself, as a sequence (so as a bag): no row is repeated.
export
0 selfJoinByKey : DecEq k => (key : a -> k) -> (i : Elem a env) -> (db : Env env) -> KeyHolds key i db
               -> eval db (Select (PEqOn key) (Product (Base i) (Base i))) = eval db (Project BagTheory.twice (Base i))
selfJoinByKey key i db nd =
  pairsByKey key (lookupEnv i db) (lookupEnv i db) nd (withinSelf (lookupEnv i db))

||| Without the key it is false: a relation holding True twice, joined with itself on the whole row, holds (True, True)
||| four times, where the collapse holds it twice (a row repeated m times is m * m bindings).
export
0 selfJoinNeedsKey : Not ((db : Env [Bool]) -> eval db (Select (PEqOn (\b => b)) (Product (Base Here) (Base Here)))
                                            = eval db (Project BagTheory.twice (Base Here)))
selfJoinNeedsKey f = case cong length (f (ECons [True, True] ENil)) of Refl impossible

--------------------------------------------------------------------------------------------------------------------
-- Aggregation keyed by a unique key (the theorem behind Opt.Rules.Region.keyedAggregation)

0 countNotElem : DecEq k => (y : k) -> (ys : List k) -> Not (Elem y ys) -> BagTheory.count y ys = 0
countNotElem y []        _   = Refl
countNotElem y (z :: zs) out with (decEq y z)
  countNotElem y (y :: zs) out | Yes Refl = absurd (out Here)
  countNotElem y (z :: zs) out | No _     = countNotElem y zs (\e => out (There e))

0 dedupNoDup : DecEq k => (ys : List k) -> NoDup ys -> dedup ys = ys
dedupNoDup []        NoDupNil            = Refl
dedupNoDup (y :: ys) (NoDupCons out nd)  = rewrite countNotElem y ys out in cong (y ::) (dedupNoDup ys nd)

0 countNoDupElem : DecEq k => (zs : List k) -> NoDup zs -> Elem v zs -> BagTheory.count v zs = 1
countNoDupElem (v :: zs) (NoDupCons out nd) Here =
  rewrite bumpYes (decEq v v) (count v zs) in cong S (countNotElem v zs out)
countNoDupElem (z :: zs) (NoDupCons out nd) (There e) with (decEq v z)
  countNoDupElem (z :: zs) (NoDupCons out nd) (There e) | Yes eq   = absurd (out (rewrite sym eq in e))
  countNoDupElem (z :: zs) (NoDupCons out nd) (There e) | No _     = countNoDupElem zs nd e

0 mapOnElems : (xs : List a) -> ((x : a) -> Elem x xs -> f x = g x) -> map f xs = map g xs
mapOnElems []        _ = Refl
mapOnElems (x :: xs) h = rewrite h x Here in cong (g x ::) (mapOnElems xs (\y, e => h y (There e)))

0 mapCompose : (f : b -> c) -> (g : a -> b) -> (xs : List a) -> map f (map g xs) = map (\x => f (g x)) xs
mapCompose f g []        = Refl
mapCompose f g (x :: xs) = cong (f (g x) ::) (mapCompose f g xs)

||| An aggregation grouped by a key the input holds unique is one row per input row, counting 1: the IR's
||| KeyedAggregation, which then reads each aggregate at its one row.
export
0 groupByKey : DecEq k => (key : a -> k) -> (db : Env env) -> (q : Q env a) -> NoDup (map key (eval db q))
            -> eval db (GroupCount key q) = eval db (Project (\x => (key x, the Nat 1)) q)
groupByKey key db q nd =
  rewrite dedupNoDup (map key (eval db q)) nd in
  trans (mapCompose (\k => (k, count k (map key (eval db q)))) key (eval db q))
        (mapOnElems (eval db q) (\x, e => cong (\n => (key x, n)) (countNoDupElem (map key (eval db q)) nd (Data.List.Elem.elemMap key e))))

||| Without the key it is false: True twice grouped by itself is one group of 2, where one row per input row is two
||| rows of 1.
export
0 groupByNeedsKey : Not ((db : Env [Bool]) -> eval db (GroupCount (\b => b) (Base Here))
                                            = eval db (Project (\x => (x, the Nat 1)) (Base Here)))
groupByNeedsKey f = case cong length (f (ECons [True, True] ENil)) of Refl impossible
