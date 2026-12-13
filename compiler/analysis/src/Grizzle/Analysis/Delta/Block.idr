||| A block of a delta: the positions one term reads and the equalities among their columns, each union it spans
||| reduced to one arm (a union's arms are alternatives: one arm's equalities and fixed columns never hold in another).
module Grizzle.Analysis.Delta.Block

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta

%default total

||| A position of a block as the seek analysis reads it.
public export
data Pos : Type where
  PLeaf : NodeId -> Source -> List Col -> Pos
  ||| A non-linear position: seeking it at columns seeks its input at the columns they come from.
  PInner : NodeId -> Lineage -> OpShape -> Pos
  ||| A binding's use. Read at its delta it is the binding's delta rows; read at a state, no column of it leads a seek
  ||| into the binding, so reaching it is a scan of the binding (reported as unreached).
  PUse : NodeId -> (binding : NodeId) -> List Col -> Pos

export
posId : Pos -> NodeId
posId (PLeaf n _ _) = n
posId (PInner n _ _) = n
posId (PUse n _ _) = n

export
posCols : Pos -> List Col
posCols (PLeaf _ _ reads) = reads
posCols (PInner _ cols _) = map fst cols
posCols (PUse _ _ cols) = cols

||| One antijoin's test: its equalities, which hold only between a left row and the right rows it is tested against
||| (never on the rows it keeps), and the positions of its right side, the only ones they bind.
public export
record AntijoinTest where
  constructor MkAntijoinTest
  equalities : List (List ColRef)
  targets : List NodeId

||| A block's positions and equalities as one term reads it, every union it spans reduced to one arm: the equalities
||| that hold on its rows, each antijoin's own probe test, the columns fixed by selections, and the inlined
||| definitions it spans.
public export
record Block where
  constructor MkBlock
  positions : List Pos
  classes : List (List ColRef)
  tests : List AntijoinTest
  fixed : List ColRef
  inlines : List NodeId

emptyBlock : Block
emptyBlock = MkBlock [] [] [] [] []

plusBlock : Block -> Block -> Block
plusBlock a b =
  MkBlock (a.positions ++ b.positions) (a.classes ++ b.classes) (a.tests ++ b.tests) (a.fixed ++ b.fixed)
          (a.inlines ++ b.inlines)

withClasses : List (List ColRef) -> Block -> Block
withClasses cls b = { classes $= (cls ++) } b

positionsOnly : List Pos -> Block
positionsOnly ps = MkBlock ps [] [] [] []

||| An antijoin tested against its right side: its equalities bind only that side's positions.
probing : List (List ColRef) -> Block -> Block -> Block
probing cls left right =
  { tests $= (MkAntijoinTest cls (map posId right.positions) ::) } (plusBlock left right)

asSemiIn : List Edit -> NodeId -> Bool
asSemiIn [] _ = False
asSemiIn (AntiAsSemi a :: es) n = if a == n then True else asSemiIn es n
asSemiIn (_ :: es) n = asSemiIn es n

||| The arm a union keeps under some edits, or every arm where the edits choose none.
export
chosenArm : List Edit -> NodeId -> Lookup Nat
chosenArm [] _ = Missing
chosenArm (KeepArm u a :: es) n = if u == n then Found a else chosenArm es n
chosenArm (_ :: es) n = chosenArm es n

export
keptArm : List Edit -> NodeId -> Nat -> Bool
keptArm edits n i = case chosenArm edits n of
  Found a => a == i
  Missing => True

mutual
  ||| Every way to take one arm of each union a block spans that the edits leave open (a union's arms are alternatives:
  ||| equalities and fixed columns of one arm never hold in another).
  export
  armChoices : List Edit -> OpShape -> List (List Edit)
  armChoices edits (Join _ _ inputs) = choicesOfAll edits inputs
  armChoices edits (Union n arms) = armsChoices edits n 0 arms
  armChoices edits (Semi _ _ l r) = crossChoices (armChoices edits l) (armChoices edits r)
  armChoices edits (Anti _ _ l r) = crossChoices (armChoices edits l) (armChoices edits r)
  armChoices edits (Bind _ _ body) = armChoices edits body
  armChoices edits (Inline _ _ _ definition) = armChoices edits definition
  armChoices _ _ = [[]]

  choicesOfAll : List Edit -> List OpShape -> List (List Edit)
  choicesOfAll _ [] = [[]]
  choicesOfAll edits (s :: ss) = crossChoices (armChoices edits s) (choicesOfAll edits ss)

  armsChoices : List Edit -> NodeId -> Nat -> List OpShape -> List (List Edit)
  armsChoices _ _ _ [] = []
  armsChoices edits n i (a :: as) =
    let here = if keptArm edits n i then map (KeepArm n i ::) (armChoices edits a) else [] in
    here ++ armsChoices edits n (S i) as

  crossChoices : List (List Edit) -> List (List Edit) -> List (List Edit)
  crossChoices [] _ = []
  crossChoices (x :: xs) ys = map (x ++) ys ++ crossChoices xs ys

