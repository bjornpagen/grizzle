||| The size of a whole term of the logical IR, under its enclosing relation bindings, and the constant cap
||| decorrelation keeps a dependent join correlated under. Each match region's size is Analysis.Bounds' certified
||| region size; the operators above combine sizes (see `relSize`), proved only where every part is.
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

-- A literal LIMIT's rows (a negative one raises 2201W, so the term returns no row).
limitCap : Limit cenv -> Lookup Nat
limitCap (LimitTo (ELit _ (LitInteger n))) = if n >= 0 then Found (cast n) else Found 0
limitCap _ = Missing

||| One size per relation binding enclosing a term, innermost first, indexed by the term's relation environment, so
||| a list that skips a let or a recursive rule's rows cannot be passed for the term.
public export
data Bindings : List Heading -> Type where
  NoBindings : Bindings []
  Binds : Size -> Bindings renv -> Bindings (h :: renv)

-- The size of the binding at an environment position (innermost first). A position past the environment, which no
-- term of this environment reads, has none.
bindingAt : Bindings renv -> Nat -> Size
bindingAt NoBindings _ = Unknown UnreadableView
bindingAt (Binds s _) Z = s
bindingAt (Binds _ rest) (S k) = bindingAt rest k

viewSize : (String -> String -> CallRows) -> Bindings renv -> RegionView -> Size
viewSize calls env v = case closeView v of
  Consistent f => regionSize (MkAtomSizes (bindingAt env) calls) f
  -- two distinct canonical constants in one class: the region has no row (its class's equality fails on every row)
  Empty _ _ => noRows
  BadSlot _ => Unknown UnreadableView

mutual
  sizeIn : (String -> String -> CallRows) -> Bindings renv -> Rel renv cenv h -> Size
  sizeIn calls env (Join _ atoms sel proj _ _) = viewSize calls env (regionView atoms sel proj)
  sizeIn calls env (GroupBy _ r _ _) = sizeGrouped (sizeIn calls env r)
  sizeIn calls env (OrderLimit _ r _ lim _) = case limitCap lim of
                                                Found n => sizeLimit n (sizeIn calls env r)
                                                Missing => sizeIn calls env r
  sizeIn calls env (FacetUnion a b cs _) =
    foldl sizeSum (sizeSum (sizeIn calls env a) (sizeIn calls env b)) (sizesIn calls env cs)
  sizeIn _ _ (Fix _ _ _) = Unknown RecursiveRows
  sizeIn calls env (Let def body _) = sizeIn calls (Binds (sizeIn calls env def) env) body
  sizeIn calls env (DJoin DSemi l _ _ _) = sizeIn calls env l
  sizeIn calls env (DJoin DAnti l _ _ _) = sizeIn calls env l
  sizeIn calls env (DJoin DOne l _ _ _) = sizeIn calls env l
  sizeIn calls env (DJoin DInner l r _ _) = sizeProduct (sizeIn calls env l) (sizeIn calls env r)

  sizesIn : (String -> String -> CallRows) -> Bindings renv -> List (Rel renv cenv h) -> List Size
  sizesIn _ _ [] = []
  sizesIn calls env (r :: rs) = sizeIn calls env r :: sizesIn calls env rs

||| A term's size under its enclosing relation bindings (`lets`, one per binding of its relation environment,
||| innermost first): a match region's certified size (each let binding's atom sized by its bound relation's size,
||| each call's by `calls`, its row bound); a grouping's its input's plus one (a grouping by no term is one row even
||| over no input); an order's its input's, capped by a literal limit; a union's the sum of its arms'; a let's its
||| body's; a semijoin's, an antijoin's and a one-row dependent join's their left side's; an inner dependent join's the
||| product (the right side's size holds for every outer row, its outer columns bound). A recursive rule is Unknown: it
||| can compute values no table holds.
export
relSize : (calls : String -> String -> CallRows) -> (lets : Bindings renv) -> Rel renv cenv h -> Size
relSize = sizeIn

||| Whether a term has a proved constant cap (a certified bound independent of every table and array): a dependent
||| join stays correlated only under one (Opt.Decorrelate). An estimate never basis.
public export
data CapDecision : Type where
  ProvedCap : (n : Nat) -> CapDecision
  NoCap : CapDecision

export
outerCap : (calls : String -> String -> CallRows) -> (lets : Bindings renv) -> Rel renv cenv h -> CapDecision
outerCap calls lets r = case relSize calls lets r of
  Proved c => case constantCap (certifiedValue c) of
                Found n => ProvedCap n
                Missing => NoCap
  _ => NoCap
