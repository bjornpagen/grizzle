||| Lane BOUNDS: Analysis.Bounds' certified region sizes against exhaustive small databases (exhaustive finite search).
|||
||| Every region of up to three binary atoms over the variables x, y, z (each slot's variable a restricted growth
||| string, so no two queries differ by a renaming), each atom a keyed table (by both columns, by its first or by its
||| second) or a rows parameter (a set, by construction), and every database over the domain {0, 1} that satisfies the
||| keys and holds each parameter as a set: the region's bag count never exceeds `evalBound` of its size whenever that size is `Proved`. Then
||| VALUES lists (three literal rows, one repeated), self-joins, constants, the AGM worst case of the triangle (tight),
||| and the arms: a VALUES list proved by its count, a call proved only when its row bound is checked, a let of unknown
||| size estimated.
module BoundsTest

import Grizzle.UserName.Literal
import Data.List
import Data.Nat
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
import Data.Vect
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Tuple
import Grizzle.Logical.Build
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Logical.Computed
import Grizzle.Logical.Position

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
  show Param = "set"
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
H : Heading EmptyRoster
H = MkHeading [MkAttribute (Authored (identLit (userNameLit "a"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "b"))) TyInt8] Refl

litRow : Integer -> Integer -> LitRow (attributes H)
litRow x y = LitCons (LitInteger x) (LitCons (LitInteger y) LitNil)

atomOfQ : QAtom -> Lookup (Atom [] [] H)
atomOfQ (MkQAtom KeyBoth r) = mapLookup (\u => AtomRel (MkRelRef (MkQualName schema u) H (MkNonEmpty (MkNonEmpty 0 [1]) []) [])) (textUserName r)
atomOfQ (MkQAtom Key0 r) = mapLookup (\u => AtomRel (MkRelRef (MkQualName schema u) H (MkNonEmpty (MkNonEmpty 0 []) []) [])) (textUserName r)
atomOfQ (MkQAtom Key1 r) = mapLookup (\u => AtomRel (MkRelRef (MkQualName schema u) H (MkNonEmpty (MkNonEmpty 1 []) []) [])) (textUserName r)
atomOfQ (MkQAtom Param r) = Found (AtomRows (RowsOfParam r) H)
atomOfQ (MkQAtom Lit _) = Found (AtomValues H [litRow 0 0, litRow 0 0, litRow 1 0])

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
  [a] => case atomOfQ a of
    Found x => joinOf rows1 (AtomsSnoc AtomsNil x) q
    Missing => Missing
  [a, b] => case (atomOfQ a, atomOfQ b) of
    (Found x, Found y) => joinOf rows2 (AtomsSnoc (AtomsSnoc AtomsNil x) y) q
    _ => Missing
  [a, b, c] => case (atomOfQ a, atomOfQ b, atomOfQ c) of
    (Found x, Found y, Found z) => joinOf rows3 (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil x) y) z) q
    _ => Missing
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

||| The relations a kind admits: every subset of the domain's tuples its key allows (a rows parameter's: every subset).
relationsOf : Kind -> List (List Tuple)
relationsOf KeyBoth = subsets allTuples
relationsOf Key0 = filter (unique fst) (subsets allTuples)
relationsOf Key1 = filter (unique snd) (subsets allTuples)
relationsOf Lit = [[(0, 0), (0, 0), (1, 0)]]
relationsOf Param = subsets allTuples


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
noCalls = MkSizeEnv (\_ => NoRowBound) (\_ => BaseRows)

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
              limit = evalBound b (tableRows q.atoms db) (\p => case p of { RowsOfParam n => length (relOf db n); RowsOfParent => 0; RowsAdded _ => 0 })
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
namedCalls = MkSizeEnv (\fn => if fn == "declared" then Declared 2 else NoRowBound)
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
    check what a given expected = case atomOfQ a of
      Missing => [what ++ ": invalid relation name"]
      Found atom => case single atom of
        Join _ as sel p sb m => case closureAt H as sel p sb m (AtRoot {q = whole (Join H as sel p sb m)}) of
          Done (Consistent f) => case atomsOf f of
            [x] => case columnClasses f x of
              cs@(_ :: _) => if isOne (oneRowPer (MkAtomSizes (const (Unknown NotComputed)) noCalls.callRows noCalls.relationRows) f [x] (classesOf (take given cs))) == expected
                            then [] else [what ++ ": expected " ++ show expected]
              [] => [what ++ ": no class"]
            _ => [what ++ ": not one atom"]
          _ => [what ++ ": region not closed"]
        _ => [what ++ ": not a join"]

