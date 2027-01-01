||| A set-wise check's derived side read through its definition: the logical IR a derived relation carries
||| (Logical.Build's `Intensional`), never its view.
|||
||| - `readsOf`: which relations a definition reads, and how (positively, under an antijoin's right side, or opaquely,
|||   below an aggregation, an order and limit or a recursion), reading each derived relation it reads through that
|||   relation's own definition. A write changes a side's rows only through these, so the probes a write needs are read
|||   off them (Analysis.Catalogue).
||| - `arrivalsThrough`: the rows a definition gains when rows arrive in a relation it reads positively, one term per
|||   positive occurrence, that occurrence read from the arrivals and every other read from the new state (the delta's
|||   telescoped form: a superset of the rows the write added, each still a row of the definition after it).
||| - `restrictTo`: a definition's rows restricted to those whose given output columns equal a correlation row's,
|||   each equality pushed into the regions that project the column, so every read of the definition is bound by the
|||   correlation row and its relations are sought by their indexes, never scanned.
module Grizzle.Logical.Definitions

import Decidable.Equality
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env

%default total

||| A derived relation's definition as the logical set holds it: its heading and its body.
public export
record DefinitionOf (0 r : Roster) where
  constructor MkDefinitionOf
  defHeading : (Heading r)
  defBody : Rel {r} [] [] defHeading

||| The definitions of a logical set's derived relations, by name.
public export
Definitions : (0 r : Roster) -> Type
Definitions r = TotalMap QualName (DefinitionOf r)

||| Every derived relation's definition of a logical set.
export
definitionsOf : (ls : LogicalSet) -> Definitions (SetRoster ls)
definitionsOf ls = mapFromList (concatMap (\rel => case rel.relDefinition of
    Intensional body => [(relationName rel, MkDefinitionOf (relationHeading rel) body)]
    Extensional _ _ => []) (relationsIR ls))

-- How many definitions a read can pass through: a stratified set reads none of its own through itself, so a read
-- through more definitions than there are is the checker's bug, read opaquely here.
depthOf : Definitions r -> Nat
depthOf d = S (mapSize d)

||| How a definition reads a relation: its rows only ever add rows (positively), only ever remove them (under an
||| antijoin's right side), or either (below an aggregation, an order and limit, a recursion or a let binding).
public export
data ReadHow = ReadsPositively | ReadsNegatively | ReadsOpaquely

export
Eq ReadHow where
  ReadsPositively == ReadsPositively = True
  ReadsNegatively == ReadsNegatively = True
  ReadsOpaquely == ReadsOpaquely = True
  _ == _ = False

||| How a relation is read where the term reading it is read negatively (under an antijoin's right side).
export
negated : ReadHow -> ReadHow
negated ReadsPositively = ReadsNegatively
negated ReadsNegatively = ReadsPositively
negated ReadsOpaquely = ReadsOpaquely

||| How readsOf reads a relation under the right side of an antijoin read `s`. Under one antijoin a positive read is
||| negative. Under a second (`A ▷ (B ▷ T)`) the rows of `T` add rows to the term again, but by no read arrivalsThrough
||| plugs the arriving rows into (replaceRel plugs none under an antijoin's right side: the rows gained are those of `A`
||| whose every `B` now has a `T`, no join to the arriving rows), so it is read opaquely: no caller takes a write of `T`
||| for one whose gains an arrivals term states.
export
underAntijoin : ReadHow -> ReadHow
underAntijoin ReadsPositively = ReadsNegatively
underAntijoin ReadsNegatively = ReadsOpaquely
underAntijoin ReadsOpaquely = ReadsOpaquely

-- How a term reads the let at index `k` of its relation environment: one sign a read, as readsRel signs a relation's
-- under the same `turn` (a let bound inside it reads it opaquely, as its own bound is read where its body reads it).
mutual
  letReads : (turn : ReadHow -> ReadHow) -> Nat -> ReadHow -> Rel {r} renv c h -> List ReadHow
  letReads _ k s (Join _ atoms _ _ _ _) = letAtoms k s atoms
  letReads turn k _ (GroupBy _ input _ _) = letReads turn k ReadsOpaquely input
  letReads turn k _ (OrderLimit input _ _) = letReads turn k ReadsOpaquely input
  letReads turn k s (FacetUnion a b rest _) = letReads turn k s a ++ letReads turn k s b ++ letReadsAll turn k s rest
  letReads turn k _ (Fix base arm _) = letReads turn k ReadsOpaquely base ++ letReads turn (S k) ReadsOpaquely arm
  letReads turn k s (Let bound body _) = letReads turn k ReadsOpaquely bound ++ letReads turn (S k) s body
  letReads turn k s (DJoin DAnti left right _ _) = letReads turn k s left ++ letReads turn k (turn s) right
  letReads turn k s (DJoin DSemi left right _ _) = letReads turn k s left ++ letReads turn k s right
  letReads turn k s (DJoin DInner left right _ _) = letReads turn k s left ++ letReads turn k s right
  letReads turn k s (DJoin DMark left right _ _) = letReads turn k s left ++ letReads turn k ReadsOpaquely right

  letReadsAll : (turn : ReadHow -> ReadHow) -> Nat -> ReadHow -> List (Rel {r} renv c h) -> List ReadHow
  letReadsAll _ _ _ [] = []
  letReadsAll turn k s (x :: xs) = letReads turn k s x ++ letReadsAll turn k s xs

  letAtoms : Nat -> ReadHow -> Atoms {r} renv c out -> List ReadHow
  letAtoms _ _ AtomsNil = []
  letAtoms k s (AtomsSnoc rest (AtomLet _ (MkLetIx j _))) = (if j == k then [s] else []) ++ letAtoms k s rest
  letAtoms k s (AtomsSnoc rest _) = letAtoms k s rest
  letAtoms k s (AtomsBuiltin rest _ _) = letAtoms k s rest

-- Whether a let's body reads it exactly once, positively: the one shape whose bound's positive reads are the term's, as
-- readsRel signs them (boundHow) and arrivalsThrough carries arrivals through them (replaceRel), so the two never
-- disagree on whether a write makes rows arrive.
boundOnce : List ReadHow -> Bool
boundOnce [ReadsPositively] = True
boundOnce _ = False

-- How a let's bound term is read, where its body reads it `uses` (signed from the body's top) and the let is read `s`:
-- read once, positively, as the let (`boundOnce`: the one read arrivalsThrough carries a bound's arrivals through);
-- every read negative, as under an antijoin (`turn`); read twice or more positively, mixed or opaquely, opaquely (rows
-- the body gains from arrivals in the bound pair them with its other reads, which no single arrivals term states). An
-- unread bound reaches no row of the term: read as the let.
boundHow : (turn : ReadHow -> ReadHow) -> ReadHow -> List ReadHow -> ReadHow
boundHow _ s [] = s
boundHow turn s uses =
  if boundOnce uses then s
  else if all (== ReadsNegatively) uses then turn s
  else ReadsOpaquely

mutual
  readsRel : (turn : ReadHow -> ReadHow) -> Nat -> Definitions r -> ReadHow -> Rel {r} renv c h -> List (QualName, ReadHow)
  readsRel turn f d s (Join _ atoms _ _ _ _) = readsAtoms turn f d s atoms
  readsRel turn f d _ (GroupBy _ input _ _) = readsRel turn f d ReadsOpaquely input
  readsRel turn f d _ (OrderLimit input _ _) = readsRel turn f d ReadsOpaquely input
  readsRel turn f d s (FacetUnion a b rest _) = readsRel turn f d s a ++ readsRel turn f d s b ++ readsRels turn f d s rest
  readsRel turn f d _ (Fix base arm _) = readsRel turn f d ReadsOpaquely base ++ readsRel turn f d ReadsOpaquely arm
  readsRel turn f d s (Let bound body _) = readsRel turn f d (boundHow turn s (letReads turn 0 ReadsPositively body)) bound ++ readsRel turn f d s body
  readsRel turn f d s (DJoin DAnti left right _ _) = readsRel turn f d s left ++ readsRel turn f d (turn s) right
  readsRel turn f d s (DJoin DSemi left right _ _) = readsRel turn f d s left ++ readsRel turn f d s right
  readsRel turn f d s (DJoin DInner left right _ _) = readsRel turn f d s left ++ readsRel turn f d s right
  -- a mark reads its right side either way: its rows decide the mark, true or false
  readsRel turn f d s (DJoin DMark left right _ _) = readsRel turn f d s left ++ readsRel turn f d ReadsOpaquely right

  readsRels : (turn : ReadHow -> ReadHow) -> Nat -> Definitions r -> ReadHow -> List (Rel {r} renv c h) -> List (QualName, ReadHow)
  readsRels _ _ _ _ [] = []
  readsRels turn f d s (r :: rs) = readsRel turn f d s r ++ readsRels turn f d s rs

  readsAtoms : (turn : ReadHow -> ReadHow) -> Nat -> Definitions r -> ReadHow -> Atoms {r} renv c out -> List (QualName, ReadHow)
  readsAtoms _ _ _ _ AtomsNil = []
  readsAtoms turn f d s (AtomsSnoc rest a) = readsAtoms turn f d s rest ++ readsAtom turn f d s a
  readsAtoms turn f d s (AtomsBuiltin rest _ hd) = readsAtoms turn f d s rest

  readsAtom : (turn : ReadHow -> ReadHow) -> Nat -> Definitions r -> ReadHow -> Atom {r} renv c h -> List (QualName, ReadHow)
  readsAtom _ _ _ s (AtomRel (MkRelRef q _ _ _)) = [(q, s)]
  -- a derived relation Logical.Build built no definition of, or one read through more definitions than there are,
  -- is read opaquely
  readsAtom _ Z _ _ (AtomDerived (MkDerivedRef q _ _)) = [(q, ReadsOpaquely)]
  readsAtom turn (S f) d s (AtomDerived (MkDerivedRef q _ _)) = case lookupMap q d of
    Found def => readsRel turn f d s def.defBody
    Missing => [(q, ReadsOpaquely)]
  readsAtom _ _ _ _ _ = []

||| The relations a term reads, each with how (a relation read twice is listed twice), through the definition of every
||| derived relation it reads: only relations of the installation's tables are listed. A relation is read positively
||| only where arrivalsThrough plugs the rows arriving in it: one under an antijoin under an antijoin is read opaquely
||| (underAntijoin).
export
readsOf : Definitions r -> Rel {r} renv c h -> List (QualName, ReadHow)
readsOf d r = readsRel underAntijoin (depthOf d) d ReadsPositively r

||| The relations a term reads as readsOf lists them, but each by which way its rows move the term's (an antijoin under
||| an antijoin turns the read positive again, negated): for a caller that asks only whether a write can add rows to
||| the term, and builds no term of the rows it adds.
export
polarityOf : Definitions r -> Rel {r} renv c h -> List (QualName, ReadHow)
polarityOf d r = readsRel negated (depthOf d) d ReadsPositively r

||| The relations a side reads, each with how: a derived side's definition's, a table side's itself.
export
sideReadsOf : Definitions r -> QualName -> List (QualName, ReadHow)
sideReadsOf d q = case lookupMap q d of
  Found def => readsOf d def.defBody
  Missing => [(q, ReadsPositively)]

------------------------------------------------------------------------------------------------------------------------
-- Column-level demand analysis
------------------------------------------------------------------------------------------------------------------------

||| Whether a consumer of a relational term observes row multiplicities (`NeedBag`, e.g. under COUNT/SUM/AVG or LIMIT)
||| or only set membership (`NeedSet`, e.g. top-level derived relation, DISTINCT, UNION, or existence tests).
public export
data ColMode = NeedSet | NeedBag

export
Eq ColMode where
  NeedSet == NeedSet = True
  NeedBag == NeedBag = True
  _ == _ = False

||| Which columns of a relation's heading a consumer observes: every column (`AllCols`, needed when a set operator's
||| deduplication affects a bag consumer, or across a recursive fixpoint), or a specific list of heading positions
||| (`OnlyCols []` = emptiness test alone).
public export
data ColSet = AllCols | OnlyCols (List Nat)

||| A consumer's demand on a relational term: whether multiplicities matter and which output columns are observed.
public export
record ColDemand where
  constructor MkColDemand
  mode : ColMode
  cols : ColSet

||| Demand observing every output column of a relation as a set.
export
allSetDemand : ColDemand
allSetDemand = MkColDemand NeedSet AllCols

joinColMode : ColMode -> ColMode -> ColMode
joinColMode NeedBag _ = NeedBag
joinColMode _ NeedBag = NeedBag
joinColMode NeedSet NeedSet = NeedSet

joinColSet : ColSet -> ColSet -> ColSet
joinColSet AllCols _ = AllCols
joinColSet _ AllCols = AllCols
joinColSet (OnlyCols a) (OnlyCols b) = OnlyCols (nub (a ++ b))

joinColDemand : ColDemand -> ColDemand -> ColDemand
joinColDemand a b = MkColDemand (joinColMode a.mode b.mode) (joinColSet a.cols b.cols)

subsumedColSet : ColSet -> ColSet -> Bool
subsumedColSet _ AllCols = True
subsumedColSet AllCols (OnlyCols _) = False
subsumedColSet (OnlyCols a) (OnlyCols b) = all (\c => elem c b) a

subsumedDemand : ColDemand -> ColDemand -> Bool
subsumedDemand sub sup =
  let modeOk = case (sub.mode, sup.mode) of
        (NeedBag, NeedSet) => False
        _ => True
  in andB modeOk (subsumedColSet sub.cols sup.cols)

colSetHas : Nat -> ColSet -> Bool
colSetHas _ AllCols = True
colSetHas i (OnlyCols cs) = elem i cs

-- Expressions guaranteed never to raise on any well-typed row: safe to skip when an output column is unobserved
-- (such as wide `bindingRowOver` projections around antijoins/semijoins/marks). Any compound expression stays
-- observed so raise behavior cannot change across an accumulator advance.
isTriviallyTotal : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 tp : ScalarTy r} -> Expr {r} ctx tp -> Bool
isTriviallyTotal (ECol _ _) = True
isTriviallyTotal (EParam _ _) = True
isTriviallyTotal (EClaim _) = True
isTriviallyTotal (ELit _ _) = True
isTriviallyTotal ETransactionTime = True
isTriviallyTotal _ = False

