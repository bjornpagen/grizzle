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
||| (Beeri and Bernstein 1979) what a set of classes determines; `UniqueOutput`, key shrinking and
||| `sameRow` are read from that. Every proof term here has a private constructor: only this module mints it.
|||
||| The region is this module's input contract; `regionOf` reads a Join's typed atoms, selection and head into it.
module Grizzle.Analysis.Closure

import Data.List
import Data.List.Elem
import Grizzle.Refusal
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The region

||| A constant at its type. `Canonical` constants are their value's class under their type's equality operator (two
||| `Canonical` constants of one type are equal exactly when their literals are, `Expr.litIdentity`'s ValueClass);
||| `Syntactic` ones are the literal as written only (numeric 1.0 and 1.00 are two literals, one value), so two of them
||| in one class prove nothing. `Empty` rests on `Canonical` constants alone.
public export
data Constant : Type where
  Canonical : ScalarTy -> Literal -> Constant
  Syntactic : ScalarTy -> Literal -> Constant


constTag : Constant -> Nat
constTag (Canonical _ _) = 0
constTag (Syntactic _ _) = 1

export
Eq Constant where
  Canonical t a == Canonical u b = t == u && a == b
  Syntactic t a == Syntactic u b = t == u && a == b
  _ == _ = False

export
Ord Constant where
  compare (Canonical t a) (Canonical u b) = thenCompare (compare t u) (compare a b)
  compare (Syntactic t a) (Syntactic u b) = thenCompare (compare t u) (compare a b)
  compare x y = compare (constTag x) (constTag y)

||| Column `slotCol` of the `slotAtom`-th atom of the region, and its node: the atom's first node (its earlier atoms'
||| columns, counted in rule order) plus the column, the node interning gives it (`internAtoms` numbers the slots first,
||| in that order), so a slot is interned without a lookup. A slot is made only from a typed column of the region's
||| own atoms (`slotTerm`), so it names a column the region has.
public export
record Slot where
  constructor MkSlot
  slotAtom : Bits32
  slotCol : Bits32
  slotNode : Bits32

Eq Slot where
  s == t = s.slotAtom == t.slotAtom && s.slotCol == t.slotCol

Ord Slot where
  compare s t = thenCompare (compare s.slotAtom t.slotAtom) (compare s.slotCol t.slotCol)

||| What fixes a term to one value for one evaluation of the region: a constant, a program parameter (by its name and
||| type), a claim (its claims' qualified name and its field) or column `col` of the correlated outer row `row`. A
||| class's binding (`Bound`) is one of these too.
public export
data Fixed : Type where
  FConst : Constant -> Fixed
  FParam : (name : String) -> ScalarTy -> Fixed
  FClaim : (claims : QualName) -> (field : UserName) -> Fixed
  FOuter : (row : Bits32) -> (col : Bits32) -> Fixed

||| The order in which a class takes its binding when it holds several: a constant first, then a parameter, a claim and
||| an outer column, so `Ord Fixed` compares by it first.
fixedRank : Fixed -> Nat
fixedRank (FConst _) = 4
fixedRank (FParam _ _) = 3
fixedRank (FClaim _ _) = 2
fixedRank (FOuter _ _) = 1

fixedCompare : Fixed -> Fixed -> Ordering
fixedCompare (FConst a) (FConst b) = compare a b
fixedCompare (FParam a b) (FParam c d) = thenCompare (compare a c) (compare b d)
fixedCompare (FClaim a b) (FClaim c d) = thenCompare (compare a c) (compare b d)
fixedCompare (FOuter a b) (FOuter c d) = thenCompare (compare a c) (compare b d)
fixedCompare x y = compare (fixedRank y) (fixedRank x)

Eq Fixed where
  x == y = fixedCompare x y == EQ

Ord Fixed where
  compare = fixedCompare

||| A term of the region: a slot, a fixed term, or any other term (`TOpaque`: a function application, a term the
||| analyses do not read) by its view, which nothing binds. Two terms are one exactly when they are structurally equal.
||| An application is never congruent: PostgreSQL's `=` is not identity (numeric 1.0 = 1.00, yet their text and scale
||| differ), so equal arguments do not make equal values; one application of one function to the same argument terms
||| is still one term.
public export
data Term : Type where
  TSlot : Slot -> Term
  TFixed : Fixed -> Term
  TOpaque : ViewTerm -> Term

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
||| function's declared row bound). Bounds resolves the last two.
public export
data AtomSize : Type where
  Rows : Nat -> AtomSize
  ParamRows : (source : RowsSource) -> AtomSize
  Unbounded : AtomSize
  LetRows : (position : Nat) -> AtomSize
  DeclaredRows : (fn : String) -> AtomSize

