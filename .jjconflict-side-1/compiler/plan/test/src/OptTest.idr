||| Checks of the optimizer's rules on hand-built instances, through `Opt.Rules.fire`, the one path a pass takes: each
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| rule fires on its instance and leaves the shape it states, each rewritten term's stored masks are its recomputed ones
||| (`masksCorrect`), each rule lowers its pass's measure, and each rule leaves alone the near miss its body excludes (the
=======
||| rule fires on its instance and leaves the shape it states (its stored masks are its formulas by type), each rule lowers its pass's measure, and each rule leaves alone the near miss its body excludes (the
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| rule fires on its instance and leaves the shape it states (its stored masks are its formulas by type), each rule lowers its pass's measure, and each rule leaves alone the near miss its body excludes (the
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| rule fires on its instance and leaves the shape it states (its stored masks are its formulas by type), each rule lowers its pass's measure, and each rule leaves alone the near miss its body excludes (the
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| rule fires on its instance and leaves the shape it states (its stored masks are its formulas by type), each rule lowers its pass's measure, and each rule leaves alone the near miss its body excludes (the
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| kill of that condition), the call-bearing near misses among them (a discarded or newly evaluated call). Every logged
||| relation's passes replay from its original term (`replayPassed`, provably to the result, one instance per rule fired). The mechanized bag algebra and its wrong constructions are `BagTheory`; the
||| wrong constructions of an IR contraction are below (`contractionFunctional`, and `failing` blocks).
module OptTest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Base.Prelude
import Data.DPair
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import CatalogueTest
import Grizzle.Base.Prelude
import Data.DPair
import Grizzle.Types
import Grizzle.Roster
import Data.Vect
import Grizzle.Schema.Names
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
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Passes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Opt.Inclusion
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Opt.Inclusion
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Opt.Inclusion
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Opt.Inclusion
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import BagTheory
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import System

%default total

--------------------------------------------------------------------------------------------------------------------
-- Fixtures: a relation t(flag bool, k int8) keyed by k (attributes ascend by name)

public export
qn : String -> QualName
qn n = MkQualName (MkSchemaName "t") n

public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyF : Attribute
keyF = MkAttribute "k" TyInt8

public export
flagF : Attribute
flagF = MkAttribute "flag" TyBool

public export
HeadT : Heading
HeadT = MkHeading (qn "t") [flagF, keyF] Refl

||| The heading of t grouped by k with one aggregate m.
public export
HeadG : Heading
HeadG = MkHeading (qn "g") [MkAttribute "k" TyInt8, MkAttribute "m" TyInt8] Refl

public export
RefT : RelRef HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) [])

||| The key column of t at row 0.
key0 : Expr (HeadT :: ctx) TyInt8
key0 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)

||| The flag column of t at row 0, and of the left row (row 0) under a dependent join's right side of no atom.
flag0 : Expr (HeadT :: ctx) TyBool
flag0 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)

idT : Proj (HeadT :: ctx) (attributes HeadT)
idT = ProjCons flag0 (ProjCons key0 ProjNil)

lit : Bool -> Expr ctx TyBool
lit b = ELit TyBool (LitBool b)

||| A region over one atom of t.
regionT : List (Expr (HeadT :: cenv) TyBool) -> SetOrBag -> Rel renv cenv HeadT
regionT sel sb = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) sel idT sb

||| A region of no atom under the left row t (a right side that reads only the left row).
rowTest : List (Expr (HeadT :: cenv) TyBool) -> Rel renv (HeadT :: cenv) (MkHeading (qn "test") [] Refl)
rowTest sel = mkJoin (MkHeading (qn "test") [] Refl) AtomsNil sel ProjNil SetHead

selectionOf : Rel renv cenv h -> Nat
selectionOf (Join _ _ sel _ _ _) = length sel
selectionOf _                    = 0

isRegion : Rel renv cenv h -> Bool
isRegion (Join _ _ _ _ _ _) = True
isRegion _                  = False

atomsOf : Rel renv cenv h -> Nat
atomsOf (Join _ atoms _ _ _ _) = atomsCount atoms
atomsOf _                      = 0

isLet : Rel renv cenv h -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyF : Attribute EmptyRoster
keyF = MkAttribute (Authored (userNameLit "k")) TyInt8

public export
flagF : Attribute EmptyRoster
flagF = MkAttribute (Authored (userNameLit "flag")) TyBool

public export
HeadT : Heading EmptyRoster
HeadT = MkHeading [flagF, keyF] Refl

||| The heading of t grouped by k with one aggregate m.
public export
HeadG : Heading EmptyRoster
HeadG = MkHeading [MkAttribute (Authored (userNameLit "k")) TyInt8, MkAttribute (Authored (userNameLit "m")) TyInt8] Refl

||| The heading of t grouped by k with its mean m (a mean of int8 is a numeric).
public export
HeadM : Heading EmptyRoster
HeadM = MkHeading [MkAttribute (Authored (userNameLit "k")) TyInt8, MkAttribute (Authored (userNameLit "m")) (TyNumeric NumericAny)] Refl

public export
RefT : RelRef {r = EmptyRoster} HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) []) []

||| The key column of t at row 0.
public export
key0 : Expr {r = EmptyRoster} (HeadT :: ctx) TyInt8
key0 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)

||| The flag column of t at row 0, and of the left row (row 0) under a dependent join's right side of no atom.
public export
flag0 : Expr {r = EmptyRoster} (HeadT :: ctx) TyBool
flag0 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)

public export
idT : Proj {r = EmptyRoster} (HeadT :: ctx) (attributes HeadT)
idT = ProjCons flag0 (ProjCons key0 ProjNil)

public export
lit : Bool -> Expr {r = EmptyRoster} ctx TyBool
lit b = ELit TyBool (LitBool b)

||| A region over one atom of t.
regionT : List (Expr {r = EmptyRoster} (HeadT :: cenv) TyBool) -> SetOrBag -> Rel renv cenv HeadT
regionT sel sb = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) sel idT sb

||| A region of no atom under the left row t (a right side that reads only the left row).
rowTest : List (Expr {r = EmptyRoster} (HeadT :: cenv) TyBool) -> Rel renv (HeadT :: cenv) (MkHeading [] Refl)
rowTest sel = mkJoin (MkHeading [] Refl) AtomsNil sel ProjNil SetHead

selectionOf : Rel {r = EmptyRoster} renv cenv h -> Nat
selectionOf (Join _ _ sel _ _ _) = length sel
selectionOf _                    = 0

isRegion : Rel {r = EmptyRoster} renv cenv h -> Bool
isRegion (Join _ _ _ _ _ _) = True
isRegion _                  = False

atomsOf : Rel {r = EmptyRoster} renv cenv h -> Nat
atomsOf (Join _ atoms _ _ _ _) = atomsCount atoms
atomsOf _                      = 0

isLet : Rel {r = EmptyRoster} renv cenv h -> Bool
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
isLet (Let _ _ _) = True
isLet _           = False

