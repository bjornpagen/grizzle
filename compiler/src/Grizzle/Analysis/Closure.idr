||| (Region r) facts: the closure of one match region's equalities under key repair.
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
import Grizzle.Desc.Ast as Desc
import Grizzle.Logical.Expr
import Grizzle.Scalar.Registry
import Grizzle.Logical.Rel

%hide Grizzle.Desc.Ast.Direction

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The region

||| A constant at its type. `Canonical` constants are their value's class under their type's equality operator (two
||| `Canonical` constants of one type are equal exactly when their literals are, `Expr.litIdentity`'s ValueClass);
||| `Syntactic` ones are the literal as written only (numeric 1.0 and 1.00 are two literals, one value), so two of them
||| in one class prove nothing. `Empty` rests on `Canonical` constants alone.
public export
data Constant : (0 r : Roster) -> Type where
  Canonical : (ScalarTy r) -> Literal -> (Constant r)
  Syntactic : (ScalarTy r) -> Literal -> (Constant r)


constTag : (Constant r) -> Nat
constTag (Canonical _ _) = 0
constTag (Syntactic _ _) = 1

export
Eq (Constant r) where
  Canonical t a == Canonical u b = t == u && a == b
  Syntactic t a == Syntactic u b = t == u && a == b
  _ == _ = False

export
Ord (Constant r) where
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
||| type), a claim (its claims' qualified name and its field), column `col` of the correlated outer row `row`, or an
||| application of an immutable congruent function to fixed terms only (`FApply`, by its view, which holds no slot), so
||| `key = lowerAscii(claim)` binds `key` as `key = claim` does. A class's binding (`Bound`) is one of these too.
public export
data Fixed : (0 r : Roster) -> Type where
  FConst : (Constant r) -> (Fixed r)
  FParam : (name : String) -> (ScalarTy r) -> (Fixed r)
  FClaim : (claims : QualName) -> (field : IdentName) -> (Fixed r)
  FOuter : (row : Bits32) -> (col : Bits32) -> (Fixed r)
  FApply : (ViewTerm r) -> (Fixed r)

||| The order in which a class takes its binding when it holds several: a constant first, then a parameter, a claim, an
||| outer column and an application, so `Ord (Fixed r)` compares by it first.
fixedRank : (Fixed r) -> Nat
fixedRank (FConst _) = 4
fixedRank (FParam _ _) = 3
fixedRank (FClaim _ _) = 2
fixedRank (FOuter _ _) = 1
fixedRank (FApply _) = 0

fixedCompare : (Fixed r) -> (Fixed r) -> Ordering
fixedCompare (FConst a) (FConst b) = compare a b
fixedCompare (FParam a b) (FParam c d) = thenCompare (compare a c) (compare b d)
fixedCompare (FClaim a b) (FClaim c d) = thenCompare (compare a c) (compare b d)
fixedCompare (FOuter a b) (FOuter c d) = thenCompare (compare a c) (compare b d)
fixedCompare (FApply a) (FApply b) = compare a b
fixedCompare x y = compare (fixedRank y) (fixedRank x)

export
Eq (Fixed r) where
  x == y = fixedCompare x y == EQ

export
Ord (Fixed r) where
  compare = fixedCompare

||| A term of the region: a slot, a fixed term, or any other term (`TOpaque`: an application over a slot or of a function
||| the closure does not read, a term the analyses do not read) by its view, which nothing binds. Two terms are one
||| exactly when they are structurally equal. An application joins no class through its arguments: PostgreSQL's `=` is
||| not identity (numeric 1.0 = 1.00, yet their text and scale differ), so equal arguments do not make equal values; one
||| application of one function to the same argument terms is still one term.
public export
data Term : (0 r : Roster) -> Type where
  TSlot : Slot -> (Term r)
  TFixed : (Fixed r) -> (Term r)
  TOpaque : (ViewTerm r) -> (Term r)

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
data AtomSource : (0 r : Roster) -> Type where
  Table : QualName -> (AtomSource r)
  Derived : QualName -> (AtomSource r)
  LetBound : Nat -> (AtomSource r)
  RowsParam : RowsSource -> (AtomSource r)
  ConstantRows : List (List Literal) -> (AtomSource r)
  CallRows : (fn : String) -> List (NamedKey r) -> (AtomSource r)
  ||| A set-returning builtin's rows, by its atom's place in its region (no two builtins are one source).
  BuiltinRowsAt : (atom : Nat) -> (AtomSource r)

sourceTag : (AtomSource r) -> Nat
sourceTag (Table _) = 0
sourceTag (LetBound _) = 1
sourceTag (RowsParam _) = 2
sourceTag (ConstantRows _) = 3
sourceTag (CallRows _ _) = 4
sourceTag (Derived _) = 5
sourceTag (BuiltinRowsAt _) = 6

sourceCompare : (AtomSource r) -> (AtomSource r) -> Ordering
sourceCompare (Table q) (Table q2) = compare q q2
sourceCompare (Derived q) (Derived q2) = compare q q2
sourceCompare (LetBound n) (LetBound m) = compare n m
sourceCompare (RowsParam p) (RowsParam q) = compare p q
sourceCompare (ConstantRows a) (ConstantRows b) = compare a b
sourceCompare (CallRows f a) (CallRows g b) = thenCompare (compare f g) (compare a b)
sourceCompare (BuiltinRowsAt a) (BuiltinRowsAt b) = compare a b
sourceCompare x y = compare (sourceTag x) (sourceTag y)

||| Sources by what they read: two atoms read one relation exactly when their sources are equal.
export
Eq (AtomSource r) where
  x == y = sourceCompare x y == EQ

export
Ord (AtomSource r) where
  compare = sourceCompare

||| An atom: one occurrence of a relation. `keys` are its keys, each a non-empty list of column positions (its primary
||| key, then its unique constraints, every one immediate; a let binding's declared keys; a rows parameter's whole
||| heading; none for a VALUES list or a call).
public export
record RegionAtom (0 r : Roster) where
  constructor MkRegionAtom
  atomSource : (AtomSource r)
  arity : Bits32
  keys : List (NonEmpty Bits32)
  distinctRows : Distinctness
  size : AtomSize

||| How an atom is read: positively (a join or semijoin), or negated (an antijoin's inner side).
public export
data Polarity : Type where
  Positive : Polarity
  Negated : Polarity

||| A subject of a partial unique key's selection predicate over one relation's row: a plain column by position, or the
||| tag of a sum-typed column by position.
public export
data PartialSubject : (0 r : Roster) -> Type where
  SubjectCol : (col : Bits32) -> PartialSubject r
  SubjectSumTag : (tagTy : ScalarTy r) -> (col : Bits32) -> PartialSubject r

export
Eq (PartialSubject r) where
  SubjectCol a == SubjectCol b = a == b
  SubjectSumTag t a == SubjectSumTag u b = t == u && a == b
  _ == _ = False

||| One conjunct of a partial unique key's selection predicate over one relation's row.
public export
data PartialConjunct : (0 r : Roster) -> Type where
  ||| The subject's value lies among the listed constants (covers `=`, `IN`, bare boolean `= true`, and pure `OR`s).
  PredIn : PartialSubject r -> NonEmpty (Constant r) -> PartialConjunct r
  ||| The subject satisfies `subject op constant` (covers `<>`, `<`, `<=`, `>`, `>=`).
  PredCmp : PartialSubject r -> CmpOp -> Constant r -> PartialConjunct r

||| One term of a partial unique key: a plain column position, or a field of one arm of a sum-typed column.
public export
data PartialKeyTerm : (0 r : Roster) -> Type where
  PKeyCol : (col : Bits32) -> PartialKeyTerm r
  PKeySumField : (col : Bits32) -> (arm : Desc.Name) -> (field : Desc.Name) -> (fieldTy : ScalarTy r) -> PartialKeyTerm r

||| A partial unique key of a stored relation: an identifier distinguishing distinct partial keys of one table, its key
||| terms (at least one), and the selection conjuncts (at least one) under which those terms uniquely identify a row.
public export
record PartialKey (0 r : Roster) where
  constructor MkPartialKey
  partialKeyId : Nat
  partialTerms : NonEmpty (PartialKeyTerm r)
  partialPred : NonEmpty (PartialConjunct r)

||| External facts supplied to a region's closure: partial unique keys of stored relations (indexed by table name) and
||| the `renv` positions of enclosing `Let` bindings already proved to yield at most one row.
public export
record ClosureEnv (0 r : Roster) where
  constructor MkClosureEnv
  partialKeys : TotalMap QualName (List (PartialKey r))
  singleLets : List Nat

||| The empty closure environment: no partial unique keys and no single-row let bindings.
public export
noClosureEnv : ClosureEnv r
noClosureEnv = MkClosureEnv emptyMap []

||| How a fixed term or equivalence class is dynamically bound for one evaluation of a region:
||| - `NoDynPin`: only constants (or `now()` / opaque expressions) bind it — never a dynamic pin.
||| - `DirectDynPin`: a statement parameter (`FParam`) or runtime claim (`FClaim`) binds it.
||| - `OuterDynPin rows`: only enclosing outer correlation rows (`FOuter`) bind it (pinned iff one of `rows` is pinned).
public export
data DynPin : Type where
  NoDynPin : DynPin
  DirectDynPin : DynPin
  OuterDynPin : List Nat -> DynPin

export
combineDynPin : DynPin -> DynPin -> DynPin
combineDynPin DirectDynPin _ = DirectDynPin
combineDynPin _ DirectDynPin = DirectDynPin
combineDynPin NoDynPin y = y
combineDynPin x NoDynPin = x
combineDynPin (OuterDynPin xs) (OuterDynPin ys) = OuterDynPin (nub (xs ++ ys))

allDynPin : DynPin -> DynPin -> DynPin
allDynPin NoDynPin _ = NoDynPin
allDynPin _ NoDynPin = NoDynPin
allDynPin DirectDynPin y = y
allDynPin x DirectDynPin = x
allDynPin (OuterDynPin xs) (OuterDynPin ys) =
  case filter (\x => elem x ys) xs of
    [] => NoDynPin
    zs => OuterDynPin zs

mutual
  viewDynPin : ViewTerm r -> DynPin
  viewDynPin (ViewParam _ _) = DirectDynPin
  viewDynPin (ViewClaim _) = DirectDynPin
  viewDynPin (ViewOuter row _) = OuterDynPin [row]
  viewDynPin (ViewConst _ _ _) = NoDynPin
  viewDynPin (ViewSlot _ _) = NoDynPin
  viewDynPin (ViewOpaque _) = NoDynPin
  viewDynPin (ViewApp _ _ _ as) = viewsDynPin as
  viewDynPin (ViewSumTag _ x) = viewDynPin x
  viewDynPin (ViewSumField x _ _ _) = viewDynPin x

  viewsDynPin : List (ViewTerm r) -> DynPin
  viewsDynPin [] = NoDynPin
  viewsDynPin (v :: vs) = combineDynPin (viewDynPin v) (viewsDynPin vs)

fixedDynPin : Fixed r -> DynPin
fixedDynPin (FConst _) = NoDynPin
fixedDynPin (FParam _ _) = DirectDynPin
fixedDynPin (FClaim _ _) = DirectDynPin
fixedDynPin (FOuter row _) = OuterDynPin [cast row]
fixedDynPin (FApply v) = viewDynPin v
||| A match region: its atoms, the equalities its selection states, every other term its consumers ask about (its
||| output and order terms), and the operands of each order comparison its selection states (`<`, `<=`, `>`, `>=`:
||| a range one operand's value bounds the other's), all interned so their classes exist; a comparison merges nothing.
||| The GIN operator family a predicate probes: `pg_trgm` (`gin_trgm_ops`) for `Contains`, or built-in `tsvector_ops`
||| for `WebsearchMatches` / `PlainMatches`.
public export
data GinKind = GinTrigram | GinSearch

export
Eq GinKind where
  GinTrigram == GinTrigram = True
  GinSearch == GinSearch = True
  _ == _ = False

export
Ord GinKind where
  compare GinTrigram GinTrigram = EQ
  compare GinTrigram GinSearch = LT
  compare GinSearch GinTrigram = GT
  compare GinSearch GinSearch = EQ

public export
record Region (0 r : Roster) where
  constructor MkRegion
  atoms : List (RegionAtom r)
  equalities : List ((Term r), (Term r))
  mentioned : List (Term r)
  ranges : List ((Term r), (Term r))
  ||| Each comparison its selection states of a term with a literal, the term first: a seek's literal bounds, which a
  ||| partial index's selection is implied by (Analysis.Index).
  literals : List ((Term r), CmpOp, (Constant r))
  ||| Each literal-set constraint its selection states (`x IN (...)`, bare boolean column `x`, or pure `OR` of equalities
  ||| and `IN`s on one term), used to fire partial unique keys whose selection is implied by the region.
  inSets : List ((Term r), NonEmpty (Constant r))
  ||| Each GIN-indexable conjunct (`Contains`, `WebsearchMatches`, `PlainMatches`, or pure disjunction thereof) on
  ||| columns of one atom whose query/needle terms are fixed for the region: `(atomPos, distinct (colPos, GinKind), dynamic pin)`
  ||| served by GIN indexes (Analysis.Index).
  gins : List (Bits32, NonEmpty (Bits32, GinKind), DynPin)

||| What binds a class for one evaluation of the region: a fixed term, or nothing. A class holding several fixed terms
||| takes the first of a constant, a parameter, a claim and an outer column (`fixedRank`); any of them fixes the class
||| to one value per evaluation.
public export
data Bound : (0 r : Roster) -> Type where
  Free : (Bound r)
  BoundBy : (Fixed r) -> (Bound r)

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

termRank : (Term r) -> Nat
termRank (TSlot _) = 0
termRank (TFixed _) = 1
termRank (TOpaque _) = 2

compareTerm : (Term r) -> (Term r) -> Ordering
compareTerm (TSlot a) (TSlot b) = compare a b
compareTerm (TFixed a) (TFixed b) = compare a b
compareTerm (TOpaque a) (TOpaque b) = compare a b
compareTerm x y = compare (termRank x) (termRank y)

Eq (Term r) where
  x == y = compareTerm x y == EQ

Ord (Term r) where
  compare = compareTerm

||| An atom as the closure keeps it: its relation, its first slot's node id and its keys.
record AtomInfo (0 r : Roster) where
  constructor MkAtomInfo
  atomPos : Bits32
  infoRel : (AtomSource r)
  offset : Bits32
  infoArity : Bits32
  infoKeys : List (List Bits32)
  infoAtom : (RegionAtom r)

-- ---------------------------------------------------------------------------------------------------------------
-- Users and signatures

||| Whether a key user comes from an unconditional key of its relation or from a specific fired partial unique key
||| (identified by `partialKeyId`, so two atoms collide only when both satisfy the same partial key).
data KeyKind = UnconditionalKey | PartialKeyId Nat

keyKindTag : KeyKind -> Nat
keyKindTag UnconditionalKey = 0
keyKindTag (PartialKeyId _) = 1

compareKeyKind : KeyKind -> KeyKind -> Ordering
compareKeyKind UnconditionalKey UnconditionalKey = EQ
compareKeyKind (PartialKeyId a) (PartialKeyId b) = compare a b
compareKeyKind x y = compare (keyKindTag x) (keyKindTag y)

||| What depends on a class's label: key `keyCols` of the atom `userAtom` describes.
record User (0 r : Roster) where
  constructor UKey
  userAtom : (AtomInfo r)
  userKind : KeyKind
  keyCols : List Bits32

||| A user's signature: its relation, key kind, key columns and the labels of its columns' classes. Two users with one
||| signature are one row.
record Sig (0 r : Roster) where
  constructor SKey
  sigRel : (AtomSource r)
  sigKind : KeyKind
  sigKey : List Bits32
  sigLabels : List Bits32

compareSig : (Sig r) -> (Sig r) -> Ordering
compareSig (SKey ra ka k xs) (SKey s kb l ys) =
  thenCompare (compare ra s) (thenCompare (compareKeyKind ka kb) (thenCompare (compare k l) (compare xs ys)))

Eq (Sig r) where
  x == y = compareSig x y == EQ

Ord (Sig r) where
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

record Interner (0 r : Roster) where
  constructor MkInterner
  nextNode : Bits32
  nodeOf : TotalMap (Term r) Bits32

fresh : (Term r) -> (Interner r) -> (Bits32, (Interner r))
fresh k it =
  case mapGet k it.nodeOf of
    Found n => (n, it)
    Missing =>
      let n = it.nextNode
       in (n, MkInterner (n + 1) (insertMap k n it.nodeOf))

-- A slot is interned with its atom, at the node it carries; any other term on first sight.
intern : (Term r) -> (Interner r) -> (Bits32, (Interner r))
intern (TSlot s) it = (s.slotNode, it)
intern t it = fresh t it

-- Each term with its node.
internAll : List (Term r) -> (Interner r) -> (List ((Term r), Bits32), (Interner r))
internAll [] it = ([], it)
internAll (t :: ts) it =
  let (n, it') = intern t it
      (ns, it'') = internAll ts it' in
  ((t, n) :: ns, it'')

-- The node of a term already interned, without interning anything.
nodeOfTerm : TotalMap (Term r) Bits32 -> (Term r) -> Lookup Bits32
nodeOfTerm m t = mapGet t m

-- Slots first: atom i's columns are nodes offset_i .. offset_i + arity_i - 1.
range32 : Bits32 -> Bits32 -> List Bits32
range32 from count = go (cast count) from
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

internAtoms : List (RegionAtom r) -> (List (AtomInfo r), (Interner r))
internAtoms atoms = go 0 atoms [] (MkInterner 0 emptyMap)
  where
    addSlots : Bits32 -> List Bits32 -> (Interner r) -> (Interner r)
    addSlots _ [] it = it
    addSlots a (c :: cs) it = addSlots a cs (snd (fresh (TSlot (MkSlot a c it.nextNode)) it))

    go : Bits32 -> List (RegionAtom r) -> List (AtomInfo r) -> (Interner r) -> (List (AtomInfo r), (Interner r))
    go _ [] acc it = (reverse acc, it)
    go i (atom@(MkRegionAtom src n ks _ _) :: rest) acc it =
      let off = it.nextNode
          it' = addSlots i (range32 0 n) it
       in go (i + 1) rest (MkAtomInfo i src off n (map neToList ks) atom :: acc) it'

-- ---------------------------------------------------------------------------------------------------------------
-- The closure state

record Cc (0 r : Roster) where
  constructor MkCc
  forest : DisjointSet
  labelOfRoot : TotalMap Bits32 Bits32
  usersOf : TotalMap Bits32 (Nat, List (User r))
  table : TotalMap (Sig r) (User r)

rootOf : (Cc r) -> Bits32 -> Bits32
rootOf cc n = classRoot n cc.forest

labelOf : (Cc r) -> Bits32 -> Bits32
labelOf cc n = let rt = rootOf cc n in mapGetOr rt rt cc.labelOfRoot

sigOf : (Cc r) -> (User r) -> (Sig r)
sigOf cc (UKey info kind cols) = SKey info.infoRel kind cols (map (\c => labelOf cc (info.offset + c)) cols)

||| The pairs of nodes two users with one signature make equal: two atoms of one relation, so of one column count.
congruent : (User r) -> (User r) -> List (Bits32, Bits32)
congruent (UKey ia _ _) (UKey ib _ _) =
  if ia.atomPos == ib.atomPos then [] else map (\c => (ia.offset + c, ib.offset + c)) (range32 0 ia.infoArity)

||| Files users under their signatures, collecting the pairs each collision makes equal.
file : List (User r) -> (Cc r) -> ((Cc r), List (Bits32, Bits32))
file us cc0 = go us cc0 []
  where
    go : List (User r) -> (Cc r) -> List (Bits32, Bits32) -> ((Cc r), List (Bits32, Bits32))
    go [] cc acc = (cc, acc)
    go (u :: rest) cc acc =
      let s = sigOf cc u in
      case mapGet s cc.table of
        Found other => go rest cc (congruent u other ++ acc)
        Missing => go rest ({ table $= insertMap s u } cc) acc

||| Merges two roots: the surviving class keeps the label with more users, and the losing label's users are filed again.
merge : Bits32 -> Bits32 -> (Cc r) -> ((Cc r), List (Bits32, Bits32))
merge ra rb cc =
  let la = mapGetOr ra ra cc.labelOfRoot
      lb = mapGetOr rb rb cc.labelOfRoot
      usersA = mapGetOr (the Nat 0, the (List (User r)) []) la cc.usersOf
      usersB = mapGetOr (the Nat 0, the (List (User r)) []) lb cc.usersOf
   in if fst usersA >= fst usersB
        then keepLabel la usersA lb usersB
        else keepLabel lb usersB la usersA
  where
    keepLabel : Bits32 -> (Nat, List (User r)) -> Bits32 -> (Nat, List (User r)) -> ((Cc r), List (Bits32, Bits32))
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
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
  propagate _ [] cc = cc
  propagate budget ((a, b) :: rest) cc =
    let ra = rootOf cc a
        rb = rootOf cc b
     in if ra == rb
          then propagate budget rest cc
          else mergeWithin budget ra rb rest cc

  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
  mergeWithin Z _ _ _ cc = cc
  mergeWithin (S budget) ra rb rest cc =
    let (cc', new) = merge ra rb cc
     in propagate budget (new ++ rest) cc'

-- ---------------------------------------------------------------------------------------------------------------
-- (Region r) facts

||| What backs a determination rule: a key of atom `a` (which fires only when `a` lies in the joined atoms),
||| or a pure congruent immutable function application (which holds in every tuple, independent of any table's keys).
data RuleSource = KeyOfAtom Bits32 | PureFn

||| A determination rule over classes: a key of an atom fixes the atom's row, and a congruent immutable application's
||| arguments fix its value, so when every class of `ruleDeps` is determined, every class of `ruleYields` is.
record Rule where
  constructor MkRule
  ruleSource : RuleSource
  ruleDeps : List Bits32
  ruleYields : List Bits32

||| The closed region (internal: read through Facts q at).
record RegionFacts (0 r : Roster) where
  constructor MkRegionFacts
  region : (Region r)
  nodeIndex : TotalMap (Term r) Bits32
  atomInfos : List (AtomInfo r)
  ||| Each atom's column class roots in column order `[0 .. arity - 1]`, precomputed once in `closeInterned`.
  atomColRoots : TotalMap Bits32 (List Bits32)
  ||| Each term the region mentions, in order, with the node interning gave it.
  headNodes : List ((Term r), Bits32)
  ||| Each order comparison's operands, as their nodes.
  rangeNodes : List (Bits32, Bits32)
  ||| Each order comparison's operands resolved to class roots once in `closeInterned`.
  rangeRoots : List (Bits32, Bits32)
  closed : DisjointSet
  nodeCount : Bits32
  bounds : TotalMap Bits32 (Fixed r)
  ||| Dynamic-pin summary per class root (preserving parameter/claim/outer bindings even when `FConst` wins `fixedRank`).
  dynBounds : TotalMap Bits32 DynPin
  ||| Cached `mapKeys bounds` (each bound class root, once).
  boundKeys : List Bits32
  ||| Cached `mapValues (const ()) bounds` so `available` and `initKnown` never rebuild the bound-class map.
  boundSet : TotalMap Bits32 ()
  ||| For each atom, the classes of congruent immutable applications reading slots of that atom alone (plus fixed terms).
  atomApps : TotalMap Bits32 (List ClassId)
  rules : List (Nat, Rule)
  ||| Key rules indexed by atom position, so `KeysOf within` gathers only those atoms' rules without scanning `rules`.
  atomRules : TotalMap Bits32 (List (Nat, Rule))
  ||| Pure-function determination rules (active regardless of `within`).
  pureRules : List (Nat, Rule)
  rulesOn : TotalMap Bits32 (List (Nat, Rule))
  ||| Literal-set constraints (`x IN (...)`, bare bools, pure `OR`s) indexed by class root and directly by term.
  classInSets : TotalMap Bits32 (List (NonEmpty (Constant r)))
  termInSets : TotalMap (Term r) (List (NonEmpty (Constant r)))
  ||| Literal comparisons indexed by class root and directly by term.
  classLits : TotalMap Bits32 (List (CmpOp, Constant r))
  termLits : TotalMap (Term r) (List (CmpOp, Constant r))
  ||| Partial unique keys whose selection predicate was proved implied for each atom position.
  firedPartials : TotalMap Bits32 (List (PartialKey r))

||| The outcome of closing a region: its facts; or proof that it has no row, two distinct canonical constants in one class; or a
||| key of an atom naming a column past its arity (a producer's bug, reported, never dropped: keys are positions until the
||| schema types them).
data Closed : (0 r : Roster) -> Type where
  ClosedFacts : (RegionFacts r) -> (Closed r)
  ClosedEmpty : (left : (Constant r)) -> (right : (Constant r)) -> (Closed r)
  KeyPastArity : (atom : Bits32) -> (col : Bits32) -> (Closed r)

data BoundsOutcome : (0 r : Roster) -> Type where
  BoundsOk : TotalMap Bits32 (Fixed r) -> (BoundsOutcome r)
  BoundsClash : (Constant r) -> (Constant r) -> (BoundsOutcome r)

||| Each class's binding, from its fixed nodes: the first of a constant, a parameter, a claim and an outer column
||| (`fixedRank`), a canonical constant before a syntactic one; two canonical constants of one class that differ make
||| the region empty.
classBounds : (Bits32 -> Bits32) -> List (Bits32, (Term r)) -> (BoundsOutcome r)
classBounds root nodes = go nodes emptyMap
  where
    go : List (Bits32, (Term r)) -> TotalMap Bits32 (Fixed r) -> (BoundsOutcome r)
    go [] acc = BoundsOk acc
    go ((n, TFixed new) :: rest) acc =
      let rt = root n
       in case (new, lookupMap rt acc) of
            (_, Missing) => go rest (insertMap rt new acc)
            (FConst k@(Canonical _ _), Found (FConst k'@(Canonical _ _))) =>
              if k == k' then go rest acc else BoundsClash k' k
            (FConst (Canonical _ _), Found (FConst (Syntactic _ _))) => go rest (insertMap rt new acc)
            (_, Found old) => go rest (if fixedRank new > fixedRank old then insertMap rt new acc else acc)
    go (_ :: rest) acc = go rest acc

||| Dynamic-pin map per equivalence class root from every `TFixed` node in the region (`FParam`, `FClaim`, `FOuter`, or
||| `FApply` mentioning one — never `FConst`, never `now()`/`TOpaque`, never under `OR`, never `<>`).
classDynBounds : (Bits32 -> Bits32) -> List (Bits32, (Term r)) -> TotalMap Bits32 DynPin
classDynBounds root nodes = go nodes emptyMap
  where
    go : List (Bits32, (Term r)) -> TotalMap Bits32 DynPin -> TotalMap Bits32 DynPin
    go [] acc = acc
    go ((n, TFixed fx) :: rest) acc =
      case fixedDynPin fx of
        NoDynPin => go rest acc
        dp =>
          let rt = root n
              merged = case lookupMap rt acc of
                         Missing => dp
                         Found prev => combineDynPin prev dp
           in go rest (insertMap rt merged acc)
    go (_ :: rest) acc = go rest acc

||| The determination rules: an atom's every column by any of its keys, and by no dependency when the atom reads a
||| `Let` binding already proved to yield at most one row (`singleLets`).
rulesOf : List Nat -> (Bits32 -> Bits32) -> List (AtomInfo r) -> List Rule
rulesOf singleLets root infos = concatMap keyRules infos
  where
    keyRules : (AtomInfo r) -> List Rule
    keyRules info =
      let cols = distinct (map (\c => root (info.offset + c)) (range32 0 info.infoArity))
          declared = map (\k => MkRule (KeyOfAtom info.atomPos) (distinct (map (\c => root (info.offset + c)) k)) cols) info.infoKeys
       in case info.infoRel of
            LetBound n => if elem n singleLets then MkRule (KeyOfAtom info.atomPos) [] cols :: declared else declared
            _ => declared

-- The interned node of column `c` of atom `a`, when `a` is an atom of the region and `c` lies within its arity.
slotNodeOf : List (AtomInfo r) -> Bits32 -> Bits32 -> Lookup Bits32
slotNodeOf [] _ _ = Missing
slotNodeOf (info :: rest) a c =
  if info.atomPos == a
    then if c < info.infoArity then Found (info.offset + c) else Missing
    else slotNodeOf rest a c

mutual
  -- The (atom, col) slots a congruent immutable application reads, or Missing when any subterm is opaque.
  viewSlots : (ViewTerm r) -> Lookup (List (Nat, Nat))
  viewSlots (ViewSlot a c) = Found [(a, c)]
  viewSlots (ViewOuter _ _) = Found []
  viewSlots (ViewConst _ _ _) = Found []
  viewSlots (ViewParam _ _) = Found []
  viewSlots (ViewClaim _) = Found []
  viewSlots (ViewApp _ _ _ as) = viewsSlots as
  viewSlots (ViewSumTag _ x) = viewSlots x
  viewSlots (ViewSumField x _ _ _) = viewSlots x
  viewSlots (ViewOpaque _) = Missing

  viewsSlots : List (ViewTerm r) -> Lookup (List (Nat, Nat))
  viewsSlots [] = Found []
  viewsSlots (v :: vs) = case (viewSlots v, viewsSlots vs) of
    (Found xs, Found ys) => Found (xs ++ ys)
    _ => Missing

lookupAll : (a -> Lookup b) -> List a -> Lookup (List b)
lookupAll _ [] = Found []
lookupAll f (x :: xs) = case (f x, lookupAll f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

isCongruentView : ViewTerm r -> Bool
isCongruentView (ViewApp _ _ _ _) = True
isCongruentView (ViewSumTag _ _) = True
isCongruentView (ViewSumField _ _ _ _) = True
isCongruentView _ = False

||| Pure functional-dependency rules from congruent immutable applications (`TOpaque (ViewApp / ViewSumTag / ViewSumField ...)`): once every slot
||| class an application reads is determined, the application's own class is determined too.
appRules : (Bits32 -> Bits32) -> List (AtomInfo r) -> List (Bits32, (Term r)) -> List Rule
appRules root infos nodes = concatMap one nodes
  where
    one : (Bits32, (Term r)) -> List Rule
    one (n, TOpaque v) =
      if isCongruentView v then case viewSlots v of
        Found ss => case lookupAll (\(a, c) => slotNodeOf infos (cast a) (cast c)) ss of
          Found sns => case distinct (map root sns) of
            [] => []
            deps@(_ :: _) => [MkRule PureFn deps [root n]]
          Missing => []
        Missing => []
      else []
    one _ = []

data SlotAtoms = NoSlots | OneAtom Bits32 | MultipleOrOpaque

combineSlotAtoms : SlotAtoms -> SlotAtoms -> SlotAtoms
combineSlotAtoms NoSlots x = x
combineSlotAtoms x NoSlots = x
combineSlotAtoms (OneAtom a) (OneAtom b) = if a == b then OneAtom a else MultipleOrOpaque
combineSlotAtoms _ _ = MultipleOrOpaque

mutual
  viewSlotAtoms : (ViewTerm r) -> SlotAtoms
  viewSlotAtoms (ViewSlot a _) = OneAtom (cast a)
  viewSlotAtoms (ViewOuter _ _) = NoSlots
  viewSlotAtoms (ViewConst _ _ _) = NoSlots
  viewSlotAtoms (ViewParam _ _) = NoSlots
  viewSlotAtoms (ViewClaim _) = NoSlots
  viewSlotAtoms (ViewApp _ _ _ as) = viewsSlotAtoms as
  viewSlotAtoms (ViewSumTag _ x) = viewSlotAtoms x
  viewSlotAtoms (ViewSumField x _ _ _) = viewSlotAtoms x
  viewSlotAtoms (ViewOpaque _) = MultipleOrOpaque

  viewsSlotAtoms : List (ViewTerm r) -> SlotAtoms
  viewsSlotAtoms [] = NoSlots
  viewsSlotAtoms (v :: vs) = combineSlotAtoms (viewSlotAtoms v) (viewsSlotAtoms vs)

||| For each atom `outer`, the classes of congruent immutable applications reading slots of `outer` alone (plus fixed
||| terms, no opaque subterms and no slots of any other atom): PostgreSQL evaluates each as a parameterized index
||| condition on any inner atom when `outer` drives a nested loop.
atomAppClasses : (Bits32 -> Bits32) -> List (Bits32, (Term r)) -> TotalMap Bits32 (List ClassId)
atomAppClasses root nodes = foldl add emptyMap nodes
  where
    add : TotalMap Bits32 (List ClassId) -> (Bits32, (Term r)) -> TotalMap Bits32 (List ClassId)
    add m (n, TOpaque v) =
      if isCongruentView v then case viewSlotAtoms v of
        OneAtom outer => insertMap outer (MkClassId (root n) :: entriesAt outer m) m
        _ => m
      else m
    add m _ = m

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
    go i (ru :: rest) acc on = go (S i) rest ((i, ru) :: acc) (addOn (i, ru) ru.ruleDeps on)

internPairs : List ((Term r), (Term r)) -> (Interner r) -> (List (Bits32, Bits32), (Interner r))
internPairs [] it = ([], it)
internPairs ((l, rgt) :: rest) it =
  let (a, it') = intern l it
      (b, it'') = intern rgt it'
      (ps, itN) = internPairs rest it'' in
  ((a, b) :: ps, itN)

||| Every unconditional key of every atom, once.
keyUsers : List (AtomInfo r) -> List (User r)
keyUsers infos = concatMap (\info => map (UKey info UnconditionalKey) info.infoKeys) infos

||| Each node's users: a key of an atom uses each of its distinct columns.
usersOfNodes : List (User r) -> TotalMap Bits32 (Nat, List (User r))
usersOfNodes us = foldl add emptyMap (concatMap keyUses us)
  where
    keyUses : (User r) -> List (Bits32, (User r))
    keyUses u = map (\c => (u.userAtom.offset + c, u)) (distinct u.keyCols)

    add : TotalMap Bits32 (Nat, List (User r)) -> (Bits32, (User r)) -> TotalMap Bits32 (Nat, List (User r))
    add m (n, u) = let (c, us) = mapGetOr (0, []) n m in insertMap n (S c, u :: us) m

-- Register newly-fired partial-key users on the current labels of their key columns in `cc.usersOf`.
addUsersToCc : List (User r) -> (Cc r) -> (Cc r)
addUsersToCc us cc0 =
  let pairs = concatMap (\u => map (\c => (labelOf cc0 (u.userAtom.offset + c), u)) (distinct u.keyCols)) us
   in { usersOf := foldl addOne cc0.usersOf pairs } cc0
  where
    addOne : TotalMap Bits32 (Nat, List (User r)) -> (Bits32, (User r)) -> TotalMap Bits32 (Nat, List (User r))
    addOne m (lbl, u) = let (c, existing) = mapGetOr (0, []) lbl m in insertMap lbl (S c, u :: existing) m

constTy : Constant r -> ScalarTy r
constTy (Canonical t _) = t
constTy (Syntactic t _) = t

constLit : Constant r -> Literal
constLit (Canonical _ l) = l
constLit (Syntactic _ l) = l

isRefinementTy : ScalarTy r -> Bool
isRefinementTy (TyRefinement _) = True
isRefinementTy _ = False

isEnumTy : ScalarTy r -> Bool
isEnumTy (TyEnum _) = True
isEnumTy _ = False

sameLitValue : Literal -> Literal -> Bool
sameLitValue (LitText a) (LitText b) = a == b
sameLitValue (LitTyped a) (LitTyped b) = a == b
sameLitValue (LitText a) (LitTyped b) = a == b
sameLitValue (LitTyped a) (LitText b) = a == b
sameLitValue (LitInteger a) (LitInteger b) = a == b
sameLitValue (LitInteger a) (LitTyped b) = show a == b
sameLitValue (LitTyped a) (LitInteger b) = a == show b
sameLitValue (LitDecimal a) (LitDecimal b) = a == b
sameLitValue (LitDecimal a) (LitTyped b) = a == b
sameLitValue (LitTyped a) (LitDecimal b) = a == b
sameLitValue (LitBool a) (LitBool b) = a == b
sameLitValue _ _ = False

-- Whether two constants on one subject represent the same value (same type, or a refinement and its non-refinement
-- non-enum base via `FnAtBase`, and matching literal spelling; distinct spellings of syntactic types such as `1.0` vs
-- `1.00` stay False).
sameConst : Constant r -> Constant r -> Bool
sameConst a b =
  let ta = constTy a
      tb = constTy b
   in (ta == tb || (isRefinementTy ta && not (isRefinementTy tb) && not (isEnumTy tb))
                || (isRefinementTy tb && not (isRefinementTy ta) && not (isEnumTy ta)))
        && sameLitValue (constLit a) (constLit b)

||| Whether two constants on one subject are provably distinct values: only types whose literals have one canonical
||| spelling per value (booleans, fixed-width/natural integers, NFC text and enumeration handles).
export
distinctConst : Constant r -> Constant r -> Bool
distinctConst a b =
  let ta = constTy a
      tb = constTy b
   in if ta /= tb then False
        else case (ta, constLit a, constLit b) of
          (TyBool, LitBool x, LitBool y) => x /= y
          (TyInt2, LitInteger x, LitInteger y) => x /= y
          (TyInt4, LitInteger x, LitInteger y) => x /= y
          (TyInt8, LitInteger x, LitInteger y) => x /= y
          (TyNatural, LitInteger x, LitInteger y) => x /= y
          (TyText, LitText x, LitText y) => x /= y
          (TyText, LitTyped x, LitTyped y) => x /= y
          (TyText, LitText x, LitTyped y) => x /= y
          (TyText, LitTyped x, LitText y) => x /= y
          (TyEnum _, LitText x, LitText y) => x /= y
          (TyEnum _, LitTyped x, LitTyped y) => x /= y
          (TyEnum _, LitText x, LitTyped y) => x /= y
          (TyEnum _, LitTyped x, LitText y) => x /= y
          _ => False

eqCmpOp : CmpOp -> CmpOp -> Bool
eqCmpOp CmpEq CmpEq = True
eqCmpOp CmpNe CmpNe = True
eqCmpOp CmpLt CmpLt = True
eqCmpOp CmpLe CmpLe = True
eqCmpOp CmpGt CmpGt = True
eqCmpOp CmpGe CmpGe = True
eqCmpOp _ _ = False

cmpHolds : CmpOp -> Constant r -> Constant r -> Bool
cmpHolds CmpEq v k = sameConst v k
cmpHolds CmpNe v k = distinctConst v k
cmpHolds op (Canonical ta (LitInteger x)) (Canonical tb (LitInteger y)) =
  ta == tb && case op of
    CmpLt => x < y
    CmpLe => x <= y
    CmpGt => x > y
    CmpGe => x >= y
    CmpEq => x == y
    CmpNe => x /= y
cmpHolds _ _ _ = False

termRootOf : (Bits32 -> Bits32) -> TotalMap (Term r) Bits32 -> Term r -> Lookup Bits32
termRootOf root _ (TSlot sl) = Found (root sl.slotNode)
termRootOf root nodeIdx t = mapLookup root (mapGet t nodeIdx)

buildConstraintMaps : (Bits32 -> Bits32) -> TotalMap (Term r) Bits32 -> Region r
                   -> (TotalMap Bits32 (List (NonEmpty (Constant r))), TotalMap (Term r) (List (NonEmpty (Constant r))),
                       TotalMap Bits32 (List (CmpOp, Constant r)), TotalMap (Term r) (List (CmpOp, Constant r)))
buildConstraintMaps root nodeIdx reg =
  let (cIn, tIn) = foldl addIn (emptyMap, emptyMap) reg.inSets
      (cLt, tLt) = foldl addLit (emptyMap, emptyMap) reg.literals
   in (cIn, tIn, cLt, tLt)
  where
    addIn : (TotalMap Bits32 (List (NonEmpty (Constant r))), TotalMap (Term r) (List (NonEmpty (Constant r))))
         -> (Term r, NonEmpty (Constant r))
         -> (TotalMap Bits32 (List (NonEmpty (Constant r))), TotalMap (Term r) (List (NonEmpty (Constant r))))
    addIn (cm, tm) (t, vs) =
      let tm' = insertMap t (vs :: entriesAt t tm) tm
       in case termRootOf root nodeIdx t of
            Found rt => (insertMap rt (vs :: entriesAt rt cm) cm, tm')
            Missing => (cm, tm')

    addLit : (TotalMap Bits32 (List (CmpOp, Constant r)), TotalMap (Term r) (List (CmpOp, Constant r)))
          -> (Term r, CmpOp, Constant r)
          -> (TotalMap Bits32 (List (CmpOp, Constant r)), TotalMap (Term r) (List (CmpOp, Constant r)))
    addLit (cm, tm) (t, op, c) =
      let tm' = insertMap t ((op, c) :: entriesAt t tm) tm
       in case termRootOf root nodeIdx t of
            Found rt => (insertMap rt ((op, c) :: entriesAt rt cm) cm, tm')
            Missing => (cm, tm')

subjectTermAt : Bits32 -> Bits32 -> Bits32 -> PartialSubject r -> Lookup (Term r)
subjectTermAt atomPos off ar (SubjectCol c) =
  if c < ar then Found (TSlot (MkSlot atomPos c (off + c))) else Missing
subjectTermAt atomPos _ ar (SubjectSumTag tagTy c) =
  if c < ar then Found (TOpaque (ViewSumTag tagTy (ViewSlot (cast atomPos) (cast c)))) else Missing

subjectEvidence : (Bits32 -> Bits32) -> TotalMap (Term r) Bits32 -> TotalMap Bits32 (Fixed r)
               -> TotalMap Bits32 (List (NonEmpty (Constant r))) -> TotalMap (Term r) (List (NonEmpty (Constant r)))
               -> TotalMap Bits32 (List (CmpOp, Constant r)) -> TotalMap (Term r) (List (CmpOp, Constant r))
               -> Bits32 -> Bits32 -> Bits32 -> PartialSubject r
               -> (List (NonEmpty (Constant r)), List (CmpOp, Constant r))
subjectEvidence root nodeIdx bs cIn tIn cLt tLt atomPos off ar subj =
  case subjectTermAt atomPos off ar subj of
    Missing => ([], [])
    Found t =>
      let eqOf : List (CmpOp, Constant r) -> List (NonEmpty (Constant r))
          eqOf = concatMap (\(op, c) => case op of { CmpEq => [MkNonEmpty c []]; _ => [] })
          directSets = eqOf (entriesAt t tLt) ++ entriesAt t tIn
          directCmps = entriesAt t tLt
       in case termRootOf root nodeIdx t of
            Missing => (directSets, directCmps)
            Found rt =>
              let boundSet = case lookupMap rt bs of
                    Found (FConst c) => [MkNonEmpty c []]
                    _ => []
                  clsCmps = entriesAt rt cLt
               in (boundSet ++ eqOf clsCmps ++ entriesAt rt cIn ++ directSets, clsCmps ++ directCmps)

impliesPartialConjunct : (Bits32 -> Bits32) -> TotalMap (Term r) Bits32 -> TotalMap Bits32 (Fixed r)
                      -> TotalMap Bits32 (List (NonEmpty (Constant r))) -> TotalMap (Term r) (List (NonEmpty (Constant r)))
                      -> TotalMap Bits32 (List (CmpOp, Constant r)) -> TotalMap (Term r) (List (CmpOp, Constant r))
                      -> AtomInfo r -> PartialConjunct r -> Bool
impliesPartialConjunct root nodeIdx bs cIn tIn cLt tLt info (PredIn subj allowed) =
  let (sets, _) = subjectEvidence root nodeIdx bs cIn tIn cLt tLt info.atomPos info.offset info.infoArity subj
   in any (\vs => all (\v => any (\k => sameConst v k) (neToList allowed)) (neToList vs)) sets
impliesPartialConjunct root nodeIdx bs cIn tIn cLt tLt info (PredCmp subj op k) =
  let (sets, cmps) = subjectEvidence root nodeIdx bs cIn tIn cLt tLt info.atomPos info.offset info.infoArity subj
   in any (\(op', c) => eqCmpOp op' op && sameConst c k) cmps
        || any (\vs => all (\v => cmpHolds op v k) (neToList vs)) sets

partialTermNode : Bits32 -> Bits32 -> Bits32 -> TotalMap (Term r) Bits32 -> PartialKeyTerm r -> Lookup Bits32
partialTermNode _ off ar _ (PKeyCol c) =
  if c < ar then Found (off + c) else Missing
partialTermNode atomPos _ ar nodeIdx (PKeySumField c tg fl ft) =
  if c < ar then mapGet (TOpaque (ViewSumField (ViewSlot (cast atomPos) (cast c)) tg fl ft)) nodeIdx else Missing

plainPartialCols : NonEmpty (PartialKeyTerm r) -> Lookup (List Bits32)
plainPartialCols (MkNonEmpty t ts) = case (one t, go ts) of
  (Found c, Found cs) => Found (c :: cs)
  _ => Missing
  where
    one : PartialKeyTerm r -> Lookup Bits32
    one (PKeyCol c) = Found c
    one (PKeySumField _ _ _ _) = Missing
    go : List (PartialKeyTerm r) -> Lookup (List Bits32)
    go [] = Found []
    go (x :: xs) = case (one x, go xs) of
      (Found c, Found cs) => Found (c :: cs)
      _ => Missing

record PartialClosure (0 r : Roster) where
  constructor MkPartialClosure
  pcCc : Cc r
  pcBounds : TotalMap Bits32 (Fixed r)
  pcClassIn : TotalMap Bits32 (List (NonEmpty (Constant r)))
  pcTermIn : TotalMap (Term r) (List (NonEmpty (Constant r)))
  pcClassLit : TotalMap Bits32 (List (CmpOp, Constant r))
  pcTermLit : TotalMap (Term r) (List (CmpOp, Constant r))
  pcRules : List Rule
  pcFired : TotalMap Bits32 (List (PartialKey r))

||| Closes interned pairs over the interned region, applying any partial unique keys and single-row let bindings in
||| `env`.
closeInternedWith : ClosureEnv r -> (Region r) -> List (AtomInfo r) -> List ((Term r), Bits32) -> List (Bits32, Bits32) -> List (Bits32, Bits32) -> (Interner r)
                 -> (Closed r)
closeInternedWith env reg infos heads pairs ranges it =
  let nodes = map (\(t, n) => (n, t)) (mapToList it.nodeOf)
      users = keyUsers infos
      cc0 = MkCc disjointSet emptyMap (usersOfNodes users) emptyMap
      (cc1, congruences) = file users cc0
      cc = propagate (cast it.nextNode) (congruences ++ pairs) cc1
   in case closePartials cc of
        Left (l, rgt) => ClosedEmpty l rgt
        Right pc =>
          let root = rootOf pc.pcCc
              (byIx, on) = indexRules (rulesOf env.singleLets root infos ++ pc.pcRules ++ appRules root infos nodes)
              apps = atomAppClasses root nodes
              (aRules, pRules) = partitionRules byIx
              colRoots = foldl (\m, info => insertMap info.atomPos (map (\c => root (info.offset + c)) (range32 0 info.infoArity)) m) emptyMap infos
              rRoots = map (\(x, y) => (root x, root y)) ranges
              bSet = mapValues (const ()) pc.pcBounds
              dynBs = classDynBounds root nodes
           in ClosedFacts (MkRegionFacts reg it.nodeOf infos colRoots heads ranges rRoots pc.pcCc.forest it.nextNode pc.pcBounds dynBs (mapKeys pc.pcBounds) bSet apps byIx aRules pRules on pc.pcClassIn pc.pcTermIn pc.pcClassLit pc.pcTermLit pc.pcFired)
  where
    partitionRules : List (Nat, Rule) -> (TotalMap Bits32 (List (Nat, Rule)), List (Nat, Rule))
    partitionRules = go emptyMap []
      where
        go : TotalMap Bits32 (List (Nat, Rule)) -> List (Nat, Rule) -> List (Nat, Rule)
          -> (TotalMap Bits32 (List (Nat, Rule)), List (Nat, Rule))
        go am pm [] = (am, pm)
        go am pm (ir@(_, ru) :: rest) = case ru.ruleSource of
          KeyOfAtom a => go (insertMap a (ir :: entriesAt a am) am) pm rest
          PureFn => go am (ir :: pm) rest

    closePartials : Cc r -> Either (Constant r, Constant r) (PartialClosure r)
    closePartials ccStart =
      let nodes = map (\(t, n) => (n, t)) (mapToList it.nodeOf) in
      if mapSize env.partialKeys == 0
        then
          let root = rootOf ccStart in
          case classBounds root nodes of
            BoundsClash l rgt => Left (l, rgt)
            BoundsOk bs =>
              let (cIn, tIn, cLt, tLt) = buildConstraintMaps root it.nodeOf reg
               in Right (MkPartialClosure ccStart bs cIn tIn cLt tLt [] emptyMap)
        else
          let candidates = concatMap (\info => case info.infoRel of { Table q => map (\pk => (info, pk)) (entriesAt q env.partialKeys); _ => [] }) infos
           in loop (S (length candidates)) [] ccStart nodes candidates
      where
        activeFor : (Bits32 -> Bits32) -> TotalMap Bits32 (Fixed r)
                 -> TotalMap Bits32 (List (NonEmpty (Constant r))) -> TotalMap (Term r) (List (NonEmpty (Constant r)))
                 -> TotalMap Bits32 (List (CmpOp, Constant r)) -> TotalMap (Term r) (List (CmpOp, Constant r))
                 -> List (AtomInfo r, PartialKey r) -> List (AtomInfo r, PartialKey r)
        activeFor root bs cIn tIn cLt tLt =
          filter (\(info, pk) => all (impliesPartialConjunct root it.nodeOf bs cIn tIn cLt tLt info) (neToList pk.partialPred))

        finish : Cc r -> TotalMap Bits32 (Fixed r)
              -> TotalMap Bits32 (List (NonEmpty (Constant r))) -> TotalMap (Term r) (List (NonEmpty (Constant r)))
              -> TotalMap Bits32 (List (CmpOp, Constant r)) -> TotalMap (Term r) (List (CmpOp, Constant r))
              -> List (AtomInfo r, PartialKey r) -> PartialClosure r
        finish ccCur bs cIn tIn cLt tLt active =
          let root = rootOf ccCur
              rules = concatMap (\(info, pk) =>
                        case lookupAll (partialTermNode info.atomPos info.offset info.infoArity it.nodeOf) (neToList pk.partialTerms) of
                          Found depNodes =>
                            let cols = distinct (map (\c => root (info.offset + c)) (range32 0 info.infoArity))
                             in [MkRule (KeyOfAtom info.atomPos) (distinct (map root depNodes)) cols]
                          Missing => []) active
              firedMap = foldl (\m, (info, pk) => insertMap info.atomPos (pk :: entriesAt info.atomPos m) m) emptyMap active
           in MkPartialClosure ccCur bs cIn tIn cLt tLt rules firedMap

        loop : Nat -> List (Bits32, Nat) -> Cc r -> List (Bits32, Term r) -> List (AtomInfo r, PartialKey r)
            -> Either (Constant r, Constant r) (PartialClosure r)
        loop Z _ ccCur nodes candidates =
          let root = rootOf ccCur in
          case classBounds root nodes of
            BoundsClash l rgt => Left (l, rgt)
            BoundsOk bs =>
              let (cIn, tIn, cLt, tLt) = buildConstraintMaps root it.nodeOf reg
               in Right (finish ccCur bs cIn tIn cLt tLt (activeFor root bs cIn tIn cLt tLt candidates))
        loop (S fuel) filed ccCur nodes candidates =
          let root = rootOf ccCur in
          case classBounds root nodes of
            BoundsClash l rgt => Left (l, rgt)
            BoundsOk bs =>
              let (cIn, tIn, cLt, tLt) = buildConstraintMaps root it.nodeOf reg
                  active = activeFor root bs cIn tIn cLt tLt candidates
                  newPlain = concatMap (\(info, pk) =>
                               if elem (info.atomPos, pk.partialKeyId) filed then []
                                 else case plainPartialCols pk.partialTerms of
                                   Found cs => if all (\c => c < info.infoArity) cs
                                                 then [((info.atomPos, pk.partialKeyId), UKey info (PartialKeyId pk.partialKeyId) cs)]
                                                 else []
                                   Missing => []) active
               in case newPlain of
                    [] => Right (finish ccCur bs cIn tIn cLt tLt active)
                    (_ :: _) =>
                      let newIds = map fst newPlain
                          newUsers = map snd newPlain
                          (ccFiled, newCong) = file newUsers (addUsersToCc newUsers ccCur)
                          ccNext = propagate (cast it.nextNode) newCong ccFiled
                       in loop fuel (newIds ++ filed) ccNext nodes candidates

||| Closes a region under `env` (partial unique keys and single-row let bindings).
closeRegionWith : ClosureEnv r -> (Region r) -> (Closed r)
closeRegionWith env reg =
  case keyPastArity 0 reg.atoms of
    Found (a, c) => KeyPastArity a c
    Missing => closeValid
  where
    -- a key column at or past its atom's column count names another atom's slot: the producer's bug, reported
    keyPastArity : Bits32 -> List (RegionAtom r) -> Lookup (Bits32, Bits32)
    keyPastArity _ [] = Missing
    keyPastArity i (a :: rest) =
      case findFirst (\c => c >= a.arity) (concatMap neToList a.keys) of
        Found c => Found (i, c)
        Missing => keyPastArity (i + 1) rest

    -- slots, then the head's terms, then the equalities' others
    closeValid : (Closed r)
    closeValid =
      let (infos, it0) = internAtoms reg.atoms
          (heads, it1) = internAll reg.mentioned it0
          (pairs, it2) = internPairs reg.equalities it1
          (ranges, it3) = internPairs reg.ranges it2 in
      closeInternedWith env reg infos heads pairs ranges it3

||| Closes a region (see the module header).
closeRegion : (Region r) -> (Closed r)
closeRegion = closeRegionWith noClosureEnv

-- ---------------------------------------------------------------------------------------------------------------
-- Reading the facts

||| What binds a class for one evaluation.
classBound : (RegionFacts r) -> ClassId -> (Bound r)
classBound f (MkClassId c) = case lookupMap c f.bounds of { Found x => BoundBy x; Missing => Free }

-- ---------------------------------------------------------------------------------------------------------------
-- Determination: the functional-dependency closure of a set of classes

-- A set of classes (raw; exported as `ClassesAt q at`).
record ClassSet where
  constructor MkClassSet
  members : TotalMap Bits32 ()

classSetFromList : List ClassId -> ClassSet
classSetFromList cs = MkClassSet (foldl (\m, c => insertMap c.classRoot () m) emptyMap cs)

inClassSet : ClassId -> ClassSet -> Bool
inClassSet c s = memberMap c.classRoot s.members

classSetToList : ClassSet -> List ClassId
classSetToList s = map MkClassId (mapKeys s.members)

||| The classes bound for one evaluation (a constant, a parameter or an outer column).
boundClasses : (RegionFacts r) -> List ClassId
boundClasses f = map MkClassId f.boundKeys

record DState where
  constructor MkDState
  known : TotalMap Bits32 ()
  waiting : TotalMap Nat Nat

||| Which rules a closure fires: every atom's keys, or the keys of the given atoms alone.
data Firing : Type where
  AllRules : Firing
  KeysOf : TotalMap Bits32 () -> List Bits32 -> Firing

fires : Firing -> Rule -> Bool
fires AllRules _ = True
fires (KeysOf atoms _) ru = case ru.ruleSource of
  KeyOfAtom a => memberMap a atoms
  PureFn => True

activeRulesOf : (RegionFacts r) -> Firing -> List (Nat, Rule)
activeRulesOf f AllRules = f.rules
activeRulesOf f (KeysOf _ atoms) = foldl (\acc, a => entriesAt a f.atomRules ++ acc) f.pureRules atoms

mutual
  -- `remaining` bounds the classes not yet known. A pass that learns classes spends one of it, so it never runs out
  -- while a class is left to learn; and the set reached is sound whatever happens, since only fired rules add to it.
  drain : (RegionFacts r) -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
  drain _ _ _ [] st = st
  drain f which remaining (c :: rest) st =
    let (st', learnt) = visit f which c st
     in continue f which remaining rest learnt st'

  continue : (RegionFacts r) -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
  continue f which remaining rest [] st = drain f which remaining rest st
  continue _ _ Z _ _ st = st
  continue f which (S remaining) rest learnt st = drain f which remaining (learnt ++ rest) st

  ||| Counts down every rule waiting on `c`; a rule whose count reaches zero adds its yields.
  visit : (RegionFacts r) -> Firing -> Bits32 -> DState -> (DState, List Bits32)
  visit f which c st = fire (mapGetOr [] c f.rulesOn) st []
    where
      learn : List Bits32 -> DState -> List Bits32 -> (DState, List Bits32)
      learn [] s acc = (s, acc)
      learn (y :: ys) s acc =
        if memberMap y s.known then learn ys s acc else learn ys ({ known $= insertMap y () } s) (y :: acc)

      fire : List (Nat, Rule) -> DState -> List Bits32 -> (DState, List Bits32)
      fire [] s acc = (s, acc)
      fire ((ix, rule) :: rs) s acc =
        case mapGet ix s.waiting of
          Found (S Z) =>
            let s' = { waiting $= insertMap ix 0 } s in
            if fires which rule
              then let (s'', acc') = learn rule.ruleYields s' acc in fire rs s'' acc'
              else fire rs s' acc
          Found (S k) => fire rs ({ waiting $= insertMap ix k } s) acc
          _ => fire rs s acc

-- Incremental drain starting from an already-closed `DState`, recording every newly learned class root (disjoint from
-- the starting `DState`'s `known`) so `Analysis.Bounds` obtains `own \ known` directly without rebuilding or filtering.
mutual
  drainDelta : (RegionFacts r) -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> List Bits32 -> (DState, List Bits32)
  drainDelta _ _ _ [] st added = (st, added)
  drainDelta f which remaining (c :: rest) st added =
    let (st', learnt) = visit f which c st
     in continueDelta f which remaining rest learnt st' added

  continueDelta : (RegionFacts r) -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> List Bits32 -> (DState, List Bits32)
  continueDelta f which remaining rest [] st added = drainDelta f which remaining rest st added
  continueDelta _ _ Z _ _ st added = (st, added)
  continueDelta f which (S remaining) rest learnt st added =
    drainDelta f which remaining (learnt ++ rest) st (learnt ++ added)

||| Whether a closure starts from the region's bound classes too, or from the given classes alone.
public export
data Seed : Type where
  WithBound : Seed
  GivenOnly : Seed

initKnown : Seed -> (RegionFacts r) -> List ClassId -> List (Nat, Rule) -> TotalMap Bits32 ()
initKnown seedMode f start rules =
  let m0 = case seedMode of
             WithBound => f.boundSet
             GivenOnly => emptyMap
      m1 = foldl (\m, c => insertMap c.classRoot () m) m0 start
   in foldl (\m, (_, ru) => if isNil ru.ruleDeps then foldl (\acc, y => insertMap y () acc) m ru.ruleYields else m) m1 rules

initKnownFromMap : Seed -> (RegionFacts r) -> TotalMap Bits32 () -> List (Nat, Rule) -> TotalMap Bits32 ()
initKnownFromMap seedMode f startMap rules =
  let m1 = case seedMode of
             WithBound => if mapSize startMap == 0 then f.boundSet
                          else if mapSize f.boundSet == 0 then startMap
                          else unionMapWith const f.boundSet startMap
             GivenOnly => startMap
   in foldl (\m, (_, ru) => if isNil ru.ruleDeps then foldl (\acc, y => insertMap y () acc) m ru.ruleYields else m) m1 rules

initWaiting : List (Nat, Rule) -> TotalMap Nat Nat
initWaiting = foldl (\m, (i, ru) => case ru.ruleDeps of
                                      [] => m
                                      ds => insertMap i (length ds) m) emptyMap

closeOverState : Seed -> (RegionFacts r) -> Firing -> List ClassId -> DState
closeOverState seedMode f which start =
  let rules = activeRulesOf f which
      known0 = initKnown seedMode f start rules
   in case rules of
        [] => MkDState known0 emptyMap
        _ =>
          let waiting0 = initWaiting rules
           in if mapSize waiting0 == 0
                then MkDState known0 emptyMap
                else drain f which (cast f.nodeCount) (mapKeys known0) (MkDState known0 waiting0)

closeOverStateFromMap : Seed -> (RegionFacts r) -> Firing -> TotalMap Bits32 () -> DState
closeOverStateFromMap seedMode f which startMap =
  let rules = activeRulesOf f which
      known0 = initKnownFromMap seedMode f startMap rules
   in case rules of
        [] => MkDState known0 emptyMap
        _ =>
          let waiting0 = initWaiting rules
           in if mapSize waiting0 == 0
                then MkDState known0 emptyMap
                else drain f which (cast f.nodeCount) (mapKeys known0) (MkDState known0 waiting0)

closeOverFrom : Seed -> (RegionFacts r) -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start = MkClassSet (closeOverState seedMode f which start).known

closeOver : (RegionFacts r) -> Firing -> List ClassId -> ClassSet
closeOver = closeOverFrom WithBound

||| Every class the given classes determine, with the bound classes, under the region's keys: the
||| functional-dependency closure (Beeri and Bernstein's counters, linear in the rules' sizes).
determined : (RegionFacts r) -> List ClassId -> ClassSet
determined f start = closeOver f AllRules start

||| Every class the given classes (and, `WithBound`, the bound ones) determine in the join of the atoms `within` alone:
||| the keys of those atoms only (a key of an atom outside the join constrains none of its rows). Bounds of sub-joins read it.
determinedWithin : Seed -> (RegionFacts r) -> (within : List AtomId) -> List ClassId -> ClassSet
determinedWithin seedMode f within start =
  let posList = map (.atomIx) within
      atomSet = foldl (\m, a => insertMap a () m) emptyMap posList
   in closeOverFrom seedMode f (KeysOf atomSet posList) start

||| Every class whose value is available from the given classes and the bound ones before a further row is read: those
||| classes alone (a class another atom's key determines counts only once that atom's row is read). An index seek
||| reads it.
available : (RegionFacts r) -> List ClassId -> ClassSet
available f [] = MkClassSet f.boundSet
available f start = MkClassSet (foldl (\m, c => insertMap c.classRoot () m) f.boundSet start)

-- ---------------------------------------------------------------------------------------------------------------
-- Logical.Rel's regions

cast32 : Nat -> Bits32
cast32 = cast

||| A literal at its type as the closure's constant, by what its key identifies there.
export
constantOf : (ScalarTy r) -> Literal -> (Constant r)
constantOf t v = case litIdentity t v of
  ValueClass   => Canonical t v
  SpellingOnly => Syntactic t v

||| A view term read as the closure reads a term given from outside the region's own walk (`viewTermIn`): a column of
||| an atom, by its rule position and column, which the region's atoms decide; or any other term.
data ViewRead : (0 r : Roster) -> Type where
  SlotRead : (atom : Nat) -> (col : Nat) -> (ViewRead r)
  TermRead : (Term r) -> (ViewRead r)

mutual
  ||| Whether a view is fixed for one evaluation of the region: it holds no slot and no opaque term, so it is a
  ||| constant, a parameter, a claim, an outer column or an application (`ViewApp`: immutable, congruent) of such terms.
  viewFixed : (ViewTerm r) -> Bool
  viewFixed (ViewSlot _ _) = False
  viewFixed (ViewOpaque _) = False
  viewFixed (ViewApp _ _ _ as) = viewsFixed as
  viewFixed (ViewSumTag _ x) = viewFixed x
  viewFixed (ViewSumField x _ _ _) = viewFixed x
  viewFixed _ = True

  viewsFixed : List (ViewTerm r) -> Bool
  viewsFixed [] = True
  viewsFixed (v :: vs) = viewFixed v && viewsFixed vs

||| An application's view as a term: fixed (`FApply`) when it is `viewFixed`, else opaque.
appTerm : (ViewTerm r) -> (Term r)
appTerm v = if viewFixed v then TFixed (FApply v) else TOpaque v

||| A view term as the closure reads it. An application is one term, by its function and its arguments' views: one
||| application of one function to the same argument terms is one value, but congruence (equal arguments, equal values)
||| fails under PostgreSQL's `=` for functions that see more than a type's equality (numeric 1.0 = 1.00, yet their text
||| and scale differ), so no application joins a class through its arguments. One of fixed terms only is fixed
||| (`appTerm`).
readView : (ViewTerm r) -> (ViewRead r)
readView (ViewSlot a c) = SlotRead a c
readView (ViewOuter row c) = TermRead (TFixed (FOuter (cast32 row) (cast32 c)))
readView (ViewConst ValueClass t v) = TermRead (TFixed (FConst (Canonical t v)))
readView (ViewConst SpellingOnly t v) = TermRead (TFixed (FConst (Syntactic t v)))
readView (ViewParam n t) = TermRead (TFixed (FParam n t))
readView (ViewClaim c) = TermRead (TFixed (FClaim (claimDeclaration c) (claimField c)))
readView v@(ViewApp _ _ _ _) = TermRead (appTerm v)
readView v@(ViewSumTag _ _) = TermRead (appTerm v)
readView v@(ViewSumField _ _ _ _) = TermRead (appTerm v)
readView v@(ViewOpaque _) = TermRead (TOpaque v)

||| The columns of a region's atoms, counted: the first node of the next atom (rule order).
atomsWidth : Atoms {r} renv cenv out -> Bits32
atomsWidth AtomsNil = 0
atomsWidth (AtomsSnoc rest a) = atomsWidth rest + atomWidth (atomHeadingOf a)
  where
    atomWidth : HeadingOf {r} h -> Bits32
    atomWidth (MkHeadingOf h) = cast32 (length (attributes h))
atomsWidth (AtomsBuiltin rest b hd) = atomsWidth rest + cast32 (builtinArity b)

||| The term of row `pos`, column `col` of a region's row context: a column of one of its atoms (row 0 is the last
||| atom in rule order), with the node its atom's earlier atoms place it at, or a column of a correlated outer row.
||| Walked on the atoms themselves, so a row of the context is an atom or an outer row, never neither.
slotTerm : Atoms {r} renv cenv out -> (pos : Nat) -> (col : Nat) -> (Term r)
slotTerm AtomsNil           pos   col = TFixed (FOuter (cast32 pos) (cast32 col))
slotTerm (AtomsSnoc rest _) Z     col =
  TSlot (MkSlot (cast32 (atomsCount rest)) (cast32 col) (atomsWidth rest + cast32 col))
slotTerm (AtomsSnoc rest _) (S k) col = slotTerm rest k col
slotTerm (AtomsBuiltin rest _ hd) Z     col =
  TSlot (MkSlot (cast32 (atomsCount rest)) (cast32 col) (atomsWidth rest + cast32 col))
slotTerm (AtomsBuiltin rest _ hd) (S k) col = slotTerm rest k col

mutual
  ||| A typed scalar term of a region as the closure's term: a column by its row in the region's row context, a
  ||| literal, a parameter and a claim as fixed terms, a refinement's value at its base as the value itself, any other term
  ||| opaque by its view.
  termOfExpr : Atoms {r} renv cenv out -> Expr out tp -> (Term r)
  termOfExpr atoms (ECol row c)    = slotTerm atoms (rowPos row) (colPos c)
  termOfExpr _     (ELit t v)    = TFixed (FConst (constantOf t v))
  termOfExpr _     (EParam nm t) = TFixed (FParam nm t)
  termOfExpr _     (EClaim c)    = TFixed (FClaim (claimDeclaration c) (claimField c))
  -- a refinement's value at its base is the same value (a refinement only narrows its base, and its equality is its
  -- base's), so it is its argument's term: an equality on `x` at its base binds `x` itself, and seeks its index
  -- (PostgreSQL relabels a domain to its base, which an index of the column matches)
  termOfExpr atoms e@(EApply (FnAtBase _ _ _) args) = soleArgTerm atoms args (appTerm (viewTerm (atomsCount atoms) e))
  termOfExpr atoms e             = appTerm (viewTerm (atomsCount atoms) e)

  -- an application's sole argument's term, else the application's own
  soleArgTerm : Atoms {r} renv cenv out -> Args {r} out ts -> (Term r) -> (Term r)
  soleArgTerm atoms (ArgCons x ArgNil) _ = termOfExpr atoms x
  soleArgTerm _ _ own = own

||| The equalities a region's conjuncts state (`Logical.Rel.equalityRead`), in order.
equalitiesOf : Atoms {r} renv cenv out -> List (Expr out TyBool) -> List ((Term r), (Term r))
equalitiesOf _ [] = []
equalitiesOf atoms (c :: cs) = case equalityRead c of
  EqualityOf a b => (termOfExpr atoms a, termOfExpr atoms b) :: equalitiesOf atoms cs
  NotAnEquality  => equalitiesOf atoms cs

||| The operands of each order comparison a region's conjuncts state (`<`, `<=`, `>`, `>=` at one type), in order.
rangesOf : Atoms {r} renv cenv out -> List (Expr out TyBool) -> List ((Term r), (Term r))
rangesOf _ [] = []
rangesOf atoms (c :: cs) = case comparisonRead c of
  ComparisonOf a b => (termOfExpr atoms a, termOfExpr atoms b) :: rangesOf atoms cs
  NotAComparison => rangesOf atoms cs

||| Each comparison of a term with a literal a region's conjuncts state, the term first, in order.
literalsOf : Atoms {r} renv cenv out -> List (Expr out TyBool) -> List ((Term r), CmpOp, (Constant r))
literalsOf _ [] = []
literalsOf atoms (c :: cs) = case literalComparisonRead c of
  AgainstLiteral a op t v => (termOfExpr atoms a, op, constantOf t v) :: literalsOf atoms cs
  NotAgainstLiteral => literalsOf atoms cs

mutual
  disjunctsOf : Expr {r} out TyBool -> List (Expr {r} out TyBool)
  disjunctsOf (EOr a b rest) = disjunctsOf a ++ disjunctsOf b ++ disjunctsList rest
  disjunctsOf e = [e]

  disjunctsList : List (Expr {r} out TyBool) -> List (Expr {r} out TyBool)
  disjunctsList [] = []
  disjunctsList (e :: es) = disjunctsOf e ++ disjunctsList es

gatherLookup : (a -> Lookup b) -> List a -> Lookup (List b)
gatherLookup _ [] = Found []
gatherLookup f (x :: xs) = case (f x, gatherLookup f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

-- One conjunct read as a term constrained to a non-empty list of constants: `x IN (l0, l1, ...)`, a bare boolean
-- column `x` (`= true`), or a pure disjunction of equalities, `IN`s and bare booleans on one term.
inSetOne : Atoms {r} renv cenv out -> Expr {r} out TyBool -> Lookup (Term r, NonEmpty (Constant r))
inSetOne atoms (EIn x l0 ls) =
  let tp = exprTy x
   in Found (termOfExpr atoms x, MkNonEmpty (constantOf tp l0) (map (constantOf tp) ls))
inSetOne atoms e@(ECol _ _) =
  Found (termOfExpr atoms e, MkNonEmpty (constantOf {r} TyBool (LitBool True)) [])
inSetOne atoms e@(EOr _ _ _) = case gatherLookup (disjPart atoms) (disjunctsOf e) of
  Found ((t0, c0) :: rest) =>
    if all (\(t', _) => t' == t0) rest
      then Found (t0, MkNonEmpty c0.neHead (c0.neTail ++ concatMap (neToList . snd) rest))
      else Missing
  _ => Missing
  where
    disjPart : Atoms {r} renv cenv out -> Expr {r} out TyBool -> Lookup (Term r, NonEmpty (Constant r))
    disjPart as (EIn x l0 ls) =
      let tp = exprTy x
       in Found (termOfExpr as x, MkNonEmpty (constantOf tp l0) (map (constantOf tp) ls))
    disjPart as d@(ECol _ _) =
      Found (termOfExpr as d, MkNonEmpty (constantOf {r} TyBool (LitBool True)) [])
    disjPart as d = case literalComparisonRead d of
      AgainstLiteral subj CmpEq ty lit => Found (termOfExpr as subj, MkNonEmpty (constantOf ty lit) [])
      _ => Missing
inSetOne _ _ = Missing

||| Each literal-set constraint a region's conjuncts state (`IN`, bare boolean column, or pure `OR` on one term).
inSetsOf : Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> List ((Term r), NonEmpty (Constant r))
inSetsOf _ [] = []
inSetsOf atoms (c :: cs) = case inSetOne atoms c of
  Found entry => entry :: inSetsOf atoms cs
  Missing => inSetsOf atoms cs

distinctGinCols : List (Bits32, GinKind) -> List (Bits32, GinKind)
distinctGinCols = go []
  where
    go : List (Bits32, GinKind) -> List (Bits32, GinKind) -> List (Bits32, GinKind)
    go acc [] = reverse acc
    go acc (x :: xs) = if elem x acc then go acc xs else go (x :: acc) xs

||| Minimum contiguous ASCII alphanumeric (`[0-9A-Za-z]`) run required for PostgreSQL `pg_trgm`'s `gin_trgm_ops`
||| to extract at least one trigram from `LIKE '%needle%'` under every locale rather than scanning the entire GIN index.
public export
minTrigramAlnumRun : Integer
minTrigramAlnumRun = 3

||| Whether a trigram `Contains` needle is proven to contain a contiguous run of at least 3 ASCII alphanumeric
||| characters (`[0-9A-Za-z]`).
public export
data TrigramNeedlePin = TrigramNeedlePinned | TrigramNeedleUnproven

isAsciiAlnum : Char -> Bool
isAsciiAlnum c =
  (c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')

data PrefixRun = InAlnumPrefix | PastAlnumPrefix

strAlnumBound : String -> (TextAlnumKind, Integer, Integer, Integer)
strAlnumBound s = go AllAlnumText 0 0 0 InAlnumPrefix (unpack s)
  where
    go : TextAlnumKind -> Integer -> Integer -> Integer -> PrefixRun -> List Char -> (TextAlnumKind, Integer, Integer, Integer)
    go k pref cur best _ [] = (k, pref, cur, best)
    go k pref cur best st (c :: cs) =
      if isAsciiAlnum c
        then
          let cur' = cur + 1
              pref' = case st of
                InAlnumPrefix => pref + 1
                PastAlnumPrefix => pref in
          go k pref' cur' (max best cur') st cs
        else go GeneralText pref 0 best PastAlnumPrefix cs

catTextAlnum : (TextAlnumKind, Integer, Integer, Integer) -> (TextAlnumKind, Integer, Integer, Integer)
            -> (TextAlnumKind, Integer, Integer, Integer)
catTextAlnum (ak, ap, as_, ab) (bk, bp, bs, bb) =
  let k = case (ak, bk) of
            (AllAlnumText, AllAlnumText) => AllAlnumText
            (AllAlnumText, GeneralText) => GeneralText
            (GeneralText, AllAlnumText) => GeneralText
            (GeneralText, GeneralText) => GeneralText
      pref = case ak of
               AllAlnumText => ap + bp
               GeneralText => ap
      suff = case bk of
               AllAlnumText => as_ + bs
               GeneralText => bs
      best = max (max ab bb) (as_ + bp) in
  (k, pref, suff, best)

mutual
  ||| Proven lower bound `(kind, pref, suff, best)` on contiguous ASCII alphanumeric (`[0-9A-Za-z]`) runs
  ||| inside a text expression, combining:
  ||| - string literals (`ELit TyText (LitText s)`),
  ||| - text-refinement pattern bounds (`FnAtBase _ TyText (TextAlnumBound k p sf b)`), and
  ||| - concatenation (`FnText Concat`).
  ||| Bare `char_length` checks are never counted because `"!!!"` has length 3 yet extracts zero trigrams.
  export
  exprAlnumBound : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> Expr {r} ctx tp -> (TextAlnumKind, Integer, Integer, Integer)
  exprAlnumBound (ELit TyText (LitText s)) = strAlnumBound s
  exprAlnumBound (EApply (FnAtBase _ TyText (TextAlnumBound k p sf b)) _) = (k, p, sf, b)
  exprAlnumBound (EApply (FnText Concat) as) = concatAlnumBound as
  exprAlnumBound _ = (GeneralText, 0, 0, 0)

  concatAlnumBound : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 ts : List (ScalarTy r)} -> Args {r} ctx ts -> (TextAlnumKind, Integer, Integer, Integer)
  concatAlnumBound (ArgCons a (ArgCons b ArgNil)) = catTextAlnum (exprAlnumBound a) (exprAlnumBound b)
  concatAlnumBound _ = (GeneralText, 0, 0, 0)

||| Whether a trigram `Contains` needle is proven to contain a contiguous run of at least 3 ASCII alphanumeric
||| characters (`[0-9A-Za-z]`), so `gin_trgm_ops` extracts at least one trigram and avoids scanning the whole GIN index.
export
trigramNeedlePin : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> Expr {r} ctx tp -> TrigramNeedlePin
trigramNeedlePin needle =
  let (_, _, _, best) = exprAlnumBound needle in
  if best >= minTrigramAlnumRun then TrigramNeedlePinned else TrigramNeedleUnproven

pairGin : GinKind -> Atoms {r} renv cenv out -> Args {r} out ts -> Lookup (Bits32, Bits32, GinKind, DynPin)
pairGin gk atoms (ArgCons subj (ArgCons needle ArgNil)) =
  case (termOfExpr atoms subj, termOfExpr atoms needle) of
    (TSlot (MkSlot a c _), TFixed fx) =>
      let dp = case gk of
                 GinTrigram => case trigramNeedlePin needle of
                   TrigramNeedlePinned => fixedDynPin fx
                   TrigramNeedleUnproven => NoDynPin
                 GinSearch => fixedDynPin fx in
      Found (a, c, gk, dp)
    _ => Missing
pairGin _ _ _ = Missing

ginSlot : Atoms {r} renv cenv out -> Expr {r} out TyBool -> Lookup (Bits32, Bits32, GinKind, DynPin)
ginSlot atoms (EApply (FnText Contains) args) = pairGin GinTrigram atoms args
ginSlot atoms (EApply (FnSearch WebsearchMatches _) args) = pairGin GinSearch atoms args
ginSlot atoms (EApply (FnSearch PlainMatches _) args) = pairGin GinSearch atoms args
ginSlot _ _ = Missing

||| Each GIN-indexable conjunct (`Contains`, `WebsearchMatches`, `PlainMatches`, or disjunction thereof on one atom)
||| whose query/needle terms are fixed for the region: `(atomPos, distinct (colPos, GinKind), dynamic pin across every
||| disjunct — for `Contains`, held only when every disjunct's needle is dynamic and proven to contain at least 3
||| consecutive ASCII alphanumeric characters)`.
ginsOf : Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> List (Bits32, NonEmpty (Bits32, GinKind), DynPin)
ginsOf atoms allCs = go allCs
  where
    go : List (Expr {r} out TyBool) -> List (Bits32, NonEmpty (Bits32, GinKind), DynPin)
    go [] = []
    go (c :: cs) = case gatherLookup (ginSlot atoms) (disjunctsOf c) of
      Found ((a, col, gk, dp0) :: rest) =>
        if all (\(a', _, _, _) => a' == a) rest
          then
            let dp = foldl (\acc, (_, _, _, d) => allDynPin acc d) dp0 rest in
            case distinctGinCols ((col, gk) :: map (\(_, c', k', _) => (c', k')) rest) of
              (g0 :: more) => (a, MkNonEmpty g0 more, dp) :: go cs
              [] => go cs
          else go cs
      _ => go cs

||| The terms a region's head states, in attribute order.
headTermsOf : Atoms {r} renv cenv out -> Proj out fs -> List (Term r)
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
atomOfViewWith : List Nat -> (ViewAtom r) -> (RegionAtom r)
atomOfViewWith singleLets v =
  let keys = map (neMap cast32) v.declaredKeys
   in case v.identity of
        OfRelation q => MkRegionAtom (Table q) (cast32 v.arity) keys Distinct Unbounded
        OfDerived q => MkRegionAtom (Derived q) (cast32 v.arity) keys Distinct Unbounded
        OfLet n =>
          let single = elem n singleLets
              dist = if single || not (isNil keys) then Distinct else Duplicates
           in MkRegionAtom (LetBound n) (cast32 v.arity) keys dist (LetRows n)
        OfRows p@(RowsOfParam _) => MkRegionAtom (RowsParam p) (cast32 v.arity) (keys ++ wholeHeading v.arity) Distinct (ParamRows p)
        -- the tuples a write added to a relation: rows of that relation, so a set keyed as it is, as many as the write added
        OfRows p@(RowsAdded _) => MkRegionAtom (RowsParam p) (cast32 v.arity) (keys ++ wholeHeading v.arity) Distinct (ParamRows p)
        -- a nested read's parent rows: one entry per parent row, so a column subset may repeat
        OfRows RowsOfParent => MkRegionAtom (RowsParam RowsOfParent) (cast32 v.arity) keys Duplicates (ParamRows RowsOfParent)
        OfValues rows => MkRegionAtom (ConstantRows rows) (cast32 v.arity) keys Duplicates (Rows (length rows))
        OfCall fn args => MkRegionAtom (CallRows fn args) (cast32 v.arity) keys Duplicates (DeclaredRows fn)
        -- a builtin view is made by builtinAtom from the builtin itself, which knows its rows per call
        OfBuiltin n => MkRegionAtom (BuiltinRowsAt n) (cast32 v.arity) keys Duplicates Unbounded

atomOfView : (ViewAtom r) -> (RegionAtom r)
atomOfView = atomOfViewWith []

||| A builtin as the closure's atom at its place `n`: its rows may repeat (two provider rows may give one row), no key,
||| and as many per row of what its arguments read as its function yields: at most one (rest, splitLast; sized as one
||| row, a factor of its providers' rows in the region's product), or a number no schema fact bounds.
export
builtinAtom : Nat -> Builtin ctx h -> (RegionAtom r)
builtinAtom n b = MkRegionAtom (BuiltinRowsAt n) (cast32 (builtinArity b)) [] Duplicates (case builtinRows b of
  AtMostOneRow => Rows 1
  RowsOfItsArguments => Unbounded)



-- ---------------------------------------------------------------------------------------------------------------
-- The regions of a term, and their facts indexed by the term and the region's path

||| A term as the index of its regions' facts.
public export
whole : {renv, cenv : List (Heading r)} -> {h : (Heading r)} -> Rel {r} renv cenv h -> (SomeRel r)
whole q = MkSomeRel renv cenv h q

||| A structural path from a term `q` to one of its subterms: the term itself, or a child of a node on the path (a
||| grouping's or an order's input, a union's arm, a recursive rule's base or arm, a let's definition or body, a
||| dependent join's left or right side). A region's facts and every proof about it are indexed by `q` and this path,
||| so two passes that reach one region agree by unification, and a proof about one region never serves another.
public export
data RegionAt : (0 q : (SomeRel r)) -> (0 sub : (SomeRel r)) -> Type where
  AtRoot : RegionAt {r} q q
  AtGroupInput : RegionAt {r} q (MkSomeRel renv cenv hd (GroupBy hd rh g m)) -> RegionAt {r} q (MkSomeRel renv cenv l rh)
  AtOrderInput : RegionAt {r} q (MkSomeRel renv cenv h (OrderLimit rh spec m)) -> RegionAt {r} q (MkSomeRel renv cenv h rh)
  AtUnionFirst : RegionAt {r} q (MkSomeRel renv cenv h (FacetUnion a b cs m)) -> RegionAt {r} q (MkSomeRel renv cenv h a)
  AtUnionSecond : RegionAt {r} q (MkSomeRel renv cenv h (FacetUnion a b cs m)) -> RegionAt {r} q (MkSomeRel renv cenv h b)
  AtUnionMore : Elem c cs -> RegionAt {r} q (MkSomeRel renv cenv h (FacetUnion a b cs m)) -> RegionAt {r} q (MkSomeRel renv cenv h c)
  AtFixBase : RegionAt {r} q (MkSomeRel renv cenv h (Fix base arm m)) -> RegionAt {r} q (MkSomeRel renv cenv h base)
  AtFixArm : RegionAt {r} q (MkSomeRel renv cenv h (Fix base arm m)) -> RegionAt {r} q (MkSomeRel (h :: renv) cenv h arm)
  AtLetDef : RegionAt {r} q (MkSomeRel renv cenv h (Let {l} d body m)) -> RegionAt {r} q (MkSomeRel renv cenv l d)
  AtLetBody : RegionAt {r} q (MkSomeRel renv cenv h (Let {l} d body m)) -> RegionAt {r} q (MkSomeRel (l :: renv) cenv h body)
  AtDJoinLeft : RegionAt {r} q (MkSomeRel renv cenv h (DJoin {l} {rh} k lt rt o m)) -> RegionAt {r} q (MkSomeRel renv cenv l lt)
  AtDJoinRight : RegionAt {r} q (MkSomeRel renv cenv h (DJoin {l} {rh} k lt rt o m)) -> RegionAt {r} q (MkSomeRel renv (l :: cenv) rh rt)

||| One atom of the region at `at`: its position, what the region states of it, and its columns' nodes. Made only by the
||| region's own facts, so its position is one of the region's atoms.
export
data AtomAt : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkAtomAt : (position : Bits32) -> (RegionAtom r) -> (offset : Bits32) -> (arity : Bits32) -> AtomAt {r} q at

export
Eq (AtomAt {r} q at) where
  MkAtomAt a _ _ _ == MkAtomAt b _ _ _ = a == b

export
Ord (AtomAt {r} q at) where
  compare (MkAtomAt a _ _ _) (MkAtomAt b _ _ _) = compare a b

||| The atom's position in its region (the rule's order).
export
atomPosition : AtomAt {r} q at -> Bits32
atomPosition (MkAtomAt p _ _ _) = p

||| What the region states of the atom: its source, column count, keys, distinctness and size.
export
atomOf : AtomAt {r} q at -> (RegionAtom r)
atomOf (MkAtomAt _ a _ _) = a

||| An atom of a region's atoms, by its place, its heading in the type (`AtomHere` is the last atom, the snoc).
public export
data AtomIx : Atoms {r} renv cenv out -> (Heading r) -> Type where
  AtomHere  : {0 rest : Atoms {r} renv cenv mid} -> {0 a : Atom renv cenv h} -> AtomIx (AtomsSnoc rest a) h
  AtomThere : {0 rest : Atoms {r} renv cenv mid} -> {0 a : Atom renv cenv h'} -> AtomIx rest h -> AtomIx (AtomsSnoc rest a) h
  ||| An atom below a builtin (a builtin is no atom an index names: none is merged with another).
  BuiltinThere : {0 rest : Atoms {r} renv cenv mid} -> {0 f : BuiltinFn r} -> {0 b : Builtin mid f} -> {0 hd : builtinHeading f = h'}
              -> AtomIx rest h -> AtomIx (AtomsBuiltin rest b hd) h

||| Each atom of a region with the closure's atom for it, laid out as the atoms are (the last atom outermost).
public export
data AtomsAt : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Atoms {r} renv cenv out -> Type where
  NoAtomsAt   : AtomsAt {r} q at AtomsNil
  AtomsAtSnoc : {0 rest : Atoms {r} renv cenv mid} -> {0 a : Atom renv cenv h} -> AtomsAt {r} q at rest -> AtomAt {r} q at
             -> AtomsAt {r} q at (AtomsSnoc rest a)
  AtomsAtBuiltin : {0 rest : Atoms {r} renv cenv mid} -> {0 f : BuiltinFn r} -> {0 b : Builtin mid f} -> {0 hd : builtinHeading f = h}
                -> AtomsAt {r} q at rest -> AtomAt {r} q at
                -> AtomsAt {r} q at (AtomsBuiltin rest b hd)

||| The closure's atom of each atom of a region: its rule position, what the region states of it, and its first node,
||| by the arithmetic `internAtoms` numbers the region's columns with.
export
atomsAt : (atoms : Atoms {r} renv cenv out) -> AtomsAt {r} q at atoms
atomsAt AtomsNil = NoAtomsAt
atomsAt (AtomsSnoc rest a) =
  let v = viewAtom a in
  AtomsAtSnoc (atomsAt rest) (MkAtomAt (cast32 (atomsCount rest)) (atomOfView v) (atomsWidth rest) (cast32 v.arity))
atomsAt (AtomsBuiltin rest b hd) =
  AtomsAtBuiltin (atomsAt rest)
    (MkAtomAt (cast32 (atomsCount rest)) (builtinAtom (atomsCount rest) b) (atomsWidth rest) (cast32 (builtinArity b)))

||| The closure's atom of an atom, by its place: total, every place is an atom.
export
atomAtOf : AtomsAt {r} q at atoms -> AtomIx {r} atoms h -> AtomAt {r} q at
atomAtOf (AtomsAtSnoc _ x) AtomHere        = x
atomAtOf (AtomsAtSnoc t _) (AtomThere ix)  = atomAtOf t ix
atomAtOf (AtomsAtBuiltin t _) (BuiltinThere ix) = atomAtOf t ix

||| A term of the region at `at` (a column of one of its atoms, or a term its head states) with its node. Made only by
||| the region's own facts, so it is always one the region interned.
export
data RegionTerm : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkRegionTerm : (Term r) -> (node : Bits32) -> RegionTerm {r} q at

||| The term itself.
export
termOf : RegionTerm {r} q at -> (Term r)
termOf (MkRegionTerm t _) = t

||| The atom's columns, in column order.
export
atomColumns : AtomAt {r} q at -> List (RegionTerm {r} q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c (off + c))) (off + c)) (range32 0 n)

||| The closed facts of the region at `at` in `q`: its closure, the terms its head states and its atoms. Made only by
||| `decompose` and `closureAt`.
export
data Facts : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkFacts : (RegionFacts r) -> (heads : List (RegionTerm {r} q at)) -> (atoms : List (AtomAt {r} q at)) -> Facts {r} q at

||| The region's atoms, in the rule's order.
export
atomsOf : Facts {r} q at -> List (AtomAt {r} q at)
atomsOf (MkFacts _ _ as) = as

||| A term of Logical.Rel's view of the region, if the region holds it: every slot of its atoms and every term its
||| selection's equalities or its head state are; a term composed over them (a grouping read through the head, say) is
||| not, and fixes nothing.
public export
data ViewTermIn : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  InRegion : RegionTerm {r} q at -> ViewTermIn {r} q at
  NotInRegion : ViewTermIn {r} q at

export
viewTermIn : Facts {r} q at -> (ViewTerm r) -> ViewTermIn {r} q at
viewTermIn (MkFacts f _ _) v = case readView v of
    SlotRead a c => slotIn f.atomInfos (cast32 a) (cast32 c)
    TermRead t => case nodeOfTerm f.nodeIndex t of
      Found n => InRegion (MkRegionTerm t n)
      Missing => NotInRegion
  where
    -- a column of an atom the region has, at the node its atom's columns start at; any other is no term of it
    slotIn : List (AtomInfo r) -> Bits32 -> Bits32 -> ViewTermIn {r} q at
    slotIn [] _ _ = NotInRegion
    slotIn (info :: infos) a c =
      if info.atomPos == a
        then (if c < info.infoArity
                then InRegion (MkRegionTerm (TSlot (MkSlot a c (info.offset + c))) (info.offset + c))
                else NotInRegion)
        else slotIn infos a c

||| The terms the region's head states, in head order.
export
headTerms : Facts {r} q at -> List (RegionTerm {r} q at)
headTerms (MkFacts _ hs _) = hs

||| A class of the region at `at`. Made only from that region's facts, so a class of one region is never read against
||| another's.
export
data ClassAt : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkClassAt : ClassId -> ClassAt {r} q at

export
Eq (ClassAt {r} q at) where
  MkClassAt a == MkClassAt b = a == b

export
Ord (ClassAt {r} q at) where
  compare (MkClassAt a) (MkClassAt b) = compare a b

||| A set of classes of the region at `at`.
export
data ClassesAt : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkClassesAt : ClassSet -> ClassesAt {r} q at

export
noClasses : ClassesAt {r} q at
noClasses = MkClassesAt (classSetFromList [])

export
classesOf : List (ClassAt {r} q at) -> ClassesAt {r} q at
classesOf cs = MkClassesAt (classSetFromList (map (\(MkClassAt c) => c) cs))

export
memberOf : ClassAt {r} q at -> ClassesAt {r} q at -> Bool
memberOf (MkClassAt c) (MkClassesAt s) = inClassSet c s

export
classesToList : ClassesAt {r} q at -> List (ClassAt {r} q at)
classesToList (MkClassesAt s) = map MkClassAt (classSetToList s)

rawClasses : List (ClassAt {r} q at) -> List ClassId
rawClasses = map (\(MkClassAt c) => c)

||| Why a region has no row: two distinct canonical constants in one class.
export
data Contradiction : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkContradiction : (Constant r) -> (Constant r) -> Contradiction {r} q at

||| A region proved to have no row, with the proof and its atoms: an empty region still runs, and its reads (each
||| table walked, no column bound) still need an index. Made only by the closure, so its atoms are the region's.
export
data EmptyFacts : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkEmptyFacts : (atoms : List (RegionAtom r)) -> (0 why : Contradiction {r} q at) -> EmptyFacts {r} q at

||| The atoms of a region proved empty.
export
emptyAtoms : EmptyFacts {r} q at -> List (RegionAtom r)
emptyAtoms (MkEmptyFacts atoms _) = atoms

||| A region's closure: its facts, or proof it has no row.
public export
data Closure : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  Consistent : Facts {r} q at -> Closure {r} q at
  EmptyRegion : EmptyFacts {r} q at -> Closure {r} q at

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

||| How much of a region a read reaches: every row it holds, or only its first rows: a region of one relation and no
||| predicate under an order and a constant limit (a take of an order, `TopReview`), which a walk of an index serving its
||| order reads for exactly its limit's rows, O(limit · log n), never the relation whole. Or its first row in any
||| order: an existence test's inner side of one relation, no predicate and nothing bound, which asks only whether a
||| row exists (`ReadsAny`), read as a walk of the relation's key index that stops at its first entry, O(log n). Or
||| whether any row its predicates choose exists: an existence test's inner side of one relation under predicates
||| (`ReadsExists`), sought by them as any read is, returning no column but the ones its predicates read of the
||| relation, so an index covering what it binds and tests answers it alone (Analysis.Index's `returned`, Plan.Rel's
||| indexOnlyCovers), its heap never visited; a predicate reading a column past the index sends it to the heap.
public export
data Reach = ReadsAll | ReadsFirst | ReadsAny | ReadsExists (List Nat)

||| One region of a term: its path, its closure, and the order the term wants its rows in (`regionWant`): the one
||| derivation both the index plan (Analysis.Index, so an index delivering it is planned) and the planner (Plan.Rel,
||| the region's wanted order) read; and how much of it the read reaches (`Reach`).
public export
record RegionEntry {0 r : Roster} (0 q : (SomeRel r)) where
  constructor MkRegionEntry
  0 sub : (SomeRel r)
  at : RegionAt {r} q sub
  closure : Closure {r} q at
  want : Want WantedKey
  reach : Reach

||| Every region of a term, each with its closure, in one pass.
public export
record Regions {0 r : Roster} (0 q : (SomeRel r)) where
  constructor MkRegions
  regions : List (RegionEntry {r} q)

-- The facts of a closed region: every head term with the node interning gave it, and every atom with the offsets
-- interning gave its columns, each taken from interning's own answer, so none is looked up again.
closureOf : (RegionFacts r) -> Facts {r} q at
closureOf f =
  MkFacts f (map (\(t, n) => MkRegionTerm t n) f.headNodes)
            (map (\info => MkAtomAt info.atomPos info.infoAtom info.offset info.infoArity) f.atomInfos)

closedOf : List (RegionAtom r) -> (Closed r) -> Outcome (Closure {r} q at)
closedOf _ (ClosedFacts f) = Done (Consistent (closureOf f))
closedOf atoms (ClosedEmpty l rgt) = Done (EmptyRegion (MkEmptyFacts atoms (MkContradiction l rgt)))
closedOf _ (KeyPastArity _ _) =
  Internal (MkIce InAnalysisClosure (PastItsEnd MSlot WholeInstallation))

||| A Join's typed parts as the closure's region: its atoms in rule order, the equalities its selection states and the
||| terms its head states, every column read off the atoms themselves (`slotTerm`).
regionOfWith : List Nat -> Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (Region r)
regionOfWith singleLets atoms sel p =
  let cs = concatMap conjuncts sel in
  MkRegion (map (atomOfViewWith singleLets) (viewAtoms atoms)) (equalitiesOf atoms cs) (headTermsOf atoms p)
           (rangesOf atoms cs) (literalsOf atoms cs) (inSetsOf atoms cs) (ginsOf atoms cs)

regionOf : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (Region r)
regionOf = regionOfWith []

||| The closure of one match region of `q`, at its path, under external partial unique keys and single-row let bindings.
export
closureAtWith : ClosureEnv r -> (0 hd : (Heading r)) -> (atoms : Atoms {r} renv cenv out) -> (sel : List (Expr out TyBool))
             -> (p : Proj out (attributes hd)) -> (0 sb : SetOrBag) -> (0 m : MaskOf (regionMask atoms sel p))
             -> (0 at : RegionAt {r} q (MkSomeRel renv cenv hd (Join hd atoms sel p sb m))) -> Outcome (Closure {r} q at)
closureAtWith env hd atoms sel p sb m _ =
  let reg = regionOfWith env.singleLets atoms sel p
   in closedOf reg.atoms (closeRegionWith env reg)

||| The closure of one match region of `q`, at its path: for a pass that walks `q` itself (a Join where a rule stands,
||| at `AtRoot` of the Join's own term, or a region a structural walk reaches). The same facts `decompose` gives there.
export
closureAt : (0 hd : (Heading r)) -> (atoms : Atoms {r} renv cenv out) -> (sel : List (Expr out TyBool))
         -> (p : Proj out (attributes hd)) -> (0 sb : SetOrBag) -> (0 m : MaskOf (regionMask atoms sel p))
         -> (0 at : RegionAt {r} q (MkSomeRel renv cenv hd (Join hd atoms sel p sb m))) -> Outcome (Closure {r} q at)
closureAt = closureAtWith noClosureEnv

-- A head column read through a projection: a column of its row context's row `row` (the region's atoms, then the
-- correlation rows), a term reading no row (equal throughout the statement, so it never breaks a tie), or a term
-- computed over the rows its mask names.
data Through : Type where
  ThroughColumn : Nat -> Nat -> Through
  ThroughFixed : Through
  ThroughComputed : ThinMask -> Through
  ThroughNone : Through

plainColumn : Expr {r} ctx tp -> Lookup (Nat, Nat)
plainColumn (ECol row c) = Found (rowPos row, colPos c)
plainColumn _ = Missing

through : Proj {r} ctx fs -> Nat -> Through
through ProjNil _ = ThroughNone
through (ProjCons e _) Z = case plainColumn e of
  Found (row, col) => ThroughColumn row col
  Missing => if maskIsEmpty (exprMask e) then ThroughFixed else ThroughComputed (exprMask e)
through (ProjCons _ rest) (S k) = through rest k

-- An order's keys as columns of the ordered term's head.
orderWant : OrderBy {r} (h :: cenv) -> Want HeadKey
orderWant ob = go (ob.firstKey :: ob.laterKeys)
  where
    go : List (OrderKey {r} (h :: cenv)) -> Want HeadKey
    go [] = Wants []
    go (MkOrderKey e d :: ks) = case plainColumn e of
      Found (Z, k) => case go ks of
        Wants rest => Wants (HeadColumn k k d :: rest)
        WantUnplanned u => WantUnplanned u
      _ => WantUnplanned KeyNotOutputColumn

-- A head's wanted order read through the projection of a region of `n` atoms: each key a column of an atom (its
-- position, its column), a key equal throughout the statement dropped.
atomWant : Nat -> Proj {r} out fs -> Want HeadKey -> Want WantedKey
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
letWant : Rel {r} renv cenv h -> Want HeadKey -> Want HeadKey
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

-- An aggregation's input wanted in its group keys' order: the keys its own wanted order names first, in that order
-- and direction, then its other keys ascending, in grouping order, each the input column it groups by; a key that is
-- no column of the input ends the order there. An index serving it hands each group's rows over together, so the
-- groups come off one ordered walk (a GroupAggregate over the index, no sort).
groupWant : Grouping {r} (inner :: cenv) fs -> Want HeadKey -> Want HeadKey
groupWant g w = Wants (wanted ++ rest)
  where
    -- each output position's grouping column, where it is a key over a column of the input
    keyCol : Nat -> Lookup Nat
    keyCol pos = at pos (entries g)
      where
        entries : Grouping {r} ctx gs -> List (Lookup Nat)
        entries GroupNil = []
        entries (GroupKey e more) = (case plainColumn e of
                                       Found (Z, c) => Found c
                                       _ => Missing) :: entries more
        entries (GroupAgg _ _ _ more) = Missing :: entries more
        at : Nat -> List (Lookup Nat) -> Lookup Nat
        at _ [] = Missing
        at Z (x :: _) = x
        at (S k) (_ :: xs) = at k xs

    keys : List Nat
    keys = go Z g
      where
        go : Nat -> Grouping {r} ctx gs -> List Nat
        go _ GroupNil = []
        go n (GroupKey _ more) = n :: go (S n) more
        go n (GroupAgg _ _ _ more) = go (S n) more

    -- the wanted order's leading keys, each a grouping key over an input column
    named : List HeadKey -> List (Nat, Nat, Direction)
    named [] = []
    named (HeadColumn pos _ d :: more) = case keyCol pos of
      Found c => (pos, c, d) :: named more
      Missing => []
    named (HeadComputed _ _ :: _) = []

    leading : List (Nat, Nat, Direction)
    leading = case w of
      Wants ks => named ks
      WantUnplanned _ => []

    wanted : List HeadKey
    wanted = map (\(_, c, d) => HeadColumn c c d) leading

    -- the other keys, ascending, up to the first that is no input column
    rest : List HeadKey
    rest = go (filter (\k => not (elem k (map fst leading))) keys)
      where
        go : List Nat -> List HeadKey
        go [] = []
        go (k :: ks) = case keyCol k of
          Found c => HeadColumn c c Asc :: go ks
          Missing => []

||| A region's wanted order over its atoms, each key a column that its own atom's keys determine from the keys before it
||| and the region's bound classes dropped: it never breaks a tie (a column a parameter binds; the rest of a row once
||| its key is ordered by). Defined with the region's facts below.
regionWant : Closure {r} q at -> Want WantedKey -> Want WantedKey

mutual
  -- Every region of `sub`, its rows wanted in `w`, an order of `sub`'s head: an order's keys pass to its input, a
  -- semijoin's or antijoin's to its left side (its rows), an aggregation's to its input through its group keys
  -- (`groupWant`), a let's to its definition through a body reading the let
  -- alone; no other term's order is its regions'.
  regionsUnder : (0 q : (SomeRel r)) -> (sub : Rel r' c' h') -> RegionAt {r} q (MkSomeRel r' c' h' sub) -> Want HeadKey
              -> Outcome (List (RegionEntry {r} q))
  regionsUnder q (Join hd atoms sel proj sb m) at w =
    mapOutcome (\c => [MkRegionEntry _ at c (regionWant c (atomWant (atomsCount atoms) proj w)) ReadsAll]) (closureAt hd atoms sel proj sb m at)
  regionsUnder q (GroupBy hd rh g m) at w = regionsUnder q rh (AtGroupInput at) (groupWant g w)
  -- an unlimited order over a union also propagates the wanted order into each arm (paged FacetUnion arms preserve it)
  regionsUnder q (OrderLimit rh@(FacetUnion _ _ _ _) (ExactOrder ob Unlimited) m) at _ = regionsUnder q rh (AtOrderInput at) (orderWant ob)
  regionsUnder q (OrderLimit rh@(Join _ (AtomsSnoc AtomsNil _) [] _ _ _) (ExactOrder ob (LimitTo (ELit _ _))) m) at _ =
    mapOutcome (map (\e => { reach := ReadsFirst } e)) (regionsUnder q rh (AtOrderInput at) (orderWant ob))
  regionsUnder q (OrderLimit rh (ExactOrder ob lim) m) at _ = regionsUnder q rh (AtOrderInput at) (orderWant ob)
  regionsUnder q (OrderLimit rh (NearestFirst ob n) m) at _ = regionsUnder q rh (AtOrderInput at) (Wants [])
  -- each arm wants the union's order: an ordered union reads each arm in it (Plan.Rel orders and limits each arm as it)
  regionsUnder q (FacetUnion a b cs m) at w =
    andThen (regionsUnder q a (AtUnionFirst at) w) (\xs =>
    andThen (regionsUnder q b (AtUnionSecond at) w) (\ys =>
    mapOutcome (\zs => xs ++ ys ++ zs) (moreArms q cs w (\e => AtUnionMore e at))))
  regionsUnder q (Fix base arm m) at _ =
    andThen (regionsUnder q base (AtFixBase at) (Wants [])) (\xs => mapOutcome (xs ++) (regionsUnder q arm (AtFixArm at) (Wants [])))
  regionsUnder q (Let d body m) at w =
    andThen (regionsUnder q d (AtLetDef at) (letWant body w)) (\xs => mapOutcome (xs ++) (regionsUnder q body (AtLetBody at) (Wants [])))
  regionsUnder q (DJoin k l rh o m) at w =
    andThen (regionsUnder q l (AtDJoinLeft at) (leftWant o w)) (\xs => mapOutcome (\ys => xs ++ existence ys) (regionsUnder q rh (AtDJoinRight at) (Wants [])))
    where
      -- an existence test over one relation asks only whether a row exists: with nothing bound and no predicate reading
      -- a column (a constant one, `true`, may stand) its one region reaches any first row (ReadsAny); under predicates,
      -- any row they choose (ReadsExists), returning no column either way; every other right side keeps its regions'
      -- reach
      -- the predicates' columns of the test's one relation (row 0 of their context)
      exists : List (List (Nat, Nat)) -> Reach
      exists sel = if all isNil sel then ReadsAny else ReadsExists (nub (map snd (filter (\(row, _) => row == 0) (concat sel))))
      existence : List (RegionEntry {r} q) -> List (RegionEntry {r} q)
      existence ys = case (o, rh) of
        (SemiOut, Join _ (AtomsSnoc AtomsNil (AtomRel _)) sel _ _ _) => map (\e => { reach := exists (map exprCols sel) } e) ys
        (AntiOut, Join _ (AtomsSnoc AtomsNil (AtomRel _)) sel _ _ _) => map (\e => { reach := exists (map exprCols sel) } e) ys
        _ => ys
      leftWant : DOut {r} dk dc dl dr dh -> Want HeadKey -> Want HeadKey
      leftWant SemiOut v = v
      leftWant AntiOut v = v
      leftWant (InnerOut _ _) _ = Wants []
      leftWant (MarkOut _ _) _ = Wants []

  moreArms : (0 q : (SomeRel r)) -> (cs : List (Rel r' c' h')) -> Want HeadKey -> ({0 c : Rel r' c' h'} -> Elem c cs -> RegionAt {r} q (MkSomeRel r' c' h' c))
          -> Outcome (List (RegionEntry {r} q))
  moreArms q [] _ _ = Done []
  moreArms q (c :: rest) w mk =
    andThen (regionsUnder q c (mk Here) w) (\xs => mapOutcome (xs ++) (moreArms q rest w (\e => mk (There e))))

||| How many regions `regionsUnder` lists for a term, in its walk: a match region one, every other term its children's
||| sum. The planner numbers a sub-term's regions by it (the first region of a dependent join's right side is its left
||| side's first plus the left side's count), so a probe's region and the planner's never disagree.
export
regionCount : Rel r' c' h' -> Nat
regionCount (Join _ _ _ _ _ _) = 1
regionCount (GroupBy _ rh _ _) = regionCount rh
regionCount (OrderLimit rh _ _) = regionCount rh
regionCount (FacetUnion a b cs _) = regionCount a + regionCount b + armsCount cs
  where
    armsCount : List (Rel r' c' h') -> Nat
    armsCount [] = 0
    armsCount (c :: rest) = regionCount c + armsCount rest
regionCount (Fix base arm _) = regionCount base + regionCount arm
regionCount (Let d body _) = regionCount d + regionCount body
regionCount (DJoin _ l rh _ _) = regionCount l + regionCount rh

||| Every region of `q` with its closure (Logical.Rel's regions, closed) and the order `q` wants its rows in. A region
||| naming a slot of no atom of its own (never one Logical.Rel builds) is an internal error.
export
decompose : (q : Rel {r} renv cenv h) -> Outcome (Regions (whole q))
decompose q = mapOutcome MkRegions (regionsUnder (whole q) q AtRoot (Wants []))

||| A lazily-closed region entry produced by `decomposeLazy`: its congruence closure is evaluated only when forced,
||| so `Plan.Rel.prepareRegionIn` avoids re-closing inner regions inside already-planned `SharedTest` and
||| `FencedTestSide` subtrees.
public export
record LazyRegionEntry {0 r : Roster} (0 q : SomeRel r) where
  constructor MkLazyRegionEntry
  entry : Lazy (Outcome (RegionEntry {r} q))

mutual
  lazyRegionsUnder : (0 q : (SomeRel r)) -> (sub : Rel r' c' h') -> RegionAt {r} q (MkSomeRel r' c' h' sub) -> Want HeadKey
                  -> List (LazyRegionEntry {r} q)
  lazyRegionsUnder q (Join hd atoms sel proj sb m) at w =
    [MkLazyRegionEntry (Delay (mapOutcome (\c => MkRegionEntry _ at c (regionWant c (atomWant (atomsCount atoms) proj w)) ReadsAll)
                                          (closureAt hd atoms sel proj sb m at)))]
  lazyRegionsUnder q (GroupBy _ rh g _) at w = lazyRegionsUnder q rh (AtGroupInput at) (groupWant g w)
  lazyRegionsUnder q (OrderLimit rh@(FacetUnion _ _ _ _) (ExactOrder ob Unlimited) _) at _ =
    lazyRegionsUnder q rh (AtOrderInput at) (orderWant ob)
  lazyRegionsUnder q (OrderLimit rh@(Join _ (AtomsSnoc AtomsNil _) [] _ _ _) (ExactOrder ob (LimitTo (ELit _ _))) _) at _ =
    map (\(MkLazyRegionEntry e) => MkLazyRegionEntry (Delay (mapOutcome (\x => { reach := ReadsFirst } x) e)))
        (lazyRegionsUnder q rh (AtOrderInput at) (orderWant ob))
  lazyRegionsUnder q (OrderLimit rh (ExactOrder ob _) _) at _ =
    lazyRegionsUnder q rh (AtOrderInput at) (orderWant ob)
  lazyRegionsUnder q (OrderLimit rh (NearestFirst _ _) _) at _ =
    lazyRegionsUnder q rh (AtOrderInput at) (Wants [])
  lazyRegionsUnder q (FacetUnion a b cs _) at w =
    lazyRegionsUnder q a (AtUnionFirst at) w
      ++ lazyRegionsUnder q b (AtUnionSecond at) w
      ++ lazyMoreArms q cs w (\e => AtUnionMore e at)
  lazyRegionsUnder q (Fix base arm _) at _ =
    lazyRegionsUnder q base (AtFixBase at) (Wants []) ++ lazyRegionsUnder q arm (AtFixArm at) (Wants [])
  lazyRegionsUnder q (Let d body _) at w =
    lazyRegionsUnder q d (AtLetDef at) (letWant body w) ++ lazyRegionsUnder q body (AtLetBody at) (Wants [])
  lazyRegionsUnder q (DJoin _ l rh o _) at w =
    lazyRegionsUnder q l (AtDJoinLeft at) (leftWant o w) ++ existence (lazyRegionsUnder q rh (AtDJoinRight at) (Wants []))
    where
      exists : List (List (Nat, Nat)) -> Reach
      exists sel = if all isNil sel then ReadsAny else ReadsExists (nub (map snd (filter (\(row, _) => row == 0) (concat sel))))
      existence : List (LazyRegionEntry {r} q) -> List (LazyRegionEntry {r} q)
      existence ys = case (o, rh) of
        (SemiOut, Join _ (AtomsSnoc AtomsNil (AtomRel _)) sel _ _ _) =>
          map (\(MkLazyRegionEntry e) => MkLazyRegionEntry (Delay (mapOutcome (\x => { reach := exists (map exprCols sel) } x) e))) ys
        (AntiOut, Join _ (AtomsSnoc AtomsNil (AtomRel _)) sel _ _ _) =>
          map (\(MkLazyRegionEntry e) => MkLazyRegionEntry (Delay (mapOutcome (\x => { reach := exists (map exprCols sel) } x) e))) ys
        _ => ys
      leftWant : DOut {r} dk dc dl dr dh -> Want HeadKey -> Want HeadKey
      leftWant SemiOut v = v
      leftWant AntiOut v = v
      leftWant (InnerOut _ _) _ = Wants []
      leftWant (MarkOut _ _) _ = Wants []

  lazyMoreArms : (0 q : (SomeRel r)) -> (cs : List (Rel r' c' h')) -> Want HeadKey
              -> ({0 c : Rel r' c' h'} -> Elem c cs -> RegionAt {r} q (MkSomeRel r' c' h' c))
              -> List (LazyRegionEntry {r} q)
  lazyMoreArms _ [] _ _ = []
  lazyMoreArms q (c :: rest) w mk =
    lazyRegionsUnder q c (mk Here) w ++ lazyMoreArms q rest w (\e => mk (There e))

||| Every region of `q` in exact `decompose` order, with each region's closure deferred until forced.
export
decomposeLazy : (q : Rel {r} renv cenv h) -> List (LazyRegionEntry (whole q))
decomposeLazy q = lazyRegionsUnder (whole q) q AtRoot (Wants [])

-- ---------------------------------------------------------------------------------------------------------------
-- Queries over a region's facts

classOfNode : (RegionFacts r) -> Bits32 -> ClassId
classOfNode f n = MkClassId (classRoot n f.closed)

||| A term's class.
export
termClassOf : Facts {r} q at -> RegionTerm {r} q at -> ClassAt {r} q at
termClassOf (MkFacts f _ _) (MkRegionTerm _ n) = MkClassAt (classOfNode f n)

||| The classes of an atom's columns, in column order.
export
columnClasses : Facts {r} q at -> AtomAt {r} q at -> List (ClassAt {r} q at)
columnClasses (MkFacts f _ _) a = map (MkClassAt . MkClassId) (entriesAt (atomPosition a) f.atomColRoots)

||| Every class available directly from atom `a`'s row when `a` drives a nested loop: `a`'s own columns, and every
||| congruent immutable application (`ViewApp`) reading no slots outside `a` (for example `sha256(a.script)`), which
||| PostgreSQL evaluates over `a`'s row as a parameterized index condition on any inner atom.
export
atomProbeClasses : Facts {r} q at -> AtomAt {r} q at -> List (ClassAt {r} q at)
atomProbeClasses fs@(MkFacts f _ _) a =
  columnClasses fs a ++ map MkClassAt (entriesAt (atomPosition a) f.atomApps)

||| Every class the given classes (and the region's bound ones) determine, under its keys.
export
determinedBy : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
determinedBy (MkFacts f _ _) cs = MkClassesAt (determined f (rawClasses cs))

||| Every class whose value is available from the given classes and the bound ones before a further row is read
||| (the given and bound classes alone): what an index seek can bind.
export
availableFrom : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
availableFrom (MkFacts f _ _) cs = MkClassesAt (available f (rawClasses cs))

||| Every class the given classes determine in the join of `within` alone (those atoms' keys only).
export
determinedWithinAtoms : Seed -> Facts {r} q at -> (within : List (AtomAt {r} q at)) -> List (ClassAt {r} q at) -> ClassesAt {r} q at
determinedWithinAtoms seed (MkFacts f _ _) within cs =
  MkClassesAt (determinedWithin seed f (map (MkAtomId . atomPosition) within) (rawClasses cs))

||| For `Analysis.Bounds.boundFrom`: computes the closure of `given` (and bound classes under `WithBound`) within
||| `atoms` once, then incrementally computes each atom's free classes (`own \ known`, without duplicates) by resuming
||| from that closed `DState` on only the atom's unknown columns.
export
freeClassesPerAtom : Seed -> Facts {r} q at -> (atoms : List (AtomAt {r} q at)) -> (given : ClassesAt {r} q at)
                  -> List (AtomAt {r} q at, List (ClassAt {r} q at))
freeClassesPerAtom seed fs@(MkFacts f _ _) atoms (MkClassesAt givenSet) =
  let posList = map atomPosition atoms
      atomSet = foldl (\m, p => insertMap p () m) emptyMap posList
      which = KeysOf atomSet posList
      stKnown = closeOverStateFromMap seed f which givenSet.members
      hasWaiting = mapSize stKnown.waiting > 0
   in map (freeOf which stKnown hasWaiting) atoms
  where
    addNewRoots : TotalMap Bits32 () -> List Bits32 -> List Bits32 -> (TotalMap Bits32 (), List Bits32)
    addNewRoots k acc [] = (k, acc)
    addNewRoots k acc (rt :: rts) =
      if memberMap rt k
        then addNewRoots k acc rts
        else addNewRoots (insertMap rt () k) (rt :: acc) rts

    freeOf : Firing -> DState -> Bool -> AtomAt {r} q at -> (AtomAt {r} q at, List (ClassAt {r} q at))
    freeOf which stKnown hasWaiting a =
      let (known1, newCols) = addNewRoots stKnown.known [] (entriesAt (atomPosition a) f.atomColRoots)
       in case newCols of
            [] => (a, [])
            _ =>
              if not hasWaiting
                then (a, map (MkClassAt . MkClassId) newCols)
                else
                  let (_, added) = drainDelta f which (cast f.nodeCount) newCols ({ known := known1 } stKnown) newCols
                   in (a, map (MkClassAt . MkClassId) added)

||| Fast path for `Analysis.Bounds.boundSingle`: whether every column of a single atom `a` is determined by `given`
||| (and bound classes under `WithBound`) using `a`'s own keys and pure rules. When no pure rules exist (the common
||| case), checks `a.colRoots` and `a`'s key rules directly against `f.bounds` and `givenSet` with zero map/DState
||| allocation.
export
singleAtomDetermined : Seed -> Facts {r} q at -> AtomAt {r} q at -> ClassesAt {r} q at -> Bool
singleAtomDetermined seed fs@(MkFacts f _ _) a g@(MkClassesAt givenSet) =
  case f.pureRules of
    [] =>
      let hasGiven = mapSize givenSet.members > 0
          roots = entriesAt (atomPosition a) f.atomColRoots
          isKnown : Bits32 -> Bool
          isKnown = case seed of
            WithBound => if hasGiven
                           then \rt => memberMap rt f.bounds || memberMap rt givenSet.members
                           else \rt => memberMap rt f.bounds
            GivenOnly => if hasGiven
                           then \rt => memberMap rt givenSet.members
                           else const False
       in all isKnown roots || any (\(_, ru) => all isKnown ru.ruleDeps) (entriesAt (atomPosition a) f.atomRules)
    (_ :: _) => case freeClassesPerAtom seed fs [a] g of
      [(_, [])] => True
      _ => False

||| What binds a class for one evaluation.
export
boundOfClass : Facts {r} q at -> ClassAt {r} q at -> (Bound r)
boundOfClass (MkFacts f _ _) (MkClassAt c) = classBound f c

||| The region's bound classes (a constant, a parameter, a claim or an outer column fixes each).
export
boundClassesOf : Facts {r} q at -> List (ClassAt {r} q at)
boundClassesOf (MkFacts f _ _) = map MkClassAt (boundClasses f)

columnsIn : Facts {r} q at -> ClassesAt {r} q at -> AtomAt {r} q at -> List Bits32
columnsIn (MkFacts f _ _) (MkClassesAt s) a = go 0 (entriesAt (atomPosition a) f.atomColRoots)
  where
    go : Bits32 -> List Bits32 -> List Bits32
    go _ [] = []
    go col (rt :: rts) = if memberMap rt s.members then col :: go (col + 1) rts else go (col + 1) rts

||| The columns of atom `a` whose values are available from `given` (and the bound classes) before `a` is read: the
||| columns an index seek on `a` can bind by equality.
export
fixedColumns : Facts {r} q at -> (given : List (ClassAt {r} q at)) -> AtomAt {r} q at -> List Bits32
fixedColumns (MkFacts f _ _) [] a = goBound 0 (entriesAt (atomPosition a) f.atomColRoots)
  where
    goBound : Bits32 -> List Bits32 -> List Bits32
    goBound _ [] = []
    goBound col (rt :: rts) = if memberMap rt f.bounds then col :: goBound (col + 1) rts else goBound (col + 1) rts
fixedColumns (MkFacts f _ _) given a =
  let gmap = foldl (\m, (MkClassAt (MkClassId rt)) => insertMap rt () m) emptyMap given
   in goBoth gmap 0 (entriesAt (atomPosition a) f.atomColRoots)
  where
    goBoth : TotalMap Bits32 () -> Bits32 -> List Bits32 -> List Bits32
    goBoth _ _ [] = []
    goBoth gm col (rt :: rts) =
      if memberMap rt f.bounds || memberMap rt gm then col :: goBoth gm (col + 1) rts else goBoth gm (col + 1) rts

||| The GIN-indexed column groups of atom `a`: each entry holds the distinct `(column, GinKind)` pairs of `a` queried
||| together in one GIN-indexable conjunct (`Contains`, `WebsearchMatches`, `PlainMatches`, or a disjunction thereof on
||| `a` whose query/needle terms are fixed for the region).
export
ginGroups : Facts {r} q at -> AtomAt {r} q at -> List (NonEmpty (Bits32, GinKind))
ginGroups (MkFacts f _ _) a =
  case f.region.gins of
    [] => []
    ts => concatMap (\(atPos, cols, _) => if atPos == atomPosition a then [cols] else []) ts

||| Dynamic pin of column `col` of atom `a` via equality in the closure (parameter, claim, or outer correlation row;
||| never bare constants, `<>`, `OR`, or `now()`).
export
dynFixedColPin : Facts {r} q at -> AtomAt {r} q at -> Bits32 -> DynPin
dynFixedColPin (MkFacts f _ _) a col =
  case indexList (cast col) (entriesAt (atomPosition a) f.atomColRoots) of
    Found rt => lookupOr NoDynPin (lookupMap rt f.dynBounds)
    Missing => NoDynPin

||| Dynamic pin of GIN predicates of kind `gk` covering column `col` of atom `a` (holds only when every disjunct of the
||| predicate uses a dynamic needle/query — for `GinTrigram`, also proven to contain 3 consecutive ASCII alphanumerics).
export
dynGinColPin : Facts {r} q at -> AtomAt {r} q at -> Bits32 -> GinKind -> DynPin
dynGinColPin (MkFacts f _ _) a col gk =
  foldl (\acc, (atPos, cols, dp) =>
    if atPos == atomPosition a && elem (col, gk) (neToList cols) then combineDynPin acc dp else acc)
    NoDynPin f.region.gins

||| Dynamic pin of trigram `Contains` predicates covering column `col` of atom `a` (holds only when every disjunct of
||| the `Contains` predicate uses a dynamic needle proven to contain 3 consecutive ASCII alphanumerics).
export
dynTrigramColPin : Facts {r} q at -> AtomAt {r} q at -> Bits32 -> DynPin
dynTrigramColPin f a col = dynGinColPin f a col GinTrigram

||| The literal bounds of atom `a`'s columns, by position: each comparison the region states of one of its columns with a
||| literal, then each column whose class a constant binds, as `= c`. What a seek of `a` knows of its rows before it
||| reads them, from the statement's text alone (a partial index's selection is implied by these, Analysis.Index).
export
literalBounds : Facts {r} q at -> AtomAt {r} q at -> List (Bits32, CmpOp, (Constant r))
literalBounds (MkFacts f _ _) a =
  let stated = case f.region.literals of
                 [] => []
                 ls => concatMap (\(t, op, c) => case t of
                         TSlot sl => if sl.slotAtom == atomPosition a then [(sl.slotCol, op, c)] else []
                         _ => []) ls
      bound = goConst 0 (entriesAt (atomPosition a) f.atomColRoots)
   in stated ++ bound
  where
    goConst : Bits32 -> List Bits32 -> List (Bits32, CmpOp, (Constant r))
    goConst _ [] = []
    goConst col (rt :: rts) = case lookupMap rt f.bounds of
      Found (FConst c) => (col, CmpEq, c) :: goConst (col + 1) rts
      _ => goConst (col + 1) rts

||| The columns of atom `a` an order comparison bounds by a value available from `given` (and the bound classes)
||| before `a` is read: the columns an index seek on `a` can range over after its equality prefix.
export
rangedColumns : Facts {r} q at -> (given : List (ClassAt {r} q at)) -> AtomAt {r} q at -> List Bits32
rangedColumns (MkFacts f _ _) given a =
  case f.rangeRoots of
    [] => []
    rrs =>
      let colRoots = entriesAt (atomPosition a) f.atomColRoots
          colSet = foldl (\m, rt => insertMap rt () m) emptyMap colRoots
          hasGiven = not (isNil given)
          gmap = if hasGiven then foldl (\m, (MkClassAt (MkClassId rt)) => insertMap rt () m) emptyMap given else emptyMap
          isAvail : Bits32 -> Bool
          isAvail rt = memberMap rt f.bounds || (hasGiven && memberMap rt gmap)
          rangedSet = foldl (\acc, (x, y) =>
                              let a1 = if memberMap x colSet && isAvail y then insertMap x () acc else acc
                               in if memberMap y colSet && isAvail x then insertMap y () a1 else a1)
                            emptyMap rrs
       in if mapSize rangedSet == 0 then [] else goRanged rangedSet 0 colRoots
  where
    goRanged : TotalMap Bits32 () -> Bits32 -> List Bits32 -> List Bits32
    goRanged _ _ [] = []
    goRanged rs col (rt :: rts) = if memberMap rt rs then col :: goRanged rs (col + 1) rts else goRanged rs (col + 1) rts

||| The columns of atom `a` that `given` (and the bound classes) determine, under every key.
export
determinedColumns : Facts {r} q at -> (given : List (ClassAt {r} q at)) -> AtomAt {r} q at -> List Bits32
determinedColumns fs given a = columnsIn fs (determinedBy fs given) a

regionWant _ (WantUnplanned u) = WantUnplanned u
regionWant (EmptyRegion _) (Wants ks) = Wants ks
regionWant (Consistent fs) (Wants ks) = Wants (go [] ks)
  where
    atomAtPos : Bits32 -> Lookup (AtomAt {r} q at)
    atomAtPos a = findFirst (\x => atomPosition x == a) (atomsOf fs)

    toList : Lookup (ClassAt {r} q at) -> List (ClassAt {r} q at)
    toList (Found k) = [k]
    toList Missing = []

    -- every column of atom `a` determined by `given` (and the bound classes) under its own keys: its row is
    rowDetermined : List (ClassAt {r} q at) -> Bits32 -> Bool
    rowDetermined given a = case atomAtPos a of
      Found x => length (columnsIn fs (determinedWithinAtoms WithBound fs [x] given) x) == length (columnClasses fs x)
      Missing => False

    go : List (ClassAt {r} q at) -> List WantedKey -> List WantedKey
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
data EqProof : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> RegionTerm {r} q at -> RegionTerm {r} q at -> Type where
  MkEqProof : EqProof {r} q at a b

public export
data EqDecision : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> RegionTerm {r} q at -> RegionTerm {r} q at -> Type where
  Equal : EqProof {r} q at a b -> EqDecision {r} q at a b
  ||| The region's equalities do not put them in one class.
  NotProvedEqual : EqDecision {r} q at a b

export
equalTerms : Facts {r} q at -> (a : RegionTerm {r} q at) -> (b : RegionTerm {r} q at) -> EqDecision {r} q at a b
equalTerms fs a b = if termClassOf fs a == termClassOf fs b then Equal MkEqProof else NotProvedEqual

||| Proof that two atoms of the region are one row in every row of it (one relation holding each row once, every
||| column in one class). Made only by `sameRowOf`.
export
data SameRow : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> AtomAt {r} q at -> AtomAt {r} q at -> Type where
  MkSameRow : SameRow {r} q at x y

public export
data SameRowDecision : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> AtomAt {r} q at -> AtomAt {r} q at -> Type where
  IsSameRow : SameRow {r} q at x y -> SameRowDecision {r} q at x y
  ||| Different sources, an atom that can hold a row twice, or a column pair in two classes.
  DistinctRows : SameRowDecision {r} q at x y

export
sameRowOf : Facts {r} q at -> (x : AtomAt {r} q at) -> (y : AtomAt {r} q at) -> SameRowDecision {r} q at x y
sameRowOf fs x y =
  case ((atomOf x).distinctRows, (atomOf y).distinctRows) of
    (Distinct, Distinct) =>
      if atomPosition x /= atomPosition y && (atomOf x).atomSource == (atomOf y).atomSource
           && columnClasses fs x == columnClasses fs y
        then IsSameRow MkSameRow else DistinctRows
    _ => DistinctRows

data Fixing : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  AllFixed : Fixing q at
  Unfixed : AtomAt {r} q at -> Fixing q at

-- The first atom whose row the classes do not fix: one that can hold a row twice, or one with a column outside them.
firstUnfixed : Facts {r} q at -> ClassesAt {r} q at -> List (AtomAt {r} q at) -> Fixing q at
firstUnfixed fs s [] = AllFixed
firstUnfixed fs s (a :: as) =
  case (atomOf a).distinctRows of
    Distinct => if all (\c => memberOf c s) (columnClasses fs a) then firstUnfixed fs s as else Unfixed a
    Duplicates => Unfixed a

||| Proof that the terms `outs` identify a row of the region: no two of its rows agree on them (every atom holds each
||| row once and every column of every atom is determined by them and the bound classes): the erased proof that the
||| region's facts fix every atom by the classes the terms determine, so it is made only where that check passed.
export
data UniqueOutput : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> List (RegionTerm {r} q at) -> Type where
  MkUniqueOutput : {0 fs : Facts {r} q at} -> (0 fixed : firstUnfixed fs (determinedBy fs (map (termClassOf fs) outs)) (atomsOf fs) = AllFixed)
                   -> UniqueOutput {r} q at outs

public export
data UniqueDecision : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> List (RegionTerm {r} q at) -> Type where
  IsUnique : UniqueOutput {r} q at outs -> UniqueDecision {r} q at outs
  ||| An atom whose row the terms do not fix (one that can hold a row twice, or a column they do not determine).
  NotUnique : (unfixed : AtomAt {r} q at) -> UniqueDecision {r} q at outs

export
uniqueOutput : Facts {r} q at -> (outs : List (RegionTerm {r} q at)) -> UniqueDecision {r} q at outs
uniqueOutput fs outs with (firstUnfixed fs (determinedBy fs (map (termClassOf fs) outs)) (atomsOf fs)) proof fixed
  _ | AllFixed = IsUnique (MkUniqueOutput {fs} fixed)
  _ | Unfixed a = NotUnique a

||| The partial unique keys whose selection predicate was proved implied for atom `a` in this region.
export
firedPartialKeysOf : Facts {r} q at -> AtomAt {r} q at -> List (PartialKey r)
firedPartialKeysOf (MkFacts f _ _) a = entriesAt (atomPosition a) f.firedPartials

||| Known constant value sets constraining `subj` on atom `a` in this region (from class bounds, equalities and `IN`s).
export
subjectValuesOf : Facts {r} q at -> AtomAt {r} q at -> PartialSubject r -> List (NonEmpty (Constant r))
subjectValuesOf (MkFacts f _ _) (MkAtomAt pos _ off ar) subj =
  fst (subjectEvidence (\n => classRoot n f.closed) f.nodeIndex f.bounds f.classInSets f.termInSets f.classLits f.termLits pos off ar subj)

||| Every `SubjectSumTag` observed on atom `a` in this region (from equalities, `IN`s and fired partial keys).
export
sumTagSubjectsOf : Facts {r} q at -> AtomAt {r} q at -> List (PartialSubject r)
sumTagSubjectsOf (MkFacts f _ _) (MkAtomAt pos _ _ _) =
  let fromNode : Term r -> List (PartialSubject r)
      fromNode (TOpaque (ViewSumTag tagTy (ViewSlot a c))) =
        if cast32 a == pos then [SubjectSumTag tagTy (cast32 c)] else []
      fromNode _ = []
      fromPred : PartialConjunct r -> List (PartialSubject r)
      fromPred (PredIn s@(SubjectSumTag _ _) _) = [s]
      fromPred (PredCmp s@(SubjectSumTag _ _) _ _) = [s]
      fromPred _ = []
      allSubjs = concatMap fromNode (map fst (mapToList f.nodeIndex) ++ map fst f.region.inSets)
              ++ concatMap (\pk => concatMap fromPred (neToList pk.partialPred)) (entriesAt pos f.firedPartials)
   in nub allSubjs

||| What binds a partial key term on atom `a` in this region, if anything.
export
partialTermBoundOf : Facts {r} q at -> AtomAt {r} q at -> PartialKeyTerm r -> Bound r
partialTermBoundOf (MkFacts f _ _) (MkAtomAt pos _ off ar) term =
  case partialTermNode pos off ar f.nodeIndex term of
    Missing => Free
    Found n => classBound f (classOfNode f n)

constIsHandle : Desc.Name -> Constant r -> Bool
constIsHandle tg c = case (constTy c, constLit c) of
  (TyEnum _, LitText s) => s == tg.text
  (TyEnum _, LitTyped s) => s == tg.text
  _ => False

||| The sum-arm fields `(col, tag, field)` of atom `a` whose values are available from `given` (and the bound classes)
||| before `a` is read AND whose sum column's tag is constrained in this region to the single handle `tag`: the
||| sum-arm fields a partial expression index seek on `a` can bind by equality.
export
fixedSumFields : Facts {r} q at -> (given : List (ClassAt {r} q at)) -> AtomAt {r} q at -> List (Bits32, Desc.Name, Desc.Name)
fixedSumFields fs@(MkFacts f _ _) given a =
  let hasGiven = not (isNil given)
      gmap = if hasGiven then foldl (\m, (MkClassAt (MkClassId rt)) => insertMap rt () m) emptyMap given else emptyMap
      isFixed : Bits32 -> Bool
      isFixed rt = memberMap rt f.bounds || (hasGiven && memberMap rt gmap)
      subjs = sumTagSubjectsOf fs a
      tagFixedTo : Bits32 -> Desc.Name -> Bool
      tagFixedTo col tg =
        any (\subj => case subj of
          SubjectSumTag _ sc =>
            sc == col && any (\vs => all (constIsHandle tg) (neToList vs)) (subjectValuesOf fs a subj)
          _ => False) subjs
      found = concatMap (\(term, nodeId) => case term of
        TOpaque (ViewSumField (ViewSlot sa sc) tg fl _) =>
          let col = cast32 sc in
          if cast32 sa == atomPosition a && isFixed (classRoot nodeId f.closed) && tagFixedTo col tg
            then [(col, tg, fl)]
            else []
        _ => []) (mapToList f.nodeIndex)
   in nub found

||| Dynamic pin of a sum-arm field `(col, tg, fl)` of atom `a` via equality in the closure (parameter, claim, or outer
||| correlation row; never bare constants, `<>`, `OR`, or `now()`).
export
dynSumFieldPin : Facts {r} q at -> AtomAt {r} q at -> Bits32 -> Desc.Name -> Desc.Name -> DynPin
dynSumFieldPin (MkFacts f _ _) a col tg fl =
  foldl (\acc, (term, nodeId) => case term of
    TOpaque (ViewSumField (ViewSlot sa sc) tg' fl' _) =>
      if cast32 sa == atomPosition a && cast32 sc == col && tg' == tg && fl' == fl
        then combineDynPin acc (lookupOr NoDynPin (lookupMap (classRoot nodeId f.closed) f.dynBounds))
        else acc
    _ => acc) NoDynPin (mapToList f.nodeIndex)

||| A key shrunk to a minimal one: each term, left to right, is dropped when the others left determine it.
export
shrinkKey : Facts {r} q at -> List (RegionTerm {r} q at) -> List (RegionTerm {r} q at)
shrinkKey fs ts = go [] ts
  where
    go : List (RegionTerm {r} q at) -> List (RegionTerm {r} q at) -> List (RegionTerm {r} q at)
    go kept [] = reverse kept
    go kept (t :: rest) =
      if memberOf (termClassOf fs t) (determinedBy fs (map (termClassOf fs) (kept ++ rest))) then go kept rest
        else go (t :: kept) rest
