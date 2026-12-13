||| Decorrelation: a dependent join whose right side reads nothing of the left row is an ordinary join (architecture v6
||| section 2.1 "Optimizer": a correlated evaluation is kept only under a proved outer cap; otherwise unnested).
|||
||| Neumann's domain rule (Neumann and Kemper, BTW 2015), which unnests a lateral match region over a left side with no
||| proved cap, lands with the optimizer's input of each call's declared row bound (Analysis.Bounds.outerCap reads a
||| closed term and those bounds). Until then a correlated dependent join stays as it is, and plan selection refuses a
||| correlated loop over an unbounded side at its node.
|||
||| Measure (pass `Decorrelation`, `Opt.Passes`): the number of inner and exactly-one dependent joins; the rule removes one.
module Grizzle.Opt.Decorrelate

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite

%default total

--------------------------------------------------------------------------------------------------------------------
-- Independent right sides

||| The pair of a left side and an independent right side, projected: both let-bound, read by a region of two atoms
||| whose row context is exactly the dependent join's output context (right row 0, left row 1), so its head is the
||| dependent join's projection itself. A bag head keeps one row per pair.
independentPair : (hd : Heading) -> Rel renv cenv l -> Rel renv cenv r -> Proj (r :: l :: cenv) (attributes hd)
               -> Rel renv cenv hd
independentPair hd left right p = case (headingOfRel left, headingOfRel right) of
  (MkHeadingOf l, MkHeadingOf r) =>
    mkLet left (mkLet (weakenLets right)
      (mkJoin hd (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet l (MkLetIx 1 Refl))) (AtomLet r (MkLetIx 0 Refl))) [] p
              BagHead))

||| The independent pair, where the right side's stored mask does not hold the left row.
pairIfIndependent : (hd : Heading) -> Rel renv cenv l -> Rel renv (l :: cenv) r
                 -> Proj (r :: l :: cenv) (attributes hd) -> {0 q : Rel renv cenv hd}
                 -> Attempt DecorrelateIndependent q
pairIfIndependent hd left right p = case checkBool (maskHas (relMask right) 0) of
  IsTrue _      => NotApplicable
  IsFalse clear => case strengthenRel (Drop ThinId) right of
    StrongRel right' => Proposes (MkProposal (independentPair hd left right' p) (Independent (relMask right) clear))
    RelReadsDropped  => NotApplicable

||| DecorrelateIndependent: an inner or exactly-one dependent join whose right side's stored mask does not hold the left
||| row is the projected product of the two (`strengthenRel` moves the right side out of the left row's context). A
||| dependent semijoin or antijoin over an independent right side is left: PostgreSQL evaluates it once, as a one-time
||| filter.
export
decorrelateIndependent : (q : Rel renv cenv h) -> Attempt DecorrelateIndependent q
decorrelateIndependent (DJoin DInner left right (InnerOut hd p) _) = pairIfIndependent hd left right p
decorrelateIndependent (DJoin DOne left right (OneOut hd p) _)     = pairIfIndependent hd left right p
decorrelateIndependent _ = NotApplicable
