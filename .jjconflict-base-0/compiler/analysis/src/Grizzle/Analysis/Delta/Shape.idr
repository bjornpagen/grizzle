||| The view of a derived relation's definition (or a denial constraint's violation query) the delta calculus reads:
||| the operators that decide linearity, the positions a delta term substitutes, and the column equalities from which
||| every delta statement's seeks are derived; with the renumbering that reads one definition inside another.
module Grizzle.Analysis.Delta.Shape

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types

%default total

------------------------------------------------------------------------------------------------------------------------
-- The operator shape
------------------------------------------------------------------------------------------------------------------------

||| A node of a definition's shape, numbered once per shape, every number distinct.
public export
NodeId : Type
NodeId = Nat

||| A column, by its position in its heading.
public export
Col : Type
Col = Nat

||| A column of a position: a leaf's column or a non-linear node's output column.
public export
record ColRef where
  constructor MkColRef
  node : NodeId
  col : Col

export
Eq ColRef where
  MkColRef n1 c1 == MkColRef n2 c2 = andB (n1 == n2) (c1 == c2)

||| Each output column of a node with its sources in the node's input: one column, or one per arm where the input is
||| a union.
public export
Lineage : Type
Lineage = List (Col, List ColRef)

||| What a leaf reads.
public export
data Source : Type where
  ||| A base relation or a stored derived relation, with its keys (each a functional dependency onto the heading).
  Table : (rel : QualName) -> (keys : NonEmpty (NonEmpty Col)) -> Source
  ||| A constant relation: ground facts, never written.
  Constant : Source

||| Whether a sum's argument adds exactly, so subtracting a deleted row's value undoes adding it: an integer, or a
||| numeric refined to finite values. A float (rounding, Infinity - Infinity = NaN) or an unrefined numeric (NaN,
||| ±Infinity) does not.
public export
data Exactness : Type where
  Exact : Exactness
  Inexact : Exactness

||| An aggregate's carrier (F-IVM's payload): the algebra its delta lives in.
public export
data Carrier : Type where
  CountRows : Carrier
  Sum : Exactness -> Carrier
  ||| Stored as its (sum, count) pair; the mean is a projection of it.
  Mean : Exactness -> Carrier
  ||| min of an input column (its column in each arm, where the input is a union).
  Least : (arg : List ColRef) -> Carrier
  ||| max of an input column (its column in each arm, where the input is a union).
  Greatest : (arg : List ColRef) -> Carrier

||| A definition, as the delta calculus reads it.
|||
||| Linear and multilinear operators (`Leaf`, `Join`, `Union`, `Semi`, `Anti`, `Bind`, `Inline`) form blocks; the
||| non-linear ones (`Distinct`, `Aggregate`, `TopK`, `Recursive`) and a binding's `Use` are positions of the block
||| around them, each with its own rule over its input's delta. Column equalities (`classes`) name positions' columns
||| and an `Inline`'s columns, which its lineage ties to its definition's positions. A `Semi`'s equalities hold on its
||| output rows; an `Anti`'s only between a left row and the right rows it is tested against.
public export
data OpShape : Type where
  ||| A relation read once, the columns it reads (an update of other columns does not change it), and the
  ||| columns a selection fixes to constants.
  Leaf : (nid : NodeId) -> (src : Source) -> (reads : List Col) -> (fixed : List Col) -> OpShape
  ||| Natural join, selection, projection and map over its inputs (a dependent join proved 1..1 or inner is a join),
  ||| with the column equalities of its region.
  Join : (nid : NodeId) -> (classes : List (List ColRef)) -> (inputs : List OpShape) -> OpShape
  ||| Z-set union of its arms. A union whose arms may share a row is followed by a `Distinct`.
  Union : (nid : NodeId) -> (arms : List OpShape) -> OpShape
  ||| A ⋉ B. The right side is unique on the correlation columns, or is itself a `Distinct` of their projection.
  Semi : (nid : NodeId) -> (classes : List (List ColRef)) -> (left : OpShape) -> (right : OpShape) -> OpShape
  ||| A ▷ B, the right side as for `Semi`.
  Anti : (nid : NodeId) -> (classes : List (List ColRef)) -> (left : OpShape) -> (right : OpShape) -> OpShape
  ||| distinct over the named input columns, present only where `UniqueOutput` fails.
  Distinct : (nid : NodeId) -> (cols : Lineage) -> (input : OpShape) -> OpShape
  ||| γ: the group columns (each an input column) and the aggregates.
  Aggregate : (nid : NodeId) -> (group : Lineage) -> (carriers : List Carrier) -> (input : OpShape) ->
              OpShape
  ||| The first rows of each group in an order (each order column in each arm, where the input is a union).
  TopK : (nid : NodeId) -> (group : Lineage) -> (order : List ColRef) -> (input : OpShape) -> OpShape
  ||| μ: the least fixpoint of its body, which reads itself only positively, through `Use nid`.
  Recursive : (nid : NodeId) -> (cols : Lineage) -> (body : OpShape) -> OpShape
  ||| A relation bound once and read at each `Use` of it in the body.
  Bind : (nid : NodeId) -> (bound : OpShape) -> (body : OpShape) -> OpShape
  ||| A read of a binding (or of the enclosing recursion), with its columns.
  Use : (nid : NodeId) -> (binding : NodeId) -> (cols : List Col) -> OpShape
  ||| A computed derived relation read inline: its definition, each output column's source in it, and the columns a
  ||| selection fixes. Linear: its positions join the block around it.
  Inline : (nid : NodeId) -> (outputs : Lineage) -> (fixed : List Col) -> (definition : OpShape) ->
           OpShape

