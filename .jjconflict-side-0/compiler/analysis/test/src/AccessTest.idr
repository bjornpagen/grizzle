||| The access read theorem checked by exhaustive finite search (grade 3 of the directive's four), against an evaluator written here,
||| independent of the checker: paired databases that agree on the principal's Read view and differ on hidden rows.
|||
||| Domain: Doc(id int8, org int8, v int8) keyed by (org, id), id in {0, 1}, org in {1, 2}, v in {0, 1}: every one of the
||| 81 keyed databases (each key absent or holding one v). The caller's claim C.org is 1; the parameter p ranges over
||| {0, 1}. The observation of a term at a database is what PostgreSQL may answer: its rows (a bag, canonical order) when
||| no evaluation fails, and whether some legal evaluation order fails (a selection's conjuncts may be evaluated in any
||| order on any row of the scanned product, hidden rows included; projections only on surviving rows).
|||
||| For every term of the corpus and grant: if Access.Terms.readingWith admits it, every two databases with equal views
||| give equal observations (soundness: one failure stops the landing). Each refused control is checked to have a pair
||| of databases that the observation tells apart (the refusal guards a real channel, seen by this evaluator).
module AccessTest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.UserName.Literal
import Decidable.Equality
import Data.List
import Data.Vect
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
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Access.Views
import Grizzle.Access.Terms

%default total

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Roster
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Access.Views
import Grizzle.Logical.Build
import Grizzle.Access.Terms
import Grizzle.Analysis.Catalogue
import Grizzle.Check.Catalogue
import Grizzle.TypeSpelling

%default total

-- Access.ErrorChannel.relationConstraints classifies every declared constraint by an exhaustive case over
-- ConstraintRole: every role is classified (classifiesEvery), and a classification that leaves a role out does not
-- type-check.
classifiesEvery : ConstraintRole s -> List ()
classifiesEvery (KeyOf _ _) = [()]
classifiesEvery (OverlapKeyOf _ _) = [()]
classifiesEvery (PartialKeyOf _ _ _) = [()]
classifiesEvery (ProbedKeyOf _ _) = [()]
classifiesEvery (InclusionOf _ _) = [()]
classifiesEvery (TupleOf _ _) = [()]
classifiesEvery (DenseSequenceOf _ _) = [()]
classifiesEvery (ProvedTupleOf _) = [()]
classifiesEvery (ProbedTupleOf _ _) = [()]
classifiesEvery (SequenceOf _) = [()]
classifiesEvery (FoldOf _) = [()]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
classifiesEvery (HierarchyOf _) = [()]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
classifiesEvery (HierarchyOf _) = [()]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
classifiesEvery (HierarchyOf _) = [()]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B31 (control classifiesEvery): the error channel's hand-kept list of constraint kinds left out the overlap key (23P01), its channel unproved
failing "forgetsOverlap is not covering"
  forgetsOverlap : ConstraintRole s -> List ()
  forgetsOverlap (KeyOf _ _) = [()]
  forgetsOverlap (InclusionOf _ _) = [()]
  forgetsOverlap (TupleOf _ _) = [()]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- kill (control classifiesEvery): a classification of the constraint kinds written before hierarchies left out the
-- hierarchy, whose slots' key (23505) and row law (23514) would reach no error channel
failing "forgetsHierarchy is not covering"
  forgetsHierarchy : ConstraintRole s -> List ()
  forgetsHierarchy (KeyOf _ _) = [()]
  forgetsHierarchy (OverlapKeyOf _ _) = [()]
  forgetsHierarchy (PartialKeyOf _ _ _) = [()]
  forgetsHierarchy (ProbedKeyOf _ _) = [()]
  forgetsHierarchy (InclusionOf _ _) = [()]
  forgetsHierarchy (TupleOf _ _) = [()]
  forgetsHierarchy (DenseSequenceOf _ _) = [()]
  forgetsHierarchy (ProvedTupleOf _) = [()]
  forgetsHierarchy (ProbedTupleOf _ _) = [()]
  forgetsHierarchy (SequenceOf _) = [()]
  forgetsHierarchy (FoldOf _) = [()]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- Fixtures
------------------------------------------------------------------------------------------------------------------------

qual : String -> QualName
qual n = MkQualName (MkSchemaName "T") n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
hDoc : Heading
hDoc = MkHeading (qual "Doc") [MkAttribute "id" TyInt8, MkAttribute "org" TyInt8, MkAttribute "v" TyInt8] Refl

hOne : Heading
hOne = MkHeading (qual "One") [MkAttribute "x" TyInt8] Refl

hTwo : Heading
hTwo = MkHeading (qual "Two") [MkAttribute "x" TyInt8, MkAttribute "y" TyInt8] Refl

doc : RelRef AccessTest.hDoc
doc = MkRelRef (qual "Doc") hDoc (MkNonEmpty (MkNonEmpty 1 [0]) [])

-- A column of a context row by name, as int8 (every attribute here is int8).
col : (ctx : List Heading) -> Nat -> String -> Expr ctx TyInt8
col ctx r n = case lookupRow ctx r of
  RowFound h ix => case lookupColNamed h n of
    ColFound t c => case sameScalarTy t TyInt8 of
      ScalarTysEqual Refl => ECol ix c
      ScalarTysDiffer => ELit TyInt8 (LitInteger 99)
    ColMissing => ELit TyInt8 (LitInteger 99)
  RowMissing => ELit TyInt8 (LitInteger 99)

applied : ScalarFn -> (t : ScalarTy) -> List (AnyExpr ctx) -> Expr ctx t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
hDoc : (Heading EmptyRoster)
hDoc = MkHeading [MkAttribute (Authored (userNameLit "id")) TyInt8, MkAttribute (Authored (userNameLit "org")) TyInt8, MkAttribute (Authored (userNameLit "v")) TyInt8] Refl

hOne : (Heading EmptyRoster)
hOne = MkHeading [MkAttribute (Authored (userNameLit "x")) TyInt8] Refl

hTwo : (Heading EmptyRoster)
hTwo = MkHeading [MkAttribute (Authored (userNameLit "x")) TyInt8, MkAttribute (Authored (userNameLit "y")) TyInt8] Refl

doc : RelRef {r = EmptyRoster} AccessTest.hDoc
doc = MkRelRef (qual "Doc") hDoc (MkNonEmpty (MkNonEmpty 1 [0]) []) []

-- A column of a context row by name, as int8 (every attribute here is int8).
col : (ctx : List (Heading EmptyRoster)) -> Nat -> UserName -> Expr {r = EmptyRoster} ctx TyInt8
col ctx r n = case lookupRow ctx r of
  RowFound h ix => case lookupColNamed h (Authored n) of
    ColFound t c => case decEq t TyInt8 of
      Yes Refl => ECol ix c
      No _ => ELit TyInt8 (LitInteger 99)
    ColMissing => ELit TyInt8 (LitInteger 99)
  RowMissing => ELit TyInt8 (LitInteger 99)

applied : (ScalarFn EmptyRoster) -> (t : (ScalarTy EmptyRoster)) -> List (AnyExpr {r = EmptyRoster} ctx) -> Expr {r = EmptyRoster} ctx t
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
applied f t args = case applyFn f args of
  Found x => case asTyped t x of
    IsTyped e => e
    NotTyped _ => ELit t (LitInteger 99)
  Missing => ELit t (LitInteger 99)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
cmp : CmpOp -> Expr ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
cmp op a b = applied (FnCompare op TyInt8) TyBool [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b]

divide : Expr ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyInt8
divide a b = applied (FnArith Div TyInt8) TyInt8 [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b]

claim : Expr ctx TyInt8
claim = EClaim "C" "org" TyInt8

param : Expr ctx TyInt8
param = EParam "p" TyInt8

lit : Integer -> Expr ctx TyInt8
lit i = ELit TyInt8 (LitInteger i)

oneDoc : Atoms [] cenv (AccessTest.hDoc :: cenv)
oneDoc = AtomsSnoc AtomsNil (AtomRel doc)

-- σ_sel Doc projected to one column.
docOne : (cenv : List Heading) -> List (Expr (AccessTest.hDoc :: cenv) TyBool) -> String -> Rel [] cenv AccessTest.hOne
docOne cenv sel c = mkJoin hOne oneDoc sel (ProjCons (col (hDoc :: cenv) 0 c) ProjNil) BagHead

-- σ_sel Doc projected to two columns.
docTwo : (cenv : List Heading) -> List (Expr (AccessTest.hDoc :: cenv) TyBool) -> String -> String -> Rel [] cenv AccessTest.hTwo
docTwo cenv sel a b = mkJoin hTwo oneDoc sel (ProjCons (col (hDoc :: cenv) 0 a) (ProjCons (col (hDoc :: cenv) 0 b) ProjNil)) BagHead

bound : (cenv : List Heading) -> Expr (AccessTest.hDoc :: cenv) TyBool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
cmp : CmpOp -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyBool
cmp op a b = applied (FnCompare op TyInt8) TyBool [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b]

divide : Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8
divide a b = applied (FnArith Div TyInt8) TyInt8 [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b]

-- The claim C.org, an int8 field of a token's payload (a fixture spec: the checker mints real ones from HeldClaims).
claimOf : String -> String -> Lookup (ClaimSpec EmptyRoster)
claimOf c f = case (userName c, userName f) of
  (IsUserName cu, IsUserName fu) => Found (mintClaimSpec (MkQualName (MkSchemaName "S") c) cu fu (FromToken AtPayload) TyInt8 TyInt8 InEveryArm)
  _ => Missing

orgClaim : Lookup (ClaimSpec EmptyRoster)
orgClaim = claimOf "C" "org"

claim : Expr {r = EmptyRoster} ctx TyInt8
claim = case orgClaim of
  Found k => case asTyped TyInt8 (MkAnyExpr _ (EClaim k)) of
    IsTyped e => e
    NotTyped _ => ELit TyInt8 (LitInteger 99)
  Missing => ELit TyInt8 (LitInteger 99)

param : Expr {r = EmptyRoster} ctx TyInt8
param = EParam "p" TyInt8

lit : Integer -> Expr {r = EmptyRoster} ctx TyInt8
lit i = ELit TyInt8 (LitInteger i)

oneDoc : Atoms {r = EmptyRoster} [] cenv (AccessTest.hDoc :: cenv)
oneDoc = AtomsSnoc AtomsNil (AtomRel doc)

-- σ_sel Doc projected to one column.
docOne : (cenv : List (Heading EmptyRoster)) -> List (Expr {r = EmptyRoster} (AccessTest.hDoc :: cenv) TyBool) -> UserName -> Rel {r = EmptyRoster} [] cenv AccessTest.hOne
docOne cenv sel c = mkJoin hOne oneDoc sel (ProjCons (col (hDoc :: cenv) 0 c) ProjNil) BagHead

-- σ_sel Doc projected to two columns.
docTwo : (cenv : List (Heading EmptyRoster)) -> List (Expr {r = EmptyRoster} (AccessTest.hDoc :: cenv) TyBool) -> UserName -> UserName -> Rel {r = EmptyRoster} [] cenv AccessTest.hTwo
docTwo cenv sel a b = mkJoin hTwo oneDoc sel (ProjCons (col (hDoc :: cenv) 0 a) (ProjCons (col (hDoc :: cenv) 0 b) ProjNil)) BagHead

bound : (cenv : List (Heading EmptyRoster)) -> Expr {r = EmptyRoster} (AccessTest.hDoc :: cenv) TyBool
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
bound cenv = cmp CmpEq (col (hDoc :: cenv) 0 "org") claim

------------------------------------------------------------------------------------------------------------------------
-- The independent evaluator
------------------------------------------------------------------------------------------------------------------------

-- A row: its values in heading order (every value here is an integer; a boolean is 0 or 1).
Row : Type
Row = List Integer

-- One evaluation's result: a value, or an error.
data Val = V Integer | Fails

record Env where
  constructor MkEnv
  db : List Row
  p : Integer

-- An erased-typed argument.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
data Arg : List Heading -> Type where
  MkArg : {0 t : ScalarTy} -> Expr ctx t -> Arg ctx

argList : Args ctx ts -> List (Arg ctx)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data Arg : List (Heading EmptyRoster) -> Type where
  MkArg : {0 t : (ScalarTy EmptyRoster)} -> Expr {r = EmptyRoster} ctx t -> Arg ctx

argList : Args {r = EmptyRoster} ctx ts -> List (Arg ctx)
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
argList ArgNil = []
argList (ArgCons x xs) = MkArg x :: argList xs

at : Nat -> List a -> Lookup a
at = indexList

boolV : Bool -> Val
boolV b = V (if b then 1 else 0)

mutual
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  eval : Env -> List Row -> Expr ctx t -> Val
=======
  eval : Env -> List Row -> Expr {r = EmptyRoster} ctx t -> Val
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  eval : Env -> List Row -> Expr {r = EmptyRoster} ctx t -> Val
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  eval : Env -> List Row -> Expr {r = EmptyRoster} ctx t -> Val
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  eval : Env -> List Row -> Expr {r = EmptyRoster} ctx t -> Val
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  eval _ rows (ECol r c) = case at (rowPos r) rows of
    Found row => case at (colPos c) row of
      Found x => V x
      Missing => Fails
    Missing => Fails
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  eval _ _ (EClaim _ _ _) = V 1
=======
  eval _ _ (EClaim _) = V 1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  eval _ _ (EClaim _) = V 1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  eval _ _ (EClaim _) = V 1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  eval _ _ (EClaim _) = V 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  eval e _ (EParam _ _) = V e.p
  eval _ _ (ELit _ (LitInteger i)) = V i
  eval _ _ (ELit _ (LitBool b)) = boolV b
  eval e rows (EApply (FnCompare op _) args) = case evalArgs e rows args of
    [V a, V b] => boolV (case op of
      CmpEq => a == b
      CmpNe => a /= b
      CmpLt => a < b
      CmpLe => a <= b
      CmpGt => a > b
      CmpGe => a >= b)
    _ => Fails
  eval e rows (EApply (FnArith Div _) args) = case evalArgs e rows args of
    [V a, V b] => if b == 0 then Fails else V (div a b)
    _ => Fails
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  eval e rows (EAnd x xs) = andAll (eval e rows x :: evalList e rows xs)
  eval _ _ _ = Fails

  evalArgs : Env -> List Row -> Args ctx ts -> List Val
  evalArgs _ _ ArgNil = []
  evalArgs e rows (ArgCons x xs) = eval e rows x :: evalArgs e rows xs

  evalList : Env -> List Row -> List (Expr ctx t) -> List Val
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  eval e rows (EAnd x y ys) = andAll (eval e rows x :: eval e rows y :: evalList e rows ys)
  eval _ _ _ = Fails

  evalArgs : Env -> List Row -> Args {r = EmptyRoster} ctx ts -> List Val
  evalArgs _ _ ArgNil = []
  evalArgs e rows (ArgCons x xs) = eval e rows x :: evalArgs e rows xs

  evalList : Env -> List Row -> List (Expr {r = EmptyRoster} ctx t) -> List Val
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
  evalList _ _ [] = []
  evalList e rows (x :: xs) = eval e rows x :: evalList e rows xs

  andAll : List Val -> Val
  andAll [] = V 1
  andAll (Fails :: _) = Fails
  andAll (V 0 :: rest) = case andAll rest of
    Fails => Fails
    _ => V 0
  andAll (V _ :: rest) = andAll rest

-- What PostgreSQL may do with one candidate row of a selection, its conjuncts in any order: keep it, drop it, fail.
data RowFate = Keep | Drop | MustFail | DropOrFail

fate : List Val -> RowFate
fate vs =
  let anyFalse = any (\v => case v of { V 0 => True; _ => False }) vs
      anyFail = any (\v => case v of { Fails => True; _ => False }) vs in
  case (anyFalse, anyFail) of
    (False, False) => Keep
    (True, False) => Drop
    (False, True) => MustFail
    (True, True) => DropOrFail

-- An observation: the rows of a run that does not fail (or none: every run fails), and whether some run fails.
record Obs where
  constructor MkObs
  okRows : Lookup (List Row)
  mayFail : Bool

Eq Obs where
  a == b = a.mayFail == b.mayFail && (case (a.okRows, b.okRows) of
    (Found x, Found y) => x == y
    (Missing, Missing) => True
    _ => False)

failsOnly : Obs
failsOnly = MkObs Missing True

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
projRow : Env -> List Row -> Proj ctx fs -> List Val
=======
projRow : Env -> List Row -> Proj {r = EmptyRoster} ctx fs -> List Val
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
projRow : Env -> List Row -> Proj {r = EmptyRoster} ctx fs -> List Val
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
projRow : Env -> List Row -> Proj {r = EmptyRoster} ctx fs -> List Val
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
projRow : Env -> List Row -> Proj {r = EmptyRoster} ctx fs -> List Val
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
projRow _ _ ProjNil = []
projRow e rows (ProjCons x rest) = eval e rows x :: projRow e rows rest

allVals : List Val -> Lookup Row
allVals [] = Found []
allVals (V x :: rest) = mapLookup (x ::) (allVals rest)
allVals (Fails :: _) = Missing

-- The atoms' candidate rows: the product of Doc's rows, in the context order (the last atom is row 0).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
candidates : Env -> Atoms [] cenv out -> List Row -> List (List Row)
candidates _ AtomsNil outer = [outer]
candidates e (AtomsSnoc rest (AtomRel _)) outer = [r :: c | c <- candidates e rest outer, r <- e.db]
candidates _ (AtomsSnoc _ _) _ = []

conjunctList : List (Expr ctx TyBool) -> List (Expr ctx TyBool)
conjunctList [] = []
conjunctList (EAnd a as :: rest) = a :: as ++ conjunctList rest
conjunctList (x :: rest) = x :: conjunctList rest

mutual
  evalRel : Env -> List Row -> Rel [] cenv h -> Obs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
candidates : Env -> Atoms {r = EmptyRoster} [] cenv out -> List Row -> List (List Row)
candidates _ AtomsNil outer = [outer]
candidates e (AtomsSnoc rest (AtomRel _)) outer = [r :: c | c <- candidates e rest outer, r <- e.db]
candidates _ (AtomsSnoc _ _) _ = []
candidates _ (AtomsBuiltin _ _ _) _ = []

conjunctList : List (Expr {r = EmptyRoster} ctx TyBool) -> List (Expr {r = EmptyRoster} ctx TyBool)
conjunctList [] = []
conjunctList (EAnd a b bs :: rest) = a :: b :: bs ++ conjunctList rest
conjunctList (x :: rest) = x :: conjunctList rest

mutual
  evalRel : Env -> List Row -> Rel {r = EmptyRoster} [] cenv h -> Obs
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
  evalRel e outer (Join _ atoms sel proj sb _) =
    let fates = map (\c => (c, fate (map (eval e c) (conjunctList sel)))) (candidates e atoms outer)
        mustFail = any (\(_, f) => case f of { MustFail => True; _ => False }) fates
        mayFail = any (\(_, f) => case f of { DropOrFail => True; _ => False }) fates
        kept = map fst (filter (\(_, f) => case f of { Keep => True; _ => False }) fates)
        projected = map (\c => allVals (projRow e c proj)) kept in
    if mustFail then failsOnly else
      case allFound projected of
        Found rows => MkObs (Found (distinctIf sb (sort rows))) mayFail
        Missing => failsOnly
  evalRel e outer (GroupBy _ input _ _) = case evalRel e outer input of
    MkObs (Found rows) f => MkObs (Found [[cast (length rows)]]) f
    o => o
  evalRel e outer (DJoin DSemi left right SemiOut _) = dependent e outer True left right
  evalRel e outer (DJoin DAnti left right AntiOut _) = dependent e outer False left right
  evalRel e outer (FacetUnion a b rest _) = unionObs (evalRel e outer a :: evalRel e outer b :: armsObs e outer rest)
  evalRel _ _ _ = failsOnly

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  armsObs : Env -> List Row -> List (Rel [] cenv h) -> List Obs
  armsObs _ _ [] = []
  armsObs e outer (a :: as) = evalRel e outer a :: armsObs e outer as

  dependent : Env -> List Row -> Bool -> Rel [] cenv l -> Rel [] (l :: cenv) r -> Obs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  armsObs : Env -> List Row -> List (Rel {r = EmptyRoster} [] cenv h) -> List Obs
  armsObs _ _ [] = []
  armsObs e outer (a :: as) = evalRel e outer a :: armsObs e outer as

  dependent : Env -> List Row -> Bool -> Rel {r = EmptyRoster} [] cenv l -> Rel {r = EmptyRoster} [] (l :: cenv) r -> Obs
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
  dependent e outer keepIfAny left right = case evalRel e outer left of
    MkObs (Found rows) f =>
      let inner = map (\row => (row, evalRel e (row :: outer) right)) rows
          anyFail = f || any (\(_, o) => o.mayFail) inner
          neverOk = any (\(_, o) => case o.okRows of { Missing => True; _ => False }) inner in
      if neverOk then failsOnly
      else MkObs (Found (map fst (filter (\(_, o) => case o.okRows of
                                                        Found [] => not keepIfAny
                                                        Found _ => keepIfAny
                                                        Missing => False) inner))) anyFail
    o => o

  allFound : List (Lookup Row) -> Lookup (List Row)
  allFound [] = Found []
  allFound (Found x :: rest) = mapLookup (x ::) (allFound rest)
  allFound (Missing :: _) = Missing

  distinctIf : SetOrBag -> List Row -> List Row
  distinctIf SetHead rows = nub rows
  distinctIf BagHead rows = rows

  unionObs : List Obs -> Obs
  unionObs os =
    let f = any (.mayFail) os in
    case allFound' (map (.okRows) os) of
      Found rows => MkObs (Found (nub (sort (concat rows)))) f
      Missing => failsOnly

  allFound' : List (Lookup (List Row)) -> Lookup (List (List Row))
  allFound' [] = Found []
  allFound' (Found x :: rest) = mapLookup (x ::) (allFound' rest)
  allFound' (Missing :: _) = Missing

