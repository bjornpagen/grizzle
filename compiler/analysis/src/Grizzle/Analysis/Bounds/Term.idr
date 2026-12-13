||| The worst-case bound of a whole term of the logical IR, under its enclosing relation bindings, and the constant cap
||| decorrelation keeps a dependent join correlated under. Each match region's bound is Analysis.Bounds' AGM bound;
||| the operators above combine them (see `relBound`).
module Grizzle.Analysis.Bounds.Term

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- The bound of a term

limitCap : Limit cenv -> Lookup Nat
limitCap (LimitTo (ELit _ (LitInteger n))) = if n >= 0 then Found (cast n) else Found 0
limitCap _ = Missing

||| A term's bound, or none: a recursive rule can compute values no table holds, and a region reading a binding no
||| bound holds has none (a let whose bound relation has none still bounds a body that never reads it).
public export
data TermBound : Type where
  Bounded : CardBound -> TermBound
  NotBounded : TermBound

both : (CardBound -> CardBound -> CardBound) -> TermBound -> TermBound -> TermBound
both f (Bounded x) (Bounded y) = Bounded (f x y)
both _ _ _ = NotBounded

||| A relation binding enclosing a term: one bounded by a bound, or one no bound holds (a recursive rule's rows so far,
||| which can be values no table holds; a let whose bound relation has no bound).
public export
data Binding : Type where
  BoundedBy : CardBound -> Binding
  NoBound : Binding

||| One binding per relation binding enclosing a term, innermost first, indexed by the term's relation environment, so
||| a list that skips a let or a recursive rule's rows cannot be passed for the term.
public export
data Bindings : List Heading -> Type where
  NoBindings : Bindings []
  Binds : Binding -> Bindings renv -> Bindings (h :: renv)

bindingsToList : Bindings renv -> List Binding
bindingsToList NoBindings = []
bindingsToList (Binds b rest) = b :: bindingsToList rest

-- The binding at an environment position (innermost first), when it is bounded.
letsIn : Bindings renv -> Nat -> Lookup CardBound
letsIn env n = case indexList n (bindingsToList env) of
  Found (BoundedBy b) => Found b
  _ => Missing

viewBound : (String -> String -> CardBound) -> Bindings renv -> RegionView -> TermBound
viewBound calls env v =
  if not (all letKnown v.viewAtoms) then NotBounded
    else case closeView v of
           Consistent f => Bounded (regionBound (MkAtomSizes (\n => lookupOr (atMost 0) (letsIn env n)) calls) f)
           Empty _ _ => Bounded (atMost 0)
           -- a view the closure refuses (never one Logical.Rel builds): each atom read in full
           BadSlot _ => Bounded (MkCardBound 1 [] (MkExponent (length v.viewAtoms) 1))
  where
    -- a let binding's atom reads an enclosing binding that a bound holds (one no bound holds leaves the region unbounded)
    letKnown : ViewAtom -> Bool
    letKnown a = case a.identity of
                   OfLet n => isFound (letsIn env n)
                   _ => True

mutual
  boundIn : (String -> String -> CardBound) -> Bindings renv -> Rel renv cenv h -> TermBound
  boundIn calls env (Join _ atoms sel proj _ _) = viewBound calls env (regionView atoms sel proj)
  boundIn calls env (GroupBy _ r _ _) = both boundSum (boundIn calls env r) (Bounded (atMost 1))
  boundIn calls env (OrderLimit _ r _ lim _) = case (limitCap lim, boundIn calls env r) of
                                                 (Found n, Bounded b) => Bounded (boundLimit n b)
                                                 (Found n, NotBounded) => Bounded (atMost n)
                                                 (Missing, b) => b
  boundIn calls env (FacetUnion a b cs _) =
    foldl (both boundSum) (both boundSum (boundIn calls env a) (boundIn calls env b)) (boundsIn calls env cs)
  boundIn _ _ (Fix _ _ _) = NotBounded
  boundIn calls env (Let def body _) = case boundIn calls env def of
                                         Bounded b => boundIn calls (Binds (BoundedBy b) env) body
                                         NotBounded => boundIn calls (Binds NoBound env) body
  boundIn calls env (DJoin DSemi l _ _ _) = boundIn calls env l
  boundIn calls env (DJoin DAnti l _ _ _) = boundIn calls env l
  boundIn calls env (DJoin DOne l _ _ _) = boundIn calls env l
  boundIn calls env (DJoin DInner l r _ _) = both boundProduct (boundIn calls env l) (boundIn calls env r)

  boundsIn : (String -> String -> CardBound) -> Bindings renv -> List (Rel renv cenv h) -> List TermBound
  boundsIn _ _ [] = []
  boundsIn calls env (r :: rs) = boundIn calls env r :: boundsIn calls env rs

||| A worst-case bound on a term's rows under its enclosing relation bindings (`lets`, one per binding of its relation
||| environment, innermost first; reading a binding no bound holds leaves the region unbounded), or none: a match region's AGM bound (each let binding's atom sized by
||| its bound relation's bound, each call's by `calls`, its declared row bound); a grouping's its input's plus one (a
||| grouping by no term is one row even over no input); an order's its input's, capped by a literal limit; a union's
||| the sum of its arms'; a let's its body's; a semijoin's, an antijoin's and a one-row dependent join's their left
||| side's; an inner dependent join's the product. A recursive rule has none: it can compute values no table holds.
export
relBound : (calls : String -> String -> CardBound) -> (lets : Bindings renv) -> Rel renv cenv h -> TermBound
relBound = boundIn

||| The binding a let's bound relation makes, from that relation's bound.
export
bindingOf : TermBound -> Binding
bindingOf (Bounded b) = BoundedBy b
bindingOf NotBounded = NoBound

||| Whether a term has a constant cap (a bound independent of every table and array): a dependent join stays correlated
||| only under one (Opt.Decorrelate).
public export
data CapDecision : Type where
  ProvedCap : (n : Nat) -> CapDecision
  NoCap : CapDecision

export
outerCap : (calls : String -> String -> CardBound) -> (lets : Bindings renv) -> Rel renv cenv h -> CapDecision
outerCap calls lets r = case relBound calls lets r of
  Bounded b => case constantCap b of
                 Found n => ProvedCap n
                 Missing => NoCap
  NotBounded => NoCap
