||| The seeks every statement of a delta makes, derived from its terms and the column equalities of its blocks, so a
||| stored relation is chosen only where no statement of its maintenance scans.
module Grizzle.Analysis.Delta.Seeks

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Delta.Block

%default total

------------------------------------------------------------------------------------------------------------------------
-- The seeks every delta statement makes
------------------------------------------------------------------------------------------------------------------------

||| How many rows one delta row reaches through a seek.
public export
data FanOut : Type where
  ||| The bound columns hold a key: at most one row.
  AtMostOne : FanOut
  ||| As many as the bound columns' degree (`DegBound`).
  ByDegree : FanOut

||| A seek a delta statement makes: the relation, its bound columns and, for an ordered seek, the order after them.
public export
record SeekNeed where
  constructor MkSeekNeed
  rel : QualName
  bound : List Col
  ordered : List Col
  ||| The columns the statement reads from each row the seek finds.
  returns : List Col
  fanOut : FanOut

||| A position no equality from a term's delta rows reaches: its statement would scan it.
public export
record Unreached where
  constructor MkUnreached
  owner : BlockOwner
  at : NodeId
  position : NodeId

||| The seeks of every statement of a delta, or the positions some statement would scan.
public export
data DeltaSeeks : Type where
  Seeked : List SeekNeed -> DeltaSeeks
  Scans : NonEmpty Unreached -> DeltaSeeks

holdsKey : List Col -> NonEmpty Col -> Bool
holdsKey bound k = all (\c => elem c bound) (neToList k)

fanOutOf : NonEmpty (NonEmpty Col) -> List Col -> FanOut
fanOutOf keys bound = if any (holdsKey bound) (neToList keys) then AtMostOne else ByDegree

||| The order columns that belong to a position.
orderAt : List ColRef -> NodeId -> List Col
orderAt order n = map (.col) (filter (\r => r.node == n) order)

||| What seeking from some bound columns needs: the seeks, and the positions no equality reached.
record Reach where
  constructor MkReach
  needs : List SeekNeed
  unreached : List NodeId

noReach : Reach
noReach = MkReach [] []

plusReach : Reach -> Reach -> Reach
plusReach a b = MkReach (a.needs ++ b.needs) (a.unreached ++ b.unreached)

concatReach : List Reach -> Reach
concatReach [] = noReach
concatReach (r :: rs) = plusReach r (concatReach rs)

||| The next pending position to seek: one with a bound column, or one the order reads (an ordered seek from its
||| first row), with its bound columns and the others pending.
data Picked : Type where
  PickedPos : Pos -> List Col -> List Pos -> Picked
  NonePicked : Picked

pick : Classes -> List ColRef -> List ColRef -> List Pos -> Picked
pick _ _ _ [] = NonePicked
pick cls bound order (p :: ps) =
  case (boundCols (classesAt cls (posId p)) bound (posId p) (posCols p), orderAt order (posId p)) of
    ([], []) => case pick cls bound order ps of
                  PickedPos q cs rest => PickedPos q cs (p :: rest)
                  NonePicked => NonePicked
    (cs, _) => PickedPos p cs ps

||| The input columns a non-linear position's bound output columns come from.
mappedCols : Lineage -> List Col -> List ColRef
mappedCols [] _ = []
mappedCols ((name, refs) :: cs) bound = if elem name bound then refs ++ mappedCols cs bound else mappedCols cs bound

mutual
  ||| Seek a position at the given columns, in the given order: a leaf's seek, or its input's seeks from the columns
  ||| the bound ones come from. `fuel` is the shape's size: every nested input is a strictly smaller part of it, and
  ||| fuel running out reports the position unreached, never reached.
  seekPos : Nat -> List ColRef -> Pos -> List Col -> Reach
  seekPos _ _ (PLeaf _ Constant _) _ = noReach
  seekPos _ order (PLeaf n (Table rel keys) reads) bound =
    MkReach [MkSeekNeed rel bound (orderAt order n) reads (fanOutOf keys bound)] []
  seekPos fuel order (PInner _ cols input) bound = seekInput fuel order input (mappedCols cols bound)
  seekPos _ _ (PUse n _ _) _ = MkReach [] [n]

  ||| Seek a block from columns bound on it, every choice of its unions' arms.
  seekInput : Nat -> List ColRef -> OpShape -> List ColRef -> Reach
  seekInput Z _ shape _ = MkReach [] [shapeId shape]
  seekInput (S fuel) order shape bound = seekBlocks fuel order bound (blocksUnder [] shape)

  seekBlocks : Nat -> List ColRef -> List ColRef -> List Block -> Reach
  seekBlocks _ _ _ [] = noReach
  seekBlocks fuel order bound (blk :: blks) = plusReach (one blk) (seekBlocks fuel order bound blks)
    where
      -- An order is read from the first rows of one relation's index only: it starts from bound columns or reads a
      -- block of that one relation alone, and an order no position holds is not met at all (a sort of the rows).
      orderHeld : Bool
      orderHeld = case order of
        [] => True
        _ => any (\p => not (isNil (orderAt order (posId p)))) blk.positions

      orderOnly : Bool
      orderOnly = case (bound ++ blk.fixed, blk.positions) of
        ([], [_]) => False
        ([], _ :: _ :: _) => not (isNil order)
        _ => False

      one : Block -> Reach
      one b =
        if andB orderHeld (not orderOnly)
          then spread fuel order (classesOf b) (bound ++ b.fixed) b.positions (length b.positions)
          else MkReach [] (map posId b.positions)

  ||| Reach every pending position from the bound columns, one at a time, each at most once.
  spread : Nat -> List ColRef -> Classes -> List ColRef -> List Pos -> Nat -> Reach
  spread _ _ _ _ [] _ = noReach
  spread _ _ _ _ pending Z = MkReach [] (map posId pending)
  spread fuel order cls bound pending (S budget) =
    case pick cls bound order pending of
      NonePicked => MkReach [] (map posId pending)
      PickedPos p cols rest =>
        plusReach (seekPos fuel order p cols) (spread fuel order cls (bound ++ reachedCols p) rest budget)