------------------------------------------------------------------------------------------------------------------------
-- Databases and views
------------------------------------------------------------------------------------------------------------------------

-- Every keyed database: each (org, id) absent or holding v 0 or 1. Rows are [id, org, v].
databases : List (List Row)
databases = go [(o, i) | o <- [1, 2], i <- [0, 1]]
  where
    go : List (Integer, Integer) -> List (List Row)
    go [] = [[]]
    go ((o, i) :: ks) = [rest ++ more | rest <- go ks, more <- [[], [[i, o, 0]], [[i, o, 1]]]]

valueAt : Nat -> Row -> Integer
valueAt i r = case at i r of
  Found x => x
  Missing => 99

colIndex : String -> Nat
colIndex "id" = 0
colIndex "org" = 1
colIndex _ = 2

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The view a grant gives of a database: the bag π_cols σ_rows Doc (claims C.org = 1).
viewOf : ReadGrant -> List Row -> List Row
viewOf NoRead _ = []
viewOf (ReadGranted cols rows) db =
  sort (map (\r => map (\c => valueAt (colIndex c) r) cols) (filter (holds rows) db))
  where
    holds : ViewRows -> Row -> Bool
    holds EveryRow _ = True
    holds (ClaimBound bs) r = all (\b => at (colIndex b.attribute) r == Found 1) (neToList bs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The view a grant gives of a database: the bag σ_rows Doc, every column (claims C.org = 1).
viewOf : (ReadGrant EmptyRoster) -> List Row -> List Row
viewOf NoRead _ = []
-- A grant through a derived relation's body: no case of this table grants one (every case reads the base Doc), so it
-- shows nothing here.
viewOf ReadThroughBody _ = []
viewOf (ReadReleased _) _ = []
-- An import's barrier view: no case of this table reads one (every case reads the base Doc).
viewOf ReadThroughImport _ = []
viewOf (ReadGranted rows) db =
  sort (map (\r => map (\c => valueAt (colIndex c) r) ["id", "org", "v"]) (filter (holds rows) db))
  where
    holds : (ViewRows EmptyRoster) -> Row -> Bool
    holds EveryRow _ = True
    holds (ClaimBound bs) r = all (\b => at (colIndex (attrNameText b.attribute)) r == Found 1) (neToList bs)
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

------------------------------------------------------------------------------------------------------------------------
-- Cases
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
orgBinding : ClaimBinding
orgBinding = MkClaimBinding "org" TyInt8 "C" "org"

tenantAll : ReadGrant
tenantAll = ReadGranted ["id", "org", "v"] (ClaimBound (MkNonEmpty orgBinding []))

tenantNoV : ReadGrant
tenantNoV = ReadGranted ["id", "org"] (ClaimBound (MkNonEmpty orgBinding []))

everyNoV : ReadGrant
everyNoV = ReadGranted ["id", "org"] EveryRow
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The org-bound rows (every row where the fixture's claim is no spec, which never holds: its names are names, and the
-- cases expecting a refusal would then fail).
orgBound : (ViewRows EmptyRoster)
orgBound = case orgClaim of
  Found k => ClaimBound (MkNonEmpty (MkClaimBinding (Authored "org") TyInt8 k [] ViaClaim) [])
  Missing => EveryRow

tenantAll : (ReadGrant EmptyRoster)
tenantAll = ReadGranted orgBound

everyRow : (ReadGrant EmptyRoster)
everyRow = ReadGranted EveryRow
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

||| Admitted (and every view-equal pair observed alike); refused with a channel this evaluator shows; or refused for a
||| channel only PostgreSQL's physical layout shows (ties broken by heap order: research/RED-TEAM/probes/access-ties.sql),
||| which this evaluator does not model.
data Expect = Admitted | RefusedWithChannel | RefusedByLayout

record Case where
  constructor MkCase
  name : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  grant : ReadGrant
  term : SomeRel
  expect : Expect

top : {h : Heading} -> Rel [] [] h -> SomeRel
top {h} r = MkSomeRel [] [] h r

-- The right side of a dependent join under Doc's left row (the left row's id at row 1 of the right region).
underLeft : List (Expr [AccessTest.hDoc, AccessTest.hOne] TyBool) -> Rel [] [AccessTest.hOne] AccessTest.hOne
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  grant : (ReadGrant EmptyRoster)
  term : (SomeRel EmptyRoster)
  expect : Expect