||| A let whose body is a region of `n` atoms.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
letOfRegion : Nat -> Rel renv cenv h -> Bool
letOfRegion n (Let _ body _) = isRegion body && atomsOf body == n
letOfRegion _ _              = False

||| A semijoin whose left side selects `l` conjuncts and whose right side selects `r`.
semiSelecting : Nat -> Nat -> Rel renv cenv h -> Bool
semiSelecting l r (DJoin DSemi left right SemiOut _) = selectionOf left == l && selectionOf right == r
semiSelecting _ _ _                                  = False

||| Two nested lets whose body is a region of two atoms (the independent pair).
pairOfLets : Rel renv cenv h -> Bool
pairOfLets (Let _ inner _) = letOfRegion 2 inner
pairOfLets _               = False

setHeaded : Rel renv cenv h -> Bool
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
letOfRegion : Nat -> Rel {r = EmptyRoster} renv cenv h -> Bool
letOfRegion n (Let _ body _) = isRegion body && atomsOf body == n
letOfRegion _ _              = False

||| A semijoin whose left side selects `l` conjuncts and whose right side selects `n`.
semiSelecting : Nat -> Nat -> Rel {r = EmptyRoster} renv cenv h -> Bool
semiSelecting l n (DJoin DSemi left right SemiOut _) = selectionOf left == l && selectionOf right == n
semiSelecting _ _ _                                  = False

||| Two nested lets whose body is a region of two atoms (the independent pair).
pairOfLets : Rel {r = EmptyRoster} renv cenv h -> Bool
pairOfLets (Let _ inner _) = letOfRegion 2 inner
pairOfLets _               = False

setHeaded : Rel {r = EmptyRoster} renv cenv h -> Bool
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
setHeaded (Join _ _ _ _ SetHead _) = True
setHeaded _                        = False

||| The flag of correlation row 0 read from a region of one atom (row 1 of its row context).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
outerFlag : Expr (x :: HeadT :: ctx) TyBool
outerFlag = ECol (MkRowIx 1 Refl) (MkColIx 0 TyBool Refl)

||| A region over t and one constant row of t.
withConstant : Rel renv cenv HeadT
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
outerFlag : Expr {r = EmptyRoster} (x :: HeadT :: ctx) TyBool
outerFlag = ECol (MkRowIx 1 Refl) (MkColIx 0 TyBool Refl)

||| A region over t and one constant row of t.
withConstant : Rel {r = EmptyRoster} renv cenv HeadT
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
withConstant =
  mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT)) (AtomValues HeadT [LitCons (LitBool True) (LitCons (LitInteger 1) LitNil)]))
    [flag0] idT BagHead

||| Two int8 terms equal.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
eqInt8 : Expr ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
=======
eqInt8 : Expr {r = EmptyRoster} ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
eqInt8 : Expr {r = EmptyRoster} ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
eqInt8 : Expr {r = EmptyRoster} ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
eqInt8 : Expr {r = EmptyRoster} ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
eqInt8 a b = case applyFn (FnCompare CmpEq TyInt8) [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b] of
  Found x => case asTyped TyBool x of
    IsTyped e  => e
    NotTyped _ => lit False
  Missing => lit False

||| t, a constant row of t's heading, then t again, the two reads of t equal on their key (or not), read at the last.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
selfJoin : Bool -> Rel [] [] HeadT
=======
selfJoin : Bool -> Rel {r = EmptyRoster} [] [] HeadT
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
selfJoin : Bool -> Rel {r = EmptyRoster} [] [] HeadT
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
selfJoin : Bool -> Rel {r = EmptyRoster} [] [] HeadT
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
selfJoin : Bool -> Rel {r = EmptyRoster} [] [] HeadT
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
selfJoin keyed =
  mkJoin HeadT
    (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT))
                          (AtomValues HeadT [LitCons (LitBool True) (LitCons (LitInteger 1) LitNil)]))
               (AtomRel RefT))
    (if keyed then [eqInt8 key0 (ECol (MkRowIx 2 Refl) (MkColIx 1 TyInt8 Refl))] else [])
    idT BagHead

||| The fixtures read no call, so no call's bound is ever asked for, and every relation they read is a base relation.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
noCalls : SizeEnv
noCalls = MkSizeEnv (\_, _ => Declared 1) (\_ => BaseRows)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
noCalls : SizeEnv
noCalls = MkSizeEnv (\_ => Declared 1) (\_ => BaseRows)

||| The optimizer's facts over the fixtures: their sizes, and no inclusion.
public export
noFacts : OptFacts EmptyRoster
noFacts = MkOptFacts noCalls ReadCall []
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

--------------------------------------------------------------------------------------------------------------------
-- Reporting

record Failure where
  constructor MkFailure
  check : String

expect : Bool -> String -> List Failure
expect ok name = if ok then [] else [MkFailure name]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The environment the checks fire rules under (no let encloses a fixture).
env0 : RuleEnv []
env0 = MkRuleEnv noCalls ReadBounds NoBindings

||| A rule fired at its instance: its term's masks correct, its pass measure lowered, and a predicate of its shape.
fires : String -> PassId -> RuleId -> (q : Rel [] [] h) -> (Rel [] [] h -> Bool) -> List Failure
fires name p r q shape = case fire env0 r q of
  Declined         => [MkFailure (name ++ ": did not fire")]
  Broke _ why      => [MkFailure (name ++ ": inconsistent: " ++ why)]
  Rewrote _ q' _   =>
    expect (masksCorrect q') (name ++ ": masks") ++
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The environment the contraction checks below read: Simplify's, no let enclosing a fixture.
public export
env0 : PassEnv {r = EmptyRoster} Simplify []
env0 = SimplifyEnv noCalls NoBindings

||| A rule fired at its instance under its pass's environment: its term's masks correct, its pass measure lowered, and a
||| predicate of its shape.
fires : String -> (p : PassId) -> RuleOf p -> (q : Rel {r = EmptyRoster} [] [] h) -> (Rel [] [] h -> Bool) -> List Failure
fires name p rl q shape = case fire (passEnv noFacts p) rl q of
  Declined         => [MkFailure (name ++ ": did not fire")]
  Broke _ why      => [MkFailure (name ++ ": inconsistent: " ++ renderDoc (iceDoc why))]
  Rewrote _ q' _   =>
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
    expect (measureOf p q' < measureOf p q) (name ++ ": measure") ++
    expect (shape q') (name ++ ": shape")

||| A rule left alone at its near miss.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
leaves : String -> RuleId -> (q : Rel [] [] h) -> List Failure
leaves name r q = case fire env0 r q of
  Declined       => []
  Rewrote _ _ _  => [MkFailure (name ++ ": fired on its near miss")]
  Broke _ why    => [MkFailure (name ++ ": inconsistent on its near miss: " ++ why)]

||| A region over one call f() of t's heading, under a selection.
callRegion : List (Expr (HeadT :: cenv) TyBool) -> Rel renv cenv HeadT
callRegion sel = mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) sel idT SetHead

||| A region over an empty constant atom and a call f(): empty by its form, its call still evaluated by the term.
emptyWithCall : Rel renv cenv HeadT
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
leaves : String -> {p : PassId} -> RuleOf p -> (q : Rel {r = EmptyRoster} [] [] h) -> List Failure
leaves name rl q = case fire (passEnv noFacts p) rl q of
  Declined       => []
  Rewrote _ _ _  => [MkFailure (name ++ ": fired on its near miss")]
  Broke _ why    => [MkFailure (name ++ ": inconsistent on its near miss: " ++ renderDoc (iceDoc why))]

||| A region over one call f() of t's heading, under a selection.
callRegion : List (Expr {r = EmptyRoster} (HeadT :: cenv) TyBool) -> Rel renv cenv HeadT
callRegion sel = mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) sel idT SetHead

||| A region over an empty constant atom and a call f(): empty by its form, its call still evaluated by the term.
emptyWithCall : Rel {r = EmptyRoster} renv cenv HeadT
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
emptyWithCall = mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomValues HeadT [])) (AtomCall "f" HeadT NamedNil)) []
                  (thinProj (Drop ThinId) idT) BagHead