||| What an atom reads: a stored relation's table, a derived relation (by its name: no table holds its rows), a let binding (by its environment position), a rows
||| parameter (by name), a constant relation (by its rows) or a call (by its function and its arguments' keys).
public export
data AtomSource : Type where
  Table : QualName -> AtomSource
  Derived : QualName -> AtomSource
  LetBound : Nat -> AtomSource
  RowsParam : RowsSource -> AtomSource
  ConstantRows : List (List Literal) -> AtomSource
  CallRows : (fn : String) -> List NamedKey -> AtomSource
  ||| A set-returning builtin's rows, by its atom's place in its region (no two builtins are one source).
  BuiltinRowsAt : (atom : Nat) -> AtomSource

sourceTag : AtomSource -> Nat
sourceTag (Table _) = 0
sourceTag (LetBound _) = 1
sourceTag (RowsParam _) = 2
sourceTag (ConstantRows _) = 3
sourceTag (CallRows _ _) = 4
sourceTag (Derived _) = 5
sourceTag (BuiltinRowsAt _) = 6

sourceCompare : AtomSource -> AtomSource -> Ordering
sourceCompare (Table q) (Table r) = compare q r
sourceCompare (Derived q) (Derived r) = compare q r
sourceCompare (LetBound n) (LetBound m) = compare n m
sourceCompare (RowsParam p) (RowsParam q) = compare p q
sourceCompare (ConstantRows a) (ConstantRows b) = compare a b
sourceCompare (CallRows f a) (CallRows g b) = thenCompare (compare f g) (compare a b)
sourceCompare (BuiltinRowsAt a) (BuiltinRowsAt b) = compare a b
sourceCompare x y = compare (sourceTag x) (sourceTag y)

||| Sources by what they read: two atoms read one relation exactly when their sources are equal.
export
Eq AtomSource where
  x == y = sourceCompare x y == EQ

export
Ord AtomSource where
  compare = sourceCompare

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

||| What binds a class for one evaluation of the region: a fixed term, or nothing. A class holding several fixed terms
||| takes the first of a constant, a parameter, a claim and an outer column (`fixedRank`); any of them fixes the class
||| to one value per evaluation.
public export
data Bound : Type where
  Free : Bound
  BoundBy : Fixed -> Bound

-- A class of the closure, named by its root in the disjoint-set forest (raw; exported as `ClassAt q at`).
record ClassId where
  constructor MkClassId
  classRoot : Bits32

Eq ClassId where
  MkClassId a == MkClassId b = a == b

Ord ClassId where
  compare (MkClassId a) (MkClassId b) = compare a b

-- ---------------------------------------------------------------------------------------------------------------
-- Node keys: terms interned to dense Bits32 node ids, by their own order, so one term is one node

termRank : Term -> Nat
termRank (TSlot _) = 0
termRank (TFixed _) = 1
termRank (TOpaque _) = 2

compareTerm : Term -> Term -> Ordering
compareTerm (TSlot a) (TSlot b) = compare a b
compareTerm (TFixed a) (TFixed b) = compare a b
compareTerm (TOpaque a) (TOpaque b) = compare a b
compareTerm x y = compare (termRank x) (termRank y)

Eq Term where
  x == y = compareTerm x y == EQ

Ord Term where
  compare = compareTerm

||| An atom as the closure keeps it: its relation, its first slot's node id and its keys.
record AtomInfo where
  constructor MkAtomInfo
  atomPos : Bits32
  infoRel : AtomSource
  offset : Bits32
  infoArity : Bits32
  infoKeys : List (List Bits32)
  infoAtom : RegionAtom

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
  sigRel : AtomSource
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

fresh : Term -> Interner -> (Bits32, Interner)
fresh k it =
  case mapGet k it.nodeOf of
    Found n => (n, it)
    Missing =>
      let n = it.nextNode
       in (n, MkInterner (n + 1) (insertMap k n it.nodeOf))

-- A slot is interned with its atom, at the node it carries; any other term on first sight.
intern : Term -> Interner -> (Bits32, Interner)
intern (TSlot s) it = (s.slotNode, it)
intern t it = fresh t it

-- Each term with its node.
internAll : List Term -> Interner -> (List (Term, Bits32), Interner)
internAll [] it = ([], it)
internAll (t :: ts) it =
  let (n, it') = intern t it
      (ns, it'') = internAll ts it' in
  ((t, n) :: ns, it'')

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
    addSlots a (c :: cs) it = addSlots a cs (snd (fresh (TSlot (MkSlot a c it.nextNode)) it))

    go : Bits32 -> List RegionAtom -> List AtomInfo -> Interner -> (List AtomInfo, Interner)
    go _ [] acc it = (reverse acc, it)
    go i (atom@(MkRegionAtom src n ks _ _) :: rest) acc it =
      let off = it.nextNode
          it' = addSlots i (range32 0 n) it
       in go (i + 1) rest (MkAtomInfo i src off n (map neToList ks) atom :: acc) it'

-- ---------------------------------------------------------------------------------------------------------------
-- The closure state

record Cc where
  constructor MkCc
  forest : DisjointSet
  labelOfRoot : TotalMap Bits32 Bits32
  usersOf : TotalMap Bits32 (Nat, List User)
  table : TotalMap Sig User

rootOf : Cc -> Bits32 -> Bits32
rootOf cc n = classRoot n cc.forest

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
      let (newRoot, forest') = unionClasses ra rb cc.forest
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
  ||| Each term the region mentions, in order, with the node interning gave it.
  headNodes : List (Term, Bits32)
  closed : DisjointSet
  nodeCount : Bits32
  bounds : TotalMap Bits32 Fixed
  rules : List (Nat, Rule)
  rulesOn : TotalMap Bits32 (List (Nat, Rule))

||| The outcome of closing a region: its facts; or proof that it has no row, two distinct canonical constants in one class; or a
||| key of an atom naming a column past its arity (a producer's bug, reported, never dropped: keys are positions until the
||| schema types them).
data Closed : Type where
  ClosedFacts : RegionFacts -> Closed
  ClosedEmpty : (left : Constant) -> (right : Constant) -> Closed
  KeyPastArity : (atom : Bits32) -> (col : Bits32) -> Closed

data BoundsOutcome : Type where
  BoundsOk : TotalMap Bits32 Fixed -> BoundsOutcome
  BoundsClash : Constant -> Constant -> BoundsOutcome

||| Each class's binding, from its fixed nodes: the first of a constant, a parameter, a claim and an outer column
||| (`fixedRank`), a canonical constant before a syntactic one; two canonical constants of one class that differ make
||| the region empty.
classBounds : (Bits32 -> Bits32) -> List (Bits32, Term) -> BoundsOutcome
classBounds root nodes = go nodes emptyMap
  where
    go : List (Bits32, Term) -> TotalMap Bits32 Fixed -> BoundsOutcome
    go [] acc = BoundsOk acc
    go ((n, TFixed new) :: rest) acc =
      let r = root n
       in case (new, lookupMap r acc) of
            (_, Missing) => go rest (insertMap r new acc)
            (FConst k@(Canonical _ _), Found (FConst k'@(Canonical _ _))) =>
              if k == k' then go rest acc else BoundsClash k' k
            (FConst (Canonical _ _), Found (FConst (Syntactic _ _))) => go rest (insertMap r new acc)
            (_, Found old) => go rest (if fixedRank new > fixedRank old then insertMap r new acc else acc)
    go (_ :: rest) acc = go rest acc

||| The determination rules: an atom's every column by any of its keys.
rulesOf : (Bits32 -> Bits32) -> List AtomInfo -> List Rule
rulesOf root infos = concatMap keyRules infos
  where
    keyRules : AtomInfo -> List Rule
    keyRules info =
      let cols = distinct (map (\c => root (info.offset + c)) (range32 0 info.infoArity))
       in map (\k => MkRule info.atomPos (distinct (map (\c => root (info.offset + c)) k)) cols) info.infoKeys

||| The rules numbered, and each class's rules waiting on it (the rule beside its number, so no rule is looked up again).
indexRules : List Rule -> (List (Nat, Rule), TotalMap Bits32 (List (Nat, Rule)))
indexRules rs = go 0 rs [] emptyMap
  where
    addOn : (Nat, Rule) -> List Bits32 -> TotalMap Bits32 (List (Nat, Rule)) -> TotalMap Bits32 (List (Nat, Rule))
    addOn _ [] m = m
    addOn ir (d :: ds) m = addOn ir ds (insertMap d (ir :: entriesAt d m) m)

    go : Nat -> List Rule -> List (Nat, Rule) -> TotalMap Bits32 (List (Nat, Rule))
      -> (List (Nat, Rule), TotalMap Bits32 (List (Nat, Rule)))
    go _ [] acc on = (reverse acc, on)
    go i (r :: rest) acc on = go (S i) rest ((i, r) :: acc) (addOn (i, r) r.ruleDeps on)

internPairs : List (Term, Term) -> Interner -> (List (Bits32, Bits32), Interner)
internPairs [] it = ([], it)
internPairs ((l, r) :: rest) it =
  let (a, it') = intern l it
      (b, it'') = intern r it'
      (ps, itN) = internPairs rest it'' in
  ((a, b) :: ps, itN)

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
closeInterned : Region -> List AtomInfo -> List (Term, Bits32) -> List (Bits32, Bits32) -> Interner -> Closed
closeInterned reg infos heads pairs it =
  let nodes = map (\(t, n) => (n, t)) (mapToList it.nodeOf)
      users = keyUsers infos
      cc0 = MkCc disjointSet emptyMap (usersOfNodes users) emptyMap
      (cc1, congruences) = file users cc0
      cc = propagate (cast it.nextNode) (congruences ++ pairs) cc1
      root = rootOf cc
   in case classBounds root nodes of
        BoundsClash l r => ClosedEmpty l r
        BoundsOk bs =>
          let (byIx, on) = indexRules (rulesOf root infos)
           in ClosedFacts (MkRegionFacts reg it.nodeOf infos heads cc.forest it.nextNode bs byIx on)

||| Closes a region (see the module header).
closeRegion : Region -> Closed
closeRegion reg =
  case keyPastArity 0 reg.atoms of
    Found (a, c) => KeyPastArity a c
    Missing => closeValid
  where
    -- a key column at or past its atom's column count names another atom's slot: the producer's bug, reported
    keyPastArity : Bits32 -> List RegionAtom -> Lookup (Bits32, Bits32)
    keyPastArity _ [] = Missing
    keyPastArity i (a :: rest) =
      case findFirst (\c => c >= a.arity) (concatMap neToList a.keys) of
        Found c => Found (i, c)
        Missing => keyPastArity (i + 1) rest

    -- slots, then the head's terms, then the equalities' others
    closeValid : Closed
    closeValid =
      let (infos, it0) = internAtoms reg.atoms
          (heads, it1) = internAll reg.mentioned it0
          (pairs, it2) = internPairs reg.equalities it1 in
      closeInterned reg infos heads pairs it2

-- ---------------------------------------------------------------------------------------------------------------
-- Reading the facts

||| What binds a class for one evaluation.
classBound : RegionFacts -> ClassId -> Bound
classBound f (MkClassId r) = case lookupMap r f.bounds of { Found x => BoundBy x; Missing => Free }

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
boundClasses f = map MkClassId (mapKeys f.bounds)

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

      fire : List (Nat, Rule) -> DState -> List Bits32 -> (DState, List Bits32)
      fire [] s acc = (s, acc)
      fire ((r, rule) :: rs) s acc =
        case mapGet r s.waiting of
          Found (S Z) =>
            let s' = { waiting $= insertMap r 0 } s in
            if fires which rule
              then let (s'', acc') = learn rule.ruleYields s' acc in fire rs s'' acc'
              else fire rs s' acc
          Found (S k) => fire rs ({ waiting $= insertMap r k } s) acc
          _ => fire rs s acc

||| Whether a closure starts from the region's bound classes too, or from the given classes alone.
public export
data Seed : Type where
  WithBound : Seed
  GivenOnly : Seed

closeOverFrom : Seed -> RegionFacts -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, r) => fires which r) f.rules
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

||| A literal at its type as the closure's constant, by what its key identifies there.
constantOf : ScalarTy -> Literal -> Constant
constantOf t v = case litIdentity t v of
  ValueClass   => Canonical t v
  SpellingOnly => Syntactic t v

||| A view term read as the closure reads a term given from outside the region's own walk (`viewTermIn`): a column of
||| an atom, by its rule position and column, which the region's atoms decide; or any other term.
data ViewRead : Type where
  SlotRead : (atom : Nat) -> (col : Nat) -> ViewRead
  TermRead : Term -> ViewRead

||| A view term as the closure reads it. An application is an opaque term, by its function and its arguments' views:
||| one application of one function to the same argument terms is one value, but congruence (equal arguments, equal
||| values) fails under PostgreSQL's `=` for functions that see more than a type's equality (numeric 1.0 = 1.00, yet
||| their text and scale differ), so no application joins a class through its arguments until the registry states
||| which functions respect `=`.
readView : ViewTerm -> ViewRead
readView (ViewSlot a c) = SlotRead a c
readView (ViewOuter r c) = TermRead (TFixed (FOuter (cast32 r) (cast32 c)))
readView (ViewConst ValueClass t v) = TermRead (TFixed (FConst (Canonical t v)))
readView (ViewConst SpellingOnly t v) = TermRead (TFixed (FConst (Syntactic t v)))
readView (ViewParam n t) = TermRead (TFixed (FParam n t))
readView (ViewClaim c) = TermRead (TFixed (FClaim (claimDeclaration c) (claimField c)))
readView v@(ViewApp _ _ _ _) = TermRead (TOpaque v)
readView v@(ViewOpaque _) = TermRead (TOpaque v)

||| The columns of a region's atoms, counted: the first node of the next atom (rule order).
atomsWidth : Atoms renv cenv out -> Bits32
atomsWidth AtomsNil = 0
atomsWidth (AtomsSnoc rest a) = atomsWidth rest + atomWidth (atomHeadingOf a)
  where
    atomWidth : HeadingOf h -> Bits32
    atomWidth (MkHeadingOf h) = cast32 (length (attributes h))
atomsWidth (AtomsBuiltin rest b hd) = atomsWidth rest + cast32 (builtinArity b)

||| The term of row `pos`, column `col` of a region's row context: a column of one of its atoms (row 0 is the last
||| atom in rule order), with the node its atom's earlier atoms place it at, or a column of a correlated outer row.
||| Walked on the atoms themselves, so a row of the context is an atom or an outer row, never neither.
slotTerm : Atoms renv cenv out -> (pos : Nat) -> (col : Nat) -> Term
slotTerm AtomsNil           pos   col = TFixed (FOuter (cast32 pos) (cast32 col))
slotTerm (AtomsSnoc rest _) Z     col =
  TSlot (MkSlot (cast32 (atomsCount rest)) (cast32 col) (atomsWidth rest + cast32 col))
slotTerm (AtomsSnoc rest _) (S k) col = slotTerm rest k col
slotTerm (AtomsBuiltin rest _ hd) Z     col =
  TSlot (MkSlot (cast32 (atomsCount rest)) (cast32 col) (atomsWidth rest + cast32 col))
slotTerm (AtomsBuiltin rest _ hd) (S k) col = slotTerm rest k col

||| A typed scalar term of a region as the closure's term: a column by its row in the region's row context, a literal,
||| a parameter and a claim as fixed terms, any other term opaque by its view.
termOfExpr : Atoms renv cenv out -> Expr out tp -> Term
termOfExpr atoms (ECol r c)    = slotTerm atoms (rowPos r) (colPos c)
termOfExpr _     (ELit t v)    = TFixed (FConst (constantOf t v))
termOfExpr _     (EParam nm t) = TFixed (FParam nm t)
termOfExpr _     (EClaim c)    = TFixed (FClaim (claimDeclaration c) (claimField c))
termOfExpr atoms e             = TOpaque (viewTerm (atomsCount atoms) e)

||| The equalities a region's conjuncts state (`Logical.Rel.equalityRead`), in order.
equalitiesOf : Atoms renv cenv out -> List (Expr out TyBool) -> List (Term, Term)
equalitiesOf _ [] = []
equalitiesOf atoms (c :: cs) = case equalityRead c of
  EqualityOf a b => (termOfExpr atoms a, termOfExpr atoms b) :: equalitiesOf atoms cs
  NotAnEquality  => equalitiesOf atoms cs

||| The terms a region's head states, in attribute order.
headTermsOf : Atoms renv cenv out -> Proj out fs -> List Term
headTermsOf _ ProjNil = []
headTermsOf atoms (ProjCons e rest) = termOfExpr atoms e :: headTermsOf atoms rest

-- Every column of an atom of `n` columns, as one key (none for no column).
wholeHeading : Nat -> List (NonEmpty Bits32)
wholeHeading Z = []
wholeHeading (S n) = [MkNonEmpty 0 (map cast32 (from 1 n))]
  where
    from : Nat -> Nat -> List Nat
    from _ Z = []
    from i (S m) = i :: from (S i) m
||| A view atom as the closure's atom: a relation's rows are distinct (it has a key) and number at most
||| its table's (a derived relation's, its body's); a rows parameter is a set by construction, so its rows are distinct, keyed by its whole heading, and
||| number its length; a VALUES list's may repeat (nothing compares them) and number exactly the rows it lists; a let
||| binding's without a key and a call's may repeat, sized by their bindings and declarations.
atomOfView : ViewAtom -> RegionAtom
atomOfView v =
  let keys = map (neMap cast32) v.declaredKeys
   in case v.identity of
        OfRelation q => MkRegionAtom (Table q) (cast32 v.arity) keys Distinct Unbounded
        OfDerived q => MkRegionAtom (Derived q) (cast32 v.arity) keys Distinct Unbounded
        OfLet n => MkRegionAtom (LetBound n) (cast32 v.arity) keys (if isNil keys then Duplicates else Distinct)
                                (LetRows n)
        OfRows p@(RowsOfParam _) => MkRegionAtom (RowsParam p) (cast32 v.arity) (keys ++ wholeHeading v.arity) Distinct (ParamRows p)
        -- a nested read's parent rows: one entry per parent row, so a column subset may repeat
        OfRows RowsOfParent => MkRegionAtom (RowsParam RowsOfParent) (cast32 v.arity) keys Duplicates (ParamRows RowsOfParent)
        OfValues rows => MkRegionAtom (ConstantRows rows) (cast32 v.arity) keys Duplicates (Rows (length rows))
        OfCall fn args => MkRegionAtom (CallRows fn args) (cast32 v.arity) keys Duplicates (DeclaredRows fn)
        -- a builtin view is made by builtinAtom from the builtin itself, which knows its rows per call
        OfBuiltin n => MkRegionAtom (BuiltinRowsAt n) (cast32 v.arity) keys Duplicates Unbounded

||| A builtin as the closure's atom at its place `n`: its rows may repeat (two provider rows may give one row), no key,
||| and as many per row of what its arguments read as its function yields: at most one (rest, splitLast; sized as one
||| row, a factor of its providers' rows in the region's product), or a number no schema fact bounds.
export
builtinAtom : Nat -> Builtin ctx h -> RegionAtom
builtinAtom n b = MkRegionAtom (BuiltinRowsAt n) (cast32 (builtinArity b)) [] Duplicates (case builtinRows b of
  AtMostOneRow => Rows 1
  RowsOfItsArguments => Unbounded)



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
  AtOrderInput : RegionAt q (MkSomeRel renv cenv h (OrderLimit r spec m)) -> RegionAt q (MkSomeRel renv cenv h r)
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

||| An atom of a region's atoms, by its place, its heading in the type (`AtomHere` is the last atom, the snoc).
public export
data AtomIx : Atoms renv cenv out -> Heading -> Type where
  AtomHere  : {0 rest : Atoms renv cenv mid} -> {0 a : Atom renv cenv h} -> AtomIx (AtomsSnoc rest a) h
  AtomThere : {0 rest : Atoms renv cenv mid} -> {0 a : Atom renv cenv h'} -> AtomIx rest h -> AtomIx (AtomsSnoc rest a) h
  ||| An atom below a builtin (a builtin is no atom an index names: none is merged with another).
  BuiltinThere : {0 rest : Atoms renv cenv mid} -> {0 f : BuiltinFn} -> {0 b : Builtin mid f} -> {0 hd : builtinHeading f = h'}
              -> AtomIx rest h -> AtomIx (AtomsBuiltin rest b hd) h

||| Each atom of a region with the closure's atom for it, laid out as the atoms are (the last atom outermost).
public export
data AtomsAt : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Atoms renv cenv out -> Type where
  NoAtomsAt   : AtomsAt q at AtomsNil
  AtomsAtSnoc : {0 rest : Atoms renv cenv mid} -> {0 a : Atom renv cenv h} -> AtomsAt q at rest -> AtomAt q at
             -> AtomsAt q at (AtomsSnoc rest a)
  AtomsAtBuiltin : {0 rest : Atoms renv cenv mid} -> {0 f : BuiltinFn} -> {0 b : Builtin mid f} -> {0 hd : builtinHeading f = h}
                -> AtomsAt q at rest -> AtomAt q at
                -> AtomsAt q at (AtomsBuiltin rest b hd)

||| The closure's atom of each atom of a region: its rule position, what the region states of it, and its first node,
||| by the arithmetic `internAtoms` numbers the region's columns with.
export
atomsAt : (atoms : Atoms renv cenv out) -> AtomsAt q at atoms
atomsAt AtomsNil = NoAtomsAt
atomsAt (AtomsSnoc rest a) =
  let v = viewAtom a in
  AtomsAtSnoc (atomsAt rest) (MkAtomAt (cast32 (atomsCount rest)) (atomOfView v) (atomsWidth rest) (cast32 v.arity))
atomsAt (AtomsBuiltin rest b hd) =
  AtomsAtBuiltin (atomsAt rest)
    (MkAtomAt (cast32 (atomsCount rest)) (builtinAtom (atomsCount rest) b) (atomsWidth rest) (cast32 (builtinArity b)))

||| The closure's atom of an atom, by its place: total, every place is an atom.
export
atomAtOf : AtomsAt q at atoms -> AtomIx atoms h -> AtomAt q at
atomAtOf (AtomsAtSnoc _ x) AtomHere        = x
atomAtOf (AtomsAtSnoc t _) (AtomThere ix)  = atomAtOf t ix
atomAtOf (AtomsAtBuiltin t _) (BuiltinThere ix) = atomAtOf t ix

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
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c (off + c))) (off + c)) (range32 0 n)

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
viewTermIn (MkFacts f _ _) v = case readView v of
    SlotRead a c => slotIn f.atomInfos (cast32 a) (cast32 c)
    TermRead t => case nodeOfTerm f.nodeIndex t of
      Found n => InRegion (MkRegionTerm t n)
      Missing => NotInRegion
  where
    -- a column of an atom the region has, at the node its atom's columns start at; any other is no term of it
    slotIn : List AtomInfo -> Bits32 -> Bits32 -> ViewTermIn q at
    slotIn [] _ _ = NotInRegion
    slotIn (info :: infos) a c =
      if info.atomPos == a
        then (if c < info.infoArity
                then InRegion (MkRegionTerm (TSlot (MkSlot a c (info.offset + c))) (info.offset + c))
                else NotInRegion)
        else slotIn infos a c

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

-- ---------------------------------------------------------------------------------------------------------------
-- The order a term wants a region's rows in

||| Why an order key above a region is no key a plan of the region can order by: a key that is no output column of the
||| ordered term, or a column of a correlation row.
public export
data UnplannedKey = KeyNotOutputColumn | KeyOverCorrelationRow

||| The atoms a computed term reads, where the closure sees them (a term over the region's own atoms), or not (a term
||| over a binding's head, read through a let).
public export
data AtomsRead : Type where
  ReadsAtoms : List Bits32 -> AtomsRead
  ReadsUnseen : AtomsRead

||| The order wanted of a term's rows: its keys in order (none when no order stands above the term), or an order key no
||| plan delivers.
public export
data Want : Type -> Type where
  Wants : List k -> Want k
  WantUnplanned : UnplannedKey -> Want k

||| One key of the order a region's rows are wanted in, read as the term's output column `output`: column `column` of
||| the region's atom `atom` (its position in the rule's order), which an index scan can deliver; or a term the head
||| computes over the region's atoms (`reads`), which no scan delivers, so the region sorts by its output column.
public export
data WantedKey : Type where
  ColumnKey : (atom : Bits32) -> (column : Bits32) -> (output : Nat) -> Direction -> WantedKey
  ComputedKey : (reads : AtomsRead) -> (output : Nat) -> Direction -> WantedKey

||| The output column a key orders by.
public export
keyOutput : WantedKey -> Nat
keyOutput (ColumnKey _ _ o _) = o
keyOutput (ComputedKey _ o _) = o

||| A key's direction.
public export
keyDirection : WantedKey -> Direction
keyDirection (ColumnKey _ _ _ d) = d
keyDirection (ComputedKey _ _ d) = d

-- One key of an order at a term's head: a column there, or a term over a binding's head a let's body computes, each
-- with the output column of the term it orders and its direction.
data HeadKey : Type where
  HeadColumn : (pos : Nat) -> (output : Nat) -> Direction -> HeadKey
  HeadComputed : (output : Nat) -> Direction -> HeadKey

||| One region of a term: its path, its closure, and the order the term wants its rows in (`regionWant`): the one
||| derivation both the index plan (Analysis.Index, so an index delivering it is planned) and the planner (Plan.Rel,
||| the region's wanted order) read.
public export
record RegionEntry (0 q : SomeRel) where
  constructor MkRegionEntry
  0 sub : SomeRel
  at : RegionAt q sub
  closure : Closure q at
  want : Want WantedKey

||| Every region of a term, each with its closure, in one pass.
public export
record Regions (0 q : SomeRel) where
  constructor MkRegions
  regions : List (RegionEntry q)

-- The facts of a closed region: every head term with the node interning gave it, and every atom with the offsets
-- interning gave its columns, each taken from interning's own answer, so none is looked up again.
closureOf : RegionFacts -> Facts q at
closureOf f =
  MkFacts f (map (\(t, n) => MkRegionTerm t n) f.headNodes)
            (map (\info => MkAtomAt info.atomPos info.infoAtom info.offset info.infoArity) f.atomInfos)

closedOf : List RegionAtom -> Closed -> Outcome (Closure q at)
closedOf _ (ClosedFacts f) = Done (Consistent (closureOf f))
closedOf atoms (ClosedEmpty l r) = Done (EmptyRegion (MkEmptyFacts atoms (MkContradiction l r)))
closedOf _ (KeyPastArity _ _) =
  Internal (MkIce InAnalysisClosure (PastItsEnd MSlot WholeInstallation))

||| A Join's typed parts as the closure's region: its atoms in rule order, the equalities its selection states and the
||| terms its head states, every column read off the atoms themselves (`slotTerm`).
regionOf : Atoms renv cenv out -> List (Expr out TyBool) -> Proj out fs -> Region
regionOf atoms sel p =
  MkRegion (map atomOfView (viewAtoms atoms)) (equalitiesOf atoms (concatMap conjuncts sel)) (headTermsOf atoms p)

||| The closure of one match region of `q`, at its path: for a pass that walks `q` itself (a Join where a rule stands,
||| at `AtRoot` of the Join's own term, or a region a structural walk reaches). The same facts `decompose` gives there.
export
closureAt : (0 hd : Heading) -> (atoms : Atoms renv cenv out) -> (sel : List (Expr out TyBool))
         -> (p : Proj out (attributes hd)) -> (0 sb : SetOrBag) -> (0 m : MaskOf (regionMask atoms sel p))
         -> (0 at : RegionAt q (MkSomeRel renv cenv hd (Join hd atoms sel p sb m))) -> Outcome (Closure q at)
closureAt hd atoms sel p sb m _ = let reg = regionOf atoms sel p in closedOf reg.atoms (closeRegion reg)

-- A head column read through a projection: a column of its row context's row `row` (the region's atoms, then the
-- correlation rows), a term reading no row (equal throughout the statement, so it never breaks a tie), or a term
-- computed over the rows its mask names.
data Through : Type where
  ThroughColumn : Nat -> Nat -> Through
  ThroughFixed : Through
  ThroughComputed : ThinMask -> Through
  ThroughNone : Through

plainColumn : Expr ctx tp -> Lookup (Nat, Nat)
plainColumn (ECol r c) = Found (rowPos r, colPos c)
plainColumn _ = Missing

through : Proj ctx fs -> Nat -> Through
through ProjNil _ = ThroughNone
through (ProjCons e _) Z = case plainColumn e of
  Found (row, col) => ThroughColumn row col
  Missing => if maskIsEmpty (exprMask e) then ThroughFixed else ThroughComputed (exprMask e)
through (ProjCons _ rest) (S k) = through rest k

-- An order's keys as columns of the ordered term's head.
orderWant : OrderBy (h :: cenv) -> Want HeadKey
orderWant ob = go (ob.firstKey :: ob.laterKeys)
  where
    go : List (OrderKey (h :: cenv)) -> Want HeadKey
    go [] = Wants []
    go (MkOrderKey e d :: ks) = case plainColumn e of
      Found (Z, k) => case go ks of
        Wants rest => Wants (HeadColumn k k d :: rest)
        WantUnplanned u => WantUnplanned u
      _ => WantUnplanned KeyNotOutputColumn

-- A head's wanted order read through the projection of a region of `n` atoms: each key a column of an atom (its
-- position, its column), a key equal throughout the statement dropped.
atomWant : Nat -> Proj out fs -> Want HeadKey -> Want WantedKey
atomWant _ _ (WantUnplanned u) = WantUnplanned u
atomWant n p (Wants ks) = go ks
  where
    rowsBelow : Nat -> List Nat
    rowsBelow Z = []
    rowsBelow (S k) = rowsBelow k ++ [k]

    cons : WantedKey -> Want WantedKey -> Want WantedKey
    cons k (Wants more) = Wants (k :: more)
    cons _ (WantUnplanned u) = WantUnplanned u

    go : List HeadKey -> Want WantedKey
    go [] = Wants []
    go (HeadComputed o d :: rest) = cons (ComputedKey ReadsUnseen o d) (go rest)
    go (HeadColumn k o d :: rest) = case through p k of
      ThroughFixed => go rest
      ThroughNone => WantUnplanned KeyNotOutputColumn
      ThroughComputed m =>
        -- the atoms its mask reads (a correlation row is fixed for the region's evaluation)
        cons (ComputedKey (ReadsAtoms (map (\row => cast (minus n (S row))) (filter (\row => maskHas m row) (rowsBelow n)))) o d) (go rest)
      ThroughColumn row col =>
        if row < n then cons (ColumnKey (cast (minus n (S row))) (cast col) o d) (go rest)
          else WantUnplanned KeyOverCorrelationRow

-- What a let's definition is wanted in: a body reading the let as its one atom (a rule over its binding, as
-- Logical.Build lowers existence tests) passes its own wanted order through to the binding's head; any other body
-- wants none of it.
letWant : Rel renv cenv h -> Want HeadKey -> Want HeadKey
letWant (Join _ (AtomsSnoc AtomsNil (AtomLet _ ix)) _ projB _ _) w =
  if letPos ix == 0
    then case atomWant 1 projB w of
           Wants ks => Wants (map headOf ks)
           WantUnplanned u => WantUnplanned u
    else Wants []
  where
    headOf : WantedKey -> HeadKey
    headOf (ColumnKey _ c o d) = HeadColumn (cast c) o d
    headOf (ComputedKey _ o d) = HeadComputed o d
letWant _ _ = Wants []

||| A region's wanted order over its atoms, each key a column that its own atom's keys determine from the keys before it
||| and the region's bound classes dropped: it never breaks a tie (a column a parameter binds; the rest of a row once
||| its key is ordered by). Defined with the region's facts below.
regionWant : Closure q at -> Want WantedKey -> Want WantedKey

mutual
  -- Every region of `sub`, its rows wanted in `w`, an order of `sub`'s head: an order's keys pass to its input, a
  -- semijoin's or antijoin's to its left side (its rows), a let's to its definition through a body reading the let
  -- alone; no other term's order is its regions'.
  regionsUnder : (0 q : SomeRel) -> (sub : Rel r' c' h') -> RegionAt q (MkSomeRel r' c' h' sub) -> Want HeadKey
              -> Outcome (List (RegionEntry q))
  regionsUnder q (Join hd atoms sel proj sb m) at w =
    mapOutcome (\c => [MkRegionEntry _ at c (regionWant c (atomWant (atomsCount atoms) proj w))]) (closureAt hd atoms sel proj sb m at)
  regionsUnder q (GroupBy hd r g m) at _ = regionsUnder q r (AtGroupInput at) (Wants [])
  regionsUnder q (OrderLimit r (ExactOrder ob lim) m) at _ = regionsUnder q r (AtOrderInput at) (orderWant ob)
  regionsUnder q (OrderLimit r (NearestFirst ob n) m) at _ = regionsUnder q r (AtOrderInput at) (Wants [])
  regionsUnder q (FacetUnion a b cs m) at _ =
    andThen (regionsUnder q a (AtUnionFirst at) (Wants [])) (\xs =>
    andThen (regionsUnder q b (AtUnionSecond at) (Wants [])) (\ys =>
    mapOutcome (\zs => xs ++ ys ++ zs) (moreArms q cs (\e => AtUnionMore e at))))
  regionsUnder q (Fix base arm m) at _ =
    andThen (regionsUnder q base (AtFixBase at) (Wants [])) (\xs => mapOutcome (xs ++) (regionsUnder q arm (AtFixArm at) (Wants [])))
  regionsUnder q (Let d body m) at w =
    andThen (regionsUnder q d (AtLetDef at) (letWant body w)) (\xs => mapOutcome (xs ++) (regionsUnder q body (AtLetBody at) (Wants [])))
  regionsUnder q (DJoin k l r o m) at w =
    andThen (regionsUnder q l (AtDJoinLeft at) (leftWant o w)) (\xs => mapOutcome (xs ++) (regionsUnder q r (AtDJoinRight at) (Wants [])))
    where
      leftWant : DOut dk dc dl dr dh -> Want HeadKey -> Want HeadKey
      leftWant SemiOut v = v
      leftWant AntiOut v = v
      leftWant (InnerOut _ _) _ = Wants []

  moreArms : (0 q : SomeRel) -> (cs : List (Rel r' c' h')) -> ({0 c : Rel r' c' h'} -> Elem c cs -> RegionAt q (MkSomeRel r' c' h' c))
          -> Outcome (List (RegionEntry q))
  moreArms q [] _ = Done []
  moreArms q (c :: rest) mk =
    andThen (regionsUnder q c (mk Here) (Wants [])) (\xs => mapOutcome (xs ++) (moreArms q rest (\e => mk (There e))))

||| How many regions `regionsUnder` lists for a term, in its walk: a match region one, every other term its children's
||| sum. The planner numbers a sub-term's regions by it (the first region of a dependent join's right side is its left
||| side's first plus the left side's count), so a probe's region and the planner's never disagree.
export
regionCount : Rel r' c' h' -> Nat
regionCount (Join _ _ _ _ _ _) = 1
regionCount (GroupBy _ r _ _) = regionCount r
regionCount (OrderLimit r _ _) = regionCount r
regionCount (FacetUnion a b cs _) = regionCount a + regionCount b + armsCount cs
  where
    armsCount : List (Rel r' c' h') -> Nat
    armsCount [] = 0
    armsCount (c :: rest) = regionCount c + armsCount rest
regionCount (Fix base arm _) = regionCount base + regionCount arm
regionCount (Let d body _) = regionCount d + regionCount body
regionCount (DJoin _ l r _ _) = regionCount l + regionCount r

||| Every region of `q` with its closure (Logical.Rel's regions, closed) and the order `q` wants its rows in. A region
||| naming a slot of no atom of its own (never one Logical.Rel builds) is an internal error.
export
decompose : (q : Rel renv cenv h) -> Outcome (Regions (whole q))
decompose q = mapOutcome MkRegions (regionsUnder (whole q) q AtRoot (Wants []))

-- ---------------------------------------------------------------------------------------------------------------
-- Queries over a region's facts

classOfNode : RegionFacts -> Bits32 -> ClassId
classOfNode f n = MkClassId (classRoot n f.closed)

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

regionWant _ (WantUnplanned u) = WantUnplanned u
regionWant (EmptyRegion _) (Wants ks) = Wants ks
regionWant (Consistent fs) (Wants ks) = Wants (go [] ks)
  where
    atomAtPos : Bits32 -> Lookup (AtomAt q at)
    atomAtPos a = findFirst (\x => atomPosition x == a) (atomsOf fs)

    toList : Lookup (ClassAt q at) -> List (ClassAt q at)
    toList (Found k) = [k]
    toList Missing = []

    -- every column of atom `a` determined by `given` (and the bound classes) under its own keys: its row is
    rowDetermined : List (ClassAt q at) -> Bits32 -> Bool
    rowDetermined given a = case atomAtPos a of
      Found x => length (columnsIn fs (determinedWithinAtoms WithBound fs [x] given) x) == length (columnClasses fs x)
      Missing => False

    go : List (ClassAt q at) -> List WantedKey -> List WantedKey
    go _ [] = []
    go given (k@(ColumnKey a c _ _) :: rest) = case atomAtPos a of
      Missing => k :: go given rest
      Found x =>
        if elem c (columnsIn fs (determinedWithinAtoms WithBound fs [x] given) x) then go given rest
          else k :: go (given ++ toList (indexList (cast c) (columnClasses fs x))) rest
    -- a term over atoms whose rows the keys before it determine is determined too, and breaks no tie
    go given (k@(ComputedKey (ReadsAtoms as) _ _) :: rest) =
      if all (rowDetermined given) as then go given rest else k :: go given rest
    go given (k@(ComputedKey ReadsUnseen _ _) :: rest) = k :: go given rest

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
      if atomPosition x /= atomPosition y && (atomOf x).atomSource == (atomOf y).atomSource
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
||| row once and every column of every atom is determined by them and the bound classes): the erased proof that the
||| region's facts fix every atom by the classes the terms determine, so it is made only where that check passed.
export
data UniqueOutput : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> List (RegionTerm q at) -> Type where
  MkUniqueOutput : {0 fs : Facts q at} -> (0 fixed : firstUnfixed fs (determinedBy fs (map (termClassOf fs) outs)) (atomsOf fs) = AllFixed)
                   -> UniqueOutput q at outs

public export
data UniqueDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> List (RegionTerm q at) -> Type where
  IsUnique : UniqueOutput q at outs -> UniqueDecision q at outs
  ||| An atom whose row the terms do not fix (one that can hold a row twice, or a column they do not determine).
  NotUnique : (unfixed : AtomAt q at) -> UniqueDecision q at outs

export
uniqueOutput : Facts q at -> (outs : List (RegionTerm q at)) -> UniqueDecision q at outs
uniqueOutput fs outs with (firstUnfixed fs (determinedBy fs (map (termClassOf fs) outs)) (atomsOf fs)) proof fixed
  _ | AllFixed = IsUnique (MkUniqueOutput {fs} fixed)
  _ | Unfixed a = NotUnique a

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