top : {h : (Heading EmptyRoster)} -> Rel {r = EmptyRoster} [] [] h -> (SomeRel EmptyRoster)
top {h} r = MkSomeRel [] [] h r

-- The right side of a dependent join under Doc's left row (the left row's id at row 1 of the right region).
underLeft : List (Expr {r = EmptyRoster} [AccessTest.hDoc, AccessTest.hOne] TyBool) -> Rel {r = EmptyRoster} [] [AccessTest.hOne] AccessTest.hOne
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
underLeft sel = docOne [hOne] sel "id"

cases : List Case
cases =
  [ MkCase "bound read by key" tenantAll (top (docTwo [] [bound [], cmp CmpEq (col [hDoc] 0 "id") param] "id" "v")) Admitted
  , MkCase "bound read, claim on the left" tenantAll
      (top (docOne [] [cmp CmpEq claim (col [hDoc] 0 "org")] "v")) Admitted
  , MkCase "read without the binding" tenantAll (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "id") param] "id" "v")) RefusedWithChannel
  , MkCase "a raising condition beside the binding" tenantAll
      (top (docOne [] [bound [], cmp CmpGt (divide (lit 1) (col [hDoc] 0 "id")) (lit 0)] "id")) RefusedWithChannel
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , MkCase "a hidden column projected" tenantNoV (top (docOne [] [bound []] "v")) RefusedWithChannel
  , MkCase "a hidden column filtered" tenantNoV (top (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "v") param] "id")) RefusedWithChannel
  , MkCase "a hidden column of an every-row grant" everyNoV (top (docOne [] [] "v")) RefusedWithChannel
  , MkCase "every row, visible columns" everyNoV (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "id") param] "id" "org")) Admitted
  , MkCase "count of the bound rows" tenantAll
      (top (mkGroupBy hOne (docOne [] [bound []] "id") (GroupAgg AggCount (MkAnyExpr TyInt8 (lit 1)) GroupNil))) Admitted
  , MkCase "count of all rows" tenantAll
      (top (mkGroupBy hOne (docOne [] [] "id") (GroupAgg AggCount (MkAnyExpr TyInt8 (lit 1)) GroupNil))) RefusedWithChannel
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCase "every row, every column" everyRow (top (docTwo [] [cmp CmpEq (col [hDoc] 0 "id") param] "id" "org")) Admitted
  , MkCase "count of the bound rows" tenantAll
      (top (mkGroupBy hOne (docOne [] [bound []] "id") (GroupAgg AggCount (lit 1) CountRows GroupNil))) Admitted
  , MkCase "count of all rows" tenantAll
      (top (mkGroupBy hOne (docOne [] [] "id") (GroupAgg AggCount (lit 1) CountRows GroupNil))) RefusedWithChannel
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
  , MkCase "semijoin, both sides bound" tenantAll
      (top (mkDJoin DSemi (docOne [] [bound []] "id")
              (underLeft [bound [hOne], cmp CmpNe (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x")]) SemiOut)) Admitted
  , MkCase "semijoin, right side unbound" tenantAll
      (top (mkDJoin DSemi (docOne [] [bound []] "id")
              (underLeft [cmp CmpNe (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x")]) SemiOut)) RefusedWithChannel
  , MkCase "antijoin, right side unbound" tenantAll
      (top (mkDJoin DAnti (docOne [] [bound []] "id")
              (underLeft [cmp CmpEq (col [hDoc, hOne] 0 "id") (col [hDoc, hOne] 1 "x"), cmp CmpEq (col [hDoc, hOne] 0 "v") (lit 1)]) AntiOut)) RefusedWithChannel
  , MkCase "union of bound arms" tenantAll
      (top (mkFacetUnion (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "v") (lit 0)] "id") (docOne [] [bound [], cmp CmpEq (col [hDoc] 0 "id") param] "id") [])) Admitted
  , MkCase "ordered by every column, one row kept" tenantAll
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      (top (mkOrderLimit ExactOrder (docTwo [] [bound []] "id" "v")
              (MkOrderBy (MkOrderKey (MkAnyExpr TyInt8 (col [hTwo] 0 "x")) Asc) [MkOrderKey (MkAnyExpr TyInt8 (col [hTwo] 0 "y")) Asc])
              (LimitTo (lit 1)))) Admitted
  , MkCase "ordered by one column of two, one row kept" tenantAll
      (top (mkOrderLimit ExactOrder (docTwo [] [bound []] "id" "v")
              (MkOrderBy (MkOrderKey (MkAnyExpr TyInt8 (col [hTwo] 0 "y")) Asc) [])
              (LimitTo (lit 1)))) RefusedByLayout
  , MkCase "nearest first" tenantAll
      (top (mkOrderLimit NearestFirst (docTwo [] [bound []] "id" "v")
              (MkOrderBy (MkOrderKey (MkAnyExpr TyInt8 (col [hTwo] 0 "x")) Asc) [MkOrderKey (MkAnyExpr TyInt8 (col [hTwo] 0 "y")) Asc])
              (LimitTo (lit 1)))) RefusedByLayout
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) [MkOrderKey (col [hTwo] 0 "y") Asc])
              (LimitTo (lit 1))))) Admitted
  , MkCase "ordered by one column of two, one row kept" tenantAll
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (ExactOrder (MkOrderBy (MkOrderKey (col [hTwo] 0 "y") Asc) []) (LimitTo (lit 1))))) RefusedByLayout
  , MkCase "nearest first" tenantAll
      (top (mkOrderLimit (docTwo [] [bound []] "id" "v")
              (NearestFirst (MkOrderBy (MkOrderKey (col [hTwo] 0 "x") Asc) [MkOrderKey (col [hTwo] 0 "y") Asc]) (lit 1)))) RefusedByLayout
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
  , MkCase "union with an unbound arm" tenantAll
      (top (mkFacetUnion (docOne [] [bound []] "id") (docOne [] [cmp CmpEq (col [hDoc] 0 "v") (lit 1)] "id") [])) RefusedWithChannel
  ]

