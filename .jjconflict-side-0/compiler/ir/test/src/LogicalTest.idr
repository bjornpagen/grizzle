||| Exhaustive small checks of the logical IR (Grizzle.Logical.Expr, Grizzle.Logical.Rel):
|||
||| - Free-correlation masks: for every term built by the smart constructors over two headings, under a correlation
|||   context of each depth 0 to 2 (regions of up to two atoms, every selection over every pair of rows, semijoins and
|||   antijoins whose right side reads the left row, an outer row or none, and unions), the stored mask equals
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
|||   the rows read, computed independently from the terms' column lists (not from masks), and `masksCorrect` holds.
=======
|||   the rows read, computed independently from the terms' column lists (not from masks); every stored mask is its
|||   node's formula by its type (Rel's MaskOf).
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
|||   the rows read, computed independently from the terms' column lists (not from masks); every stored mask is its
|||   node's formula by its type (Rel's MaskOf).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
|||   the rows read, computed independently from the terms' column lists (not from masks); every stored mask is its
|||   node's formula by its type (Rel's MaskOf).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
|||   the rows read, computed independently from the terms' column lists (not from masks); every stored mask is its
|||   node's formula by its type (Rel's MaskOf).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
|||   The same after moving each term to a wider context (thinRel) and back (strengthenRel).
||| - The one equality: over every pair of a term set (columns, parameters and literals of two types, conjunctions,
|||   applications), exprEq is structural equality and the interner gives equal tokens exactly to exprEq terms.
||| - Renaming: strengthening a weakened term gives the term back; substituting by the identity changes nothing.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| - Calls: a declared function called at each site a term can hold one (a selection, an application's or a call's
|||   argument, a call atom and its arguments, a grouping, an order key, a limit, a dependent join's right side and
|||   output, a let's binding and body, a fixpoint's arm, a union's third arm) is named by `functionsCalled`, in order.
||| Any failure exits 1.
module LogicalTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Calls
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| - Instantiation (instExpr, instRel): over every term above and a call, a series builtin, a let reading a relation
|||   parameter, a fixpoint, a grouping and an inner dependent join, the identity instantiation renders as the term,
|||   one by a thinning as thinRel, one along the relation environment as thinLets; row 0 replaced by a projection
|||   reads its terms there; a parameter map's terms and a rows map's atoms are moved under the binders they land
|||   below; renameRow of a heading to itself is its identity projection, renameRowBy follows a positional shift.
||| - Digest lineage: a head carries a declared digest link exactly while it copies the digest and its source from one
|||   row of a relation that declares it, and a union carries what every arm carries.
||| Any failure exits 1.
module LogicalTest

import Grizzle.UserName.Literal
import Decidable.Equality
import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Schema.Env
import Grizzle.TypeSpelling
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Send
import Grizzle.Scalar.Image
import Grizzle.Desc.Ast
import Grizzle.Logical.Typing
import Grizzle.Schema.Env
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Data.Vect
import Data.Fin
import Grizzle.Schema.Names
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Sql
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Logical.Tuple
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4

-- A test's author's name, written by the test (a text that breaks the naming rule is the test's own bug).
testName : String -> UserName
testName s = case textUserName s of
  Found u => u
  Missing => assert_total (idris_crash ("not an author's name: " ++ s))
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

------------------------------------------------------------------------------------------------------------------------
-- Fixtures
------------------------------------------------------------------------------------------------------------------------

qual : String -> QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
qual n = MkQualName (MkSchemaName "Test") (testName n)

<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Two headings: P (a int8, b int8) and Q (c int8).
hP : Heading
hP = MkHeading (qual "P") [MkAttribute "a" TyInt8, MkAttribute "b" TyInt8] Refl

hQ : Heading
hQ = MkHeading (qual "Q") [MkAttribute "c" TyInt8] Refl

hT : Heading
hT = MkHeading (qual "T") [] Refl

refP : RelRef LogicalTest.hP
refP = MkRelRef (qual "P") hP (MkNonEmpty (MkNonEmpty 0 []) [])

refQ : RelRef LogicalTest.hQ
refQ = MkRelRef (qual "Q") hQ (MkNonEmpty (MkNonEmpty 0 []) [])

-- Every column of every row of a context, as int8 terms (each attribute here is int8).
columns : (ctx : List Heading) -> List (Expr ctx TyInt8)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
qual n = MkQualName (MkSchemaName "Test") n

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
qual n = MkQualName (MkSchemaName "Test") n

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The roster the checks type against: the refinements Qti.Moment (over int8) and Test.Day (over date), each ranging
-- natively; the sum Test.S of two arms; its tags, the ordered enumeration Test.Tag of two labels.
R : Roster
R = MkRoster (MkCounts 0 2 1 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Ordered 1] [1] [RangesOver RangeInt8, RangesOver RangeDate] [True, True]

momentSlot : Slot R KRefinement
momentSlot = MkSlot FZ

daySlot : Slot R KRefinement
daySlot = MkSlot (FS FZ)

sumSlot : Slot R KSum
sumSlot = MkSlot FZ

tagSlot : Slot R KEnum
tagSlot = MkSlot FZ

momentQ : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
momentQ = MkQualName (MkSchemaName "Qti") (userNameLit "Moment")
=======
momentQ = MkQualName (MkSchemaName "Qti") "Moment"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
momentQ = MkQualName (MkSchemaName "Qti") "Moment"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

sumQ : QualName
sumQ = qual "S"

-- Each slot by its declaration's name, each enumeration at the roster's order.
-- The roster's one sum, Test.S, whose arms hold no field: its cell lays out no arm.
layoutR : SumLayout R
layoutR = MkSumLayout 1 (\_ => Found (MkSumShape (MkSlot FZ) (MkNonEmpty (MkName "a" Refl, []) [(MkName "b" Refl, [])]))) (\_ => Missing)

-- The sum laid out with a timestamp in its first arm, a type with no identity image.
timedR : SumLayout R
timedR = MkSumLayout 1 (\_ => Found (MkSumShape (MkSlot FZ) (MkNonEmpty (MkName "a" Refl, [TyTimestamp]) [(MkName "b" Refl, [])]))) (\_ => Missing)

spellR : RosterSpell R
spellR = MkRosterSpell slotQ (enumOrderOf R)
  where
    slotQ : {k : SlotKind} -> Slot R k -> QualName
    slotQ {k = KRefinement} d = if finToNat d.slotIx == 0 then momentQ else qual "Day"
    slotQ {k = KSum} _ = sumQ
    slotQ {k = KEnum} _ = qual "Tag"
    slotQ _ = qual "none"

-- Two headings: P (a int8, b int8) and Q (c int8).
hP : Heading R
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
hP = MkHeading [MkAttribute (Authored (identNameLit "a")) TyInt8, MkAttribute (Authored (identNameLit "b")) TyInt8] Refl

hQ : Heading R
hQ = MkHeading [MkAttribute (Authored (identNameLit "c")) TyInt8] Refl
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
hP = MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyInt8] Refl

hQ : Heading R
hQ = MkHeading [MkAttribute (Authored (userNameLit "c")) TyInt8] Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

hT : Heading R
hT = MkHeading [] Refl

refP : RelRef LogicalTest.hP
refP = MkRelRef (qual "P") hP (MkNonEmpty (MkNonEmpty 0 []) []) []

refQ : RelRef LogicalTest.hQ
refQ = MkRelRef (qual "Q") hQ (MkNonEmpty (MkNonEmpty 0 []) []) []

-- Every column of every row of a context, as int8 terms (each attribute here is int8).
columns : (ctx : List (Heading R)) -> List (Expr ctx TyInt8)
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
columns ctx = concatMap rowCols (positions (length ctx))
  where
    positions : Nat -> List Nat
    positions Z = []
    positions (S n) = positions n ++ [n]
    rowCols : Nat -> List (Expr ctx TyInt8)
    rowCols p = case lookupRow ctx p of
      RowMissing => []
      RowFound h r => concatMap (\i => case lookupColAt h i of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        ColFound t c => case sameScalarTy t TyInt8 of
          ScalarTysEqual Refl => [ECol r c]
          ScalarTysDiffer => []
=======
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [ECol r c]
          No _ => []
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [ECol r c]
          No _ => []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [ECol r c]
          No _ => []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [ECol r c]
          No _ => []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        ColMissing => []) (positions (length (attributes h)))

eqInt8 : Expr ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
eqInt8 a b = case applyFn (FnCompare CmpEq TyInt8) [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b] of
  Found x => case asTyped TyBool x of
    IsTyped e => e
    NotTyped _ => ELit TyBool (LitBool False)
  Missing => ELit TyBool (LitBool False)

-- The selections the checks use over a context: none, and one equality per pair of columns.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
selections : (ctx : List Heading) -> List (List (Expr ctx TyBool))
=======
selections : (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
selections : (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
selections : (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
selections : (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
selections ctx = [] :: [[eqInt8 x y] | x <- columns ctx, y <- columns ctx]

------------------------------------------------------------------------------------------------------------------------
-- The rows a term reads, from its terms' column lists (independent of masks)
------------------------------------------------------------------------------------------------------------------------

-- The correlation rows (positions >= n, less n) the pairs read.
outerRows : Nat -> List (Nat, Nat) -> List Nat
outerRows n cols = nub (map (\(r, _) => minus r n) (filter (\(r, _) => r >= n) cols))

projCols : Proj ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

atomsN : Atoms renv cenv out -> Nat
atomsN AtomsNil = Z
atomsN (AtomsSnoc rest _) = S (atomsN rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
atomsN (AtomsBuiltin rest _ _) = S (atomsN rest)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
atomsN (AtomsBuiltin rest _ _) = S (atomsN rest)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
atomsN (AtomsBuiltin rest _ _) = S (atomsN rest)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
atomsN (AtomsBuiltin rest _ _) = S (atomsN rest)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

callCols : Atoms renv cenv out -> List Nat
callCols _ = []

mutual
  readRows : Rel renv cenv h -> List Nat
  readRows (Join _ atoms sel p _ _) =
    let n = atomsN atoms in nub (callCols atoms ++ outerRows n (concatMap exprCols sel ++ projCols p))
  readRows (GroupBy _ input _ _) = readRows input
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  readRows (OrderLimit _ input _ _ _) = readRows input
=======
  readRows (OrderLimit input _ _) = readRows input
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  readRows (OrderLimit input _ _) = readRows input
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  readRows (OrderLimit input _ _) = readRows input
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  readRows (OrderLimit input _ _) = readRows input
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  readRows (FacetUnion a b rest _) = nub (readRows a ++ readRows b ++ armsRows rest)
  readRows (Fix base arm _) = nub (readRows base ++ readRows arm)
  readRows (Let bound body _) = nub (readRows bound ++ readRows body)
  readRows (DJoin _ left right out _) = nub (readRows left ++ outerOf 1 (readRows right) ++ doutRows out)

  armsRows : List (Rel renv cenv h) -> List Nat
  armsRows [] = []
  armsRows (a :: as) = readRows a ++ armsRows as

  doutRows : DOut k cenv l r h -> List Nat
  doutRows (InnerOut _ p) = outerRows 2 (projCols p)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  doutRows (OneOut _ p) = outerRows 2 (projCols p)
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  doutRows _ = []

  outerOf : Nat -> List Nat -> List Nat
  outerOf n rows = map (\r => minus r n) (filter (\r => r >= n) rows)

maskRows : Nat -> Rel renv cenv h -> List Nat
maskRows width r = filter (maskHas (relMask r)) (take width [0, 1, 2, 3, 4])

sameRows : List Nat -> List Nat -> Bool
sameRows xs ys = sort (nub xs) == sort (nub ys)

------------------------------------------------------------------------------------------------------------------------
-- Terms
------------------------------------------------------------------------------------------------------------------------

-- Regions over P and Q (zero, one or two atoms) with every selection over their rows and the context.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
regions : (cenv : List Heading) -> List (Rel [] cenv LogicalTest.hT)
=======
regions : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
regions : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
regions : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
regions : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
regions cenv =
  [mkJoin hT AtomsNil s ProjNil SetHead | s <- selections cenv]
  ++ [mkJoin hT (AtomsSnoc AtomsNil (AtomRel refP)) s ProjNil BagHead | s <- selections (hP :: cenv)]
  ++ [mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refP)) (AtomRel refQ)) s ProjNil SetHead
     | s <- selections (hQ :: hP :: cenv)]

-- Dependent joins of a region over P with each region under P's row, and lets and unions of them.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
composites : (cenv : List Heading) -> List (Rel [] cenv LogicalTest.hT)
=======
composites : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
composites : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
composites : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
composites : (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
composites cenv =
  let lefts = take 3 (regions cenv)
      rights = regions (hT :: cenv) in
  [mkDJoin DSemi l r SemiOut | l <- lefts, r <- rights]
  ++ [mkDJoin DAnti l r AntiOut | l <- lefts, r <- take 4 rights]
  ++ [mkFacetUnion a b [] | a <- take 4 (regions cenv), b <- take 4 (regions cenv)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
correlations : List (List Heading)
=======
correlations : List (List (Heading R))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
correlations : List (List (Heading R))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
correlations : List (List (Heading R))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
correlations : List (List (Heading R))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
correlations = [[], [hP], [hQ, hP]]

record Failure where
  constructor MkFailure
  property : String
  input : String

failIf : Bool -> String -> String -> List Failure
failIf bad p i = if bad then [MkFailure p i] else []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checkTerm : (cenv : List Heading) -> Nat -> Rel [] cenv LogicalTest.hT -> List Failure
checkTerm cenv i r =
  let w = length cenv
      label = "context depth " ++ show w ++ ", term " ++ show i in
  failIf (not (masksCorrect r)) "masksCorrect" label
  ++ failIf (not (sameRows (maskRows w r) (readRows r))) "mask = rows read" label
  ++ failIf (not (relMask r == recomputeMask r)) "stored = recomputed" label
  ++ (let wide = thinRel {c' = hQ :: cenv} (Drop ThinId) r in
      failIf (not (masksCorrect wide)) "masksCorrect after thinRel" label
      ++ (case strengthenRel (Drop ThinId) wide of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkTerm : (cenv : List (Heading R)) -> Nat -> Rel [] cenv LogicalTest.hT -> List Failure
checkTerm cenv i r =
  let w = length cenv
      label = "context depth " ++ show w ++ ", term " ++ show i in
  failIf (not (sameRows (maskRows w r) (readRows r))) "mask = rows read" label
  ++ (let wide = thinRel {c' = hQ :: cenv} (Drop ThinId) r in
      (case strengthenRel (Thinned (Drop ThinId)) wide of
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
            StrongRel back => failIf (not (relMask back == relMask r)) "strengthenRel undoes thinRel" label
            RelReadsDropped => [MkFailure "strengthenRel undoes thinRel" label]))

maskFailures : List Failure
maskFailures = concatMap (\cenv => concatMap (\(i, r) => checkTerm cenv i r) (zip [0 .. 10000] (regions cenv ++ composites cenv))) correlations

------------------------------------------------------------------------------------------------------------------------
-- Equality and interning
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ctxPQ : List Heading
=======
ctxPQ : List (Heading R)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
ctxPQ : List (Heading R)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
ctxPQ : List (Heading R)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
ctxPQ : List (Heading R)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ctxPQ = [hQ, hP]

termSet : List (AnyExpr LogicalTest.ctxPQ)
termSet =
  map (MkAnyExpr TyInt8) (columns ctxPQ)
  ++ [ MkAnyExpr TyInt8 (EParam "x" TyInt8), MkAnyExpr TyInt4 (EParam "x" TyInt4)
     , MkAnyExpr TyInt8 (ELit TyInt8 (LitInteger 1)), MkAnyExpr TyInt4 (ELit TyInt4 (LitInteger 1))
     , MkAnyExpr (TyNumeric NumericAny) (ELit (TyNumeric NumericAny) (LitDecimal "1.0"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
     , MkAnyExpr (TyNumeric (NumericFixed 10 2)) (ELit (TyNumeric (NumericFixed 10 2)) (LitDecimal "1.0"))
=======
     , MkAnyExpr (TyNumeric (NumericFixed 10 2 Refl)) (ELit (TyNumeric (NumericFixed 10 2 Refl)) (LitDecimal "1.0"))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
     , MkAnyExpr (TyNumeric (NumericFixed 10 2 Refl)) (ELit (TyNumeric (NumericFixed 10 2 Refl)) (LitDecimal "1.0"))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
     , MkAnyExpr (TyNumeric (NumericFixed 10 2 Refl)) (ELit (TyNumeric (NumericFixed 10 2 Refl)) (LitDecimal "1.0"))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
     , MkAnyExpr (TyNumeric (NumericFixed 10 2 Refl)) (ELit (TyNumeric (NumericFixed 10 2 Refl)) (LitDecimal "1.0"))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
     , MkAnyExpr TyText (ELit TyText (LitText "a")), MkAnyExpr TyText (ELit TyText (LitText "1:a"))
     , MkAnyExpr TyTimestamp ETransactionTime ]
  ++ [MkAnyExpr TyBool (eqInt8 a b) | a <- columns ctxPQ, b <- columns ctxPQ]

-- Structural equality written out case by case (the reference the key is checked against).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
refEq : AnyExpr ctx -> AnyExpr ctx -> Bool
=======
refEq : {ctx : List (Heading R)} -> AnyExpr ctx -> AnyExpr ctx -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
refEq : {ctx : List (Heading R)} -> AnyExpr ctx -> AnyExpr ctx -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
refEq : {ctx : List (Heading R)} -> AnyExpr ctx -> AnyExpr ctx -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
refEq : {ctx : List (Heading R)} -> AnyExpr ctx -> AnyExpr ctx -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
refEq (MkAnyExpr t1 e1) (MkAnyExpr t2 e2) = t1 == t2 && exprCols e1 == exprCols e2 && shape e1 == shape e2
  where
    shape : Expr ctx t -> String
    shape (ECol _ _) = "col"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    shape (EParam n t) = "param " ++ n ++ " " ++ scalarTyKey t
    shape (ELit t (LitInteger i)) = "int " ++ show i ++ " " ++ scalarTyKey t
    shape (ELit t (LitDecimal d)) = "dec " ++ d ++ " " ++ scalarTyKey t
    shape (ELit t (LitText s)) = "text " ++ s ++ " " ++ scalarTyKey t
    shape ETransactionTime = "now"
    shape (EApply f _) = "apply " ++ fnKey f
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    shape (EParam n t) = "param " ++ n ++ " " ++ spellingText (spellIn spellR t)
    shape (ELit t (LitInteger i)) = "int " ++ show i ++ " " ++ spellingText (spellIn spellR t)
    shape (ELit t (LitDecimal d)) = "dec " ++ d ++ " " ++ spellingText (spellIn spellR t)
    shape (ELit t (LitText s)) = "text " ++ s ++ " " ++ spellingText (spellIn spellR t)
    shape ETransactionTime = "now"
    shape (EApply f _) = "apply " ++ fnKey spellR f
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
    shape _ = "other"

equalityFailures : List Failure
equalityFailures =
  let indexed = zip [0 .. 100000] termSet
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      vs = foldl (\acc, e => snd (internExpr e acc)) emptyValues termSet in
  concatMap (\(i, a) => concatMap (\(j, b) =>
    failIf (exprEq (anyExpr a) (anyExpr b) /= refEq a b) "exprEq is structural equality" (show i ++ " vs " ++ show j)
    ++ failIf ((fst (internExpr a vs) == fst (internExpr b vs)) /= exprEq (anyExpr a) (anyExpr b))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      vs = foldl (\acc, e => snd (internExpr (anyExpr e) acc)) emptyValues termSet in
  concatMap (\(i, a) => concatMap (\(j, b) =>
    failIf (exprEq (anyExpr a) (anyExpr b) /= refEq a b) "exprEq is structural equality" (show i ++ " vs " ++ show j)
    ++ failIf ((fst (internExpr (anyExpr a) vs) == fst (internExpr (anyExpr b) vs)) /= exprEq (anyExpr a) (anyExpr b))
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
         "tokens equal exactly when exprEq" (show i ++ " vs " ++ show j)) indexed) indexed

renameFailures : List Failure
renameFailures = concatMap (\(i, MkAnyExpr _ e) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    (case strengthenExpr (Drop ThinId) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
=======
    (case strengthenExpr (Thinned (Drop ThinId)) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    (case strengthenExpr (Thinned (Drop ThinId)) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (case strengthenExpr (Thinned (Drop ThinId)) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (case strengthenExpr (Thinned (Drop ThinId)) (thinExpr {ys = hT :: ctxPQ} (Drop ThinId) e) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       Strong e' => failIf (not (exprEq e e')) "strengthen undoes weaken" (show i)
       ReadsDropped => [MkFailure "strengthen undoes weaken" (show i)])
    ++ failIf (not (exprEq e (substExpr (SubstThin ThinId) e))) "identity substitution" (show i))
  (zip [0 .. 100000] termSet)

termCount : Nat
termCount = sum (map (\cenv => length (regions cenv) + length (composites cenv)) correlations)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
------------------------------------------------------------------------------------------------------------------------
-- Calls
------------------------------------------------------------------------------------------------------------------------

hG : Heading
hG = MkHeading (qual "G") [MkAttribute "g" TyInt8] Refl

callInt : String -> Expr ctx TyInt8
callInt fn = ECall fn TyInt8 NamedNil

callBool : String -> Expr ctx TyBool
callBool fn = ECall fn TyBool NamedNil

plain : Rel renv cenv LogicalTest.hT
plain = mkJoin hT AtomsNil [] ProjNil SetHead

selecting : String -> Rel renv cenv LogicalTest.hT
selecting fn = mkJoin hT AtomsNil [callBool fn] ProjNil SetHead

-- Each term holds its calls at one site; the names `functionsCalled` must give, in reading order.
callCases : List (String, List String, List String)
callCases =
  [ ("selection", functionsCalled (selecting {renv = []} {cenv = []} "f"), ["f"])
  , ("application argument", functionsCalled {renv = []} {cenv = []}
      (mkJoin hT AtomsNil [eqInt8 (callInt "f") (ELit TyInt8 (LitInteger 1))] ProjNil SetHead), ["f"])
  , ("call argument", functionsCalled {renv = []} {cenv = []}
      (mkJoin hT AtomsNil [ECall "f" TyBool (NamedCons "x" TyInt8 (callInt "g") NamedNil)] ProjNil SetHead),
     ["f", "g"])
  , ("call atom", functionsCalled {renv = []} {cenv = []}
      (mkJoin hT (AtomsSnoc AtomsNil (AtomCall "f" hQ (NamedCons "x" TyInt8 (callInt "g") NamedNil))) [callBool "h"]
              ProjNil SetHead), ["f", "g", "h"])
  , ("grouping", functionsCalled {renv = []} {cenv = []} (mkGroupBy hG (selecting "f") (GroupKey (callInt "g") GroupNil)),
     ["f", "g"])
  , ("order and limit", functionsCalled {renv = []} {cenv = []}
      (mkOrderLimit ExactOrder (selecting "f") (MkOrderBy (MkOrderKey (MkAnyExpr TyInt8 (callInt "g")) Asc) [])
                    (LimitTo (callInt "h"))), ["f", "g", "h"])
  , ("dependent join", functionsCalled {renv = []} {cenv = []}
      (mkDJoin DInner (selecting "f") (selecting "g") (InnerOut hG (ProjCons (callInt "h") ProjNil))), ["f", "g", "h"])
  , ("semijoin's right side", functionsCalled {renv = []} {cenv = []} (mkDJoin DSemi plain (selecting "f") SemiOut),
     ["f"])
  , ("let", functionsCalled {renv = []} {cenv = []} (mkLet (selecting "f") (selecting "g")), ["f", "g"])
  , ("fixpoint", functionsCalled {renv = []} {cenv = []} (mkFix (selecting "f") (selecting "g")), ["f", "g"])
  , ("union", functionsCalled {renv = []} {cenv = []} (mkFacetUnion plain (selecting "f") [plain, selecting "g"]),
     ["f", "g"])
  , ("none", functionsCalled {renv = []} {cenv = []} (mkFacetUnion plain plain []), []) ]

callFailures : List Failure
callFailures = concatMap (\(label, got, want) => failIf (got /= want) "functionsCalled" label) callCases

main : IO ()
main = do
  let failures = maskFailures ++ equalityFailures ++ renameFailures ++ callFailures
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
momentTy : RangeTy R
momentTy = RangeRefined momentSlot RangeInt8 Refl


-- An epoch reading of the variable x__1, printed.
epochSql : Resolution -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/LogicalTest.idr
epochSql res = case userName "Web" of
  IsUserName root => case (scalarRendered {r = R} {ar = 0} (FnTime (Epoch res)) [EUnqualCol (spell (Variable 1))]).render
                                  spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing) InStatement) of
=======
epochSql res = case identName "Web" of
  IsIdentName root => case (scalarRendered {r = R} {ar = 0} (FnTime (Epoch res)) [EUnqualCol (spell (Variable 1))]).render
                                  spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing)) of
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/LogicalTest.idr
    Done e => printExpr e
    _ => "no sql"
  NotIdentName _ => "no root"
=======
epochSql res = case userName "Web" of
  IsUserName root => case (scalarRendered {r = R} {ar = 0} (FnTime (Epoch res)) [EUnqualCol (spell (Variable 1))]).render
                                  spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing) InStatement) of
    Done e => printExpr e
    _ => "no sql"
  NotUserName _ _ => "no root"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
epochSql res = case userName "Web" of
  IsUserName root => case (scalarRendered {r = R} {ar = 0} (FnTime (Epoch res)) [EUnqualCol (spell (Variable 1))]).render
                                  spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing)) of
    Done e => printExpr e
    _ => "no sql"
  NotUserName _ _ => "no root"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- den's computes (Den.Lower.Schema's lease bound, Root's computed digest) resolve to the registry's functions at their
-- signatures' argument types, so a term over them types instead of reaching Build unresolved.
computeCases : List (String, Bool)
computeCases =
  [ ("plusMillis(timestamp, int8)", resolved (resolveCompute spellR layoutR Desc.Ast.FnPlusMillis [TyTimestamp, TyInt8]) (FnTime PlusMillis))
  , ("utcHour(timestamp)", resolved (resolveCompute spellR layoutR Desc.Ast.FnUtcHour [TyTimestamp]) (FnTime UtcHour))
  , ("framedSha256(text, sha256)", resolved (resolveCompute spellR layoutR Desc.Ast.FnFramedSha256 [TyText, TySha256])
                                            (Scalar.Registry.FnFramedSha256 (SendText ::: [SendSha256])))
  , ("sumDigest(sum) is a sha256, the sum's identity image", case resolveCompute spellR layoutR Desc.Ast.FnSumDigest [TySum sumSlot] of
      Found f => fnKey spellR f == fnKey spellR (Scalar.Registry.FnSumDigest (MkSumImage sumSlot (MkSlot FZ) (MkNonEmpty (MkArmImage (MkName "a" Refl) []) [])))
                   && sigReturn (scalarSig f) == TySha256
      Missing => False)
  , ("a sum holding a timestamp has no sumDigest", case resolveCompute spellR timedR Desc.Ast.FnSumDigest [TySum sumSlot] of
      Found _ => False
      Missing => True)
  , ("upper of a range of a refinement over int8 is a bound of the refinement", case resolveCompute spellR layoutR Desc.Ast.FnUpper [TyRange momentTy] of
      Found f => fnKey spellR f == fnKey spellR (FnRange Upper momentTy) && sigReturn (scalarSig f) == TyRefinement momentSlot
      Missing => False)
  , ("width of a range of a refinement over int8 is an int8", case resolveCompute spellR layoutR Desc.Ast.FnWidth [TyRange momentTy] of
      Found f => sigReturn (scalarSig f) == TyInt8
      Missing => False)
  , ("epochMicros(timestamp) is the transaction time's whole microseconds since 1970, an int8",
      resolved (resolveCompute spellR layoutR (Desc.Ast.FnEpoch ResolutionMicros) [TyTimestamp]) (FnTime (Epoch ResolutionMicros))
        && sigReturn (scalarSig {r = R} (FnTime (Epoch ResolutionMicros))) == TyInt8)
  , ("epochMillis(timestamp) is its whole milliseconds, an int8", resolved (resolveCompute spellR layoutR (Desc.Ast.FnEpoch ResolutionMillis) [TyTimestamp]) (FnTime (Epoch ResolutionMillis)))
  , ("an epoch reading at another type is no function", case resolveCompute spellR layoutR (Desc.Ast.FnEpoch ResolutionMicros) [TyDate] of
      Missing => True
      Found _ => False)
  , ("epochMicros prints timestamptz_send's microseconds since 2000 plus 1970's offset",
      epochSql ResolutionMicros == "pg_catalog.timestamptz_send(x__1)::int8 + 946684800000000")
  , ("epochMillis floors the exact milliseconds before the offset",
      epochSql ResolutionMillis == "pg_catalog.floor(pg_catalog.timestamptz_send(x__1)::int8 * 0.001)::int8 + 946684800000")
  , ("plusMillis at another type is no function", case resolveCompute spellR layoutR Desc.Ast.FnPlusMillis [TyTimestamp, TyText] of
      Missing => True
      Found _ => False) ]
  where
    resolved : Lookup (ScalarFn R) -> ScalarFn R -> Bool
    resolved (Found f) g = fnKey spellR f == fnKey spellR g
    resolved Missing _ = False

-- A range of timestamps, and a range of the refinement Test.Day over date.
rangeOfTimestamp : ScalarTy R
rangeOfTimestamp = TyRange (RangeBuiltin RangeTimestamp)

dayRange : ScalarTy R
dayRange = TyRange (RangeRefined daySlot RangeDate Refl)

-- A range's SQL type is its base's built-in range, the DDL's (a range of Day over date is a daterange).
rangeCases : List (String, Bool)
rangeCases =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/LogicalTest.idr
  [ ("a range of a refinement over date is a daterange, as its column's DDL states", case userName "Web" of
      IsUserName root => printType (sqlTypeOf spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing) InStatement) dayRange) == "daterange"
      NotUserName _ _ => False) ]
=======
  [ ("a range of a refinement over date is a daterange, as its column's DDL states", case identName "Web" of
      IsIdentName root => printType (sqlTypeOf spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing)) dayRange) == "daterange"
      NotIdentName _ => False) ]
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/LogicalTest.idr
=======
  [ ("a range of a refinement over date is a daterange, as its column's DDL states", case userName "Web" of
      IsUserName root => printType (sqlTypeOf spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing) InStatement) dayRange) == "daterange"
      NotUserName _ _ => False) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [ ("a range of a refinement over date is a daterange, as its column's DDL states", case userName "Web" of
      IsUserName root => printType (sqlTypeOf spellR (MkSqlNames root (\q => MkQualIdent (spell (UserSchema root)) (spell (UserSchema root))) (\_, _ => Missing)) dayRange) == "daterange"
      NotUserName _ _ => False) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- N-SWEEP's silent wrong answers, held: a compute outside its domain (add of two texts; a timestamp range's width,
-- which PostgreSQL types interval) resolves to no function, so the typer refuses it by name.
domainCases : List (String, Bool)
domainCases =
  [ ("add(text, text) is no function", case resolveCompute spellR layoutR Desc.Ast.FnAdd [TyText, TyText] of
      Missing => True
      Found _ => False)
  , ("width of a range of timestamps is no int8 function (PostgreSQL's is an interval)",
      case resolveCompute spellR layoutR Desc.Ast.FnWidth [rangeOfTimestamp] of
        Missing => True
        Found _ => False) ]

-- A sum Test.S of the arms a and b, each of no attribute, and a row of one column `s` of it.
sumRow : Heading R
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
sumRow = MkHeading [MkAttribute (Authored (identNameLit "s")) (TySum sumSlot)] Refl
=======
sumRow = MkHeading [MkAttribute (Authored (userNameLit "s")) (TySum sumSlot)] Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sumRow = MkHeading [MkAttribute (Authored (userNameLit "s")) (TySum sumSlot)] Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

sumResolver : TypeResolver R
sumResolver = MkTypeResolver scalar entry (\_ => Missing) (\_ => Undeclared) (\_, _ => Missing) spellR layoutR
  where
    scalar : TypeDesc -> Outcome (ScalarTy R)
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellIn spellR TyInt8))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    entry : UserName -> Lookup (TypeEntry R)
=======
    entry : String -> Lookup (TypeEntry R)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    entry : String -> Lookup (TypeEntry R)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    entry n = if n == sumQ.name then Found (SumType sumSlot (TyEnum tagSlot) [("a", []), ("b", [])]) else Missing

