||| Region facts: the closure of one match region's equalities under key repair.
|||
||| A match region is the conjunctive core of a rule body: its atoms (occurrences of relations, each column a slot), the
||| equalities its selection states, and the constants, parameters, claims, outer (correlated) columns and opaque terms they
||| mention. `closeRegion` computes the least equivalence over those terms that holds the stated equalities and is closed
||| under key repair: two atoms of one relation whose columns of one key are equal are one row, so every column is
||| equal (the key is a functional dependency onto the whole heading). A function application is an opaque term, never
||| congruent: PostgreSQL's `=` is not identity (numeric 1.0 = 1.00, yet their text and scale differ), so equal
||| arguments do not make equal values.
|||
||| The algorithm is Downey, Sethi and Tarjan's (JACM 1980) over the one `DisjointSet` of `Base.Collections`, with a
||| signature table: each user (one key of one atom) is filed under its signature, its relation and key and the labels
||| of its columns' classes. A class keeps the label of the side with more users when two merge,
||| so only the users of the smaller side are filed again: O(n log n) signature updates, each O(log n) in the ordered
||| maps, O(n log^2 n) in all, for n the region's terms and users.
|||
||| From the closure it reads, per class, what binds it (`Bound`), and by the linear-time functional-dependency closure
||| (Beeri and Bernstein 1979) what a set of classes determines; `UniqueOutput`, `TotalOrder`, key shrinking and
||| `sameRow` are read from that. Every proof term here has a private constructor: only this module mints it.
|||
||| The region is this module's input contract; `closeView` reads Logical.Rel's region views into it.
module Grizzle.Analysis.Closure

import Data.List
import Data.List.Elem
import Grizzle.Refusal
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The region