||| A rows parameter is a set, keyed by its whole heading: its rows projected onto both columns are distinct (no DISTINCT
||| needed), onto one column they are not; a VALUES list (which may repeat) is distinct on no projection.
setParams : List String
setParams = unique "rows parameter onto a and b" (MkQAtom Param "p0") ["a", "b"] True
            ++ unique "rows parameter onto a" (MkQAtom Param "p0") ["a"] False
            ++ unique "VALUES onto a and b" (MkQAtom Lit "v0") ["a", "b"] False
  where
    unique : String -> QAtom -> List String -> Bool -> List String
    unique what a cols expected = case atomOfQ a of
      Missing => [what ++ ": invalid relation name"]
      Found atom => case single atom of
        Join _ as sel p sb m => case closureAt H as sel p sb m (AtRoot {q = whole (Join H as sel p sb m)}) of
          Done (Consistent f) => case atomsOf f of
            [x] => let terms = map snd (filter (\(n, _) => elem n cols) (zip ["a", "b"] (atomColumns x))) in
                   case uniqueOutput f terms of
                     IsUnique _ => if expected then [] else [what ++ ": unique, expected not"]
                     NotUnique _ => if expected then [what ++ ": not unique, expected unique"] else []
            _ => [what ++ ": not one atom"]
          _ => [what ++ ": region not closed"]
        _ => [what ++ ": not a join"]

||| A derived relation is never sized as a table: d = r0 x r1 (keyed tables, no equality) holds |r0| * |r1| rows, up to
||| N^2. Sized by its definition through the catalogue it is Proved N^2 and never below the count on any database; the
||| kill: sized as a base table (N^1, the code before this fix) it under-bounds, and the same exhaustive check sees it.
derived : List String
derived =
  let defQ = MkQuery [MkQAtom Key0 "r0", MkQAtom Key0 "r1"] [0, 1, 2, 3] []
      readD = single (AtomRel (MkRelRef (MkQualName schema (userNameLit "d")) H (MkNonEmpty (MkNonEmpty 0 [1]) []) []))
   in case relOfQuery defQ of
        Missing => ["derived: definition not built"]
        Found def =>
          let base : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> CatalogueExtent EmptyRoster
              base n = BaseExtent (MkQualName schema (userNameLit n))
              cat : List (CatalogueExtent EmptyRoster)
              cat = [base "r0", base "r1", DerivedExtent (MkQualName schema (userNameLit "d")) def]
              byDefinition = relSize (catalogueSizes (\_ => NoRowBound) cat) NoBindings readD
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
      dAtom = AtomRel (MkRelRef (MkQualName schema (userNameLit "d")) H (MkNonEmpty (MkNonEmpty 0 []) []) [])
      q = MkQuery [MkQAtom KeyBoth "d", MkQAtom Key0 "r2"] [0, 1, 0, 2] []
   in case (relOfQuery defQ, atomOfQ (MkQAtom Key0 "r2")) of
        (Found def, Found r2) => case joinOf rows2 (AtomsSnoc (AtomsSnoc AtomsNil dAtom) r2) q of
          Found region =>
            let base : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> CatalogueExtent EmptyRoster
                base n = BaseExtent (MkQualName schema (userNameLit n))
                cat : List (CatalogueExtent EmptyRoster)
                cat = [base "r0", base "r1", base "r2", DerivedExtent (MkQualName schema (userNameLit "d")) def]
             in case relSize (catalogueSizes (\_ => NoRowBound) cat) NoBindings region of
                  Proved c =>
                    let b = certifiedValue c
                        dbs = databases [MkQAtom Key0 "r0", MkQAtom Key0 "r1", MkQAtom Key0 "r2"]
                        actual = \db => let d = concatMap (\_ => relOf db "r0") (relOf db "r1")
                                         in length [ () | (x, _) <- d, (y, _) <- relOf db "r2", x == y ]
                        rows = \db => foldl max 0 (map (\n => length (relOf db n)) (the (List String) ["r0", "r1", "r2"]))
                     in if all (\db => actual db <= evalBound b (rows db) (const 0)) dbs then []
                          else ["false derived key: under-bound"]
                  _ => ["false derived key: not proved"]
          Missing => ["false derived key: not built"]
        _ => ["false derived key: not built"]

