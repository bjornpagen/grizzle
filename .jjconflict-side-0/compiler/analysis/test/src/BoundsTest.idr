||| Lane BOUNDS: Analysis.Bounds' certified region sizes against exhaustive small databases (exhaustive finite search).
|||
||| Every region of up to three binary atoms over the variables x, y, z (each slot's variable a restricted growth
||| string, so no two queries differ by a renaming), each atom a keyed table (by both columns, by its first or by its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| second) or a rows parameter (a bag), and every database over the domain {0, 1} that satisfies the keys (bags of at
||| most two rows): the region's bag count never exceeds `evalBound` of its size whenever that size is `Proved`. Then
=======
||| second) or a rows parameter (a set, by construction), and every database over the domain {0, 1} that satisfies the
||| keys and holds each parameter as a set: the region's bag count never exceeds `evalBound` of its size whenever that size is `Proved`. Then
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| second) or a rows parameter (a set, by construction), and every database over the domain {0, 1} that satisfies the
||| keys and holds each parameter as a set: the region's bag count never exceeds `evalBound` of its size whenever that size is `Proved`. Then
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| second) or a rows parameter (a set, by construction), and every database over the domain {0, 1} that satisfies the
||| keys and holds each parameter as a set: the region's bag count never exceeds `evalBound` of its size whenever that size is `Proved`. Then
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| second) or a rows parameter (a set, by construction), and every database over the domain {0, 1} that satisfies the
||| keys and holds each parameter as a set: the region's bag count never exceeds `evalBound` of its size whenever that size is `Proved`. Then
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| VALUES lists (three literal rows, one repeated), self-joins, constants, the AGM worst case of the triangle (tight),
||| and the arms: a VALUES list proved by its count, a call proved only when its row bound is checked, a let of unknown
||| size estimated.
module BoundsTest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.UserName.Literal
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.UserName.Literal
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.UserName.Literal
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.UserName.Literal
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Data.Nat
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Roster
import Data.Vect
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Roster
import Data.Vect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Roster
import Data.Vect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Roster
import Data.Vect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Tuple
import Grizzle.Logical.Build
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Queries

data Kind = KeyBoth | Key0 | Key1 | Param | Lit

Eq Kind where
  KeyBoth == KeyBoth = True
  Key0 == Key0 = True
  Key1 == Key1 = True
  Param == Param = True
  Lit == Lit = True
  _ == _ = False

Show Kind where
  show KeyBoth = "key(a,b)"
  show Key0 = "key(a)"
  show Key1 = "key(b)"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  show Param = "bag"
=======
  show Param = "set"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  show Param = "set"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  show Param = "set"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  show Param = "set"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  show Lit = "values"

||| An atom: its kind and the relation it reads (two table atoms of one relation are a self-join; a parameter atom's
||| relation names the parameter).
record QAtom where
  constructor MkQAtom
  kind : Kind
  relName : String

||| A query: atoms, each slot's variable (atom i's columns are slots 2i and 2i+1), and the variables a constant fixes.
record Query where
  constructor MkQuery
  atoms : List QAtom
  slots : List Nat
  consts : List Nat

Show Query where
  show q = show (map (\a => show a.kind ++ " " ++ a.relName) q.atoms) ++ " vars " ++ show q.slots
           ++ (if isNil q.consts then "" else " const " ++ show q.consts)

schema : SchemaName
schema = MkSchemaName "t"

||| Every atom's heading: two int8 attributes a and b (a heading's attributes ascend by name).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
H : Heading
H = MkHeading (MkQualName schema "r") [MkAttribute "a" TyInt8, MkAttribute "b" TyInt8] Refl
=======
H : Heading EmptyRoster
H = MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyInt8] Refl
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
H : Heading EmptyRoster
H = MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyInt8] Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
H : Heading EmptyRoster
H = MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyInt8] Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
H : Heading EmptyRoster
H = MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyInt8] Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

litRow : Integer -> Integer -> LitRow (attributes H)
litRow x y = LitCons (LitInteger x) (LitCons (LitInteger y) LitNil)