||| A constant, by its key (Logical.Expr's `litKey ty lit`). `Canonical` keys identify the constant's class under its
||| type's equality operator (two `Canonical` constants of one type are equal exactly when their keys are); `Syntactic`
||| keys identify the literal as written only (numeric 1.0 and 1.00 are two keys, one value), so two of them in one
||| class prove nothing. `Empty` rests on `Canonical` keys alone.
public export
data Constant : Type where
  Canonical : (key : String) -> Constant
  Syntactic : (key : String) -> Constant

constTag : Constant -> Nat
constTag (Canonical _) = 0
constTag (Syntactic _) = 1

constText : Constant -> String
constText (Canonical k) = k
constText (Syntactic k) = k

||| Column `slotCol` of the `slotAtom`-th atom of the region.
public export
record Slot where
  constructor MkSlot
  slotAtom : Bits32
  slotCol : Bits32

||| A term of the region. `TParam name tyKey` is a program parameter (by its name and type key), `TClaim claims field` a
||| claim, `TOuter row col` column `col` of the correlated outer row `row`: each fixed for one evaluation of the region.
||| `TOpaque key` is any other term (a function application, a term the analyses do not read), by its expression key: equal keys
||| are one term, and nothing binds it.
public export
data Term : Type where
  TSlot : Slot -> Term
  TConst : Constant -> Term
  TParam : (name : String) -> (tyKey : String) -> Term
  TClaim : (claims : String) -> (field : String) -> Term
  TOuter : (row : Bits32) -> (col : Bits32) -> Term
  TOpaque : (key : String) -> Term

||| An atom's position in its region.
public export
record AtomId where
  constructor MkAtomId
  atomIx : Bits32

export
Eq AtomId where
  MkAtomId a == MkAtomId b = a == b

export
Ord AtomId where
  compare (MkAtomId a) (MkAtomId b) = compare a b

||| Whether an atom can hold one row twice. A keyed atom is `Distinct`.
public export
data Distinctness : Type where
  Distinct : Distinctness
  Duplicates : Distinctness

||| How many rows an atom holds: a constant relation's count, an array or relation parameter's length (its name), a
||| table's (at most N), a let binding's (its bound relation's bound, by environment position) or a call's (its
||| declaration's row bound, by function and arguments' key). Bounds resolves the last two.
public export
data AtomSize : Type where
  Rows : Nat -> AtomSize
  ParamRows : (param : String) -> AtomSize
  Unbounded : AtomSize
  LetRows : (position : Nat) -> AtomSize
  DeclaredRows : (fn : String) -> (argsKey : String) -> AtomSize

||| What an atom reads: a base or stored relation's table, a let binding (by its environment position), a rows
||| parameter (by name), a constant relation (by its rows' canonical key) or a call (by its function and arguments' key).
public export
data AtomSource : Type where
  Table : QualName -> AtomSource
  LetBound : Nat -> AtomSource
  RowsParam : String -> AtomSource
  ConstantRows : (rowsKey : String) -> AtomSource
  CallRows : (fn : String) -> (argsKey : String) -> AtomSource

-- A text framed by its length, so concatenated frames decode one way.
framed : String -> String
framed s = show (length s) ++ ":" ++ s

||| The identity of a source, equal exactly for two atoms reading one relation.
export
sourceKey : AtomSource -> String
sourceKey (Table q) = "t" ++ framed q.schema.schemaText ++ framed q.name
sourceKey (LetBound n) = "l" ++ framed (show n)
sourceKey (RowsParam p) = "p" ++ framed p
sourceKey (ConstantRows k) = "v" ++ framed k
sourceKey (CallRows fn k) = "c" ++ framed fn ++ framed k

||| An atom: one occurrence of a relation. `keys` are its keys, each a non-empty list of column positions (its primary
||| key, then its unique constraints, every one immediate; a let binding's declared keys; a rows parameter's whole
||| heading; none for a VALUES list or a call).
public export
record RegionAtom where
  constructor MkRegionAtom
  atomSource : AtomSource
  arity : Bits32
  keys : List (NonEmpty Bits32)
  distinctRows : Distinctness
  size : AtomSize

||| How an atom is read: positively (a join or semijoin), or negated (an antijoin's inner side).
public export
data Polarity : Type where
  Positive : Polarity
  Negated : Polarity

||| A match region: its atoms, the equalities its selection states, and every other term its consumers ask about (its
||| output and order terms), interned so their classes exist.
public export
record Region where
  constructor MkRegion
  atoms : List RegionAtom
  equalities : List (Term, Term)
  mentioned : List Term

||| What binds a class for one evaluation of the region: a constant, a parameter, a claim, an outer column, or nothing.
||| A class holding several takes the first of Const, Param, Claim, Outer; any of them fixes the class to one value per
||| evaluation.
public export
data Bound : Type where
  Free : Bound
  Const : Constant -> Bound
  Param : (name : String) -> (tyKey : String) -> Bound
  Claim : (claims : String) -> (field : String) -> Bound
  Outer : (row : Bits32) -> (col : Bits32) -> Bound

public export
isFree : Bound -> Bool
isFree Free = True
isFree _ = False

-- A class of the closure, named by its root in the disjoint-set forest (raw; exported as `ClassAt q at`).
record ClassId where
  constructor MkClassId
  classRoot : Bits32

Eq ClassId where
  MkClassId a == MkClassId b = a == b

Ord ClassId where
  compare (MkClassId a) (MkClassId b) = compare a b

-- ---------------------------------------------------------------------------------------------------------------
-- Node keys: terms interned to dense Bits32 node ids

-- Terms are interned by their own order, so one term is one node.
termTag : Term -> Bits8
termTag (TSlot _) = 0
termTag (TConst _) = 1
termTag (TParam _ _) = 2
termTag (TClaim _ _) = 3
termTag (TOuter _ _) = 4
termTag (TOpaque _) = 5

thenCompare : Ordering -> Lazy Ordering -> Ordering
thenCompare EQ o = o
thenCompare o _ = o

compareTerm : Term -> Term -> Ordering
compareTerm (TSlot a) (TSlot b) = thenCompare (compare a.slotAtom b.slotAtom) (compare a.slotCol b.slotCol)
compareTerm (TConst a) (TConst b) = thenCompare (compare (constTag a) (constTag b)) (compare (constText a) (constText b))
compareTerm (TParam a b) (TParam c d) = thenCompare (compare a c) (compare b d)
compareTerm (TClaim a b) (TClaim c d) = thenCompare (compare a c) (compare b d)
compareTerm (TOuter a b) (TOuter c d) = thenCompare (compare a c) (compare b d)
compareTerm (TOpaque a) (TOpaque b) = compare a b
compareTerm x y = compare (termTag x) (termTag y)

Eq Term where
  x == y = compareTerm x y == EQ

Ord Term where
  compare = compareTerm

||| An atom as the closure keeps it: its relation, its first slot's node id and its keys.
record AtomInfo where
  constructor MkAtomInfo
  atomPos : Bits32
  infoRel : String
  offset : Bits32
  infoArity : Bits32
  infoKeys : List (List Bits32)

-- ---------------------------------------------------------------------------------------------------------------
-- Users and signatures

||| What depends on a class's label: key `keyCols` of the atom `userAtom` describes.
record User where
  constructor UKey
  userAtom : AtomInfo
  keyCols : List Bits32

||| A user's signature: its relation, key and the labels of its columns' classes. Two users with one signature are one
||| row.
record Sig where
  constructor SKey
  sigRel : String
  sigKey : List Bits32
  sigLabels : List Bits32

compareSig : Sig -> Sig -> Ordering
compareSig (SKey r k xs) (SKey s l ys) =
  thenCompare (compare r s) (thenCompare (compare k l) (compare xs ys))

Eq Sig where
  x == y = compareSig x y == EQ

Ord Sig where
  compare = compareSig

-- ---------------------------------------------------------------------------------------------------------------
-- Map helpers (the ordered maps of Base.Collections)

mapGet : Ord k => k -> TotalMap k v -> Lookup v
mapGet = lookupMap

mapGetOr : Ord k => v -> k -> TotalMap k v -> v
mapGetOr d k m = lookupOr d (lookupMap k m)

||| Distinct elements, in ascending order.
distinct : Ord a => List a -> List a
distinct xs = mapKeys (mapFromList (map (\x => (x, ())) xs))

-- ---------------------------------------------------------------------------------------------------------------
-- Interning

record Interner where
  constructor MkInterner
  nextNode : Bits32
  nodeOf : TotalMap Term Bits32

data Interned : Type where
  InternedAt : Bits32 -> Interner -> Interned
  BadSlotAt : Slot -> Interned

data InternedAll : Type where
  InternedNodes : List Bits32 -> Interner -> InternedAll
  BadSlotIn : Slot -> InternedAll

fresh : Term -> Interner -> (Bits32, Interner)
fresh k it =
  case mapGet k it.nodeOf of
    Found n => (n, it)
    Missing =>
      let n = it.nextNode
       in (n, MkInterner (n + 1) (insertMap k n it.nodeOf))

-- A slot is interned with its atom; any other term on first sight.
intern : Term -> Interner -> Interned
intern (TSlot s) it =
  case mapGet (TSlot s) it.nodeOf of
    Found n => InternedAt n it
    Missing => BadSlotAt s
intern t it = let (n, it') = fresh t it in InternedAt n it'

internAll : List Term -> Interner -> InternedAll
internAll [] it = InternedNodes [] it
internAll (t :: ts) it =
  case intern t it of
    BadSlotAt s => BadSlotIn s
    InternedAt n it' =>
      case internAll ts it' of
        BadSlotIn s => BadSlotIn s
        InternedNodes ns it'' => InternedNodes (n :: ns) it''

-- The node of a term already interned, without interning anything.
nodeOfTerm : TotalMap Term Bits32 -> Term -> Lookup Bits32
nodeOfTerm m t = mapGet t m

-- Slots first: atom i's columns are nodes offset_i .. offset_i + arity_i - 1.
range32 : Bits32 -> Bits32 -> List Bits32
range32 from count = go (cast count) from
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

internAtoms : List RegionAtom -> (List AtomInfo, Interner)
internAtoms atoms = go 0 atoms [] (MkInterner 0 emptyMap)
  where
    addSlots : Bits32 -> List Bits32 -> Interner -> Interner
    addSlots _ [] it = it
    addSlots a (c :: cs) it = addSlots a cs (snd (fresh (TSlot (MkSlot a c)) it))

    go : Bits32 -> List RegionAtom -> List AtomInfo -> Interner -> (List AtomInfo, Interner)
    go _ [] acc it = (reverse acc, it)
    go i (MkRegionAtom src n ks _ _ :: rest) acc it =
      let off = it.nextNode
          it' = addSlots i (range32 0 n) it
       in go (i + 1) rest (MkAtomInfo i (sourceKey src) off n (map neToList ks) :: acc) it'

-- ---------------------------------------------------------------------------------------------------------------
-- The closure state

||| The disjoint-set forest over the region's nodes 0 .. size - 1, with its size.
record Forest where
  constructor MkForest
  forestSize : Bits32
  sets : DisjointSet forestSize

newForest : Bits32 -> Forest
newForest n = MkForest n (disjointSet n)

-- A node id below the forest's size; every node the interner made is, so the other arm is never taken, and it changes
-- nothing (no merge, the node its own root), which is sound.
forestRoot : Forest -> Bits32 -> Bits32
forestRoot (MkForest n ds) x = case mkBelow32 x n of
  FitsBelow32 b => value (fst (classOf b ds))
  ExceedsBelow32 _ _ => x

forestUnion : Bits32 -> Bits32 -> Forest -> (Bits32, Forest)
forestUnion a b (MkForest n ds) = case (mkBelow32 a n, mkBelow32 b n) of
  (FitsBelow32 a', FitsBelow32 b') => let (r, ds') = unionClasses a' b' ds in (value r, MkForest n ds')
  _ => (a, MkForest n ds)

record Cc where
  constructor MkCc
  forest : Forest
  labelOfRoot : TotalMap Bits32 Bits32
  usersOf : TotalMap Bits32 (Nat, List User)
  table : TotalMap Sig User

rootOf : Cc -> Bits32 -> Bits32
rootOf cc n = forestRoot cc.forest n

labelOf : Cc -> Bits32 -> Bits32
labelOf cc n = let r = rootOf cc n in mapGetOr r r cc.labelOfRoot

sigOf : Cc -> User -> Sig
sigOf cc (UKey info cols) = SKey info.infoRel cols (map (\c => labelOf cc (info.offset + c)) cols)

||| The pairs of nodes two users with one signature make equal: two atoms of one relation, so of one column count.
congruent : User -> User -> List (Bits32, Bits32)
congruent (UKey ia _) (UKey ib _) =
  if ia.atomPos == ib.atomPos then [] else map (\c => (ia.offset + c, ib.offset + c)) (range32 0 ia.infoArity)

||| Files users under their signatures, collecting the pairs each collision makes equal.
file : List User -> Cc -> (Cc, List (Bits32, Bits32))
file us cc0 = go us cc0 []
  where
    go : List User -> Cc -> List (Bits32, Bits32) -> (Cc, List (Bits32, Bits32))
    go [] cc acc = (cc, acc)
    go (u :: rest) cc acc =
      let s = sigOf cc u in
      case mapGet s cc.table of
        Found other => go rest cc (congruent u other ++ acc)
        Missing => go rest ({ table $= insertMap s u } cc) acc

||| Merges two roots: the surviving class keeps the label with more users, and the losing label's users are filed again.
merge : Bits32 -> Bits32 -> Cc -> (Cc, List (Bits32, Bits32))
merge ra rb cc =
  let la = mapGetOr ra ra cc.labelOfRoot
      lb = mapGetOr rb rb cc.labelOfRoot
      usersA = mapGetOr (the Nat 0, the (List User) []) la cc.usersOf
      usersB = mapGetOr (the Nat 0, the (List User) []) lb cc.usersOf
   in if fst usersA >= fst usersB
        then keepLabel la usersA lb usersB
        else keepLabel lb usersB la usersA
  where
    keepLabel : Bits32 -> (Nat, List User) -> Bits32 -> (Nat, List User) -> (Cc, List (Bits32, Bits32))
    keepLabel keep (keptN, keptU) lose (lostN, lostU) =
      let (newRoot, forest') = forestUnion ra rb cc.forest
          cc' = MkCc forest'
                     (insertMap newRoot keep (deleteMap ra (deleteMap rb cc.labelOfRoot)))
                     (insertMap keep (keptN + lostN, lostU ++ keptU) (deleteMap lose cc.usersOf))
                     cc.table
       in file lostU cc'

mutual
  ||| Processes pending equalities. `budget` bounds the merges still possible (each merge removes a class); a merge is
  ||| never needed past it, and the state reached is sound in any case (it holds fewer equalities, never false ones).
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> Cc -> Cc
  propagate _ [] cc = cc
  propagate budget ((a, b) :: rest) cc =
    let ra = rootOf cc a
        rb = rootOf cc b
     in if ra == rb
          then propagate budget rest cc
          else mergeWithin budget ra rb rest cc

  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> Cc -> Cc
  mergeWithin Z _ _ _ cc = cc
  mergeWithin (S budget) ra rb rest cc =
    let (cc', new) = merge ra rb cc
     in propagate budget (new ++ rest) cc'

-- ---------------------------------------------------------------------------------------------------------------
-- Region facts

||| A determination rule over classes: a key of atom `ruleAtom` fixes the atom's row, so when every class of `ruleDeps` is
||| determined, every class of `ruleYields` (the atom's columns) is.
record Rule where
  constructor MkRule
  ruleAtom : Bits32
  ruleDeps : List Bits32
  ruleYields : List Bits32

||| The closed region (internal: read through Facts q at).
record RegionFacts where
  constructor MkRegionFacts
  region : Region
  nodeIndex : TotalMap Term Bits32
  atomInfos : List AtomInfo
  closed : Forest
  nodeCount : Bits32
  bounds : TotalMap Bits32 Bound
  rules : TotalMap Nat Rule
  rulesOn : TotalMap Bits32 (List Nat)

||| The outcome of closing a region: its facts; or proof that it has no row, two distinct canonical constants in one class; or a
||| slot naming no column of the region (a producer's bug, reported, never dropped).
data Closed : Type where
  ClosedFacts : RegionFacts -> Closed
  ClosedEmpty : (left : Constant) -> (right : Constant) -> Closed
  ClosedBad : Slot -> Closed

boundRank : Bound -> Nat
boundRank (Const _) = 4
boundRank (Param _ _) = 3
boundRank (Claim _ _) = 2
boundRank (Outer _ _) = 1
boundRank Free = 0

data BoundsOutcome : Type where
  BoundsOk : TotalMap Bits32 Bound -> BoundsOutcome
  BoundsClash : Constant -> Constant -> BoundsOutcome

boundOfTerm : Term -> Bound
boundOfTerm (TConst k) = Const k
boundOfTerm (TParam p t) = Param p t
boundOfTerm (TClaim c f) = Claim c f
boundOfTerm (TOuter r c) = Outer r c
boundOfTerm _ = Free

||| Each class's binding, from its constant, parameter and outer nodes.
classBounds : (Bits32 -> Bits32) -> List (Bits32, Term) -> BoundsOutcome
classBounds root nodes = go nodes emptyMap
  where
    go : List (Bits32, Term) -> TotalMap Bits32 Bound -> BoundsOutcome
    go [] acc = BoundsOk acc
    go ((n, k) :: rest) acc =
      let b = boundOfTerm k
          r = root n
       in case (b, mapGetOr Free r acc) of
            (Free, _) => go rest acc
            (Const (Canonical k), Const (Canonical k')) =>
              if k == k' then go rest acc else BoundsClash (Canonical k') (Canonical k)
            (Const (Canonical k), Const (Syntactic _)) => go rest (insertMap r b acc)
            (new, old) => go rest (if boundRank new > boundRank old then insertMap r new acc else acc)

||| The determination rules: an atom's every column by any of its keys.
rulesOf : (Bits32 -> Bits32) -> List AtomInfo -> List Rule
rulesOf root infos = concatMap keyRules infos
  where
    keyRules : AtomInfo -> List Rule
    keyRules info =
      let cols = distinct (map (\c => root (info.offset + c)) (range32 0 info.infoArity))
       in map (\k => MkRule info.atomPos (distinct (map (\c => root (info.offset + c)) k)) cols) info.infoKeys

indexRules : List Rule -> (TotalMap Nat Rule, TotalMap Bits32 (List Nat))
indexRules rs = go 0 rs emptyMap emptyMap
  where
    addOn : Nat -> List Bits32 -> TotalMap Bits32 (List Nat) -> TotalMap Bits32 (List Nat)
    addOn _ [] m = m
    addOn i (d :: ds) m = addOn i ds (insertMap d (i :: entriesAt d m) m)

    go : Nat -> List Rule -> TotalMap Nat Rule -> TotalMap Bits32 (List Nat) -> (TotalMap Nat Rule, TotalMap Bits32 (List Nat))
    go _ [] byIx on = (byIx, on)
    go i (r :: rest) byIx on = go (S i) rest (insertMap i r byIx) (addOn i r.ruleDeps on)

data PairsOutcome : Type where
  Pairs : List (Bits32, Bits32) -> Interner -> PairsOutcome
  BadPairs : Slot -> PairsOutcome

internPairs : List (Term, Term) -> Interner -> PairsOutcome
internPairs [] it = Pairs [] it
internPairs ((l, r) :: rest) it =
  case intern l it of
    BadSlotAt s => BadPairs s
    InternedAt a it' =>
      case intern r it' of
        BadSlotAt s => BadPairs s
        InternedAt b it'' =>
          case internPairs rest it'' of
            BadPairs s => BadPairs s
            Pairs ps itN => Pairs ((a, b) :: ps) itN

||| Every key of every atom, once.
keyUsers : List AtomInfo -> List User
keyUsers infos = concatMap (\info => map (UKey info) info.infoKeys) infos

||| Each node's users: a key of an atom uses each of its distinct columns.
usersOfNodes : List User -> TotalMap Bits32 (Nat, List User)
usersOfNodes us = foldl add emptyMap (concatMap keyUses us)
  where
    keyUses : User -> List (Bits32, User)
    keyUses u = map (\c => (u.userAtom.offset + c, u)) (distinct u.keyCols)

    add : TotalMap Bits32 (Nat, List User) -> (Bits32, User) -> TotalMap Bits32 (Nat, List User)
    add m (n, u) = let (c, us) = mapGetOr (0, []) n m in insertMap n (S c, u :: us) m

||| Closes interned pairs over the interned region.
closeInterned : Region -> List AtomInfo -> List (Bits32, Bits32) -> Interner -> Closed
closeInterned reg infos pairs it =
  let nodes = map (\(t, n) => (n, t)) (mapToList it.nodeOf)
      users = keyUsers infos
      cc0 = MkCc (newForest it.nextNode) emptyMap (usersOfNodes users) emptyMap
      (cc1, congruences) = file users cc0
      cc = propagate (cast it.nextNode) (congruences ++ pairs) cc1
      root = rootOf cc
   in case classBounds root nodes of
        BoundsClash l r => ClosedEmpty l r
        BoundsOk bs =>
          let (byIx, on) = indexRules (rulesOf root infos)
           in ClosedFacts (MkRegionFacts reg it.nodeOf infos cc.forest it.nextNode bs byIx on)

||| Closes a region (see the module header).
closeRegion : Region -> Closed
closeRegion reg =
  case keyPastArity 0 reg.atoms of
    Found s => ClosedBad s
    Missing => closeValid
  where
    -- a key column at or past its atom's column count names another atom's slot: the producer's bug, reported
    keyPastArity : Bits32 -> List RegionAtom -> Lookup Slot
    keyPastArity _ [] = Missing
    keyPastArity i (a :: rest) =
      case findFirst (\c => c >= a.arity) (concatMap neToList a.keys) of
        Found c => Found (MkSlot i c)
        Missing => keyPastArity (i + 1) rest

    -- slots, then the head's terms, then the equalities' others
    closeValid : Closed
    closeValid =
      let (infos, it0) = internAtoms reg.atoms
       in case internAll reg.mentioned it0 of
            BadSlotIn s => ClosedBad s
            InternedNodes _ it1 =>
              case internPairs reg.equalities it1 of
                BadPairs s => ClosedBad s
                Pairs pairs it2 => closeInterned reg infos pairs it2

-- ---------------------------------------------------------------------------------------------------------------
-- Reading the facts

||| What binds a class for one evaluation.
classBound : RegionFacts -> ClassId -> Bound
classBound f (MkClassId r) = mapGetOr Free r f.bounds

-- ---------------------------------------------------------------------------------------------------------------
-- Determination: the functional-dependency closure of a set of classes

-- A set of classes (raw; exported as `ClassesAt q at`).
record ClassSet where
  constructor MkClassSet
  members : TotalMap ClassId ()

classSetFromList : List ClassId -> ClassSet
classSetFromList cs = MkClassSet (mapFromList (map (\c => (c, ())) cs))

inClassSet : ClassId -> ClassSet -> Bool
inClassSet c s = memberMap c s.members

classSetToList : ClassSet -> List ClassId
classSetToList s = mapKeys s.members

||| The classes bound for one evaluation (a constant, a parameter or an outer column).
boundClasses : RegionFacts -> List ClassId
boundClasses f = map (MkClassId . fst) (filter (\(_, b) => not (isFree b)) (mapToList f.bounds))

record DState where
  constructor MkDState
  known : TotalMap Bits32 ()
  waiting : TotalMap Nat Nat

||| Which rules a closure fires: every atom's keys, or the keys of the given atoms alone.
data Firing : Type where
  AllRules : Firing
  KeysOf : TotalMap Bits32 () -> Firing

fires : Firing -> Rule -> Bool
fires AllRules _ = True
fires (KeysOf atoms) r = memberMap r.ruleAtom atoms

mutual
  -- `remaining` bounds the classes not yet known. A pass that learns classes spends one of it, so it never runs out
  -- while a class is left to learn; and the set reached is sound whatever happens, since only fired rules add to it.
  drain : RegionFacts -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
  drain _ _ _ [] st = st
  drain f which remaining (c :: rest) st =
    let (st', learnt) = visit f which c st
     in continue f which remaining rest learnt st'

  continue : RegionFacts -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
  continue f which remaining rest [] st = drain f which remaining rest st
  continue _ _ Z _ _ st = st
  continue f which (S remaining) rest learnt st = drain f which remaining (learnt ++ rest) st

  ||| Counts down every rule waiting on `c`; a rule whose count reaches zero adds its yields.
  visit : RegionFacts -> Firing -> Bits32 -> DState -> (DState, List Bits32)
  visit f which c st = fire (mapGetOr [] c f.rulesOn) st []
    where
      learn : List Bits32 -> DState -> List Bits32 -> (DState, List Bits32)
      learn [] s acc = (s, acc)
      learn (y :: ys) s acc =
        if memberMap y s.known then learn ys s acc else learn ys ({ known $= insertMap y () } s) (y :: acc)

      fire : List Nat -> DState -> List Bits32 -> (DState, List Bits32)
      fire [] s acc = (s, acc)
      fire (r :: rs) s acc =
        case mapGet r s.waiting of
          Found (S Z) =>
            let s' = { waiting $= insertMap r 0 } s
             in case mapGet r f.rules of
                  Found rule =>
                    if fires which rule
                      then let (s'', acc') = learn rule.ruleYields s' acc in fire rs s'' acc'
                      else fire rs s' acc
                  Missing => fire rs s' acc
          Found (S k) => fire rs ({ waiting $= insertMap r k } s) acc
          _ => fire rs s acc

||| Whether a closure starts from the region's bound classes too, or from the given classes alone.
public export
data Seed : Type where
  WithBound : Seed
  GivenOnly : Seed

closeOverFrom : Seed -> RegionFacts -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, r) => fires which r) (mapToList f.rules)
      bound = case seedMode of
                WithBound => boundClasses f
                GivenOnly => []
      seed = distinct (map classRoot start ++ map classRoot bound)
      counts = map (\(i, r) => (i, length r.ruleDeps)) (filter (\(_, r) => not (isNil r.ruleDeps)) rules)
      nullary = concatMap (\(_, r) => if isNil r.ruleDeps then r.ruleYields else []) rules
      initial = distinct (seed ++ nullary)
      st0 = MkDState (mapFromList (map (\c => (c, ())) initial)) (mapFromList counts)
      st = drain f which (cast f.nodeCount) initial st0
   in MkClassSet (mapFromList (map (\c => (MkClassId c, ())) (mapKeys st.known)))

closeOver : RegionFacts -> Firing -> List ClassId -> ClassSet
closeOver = closeOverFrom WithBound

||| Every class the given classes determine, with the bound classes, under the region's keys: the
||| functional-dependency closure (Beeri and Bernstein's counters, linear in the rules' sizes).
determined : RegionFacts -> List ClassId -> ClassSet
determined f start = closeOver f AllRules start

||| Every class the given classes (and, `WithBound`, the bound ones) determine in the join of the atoms `within` alone:
||| the keys of those atoms only (a key of an atom outside the join constrains none of its rows). Bounds of sub-joins read it.
determinedWithin : Seed -> RegionFacts -> (within : List AtomId) -> List ClassId -> ClassSet
determinedWithin seedMode f within start =
  closeOverFrom seedMode f (KeysOf (mapFromList (map (\a => (a.atomIx, ())) within))) start

||| Every class whose value is available from the given classes and the bound ones before a further row is read: those
||| classes alone (a class another atom's key determines counts only once that atom's row is read). An index seek
||| reads it.
available : RegionFacts -> List ClassId -> ClassSet
available f start = classSetFromList (start ++ boundClasses f)

-- ---------------------------------------------------------------------------------------------------------------
-- Logical.Rel's regions

cast32 : Nat -> Bits32
cast32 = cast

||| A view term as the closure's term.
termOfView : ViewTerm -> Term
termOfView (ViewSlot a c) = TSlot (MkSlot (cast32 a) (cast32 c))
termOfView (ViewOuter r c) = TOuter (cast32 r) (cast32 c)
termOfView (ViewConst k True) = TConst (Canonical k)
termOfView (ViewConst k False) = TConst (Syntactic k)
termOfView (ViewParam n t) = TParam n t
termOfView (ViewClaim c) = TClaim (claimsText c) (fieldText c)
-- An application is an opaque term, by its function and its arguments' keys: one application of one function to the
-- same argument terms is one value, but congruence (equal arguments, equal values) fails under PostgreSQL's `=` for
-- functions that see more than a type's equality (numeric 1.0 = 1.00, yet their text and scale differ), so no
-- application joins a class through its arguments until the registry states which functions respect `=`.
termOfView (ViewApp fn args) = TOpaque (termKey (ViewApp fn args))
  where
    mutual
      -- one key per term, every argument framed whole, so two terms share a key exactly when they are one term
      termKey : ViewTerm -> String
      termKey (ViewSlot a c) = "s" ++ show a ++ "." ++ show c
      termKey (ViewOuter r c) = "o" ++ show r ++ "." ++ show c
      termKey (ViewConst k b) = (if b then "C" else "c") ++ framed k
      termKey (ViewParam n t) = "p" ++ framed n ++ framed t
      termKey (ViewClaim c) = "l" ++ framed (claimsText c) ++ framed (fieldText c)
      termKey (ViewApp g bs) = "a" ++ framed g ++ show (length bs) ++ ":" ++ termKeys bs
      termKey (ViewOpaque k) = "x" ++ framed k

      termKeys : List ViewTerm -> String
      termKeys [] = ""
      termKeys (t :: ts) = framed (termKey t) ++ termKeys ts
termOfView (ViewOpaque k) = TOpaque ("x" ++ framed k)

-- Every column of an atom of `n` columns, as one key (none for no column).
wholeHeading : Nat -> List (NonEmpty Bits32)
wholeHeading Z = []
wholeHeading (S n) = [MkNonEmpty 0 (map cast32 (from 1 n))]
  where
    from : Nat -> Nat -> List Nat
    from _ Z = []
    from i (S m) = i :: from (S i) m
||| A view atom as the closure's atom: a relation's rows are distinct (it has a key) and number at most
||| its table's; a rows parameter is a set by construction, so its rows are distinct, keyed by its whole heading, and
||| number its length; a VALUES list's may repeat (nothing compares them) and number exactly the rows it lists; a let
||| binding's without a key and a call's may repeat, sized by their bindings and declarations.
atomOfView : ViewAtom -> RegionAtom
atomOfView v =
  let keys = map (neMap cast32) v.declaredKeys
   in case v.identity of
        OfRelation q => MkRegionAtom (Table q) (cast32 v.arity) keys Distinct Unbounded
        OfLet n => MkRegionAtom (LetBound n) (cast32 v.arity) keys (if isNil keys then Duplicates else Distinct)
                                (LetRows n)
        OfRows p => MkRegionAtom (RowsParam p) (cast32 v.arity) (keys ++ wholeHeading v.arity) Distinct (ParamRows p)
        OfValues k n => MkRegionAtom (ConstantRows k) (cast32 v.arity) keys Duplicates (Rows n)
        OfCall fn k => MkRegionAtom (CallRows fn k) (cast32 v.arity) keys Duplicates (DeclaredRows fn k)

-- The largest position Bits32 holds is 2^32 - 1; a view naming a position past it (never one Logical.Rel builds) is
-- refused, never wrapped onto another column.
past32 : Nat -> Bool
past32 n = n >= 4294967296

mutual
  termPast32 : ViewTerm -> Bool
  termPast32 (ViewSlot a c) = past32 a || past32 c
  termPast32 (ViewOuter r c) = past32 r || past32 c
  termPast32 (ViewApp _ args) = termsPast32 args
  termPast32 _ = False

  termsPast32 : List ViewTerm -> Bool
  termsPast32 [] = False
  termsPast32 (t :: ts) = termPast32 t || termsPast32 ts

viewPast32 : RegionView -> Bool
viewPast32 v =
  past32 (length v.viewAtoms)
    || any (\a => past32 a.arity || any (\k => any past32 (neToList k)) a.declaredKeys) v.viewAtoms
    || termsPast32 (concatMap (\(a, b) => [a, b]) v.equalities ++ v.mentioned)

||| Closes a region view (Logical.Rel's `regionView` of a Join's parts); atom positions are the view's. A view naming
||| a position past Bits32 is refused at the last position.
closeView : RegionView -> Closed
closeView v =
  if viewPast32 v
    then ClosedBad (MkSlot 4294967295 4294967295)
    else closeRegion (MkRegion (map atomOfView v.viewAtoms) (map (\(a, b) => (termOfView a, termOfView b)) v.equalities)
                               (map termOfView v.mentioned))

-- ---------------------------------------------------------------------------------------------------------------
-- The regions of a term, and their facts indexed by the term and the region's path

||| A term as the index of its regions' facts.
public export
whole : {renv, cenv : List Heading} -> {h : Heading} -> Rel renv cenv h -> SomeRel
whole q = MkSomeRel renv cenv h q

||| A structural path from a term `q` to one of its subterms: the term itself, or a child of a node on the path (a
||| grouping's or an order's input, a union's arm, a recursive rule's base or arm, a let's definition or body, a
||| dependent join's left or right side). A region's facts and every proof about it are indexed by `q` and this path,
||| so two passes that reach one region agree by unification, and a proof about one region never serves another.
public export
data RegionAt : (0 q : SomeRel) -> (0 sub : SomeRel) -> Type where
  AtRoot : RegionAt q q
  AtGroupInput : RegionAt q (MkSomeRel renv cenv hd (GroupBy hd r g m)) -> RegionAt q (MkSomeRel renv cenv l r)
  AtOrderInput : RegionAt q (MkSomeRel renv cenv h (OrderLimit o r k l m)) -> RegionAt q (MkSomeRel renv cenv h r)
  AtUnionFirst : RegionAt q (MkSomeRel renv cenv h (FacetUnion a b cs m)) -> RegionAt q (MkSomeRel renv cenv h a)
  AtUnionSecond : RegionAt q (MkSomeRel renv cenv h (FacetUnion a b cs m)) -> RegionAt q (MkSomeRel renv cenv h b)
  AtUnionMore : Elem c cs -> RegionAt q (MkSomeRel renv cenv h (FacetUnion a b cs m)) -> RegionAt q (MkSomeRel renv cenv h c)
  AtFixBase : RegionAt q (MkSomeRel renv cenv h (Fix base arm m)) -> RegionAt q (MkSomeRel renv cenv h base)
  AtFixArm : RegionAt q (MkSomeRel renv cenv h (Fix base arm m)) -> RegionAt q (MkSomeRel (h :: renv) cenv h arm)
  AtLetDef : RegionAt q (MkSomeRel renv cenv h (Let {l} d body m)) -> RegionAt q (MkSomeRel renv cenv l d)
  AtLetBody : RegionAt q (MkSomeRel renv cenv h (Let {l} d body m)) -> RegionAt q (MkSomeRel (l :: renv) cenv h body)
  AtDJoinLeft : RegionAt q (MkSomeRel renv cenv h (DJoin {l} {r} k lt rt o m)) -> RegionAt q (MkSomeRel renv cenv l lt)
  AtDJoinRight : RegionAt q (MkSomeRel renv cenv h (DJoin {l} {r} k lt rt o m)) -> RegionAt q (MkSomeRel renv (l :: cenv) r rt)

||| One atom of the region at `at`: its position, what the region states of it, and its columns' nodes. Made only by the
||| region's own facts, so its position is one of the region's atoms.
export
data AtomAt : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkAtomAt : (position : Bits32) -> RegionAtom -> (offset : Bits32) -> (arity : Bits32) -> AtomAt q at

export
Eq (AtomAt q at) where
  MkAtomAt a _ _ _ == MkAtomAt b _ _ _ = a == b

||| The atom's position in its region (the rule's order).
export
atomPosition : AtomAt q at -> Bits32
atomPosition (MkAtomAt p _ _ _) = p

||| What the region states of the atom: its source, column count, keys, distinctness and size.
export
atomOf : AtomAt q at -> RegionAtom
atomOf (MkAtomAt _ a _ _) = a

||| A term of the region at `at` (a column of one of its atoms, or a term its head states) with its node. Made only by
||| the region's own facts, so it is always one the region interned.
export
data RegionTerm : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkRegionTerm : Term -> (node : Bits32) -> RegionTerm q at

||| The term itself.
export
termOf : RegionTerm q at -> Term
termOf (MkRegionTerm t _) = t

||| The atom's columns, in column order.
export
atomColumns : AtomAt q at -> List (RegionTerm q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c)) (off + c)) (range32 0 n)

||| The closed facts of the region at `at` in `q`: its closure, the terms its head states and its atoms. Made only by
||| `decompose` and `closureAt`.
export
data Facts : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkFacts : RegionFacts -> (heads : List (RegionTerm q at)) -> (atoms : List (AtomAt q at)) -> Facts q at

||| The region's atoms, in the rule's order.
export
atomsOf : Facts q at -> List (AtomAt q at)
atomsOf (MkFacts _ _ as) = as

||| A term of Logical.Rel's view of the region, if the region holds it: every slot of its atoms and every term its
||| selection's equalities or its head state are; a term composed over them (a grouping read through the head, say) is
||| not, and fixes nothing.
public export
data ViewTermIn : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  InRegion : RegionTerm q at -> ViewTermIn q at
  NotInRegion : ViewTermIn q at

export
viewTermIn : Facts q at -> ViewTerm -> ViewTermIn q at
viewTermIn (MkFacts f _ _) v =
  let t = termOfView v in
  case nodeOfTerm f.nodeIndex t of
    Found n => InRegion (MkRegionTerm t n)
    Missing => NotInRegion

||| The terms the region's head states, in head order.
export
headTerms : Facts q at -> List (RegionTerm q at)
headTerms (MkFacts _ hs _) = hs

||| A class of the region at `at`. Made only from that region's facts, so a class of one region is never read against
||| another's.
export
data ClassAt : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkClassAt : ClassId -> ClassAt q at

export
Eq (ClassAt q at) where
  MkClassAt a == MkClassAt b = a == b

export
Ord (ClassAt q at) where
  compare (MkClassAt a) (MkClassAt b) = compare a b

||| The class's number, for a map keyed by the classes of one region.
export
classKey : ClassAt q at -> Bits32
classKey (MkClassAt c) = c.classRoot

||| A set of classes of the region at `at`.
export
data ClassesAt : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkClassesAt : ClassSet -> ClassesAt q at

export
noClasses : ClassesAt q at
noClasses = MkClassesAt (classSetFromList [])

export
classesOf : List (ClassAt q at) -> ClassesAt q at
classesOf cs = MkClassesAt (classSetFromList (map (\(MkClassAt c) => c) cs))

export
memberOf : ClassAt q at -> ClassesAt q at -> Bool
memberOf (MkClassAt c) (MkClassesAt s) = inClassSet c s

export
classesToList : ClassesAt q at -> List (ClassAt q at)
classesToList (MkClassesAt s) = map MkClassAt (classSetToList s)

rawClasses : List (ClassAt q at) -> List ClassId
rawClasses = map (\(MkClassAt c) => c)

||| Why a region has no row: two distinct canonical constants in one class.
export
data Contradiction : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkContradiction : Constant -> Constant -> Contradiction q at

||| A region proved to have no row, with the proof and its atoms: an empty region still runs, and its reads (each
||| table walked, no column bound) still need an index. Made only by the closure, so its atoms are the region's.
export
data EmptyFacts : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkEmptyFacts : (atoms : List RegionAtom) -> (0 why : Contradiction q at) -> EmptyFacts q at

||| The atoms of a region proved empty.
export
emptyAtoms : EmptyFacts q at -> List RegionAtom
emptyAtoms (MkEmptyFacts atoms _) = atoms

||| A region's closure: its facts, or proof it has no row.
public export
data Closure : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  Consistent : Facts q at -> Closure q at
  EmptyRegion : EmptyFacts q at -> Closure q at

||| One region of a term: its path and its closure.
public export
record RegionEntry (0 q : SomeRel) where
  constructor MkRegionEntry
  0 sub : SomeRel
  at : RegionAt q sub
  closure : Closure q at

||| Every region of a term, each with its closure, in one pass.
public export
record Regions (0 q : SomeRel) where
  constructor MkRegions
  regions : List (RegionEntry q)

-- The facts of a closed region, every head term and atom column with its node. The closure interned every one, so a
-- head term it did not intern, or an atom without its column offsets, is an internal error.
closureOf : RegionFacts -> Outcome (Facts q at)
closureOf f =
  andThen (gatherAll headTerm f.region.mentioned) (\hs =>
    if length f.region.atoms /= length f.atomInfos
      then Internal (MkIce "Analysis.Closure: a closed region has a different number of atoms and column offsets")
      else Done (MkFacts f hs (zipWith (\info, atom => MkAtomAt info.atomPos atom info.offset info.infoArity)
                                       f.atomInfos f.region.atoms)))
  where
    headTerm : Term -> Outcome (RegionTerm q at)
    headTerm t = case nodeOfTerm f.nodeIndex t of
      Found n => Done (MkRegionTerm t n)
      Missing => Internal (MkIce "Analysis.Closure: a closed region did not intern a term its head states")

closedOf : List RegionAtom -> Closed -> Outcome (Closure q at)
closedOf _ (ClosedFacts f) = mapOutcome Consistent (closureOf f)
closedOf atoms (ClosedEmpty l r) = Done (EmptyRegion (MkEmptyFacts atoms (MkContradiction l r)))
closedOf _ (ClosedBad sl) =
  Internal (MkIce ("Analysis.Closure: a region names slot " ++ show sl.slotAtom ++ "." ++ show sl.slotCol ++ ", past its atoms"))

closeJoinView : RegionView -> Outcome (Closure q at)
closeJoinView v = closedOf (map atomOfView v.viewAtoms) (closeView v)

||| The closure of one match region of `q`, at its path: for a pass that walks `q` itself (a Join where a rule stands,
||| at `AtRoot` of the Join's own term, or a region a structural walk reaches). The same facts `decompose` gives there.
export
closureAt : (hd : Heading) -> (atoms : Atoms renv cenv out) -> (sel : List (Expr out TyBool))
         -> (p : Proj out (attributes hd)) -> (sb : SetOrBag) -> (m : ThinMask)
         -> (0 at : RegionAt q (MkSomeRel renv cenv hd (Join hd atoms sel p sb m))) -> Outcome (Closure q at)
closureAt hd atoms sel p sb m _ = closeJoinView (regionView atoms sel p)

mutual
  regionsUnder : (0 q : SomeRel) -> (sub : Rel r' c' h') -> RegionAt q (MkSomeRel r' c' h' sub) -> Outcome (List (RegionEntry q))
  regionsUnder q (Join hd atoms sel proj sb m) at =
    mapOutcome (\c => [MkRegionEntry _ at c]) (closureAt hd atoms sel proj sb m at)
  regionsUnder q (GroupBy hd r g m) at = regionsUnder q r (AtGroupInput at)
  regionsUnder q (OrderLimit o r k l m) at = regionsUnder q r (AtOrderInput at)
  regionsUnder q (FacetUnion a b cs m) at =
    andThen (regionsUnder q a (AtUnionFirst at)) (\xs =>
    andThen (regionsUnder q b (AtUnionSecond at)) (\ys =>
    mapOutcome (\zs => xs ++ ys ++ zs) (moreArms q cs (\e => AtUnionMore e at))))
  regionsUnder q (Fix base arm m) at =
    andThen (regionsUnder q base (AtFixBase at)) (\xs => mapOutcome (xs ++) (regionsUnder q arm (AtFixArm at)))
  regionsUnder q (Let d body m) at =
    andThen (regionsUnder q d (AtLetDef at)) (\xs => mapOutcome (xs ++) (regionsUnder q body (AtLetBody at)))
  regionsUnder q (DJoin k l r o m) at =
    andThen (regionsUnder q l (AtDJoinLeft at)) (\xs => mapOutcome (xs ++) (regionsUnder q r (AtDJoinRight at)))

  moreArms : (0 q : SomeRel) -> (cs : List (Rel r' c' h')) -> ({0 c : Rel r' c' h'} -> Elem c cs -> RegionAt q (MkSomeRel r' c' h' c))
          -> Outcome (List (RegionEntry q))
  moreArms q [] _ = Done []
  moreArms q (c :: rest) mk =
    andThen (regionsUnder q c (mk Here)) (\xs => mapOutcome (xs ++) (moreArms q rest (\e => mk (There e))))

||| Every region of `q` with its closure (Logical.Rel's regions, closed). A region naming a slot of no atom of its own
||| (never one Logical.Rel builds) is an internal error.
export
decompose : (q : Rel renv cenv h) -> Outcome (Regions (whole q))
decompose q = mapOutcome MkRegions (regionsUnder (whole q) q AtRoot)

-- ---------------------------------------------------------------------------------------------------------------
-- Queries over a region's facts

classOfNode : RegionFacts -> Bits32 -> ClassId
classOfNode f n = MkClassId (forestRoot f.closed n)

||| A term's class.
export
termClassOf : Facts q at -> RegionTerm q at -> ClassAt q at
termClassOf (MkFacts f _ _) (MkRegionTerm _ n) = MkClassAt (classOfNode f n)

||| The classes of an atom's columns, in column order.
export
columnClasses : Facts q at -> AtomAt q at -> List (ClassAt q at)
columnClasses fs a = map (termClassOf fs) (atomColumns a)

||| Every class the given classes (and the region's bound ones) determine, under its keys.
export
determinedBy : Facts q at -> List (ClassAt q at) -> ClassesAt q at
determinedBy (MkFacts f _ _) cs = MkClassesAt (determined f (rawClasses cs))

||| Every class whose value is available from the given classes and the bound ones before a further row is read
||| (the given and bound classes alone): what an index seek can bind.
export
availableFrom : Facts q at -> List (ClassAt q at) -> ClassesAt q at
availableFrom (MkFacts f _ _) cs = MkClassesAt (available f (rawClasses cs))

||| Every class the given classes determine in the join of `within` alone (those atoms' keys only).
export
determinedWithinAtoms : Seed -> Facts q at -> (within : List (AtomAt q at)) -> List (ClassAt q at) -> ClassesAt q at
determinedWithinAtoms seed (MkFacts f _ _) within cs =
  MkClassesAt (determinedWithin seed f (map (MkAtomId . atomPosition) within) (rawClasses cs))

||| What binds a class for one evaluation.
export
boundOfClass : Facts q at -> ClassAt q at -> Bound
boundOfClass (MkFacts f _ _) (MkClassAt c) = classBound f c

||| The region's bound classes (a constant, a parameter, a claim or an outer column fixes each).
export
boundClassesOf : Facts q at -> List (ClassAt q at)
boundClassesOf (MkFacts f _ _) = map MkClassAt (boundClasses f)

columnsIn : Facts q at -> ClassesAt q at -> AtomAt q at -> List Bits32
columnsIn fs s a =
  map fst (filter (\(_, c) => memberOf c s) (zip (range32 0 (cast (length (columnClasses fs a)))) (columnClasses fs a)))

||| The columns of atom `a` whose values are available from `given` (and the bound classes) before `a` is read: the
||| columns an index seek on `a` can bind by equality.
export
fixedColumns : Facts q at -> (given : List (ClassAt q at)) -> AtomAt q at -> List Bits32
fixedColumns fs given a = columnsIn fs (availableFrom fs given) a

||| The columns of atom `a` that `given` (and the bound classes) determine, under every key.
export
determinedColumns : Facts q at -> (given : List (ClassAt q at)) -> AtomAt q at -> List Bits32
determinedColumns fs given a = columnsIn fs (determinedBy fs given) a

-- ---------------------------------------------------------------------------------------------------------------
-- Proofs about a region, each indexed by the term and the region's path, each with the decision that made it

||| Proof that two terms of the region are equal in every row of it: one class. Made only by `equalTerms`.
export
data EqProof : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> RegionTerm q at -> RegionTerm q at -> Type where
  MkEqProof : EqProof q at a b

public export
data EqDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> RegionTerm q at -> RegionTerm q at -> Type where
  Equal : EqProof q at a b -> EqDecision q at a b
  ||| The region's equalities do not put them in one class.
  NotProvedEqual : EqDecision q at a b

export
equalTerms : Facts q at -> (a : RegionTerm q at) -> (b : RegionTerm q at) -> EqDecision q at a b
equalTerms fs a b = if termClassOf fs a == termClassOf fs b then Equal MkEqProof else NotProvedEqual

||| Proof that two atoms of the region are one row in every row of it (one relation holding each row once, every
||| column in one class). Made only by `sameRowOf`.
export
data SameRow : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> AtomAt q at -> AtomAt q at -> Type where
  MkSameRow : SameRow q at x y

public export
data SameRowDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> AtomAt q at -> AtomAt q at -> Type where
  IsSameRow : SameRow q at x y -> SameRowDecision q at x y
  ||| Different sources, an atom that can hold a row twice, or a column pair in two classes.
  DistinctRows : SameRowDecision q at x y

export
sameRowOf : Facts q at -> (x : AtomAt q at) -> (y : AtomAt q at) -> SameRowDecision q at x y
sameRowOf fs x y =
  case ((atomOf x).distinctRows, (atomOf y).distinctRows) of
    (Distinct, Distinct) =>
      if atomPosition x /= atomPosition y && sourceKey (atomOf x).atomSource == sourceKey (atomOf y).atomSource
           && columnClasses fs x == columnClasses fs y
        then IsSameRow MkSameRow else DistinctRows
    _ => DistinctRows

data Fixing : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  AllFixed : Fixing q at
  Unfixed : AtomAt q at -> Fixing q at

-- The first atom whose row the classes do not fix: one that can hold a row twice, or one with a column outside them.
firstUnfixed : Facts q at -> ClassesAt q at -> List (AtomAt q at) -> Fixing q at
firstUnfixed fs s [] = AllFixed
firstUnfixed fs s (a :: as) =
  case (atomOf a).distinctRows of
    Distinct => if all (\c => memberOf c s) (columnClasses fs a) then firstUnfixed fs s as else Unfixed a
    Duplicates => Unfixed a

||| Proof that the terms `outs` identify a row of the region: no two of its rows agree on them (every atom holds each
||| row once and every column of every atom is determined by them and the bound classes). Made only by `uniqueOutput`.
export
data UniqueOutput : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> List (RegionTerm q at) -> Type where
  MkUniqueOutput : UniqueOutput q at outs

public export
data UniqueDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> List (RegionTerm q at) -> Type where
  IsUnique : UniqueOutput q at outs -> UniqueDecision q at outs
  ||| An atom whose row the terms do not fix (one that can hold a row twice, or a column they do not determine).
  NotUnique : (unfixed : AtomAt q at) -> UniqueDecision q at outs

export
uniqueOutput : Facts q at -> (outs : List (RegionTerm q at)) -> UniqueDecision q at outs
uniqueOutput fs outs =
  case firstUnfixed fs (determinedBy fs (map (termClassOf fs) outs)) (atomsOf fs) of
    AllFixed => IsUnique MkUniqueOutput
    Unfixed a => NotUnique a

||| Proof that ordering by `ts` orders the region's rows totally: rows equal on `ts` are one row (each term's order is
||| total under its type's ordering, C.UTF-8 for text). Made only by `totalOrder`.
export
data TotalOrder : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> List (RegionTerm q at) -> Type where
  MkTotalOrder : TotalOrder q at ts

public export
data OrderDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> List (RegionTerm q at) -> Type where
  IsTotal : TotalOrder q at ts -> OrderDecision q at ts
  ||| An atom two rows equal on `ts` can differ in.
  NotTotal : (unfixed : AtomAt q at) -> OrderDecision q at ts

export
totalOrder : Facts q at -> (ts : List (RegionTerm q at)) -> OrderDecision q at ts
totalOrder fs ts =
  case firstUnfixed fs (determinedBy fs (map (termClassOf fs) ts)) (atomsOf fs) of
    AllFixed => IsTotal MkTotalOrder
    Unfixed a => NotTotal a

||| A key shrunk to a minimal one: each term, left to right, is dropped when the others left determine it.
export
shrinkKey : Facts q at -> List (RegionTerm q at) -> List (RegionTerm q at)
shrinkKey fs ts = go [] ts
  where
    go : List (RegionTerm q at) -> List (RegionTerm q at) -> List (RegionTerm q at)
    go kept [] = reverse kept
    go kept (t :: rest) =
      if memberOf (termClassOf fs t) (determinedBy fs (map (termClassOf fs) (kept ++ rest))) then go kept rest
        else go (t :: kept) rest