nameOf : String -> Name
nameOf s = case mkName s of
  IsName n => n
  EmptyName => MkName "empty" Refl

-- `cases s of tags`, each arm the integer 1, typed over the row: the refusal codes, "admitted", or the internal error.
casesOver : List String -> String
casesOver [] = "no arm"
casesOver (t :: ts) =
  let arm = \x => MkCaseArm (nameOf x) (ExprLiteral (ValueTyped (TypeScalar ScalarInt8) "1"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      faults = MkTermFaults (\a => UnknownAttribute (OfDecl (qual "R")) a NoNearest) (ComputedNotRowLocal (qual "R") "c") in
=======
      faults = MkTermFaults (\a => UnknownAttribute (qual "R") a NoNearest) (ComputedNotRowLocal (qual "R") "c") in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      faults = MkTermFaults (\a => UnknownAttribute (qual "R") a NoNearest) (ComputedNotRowLocal (qual "R") "c") in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case typeRowTerm sumResolver faults (qual "R") sumRow TyInt8 [] (ExprCases (ExprField (nameOf "s")) (MkNonEmpty (arm t) (map arm ts))) of
    Done _ => "admitted"
    Refused rs => joinBy " " (map refusalCode (neToList rs))
    Internal e => "internal: " ++ renderDoc (iceDoc e)

-- A case over a sum names each of its arms once: an unknown, a repeated or a missing arm is refused GZ0234, never
-- a case whose last arm stands for every other.
caseCases : List (String, Bool)
caseCases =
  [ ("a case naming each arm once is admitted", casesOver ["a", "b"] == "admitted")
  , ("a case missing an arm is refused GZ0234", casesOver ["a"] == "GZ0234")
  , ("a case naming an arm twice is refused GZ0234", casesOver ["a", "a", "b"] == "GZ0234")
  , ("a case naming an arm the sum has not is refused GZ0234", casesOver ["a", "b", "c"] == "GZ0234") ]

-- A constant Test.Rates (code text, rate int8) keyed by code, of the tuples (EUR, 2) and (USD, 1), and Test.Other of
-- the same heading, which is no constant; a program reads them under one atom, over the relation `atom` names.
ratesQ : QualName
ratesQ = qual "Rates"

ratesOver : QualName -> Heading R
ratesOver q = MkHeading [MkAttribute (Authored "code") TyText, MkAttribute (Authored "rate") TyInt8] Refl

constantResolver : TypeResolver R
constantResolver = MkTypeResolver scalar (\_ => Missing) (\_ => Missing) constant (\_, _ => Missing) spellR layoutR
  where
    scalar : TypeDesc -> Outcome (ScalarTy R)
    scalar (TypeScalar ScalarInt8) = Done TyInt8
    scalar _ = Internal (MkIce InTestDriver (Mistyping (LiteralKind (spellIn spellR TyInt8))))
    constant : Name -> ConstantOf R
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    constant n = if n.text == ratesQ.name.userNameText
=======
    constant n = if n.text == ratesQ.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    constant n = if n.text == ratesQ.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      then IsConstant (MkConstantEntry ratesQ (ratesOver ratesQ) (MkNonEmpty FZ [])
             [LitCons (LitText "EUR") (LitCons (LitTyped "2") LitNil), LitCons (LitText "USD") (LitCons (LitTyped "1") LitNil)])
      else if n.text == "Other" then NotConstant (qual "Other") else Undeclared

-- A program term over one atom of `atom`, with the text parameter `p`: the refusal codes, "admitted" with what it
-- types to (a literal's text, a column, or another term), or the internal error.
inProgram : QualName -> ExprDesc -> String
inProgram atom x =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:.jjconflict-side-0/compiler/ir/test/src/LogicalTest.idr
  let env = MkTermEnv (InProgram ReadsNoClaim) constantResolver "Test" (RegionAtoms 1 0 [(atom, ratesOver atom)] NoAtoms)
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  let env = MkTermEnv (InProgram ReadsNoClaim) constantResolver "Test" (RegionAtoms 1 0 [(OfDecl atom, ratesOver atom)] NoAtoms)
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/ir/test/src/LogicalTest.idr
              Missing Missing Missing (singletonMap (MkName "p" Refl) TyText) emptyMap [] [] in
=======
              Missing Missing Missing (singletonMap "p" TyText) emptyMap [] [] in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let env = MkTermEnv (InProgram ReadsNoClaim) constantResolver "Test" (RegionAtoms 1 0 [(atom, ratesOver atom)] NoAtoms)
              Missing Missing Missing (singletonMap "p" TyText) emptyMap [] [] in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let env = MkTermEnv (InProgram ReadsNoClaim) constantResolver "Test" (RegionAtoms 1 0 [(atom, ratesOver atom)] NoAtoms)
              Missing Missing Missing (singletonMap "p" TyText) emptyMap [] [] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case inferRaw env [ratesOver atom] x of
    Done (Typed (MkAnyExpr _ (ELit _ (LitTyped t)))) => "literal " ++ t
    Done (Typed (MkAnyExpr _ (ECol _ _))) => "column"
    Done (Typed (MkAnyExpr TyBool _)) => "boolean"
    Done _ => "admitted"
    Refused rs => joinBy " " (map refusalCode (neToList rs))
    Internal e => "internal: " ++ renderDoc (iceDoc e)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
lit : (s : String) -> {auto 0 ok : hasNul s = False} -> ExprDesc
lit s = ExprLiteral (ValueText (pgText s))
=======
lit : String -> ExprDesc
lit = ExprLiteral . ValueText
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lit : String -> ExprDesc
lit = ExprLiteral . ValueText
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- constantAt yields the attribute of its key's tuple only where the key is proved held (a literal key a tuple holds,
-- or the key attributes of an atom over the constant itself), refused GZ0235 otherwise; constantHas needs no proof.
constantCases : List (String, Bool)
constantCases =
  [ ("constantAt by a literal key a tuple holds is that tuple's attribute",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (lit "EUR") [])) == "literal 2")
  , ("constantAt by a literal key no tuple holds is refused GZ0235",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (lit "GBP") [])) == "GZ0235")
  , ("constantAt by a parameter is refused GZ0235 (the key is not proved held)",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (ExprParam (nameOf "p")) [])) == "GZ0235")
  , ("constantAt by the key of an atom over the constant reads that atom's attribute",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (ExprAttribute (safeNat 0) (nameOf "code")) [])) == "column")
  , ("constantAt by the key of an atom over another relation is refused GZ0235",
      inProgram (qual "Other") (ExprConstantAt (nameOf "Rates") (nameOf "rate") (MkNonEmpty (ExprAttribute (safeNat 0) (nameOf "code")) [])) == "GZ0235")
  , ("constantAt of an attribute the constant has not is refused GZ0103",
      inProgram ratesQ (ExprConstantAt (nameOf "Rates") (nameOf "fee") (MkNonEmpty (lit "EUR") [])) == "GZ0103")
  , ("constantHas of no declared relation is refused GZ0105",
      inProgram ratesQ (ExprConstantHas (nameOf "Nowhere") (MkNonEmpty (lit "EUR") [])) == "GZ0105")
  , ("constantHas by a parameter is a boolean",
      inProgram ratesQ (ExprConstantHas (nameOf "Rates") (MkNonEmpty (ExprParam (nameOf "p")) [])) == "boolean")
  , ("constantHas by more key terms than the key has is refused GZ0235",
      inProgram ratesQ (ExprConstantHas (nameOf "Rates") (MkNonEmpty (lit "EUR") [lit "x"])) == "GZ0235")
  , ("constantHas of a relation that is no constant is refused GZ0235",
      inProgram ratesQ (ExprConstantHas (nameOf "Other") (MkNonEmpty (lit "EUR") [])) == "GZ0235") ]

