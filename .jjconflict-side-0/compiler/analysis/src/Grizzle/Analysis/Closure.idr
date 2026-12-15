<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Region facts: the closure of one match region's equalities under key repair.
=======
||| (Region r) facts: the closure of one match region's equalities under key repair.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| (Region r) facts: the closure of one match region's equalities under key repair.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| (Region r) facts: the closure of one match region's equalities under key repair.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| (Region r) facts: the closure of one match region's equalities under key repair.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| (Beeri and Bernstein 1979) what a set of classes determines; `UniqueOutput`, `TotalOrder`, key shrinking and
||| `sameRow` are read from that. Every proof term here has a private constructor: only this module mints it.
|||
||| The region is this module's input contract; `closeView` reads Logical.Rel's region views into it.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (Beeri and Bernstein 1979) what a set of classes determines; `UniqueOutput`, key shrinking and
||| `sameRow` are read from that. Every proof term here has a private constructor: only this module mints it.
|||
||| The region is this module's input contract; `regionOf` reads a Join's typed atoms, selection and head into it.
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
module Grizzle.Analysis.Closure

import Data.List
import Data.List.Elem
import Grizzle.Refusal
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Name
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
import Grizzle.Logical.Expr
=======
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Scalar.Registry
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Scalar.Registry
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Name
import Grizzle.Logical.Expr
import Grizzle.Scalar.Registry
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.Rel

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The region

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
record Slot where
  constructor MkSlot
  slotAtom : Bits32
  slotCol : Bits32
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  FClaim : (claims : QualName) -> (field : UserName) -> (Fixed r)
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

Eq (Fixed r) where
  x == y = fixedCompare x y == EQ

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
  arity : Bits32
  keys : List (NonEmpty Bits32)
  distinctRows : Distinctness
  size : AtomSize

