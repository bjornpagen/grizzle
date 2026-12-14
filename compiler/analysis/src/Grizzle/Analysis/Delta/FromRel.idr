||| A derived relation's definition, or a constraint's violation query, as the delta calculus reads it: the logical IR
||| a relation carries (Logical.Build's RelationIR, `Intensional r`), turned once into its `OpShape`, so every delta
||| term, probe and lock decision reads the checked definition itself and never derives it again from the description.
|||
||| A match region becomes a `Join` of its atoms' leaves, with the column equalities its selection states between
||| them. Each leaf reads the columns its region reads at it, and is fixed by the columns its selection reads there
||| (an update of one moves rows into or out of the region). A set head whose projection holds a key of every atom is
||| unique, and any other is a `Distinct` of its projection. A dependent semijoin or antijoin becomes `Semi` or
||| `Anti`, with the equalities its right side states against the left row, its right side unique on them. A union of
||| arms is a `Union`, and a grouping is an `Aggregate` with each aggregate's carrier.
|||
||| A construct the calculus has no rule for here (a recursion, a binding, an order and limit, a lateral or one-row
||| join, a rows parameter, a call, a right side not unique on its correlation) is refused NotImplemented at the
||| relation's node. It is never approximated.
module Grizzle.Analysis.Delta.FromRel

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Delta.Shape

%default total

-- One output column's sources, as the shape around it names them.
Sources : Type
Sources = List ColRef

-- What a sub-term turns into: its shape, its output columns' sources, the next free node id, and the equalities its
-- regions state against correlation rows (they belong to the dependent join that supplies those rows).
record Shaped where
  constructor MkShaped
  shape : OpShape
  outputs : List Sources
  next : NodeId
  outer : List (List ColRef)

refuse : JsonPath -> String -> Outcome a
refuse at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

-- What a row of a region is: an atom (its leaf's id, or no leaf for a constant relation), or a correlation row (its
-- columns' sources).
data RowSource = AtomLeaf NodeId | ConstantAtom | OuterRow (List Sources)

-- A column of a region's row as a class member: a leaf's column, or a correlation row's column through its sources.
colRefs : List RowSource -> (Nat, Nat) -> List ColRef
colRefs rows (r, c) = case indexList r rows of
  Found (AtomLeaf n) => [MkColRef n c]
  Found (OuterRow cols) => case indexList c cols of
    Found refs => refs
    Missing => []
  _ => []

isOuter : List RowSource -> (Nat, Nat) -> Bool
isOuter rows (r, _) = case indexList r rows of
  Found (OuterRow _) => True
  _ => False

-- An equality conjunct of two columns: their (row, column) pairs.
columnEquality : Expr ctx tp -> Lookup ((Nat, Nat), (Nat, Nat))
columnEquality (EApply f as) = case (f, argCols as) of
  (FnCompare CmpEq _, [Found a, Found b]) => Found (a, b)
  _ => Missing
  where
    argCols : Args ctx' ts -> List (Lookup (Nat, Nat))
    argCols ArgNil = []
    argCols (ArgCons (ECol r c) rest) = Found (rowPos r, colPos c) :: argCols rest
    argCols (ArgCons _ rest) = Missing :: argCols rest
columnEquality _ = Missing

projTerms : Proj ctx fs -> List (List (Nat, Nat))
projTerms ProjNil = []
projTerms (ProjCons (ECol r c) rest) = [(rowPos r, colPos c)] :: projTerms rest
projTerms (ProjCons _ rest) = [] :: projTerms rest

projCols : Proj ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

indices : Nat -> List Nat
indices Z = []
indices (S n) = indices n ++ [n]

-- A region's atoms by row (row 0 is the last atom), each a catalogue relation with its keys, a constant relation, or
-- refused.
data AtomKind = RelationAtom QualName (NonEmpty (NonEmpty Nat)) | ValuesAtom | OtherAtom String

atomKinds : Atoms renv cenv out -> List AtomKind
atomKinds AtomsNil = []
atomKinds (AtomsSnoc rest a) = kind a :: atomKinds rest
  where
    kind : Atom renv cenv h -> AtomKind
    kind (AtomRel (MkRelRef q _ ks)) = RelationAtom q ks
    kind (AtomValues _ _) = ValuesAtom
    kind (AtomRows p _) = OtherAtom ("a rows parameter (" ++ p ++ ")")
    kind (AtomLet _ _) = OtherAtom "a let-bound relation"
    kind (AtomCall fn _ _) = OtherAtom ("a call of " ++ fn)

-- Each atom's leaf, numbered from `next`, in row order.
leavesOf : NodeId -> List AtomKind -> List (Nat, Nat) -> List (Nat, Nat) -> (List OpShape, List RowSource, NodeId)
leavesOf next kinds selCols used = go next 0 kinds
  where
    colsAt : Nat -> List (Nat, Nat) -> List Col
    colsAt i cs = nub (map snd (filter (\(r, _) => r == i) cs))

    go : NodeId -> Nat -> List AtomKind -> (List OpShape, List RowSource, NodeId)
    go n _ [] = ([], [], n)
    go n i (RelationAtom q ks :: rest) =
      let (ls, rs, n') = go (S n) (S i) rest in
      (Leaf n (Table q ks) (colsAt i used) (colsAt i selCols) :: ls, AtomLeaf n :: rs, n')
    go n i (_ :: rest) =
      let (ls, rs, n') = go (S n) (S i) rest in
      (Leaf n Constant [] [] :: ls, ConstantAtom :: rs, n')

-- Whether a set head's projection holds a key of every relation atom (then each output row is one input row).
uniqueHead : List AtomKind -> List (List (Nat, Nat)) -> Bool
uniqueHead kinds proj =
  let projected = concat proj in
  all id (map (\(i, k) => case k of
                 RelationAtom _ ks => any (\key => all (\c => elem (i, c) projected) (neToList key)) (neToList ks)
                 _ => True) (zip [0 .. length kinds] kinds))

-- The carrier of an aggregate.
carrierOf : List Sources -> AggFn -> AnyExpr ctx -> Carrier
carrierOf _ AggCount _ = CountRows
carrierOf _ AggSum (MkAnyExpr t _) = Sum (exactness t)
  where
    exactness : ScalarTy -> Exactness
    exactness TyInt2 = Exact
    exactness TyInt4 = Exact
    exactness TyInt8 = Exact
    exactness TyNatural = Exact
    exactness _ = Inexact
carrierOf _ AggMean (MkAnyExpr t _) = Mean (if isIntegral t then Exact else Inexact)
  where
    isIntegral : ScalarTy -> Bool
    isIntegral TyInt2 = True
    isIntegral TyInt4 = True
    isIntegral TyInt8 = True
    isIntegral TyNatural = True
    isIntegral _ = False
carrierOf input AggMin (MkAnyExpr _ e) = Least (concatMap (\(_, c) => fromMaybeList (indexList c input)) (rowZero e))
  where
    rowZero : Expr ctx' tp -> List (Nat, Nat)
    rowZero x = filter (\(r, _) => r == 0) (exprCols x)
    fromMaybeList : Lookup Sources -> Sources
    fromMaybeList (Found s) = s
    fromMaybeList Missing = []
carrierOf input AggMax (MkAnyExpr _ e) = Greatest (concatMap (\(_, c) => fromMaybeList (indexList c input)) (rowZero e))
  where
    rowZero : Expr ctx' tp -> List (Nat, Nat)
    rowZero x = filter (\(r, _) => r == 0) (exprCols x)
    fromMaybeList : Lookup Sources -> Sources
    fromMaybeList (Found s) = s
    fromMaybeList Missing = []

-- A grouping's group columns (each a column of the input row) and its aggregates' carriers.
groupingOf : List Sources -> Grouping ctx fs -> (Lineage, List Carrier)
groupingOf input g = go 0 g
  where
    go : Nat -> Grouping ctx gs -> (Lineage, List Carrier)
    go _ GroupNil = ([], [])
    go j (GroupKey (ECol r c) rest) =
      let (ls, cs) = go (S j) rest
          src = if rowPos r == 0 then (case indexList (colPos c) input of { Found s => s; Missing => [] }) else []
      in ((j, src) :: ls, cs)
    go j (GroupKey _ rest) = let (ls, cs) = go (S j) rest in ((j, []) :: ls, cs)
    go j (GroupAgg f e rest) = let (ls, cs) = go (S j) rest in (ls, carrierOf input f e :: cs)

mutual
  -- A term under correlation rows whose columns' sources are `env` (row 0 first), node ids from `next`.
  shapeOf : JsonPath -> NodeId -> List (List Sources) -> Rel renv cenv h -> Outcome Shaped
  shapeOf at next env (Join hd atoms sel proj sb _) =
    let kinds = atomKinds atoms in
    case findFirst (\k => case k of { OtherAtom _ => True; _ => False }) kinds of
      Found (OtherAtom what) => refuse at (what ++ " where the delta calculus reads a derived relation")
      _ =>
        let joinId = next
            conjs = concatMap conjuncts sel
            selCols = concatMap exprCols sel
            used = selCols ++ projCols proj
            (leaves, atomRowsOf, afterLeaves) = leavesOf (S joinId) kinds selCols used
            rows = atomRowsOf ++ map OuterRow env
            eqs = concatMap (\c => case columnEquality c of { Found e => [e]; Missing => [] }) conjs
            inner = filter (\(a, b) => not (orB (isOuter rows a) (isOuter rows b))) eqs
            outerEqs = filter (\(a, b) => orB (isOuter rows a) (isOuter rows b)) eqs
            classes = map (\(a, b) => colRefs rows a ++ colRefs rows b) inner
            outerClasses = map (\(a, b) => colRefs rows a ++ colRefs rows b) outerEqs
            projected = projTerms proj
            sources = map (concatMap (colRefs rows)) projected
            region = Join joinId classes leaves
        in case sb of
             BagHead => Done (MkShaped region sources afterLeaves outerClasses)
             SetHead =>
               if uniqueHead kinds projected then Done (MkShaped region sources afterLeaves outerClasses)
               else
                 let d = afterLeaves in
                 Done (MkShaped (Distinct d (zip [0 .. length sources] sources) region)
                                (map (\j => [MkColRef d j]) (indices (length sources)))
                                (S d) outerClasses)
  shapeOf at next env (FacetUnion a b rest _) =
    andThen (shapeOf at (S next) env a) (\sa =>
    andThen (shapeOf at sa.next env b) (\sb =>
    andThen (armsOf at sb.next env rest) (\(shapes, n') =>
      let arms = sa :: sb :: shapes
          outs = foldl (\acc, s => zipWith (++) acc s.outputs) sa.outputs (sb :: shapes)
      in Done (MkShaped (Union next (map (.shape) arms)) outs n' (concatMap (.outer) arms)))))
  shapeOf at next env (GroupBy hd input g _) =
    andThen (shapeOf at (S next) env input) (\si =>
      let (group, carriers) = groupingOf si.outputs g
          width = length (attributes hd)
      in Done (MkShaped (Aggregate next group carriers si.shape) (map (\j => [MkColRef next j]) (indices width))
                        si.next si.outer))
  shapeOf at next env (DJoin DSemi left right SemiOut _) = dependent at next env left right True
  shapeOf at next env (DJoin DAnti left right AntiOut _) = dependent at next env left right False
  shapeOf at _ _ (DJoin _ _ _ _ _) = refuse at "a lateral or one-row join where the delta calculus reads a derived relation"
  shapeOf at _ _ (OrderLimit _ _ _ _ _) = refuse at "an order and limit where the delta calculus reads a derived relation"
  shapeOf at _ _ (Fix _ _ _) = refuse at "a recursion where the delta calculus reads a derived relation"
  shapeOf at _ _ (Let _ _ _) = refuse at "a let binding where the delta calculus reads a derived relation"

  armsOf : JsonPath -> NodeId -> List (List Sources) -> List (Rel renv cenv h) -> Outcome (List Shaped, NodeId)
  armsOf _ next _ [] = Done ([], next)
  armsOf at next env (r :: rs) =
    andThen (shapeOf at next env r) (\s => mapOutcome (\(ss, n) => (s :: ss, n)) (armsOf at s.next env rs))

  -- A semijoin or antijoin: the left's shape, the right's under the left row, joined on the equalities the right
  -- states against it. The right side must be one region of one relation atom whose key those equalities bind.
  dependent : JsonPath -> NodeId -> List (List Sources) -> Rel renv cenv l -> Rel renv (l :: cenv) r -> Bool
           -> Outcome Shaped
  dependent at next env left right semi =
    andThen (shapeOf at (S next) env left) (\sl =>
    andThen (shapeOf at sl.next (sl.outputs :: env) right) (\sr =>
      let leftRefs = concat sl.outputs
          (againstLeft, further) = partition (any (\ref => elem ref leftRefs)) sr.outer
      in if uniqueOnCorrelation sr.shape againstLeft
           then Done (MkShaped ((if semi then Semi else Anti) next againstLeft sl.shape sr.shape) sl.outputs sr.next
                               (sl.outer ++ further))
           else refuse at "a dependent join whose right side is not unique on its correlation"))

  -- Whether a right side is one relation atom's region whose correlation equalities bind a key of that atom.
  uniqueOnCorrelation : OpShape -> List (List ColRef) -> Bool
  uniqueOnCorrelation (Join _ _ [Leaf n (Table _ ks) _ _]) classes =
    let bound = concatMap (\cls => map (.col) (filter (\ref => ref.node == n) cls)) classes in
    any (\k => all (\c => elem c bound) (neToList k)) (neToList ks)
  uniqueOnCorrelation (Distinct _ _ _) _ = True
  uniqueOnCorrelation _ _ = False

||| A relation's definition as the delta calculus reads it, with each output column's sources. `at` is the
||| relation's node, where a construct the calculus has no rule for is refused.
export
shapeOfRel : (at : JsonPath) -> Rel [] [] h -> Outcome (OpShape, Lineage)
shapeOfRel at r = mapOutcome (\s => (s.shape, zip (indices (length s.outputs)) s.outputs)) (shapeOf at 0 [] r)