mutual
  export
  blockOf : List Edit -> OpShape -> Block
  blockOf _ (Leaf n src reads fixed) = MkBlock [PLeaf n src reads] [] [] (map (MkColRef n) fixed) []
  blockOf edits (Join _ cls inputs) = withClasses cls (blockOfList edits inputs)
  blockOf edits (Union n arms) = blockOfArms edits n 0 arms
  blockOf edits (Semi _ cls l r) = withClasses cls (plusBlock (blockOf edits l) (blockOf edits r))
  blockOf edits (Anti n cls l r) =
    -- Read as a semijoin (its right side changed) its equalities hold on its rows; otherwise they only probe.
    if asSemiIn edits n then withClasses cls (plusBlock (blockOf edits l) (blockOf edits r))
    else probing cls (blockOf edits l) (blockOf edits r)
  blockOf _ (Distinct n cols input) = positionsOnly [PInner n cols input]
  blockOf _ (Aggregate n group _ input) = positionsOnly [PInner n group input]
  blockOf _ (TopK n group _ input) = positionsOnly [PInner n group input]
  blockOf _ (Recursive n cols body) = positionsOnly [PInner n cols body]
  blockOf edits (Bind _ _ body) = blockOf edits body
  blockOf _ (Use n binding cols) = positionsOnly [PUse n binding cols]
  blockOf edits (Inline n outputs fixed definition) =
    -- Its lineage ties each output column to the columns of the arms this block reads only: a dropped arm's columns
    -- name nothing here, and kept they would equate columns of the arm read.
    let b = blockOf edits definition
        active = map posId b.positions ++ b.inlines
        lineage = map (\o => MkColRef n (fst o) :: filter (\r => elem r.node active) (snd o)) outputs
    in { classes $= (lineage ++), fixed $= (map (MkColRef n) fixed ++), inlines $= (n ::) } b

  blockOfList : List Edit -> List OpShape -> Block
  blockOfList _ [] = emptyBlock
  blockOfList edits (s :: ss) = plusBlock (blockOf edits s) (blockOfList edits ss)

  blockOfArms : List Edit -> NodeId -> Nat -> List OpShape -> Block
  blockOfArms _ _ _ [] = emptyBlock
  blockOfArms edits n i (a :: as) =
    let rest = blockOfArms edits n (S i) as in
    if keptArm edits n i then plusBlock (blockOf edits a) rest else rest

||| The blocks of a shape under some edits, one per choice of the arms they leave open.
export
blocksUnder : List Edit -> OpShape -> List Block
blocksUnder edits shape = map (\c => blockOf (edits ++ c) shape) (armChoices edits shape)

||| Whether two column lists meet.
export
anyIn : List ColRef -> List ColRef -> Bool
anyIn [] _ = False
anyIn (r :: rs) bound = if elem r bound then True else anyIn rs bound

||| Add a class to disjoint classes, merging every class it meets: equalities are transitive across the regions and
||| inlined definitions a block spans.
export
insertClass : List ColRef -> List (List ColRef) -> List (List ColRef)
insertClass k [] = [k]
insertClass k (c :: cs) =
  if anyIn k c then insertClass (k ++ c) cs else c :: insertClass k cs

export
mergeClasses : List (List ColRef) -> List (List ColRef)
mergeClasses [] = []
mergeClasses (k :: ks) = insertClass k (mergeClasses ks)

||| The class holding a column, or the column alone.
export
classHolding : List (List ColRef) -> ColRef -> List ColRef
classHolding [] c = [c]
classHolding (k :: ks) c = if elem c k then k else classHolding ks c

||| Every column of a reached position is bound (its rows were read).
export
reachedCols : Pos -> List ColRef
reachedCols p = map (MkColRef (posId p)) (posCols p)

||| A position's columns bound by what is bound: a column is bound when its class holds a bound column.
export
boundCols : List (List ColRef) -> List ColRef -> NodeId -> List Col -> List Col
boundCols _ _ _ [] = []
boundCols cls bound n (c :: cs) =
  let rest = boundCols cls bound n cs in
  if anyIn (classHolding cls (MkColRef n c)) bound then c :: rest else rest


||| A block's equalities, closed: those that hold on its rows, and, for a position on an antijoin's right side, those
||| plus that antijoin's own probe equalities (and any enclosing antijoin's whose right side it is also on).
public export
record Classes where
  constructor MkClasses
  raw : List (List ColRef)
  general : List (List ColRef)
  tests : List AntijoinTest

export
classesOf : Block -> Classes
classesOf b = MkClasses b.classes (mergeClasses b.classes) b.tests

||| The equalities that may bind a position's columns.
export
classesAt : Classes -> NodeId -> List (List ColRef)
classesAt c n = case concatMap (.equalities) (filter (\t => elem n t.targets) c.tests) of
  [] => c.general
  probes => mergeClasses (probes ++ c.raw)
