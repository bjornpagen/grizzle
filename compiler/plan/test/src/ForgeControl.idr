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

%default total

qn : String -> QualName
qn n = MkQualName (MkSchemaName "t") n

HeadT : Heading
HeadT = MkHeading [MkAttribute (Authored (userNameLit "flag")) TyBool, MkAttribute (Authored (userNameLit "k")) TyInt8] Refl

RefT : RelRef HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) []) []

idT : Proj (HeadT :: ctx) (attributes HeadT)
idT = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)) (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) ProjNil)

q : Rel [] [] HeadT
q = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT BagHead

q' : Rel [] [] HeadT
q' = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [ELit TyBool (LitBool False)] idT BagHead

bounds : SizeEnv
bounds = MkSizeEnv (\_ => Declared 1) (\_ => BaseRows)

env : PassEnv Simplify []
env = SimplifyEnv bounds NoBindings

-- RESEARCH-A's forgery (RA-6-1, research/RESEARCH-A/forge/Forge.idr), verbatim: it compiled and ran at next 04b5a6cf13.
failing "Undefined name applyRule"
  forgedThen : Integer
  forgedThen = let _ = applyRule SelectFalse q (Proposes (MkProposal q' FalseConjunct)) in 0

-- A relation's optimization is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing ForgeControl.bounds ForgeControl.q
  forgedOptimizing = MkOptimizing q' NoPass

-- So is a program's record of one.
failing "MkOptimizedRel"
  forgedRel : OptimizedRel ForgeControl.bounds
  forgedRel = MkOptimizedRel _ _ q q' NoPass

-- An instance of a replay holds its contraction, so one is no free pairing of a rule with a result either.
||| The control: the instance of a contraction someone holds.
public export
heldInstance : Contraction ForgeControl.env SelectFalse ForgeControl.q ForgeControl.q' -> Instance
heldInstance c = MkInstance SelectFalse q q' c

-- bug B11 (control heldInstance): an instance naming a rule and a result no contraction holds (Instance was forgeable).
failing "Contraction"
  forgedInstance : Instance
  forgedInstance = MkInstance SelectFalse q q'
