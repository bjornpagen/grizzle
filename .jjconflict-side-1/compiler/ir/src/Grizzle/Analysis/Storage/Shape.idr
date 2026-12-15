||| A derived relation's definition as the delta calculus reads it (Analysis.Delta.Shape): its logical IR translated to
||| the operator shape and the lineage of its output columns, the input Analysis.Storage.Decide decides storage on. Each
||| match region is a `Join` of one `Leaf` per atom (a table, a derived relation by its name, or a constant relation),
||| its column equalities its classes, a column equal to a literal or a parameter fixed; an existence test over one
||| relation is a `Semi` or an `Anti`, its correlation equalities its classes; a union is a `Union` under a `Distinct`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| (its arms may share a row). A form the calculus does not read here (a head that is no column, a grouping, an order,
||| a recursion, a let, a test over several relations) has no shape: Missing, and the relation is computed on read.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (its arms may share a row); a let read at one atom is its bound's shape at that atom, each of its columns the
||| bound's lineage (a selection's existence test binds its rows so: `Let (Anti ..) (π over the let)`); a head computed
||| of the row's columns by immutable functions (a digest of a column) has no source column. A form the calculus does
||| not read here (a head of a parameter, a claim or an opaque term, a grouping, an order, a recursion, a let read at several atoms
||| or with a column fixed, a test over several relations) has no shape: Missing, and the relation is computed on read.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- Every leaf of a region, numbered from `from`, with the columns a literal or a parameter fixes; Missing for an atom
-- that is no relation (a let, a rows parameter, a call, a builtin).
leaves : NodeId -> List (ViewAtom r) -> List (ViewTerm r, ViewTerm r) -> Lookup (List OpShape)
leaves from atoms eqs = everyFound one (zip [from .. from + length atoms] (zip [0 .. length atoms] atoms))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Every input of a region, numbered from `from`, with the columns a literal or a parameter fixes: a relation's leaf, or
-- a let's bound shape (`lets` the shapes of the lets in scope, innermost first), none of its columns fixed; Missing for
-- any other atom (a rows parameter, a call, a builtin).
leaves : NodeId -> List Shaped -> List (ViewAtom r) -> List (ViewTerm r, ViewTerm r) -> Lookup (List OpShape)
leaves from lets atoms eqs = everyFound one (zip [from .. from + length atoms] (zip [0 .. length atoms] atoms))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    fixedOf : Nat -> List Col
    fixedOf i = concatMap (\(a, b) => case (a, b) of
      (ViewSlot j c, ViewConst _ _ _) => if j == i then [c] else []
      (ViewSlot j c, ViewParam _ _) => if j == i then [c] else []
      (ViewConst _ _ _, ViewSlot j c) => if j == i then [c] else []
      (ViewParam _ _, ViewSlot j c) => if j == i then [c] else []
      _ => []) eqs
    everyCol : Nat -> List Col
    everyCol arity = map fst (numbered (replicate arity ()))
    keysOf : ViewAtom r -> Lookup (NonEmpty (NonEmpty Col))
    keysOf v = case v.declaredKeys of
      (k :: ks) => Found (MkNonEmpty k ks)
      [] => Missing
    one : (NodeId, (Nat, ViewAtom r)) -> Lookup OpShape
    one (n, (i, v)) = case v.identity of
      OfRelation q => mapLookup (\ks => Leaf n (Table q ks) (everyCol v.arity) (fixedOf i)) (keysOf v)
      OfDerived q => mapLookup (\ks => Leaf n (Table q ks) (everyCol v.arity) (fixedOf i)) (keysOf v)
      OfValues _ => Found (Leaf n Constant (everyCol v.arity) (fixedOf i))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      _ => Missing

-- A region's view as a Join of its leaves (numbered from `from`, the Join itself the next number): its classes the
-- equalities of two of its atoms' columns, its lineage each head a column of one of its atoms. `outer` reads a
-- correlation row's column as the position the reader's lineage gives it.
regionShape : NodeId -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> RegionView r -> Lookup Shaped
regionShape from outer v =
  let n = length v.viewAtoms in
  case leaves from v.viewAtoms v.equalities of
    Missing => Missing
    Found ls =>
      let ref = \i, c => MkColRef (from + i) c
          classes = concatMap (\(a, b) => case (a, b) of
                       (ViewSlot i c, ViewSlot j d) => [[ref i c, ref j d]]
                       (ViewSlot i c, ViewOuter row d) => case outer row d of { Found rs => [ref i c :: rs]; Missing => [] }
                       (ViewOuter row d, ViewSlot i c) => case outer row d of { Found rs => [ref i c :: rs]; Missing => [] }
                       _ => []) v.equalities
          joinId = from + n in
      case everyFound (\(k, t) => case t of { ViewSlot i c => Found (k, [ref i c]); _ => Missing }) (numbered v.mentioned) of
        Found outs => Found (MkShaped (Join joinId classes ls) outs (S joinId))
        Missing => Missing

