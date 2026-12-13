||| Region facts: the congruence closure of one match region, with key repair.
|||
||| A match region is the conjunctive core of a rule body: its atoms (occurrences of relations, each column a slot), the
||| equalities its selection states, and the constants, parameters, outer (correlated) columns and immutable scalar
||| applications they mention. `closeRegion` computes the least equivalence over those terms that holds the stated
||| equalities and is closed under
|||
|||   - congruence: two applications of one immutable function to equal arguments are equal, and
|||   - key repair: two atoms of one relation whose columns of one key are equal are one row, so every column is equal
|||     (the key is a functional dependency onto the whole heading).
|||
||| The algorithm is Downey, Sethi and Tarjan's (JACM 1980) over the one `DisjointSet` of `Base.Collections`, with a
||| signature table: each user (an application, or one key of one atom) is filed under its signature, its function or
||| key and the labels of its arguments' classes. A class keeps the label of the side with more users when two merge,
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
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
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
||| `TApp fn args` applies an immutable scalar function, named by its canonical key (Scalar.Registry's `fnKey`).
||| `TOpaque key` is any other term (a stable call, a term the analyses do not read), by its expression key: equal keys
||| are one term, and nothing binds it.
public export
data Term : Type where
  TSlot : Slot -> Term
  TConst : Constant -> Term
  TParam : (name : String) -> (tyKey : String) -> Term
  TClaim : (claims : String) -> (field : String) -> Term
  TOuter : (row : Bits32) -> (col : Bits32) -> Term
  TOpaque : (key : String) -> Term
  TApp : (fn : String) -> (args : List Term) -> Term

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
||| key, then its unique constraints, every one immediate; none for a let binding, a rows parameter, a VALUES list or a
||| call).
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

||| A class of the closure, named by its root in the disjoint-set forest.
public export
record ClassId where
  constructor MkClassId
  classRoot : Bits32

export
Eq ClassId where
  MkClassId a == MkClassId b = a == b

export
Ord ClassId where
  compare (MkClassId a) (MkClassId b) = compare a b

-- ---------------------------------------------------------------------------------------------------------------
-- Node keys: terms interned to dense Bits32 node ids

||| The identity of a node: a slot, a constant (its key), a parameter, an outer column, or an application to argument
||| nodes (hash-consed, so one term is one node).
data NodeKey : Type where
  KSlot : Bits32 -> Bits32 -> NodeKey
  KConst : Nat -> String -> NodeKey
  KParam : String -> String -> NodeKey
  KClaim : String -> String -> NodeKey
  KOuter : Bits32 -> Bits32 -> NodeKey
  KOpaque : String -> NodeKey
  KApp : String -> List Bits32 -> NodeKey

keyTag : NodeKey -> Bits8
keyTag (KSlot _ _) = 0
keyTag (KConst _ _) = 1
keyTag (KParam _ _) = 2
keyTag (KClaim _ _) = 3
keyTag (KOuter _ _) = 4
keyTag (KApp _ _) = 5
keyTag (KOpaque _) = 6

thenCompare : Ordering -> Lazy Ordering -> Ordering
thenCompare EQ o = o
thenCompare o _ = o

compareKey : NodeKey -> NodeKey -> Ordering
compareKey (KSlot a b) (KSlot c d) = thenCompare (compare a c) (compare b d)
compareKey (KConst a b) (KConst c d) = thenCompare (compare a c) (compare b d)
compareKey (KParam a b) (KParam c d) = thenCompare (compare a c) (compare b d)
compareKey (KClaim a b) (KClaim c d) = thenCompare (compare a c) (compare b d)
compareKey (KOpaque a) (KOpaque b) = compare a b
compareKey (KOuter a b) (KOuter c d) = thenCompare (compare a c) (compare b d)
compareKey (KApp f xs) (KApp g ys) = thenCompare (compare f g) (compare xs ys)
compareKey x y = compare (keyTag x) (keyTag y)

Eq NodeKey where
  x == y = compareKey x y == EQ