atomOfQ : QAtom -> Atom [] [] H
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomOfQ (MkQAtom KeyBoth r) = AtomRel (MkRelRef (MkQualName schema r) H (MkNonEmpty (MkNonEmpty 0 [1]) []))
atomOfQ (MkQAtom Key0 r) = AtomRel (MkRelRef (MkQualName schema r) H (MkNonEmpty (MkNonEmpty 0 []) []))
atomOfQ (MkQAtom Key1 r) = AtomRel (MkRelRef (MkQualName schema r) H (MkNonEmpty (MkNonEmpty 1 []) []))
atomOfQ (MkQAtom Param r) = AtomRows r H
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
atomOfQ (MkQAtom KeyBoth r) = AtomRel (MkRelRef (MkQualName schema r) H (MkNonEmpty (MkNonEmpty 0 [1]) []) [])
atomOfQ (MkQAtom Key0 r) = AtomRel (MkRelRef (MkQualName schema r) H (MkNonEmpty (MkNonEmpty 0 []) []) [])
atomOfQ (MkQAtom Key1 r) = AtomRel (MkRelRef (MkQualName schema r) H (MkNonEmpty (MkNonEmpty 1 []) []) [])
atomOfQ (MkQAtom Param r) = AtomRows (RowsOfParam r) H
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
atomOfQ (MkQAtom Lit _) = AtomValues H [litRow 0 0, litRow 0 0, litRow 1 0]

numbered : List a -> List (Nat, a)
numbered = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go i (x :: xs) = (i, x) :: go (S i) xs

firstSlot : Nat -> List Nat -> Lookup Nat
firstSlot v vs = mapLookup (\(i, _) => i) (findFirst (\(_, w) => w == v) (numbered vs))

eqOf : Expr ctx TyInt8 -> Expr ctx TyInt8 -> Lookup (Expr ctx TyBool)
eqOf a b = case applyFn (FnCompare CmpEq TyInt8) [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b] of
  Found x => case asTyped TyBool x of
    IsTyped e => Found e
    NotTyped _ => Missing
  Missing => Missing

colA : RowIx ctx H -> Expr ctx TyInt8
colA r = ECol r (MkColIx 0 TyInt8 Refl)

colB : RowIx ctx H -> Expr ctx TyInt8
colB r = ECol r (MkColIx 1 TyInt8 Refl)

-- Atom i of n is context row n - 1 - i.
rows1 : Nat -> Lookup (RowIx [H] H)
rows1 0 = Found (MkRowIx 0 Refl)
rows1 _ = Missing

rows2 : Nat -> Lookup (RowIx [H, H] H)
rows2 0 = Found (MkRowIx 1 Refl)
rows2 1 = Found (MkRowIx 0 Refl)
rows2 _ = Missing

rows3 : Nat -> Lookup (RowIx [H, H, H] H)
rows3 0 = Found (MkRowIx 2 Refl)
rows3 1 = Found (MkRowIx 1 Refl)
rows3 2 = Found (MkRowIx 0 Refl)
rows3 _ = Missing

slotExpr : (Nat -> Lookup (RowIx ctx H)) -> Nat -> Lookup (Expr ctx TyInt8)
slotExpr rows s = mapLookup (\r => if modNatNZ s 2 ItIsSucc == 0 then colA r else colB r) (rows (divNatNZ s 2 ItIsSucc))

all' : List (Lookup a) -> Lookup (List a)
all' [] = Found []
all' (Found x :: xs) = mapLookup (x ::) (all' xs)
all' (Missing :: _) = Missing