mutual
  ||| A definition's shape from node number `from`, read under correlation rows whose columns `outer` names.
  export
  shapeFrom : NodeId -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> Rel {r} renv cenv h -> Lookup Shaped
  shapeFrom from outer (Join _ atoms sel p _ _) = regionShape from outer (regionView atoms sel p)
  shapeFrom from outer (DJoin DSemi left right SemiOut _) = tested Semi from outer left right
  shapeFrom from outer (DJoin DAnti left right AntiOut _) = tested Anti from outer left right
  shapeFrom from outer (FacetUnion a b rest _) =
    case (shapeFrom from outer a) of
     Missing => Missing
     Found sa => case shapeFrom sa.next outer b of
      Missing => Missing
      Found sb => case armsFrom sb.next outer rest of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      OfLet k => case (fixedOf i, drop k lets) of
        ([], (b :: _)) => Found b.shape
        _ => Missing
      _ => Missing

-- A region's view as a Join of its inputs (numbered from `from`, the Join itself the next number): its classes the
-- equalities of two of its atoms' columns, its lineage each head a column of one of its atoms (a let's column its
-- bound's sources). `outer` reads a correlation row's column as the position the reader's lineage gives it.
regionShape : NodeId -> List Shaped -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> RegionView r -> Lookup Shaped
regionShape from lets outer v =
  let n = length v.viewAtoms in
  case leaves from lets v.viewAtoms v.equalities of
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
    ofRow (ViewSlot _ _) = True
    ofRow (ViewConst _ _ _) = True
    ofRow (ViewApp _ _ _ args) = assert_total (all ofRow args)
    ofRow _ = False
    -- a head's lineage: a column, the sources it is read from; a term computed of the row (a digest of a column), none,
    -- since no source column holds its values (an index of a source never serves an equality on it), its row's
    -- changes reaching it through the row's own; anything else (a parameter, a claim, an opaque term), no shape
    headLineage : (Nat -> Nat -> List ColRef) -> Nat -> ViewTerm r -> Lookup (Nat, List ColRef)
    headLineage refs k (ViewSlot i c) = Found (k, refs i c)
    headLineage _ k t@(ViewApp _ _ _ _) = if ofRow t then Found (k, []) else Missing
    headLineage _ _ _ = Missing

mutual
  ||| A definition's shape from node number `from`, under the lets in scope (`lets`, their bound shapes innermost
  ||| first), read under correlation rows whose columns `outer` names.
  export
  shapeFrom : NodeId -> List Shaped -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> Rel {r} renv cenv h -> Lookup Shaped
  shapeFrom from lets outer (Join _ atoms sel p _ _) = regionShape from lets outer (regionView atoms sel p)
  shapeFrom from lets outer (DJoin DSemi left right SemiOut _) = tested Semi from lets outer left right
  shapeFrom from lets outer (DJoin DAnti left right AntiOut _) = tested Anti from lets outer left right
  shapeFrom from lets outer (FacetUnion a b rest _) =
    case (shapeFrom from lets outer a) of
     Missing => Missing
     Found sa => case shapeFrom sa.next lets outer b of
      Missing => Missing
      Found sb => case armsFrom sb.next lets outer rest of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       Missing => Missing
       Found (shapes0, outs0, next) =>
        let shapes = sa.shape :: sb.shape :: shapes0
            outs = map snd sa.outputs :: map snd sb.outputs :: outs0 in
        let u = Union next shapes
            cols = zip [0 .. length outs] (map concat (transposed outs)) in
        Found (MkShaped (Distinct (S next) cols u) cols (S (S next)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  shapeFrom _ _ _ = Missing

  -- An existence test over one relation: its left side's shape, its right side's leaf, the right side's equalities with
  -- the left row (correlation row 0, its columns the left side's lineage) its classes.
  tested : (Nat -> List (List ColRef) -> OpShape -> OpShape -> OpShape) -> NodeId -> (outer : Nat -> Nat -> Lookup (List ColRef))
        -> Rel {r} renv cenv l -> Rel {r} renv (l :: cenv) rh -> Lookup Shaped
  tested mk from outer left (Join _ atoms@(AtomsSnoc AtomsNil _) sel p _ _) =
    case shapeFrom from outer left of
      Found ls =>
        let v = regionView atoms sel p
            leftRow = \row, c => if row == 0 then lookupAssoc c ls.outputs else outer (minus row 1) c in
        case regionShape ls.next leftRow v of
          Found (MkShaped (Join _ classes [leaf] ) _ next) =>
            Found (MkShaped (mk next classes ls.shape leaf) ls.outputs (S next))
          _ => Missing
      Missing => Missing
  tested _ _ _ _ _ = Missing

  armsFrom : NodeId -> (outer : Nat -> Nat -> Lookup (List ColRef)) -> List (Rel {r} renv cenv h)
          -> Lookup (List OpShape, List (List (List ColRef)), NodeId)
  armsFrom from _ [] = Found ([], [], from)
  armsFrom from outer (x :: xs) = case shapeFrom from outer x of
    Found s => case armsFrom s.next outer xs of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
        case regionShape ls.next lets leftRow v of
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| A closed definition's shape and its output lineage, its nodes numbered from 0.
export
definitionShape : Rel {r} [] [] h -> Lookup Shaped
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
definitionShape = shapeFrom 0 (\_, _ => Missing)
=======
definitionShape = shapeFrom 0 [] (\_, _ => Missing)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
definitionShape = shapeFrom 0 [] (\_, _ => Missing)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
definitionShape = shapeFrom 0 [] (\_, _ => Missing)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