computeFailures : List Failure
computeFailures = concatMap (\(label, ok) => failIf (not ok) "resolveCompute" label) (computeCases ++ domainCases ++ rangeCases)
                   ++ concatMap (\(label, ok) => failIf (not ok) "cases" label) caseCases
                   ++ concatMap (\(label, ok) => failIf (not ok) "constants" label) constantCases

-- Control: a write's gate stands in the empty context: a literal (and a claim, by its spec) is a term of it.
gateOfLiteral : List (Expr {r = R} [] TyBool)
gateOfLiteral = [ELit TyBool (LitBool True)]

-- bug B41 (control gateOfLiteral): an authorization gate read as a filter of the rows it gates (v1's `match(gate)`
-- inside a write's body), so a caller it refuses got `unchanged`, never a refusal. A gate is typed in the empty
-- context (WriteIR.gates : List (Expr {r = R} [] TyBool)), refused GZ004 NotPermitted before any statement: no row is there
-- for it to read.
failing "Mismatch between: Found h and Missing"
  gateOfRow : (h : Heading R) -> ColIx h TyBool -> List (Expr {r = R} [] TyBool)
  gateOfRow h c = [ECol (MkRowIx 0 Refl) c]

------------------------------------------------------------------------------------------------------------------------
-- Digest lineage: a head carries a relation's digest link exactly while it copies both fields from one linked row
------------------------------------------------------------------------------------------------------------------------

-- DT (d sha256, t text); a linked reference declares d the digest of t, a plain one declares nothing.
hDT : Heading R
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
hDT = MkHeading [MkAttribute (Authored (identNameLit "d")) TySha256, MkAttribute (Authored (identNameLit "t")) TyText] Refl
=======
hDT = MkHeading [MkAttribute (Authored (userNameLit "d")) TySha256, MkAttribute (Authored (userNameLit "t")) TyText] Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
hDT = MkHeading [MkAttribute (Authored (userNameLit "d")) TySha256, MkAttribute (Authored (userNameLit "t")) TyText] Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

refDT : Bool -> RelRef LogicalTest.hDT
refDT linked = MkRelRef (qual "DT") hDT (MkNonEmpty (MkNonEmpty 1 []) [])
                        (if linked then [MkDigestOf DigestsText (MkColIx 0 TySha256 Refl) (MkColIx 1 TyText Refl)] else [])

copyDT : RowIx ctx LogicalTest.hDT -> RowIx ctx LogicalTest.hDT -> Proj ctx (attributes LogicalTest.hDT)
copyDT rd rt = ProjCons (ECol rd (MkColIx 0 TySha256 Refl)) (ProjCons (ECol rt (MkColIx 1 TyText Refl)) ProjNil)

oneDT : Bool -> Rel [] cenv LogicalTest.hDT
oneDT l = mkJoin hDT (AtomsSnoc AtomsNil (AtomRel (refDT l))) [] (copyDT (MkRowIx 0 Refl) (MkRowIx 0 Refl)) SetHead

-- Two atoms: the first (`deep`) is row 1, the second (`near`) row 0; each field is copied from row 1 when its flag is
-- set.
twoDT : (deep, near, dFar, tFar : Bool) -> Rel [] [] LogicalTest.hDT
twoDT deep near dFar tFar =
  mkJoin hDT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel (refDT deep))) (AtomRel (refDT near))) [] (copyDT (row dFar) (row tFar))
         BagHead
  where
    row : Bool -> RowIx [LogicalTest.hDT, LogicalTest.hDT] LogicalTest.hDT
    row False = MkRowIx 0 Refl
    row True = MkRowIx 1 Refl