export
shapeId : OpShape -> NodeId
shapeId (Leaf n _ _ _) = n
shapeId (Join n _ _) = n
shapeId (Union n _) = n
shapeId (Semi n _ _ _) = n
shapeId (Anti n _ _ _) = n
shapeId (Distinct n _ _) = n
shapeId (Aggregate n _ _ _) = n
shapeId (TopK n _ _ _) = n
shapeId (Recursive n _ _) = n
shapeId (Bind n _ _) = n
shapeId (Use n _ _) = n
shapeId (Inline n _ _ _) = n

||| The operator at a shape's output, through the bindings that only pass it on. An inlined definition stops it: read
||| under a selection or a projection its rows are not the operator's (a projection of a distinct is not distinct).
export
outputNode : OpShape -> OpShape
outputNode (Bind _ _ body) = outputNode body
outputNode s = s

------------------------------------------------------------------------------------------------------------------------
-- Walking a shape
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| The input of the non-linear position or binding `n` within a shape.
  export
  inputOf : NodeId -> OpShape -> List OpShape
  inputOf _ (Leaf _ _ _ _) = []
  inputOf n (Join _ _ inputs) = inputOfList n inputs
  inputOf n (Union _ arms) = inputOfList n arms
  inputOf n (Semi _ _ l r) = inputOf n l ++ inputOf n r
  inputOf n (Anti _ _ l r) = inputOf n l ++ inputOf n r
  inputOf n (Distinct m _ input) = if m == n then [input] else inputOf n input
  inputOf n (Aggregate m _ _ input) = if m == n then [input] else inputOf n input
  inputOf n (TopK m _ _ input) = if m == n then [input] else inputOf n input
  inputOf n (Recursive m _ body) = if m == n then [body] else inputOf n body
  inputOf n (Bind m bound body) = if m == n then [bound] else inputOf n bound ++ inputOf n body
  inputOf _ (Use _ _ _) = []
  inputOf n (Inline _ _ _ definition) = inputOf n definition

  inputOfList : NodeId -> List OpShape -> List OpShape
  inputOfList _ [] = []
  inputOfList n (s :: ss) = inputOf n s ++ inputOfList n ss

mutual
  ||| The number of nodes of a shape: the fuel every seek analysis over it needs.
  export
  shapeSize : OpShape -> Nat
  shapeSize (Leaf _ _ _ _) = 1
  shapeSize (Join _ _ inputs) = S (shapeSizeList inputs)
  shapeSize (Union _ arms) = S (shapeSizeList arms)
  shapeSize (Semi _ _ l r) = S (shapeSize l + shapeSize r)
  shapeSize (Anti _ _ l r) = S (shapeSize l + shapeSize r)
  shapeSize (Distinct _ _ input) = S (shapeSize input)
  shapeSize (Aggregate _ _ _ input) = S (shapeSize input)
  shapeSize (TopK _ _ _ input) = S (shapeSize input)
  shapeSize (Recursive _ _ body) = S (shapeSize body)
  shapeSize (Bind _ bound body) = S (shapeSize bound + shapeSize body)
  shapeSize (Use _ _ _) = 1
  shapeSize (Inline _ _ _ definition) = S (shapeSize definition)

  shapeSizeList : List OpShape -> Nat
  shapeSizeList [] = 0
  shapeSizeList (s :: ss) = shapeSize s + shapeSizeList ss