||| How an atom is read: positively (a join or semijoin), or negated (an antijoin's inner side).
public export
data Polarity : Type where
  Positive : Polarity
  Negated : Polarity

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A match region: its atoms, the equalities its selection states, every other term its consumers ask about (its
||| output and order terms), and the operands of each order comparison its selection states (`<`, `<=`, `>`, `>=`:
||| a range one operand's value bounds the other's), all interned so their classes exist; a comparison merges nothing.
public export
record Region (0 r : Roster) where
  constructor MkRegion
  atoms : List (RegionAtom r)
  equalities : List ((Term r), (Term r))
  mentioned : List (Term r)
  ranges : List ((Term r), (Term r))

||| What binds a class for one evaluation of the region: a fixed term, or nothing. A class holding several fixed terms
||| takes the first of a constant, a parameter, a claim and an outer column (`fixedRank`); any of them fixes the class
||| to one value per evaluation.
public export
data Bound : (0 r : Roster) -> Type where
  Free : (Bound r)
  BoundBy : (Fixed r) -> (Bound r)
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

-- A class of the closure, named by its root in the disjoint-set forest (raw; exported as `ClassAt q at`).
record ClassId where
  constructor MkClassId
  classRoot : Bits32

Eq ClassId where
  MkClassId a == MkClassId b = a == b

Ord ClassId where
  compare (MkClassId a) (MkClassId b) = compare a b

-- ---------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- ---------------------------------------------------------------------------------------------------------------
-- Users and signatures

||| What depends on a class's label: key `keyCols` of the atom `userAtom` describes.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record User where
  constructor UKey
  userAtom : AtomInfo
=======
record User (0 r : Roster) where
  constructor UKey
  userAtom : (AtomInfo r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record User (0 r : Roster) where
  constructor UKey
  userAtom : (AtomInfo r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record User (0 r : Roster) where
  constructor UKey
  userAtom : (AtomInfo r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record User (0 r : Roster) where
  constructor UKey
  userAtom : (AtomInfo r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  keyCols : List Bits32

||| A user's signature: its relation, key and the labels of its columns' classes. Two users with one signature are one
||| row.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Sig (0 r : Roster) where
  constructor SKey
  sigRel : (AtomSource r)
  sigKey : List Bits32
  sigLabels : List Bits32

compareSig : (Sig r) -> (Sig r) -> Ordering
compareSig (SKey ra k xs) (SKey s l ys) =
  thenCompare (compare ra s) (thenCompare (compare k l) (compare xs ys))

Eq (Sig r) where
  x == y = compareSig x y == EQ

Ord (Sig r) where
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record Interner (0 r : Roster) where
  constructor MkInterner
  nextNode : Bits32
  nodeOf : TotalMap (Term r) Bits32

fresh : (Term r) -> (Interner r) -> (Bits32, (Interner r))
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
fresh k it =
  case mapGet k it.nodeOf of
    Found n => (n, it)
    Missing =>
      let n = it.nextNode
       in (n, MkInterner (n + 1) (insertMap k n it.nodeOf))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
nodeOfTerm m t = mapGet t m

-- Slots first: atom i's columns are nodes offset_i .. offset_i + arity_i - 1.
range32 : Bits32 -> Bits32 -> List Bits32
range32 from count = go (cast count) from
  where
    go : Nat -> Bits32 -> List Bits32
    go Z _ = []
    go (S k) x = x :: go k (x + 1)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- ---------------------------------------------------------------------------------------------------------------
-- The closure state

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
sigOf cc (UKey info cols) = SKey info.infoRel cols (map (\c => labelOf cc (info.offset + c)) cols)

||| The pairs of nodes two users with one signature make equal: two atoms of one relation, so of one column count.
congruent : (User r) -> (User r) -> List (Bits32, Bits32)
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
congruent (UKey ia _) (UKey ib _) =
  if ia.atomPos == ib.atomPos then [] else map (\c => (ia.offset + c, ib.offset + c)) (range32 0 ia.infoArity)

||| Files users under their signatures, collecting the pairs each collision makes equal.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
file : List User -> Cc -> (Cc, List (Bits32, Bits32))
file us cc0 = go us cc0 []
  where
    go : List User -> Cc -> List (Bits32, Bits32) -> (Cc, List (Bits32, Bits32))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
file : List (User r) -> (Cc r) -> ((Cc r), List (Bits32, Bits32))
file us cc0 = go us cc0 []
  where
    go : List (User r) -> (Cc r) -> List (Bits32, Bits32) -> ((Cc r), List (Bits32, Bits32))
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
    go [] cc acc = (cc, acc)
    go (u :: rest) cc acc =
      let s = sigOf cc u in
      case mapGet s cc.table of
        Found other => go rest cc (congruent u other ++ acc)
        Missing => go rest ({ table $= insertMap s u } cc) acc

||| Merges two roots: the surviving class keeps the label with more users, and the losing label's users are filed again.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
merge : Bits32 -> Bits32 -> Cc -> (Cc, List (Bits32, Bits32))
merge ra rb cc =
  let la = mapGetOr ra ra cc.labelOfRoot
      lb = mapGetOr rb rb cc.labelOfRoot
      usersA = mapGetOr (the Nat 0, the (List User) []) la cc.usersOf
      usersB = mapGetOr (the Nat 0, the (List User) []) lb cc.usersOf
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
merge : Bits32 -> Bits32 -> (Cc r) -> ((Cc r), List (Bits32, Bits32))
merge ra rb cc =
  let la = mapGetOr ra ra cc.labelOfRoot
      lb = mapGetOr rb rb cc.labelOfRoot
      usersA = mapGetOr (the Nat 0, the (List (User r)) []) la cc.usersOf
      usersB = mapGetOr (the Nat 0, the (List (User r)) []) lb cc.usersOf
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
   in if fst usersA >= fst usersB
        then keepLabel la usersA lb usersB
        else keepLabel lb usersB la usersA
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    keepLabel : Bits32 -> (Nat, List User) -> Bits32 -> (Nat, List User) -> (Cc, List (Bits32, Bits32))
    keepLabel keep (keptN, keptU) lose (lostN, lostU) =
      let (newRoot, forest') = forestUnion ra rb cc.forest
=======
    keepLabel : Bits32 -> (Nat, List (User r)) -> Bits32 -> (Nat, List (User r)) -> ((Cc r), List (Bits32, Bits32))
    keepLabel keep (keptN, keptU) lose (lostN, lostU) =
      let (newRoot, forest') = unionClasses ra rb cc.forest
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    keepLabel : Bits32 -> (Nat, List (User r)) -> Bits32 -> (Nat, List (User r)) -> ((Cc r), List (Bits32, Bits32))
    keepLabel keep (keptN, keptU) lose (lostN, lostU) =
      let (newRoot, forest') = unionClasses ra rb cc.forest
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    keepLabel : Bits32 -> (Nat, List (User r)) -> Bits32 -> (Nat, List (User r)) -> ((Cc r), List (Bits32, Bits32))
    keepLabel keep (keptN, keptU) lose (lostN, lostU) =
      let (newRoot, forest') = unionClasses ra rb cc.forest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    keepLabel : Bits32 -> (Nat, List (User r)) -> Bits32 -> (Nat, List (User r)) -> ((Cc r), List (Bits32, Bits32))
    keepLabel keep (keptN, keptU) lose (lostN, lostU) =
      let (newRoot, forest') = unionClasses ra rb cc.forest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          cc' = MkCc forest'
                     (insertMap newRoot keep (deleteMap ra (deleteMap rb cc.labelOfRoot)))
                     (insertMap keep (keptN + lostN, lostU ++ keptU) (deleteMap lose cc.usersOf))
                     cc.table
       in file lostU cc'

mutual
  ||| Processes pending equalities. `budget` bounds the merges still possible (each merge removes a class); a merge is
  ||| never needed past it, and the state reached is sound in any case (it holds fewer equalities, never false ones).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> Cc -> Cc
=======
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  propagate : (budget : Nat) -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  propagate _ [] cc = cc
  propagate budget ((a, b) :: rest) cc =
    let ra = rootOf cc a
        rb = rootOf cc b
     in if ra == rb
          then propagate budget rest cc
          else mergeWithin budget ra rb rest cc

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> Cc -> Cc
=======
  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  mergeWithin : Nat -> Bits32 -> Bits32 -> List (Bits32, Bits32) -> (Cc r) -> (Cc r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  mergeWithin Z _ _ _ cc = cc
  mergeWithin (S budget) ra rb rest cc =
    let (cc', new) = merge ra rb cc
     in propagate budget (new ++ rest) cc'

-- ---------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Region facts
=======
-- (Region r) facts
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- (Region r) facts
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- (Region r) facts
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- (Region r) facts
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A determination rule over classes: a key of atom `ruleAtom` fixes the atom's row, so when every class of `ruleDeps` is
||| determined, every class of `ruleYields` (the atom's columns) is.
record Rule where
  constructor MkRule
  ruleAtom : Bits32
  ruleDeps : List Bits32
  ruleYields : List Bits32

||| The closed region (internal: read through Facts q at).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record RegionFacts (0 r : Roster) where
  constructor MkRegionFacts
  region : (Region r)
  nodeIndex : TotalMap (Term r) Bits32
  atomInfos : List (AtomInfo r)
  ||| Each term the region mentions, in order, with the node interning gave it.
  headNodes : List ((Term r), Bits32)
  ||| Each order comparison's operands, as their nodes.
  rangeNodes : List (Bits32, Bits32)
  closed : DisjointSet
  nodeCount : Bits32
  bounds : TotalMap Bits32 (Fixed r)
  rules : List (Nat, Rule)
  rulesOn : TotalMap Bits32 (List (Nat, Rule))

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

||| The determination rules: an atom's every column by any of its keys.
rulesOf : (Bits32 -> Bits32) -> List (AtomInfo r) -> List Rule
rulesOf root infos = concatMap keyRules infos
  where
    keyRules : (AtomInfo r) -> List Rule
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
    keyRules info =
      let cols = distinct (map (\c => root (info.offset + c)) (range32 0 info.infoArity))
       in map (\k => MkRule info.atomPos (distinct (map (\c => root (info.offset + c)) k)) cols) info.infoKeys

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| Every key of every atom, once.
keyUsers : List (AtomInfo r) -> List (User r)
keyUsers infos = concatMap (\info => map (UKey info) info.infoKeys) infos

||| Each node's users: a key of an atom uses each of its distinct columns.
usersOfNodes : List (User r) -> TotalMap Bits32 (Nat, List (User r))
usersOfNodes us = foldl add emptyMap (concatMap keyUses us)
  where
    keyUses : (User r) -> List (Bits32, (User r))
    keyUses u = map (\c => (u.userAtom.offset + c, u)) (distinct u.keyCols)

    add : TotalMap Bits32 (Nat, List (User r)) -> (Bits32, (User r)) -> TotalMap Bits32 (Nat, List (User r))
    add m (n, u) = let (c, us) = mapGetOr (0, []) n m in insertMap n (S c, u :: us) m

||| Closes interned pairs over the interned region.
closeInterned : (Region r) -> List (AtomInfo r) -> List ((Term r), Bits32) -> List (Bits32, Bits32) -> List (Bits32, Bits32) -> (Interner r)
             -> (Closed r)
closeInterned reg infos heads pairs ranges it =
  let nodes = map (\(t, n) => (n, t)) (mapToList it.nodeOf)
      users = keyUsers infos
      cc0 = MkCc disjointSet emptyMap (usersOfNodes users) emptyMap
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
      (cc1, congruences) = file users cc0
      cc = propagate (cast it.nextNode) (congruences ++ pairs) cc1
      root = rootOf cc
   in case classBounds root nodes of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        BoundsClash l rgt => ClosedEmpty l rgt
        BoundsOk bs =>
          let (byIx, on) = indexRules (rulesOf root infos)
           in ClosedFacts (MkRegionFacts reg it.nodeOf infos heads ranges cc.forest it.nextNode bs byIx on)

||| Closes a region (see the module header).
closeRegion : (Region r) -> (Closed r)
closeRegion reg =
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
      closeInterned reg infos heads pairs ranges it3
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

-- ---------------------------------------------------------------------------------------------------------------
-- Reading the facts

||| What binds a class for one evaluation.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
classBound : RegionFacts -> ClassId -> Bound
classBound f (MkClassId r) = mapGetOr Free r f.bounds
=======
classBound : (RegionFacts r) -> ClassId -> (Bound r)
classBound f (MkClassId c) = case lookupMap c f.bounds of { Found x => BoundBy x; Missing => Free }
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
classBound : (RegionFacts r) -> ClassId -> (Bound r)
classBound f (MkClassId c) = case lookupMap c f.bounds of { Found x => BoundBy x; Missing => Free }
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
classBound : (RegionFacts r) -> ClassId -> (Bound r)
classBound f (MkClassId c) = case lookupMap c f.bounds of { Found x => BoundBy x; Missing => Free }
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
classBound : (RegionFacts r) -> ClassId -> (Bound r)
classBound f (MkClassId c) = case lookupMap c f.bounds of { Found x => BoundBy x; Missing => Free }
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
boundClasses : RegionFacts -> List ClassId
boundClasses f = map (MkClassId . fst) (filter (\(_, b) => not (isFree b)) (mapToList f.bounds))
=======
boundClasses : (RegionFacts r) -> List ClassId
boundClasses f = map MkClassId (mapKeys f.bounds)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
boundClasses : (RegionFacts r) -> List ClassId
boundClasses f = map MkClassId (mapKeys f.bounds)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
boundClasses : (RegionFacts r) -> List ClassId
boundClasses f = map MkClassId (mapKeys f.bounds)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
boundClasses : (RegionFacts r) -> List ClassId
boundClasses f = map MkClassId (mapKeys f.bounds)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fires (KeysOf atoms) r = memberMap r.ruleAtom atoms
=======
fires (KeysOf atoms) ru = memberMap ru.ruleAtom atoms
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fires (KeysOf atoms) ru = memberMap ru.ruleAtom atoms
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fires (KeysOf atoms) ru = memberMap ru.ruleAtom atoms
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fires (KeysOf atoms) ru = memberMap ru.ruleAtom atoms
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

mutual
  -- `remaining` bounds the classes not yet known. A pass that learns classes spends one of it, so it never runs out
  -- while a class is left to learn; and the set reached is sound whatever happens, since only fired rules add to it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  drain : RegionFacts -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
=======
  drain : (RegionFacts r) -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  drain : (RegionFacts r) -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  drain : (RegionFacts r) -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  drain : (RegionFacts r) -> Firing -> (remaining : Nat) -> List Bits32 -> DState -> DState
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  drain _ _ _ [] st = st
  drain f which remaining (c :: rest) st =
    let (st', learnt) = visit f which c st
     in continue f which remaining rest learnt st'

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  continue : RegionFacts -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
=======
  continue : (RegionFacts r) -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  continue : (RegionFacts r) -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  continue : (RegionFacts r) -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  continue : (RegionFacts r) -> Firing -> Nat -> List Bits32 -> List Bits32 -> DState -> DState
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  continue f which remaining rest [] st = drain f which remaining rest st
  continue _ _ Z _ _ st = st
  continue f which (S remaining) rest learnt st = drain f which remaining (learnt ++ rest) st

  ||| Counts down every rule waiting on `c`; a rule whose count reaches zero adds its yields.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  visit : RegionFacts -> Firing -> Bits32 -> DState -> (DState, List Bits32)
=======
  visit : (RegionFacts r) -> Firing -> Bits32 -> DState -> (DState, List Bits32)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  visit : (RegionFacts r) -> Firing -> Bits32 -> DState -> (DState, List Bits32)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  visit : (RegionFacts r) -> Firing -> Bits32 -> DState -> (DState, List Bits32)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  visit : (RegionFacts r) -> Firing -> Bits32 -> DState -> (DState, List Bits32)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  visit f which c st = fire (mapGetOr [] c f.rulesOn) st []
    where
      learn : List Bits32 -> DState -> List Bits32 -> (DState, List Bits32)
      learn [] s acc = (s, acc)
      learn (y :: ys) s acc =
        if memberMap y s.known then learn ys s acc else learn ys ({ known $= insertMap y () } s) (y :: acc)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
          _ => fire rs s acc

||| Whether a closure starts from the region's bound classes too, or from the given classes alone.
public export
data Seed : Type where
  WithBound : Seed
  GivenOnly : Seed

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
closeOverFrom : Seed -> RegionFacts -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, r) => fires which r) (mapToList f.rules)
=======
closeOverFrom : Seed -> (RegionFacts r) -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, ru) => fires which ru) f.rules
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
closeOverFrom : Seed -> (RegionFacts r) -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, ru) => fires which ru) f.rules
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
closeOverFrom : Seed -> (RegionFacts r) -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, ru) => fires which ru) f.rules
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
closeOverFrom : Seed -> (RegionFacts r) -> Firing -> List ClassId -> ClassSet
closeOverFrom seedMode f which start =
  let rules = filter (\(_, ru) => fires which ru) f.rules
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      bound = case seedMode of
                WithBound => boundClasses f
                GivenOnly => []
      seed = distinct (map classRoot start ++ map classRoot bound)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      counts = map (\(i, r) => (i, length r.ruleDeps)) (filter (\(_, r) => not (isNil r.ruleDeps)) rules)
      nullary = concatMap (\(_, r) => if isNil r.ruleDeps then r.ruleYields else []) rules
=======
      counts = map (\(i, ru) => (i, length ru.ruleDeps)) (filter (\(_, ru) => not (isNil ru.ruleDeps)) rules)
      nullary = concatMap (\(_, ru) => if isNil ru.ruleDeps then ru.ruleYields else []) rules
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      counts = map (\(i, ru) => (i, length ru.ruleDeps)) (filter (\(_, ru) => not (isNil ru.ruleDeps)) rules)
      nullary = concatMap (\(_, ru) => if isNil ru.ruleDeps then ru.ruleYields else []) rules
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      counts = map (\(i, ru) => (i, length ru.ruleDeps)) (filter (\(_, ru) => not (isNil ru.ruleDeps)) rules)
      nullary = concatMap (\(_, ru) => if isNil ru.ruleDeps then ru.ruleYields else []) rules
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      counts = map (\(i, ru) => (i, length ru.ruleDeps)) (filter (\(_, ru) => not (isNil ru.ruleDeps)) rules)
      nullary = concatMap (\(_, ru) => if isNil ru.ruleDeps then ru.ruleYields else []) rules
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      initial = distinct (seed ++ nullary)
      st0 = MkDState (mapFromList (map (\c => (c, ())) initial)) (mapFromList counts)
      st = drain f which (cast f.nodeCount) initial st0
   in MkClassSet (mapFromList (map (\c => (MkClassId c, ())) (mapKeys st.known)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
closeOver : RegionFacts -> Firing -> List ClassId -> ClassSet
=======
closeOver : (RegionFacts r) -> Firing -> List ClassId -> ClassSet
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
closeOver : (RegionFacts r) -> Firing -> List ClassId -> ClassSet
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
closeOver : (RegionFacts r) -> Firing -> List ClassId -> ClassSet
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
closeOver : (RegionFacts r) -> Firing -> List ClassId -> ClassSet
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
closeOver = closeOverFrom WithBound

||| Every class the given classes determine, with the bound classes, under the region's keys: the
||| functional-dependency closure (Beeri and Bernstein's counters, linear in the rules' sizes).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
determined : RegionFacts -> List ClassId -> ClassSet
=======
determined : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
determined : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
determined : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
determined : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
determined f start = closeOver f AllRules start

||| Every class the given classes (and, `WithBound`, the bound ones) determine in the join of the atoms `within` alone:
||| the keys of those atoms only (a key of an atom outside the join constrains none of its rows). Bounds of sub-joins read it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
determinedWithin : Seed -> RegionFacts -> (within : List AtomId) -> List ClassId -> ClassSet
=======
determinedWithin : Seed -> (RegionFacts r) -> (within : List AtomId) -> List ClassId -> ClassSet
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
determinedWithin : Seed -> (RegionFacts r) -> (within : List AtomId) -> List ClassId -> ClassSet
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
determinedWithin : Seed -> (RegionFacts r) -> (within : List AtomId) -> List ClassId -> ClassSet
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
determinedWithin : Seed -> (RegionFacts r) -> (within : List AtomId) -> List ClassId -> ClassSet
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
determinedWithin seedMode f within start =
  closeOverFrom seedMode f (KeysOf (mapFromList (map (\a => (a.atomIx, ())) within))) start

||| Every class whose value is available from the given classes and the bound ones before a further row is read: those
||| classes alone (a class another atom's key determines counts only once that atom's row is read). An index seek
||| reads it.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
available : RegionFacts -> List ClassId -> ClassSet
=======
available : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
available : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
available : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
available : (RegionFacts r) -> List ClassId -> ClassSet
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
available f start = classSetFromList (start ++ boundClasses f)

-- ---------------------------------------------------------------------------------------------------------------
-- Logical.Rel's regions

cast32 : Nat -> Bits32
cast32 = cast

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A view term as the closure's term.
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
||| its table's; a VALUES list's may repeat (nothing compares them) and number exactly the rows it lists; a let binding's without a key, a rows parameter's and a call's may repeat, sized by their bindings and declarations.
atomOfView : ViewAtom -> RegionAtom
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A literal at its type as the closure's constant, by what its key identifies there.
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A typed scalar term of a region as the closure's term: a column by its row in the region's row context, a literal,
||| a parameter and a claim as fixed terms, any other term opaque by its view.
termOfExpr : Atoms {r} renv cenv out -> Expr out tp -> (Term r)
termOfExpr atoms (ECol row c)    = slotTerm atoms (rowPos row) (colPos c)
termOfExpr _     (ELit t v)    = TFixed (FConst (constantOf t v))
termOfExpr _     (EParam nm t) = TFixed (FParam nm t)
termOfExpr _     (EClaim c)    = TFixed (FClaim (claimDeclaration c) (claimField c))
termOfExpr atoms e             = appTerm (viewTerm (atomsCount atoms) e)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
atomOfView : (ViewAtom r) -> (RegionAtom r)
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
atomOfView v =
  let keys = map (neMap cast32) v.declaredKeys
   in case v.identity of
        OfRelation q => MkRegionAtom (Table q) (cast32 v.arity) keys Distinct Unbounded
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        OfLet n => MkRegionAtom (LetBound n) (cast32 v.arity) keys (if isNil keys then Duplicates else Distinct)
                                (LetRows n)
        OfRows p => MkRegionAtom (RowsParam p) (cast32 v.arity) keys Duplicates (ParamRows p)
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        OfDerived q => MkRegionAtom (Derived q) (cast32 v.arity) keys Distinct Unbounded
        OfLet n => MkRegionAtom (LetBound n) (cast32 v.arity) keys (if isNil keys then Duplicates else Distinct)
                                (LetRows n)
        OfRows p@(RowsOfParam _) => MkRegionAtom (RowsParam p) (cast32 v.arity) (keys ++ wholeHeading v.arity) Distinct (ParamRows p)
        -- the tuples a write added to a relation: rows of that relation, so a set keyed as it is, as many as the write added
        OfRows p@(RowsAdded _) => MkRegionAtom (RowsParam p) (cast32 v.arity) (keys ++ wholeHeading v.arity) Distinct (ParamRows p)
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
builtinAtom : Nat -> Builtin ctx h -> (RegionAtom r)
builtinAtom n b = MkRegionAtom (BuiltinRowsAt n) (cast32 (builtinArity b)) [] Duplicates (case builtinRows b of
  AtMostOneRow => Rows 1
  RowsOfItsArguments => Unbounded)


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

-- ---------------------------------------------------------------------------------------------------------------
-- The regions of a term, and their facts indexed by the term and the region's path

||| A term as the index of its regions' facts.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
whole : {renv, cenv : List Heading} -> {h : Heading} -> Rel renv cenv h -> SomeRel
=======
whole : {renv, cenv : List (Heading r)} -> {h : (Heading r)} -> Rel {r} renv cenv h -> (SomeRel r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
whole : {renv, cenv : List (Heading r)} -> {h : (Heading r)} -> Rel {r} renv cenv h -> (SomeRel r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
whole : {renv, cenv : List (Heading r)} -> {h : (Heading r)} -> Rel {r} renv cenv h -> (SomeRel r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
whole : {renv, cenv : List (Heading r)} -> {h : (Heading r)} -> Rel {r} renv cenv h -> (SomeRel r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
whole q = MkSomeRel renv cenv h q

||| A structural path from a term `q` to one of its subterms: the term itself, or a child of a node on the path (a
||| grouping's or an order's input, a union's arm, a recursive rule's base or arm, a let's definition or body, a
||| dependent join's left or right side). A region's facts and every proof about it are indexed by `q` and this path,
||| so two passes that reach one region agree by unification, and a proof about one region never serves another.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| One atom of the region at `at`: its position, what the region states of it, and its columns' nodes. Made only by the
||| region's own facts, so its position is one of the region's atoms.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data AtomAt : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkAtomAt : (position : Bits32) -> RegionAtom -> (offset : Bits32) -> (arity : Bits32) -> AtomAt q at

export
Eq (AtomAt q at) where
  MkAtomAt a _ _ _ == MkAtomAt b _ _ _ = a == b

||| The atom's position in its region (the rule's order).
export
atomPosition : AtomAt q at -> Bits32
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
atomPosition (MkAtomAt p _ _ _) = p

||| What the region states of the atom: its source, column count, keys, distinctness and size.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
termOf (MkRegionTerm t _) = t

||| The atom's columns, in column order.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
atomColumns : AtomAt q at -> List (RegionTerm q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c)) (off + c)) (range32 0 n)
=======
atomColumns : AtomAt {r} q at -> List (RegionTerm {r} q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c (off + c))) (off + c)) (range32 0 n)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
atomColumns : AtomAt {r} q at -> List (RegionTerm {r} q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c (off + c))) (off + c)) (range32 0 n)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
atomColumns : AtomAt {r} q at -> List (RegionTerm {r} q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c (off + c))) (off + c)) (range32 0 n)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
atomColumns : AtomAt {r} q at -> List (RegionTerm {r} q at)
atomColumns (MkAtomAt a _ off n) = map (\c => MkRegionTerm (TSlot (MkSlot a c (off + c))) (off + c)) (range32 0 n)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The closed facts of the region at `at` in `q`: its closure, the terms its head states and its atoms. Made only by
||| `decompose` and `closureAt`.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Facts : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkFacts : RegionFacts -> (heads : List (RegionTerm q at)) -> (atoms : List (AtomAt q at)) -> Facts q at

||| The region's atoms, in the rule's order.
export
atomsOf : Facts q at -> List (AtomAt q at)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Facts : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkFacts : (RegionFacts r) -> (heads : List (RegionTerm {r} q at)) -> (atoms : List (AtomAt {r} q at)) -> Facts {r} q at

||| The region's atoms, in the rule's order.
export
atomsOf : Facts {r} q at -> List (AtomAt {r} q at)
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
atomsOf (MkFacts _ _ as) = as

||| A term of Logical.Rel's view of the region, if the region holds it: every slot of its atoms and every term its
||| selection's equalities or its head state are; a term composed over them (a grouping read through the head, say) is
||| not, and fixes nothing.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
headTerms (MkFacts _ hs _) = hs

||| A class of the region at `at`. Made only from that region's facts, so a class of one region is never read against
||| another's.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
rawClasses = map (\(MkClassAt c) => c)

||| Why a region has no row: two distinct canonical constants in one class.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Contradiction : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkContradiction : Constant -> Constant -> Contradiction q at
=======
data Contradiction : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkContradiction : (Constant r) -> (Constant r) -> Contradiction {r} q at
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
data Contradiction : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkContradiction : (Constant r) -> (Constant r) -> Contradiction {r} q at
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
data Contradiction : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkContradiction : (Constant r) -> (Constant r) -> Contradiction {r} q at
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data Contradiction : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkContradiction : (Constant r) -> (Constant r) -> Contradiction {r} q at
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A region proved to have no row, with the proof and its atoms: an empty region still runs, and its reads (each
||| table walked, no column bound) still need an index. Made only by the closure, so its atoms are the region's.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data EmptyFacts : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  MkEmptyFacts : (atoms : List RegionAtom) -> (0 why : Contradiction q at) -> EmptyFacts q at

||| The atoms of a region proved empty.
export
emptyAtoms : EmptyFacts q at -> List RegionAtom
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data EmptyFacts : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  MkEmptyFacts : (atoms : List (RegionAtom r)) -> (0 why : Contradiction {r} q at) -> EmptyFacts {r} q at

||| The atoms of a region proved empty.
export
emptyAtoms : EmptyFacts {r} q at -> List (RegionAtom r)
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
emptyAtoms (MkEmptyFacts atoms _) = atoms

||| A region's closure: its facts, or proof it has no row.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| order reads for exactly its limit's rows, O(limit · log n), never the relation whole.
public export
data Reach = ReadsAll | ReadsFirst
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| order reads for exactly its limit's rows, O(limit · log n), never the relation whole. Or its first row in any
||| order: an existence test's inner side of one relation, no predicate and nothing bound, which asks only whether a
||| row exists (`ReadsAny`), read as a walk of the relation's key index that stops at its first entry, O(log n).
public export
data Reach = ReadsAll | ReadsFirst | ReadsAny
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
regionOf : Atoms {r} renv cenv out -> List (Expr out TyBool) -> Proj out fs -> (Region r)
regionOf atoms sel p =
  MkRegion (map atomOfView (viewAtoms atoms)) (equalitiesOf atoms (concatMap conjuncts sel)) (headTermsOf atoms p)
           (rangesOf atoms (concatMap conjuncts sel))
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

||| The closure of one match region of `q`, at its path: for a pass that walks `q` itself (a Join where a rule stands,
||| at `AtRoot` of the Join's own term, or a region a structural walk reaches). The same facts `decompose` gives there.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
closureAt : (0 hd : (Heading r)) -> (atoms : Atoms {r} renv cenv out) -> (sel : List (Expr out TyBool))
         -> (p : Proj out (attributes hd)) -> (0 sb : SetOrBag) -> (0 m : MaskOf (regionMask atoms sel p))
         -> (0 at : RegionAt {r} q (MkSomeRel renv cenv hd (Join hd atoms sel p sb m))) -> Outcome (Closure {r} q at)
closureAt hd atoms sel p sb m _ = let reg = regionOf atoms sel p in closedOf reg.atoms (closeRegion reg)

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
  -- an unlimited order over a union is the union's own sort: its arms want no order (a limited one orders each arm)
  regionsUnder q (OrderLimit rh@(FacetUnion _ _ _ _) (ExactOrder ob Unlimited) m) at _ = regionsUnder q rh (AtOrderInput at) (Wants [])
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    andThen (regionsUnder q l (AtDJoinLeft at) (leftWant o w)) (\xs => mapOutcome (xs ++) (regionsUnder q rh (AtDJoinRight at) (Wants [])))
    where
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    andThen (regionsUnder q l (AtDJoinLeft at) (leftWant o w)) (\xs => mapOutcome (\ys => xs ++ existence ys) (regionsUnder q rh (AtDJoinRight at) (Wants [])))
    where
      -- an existence test over one relation, nothing bound and no predicate reading a column (a constant one, `true`,
      -- may stand), asks only whether a row exists: its one region reaches any first row (ReadsAny); every other right
      -- side keeps its regions' reach
      existence : List (RegionEntry {r} q) -> List (RegionEntry {r} q)
      existence ys = case (o, rh) of
        (SemiOut, Join _ (AtomsSnoc AtomsNil (AtomRel _)) sel _ _ _) => if all (isNil . exprCols) sel then map (\e => { reach := ReadsAny } e) ys else ys
        (AntiOut, Join _ (AtomsSnoc AtomsNil (AtomRel _)) sel _ _ _) => if all (isNil . exprCols) sel then map (\e => { reach := ReadsAny } e) ys else ys
        _ => ys
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- ---------------------------------------------------------------------------------------------------------------
-- Queries over a region's facts

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
classOfNode : RegionFacts -> Bits32 -> ClassId
classOfNode f n = MkClassId (forestRoot f.closed n)

||| A term's class.
export
termClassOf : Facts q at -> RegionTerm q at -> ClassAt q at
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
classOfNode : (RegionFacts r) -> Bits32 -> ClassId
classOfNode f n = MkClassId (classRoot n f.closed)

||| A term's class.
export
termClassOf : Facts {r} q at -> RegionTerm {r} q at -> ClassAt {r} q at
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
termClassOf (MkFacts f _ _) (MkRegionTerm _ n) = MkClassAt (classOfNode f n)

||| The classes of an atom's columns, in column order.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
columnClasses : Facts q at -> AtomAt q at -> List (ClassAt q at)
=======
columnClasses : Facts {r} q at -> AtomAt {r} q at -> List (ClassAt {r} q at)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
columnClasses : Facts {r} q at -> AtomAt {r} q at -> List (ClassAt {r} q at)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
columnClasses : Facts {r} q at -> AtomAt {r} q at -> List (ClassAt {r} q at)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
columnClasses : Facts {r} q at -> AtomAt {r} q at -> List (ClassAt {r} q at)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
columnClasses fs a = map (termClassOf fs) (atomColumns a)

||| Every class the given classes (and the region's bound ones) determine, under its keys.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
determinedBy : Facts q at -> List (ClassAt q at) -> ClassesAt q at
=======
determinedBy : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
determinedBy : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
determinedBy : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
determinedBy : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
determinedBy (MkFacts f _ _) cs = MkClassesAt (determined f (rawClasses cs))

||| Every class whose value is available from the given classes and the bound ones before a further row is read
||| (the given and bound classes alone): what an index seek can bind.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
availableFrom : Facts q at -> List (ClassAt q at) -> ClassesAt q at
=======
availableFrom : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
availableFrom : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
availableFrom : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
availableFrom : Facts {r} q at -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
availableFrom (MkFacts f _ _) cs = MkClassesAt (available f (rawClasses cs))

||| Every class the given classes determine in the join of `within` alone (those atoms' keys only).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
determinedWithinAtoms : Seed -> Facts q at -> (within : List (AtomAt q at)) -> List (ClassAt q at) -> ClassesAt q at
=======
determinedWithinAtoms : Seed -> Facts {r} q at -> (within : List (AtomAt {r} q at)) -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
determinedWithinAtoms : Seed -> Facts {r} q at -> (within : List (AtomAt {r} q at)) -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
determinedWithinAtoms : Seed -> Facts {r} q at -> (within : List (AtomAt {r} q at)) -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
determinedWithinAtoms : Seed -> Facts {r} q at -> (within : List (AtomAt {r} q at)) -> List (ClassAt {r} q at) -> ClassesAt {r} q at
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
determinedWithinAtoms seed (MkFacts f _ _) within cs =
  MkClassesAt (determinedWithin seed f (map (MkAtomId . atomPosition) within) (rawClasses cs))

||| What binds a class for one evaluation.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
boundOfClass : Facts q at -> ClassAt q at -> Bound
=======
boundOfClass : Facts {r} q at -> ClassAt {r} q at -> (Bound r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
boundOfClass : Facts {r} q at -> ClassAt {r} q at -> (Bound r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
boundOfClass : Facts {r} q at -> ClassAt {r} q at -> (Bound r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
boundOfClass : Facts {r} q at -> ClassAt {r} q at -> (Bound r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
boundOfClass (MkFacts f _ _) (MkClassAt c) = classBound f c

||| The region's bound classes (a constant, a parameter, a claim or an outer column fixes each).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
boundClassesOf : Facts q at -> List (ClassAt q at)
boundClassesOf (MkFacts f _ _) = map MkClassAt (boundClasses f)

columnsIn : Facts q at -> ClassesAt q at -> AtomAt q at -> List Bits32
columnsIn fs s a =
  map fst (filter (\(_, c) => memberOf c s) (zip (range32 0 (cast (length (columnClasses fs a)))) (columnClasses fs a)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
boundClassesOf : Facts {r} q at -> List (ClassAt {r} q at)
boundClassesOf (MkFacts f _ _) = map MkClassAt (boundClasses f)

columnsIn : Facts {r} q at -> ClassesAt {r} q at -> AtomAt {r} q at -> List Bits32
columnsIn fs s a = map fst (filter (\(_, c) => memberOf c s) (zip (range32 0 (atomOf a).arity) (columnClasses fs a)))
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

||| The columns of atom `a` whose values are available from `given` (and the bound classes) before `a` is read: the
||| columns an index seek on `a` can bind by equality.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
fixedColumns : Facts q at -> (given : List (ClassAt q at)) -> AtomAt q at -> List Bits32
fixedColumns fs given a = columnsIn fs (availableFrom fs given) a

||| The columns of atom `a` that `given` (and the bound classes) determine, under every key.
export
determinedColumns : Facts q at -> (given : List (ClassAt q at)) -> AtomAt q at -> List Bits32
determinedColumns fs given a = columnsIn fs (determinedBy fs given) a

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedColumns : Facts {r} q at -> (given : List (ClassAt {r} q at)) -> AtomAt {r} q at -> List Bits32
fixedColumns fs given a = columnsIn fs (availableFrom fs given) a

||| The columns of atom `a` an order comparison bounds by a value available from `given` (and the bound classes)
||| before `a` is read: the columns an index seek on `a` can range over after its equality prefix.
export
rangedColumns : Facts {r} q at -> (given : List (ClassAt {r} q at)) -> AtomAt {r} q at -> List Bits32
rangedColumns fs@(MkFacts f _ _) given a =
  let avail = availableFrom fs given
      cols = zip (range32 0 (atomOf a).arity) (columnClasses fs a)
      classAt = \n => MkClassAt {q} {at} (classOfNode f n)
      isColumn = \x => any (\(_, k) => k == classAt x) cols
      bounds = \x, y => andB (isColumn x) (memberOf (classAt y) avail)
      ranged = concatMap (\(x, y) => the (List (ClassAt {r} q at)) ((if bounds x y then [classAt x] else []) ++ (if bounds y x then [classAt y] else []))) f.rangeNodes
   in map fst (filter (\(_, k) => elem k ranged) cols)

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
-- ---------------------------------------------------------------------------------------------------------------
-- Proofs about a region, each indexed by the term and the region's path, each with the decision that made it

||| Proof that two terms of the region are equal in every row of it: one class. Made only by `equalTerms`.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data EqProof : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> RegionTerm q at -> RegionTerm q at -> Type where
  MkEqProof : EqProof q at a b

public export
data EqDecision : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> RegionTerm q at -> RegionTerm q at -> Type where
  Equal : EqProof q at a b -> EqDecision q at a b
  ||| The region's equalities do not put them in one class.
  NotProvedEqual : EqDecision q at a b

export
equalTerms : Facts q at -> (a : RegionTerm q at) -> (b : RegionTerm q at) -> EqDecision q at a b
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data EqProof : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> RegionTerm {r} q at -> RegionTerm {r} q at -> Type where
  MkEqProof : EqProof {r} q at a b

public export
data EqDecision : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> RegionTerm {r} q at -> RegionTerm {r} q at -> Type where
  Equal : EqProof {r} q at a b -> EqDecision {r} q at a b
  ||| The region's equalities do not put them in one class.
  NotProvedEqual : EqDecision {r} q at a b

export
equalTerms : Facts {r} q at -> (a : RegionTerm {r} q at) -> (b : RegionTerm {r} q at) -> EqDecision {r} q at a b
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
equalTerms fs a b = if termClassOf fs a == termClassOf fs b then Equal MkEqProof else NotProvedEqual

||| Proof that two atoms of the region are one row in every row of it (one relation holding each row once, every
||| column in one class). Made only by `sameRowOf`.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
           && columnClasses fs x == columnClasses fs y
        then IsSameRow MkSameRow else DistinctRows
    _ => DistinctRows

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Fixing : (0 q : SomeRel) -> (0 at : RegionAt q sub) -> Type where
  AllFixed : Fixing q at
  Unfixed : AtomAt q at -> Fixing q at

-- The first atom whose row the classes do not fix: one that can hold a row twice, or one with a column outside them.
firstUnfixed : Facts q at -> ClassesAt q at -> List (AtomAt q at) -> Fixing q at
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Fixing : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  AllFixed : Fixing q at
  Unfixed : AtomAt {r} q at -> Fixing q at

-- The first atom whose row the classes do not fix: one that can hold a row twice, or one with a column outside them.
firstUnfixed : Facts {r} q at -> ClassesAt {r} q at -> List (AtomAt {r} q at) -> Fixing q at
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
firstUnfixed fs s [] = AllFixed
firstUnfixed fs s (a :: as) =
  case (atomOf a).distinctRows of
    Distinct => if all (\c => memberOf c s) (columnClasses fs a) then firstUnfixed fs s as else Unfixed a
    Duplicates => Unfixed a

||| Proof that the terms `outs` identify a row of the region: no two of its rows agree on them (every atom holds each
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| A key shrunk to a minimal one: each term, left to right, is dropped when the others left determine it.
export
shrinkKey : Facts {r} q at -> List (RegionTerm {r} q at) -> List (RegionTerm {r} q at)
shrinkKey fs ts = go [] ts
  where
    go : List (RegionTerm {r} q at) -> List (RegionTerm {r} q at) -> List (RegionTerm {r} q at)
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
    go kept [] = reverse kept
    go kept (t :: rest) =
      if memberOf (termClassOf fs t) (determinedBy fs (map (termClassOf fs) (kept ++ rest))) then go kept rest
        else go (t :: kept) rest
