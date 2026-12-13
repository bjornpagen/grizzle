||| Join enumeration: the fence partitioner, which splits a region past eight relations into fenced sub-problems
||| (PostgreSQL's join_collapse_limit and from_collapse_limit are 8, so no join problem the server sees is larger and
||| GEQO, at 12, never runs), and DPhyp (Moerkotte and Neumann, SIGMOD 2008) over each region's hypergraph, extended
||| with interesting orders, parameterized index probes and the eligibility sets of semijoins and antijoins.
|||
||| DPhyp enumerates each connected-subgraph / connected-complement pair once; the pairs are then combined in order of
||| their union's size, so every subset's plans are complete before a larger subset reads them, whatever order the
||| enumeration produced them in.
module Grizzle.Plan.Enumerate

import Data.Bits
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node

%default total

||| The width of a join problem PostgreSQL plans exhaustively: join_collapse_limit and from_collapse_limit (both 8 by
||| default, read and never set at the session handshake).
public export
joinProblemCap : Nat
joinProblemCap = 8

-- ---------------------------------------------------------------------------------------------------------------
-- Sets.

||| Every subset of the given members, each before its supersets.
export
subsetsOf : List Nat -> List RelSet
subsetsOf [] = [noRels]
subsetsOf (x :: xs) =
  let rest = subsetsOf xs
   in rest ++ map (union (single x)) rest

export
nonEmptySubsets : List Nat -> List RelSet
nonEmptySubsets ms = filter (\t => not (isNone t)) (subsetsOf ms)

||| {w | w <= v}.
upTo : Nat -> RelSet
upTo v = fromMembers (natsBelow (S v))

||| A hyperedge stands between `a` and `b` when one of its sides lies in each.
export
crosses : Edge -> RelSet -> RelSet -> Bool
crosses e a b =
  orB (andB (subsetOf e.left a) (subsetOf e.right b))
      (andB (subsetOf e.left b) (subsetOf e.right a))

export
connectedTo : List Edge -> RelSet -> RelSet -> Bool
connectedTo es a b = any (\e => crosses e a b) es

||| Edges with both sides present: a side-less edge connects nothing.
properEdges : List Edge -> List Edge
properEdges = filter (\e => andB (not (isNone e.left)) (not (isNone e.right)))

||| A map's value at a key, or `d` where the key is absent.
findOr : v -> Integer -> TotalMap Integer v -> v
findOr d k m = lookupOr d (lookupMap k m)

-- ---------------------------------------------------------------------------------------------------------------
-- The hypergraph and its connected subsets.

record Hypergraph where
  constructor MkHypergraph
  width : Nat
  edges : List Edge
  connected : TotalMap Integer Bool

isConnected : Hypergraph -> RelSet -> Bool
isConnected g s = findOr False s.mask g.connected

||| The connected subsets of 0 .. n - 1, decided for every subset, each after its subsets: a single relation is
||| connected, and a larger set is when it splits into two connected sets a hyperedge stands between.
connectedTable : Nat -> List Edge -> TotalMap Integer Bool
connectedTable n es = foldl decide emptyMap (subsetsOf (natsBelow n))
  where
    known : TotalMap Integer Bool -> RelSet -> Bool
    known m s = findOr False s.mask m

    splits : TotalMap Integer Bool -> RelSet -> Bool
    splits m s =
      any (\t => let u = without s t
                  in andB (not (isNone t)) (andB (not (isNone u))
                       (andB (known m t) (andB (known m u) (connectedTo es t u)))))
          (subsetsOf (membersBelow n s))

    decide : TotalMap Integer Bool -> RelSet -> TotalMap Integer Bool
    decide m s = case setSize s of
      Z => insertMap s.mask False m
      S Z => insertMap s.mask True m
      _ => insertMap s.mask (splits m s) m

mkHypergraph : JoinRegion -> Hypergraph
mkHypergraph r =
  let es = properEdges r.edges
   in MkHypergraph (regionWidth r) es (connectedTable (regionWidth r) es)

||| DPhyp's neighbourhood of `s` excluding `x`: for each hyperedge with one side in `s` and the other clear of
||| `s` and `x`, that side's least relation, which stands for the side.
neighbours : Hypergraph -> RelSet -> RelSet -> RelSet
neighbours g s x = foldl (\acc, e => union acc (sideOf e)) noRels g.edges
  where
    least : RelSet -> RelSet
    least t = case leastMember t of
      Found i => single i
      Missing => noRels

    sideOf : Edge -> RelSet
    sideOf e =
      let clear = union s x
       in if andB (subsetOf e.left s) (disjoint e.right clear) then least e.right
          else if andB (subsetOf e.right s) (disjoint e.left clear) then least e.left
          else noRels