carriesLink : Rel renv cenv LogicalTest.hDT -> Bool
carriesLink r = map (\(MkDigestOf _ d s) => (colPos d, colPos s)) (headDigests r) == [(0, 1)]

carriesNone : Rel renv cenv LogicalTest.hDT -> Bool
carriesNone r = null (headDigests r)

carries : Bool -> Rel renv cenv LogicalTest.hDT -> Bool
carries True = carriesLink
carries False = carriesNone

lineageFailures : List Failure
lineageFailures =
  concat [failIf (not (carries l (oneDT {cenv = []} l))) "headDigests one atom" (show l) | l <- bools]
  ++ concat [failIf (not (carries (dFar == tFar && (if dFar then deep else near)) (twoDT deep near dFar tFar)))
                    "headDigests two atoms" (show (the (List Bool) [deep, near, dFar, tFar]))
            | deep <- bools, near <- bools, dFar <- bools, tFar <- bools]
  ++ concat [failIf (not (carries (a && b) (mkFacetUnion (oneDT {cenv = []} a) (oneDT b) []))) "headDigests union" (show (the (List Bool) [a, b]))
            | a <- bools, b <- bools]
  ++ concat [failIf (not (carries l (mkDJoin DSemi (oneDT {cenv = []} l) (oneDT {cenv = [hDT]} False) SemiOut)))
                    "headDigests semijoin" (show l)
            | l <- bools]
  where
    bools : List Bool
    bools = [False, True]

