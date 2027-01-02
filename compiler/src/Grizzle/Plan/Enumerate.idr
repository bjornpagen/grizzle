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
import Data.List1
import Data.List.Elem
import Data.Fin
import Data.Vect
import Control.WellFounded
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Par
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Plan.Node

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Sets.

||| Every subset of the given members, each before its supersets.
export
subsetsOf : List (Fin n) -> List (RelSet n)
subsetsOf [] = [noRels]
subsetsOf (x :: xs) =
  let rest = subsetsOf xs
   in rest ++ map (union (single x)) rest

export
nonEmptySubsets : List (Fin n) -> List (RelSet n)
nonEmptySubsets ms = filter (\t => not (isNone t)) (subsetsOf ms)

||| {w | w <= v}.
upTo : Fin n -> RelSet n
upTo v = union (before v) (single v)

||| A hyperedge stands between `a` and `b` when one of its sides lies in each.
export
crosses : Edge {r} n -> RelSet n -> RelSet n -> Bool
crosses e a b =
  orB (andB (subsetOf e.left a) (subsetOf e.right b))
      (andB (subsetOf e.left b) (subsetOf e.right a))

export
connectedTo : List (Edge {r} n) -> RelSet n -> RelSet n -> Bool
connectedTo es a b = any (\e => crosses e a b) es

||| A map's value at a key, or `d` where the key is absent.
findOr : v -> Integer -> TotalMap Integer v -> v
findOr d k m = lookupOr d (lookupMap k m)

-- ---------------------------------------------------------------------------------------------------------------
-- The hypergraph and its connected subsets.

record Hypergraph {0 r : Roster} (n : Nat) where
  constructor MkHypergraph
  edges : List (Edge {r} n)
  ||| Precomputed `(leftMask, rightMask)` integer pairs for fast bitwise connectivity checks.
  edgeMasks : List (Integer, Integer)
  ||| Precomputed `(left, right, leastRel left, leastRel right)` tuples for fast `neighbours`.
  edgeSides : List (RelSet n, RelSet n, RelSet n, RelSet n)
  ||| Bitset where bit `s` is set iff subset `s` (bitmask `0 .. 2^n - 1`) is connected.
  connMask : Integer

isConnected : Hypergraph {r} n -> RelSet n -> Bool
isConnected g s = testBit g.connMask (cast (setKey s))

masksCross : List (Integer, Integer) -> Integer -> Integer -> Bool
masksCross [] _ _ = False
masksCross ((el, er) :: es) a b =
  if ((el .&. a) == el && (er .&. b) == er) || ((el .&. b) == el && (er .&. a) == er)
    then True
    else masksCross es a b

connectedMasks : Hypergraph {r} n -> RelSet n -> RelSet n -> Bool
connectedMasks g a b = masksCross g.edgeMasks (setKey a) (setKey b)

pow2Nat : Nat -> Nat
pow2Nat Z = 1
pow2Nat (S k) = let p = pow2Nat k in p + p

||| The connected subsets of 0 .. n - 1, decided for every subset in ascending bitmask order as a single bitset:
||| a single relation is connected, and a larger set is connected when it splits into two connected sets a hyperedge
||| stands between. For graphs of binary edges (every edge side a singleton), a connected set of size >= 2 always
||| contains a non-cut vertex `v` whose removal leaves a connected set with a neighbour of `v`, reducing O(3^n |E|)
||| to O(n 2^n) bitwise ops.
connectedMask : {n : Nat} -> List (Integer, Integer) -> Integer
connectedMask {n} ems =
  let totalSubsets = minus (pow2Nat n) 1
      allBinary = all (\(el, er) => el /= 0 && (el .&. (el - 1)) == 0 && er /= 0 && (er .&. (er - 1)) == 0) ems
   in if allBinary
        then runBinary (buildAdj n ems) totalSubsets 1 0
        else runHyper ems totalSubsets 1 0
  where
    buildAdj : Nat -> List (Integer, Integer) -> List (Integer, Integer)
    buildAdj k pairs = go k []
      where
        adjOf : Integer -> List (Integer, Integer) -> Integer -> Integer
        adjOf _ [] acc = acc
        adjOf vb ((el, er) :: rest) acc =
          if el == vb then adjOf vb rest (acc .|. er)
          else if er == vb then adjOf vb rest (acc .|. el)
          else adjOf vb rest acc

        go : Nat -> List (Integer, Integer) -> List (Integer, Integer)
        go Z acc = acc
        go (S j) acc = let vb = bit j in go j ((vb, adjOf vb pairs 0) :: acc)

    hasConnSplitBinary : List (Integer, Integer) -> Integer -> Integer -> Bool
    hasConnSplitBinary [] _ _ = False
    hasConnSplitBinary ((vb, nb) :: rest) cm s =
      if (s .&. vb) /= 0
        then let prev = xor s vb in
             if (prev .&. nb) /= 0 && testBit cm (cast prev)
               then True
               else hasConnSplitBinary rest cm s
        else hasConnSplitBinary rest cm s

    runBinary : List (Integer, Integer) -> Nat -> Integer -> Integer -> Integer
    runBinary _ Z _ cm = cm
    runBinary adj (S fuel) s cm =
      let isConn = if (s .&. (s - 1)) == 0 then True else hasConnSplitBinary adj cm s
          cm' = if isConn then cm .|. bit (cast s) else cm
       in runBinary adj fuel (s + 1) cm'

    hasConnSplitHyper : List (Integer, Integer) -> Integer -> Integer -> Nat -> Integer -> Bool
    hasConnSplitHyper _ _ _ Z _ = False
    hasConnSplitHyper pairs cm s (S fuel) t =
      if t == 0 then False
      else
        let u = xor s t in
        if t < u && testBit cm (cast t) && testBit cm (cast u) && masksCross pairs t u
          then True
          else hasConnSplitHyper pairs cm s fuel ((t - 1) .&. s)

    runHyper : List (Integer, Integer) -> Nat -> Integer -> Integer -> Integer
    runHyper _ Z _ cm = cm
    runHyper pairs (S fuel) s cm =
      let isConn = if (s .&. (s - 1)) == 0
                     then True
                     else hasConnSplitHyper pairs cm s (cast s) ((s - 1) .&. s)
          cm' = if isConn then cm .|. bit (cast s) else cm
       in runHyper pairs fuel (s + 1) cm'

