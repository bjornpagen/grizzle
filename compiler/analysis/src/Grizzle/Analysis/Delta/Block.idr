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

||| A block's positions and equalities as one term reads it, every union it spans reduced to one arm. An antijoin's
||| equalities hold only between a left row and the right rows it is tested against, never on the rows it keeps: they
||| are `probes`, binding only the positions of its right side (`probeTargets`).
public export
record Block where
  constructor MkBlock
  positions : List Pos
  classes : List (List ColRef)
  probes : List (List ColRef)
  probeTargets : List NodeId
  fixed : List ColRef

emptyBlock : Block
emptyBlock = MkBlock [] [] [] [] []

plusBlock : Block -> Block -> Block
plusBlock a b =
  MkBlock (a.positions ++ b.positions) (a.classes ++ b.classes) (a.probes ++ b.probes)
          (a.probeTargets ++ b.probeTargets) (a.fixed ++ b.fixed)

withClasses : List (List ColRef) -> Block -> Block
withClasses cls b = { classes $= (cls ++) } b

||| An antijoin tested against its right side: its equalities bind only the right side's positions.
probing : List (List ColRef) -> Block -> Block -> Block
probing cls left right =
  let r = { probeTargets $= (map posId right.positions ++) } right in
  { probes $= (cls ++) } (plusBlock left r)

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
  blockOf _ (Leaf n src reads fixed) = MkBlock [PLeaf n src reads] [] [] [] (map (MkColRef n) fixed)
  blockOf edits (Join _ cls inputs) = withClasses cls (blockOfList edits inputs)
  blockOf edits (Union n arms) = blockOfArms edits n 0 arms
  blockOf edits (Semi _ cls l r) = withClasses cls (plusBlock (blockOf edits l) (blockOf edits r))
  blockOf edits (Anti n cls l r) =
    -- Read as a semijoin (its right side changed) its equalities hold on its rows; otherwise they only probe.
    if asSemiIn edits n then withClasses cls (plusBlock (blockOf edits l) (blockOf edits r))
    else probing cls (blockOf edits l) (blockOf edits r)
  blockOf _ (Distinct n cols input) = MkBlock [PInner n cols input] [] [] [] []
  blockOf _ (Aggregate n group _ input) = MkBlock [PInner n group input] [] [] [] []
  blockOf _ (TopK n group _ input) = MkBlock [PInner n group input] [] [] [] []
  blockOf _ (Recursive n cols body) = MkBlock [PInner n cols body] [] [] [] []
  blockOf edits (Bind _ _ body) = blockOf edits body
  blockOf _ (Use n binding cols) = MkBlock [PUse n binding cols] [] [] [] []
  blockOf edits (Inline n outputs fixed definition) =
    let b = blockOf edits definition in
    { classes $= (map (\o => MkColRef n (fst o) :: snd o) outputs ++)
    , fixed $= (map (MkColRef n) fixed ++) } b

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
blocksUnder edits shape = map (\c => blockOf (edits ++ c) shape) (orOne (armChoices edits shape))
  where
    -- An empty union (or arms the edits rule out) still reads as one block: never as no block, which would be no read.
    orOne : List (List Edit) -> List (List Edit)
    orOne [] = [[]]
    orOne cs = cs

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


||| A block's equalities, closed: those that hold on its rows, and those plus the antijoin probes, for the probes'
||| targets.
public export
record Classes where
  constructor MkClasses
  general : List (List ColRef)
  probing : List (List ColRef)
  targets : List NodeId

export
classesOf : Block -> Classes
classesOf b = MkClasses (mergeClasses b.classes) (mergeClasses (b.probes ++ b.classes)) b.probeTargets

||| The equalities that may bind a position's columns.
export
classesAt : Classes -> NodeId -> List (List ColRef)
classesAt c n = if elem n c.targets then c.probing else c.general