------------------------------------------------------------------------------------------------------------------------
-- Instantiation (instExpr, instRel): the identity, thinning, row replacement, parameters, relation parameters, renaming
------------------------------------------------------------------------------------------------------------------------

-- A relation's rendering: every atom, builtin, term and output by its spelling, each node by its tag.
es : Expr {r = R} ctx t -> String
es e = "<" ++ exprSpelling spellR e ++ ">"

builtinSig : Builtin {r = R} ctx f -> String
builtinSig (BRest a b) = "Br" ++ es a ++ es b
builtinSig (BSplit a s) = "Bs" ++ es a ++ s.text
builtinSig (BSplitLast a s) = "Bl" ++ es a ++ s.text
builtinSig (BTokens a) = "Bt" ++ es a
builtinSig (BSeries a b) = "Bn" ++ es a ++ es b
builtinSig (BSumArm _ cell tag _) = "Ba" ++ es cell ++ tag

atomSig : Atom {r = R} renv cenv h -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
atomSig (AtomRel ref) = "R" ++ (relRefName ref).name.userNameText
atomSig (AtomDerived ref) = "D" ++ (derivedRefName ref).name.userNameText
atomSig (AtomLet _ ix) = "L" ++ show (letPos ix)
atomSig (AtomRows (RowsOfParam p) _) = "W" ++ p
atomSig (AtomRows RowsOfParent _) = "P"
atomSig (AtomRows (RowsAdded q) _) = "A" ++ q.name.userNameText
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
atomSig (AtomRel ref) = "R" ++ (relRefName ref).name
atomSig (AtomDerived ref) = "D" ++ (derivedRefName ref).name
atomSig (AtomLet _ ix) = "L" ++ show (letPos ix)
atomSig (AtomRows (RowsOfParam p) _) = "W" ++ p
atomSig (AtomRows RowsOfParent _) = "P"
atomSig (AtomRows (RowsAdded q) _) = "A" ++ q.name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
atomSig (AtomValues _ rows) = "V" ++ show (length rows)
atomSig (AtomCall fn _ args) = "C" ++ fn ++ namedSpelling spellR args

