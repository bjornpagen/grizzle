||| Decorrelation: a dependent join whose right side reads nothing of the left row is an ordinary join, and one over a
||| left side with no proved cap is unnested by Neumann's domain rule (Neumann and Kemper, BTW 2015; Neumann, BTW 2025),
||| so no right side is evaluated once per row of an unbounded left side (architecture v6 section 2.1 "Optimizer": a
||| correlated evaluation is kept only under a proved outer cap, where every inner probe is planned as an indexed seek).
|||
||| On the region IR the domain rule is one rewrite for the common case, a lateral match region: the left side becomes one
||| more atom of the right side's region, first in rule order. A region's row context ends with its correlation context,
||| so the left row, correlation row 0 of the right side, is at the same position of the new region's row context as the
||| new atom: the selection and the head are read unchanged, and only the atoms move to the let's environment.
|||
||| Left as it is, for the plan to decide: a dependent semijoin or antijoin (PostgreSQL unnests an EXISTS whose right side
||| is a join into a hash semi- or antijoin itself, and runs an uncorrelated one once), a dependent join under a proved
||| cap (a correlated loop of a constant number of indexed probes), and one whose right side is not a match region (an
||| aggregation per left row, a limit per left row). Plan selection refuses a correlated loop over an unbounded side.
|||
||| Measure (pass `Decorrelation`, `Opt.Passes`): the number of dependent joins; each rule removes one.
module Grizzle.Opt.Decorrelate

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Region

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

||| The independent pair, where `strengthenRel` moves the right side out of the left row's context; it re-reads every
||| term, so it alone decides. A right side whose stored mask does not hold the left row but which reads it is a stale
||| mask, the builder's error.
pairIfIndependent : (hd : Heading) -> Rel renv cenv l -> Rel renv (l :: cenv) r
                 -> Proj (r :: l :: cenv) (attributes hd) -> {0 q : Rel renv cenv hd}
                 -> Attempt DecorrelateIndependent q
pairIfIndependent hd left right p = case strengthenRel (Drop ThinId) right of
  StrongRel right' => Proposes (MkProposal (independentPair hd left right' p) Independent)
  RelReadsDropped  =>
    if maskHas (relMask right) 0 then NotApplicable
    else Inconsistent "a right side whose mask does not hold the left row reads it"

||| DecorrelateIndependent: an inner or exactly-one dependent join whose right side reads no left row is the projected
||| product of the two (`strengthenRel` moves the right side out of the left row's context). A
||| dependent semijoin or antijoin over an independent right side is left: the lowering prints it as an uncorrelated
||| EXISTS, which PostgreSQL evaluates once, as a one-time filter (an InitPlan).
export
decorrelateIndependent : (q : Rel renv cenv h) -> Attempt DecorrelateIndependent q
decorrelateIndependent (DJoin DInner left right (InnerOut hd p) _) = pairIfIndependent hd left right p
decorrelateIndependent (DJoin DOne left right (OneOut hd p) _)     = pairIfIndependent hd left right p
decorrelateIndependent _ = NotApplicable

--------------------------------------------------------------------------------------------------------------------
-- Neumann's domain rule

||| The right side's atoms with the left side as their first atom, in the let's environment: the left row moves from
||| correlation row 0 to an atom row at the same position of the row context, so the row context is unchanged. An atom
||| that is a call reading the left row has no image (a call's arguments are over the correlation context, and the left
||| row is no longer in it).
liftAtoms : HeadingOf l -> Atoms renv (l :: cenv) out -> Lookup (Atoms (l :: renv) cenv out)
liftAtoms (MkHeadingOf l) AtomsNil = Found (AtomsSnoc AtomsNil (AtomLet l (MkLetIx 0 Refl)))
liftAtoms hl (AtomsSnoc rest a) = case (liftAtoms hl rest, liftAtom a) of
    (Found rest', Found a') => Found (AtomsSnoc rest' a')
    _                       => Missing
  where
    liftAtom : Atom renv (l :: cenv) x -> Lookup (Atom (l :: renv) cenv x)
    liftAtom (AtomRel ref)         = Found (AtomRel ref)
    liftAtom (AtomLet hd ix)       = Found (AtomLet hd (letThin (Drop ThinId) ix))
    liftAtom (AtomRows p hd)       = Found (AtomRows p hd)
    liftAtom (AtomValues hd rows)  = Found (AtomValues hd rows)
    liftAtom (AtomCall fn hd args) = case strengthenNamed (Drop ThinId) args of
      StrongNamed args' => Found (AtomCall fn hd args')
      NamedReadDropped  => Missing

||| Why a region's rows are one per binding: a bag head, or a set head whose terms determine every atom (no two bindings
||| give one row, so removing duplicates removes none), with the closure's proof.
oneRowPerBinding : Atoms renv cenv out -> List (Expr out TyBool) -> Proj out fs -> SetOrBag -> Lookup OneRowPerBinding
oneRowPerBinding _ _ _ BagHead = Found BagRight
oneRowPerBinding atoms sel p SetHead =
  let terms = map termOfView (projViewTerms (atomsCount atoms) p) in
  case closeView (regionView atoms sel p) of
    Consistent f => case uniqueOutput f terms of
      Found key => Found (DistinctRight f terms key)
      Missing   => Missing
    _            => Missing

||| The domain rule over a lateral match region: left djoin R(left) = one region over the left side and R's atoms, R's
||| selection, and the dependent join's projection read through R's head. For each left row the region's bindings
||| with that row are R's bindings under it, so the bag of projected rows is the same, given R has one row per binding
||| (`oneRowPerBinding`; a set-headed R that could merge two bindings is left).
domainRegion : (hd : Heading) -> Rel renv cenv l -> Rel renv (l :: cenv) r
            -> Proj (r :: l :: cenv) (attributes hd) -> Lookup (Rel renv cenv hd, OneRowPerBinding)
domainRegion hd left (Join r atoms sel rhead sb _) p = case oneRowPerBinding atoms sel rhead sb of
  Missing => Missing
  Found why => case liftAtoms (headingOfRel left) atoms of
    Found atoms' =>
      Found (mkLet left (mkJoin hd atoms' sel (substProj (SubstRow rhead (SubstThin (atomsThin atoms))) p) BagHead), why)
    Missing => Missing
domainRegion _ _ _ _ = Missing

||| DecorrelateDomain: an inner or exactly-one dependent join over a left side with no proved cap, whose right side is a
||| match region, is unnested (`domainRegion`). Under a proved cap it is left correlated, a constant number of probes.
export
decorrelateDomain : (calls : String -> String -> CardBound) -> (lets : Bindings renv) -> (q : Rel renv cenv h)
                 -> Attempt DecorrelateDomain q
decorrelateDomain calls lets (DJoin DInner left right (InnerOut hd p) _) = case outerCap calls lets left of
  ProvedCap _ => NotApplicable
  NoCap => case domainRegion hd left right p of
    Found (q', why) => Proposes (MkProposal q' (Unbounded why))
    Missing  => NotApplicable
decorrelateDomain calls lets (DJoin DOne left right (OneOut hd p) _) = case outerCap calls lets left of
  ProvedCap _ => NotApplicable
  NoCap => case domainRegion hd left right p of
    Found (q', why) => Proposes (MkProposal q' (Unbounded why))
    Missing  => NotApplicable
decorrelateDomain _ _ _ = NotApplicable
