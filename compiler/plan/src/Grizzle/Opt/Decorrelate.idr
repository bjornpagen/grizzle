||| Decorrelation: a dependent join whose right side reads nothing of the left row is an ordinary join, and one over a
||| left side with no proved cap whose right side is a region is unnested by lateral region fusion, so no right side is
||| evaluated once per row of an unbounded left side (architecture v6 section 2.1 "Optimizer": a correlated evaluation
||| is kept only under a proved outer cap, where every inner probe is planned as an indexed seek). Lateral region fusion
||| is not Neumann's domain rule (Neumann and Kemper, BTW 2015: the right side over D = the distinct left columns it
||| reads, joined back): it needs no domain, and for bags m(x) = sum over left rows l of m_left(l) * m_R[l](x), given R
||| has one row per binding (`oneRowPerBinding`).
|||
||| The left side becomes one more atom of the right side's region, first in rule order. A region's row context ends with its correlation context,
||| so the left row, correlation row 0 of the right side, is at the same position of the new region's row context as the
||| new atom: the selection and the head are read unchanged, and only the atoms move to the let's environment.
|||
||| Left as it is, for the plan to decide: a dependent semijoin or antijoin (PostgreSQL unnests an EXISTS whose right side
||| is a join into a hash semi- or antijoin itself, and runs an uncorrelated one once), a dependent join under a proved
||| cap (a correlated loop of a constant number of indexed probes), and one whose right side is not a region (an
||| aggregation per left row, a limit per left row). Plan selection refuses a correlated loop over an unbounded side.
|||
||| Measure (pass `Decorrelation`, `Opt.Passes`): the number of dependent joins; each rule removes one.
module Grizzle.Opt.Decorrelate

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Simplify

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
                 -> Proj (r :: l :: cenv) (attributes hd) -> Contract renv cenv hd
pairIfIndependent hd left right p = case strengthenRel (Drop ThinId) right of
  StrongRel right' => if mayRaise left || mayRaise right' then NoRedex else Contractum (independentPair hd left right' p)
  RelReadsDropped  =>
    if maskHas (relMask right) 0 then NoRedex
    else Inconsistent "a right side whose mask does not hold the left row reads it"

||| DecorrelateIndependent: an inner or exactly-one dependent join whose right side reads no left row is the projected
||| product of the two (`strengthenRel` moves the right side out of the left row's context), where neither side may
||| raise: over an empty left side the join evaluated the right side at no row, the product may evaluate it once; and
||| the product may skip the left side where the right one is empty, where the join evaluated it whole. A
||| dependent semijoin or antijoin over an independent right side is left: the lowering prints it as an uncorrelated
||| EXISTS, which PostgreSQL evaluates once, as a one-time filter (an InitPlan).
export
decorrelateIndependent : (q : Rel renv cenv h) -> Contract renv cenv h
decorrelateIndependent (DJoin DInner left right (InnerOut hd p) _) = pairIfIndependent hd left right p
decorrelateIndependent (DJoin DOne left right (OneOut hd p) _)     = pairIfIndependent hd left right p
decorrelateIndependent _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Lateral region fusion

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
    liftAtom (AtomImport ref)      = Found (AtomImport ref)
    liftAtom (AtomCall fn hd args) = case strengthenNamed (Drop ThinId) args of
      StrongNamed args' => Found (AtomCall fn hd args')
      NamedReadDropped  => Missing

||| Whether a region's rows are one per binding: a bag head, or a set head whose terms determine every atom (no two
||| bindings give one row, so removing duplicates removes none; the closure's `uniqueOutput`, resting on `AxUniqueKey`).
data RowsPerBinding : Type where
  OneRowPerBinding : RowsPerBinding
  ||| Two bindings may give one row (or the region is proved empty: nothing to fuse).
  MayRepeat : RowsPerBinding
  ||| The closure refused a region Logical.Rel built: an internal error, never a decline.
  Broken : String -> RowsPerBinding

oneRowPerBinding : (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) -> SetOrBag
                -> ThinMask -> RowsPerBinding
oneRowPerBinding _ _ _ _ BagHead _ = OneRowPerBinding
oneRowPerBinding hd atoms sel p SetHead m =
  case closureAt hd atoms sel p SetHead m AtRoot of
    Done (Consistent f) => case uniqueOutput f (headTerms f) of
      IsUnique _  => OneRowPerBinding
      NotUnique _ => MayRepeat
    Done (EmptyRegion _) => MayRepeat
    Refused _ => Broken "the closure refused a region Logical.Rel built"
    Internal (MkIce why) => Broken why

||| Lateral region fusion: left djoin R(left) = one region over the left side and R's atoms, R's selection, and the
||| dependent join's projection read through R's head. For each left row the region's bindings with that row are R's
||| bindings under it, so the bag of projected rows is the same, given R has one row per binding (`oneRowPerBinding`; a
||| set-headed R that could merge two bindings is left) and neither side may raise (over an empty left side the
||| dependent join evaluated R at no row, the region may evaluate its atoms; and the region may skip the left side where
||| R's atoms are empty).
lateralRegion : (hd : Heading) -> Rel renv cenv l -> Rel renv (l :: cenv) r
             -> Proj (r :: l :: cenv) (attributes hd) -> Contract renv cenv hd
lateralRegion hd left (Join r atoms sel rhead sb m) p =
  if mayRaise left || mayRaise (Join r atoms sel rhead sb m) then NoRedex
  else case oneRowPerBinding r atoms sel rhead sb m of
    MayRepeat => NoRedex
    Broken why => Inconsistent why
    OneRowPerBinding => case liftAtoms (headingOfRel left) atoms of
      Found atoms' =>
        Contractum (mkLet left (mkJoin hd atoms' sel (substProj (SubstRow rhead (SubstThin (atomsThin atoms))) p) BagHead))
      Missing => NoRedex
lateralRegion _ _ _ _ = NoRedex

||| DecorrelateLateral: an inner or exactly-one dependent join over a left side with no proved cap, whose right side is a
||| region, is unnested (`lateralRegion`). Under a proved cap it is left correlated, a constant number of probes.
export
decorrelateLateral : (calls : String -> String -> CallRows) -> (lets : Bindings renv) -> (q : Rel renv cenv h)
                 -> Contract renv cenv h
decorrelateLateral calls lets (DJoin DInner left right (InnerOut hd p) _) = case outerCap calls lets left of
  ProvedCap _ => NoRedex
  NoCap => lateralRegion hd left right p
decorrelateLateral calls lets (DJoin DOne left right (OneOut hd p) _) = case outerCap calls lets left of
  ProvedCap _ => NoRedex
  NoCap => lateralRegion hd left right p
decorrelateLateral _ _ _ = NoRedex