||| EnumerateCmpRec: grow the complement `s2` of `s1` through its neighbours outside `x`. `x` grows by a non-empty
||| neighbourhood on every call, so `fuel` (the region's width) bounds the depth.
enumerateCmp : Hypergraph -> (fuel : Nat) -> RelSet -> RelSet -> RelSet -> List (RelSet, RelSet)
enumerateCmp _ Z _ _ _ = []
enumerateCmp g (S fuel) s1 s2 x =
  let nb = neighbours g s2 x
      grown = nonEmptySubsets (membersBelow g.width nb)
      here = concatMap (\t => let s2' = union s2 t
                               in if andB (isConnected g s2') (connectedTo g.edges s1 s2')
                                    then [(s1, s2')] else []) grown
      deeper = concatMap (\t => enumerateCmp g fuel s1 (union s2 t) (union x nb)) grown
   in here ++ deeper

||| EmitCsg: every connected complement of the connected set `s1` whose least relation is above `s1`'s.
emitCsg : Hypergraph -> RelSet -> List (RelSet, RelSet)
emitCsg g s1 =
  let x = union s1 (case leastMember s1 of
                      Found m => upTo m
                      Missing => noRels)
      nb = neighbours g s1 x
   in concatMap (\v => let s2 = single v
                           here = if connectedTo g.edges s1 s2 then [(s1, s2)] else []
                        in here ++ enumerateCmp g (S g.width) s1 s2 (union x (inter (upTo v) nb)))
                (reverse (membersBelow g.width nb))

||| EnumerateCsgRec: grow the connected set `s1` through its neighbours outside `x`, emitting each connected set's
||| complements.
enumerateCsg : Hypergraph -> (fuel : Nat) -> RelSet -> RelSet -> List (RelSet, RelSet)
enumerateCsg _ Z _ _ = []
enumerateCsg g (S fuel) s1 x =
  let nb = neighbours g s1 x
      grown = nonEmptySubsets (membersBelow g.width nb)
      here = concatMap (\t => let s = union s1 t
                               in if isConnected g s then emitCsg g s else []) grown
      deeper = concatMap (\t => enumerateCsg g fuel (union s1 t) (union x nb)) grown
   in here ++ deeper

||| Every connected-subgraph / connected-complement pair of the region, once each (unordered).
export
csgCmpPairs : JoinRegion -> List (RelSet, RelSet)
csgCmpPairs r =
  let g = mkHypergraph r
   in concatMap (\v => emitCsg g (single v) ++ enumerateCsg g (S g.width) (single v) (upTo v))
                (reverse (natsBelow g.width))

-- ---------------------------------------------------------------------------------------------------------------
-- Candidates.

||| A plan of the relations `rels`: `params` are the relations outside them its probes read (only a nested loop with
||| them on its outer side may run it); `consumed` are the inner sides of the semijoins and antijoins inside it, whose
||| rows it filters by and never outputs; `rows` bounds its rows per binding of `params`.
public export
record Cand where
  constructor MkCand
  plan : JoinPlan
  rels : RelSet
  params : RelSet
  consumed : RelSet
  rows : CardBound
  ordering : List SortKey
  cost : PlanCost

||| The rows of a candidate over `s`, given `p`, that consumed `c`: semijoins and antijoins only remove rows, so the
||| join of the relations it outputs bounds it.
rowsOfCand : JoinRegion -> RelSet -> RelSet -> RelSet -> CardBound
rowsOfCand r s p c = r.rowsOf (without s c) p

||| The candidate scanning relation `i` by its access number `k`. A fenced scan costs its fence's chosen plan (run once
||| for a materialized fence, once per probe for a lateral one); a fence with no plan yields none.
leafCand : JoinRegion -> List PlanCost -> Nat -> Nat -> Access -> Lookup Cand
leafCand r fenceCosts i k a =
  let rows = r.rowsOf (single i) a.needs
      plan = Scan i k
      mk = \c => Found (MkCand plan (single i) a.needs noRels rows a.order c)
   in case a.method of
        FencedScan f => case indexList f fenceCosts of
          Found fc => mk ({ worstRows := largerBound fc.worstRows rows, tieBreak := planCode plan } fc)
          Missing => Missing
        _ =>
          let g = accessGrowth OConst a
           in mk (MkPlanCost g (largerBound a.visits rows) (if g == OFullScan then 1 else 0) 0
                    (if fetchesHeap a then 1 else 0) 0 0 (planCode plan))

||| The scan candidates of relation `i`: one per planned access.
leafCands : JoinRegion -> List PlanCost -> Nat -> List Cand
leafCands r fenceCosts i =
  case indexList i r.rels of
    Missing => []
    Found rr => go 0 (neToList rr.accesses)
  where
    go : Nat -> List Access -> List Cand
    go _ [] = []
    go k (a :: as) = case leafCand r fenceCosts i k a of
      Found c => c :: go (S k) as
      Missing => go (S k) as

||| The class of a join of `o` (outer) and `i` (inner) by method `m`; `probed` holds when `i` is a parameterized probe
||| of `o`'s rows.
joinGrowth : JoinMethod -> Bool -> Cand -> Cand -> Growth
joinGrowth m probed o i =
  let go = o.cost.growth
      gi = i.cost.growth
      both = maxGrowth go gi
   in case m of
        HashJoin => both
        MergeJoinPlain => both
        MergeJoinMaterialize => both
        _ =>
          if isBounded o.rows then both
          else if probed then
            (if growthRank gi >= growthRank OFullScan then OSuperLinear
             else if growthRank go <= growthRank OOutputSeek then maxGrowth OOutputSeek both
             else maxGrowth go (if growthRank gi >= growthRank OLogSeek then ONLogN else gi))
          else if andB (isBounded i.rows) (orB (m == NestedLoopMaterialize) (growthRank gi <= growthRank OOutputSeek))
            then both
          else OSuperLinear

materializes : JoinMethod -> Nat
materializes HashJoin = 1
materializes NestedLoopMaterialize = 1
materializes NestedLoopMemoize = 1
materializes MergeJoinMaterialize = 1
materializes _ = 0

joinCost : JoinPlan -> JoinMethod -> JoinShape -> Bool -> CardBound -> Cand -> Cand -> PlanCost
joinCost plan m sh probed rows o i =
  MkPlanCost
    (joinGrowth m probed o i)
    (largerBound rows (largerBound o.cost.worstRows i.cost.worstRows))
    (o.cost.unboundedPasses + i.cost.unboundedPasses + (if andB (m == HashJoin) (not (isBounded i.rows)) then 1 else 0))
    (o.cost.cappedWork + i.cost.cappedWork + (if isConstantBound o.rows then o.rows.factor else 0))
    (o.cost.heapFetches + i.cost.heapFetches)
    (o.cost.materializations + i.cost.materializations + materializes m + (if madeUnique sh then 1 else 0))
    (o.cost.methodRank + i.cost.methodRank + methodCost m)
    (planCode plan)

ascending : List ColRef -> List SortKey
ascending = map (\c => MkSortKey c SortAsc)

||| The equi-join keys of the edges between `o` and `i`, oriented (outer column, inner column).
orientedKeys : RelSet -> List Edge -> List (ColRef, ColRef)
orientedKeys so es = concatMap orient es
  where
    orient : Edge -> List (ColRef, ColRef)
    orient e = if subsetOf e.left so then e.keys else map (\kv => (snd kv, fst kv)) e.keys

||| The six methods' viability: a parameterized inner side runs only below a plain or memoizing nested loop (Memoize
||| only with a hashable key); otherwise a hash join needs a hashable equi-join key, a merge join a mergeable key with
||| both sides delivered in its order (no sort is ever relied on), and a plain merge join an inner side that supports
||| mark and restore.
viableMethods : JoinRegion -> Bool -> List Edge -> Cand -> Cand -> List JoinMethod
viableMethods r probed conn o i =
  let memoOk = andB probed (subsetOf i.params o.rels) in
  let hashOk = any (\e => andB e.hashable (not (isNil e.keys))) conn
      mergeEdges = filter (\e => andB e.mergeable (not (isNil e.keys))) conn
      ordered = any (\e => let ks = orientedKeys o.rels [e]
                            in andB (isOrderPrefix (ascending (map fst ks)) o.ordering)
                                    (isOrderPrefix (ascending (map snd ks)) i.ordering)) mergeEdges
   in if probed
        then NestedLoopPlain :: (if andB memoOk hashOk then [NestedLoopMemoize] else [])
        else [NestedLoopPlain, NestedLoopMaterialize]
             ++ (if hashOk then [HashJoin] else [])
             ++ (if ordered then MergeJoinMaterialize :: (if restorableInner r i.plan then [MergeJoinPlain] else []) else [])

||| A join shape the edges between `o` (outer) and `i` (inner) admit, with the predicates it applies and the relations
||| it consumes. A semijoin or antijoin runs only with its whole inner side as the join's inner side; a semijoin whose
||| predicate is exactly its keys may also run as an inner join over its inner side made unique, on either side.
record Shaped where
  constructor MkShaped
  shape : JoinShape
  preds : List Nat
  consumes : RelSet

shapes : JoinRegion -> RelSet -> RelSet -> List Shaped
shapes r so si =
  let s = union so si
      conn = filter (\e => crosses e so si) (properEdges r.edges)
      applied = concatMap (\e => edgePreds e.pred)
                  (filter (\e => let es = union e.left e.right
                                 in andB (e.kind == JoinInner)
                                      (andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))))
                          (properEdges r.edges))
   in case filter (\e => not (e.kind == JoinInner)) conn of
        [] => if isNil conn then [] else [MkShaped ShapeInner applied noRels]
        [e] =>
          let ps = edgePreds e.pred ++ applied
              uniqueOk = andB (e.kind == JoinSemi) (andB e.keysOnly (andB (not (isNil e.keys)) (orB e.hashable e.mergeable)))
              direct = if andB (e.right == si) (subsetOf e.left so)
                         then [MkShaped (if e.kind == JoinSemi then ShapeSemi else ShapeAnti) ps e.right]
                              ++ (if uniqueOk then [MkShaped ShapeSemiUniqueInner ps e.right] else [])
                         else []
              swapped = if andB uniqueOk (andB (e.right == so) (subsetOf e.left si))
                          then [MkShaped ShapeSemiUniqueOuter ps e.right]
                          else []
           in direct ++ swapped
        _ => []

