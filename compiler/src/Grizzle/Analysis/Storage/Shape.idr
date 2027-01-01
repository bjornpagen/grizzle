||| A derived relation's definition as the delta calculus reads it (Analysis.Delta.Shape): its logical IR translated to
||| the operator shape and the lineage of its output columns, the input Analysis.Storage.Decide decides storage on. Each
||| match region is a `Join` of one `Leaf` per atom (a table, a derived relation by its name, or a constant relation),
||| its column equalities its classes, a column equal to a literal or a parameter fixed; an existence test over one
||| relation is a `Semi` or an `Anti`, its correlation equalities its classes; a union is a `Union` under a `Distinct`
||| (its arms may share a row); a let read at one atom is its bound's shape at that atom, each of its columns the
||| bound's lineage (a selection's existence test binds its rows so: `Let (Anti ..) (π over the let)`); a head computed
||| of the row's columns by immutable functions (a digest of a column) has no source column. A form the calculus does
||| not read here (a head of a parameter, a claim or an opaque term, a grouping, an order, a recursion, a let read at several atoms
||| or with a column fixed, a test over several relations) has no shape: Missing, and the relation is computed on read.
module Grizzle.Analysis.Storage.Shape

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Delta.Shape

%default total

-- Each element with its position.
numbered : List a -> List (Nat, a)
numbered xs = zip [0 .. length xs] xs