--------------------------------------------------------------------------------------------------------------------
-- Simplify

simplifyChecks : List Failure
simplifyChecks =
  let withTrue = regionT {renv = []} {cenv = []} [lit True, flag0] BagHead
      withFalse = regionT {renv = []} {cenv = []} [flag0, lit False] BagHead
      twice = regionT {renv = []} {cenv = []} [flag0, flag0] BagHead
      plain = regionT {renv = []} {cenv = []} [flag0] BagHead
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  in fires "SelectTrue" Simplify SelectTrue withTrue (\r => selectionOf r == 1)
  ++ fires "SelectFalse" Simplify SelectFalse withFalse isEmpty
  ++ fires "SelectDuplicate" Simplify SelectDuplicate twice (\r => selectionOf r == 1)
=======
  in fires "SelectTrue" Simplify SelectTrue withTrue (\x => selectionOf x == 1)
  ++ fires "SelectFalse" Simplify SelectFalse withFalse isEmpty
  ++ fires "SelectDuplicate" Simplify SelectDuplicate twice (\x => selectionOf x == 1)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  in fires "SelectTrue" Simplify SelectTrue withTrue (\x => selectionOf x == 1)
  ++ fires "SelectFalse" Simplify SelectFalse withFalse isEmpty
  ++ fires "SelectDuplicate" Simplify SelectDuplicate twice (\x => selectionOf x == 1)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  in fires "SelectTrue" Simplify SelectTrue withTrue (\x => selectionOf x == 1)
  ++ fires "SelectFalse" Simplify SelectFalse withFalse isEmpty
  ++ fires "SelectDuplicate" Simplify SelectDuplicate twice (\x => selectionOf x == 1)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  in fires "SelectTrue" Simplify SelectTrue withTrue (\x => selectionOf x == 1)
  ++ fires "SelectFalse" Simplify SelectFalse withFalse isEmpty
  ++ fires "SelectDuplicate" Simplify SelectDuplicate twice (\x => selectionOf x == 1)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ leaves "SelectTrue" SelectTrue plain
  ++ leaves "SelectFalse" SelectFalse plain
  ++ leaves "SelectDuplicate" SelectDuplicate plain
  ++ leaves "EmptyRegion" EmptyRegion plain
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ++ fires "ConstantRow" Simplify ConstantRow withConstant (\r => atomsOf r == 1)
  ++ fires "EmptyArm lone bag arm" Simplify EmptyArm bagAndEmpty setHeaded
  ++ leaves "EmptyArm lone bag non-region" EmptyArm productAndEmpty
  ++ fires "EmptyDependentJoin exactly-one" Simplify EmptyDependentJoin oneEmpty isEmpty
  ++ fires "KeyedAggregation max" Keys KeyedAggregation (grouped AggMax) (\r => atomsOf r == 1)
  ++ leaves "KeyedAggregation mean" KeyedAggregation (grouped AggMean)
  ++ fires "SelfJoinCollapse" Keys SelfJoinCollapse (selfJoin True) (\r => atomsOf r == 2)
  ++ leaves "SelfJoinCollapse unkeyed" SelfJoinCollapse (selfJoin False)
  where
    oneEmpty : Rel [] [] HeadT
    oneEmpty = mkDJoin DOne (regionT [] BagHead) (emptyOf HeadT) (OneOut HeadT idT)
    ||| t grouped by k, with an aggregate of k as m.
    grouped : AggFn -> Rel [] [] HeadG
    grouped fn = mkGroupBy HeadG (regionT [] BagHead)
                   (GroupKey key0 (GroupAgg fn (MkAnyExpr TyInt8 key0) GroupNil))
    bagAndEmpty : Rel [] [] HeadT
    bagAndEmpty = mkFacetUnion (regionT [] BagHead) (emptyOf HeadT) []
    productAndEmpty : Rel [] [] HeadT
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ fires "ConstantRow" Simplify ConstantRow withConstant (\x => atomsOf x == 1)
  ++ fires "EmptyArm lone bag arm" Simplify EmptyArm bagAndEmpty setHeaded
  ++ leaves "EmptyArm lone bag non-region" EmptyArm productAndEmpty
  ++ fires "EmptyDependentJoin inner" Simplify EmptyDependentJoin innerEmpty isEmpty
  ++ fires "KeyedAggregation max" Keys KeyedAggregation groupedMax (\x => atomsOf x == 1)
  ++ leaves "KeyedAggregation mean" KeyedAggregation groupedMean
  ++ fires "SelfJoinCollapse" Keys SelfJoinCollapse (selfJoin True) (\x => atomsOf x == 2)
  ++ leaves "SelfJoinCollapse unkeyed" SelfJoinCollapse (selfJoin False)
  ++ fires "OrderOfOneRow" Simplify OrderOfOneRow (byKey (regionT [eqInt8 key0 one] BagHead) Unlimited) (not . isOrder)
  ++ leaves "OrderOfOneRow over many rows" OrderOfOneRow (byKey (regionT [flag0] BagHead) Unlimited)
  ++ leaves "OrderOfOneRow under a limit" OrderOfOneRow (byKey (regionT [eqInt8 key0 one] BagHead) (LimitTo (ELit TyInt8 (LitInteger 1))))
  where
    one : Expr {r = EmptyRoster} ctx TyInt8
    one = ELit TyInt8 (LitInteger 1)
    ||| t ordered by its key, under a limit or none.
    byKey : Rel {r = EmptyRoster} [] [] HeadT -> Limit {r = EmptyRoster} [] -> Rel [] [] HeadT
    byKey q0 lim = mkOrderLimit q0 (ExactOrder (MkOrderBy (MkOrderKey key0 Asc) []) lim)
    isOrder : Rel {r = EmptyRoster} [] [] HeadT -> Bool
    isOrder (OrderLimit _ _ _) = True
    isOrder _ = False
    innerEmpty : Rel {r = EmptyRoster} [] [] HeadT
    innerEmpty = mkDJoin DInner (regionT [] BagHead) (emptyOf HeadT) (InnerOut HeadT idT)
    ||| t grouped by k, with the max of k as m.
    groupedMax : Rel {r = EmptyRoster} [] [] HeadG
    groupedMax = mkGroupBy HeadG (regionT [] BagHead) (GroupKey key0 (GroupAgg AggMax key0 (MaxOf {sp = slotSpeller} Refl) GroupNil))
    ||| t grouped by k, with the mean of k as m.
    groupedMean : Rel {r = EmptyRoster} [] [] HeadM
    groupedMean = mkGroupBy HeadM (regionT [] BagHead) (GroupKey key0 (GroupAgg AggMean key0 MeanInt8 GroupNil))
    bagAndEmpty : Rel {r = EmptyRoster} [] [] HeadT
    bagAndEmpty = mkFacetUnion (regionT [] BagHead) (emptyOf HeadT) []
    productAndEmpty : Rel {r = EmptyRoster} [] [] HeadT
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
    productAndEmpty = mkFacetUnion (mkDJoin DInner (regionT [] BagHead) (regionT [] BagHead) (InnerOut HeadT idT))
                                   (emptyOf HeadT) []

