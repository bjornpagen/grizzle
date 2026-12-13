||| The size of a whole term of the logical IR, under its enclosing relation bindings, and the constant cap
||| decorrelation keeps a dependent join correlated under. Each match region's size is Analysis.Bounds' certified
||| region size; the operators above combine sizes (see `relSize`), proved only where every part is.
module Grizzle.Analysis.Bounds.Term

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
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

-- A region's size from its closure at its path.
regionAt : (String -> String -> CallRows) -> Bindings renv -> Outcome (Closure q at) -> Size
regionAt calls env (Done (Consistent f)) = regionSize (MkAtomSizes (bindingAt env) calls) f
-- two distinct canonical constants in one class: the region has no row
regionAt _ _ (Done (EmptyRegion _)) = noRows
regionAt _ _ _ = Unknown UnreadableView

mutual
  sizeAt : (String -> String -> CallRows) -> Bindings renv -> (r : Rel renv cenv h)
        -> (0 at : RegionAt q (MkSomeRel renv cenv h r)) -> Size
  sizeAt calls env (Join hd atoms sel p sb m) at = regionAt calls env (closureAt hd atoms sel p sb m at)
  sizeAt calls env (GroupBy hd r g m) at = sizeGrouped (sizeAt calls env r (AtGroupInput at))
  sizeAt calls env (OrderLimit o r k lim m) at = case limitCap lim of
    Found n => sizeLimit n (sizeAt calls env r (AtOrderInput at))
    Missing => sizeAt calls env r (AtOrderInput at)
  sizeAt calls env (FacetUnion a b cs m) at =
    foldl sizeSum (sizeSum (sizeAt calls env a (AtUnionFirst at)) (sizeAt calls env b (AtUnionSecond at)))
          (sizesAt calls env cs (\e => AtUnionMore e at))
  sizeAt _ _ (Fix _ _ _) _ = Unknown RecursiveRows
  sizeAt calls env (Let d body m) at = sizeAt calls (Binds (sizeAt calls env d (AtLetDef at)) env) body (AtLetBody at)
  sizeAt calls env (DJoin DSemi l _ _ _) at = sizeAt calls env l (AtDJoinLeft at)
  sizeAt calls env (DJoin DAnti l _ _ _) at = sizeAt calls env l (AtDJoinLeft at)
  sizeAt calls env (DJoin DOne l _ _ _) at = sizeAt calls env l (AtDJoinLeft at)
  sizeAt calls env (DJoin DInner l r _ _) at =
    sizeProduct (sizeAt calls env l (AtDJoinLeft at)) (sizeAt calls env r (AtDJoinRight at))

  sizesAt : (String -> String -> CallRows) -> Bindings renv -> (cs : List (Rel renv cenv h))
         -> (0 path : {c : Rel renv cenv h} -> Elem c cs -> RegionAt q (MkSomeRel renv cenv h c)) -> List Size
  sizesAt _ _ [] _ = []
  sizesAt calls env (c :: cs) path = sizeAt calls env c (path Here) :: sizesAt calls env cs (\e => path (There e))

||| A term's size under its enclosing relation bindings (`lets`, one per binding of its relation environment,
||| innermost first): a match region's certified size (each let binding's atom sized by its bound relation's size,
||| each call's by `calls`, its row bound); a grouping's its input's plus one (a grouping by no term is one row even
||| over no input); an order's its input's, capped by a literal limit; a union's the sum of its arms'; a let's its
||| body's; a semijoin's, an antijoin's and a one-row dependent join's their left side's; an inner dependent join's the
||| product (the right side's size holds for every outer row, its outer columns bound). A recursive rule is Unknown: it
||| can compute values no table holds.
export
relSize : (calls : String -> String -> CallRows) -> (lets : Bindings renv) -> Rel renv cenv h -> Size
relSize calls lets r = sizeAt calls lets r (AtRoot {q = whole r})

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