||| The region as Logical.Rel builds it: each slot equated with its variable's first slot, a constant variable's first
||| slot with 0, the head atom 0's two columns, a bag.
joinOf : (Nat -> Lookup (RowIx ctx H)) -> Atoms [] [] ctx -> Query -> Lookup (Rel [] [] H)
joinOf rows atoms q =
  let eqs = concatMap (\(s, v) => case firstSlot v q.slots of
                                     Found f => if f == s then [] else [both (slotExpr rows f) (slotExpr rows s)]
                                     Missing => []) (numbered q.slots)
      cs = concatMap (\v => case firstSlot v q.slots of
                               Found f => [both (slotExpr rows f) (Found (ELit TyInt8 (LitInteger 0)))]
                               Missing => []) q.consts
   in case (all' (eqs ++ cs), rows 0) of
        (Found sel, Found r0) => Found (mkJoin H atoms sel (ProjCons (colA r0) (ProjCons (colB r0) ProjNil)) BagHead)
        _ => Missing
  where
    both : Lookup (Expr ctx TyInt8) -> Lookup (Expr ctx TyInt8) -> Lookup (Expr ctx TyBool)
    both (Found x) (Found y) = eqOf x y
    both _ _ = Missing

relOfQuery : Query -> Lookup (Rel [] [] H)
relOfQuery q = case q.atoms of
  [a] => joinOf rows1 (AtomsSnoc AtomsNil (atomOfQ a)) q
  [a, b] => joinOf rows2 (AtomsSnoc (AtomsSnoc AtomsNil (atomOfQ a)) (atomOfQ b)) q
  [a, b, c] => joinOf rows3 (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (atomOfQ a)) (atomOfQ b)) (atomOfQ c)) q
  _ => Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Databases

Tuple : Type
Tuple = (Nat, Nat)

allTuples : List Tuple
allTuples = [(0, 0), (0, 1), (1, 0), (1, 1)]

subsets : List a -> List (List a)
subsets [] = [[]]
subsets (x :: xs) = let r = subsets xs in r ++ map (x ::) r

unique : (Tuple -> Nat) -> List Tuple -> Bool
unique f ts = let ks = map f ts in length (nub ks) == length ks

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The relations a kind admits: every subset of the domain's tuples its key allows; a bag's multisets of at most two.
=======
||| The relations a kind admits: every subset of the domain's tuples its key allows (a rows parameter's: every subset).
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| The relations a kind admits: every subset of the domain's tuples its key allows (a rows parameter's: every subset).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| The relations a kind admits: every subset of the domain's tuples its key allows (a rows parameter's: every subset).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| The relations a kind admits: every subset of the domain's tuples its key allows (a rows parameter's: every subset).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationsOf : Kind -> List (List Tuple)
relationsOf KeyBoth = subsets allTuples
relationsOf Key0 = filter (unique fst) (subsets allTuples)
relationsOf Key1 = filter (unique snd) (subsets allTuples)
relationsOf Lit = [[(0, 0), (0, 0), (1, 0)]]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
relationsOf Param = [[]] ++ map (\t => [t]) allTuples
                    ++ concatMap (\(i, t) => map (\u => [t, u]) (drop i allTuples)) (numbered allTuples)
=======
relationsOf Param = subsets allTuples
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
relationsOf Param = subsets allTuples
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
relationsOf Param = subsets allTuples
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
relationsOf Param = subsets allTuples
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


||| Every database for a query's atoms: one relation per distinct relation name (a self-join reads one relation).
databases : List QAtom -> List (List (String, List Tuple))
databases atoms = go (nubBy (\a, b => a.relName == b.relName) atoms)
  where
    go : List QAtom -> List (List (String, List Tuple))
    go [] = [[]]
    go (a :: rest) = [ (a.relName, r) :: db | r <- relationsOf a.kind, db <- go rest ]

relOf : List (String, List Tuple) -> String -> List Tuple
relOf db n = case lookupAssoc n db of
  Found r => r
  Missing => []

valueAt : List Tuple -> Nat -> Nat
valueAt row s = case indexList (divNatNZ s 2 ItIsSucc) row of
  Found (a, b) => if modNatNZ s 2 ItIsSucc == 0 then a else b
  Missing => 0

||| The bag count: every choice of one row per atom whose slots agree per variable and whose constant variables are 0.
count : Query -> List (String, List Tuple) -> Nat
count q db = go [] (map (\a => relOf db a.relName) q.atoms)
  where
    consistent : List Tuple -> Bool
    consistent row =
      let n = 2 * length row
          known = filter (\(s, _) => s < n) (numbered q.slots)
       in all (\(s, v) => case firstSlot v q.slots of
                            Found f => valueAt row f == valueAt row s
                            Missing => True) known
          && all (\v => case firstSlot v q.slots of
                          Found f => if f < n then valueAt row f == 0 else True
                          Missing => True) q.consts

    go : List Tuple -> List (List Tuple) -> Nat
    go row [] = 1
    go row (r :: rs) = foldl (\acc, t => let row' = row ++ [t] in
                                          if consistent row' then acc + go row' rs else acc) 0 r