||| The candidate joining `o` (outer) to `i` (inner) by method `m` in shape `sh`.
joinWith : JoinRegion -> JoinMethod -> Shaped -> Cand -> Cand -> Cand
joinWith r m sh o i =
  let s = union o.rels i.rels
      probed = not (disjoint i.params o.rels)
      params = without (union o.params i.params) s
      consumed = union (union o.consumed i.consumed) sh.consumes
      rows = rowsOfCand r s params consumed
      plan = Join m sh.shape sh.preds o.plan i.plan
   in MkCand plan s params consumed rows (deliveredOrder r plan) (joinCost plan m sh.shape probed rows o i)

||| Every candidate joining `o` (outer) to `i` (inner).
joinCands : JoinRegion -> Cand -> Cand -> List Cand
joinCands r o i =
  if not (disjoint o.params i.rels) then [] else concatMap byShape (shapes r o.rels i.rels)
  where
    byShape : Shaped -> List Cand
    byShape sh =
      let probed = not (disjoint i.params o.rels)
          conn = filter (\e => crosses e o.rels i.rels) (properEdges r.edges)
       in if andB (sh.shape == ShapeSemiUniqueInner) probed then []
          else map (\m => joinWith r m sh o i) (viableMethods r probed conn o i)

||| The candidate of a given join plan, computed afresh by the same rules the enumeration used: Plan.Select takes a
||| chosen plan's rows, order and cost from here, never from the enumeration's copy.
export
candOf : JoinRegion -> List PlanCost -> JoinPlan -> Lookup Cand
candOf r fenceCosts (Scan i k) = case accessOf r i k of
  Found a => leafCand r fenceCosts i k a
  Missing => Missing