------------------------------------------------------------------------------------------------------------------------
-- The check
------------------------------------------------------------------------------------------------------------------------

site : Site
site = MkSite (MkDeclPath DeclPrincipal (qual "P")) (MkDeclPath DeclQuery (qual "q")) []

admitted : Case -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
admitted c = case readingWith site (\q => if q == qual "Doc" then c.grant else NoRead) [c.term] of
  Done _ => True
  _ => False

observe : SomeRel -> List Row -> Integer -> Obs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
admitted c = case readingWith site (refinementEqOf EmptyRoster) (\q => if q == qual "Doc" then c.grant else NoRead) [c.term] of
  Done _ => True
  _ => False

observe : (SomeRel EmptyRoster) -> List Row -> Integer -> Obs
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
observe (MkSomeRel [] [] _ r) db p = evalRel (MkEnv db p) [] r
observe _ _ _ = failsOnly

-- A pair of databases with equal views and different observations, if any.
leak : Case -> Lookup String
leak c = firstFound one [(a, b, p) | a <- databases, b <- databases, p <- [0, 1]]
  where
    one : (List Row, List Row, Integer) -> Lookup String
    one (a, b, p) =
      if viewOf c.grant a == viewOf c.grant b && not (observe c.term a p == observe c.term b p)
        then Found ("D1 " ++ show a ++ " D2 " ++ show b ++ " p " ++ show p) else Missing

