||| The one checked catalogue of an installation, minted only by `checkSchema`, with checked slots into it. Every later
||| phase reads a declaration through its slot (Decl (envOf s) k, Column s r), never the description.
|||
||| Built in two passes and no knot. The header comes first: every declaration's slot (its kind's index in the
||| catalogue), every relation's typed heading, its columns in heading order (each column a slot of its relation's
||| heading, so `columnPos` is the one position space every reader shares). Then each fact is decided once over those
||| slots and stored where it is read: a relation's keys and their enforcing indexes (Keys), its inclusion dependencies
||| with their target and native index, its definition, its lock group's leading key columns. A raw description node is
||| kept only in the Admission token checkSchema hands to the admission passes (Check.Program, Check.Access), which
||| checkInstallation drops before it builds the checked installation.
module Grizzle.Check.Catalogue

import Data.List
import Data.List.Elem
import Data.Fin
import Data.Vect
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Spec
import Grizzle.Check.Erase
import Grizzle.Check.Schema.Publication
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Json
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Json
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Json
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Name
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata
import Grizzle.Regex.Product
import Grizzle.Regex.Are
import Grizzle.Nfc
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Scalar.Send
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Interval
import Data.List1
import Grizzle.Logical.Rel
import Grizzle.Check.Schema.Computed
import Grizzle.Check.Schema.Position
import Grizzle.Roster
import Grizzle.Schema.Env
import public Grizzle.Check.Schema.Fold
import Grizzle.Check.Resolve
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Verdict
import public Grizzle.Check.Schema.KeySize
import public Grizzle.Check.Schema.Keys
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Temporal
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint

%default total

--------------------------------------------------------------------------------
-- Small helpers
--------------------------------------------------------------------------------

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

neIndexed : NonEmpty a -> List (Nat, a)
neIndexed xs = indexed (neToList xs)

layerPath : Nat -> JsonPath
layerPath i = [AtKey "schemas", AtIndex i]

ice : Fault -> Outcome a
ice f = Internal (MkIce InCheckCatalogue f)

finOf : (m : Nat) -> Nat -> Outcome (Fin m)
finOf m i = case natToFin i m of
  Just f => Done f
  Nothing => ice (PastItsEnd MSlot WholeInstallation)

-- Every verdict's refusals, or every result.
traverseV : (a -> Verdict b) -> List a -> Verdict (List b)
traverseV f [] = Accepted []
traverseV f (x :: xs) = case (f x, traverseV f xs) of
  (Accepted y, Accepted ys) => Accepted (y :: ys)
  (Declined r, Accepted _) => Declined r
  (Accepted _, Declined r) => Declined r
  (Declined (MkNonEmpty r rs), Declined (MkNonEmpty q qs)) => Declined (MkNonEmpty r (rs ++ q :: qs))

both : Verdict a -> Verdict b -> Verdict (a, b)
both (Accepted a) (Accepted b) = Accepted (a, b)
both (Declined r) (Accepted _) = Declined r
both (Accepted _) (Declined r) = Declined r
both (Declined (MkNonEmpty r rs)) (Declined (MkNonEmpty q qs)) = Declined (MkNonEmpty r (rs ++ q :: qs))

refusing : List Refusal -> a -> Verdict a
refusing [] x = Accepted x
refusing (r :: rs) _ = Declined (MkNonEmpty r rs)

-- Every outcome done, in order; else the first internal error, else every refusal.
outcomes : List (Outcome a) -> Outcome (List a)
outcomes [] = Done []
outcomes (Done x :: rest) = mapOutcome (x ::) (outcomes rest)
outcomes (Internal e :: _) = Internal e
outcomes (Refused r :: rest) = case outcomes rest of
  Done _ => Refused r
  Internal e => Internal e
  Refused q => Refused (r <+> q)

verdictOutcome : Verdict a -> Outcome a
verdictOutcome (Accepted x) = Done x
verdictOutcome (Declined rs) = Refused rs

-- A list as a vector of its own length.
vectOf : (xs : List a) -> Vect (length xs) a
vectOf [] = []
vectOf (x :: xs) = x :: vectOf xs

-- The index of the first element satisfying the predicate, as a slot of the list.
slotWhere : (a -> Bool) -> (xs : List a) -> Lookup (Fin (length xs))
slotWhere _ [] = Missing
slotWhere p (x :: xs) = if p x then Found FZ else mapLookup FS (slotWhere p xs)

-- The element at a slot of a list.
atSlot : (xs : List a) -> Fin (length xs) -> a
atSlot (x :: _) FZ = x
atSlot (_ :: xs) (FS i) = atSlot xs i

-- Every slot of a list, in order.
slotsOf : (xs : List a) -> List (Fin (length xs))
slotsOf [] = []
slotsOf (_ :: xs) = FZ :: map FS (slotsOf xs)

--------------------------------------------------------------------------------
-- The header: declaration slots
--------------------------------------------------------------------------------

||| The slots of a declaration kind: its slotted kind's count, none for a policy (which holds no slot).
public export
kindCount : Counts -> DeclKind -> Nat
kindCount c k = case slotOf k of
  Slotted s => countOf c s
  Unslotted => 0

||| A declaration kind's table (a policy's none).
public export
declNames : KindTables c a -> (k : DeclKind) -> Vect (kindCount c k) a
declNames t DeclSchema = t.layers
declNames t DeclRefinement = t.refinements
declNames t DeclEnumeration = t.enumerations
declNames t DeclSum = t.sums
declNames t DeclRelation = t.relations
declNames t DeclConstraint = t.constraints
declNames t DeclLockGroup = t.lockGroups
declNames t DeclFunction = t.functions
declNames t DeclClaims = t.claims
declNames t DeclPolicy = []
declNames t DeclQuery = t.queries
declNames t DeclUpdateProgram = t.updates
declNames t DeclPrincipal = t.principals
declNames t DeclLoginRole = t.logins
declNames t DeclEndpoint = t.endpoints
declNames t DeclFlow = t.flows
declNames t DeclPsqlLogin = t.psqlLogins
declNames t DeclWatch = t.watches
declNames t DeclPublication = t.publications
declNames t DeclSnapshot = t.snapshots

||| A text's checked patterns, each parsed, fitted and printed once (Regex.Are's checkPattern), and its byte bound.
public export
record CheckedText where
  constructor MkCheckedText
  patterns : List CheckedPattern
  bytes : ByteBound
  ||| Whether every text the patterns admit is NFC (Grizzle.Nfc), so the column needs no NFC CHECK.
  nfc : NfcDecision (map patternRegex patterns)

||| A byte string's checked facts: its byte bound and what its bytes must be (any bytes, or valid UTF-8).
public export
record CheckedBytea where
  constructor MkCheckedBytea
  bytes : ByteBound
  content : ByteContent

||| A type's own facts beyond its scalar type: a text's, a byte string's, an enumeration's admitting only some of its
||| handles (those handles), or none (every other type, an enumeration admitting every handle, and a refinement type,
||| whose facts are its declaration's).
public export
data TypeFacts = TextFacts CheckedText | ByteaFacts CheckedBytea | SomeHandles (NonEmpty String) | NoFacts

||| A resolved type: its scalar type, its byte bound and its own text facts.
public export
record Typed (0 r : Roster) where
  constructor MkTyped
  ty : (ScalarTy r)
  bytes : ByteBound
  facts : TypeFacts

plainTyped : (ScalarTy r) -> (Typed r)
plainTyped t = MkTyped t NoByteBound NoFacts

--------------------------------------------------------------------------------
-- The header record: every slot's identity, and the refinements a column's type and stamp domain name
--------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| One bound of an interval of a refinement's values, its literal's text as the predicate states it: `value >= c`,
||| `value > c`, `value <= c`, `value < c`, `value = c`.
public export
data IntervalBound = AtLeast String | Above String | AtMost String | Below String | Exactly String
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A bound's literal, as the predicate states it: an integer or a decimal (each its description's checked text).
public export
data BoundLiteral = BoundInteger IntegerText | BoundDecimal DecimalText

||| A bound's literal as the predicate spelled it, for the range input a DDL check prints.
export
boundLiteralText : BoundLiteral -> String
boundLiteralText (BoundInteger i) = i.text
boundLiteralText (BoundDecimal d) = d.text

||| One bound of an interval of a refinement's values, its literal as the predicate states it: `value >= c`,
||| `value > c`, `value <= c`, `value < c`, `value = c`.
public export
data IntervalBound = AtLeast BoundLiteral | Above BoundLiteral | AtMost BoundLiteral | Below BoundLiteral
                   | Exactly BoundLiteral
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Whether a predicate is an interval of its value: the conjunction of the bounds it states, each against an integer or
||| decimal literal (a range holds exactly its members between its bounds only over an interval), or no interval.
public export
data IntervalShape = IsInterval (NonEmpty IntervalBound) | NotInterval

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A number literal's text, or a term that is none.
data NumberText = IsNumber String | NotNumber

numberText : ExprDesc -> NumberText
numberText (ExprLiteral (ValueInteger i)) = IsNumber i.text
numberText (ExprLiteral (ValueDecimal d)) = IsNumber d.text
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A number literal, or a term that is none.
data NumberText = IsNumber BoundLiteral | NotNumber

numberText : ExprDesc -> NumberText
numberText (ExprLiteral (ValueInteger i)) = IsNumber (BoundInteger i)
numberText (ExprLiteral (ValueDecimal d)) = IsNumber (BoundDecimal d)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
numberText _ = NotNumber

-- `value op c`: the bound it states against an integer or decimal literal.
boundOn : CompareOp -> ExprDesc -> IntervalShape
boundOn op e = case (op, numberText e) of
  (CompareGe, IsNumber c) => IsInterval (MkNonEmpty (AtLeast c) [])
  (CompareGt, IsNumber c) => IsInterval (MkNonEmpty (Above c) [])
  (CompareLe, IsNumber c) => IsInterval (MkNonEmpty (AtMost c) [])
  (CompareLt, IsNumber c) => IsInterval (MkNonEmpty (Below c) [])
  (CompareEq, IsNumber c) => IsInterval (MkNonEmpty (Exactly c) [])
  _ => NotInterval

-- `c op value` is `value (flipped op) c`.
flippedOp : CompareOp -> CompareOp
flippedOp CompareGe = CompareLe
flippedOp CompareGt = CompareLt
flippedOp CompareLe = CompareGe
flippedOp CompareLt = CompareGt
flippedOp op = op

-- Two interval shapes' conjunction.
bothBounds : IntervalShape -> IntervalShape -> IntervalShape
bothBounds (IsInterval (MkNonEmpty a as)) (IsInterval (MkNonEmpty b bs)) = IsInterval (MkNonEmpty a (as ++ b :: bs))
bothBounds _ _ = NotInterval

||| A predicate's interval shape, read off its description: bounds on `value` (either side) against a literal, a
||| between of literals, and conjunctions of them; any other term is no interval.
export
intervalOf : ExprDesc -> IntervalShape
intervalOf (ExprCompare op ExprValue c) = boundOn op c
intervalOf (ExprCompare op c ExprValue) = boundOn (flippedOp op) c
intervalOf (ExprBetween ExprValue lo hi) = bothBounds (boundOn CompareGe lo) (boundOn CompareLe hi)
intervalOf (ExprAnd (MkNonEmpty x xs)) = conjunction (intervalOf x) xs
  where
    conjunction : IntervalShape -> List ExprDesc -> IntervalShape
    conjunction acc [] = acc
    conjunction acc (y :: ys) = conjunction (bothBounds acc (intervalOf y)) ys
intervalOf _ = NotInterval

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- An interval shape's integer interval over an integral base's: each bound narrows the base's interval, a bound whose
-- text is no integer leaves no interval stated.
=======
-- An interval shape's integer interval over an integral base's: each bound narrows the base's interval, a decimal
-- bound leaves no interval stated.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- An interval shape's integer interval over an integral base's: each bound narrows the base's interval, a decimal
-- bound leaves no interval stated.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- An interval shape's integer interval over an integral base's: each bound narrows the base's interval, a decimal
-- bound leaves no interval stated.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
integerInterval : Scalar.Interval.Interval -> NonEmpty IntervalBound -> Lookup Scalar.Interval.Interval
integerInterval base (MkNonEmpty b bs) = foldl step (one base b) bs
  where
    narrow : IntervalBound -> Scalar.Interval.Interval -> Lookup Scalar.Interval.Interval
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    narrow (AtLeast c) i = if isIntegerText c then Found (narrowAtLeast (cast c) i) else Missing
    narrow (Above c) i = if isIntegerText c then Found (narrowAtLeast (cast c + 1) i) else Missing
    narrow (AtMost c) i = if isIntegerText c then Found (narrowAtMost (cast c) i) else Missing
    narrow (Below c) i = if isIntegerText c then Found (narrowAtMost (cast c - 1) i) else Missing
    narrow (Exactly c) i = if isIntegerText c then Found (narrowExactly (cast c) i) else Missing
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    narrow (AtLeast (BoundInteger c)) i = Found (narrowAtLeast (cast c.text) i)
    narrow (Above (BoundInteger c)) i = Found (narrowAtLeast (cast c.text + 1) i)
    narrow (AtMost (BoundInteger c)) i = Found (narrowAtMost (cast c.text) i)
    narrow (Below (BoundInteger c)) i = Found (narrowAtMost (cast c.text - 1) i)
    narrow (Exactly (BoundInteger c)) i = Found (narrowExactly (cast c.text) i)
    narrow _ _ = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one : Scalar.Interval.Interval -> IntervalBound -> Lookup Scalar.Interval.Interval
    one i x = narrow x i
    step : Lookup Scalar.Interval.Interval -> IntervalBound -> Lookup Scalar.Interval.Interval
    step (Found i) x = narrow x i
    step Missing _ = Missing

||| What a refinement's declaration states of its values (Logical.Typing's RefinementFacts), from its base's resolved type
||| and its check: the interval its check bounds over an integral base, and whether it admits every value of its base
||| (no check, and its base no byte bound or text facts beyond its scalar type).
export
refinedFactsOf : Typed r -> CheckDesc -> RefinementFacts
refinedFactsOf b CheckNone = MkRefinementFacts ValuesOfBase (case (b.bytes, b.facts) of
  (NoByteBound, NoFacts) => True
  _ => False)
refinedFactsOf b (CheckPredicate p) = MkRefinementFacts values False
  where
    values : RefinedValues
    values = case (Interval.integral b.ty, intervalOf p) of
      (True, IsInterval bs) => case integerInterval (tyInterval b.ty) bs of
        Found i => case Interval.bounds i of
          Found (l, h) => if l <= h then ValuesWithin l h else ValuesOfBase
          Missing => ValuesOfBase
        Missing => ValuesOfBase
      _ => ValuesOfBase

||| What a refinement admits of its base's values: every one, or those its predicate holds of, typed once over its
||| checked value `[value : base]` with the proof that it reads that value alone (a domain CHECK reads VALUE only), and
||| its interval shape (a range of the refinement is admitted only over an interval).
public export
data RefinementCheck : (ScalarTy r) -> Type where
  ValuesUnchecked : RefinementCheck base
  ValuesChecked : TupleCheck (valueHeading base) -> IntervalShape -> RefinementCheck base

-- A refinement as its pass decides it: its base, whether its `=` is value identity, its base's own text facts, and what
-- it admits of its base's values. Split once decided: the signature into the env, the facts and check into the schema.
record RefinementEntry (0 r : Roster) where
  constructor MkRefinementEntry
  base : ScalarTy r
  identity : Bool
  bytes : ByteBound
  facts : TypeFacts
  check : RefinementCheck base

--------------------------------------------------------------------------------
-- Raw entries over the header's slots (private: the catalogue's accessors wrap them in checked slots)
--------------------------------------------------------------------------------

-- How a column of a relation of arity n gets its value, indexed by the column's type.
-- A position's order over its relation's slots.
data RawOrder : Nat -> Type where
  RUnordered : RawOrder n
  ROrderedBy : Fin n -> RawOrder n

data RawRole : (h : EnvBase) -> Nat -> Heading h.roster -> ScalarTy h.roster -> Type where
  RByCaller : RawRole h n st t
  RAtTransactionTime : RawRole h n st TyTimestamp
  ||| A transaction time in epoch microseconds: an int8, or a refinement over int8 (RAtTransactionMicrosRefined).
  RAtTransactionMicros : RawRole h n st TyInt8
  RAtTransactionMicrosRefined : (d : Fin h.roster.counts.nRefinements) -> (0 base : (index d h.refinements).baseTy = TyInt8)
                             -> RawRole h n st (TyRefinement (MkSlot d))
  RStampInt8 : RawRole h n st TyInt8
  ||| A computed column's term, typed once at the column's type over the stored heading (N-COMPUTED's RowTerm).
  RComputed : RowTerm st t -> RawRole h n st t
  ||| A position: its group (the primary key's columns before it) and its order.
  RPosition : NonEmpty (Fin n) -> RawOrder n -> RawRole h n st TyNatural
  ||| An accumulator of the one sequence or fold that names it, written by the program appending its members.
  RAccumulated : RawRole h n st t
  ||| A derived relation's column, maintained from its body.
  RMaintained : RawRole h n st t
  ||| An imported relation's column, its publisher's, read through the publication.
  RReadFromPublisher : RawRole h n st t
  ||| A stamp over a refinement whose base is int8, the column's type that refinement.
  RStampRefined : (d : Fin h.roster.counts.nRefinements) -> (0 base : (index d h.refinements).baseTy = TyInt8)
               -> RawRole h n st (TyRefinement (MkSlot d))

-- One column's facts beyond its heading attribute (its name and type).
record ColEntry (h : EnvBase) (n : Nat) (st : (Heading h.roster)) (t : (ScalarTy h.roster)) where
  constructor MkColEntry
  bytes : ByteBound
  facts : TypeFacts
  role : RawRole h n st t

-- Every column's entry, in heading order, each indexed by its heading attribute's type.
data Cols : (h : EnvBase) -> Nat -> Heading h.roster -> List (Attribute h.roster) -> Type where
  ColsNil : Cols h n st []
  ColsCons : ColEntry h n st (attributeTy a) -> Cols h n st as -> Cols h n st (a :: as)

colAt : Cols h n st as -> (j : Fin (length as)) -> ColEntry h n st (attributeTy (atSlot as j))
colAt (ColsCons e _) FZ = e
colAt (ColsCons _ es) (FS j) = colAt es j

-- A relation's arity: its heading's attributes.
Arity : Heading r -> Nat
Arity h = length (attributes h)

-- A key of a relation of arity n: its columns (slots) in the key's order and the index that enforces it.
record RawKey (c : Counts) (n : Nat) where
  constructor MkRawKey
  columns : NonEmpty (Fin n)
  enforcer : Enforcer (Fin c.nConstraints)

-- An insert-only relation's clock, over its arity: its own rows', or a lock group's and the key columns that lead
-- its key (the group's key, in its order).
data RawClocking : Counts -> Nat -> Type where
  ROwnRows : RawClocking c n
  RUnderGroup : Fin c.nLockGroups -> NonEmpty (Fin n) -> RawClocking c n

||| Where an imported relation's rows come from: the publication, by its qualified name (its schema layer and name), of
||| the installation whose root is `installation`, never this one.
public export
record ImportSource where
  constructor MkImportSource
  installation : RootName
  publication : QualName
  ||| The definition the import binds (Desc's import source `definition`): this build's resolution of the publication,
  ||| or the digest the author pinned.
  definition : ImportPinDesc

-- A relation's checked definition, over its arity.
-- What a derived relation's body reads, resolved at the check: a relation by its slot, a function by its name, the
-- clock; in reading order, repeats kept.
data RawBodyRead : Counts -> Type where
  RReadsRel : Fin c.nRelations -> RawBodyRead c
  RCallsFn : Name -> RawBodyRead c
  RReadsClock : RawBodyRead c

data RawDefinition : Counts -> Nat -> Type where
  RInsertOnly : RawClocking c n -> RawDefinition c n
  ||| Its lock group and the key columns that lead its key (the group's key, in its order).
  RMutable : Fin c.nLockGroups -> NonEmpty (Fin n) -> RawDefinition c n
  ||| A derived relation, as Check.Schema.Derived admitted it.
  RDerived : DerivedRelation -> List (RawBodyRead c) -> RawDefinition c n
  ||| An imported relation: the publication it reads.
  RImported : ImportSource -> RawDefinition c n

||| A declared key whose last term is an overlap: its declaration, its equality columns and its range column.
public export
record OverlapKeyed c d where
  constructor MkOverlapKeyed
  decl : d
  equal : NonEmpty c
  period : c

record RelEntry (hd : EnvBase) where
  constructor MkRelEntry
  heading : Heading hd.roster
  ||| Every attribute named by its author: a stored, derived or imported relation's columns are its author's names, so
  ||| a column's name is a UserName by this proof (columnName), never a binding row's place.
  0 authored : AllAuthored (attributes heading)
  ||| The columns that are not computed (PostgreSQL computes a generated column from stored columns only, 42P17).
  stored : Heading hd.roster
  cols : Cols hd (Arity heading) stored (attributes heading)
  inhabited : NonEmpty (Fin (Arity heading))
  ||| Its columns in the order its description writes them, the order its table's columns are created in.
  written : NonEmpty (Fin (Arity heading))
  primary : NonEmpty (Fin (Arity heading))
  ||| The declared keys, each with the index that enforces it (Keys.enforcersOf), in declaration order.
  declared : List (Keyed (Fin (Arity heading)) (Fin hd.roster.counts.nConstraints), Enforcer (Fin hd.roster.counts.nConstraints))
  ||| The declared keys whose last term is an overlap (WITHOUT OVERLAPS, a GiST exclusion), apart from `declared`: no
  ||| two rows share their equality columns with overlapping ranges, but the columns do not determine a row, so no
  ||| equality-key reader (an enforcer, an index plan, a proof that a key determines its row) ever reads one.
  overlapKeys : List (OverlapKeyed (Fin (Arity heading)) (Fin hd.roster.counts.nConstraints))
  definition : RawDefinition hd.roster.counts (Arity heading)

-- The parent's slots of a pairing, in the pairs' order.
parentOf : (a, b) -> b
parentOf (_, y) = y

parentSlots : NonEmpty (a, b) -> List b
parentSlots ps = neToList (neMap parentOf ps)

-- A relation's declared keys, without their enforcers.
keyeds : (e : RelEntry h) -> List (Keyed (Fin (Arity e.heading)) (Fin h.roster.counts.nConstraints))
keyeds e = map (\(k, _) => k) e.declared

-- Each relation's UNIQUE constraints beside its primary key (Keys.uniquesOf), over its own slots: decided after the
-- relations, from the native references onto each.
data PerRel : (h : EnvBase) -> Vect m (RelEntry h) -> Type where
  PNil : PerRel h []
  PCons : List (UniqueEntry (Fin (Arity e.heading)) (Fin h.roster.counts.nConstraints)) -> PerRel h es -> PerRel h (e :: es)

uniquesAt : PerRel h es -> (i : Fin m) -> List (UniqueEntry (Fin (Arity (index i es).heading)) (Fin h.roster.counts.nConstraints))
uniquesAt (PCons u _) FZ = u
uniquesAt (PCons _ us) (FS i) = uniquesAt us i

-- An admitted inclusion dependency's enforcement over its parent's keys: a native FOREIGN KEY on the index Keys
-- proves it lands on, or a commit-time probe.
data RawEnforcement : (primary : List c) -> (uniques : List (UniqueEntry c d)) -> (side : List c) -> Type where
  RImmediate : NativeIndex primary uniques side -> RawEnforcement primary uniques side
  RAtCommit : RawEnforcement primary uniques side

-- An inclusion dependency between two relations' slots.
data RawInclusion : (h : EnvBase) -> (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> PerRel h rels -> Type where
  RNative : (child : Fin h.roster.counts.nRelations) -> (parent : Fin h.roster.counts.nRelations)
         -> (pairs : NonEmpty (Fin (Arity (index child rels).heading), Fin (Arity (index parent rels).heading)))
         -> TargetKey (neToList (index parent rels).primary) (keyeds (index parent rels)) (parentSlots pairs)
         -> RawEnforcement (neToList (index parent rels).primary) (uniquesAt us parent) (parentSlots pairs)
         -> RawInclusion h rels us
  ||| A set-wise inclusion, as Check.Schema.SetWise admitted it (its obligation is N-SETWISE's SetWiseCheck).
  RSetWise : (child : Fin h.roster.counts.nRelations) -> (parent : Fin h.roster.counts.nRelations) -> SetWiseInclusion
          -> RawInclusion h rels us

-- A column of a relation entry at a plane's type, its type proved.
record PlaneSlot (e : RelEntry h) (t : (ScalarTy h.roster)) where
  constructor MkPlaneSlot
  slot : Fin (Arity e.heading)
  0 typed : attributeTy (atSlot (attributes e.heading) slot) = t

-- A family's order over its member's entry: a natural position, or none (a counted family).
data RawOrdering : RelEntry h -> Type where
  RPositioned : PlaneSlot e TyNatural -> RawOrdering e
  RCounted : RawOrdering e

-- A fold's step over its member's entry: one per member (count), or a value at the plane's type.
data RawStep : RelEntry h -> MonoidDesc -> (ScalarTy h.roster) -> Type where
  RStepOne : RawStep e MonoidCount t
  RStepValue : (0 reads : ReadsValue m) -> PlaneSlot e t -> RawStep e m t

-- A fold's running values on its member's entry: none, or (before, after) at the plane's type.
data RawPair : RelEntry h -> (ScalarTy h.roster) -> Type where
  RPairNone : RawPair e t
  RPairOf : (before : PlaneSlot e t) -> (after : PlaneSlot e t) -> RawPair e t

||| How a declared key is held: as a key (a base relation's, by its index; a derived relation's its body proves, which
||| nothing checks), or by a commit-time probe of a derived relation's arriving rows (a key its body does not prove).
public export
data KeyHold = HeldAsKey | HeldByProbe

data RawConstraint : (h : EnvBase) -> (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> PerRel h rels -> Type where
  ||| A declared key, a member of its relation's declared keys (a functional dependency of every read over it), and how
  ||| it is held.
  RKey : (r : Fin h.roster.counts.nRelations) -> (k : Fin (length (index r rels).declared)) -> KeyHold -> RawConstraint h rels us
  ROverlapKey : (r : Fin h.roster.counts.nRelations) -> (k : Fin (length (index r rels).overlapKeys)) -> RawConstraint h rels us
  RInclusion : RawInclusion h rels us -> RawConstraint h rels us
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  ||| An inclusion of a base relation's columns into an imported relation's key, its publisher's closed relation: a
  ||| native foreign key across the installations onto the publisher's key, which the bundle lays (Check.Published's
  ||| references, Ddl.Published), so PostgreSQL itself refuses a child row naming no published row and a removal of a
  ||| published row a child names.
  RImportReference : (child : Fin h.roster.counts.nRelations) -> (parent : Fin h.roster.counts.nRelations)
                  -> (pairs : NonEmpty (Fin (Arity (index child rels).heading), Fin (Arity (index parent rels).heading)))
                  -> RawConstraint h rels us
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A tuple constraint over a base relation, its predicate typed once over the relation's heading.
  RTuple : (r : Fin h.roster.counts.nRelations) -> TupleCheck (index r rels).heading -> RawConstraint h rels us
  ||| A dense sequence owning a position column: held by the column's stamp, so no write can break it.
  RDenseSequence : (r : Fin h.roster.counts.nRelations) -> Fin (Arity (index r rels).heading) -> RawConstraint h rels us
  ||| A tuple constraint over a derived relation its body proves (Check.Schema.TupleConstraint): no write breaks it, so
  ||| nothing checks it.
  RProvedTuple : (r : Fin h.roster.counts.nRelations) -> RawConstraint h rels us
  ||| A tuple constraint over a derived relation its body does not prove, its predicate typed once over the relation's
  ||| heading: no table holds the relation's rows, so no CHECK; a commit-time probe of the rows each write makes arrive in
  ||| it refuses those that break it.
  RProbedTuple : (r : Fin h.roster.counts.nRelations) -> TupleCheck (index r rels).heading -> RawConstraint h rels us
  ||| A key over the selected rows of a base relation: its columns in its order and its selection typed once over the
  ||| relation's heading, enforced by a partial unique index (Ddl.Objects).
  RPartialKey : (r : Fin h.roster.counts.nRelations) -> NonEmpty (Fin (Arity (index r rels).heading))
             -> TupleCheck (index r rels).heading -> RawConstraint h rels us
  ||| A sequence: its member's group onto its owner's key (a native inclusion), its member's drawn position and its
  ||| owner's count, both naturals.
  RSequence : (member : Fin h.roster.counts.nRelations) -> (owner : Fin h.roster.counts.nRelations)
           -> (ordering : RawOrdering (index member rels)) -> (count : PlaneSlot (index owner rels) TyNatural)
           -> (pairs : NonEmpty (Fin (Arity (index member rels).heading), Fin (Arity (index owner rels).heading)))
           -> TargetKey (neToList (index owner rels).primary) (keyeds (index owner rels)) (parentSlots pairs)
           -> RawEnforcement (neToList (index owner rels).primary) (uniquesAt us owner) (parentSlots pairs)
           -> RawConstraint h rels us
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A hierarchy over its relation: its row law and its members' selection, each typed once over the relation's
  ||| heading; its slots' key over the members; its group, each member column with the owner column it names; its
  ||| position and its count, naturals; and its two set-wise laws (its parent present, its position gapless).
  RHierarchy : (r : Fin h.roster.counts.nRelations) -> (rows : TupleCheck (index r rels).heading)
            -> (slots : NonEmpty (Fin (Arity (index r rels).heading))) -> (members : TupleCheck (index r rels).heading)
            -> (group : NonEmpty (Fin (Arity (index r rels).heading), Fin (Arity (index r rels).heading)))
            -> (position : PlaneSlot (index r rels) TyNatural) -> (count : PlaneSlot (index r rels) TyNatural)
            -> (parentLaw : SetWiseInclusion) -> (gapless : SetWiseInclusion) -> RawConstraint h rels us
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A fold over its family (a sequence constraint) by its monoid over its plane's type: its step and pair over the
  ||| member, its end over the owner, every accumulator at the plane's type.
  RFold : (family : Fin h.roster.counts.nConstraints) -> (member : Fin h.roster.counts.nRelations) -> (owner : Fin h.roster.counts.nRelations)
       -> (monoid : MonoidDesc) -> (plane : ScalarTy h.roster) -> Carries monoid plane
       -> RawStep (index member rels) monoid plane -> RawPair (index member rels) plane -> PlaneSlot (index owner rels) plane
       -> RawConstraint h rels us

record ConstraintEntry (h : EnvBase) (rels : Vect h.roster.counts.nRelations (RelEntry h)) (us : PerRel h rels) where
  constructor MkConstraintEntry
  role : RawConstraint h rels us
  disclosure : Disclosure

||| A lock group's retention, checked: kept for ever, or erasable, naming its identity refinement, the position of the key
||| column that refinement types, and the principal its erase program serves.
public export
data GroupRetention : Type where
  GroupKept : GroupRetention
  GroupErasable : (identity : QualName) -> (at : Nat) -> (by : Name) -> GroupRetention

||| How a lock group's writers lock it, checked against its key of `width` attributes: one lock per key (`ByKey`), or a
||| bulk group's grain (`ByGrain`), positions of its key in its order, none twice: a batch writer locks each grain value
||| it writes, exclusively, in place of its rows' keys; a writer of single keys locks its grain value shared beside its
||| key's own.
public export
data GroupLocking : (width : Nat) -> Type where
  ByKey : GroupLocking width
  ByGrain : (grain : NonEmpty (Fin width)) -> GroupLocking width

public export
record LockGroupEntry (0 r : Roster) where
  constructor MkLockGroupEntry
  key : NonEmpty (String, ScalarTy r)
  firstInsert : FirstInsert
  locking : GroupLocking (neLength key)
  retention : GroupRetention

||| A key's attribute at a position of it.
export
grainAttributeAt : (key : NonEmpty a) -> Fin (neLength key) -> a
grainAttributeAt (MkNonEmpty x _) FZ = x
grainAttributeAt (MkNonEmpty _ (y :: ys)) (FS i) = grainAttributeAt (MkNonEmpty y ys) i

||| The position of the key attribute a test picks, as an index into the key.
export
keyPosition : (key : NonEmpty (nm, a)) -> (nm -> Bool) -> Lookup (Fin (neLength key))
keyPosition (MkNonEmpty (n, _) rest) picks = if picks n then Found FZ else mapLookup FS (go rest)
  where
    go : (xs : List (nm, a)) -> Lookup (Fin (listLen xs))
    go [] = Missing
    go ((m, _) :: ys) = if picks m then Found FZ else mapLookup FS (go ys)

-- What a principal reads: a query, a snapshot, or a relation directly.
data RawRead : Counts -> Type where
  RReadsQuery : Fin c.nQueries -> RawRead c
  RReadsRelation : Fin c.nRelations -> RawRead c
  RReadsSnapshot : Fin c.nSnapshots -> RawRead c

-- A login role: the principals it serves, its most connections and its calls' deadline in milliseconds, as declared.
record LoginEntry (c : Counts) where
  constructor MkLoginEntry
  principals : NonEmpty (Fin c.nPrincipals)
  connections : ConnLimit
  slaMillis : PositiveInt

-- A psql login: the principals whose reads it holds and its most connections (its role's CONNECTION LIMIT).
record PsqlEntry (c : Counts) where
  constructor MkPsqlEntry
  principals : NonEmpty (Fin c.nPrincipals)
  connections : ConnLimit

-- A watch: its query's slot and its freshness in milliseconds, held as one less than the count so it is positive by
-- construction.
record WatchEntry (c : Counts) where
  constructor MkWatchEntry
  query : Fin c.nQueries
  millisLess : Nat

record PrincipalEntry (c : Counts) where
  constructor MkPrincipalEntry
  claims : List (Fin c.nClaims)
  reads : List (RawRead c)
  updates : List (Fin c.nUpdates)
  releases : List (Fin c.nRelations, ReleaseKind)

-- An export of the emit map: its module and name, and the declaration's slot.
record RawExport (c : Counts) where
  constructor MkRawExport
  modulePath : String
  exportName : String
  kind : SlotKind
  slot : Fin (countOf c kind)

-- A publication over the relations' slots: its relation, the attributes it projects (that relation's slots, in its
-- heading's order), every key of the relation it projects whole (at least one; the primary first when projected),
-- its recipients (each an installation's root and one of its principals, never this installation), and the digest of
-- its definition.
record PublicationEntry (h : EnvBase) (rels : Vect h.roster.counts.nRelations (RelEntry h)) where
  constructor MkPublicationEntry
  relation : Fin h.roster.counts.nRelations
  projected : NonEmpty (Fin (Arity (index relation rels).heading))
  0 ordered : ascendingAttributes (map (atSlot (index relation rels).heading.attributes) (neToList projected)) = True
  keys : NonEmpty (NonEmpty (Fin (length (neToList projected))))
  recipients : NonEmpty (RootName, UserName)
  digest : Digest

--------------------------------------------------------------------------------
-- The checked schema
--------------------------------------------------------------------------------

||| An arm's own check: none, or its predicate over one row of the arm's fields (`fields`, a heading of them), reading
||| that row alone (its TupleCheck's proof), which the sum's domain states under the arm's tag.
public export
data ArmCheck : (0 r : Roster) -> Type where
  ArmUnchecked : ArmCheck r
  ArmChecked : (fields : Heading r) -> TupleCheck fields -> ArmCheck r

||| A sum's arm decided: its tag, its fields' resolved types in declared order, and its own check.
public export
record SumArmFact (0 r : Roster) where
  constructor MkSumArmFact
  tag : Name
  fields : List (Name, Typed r)
  check : ArmCheck r

||| A sum decided: its tags enumeration (its name and order: each arm's tag is one of its values, each value tags exactly
||| one arm) and its arms in that enumeration's order.
public export
record SumFact (0 r : Roster) where
  constructor MkSumFact
  tags : Slot r KEnum
  arms : NonEmpty (SumArmFact r)

||| Each declared domain's pin by its slot (Check.Schema.Publication.domainPin): what a published column's type is
||| compared by across installations, beside its spelling.
public export
record DomainPins (0 r : Roster) where
  constructor MkDomainPins
  refinementPins : Vect r.counts.nRefinements Digest
  enumerationPins : Vect r.counts.nEnumerations Digest
  sumPins : Vect r.counts.nSums Digest

||| A relation's signature, read off its entry: its heading, stored sub-heading and equality keys (primary first).
public export
relSigOf : RelEntry h -> RelSig h.roster
relSigOf e = MkRelSig e.heading e.stored (MkNonEmpty e.primary (map (\kd => (fst kd).columns) e.declared))

||| The checked schema: one catalogue of every declaration over its slots. Its constructor is private; only
||| checkSchema mints one.
export
record CheckedSchema where
  constructor MkCheckedSchema
  envBase : EnvBase
  ||| Each refinement's own text facts (a text's patterns and bound, a byte string's), and what it admits of its
  ||| base's values, typed over the env.
  refinementFacts : Vect envBase.roster.counts.nRefinements TypeFacts
  refinementChecks : PerVect (\g => RefinementCheck g.baseTy) envBase.refinements
  ||| Each sum's tags enumeration and its arms in that enumeration's order, with their fields' resolved types (a text's bound
  ||| and patterns, a bytea's facts), which the cell's arm composites are typed by; the env holds their scalar types.
  sumFacts : Vect envBase.roster.counts.nSums (SumFact envBase.roster)
  relations : Vect envBase.roster.counts.nRelations (RelEntry envBase)
  ||| Every relation's signature (relSigOf of its entry), computed once by the check: the env's relations, which envOf
  ||| reads, never rebuilds per access.
  relSigs : Vect envBase.roster.counts.nRelations (RelSig envBase.roster)
  0 relSigsAre : relSigs = map (relSigOf {h = envBase}) relations
  uniques : PerRel envBase relations
  constraints : Vect envBase.roster.counts.nConstraints (ConstraintEntry envBase relations uniques)
  lockGroups : Vect envBase.roster.counts.nLockGroups (LockGroupEntry envBase.roster)
  principals : Vect envBase.roster.counts.nPrincipals (PrincipalEntry envBase.roster.counts)
  logins : Vect envBase.roster.counts.nLogins (LoginEntry envBase.roster.counts)
  psqlLogins : Vect envBase.roster.counts.nPsqlLogins (PsqlEntry envBase.roster.counts)
  watches : Vect envBase.roster.counts.nWatches (WatchEntry envBase.roster.counts)
  publications : Vect envBase.roster.counts.nPublications (PublicationEntry envBase relations)
  domainPins : DomainPins envBase.roster
  exported : List (RawExport envBase.roster.counts)
  ||| The term typer's view of the declared types, functions and claims, built once by the check.
  resolver : (TypeResolver envBase.roster)
  ||| Each refinement's declaration as described: what a stated byte bound beside fields is sized over
  ||| (KeySize.statedBound), where a program's declared type states one.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  refinementDescs : List RefinementDesc
=======
  keyTypes : KeyTypes
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  keyTypes : KeyTypes
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  keyTypes : KeyTypes
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The entry's assumption that the installation runs PostgreSQL 19.0, whence every axiom the catalogue relies on.
  0 assumed : Pg19Assumed

||| A byte bound a program's declared type states, over the catalogue's refinements: one beside fields at its room
||| (KeySize.statedBound).
export
declaredBound : CheckedSchema -> ByteBoundDesc -> ByteBound
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
declaredBound s = statedBound s.refinementDescs
=======
declaredBound s = statedBound s.keyTypes
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
declaredBound s = statedBound s.keyTypes
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
declaredBound s = statedBound s.keyTypes
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An assumption the checked catalogue was checked under: from the entry's Pg19Assumed it carries, erased.
export
0 schemaAxiom : (s : CheckedSchema) -> (a : PgAxiomId) -> Holds a
schemaAxiom s a = axiomHolds s.assumed a



||| The checked schema's env: its base and every relation's signature, both stored by the check (a read, O(1), never a
||| map over the relations per call). Declarations of the catalogue are declarations of its env (`Decl (envOf s) k`),
||| and every accessor below takes the catalogue explicitly.
export
envOf : CheckedSchema -> SchemaEnv
envOf s = MkSchemaEnv s.envBase s.relSigs

||| The catalogue's types, functions and claims as Logical.Typing reads them: the resolver the check typed every term
||| with, so a later pass (Logical.Build) types against exactly the checker's view, never a second walk.
export
typeResolver : (s : CheckedSchema) -> TypeResolver (rosterOf (envOf s))
typeResolver s = CheckedSchema.resolver s

-- A declaration of the catalogue by its kind's slot.
slotDecl : {0 s : CheckedSchema} -> Fin (countOf s.envBase.roster.counts k) -> Decl (envOf s) k
slotDecl i = MkDecl (MkSlot i)

-- A declaration's slot in the catalogue's tables.
slotIn : {0 s : CheckedSchema} -> Decl (envOf s) k -> Fin (countOf s.envBase.roster.counts k)
slotIn d = d.declSlot.slotIx

-- The element of a mapped vector is the map of the element.
indexMapped : (i : Fin n) -> (f : a -> b) -> (xs : Vect n a) -> index i (map f xs) = f (index i xs)
indexMapped FZ _ (_ :: _) = Refl
indexMapped (FS i) f (_ :: xs) = indexMapped i f xs

relEntry : (s : CheckedSchema) -> Decl (envOf s) KRelation -> RelEntry s.envBase
relEntry s d = index (slotIn d) s.relations

-- The env's heading of a relation is its entry's.
0 headingIs : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> heading (envOf s) r = (relEntry s r).heading
headingIs s (MkDecl (MkSlot i)) = rewrite s.relSigsAre in cong (.heading) (indexMapped i relSigOf s.relations)

-- The env's stored heading of a relation is its entry's.
0 storedIs : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> storedHeading (envOf s) r = (relEntry s r).stored
storedIs s (MkDecl (MkSlot i)) = rewrite s.relSigsAre in cong (.stored) (indexMapped i relSigOf s.relations)

||| The checked emit map: each export's module path and name with the declaration it exports.
public export
record CheckedExport (s : CheckedSchema) where
  constructor MkCheckedExport
  modulePath : String
  exportName : String
  decl : (k : SlotKind ** Decl (envOf s) k)

export
exports : (s : CheckedSchema) -> List (CheckedExport s)
exports s = map (\e => MkCheckedExport e.modulePath e.exportName (e.kind ** slotDecl e.slot)) s.exported

--------------------------------------------------------------------------------
-- Relations and columns
--------------------------------------------------------------------------------

relUniques : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (UniqueEntry (Fin (Arity (relEntry s r).heading)) (Fin s.envBase.roster.counts.nConstraints))
relUniques s d = uniquesAt s.uniques (slotIn d)

||| A column of a relation: a slot of its heading. A column of another relation is another type.
export
data Column : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  MkColumn : (r : Decl (envOf s) KRelation) -> Fin (Arity (relEntry s r).heading) -> Column s r

colSlot : Column s r -> Fin (Arity (relEntry s r).heading)
colSlot (MkColumn _ j) = j

export
DecEq (Column s r) where
  decEq (MkColumn r i) (MkColumn r j) = case decEq i j of
    Yes Refl => Yes Refl
    No no => No (\Refl => no Refl)

export
Eq (Column s r) where
  a == b = case decEq a b of { Yes _ => True; No _ => False }

attributeAt : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> (Attribute (rosterOf (envOf s)))
attributeAt s (MkColumn r j) = atSlot (attributes (relEntry s r).heading) j

-- The attribute at a slot of an authored list is authored.
0 authoredAt : AllAuthored as -> (j : Fin (length as)) -> AuthoredAttr (atSlot as j)
authoredAt (EachThen p _) FZ = p
authoredAt (EachThen _ ps) (FS j) = authoredAt ps j

-- A column's attribute is authored.
0 columnAuthored : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> (c : Column s r) -> AuthoredAttr (attributeAt s c)
columnAuthored s (MkColumn r j) = authoredAt (relEntry s r).authored j

||| A column's name: its author's, by its relation's proof that every column's is (RelEntry.authored).
export
columnName : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> UserName
columnName s c = authoredName (attributeAt s c) (columnAuthored s c)

export
columnType : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> (ScalarTy (rosterOf (envOf s)))
columnType s c = attributeTy (attributeAt s c)

||| A column's position in its relation's heading: the one position space (Logical's ColIx, every probe and print).
export
columnPos : Column s r -> Nat
columnPos c = finToNat (colSlot c)

entryAt : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> (c : Column s r) -> ColEntry s.envBase (Arity (relEntry s r).heading) (relEntry s r).stored (columnType s c)
entryAt s (MkColumn r j) = colAt (relEntry s r).cols j

export
columnBytes : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> ByteBound
columnBytes s c = (entryAt s c).bytes

||| A column's own type facts: a text's patterns and bound, a byte string's bound and content, NoFacts for any other
||| type (a refinement type's are its declaration's, refinementFacts).
export
columnFacts : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> TypeFacts
columnFacts s c = (entryAt s c).facts

export
refinementBaseTy : (s : CheckedSchema) -> Decl (envOf s) KRefinement -> (ScalarTy (rosterOf (envOf s)))
refinementBaseTy s d = (index (slotIn d) s.envBase.refinements).baseTy

||| What a refinement admits of its base's values: its typed predicate, or every value.
export
refinementCheck : (s : CheckedSchema) -> (d : Decl (envOf s) KRefinement) -> RefinementCheck (refinementBaseTy s d)
refinementCheck s d = perAt s.refinementChecks (slotIn d)

||| The domain a stamp holds, decided from its column's type: microseconds since the Unix epoch on the database's clock,
||| int8, or a refinement whose base is int8 (QTI's microsecond time refinement), named by the refinement the proof holds.
public export
data StampDomain : (s : CheckedSchema) -> (ScalarTy (rosterOf (envOf s))) -> Type where
  MicrosInt8 : StampDomain s TyInt8
  MicrosRefined : (d : Decl (envOf s) KRefinement) -> (0 base : refinementBaseTy s d = TyInt8)
               -> StampDomain s (TyRefinement d.declSlot)

||| How a column gets its value, indexed by the column's type: a transaction time is a timestamp by construction.
||| A computed column's term, typed at exactly the column's type over the stored heading (N-COMPUTED's RowTerm).
public export
ComputedTerm : (s : CheckedSchema) -> Decl (envOf s) KRelation -> (ScalarTy (rosterOf (envOf s))) -> Type
ComputedTerm s r t = RowTerm (storedHeading (envOf s) r) t

||| A position's order: none may share a group, or by a column.
public export
data PositionOrder : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  Unordered : PositionOrder s r
  OrderedBy : Column s r -> PositionOrder s r

||| A position column's group (the primary key's columns before it, in key order) and order.
public export
record PositionSpec (s : CheckedSchema) (r : Decl (envOf s) KRelation) where
  constructor MkPositionSpec
  group : NonEmpty (Column s r)
  order : PositionOrder s r

public export
data ColumnRole : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> (ScalarTy (rosterOf (envOf s))) -> Type where
  ByCaller : ColumnRole s r t
  AtTransactionTime : ColumnRole s r TyTimestamp
  ||| A transaction time in epoch microseconds, in its domain (an int8, or a refinement over int8): the writing
  ||| transaction's instant at PostgreSQL's own resolution.
  AtTransactionMicros : (d : StampDomain s t) -> ColumnRole s r t
  ||| A stamp (N-TEMPORAL's Check.Schema.Stamp decides its clock and source): microseconds since the Unix epoch on
  ||| the database's clock, in its domain.
  ClockStamp : (d : StampDomain s t) -> ColumnRole s r t
  Computed : ComputedTerm s r t -> ColumnRole s r t
  Position : PositionSpec s r -> ColumnRole s r TyNatural
  ||| An accumulator of the one sequence or fold that names it (a sequence's count, a fold's end, before or after),
  ||| written by the program appending the family's members, never by its caller.
  Accumulated : ColumnRole s r t
  ||| A derived relation's column: maintained from its body, never written.
  Maintained : ColumnRole s r t
  ||| An imported relation's column: its publisher's, read through the publication, never written here.
  ReadFromPublisher : ColumnRole s r t

stampRefined : (s : CheckedSchema) -> (d : Fin s.envBase.roster.counts.nRefinements) -> (0 base : (index d s.envBase.refinements).baseTy = TyInt8)
            -> StampDomain s (TyRefinement (MkSlot d))
stampRefined s d base = MicrosRefined (slotDecl {k = KRefinement} d) base

-- A term over the relation's entry's stored heading, over the env's.
computedAt : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> {0 t : ScalarTy (rosterOf (envOf s))} -> RowTerm (relEntry s r).stored t -> ComputedTerm s r t
computedAt s r rt = rewrite storedIs s r in rt

-- A predicate over the relation's entry's heading, over the env's.
tupleAt : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> TupleCheck (relEntry s r).heading -> TupleCheck (heading (envOf s) r)
tupleAt s r t = rewrite headingIs s r in t

roleOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> {0 t : ScalarTy (rosterOf (envOf s))} -> RawRole s.envBase (Arity (relEntry s r).heading) (relEntry s r).stored t -> ColumnRole s r t
roleOf _ _ RByCaller = ByCaller
roleOf _ _ RAtTransactionTime = AtTransactionTime
roleOf _ _ RAtTransactionMicros = AtTransactionMicros MicrosInt8
roleOf s _ (RAtTransactionMicrosRefined d base) = AtTransactionMicros (stampRefined s d base)
roleOf _ _ RStampInt8 = ClockStamp MicrosInt8
roleOf s _ (RStampRefined d base) = ClockStamp (stampRefined s d base)
roleOf s r (RComputed rt) = Computed (computedAt s r rt)
roleOf _ r (RPosition g o) = Position (MkPositionSpec (neMap (MkColumn r) g) (case o of
  RUnordered => Unordered
  ROrderedBy c => OrderedBy (MkColumn r c)))
roleOf _ _ RMaintained = Maintained
roleOf _ _ RReadFromPublisher = ReadFromPublisher
roleOf _ _ RAccumulated = Accumulated

export
columnRole : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> (c : Column s r) -> ColumnRole s r (columnType s c)
columnRole s c@(MkColumn r _) = roleOf s r (entryAt s c).role

columnsFrom : (r : Decl (envOf s) KRelation) -> NonEmpty (Fin (Arity (relEntry s r).heading)) -> NonEmpty (Column s r)
columnsFrom r = neMap (MkColumn r)

||| A relation's columns in heading order.
export
columns : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> NonEmpty (Column s r)
columns s r = columnsFrom r (relEntry s r).inhabited

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
||| A relation proved to hold no row: one of its columns is of a type no value inhabits (an enumeration of no label),
||| so no row of it can be written, and every check whose violation needs a row of it holds by construction.
public export
data ProvedEmpty : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  ByColumnOfNoValue : (c : Column s r) -> (0 none : NoValue (rosterOf (envOf s)) (columnType s c)) -> ProvedEmpty s r

||| Whether a relation is proved empty: its first column of a type no value inhabits, read off the roster alone.
export
provedEmpty : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Lookup (ProvedEmpty s r)
provedEmpty s r = firstOf (neToList (columns s r))
  where
    firstOf : List (Column s r) -> Lookup (ProvedEmpty s r)
    firstOf [] = Missing
    firstOf (c :: cs) = case noValue (rosterOf (envOf s)) (columnType s c) of
      Found none => Found (ByColumnOfNoValue c none)
      Missing => firstOf cs

||| Every relation proved empty, by name: the relations no write changes and no check over them probes.
export
emptyRelations : (s : CheckedSchema) -> List QualName
emptyRelations s = concatMap (\r => case provedEmpty s r of { Found _ => [declName (envOf s) r]; Missing => [] }) (declarations (envOf s) KRelation)

=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A relation's declared digest fields, each tied to the field it digests: a computed column that is `sha256` of one
||| stored field, that field found in the heading by its name (Logical.Rel's DigestOf; a RelRef carries them).
export
declaredDigests : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (DigestOf (heading (envOf s) r))
declaredDigests s r = concatMap linkOf (neToList (columns s r))
  where
    sourceAt : Digested tp -> ColIx (heading (envOf s) r) TySha256 -> ColLookup (heading (envOf s) r)
            -> List (DigestOf (heading (envOf s) r))
    sourceAt DigestsText d (ColFound TyText x) = [MkDigestOf DigestsText d x]
    sourceAt DigestsBytes d (ColFound TyBytea x) = [MkDigestOf DigestsBytes d x]
    sourceAt _ _ _ = []

    inHeading : ColIx (storedHeading (envOf s) r) tp -> ColLookup (heading (envOf s) r)
    inHeading x = case indexList (colPos x) (attributes (storedHeading (envOf s) r)) of
      Found a => lookupColNamed (heading (envOf s) r) (attributeName a)
      Missing => ColMissing

    linkOf : Column s r -> List (DigestOf (heading (envOf s) r))
    linkOf c = case columnRole s c of
      Computed ct => case (digestOf ct, lookupColAt (heading (envOf s) r) (columnPos c)) of
        (Sha256Of src x, ColFound TySha256 d) => sourceAt src d (inHeading x)
        _ => []
      _ => []

||| A relation's columns in the order its description writes them: the order its table's columns are created in, so
||| generated DDL keeps the author's column order (the heading's own order is by name).
export
writtenColumns : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> NonEmpty (Column s r)
writtenColumns s r = columnsFrom r (relEntry s r).written

||| The relation a logical IR reference names, by its qualified name: the one boundary where the IR, which names relations
||| until slice 5 indexes it by the env (a RelRef carrying its Decl), reaches the catalogue. Deleted with that cut; no
||| other pass below the check resolves a name.
export
relationNamed : (s : CheckedSchema) -> QualName -> Lookup (Decl (envOf s) KRelation)
relationNamed s q = findFirst (\d => declName (envOf s) d == q) (declarations (envOf s) KRelation)

||| The refinement a ScalarTy names, by its qualified name: the boundary where a type, which names its refinement until
||| slice 4 indexes ScalarTy by the roster (TyRefinement carrying its slot), reaches the catalogue. Deleted with that cut.
export
refinementNamed : (s : CheckedSchema) -> QualName -> Lookup (Decl (envOf s) KRefinement)
refinementNamed s q = findFirst (\d => declName (envOf s) d == q) (declarations (envOf s) KRefinement)

||| The constraint a plan's violation names, by its qualified name: the boundary where a ConstraintRef, which names its
||| constraint until slice 5 carries its Decl, reaches the catalogue. Deleted with that cut.
export
constraintNamed : (s : CheckedSchema) -> QualName -> Lookup (Decl (envOf s) KConstraint)
constraintNamed s q = findFirst (\d => declName (envOf s) d == q) (declarations (envOf s) KConstraint)

||| A relation's column by its checked name.
export
column : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> UserName -> Lookup (Column s r)
column s r n = mapLookup (MkColumn r) (slotWhere (\a => isAuthored n (attributeName a)) (attributes (relEntry s r).heading))

--------------------------------------------------------------------------------
-- Keys
--------------------------------------------------------------------------------

||| A key of a relation: its columns in the key's order and the index that enforces it (decided once by Keys).
export
data KeyEntry : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  MkKeyEntry : (r : Decl (envOf s) KRelation) -> RawKey s.envBase.roster.counts (Arity (relEntry s r).heading) -> KeyEntry s r

export
keyColumns : KeyEntry s r -> NonEmpty (Column s r)
keyColumns (MkKeyEntry r k) = columnsFrom r k.columns

export
keyEnforcer : KeyEntry s r -> Enforcer (Decl (envOf s) KConstraint)
keyEnforcer (MkKeyEntry r k) = case k.enforcer of
  PrimaryIndex => PrimaryIndex
  OwnUnique => OwnUnique
  ImpliedByPrimary => ImpliedByPrimary
  ImpliedBy d => ImpliedBy (slotDecl d)

declaredEntry : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> (Keyed (Fin (Arity (relEntry s r).heading)) (Fin s.envBase.roster.counts.nConstraints), Enforcer (Fin s.envBase.roster.counts.nConstraints))
             -> KeyEntry s r
declaredEntry _ r (k, e) = MkKeyEntry r (MkRawKey k.columns e)

||| A relation's keys, primary first (PrimaryIndex), then its declared keys in declaration order.
export
keys : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> NonEmpty (KeyEntry s r)
keys s r = MkNonEmpty (MkKeyEntry r (MkRawKey (relEntry s r).primary PrimaryIndex)) (map (declaredEntry s r) (relEntry s r).declared)

||| A key of a relation whose last term is an overlap (PRIMARY KEY/UNIQUE ... WITHOUT OVERLAPS): its declaration, its
||| equality columns and its range column. It determines no row: rows sharing the equality columns differ in the range.
public export
record OverlapKeyEntry (s : CheckedSchema) (r : Decl (envOf s) KRelation) where
  constructor MkOverlapKeyEntry
  decl : Decl (envOf s) KConstraint
  equal : NonEmpty (Column s r)
  period : Column s r

overlapEntry : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> OverlapKeyed (Fin (Arity (relEntry s r).heading)) (Fin s.envBase.roster.counts.nConstraints)
            -> OverlapKeyEntry s r
overlapEntry _ r k = MkOverlapKeyEntry (slotDecl k.decl) (columnsFrom r k.equal) (MkColumn r k.period)

||| The relation's declared keys whose last term is an overlap, in declaration order.
export
overlapKeys : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (OverlapKeyEntry s r)
overlapKeys s r = map (overlapEntry s r) (relEntry s r).overlapKeys

||| The relation's primary key columns, in the key's order.
export
primaryKey : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> NonEmpty (Column s r)
primaryKey s r = columnsFrom r (relEntry s r).primary

||| The declared row bounds of the schema's relation-returning functions, by name: the most rows a call returns.
export
record CallBounds where
  constructor MkCallBounds
  bounds : List (String, Nat)

||| Every declared function row bound. The description's function declares none, so this is empty, and Check.Program
||| refuses every call (a function with no declared bound has no sound bound, so a call to it is refused, never
||| admitted), exactly as next's Check.Schema.declaredCallBounds.
export
declaredCallBounds : CheckedSchema -> CallBounds
declaredCallBounds _ = MkCallBounds []

||| A function's declared row bound, by its name as a call spells it. Missing for an admitted call is the engine's own
||| bug: the checker refuses every call to a function that declares none.
export
callRowBound : CallBounds -> String -> Lookup Nat
callRowBound b n = lookupAssoc n b.bounds

||| Each of a relation's keys as its columns' heading positions, the primary key first.
export
keyPositions : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> NonEmpty (NonEmpty Nat)
keyPositions s r = neMap (\k => neMap columnPos (keyColumns k)) (keys s r)

||| Keys over a selection: empty until a partial unique index enforces one (Keys.declaredKey declines them).
export
conditionalKeys : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (KeyEntry s r)
conditionalKeys _ _ = []

--------------------------------------------------------------------------------
-- Definitions and lock groups
--------------------------------------------------------------------------------

||| Whose clock an insert-only relation's stamps read: its own rows', or a lock group's, whose key its key's leading
||| columns hold in the group's order. Its own fact, apart from whether the rows change.
public export
data Clocking : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  ClockedOwn : Clocking s r
  ClockedUnder : (group : Decl (envOf s) KLockGroup) -> (lead : NonEmpty (Column s r)) -> Clocking s r

||| A relation's checked definition. (A derived relation is refused until N-CONSTR's checked body lands.)
public export
data Definition : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  ||| An insert-only relation, and whose clock its stamps read.
  BaseInsertOnly : (clocking : Clocking s r) -> Definition s r
  ||| A mutable relation: its lock group, and its key's leading columns, which hold the group's key in its order.
  BaseMutable : (group : Decl (envOf s) KLockGroup) -> (lead : NonEmpty (Column s r)) -> Definition s r
  ||| A derived relation and the body Check.Schema.Derived admitted (typed by N-CONSTR's port).
  DerivedBody : DerivedRelation -> Definition s r
  ||| An imported relation: read-only here, its rows its publisher's publication's.
  ImportedFrom : ImportSource -> Definition s r

export
definition : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Definition s r
definition s r = case (relEntry s r).definition of
  RInsertOnly ROwnRows => BaseInsertOnly ClockedOwn
  RInsertOnly (RUnderGroup g lead) => BaseInsertOnly (ClockedUnder (slotDecl g) (columnsFrom r lead))
  RMutable g lead => BaseMutable (slotDecl g) (columnsFrom r lead)
  RDerived d _ => DerivedBody d
  RImported src => ImportedFrom src

||| What a derived relation's body reads, resolved at the check: a relation, a function by its name, or the clock.
public export
data BodyReadOf : CheckedSchema -> Type where
  ReadsRelationOf : Decl (envOf s) KRelation -> BodyReadOf s
  CallsFunctionNamed : Name -> BodyReadOf s
  ReadsClock : BodyReadOf s

||| Everything a derived relation's body reads, in reading order, repeats kept (none for any other relation): each
||| relation it reads is a declaration of the schema, resolved once by the check.
export
derivedReadsOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List (BodyReadOf s)
derivedReadsOf s r = case (relEntry s r).definition of
  RDerived _ rs => map one rs
  RInsertOnly _ => []
  RMutable _ _ => []
  RImported _ => []
  where
    one : RawBodyRead s.envBase.roster.counts -> BodyReadOf s
    one (RReadsRel i) = ReadsRelationOf (slotDecl i)
    one (RCallsFn f) = CallsFunctionNamed f
    one RReadsClock = ReadsClock

||| The lock group a mutable relation's key leads with.
export
lockGroup : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Lookup (Decl (envOf s) KLockGroup)
lockGroup s r = case definition s r of
  BaseMutable g _ => Found g
  BaseInsertOnly _ => Missing
  DerivedBody _ => Missing
  ImportedFrom _ => Missing

||| A lock group's checked entry: its key, its first insert, how its writers lock it (`locking`, indexed by the key's
||| width) and its retention.
export
lockGroupEntry : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> LockGroupEntry (rosterOf (envOf s))
lockGroupEntry s g = index (slotIn g) s.lockGroups

||| A lock group's key types, in its order.
export
groupKey : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> NonEmpty (ScalarTy (rosterOf (envOf s)))
groupKey s g = neMap (\(_, t) => t) (lockGroupEntry s g).key

export
lockGroupFirstInsert : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> FirstInsert
lockGroupFirstInsert s g = (lockGroupEntry s g).firstInsert

||| A lock group's retention: kept, or erasable with its identity, the key column it types, and its eraser.
export
lockGroupRetention : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> GroupRetention
lockGroupRetention s g = (lockGroupEntry s g).retention

||| The erasable group a relation belongs to: the group it is written under (mutable, or clocked under it), when that
||| group is erasable. Check.Catalogue refuses every other relation holding an erasable group's identity (GZ0408).
export
erasableGroupOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Lookup (Decl (envOf s) KLockGroup)
erasableGroupOf s r = case definition s r of
  BaseMutable g _ => erasable g
  BaseInsertOnly (ClockedUnder g _) => erasable g
  _ => Missing
  where
    erasable : Decl (envOf s) KLockGroup -> Lookup (Decl (envOf s) KLockGroup)
    erasable g = case lockGroupRetention s g of
      GroupErasable _ _ _ => Found g
      GroupKept => Missing

||| The principal an erasable group's erase program serves.
export
eraserOf : (s : CheckedSchema) -> Decl (envOf s) KLockGroup -> Lookup Name
eraserOf s g = case lockGroupRetention s g of
  GroupErasable _ _ by => Found by
  GroupKept => Missing

||| Whether the relation's key is first-writer-wins. A first-writer-wins key is refused (not decided yet), so no
||| admitted relation holds one.
export
firstWriterWins : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Bool
firstWriterWins _ _ = False

--------------------------------------------------------------------------------
-- Constraints
--------------------------------------------------------------------------------

constraintEntry : (s : CheckedSchema) -> Decl (envOf s) KConstraint -> ConstraintEntry s.envBase s.relations s.uniques
constraintEntry s d = index (slotIn d) s.constraints

||| A child column paired with the parent column it lands on.
public export
record ColumnPair (s : CheckedSchema) (child : Decl (envOf s) KRelation) (parent : Decl (envOf s) KRelation) where
  constructor MkColumnPair
  childColumn : Column s child
  parentColumn : Column s parent

||| A native inclusion dependency (two plain sides of insert-only base relations): its declaration, sides and pairs in
||| the constraint's order (repeats kept), its target among the parent's keys and its enforcement, each decided once.
export
record ResolvedInclusion (s : CheckedSchema) where
  constructor MkResolvedInclusion
  path : Decl (envOf s) KConstraint
  child : Decl (envOf s) KRelation
  parent : Decl (envOf s) KRelation
  rawPairs : NonEmpty (Fin (Arity (relEntry s child).heading), Fin (Arity (relEntry s parent).heading))
  target : TargetKey (neToList (relEntry s parent).primary) (keyeds (relEntry s parent)) (parentSlots rawPairs)
  enforcement : RawEnforcement (neToList (relEntry s parent).primary) (relUniques s parent) (parentSlots rawPairs)

||| What deleting a referenced parent row does to the rows referencing it: refused while they reference it
||| (RestrictChildren; PostgreSQL's NO ACTION, checked at the statement's end), or deleted with it (CascadeChildren; ON
||| DELETE CASCADE). The check decides it for each native inclusion.
public export
data InclusionAction = RestrictChildren | CascadeChildren

||| A native inclusion's delete action, as the check decided it: no declaration of the description states a cascade,
||| so every native inclusion restricts its children, exactly as next's check decides (RestrictChildren at every
||| native inclusion); a cascade arrives with the declaration that states one.
export
nativeAction : ResolvedInclusion s -> InclusionAction
nativeAction _ = RestrictChildren

||| An inclusion dependency: native or set-wise. A set-wise one carries its child and its parent as declarations, so no
||| reader finds either by the names its inclusion states.
public export
data CheckedInclusion : CheckedSchema -> Type where
  NativeInclusion : ResolvedInclusion s -> CheckedInclusion s
  SetWise : {child, parent : Decl (envOf s) KRelation} -> SetWiseInclusion -> CheckedInclusion s

pairsOf : (c : Decl (envOf s) KRelation) -> (p : Decl (envOf s) KRelation)
       -> NonEmpty (Fin (Arity (relEntry s c).heading), Fin (Arity (relEntry s p).heading)) -> NonEmpty (ColumnPair s c p)
pairsOf c p = neMap (\(a, b) => MkColumnPair (MkColumn c a) (MkColumn p b))

export
nativePath : ResolvedInclusion s -> Decl (envOf s) KConstraint
nativePath i = i.path

export
nativeChild : ResolvedInclusion s -> Decl (envOf s) KRelation
nativeChild i = i.child

export
nativeParent : ResolvedInclusion s -> Decl (envOf s) KRelation
nativeParent i = i.parent

export
nativePairs : (i : ResolvedInclusion s) -> NonEmpty (ColumnPair s (nativeChild i) (nativeParent i))
nativePairs i = pairsOf i.child i.parent i.rawPairs

||| The index a native reference lands on: the parent's primary key's, or one of its UNIQUEs (Keys.nativeIndexOf,
||| whose proof term the catalogue holds).
public export
data NativeIndexOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  OnPrimaryIndex : NativeIndexOf s p
  OnUniqueIndex : UniqueEntry (Column s p) (Decl (envOf s) KConstraint) -> NativeIndexOf s p

||| When an inclusion dependency is enforced: by a native FOREIGN KEY at each statement on its proved index, or by
||| a probe at commit (FK option 1).
public export
data Enforcement : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  Immediate : NativeIndexOf s p -> Enforcement s p
  AtCommit : Enforcement s p

uniqueOf : (p : Decl (envOf s) KRelation) -> UniqueEntry (Fin (Arity (relEntry s p).heading)) (Fin s.envBase.roster.counts.nConstraints)
        -> UniqueEntry (Column s p) (Decl (envOf s) KConstraint)
uniqueOf p u = MkUniqueEntry (columnsFrom p u.columns) (neMap source u.sources)
  where
    source : UniqueSource (Fin s.envBase.roster.counts.nConstraints) -> UniqueSource (Decl (envOf s) KConstraint)
    source (DeclaredUnique d) = DeclaredUnique (slotDecl d)
    source (ReferencedUnique d) = ReferencedUnique (slotDecl d)

||| The UNIQUE constraints the relation's indexes hold beside its primary key, each named by its first source.
export
relationUniques : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (UniqueEntry (Column s r) (Decl (envOf s) KConstraint))
relationUniques s r = map (uniqueOf r) (relUniques s r)

||| A native inclusion's enforcement.
export
nativeEnforcement : (i : ResolvedInclusion s) -> Enforcement s (nativeParent i)
nativeEnforcement i = case i.enforcement of
  RAtCommit => AtCommit
  RImmediate (ViaPrimary _) => Immediate OnPrimaryIndex
  RImmediate (ViaUnique u _ _) => Immediate (OnUniqueIndex (uniqueOf i.parent u))

||| What a native inclusion's target is among its parent's keys (Keys.targetKeyOf, decided once at the check).
public export
data TargetView : (s : CheckedSchema) -> Type where
  TargetPrimary : TargetView s
  TargetDeclared : Decl (envOf s) KConstraint -> TargetView s
  TargetHoldsPrimary : TargetView s
  TargetHoldsDeclared : Decl (envOf s) KConstraint -> TargetView s
  TargetNoKey : TargetView s

export
nativeTarget : ResolvedInclusion s -> TargetView s
nativeTarget i = case i.target of
  OntoPrimary _ => TargetPrimary
  OntoDeclared k _ _ => TargetDeclared (slotDecl k.decl)
  HoldsPrimary _ => TargetHoldsPrimary
  HoldsDeclared k _ _ => TargetHoldsDeclared (slotDecl k.decl)
  NoKey => TargetNoKey

inclusionOf : (s : CheckedSchema) -> Fin s.envBase.roster.counts.nConstraints -> RawInclusion s.envBase s.relations s.uniques -> CheckedInclusion s
inclusionOf s k (RNative c p pairs t e) = NativeInclusion (MkResolvedInclusion (slotDecl k) (slotDecl c) (slotDecl p) pairs t e)
inclusionOf s k (RSetWise c p sw) = SetWise {child = slotDecl c} {parent = slotDecl p} sw

||| How a family orders its members: at a natural position (a sequence), or not at all (a counted family).
public export
data FamilyOrdering : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  PositionedAt : Column s r -> FamilyOrdering s r
  Unpositioned : FamilyOrdering s r

||| A sequence, checked: its member's group onto its owner's key (a native inclusion the database enforces), its
||| member's drawn position and its owner's count, which the program appending a member writes (the count before the
||| member its position, the count after it its owner's).
public export
record CheckedSequence (s : CheckedSchema) where
  constructor MkCheckedSequence
  member : Decl (envOf s) KRelation
  owner : Decl (envOf s) KRelation
  ordering : FamilyOrdering s member
  count : Column s owner
  inclusion : ResolvedInclusion s

||| A fold's step over its member: one per member (count), or a column (every other monoid).
public export
data FoldStep : (s : CheckedSchema) -> Decl (envOf s) KRelation -> MonoidDesc -> Type where
  StepOneEach : FoldStep s r MonoidCount
  StepOf : (0 reads : ReadsValue m) -> Column s r -> FoldStep s r m

||| A fold's running values on its member: none, or each member's (before, after).
public export
data FoldPair : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  NoRunning : FoldPair s r
  Running : (before : Column s r) -> (after : Column s r) -> FoldPair s r

||| A fold, checked: its family (a sequence constraint), its member and owner, its monoid over its plane's type (every
||| accumulator of that type, starting at `identity admits`), its step, its pair and its end.
public export
record CheckedFold (s : CheckedSchema) where
  constructor MkCheckedFold
  family : Decl (envOf s) KConstraint
  member : Decl (envOf s) KRelation
  owner : Decl (envOf s) KRelation
  monoid : MonoidDesc
  plane : (ScalarTy r)
  admits : Carries monoid plane
  step : FoldStep s member monoid
  pair : FoldPair s member
  end : Column s owner

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A hierarchy, checked (Check.Catalogue's checkHierarchy): its relation, keyed by its root's columns and its start; its
||| row law, each row a root or below its parent (a CHECK, so no cycle is writable); its slots' key (the root's columns,
||| the parent, the position) over its members, the rows its selection picks (start above 0), a partial unique index;
||| its group, each member column paired with the owner column it names (the root's columns themselves, the parent the
||| start); its position; its count, which each insert advances past its greatest new position; and its two set-wise
||| laws, probed at commit: each member's parent present, each position above 0 held by its predecessor sibling.
public export
record CheckedHierarchy (s : CheckedSchema) where
  constructor MkCheckedHierarchy
  relation : Decl (envOf s) KRelation
  rows : TupleCheck (heading (envOf s) relation)
  slots : NonEmpty (Column s relation)
  members : TupleCheck (heading (envOf s) relation)
  group : NonEmpty (ColumnPair s relation relation)
  position : Column s relation
  count : Column s relation
  parentLaw : SetWiseInclusion
  gapless : SetWiseInclusion

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a constraint is, with the checked value it was minted as.
public export
data ConstraintRole : CheckedSchema -> Type where
  KeyOf : (r : Decl (envOf s) KRelation) -> KeyEntry s r -> ConstraintRole s
  ||| A key declared over a derived relation its body does not prove: a law its author states, which a commit-time probe
  ||| of each write's arriving rows of the relation (Logical.DerivedCheck) enforces, refusing two rows agreeing on the key
  ||| and differing elsewhere. Like every key, a functional dependency of every read over the relation.
  ProbedKeyOf : (r : Decl (envOf s) KRelation) -> KeyEntry s r -> ConstraintRole s
  ||| A key whose last term is an overlap: violated as 23P01, an exclusion, under its own name.
  OverlapKeyOf : (r : Decl (envOf s) KRelation) -> OverlapKeyEntry s r -> ConstraintRole s
  InclusionOf : (child : Decl (envOf s) KRelation) -> CheckedInclusion s -> ConstraintRole s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  ||| An inclusion of a base relation into an imported one's key: its publisher's closed relation, a foreign key the
  ||| bundle lays across the installations, violated as 23503 under its own name (a child row naming no published row).
  ImportReferenceOf : (child : Decl (envOf s) KRelation) -> (parent : Decl (envOf s) KRelation) -> NonEmpty (ColumnPair s child parent)
                   -> ConstraintRole s
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  TupleOf : (r : Decl (envOf s) KRelation) -> TupleCheck (heading (envOf s) r) -> ConstraintRole s
  ||| A dense sequence owning a position column, held by its stamp: no write breaks it, so nothing checks it.
  DenseSequenceOf : (r : Decl (envOf s) KRelation) -> Column s r -> ConstraintRole s
  ||| A tuple constraint over a derived relation its body proves: no write breaks it, so nothing checks it.
  ProvedTupleOf : (r : Decl (envOf s) KRelation) -> ConstraintRole s
  ||| A tuple constraint over a derived relation its body does not prove: a commit-time probe of each write's arriving
  ||| rows of the relation (Logical.DerivedCheck) refuses those its predicate rejects.
  ProbedTupleOf : (r : Decl (envOf s) KRelation) -> TupleCheck (heading (envOf s) r) -> ConstraintRole s
  ||| A key over a base relation's selected rows: unique among the rows its selection holds of, by a partial unique index
  ||| (CREATE UNIQUE INDEX ... WHERE), violated as 23505 under the index's name. It is no key of every row.
  PartialKeyOf : (r : Decl (envOf s) KRelation) -> NonEmpty (Column s r) -> TupleCheck (heading (envOf s) r) -> ConstraintRole s
  ||| A sequence: the native inclusion of its member's group onto its owner's key, and its drawn slots.
  SequenceOf : CheckedSequence s -> ConstraintRole s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| A hierarchy: its row law a CHECK, its slots' key a partial unique index, its set-wise laws probed at commit, its
  ||| count advanced by each insert of its relation.
  HierarchyOf : CheckedHierarchy s -> ConstraintRole s
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A hierarchy: its row law a CHECK, its slots' key a partial unique index, its set-wise laws probed at commit, its
  ||| count advanced by each insert of its relation.
  HierarchyOf : CheckedHierarchy s -> ConstraintRole s
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  ||| A fold, written by the program appending its family's members.
  FoldOf : CheckedFold s -> ConstraintRole s

||| An inclusion into an imported relation's key as its constraint declares it: the constraint, its child, its import
||| and each child column with the key column it names (the bundle lays it as a foreign key onto the publisher's key).
public export
record ImportReference (s : CheckedSchema) where
  constructor MkImportReference
  constraint : Decl (envOf s) KConstraint
  child : Decl (envOf s) KRelation
  parent : Decl (envOf s) KRelation
  pairs : NonEmpty (ColumnPair s child parent)

=======
  ||| A hierarchy: its row law a CHECK, its slots' key a partial unique index, its set-wise laws probed at commit, its
  ||| count advanced by each insert of its relation.
  HierarchyOf : CheckedHierarchy s -> ConstraintRole s
  ||| A fold, written by the program appending its family's members.
  FoldOf : CheckedFold s -> ConstraintRole s

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
constraintRole : (s : CheckedSchema) -> Decl (envOf s) KConstraint -> ConstraintRole s
constraintRole s d = case (index (slotIn d) s.constraints).role of
  RKey r k HeldAsKey => KeyOf (slotDecl r) (declaredEntry s (slotDecl r) (atSlot (index r s.relations).declared k))
  RKey r k HeldByProbe => ProbedKeyOf (slotDecl r) (declaredEntry s (slotDecl r) (atSlot (index r s.relations).declared k))
  ROverlapKey r k => OverlapKeyOf (slotDecl r) (overlapEntry s (slotDecl r) (atSlot (index r s.relations).overlapKeys k))
  RInclusion inc@(RNative c _ _ _ _) => InclusionOf (slotDecl c) (inclusionOf s (slotIn d) inc)
  RInclusion inc@(RSetWise c _ _) => InclusionOf (slotDecl c) (inclusionOf s (slotIn d) inc)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  RImportReference c p ps => ImportReferenceOf (slotDecl c) (slotDecl p) (pairsOf (slotDecl c) (slotDecl p) ps)
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  RTuple r t => TupleOf (slotDecl r) (tupleAt s (slotDecl r) t)
  RDenseSequence r c => DenseSequenceOf (slotDecl r) (MkColumn (slotDecl r) c)
  RProvedTuple r => ProvedTupleOf (slotDecl r)
  RProbedTuple r t => ProbedTupleOf (slotDecl r) (tupleAt s (slotDecl r) t)
  RPartialKey r cs t => PartialKeyOf (slotDecl r) (neMap (MkColumn (slotDecl r)) cs) (tupleAt s (slotDecl r) t)
  RSequence m o p c pairs t e =>
    SequenceOf (MkCheckedSequence (slotDecl m) (slotDecl o)
                  (case p of { RPositioned ps => PositionedAt (MkColumn (slotDecl m) ps.slot); RCounted => Unpositioned })
                  (MkColumn (slotDecl o) c.slot)
                  (MkResolvedInclusion (slotDecl (slotIn d)) (slotDecl m) (slotDecl o) pairs t e))
  RFold f m o mo pl ad st pr e =>
    FoldOf (MkCheckedFold (slotDecl f) (slotDecl m) (slotDecl o) mo pl ad
              (case st of { RStepOne => StepOneEach; RStepValue rd v => StepOf rd (MkColumn (slotDecl m) v.slot) })
              (case pr of { RPairNone => NoRunning; RPairOf b a => Running (MkColumn (slotDecl m) b.slot) (MkColumn (slotDecl m) a.slot) })
              (MkColumn (slotDecl o) e.slot))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  RHierarchy r rows sl mem grp pos cnt pl gl =>
    HierarchyOf (MkCheckedHierarchy (slotDecl r) (tupleAt s (slotDecl r) rows) (neMap (MkColumn (slotDecl r)) sl)
                  (tupleAt s (slotDecl r) mem) (pairsOf (slotDecl r) (slotDecl r) grp) (MkColumn (slotDecl r) pos.slot)
                  (MkColumn (slotDecl r) cnt.slot) pl gl)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A constraint's disclosure (whether its violation is disclosed to the writer).
export
constraintDisclosure : (s : CheckedSchema) -> Decl (envOf s) KConstraint -> Disclosure
constraintDisclosure s d = (constraintEntry s d).disclosure

-- Every inclusion dependency, with its child's and parent's slots.
allInclusions : (s : CheckedSchema) -> List (Fin s.envBase.roster.counts.nRelations, Fin s.envBase.roster.counts.nRelations, CheckedInclusion s)
allInclusions s = concatMap one (toList (zip (allSlots s.envBase.roster.counts.nConstraints) s.constraints))
  where
    allSlots : (m : Nat) -> Vect m (Fin m)
    allSlots Z = []
    allSlots (S m) = FZ :: map FS (allSlots m)

    one : (Fin s.envBase.roster.counts.nConstraints, ConstraintEntry s.envBase s.relations s.uniques)
       -> List (Fin s.envBase.roster.counts.nRelations, Fin s.envBase.roster.counts.nRelations, CheckedInclusion s)
    one (k, e) = case e.role of
      RInclusion inc@(RNative c p _ _ _) => [(c, p, inclusionOf s k inc)]
      RInclusion inc@(RSetWise c p _) => [(c, p, inclusionOf s k inc)]
      RKey _ _ _ => []
      ROverlapKey _ _ => []
      RTuple _ _ => []
      RDenseSequence _ _ => []
      RProvedTuple _ => []
      RPartialKey _ _ _ => []
      RProbedTuple _ _ => []
      RSequence m o _ _ pairs t e => [(m, o, inclusionOf s k (RNative m o pairs t e))]
      RFold _ _ _ _ _ _ _ _ _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
      -- a hierarchy's two set-wise laws, each over its one relation
      RHierarchy r _ _ _ _ _ _ pl gl => [(r, r, inclusionOf s k (RSetWise r r pl)), (r, r, inclusionOf s k (RSetWise r r gl))]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      -- a hierarchy's two set-wise laws, each over its one relation
      RHierarchy r _ _ _ _ _ _ pl gl => [(r, r, inclusionOf s k (RSetWise r r pl)), (r, r, inclusionOf s k (RSetWise r r gl))]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      -- a hierarchy's two set-wise laws, each over its one relation
      RHierarchy r _ _ _ _ _ _ pl gl => [(r, r, inclusionOf s k (RSetWise r r pl)), (r, r, inclusionOf s k (RSetWise r r gl))]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Inclusion dependencies out of the relation) (it is the child), in declaration order.
export
inclusionsOut : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List (CheckedInclusion s)
inclusionsOut s r = map (\(_, _, i) => i) (filter (\(c, _, _) => c == slotIn r) (allInclusions s))

||| Inclusion dependencies into the relation (it is the parent), in declaration order.
export
inclusionsIn : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List (CheckedInclusion s)
inclusionsIn s r = map (\(_, _, i) => i) (filter (\(_, p, _) => p == slotIn r) (allInclusions s))

||| Every sequence of the schema, in declaration order.
export
checkedSequences : (s : CheckedSchema) -> List (CheckedSequence s)
checkedSequences s = concatMap (\d => case constraintRole s d of { SequenceOf q => [q]; _ => [] }) (declarations (envOf s) KConstraint)

||| Every fold of the schema, in declaration order.
export
checkedFolds : (s : CheckedSchema) -> List (CheckedFold s)
checkedFolds s = concatMap (\d => case constraintRole s d of { FoldOf f => [f]; _ => [] }) (declarations (envOf s) KConstraint)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every hierarchy of the schema, in declaration order.
export
checkedHierarchies : (s : CheckedSchema) -> List (CheckedHierarchy s)
checkedHierarchies s = concatMap (\d => case constraintRole s d of { HierarchyOf q => [q]; _ => [] }) (declarations (envOf s) KConstraint)

||| The hierarchy a relation is the relation of, if any (the one whose count its inserts advance), with the proof it is
||| that relation's.
export
hierarchyOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Lookup (q : CheckedHierarchy s ** q.relation = r)
hierarchyOf s r = firstFound one (checkedHierarchies s)
  where
    one : CheckedHierarchy s -> Lookup (q : CheckedHierarchy s ** q.relation = r)
    one q = case decEq q.relation r of
      Yes prf => Found (q ** prf)
      No _ => Missing

<<<<<<< b2786255986217be40918c801099ad0c28f91159:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86:compiler/ir/src/Grizzle/Check/Catalogue.idr
||| Which rows of its relation a unique index holds: every row, or the rows its selection picks (a partial unique index).
public export
data UniqueRows : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  UniqueOverEvery : UniqueRows s r
  UniqueOverSelected : TupleCheck (heading (envOf s) r) -> UniqueRows s r

||| Why a unique index of a relation exists (Keys.uniquesOf names a UNIQUE beside the primary key by its first source,
||| a declared key before a reference): its primary key; a declared key's own UNIQUE; a UNIQUE only a native reference's
||| target needs, over columns holding a key of the relation, so a row meeting it meets that key's index first and it is
||| implied, never a write's refusal of its own; or a constraint's partial unique index (a key over selected rows, a
||| hierarchy's slots).
public export
data UniqueOrigin : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  UniquePrimary : UniqueOrigin s r
  UniqueDeclared : Decl (envOf s) KConstraint -> UniqueEntry (Column s r) (Decl (envOf s) KConstraint) -> UniqueOrigin s r
  UniqueImplied : UniqueEntry (Column s r) (Decl (envOf s) KConstraint) -> UniqueOrigin s r
  UniqueSelected : Decl (envOf s) KConstraint -> UniqueOrigin s r

||| A unique index the installation creates on a relation: why, its columns in order, and the rows it holds. A write
||| meeting one is refused 23505 under its name.
public export
record UniqueIndex (s : CheckedSchema) (r : Decl (envOf s) KRelation) where
  constructor MkUniqueIndex
  origin : UniqueOrigin s r
  columns : NonEmpty (Column s r)
  rows : UniqueRows s r

||| Every unique index of a relation, the one enumeration the DDL creates them by and a write's refusals name them by:
||| its primary key's, each UNIQUE beside it, then each constraint's partial one in declaration order. Read off every
||| constraint's role by an exhaustive case, so a role that holds a unique index is a compile error here until it is
||| listed, never an index a write's refusal table misses.
export
uniqueIndexesOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (UniqueIndex s r)
uniqueIndexesOf s r =
  MkUniqueIndex UniquePrimary (primaryKey s r) UniqueOverEvery
    :: map (\u => MkUniqueIndex (beside u) u.columns UniqueOverEvery) (relationUniques s r)
    ++ concatMap selected (declarations (envOf s) KConstraint)
  where
    beside : UniqueEntry (Column s r) (Decl (envOf s) KConstraint) -> UniqueOrigin s r
    beside u = case u.sources.neHead of
      DeclaredUnique d => UniqueDeclared d u
      ReferencedUnique _ => UniqueImplied u
    selected : Decl (envOf s) KConstraint -> List (UniqueIndex s r)
    selected d = case constraintRole s d of
      PartialKeyOf r' cols sel => case decEq r' r of
        Yes Refl => [MkUniqueIndex (UniqueSelected d) cols (UniqueOverSelected sel)]
        No _ => []
      HierarchyOf q => case decEq q.relation r of
        Yes Refl => [MkUniqueIndex (UniqueSelected d) q.slots (UniqueOverSelected q.members)]
        No _ => []
      -- held by the primary key or a UNIQUE beside it (relationUniques)
      KeyOf _ _ => []
      -- a derived relation's key, probed at commit: no index
      ProbedKeyOf _ _ => []
      -- an exclusion (23P01), its GiST index no unique one
      OverlapKeyOf _ _ => []
      InclusionOf _ _ => []
      TupleOf _ _ => []
      DenseSequenceOf _ _ => []
      ProvedTupleOf _ => []
      ProbedTupleOf _ _ => []
      SequenceOf _ => []
      FoldOf _ => []

<<<<<<< b2786255986217be40918c801099ad0c28f91159:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/ir/src/Grizzle/Check/Catalogue.idr
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
=======
>>>>>>> 2ef411545a0ae1f33b9dbb2e937f4e5bfa48be86:compiler/ir/src/Grizzle/Check/Catalogue.idr
||| Where an accumulated column stands: an owner's (a sequence's count or a fold's end), which an insert of the owner
||| writes as its monoid's identity, the value over no member; or a member's running value (a fold's before or after),
||| which the program appending the member writes.
public export
data AccumulatorAt = OwnerAccumulator Integer | MemberAccumulator

||| An accumulated column's place, read off the sequences and folds that name it (the check gave it exactly one).
export
accumulatorAt : (s : CheckedSchema) -> {r : Decl (envOf s) KRelation} -> Column s r -> Lookup AccumulatorAt
accumulatorAt s c =
  firstFound id (map (\q => if same q.count then Found (OwnerAccumulator 0) else Missing) (checkedSequences s)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
                 ++ map (\q => if same q.count then Found (OwnerAccumulator 0) else Missing) (checkedHierarchies s)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 ++ map (\q => if same q.count then Found (OwnerAccumulator 0) else Missing) (checkedHierarchies s)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 ++ map (\q => if same q.count then Found (OwnerAccumulator 0) else Missing) (checkedHierarchies s)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 ++ map fold (checkedFolds s))
  where
    same : {r' : Decl (envOf s) KRelation} -> Column s r' -> Bool
    same c' = r' == r && columnPos c' == columnPos c
    fold : CheckedFold s -> Lookup AccumulatorAt
    fold f =
      if same f.end then Found (OwnerAccumulator (identity f.admits))
      else case f.pair of
        Running b a => if same b || same a then Found MemberAccumulator else Missing
        NoRunning => Missing

||| The sequence a relation is the member relation of, if any: a relation is the member of at most one family its
||| inserts append to.
export
sequenceOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Lookup (CheckedSequence s)
sequenceOf s r = findFirst (\q => q.member == r) (checkedSequences s)

||| The folds over a sequence (its constraint), in declaration order.
export
foldsOver : (s : CheckedSchema) -> (q : CheckedSequence s) -> List (CheckedFold s)
foldsOver s q = filter (\f => f.family == q.inclusion.path) (checkedFolds s)

--------------------------------------------------------------------------------
-- Types
--------------------------------------------------------------------------------

||| Whether a refinement's `=` is value identity (its base's; floats are not).
export
refinementIdentity : (s : CheckedSchema) -> Decl (envOf s) KRefinement -> EqualityKind
refinementIdentity s d = (index (slotIn d) s.envBase.refinements).equality

export
refinementFacts : (s : CheckedSchema) -> Decl (envOf s) KRefinement -> TypeFacts
refinementFacts s d = index (slotIn d) s.refinementFacts

||| A sum's arms in its tags enumeration's order, each its tag and its fields with their resolved types (a text's bound
||| and patterns, a bytea's facts), which the cell's arm composites are typed by.
export
sumArmFields : (s : CheckedSchema) -> Decl (envOf s) KSum -> NonEmpty (Name, List (Name, (Typed (rosterOf (envOf s)))))
sumArmFields s d = neMap (\a => (a.tag, a.fields)) (index (slotIn d) s.sumFacts).arms

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A sum's arms' fields' types, in its tags enumeration's order: what its cell is sized by.
export
sumArmTypes : (s : CheckedSchema) -> Decl (envOf s) KSum -> List (List (Typed (rosterOf (envOf s))))
sumArmTypes s d = map (\(_, fs) => map snd fs) (neToList (sumArmFields s d))

||| The number of sums declared: a bound on the sums nested in any sum's arms (the checker refuses a sum holding itself).
export
sumCount : CheckedSchema -> Nat
sumCount s = s.envBase.roster.counts.nSums

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A sum's arms' own checks, in its tags enumeration's order, each by its arm's tag.
export
sumArmChecks : (s : CheckedSchema) -> Decl (envOf s) KSum -> NonEmpty (Name, ArmCheck (rosterOf (envOf s)))
sumArmChecks s d = neMap (\a => (a.tag, a.check)) (index (slotIn d) s.sumFacts).arms

||| A sum's tags enumeration: each arm's tag is one of its values, and the cell's tag is that value's code.
export
sumTags : (s : CheckedSchema) -> Decl (envOf s) KSum -> Decl (envOf s) KEnum
sumTags s d = MkDecl (index (slotIn d) s.sumFacts).tags

||| The type of a sum's tag (`sumTag`): its tags enumeration.
export
sumTagTy : (s : CheckedSchema) -> Decl (envOf s) KSum -> (ScalarTy (rosterOf (envOf s)))
sumTagTy s d = TyEnum (index (slotIn d) s.sumFacts).tags

--------------------------------------------------------------------------------
-- Principals and logins
--------------------------------------------------------------------------------

principalEntry : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> PrincipalEntry s.envBase.roster.counts
principalEntry s p = index (slotIn p) s.principals

||| What a principal reads: a query, a snapshot, or a relation directly.
public export
data ReadTarget : CheckedSchema -> Type where
  ReadsQuery : Decl (envOf s) KQuery -> ReadTarget s
  ReadsRelation : Decl (envOf s) KRelation -> ReadTarget s
  ReadsSnapshot : Decl (envOf s) KSnapshot -> ReadTarget s

export
principalClaims : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> List (Decl (envOf s) KClaims)
principalClaims s p = map slotDecl (principalEntry s p).claims

export
principalReads : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> List (ReadTarget s)
principalReads s p = map read (principalEntry s p).reads
  where
    read : RawRead s.envBase.roster.counts -> ReadTarget s
    read (RReadsQuery q) = ReadsQuery (slotDecl q)
    read (RReadsRelation r) = ReadsRelation (slotDecl r)
    read (RReadsSnapshot r) = ReadsSnapshot (slotDecl r)

export
principalUpdates : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> List (Decl (envOf s) KUpdate)
principalUpdates s p = map slotDecl (principalEntry s p).updates

||| The relations a principal reads beyond its policies' views, each released guarded or interactive (Access.Views
||| admits each one only over a derived relation).
export
principalReleases : (s : CheckedSchema) -> Decl (envOf s) KPrincipal -> List (Decl (envOf s) KRelation, ReleaseKind)
principalReleases s p = map (\(r, k) => (slotDecl r, k)) (principalEntry s p).releases

export
loginPrincipals : (s : CheckedSchema) -> Decl (envOf s) KLogin -> NonEmpty (Decl (envOf s) KPrincipal)
loginPrincipals s l = neMap slotDecl (index (slotIn l) s.logins).principals

||| A login role's most connections, as declared.
export
loginConnections : (s : CheckedSchema) -> Decl (envOf s) KLogin -> ConnLimit
loginConnections s l = (index (slotIn l) s.logins).connections

||| A login role's calls' deadline in milliseconds, as declared.
export
loginSlaMillis : (s : CheckedSchema) -> Decl (envOf s) KLogin -> PositiveInt
loginSlaMillis s l = (index (slotIn l) s.logins).slaMillis

||| The principals whose reads a psql login holds.
export
psqlLoginPrincipals : (s : CheckedSchema) -> Decl (envOf s) KPsqlLogin -> NonEmpty (Decl (envOf s) KPrincipal)
psqlLoginPrincipals s p = neMap slotDecl (index (slotIn p) s.psqlLogins).principals

||| A psql login's most connections, as declared: its role's CONNECTION LIMIT.
export
psqlLoginConnections : (s : CheckedSchema) -> Decl (envOf s) KPsqlLogin -> ConnLimit
psqlLoginConnections s p = (index (slotIn p) s.psqlLogins).connections

||| The declared query a watch re-reads.
export
watchQuery : (s : CheckedSchema) -> Decl (envOf s) KWatch -> Decl (envOf s) KQuery
watchQuery s w = slotDecl (index (slotIn w) s.watches).query

||| How often a watch's query is re-read at most: a positive count of milliseconds.
export
watchFreshnessMillis : (s : CheckedSchema) -> Decl (envOf s) KWatch -> (n : Nat ** IsSucc n)
watchFreshnessMillis s w = let e = index (slotIn w) s.watches in (S e.millisLess ** ItIsSucc)

||| The relation a publication projects: one this installation holds (an import is republished by no one).
export
publicationRelation : (s : CheckedSchema) -> Decl (envOf s) KPublication -> Decl (envOf s) KRelation
publicationRelation s p = slotDecl (index (slotIn p) s.publications).relation

||| The columns a publication projects, in its relation's heading order.
export
publicationColumns : (s : CheckedSchema) -> (p : Decl (envOf s) KPublication) -> NonEmpty (Column s (publicationRelation s p))
publicationColumns s p = columnsFrom (slotDecl (index (slotIn p) s.publications).relation) (index (slotIn p) s.publications).projected

||| Every key of its relation a publication projects whole, each in the key's order, the primary first when projected.
export
publicationKeys : (s : CheckedSchema) -> (p : Decl (envOf s) KPublication) -> NonEmpty (NonEmpty (Column s (publicationRelation s p)))
publicationKeys s p =
  neMap (columnsFrom (publicationRelation s p) .
         neMap (atSlot (neToList (index (slotIn p) s.publications).projected))) (index (slotIn p) s.publications).keys

||| The very key positions hashed by the checker, in this publication's heading.
export
publicationRef : (s : CheckedSchema) -> Decl (envOf s) KPublication -> (hd : (Heading (rosterOf (envOf s))) ** RelRef hd)
publicationRef s p =
  let e = index (slotIn p) s.publications
      hd = MkHeading (map (atSlot (index e.relation s.relations).heading.attributes) (neToList e.projected)) e.ordered in
  (hd ** MkRelRef (declName (envOf s) p) hd (neMap (neMap finToNat) e.keys) [])

||| A publication's recipients: each an installation's root and one of its principals, never this installation.
export
publicationRecipients : (s : CheckedSchema) -> Decl (envOf s) KPublication -> NonEmpty (RootName, UserName)
publicationRecipients s p = (index (slotIn p) s.publications).recipients

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A type's pin across installations (Check.Schema.Publication.domainPin): a declared domain's (a range's, its
||| refinement's; a set's, its enumeration's), a built-in type's its spelling's.
export
typePin : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> Digest
typePin s (TyRefinement d) = index d.slotIx s.domainPins.refinementPins
typePin s (TyRange (RangeRefined d _ _)) = index d.slotIx s.domainPins.refinementPins
typePin s (TyEnum d) = index d.slotIx s.domainPins.enumerationPins
typePin s (TySet d) = index d.slotIx s.domainPins.enumerationPins
typePin s (TySum d) = index d.slotIx s.domainPins.sumPins
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The shape a column takes a declared domain at.
data PinShape = PinRefinement | PinRange | PinEnum | PinSet | PinSum

-- A declared domain's pin under the shape a column takes it at.
shapedPin : PinShape -> Digest -> Digest
shapedPin shape d = jsonDigest (digestDomain "grizzle.column-type.v1" Refl) (JArray [JString (case shape of
    PinRefinement => "refinement"
    PinRange => "range"
    PinEnum => "enum"
    PinSet => "set"
    PinSum => "sum"), JString (digestHex d)])

||| A type's pin across installations, its whole identity there: its shape and, for a declared domain, the domain's
||| pin (Check.Schema.Publication.domainPin: its definition, never the layer listing it), so a range over a refinement
||| and the refinement itself, or a set of an enumeration and the enumeration, are other types; a built-in type's pin is
||| its spelling's.
export
typePin : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> Digest
typePin s (TyRefinement d) = shapedPin PinRefinement (index d.slotIx s.domainPins.refinementPins)
typePin s (TyRange (RangeRefined d _ _)) = shapedPin PinRange (index d.slotIx s.domainPins.refinementPins)
typePin s (TyEnum d) = shapedPin PinEnum (index d.slotIx s.domainPins.enumerationPins)
typePin s (TySet d) = shapedPin PinSet (index d.slotIx s.domainPins.enumerationPins)
typePin s (TySum d) = shapedPin PinSum (index d.slotIx s.domainPins.sumPins)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
typePin s t = builtinPin (spellingText (spellTy (envOf s) t))

||| The digest of a publication's definition (Check.Schema.Publication.publicationDigest).
export
publicationDefinition : (s : CheckedSchema) -> Decl (envOf s) KPublication -> Digest
publicationDefinition s p = (index (slotIn p) s.publications).digest

--------------------------------------------------------------------------------
-- The admission token: the raw nodes the later check passes read, once
--------------------------------------------------------------------------------

||| The right to read the description's raw nodes and resolve its names, handed by checkSchema to the admission passes
||| checkInstallation runs (Check.Program, Check.Access); checkInstallation drops it before it builds the checked
||| installation, so no pass after the checked installation reaches a node or resolves a name. The nodes and the name
||| table live in the token, never in the catalogue.
export
record Admission (s : CheckedSchema) where
  constructor MkAdmission
  names : NameTable (envOf s)
  queryNodes : Vect s.envBase.roster.counts.nQueries (JsonPath, QueryDesc)
  updateNodes : Vect s.envBase.roster.counts.nUpdates (JsonPath, UpdateProgramDesc)
  snapshotNodes : Vect s.envBase.roster.counts.nSnapshots (JsonPath, SnapshotDesc)
  endpointNodes : Vect s.envBase.roster.counts.nEndpoints (JsonPath, EndpointDesc)
  functionNodes : Vect s.envBase.roster.counts.nFunctions (JsonPath, FnDesc)
  principalNodes : Vect s.envBase.roster.counts.nPrincipals (JsonPath, PrincipalDesc)
  policies : List (JsonPath, PolicyDesc)

||| The name table the admission passes resolve the description's names by.
export
admissionNames : Admission s -> NameTable (envOf s)
admissionNames a = a.names

export
queryNode : Admission s -> Decl (envOf s) KQuery -> (JsonPath, QueryDesc)
queryNode a q = index (slotIn q) a.queryNodes

export
updateNode : Admission s -> Decl (envOf s) KUpdate -> (JsonPath, UpdateProgramDesc)
updateNode a u = index (slotIn u) a.updateNodes

export
snapshotNode : Admission s -> Decl (envOf s) KSnapshot -> (JsonPath, SnapshotDesc)
snapshotNode a n = index (slotIn n) a.snapshotNodes

export
endpointNode : Admission s -> Decl (envOf s) KEndpoint -> (JsonPath, EndpointDesc)
endpointNode a e = index (slotIn e) a.endpointNodes

export
functionNode : Admission s -> Decl (envOf s) KFunction -> (JsonPath, FnDesc)
functionNode a f = index (slotIn f) a.functionNodes

||| A principal's node: its scope rules and opened layers are read from it, at admission alone.
export
principalNode : Admission s -> Decl (envOf s) KPrincipal -> (JsonPath, PrincipalDesc)
principalNode a p = index (slotIn p) a.principalNodes

export
policyNodes : Admission s -> List (JsonPath, PolicyDesc)
policyNodes a = a.policies

--------------------------------------------------------------------------------
-- The check, pass 1: every declaration's slot
--------------------------------------------------------------------------------

-- The namespace decides uniqueness; the kind and slot distinguish a relation from a query sharing it.
record Declared where
  constructor MkDeclared
  dKind : DeclKind
  dLayer : SchemaName
  dPath : JsonPath
  dSlot : Nat

Declarations : Type
Declarations = TotalMap (Namespace, String) Declared

lookupKind : DeclKind -> String -> Declarations -> Lookup Declared
lookupKind k n ds = case lookupMap (declNamespace k, n) ds of
  Found d => if d.dKind == k then Found d else Missing
  Missing => Missing

-- A declaration of kind `k` named `n`, qualified by the layer that declares it.
declaredNameIn : Declarations -> DeclaredNames
declaredNameIn ds k n = case lookupKind k n.text ds of
  Found d => Found (MkQualName d.dLayer n.text)
  Missing => Missing

-- The index so far, the slots each kind has taken, and the refusals in order (the first declaration is kept, so every
-- later collision cites the same layer).
record Indexing where
  constructor MkIndexing
  declared : Declarations
  taken : TotalMap DeclKind Nat
  refusals : List Refusal

declare : SchemaName -> DeclKind -> Name -> JsonPath -> Indexing -> Indexing
declare sc k n p st =
  let key = (declNamespace k, n.text)
      slot = case lookupMap k st.taken of { Found m => m; Missing => 0 }
      taken' = insertMap k (S slot) st.taken
  in case lookupMap key st.declared of
       Missing => MkIndexing (insertMap key (MkDeclared k sc p slot) st.declared) taken' st.refusals
       Found d => MkIndexing st.declared taken' (refuseAt p (DeclaredTwice k (MkQualName sc n.text) d.dLayer) :: st.refusals)

endpointName : EndpointDesc -> Name
endpointName (EndpointHttp n _ _ _) = n
endpointName (EndpointMcp n _ _ _ _ _ _) = n

-- A policy is identified by its principal, relation and rule; it has no name and no slot.
declareLayer : Indexing -> (Nat, SchemaDesc) -> Indexing
declareLayer initial (i, s) =
  let sc = MkSchemaName s.name.text
      here = layerPath i
      members : DeclKind -> String -> List a -> (a -> Name) -> Indexing -> Indexing
      members k field xs getName = go 0 xs
        where
          go : Nat -> List a -> Indexing -> Indexing
          go _ [] state = state
          go j (x :: rest) state = go (S j) rest (declare sc k (getName x) (here ++ [AtKey field, AtIndex j]) state)
  in foldl (\state, add => add state) (declare sc DeclSchema s.name here initial) $ the (List (Indexing -> Indexing))
       [ members DeclRefinement "refinements" s.refinements (.name)
       , members DeclEnumeration "enumerations" s.enumerations (.name)
       , members DeclSum "sums" s.sums (.name)
       , members DeclRelation "relations" s.relations (.name)
       , members DeclConstraint "constraints" s.constraints (.name)
       , members DeclLockGroup "lockGroups" s.lockGroups (.name)
       , members DeclFunction "functions" s.functions (.name)
       , members DeclClaims "claims" s.claims (.name)
       , members DeclQuery "queries" s.queries (.name)
       , members DeclUpdateProgram "updatePrograms" s.updatePrograms (.name)
       , members DeclPrincipal "principals" s.principals (.name)
       , members DeclLoginRole "loginRoles" s.loginRoles (.name)
       , members DeclEndpoint "endpoints" s.endpoints endpointName
       , members DeclFlow "flows" s.flows (.name)
       , members DeclPsqlLogin "psqlLogins" s.psqlLogins (.name)
       , members DeclWatch "watches" s.watches (.name)
       , members DeclPublication "publications" s.publications (.name)
       , members DeclSnapshot "snapshots" s.snapshots (.name) ]

-- A kind's declarations across layers, in slot order, each with its layer and path.
record Layered a where
  constructor MkLayered
  lLayer : SchemaName
  lPath : JsonPath
  lDesc : a

layered : String -> (SchemaDesc -> List a) -> List (Nat, SchemaDesc) -> List (Layered a)
layered field f layers =
  concatMap (\(i, s) => map (\(j, x) => MkLayered (MkSchemaName s.name.text) (layerPath i ++ [AtKey field, AtIndex j]) x)
                            (indexed (f s))) layers

--------------------------------------------------------------------------------
-- Names: the one naming rule, and every name derived from a declared one within PostgreSQL's 63 bytes
--------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
userNameAt : JsonPath -> String -> List Refusal
userNameAt p n = case userName n of
  IsUserName _ => []
  NotUserName _ (NameTooManyBytes _) => [refuseAt p (NameTooLong n)]
  NotUserName _ f => [refuseAt p (NotAUserName n f)]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
userNameAt : JsonPath -> Name -> List Refusal
userNameAt p n = case userName n.text of
  IsUserName _ => []
  NotUserName _ (NameTooManyBytes _) => [refuseAt p (NameTooLong n.text)]
  NotUserName _ f => [refuseAt p (NotAUserName n.text f)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

asUser : String -> Lookup UserName
asUser n = case userName n of { IsUserName u => Found u; NotUserName _ _ => Missing }

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
nameRuleAt : JsonPath -> String -> List Refusal
nameRuleAt p n = case nameRule n of
  FollowsNameRule => []
  BreaksNameRule f => [refuseAt p (NotAUserName n f)]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nameRuleAt : JsonPath -> Name -> List Refusal
nameRuleAt p n = case nameRule n.text of
  FollowsNameRule => []
  BreaksNameRule f => [refuseAt p (NotAUserName n.text f)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

derivedAt : (0 _ : Holds AxNameDataLen) -> JsonPath -> String -> List Obj -> List Refusal
derivedAt _ p n = concatMap (\o => let t = identText (spell o) in
                  if utf8Length t > cast pgMaxIdentifierBytes then [refuseAt p (DerivedNameTooLong n t)] else [])

-- The declarations of one layer that each print a PostgreSQL type of their name in the layer's schema (a relation's
-- row type, a refinement's or an enumeration's domain, a sum's type), in that order: two of different kinds under one
-- name would print one type for both, so the later is refused as TypeNameShared, naming the first's kind (one kind twice is
-- DeclaredTwice's).
typeNameCollisions : Name -> List (DeclKind, Name, JsonPath) -> List Refusal
typeNameCollisions layer = go []
  where
    go : List (DeclKind, Name) -> List (DeclKind, Name, JsonPath) -> List Refusal
    go _ [] = []
    go seen ((k, n, p) :: rest) = case findFirst (\(k', n') => andB (n' == n) (not (k' == k))) seen of
      Found (k', _) => refuseAt p (TypeNameShared (MkQualName (MkSchemaName layer.text) n.text) k' k) :: go seen rest
      Missing => go ((k, n) :: seen) rest

nameRefusals : (0 ax : Holds AxNameDataLen) -> Lookup RootName -> List (Nat, SchemaDesc) -> List Refusal
nameRefusals ax root layers =
  (case root of
     Found r => derivedAt ax [AtKey "root"] r.userNameText [InternalsSchema r, MaintainerRole r, PolicyReaderRole r, InternalsRole r,
                                                      ReaderOwnerRole r, ReaderSchema r, PublisherRole r, ImportRole r,
                                                      PublishedSchema r, ImportsSchema r]
     Missing => [])
  ++ concatMap (\(i, s) => layerNames root i s) layers
  where
    attributeNames : JsonPath -> Lookup UserName -> List (Nat, Name) -> List Refusal
    attributeNames at t as = concatMap (\(j, a) =>
      let p = at ++ [AtIndex j] in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      userNameAt p a.text
=======
      userNameAt p a
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      userNameAt p a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      userNameAt p a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ++ (case (t, asUser a.text) of
            (Found tu, Found au) => derivedAt ax p a.text [TableConstraint tu (NotNullOf au)]
            _ => [])) as

    layerNames : Lookup UserName -> Nat -> SchemaDesc -> List Refusal
    layerNames root i s =
      let lp = layerPath i
          at : String -> Nat -> JsonPath
          at member j = lp ++ [AtKey member, AtIndex j]
          held : String -> List (Nat, Name) -> List Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          held member xs = concatMap (\(j, n) => userNameAt (at member j) n.text) xs
          spelledByContent : String -> List (Nat, Name) -> List Refusal
          spelledByContent member xs = concatMap (\(j, n) => nameRuleAt (at member j) n.text) xs
      in userNameAt lp s.name.text
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          held member xs = concatMap (\(j, n) => userNameAt (at member j) n) xs
          spelledByContent : String -> List (Nat, Name) -> List Refusal
          spelledByContent member xs = concatMap (\(j, n) => nameRuleAt (at member j) n) xs
      in userNameAt lp s.name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         ++ typeNameCollisions s.name
              (map (\(j, x) => (DeclRelation, x.name, at "relations" j)) (indexed s.relations)
               ++ map (\(j, x) => (DeclRefinement, x.name, at "refinements" j)) (indexed s.refinements)
               ++ map (\(j, x) => (DeclEnumeration, x.name, at "enumerations" j)) (indexed s.enumerations)
               ++ map (\(j, x) => (DeclSum, x.name, at "sums" j)) (indexed s.sums))
         ++ held "refinements" (map (\(j, x) => (j, x.name)) (indexed s.refinements))
         ++ held "enumerations" (map (\(j, x) => (j, x.name)) (indexed s.enumerations))
         ++ held "sums" (map (\(j, x) => (j, x.name)) (indexed s.sums))
         ++ concatMap (\(j, r) =>
              let p = at "relations" j
                  t = asUser r.name.text
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              in userNameAt p r.name.text
=======
              in userNameAt p r.name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              in userNameAt p r.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              in userNameAt p r.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 ++ (case t of { Found tu => derivedAt ax p r.name.text [Derived PrimaryKeyName (OnUser tu [])]; Missing => [] })
                 ++ (case r.definition of
                       DefinitionBase _ _ attrs =>
                         attributeNames (p ++ [AtKey "definition", AtKey "attributes"]) t (indexed (map (\a => a.name) (neToList attrs)))
                       DefinitionDerived _ hd _ _ =>
                         attributeNames (p ++ [AtKey "definition", AtKey "heading"]) t (indexed (map (\a => a.name) (neToList hd)))
                       DefinitionImported _ src hd =>
                         attributeNames (p ++ [AtKey "definition", AtKey "heading"]) t (indexed (map (\a => a.name) (neToList hd)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "installation"]) src.installation.text
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publicationSchema"]) src.publicationSchema.text
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publication"]) src.publication.text))
=======
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "installation"]) src.installation
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publicationSchema"]) src.publicationSchema
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publication"]) src.publication))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "installation"]) src.installation
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publicationSchema"]) src.publicationSchema
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publication"]) src.publication))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "installation"]) src.installation
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publicationSchema"]) src.publicationSchema
                         ++ userNameAt (p ++ [AtKey "definition", AtKey "source", AtKey "publication"]) src.publication))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              (indexed s.relations)
         ++ concatMap (\(j, c) =>
              let p = at "constraints" j
                  k = asUser c.name.text
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              in userNameAt p c.name.text
=======
              in userNameAt p c.name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              in userNameAt p c.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              in userNameAt p c.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 ++ (case (c.rule, k) of
                       (RuleKey side, Found ku) => case asUser side.relation.text of
                         Found tu => derivedAt ax p c.name.text [Derived UniqueName (OnUser tu [ku])]
                         Missing => []
                       _ => []))
              (indexed s.constraints)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         ++ concatMap (\(j, g) => userNameAt (at "lockGroups" j) g.name.text
              ++ concatMap (\(k, a) => userNameAt (at "lockGroups" j ++ [AtKey "key", AtIndex k]) a.name.text) (neIndexed g.key))
              (indexed s.lockGroups)
         ++ held "functions" (map (\(j, x) => (j, x.name)) (indexed s.functions))
         ++ concatMap (\(j, c) => userNameAt (at "claims" j) c.name.text
              ++ concatMap (\(k, a) => let fp = at "claims" j ++ [AtKey "attributes", AtIndex k] in
                   userNameAt fp a.name.text
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         ++ concatMap (\(j, g) => userNameAt (at "lockGroups" j) g.name
              ++ concatMap (\(k, a) => userNameAt (at "lockGroups" j ++ [AtKey "key", AtIndex k]) a.name) (neIndexed g.key))
              (indexed s.lockGroups)
         ++ held "functions" (map (\(j, x) => (j, x.name)) (indexed s.functions))
         ++ concatMap (\(j, c) => userNameAt (at "claims" j) c.name
              ++ concatMap (\(k, a) => let fp = at "claims" j ++ [AtKey "attributes", AtIndex k] in
                   userNameAt fp a.name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   ++ (case (asUser c.name.text, asUser a.name.text) of
                         (Found cu, Found fu) => derivedAt ax fp a.name.text [ClaimAccessor ReaderClaims cu fu, ClaimAccessor WriterClaims cu fu, ClaimDomain cu fu]
                         _ => []))
                   (neIndexed c.attributes))
              (indexed s.claims)
         ++ concatMap (\(j, x) => let p = at "principals" j in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              userNameAt p x.name.text
=======
              userNameAt p x.name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              userNameAt p x.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              userNameAt p x.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt ax p x.name.text [ReadRole r u, WriterRole r u]
                    _ => []))
              (indexed s.principals)
         ++ concatMap (\(j, x) => let p = at "loginRoles" j in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              userNameAt p x.name.text
=======
              userNameAt p x.name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              userNameAt p x.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              userNameAt p x.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt ax p x.name.text [LoginRole r u]
                    _ => []))
              (indexed s.loginRoles)
         ++ concatMap (\(j, x) => let p = at "psqlLogins" j in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              userNameAt p x.name.text
=======
              userNameAt p x.name
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              userNameAt p x.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              userNameAt p x.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              ++ (case (root, asUser x.name.text) of
                    (Found r, Found u) => derivedAt ax p x.name.text [PsqlLoginRole r u]
                    _ => []))
              (indexed s.psqlLogins)
         ++ concatMap (\(j, x) => let p = at "publications" j in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              userNameAt p x.name.text
              ++ concatMap (\(k, rc) => let rp = p ++ [AtKey "recipients", AtIndex k] in
                   userNameAt (rp ++ [AtKey "installation"]) rc.installation.text
                   ++ userNameAt (rp ++ [AtKey "principal"]) rc.principal.text)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              userNameAt p x.name
              ++ concatMap (\(k, rc) => let rp = p ++ [AtKey "recipients", AtIndex k] in
                   userNameAt (rp ++ [AtKey "installation"]) rc.installation
                   ++ userNameAt (rp ++ [AtKey "principal"]) rc.principal)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   (neIndexed x.recipients))
              (indexed s.publications)
         ++ spelledByContent "queries" (map (\(j, x) => (j, x.name)) (indexed s.queries))
         ++ spelledByContent "updatePrograms" (map (\(j, x) => (j, x.name)) (indexed s.updatePrograms))

--------------------------------------------------------------------------------
-- Types: references resolved, patterns checked once
--------------------------------------------------------------------------------

-- The declarations a type resolves against.
record TypeNames (0 r : Roster) where
  constructor MkTypeNames
  declared : Declarations
  refinements : List RefinementDesc
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| Each sum's declaration as described: what a key's cell is sized over (KeySize's sumDatum).
  sumDescs : List SumTypeDesc
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| Each sum's declaration as described: what a key's cell is sized over (KeySize's sumDatum).
  sumDescs : List SumTypeDesc
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| Each sum's declaration as described: what a key's cell is sized over (KeySize's sumDatum).
  sumDescs : List SumTypeDesc
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  enumerations : List (Layered EnumerationDesc)
  ||| The roster's speller (each slot's name, each enumeration's order).
  spell : RosterSpell r
  ||| A declaration's slot by its kind and its number in the check's index, bounded by the roster.
  slotAt : (k : SlotKind) -> Nat -> Outcome (Slot r k)
  ||| A range over a refinement, where the roster records it as ranging over the base.
  refinedRange : Slot r KRefinement -> RangeBase -> Lookup (RangeTy r)
  ||| A refinement's range as the roster records it.
  refinementRange : Slot r KRefinement -> RefinementRange

  ||| The entry's assumption that the installation runs PostgreSQL 19.0, whence every axiom a type relies on.
  0 assumed : Pg19Assumed

-- The type names of a roster and its names.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
typeNamesFor : (ro : Roster) -> KindTables ro.counts Named -> Declarations -> List RefinementDesc -> List (Layered EnumerationDesc)
            -> (0 _ : Pg19Assumed) -> TypeNames ro
typeNamesFor ro names ds refs enums pg =
  MkTypeNames ds refs enums (spellerOf (MkRosterNames ro names)) (\k, i => mapOutcome MkSlot (finOf (countOf ro.counts k) i))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
typeNamesFor : (ro : Roster) -> KindTables ro.counts Named -> Declarations -> List RefinementDesc -> List SumTypeDesc
            -> List (Layered EnumerationDesc) -> (0 _ : Pg19Assumed) -> TypeNames ro
typeNamesFor ro names ds refs sums enums pg =
  MkTypeNames ds refs sums enums (spellerOf (MkRosterNames ro names)) (\k, i => mapOutcome MkSlot (finOf (countOf ro.counts k) i))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (rangeRefined ro) (refinementRangeOf ro) pg



<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- What a key over the declared types is sized over (KeySize): the refinements and the sums.
keyTypesOf : TypeNames r -> KeyTypes
keyTypesOf sc = MkKeyTypes sc.refinements sc.sumDescs

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
kindTy : ScalarKind -> (ScalarTy r)
kindTy ScalarBool = TyBool
kindTy ScalarInt2 = TyInt2
kindTy ScalarInt4 = TyInt4
kindTy ScalarInt8 = TyInt8
kindTy ScalarNatural = TyNatural
kindTy ScalarFloat4 = TyFloat4
kindTy ScalarFloat8 = TyFloat8
kindTy ScalarMoney = TyMoney
kindTy ScalarDate = TyDate
kindTy ScalarTimestamp = TyTimestamp
kindTy ScalarUuid = TyUuid
kindTy ScalarSha256 = TySha256
kindTy ScalarInet = TyInet
kindTy ScalarCidr = TyCidr

-- A text's or byte string's bound, a refinement type by its base's description: its stated bound (one beside fields
-- at its room, KeySize.statedBound), or the bound a text's patterns prove.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
boundOfDesc : List RefinementDesc -> TypeDesc -> ByteBound
=======
boundOfDesc : KeyTypes -> TypeDesc -> ByteBound
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
boundOfDesc : KeyTypes -> TypeDesc -> ByteBound
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
boundOfDesc : KeyTypes -> TypeDesc -> ByteBound
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
boundOfDesc _ (TypeText pats BytesUnbounded) = case patternsBound pats of
  PatternsAtMost m => AtMostBytes m
  _ => NoByteBound
boundOfDesc rs (TypeText _ b) = statedBound rs b
boundOfDesc rs (TypeBytea b _) = statedBound rs b
boundOfDesc _ _ = NoByteBound

-- A byte bound beside fields that sizes no text, refused at its node: the unsized field at its index, or the bound.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
besideRefused : List RefinementDesc -> JsonPath -> ByteBoundDesc -> Outcome ()
=======
besideRefused : KeyTypes -> JsonPath -> ByteBoundDesc -> Outcome ()
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
besideRefused : KeyTypes -> JsonPath -> ByteBoundDesc -> Outcome ()
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
besideRefused : KeyTypes -> JsonPath -> ByteBoundDesc -> Outcome ()
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
besideRefused rs p (BytesBeside fs) = case besideRoom rs fs of
  Right _ => Done ()
  Left f@(BesideFieldUnsized j) => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "bytes", AtKey "fields", AtIndex j]) (TextBesideRefused f)) [])
  Left f => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "bytes"]) (TextBesideRefused f)) [])
besideRefused _ _ _ = Done ()

-- A text's patterns, each checked once (parsed, fitted to a write's compile limits, printed), refused at its node.
checkedPatterns : (0 ax : Holds AxAreCompileLimits) -> JsonPath -> List PatternDesc -> Outcome (List CheckedPattern)
checkedPatterns ax p pats = outcomes (map one (indexed pats))
  where
    one : (Nat, PatternDesc) -> Outcome CheckedPattern
    one (j, pat) =
      let at = p ++ [AtKey "patterns", AtIndex j] in
      case checkPattern ax pat of
        PatternAdmitted c => Done c
        PatternMalformed f => Refused (MkNonEmpty (refuseAt at (PatternRefused pat.source f)) [])
        PatternTooDeep d past => Refused (MkNonEmpty (refuseAt at (PatternTooCostly pat.source (PastStackFloor d past))) [])
        PatternTooCostly n past => Refused (MkNonEmpty (refuseAt at (PatternTooCostly pat.source (PastCompileBudget n past))) [])

-- A declared type by its reference, refused at `p` when no declaration of the kind has the name.
known : TypeNames r -> JsonPath -> DeclKind -> Name -> Outcome Declared
known sc p k n = case lookupKind k n.text sc.declared of
  Found d => Done d
  Missing => Refused (MkNonEmpty (refuseAt p (UnknownDeclaration k n.text NoNearest)) [])
-- A fixed numeric typmod, refused at its node where PostgreSQL's bounds fail (the description's integers, never cast
-- first: a value past Bits32 would wrap into range).
export
fixedAt : (0 _ : Holds AxTypeLimits) -> JsonPath -> Integer -> Integer -> Outcome NumericPrecision
fixedAt _ p pr sc =
  let refused = Refused (MkNonEmpty (refuseAt p (NumericTypmodOutOfRange pr sc)) []) in
  if andB (andB (1 <= pr) (pr <= cast pgNumericMaxPrecision)) (andB (cast pgNumericMinScale <= sc) (sc <= cast pgNumericMaxScale))
    then (case numericFixed (fromInteger pr) (fromInteger sc) of { Found np => Done np; Missing => refused })
    else refused

-- A vector type, refused at its node where pgvector's bound fails.
export
vectorAt : (0 _ : Holds AxTypeLimits) -> JsonPath -> Integer -> Outcome (ScalarTy r)
vectorAt _ p d =
  let refused = Refused (MkNonEmpty (refuseAt p (VectorDimensionsOutOfRange d)) []) in
  if andB (1 <= d) (d <= cast pgVectorMaxDimensions)
    then (case vectorOf (fromInteger d) of { Found v => Done v; Missing => refused })
    else refused


-- A described type PostgreSQL ranges natively (a refinement's base, read off its description).
descRangeBase : TypeDesc -> RangeBaseOf
descRangeBase (TypeScalar ScalarInt4) = IsRangeBase RangeInt4
descRangeBase (TypeScalar ScalarInt8) = IsRangeBase RangeInt8
descRangeBase (TypeScalar ScalarDate) = IsRangeBase RangeDate
descRangeBase (TypeScalar ScalarTimestamp) = IsRangeBase RangeTimestamp
descRangeBase (TypeNumeric PrecisionAny) = IsRangeBase RangeNumeric
descRangeBase _ = NotRangeBase

typeOf : TypeNames r -> JsonPath -> TypeDesc -> Outcome (Typed r)
typeOf _ _ (TypeScalar k) = Done (plainTyped (kindTy k))
typeOf _ _ (TypeNumeric PrecisionAny) = Done (plainTyped (TyNumeric NumericAny))
typeOf _ _ (TypeNumeric PrecisionIntegral) = Done (plainTyped (TyNumeric NumericIntegral))
typeOf tn p (TypeNumeric (PrecisionFixed pr sc)) =
  mapOutcome (plainTyped . TyNumeric) (fixedAt (axiomHolds tn.assumed AxTypeLimits) p pr.value sc.value)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
typeOf sc p t@(TypeText pats bytes) = andThen (besideRefused sc.refinements p bytes) (\() =>
  mapOutcome (\cs => let b = boundOfDesc sc.refinements t in MkTyped TyText b (TextFacts (MkCheckedText cs b (decideNfc (axiomHolds sc.assumed AxIsNormalizedUAX15) (map patternRegex cs))))) (checkedPatterns (axiomHolds sc.assumed AxAreCompileLimits) p pats))
=======
typeOf sc p t@(TypeText pats bytes) = andThen (besideRefused (keyTypesOf sc) p bytes) (\() =>
  mapOutcome (\cs => let b = boundOfDesc (keyTypesOf sc) t in MkTyped TyText b (TextFacts (MkCheckedText cs b (decideNfc (axiomHolds sc.assumed AxIsNormalizedUAX15) (map patternRegex cs))))) (checkedPatterns (axiomHolds sc.assumed AxAreCompileLimits) p pats))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
typeOf sc p t@(TypeText pats bytes) = andThen (besideRefused (keyTypesOf sc) p bytes) (\() =>
  mapOutcome (\cs => let b = boundOfDesc (keyTypesOf sc) t in MkTyped TyText b (TextFacts (MkCheckedText cs b (decideNfc (axiomHolds sc.assumed AxIsNormalizedUAX15) (map patternRegex cs))))) (checkedPatterns (axiomHolds sc.assumed AxAreCompileLimits) p pats))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
typeOf sc p t@(TypeText pats bytes) = andThen (besideRefused (keyTypesOf sc) p bytes) (\() =>
  mapOutcome (\cs => let b = boundOfDesc (keyTypesOf sc) t in MkTyped TyText b (TextFacts (MkCheckedText cs b (decideNfc (axiomHolds sc.assumed AxIsNormalizedUAX15) (map patternRegex cs))))) (checkedPatterns (axiomHolds sc.assumed AxAreCompileLimits) p pats))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
typeOf sc p (TypeRange e) =
  andThen (rangeOver e) (\_ => andThen (typeOf sc (p ++ [AtKey "endpoint"]) e) (\x =>
    mapOutcome (plainTyped . TyRange) (rangeOverOf x.ty)))
  where
    -- A range's endpoint: a type PostgreSQL ranges, or a refinement over one (its base carried); else refused at it.
    rangeOverOf : ScalarTy r -> Outcome (RangeTy r)
    rangeOverOf t@(TyRefinement q) = case sc.refinementRange q of
      RangesOver rb => case sc.refinedRange q rb of
        Found o => Done o
        Missing => ice (Missed (LookupDecl (MkDeclPath DeclRefinement (sc.spell.slotName q))))
      NotRangeable => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "endpoint"]) (RangeEndpointUnranged (spellIn sc.spell t))) [])
    rangeOverOf t = case rangeBaseOfTy t of
      IsRangeBase rb => Done (RangeBuiltin rb)
      NotRangeBase => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "endpoint"]) (RangeEndpointUnranged (spellIn sc.spell t))) [])

    -- A range over a refinement is admitted only where its predicate is an interval of its value.
    rangeOver : TypeDesc -> Outcome ()
    rangeOver (TypeRefinement n) = case (lookupKind DeclRefinement n.text sc.declared, refinementNamed n.text sc.refinements) of
      (Found d, Found r) => case r.check of
        CheckPredicate pr => case intervalOf pr of
          NotInterval => Refused (MkNonEmpty (refuseAt p (RangeOverNonInterval (MkQualName d.dLayer n.text))) [])
          IsInterval _ => Done ()
        CheckNone => Done ()
      _ => Done ()
    rangeOver _ = Done ()
typeOf tn p (TypeVector d) = mapOutcome plainTyped (vectorAt (axiomHolds tn.assumed AxTypeLimits) p d.value)
typeOf _ p (TypeBytea (BytesBeside _) _) = Refused (MkNonEmpty (refuseAt (p ++ [AtKey "bytes"]) (TextBesideRefused BesideOverBytea)) [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
typeOf sc _ t@(TypeBytea _ c) = let b = boundOfDesc sc.refinements t in Done (MkTyped TyBytea b (ByteaFacts (MkCheckedBytea b c)))
typeOf _ _ (TypeSearch c) = Done (plainTyped (TySearch c))
typeOf sc p (TypeRefinement n) =
  andThen (known sc p DeclRefinement n) (\d => mapOutcome (\q => MkTyped (TyRefinement q)
                            (case refinementNamed n.text sc.refinements of { Found rd => boundOfDesc sc.refinements rd.base; Missing => NoByteBound })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
typeOf sc _ t@(TypeBytea _ c) = let b = boundOfDesc (keyTypesOf sc) t in Done (MkTyped TyBytea b (ByteaFacts (MkCheckedBytea b c)))
typeOf _ _ (TypeSearch c) = Done (plainTyped (TySearch c))
typeOf sc p (TypeRefinement n) =
  andThen (known sc p DeclRefinement n) (\d => mapOutcome (\q => MkTyped (TyRefinement q)
                            (case refinementNamed n.text sc.refinements of { Found rd => boundOfDesc (keyTypesOf sc) rd.base; Missing => NoByteBound })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                            NoFacts) (sc.slotAt KRefinement d.dSlot))
typeOf sc p (TypeSum n) = andThen (known sc p DeclSum n) (\d => mapOutcome (plainTyped . TySum) (sc.slotAt KSum d.dSlot))
typeOf sc p (TypeEnum n only) =
  andThen (known sc p DeclEnumeration n) (\d => mapOutcome (\q => MkTyped (TyEnum q) NoByteBound (handles only)) (sc.slotAt KEnum d.dSlot))
  where
    handles : EnumSubsetDesc -> TypeFacts
    handles SubsetEvery = NoFacts
    handles (SubsetSome vs) = SomeHandles (neMap (.text) vs)
typeOf _ p (TypePattern _) = Refused (MkNonEmpty (refuseAt p PatternOutsideParameter) [])
typeOf _ p TypeInferred = Refused (MkNonEmpty (refuseAt p (NotImplemented InferredTypeOutsideHead)) [])
typeOf sc p (TypeSet n) = andThen (known sc p DeclEnumeration n) (\d => mapOutcome (plainTyped . TySet) (sc.slotAt KEnum d.dSlot))

--------------------------------------------------------------------------------
-- Equality as identity, types compared (a refinement type by its base)
--------------------------------------------------------------------------------

-- A scalar whose `=` is value identity: not a float, whose `=` holds -0 equal to 0 and so loses a value grizzle keeps.
public export
scalarIdentity : ScalarKind -> Bool
scalarIdentity ScalarFloat4 = False
scalarIdentity ScalarFloat8 = False
scalarIdentity _ = True

-- Whether a type's `=` is its btree equality and value identity, a refinement type by its base.
public export
baseIdentity : TypeDesc -> Bool
baseIdentity (TypeScalar k) = scalarIdentity k
baseIdentity (TypeNumeric _) = True
baseIdentity (TypeText _ _) = True
baseIdentity (TypeEnum _ _) = True
baseIdentity (TypeRefinement _) = False
baseIdentity (TypeRange _) = False
baseIdentity (TypeVector _) = False
baseIdentity (TypeBytea _ _) = True
baseIdentity (TypeSearch _) = False
baseIdentity (TypeSum _) = False
baseIdentity (TypeSet _) = False
baseIdentity (TypePattern _) = False
baseIdentity TypeInferred = False

||| Whether a type's `=` is value identity, a refinement type by its base's.
public export
equalityIsIdentity : List RefinementDesc -> TypeDesc -> Bool
equalityIsIdentity rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => baseIdentity r.base
  Missing => False
equalityIsIdentity _ t = baseIdentity t

mutual
  typeEq : TypeDesc -> TypeDesc -> Bool
  typeEq (TypeScalar a) (TypeScalar b) = a == b
  typeEq (TypeNumeric PrecisionAny) (TypeNumeric PrecisionAny) = True
  typeEq (TypeNumeric PrecisionIntegral) (TypeNumeric PrecisionIntegral) = True
  typeEq (TypeNumeric (PrecisionFixed p s)) (TypeNumeric (PrecisionFixed q t)) = andB (p == q) (s == t)
  typeEq (TypeText ps a) (TypeText qs b) = andB (patternsEq ps qs) (boundEq a b)
  typeEq (TypeRange a) (TypeRange b) = typeEq a b
  typeEq (TypeVector a) (TypeVector b) = a == b
  typeEq (TypeBytea a ContentOpaque) (TypeBytea b ContentOpaque) = boundEq a b
  typeEq (TypeBytea a ContentUtf8) (TypeBytea b ContentUtf8) = boundEq a b
  typeEq (TypeSearch a) (TypeSearch b) = a == b
  typeEq (TypeRefinement a) (TypeRefinement b) = a == b
  typeEq (TypeSum a) (TypeSum b) = a == b
  typeEq (TypeSet a) (TypeSet b) = a == b
  typeEq (TypeEnum a SubsetEvery) (TypeEnum b SubsetEvery) = a == b
  typeEq (TypeEnum a (SubsetSome xs)) (TypeEnum b (SubsetSome ys)) =
    andB (a == b) (map (.text) (neToList xs) == map (.text) (neToList ys))
  typeEq _ _ = False

  patternsEq : List PatternDesc -> List PatternDesc -> Bool
  patternsEq [] [] = True
  patternsEq (x :: xs) (y :: ys) =
    andB (x.source == y.source) (andB (patternFlagTexts x.flags == patternFlagTexts y.flags) (patternsEq xs ys))
  patternsEq _ _ = False

  boundEq : ByteBoundDesc -> ByteBoundDesc -> Bool
  boundEq BytesUnbounded BytesUnbounded = True
  boundEq (BytesAtMost a) (BytesAtMost b) = a == b
  boundEq (BytesBeside (MkNonEmpty a as)) (BytesBeside (MkNonEmpty b bs)) = andB (typeEq a b) (typesEq as bs)
  boundEq _ _ = False

  typesEq : List TypeDesc -> List TypeDesc -> Bool
  typesEq [] [] = True
  typesEq (x :: xs) (y :: ys) = andB (typeEq x y) (typesEq xs ys)
  typesEq _ _ = False

-- A refinement type's base, any other type itself.
unrefined : List RefinementDesc -> TypeDesc -> TypeDesc
unrefined rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => case r.check of
    CheckNone => r.base
    CheckPredicate _ => TypeRefinement n
  Missing => TypeRefinement n
unrefined _ t = t

-- A text's patterns as IR with a superset of its byte bound (n bytes are at most n code points), or Missing when a
-- pattern is refused. No pattern and no bound: the search language of every text, Eps's.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
leftLanguage : List RefinementDesc -> List PatternDesc -> ByteBoundDesc -> Lookup (List Regex)
=======
leftLanguage : KeyTypes -> List PatternDesc -> ByteBoundDesc -> Lookup (List Regex)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
leftLanguage : KeyTypes -> List PatternDesc -> ByteBoundDesc -> Lookup (List Regex)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
leftLanguage : KeyTypes -> List PatternDesc -> ByteBoundDesc -> Lookup (List Regex)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leftLanguage rs pats bound = case parsedPatterns pats of
  Missing => Missing
  Found ps =>
    let byteBound = case boundOfDesc rs (TypeText pats bound) of
          AtMostBytes m => [seqOf [Bol, repeatOf (Chars textUniverse) 0 (UpTo (Grizzle.Regex.Ir.countOf m)), Eol]]
          NoByteBound => []
    in Found (case ps ++ byteBound of { [] => [Eps]; xs => xs })

||| Whether every value of the first type is a value of the second: equal types; an enumeration's subset inside its
||| superset; a text whose language (its patterns and byte bound) lies inside the other's.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
typeWithin : List RefinementDesc -> TypeDesc -> TypeDesc -> Bool
typeWithin rs f t =
  if typeEq f t then True
  else case (unrefined rs f, unrefined rs t) of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
typeWithin : KeyTypes -> TypeDesc -> TypeDesc -> Bool
typeWithin rs f t =
  if typeEq f t then True
  else case (unrefined rs.refinements f, unrefined rs.refinements t) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (TypeEnum a sa, TypeEnum b sb) => andB (a.text == b.text) (subsetWithin sa sb)
    -- a natural is an int8 of at least 0
    (TypeScalar ScalarNatural, TypeScalar ScalarInt8) => True
    (TypeText fps fb, TypeText tps tb) => case leftLanguage rs fps fb of
      Missing => False
      Found ls => andB (boundWithin fps fb tb) (all (\q => case parseRegex q.flags q.source of
                                                       ParsedRegex r => case intersectionWithin ls r of { Included => True; _ => False }
                                                       RefusedPattern _ => False) tps)
    (f', t') => typeEq f' t'
  where
    subsetWithin : EnumSubsetDesc -> EnumSubsetDesc -> Bool
    subsetWithin _ SubsetEvery = True
    subsetWithin (SubsetSome xs) (SubsetSome ys) = all (\x => elem x.text (map (.text) (neToList ys))) (neToList xs)
    subsetWithin SubsetEvery (SubsetSome _) = False

    -- The first text's bound within the second's stated one (a bound beside fields at its room).
    boundWithin : List PatternDesc -> ByteBoundDesc -> ByteBoundDesc -> Bool
    boundWithin _ _ BytesUnbounded = True
    boundWithin pats fb tb = case (boundOfDesc rs (TypeText pats fb), statedBound rs tb) of
      (AtMostBytes k, AtMostBytes m) => k <= m
      (_, NoByteBound) => False
      (NoByteBound, AtMostBytes _) => False

-- Attributes each named by its author, the proof erased.
record AuthoredAttrs (0 r : Roster) where
  constructor MkAuthoredAttrs
  attrs : List (Attribute r)
  0 authored : AllAuthored attrs

-- A heading each of whose attributes its author named, the proof erased.
record AuthoredHeading (0 r : Roster) where
  constructor MkAuthoredHeading
  heading : (Heading r)
  0 authored : AllAuthored (attributes heading)

-- Attributes of names the checker refuses unless each is an author's name (Missing where one is not).
attributesNamed : List (String, ScalarTy r) -> Lookup (AuthoredAttrs r)
attributesNamed [] = Found (MkAuthoredAttrs [] EachNone)
attributesNamed ((n, t) :: rest) = case (userName n, attributesNamed rest) of
  (IsUserName u, Found (MkAuthoredAttrs as p)) => Found (MkAuthoredAttrs (MkAttribute (Authored u) t :: as) (EachThen IsAuthoredAttr p))
  _ => Missing

-- Attributes with their scalar types, in order; Missing where one's type does not resolve (refused at its node).
typedAttrsWith : (TypeDesc -> Outcome (ScalarTy r)) -> List AttributeDesc -> Lookup (List (String, (ScalarTy r)))
typedAttrsWith _ [] = Found []
typedAttrsWith sc (a :: as) = case (sc a.type, typedAttrsWith sc as) of
  (Done t, Found ts) => Found ((a.name.text, t) :: ts)
  _ => Missing

-- A sum's arms in their order, each tag with its typed fields: the one decision both the typer's resolver and the
-- catalogue's sum table read.
sumArmsWith : (TypeDesc -> Outcome (ScalarTy r)) -> SumTypeDesc -> Lookup (NonEmpty (String, List (String, (ScalarTy r))))
sumArmsWith sc d = case d.arms of
  MkNonEmpty a0 as0 => case (arm a0, arms as0) of
    (Found a, Found as) => Found (MkNonEmpty a as)
    _ => Missing
  where
    arm : SumArmDesc -> Lookup (String, List (String, (ScalarTy r)))
    arm x = mapLookup (\fs => (x.tag.text, fs)) (typedAttrsWith sc x.attributes)
    arms : List SumArmDesc -> Lookup (List (String, List (String, (ScalarTy r))))
    arms [] = Found []
    arms (x :: xs) = case (arm x, arms xs) of
      (Found a, Found as) => Found (a :: as)
      _ => Missing

-- The sums an arm's fields of a sum declaration are, by name.
sumsHeld : SumTypeDesc -> List String
sumsHeld d = concatMap (\a => concatMap (\f => case f.type of { TypeSum n => [n.text]; _ => [] }) a.attributes) (neToList d.arms)

-- Each sum that holds, through its arms' fields and the sums they are, a value of itself, refused at its node with
-- the sums the chain passes through: such a sum has no finite value, and no cell composite can be created over it.
-- The search is bounded by the number of sums: a chain longer than that revisits one.
sumCycles : List (Layered SumTypeDesc) -> List Refusal
sumCycles sums = concatMap cycleOf sums
  where
    held : String -> List String
    held n = case findFirst (\x => x.lDesc.name.text == n) sums of
      Found x => sumsHeld x.lDesc
      Missing => []
    -- A chain's sum by its name (every name on a chain is a declared sum: `held` reaches only those).
    qualOf : String -> List QualName
    qualOf n = case findFirst (\x => x.lDesc.name.text == n) sums of
      Found x => [MkQualName x.lLayer n]
      Missing => []
    -- A chain from one of `from` back to `target`, the sums before it in order, within `fuel` steps.
    reach : Nat -> String -> List String -> List String -> Lookup (List String)
    reach Z _ _ _ = Missing
    reach (S k) target seen [] = Missing
    reach (S k) target seen (n :: rest) =
      if n == target then Found []
        else if elem n seen then reach (S k) target seen rest
        else case reach k target (n :: seen) (held n) of
          Found path => Found (n :: path)
          Missing => reach (S k) target (n :: seen) rest
    cycleOf : Layered SumTypeDesc -> List Refusal
    cycleOf x = let n = x.lDesc.name.text in case reach (S (length sums)) n [] (sumsHeld x.lDesc) of
      Found path => [refuseAt x.lPath (SumNestsItself (MkQualName x.lLayer n) (concatMap qualOf path))]
      Missing => []

-- A sum's tags: the enumeration a sum names, its layer and its values in order.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
tagsEnumOf : TypeNames r -> Name -> Lookup (QualName, List Name, OrderState)
=======
tagsEnumOf : TypeNames r -> Name -> Lookup (QualName, NonEmpty Name, OrderState)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
tagsEnumOf sc n = case lookupKind DeclEnumeration n.text sc.declared of
  Found d => case indexList d.dSlot sc.enumerations of
    Found e => Found (case e.lDesc.values of
      ValuesOrdered vs => (MkQualName d.dLayer n.text, vs, Ordered)
      ValuesUnordered vs => (MkQualName d.dLayer n.text, vs, Unordered))
    Missing => Missing
  Missing => Missing

-- A sum declaration decided: its tags enumeration, and its arms in that enumeration's order, each its tag and its
-- fields, each field's type resolved at its node. Refused at the sum's `tags`: a name that is no enumeration, a value
-- of it no arm is tagged by (SumTagWithoutArm); at the arm: a tag that is no value of it (SumArmNotATag), a tag given
-- twice (SumArmRepeated), a field named `tag`, the name the value's arm is read by on the wire (SumFieldNamedTag). An
-- arm's own check is typed over one row of its fields, each term at its node, reading that row alone (else
-- ArmCheckNotRowLocal).
sumEntryOf : TypeNames r -> TypeResolver r -> Layered SumTypeDesc -> Outcome (SumFact r)
sumEntryOf sc res x =
  andThen (known sc (x.lPath ++ [AtKey "tags"]) DeclEnumeration x.lDesc.tags) (\td => andThen (sc.slotAt KEnum td.dSlot) (\ts => case tagsEnumOf sc x.lDesc.tags of
    Found (tq, labels, _) => decided ts tq labels
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclEnumeration (MkQualName x.lLayer x.lDesc.tags.text))))))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
    decided : Slot r KEnum -> QualName -> List Name -> Outcome (SumFact r)
=======
    decided : Slot r KEnum -> QualName -> NonEmpty Name -> Outcome (SumFact r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    decided ts tq labels =
      let q = MkQualName x.lLayer x.lDesc.name.text
          arms = indexed (neToList x.lDesc.arms)
          armAt = \j => x.lPath ++ [AtKey "arms", AtIndex j]
          repeated = concatMap (\(j, a) =>
                       if elem a.tag.text (map (\b => b.tag.text) (take j (neToList x.lDesc.arms)))
                         then [refuseAt (armAt j ++ [AtKey "tag"]) (SumArmRepeated q a.tag)] else []) arms
          named = concatMap (\(j, a) =>
                    if any (\f => f.name.text == "tag") a.attributes
                      then [refuseAt (armAt j ++ [AtKey "attributes"]) (SumFieldNamedTag q a.tag)] else []) arms
          field = \j, (k, f) => mapOutcome (\t => (f.name, t))
                                  (typeOf sc (armAt j ++ [AtKey "attributes", AtIndex k, AtKey "type"]) f.type)
          armCheck = \j, a, fs => case a.check of
            CheckNone => Done ArmUnchecked
            CheckPredicate e => case attributesNamed (map (\(n, t) => (n.text, t.ty)) fs) of
              Found named => case mkHeading named.attrs of
                HeadingOk h _ =>
                  mapOutcome (ArmChecked h)
                    (typeRowPredicate res (MkTermFaults (\f => UnknownAttribute q f NoNearest) (ArmCheckNotRowLocal q a.tag)) q h
                       (MkDeclPath DeclSum q) (PredicateNode (armAt j ++ [AtKey "check", AtKey "predicate"]) e))
                AttributeTwice _ => ice (Unadmitted (AdmittedName (SubjectNode (armAt j))))
              Missing => ice (Unadmitted (AdmittedName (SubjectNode (armAt j))))
          arm = \(j, a) => andThen (outcomes (map (field j) (indexed a.attributes))) (\fs => mapOutcome (MkSumArmFact a.tag fs) (armCheck j a fs))
          strange = concatMap (\(j, a) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
                      if any (\l => l.text == a.tag.text) labels then []
                        else [refuseAt (armAt j ++ [AtKey "tag"]) (SumArmNotATag q tq a.tag)]) arms
          armless = concatMap (\l =>
                      if any (\(_, a) => a.tag.text == l.text) arms then []
                        else [refuseAt (x.lPath ++ [AtKey "tags"]) (SumTagWithoutArm q tq l)]) labels
=======
                      if any (\l => l.text == a.tag.text) (neToList labels) then []
                        else [refuseAt (armAt j ++ [AtKey "tag"]) (SumArmNotATag q tq a.tag)]) arms
          armless = concatMap (\l =>
                      if any (\(_, a) => a.tag.text == l.text) arms then []
                        else [refuseAt (x.lPath ++ [AtKey "tags"]) (SumTagWithoutArm q tq l)]) (neToList labels)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          -- Each value's arm, in the enumeration's order: one per value once the refusals above are clear.
          ofLabel = \l => case findFirst (\(_, a) => a.tag.text == l.text) arms of
            Found ja => arm ja
            Missing => ice (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum q))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
      in case labels of
           -- an uninhabited tags enumeration: no arm's tag is a value of it, the first arm's refusal leading
           [] => let MkNonEmpty a0 _ = x.lDesc.arms in
                 Refused (MkNonEmpty (refuseAt (armAt 0 ++ [AtKey "tag"]) (SumArmNotATag q tq a0.tag)) (drop 1 strange ++ repeated ++ named))
           (l0 :: ls) => closeWith (refusing (strange ++ armless ++ repeated ++ named))
             (andThen (ofLabel l0) (\h => mapOutcome (\t => MkSumFact ts (MkNonEmpty h t)) (outcomes (map ofLabel ls))))
=======
          MkNonEmpty l0 ls = labels
      in closeWith (refusing (strange ++ armless ++ repeated ++ named))
           (andThen (ofLabel l0) (\h => mapOutcome (\t => MkSumFact ts (MkNonEmpty h t)) (outcomes (map ofLabel ls))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A claims declaration decided: each field's type at its node, its names the checked UserNames the name rules admitted
-- (refused there, so here a name that is none is an internal error), and its origin. Its fields are a set the reader
-- holds canonical (strictly ascending), so no field is named twice.
claimsEntryOf : TypeNames r -> Layered ClaimsDesc -> Outcome (ClaimsEntry r)
claimsEntryOf tn (MkLayered layer p d) =
  andThen (armsOf d.shape) $ \arms =>
  case (outcomes (map (field arms) (neIndexed d.attributes)), asUser d.name.text, asUser "arm") of
    (Done (f :: fs), Found u, Found armU) => Done (MkClaimsEntry u (withArm arms armU (MkNonEmpty f fs)) arms (originOf d.source))
    (Done (_ :: _), _, _) => ice (Unadmitted (AdmittedName (SubjectNode p)))
    (Done [], _, _) => ice (WasEmpty (EmptyOf MField) (SubjectNode p))
    (Refused rs, _, _) => Refused rs
    (Internal e, _, _) => Internal e
  where
    -- a sum's fields with its `arm` among them, in name order: the name of the arm its decoder chose, which no token
    -- carries (ArmName); a product's as declared
    withArm : ClaimsArms -> UserName -> NonEmpty (ClaimFieldEntry r) -> NonEmpty (ClaimFieldEntry r)
    withArm ProductClaims _ fs = fs
    withArm (SumClaims _) a (MkNonEmpty f fs) =
      let armField = MkClaimFieldEntry a TyText TyText ArmName
          (before, after) = span (\e => userNameText e.name < "arm") (f :: fs) in
      case before of
        [] => MkNonEmpty armField after
        (g :: gs) => MkNonEmpty g (gs ++ armField :: after)
    declared : List String
    declared = map (\a => a.name.text) (neToList d.attributes)
    armFields : ClaimArmDesc -> List String
    armFields x = map (.text) (neToList x.attributes)
    -- each arm after the first, with the arms before it
    withEarlier : List ClaimArmDesc -> List ClaimArmDesc -> List (ClaimArmDesc, List ClaimArmDesc)
    withEarlier _ [] = []
    withEarlier seen (x :: xs) = (x, seen) :: withEarlier (seen ++ [x]) xs
    armFault : ClaimArmFault -> Refusal
    armFault f = MkRefusal (InDescription (p ++ [AtKey "shape"])) (ClaimArmRefused d.name f)
    -- a sum's arms, each fault refused: an arm naming an undeclared attribute, an attribute no arm carries, an arm named
    -- twice, an arm an earlier arm shadows (its attributes a subset, so it decodes first whenever this one would)
    armsOf : ClaimsShapeDesc -> Outcome ClaimsArms
    armsOf ClaimsProduct = Done ProductClaims
    armsOf (ClaimsSum (MkNonEmpty a0 as)) =
      let arms0 = a0 :: as
          placed = withEarlier [] arms0
          reserved = if elem "arm" declared then [armFault ArmAttributeReserved] else []
          faults = concatMap (\x => map (\n => armFault (ArmUnknownAttribute x.name n)) (filter (\n => not (elem n.text declared)) (neToList x.attributes))) arms0
                ++ reserved
                ++ map (\a => armFault (AttributeInNoArm a.name)) (filter (\a => not (any (\x => elem a.name.text (armFields x)) arms0)) (neToList d.attributes))
                ++ concatMap (\(x, earlier) => if any (\e => e.name.text == x.name.text) earlier then [armFault (ArmNamedTwice x.name)] else []) placed
                ++ concatMap (\(x, earlier) => case findFirst (\e => all (\n => elem n (armFields x)) (armFields e)) earlier of
                                                 Found e => [armFault (ArmUnreachable x.name e.name)]
                                                 Missing => []) placed in
      case faults of
        (f :: fs) => Refused (MkNonEmpty f fs)
        [] => andThen (outcomes (map armOf arms0)) (\l => case l of
          (y :: ys) => Done (SumClaims (y ::: ys))
          [] => ice (WasEmpty (EmptyOf MField) (SubjectNode p)))
      where
        user : String -> Outcome UserName
        user n = case asUser n of
          Found u => Done u
          Missing => ice (Unadmitted (AdmittedName (SubjectNode p)))
        armOf : ClaimArmDesc -> Outcome ClaimArm
        armOf x = case filter (\n => elem n (armFields x)) declared of
          (f :: fs) => andThen (user x.name.text) (\u => andThen (outcomes (map user (f :: fs))) (\l => case l of
            (g :: gs) => Done (MkClaimArm u (g ::: gs))
            [] => ice (WasEmpty (EmptyOf MField) (SubjectNode p))))
          [] => ice (WasEmpty (EmptyOf MField) (SubjectNode p))
    presenceOf : ClaimsArms -> String -> ClaimPresence
    presenceOf ProductClaims _ = InEveryArm
    presenceOf (SumClaims xs) n =
      if all (\x => any (\f => userNameText f == n) (forget x.fields)) (forget xs) then InEveryArm
        else case filter (\x => any (\f => userNameText f == n) (forget x.fields)) (forget xs) of
          (y :: ys) => InArms (map (.name) (y ::: ys))
          [] => InEveryArm
    field : ClaimsArms -> (Nat, AttributeDesc) -> Outcome (ClaimFieldEntry r)
    field arms (k, a) =
      let at = p ++ [AtKey "attributes", AtIndex k, AtKey "type"]
          pr = presenceOf arms a.name.text in
      andThen (typeOf tn at a.type) (\t => case asUser a.name.text of
        Missing => ice (Unadmitted (AdmittedName (SubjectNode at)))
        -- a claim of a refinement type compares by its base's operator; any other by its own
        Found u => case t.ty of
          TyRefinement q => case refinementNamed (tn.spell.slotName q).name tn.refinements of
            Found rd => mapOutcome (\b => MkClaimFieldEntry u t.ty b.ty pr) (typeOf tn at rd.base)
            Missing => ice (Missed (LookupDecl (MkDeclPath DeclRefinement (tn.spell.slotName q))))
          other => Done (MkClaimFieldEntry u other other pr))
    originOf : ClaimsSourceDesc -> ClaimOrigin
    originOf (SourceToken AtPayload) = FromToken AtPayload
    originOf (SourceToken (AtClaim n)) = FromToken (AtClaim n.text)
    originOf SourceAttested = FromAttested

-- The typer's resolver at check time, over the descriptions' types: every name it resolves is one the header declared.
checkResolver : TypeNames r -> List (Layered LockGroupDesc) -> List (Layered SumTypeDesc) -> List (Layered FnDesc) -> List (Layered RelationDesc)
             -> (TypeResolver r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
checkResolver tn groups sums fns rels = MkTypeResolver scalar entry function constant (declaredNameIn tn.declared) tn.spell layout ranged
  where
    -- a refinement's range, where the roster ranges it over a base
    ranged : Slot r KRefinement -> Lookup (RangeTy r)
    ranged d = case tn.refinementRange d of
      RangesOver b => tn.refinedRange d b
      NotRangeable => Missing
    -- Each sum's cell layout: its tags enumeration and every arm in that enumeration's order, each its handle and its
    -- fields at their base types (a refinement's base), as the arm's composite stores them; and each enumeration's
    -- declared handles (none of an uninhabited one, which has no image).
=======
checkResolver tn groups sums fns rels = MkTypeResolver scalar entry function constant (declaredNameIn tn.declared) tn.spell layout
  where
    -- Each sum's cell layout: its tags enumeration and every arm in that enumeration's order, each its handle and its
    -- fields at their base types (a refinement's base), as the arm's composite stores them; and each enumeration's
    -- declared handles.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    layout : SumLayout r
    layout = MkSumLayout (length sums) shapeOf handlesOf
      where
        atBase : AttributeDesc -> Lookup (ScalarTy r)
        atBase a = case typeOf tn [] a.type of
          Done t => case t.ty of
            TyRefinement q => case refinementNamed (tn.spell.slotName q).name tn.refinements of
              Found rd => case typeOf tn [] rd.base of
                Done b => Found b.ty
                _ => Missing
              Missing => Missing
            other => Found other
          _ => Missing
        fieldsOf : List AttributeDesc -> Lookup (List (ScalarTy r))
        fieldsOf [] = Found []
        fieldsOf (a :: as) = case (atBase a, fieldsOf as) of
          (Found t, Found ts) => Found (t :: ts)
          _ => Missing
        armOf : List SumArmDesc -> Name -> Lookup (Name, List (ScalarTy r))
        armOf arms l = case findFirst (\a => a.tag.text == l.text) arms of
          Found a => mapLookup (\fs => (l, fs)) (fieldsOf a.attributes)
          Missing => Missing
        armsOf : List SumArmDesc -> List Name -> Lookup (List (Name, List (ScalarTy r)))
        armsOf _ [] = Found []
        armsOf arms (l :: ls) = case (armOf arms l, armsOf arms ls) of
          (Found a, Found rest) => Found (a :: rest)
          _ => Missing
        enumSlot : Nat -> Lookup (Slot r KEnum)
        enumSlot i = case tn.slotAt KEnum i of
          Done s => Found s
          _ => Missing
        shapeOf : Slot r KSum -> Lookup (SumShape r)
        shapeOf sl =
          let q = tn.spell.slotName sl in
          case findFirst (\x => andB (x.lLayer == q.schema) (x.lDesc.name.text == q.name)) sums of
            Found x => case (lookupKind DeclEnumeration x.lDesc.tags.text tn.declared, tagsEnumOf tn x.lDesc.tags) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
              (Found d, Found (_, l :: ls, _)) => case (enumSlot d.dSlot, armOf (neToList x.lDesc.arms) l, armsOf (neToList x.lDesc.arms) ls) of
=======
              (Found d, Found (_, MkNonEmpty l ls, _)) => case (enumSlot d.dSlot, armOf (neToList x.lDesc.arms) l, armsOf (neToList x.lDesc.arms) ls) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                (Found ts, Found a, Found as) => Found (MkSumShape ts (MkNonEmpty a as))
                _ => Missing
              _ => Missing
            Missing => Missing
        handlesOf : Slot r KEnum -> Lookup (NonEmpty Name)
        handlesOf sl =
          let q = tn.spell.slotName sl in
          case findFirst (\x => andB (x.lLayer == q.schema) (x.lDesc.name.text == q.name)) tn.enumerations of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
            Found x => case x.lDesc.values of
              ValuesOrdered (v :: vs) => Found (MkNonEmpty v vs)
              ValuesUnordered (v :: vs) => Found (MkNonEmpty v vs)
              _ => Missing
=======
            Found x => Found (case x.lDesc.values of
              ValuesOrdered vs => vs
              ValuesUnordered vs => vs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            Missing => Missing
    -- a refinement an erasable group names its identity reads at no base (Typing's Widening)
    widening : Name -> SchemaName -> Widening
    widening n layer = case findFirst (\l => case l.lDesc.retention of
                                               RetentionErasable i _ => andB (i.text == n.text) (declaredIn i)
                                               RetentionKept => False) groups of
      Found l => ErasedWith (MkQualName l.lLayer l.lDesc.name.text)
      Missing => Widens
      where
        declaredIn : Name -> Bool
        declaredIn i = case lookupKind DeclRefinement i.text tn.declared of
          Found d => d.dLayer == layer
          Missing => False

    slotL : (k : SlotKind) -> Nat -> Lookup (Slot r k)
    slotL k i = case tn.slotAt k i of
      Done sl => Found sl
      _ => Missing

    scalar : TypeDesc -> Outcome (ScalarTy r)
    scalar t = mapOutcome (.ty) (typeOf tn [] t)

    typedAttrs : List AttributeDesc -> Lookup (List (String, (ScalarTy r)))
    typedAttrs = typedAttrsWith scalar

    entry : String -> Lookup (TypeEntry r)
    entry n = case lookupKind DeclRefinement n tn.declared of
      Found d => case refinementNamed n tn.refinements of
        Found r => case typeOf tn [] r.base of
          Done b => mapLookup (\sl => RefinementType sl (baseIdentity r.base) b.ty (widening r.name d.dLayer) (refinedFactsOf b r.check)) (slotL KRefinement d.dSlot)
          _ => Missing
        Missing => Missing
      Missing => case lookupKind DeclEnumeration n tn.declared of
        Found d => case indexList d.dSlot tn.enumerations of
          Found _ => mapLookup EnumType (slotL KEnum d.dSlot)
          Missing => Missing
        Missing => case findFirst (\x => x.lDesc.name.text == n) sums of
          Found x => case (lookupKind DeclSum n tn.declared, lookupKind DeclEnumeration x.lDesc.tags.text tn.declared) of
            (Found sd, Found td) => case (slotL KSum sd.dSlot, slotL KEnum td.dSlot) of
              (Found ss, Found ts) => mapLookup (SumType ss (TyEnum ts) . neToList) (sumArmsWith scalar x.lDesc)
              _ => Missing
            _ => Missing
          Missing => Missing

    function : String -> Lookup (FunctionSig r)
    function n = case findFirst (\x => x.lDesc.name.text == n) fns of
      Missing => Missing
      Found x => case typedAttrs x.lDesc.args of
        Missing => Missing
        Found args => case x.lDesc.returns of
          ReturnsScalar t => case scalar t of
            Done ty => Found (MkFunctionSig args (ReturnsScalarTy ty))
            _ => Missing
          ReturnsRelation hd _ => case typedAttrs (neToList hd) of
            Found as => case mapLookup (.attrs) (attributesNamed as) of
              Found named => case mkHeading named of
                HeadingOk h _ => Found (MkFunctionSig args (ReturnsRows h))
                AttributeTwice _ => Missing
              Missing => Missing
            Missing => Missing

    -- a constant: a derived relation of a values body, its heading typed, its key the heading's slots, its tuples
    -- literal rows of the heading
    constant : Name -> (ConstantOf r)
    constant n = case findFirst (\x => x.lDesc.name.text == n.text) rels of
      Missing => Undeclared
      Found x => let q = MkQualName x.lLayer n.text in case x.lDesc.definition of
        DefinitionDerived _ _ (RelValues hd _ tuples) _ => case typedAttrs (neToList hd) of
          Found as => case mapLookup (.attrs) (attributesNamed as) of
            Found named => case mkHeading named of
              HeadingOk h _ => case (slotsOf h (definedKey x.lDesc), rowsOf (attributes h) (map vectList tuples)) of
                (Found ks, Found rows) => IsConstant (MkConstantEntry q h ks rows)
                _ => NotConstant q
              AttributeTwice _ => NotConstant q
            Missing => NotConstant q
          Missing => NotConstant q
        _ => NotConstant q
      where
        rowsOf : (fs : List (Attribute r)) -> List (List ValueDesc) -> Lookup (List (LitRow fs))
        rowsOf _ [] = Found []
        rowsOf fs (t :: ts) = case (litRowOf fs t, rowsOf fs ts) of
          (Done r, Found rs) => Found (r :: rs)
          _ => Missing
        slotsOf : (h : (Heading r)) -> NonEmpty Name -> Lookup (NonEmpty (Fin (length (attributes h))))
        slotsOf h (MkNonEmpty k ks) = case (slotNamed (attributes h) k, rest ks) of
          (Found j, Found js) => Found (MkNonEmpty j js)
          _ => Missing
          where
            rest : List Name -> Lookup (List (Fin (length (attributes h))))
            rest [] = Found []
            rest (y :: ys) = case (slotNamed (attributes h) y, rest ys) of
              (Found j, Found js) => Found (j :: js)
              _ => Missing

-- A relation's keys as heading positions, primary first: its primary key, then each key its layer declares on it.
keysAt : (Heading r) -> NonEmpty Name -> List ConstraintDesc -> String -> Lookup (NonEmpty (NonEmpty Nat))
keysAt hd primary cs rel =
  case (posOf (neMap (.text) primary), declared) of
    (Found p, ds) => Found (MkNonEmpty p ds)
    _ => Missing
  where
    posOf : NonEmpty String -> Lookup (NonEmpty Nat)
    posOf (MkNonEmpty x xs) =
      case (slotWhere (\a => attrNameText (attributeName a) == x) (attributes hd), posOfList xs) of
        (Found j, Found js) => Found (MkNonEmpty (finToNat j) js)
        _ => Missing
      where
        posOfList : List String -> Lookup (List Nat)
        posOfList [] = Found []
        posOfList (y :: ys) = case (slotWhere (\a => attrNameText (attributeName a) == y) (attributes hd), posOfList ys) of
          (Found j, Found js) => Found (finToNat j :: js)
          _ => Missing

    -- a side's attribute names, or none when it holds an overlap term (no key)
    termNames : List TermDesc -> List String
    termNames ts = if all (\t => case t of { TermAttribute _ => True; _ => False }) ts
                     then concatMap (\t => case t of { TermAttribute n => [n.text]; _ => [] }) ts
                     else []

    declared : List (NonEmpty Nat)
    declared = concatMap (\c => case c.rule of
      RuleKey side => if side.relation.text == rel
        then case termNames (neToList side.terms) of
          (x :: xs) => case posOf (MkNonEmpty x xs) of { Found p => [p]; Missing => [] }
          [] => []
        else []
      _ => []) cs

--------------------------------------------------------------------------------
-- The check, pass 2: relations
--------------------------------------------------------------------------------

-- What a relation's check decides beyond its declared keys: its heading over its slots, each column's entry, its
-- primary key and its definition.
record RelDraft (h : EnvBase) where
  constructor MkRelDraft
  heading : Heading h.roster
  0 authored : AllAuthored (attributes heading)
  stored : Heading h.roster
  cols : Cols h (Arity heading) stored (attributes heading)
  inhabited : NonEmpty (Fin (Arity heading))
  written : NonEmpty (Fin (Arity heading))
  primary : NonEmpty (Fin (Arity heading))
  definition : RawDefinition h.roster.counts (Arity heading)

-- What the relation check reads: the header, the type names and the lock groups.
record Ctx (h : EnvBase) where
  constructor MkCtx
  typeNames : TypeNames h.roster
  lockGroups : List (Layered LockGroupDesc)
  resolver : TypeResolver h.roster
  constraints : List (Layered ConstraintDesc)
  ||| The keys each relation a derived body reads holds, by its name (Check.Schema.DerivedKey).
  sourceKeys : SourceKeys
  ||| Every relation by its name, at its own node: a body reading it infers its heading there, never under the source
  ||| that reads it.
  relationsAt : Name -> Lookup (Layered RelationDesc)
  ||| Every query by its name, at its own node (a derived body's bound query, whose inferred heading it reads there).
  queriesAt : Name -> Lookup (Layered QueryDesc)
  ||| Every declaration's slot, by its namespace and name (the check's index).
  declared : Declarations

||| Every relation's description by its name (a derived body's rows decided over value tuples, Check.Schema.Derived).
ctxRelations : Ctx h -> Relations
ctxRelations cx n = mapLookup (.lDesc) (cx.relationsAt n)

-- A relation's slot by its name.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
relationSlot : (h : EnvBase) -> Declarations -> String -> Outcome (Fin h.roster.counts.nRelations)
relationSlot h ds n = case lookupKind DeclRelation n ds of
=======
relationSlot : (h : EnvBase) -> Declarations -> QualName -> Outcome (Fin h.roster.counts.nRelations)
relationSlot h ds n = case lookupKind DeclRelation n.name ds of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
relationSlot : (h : EnvBase) -> Declarations -> QualName -> Outcome (Fin h.roster.counts.nRelations)
relationSlot h ds n = case lookupKind DeclRelation n.name ds of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
relationSlot : (h : EnvBase) -> Declarations -> QualName -> Outcome (Fin h.roster.counts.nRelations)
relationSlot h ds n = case lookupKind DeclRelation n.name ds of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Found d => finOf h.roster.counts.nRelations d.dSlot
  Missing => ice (Missed (LookupKind DeclRelation))

-- What a derived body reads, resolved: each relation it reads to its slot.
bodyReadsAt : (h : EnvBase) -> Declarations -> JsonPath -> List BodyRead -> Outcome (List (RawBodyRead h.roster.counts))
bodyReadsAt h ds root = outcomes . concatMap one
  where
    one : BodyRead -> List (Outcome (RawBodyRead h.roster.counts))
    one (ReadsRelation at n) = [case lookupKind DeclRelation n ds of
      Found d => mapOutcome RReadsRel (finOf h.roster.counts.nRelations d.dSlot)
      Missing => Refused (MkNonEmpty (refuseAt (root ++ at) (UnknownDeclaration DeclRelation n NoNearest)) [])]
    one (CallsFunction f) = [Done (RCallsFn f)]
    one ReadsTransactionTime = [Done RReadsClock]
    one (ReadsType _) = []

attributeRefusals : QualName -> JsonPath -> List BaseAttributeDesc -> List Refusal
attributeRefusals rel p attrs =
  concatMap (\(j, a) =>
    let at = p ++ [AtKey "definition", AtKey "attributes", AtIndex j] in
    (if length (filter (\b => b.name.text == a.name.text) attrs) > 1 then [refuseAt at (DuplicateAttribute rel a.name.text)] else [])
    ++ (case systemColumnNamed a.name.text of
          IsSystemColumn c => [refuseAt at (ReservedName (SystemColumn c))]
          NoSystemColumn => [])) (indexed attrs)

-- An erasable group as the relation check reads it: its name, its identity refinement and the key column it types.
record ErasableGroup where
  constructor MkErasableGroup
  group : QualName
  groupName : Name
  identity : QualName
  identityColumn : Name
  groupKeyNames : NonEmpty Name

-- Every erasable group of the installation whose identity names a declared refinement typing one key column (a group
-- breaking that is refused at the group, lockGroupOf).
erasableGroups : TypeNames r -> List (Layered LockGroupDesc) -> List ErasableGroup
erasableGroups sc = concatMap one
  where
    typeHolds : Name -> TypeDesc -> Bool
    typeHolds identity (TypeRefinement n) = n.text == identity.text
    typeHolds _ _ = False

    one : Layered LockGroupDesc -> List ErasableGroup
    one (MkLayered layer _ g) = case g.retention of
      RetentionKept => []
      RetentionErasable identity _ => case lookupKind DeclRefinement identity.text sc.declared of
        Missing => []
        Found d => case List.filter (\a : AttributeDesc => typeHolds identity a.type) (neToList g.key) of
          [a] => [MkErasableGroup (MkQualName layer g.name.text) g.name (MkQualName d.dLayer identity.text) a.name (neMap (.name) g.key)]
          _ => []


-- Whether a declared type is an erasable group's identity refinement.
heldBy : TypeNames r -> TypeDesc -> ErasableGroup -> Bool
heldBy sc (TypeRefinement n) e = case lookupKind DeclRefinement n.text sc.declared of
  Found d => MkQualName d.dLayer n.text == e.identity
  Missing => False
heldBy _ _ _ = False

-- The erasable groups' rules across groups: no two name one identity, and no group's key holds another erasable
-- group's identity (an erase of one would leave or remove the other's rows outside its own program).
groupErasureRefusals : TypeNames r -> List (Layered LockGroupDesc) -> List Refusal
groupErasureRefusals sc ls =
  let es = erasableGroups sc ls in
  concatMap (\(i, e) => concatMap (\f => if f.identity == e.identity
                                            then [refuseAt [] (ErasureRefused (IdentityClaimedTwice e.identity f.group e.group))] else [])
                                   (take i es)) (indexed es)
  ++ concatMap (\l => let g = MkQualName l.lLayer l.lDesc.name.text in
       concatMap (\(k, a) => concatMap (\e => if heldBy sc a.type e && e.group /= g
                                                 then [refuseAt (l.lPath ++ [AtKey "key", AtIndex k]) (ErasureRefused (GroupKeyHoldsIdentity g e.group))]
                                                 else []) es) (indexed (neToList l.lDesc.key))) ls

-- An inclusion into a relation of an erasable group comes from a relation of the group and equates the group's key:
-- each of the child's leading group-key columns paired with the parent's at its position, so an erase of a key removes
-- every child of its parents with them (a child of another key, or outside the group, would dangle).
inclusionErasureRefusals : TypeNames r -> List ErasableGroup -> List (Layered RelationDesc) -> List (Layered ConstraintDesc)
                        -> List Refusal
inclusionErasureRefusals sc groups rels cons = concatMap one cons
  where
    baseOf : Name -> Lookup (NonEmpty Name, NonEmpty BaseAttributeDesc)
    baseOf n = case findFirst (\r => r.lDesc.name.text == n.text) rels of
      Found r => case r.lDesc.definition of
        DefinitionBase key _ attrs => Found (key, attrs)
        _ => Missing
      Missing => Missing

    groupOf : NonEmpty BaseAttributeDesc -> List ErasableGroup
    groupOf attrs = filter (\e => any (\a => heldBy sc a.type e) (neToList attrs)) groups

    names : NonEmpty TermDesc -> List Name
    names ts = map (\t => case t of { TermAttribute n => n; TermOverlap n => n; TermPred n => n }) (neToList ts)

    one : Layered ConstraintDesc -> List Refusal
    one (MkLayered layer p c) = case c.rule of
      RuleInclusion from to => case (baseOf from.relation, baseOf to.relation) of
        (Found (ckey, cattrs), Found (pkey, pattrs)) => concatMap (\e =>
            let n = length (neToList e.groupKeyNames)
                pairs = zip (names from.terms) (names to.terms)
                equated = all (\(c, pk) => elem (c, pk) pairs) (zip (take n (neToList ckey)) (take n (neToList pkey))) in
            if any (\g => g.group == e.group) (groupOf cattrs) && equated then []
            else [refuseAt (p ++ [AtKey "rule"]) (ErasureRefused (InclusionIntoGroup (MkQualName layer c.name.text) e.group))])
          (groupOf pattrs)
        _ => []
      _ => []

-- A base relation holding an erasable group's identity belongs to the group: written under it (mutable, or clocked
-- under it), its key led by the group's key (lockGroupRefusals checks the lead), and the identity held by the lead's
-- identity column alone. A relation holding two groups' identities is refused.
erasureRefusals : TypeNames r -> List ErasableGroup -> QualName -> JsonPath -> WriteModeDesc -> List BaseAttributeDesc
               -> NonEmpty Name -> List Refusal
erasureRefusals sc groups rel p mode attrs key =
  case nubBy (\a, b => a.group == b.group) (map snd held) of
    [] => []
    [e] => concatMap (\(j, a) => if belongs e a.name then [] else [outside j e]) (filter (\(_, a) => heldBy sc a.type e) (indexed attrs))
    (e1 :: e2 :: _) => [refuseAt (p ++ [AtKey "definition", AtKey "attributes"]) (ErasureRefused (HeldByTwoGroups rel e1.group e2.group))]
  where
    held : List ((Nat, BaseAttributeDesc), ErasableGroup)
    held = concatMap (\ja => map (\e => (ja, e)) (filter (heldBy sc (snd ja).type) groups)) (indexed attrs)

    underGroup : ErasableGroup -> Bool
    underGroup e = case mode of
      WriteMutable g => g.text == e.groupName.text
      WriteInsertOnly (ClockUnderGroup g) => g.text == e.groupName.text
      WriteInsertOnly ClockOwnRows => False

    -- the attribute is the key column at the group's identity position (the key leads with the group's key by name)
    belongs : ErasableGroup -> Name -> Bool
    belongs e a = underGroup e && elem a (neToList key) && a == e.identityColumn

    outside : Nat -> ErasableGroup -> Refusal
    outside j e = refuseAt (p ++ [AtKey "definition", AtKey "attributes", AtIndex j]) (ErasureRefused (HeldOutsideGroup rel e.group))

-- The locking prefix must be known before the stamp is taken. Matching names
-- alone cannot establish that the group's key and the row have the same type.
-- A mutable relation under a write-once lock group, refused at its writeMode's group: the group's first insert of a key
-- is its only one, so a member is insert-only (an unknown group is lockGroupRefusals').
writeOnceRefusals : List (Layered LockGroupDesc) -> QualName -> JsonPath -> Name -> List Refusal
writeOnceRefusals groups rel at g = case findFirst (\l => l.lDesc.name.text == g.text) groups of
  Found l => case l.lDesc.firstInsert of
    FirstInsertWriteOnce => [refuseAt at (MutableUnderWriteOnceGroup rel (MkQualName l.lLayer g.text))]
    FirstInsertAny => []
  Missing => []

lockGroupRefusals : List (Layered LockGroupDesc) -> QualName -> JsonPath -> (named : JsonPath) -> List BaseAttributeDesc
                 -> NonEmpty Name -> Name -> List Refusal
lockGroupRefusals groups rel keyAt named attrs key g =
  case findFirst (\l => l.lDesc.name.text == g.text) groups of
    Missing => [refuseAt named (UnknownDeclaration DeclLockGroup g.text NoNearest)]
    Found l => if leads (neToList l.lDesc.key) (neToList key) then []
               else [refuseAt keyAt (KeyOutsideLockGroup rel g.text)]
  where
    -- A lock key column is known before the lock is taken: the caller's, or computed from the row's own values. The
    -- server's (a stamp, a position, the transaction's time) is taken under the lock it would key.
    beforeLock : WritingDesc -> Bool
    beforeLock WritingCaller = True
    beforeLock (WritingComputed _) = True
    beforeLock WritingTransactionTime = False
    beforeLock WritingStamp = False
    beforeLock WritingPosition = False
    beforeLock (WritingAccumulated _) = False

    leads : List AttributeDesc -> List Name -> Bool
    leads [] _ = True
    leads (_ :: _) [] = False
    leads (a :: as) (n :: ns) = a.name == n && case findFirst (\b => b.name == n) attrs of
      Missing => False
      Found b => beforeLock b.writing && typeEq b.type a.type && leads as ns

-- A stamp's type: int8, or a refinement whose base is int8.
stampDomainDesc : List RefinementDesc -> TypeDesc -> Bool
stampDomainDesc _ (TypeScalar ScalarInt8) = True
stampDomainDesc rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => case r.base of { TypeScalar ScalarInt8 => True; _ => False }
  Missing => False
stampDomainDesc _ _ = False

-- A transaction time's type: a timestamp, an int8 (epoch microseconds) or a refinement over one of them.
transactionTimeType : List RefinementDesc -> TypeDesc -> Bool
transactionTimeType _ (TypeScalar ScalarTimestamp) = True
transactionTimeType _ (TypeScalar ScalarInt8) = True
transactionTimeType rs (TypeRefinement n) = case refinementNamed n.text rs of
  Found r => case r.base of
    TypeScalar ScalarInt8 => True
    _ => False
  Missing => False
transactionTimeType _ _ = False

-- Each attribute's writing refused where its type is not its writing's: a transaction time at no timestamp, a stamp
-- outside microseconds (a computed or position attribute is decided by its own module, its role typed once).
writingRefusals : List RefinementDesc -> QualName -> JsonPath -> (Nat, BaseAttributeDesc) -> List Refusal
writingRefusals rs rel p (j, a) =
  let at = p ++ [AtKey "definition", AtKey "attributes", AtIndex j] in
  case a.writing of
    WritingCaller => []
    -- a timestamp, or epoch microseconds in an int8 or a refinement over one
    WritingTransactionTime => if transactionTimeType rs a.type then [] else [refuseAt at (TransactionTimeNotTimestamp rel a.name.text)]
    WritingStamp => if stampDomainDesc rs a.type then [] else [refuseAt at (StampNotMicros rel a.name.text)]
    WritingComputed _ => []
    WritingPosition => []
    WritingAccumulated _ => []

decEqSchema : (a, b : SchemaName) -> Dec (a = b)
decEqSchema (MkSchemaName a) (MkSchemaName b) = case decEq a b of
  Yes Refl => Yes Refl
  No no => No (\Refl => no Refl)

decEqQual : (a, b : QualName) -> Dec (a = b)
decEqQual (MkQualName s a) (MkQualName t b) = case (decEqSchema s t, decEq a b) of
  (Yes Refl, Yes Refl) => Yes Refl
  (No no, _) => No (\Refl => no Refl)
  (_, No no) => No (\Refl => no Refl)

-- Whether a type is int8, with the proof.
isInt8 : (t : (ScalarTy r)) -> Lookup (t = TyInt8)
isInt8 TyInt8 = Found Refl
isInt8 _ = Missing

-- The constraints that own a relation's position attribute (each with its `writing` node and the order it states): a
-- dense sequence over the attribute, or a sequence or hierarchy whose member side ends with it, written as a position.
positionOwners : (rel : Name) -> (attribute : Name) -> List (Layered ConstraintDesc) -> List (JsonPath, PositionOrderDesc)
positionOwners rel attribute = concatMap owner
  where
    endsWith : NonEmpty TermDesc -> Bool
    endsWith ts = case last (neToList ts) of
      Found (TermAttribute a) => a == attribute
      _ => False
      where
        last : List TermDesc -> Lookup TermDesc
        last [] = Missing
        last [t] = Found t
        last (_ :: t :: rest) = last (t :: rest)

    owner : Layered ConstraintDesc -> List (JsonPath, PositionOrderDesc)
    owner c =
      let at = c.lPath ++ [AtKey "rule", AtKey "writing"] in
      case c.lDesc.rule of
        RuleDenseSequence r a (SequencePosition o) => if r == rel && a == attribute then [(at, o)] else []
        RuleSequence m _ (SequencePosition o) => if m.relation == rel && endsWith m.terms then [(at, o)] else []
        RuleHierarchy m _ _ (SequencePosition o) => if m.relation == rel && endsWith m.terms then [(at, o)] else []
        _ => []

-- A column's role from its writing, at its heading type: a computed term typed once (N-COMPUTED's checkComputed), a
-- position decided over every key and its one owning constraint's order (checkPosition); the first pass refused every
-- other mismatch, so a miss here is the checker's own bug.
roleAt : (h : EnvBase) -> (TypeResolver h.roster) -> (rel : QualName) -> (hd : (Heading h.roster)) -> (st : (Heading h.roster)) -> NonEmpty (NonEmpty Nat)
      -> (name : Name) -> (t : ScalarTy h.roster) -> (at : JsonPath) -> (owners : List (JsonPath, PositionOrderDesc))
      -> (accumulating : Nat) -> WritingDesc -> Outcome (RawRole h (Arity hd) st t)
roleAt _ _ _ _ _ _ _ _ _ _ _ WritingCaller = Done RByCaller
roleAt _ _ _ _ _ _ _ TyTimestamp _ _ _ WritingTransactionTime = Done RAtTransactionTime
-- epoch microseconds, at an int8 or a refinement over one (writingRefusals refused any other base)
roleAt _ _ _ _ _ _ _ TyInt8 _ _ _ WritingTransactionTime = Done RAtTransactionMicros
roleAt h _ rel _ _ _ _ (TyRefinement (MkSlot d)) _ _ _ WritingTransactionTime = case isInt8 (index d h.refinements).baseTy of
  Found base => Done (RAtTransactionMicrosRefined d base)
  Missing => ice (Unadmitted (AdmittedRole MColumn (SubjectRelation rel)))
roleAt _ _ rel _ _ _ _ _ _ _ _ WritingTransactionTime = ice (Unadmitted (AdmittedRole MColumn (SubjectRelation rel)))
roleAt _ _ _ _ _ _ _ TyInt8 _ _ _ WritingStamp = Done RStampInt8
roleAt h _ rel _ _ _ _ (TyRefinement (MkSlot d)) _ _ _ WritingStamp = case isInt8 (index d h.refinements).baseTy of
  Found base => Done (RStampRefined d base)
  Missing => ice (Unadmitted (AdmittedRole MColumn (SubjectRelation rel)))
roleAt _ _ rel _ _ _ _ _ _ _ _ WritingStamp = ice (Unadmitted (AdmittedRole MColumn (SubjectRelation rel)))
roleAt _ res rel hd st _ name t at _ _ (WritingComputed e) = mapOutcome RComputed (checkComputed res rel hd st name.text t (at ++ [AtKey "writing", AtKey "expr"]) e)
roleAt _ _ rel _ _ _ name _ at _ accumulating (WritingAccumulated _) = case accumulating of
  Z => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "writing"]) (AccumulatorOwnership rel name AccumulatorUnowned)) [])
  S Z => Done RAccumulated
  S (S _) => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "writing"]) (AccumulatorOwnership rel name AccumulatorOwnedTwice)) [])
roleAt h _ rel hd st keys name t at owners _ WritingPosition =
  case owners of
    [] => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "writing"]) (PositionOwnership rel PositionUnowned)) [])
    (_ :: _ :: _) => Refused (MkNonEmpty (refuseAt (at ++ [AtKey "writing"]) (PositionOwnership rel PositionOwnedTwice)) [])
    [(orderAt, o)] => case slotWhere (\a => attrNameText (attributeName a) == name.text) (attributes hd) of
      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel)))
      Found j => case checkPosition rel hd keys (finToNat j) (at ++ [AtKey "writing"]) orderAt o of
        Declined rs => Refused rs
        Accepted pa => natural t pa
  where
    slots : NonEmpty Nat -> Outcome (NonEmpty (Fin (Arity hd)))
    slots (MkNonEmpty x xs) = andThen (finOf (Arity hd) x) (\f => mapOutcome (MkNonEmpty f) (outcomes (map (finOf (Arity hd)) xs)))
    orderOf : PositionOrderAt -> Outcome (RawOrder (Arity hd))
    orderOf UnorderedAt = Done RUnordered
    orderOf (OrderedAt k) = mapOutcome ROrderedBy (finOf (Arity hd) k)
    natural : (t : (ScalarTy h.roster)) -> PositionAt -> Outcome (RawRole h (Arity hd) st t)
    natural TyNatural pa = andThen (slots pa.group) (\g => mapOutcome (RPosition g) (orderOf pa.order))
    natural _ _ = ice (Unadmitted (AdmittedRole MColumn (SubjectRelation rel)))

-- Every heading attribute's column entry, its role decided by its writing.
colsOf : (h : EnvBase) -> (n : Nat) -> (st : (Heading h.roster)) -> (as : List (Attribute h.roster))
      -> ((a : (Attribute h.roster)) -> Outcome ((Typed h.roster), RawRole h n st (attributeTy a))) -> Outcome (Cols h n st as)
colsOf _ _ _ [] _ = Done ColsNil
colsOf h n st (a :: as) f =
  mapOutcome (\((ty, role), rest) => ColsCons (MkColEntry ty.bytes ty.facts role) rest) (Grizzle.Refusal.both (f a) (colsOf h n st as f))

-- A name's slot in a heading.
slotOf : (hd : (Heading r)) -> String -> Outcome (Fin (Arity hd))
slotOf hd n = case slotWhere (\a => attrNameText (attributeName a) == n) (attributes hd) of
  Found j => Done j
  Missing => ice (Missed (LookupMember MAttribute WholeInstallation))

slotsOfNames : (hd : (Heading r)) -> NonEmpty String -> Outcome (NonEmpty (Fin (Arity hd)))
slotsOfNames hd (MkNonEmpty x xs) = andThen (slotOf hd x) (\j => mapOutcome (MkNonEmpty j) (outcomes (map (slotOf hd) xs)))


-- A relation's heading from its attributes' names and types (every name an author's name: attributeRefusals refused
-- the others before), each named by its author.
headingFrom : QualName -> List (Name, (ScalarTy r)) -> Outcome (AuthoredHeading r)
headingFrom q as = case attributesNamed (map (\(n, t) => (n.text, t)) as) of
  Missing => ice (Unadmitted (AdmittedName (SubjectRelation q)))
  Found (MkAuthoredAttrs named p) => case mkHeading named of
    HeadingOk hd sorted => Done (MkAuthoredHeading hd (headingAuthored p sorted))
    AttributeTwice _ => ice (TwoWhereOne TwiceAttribute (SubjectRelation q))

-- An outcome with refusals after its own.
withRefusals : Outcome a -> List Refusal -> Outcome a
withRefusals (Done x) [] = Done x
withRefusals (Done _) (r :: rs) = Refused (MkNonEmpty r rs)
withRefusals (Refused (MkNonEmpty q qs)) rs = Refused (MkNonEmpty q (qs ++ rs))
withRefusals (Internal e) _ = Internal e

-- The refusals, or the checker's own bug where there are none.
orIce : List Refusal -> Fault -> Outcome a
orIce (r :: rs) _ = Refused (MkNonEmpty r rs)
orIce [] f = ice f

-- A relation checked: its refusals in order, else its draft.
-- Whether a head attribute's type is the one its term infers.
isInferred : TypeDesc -> Bool
isInferred TypeInferred = True
isInferred _ = False

-- The aggregate a head's function names.
headAgg : AggregateFn -> AggFn
headAgg AggregateSum = AggSum
headAgg AggregateMean = AggMean
headAgg AggregateMin = AggMin
headAgg AggregateMax = AggMax

mutual
  -- A relation's heading as the terms of a rule over it read it: each attribute at its stated type, an inferred one at
  -- the type its own body's head infers (`fuel` the relations left to unfold; a cycle of derived relations is refused
  -- by derivedCycles, so fuel runs out only past one).
  readHeading : Ctx h -> Nat -> QualName -> JsonPath -> Name -> Outcome (Heading h.roster)
  readHeading cx fuel at p n = case cx.relationsAt n of
    Missing => Refused (MkNonEmpty (refuseAt p (UnknownDeclaration DeclRelation n.text NoNearest)) [])
    Found (MkLayered _ rp rd) => andThen (relationAttributes cx fuel (MkQualName at.schema n.text) (rp ++ [AtKey "definition"]) rd.definition) (\as =>
      mapOutcome (\(MkAuthoredHeading hd _) => hd) (headingFrom (MkQualName at.schema rd.name.text) as))

  -- A relation's attributes at their types: stated, or a derived relation's inferred ones over its body.
  relationAttributes : Ctx h -> Nat -> QualName -> JsonPath -> DefinitionDesc -> Outcome (List (Name, ScalarTy h.roster))
  relationAttributes cx _ _ p (DefinitionBase _ _ attrs) = outcomes (map (\a => mapOutcome (\x => (a.name, x.ty)) (typeOf cx.typeNames p a.type)) (neToList attrs))
  relationAttributes cx _ _ p (DefinitionImported _ _ hd) = outcomes (map (\a => mapOutcome (\x => (a.name, x.ty)) (typeOf cx.typeNames p a.type)) (neToList hd))
  relationAttributes _ Z _ p (DefinitionDerived _ _ _ _) = Refused (MkNonEmpty (refuseAt p (NotImplemented InferredHeadOverBody)) [])
  relationAttributes cx (S less) at p (DefinitionDerived _ hd body _) =
    andThen (inferredHead cx less at p emptyMap [] body) (\inferred =>
      outcomes (map (\a => case a.type of
        TypeInferred => case lookupAssoc a.name.text (map (\(m, x) => (m.text, x)) inferred) of
          Found x => Done (a.name, x)
          Missing => ice (Missed (LookupMember MAttribute (SubjectRelation at)))
        ty => mapOutcome (\x => (a.name, x.ty)) (typeOf cx.typeNames p ty)) (neToList hd)))

  -- A bound query's heading as a rule reading it sees it: its head's types, inferred over its own atoms with its
  -- parameters at their declared types (its arguments bind values, never types).
  queryHeading : Ctx h -> Nat -> QualName -> JsonPath -> Name -> Outcome (Heading h.roster)
  queryHeading _ Z _ p _ = Refused (MkNonEmpty (refuseAt p (NotImplemented InferredHeadOverBody)) [])
  queryHeading cx (S less) at p n = case cx.queriesAt n of
    Missing => Refused (MkNonEmpty (refuseAt p (UnknownDeclaration DeclQuery n.text NoNearest)) [])
    Found (MkLayered _ qp q) => andThen (paramsOf qp q.params) (\(scalars, rows) =>
      andThen (inferredHead cx less (MkQualName at.schema n.text) qp scalars rows q.body) (\inferred =>
        mapOutcome (\(MkAuthoredHeading hd _) => hd) (headingFrom (MkQualName at.schema n.text) inferred)))
    where
      paramsOf : JsonPath -> List ParamDesc -> Outcome (TotalMap String (ScalarTy h.roster), List (String, Heading h.roster))
      paramsOf _ [] = Done (emptyMap, [])
      paramsOf qp (MkParam pn (ParamScalar ty) :: rest) = andThen (typeOf cx.typeNames qp ty) (\x =>
        mapOutcome (\(ss, rs) => (insertMap pn.text x.ty ss, rs)) (paramsOf qp rest))
      paramsOf qp (MkParam pn (ParamRelation hd) :: rest) =
        andThen (outcomes (map (\a => mapOutcome (\x => (a.name, x.ty)) (typeOf cx.typeNames qp a.type)) (neToList hd))) (\as =>
        andThen (headingFrom (MkQualName at.schema pn.text) as) (\(MkAuthoredHeading phd _) =>
          mapOutcome (\(ss, rs) => (ss, (pn.text, phd) :: rs)) (paramsOf qp rest)))

  ||| A derived relation's head attributes' types as its body infers them: its first rule's projected terms, each typed
  ||| over its atoms by the one term typer (Logical.Typing.inferRaw; an aggregate at Logical.Rel.aggTypingOf, a sum or a
  ||| mean of a refinement at its base), each atom a relation's, a bound query's or a relation parameter's heading, a
  ||| parameter at its declared type. What the description states as `inferred` takes this type; every rule's head is
  ||| then held to the heading by the IR's build (atHeading).
  inferredHead : Ctx h -> Nat -> QualName -> JsonPath -> TotalMap String (ScalarTy h.roster) -> List (String, Heading h.roster)
              -> RelationExprDesc -> Outcome (List (Name, ScalarTy h.roster))
  inferredHead cx fuel rel p scalars rows (RelRules (MkNonEmpty rule _)) =
    let rp = p ++ [AtKey "body", AtKey "arms", AtIndex 0] in
    andThen (atomHeadings 0 (rule.atoms)) (\atoms =>
      let n = length atoms
          ctx = reverse (map snd atoms)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
          env = MkTermEnv (InProgram ReadsNoClaim) cx.resolver (schemaText rel.schema) (RegionAtoms n 0 atoms NoAtoms) Missing Missing Missing scalars (mapFromList rows) rp [] [] in
=======
          env = MkTermEnv (InProgram ReadsNoClaim) cx.resolver (schemaText rel.schema) (RegionAtoms n 0 atoms NoAtoms) Missing Missing Missing scalars (mapFromList rows) rp [] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      outcomes (map (\(j, MkProjected nm hd) => mapOutcome (\x => (nm, x)) (headTy (under env [AtKey "projection", AtIndex j, AtKey "head"]) ctx hd)) (indexed (neToList rule.projection))))
    where
      builtinAtom : BuiltinDesc -> (QualName, Heading h.roster)
      builtinAtom (BuiltinRest _ _) = (MkQualName rel.schema "rest", builtinHeading FRest)
      builtinAtom (BuiltinSplit _ _) = (MkQualName rel.schema "split", builtinHeading FSplit)
      builtinAtom (BuiltinSplitLast _ _) = (MkQualName rel.schema "splitLast", builtinHeading FSplitLast)
      builtinAtom (BuiltinTokens _) = (MkQualName rel.schema "tokens", builtinHeading FTokens)
      builtinAtom (BuiltinSeries _ _) = (MkQualName rel.schema "series", builtinHeading FSeries)
      atomHeadings : Nat -> List AtomDesc -> Outcome (List (QualName, Heading h.roster))
      atomHeadings _ [] = Done []
      atomHeadings k (MkAtom (SourceRelation n) _ :: rest) =
        andThen (readHeading cx fuel rel (p ++ [AtKey "body", AtKey "arms", AtIndex 0, AtKey "atoms", AtIndex k, AtKey "source"]) n) (\hd =>
          mapOutcome (\hs => (MkQualName rel.schema n.text, hd) :: hs) (atomHeadings (S k) rest))
      atomHeadings k (MkAtom (SourceQuery n _ _) _ :: rest) =
        andThen (queryHeading cx fuel rel (p ++ [AtKey "body", AtKey "arms", AtIndex 0, AtKey "atoms", AtIndex k, AtKey "source"]) n) (\hd =>
          mapOutcome (\hs => (MkQualName rel.schema n.text, hd) :: hs) (atomHeadings (S k) rest))
      atomHeadings k (MkAtom (SourceRelationParam n) _ :: rest) = case lookupAssoc n.text rows of
        Found hd => mapOutcome (\hs => (MkQualName rel.schema n.text, hd) :: hs) (atomHeadings (S k) rest)
        Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "body", AtKey "arms", AtIndex 0, AtKey "atoms", AtIndex k, AtKey "source"]) (UnknownDeclaration DeclQuery n.text NoNearest)) [])
      -- a set-returning builtin's heading is its function's, whatever its arguments (Logical.Rel.builtinHeading)
      atomHeadings k (MkAtom (SourceBuiltin c) _ :: rest) =
        mapOutcome (\hs => builtinAtom c :: hs) (atomHeadings (S k) rest)
      atomHeadings k (_ :: _) = Refused (MkNonEmpty (refuseAt (p ++ [AtKey "body", AtKey "arms", AtIndex 0, AtKey "atoms", AtIndex k, AtKey "source"]) (NotImplemented InferredHeadOverBody)) [])
      baseOf : ScalarTy h.roster -> ScalarTy h.roster
      baseOf t@(TyRefinement q) = case cx.resolver.typeEntry (cx.resolver.spell.slotName q).name of
        Found (RefinementType _ _ b _ _) => b
        _ => t
      baseOf t = t
      headTy : TermEnv h.roster -> (ctx : List (Heading h.roster)) -> HeadDesc -> Outcome (ScalarTy h.roster)
      headTy env ctx (HeadTerm v) = mapOutcome (\x => termTy cx.resolver x) (inferRaw (under env [AtKey "value"]) ctx v)
      headTy _ _ HeadCount = Done TyInt8
      headTy env ctx (HeadAggregate fn a) =
        let aenv = under env [AtKey "arg"] in
        andThen (inferRaw aenv ctx a) (\x => andThen (case fn of { AggregateSum => atBase aenv x; AggregateMean => atBase aenv x; _ => Done x }) (\x' =>
          let t = termTy cx.resolver x' in
          case aggTypingOf cx.resolver.spell (headAgg fn) t (baseOf t) of
            AggDefined r _ => Done r
            AggUndefined => Refused (MkNonEmpty (refuseAt aenv.at (ComputeAtTypes (wireWord aggregateWords fn) [spellIn cx.resolver.spell t])) [])))
  inferredHead _ _ _ p _ _ _ = Refused (MkNonEmpty (refuseAt (p ++ [AtKey "body"]) (NotImplemented InferredHeadOverBody)) [])

checkRelation : (h : EnvBase) -> Ctx h -> Layered RelationDesc -> Outcome (RelDraft h)
checkRelation h cx (MkLayered layer p r) =
  let rel = MkQualName layer r.name.text
      rs = cx.typeNames.refinements in
  case r.definition of
    -- an imported relation: its heading typed here, its key within it, its columns its publisher's; whether its
    -- publisher publishes exactly this to its readers is the bundle's check (Check.Published)
    DefinitionImported key src hd =>
      let typed = map (\(j, a) => typeOf cx.typeNames (p ++ [AtKey "definition", AtKey "heading", AtIndex j, AtKey "type"]) a.type) (neIndexed hd)
          names = map (\a => a.name.text) (neToList hd)
          keyOutside = concatMap (\(j, k) => if elem k.text names then []
                                             else [refuseAt (p ++ [AtKey "definition", AtKey "key", AtIndex j]) (UnknownAttribute rel k.text NoNearest)])
                                 (neIndexed key)
      in closeWith (concatMap gathered typed <+> refusing keyOutside) $ case asUser src.installation.text of
           Missing => ice (Unadmitted (AdmittedName (SubjectNode (p ++ [AtKey "definition", AtKey "source", AtKey "installation"]))))
           Found inst => andThen (outcomes typed) (\tys =>
             andThen (headingFrom rel (zipWith (\a, t => (a.name, t.ty)) (neToList hd) tys)) (\(MkAuthoredHeading hdg hauth) =>
             andThen (colsOf h (Arity hdg) hdg (attributes hdg) (\at => case findFirst (\(a, _) => a.name.text == attrNameText (attributeName at)) (zip (neToList hd) tys) of
                        Found (_, t) => Done (t, RReadFromPublisher)
                        Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel))))) (\cols =>
             andThen (inhabitedOf hdg) (\inh =>
             andThen (slotsOfNames hdg (neMap (\a => a.name.text) hd)) (\written =>
             mapOutcome (\primary => MkRelDraft hdg hauth hdg cols inh written primary
                                       (RImported (MkImportSource inst (MkQualName (MkSchemaName src.publicationSchema.text) src.publication.text) src.definition)))
               (slotsOfNames hdg (neMap (.text) key)))))))
    DefinitionDerived _ hd body gs =>
      let inferred = if any (\a => isInferred a.type) (neToList hd)
                       then inferredHead cx (h.roster.counts.nRelations + h.roster.counts.nQueries) rel (p ++ [AtKey "definition"]) emptyMap [] body
                       else Done []
          typed = map (\(j, a) => case a.type of
                    TypeInferred => andThen inferred (\is => case lookupAssoc a.name.text (map (\(m, x) => (m.text, x)) is) of
                      Found x => Done (plainTyped x)
                      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel))))
                    ty => typeOf cx.typeNames (p ++ [AtKey "definition", AtKey "heading", AtIndex j, AtKey "type"]) ty) (neIndexed hd)
          v = checkDerived cx.sourceKeys (ctxRelations cx) rel r (p ++ [AtKey "definition"]) hd body gs
      in closeWith (concatMap gathered typed <+> refusing (verdictRefusals v)) $ case v of
             Declined e => Refused e
             Accepted dr => andThen (outcomes typed) (\tys =>
               andThen (headingFrom rel (zipWith (\a, t => (a.name, t.ty)) (neToList hd) tys)) (\(MkAuthoredHeading hdg hauth) =>
               andThen (colsOf h (Arity hdg) hdg (attributes hdg) (\at => case findFirst (\(a, _) => a.name.text == attrNameText (attributeName at)) (zip (neToList hd) tys) of
                          Found (_, t) => Done (t, RMaintained)
                          Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel))))) (\cols =>
               andThen (inhabitedOf hdg) (\inh =>
               andThen (slotsOfNames hdg (neMap (\a => a.name.text) hd)) (\written =>
               andThen (bodyReadsAt h cx.declared (p ++ [AtKey "definition", AtKey "body"]) (derivedBodyReads body)) (\reads =>
               mapOutcome (\primary => MkRelDraft hdg hauth hdg cols inh written primary (RDerived dr reads)) (slotsOfNames hdg (neMap (.text) (definedKey r)))))))))
    DefinitionBase key mode attrs =>
      let as = neToList attrs
          kp = p ++ [AtKey "definition", AtKey "key"]
          layerConstraints = filter (\c => c.lLayer == layer) cx.constraints
          typed = map (\(j, a) => typeOf cx.typeNames (p ++ [AtKey "definition", AtKey "attributes", AtIndex j, AtKey "type"]) a.type) (indexed as)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          keyed = keyCheck (keyLimits cx.typeNames.assumed) rs rel kp
=======
          keyed = keyCheck (keyLimits cx.typeNames.assumed) (keyTypesOf cx.typeNames) rel kp
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          keyed = keyCheck (keyLimits cx.typeNames.assumed) (keyTypesOf cx.typeNames) rel kp
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          keyed = keyCheck (keyLimits cx.typeNames.assumed) (keyTypesOf cx.typeNames) rel kp
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    (neMap (\k => (k.text, case findFirst (\a => a.name.text == k.text) as of
                                             Found a => Found a.type
                                             Missing => Missing)) key)
          first = refusing (attributeRefusals rel p as) <+> concatMap gathered typed
          writings = concatMap (writingRefusals rs rel p) (indexed as)
          groupRefusals = erasureRefusals cx.typeNames (erasableGroups cx.typeNames cx.lockGroups) rel p mode as key ++ case mode of
                            WriteInsertOnly ClockOwnRows => []
                            WriteInsertOnly (ClockUnderGroup g) =>
                              lockGroupRefusals cx.lockGroups rel kp (p ++ [AtKey "definition", AtKey "writeMode", AtKey "clock", AtKey "lockGroup"]) as key g
                            WriteMutable g =>
                              lockGroupRefusals cx.lockGroups rel kp (p ++ [AtKey "definition", AtKey "writeMode", AtKey "lockGroup"]) as key g
                              ++ writeOnceRefusals cx.lockGroups rel (p ++ [AtKey "definition", AtKey "writeMode", AtKey "lockGroup"]) g
      in case first of
         GatheredRefusals (MkNonEmpty r rs') => Refused (MkNonEmpty r (rs' ++ keyed.refusals ++ writings ++ groupRefusals))
         GatheredIce i => Internal i
         Clear => andThen (outcomes typed) (\tys =>
             let pairs = zip (indexed as) tys in
             andThen (headingFrom rel (map (\((_, a), t) => (a.name, t.ty)) pairs)) (\(MkAuthoredHeading hdg hauth) =>
             andThen (headingFrom rel (concatMap (\((_, a), t) => case a.writing of
                                                   WritingComputed _ => []
                                                   _ => [(a.name, t.ty)]) pairs)) (\(MkAuthoredHeading st _) =>
             case keysAt hdg key (map (.lDesc) layerConstraints) r.name.text of
               Missing => orIce (keyed.refusals ++ writings ++ groupRefusals) (Missed (LookupMember MKey (SubjectRelation rel)))
               Found ks =>
                 let cols = colsOf h (Arity hdg) st (attributes hdg) (\at => case findFirst (\((_, a), _) => a.name.text == attrNameText (attributeName at)) pairs of
                              Found ((j, a), t) =>
                                if null writings
                                  then mapOutcome (\role => (t, role))
                                         (roleAt h cx.resolver rel hdg st ks a.name (attributeTy at)
                                            (p ++ [AtKey "definition", AtKey "attributes", AtIndex j])
                                            (positionOwners r.name a.name layerConstraints)
                                            (length (filter (== (r.name.text, a.name.text)) (concatMap (\c => accumulatorsNamed c.lDesc.rule) layerConstraints)))
                                            a.writing)
                                  else ice (Unproduced ShapeRefusalLost (SubjectRelation rel))
                              Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel))))
                 in case keyed.refusals ++ writings of
                      (x :: xs) => Refused (MkNonEmpty x (xs ++ groupRefusals))
                      [] => andThen (withRefusals cols groupRefusals) (\cs =>
                               andThen (inhabitedOf hdg) (\inh =>
                               andThen (slotsOfNames hdg (neMap (\a => a.name.text) attrs)) (\written =>
                               andThen (slotsOfNames hdg (neMap (.text) key)) (\primary =>
                               mapOutcome (MkRelDraft hdg hauth st cs inh written primary) (definitionOf hdg primary mode))))))))
  where
    inhabitedOf : (hd : Heading h.roster) -> Outcome (NonEmpty (Fin (Arity hd)))
    inhabitedOf hd = case slotsOf (attributes hd) of
      (x :: xs) => Done (MkNonEmpty x xs)
      [] => ice (WasEmpty (EmptyOf MAttribute) (SubjectRelation (MkQualName layer r.name.text)))

    -- A lock group's slot and the key columns that lead with its key (lockGroupRefusals decided they do).
    groupLead : (hd : (Heading h.roster)) -> NonEmpty (Fin (Arity hd)) -> Name -> Outcome (Fin h.roster.counts.nLockGroups, NonEmpty (Fin (Arity hd)))
    groupLead hd primary g = case lookupKind DeclLockGroup g.text cx.typeNames.declared of
      Missing => ice (Missed (LookupKind DeclLockGroup))
      Found d => case findFirst (\l => l.lDesc.name.text == g.text) cx.lockGroups of
        Missing => ice (Missed (LookupKind DeclLockGroup))
        Found l => andThen (finOf h.roster.counts.nLockGroups d.dSlot) (\slot =>
          case take (neLength l.lDesc.key) (neToList primary) of
            (x :: xs) => Done (slot, MkNonEmpty x xs)
            [] => ice (WasEmpty (EmptyOf MGroupKey) (SubjectRelation (MkQualName layer r.name.text))))

    definitionOf : (hd : (Heading h.roster)) -> NonEmpty (Fin (Arity hd)) -> WriteModeDesc -> Outcome (RawDefinition h.roster.counts (Arity hd))
    definitionOf _ _ (WriteInsertOnly ClockOwnRows) = Done (RInsertOnly ROwnRows)
    definitionOf hd primary (WriteInsertOnly (ClockUnderGroup g)) =
      mapOutcome (\(slot, lead) => RInsertOnly (RUnderGroup slot lead)) (groupLead hd primary g)
    definitionOf hd primary (WriteMutable g) = mapOutcome (\(slot, lead) => RMutable slot lead) (groupLead hd primary g)

--------------------------------------------------------------------------------
-- The check, pass 2: constraints, decided on their sides
--------------------------------------------------------------------------------

relationIn : List (Nat, SchemaDesc) -> String -> Lookup (QualName, RelationDesc)
relationIn layers n =
  firstFound (\(_, s) => case findFirst (\r => r.name.text == n) s.relations of
                           Found r => Found (MkQualName (MkSchemaName s.name.text) n, r)
                           Missing => Missing) layers

headingIn : RelationDesc -> List (String, TypeDesc)
headingIn r = case r.definition of
  DefinitionBase _ _ attrs => map (\a => (a.name.text, a.type)) (neToList attrs)
  DefinitionDerived _ hd _ _ => map (\a => (a.name.text, a.type)) (neToList hd)
  DefinitionImported _ _ hd => map (\a => (a.name.text, a.type)) (neToList hd)

attributeTerms : NonEmpty TermDesc -> Lookup (NonEmpty String)
attributeTerms (MkNonEmpty t ts) = case (term t, go ts) of
    (Found a, Found as) => Found (MkNonEmpty a as)
    _ => Missing
  where
    term : TermDesc -> Lookup String
    term (TermAttribute n) = Found n.text
    term (TermOverlap _) = Missing
    term (TermPred _) = Missing

    go : List TermDesc -> Lookup (List String)
    go [] = Found []
    go (x :: rest) = case (term x, go rest) of { (Found a, Found as) => Found (a :: as); _ => Missing }

data SideCheck : Type where
  SideOk : ResolvedSide -> SideCheck
  SideRefused : NonEmpty Refusal -> SideCheck

neIndexedNe : NonEmpty a -> NonEmpty (Nat, a)
neIndexedNe (MkNonEmpty x xs) = MkNonEmpty (0, x) (map (\(j, y) => (S j, y)) (indexed xs))

plainColumns : QualName -> RelationDesc -> JsonPath -> NonEmpty String -> Verdict (NonEmpty SideColumn)
plainColumns rel r p as =
  let positions = map (\(j, (n, t)) => (n, (the Bits32 (cast j), t))) (indexed (headingIn r)) in
  allAccepted (neMap (\(j, a) => case lookupAssoc a positions of
                         Found (k, t) => Accepted (MkSideColumn a k t)
                         Missing => declinedAt (p ++ [AtKey "terms", AtIndex j]) (UnknownAttribute rel a NoNearest))
                     (neIndexedNe as))

-- A side: its relation, then its selection (Side), then its terms (attributes here; predecessor terms by Predecessor,
-- overlap terms by Temporal).
sideCheck : DeclaredNames -> List (Nat, SchemaDesc) -> QualName -> JsonPath -> SideDesc -> SideCheck
sideCheck declared layers c p s = case relationIn layers s.relation.text of
  Missing => SideRefused (MkNonEmpty (refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation s.relation.text NoNearest)) [])
  Found (rel, r) =>
    let rows = case s.whereConjuncts of
                 [] => Accepted AllRows
                 (w :: ws) => case checkSelection declared c rel r (p ++ [AtKey "where"]) (MkNonEmpty w ws) of
                   Accepted sel => Accepted (SelectedRows sel)
                   Declined rs => Declined rs
    in case rows of
         Declined rs => SideRefused rs
         Accepted rows' => case attributeTerms s.terms of
           Found as => case plainColumns rel r p as of
             Accepted cols => SideOk (MkResolvedSide rel r cols rows' AttributesOnly)
             Declined rs => SideRefused rs
           Missing => if readsPredecessor s.terms
             then case checkPredecessorTerms rel r (p ++ [AtKey "terms"]) s.terms of
               Accepted t => SideOk (MkResolvedSide rel r (neMap columnOf t.columns) rows' (WithPredecessor t))
               Declined rs => SideRefused rs
             else case checkTemporalTerms rel r (p ++ [AtKey "terms"]) s.terms of
               Accepted t => SideOk (MkResolvedSide rel r (sideColumns t) rows' (WithOverlap t))
               Declined rs => SideRefused rs

sideRefusals : SideCheck -> List Refusal
sideRefusals (SideRefused rs) = neToList rs
sideRefusals _ = []

insertOnlyBase : RelationDesc -> Bool
insertOnlyBase r = case r.definition of
  DefinitionBase _ (WriteInsertOnly _) _ => True
  _ => False

zipNe : NonEmpty a -> NonEmpty b -> NonEmpty (a, b)
zipNe (MkNonEmpty a as) (MkNonEmpty b bs) = MkNonEmpty (a, b) (zip as bs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A hierarchy as its check decided it, by name (checkHierarchy): its relation and constraint; its row law at its node;
-- its slots' key (its root's attributes, its parent, its position) over its members, the rows its selection (start
-- above 0) picks, at its node; its group, each member attribute with the owner attribute it names (the root's
-- attributes themselves, the parent the start); its position and its count; and its two set-wise laws, each member's
-- parent present and each position above 0 held by its predecessor sibling.
record HierarchyAt where
  constructor MkHierarchyAt
  relation : QualName
  constraint : QualName
  rowAt : JsonPath
  rowLaw : ExprDesc
  slots : NonEmpty Name
  membersAt : JsonPath
  members : NonEmpty ExprDesc
  group : NonEmpty (Name, Name)
  position : Name
  count : Name
  parentLaw : SetWiseInclusion
  gapless : SetWiseInclusion

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- What a constraint's check decided, by name, before the relations' slots exist: a declared key of a relation (its
-- columns in its order), or a native inclusion dependency (its child and parent, its pairs by name, and whether a
-- UNIQUE on exactly its target can be built: at most pgIndexMaxKeys columns whose btree entry fits). Every other
-- admitted construct is refused until its typed payload lands.
data Decided : (0 r : Roster) -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  DKey : (relation : String) -> (columns : NonEmpty String) -> KeyHold -> (Decided r)
  ||| A declared key whose last term is an overlap: its equality columns and its range column.
  DOverlapKey : (relation : String) -> (equal : NonEmpty String) -> (period : String) -> (Decided r)
  DNative : (child : String) -> (parent : String) -> (pairs : NonEmpty (String, String)) -> (unique : Bool) -> (Decided r)
  ||| A set-wise inclusion, as Check.Schema.SetWise admitted it.
  DSetWise : (child : String) -> (parent : String) -> SetWiseInclusion -> (Decided r)
  ||| A tuple constraint over a base relation, its predicate row-local, typed over the relation's heading once its
  ||| slots exist.
  DTuple : (relation : String) -> (constraint : QualName) -> (at : JsonPath) -> ExprDesc -> (Decided r)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DKey : (relation : QualName) -> (columns : NonEmpty String) -> KeyHold -> (Decided r)
  ||| A declared key whose last term is an overlap: its equality columns and its range column.
  DOverlapKey : (relation : QualName) -> (equal : NonEmpty String) -> (period : String) -> (Decided r)
  DNative : (child : QualName) -> (parent : QualName) -> (pairs : NonEmpty (String, String)) -> (unique : Bool) -> (Decided r)
  ||| A set-wise inclusion, as Check.Schema.SetWise admitted it.
  DSetWise : (child : QualName) -> (parent : QualName) -> SetWiseInclusion -> (Decided r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  ||| An inclusion of a base relation's columns into an imported relation's key, each child attribute with the key
  ||| attribute it names.
  DImportReference : (child : QualName) -> (parent : QualName) -> (pairs : NonEmpty (String, String)) -> (Decided r)
  ||| A tuple constraint over a base relation, its predicate row-local, typed over the relation's heading once its
  ||| slots exist.
  DTuple : (relation : QualName) -> (constraint : QualName) -> (at : JsonPath) -> ExprDesc -> (Decided r)
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A tuple constraint over a base relation, its predicate row-local, typed over the relation's heading once its
  ||| slots exist.
  DTuple : (relation : QualName) -> (constraint : QualName) -> (at : JsonPath) -> ExprDesc -> (Decided r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A dense sequence owning its relation's position attribute.
  DDenseSequence : (relation : QualName) -> (attribute : Name) -> (Decided r)
  ||| A tuple constraint over a derived relation its body proves.
  DProvedTuple : (relation : QualName) -> (Decided r)
  ||| A tuple constraint over a derived relation its body does not prove, its predicate row-local, typed over the
  ||| relation's heading once its slots exist, probed at commit.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  DProbedTuple : (relation : String) -> (constraint : QualName) -> (at : JsonPath) -> ExprDesc -> (Decided r)
  ||| A declared key over selected rows of a base relation: its columns in its order, and its selection's conjuncts at
  ||| their `where` node, typed once over the relation's heading once its slots exist.
  DPartialKey : (relation : String) -> (columns : NonEmpty String) -> (constraint : QualName) -> (at : JsonPath)
             -> (selection : NonEmpty ExprDesc) -> (Decided r)
  ||| A sequence (an ordered family): its member's group onto its owner's key, a native inclusion, and its drawn slots.
  DSequence : SequenceAt -> (Decided r)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DProbedTuple : (relation : QualName) -> (constraint : QualName) -> (at : JsonPath) -> ExprDesc -> (Decided r)
  ||| A declared key over selected rows of a base relation: its columns in its order, and its selection's conjuncts at
  ||| their `where` node, typed once over the relation's heading once its slots exist.
  DPartialKey : (relation : QualName) -> (columns : NonEmpty String) -> (constraint : QualName) -> (at : JsonPath)
             -> (selection : NonEmpty ExprDesc) -> (Decided r)
  ||| A sequence (an ordered family): its member's group onto its owner's key, a native inclusion, and its drawn slots.
  DSequence : SequenceAt -> (Decided r)
  ||| A hierarchy over an insert-only base relation.
  DHierarchy : HierarchyAt -> (Decided r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A fold over a sequence of its layer.
  DFold : (FoldAt r) -> (Decided r)

-- A list of at least two as its first ones and its last, or a list of one.
data LastSplit a = SplitAt (NonEmpty a) a | NoSplit

splitLast : NonEmpty a -> LastSplit a
splitLast (MkNonEmpty _ []) = NoSplit
splitLast (MkNonEmpty x (y :: ys)) = let (front, l) = go y ys in SplitAt (MkNonEmpty x front) l
  where
    go : a -> List a -> (List a, a)
    go z [] = ([], z)
    go z (w :: ws) = let (front, l) = go w ws in (z :: front, l)

-- The relation a declared key is over, and, for a derived one, how the key holds (never taken on the author's word,
-- since every read takes it as a functional dependency): a key holding the relation's own key holds as its superset
-- does; any other is decided as the own key is (Check.Schema.Derived's derivedKeyOf, over the keys of what the body
-- reads): proved by the body, emitting nothing; otherwise a law its author states, probed at commit; refused only where
-- no probe can hold it, naming the keys the body proves. An imported relation's key is refused before this
-- (importSideRefusals); a base relation's is enforced by its index. `key` is the key's attributes as the heading names
-- them (Missing: an attribute the side resolved is not the heading's, the engine's own bug).
keyOver : SourceKeys -> Relations -> QualName -> RelationDesc -> Lookup (NonEmpty Name) -> Outcome KeyOver
keyOver keys rels rel r key = case r.definition of
  DefinitionDerived _ hd body _ => case key of
    Missing => ice (Missed (LookupMember MAttribute (SubjectRelation rel)))
    Found k =>
      let names = map (.text) (neToList k) in
      Done (OverDerived (if all (\o => elem o.text names) (neToList (definedKey r)) then KeyProved
                         else case derivedKeyOf keys rels hd body k of
                           Found KeyedByHeading => KeyProved
                           Found (KeyedByBody _ _) => KeyProved
                           Found (KeyedByProbe _) => KeyProbed
                           Missing => KeyNotImplied rel k (provedKeysOf hd body)))
  DefinitionImported _ _ _ => Done OverBase
  DefinitionBase _ _ _ => Done OverBase

-- A declared key's attributes as its relation's heading names them, in the key's order.
keyNamesOf : RelationDesc -> NonEmpty SideColumn -> Lookup (NonEmpty Name)
keyNamesOf r cols = case r.definition of
  DefinitionDerived _ hd _ _ => traverseNe (\c => mapLookup (.name) (findFirst (\a => a.name.text == c.attribute) (neToList hd))) cols
  DefinitionImported _ _ _ => Missing
  DefinitionBase _ _ _ => Missing
  where
    traverseNe : (SideColumn -> Lookup Name) -> NonEmpty SideColumn -> Lookup (NonEmpty Name)
    traverseNe f (MkNonEmpty x xs) = case (f x, traverseL xs) of
        (Found y, Found ys) => Found (MkNonEmpty y ys)
        _ => Missing
      where
        traverseL : List SideColumn -> Lookup (List Name)
        traverseL [] = Found []
        traverseL (z :: zs) = case (f z, traverseL zs) of
          (Found w, Found ws) => Found (w :: ws)
          _ => Missing

-- How a declared key over the relation it is over is held: a derived relation's key its body does not prove, by a probe.
holdOf : KeyOver -> KeyHold
holdOf (OverDerived KeyProbed) = HeldByProbe
holdOf (OverDerived KeyProved) = HeldAsKey
holdOf (OverDerived (KeyNotImplied _ _ _)) = HeldAsKey
holdOf OverBase = HeldAsKey

-- A declared key's check: its side, then Keys.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
checkKeyConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> List RefinementDesc -> QualName -> JsonPath -> SideDesc -> Outcome (Decided r)
=======
checkKeyConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> QualName -> JsonPath -> SideDesc -> Outcome (Decided r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checkKeyConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> QualName -> JsonPath -> SideDesc -> Outcome (Decided r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checkKeyConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> QualName -> JsonPath -> SideDesc -> Outcome (Decided r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkKeyConstraint kl keys declared layers refs c p s =
  let rp = p ++ [AtKey "rule"]
      rels : Relations = \n => mapLookup snd (relationIn layers n.text) in
  case sideCheck declared layers c (rp ++ [AtKey "side"]) s of
    SideRefused rs => Refused rs
    SideOk side => andThen (keyOver keys rels side.relation side.desc (keyNamesOf side.desc side.columns)) $ \over =>
      case declaredKey kl refs rp over side of
        Accepted cols => case side.terms of
          WithOverlap _ => case splitLast (neMap (.attribute) cols) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            SplitAt eq p => Done (DOverlapKey side.relation.name eq p)
            NoSplit => ice (Unproduced ShapeOverlapOfOne (SubjectDecl (MkDeclPath DeclConstraint c)))
          _ => case side.rows of
            SelectedRows sel => Done (DPartialKey side.relation.name (neMap (.attribute) cols) c sel.at (neMap rowTerm sel.conjuncts))
            AllRows => Done (DKey side.relation.name (neMap (.attribute) cols) (holdOf over))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            SplitAt eq p => Done (DOverlapKey side.relation eq p)
            NoSplit => ice (Unproduced ShapeOverlapOfOne (SubjectDecl (MkDeclPath DeclConstraint c)))
          _ => case side.rows of
            SelectedRows sel => Done (DPartialKey side.relation (neMap (.attribute) cols) c sel.at (neMap rowTerm sel.conjuncts))
            AllRows => Done (DKey side.relation (neMap (.attribute) cols) (holdOf over))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Declined rs => Refused rs

||| An inclusion dependency's two sides agree: as many attributes, and each child attribute's values within its parent
||| attribute's type. Every inclusion is held to it before it is routed (native or set-wise). Its refusals, at the rule.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
sidesAlignRefusals : List RefinementDesc -> (rule : JsonPath) -> ResolvedSide -> ResolvedSide -> List Refusal
=======
sidesAlignRefusals : KeyTypes -> (rule : JsonPath) -> ResolvedSide -> ResolvedSide -> List Refusal
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
sidesAlignRefusals : KeyTypes -> (rule : JsonPath) -> ResolvedSide -> ResolvedSide -> List Refusal
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sidesAlignRefusals : KeyTypes -> (rule : JsonPath) -> ResolvedSide -> ResolvedSide -> List Refusal
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
sidesAlignRefusals refs rp f t =
  let fas = map (.attribute) (neToList f.columns)
      fts = map (.type) (neToList f.columns)
      tts = map (.type) (neToList t.columns)
  in if length fts /= length tts
       then [refuseAt rp (InclusionDependencyArity (length fts) (length tts))]
       else go (zip fas (zip fts tts))
  where
    -- The handle a child-side selection fixes an attribute to: a conjunct `attribute = 'handle'`, either way round.
    fixedHandle : String -> ExprDesc -> Lookup String
    fixedHandle a (ExprCompare CompareEq (ExprField n) (ExprLiteral v)) = case untypedHandle v of
      ValueText h => if n.text == a then Found h else Missing
      _ => Missing
    fixedHandle a (ExprCompare CompareEq (ExprLiteral v) (ExprField n)) = case untypedHandle v of
      ValueText h => if n.text == a then Found h else Missing
      _ => Missing
    fixedHandle _ _ = Missing

    -- An enumeration attribute the child side's selection fixes to one handle stands, on that side, for that handle
    -- alone: the pairing is sound when the parent's subset holds it, though the column's own subset is wider.
    selectedWithin : String -> TypeDesc -> TypeDesc -> Bool
    selectedWithin fa (TypeEnum a sa) (TypeEnum b sb) = case f.rows of
      AllRows => False
      SelectedRows sel => case findFirst (\x => case x of { Found _ => True; Missing => False })
                                         (map (fixedHandle fa . rowTerm) (neToList sel.conjuncts)) of
        Found (Found h) => andB (a.text == b.text) (andB (holds h sa) (holds h sb))
        _ => False
      where
        holds : String -> EnumSubsetDesc -> Bool
        holds _ SubsetEvery = True
        holds h (SubsetSome hs) = elem h (map (.text) (neToList hs))
    selectedWithin _ _ _ = False

    go : List (String, (TypeDesc, TypeDesc)) -> List Refusal
    go [] = []
    go ((fa, (ft, tt)) :: rest) =
      if orB (typeWithin refs ft tt) (selectedWithin fa ft tt) then go rest
      else refuseAt rp (InclusionDependencyTypes f.relation t.relation fa) :: go rest

-- The admitted declared keys, by relation, as names in each key's order.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
keyedOf : List (Decided r) -> String -> List (Keyed String ())
=======
keyedOf : List (Decided r) -> QualName -> List (Keyed String ())
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
keyedOf : List (Decided r) -> QualName -> List (Keyed String ())
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
keyedOf : List (Decided r) -> QualName -> List (Keyed String ())
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyedOf ds rel = concatMap (\d => case d of
  DKey r cols _ => if r == rel then [MkKeyed () cols] else []
  _ => []) ds

-- An inclusion dependency between two plain sides of insert-only base relations: a native FOREIGN KEY when its target
-- is a key (Keys.targetKeyOf), or holds one where the UNIQUE on exactly its columns can be built (at most
-- pgIndexMaxKeys columns, 54011 past them, whose btree entry fits), else checked at commit by probing an index leading
-- with its target attributes; no key and no such index, refused GZ0401.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
nativeInclusion : (0 kl : KeyLimits) -> List RefinementDesc -> List (Decided r) -> JsonPath -> ResolvedSide -> ResolvedSide -> (aligned : List Refusal)
=======
nativeInclusion : (0 kl : KeyLimits) -> KeyTypes -> List (Decided r) -> JsonPath -> ResolvedSide -> ResolvedSide -> (aligned : List Refusal)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
nativeInclusion : (0 kl : KeyLimits) -> KeyTypes -> List (Decided r) -> JsonPath -> ResolvedSide -> ResolvedSide -> (aligned : List Refusal)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
nativeInclusion : (0 kl : KeyLimits) -> KeyTypes -> List (Decided r) -> JsonPath -> ResolvedSide -> ResolvedSide -> (aligned : List Refusal)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               -> Outcome (Decided r)
nativeInclusion kl refs keyed rp f t aligned =
  let tts = map (.type) (neToList t.columns)
      fits = probeIndexFits kl refs tts
      unique = andB (cast (neLength t.columns) <= pgIndexMaxKeys) fits
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      onKey = case targetKeyOf (neMap (.text) (definedKey t.desc)) (keyedOf keyed t.relation.name) (neMap (.attribute) t.columns) of
=======
      onKey = case targetKeyOf (neMap (.text) (definedKey t.desc)) (keyedOf keyed t.relation) (neMap (.attribute) t.columns) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      onKey = case targetKeyOf (neMap (.text) (definedKey t.desc)) (keyedOf keyed t.relation) (neMap (.attribute) t.columns) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      onKey = case targetKeyOf (neMap (.text) (definedKey t.desc)) (keyedOf keyed t.relation) (neMap (.attribute) t.columns) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                NoKey => False
                OntoPrimary _ => True
                OntoDeclared _ _ _ => True
                HoldsPrimary _ => unique
                HoldsDeclared _ _ _ => unique
      -- sides of other arities say nothing of the target's index
      unindexed = if orB (neLength f.columns /= neLength t.columns) (orB onKey fits) then []
                  else [refuseAt (rp ++ [AtKey "to"]) (InclusionDependencyUnindexed f.relation t.relation)]
  in case aligned ++ unindexed of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
       [] => Done (DNative f.relation.name t.relation.name (zipNe (neMap (.attribute) f.columns) (neMap (.attribute) t.columns)) unique)
       (x :: xs) => Refused (MkNonEmpty x xs)

-- Every constraint but a declared key, given every admitted declared key.
checkConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> List RefinementDesc -> List (Decided r)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       [] => Done (DNative f.relation t.relation (zipNe (neMap (.attribute) f.columns) (neMap (.attribute) t.columns)) unique)
       (x :: xs) => Refused (MkNonEmpty x xs)

-- Whether a dense sequence its caller writes may number by an attribute of this writing and type: one its caller
-- writes, a natural or a refinement over natural (its predecessor compared at its base, Plan.Catalogue's atNatural).
numbersByCaller : List RefinementDesc -> WritingDesc -> TypeDesc -> Bool
numbersByCaller _ WritingCaller (TypeScalar ScalarNatural) = True
numbersByCaller refs WritingCaller (TypeRefinement n) = any (\rf => andB (rf.name.text == n.text) (overNatural rf.base)) refs
  where
    overNatural : TypeDesc -> Bool
    overNatural (TypeScalar ScalarNatural) = True
    overNatural _ = False
numbersByCaller _ _ _ = False

-- Whether a base attribute is a natural its caller writes.
callerNatural : List BaseAttributeDesc -> Name -> Bool
callerNatural as n = case findFirst (\b => b.name.text == n.text) as of
  Found b => case (b.writing, b.type) of
    (WritingCaller, TypeScalar ScalarNatural) => True
    _ => False
  Missing => False

-- A base attribute's start, where it is a natural accumulated from 0 (a count): the integer text 0 it starts at.
countedFromZero : List BaseAttributeDesc -> Name -> Lookup IntegerText
countedFromZero as n = case findFirst (\b => b.name.text == n.text) as of
  Found b => case (b.writing, b.type) of
    (WritingAccumulated (ValueInteger t), TypeScalar ScalarNatural) => if t.text == "0" then Found t else Missing
    _ => Missing
  Missing => Missing

-- Two verdicts, both accepted or every refusal of either.
bothVerdicts : Verdict a -> Verdict b -> Verdict (a, b)
bothVerdicts (Accepted a) (Accepted b) = Accepted (a, b)
bothVerdicts (Declined rs) (Accepted _) = Declined rs
bothVerdicts (Accepted _) (Declined rs) = Declined rs
bothVerdicts (Declined (MkNonEmpty r rs)) (Declined (MkNonEmpty q qs)) = Declined (MkNonEmpty r (rs ++ q :: qs))

-- A hierarchy (g.hierarchy): a rooted, ordered, acyclic tree over one insert-only base relation T keyed by its root's
-- attributes and its start s, each row naming its parent p (the start of the row it hangs from) and its position a
-- among its parent's children, and holding its count c of children, accumulated from 0. It is one constraint, every
-- part refused under its one name:
-- - its row law, a CHECK: a root (s = 0, p = 0, a = 0) or a member below its parent (s > 0, p < s). Following parents
--   strictly lowers s and ends at its group's one root, the key (root…, 0), so no cycle is writable and no walk judges
--   one;
-- - its slots' key (root…, p, a) over its members (s > 0), a partial unique index: no two siblings share a position;
-- - at commit, a keyed probe of each arriving member (Check.Schema.SetWise): its parent present, T[root…, p | s > 0] ⊆
--   T[root…, s], one seek of T's primary key; and its position above 0 held by its predecessor sibling,
--   T[root…, p, pred a | s > 0] ⊆ T[root…, p, a | s > 0], one seek of the slots' key;
-- - its count, which each insert of T advances past its greatest new position (Plan.Catalogue's growth): its slots
--   unique and gapless, a parent's children are exactly 0 .. c - 1.
-- O(k log n) for k rows written, never a scan.
checkHierarchy : (0 kl : KeyLimits) -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> QualName
              -> JsonPath -> SideDesc -> SlotsDesc -> NonEmpty Name -> SequenceWritingDesc -> Outcome (Decided r)
checkHierarchy kl declared layers refs c p m slots root w =
  case w of
    SequencePosition _ => refuse (rp ++ [AtKey "writing"]) (NotImplemented HierarchyPositionWritten)
    SequenceCaller => case relationIn layers m.relation.text of
      Missing => refuse (memberAt ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation m.relation.text NoNearest)
      Found (rel, rd) => case rd.definition of
        DefinitionBase key (WriteInsertOnly _) attrs => case (m.terms, m.whereConjuncts) of
          (MkNonEmpty (TermAttribute par) [TermAttribute pos], []) =>
            let as = neToList attrs
                rs = map (.text) (neToList root)
                ks = map (.text) (neToList key)
                named = \n => any (\b => b.name.text == n.text) as
            in case filter (not . named) (par :: pos :: neToList root) ++ filter (not . named) [slots.count] of
              (x :: _) => refuse (memberAt ++ [AtKey "terms"]) (UnknownAttribute rel x.text NoNearest)
              [] =>
                if slots.owner.text /= m.relation.text then family (rp ++ [AtKey "slots"]) HierarchyMemberShape
                else case filter (\k' => not (elem k'.text rs)) (neToList key) of
                  [s] =>
                    if not (andB (all (\x => elem x ks) rs) (andB (length ks == S (length rs)) (length (nub rs) == length rs)))
                      then family (rp ++ [AtKey "root"]) HierarchyNotKeyedByRoot
                    else if length (nub (rs ++ [s.text, par.text, pos.text, slots.count.text])) /= length rs + 4
                      then family (rp ++ [AtKey "member"]) HierarchyMemberShape
                    else case (all (callerNatural as) (the (List Name) [s, par, pos]), countedFromZero as slots.count) of
                      (True, Found z) => decided z rel s par pos
                      _ => family (rp ++ [AtKey "slots"]) HierarchySlotsMiswritten
                  _ => family (rp ++ [AtKey "root"]) HierarchyNotKeyedByRoot
          _ => family (rp ++ [AtKey "member"]) HierarchyMemberShape
        _ => refuse (memberAt ++ [AtKey "relation"]) (NotImplemented HierarchyOverOtherThanInsertOnly)
  where
    rp : JsonPath
    rp = p ++ [AtKey "rule"]
    memberAt : JsonPath
    memberAt = rp ++ [AtKey "member"]
    refuse : JsonPath -> RefusalKind -> Outcome (Decided r)
    refuse at k = Refused (MkNonEmpty (refuseAt at k) [])
    family : JsonPath -> FamilyRule -> Outcome (Decided r)
    family at k = refuse at (FamilyRefused c k)
    -- a side over the hierarchy's relation: the root's attributes, then `rest`
    rooted : List TermDesc -> NonEmpty TermDesc
    rooted rest = MkNonEmpty (TermAttribute root.neHead) (map TermAttribute root.neTail ++ rest)
    -- one set-wise law of the hierarchy, its sides resolved as an inclusion's are (sideCheck, sidesAlignRefusals) and
    -- decided into its keyed probes (Check.Schema.SetWise)
    setWise : SetWiseLaw -> SideDesc -> SideDesc -> Verdict SetWiseInclusion
    setWise law f t = case (sideCheck declared layers c memberAt f, sideCheck declared layers c memberAt t) of
      (SideOk fs, SideOk ts) => case sidesAlignRefusals refs memberAt fs ts of
        [] => checkSetWise kl (MkDeclPath DeclConstraint c) law refs memberAt fs ts
        (x :: xs) => Declined (MkNonEmpty x xs)
      (x, y) => case sideRefusals x ++ sideRefusals y of
        (r0 :: more) => Declined (MkNonEmpty r0 more)
        [] => Declined (MkNonEmpty (refuseAt memberAt (FamilyRefused c HierarchyMemberShape)) [])
    -- the slots' key over the members, its entry's width checked as every declared key's (Check.Schema.Keys)
    slotKey : SideDesc -> Verdict (NonEmpty SideColumn, Selection)
    slotKey k = case sideCheck declared layers c memberAt k of
      SideRefused rs => Declined rs
      SideOk side => case (declaredKey kl refs rp OverBase side, side.rows) of
        (Accepted cols, SelectedRows sel) => Accepted (cols, sel)
        (Declined rs, _) => Declined rs
        (Accepted _, AllRows) => declinedAt memberAt (FamilyRefused c HierarchyMemberShape)
    -- the hierarchy's laws, `z` the integer text 0 its count starts at
    decided : IntegerText -> QualName -> Name -> Name -> Name -> Outcome (Decided r)
    decided z rel s par pos =
      let zero = ExprLiteral (ValueInteger z)
          isZero = \n => ExprCompare CompareEq (ExprField n) zero
          above = ExprCompare CompareGt (ExprField s) zero
          rowLaw = ExprOr (MkNonEmpty (ExprAnd (MkNonEmpty (isZero s) [isZero par, isZero pos]))
                                      [ExprAnd (MkNonEmpty above [ExprCompare CompareLt (ExprField par) (ExprField s)])])
          parentLaw = setWise HierarchyParentLaw (MkSide m.relation (rooted [TermAttribute par]) [above]) (MkSide m.relation (rooted [TermAttribute s]) [])
          gapless = setWise HierarchyGaplessLaw (MkSide m.relation (rooted [TermAttribute par, TermPred pos]) [above])
                            (MkSide m.relation (rooted [TermAttribute par, TermAttribute pos]) [above])
          key = slotKey (MkSide m.relation (rooted [TermAttribute par, TermAttribute pos]) [above])
          group = MkNonEmpty (root.neHead, root.neHead) (map (\x => (x, x)) root.neTail ++ [(par, s)])
          slotNames = MkNonEmpty root.neHead (root.neTail ++ [par, pos])
      in case bothVerdicts key (bothVerdicts parentLaw gapless) of
           Declined rs => Refused rs
           -- the slots' key's width checked (slotKey); its columns are the root's, the parent and the position
           Accepted ((_, sel), (pl, gl)) =>
             Done (DHierarchy (MkHierarchyAt rel c rp rowLaw slotNames sel.at (neMap rowTerm sel.conjuncts) group pos slots.count pl gl))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- An inclusion into an imported relation, decided here (Found) where its parent is one, every other inclusion left to
-- the local checks (Missing): a base relation's plain columns, each at a type within the one it names, naming exactly
-- the import's key, all of it (ReferencedOffKey otherwise), as a foreign key onto its publisher's key can; any other
-- shape is ImportNotHeld Constrained. Whether the publisher's relation is closed is the bundle's to decide
-- (Check.Published's references), where the publisher is known.
importReference : KeyTypes -> List (Nat, SchemaDesc) -> JsonPath -> SideDesc -> SideDesc -> Lookup (Outcome (Decided r))
importReference refs layers rp f t = case relationIn layers t.relation.text of
  Found (parent, pd) => case pd.definition of
    DefinitionImported key _ hd => Found (decide parent key hd)
    _ => Missing
  Missing => Missing
  where
    refuseOne : JsonPath -> RefusalKind -> Outcome (Decided r)
    refuseOne at k = Refused (neSingleton (refuseAt at k))

    plainNames : List TermDesc -> Lookup (List String)
    plainNames [] = Found []
    plainNames (TermAttribute n :: rest) = mapLookup (n.text ::) (plainNames rest)
    plainNames (_ :: _) = Missing

    decide : QualName -> NonEmpty Name -> NonEmpty AttributeDesc -> Outcome (Decided r)
    decide parent key hd = case relationIn layers f.relation.text of
      Missing => refuseOne (rp ++ [AtKey "from", AtKey "relation"]) (UnknownDeclaration DeclRelation f.relation.text NoNearest)
      Found (child, cd) => case (cd.definition, plainNames (neToList f.terms), plainNames (neToList t.terms), f.whereConjuncts, t.whereConjuncts) of
        (DefinitionBase _ _ attrs, Found (c0 :: cs), Found (p0 :: ps), [], []) =>
          let keyNames = map (.text) (neToList key)
              named = p0 :: ps
              childNames = c0 :: cs
              typeOfChild = \a => mapLookup (.type) (findFirst (\b => b.name.text == a) (neToList attrs))
              typeOfParent = \a => mapLookup (.type) (findFirst (\b => b.name.text == a) (neToList hd))
              mistyped = concatMap (\(c, k) => case (typeOfChild c, typeOfParent k) of
                           (Found ct, Found kt) => if typeWithin refs ct kt then [] else [refuseAt rp (InclusionDependencyTypes child parent c)]
                           (Missing, _) => [refuseAt (rp ++ [AtKey "from"]) (UnknownAttribute child c NoNearest)]
                           (_, Missing) => [refuseAt (rp ++ [AtKey "to"]) (UnknownAttribute parent k NoNearest)]) (zip childNames named) in
          if not (andB (length named == length keyNames) (andB (all (\k => elem k named) keyNames) (length (nub named) == length named)))
            then refuseOne (rp ++ [AtKey "to"]) (ImportNotHeld parent ReferencedOffKey)
          else if length childNames /= length named
            then refuseOne rp (InclusionDependencyArity (length childNames) (length named))
          else case mistyped of
            [] => Done (DImportReference child parent (zipNe (MkNonEmpty c0 cs) (MkNonEmpty p0 ps)))
            (x :: xs) => Refused (MkNonEmpty x xs)
        _ => refuseOne rp (ImportNotHeld parent Constrained)

-- Every constraint but a declared key, given every admitted declared key.
checkConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> List (Decided r)
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- Every constraint but a declared key, given every admitted declared key.
checkConstraint : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> List (Decided r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               -> (sequences : SchemaName -> List (String, Lookup SequenceAt)) -> SchemaName -> JsonPath -> ConstraintDesc
               -> Outcome (Decided r)
checkConstraint kl keys declared layers refs keyed sequences l p k =
  let rp = p ++ [AtKey "rule"]
      refuse : List Refusal -> Outcome (Decided r)
      refuse rs = case rs of { (x :: xs) => Refused (MkNonEmpty x xs); [] => ice (WasEmpty NoRefusal (SubjectNode p)) }
  in case k.rule of
    RuleKey s => checkKeyConstraint kl keys declared layers refs (MkQualName l k.name.text) p s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
    RuleInclusion f t => case importReference refs layers rp f t of
     Found decided => decided
     Missing => case (sideCheck declared layers (MkQualName l k.name.text) (rp ++ [AtKey "from"]) f,
=======
    RuleInclusion f t => case (sideCheck declared layers (MkQualName l k.name.text) (rp ++ [AtKey "from"]) f,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                               sideCheck declared layers (MkQualName l k.name.text) (rp ++ [AtKey "to"]) t) of
      (SideOk fs, SideOk ts) =>
        let aligned = sidesAlignRefusals refs rp fs ts in
        -- a parent whose paired accumulator an append moves is probed set-wise, after the write's appends
        if andB (andB (plainSide fs) (insertOnlyBase fs.desc)) (andB (andB (plainSide ts) (insertOnlyBase ts.desc)) (not (holdsAccumulator ts)))
          then nativeInclusion kl refs keyed rp fs ts aligned
          else case aligned of
            -- into a constant parent: the child's own CHECK (its members known at compile time), no probe
            [] => case memberOfConstant fs ts of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              Found member => Done (DTuple fs.relation.name (MkQualName l k.name.text) rp member)
              Missing => case checkSetWise kl (MkDeclPath DeclConstraint (MkQualName l k.name.text)) refs rp fs ts of
                Accepted sw => Done (DSetWise fs.relation.name ts.relation.name sw)
=======
              Found member => Done (DTuple fs.relation (MkQualName l k.name.text) rp member)
              Missing => case checkSetWise kl (MkDeclPath DeclConstraint (MkQualName l k.name.text)) SoleLaw refs rp fs ts of
                Accepted sw => Done (DSetWise fs.relation ts.relation sw)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              Found member => Done (DTuple fs.relation (MkQualName l k.name.text) rp member)
              Missing => case checkSetWise kl (MkDeclPath DeclConstraint (MkQualName l k.name.text)) SoleLaw refs rp fs ts of
                Accepted sw => Done (DSetWise fs.relation ts.relation sw)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              Found member => Done (DTuple fs.relation (MkQualName l k.name.text) rp member)
              Missing => case checkSetWise kl (MkDeclPath DeclConstraint (MkQualName l k.name.text)) SoleLaw refs rp fs ts of
                Accepted sw => Done (DSetWise fs.relation ts.relation sw)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                Declined rs => Refused rs
            rs => refuse rs
      (x, y) => refuse (sideRefusals x ++ sideRefusals y)
    RuleTuple r pr => case relationIn layers r.text of
      Missing => refuse [refuseAt (rp ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation r.text NoNearest)]
      Found (rel, rd) => case rd.definition of
        DefinitionDerived _ hd body _ =>
          let c = MkQualName l k.name.text in
          case checkDerivedTuple declared (\n => mapLookup snd (relationIn layers n.text)) (MkDeclPath DeclConstraint c) rel hd body rp pr of
            Declined rs => Refused rs
            Accepted ProvedByBody => Done (DProvedTuple rel)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            Accepted ProbedAtCommit => Done (DProbedTuple rel.name c (rp ++ [AtKey "predicate"]) pr)
        DefinitionBase _ _ _ =>
          let c = MkQualName l k.name.text in
          case rowLocalRefusals declared c rel (map fst (headingIn rd)) (rp ++ [AtKey "predicate"]) pr of
            [] => Done (DTuple rel.name c (rp ++ [AtKey "predicate"]) pr)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            Accepted ProbedAtCommit => Done (DProbedTuple rel c (rp ++ [AtKey "predicate"]) pr)
        DefinitionBase _ _ _ =>
          let c = MkQualName l k.name.text in
          case rowLocalRefusals declared c rel (map fst (headingIn rd)) (rp ++ [AtKey "predicate"]) pr of
            [] => Done (DTuple rel c (rp ++ [AtKey "predicate"]) pr)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            rs => refuse rs
        DefinitionImported _ _ _ => ice (Unproduced ShapeImportedColumn (SubjectNode p))
    RuleDenial _ => refuse [refuseAt rp (NotImplemented DenialConstraintDeclared)]
    -- a dense sequence owning a position: the relation's check decides the position by its order (positionOwners)
    RuleDenseSequence r a (SequencePosition _) => case relationIn layers r.text of
      Missing => refuse [refuseAt (rp ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation r.text NoNearest)]
      Found (rel, rd) => case rd.definition of
        DefinitionBase _ _ attrs => case findFirst (\b => b.name.text == a.text) (neToList attrs) of
          Found b => case b.writing of
            WritingPosition => Done (DDenseSequence rel a)
            _ => refuse [refuseAt (rp ++ [AtKey "writing"]) (PositionOwnership rel PositionOwnerOverUnpositioned)]
          Missing => refuse [refuseAt (rp ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]
        _ => refuse [refuseAt (rp ++ [AtKey "relation"]) (NotImplemented DenseSequenceOverDerivedOrImported)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a dense sequence its caller writes: its attribute a key of its base relation alone (no number twice), and each
    -- number above 0 held with its predecessor, the relation's own set-wise inclusion `R[pred a] ⊆ R[a]` (QTI-E1's
    -- gapless law), so its numbers are exactly 0 .. n - 1: checked at commit by one keyed seek of each arriving row's
    -- predecessor, O(k log n) for k rows, by the set-wise machinery every predecessor law takes
    RuleDenseSequence r a SequenceCaller => case relationIn layers r.text of
      Missing => refuse [refuseAt (rp ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation r.text NoNearest)]
      Found (rel, rd) => case rd.definition of
        DefinitionBase _ _ attrs => case findFirst (\(_, b) => b.name.text == a.text) (indexed (neToList attrs)) of
          Missing => refuse [refuseAt (rp ++ [AtKey "attribute"]) (UnknownAttribute rel a.text NoNearest)]
          Found (j, b) => if not (numbersByCaller refs.refinements b.writing b.type)
            then refuse [refuseAt (rp ++ [AtKey "attribute"]) (FamilyRefused (MkQualName l k.name.text) (DenseSequenceMiswritten a))]
            else
              let c = MkQualName l k.name.text
                  keyedAlone = any (\ks => neToList ks == [a.text]) (neMap (.text) (definedKey rd) :: map (.columns) (keyedOf keyed rel))
              in if not keyedAlone then refuse [refuseAt (rp ++ [AtKey "attribute"]) (FamilyRefused c (DenseSequenceUnkeyed a))]
                 else
                   let pos = the Bits32 (cast j)
                       number = MkSideColumn a.text pos b.type
                       child = MkResolvedSide rel rd (MkNonEmpty number []) AllRows
                                 (WithPredecessor (MkPredecessorSide (MkNonEmpty (ReadsPredecessor a.text pos) []) Refl))
                       parent = MkResolvedSide rel rd (MkNonEmpty number []) AllRows AttributesOnly
                   in case checkSetWise kl (MkDeclPath DeclConstraint c) SoleLaw refs rp child parent of
                        Accepted sw => Done (DSetWise rel rel sw)
                        Declined rs => Refused rs
        _ => refuse [refuseAt (rp ++ [AtKey "relation"]) (NotImplemented DenseSequenceOverDerivedOrImported)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    RuleSequence m slots w => case checkSequence typeEq layers (MkQualName l k.name.text) rp m slots w of
      Accepted sq => Done (DSequence sq)
      Declined rs => Refused rs
    RuleCounted m slots => case checkCounted typeEq layers (MkQualName l k.name.text) rp m slots of
      Accepted sq => Done (DSequence sq)
      Declined rs => Refused rs
    RuleFold family monoid step end =>
      case checkFold layers (sequences l) (MkQualName l k.name.text) rp family monoid step end of
        Accepted fd => Done (DFold fd)
        Declined rs => Refused rs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    _ => refuse [refuseAt rp (NotImplemented ConstraintOtherThanKeyOrInclusion)]
=======
    RuleHierarchy m slots root w => checkHierarchy kl declared layers refs (MkQualName l k.name.text) p m slots root w
    RuleFirstWriterWinsKey _ => refuse [refuseAt rp (NotImplemented ConstraintOtherThanKeyOrInclusion)]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    RuleHierarchy m slots root w => checkHierarchy kl declared layers refs (MkQualName l k.name.text) p m slots root w
    RuleFirstWriterWinsKey _ => refuse [refuseAt rp (NotImplemented ConstraintOtherThanKeyOrInclusion)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    RuleHierarchy m slots root w => checkHierarchy kl declared layers refs (MkQualName l k.name.text) p m slots root w
    RuleFirstWriterWinsKey _ => refuse [refuseAt rp (NotImplemented ConstraintOtherThanKeyOrInclusion)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The relations a constraint's rule names, each at its node under the rule.
-- The relations a constraint's rule names on its sides, each at its node under the rule (a denial's body is refused
-- NotImplemented, whatever it reads).
ruleRelations : ConstraintRuleDesc -> List (JsonPath, Name)
ruleRelations (RuleKey s) = [([AtKey "side", AtKey "relation"], s.relation)]
ruleRelations (RuleInclusion f t) = [([AtKey "from", AtKey "relation"], f.relation), ([AtKey "to", AtKey "relation"], t.relation)]
ruleRelations (RuleTuple r _) = [([AtKey "relation"], r)]
ruleRelations (RuleDenial _) = []
ruleRelations (RuleFirstWriterWinsKey r) = [([AtKey "relation"], r)]
ruleRelations (RuleDenseSequence r _ _) = [([AtKey "relation"], r)]
ruleRelations (RuleSequence m _ _) = [([AtKey "member", AtKey "relation"], m.relation)]
ruleRelations (RuleHierarchy m _ _ _) = [([AtKey "member", AtKey "relation"], m.relation)]
ruleRelations (RuleFold _ _ s e) = [([AtKey "step", AtKey "relation"], s.relation), ([AtKey "end", AtKey "relation"], e.relation)]
ruleRelations (RuleCounted m _) = [([AtKey "member", AtKey "relation"], m.relation)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- One side of a constraint naming an imported relation, refused there.
importSide : List (Nat, SchemaDesc) -> JsonPath -> (JsonPath, Name) -> List Refusal
importSide layers p (at, n) = case relationIn layers n.text of
  Found (q, rd) => case rd.definition of
    DefinitionImported _ _ _ => [refuseAt (p ++ [AtKey "rule"] ++ at) (ImportNotHeld q Constrained)]
    _ => []
  Missing => []

-- A constraint over an imported relation, refused at each side naming one (ImportNotHeld Constrained): its rows are
-- its publisher's, so no constraint of this installation holds over them, but an inclusion into one (importReference).
importSideRefusals : List (Nat, SchemaDesc) -> JsonPath -> ConstraintRuleDesc -> List Refusal
importSideRefusals layers p (RuleInclusion f _) =
  -- an inclusion into an import is the reference importReference decides; one out of an import is refused at its child
  importSide layers p ([AtKey "from", AtKey "relation"], f.relation)
importSideRefusals layers p rule = concatMap (importSide layers p) (ruleRelations rule)

-- Every constraint, in declaration order: one over an imported relation refused at its sides, its declared keys first
-- decided (Keys), then every other constraint given the admitted ones.
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
checkConstraints : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> List RefinementDesc -> List (Layered ConstraintDesc) -> List (Outcome (Decided r))
=======
checkConstraints : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> List (Layered ConstraintDesc) -> List (Outcome (Decided r))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
checkConstraints : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> List (Layered ConstraintDesc) -> List (Outcome (Decided r))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- A constraint over an imported relation, refused at each side naming one (ImportNotHeld Constrained): its rows are
-- its publisher's, so no constraint of this installation holds over them.
importSideRefusals : List (Nat, SchemaDesc) -> JsonPath -> ConstraintRuleDesc -> List Refusal
importSideRefusals layers p rule = concatMap one (ruleRelations rule)
  where
    one : (JsonPath, Name) -> List Refusal
    one (at, n) = case relationIn layers n.text of
      Found (q, rd) => case rd.definition of
        DefinitionImported _ _ _ => [refuseAt (p ++ [AtKey "rule"] ++ at) (ImportNotHeld q Constrained)]
        _ => []
      Missing => []

-- Every constraint, in declaration order: one over an imported relation refused at its sides, its declared keys first
-- decided (Keys), then every other constraint given the admitted ones.
checkConstraints : (0 kl : KeyLimits) -> SourceKeys -> DeclaredNames -> List (Nat, SchemaDesc) -> KeyTypes -> List (Layered ConstraintDesc) -> List (Outcome (Decided r))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkConstraints kl keys declared layers refs cs =
  let firstPass = map (\c => case importSideRefusals layers c.lPath c.lDesc.rule of
                         (x :: xs) => Left (Refused (MkNonEmpty x xs))
                         [] => case c.lDesc.rule of
                           RuleKey side => Left (checkKeyConstraint kl keys declared layers refs (MkQualName c.lLayer c.lDesc.name.text) c.lPath side)
                           _ => Right c) cs
      keyed = concatMap (\x => case x of { Left (Done d) => [d]; _ => [] }) firstPass
      -- each layer's sequences, by name, each with its verdict: what a fold of the layer names as its family
      sequences = \l => concatMap (\c => case c.lDesc.rule of
                      RuleSequence m slots w =>
                        if c.lLayer == l
                          then [(c.lDesc.name.text, case checkSequence typeEq layers (MkQualName c.lLayer c.lDesc.name.text) (c.lPath ++ [AtKey "rule"]) m slots w of
                                                     Accepted sq => Found sq
                                                     Declined _ => Missing)]
                          else []
                      RuleCounted m slots =>
                        if c.lLayer == l
                          then [(c.lDesc.name.text, case checkCounted typeEq layers (MkQualName c.lLayer c.lDesc.name.text) (c.lPath ++ [AtKey "rule"]) m slots of
                                                     Accepted sq => Found sq
                                                     Declined _ => Missing)]
                          else []
                      _ => []) cs
  in map (\x => case x of
             Left o => o
             Right c => checkConstraint kl keys declared layers refs keyed sequences c.lLayer c.lPath c.lDesc) firstPass

--------------------------------------------------------------------------------
-- Assembly: the header, then the relations over it, then their keys, uniques and inclusions over the relations
--------------------------------------------------------------------------------

vectOfLength : (n : Nat) -> List a -> Outcome (Vect n a)
vectOfLength Z [] = Done []
vectOfLength (S n) (x :: xs) = mapOutcome (x ::) (vectOfLength n xs)
vectOfLength _ _ = ice (LengthsDiffer PairTableSlots WholeInstallation)

countsOf : (DeclKind -> List Named) -> Counts
countsOf nm =
  MkCounts (length (nm DeclSchema)) (length (nm DeclRefinement)) (length (nm DeclEnumeration)) (length (nm DeclSum))
           (length (nm DeclRelation)) (length (nm DeclConstraint)) (length (nm DeclLockGroup)) (length (nm DeclFunction))
           (length (nm DeclClaims)) (length (nm DeclQuery)) (length (nm DeclUpdateProgram)) (length (nm DeclPrincipal))
           (length (nm DeclLoginRole)) (length (nm DeclEndpoint)) (length (nm DeclFlow))
           (length (nm DeclPsqlLogin)) (length (nm DeclWatch)) (length (nm DeclPublication)) (length (nm DeclSnapshot))

namesOf : (nm : DeclKind -> List Named) -> KindTables (countsOf nm) Named
namesOf nm =
  MkKindTables (vectOf (nm DeclSchema)) (vectOf (nm DeclRefinement)) (vectOf (nm DeclEnumeration)) (vectOf (nm DeclSum))
               (vectOf (nm DeclRelation)) (vectOf (nm DeclConstraint)) (vectOf (nm DeclLockGroup)) (vectOf (nm DeclFunction))
               (vectOf (nm DeclClaims)) (vectOf (nm DeclQuery)) (vectOf (nm DeclUpdateProgram)) (vectOf (nm DeclPrincipal))
               (vectOf (nm DeclLoginRole)) (vectOf (nm DeclEndpoint)) (vectOf (nm DeclFlow)) (vectOf (nm DeclPsqlLogin))
               (vectOf (nm DeclWatch)) (vectOf (nm DeclPublication)) (vectOf (nm DeclSnapshot))

-- A native inclusion over the relations' slots.
record NativeAt (h : EnvBase) (rels : Vect h.roster.counts.nRelations (RelEntry h)) where
  constructor MkNativeAt
  constraint : Fin h.roster.counts.nConstraints
  child : Fin h.roster.counts.nRelations
  parent : Fin h.roster.counts.nRelations
  pairs : NonEmpty (Fin (Arity (index child rels).heading), Fin (Arity (index parent rels).heading))
  unique : Bool

buildPer : (rels : Vect m (RelEntry h))
        -> ((i : Fin m) -> List (UniqueEntry (Fin (Arity (index i rels).heading)) (Fin h.roster.counts.nConstraints)))
        -> PerRel h rels
buildPer [] _ = PNil
buildPer (e :: es) f = PCons (f FZ) (buildPer es (\i => f (FS i)))

-- The references onto relation i that need a UNIQUE on exactly their target: a native inclusion onto i whose target
-- holds a key and whose UNIQUE can be built.
referencesOnto : (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> List (NativeAt h rels) -> (i : Fin h.roster.counts.nRelations)
              -> List (Fin h.roster.counts.nConstraints, NonEmpty (Fin (Arity (index i rels).heading)))
referencesOnto rels natives i = concatMap onto natives
  where
    onto : NativeAt h rels -> List (Fin h.roster.counts.nConstraints, NonEmpty (Fin (Arity (index i rels).heading)))
    onto (MkNativeAt k _ p pairs unique) = case decEq p i of
      No _ => []
      Yes prf =>
        let side = replace {p = \x => NonEmpty (Fin (Arity (index x rels).heading))} prf (neMap parentOf pairs) in
        if not unique then [] else case targetKeyOf (index i rels).primary (keyeds (index i rels)) side of
          NoKey => []
          _ => [(k, side)]

-- Whether a native inclusion lies on a cycle of the native inclusion graph (child to parent) through another relation:
-- its parent reaches its child through native inclusions. A call founding a new pair inserts each side by its own
-- statement, so a FOREIGN KEY checked at each statement's end refuses the first side whatever the second holds; an
-- inclusion onto its own relation is met by one statement's rows.
onCycle : List (NativeAt h rels) -> NativeAt h rels -> Bool
onCycle natives n = andB (not (n.child == n.parent)) (reaches (S (length natives)) [n.parent] [])
  where
    reaches : Nat -> List (Fin h.roster.counts.nRelations) -> List (Fin h.roster.counts.nRelations) -> Bool
    reaches _ [] _ = False
    reaches Z _ _ = False
    reaches (S fuel) (x :: xs) seen =
      if x == n.child then True
      else if elem x seen then reaches fuel xs seen
      else reaches fuel (xs ++ map (.parent) (filter (\m => m.child == x) natives)) (x :: seen)

-- A native inclusion's enforcement: a FOREIGN KEY at each statement on the index it lands on, or a probe at commit
-- where it lands on none, or lies on a cycle of native inclusions (onCycle: each side of a new pair is written by its
-- own statement, and the probe at the call's end reads both).
enforcementAt : (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> (us : PerRel h rels) -> List (NativeAt h rels)
             -> (n : NativeAt h rels) -> RawEnforcement (neToList (index n.parent rels).primary) (uniquesAt us n.parent) (parentSlots n.pairs)
enforcementAt rels us natives n =
  if onCycle natives n then RAtCommit
  else case nativeIndexOf (index n.parent rels).primary (uniquesAt us n.parent) (neMap parentOf n.pairs) of
    Found ni => RImmediate ni
    Missing => RAtCommit

-- A native inclusion's raw form: its target among its parent's keys and its enforcement, each decided once over the
-- relations' slots.
nativeRaw : (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> (us : PerRel h rels) -> List (NativeAt h rels) -> NativeAt h rels
         -> RawInclusion h rels us
nativeRaw rels us natives n =
  RNative n.child n.parent n.pairs
    (targetKeyOf (index n.parent rels).primary (keyeds (index n.parent rels)) (neMap parentOf n.pairs))
    (enforcementAt rels us natives n)

-- What the constraint check decided, with each constraint's slot.
record DecidedAt (h : EnvBase) where
  constructor MkDecidedAt
  slot : Fin h.roster.counts.nConstraints
  decided : Decided h.roster
  disclosure : Disclosure

-- A relation's declared keys over its slots, in declaration order, each with its enforcing index.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
declaredOf : (h : EnvBase) -> List (DecidedAt h) -> (name : String) -> (d : RelDraft h)
=======
declaredOf : (h : EnvBase) -> List (DecidedAt h) -> (name : QualName) -> (d : RelDraft h)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
declaredOf : (h : EnvBase) -> List (DecidedAt h) -> (name : QualName) -> (d : RelDraft h)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
declaredOf : (h : EnvBase) -> List (DecidedAt h) -> (name : QualName) -> (d : RelDraft h)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          -> Outcome (List (Keyed (Fin (Arity d.heading)) (Fin h.roster.counts.nConstraints), Enforcer (Fin h.roster.counts.nConstraints)))
declaredOf h decided name d =
  mapOutcome (enforcersOf d.primary)
    (outcomes (concatMap (\x => case x.decided of
       DKey r cols _ => if r == name then [mapOutcome (\cs => MkKeyed x.slot cs) (slotsOfNames d.heading cols)] else []
       _ => []) decided))

-- A relation's declared keys whose last term is an overlap, over its slots, in declaration order.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
overlapKeysOf : (h : EnvBase) -> List (DecidedAt h) -> (name : String) -> (d : RelDraft h)
=======
overlapKeysOf : (h : EnvBase) -> List (DecidedAt h) -> (name : QualName) -> (d : RelDraft h)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
overlapKeysOf : (h : EnvBase) -> List (DecidedAt h) -> (name : QualName) -> (d : RelDraft h)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
overlapKeysOf : (h : EnvBase) -> List (DecidedAt h) -> (name : QualName) -> (d : RelDraft h)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             -> Outcome (List (OverlapKeyed (Fin (Arity d.heading)) (Fin h.roster.counts.nConstraints)))
overlapKeysOf h decided name d =
  outcomes (concatMap (\x => case x.decided of
    DOverlapKey r eq p => if r == name
      then [andThen (slotsOfNames d.heading eq) (\es => mapOutcome (MkOverlapKeyed x.slot es) (slotOf d.heading p))]
      else []
    _ => []) decided)

-- The native inclusions over the relations' slots.
nativesOf : (h : EnvBase) -> Declarations -> (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> List (DecidedAt h)
         -> Outcome (List (NativeAt h rels))
nativesOf h ds rels decided = outcomes (concatMap one decided)
  where
    pairsAt : (ci : Fin h.roster.counts.nRelations) -> (pi : Fin h.roster.counts.nRelations) -> NonEmpty (String, String)
           -> Outcome (NonEmpty (Fin (Arity (index ci rels).heading), Fin (Arity (index pi rels).heading)))
    pairsAt ci pi (MkNonEmpty (f0, t0) rest) =
      andThen (slotOf (index ci rels).heading f0) (\a =>
      andThen (slotOf (index pi rels).heading t0) (\b =>
      mapOutcome (MkNonEmpty (a, b))
        (outcomes (map (\(f, t) => andThen (slotOf (index ci rels).heading f) (\fa =>
                           mapOutcome (\tb => (fa, tb)) (slotOf (index pi rels).heading t))) rest))))

    one : DecidedAt h -> List (Outcome (NativeAt h rels))
    one x = case x.decided of
      DKey _ _ _ => []
      DOverlapKey _ _ _ => []
      DSetWise _ _ _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
      DImportReference _ _ _ => []
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      DTuple _ _ _ _ => []
      DDenseSequence _ _ => []
      DProvedTuple _ => []
      DProbedTuple _ _ _ _ => []
      DPartialKey _ _ _ _ _ => []
      DFold _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      -- a sequence's member group onto its owner's primary key: a native inclusion onto a key
      DSequence sq =>
        [andThen (relationSlot h ds sq.member.name) (\ci => andThen (relationSlot h ds sq.owner.name) (\pi =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      DHierarchy _ => []
      -- a sequence's member group onto its owner's primary key: a native inclusion onto a key
      DSequence sq =>
        [andThen (relationSlot h ds sq.member) (\ci => andThen (relationSlot h ds sq.owner) (\pi =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           mapOutcome (\ps => MkNativeAt x.slot ci pi ps True) (pairsAt ci pi sq.group)))]
      DNative c p pairs unique =>
        [andThen (relationSlot h ds c) (\ci => andThen (relationSlot h ds p) (\pi =>
           mapOutcome (\ps => MkNativeAt x.slot ci pi ps unique) (pairsAt ci pi pairs)))]

-- Each constraint's entry over the relations, its uniques and its own slot.
constraintEntries : (h : EnvBase) -> (TypeResolver h.roster) -> (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> (us : PerRel h rels)
                 -> Declarations -> List (DecidedAt h) -> List (NativeAt h rels) -> Outcome (List (ConstraintEntry h rels us))
constraintEntries h res rels us ds decided natives = outcomes (map one decided)
  where
    relQ : Fin h.roster.counts.nRelations -> QualName
    relQ ri = (index ri h.names.relations).namedName

    -- an attribute's slot at the plane's type, its type proved (the fold's check decided both)
    planeSlot : (e : RelEntry h) -> (t : (ScalarTy h.roster)) -> String -> Outcome (PlaneSlot e t)
    planeSlot e t a = andThen (slotOf e.heading a) (\j => case decEq (attributeTy (atSlot (attributes e.heading) j)) t of
      Yes prf => Done (MkPlaneSlot j prf)
      No _ => ice (Mistyping (TwoHeadings WholeInstallation)))
    orderingAt : (e : RelEntry h) -> OrderingAt -> Outcome (RawOrdering e)
    orderingAt e (PositionAt a) = mapOutcome RPositioned (planeSlot e TyNatural a)
    orderingAt _ CountedAt = Done RCounted
    stepAt : (e : RelEntry h) -> (t : (ScalarTy h.roster)) -> StepAt m -> Outcome (RawStep e m t)
    stepAt _ _ StepOne = Done RStepOne
    stepAt e t (StepValue rd a) = mapOutcome (RStepValue rd) (planeSlot e t a.text)
    pairAt : (e : RelEntry h) -> (t : (ScalarTy h.roster)) -> PairAt -> Outcome (RawPair e t)
    pairAt _ _ PairNone = Done RPairNone
    pairAt e t (PairOf b a) = andThen (planeSlot e t b.text) (\pb => mapOutcome (RPairOf pb) (planeSlot e t a.text))
    -- a tuple constraint's entry, its predicate typed over its relation's heading: a table's CHECK, or a derived
    -- relation's commit-time probe
    tupleEntry : ((ri : Fin h.roster.counts.nRelations) -> TupleCheck (index ri rels).heading -> RawConstraint h rels us)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              -> Disclosure -> String -> QualName -> JsonPath -> ExprDesc -> Outcome (ConstraintEntry h rels us)
=======
              -> Disclosure -> QualName -> QualName -> JsonPath -> ExprDesc -> Outcome (ConstraintEntry h rels us)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              -> Disclosure -> QualName -> QualName -> JsonPath -> ExprDesc -> Outcome (ConstraintEntry h rels us)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              -> Disclosure -> QualName -> QualName -> JsonPath -> ExprDesc -> Outcome (ConstraintEntry h rels us)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    tupleEntry raw dis r c at pr = andThen (relationSlot h ds r) (\ri =>
      mapOutcome (\t => MkConstraintEntry (raw ri t) dis)
        (typeRowPredicate res (MkTermFaults (\a => UnknownAttribute (relQ ri) a NoNearest) (TupleNotRowLocal c)) (relQ ri)
           (index ri rels).heading (MkDeclPath DeclConstraint c) (PredicateNode at pr)))

    one : DecidedAt h -> Outcome (ConstraintEntry h rels us)
    one x = case x.decided of
      DKey r _ hold => andThen (relationSlot h ds r) (\ri =>
        case slotWhere (\(kd, _) => kd.decl == x.slot) (index ri rels).declared of
          Found ki => Done (MkConstraintEntry (RKey ri ki hold) x.disclosure)
          Missing => ice (Missed (LookupMember MKey (SubjectRelation (index ri h.names.relations).namedName))))
      DOverlapKey r _ _ => andThen (relationSlot h ds r) (\ri =>
        case slotWhere (\k => k.decl == x.slot) (index ri rels).overlapKeys of
          Found ki => Done (MkConstraintEntry (ROverlapKey ri ki) x.disclosure)
          Missing => ice (Missed (LookupMember MOverlapKey (SubjectRelation (index ri h.names.relations).namedName))))
      DNative _ _ _ _ => case findFirst (\n => n.constraint == x.slot) natives of
        Found n => Done (MkConstraintEntry (RInclusion (nativeRaw rels us natives n)) x.disclosure)
        Missing => ice (Missed (LookupMember MInclusion WholeInstallation))
      DSetWise c p sw => andThen (relationSlot h ds c) (\ci => andThen (relationSlot h ds p) (\pi =>
        Done (MkConstraintEntry (RInclusion (RSetWise ci pi sw)) x.disclosure)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
      DImportReference c p pairs => andThen (relationSlot h ds c) (\ci => andThen (relationSlot h ds p) (\pi =>
        let pairSlot = \(a, b) => andThen (slotOf (index ci rels).heading a) (\fa => mapOutcome (\tb => (fa, tb)) (slotOf (index pi rels).heading b)) in
        andThen (pairSlot pairs.neHead) (\p0 =>
        mapOutcome (\ps => MkConstraintEntry (RImportReference ci pi (MkNonEmpty p0 ps)) x.disclosure) (outcomes (map pairSlot pairs.neTail)))))
      DTuple r c at pr => tupleEntry RTuple x.disclosure r c at pr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      DDenseSequence r a => andThen (relationSlot h ds r.name) (\ri =>
        mapOutcome (\c => MkConstraintEntry (RDenseSequence ri c) x.disclosure) (slotOf (index ri rels).heading a.text))
      DProvedTuple r => mapOutcome (\ri => MkConstraintEntry (RProvedTuple ri) x.disclosure) (relationSlot h ds r.name)
=======
      DDenseSequence r a => andThen (relationSlot h ds r) (\ri =>
        mapOutcome (\c => MkConstraintEntry (RDenseSequence ri c) x.disclosure) (slotOf (index ri rels).heading a.text))
      DProvedTuple r => mapOutcome (\ri => MkConstraintEntry (RProvedTuple ri) x.disclosure) (relationSlot h ds r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      DDenseSequence r a => andThen (relationSlot h ds r) (\ri =>
        mapOutcome (\c => MkConstraintEntry (RDenseSequence ri c) x.disclosure) (slotOf (index ri rels).heading a.text))
      DProvedTuple r => mapOutcome (\ri => MkConstraintEntry (RProvedTuple ri) x.disclosure) (relationSlot h ds r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      DTuple r c at pr => tupleEntry RTuple x.disclosure r c at pr
      DDenseSequence r a => andThen (relationSlot h ds r) (\ri =>
        mapOutcome (\c => MkConstraintEntry (RDenseSequence ri c) x.disclosure) (slotOf (index ri rels).heading a.text))
      DProvedTuple r => mapOutcome (\ri => MkConstraintEntry (RProvedTuple ri) x.disclosure) (relationSlot h ds r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      DProbedTuple r c at pr => tupleEntry RProbedTuple x.disclosure r c at pr
      DPartialKey r cols c at sel => andThen (relationSlot h ds r) (\ri =>
        andThen (slotsOfNames (index ri rels).heading cols) (\cs =>
          mapOutcome (\t => MkConstraintEntry (RPartialKey ri cs t) x.disclosure)
            (typeRowPredicate res (MkTermFaults (\a => UnknownAttribute (relQ ri) a NoNearest) (TupleNotRowLocal c)) (relQ ri)
               (index ri rels).heading (MkDeclPath DeclConstraint c) (ConjunctArray at sel))))
      DSequence sq => case findFirst (\n => n.constraint == x.slot) natives of
        Missing => ice (Missed (LookupMember MInclusion WholeInstallation))
        Found n => andThen (orderingAt (index n.child rels) sq.ordering) (\p =>
          mapOutcome (\c => MkConstraintEntry
                              (RSequence n.child n.parent p c n.pairs
                                 (targetKeyOf (index n.parent rels).primary (keyeds (index n.parent rels)) (neMap parentOf n.pairs))
                                 (enforcementAt rels us natives n))
                              x.disclosure)
            (planeSlot (index n.parent rels) TyNatural sq.count))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      DFold fd => case lookupKind DeclConstraint fd.family ds of
        Missing => ice (Missed (LookupKind DeclConstraint))
        Found fam => andThen (finOf h.roster.counts.nConstraints fam.dSlot) (\fi =>
          andThen (relationSlot h ds fd.sequence.member.name) (\mi => andThen (relationSlot h ds fd.sequence.owner.name) (\oi =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      DHierarchy hy => andThen (relationSlot h ds hy.relation) (\ri =>
        let faults = MkTermFaults (\a => UnknownAttribute (relQ ri) a NoNearest) (TupleNotRowLocal hy.constraint)
            path = MkDeclPath DeclConstraint hy.constraint
            pairSlots : (Name, Name) -> Outcome (Fin (Arity (index ri rels).heading), Fin (Arity (index ri rels).heading))
            pairSlots = \(m, o) => andThen (slotOf (index ri rels).heading m.text) (\a => mapOutcome (\b => (a, b)) (slotOf (index ri rels).heading o.text))
            g0 = hy.group.neHead
            gs = hy.group.neTail in
        andThen (typeRowPredicate res faults (relQ ri) (index ri rels).heading path (PredicateNode hy.rowAt hy.rowLaw)) (\rows =>
        andThen (slotsOfNames (index ri rels).heading (neMap (.text) hy.slots)) (\sl =>
        andThen (typeRowPredicate res faults (relQ ri) (index ri rels).heading path (ConjunctArray hy.membersAt hy.members)) (\mem =>
        andThen (pairSlots g0) (\p0 => andThen (outcomes (map pairSlots gs)) (\ps =>
        andThen (planeSlot (index ri rels) TyNatural hy.position.text) (\pos =>
          mapOutcome (\cnt => MkConstraintEntry (RHierarchy ri rows sl mem (MkNonEmpty p0 ps) pos cnt hy.parentLaw hy.gapless) x.disclosure)
            (planeSlot (index ri rels) TyNatural hy.count.text))))))))
      DFold fd => case lookupKind DeclConstraint fd.family ds of
        Missing => ice (Missed (LookupKind DeclConstraint))
        Found fam => andThen (finOf h.roster.counts.nConstraints fam.dSlot) (\fi =>
          andThen (relationSlot h ds fd.sequence.member) (\mi => andThen (relationSlot h ds fd.sequence.owner) (\oi =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          andThen (stepAt (index mi rels) fd.plane fd.step) (\st =>
          andThen (pairAt (index mi rels) fd.plane fd.pair) (\pr =>
          mapOutcome (\e => MkConstraintEntry (RFold fi mi oi fd.monoid fd.plane fd.admits st pr e) x.disclosure)
            (planeSlot (index oi rels) fd.plane fd.end.text))))))
--------------------------------------------------------------------------------
-- The other tables
--------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- An enumeration's meta (its order and its label count) and its labels in their declared order, as many as the meta counts.
enumMetaOf : EnumerationDesc -> (m : EnumMeta ** Vect m.labelCount Name)
enumMetaOf e = case e.values of
  ValuesOrdered xs => (MkEnumMeta Ordered (length xs) ** fromList xs)
  ValuesUnordered xs => (MkEnumMeta Unordered (length xs) ** fromList xs)

-- Each enumeration's labels, indexed by its own meta.
labelsOf : (ps : Vect n (m : EnumMeta ** Vect m.labelCount Name)) -> PerVect (\m => Vect m.labelCount Name) (map DPair.fst ps)
labelsOf [] = PNil
labelsOf ((_ ** v) :: ps) = PCons v (labelsOf ps)
=======
-- An enumeration's meta (its order and its label count less one) and its labels in their declared order.
enumMetaOf : EnumerationDesc -> (EnumMeta, NonEmpty Name)
enumMetaOf e = case e.values of
  ValuesOrdered xs => (MkEnumMeta Ordered (length xs.neTail), xs)
  ValuesUnordered xs => (MkEnumMeta Unordered (length xs.neTail), xs)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A refinement's range as its description states it (pass 0, syntactic): over the base PostgreSQL ranges, or none.
refinementRangeOf : RefinementDesc -> RefinementRange
refinementRangeOf r = case descRangeBase r.base of
  IsRangeBase b => RangesOver b
  NotRangeBase => NotRangeable

||| Whether a refinement's `=` is leakproof, read off its base: PostgreSQL compares a refinement value by its base type's
||| operator, so it is the base's (Scalar.Registry.leakproofCmp for a built-in base; a text's and a bytea's are texteq and
||| byteaeq, an enumeration's enum_eq; a refinement of a refinement that one's, the chain no longer than the refinements).
refinementEqLeakproofOf : List RefinementDesc -> RefinementDesc -> Bool
refinementEqLeakproofOf refs r = go (length refs) r.base
  where
    go : Nat -> TypeDesc -> Bool
    go _ (TypeScalar k) = leakproofCmp {r = EmptyRoster} (kindTy k)
    go _ (TypeText _ _) = True
    go _ (TypeBytea _ _) = True
    go _ (TypeEnum _ _) = True
    go Z (TypeRefinement _) = False
    go (S k) (TypeRefinement n) = case findFirst (\x => x.name.text == n.text) refs of
      Found x => go k x.base
      Missing => False
    go _ _ = False

-- A sum's arms as the env holds them: each tag with its fields' types.
sumArmsOf : NonEmpty (Name, List (Name, Typed r)) -> NonEmpty (SumArm r)
sumArmsOf = neMap (\(t, fs) => MkSumArm t.text (map (\(n, x) => (n.text, x.ty)) fs))

-- Each refinement's signature, with its check over the signature's base.
splitRefinements : Vect n (RefinementEntry r) -> (sigs : Vect n (RefinementSig r) ** PerVect (\g => RefinementCheck g.baseTy) sigs)
splitRefinements [] = ([] ** PNil)
splitRefinements (MkRefinementEntry b i y _ c :: rs) =
  let (sigs ** cs) = splitRefinements rs in (MkRefinementSig b (if i then EqualityIsIdentity else EqualityNotIdentity) y :: sigs ** PCons c cs)

-- Each meta's entries as a vector of its own count, from lists in the metas' order.
perOf : (len : m -> Nat) -> (ms : Vect n m) -> List (NonEmpty a) -> Outcome (PerVect (\x => Vect (S (len x)) a) ms)
perOf _ [] [] = Done PNil
perOf len (x :: xs) (MkNonEmpty y ys :: rest) = andThen (vectOfLength (len x) ys) (\v => mapOutcome (PCons (y :: v)) (perOf len xs rest))
perOf _ _ _ = ice (LengthsDiffer PairTableSlots WholeInstallation)

-- A function's signature decided at its node: each argument's and its result's types refused at their nodes, a
-- relation result's attributes each an author's name, none twice.
functionSigOf : TypeNames r -> Layered FnDesc -> Outcome (FunctionSig r)
functionSigOf tn x =
  let p = x.lPath
      q = MkQualName x.lLayer x.lDesc.name.text
      typedAt : JsonPath -> (Nat, AttributeDesc) -> Outcome (String, (ScalarTy r))
      typedAt = \at, (j, a) => mapOutcome (\t => (a.name.text, t.ty)) (typeOf tn (p ++ at ++ [AtIndex j, AtKey "type"]) a.type)
  in andThen (outcomes (map (typedAt [AtKey "args"]) (indexed x.lDesc.args))) (\as => case x.lDesc.returns of
       ReturnsScalar t => mapOutcome (\r => MkFunctionSig as (ReturnsScalarTy r.ty)) (typeOf tn (p ++ [AtKey "returns", AtKey "type"]) t)
       ReturnsRelation hd _ =>
         let hp = p ++ [AtKey "returns", AtKey "heading"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             names = concatMap (\(j, a) => userNameAt (hp ++ [AtIndex j, AtKey "name"]) a.name.text) (neIndexed hd)
=======
             names = concatMap (\(j, a) => userNameAt (hp ++ [AtIndex j, AtKey "name"]) a.name) (neIndexed hd)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             names = concatMap (\(j, a) => userNameAt (hp ++ [AtIndex j, AtKey "name"]) a.name) (neIndexed hd)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
             names = concatMap (\(j, a) => userNameAt (hp ++ [AtIndex j, AtKey "name"]) a.name) (neIndexed hd)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         in closeWith (refusing names) (andThen (outcomes (map (typedAt [AtKey "returns", AtKey "heading"]) (neIndexed hd))) (\hs =>
              case mapLookup (.attrs) (attributesNamed hs) of
                Found attrs => case mkHeading attrs of
                  HeadingOk h _ => Done (MkFunctionSig as (ReturnsRows h))
                  AttributeTwice u => Refused (MkNonEmpty (refuseAt hp (DuplicateAttribute q (attrNameText u))) [])
                Missing => ice (Unadmitted (AdmittedName (SubjectNode hp))))))

-- A lock group, its key typed and its retention checked: an erasable group's identity names a refinement typing exactly
-- one column of its key, its eraser a declared principal, and its first insert is not its only one.
lockGroupOf : TypeNames r -> Layered LockGroupDesc -> Outcome (LockGroupEntry r)
lockGroupOf sc (MkLayered layer p g) =
  andThen (typedKey (neIndexedNe g.key)) $ \tys =>
  andThen (lockingOf tys (\n, m => m == n.text) g.locking) $ \lk =>
  mapOutcome (\rt => MkLockGroupEntry tys g.firstInsert lk rt) (retentionOf (map snd (neToList tys)) g.retention)
  where
    groupName : QualName
    groupName = MkQualName layer g.name.text

    refuseErasure : ErasureFault -> Outcome a
    refuseErasure f = Refused (MkNonEmpty (refuseAt (p ++ [AtKey "retention"]) (ErasureRefused f)) [])

    retentionOf : List (ScalarTy r) -> RetentionDesc -> Outcome GroupRetention
    retentionOf _ RetentionKept = Done GroupKept
    retentionOf tys (RetentionErasable identity by) =
      andThen (known sc (p ++ [AtKey "retention", AtKey "identity"]) DeclRefinement identity) $ \d =>
      andThen (known sc (p ++ [AtKey "retention", AtKey "by"]) DeclPrincipal by) $ \_ =>
      andThen (sc.slotAt KRefinement d.dSlot) $ \qs =>
      let q = MkQualName d.dLayer identity.text
          typed = filter (== TyRefinement qs) tys in
      case (g.firstInsert, typed) of
        (FirstInsertWriteOnce, _) => refuseErasure (ErasableWriteOnce groupName)
        (_, [_]) => Done (GroupErasable q (length (takeWhile (/= TyRefinement qs) tys)) by)
        _ => refuseErasure (IdentityNotOneKeyColumn groupName q)

    typedAt : (Nat, AttributeDesc) -> Outcome (String, (ScalarTy r))
    typedAt (k, a) = mapOutcome (\t => (a.name.text, t.ty)) (typeOf sc (p ++ [AtKey "key", AtIndex k, AtKey "type"]) a.type)

    typedKey : NonEmpty (Nat, AttributeDesc) -> Outcome (NonEmpty (String, (ScalarTy r)))
    typedKey (MkNonEmpty x rest) = mapOutcome (\(y, ys) => MkNonEmpty y ys) (Grizzle.Refusal.both (typedAt x) (outcomes (map typedAt rest)))

    -- a bulk group's grain: each name an attribute of its key (GZ0103 at its node), none twice (GZ0201)
    lockingOf : (key : NonEmpty (nm, t)) -> (Name -> nm -> Bool) -> Locking -> Outcome (GroupLocking (neLength key))
    lockingOf _ _ LockingKeyed = Done ByKey
    lockingOf key names (LockingBulk by) =
      let named = neIndexedNe by
          at = \j => p ++ [AtKey "locking", AtKey "by", AtIndex j]
          twice = concatMap (\(j, n) => if any (\(i, m) => andB (i < j) (m == n)) (neToList named)
                                          then [refuseAt (at j) (DuplicateAttribute groupName n.text)] else []) (neToList named)
          position = \(j, n) => case keyPosition key (names n) of
            Found i => Done i
            Missing => Refused (MkNonEmpty (refuseAt (at j) (UnknownAttribute groupName n.text NoNearest)) [])
      in closeWith (refusing twice) (mapOutcome (\(i, is) => ByGrain (MkNonEmpty i is))
           (Grizzle.Refusal.both (position named.neHead) (outcomes (map position named.neTail))))

-- A refinement resolved: its base typed, and its predicate, if it states one, typed once over its checked value (each
-- term reading anything else refused GZ0212 at its node, naming what it reads).
refinementOf : TypeNames r -> (TypeResolver r) -> Layered RefinementDesc -> Outcome (RefinementEntry r)
refinementOf sc res (MkLayered layer p r) = andThen (typeOf sc (p ++ [AtKey "base"]) r.base) (\t =>
  let entry = MkRefinementEntry t.ty (baseIdentity r.base) t.bytes t.facts in
  case r.check of
    CheckNone => Done (entry ValuesUnchecked)
    CheckPredicate e =>
      let q = MkQualName layer r.name.text
          faults = MkTermFaults (\a => RefinementNotValueLocal q (ReadsRowAttribute a)) (RefinementNotValueLocal q) in
      mapOutcome (\tc => entry (ValuesChecked tc (intervalOf e))) (typeValuePredicate res faults q t.ty (p ++ [AtKey "check", AtKey "predicate"]) e))

-- A principal's claims, reads and updates resolved to their slots, each unknown one refused at its node.
principalOf : (c : Counts) -> Declarations -> Layered PrincipalDesc -> Outcome (PrincipalEntry c)
principalOf c ds (MkLayered _ p pr) =
  let claims = map (\(j, n) => case lookupKind DeclClaims n.text ds of
                      Found d => finOf c.nClaims d.dSlot
                      Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "claims", AtIndex j]) (UnknownDeclaration DeclClaims n.text NoNearest)) [])) (indexed pr.claims)
      reads = map (\(j, n) => case lookupKind DeclQuery n.text ds of
                      Found d => mapOutcome RReadsQuery (finOf c.nQueries d.dSlot)
                      Missing => case lookupKind DeclRelation n.text ds of
                        Found d => mapOutcome RReadsRelation (finOf c.nRelations d.dSlot)
                        Missing => case lookupKind DeclSnapshot n.text ds of
                          Found d => mapOutcome RReadsSnapshot (finOf c.nSnapshots d.dSlot)
                          Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "reads", AtIndex j]) (UnknownDeclaration DeclQuery n.text NoNearest)) [])) (indexed pr.reads)
      updates = map (\(j, n) => case lookupKind DeclUpdateProgram n.text ds of
                      Found d => finOf c.nUpdates d.dSlot
                      Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "updates", AtIndex j]) (UnknownDeclaration DeclUpdateProgram n.text NoNearest)) [])) (indexed pr.updates)
      releases = map (\(j, rl) => case lookupKind DeclRelation rl.relation.text ds of
                      Found d => mapOutcome (\r => (r, rl.kind)) (finOf c.nRelations d.dSlot)
                      Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "releases", AtIndex j, AtKey "relation"]) (UnknownDeclaration DeclRelation rl.relation.text NoNearest)) [])) (indexed pr.releases)
  in mapOutcome (\(cs, (rs, (us, ls))) => MkPrincipalEntry cs rs us ls)
       (Grizzle.Refusal.both (outcomes claims) (Grizzle.Refusal.both (outcomes reads) (Grizzle.Refusal.both (outcomes updates) (outcomes releases))))

-- A login's or a psql login's principals resolved to their slots, each unknown one refused at its node.
principalsOf : (c : Counts) -> Declarations -> JsonPath -> NonEmpty Name -> Outcome (NonEmpty (Fin c.nPrincipals))
principalsOf c ds p names =
  let ps = map (\(j, n) => case lookupKind DeclPrincipal n.text ds of
                  Found d => finOf c.nPrincipals d.dSlot
                  Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "principals", AtIndex j]) (UnknownDeclaration DeclPrincipal n.text NoNearest)) []))
               (neIndexed names)
  in andThen (outcomes ps) (\xs => case xs of
       (x :: rest) => Done (MkNonEmpty x rest)
       [] => ice (WasEmpty (EmptyOf MPrincipal) (SubjectNode p)))

-- A login's declared connections as its role's CONNECTION LIMIT, refused at `connections` past the int4 one holds.
connectionsAt : JsonPath -> PositiveInt -> Outcome ConnLimit
connectionsAt p n = case connLimitOf n.value (andBLeft n.positive) of
  WithinLimit c => Done c
  PastLimit past =>
    Refused (neSingleton (MkRefusal (InDescription (p ++ [AtKey "connections"])) (ConnectionsPastLimit n.value past)))

loginOf : (c : Counts) -> Declarations -> Layered LoginRoleDesc -> Outcome (LoginEntry c)
loginOf c ds (MkLayered _ p l) =
  andThen (principalsOf c ds p l.principals) (\ps => mapOutcome (\n => MkLoginEntry ps n l.slaMillis) (connectionsAt p l.connections))

psqlLoginOf : (c : Counts) -> Declarations -> Layered PsqlLoginDesc -> Outcome (PsqlEntry c)
psqlLoginOf c ds (MkLayered _ p l) =
  andThen (principalsOf c ds p l.principals) (\ps => mapOutcome (MkPsqlEntry ps) (connectionsAt p l.connections))

-- A watch: its query resolved to its slot (refused at `query` when no query has its name) and its freshness a positive
-- count (refused at `freshnessMillis` otherwise).
watchOf : (c : Counts) -> Declarations -> Layered WatchDesc -> Outcome (WatchEntry c)
watchOf c ds (MkLayered l p w) =
  let q = case lookupKind DeclQuery w.query.text ds of
            Found d => finOf c.nQueries d.dSlot
            Missing => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "query"]) (UnknownDeclaration DeclQuery w.query.text NoNearest)) [])
      f = if w.freshnessMillis.value > 0 then Done (fromInteger (w.freshnessMillis.value - 1))
          else Refused (MkNonEmpty (refuseAt (p ++ [AtKey "freshnessMillis"]) (WatchFreshnessNotPositive (MkQualName l w.name.text))) [])
  in mapOutcome (\(qi, n) => MkWatchEntry qi n) (both q f)

-- A publication's refusals its description decides: its relation declared and held by this installation (an import
-- is republished by no one: CannotRepublishImport), each attribute its relation's, and no recipient this installation
-- itself (CannotImportSelf). Its keys are decided over the relations' slots (publicationOf).
publicationRefusals : List (Nat, SchemaDesc) -> RootName -> Layered PublicationDesc -> List Refusal
publicationRefusals layers root (MkLayered l p pub) =
  let q = MkQualName l pub.name.text
      toSelf = concatMap (\(k, rc) => if rc.installation.text == root.userNameText
                 then [refuseAt (p ++ [AtKey "recipients", AtIndex k, AtKey "installation"]) (CannotImportSelf (MkSchemaName rc.installation.text))]
                 else []) (neIndexed pub.recipients)
  in toSelf ++ case relationIn layers pub.relation.text of
       Missing => [refuseAt (p ++ [AtKey "relation"]) (UnknownDeclaration DeclRelation pub.relation.text NoNearest)]
       Found (rq, r) => case r.definition of
         DefinitionImported _ _ _ => [refuseAt (p ++ [AtKey "relation"]) (CannotRepublishImport q rq)]
         _ => let names = map fst (headingIn r) in
              concatMap (\(j, a) => if elem a.text names then []
                                    else [refuseAt (p ++ [AtKey "attributes", AtIndex j]) (UnknownAttribute rq a.text NoNearest)])
                        (neIndexed pub.attributes)

-- The uses of the description's imported relations its description decides: an import from this installation itself
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- (CannotImportSelf, at its source's installation), and, until the per-principal barrier views and the plan's read
-- of an import land, every read of one a derived body or a principal's direct read states (NotImplemented, at that
-- node). A query's or a guard's read is refused where Check.Program admits its atom; a write and a constraint are
-- refused for good (ImportNotHeld).
=======
-- (CannotImportSelf, at its source's installation), and every read of one a principal's direct read states
-- (NotImplemented, at that node: a direct read names no program to read it as). A derived body's read of one is
-- admitted where Check.Program admits its atom (a derived relation over an import is never stored and is inlined into
<<<<<<< c31a3b6e75e42da6be28bbd046c3c13290a8aeec:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
-- each program reading it); a write and a constraint are refused for good (ImportNotHeld).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- each program reading it); a write, and a constraint but an inclusion into its key, are refused for good
-- (ImportNotHeld).
>>>>>>> e653f52e61779138dd1c32f740a54202dff13309:compiler/ir/src/Grizzle/Check/Catalogue.idr
=======
-- (CannotImportSelf, at its source's installation), and every read of one a principal's direct read states
-- (NotImplemented, at that node: a direct read names no program to read it as). A derived body's read of one is
-- admitted where Check.Program admits its atom (a derived relation over an import is never stored and is inlined into
-- each program reading it); a write and a constraint are refused for good (ImportNotHeld).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
importRefusals : RootName -> List (Layered RelationDesc) -> List (Layered PrincipalDesc) -> List Refusal
importRefusals root rels principals =
  let imports = the (List Name) $ concatMap (\x => case x.lDesc.definition of
                  DefinitionImported _ _ _ => the (List Name) [x.lDesc.name]
                  _ => []) rels
      imported = \t => any (\i => i.text == t) imports
      self = concatMap (\x => case x.lDesc.definition of
               DefinitionImported _ src _ =>
                 if src.installation.text == root.userNameText
                   then [refuseAt (x.lPath ++ [AtKey "definition", AtKey "source", AtKey "installation"]) (CannotImportSelf (MkSchemaName src.installation.text))]
                   else []
               _ => []) rels
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      derived = concatMap (\x => case x.lDesc.definition of
                  DefinitionDerived _ _ body _ =>
                    if any imported (derivedReads body)
                      then [refuseAt (x.lPath ++ [AtKey "definition", AtKey "body"]) (NotImplemented ReadOfImported)]
                      else []
                  _ => []) rels
      direct = concatMap (\x => concatMap (\(j, n) =>
                 if imported n.text then [refuseAt (x.lPath ++ [AtKey "reads", AtIndex j]) (NotImplemented ReadOfImported)]
                 else []) (indexed x.lDesc.reads)) principals
  in self ++ derived ++ direct

-- A declared domain as its description writes it, from its declaration.
domainOf : TypeNames r -> List (Layered SumTypeDesc) -> (k : DeclKind) -> Declared -> Lookup (PublishedDomain k)
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
domainOf sc sums DeclRefinement d = mapLookup (Refined d.dLayer) (indexList d.dSlot sc.refinements)
domainOf sc sums DeclEnumeration d = mapLookup (Enumerated d.dLayer . (.lDesc)) (indexList d.dSlot sc.enumerations)
domainOf sc sums DeclSum d = mapLookup (Summed d.dLayer . (.lDesc)) (indexList d.dSlot sums)
=======
domainOf sc sums DeclRefinement d = mapLookup Refined (indexList d.dSlot sc.refinements)
domainOf sc sums DeclEnumeration d = mapLookup (Enumerated . (.lDesc)) (indexList d.dSlot sc.enumerations)
domainOf sc sums DeclSum d = mapLookup (Summed . (.lDesc)) (indexList d.dSlot sums)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      direct = concatMap (\x => concatMap (\(j, n) =>
                 if imported n.text then [refuseAt (x.lPath ++ [AtKey "reads", AtIndex j]) (NotImplemented ReadOfImported)]
                 else []) (indexed x.lDesc.reads)) principals
  in self ++ direct

-- A declared domain as its description writes it, from its declaration.
domainOf : TypeNames r -> List (Layered SumTypeDesc) -> (k : DeclKind) -> Declared -> Lookup (PublishedDomain k)
domainOf sc sums DeclRefinement d = mapLookup Refined (indexList d.dSlot sc.refinements)
domainOf sc sums DeclEnumeration d = mapLookup (Enumerated . (.lDesc)) (indexList d.dSlot sc.enumerations)
domainOf sc sums DeclSum d = mapLookup (Summed . (.lDesc)) (indexList d.dSlot sums)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
domainOf _ _ _ _ = Missing

-- A declared domain by its kind and name.
domainNamed : TypeNames r -> List (Layered SumTypeDesc) -> (k : DeclKind) -> String -> Lookup (PublishedDomain k)
domainNamed sc sums k name = case lookupKind k name sc.declared of
  Missing => Missing
  Found d => domainOf sc sums k d

-- Every declared domain's pin by its slot (Check.Schema.Publication.domainPin): a domain whose definition reaches a
-- declaration the catalogue lacks was refused where it is declared, so here it is an internal error.
domainPinsOf : (h : EnvBase) -> TypeNames h.roster -> List (Layered SumTypeDesc) -> Outcome (DomainPins h.roster)
domainPinsOf h sc sums =
  andThen (pinsOf DeclRefinement h.roster.counts.nRefinements) (\rs =>
  andThen (pinsOf DeclEnumeration h.roster.counts.nEnumerations) (\es =>
  mapOutcome (MkDomainPins rs es) (pinsOf DeclSum h.roster.counts.nSums)))
  where
    pinOf : (k : DeclKind) -> Declared -> Outcome Digest
    pinOf k d = case domainOf sc sums k d of
      Missing => ice (Missed (LookupKind k))
      Found dom => case domainPin (domainNamed sc sums) (mapSize sc.declared) k dom of
        Found p => Done p
        Missing => ice (Missed (LookupKind k))
    pinsOf : (k : DeclKind) -> (n : Nat) -> Outcome (Vect n Digest)
    pinsOf k n =
      let ds = sortBy (\a, b => compare a.dSlot b.dSlot) (filter (\d => d.dKind == k) (map snd (mapToList sc.declared))) in
      andThen (outcomes (map (pinOf k) ds)) (vectOfLength n)

-- A publication over the relations' slots, once publicationRefusals admitted its description: its projection, the
-- keys of its relation it projects whole (none refused, PublicationHoldsNoKey, at its attributes), its recipients and
-- its digest.
publicationOf : (h : EnvBase) -> (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> TypeNames h.roster -> List (Layered SumTypeDesc) -> List (Nat, SchemaDesc)
             -> Layered PublicationDesc -> Outcome (PublicationEntry h rels)
publicationOf h rels sc sums layers (MkLayered l p pub) =
  let q = MkQualName l pub.name.text
      wanted = neToList pub.attributes in
  case (lookupKind DeclRelation pub.relation.text sc.declared, relationIn layers pub.relation.text) of
    (Found d, Found (rq, rdesc)) => andThen (finOf h.roster.counts.nRelations d.dSlot) (\r =>
      case (slotsIn (index r rels).heading wanted, recipientsOf (neToList pub.recipients)) of
        (j :: js, Found (rc :: rcs)) =>
          case projectedKeys (index r rels) (j :: js) of
            [] => Refused (MkNonEmpty (refuseAt (p ++ [AtKey "attributes"]) (PublicationHoldsNoKey q rq)) [])
            (k :: ks) =>
              case (checkBool (ascendingAttributes (map (atSlot (index r rels).heading.attributes) (j :: js))),
                    publicationDigest domain (mapSize sc.declared) (boundName h.top) q rdesc (projectedHeading rdesc wanted)
                                      (map (map finToNat . neToList) (k :: ks))) of
                (IsTrue sorted, Found pin) => Done (MkPublicationEntry r (MkNonEmpty j js) sorted (MkNonEmpty k ks) (MkNonEmpty rc rcs) pin)
                _ => ice (Unadmitted (AdmittedName (SubjectNode p)))
        _ => ice (Unadmitted (AdmittedName (SubjectNode p))))
    _ => ice (Missed (LookupKind DeclRelation))
  where
    domain : (k : DeclKind) -> String -> Lookup (PublishedDomain k)
    domain = domainNamed sc sums

    slotsOf : (m : Nat) -> List (Fin m)
    slotsOf Z = []
    slotsOf (S m) = FZ :: map FS (slotsOf m)

    named : List Name -> (Attribute r) -> Bool
    named ns a = any (\n => n.text == attrNameText a.attributeName) ns

    slotsIn : (hd : (Heading r)) -> List Name -> List (Fin (Arity hd))
    slotsIn hd ns = filter (\j => named ns (atSlot (attributes hd) j)) (slotsOf (Arity hd))

    -- Keep a key only if the projection holds every column, in the key's order.
    projectedKeys : (e : RelEntry h) -> (slots : List (Fin (Arity e.heading))) ->
                    List (NonEmpty (Fin (length slots)))
    projectedKeys e slots = concatMap project (e.primary :: map (\(k, _) => k.columns) e.declared)
      where
        position : Fin (Arity e.heading) -> Maybe (Fin (length slots))
        position c = findIndex (== c) slots
        project : NonEmpty (Fin (Arity e.heading)) -> List (NonEmpty (Fin (length slots)))
        project (MkNonEmpty c cs) = case (position c, traverse position cs) of
          (Just j, Just js) => [MkNonEmpty j js]
          _ => []

    recipientsOf : List RecipientDesc -> Lookup (List (RootName, UserName))
    recipientsOf [] = Found []
    recipientsOf (rc :: rest) = case (asUser rc.installation.text, asUser rc.principal.text, recipientsOf rest) of
      (Found i, Found u, Found xs) => Found ((i, u) :: xs)
      _ => Missing

-- A declaration kind's slotted kind, or Missing for a policy (which holds no slot).
slottedKind : DeclKind -> Lookup SlotKind
slottedKind k = case slotOf k of
  Slotted s => Found s
  Unslotted => Missing

exportOf : (c : Counts) -> Declarations -> Export -> Outcome (RawExport c)
exportOf c ds e = case (slottedKind e.kind, lookupKind e.kind e.name.text ds) of
  (Found k, Found d) => mapOutcome (MkRawExport e.modulePath.text e.exportName.text k) (finOf (countOf c k) d.dSlot)
  _ => Refused (MkNonEmpty (refuseAt [] (UnknownDeclaration e.kind e.name.text NoNearest)) [])

nameEntriesOf : Declarations -> List ((DeclKind, String), Nat)
nameEntriesOf ds = map (\((_, n), d) => ((d.dKind, n), d.dSlot)) (mapToList ds)

--------------------------------------------------------------------------------
-- The one mint
--------------------------------------------------------------------------------

namedOf : List (Layered a) -> (a -> Name) -> List Named
namedOf xs nm = map (\x => MkNamed (MkQualName x.lLayer (nm x.lDesc).text) x.lPath) xs

-- The relations as one vector over the header, each with its declared keys.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
relationsOf : (h : EnvBase) -> List (DecidedAt h) -> List (String, RelDraft h) -> Outcome (Vect h.roster.counts.nRelations (RelEntry h))
=======
relationsOf : (h : EnvBase) -> List (DecidedAt h) -> List (QualName, RelDraft h) -> Outcome (Vect h.roster.counts.nRelations (RelEntry h))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
relationsOf : (h : EnvBase) -> List (DecidedAt h) -> List (QualName, RelDraft h) -> Outcome (Vect h.roster.counts.nRelations (RelEntry h))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
relationsOf : (h : EnvBase) -> List (DecidedAt h) -> List (QualName, RelDraft h) -> Outcome (Vect h.roster.counts.nRelations (RelEntry h))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relationsOf h decided drafts =
  andThen (outcomes (map (\(n, d) => andThen (declaredOf h decided n d) (\ks =>
                                      mapOutcome (\os => MkRelEntry d.heading d.authored d.stored d.cols d.inhabited d.written d.primary ks os d.definition)
                                                 (overlapKeysOf h decided n d))) drafts))
          (vectOfLength h.roster.counts.nRelations)

-- Every declaration typed by the resolver's own decision; one that does not type was refused at its node, so here it
-- is an internal error.
-- The env's base, decided in passes 0 and 1a, with each refinement's facts and check beside it (the checked schema's).
record BaseDecided where
  constructor MkBaseDecided
  base : EnvBase
  facts : Vect base.roster.counts.nRefinements TypeFacts
  checks : PerVect (\g => RefinementCheck g.baseTy) base.refinements
  sumFacts : Vect base.roster.counts.nSums (SumFact base.roster)

-- The rest of the catalogue over its relations, once they are built.
assemble : (0 pg : Pg19Assumed) -> (h : EnvBase) -> Vect h.roster.counts.nRefinements TypeFacts -> PerVect (\g => RefinementCheck g.baseTy) h.refinements -> Vect h.roster.counts.nSums (SumFact h.roster) -> (TypeResolver h.roster) -> Declarations -> (rels : Vect h.roster.counts.nRelations (RelEntry h)) -> List (DecidedAt h)
        -> (groups : List (LockGroupEntry h.roster))
        -> (principals : List (PrincipalEntry h.roster.counts))
        -> (logins : List (LoginEntry h.roster.counts)) -> (psqls : List (PsqlEntry h.roster.counts))
        -> (watched : List (WatchEntry h.roster.counts)) -> (pubs : List (PublicationEntry h rels)) -> DomainPins h.roster -> (exported : List (RawExport h.roster.counts))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        -> List RefinementDesc -> Outcome CheckedSchema
=======
        -> KeyTypes -> Outcome CheckedSchema
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        -> KeyTypes -> Outcome CheckedSchema
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        -> KeyTypes -> Outcome CheckedSchema
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
assemble pg h facts checks sumFacts res ds rels decided groups principals logins psqls watched pubs pins exported refs =
  andThen (nativesOf h ds rels decided) (\natives =>
    withUniques natives (buildPer rels (\i => uniquesOf (index i rels).primary (index i rels).declared (referencesOnto rels natives i))))
  where
    withUniques : List (NativeAt h rels) -> PerRel h rels -> Outcome CheckedSchema
    withUniques natives us =
      andThen (andThen (constraintEntries h res rels us ds decided natives) (vectOfLength h.roster.counts.nConstraints)) (\cs =>
      andThen (vectOfLength h.roster.counts.nLockGroups groups) (\gs =>
      andThen (vectOfLength h.roster.counts.nPrincipals principals) (\ps =>
      andThen (vectOfLength h.roster.counts.nLogins logins) (\ls =>
      andThen (vectOfLength h.roster.counts.nPsqlLogins psqls) (\qs =>
      andThen (vectOfLength h.roster.counts.nWatches watched) (\ws =>
      andThen (vectOfLength h.roster.counts.nPublications pubs) (\pv =>
        Done (MkCheckedSchema h facts checks sumFacts rels (map relSigOf rels) Refl us cs gs ps ls qs ws pv pins exported res refs pg))))))))

-- The admission token's nodes.
admissionOf : (s : CheckedSchema) -> NameTable (envOf s) -> List (Layered QueryDesc) -> List (Layered UpdateProgramDesc) -> List (Layered SnapshotDesc)
           -> List (Layered EndpointDesc) -> List (Layered FnDesc) -> List (Layered PrincipalDesc) -> List (JsonPath, PolicyDesc) -> Outcome (Admission s)
admissionOf s nt qs us ss es fs ps pol =
  andThen (vectOfLength s.envBase.roster.counts.nQueries (map (\x => (x.lPath, x.lDesc)) qs)) (\qv =>
  andThen (vectOfLength s.envBase.roster.counts.nUpdates (map (\x => (x.lPath, x.lDesc)) us)) (\uv =>
  andThen (vectOfLength s.envBase.roster.counts.nSnapshots (map (\x => (x.lPath, x.lDesc)) ss)) (\sv =>
  andThen (vectOfLength s.envBase.roster.counts.nEndpoints (map (\x => (x.lPath, x.lDesc)) es)) (\ev =>
  andThen (vectOfLength s.envBase.roster.counts.nFunctions (map (\x => (x.lPath, x.lDesc)) fs)) (\fv =>
  mapOutcome (\pv => MkAdmission nt qv uv sv ev fv pv pol) (vectOfLength s.envBase.roster.counts.nPrincipals (map (\x => (x.lPath, x.lDesc)) ps)))))))

||| Every refusal of the installation's description, each at its node, or its one checked catalogue with the token the
||| admission passes read the raw program, endpoint and policy nodes through.
export
checkSchema : (0 pg : Pg19Assumed) -> CompileInput -> Outcome (s : CheckedSchema ** Admission s)
checkSchema pg input =
  let d = input.description
      layers = neIndexed (expandErasures (layerList d))
      idx = foldl declareLayer (MkIndexing emptyMap emptyMap []) layers
      ds = idx.declared
      lLayers = map (\(i, s) => MkLayered (MkSchemaName s.name.text) (layerPath i) s) layers
      lRefs = layered "refinements" (.refinements) layers
      lEnums = layered "enumerations" (.enumerations) layers
      lSums = layered "sums" (.sums) layers
      lRels = layered "relations" (.relations) layers
      lCons = layered "constraints" (.constraints) layers
      lGroups = layered "lockGroups" (.lockGroups) layers
      lFns = layered "functions" (.functions) layers
      lClaims = layered "claims" (.claims) layers
      lQueries = layered "queries" (.queries) layers
      lUpdates = layered "updatePrograms" (.updatePrograms) layers
      lPrincipals = layered "principals" (.principals) layers
      lLogins = layered "loginRoles" (.loginRoles) layers
      lEndpoints = layered "endpoints" (.endpoints) layers
      lFlows = layered "flows" (.flows) layers
      lPsqls = layered "psqlLogins" (.psqlLogins) layers
      lWatches = layered "watches" (.watches) layers
      lPubs = layered "publications" (.publications) layers
      lSnapshots = layered "snapshots" (.snapshots) layers
      policies = concatMap (\(i, s) => map (\(j, x) => (layerPath i ++ [AtKey "policies", AtIndex j], x)) (indexed s.policies)) layers
      nm : DeclKind -> List Named
      nm = \k => case k of
        DeclSchema => namedOf lLayers (.name)
        DeclRefinement => namedOf lRefs (.name)
        DeclEnumeration => namedOf lEnums (.name)
        DeclSum => namedOf lSums (.name)
        DeclRelation => namedOf lRels (.name)
        DeclConstraint => namedOf lCons (.name)
        DeclLockGroup => namedOf lGroups (.name)
        DeclFunction => namedOf lFns (.name)
        DeclClaims => namedOf lClaims (.name)
        DeclPolicy => []
        DeclQuery => namedOf lQueries (.name)
        DeclUpdateProgram => namedOf lUpdates (.name)
        DeclPrincipal => namedOf lPrincipals (.name)
        DeclLoginRole => namedOf lLogins (.name)
        DeclEndpoint => namedOf lEndpoints endpointName
        DeclFlow => namedOf lFlows (.name)
        DeclPsqlLogin => namedOf lPsqls (.name)
        DeclWatch => namedOf lWatches (.name)
        DeclPublication => namedOf lPubs (.name)
        DeclSnapshot => namedOf lSnapshots (.name)
      counts = countsOf nm
      refs = map (.lDesc) lRefs
      enumParts = map (\x => enumMetaOf x.lDesc) lEnums
      armCounts = map (\x => length x.lDesc.arms.neTail) lSums
      names = namesOf nm
      top = bindRoot names.layers
      rootName = mapLookup boundName top
      first = reverse idx.refusals ++ nameRefusals (axiomHolds pg AxNameDataLen) rootName layers
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              ++ (case rootName of { Found _ => []; Missing => userNameAt [AtKey "root"] (rootLayer d).name.text })
=======
              ++ (case rootName of { Found _ => []; Missing => userNameAt [AtKey "root"] (rootLayer d).name })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              ++ (case rootName of { Found _ => []; Missing => userNameAt [AtKey "root"] (rootLayer d).name })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  in case top of
    Missing => closeWith (refusing first) (ice (Unadmitted (AdmittedName WholeInstallation)))
    Found bound =>
     andThen (vectOfLength counts.nEnumerations enumParts) (\parts =>
     andThen (vectOfLength counts.nSums armCounts) (\arms =>
     andThen (vectOfLength counts.nRefinements (map (\x => refinementRangeOf x.lDesc) lRefs)) (\ranges =>
     andThen (vectOfLength counts.nRefinements (map (\x => refinementEqLeakproofOf refs x.lDesc) lRefs)) (\eqs =>
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
     let sc0 = typeNamesFor (MkRoster counts metas arms ranges eqs) names ds refs lEnums pg
=======
     let sc0 = typeNamesFor (MkRoster counts metas arms ranges eqs) names ds refs (map (.lDesc) lSums) lEnums pg
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
     let sc0 = typeNamesFor (MkRoster counts metas arms ranges eqs) names ds refs (map (.lDesc) lSums) lEnums pg
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
     let sc0 = typeNamesFor (MkRoster counts (map DPair.fst parts) arms ranges eqs) names ds refs (map (.lDesc) lSums) lEnums pg
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/ir/src/Grizzle/Check/Catalogue.idr
=======
              ++ (case rootName of { Found _ => []; Missing => userNameAt [AtKey "root"] (rootLayer d).name })
  in case top of
    Missing => closeWith (refusing first) (ice (Unadmitted (AdmittedName WholeInstallation)))
    Found bound =>
     andThen (vectOfLength counts.nEnumerations (map fst enumParts)) (\metas =>
     andThen (vectOfLength counts.nSums armCounts) (\arms =>
     andThen (vectOfLength counts.nRefinements (map (\x => refinementRangeOf x.lDesc) lRefs)) (\ranges =>
     andThen (vectOfLength counts.nRefinements (map (\x => refinementEqLeakproofOf refs x.lDesc) lRefs)) (\eqs =>
     let sc0 = typeNamesFor (MkRoster counts metas arms ranges eqs) names ds refs (map (.lDesc) lSums) lEnums pg
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         refinementEntries = map (refinementOf sc0 (checkResolver sc0 lGroups lSums lFns lRels)) lRefs
         sums = map (sumEntryOf sc0 (checkResolver sc0 lGroups lSums lFns lRels)) lSums
         claims = map (claimsEntryOf sc0) lClaims
         fnSigs = map (functionSigOf sc0) lFns
         baseChecked = refusing first <+> refusing (sumCycles lSums) <+> concatMap gathered refinementEntries <+> concatMap gathered sums
                       <+> concatMap gathered claims <+> concatMap gathered fnSigs
     in closeWith baseChecked $
     andThen (outcomes refinementEntries) (\rl =>
     andThen (vectOfLength counts.nRefinements rl) (\rv =>
     andThen (outcomes sums) (\ss =>
     andThen (vectOfLength counts.nSums ss) (\sf =>
     andThen (outcomes claims) (\cls =>
     andThen (outcomes fnSigs) (\fs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
     andThen (perOf (\m => m.labelsLess) metas (map (\p => neMap (.text) (snd p)) enumParts)) (\labels =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     andThen (perOf (\k => k) arms (map (\f => sumArmsOf (neMap (\a => (a.tag, a.fields)) f.arms)) ss)) (\sumv =>
     andThen (vectOfLength counts.nFunctions fs) (\fv =>
     andThen (vectOfLength counts.nClaims cls) (\cv =>
     let (sigs ** checks) = splitRefinements rv
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
         MkBaseDecided h facts checks' sfacts = MkBaseDecided (MkEnvBase (MkRoster counts metas arms ranges eqs) names bound labels sigs fv cv sumv) (map (.facts) rv) checks sf
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         sc = typeNamesFor h.roster h.names ds refs lEnums pg
         groups = map (lockGroupOf sc) lGroups
         constraints = checkConstraints (keyLimits pg) (sourceKeysOf (map (.lDesc) lRels) (map (.lDesc) lCons)) (declaredNameIn ds) layers refs lCons
=======
=======
         MkBaseDecided h facts checks' sfacts = MkBaseDecided (MkEnvBase (MkRoster counts (map DPair.fst parts) arms ranges eqs) names bound (labelsOf parts) sigs fv cv sumv) (map (.facts) rv) checks sf
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/ir/src/Grizzle/Check/Catalogue.idr
         sc = typeNamesFor h.roster h.names ds refs (map (.lDesc) lSums) lEnums pg
         groups = map (lockGroupOf sc) lGroups
         constraints = checkConstraints (keyLimits pg) (sourceKeysOf (map (.lDesc) lRels) (map (.lDesc) lCons)) (declaredNameIn ds) layers (MkKeyTypes refs (map (.lDesc) lSums)) lCons
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
         sc = typeNamesFor h.roster h.names ds refs (map (.lDesc) lSums) lEnums pg
         groups = map (lockGroupOf sc) lGroups
         constraints = checkConstraints (keyLimits pg) (sourceKeysOf (map (.lDesc) lRels) (map (.lDesc) lCons)) (declaredNameIn ds) layers (MkKeyTypes refs (map (.lDesc) lSums)) lCons
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
         MkBaseDecided h facts checks' sfacts = MkBaseDecided (MkEnvBase (MkRoster counts metas arms ranges eqs) names bound labels sigs fv cv sumv) (map (.facts) rv) checks sf
         sc = typeNamesFor h.roster h.names ds refs (map (.lDesc) lSums) lEnums pg
         groups = map (lockGroupOf sc) lGroups
         constraints = checkConstraints (keyLimits pg) (sourceKeysOf (map (.lDesc) lRels) (map (.lDesc) lCons)) (declaredNameIn ds) layers (MkKeyTypes refs (map (.lDesc) lSums)) lCons
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         cx = MkCtx sc lGroups (checkResolver sc lGroups lSums lFns lRels) lCons (sourceKeysOf (map (.lDesc) lRels) (map (.lDesc) lCons))
                   (\n => findFirst (\l => l.lDesc.name.text == n.text) lRels)
                   (\n => findFirst (\l => l.lDesc.name.text == n.text) lQueries) ds
         principals = map (principalOf h.roster.counts ds) lPrincipals
         logins = map (loginOf h.roster.counts ds) lLogins
         psqls = map (psqlLoginOf h.roster.counts ds) lPsqls
         watched = map (watchOf h.roster.counts ds) lWatches
         exported = map (exportOf h.roster.counts ds) (input.emit.exports ++ eraseExports (layerList d) input.emit.exports)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         relations = map (\r => mapOutcome (\dr => (r.lDesc.name.text, dr)) (checkRelation h cx r)) lRels
=======
         relations = map (\r => mapOutcome (\dr => (MkQualName r.lLayer r.lDesc.name.text, dr)) (checkRelation h cx r)) lRels
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
         relations = map (\r => mapOutcome (\dr => (MkQualName r.lLayer r.lDesc.name.text, dr)) (checkRelation h cx r)) lRels
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
         relations = map (\r => mapOutcome (\dr => (MkQualName r.lLayer r.lDesc.name.text, dr)) (checkRelation h cx r)) lRels
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         checked = concatMap gathered relations
                   <+> refusing (concatMap (publicationRefusals layers (boundName h.top)) lPubs)
                   <+> refusing (importRefusals (boundName h.top) lRels lPrincipals)
                   <+> concatMap gathered groups
                   <+> refusing (groupErasureRefusals sc lGroups)
                   <+> refusing (inclusionErasureRefusals sc (erasableGroups sc lGroups) lRels lCons)
                   <+> concatMap gathered constraints
                   <+> refusing (derivedCycles (concatMap (\r => case r.lDesc.definition of
                         DefinitionDerived _ _ body _ => [MkDerivedReads r.lPath r.lDesc.name.text (derivedReads body)]
                         DefinitionImported _ _ _ => []
                         DefinitionBase _ _ _ => []) lRels))
                   <+> concatMap gathered principals
                   <+> concatMap gathered logins
                   <+> concatMap gathered psqls
                   <+> concatMap gathered watched
                   <+> concatMap gathered exported
     in closeWith checked $
              andThen (outcomes relations) (\drafts =>
              andThen (outcomes constraints) (\decided =>
              andThen (outcomes (map (\(k, (c, o)) => mapOutcome (\dc => MkDecidedAt k dc c.lDesc.disclosure) o)
                                     (zip (toList (allSlotsOf h.roster.counts.nConstraints)) (zip lCons constraints)))) (\decidedAt =>
              andThen (relationsOf h decidedAt drafts) (\rels =>
              andThen (outcomes groups) (\gs =>
              andThen (outcomes principals) (\ps =>
              andThen (outcomes logins) (\ls =>
              andThen (outcomes psqls) (\qs =>
              andThen (outcomes watched) (\ws =>
              andThen (outcomes (map (publicationOf h rels sc lSums layers) lPubs)) (\pubs =>
              andThen (outcomes exported) (\ex =>
              andThen (domainPinsOf h sc lSums) (\pins =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              andThen (assemble pg h facts checks' sfacts cx.resolver ds rels decidedAt gs ps ls qs ws pubs pins ex refs) (\s =>
=======
              andThen (assemble pg h facts checks' sfacts cx.resolver ds rels decidedAt gs ps ls qs ws pubs pins ex (MkKeyTypes refs (map (.lDesc) lSums))) (\s =>
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:.jjconflict-side-0/compiler/ir/src/Grizzle/Check/Catalogue.idr
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              andThen (assemble pg h facts checks' sfacts cx.resolver ds rels decidedAt gs ps ls qs ws pubs pins ex (MkKeyTypes refs (map (.lDesc) lSums))) (\s =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
                mapOutcome (\a => (s ** a)) (admissionOf s (nameTableOf (envOf s) (nameEntriesOf ds)) lQueries lUpdates lSnapshots lEndpoints lFns lPrincipals policies))))))))))))))))))))))))))))
=======
                mapOutcome (\a => (s ** a)) (admissionOf s (nameTableOf (envOf s) (nameEntriesOf ds)) lQueries lUpdates lSnapshots lEndpoints lFns lPrincipals policies)))))))))))))))))))))))))))
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/ir/src/Grizzle/Check/Catalogue.idr
=======
              andThen (assemble pg h facts checks' sfacts cx.resolver ds rels decidedAt gs ps ls qs ws pubs pins ex (MkKeyTypes refs (map (.lDesc) lSums))) (\s =>
                mapOutcome (\a => (s ** a)) (admissionOf s (nameTableOf (envOf s) (nameEntriesOf ds)) lQueries lUpdates lSnapshots lEndpoints lFns lPrincipals policies))))))))))))))))))))))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    mapV : Verdict a -> Verdict ()
    mapV (Accepted _) = Accepted ()
    mapV (Declined rs) = Declined rs

    allSlotsOf : (m : Nat) -> Vect m (Fin m)
    allSlotsOf Z = []
    allSlotsOf (S m) = FZ :: map FS (allSlotsOf m)

--------------------------------------------------------------------------------
-- After the mint
--------------------------------------------------------------------------------

||| A relation's tuple constraints, each with its declaration and its typed predicate over the relation's heading.
export
tupleConstraints : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List (Decl (envOf s) KConstraint, TupleCheck (heading (envOf s) r))
tupleConstraints s r = concatMap one (declarations (envOf s) KConstraint)
  where
    one : Decl (envOf s) KConstraint -> List (Decl (envOf s) KConstraint, TupleCheck (heading (envOf s) r))
    one d = case constraintRole s d of
      TupleOf r' t => case decEq r' r of
        Yes Refl => [(d, t)]
        No _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- a hierarchy's row law, its CHECK
      HierarchyOf q => case decEq q.relation r of
        Yes Refl => [(d, q.rows)]
        No _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => []

||| A type an admission pass reads off a program's node (a parameter's, a relation parameter's attribute), resolved
||| against the catalogue by the admission's name table: its scalar type, or its refusals at the node (an unknown
||| declaration, a refused pattern).
export
typeIn : (s : CheckedSchema) -> NameTable (envOf s) -> JsonPath -> TypeDesc -> Outcome (ScalarTy (rosterOf (envOf s)))
typeIn s nt p t = case t of
  TypeRefinement n => named KRefinement n (\d => TyRefinement d.declSlot)
  TypeEnum n _ => named KEnum n (\d => TyEnum d.declSlot)
  TypeSet n => named KEnum n (\d => TySet d.declSlot)
  TypeSum n => named KSum n (\d => TySum d.declSlot)
  TypeRange e => andThen (typeIn s nt (p ++ [AtKey "endpoint"]) e) (\x => case x of
    -- a range over a refinement only where its base is ranged and its predicate is an interval of its value
    TyRefinement q => let d = MkDecl {e = envOf s} q in case (rangeBaseOfTy (refinementBaseTy s d), refinementCheck s d) of
      (NotRangeBase, _) => unranged x
      (_, ValuesChecked _ NotInterval) => Refused (MkNonEmpty (refuseAt p (RangeOverNonInterval (declName (envOf s) d))) [])
      (IsRangeBase rb, _) => case rangeRefined s.envBase.roster q rb of
        Found o => Done (TyRange o)
        Missing => unranged x
    _ => case rangeBaseOfTy x of
      IsRangeBase rb => Done (TyRange (RangeBuiltin rb))
      NotRangeBase => unranged x)
  TypeText pats _ => mapOutcome (\_ => TyText) (checkedPatterns (axiomHolds s.assumed AxAreCompileLimits) p pats)
  TypeScalar k => Done (kindTy k)
  TypeNumeric PrecisionAny => Done (TyNumeric NumericAny)
  TypeNumeric PrecisionIntegral => Done (TyNumeric NumericIntegral)
  TypeNumeric (PrecisionFixed pr sc) => mapOutcome TyNumeric (fixedAt (axiomHolds s.assumed AxTypeLimits) p pr.value sc.value)
  TypeVector d => vectorAt (axiomHolds s.assumed AxTypeLimits) p d.value
  TypeBytea _ _ => Done TyBytea
  TypeSearch c => Done (TySearch c)
  TypePattern fs => Done (TyPattern (MkMatchMode (elem MatchCaseless fs) (elem MatchDotAll fs)))
  TypeInferred => Refused (MkNonEmpty (refuseAt p (NotImplemented InferredTypeOutsideHead)) [])
  where
    unranged : ScalarTy (rosterOf (envOf s)) -> Outcome (ScalarTy (rosterOf (envOf s)))
    unranged x = Refused (MkNonEmpty (refuseAt (p ++ [AtKey "endpoint"]) (RangeEndpointUnranged (spellTy (envOf s) x))) [])
    named : (k : SlotKind) -> Name -> (Decl (envOf s) k -> (ScalarTy (rosterOf (envOf s)))) -> Outcome (ScalarTy (rosterOf (envOf s)))
    named k n f = mapOutcome f (resolve nt k p n.text)

||| A program node's type's refusals and internal errors (typeIn's), gathered.
export
paramTypeChecked : (s : CheckedSchema) -> NameTable (envOf s) -> JsonPath -> TypeDesc -> Gathered
paramTypeChecked s nt p t = gathered (typeIn s nt p t)

||| A program node's type, where it resolves.
export
paramScalarTy : (s : CheckedSchema) -> NameTable (envOf s) -> TypeDesc -> Lookup (ScalarTy (rosterOf (envOf s)))
paramScalarTy s nt t = case typeIn s nt [] t of
  Done ty => Found ty
  _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa

||| Every inclusion into an imported relation's key, in declaration order.
export
importReferences : (s : CheckedSchema) -> List (ImportReference s)
importReferences s = concatMap (\d => case constraintRole s d of
  ImportReferenceOf c p ps => [MkImportReference d c p ps]
  _ => []) (declarations (envOf s) KConstraint)
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