candOf r fenceCosts (Join m sh ps o i) =
  case (candOf r fenceCosts o, candOf r fenceCosts i) of
    (Found co, Found ci) => Found (joinWith r m (MkShaped sh ps (consumesOf sh co ci)) co ci)
    _ => Missing
  where
    consumesOf : JoinShape -> Cand -> Cand -> RelSet
    consumesOf ShapeInner _ _ = noRels
    consumesOf ShapeSemiUniqueOuter co _ = co.rels
    consumesOf _ _ ci = ci.rels

-- ---------------------------------------------------------------------------------------------------------------
-- The table.

||| The orders worth keeping a costlier plan for: the statement's wanted order and each merge join key's order.
export
interestingOrders : JoinRegion -> List (List SortKey)
interestingOrders r =
  (if isNil r.want then [] else [r.want])
  ++ concatMap (\e => if andB e.mergeable (not (isNil e.keys))
                        then [ascending (map fst e.keys), ascending (map snd e.keys)] else []) r.edges

||| The interesting orders a candidate delivers, by their positions.
orderTag : List (List SortKey) -> Cand -> List Nat
orderTag ints c = go 0 ints
  where
    go : Nat -> List (List SortKey) -> List Nat
    go _ [] = []
    go k (o :: os) = if isOrderPrefix o c.ordering then k :: go (S k) os else go (S k) os

