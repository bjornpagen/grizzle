||| The semantic layer's scalar types, attributes and headings, each indexed by the roster of the schema it is typed
||| against: a user type (a refinement, sum or enumeration) is a nominal slot of that roster, never a name, so a type of
||| one schema is no type of another and no type names a declaration its schema lacks. A type is spelt by its schema's
||| env at the print and refusal boundary (Schema.Env's spellTy), never here.
|||
||| Every name is architecture section 1.4's (docs/names.md): a scalar type is one of the schema description's
||| `Type` kinds, with refinement, sum and enumerated types named so. The types here are data; the facts proved
||| about them live in the modules that decide them.
module Grizzle.Types

import Data.List
import Data.Fin
import Data.Vect
import Decidable.Decidable
import Decidable.Equality
import Grizzle.Base.Prelude
import public Grizzle.Types.Base
import public Grizzle.Roster

%default total

------------------------------------------------------------------------------
-- Ranges
------------------------------------------------------------------------------

||| A range type: its endpoint, a base PostgreSQL ranges natively or a refinement the roster records as ranging over one
||| (its base carried, so the range's SQL type is decided by the type alone: one built-in range per base, for the DDL
||| and every statement alike), with the roster's proof (erased). Every range is bounded and non-empty by its type's CHECK.
public export
data RangeTy : (0 r : Roster) -> Type where
  RangeBuiltin : RangeBase -> RangeTy r
  RangeRefined : (d : Slot r KRefinement) -> (b : RangeBase) -> (0 over : refinementRangeOf r d = RangesOver b) -> RangeTy r

||| The base under a range's endpoint: total, no roster at run time.
public export
rangeBase : RangeTy r -> RangeBase
rangeBase (RangeBuiltin b) = b
rangeBase (RangeRefined _ b _) = b

-- A refined range where the roster records its base, decided.
refinedWith : (r : Roster) -> (d : Slot r KRefinement) -> (b : RangeBase) -> Dec (refinementRangeOf r d = RangesOver b) -> Lookup (RangeTy r)
refinedWith _ d b (Yes p) = Found (RangeRefined d b p)
refinedWith _ _ _ (No _) = Missing

||| A range over a refinement, where the roster records it as ranging over the base.
export
rangeRefined : (r : Roster) -> (d : Slot r KRefinement) -> (b : RangeBase) -> Lookup (RangeTy r)
rangeRefined r d b = refinedWith r d b (decEq (refinementRangeOf r d) (RangesOver b))

rangeCode : RangeTy r -> Code
rangeCode (RangeBuiltin b) = CNode 0 [toCode b]
rangeCode (RangeRefined d b _) = CNode 1 [slotCode d, toCode b]

0 rangeOfCode : (r : Roster) -> Code -> Lookup (RangeTy r)
rangeOfCode r (CNode 0 [b]) = case fromCode b of
  Found b' => Found (RangeBuiltin b')
  Missing => Missing
rangeOfCode r (CNode 1 [d, b]) = case (slotOfCode r KRefinement d, fromCode b) of
  (Found d', Found b') => rangeRefined r d' b'
  _ => Missing
rangeOfCode _ _ = Missing

-- A decided refined range is the one its proof makes (any two proofs of an equation agree).
0 refinedWithHolds : (r : Roster) -> (d : Slot r KRefinement) -> (b : RangeBase) -> (dec : Dec (refinementRangeOf r d = RangesOver b))
                  -> (p : refinementRangeOf r d = RangesOver b) -> refinedWith r d b dec = Found (RangeRefined d b p)
refinedWithHolds r d b (Yes q) p = rewrite uip q p in Refl
  where
    uip : (y, z : a = c) -> y = z
    uip Refl Refl = Refl
refinedWithHolds r d b (No c) p = absurd (c p)