||| A congruent immutable function application establishes a one-way functional dependency from its arguments' classes to
||| its result's class: `Input(id = $1, script) join Spoken(text = sha256(Input.script))` is Proved atMost 1 (and
||| `oneRowPer` holds for Spoken given Input's columns), whereas `Spoken(text = $1)` does not fix `Input` (`sha256` is
||| not inverted).
fnFunctionalDep : List String
fnFunctionalDep =
  let hIn : Heading EmptyRoster
      hIn = MkHeading [MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "script"))) TyText] Refl
      hSpoken : Heading EmptyRoster
      hSpoken = MkHeading [MkAttribute (Authored (identLit (userNameLit "recording"))) TySha256, MkAttribute (Authored (identLit (userNameLit "text"))) TySha256] Refl
      aIn = AtomRel (MkRelRef (MkQualName schema (userNameLit "Input")) hIn (MkNonEmpty (MkNonEmpty 0 []) []) [])
      aSpoken = AtomRel (MkRelRef (MkQualName schema (userNameLit "Spoken")) hSpoken (MkNonEmpty (MkNonEmpty 1 []) []) [])
      eqTy : (t : ScalarTy EmptyRoster) -> Expr {r = EmptyRoster} ctx t -> Expr ctx t -> Lookup (Expr ctx TyBool)
      eqTy t x y = case applyFn (FnCompare CmpEq t) [MkAnyExpr t x, MkAnyExpr t y] of
        Found e => case asTyped TyBool e of
          IsTyped b => Found b
          NotTyped _ => Missing
        Missing => Missing
      sha : Expr {r = EmptyRoster} [hSpoken, hIn] TyText -> Lookup (Expr [hSpoken, hIn] TySha256)
      sha e = case applyFn (FnText Sha256Text) [MkAnyExpr TyText e] of
        Found x => case asTyped TySha256 x of
          IsTyped d => Found d
          NotTyped _ => Missing
        Missing => Missing
      projSpoken : Proj {r = EmptyRoster} [hSpoken, hIn] (attributes hSpoken)
      projSpoken = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TySha256 Refl))
                            (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TySha256 Refl)) ProjNil)
   in case ( sha (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl))
           , eqTy TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "id" TyInt8)
           , eqTy TySha256 (ECol (MkRowIx 0 Refl) (MkColIx 1 TySha256 Refl)) (EParam "text" TySha256) ) of
        (Found sh, Found idEq, Found textEq) => case eqTy TySha256 (ECol (MkRowIx 0 Refl) (MkColIx 1 TySha256 Refl)) sh of
          Missing => ["fnFunctionalDep: hash eq did not apply"]
          Found hashEq =>
            let fwd : Rel {r = EmptyRoster} [] [] hSpoken
                fwd = mkJoin hSpoken (AtomsSnoc (AtomsSnoc AtomsNil aIn) aSpoken) [idEq, hashEq] projSpoken SetHead
                rev : Rel {r = EmptyRoster} [] [] hSpoken
                rev = mkJoin hSpoken (AtomsSnoc (AtomsSnoc AtomsNil aIn) aSpoken) [textEq, hashEq] projSpoken SetHead
                fwdCheck : List String
                fwdCheck = expectProvedConstant "fnFunctionalDep forward" (relSize noCalls NoBindings fwd) 1
                revCheck : List String
                revCheck = case relSize noCalls NoBindings rev of
                  Proved c => case constantCap (certifiedValue c) of
                    Found _ => ["fnFunctionalDep reverse: sha256 must not be inverted to fix Input"]
                    Missing => []
                  _ => ["fnFunctionalDep reverse: not proved"]
                edgeCheck : List String
                edgeCheck = case fwd of
                  Join _ as sel p sb m => case closureAt hSpoken as sel p sb m (AtRoot {q = whole (Join hSpoken as sel p sb m)}) of
                    Done (Consistent f) => case atomsOf f of
                      [ai, asp] => case oneRowPer (MkAtomSizes (const (Unknown NotComputed)) noCalls.callRows noCalls.relationRows) f [asp] (classesOf (columnClasses f ai)) of
                        IsOneRowPer _ => []
                        NotOneRowPer _ => ["fnFunctionalDep: Spoken must be oneRowPer Input"]
                      _ => ["fnFunctionalDep: expected 2 atoms"]
                    _ => ["fnFunctionalDep: region not closed"]
                  _ => ["fnFunctionalDep: not a join"]
             in fwdCheck ++ revCheck ++ edgeCheck
        _ => ["fnFunctionalDep: expressions did not apply"]

main : IO ()
main = do
  let qs = family 1 [KeyBoth, Key0, Key1, Param] ++ family 2 [KeyBoth, Key0, Key1, Param, Lit]
           ++ family 3 [KeyBoth, Key0, Param] ++ selfJoins ++ withConstants
      t = foldl checkQuery emptyTally qs
      fixed = arms ++ triangle ++ keyEdges ++ setParams ++ derived ++ falseDerivedKey ++ fnFunctionalDep
  traverse_ putStrLn (take 20 (reverse t.violations))
  traverse_ putStrLn fixed
  putStrLn ("bounds: " ++ show t.queries ++ " queries (" ++ show t.proved ++ " proved, " ++ show t.estimated
            ++ " estimated), " ++ show t.databases ++ " databases, " ++ show t.tight ++ " tight, "
            ++ show (length t.violations) ++ " under-bounds; " ++ show (length fixed) ++ " fixed-case failures")
  if isNil t.violations && isNil fixed then exitSuccess else exitFailure