--------------------------------------------------------------------------------------------------------------------
-- Existence

||| t semijoin (a region of no atom selecting the left row's flag): the selection of t by its flag.
existenceChecks : List Failure
existenceChecks =
  let left = regionT {renv = []} {cenv = []} [] SetHead
      semi = mkDJoin DSemi left (rowTest [flag0]) SemiOut
      anti = mkDJoin DAnti left (rowTest [flag0]) AntiOut
      arms = mkDJoin DSemi left (mkFacetUnion (rowTest [flag0]) (rowTest [exprNot flag0]) []) SemiOut
      readsT = mkDJoin DSemi left (regionT [flag0] SetHead) SemiOut
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  in fires "SemijoinOneRow" Existence SemijoinOneRow semi (\r => isRegion r && selectionOf r == 1)
  ++ fires "SemijoinOneRow antijoin" Existence SemijoinOneRow anti (\r => isRegion r && selectionOf r == 1)
  ++ fires "SemijoinOverArms" Existence SemijoinOverArms arms (\r => isRegion r && selectionOf r == 1)
=======
  in fires "SemijoinOneRow" Existence SemijoinOneRow semi (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOneRow antijoin" Existence SemijoinOneRow anti (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOverArms" Existence SemijoinOverArms arms (\x => isRegion x && selectionOf x == 1)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  in fires "SemijoinOneRow" Existence SemijoinOneRow semi (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOneRow antijoin" Existence SemijoinOneRow anti (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOverArms" Existence SemijoinOverArms arms (\x => isRegion x && selectionOf x == 1)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  in fires "SemijoinOneRow" Existence SemijoinOneRow semi (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOneRow antijoin" Existence SemijoinOneRow anti (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOverArms" Existence SemijoinOverArms arms (\x => isRegion x && selectionOf x == 1)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  in fires "SemijoinOneRow" Existence SemijoinOneRow semi (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOneRow antijoin" Existence SemijoinOneRow anti (\x => isRegion x && selectionOf x == 1)
  ++ fires "SemijoinOverArms" Existence SemijoinOverArms arms (\x => isRegion x && selectionOf x == 1)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ leaves "SemijoinOneRow" SemijoinOneRow readsT
  ++ leaves "SemijoinOverArms" SemijoinOverArms semi
  ++ fires "SemijoinGate" Existence SemijoinGate gated (semiSelecting 1 1)
  ++ leaves "SemijoinGate antijoin" SemijoinGate gatedAnti
  ++ leaves "SemijoinOneRow false over a call" SemijoinOneRow callFalse
  ++ fires "SemijoinOneRow false" Existence SemijoinOneRow plainFalse isEmpty
  where
    -- f() semijoin (a region of no atom selecting false): emptying the left side would drop f's error.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    callFalse : Rel [] [] HeadT
    callFalse = mkDJoin DSemi (mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) [] idT SetHead)
                  (rowTest [lit False]) SemiOut
    plainFalse : Rel [] [] HeadT
    plainFalse = mkDJoin DSemi (regionT [] SetHead) (rowTest [lit False]) SemiOut
    -- t semijoin (t' where t'.flag and the left row's flag): the left row's flag is a gate.
    gatedRight : Rel [] [HeadT] HeadT
    gatedRight = regionT [flag0, outerFlag] SetHead
    gated : Rel [] [] HeadT
    gated = mkDJoin DSemi (regionT [] SetHead) gatedRight SemiOut
    gatedAnti : Rel [] [] HeadT
    gatedAnti = mkDJoin DAnti (regionT [] SetHead) gatedRight AntiOut

--------------------------------------------------------------------------------------------------------------------
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    callFalse : Rel {r = EmptyRoster} [] [] HeadT
    callFalse = mkDJoin DSemi (mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) [] idT SetHead)
                  (rowTest [lit False]) SemiOut
    plainFalse : Rel {r = EmptyRoster} [] [] HeadT
    plainFalse = mkDJoin DSemi (regionT [] SetHead) (rowTest [lit False]) SemiOut
    -- t semijoin (t' where t'.flag and the left row's flag): the left row's flag is a gate.
    gatedRight : Rel {r = EmptyRoster} [] [HeadT] HeadT
    gatedRight = regionT [flag0, outerFlag] SetHead
    gated : Rel {r = EmptyRoster} [] [] HeadT
    gated = mkDJoin DSemi (regionT [] SetHead) gatedRight SemiOut
    gatedAnti : Rel {r = EmptyRoster} [] [] HeadT
    gatedAnti = mkDJoin DAnti (regionT [] SetHead) gatedRight AntiOut

--------------------------------------------------------------------------------------------------------------------
-- Join elimination by inclusion: u and w over t's heading, u keyed by k, w by (flag, k), each included in t by k

RefU : RelRef {r = EmptyRoster} HeadT
RefU = MkRelRef (qn "u") HeadT (MkNonEmpty (MkNonEmpty 1 []) []) []

RefW : RelRef {r = EmptyRoster} HeadT
RefW = MkRelRef (qn "w") HeadT (MkNonEmpty (MkNonEmpty 0 [1]) []) []

||| The one pair `k ↦ k` of t's heading.
pairK : NonEmpty (ColPair {r = EmptyRoster} HeadT HeadT)
pairK = MkNonEmpty (MkColPair (MkColIx 1 TyInt8 Refl) (MkColIx 1 TyInt8 Refl)) []

||| `child(k) ⊆ t(k)`, a FOREIGN KEY checked at each statement.
inT : String -> SomeFact EmptyRoster
inT child = MkSomeFact (MkInclusionFact EachStatement (qn child) HeadT (qn "t") HeadT pairK)

||| `child(k) ⊆ t(k)`, checked at commit by probes of t, whose rows only arrive.
inTAtCommit : String -> SomeFact EmptyRoster
inTAtCommit child = MkSomeFact (MkInclusionFact (AtCommit ParentOnlyGains [qn child, qn "t"]) (qn child) HeadT (qn "t") HeadT pairK)

HeadK : Heading EmptyRoster
HeadK = MkHeading [keyF] Refl

keyOnly : Proj {r = EmptyRoster} (HeadT :: ctx) (attributes HeadK)
keyOnly = ProjCons key0 ProjNil

||| `let b = (t ⋉ inner{k = b.k}) in π b`, as Check builds a rule with a semijoin conjunct.
semijoinOver : RelRef {r = EmptyRoster} HeadT -> (hd : Heading EmptyRoster) -> Proj (HeadT :: []) (attributes hd) -> Rel [] [] hd
semijoinOver inner hd p =
  mkLet (mkDJoin DSemi (regionT [] BagHead)
                       (mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel inner)) [eqInt8 key0 (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))] idT BagHead)
                       SemiOut)
        (mkJoin hd (AtomsSnoc AtomsNil (AtomLet HeadT (MkLetIx 0 Refl))) [] p BagHead)

||| A region over one relation of that name.
readsOnly : String -> Rel {r = EmptyRoster} renv cenv h -> Bool
readsOnly n (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) _ _ _ _) = q == qn n
readsOnly _ _ = False

eliminationChecks : List Failure
eliminationChecks =
  fired "SemijoinByInclusion" ReadCall [inT "u"] (semijoinOver RefU HeadK keyOnly)
  -- t's flag is output, and the inclusion carries only k
  ++ left "SemijoinByInclusion, a column the inclusion does not carry" ReadCall [inT "u"] (semijoinOver RefU HeadT idT)
  -- two rows of w can share k: the read of w would repeat a row of t
  ++ left "SemijoinByInclusion, an inner side not unique on the left key" ReadCall [inT "w"] (semijoinOver RefW HeadK keyOnly)
  ++ left "SemijoinByInclusion, no inclusion" ReadCall [] (semijoinOver RefU HeadK keyOnly)
  ++ left "SemijoinByInclusion, the inclusion the other way" ReadCall
       [MkSomeFact (MkInclusionFact EachStatement (qn "t") HeadT (qn "u") HeadT pairK)] (semijoinOver RefU HeadK keyOnly)
  -- a FOREIGN KEY holds after every statement, the call's own writes of its child among them
  ++ fired "SemijoinByInclusion, checked at each statement, after a call writing its child" (AfterCall [qn "u"]) [inT "u"]
       (semijoinOver RefU HeadK keyOnly)
  -- an inclusion checked at commit holds of every committed state: in a read call, and after a call writing neither side
  ++ fired "SemijoinByInclusion, checked at commit, in a read call" ReadCall [inTAtCommit "u"] (semijoinOver RefU HeadK keyOnly)
  ++ fired "SemijoinByInclusion, checked at commit, after a call writing neither side" (AfterCall [qn "v"]) [inTAtCommit "u"]
       (semijoinOver RefU HeadK keyOnly)
  -- but not of the call's own rows before its commit, nor where what was written is unknown
  ++ left "SemijoinByInclusion, checked at commit, after a call writing its child" (AfterCall [qn "u"]) [inTAtCommit "u"]
       (semijoinOver RefU HeadK keyOnly)
  ++ left "SemijoinByInclusion, checked at commit, after a call writing its parent" (AfterCall [qn "t"]) [inTAtCommit "u"]
       (semijoinOver RefU HeadK keyOnly)
  ++ left "SemijoinByInclusion, checked at commit, in any transaction" AnyTransaction [inTAtCommit "u"]
       (semijoinOver RefU HeadK keyOnly)
  where
    fired : String -> (w : Prior) -> List (SomeFact EmptyRoster) -> Rel {r = EmptyRoster} [] [] h -> List Failure
    fired name w incs q = case fire (ExistenceEnv (holdingAt w incs)) SemijoinByInclusion q of
      Declined => [MkFailure (name ++ ": did not fire")]
      Broke _ why => [MkFailure (name ++ ": inconsistent: " ++ renderDoc (iceDoc why))]
      Rewrote _ q' _ =>
        expect (measureOf Existence q' < measureOf Existence q) (name ++ ": measure")
        ++ expect (readsOnly "u" q' && selectionOf q' == 0) (name ++ ": not one region over u")

    left : String -> (w : Prior) -> List (SomeFact EmptyRoster) -> Rel {r = EmptyRoster} [] [] h -> List Failure
    left name w incs q = case fire (ExistenceEnv (holdingAt w incs)) SemijoinByInclusion q of
      Declined => []
      Rewrote _ _ _ => [MkFailure (name ++ ": fired on its near miss")]
      Broke _ why => [MkFailure (name ++ ": inconsistent: " ++ renderDoc (iceDoc why))]

-- An inclusion is used at a statement only with the proof it holds there (`HoldsAt`), by its enforcement.
||| The control: a FOREIGN KEY checked at each statement holds at a write's read-back after a call writing its child.
public export
heldAtEachStatement : Holding EmptyRoster (AfterCall [qn "u"])
heldAtEachStatement = MkHolding (MkInclusionFact EachStatement (qn "u") HeadT (qn "t") HeadT pairK) AtEveryStatement

-- bug B19 (control heldAtEachStatement): an inclusion checked at commit read as holding at every statement, so a read-back after its own transaction wrote the child eliminated the parent, though the statement sees the transaction's uncommitted rows
failing "Mismatch between: EachStatement and AtCommit"
  heldAfterWrite : Holding EmptyRoster (AfterCall [qn "u"])
  heldAfterWrite = MkHolding (MkInclusionFact (AtCommit ParentOnlyGains [qn "u", qn "t"]) (qn "u") HeadT (qn "t") HeadT pairK) AtEveryStatement

||| The control: an inclusion checked at commit holds in a read call (a READ ONLY transaction).
public export
heldInReadCall : Holding EmptyRoster ReadCall
heldInReadCall = MkHolding (MkInclusionFact (AtCommit ParentOnlyGains [qn "u", qn "t"]) (qn "u") HeadT (qn "t") HeadT pairK) InReadCall

-- bug B19 (control heldInReadCall): an inclusion checked at commit read at a write's read-back as if in a read call, where nothing was written
failing "Mismatch between: ReadCall and AfterCall"
  heldAfterCallAsRead : Holding EmptyRoster (AfterCall [qn "u"])
  heldAfterCallAsRead = MkHolding (MkInclusionFact (AtCommit ParentOnlyGains [qn "u", qn "t"]) (qn "u") HeadT (qn "t") HeadT pairK) InReadCall

--------------------------------------------------------------------------------------------------------------------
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
-- Lets and decorrelation

||| let x = t in t: x is never read.
letChecks : List Failure
letChecks =
  let dead = mkLet (regionT {renv = []} {cenv = []} [] BagHead) (regionT [] BagHead)
  in fires "LetDead" Simplify LetDead dead isRegion
  ++ fires "RegionFusion" Simplify RegionFusion (fusable BagHead BagHead)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
       (\r => atomsOf r == 1 && selectionOf r == 2)
  ++ fires "RegionFusion set reader" Simplify RegionFusion (fusable SetHead SetHead)
       (\r => atomsOf r == 1 && setHeaded r)
  ++ leaves "RegionFusion bag reader over a set" RegionFusion (fusable BagHead SetHead)
  where
    ||| let x = t where flag in (x where x.flag), the reader's head the identity.
    fusable : SetOrBag -> SetOrBag -> Rel [] [] HeadT
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       (\x => atomsOf x == 1 && selectionOf x == 2)
  ++ fires "RegionFusion set reader" Simplify RegionFusion (fusable SetHead SetHead)
       (\x => atomsOf x == 1 && setHeaded x)
  ++ leaves "RegionFusion bag reader over a set" RegionFusion (fusable BagHead SetHead)
  where
    ||| let x = t where flag in (x where x.flag), the reader's head the identity.
    fusable : SetOrBag -> SetOrBag -> Rel {r = EmptyRoster} [] [] HeadT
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
    fusable reader bound =
      mkLet (regionT [flag0] bound)
        (mkJoin HeadT (AtomsSnoc AtomsNil (AtomLet HeadT (MkLetIx 0 Refl))) [flag0] idT reader)

||| t djoin_inner t' where t' reads nothing of t's row: the projected product of the two.
decorrelationChecks : List Failure
decorrelationChecks =
  let right = regionT {renv = []} {cenv = [HeadT]} [] BagHead
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      pairHead : Proj (HeadT :: HeadT :: []) (attributes HeadT)
=======
      pairHead : Proj {r = EmptyRoster} (HeadT :: HeadT :: []) (attributes HeadT)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      pairHead : Proj {r = EmptyRoster} (HeadT :: HeadT :: []) (attributes HeadT)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      pairHead : Proj {r = EmptyRoster} (HeadT :: HeadT :: []) (attributes HeadT)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      pairHead : Proj {r = EmptyRoster} (HeadT :: HeadT :: []) (attributes HeadT)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      pairHead = idT
      dj = mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead) right (InnerOut HeadT pairHead)
      correlated = mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead)
                     (mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [ECol (MkRowIx 1 Refl) (MkColIx 0 TyBool Refl)]
                             idT BagHead)
                     (InnerOut HeadT pairHead)
  in fires "DecorrelateIndependent" Decorrelation DecorrelateIndependent dj pairOfLets
  ++ leaves "DecorrelateIndependent" DecorrelateIndependent correlated
  ++ fires "DecorrelateLateral" Decorrelation DecorrelateLateral correlated
       (letOfRegion 2)