atomsSig : Atoms {r = R} renv cenv out -> List String
atomsSig AtomsNil = []
atomsSig (AtomsSnoc rest a) = atomsSig rest ++ [atomSig a]
atomsSig (AtomsBuiltin rest b _) = atomsSig rest ++ [builtinSig b]

groupingSig : Grouping {r = R} ctx fs -> String
groupingSig GroupNil = "."
groupingSig (GroupKey e rest) = "k" ++ es e ++ groupingSig rest
groupingSig (GroupAgg _ e _ rest) = "a" ++ es e ++ groupingSig rest

specSig : OrderSpec {r = R} cenv h -> String
specSig spec = orderSig (specOrder spec) ++ limitSig (specLimit spec)
  where
    keySig : OrderKey {r = R} ctx -> String
    keySig (MkOrderKey e Asc) = es e ++ "+"
    keySig (MkOrderKey e Desc) = es e ++ "-"
    orderSig : OrderBy {r = R} ctx -> String
    orderSig (MkOrderBy k ks) = concatMap keySig (k :: ks)
    limitSig : Limit {r = R} c -> String
    limitSig Unlimited = "u"
    limitSig (LimitTo e) = "t" ++ es e

mutual
  relSig : Rel {r = R} renv cenv h -> String
  relSig (Join _ atoms sel p sb _) =
    "J(" ++ joinBy "," (atomsSig atoms) ++ "|" ++ concatMap es sel ++ "|" ++ projSpelling spellR p
    ++ (case sb of { SetHead => "s"; BagHead => "b" }) ++ ")"
  relSig (GroupBy _ input g _) = "G(" ++ relSig input ++ "|" ++ groupingSig g ++ ")"
  relSig (OrderLimit input spec _) = "O(" ++ relSig input ++ "|" ++ specSig spec ++ ")"
  relSig (FacetUnion a b rest _) = "U(" ++ relSig a ++ relSig b ++ relsSig rest ++ ")"
  relSig (Fix base arm _) = "F(" ++ relSig base ++ relSig arm ++ ")"
  relSig (Let bound body _) = "T(" ++ relSig bound ++ relSig body ++ ")"
  relSig (DJoin k left right out _) =
    "D" ++ (case k of { DInner => "i"; DSemi => "s"; DAnti => "a"; DMark => "m" }) ++ "(" ++ relSig left ++ relSig right
    ++ (case out of { InnerOut _ p => projSpelling spellR p; _ => "" }) ++ ")"

  relsSig : List (Rel {r = R} renv cenv h) -> String
  relsSig [] = ""
  relsSig (q :: qs) = relSig q ++ relsSig qs

