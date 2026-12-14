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
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Build
import Grizzle.Schema.Env

%default total

||| What sizes the atoms of a program's terms that no term binds: each call's row bound, its function's declared one
||| whatever its arguments, and each catalogue relation's extent (`catalogueSizes` reads both from the program's own
||| catalogue).
public export
record SizeEnv where
  constructor MkSizeEnv
  callRows : String -> CallRows
  relationRows : QualName -> Extent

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
regionAt : SizeEnv -> Bindings renv -> Outcome (Closure q at) -> Size
regionAt sz env (Done (Consistent f)) = regionSize (MkAtomSizes (bindingAt env) sz.callRows sz.relationRows) f
-- two distinct canonical constants in one class: the region has no row
regionAt _ _ (Done (EmptyRegion _)) = noRows
regionAt _ _ _ = Unknown UnreadableView

mutual
  sizeAt : SizeEnv -> Bindings renv -> (r : Rel renv cenv h)
        -> (0 at : RegionAt q (MkSomeRel renv cenv h r)) -> Size
  sizeAt sz env (Join hd atoms sel p sb m) at = regionAt sz env (closureAt hd atoms sel p sb m at)
  sizeAt sz env (GroupBy hd r g m) at = sizeGrouped (sizeAt sz env r (AtGroupInput at))
  sizeAt sz env (OrderLimit r spec m) at = case limitCap (specLimit spec) of
    Found n => sizeLimit n (sizeAt sz env r (AtOrderInput at))
    Missing => sizeAt sz env r (AtOrderInput at)
  sizeAt sz env (FacetUnion a b cs m) at =
    foldl sizeSum (sizeSum (sizeAt sz env a (AtUnionFirst at)) (sizeAt sz env b (AtUnionSecond at)))
          (sizesAt sz env cs (\e => AtUnionMore e at))
  sizeAt _ _ (Fix _ _ _) _ = Unknown RecursiveRows
  sizeAt sz env (Let d body m) at = sizeAt sz (Binds (sizeAt sz env d (AtLetDef at)) env) body (AtLetBody at)
  sizeAt sz env (DJoin DSemi l _ _ _) at = sizeAt sz env l (AtDJoinLeft at)
  sizeAt sz env (DJoin DAnti l _ _ _) at = sizeAt sz env l (AtDJoinLeft at)
  sizeAt sz env (DJoin DInner l r _ _) at =
    sizeProduct (sizeAt sz env l (AtDJoinLeft at)) (sizeAt sz env r (AtDJoinRight at))

  sizesAt : SizeEnv -> Bindings renv -> (cs : List (Rel renv cenv h))
         -> (0 path : {c : Rel renv cenv h} -> Elem c cs -> RegionAt q (MkSomeRel renv cenv h c)) -> List Size
  sizesAt _ _ [] _ = []
  sizesAt sz env (c :: cs) path = sizeAt sz env c (path Here) :: sizesAt sz env cs (\e => path (There e))

||| A term's size under its enclosing relation bindings (`lets`, one per binding of its relation environment,
||| innermost first): a match region's certified size (each let binding's atom sized by its bound relation's size,
||| each call's by its row bound, each catalogue relation's by its extent); a grouping's its input's plus one (a grouping by no term is one row even
||| over no input); an order's its input's, capped by a literal limit; a union's the sum of its arms'; a let's its
||| body's; a semijoin's, an antijoin's and a one-row dependent join's their left side's; an inner dependent join's the
||| product (the right side's size holds for every outer row, its outer columns bound). A recursive rule is Unknown: it
||| can compute values no table holds.
export
relSize : (sizes : SizeEnv) -> (lets : Bindings renv) -> Rel renv cenv h -> Size
relSize sizes lets r = sizeAt sizes lets r (AtRoot {q = whole r})

||| Whether a term has a proved constant cap (a certified bound independent of every table and array): a dependent
||| join stays correlated only under one (Opt.Decorrelate). An estimate never caps.
public export
data CapDecision : Type where
  ProvedCap : (n : Nat) -> CapDecision
  NoCap : CapDecision

export
outerCap : (sizes : SizeEnv) -> (lets : Bindings renv) -> Rel renv cenv h -> CapDecision
outerCap sizes lets r = case relSize sizes lets r of
  Proved c => case constantCap (certifiedValue c) of
                Found n => ProvedCap n
                Missing => NoCap
  _ => NoCap

||| A catalogue relation as sizing reads it: a base relation by its name, or a derived one with its definition.
public export
data CatalogueExtent : Type where
  BaseExtent : QualName -> CatalogueExtent
  DerivedExtent : QualName -> {h : Heading} -> Rel [] [] h -> CatalogueExtent

||| A logical set's relation as sizing reads it.
export
extentOf : {s : CheckedSchema} -> RelationIR s -> CatalogueExtent
extentOf r = case r.relDefinition of
  Extensional _ _ => BaseExtent (relationName r)
  Intensional d => DerivedExtent (relationName r) d

-- A catalogue relation's name.
extentName : CatalogueExtent -> QualName
extentName (BaseExtent n) = n
extentName (DerivedExtent n _) = n

||| The catalogue's extents: a base relation's rows are its table's; a derived relation's are its definition's size,
||| computed once, after the relations it reads (stored or computed alike: a stored derived relation holds exactly its
||| definition's rows), so no derived relation is ever sized as a table. One pass in dependency order: each relation is
||| sized once, depth first, its reads before it.
export
catalogueSizes : (String -> CallRows) -> List CatalogueExtent -> SizeEnv
catalogueSizes callRows rels = MkSizeEnv callRows (extentIn sized)
  where
    defs : TotalMap QualName CatalogueExtent
    defs = mapFromList (map (\r => (extentName r, r)) rels)

    extentIn : TotalMap QualName Extent -> QualName -> Extent
    extentIn known q = case lookupMap q known of
      Found e => e
      Missing => NotCatalogued

    -- Sizes each relation of the list after its reads, each relation once. Check refuses a derived relation that reads
    -- itself, so every chain of reads is shorter than the catalogue: the fuel (its relation count) never runs out on a
    -- checked one, and a chain that outran it could only be recursive.
    sizeAll : Nat -> TotalMap QualName Extent -> List QualName -> TotalMap QualName Extent
    sizeAll _ known [] = known
    sizeAll fuel known (q :: qs) = if memberMap q known then sizeAll fuel known qs else case lookupMap q defs of
      Missing => sizeAll fuel known qs
      Found (BaseExtent _) => sizeAll fuel (insertMap q BaseRows known) qs
      Found (DerivedExtent _ d) => case fuel of
        Z => sizeAll Z (insertMap q (DerivedRows (Unknown RecursiveRows)) known) qs
        S k => let read = sizeAll k known (relationsRead d)
                in sizeAll (S k) (insertMap q (DerivedRows (relSize (MkSizeEnv callRows (extentIn read)) NoBindings d)) read) qs

    sized : TotalMap QualName Extent
    sized = sizeAll (length rels) emptyMap (map extentName rels)

