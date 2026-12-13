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
HeadT = MkHeading (qn "t") [MkAttribute "flag" TyBool, MkAttribute "k" TyInt8] Refl

RefT : RelRef HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) [])

idT : Proj (HeadT :: ctx) (attributes HeadT)
idT = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)) (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) ProjNil)

q : Rel [] [] HeadT
q = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT BagHead

q' : Rel [] [] HeadT
q' = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [ELit TyBool (LitBool False)] idT BagHead

env : RuleEnv []
env = MkRuleEnv (\_, _ => Declared 1) IgnoreBounds NoBindings

-- RESEARCH-A's forgery (RA-6-1, research/RESEARCH-A/forge/Forge.idr), verbatim: it compiled and ran at next 04b5a6cf13.
failing "Undefined name applyRule"
  forgedThen : Integer
  forgedThen = let _ = applyRule SelectFalse q (Proposes (MkProposal q' FalseConjunct)) in 0

-- The same pairing through today's one constructor: the equation it needs is the body's answer at q, which is no
-- contractum.
failing "Contractum"
  forgedContraction : Contraction ForgeControl.env SelectFalse ForgeControl.q ForgeControl.q'
  forgedContraction = ByBody Refl

-- A fired outcome naming q' carries a contraction, so it is no free pairing either.
failing "Contractum"
  forgedFired : Fired ForgeControl.env ForgeControl.q
  forgedFired = Rewrote SelectFalse q' (ByBody Refl)

-- A pass result is built only by Opt.Passes.
failing "MkOptimizing"
  forgedOptimizing : Optimizing ForgeControl.q
  forgedOptimizing = MkOptimizing q' Same []
