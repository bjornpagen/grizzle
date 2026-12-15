||| Bugs grizzle has had, each written as the program that caused it and asserted not to type-check (a `failing`
||| block holds only where its body is refused, with the error named), beside its control: the same program without
||| the bug, which type-checks. The representation leaves no way to write them again.
module Unwritable

import Data.Fin
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Base.Ascii
import Grizzle.Encoding.Text
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Desc.Located
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Spec

%default total

-- Fin's literals stay out of the integer literals the bugs below are written with.
%hide Data.Fin.fromInteger

-- Controls: PostgreSQL's widest numeric typmod and pgvector's widest vector.
widestNumeric : NumericPrecision
widestNumeric = NumericFixed 1000 (-1000) Refl

widestVector : ScalarTy r
widestVector = TyVector 16000 Refl

-- bug B16 (control widestNumeric): numeric(0, 0) was a type (N-SWEEP s01 #5); numeric(4294967297, 0) was cast into
-- Bits32 and admitted as numeric(1, 0): a typmod is minted only with its proof of numeric_typmod_in's bounds.
failing "Mismatch between: True and False"
  zeroPrecision : NumericPrecision
  zeroPrecision = NumericFixed 0 0 Refl

-- bug B16 (control widestNumeric): a precision past 1000.
failing "Mismatch between: True and False"
  precisionBeyond : NumericPrecision
  precisionBeyond = NumericFixed 1001 0 Refl

-- bug B16 (control widestNumeric): a scale past 1000.
failing "Mismatch between: True and False"
  scaleBeyond : NumericPrecision
  scaleBeyond = NumericFixed 5 1001 Refl

-- bug B16 (control widestVector): vector(0) was a type (N-SWEEP s01 #5).
failing "Mismatch between: True and False"
  noDimensions : ScalarTy r
  noDimensions = TyVector 0 Refl

-- bug B16 (control widestVector): dimensions past pgvector's 16000.
failing "Mismatch between: True and False"
  pastPgvector : ScalarTy r
  pastPgvector = TyVector 16001 Refl

-- Controls: the most sessions a role's CONNECTION LIMIT holds (an int4), and the fewest a login opens.
widestConnLimit : ConnLimit
widestConnLimit = MkConnLimit 2147483647 Refl Refl

narrowestConnLimit : ConnLimit
narrowestConnLimit = MkConnLimit 1 Refl Refl

-- bug B16 (control widestConnLimit): a login was created with no CONNECTION LIMIT at all, and a declared limit is a
-- safe integer, so 2147483648 would print as no int4 (a syntax error at CREATE ROLE, N-REVIEWSQL's census).
failing "pgMaxConnLimit < 2147483648 = False"
  pastInt4 : ConnLimit
  pastInt4 = MkConnLimit 2147483648 Refl Refl

-- bug B16 (control narrowestConnLimit): -1, PostgreSQL's "no limit", is no CONNECTION LIMIT a login is created with.
failing "1 <= -1 = True"
  unlimited : ConnLimit
  unlimited = MkConnLimit (-1) Refl Refl

-- Control: a character an ARE prints (its escapes' backslash).
backslash : AsciiChar
backslash = MkAsciiChar '\\' Refl

-- bug B14 (control backslash): a pattern's ARE was a String, so it could hold U+0000, which no PostgreSQL text holds;
-- printAre decided it at run time and raised an internal error (N-SWEEP b17 1.3). The ARE is AsciiText, printable
-- ASCII by each character's proof.
failing "Can't find an implementation for False = True"
  nulInAre : AsciiChar
  nulInAre = ascii '\0'

-- bug B14 (control backslash): the same character minted by its constructor.
failing "Mismatch between: True and False"
  nulMinted : AsciiChar
  nulMinted = MkAsciiChar '\0' Refl

-- Control: a base32 read whose final character's spare bits are not zero.
base32Spare : TextRead Base32
base32Spare = NonZeroSpareBits

-- bug B15 (control base32Spare): a hexadecimal read could report spare bits (TextRead was one type for both encodings,
-- so every reader of a hexadecimal spelling matched an arm it cannot meet); a read is indexed by its encoding.
failing "Mismatch between: Base32 and Hex"
  hexSpare : TextRead Hex
  hexSpare = NonZeroSpareBits

-- Control: a tuple constraint's one predicate, at its own place; an `or`'s first argument, at its place.
tuplePredicatePlace : {r : Name} -> {p : ExprDesc} -> At (RuleTuple r p) -> At p
tuplePredicatePlace = ruleTuplePredicate

orArgumentPlaces : {as : NonEmpty ExprDesc} -> At (ExprOr as) -> Places1 as
orArgumentPlaces a = places1 (orArgs a)

-- bug B23 (control tuplePredicatePlace): a tuple constraint's one predicate typed as a list of conjuncts, so its terms
-- stood at predicate[0], a path naming no node of the description, and an author's refusal there was answered as an
-- internal error (N-TEMPORAL2's DocumentChange or[...]): a place is entered only by its spec's members, and a single
-- term has no elements.
failing "Mismatch between: ExprDesc and List"
  tuplePredicateIndexed : {r : Name} -> {p : ExprDesc} -> At (RuleTuple r p) -> Places [p]
  tuplePredicateIndexed a = places (ruleTuplePredicate a)

-- bug B23 (control orArgumentPlaces): a path step written for one constructor applied at another's node (a hand-built
-- `left` under an `or`): each step is typed by the constructor whose member it enters.
failing "Mismatch between: ExprOr as and ExprCompare ?op ?l ?r"
  compareUnderOr : {as : NonEmpty ExprDesc} -> At (ExprOr as) -> At as.neHead
  compareUnderOr a = compareLeft a

-- Control: one heading holds an author's attribute `a0_1` and the binding row's column of atom 0's attribute at
-- position 1: two names, whatever either spells.
bindingBesideAuthor : Heading r
bindingBesideAuthor =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  MkHeading [MkAttribute (Authored (identLit (userNameLit "a0_1"))) TyInt8, MkAttribute (Positional 0 1) TyInt8] Refl
=======
  MkHeading [MkAttribute (Authored (userNameLit "a0_1")) TyInt8, MkAttribute (Positional 0 1) TyInt8] Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkHeading [MkAttribute (Authored (userNameLit "a0_1")) TyInt8, MkAttribute (Positional 0 1) TyInt8] Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B23 (control bindingBesideAuthor): a binding row's column was minted as an author's name, `a<i>_<j>`, so a
-- parameter an author named `a0_1` was the same name as atom 0's column 1 in one heading and reached headingNamed's
-- internal error; a column's place is Positional, which is never an author's name.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
failing "Mismatch between: Authored (identLit (userNameLit \"a0_1\")) and Positional 0 1"
  bindingIsAuthor : Positional 0 1 = Authored (identLit (userNameLit "a0_1"))
=======
failing "Mismatch between: Authored (userNameLit \"a0_1\") and Positional 0 1"
  bindingIsAuthor : Positional 0 1 = Authored (userNameLit "a0_1")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
failing "Mismatch between: Authored (userNameLit \"a0_1\") and Positional 0 1"
  bindingIsAuthor : Positional 0 1 = Authored (userNameLit "a0_1")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bindingIsAuthor = Refl

-- bug B23 (control bindingBesideAuthor): a binding row's column was spelled from the author's attribute, `a<i>_<attr>`,
-- which passed PostgreSQL's 63 bytes for a 62-byte attribute and reached an internal error; a place takes positions,
-- so the author's name is no argument it accepts.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
failing "Mismatch between: IdentName and Nat"
  placeOfAuthorText : AttrName
  placeOfAuthorText = Positional 1 (identLit (userNameLit "title"))
=======
failing "Mismatch between: UserName and Nat"
  placeOfAuthorText : AttrName
  placeOfAuthorText = Positional 1 (userNameLit "title")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
failing "Mismatch between: UserName and Nat"
  placeOfAuthorText : AttrName
  placeOfAuthorText = Positional 1 (userNameLit "title")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Control: a relation's definition at its place, its member derived from the spec (relationObj's first field).
relationDefinitionPlace : {n : Name} -> {d : DefinitionDesc} -> At (MkRelation n d) -> At d
relationDefinitionPlace = shapeStep relationObj.shape (Here [d, n]) (InRecord MHere)

-- bug B23 (control relationDefinitionPlace): a step walking another member than the one its type names. Located's steps
-- named their member by a string beside a hand-chosen kind, so a Desc change left them stale (next's core broke at
-- 2cb28109): a step is the spec's member, so the wrong member is a type error.
failing "Mismatch between: n and d"
  relationDefinitionWrong : {n : Name} -> {d : DefinitionDesc} -> At (MkRelation n d) -> At d
  relationDefinitionWrong = shapeStep relationObj.shape (Here [d, n]) (InRecord (MThere MHere))

-- bug B23 (control relationDefinitionPlace): a step for a member the spec does not have.
failing "Mismatch between: ?t :: ?ts and []"
  relationGhost : {n : Name} -> {d : DefinitionDesc} -> At (MkRelation n d) -> At d
  relationGhost = shapeStep relationObj.shape (Here [d, n]) (InRecord (MThere (MThere MHere)))

-- Control: a record of two members and its step table, one named step per member.
data PairOfNames = MkPairOfNames Name Name

pairShape : Shape Inner PairOfNames [[Name, Name]]
pairShape = Record (member "a" nameS $ member "b" nameS none) (\[a, b] => MkPairOfNames a b)

pairFirst : {a, b : Name} -> At (MkPairOfNames a b) -> At a
pairFirst = shapeStep pairShape (Here [a, b]) (InRecord MHere)

pairSecond : {a, b : Name} -> At (MkPairOfNames a b) -> At b
pairSecond = shapeStep pairShape (Here [a, b]) (InRecord (MThere MHere))

0 pairSteps : Exhaustive Unwritable.pairShape
pairSteps FZ FZ = \[a, b] => pairFirst {a} {b}
pairSteps FZ (FS FZ) = \[a, b] => pairSecond {a} {b}

-- bug B23 (control pairSteps): a member of the spec with no Located step built (Desc v21/v22 added members Located did not walk; a new member went unnoticed): the step tables are exhaustive over the spec's members.
failing "pairStepsMissing is not covering"
  0 pairStepsMissing : Exhaustive Unwritable.pairShape
  pairStepsMissing FZ FZ = \[a, b] => pairFirst {a} {b}

-- Control: a bulk group's locking names its grain.
grainedBulk : Name -> Locking
grainedBulk kind = LockingBulk (MkNonEmpty kind [])

-- bug B42 (control grainedBulk): `bulk` was a bare word the lock planner never read, so a bulk group's batch
-- write locked one key per row (~850,000 for QTI's itemsMetadataWrite, past the shared lock table): a bulk group's
-- locking is only ever written with its grain.
failing "Mismatch between: NonEmpty Name -> Locking and Locking"
  bareBulk : Locking
  bareBulk = LockingBulk