mutual
  ||| The node of a shape with an id.
  export
  nodeOf : NodeId -> OpShape -> List OpShape
  nodeOf n s = if shapeId s == n then [s] else below n s

  below : NodeId -> OpShape -> List OpShape
  below _ (Leaf _ _ _ _) = []
  below n (Join _ _ inputs) = nodeOfList n inputs
  below n (Union _ arms) = nodeOfList n arms
  below n (Semi _ _ l r) = nodeOf n l ++ nodeOf n r
  below n (Anti _ _ l r) = nodeOf n l ++ nodeOf n r
  below n (Distinct _ _ input) = nodeOf n input
  below n (Aggregate _ _ _ input) = nodeOf n input
  below n (TopK _ _ _ input) = nodeOf n input
  below n (Recursive _ _ body) = nodeOf n body
  below n (Bind _ bound body) = nodeOf n bound ++ nodeOf n body
  below _ (Use _ _ _) = []
  below n (Inline _ _ _ definition) = nodeOf n definition

  nodeOfList : NodeId -> List OpShape -> List OpShape
  nodeOfList _ [] = []
  nodeOfList n (s :: ss) = nodeOf n s ++ nodeOfList n ss

------------------------------------------------------------------------------------------------------------------------
-- Renumbering, for reading one shape inside another
------------------------------------------------------------------------------------------------------------------------

mutual
  ||| The largest node id of a shape.
  maxNode : OpShape -> NodeId
  maxNode (Leaf n _ _ _) = n
  maxNode (Join n _ inputs) = max n (maxNodeList inputs)
  maxNode (Union n arms) = max n (maxNodeList arms)
  maxNode (Semi n _ l r) = max n (max (maxNode l) (maxNode r))
  maxNode (Anti n _ l r) = max n (max (maxNode l) (maxNode r))
  maxNode (Distinct n _ input) = max n (maxNode input)
  maxNode (Aggregate n _ _ input) = max n (maxNode input)
  maxNode (TopK n _ _ input) = max n (maxNode input)
  maxNode (Recursive n _ body) = max n (maxNode body)
  maxNode (Bind n bound body) = max n (max (maxNode bound) (maxNode body))
  maxNode (Use n _ _) = n
  maxNode (Inline n _ _ definition) = max n (maxNode definition)

  maxNodeList : List OpShape -> NodeId
  maxNodeList [] = 0
  maxNodeList (s :: ss) = max (maxNode s) (maxNodeList ss)

shiftRef : Nat -> ColRef -> ColRef
shiftRef k (MkColRef n c) = MkColRef (k + n) c

shiftCols : Nat -> Lineage -> Lineage
shiftCols k = map (\c => (fst c, map (shiftRef k) (snd c)))

shiftCarrier : Nat -> Carrier -> Carrier
shiftCarrier k (Least arg) = Least (map (shiftRef k) arg)
shiftCarrier k (Greatest arg) = Greatest (map (shiftRef k) arg)
shiftCarrier _ c = c

shiftClasses : Nat -> List (List ColRef) -> List (List ColRef)
shiftClasses k = map (map (shiftRef k))

mutual
  ||| A shape with every node id moved up by `k`, so it can be read inside a shape whose ids are all below `k`.
  export
  shiftShape : Nat -> OpShape -> OpShape
  shiftShape k (Leaf n src reads fixed) = Leaf (k + n) src reads fixed
  shiftShape k (Join n cls inputs) = Join (k + n) (shiftClasses k cls) (shiftList k inputs)
  shiftShape k (Union n arms) = Union (k + n) (shiftList k arms)
  shiftShape k (Semi n cls l r) = Semi (k + n) (shiftClasses k cls) (shiftShape k l) (shiftShape k r)
  shiftShape k (Anti n cls l r) = Anti (k + n) (shiftClasses k cls) (shiftShape k l) (shiftShape k r)
  shiftShape k (Distinct n cols input) = Distinct (k + n) (shiftCols k cols) (shiftShape k input)
  shiftShape k (Aggregate n group carriers input) =
    Aggregate (k + n) (shiftCols k group) (map (shiftCarrier k) carriers) (shiftShape k input)
  shiftShape k (TopK n group order input) =
    TopK (k + n) (shiftCols k group) (map (shiftRef k) order) (shiftShape k input)
  shiftShape k (Recursive n cols body) = Recursive (k + n) (shiftCols k cols) (shiftShape k body)
  shiftShape k (Bind n bound body) = Bind (k + n) (shiftShape k bound) (shiftShape k body)
  shiftShape k (Use n binding cols) = Use (k + n) (k + binding) cols
  shiftShape k (Inline n outputs fixed definition) =
    Inline (k + n) (shiftCols k outputs) fixed (shiftShape k definition)

  shiftList : Nat -> List OpShape -> List OpShape
  shiftList _ [] = []
  shiftList k (s :: ss) = shiftShape k s :: shiftList k ss