sameCandClass : List (List SortKey) -> Cand -> Cand -> Bool
sameCandClass ints a b = andB (a.params == b.params) (orderTag ints a == orderTag ints b)

||| Keep a candidate unless one of its class (same parameters, same interesting orders) costs no more; drop those
||| of its class it beats.
keepBest : List (List SortKey) -> List Cand -> Cand -> List Cand
keepBest ints cs c =
  if any (\d => andB (sameCandClass ints d c) (not (compareCost d.cost c.cost == GT))) cs
    then cs
    else c :: filter (\d => not (andB (sameCandClass ints d c) (compareCost c.cost d.cost == LT))) cs

||| One csg-cmp pair: every join of its two sides' candidates, both ways round, into the table at their union.
combinePair : JoinRegion -> List (List SortKey) -> TotalMap Integer (List Cand) -> (RelSet, RelSet) -> TotalMap Integer (List Cand)
combinePair r ints m (s1, s2) =
  let c1 = findOr [] s1.mask m
      c2 = findOr [] s2.mask m
      made = concatMap (\a => concatMap (\b => joinCands r a b ++ joinCands r b a) c2) c1
      key = (union s1 s2).mask
   in insertMap key (foldl (keepBest ints) (findOr [] key m) made) m

pairSize : (RelSet, RelSet) -> Nat
pairSize p = setSize (union (fst p) (snd p))

||| DPhyp over one region of at most eight relations: the candidates for all its relations, `fenceCosts` holding
||| each fence's chosen plan's cost by fence index. A candidate with parameters left is not a plan of the region.
export
dphyp : (r : JoinRegion) -> (0 fits : LeNat (regionWidth r) Grizzle.Plan.Enumerate.joinProblemCap) -> List PlanCost -> List Cand
dphyp r _ fenceCosts =
  let n = regionWidth r
      ints = interestingOrders r
      start = foldl (\m, i => insertMap (single i).mask (foldl (keepBest ints) [] (leafCands r fenceCosts i)) m)
                    emptyMap (natsBelow n)
      pairs = sortBy (\a, b => compare (pairSize a) (pairSize b)) (csgCmpPairs r)
      table = foldl (combinePair r ints) start pairs
   in filter (\c => isNone c.params) (findOr [] (allRels n).mask table)

-- ---------------------------------------------------------------------------------------------------------------
-- Fences.

||| Merge the clusters meeting `touch` into one when the result holds at most `cap` relations.
mergeTouching : Nat -> RelSet -> List RelSet -> List RelSet
mergeTouching cap touch cs =
  let (hit, rest) = partition (\c => not (disjoint c touch)) cs
      merged = foldl union noRels hit
   in if setSize merged <= cap then merged :: rest else cs

||| An edge is a key edge when one side is one relation whose rows per row of the other are at most one: key and
||| inclusion-dependency chains are clustered first.
isKeyEdge : JoinRegion -> Edge -> Bool
isKeyEdge r e =
  andB (e.kind == JoinInner)
    (orB (andB (setSize e.right == 1) (one (r.rowsOf e.right e.left)))
         (andB (setSize e.left == 1) (one (r.rowsOf e.left e.right))))
  where
    one : CardBound -> Bool
    one b = andB (isConstantBound b) (b.factor <= 1)