0 rangeLeftInverse : (r : Roster) -> (t : RangeTy r) -> rangeOfCode r (rangeCode t) = Found t
rangeLeftInverse r (RangeBuiltin b) = rewrite codeLeftInverse b in Refl
rangeLeftInverse r (RangeRefined d b p) =
  rewrite slotCodeLeftInverse r KRefinement d in rewrite codeLeftInverse b in refinedWithHolds r d b _ p

export
Coded (RangeTy r) where
  toCode = rangeCode
  fromCode = rangeOfCode r
  codeLeftInverse = rangeLeftInverse r

------------------------------------------------------------------------------
-- Scalar types
------------------------------------------------------------------------------

||| The type of an attribute, a parameter or a literal, over its schema's roster: one of the schema description's
||| `Type` kinds. A text's patterns and byte bound, and the handles a column of an enumerated type admits, are facts
||| the attribute's declaration carries (the checked schema's ColumnFacts); they are not part of the type, so two texts
||| of different bounds compare.
public export
data ScalarTy : (0 r : Roster) -> Type where
  TyBool : ScalarTy r
  TyInt2 : ScalarTy r
  TyInt4 : ScalarTy r
  TyInt8 : ScalarTy r
  ||| An `int8` of at least 0.
  TyNatural : ScalarTy r
  TyFloat4 : ScalarTy r
  TyFloat8 : ScalarTy r
  TyMoney : ScalarTy r
  TyDate : ScalarTy r
  ||| A transaction-time timestamp: a `timestamptz` the database stamps, in microseconds.
  TyTimestamp : ScalarTy r
  TyUuid : ScalarTy r
  TyBytea : ScalarTy r
  ||| A SHA-256 digest: exactly 32 bytes.
  TySha256 : ScalarTy r
  TyInet : ScalarTy r
  TyCidr : ScalarTy r
  TyNumeric : NumericPrecision -> ScalarTy r
  TyText : ScalarTy r
  ||| A range over its endpoint: only a type PostgreSQL ranges, or a refinement the roster ranges, is a range's endpoint.
  TyRange : RangeTy r -> ScalarTy r
  ||| A vector of its dimensions, within pgvector's bound (proved, erased).
  TyVector : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> ScalarTy r
  TySearch : SearchConfig -> ScalarTy r
  ||| A refinement type `{ x : base | p }`, by its slot; its base and predicate are its declaration's.
  TyRefinement : Slot r KRefinement -> ScalarTy r
  ||| A sum type, by its slot.
  TySum : Slot r KSum -> ScalarTy r
  ||| One handle of an enumerated type, by its slot; its order is the roster's (enumOrderOf), never a second copy.
  TyEnum : Slot r KEnum -> ScalarTy r
  ||| A set of an enumerated type's handles.
  TySet : Slot r KEnum -> ScalarTy r
  ||| A regular expression a caller states (PostgreSQL's ARE), matched under its mode: a parameter's or a relation
  ||| parameter's attribute's type only, never stored, compared or projected; text on the wire.
  TyPattern : MatchMode -> ScalarTy r

||| A type no value inhabits: one handle of an enumeration of no label, proved by the roster's own count of its labels
||| (erased). A column of such a type holds no value, so its relation holds no row.
public export
data NoValue : (r : Roster) -> ScalarTy r -> Type where
  EnumOfNone : (d : Slot r KEnum) -> (0 none : enumLabelCount r d = 0) -> NoValue r (TyEnum d)

-- An enumeration of no label, decided from the roster's count.
enumOfNone : (r : Roster) -> (d : Slot r KEnum) -> (n : Nat) -> (0 eq : enumLabelCount r d = n) -> Lookup (NoValue r (TyEnum d))
enumOfNone r d Z eq = Found (EnumOfNone d eq)
enumOfNone _ _ (S _) _ = Missing

||| Whether a type is proved to hold no value: an enumeration of no label, decided from the roster alone.
export
noValue : (r : Roster) -> (t : ScalarTy r) -> Lookup (NoValue r t)
noValue r (TyEnum d) = enumOfNone r d (enumLabelCount r d) Refl
noValue _ _ = Missing

-- A vector type where pgvector's bound holds, by the decided bound and its proof.
vectorWith : (d : Bits32) -> (b : Bool) -> (0 _ : validDims d = b) -> Lookup (ScalarTy r)
vectorWith d True ok = Found (TyVector d ok)
vectorWith _ False _ = Missing

||| A vector type of its dimensions, where pgvector's bound holds.
export
vectorOf : Bits32 -> Lookup (ScalarTy r)
vectorOf d = vectorWith d (validDims d) Refl

0 vectorWithHolds : (b : Bool) -> (eq : validDims d = b) -> (ok : validDims d = True) -> vectorWith {r} d b eq = Found (TyVector d ok)
vectorWithHolds True eq ok = rewrite trueProofsAgree eq ok in Refl
vectorWithHolds False eq ok = absurd (trans (sym eq) ok)

||| A vector type whose bound holds is the one vectorOf mints.
export
0 vectorOfFound : (d : Bits32) -> (ok : validDims d = True) -> vectorOf {r} d = Found (TyVector d ok)
vectorOfFound d ok = vectorWithHolds (validDims d) Refl ok

scalarCode : ScalarTy r -> Code
scalarCode TyBool = CNode 0 []
scalarCode TyInt2 = CNode 1 []
scalarCode TyInt4 = CNode 2 []
scalarCode TyInt8 = CNode 3 []
scalarCode TyNatural = CNode 4 []
scalarCode TyFloat4 = CNode 5 []
scalarCode TyFloat8 = CNode 6 []
scalarCode TyMoney = CNode 7 []
scalarCode TyDate = CNode 8 []
scalarCode TyTimestamp = CNode 9 []
scalarCode TyUuid = CNode 10 []
scalarCode TyBytea = CNode 11 []
scalarCode TySha256 = CNode 12 []
scalarCode TyInet = CNode 13 []
scalarCode TyCidr = CNode 14 []
scalarCode (TyNumeric p) = CNode 15 [toCode p]
scalarCode TyText = CNode 16 []
scalarCode (TyRange o) = CNode 17 [rangeCode o]
scalarCode (TyVector n _) = CNode 18 [CBits32 n]
scalarCode (TySearch c) = CNode 19 [toCode c]
scalarCode (TyRefinement d) = CNode 20 [slotCode d]
scalarCode (TySum d) = CNode 21 [slotCode d]
scalarCode (TyEnum d) = CNode 22 [slotCode d]
scalarCode (TySet d) = CNode 23 [slotCode d]
scalarCode (TyPattern m) = CNode 24 [toCode m]

0 scalarOfCode : (r : Roster) -> Code -> Lookup (ScalarTy r)
scalarOfCode _ (CNode 0 []) = Found TyBool
scalarOfCode _ (CNode 1 []) = Found TyInt2
scalarOfCode _ (CNode 2 []) = Found TyInt4
scalarOfCode _ (CNode 3 []) = Found TyInt8
scalarOfCode _ (CNode 4 []) = Found TyNatural
scalarOfCode _ (CNode 5 []) = Found TyFloat4
scalarOfCode _ (CNode 6 []) = Found TyFloat8
scalarOfCode _ (CNode 7 []) = Found TyMoney
scalarOfCode _ (CNode 8 []) = Found TyDate
scalarOfCode _ (CNode 9 []) = Found TyTimestamp
scalarOfCode _ (CNode 10 []) = Found TyUuid
scalarOfCode _ (CNode 11 []) = Found TyBytea
scalarOfCode _ (CNode 12 []) = Found TySha256
scalarOfCode _ (CNode 13 []) = Found TyInet
scalarOfCode _ (CNode 14 []) = Found TyCidr
scalarOfCode _ (CNode 15 [p]) = underFound TyNumeric (fromCode p)
scalarOfCode _ (CNode 16 []) = Found TyText
scalarOfCode r (CNode 17 [o]) = underFound TyRange (rangeOfCode r o)
scalarOfCode _ (CNode 18 [CBits32 n]) = vectorOf n
scalarOfCode _ (CNode 19 [c]) = underFound TySearch (fromCode c)
scalarOfCode r (CNode 20 [d]) = underFound TyRefinement (slotOfCode r KRefinement d)
scalarOfCode r (CNode 21 [d]) = underFound TySum (slotOfCode r KSum d)
scalarOfCode r (CNode 22 [d]) = underFound TyEnum (slotOfCode r KEnum d)
scalarOfCode r (CNode 23 [d]) = underFound TySet (slotOfCode r KEnum d)
scalarOfCode _ (CNode 24 [m]) = underFound TyPattern (fromCode m)
scalarOfCode _ _ = Missing

0 scalarLeftInverse : (r : Roster) -> (t : ScalarTy r) -> scalarOfCode r (scalarCode t) = Found t
scalarLeftInverse _ TyBool = Refl
scalarLeftInverse _ TyInt2 = Refl
scalarLeftInverse _ TyInt4 = Refl
scalarLeftInverse _ TyInt8 = Refl
scalarLeftInverse _ TyNatural = Refl
scalarLeftInverse _ TyFloat4 = Refl
scalarLeftInverse _ TyFloat8 = Refl
scalarLeftInverse _ TyMoney = Refl
scalarLeftInverse _ TyDate = Refl
scalarLeftInverse _ TyTimestamp = Refl
scalarLeftInverse _ TyUuid = Refl
scalarLeftInverse _ TyBytea = Refl
scalarLeftInverse _ TySha256 = Refl
scalarLeftInverse _ TyInet = Refl
scalarLeftInverse _ TyCidr = Refl
scalarLeftInverse _ (TyNumeric p) = rewrite codeLeftInverse p in Refl
scalarLeftInverse _ TyText = Refl
scalarLeftInverse r (TyRange o) = rewrite rangeLeftInverse r o in Refl
scalarLeftInverse _ (TyVector n ok) = vectorWithHolds (validDims n) Refl ok
scalarLeftInverse _ (TySearch c) = rewrite codeLeftInverse c in Refl
scalarLeftInverse r (TyRefinement d) = rewrite slotCodeLeftInverse r KRefinement d in Refl
scalarLeftInverse r (TySum d) = rewrite slotCodeLeftInverse r KSum d in Refl
scalarLeftInverse r (TyEnum d) = rewrite slotCodeLeftInverse r KEnum d in Refl
scalarLeftInverse r (TySet d) = rewrite slotCodeLeftInverse r KEnum d in Refl
scalarLeftInverse _ (TyPattern m) = rewrite codeLeftInverse m in Refl

||| A range base's endpoint type.
public export
rangeBaseTy : RangeBase -> ScalarTy r
rangeBaseTy RangeInt4 = TyInt4
rangeBaseTy RangeInt8 = TyInt8
rangeBaseTy RangeNumeric = TyNumeric NumericAny
rangeBaseTy RangeDate = TyDate
rangeBaseTy RangeTimestamp = TyTimestamp

||| A range's endpoint type: its base's, or the refinement's (upper of a range of Moments is a Moment).
public export
rangeElemTy : RangeTy r -> ScalarTy r
rangeElemTy (RangeBuiltin b) = rangeBaseTy b
rangeElemTy (RangeRefined d _ _) = TyRefinement d

||| The type PostgreSQL ranges natively, from an endpoint type that is one; none for any other.
public export
data RangeBaseOf = IsRangeBase RangeBase | NotRangeBase

export
rangeBaseOfTy : ScalarTy r -> RangeBaseOf
rangeBaseOfTy TyInt4 = IsRangeBase RangeInt4
rangeBaseOfTy TyInt8 = IsRangeBase RangeInt8
rangeBaseOfTy (TyNumeric NumericAny) = IsRangeBase RangeNumeric
rangeBaseOfTy TyDate = IsRangeBase RangeDate
rangeBaseOfTy TyTimestamp = IsRangeBase RangeTimestamp
rangeBaseOfTy _ = NotRangeBase

export
Coded (ScalarTy r) where
  toCode = scalarCode
  fromCode = scalarOfCode r
  codeLeftInverse = scalarLeftInverse r

0 eqUip : (y, z : a = b) -> y = z
eqUip Refl Refl = Refl

export
DecEq (RangeTy r) where
  decEq (RangeBuiltin a) (RangeBuiltin b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decEq (RangeRefined d1 b1 p1) (RangeRefined d2 b2 p2) = case decEq d1 d2 of
    No c => No (\Refl => c Refl)
    Yes Refl => case decEq b1 b2 of
      No c => No (\Refl => c Refl)
      Yes Refl => Yes (resurrect (rewrite eqUip p1 p2 in Refl))
  decEq (RangeBuiltin _) (RangeRefined _ _ _) = No (\Refl impossible)
  decEq (RangeRefined _ _ _) (RangeBuiltin _) = No (\Refl impossible)

export
Eq (RangeTy r) where
  RangeBuiltin a == RangeBuiltin b = a == b
  RangeRefined d1 b1 _ == RangeRefined d2 b2 _ = if d1 == d2 then b1 == b2 else False
  RangeBuiltin _ == RangeRefined _ _ _ = False
  RangeRefined _ _ _ == RangeBuiltin _ = False

export
Ord (RangeTy r) where
  compare (RangeBuiltin a) (RangeBuiltin b) = compare a b
  compare (RangeBuiltin _) (RangeRefined _ _ _) = LT
  compare (RangeRefined _ _ _) (RangeBuiltin _) = GT
  compare (RangeRefined d1 b1 _) (RangeRefined d2 b2 _) = case compare d1 d2 of
    EQ => compare b1 b2
    o => o

-- Tag matching `scalarCode` numbering 0..24 (exhaustive, no wildcard).
scalarTag : ScalarTy r -> Bits8
scalarTag TyBool = 0
scalarTag TyInt2 = 1
scalarTag TyInt4 = 2
scalarTag TyInt8 = 3
scalarTag TyNatural = 4
scalarTag TyFloat4 = 5
scalarTag TyFloat8 = 6
scalarTag TyMoney = 7
scalarTag TyDate = 8
scalarTag TyTimestamp = 9
scalarTag TyUuid = 10
scalarTag TyBytea = 11
scalarTag TySha256 = 12
scalarTag TyInet = 13
scalarTag TyCidr = 14
scalarTag (TyNumeric _) = 15
scalarTag TyText = 16
scalarTag (TyRange _) = 17
scalarTag (TyVector _ _) = 18
scalarTag (TySearch _) = 19
scalarTag (TyRefinement _) = 20
scalarTag (TySum _) = 21
scalarTag (TyEnum _) = 22
scalarTag (TySet _) = 23
scalarTag (TyPattern _) = 24

decScalarSame : (a, b : ScalarTy r) -> Dec (a = b)
decScalarSame TyBool TyBool = Yes Refl
decScalarSame TyInt2 TyInt2 = Yes Refl
decScalarSame TyInt4 TyInt4 = Yes Refl
decScalarSame TyInt8 TyInt8 = Yes Refl
decScalarSame TyNatural TyNatural = Yes Refl
decScalarSame TyFloat4 TyFloat4 = Yes Refl
decScalarSame TyFloat8 TyFloat8 = Yes Refl
decScalarSame TyMoney TyMoney = Yes Refl
decScalarSame TyDate TyDate = Yes Refl
decScalarSame TyTimestamp TyTimestamp = Yes Refl
decScalarSame TyUuid TyUuid = Yes Refl
decScalarSame TyBytea TyBytea = Yes Refl
decScalarSame TySha256 TySha256 = Yes Refl
decScalarSame TyInet TyInet = Yes Refl
decScalarSame TyCidr TyCidr = Yes Refl
decScalarSame (TyNumeric a) (TyNumeric b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame TyText TyText = Yes Refl
decScalarSame (TyRange a) (TyRange b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame (TyVector a p) (TyVector b q) = case decEq a b of
  Yes Refl => Yes (resurrect (rewrite trueProofsAgree p q in Refl))
  No c => No (\Refl => c Refl)
decScalarSame (TySearch a) (TySearch b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame (TyRefinement a) (TyRefinement b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame (TySum a) (TySum b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame (TyEnum a) (TyEnum b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame (TySet a) (TySet b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame (TyPattern a) (TyPattern b) = case decEq a b of
  Yes Refl => Yes Refl
  No c => No (\Refl => c Refl)
decScalarSame a b = decCoded a b

eqScalarSame : ScalarTy r -> ScalarTy r -> Bool
eqScalarSame (TyNumeric a) (TyNumeric b) = a == b
eqScalarSame (TyRange a) (TyRange b) = a == b
eqScalarSame (TyVector a _) (TyVector b _) = a == b
eqScalarSame (TySearch a) (TySearch b) = a == b
eqScalarSame (TyRefinement a) (TyRefinement b) = a == b
eqScalarSame (TySum a) (TySum b) = a == b
eqScalarSame (TyEnum a) (TyEnum b) = a == b
eqScalarSame (TySet a) (TySet b) = a == b
eqScalarSame (TyPattern a) (TyPattern b) = a == b
eqScalarSame _ _ = True

cmpScalarSame : ScalarTy r -> ScalarTy r -> Ordering
cmpScalarSame (TyNumeric a) (TyNumeric b) = compare a b
cmpScalarSame (TyRange a) (TyRange b) = compare a b
cmpScalarSame (TyVector a _) (TyVector b _) = compare a b
cmpScalarSame (TySearch a) (TySearch b) = compare a b
cmpScalarSame (TyRefinement a) (TyRefinement b) = compare a b
cmpScalarSame (TySum a) (TySum b) = compare a b
cmpScalarSame (TyEnum a) (TyEnum b) = compare a b
cmpScalarSame (TySet a) (TySet b) = compare a b
cmpScalarSame (TyPattern a) (TyPattern b) = compare a b
cmpScalarSame _ _ = EQ

export
DecEq (ScalarTy r) where
  decEq a b = case decEq (scalarTag a) (scalarTag b) of
    No c => No (\p => c (cong scalarTag p))
    Yes _ => decScalarSame a b

export
Eq (ScalarTy r) where
  a == b = if scalarTag a == scalarTag b then eqScalarSame a b else False

||| Scalar types in their codes' order: a typed key for maps and identities, never a spelling.
export
Ord (ScalarTy r) where
  compare a b = case compare (scalarTag a) (scalarTag b) of
    EQ => cmpScalarSame a b
    o => o

------------------------------------------------------------------------------
-- Attributes and headings
------------------------------------------------------------------------------

||| An attribute of a heading: its name and its type.
public export
record Attribute (0 r : Roster) where
  constructor MkAttribute
  attributeName : AttrName
  attributeTy : ScalarTy r

||| Whether attributes' names strictly ascend (authored names in code point order, which is the order of their UTF-8
||| bytes, then places): sorted and distinct.
public export
ascendingAttributes : List (Attribute r) -> Bool
ascendingAttributes (a :: rest@(b :: _)) = if attributeName a < attributeName b then ascendingAttributes rest else False
ascendingAttributes _ = True

||| A heading: the attributes of a row, their names strictly ascending. It names no relation: a derived row has none,
||| and a declared relation's heading is read by its declaration. A heading says only what a row holds (how a base
||| relation's columns get their values is its checked schema's column roles).
public export
record Heading (0 r : Roster) where
  constructor MkHeading
  attributes : List (Attribute r)
  0 ascending : ascendingAttributes attributes = True

||| Sort attributes by name (the one merge sort).
public export
sortAttributes : List (Attribute r) -> List (Attribute r)
sortAttributes = mergeSortBy (\x, y => attributeName x < attributeName y)

||| An attribute its author named.
public export
data AuthoredAttr : Attribute r -> Type where
  IsAuthoredAttr : AuthoredAttr (MkAttribute (Authored u) t)

||| Every attribute of a list named by its author.
public export
AllAuthored : List (Attribute r) -> Type
AllAuthored = Each AuthoredAttr

||| An authored attribute's name: an author's, by the proof (no place is one).
public export
authoredName : (a : Attribute r) -> (0 _ : AuthoredAttr a) -> IdentName
authoredName (MkAttribute (Authored u) _) _ = u
authoredName (MkAttribute (Positional _ _) _) IsAuthoredAttr impossible

||| A heading built from attributes in any order (its attributes, the input sorted), or the name given twice.
public export
data HeadingCheck : (0 r : Roster) -> List (Attribute r) -> Type where
  HeadingOk : (h : Heading r) -> (0 sorted : attributes h = sortAttributes as) -> HeadingCheck r as
  AttributeTwice : AttrName -> HeadingCheck r as

||| A heading of authored attributes is authored.
export
0 headingAuthored : {as : List (Attribute r)} -> AllAuthored as -> attributes h = sortAttributes as
                 -> AllAuthored (attributes h)
headingAuthored ps eq = rewrite eq in sortedEach ps

||| Attributes checked to ascend, or the first name at which they do not (in a sorted list: a name given twice).
data AscendingCheck : List (Attribute r) -> Type where
  Ascends : (0 prf : ascendingAttributes xs = True) -> AscendingCheck xs
  NameTwice : AttrName -> AscendingCheck xs

checkFrom : (a : Attribute r) -> (rest : List (Attribute r)) -> AscendingCheck (a :: rest)
checkFrom a [] = Ascends Refl
checkFrom a (b :: rest) = case checkBool (attributeName a < attributeName b) of
  IsTrue lt => case checkFrom b rest of
    Ascends prf => Ascends (rewrite lt in prf)
    NameTwice n => NameTwice n
  IsFalse _ => NameTwice (attributeName a)

checkAscending : (xs : List (Attribute r)) -> AscendingCheck xs
checkAscending [] = Ascends Refl
checkAscending (a :: rest) = checkFrom a rest

||| A heading from attributes in any order: sorted by name, refused when a name is given twice. O(n log n).
export
mkHeading : (attrs : List (Attribute r)) -> HeadingCheck r attrs
mkHeading attrs with (sortAttributes attrs) proof eq
  _ | sorted = case checkAscending sorted of
    Ascends prf => HeadingOk (MkHeading sorted prf) (sym eq)
    NameTwice n => AttributeTwice n

||| Two attributes are one where their names and types are.
export
DecEq (Attribute r) where
  decEq (MkAttribute n1 t1) (MkAttribute n2 t2) = case decEq n1 n2 of
    No c => No (\Refl => c Refl)
    Yes Refl => case decEq t1 t2 of
      No c => No (\Refl => c Refl)
      Yes Refl => Yes Refl

export
Eq (Attribute r) where
  MkAttribute n1 t1 == MkAttribute n2 t2 = if n1 == n2 then t1 == t2 else False

||| Two headings are one where their attributes are (their ascending proofs agree).
export
DecEq (Heading r) where
  decEq (MkHeading f1 p1) (MkHeading f2 p2) = case decEq f1 f2 of
    No c => No (\Refl => c Refl)
    Yes Refl => Yes (resurrect (rewrite trueProofsAgree p1 p2 in Refl))

export
Eq (Heading r) where
  MkHeading f1 _ == MkHeading f2 _ = f1 == f2