mkHypergraph : {n : Nat} -> JoinRegion {r} ip fv n -> Hypergraph {r} n
mkHypergraph rg =
  let es = rg.edges
      ems = map (\e => (setKey e.left, setKey e.right)) es
      sides = map (\e => let l = e.left; rg' = e.right in (l, rg', leastRel l, leastRel rg')) es
   in MkHypergraph es ems sides (connectedMask {n} ems)

||| DPhyp's neighbourhood of `s` excluding `x`: for each hyperedge with one side in `s` and the other clear of
||| `s` and `x`, that side's least relation, which stands for the side.
neighbours : {n : Nat} -> Hypergraph {r} n -> RelSet n -> RelSet n -> RelSet n
neighbours g s x =
  let clear = union s x
   in foldl (\acc, (l, rg', ll, lr) =>
        if andB (subsetOf l s) (disjoint rg' clear) then union acc lr
        else if andB (subsetOf rg' s) (disjoint l clear) then union acc ll
        else acc) noRels g.edgeSides

||| EnumerateCmpRec: grow the complement `s2` of `s1` through its neighbours outside `x`. `x` grows by a non-empty
||| neighbourhood on every call, so `fuel` (the region's width) bounds the depth.
enumerateCmp : {n : Nat} -> Hypergraph {r} n -> (fuel : Nat) -> RelSet n -> RelSet n -> RelSet n -> List (RelSet n, RelSet n)
enumerateCmp _ Z _ _ _ = []
enumerateCmp g (S fuel) s1 s2 x =
  let nb = neighbours g s2 x
   in if isNone nb then []
      else
        let grown = nonEmptySubsets (members nb)
            x' = union x nb
            here = concatMap (\t => let s2' = union s2 t
                                     in if andB (isConnected g s2') (connectedMasks g s1 s2')
                                          then [(s1, s2')] else []) grown
            deeper = concatMap (\t => enumerateCmp g fuel s1 (union s2 t) x') grown
         in here ++ deeper

||| EmitCsg: every connected complement of the connected set `s1` whose least relation is above `s1`'s.
emitCsg : {n : Nat} -> Hypergraph {r} n -> RelSet n -> List (RelSet n, RelSet n)
emitCsg g s1 =
  let x = union s1 (throughLeast s1)
      nb = neighbours g s1 x
   in if isNone nb then []
      else concatMap (\v => let s2 = single v
                                here = if connectedMasks g s1 s2 then [(s1, s2)] else []
                             in here ++ enumerateCmp g (S n) s1 s2 (union x (inter (upTo v) nb)))
                     (reverse (members nb))

||| EnumerateCsgRec: grow the connected set `s1` through its neighbours outside `x`, emitting each connected set's
||| complements.
enumerateCsg : {n : Nat} -> Hypergraph {r} n -> (fuel : Nat) -> RelSet n -> RelSet n -> List (RelSet n, RelSet n)
enumerateCsg _ Z _ _ = []
enumerateCsg g (S fuel) s1 x =
  let nb = neighbours g s1 x
   in if isNone nb then []
      else
        let grown = nonEmptySubsets (members nb)
            x' = union x nb
            here = concatMap (\t => let s = union s1 t
                                     in if isConnected g s then emitCsg g s else []) grown
            deeper = concatMap (\t => enumerateCsg g fuel (union s1 t) x') grown
         in here ++ deeper

||| Every connected-subgraph / connected-complement pair of the region, once each (unordered).
export
csgCmpPairs : {n : Nat} -> JoinRegion {r} ip fv n -> List (RelSet n, RelSet n)
csgCmpPairs rg =
  let g = mkHypergraph rg
   in concatMap (\v => emitCsg g (single v) ++ enumerateCsg g (S n) (single v) (upTo v))
                (reverse (everyRel n))

-- ---------------------------------------------------------------------------------------------------------------
-- Candidates.

||| A plan's leading scan (its leftmost leaf, the first scan of every run): the relations its probe needs, and whether
||| it visits unbounded rows.
public export
record Lead (n : Nat) where
  constructor MkLead
  leadNeeds : RelSet n
  leadUnbounded : Bool

%foreign "scheme:(lambda (a b) (fxior a b))"
prim__fxior : Int -> Int -> Int

%foreign "scheme:(lambda (a b) (fxand a b))"
prim__fxand : Int -> Int -> Int

%foreign "scheme:(lambda (i) (fxarithmetic-shift-left 1 (fxmod i 58)))"
prim__bit58 : Int -> Int

%foreign "scheme:(lambda (h) (bitwise-and h 536870911))"
prim__hmod : Integer -> Int

public export
record WorkSig where
  constructor MkWorkSig
  wsMaxDeg : Nat
  wsTopCnt : Nat
  wsTopHash : Integer
  wsTopMask : Int

workSigOf : Work -> WorkSig
workSigOf (MkWork ts prof) = case prof of
  [] => MkWorkSig 0 0 0 0
  ((maxD, topC) :: _) => go maxD topC 1469598103934665603 0 ts
  where
    go : Nat -> Nat -> Integer -> Int -> List Monomial -> WorkSig
    go maxD topC h mk [] = MkWorkSig maxD topC h mk
    go maxD topC h mk (m :: rest) =
      if m.deg == maxD
        then
          let mh = hashSizes m.sizes
              h1 = ((h * 1099511628211 + mh) .&. 0x1FFFFFFFFFFFFF)
              h2 = ((h1 * 1099511628211 + cast m.count) .&. 0x1FFFFFFFFFFFFF)
              mk' = prim__fxior mk (prim__bit58 (prim__hmod mh))
           in go maxD topC h2 mk' rest
        else go maxD topC h mk rest

workSigCanDom : WorkSig -> WorkSig -> Bool
workSigCanDom a b =
  if a.wsMaxDeg > b.wsMaxDeg then False
  else if a.wsMaxDeg < b.wsMaxDeg then True
  else if a.wsTopCnt > b.wsTopCnt then False
  else if a.wsTopCnt == b.wsTopCnt then a.wsTopHash == b.wsTopHash
  else prim__fxand a.wsTopMask b.wsTopMask == a.wsTopMask

sizedMaskOf : List Degree -> Int
sizedMaskOf = foldl (\mk, d => prim__fxior mk (prim__bit58 (prim__hmod (hashSizes [d])))) 0

||| A plan of the relations `rels`: `params` are the relations outside them its probes read (only a nested loop with
||| them on its outer side may run it); `consumed` are the inner sides of the semijoins and antijoins inside it, whose
||| rows it filters by and never outputs; `rows` bounds its rows per binding of `params`, and `sized` states them over
||| the work's sizes (Plan.Node.Degree: each scan's own size, never N), which a nested loop above it runs its inner side
||| per. Derived properties (`outRels`, `ordMask`, `restorable`, `lead`, `planKey`) are cached on construction so DPhyp
||| checks viability and dominance in O(1) without re-walking join trees.
public export
record Cand {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} {0 n : Nat} (0 rg : JoinRegion {r} ip fv n) where
  constructor MkCand
  plan : JoinPlan {r} rg
  rels : RelSet n
  params : RelSet n
  consumed : RelSet n
  outRels : RelSet n
  rows : CardBound
  sized : Monomial
  sizedHash : Integer
  sizedMask : Int
  ordering : List (SortKey n)
  ordMask : Integer
  restorable : Bool
  isMatCte : Bool
  lead : Lead n
  planKey : PlanKey
  growthR : Nat
  workSig : WorkSig
  cost : PlanCost
  ||| The alternative each fence its fenced scans read takes, by (fence, alternative): the fence's own plan is chosen
  ||| with the plan reading it, from the fence's frontier.
  fenceChoice : List (Nat, Nat)

-- Bitmask of interesting orders that `ord` delivers (each interesting order is non-empty, so [] maps to 0).
export
orderMaskOf : List (List (SortKey n)) -> List (SortKey n) -> Integer
orderMaskOf _ [] = 0
orderMaskOf ints ord = go 0 0 ints
  where
    go : Nat -> Integer -> List (List (SortKey n)) -> Integer
    go _ acc [] = acc
    go k acc (o :: os) = go (S k) (if isOrderPrefix o ord then acc .|. bit k else acc) os

||| The rows of a candidate over `s`, given `p`, that consumed `c`: semijoins and antijoins only remove rows, so the
||| join of the relations it outputs bounds it.
rowsOfCand : JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> RelSet n -> CardBound
rowsOfCand rg s p c = rg.rowsOf (without s c) p

||| A fenced scan's cost under a fence alternative `j` of fence `f`, of cost `fc`: the fence's plan run once
||| (materialized) or once per probe (lateral), its worst rows at least the scan's, its work one run of the fence's plan
||| and the fence's rows (each its own size), its code the scan's followed by the fence plan's (both prefix-free, so
||| two alternatives never tie).
fencedCost : CardBound -> Fin n -> AccessRef as -> Nat -> Nat -> PlanCost -> PlanCost
fencedCost rows i k f j fc =
  { worstRows := largerBound fc.worstRows rows
  , work := addWork (oneWork (MkMonomial 1 1 [FenceRun f j])) (oneWork (monomialOf (FenceRows f j) rows))
  , tieBreak := FencedKey (finToNat i) (accessNumber k) fc.tieBreak } fc

||| The size one probe of relation `i` by access `a` counts in (Plan.Node.Degree): its relation's place, its index, its
||| seek's shape and the index columns after its bound prefix (those the access delivers in order: a longer prefix bound,
||| fewer rows); a read of the relation whole, by a sequential scan or the walk of any index, its relation's place alone
||| (the same rows, one size).
export
degreeOf : Fin n -> Access {r} ip n source -> Degree
degreeOf i a = case a.scan of
  IndexScan ts => if ts.shape == IndexWalk then whole else ScanDegree (finToNat i) (S (elemToNat ts.member)) (shapeNumber ts.shape) (length a.order)
  _ => whole
  where
    shapeNumber : SeekShape -> Nat
    shapeNumber KeySeek = 0
    shapeNumber PrefixSeek = 1
    shapeNumber RangeSeek = 2
    shapeNumber FilteredSeek = 3
    shapeNumber IndexWalk = 4

    -- a read of the relation whole (a sequential scan, or the walk of any of its indexes): its rows, one size
    whole : Degree
    whole = ScanDegree (finToNat i) 0 0 0

-- Memoized cardinality bounds `rg.rowsOf out params` keyed by (setKey out, setKey params), so DPhyp solves each
-- distinct (out, params) bound at most once per region across both leaf accesses and join candidates.
RowsCache : Type
RowsCache = TotalMap Integer (TotalMap Integer CardBound)

lookupRows : (rg : JoinRegion {r} ip fv n) -> RelSet n -> RelSet n -> RowsCache -> (CardBound, RowsCache)
lookupRows rg out p rc =
  let ok = setKey out
      pk = setKey p
      inner = findOr emptyMap ok rc
   in case lookupMap pk inner of
        Found b => (b, rc)
        Missing =>
          let b = rg.rowsOf out p in
          (b, insertMap ok (insertMap pk b inner) rc)

||| The candidates scanning relation `i` by its access number `k` using a pre-computed `rows` bound.
leafCandWithRows : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> Vect fv (List PlanCost) -> (i : Fin n) -> AccessRef (relAt rg i).accesses -> CardBound -> List (Cand {r} rg)
leafCandWithRows rg ints fenceAlts i k rows =
  let ra = accessOf rg i k
      a = ra.access
      blockedBarrier = case ra.rel.source of
                         ImportView _ _ _ _ Barriered => not (isNone a.needs)
                         _ => False in
  if blockedBarrier then []
  else
    let plan = Scan i k
        own = degreeOf i a
        pk = ScanKey (finToNat i) (accessNumber k)
        om = orderMaskOf ints a.order
        rest = restorableInner rg plan
        matCte = case ra.rel.source of
                   FencedRel sig _ => sig.kind == MaterializedCte
                   CteRel _ _ _ => True
                   _ => False
        ld = MkLead a.needs (isGinAccess a || not (isBounded a.visits))
        s1 = single i
        mk = \sz, c, ch => MkCand plan s1 a.needs noRels s1 rows sz (hashSizes sz.sizes) (sizedMaskOf sz.sizes) a.order om rest matCte ld pk (growthRank c.growth) (workSigOf c.work) c ch
     in case ra.rel.source of
          FencedRel _ f => let fcs = index f fenceAlts in
            zipWith (\j, fc => mk (monomialOf (FenceRows (finToNat f) j) rows) (fencedCost rows i k (finToNat f) j fc) [(finToNat f, j)])
              (natsBelow (length fcs)) fcs
          _ =>
            let g = accessGrowth OConst ra.rel.source a
                minEq = accessMinUnboundedEq a
             in [mk (monomialOf own rows) (MkPlanCost g (largerBound a.visits rows) minEq (oneWork (monomialOf own a.visits)) 0 (if g == OFullScan then 1 else 0) 0
                       (if fetchesHeap a then 1 else 0) 0 0 pk) []]

||| The candidates scanning relation `i` by its access number `k`: one, or for a fenced scan one per alternative of
||| its fence's frontier (`fenceAlts`, one per fence the region may read).
leafCand : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> Vect fv (List PlanCost) -> (i : Fin n) -> AccessRef (relAt rg i).accesses -> List (Cand {r} rg)
leafCand rg ints fenceAlts i k =
  let a = (accessOf rg i k).access in
  leafCandWithRows rg ints fenceAlts i k (rg.rowsOf (single i) a.needs)

||| The scan candidates of relation `i`, sharing `RowsCache` across accesses with identical `needs`.
leafCandsCached : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> Vect fv (List PlanCost) -> Fin n -> RowsCache -> (List (Cand {r} rg), RowsCache)
leafCandsCached rg ints fenceAlts i rc0 =
  let s1 = single i in
  go s1 (accessRefs (relAt rg i).accesses) rc0 []
  where
    go : RelSet n -> List (AccessRef (relAt rg i).accesses, Access {r} ip n (relAt rg i).source) -> RowsCache -> List (Cand {r} rg) -> (List (Cand {r} rg), RowsCache)
    go _ [] rc acc = (acc, rc)
    go s1 ((k, a) :: rest) rc acc =
      let (rows, rc1) = lookupRows rg s1 a.needs rc
          cs = leafCandWithRows rg ints fenceAlts i k rows
       in go s1 rest rc1 (acc ++ cs)

||| The scan candidates of relation `i`: one per planned access and fence alternative.
leafCands : (rg : JoinRegion {r} ip fv n) -> List (List (SortKey n)) -> Vect fv (List PlanCost) -> Fin n -> List (Cand {r} rg)
leafCands rg ints fenceAlts i = fst (leafCandsCached rg ints fenceAlts i emptyMap)

||| Whether a join's inner side is a parameterized probe of its outer side's rows.
public export
data ProbeMode = Probed | NotProbed

||| Whether a side's rows are bounded independently of every table's size (Analysis.Bounds' bound has no N factor).
public export
data RowsClass = BoundedRows | UnboundedRows

export
rowsClass : CardBound -> RowsClass
rowsClass b = if isBounded b then BoundedRows else UnboundedRows

||| What a probed inner side reads first each time its outer side runs it: its leading scan (its leftmost leaf, the
||| first scan of every run) reads the outer side's rows or a bounded number of rows, so the rows each run visits are
||| ones its outer row reaches (Driven); or it reads unbounded rows needing nothing of the outer side, the same rows
||| again for every outer row (Rereads).
public export
data InnerLead = Driven | Rereads

export
leadOf : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> Lead n
leadOf rg (Scan rel k) =
  let a = (accessOf rg rel k).access in
  MkLead a.needs (isGinAccess a || not (isBounded a.visits))
leadOf rg (Join _ _ _ x _) = leadOf rg x

||| An inner plan's lead under outer relations `o`: Rereads where its leading scan needs none of `o` and visits
||| unbounded rows.
export
innerLead : (rg : JoinRegion {r} ip fv n) -> RelSet n -> JoinPlan {r} rg -> InnerLead
innerLead rg o p = let l = leadOf rg p in if andB (disjoint l.leadNeeds o) l.leadUnbounded then Rereads else Driven

||| Whether plan `a`'s lead rereads under no outer side where plan `b`'s does not: a leading scan of bounded visits, or
||| both unbounded and `a`'s needing every relation `b`'s does (so any outer side `a`'s needs miss, `b`'s miss too).
export
leadNoWorse : (rg : JoinRegion {r} ip fv n) -> JoinPlan {r} rg -> JoinPlan {r} rg -> Bool
leadNoWorse rg a b =
  let la = leadOf rg a
      lb = leadOf rg b in
  orB (not la.leadUnbounded) (andB lb.leadUnbounded (subsetOf lb.leadNeeds la.leadNeeds))

||| The class of a join by method `m` of an outer side of growth `go` and rows `outer`, and an inner side of growth
||| `gi` and rows `inner`, probed or not by the outer side's rows, led as `lead` says. Monotone in `go` and `gi` for
||| every fixed method, probe mode, lead and rows classes (PlanSearchTest checks every case), which the frontier's
||| dominance rests on. A probed inner side under unbounded outer rows whose lead rereads unbounded rows for every
||| outer row is |outer| x N, super-linear, however output-sensitive the inner side is alone.
export
joinGrowthOf : JoinMethod -> ProbeMode -> InnerLead -> (outer : RowsClass) -> (inner : RowsClass) -> Growth -> Growth -> Growth
joinGrowthOf HashJoin _ _ _ _ go gi = maxGrowth go gi
joinGrowthOf MergeJoinPlain _ _ _ _ go gi = maxGrowth go gi
joinGrowthOf MergeJoinMaterialize _ _ _ _ go gi = maxGrowth go gi
joinGrowthOf _ _ _ BoundedRows _ go gi = maxGrowth go gi
joinGrowthOf _ Probed Rereads UnboundedRows _ _ _ = OSuperLinear
joinGrowthOf _ Probed Driven UnboundedRows _ go gi =
  if growthRank gi >= growthRank OFullScan then OSuperLinear
  else if growthRank go <= growthRank OOutputSeek then maxGrowth OOutputSeek (maxGrowth go gi)
  else maxGrowth go (if growthRank gi >= growthRank OLogSeek then ONLogN else gi)
joinGrowthOf m NotProbed _ UnboundedRows BoundedRows go gi =
  if orB (m == NestedLoopMaterialize) (growthRank gi <= growthRank OOutputSeek) then maxGrowth go gi else OSuperLinear
joinGrowthOf _ NotProbed _ UnboundedRows UnboundedRows _ _ = OSuperLinear

joinGrowth : {0 rg : JoinRegion {r} ip fv n} -> JoinMethod -> ProbeMode -> Cand {r} rg -> Cand {r} rg -> Growth
joinGrowth m probed o i =
  let ld = if andB (disjoint i.lead.leadNeeds o.rels) i.lead.leadUnbounded then Rereads else Driven in
  joinGrowthOf m probed ld (rowsClass o.rows) (rowsClass i.rows) o.cost.growth i.cost.growth

materializes : JoinMethod -> Nat
materializes HashJoin = 1
materializes NestedLoopMaterialize = 1
materializes NestedLoopMemoize = 1
materializes MergeJoinMaterialize = 1
materializes _ = 0

||| Join-method preference rank given outer and inner row classes: when either side is bounded (e.g. a KeySeek
||| `atMost 1` probe on the outer or inner side), prefer `NestedLoopPlain` so an O(1) key lookup is never traded for an
||| unbounded prefix scan; when both sides are unbounded, prefer streaming `MergeJoinPlain` over `NestedLoopPlain` when
||| both inputs already arrive ordered on the join key (so PG19 runs one linear pass instead of risking an
||| unparameterized O(N^2) rescan).
joinMethodCost : RowsClass -> RowsClass -> JoinMethod -> Nat
joinMethodCost UnboundedRows UnboundedRows MergeJoinPlain = 1
joinMethodCost UnboundedRows UnboundedRows HashJoin = 2
joinMethodCost UnboundedRows UnboundedRows NestedLoopPlain = 3
joinMethodCost UnboundedRows UnboundedRows NestedLoopMemoize = 4
joinMethodCost UnboundedRows UnboundedRows NestedLoopMaterialize = 5
joinMethodCost UnboundedRows UnboundedRows MergeJoinMaterialize = 6
joinMethodCost _ _ NestedLoopPlain = 0
joinMethodCost _ _ HashJoin = 1
joinMethodCost _ _ MergeJoinPlain = 2
joinMethodCost _ _ NestedLoopMemoize = 3
joinMethodCost _ _ NestedLoopMaterialize = 4
joinMethodCost _ _ MergeJoinMaterialize = 5

joinCost : {0 rg : JoinRegion {r} ip fv n} -> PlanKey -> JoinMethod -> JoinShape -> ProbeMode -> CardBound -> Cand {r} rg -> Cand {r} rg -> PlanCost
joinCost pk m sh probed rows o i =
  MkPlanCost
    (joinGrowth m probed o i)
    (largerBound rows (largerBound o.cost.worstRows i.cost.worstRows))
    (worseUnboundedEq o.cost.minUnboundedEq i.cost.minUnboundedEq)
    (addWork o.cost.work (innerWork m))
    (o.cost.unboundedOuters + i.cost.unboundedOuters + (if isBounded o.rows then 0 else 1))
    (o.cost.unboundedPasses + i.cost.unboundedPasses + (if andB (m == HashJoin) (not (isBounded i.rows)) then 1 else 0))
    (o.cost.cappedWork + i.cost.cappedWork + (if isConstantBound o.rows then o.rows.factor else 0))
    (o.cost.heapFetches + i.cost.heapFetches)
    (o.cost.materializations + i.cost.materializations + materializes m + (if madeUnique sh then 1 else 0))
    (o.cost.methodRank + i.cost.methodRank + joinMethodCost (rowsClass o.rows) (rowsClass i.rows) m)
    pk
  where
    -- the rows the inner side visits under this join: once per outer row for a plain or memoized nested loop (a
    -- memoized one at most so often), once into a materialization the outer rows then scan, once for a hash or merge join
    innerWork : JoinMethod -> Work
    innerWork NestedLoopPlain = timesWork o.sized i.cost.work
    innerWork NestedLoopMemoize = timesWork o.sized i.cost.work
    innerWork NestedLoopMaterialize = addWork i.cost.work (oneWork (timesMonomial o.sized i.sized))
    innerWork _ = i.cost.work

ascending : List (ColRef n) -> List (SortKey n)
ascending = map (\c => MkSortKey (SortColumn c) SortAsc)

||| A join shape the edges between `o` (outer) and `i` (inner) admit, with the predicates it applies and the relations
||| it consumes. A semijoin or antijoin runs only with its whole inner side as the join's inner side; a semijoin whose
||| predicate is exactly its keys may also run as an inner join over its inner side made unique, on either side.
record Shaped {0 r : Roster} (n : Nat) where
  constructor MkShaped
  shape : JoinShape
  preds : List (PredRef r)
  consumes : RelSet n

shapes : JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> List (Shaped {r} n)
shapes rg so si =
  let s = union so si
      conn = filter (\e => crosses e so si) rg.edges
      applied = concatMap (\e => edgePreds e)
                  (filter (\e => let es = union e.left e.right
                                 in andB (e.kind == JoinInner)
                                      (andB (subsetOf es s) (andB (not (subsetOf es so)) (not (subsetOf es si)))))
                          rg.edges)
   in case filter (\e => not (e.kind == JoinInner)) conn of
        [] => if isNil conn then [] else [MkShaped ShapeInner applied noRels]
        [e] =>
          let ps = edgePreds e ++ applied
              uniqueOk = andB (e.kind == JoinSemi) (andB (hasEquiKeys e) (isNil applied))
              direct = if andB (e.right == si) (subsetOf e.left so)
                         then [MkShaped (if e.kind == JoinSemi then ShapeSemi else ShapeAnti) ps e.right]
                              ++ (if uniqueOk then [MkShaped ShapeSemiUniqueInner ps e.right] else [])
                         else []
              swapped = if andB uniqueOk (andB (e.right == so) (subsetOf e.left si))
                          then [MkShaped ShapeSemiUniqueOuter ps e.right]
                          else []
           in direct ++ swapped
        _ => []

-- Build a joined candidate using an already-computed (or memoized) cardinality bound `rows`.
joinWithRows : {0 rg : JoinRegion {r} ip fv n} -> CardBound -> JoinMethod -> Shaped {r} n -> Cand {r} rg -> Cand {r} rg -> Cand {r} rg
joinWithRows rows m sh o i =
  let s = union o.rels i.rels
      probed = if disjoint i.params o.rels then NotProbed else Probed
      params = without (union o.params i.params) s
      consumed = union (union o.consumed i.consumed) sh.consumes
      outRels = case sh.shape of
                  ShapeInner => union o.outRels i.outRels
                  ShapeSemiUniqueOuter => i.outRels
                  _ => o.outRels
      plan = Join m sh.shape sh.preds o.plan i.plan
      (ord, om) = case (m, sh.shape) of
                    (HashJoin, _) => (the (List (SortKey n)) [], the Integer 0)
                    (_, ShapeSemiUniqueOuter) => (the (List (SortKey n)) [], the Integer 0)
                    _ => (o.ordering, o.ordMask)
      pk = JoinKey (methodCost m) (shapeCode sh.shape) o.planKey i.planKey
      sz = sizedOf sh.shape
      c = joinCost pk m sh.shape probed rows o i
   in MkCand plan s params consumed outRels rows sz (hashSizes sz.sizes) (sizedMaskOf sz.sizes) ord om False False o.lead pk (growthRank c.growth) (workSigOf c.work) c (o.fenceChoice ++ i.fenceChoice)
  where
    -- its rows over the work's sizes: an inner join's both sides' (each inner row per outer row, or the product of
    -- two independent sides); a semijoin's or antijoin's outer side's (its inner side only filters); a semijoin run
    -- over its outer side made unique, its inner side's
    sizedOf : JoinShape -> Monomial
    sizedOf ShapeInner = timesMonomial o.sized i.sized
    sizedOf ShapeSemiUniqueOuter = i.sized
    sizedOf _ = o.sized

||| The candidate joining `o` (outer) to `i` (inner) by method `m` in shape `sh`.
joinWith : (rg : JoinRegion {r} ip fv n) -> JoinMethod -> Shaped {r} n -> Cand {r} rg -> Cand {r} rg -> Cand {r} rg
joinWith rg m sh o i =
  let s = union o.rels i.rels
      params = without (union o.params i.params) s
      consumed = union (union o.consumed i.consumed) sh.consumes
   in joinWithRows (rowsOfCand rg s params consumed) m sh o i

||| The candidate of a given join plan under fence choice `choice`, computed afresh by the same rules the enumeration
||| used: Plan.Select takes a chosen plan's rows, order and cost from here, never from the enumeration's copy.
export
candOf : (rg : JoinRegion {r} ip fv n) -> Vect fv (List PlanCost) -> List (Nat, Nat) -> JoinPlan {r} rg -> Lookup (Cand {r} rg)
candOf {r} rg fenceAlts choice (Scan i k) = case filter chosen (leafCand rg [] fenceAlts i k) of
  [c] => Found c
  _ => Missing
  where
    chosen : Cand {r} rg -> Bool
    chosen c = all (\fj => elem fj choice) c.fenceChoice
candOf {r} rg fenceAlts choice (Join m sh ps o i) =
  case (candOf rg fenceAlts choice o, candOf rg fenceAlts choice i) of
    (Found co, Found ci) => Found (joinWith rg m (MkShaped sh ps (consumesOf sh co ci)) co ci)
    _ => Missing
  where
    consumesOf : JoinShape -> Cand {r} rg -> Cand {r} rg -> RelSet n
    consumesOf ShapeInner _ _ = noRels
    consumesOf ShapeSemiUniqueOuter co _ = co.rels
    consumesOf _ _ ci = ci.rels

-- ---------------------------------------------------------------------------------------------------------------
-- The table.

||| The orders worth keeping a costlier plan for: the statement's wanted order and each merge join key's order.
export
interestingOrders : JoinRegion {r} ip fv n -> List (List (SortKey n))
interestingOrders rg =
  (if isNil rg.want then [] else [rg.want])
  ++ concatMap (\e => case e.equi of
                        HasEquiKeys ks => [ascending (map (.keyLeft) (forget ks)), ascending (map (.keyRight) (forget ks))]
                        NoEquiKeys => []) rg.edges

-- Lexicographic comparison of the six tie-breaking counts without intermediate list allocation.
export
compareCostTail : PlanCost -> PlanCost -> Ordering
compareCostTail x y =
  thenCompare (compare x.unboundedOuters y.unboundedOuters)
    (thenCompare (compare x.unboundedPasses y.unboundedPasses)
      (thenCompare (compare x.cappedWork y.cappedWork)
        (thenCompare (compare x.heapFetches y.heapFetches)
          (thenCompare (compare x.materializations y.materializations)
            (compare x.methodRank y.methodRank)))))

||| Cost `x` dominates cost `y` (of a plan `x`'s plan substitutes for): in every parent context the parent over `a` costs no more at the root.
||| Growth, worst rows and worst unbounded scan selectivity are combined by monotone maxima (joinGrowthOf, checked case by case in PlanSearchTest,
||| largerBound under compareBound, and worseUnboundedEq under compareUnboundedEq), so `a` must be no worse in each; the work is combined by adding the parent's own
||| and multiplying by a side's rows over the work's sizes (Cand.sized, which `dominates` holds not above), so `a`'s less work
||| (workOrder below) dominates, and more never; work the sizes leave apart (workOrder apart, or the same) falls to the
||| order below, as every cost did before the work, so the frontier keeps no more plans than that order keeps; the counts (unbounded outers, passes, capped work,
||| heap fetches, materializations, method rank) are combined by adding the parent's own, which depend only on facts
||| `substitutes` fixes, and lexicographic order on them is invariant under adding one vector to both, so `a` must be no
||| worse lexicographically. The root first drops every plan another outranks (Plan.Node.leastPlan: class, worst rows,
||| unbounded selectivity, work), then compares class, worst rows, unbounded selectivity, the counts and the structural code, so `a` is no worse there. Where the
||| counts are equal the code must be no greater too, even when growth or worst rows are strictly better: a parent's
||| maxima can erase that advantage and leave the root to the code (prefix-free, so a parent's code orders as its
||| children's do).
export
costDominates : PlanCost -> PlanCost -> Bool
costDominates x y =
  if growthRank x.growth > growthRank y.growth then False
  else if compareBound x.worstRows y.worstRows == GT then False
  else if compareUnboundedEq x.minUnboundedEq y.minUnboundedEq == GT then False
  else case workDomCheck x.work y.work of
    WorkDomBelow => True
    WorkDomNot => False
    WorkDomSame => case compareCostTail x y of
      LT => True
      GT => False
      EQ => not (compareKey x.tieBreak y.tieBreak == GT)

-- Within one (params, consumed) bucket, `a` substitutes for `b` iff its cached order mask is a superset, its
-- restorability is at least as good, and its cached lead is no worse. Uses lazy `&&`/`||` to short-circuit.
substitutesInBucket : {0 rg : JoinRegion {r} ip fv n} -> Cand {r} rg -> Cand {r} rg -> Bool
substitutesInBucket a b =
  ((b.ordMask .&. a.ordMask) == b.ordMask)
    && ((not b.restorable) || a.restorable)
    && ((not a.lead.leadUnbounded) || (b.lead.leadUnbounded && subsetOf b.lead.leadNeeds a.lead.leadNeeds))

dominates : {0 rg : JoinRegion {r} ip fv n} -> Cand {r} rg -> Cand {r} rg -> Bool
dominates a b =
  if a.growthR > b.growthR then False
  else if a.sized.deg > b.sized.deg then False
  else if not (workSigCanDom a.workSig b.workSig) then False
  else if a.sized.deg == b.sized.deg && (a.sizedHash /= b.sizedHash || a.sized.count > b.sized.count) then False
  else if compareBound a.cost.worstRows b.cost.worstRows == GT then False
  else if compareUnboundedEq a.cost.minUnboundedEq b.cost.minUnboundedEq == GT then False
  else if a.sized.deg == b.sized.deg && not (eqDegreeList a.sized.sizes b.sized.sizes) then False
  else if a.sized.deg < b.sized.deg && not (properSub a.sized.sizes b.sized.sizes) then False
  else case workDomCheck a.cost.work b.cost.work of
    WorkDomBelow => True
    WorkDomNot => False
    WorkDomSame => case compareCostTail a.cost b.cost of
      LT => True
      GT => False
      EQ => not (compareKey a.cost.tieBreak b.cost.tieBreak == GT)

-- Dominance check specialized for candidates already known to share `(sized.deg, sizedHash)`.
dominatesSameDeg : {0 rg : JoinRegion {r} ip fv n} -> Cand {r} rg -> Cand {r} rg -> Bool
dominatesSameDeg a b =
  if a.growthR > b.growthR then False
  else if a.sized.count > b.sized.count then False
  else if not (workSigCanDom a.workSig b.workSig) then False
  else if compareBound a.cost.worstRows b.cost.worstRows == GT then False
  else if compareUnboundedEq a.cost.minUnboundedEq b.cost.minUnboundedEq == GT then False
  else if not (eqDegreeList a.sized.sizes b.sized.sizes) then False
  else case workDomCheck a.cost.work b.cost.work of
    WorkDomBelow => True
    WorkDomNot => False
    WorkDomSame => case compareCostTail a.cost b.cost of
      LT => True
      GT => False
      EQ => not (compareKey a.cost.tieBreak b.cost.tieBreak == GT)

-- Dominance check specialized for `a.sized.deg < b.sized.deg`.
dominatesSmallerDeg : {0 rg : JoinRegion {r} ip fv n} -> Cand {r} rg -> Cand {r} rg -> Bool
dominatesSmallerDeg a b =
  if a.growthR > b.growthR then False
  else if prim__fxand a.sizedMask b.sizedMask /= a.sizedMask then False
  else if not (workSigCanDom a.workSig b.workSig) then False
  else if compareBound a.cost.worstRows b.cost.worstRows == GT then False
  else if compareUnboundedEq a.cost.minUnboundedEq b.cost.minUnboundedEq == GT then False
  else if not (properSub a.sized.sizes b.sized.sizes) then False
  else case workDomCheck a.cost.work b.cost.work of
    WorkDomBelow => True
    WorkDomNot => False
    WorkDomSame => case compareCostTail a.cost b.cost of
      LT => True
      GT => False
      EQ => not (compareKey a.cost.tieBreak b.cost.tieBreak == GT)

-- Single-pass antichain maintenance with lazy short-circuiting for small regions (n < 5) and multi-alternative fences,
-- preserving exact list order and avoiding map overhead on tiny frontiers.
keepBestInBucket : {0 rg : JoinRegion {r} ip fv n} -> List (Cand {r} rg) -> Cand {r} rg -> List (Cand {r} rg)
keepBestInBucket cs c = go cs []
  where
    go : List (Cand {r} rg) -> List (Cand {r} rg) -> List (Cand {r} rg)
    go [] acc = c :: acc
    go (d :: ds) acc =
      if substitutesInBucket d c && dominates d c then cs
      else if substitutesInBucket c d && dominates c d then go ds acc
      else go ds (d :: acc)

-- Antichain bucket partitioned by `(sized.deg, sizedHash)` with per-hash `(andMask, orMask)` bitmask bounding boxes
-- and zero-allocation `reduceMap` traversals so cross-degree checks skip incompatible `sized.sizes` in 1 bitwise op.
DegBucket : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (0 rg : JoinRegion {r} ip fv n) -> Type
DegBucket rg = List (Nat, TotalMap Integer (Int, Int, List (Cand {r} rg)))

szMasksOf : List (Cand {r} rg) -> (Int, Int)
szMasksOf [] = (0, 0)
szMasksOf (x :: xs) =
  foldl (\(am, om), y => (prim__fxand am y.sizedMask, prim__fxior om y.sizedMask)) (x.sizedMask, x.sizedMask) xs

flattenDegBucket : {0 rg : JoinRegion {r} ip fv n} -> DegBucket {r} rg -> List (Cand {r} rg)
flattenDegBucket db = concatMap (\(_, hm) => concatMap (\(_, (_, _, cs)) => cs) (mapToList hm)) db

keepBestInDegBucket : {0 rg : JoinRegion {r} ip fv n} -> DegBucket {r} rg -> Cand {r} rg -> DegBucket {r} rg
keepBestInDegBucket db c =
  let deg = c.sized.deg
      h = c.sizedHash
      cm = c.sizedMask
   in case walk deg h cm db of
        Nothing => db
        Just db' => db'
  where
    insertSame : List (Cand {r} rg) -> List (Cand {r} rg) -> Maybe (List (Cand {r} rg))
    insertSame [] acc = Just (c :: acc)
    insertSame (x :: xs) acc =
      if substitutesInBucket x c && dominatesSameDeg x c then Nothing
      else if substitutesInBucket c x && dominatesSameDeg c x then insertSame xs acc
      else insertSame xs (x :: acc)

    domByHashMap : Int -> TotalMap Integer (Int, Int, List (Cand {r} rg)) -> Bool
    domByHashMap cm hm =
      reduceMap (\hit, _, (am, _, cs) =>
        if hit || prim__fxand am cm /= am then hit
        else any (\x => substitutesInBucket x c && dominatesSmallerDeg x c) cs) False hm

    filterHashMap : Int -> TotalMap Integer (Int, Int, List (Cand {r} rg)) -> TotalMap Integer (Int, Int, List (Cand {r} rg))
    filterHashMap cm hm =
      let hasVictim = reduceMap (\hit, _, (_, om, cs) =>
            if hit || prim__fxand cm om /= cm then hit
            else any (\x => substitutesInBucket c x && dominatesSmallerDeg c x) cs) False hm in
      if not hasVictim then hm
      else reduceMap (\acc, hk, grp@(_, om, cs) =>
             if prim__fxand cm om /= cm then insertMap hk grp acc
             else case filter (\x => not (substitutesInBucket c x && dominatesSmallerDeg c x)) cs of
                    [] => acc
                    kept => let (am', om') = szMasksOf kept in insertMap hk (am', om', kept) acc) emptyMap hm

    filterTail : Int -> DegBucket {r} rg -> DegBucket {r} rg
    filterTail _ [] = []
    filterTail cm ((d, hm) :: rest) =
      let hm' = filterHashMap cm hm
          rest' = filterTail cm rest
       in if mapSize hm' == 0 then rest' else (d, hm') :: rest'

    walk : Nat -> Integer -> Int -> DegBucket {r} rg -> Maybe (DegBucket {r} rg)
    walk deg h cm [] = Just [(deg, singletonMap h (cm, cm, [c]))]
    walk deg h cm ((d, hm) :: rest) = case compare d deg of
      LT =>
        if domByHashMap cm hm then Nothing
        else map ((d, hm) ::) (walk deg h cm rest)
      EQ =>
        let same0 = case lookupMap h hm of { Found (_, _, xs) => xs; Missing => [] } in
        case insertSame same0 [] of
          Nothing => Nothing
          Just same1 =>
            let (am', om') = szMasksOf same1
             in Just ((d, insertMap h (am', om', same1) hm) :: filterTail cm rest)
      GT =>
        Just ((deg, singletonMap h (cm, cm, [c])) :: filterTail cm ((d, hm) :: rest))

-- Root-level minimum-tier filter for `selectBestAlternative` at the final layer (`allRels n`, `params = noRels`):
-- tracks the minimum `(growthRank, worstRows, minUnboundedEq)` tier seen so far plus its lowest-`compareCost`
-- survivor `rbBest`. Any candidate with strictly worse tier cannot win `selectBestCand` nor outrank any candidate
-- in the minimum tier; within the minimum tier, any candidate `costDominates`-ed by `rbBest` is dropped in O(1).
record RootEntry {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} {0 fv, n : Nat} (0 rg : JoinRegion {r} ip fv n) where
  constructor MkRootEntry
  reCand : Cand {r} rg
  reCost : PlanCost
  reGrowthR : Nat
  reWorkSig : WorkSig

record RootBest {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} {0 fv, n : Nat} (0 rg : JoinRegion {r} ip fv n) where
  constructor MkRootBest
  rbBest : RootEntry {r} rg
  rbAll : List (Cand {r} rg)

compareTier : Nat -> CardBound -> Maybe Nat -> Nat -> CardBound -> Maybe Nat -> Ordering
compareTier g1 w1 m1 g2 w2 m2 =
  case compare g1 g2 of
    EQ => case compareBound w1 w2 of
      EQ => compareUnboundedEq m1 m2
      o => o
    o => o

rootFinishCost : {0 rg : JoinRegion {r} ip fv n} -> Bool -> Cand {r} rg -> PlanCost
rootFinishCost hasWant c =
  if not hasWant || (c.ordMask .&. 1) /= 0 then c.cost
  else
    let sg = if isBounded c.rows then c.cost.growth
             else if growthRank c.cost.growth <= growthRank OOutputSeek then OOutputSeek else maxGrowth c.cost.growth ONLogN in
    { growth := sg
    , unboundedPasses := if isBounded c.rows then c.cost.unboundedPasses else S c.cost.unboundedPasses
    , materializations := S c.cost.materializations } c.cost

rootDominates : RootEntry {r} rg -> RootEntry {r} rg -> Bool
rootDominates a b =
  if a.reGrowthR > b.reGrowthR then False
  else if not (workSigCanDom a.reWorkSig b.reWorkSig) then False
  else if compareBound a.reCost.worstRows b.reCost.worstRows == GT then False
  else if compareUnboundedEq a.reCost.minUnboundedEq b.reCost.minUnboundedEq == GT then False
  else case workDomCheck a.reCost.work b.reCost.work of
    WorkDomBelow => True
    WorkDomNot => False
    WorkDomSame => case compareCostTail a.reCost b.reCost of
      LT => True
      GT => False
      EQ => not (compareKey a.reCost.tieBreak b.reCost.tieBreak == GT)

keepBestInRoot : {0 rg : JoinRegion {r} ip fv n} -> Bool -> Maybe (RootBest {r} rg) -> Cand {r} rg -> Maybe (RootBest {r} rg)
keepBestInRoot hasWant Nothing c =
  let fc = rootFinishCost hasWant c
      e = MkRootEntry c fc (growthRank fc.growth) c.workSig
   in Just (MkRootBest e [c])
keepBestInRoot hasWant rb@(Just (MkRootBest best xs)) c =
  let fc = rootFinishCost hasWant c
      g = growthRank fc.growth in
  case compareTier g fc.worstRows fc.minUnboundedEq best.reGrowthR best.reCost.worstRows best.reCost.minUnboundedEq of
    GT => rb
    LT =>
      let e = MkRootEntry c fc g c.workSig
       in Just (MkRootBest e [c])
    EQ =>
      let e = MkRootEntry c fc g c.workSig in
      if rootDominates best e then rb
      else if compareCost fc best.reCost == LT then Just (MkRootBest e (c :: xs))
      else Just (MkRootBest best (c :: xs))

flattenRootBest : {0 rg : JoinRegion {r} ip fv n} -> Maybe (RootBest {r} rg) -> List (Cand {r} rg)
flattenRootBest Nothing = []
flattenRootBest (Just rb) = rb.rbAll

data BucketStore : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (0 rg : JoinRegion {r} ip fv n) -> Type where
  SmallBucket : List (Cand {r} rg) -> BucketStore rg
  LargeBucket : DegBucket {r} rg -> BucketStore rg
  RootBucket : Maybe (RootBest {r} rg) -> Bool -> BucketStore rg

keepBestInStore : {0 rg : JoinRegion {r} ip fv n} -> BucketStore {r} rg -> Cand {r} rg -> BucketStore {r} rg
keepBestInStore (SmallBucket cs) c = SmallBucket (keepBestInBucket cs c)
keepBestInStore (LargeBucket db) c = LargeBucket (keepBestInDegBucket db c)
keepBestInStore (RootBucket rb hasWant) c = RootBucket (keepBestInRoot hasWant rb c) hasWant

flattenStore : {0 rg : JoinRegion {r} ip fv n} -> BucketStore {r} rg -> List (Cand {r} rg)
flattenStore (SmallBucket cs) = cs
flattenStore (LargeBucket db) = flattenDegBucket db
flattenStore (RootBucket rb _) = flattenRootBest rb

-- Frontier for one subset, bucketed by `(params, consumed)`.
BucketTable : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> (0 rg : JoinRegion {r} ip fv n) -> Type
BucketTable rg = TotalMap Integer (TotalMap Integer (BucketStore {r} rg))

insertCand : {0 rg : JoinRegion {r} ip fv n} -> BucketStore {r} rg -> BucketTable {r} rg -> Cand {r} rg -> BucketTable {r} rg
insertCand emptyStore bt c =
  let pk = setKey c.params
      ck = setKey c.consumed
      inner = findOr emptyMap pk bt
      store = findOr emptyStore ck inner
   in insertMap pk (insertMap ck (keepBestInStore store c) inner) bt

flattenBuckets : {0 rg : JoinRegion {r} ip fv n} -> BucketTable {r} rg -> List (Cand {r} rg)
flattenBuckets bt = concatMap (\(_, inner) => concatMap (\(_, st) => flattenStore st) (mapToList inner)) (mapToList bt)

-- Precomputed per-edge bitmasks, predicates, and equi-join key sort orders built once per region for `combinePair`,
-- replacing 7 repeated `rg.edges` walks and repeated `ascending (map ...)` allocations per csg-cmp pair with 1 pass.
record PreEdge {0 r : Roster} (n : Nat) where
  constructor MkPreEdge
  peKind : JoinType
  peIsInner : Bool
  peLeft : RelSet n
  peRight : RelSet n
  peUnion : RelSet n
  pePreds : List (PredRef r)
  peHasEqui : Bool
  peEquiLR : Maybe (List (SortKey n), List (SortKey n))
  peEquiRL : Maybe (List (SortKey n), List (SortKey n))
  peLatLeft : RelSet n
  peLatRight : RelSet n

preEdgeOf : Edge {r} n -> PreEdge {r} n
preEdgeOf e =
  let l = e.left
      rg' = e.right
      k = e.kind
      (hasEq, lr, rl) = case e.equi of
        NoEquiKeys => (False, Nothing, Nothing)
        HasEquiKeys ks =>
          let ls = ascending (map (.keyLeft) (forget ks))
              rs = ascending (map (.keyRight) (forget ks)) in
          (True, Just (ls, rs), Just (rs, ls))
      (latL, latR) = case e of
        LateralEdge _ ll ff => (sideSet ll, sideSet ff)
        _ => (noRels, noRels)
   in MkPreEdge k (k == JoinInner) l rg' (union l rg') (edgePreds e) hasEq lr rl latL latR

-- Non-empty buckets of a BucketTable paired with their shared (params, consumed) sets.
bucketList : {0 rg : JoinRegion {r} ip fv n} -> BucketTable {r} rg -> List (RelSet n, RelSet n, List (Cand {r} rg))
bucketList bt =
  concatMap (\(_, inner) =>
    concatMap (\(_, st) => case flattenStore st of
      [] => []
      cs@(c :: _) => [(c.params, c.consumed, cs)]) (mapToList inner)) (mapToList bt)

record PairEdgeInfo {0 r : Roster} (n : Nat) where
  constructor MkPairEdgeInfo
  hasConn : Bool
  nonInners : List (PreEdge {r} n)
  applied : List (PredRef r)
  equi12 : List (List (SortKey n), List (SortKey n))
  equi21 : List (List (SortKey n), List (SortKey n))
  latMask : RelSet n
  testSides : List (RelSet n)

scanPairEdges : RelSet n -> RelSet n -> RelSet n -> List (PreEdge {r} n) -> PairEdgeInfo {r} n
scanPairEdges s1 s2 s es = go es False [] [] [] [] noRels []
  where
    go : List (PreEdge {r} n) -> Bool -> List (PreEdge {r} n) -> List (PredRef r)
      -> List (List (SortKey n), List (SortKey n)) -> List (List (SortKey n), List (SortKey n))
      -> RelSet n -> List (RelSet n) -> PairEdgeInfo {r} n
    go [] hasConn nonInners applied e12 e21 latMask testSides =
      MkPairEdgeInfo hasConn (reverse nonInners) applied e12 e21 latMask testSides
    go (pe :: rest) hasConn nonInners applied e12 e21 latMask testSides =
      if disjoint pe.peUnion s
        then go rest hasConn nonInners applied e12 e21 latMask testSides
        else
          let fwd = subsetOf pe.peLeft s1 && subsetOf pe.peRight s2
              rev = if fwd then False else subsetOf pe.peLeft s2 && subsetOf pe.peRight s1
              cross = fwd || rev
              hasConn' = cross || hasConn
              nonInners' = if cross && not pe.peIsInner then pe :: nonInners else nonInners
              applied' = if pe.peIsInner && subsetOf pe.peUnion s && not (subsetOf pe.peUnion s1) && not (subsetOf pe.peUnion s2)
                           then applied ++ pe.pePreds
                           else applied
              (e12', e21') = if cross
                               then case (fwd, pe.peEquiLR, pe.peEquiRL) of
                                      (True, Just p, Just q) => (p :: e12, q :: e21)
                                      (False, Just p, Just q) => (q :: e12, p :: e21)
                                      _ => (e12, e21)
                               else (e12, e21)
              latMask' = if isNone pe.peLatRight || disjoint pe.peLatRight s then latMask else union pe.peLatLeft latMask
              testSides' = if not pe.peIsInner && subsetOf s pe.peRight then pe.peRight :: testSides else testSides
           in go rest hasConn' nonInners' applied' e12' e21' latMask' testSides'

shapesFromPair : Bool -> List (PreEdge {r} n) -> List (PredRef r) -> RelSet n -> RelSet n -> List (Shaped {r} n)
shapesFromPair hasConn [] applied _ _ = if hasConn then [MkShaped ShapeInner applied noRels] else []
shapesFromPair _ [pe] applied so si =
  let ps = pe.pePreds ++ applied
      uniqueOk = andB (pe.peKind == JoinSemi) (andB pe.peHasEqui (isNil applied))
      direct = if andB (pe.peRight == si) (subsetOf pe.peLeft so)
                 then [MkShaped (if pe.peKind == JoinSemi then ShapeSemi else ShapeAnti) ps pe.peRight]
                      ++ (if uniqueOk then [MkShaped ShapeSemiUniqueInner ps pe.peRight] else [])
                 else []
      swapped = if andB uniqueOk (andB (pe.peRight == so) (subsetOf pe.peLeft si))
                  then [MkShaped ShapeSemiUniqueOuter ps pe.peRight]
                  else []
   in direct ++ swapped
shapesFromPair _ (_ :: _ :: _) _ _ _ = []

||| One csg-cmp pair: every join of its two sides' frozen buckets, both ways round, inserted directly into the
||| current size-layer's bucketed frontier at their union, precomputing per-(s1, s2) shapes, equi-join keys,
||| parameter reachability, and memoized `rg.rowsOf` bounds in a single pass over precomputed edge bitmasks.
combinePair : (rg : JoinRegion {r} ip fv n) -> Bool -> List (PreEdge {r} n) -> BucketStore {r} rg
           -> TotalMap Integer (List (RelSet n, RelSet n, List (Cand {r} rg)))
           -> (TotalMap Integer (BucketTable {r} rg), RowsCache) -> (RelSet n, RelSet n)
           -> (TotalMap Integer (BucketTable {r} rg), RowsCache)
combinePair rg rootOnly preEdges emptyStore frozen (m, rc0) (s1, s2) =
  let b1 = findOr [] (setKey s1) frozen
      b2 = findOr [] (setKey s2) frozen
   in if orB (isNil b1) (isNil b2) then (m, rc0)
      else
        let s = union s1 s2
            info = scanPairEdges s1 s2 s preEdges
            sh12 = shapesFromPair info.hasConn info.nonInners info.applied s1 s2
            sh21 = case info.nonInners of
                     [] => sh12
                     _ => shapesFromPair info.hasConn info.nonInners info.applied s2 s1
            hashOk = not (isNil info.equi12)
            key = setKey s
            bt0 = findOr emptyMap key m
            (bt1, rc1) = if isNil sh12 then (bt0, rc0) else foldDir s1 s2 sh12 info.equi12 hashOk info.latMask info.testSides s b1 b2 (bt0, rc0)
            (bt2, rc2) = if isNil sh21 then (bt1, rc1) else foldDir s2 s1 sh21 info.equi21 hashOk info.latMask info.testSides s b2 b1 (bt1, rc1)
         in (insertMap key bt2 m, rc2)
  where
    reachable : RelSet n -> List (RelSet n) -> RelSet n -> Bool
    reachable latMask testSides params =
      let rest = without params latMask in
      orB (isNone rest) (any (\er => disjoint rest er) testSides)

    foldPairMethods : Bool -> Bool -> List (List (SortKey n), List (SortKey n)) -> RelSet n -> RelSet n -> RelSet n
                   -> CardBound -> Shaped {r} n -> Cand {r} rg -> Cand {r} rg -> BucketStore {r} rg -> BucketStore {r} rg
    foldPairMethods probed hashOk equis s params consumed rows sh o i bkt =
      let outRels = case sh.shape of
                      ShapeInner => union o.outRels i.outRels
                      ShapeSemiUniqueOuter => i.outRels
                      _ => o.outRels
          sz = case sh.shape of
                 ShapeInner => timesMonomial o.sized i.sized
                 ShapeSemiUniqueOuter => i.sized
                 _ => o.sized
          szHash = if rootOnly then 0 else hashSizes sz.sizes
          szMask = if rootOnly then 0
                   else case sh.shape of
                     ShapeInner => prim__fxior o.sizedMask i.sizedMask
                     ShapeSemiUniqueOuter => i.sizedMask
                     _ => o.sizedMask
          (keepOrd, keepOm) = case sh.shape of
                                ShapeSemiUniqueOuter => (the (List (SortKey n)) [], the Integer 0)
                                _ => (o.ordering, o.ordMask)
          shCode = shapeCode sh.shape
          fences = if isNil i.fenceChoice then o.fenceChoice
                   else if isNil o.fenceChoice then i.fenceChoice
                   else o.fenceChoice ++ i.fenceChoice
          baseWorst = largerBound rows (largerBound o.cost.worstRows i.cost.worstRows)
          baseMinEq = worseUnboundedEq o.cost.minUnboundedEq i.cost.minUnboundedEq
          baseOuters = o.cost.unboundedOuters + i.cost.unboundedOuters + (if isBounded o.rows then 0 else 1)
          basePasses = o.cost.unboundedPasses + i.cost.unboundedPasses
          baseCapped = o.cost.cappedWork + i.cost.cappedWork + (if isConstantBound o.rows then o.rows.factor else 0)
          baseHeap = o.cost.heapFetches + i.cost.heapFetches
          baseMats = o.cost.materializations + i.cost.materializations + (if madeUnique sh.shape then 1 else 0)
          baseMethod = o.cost.methodRank + i.cost.methodRank
          oClass = rowsClass o.rows
          iClass = rowsClass i.rows
          ld = if andB (disjoint i.lead.leadNeeds o.rels) i.lead.leadUnbounded then Rereads else Driven
          oIsUnit = o.sized.deg == 0 && o.sized.count == 1
          nlWork = if oIsUnit then addWork o.cost.work i.cost.work
                   else addWork o.cost.work (timesWork o.sized i.cost.work)
          nlWs = workSigOf nlWork
          mk : JoinMethod -> List (SortKey n) -> Integer -> Growth -> Work -> WorkSig -> Nat -> Nat -> Cand {r} rg
          mk m ord om g w ws passes mats =
            let pk = JoinKey (methodCost m) shCode o.planKey i.planKey
                mRank = baseMethod + joinMethodCost oClass iClass m
                cost = MkPlanCost g baseWorst baseMinEq w baseOuters passes baseCapped baseHeap mats mRank pk
             in MkCand (Join m sh.shape sh.preds o.plan i.plan) s params consumed outRels rows sz szHash szMask ord om False False o.lead pk (growthRank g) ws cost fences
       in case probed of
            True =>
              let gNl = joinGrowthOf NestedLoopPlain Probed ld oClass iClass o.cost.growth i.cost.growth
                  b1 = keepBestInStore bkt (mk NestedLoopPlain keepOrd keepOm gNl nlWork nlWs basePasses baseMats)
               in if andB hashOk (subsetOf i.params o.outRels)
                    then let gMem = joinGrowthOf NestedLoopMemoize Probed ld oClass iClass o.cost.growth i.cost.growth
                          in keepBestInStore b1 (mk NestedLoopMemoize keepOrd keepOm gMem nlWork nlWs basePasses (S baseMats))
                    else b1
            False =>
              let gNl = joinGrowthOf NestedLoopPlain NotProbed ld oClass iClass o.cost.growth i.cost.growth
                  b1 = keepBestInStore bkt (mk NestedLoopPlain keepOrd keepOm gNl nlWork nlWs basePasses baseMats)
                  b2 = if i.isMatCte then b1
                       else
                         let gMat = joinGrowthOf NestedLoopMaterialize NotProbed ld oClass iClass o.cost.growth i.cost.growth in
                         if oIsUnit && growthRank gMat >= growthRank gNl then b1
                         else
                           let matTerm = case sh.shape of
                                           ShapeInner => sz
                                           _ => timesMonomial o.sized i.sized
                               matWork = addWork o.cost.work (addWork i.cost.work (oneWork matTerm))
                               matWs = workSigOf matWork
                            in keepBestInStore b1 (mk NestedLoopMaterialize keepOrd keepOm gMat matWork matWs basePasses (S baseMats))
               in if not hashOk then b2
                  else
                    let nonNlWork = if oIsUnit then nlWork else addWork o.cost.work i.cost.work
                        nonNlWs = if oIsUnit then nlWs else workSigOf nonNlWork
                        gMax = maxGrowth o.cost.growth i.cost.growth
                        hashPasses = if isBounded i.rows then basePasses else S basePasses
                        b3 = keepBestInStore b2 (mk HashJoin [] 0 gMax nonNlWork nonNlWs hashPasses (S baseMats))
                        ordered = if o.ordMask == 0 || i.ordMask == 0 then False
                                  else any (\(lk, rk) => andB (isOrderPrefix lk o.ordering) (isOrderPrefix rk i.ordering)) equis
                     in if not ordered then b3
                        else
                          let b4 = keepBestInStore b3 (mk MergeJoinMaterialize keepOrd keepOm gMax nonNlWork nonNlWs basePasses (S baseMats))
                           in if i.restorable
                                then keepBestInStore b4 (mk MergeJoinPlain keepOrd keepOm gMax nonNlWork nonNlWs basePasses baseMats)
                                else b4

    exceedsRoot : BucketStore {r} rg -> Cand {r} rg -> Bool
    exceedsRoot (RootBucket (Just (MkRootBest best _)) _) c =
      compareTier c.growthR c.cost.worstRows c.cost.minUnboundedEq best.reGrowthR best.reCost.worstRows best.reCost.minUnboundedEq == GT
    exceedsRoot _ _ = False

    foldInnerCands : Bool -> Bool -> List (List (SortKey n), List (SortKey n)) -> RelSet n -> RelSet n -> RelSet n
                  -> CardBound -> Shaped {r} n -> Cand {r} rg -> List (Cand {r} rg) -> BucketStore {r} rg -> BucketStore {r} rg
    foldInnerCands _ _ _ _ _ _ _ _ _ [] bkt = bkt
    foldInnerCands probed hashOk equis s params consumed rows sh o (i :: is) bkt =
      if exceedsRoot bkt i
        then foldInnerCands probed hashOk equis s params consumed rows sh o is bkt
        else foldInnerCands probed hashOk equis s params consumed rows sh o is (foldPairMethods probed hashOk equis s params consumed rows sh o i bkt)

    foldOuterCands : Bool -> Bool -> List (List (SortKey n), List (SortKey n)) -> RelSet n -> RelSet n -> RelSet n
                  -> CardBound -> Shaped {r} n -> List (Cand {r} rg) -> List (Cand {r} rg) -> BucketStore {r} rg -> BucketStore {r} rg
    foldOuterCands _ _ _ _ _ _ _ _ [] _ bkt = bkt
    foldOuterCands probed hashOk equis s params consumed rows sh (o :: os) ics bkt =
      if exceedsRoot bkt o
        then foldOuterCands probed hashOk equis s params consumed rows sh os ics bkt
        else foldOuterCands probed hashOk equis s params consumed rows sh os ics (foldInnerCands probed hashOk equis s params consumed rows sh o ics bkt)

    foldShapes : Bool -> Bool -> List (List (SortKey n), List (SortKey n)) -> RelSet n -> RelSet n -> RelSet n -> RelSet n
              -> List (Shaped {r} n) -> List (Cand {r} rg) -> List (Cand {r} rg) -> (BucketTable {r} rg, RowsCache) -> (BucketTable {r} rg, RowsCache)
    foldShapes _ _ _ _ _ _ _ [] _ _ st = st
    foldShapes probed hashOk equis s params oC iC (sh :: shs) ocs ics (bt, rc) =
      if andB (sh.shape == ShapeSemiUniqueInner) probed
        then foldShapes probed hashOk equis s params oC iC shs ocs ics (bt, rc)
        else
          let consumed = union (union oC iC) sh.consumes
              (rows, rc') = lookupRows rg (without s consumed) params rc
              pk = if rootOnly then 0 else setKey params
              ck = if rootOnly then 0 else setKey consumed
              innerMap = findOr emptyMap pk bt
              bkt0 = findOr emptyStore ck innerMap
              bkt1 = foldOuterCands probed hashOk equis s params consumed rows sh ocs ics bkt0
              bt' = insertMap pk (insertMap ck bkt1 innerMap) bt
           in foldShapes probed hashOk equis s params oC iC shs ocs ics (bt', rc')

    foldInnerBuckets : RelSet n -> RelSet n -> List (Shaped {r} n) -> List (List (SortKey n), List (SortKey n)) -> Bool -> RelSet n -> List (RelSet n) -> RelSet n
                    -> (RelSet n, RelSet n, List (Cand {r} rg)) -> List (RelSet n, RelSet n, List (Cand {r} rg))
                    -> (BucketTable {r} rg, RowsCache) -> (BucketTable {r} rg, RowsCache)
    foldInnerBuckets _ _ _ _ _ _ _ _ _ [] st = st
    foldInnerBuckets so si shs equis hashOk latMask testSides s ob@(oP, oC, ocs) ((iP, iC, ics) :: ibs) st =
      let st' = if not (disjoint oP si) then st
                else
                  let params = without (union oP iP) s in
                  if (rootOnly && not (isNone params)) || not (reachable latMask testSides params) then st
                  else foldShapes (not (disjoint iP so)) hashOk equis s params oC iC shs ocs ics st
       in foldInnerBuckets so si shs equis hashOk latMask testSides s ob ibs st'

    foldDir : RelSet n -> RelSet n -> List (Shaped {r} n) -> List (List (SortKey n), List (SortKey n)) -> Bool -> RelSet n -> List (RelSet n) -> RelSet n
           -> List (RelSet n, RelSet n, List (Cand {r} rg)) -> List (RelSet n, RelSet n, List (Cand {r} rg))
           -> (BucketTable {r} rg, RowsCache) -> (BucketTable {r} rg, RowsCache)
    foldDir _ _ _ _ _ _ _ _ [] _ st = st
    foldDir so si shs equis hashOk latMask testSides s (ob :: obs) ibs st =
      foldDir so si shs equis hashOk latMask testSides s obs ibs (foldInnerBuckets so si shs equis hashOk latMask testSides s ob ibs st)

pairSize : {n : Nat} -> (RelSet n, RelSet n) -> Nat
pairSize p = setSize (union (fst p) (snd p))

-- Drop parameterized leaf accesses of a single relation when an unparameterized bounded (<= OOutputSeek) access of
-- the same relation already dominates them on every frontier property: removing parameters only widens legal join
-- orders and can never worsen join growth when the unparameterized access is bounded and at most OOutputSeek.
pruneDominatedParamLeaves : {0 rg : JoinRegion {r} ip fv n} -> List (Cand {r} rg) -> List (Cand {r} rg)
pruneDominatedParamLeaves cs =
  let unparam = filter (\c => isNone c.params && isBounded c.rows && c.growthR <= growthRank OOutputSeek) cs in
  case unparam of
    [] => cs
    _ => filter (\c => isNone c.params || not (any (\u => substitutesInBucket u c && dominates u c) unparam)) cs

-- Stable O(P) bucket grouping of csg-cmp pairs by their union size (at most `n <= 8` layers), preserving the exact
-- relative order within each size layer so each layer reads only frozen smaller-size subsets.
groupedPairsBySize : {n : Nat} -> List (RelSet n, RelSet n) -> List (Nat, List (RelSet n, RelSet n))
groupedPairsBySize ps =
  let grouped = foldl (\m, p => insertWithMap (\_, old => p :: old) (pairSize p) [p] m) emptyMap ps
   in map (\(sz, rev) => (sz, reverse rev)) (mapToList grouped)

dphypFrozenWith : {n : Nat} -> Bool -> (rg : JoinRegion {r} ip fv n) -> Vect fv (List PlanCost) -> TotalMap Integer (List (RelSet n, RelSet n, List (Cand {r} rg)))
dphypFrozenWith {n} useRootFinal rg fenceAlts =
  let ints = interestingOrders rg
      hasMultiFence = any (\alts => case alts of (_ :: _ :: _) => True; _ => False) (toList fenceAlts)
      emptyStore = the (BucketStore {r} rg) (if n >= 5 && not hasMultiFence then LargeBucket [] else SmallBucket [])
      hasWant = not (isNil rg.want)
      (startFrozen, rc0) = foldl (\(m, rc), i =>
                             let (cs, rc1) = leafCandsCached rg ints fenceAlts i rc
                                 bt = foldl (insertCand emptyStore) emptyMap (pruneDominatedParamLeaves cs)
                              in (insertMap (setKey (single i)) (bucketList bt) m, rc1))
                           (emptyMap, emptyMap) (everyRel n)
      preEdges = map preEdgeOf rg.edges
      layers = groupedPairsBySize (csgCmpPairs rg)
   in fst (foldl (runLayer (useRootFinal && not hasMultiFence) hasWant emptyStore preEdges) (startFrozen, rc0) layers)
  where
    runLayer : Bool -> Bool -> BucketStore {r} rg -> List (PreEdge {r} n)
            -> (TotalMap Integer (List (RelSet n, RelSet n, List (Cand {r} rg))), RowsCache)
            -> (Nat, List (RelSet n, RelSet n))
            -> (TotalMap Integer (List (RelSet n, RelSet n, List (Cand {r} rg))), RowsCache)
    runLayer canRootFinal hasWant emptyStore preEdges (frozen, rc) (sz, layerPairs) =
      let isFinalRoot = canRootFinal && sz == n
          store = if isFinalRoot then RootBucket Nothing hasWant else emptyStore
       in if not isFinalRoot && sz >= 5 && length layerPairs >= 16
            then
              let grouped = mapToList (foldl (\m, p => insertWithMap (\_, old => p :: old) (setKey (union (fst p) (snd p))) [p] m) emptyMap layerPairs)
                  doneSubs = parMap (\(_, revPs) =>
                               let (tbl, _) = foldl (combinePair rg False preEdges store frozen) (emptyMap, emptyMap) (Prelude.List.reverse revPs)
                                in mapToList tbl) grouped
                  f1 = foldl (\acc, kbs => foldl (\m, (k, bt) => insertMap k (bucketList bt) m) acc kbs) frozen doneSubs
               in (f1, rc)
            else
              let (layerTables, rc1) = foldl (combinePair rg isFinalRoot preEdges store frozen) (emptyMap, rc) layerPairs
               in (reduceMap (\acc, k, bt => insertMap k (bucketList bt) acc) frozen layerTables, rc1)

||| DPhyp's table over one region of at most eight relations: each connected relation set's frontier, `fenceAlts`
||| holding each fence's frontier of plan costs by fence index.
export
dphypTable : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> TotalMap Integer (List (Cand {r} rg))
dphypTable rg _ fenceAlts =
  mapValues (concatMap (\(_, _, cs) => cs)) (dphypFrozenWith False rg fenceAlts)

||| DPhyp over one region: the frontier of all its relations. A candidate with parameters left is not a plan of the
||| region.
export
dphyp : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> List (Cand {r} rg)
dphyp rg _ fenceAlts =
  concatMap (\(p, _, cs) => if isNone p then cs else []) (findOr [] (setKey (allRels n)) (dphypFrozenWith False rg fenceAlts))

||| DPhyp over one region using O(1) minimum-tier pruning at the final layer (`allRels n`, `params = noRels`) on wide
||| single-alternative-fence regions (`n >= 5 && not hasMultiFence`), preserving the exact `selectBestCand` winner.
export
dphypBest : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> (0 fits : LeNat n Grizzle.Plan.Node.joinProblemCap) -> Vect fv (List PlanCost) -> List (Cand {r} rg)
dphypBest {n} rg _ fenceAlts =
  concatMap (\(p, _, cs) => if isNone p then cs else []) (findOr [] (setKey (allRels n)) (dphypFrozenWith (n >= 5) rg fenceAlts))

-- ---------------------------------------------------------------------------------------------------------------
-- Fences.

||| A cluster of a wide region's relations: one relation, kept in the parent as itself, or several, fenced together.
||| A cluster's relations are the region's own by their type, so no cluster lies past its region.
public export
data Cluster : Nat -> Type where
  Alone : Fin n -> Cluster n
  Together : RelSet n -> Cluster n
  ||| An import whose key another relation's row binds, fenced alone as a lateral probe of its barrier view per row of
  ||| those providers: PostgreSQL keeps a security_barrier view a subquery and pushes no join qual into it (allpaths.c
  ||| set_subquery_pathlist parameterizes a subquery by its lateral references alone), so the key reaches the
  ||| publisher's index only as the fence's own qual, however many rows a probe finds.
  PerRow : Fin n -> Cluster n

||| The relations of a cluster.
export
clusterSet : Cluster n -> RelSet n
clusterSet (Alone i) = single i
clusterSet (Together s) = s
clusterSet (PerRow i) = single i

||| Merge the clusters meeting `touch` into one when the result holds at most `cap` relations.
mergeTouching : {n : Nat} -> Nat -> RelSet n -> List (Cluster n) -> List (Cluster n)
mergeTouching cap touch cs =
  let (hit, rest) = partition (\c => not (disjoint (clusterSet c) touch)) cs
      merged = foldl (\a, b => union a (clusterSet b)) (the (RelSet n) noRels) hit
   in case hit of
        (_ :: _ :: _) => if setSize merged <= cap then Together merged :: rest else cs
        _ => cs

||| An edge is a key edge when one side is one relation whose rows per row of the other are at most one: key and
||| inclusion-dependency chains are clustered first.
isKeyEdge : {n : Nat} -> JoinRegion {r} ip fv n -> Edge {r} n -> Bool
isKeyEdge rg e =
  andB (e.kind == JoinInner)
    (orB (andB (setSize e.right == 1) (one (rg.rowsOf e.right e.left)))
         (andB (setSize e.left == 1) (one (rg.rowsOf e.left e.right))))
  where
    one : CardBound -> Bool
    one b = andB (isConstantBound b) (b.factor <= 1)

||| The position of the first element satisfying `p`.
findFin : (a -> Bool) -> Vect m a -> Lookup (Fin m)
findFin _ [] = Missing
findFin p (x :: xs) = if p x then Found FZ else mapLookup FS (findFin p xs)

||| Why a region could not be fenced: a relation of a materialized fence whose every planned access reads a relation
||| outside the fence (it needs a lateral fence its boundary edges do not admit; never a tested fence's, which keeps
||| every access, buildFence); two exposed columns of one name (an occurrence exposing one column twice); a relation
||| no cluster holds, or a column read inside a fence of a relation
||| outside it (each an internal error: the clusters partition the region, and a fence's edges, accesses and
||| predicates read its own relations); a round over a region past the cap that left it no narrower; a fence whose
||| kept accesses leave one of its relations unreached (no plan of its region reaches it: `reached`).
public export
data FenceRefusal : Type where
  NoAccessInsideFence : Nat -> FenceRefusal
  ||| The fence's relations (by their positions in the region) no access of the fence's reaches.
  FenceUngrounded : List Nat -> FenceRefusal
  ExposedTwice : AttrName -> FenceRefusal
  PositionalNameRefused : Bits32 -> Nat -> FenceRefusal
  UnclusteredRelation : Nat -> FenceRefusal
  OutsideItsCluster : Nat -> FenceRefusal
  FencingStalled : Nat -> FenceRefusal
  FenceTooWide : Nat -> FenceRefusal
  ||| An edge whose relations all landed on one parent relation (an internal error: an edge inside one cluster leaves
  ||| the parent).
  EdgeSidesMet : List Nat -> FenceRefusal
  ||| A `security_barrier` imported view whose index seek depends on another relation could not be isolated into a
  ||| `PerRow` `LATERAL` fence (e.g. touching a semijoin/antijoin or cyclic dependency).
  UnpushedBarrierImport : Nat -> FenceRefusal

||| Where each relation of the region lands in the parent: its cluster's position, one table built once.
landingOf : {n : Nat} -> Vect m (Cluster n) -> Either FenceRefusal (Vect n (Fin m))
landingOf cs =
  traverse (\i => case findFin (\c => member i (clusterSet c)) cs of
                    Found j => Right j
                    Missing => Left (UnclusteredRelation (finToNat i)))
           (Data.Vect.allFins n)

||| The parent's relations a set of the region's meets.
landSet : {m : Nat} -> Vect m (Cluster n) -> RelSet n -> RelSet m
landSet cs s = fromMembers (filter (\j => not (disjoint (clusterSet (index j cs)) s)) (everyRel m))

||| The region's relations a set of the parent's stands for.
expandSet : {m : Nat} -> Vect m (Cluster n) -> RelSet m -> RelSet n
expandSet cs s = foldl union noRels (map (\j => clusterSet (index j cs)) (members s))

||| A renumbering of one region's relations into another's: total (a landing) or refused where a relation has no
||| position (a fence's renumbering of a relation outside it).
Renumber : Nat -> Nat -> Type
Renumber n m = Fin n -> Either FenceRefusal (Fin m)

reCol : Renumber n m -> ColRef n -> Either FenceRefusal (ColRef m)
reCol f c = map (\rg => MkColRef rg c.occurrence c.col) (f c.rel)

reKey : Renumber n m -> SortKey n -> Either FenceRefusal (SortKey m)
reKey f k = case k.term of
  SortColumn c => map (\c' => MkSortKey (SortColumn c') k.dir) (reCol f c)
  SortColumnAs c l => map (\c' => MkSortKey (SortColumnAs c' l) k.dir) (reCol f c)
  SortOutput l => Right (MkSortKey (SortOutput l) k.dir)

reSide : Renumber n m -> (RelSet n -> RelSet m) -> Side n -> Either FenceRefusal (Side m)
reSide f fs s = map (\a => MkSide a (fs s.rest)) (f s.first)

||| An edge's keys renumbered into a region holding the relations `inside`: a key whose class reaches a relation outside
||| them (a fence's provider, its parameter there) is no join clause there, so it is no key; none left, no keys.
reKeys : Renumber n m -> (RelSet n -> RelSet m) -> RelSet n -> EquiKeys n -> Either FenceRefusal (EquiKeys m)
reKeys _ _ _ NoEquiKeys = Right NoEquiKeys
reKeys f fs inside (HasEquiKeys ks) = map keysOf (traverse pairIn (forget ks))
  where
    pairIn : EquiPair n -> Either FenceRefusal (List (EquiPair m))
    pairIn kp = if subsetOf kp.classRels inside
                  then [| (\a, b => [MkEquiPair a b (fs kp.classRels)]) (reCol f kp.keyLeft) (reCol f kp.keyRight) |]
                  else Right []
    keysOf : List (List (EquiPair m)) -> EquiKeys m
    keysOf ps = case concat ps of
      [] => NoEquiKeys
      (p :: more) => HasEquiKeys (p ::: more)

reEdge : Renumber n m -> (RelSet n -> RelSet m) -> RelSet n -> Edge {r} n -> Either FenceRefusal (Edge {r} m)
reEdge f fs inside (InnerEdge l rg p k) = [| InnerEdge (reSide f fs l) (reSide f fs rg) (pure p) (reKeys f fs inside k) |]
reEdge f fs inside (SemiEdge l rg p k) = [| SemiEdge (reSide f fs l) (reSide f fs rg) (pure p) (reKeys f fs inside k) |]
reEdge f fs inside (AntiEdge l rg p k) = [| AntiEdge (reSide f fs l) (reSide f fs rg) (pure p) (reKeys f fs inside k) |]
reEdge f fs _ (LateralEdge k l rg) = [| (\a, b => LateralEdge k a b) (reSide f fs l) (reSide f fs rg) |]
reEdge f fs _ (CrossEdge l rg) = [| CrossEdge (reSide f fs l) (reSide f fs rg) |]

reAccess : (g : Fin a -> Fin b) -> Renumber n m -> (RelSet n -> RelSet m) -> RelSet n -> (src : RelSource {r} a) -> Access {r} ip n src
           -> Either FenceRefusal (Access {r} ip m (liftSource g src))
reAccess g f fs provs src x =
  let notWhole = case scanCoverageFor src x.scan of { ScansWhole => False; ScansBounded => True }
      eqNeeded = case x.needsKind of { NeedsEquality => True; NeedsRangeOnly => False }
      pin' = if andB (not (isNone provs)) (andB (not (disjoint x.needs provs)) (andB notWhole eqNeeded))
               then combineAccessPin x.pin ProviderPin
               else x.pin in
  map (\ord => MkAccess (liftScan g x.scan) (fs x.needs) x.needsKind x.visits ord pin') (traverse (reKey f) x.order)

neTraverse : (a -> Either e b) -> NonEmpty a -> Either e (NonEmpty b)
neTraverse f (MkNonEmpty x xs) = [| MkNonEmpty (f x) (traverse f xs) |]

||| A relation of the region read in another (the parent, or a fence), its accesses renumbered and its source read
||| at the other's fences (`g`, each fence's position there).
reRel : (g : Fin a -> Fin b) -> Renumber n m -> (RelSet n -> RelSet m) -> RelSet n -> (rr : RegionRel {r} ip a n)
        -> NonEmpty (Access {r} ip n rr.source) -> Either FenceRefusal (RegionRel {r} ip b m)
reRel g f fs provs rr as = map (MkRegionRel (liftSource g rr.source) rr.heading rr.columns) (neTraverse (reAccess g f fs provs rr.source) as)

||| A region partitioned: its problem, whose top region has the region's rows kind and output heading (each round
||| builds the parent over the region's own), or the refusal.
public export
data FenceResult : {0 r : Roster} -> {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> JoinRegion {r} ip fv n -> Type where
  Fenced : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> (p : Problem {r} ip) -> (0 kind : p.top.rowsKind = rg.rowsKind) -> (0 out : p.top.output = rg.output) -> FenceResult {r} rg
  FenceRefused : {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 fv, n : Nat} -> {0 rg : JoinRegion {r} ip fv n} -> FenceRefusal -> FenceResult {r} rg

||| One round's parent region, of its own width, reading the fences laid so far (its own `laid` of them), with the
||| region's rows kind and output heading.
record Round {0 r : Roster} {0 s : CheckedSchema} {0 ip : IndexPlan s} (rg : JoinRegion {r} ip fv n) where
  constructor MkRound
  {laid : Nat}
  {width : Nat}
  parent : JoinRegion {r} ip laid width
  0 kind : parent.rowsKind = rg.rowsKind
  0 out : parent.output = rg.output
  fences : Tele (Fence {r} ip) laid

||| A fence's output attributes: each exposed column named by its occurrence and its position in the occurrence's
||| heading, `o<occurrence>_<position>` (as Logical.Typing's binding names, a<atom>_<position>), never by the author's
||| attribute name, so no attribute of any length can push a fence column past PostgreSQL's 63 bytes: a positional name
||| is at most 32 bytes (a 10-digit occurrence, a 20-digit position). Typed by its relation's heading (columns are in the
||| heading's attribute order). A positional name the name rule refuses is an internal error.
exposedAttributes : RegionRel {r} ip fv n -> Either FenceRefusal (List (Attribute r))
exposedAttributes {r} rr =
  traverse (\(j, (col, at)) => named (fst col).occNumber j at) (zip (natsBelow (length rr.columns)) (zip rr.columns rr.heading.attributes))
  where
    named : Bits32 -> Nat -> (Attribute r) -> Either FenceRefusal (Attribute r)
    named occ j at = case identName ("o" ++ show occ ++ "_" ++ show j) of
      IsIdentName u => Right (MkAttribute (Authored u) at.attributeTy)
      NotIdentName _ => Left (PositionalNameRefused occ j)

||| A cluster made a fence: the fence, its relation in the parent, the predicates of the boundary edges a lateral or
||| tested fence applies inside itself (they leave the parent), and the parent's reference edges to the fence at its
||| position there: a lateral fence's to each provider, a tested fence's one test of its providers, a materialized
||| fence's none.
record Built {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (lv : Nat) (m : Nat) where
  constructor MkBuilt
  fence : Fence {r} ip lv
  needs : RelSet m
  visits : CardBound
  pin : AccessPin
  inlined : List (PredRef r)
  reference : Fin m -> List (Edge {r} m)

||| A boundary edge read as a keyed probe from outside: the one relation inside it probes, and the relations outside
||| whose columns bind the probe.
record Probe {0 r : Roster} (n : Nat) where
  constructor MkProbe
  inside : Fin n
  outside : RelSet n
  edge : Edge {r} n

||| An edge that applies something across a cluster's boundary: a predicate (an inner join's, a semijoin's or an
||| antijoin's test) or a lateral reference (a builtin reading the relations below it). A cross edge (Plan.Rel's
||| crossing of components no predicate connects) applies nothing and reads no column, so it bounds no cluster: it has
||| no `Applies`, and a fence's form is decided over the edges that have one alone.
public export
data Applies : Edge {r} n -> Type where
  AppliesInner : Applies (InnerEdge l rg p k)
  AppliesSemi : Applies (SemiEdge l rg p k)
  AppliesAnti : Applies (AntiEdge l rg p k)
  AppliesLateral : Applies (LateralEdge j l rg)

||| What an edge applies across a boundary, where it applies anything.
export
appliesOf : (e : Edge {r} n) -> Lookup (Applies e)
appliesOf (InnerEdge _ _ _ _) = Found AppliesInner
appliesOf (SemiEdge _ _ _ _) = Found AppliesSemi
appliesOf (AntiEdge _ _ _ _) = Found AppliesAnti
appliesOf (LateralEdge _ _ _) = Found AppliesLateral
appliesOf (CrossEdge _ _) = Missing

||| A boundary edge of a cluster: an edge touching the cluster and leaving it, that applies something across it.
public export
record Bounding {0 r : Roster} (n : Nat) where
  constructor MkBounding
  edge : Edge {r} n
  0 applies : Applies edge

||| A cluster's boundary: each edge applying something (Applies) that touches the cluster `c` and leaves it.
export
boundaryOf : RelSet n -> List (Edge {r} n) -> List (Bounding {r} n)
boundaryOf c es = concatMap bounding es
  where
    bounding : Edge {r} n -> List (Bounding {r} n)
    bounding e = let es' = union e.left e.right in
      if andB (not (disjoint es' c)) (not (subsetOf es' c))
        then (case appliesOf e of
                Found a => [MkBounding e a]
                Missing => [])
        else []

||| The relations of a fence's region its own accesses reach: a relation is reached by an access whose needs inside
||| the fence are all reached (its needs outside it were dropped, or are its providers', bound by its reference), so a
||| region every relation of which is reached has a leaf DPhyp starts from and a plan of every relation. Each step
||| reaches at least one more relation or none ever again, so `k` steps reach every one there is.
export
reached : {k : Nat} -> Vect k (RegionRel {r} ip lv k) -> RelSet k
reached rels = go k noRels
  where
    step : RelSet k -> RelSet k
    step s = fromMembers (filter (\i => any (\a => subsetOf a.needs s) (neToList (index i rels).accesses)) (everyRel k))
    go : Nat -> RelSet k -> RelSet k
    go Z s = s
    go (S f) s = go f (step s)

||| How a cluster is fenced: tested, the cluster an existence test's whole inner side (its one boundary edge the test,
||| whose join, outer side and predicate it carries); lateral, every boundary edge a keyed probe from outside; grounded
||| lateral, a non-self-grounded cluster reading static providers outside it while leaving non-probe boundary edges
||| (such as outgoing existence tests or downstream joins) in the parent; or materialized.
data FenceForm : {0 r : Roster} -> Nat -> Type where
  TestedForm : JoinType -> (outer : Side n) -> PredRef r -> FenceForm {r} n
  LateralForm : List1 (Probe {r} n) -> FenceForm {r} n
  GroundedLateralForm : (providers : RelSet n) -> (inlinedEdges : List (Edge {r} n)) -> FenceForm {r} n
  MaterializedForm : FenceForm {r} n

||| The cluster `c` as the whole inner side of the existence test `e`, its outer side outside it: the test's join, its
||| outer side and its predicate.
testedBy : RelSet n -> Edge {r} n -> Lookup (JoinType, Side n, PredRef r)
testedBy c (SemiEdge l i p _) = if andB (sideSet i == c) (disjoint (sideSet l) c) then Found (JoinSemi, l, p) else Missing
testedBy c (AntiEdge l i p _) = if andB (sideSet i == c) (disjoint (sideSet l) c) then Found (JoinAnti, l, p) else Missing
testedBy _ _ = Missing

||| A boundary edge's side inside the cluster `c` and its side outside.
probeSide : RelSet n -> Edge {r} n -> (RelSet n, RelSet n)
probeSide c e =
  if andB (subsetOf e.right c) (disjoint e.left c) then (e.right, e.left) else (e.left, e.right)

||| A boundary edge as a lateral fence's probe: an inner edge from outside relations to one relation inside whose rows
||| per binding of the outside side are bounded (a keyed probe per outer row). A provider stays a relation of its own
||| in the parent (never a fence), so no two fences can each be the other's provider.
probeOf : {n : Nat} -> (perRow : Bool) -> JoinRegion {r} ip fv n -> List (Cluster n) -> RelSet n -> Edge {r} n -> Lookup (Probe {r} n)
probeOf perRow rg cs c e =
  let (ins, out) = probeSide c e
   in if andB (e.kind == JoinInner)
           (andB (disjoint out c) (andB (all aloneIn (members out)) (orB perRow (isBounded (rg.rowsOf ins out)))))
        then mapLookup (\i => MkProbe i out e) (onlyMember ins)
        else Missing
  where
    aloneIn : Fin n -> Bool
    aloneIn p = any (\cl => case cl of
                              Alone q => q == p
                              Together _ => False
                              PerRow _ => False) cs

probesOf : List (Lookup a) -> Lookup (List a)
probesOf [] = Found []
probesOf (Missing :: _) = Missing
probesOf (Found x :: xs) = mapLookup (x ::) (probesOf xs)

||| The relations of `c` reached by accesses whose needs outside `c` lie in `prov`: starting from `prov` (bound
||| outside), each step adds every relation of `c` with an access whose needs are all reached. `setSize c` steps reach
||| the full fixpoint.
reachedWith : {n : Nat} -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> RelSet n
reachedWith rg c prov = without (go (setSize c) prov) prov
  where
    step : RelSet n -> RelSet n
    step s = union prov (fromMembers (filter (\i => any (\a => subsetOf a.needs s) (neToList (index i rg.rels).accesses)) (members c)))
    go : Nat -> RelSet n -> RelSet n
    go Z s = s
    go (S f) s = go f (step s)

||| Whether every relation of `c` is reached by accesses needing only `c` and `prov`.
isGroundedWith : {n : Nat} -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> Bool
isGroundedWith rg c prov = reachedWith rg c prov == c

pinnedLevelBool : PinLevel -> Bool
pinnedLevelBool lv = case pinStatus lv of
  IsPinned => True
  IsUnpinned => False

||| Whether relation `i` of `rg` is anchored on its own under the ONE unified `Plan.Node.accessPinLevel` rule
||| evaluated with the caller's exact `PinEnv` and `fenceLvl`: some access of `i` with `needs = noRels` achieves
||| `PinConst` or `PinDyn` (never a whole scan, bare non-key constant filter, `<>`, `OR`, or bare `now()`).
export
isPinnedSeed : {n, fv : Nat} -> PinEnv -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> Fin n -> Bool
isPinnedSeed env fenceLvl rg i =
  let rr = index i rg.rels in
  case rr.source of
    FencedRel sig f =>
      if isLateral sig.kind then False else pinnedLevelBool (fenceLvl f PinUnpinned)
    _ => any (\a => andB (isNone a.needs) (pinnedLevelBool (accessPinLevel env (const PinUnpinned) rr.source a)))
             (neToList rr.accesses)

||| Combined dynamic `AccessPin` of relation `i`'s self-pinned `PinDyn` accesses under `env` (for propagating
||| `AccessPin` onto a materialized fence).
seedPinOf : {n : Nat} -> PinEnv -> JoinRegion {r} ip fv n -> Fin n -> AccessPin
seedPinOf env rg i =
  let rr = index i rg.rels in
  foldl (\acc, a => if andB (isNone a.needs) (accessPinLevel env (const PinUnpinned) rr.source a == PinDyn)
                      then combineAccessPin acc a.pin else acc)
        NoPin (neToList rr.accesses)

||| Highest `PinLevel` achievable by each relation in `c` from providers `prov` under the ONE unified
||| `Plan.Node.regionPinLevelsWith` / `accessPinLevel` fixpoint using the caller's exact `PinEnv` and `fenceLvl`.
pinLevelsIn : {n, fv : Nat} -> PinEnv -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> Vect n PinLevel
pinLevelsIn {n} env fenceLvl rg c prov =
  let seedLvl = if isNone prov
                  then const PinUnpinned
                  else let outer = regionPinLevelsWith env (const PinUnpinned) fenceLvl rg (allRels n) in
                       \j => if member j prov then index j outer else PinUnpinned in
  regionPinLevelsWith env seedLvl fenceLvl rg c

||| Relations of `c` reachable at `PinConst` or `PinDyn` starting from `prov` under `Plan.Node.accessPinLevel`.
export
pinReachedWith : {n, fv : Nat} -> PinEnv -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> RelSet n
pinReachedWith env fenceLvl rg c prov =
  let levels = pinLevelsIn env fenceLvl rg c prov in
  fromMembers (filter (\i => pinnedLevelBool (index i levels)) (members c))

||| Whether cluster `c` is safe to materialize given `prov`: every relation of `c` reaches `PinConst` or `PinDyn`
||| under `Plan.Node.accessPinLevel`.
export
pinGroundedWith : {n, fv : Nat} -> PinEnv -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> Bool
pinGroundedWith env fenceLvl rg c prov =
  let pr = pinReachedWith env fenceLvl rg c prov in
  andB (not (isNone c)) (subsetOf c pr)

reachedFor : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> RelSet n
reachedFor DefaultSeeding _ rg c prov = reachedWith rg c prov
reachedFor (PinSeeding env) fenceLvl rg c prov = pinReachedWith env fenceLvl rg c prov

groundedFor : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n -> Bool
groundedFor DefaultSeeding _ rg c prov = isGroundedWith rg c prov
groundedFor (PinSeeding env) fenceLvl rg c prov = pinGroundedWith env fenceLvl rg c prov

||| Every relation outside `c` that any access of a relation in `c` reads.
readOutsideOf : {n : Nat} -> JoinRegion {r} ip fv n -> RelSet n -> RelSet n
readOutsideOf rg c =
  without (foldl (\acc, i => foldl (\a, x => union a x.needs) acc (neToList (index i rg.rels).accesses))
                 noRels (members c)) c

||| Whether a candidate cluster `s` respects every existence test in `rg`: never mixing part of a test's inner side
||| with relations outside it (either disjoint from `e.right`, a subset of `e.right`, or enclosing the whole test).
respectsTests : {n : Nat} -> JoinRegion {r} ip fv n -> RelSet n -> Bool
respectsTests rg s =
  all (\e => if e.kind == JoinInner then True
             else orB (disjoint s e.right)
                      (orB (subsetOf s e.right) (subsetOf (union e.left e.right) s)))
      rg.edges

||| Whether edge `e` is an enclosing existence test strictly containing cluster `c`: `e` applies at its own wider
||| inner side in the parent, never across `c`'s own boundary.
enclosingTest : RelSet n -> Edge {r} n -> Bool
enclosingTest c e =
  andB (not (e.kind == JoinInner))
       (andB (subsetOf c e.right) (andB (not (c == e.right)) (disjoint c e.left)))

||| A cluster's own boundary edges: every boundary edge except enclosing existence tests that strictly contain `c`.
ownBoundaryOf : RelSet n -> List (Edge {r} n) -> List (Bounding {r} n)
ownBoundaryOf c es = filter (\b => not (enclosingTest c b.edge)) (boundaryOf c es)

||| Whether a cluster of `cl` will be built without lateral providers (kept as itself in the parent, or a pin-grounded
||| materialized CTE): safe to supply rows to a lateral fence in the same round without creating a dependency cycle.
isStaticCluster : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> List (Cluster n) -> Cluster n -> Bool
isStaticCluster _ _ _ _ (Alone _) = True
isStaticCluster _ _ _ _ (PerRow _) = False
isStaticCluster seeding fenceLvl rg cl (Together s) =
  let bs = ownBoundaryOf s rg.edges in
  case bs of
    [] => isGroundedWith rg s noRels
    [b] => if isFound (testedBy s b.edge) then False else materialized bs
    _ => materialized bs
  where
    materialized : List (Bounding {r} n) -> Bool
    materialized bs =
      if not (groundedFor seeding fenceLvl rg s noRels) then False
      else if isBounded (rg.rowsOf s noRels) then True
      else case probesOf (map (\b => probeOf False rg cl s b.edge) bs) of
             Found (p :: ps) =>
               let lProvs = foldl (\acc, x => union acc x.outside) noRels (p :: ps) in
               not (andB (groundedFor seeding fenceLvl rg s lProvs) (subsetOf lProvs (reachedFor seeding fenceLvl rg (without (allRels n) s) noRels)))
             _ => True

||| Outside relations that may supply lateral probes to cluster `c` without escaping any enclosing existence test
||| (`Select.LateralEscapesExists`), reading inside a disjoint existence test, or forming a cycle with any lateral or
||| tested fence of `cl`. Under `PinSeeding`, prefers pin-reached static providers so downstream unpinned tables are not
||| pulled upstream; under `DefaultSeeding`, matches `main`'s original self-grounded provider set.
eligibleProviders : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> List (Cluster n) -> RelSet n -> RelSet n
eligibleProviders seeding fenceLvl rg cl c =
  let staticRels = foldl (\acc, k => if isStaticCluster seeding fenceLvl rg cl k then union acc (clusterSet k) else acc) noRels cl
      outsideStatic = without staticRels c
      enclosing = foldl (\acc, e => if andB (not (e.kind == JoinInner)) (andB (not (disjoint c e.right)) (not (c == e.right)))
                                      then inter acc e.right else acc)
                        (allRels n) rg.edges
      hidden = foldl (\acc, e => if andB (not (e.kind == JoinInner)) (disjoint c e.right)
                                   then union acc e.right else acc)
                     noRels rg.edges
      candAll = without (inter (reachedWith rg outsideStatic noRels) enclosing) (union c hidden)
   in case seeding of
        DefaultSeeding => candAll
        PinSeeding env =>
          let candPin = without (inter (pinReachedWith env fenceLvl rg outsideStatic noRels) enclosing) (union c hidden) in
          if not (isNone candPin) then candPin else candAll

||| Boundary inner and lateral-provider edges into `c` whose outside sides lie in `eligibleProviders`, when those
||| providers ground every relation of `c`: the cluster can then be built as `GroundedLateralForm`, leaving other
||| boundary edges (such as outgoing existence tests or joins to downstream consumers) in the parent.
groundedLateral : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> JoinRegion {r} ip fv n -> List (Cluster n) -> RelSet n -> List (Bounding {r} n)
               -> Lookup (RelSet n, List (Edge {r} n))
groundedLateral seeding fenceLvl rg cl c bs =
  let elig = eligibleProviders seeding fenceLvl rg cl c
      ies = concatMap (pick elig) bs
      provs = foldl (\acc, e => union acc (without (union e.left e.right) c)) noRels ies
   in if andB (not (isNone provs)) (groundedFor seeding fenceLvl rg c provs)
        then Found (provs, ies)
        else Missing
  where
    pick : RelSet n -> Bounding {r} n -> List (Edge {r} n)
    pick elig b = case b.edge of
      InnerEdge _ _ _ _ =>
        let out = without (union b.edge.left b.edge.right) c in
        if andB (not (isNone out)) (subsetOf out elig) then [b.edge] else []
      LateralEdge JoinInner l r =>
        let out = without (sideSet l) c in
        if andB (subsetOf (sideSet r) c) (andB (not (isNone out)) (subsetOf out elig)) then [b.edge] else []
      _ => []

||| How a cluster is built as a fence: ordinary clustering (`NotPerRow`), or a `PerRow` `LATERAL` fence isolating a
||| single `Barriered` import behind its ready upstream providers and boundary `InnerEdge`s (`PerRowFence`).
data PerRowSpec : {0 r : Roster} -> Nat -> Type where
  NotPerRow : PerRowSpec {r} n
  PerRowFence : (providers : RelSet n) -> (inlinedEdges : List (Edge {r} n)) -> PerRowSpec {r} n

||| Fence the cluster of relations `ms` (ascending; `c` as a set) of `r` as the fence after the `lv` laid (the region's own
||| fences at `lift`), named `nm`, its relations landing in the parent at `land`: tested when it is an existence test's
||| whole inner side (its one boundary edge the test), materialized when self-grounded and bounded alone (key-bound),
||| lateral when every boundary edge is a keyed probe from outside, materialized when self-grounded, grounded lateral
||| when static providers outside it ground it via inlined boundary edges, else materialized (which refuses ungrounded
||| clusters via `FenceUngrounded`). A lateral or tested fence's providers are recorded in the parent's relations. A
||| tested fence's providers are its test's outer side and every relation outside it an access of its relations reads, so
||| it keeps every access of every relation (a test's inner side is keyed by its outer row): no relation of it is left
||| without one.
buildFence : {n, m, k, lv, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> PerRowSpec {r} n -> JoinRegion {r} ip fv n -> List (Cluster n) -> Vect m (Cluster n) -> Vect n (Fin m) -> (Fin fv -> Fin lv)
             -> PlanName -> Vect k (Fin n) -> Either FenceRefusal (Built {r} ip lv m)
buildFence {r} seeding fenceLvl perRowSpec rg cl cs land lift nm ms =
  let f = form
      provs = providersOf f
      knd = kindOf f
      inl = inlinedOf f
      fPin = fencePinOf knd in
  case traverse (innerRel f provs) ms of
    Left why => Left why
    Right rels => case the (Either FenceRefusal (as : List (Attribute r) ** HeadingCheck r as)) (map (\as => (as ** mkHeading as)) (map concat (traverse exposedAttributes (shown rels)))) of
     Left why => Left why
     Right (_ ** AttributeTwice name) => Left (ExposedTwice name)
     Right (_ ** HeadingOk heading _) =>
      case ( traverse (reEdge into (restrictTo ms) c) within
           , traverse (\l => map (\j => MkLocalPred l.pred j) (into l.rel)) (filter (\l => member l.rel c) rg.locals)
           , appliedOf f ) of
        (Left why, _, _) => Left why
        (_, Left why, _) => Left why
        (_, _, Left why) => Left why
        (Right inner, Right own, Right (probing, testing)) =>
          let region = MkJoinRegion
                         heading
                         (\s, p => rg.rowsOf (mapSet (\j => index j ms) s) (union (mapSet (\j => index j ms) p) provs))
                         rels (inner ++ testing) (own ++ probing) [] [] [] AllRows BagRows
              exposes = concatMap exposedOf (shown rels)
           in case checkBool (k <= joinProblemCap) of
                IsFalse _ => Left (FenceTooWide k)
                IsTrue fits => case members (without (allRels k) (reached rels)) of
                  -- no plan of the fence's region starts anywhere: refused here, never an empty frontier
                  (u :: us) => Left (FenceUngrounded (map (\j => finToNat (index j ms)) (u :: us)))
                  [] => Right (MkBuilt (MkFence knd nm (RegionBody region fits) exposes) (landSet cs provs)
                                       (rg.rowsOf c provs) fPin inl (referenceOf f provs))
  where
    c : RelSet n
    c = fromMembers (toList ms)

    fencePinOf : FenceKind -> AccessPin
    fencePinOf MaterializedCte = case seeding of
      DefaultSeeding => NoPin
      PinSeeding env =>
        let levels = pinLevelsIn env fenceLvl rg c noRels in
        if andB (not (isNone c)) (all (\i => pinnedLevelBool (index i levels)) (members c))
          then foldl (\acc, i => combineAccessPin acc (seedPinOf env rg i)) NoPin (members c)
          else NoPin
    fencePinOf _ = NoPin

    into : Renumber n k
    into i = case findFin (== i) ms of
      Found j => Right j
      Missing => Left (OutsideItsCluster (finToNat i))

    exposedOf : RegionRel {r} ip lv k -> List (OccId, SqlIdent)
    exposedOf rr = rr.columns

    edgesNow : List (Edge {r} n)
    edgesNow = rg.edges

    within : List (Edge {r} n)
    within = filter (\e => subsetOf (union e.left e.right) c) edgesNow

    -- the relations whose rows the fence's rows are: every one but those on a semijoin's or antijoin's inner side inside
    -- it (read only by its EXISTS or NOT EXISTS, never in the fence's FROM), so it exposes their columns alone
    shown : Vect k (RegionRel {r} ip lv k) -> List (RegionRel {r} ip lv k)
    shown rels = map snd (filter (\ir => not (any (\e => andB (not (e.kind == JoinInner)) (member (fst ir) e.right)) within))
                                 (zip (toList ms) (toList rels)))

    -- the edges applying something across the cluster: a cross edge, applying nothing, never one (boundaryOf), and an
    -- enclosing existence test strictly containing `c` applies at its own wider inner side in the parent, never here
    boundary : List (Bounding {r} n)
    boundary = ownBoundaryOf c edgesNow

    probed : List (Bounding {r} n) -> FenceForm {r} n
    probed es =
      let selfOk = groundedFor seeding fenceLvl rg c noRels in
      if andB selfOk (isBounded (rg.rowsOf c noRels))
        then MaterializedForm
        else case probesOf (map (\b => probeOf False rg cl c b.edge) es) of
               Found (p :: ps) =>
                 let lProvs = foldl (\acc, x => union acc x.outside) noRels (p :: ps) in
                 if andB (groundedFor seeding fenceLvl rg c lProvs) (subsetOf lProvs (reachedFor seeding fenceLvl rg (without (allRels n) c) noRels))
                   then LateralForm (p ::: ps)
                   else fallbackForm selfOk es
               _ => fallbackForm selfOk es
      where
        fallbackForm : Bool -> List (Bounding {r} n) -> FenceForm {r} n
        fallbackForm selfOk bs =
          if selfOk
            then MaterializedForm
            else case groundedLateral seeding fenceLvl rg cl c bs of
                   Found (provs, ies) => GroundedLateralForm provs ies
                   Missing => MaterializedForm

    form : FenceForm {r} n
    form = case perRowSpec of
      PerRowFence provs ies => GroundedLateralForm provs ies
      NotPerRow => case boundary of
        [] => MaterializedForm
        [b] => case testedBy c b.edge of
          Found (j, outer, p) => TestedForm j outer p
          Missing => probed [b]
        es => probed es

    kindOf : FenceForm {r} n -> FenceKind
    kindOf (TestedForm _ _ _) = TestedOffsetZero
    kindOf (LateralForm _) = LateralOffsetZero
    kindOf (GroundedLateralForm _ _) = LateralOffsetZero
    kindOf MaterializedForm = MaterializedCte

    -- every relation outside the cluster an access of its relations reads
    readOutside : RelSet n
    readOutside = readOutsideOf rg c

    providersOf : FenceForm {r} n -> RelSet n
    providersOf (TestedForm _ outer _) = union (sideSet outer) readOutside
    providersOf (LateralForm ps) = foldl (\acc, p => union acc p.outside) noRels (forget ps)
    providersOf (GroundedLateralForm provs _) = provs
    providersOf MaterializedForm = noRels

    inlinedOf : FenceForm {r} n -> List (PredRef r)
    inlinedOf (TestedForm _ _ p) = [p]
    inlinedOf (LateralForm ps) = concatMap (\p => edgePreds p.edge) (forget ps)
    inlinedOf (GroundedLateralForm _ ies) = concatMap edgePreds ies
    inlinedOf MaterializedForm = []

    -- the parent's reference to the fence at its position there
    referenceOf : FenceForm {r} n -> RelSet n -> Fin m -> List (Edge {r} m)
    referenceOf (TestedForm j outer _) provs pos = [LateralEdge j (MkSide (index outer.first land) (landSet cs provs)) (MkSide pos noRels)]
    referenceOf (LateralForm _) provs pos = map (\p => LateralEdge JoinInner (MkSide p noRels) (MkSide pos noRels)) (members (landSet cs provs))
    referenceOf (GroundedLateralForm _ _) provs pos = map (\p => LateralEdge JoinInner (MkSide p noRels) (MkSide pos noRels)) (members (landSet cs provs))
    referenceOf MaterializedForm _ _ = []

    -- whether predicate `p` reads a column of relation `i`
    readsOf : PredRef r -> Fin n -> Bool
    readsOf p i = any (\ro => any (\col => fst col == fst ro) (index i rg.rels).columns) (predReads p.spell)

    -- a tested fence's test, applied inside it over the relations of the fence it reads (every one where it reads none):
    -- on its relation where it reads one, else as an inner edge among them, its outer columns its providers'
    testInside : PredRef r -> Either FenceRefusal (List (LocalPred {r} k), List (Edge {r} k))
    testInside p =
      let reading = filter (\j => readsOf p (index j ms)) (everyRel k) in
      case the (List (Fin k)) (if isNil reading then everyRel k else reading) of
        [] => Left (EdgeSidesMet [p.ord])
        [j] => Right ([MkLocalPred p j], [])
        (j :: j' :: js) => Right ([], [InnerEdge (MkSide j (fromMembers (Data.List1.init (j' ::: js)))) (MkSide (Data.List1.last (j' ::: js)) noRels) p NoEquiKeys])

    -- a boundary edge inlined into a grounded lateral fence: applied on its one relation inside `c`, or as an inner
    -- edge among the relations of `c` it touches
    inlineEdge : Edge {r} n -> Either FenceRefusal (List (LocalPred {r} k), List (Edge {r} k))
    inlineEdge e = case edgePreds e of
      [] => Right ([], [])
      ps => case members (restrictTo ms (union e.left e.right)) of
        [] => Left (EdgeSidesMet (map (.ord) ps))
        [j] => Right (map (\q => MkLocalPred q j) ps, [])
        (j :: j' :: js) =>
          Right ([], map (\q => InnerEdge (MkSide j (fromMembers (Data.List1.init (j' ::: js))))
                                          (MkSide (Data.List1.last (j' ::: js)) noRels) q NoEquiKeys) ps)

    -- the boundary predicates a lateral or tested fence applies inside itself: a lateral fence's on the relation each
    -- probes, a grounded lateral fence's on its touched relations, a tested fence's its test
    appliedOf : FenceForm {r} n -> Either FenceRefusal (List (LocalPred {r} k), List (Edge {r} k))
    appliedOf (TestedForm _ _ p) = testInside p
    appliedOf (LateralForm ps) =
      map (\ls => (concat ls, [])) (traverse (\p => map (\j => map (\q => MkLocalPred q j) (edgePreds p.edge)) (into p.inside))
                                             (forget ps))
    appliedOf (GroundedLateralForm _ ies) =
      map (\ls => (concatMap fst ls, concatMap snd ls)) (traverse inlineEdge ies)
    appliedOf MaterializedForm = Right ([], [])

    keepAccess : RelSet n -> Access {r} ip n source -> Bool
    keepAccess provs a = subsetOf a.needs (union c provs)

    -- Under `PinSeeding env`, keep only accesses admitted by the ONE unified `Plan.Node.accessPinLevel` rule under
    -- the exact `env` and `fenceLvl` for every relation reachable at `PinConst` or `PinDyn`, so DPhyp never chooses
    -- an unpinned scan over a pinned/constant-keyed probe.
    preferPinnedForFence : (src : RelSource {r} fv) -> Fin n -> RelSet n -> List (Access {r} ip n src) -> List (Access {r} ip n src)
    preferPinnedForFence src i provs kept =
      case seeding of
        DefaultSeeding => kept
        PinSeeding env =>
          let levels = pinLevelsIn env fenceLvl rg c provs
              relLvl = \j => index j levels in
          case pinStatus (relLvl i) of
            IsUnpinned => kept
            IsPinned =>
              case filter (\a => pinnedLevelBool (accessPinLevel env relLvl src a)) kept of
                xs@(_ :: _) => xs
                [] => kept

    innerRel : FenceForm {r} n -> RelSet n -> Fin n -> Either FenceRefusal (RegionRel {r} ip lv k)
    innerRel f provs i =
      let rr = index i rg.rels
       in case f of
            TestedForm _ _ _ =>
              case neFromList (preferPinnedForFence rr.source i provs (neToList rr.accesses)) of
                HasElements kept => reRel lift into (restrictTo ms) provs rr kept
                EmptyList => reRel lift into (restrictTo ms) provs rr rr.accesses
            _ => case neFromList (preferPinnedForFence rr.source i provs (filter (keepAccess provs) (neToList rr.accesses))) of
              HasElements kept => reRel lift into (restrictTo ms) provs rr kept
              EmptyList => Left (NoAccessInsideFence (finToNat i))

||| The parent's relations from its clusters `j` onwards, laid after the `start` fences before them: every fence laid
||| (`final` of them, the earlier ones at `liftFrom`), the parent's relations reading them, the predicates lateral
||| fences apply inside themselves, and the lateral reference edges.
record Laid {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (start : Nat) (m : Nat) (j : Nat) where
  constructor MkLaid
  {final : Nat}
  fences : Tele (Fence {r} ip) final
  liftFrom : Fin start -> Fin final
  rels : Vect j (RegionRel {r} ip final m)
  inlined : List (PredRef r)
  lateral : List (Edge {r} m)

||| The parent laid out from its clusters, in order, after the `lv` fences `env` (the region's own at `lift`): a cluster
||| of one relation keeps it (its accesses landed), a larger one becomes the next fence, read by its position.
layClusters : {n, m, fv, lv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> PlanName -> (Fin n -> PerRowSpec {r} n)
              -> (rg : JoinRegion {r} ip fv n) -> List (Cluster n) -> Vect m (Cluster n)
              -> Vect n (Fin m) -> Tele (Fence {r} ip) lv -> (Fin fv -> Fin lv) -> Vect j (Fin m, Cluster n)
              -> Either FenceRefusal (Laid {r} ip lv m j)
layClusters _ _ _ _ _ _ _ _ env _ [] = Right (MkLaid env id [] [] [])
layClusters {j = S k} seeding fenceLvl firstName specOf rg cl cs land env lift ((pos, cluster) :: rest) =
  case cluster of
    Alone i => case layClusters seeding fenceLvl firstName specOf rg cl cs land env lift rest of
      Left why => Left why
      Right l => case reRel (l.liftFrom . lift) (\x => Right (index x land)) (landSet cs) noRels (relAt rg i) (relAt rg i).accesses of
        Left why => Left why
        Right kept => Right (MkLaid l.fences l.liftFrom (kept :: l.rels) l.inlined l.lateral)
    Together s => fenced NotPerRow s
    PerRow i => fenced (specOf i) (single i)
  where
    -- the cluster `s` as the next fence, read by the parent at `pos`: per row of its providers (`PerRowFence`, an
    -- import's probe), or as its form decides (`NotPerRow`)
    fenced : PerRowSpec {r} n -> RelSet n -> Either FenceRefusal (Laid {r} ip lv m (S k))
    fenced prSpec s =
      case buildFence seeding fenceLvl prSpec rg cl cs land lift (MkPlanName (firstName.planNumber + fromInteger (natToInteger lv))) (fromList (members s)) of
        Left why => Left why
        Right b => case layClusters seeding fenceLvl firstName specOf rg cl cs land (env :< b.fence) (weaken . lift) rest of
          Left why => Left why
          Right l =>
            let prel = MkRegionRel (FencedRel (sigOf b.fence) (l.liftFrom last)) (fenceOutput b.fence) b.fence.exposes
                         (MkNonEmpty (MkAccess FencedScan b.needs NeedsEquality b.visits [] b.pin) [])
             in Right (MkLaid l.fences (l.liftFrom . weaken) (prel :: l.rels) (b.inlined ++ l.inlined)
                              (b.reference pos ++ l.lateral))

||| One round over the clusters `cs` of `r`: the region over its clusters, a fence per cluster of two or more
||| relations, the edges inside a cluster and those a lateral fence applies leaving the parent, each lateral fence
||| joined to its providers.
roundOverWith : {n, m, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> PlanName -> (Fin n -> PerRowSpec {r} n)
                -> (rg : JoinRegion {r} ip fv n) -> Tele (Fence {r} ip) fv -> List (Cluster n) -> Vect m (Cluster n)
                -> Either FenceRefusal (Round {r} rg)
roundOverWith {r} seeding fenceLvl firstName specOf rg done cl cs =
  case landingOf cs of
    Left why => Left why
    Right land =>
      case layClusters seeding fenceLvl firstName specOf rg cl cs land done id (zip (Data.Vect.allFins m) cs) of
        Left why => Left why
        Right laid =>
          let landF = \x => Right (index x land)
              kept = filter (\e => andB (not (insideOne e)) (not (any (\p => elem p laid.inlined) (edgePreds e))))
                            rg.edges
           in case (traverse (\e => reEdge landF (landSet cs) (allRels n) e >>= apart) kept, traverse (reKey landF) rg.want) of
                (Left why, _) => Left why
                (_, Left why) => Left why
                (Right landed, Right want) =>
                  Right (MkRound (MkJoinRegion rg.output
                                   (\s, p => rg.rowsOf (expandSet cs s) (expandSet cs p))
                                   laid.rels
                                   (landed ++ laid.lateral)
                                   (map (\l => MkLocalPred l.pred (index l.rel land)) (filter singletonLocal rg.locals))
                                   rg.constants
                                   rg.probes
                                   want rg.limit rg.rowsKind)
                                 Refl Refl laid.fences)
  where
    ||| An edge inside one cluster leaves the parent (its fence applies it).
    insideOne : Edge {r} n -> Bool
    insideOne e = any (\c => case c of
                               Together s => subsetOf (union e.left e.right) s
                               PerRow i => subsetOf (union e.left e.right) (single i)
                               Alone _ => False) cl

    ||| A landed hyperedge whose sides meet in one fence keeps only the right side's relations on the right, so it still
    ||| connects (its predicate is applied where all its relations meet). Symmetric edges (`CrossEdge`, `InnerEdge`) whose
    ||| left side landed inside their right side trim the right side instead; a `CrossEdge` whose two sides landed on the
    ||| same multi-cluster set splits its first cluster from the rest to preserve connectivity with disjoint sides.
    apart : Edge {r} m -> Either FenceRefusal (Edge {r} m)
    apart e = case sideOf (without e.left e.right) of
      Found l => Right (case e of
        InnerEdge _ rg p k => InnerEdge l rg p k
        SemiEdge _ rg p k => SemiEdge l rg p k
        AntiEdge _ rg p k => AntiEdge l rg p k
        LateralEdge k _ rg => LateralEdge k l rg
        CrossEdge _ rg => CrossEdge l rg)
      Missing => case e of
        CrossEdge l _ => case sideOf (without e.right e.left) of
          Found rg => Right (CrossEdge l rg)
          Missing => case sideOf (without e.left (single l.first)) of
            Found rest => Right (CrossEdge (MkSide l.first noRels) rest)
            Missing => Left (EdgeSidesMet [])
        InnerEdge l _ p k => case sideOf (without e.right e.left) of
          Found rg => Right (InnerEdge l rg p k)
          Missing => case sideOf (without e.left (single l.first)) of
            Found rest => Right (InnerEdge (MkSide l.first noRels) rest p NoEquiKeys)
            Missing => Left (EdgeSidesMet (map (.ord) (edgePreds e)))
        _ => Left (EdgeSidesMet (map (.ord) (edgePreds e)))

    singletonLocal : LocalPred {r} n -> Bool
    singletonLocal l = any (\c => case c of
                                    Alone i => i == l.rel
                                    Together _ => False
                                    PerRow _ => False) cl

||| The clusters of a wide region, ordered by their least relations: under `DefaultSeeding` (non-judge reads), keeps
||| `main`'s original self-grounded clustering unchanged; under `PinSeeding env` (delta-bearing writes and write judges),
||| grows pin-grounded clusters first using `env` and `fenceLvl`, then lateral-grounded clusters from pin-reached providers,
||| falling back to unpinned self-grounded clusters only when nothing shrank the region.
clusters : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> Nat -> JoinRegion {r} ip fv n -> List (Cluster n)
clusters seeding fenceLvl cap rg =
  let es = rg.edges
      start = map Alone (everyRel n)
      sides = foldl (\cs, e => if andB (not (e.kind == JoinInner)) (safeTestSide e)
                                 then narrow e.right cs else cs)
                    start es
      keyEs = filter (isKeyEdge rg) es
      innerEs = filter (\e => e.kind == JoinInner) es
      chosen = case seeding of
        DefaultSeeding =>
          let keyed = fixpoint n (\cs => foldl (\acc, e => narrowWhen (\_, s => groundedOk s) (union e.left e.right) acc) cs keyEs) sides
              joined = fixpoint n (\cs => foldl (\acc, e => narrowWhen (\_, s => groundedOk s) (union e.left e.right) acc) cs innerEs) keyed
              absorbed = if length joined < n then joined
                         else fixpoint n (\cs => foldl (\acc, e => if e.kind == JoinInner then acc
                                                                   else narrowWhen (\_, s => groundedOk s) (union e.left e.right) acc)
                                                       cs es) joined in
          if length absorbed < n then absorbed
          else let lk = fixpoint n (\cs => foldl (\acc, e => narrowWhen lateralOk (union e.left e.right) acc) cs keyEs) absorbed in
               fixpoint n (\cs => foldl (\acc, e => narrowWhen lateralOk (union e.left e.right) acc) cs innerEs) lk
        PinSeeding env =>
          let pinKeyed = fixpoint n (\cs => foldl (\acc, e => narrowWhen (\_, s => pinGroundedOk env s) (union e.left e.right) acc) cs keyEs) sides
              pinJoined = fixpoint n (\cs => foldl (\acc, e => narrowWhen (\_, s => pinGroundedOk env s) (union e.left e.right) acc) cs innerEs) pinKeyed
              pinAbsorbed = if length pinJoined <= cap then pinJoined
                            else fixpoint n (\cs => foldl (\acc, e => if e.kind == JoinInner then acc
                                                                      else narrowWhen (\_, s => pinGroundedOk env s) (union e.left e.right) acc)
                                                          cs es) pinJoined
              lateraled = if length pinAbsorbed <= cap then pinAbsorbed
                          else let lk = fixpoint n (\cs => foldl (\acc, e => narrowWhen lateralOk (union e.left e.right) acc) cs keyEs) pinAbsorbed in
                               fixpoint n (\cs => foldl (\acc, e => narrowWhen lateralOk (union e.left e.right) acc) cs innerEs) lk in
          if length lateraled < n then lateraled
          else let fk = fixpoint n (\cs => foldl (\acc, e => narrowWhen (\_, s => groundedOk s) (union e.left e.right) acc) cs keyEs) lateraled
                   fj = fixpoint n (\cs => foldl (\acc, e => narrowWhen (\_, s => groundedOk s) (union e.left e.right) acc) cs innerEs) fk in
               if length fj < n then fj
               else fixpoint n (\cs => foldl (\acc, e => if e.kind == JoinInner then acc
                                                         else narrowWhen (\_, s => groundedOk s) (union e.left e.right) acc)
                                             cs es) fj
      -- Disjoint clusters order by their least members exactly as by their member lists.
      ordered = sortBy (\a, b => compare (members (clusterSet a)) (members (clusterSet b))) chosen
   in if length ordered < n then ordered
      else Together (fromMembers (take cap (everyRel n))) :: map Alone (drop cap (everyRel n))
  where
    -- the clusters `touch` meets merged, while the region is wider than the cap
    narrow : RelSet n -> List (Cluster n) -> List (Cluster n)
    narrow touch cs = if length cs <= cap then cs else mergeTouching cap touch cs

    narrowWhen : (List (Cluster n) -> RelSet n -> Bool) -> RelSet n -> List (Cluster n) -> List (Cluster n)
    narrowWhen allow touch cs =
      let next = narrow touch cs in
      case next of
        (Together merged :: _) => if andB (length next < length cs) (allow next merged) then next else cs
        _ => next

    fixpoint : Nat -> (List (Cluster n) -> List (Cluster n)) -> List (Cluster n) -> List (Cluster n)
    fixpoint Z _ cs = cs
    fixpoint (S f) step cs =
      let cs' = step cs in
      if length cs' < length cs then fixpoint f step cs' else cs

    safeTestSide : Edge {r} n -> Bool
    safeTestSide e =
      let provs = union e.left (readOutsideOf rg e.right) in
      all (\outer => if andB (not (outer.kind == JoinInner))
                             (andB (subsetOf e.right outer.right) (not (e.right == outer.right)))
                       then subsetOf provs outer.right
                       else True)
          rg.edges

    pinGroundedOk : PinEnv -> RelSet n -> Bool
    pinGroundedOk env s = andB (respectsTests rg s) (pinGroundedWith env fenceLvl rg s noRels)

    groundedOk : RelSet n -> Bool
    groundedOk s = andB (respectsTests rg s) (isGroundedWith rg s noRels)

    allValid : List (Cluster n) -> Bool
    allValid cs' = all clusterValid cs'
      where
        clusterValid : Cluster n -> Bool
        clusterValid (Alone _) = True
        clusterValid (PerRow _) = True
        clusterValid (Together t) =
          let bs = ownBoundaryOf t rg.edges in
          case bs of
            [b] => if isFound (testedBy t b.edge) then True
                   else orB (groundedFor seeding fenceLvl rg t noRels) (isFound (groundedLateral seeding fenceLvl rg cs' t bs))
            _ => orB (groundedFor seeding fenceLvl rg t noRels) (isFound (groundedLateral seeding fenceLvl rg cs' t bs))

    lateralOk : List (Cluster n) -> RelSet n -> Bool
    lateralOk cs' s = andB (respectsTests rg s) (allValid cs')

||| One round: the region's clusters fenced (roundOverWith).
fenceRound : {n, fv : Nat} -> FenceSeeding -> (Fin fv -> PinLevel -> PinLevel) -> PlanName -> (rg : JoinRegion {r} ip fv n) -> Tele (Fence {r} ip) fv -> Either FenceRefusal (Round {r} rg)
fenceRound seeding fenceLvl firstName rg done =
  let cl = clusters seeding fenceLvl joinProblemCap rg in roundOverWith seeding fenceLvl firstName (const NotPerRow) rg done cl (fromList cl)

||| Under `PinSeeding env`, keep only accesses admitted by the ONE unified `Plan.Node.accessPinLevel` rule under
||| `env` and `fenceLvl` on every relation reachable at `PinConst` or `PinDyn`, so DPhyp never chooses an unpinned
||| scan over a pinned/constant-keyed probe.
preferPinnedRegion : {w, lv : Nat} -> PinEnv -> (Fin lv -> PinLevel -> PinLevel) -> (rg : JoinRegion {r} ip lv w)
                  -> (rg' : JoinRegion {r} ip lv w ** (rg'.rowsKind = rg.rowsKind, rg'.output = rg.output))
preferPinnedRegion env fenceLvl rg@(MkJoinRegion out rOf rels es ls cs ps wt lim rk) =
  let levels = regionPinLevelsWith env (const PinUnpinned) fenceLvl rg (allRels w)
      relLvl = \j => index j levels
      rels' = map (\i => filterRel relLvl i) (Data.Vect.allFins w) in
  (MkJoinRegion out rOf rels' es ls cs ps wt lim rk ** (Refl, Refl))
  where
    filterRel : (Fin w -> PinLevel) -> Fin w -> RegionRel {r} ip lv w
    filterRel relLvl i =
      let rr = index i rels in
      case pinStatus (relLvl i) of
        IsUnpinned => rr
        IsPinned =>
          case rr.source of
            FencedRel _ _ => rr
            _ => case neFromList (filter (\a => pinnedLevelBool (accessPinLevel env relLvl rr.source a)) (neToList rr.accesses)) of
                   HasElements kept => { accesses := kept } rr
                   EmptyList => rr

||| A region's relations as clusters: each of `probed` fenced alone per row of its providers, every other kept as itself.
importClusters : {n : Nat} -> List (Fin n) -> List (Cluster n)
importClusters probed = map (\i => if elem i probed then PerRow i else Alone i) (everyRel n)

||| Whether relation `i` is a `Barriered` imported view carrying any access whose seek needs another relation.
isBarrieredProbedImport : {n : Nat} -> JoinRegion {r} ip fv n -> Fin n -> Bool
isBarrieredProbedImport rg i = case (index i rg.rels).source of
  ImportView _ _ _ _ Barriered => any (\a => not (isNone a.needs)) (neToList (index i rg.rels).accesses)
  _ => False

||| First `Barriered` imported view in `rg` that still has an access needing another relation.
unpushedBarrierImport : {n : Nat} -> JoinRegion {r} ip fv n -> Lookup (Fin n)
unpushedBarrierImport rg = findFirst (isBarrieredProbedImport rg) (everyRel n)

||| For a `Barriered` imported view `i`, find either:
||| 1. a single enclosing `SemiEdge`/`AntiEdge` whose whole inner side is `single i` (`TestedForm` / `TestedOffsetZero`
|||    fence, returning `NotPerRow` so `buildFence` puts the test inside `NOT EXISTS/EXISTS (SELECT ... OFFSET 0)`,
|||    allowing PG 19 to push outer `Param` key equalities across `security_barrier`), or
||| 2. a ready upstream provider set (disjoint from `blocked`, grounded in `ready`, not escaping any enclosing
|||    `SemiEdge`/`AntiEdge`) and the boundary `InnerEdge`s from those providers into `i` to inline into a `PerRow`
|||    `LATERAL` fence (`PerRowFence provs ies`), leaving downstream edges in the parent.
||| Returns whether the matched access is bounded (`isBounded a.visits`) alongside the `PerRowSpec`.
perRowCandidate : {n : Nat} -> (rg : JoinRegion {r} ip fv n) -> RelSet n -> RelSet n -> (i : Fin n) -> Lookup (Bool, PerRowSpec {r} n)
perRowCandidate {r} rg blocked ready i =
  let accs = neToList (index i rg.rels).accesses
      ordered = filter (\a => isBounded a.visits) accs ++ filter (\a => not (isBounded a.visits)) accs
      ownBs = ownBoundaryOf (single i) rg.edges
   in case tryTested ownBs ordered of
        Found hit => Found hit
        Missing => firstFound (tryAccess ownBs) ordered
  where
    noEscapes : RelSet n -> Bool
    noEscapes ps =
      all (\e => orB (e.kind == JoinInner) (orB (not (member i e.right)) (subsetOf ps e.right))) rg.edges

    noEscapesOuter : RelSet n -> Bool
    noEscapesOuter ps =
      all (\e => orB (e.kind == JoinInner)
                     (orB (not (member i e.right))
                          (orB (e.right == single i) (subsetOf ps e.right)))) rg.edges

    tryTested : List (Bounding {r} n) -> List (Access {r} ip n (index i rg.rels).source) -> Lookup (Bool, PerRowSpec {r} n)
    tryTested [b] ordAccs = case testedBy (single i) b.edge of
      Found (_, outer, _) =>
        let provs = union (sideSet outer) (readOutsideOf rg (single i)) in
        if not (isNone provs) && disjoint provs blocked && subsetOf provs ready && noEscapesOuter provs
          then firstFound (\a => if not (isNone a.needs) && subsetOf a.needs provs
                                   then Found (isBounded a.visits, NotPerRow)
                                   else Missing) ordAccs
          else Missing
      Missing => Missing
    tryTested _ _ = Missing

    provEdges : RelSet n -> List (Bounding {r} n) -> List (Edge {r} n)
    provEdges allowed bs = concatMap pick bs
      where
        pick : Bounding {r} n -> List (Edge {r} n)
        pick b = case b.edge of
          InnerEdge _ _ _ (HasEquiKeys _) =>
            let out = without (union b.edge.left b.edge.right) (single i) in
            if andB (not (isNone out)) (andB (subsetOf out allowed) (noEscapes out))
              then [b.edge]
              else []
          _ => []

    tryAccess : List (Bounding {r} n) -> Access {r} ip n (index i rg.rels).source -> Lookup (Bool, PerRowSpec {r} n)
    tryAccess ownBs a =
      if isNone a.needs || not (disjoint a.needs blocked) || not (subsetOf a.needs ready) || not (noEscapes a.needs)
        then Missing
        else
          let ies = provEdges ready ownBs
              provs = foldl (\acc, e => union acc (without (union e.left e.right) (single i))) noRels ies
           in if not (isNil ies) && noEscapes provs && subsetOf a.needs provs
                then Found (isBounded a.visits, PerRowFence provs ies)
                else Missing

||| Drop any parameterized (`not (isNone a.needs)`) access from a `Barriered` imported view that also has an
||| unparameterized (`isNone a.needs`) access (e.g. a partial-prefix `SeeksKey` whose join partner depends on this view
||| and therefore cannot drive a `PerRow` `LATERAL` fence). Any `Barriered` view whose every access requires another
||| relation is left unchanged so `unpushedBarrierImport` refuses it cleanly.
stripBarrierProbes : {w, lv : Nat} -> (rg : JoinRegion {r} ip lv w)
                  -> (rg' : JoinRegion {r} ip lv w ** (rg'.rowsKind = rg.rowsKind, rg'.output = rg.output))
stripBarrierProbes (MkJoinRegion out rOf rels es ls cs ps wt lim rk) =
  (MkJoinRegion out rOf (map clean rels) es ls cs ps wt lim rk ** (Refl, Refl))
  where
    clean : RegionRel {r} ip lv w -> RegionRel {r} ip lv w
    clean rr@(MkRegionRel src hd cols accs) =
      let isBar = case src of { ImportView _ _ _ _ Barriered => True; _ => False } in
      if isBar
        then case neFromList (filter (\a => isNone a.needs) (neToList accs)) of
               HasElements kept => MkRegionRel src hd cols kept
               EmptyList => rr
        else rr

||| The ready frontier of `Barriered` imports read per row of another relation, each fenced alone (`PerRow`):
||| `Barrierless` imports pull up natively and never need `PerRow` fences; chained `Barriered` imports peel one
||| frontier layer per pass, preferring bounded (`atMost k`) probes before unbounded probes so a downstream import
||| waits for an upstream `Barriered` provider that narrows it to a full-key lookup rather than fencing early on a
||| partial prefix. Optional-probe `Barriered` imports (which also carry a partial standalone prefix) peel one at a
||| time after mandatory layers so two mutually-probing optional imports can never fence each other into a cycle.
probedImportsWith : {n : Nat} -> JoinRegion {r} ip fv n -> List (Fin n, PerRowSpec {r} n)
probedImportsWith rg =
  let mustCandidates = filter mustFence (everyRel n)
      optCandidates = filter optFence (everyRel n)
      blocked = fromMembers mustCandidates
      readyMust = reachedWith rg (without (allRels n) blocked) noRels
      mustAll : List (Bool, (Fin n, PerRowSpec {r} n))
      mustAll = mapMaybe (\i => case perRowCandidate rg blocked readyMust i of
                                  Found (bnd, sp) => Just (bnd, (i, sp))
                                  Missing => Nothing) mustCandidates
      mustBounded = map snd (filter fst mustAll)
      mustAny = map snd mustAll
      optAll : List (Bool, (Fin n, PerRowSpec {r} n))
      optAll = mapMaybe (\i =>
                 let blk = union blocked (single i)
                     rdy = reachedWith rg (without (allRels n) blk) noRels in
                 case perRowCandidate rg blk rdy i of
                   Found (bnd, sp) => Just (bnd, (i, sp))
                   Missing => Nothing) optCandidates
      optBounded = map snd (filter fst optAll)
      optAny = map snd optAll
   in case mustBounded of
        (_ :: _) => mustBounded
        [] => case mustAny of
          (_ :: _) => mustAny
          [] => case optBounded of
            (_ :: _) => take 1 optBounded
            [] => take 1 optAny
  where
    mustFence : Fin n -> Bool
    mustFence i = case (index i rg.rels).source of
      ImportView _ _ _ _ Barriered => all (\a => not (isNone a.needs)) (neToList (index i rg.rels).accesses)
      _ => False

    optFence : Fin n -> Bool
    optFence i = case (index i rg.rels).source of
      ImportView _ _ _ _ Barriered =>
        andB (any (\a => isNone a.needs) (neToList (index i rg.rels).accesses))
             (any (\a => not (isNone a.needs)) (neToList (index i rg.rels).accesses))
      _ => False

||| Split a region into join problems of at most eight relations. First peels ready layers of `Barriered` imports into
||| `PerRow` `LATERAL` fences (refusing `UnpushedBarrierImport` if any `Barriered` import still requires join keys from
||| a sibling relation after peeling); then each round fences clusters (key chains first) and shrinks the region. The
||| rounds recurse on its width, well-founded, and a round that narrows nothing is refused (`FencingStalled`), never
||| returned. The region reads the fences `laid` before it (a let's body, a statement fence), fence j named `firstName`
||| + j; each round names the fences it lays after them, so `firstName` is the first plan name ordinal free in the
||| statement before them.
export
partitionFences : {n, fv : Nat} -> FenceSeeding -> (firstName : PlanName) -> (rg : JoinRegion {r} ip fv n) -> (laid : Tele (Fence {r} ip) fv) -> FenceResult {r} rg
partitionFences {n} {r} seeding firstName r0 laid =
  let oracle = regionPinOracle r0 laid in
  peelImports n oracle r0 laid
  where
    carry : {0 a, b, la, lb : Nat} -> {0 rg : JoinRegion {r} ip la a} -> {0 r' : JoinRegion {r} ip lb b} -> (0 k : r'.rowsKind = rg.rowsKind)
            -> (0 o : r'.output = rg.output) -> FenceResult {r} r' -> FenceResult {r} rg
    carry k o (Fenced p pk po) = Fenced p (trans pk k) (trans po o)
    carry _ _ (FenceRefused why) = FenceRefused why

    -- Each round recurses on a strictly narrower region, by the decided `isLT`: a round that narrows nothing is
    -- refused FencingStalled, so the recursion is well-founded on the width, never fuelled.
    rounds : {w, lv : Nat} -> RegionPinOracle -> (rg : JoinRegion {r} ip lv w) -> Tele (Fence {r} ip) lv -> (0 acc : Accessible LT w) -> FenceResult {r} rg
    rounds oracle rg fs (Access narrower) =
      case checkBool (w <= joinProblemCap) of
        IsTrue fits => case unpushedBarrierImport rg of
          Found i => FenceRefused (UnpushedBarrierImport (finToNat i))
          Missing => case seeding of
            DefaultSeeding => Fenced (MkProblem rg fits fs oracle) Refl Refl
            PinSeeding env =>
              let fl = fenceLevelOf env fs
                  (rg' ** (rkEq, outEq)) = preferPinnedRegion env fl rg in
              Fenced (MkProblem rg' fits fs oracle) rkEq outEq
        IsFalse _ =>
          let fl = case seeding of
                     DefaultSeeding => \_, _ => PinUnpinned
                     PinSeeding env => fenceLevelOf env fs in
          case fenceRound seeding fl firstName rg fs of
               Left why => FenceRefused why
               Right rd => case isLT rd.width w of
                 Yes lt => carry rd.kind rd.out (rounds oracle rd.parent rd.fences (narrower rd.width lt))
                 No _ => FenceRefused (FencingStalled w)

    checkAndRound : {w, lv : Nat} -> RegionPinOracle -> (rg : JoinRegion {r} ip lv w) -> Tele (Fence {r} ip) lv -> FenceResult {r} rg
    checkAndRound oracle rg fs =
      let (rg' ** (rkEq, outEq)) = stripBarrierProbes rg in
      case unpushedBarrierImport rg' of
        Found i => FenceRefused (UnpushedBarrierImport (finToNat i))
        Missing => carry rkEq outEq (rounds oracle rg' fs (wellFounded {rel = LT} w))

    -- Peel ready `Barriered` imports one frontier layer at a time (at most `n` layers; each layer strictly reduces the
    -- count of unfenced `Barriered` imports while keeping the region's width and relation positions unchanged).
    peelImports : {w, lv : Nat} -> Nat -> RegionPinOracle -> (rg : JoinRegion {r} ip lv w) -> Tele (Fence {r} ip) lv -> FenceResult {r} rg
    peelImports Z oracle rg fs = checkAndRound oracle rg fs
    peelImports (S fuel) oracle rg fs =
      let fl = case seeding of
                 DefaultSeeding => \_, _ => PinUnpinned
                 PinSeeding env => fenceLevelOf env fs in
      case probedImportsWith rg of
        [] => checkAndRound oracle rg fs
        probed@(_ :: _) =>
          let cl = importClusters (map fst probed)
              specOf : Fin w -> PerRowSpec {r} w
              specOf i = case findFirst (\(j, _) => j == i) probed of
                           Found (_, sp) => sp
                           Missing => NotPerRow in
          case roundOverWith seeding fl firstName specOf rg fs cl (fromList cl) of
            Left why => FenceRefused why
            Right rd => carry rd.kind rd.out (peelImports fuel oracle rd.parent rd.fences)