--------------------------------------------------------------------------------------------------------------------
-- The passes

||| The whole sequence over a semijoin of a region of no atom: one region, no dependent join, two instances or fewer.
passChecks : List Failure
passChecks =
  let left = regionT {renv = []} {cenv = []} [lit True] SetHead
      q = mkDJoin DSemi left (rowTest [flag0, flag0]) SemiOut
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  in case optimizeRel noCalls q of
       Done o => let q' = optimizedTerm o
                     d = optimizedPasses o
                     replayed = replayPassed noCalls q d
                     r = fst (fst replayed) in
                 expect (isRegion q' && selectionOf q' == 1 && setHeaded q') "optimizeRel: shape"
                      ++ expect (masksCorrect q') "optimizeRel: masks"
                      ++ expect (length (passedRules d) >= 2) "optimizeRel: rules fired"
                      ++ expect (length (snd replayed) == length (passedRules d))
                                "optimizeRel: the replay meets one instance per rule fired"
                      ++ expect (isRegion r && selectionOf r == 1 && setHeaded r && masksCorrect r)
                                "optimizeRel: the derivation replayed from the original is the result's shape"
       Internal ice => [MkFailure ("optimizeRel: internal compiler error: " ++ ice.iceMessage)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  in case optimizeRel noFacts q of
       Done o => let q' = optimizedTerm o
                     d = optimizedPasses o
                     replayed = replayPassed noFacts q d
                     res = fst (fst replayed) in
                 expect (isRegion q' && selectionOf q' == 1 && setHeaded q') "optimizeRel: shape"
                      ++ expect (length (passedRules d) >= 2) "optimizeRel: rules fired"
                      ++ expect (length (snd replayed) == length (passedRules d))
                                "optimizeRel: the replay meets one instance per rule fired"
                      ++ expect (isRegion res && selectionOf res == 1 && setHeaded res)
                                "optimizeRel: the derivation replayed from the original is the result's shape"
       Internal ice => [MkFailure ("optimizeRel: internal compiler error: " ++ renderDoc (iceDoc ice))]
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
       Refused rs   => [MkFailure ("optimizeRel: refused, " ++ show (length (neToList rs)) ++ " refusals")]

--------------------------------------------------------------------------------------------------------------------
-- Calls: no rule drops, adds or repeats a call's evaluation

||| Each rule that discards a subterm, or evaluates one where the term did not, declines where that subterm may call.
callChecks : List Failure
callChecks =
     leaves "SelectFalse over a call" SelectFalse (callRegion {renv = []} {cenv = []} [lit False])
  ++ leaves "EmptyRegion over a call" EmptyRegion (emptyWithCall {renv = []} {cenv = []})
  ++ leaves "LetDead over a call" LetDead (mkLet (callRegion {renv = []} {cenv = []} []) (regionT [] BagHead))
  ++ leaves "EmptyArm over a call" EmptyArm (mkFacetUnion (regionT {renv = []} {cenv = []} [] SetHead) emptyWithCall [])
  ++ leaves "EmptyDependentJoin antijoin over a call" EmptyDependentJoin
       (mkDJoin DAnti (regionT {renv = []} {cenv = []} [] SetHead) emptyWithCall AntiOut)
  ++ leaves "EmptyDependentJoin empty left, a call right" EmptyDependentJoin
       (mkDJoin DSemi (emptyOf {renv = []} {cenv = []} HeadT) (callRegion []) SemiOut)
  ++ leaves "DecorrelateIndependent over a call" DecorrelateIndependent
       (mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead) (callRegion []) (InnerOut HeadT idT))
  ++ leaves "DecorrelateLateral over a call" DecorrelateLateral
       (mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead) (callRegion [outerFlag]) (InnerOut HeadT idT))
  ++ leaves "DecorrelateIndependent, a call left" DecorrelateIndependent
       (mkDJoin DInner (callRegion {renv = []} {cenv = []} []) (regionT [] BagHead) (InnerOut HeadT idT))
  ++ leaves "DecorrelateLateral, a call left" DecorrelateLateral
       (mkDJoin DInner (callRegion {renv = []} {cenv = []} []) (regionT [outerFlag] BagHead) (InnerOut HeadT idT))
  ++ leaves "SelectFalse over a scalar call" SelectFalse (regionT {renv = []} {cenv = []} [lit False, scalarCall] BagHead)
  ++ leaves "LetDead over a scalar call" LetDead (mkLet (regionT {renv = []} {cenv = []} [scalarCall] BagHead) (regionT [] BagHead))
  ++ leaves "EmptyInput under a negative limit" EmptyInput (limited (-1))
  ++ leaves "EmptyInput under a parameter limit" EmptyInput
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
       (mkOrderLimit ExactOrder (emptyOf {renv = []} {cenv = []} HeadT) byKey (LimitTo (EParam "n" TyInt8)))
  ++ fires "EmptyInput under a limit of five" Simplify EmptyInput (limited 5) isEmpty
  where
    ||| A declared scalar function g() of no argument.
    scalarCall : Expr ctx TyBool
    scalarCall = ECall "g" TyBool NamedNil
    byKey : OrderBy (HeadT :: [])
    byKey = MkOrderBy (MkOrderKey (MkAnyExpr TyInt8 key0) Asc) []
    ||| The empty relation of t's heading ordered by k, at most n rows.
    limited : Integer -> Rel [] [] HeadT
    limited n = mkOrderLimit ExactOrder (emptyOf HeadT) byKey (LimitTo (ELit TyInt8 (LitInteger n)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       (mkOrderLimit (emptyOf {renv = []} {cenv = []} HeadT) (ExactOrder byKey (LimitTo (EParam "n" TyInt8))))
  ++ fires "EmptyInput under a limit of five" Simplify EmptyInput (limited 5) isEmpty
  -- a rule that drops or moves a term's evaluation declines where that term may call (N-SWEEP s15-opt)
  ++ leaves "OrderOfOneRow, a call its sort key" OrderOfOneRow
       (mkOrderLimit (regionT {renv = []} {cenv = []} [eqInt8 key0 (ELit TyInt8 (LitInteger 1))] BagHead)
          (ExactOrder (MkOrderBy (MkOrderKey intCall Asc) []) Unlimited))
  ++ leaves "KeyedAggregation count of a call" KeyedAggregation
       (mkGroupBy HeadG (regionT {renv = []} {cenv = []} [] BagHead) (GroupKey key0 (GroupAgg AggCount intCall CountRows GroupNil)))
  ++ fires "KeyedAggregation count" Keys KeyedAggregation
       (mkGroupBy HeadG (regionT {renv = []} {cenv = []} [] BagHead) (GroupKey key0 (GroupAgg AggCount key0 CountRows GroupNil)))
       (\x => atomsOf x == 1)
  ++ leaves "SemijoinOneRow, a call its predicate" SemijoinOneRow
       (mkDJoin DSemi (regionT {renv = []} {cenv = []} [] SetHead) (rowTest [scalarCall]) SemiOut)
  ++ leaves "SemijoinOneRow antijoin, a call its predicate" SemijoinOneRow
       (mkDJoin DAnti (regionT {renv = []} {cenv = []} [] SetHead) (rowTest [scalarCall]) AntiOut)
  ++ leaves "SemijoinOverArms, a call beside a true arm" SemijoinOverArms
       (mkDJoin DSemi (regionT {renv = []} {cenv = []} [] SetHead) (mkFacetUnion (rowTest [lit True]) (rowTest [scalarCall]) []) SemiOut)
  ++ leaves "RegionFusion, a call in the bound head" RegionFusion
       (mkLet (mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [flag0] (ProjCons scalarCall (ProjCons key0 ProjNil)) BagHead)
          (mkJoin HeadT (AtomsSnoc AtomsNil (AtomLet HeadT (MkLetIx 0 Refl))) [] (ProjCons (lit True) (ProjCons key0 ProjNil)) BagHead))
  where
    ||| A declared scalar function h() of no argument, at int8.
    intCall : Expr {r = EmptyRoster} ctx TyInt8
    intCall = ECall "h" TyInt8 NamedNil
    ||| A declared scalar function g() of no argument.
    scalarCall : Expr {r = EmptyRoster} ctx TyBool
    scalarCall = ECall "g" TyBool NamedNil
    byKey : OrderBy {r = EmptyRoster} (HeadT :: [])
    byKey = MkOrderBy (MkOrderKey key0 Asc) []
    ||| The empty relation of t's heading ordered by k, at most n rows.
    limited : Integer -> Rel {r = EmptyRoster} [] [] HeadT
    limited n = mkOrderLimit (emptyOf HeadT) (ExactOrder byKey (LimitTo (ELit TyInt8 (LitInteger n))))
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

--------------------------------------------------------------------------------------------------------------------
-- Wrong constructions of an IR contraction

||| One rule at one term has one result: two contractions by one rule from one redex name one contractum.
0 oneResult : (a, b : Rel [] [] HeadT) -> Contraction OptTest.env0 SelectTrue (regionT [lit True] BagHead) a
           -> Contraction OptTest.env0 SelectTrue (regionT [lit True] BagHead) b -> a = b
oneResult _ _ = contractionFunctional

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- A contraction is no free pairing of a rule with a result: the only constructor takes the equation the body's evaluation
-- gives, so a contraction to a result the body did not compute (here the empty relation of the redex's heading) is refused.
failing "Contractum"
  forged : Contraction OptTest.env0 SelectTrue (regionT [lit True] BagHead) (emptyOf HeadT)
  forged = ByBody Refl

-- A contraction's two terms have one heading.
failing "Mismatch between"
  wrongHeading : Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (emptyOf HeadG)

allChecks : List Failure
allChecks = simplifyChecks ++ existenceChecks ++ letChecks ++ decorrelationChecks ++ callChecks ++ passChecks

main : IO ()
main = case allChecks of
  [] => putStrLn "OptTest: every check held"
  fs => do
    putStrLn ("OptTest: " ++ show (length fs) ++ " checks failed")
    traverse_ (\f => putStrLn ("  " ++ check f)) fs
    exitFailure
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A contraction's two terms have one heading.
||| The control: a contraction between two terms of one heading is a type.
public export
oneHeading : Type
oneHeading = Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (emptyOf HeadT)

-- bug B11 (control oneHeading): a rewrite between terms of two headings.
failing "Mismatch between: \"m\" and \"k\""
  wrongHeading : Type
  wrongHeading = Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (emptyOf HeadG)

-- A contraction is a rule of the pass whose environment it is read under: Simplify's environment holds Simplify's
-- rules, so a contraction there of a rule another pass tries (lateral decorrelation, which reads let bounds only
-- Decorrelation's environment computes) is no type at all.
||| The control: a Simplify rule's contraction under Simplify's environment is a type.
public export
simplifyRuleHere : Type
simplifyRuleHere = Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (regionT [] BagHead)

-- bug B11 (control simplifyRuleHere): a rule fired under another pass's environment (RuleId was not indexed by its pass).
failing "Mismatch between: Decorrelation and Simplify"
  crossPass : Type
  crossPass = Contraction OptTest.env0 DecorrelateLateral (regionT {renv = []} {cenv = []} [lit True] BagHead) (regionT [] BagHead)


-- A contraction cannot drop an evaluation that may raise: SelectFalse empties its region only with the proof that
-- the region is total (`RedexTotal`), and a region over a declared call f() is not.
||| A region of t's heading under the literal false, over t (total), and over a call f() (which may raise).
public export
falseOverT : Rel {r = EmptyRoster} [] [] HeadT
falseOverT = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [lit False] idT BagHead

public export
falseOverCall : Rel {r = EmptyRoster} [] [] HeadT
falseOverCall = mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) [lit False] idT BagHead

||| The control: emptying the total region is a contractum of SelectFalse.
public export
dropTotalOk : Contract SelectFalse OptTest.falseOverT
dropTotalOk = Contractum (emptyOf HeadT) (RedexTotal Refl) Emptied EmptiedKeys EmptiedLinks

-- bug B11 (control dropTotalOk): a rewrite dropping a call's evaluation, and the error it may raise (s15-opt#1).
failing "Mismatch between: Total and MayRaise"
  dropRaisingBad : Contract SelectFalse OptTest.falseOverCall
  dropRaisingBad = Contractum (emptyOf HeadT) (RedexTotal Refl) Emptied EmptiedKeys EmptiedLinks


-- A contraction keeps its redex's rows: a set stays a set and a bag a bag (`SameRows`), the empty form has none
-- (`Emptied`), and a set's DISTINCT is dropped only where the result's form proves its rows distinct (`DistinctDropped`,
-- `keyedHead`: one relation whose key the head reads).
||| Regions over t (its key k in the head), set- and bag-headed, and over t twice, read through the first t.
public export
setOverT : Rel {r = EmptyRoster} [] [] HeadT
setOverT = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT SetHead

public export
bagOverT : Rel {r = EmptyRoster} [] [] HeadT
bagOverT = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT BagHead

public export
setOverTT : Rel {r = EmptyRoster} [] [] HeadT
setOverTT = mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT)) (AtomRel RefT)) [] idT SetHead

public export
bagOverTT : Rel {r = EmptyRoster} [] [] HeadT
bagOverTT = mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT)) (AtomRel RefT)) [] idT BagHead

