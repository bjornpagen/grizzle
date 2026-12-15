||| Negative controls for the optimizer's trust boundary: every way a module outside `Grizzle.Opt` could pair a rule
||| with a result its body did not compute. Each block must fail to type-check, with the error it names; the Idris gate
||| builds this package, so a block that compiles fails the gate.
|||
||| The pair: q is every row of t, q' no row (the literal false selection). On any database where t holds a row they
||| differ, and SelectFalse's body, run on q, finds no redex.
module ForgeControl

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
import Grizzle.Opt.Passes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

qn : String -> QualName
qn n = MkQualName (MkSchemaName "t") n

HeadT : Heading
HeadT = MkHeading (qn "t") [MkAttribute "flag" TyBool, MkAttribute "k" TyInt8] Refl

RefT : RelRef HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) [])

idT : Proj (HeadT :: ctx) (attributes HeadT)
idT = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)) (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) ProjNil)

q : Rel [] [] HeadT
q = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT BagHead

q' : Rel [] [] HeadT
q' = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [ELit TyBool (LitBool False)] idT BagHead

bounds : SizeEnv
bounds = MkSizeEnv (\_, _ => Declared 1) (\_ => BaseRows)

env : RuleEnv []
env = MkRuleEnv bounds IgnoreBounds NoBindings
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Opt.Inclusion
import OptTest

%default total

-- The pair, OptTest's fixtures over t: every row of t, and no row.
q : Rel {r = EmptyRoster} [] [] HeadT
q = bagOverT

q' : Rel {r = EmptyRoster} [] [] HeadT
q' = falseOverT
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

-- RESEARCH-A's forgery (RA-6-1, research/RESEARCH-A/forge/Forge.idr), verbatim: it compiled and ran at next 04b5a6cf13.
failing "Undefined name applyRule"
  forgedThen : Integer
  forgedThen = let _ = applyRule SelectFalse q (Proposes (MkProposal q' FalseConjunct)) in 0

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The same pairing through today's one constructor: the equation it needs is the body's answer at q, which is no
-- contractum.
failing "Contractum"
  forgedContraction : Contraction ForgeControl.env SelectFalse ForgeControl.q ForgeControl.q'
  forgedContraction = ByBody Refl

-- A fired outcome naming q' carries a contraction, so it is no free pairing either.
failing "Contractum"
  forgedFired : Fired ForgeControl.env ForgeControl.q
  forgedFired = Rewrote SelectFalse q' (ByBody Refl)

-- A derivation naming q' carries a contraction, under the environment its index names.
failing "Contractum"
  forgedDerivation : Derivation ForgeControl.env ForgeControl.q ForgeControl.q'
  forgedDerivation = Here SelectFalse (ByBody Refl)

-- A relation's optimization is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing ForgeControl.bounds ForgeControl.q
=======
-- A relation's optimization is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing OptTest.noFacts ForgeControl.q
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
-- A relation's optimization is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing OptTest.noFacts ForgeControl.q
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- A relation's optimization is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing OptTest.noFacts ForgeControl.q
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- A relation's optimization is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing OptTest.noFacts ForgeControl.q
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  forgedOptimizing = MkOptimizing q' NoPass

-- So is a program's record of one.
failing "MkOptimizedRel"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  forgedRel : OptimizedRel
  forgedRel = MkOptimizedRel bounds _ _ q q' NoPass
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  forgedRel : OptimizedRel EmptyRoster OptTest.noFacts
  forgedRel = MkOptimizedRel _ _ q q' NoPass

-- An instance of a replay holds its contraction, so one is no free pairing of a rule with a result either.
||| The control: the instance of a contraction someone holds.
public export
heldInstance : Contraction OptTest.env0 SelectFalse ForgeControl.q ForgeControl.q' -> Instance EmptyRoster
heldInstance c = MkInstance SelectFalse q q' c

-- bug B11 (control heldInstance): an instance naming a rule and a result no contraction holds (Instance was forgeable).
failing "Contraction"
  forgedInstance : Instance EmptyRoster
  forgedInstance = MkInstance SelectFalse q q'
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