demandedProjCols : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 fs : List (Attribute r)} -> ColSet -> Proj {r} ctx fs -> List (Nat, Nat)
demandedProjCols cs p = go Z p
  where
    go : {0 gs : List (Attribute r)} -> Nat -> Proj {r} ctx gs -> List (Nat, Nat)
    go _ ProjNil = []
    go i (ProjCons e rest) =
      let here = if colSetHas i cs || not (isTriviallyTotal e) then exprCols e else []
      in here ++ go (S i) rest

namedArgsCols : {0 r : Roster} -> {0 ctx : List (Heading r)} -> NamedArgs {r} ctx -> List (Nat, Nat)
namedArgsCols NamedNil = []
namedArgsCols (NamedCons _ _ e rest) = exprCols e ++ namedArgsCols rest

builtinArgCols : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 f : BuiltinFn r} -> Builtin {r} ctx f -> List (Nat, Nat)
builtinArgCols (BRest a b) = exprCols a ++ exprCols b
builtinArgCols (BSplit a _) = exprCols a
builtinArgCols (BSplitLast a _) = exprCols a
builtinArgCols (BTokens a) = exprCols a
builtinArgCols (BSeries a b) = exprCols a ++ exprCols b
builtinArgCols (BSumArm _ c _ _ _ _) = exprCols c