||| The control: a set's DISTINCT dropped where the head reads t's key.
public export
dropDistinctKeyedOk : RowsKept OptTest.setOverT OptTest.bagOverT
dropDistinctKeyedOk = DistinctDropped Refl Refl

-- bug B11 (control dropDistinctKeyedOk): DISTINCT dropped from a set whose rows no key makes distinct (t twice).
failing "Mismatch between: True and False"
  dropDistinctBagBad : RowsKept OptTest.setOverTT OptTest.bagOverTT
  dropDistinctBagBad = DistinctDropped Refl Refl

||| The control: a set read as the same set.
public export
sameRowsOk : RowsKept OptTest.setOverT OptTest.setOverT
sameRowsOk = SameRows Refl

-- bug B11 (control sameRowsOk): a bag read as a set (its rows kept, by claim).
failing "Mismatch between: SetHead and BagHead"
  bagAsSetBad : RowsKept OptTest.setOverT OptTest.bagOverT
  bagAsSetBad = SameRows Refl


-- A contraction keeps its redex's keys: t's key k, which a region over t reads in its head, is entailed by a key of the
-- contractum, or the contractum's rows are none (`EmptiedKeys`), or the closure proves it (`ClosureKeyed`).
||| The control: a region over t keeps t's key k.
public export
keepKeysOk : KeysKept OptTest.bagOverT OptTest.bagOverT
keepKeysOk = EntailedKeys Refl