||| The seeks of one term, for each choice of the arms it leaves open: from its delta position's rows, every other
||| position of the block.
termSeeks : Nat -> OpShape -> DeltaTerm -> Reach
termSeeks fuel shape t = concatReach (map fromDelta (blocksUnder t.edits shape))
  where
    fromDelta : Block -> Reach
    fromDelta blk =
      let here = filter (\p => posId p == t.at) blk.positions
          others = filter (\p => not (posId p == t.at)) blk.positions
      in spread fuel [] (classesOf blk) (blk.fixed ++ concatMap reachedCols here) others (length others)

isForward : CarrierRule -> Bool
isForward ReseekExtremum = False
isForward _ = True

||| The ordered seeks a carrier makes when its extremum leaves: the group bound, ordered by the aggregated column.
extremumSeeks : Nat -> OpShape -> List ColRef -> List (Carrier, CarrierRule) -> Reach
extremumSeeks _ _ _ [] = noReach
extremumSeeks fuel input group ((Least arg, ReseekExtremum) :: cs) =
  plusReach (seekInput fuel arg input group) (extremumSeeks fuel input group cs)
extremumSeeks fuel input group ((Greatest arg, ReseekExtremum) :: cs) =
  plusReach (seekInput fuel arg input group) (extremumSeeks fuel input group cs)
extremumSeeks fuel input group (_ :: cs) = extremumSeeks fuel input group cs

||| The seeks a non-linear rule makes on its own input, beyond its input block's terms. A distinct probing reads its
||| input at each changed row; an aggregate at a stored output reads its stored row by its key (the stored relation's
||| own key), an aggregate anywhere else its input at each affected group, and an extremum that leaves its group's
||| next by an ordered seek; a top-k recomputes each affected group by an ordered seek. A rule whose node the shape
||| does not hold reports it unreached.
ruleSeeks : Nat -> RootForm -> OpShape -> NodeRule -> Reach
ruleSeeks fuel _ shape (DistinctBy n ByProbe) = case nodeOf n shape of
  [Distinct _ cols input] => seekInput fuel [] input (concatMap snd cols)
  _ => MkReach [] [n]
ruleSeeks _ _ _ (DistinctBy _ ByMultiplicity) = noReach
ruleSeeks fuel root shape (AggregateBy n _ rules) = case nodeOf n shape of
  [Aggregate _ group carriers input] =>
    let groupCols = concatMap snd group
        extrema = extremumSeeks fuel input groupCols (zip carriers rules)
    in case (root, shapeId (outputNode shape) == n) of
         (StoredAs _, True) => extrema
         _ => plusReach (seekInput fuel [] input groupCols) extrema
  _ => MkReach [] [n]
ruleSeeks fuel _ shape (RecomputeGroups n) = case nodeOf n shape of
  [TopK _ group order input] => seekInput fuel order input (concatMap snd group)
  _ => MkReach [] [n]
ruleSeeks _ _ _ (SemiNaive _) = noReach
ruleSeeks _ _ _ (SharedDelta _ _) = noReach

termsReach : Nat -> OpShape -> BlockOwner -> List DeltaTerm -> (List SeekNeed, List Unreached)
termsReach _ _ _ [] = ([], [])
termsReach fuel input owner (t :: ts) =
  let r = termSeeks fuel input t
      (needs, scans) = termsReach fuel input owner ts
  in (r.needs ++ needs, map (MkUnreached owner t.at) r.unreached ++ scans)

blockReach : Nat -> OpShape -> DeltaBlock -> (List SeekNeed, List Unreached)
blockReach fuel shape (MkDeltaBlock RootBlock terms) = termsReach fuel shape RootBlock (neToList terms)
blockReach fuel shape (MkDeltaBlock (InputOf n) terms) = case inputOf n shape of
  [input] => termsReach fuel input (InputOf n) (neToList terms)
  _ => ([], [MkUnreached (InputOf n) n n])

blocksReach : Nat -> OpShape -> List DeltaBlock -> (List SeekNeed, List Unreached)
blocksReach _ _ [] = ([], [])
blocksReach fuel shape (b :: bs) =
  let (n1, u1) = blockReach fuel shape b
      (n2, u2) = blocksReach fuel shape bs
  in (n1 ++ n2, u1 ++ u2)

||| Every seek every statement of a delta makes: each block's terms from their delta rows, and each non-linear rule's
||| own reads. A position no statement reaches by an equality is a scan: reported, never planned.
export
deltaSeeks : RootForm -> OpShape -> Delta -> DeltaSeeks
deltaSeeks root shape d =
  let fuel = shapeSize shape
      (needs, scans) = blocksReach fuel shape (MkDeltaBlock RootBlock d.root :: d.blocks)
      ruleReach = map (ruleSeeks fuel root shape) d.rules
      ruleScans = concatMap (\r => map (MkUnreached RootBlock (shapeId shape)) r.unreached) ruleReach
  in case scans ++ ruleScans of
       (u :: us) => Scans (MkNonEmpty u us)
       [] => Seeked (needs ++ concatMap (.needs) ruleReach)