groupingDemand : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 fs : List (Attribute r)} -> ColSet -> Grouping {r} ctx fs -> (ColMode, List (Nat, Nat))
groupingDemand cs g = go Z g
  where
    needsBagAgg : AggFn -> Bool
    needsBagAgg AggCount = True
    needsBagAgg AggSum = True
    needsBagAgg AggMean = True
    needsBagAgg AggMin = False
    needsBagAgg AggMax = False

    alwaysKeepAgg : AggFn -> Bool
    alwaysKeepAgg AggSum = True
    alwaysKeepAgg AggMean = True
    alwaysKeepAgg _ = False

    go : {0 gs : List (Attribute r)} -> Nat -> Grouping {r} ctx gs -> (ColMode, List (Nat, Nat))
    go _ GroupNil = (NeedSet, [])
    go i (GroupKey e rest) =
      let (m, more) = go (S i) rest
      in (m, exprCols e ++ more)
    go i (GroupAgg fn e _ rest) =
      let (m, more) = go (S i) rest
          demanded = colSetHas i cs || not (isTriviallyTotal e) || alwaysKeepAgg fn
          hereMode = if andB demanded (needsBagAgg fn) then NeedBag else NeedSet
          hereCols = if demanded then exprCols e else []
      in (joinColMode hereMode m, hereCols ++ more)

orderSpecCols : {0 r : Roster} -> {0 cenv : List (Heading r)} -> {0 h : Heading r} -> OrderSpec {r} cenv h -> (Bool, List Nat, List (Nat, Nat))
orderSpecCols spec =
  let MkOrderBy k ks = specOrder spec
      keyCols : OrderKey {r} (h :: cenv) -> List (Nat, Nat)
      keyCols (MkOrderKey e _) = exprCols e
      keyCells = concatMap keyCols (k :: ks)
      inCols = nub (map snd (filter (\(rw, _) => rw == 0) keyCells))
      keyCorr = map (\(rw, c) => (minus rw 1, c)) (filter (\(rw, _) => rw > 0) keyCells)
  in case specLimit spec of
       Unlimited => (False, inCols, keyCorr)
       LimitTo e => (True, inCols, nub (keyCorr ++ exprCols e))

record ColUse where
  constructor MkColUse
  tableDemands : TotalMap QualName ColDemand
  derivedDemands : TotalMap QualName ColDemand
  letDemands : List (Nat, ColDemand)
  corrCols : List (Nat, Nat)
  hasCall : Bool

addLetDemand : Nat -> ColDemand -> List (Nat, ColDemand) -> List (Nat, ColDemand)
addLetDemand idx dem [] = [(idx, dem)]
addLetDemand idx dem ((j, d0) :: rest) =
  if idx == j then (j, joinColDemand d0 dem) :: rest
  else (j, d0) :: addLetDemand idx dem rest

mergeLetDemands : List (Nat, ColDemand) -> List (Nat, ColDemand) -> List (Nat, ColDemand)
mergeLetDemands xs ys = foldl (\acc, (j, d) => addLetDemand j d acc) ys xs

mergeColUse : ColUse -> ColUse -> ColUse
mergeColUse a b =
  MkColUse (unionMapWith joinColDemand a.tableDemands b.tableDemands)
           (unionMapWith joinColDemand a.derivedDemands b.derivedDemands)
           (mergeLetDemands a.letDemands b.letDemands)
           (nub (a.corrCols ++ b.corrCols))
           (orB a.hasCall b.hasCall)

lookupLetDemand : Nat -> List (Nat, ColDemand) -> Lookup ColDemand
lookupLetDemand _ [] = Missing
lookupLetDemand k ((j, d) :: rest) = if k == j then Found d else lookupLetDemand k rest

shiftLetDemands : List (Nat, ColDemand) -> List (Nat, ColDemand)
shiftLetDemands [] = []
shiftLetDemands ((Z, _) :: rest) = shiftLetDemands rest
shiftLetDemands ((S k, d) :: rest) = (k, d) :: shiftLetDemands rest

splitCorrZero : List (Nat, Nat) -> (List Nat, List (Nat, Nat))
splitCorrZero cs =
  ( nub (map snd (filter (\(rw, _) => rw == 0) cs))
  , nub (map (\(rw, c) => (minus rw 1, c)) (filter (\(rw, _) => rw > 0) cs))
  )