||| The clusters of a wide region: each semijoin's and antijoin's inner side kept whole, then key edges, then the other
||| inner edges, each merging the clusters it touches while they fit; if no edge merges (a disconnected region), the
||| first `cap` relations are merged, so every round shrinks the region.
clusters : Nat -> JoinRegion -> List RelSet
clusters cap r =
  let n = regionWidth r
      es = properEdges r.edges
      start = map single (natsBelow n)
      sides = foldl (\cs, e => if e.kind == JoinInner then cs else mergeTouching cap e.right cs) start es
      keyed = foldl (\cs, e => mergeTouching cap (union e.left e.right) cs) sides (filter (isKeyEdge r) es)
      joined = foldl (\cs, e => if e.kind == JoinInner then mergeTouching cap (union e.left e.right) cs else cs)
                     keyed es
      ordered = sortBy (\a, b => compare (lookupOr 0 (leastMember a)) (lookupOr 0 (leastMember b))) joined
   in if length ordered < n then ordered
      else fromMembers (take cap (natsBelow n)) :: map single (drop cap (natsBelow n))

||| The position of the first element satisfying `p`.
positionWhere : (a -> Bool) -> List a -> Lookup Nat
positionWhere p = go 0
  where
    go : Nat -> List a -> Lookup Nat
    go _ [] = Missing
    go k (x :: xs) = if p x then Found k else go (S k) xs

||| Where relation `i` of the old region lands in the new one: its cluster's position.
landing : Nat -> List RelSet -> Nat -> Nat
landing n cs i = lookupOr 0 (positionWhere (member i) cs)

||| Map a set of old relations to the set of their landings.
landSet : Nat -> List RelSet -> RelSet -> RelSet
landSet n cs s = fromMembers (map (landing n cs) (membersBelow n s))

||| The old relations a set of new relations stands for.
expandSet : List RelSet -> RelSet -> RelSet
expandSet cs s = foldl union noRels (map snd (filter (\kc => member (fst kc) s) (zip (natsBelow (length cs)) cs)))

||| Position of old relation `i` among the members `ms` of a cluster.
inside : List Nat -> Nat -> Nat
inside ms i = lookupOr 0 (positionWhere (== i) ms)

reCol : (Nat -> Nat) -> ColRef -> ColRef
reCol f c = { rel := f c.rel } c

reKey : (Nat -> Nat) -> SortKey -> SortKey
reKey f k = { column := reCol f k.column } k

reEdge : (Nat -> Nat) -> (RelSet -> RelSet) -> Edge -> Edge
reEdge f fs e = { left := fs e.left, right := fs e.right, keys := map (\kv => (reCol f (fst kv), reCol f (snd kv))) e.keys } e

reAccess : (Nat -> Nat) -> (RelSet -> RelSet) -> Access -> Access
reAccess f fs a = { needs := fs a.needs, order := map (reKey f) a.order } a

||| Why a region could not be fenced: a relation of a materialized fence whose every planned access reads a relation
||| outside the fence (it needs a lateral fence its boundary edges do not admit); two exposed columns of one name (an
||| occurrence exposing one column twice).
public export
data FenceRefusal = NoAccessInsideFence Nat | ExposedTwice String

public export
data FenceResult = Fenced Problem | FenceRefused FenceRefusal