-- ---------------------------------------------------------------------------------------------------------------
-- Checking

-- No call declares a row bound, and every relation the family reads is a base relation.
noCalls : SizeEnv
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
noCalls = MkSizeEnv (\_, _ => NoRowBound) (\_ => BaseRows)
=======
noCalls = MkSizeEnv (\_ => NoRowBound) (\_ => BaseRows)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
noCalls = MkSizeEnv (\_ => NoRowBound) (\_ => BaseRows)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
noCalls = MkSizeEnv (\_ => NoRowBound) (\_ => BaseRows)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
noCalls = MkSizeEnv (\_ => NoRowBound) (\_ => BaseRows)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The query's size, end to end: Logical.Rel's term, Closure's closureAt at the root, Bounds' certified size.
sizeOfQuery : SizeEnv -> Query -> Lookup Size
sizeOfQuery calls q = mapLookup (relSize calls NoBindings) (relOfQuery q)

record Tally where
  constructor MkTally
  queries : Nat
  proved : Nat
  estimated : Nat
  databases : Nat
  tight : Nat
  violations : List String

emptyTally : Tally
emptyTally = MkTally 0 0 0 0 0 []

tableRows : List QAtom -> List (String, List Tuple) -> Nat
tableRows atoms db = foldl max 0 (map (\a => case a.kind of
                                                Param => 0
                                                Lit => 0
                                                _ => length (relOf db a.relName)) atoms)

checkQuery : Tally -> Query -> Tally
checkQuery t q = case sizeOfQuery noCalls q of
  Missing => { queries $= S, violations $= (("query not built: " ++ show q) ::) } t
  Found (Estimated _ _) => { queries $= S, estimated $= S } t
  Found (Unknown _) => { queries $= S, violations $= (("unknown size: " ++ show q) ::) } t
  Found (Proved c) =>
    let b = certifiedValue c
        dbs = databases q.atoms
        tallyOne : Tally -> List (String, List Tuple) -> Tally
        tallyOne acc db =
          let actual = count q db
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
              limit = evalBound b (tableRows q.atoms db) (\p => length (relOf db p))
=======
              limit = evalBound b (tableRows q.atoms db) (\p => case p of { RowsOfParam n => length (relOf db n); RowsOfParent => 0; RowsAdded _ => 0 })
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
              limit = evalBound b (tableRows q.atoms db) (\p => case p of { RowsOfParam n => length (relOf db n); RowsOfParent => 0; RowsAdded _ => 0 })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              limit = evalBound b (tableRows q.atoms db) (\p => case p of { RowsOfParam n => length (relOf db n); RowsOfParent => 0; RowsAdded _ => 0 })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              limit = evalBound b (tableRows q.atoms db) (\p => case p of { RowsOfParam n => length (relOf db n); RowsOfParent => 0; RowsAdded _ => 0 })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           in if actual > limit
                then { violations $= (("under-bound " ++ show actual ++ " > " ++ show limit ++ " on " ++ show q
                                       ++ " db " ++ show db) ::) } acc
                else if actual == limit && actual > 1 then { tight $= S } acc else acc
     in foldl tallyOne ({ queries $= S, proved $= S, databases $= (+ length dbs) } t) dbs

-- Restricted growth strings of length n over at most k values: each new value one past the largest so far.
growth : Nat -> Nat -> List (List Nat)
growth n k = map reverse (go n [] 0)
  where
    go : Nat -> List Nat -> Nat -> List (List Nat)
    go Z acc _ = [acc]
    go (S m) acc next = concatMap (\v => go m (v :: acc) (if v == next then S next else next))
                                  (filter (\v => v < k) [0 .. next])