mutual
  relColDemand : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> ColDemand -> Rel {r} renv cenv h -> ColUse
  relColDemand dem (Join _ atoms sel proj sb _) =
    let projSet = case (sb, dem.mode) of
          (SetHead, NeedBag) => AllCols
          _ => dem.cols
        atomMode = case sb of
          SetHead => NeedSet
          BagHead => dem.mode
        initUsed = concatMap exprCols sel ++ demandedProjCols projSet proj
    in walkAtoms atomMode Z initUsed atoms
  relColDemand dem (GroupBy _ input g _) =
    let (gMode, gCells) = groupingDemand dem.cols g
        (inCols, gCorr) = splitCorrZero gCells
        inUse = relColDemand (MkColDemand gMode (OnlyCols inCols)) input
    in { corrCols $= (\cs => nub (gCorr ++ cs)) } inUse
  relColDemand dem (OrderLimit input spec _) =
    let (hasLim, orderInCols, specCorr) = orderSpecCols spec
        inMode = if hasLim then NeedBag else dem.mode
        inCols = joinColSet dem.cols (OnlyCols orderInCols)
        inUse = relColDemand (MkColDemand inMode inCols) input
    in { corrCols $= (\cs => nub (specCorr ++ cs)) } inUse
  relColDemand dem (FacetUnion a b rest _) =
    let armDem = case dem.mode of
          NeedBag => MkColDemand NeedSet AllCols
          NeedSet => MkColDemand NeedSet dem.cols
    in mergeColUse (relColDemand armDem a) (mergeColUse (relColDemand armDem b) (armsColDemand armDem rest))
  relColDemand _ (Fix base arm _) =
    let baseU = relColDemand allSetDemand base
        armU = relColDemand allSetDemand arm
    in mergeColUse baseU ({ letDemands $= shiftLetDemands } armU)
  relColDemand dem (Let bound body _) =
    let bodyU = relColDemand dem body
        boundDem = case lookupLetDemand Z bodyU.letDemands of
          Found d0 => d0
          Missing => MkColDemand NeedSet (OnlyCols [])
        boundU = relColDemand boundDem bound
    in mergeColUse boundU ({ letDemands $= shiftLetDemands } bodyU)
  relColDemand dem (DJoin DAnti left right AntiOut _) =
    let rightU = relColDemand (MkColDemand NeedSet (OnlyCols [])) right
        (rNeedsLeft, rOuterCorr) = splitCorrZero rightU.corrCols
        leftU = relColDemand (MkColDemand dem.mode (joinColSet dem.cols (OnlyCols rNeedsLeft))) left
    in mergeColUse leftU ({ corrCols := rOuterCorr } rightU)
  relColDemand dem (DJoin DSemi left right SemiOut _) =
    let rightU = relColDemand (MkColDemand NeedSet (OnlyCols [])) right
        (rNeedsLeft, rOuterCorr) = splitCorrZero rightU.corrCols
        leftU = relColDemand (MkColDemand dem.mode (joinColSet dem.cols (OnlyCols rNeedsLeft))) left
    in mergeColUse leftU ({ corrCols := rOuterCorr } rightU)
  relColDemand dem (DJoin DInner left right (InnerOut _ p) _) =
    let pCells = demandedProjCols dem.cols p
        pNeedsRight = nub (map snd (filter (\(rw, _) => rw == 0) pCells))
        pNeedsLeft = nub (map snd (filter (\(rw, _) => rw == 1) pCells))
        pOuterCorr = nub (map (\(rw, c) => (minus rw 2, c)) (filter (\(rw, _) => rw >= 2) pCells))
        rightU = relColDemand (MkColDemand dem.mode (OnlyCols pNeedsRight)) right
        (rNeedsLeft, rOuterCorr) = splitCorrZero rightU.corrCols
        leftU = relColDemand (MkColDemand dem.mode (OnlyCols (nub (pNeedsLeft ++ rNeedsLeft)))) left
        combined = mergeColUse leftU ({ corrCols := rOuterCorr } rightU)
    in { corrCols $= (\cs => nub (pOuterCorr ++ cs)) } combined
  relColDemand dem (DJoin DMark left right (MarkOut _ p) _) =
    let pCells = demandedProjCols dem.cols p
        pNeedsLeft = nub (map snd (filter (\(rw, _) => rw == 1) pCells))
        pOuterCorr = nub (map (\(rw, c) => (minus rw 2, c)) (filter (\(rw, _) => rw >= 2) pCells))
        rightU = relColDemand (MkColDemand NeedSet (OnlyCols [])) right
        (rNeedsLeft, rOuterCorr) = splitCorrZero rightU.corrCols
        leftU = relColDemand (MkColDemand dem.mode (OnlyCols (nub (pNeedsLeft ++ rNeedsLeft)))) left
        combined = mergeColUse leftU ({ corrCols := rOuterCorr } rightU)
    in { corrCols $= (\cs => nub (pOuterCorr ++ cs)) } combined

  armsColDemand : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> ColDemand -> List (Rel {r} renv cenv h) -> ColUse
  armsColDemand _ [] = MkColUse emptyMap emptyMap [] [] False
  armsColDemand dem (a :: as) = mergeColUse (relColDemand dem a) (armsColDemand dem as)

  walkAtoms : {0 r : Roster} -> {0 rv, cv, out : List (Heading r)} -> ColMode -> Nat -> List (Nat, Nat) -> Atoms {r} rv cv out -> ColUse
  walkAtoms _ i used AtomsNil =
    let ccols = nub (map (\(rw, c) => (minus rw i, c)) (filter (\(rw, _) => rw >= i) used))
    in MkColUse emptyMap emptyMap [] ccols False
  walkAtoms atomMode i used (AtomsSnoc rest a) =
    let myCols = nub (map snd (filter (\(rw, _) => rw == i) used))
        myDem = MkColDemand atomMode (OnlyCols myCols)
        restU = walkAtoms atomMode (S i) used rest
    in case a of
         AtomRel (MkRelRef q _ _ _) =>
           { tableDemands $= insertWithMap joinColDemand q myDem } restU
         AtomDerived (MkDerivedRef q _ _) =>
           { derivedDemands $= insertWithMap joinColDemand q myDem } restU
         AtomLet _ ix =>
           { letDemands $= addLetDemand (letPos ix) myDem } restU
         AtomCall _ _ args =>
           { corrCols $= (\cs => nub (namedArgsCols args ++ cs)), hasCall := True } restU
         AtomRows _ _ => restU
         AtomValues _ _ => restU
  walkAtoms atomMode i used (AtomsBuiltin rest b _) =
    let bCols = map (\(rw, c) => (S i + rw, c)) (builtinArgCols b)
    in walkAtoms atomMode (S i) (bCols ++ used) rest