Ord NodeKey where
  compare = compareKey

-- ---------------------------------------------------------------------------------------------------------------
-- Users and signatures

||| What depends on a class's label: an application node, or key `keyCols` of atom `atom`.
data User : Type where
  UApp : (node : Bits32) -> User
  UKey : (atom : Bits32) -> (keyCols : List Bits32) -> User

||| A user's signature: its function or (relation, key) and the labels of its arguments' classes. Two users with one
||| signature denote one value (an application) or one row (an atom key).
data Sig : Type where
  SApp : String -> List Bits32 -> Sig
  SKey : String -> List Bits32 -> List Bits32 -> Sig

compareSig : Sig -> Sig -> Ordering
compareSig (SApp f xs) (SApp g ys) = thenCompare (compare f g) (compare xs ys)
compareSig (SKey r k xs) (SKey s l ys) =
  thenCompare (compare r s) (thenCompare (compare k l) (compare xs ys))
compareSig (SApp _ _) (SKey _ _ _) = LT
compareSig (SKey _ _ _) (SApp _ _) = GT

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

||| An atom as the closure keeps it: its relation, its first slot's node id and its keys.
record AtomInfo where
  constructor MkAtomInfo
  atomPos : Bits32
  infoRel : String
  offset : Bits32
  infoArity : Bits32
  infoKeys : List (List Bits32)

record Interner where
  constructor MkInterner
  nextNode : Bits32
  nodeOf : TotalMap NodeKey Bits32
  keyAt : TotalMap Bits32 NodeKey

data Interned : Type where
  InternedAt : Bits32 -> Interner -> Interned
  BadSlotAt : Slot -> Interned

data InternedAll : Type where
  InternedNodes : List Bits32 -> Interner -> InternedAll
  BadSlotIn : Slot -> InternedAll

fresh : NodeKey -> Interner -> (Bits32, Interner)
fresh k it =
  case mapGet k it.nodeOf of
    Found n => (n, it)
    Missing =>
      let n = it.nextNode
       in (n, MkInterner (n + 1) (insertMap k n it.nodeOf) (insertMap n k it.keyAt))