kinds : Nat -> List Kind -> List (List Kind)
kinds Z _ = [[]]
kinds (S n) ks = [ k :: rest | k <- ks, rest <- kinds n ks ]

||| Queries of `n` atoms over distinct relations (r0, r1, r2; a parameter atom reads p0, p1, p2).
family : Nat -> List Kind -> List Query
family n ks =
  [ MkQuery (map (\(i, k) => MkQAtom k (nameOf k i)) (numbered kk)) vs []
  | kk <- kinds n ks, vs <- growth (2 * n) 3 ]
  where
    nameOf : Kind -> Nat -> String
    nameOf Param i = "p" ++ show i
    nameOf Lit i = "v" ++ show i
    nameOf _ i = "r" ++ show i

||| Self-joins: two or three occurrences of one keyed relation.
selfJoins : List Query
selfJoins =
  [ MkQuery (replicate n (MkQAtom k "r")) vs [] | n <- [2, 3], k <- [KeyBoth, Key0, Key1], vs <- growth (2 * n) 3 ]

||| Constants: a variable of a one- or two-atom query fixed to 0.
withConstants : List Query
withConstants =
  [ { consts := [c] } q | q <- family 1 [KeyBoth, Key0, Param] ++ family 2 [KeyBoth, Key0, Key1, Param]
                        , c <- nub q.slots ]

-- ---------------------------------------------------------------------------------------------------------------
-- The arms that must not be proved, and the tight triangle

namedCalls : SizeEnv
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
namedCalls = MkSizeEnv (\fn, _ => if fn == "checked" then Checked 2 else if fn == "declared" then Declared 2 else NoRowBound)
=======
namedCalls = MkSizeEnv (\fn => if fn == "declared" then Declared 2 else NoRowBound)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
namedCalls = MkSizeEnv (\fn => if fn == "declared" then Declared 2 else NoRowBound)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
namedCalls = MkSizeEnv (\fn => if fn == "declared" then Declared 2 else NoRowBound)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
namedCalls = MkSizeEnv (\fn => if fn == "declared" then Declared 2 else NoRowBound)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                       (\_ => BaseRows)

||| A one-atom region over the atom, its head the atom's two columns.
single : Atom renv [] H -> Rel renv [] H
single a = let r = MkRowIx 0 Refl in mkJoin H (AtomsSnoc AtomsNil a) [] (ProjCons (colA r) (ProjCons (colB r) ProjNil)) BagHead

expectEstimated : String -> Size -> List String
expectEstimated _ (Estimated _ _) = []
expectEstimated what _ = [what ++ ": proved or unknown where only an estimate holds"]

expectProvedConstant : String -> Size -> Nat -> List String
expectProvedConstant what (Proved c) n = case constantCap (certifiedValue c) of
  Found k => if k == n then [] else [what ++ ": proved " ++ show k ++ ", expected " ++ show n]
  Missing => [what ++ ": proved bound is not constant"]
expectProvedConstant what _ _ = [what ++ ": not proved"]