||| Transitive base-table column demands of a closed relational term under an initial output demand,
||| expanding every referenced derived relation (both `AtomDerived` and stored `AtomRel`) through `d`.
||| Returns `Missing` (fail-closed) if an opaque `AtomCall` appears, any `AtomDerived` is missing from `d`,
||| or expansion fuel runs out.
export
transitiveTableDemands : {0 r : Roster} -> {0 h : Heading r} -> Definitions r -> ColDemand -> Rel {r} [] [] h -> Lookup (TotalMap QualName ColDemand)
transitiveTableDemands d dem term =
  let init = relColDemand dem term
  in if init.hasCall then Missing
     else go (S (mapSize d)) emptyMap init.tableDemands init.derivedDemands
  where
    allDerivedKnown : List (QualName, ColDemand) -> Bool
    allDerivedKnown = all (\(q, _) => memberMap q d)

    pendingOf : TotalMap QualName ColDemand -> TotalMap QualName ColDemand -> TotalMap QualName ColDemand
             -> List (QualName, ColDemand, DefinitionOf r)
    pendingOf processed tables deriveds =
      let combined = unionMapWith joinColDemand tables deriveds in
      concatMap (\(q, dq) => case lookupMap q d of
        Missing => []
        Found def => case lookupMap q processed of
          Found old => if subsumedDemand dq old then [] else [(q, joinColDemand old dq, def)]
          Missing => [(q, dq, def)]) (mapToList combined)

    go : Nat -> TotalMap QualName ColDemand -> TotalMap QualName ColDemand -> TotalMap QualName ColDemand
      -> Lookup (TotalMap QualName ColDemand)
    go fuel processed tables deriveds =
      if not (allDerivedKnown (mapToList deriveds)) then Missing
      else case pendingOf processed tables deriveds of
        [] => Found tables
        pending@(_ :: _) => case fuel of
          Z => Missing
          S k =>
            let step : (TotalMap QualName ColDemand, TotalMap QualName ColDemand, TotalMap QualName ColDemand, Bool)
                    -> (QualName, ColDemand, DefinitionOf r)
                    -> (TotalMap QualName ColDemand, TotalMap QualName ColDemand, TotalMap QualName ColDemand, Bool)
                step (pr, ts, ds, hc) (q, dq, def) =
                  let u = relColDemand dq def.defBody
                  in (insertMap q dq pr, unionMapWith joinColDemand ts u.tableDemands, unionMapWith joinColDemand ds u.derivedDemands, orB hc u.hasCall)
            in case foldl step (processed, tables, deriveds, False) pending of
                 (_, _, _, True) => Missing
                 (processed', tables', deriveds', False) => go k processed' tables' deriveds'

||| Whether computed table demands read relation `target` at all (`Missing` fails closed).
export
demandsReadRel : Lookup (TotalMap QualName ColDemand) -> QualName -> Bool
demandsReadRel Missing _ = True
demandsReadRel (Found m) target = memberMap target m

||| Whether computed table demands read any column in `cols` of relation `target` (`Missing` fails closed).
export
demandsTouchColumns : Lookup (TotalMap QualName ColDemand) -> QualName -> List Nat -> Bool
demandsTouchColumns Missing _ _ = True
demandsTouchColumns (Found m) target cols = case lookupMap target m of
  Missing => False
  Found dem => case dem.cols of
    AllCols => not (isNil cols)
    OnlyCols cs => any (\c => elem c cols) cs

||| Transitive closure of physical relations read through stored derived definitions in `d`:
||| if `q` is a stored derived relation whose definition reads another stored derived relation `p`,
||| both `q` and `p` are included, so maintaining everything in the closure before a stratum that
||| reads `q` keeps `q` and every upstream stored relation current.
export
transitiveReadsOf : Definitions r -> List QualName -> List QualName
transitiveReadsOf d qs = go (depthOf d) (nub qs)
  where
    step : List QualName -> List QualName
    step xs = nub (xs ++ concatMap (\q => map fst (sideReadsOf d q)) xs)
    go : Nat -> List QualName -> List QualName
    go Z xs = xs
    go (S k) xs =
      let xs' = step xs in
      if length xs' == length xs then xs else go k xs'

||| For each stratum `k` of `w` (`0 .. length w.strata - 1`), every physical relation (including
||| stored derived relations and their transitive stored dependencies) read by stratum `k`'s lets
||| or its changes' inputs and guards.
export
stratumReads : Definitions r -> WriteIR r -> List (List QualName)
stratumReads d w = go Z w.strata
  where
    ls : List (SomeLet r)
    ls = letsInOrder w.lets

    letReadsAt : Nat -> List QualName
    letReadsAt k =
      concatMap (\l => if l.letStratum == k then map fst (readsOf d l.letBody) else []) ls

    changeReads : Change r w.letEnv -> List QualName
    changeReads c =
      map fst (readsOf d c.input)
        ++ concatMap (\g => map fst (readsOf d (predBody g))) c.guards

    go : Nat -> List (Stratum r w.letEnv) -> List (List QualName)
    go _ [] = []
    go k (st :: rest) =
      transitiveReadsOf d (letReadsAt k ++ concatMap changeReads (stratumChanges st)) :: go (S k) rest

||| Split per-stratum items `[(0, xs_0), ..., (M-1, xs_{M-1})]` into maintenance flush segments
||| `(afterStratum, items)` for stored relation `rel`: whenever stratum `k + 1`'s transitive reads
||| include `rel`, flush everything accumulated up through stratum `k` at `afterStratum = k`;
||| flush any remaining strata at the final stratum `M - 1`.
export
maintenanceSegments : List (List QualName) -> QualName -> List (Nat, List a) -> List (Nat, List a)
maintenanceSegments _ _ [] = []
maintenanceSegments reads rel (s :: ss) = go (drop 1 reads) (fst s) (snd s) ss
  where
    go : List (List QualName) -> Nat -> List a -> List (Nat, List a) -> List (Nat, List a)
    go _ k acc [] = [(k, acc)]
    go [] _ acc ((k', xs) :: rest) = go [] k' (acc ++ xs) rest
    go (nextReads :: moreReads) k acc ((k', xs) :: rest) =
      if elem rel nextReads
        then (k, acc) :: go moreReads k' xs rest
        else go moreReads k' (acc ++ xs) rest

------------------------------------------------------------------------------------------------------------------------
-- Arrivals through a definition
------------------------------------------------------------------------------------------------------------------------

-- A term with its positive reads of `q` counted from `next`: the one numbered `target` read from the let `ix`
-- instead (the term's relation environment holds it), the others kept. The count after the term is returned.
record Replaced {0 r : Roster} (renv : List (Heading r)) (c : List (Heading r)) (h : (Heading r)) where
  constructor MkReplaced
  next : Nat
  term : Rel {r} renv c h

mutual
  replaceRel : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> Rel renv c h -> Replaced renv c h
  replaceRel q hq target n ix pos (Join hd atoms sel p sb _) = case replaceAtoms q hq target n ix pos atoms of
    (n', atoms') => MkReplaced n' (mkJoin hd atoms' sel p sb)
  replaceRel q hq target n ix _ (GroupBy hd input g _) =
    let r = replaceRel q hq target n ix False input in MkReplaced r.next (mkGroupBy hd r.term g)
  replaceRel q hq target n ix _ (OrderLimit input spec _) =
    let r = replaceRel q hq target n ix False input in MkReplaced r.next (mkOrderLimit r.term spec)
  replaceRel q hq target n ix pos (FacetUnion a b rest _) =
    let ra = replaceRel q hq target n ix pos a
        rb = replaceRel q hq target ra.next ix pos b
        (n', rest') = replaceRels q hq target rb.next ix pos rest
    in MkReplaced n' (mkFacetUnion ra.term rb.term rest')
  replaceRel q hq target n ix _ (Fix base arm _) =
    let rb = replaceRel q hq target n ix False base
        ra = replaceRel q hq target rb.next (letThin (Drop ThinId) ix) False arm
    in MkReplaced ra.next (mkFix rb.term ra.term)
  replaceRel q hq target n ix pos (Let bound body _) =
    let rb = replaceRel q hq target n ix (pos && boundOnce (letReads underAntijoin 0 ReadsPositively body)) bound
        ry = replaceRel q hq target rb.next (letThin (Drop ThinId) ix) pos body
    in MkReplaced ry.next (mkLet rb.term ry.term)
  replaceRel q hq target n ix pos (DJoin DAnti left right out _) =
    let rl = replaceRel q hq target n ix pos left
        rr = replaceRel q hq target rl.next ix False right
    in MkReplaced rr.next (mkDJoin DAnti rl.term rr.term out)
  replaceRel q hq target n ix pos (DJoin k left right out _) =
    let rl = replaceRel q hq target n ix pos left
        rr = replaceRel q hq target rl.next ix pos right
    in MkReplaced rr.next (mkDJoin k rl.term rr.term out)

  replaceRels : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> List (Rel renv c h)
             -> (Nat, List (Rel renv c h))
  replaceRels _ _ _ n _ _ [] = (n, [])
  replaceRels q hq target n ix pos (r :: rs) =
    let r' = replaceRel q hq target n ix pos r
        (n', rs') = replaceRels q hq target r'.next ix pos rs
    in (n', r'.term :: rs')

  replaceAtoms : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> Atoms renv c out
              -> (Nat, Atoms renv c out)
  replaceAtoms _ _ _ n _ _ AtomsNil = (n, AtomsNil)
  replaceAtoms q hq target n ix pos (AtomsSnoc rest a) =
    let (n', rest') = replaceAtoms q hq target n ix pos rest
        (n'', a') = replaceAtom q hq target n' ix pos a
    in (n'', AtomsSnoc rest' a')
  replaceAtoms q hq target n ix pos (AtomsBuiltin rest b hd) =
    let (n', rest') = replaceAtoms q hq target n ix pos rest in (n', AtomsBuiltin rest' b hd)

  replaceAtom : QualName -> (hq : (Heading r)) -> Nat -> Nat -> LetIx {r} renv hq -> Bool -> Atom renv c h -> (Nat, Atom renv c h)
  replaceAtom q hq target n ix True a = case namedRead a of
    Found (r, MkHeadingOf hd) =>
      if r == q
        then (S n, if n == target then (case decEq hq hd of { Yes Refl => AtomLet hq ix; No _ => a }) else a)
        else (n, a)
    Missing => (n, a)
  replaceAtom _ _ _ n _ False a = (n, a)

-- How many positive reads of `q` a term makes directly (not through a definition).
positiveReads : QualName -> (hq : (Heading r)) -> Rel {r} [] [] h -> Nat
positiveReads q hq r = (replaceRel q hq 0 0 (MkLetIx 0 Refl) True (thinLets (Drop ThinId) r)).next

-- 0, 1, .. n - 1.
upTo : Nat -> List Nat
upTo Z = []
upTo (S n) = upTo n ++ [n]

||| Every derived relation a term reads positively by name (not through a definition), once each, with its definition.
export
derivedReadsPositively : Definitions r -> Rel {r} [] [] h -> List (QualName, DefinitionOf r)
derivedReadsPositively d t = concatMap (\(n, def) => if positiveReads n def.defHeading t > 0 then [(n, def)] else []) (mapToList d)

||| The rows a term gains when the rows `arrivals` arrive at the relation `q` (heading `hq`) it reads by name: one term
||| per positive read of `q`, that read taken from the arrivals (bound once by a let) and every other read from the new
||| state (a union's, one term per arm reading it: an arm that does not gains no row). A read of `q` through a derived
||| relation's definition is none of them (arrivalsThrough carries the arrivals through each definition).
export
arrivalsAt : {0 r : Roster} -> {0 h : Heading r} -> (q : QualName) -> (hq : (Heading r)) -> (arrivals : Rel {r} [] [] hq) -> Rel {r} [] [] h
          -> List (Rel {r} [] [] h)
arrivalsAt q hq arrivals t = concatMap plug (upTo (positiveReads q hq t))
  where
    reading : Rel {r} [hq] [] h -> List (Rel {r} [] [] h)
    reading arm = case dropLet arm of
      Dropped _ => []
      ReadsLet => [mkLet arrivals arm]

    -- the term with its `i`th positive read of `q` taken from the arrivals, a union's arm by arm: an arm that does not
    -- read them gains no row when they arrive, so only the arm that reads them is kept
    plug : Nat -> List (Rel {r} [] [] h)
    plug i = case (replaceRel q hq i 0 (MkLetIx 0 Refl) True (thinLets (Drop ThinId) t)).term of
      FacetUnion a b rest _ => concatMap reading (a :: b :: rest)
      body => [mkLet arrivals body]

||| The rows a term gains when the rows `arrivals` (of relation `q`, heading `hq`) arrive: one term per positive read of
||| `q`, directly (arrivalsAt) or through a derived relation's definition (the definition's own arrivals arriving at the
||| term's reads of that relation), that read taken from the arrivals (bound once by a let) and every other read from
||| the new state. Each is closed. Their union holds every row the term gained, and each of their rows is a row of the
||| term after the write.
export
arrivalsThrough : {0 r : Roster} -> {0 h : Heading r} -> Definitions r -> (q : QualName) -> (hq : (Heading r)) -> (arrivals : Rel {r} [] [] hq) -> Rel {r} [] [] h
               -> List (Rel {r} [] [] h)
arrivalsThrough d q hq arrivals t0 = go (depthOf d) q hq arrivals t0
  where
    go : Nat -> (q : QualName) -> (hq : (Heading r)) -> Rel {r} [] [] hq -> Rel {r} [] [] h' -> List (Rel {r} [] [] h')
    go f q hq arrivals t =
      arrivalsAt q hq arrivals t
        ++ (case f of
              Z => []
              S f' => concatMap (\(n, def) => concatMap (\delta => arrivalsAt n def.defHeading delta t) (go f' q hq arrivals def.defBody))
                        (derivedReadsPositively d t))

------------------------------------------------------------------------------------------------------------------------
-- A definition bound by a correlation row
------------------------------------------------------------------------------------------------------------------------

-- Each found, or Missing.
allFound : (a -> Lookup b) -> List a -> Lookup (List b)
allFound _ [] = Found []
allFound f (x :: xs) = case (f x, allFound f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

-- An output column of a region read off its projection.
projOf : Proj {r} ctx (attributes hd) -> ColIx hd t -> Expr ctx t
projOf p (MkColIx pos _ prf) = projAt p pos prf

-- A correlation row seen from inside a region: past the region's own atoms.
liftRow : Atoms {r} renv c out -> RowIx c ch -> RowIx out ch
liftRow AtomsNil ri = ri
liftRow (AtomsSnoc rest _) ri = case liftRow rest ri of
  MkRowIx p prf => MkRowIx (S p) prf
liftRow (AtomsBuiltin rest _ hd) r = case liftRow rest r of
  MkRowIx p prf => MkRowIx (S p) prf

-- `out column = correlation column`, over a region's row context, the correlation row `r` of heading `ch`.
equalityAt : (hd : (Heading r)) -> Proj {r} out (attributes hd) -> (ch : (Heading r)) -> RowIx out ch -> (Nat, Nat)
          -> Lookup (Expr out TyBool)
equalityAt hd p ch ri (o, cc) = case (lookupColAt hd o, lookupColAt ch cc) of
  (ColFound t oc, ColFound tc ci) => compareMet CmpEq (MkAnyExpr t (projOf p oc)) (MkAnyExpr tc (ECol ri ci))
  _ => Missing

||| The column of the one relation a region reads that an output column of it projects, where it projects one plainly.
export
plainColumn : (hd : Heading r) -> Proj {r} (th :: ctx) (attributes hd) -> Nat -> Lookup Nat
plainColumn hd p o = case lookupColAt hd o of
  ColFound _ c => case projOf p c of
    ECol (MkRowIx Z _) (MkColIx pos _ _) => Found pos
    _ => Missing
  ColMissing => Missing

||| A term's rows restricted to those whose output columns equal columns of the correlation row `r` (of heading `ch`):
||| each pair (output column, correlation column) an equality pushed into every region projecting the output column
||| (each arm of a union, the left side of a semijoin or antijoin, the bound of a let its body reads as one region
||| projecting a paired column plainly from the let's row, there at that column; a pair the body projects otherwise, a
||| literal, restricted in the body). A term with another operator on that path (an aggregation, an order and limit, a
||| recursion, any other let, a lateral join) has no such form: Missing.
export
restrictTo : (ch : (Heading r)) -> RowIx {r} c ch -> List (Nat, Nat) -> Rel {r} renv c h -> Lookup (Rel renv c h)
restrictTo ch ri pairs (Join hd atoms sel p sb _) =
  mapLookup (\eqs => mkJoin hd atoms (sel ++ eqs) p sb) (allFound (equalityAt hd p ch (liftRow atoms ri)) pairs)
restrictTo ch ri pairs (FacetUnion a b rest _) =
  case (restrictTo ch ri pairs a, restrictTo ch ri pairs b, restrictAll rest) of
    (Found a', Found b', Found rest') => Found (mkFacetUnion a' b' rest')
    _ => Missing
  where
    restrictAll : List (Rel {r} renv c h) -> Lookup (List (Rel renv c h))
    restrictAll [] = Found []
    restrictAll (x :: xs) = case (restrictTo ch ri pairs x, restrictAll xs) of
      (Found x', Found xs') => Found (x' :: xs')
      _ => Missing
restrictTo ch ri pairs (DJoin DSemi left right SemiOut _) = mapLookup (\l => mkDJoin DSemi l right SemiOut) (restrictTo ch ri pairs left)
restrictTo ch ri pairs (DJoin DAnti left right AntiOut _) = mapLookup (\l => mkDJoin DAnti l right AntiOut) (restrictTo ch ri pairs left)
-- a let read by one region over it alone (a correlated region's rule, `let cur = (B ▷ T ..) in π (cur)`): each pair
-- whose output column the body projects as a column of the let's row restricted in the bound at that column, so it binds
-- the bound's own seeks; any other pair (a literal the body projects) restricted in the body
restrictTo ch ri pairs (Let bound body@(Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ p _ _) _) =
  let through = filterMapLookup (\(o, c) => mapLookup (\j => (j, c)) (plainColumn hd p o)) pairs
      stay = filter (\(o, _) => not (isFound (plainColumn hd p o))) pairs
  in case (restrictTo ch ri through bound, restrictTo ch ri stay body) of
       (Found b, Found y) => Found (mkLet b y)
       _ => Missing
restrictTo _ _ _ _ = Missing

||| A typed pairing of a column of `h` with the column of the same attribute name and scalar type in `ch`.
||| Built only by `pairByName`, which looks up each attribute of `ch` by `AttrName` in both headings, so two
||| separate position orders (such as primary-key declaration order and sorted heading order) can never be zipped.
public export
data SameAttrPair : {0 r : Roster} -> Heading r -> Heading r -> Type where
  MkSameAttrPair : (t : ScalarTy r) -> (name : AttrName)
                -> ColIx {r} h t -> ColIx {r} ch t -> SameAttrPair {r} h ch

||| Pair every attribute of `ch` with the attribute of the same name and scalar type in `h` through one typed lookup.
export
pairByName : (h : Heading r) -> (ch : Heading r) -> Lookup (List (SameAttrPair {r} h ch))
pairByName h ch = allFound one (attributes ch)
  where
    one : Attribute r -> Lookup (SameAttrPair {r} h ch)
    one a = case (lookupColNamed h a.attributeName, lookupColNamed ch a.attributeName) of
      (ColFound t oc, ColFound t' cc) => case decEq t t' of
        Yes Refl => Found (MkSameAttrPair t a.attributeName oc cc)
        No _ => Missing
      _ => Missing

||| Extract `(h position, ch position)` pairs from `SameAttrPair` witnesses.
export
sameAttrPositions : List (SameAttrPair {r} h ch) -> List (Nat, Nat)
sameAttrPositions = map (\(MkSameAttrPair _ _ (MkColIx o _ _) (MkColIx c _ _)) => (o, c))

||| Restrict a term's rows to those matching correlation row `ch` on every attribute of `ch` by attribute name.
||| Because pairs are derived via `pairByName h ch`, callers cannot zip mismatched column orders.
export
restrictToByName : {h : Heading r} -> (ch : Heading r) -> RowIx {r} c ch -> Rel {r} renv c h -> Lookup (Rel {r} renv c h)
restrictToByName {h} ch ri rel = case pairByName h ch of
  Found ps => restrictTo ch ri (sameAttrPositions ps) rel
  Missing => Missing

------------------------------------------------------------------------------------------------------------------------
-- Derived reads bound as lets
------------------------------------------------------------------------------------------------------------------------

mutual
  -- A term with every read of derived relation `q` by its name read from the let `ix` instead.
  readFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> Rel {r} renv c h -> Rel {r} renv c h
  readFromLet q hq ix (Join hd atoms sel p sb _) = mkJoin hd (atomsFromLet q hq ix atoms) sel p sb
  readFromLet q hq ix (GroupBy hd input g _) = mkGroupBy hd (readFromLet q hq ix input) g
  readFromLet q hq ix (OrderLimit input spec _) = mkOrderLimit (readFromLet q hq ix input) spec
  readFromLet q hq ix (FacetUnion a b rest _) = mkFacetUnion (readFromLet q hq ix a) (readFromLet q hq ix b) (armsFromLet q hq ix rest)
  readFromLet q hq ix (Fix base arm _) = mkFix (readFromLet q hq ix base) (readFromLet q hq (letThin (Drop ThinId) ix) arm)
  readFromLet q hq ix (Let bound body _) = mkLet (readFromLet q hq ix bound) (readFromLet q hq (letThin (Drop ThinId) ix) body)
  readFromLet q hq ix (DJoin k left right out _) = mkDJoin k (readFromLet q hq ix left) (readFromLet q hq ix right) out

  armsFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> List (Rel {r} renv c h) -> List (Rel {r} renv c h)
  armsFromLet _ _ _ [] = []
  armsFromLet q hq ix (a :: as) = readFromLet q hq ix a :: armsFromLet q hq ix as

  atomsFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> Atoms {r} renv c out -> Atoms {r} renv c out
  atomsFromLet _ _ _ AtomsNil = AtomsNil
  atomsFromLet q hq ix (AtomsSnoc rest a) = AtomsSnoc (atomsFromLet q hq ix rest) (atomFromLet q hq ix a)
  atomsFromLet q hq ix (AtomsBuiltin rest b hd) = AtomsBuiltin (atomsFromLet q hq ix rest) b hd

  atomFromLet : QualName -> (hq : (Heading r)) -> LetIx {r} renv hq -> Atom {r} renv c h -> Atom {r} renv c h
  atomFromLet q hq ix a@(AtomDerived (MkDerivedRef n hd _)) =
    if n == q then (case decEq hq hd of { Yes Refl => AtomLet hq ix; No _ => a }) else a
  atomFromLet _ _ _ a = a

||| A closed term with each derived relation it reads by its name (a test's inner side: Check.Program unfolds a rule's
||| positive read into the rule) bound once by a let of its definition, every such read reading the let: a planner reads
||| a derived relation only through its definition, as a statement of its own. The definitions' own reads by name are
||| bound the same way, round by round to the definitions' depth.
export
bindDerivedReads : Definitions r -> Rel {r} [] [] h -> Rel {r} [] [] h
bindDerivedReads {r} d t0 = rounds (depthOf d) t0
  where
    bindOne : Rel {r} [] [] h' -> (QualName, DefinitionOf r) -> Rel {r} [] [] h'
    bindOne t (q, def) =
      if elem q (derivedReadsByName t)
        then mkLet def.defBody (readFromLet q def.defHeading (MkLetIx 0 Refl) (thinLets (Drop ThinId) t))
        else t

    rounds : Nat -> Rel {r} [] [] h' -> Rel {r} [] [] h'
    rounds Z t = t
    rounds (S f) t = rounds f (foldl bindOne t (mapToList d))

-- The column of the aggregated row a grouping's output column `o` is grouped by, where it is a grouping term that is a
-- plain column of that row; an aggregate, or a term beyond a column, is none.
groupKeyColumn : (fs : List (Attribute r)) -> Grouping {r} (inner :: ctx) fs -> Nat -> Lookup Nat
groupKeyColumn [] GroupNil _ = Missing
groupKeyColumn (_ :: _) (GroupKey (ECol (MkRowIx Z _) (MkColIx c _ _)) _) Z = Found c
groupKeyColumn (_ :: _) (GroupKey _ _) Z = Missing
groupKeyColumn (_ :: _) (GroupAgg _ _ _ _) Z = Missing
groupKeyColumn (_ :: fs) (GroupKey _ rest) (S o) = groupKeyColumn fs rest o
groupKeyColumn (_ :: fs) (GroupAgg _ _ _ rest) (S o) = groupKeyColumn fs rest o

-- The column of an existence test's one relation (row 0 of its region) a conjunct equates to column `j` of the tested
-- row (row 1): `t.c = l.j` either way round.
export
testedColumn : List (Expr {r} (th :: l :: ctx) TyBool) -> Nat -> Lookup Nat
testedColumn [] _ = Missing
testedColumn (c :: rest) j = case equalityRead c of
    EqualityOf (ECol (MkRowIx a _) (MkColIx ca _ _)) (ECol (MkRowIx b _) (MkColIx cb _ _)) => case (a, b) of
      (Z, S Z) => if cb == j then Found ca else testedColumn rest j
      (S Z, Z) => if ca == j then Found cb else testedColumn rest j
      _ => testedColumn rest j
    _ => testedColumn rest j

-- Each found, or Missing.
neFound : (Nat -> Lookup Nat) -> NonEmpty Nat -> Lookup (NonEmpty Nat)
neFound f (MkNonEmpty x xs) = case (f x, allFound f xs) of
  (Found y, Found ys) => Found (MkNonEmpty y ys)
  _ => Missing

-- A region under one existence test: the region's columns, and the test's one relation at the columns its conjuncts
-- equate to the region's asked ones.
testedColumns : NonEmpty Nat -> Rel {r} renv cenv l -> Rel {r} renv (l :: cenv) rh -> Lookup (List (QualName, NonEmpty Nat))

-- Each row of a region's atoms that reads a table, with its row number (the last atom row 0).
atomRows : Atoms {r} renv c out -> List (Nat, QualName)
atomRows AtomsNil = []
atomRows (AtomsSnoc rest a) = (case a of { AtomRel (MkRelRef q _ _ _) => [(0, q)]; _ => [] }) ++ map (\(i, q) => (S i, q)) (atomRows rest)
atomRows (AtomsBuiltin rest _ _) = map (\(i, q) => (S i, q)) (atomRows rest)

-- The column of row `i` of a region an output column projects plainly.
rowColumn : (hd : Heading r) -> Proj {r} ctx (attributes hd) -> Nat -> Nat -> Lookup Nat
rowColumn hd p i o = case lookupColAt hd o of
  ColFound _ c => case projOf p c of
    ECol (MkRowIx j _) (MkColIx pos _ _) => if j == i then Found pos else Missing
    _ => Missing
  ColMissing => Missing

||| Where a definition's arms take some of its output columns from: each relation an arm reads, with, for each output
||| column asked, in order, the column of that relation the arm holds it at. An arm is a region (each relation it reads
||| whose row its projection reads every asked column from plainly, one at least); a let read by one region over it
||| alone (the bound's, at the let column the region projects); a region under existence tests (the region's, and each
||| test's one relation at the column its conjuncts equate to the tested row's: `Pull ▷ PullTest` keyed where PullTest's
||| conjuncts equate its columns to Pull's); an aggregation over one relation (the group key's column); or a union of
||| such arms. A relation of a region holding not every asked column, or a test equating not every one, is keyed by no
||| one: its own lock is its serializer. Missing where an arm reads anything else or holds an asked column at no plain
||| column of a relation it reads, so its rows at the asked values are no rows of its relations at given columns.
export
armColumns : NonEmpty Nat -> Rel {r} renv cenv h -> Lookup (List (QualName, NonEmpty Nat))
armColumns outs (Join hd (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) _ p _ _) =
  mapLookup (\cs => [(q, cs)]) (neFound (plainColumn hd p) outs)
-- a region over several relations: each relation it reads whose row the projection reads every asked column from
armColumns outs (Join hd atoms _ p _ _) =
  case filterMapLookup (\(i, q) => mapLookup (\cs => (q, cs)) (neFound (rowColumn hd p i) outs)) (atomRows atoms) of
    [] => Missing
    held => Found held
armColumns outs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx 0 _))) _ p _ _) _) =
  case neFound (plainColumn hd p) outs of
    Found js => armColumns js bound
    Missing => Missing
armColumns outs (DJoin DSemi left right SemiOut _) = testedColumns outs left right
armColumns outs (DJoin DAnti left right AntiOut _) = testedColumns outs left right
armColumns outs (GroupBy hd (Join inner (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) _ p _ _) g _) =
  case neFound (groupKeyColumn (attributes hd) g) outs of
    Found cs => mapLookup (\qs => [(q, qs)]) (neFound (plainColumn inner p) cs)
    Missing => Missing
armColumns outs (FacetUnion a b rest _) = case (armColumns outs a, armColumns outs b, allArms rest) of
    (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
    _ => Missing
  where
    allArms : List (Rel {r} renv cenv h) -> Lookup (List (QualName, NonEmpty Nat))
    allArms [] = Found []
    allArms (x :: xs) = case (armColumns outs x, allArms xs) of
      (Found y, Found ys) => Found (y ++ ys)
      _ => Missing
armColumns _ _ = Missing

testedColumns outs left right = mapLookup (++ tested right) (armColumns outs left)
  where
    -- the test's one relation, where its conjuncts equate every asked column with a column of it; a test that does not
    -- is keyed by no one
    tested : Rel {r} renv (l :: cenv) rh -> List (QualName, NonEmpty Nat)
    tested (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef q _ _ _))) sel _ _ _) = case neFound (testedColumn sel) outs of
      Found ts => [(q, ts)]
      Missing => []
    tested _ = []