mutual
  ||| A shape with the leaf `at` reading another table: the leaf keeps its id, its read and fixed columns and so every
  ||| equality naming it (an elided relation read as the relation it equals).
  export
  retarget : NodeId -> Source -> OpShape -> OpShape
  retarget at src s@(Leaf n _ reads fixed) = if n == at then Leaf n src reads fixed else s
  retarget at src (Join n cls inputs) = Join n cls (retargetList at src inputs)
  retarget at src (Union n arms) = Union n (retargetList at src arms)
  retarget at src (Semi n cls l r) = Semi n cls (retarget at src l) (retarget at src r)
  retarget at src (Anti n cls l r) = Anti n cls (retarget at src l) (retarget at src r)
  retarget at src (Distinct n cols input) = Distinct n cols (retarget at src input)
  retarget at src (Aggregate n group carriers input) = Aggregate n group carriers (retarget at src input)
  retarget at src (TopK n group order input) = TopK n group order (retarget at src input)
  retarget at src (Recursive n cols body) = Recursive n cols (retarget at src body)
  retarget at src (Bind n bound body) = Bind n (retarget at src bound) (retarget at src body)
  retarget _ _ s@(Use _ _ _) = s
  retarget at src (Inline n outputs fixed definition) = Inline n outputs fixed (retarget at src definition)

  retargetList : NodeId -> Source -> List OpShape -> List OpShape
  retargetList _ _ [] = []
  retargetList at src (x :: xs) = retarget at src x :: retargetList at src xs

||| Read a computed derived relation inline, for the leaf `at` of a shape: `inlineAt host at outputs definition`
||| replaces every leaf numbered `at` by the definition, its ids moved above the host's, its output columns mapped
||| through `outputs` (each a column of the definition's own numbering). The leaf keeps its number, so the host's
||| equalities over it still hold.
export
inlineAt : OpShape -> NodeId -> Lineage -> OpShape -> OpShape
inlineAt host at outputs definition =
  let k = S (maxNode host)
      moved = shiftShape k definition
      outs = shiftCols k outputs
  in replace k outs moved host
  where
    mutual
      replace : Nat -> Lineage -> OpShape -> OpShape -> OpShape
      replace _ outs moved s@(Leaf n _ _ fixed) = if n == at then Inline n outs fixed moved else s
      replace k outs moved (Join n cls inputs) = Join n cls (replaceList k outs moved inputs)
      replace k outs moved (Union n arms) = Union n (replaceList k outs moved arms)
      replace k outs moved (Semi n cls l r) = Semi n cls (replace k outs moved l) (replace k outs moved r)
      replace k outs moved (Anti n cls l r) = Anti n cls (replace k outs moved l) (replace k outs moved r)
      replace k outs moved (Distinct n cols input) = Distinct n cols (replace k outs moved input)
      replace k outs moved (Aggregate n group carriers input) = Aggregate n group carriers (replace k outs moved input)
      replace k outs moved (TopK n group order input) = TopK n group order (replace k outs moved input)
      replace k outs moved (Recursive n cols body) = Recursive n cols (replace k outs moved body)
      replace k outs moved (Bind n bound body) = Bind n (replace k outs moved bound) (replace k outs moved body)
      replace _ _ _ s@(Use _ _ _) = s
      replace k outs moved (Inline n o fixed definition) = Inline n o fixed (replace k outs moved definition)

      replaceList : Nat -> Lineage -> OpShape -> List OpShape -> List OpShape
      replaceList _ _ _ [] = []
      replaceList k outs moved (s :: ss) = replace k outs moved s :: replaceList k outs moved ss

||| A leaf reading a table: its id, the relation and the columns it reads.
public export
record TableLeaf where
  constructor MkTableLeaf
  nid : NodeId
  rel : QualName
  reads : List Col

mutual
  ||| The leaves of a shape that read a table: what a definition reads.
  export
  tableLeaves : OpShape -> List TableLeaf
  tableLeaves (Leaf n (Table rel _) reads _) = [MkTableLeaf n rel reads]
  tableLeaves (Leaf _ Constant _ _) = []
  tableLeaves (Join _ _ inputs) = tableLeavesList inputs
  tableLeaves (Union _ arms) = tableLeavesList arms
  tableLeaves (Semi _ _ l r) = tableLeaves l ++ tableLeaves r
  tableLeaves (Anti _ _ l r) = tableLeaves l ++ tableLeaves r
  tableLeaves (Distinct _ _ input) = tableLeaves input
  tableLeaves (Aggregate _ _ _ input) = tableLeaves input
  tableLeaves (TopK _ _ _ input) = tableLeaves input
  tableLeaves (Recursive _ _ body) = tableLeaves body
  tableLeaves (Bind _ bound body) = tableLeaves bound ++ tableLeaves body
  tableLeaves (Use _ _ _) = []
  tableLeaves (Inline _ _ _ definition) = tableLeaves definition

  tableLeavesList : List OpShape -> List TableLeaf
  tableLeavesList [] = []
  tableLeavesList (s :: ss) = tableLeaves s ++ tableLeavesList ss