-- Two relations render alike and store one mask.
sameRel : Rel {r = R} renv cenv h -> Rel {r = R} renv2 cenv2 h2 -> Bool
sameRel a b = relSig a == relSig b && relMask a == relMask b

data AnyRel : List (Heading R) -> Type where
  MkAnyRel : {h : Heading R} -> Rel [] cenv h -> AnyRel cenv

colA, colB : ColIx LogicalTest.hP TyInt8
colA = MkColIx 0 TyInt8 Refl
colB = MkColIx 1 TyInt8 Refl

pOf : Rel [] cenv LogicalTest.hP
pOf = mkJoin hP (AtomsSnoc AtomsNil (AtomRel refP)) [] (identityProj hP) SetHead

emptyT : Rel renv cenv LogicalTest.hT
emptyT = mkJoin hT AtomsNil [] ProjNil SetHead

-- A call atom of a parameter, ordered by a parameter and limited by one.
callOrdered : Expr (LogicalTest.hP :: cenv) TyInt8 -> Rel [] cenv LogicalTest.hP
callOrdered key =
  mkOrderLimit (mkJoin hP (AtomsSnoc AtomsNil (AtomCall "f" hP (NamedCons "x" TyInt8 (EParam "x" TyInt8) NamedNil)))
                       [] (identityProj hP) BagHead)
               (ExactOrder (MkOrderBy (MkOrderKey key Asc) []) (LimitTo (EParam "n" TyInt8)))

-- A series builtin after an atom over P, from a parameter (or a term) to P's column a.
seriesOf : Expr (LogicalTest.hP :: cenv) TyInt8 -> Rel [] cenv LogicalTest.hT
seriesOf low =
  mkJoin hT (AtomsBuiltin (AtomsSnoc AtomsNil (AtomRel refP)) (BSeries low (ECol (MkRowIx 0 Refl) colA)) Refl) [] ProjNil BagHead

-- A let whose body reads its binding and the relation parameter rs.
letRows : Rel [] cenv LogicalTest.hT
letRows = mkLet emptyT (mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet hT (MkLetIx 0 Refl))) (AtomRows (RowsOfParam "rs") hQ))
                                [] ProjNil SetHead)

-- A region over Q under P's row, its selection reading Q's c and P's b.
regionUnderP : Rel [] (LogicalTest.hP :: cenv) LogicalTest.hT
regionUnderP = mkJoin hT (AtomsSnoc AtomsNil (AtomRel refQ)) [eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) colB)]
                      ProjNil SetHead

extras : (cenv : List (Heading R)) -> List (AnyRel cenv)
extras cenv =
  [ MkAnyRel (callOrdered {cenv} (EParam "k" TyInt8))
  , MkAnyRel (seriesOf {cenv} (EParam "lo" TyInt8))
  , MkAnyRel (letRows {cenv})
  , MkAnyRel (mkFix (emptyT {cenv}) (mkJoin hT (AtomsSnoc AtomsNil (AtomLet hT (MkLetIx 0 Refl))) [] ProjNil SetHead))
  , MkAnyRel (mkGroupBy hQ (pOf {cenv}) (GroupKey (ECol (MkRowIx 0 Refl) colB) GroupNil))
  , MkAnyRel (mkDJoin DInner (pOf {cenv}) (regionUnderP {cenv})
                      (InnerOut hQ (ProjCons (ECol (MkRowIx 1 Refl) colA) ProjNil))) ]

instTerms : (cenv : List (Heading R)) -> List (AnyRel cenv)
instTerms cenv = map MkAnyRel (regions cenv ++ composites cenv) ++ extras cenv