-- Each found, or Missing.
everyFound : (a -> Lookup b) -> List a -> Lookup (List b)
everyFound _ [] = Found []
everyFound f (x :: xs) = case (f x, everyFound f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

||| A shape with the lineage of its output columns and the next node number free.
public export
record Shaped where
  constructor MkShaped
  shape : OpShape
  outputs : Lineage
  next : NodeId

-- Every (row, column) read by a projection or builtin in a region (row 0 = last atom).
projCols : Proj {r} ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

builtinCols : Builtin {r} ctx f -> List (Nat, Nat)
builtinCols (BRest a b) = exprCols a ++ exprCols b
builtinCols (BSplit a _) = exprCols a
builtinCols (BSplitLast a _) = exprCols a
builtinCols (BTokens a) = exprCols a
builtinCols (BSeries a b) = exprCols a ++ exprCols b
builtinCols (BSumArm _ c _ _ _ _) = exprCols c

atomsCols : Nat -> Atoms {r} renv cenv out -> List (Nat, Nat)
atomsCols _ AtomsNil = []
atomsCols shift (AtomsSnoc rest _) = atomsCols (S shift) rest
atomsCols shift (AtomsBuiltin rest b _) =
  map (\(row, col) => (S shift + row, col)) (builtinCols b) ++ atomsCols (S shift) rest

-- Every (row, column) read anywhere in a match region (builtins, selection predicates, and projection).
regionUsedCols : Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> Proj {r} out fs -> List (Nat, Nat)
regionUsedCols atoms sel p = atomsCols Z atoms ++ concatMap exprCols sel ++ projCols p

-- Every input of a region, numbered from `from`, with the columns actually read by the region (`used` in `exprCols`
-- row order, where row `n - 1 - i` is atom `i`) and the columns a literal or a parameter fixes: a relation's leaf, or
-- a let's bound shape (`lets` the shapes of the lets in scope, innermost first), none of its columns fixed; Missing for
-- any other atom (a rows parameter, a call, a builtin).
leaves : NodeId -> List Shaped -> List (Nat, Nat) -> List (ViewAtom r) -> List (ViewTerm r, ViewTerm r) -> Lookup (List OpShape)
leaves from lets used atoms eqs = everyFound one (zip [from .. from + length atoms] (zip [0 .. length atoms] atoms))
  where
    nAtoms : Nat
    nAtoms = length atoms
    fixedOf : Nat -> List Col
    fixedOf i = concatMap (\(a, b) => case (a, b) of
      (ViewSlot j c, ViewConst _ _ _) => if j == i then [c] else []
      (ViewSlot j c, ViewParam _ _) => if j == i then [c] else []
      (ViewConst _ _ _, ViewSlot j c) => if j == i then [c] else []
      (ViewParam _ _, ViewSlot j c) => if j == i then [c] else []
      _ => []) eqs
    readOf : Nat -> List Col
    readOf i =
      let row = minus nAtoms (S i) in
      sort (nub (map snd (filter (\(r, _) => r == row) used)))
    keysOf : ViewAtom r -> Lookup (NonEmpty (NonEmpty Col))
    keysOf v = case v.declaredKeys of
      (k :: ks) => Found (MkNonEmpty k ks)
      [] => Missing
    one : (NodeId, (Nat, ViewAtom r)) -> Lookup OpShape
    one (n, (i, v)) = case v.identity of
      OfRelation q => mapLookup (\ks => Leaf n (Table q ks) (readOf i) (fixedOf i)) (keysOf v)
      OfDerived q => mapLookup (\ks => Leaf n (Table q ks) (readOf i) (fixedOf i)) (keysOf v)
      OfValues _ => Found (Leaf n Constant (readOf i) (fixedOf i))
      OfLet k => case (fixedOf i, drop k lets) of
        ([], (b :: _)) => Found b.shape
        _ => Missing
      _ => Missing

-- A region's view as a Join of its inputs (numbered from `from`, the Join itself the next number): its classes the
-- equalities of two of its atoms' columns, its lineage each head a column of one of its atoms (a let's column its
-- bound's sources). `outer` reads a correlation row's column as the position the reader's lineage gives it.
regionShape : NodeId -> List Shaped -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> List (Nat, Nat) -> RegionView r -> Lookup Shaped
regionShape from lets outer used v =
  let n = length v.viewAtoms in
  case leaves from lets used v.viewAtoms v.equalities of
    Missing => Missing
    Found ls =>
      let refs = \i, c => case drop i v.viewAtoms of
                   (MkViewAtom (OfLet k) _ _ :: _) => case drop k lets of
                     (b :: _) => case lookupAssoc c b.outputs of { Found rs => rs; Missing => [] }
                     [] => []
                   _ => [MkColRef (from + i) c]
          classes = concatMap (\(a, b) => case (a, b) of
                       (ViewSlot i c, ViewSlot j d) => [refs i c ++ refs j d]
                       (ViewSlot i c, ViewOuter row d) => case outer row d of { Found rs => [refs i c ++ rs]; Missing => [] }
                       (ViewOuter row d, ViewSlot i c) => case outer row d of { Found rs => [refs i c ++ rs]; Missing => [] }
                       _ => []) v.equalities
          joinId = from + n in
      case everyFound (\(k, t) => headLineage refs k t) (numbered v.mentioned) of
        Found outs => Found (MkShaped (Join joinId classes ls) outs (S joinId))
        Missing => Missing
  where
    -- a term of the region's own atoms' columns and literals alone, through immutable congruent functions
    ofRow : ViewTerm r -> Bool
    allOfRow : List (ViewTerm r) -> Bool
    ofRow (ViewSlot _ _) = True
    ofRow (ViewConst _ _ _) = True
    ofRow (ViewApp _ _ _ args) = allOfRow args
    ofRow (ViewSumTag _ x) = ofRow x
    ofRow (ViewSumField x _ _ _) = ofRow x
    ofRow _ = False
    allOfRow [] = True
    allOfRow (a :: as) = andB (ofRow a) (allOfRow as)
    -- a head's lineage: a column, the sources it is read from; a literal constant or a term computed of the row
    -- (a digest of a column), none, since no source column holds its values (an index of a source never serves an
    -- equality on it), its row's changes reaching it through the row's own; anything else (a parameter, a claim, an
    -- opaque term), no shape
    headLineage : (Nat -> Nat -> List ColRef) -> Nat -> ViewTerm r -> Lookup (Nat, List ColRef)
    headLineage refs k (ViewSlot i c) = Found (k, refs i c)
    headLineage _ k (ViewConst _ _ _) = Found (k, [])
    headLineage _ k t@(ViewApp _ _ _ _) = if ofRow t then Found (k, []) else Missing
    headLineage _ k t@(ViewSumTag _ _) = if ofRow t then Found (k, []) else Missing
    headLineage _ k t@(ViewSumField _ _ _ _) = if ofRow t then Found (k, []) else Missing
    headLineage _ _ _ = Missing

mutual
  ||| A definition's shape from node number `from`, under the lets in scope (`lets`, their bound shapes innermost
  ||| first), read under correlation rows whose columns `outer` names.
  export
  shapeFrom : NodeId -> List Shaped -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> Rel {r} renv cenv h -> Lookup Shaped
  shapeFrom from lets outer (Join _ atoms sel p _ _) = regionShape from lets outer (regionUsedCols atoms sel p) (regionView atoms sel p)
  shapeFrom from lets outer (DJoin DSemi left right SemiOut _) = tested Semi from lets outer left right
  shapeFrom from lets outer (DJoin DAnti left right AntiOut _) = tested Anti from lets outer left right
  shapeFrom from lets outer (FacetUnion a b rest _) =
    case (shapeFrom from lets outer a) of
     Missing => Missing
     Found sa => case shapeFrom sa.next lets outer b of
      Missing => Missing
      Found sb => case armsFrom sb.next lets outer rest of
       Missing => Missing
       Found (shapes0, outs0, next) =>
        let shapes = sa.shape :: sb.shape :: shapes0
            outs = map snd sa.outputs :: map snd sb.outputs :: outs0 in
        let u = Union next shapes
            cols = numbered (map concat (transposed outs)) in
        Found (MkShaped (Distinct (S next) cols u) cols (S (S next)))
  -- The bound shaped first, the body after it reading the let as that shape: its nodes stand once in the body's shape,
  -- at the one atom reading the let (read at several, its delta would be shared: no shape here).
  shapeFrom from lets outer (Let bound body _) =
    case shapeFrom from lets outer bound of
      Missing => Missing
      Found b => case shapeFrom b.next (b :: lets) outer body of
        Found sh => if length (nodeOf (shapeId b.shape) sh.shape) == 1 then Found sh else Missing
        Missing => Missing
  shapeFrom _ _ _ _ = Missing

  -- An existence test over one relation: its left side's shape, its right side's leaf, the right side's equalities with
  -- the left row (correlation row 0, its columns the left side's lineage) its classes.
  tested : (Nat -> List (List ColRef) -> OpShape -> OpShape -> OpShape) -> NodeId -> List Shaped
        -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> Rel {r} renv cenv l -> Rel {r} renv (l :: cenv) rh -> Lookup Shaped
  tested mk from lets outer left (Join _ atoms@(AtomsSnoc AtomsNil _) sel p _ _) =
    case shapeFrom from lets outer left of
      Found ls =>
        let v = regionView atoms sel p
            leftRow = \row, c => if row == 0 then lookupAssoc c ls.outputs else outer (minus row 1) c in
        case regionShape ls.next lets leftRow (regionUsedCols atoms sel p) v of
          Found (MkShaped (Join _ classes [leaf@(Leaf _ _ _ _)]) _ next) =>
            Found (MkShaped (mk next classes ls.shape leaf) ls.outputs (S next))
          _ => Missing
      Missing => Missing
  tested _ _ _ _ _ _ = Missing

  armsFrom : NodeId -> List Shaped -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> List (Rel {r} renv cenv h)
          -> Lookup (List OpShape, List (List (List ColRef)), NodeId)
  armsFrom from _ _ [] = Found ([], [], from)
  armsFrom from lets outer (x :: xs) = case shapeFrom from lets outer x of
    Found s => case armsFrom s.next lets outer xs of
      Found (ss, os, n) => Found (s.shape :: ss, map snd s.outputs :: os, n)
      Missing => Missing
    Missing => Missing

  -- Each output column's sources in every arm, column by column (each arm projects one heading).
  transposed : List (List (List ColRef)) -> List (List (List ColRef))
  transposed [] = []
  transposed (first :: rest) = zipAll first rest
    where
      column : Nat -> List (List (List ColRef)) -> List (List ColRef)
      column k = concatMap (\arm => case drop k arm of { (c :: _) => [c]; [] => [] })
      zipAll : List (List ColRef) -> List (List (List ColRef)) -> List (List (List ColRef))
      zipAll cols arms = map (\(k, c) => c :: column k arms) (numbered cols)

-- Positive table leaves (nid, keys, fixed columns) and positive equality classes of a shape, excluding the right sides
-- of Semi/Anti existence tests (which filter left rows without multiplying them). Returns False in the third component
-- if a non-distinct Union or unresolved Use stands in a positive position.
mutual
  positiveFacts : OpShape -> (List (NodeId, NonEmpty (NonEmpty Col), List Col), List (List ColRef), Bool)
  positiveFacts (Leaf n (Table _ ks) _ fx) = ([(n, ks, fx)], [], True)
  positiveFacts (Leaf _ Constant _ _) = ([], [], True)
  positiveFacts (Join _ cs inputs) =
    let (ls, ecs, ok) = positiveFactsList inputs
     in (ls, cs ++ ecs, ok)
  positiveFacts (Semi _ cs left _) =
    let (ls, ecs, ok) = positiveFacts left
     in (ls, cs ++ ecs, ok)
  positiveFacts (Anti _ _ left _) = positiveFacts left
  positiveFacts (Distinct _ _ _) = ([], [], True)
  positiveFacts (Aggregate _ _ _ _) = ([], [], True)
  positiveFacts (TopK _ _ _ _) = ([], [], True)
  positiveFacts (Recursive _ _ _) = ([], [], True)
  positiveFacts (Bind _ _ body) = positiveFacts body
  positiveFacts (Inline _ _ _ def) = positiveFacts def
  positiveFacts (Union _ _) = ([], [], False)
  positiveFacts (Use _ _ _) = ([], [], False)

  positiveFactsList : List OpShape -> (List (NodeId, NonEmpty (NonEmpty Col), List Col), List (List ColRef), Bool)
  positiveFactsList [] = ([], [], True)
  positiveFactsList (x :: xs) =
    let (l1, c1, ok1) = positiveFacts x
        (l2, c2, ok2) = positiveFactsList xs
     in (l1 ++ l2, c1 ++ c2, andB ok1 ok2)

-- Whether a shape's projected output columns (closed under positive equalities, fixed columns, and leaf keys) uniquely
-- identify every positive leaf's row, so no two input combinations can project the same output row.
uniqueOutput : Lineage -> OpShape -> Bool
uniqueOutput outs sh =
  let (leaves, classes, ok) = positiveFacts sh
      seed = nub (concatMap snd outs ++ concatMap (\(n, _, fx) => map (MkColRef n) fx) leaves)
      mentioned = \n => nub (concatMap (\cl => concatMap (\r => if r.node == n then [r.col] else []) cl) classes)
      step : List ColRef -> List ColRef
      step known =
        let byEq = concatMap (\cl => if any (\r => elem r known) cl then cl else []) classes
            byFd = concatMap (\(n, ks, _) =>
                     if any (\k => all (\c => elem (MkColRef n c) known) (neToList k)) (neToList ks)
                       then map (MkColRef n) (mentioned n)
                       else []) leaves
         in nub (known ++ byEq ++ byFd)
      close : Nat -> List ColRef -> List ColRef
      close Z known = known
      close (S fuel) known =
        let next = step known
         in if length next == length known then known else close fuel next
      closed = close (S (length leaves + length classes)) seed
   in ok && all (\(n, ks, _) => any (\k => all (\c => elem (MkColRef n c) closed) (neToList k)) (neToList ks)) leaves

-- Wrap key-collapsing non-Distinct outputs in Distinct so storage decisions assign Multiplicity (SkipConflict) rather
-- than Keyed (RefuseConflict), preventing duplicate-key conflicts during maintenance of projections that drop key columns.
wrapDistinct : Shaped -> Shaped
wrapDistinct sh = case outputNode sh.shape of
  Distinct _ _ _ => sh
  Aggregate _ _ _ _ => sh
  TopK _ _ _ _ => sh
  Recursive _ _ _ => sh
  _ => if uniqueOutput sh.outputs sh.shape then sh
       else MkShaped (Distinct sh.next sh.outputs sh.shape) sh.outputs (S sh.next)

||| A closed definition's shape and its output lineage, its nodes numbered from 0.
export
definitionShape : Rel {r} [] [] h -> Lookup Shaped
definitionShape = mapLookup wrapDistinct . shapeFrom 0 [] (\_, _ => Missing)