arms : List String
arms =
  -- three literal rows: proved by their count (ranked as a table they claimed 1 row over empty tables, N = 1)
  expectProvedConstant "VALUES of three rows" (relSize noCalls NoBindings (single (AtomValues H [litRow 0 0, litRow 0 0, litRow 1 0]))) 3
  ++ expectEstimated "call with a declared row bound" (relSize namedCalls NoBindings (single (AtomCall "declared" H NamedNil)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ++ expectProvedConstant "call with a checked row bound" (relSize namedCalls NoBindings (single (AtomCall "checked" H NamedNil))) 2
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ expectEstimated "call with no row bound" (relSize namedCalls NoBindings (single (AtomCall "none" H NamedNil)))
  ++ expectEstimated "let of unknown size"
       (relSize noCalls (Binds (Unknown NotComputed) NoBindings) (single (AtomLet H (MkLetIx 0 Refl))))
  ++ expectProvedConstant "let of a proved size" (relSize noCalls (Binds (literalRows 5) NoBindings) (single (AtomLet H (MkLetIx 0 Refl)))) 5

||| The triangle R(x,y), S(y,z), T(z,x), each keyed by both columns: AGM N^(3/2), reached by the full relations.
triangle : List String
triangle =
  let q = MkQuery [MkQAtom KeyBoth "r0", MkQAtom KeyBoth "r1", MkQAtom KeyBoth "r2"] [0, 1, 1, 2, 2, 0] []
   in case sizeOfQuery noCalls q of
        Found (Proved c) =>
          let b = certifiedValue c in
          if b.tables.num * 2 == 3 * b.tables.den && b.factor == 1 && isNil b.arrays
            then let full = [("r0", allTuples), ("r1", allTuples), ("r2", allTuples)]
                  in if count q full == 8 && evalBound b 4 (const 0) == 8 then []
                       else ["triangle: count " ++ show (count q full) ++ " vs bound " ++ show (evalBound b 4 (const 0))]
            else ["triangle: bound is not N^(3/2)"]
        _ => ["triangle: not proved"]

||| A planner's key edge: a table keyed by its first column is at most one row per value of that column; one keyed by
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| both columns is not; a bag never is.
keyEdges : List String
keyEdges = check "key(a) given a" (MkQAtom Key0 "r0") True
           ++ check "key(a,b) given a" (MkQAtom KeyBoth "r0") False
           ++ check "bag given a" (MkQAtom Param "p0") False
  where
    isOne : OneRowDecision q at atoms -> Bool
    isOne (IsOneRowPer _) = True
    isOne (NotOneRowPer _) = False

    check : String -> QAtom -> Bool -> List String
    check what a expected = case single (atomOfQ a) of
      Join _ as sel p sb m => case closureAt H as sel p sb m (AtRoot {q = whole (Join H as sel p sb m)}) of
        Done (Consistent f) => case atomsOf f of
          [x] => case columnClasses f x of
            (c :: _) => if isOne (oneRowPer (MkAtomSizes (const (Unknown NotComputed)) noCalls.callRows noCalls.relationRows) f [x] (classesOf [c])) == expected
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| both columns is not; a rows parameter (a set, keyed by its whole heading) is one row per value of both columns,
||| never of one; a VALUES list (which may repeat) never is.
keyEdges : List String
keyEdges = check "key(a) given a" (MkQAtom Key0 "r0") 1 True
           ++ check "key(a,b) given a" (MkQAtom KeyBoth "r0") 1 False
           ++ check "rows parameter given a" (MkQAtom Param "p0") 1 False
           ++ check "rows parameter given a and b" (MkQAtom Param "p0") 2 True
           ++ check "VALUES given a and b" (MkQAtom Lit "v0") 2 False
  where
    isOne : OneRowDecision q at atoms given -> Bool
    isOne (IsOneRowPer _) = True
    isOne (NotOneRowPer _) = False

    check : String -> QAtom -> Nat -> Bool -> List String
    check what a given expected = case single (atomOfQ a) of
      Join _ as sel p sb m => case closureAt H as sel p sb m (AtRoot {q = whole (Join H as sel p sb m)}) of
        Done (Consistent f) => case atomsOf f of
          [x] => case columnClasses f x of
            cs@(_ :: _) => if isOne (oneRowPer (MkAtomSizes (const (Unknown NotComputed)) noCalls.callRows noCalls.relationRows) f [x] (classesOf (take given cs))) == expected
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
                          then [] else [what ++ ": expected " ++ show expected]
            [] => [what ++ ": no class"]
          _ => [what ++ ": not one atom"]
        _ => [what ++ ": region not closed"]
      _ => [what ++ ": not a join"]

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
||| A rows parameter is a set, keyed by its whole heading: its rows projected onto both columns are distinct (no DISTINCT
||| needed), onto one column they are not; a VALUES list (which may repeat) is distinct on no projection.
setParams : List String
setParams = unique "rows parameter onto a and b" (MkQAtom Param "p0") ["a", "b"] True
            ++ unique "rows parameter onto a" (MkQAtom Param "p0") ["a"] False
            ++ unique "VALUES onto a and b" (MkQAtom Lit "v0") ["a", "b"] False
  where
    unique : String -> QAtom -> List String -> Bool -> List String
    unique what a cols expected = case single (atomOfQ a) of
      Join _ as sel p sb m => case closureAt H as sel p sb m (AtRoot {q = whole (Join H as sel p sb m)}) of
        Done (Consistent f) => case atomsOf f of
          [x] => let terms = map snd (filter (\(n, _) => elem n cols) (zip ["a", "b"] (atomColumns x))) in
                 case uniqueOutput f terms of
                   IsUnique _ => if expected then [] else [what ++ ": unique, expected not"]
                   NotUnique _ => if expected then [what ++ ": not unique, expected unique"] else []
          _ => [what ++ ": not one atom"]
        _ => [what ++ ": region not closed"]
      _ => [what ++ ": not a join"]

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
||| A derived relation is never sized as a table: d = r0 x r1 (keyed tables, no equality) holds |r0| * |r1| rows, up to
||| N^2. Sized by its definition through the catalogue it is Proved N^2 and never below the count on any database; the
||| kill: sized as a base table (N^1, the code before this fix) it under-bounds, and the same exhaustive check sees it.
derived : List String
derived =
  let defQ = MkQuery [MkQAtom Key0 "r0", MkQAtom Key0 "r1"] [0, 1, 2, 3] []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      readD = single (AtomRel (MkRelRef (MkQualName schema "d") H (MkNonEmpty (MkNonEmpty 0 [1]) [])))
   in case relOfQuery defQ of
        Missing => ["derived: definition not built"]
        Found def =>
          let base = \n => MkRelationIR (MkQualName schema n) H (MkNonEmpty (MkNonEmpty 0 []) []) (Extensional InsertOnly) [] []
              cat = [base "r0", base "r1", MkRelationIR (MkQualName schema "d") H (MkNonEmpty (MkNonEmpty 0 [1]) []) (Intensional def) [] []]
              byDefinition = relSize (catalogueSizes (\_, _ => NoRowBound) cat) NoBindings readD
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      readD = single (AtomRel (MkRelRef (MkQualName schema "d") H (MkNonEmpty (MkNonEmpty 0 [1]) []) []))
   in case relOfQuery defQ of
        Missing => ["derived: definition not built"]
        Found def =>
          let base : String -> CatalogueExtent EmptyRoster
              base n = BaseExtent (MkQualName schema n)
              cat : List (CatalogueExtent EmptyRoster)
              cat = [base "r0", base "r1", DerivedExtent (MkQualName schema "d") def]
              byDefinition = relSize (catalogueSizes (\_ => NoRowBound) cat) NoBindings readD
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
              asTable = relSize noCalls NoBindings readD
              dbs = databases defQ.atoms
           in case (byDefinition, asTable) of
                (Proved c, Proved t) =>
                  let under = \b => filter (\db => count defQ db > evalBound b (tableRows defQ.atoms db) (const 0)) dbs in
                  (if isNil (under (certifiedValue c)) then [] else ["derived: sized by its definition, it under-bounds"])
                  ++ (if isNil (under (certifiedValue t)) then ["derived: the kill (sized as a table) was not detected"] else [])
                _ => ["derived: not proved by its definition"]

||| A derived relation's declared key its definition does not imply never lowers a bound: d = r0 x r1 declares key (a),
||| which its rows break (r0's rows repeat once per row of r1), joined to r2 on a. Bounds counts a derived atom's rows as
||| a bag (a private row variable of weight 1), so a functional dependency through its key adds only its own classes,
||| which its edge already covers.
falseDerivedKey : List String
falseDerivedKey =
  let defQ = MkQuery [MkQAtom Key0 "r0", MkQAtom Key0 "r1"] [0, 1, 2, 3] []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      dAtom = AtomRel (MkRelRef (MkQualName schema "d") H (MkNonEmpty (MkNonEmpty 0 []) []))
      q = MkQuery [MkQAtom KeyBoth "d", MkQAtom Key0 "r2"] [0, 1, 0, 2] []
   in case (relOfQuery defQ, joinOf rows2 (AtomsSnoc (AtomsSnoc AtomsNil dAtom) (atomOfQ (MkQAtom Key0 "r2"))) q) of
        (Found def, Found region) =>
          let base = \n => MkRelationIR (MkQualName schema n) H (MkNonEmpty (MkNonEmpty 0 []) []) (Extensional InsertOnly) [] []
              cat = [base "r0", base "r1", base "r2", MkRelationIR (MkQualName schema "d") H (MkNonEmpty (MkNonEmpty 0 []) []) (Intensional def) [] []]
           in case relSize (catalogueSizes (\_, _ => NoRowBound) cat) NoBindings region of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      dAtom = AtomRel (MkRelRef (MkQualName schema "d") H (MkNonEmpty (MkNonEmpty 0 []) []) [])
      q = MkQuery [MkQAtom KeyBoth "d", MkQAtom Key0 "r2"] [0, 1, 0, 2] []
   in case (relOfQuery defQ, joinOf rows2 (AtomsSnoc (AtomsSnoc AtomsNil dAtom) (atomOfQ (MkQAtom Key0 "r2"))) q) of
        (Found def, Found region) =>
          let base : String -> CatalogueExtent EmptyRoster
              base n = BaseExtent (MkQualName schema n)
              cat : List (CatalogueExtent EmptyRoster)
              cat = [base "r0", base "r1", base "r2", DerivedExtent (MkQualName schema "d") def]
           in case relSize (catalogueSizes (\_ => NoRowBound) cat) NoBindings region of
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
                Proved c =>
                  let b = certifiedValue c
                      dbs = databases [MkQAtom Key0 "r0", MkQAtom Key0 "r1", MkQAtom Key0 "r2"]
                      actual = \db => let d = concatMap (\_ => relOf db "r0") (relOf db "r1")
                                       in length [ () | (x, _) <- d, (y, _) <- relOf db "r2", x == y ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                      rows = \db => foldl max 0 (map (\n => length (relOf db n)) ["r0", "r1", "r2"])
=======
                      rows = \db => foldl max 0 (map (\n => length (relOf db n)) (the (List String) ["r0", "r1", "r2"]))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                      rows = \db => foldl max 0 (map (\n => length (relOf db n)) (the (List String) ["r0", "r1", "r2"]))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                      rows = \db => foldl max 0 (map (\n => length (relOf db n)) (the (List String) ["r0", "r1", "r2"]))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                      rows = \db => foldl max 0 (map (\n => length (relOf db n)) (the (List String) ["r0", "r1", "r2"]))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   in if all (\db => actual db <= evalBound b (rows db) (const 0)) dbs then []
                        else ["false derived key: under-bound"]
                _ => ["false derived key: not proved"]
        _ => ["false derived key: not built"]

main : IO ()
main = do
  let qs = family 1 [KeyBoth, Key0, Key1, Param] ++ family 2 [KeyBoth, Key0, Key1, Param, Lit]
           ++ family 3 [KeyBoth, Key0, Param] ++ selfJoins ++ withConstants
      t = foldl checkQuery emptyTally qs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      fixed = arms ++ triangle ++ keyEdges ++ derived ++ falseDerivedKey
=======
      fixed = arms ++ triangle ++ keyEdges ++ setParams ++ derived ++ falseDerivedKey
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      fixed = arms ++ triangle ++ keyEdges ++ setParams ++ derived ++ falseDerivedKey
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      fixed = arms ++ triangle ++ keyEdges ++ setParams ++ derived ++ falseDerivedKey
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      fixed = arms ++ triangle ++ keyEdges ++ setParams ++ derived ++ falseDerivedKey
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  traverse_ putStrLn (take 20 (reverse t.violations))
  traverse_ putStrLn fixed
  putStrLn ("bounds: " ++ show t.queries ++ " queries (" ++ show t.proved ++ " proved, " ++ show t.estimated
            ++ " estimated), " ++ show t.databases ++ " databases, " ++ show t.tight ++ " tight, "
            ++ show (length t.violations) ++ " under-bounds; " ++ show (length fixed) ++ " fixed-case failures")
  if isNil t.violations && isNil fixed then exitSuccess else exitFailure