mutual
  intern : Term -> Interner -> Interned
  intern (TSlot s) it =
    case mapGet (KSlot s.slotAtom s.slotCol) it.nodeOf of
      Found n => InternedAt n it
      Missing => BadSlotAt s
  intern (TConst l) it = let (n, it') = fresh (KConst (constTag l) (constText l)) it in InternedAt n it'
  intern (TParam p t) it = let (n, it') = fresh (KParam p t) it in InternedAt n it'
  intern (TClaim c f) it = let (n, it') = fresh (KClaim c f) it in InternedAt n it'
  intern (TOuter s c) it = let (n, it') = fresh (KOuter s c) it in InternedAt n it'
  intern (TOpaque k) it = let (n, it') = fresh (KOpaque k) it in InternedAt n it'
  intern (TApp fn args) it =
    case internAll args it of
      BadSlotIn s => BadSlotAt s
      InternedNodes ns it' => let (n, it'') = fresh (KApp fn ns) it' in InternedAt n it''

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
mutual
  nodeOfTerm : TotalMap NodeKey Bits32 -> Term -> Lookup Bits32
  nodeOfTerm m (TSlot s) = mapGet (KSlot s.slotAtom s.slotCol) m
  nodeOfTerm m (TConst l) = mapGet (KConst (constTag l) (constText l)) m
  nodeOfTerm m (TParam p t) = mapGet (KParam p t) m
  nodeOfTerm m (TClaim c f) = mapGet (KClaim c f) m
  nodeOfTerm m (TOuter s c) = mapGet (KOuter s c) m
  nodeOfTerm m (TOpaque k) = mapGet (KOpaque k) m
  nodeOfTerm m (TApp fn args) =
    case nodesOfTerms m args of
      Found ns => mapGet (KApp fn ns) m
      Missing => Missing

  nodesOfTerms : TotalMap NodeKey Bits32 -> List Term -> Lookup (List Bits32)
  nodesOfTerms _ [] = Found []
  nodesOfTerms m (t :: ts) =
    case nodeOfTerm m t of
      Missing => Missing
      Found n => mapLookup (n ::) (nodesOfTerms m ts)

-- Slots first: atom i's columns are nodes offset_i .. offset_i + arity_i - 1.
range32 : Bits32 -> Bits32 -> List Bits32
range32 from count = go (cast count) from
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

internAtoms : List RegionAtom -> (List AtomInfo, Interner)
internAtoms atoms = go 0 atoms [] (MkInterner 0 emptyMap emptyMap)
  where
    addSlots : Bits32 -> List Bits32 -> Interner -> Interner
    addSlots _ [] it = it
    addSlots a (c :: cs) it = addSlots a cs (snd (fresh (KSlot a c) it))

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

atomInfoAt : List AtomInfo -> Bits32 -> Lookup AtomInfo
atomInfoAt infos a = indexList (cast a) infos

sigOf : TotalMap Bits32 NodeKey -> List AtomInfo -> Cc -> User -> Lookup Sig
sigOf keys _ cc (UApp n) =
  case mapGet n keys of
    Found (KApp fn args) => Found (SApp fn (map (labelOf cc) args))
    _ => Missing
sigOf _ infos cc (UKey a cols) =
  case atomInfoAt infos a of
    Found info => Found (SKey info.infoRel cols (map (\c => labelOf cc (info.offset + c)) cols))
    Missing => Missing

||| The pairs of nodes two users with one signature make equal.
congruent : List AtomInfo -> User -> User -> List (Bits32, Bits32)
congruent _ (UApp a) (UApp b) = [(a, b)]
congruent infos (UKey a _) (UKey b _) =
  case (atomInfoAt infos a, atomInfoAt infos b) of
    (Found ia, Found ib) => map (\c => (ia.offset + c, ib.offset + c)) (range32 0 ia.infoArity)
    _ => []
congruent _ _ _ = []

||| Files users under their signatures, collecting the pairs each collision makes equal.
file : TotalMap Bits32 NodeKey -> List AtomInfo -> List User -> Cc -> (Cc, List (Bits32, Bits32))
file keys infos us cc0 = go us cc0 []
  where
    go : List User -> Cc -> List (Bits32, Bits32) -> (Cc, List (Bits32, Bits32))
    go [] cc acc = (cc, acc)
    go (u :: rest) cc acc =
      case sigOf keys infos cc u of
        Missing => go rest cc acc
        Found s =>
          case mapGet s cc.table of
            Found other => go rest cc (congruent infos u other ++ acc)
            Missing => go rest ({ table $= insertMap s u } cc) acc

||| Merges two roots: the surviving class keeps the label with more users, and the losing label's users are filed again.
merge : TotalMap Bits32 NodeKey -> List AtomInfo -> Bits32 -> Bits32 -> Cc -> (Cc, List (Bits32, Bits32))
merge keys infos ra rb cc =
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
       in file keys infos lostU cc'

mutual
  ||| Processes pending equalities. `budget` bounds the merges still possible (each merge removes a class); a merge is
  ||| never needed past it, and the state reached is sound in any case (it holds fewer equalities, never false ones).
  propagate : TotalMap Bits32 NodeKey -> List AtomInfo -> (budget : Nat) -> List (Bits32, Bits32) -> Cc -> Cc
  propagate _ _ _ [] cc = cc
  propagate keys infos budget ((a, b) :: rest) cc =
    let ra = rootOf cc a
        rb = rootOf cc b
     in if ra == rb
          then propagate keys infos budget rest cc
          else mergeWithin keys infos budget ra rb rest cc

  mergeWithin : TotalMap Bits32 NodeKey -> List AtomInfo -> Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> Cc -> Cc
  mergeWithin _ _ Z _ _ _ cc = cc
  mergeWithin keys infos (S budget) ra rb rest cc =
    let (cc', new) = merge keys infos ra rb cc
     in propagate keys infos budget (rest ++ new) cc'

-- ---------------------------------------------------------------------------------------------------------------
-- Region facts

||| How a determination rule holds: an immutable application is computed from its arguments (its value is available
||| once theirs are), and a key of an atom fixes the atom's row (its columns are determined, but read only with the row).
data RuleKind : Type where
  ByApplication : RuleKind
  ByKey : (atom : Bits32) -> RuleKind

||| A determination rule over classes: when every class of `deps` is determined, every class of `yields` is.
record Rule where
  constructor MkRule
  ruleKind : RuleKind
  ruleDeps : List Bits32
  ruleYields : List Bits32

||| The closed region. Opaque: read through the functions below.
export
record RegionFacts where
  constructor MkRegionFacts
  region : Region
  nodeIndex : TotalMap NodeKey Bits32
  atomInfos : List AtomInfo
  closed : Forest
  nodeCount : Bits32
  bounds : TotalMap Bits32 Bound
  rules : TotalMap Nat Rule
  rulesOn : TotalMap Bits32 (List Nat)

||| The outcome of closing a region: its facts; or proof that it has no row, two distinct canonical constants in one class; or a
||| slot naming no column of the region (a producer's bug, reported, never dropped).
public export
data Closure : Type where
  Consistent : RegionFacts -> Closure
  Empty : (left : Constant) -> (right : Constant) -> Closure
  BadSlot : Slot -> Closure

boundRank : Bound -> Nat
boundRank (Const _) = 4
boundRank (Param _ _) = 3
boundRank (Claim _ _) = 2
boundRank (Outer _ _) = 1
boundRank Free = 0

data BoundsOutcome : Type where
  BoundsOk : TotalMap Bits32 Bound -> BoundsOutcome
  BoundsClash : Constant -> Constant -> BoundsOutcome

boundOfKey : NodeKey -> Bound
boundOfKey (KConst 0 k) = Const (Canonical k)
boundOfKey (KConst _ k) = Const (Syntactic k)
boundOfKey (KParam p t) = Param p t
boundOfKey (KClaim c f) = Claim c f
boundOfKey (KOuter r c) = Outer r c
boundOfKey _ = Free

||| Each class's binding, from its constant, parameter and outer nodes.
classBounds : (Bits32 -> Bits32) -> List (Bits32, NodeKey) -> BoundsOutcome
classBounds root nodes = go nodes emptyMap
  where
    go : List (Bits32, NodeKey) -> TotalMap Bits32 Bound -> BoundsOutcome
    go [] acc = BoundsOk acc
    go ((n, k) :: rest) acc =
      let b = boundOfKey k
          r = root n
       in case (b, mapGetOr Free r acc) of
            (Free, _) => go rest acc
            (Const (Canonical k), Const (Canonical k')) =>
              if k == k' then go rest acc else BoundsClash (Canonical k') (Canonical k)
            (Const (Canonical k), Const (Syntactic _)) => go rest (insertMap r b acc)
            (new, old) => go rest (if boundRank new > boundRank old then insertMap r new acc else acc)

||| The determination rules: an application is determined by its arguments, and an atom's every column by any key.
rulesOf : (Bits32 -> Bits32) -> List (Bits32, NodeKey) -> List AtomInfo -> List Rule
rulesOf root nodes infos = appRules nodes ++ concatMap keyRules infos
  where
    appRules : List (Bits32, NodeKey) -> List Rule
    appRules [] = []
    appRules ((n, KApp _ args) :: rest) = MkRule ByApplication (distinct (map root args)) [root n] :: appRules rest
    appRules (_ :: rest) = appRules rest

    keyRules : AtomInfo -> List Rule
    keyRules info =
      let cols = distinct (map (\c => root (info.offset + c)) (range32 0 info.infoArity))
       in map (\k => MkRule (ByKey info.atomPos) (distinct (map (\c => root (info.offset + c)) k)) cols) info.infoKeys

indexRules : List Rule -> (TotalMap Nat Rule, TotalMap Bits32 (List Nat))
indexRules rs = go 0 rs emptyMap emptyMap
  where
    addOn : Nat -> List Bits32 -> TotalMap Bits32 (List Nat) -> TotalMap Bits32 (List Nat)
    addOn _ [] m = m
    addOn i (d :: ds) m = addOn i ds (insertMap d (i :: mapGetOr [] d m) m)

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

||| Each node's users: an application uses each of its distinct arguments, and a key of an atom each of its columns.
usersOfNodes : List (Bits32, NodeKey) -> List AtomInfo -> TotalMap Bits32 (Nat, List User)
usersOfNodes nodes infos = foldl add emptyMap (concatMap appUses nodes ++ concatMap keyUses (zip (range32 0 (cast (length infos))) infos))
  where
    appUses : (Bits32, NodeKey) -> List (Bits32, User)
    appUses (n, KApp _ args) = map (\a => (a, UApp n)) (distinct args)
    appUses _ = []

    keyUses : (Bits32, AtomInfo) -> List (Bits32, User)
    keyUses (ix, info) = concatMap (\k => map (\c => (info.offset + c, UKey ix k)) k) info.infoKeys

    add : TotalMap Bits32 (Nat, List User) -> (Bits32, User) -> TotalMap Bits32 (Nat, List User)
    add m (n, u) = let (c, us) = mapGetOr (0, []) n m in insertMap n (S c, u :: us) m

||| Closes interned pairs over the interned region.
closeInterned : Region -> List AtomInfo -> List (Bits32, Bits32) -> Interner -> Closure
closeInterned reg infos pairs it =
  let nodes = mapToList it.keyAt
      uses = usersOfNodes nodes infos
      users = concatMap (\(_, (_, us)) => us) (mapToList uses)
      cc0 = MkCc (newForest it.nextNode) emptyMap uses emptyMap
      (cc1, congruences) = file it.keyAt infos users cc0
      cc = propagate it.keyAt infos (cast it.nextNode) (congruences ++ pairs) cc1
      root = rootOf cc
   in case classBounds root nodes of
        BoundsClash l r => Empty l r
        BoundsOk bs =>
          let (byIx, on) = indexRules (rulesOf root nodes infos)
           in Consistent (MkRegionFacts reg it.nodeOf infos cc.forest it.nextNode bs byIx on)

||| Closes a region (see the module header).
export
closeRegion : Region -> Closure
closeRegion reg =
  case keyPastArity 0 reg.atoms of
    Found s => BadSlot s
    Missing => closeValid
  where
    -- a key column at or past its atom's column count names another atom's slot: the producer's bug, reported
    keyPastArity : Bits32 -> List RegionAtom -> Lookup Slot
    keyPastArity _ [] = Missing
    keyPastArity i (a :: rest) =
      case findFirst (\c => c >= a.arity) (concatMap neToList a.keys) of
        Found c => Found (MkSlot i c)
        Missing => keyPastArity (i + 1) rest

    closeValid : Closure
    closeValid =
      let (infos, it0) = internAtoms reg.atoms
       in case internPairs reg.equalities it0 of
            BadPairs s => BadSlot s
            Pairs pairs it1 =>
              case internAll reg.mentioned it1 of
                BadSlotIn s => BadSlot s
                InternedNodes _ it2 => closeInterned reg infos pairs it2

||| The region with one more equality, closed again (a new equality can make it empty).
export
assumeEq : RegionFacts -> Term -> Term -> Closure
assumeEq f a b = closeRegion ({ equalities $= ((a, b) ::) } f.region)

-- ---------------------------------------------------------------------------------------------------------------
-- Reading the facts

||| The region the facts close.
export
factsRegion : RegionFacts -> Region
factsRegion f = f.region

||| The class of a term the region interned (its equalities' and mentioned terms, and every slot).
export
termClass : RegionFacts -> Term -> Lookup ClassId
termClass f t = mapLookup (\n => MkClassId (forestRoot f.closed n)) (nodeOfTerm f.nodeIndex t)

export
slotClass : RegionFacts -> Slot -> Lookup ClassId
slotClass f s = termClass f (TSlot s)

||| What binds a class for one evaluation.
export
classBound : RegionFacts -> ClassId -> Bound
classBound f (MkClassId r) = mapGetOr Free r f.bounds

||| The atom at an index.
export
atomAt : RegionFacts -> Bits32 -> Lookup RegionAtom
atomAt f a = indexList (cast a) f.region.atoms

export
atomCount : RegionFacts -> Nat
atomCount f = length f.region.atoms

||| The classes of an atom's columns, in column order.
export
atomClasses : RegionFacts -> Bits32 -> Lookup (List ClassId)
atomClasses f a =
  mapLookup (\info => map (\c => MkClassId (forestRoot f.closed (info.offset + c))) (range32 0 info.infoArity))
            (atomInfoAt f.atomInfos a)

||| Proof that two terms are equal in every row of the region. Minted only by `equalTerms`.
export
data EqProof : RegionFacts -> Term -> Term -> Type where
  MkEqProof : EqProof f a b

export
equalTerms : (f : RegionFacts) -> (a : Term) -> (b : Term) -> Lookup (EqProof f a b)
equalTerms f a b =
  case (termClass f a, termClass f b) of
    (Found x, Found y) => if x == y then Found MkEqProof else Missing
    _ => Missing

||| Two distinct atoms that are one row in every row of the region: one relation holding each row once, every column
||| in one class. Self-join elimination reads it.
export
sameRow : RegionFacts -> Bits32 -> Bits32 -> Bool
sameRow f a b =
  case (atomAt f a, atomAt f b, atomClasses f a, atomClasses f b) of
    (Found (MkRegionAtom sa _ _ Distinct _), Found (MkRegionAtom sb _ _ Distinct _), Found ca, Found cb) =>
      a /= b && sourceKey sa == sourceKey sb && ca == cb
    _ => False

||| Proof that two distinct atoms are one row in every row of the region (`sameRow`). Minted only by `sameRowOf`.
export
data SameRow : RegionFacts -> Bits32 -> Bits32 -> Type where
  MkSameRow : SameRow f a b

export
sameRowOf : (f : RegionFacts) -> (a : Bits32) -> (b : Bits32) -> Lookup (SameRow f a b)
sameRowOf f a b = if sameRow f a b then Found MkSameRow else Missing

-- ---------------------------------------------------------------------------------------------------------------
-- Determination: the functional-dependency closure of a set of classes

||| A set of classes.
public export
record ClassSet where
  constructor MkClassSet
  members : TotalMap ClassId ()

export
classSetFromList : List ClassId -> ClassSet
classSetFromList cs = MkClassSet (mapFromList (map (\c => (c, ())) cs))

export
inClassSet : ClassId -> ClassSet -> Bool
inClassSet c s = memberMap c s.members

export
classSetToList : ClassSet -> List ClassId
classSetToList s = mapKeys s.members

||| The classes bound for one evaluation (a constant, a parameter or an outer column).
export
boundClasses : RegionFacts -> List ClassId
boundClasses f = map (MkClassId . fst) (filter (\(_, b) => not (isFree b)) (mapToList f.bounds))

record DState where
  constructor MkDState
  known : TotalMap Bits32 ()
  waiting : TotalMap Nat Nat

||| Which rules a closure fires: every rule (what the classes determine), or applications alone (what can be computed
||| from them before any further row is read).
data Firing : Type where
  AllRules : Firing
  ApplicationsOnly : Firing
  KeysOf : TotalMap Bits32 () -> Firing

fires : Firing -> RuleKind -> Bool
fires AllRules _ = True
fires _ ByApplication = True
fires ApplicationsOnly (ByKey _) = False
fires (KeysOf atoms) (ByKey a) = memberMap a atoms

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
                    if fires which rule.ruleKind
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
  let rules = filter (\(_, r) => fires which r.ruleKind) (mapToList f.rules)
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

||| Every class the given classes determine, with the bound classes, under the region's keys and applications: the
||| functional-dependency closure (Beeri and Bernstein's counters, linear in the rules' sizes).
export
determined : RegionFacts -> List ClassId -> ClassSet
determined f start = closeOver f AllRules start

||| Every class the given classes (and, `WithBound`, the bound ones) determine in the join of the atoms `within` alone: applications, and the keys of
||| those atoms only (a key of an atom outside the join constrains none of its rows). Bounds of sub-joins read it.
export
determinedWithin : Seed -> RegionFacts -> (within : List AtomId) -> List ClassId -> ClassSet
determinedWithin seedMode f within start =
  closeOverFrom seedMode f (KeysOf (mapFromList (map (\a => (a.atomIx, ())) within))) start

||| Every class whose value is available from the given classes and the bound ones: closed under applications only, so
||| a class another atom's key determines counts only once that atom's row is read. An index seek reads it.
export
available : RegionFacts -> List ClassId -> ClassSet
available f start = closeOver f ApplicationsOnly start

||| Whether a set of classes determines every column of every atom, every atom holding each row once (so one row of
||| the region per value of the set).
export
determinesAllAtoms : RegionFacts -> ClassSet -> Bool
determinesAllAtoms f s =
  all (\a => distinctAtom a && lookupOr False (mapLookup (all (\c => inClassSet c s)) (atomClasses f a)))
      (range32 0 (cast (atomCount f)))
  where
    -- an atom that can hold one row twice has two region rows agreeing on every class
    distinctAtom : Bits32 -> Bool
    distinctAtom a = case atomAt f a of
                       Found (MkRegionAtom _ _ _ Distinct _) => True
                       _ => False

classesOfTerms : RegionFacts -> List Term -> Lookup (List ClassId)
classesOfTerms _ [] = Found []
classesOfTerms f (t :: ts) =
  case termClass f t of
    Missing => Missing
    Found c => mapLookup (c ::) (classesOfTerms f ts)

||| Proof that the terms `outs` identify a row of the region: no two of its rows agree on them. Minted only by
||| `uniqueOutput`.
export
data UniqueOutput : RegionFacts -> List Term -> Type where
  MkUniqueOutput : UniqueOutput f outs

export
uniqueOutput : (f : RegionFacts) -> (outs : List Term) -> Lookup (UniqueOutput f outs)
uniqueOutput f outs =
  case classesOfTerms f outs of
    Missing => Missing
    Found cs => if determinesAllAtoms f (determined f cs) then Found MkUniqueOutput else Missing

||| Proof that ordering by `ts` orders the region's rows totally: rows equal on `ts` are one row. Minted only by
||| `totalOrder`. (The comparison of each term is total under its type's ordering, C.UTF-8 for text; the producer of
||| the order states it.)
export
data TotalOrder : RegionFacts -> List Term -> Type where
  MkTotalOrder : TotalOrder f ts

export
totalOrder : (f : RegionFacts) -> (ts : List Term) -> Lookup (TotalOrder f ts)
totalOrder f ts =
  case classesOfTerms f ts of
    Missing => Missing
    Found cs => if determinesAllAtoms f (determined f cs) then Found MkTotalOrder else Missing

||| Proof that the region has at most one row per evaluation: its bound classes determine every atom.
export
atMostOneRow : (f : RegionFacts) -> Lookup (UniqueOutput f [])
atMostOneRow f = uniqueOutput f []

||| A key shrunk to a minimal one: each term, left to right, is dropped when the others left determine it.
export
shrinkKey : RegionFacts -> List Term -> List Term
shrinkKey f ts = go [] (map (\t => (t, termClass f t)) ts)
  where
    -- the classes of the terms the region interned (a term it did not intern is kept and determines nothing)
    known : List (Term, Lookup ClassId) -> List ClassId
    known = concatMap (\(_, l) => lookupElim [] (\c => [c]) l)

    go : List (Term, Lookup ClassId) -> List (Term, Lookup ClassId) -> List Term
    go kept [] = map fst (reverse kept)
    go kept ((t, Missing) :: rest) = go ((t, Missing) :: kept) rest
    go kept ((t, Found c) :: rest) =
      if inClassSet c (determined f (known kept ++ known rest)) then go kept rest else go ((t, Found c) :: kept) rest

-- ---------------------------------------------------------------------------------------------------------------
-- Logical.Rel's regions

cast32 : Nat -> Bits32
cast32 = cast

||| A view term as the closure's term.
export
termOfView : ViewTerm -> Term
termOfView (ViewSlot a c) = TSlot (MkSlot (cast32 a) (cast32 c))
termOfView (ViewOuter r c) = TOuter (cast32 r) (cast32 c)
termOfView (ViewConst k True) = TConst (Canonical k)
termOfView (ViewConst k False) = TConst (Syntactic k)
termOfView (ViewParam n t) = TParam n t
termOfView (ViewClaim c f) = TClaim c f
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
      termKey (ViewClaim c f) = "l" ++ framed c ++ framed f
      termKey (ViewApp g bs) = "a" ++ framed g ++ show (length bs) ++ ":" ++ termKeys bs
      termKey (ViewOpaque k) = "x" ++ framed k

      termKeys : List ViewTerm -> String
      termKeys [] = ""
      termKeys (t :: ts) = framed (termKey t) ++ termKeys ts
termOfView (ViewOpaque k) = TOpaque ("x" ++ framed k)

||| A view atom as the closure's atom: a relation's rows are distinct (it has a key) and number at most
||| its table's; a VALUES list's may repeat (nothing compares them) and are counted as a table's until the view carries
||| their number; a let binding's without a key, a rows parameter's and a call's may repeat, sized by their bindings and declarations.
atomOfView : ViewAtom -> RegionAtom
atomOfView v =
  let keys = map (neMap cast32) v.declaredKeys
   in case v.identity of
        OfRelation q => MkRegionAtom (Table q) (cast32 v.arity) keys Distinct Unbounded
        OfLet n => MkRegionAtom (LetBound n) (cast32 v.arity) keys (if isNil keys then Duplicates else Distinct)
                                (LetRows n)
        OfRows p => MkRegionAtom (RowsParam p) (cast32 v.arity) keys Duplicates (ParamRows p)
        OfValues k => MkRegionAtom (ConstantRows k) (cast32 v.arity) keys Duplicates Unbounded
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
||| a position past Bits32 is `BadSlot` at the last position.
export
closeView : RegionView -> Closure
closeView v =
  if viewPast32 v
    then BadSlot (MkSlot 4294967295 4294967295)
    else closeRegion (MkRegion (map atomOfView v.viewAtoms) (map (\(a, b) => (termOfView a, termOfView b)) v.equalities)
                               (map termOfView v.mentioned))

mutual
  ||| Every match region of a term, nested and correlated ones included, as views.
  export
  regionsOf : Rel renv cenv h -> List RegionView
  regionsOf (Join _ atoms sel proj _ _) = [regionView atoms sel proj]
  regionsOf (GroupBy _ r _ _) = regionsOf r
  regionsOf (OrderLimit _ r _ _ _) = regionsOf r
  regionsOf (FacetUnion a b cs _) = regionsOf a ++ regionsOf b ++ regionsOfAll cs
  regionsOf (Fix base arm _) = regionsOf base ++ regionsOf arm
  regionsOf (Let bound body _) = regionsOf bound ++ regionsOf body
  regionsOf (DJoin _ l r _ _) = regionsOf l ++ regionsOf r

  regionsOfAll : List (Rel renv cenv h) -> List RegionView
  regionsOfAll [] = []
  regionsOfAll (r :: rs) = regionsOf r ++ regionsOfAll rs