-- bug B12 (control keepKeysOk): a rewrite whose result forgot the key its redex had (t's key k, read twice over t).
failing "Mismatch between: True and False"
  lostKeyBad : KeysKept OptTest.bagOverT OptTest.bagOverTT
  lostKeyBad = EntailedKeys Refl


-- A contraction keeps its redex's digest links: a region over d, which declares sha256 field h the digest of its text
-- field s and reads both in its head, carries that link (`headDigests`), and its contractum carries it too.
||| d's heading (attributes in name order): the digest h and the text s; d declaring the link, and the same relation read
||| as declaring none.
public export
HeadD : Heading EmptyRoster
HeadD = MkHeading [MkAttribute (Authored (userNameLit "h")) TySha256, MkAttribute (Authored (userNameLit "s")) TyText] Refl

public export
RefD : RelRef {r = EmptyRoster} HeadD
RefD = MkRelRef (qn "d") HeadD (MkNonEmpty (MkNonEmpty 1 []) [])
         [MkDigestOf DigestsText (MkColIx 0 TySha256 Refl) (MkColIx 1 TyText Refl)]

public export
RefDUnlinked : RelRef {r = EmptyRoster} HeadD
RefDUnlinked = MkRelRef (qn "d") HeadD (MkNonEmpty (MkNonEmpty 1 []) []) []

public export
overD : Rel {r = EmptyRoster} [] [] HeadD
overD = mkJoin HeadD (AtomsSnoc AtomsNil (AtomRel RefD)) [] (identityProj HeadD) BagHead

public export
overDUnlinked : Rel {r = EmptyRoster} [] [] HeadD
overDUnlinked = mkJoin HeadD (AtomsSnoc AtomsNil (AtomRel RefDUnlinked)) [] (identityProj HeadD) BagHead

||| The control: a region over d keeps d's link.
public export
keepLinksOk : LinksKept OptTest.overD OptTest.overD
keepLinksOk = SameLinks Refl

-- bug B12 (control keepLinksOk): a rewrite whose result forgot the digest link its redex carried (d's h of s).
failing "Mismatch between: [MkDigestOf DigestsText (MkColIx 0 TySha256 Refl) (MkColIx 1 TyText Refl)] and []"
  lostDigestBad : LinksKept OptTest.overD OptTest.overDUnlinked
  lostDigestBad = SameLinks Refl


allChecks : List Failure
allChecks = simplifyChecks ++ existenceChecks ++ eliminationChecks ++ letChecks ++ decorrelationChecks ++ callChecks ++ passChecks

covering
main : IO ()
main = do
  catalogue <- catalogueFailures
  case (map check allChecks, catalogue) of
    ([], []) => putStrLn "OptTest: every check held"
    (fs, cs) => do
      putStrLn ("OptTest: " ++ show (length fs + length cs) ++ " checks failed")
      traverse_ (\f => putStrLn ("  " ++ f)) (fs ++ cs)
      exitFailure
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