verdict : Case -> List String
verdict c = case (c.expect, admitted c, leak c) of
  (Admitted, True, Missing) => []
  (Admitted, True, Found w) => ["UNSOUND: " ++ c.name ++ " admitted, yet " ++ w]
  (Admitted, False, _) => ["refused, expected admitted: " ++ c.name]
  (RefusedWithChannel, False, Found _) => []
  (RefusedWithChannel, False, Missing) => ["control without a channel (the evaluator sees no leak): " ++ c.name]
  (RefusedWithChannel, True, Found w) => ["UNSOUND: " ++ c.name ++ " admitted, yet " ++ w]
  (RefusedWithChannel, True, Missing) => ["admitted, expected refused: " ++ c.name]
  (RefusedByLayout, False, _) => []
  (RefusedByLayout, True, _) => ["admitted, expected refused (ties broken by layout): " ++ c.name]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
covering
main : IO ()
main = do
  let failures = concatMap verdict cases
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Lock keys of claims: two claims that share a field name (Org.id, Team.id) are two keys; one claim is one key.
claimKeyFailures : List String
claimKeyFailures = case (claimOf "Org" "id", claimOf "Team" "id", claimOf "Org" "id") of
  (Found org, Found team, Found org2) =>
    (if the (KeyTerm SpellText) (claimKey org) == claimKey team then ["Org.id and Team.id lock one key"] else [])
    ++ (if the (KeyTerm SpellText) (claimKey org) == claimKey org2 then [] else ["one claim locks two keys"])
  _ => ["the fixture's claims are no specs"]

covering
main : IO ()
main = do
  let failures = concatMap verdict cases ++ claimKeyFailures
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
  traverse_ putStrLn failures
  putStrLn ("access: " ++ show (length cases) ++ " cases over " ++ show (length databases) ++ " databases, "
            ++ show (length failures) ++ " failures")
  if null failures then pure () else exitFailure