||| A fence's output attributes: each exposed column named by its occurrence and column, typed by its relation's
||| heading (columns are in the heading's attribute order).
exposedAttributes : RegionRel -> List Attribute
exposedAttributes rr =
  zipWith (\col, at => MkAttribute (show (fst col) ++ "_" ++ identText (snd col)) at.attributeTy)
          rr.columns rr.heading.attributes

||| The occurrences and columns a fenced relation exposes.
exposedOf : RegionRel -> List (Bits32, SqlIdent)
exposedOf rr = rr.columns

||| A cluster made a fence: the fence, its relation in the parent, and the boundary edges a lateral fence applies
||| inside itself (they leave the parent).
record Built where
  constructor MkBuilt
  fence : Fence
  parentRel : RegionRel
  inlined : List Edge

traverseEither : (a -> Either e b) -> List a -> Either e (List b)
traverseEither _ [] = Right []
traverseEither f (x :: xs) = case f x of
  Left err => Left err
  Right y => case traverseEither f xs of
    Left err => Left err
    Right ys => Right (y :: ys)

||| A boundary edge's side inside the cluster `c` and its side outside.
probeSide : RelSet -> Edge -> (RelSet, RelSet)
probeSide c e =
  if andB (subsetOf e.right c) (disjoint e.left c) then (e.right, e.left) else (e.left, e.right)

||| A lateral fence needs every boundary edge to be an inner edge from outside relations to one relation inside whose
||| rows per binding of the outside side are bounded (a keyed probe per outer row).
lateralAdmits : JoinRegion -> List RelSet -> RelSet -> List Edge -> Bool
lateralAdmits r cs c boundary =
  andB (not (isNil boundary)) (all admits boundary)
  where
    ||| A provider stays a relation of its own in the parent (never a fence), so no two fences can each be the other's
    ||| provider.
    singletonCluster : Nat -> Bool
    singletonCluster p = any (\cl => andB (member p cl) (setSize cl == 1)) cs

    admits : Edge -> Bool
    admits e =
      let sides = probeSide c e
       in andB (e.kind == JoinInner)
            (andB (setSize (fst sides) == 1)
              (andB (disjoint (snd sides) c)
                (andB (all singletonCluster (members (snd sides))) (isBounded (r.rowsOf (fst sides) (snd sides))))))


||| Fence cluster `c` (relations of `r`) as fence index `k` named `nm`: materialized when its rows are bounded alone
||| (key-bound), lateral when every boundary edge is a keyed probe from outside, else materialized with its boundary
||| edges joined in the parent. A lateral fence's providers are recorded in the parent's relations.
buildFence : JoinRegion -> List RelSet -> Nat -> Bits32 -> RelSet -> Either FenceRefusal Built
buildFence r cs k nm c =
  case traverseEither innerRel ms of
    Left why => Left why
    Right rels => case mkHeading r.output.relation (concatMap exposedAttributes rels) of
     AttributeTwice name => Left (ExposedTwice name)
     HeadingOk heading =>
      let region = MkJoinRegion
                     heading
                     (\s, p => r.rowsOf (lift s) (union (lift p) providers))
                     rels
                     (map (reEdge into intoSet) within)
                     innerLocals
                     []
                     []
                     AllRows
                     BagRows
          exposes = concatMap exposedOf rels
          kind = if lateral then LateralOffsetZero else MaterializedCte
          scan = MkAccess (FencedScan k) FenceOk WholeRows (landSet n cs providers) (r.rowsOf c providers) []
       in Right (MkBuilt (MkFence kind nm region exposes)
                         (MkRegionRel (FencedRel k) region.output exposes (MkNonEmpty scan []))
                         (if lateral then boundary else []))
  where
    n : Nat
    n = regionWidth r

    ms : List Nat
    ms = membersBelow n c

    into : Nat -> Nat
    into = inside ms

    intoSet : RelSet -> RelSet
    intoSet s = fromMembers (map into (membersBelow n (inter s c)))

    lift : RelSet -> RelSet
    lift s = fromMembers (map (\j => lookupOr 0 (indexList j ms)) (members s))

    edgesNow : List Edge
    edgesNow = properEdges r.edges

    within : List Edge
    within = filter (\e => subsetOf (union e.left e.right) c) edgesNow

    boundary : List Edge
    boundary = filter (\e => let es = union e.left e.right
                              in andB (not (disjoint es c)) (not (subsetOf es c))) edgesNow

    lateral : Bool
    lateral = andB (not (isBounded (r.rowsOf c noRels))) (lateralAdmits r cs c boundary)

    providers : RelSet
    providers = if lateral then foldl (\acc, e => union acc (snd (probeSide c e))) noRels boundary else noRels

    keepAccess : Access -> Bool
    keepAccess a = subsetOf a.needs (union c providers)

    innerRel : Nat -> Either FenceRefusal RegionRel
    innerRel i = case indexList i r.rels of
      Found rr => case neFromList (filter keepAccess (neToList rr.accesses)) of
        HasElements kept => Right ({ accesses := neMap (reAccess into intoSet) kept } rr)
        EmptyList => Left (NoAccessInsideFence i)
      Missing => Left (NoAccessInsideFence i)

    lateralLocals : List LocalPred
    lateralLocals =
      if lateral
        then concatMap (\e => map (\p => MkLocalPred p (into (lookupOr 0 (leastMember (fst (probeSide c e))))))
                                  (edgePreds e.pred)) boundary
        else []

    innerLocals : List LocalPred
    innerLocals = map (\l => { rel := into l.rel } l) (filter (\l => member l.rel c) r.locals) ++ lateralLocals

||| A lateral fence's reference to its providers, as an edge applying no predicate, so the enumeration joins the
||| fence only below them.
lateralEdge : Nat -> RegionRel -> FenceKind -> List Edge
lateralEdge pos rr LateralOffsetZero =
  map (\p => MkEdge JoinInner (single p) (single pos) LateralReference [] False False False)
      (members rr.accesses.neHead.needs)
lateralEdge _ _ MaterializedCte = []

||| The parent's relations, fences, inlined boundary edges and lateral reference edges, laid out from the clusters: a
||| singleton cluster keeps its relation, a larger one becomes a fence.
record Laid where
  constructor MkLaid
  fences : List Fence
  rels : List RegionRel
  inlined : List Edge
  lateral : List Edge

layClusters : Bits32 -> JoinRegion -> List RelSet -> Nat -> List RelSet -> Laid -> Either FenceRefusal Laid
layClusters _ _ _ _ [] acc = Right acc
layClusters firstName r cs fencesBefore (c :: rest) acc =
  let n = regionWidth r
      relOfCluster = case leastMember c of
                       Found i => indexList i r.rels
                       Missing => Missing
   in if setSize c == 1
        then case relOfCluster of
               Found rr => layClusters firstName r cs fencesBefore rest
                             ({ rels := acc.rels ++ [{ accesses := neMap (reAccess (landing n cs) (landSet n cs)) rr.accesses } rr] } acc)
               Missing => layClusters firstName r cs fencesBefore rest acc
        else let k = fencesBefore + length acc.fences
              in case buildFence r cs k (firstName + fromInteger (natToInteger k)) c of
                   Left why => Left why
                   Right b => layClusters firstName r cs fencesBefore rest
                                (MkLaid (acc.fences ++ [b.fence]) (acc.rels ++ [b.parentRel]) (acc.inlined ++ b.inlined)
                                        (acc.lateral ++ lateralEdge (length acc.rels) b.parentRel b.fence.kind))

||| One round: the region over its clusters, a fence per cluster of two or more relations, the edges inside a
||| cluster and those a lateral fence applies leaving the parent, each lateral fence joined to its providers.
fenceRound : Bits32 -> JoinRegion -> List Fence -> Either FenceRefusal (JoinRegion, List Fence)
fenceRound firstName r done =
  case layClusters firstName r cs (length done) cs (MkLaid [] [] [] []) of
    Left why => Left why
    Right laid =>
      let inlinedPreds = concatMap (\e => edgePreds e.pred) laid.inlined
          kept = filter (\e => andB (not (insideOne e)) (not (any (\p => elem p inlinedPreds) (edgePreds e.pred))))
                        (properEdges r.edges)
          parent = MkJoinRegion r.output
                     (\s, p => r.rowsOf (expandSet cs s) (expandSet cs p))
                     laid.rels
                     (map (apart . reEdge (landing n cs) (landSet n cs)) kept ++ laid.lateral)
                     (map (\l => { rel := landing n cs l.rel } l) (filter singletonLocal r.locals))
                     r.constants
                     (map (reKey (landing n cs)) r.want)
                     r.limit
                     r.rowsKind
       in Right (parent, done ++ laid.fences)
  where
    n : Nat
    n = regionWidth r

    cs : List RelSet
    cs = clusters joinProblemCap r

    ||| An edge inside one cluster leaves the parent (its fence applies it).
    insideOne : Edge -> Bool
    insideOne e = any (\c => andB (setSize c > 1) (subsetOf (union e.left e.right) c)) cs

    ||| A landed hyperedge whose sides meet in one fence keeps only the right side's relations on the right, so it still
    ||| connects (its predicate is applied where all its relations meet).
    apart : Edge -> Edge
    apart e = { left := without e.left e.right } e

    singletonLocal : LocalPred -> Bool
    singletonLocal l = any (\c => andB (setSize c == 1) (member l.rel c)) cs

||| Split a region into join problems of at most eight relations. Each round fences clusters (key chains first) and
||| shrinks the region, so the region's width bounds the rounds. `firstName` is the first plan name ordinal free in
||| the statement.
export
partitionFences : (firstName : Bits32) -> JoinRegion -> FenceResult
partitionFences firstName r0 = rounds (S (regionWidth r0)) r0 []
  where
    rounds : Nat -> JoinRegion -> List Fence -> FenceResult
    rounds Z r fs = Fenced (MkProblem r fs)
    rounds (S fuel) r fs =
      if regionWidth r <= joinProblemCap
        then Fenced (MkProblem r fs)
        else case fenceRound firstName r fs of
               Left why => FenceRefused why
               Right (r', fs') => rounds fuel r' fs'