-- Identity, thin agreement on the correlation context (a row dropped below, and kept above a dropped one), and on the
-- relation environment.
instLawsAt : (cenv : List (Heading R)) -> Nat -> AnyRel cenv -> List Failure
instLawsAt cenv i (MkAnyRel q) =
  let label = "context depth " ++ show (length cenv) ++ ", term " ++ show i in
  failIf (not (sameRel (instRel ThinId (SubstThin ThinId) NoParams NoRows q) q)) "instRel identity" label
  ++ failIf (not (sameRel (instRel ThinId (SubstThin (Drop {y = hQ} ThinId)) NoParams NoRows q) (thinRel {c' = hQ :: cenv} (Drop ThinId) q)))
       "instRel (SubstThin t) = thinRel t" label
  ++ failIf (not (sameRel (instRel (Drop {y = hQ} ThinId) (SubstThin ThinId) NoParams NoRows q) (thinLets {r' = [hQ]} (Drop ThinId) q)))
       "instRel lt = thinLets lt" label
  ++ keepAbove cenv q label
  where
    keepAbove : (c : List (Heading R)) -> Rel [] c h -> String -> List Failure
    keepAbove [] _ _ = []
    keepAbove (x :: rest) q' l =
      let t = Keep {x} (Drop {y = hT} (ThinId {xs = rest})) in
      failIf (not (sameRel (instRel ThinId (SubstThin t) NoParams NoRows q') (thinRel t q'))) "instRel (SubstThin (Keep (Drop id))) = thinRel" l

-- The columns of a context, those of row `pos` read as the parameters a0, a1 when `params` (the reference a row
-- replacement by those parameters must render as).
colsBy : Bool -> Nat -> (ctx : List (Heading R)) -> List (Expr ctx TyInt8)
colsBy params pos ctx = concatMap rowCols (positions (length ctx))
  where
    positions : Nat -> List Nat
    positions Z = []
    positions (S n) = positions n ++ [n]
    rowCols : Nat -> List (Expr ctx TyInt8)
    rowCols p = case lookupRow ctx p of
      RowMissing => []
      RowFound h r => concatMap (\i => case lookupColAt h i of
        ColFound t c => case decEq t TyInt8 of
          Yes Refl => [if params && p == pos then EParam ("a" ++ show i) TyInt8 else ECol r c]
          No _ => []
        ColMissing => []) (positions (length (attributes h)))

selectionsBy : Bool -> Nat -> (ctx : List (Heading R)) -> List (List (Expr ctx TyBool))
selectionsBy params pos ctx = [] :: [[eqInt8 x y] | x <- colsBy params pos ctx, y <- colsBy params pos ctx]

-- Regions (zero, one or two atoms) whose selections read the context row at `k` (below the region's own atoms).
regionsBy : Bool -> Nat -> (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
regionsBy f k cenv =
  [mkJoin hT AtomsNil s ProjNil SetHead | s <- selectionsBy f k cenv]
  ++ [mkJoin hT (AtomsSnoc AtomsNil (AtomRel refP)) s ProjNil BagHead | s <- selectionsBy f (S k) (hP :: cenv)]
  ++ [mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refP)) (AtomRel refQ)) s ProjNil SetHead
     | s <- selectionsBy f (2 + k) (hQ :: hP :: cenv)]

replacedBy : Bool -> (cenv : List (Heading R)) -> List (Rel [] cenv LogicalTest.hT)
replacedBy f cenv = regionsBy f 0 cenv ++ [mkDJoin DSemi l r SemiOut | l <- take 3 (regionsBy f 0 cenv), r <- regionsBy f 1 (hT :: cenv)]

-- Row 0 (P) replaced by the parameters a0, a1: each term reads them where it read P's columns, every other row moved
-- down one: as the same term built reading the parameters, strengthened past row 0.
rowReplaceFailures : (rest : List (Heading R)) -> List Failure
rowReplaceFailures rest =
  let p = the (Proj rest (attributes LogicalTest.hP)) (ProjCons (EParam "a0" TyInt8) (ProjCons (EParam "a1" TyInt8) ProjNil)) in
  concatMap (\(i, qc, qp) =>
    let label = "rest depth " ++ show (length rest) ++ ", term " ++ show i in
    case strengthenRel (Thinned (Drop ThinId)) qp of
      StrongRel want => failIf (not (sameRel (instRel ThinId (SubstRow p (SubstThin ThinId)) NoParams NoRows qc) want))
                          "instRel (SubstRow p id) reads p for row 0" label
      RelReadsDropped => [MkFailure "row replacement reference reads row 0" label])
    (zip3 [0 .. 100000] (replacedBy False (hP :: rest)) (replacedBy True (hP :: rest)))

-- k maps to P's column a of the reader's row 0, x int8 to 5: under the order's own row and the builtin's atom the
-- placed term reads that row one further out.
paramsAt1 : ParamSub [LogicalTest.hP]
paramsAt1 = MkParamSub (\n, t => case decEq t TyInt8 of
  Yes Refl => if n == "k" || n == "lo" then Found (ECol (MkRowIx 0 Refl) colA) else if n == "x" then Found (ELit TyInt8 (LitInteger 5)) else Missing
  No _ => Missing)

paramFailures : List Failure
paramFailures =
  failIf (not (exprEq (instExpr (SubstThin ThinId) paramsAt1 (EParam "x" TyInt8)) (ELit {ctx = [hP]} TyInt8 (LitInteger 5))))
    "instExpr reads a held parameter" "x int8"
  ++ failIf (not (exprEq (instExpr (SubstThin ThinId) paramsAt1 (EParam "x" TyInt4)) (EParam {ctx = [hP]} "x" TyInt4)))
       "instExpr keeps a parameter held at another type" "x int4"
  ++ failIf (not (exprEq (instExpr (SubstThin ThinId) paramsAt1 (EParam "y" TyInt8)) (EParam {ctx = [hP]} "y" TyInt8)))
       "instExpr keeps an unheld parameter" "y"
  ++ failIf (not (sameRel (instRel ThinId (SubstThin ThinId) paramsAt1 NoRows (callOrdered {cenv = [hP]} (EParam "k" TyInt8)))
                          (callOrderedWant (ECol (MkRowIx 1 Refl) colA))))
       "instRel moves a parameter's term under the order's row" "k"
  ++ failIf (not (sameRel (instRel ThinId (SubstThin ThinId) paramsAt1 NoRows (seriesOf {cenv = [hP]} (EParam "lo" TyInt8)))
                          (seriesOf {cenv = [hP]} (ECol (MkRowIx 1 Refl) colA))))
       "instRel moves a parameter's term past the atoms before a builtin" "lo"
  where
    callOrderedWant : Expr [LogicalTest.hP, LogicalTest.hP] TyInt8 -> Rel [] [LogicalTest.hP] LogicalTest.hP
    callOrderedWant key =
      mkOrderLimit (mkJoin hP (AtomsSnoc AtomsNil (AtomCall "f" hP (NamedCons "x" TyInt8 (ELit TyInt8 (LitInteger 5)) NamedNil)))
                           [] (identityProj hP) BagHead)
                   (ExactOrder (MkOrderBy (MkOrderKey key Asc) []) (LimitTo (EParam "n" TyInt8)))

-- The callee's let body after placement: its binding as let 0, the reader's Q as let 1.
letRowsPlaced : Rel [LogicalTest.hT, LogicalTest.hQ] [] LogicalTest.hT
letRowsPlaced = mkJoin hT (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet hT (MkLetIx 0 Refl))) (AtomLet hQ (MkLetIx 1 Refl))) [] ProjNil SetHead

readQ : (hd : Heading R) -> Lookup (Atom [LogicalTest.hQ] [] hd)
readQ hd with (decEq hQ hd)
  readQ _ | Yes Refl = Found (AtomLet hQ (MkLetIx 0 Refl))
  readQ _ | No _ = Missing

readersQ : RowsSub [LogicalTest.hQ] []
readersQ = MkRowsSub (\p, hd => if p == "rs" then readQ hd else Missing)

-- rs maps to the reader's let 0 (of Q): under the callee's own let it is the reader's let 1.
rowsFailures : List Failure
rowsFailures =
  failIf (not (sameRel (instRel (Drop ThinId) (SubstThin ThinId) NoParams readersQ (letRows {cenv = []})) (mkLet emptyT letRowsPlaced)))
    "instRel places a relation parameter's atom under the callee's let" "rs"
  ++ failIf (not (sameRel (instRel (Drop ThinId) (SubstThin ThinId) NoParams (NoRows {renv' = [hQ]}) (letRows {cenv = []}))
                          (thinLets {r' = [hQ]} (Drop ThinId) (letRows {cenv = []}))))
       "instRel keeps an unheld relation parameter" "rs"

-- Positional names of an atom, as the binding row names them.
hPos1 : Heading R
hPos1 = MkHeading [MkAttribute (Positional 1 0) TyInt8, MkAttribute (Positional 1 1) TyText] Refl

hPos2 : Heading R
hPos2 = MkHeading [MkAttribute (Positional 2 0) TyInt8, MkAttribute (Positional 2 1) TyText] Refl

shiftAtom : AttrName -> AttrName
shiftAtom (Positional i j) = Positional (S i) j
shiftAtom a = a

renameFound : Lookup (Proj {r = R} ctx fs) -> List (ExprKey R) -> Bool
renameFound (Found p) ks = projKeys p == ks
renameFound Missing _ = False

renameRowFailures : List Failure
renameRowFailures =
  failIf (not (renameFound (renameRow {ctx = []} hP hP) (projKeys (identityProj {ctx = []} hP)))) "renameRow h h = identityProj h" "P"
  ++ failIf (not (renameFound (renameRowBy {ctx = []} shiftAtom hPos1 hPos2) [KCol 0 0, KCol 0 1]))
       "renameRowBy shifts positional names" "1 -> 2"
  ++ failIf (renameFound (renameRowBy {ctx = []} id hPos1 hPos2) [KCol 0 0, KCol 0 1])
       "renameRowBy refuses a name the target lacks" "1 -> 2 unshifted"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ++ failIf (renameFound (renameRow {ctx = []} hP (MkHeading [MkAttribute (Authored (identNameLit "a")) TyInt8, MkAttribute (Authored (identNameLit "b")) TyText] Refl)) [KCol 0 0, KCol 0 1])
=======
  ++ failIf (renameFound (renameRow {ctx = []} hP (MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyText] Refl)) [KCol 0 0, KCol 0 1])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ++ failIf (renameFound (renameRow {ctx = []} hP (MkHeading [MkAttribute (Authored (userNameLit "a")) TyInt8, MkAttribute (Authored (userNameLit "b")) TyText] Refl)) [KCol 0 0, KCol 0 1])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       "renameRow refuses a type that differs" "b int8 -> text"

-- The scalar law beside the proved one: instExpr (SubstThin t) NoParams e = thinExpr t e.
instExprFailures : List Failure
instExprFailures = concatMap (\(i, MkAnyExpr _ e) =>
    failIf (not (exprEq (instExpr (SubstThin (Drop {y = hT} ThinId)) NoParams e) (thinExpr (Drop ThinId) e))) "instExpr (SubstThin t) = thinExpr t" (show i)
    ++ failIf (not (exprEq (instExpr (SubstThin ThinId) NoParams e) e)) "instExpr identity" (show i))
  (zip [0 .. 100000] termSet)

instFailures : List Failure
instFailures =
  concatMap (\cenv => concatMap (\(i, q) => instLawsAt cenv i q) (zip [0 .. 100000] (instTerms cenv))) correlations
  ++ rowReplaceFailures [] ++ rowReplaceFailures [hQ]
  ++ paramFailures ++ rowsFailures ++ renameRowFailures ++ instExprFailures

main : IO ()
main = do
  let failures = maskFailures ++ equalityFailures ++ renameFailures ++ computeFailures ++ lineageFailures ++ instFailures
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
  case failures of
    [] => putStrLn ("grizzle-logical-test: every check holds (" ++ show termCount ++ " relational terms, "
                    ++ show (length termSet) ++ " scalar terms, " ++ show (length termSet * length termSet) ++ " pairs)")
    fs => do
      traverse_ (\(MkFailure p i) => putStrLn ("FAIL " ++ p ++ ": " ++ i)) fs
      putStrLn ("grizzle-logical-test: " ++ show (length fs) ++ " failures")
      exitFailure
