||| planRel: an optimized logical term's join problem and plan. A match region's atoms become the region's relations
||| (tables by their planned seeks, relation parameters by `unnest`), its conjuncts local predicates, join edges and
||| constant predicates spelled once by Logical.Sql, its order and limit the region's; then selection. A union
||| plans each rule under the statement's common parameter bindings and orders the result once.
module Grizzle.Plan.Rel

import Data.List
import Data.List1
import Data.Fin
import Data.Vect
import Decidable.Equality
import Data.List.Elem
import Data.Singleton
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Rank
import Grizzle.Refusal
import Grizzle.Desc.Separator
import Grizzle.Desc.Ast as Desc
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Scan
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Decorrelate

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- planRel: an optimized Rel's plan over tables and relation parameters.

||| A positioned page's anchor: its rank index's Select of the page's direction (Sql.RankName.rankFnName), and the
||| columns of the page's relation its scope binds by equality (positions in its heading, in the index's order), whose
||| bound terms the Select is called with.
public export
record RankAt where
  constructor MkRankAt
  select : QualIdent
  ||| The ascending Select and the Counts, which a page of a range reads its position by.
  selectAsc : QualIdent
  countBelow : QualIdent
  countAtOrBelow : QualIdent
  scope : List Nat

||| Which statement of a read a plan is for: its whole result; or a keyset page's first page, or its page after an
||| anchor, each asking the page's rows (Logical.Sql's PageRows: the page's size + 1), the latter only the rows past
||| the anchor (its parts, Logical.Sql's AnchorPart, compared as one row with the page order's columns); or a
||| positioned page, the rows from the row at its position (Logical.Sql's PagePosition), which its rank index's Select
||| finds, compared as one row with the page order's columns.
public export
data PageStmt = WholeResult | FirstPage | AfterAnchor | AtPosition RankAt

-- A maximal consecutive run of anchor columns sharing one direction, each paired with its 0-based anchor-part index.
record AnchorRun where
  constructor MkAnchorRun
  runDir : Grizzle.Logical.Rel.Direction
  runParts : List1 (Nat, Bits32)

-- A page's anchor in a region: none; one uniform-direction row comparison on atom `atom`; or one disjoint prefix arm
-- of a mixed-direction keyset order on atom `atom` (equality on `eqPrefix`, strict `strictDir` comparison on
-- `strictRun`; `allCols` is the atom's full wanted order columns so tableAccesses recognizes RangeSeek).
data Anchor : Type where
  NoAnchor : Anchor
  AnchorOn : (atom : Nat) -> (columns : List1 Bits32) -> Grizzle.Logical.Rel.Direction -> Anchor
  AnchorArm : (atom : Nat) -> (allCols : List1 Bits32) -> (eqPrefix : List (Nat, Bits32)) -> (strictRun : List1 (Nat, Bits32)) -> (strictDir : Grizzle.Logical.Rel.Direction) -> Anchor

sameDirection : Grizzle.Logical.Rel.Direction -> Grizzle.Logical.Rel.Direction -> Bool
sameDirection Asc Asc = True
sameDirection Desc Desc = True
sameDirection _ _ = False

reverse1 : List1 a -> List1 a
reverse1 (x ::: xs) = go (x ::: []) xs
  where
    go : List1 a -> List a -> List1 a
    go acc [] = acc
    go acc (y :: ys) = go (y ::: forget acc) ys

-- Columns of one atom `a` grouped into maximal consecutive runs of one direction, each paired with its 0-based
-- anchor-part index. Missing if any key lies on another atom or is not a column key.
atomRuns : Bits32 -> Nat -> Grizzle.Logical.Rel.Direction -> List1 (Nat, Bits32) -> List WantedKey -> Lookup (List1 AnchorRun)
atomRuns _ _ d cur [] = Found (MkAnchorRun d (reverse1 cur) ::: [])
atomRuns a idx d cur (ColumnKey b c _ e :: rest) =
  if a /= b then Missing
  else if sameDirection d e then atomRuns a (S idx) d ((idx, c) ::: forget cur) rest
  else mapLookup (\rs => MkAnchorRun d (reverse1 cur) ::: forget rs) (atomRuns a (S idx) e ((idx, c) ::: []) rest)
atomRuns _ _ _ _ _ = Missing

-- Disjoint prefix arms for a mixed-direction keyset order on atom `a`: for runs R0 .. R_{k-1}, arm j states
-- R0 = $a0 ∧ .. ∧ R_{j-1} = $a_{j-1} ∧ Rj >_{dir_j} $a_j, emitted deepest tie-break first so arm 0 holds rows
-- immediately following the anchor. Pairwise disjoint and complete; each arm seeks the mixed-direction index in O(log n + k).
mixedAnchorArms : Nat -> List1 Bits32 -> List1 AnchorRun -> List1 Anchor
mixedAnchorArms a allCols (r0 ::: rs) = reverse1 (go [] r0 rs)
  where
    go : List (Nat, Bits32) -> AnchorRun -> List AnchorRun -> List1 Anchor
    go eqs r [] = AnchorArm a allCols eqs r.runParts r.runDir ::: []
    go eqs r (next :: more) =
      AnchorArm a allCols eqs r.runParts r.runDir ::: forget (go (eqs ++ forget r.runParts) next more)

-- When a wanted order's keys span multiple atoms (for example, `ReferenceTarget.identifier` and `LiveEntry.updatedAt`)
-- or rest on a non-table atom (for example, `p.keys.identifier` when equijoined to `LiveEntry.identifier`), resolve
-- every key onto one single atom (preferring a `TableRead`) that holds an equal column in `facts` for every key.
unifyWant : {0 q, sub : SomeRel r} -> {0 at : RegionAt q sub} -> (Bits32 -> Bool) -> Facts {r} q at -> Want WantedKey -> Want WantedKey
unifyWant isTable facts w@(Wants ks@(ColumnKey a0 _ _ _ :: rest)) =
  if andB (isTable a0) (all (\k => case k of { ColumnKey b _ _ _ => b == a0; _ => False }) rest) then w
  else
    let table = map (\a => (atomPosition a, columnClasses facts a)) (atomsOf facts)
        ordered = filter (\(a, _) => isTable a) table ++ filter (\(a, _) => not (isTable a)) table
        classOf : Bits32 -> Bits32 -> Lookup (ClassAt {r} q at)
        classOf a c = case lookupAssoc a table of
          Found cs => indexList (fromInteger (cast c)) cs
          Missing => Missing
        colFor : List (ClassAt {r} q at) -> ClassAt {r} q at -> Lookup Bits32
        colFor cs cls = go 0 cs
          where
            go : Bits32 -> List (ClassAt {r} q at) -> Lookup Bits32
            go _ [] = Missing
            go i (x :: xs) = if x == cls then Found i else go (i + 1) xs
        mapFound : (a -> Lookup b) -> List a -> Lookup (List b)
        mapFound _ [] = Found []
        mapFound f (x :: xs) = case (f x, mapFound f xs) of
          (Found y, Found ys) => Found (y :: ys)
          _ => Missing
        tryAtom : (Bits32, List (ClassAt {r} q at)) -> Lookup (List WantedKey)
        tryAtom (a, cs) = mapFound (\k => case k of
            ColumnKey b c o d =>
              if b == a then Found (ColumnKey b c o d)
              else case classOf b c of
                Found cls => mapLookup (\c' => ColumnKey a c' o d) (colFor cs cls)
                Missing => Missing
            ComputedKey _ _ _ => Missing) ks
     in case firstFound tryAtom ordered of
          Found ks' => Wants ks'
          Missing => w
unifyWant _ _ w = w

-- The anchor arm(s) for a statement's page and a region's wanted order: one uniform-direction AnchorOn (keyset and
-- positioned alike), or disjoint prefix AnchorArms for mixed-direction keyset AfterAnchor on one atom; positioned
-- pages remain strictly uniform-direction.
anchorsOf : PageStmt -> Want WantedKey -> Either PlanRefusal (List1 Anchor)
anchorsOf WholeResult _ = Right (NoAnchor ::: [])
anchorsOf FirstPage _ = Right (NoAnchor ::: [])
anchorsOf page want = case want of
  Wants (ColumnKey a c _ d :: ks) => case atomRuns a 1 d ((0, c) ::: []) ks of
    Missing => Left (FormNotPlanned PageOrderAcrossRelations)
    Found runs@(MkAnchorRun dir parts ::: rest) =>
      let atomIdx : Nat = fromInteger (cast a)
          allCols = case map snd parts of { x ::: xs => x ::: (xs ++ concatMap (\r => map snd (forget r.runParts)) rest) } in
      case (rest, page) of
        ([], _) => Right (AnchorOn atomIdx (map snd parts) dir ::: [])
        (_ :: _, AfterAnchor) => Right (mixedAnchorArms atomIdx allCols runs)
        (_ :: _, AtPosition _) => Left (FormNotPlanned PageOrderAcrossRelations)
        (_ :: _, WholeResult) => Right (NoAnchor ::: [])
        (_ :: _, FirstPage) => Right (NoAnchor ::: [])
  Wants (ComputedKey _ _ _ :: _) => Left (FormNotPlanned PageOrderedByComputed)
  Wants [] => Left (FormNotPlanned PageOfAtMostOneRow)
  WantUnplanned _ => Right (NoAnchor ::: [])

||| A derived publication's read binding a prefix of its declared key, as its publisher planned it: the prefix's columns
||| as positions in the import's heading, and the advice the read takes.
public export
record DerivedSeek where
  constructor MkDerivedSeek
  columns : List Bits32
  advice : List AdviceItem

||| How an import's publisher holds its rows: a table, sought by the index of the publication key the import binds (as
||| the publisher's DDL spells it; its columns as positions in the import's heading, in the index's order, any prefix
||| of them a range of it); or a derived relation, its whole planned read's advice and its read at each prefix of its declared key
||| (Plan.Catalogue's publication reads), shortest prefix first.
public export
data ImportPlan : Type where
  SeeksKey : QualIdent -> (columns : List Bits32) -> ImportPlan
  SeeksDerived : (whole : List AdviceItem) -> (prefixes : List DerivedSeek) -> ImportPlan

||| An imported relation as a principal's statement reads it: that principal's view, how its publisher holds its rows,
||| and whether either the publisher source view or the consumer import view carries `security_barrier = true`.
public export
record ImportTarget where
  constructor MkImportTarget
  view : QualIdent
  plan : ImportPlan
  barrier : ViewBarrier

||| A hoisted `Let` binding in scope: its shared CTE name, its planned worst-case growth class, and whether it carries
||| parent rows (`nestOrdinal` under `ModeCarryParents`). Every region reading the let emits a `CteRel` referencing
||| `cteName` by name rather than copying the bound `PlanEntry`.
public export
record SharedLetRef where
  constructor MkSharedLetRef
  cteName : PlanName
  growth : Growth
  carriesParent : Bool
  pin : AccessPin

||| A let's body planned as its own statement: a region reading a correlated/uncorrelated side lays it as a statement fence.
public export
record LetBody {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkLetBody
  {bodyHeading : Heading r}
  entry : PlanEntry {r} ip bodyHeading

||| A correlated lateral set's body planned as its own statement: carries its initial `PinDyn` plan alongside a
||| `planAt` closure so `lateralFences` can re-plan under the exact `PinLevel` (`PinConst` / `PinUnpinned`) of its
||| providers using the ONE `PinEnv` shared with the checker.
public export
record CorrelatedBody {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkCorrelatedBody
  {bodyHeading : Heading r}
  firstEntry : PlanEntry {r} ip bodyHeading
  plannedProv : PinLevel
  planAt : PinLevel -> Bits32 -> Either PlanRefusal (PlanEntry {r} ip bodyHeading, Bits32)

||| A correlated existence test planned as its own existence-shaped statement (UNION ALL, no order), laid as a
||| TestedOffsetZero StatementBody fence with sparse binding columns at correlation depth `depth`. `hoisted` are the
||| closed SharedTests lifted out of its body to the outermost statement's WITH; `planAt` re-plans its body at any
||| provider `PinLevel` and fresh `firstFree` when the test stands in a second or later disjunctive/anchor arm or
||| under a provider whose actual `PinLevel` differs from `plannedProv`.
public export
record FencedTest {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkFencedTest
  {bodyHeading : Heading r}
  depth : Nat
  cols : List Nat
  firstEntry : PlanEntry {r} ip bodyHeading
  0 firstShaped : ExistenceShaped firstEntry.node
  hoisted : List (SharedTest {r} ip)
  hoistedRegions : List (Nat, SharedTest {r} ip)
  plannedProv : PinLevel
  planAt : PinLevel -> Bits32 -> Either PlanRefusal (e : PlanEntry {r} ip bodyHeading ** (ExistenceShaped e.node, Bits32))

||| A side a binding reads that its own region does not lay, planned as a statement of its own where it is a subterm (planRel's
||| closedSides): a closed test's side (one of the statement's shared tests, which a region probes by name and never
||| lays, beside its statement-global region base), a correlated set's body (laid as a lateral statement fence), or a
||| correlated fenced existence test (laid as a TestedOffsetZero statement fence).
public export
data BindingSide : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
  TestedSide : (globalReg : Nat) -> SharedTest {r} ip -> BindingSide {r} ip
  CorrelatedSide : CorrelatedBody {r} ip -> BindingSide {r} ip
  UncorrelatedSide : LetBody {r} ip -> BindingSide {r} ip
  FencedTestSide : FencedTest {r} ip -> BindingSide {r} ip

-- Deduplicate shared CTEs by their CTE plan name, preserving first-seen order (matching PG19 WITH order).
nubShared : List (SharedTest {r} ip) -> List (SharedTest {r} ip)
nubShared = go []
  where
    go : List Bits32 -> List (SharedTest {r} ip) -> List (SharedTest {r} ip)
    go _ [] = []
    go seen (t :: ts) =
      let nm = (sharedCteName t).planNumber in
      if elem nm seen then go seen ts
      else t :: go (nm :: seen) ts

||| The shared tests among a binding's sides (direct closed sides and those hoisted out of correlated fenced tests).
sharedOf : List (Nat, BindingSide {r} ip) -> List (SharedTest {r} ip)
sharedOf xs = nubShared (raw xs)
  where
    raw : List (Nat, BindingSide {r} ip) -> List (SharedTest {r} ip)
    raw [] = []
    raw ((_, TestedSide _ t) :: rest) = t :: raw rest
    raw ((_, CorrelatedSide _) :: rest) = raw rest
    raw ((_, UncorrelatedSide _) :: rest) = raw rest
    raw ((_, FencedTestSide ft) :: rest) = ft.hoisted ++ raw rest

||| The statement-global region keys of every shared test among a binding's sides.
sharedRegionsOf : List (Nat, BindingSide {r} ip) -> List (Nat, SharedTest {r} ip)
sharedRegionsOf [] = []
sharedRegionsOf ((_, TestedSide g t) :: rest) = (g, t) :: sharedRegionsOf rest
sharedRegionsOf ((_, CorrelatedSide _) :: rest) = sharedRegionsOf rest
sharedRegionsOf ((_, UncorrelatedSide _) :: rest) = sharedRegionsOf rest
sharedRegionsOf ((_, FencedTestSide ft) :: rest) = ft.hoistedRegions ++ sharedRegionsOf rest

||| What planRel reads besides the term: the program's declaration path; the demands and their planned seeks in the
||| installation's index plan `ip` (Analysis.Index.planIndexes of the program's demandsOfRel); the atoms' sizes
||| (Analysis.Bounds); the catalogue's spelling (Logical.Build's baseRender); the spelled name of each index (Ddl's);
||| and the first occurrence and plan name number free in the statement. Its terms are Spells, spelled under the
||| statement that prints them (Plan.Project), so a plan states no parameter.
|||
||| `lets` are the bodies of the lets the term reads, by position (Logical.Rel's LetIx: position 0 the innermost), each
||| planned as its own statement, which a region reading the let lays as a statement fence (letFences).
||| Whether a term's output multiplicity matters (a top-level read, a FencedLet CTE, an aggregation's input, or a
||| correlated set) or only whether it holds any row (inside a fenced or shared existence test, where `SetHead` drops
||| `SELECT DISTINCT` cleanly under BagTheory's semijoin/antijoin support soundness).
public export
data RowMultiplicity = KeepDeclaredRows | ExistenceBagRows

public export
record PlanInputs {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkPlanInputs
  ||| The checked catalogue the index plan is of: its relations' and columns' names, the print boundary.
  checked : Singleton s
  origin : DeclPath
  ||| The relations the program declares it reads whole: the only tables a seek binding no column may read.
  scans : DeclaredScans
  demands : List (SeekDemand s)
  seeks : Seeks ip demands
  sizes : AtomSizes
  catalogue : (CatalogRender r)
  ||| Each index of the plan's name, by its position in the plan (Analysis.Index.seekMember): every seek's index has one.
  indexIdent : (ix : Index s) -> Elem ix ip.indexes -> QualIdent
  firstFree : Bits32
  ||| Which statement of the read this plan is: its whole result, or a keyset page's (PageStmt).
  page : PageStmt
  ||| Each imported relation's barrier view of the principal the statement runs as: an import is read through it alone.
  imports : TotalMap QualName ImportTarget
  lets : List SharedLetRef
  ||| The term's first region in its statement's walk (Analysis.Closure.decompose's, which the demands are numbered by): a
  ||| let's body's regions follow its bound's.
  regionBase : Nat
  ||| The closed inner sides of the term's binding's existence tests (each reading no row of the binding: planned as its
  ||| own statement where it is a subterm, planRel's closedSides), by its test's inner region (tested's numbering, the
  ||| binding's region 0): each a shared test of the statement (SharedTest), which every region testing it probes by
  ||| name, so a test laid in several arms is still computed once. Each correlated set of the binding (a dependent join
  ||| over it, Check.Program's stepChain) is here too, by the region its rows start at: planned over its correlation
  ||| row, laid as a lateral statement fence (lateralFences).
  closed : List (Nat, BindingSide {r} ip)
  ||| Whether the term's output rows keep declared deduplication (`KeepDeclaredRows`) or may drop `SELECT DISTINCT`
  ||| because only existence of any row is tested (`ExistenceBagRows`).
  multiplicity : RowMultiplicity
  ||| Wide-region fence seeding mode: `DefaultSeeding` for non-judge reads, `PinSeeding` for writes and write judges.
  seeding : FenceSeeding

||| A planned term: its entry and the next occurrence and plan name number free in the statement.
public export
record PlannedRel {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkPlannedRel
  entry : PlanEntry {r} ip h
  nextFree : Bits32

||| A planned term whose statement holds the shared tests `ts` (its closed test sides, planned before it) besides its own,
||| deduplicated by CTE plan name so reused shared tests are emitted once in WITH.
withShared : List (SharedTest {r} ip) -> PlannedRel {r} ip h -> PlannedRel {r} ip h
withShared ts pr = { entry.shared $= (\xs => nubShared (ts ++ xs)) } pr

||| What one atom of a region reads, for this slice: a table, by its stored relation's reference (a derived relation's
||| is a DerivedRef, never one: no table holds its rows), a rows parameter, a values list's constant rows, a let's rows (by
||| its position, read as the statement fence its body is laid as), or a form this slice does not plan.
public export
data AtomRead : (0 r : Roster) -> Type where
  TableRead : RelRef {r} hd -> (AtomRead r)
  RowsRead : RowsSource -> (Heading r) -> (AtomRead r)
  ValuesRead : (h : Heading r) -> List (LitRow {r} (attributes h)) -> (AtomRead r)
  ||| A set-returning builtin after `before` atoms of its region, its arguments over their rows.
  BuiltinRead : (before : Nat) -> Builtin {r} ctx f -> (AtomRead r)
  LetRead : (position : Nat) -> (Heading r) -> (AtomRead r)
  ||| A correlated set after `before` rows of its region (its atoms', then the sets before it): its correlation row's
  ||| heading and that row over those rows, the statement region its rows start at, and its rows' heading.
  LateralRead : (before : Nat) -> (bl : Heading r) -> Proj {r} ctx (attributes bl) -> (region : Nat) -> (rh : Heading r) -> (AtomRead r)
  OtherRead : Unimplemented -> (AtomRead r)

export
atomRead : Atom {r} renv cenv h -> (AtomRead r)
atomRead (AtomRel ref) = TableRead ref
-- a derived relation has no table: a program reads its definition's arms placed into its own rule (Check.Program), so one read by
-- name here is refused, never printed as a table
atomRead (AtomDerived _) = OtherRead DerivedReadByName
atomRead (AtomRows p hd) = RowsRead p hd
atomRead (AtomLet hd ix) = LetRead (letPos ix) hd
atomRead (AtomValues h rows) = ValuesRead h rows
atomRead (AtomCall fn _ _) = OtherRead (CallRead fn)

export
atomReads : Atoms {r} renv cenv out -> List (AtomRead r)
atomReads AtomsNil = []
atomReads (AtomsSnoc rest a) = atomReads rest ++ [atomRead a]
atomReads (AtomsBuiltin rest b hd) = atomReads rest ++ [BuiltinRead (atomsCount rest) b]

||| A region's atoms' reads (atomReads), each with the closure's atom for it (Analysis.Closure's atomsAt), walked
||| together, so every read has its atom.
export
atomReadsAt : (atoms : Atoms {r} renv cenv out) -> AtomsAt {r} q at atoms -> List (AtomRead r, AtomAt {r} q at)
atomReadsAt AtomsNil NoAtomsAt = []
atomReadsAt (AtomsSnoc rest a) (AtomsAtSnoc t x) = atomReadsAt rest t ++ [(atomRead a, x)]
atomReadsAt (AtomsBuiltin rest b hd) (AtomsAtBuiltin t x) = atomReadsAt rest t ++ [(BuiltinRead (atomsCount rest) b, x)]


||| A binding region's correlated sets (Check.Program's dependent joins of its row so far over a correlated set), each
||| over the rows before it: its correlation row's heading and that row read there (the binding row so far), the
||| statement region its rows start at (relative to the term planned), its rows' heading and its rows' term. Each is
||| one more relation of the region: a lateral statement fence, re-run per row of the relations its row reads.
public export
data Laterals : List (Heading r) -> List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  NoLaterals : Laterals {r} renv cenv out out
  Lateral : Laterals {r} renv cenv out mid -> (bl : Heading r) -> Proj mid (attributes bl) -> (region : Nat) -> (rh : Heading r)
         -> Rel renv (bl :: cenv) rh -> Laterals renv cenv out (rh :: mid)

export
latsThin : Laterals {r} renv cenv out outL -> Thin out outL
latsThin NoLaterals = ThinId
latsThin (Lateral rest _ _ _ _ _) = Drop (latsThin rest)

||| A region's correlated sets as its reads after its `k` atoms, each after the rows before it.
export
latReads : Nat -> Laterals {r} renv cenv out outL -> List (AtomRead r)
latReads _ NoLaterals = []
latReads k (Lateral rest bl p reg rh _) = let rs = latReads k rest in rs ++ [LateralRead (k + length rs) bl p reg rh]

export
headingOfRead : (AtomRead r) -> Lookup (Heading r)
headingOfRead (TableRead (MkRelRef _ hd _ _)) = Found hd
headingOfRead (RowsRead _ hd) = Found hd
headingOfRead (ValuesRead hd _) = Found hd
headingOfRead (BuiltinRead _ b) = Found (builtinHeading (fnOfBuiltin b))
headingOfRead (LetRead _ hd) = Found hd
headingOfRead (LateralRead _ _ _ _ rh) = Found rh
headingOfRead (OtherRead _) = Missing

export
toB32 : Nat -> Bits32
toB32 n = fromInteger (natToInteger n)

export
toNat : Bits32 -> Nat
toNat b = fromInteger (cast b)

||| An Outcome as a planner result.
export
spelled : Outcome a -> Either PlanRefusal a
spelled (Done x) = Right x
spelled (Refused rs) = Left (TermRefused rs)
spelled (Internal ice) = Left (TermBroken ice)

export
traverseE : (a -> Either PlanRefusal b) -> List a -> Either PlanRefusal (List b)
traverseE _ [] = Right []
traverseE f (x :: xs) = case f x of
  Left why => Left why
  Right y => case traverseE f xs of
    Left why => Left why
    Right ys => Right (y :: ys)

-- The column positions an expression reads as plain columns (`ECol`), by row and column.
mutual
  export
  argPlainCols : Args {r} ctx ts -> List (Nat, Nat)
  argPlainCols ArgNil = []
  argPlainCols (ArgCons x xs) = plainCols x ++ argPlainCols xs

  export
  plainCols : Expr {r} ctx tp -> List (Nat, Nat)
  plainCols (ECol rg c) = [(rowPos rg, colPos c)]
  plainCols _ = []

export
argCount : Args {r} ctx ts -> Nat
argCount ArgNil = 0
argCount (ArgCons _ xs) = S (argCount xs)

||| An equality of two plain columns: their (row, column) positions.
export
columnEquality : Expr {r} ctx TyBool -> Lookup ((Nat, Nat), (Nat, Nat))
columnEquality (EApply (FnCompare CmpEq _) as) = case (argCount as, argPlainCols as) of
  (2, [a, b]) => Found (a, b)
  _ => Missing
columnEquality _ = Missing

export
isEqualityConjunct : Expr {r} ctx TyBool -> Bool
isEqualityConjunct (EApply (FnCompare CmpEq _) _) = True
isEqualityConjunct _ = False

||| Whether a conjunct is an order comparison (`<`, `<=`, `>`, `>=`) of a column of row `row` among `cols`: a seek
||| ranging over that column after its equality prefix states it as its index condition.
orderComparisonOn : (row : Nat) -> List Bits32 -> Expr {r} ctx TyBool -> Bool
orderComparisonOn row cols c = case comparisonRead c of
    ComparisonOf a b => orB (on a) (on b)
    NotAComparison => False
  where
    on : Expr {r} ctx t -> Bool
    on (ECol rw c) = andB (rowPos rw == row) (elem (toB32 (colPos c)) cols)
    on _ = False

||| The atoms (0-based, rule order) an expression reads, n the region's atom count (atom i is row n - 1 - i).
export
atomsReadBy : Nat -> ThinMask -> List Nat
atomsReadBy n m = filter (\i => maskHas m (minus n (S i))) (natsBelow n)

||| The renderer a region's terms are spelled under once its occurrences are bound: row j below n is atom n - 1 - j
||| (atom 0 pushed first, as the rule binds them), read through `cols` at its occurrence; the rows past the region's
||| are the statement's own.
renderBound : {0 ar : Nat} -> (SqlRender r) ar -> Nat -> (Nat -> OccId) -> (OccId -> Nat -> Outcome (SqlExpr ar NotNull)) -> (SqlRender r) ar
renderBound rg n occOf cols = MkSqlRender rg.catalogue ({ stmtColumn := col } rg.statement)
  where
    col : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
    col j p = if j < n then cols (occOf (minus n (S j))) p else stmtColumn rg.statement (minus j n) p

-- Map a correlation-row index in the term's context through skipped unread binding rows (`False`, from locally-closed
-- `SharedTest` sides that drop `b` or `(l, b)` without rewriting the subterm) and live outer correlation rows (`True`);
-- an empty map is the identity.
effectiveRow : List Bool -> Nat -> Lookup Nat
effectiveRow [] j = Found j
effectiveRow (True :: rest) Z = Found Z
effectiveRow (True :: rest) (S j) = mapLookup S (effectiveRow rest j)
effectiveRow (False :: _) Z = Missing
effectiveRow (False :: rest) (S j) = effectiveRow rest j

mappedStmt : {0 r : Roster} -> {0 ar : Nat} -> List Bool -> (StatementSpelling r) ar -> (StatementSpelling r) ar
mappedStmt [] st = st
mappedStmt rm st =
  { stmtColumn := \j, p => case effectiveRow rm j of
                             Found j' => st.stmtColumn j' p
                             Missing => Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) } st

||| A region term as a Spell: the occurrences it reads (exprMask, exactly), each with its columns' names in its
||| heading's order (`atoms`, the region's atoms ascending, each beside its columns), and its SQL once Plan.Project has
||| bound them in the region applying it.
termSpell : List Bool -> (CatalogRender r) -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Expr {r} ctx tp -> (Spell r)
termSpell rm cat n occOf atoms e =
  MkSpell (map (\ac => (occOf (fst ac), snd ac)) (filter (\ac => maskHas (exprMask e) (minus n (S (fst ac)))) atoms))
    (\st, cols => exprSql (renderBound (MkSqlRender cat (mappedStmt rm st)) n occOf cols) e)

||| The region's atom at position `i`.
export
atomAt : Facts {r} q at -> Nat -> Lookup (AtomAt q at)
atomAt f i = findFirst (\a => atomPosition a == toB32 i) (atomsOf f)

||| The classes of every column of the region's atoms at the given positions.
classesOfAtoms : Facts {r} q at -> List Nat -> List (ClassAt q at)
classesOfAtoms f is = concatMap (\b => case atomAt f b of
                                         Found a => columnClasses f a
                                         Missing => []) is

-- ---------------------------------------------------------------------------------------------------------------
-- Drafts: the region as the builder states it, its relations by their positions (atoms first, then the existence
-- tests that join it), fixed once its width is known (`regionAtWidth`): every position becomes its region's Fin there.

||| A column of the relation at position `rel`, its occurrence and name.
record DraftCol where
  constructor MkDraftCol
  rel : Nat
  occurrence : OccId
  col : SqlIdent

||| A key of the region's wanted order: a column of one of its relations with its output label, or an output column by its label.
data DraftKey = DraftColumn DraftCol SqlIdent | DraftOutput SqlIdent

||| A planned access, the relations its probes read, whether those providers bind an equality key (`NeedsEquality`) or
||| only an order range (`NeedsRangeOnly`), the order it delivers by position, and whether its own seek keys are bound
||| by a dynamic pin.
record DraftAccess {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) (0 source : RelSource {r} fv) where
  constructor MkDraftAccess
  scan : ScanFor {r} ip source
  needs : List Nat
  needsKind : NeedsPinKind
  visits : CardBound
  order : List (DraftCol, SortDir)
  pin : AccessPin

record DraftRel {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) where
  constructor MkDraftRel
  source : RelSource {r} fv
  heading : (Heading r)
  columns : List (OccId, SqlIdent)
  accesses : NonEmpty (DraftAccess {r} ip fv source)

mapSeedingEnv : (PinEnv -> PinEnv) -> FenceSeeding -> FenceSeeding
mapSeedingEnv _ DefaultSeeding = DefaultSeeding
mapSeedingEnv f (PinSeeding env) = PinSeeding (f env)

liftDraftSource : (Fin a -> Fin b) -> RelSource {r} a -> RelSource {r} b
liftDraftSource _ (TableRel o q t) = TableRel o q t
liftDraftSource _ (ArrayRows o s) = ArrayRows o s
liftDraftSource _ (BuiltinRows o c) = BuiltinRows o c
liftDraftSource g (FencedRel sig f) = FencedRel sig (g f)
liftDraftSource _ (ImportView o q v rd b) = ImportView o q v rd b
liftDraftSource _ (CteRel o nm p) = CteRel o nm p

liftDraftScan : (g : Fin a -> Fin b) -> {0 src : RelSource {r} a} -> ScanFor {r} ip src -> ScanFor {r} ip (liftDraftSource g src)
liftDraftScan _ (IndexScan s) = IndexScan s
liftDraftScan _ (WholeScan d) = WholeScan d
liftDraftScan _ ValuesScan = ValuesScan
liftDraftScan _ FunctionScan = FunctionScan
liftDraftScan _ FencedScan = FencedScan
liftDraftScan _ (ViewScan eq) = ViewScan eq
liftDraftScan _ (CteScan gr) = CteScan gr

liftDraftAccess : (g : Fin a -> Fin b) -> {0 src : RelSource {r} a} -> DraftAccess {r} ip a src -> DraftAccess {r} ip b (liftDraftSource g src)
liftDraftAccess g (MkDraftAccess sc ns nk vis ord pn) = MkDraftAccess (liftDraftScan g sc) ns nk vis ord pn

liftDraftRel : (Fin a -> Fin b) -> DraftRel {r} ip a -> DraftRel {r} ip b
liftDraftRel g (MkDraftRel src hd cols accs) = MkDraftRel (liftDraftSource g src) hd cols (neMap (liftDraftAccess g) accs)

needsPinLevelNat : (Nat -> PinLevel) -> List Nat -> PinLevel
needsPinLevelNat _ [] = PinUnpinned
needsPinLevelNat f (x :: xs) = go (f x) xs
  where
    go : PinLevel -> List Nat -> PinLevel
    go PinUnpinned _ = PinUnpinned
    go acc [] = acc
    go acc (y :: ys) = case f y of
      PinUnpinned => PinUnpinned
      PinConst => go acc ys
      PinDyn => go PinDyn ys

-- Compute the `PinLevel` of every draft relation in `drs` using the ONE `Plan.Node.accessPinLevel` and
-- `Plan.Node.fenceLevelOf` fixpoint (shared identically with `Plan.Enumerate` and `Plan.Node.checkRegionPlan`).
draftPinLevels : {fv : Nat} -> PinEnv -> Tele (Fence {r} ip) fv -> List (DraftRel {r} ip fv) -> Nat -> PinLevel
draftPinLevels env laid drs =
  let m = length drs
      levels = go m (m + m) (replicate m PinUnpinned) in
  \i => case indexList i levels of
          Found lv => lv
          Missing => PinUnpinned
  where
    fenceLvl : Fin fv -> PinLevel -> PinLevel
    fenceLvl = fenceLevelOf env laid

    toRelSet : (m : Nat) -> List Nat -> RelSet m
    toRelSet m ns = fromMembers (mapMaybe (\k => natToFin k m) ns)

    relLevelFn : (m : Nat) -> List PinLevel -> Fin m -> PinLevel
    relLevelFn _ cur j = case indexList (finToNat j) cur of
      Found lv => lv
      Missing => PinUnpinned

    draftAccLevel : (m : Nat) -> (Fin m -> PinLevel) -> DraftRel {r} ip fv -> PinLevel
    draftAccLevel m cur dr = case dr.source of
      FencedRel sig f =>
        foldl (\acc, a =>
          let lv = if isLateral sig.kind
                     then fenceLvl f (needsPinLevel cur (toRelSet m a.needs))
                     else fenceLvl f PinUnpinned in
          maxPinLevel acc lv) PinUnpinned (neToList dr.accesses)
      _ =>
        foldl (\acc, a =>
          let accNode : Access {r} ip m dr.source = MkAccess a.scan (toRelSet m a.needs) a.needsKind a.visits [] a.pin in
          maxPinLevel acc (accessPinLevel env cur dr.source accNode))
          PinUnpinned (neToList dr.accesses)

    step : (m : Nat) -> List PinLevel -> List PinLevel
    step m cur =
      let curF = relLevelFn m cur in
      zipWith (\lv, dr => maxPinLevel lv (draftAccLevel m curF dr)) cur drs

    go : (m : Nat) -> Nat -> List PinLevel -> List PinLevel
    go _ Z cur = cur
    go m (S f) cur =
      let next = step m cur in
      if next == cur then cur else go m f next

||| Where an edge joins: anywhere in its region, or only among the relations of one existence test (its own and its
||| nested tests'), which PostgreSQL runs once for each row of the relations the test reads beside them. A key of an edge
||| within a test whose class reaches a relation outside the test is that row's value on both sides, each side's filter, no
||| join clause, so it is no key there (atWidth).
data EdgeScope = WholeRegion | WithinTest (List Nat)

record DraftEdge {0 r : Roster} where
  constructor MkDraftEdge
  kind : JoinType
  left : List1 Nat
  right : List1 Nat
  pred : (PredRef r)
  keys : List (DraftCol, DraftCol)
  ||| The predicate is exactly the equalities of `keys`.
  keysOnly : Bool
  scope : EdgeScope

||| How a region member's rows are counted (planRegionOf's rowsIn), one per member, so none is counted as no rows: one
||| of the closure's atoms through the closure (Analysis.Bounds over the atoms together), a correlated set by its visits
||| per row of the relations it reads, and a relation an existence test adds (which the closure does not hold) by its own
||| accesses, each by the relations it needs and the rows it visits.
public export
data Counted : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  ByClosure : AtomAt {r} q at -> Counted {r} q at
  ByVisits : CardBound -> Counted {r} q at
  BySeeks : NonEmpty (List Nat, CardBound) -> Counted {r} q at

||| What a region read is before its relation is drafted: one of the closure's atoms (counted through the closure), or a
||| correlated set (counted by its relation's visits).
data MemberRead : (0 q : (SomeRel r)) -> (0 at : RegionAt {r} q sub) -> Type where
  AtomMember : AtomAt {r} q at -> MemberRead {r} q at
  SetMember : MemberRead {r} q at

||| A drafted read's count: an atom's through the closure; a correlated set's by the visits of its one access.
countOf : MemberRead {r} q at -> DraftRel {r} ip fv -> Counted {r} q at
countOf (AtomMember a) _ = ByClosure a
countOf SetMember d = ByVisits d.accesses.neHead.visits

||| An existence-tested relation's count: its accesses, each by the relations it needs and the rows it visits.
seeksOf : NonEmpty (DraftAccess {r} ip fv source) -> NonEmpty (List Nat, CardBound)
seeksOf (MkNonEmpty a as) = MkNonEmpty (a.needs, a.visits) (map (\x => (x.needs, x.visits)) as)

||| A region at its width: its relations, edges, local predicates and wanted order over its `w` relations, and each
||| relation's member data (`c`: how planRegionOf counts its rows), held beside it by position.
public export
record AtWidth {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) (0 c : Type) (w : Nat) where
  constructor MkAtWidth
  rels : Vect w (RegionRel {r} ip fv w)
  counted : Vect w c
  edges : List (Edge {r} w)
  locals : List (LocalPred {r} w)
  want : List (SortKey w)

||| Position `i` of a region of `w` relations.
finBelow : (w : Nat) -> Nat -> Lookup (Fin w)
finBelow Z _ = Missing
finBelow (S _) Z = Found FZ
finBelow (S k) (S i) = mapLookup FS (finBelow k i)

||| Every position of a draft region as its Fin, refused (an internal error) past the region's relations.
atWidth : (ds : List (DraftRel {r} ip fv, c)) -> List (DraftEdge {r}) -> List (JoinType, List Nat, Nat) -> List DraftCol -> List ((PredRef r), Nat) -> List (DraftKey, SortDir)
        -> Either PlanRefusal (AtWidth {r} ip fv c (length ds))
atWidth {r} {fv} ds es testedEdges fixed ls ks =
  [| (\rs, es', lcs, wk => MkAtWidth rs (map snd (fromList ds)) es' lcs wk) (traverse (rel . fst) (fromList ds)) allEdges
              (traverseE (\pr => map (MkLocalPred (fst pr)) (at (snd pr))) ls) (traverseE wantKey ks) |]
  where
    at : Nat -> Either PlanRefusal (Fin (length ds))
    at i = case finBelow (length ds) i of
      Found f => Right f
      Missing => Left (PositionPastRegion i)

    set : List Nat -> Either PlanRefusal (RelSet (length ds))
    set is = map fromMembers (traverseE at is)

    col : DraftCol -> Either PlanRefusal (ColRef (length ds))
    col c = map (\f => MkColRef f c.occurrence c.col) (at c.rel)

    key : (DraftCol, SortDir) -> Either PlanRefusal (SortKey (length ds))
    key (c, d) = map (\x => MkSortKey (SortColumn x) d) (col c)

    wantKey : (DraftKey, SortDir) -> Either PlanRefusal (SortKey (length ds))
    wantKey (DraftColumn c l, d) = map (\x => MkSortKey (SortColumnAs x l) d) (col c)
    wantKey (DraftOutput l, d) = Right (MkSortKey (SortOutput l) d)

    edge : DraftEdge {r} -> Either PlanRefusal (Edge {r} (length ds))
    side : List1 Nat -> Either PlanRefusal (Side (length ds))
    side (x ::: xs) = [| MkSide (at x) (set xs) |]

    -- a column by its relation and name
    ident : DraftCol -> (Nat, SqlIdent)
    ident c = (c.rel, c.col)

    -- the region's key equalities, each a pair of columns
    equalities : List ((Nat, SqlIdent), (Nat, SqlIdent))
    equalities = map (\kv => (ident (fst kv), ident (snd kv))) (concatMap (.keys) es)

    -- a key column's class: the columns the region's key equalities reach from it, transitively. Each round that does
    -- not stop adds a column, and the equalities hold at most twice their number of columns, so that many rounds reach
    -- every one.
    classOf : DraftCol -> List (Nat, SqlIdent)
    classOf x = grow (2 * length equalities) [ident x]
      where
        grow : Nat -> List (Nat, SqlIdent) -> List (Nat, SqlIdent)
        grow Z cl = cl
        grow (S k) cl =
          let reached = nub (cl ++ concatMap (\(a, b) => if elem a cl then [b] else if elem b cl then [a] else []) equalities) in
          if length reached == length cl then cl else grow k reached

    -- whether a class lies where its edge joins: anywhere for an edge of the whole region, among the test's relations
    -- for an edge within a test
    inScope : EdgeScope -> List (Nat, SqlIdent) -> Bool
    inScope WholeRegion _ = True
    inScope (WithinTest rs) cl = all (\c => elem (fst c) rs) cl

    -- a key pair as a key: none where its class holds a fixed column, or reaches past a test its edge joins within
    -- (PostgreSQL holds the equality as each side's filter by that value, no join clause)
    pairOf : EdgeScope -> (DraftCol, DraftCol) -> Either PlanRefusal (List (EquiPair (length ds)))
    pairOf sc (x, y) =
      let cl = classOf x in
      if any (\f => elem (ident f) cl) fixed || not (inScope sc cl) then Right []
        else [| (\a, b, rs => [MkEquiPair a b rs]) (col x) (col y) (set (nub (map fst cl))) |]

    equi : DraftEdge {r} -> Either PlanRefusal (EquiKeys (length ds))
    equi e = if e.keysOnly
      then map (\ps => case concat ps of { [] => NoEquiKeys; (p :: more) => HasEquiKeys (p ::: more) }) (traverseE (pairOf e.scope) e.keys)
      else Right NoEquiKeys

    edge e = [| (\l, rg, ks => case e.kind of
                              JoinInner => InnerEdge l rg e.pred ks
                              JoinSemi => SemiEdge l rg e.pred ks
                              JoinAnti => AntiEdge l rg e.pred ks)
                (side e.left) (side e.right) (equi e) |]

    access : DraftAccess {r} ip fv source -> Either PlanRefusal (Access {r} ip (length ds) source)
    access a = [| (\ns, os => MkAccess a.scan ns a.needsKind a.visits os a.pin) (set a.needs) (traverseE key a.order) |]

    rel : DraftRel {r} ip fv -> Either PlanRefusal (RegionRel {r} ip fv (length ds))
    rel d = case d.accesses of
      MkNonEmpty a as => [| (\x, xs => MkRegionRel d.source d.heading d.columns (MkNonEmpty x xs)) (access a) (traverseE access as) |]

    -- A builtin's or a lateral fence's reference to each relation its arguments or its correlation row read, as an edge
    -- applying no predicate, so the enumeration joins it only below them (its FROM item reads their columns, laterally).
    -- TestedOffsetZero fences carry their own JoinSemi/JoinAnti LateralEdges in `testedEdges`.
    lateral : (Nat, DraftRel {r} ip fv) -> Either PlanRefusal (List (Edge {r} (length ds)))
    lateral (i, d) = case d.source of
      BuiltinRows _ _ => providers i d
      FencedRel sig _ => if sig.kind == LateralOffsetZero then providers i d else Right []
      _ => Right []
      where
        providers : Nat -> DraftRel {r} ip fv -> Either PlanRefusal (List (Edge {r} (length ds)))
        providers j e = traverseE (\p => [| (\x, y => LateralEdge JoinInner (MkSide x noRels) (MkSide y noRels)) (at p) (at j) |]) e.accesses.neHead.needs

    -- Each correlated fenced existence test as one LateralEdge (JoinSemi or JoinAnti) from its providers to its fence.
    testedEdge : (JoinType, List Nat, Nat) -> Either PlanRefusal (Edge {r} (length ds))
    testedEdge (jt, provs, j) = case provs of
      (p :: ps) => [| (\l, rg => LateralEdge jt l rg) (side (p ::: ps)) (map (\y => MkSide y noRels) (at j)) |]
      [] => [| (\x, y => LateralEdge jt (MkSide x noRels) (MkSide y noRels)) (at 0) (at j) |]

    -- The region's components: its relations, merged along every edge (each edge's sides one component), in the order
    -- of their least members.
    components : List (Edge {r} (length ds)) -> List (List (Fin (length ds)))
    components xs =
      let start = map (\i => [i]) (Data.Fin.List.allFins (length ds))
          merged = foldl (\cs, e => let touched = union e.left e.right
                                        (inside, outside) = partition (\c => any (\i => elem i (members touched)) c) cs in
                                    case inside of
                                      [] => cs
                                      _ => outside ++ [sort (concat inside)]) start xs in
      sortBy (\a, b => compare (map finToNat a) (map finToNat b)) merged

    -- A cross edge between each component and the next, so a region no predicate connects is still one join problem:
    -- each component joined first, then the components crossed (an inner join `ON true`).
    crossEdges : List (List (Fin (length ds))) -> List (Edge {r} (length ds))
    crossEdges [] = []
    crossEdges (a :: rest) = go a rest
      where
        go : List (Fin (length ds)) -> List (List (Fin (length ds))) -> List (Edge {r} (length ds))
        go _ [] = []
        go prev (b :: bs) = case (prev, b) of
          (x :: xs, y :: ys) => CrossEdge (MkSide x (fromMembers xs)) (MkSide y (fromMembers ys)) :: go b bs
          _ => go b bs

    -- A side of several relations that no predicate inside it connects: a cross edge between each of its components,
    -- so every side an edge stands over is one connected set the enumeration builds. A test's inner side (a one-row
    -- constant atom detached between its atoms, Opt's ConstantRow, leaves its neighbours joined by literals alone) is
    -- crossed inside its EXISTS; an inner join's side (a probe whose key reads two atoms no predicate joins, such as
    -- g.added(parent) and a relation parameter) is crossed before the probe.
    sideCrosses : List (Edge {r} (length ds)) -> List (Edge {r} (length ds))
    sideCrosses found = concatMap within (nub (filter (\s => setSize s > 1) (concatMap (\e => [e.left, e.right]) found)))
      where
        within : RelSet (length ds) -> List (Edge {r} (length ds))
        within s = crossEdges (filter (\c => any (\i => elem i (members s)) c)
                                      (components (filter (\e => subsetOf (union e.left e.right) s) found)))

    allEdges : Either PlanRefusal (List (Edge {r} (length ds)))
    allEdges = case (traverseE edge es, traverseE lateral (zip (natsBelow (length ds)) (map fst ds)), traverseE testedEdge testedEdges) of
      (Right xs, Right ls, Right ts) => let found = xs ++ concat ls ++ ts
                                            inner = sideCrosses found in Right (found ++ inner ++ crossEdges (components (found ++ inner)))
      (Left why, _, _) => Left why
      (_, Left why, _) => Left why
      (_, _, Left why) => Left why

||| A draft region of at least one relation (`d`, then `ds`) at its width (`S w`): a region of none is no join problem
||| (planRegionOf plans it as one row, Plan.Node's ConstRow).
regionAtWidth : (DraftRel {r} ip fv, c) -> List (DraftRel {r} ip fv, c) -> List (DraftEdge {r}) -> List (JoinType, List Nat, Nat) -> List DraftCol -> List ((PredRef r), Nat) -> List (DraftKey, SortDir)
              -> Either PlanRefusal (w : Nat ** AtWidth {r} ip fv c (S w))
regionAtWidth d ds es tes fixed ls ks = map (\a => (length ds ** a)) (atWidth (d :: ds) es tes fixed ls ks)

-- A walk in its demand's order: restricted where the demand states one (a read reaching its first rows alone).
walkedInOrder : (d : SeekDemand cs) -> List (Restricted d)
walkedInOrder d with (isNil d.orderCols) proof ordered
  _ | False = [WalksInOrder ordered]
  _ | True = []

-- What restricts a seek's rows: a column it binds, the program's declared scan of the relation, or its walk in its
-- demand's order under a read reaching its first rows alone; a seek binding no column of an undeclared relation in no
-- order is no access (Analysis.Index refused every region needing one: an atom such a seek would read is reached by a
-- probe binding a column).
restrictionsOf : (cs : CheckedSchema) -> DeclaredScans -> (d : SeekDemand cs) -> List (Restricted d)
restrictionsOf cs scans d with (isNil d.eqCols) proof binds
  _ | False = [BindsColumn binds]
  _ | True = case scanDecision scans (declName (envOf cs) d.demandRel) of
    Declared declared => [DeclaredWhole declared]
    Undeclared => walkedInOrder d

||| The accesses of a table atom (atom `atom` of region `region`, relation `i` of the planned region, relation `rel`,
||| occurrence `occ`): one per probe Analysis.Index made of the atom (Analysis.Index.probesOf), each read
||| as its probe states it: its seek columns, the relations whose rows bind them (`needs`: a seek bound by its region alone
||| needs `outer`, none in the planned region, the outer relations an existence test reads in a test's; one bound by
||| another atom of its region needs that atom's relation, `atomRel` of its position), and its
||| residual (columns the region binds that the seek leaves to a filter); its shape from its serving, its residual and
||| the atom's own non-equality conjuncts (`filteredBeyond cs`: whether one is not an order comparison of a column of
||| `cs`) and its range: a seek whose index runs on from its equality prefix by its demand's ranged column, or by a
||| page's anchor (`anchor`, its columns on this atom), is a RangeSeek (the comparison its index condition), any other
||| range a filter; the rows
||| one seek visits by its bound columns (`visitsOf`). Nothing here
||| derives a seek again.
record ProbeEntry {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkProbeEntry
  demand : SeekDemand s
  probe : ReadProbe
  seek : PlannedSeek ip demand

||| Pre-indexed map of planned probes by `(region, atom)`, built once per statement in O(|demands|) so
||| `tableAccessesWith` looks up an atom's probes in O(log R + log A) instead of O(|demands|) linear scans.
ProbeIndex : {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type
ProbeIndex {s} ip = TotalMap Nat (TotalMap Bits32 (List (ProbeEntry {s} ip)))

buildProbeIndex : {0 s : CheckedSchema} -> {0 ip : IndexPlan s}
               -> (ds : List (SeekDemand s)) -> Seeks ip ds -> ProbeIndex {s} ip
buildProbeIndex ds ss = mapValues (mapValues reverse) (go ds ss emptyMap)
  where
    go : (ks : List (SeekDemand s)) -> Seeks ip ks -> ProbeIndex {s} ip -> ProbeIndex {s} ip
    go [] [] m = m
    go (d :: ds') (sk :: ss') m = case d.fetch of
      ReadsColumns p _ =>
        let inner = lookupOr emptyMap (lookupMap p.region m)
            prev = lookupOr [] (lookupMap p.atom inner)
            inner' = insertMap p.atom (MkProbeEntry d p sk :: prev) inner
         in go ds' ss' (insertMap p.region inner' m)
      TargetRow => go ds' ss' m
    go (_ :: ds') (Lost ss') m = go ds' ss' m

lookupProbes : ProbeIndex {s} ip -> Nat -> Bits32 -> List (ProbeEntry {s} ip)
lookupProbes idx reg atom = case lookupMap reg idx of
  Missing => []
  Found inner => lookupOr [] (lookupMap atom inner)

||| Dynamic-pin lookup per column of a scanned table atom: equality seek keys and GIN needles/queries (trigram needles
||| require a proven 3-alnum run; bare order ranges never pin an unbounded scan).
record SeekColPins where
  constructor MkSeekColPins
  eqPin : Bits32 -> AccessPin
  ginPin : GinKind -> Bits32 -> AccessPin
  sumFieldPin : Bits32 -> Desc.Name -> Desc.Name -> AccessPin

noSeekPins : SeekColPins
noSeekPins = MkSeekColPins (const NoPin) (\_, _ => NoPin) (\_, _, _ => NoPin)

factsSeekPins : List Bool -> Facts {r} q at -> AtomAt {r} q at -> SeekColPins
factsSeekPins rm f ai =
  MkSeekColPins (\c => fromDynPin (effectiveRow rm) (dynFixedColPin f ai c))
                (\gk, c => fromDynPin (effectiveRow rm) (dynGinColPin f ai c gk))
                (\c, tg, fl => fromDynPin (effectiveRow rm) (dynSumFieldPin f ai c tg fl))

-- Dynamic pin carried by an expression reading no atom below `n` (`EParam`, `EClaim`, or outer `ECol` mapped through
-- `rm` — never bare constants or `ETransactionTime`/`now()`).
mutual
  exprDynPin : List Bool -> Nat -> Expr {r} ctx tp -> AccessPin
  exprDynPin rm n (ECol rw _) =
    if rowPos rw < n then NoPin
    else case effectiveRow rm (minus (rowPos rw) n) of
      Found j => OuterPin [j]
      Missing => NoPin
  exprDynPin _ _ (EParam _ _) = DirectPin
  exprDynPin _ _ (EClaim _) = DirectPin
  exprDynPin _ _ ETransactionTime = NoPin
  exprDynPin _ _ (ELit _ _) = NoPin
  exprDynPin rm n (EStamp _ _ as) = argsDynPin rm n as
  exprDynPin rm n (EApply _ as) = argsDynPin rm n as
  exprDynPin rm n (ECall _ _ as) = namedDynPin rm n as
  exprDynPin rm n (EAnd x y ys) = combineAccessPin (exprDynPin rm n x) (combineAccessPin (exprDynPin rm n y) (listDynPin rm n ys))
  exprDynPin rm n (EOr x y ys) = combineAccessPin (exprDynPin rm n x) (combineAccessPin (exprDynPin rm n y) (listDynPin rm n ys))
  exprDynPin rm n (ENot x) = exprDynPin rm n x
  exprDynPin rm n (ECond c a b) = combineAccessPin (exprDynPin rm n c) (combineAccessPin (exprDynPin rm n a) (exprDynPin rm n b))
  exprDynPin rm n (EIn x _ _) = exprDynPin rm n x
  exprDynPin rm n (ESumTag _ x) = exprDynPin rm n x
  exprDynPin rm n (ESumField x _ _ _) = exprDynPin rm n x
  exprDynPin rm n (ESumMake _ _ as) = namedDynPin rm n as
  exprDynPin rm n (ECases x a as) = combineAccessPin (exprDynPin rm n x) (combineAccessPin (armDynPin rm n a) (armsDynPin rm n as))

  argsDynPin : List Bool -> Nat -> Args {r} ctx ts -> AccessPin
  argsDynPin _ _ ArgNil = NoPin
  argsDynPin rm n (ArgCons x xs) = combineAccessPin (exprDynPin rm n x) (argsDynPin rm n xs)

  namedDynPin : List Bool -> Nat -> NamedArgs {r} ctx -> AccessPin
  namedDynPin _ _ NamedNil = NoPin
  namedDynPin rm n (NamedCons _ _ x xs) = combineAccessPin (exprDynPin rm n x) (namedDynPin rm n xs)

  listDynPin : List Bool -> Nat -> List (Expr {r} ctx tp) -> AccessPin
  listDynPin _ _ [] = NoPin
  listDynPin rm n (x :: xs) = combineAccessPin (exprDynPin rm n x) (listDynPin rm n xs)

  armDynPin : List Bool -> Nat -> CaseArm {r} ctx tp -> AccessPin
  armDynPin rm n (MkCaseArm _ x) = exprDynPin rm n x

  armsDynPin : List Bool -> Nat -> List (CaseArm {r} ctx tp) -> AccessPin
  armsDynPin _ _ [] = NoPin
  armsDynPin rm n (a :: as) = combineAccessPin (armDynPin rm n a) (armsDynPin rm n as)

projDynPin : List Bool -> Nat -> Proj {r} ctx fs -> AccessPin
projDynPin _ _ ProjNil = NoPin
projDynPin rm n (ProjCons e rest) = combineAccessPin (exprDynPin rm n e) (projDynPin rm n rest)

builtinDynPin : List Bool -> Nat -> Builtin {r} ctx f -> AccessPin
builtinDynPin rm n (BRest a b) = combineAccessPin (exprDynPin rm n a) (exprDynPin rm n b)
builtinDynPin rm n (BSplit a _) = exprDynPin rm n a
builtinDynPin rm n (BSplitLast a _) = exprDynPin rm n a
builtinDynPin rm n (BTokens a) = exprDynPin rm n a
builtinDynPin rm n (BSeries a b) = combineAccessPin (exprDynPin rm n a) (exprDynPin rm n b)
builtinDynPin rm n (BSumArm _ c _ _ _ _) = exprDynPin rm n c

-- Extract dynamic seek-key pins on row `targetRow` (inside a context with `depth` local rows) from top-level
-- conjuncts `cs` (equality, sum-arm field equality, proven 3-alnum `Contains`, or dynamic `WebsearchMatches`/
-- `PlainMatches` — never bare ranges, `<>`, `OR`, or bare `now()`).
conjSeekPins : List Bool -> Nat -> Nat -> List (Expr {r} ctx TyBool) -> SeekColPins
conjSeekPins rm depth targetRow cs =
  let eqPs = concatMap eqOne cs
      tgPs = concatMap tgOne cs
      srPs = concatMap srOne cs
      sfPs = concatMap sfOne cs in
  MkSeekColPins (lookupPin eqPs)
                (\gk => case gk of { GinTrigram => lookupPin tgPs; GinSearch => lookupPin srPs })
                (lookupSfPin sfPs)
  where
    ownCol : {0 tp : ScalarTy r} -> Expr {r} ctx tp -> Lookup Bits32
    ownCol (ECol rw cl) = if rowPos rw == targetRow then Found (cast (colPos cl)) else Missing
    ownCol (EApply (FnAtBase _ _ _) (ArgCons x ArgNil)) = ownCol x
    ownCol (EApply (FnAsRefinement _ _) (ArgCons x ArgNil)) = ownCol x
    ownCol _ = Missing

    ownSumField : {0 tp : ScalarTy r} -> Expr {r} ctx tp -> Lookup (Bits32, Desc.Name, Desc.Name)
    ownSumField (ESumField x tg fl _) = mapLookup (\c => (c, tg, fl)) (ownCol x)
    ownSumField (EApply (FnAtBase _ _ _) (ArgCons x ArgNil)) = ownSumField x
    ownSumField (EApply (FnAsRefinement _ _) (ArgCons x ArgNil)) = ownSumField x
    ownSumField _ = Missing

    sidePin : {0 tpA, tpB : ScalarTy r} -> Expr {r} ctx tpA -> Expr {r} ctx tpB -> List (Bits32, AccessPin)
    sidePin x y =
      if maskReadsBelow depth (exprMask y) then []
      else case ownCol x of
        Found c => case exprDynPin rm depth y of
          NoPin => []
          p => [(c, p)]
        Missing => []

    sfSidePin : {0 tpA, tpB : ScalarTy r} -> Expr {r} ctx tpA -> Expr {r} ctx tpB -> List ((Bits32, Desc.Name, Desc.Name), AccessPin)
    sfSidePin x y =
      if maskReadsBelow depth (exprMask y) then []
      else case ownSumField x of
        Found k => case exprDynPin rm depth y of
          NoPin => []
          p => [(k, p)]
        Missing => []

    eqOne : Expr {r} ctx TyBool -> List (Bits32, AccessPin)
    eqOne (EApply (FnCompare CmpEq _) (ArgCons a (ArgCons b ArgNil))) = sidePin a b ++ sidePin b a
    eqOne _ = []

    sfOne : Expr {r} ctx TyBool -> List ((Bits32, Desc.Name, Desc.Name), AccessPin)
    sfOne (EApply (FnCompare CmpEq _) (ArgCons a (ArgCons b ArgNil))) = sfSidePin a b ++ sfSidePin b a
    sfOne _ = []

    tgOne : Expr {r} ctx TyBool -> List (Bits32, AccessPin)
    tgOne (EApply (FnText Contains) (ArgCons a (ArgCons needle ArgNil))) =
      case trigramNeedlePin needle of
        TrigramNeedlePinned => sidePin a needle
        TrigramNeedleUnproven => []
    tgOne _ = []

    srOne : Expr {r} ctx TyBool -> List (Bits32, AccessPin)
    srOne (EApply (FnSearch WebsearchMatches _) (ArgCons a (ArgCons query ArgNil))) = sidePin a query
    srOne (EApply (FnSearch PlainMatches _) (ArgCons a (ArgCons query ArgNil))) = sidePin a query
    srOne _ = []

    lookupPin : List (Bits32, AccessPin) -> Bits32 -> AccessPin
    lookupPin ps col = foldl (\acc, (c, p) => if c == col then combineAccessPin acc p else acc) NoPin ps

    lookupSfPin : List ((Bits32, Desc.Name, Desc.Name), AccessPin) -> Bits32 -> Desc.Name -> Desc.Name -> AccessPin
    lookupSfPin ps col tg fl =
      foldl (\acc, ((c, tg', fl'), p) => if c == col && tg' == tg && fl' == fl then combineAccessPin acc p else acc) NoPin ps

tableAccessesWith :
  ProbeIndex {s} ip -> PlanInputs {r} {s} ip -> (region : Nat) -> (atom : Nat) -> (atomKeyed : Bool) -> (visitsOf : List Bits32 -> CardBound) -> (outer : List Nat) -> (atomRel : Nat -> Nat) -> Nat
  -> (rel : QualName) -> (occ : OccId) -> (filteredBeyond : List Bits32 -> Bool) -> (anchor : List Bits32) -> (dir : SortDir) -> SeekColPins
  -> (ProbeOuter -> List Bits32 -> NeedsPinKind)
  -> Either PlanRefusal (List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl)))
tableAccessesWith {r} {fv} pidx inp region atom atomKeyed visitsOf outerRels atomRel i rel occ filteredBeyond anchor dir seekPins needsKindOf =
  let rawProbes = lookupProbes pidx region (toB32 atom)
      probes = if atomKeyed then filter (\pe => not (isNil pe.demand.eqCols && isNil pe.demand.orderCols)) rawProbes else rawProbes
   in goProbes emptyMap probes
  where
    -- Memoize `visitsOf eqs` across multiple probes on the same atom sharing identical equality columns.
    lookupVisits : List Bits32 -> TotalMap (List Bits32) CardBound -> (CardBound, TotalMap (List Bits32) CardBound)
    lookupVisits eqs vc = case lookupMap eqs vc of
      Found b => (b, vc)
      Missing => let b = visitsOf eqs in (b, insertMap eqs b vc)

    -- A seek's index is named by its position in the plan, and is the scanned table's own; its columns are named by
    -- the catalogue (each a column of the index's relation).
    accessFor : TotalMap (List Bits32) CardBound -> ProbeEntry {s} ip
             -> Either PlanRefusal (List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl)), TotalMap (List Bits32) CardBound)
    accessFor vc (MkProbeEntry d p sk) = case inp.checked of
     Val cs => case decEq (declName (envOf cs) (seekIndex sk).indexRel) rel of
      No _ => Left (TermBroken (MkIce InPlanRel (Missed (LookupMember MProbe (SubjectRelation rel)))))
      Yes onRel =>
        let (vis, vc') = case serving sk of
              KeyPrefix => (atMost 1, vc)
              ExactPrefix => lookupVisits (map columnAt d.eqCols) vc in
        let colRef : Column cs (seekIndex sk).indexRel -> DraftCol
            colRef c = MkDraftCol i occ (catAttribute inp.catalogue (Authored (columnName cs c)))
            flipDir : SortDir -> SortDir
            flipDir SortAsc = SortDesc
            flipDir SortDesc = SortAsc
            tailCols : List (Column cs (seekIndex sk).indexRel)
            tailCols = drop (eqPrefix sk) (neToList (seekIndex sk).indexCols)
            -- When the first column after the equality prefix is stored descending, flip the scan direction so a
            -- wanted ascending order scans backward (delivering ascending) and a wanted descending order scans forward.
            scanDir : SortDir
            scanDir = case tailCols of
              (c0 :: _) => if elem c0 (descendingOf (seekIndex sk)) then flipDir dir else dir
              [] => dir
            -- the direction a column of the scanned index arrives in: the scan's, flipped where the index stores it
            -- descending
            columnDir : Column cs (seekIndex sk).indexRel -> SortDir
            columnDir c = case (scanDir, elem c (descendingOf (seekIndex sk))) of
              (SortAsc, False) => SortAsc
              (SortAsc, True) => SortDesc
              (SortDesc, False) => SortDesc
              (SortDesc, True) => SortAsc
            ident = inp.indexIdent (seekIndex sk) (seekMember sk)
            needs = case p.outer of
                      BoundAlone => outerRels
                      BoundByAtom b => [atomRel (toNat b)]
            -- the anchor's columns next after the equality prefix: the seek starts at the anchor (an index condition)
            tail = map columnAt tailCols
            fromAnchor = andB (not (isNil anchor)) (isPrefixOf anchor tail)
            -- the demand's ranged column next after the equality prefix: the seek ranges over it (an index condition)
            ranged = case d.range of
                       RangeOn c => if take 1 tail == the (List Bits32) [columnAt c] then the (List Bits32) [columnAt c] else []
                       NoRange => []
            plain = andB (not (filteredBeyond ranged)) (isNil p.residual)
            shape = case serving sk of
                      KeyPrefix => KeySeek
                      ExactPrefix => if orB fromAnchor (not (isNil ranged)) then (if plain then RangeSeek else FilteredSeek)
                                     else if isNil d.eqCols then IndexWalk
                                     else (if andB plain (isNil anchor) then PrefixSeek else FilteredSeek)
            -- a read whose index covers every column it binds, orders by, tests and returns reads its entries, never the
            -- heap: an existence probe returns none but what its predicates read (Analysis.Index's `returned`)
            reads = case d.fetch of
                      ReadsColumns _ _ => case indexOnlyCovers sk of
                        IndexOnly _ => IndexEntries
                        VisitsHeap => HeapRows
                      TargetRow => HeapRows
            -- Whether this access's own seek keys are bound by a dynamic equality or proven 3-alnum trigram pin
            -- (parameter, claim, page anchor, or outer correlation row — never bare ranges, constants, `<>`, `OR`, or
            -- bare `now()`). Kept even when `needs` is non-empty so `accessPinLevel` combines an access's own dynamic
            -- keys with its needed relations' level.
            eqKeyCols : List Bits32
            eqKeyCols = map columnAt (take (eqPrefix sk) (neToList (seekIndex sk).indexCols))
            seekPin : AccessPin
            seekPin =
              if shape == IndexWalk then NoPin
              else if fromAnchor then DirectPin
              else case d.seekKind of
                GinSeek gk _ =>
                  foldl (\acc, c => combineAccessPin acc (seekPins.ginPin gk (columnAt c))) NoPin d.eqCols
                BtreeSeek =>
                  foldl (\acc, c => combineAccessPin acc (seekPins.eqPin c)) NoPin eqKeyCols
                SumFieldSeek tg fl =>
                  foldl (\acc, c => combineAccessPin acc (seekPins.sumFieldPin c tg fl)) NoPin eqKeyCols
            nKind : NeedsPinKind
            nKind = if isNil needs then NeedsEquality
                    else case d.seekKind of
                      GinSeek _ _ => NeedsEquality
                      BtreeSeek => needsKindOf p.outer eqKeyCols
                      SumFieldSeek _ _ => NeedsEquality
            walks : List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl))
            walks = map (\rs => MkDraftAccess (IndexScan (MkTableSeek (seekIndex sk) (seekMember sk) (MkSeekProof d sk Refl rs) onRel ident scanDir shape reads (eqPrefix sk)))
                                 needs nKind vis
                                 (map (\c => (colRef c, columnDir c)) tailCols)
                                 seekPin)
                        (restrictionsOf cs inp.scans d)
         in case shape == IndexWalk of
              -- a declared whole read: its sequential scan, delivering no order, first, and the walk of its index,
              -- delivering the index's order, after it. PostgreSQL builds a full index path only where its order is
              -- used, and the walk costs no less than the scan but where it saves a sort (Select's sortedGrowth), so
              -- a plan walks the index only where its order is the statement's, and every tie (an arm ordering
              -- nothing, an order no index serves) falls to the scan, the earlier access (PlanKey's tie-break)
              True => Right (case scanDecision inp.scans rel of
                Declared declared => MkDraftAccess (WholeScan declared) needs NeedsEquality vis [] NoPin :: walks
                -- undeclared, a walk is planned only in its demand's order: a read reaching its first rows alone
                -- (Analysis.Closure's ReadsFirst, the one walk Analysis.Index asks an order of with no seek column),
                -- which reads its limit's rows of the index, never the relation whole
                Undeclared => if isNil d.orderCols then [] else walks, vc')
              False => Right (walks, vc')

    goProbes : TotalMap (List Bits32) CardBound -> List (ProbeEntry {s} ip) -> Either PlanRefusal (List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl)))
    goProbes _ [] = Right []
    goProbes vc (pr :: prs) = case accessFor vc pr of
      Left why => Left why
      Right (as, vc') => map (as ++) (goProbes vc' prs)

-- Atoms in `region` reachable from keyed seeds (non-table atoms or table atoms with a BoundAlone probe binding at
-- least one equality/GIN column) via directed BoundByAtom equality probes. Any table atom in this set already has a
-- keyed access and never falls back to a WholeScan or unkeyed IndexWalk even when another union arm declares `.scans`.
keyedAtomsInRegion : ProbeIndex {s} ip -> Nat -> List (Nat, AtomRead r) -> List Nat
keyedAtomsInRegion pidx region reads =
  close (length reads) (concatMap seedOf reads)
  where
    hasKeyedAlone : Nat -> Bool
    hasKeyedAlone i =
      any (\pe => case pe.probe.outer of
            BoundAlone => not (isNil pe.demand.eqCols)
            BoundByAtom _ => False) (lookupProbes pidx region (toB32 i))

    probedFrom : List Nat -> Nat -> Bool
    probedFrom reached i =
      any (\pe => not (isNil pe.demand.eqCols) && case pe.probe.outer of
            BoundByAtom b => elem (toNat b) reached
            BoundAlone => False) (lookupProbes pidx region (toB32 i))

    seedOf : (Nat, AtomRead r) -> List Nat
    seedOf (i, TableRead _) = if hasKeyedAlone i then [i] else []
    seedOf (i, _) = [i]

    close : Nat -> List Nat -> List Nat
    close Z reached = reached
    close (S k) reached =
      case filter (\i => not (elem i reached) && probedFrom reached i) (map fst reads) of
        [] => reached
        more => close k (reached ++ more)

export
tableAccesses :
  PlanInputs {r} ip -> (region : Nat) -> (atom : Nat) -> (visitsOf : List Bits32 -> CardBound) -> (outer : List Nat) -> (atomRel : Nat -> Nat) -> Nat
  -> (rel : QualName) -> (occ : OccId) -> (filteredBeyond : List Bits32 -> Bool) -> (anchor : List Bits32) -> (dir : SortDir)
  -> Either PlanRefusal (List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl)))
tableAccesses inp reg at vis out ar i rel occ fb anc dir =
  tableAccessesWith (buildProbeIndex inp.demands inp.seeks) inp reg at False vis out ar i rel occ fb anc dir noSeekPins (\_, _ => NeedsEquality)

||| A column a statement names that the catalogue may not hold (a relation parameter's, an output's): spelled by
||| Grizzle.Name's one rule for a column, the rule the catalogue spells its own attributes by (Logical.Build.baseRender),
||| never looked up in the catalogue. The checker admitted every such name; one it did not is the pipeline's error.
columnIdent : AttrName -> SqlIdent
columnIdent u = spell (attrColumn u)

||| The names a read's columns are spelled by, in its heading's order, as relOf names its relation's columns: a table's
||| catalogue attributes, a rows parameter's, a values list's, a builtin's and a let's heading's own.
namesOf : (CatalogRender r) -> (AtomRead r) -> List SqlIdent
namesOf cat (TableRead (MkRelRef _ h _ _)) = map (\a => catAttribute cat a.attributeName) h.attributes
namesOf _ (RowsRead _ h) = map (\a => columnIdent a.attributeName) h.attributes
namesOf _ (ValuesRead h _) = map (\a => columnIdent a.attributeName) h.attributes
namesOf {r} _ (BuiltinRead _ b) = map (\a => columnIdent a.attributeName) (builtinHeading {r} (fnOfBuiltin b)).attributes
namesOf _ (LetRead _ h) = map (\a => columnIdent a.attributeName) h.attributes
namesOf _ (LateralRead _ _ _ _ h) = map (\a => columnIdent a.attributeName) h.attributes
namesOf _ (OtherRead _) = []

||| A builtin's call as its FROM item reads it, each argument a term of the region spelled over the `k` atoms before
||| it (`earlier`, each beside its columns' names).
callOf : List Bool -> (CatalogRender r) -> (k : Nat) -> (Nat -> OccId) -> (earlier : List (Nat, List SqlIdent)) -> Builtin {r} ctx f -> (BuiltinCall r)
callOf rm cat k occOf earlier (BRest t s) = CallRest (termSpell rm cat k occOf earlier t) (termSpell rm cat k occOf earlier s)
callOf rm cat k occOf earlier (BSplit t sep) = CallSplit (termSpell rm cat k occOf earlier t) sep
callOf rm cat k occOf earlier (BSplitLast t sep) = CallSplitLast (termSpell rm cat k occOf earlier t) sep
callOf rm cat k occOf earlier (BTokens t) = CallTokens (termSpell rm cat k occOf earlier t)
callOf rm cat k occOf earlier (BSeries l h) = CallSeries (termSpell rm cat k occOf earlier l) (termSpell rm cat k occOf earlier h)
callOf rm cat k occOf earlier (BSumArm ty c _ _ g _) = CallSumArm (termSpell rm cat k occOf earlier c) (sumArmUnnest cat.catSums ty g)

||| A keyed mark of a region's head as its select list prints it (a mark sublink): its relation's occurrence, relation
||| name, table, its columns' names in its heading's order, its planned index seek in `ip`, and its conjuncts over its
||| own row (row 0) and the region's.
public export
record SeekMark {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (out : List (Heading r)) where
  constructor MkSeekMark
  {0 own : Heading r}
  occurrence : OccId
  relation : QualName
  table : QualIdent
  names : List SqlIdent
  seek : TableSeek ip relation
  conj : List (Expr {r} (own :: out) TyBool)

||| An imported-relation mark of a region's head as its select list prints it: its occurrence, relation, view, column
||| names in heading order, publisher import read, conjuncts over its own row (row 0) and the region's, and barrier mode.
public export
record ImportMark {0 r : Roster} (out : List (Heading r)) where
  constructor MkImportMark
  {0 own : Heading r}
  occurrence : OccId
  relation : QualName
  view : QualIdent
  names : List SqlIdent
  read : ImportRead relation
  conj : List (Expr {r} (own :: out) TyBool)
  barrier : ViewBarrier

||| A mark as its select list prints it: a keyed probe of one local relation (per row), a probe of one imported relation
||| through its barrier view, or a closed side, a statement of its own read as its statement's shared test, by the shared
||| test's CTE name (once per statement).
public export
data MarkPrint : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> List (Heading r) -> Type where
  Seeks : SeekMark {r} ip out -> MarkPrint {r} ip out
  OfImport : ImportMark {r} out -> MarkPrint {r} ip out
  OfShared : PlanName -> MarkPrint {r} ip out

||| A head term over the marks' rows (`k` of them above the region's, mark j row j) as its select item prints it: a term
||| reading no mark as itself; a mark; negation, conjunction, disjunction and a conditional over them, as Sql.Ast's
||| ItemExpr holds them (a mark's EXISTS stands in a select item alone). A mark read inside any other term is not
||| planned. The marks an item prints are its tree's, in the order it prints them (treeMarks), so the advice numbers
||| exactly what the select list prints.
data MarkTree : List (Heading r) -> Type where
  TreePlain : Expr {r} ctx tp -> MarkTree {r} ctx
  TreeMark : Nat -> MarkTree {r} ctx
  TreeNot : MarkTree {r} ctx -> MarkTree ctx
  TreeAnd : MarkTree {r} ctx -> MarkTree ctx -> MarkTree ctx
  TreeOr : MarkTree {r} ctx -> MarkTree ctx -> MarkTree ctx
  TreeCase : MarkTree {r} ctx -> MarkTree ctx -> MarkTree ctx -> MarkTree ctx

-- A connective's operands joined left to right, as Logical.Sql's joinWith prints them.
connective : (MarkTree {r} ctx -> MarkTree ctx -> MarkTree ctx) -> Either PlanRefusal (MarkTree {r} ctx) -> Either PlanRefusal (MarkTree ctx)
          -> Either PlanRefusal (List (MarkTree ctx)) -> Either PlanRefusal (MarkTree ctx)
connective f (Right x) (Right y) (Right zs) = Right (foldl f (f x y) zs)
connective _ (Left why) _ _ = Left why
connective _ _ (Left why) _ = Left why
connective _ _ _ (Left why) = Left why

mutual
  markTree : Nat -> Expr {r} ctx tp -> Either PlanRefusal (MarkTree {r} ctx)
  markTree k e = if maskReadsBelow k (exprMask e) then marked k e else Right (TreePlain e)

  marked : Nat -> Expr {r} ctx tp -> Either PlanRefusal (MarkTree {r} ctx)
  marked _ (ECol rw _) = Right (TreeMark (rowPos rw))
  marked k (ENot x) = map TreeNot (markTree k x)
  marked k (EAnd x y ys) = connective TreeAnd (markTree k x) (markTree k y) (markTrees k ys)
  marked k (EOr x y ys) = connective TreeOr (markTree k x) (markTree k y) (markTrees k ys)
  marked k (ECond c a b) = case (markTree k c, markTree k a, markTree k b) of
    (Right c', Right a', Right b') => Right (TreeCase c' a' b')
    (Left why, _, _) => Left why
    (_, Left why, _) => Left why
    (_, _, Left why) => Left why
  marked _ _ = Left (FormNotPlanned ExistenceOverOtherTerm)

  markTrees : Nat -> List (Expr {r} ctx TyBool) -> Either PlanRefusal (List (MarkTree {r} ctx))
  markTrees _ [] = Right []
  markTrees k (z :: zs) = case (markTree k z, markTrees k zs) of
    (Right t, Right ts) => Right (t :: ts)
    (Left why, _) => Left why
    (_, Left why) => Left why

||| The marks an item prints, in the order it prints them.
treeMarks : MarkTree {r} ctx -> List Nat
treeMarks (TreePlain _) = []
treeMarks (TreeMark j) = [j]
treeMarks (TreeNot x) = treeMarks x
treeMarks (TreeAnd a b) = treeMarks a ++ treeMarks b
treeMarks (TreeOr a b) = treeMarks a ++ treeMarks b
treeMarks (TreeCase c a b) = treeMarks c ++ treeMarks a ++ treeMarks b

||| An item's tree spelled: a term reading no mark by `plain`, mark j by `mark j`.
treeSql : {0 ar : Nat} -> (SqlRender r) ar -> (Nat -> Outcome (SelectStmt ar)) -> MarkTree {r} ctx -> Outcome (ItemExpr ar)
treeSql rg _ (TreePlain e) = mapOutcome ItemPlain (exprSql rg e)
treeSql _ mark (TreeMark j) = mapOutcome ItemMark (mark j)
treeSql rg mark (TreeNot x) = mapOutcome ItemNot (treeSql rg mark x)
treeSql rg mark (TreeAnd a b) = mapOutcome (\(x, y) => ItemAnd x y) (both (treeSql rg mark a) (treeSql rg mark b))
treeSql rg mark (TreeOr a b) = mapOutcome (\(x, y) => ItemOr x y) (both (treeSql rg mark a) (treeSql rg mark b))
treeSql rg mark (TreeCase c a b) =
  mapOutcome (\(x, (y, z)) => ItemCase ((x, y) ::: []) z) (both (treeSql rg mark c) (both (treeSql rg mark a) (treeSql rg mark b)))

||| The select list of a region of `n` atoms, its head over the region's rows and its marks' (`mctx`, mark j row j):
||| each output attribute labelled by its name (columnIdent), its term an ItemSpell reading the occurrences it and the
||| marks it prints read; each mark printed where the term reads it as `EXISTS (SELECT 1 FROM t AS g_o WHERE conj
||| OFFSET 0)` (Sql.Ast's ItemMark), and the marks the list prints, in its order.
selectList : List Bool -> (CatalogRender r) -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> (Heading r) -> (mctx : List (Heading r))
          -> List (Nat, MarkPrint {r} ip out) -> Proj {r} (mctx ++ out) fs -> Either PlanRefusal (List (SqlIdent, ItemSpell r), List (MarkSql ip))
selectList {r} rm cat n occOf columnsOf hd mctx marks p = go hd.attributes p
  where
    k : Nat
    k = length mctx

    -- the region's occurrences a term over rows `d` deep reads, its atoms from row `d - n`
    readsAt : Nat -> ThinMask -> List (OccId, List SqlIdent)
    readsAt d m = map (\ac => (occOf (fst ac), snd ac)) (filter (\ac => maskHas m (minus d (S (fst ac)))) columnsOf)

    markAt : Nat -> Lookup (MarkPrint {r} ip out)
    markAt j = mapLookup snd (findFirst (\(i, _) => i == j) marks)

    markReads : Nat -> List (OccId, List SqlIdent)
    markReads j = case markAt j of
      Found (Seeks m) => readsAt (S n) (exprMask (conjoin m.conj))
      Found (OfImport m) => readsAt (S n) (exprMask (conjoin m.conj))
      _ => []

    -- a term's columns: a region row its occurrence's column, a row past them the statement's (a plain term reads no
    -- mark's row: its tree took every read of one)
    rendered : {0 ar : Nat} -> (StatementSpelling r) ar -> (OccId -> Nat -> Outcome (SqlExpr ar NotNull)) -> (SqlRender r) ar
    rendered st cols = let st' = mappedStmt rm st in MkSqlRender cat ({ stmtColumn := col st' } st')
      where
        col : (StatementSpelling r) ar -> Nat -> Nat -> Outcome (SqlExpr ar NotNull)
        col st' j q = if j < k then Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation))
                      else if minus j k < n then cols (occOf (minus n (S (minus j k)))) q
                      else stmtColumn st' (minus (minus j k) n) q

    markSelect : {0 ar : Nat} -> {0 own : Heading r} -> (StatementSpelling r) ar -> (OccId -> Nat -> Outcome (SqlExpr ar NotNull))
              -> OccId -> QualIdent -> List SqlIdent -> List (Expr {r} (own :: out) TyBool) -> Outcome (SelectStmt ar)
    markSelect st cols occ fromRel mnames conj =
      let st' = mappedStmt rm st
          ownCol = \i, q => if i == Z
                              then (case indexList q mnames of
                                      Found c => Done (ECol (aliasIdent occ) c)
                                      Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation)))
                              else if minus i 1 < n then cols (occOf (minus n (S (minus i 1)))) q
                              else stmtColumn st' (minus (minus i 1) n) q in
      mapOutcome (\ws => MkSelectStmt []
                     (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                        [FromTable (Named fromRel) (aliasIdent occ)]
                        (case ws of { [] => NoWhere; (w :: rest) => WhereExpr (map Holds (w ::: rest)) }) [] NoHaving))
                     [] NoLimit OffsetFence)
        (gatherAll (exprSql (MkSqlRender cat ({ stmtColumn := ownCol } st'))) conj)

    -- mark j's query: its one relation under its occurrence, its conjuncts over that row (row 0) and the region's
    markStmt : {0 ar : Nat} -> (StatementSpelling r) ar -> (OccId -> Nat -> Outcome (SqlExpr ar NotNull)) -> (PlanName -> Outcome (SelectStmt ar))
            -> Nat -> Outcome (SelectStmt ar)
    markStmt st cols shared j = case markAt j of
      Missing => Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation))
      Found (OfShared name) => shared name
      Found (Seeks m) => markSelect st cols m.occurrence m.table m.names m.conj
      Found (OfImport m) => markSelect st cols m.occurrence m.view m.names m.conj

    itemOf' : Expr {r} (mctx ++ out) tp -> Either PlanRefusal (ItemSpell r, List (MarkSql ip))
    itemOf' e = case markTree k e of
      Left why => Left why
      Right tree =>
        let order = treeMarks tree
            reads = nubBy (\x, y => fst x == fst y) (readsAt (k + n) (exprMask e) ++ concatMap markReads order)
            printed = concatMap (\j => case markAt j of
              Found (Seeks m) => [MarkBySeek m.occurrence m.relation m.table m.seek]
              Found (OfImport m) => [MarkByImport m.occurrence m.relation m.view m.read m.barrier]
              Found (OfShared name) => [MarkOfShared name]
              Missing => []) order in
        Right (MkItemSpell reads (\st, cols, shared => treeSql (rendered st cols) (markStmt st cols shared) tree), printed)

    go : List (Attribute r) -> Proj {r} (mctx ++ out) gs -> Either PlanRefusal (List (SqlIdent, ItemSpell r), List (MarkSql ip))
    go (a :: as) (ProjCons e rest) = case (itemOf' e, go as rest) of
      (Right (sp, ms), Right (items, more)) => Right ((columnIdent a.attributeName, sp) :: items, ms ++ more)
      (Left why, _) => Left why
      (_, Left why) => Left why
    go _ _ = Right ([], [])

-- Inside an existence test (`ExistenceBagRows`), only row existence matters and no output column is read by the
-- enclosing `EXISTS`/`NOT EXISTS`. A 0-column truth-heading region (`truthHeading`, e.g. `Check.Program`'s `innerOf`
-- over a set-bound aggregating or ordered query) projects a single constant `1 AS c__0` so every planned problem and
-- union arm carries one uniform SQL select item matching `Plan.Project`'s 0-column `RowArm`/`oneRowStatement` label.
existenceSelect : {0 r : Roster} -> RowMultiplicity -> List (SqlIdent, ItemSpell r) -> List (SqlIdent, ItemSpell r)
existenceSelect ExistenceBagRows [] = [(spell (FenceColumn 0), itemOf (MkSpell [] (\_, _ => Done (ELit (LitInt 1)))))]
existenceSelect _ xs = xs

||| A relation parameter's columns as its `unnest` names them.
||| Rows read as column arrays as a region relation: a relation parameter's, spelled under the statement that binds
||| them, or a values list's constants, written in the statement; its one access reads them all, `visits` rows.
arraysRel : CatalogRender r -> OccId -> (h : Heading r) -> RowsOrigin
         -> ({0 a : Nat} -> (StatementSpelling r) a -> Outcome (RowsBound a)) -> CardBound -> DraftRel {r} ip fv
arraysRel cat occ h src arraysOf visits =
  let rPin = case src of
               OfRows _ => DirectPin
               OfConstants => NoPin in
  MkDraftRel (ArrayRows occ (MkRowsSpell src (\st, al, cs => andThen (arraysOf st) (\arrays => arraysItem cat src h arrays al cs))))
             h (map (\a => (occ, columnIdent a.attributeName)) h.attributes) (MkNonEmpty (MkDraftAccess ValuesScan [] NeedsEquality visits [] rPin) [])

||| Whether an existence test keeps the rows its inner side holds a row for or the rows it holds none for: a semijoin
||| or an antijoin, never an inner join.
public export
data TestKind = MustExist | MustNotExist

Eq TestKind where
  MustExist == MustExist = True
  MustNotExist == MustNotExist = True
  _ == _ = False

testJoin : TestKind -> JoinType
testJoin MustExist = JoinSemi
testJoin MustNotExist = JoinAnti

negateTest : TestKind -> TestKind
negateTest MustExist = MustNotExist
negateTest MustNotExist = MustExist

||| One atom of an existence test's inner side at the row it pushes (`h`): a relation's rows, a relation parameter's, a
||| list of values' (its literal rows), or a let's (by its position: its body's statement fence).
public export
data InnerRead : (0 r : Roster) -> (Heading r) -> Type where
  InnerTable : QualName -> (h : (Heading r)) -> InnerRead r h
  InnerRows : RowsSource -> (h : (Heading r)) -> InnerRead r h
  InnerValues : (h : (Heading r)) -> List (LitRow {r} (attributes h)) -> InnerRead r h
  InnerLet : (position : Nat) -> (h : (Heading r)) -> InnerRead r h

||| An inner side's atoms by the rows they push, its last atom first (row 0): each read stands at its own row's heading.
public export
data InnerAtoms : (0 r : Roster) -> List (Heading r) -> Type where
  InnerNone : InnerAtoms r []
  InnerLast : InnerRead r h -> InnerAtoms r hs -> InnerAtoms r (h :: hs)

||| One atom of an inner side, whatever its heading.
public export
data SomeRead : (0 r : Roster) -> Type where
  MkSomeRead : InnerRead r h -> SomeRead r

||| An inner side's atoms in the rule's order (its first atom first).
innerReads : InnerAtoms r hs -> List (SomeRead r)
innerReads InnerNone = []
innerReads (InnerLast a rest) = innerReads rest ++ [MkSomeRead a]

sameRead : SomeRead r -> SomeRead r -> Bool
sameRead (MkSomeRead (InnerTable a _)) (MkSomeRead (InnerTable b _)) = a == b
sameRead (MkSomeRead (InnerRows a _)) (MkSomeRead (InnerRows b _)) = a == b
sameRead (MkSomeRead (InnerLet a _)) (MkSomeRead (InnerLet b _)) = a == b
sameRead _ _ = False

||| An existence test: its kind; its inner side's atoms (`ins`, at least one), its conjuncts over their rows and the
||| context `ctx` it is correlated with, and the tests nested in it (each correlated with its atoms' rows); and its inner
||| side's first region (its position in Analysis.Closure.decompose's list, from its statement's binding region).
public export
record RawTest {0 r : Roster} (ctx : List (Heading r)) where
  constructor MkRawTest
  kind : TestKind
  ins : List (Heading r)
  atoms : InnerAtoms r ins
  0 some : NonEmpty ins
  conj : List (Expr {r} (ins ++ ctx) TyBool)
  nested : List (RawTest {r} (ins ++ ctx))
  region : Nat

negated : RawTest {r} ctx -> RawTest {r} ctx
negated t = { kind $= negateTest } t

mutual
  ||| The occurrences a test's atoms take in its statement, its nested tests' included.
  testOccurrences : RawTest {r} ctx -> Nat
  testOccurrences (MkRawTest _ _ as _ _ nested _) = length (innerReads as) + testsOccurrences nested

  testsOccurrences : List (RawTest {r} ctx) -> Nat
  testsOccurrences [] = 0
  testsOccurrences (t :: ts) = testOccurrences t + testsOccurrences ts

-- A substitution of a test's context, its atoms' rows kept above it.
keepAll : (ins : List (Heading r)) -> Subst {r} xs ys -> Subst (ins ++ xs) (ins ++ ys)
keepAll [] s = s
keepAll (_ :: hs) s = SubstKeep (keepAll hs s)

-- A narrowing of a test's context, its atoms' rows kept above it.
keepNarrow : (ins : List (Heading r)) -> Narrowing {r} xs ys -> Narrowing (ins ++ xs) (ins ++ ys)
keepNarrow [] n = n
keepNarrow (_ :: hs) n = NKeep (keepNarrow hs n)

-- A context under the rows `ins`, those rows dropped.
dropAll : (ins : List (Heading r)) -> Thin {r} xs (ins ++ xs)
dropAll [] = ThinId
dropAll (_ :: hs) = Drop (dropAll hs)

mutual
  ||| A test read through a substitution of the context it is correlated with.
  substTest : Subst {r} xs ys -> RawTest {r} xs -> RawTest ys
  substTest s (MkRawTest k ins as some conj nested reg) =
    MkRawTest k ins as some (map (substExpr (keepAll ins s)) conj) (substTests (keepAll ins s) nested) reg

  substTests : Subst {r} xs ys -> List (RawTest {r} xs) -> List (RawTest ys)
  substTests _ [] = []
  substTests s (t :: ts) = substTest s t :: substTests s ts

mutual
  ||| A test moved into a smaller context, when it reads only the rows the narrowing keeps.
  strengthenTest : Narrowing {r} xs ys -> RawTest {r} ys -> Lookup (RawTest xs)
  strengthenTest n (MkRawTest k ins as some conj nested reg) =
    case (strengthenList (keepNarrow ins n) conj, strengthenTests (keepNarrow ins n) nested) of
      (StrongList conj', Found nested') => Found (MkRawTest k ins as some conj' nested' reg)
      _ => Missing

  strengthenTests : Narrowing {r} xs ys -> List (RawTest {r} ys) -> Lookup (List (RawTest xs))
  strengthenTests _ [] = Found []
  strengthenTests n (t :: ts) = case (strengthenTest n t, strengthenTests n ts) of
    (Found t', Found ts') => Found (t' :: ts')
    _ => Missing

-- The tests over a test's atoms' context that read none of its atoms (each moved to the test's own context), and the
-- rest.
splitUp : (ins : List (Heading r)) -> List (RawTest {r} (ins ++ ctx)) -> (List (RawTest (ins ++ ctx)), List (RawTest ctx))
splitUp _ [] = ([], [])
splitUp ins (t :: ts) = case (strengthenTest (Thinned (dropAll ins)) t, splitUp ins ts) of
  (Found t', (stay, out)) => (stay, t' :: out)
  (Missing, (stay, out)) => (t :: stay, out)

mutual
  ||| A test with the tests nested in it that read none of its atoms moved out of it, `L ⋉ (R ∧ c) = c ∧ (L ⋉ R)`,
  ||| each then a test of the test's own context, beside the test keeping the rest: a nested test correlated with
  ||| nothing of its inner side is never left inside it (PostgreSQL would run it as an InitPlan inside the join no
  ||| advice names). A nested antijoin moving a test out of itself would state a disjunction inside its parent's
  ||| inner side (`¬∃(R ∧ c) = ¬c ∨ ¬∃R`): not planned.
  hoistOut : RawTest {r} ctx -> Either PlanRefusal (RawTest {r} ctx, List (RawTest {r} ctx))
  hoistOut (MkRawTest k ins as some conj nested reg) = case hoistAll nested of
    Left why => Left why
    Right (kept, up) => case splitUp ins (kept ++ up) of
      (stay, out) => Right (MkRawTest k ins as some conj stay reg, out)

  hoistAll : List (RawTest {r} ctx) -> Either PlanRefusal (List (RawTest {r} ctx), List (RawTest {r} ctx))
  hoistAll [] = Right ([], [])
  hoistAll (u :: us) = case (hoistOut u, hoistAll us) of
    (Left why, _) => Left why
    (_, Left why) => Left why
    (Right (u', []), Right (rest, ups)) => Right (u' :: rest, ups)
    (Right (u', h :: hs), Right (rest, ups)) => case u'.kind of
      MustExist => Right (u' :: rest, h :: hs ++ ups)
      MustNotExist => Left (FormNotPlanned NestedDisjunctionOfTests)

||| What one region's closure states of its rows (Analysis.Bounds): its rows whole (computed lazily so tests that never
||| inspect whole-region bounds avoid simplex work), each atom's rows read whole, and the rows one seek of an atom
||| visits by the columns it binds.
record RegionSize where
  constructor MkRegionSize
  whole : Lazy CardBound
  atomRows : Nat -> Lookup CardBound
  seekRows : Nat -> Lookup (List Bits32 -> CardBound)

||| One inner region entry from `Analysis.Closure.decomposeLazy`: evaluated on demand so already-planned `SharedTest`
||| and `FencedTestSide` inner subtrees are never re-closed or re-bounded, and materialized strictly once via
||| `ForcedInner` before repeated lookups across `simplifyTest` and `addTests` so call-by-name `Lazy` never re-runs
||| `closeRegion`.
data InnerRegionSize : Type where
  LazyInner : Lazy (Either PlanRefusal (Maybe RegionSize)) -> InnerRegionSize
  ForcedInner : Either PlanRefusal (Maybe RegionSize) -> InnerRegionSize

evalInnerSize : InnerRegionSize -> Either PlanRefusal (Maybe RegionSize)
evalInnerSize (LazyInner x) = Force x
evalInnerSize (ForcedInner x) = x

||| What a region's existence tests add to it: the inner relations a correlated test joins (after the region's own),
||| its semijoin or antijoin edge and the inner edges among its atoms, the constant predicates of the tests over a
||| relation parameter that read no relation of the region (an uncorrelated EXISTS, which PostgreSQL runs once), and the
||| constant probes of the tests over a relation that read none (ConstProbe).
record TestsAdded {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) where
  constructor MkTestsAdded
  rels : List (DraftRel {r} ip fv)
  edges : List (DraftEdge {r})
  constants : List (ConstPred r)
  probes : List (ConstProbe {r} ip)
  ||| The columns of its relations an equality fixes to a constant, a parameter, a claim or an outer row's column: no
  ||| join clause stands over their classes (EquiPair).
  fixed : List DraftCol

noTests : TestsAdded {r} ip fv
noTests = MkTestsAdded [] [] [] [] []

joinAdded : TestsAdded {r} ip fv -> TestsAdded {r} ip fv -> TestsAdded {r} ip fv
joinAdded a b = MkTestsAdded (a.rels ++ b.rels) (a.edges ++ b.edges) (a.constants ++ b.constants) (a.probes ++ b.probes) (a.fixed ++ b.fixed)

||| The numbers a test takes next: its first predicate ordinal, occurrence (from the statement's first free) and region
||| relation.
record Next where
  constructor MkNext
  pred : Nat
  occ : Nat
  rel : Nat

||| A test's row context as the region holds it: the region's atoms, each enclosing test's atoms, then its own (row 0 its
||| last atom), position p (row depth - 1 - p) the region's relation `relAt p`, at occurrence `occAt p`, its columns'
||| names `cols` by position.
record Stack where
  constructor MkStack
  depth : Nat
  relAt : Nat -> Nat
  occAt : Nat -> OccId
  cols : List (Nat, List SqlIdent)

||| Where a test stands: a test of the region's own rows, or one nested in a test whose atoms are the positions `own`
||| (its correlation reads only them: it is planned inside that test's inner side).
data Level = TopLevel | NestedIn (List Nat)

-- The positions of a test's row context (`d` deep) a conjunct reads.
readsIn : Nat -> Expr {r} ctx TyBool -> List Nat
readsIn d c = atomsReadBy d (exprMask c)

-- Whether a conjunct of a test whose atoms stand from position `own0` is an inner edge among them: it reads two or more
-- of them and nothing else.
innerConjunct : Nat -> Nat -> Expr {r} ctx TyBool -> Bool
innerConjunct d own0 c = let ps = readsIn d c in andB (all (>= own0) ps) (length ps >= 2)

-- Whether an inner atom's column in an equality is read plainly or at its refinement base.
data InnerWrap : (0 r : Roster) -> Type where
  PlainInner : InnerWrap r
  AtBaseInner : ScalarFn r -> InnerWrap r

-- Equalities implied by transitivity between an existence test's inner atoms and its enclosing-region rows:
-- PostgreSQL's planner (initsplan.c / equivclass.c) does not merge outer-correlation equalities across JOIN_ANTI
-- (NOT EXISTS) into the inner side's equivalence classes. An inner atom placed first in JOIN_ORDER (such as
-- DocumentKey before DocumentChange in LiveEntry's maintenance DELETE) therefore has no index condition unless its
-- equality to the outer row is stated directly in the test's WHERE conjuncts.
--
-- For a test of `k` inner atoms in a stack `d` deep (rows 0 .. k - 1 inner, k .. d - 1 enclosing-region rows),
-- closes inner-atom column equalities against outer-referencing equalities and returns every newly implied
-- `innerCol = outerTerm` not already stated in `cs`.
propagateOuterEqualities : {0 r : Roster} -> {0 ctx : List (Heading r)} -> (d : Nat) -> (k : Nat) -> List (Expr {r} ctx TyBool) -> List (Expr {r} ctx TyBool)
propagateOuterEqualities {r} {ctx} d k cs =
  if k < 2 then []
  else
    let innerEdges = concatMap innerPair cs
        direct = concatMap outerPair cs
        directKeys = map (\(rc, MkAnyExpr _ e, _) => (rc, exprKey e)) direct
        closed = close (length innerEdges) innerEdges direct
        added = filter (\(rc, MkAnyExpr _ e, _) => not (elem (rc, exprKey e) directKeys)) closed
        colExpr : (Nat, Nat) -> Lookup (AnyExpr {r} ctx)
        colExpr rc = firstFound (\(a, b, ea, eb) => if a == rc then Found ea else if b == rc then Found eb else Missing) innerEdges
     in concatMap (\(rc, rhs, wrap) => case colExpr rc of
                                         Found lhs => case wrapped lhs wrap of
                                           Found lhs' => case compareMet CmpEq lhs' rhs of
                                             Found eq => [eq]
                                             Missing => []
                                           Missing => []
                                         Missing => []) added
  where
    -- An inner atom's column (plain column, or a refinement read at its base, matching Analysis.Closure.termOfExpr).
    innerCol : {ty : ScalarTy r} -> Expr {r} ctx ty -> Lookup ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
    innerCol {ty} (ECol rw cl) = if rowPos rw < k then Found ((rowPos rw, colPos cl), MkAnyExpr ty (ECol rw cl), PlainInner) else Missing
    innerCol (EApply (FnAtBase q base vs) (ArgCons (ECol rw cl) ArgNil)) =
      if rowPos rw < k then Found ((rowPos rw, colPos cl), MkAnyExpr base (EApply (FnAtBase q base vs) (ArgCons (ECol rw cl) ArgNil)), AtBaseInner (FnAtBase q base vs)) else Missing
    innerCol _ = Missing

    wrapped : AnyExpr {r} ctx -> InnerWrap r -> Lookup (AnyExpr {r} ctx)
    wrapped x PlainInner = Found x
    wrapped x@(MkAnyExpr (TyRefinement _) _) (AtBaseInner f) = applyFn f [x]
    wrapped x (AtBaseInner _) = Found x

    -- A term reading no inner atom (0 .. k - 1) and reading at least one enclosing-region row (k .. d - 1).
    isOuterTerm : Expr {r} ctx tp -> Bool
    isOuterTerm e = andB (not (maskReadsBelow k (exprMask e))) (maskReadsBelow d (exprMask e))

    innerPair : Expr {r} ctx TyBool -> List ((Nat, Nat), (Nat, Nat), AnyExpr {r} ctx, AnyExpr {r} ctx)
    innerPair (EApply (FnCompare CmpEq ty) (ArgCons a (ArgCons b ArgNil))) =
      case (innerCol a, innerCol b) of
        (Found (ra, ea, _), Found (rb, eb, _)) => if fst ra /= fst rb then [(ra, rb, ea, eb)] else []
        _ => []
    innerPair _ = []

    outerPair : Expr {r} ctx TyBool -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
    outerPair (EApply (FnCompare CmpEq ty) (ArgCons a (ArgCons b ArgNil))) =
      (case innerCol a of { Found (ra, _, w) => if isOuterTerm b then [(ra, MkAnyExpr ty b, w)] else []; Missing => [] })
      ++ (case innerCol b of { Found (rb, _, w) => if isOuterTerm a then [(rb, MkAnyExpr ty a, w)] else []; Missing => [] })
    outerPair _ = []

    hasBinding : List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r) -> (Nat, Nat) -> ExprKey r -> Bool
    hasBinding bs rc key = any (\(x, MkAnyExpr _ e, _) => andB (x == rc) (exprKey e == key)) bs

    step : List ((Nat, Nat), (Nat, Nat), AnyExpr {r} ctx, AnyExpr {r} ctx)
        -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
        -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
    step es bs = foldl addOne bs (concatMap reach bs)
      where
        reach : ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r) -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
        reach (rc, rhs, w) = concatMap (\(a, b, _, _) => (if a == rc then [(b, rhs, w)] else []) ++ (if b == rc then [(a, rhs, w)] else [])) es
        addOne : List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
              -> ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
              -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
        addOne acc item@(rc, MkAnyExpr _ e, _) = if hasBinding acc rc (exprKey e) then acc else acc ++ [item]

    close : Nat -> List ((Nat, Nat), (Nat, Nat), AnyExpr {r} ctx, AnyExpr {r} ctx)
         -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
         -> List ((Nat, Nat), AnyExpr {r} ctx, InnerWrap r)
    close Z _ bs = bs
    close (S n) es bs =
      let bs' = step es bs in
      if length bs' == length bs then bs else close n es bs'

-- Whether a test's conjuncts filter a seek of its atom j binding `cs` (its `k` atoms from position `own0`, its row
-- k - 1 - j): one that reads atom j, or none of the test's atoms, and is neither an equality nor an order comparison
-- of a column the seek ranges over.
filtersSeek : Nat -> Nat -> Nat -> List (Expr {r} ctx TyBool) -> Nat -> List Bits32 -> Bool
filtersSeek d own0 k conj j cs =
  let row = minus k (S j) in
  any (\c => andB (orB (maskHas (exprMask c) row) (all (< own0) (readsIn d c)))
                  (andB (not (isEqualityConjunct c)) (not (orderComparisonOn row cs c)))) conj

||| The fences a region's let reads lay before it: each reader's let body (PlanInputs.lets) a statement fence, the
||| j-th reader's fence j, named `next` + j (the plan names after the region's occurrences, before the fences
||| partitioning lays), materialized, exposing the let's heading under that reader's occurrence. A reader is a let atom
||| (by its atom's position) or an existence test's atom over a let (by its occurrence's, after the region's atoms, as
||| addTests numbers them: letReadersOf); `readBy` the fence each reader reads. A let no body is given for is a form not
||| planned.
record LetFences {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkLetFences
  {count : Nat}
  fences : Tele (Fence {r} ip) count
  readBy : List (Nat, Fin count)

||| The fence reader `i` reads, among a region's let fences.
fenceReadBy : Nat -> List (Nat, Fin c) -> Lookup (Fin c)
fenceReadBy _ [] = Missing
fenceReadBy a ((b, k) :: rest) = if a == b then Found k else fenceReadBy a rest

||| What a test's probe holds of its inner side: a row, or none.
probedBy : TestKind -> Probed
probedBy MustExist = ProbeHolds
probedBy MustNotExist = ProbeAbsent

||| The closed inner side of the test at inner region `reg`, among a term's (PlanInputs.closed).
closedAt : Nat -> List (Nat, a) -> Lookup a
closedAt _ [] = Missing
closedAt reg ((k, x) :: rest) = if reg == k then Found x else closedAt reg rest

||| A test over a closed inner side (Lit's LitClosed) at its inner region: its probe of the statement's shared test
||| planned of that side (PlanInputs.closed), by the shared test's name.
closedProbe : List (Nat, BindingSide {r} ip) -> (TestKind, Nat) -> Either PlanRefusal (ConstProbe {r} ip)
closedProbe closed (k, g) = case closedAt g closed of
  Found (TestedSide _ t) => Right (ByShared (probedBy k) (sharedCteName t))
  _ => Left (FormNotPlanned ExistenceOverOtherTerm)


||| Whether laying a region's lateral statement fences re-planned any lateral body under a non-`PinDyn` provider level.
data LatReplan = NoLatReplan | ReplannedLat

||| Result of laying a region's correlated/uncorrelated lateral statement fences incrementally: the laid fence
||| telescope, all base + lateral draft relations at `lf.count`, the next free plan number, and whether any
||| correlated lateral re-planned under a non-`PinDyn` provider level.
record LatLaid {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkLatLaid
  lf : LetFences {r} ip
  drafts : List (DraftRel {r} ip lf.count)
  nextFree : Bits32
  replanned : LatReplan

||| One lateral read to lay after the base atoms: its relation index, provider atom needs, statement region,
||| output heading, correlation row spells, and per-probe visit bound.
record LatItem (0 r : Roster) where
  constructor MkLatItem
  relIx : Nat
  needs : List Nat
  reg : Nat
  heading : Heading r
  row : List (Spell r)
  visits : CardBound

||| A region's correlated sets laid incrementally after its base atoms: computes each lateral's exact provider
||| `PinLevel` from the already-built base + earlier lateral draft relations via the ONE `draftPinLevels` /
||| `accessPinLevel` fixpoint, re-planning under `withOuterRow 0 provHere` whenever `provHere /= cb.plannedProv`.
lateralFences : PlanInputs {r} ip -> (next : PlanName) -> (Nat -> OccId)
             -> (acc : LetFences {r} ip) -> List (DraftRel {r} ip acc.count) -> Bits32 -> LatReplan -> List (LatItem r)
             -> Either PlanRefusal (LatLaid {r} ip)
lateralFences _ _ _ acc prev curFree replanned [] = Right (MkLatLaid acc prev curFree replanned)
lateralFences inp next occOf (MkLetFences {count} fs by) prev curFree replanned (item :: rest) =
  let exposes = map (\a => (occOf item.relIx, columnIdent a.attributeName)) item.heading.attributes
      freshStart = case replanned of { NoLatReplan => True; ReplannedLat => False } in
  case closedAt item.reg inp.closed of
    Found (CorrelatedSide cb) =>
      let provHere = case inp.seeding of
            DefaultSeeding => PinDyn
            PinSeeding env => needsPinLevelNat (draftPinLevels env fs prev) item.needs
          useFirst = case inp.seeding of
            DefaultSeeding => freshStart
            PinSeeding _ => andB freshStart (provHere == cb.plannedProv)
          chosen : Either PlanRefusal (PlanEntry {r} ip cb.bodyHeading, PlanName, Bits32, LatReplan)
          chosen =
            if useFirst
              then Right (cb.firstEntry, MkPlanName (next.planNumber + toB32 count), next.planNumber + toB32 (S count), NoLatReplan)
              else map (\(e', af) => (e', MkPlanName af, af + 1, ReplannedLat)) (cb.planAt provHere curFree) in
      case chosen of
        Left why => Left why
        Right (entryUse, fnm, nextFree', replanned') =>
          let fence = MkFence LateralOffsetZero fnm (StatementBody (RowAt 0 (zip (natsBelow (length item.row)) item.row)) entryUse) exposes
              latDraft = MkDraftRel (FencedRel (sigOf fence) last) item.heading fence.exposes
                           (MkNonEmpty (MkDraftAccess FencedScan item.needs NeedsEquality item.visits [] NoPin) [])
              prev' = map (liftDraftRel weaken) prev ++ [latDraft] in
          lateralFences inp next occOf (MkLetFences (fs :< fence) ((item.relIx, last) :: map (map weaken) by)) prev' nextFree' replanned' rest
    Found (UncorrelatedSide body) =>
      let fnm = if freshStart then MkPlanName (next.planNumber + toB32 count) else MkPlanName curFree
          nextFree' = fnm.planNumber + 1
          fence = MkFence MaterializedCte fnm (StatementBody NoRow body.entry) exposes
          fPin = case inp.seeding of
                   DefaultSeeding => NoPin
                   PinSeeding env =>
                     let earlierPins = map (\lr => (lr.cteName, lr.pin)) inp.lets in
                     (checkPlanEntryIn (withProvLevel PinUnpinned env) earlierPins (JudgeMaterializedCte fnm.planNumber) body.entry).accessPin
          latDraft = MkDraftRel (FencedRel (sigOf fence) last) item.heading fence.exposes
                       (MkNonEmpty (MkDraftAccess FencedScan [] NeedsEquality item.visits [] fPin) [])
          prev' = map (liftDraftRel weaken) prev ++ [latDraft] in
      lateralFences inp next occOf (MkLetFences (fs :< fence) ((item.relIx, last) :: map (map weaken) by)) prev' nextFree' replanned rest
    _ => Left (FormNotPlanned DependentJoinPlanned)

||| A projection's terms as Spells of a region of `k` rows before them (Plan.Rel.termSpell, each term over those rows).
projSpells : List Bool -> (CatalogRender r) -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Proj {r} ctx fs -> List (Spell r)
projSpells _ _ _ _ _ ProjNil = []
projSpells rm cat k occOf earlier (ProjCons e rest) = termSpell rm cat k occOf earlier e :: projSpells rm cat k occOf earlier rest

||| The atom positions each projected expression reads, in projection order.
projAtomReads : Nat -> Proj {r} ctx fs -> List (List Nat)
projAtomReads _ ProjNil = []
projAtomReads n (ProjCons e rest) = atomsReadBy n (exprMask e) :: projAtomReads n rest

||| Correlated fenced existence tests to attach to a planned region: none for a bare Join, or the binding projection,
||| the arm's fenced tests `(kind, innerRegion)`, and the inner regions already consumed by earlier arms (so the first
||| arm that actually references a fenced region uses `firstEntry`, while subsequent references call `planAt`).
data FencedSpecs : {0 r : Roster} -> List (Heading r) -> Type where
  NoFenced : FencedSpecs {r} out
  WithFenced : {0 b : Heading r} -> Proj {r} out (attributes b) -> List (TestKind, Nat) -> (usedRegs : List Nat) -> FencedSpecs {r} out

||| The fences and draft relations built for a region's correlated fenced existence tests, laid after `letFences` and
||| `lateralFences` in the region's fence telescope so all indices share one `count`, carrying `liftFrom` to weaken
||| earlier `DraftRel`s from `start` into `lf.count`.
record LaidFences {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (start : Nat) where
  constructor MkLaidFences
  lf : LetFences {r} ip
  liftFrom : Fin start -> Fin lf.count
  fencedRels : List (DraftRel {r} ip lf.count)
  fencedEdges : List (JoinType, List Nat)
  finishNext : PlanName

||| Lay correlated fenced existence tests (TestedOffsetZero StatementBody fences) after `letFences` and `lateralFences`.
||| Re-plans any fenced test whose sparse provider `needs` resolve to a `PinLevel` differing from `ft.plannedProv`
||| (or when the test is reused in a second arm), using the ONE `regLvl` from `draftPinLevels`.
fencedTestFences : List Bool -> PlanInputs {r} ip -> (regLvl : Nat -> PinLevel) -> (next : PlanName) -> (startFree : Bits32)
                -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent)
                -> (lf : LetFences {r} ip) -> FencedSpecs {r} out -> Either PlanRefusal (LaidFences {r} ip lf.count)
fencedTestFences _ _ _ next _ _ _ _ lf NoFenced = Right (MkLaidFences lf id [] [] next)
fencedTestFences _ _ _ next _ _ _ _ lf (WithFenced _ [] _) = Right (MkLaidFences lf id [] [] next)
fencedTestFences {r} rm inp regLvl next startFree n occOf earlier lf (WithFenced bindProj fTests@(_ :: _) usedRegs) =
  if n == 0 then Left (FormNotPlanned ExistenceOverOtherTerm)
  else
    let allSpells = projSpells rm inp.catalogue n occOf earlier bindProj
        allAtoms = projAtomReads n bindProj
     in go allSpells allAtoms startFree usedRegs lf id [] [] fTests
  where
    sparseRowOf : List (Spell r) -> List Nat -> Either PlanRefusal (List (Nat, Spell r))
    sparseRowOf _ [] = Right []
    sparseRowOf sps (p :: ps) = case indexList p sps of
      Found sp => map ((p, sp) ::) (sparseRowOf sps ps)
      Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation)))

    go : List (Spell r) -> List (List Nat) -> Bits32 -> List Nat -> (acc : LetFences {r} ip)
      -> (Fin lf.count -> Fin acc.count)
      -> List (FenceSig, Fin acc.count, Heading r, List Nat) -> List (JoinType, List Nat) -> List (TestKind, Nat)
      -> Either PlanRefusal (LaidFences {r} ip lf.count)
    go _ _ curFree _ acc lft pending es [] =
      let drs = map (\(sig, f, hh, needs) => MkDraftRel (FencedRel sig f) hh [] (MkNonEmpty (MkDraftAccess FencedScan needs NeedsEquality (atMost 1) [] NoPin) [])) pending in
      Right (MkLaidFences acc lft drs es (MkPlanName curFree))
    go sps ats curFree seen (MkLetFences {count} fs by) lft pending es ((tk, reg) :: rest) = case closedAt reg inp.closed of
      Found (FencedTestSide ft) => case sparseRowOf sps ft.cols of
        Left why => Left why
        Right sparse =>
          let needs0 : List Nat = Data.List.nub (concatMap (\p => case indexList p ats of { Found xs => xs; Missing => [] }) ft.cols)
              needs = case needs0 of { [] => [0]; xs => xs }
              provHere = case inp.seeding of
                DefaultSeeding => PinDyn
                PinSeeding _ => needsPinLevelNat regLvl needs
              useFirst = case inp.seeding of
                DefaultSeeding => not (elem reg seen)
                PinSeeding _ => andB (not (elem reg seen)) (provHere == ft.plannedProv)
              chosen : Either PlanRefusal (PlanEntry {r} ip ft.bodyHeading, PlanName, Bits32)
              chosen = if useFirst
                         then Right (ft.firstEntry, MkPlanName curFree, curFree + 1)
                         else case ft.planAt provHere curFree of
                           Left why => Left why
                           Right (entry' ** (_, afterPlan)) => Right (entry', MkPlanName afterPlan, afterPlan + 1)
           in case chosen of
                Left why => Left why
                Right (entryUse, fnm, nextFree') =>
                  let fence = MkFence TestedOffsetZero fnm (StatementBody (RowAt ft.depth sparse) entryUse) []
                      jt = case tk of { MustExist => JoinSemi; MustNotExist => JoinAnti }
                      pending' = map (\(sig, f, hh, ns) => (sig, weaken f, hh, ns)) pending ++ [(sigOf fence, last, ft.bodyHeading, needs)]
                   in go sps ats nextFree' (reg :: seen) (MkLetFences (fs :< fence) (map (map weaken) by)) (weaken . lft)
                        pending' (es ++ [(jt, needs)]) rest
      _ => Left (FormNotPlanned ExistenceOverOtherTerm)

-- A literal limit's rows (a negative one raises 2201W, so the term returns no row).
literalLimit : Expr {r} ctx TyInt8 -> Lookup Nat
literalLimit (ELit _ (LitInteger n)) = if n >= 0 then Found (cast n) else Found 0
literalLimit _ = Missing

||| The rows a correlated set's term holds for one row of its region, at most: its regions' bounds (Plan.Rel's region
||| sizes, `reg` its first region, relative to the term planned; region 0, the binding region, has none here) combined as
||| Analysis.Bounds.Term sizes a term (an order cut to a literal limit, a union's arms summed, a dependent join's sides
||| multiplied, a grouping's groups no more than its input's rows and one), so a fence re-run per row costs what its
||| rows bound.
termBound : List InnerRegionSize -> (reg : Nat) -> Rel {r} renv cenv h -> Either PlanRefusal CardBound
termBound sizes reg (Join _ _ _ _ _ _) = case indexList (pred reg) sizes of
  Found ir => case evalInnerSize ir of
    Left why => Left why
    Right (Just z) => Right z.whole
    Right Nothing => Right (atMost 0)
  Missing => Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))
termBound sizes reg (OrderLimit q (ExactOrder _ (LimitTo e)) _) = case literalLimit e of
  Found n => Right (atMost n)
  Missing => termBound sizes reg q
termBound sizes reg (OrderLimit q (ExactOrder _ Unlimited) _) = termBound sizes reg q
termBound sizes reg (OrderLimit q (NearestFirst _ e) _) = case literalLimit e of
  Found n => Right (atMost n)
  Missing => termBound sizes reg q
termBound sizes reg (FacetUnion a b rest _) = do
  x <- termBound sizes reg a
  y <- termBound sizes (reg + regionCount a) b
  zs <- arms (reg + regionCount a + regionCount b) rest
  Right (foldl boundSum (boundSum x y) zs)
  where
    arms : Nat -> List (Rel {r} renv cenv h) -> Either PlanRefusal (List CardBound)
    arms _ [] = Right []
    arms at (c :: cs) = [| termBound sizes at c :: arms (at + regionCount c) cs |]
termBound sizes reg (Let bound body _) = termBound sizes (reg + regionCount bound) body
termBound sizes reg (DJoin DInner l rg _ _) = [| boundProduct (termBound sizes reg l) (termBound sizes (reg + regionCount l) rg) |]
termBound sizes reg (DJoin _ l _ _ _) = termBound sizes reg l
termBound sizes reg (GroupBy _ input _ _) = map (boundSum (atMost 1)) (termBound sizes reg input)
termBound _ _ (Fix _ _ _) = Left (FormNotPlanned RecursiveRulePlanned)

||| The let readers among tests whose first atom takes occurrence `o`, numbered as addTests numbers them: a test's atoms
||| first, then its nested tests', then the next test's.
letReadersOf : Nat -> List (RawTest {r} ctx) -> List (Nat, Nat, Heading r)
letReadersOf _ [] = []
letReadersOf o (t@(MkRawTest _ _ as _ _ nested _) :: ts) =
  let reads = innerReads as
   in concatMap (\jr => case snd jr of { MkSomeRead (InnerLet pos h) => [(o + fst jr, pos, h)]; _ => [] }) (zip (natsBelow (length reads)) reads)
        ++ letReadersOf (o + length reads) nested ++ letReadersOf (o + testOccurrences t) ts

-- Columns of row 0 (the sole atom of a 1-atom existence probe or select-list mark) bound by an equality in `cs`
-- against an expression reading no column of row 0 itself, unwrapping value-preserving `FnAtBase` refinements so
-- B-tree index pushdown on refined keys matches `boundOfInner` and `Analysis.Closure`.
boundOfRow0 : {0 ctx' : List (Heading r)} -> List (Expr {r} ctx' TyBool) -> List Bits32
boundOfRow0 = concatMap one . concatMap conjuncts
  where
    ownCol : {0 ty : ScalarTy r} -> Expr {r} ctx' ty -> List Bits32
    ownCol (ECol rw cl) = if rowPos rw == 0 then [cast (colPos cl)] else []
    ownCol (EApply (FnAtBase _ _ _) (ArgCons x ArgNil)) = ownCol x
    ownCol _ = []
    side : {0 ty : ScalarTy r} -> Expr {r} ctx' ty -> Expr {r} ctx' ty -> List Bits32
    side x y = if maskHas (exprMask y) 0 then [] else ownCol x
    one : Expr {r} ctx' TyBool -> List Bits32
    one e = case equalityRead e of
      EqualityOf a b => side a b ++ side b a
      NotAnEquality => []

-- Choose how a single-atom import probe (constant probe or select-list mark) reads `rel` given the columns of `rel`
-- bound by equality: a key seek (`KeyedImport` / `KeyedDerivedImport`) when a leading key prefix is bound, a declared
-- whole scan (`WholeImport` / `DerivedImport`) when the program declared a whole scan of `rel`, or `ImportSeekUnindexed`.
importReadFor : DeclaredScans -> (rel : QualName) -> Nat -> ImportTarget -> List Bits32 -> Either PlanRefusal (ImportRead rel)
importReadFor scans rel _ impTarget boundCols = case impTarget.plan of
  SeeksKey ix keyCols => case keyCols of
    c :: _ => if elem c boundCols then Right (KeyedImport ix)
              else wholeOrRefuse WholeImport
    [] => wholeOrRefuse WholeImport
  SeeksDerived wholeAdvice prefixes =>
    case last' (filter (\p => not (isNil p.columns) && all (\c => elem c boundCols) p.columns) prefixes) of
      Just p => Right (KeyedDerivedImport p.advice)
      Nothing => wholeOrRefuse (DerivedImport wholeAdvice)
  where
    wholeOrRefuse : ((0 _ : ScanDeclared rel) -> ImportRead rel) -> Either PlanRefusal (ImportRead rel)
    wholeOrRefuse mk = case scanDecision scans rel of
      Declared declared => Right (mk declared)
      Undeclared => Left (ImportSeekUnindexed rel)

||| The region's existence tests added: test j at the next occurrence and predicate ordinal; a correlated one its
||| atoms relations of the region (from `relBase` on) under one semijoin or antijoin edge, the relations it reads outside
||| them its left side and its column equalities its keys, its conjuncts over two or more of its atoms (and nothing else)
||| inner edges among them, its atoms read by their planned seeks in its region (RegionSize, RawTest.region), each seek
||| bound by its region alone under the edge's left side and each bound by another of its atoms under that atom, and the
||| tests nested in it planned inside it the same way, their edges' right sides inside its own; one of one atom that
||| reads none of the region's relations a constant: over a relation parameter an EXISTS (or NOT EXISTS) over its own
||| rows under its own conjuncts, which PostgreSQL runs once, over a relation its planned key seek (ConstProbe).
addTests : ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> (lf : LetFences {r} ip) -> (base : Nat) -> List InnerRegionSize -> (n : Nat) -> (Nat -> OccId) -> List (Nat, List SqlIdent)
          -> (predBase : Nat) -> (relBase : Nat) -> List (RawTest {r} out) -> Either PlanRefusal (TestsAdded {r} ip lf.count, Next)
addTests {r} pidx rm inp lf base sizes n occOf columnsOf predBase relBase tests =
    many TopLevel (MkStack n id occOf columnsOf) (MkNext predBase n relBase) tests
  where
    sizeAt : Nat -> Either PlanRefusal RegionSize
    sizeAt reg = case indexList (pred reg) sizes of
      Found ir => case evalInnerSize ir of
        Left why => Left why
        Right (Just z) => Right z
        Right Nothing => Left RegionUnclosed
      Missing => Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))

    sized : Lookup a -> Either PlanRefusal a
    sized (Found x) = Right x
    sized Missing = Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))

    colRef : Stack -> Nat -> Nat -> Lookup DraftCol
    colRef st p c = case findFirst (\pc => fst pc == p) st.cols of
      Found (_, names) => mapLookup (MkDraftCol (st.relAt p) (st.occAt p)) (indexList c names)
      Missing => Missing

    readNames : SomeRead r -> List SqlIdent
    readNames (MkSomeRead (InnerTable _ h)) = map (\a => catAttribute inp.catalogue a.attributeName) h.attributes
    readNames (MkSomeRead (InnerRows _ h)) = map (\a => columnIdent a.attributeName) h.attributes
    readNames (MkSomeRead (InnerValues h _)) = map (\a => columnIdent a.attributeName) h.attributes
    readNames (MkSomeRead (InnerLet _ h)) = map (\a => columnIdent a.attributeName) h.attributes

    -- Column p of the test's own row; its terms are typed against its heading, so a p past it is a compiler bug.
    columnAt : List SqlIdent -> Nat -> Outcome SqlIdent
    columnAt cs p = case indexList p cs of
      Found c => Done c
      Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))


    -- The columns of the test's own atoms (positions from `own0`) an equality fixes: equal to a constant, a parameter,
    -- a claim or a column of the statement's outer rows (past the region's). Each own atom's columns are on the stack: one
    -- missing there is an internal error.
    fixedOwn : Stack -> Nat -> Expr {r} ctx TyBool -> Either PlanRefusal (List DraftCol)
    fixedOwn st own0 c = case equalityRead c of
        EqualityOf a b => [| (++) (fixedSide a b) (fixedSide b a) |]
        NotAnEquality => Right []
      where
        ownCol : Expr {r} ctx t -> List (Nat, Nat)
        ownCol (ECol rw cl) =
          let rr = rowPos rw in
          if rr < st.depth then (let p = minus st.depth (S rr) in if p >= own0 then [(p, colPos cl)] else []) else []
        ownCol _ = []
        fixedTerm : Expr {r} ctx t -> Bool
        fixedTerm (ECol rw _) = rowPos rw >= st.depth
        fixedTerm (ELit _ _) = True
        fixedTerm (EParam _ _) = True
        fixedTerm (EClaim _) = True
        fixedTerm _ = False
        fixedSide : Expr {r} ctx t -> Expr {r} ctx t -> Either PlanRefusal (List DraftCol)
        fixedSide x y =
          if fixedTerm y
            then traverseE (\pc => case colRef st (fst pc) (snd pc) of
                                     Found d => Right d
                                     Missing => Left (TermBroken (MkIce InPlanRel (Missed (LookupMember MColumn WholeInstallation))))) (ownCol x)
            else Right []

    -- An equality of a column of one of the test's atoms (positions from `own0`) and one of the positions `left`: its
    -- (left, own) key pair.
    keyOf : Stack -> Nat -> List Nat -> Expr {r} ctx TyBool -> List (DraftCol, DraftCol)
    keyOf st own0 left c = case columnEquality c of
      Found ((r1, c1), (r2, c2)) =>
        let p1 = minus st.depth (S r1)
            p2 = minus st.depth (S r2)
            pair = \pl, cl, po, co => case (colRef st pl cl, colRef st po co) of
                     (Found x, Found y) => [(x, y)]
                     _ => []
         in if andB (r1 < st.depth) (r2 < st.depth)
              then (if andB (p1 >= own0) (elem p2 left) then pair p2 c2 p1 c1
                    else if andB (p2 >= own0) (elem p1 left) then pair p1 c1 p2 c2 else [])
              else []
      Missing => []

    -- Columns of inner atom `j` (at stack position `own0 + j`) bound by an equality in `cs` against an expression
    -- reading no column of atom `j` itself, beside every region relation (outer `< own0` or sibling inner `>= own0`)
    -- that expression reads (`[]` when bound purely by parameters, literals, claims, or enclosing correlation rows).
    boundOfInner : {0 ctx' : List (Heading r)} -> Stack -> Nat -> Nat -> List (Expr {r} ctx' TyBool) -> List (Bits32, List Nat)
    boundOfInner st' own0 j = concatMap one
      where
        me : Nat
        me = own0 + j
        ownCol : {0 ty : ScalarTy r} -> Expr {r} ctx' ty -> List Bits32
        ownCol (ECol rw cl) =
          let rr = rowPos rw in
          if rr < st'.depth && minus st'.depth (S rr) == me then [cast (colPos cl)] else []
        ownCol (EApply (FnAtBase _ _ _) (ArgCons x ArgNil)) = ownCol x
        ownCol _ = []
        side : {0 ty : ScalarTy r} -> Expr {r} ctx' ty -> Expr {r} ctx' ty -> List (Bits32, List Nat)
        side x y =
          let ys = atomsReadBy st'.depth (exprMask y) in
          if elem me ys then []
          else let deps = map st'.relAt ys in
               map (\c => (c, deps)) (ownCol x)
        one : Expr {r} ctx' TyBool -> List (Bits32, List Nat)
        one e = case equalityRead e of
          EqualityOf a b => side a b ++ side b a
          NotAnEquality => []

    -- Transitive equality closure over `rawCs` for inner atom `j` (at stack position `me = own0 + j`):
    -- returns `(outerCols, innerCols)` where `outerCols` are columns of `me` transitively equated to any outer atom
    -- (`< own0`) and `innerCols` are `(bn, col)` pairs where column `col` of `me` is transitively equated to inner
    -- atom `own0 + bn`. Bare order ranges (`<`, `<=`, `>`, `>=`) and literals never seed either set.
    eqColsAgainst : {0 ctx' : List (Heading r)} -> Stack -> Nat -> Nat -> List (Expr {r} ctx' TyBool)
                 -> (List Bits32, List (Nat, Bits32))
    eqColsAgainst st' own0 j rawCs =
      let cs = concatMap conjuncts rawCs
          me = own0 + j
          slotOf : {0 ty : ScalarTy r} -> Expr {r} ctx' ty -> Lookup (Nat, Bits32)
          slotOf (ECol rw cl) =
            let rr = rowPos rw in
            if rr < st'.depth then Found (minus st'.depth (S rr), cast (colPos cl)) else Missing
          slotOf (EApply (FnAtBase _ _ _) (ArgCons x ArgNil)) = slotOf x
          slotOf (EApply (FnAsRefinement _ _) (ArgCons x ArgNil)) = slotOf x
          slotOf _ = Missing
          edges : List ((Nat, Bits32), (Nat, Bits32))
          edges = concatMap (\c => case equalityRead c of
                    EqualityOf a b => case (slotOf a, slotOf b) of
                      (Found s1, Found s2) => if s1 /= s2 then [(s1, s2), (s2, s1)] else []
                      _ => []
                    NotAnEquality => []) cs
          close : Nat -> List (Nat, Bits32) -> List (Nat, Bits32)
          close Z cur = cur
          close (S f) cur =
            let added : List (Nat, Bits32) = concatMap (\(s1, s2) => if elem s1 cur && not (elem s2 cur) then [s2] else Prelude.Nil) edges in
            case added of
              [] => cur
              _ => close f (added ++ cur)
          sideSeeds : {0 ty : ScalarTy r} -> Expr {r} ctx' ty -> Expr {r} ctx' ty -> List (Nat, (Nat, Bits32))
          sideSeeds x y = case slotOf x of
            Found sl => map (\p => (p, sl)) (atomsReadBy st'.depth (exprMask y))
            Missing => []
          allSeeds : List (Nat, (Nat, Bits32))
          allSeeds = concatMap (\c => case equalityRead c of
                       EqualityOf a b => sideSeeds a b ++ sideSeeds b a
                       NotAnEquality => []) cs
          fuel = S (length edges)
          outerClosed = close fuel (map snd (filter (\(p, _) => p < own0) allSeeds))
          outerCols = mapMaybe (\(p, c) => if p == me then Just c else Nothing) outerClosed
          innerAtoms = nub (mapMaybe (\(p, _) => if p >= own0 && p /= me then Just (minus p own0) else Nothing) allSeeds)
          innerFor : Nat -> List (Nat, Bits32)
          innerFor bn =
            let target = own0 + bn
                closed = close fuel (map snd (filter (\(p, _) => p == target) allSeeds)) in
            mapMaybe (\(p, c) => if p == me then Just (bn, c) else Nothing) closed
       in (outerCols, concatMap innerFor innerAtoms)

    -- A conjunct over two or more of the test's atoms (positions from `own0`) and nothing else, as an inner edge among
    -- them: its last atom on the right, the others on the left, an equality of two of their columns its key.
    innerEdge : Stack -> Nat -> Expr {r} ctx TyBool -> List (DraftEdge {r})
    innerEdge st k c = case atomsReadBy st.depth (exprMask c) of
      (a :: b :: rest) =>
        let lastAtom = last (b ::: rest)
            keyPairs = case columnEquality c of
                         Found ((r1, c1), (r2, c2)) =>
                           let p1 = minus st.depth (S r1)
                               p2 = minus st.depth (S r2)
                            in if andB (r1 < st.depth) (r2 < st.depth)
                                 then case (colRef st p1 c1, colRef st p2 c2) of
                                        (Found x, Found y) => if p2 == lastAtom then [(x, y)] else [(y, x)]
                                        _ => []
                                 else []
                         Missing => []
         in [MkDraftEdge JoinInner (map st.relAt (a ::: init (b ::: rest))) (st.relAt lastAtom ::: [])
               (MkPredRef k (Condition (termSpell rm inp.catalogue st.depth st.occAt st.cols c))) keyPairs (not (isNil keyPairs)) WholeRegion]
      _ => []

    mutual
      many : Level -> Stack -> Next -> List (RawTest {r} ctx) -> Either PlanRefusal (TestsAdded {r} ip lf.count, Next)
      many _ _ nx [] = Right (noTests, nx)
      many lvl st nx (t :: ts) = case testAt lvl st nx t of
        Left why => Left why
        Right (a, nx') => map (\(b, nx'') => (joinAdded a b, nx'')) (many lvl st nx' ts)

      testAt : Level -> Stack -> Next -> RawTest {r} ctx -> Either PlanRefusal (TestsAdded {r} ip lf.count, Next)
      testAt lvl st nx t@(MkRawTest _ _ _ _ _ nested _) =
        let reads = innerReads t.atoms
            k = length reads
            own0 = st.depth
            st' = MkStack (own0 + k) (\p => if p < own0 then st.relAt p else nx.rel + minus p own0)
                                     (\p => if p < own0 then st.occAt p else occOf (nx.occ + minus p own0))
                                     (st.cols ++ zip (map (own0 +) (natsBelow k)) (map readNames reads))
            outer = nub (filter (< own0) (concatMap (readsIn st'.depth) (filter (not . innerConjunct st'.depth own0) t.conj)))
            filtered = filtersSeek st'.depth own0 k t.conj
            -- its nested tests' numbers after its edge's, its inner edges' and its atoms'
            nx1 = MkNext (S nx.pred + length (filter (innerConjunct st'.depth own0) t.conj)) (nx.occ + k) (nx.rel + k)
            nestedIn = many (NestedIn (map (own0 +) (natsBelow k))) st' nx1 nested
         in case sizeAt t.region of
          Left why => Left why
          Right sz => case (outer, reads, t.nested, lvl) of
            ([], [MkSomeRead rd], [], TopLevel) => constant sz rd (filtered 0)
            -- a closed inner side of more than one relation is an arm's LitClosed (closedSide), never a test here
            ([], _, _, _) => Left (FormNotPlanned ExistenceOverOtherTerm)
            (o :: os, _, _, NestedIn parent) =>
              if all (\p => elem p parent) (o :: os) then nestedIn >>= correlated st' sz reads filtered (o ::: os)
                else Left (FormNotPlanned ExistenceBeyondOneRegion)
            (o :: os, _, _, TopLevel) => nestedIn >>= correlated st' sz reads filtered (o ::: os)
        where
          -- an EXISTS (or NOT EXISTS) over rows read as column arrays (a relation parameter's, or a values list's
          -- constants) under the test's own conjuncts, reading none of the region's relations: PostgreSQL runs it once
          constRows : (h : Heading r) -> RowsOrigin -> ({0 a : Nat} -> (StatementSpelling r) a -> Outcome (RowsBound a))
                   -> Either PlanRefusal (TestsAdded {r} ip lf.count, Next)
          constRows h src arraysOf =
            let occ = occOf nx.occ
                occ' = \i => if i == st.depth then occ else st.occAt i
                cols = map (\a => columnIdent a.attributeName) h.attributes
                test = MkConstTest nx.pred (probedBy t.kind) occ (\st0 =>
                          let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                             else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                          andThen (arraysOf st0) (\arrays =>
                            andThen (arraysItem inp.catalogue src h arrays (aliasIdent occ) cols) (\item =>
                            mapOutcome (\ws => existsBody item (map Holds ws))
                              (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue (mappedStmt rm st0)) (S st.depth) occ' own)) t.conj)))) in
            Right ({ constants := [Testing test] } noTests, { pred $= S, occ $= S } nx)

          -- its conjuncts read its own row (occurrence occ) and the statement's parameters alone
          constant : RegionSize -> InnerRead r h -> (List Bits32 -> Bool) -> Either PlanRefusal (TestsAdded {r} ip lf.count, Next)
          constant sz rd filtered =
            let occ = occOf nx.occ
                occ' = \i => if i == st.depth then occ else st.occAt i
                nx' = { pred $= S, occ $= S } nx in
            case rd of
              InnerTable rel h =>
                -- a constant probe: an imported relation is read through its barrier view (key seek or declared scan),
                -- a local relation by its planned key seek (none planned is SeekNotPlanned)
                let cols = map (\a => catAttribute inp.catalogue a.attributeName) h.attributes
                    spell = MkSpell [] (\st0, _ =>
                              let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                                 else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                              mapOutcome conj (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue (mappedStmt rm st0)) (S st.depth) occ' own)) t.conj)) in
                let cPins = conjSeekPins rm (S st.depth) 0 t.conj
                    bCols = boundOfRow0 t.conj in
                case lookupMap rel inp.imports of
                  Found impTarget =>
                    case sized (sz.seekRows 0) of
                      Left why => Left why
                      Right visits =>
                        let impVis = visits bCols
                            impPin = case impTarget.plan of
                                       SeeksKey _ (c :: _) => if elem c bCols then cPins.eqPin c else NoPin
                                       SeeksKey _ [] => NoPin
                                       SeeksDerived _ prefixes =>
                                         case last' (filter (\p => all (\c => elem c bCols) p.columns) prefixes) of
                                           Just p => foldl (\acc, c => combineAccessPin acc (cPins.eqPin c)) NoPin p.columns
                                           Nothing => NoPin in
                        map (\impRead => ({ probes := [ByImport (MkImportProbe (probedBy t.kind) occ rel impTarget.view impRead (MkPredRef nx.pred (Condition spell)) impVis (if isWholeImportRead impRead then NoPin else impPin) impTarget.barrier)] } noTests, nx'))
                            (importReadFor inp.scans rel nx.occ impTarget bCols)
                  Missing =>
                    case sized (sz.seekRows 0) of
                      Left why => Left why
                      Right visits => case tableAccessesWith {fv = 0} {tbl = catTable inp.catalogue rel} pidx inp (base + t.region) 0 False visits [] id nx.rel rel occ filtered [] SortAsc cPins (\_, _ => NeedsEquality) of
                        Left why => Left why
                        Right [] => Left (SeekNotPlanned nx.occ)
                        Right (MkDraftAccess (IndexScan seek) _ _ vis _ pin :: _) =>
                          Right ({ probes := [BySeek (MkSeekProbe (probedBy t.kind) occ rel (catTable inp.catalogue rel) seek (MkPredRef nx.pred (Condition spell)) vis pin)] } noTests, nx')
                        -- a declared whole read offers its sequential scan first and its index walk after it: a constant
                        -- probe (one EXISTS, run once, its order unused) seeks by the walk
                        Right (MkDraftAccess (WholeScan _) _ _ _ _ _ :: MkDraftAccess (IndexScan seek) _ _ vis _ pin :: _) =>
                          Right ({ probes := [BySeek (MkSeekProbe (probedBy t.kind) occ rel (catTable inp.catalogue rel) seek (MkPredRef nx.pred (Condition spell)) vis pin)] } noTests, nx')
                        Right (MkDraftAccess (WholeScan _) _ _ _ _ _ :: _) => Left (SeekNotPlanned nx.occ)
              InnerRows param h => constRows h (OfRows param) (\st0 => st0.stmtRowsParam (rowsKey param) h)
              -- a values list's rows reading none of the region's: its constants, run once alike
              InnerValues h rows => constRows h OfConstants (\_ => valuesArrays inp.catalogue h rows)
              -- a let's rows reading none of the region's: its statement fence is read by a region relation only
              InnerLet _ _ => Left (FormNotPlanned ExistenceOverOtherTerm)

          -- one region relation per atom j, read by its planned seeks (a relation's), its import barrier view (an
          -- imported relation's), or its rows (a parameter's)
          ownRel : Stack -> RegionSize -> List Nat -> (Nat -> List Bits32 -> Bool) -> (Nat, SomeRead r) -> Either PlanRefusal (DraftRel {r} ip lf.count)
          ownRel st' sz left filtered (j, MkSomeRead (InnerTable rel h)) =
            let occ = occOf (nx.occ + j)
                cols = map (\a => catAttribute inp.catalogue a.attributeName) h.attributes
                myRow = minus st'.depth (S (st.depth + j))
                jPins = conjSeekPins rm st'.depth myRow t.conj in
            case lookupMap rel inp.imports of
              Found impTarget =>
                case sized (sz.seekRows j) of
                  Left why => Left why
                  Right visits =>
                    let bindings = boundOfInner st' st.depth j t.conj
                        colNeeds : Bits32 -> List Nat
                        colNeeds col = case filter (\(c, _) => c == col) bindings of
                          [] => []
                          ((_, ns) :: more) => foldl (\best, (_, xs) => if length xs < length best then xs else best) ns more
                        draft : Nat -> List Nat -> List Bits32 -> AccessPin -> ImportRead rel -> Either PlanRefusal (DraftRel {r} ip lf.count)
                        draft eqs needs boundCs ownPin rd = Right (MkDraftRel (ImportView occ rel impTarget.view rd impTarget.barrier) h (map (\c => (occ, c)) cols)
                                                         (MkNonEmpty (MkDraftAccess (ViewScan eqs) needs NeedsEquality (visits boundCs) [] ownPin) [])) in
                    case impTarget.plan of
                      SeeksKey ix keyCols => case keyCols of
                        c :: _ => case filter (\(col, _) => col == c) bindings of
                          (_ :: _) =>
                            let bcs = map fst bindings
                                pref = takeWhile (\col => elem col bcs) keyCols
                                prefNeeds = nub (concatMap colNeeds pref)
                                pin = foldl (\acc, col => combineAccessPin acc (jPins.eqPin col)) NoPin pref in
                            draft (length pref) prefNeeds bcs pin (KeyedImport ix)
                          [] => case scanDecision inp.scans rel of
                            Declared declared => draft 0 [] [] NoPin (WholeImport declared)
                            Undeclared => Left (ImportSeekUnindexed rel)
                        [] => case scanDecision inp.scans rel of
                          Declared declared => draft 0 [] [] NoPin (WholeImport declared)
                          Undeclared => Left (ImportSeekUnindexed rel)
                      SeeksDerived wholeAdvice prefixes =>
                        let boundCols = map fst bindings in
                        case last' (filter (\p => not (isNil p.columns) && all (\c => elem c boundCols) p.columns) prefixes) of
                          Just p =>
                            let prefNeeds = nub (concatMap colNeeds p.columns)
                                pin = foldl (\acc, col => combineAccessPin acc (jPins.eqPin col)) NoPin p.columns in
                            draft (length p.columns) prefNeeds p.columns pin (KeyedDerivedImport p.advice)
                          Nothing => case scanDecision inp.scans rel of
                            Declared declared => draft 0 [] [] NoPin (DerivedImport wholeAdvice declared)
                            Undeclared => Left (ImportSeekUnindexed rel)
              Missing =>
                let (outerEqCols, innerEqCols) = eqColsAgainst st' st.depth j t.conj
                    nKindOf : ProbeOuter -> List Bits32 -> NeedsPinKind
                    nKindOf BoundAlone eqs = if any (\c => elem c outerEqCols) eqs then NeedsEquality else NeedsRangeOnly
                    nKindOf (BoundByAtom b) eqs =
                      let bn = toNat b in
                      if any (\c => elem (bn, c) innerEqCols) eqs then NeedsEquality else NeedsRangeOnly in
                case sized (sz.seekRows j) of
                  Left why => Left why
                  Right visits => case tableAccessesWith pidx inp (base + t.region) j False visits left (nx.rel +) (nx.rel + j) rel occ (filtered j) [] SortAsc jPins nKindOf of
                    Left why => Left why
                    Right [] => Left (SeekNotPlanned (nx.occ + j))
                    Right (a :: as) => Right (MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) h (map (\c => (occ, c)) cols) (MkNonEmpty a as))
          ownRel _ sz _ _ (j, MkSomeRead (InnerRows param h)) =
            map (arraysRel inp.catalogue (occOf (nx.occ + j)) h (OfRows param) (\st0 => st0.stmtRowsParam (rowsKey param) h))
                (sized (sz.atomRows j))
          -- a values list: its constants, at most as many rows as it lists
          ownRel _ _ _ _ (j, MkSomeRead (InnerValues h rows)) =
            Right (arraysRel inp.catalogue (occOf (nx.occ + j)) h OfConstants (\_ => valuesArrays inp.catalogue h rows) (atMost (length rows)))

          -- a hoisted let's rows: scan its shared CTE under a statement-unique occurrence alias
          ownRel _ sz _ _ (j, MkSomeRead (InnerLet pos h)) = case (indexList pos inp.lets, sized (sz.atomRows j)) of
            (Found lr, Right visits) =>
              let occ = occOf (nx.occ + j) in
              Right (MkDraftRel (CteRel occ lr.cteName lr.carriesParent) h
                       (map (\a => (occ, columnIdent a.attributeName)) h.attributes)
                       (MkNonEmpty (MkDraftAccess (CteScan lr.growth) [] NeedsEquality visits [] lr.pin) []))
            (Missing, _) => Left (FormNotPlanned LetBindingRows)
            (_, Left why) => Left why

          correlated : Stack -> RegionSize -> List (SomeRead r) -> (Nat -> List Bits32 -> Bool) -> List1 Nat
                    -> (TestsAdded {r} ip lf.count, Next) -> Either PlanRefusal (TestsAdded {r} ip lf.count, Next)
          correlated st' sz reads filtered outer (inner, nx2) =
            let k = length reads
                own0 = st.depth
                origEdgeConj = filter (not . innerConjunct st'.depth own0) t.conj
                propagated = propagateOuterEqualities st'.depth k t.conj
                edgeConj = origEdgeConj ++ propagated
                innerConj = filter (innerConjunct st'.depth own0) t.conj
                -- EquiKeys keep the original edge keys (one per outer column) so MergeJoin's inKeyOrderOf never sees
                -- duplicate outer key columns; keysOnly still requires every edgeConj (including propagated ones) to be
                -- a column equality across the test boundary.
                keys = concatMap (keyOf st' own0 (forget outer)) origEdgeConj
                keysOnly = andB (length keys == length origEdgeConj)
                             (all (\c => not (isNil (keyOf st' own0 (forget outer) c))) propagated)
                innerEdges = concat (zipWith (innerEdge st') (map (S nx.pred +) (natsBelow (length innerConj))) innerConj)
                left = map st.relAt (forget outer)
                -- a semijoin of one atom holding at most one row per outer row is an inner join: PostgreSQL's
                -- reduce_unique_semijoins makes it one (innerrel_is_unique, of a lone relation alone), so its plan is an
                -- inner join's and no SEMIJOIN item names it
                kind = case (t.kind, reads, t.nested) of
                         (MustExist, [_], []) => case compareBound sz.whole (atMost 1) of
                                                   GT => JoinSemi
                                                   _ => JoinInner
                         (other, _, _) => testJoin other in
            case traverseE (ownRel st' sz left filtered) (zip (natsBelow k) reads) of
              Left why => Left why
              Right rels =>
                  let right = nx.rel ::: map (S nx.rel +) (natsBelow (minus nx2.rel (S nx.rel)))
                      edge = MkDraftEdge kind (map st.relAt outer) right
                               (MkPredRef nx.pred (Condition (termSpell rm inp.catalogue st'.depth st'.occAt st'.cols (conjoin edgeConj)))) keys keysOnly WholeRegion in
                  -- its inner edges and its nested tests' edges join within it: within the relations it adds
                  let within : DraftEdge {r} -> DraftEdge {r}
                      within e = case e.scope of
                        WholeRegion => { scope := WithinTest (forget right) } e
                        WithinTest _ => e in
                  map (\fixed => (MkTestsAdded (rels ++ inner.rels) (edge :: map within (innerEdges ++ inner.edges)) inner.constants inner.probes
                                                (concat fixed ++ inner.fixed), nx2))
                      (traverseE (fixedOwn st' own0) t.conj)

||| A region before plan selection. Its next free name labels it when it participates in a union.
public export
record Prepared {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkPrepared
  arm : ArmInput {r} ip h

||| A region of at least one relation (`S w`) as its join problem: partitioned into problems of at most eight relations
||| (Plan.Enumerate.partitionFences, its fences named from `next`, after the `fv` it reads laid before it), its plan
||| selected later; the statement's SQL is bound
||| to the problems' regions only when it is printed (Plan.Project), so a predicate partitioning moved into a fence is
||| spelled there. A region of no relation is no problem (the enumerator has no plan of it): a rule of no atom is
||| planned as OneRow instead.
export
finishRegion : {w, fv : Nat} -> FenceSeeding -> (region : JoinRegion {r} ip fv (S w)) -> RegionSql {r} ip -> PlanName -> (0 d : RowsDistinct {r} q region.rowsKind)
            -> Tele (Fence {r} ip) fv -> Either PlanRefusal (Prepared {r} ip region.output)
finishRegion seeding region sqlParts next d laid =
  case partitionFences seeding next region laid of
    FenceRefused (UnpushedBarrierImport idx) => case importRelAt idx of
      Found rel => Left (ImportSeekUnindexed rel)
      Missing => Left (FenceUnbuilt (UnpushedBarrierImport idx))
    FenceRefused why => Left (FenceUnbuilt why)
    Fenced p kind out =>
      Right (MkPrepared (MkArmInput (MkPlanName (next.planNumber + toB32 p.fenceCount))
                                    (ProblemBody (MkProblemInput p out sqlParts (replace {p = RowsDistinct {r} q} (sym kind) d)))))
  where
    firstBarriered : Lookup QualName
    firstBarriered = firstFound (\rr => case rr.source of
      ImportView _ rel _ _ Barriered => if any (\a => not (isNone a.needs)) (neToList rr.accesses) then Found rel else Missing
      _ => Missing) (toList region.rels)

    importRelAt : Nat -> Lookup QualName
    importRelAt idx = case finBelow (S w) idx of
      Found f => case (index f region.rels).source of
        ImportView _ rel _ _ _ => Found rel
        _ => firstBarriered
      Missing => firstBarriered

||| A region's head over its rows and its marks': the marks' rows `mctx` above the region's (mark j row j), each mark's
||| test over the region's rows, and the head's terms. A head of no mark is its terms over the region's rows.
||| A mark's test over a region's rows: a test its select list reads by a keyed probe, or a closed side (reading no row
||| of the region) at its inner region, a statement of its own (planRel's closedSides) read as its statement's shared test.
public export
data MarkTest : List (Heading r) -> Type where
  MarkSeeks : RawTest {r} out -> MarkTest out
  MarkClosed : (region : Nat) -> MarkTest {r} out

||| A mark's test read through a substitution of its region's rows.
substMark : Subst {r} xs ys -> MarkTest {r} xs -> MarkTest ys
substMark s (MarkSeeks t) = MarkSeeks (substTest s t)
substMark _ (MarkClosed g) = MarkClosed g

public export
record MarkedProj {0 r : Roster} (out : List (Heading r)) (hd : Heading r) where
  constructor MkMarkedProj
  mctx : List (Heading r)
  marks : List (MarkTest {r} out)
  proj : Proj {r} (mctx ++ out) (attributes hd)

||| A head of no mark.
plainProj : Proj {r} out (attributes hd) -> MarkedProj {r} out hd
plainProj p = MkMarkedProj [] [] p

||| A mark as its select list prints it, under occurrence `occ`: a test of one relation (its inner side's one atom over a
||| local or imported table, nesting no test), read by its planned index seek (or imported barrier view seek/declared scan)
||| in its region (RawTest.region), bound by the region's row or parameters alone (inside its SubPlan the region's
||| columns are parameters), as a constant probe's is: one index probe per row its select list prints it for, O(log n).
||| Its `TableSeek ip rel` is carried in `MarkBySeek` so `Plan.Catalogue.markOccurrence` records it as a use of its index
||| and the index plan's fixed point retains the index; a missing seek is `SeekNotPlanned` (internal compiler error). A
||| test of any other inner side is not planned yet.
markPrintOf : ProbeIndex {s} ip -> PlanInputs {r} {s} ip -> (base : Nat) -> List InnerRegionSize -> (n : Nat) -> (i : Nat) -> OccId -> RawTest {r} out -> Either PlanRefusal (MarkPrint {r} ip out)
markPrintOf pidx inp base sizes n i occ (MkRawTest _ [h] (InnerLast (InnerTable rel _) InnerNone) _ conj [] reg) =
  let names = map (\a => catAttribute inp.catalogue a.attributeName) h.attributes in
  case lookupMap rel inp.imports of
    Found impTarget =>
      map (\rd => OfImport (MkImportMark {own = h} occ rel impTarget.view names rd conj impTarget.barrier))
          (importReadFor inp.scans rel i impTarget (boundOfRow0 conj))
    Missing => case indexList (pred reg) sizes of
      Missing => Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))
      Found ir => case evalInnerSize ir of
        Left why => Left why
        Right Nothing => Left RegionUnclosed
        Right (Just sz) => case sz.seekRows 0 of
          Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))
          Found visits =>
            let tbl = catTable inp.catalogue rel in
            case tableAccessesWith {fv = 0} {tbl = tbl} pidx inp (base + reg) 0 False visits [] id 0 rel occ (filtersSeek (S n) n 1 conj 0) [] SortAsc noSeekPins (\_, _ => NeedsEquality) of
              Left why => Left why
              Right (MkDraftAccess (IndexScan seek) _ _ _ _ _ :: _) => Right (Seeks (MkSeekMark {own = h} occ rel tbl names seek conj))
              Right (MkDraftAccess (WholeScan _) _ _ _ _ _ :: MkDraftAccess (IndexScan seek) _ _ _ _ _ :: _) => Right (Seeks (MkSeekMark {own = h} occ rel tbl names seek conj))
              Right _ => Left (SeekNotPlanned i)
markPrintOf _ _ _ _ _ _ _ _ = Left (FormNotPlanned ExistenceOverOtherTerm)

||| One conjunct of a positioned page's read as its rank index reads it: a scope column bound by equality, or the
||| order's leading column bounded from below (FromBound: the rows before the range, those the bound's Count counts) or
||| from above (UpToBound: the rows up to the range's end, those the bound's Count counts), each by a term of no column.
data RangeClause : (0 r : Roster) -> Type where
  ScopeBinding : Nat -> Spell r -> RangeClause r
  FromBound : RankBound -> Spell r -> RangeClause r
  UpToBound : RankBound -> Spell r -> RangeClause r

||| A rank index's Select of a positioned page's position, run once: `SELECT l__<occ>.c__0, … FROM select(args) AS
||| l__<occ>(c__0, …)`, the order's `width` columns of the row at the position (Ddl.Function.rankResult's names), aliased
||| by the anchored occurrence's number in the lowering's alias class, which no plan's alias is.
rankSelectRow : OccId -> QualIdent -> List (SqlExpr a NotNull) -> Nat -> SelectStmt a
rankSelectRow occ fn args width =
  let al = spell (LowerAlias occ.occNumber)
      cols = map (\j => spell (FenceColumn (cast j))) (natsBelow width)
      items = map (\c => SelectExpr (ECol al c) DerivedLabel) cols
  in MkSelectStmt []
       (BodySingle (MkSelectCore SelectAll
         (case items of
            (i :: is) => i ::: is
            [] => SelectStar ::: [])
         [FromInstalled (Named fn) args al (FnCols cols)] NoWhere [] NoHaving))
       [] NoLimit NoOffset

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection. A region whose atoms and tests read no
||| relation (its tests each a constant probe or test) is one row (ConstRow), never a join problem: a rule alone, beside
||| its tests, or a union's arm.
planRegionOf :
  {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> Facts q at -> (hd : (Heading r)) -> Atoms renv cenv out0 -> Laterals renv cenv out0 out -> List (Expr out TyBool)
  -> MarkedProj out hd -> SetOrBag -> Want WantedKey -> (RowLimit r) -> List InnerRegionSize -> List (RawTest out) -> List (TestKind, Nat) -> FencedSpecs {r} out -> Anchor -> Either PlanRefusal (Prepared ip hd)
planRegionOf {r} pidx rm inp base facts hd atoms lats sel mp sob want limit sizes tests closedTests fencedSpecs anchor =
  let -- each read with how its relation's rows are counted: an atom through the closure, a correlated set by the
      -- visits its relation's one access states
      memberReads = map (\ra => (fst ra, AtomMember {q} {at} (snd ra))) (atomReadsAt atoms (atomsAt atoms))
                    ++ map (\rd => (rd, SetMember)) (latReads (length (atomReads atoms)) lats)
      reads = map fst memberReads
      n = length reads
   in     let occOf = \i => MkOccId (inp.firstFree + toB32 i)
              -- the tests' occurrences after the region's, then the marks'
              markBase = n + testsOccurrences tests
              next = MkPlanName (inp.firstFree + toB32 (markBase + length mp.marks))
              conjs = concatMap conjuncts sel
              classified = zip (natsBelow (length conjs)) conjs
              locals = concatMap (localOf n) classified
              crossing = concatMap (\(_, c) => case atomsReadBy n (exprMask c) of { (_ :: _ :: _) => [(c, atomsReadBy n (exprMask c))]; _ => [] }) classified
              -- build all base-atom draft relations first (no lateral fence dependency), then lay laterals
              -- incrementally using `draftPinLevels` so each lateral sees the exact `PinLevel` of its providers
              baseMemberReads = map (\ra => (fst ra, AtomMember {q} {at} (snd ra))) (atomReadsAt atoms (atomsAt atoms))
              keyedSet = keyedAtomsInRegion pidx base (zip (natsBelow (length reads)) reads)
              latsList = latReads (length baseMemberReads) lats
              allEarlier = zip (natsBelow n) (map (namesOf inp.catalogue) reads)
           in case (traverseE (\(i, (rd, _)) => relOf facts (MkLetFences Lin []) n reads keyedSet locals crossing occOf (i, rd))
                              (zip (natsBelow (length baseMemberReads)) baseMemberReads), lateralVisits) of
             (Left why, _) => Left why
             (_, Left why) => Left why
             (Right atomDrafts, Right latVis) =>
               let lateralItems = mapMaybe (\((i, rd), vis) => case rd of
                                    LateralRead k _ p reg rh =>
                                      Just (MkLatItem i (atomsReadBy k (projMask p)) reg rh
                                             (projSpells rm inp.catalogue k occOf (zip (natsBelow k) (map (namesOf inp.catalogue) (take k reads))) p)
                                             vis)
                                    _ => Nothing) (zip (zip (map (length baseMemberReads +) (natsBelow (length latsList))) latsList) latVis) in
               case lateralFences inp next occOf (MkLetFences Lin []) atomDrafts next.planNumber NoLatReplan lateralItems of
                 Left why => Left why
                 Right (MkLatLaid lf1 rels nextAfterLat latReplanned) =>
                   let counted = zipWith (\dr, (_, count) => (dr, countOf count dr)) rels memberReads
                       columnsOf = zipWith (\i, rr => (i, map snd rr.columns)) (natsBelow (length rels)) rels
                       spellOf = termSpell rm inp.catalogue n occOf columnsOf
                       edges = concatMap (edgeOf n rels spellOf) classified
                       constants = constantsOf n spellOf classified
                       predLocals = map (\l => (MkPredRef (fst l) (Condition (spellOf (fst (snd l)))), snd (snd l))) locals in
                   case wantOf rels of
                     Left why => Left why
                     Right want =>
                       case (addTests pidx rm inp lf1 base sizes n occOf columnsOf (length conjs) (length rels) tests, traverseE (closedProbe inp.closed) closedTests) of
                         (Left why, _) => Left why
                         (_, Left why) => Left why
                         (Right (added0, took), Right shut) =>
                           let added = { probes $= (++ shut) } added0
                               regLvl = case inp.seeding of
                                 DefaultSeeding => const PinDyn
                                 PinSeeding env => draftPinLevels env lf1.fences (rels ++ added.rels)
                               nextForFenced = case latReplanned of { ReplannedLat => MkPlanName nextAfterLat; NoLatReplan => next }
                               startFreeFenced = case latReplanned of { ReplannedLat => nextAfterLat; NoLatReplan => next.planNumber + toB32 lf1.count } in
                           case fencedTestFences rm inp regLvl nextForFenced startFreeFenced n occOf allEarlier lf1 fencedSpecs of
                             Left why => Left why
                             Right (MkLaidFences lf liftFrom fencedRels fencedEdgeSpecs finishNext) =>
                               let usedMarks = projMask mp.proj in
                               case traverseE (\(j, m) => map (MkPair j) (case m of { MarkSeeks t => markPrintOf pidx inp base sizes n (markBase + j) (occOf (markBase + j)) t; MarkClosed g => case closedAt g inp.closed of { Found (TestedSide _ t) => Right (OfShared (sharedCteName t)); _ => Left (FormNotPlanned ExistenceOverOtherTerm) } })) (filter (\(j, _) => maskHas usedMarks j) (zip (natsBelow (length mp.marks)) mp.marks)) >>= (\prints => selectList rm inp.catalogue n occOf columnsOf hd mp.mctx prints mp.proj) of
                                 Left why => Left why
                                 Right (select, marked) =>
                                   let sqlParts = MkRegionSql (existenceSelect inp.multiplicity select) marked
                                       counted2 = map (\(dr, cnt) => (liftDraftRel liftFrom dr, cnt)) counted
                                       addedRels2 = map (liftDraftRel liftFrom) added.rels
                                       baseFenced = length counted2 + length addedRels2
                                       allMembers = counted2 ++ map (\dr => (dr, BySeeks (seeksOf dr.accesses))) addedRels2
                                                    ++ map (\dr => (dr, ByVisits (atMost 1))) fencedRels
                                       allEdges = edges ++ added.edges
                                       allTestedEdges = zipWith (\(jt, provs), j => (jt, provs, baseFenced + j)) fencedEdgeSpecs (natsBelow (length fencedEdgeSpecs))
                                       allConstants = constants ++ added.constants
                                    in case map (predLocals ++) (anchorLocal took.pred occOf columnsOf) of
                                     Left why => Left why
                                     Right ls => case allMembers of
                                      -- a row: its probes and marks each a key seek or a shared test, read by name, no fence
                                      [] => Right (MkPrepared (MkArmInput finishNext (RowBody (MkConstRow sqlParts allConstants added.probes limit (projDynPin rm (length mp.mctx + n) mp.proj)))))
                                      (d :: ds) => case boundCols allMembers >>= (\bound => regionAtWidth d ds allEdges allTestedEdges (bound ++ added.fixed) ls want) of
                                       Left why => Left why
                                       Right (_ ** pl) => case (inp.multiplicity, limit, sob) of
                                         -- inside an existence test (no LIMIT), SetHead deduplication does not affect whether
                                         -- a row exists (BagTheory semijoinSupport/antijoinSupport); dropping it avoids
                                         -- trapping SELECT DISTINCT inside an OFFSET 0 barrier.
                                         (ExistenceBagRows, AllRows, _) =>
                                               finishRegion {q} inp.seeding (MkJoinRegion hd (rowsIn pl.counted) pl.rels pl.edges pl.locals allConstants added.probes pl.want limit BagRows)
                                             sqlParts finishNext RowsMayRepeat lf.fences
                                         (_, _, BagHead) =>
                                               finishRegion {q} inp.seeding (MkJoinRegion hd (rowsIn pl.counted) pl.rels pl.edges pl.locals allConstants added.probes pl.want limit BagRows)
                                             sqlParts finishNext RowsMayRepeat lf.fences
                                         (_, _, SetHead) =>
                                           -- the region's own head (the closure's) when no test reads it through a binding
                                           case headTermsOf mp of
                                            Missing =>
                                               finishRegion {q} inp.seeding (MkJoinRegion hd (rowsIn pl.counted) pl.rels pl.edges pl.locals allConstants added.probes pl.want limit DedupedRows)
                                                 sqlParts finishNext RowsDeduped lf.fences
                                            Found terms => case uniqueOutput facts terms of
                                             NotUnique _ =>
                                               finishRegion {q} inp.seeding (MkJoinRegion hd (rowsIn pl.counted) pl.rels pl.edges pl.locals allConstants added.probes pl.want limit DedupedRows)
                                                 sqlParts finishNext RowsDeduped lf.fences
                                             IsUnique u =>
                                               finishRegion {q} inp.seeding (MkJoinRegion hd (rowsIn pl.counted) pl.rels pl.edges pl.locals allConstants added.probes pl.want limit SetRows)
                                                 sqlParts finishNext (RowsAreDistinct (MkDistinctProof _ _ _ u)) lf.fences
  where
    -- the columns of the region's atoms the closure fixes: a constant, a parameter, a claim or an outer row's column
    -- holds their class (Analysis.Closure's bound classes). Each atom's relation states a column for each of the
    -- atom's: one it lacks is an internal error.
    boundCols : List (DraftRel {r} ip fv, Counted {r} q at) -> Either PlanRefusal (List DraftCol)
    boundCols ms = map concat (traverseE memberFixed (zip (natsBelow (length ms)) ms))
      where
        memberFixed : (Nat, (DraftRel {r} ip fv, Counted {r} q at)) -> Either PlanRefusal (List DraftCol)
        memberFixed (i, (rr, ByClosure a)) =
          traverseE (\j => case indexList j rr.columns of
                            Found (occ, ident) => Right (MkDraftCol i occ ident)
                            Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))))
                    (map fst (filter (\jc => elem (snd jc) (boundClassesOf facts))
                                     (zip (natsBelow (length (columnClasses facts a))) (columnClasses facts a))))
        memberFixed (_, (_, ByVisits _)) = Right []
        memberFixed (_, (_, BySeeks _)) = Right []

    atomCount : Nat
    atomCount = length (atomReads atoms)

    -- the region's rows: its atoms', then its correlated sets'
    rowCount : Nat
    rowCount = atomCount + length (latReads atomCount lats)

    -- each correlated set's rows for one row of its region, at most, in the region's order
    lateralVisits : Either PlanRefusal (List CardBound)
    lateralVisits = boundsOf lats
      where
        boundsOf : Laterals {r} renv cenv o o' -> Either PlanRefusal (List CardBound)
        boundsOf NoLaterals = Right []
        boundsOf (Lateral rest _ _ reg _ rg) = [| boundsOf rest ++ map (\v => [v]) (termBound sizes reg rg) |]

    -- The head's terms among the region's: each output a plain column of an atom, read off the atom's columns (an
    -- existence test filters the region's rows and adds none, so the region's own facts decide whether they are a key).
    -- A head read through a binding with a term that is no plain column is not known to be a key: Missing, and the
    -- statement deduplicates.
    headOf : Nat -> Proj {r} out fs -> Lookup (List (RegionTerm q at))
    headOf k p = columnTerms p
      where
        columnTerm : (Nat, Nat) -> Lookup (RegionTerm q at)
        columnTerm (row, col) = if row < k
          then case atomAt facts (minus k (S row)) of
                 Found a => indexList col (atomColumns a)
                 Missing => Missing
          else Missing
        columnTerms : Proj {r} ctx gs -> Lookup (List (RegionTerm q at))
        columnTerms ProjNil = Found []
        columnTerms (ProjCons e rest) = case plainCols e of
          [rc] => case (columnTerm rc, columnTerms rest) of
            (Found t, Found ts) => Found (t :: ts)
            _ => Missing
          _ => Missing

    -- The head's terms among the region's where they are known: the region's own head, a head of no test and no mark;
    -- one read through a binding of tests, headOf; a marked one, its columns that read no mark (a mark is a function of
    -- its row, so a key among them keeps the marked rows distinct), Missing where another term reads no mark.
    headTermsOf : MarkedProj {r} out hd -> Lookup (List (RegionTerm q at))
    headTermsOf (MkMarkedProj [] _ p) = if isNil tests && rowCount == atomCount then Found (headTerms facts) else headOf rowCount p
    headTermsOf (MkMarkedProj mctx _ p) = markedHeadOf (length mctx) rowCount p
      where
        markedHeadOf : Nat -> Nat -> Proj {r} ctx gs -> Lookup (List (RegionTerm q at))
        markedHeadOf _ _ ProjNil = Found []
        markedHeadOf km k (ProjCons e rest) = case (plainCols e, markedHeadOf km k rest) of
          (_, Missing) => Missing
          ([(row, col)], Found ts) =>
            if row < km then Found ts
            else if minus row km < k then (case atomAt facts (minus k (S (minus row km))) of
                   Found a => mapLookup (:: ts) (indexList col (atomColumns a))
                   Missing => Missing)
            else Missing
          (_, Found ts) => if maskReadsBelow km (exprMask e) then Found ts else Missing

    -- The rows of the region's relations `s` for one binding of `p`, each counted as its member says (Counted): the
    -- closure's atoms through the closure, given the classes of `p`'s atoms; each correlated set by its visits; and
    -- each relation an existence test adds by its own seeks given what `p`, the region's other relations of `s` and the
    -- tests before it bind: the least visits of an access whose needs those hold, and the stored table's rows (N) where
    -- none does. Every member of `s` has its count, so none is counted as no rows.
    rowsIn : {w : Nat} -> Vect w (Counted {r} q at) -> RelSet w -> RelSet w -> CardBound
    rowsIn counted s p =
      let ms = map (\i => (finToNat i, index i counted)) (members s)
          given = map (\i => (finToNat i, index i counted)) (members p)
          atomsBound = boundOf inp.sizes facts (concatMap closureAtom ms)
                         (classesOf (concatMap (columnClasses facts) (concatMap closureAtom given)))
          setsBound = foldl boundProduct (atMost 1) (concatMap visitsOf ms)
          known = map fst given ++ concatMap untested ms
       in boundProduct (boundProduct atomsBound setsBound) (testsBound known (concatMap tested ms))
      where
        closureAtom : (Nat, Counted {r} q at) -> List (AtomAt {r} q at)
        closureAtom (_, ByClosure a) = [a]
        closureAtom (_, ByVisits _) = []
        closureAtom (_, BySeeks _) = []
        visitsOf : (Nat, Counted {r} q at) -> List CardBound
        visitsOf (_, ByVisits v) = [v]
        visitsOf (_, ByClosure _) = []
        visitsOf (_, BySeeks _) = []
        tested : (Nat, Counted {r} q at) -> List (Nat, NonEmpty (List Nat, CardBound))
        tested (t, BySeeks accs) = [(t, accs)]
        tested (_, ByClosure _) = []
        tested (_, ByVisits _) = []
        untested : (Nat, Counted {r} q at) -> List Nat
        untested (_, BySeeks _) = []
        untested (i, ByClosure _) = [i]
        untested (i, ByVisits _) = [i]
        wholeTable : CardBound
        wholeTable = MkCardBound 1 [] exponentOne
        least : List CardBound -> CardBound
        least [] = wholeTable
        least (b :: bs) = foldl (\x, y => if compareBound y x == LT then y else x) b bs
        testsBound : List Nat -> List (Nat, NonEmpty (List Nat, CardBound)) -> CardBound
        testsBound _ [] = atMost 1
        testsBound known ((t, accs) :: ts) =
          let usable = map snd (filter (\(needs, _) => all (\x => elem x known) needs) (neToList accs))
           in boundProduct (least usable) (testsBound (t :: known) ts)


    -- A conjunct over one atom: its ordinal, the conjunct and the atom.
    localOf : Nat -> (Nat, Expr {r} out TyBool) -> List (Nat, Expr {r} out TyBool, Nat)
    localOf n (k, c) = case atomsReadBy n (exprMask c) of
      [i] => [(k, c, i)]
      _ => []

    constantsOf : Nat -> (Expr {r} out TyBool -> (Spell r)) -> List (Nat, Expr {r} out TyBool) -> List (ConstPred r)
    constantsOf n sp kcs = map (\kc => Holding (MkPredRef (fst kc) (Condition (sp (snd kc))))) (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

    colRefAt : List (DraftRel {r} ip fv) -> Nat -> Nat -> Lookup DraftCol
    colRefAt rels atom col = case indexList atom rels of
      Found rr => case indexList col rr.columns of
        Found (occ, ident) => Found (MkDraftCol atom occ ident)
        Missing => Missing
      Missing => Missing

    -- The direction atom `i`'s scans read their index in: backward where the region wants every key a column of it
    -- and the first descending (its ordered index, which stores each key running against the first descending, read
    -- from its end: the order with no sort), forward otherwise.
    atomDir : Nat -> SortDir
    atomDir i = case want of
      Wants ks@(ColumnKey _ _ _ Desc :: _) => if all onAtom ks then SortDesc else SortAsc
      _ => SortAsc
      where
        onAtom : WantedKey -> Bool
        onAtom (ColumnKey a _ _ _) = toNat a == i
        onAtom _ = False

    -- The anchor's columns on atom `i`, in the order's order: none off its atom.
    anchorCols : Nat -> List Bits32
    anchorCols i = case anchor of
      AnchorOn a cs _ => if a == i then forget cs else []
      AnchorArm a cs _ _ _ => if a == i then forget cs else []
      NoAnchor => []


    -- A positioned page's anchor (AtPosition): the order's columns as one row at or past (ascending; at or before,
    -- descending) the row the rank index's Select finds at the page's position, called with the terms the region binds
    -- its scope's columns to, once, as an InitPlan, so the atom's index seeks from that row. The region is the rank
    -- index's whole read: its one atom, no test, no mark, and every conjunct an equality of a scope column with a term
    -- of no column; any other condition keeps rows no count holds, so a position past them is read only by reading them.
    positionedAnchor : (Nat -> OccId) -> List (Nat, List SqlIdent) -> OccId -> List SqlIdent -> List1 Bits32 -> Grizzle.Logical.Rel.Direction
                    -> RankAt -> Either PlanRefusal (PredSpell r)
    positionedAnchor occOf columnsOf occ names cs dir rk =
      let n = length (atomReads atoms) in
      if n /= 1 then Left (PositionedNotBounded PositionedJoin)
      else if not (isNil tests) || not (isNil mp.marks) then Left (PositionedNotBounded PositionedResidual)
      else case traverseE (clauseOf n) (concatMap conjuncts sel) of
        Left why => Left why
        Right clauses =>
          let pairs : List (Nat, Spell r) = concatMap (\cl => case cl of { ScopeBinding c t => [(c, t)]; _ => [] }) clauses
              froms : List (RankBound, Spell r) = concatMap (\cl => case cl of { FromBound b t => [(b, t)]; _ => [] }) clauses
              upTos : List (RankBound, Spell r) = concatMap (\cl => case cl of { UpToBound b t => [(b, t)]; _ => [] }) clauses in
          if length pairs /= length rk.scope || length froms > 1 || length upTos > 1 then Left (PositionedNotBounded PositionedResidual)
          else case traverseE (\c => case lookup c pairs of { Just t => Right t; Nothing => Left (PositionedNotBounded PositionedResidual) }) rk.scope of
            Left why => Left why
            Right terms => Right (anchorOf terms froms upTos)
      where
        -- a bound of the leading column, the column on the left: >= and > bound the range from below, < and <= from
        -- above; with the column on the right, flipped
        boundOf : CmpOp -> Bool -> Spell r -> Either PlanRefusal (RangeClause r)
        boundOf CmpGe True t = Right (FromBound Below t)
        boundOf CmpGt True t = Right (FromBound AtOrBelow t)
        boundOf CmpLt True t = Right (UpToBound Below t)
        boundOf CmpLe True t = Right (UpToBound AtOrBelow t)
        boundOf CmpLe False t = Right (FromBound Below t)
        boundOf CmpLt False t = Right (FromBound AtOrBelow t)
        boundOf CmpGt False t = Right (UpToBound Below t)
        boundOf CmpGe False t = Right (UpToBound AtOrBelow t)
        boundOf _ _ _ = Left (PositionedNotBounded PositionedResidual)
        -- each conjunct: a scope column bound by equality, or the order's leading column bounded by a range, each by a
        -- term of no column; anything else keeps rows no count holds
        clauseOf : Nat -> Expr {r} out TyBool -> Either PlanRefusal (RangeClause r)
        clauseOf k (EApply (FnCompare op _) (ArgCons x (ArgCons y ArgNil))) =
          let lead = cast {to = Nat} (head cs) in
          case (plainCols x, isNil (atomsReadBy k (exprMask y)), plainCols y, isNil (atomsReadBy k (exprMask x))) of
            ([(_, c)], True, _, _) => case op of
              CmpEq => Right (ScopeBinding c (termSpell rm inp.catalogue k occOf columnsOf y))
              _ => if c == lead then boundOf op True (termSpell rm inp.catalogue k occOf columnsOf y) else Left (PositionedNotBounded PositionedResidual)
            (_, _, [(_, c)], True) => case op of
              CmpEq => Right (ScopeBinding c (termSpell rm inp.catalogue k occOf columnsOf x))
              _ => if c == lead then boundOf op False (termSpell rm inp.catalogue k occOf columnsOf x) else Left (PositionedNotBounded PositionedResidual)
            _ => Left (PositionedNotBounded PositionedResidual)
        clauseOf _ _ = Left (PositionedNotBounded PositionedResidual)
        -- the anchor: the order's columns at or past the row at the page's position, its position within the range
        -- (ascending: after the rows below its start, the start bound's Count; descending: counted down from the range's
        -- last row, the end bound's Count less one, read by the ascending Select)
        anchorOf : List (Spell r) -> List (RankBound, Spell r) -> List (RankBound, Spell r) -> PredSpell r
        anchorOf terms froms upTos =
          let side = case dir of
                       Asc => AtOrAfter
                       Desc => AtOrBefore
          in RowAtOrPast side [(occ, names)] (\st, cols =>
               andThen (gatherAll (\c => cols occ (toNat c)) (forget cs)) (\lhs =>
               andThen (gatherAll (\t => t.spelling st cols) terms) (\args =>
               andThen (st.stmtPageParam PagePosition) (\pos =>
               andThen (positionOf st cols args pos) (\(fn, at) =>
               let found = rankSelectRow occ fn (args ++ [at]) (length (forget cs)) in
               case lhs of
                 (l :: ls) => Done (l ::: ls, found)
                 [] => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation)))))))
          where
            countOf : {0 a : Nat} -> RankBound -> List (SqlExpr a NotNull) -> SqlExpr a NotNull -> SqlExpr a NotNull
            countOf Below args b = EFnCall (Installed (Named rk.countBelow)) (args ++ [b])
            countOf AtOrBelow args b = EFnCall (Installed (Named rk.countAtOrBelow)) (args ++ [b])
            positionOf : {0 a : Nat} -> (StatementSpelling r) a -> (OccId -> Nat -> Outcome (SqlExpr a NotNull)) -> List (SqlExpr a NotNull) -> SqlExpr a NotNull
                      -> Outcome (QualIdent, SqlExpr a NotNull)
            positionOf st cols args pos = case (dir, froms, upTos) of
              (Asc, [(b, t)], _) => mapOutcome (\e => (rk.select, EBinOp OpAdd pos (countOf b args e))) (t.spelling st cols)
              (Desc, _, [(b, t)]) => mapOutcome (\e => (rk.selectAsc, EBinOp OpSub (EBinOp OpSub (countOf b args e) (ELit (LitInt 1))) pos)) (t.spelling st cols)
              _ => Done (rk.select, pos)

    atomHeading : AtomRead r -> Lookup (Heading r)
    atomHeading (TableRead (MkRelRef _ h _ _)) = Found h
    atomHeading (RowsRead _ h) = Found h
    atomHeading (ValuesRead h _) = Found h
    atomHeading (LetRead _ h) = Found h
    atomHeading _ = Missing

    -- The anchor as predicate(s) of its atom (ordinals from `ord`, after the region's conjuncts and tests): one row
    -- past the anchor's parts for a uniform direction, or prefix equalities plus strict run comparison for one arm of
    -- a mixed-direction keyset anchor.
    anchorLocal : Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Either PlanRefusal (List ((PredRef r), Nat))
    anchorLocal ord occOf columnsOf = case anchor of
      NoAnchor => Right []
      AnchorOn a cs dir => case (indexList a (atomReads atoms), mapLookup snd (indexList a columnsOf)) of
        (Found rd, Found names) =>
          case (inp.page, rd) of
            (AtPosition rk, TableRead (MkRelRef _ _ _ _)) => map (\sp => [(MkPredRef ord sp, a)]) (positionedAnchor occOf columnsOf (occOf a) names cs dir rk)
            (AtPosition _, _) => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))
            (_, _) => case atomHeading rd of
              Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))
              Found h =>
                let occ = occOf a
                    op = case dir of
                           Asc => OpGt
                           Desc => OpLt
                    parts = zip (natsBelow (length (forget cs))) (forget cs)
                    partOf : {0 ar : Nat} -> (StatementSpelling r) ar -> (Nat, Bits32) -> Outcome (SqlExpr ar NotNull)
                    partOf st (j, c) = case indexList (toNat c) h.attributes of
                      Found at => st.stmtPageParam (AnchorPart j at.attributeTy)
                      Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
                    spell = MkSpell [(occ, names)] (\st, cols =>
                              andThen (gatherAll (\c => cols occ (toNat c)) (forget cs)) (\lhs =>
                              andThen (gatherAll (partOf st) parts) (\rhs =>
                              case (lhs, rhs) of
                                ([l], [rg]) => Done (EBinOp op l rg)
                                (l :: ls, rg :: rs) => Done (EBinOp op (ERow (l ::: ls)) (ERow (rg ::: rs)))
                                _ => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation)))))
                 in Right [(MkPredRef ord (Condition spell), a)]
        _ => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))
      AnchorArm a _ eqs strict strictDir => case (mapLookup atomHeading (indexList a (atomReads atoms)), mapLookup snd (indexList a columnsOf)) of
        (Found (Found h), Found names) =>
          let occ = occOf a
              partOf : {0 ar : Nat} -> (StatementSpelling r) ar -> (Nat, Bits32) -> Outcome (SqlExpr ar NotNull)
              partOf st (j, c) = case indexList (toNat c) h.attributes of
                Found at => st.stmtPageParam (AnchorPart j at.attributeTy)
                Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
              eqPred : Nat -> (Nat, Bits32) -> (PredRef r, Nat)
              eqPred k (j, c) =
                let sp = MkSpell [(occ, names)] (\st, cols =>
                           andThen (cols occ (toNat c)) (\lhs =>
                           mapOutcome (EBinOp OpEq lhs) (partOf st (j, c))))
                in (MkPredRef k (Condition sp), a)
              strictOp = case strictDir of
                           Asc => OpGt
                           Desc => OpLt
              strictSpell = MkSpell [(occ, names)] (\st, cols =>
                              andThen (gatherAll (\jc => cols occ (toNat (snd jc))) (forget strict)) (\lhs =>
                              andThen (gatherAll (partOf st) (forget strict)) (\rhs =>
                              case (lhs, rhs) of
                                ([l], [rg]) => Done (EBinOp strictOp l rg)
                                (l :: ls, rg :: rs) => Done (EBinOp strictOp (ERow (l ::: ls)) (ERow (rg ::: rs)))
                                _ => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) WholeInstallation)))))
              eqPreds = zipWith eqPred (map (ord +) (natsBelow (length eqs))) eqs
              strictPred = (MkPredRef (ord + length eqs) (Condition strictSpell), a)
          in Right (eqPreds ++ [strictPred])
        _ => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))

    -- The region's wanted order (Analysis.Closure's): each column key its atom's column, each computed key its output
    -- column's label (sorted by, never delivered by a scan); an order key no plan orders by is not planned.
    wantOf : List (DraftRel {r} ip fv) -> Either PlanRefusal (List (DraftKey, SortDir))
    wantOf rels = case want of
      WantUnplanned KeyNotOutputColumn => Left (FormNotPlanned OrderKeyNotOutput)
      WantUnplanned KeyOverCorrelationRow => Left (FormNotPlanned OrderKeyOverCorrelation)
      Wants ks => traverseE draftKey ks
      where
        sortDir : Grizzle.Logical.Rel.Direction -> SortDir
        sortDir Asc = SortAsc
        sortDir Desc = SortDesc
        draftKey : WantedKey -> Either PlanRefusal (DraftKey, SortDir)
        draftKey (ColumnKey a c o d) = case (colRefAt rels (toNat a) (toNat c), indexList o hd.attributes) of
          (Found col, Found at) => Right (DraftColumn col (columnIdent at.attributeName), sortDir d)
          (Missing, _) => Left (FormNotPlanned OrderKeyPastColumns)
          (_, Missing) => Left (TermBroken (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation)))
        draftKey (ComputedKey _ o d) = case indexList o hd.attributes of
          Found at => Right (DraftOutput (columnIdent at.attributeName), sortDir d)
          Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation)))

    ||| A conjunct over two or more atoms as an inner edge: its last atom on the right, the others on the left; an
    ||| equality of one left and one right column its hashable and mergeable key (btree equality is both).
    edgeOf : Nat -> List (DraftRel {r} ip fv) -> (Expr {r} out TyBool -> (Spell r)) -> (Nat, Expr {r} out TyBool) -> List (DraftEdge {r})
    edgeOf n rels sp (k, c) = case atomsReadBy n (exprMask c) of
      (a :: b :: rest) =>
        let lastAtom = last (b ::: rest)
            right = lastAtom ::: []
            left = a ::: init (b ::: rest)
            keyPairs = case columnEquality c of
                         Found ((r1, c1), (r2, c2)) =>
                           let a1 = minus n (S r1)
                               a2 = minus n (S r2)
                            in if andB (r1 < n) (r2 < n)
                                 then case (colRefAt rels a1 c1, colRefAt rels a2 c2) of
                                        (Found x, Found y) => if a2 == lastAtom then [(x, y)] else [(y, x)]
                                        _ => []
                                 else []
                         Missing => []
            keyed = not (isNil keyPairs)
         in [MkDraftEdge JoinInner left right (MkPredRef k (Condition (sp c))) keyPairs keyed WholeRegion]
      _ => []

    relOf : Facts {r} q at -> (lf : LetFences {r} ip) -> Nat -> List (AtomRead r) -> List Nat -> List (Nat, Expr {r} out TyBool, Nat) -> List (Expr {r} out TyBool, List Nat) -> (Nat -> OccId) ->
            (Nat, (AtomRead r)) -> Either PlanRefusal (DraftRel {r} ip lf.count)
    relOf f _ n reads keyedSet locals crossing occOf (i, TableRead (MkRelRef rel h _ _)) =
      let occ = occOf i in
      case lookupMap rel inp.imports of
        Found t =>
          let visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
              fixed = (case atomAt f i of
                        Found ai => fixedColumns f [] ai
                        Missing => [])
              impPins = case atomAt f i of
                          Found ai => factsSeekPins rm f ai
                          Missing => noSeekPins
              cols = map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes
              leadingPrefix : List Bits32 -> List Bits32 -> List Bits32
              leadingPrefix kcs cs = takeWhile (\col => elem col cs) kcs
              perProbe : List Bits32 -> CardBound
              perProbe fx = case atomAt f i of
                              Found ai => seekVisits inp.sizes f ai fx
                              Missing => visits
              ownPin : List Bits32 -> List Bits32 -> AccessPin
              ownPin kcs fx =
                foldl (\acc, col => combineAccessPin acc (impPins.eqPin col)) NoPin (leadingPrefix kcs fx)
              draft : Nat -> AccessPin -> ImportRead rel -> Either PlanRefusal (DraftRel {r} ip fv)
              draft eqs pin rd = Right (MkDraftRel (ImportView occ rel t.view rd t.barrier) h cols (MkNonEmpty (MkDraftAccess (ViewScan eqs) [] NeedsEquality visits [] pin) []))
              -- each other atom whose row binds what `bound` needs of the import, with the columns it fixes: for a
              -- `Barrierless` import PG pulls up the view so join keys push directly into the publisher's index via
              -- `NestedLoopPlain`; for a `Barriered` import Plan.Enumerate isolates it into a `PerRow` `LATERAL` fence
              -- (or refuses `ImportJoinUnindexed` when unfenceable).
              byAtoms : (List Bits32 -> Bool) -> List (Nat, List Bits32)
              byAtoms bound = case atomAt f i of
                Found ai => filter (\(_, cs) => bound cs)
                              (map (\o => (toNat (atomPosition o), fixedColumns f (atomProbeClasses f o) ai)) (filter (/= ai) (atomsOf f)))
                Missing => []
              draftWith : ImportRead rel -> List Bits32 -> Nat -> AccessPin -> List (Nat, List Bits32) -> Either PlanRefusal (DraftRel {r} ip fv)
              draftWith rd keyCols aloneEq pin extras =
                let alone = MkDraftAccess (ViewScan aloneEq) [] NeedsEquality visits [] pin
                    more = map (\(x, fx) => MkDraftAccess (ViewScan (length (leadingPrefix keyCols fx))) [x] NeedsEquality (perProbe fx) [] (ownPin keyCols fx)) extras in
                Right (MkDraftRel (ImportView occ rel t.view rd t.barrier) h cols (MkNonEmpty alone more))
              probed : ImportRead rel -> List Bits32 -> List (Nat, List Bits32) -> Either PlanRefusal (DraftRel {r} ip fv)
              probed rd keyCols ((b, cs) :: more) =
                let acc = \(x, fx) => MkDraftAccess (ViewScan (length (leadingPrefix keyCols fx))) [x] NeedsEquality (perProbe fx) [] (ownPin keyCols fx) in
                Right (MkDraftRel (ImportView occ rel t.view rd t.barrier) h cols (MkNonEmpty (acc (b, cs)) (map acc more)))
              probed _ _ [] = Left (ImportSeekUnindexed rel) in
          -- a read binding a prefix of the import's key seeks the publisher's key index: by its own bound columns, or
          -- with additional leading key columns bound by another atom (pushed directly when `Barrierless`, or isolated
          -- into a `PerRow` `LATERAL` fence when `Barriered`); any other scans the relation whole only under the
          -- program's declared scan of it, otherwise refusing `ImportJoinUnindexed`.
          case t.plan of
            SeeksKey ix keyCols => case keyCols of
              c :: _ =>
                let fixedPrefix = leadingPrefix keyCols fixed
                    fixedLen = length fixedPrefix
                    betterAtoms = byAtoms (\cs => length (leadingPrefix keyCols cs) > fixedLen) in
                if elem c fixed
                  then draftWith (KeyedImport ix) keyCols fixedLen (ownPin keyCols fixed) betterAtoms
                  else case byAtoms (elem c) of
                    bs@(_ :: _) => probed (KeyedImport ix) keyCols bs
                    [] => case scanDecision inp.scans rel of
                      Declared declared => draft 0 NoPin (WholeImport declared)
                      Undeclared => Left (ImportSeekUnindexed rel)
              [] => case scanDecision inp.scans rel of
                Declared declared => draft 0 NoPin (WholeImport declared)
                Undeclared => Left (ImportSeekUnindexed rel)
            -- a derived publication bound at a prefix of its key is read as its publisher planned the longest prefix
            -- bound (alone, or per row of an atom extending the prefix); one bound at none is read whole only when
            -- declared, otherwise refusing `ImportJoinUnindexed`.
            SeeksDerived wholeAdvice prefixes =>
              let nonEmptyPrefixes = filter (\p => not (isNil p.columns)) prefixes
                  fixedMatch = last' (filter (\p => all (\c => elem c fixed) p.columns) nonEmptyPrefixes)
                  fixedLen = case fixedMatch of { Just p => length p.columns; Nothing => 0 }
                  atomMatch = last' (filter (\p => length p.columns > fixedLen && not (isNil (byAtoms (\cs => all (\c => elem c cs) p.columns)))) nonEmptyPrefixes) in
              case (fixedMatch, atomMatch) of
                (Just p, Nothing) =>
                  let pin = foldl (\acc, col => combineAccessPin acc (impPins.eqPin col)) NoPin p.columns in
                  draft (length p.columns) pin (KeyedDerivedImport p.advice)
                (_, Just q) =>
                  probed (KeyedDerivedImport q.advice) q.columns (byAtoms (\cs => all (\c => elem c cs) q.columns))
                (Nothing, Nothing) => case scanDecision inp.scans rel of
                  Declared declared => draft 0 NoPin (DerivedImport wholeAdvice declared)
                  Undeclared => Left (ImportSeekUnindexed rel)
        Missing =>
          -- a non-equality conjunct of this atom alone, or of it and another atom (a join predicate filtering its rows
          -- after the read), that is no comparison of a column the seek ranges over
          let beyond = \cs, c => andB (not (isEqualityConjunct c)) (not (orderComparisonOn (minus n (S i)) cs c))
              filteredBeyond = \cs => orB (any (\l => andB (snd (snd l) == i) (beyond cs (fst (snd l)))) locals)
                                          (any (\(c, as) => andB (elem i as) (beyond cs c)) crossing)
              cols = map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes
           in case (case atomAt f i of
                      Found ai =>
                        let aloneEq = fixedColumns f [] ai
                            nKindOf : ProbeOuter -> List Bits32 -> NeedsPinKind
                            nKindOf BoundAlone _ = NeedsEquality
                            nKindOf (BoundByAtom _) eqs =
                              if any (\c => not (elem c aloneEq)) eqs then NeedsEquality else NeedsRangeOnly in
                        tableAccessesWith pidx inp base i (elem i keyedSet) (seekVisits inp.sizes f ai) [] id i rel occ filteredBeyond (anchorCols i) (atomDir i) (factsSeekPins rm f ai) nKindOf
                      Missing => Right []) of
                Left why => Left why
                Right [] => Left (SeekNotPlanned i)
                Right (a :: as) => Right (MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f _ n reads _ locals crossing occOf (i, RowsRead p h) =
      Right (arraysRel inp.catalogue (occOf i) h (OfRows p) (\st => st.stmtRowsParam (rowsKey p) h)
                       (boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses))
    -- a values list: its constants unnested as a rows parameter's arrays are, written in the statement, at most as many
    -- rows as it lists
    relOf _ _ _ _ _ _ _ occOf (i, ValuesRead h rows) =
      Right (arraysRel inp.catalogue (occOf i) h OfConstants (\_ => valuesArrays inp.catalogue h rows) (atMost (length rows)))
    -- a builtin: its call over the atoms before it (its arguments spelled over their rows, row j atom k - 1 - j), one
    -- function scan under each row of the atoms its arguments read (`needs`), at most one row a probe for rest and
    -- splitLast, as many as its arguments decide for split, tokens and series
    relOf _ _ n reads _ _ _ occOf (i, BuiltinRead k b) =
      let occ = occOf i
          h = builtinHeading (fnOfBuiltin b)
          earlier = zip (natsBelow k) (map (namesOf inp.catalogue) (take k reads))
          needs = atomsReadBy k (builtinMask b)
          bPin = builtinDynPin rm k b
          visits = case builtinRows b of
                     AtMostOneRow => atMost 1
                     RowsOfItsArguments => MkCardBound 1 [] exponentOne
       in Right (MkDraftRel (BuiltinRows occ (callOf rm inp.catalogue k occOf earlier b)) h (map (\a => (occ, columnIdent a.attributeName)) h.attributes)
                   (MkNonEmpty (MkDraftAccess FunctionScan needs NeedsEquality visits [] bPin) []))
    -- a hoisted let's rows: scan its shared CTE under a statement-unique occurrence alias
    relOf f _ _ _ _ _ _ occOf (i, LetRead pos h) = case indexList pos inp.lets of
      Found lr =>
        let occ = occOf i
            visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
         in Right (MkDraftRel (CteRel occ lr.cteName lr.carriesParent) h
                     (map (\a => (occ, columnIdent a.attributeName)) h.attributes)
                     (MkNonEmpty (MkDraftAccess (CteScan lr.growth) [] NeedsEquality visits [] lr.pin) []))
      Missing => Left (FormNotPlanned LetBindingRows)
    -- a correlated set: the lateral statement fence its body is laid as (lateralFences), re-run under each row of the
    -- atoms its correlation row reads (`needs`), at most its term's rows each time (termBound)
    relOf _ lf _ _ _ _ _ _ (i, LateralRead k _ p _ rh) = case (fenceReadBy i lf.readBy, lateralVisits) of
      (_, Left why) => Left why
      (Missing, _) => Left (FormNotPlanned DependentJoinPlanned)
      (Found f, Right vs) => case indexList (minus i atomCount) vs of
        Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))
        Found visits =>
          let t = teleAt lf.fences f
              sig = sigOf t.item
              needs = if isLateral sig.kind then atomsReadBy k (projMask p) else []
              fPin = case (isLateral sig.kind, t.item.body, inp.seeding) of
                       (False, StatementBody NoRow entry, PinSeeding env) =>
                         let earlierPins = map (\lr => (lr.cteName, lr.pin)) inp.lets in
                         (checkPlanEntryIn (withProvLevel PinUnpinned env) earlierPins (JudgeMaterializedCte t.item.name.planNumber) entry).accessPin
                       _ => NoPin
           in Right (MkDraftRel (FencedRel sig f) rh t.item.exposes
                       (MkNonEmpty (MkDraftAccess FencedScan needs NeedsEquality visits [] fPin) []))
    relOf _ _ _ _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)



-- A binding region and the existence tests over its rows, as Check lowers a rule with semijoin and antijoin
-- conjuncts: `let b = (B ⋉ T1 ▷ T2 ..) in σ π (b)`, B one match region (beside its correlated sets, each a dependent
-- join of its row so far: `lats`, after its atoms), each test's inner side a match region of relations and relation
-- parameters (itself such a binding under tests of its own), or a union of arms (a disjunction of such tests and
-- predicates of the binding's row).
record Base {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : (Heading r)) where
  constructor MkBase
  0 out : List (Heading r)
  0 outL : List (Heading r)
  atoms : Atoms {r} renv cenv out
  sel : List (Expr {r} out TyBool)
  lats : Laterals renv cenv out outL
  proj : Proj {r} outL (attributes b)

-- A term over a binding's row read over its region's rows (its atoms', then its correlated sets'): the row replaced by
-- its head.
baseHead : Atoms {r} renv cenv out -> Laterals renv cenv out outL -> Proj outL (attributes b) -> Subst (b :: cenv) outL
baseHead atoms lats p = SubstRow p (SubstThin (thinTrans (atomsThin atoms) (latsThin lats)))

||| A match region's atoms as an inner side's: each a relation or a relation parameter, its row context its atoms' rows
||| over `c`.
record InnerOf {0 r : Roster} (0 c : List (Heading r)) (0 out : List (Heading r)) where
  constructor MkInnerOf
  ins : List (Heading r)
  atoms : InnerAtoms r ins
  0 same : out = ins ++ c

innerAtoms : Atoms {r} renv c out -> Either PlanRefusal (InnerOf {r} c out)
innerAtoms AtomsNil = Right (MkInnerOf [] InnerNone Refl)
innerAtoms (AtomsSnoc rest (AtomRel (MkRelRef rel h _ _))) =
  map (\(MkInnerOf ins as same) => MkInnerOf (h :: ins) (InnerLast (InnerTable rel h) as) (cong (h ::) same)) (innerAtoms rest)
innerAtoms (AtomsSnoc rest (AtomRows p h)) =
  map (\(MkInnerOf ins as same) => MkInnerOf (h :: ins) (InnerLast (InnerRows p h) as) (cong (h ::) same)) (innerAtoms rest)
innerAtoms (AtomsSnoc rest (AtomLet h ix)) =
  map (\(MkInnerOf ins as same) => MkInnerOf (h :: ins) (InnerLast (InnerLet (letPos ix) h) as) (cong (h ::) same)) (innerAtoms rest)
innerAtoms (AtomsSnoc rest (AtomValues h rows)) =
  map (\(MkInnerOf ins as same) => MkInnerOf (h :: ins) (InnerLast (InnerValues h rows) as) (cong (h ::) same)) (innerAtoms rest)
innerAtoms (AtomsSnoc _ _) = Left (FormNotPlanned ExistenceOverOtherTerm)
innerAtoms (AtomsBuiltin _ _ _) = Left (FormNotPlanned ExistenceOverOtherTerm)

||| One fact an arm states of the binding's row: a predicate of it, an inlined test over it, a test over a closed inner
||| side (closedSide) planned as its statement's shared test, or a correlated fenced test (FencedTestSide) planned as
||| its own TestedOffsetZero statement fence.
data Lit : {0 r : Roster} -> List (Heading r) -> (Heading r) -> Type where
  LitHolds : Expr {r} (b :: cenv) TyBool -> Lit {r} cenv b
  LitTest : RawTest {r} (b :: cenv) -> Lit {r} cenv b
  LitClosed : TestKind -> (region : Nat) -> Lit {r} cenv b
  LitFenced : TestKind -> (region : Nat) -> Lit {r} cenv b

negLit : Lit {r} cenv b -> Lit {r} cenv b
negLit (LitHolds p) = LitHolds (exprNot p)
negLit (LitTest t) = LitTest (negated t)
negLit (LitClosed k g) = LitClosed (negateTest k) g
negLit (LitFenced k g) = LitFenced (negateTest k) g

isHolds : Lit {r} cenv b -> Bool
isHolds (LitHolds _) = True
isHolds _ = False

||| One step of the binding's chain: a test every kept row passes, a predicate of the binding's row, or a disjunction
||| of conjunctions (a semijoin over a union whose arms do not all reduce to predicates): the rows one of them holds of.
data Step : {0 r : Roster} -> List (Heading r) -> (Heading r) -> Type where
  Passes : RawTest {r} (b :: cenv) -> Step {r} cenv b
  PassesClosed : TestKind -> (region : Nat) -> Step {r} cenv b
  PassesFenced : TestKind -> (region : Nat) -> Step {r} cenv b
  Holds : Expr {r} (b :: cenv) TyBool -> Step {r} cenv b
  OneOf : List1 (List1 (Lit {r} cenv b)) -> Step {r} cenv b

litStep : Lit {r} cenv b -> Step {r} cenv b
litStep (LitHolds p) = Holds p
litStep (LitTest t) = Passes t
litStep (LitClosed k g) = PassesClosed k g
litStep (LitFenced k g) = PassesFenced k g

-- A conjunction of predicates alone, as one predicate.
holdsOnly : List1 (Lit {r} cenv b) -> Lookup (Expr {r} (b :: cenv) TyBool)
holdsOnly {r} c = mapLookup conjoin (go (forget c))
  where
    go : List (Lit {r} cenv b) -> Lookup (List (Expr {r} (b :: cenv) TyBool))
    go [] = Found []
    go (LitHolds p :: ls) = mapLookup (p ::) (go ls)
    go (_ :: _) = Missing

-- Whether a conjunction holds only predicates and closed tests (no correlated or fenced test): placing these before
-- fenced tests in a disjunction lets disjointArms skip correlated fenced tests when an O(1) closed guard holds.
isClosedArm : List1 (Lit {r} cenv b) -> Bool
isClosedArm c = all (\l => case l of { LitHolds _ => True; LitClosed _ _ => True; _ => False }) (forget c)

hasFencedLit : List1 (Lit {r} cenv b) -> Bool
hasFencedLit c = any (\l => case l of { LitFenced _ _ => True; _ => False }) (forget c)

||| A test over the arms `c :: cs` (one arm for a test over one inner side): a semijoin holds where one arm's conjunction
||| does (one arm, its facts each a step; the arms of predicates alone one predicate, their disjunction, first; when a
||| fenced test is present, closed-only arms before correlated/fenced ones so O(1) closed guards short-circuit); an
||| antijoin where every arm's fails: each arm's negation a step, the negation of a conjunction of several facts a
||| disjunction of their negations.
armSteps : TestKind -> List1 (List1 (Lit {r} cenv b)) -> List (Step {r} cenv b)
armSteps MustExist (c ::: []) = map litStep (forget c)
armSteps MustExist (c ::: cs) =
  let all = c :: cs
      preds = filterMapLookup holdsOnly all
      rest0 = filter (\a => not (isFound (holdsOnly a))) all
      rest = if any hasFencedLit rest0
               then filter isClosedArm rest0 ++ filter (not . isClosedArm) rest0
               else rest0
   in case (preds, rest) of
        (p :: ps, []) => [Holds (disjoin (MkNonEmpty p ps))]
        (p :: ps, x :: xs) => [OneOf ((LitHolds (disjoin (MkNonEmpty p ps)) ::: []) ::: x :: xs)]
        ([], x :: xs) => [OneOf (x ::: xs)]
        ([], []) => []
armSteps {r} MustNotExist cs = map notArm (forget cs)
  where
    notArm : List1 (Lit {r} cenv b) -> Step {r} cenv b
    notArm (l ::: []) = litStep (negLit l)
    notArm (l ::: m :: ms) = OneOf (map (\x => negLit x ::: []) (l ::: m :: ms))

||| A test as the facts an arm holding a row states: the tests moved out of it (hoistOut), then the test itself.
testLits : RawTest {r} (b :: cenv) -> Either PlanRefusal (List1 (Lit {r} cenv b))
testLits t = case hoistOut t of
  Left why => Left why
  Right (t', []) => Right (LitTest t' ::: [])
  Right (t', h :: hs) => Right (LitTest h ::: map LitTest hs ++ [LitTest t'])

-- A binding's steps read through its head into its atoms' row context: its predicates, and its tests (a disjunction
-- inside an inner side is not planned).
throughSteps : Subst {r} (b :: cenv) out -> List (Step {r} cenv b) -> Either PlanRefusal (List (Expr {r} out TyBool), List (RawTest {r} out))
throughSteps _ [] = Right ([], [])
throughSteps s (st :: sts) = case (st, throughSteps s sts) of
  (_, Left why) => Left why
  (Holds p, Right (ps, ts)) => Right (substExpr s p :: ps, ts)
  (Passes t, Right (ps, ts)) => Right (ps, substTest s t :: ts)
  -- a closed or fenced side is its own statement fence, never inside an inlined inner side
  (PassesClosed _ _, Right _) => Left (FormNotPlanned ExistenceOverOtherTerm)
  (PassesFenced _ _, Right _) => Left (FormNotPlanned ExistenceOverOtherTerm)
  (OneOf _, Right _) => Left (FormNotPlanned NestedDisjunctionOfTests)

||| A binding under its tests as an inner side: its atoms, its conjuncts and the predicates its steps and its reader
||| (`selB`, over its row) state of its row, read through its head, and its steps' tests nested in it.
throughBinding : TestKind -> Nat -> Base {r} renv ctx b -> List (Expr {r} (b :: ctx) TyBool) -> List (Step {r} ctx b)
              -> Either PlanRefusal (RawTest {r} ctx)
throughBinding _ _ (MkBase _ _ _ _ (Lateral _ _ _ _ _ _) _) _ _ = Left (FormNotPlanned ExistenceOverOtherTerm)
throughBinding k reg (MkBase _ _ atoms sel NoLaterals proj) selB steps = case innerAtoms atoms of
  Left why => Left why
  Right (MkInnerOf [] _ _) => Left (FormNotPlanned ExistenceOverOtherTerm)
  Right (MkInnerOf (h :: hs) as same) =>
    let s = throughHead atoms proj in
    case throughSteps s steps of
      Left why => Left why
      Right (preds, tests) =>
        Right (MkRawTest k (h :: hs) as IsNonEmpty
                 (replace {p = \o => List (Expr o TyBool)} same (concatMap conjuncts (sel ++ map (substExpr s) selB ++ preds)))
                 (replace {p = \o => List (RawTest o)} same tests) reg)

bind1 : List1 a -> (a -> List1 c) -> List1 c
bind1 (x ::: xs) f = case f x of
  y ::: ys => y ::: (ys ++ concatMap (\z => forget (f z)) xs)

append1 : List1 a -> List1 a -> List1 a
append1 (x ::: xs) (y ::: ys) = x ::: (xs ++ y :: ys)

-- Number of DJoin DSemi/DAnti steps in a chain over a 0-atom Join (AtomsNil), or 0 for any other term.
chainTests : Rel {r} renv ctx h -> Nat
chainTests rg = case go rg of
  Found n => n
  Missing => 0
  where
    go : Rel {r} renv ctx h -> Lookup Nat
    go (Join _ AtomsNil _ _ _ _) = Found 0
    go (DJoin DSemi l _ SemiOut _) = mapLookup S (go l)
    go (DJoin DAnti l _ AntiOut _) = mapLookup S (go l)
    go _ = Missing

-- Whether a disjunction arm is a completely closed chain of 2+ tests over AtomsNil (such as QTI's noClauseOf /
-- noAlternativeOf): hoisting it as one SharedTest CTE makes its negation a single LitClosed instead of N disjoint
-- arms that would duplicate every correlated fenced arm N times.
closedMultiChain : Rel {r} renv (b :: cenv) h -> Bool
closedMultiChain rg = andB (maskIsEmpty (relMask rg)) (chainTests rg >= 2)

mutual
  ||| An existence test's inner side at region `reg`: a match region of relations and relation parameters, its
  ||| conjuncts the test's; or a binding under tests of its own (`let b = (B ⋉ T ..) in σ (b)`, or the chain itself),
  ||| its tests nested in it.
  innerSide : TestKind -> Nat -> Rel {r} renv ctx rg -> Either PlanRefusal (RawTest {r} ctx)
  innerSide k reg (Join _ atoms sel _ _ _) = case innerAtoms atoms of
    Left why => Left why
    Right (MkInnerOf [] _ _) => Left (FormNotPlanned ExistenceOverOtherTerm)
    Right (MkInnerOf (h :: hs) as same) =>
      Right (MkRawTest k (h :: hs) as IsNonEmpty (replace {p = \o => List (Expr o TyBool)} same (concatMap conjuncts sel)) [] reg)
  innerSide k reg (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB _ _ _) _) = case tested reg bound of
    Left why => Left why
    Right (base, steps, _) => throughBinding k reg base selB steps
  innerSide k reg (DJoin DSemi l inner SemiOut _) = case testedUnder reg MustExist l inner of
    Left why => Left why
    Right (base, steps, _) => throughBinding k reg base [] steps
  innerSide k reg (DJoin DAnti l inner AntiOut _) = case testedUnder reg MustNotExist l inner of
    Left why => Left why
    Right (base, steps, _) => throughBinding k reg base [] steps
  innerSide _ _ _ = Left (FormNotPlanned ExistenceOverOtherTerm)

  ||| A union arm read as the DNF (disjunction of conjunctions) it states of the binding's row when it holds a row: a
  ||| region of no relation, its selection's conjuncts, under semijoins and antijoins of inner sides that read only the
  ||| binding's row (each its test, its inner side's region after those of the arm before it); Missing for any other arm.
  chainLits : Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (Lookup (List1 (List (Lit {r} cenv b))))
  chainLits _ (Join _ AtomsNil sel _ _ _) = Right (Found (map LitHolds sel ::: []))
  chainLits reg (DJoin DSemi l inner SemiOut _) = chainBelow MustExist reg l inner
  chainLits reg (DJoin DAnti l inner AntiOut _) = chainBelow MustNotExist reg l inner
  chainLits _ _ = Right Missing

  chainBelow : TestKind -> Nat -> Rel {r} renv (b :: cenv) l -> Rel {r} renv (l :: b :: cenv) rg -> Either PlanRefusal (Lookup (List1 (List (Lit {r} cenv b))))
  chainBelow k reg l inner = case chainLits reg l of
    -- a closed inner side (a bound query's union by the reader's parameters): one closed test, its own statement
    Right (Found dnfs) =>
      if closedBelow inner then Right (Found (map (++ [LitClosed k (reg + regionCount l)]) dnfs))
      else case innerSide k (reg + regionCount l) inner of
        Left _ => Right (Found (map (++ [LitFenced k (reg + regionCount l)]) dnfs))
        -- the chain's one row has no column, so its inner side reads only the binding's row
        Right t => case strengthenTest (Thinned (Drop ThinId)) t of
          Missing => Right Missing
          Found t' => case (k, hoistOut t') of
            (_, Left _) => Right (Found (map (++ [LitFenced k (reg + regionCount l)]) dnfs))
            (_, Right (t'', [])) => Right (Found (map (++ [LitTest t'']) dnfs))
            (MustExist, Right (t'', h :: hs)) => Right (Found (map (++ (map LitTest (h :: hs) ++ [LitTest t''])) dnfs))
            -- ¬(∃R ∧ h1 ∧ .. ∧ hm) = ¬h1 ∨ .. ∨ ¬hm ∨ ¬∃R: distribute over each conjunction so pruneTests drops
            -- contradicted arms against enclosing semijoins
            (MustNotExist, Right (t'', h :: hs)) =>
              let alts = map (\u => negLit (LitTest u)) (h ::: hs) `append1` (LitTest t'' ::: []) in
              Right (Found (bind1 dnfs (\lits => map (\a => lits ++ [a]) alts)))
    other => other

  ||| Whether a test's inner side is closed over the binding (`b`) and planned as a statement of its own: it reads no row
  ||| of the binding (it may read enclosing correlation rows `cenv`, constant across this statement), and it is more than
  ||| one relation alone (that is a constant probe over its key seek, testAt's `constant`).
  closedSide : Rel {r} renv (b :: cenv) h -> Bool
  closedSide rg = case strengthenRel (Thinned (Drop ThinId)) rg of
    StrongRel _ => ownStatement rg
    RelReadsDropped => False

  ||| Whether a closed arm chain's inner side (over the chain's row of no column, `l`, and the binding's, `b`) reads
  ||| neither row and is planned as a statement of its own (ownStatement).
  closedBelow : Rel {r} renv (l :: b :: cenv) h -> Bool
  closedBelow rg = case strengthenRel (Thinned (Drop (Drop ThinId))) rg of
    StrongRel _ => ownStatement rg
    RelReadsDropped => False

  ||| Whether a FacetUnion over binding `b` is Check.Program's 0-column disjunction encoding (`AnyOf`), which always
  ||| splits into disjoint arms via `armChain`/`armConj` (keeping fast-path closed guards like `noClauseOf` / `noAlt`).
  isDisjunctionUnion : Rel {r} renv (b :: cenv) h -> Bool
  isDisjunctionUnion rg = case headingOfRel rg of
    MkHeadingOf hd => isNil hd.attributes

  ||| Whether a closed inner side is a statement of its own: a union (one statement, its arms' UNION), a match region of
  ||| more than one relation or nesting tests, a let's rows, or any non-inlineable closed term (such as a rule containing
  ||| an inner disjunction, e.g. QTI's `putMetadataChange`); one relation alone is a constant probe over its key seek
  ||| (testAt's `constant`), and a 0-atom Join is handled directly by `chainLits`/`closedMultiChain`.
  ownStatement : Rel {r} renv ctx h -> Bool
  ownStatement (FacetUnion _ _ _ _) = True
  ownStatement (Join _ AtomsNil _ _ _ _) = False
  ownStatement rg = case innerSide MustExist 0 rg of
    Right t => case (innerReads t.atoms, t.nested) of
      -- a let's rows (a keyed aggregation, KeyedGroups): its statement fence is read by a statement of its own
      ([MkSomeRead (InnerLet _ _)], []) => True
      ([_], []) => False
      _ => True
    Left _ => True

  ||| One direct arm of a non-disjunction FacetUnion inlined as a single conjunction: requires `hoistOut` to yield zero
  ||| hoisted tests (a single literal), so `armSteps MustNotExist` never emits `OneOf` splits (avoiding 2^k blowup on
  ||| guarded multi-arm unions such as QTI's 6-arm `textMatches` and 2-arm `sourceMatches`).
  inlineArm : Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (List1 (Lit {r} cenv b))
  inlineArm reg rg = if closedSide rg then Left (FormNotPlanned ExistenceOverOtherTerm) else case innerSide MustExist reg rg of
    Left why => Left why
    Right t => case hoistOut t of
      Right (t', []) => Right (LitTest t' ::: [])
      _ => Left (FormNotPlanned ExistenceOverOtherTerm)

  inlineArms : Nat -> List (Rel {r} renv (b :: cenv) rg) -> Either PlanRefusal (List (List1 (Lit {r} cenv b)))
  inlineArms _ [] = Right []
  inlineArms reg (a :: as) = [| inlineArm reg a :: inlineArms (reg + regionCount a) as |]

  ||| A union arm's DNF of conjunctions: a chain's (Missing: the arm itself as one inner side, the facts that it holds a row).
  armConj : Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (List1 (List1 (Lit {r} cenv b)))
  armConj reg rg = case chainLits reg rg of
    Left why => Left why
    Right (Found dnfs) => Right (map nonEmptyConj dnfs)
    Right Missing => if closedSide rg then Right ((LitClosed MustExist reg ::: []) ::: []) else case innerSide MustExist reg rg of
      Left why => Left why
      Right t => map (::: []) (testLits t)
    where
      nonEmptyConj : List (Lit {r} cenv b) -> List1 (Lit {r} cenv b)
      nonEmptyConj (x :: xs) = x ::: xs
      nonEmptyConj [] = LitHolds (conjoin []) ::: []

  -- One arm of Check.Program's 0-column disjunction union: a completely closed multi-test chain (such as QTI's
  -- noClauseOf / noAlternativeOf) becomes one LitClosed SharedTest so its negation is 1 literal instead of N arms.
  disjArmConj : Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (List1 (List1 (Lit {r} cenv b)))
  disjArmConj reg rg =
    if closedMultiChain rg then Right ((LitClosed MustExist reg ::: []) ::: [])
    else armConj reg rg

  -- Each disjunction arm's conjunctions, each arm's regions after the arms before it.
  disjArmConjs : Nat -> List (Rel {r} renv (b :: cenv) rg) -> Either PlanRefusal (List (List1 (Lit {r} cenv b)))
  disjArmConjs _ [] = Right []
  disjArmConjs reg (a :: as) = [| (++) (map forget (disjArmConj reg a)) (disjArmConjs (reg + regionCount a) as) |]

  -- A test's steps: closed sides become PassesClosed; Check.Program disjunction unions and all-inlineable unions split
  -- arm by arm; any non-inlineable correlated side (multi-arm FacetUnion like allFails, complex tested rule like
  -- matching, or inner PassesClosed/AtomsBuiltin/Lateral) becomes PassesFenced (TestedOffsetZero StatementBody).
  stepsOf : TestKind -> Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (List (Step {r} cenv b))
  stepsOf k reg rg = if closedSide rg then Right (armSteps k ((LitClosed MustExist reg ::: []) ::: [])) else case rg of
    FacetUnion a c rest _ =>
      if isDisjunctionUnion rg
        then case (disjArmConj reg a, disjArmConj (reg + regionCount a) c, disjArmConjs (reg + regionCount a + regionCount c) rest) of
               (Right x, Right (y0 ::: ys), Right zs) => Right (armSteps k (append1 x (y0 ::: (ys ++ zs))))
               (Left why, _, _) => Left why
               (_, Left why, _) => Left why
               (_, _, Left why) => Left why
        else case (inlineArm reg a, inlineArm (reg + regionCount a) c, inlineArms (reg + regionCount a + regionCount c) rest) of
               (Right x, Right y, Right zs) => Right (armSteps k (x ::: y :: zs))
               _ => Right [PassesFenced k reg]
    _ => case armConj reg rg of
      Right cs => Right (armSteps k cs)
      Left _ => Right [PassesFenced k reg]

  -- The binding region at region `start` under its chain of existence tests, innermost (first applied) first, and the
  -- region after those it holds.
  tested : Nat -> Rel {r} renv cenv b -> Either PlanRefusal (Base {r} renv cenv b, List (Step {r} cenv b), Nat)
  tested start (Join b atoms sel proj BagHead _) = Right (MkBase _ _ atoms sel NoLaterals proj, [], S start)
  -- a 0-atom join (e.g. Check.Program's oneRowWhere under a closedMultiChain guard) yields at most one row, so SetHead
  -- and BagHead denote the same relation.
  tested start (Join b AtomsNil sel proj SetHead _) = Right (MkBase _ _ AtomsNil sel NoLaterals proj, [], S start)
  -- a correlated set (Check.Program's stepChain): one more relation of the binding region, its rows read under the row
  -- so far, which its correlation row is (each of its terms that row's head read over the region's rows)
  tested start (DJoin DInner l rg (InnerOut _ p) _) = case (tested start l, headingOfRel l, headingOfRel rg) of
    (Left why, _, _) => Left why
    (Right (MkBase _ _ atoms sel lats proj, [], next), MkHeadingOf bl, MkHeadingOf rh) =>
      Right (MkBase _ _ atoms sel (Lateral lats bl proj next rh rg) (substProj (SubstKeep (baseHead atoms lats proj)) p), [], next + regionCount rg)
    (Right (_, _ :: _, _), _, _) => Left (FormNotPlanned DependentJoinPlanned)
  tested _ (Join _ _ _ _ SetHead _) = Left (FormNotPlanned ExistenceOverSetHead)
  tested start (DJoin DSemi l rg SemiOut _) = testedUnder start MustExist l rg
  tested start (DJoin DAnti l rg AntiOut _) = testedUnder start MustNotExist l rg
  tested _ _ = Left (FormNotPlanned ExistenceBeyondOneRegion)

  testedUnder : Nat -> TestKind -> Rel {r} renv cenv b -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (Base {r} renv cenv b, List (Step {r} cenv b), Nat)
  testedUnder start k l rg = case tested start l of
    Left why => Left why
    Right (base, steps, next) => map (\more => (base, steps ++ more, next + regionCount rg)) (stepsOf k next rg)

-- Total, non-recursive classification predicates (outside the mutual block above) mirroring `stepsOf` and `chainBelow`
-- 1-for-1 so `chainSides`/`sideUnder`/`armBelow` plan a FencedTestSide for the exact same tests that emit PassesFenced/LitFenced.
isInlineableNonUnion : Rel {r} renv (b :: cenv) h -> Bool
isInlineableNonUnion rg = case armConj 0 rg of
  Right _ => True
  Left _ => False

allInlineableArms : List (Rel {r} renv (b :: cenv) h) -> Bool
allInlineableArms arms = case inlineArms 0 arms of
  Right _ => True
  Left _ => False

isInlineableBelow : Rel {r} renv (l :: b :: cenv) h -> Bool
isInlineableBelow rg = case innerSide MustExist 0 rg of
  Right t => case strengthenTest (Thinned (Drop ThinId)) t of
    Found t' => case hoistOut t' of
      Right _ => True
      Left _ => False
    Missing => False
  Left _ => False

||| The predicates and tests one arm's region applies.
record ArmSteps {0 r : Roster} (cenv : List (Heading r)) (b : (Heading r)) where
  constructor MkArmSteps
  preds : List (Expr {r} (b :: cenv) TyBool)
  tests : List (RawTest {r} (b :: cenv))
  closedTests : List (TestKind, Nat)
  fencedTests : List (TestKind, Nat)

joinArms : ArmSteps {r} cenv b -> ArmSteps {r} cenv b -> ArmSteps {r} cenv b
joinArms a d = MkArmSteps (a.preds ++ d.preds) (a.tests ++ d.tests) (a.closedTests ++ d.closedTests) (a.fencedTests ++ d.fencedTests)

conjSteps : List (Lit {r} cenv b) -> ArmSteps {r} cenv b
conjSteps = foldl (\a, l => joinArms a (case l of
                                          LitHolds p => MkArmSteps [p] [] [] []
                                          LitTest t => MkArmSteps [] [t] [] []
                                          LitClosed k g => MkArmSteps [] [] [(k, g)] []
                                          LitFenced k g => MkArmSteps [] [] [] [(k, g)])) (MkArmSteps [] [] [] [])

||| The negation of a conjunction l1 ∧ .. ∧ lm as disjoint pieces: ¬l1; l1 ∧ ¬l2; ...; l1 ∧ .. ∧ ¬lm.
negConj : List1 (Lit {r} cenv b) -> List1 (ArmSteps {r} cenv b)
negConj {r} (l ::: ls) = go [] l ls
  where
    go : List (Lit {r} cenv b) -> Lit {r} cenv b -> List (Lit {r} cenv b) -> List1 (ArmSteps {r} cenv b)
    go before x [] = conjSteps (before ++ [negLit x]) ::: []
    go before x (y :: ys) = conjSteps (before ++ [negLit x]) ::: forget (go (before ++ [x]) y ys)

||| A disjunction of conjunctions C1 .. Ck as disjoint arms (C-OPT): C1; ¬C1 ∧ C2; ...; each negation in its disjoint
||| pieces (negConj), so each row of the binding is in at most one arm, and in exactly one where the disjunction holds.
disjointArms : List1 (List1 (Lit {r} cenv b)) -> List1 (ArmSteps {r} cenv b)
disjointArms {r} (c ::: cs) = go (MkArmSteps [] [] [] [] ::: []) c cs
  where
    go : List1 (ArmSteps {r} cenv b) -> List1 (Lit {r} cenv b) -> List (List1 (Lit {r} cenv b)) -> List1 (ArmSteps {r} cenv b)
    go nots x [] = map (\n => joinArms n (conjSteps (forget x))) nots
    go nots x (y :: ys) = append1 (map (\n => joinArms n (conjSteps (forget x))) nots)
                                  (go (bind1 nots (\n => map (joinArms n) (negConj x))) y ys)

||| A binding's arms: every step but a disjunction adds to every arm; a disjunction splits each arm into its disjoint
||| arms, so one arm stands for a chain of no disjunction.
expand : List (Step {r} cenv b) -> List1 (ArmSteps {r} cenv b)
expand {r} = foldl step (MkArmSteps [] [] [] [] ::: [])
  where
    step : List1 (ArmSteps {r} cenv b) -> Step {r} cenv b -> List1 (ArmSteps {r} cenv b)
    step as (Passes t) = map (\a => joinArms a (MkArmSteps [] [t] [] [])) as
    step as (PassesClosed k g) = map (\a => joinArms a (MkArmSteps [] [] [(k, g)] [])) as
    step as (PassesFenced k g) = map (\a => joinArms a (MkArmSteps [] [] [] [(k, g)])) as
    step as (Holds p) = map (\a => joinArms a (MkArmSteps [p] [] [] [])) as
    step as (OneOf cs) = bind1 as (\a => map (joinArms a) (disjointArms cs))


-- Whether two tests read one inner side: the same relations and relation parameters, in one order.
sameReads : List (SomeRead r) -> List (SomeRead r) -> Bool
sameReads [] [] = True
sameReads (a :: as) (b :: bs) = andB (sameRead a b) (sameReads as bs)
sameReads _ _ = False

||| Whether test `x`'s conjuncts are among test `y`'s, over one inner side and neither nesting a test: then every row
||| of the inner side `y` finds `x` finds too (EXISTS y implies EXISTS x; NOT EXISTS x implies NOT EXISTS y).
weakerThan : RawTest {r} ctx -> RawTest {r} ctx -> Bool
weakerThan {ctx} x y = case (x.nested, y.nested, decEq x.ins y.ins) of
  ([], [], Yes same) =>
    andB (sameReads (innerReads x.atoms) (innerReads y.atoms))
         (all (\c => any (exprEq (replace {p = \l => Expr (l ++ ctx) TyBool} same c)) y.conj) x.conj)
  _ => False

||| Whether test `k` implies test `t` (both of one kind): a semijoin its weaker one, an antijoin its stronger one.
implies : RawTest {r} ctx -> RawTest {r} ctx -> Bool
implies k t = case (k.kind, t.kind) of
  (MustExist, MustExist) => weakerThan t k
  (MustNotExist, MustNotExist) => weakerThan k t
  _ => False

||| One arm's tests, each one another implies dropped (of a semijoin and a weaker one, the weaker: PostgreSQL removes it
||| as a self-join on one key, which would leave its advice unmatched; of an antijoin and a stronger one, the stronger),
||| or that the arm holds no row: an antijoin weaker than one of its semijoins. Quadratic in the arm's tests, a handful.
data Pruned : {0 r : Roster} -> List (Heading r) -> Type where
  ArmTests : List (RawTest {r} ctx) -> Pruned {r} ctx
  ArmEmpty : Pruned {r} ctx

pruneTests : List (RawTest {r} ctx) -> Pruned {r} ctx
pruneTests {r} ts =
  if any (\x => any (\y => contradicts x y) ts) ts then ArmEmpty else ArmTests (foldl add [] ts)
  where
    contradicts : RawTest {r} ctx -> RawTest {r} ctx -> Bool
    contradicts x y = case (x.kind, y.kind) of
      (MustNotExist, MustExist) => weakerThan x y
      _ => False
    add : List (RawTest {r} ctx) -> RawTest {r} ctx -> List (RawTest {r} ctx)
    add kept t = if any (\k => implies k t) kept then kept else filter (\k => not (implies t k)) kept ++ [t]

||| A planned shape: one region, or the disjoint arms of a disjunction of existence tests, the union ordered by its
||| output labels.
data Shape : {0 r : Roster} -> {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (Heading r) -> Type where
  OneRegion : Prepared {r} ip h -> Shape {r} ip h
  Split : (arms : List1 (ArmInput {r} ip h)) -> (order : List (SqlIdent, SortDir)) -> RowLimit r -> (rk : ArmRows)
          -> Shape {r} ip h

shapeArms : Shape {r} ip h -> List1 (ArmInput {r} ip h)
shapeArms (OneRegion p) = p.arm ::: []
shapeArms (Split as _ _ _) = as

lastArm : List1 a -> a
lastArm (x ::: xs) = go x xs
  where
    go : a -> List a -> a
    go y [] = y
    go _ (y :: ys) = go y ys

||| The plan name free after a shape's arms, each arm holding its own.
freeAfter : Shape {r} ip h -> Bits32
freeAfter sh = (lastArm (shapeArms sh)).name.planNumber + 1

||| The union of a split's arms: of all rows for a bag head (each binding row in one arm, with its multiplicity); of all
||| rows for a set head whose every arm's head holds a key of the binding (disjoint bindings, distinct rows); else
||| removing the duplicates two arms' projections may share.
splitOf : RowLimit r -> SetOrBag -> List1 (Prepared {r} ip h) -> Shape {r} ip h
splitOf lim BagHead ps = Split (map (.arm) ps) [] lim ArmBag
splitOf lim SetHead ps = Split (map (.arm) ps) [] lim (if all (\q => isSet (armInputRows q.arm)) (forget ps) then ArmSet else RuleSet)
  where
    isSet : RowsKind -> Bool
    isSet SetRows = True
    isSet _ = False

||| The union of pairwise-disjoint arms (e.g. mixed-direction keyset anchor prefix arms, disjoint on output order
||| columns): UNION ALL is exact for bags, sets, and deduped sets alike (each deduped arm keeps its own SELECT DISTINCT).
splitDisjoint : RowLimit r -> SetOrBag -> List1 (Prepared {r} ip h) -> Shape {r} ip h
splitDisjoint lim BagHead ps = Split (map (.arm) ps) [] lim ArmBag
splitDisjoint lim SetHead ps = Split (map (.arm) ps) [] lim (if all (\q => isSet (armInputRows q.arm)) (forget ps) then ArmSet else ArmBag)
  where
    isSet : RowsKind -> Bool
    isSet SetRows = True
    isSet _ = False

||| Plan one or more arms sequentially, advancing `firstFree` past each arm's plan name and fences.
planSeqArms : PlanInputs {r} ip -> List1 a -> (PlanInputs {r} ip -> a -> Either PlanRefusal (Prepared {r} ip h))
           -> Either PlanRefusal (List1 (Prepared {r} ip h))
planSeqArms inp (x ::: xs) f = case f inp x of
  Left why => Left why
  Right p => map (p :::) (go ({ firstFree := p.arm.name.planNumber + 1 } inp) xs)
  where
    go : PlanInputs {r} ip -> List a -> Either PlanRefusal (List (Prepared {r} ip h))
    go _ [] = Right []
    go i (y :: ys) = case f i y of
      Left why => Left why
      Right q => map (q ::) (go ({ firstFree := q.arm.name.planNumber + 1 } i) ys)

||| A mark's inner side over the binding row it marks.
data MarkSide : {0 r : Roster} -> List (Heading r) -> List (Heading r) -> Heading r -> Type where
  MkMarkSide : {0 h : Heading r} -> Rel {r} renv (b :: cenv) h -> MarkSide {r} renv cenv b

||| A binding chain under its marks: the binding row `bound` under its tests (`chain`), the marks' rows `mctx` (the last
||| mark row 0), each mark's inner side over the binding row, in that order, and the move of a term over the marked row
||| `b'` to one over the marks' rows above the binding row.
record Peeled {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b' : Heading r) where
  constructor MkPeeled
  bound : Heading r
  chain : Rel {r} renv cenv bound
  mctx : List (Heading r)
  marks : List (MarkSide {r} renv cenv bound)
  sub : Subst {r} (b' :: cenv) (mctx ++ (bound :: cenv))

-- A context under the rows `ins` and the thinning `t` beneath them.
dropInto : (ins : List (Heading r)) -> Thin {r} xs ys -> Thin xs (ins ++ ys)
dropInto [] t = t
dropInto (_ :: hs) t = Drop (dropInto hs t)

-- A column of `l` as the column of its name in `p` (a marked row's column as its binding row's), where `p` keeps it.
byName : {l : Heading r} -> (p : Heading r) -> {0 tp : ScalarTy r} -> ColIx l tp -> Lookup (ColIx p tp)
byName {l} p (MkColIx pos tp _) = case indexList pos l.attributes of
  Found a => case lookupColNamed p a.attributeName of
    ColFound t c => case decEq t tp of
      Yes Refl => Found c
      No _ => Missing
    ColMissing => Missing
  Missing => Missing

||| A binding chain's marks peeled off it, the last outermost (Check.Program's markChain): each a dependent join (DMark)
||| of the row so far over its inner side, which reads the binding row's columns alone (a mark's inner side reading
||| another mark is not planned).
peel : Rel {r} renv cenv b' -> Either PlanRefusal (Peeled {r} renv cenv b')
peel (DJoin DMark l inner (MarkOut _ p) _) = case (peel l, headingOfRel l) of
  (Left why, _) => Left why
  (Right (MkPeeled bb chain mctx ms sub), MkHeadingOf lh) => case strengthenRel (Narrow (byName {l = lh} bb) (Thinned ThinId)) inner of
    RelReadsDropped => Left (FormNotPlanned ExistenceOverOtherTerm)
    StrongRel inner' =>
      Right (MkPeeled bb chain (Rel.markRow :: mctx) (MkMarkSide inner' :: ms)
               (SubstRow (substProj (SubstKeep sub) p) (SubstThin (Drop (dropInto mctx (Drop ThinId))))))
peel rel = case headingOfRel rel of
  MkHeadingOf h => Right (MkPeeled h rel [] [] (SubstThin ThinId))

||| A tested binding under its marks (peeled off it, planTested): its chain of tests as its regions, the marks printed in
||| each region's select list.
planPeeled :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  ProbeIndex {s} ip -> List Bool -> (PlanInputs {r} {s} ip) -> Nat -> Facts {r} q at -> List InnerRegionSize -> Rel {r} renv cenv b -> (hd : (Heading r)) -> List (Expr {r} (b :: cenv) TyBool)
  -> (mctx : List (Heading r)) -> List (MarkSide {r} renv cenv b) -> Proj {r} (mctx ++ (b :: cenv)) (attributes hd) -> SetOrBag -> Want WantedKey -> (RowLimit r)
  -> Either PlanRefusal (Shape {r} ip hd)
planPeeled {r} pidx rm inp base facts sizes bound hd selB mctx ms projB sob want limit = case tested 0 bound of
  Left why => Left why
  Right (MkBase _ _ atoms sel0 lats proj, steps, next) =>
    case markTests next (reverse ms) of
      Left why => Left why
      Right applied =>
        let s = baseHead atoms lats proj
            sel = map (thinExpr (latsThin lats)) sel0
            marked = MkMarkedProj mctx (map (substMark s) (reverse applied)) (substProj (keepAll mctx s) projB)
            rds = atomReads atoms
            isTable : Bits32 -> Bool
            isTable a = case indexList (fromInteger (cast a)) rds of
              Found (TableRead _) => True
              _ => False
            want' = unifyWant isTable facts want in
        case anchorsOf inp.page want' of
          Left why => Left why
          Right ancs =>
            let expanded = expand steps
                liveRegs = collectArmRegs (forget expanded) emptyMap
                cachedSizes = forceLiveSizes 1 liveRegs sizes in
            case live cachedSizes expanded of
              Left why => Left why
              Right arms0 =>
                let pairs = bind1 arms0 (\a => map (\anc => (a, anc)) ancs) in
                case pairs of
                  (a, anc) ::: [] => map OneRegion (region cachedSizes atoms lats proj sel s marked inp a want' limit [] anc)
                  p0 ::: (p1 :: ps) =>
                    let hasDisjunction = case arms0 of { _ ::: [] => False; _ => True }
                        mkSplit = if hasDisjunction then splitOf limit sob else splitDisjoint limit sob
                        taggedPairs = tagUsed [] (p0 ::: p1 :: ps) in
                    map mkSplit (planSeqArms inp taggedPairs (\i, (usedRegs, (a, anc)) => region cachedSizes atoms lats proj sel s marked i a (armWantOf want') limit usedRegs anc))
  where
    mutual
      collectTestReg : RawTest {r} ctx -> TotalMap Nat () -> TotalMap Nat ()
      collectTestReg (MkRawTest _ _ _ _ _ nested reg) m = collectTestRegs nested (insertMap reg () m)

      collectTestRegs : List (RawTest {r} ctx) -> TotalMap Nat () -> TotalMap Nat ()
      collectTestRegs [] m = m
      collectTestRegs (t :: ts) m = collectTestRegs ts (collectTestReg t m)

    collectArmRegs : List (ArmSteps {r} cenv b) -> TotalMap Nat () -> TotalMap Nat ()
    collectArmRegs [] m = m
    collectArmRegs (a :: as) m = collectArmRegs as (collectTestRegs a.tests m)

    -- Force each distinct inner test region referenced by `expanded` strictly once into `ForcedInner`, keeping
    -- skipped `SharedTest`/`FencedTestSide` inner regions untouched as `LazyInner`.
    forceLiveSizes : Nat -> TotalMap Nat () -> List InnerRegionSize -> List InnerRegionSize
    forceLiveSizes _ _ [] = []
    forceLiveSizes idx live (ir :: rest) =
      let ir' = if memberMap idx live then let v = evalInnerSize ir in ForcedInner v else ir
       in ir' :: forceLiveSizes (S idx) live rest

    isEmptyReg : List InnerRegionSize -> Nat -> Bool
    isEmptyReg szs reg = case indexList (pred reg) szs of
      Found ir => case evalInnerSize ir of
        Right Nothing => True
        _ => False
      _ => False

    mutual
      simplifyTest : List InnerRegionSize -> RawTest {r} ctx -> Maybe (RawTest {r} ctx)
      simplifyTest szs (MkRawTest k ins as ne conj nested reg) =
        if isEmptyReg szs reg then Nothing
        else map (\ns => MkRawTest k ins as ne conj ns reg) (simplifyTestList szs nested)

      simplifyTestList : List InnerRegionSize -> List (RawTest {r} ctx) -> Maybe (List (RawTest {r} ctx))
      simplifyTestList _ [] = Just []
      simplifyTestList szs (t :: ts) = case simplifyTest szs t of
        Nothing => case t.kind of
          MustExist => Nothing
          MustNotExist => simplifyTestList szs ts
        Just t' => map (t' ::) (simplifyTestList szs ts)

    -- Tag each (arm, anchor) pair with the fenced-test region IDs already consumed by earlier arms, so the FIRST arm
    -- that actually references a FencedTestSide uses its pre-planned `firstEntry` rather than wasting it on an arm
    -- whose `fencedTests` is empty (such as `noClauseOf` Arm 0).
    tagUsed : List Nat -> List1 (ArmSteps {r} cenv b, Anchor) -> List1 (List Nat, (ArmSteps {r} cenv b, Anchor))
    tagUsed seen (p ::: ps) = (seen, p) ::: go (seen ++ map snd (fst p).fencedTests) ps
      where
        go : List Nat -> List (ArmSteps {r} cenv b, Anchor) -> List (List Nat, (ArmSteps {r} cenv b, Anchor))
        go _ [] = []
        go acc (x :: xs) = (acc, x) :: go (acc ++ map snd (fst x).fencedTests) xs
    -- Each mark's test over the binding row, in the order its chain applies them (the first innermost), its inner side
    -- the region after the ones before it (as Analysis.Closure's walk numbers a dependent join's right side).
    -- A closed one (reading no row of the binding, more than one relation or a union: closedSide) is its sublink
    -- fence's, its statement planned by planRel (closedSides, chainSides' DMark).
    markTests : Nat -> List (MarkSide {r} renv cenv b) -> Either PlanRefusal (List (MarkTest {r} (b :: cenv)))
    markTests _ [] = Right []
    markTests reg (MkMarkSide inner :: rest) =
      if closedSide inner then map (MarkClosed reg ::) (markTests (reg + regionCount inner) rest)
      else case innerSide MustExist reg inner of
        Left why => Left why
        Right t => map (MarkSeeks t ::) (markTests (reg + regionCount inner) rest)

    -- The arms that can hold a row: inlined tests over proved-empty inner regions (`EmptyInnerRegion`) are simplified
    -- (`∃(∅) ≡ False` drops the arm; `¬∃(∅) ≡ True` drops the test), then implied tests are dropped (`pruneTests`) and
    -- closed/fenced tests deduplicated. If every arm is eliminated by `EmptyInnerRegion`, refuse `RegionUnclosed` so an
    -- enclosing union can drop the dead arm; if arms only contradict via `pruneTests`, keep the first as before.
    live : List InnerRegionSize -> List1 (ArmSteps {r} cenv b) -> Either PlanRefusal (List1 (ArmSteps {r} cenv b))
    live szs arms =
      let nonEmpty = mapMaybe (\a => map (\ts => { tests := ts } a) (simplifyTestList szs a.tests)) (forget arms) in
      case nonEmpty of
        [] => Left RegionUnclosed
        (first :: _) => case concatMap pruned nonEmpty of
          [] => Right (first ::: [])
          (x :: xs) => Right (x ::: xs)
      where
        contradictsRegion : List (TestKind, Nat) -> Bool
        contradictsRegion ks =
          any (\(k1, g1) => any (\(k2, g2) => andB (g1 == g2) (not (k1 == k2))) ks) ks
        pruned : ArmSteps {r} cenv b -> List (ArmSteps {r} cenv b)
        pruned a =
          if orB (contradictsRegion a.closedTests) (contradictsRegion a.fencedTests) then []
          else case pruneTests a.tests of
            ArmTests ts => [{ tests := ts, closedTests := Data.List.nub a.closedTests, fencedTests := Data.List.nub a.fencedTests } a]
            ArmEmpty => []

    -- One arm's region: the binding's conjuncts, the body's and the arm's predicates, the arm's tests its edges, the
    -- head's marks printed in its select list.
    region : List InnerRegionSize -> Atoms {r} renv cenv out0 -> Laterals renv cenv out0 out -> Proj {r} out (attributes b) -> List (Expr {r} out TyBool) -> Subst {r} (b :: cenv) out -> MarkedProj {r} out hd -> PlanInputs {r} ip
          -> ArmSteps {r} cenv b -> Want WantedKey -> (RowLimit r) -> List Nat -> Anchor -> Either PlanRefusal (Prepared {r} ip hd)
    region szs atoms lats bindProj sel s marked i a w l usedRegs anc =
      planRegionOf pidx rm i base facts hd atoms lats (sel ++ map (substExpr s) (selB ++ a.preds)) marked sob w l szs (map (substTest s) a.tests) a.closedTests (WithFenced bindProj a.fencedTests usedRegs) anc

    -- Each arm planned alone, its occurrences and plan name after the arm before it: unordered under a union of no
    -- limit (the union is sorted once); under a limited union, in the read's order and cut to its limit (an ordered
    -- seek reading at most the limit's rows), so the union merges the arms' orders and reads no arm whole.
    armWantOf : Want WantedKey -> Want WantedKey
    armWantOf w = case limit of
      AllRows => Wants []
      FirstRows _ => w

-- A rule with existence tests as its regions: the body's selection and head read through the binding region's head
-- (Opt.Rules.Region.throughHead), each test's conjuncts too (under its inner row), so every term stands over the
-- binding region's own row context, and each test is a semijoin or antijoin edge of its region. A chain of no
-- disjunction is one region; a disjunction splits the binding into its disjoint arms, each one region whose tests are
-- AND-ed edges, so no test stands under an OR. Its marks (peel) are its head's: each a test of the binding row read
-- through its head as the region's tests are, printed in every arm's select list (MarkedProj); its selection reads none.
planTested :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  ProbeIndex {s} ip -> List Bool -> (PlanInputs {r} {s} ip) -> Nat -> Facts {r} q at -> List InnerRegionSize -> Rel {r} renv cenv b' -> (hd : (Heading r)) -> List (Expr {r} (b' :: cenv) TyBool)
  -> Proj {r} (b' :: cenv) (attributes hd) -> SetOrBag -> Want WantedKey -> (RowLimit r)
  -> Either PlanRefusal (Shape {r} ip hd)
planTested pidx rm inp base facts sizes bound hd selB projB sob want limit = case peel bound of
  Left why => Left why
  Right (MkPeeled bb chain mctx ms sub) => case strengthenList (Thinned (dropInto mctx ThinId)) (map (substExpr sub) selB) of
    ListReadDropped => Left (FormNotPlanned ExistenceOverOtherTerm)
    StrongList selB' => planPeeled pidx rm inp base facts sizes chain hd selB' mctx ms (substProj sub projB) sob want limit

unionOrder : (hd : (Heading r)) -> OrderKey {r} (hd :: cenv) -> Either PlanRefusal (SqlIdent, SortDir)
unionOrder hd (MkOrderKey e dir) = case plainCols e of
  [(Z, k)] => case indexList k hd.attributes of
    Found attr => Right (columnIdent attr.attributeName, case dir of { Asc => SortAsc; Desc => SortDesc })
    Missing => Left (FormNotPlanned UnionOrderKeyPastOutput)
  _ => Left (FormNotPlanned UnionOrderKeyNotOutput)

||| A chain of existence tests no reader reads (`B ⋉ T ..` as a term itself, an aggregation's input or an arm): the
||| tested binding read by the identity reader, its own head, so a bare chain and one bound by a let take one path
||| (tested, stepsOf, innerSide).
planChain :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  ProbeIndex {s} ip -> (PlanInputs {r} {s} ip) -> Nat -> Facts {r} q at -> List InnerRegionSize -> Rel {r} renv cenv h -> Want WantedKey -> (RowLimit r) -> List Bool
  -> Either PlanRefusal (Shape {r} ip h)
planChain pidx inp base facts sizes chain want limit rm = case headingOfRel chain of
  MkHeadingOf hd => planTested pidx rm inp base facts sizes chain hd [] (identityProj {ctx = cenv} hd) BagHead want limit

-- One match region planned under its anchor(s): a single region for NoAnchor or a uniform-direction anchor, or a
-- disjoint prefix-arm Split (UNION ALL) for a mixed-direction keyset anchor.
planRegionShape :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> Facts {r} q at -> (hd : Heading r) -> Atoms renv cenv out -> List (Expr out TyBool)
  -> Proj out (attributes hd) -> SetOrBag -> Want WantedKey -> RowLimit r -> Either PlanRefusal (Shape {r} ip hd)
planRegionShape pidx rm inp base facts hd atoms sel proj sob want limit =
  let rds = atomReads atoms
      isTable : Bits32 -> Bool
      isTable a = case indexList (fromInteger (cast a)) rds of
        Found (TableRead _) => True
        _ => False
      want' = unifyWant isTable facts want in
  case anchorsOf inp.page want' of
    Left why => Left why
    Right (anc ::: []) => map OneRegion (planRegionOf pidx rm inp base facts hd atoms NoLaterals sel (plainProj proj) sob want' limit [] [] [] NoFenced anc)
    Right (anc ::: (anc' :: ancs)) =>
      map (splitDisjoint limit sob)
          (planSeqArms inp (anc ::: anc' :: ancs) (\i, a => planRegionOf pidx rm i base facts hd atoms NoLaterals sel (plainProj proj) sob want' limit [] [] [] NoFenced a))

-- An ordered (and limited) term: one match region, or a rule with existence tests.
planOrdered :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} -> ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> Facts {r} q at -> List InnerRegionSize -> Rel {r} renv cenv h ->
  Want WantedKey -> (RowLimit r) -> Either PlanRefusal (Shape {r} ip h)
planOrdered pidx rm inp base facts _ (Join hd atoms sel proj sob _) o l = planRegionShape pidx rm inp base facts hd atoms sel proj sob o l
planOrdered pidx rm inp base facts vs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) o l =
  planTested pidx rm inp base facts vs bound hd selB projB sob o l
planOrdered pidx rm inp base facts vs q@(DJoin DSemi _ _ SemiOut _) o l = planChain pidx inp base facts vs q o l rm
planOrdered pidx rm inp base facts vs q@(DJoin DAnti _ _ AntiOut _) o l = planChain pidx inp base facts vs q o l rm
planOrdered pidx rm inp base facts vs q@(DJoin DInner _ _ (InnerOut _ _) _) o l = planChain pidx inp base facts vs q o l rm
planOrdered _ _ _ _ _ _ _ _ _ = Left (FormNotPlanned OrderBeyondOneRegion)

-- A split ordered by the order its term is wanted in, as its output labels; one region orders itself.
orderedBy : Rel {r} renv cenv h -> OrderBy {r} (h :: cenv) -> Shape {r} ip h -> Either PlanRefusal (Shape {r} ip h)
orderedBy rg ob (Split as _ lim rk) = case headingOfRel rg of
  MkHeadingOf hd => map (\o => Split as o lim rk) (traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys))
orderedBy _ _ sh = Right sh

||| The rows a statement of a read asks of its ordered root: all for its whole result, a page's rows (Logical.Sql's
||| PageRows, the page's size + 1, so the runtime learns whether a next page exists) for a page.
pageLimit : PageStmt -> (RowLimit r)
pageLimit WholeResult = AllRows
pageLimit FirstPage = FirstRows (MkSpell [] (\st, _ => st.stmtPageParam PageRows))
pageLimit AfterAnchor = FirstRows (MkSpell [] (\st, _ => st.stmtPageParam PageRows))
pageLimit (AtPosition _) = FirstRows (MkSpell [] (\st, _ => st.stmtPageParam PageRows))

||| One arm or standalone rule, its rows wanted in `want` (Analysis.Closure's wanted order of its first region, the one
||| its demands asked an index for). The binding region and its tests share a base probe offset.
planShape :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} -> ProbeIndex {s} ip -> PlanInputs {r} {s} ip -> Nat -> Facts {r} q at -> List InnerRegionSize -> Want WantedKey ->
  Rel renv cenv h -> List Bool -> Either PlanRefusal (Shape {r} ip h)
planShape pidx inp base facts _ want (Join hd atoms sel proj sob _) = \rm => planRegionShape pidx rm inp base facts hd atoms sel proj sob want AllRows
planShape pidx inp base facts vs want (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) =
  \rm => planTested pidx rm inp base facts vs bound hd selB projB sob want AllRows
planShape pidx inp base facts vs want q@(DJoin DSemi _ _ SemiOut _) = planChain pidx inp base facts vs q want AllRows
planShape pidx inp base facts vs want q@(DJoin DAnti _ _ AntiOut _) = planChain pidx inp base facts vs q want AllRows
planShape pidx inp base facts vs want q@(DJoin DInner _ _ (InnerOut _ _) _) = planChain pidx inp base facts vs q want AllRows
planShape pidx inp base facts vs want (OrderLimit rg (ExactOrder ob lim) _) = \rm =>
  case lim of
    Unlimited => planOrdered pidx rm inp base facts vs rg want (pageLimit inp.page) >>= orderedBy rg ob
    LimitTo e => planOrdered pidx rm inp base facts vs rg want (FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender inp.catalogue (mappedStmt rm st)) e))) >>= orderedBy rg ob
planShape _ _ _ _ _ _ (OrderLimit _ (NearestFirst _ _) _) = \_ => Left (FormNotPlanned NearestFirstOrder)
planShape _ _ _ _ _ _ (GroupBy _ _ _ _) = \_ => Left (FormNotPlanned AggregationRead)
planShape _ _ _ _ _ _ (FacetUnion _ _ _ _) = \_ => Left (FormNotPlanned NestedUnionPlanned)
planShape _ _ _ _ _ _ (Fix _ _ _) = \_ => Left (FormNotPlanned RecursiveRulePlanned)
planShape _ _ _ _ _ _ (Let _ _ _) = \_ => Left (FormNotPlanned LetBindingPlanned)
planShape _ _ _ _ _ _ (DJoin _ _ _ _ _) = \_ => Left (FormNotPlanned DependentJoinPlanned)

-- Canonical structural key of a closed Rel term (with no free outer Let references) for deduplicating identical
-- SharedTest CTEs across marks, selection arms, and FacetUnion arms within one outermost statement's WITH clause.
data ClosedAtomKey : (0 r : Roster) -> Type where
  KAtomRel : QualName -> ClosedAtomKey r
  KAtomDerived : QualName -> ClosedAtomKey r
  KAtomRows : ParamKey -> List (AttrName, ScalarTy r) -> ClosedAtomKey r
  KAtomValues : List (AttrName, ScalarTy r) -> List (List Literal) -> ClosedAtomKey r
  KAtomLet : Nat -> ClosedAtomKey r
  KAtomCall : Lookup Desc.Name -> List (NamedKey r) -> ClosedAtomKey r
  KAtomSplit : Bool -> Separator -> ExprKey r -> ClosedAtomKey r
  KAtomBuiltin : Nat -> Lookup Desc.Name -> List (AttrName, ScalarTy r) -> List (ScalarTy r) -> List (ExprKey r) -> ClosedAtomKey r

Eq (ClosedAtomKey r) where
  KAtomRel a == KAtomRel b = a == b
  KAtomDerived a == KAtomDerived b = a == b
  KAtomRows p1 h1 == KAtomRows p2 h2 = andB (p1 == p2) (h1 == h2)
  KAtomValues h1 r1 == KAtomValues h2 r2 = andB (h1 == h2) (r1 == r2)
  KAtomLet a == KAtomLet b = a == b
  KAtomCall f1 a1 == KAtomCall f2 a2 = andB (f1 == f2) (a1 == a2)
  KAtomSplit l1 s1 e1 == KAtomSplit l2 s2 e2 = andB (l1 == l2) (andB (s1 == s2) (e1 == e2))
  KAtomBuiltin t1 s1 h1 ts1 a1 == KAtomBuiltin t2 s2 h2 ts2 a2 =
    andB (t1 == t2) (andB (s1 == s2) (andB (h1 == h2) (andB (ts1 == ts2) (a1 == a2))))
  _ == _ = False

data ClosedRelKey : (0 r : Roster) -> Type where
  KJoin : List (AttrName, ScalarTy r) -> List (ClosedAtomKey r) -> List (ExprKey r) -> List (ExprKey r) -> Bool -> ClosedRelKey r
  KGroupBy : List (AttrName, ScalarTy r) -> ClosedRelKey r -> List (Nat, ExprKey r) -> ClosedRelKey r
  KOrderLimit : ClosedRelKey r -> Bool -> List (ExprKey r, Bool) -> List (ExprKey r) -> ClosedRelKey r
  KUnion : ClosedRelKey r -> ClosedRelKey r -> List (ClosedRelKey r) -> ClosedRelKey r
  KFix : ClosedRelKey r -> ClosedRelKey r -> ClosedRelKey r
  KLet : ClosedRelKey r -> ClosedRelKey r -> ClosedRelKey r
  KDJoin : Nat -> ClosedRelKey r -> ClosedRelKey r -> List (ExprKey r) -> ClosedRelKey r

mutual
  eqClosedRelKey : ClosedRelKey r -> ClosedRelKey r -> Bool
  eqClosedRelKey (KJoin h1 a1 s1 p1 b1) (KJoin h2 a2 s2 p2 b2) =
    andB (h1 == h2) (andB (a1 == a2) (andB (s1 == s2) (andB (p1 == p2) (b1 == b2))))
  eqClosedRelKey (KGroupBy h1 i1 g1) (KGroupBy h2 i2 g2) =
    andB (h1 == h2) (andB (eqClosedRelKey i1 i2) (g1 == g2))
  eqClosedRelKey (KOrderLimit i1 f1 o1 l1) (KOrderLimit i2 f2 o2 l2) =
    andB (eqClosedRelKey i1 i2) (andB (f1 == f2) (andB (o1 == o2) (l1 == l2)))
  eqClosedRelKey (KUnion a1 b1 r1) (KUnion a2 b2 r2) =
    andB (eqClosedRelKey a1 a2) (andB (eqClosedRelKey b1 b2) (eqClosedRelKeys r1 r2))
  eqClosedRelKey (KFix a1 b1) (KFix a2 b2) = andB (eqClosedRelKey a1 a2) (eqClosedRelKey b1 b2)
  eqClosedRelKey (KLet a1 b1) (KLet a2 b2) = andB (eqClosedRelKey a1 a2) (eqClosedRelKey b1 b2)
  eqClosedRelKey (KDJoin k1 l1 r1 o1) (KDJoin k2 l2 r2 o2) =
    andB (k1 == k2) (andB (eqClosedRelKey l1 l2) (andB (eqClosedRelKey r1 r2) (o1 == o2)))
  eqClosedRelKey _ _ = False

  eqClosedRelKeys : List (ClosedRelKey r) -> List (ClosedRelKey r) -> Bool
  eqClosedRelKeys [] [] = True
  eqClosedRelKeys (x :: xs) (y :: ys) = andB (eqClosedRelKey x y) (eqClosedRelKeys xs ys)
  eqClosedRelKeys _ _ = False

Eq (ClosedRelKey r) where
  a == b = eqClosedRelKey a b

-- Cache of already-planned closed SharedTest CTEs, structural DPhyp plan skeletons, and the statement's pre-indexed
-- `(region, atom) -> probes` lookup map: global (`byRegion`/`byTerm`, hoistable out of fenced tests to the outermost
-- statement's WITH), local (`localByRegion`/`localByTerm`, reading enclosing `cenv` rows and kept inside the current
-- statement's own WITH), `planMemo` (wide-region DPhyp plans), and `probeIdx` (built once per `planRel` call).
record SharedCache {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkSharedCache
  byRegion : List (Nat, SharedTest {r} ip)
  byTerm : List (ClosedRelKey r, SharedTest {r} ip)
  localByRegion : List (Nat, SharedTest {r} ip)
  localByTerm : List ((List Bool, ClosedRelKey r), SharedTest {r} ip)
  planMemo : PlanMemo
  probeIdx : ProbeIndex {s} ip

emptySharedCache : ProbeIndex {s} ip -> SharedCache {r} {s} ip
emptySharedCache pidx = MkSharedCache [] [] [] [] emptyPlanMemo pidx

planRelWith : SharedCache {r} {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h, SharedCache {r} {s} ip)

export
planRelMemo : PlanMemo -> PlanInputs {r} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h, PlanMemo)
planRelMemo memo inp q =
  map (\(pr, sc) => (pr, sc.planMemo)) (planRelWith (MkSharedCache [] [] [] [] memo (buildProbeIndex inp.demands inp.seeks)) [] inp q)

export
planRel : PlanInputs {r} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h)
planRel inp q = map fst (planRelMemo emptyPlanMemo inp q)

||| A term planned as its regions (Closure's): one match region, or the arms of a split.
planRegions : ProbeIndex {s} ip -> PlanMemo -> List Bool -> PlanInputs {r} {s} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h, PlanMemo)

||| Closure enumerates every region of one arm before the next, including the body of a let. `whole` is the term whose
||| walk wants its regions' orders (Analysis.Closure's regionsUnder, the term the read's seeks were demanded of): `q`
||| itself, or an aggregation over `q` (its input wanted in its group keys' order), its regions `q`'s.
prepareRegionIn : ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> (whole : Rel {r} renv cenv w) -> Rel {r} renv cenv h -> Either PlanRefusal (Shape {r} ip h, Nat)
prepareRegionIn pidx rm inp base whole q =
  case decomposeLazy whole of
    -- the first region is the binding region (Closure visits a let's binding, then a dependent join's left side,
    -- first); the others are its tests' inner sides, then the body, each closed and sized lazily on demand
    (e0 :: es) => case e0.entry of
      Refused rs => Left (TermRefused rs)
      Internal ice => Left (TermBroken ice)
      Done e => case e.closure of
        EmptyRegion _ => Left RegionUnclosed
        Consistent facts =>
          map (\rg => (rg, base + S (length es))) (planShape pidx inp base facts (map sizeOf es) e.want q rm)
    [] => Left (TermBroken (MkIce InPlanRel (WasEmpty (EmptyOf MRegion) WholeInstallation)))
  where
    -- Inner regions inside already-planned `FencedTestSide` or `SharedTest` unions are deferred until actually read,
    -- avoiding redundant closure and simplex work on subtrees that `planShape` skips.
    sizeOf : LazyRegionEntry rg -> InnerRegionSize
    sizeOf lr = LazyInner (Delay (case lr.entry of
      Refused rs => Left (TermRefused rs)
      Internal ice => Left (TermBroken ice)
      Done e => case e.closure of
        Consistent f => Right (Just (MkRegionSize (Delay (boundOf inp.sizes f (atomsOf f) noClasses))
                                (\i => mapLookup (\a => boundOf inp.sizes f [a] noClasses) (atomAt f i))
                                (\i => mapLookup (seekVisits inp.sizes f) (atomAt f i))))
        EmptyRegion _ => Right Nothing))

||| How a union arm reads a let. Inlined: its bound a binding under its chain of tests (a match region of a bag, or a
||| semijoin, antijoin or mark over one) read by a body of that binding alone, planned as the binding's regions
||| (planTested). Fenced: any other let, its bound a statement of its own planned before the arm and read by the arm's
||| region as a fence (underLet), the arm then its body (armOf).
data LetForm : Rel {r} renv cenv l -> Rel {r} (l :: renv) cenv h -> Type where
  InlinedLet : LetForm {r} bound body
  FencedLet : LetForm {r} bound body

letForm : (bound : Rel {r} renv cenv l) -> (body : Rel {r} (l :: renv) cenv h) -> LetForm bound body
letForm (Join _ _ _ _ BagHead _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) = InlinedLet
letForm (DJoin DSemi _ _ SemiOut _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) = InlinedLet
letForm (DJoin DAnti _ _ AntiOut _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) = InlinedLet
letForm (DJoin DInner _ _ (InnerOut _ _) _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) = InlinedLet
letForm (DJoin DMark _ _ (MarkOut _ _) _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) = InlinedLet
letForm _ _ = FencedLet

||| A union arm as its region plans it: its hoisted lets' references (`lets`, as PlanInputs holds them, innermost first),
||| its first region `base` (after its hoisted lets' bounds), its closed test sides, its own hoisted `Let` CTEs, and its
||| region term under those lets.
record UnionArm {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 cenv : List (Heading r)) (0 h : Heading r) where
  constructor MkUnionArm
  lets : List SharedLetRef
  base : Nat
  sides : List (Nat, BindingSide {r} ip)
  letCtes : List (SharedTest {r} ip)
  {0 armEnv : List (Heading r)}
  term : Rel {r} armEnv cenv h

||| An arm's inputs: the union's, under the arm's lets, regions and closed sides.
armInputs : PlanInputs {r} ip -> UnionArm {r} ip cenv h -> PlanInputs {r} ip
armInputs inp a = { lets := a.lets, regionBase := a.base, closed := a.sides } inp

||| An ordered and limited union's arm: its term under the union's order and limit.
armOrdered : OrderSpec {r} cenv h -> UnionArm {r} ip cenv h -> UnionArm {r} ip cenv h
armOrdered spec (MkUnionArm ls b ss lcs t) = MkUnionArm ls b ss lcs (mkOrderLimit t spec)

prepareRegion : ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> Rel {r} renv cenv h -> Either PlanRefusal (Shape {r} ip h, Nat)
prepareRegion pidx rm inp base q = prepareRegionIn pidx rm inp base q q

-- Parameter-to-literal equality conjuncts in an arm's binding selection: used to prove FacetUnion arms mutually
-- exclusive when every arm binds one shared parameter to pairwise distinct literals.
paramLitEq : Expr {r} ctx TyBool -> List (ParamKey, Literal)
paramLitEq (EApply (FnCompare CmpEq _) (ArgCons (EParam p _) (ArgCons (ELit _ v) ArgNil))) = [(ByName p, v)]
paramLitEq (EApply (FnCompare CmpEq _) (ArgCons (ELit _ v) (ArgCons (EParam p _) ArgNil))) = [(ByName p, v)]
paramLitEq _ = []

armParamGuards : Rel {r} renv cenv h -> List (ParamKey, Literal)
armParamGuards (Join _ _ sel _ _ _) = concatMap paramLitEq (concatMap conjuncts sel)
armParamGuards (DJoin DSemi l _ SemiOut _) = armParamGuards l
armParamGuards (DJoin DAnti l _ AntiOut _) = armParamGuards l
armParamGuards (Let bound body@(Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) =
  armParamGuards bound ++ armParamGuards body
armParamGuards (Let _ body _) = armParamGuards body
armParamGuards _ = []

-- Two arms' parameter-to-literal guards are mutually exclusive if some parameter is equated to different literals in them.
guardsDisjoint : List (ParamKey, Literal) -> List (ParamKey, Literal) -> Bool
guardsDisjoint ga gb = any (\(p, va) => any (\(q, vb) => andB (p == q) (va /= vb)) gb) ga

-- Whether every pair of arms is pairwise disjoint by parameter-to-literal guards (handles orthogonal multi-parameter
-- splits such as (facet, clauseMode) as well as single-parameter splits).
pairwiseDisjoint : List (List (ParamKey, Literal)) -> Bool
pairwiseDisjoint [] = True
pairwiseDisjoint (g :: gs) = andB (all (guardsDisjoint g) gs) (pairwiseDisjoint gs)

disjointByParam : List1 (Rel {r} renv cenv h) -> Bool
disjointByParam (a ::: as) = pairwiseDisjoint (map armParamGuards (a :: as))

-- Whether a prepared shape's own arms are pairwise disjoint (never Split with RuleSet).
shapeDisjoint : Shape {r} ip h -> Bool
shapeDisjoint (OneRegion _) = True
shapeDisjoint (Split _ _ _ RuleSet) = False
shapeDisjoint (Split _ _ _ _) = True

-- The Statement's ArmRows for a union: ArmSet / ArmBag (UNION ALL) when arms are proved mutually exclusive and no arm
-- split required deduplication; RuleSet (UNION) otherwise.
unionArmRows : Bool -> List1 (ArmInput {r} ip h) -> ArmRows
unionArmRows False _ = RuleSet
unionArmRows True arms =
  if all (\a => isSet (armInputRows a)) (forget arms) then ArmSet
  else if all (\a => isDistinct (armInputRows a)) (forget arms) then ArmBag
  else RuleSet
  where
    isSet : RowsKind -> Bool
    isSet SetRows = True
    isSet _ = False
    isDistinct : RowsKind -> Bool
    isDistinct SetRows = True
    isDistinct DedupedRows = True
    isDistinct _ = False

-- The first row of a context is its first heading: a column of row 0 is a column of that heading.
0 rowZero : {0 inner, h : (Heading r)} -> Found inner = Found h -> h = inner
rowZero Refl = Refl

-- count(*) is a natural (or legacy int8) whatever it counts.
0 countTyOf : AggTyping {r} AggCount a rg -> CountTy {r} rg
countTyOf (CountRows ct) = ct

||| An aggregation's head as a grouped statement's items: each grouping term and aggregate argument a column of the
||| aggregated input (row 0, Check.Program's inner relation of grouping terms and arguments), a count of no argument.
groupItems : (fs : List (Attribute r)) -> Grouping {r} (inner :: cenv) fs -> Either PlanRefusal (GroupItems {r} inner fs)
groupItems [] GroupNil = Right NoGroupItems
groupItems (f :: fs) (GroupKey (ECol (MkRowIx Z prf) c) rest) =
  map (GroupKeyItem (columnIdent f.attributeName) (replace {p = \x => ColIx x (attributeTy f)} (rowZero prf) c))
    (groupItems fs rest)
groupItems (_ :: _) (GroupKey _ _) = Left (FormNotPlanned GroupingTermBeyondColumn)
groupItems (f :: fs) (GroupAgg AggCount _ typing rest) =
  map (GroupCountItem (columnIdent f.attributeName) (countTyOf typing)) (groupItems fs rest)
groupItems (f :: fs) (GroupAgg fn {a} (ECol (MkRowIx Z prf) c) typing rest) =
  map (GroupAggItem (columnIdent f.attributeName) fn (replace {p = \x => ColIx x a} (rowZero prf) c) typing)
    (groupItems fs rest)
groupItems (_ :: _) (GroupAgg _ _ _ _) = Left (FormNotPlanned AggregateTermBeyondColumn)

||| A limit as the rows a plan keeps.
rowLimitOf : List Bool -> (CatalogRender r) -> Limit {r} cenv -> (RowLimit r)
rowLimitOf _ _ Unlimited = AllRows
rowLimitOf rm cat (LimitTo e) = FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender cat (mappedStmt rm st)) e))

-- A grouped aggregation prepared as one union arm (GroupedBody): its inner problem planned as one region under
-- `whole`'s wanted group-key order, its output items carried on `GroupedInput`.
prepareGroupedArm : ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> (whole : Rel {r} renv cenv w) -> (hd : Heading r) -> Rel {r} renv cenv inner
                 -> GroupItems {r} inner (attributes hd) -> List (SqlIdent, SortDir) -> RowLimit r
                 -> Either PlanRefusal (Shape {r} ip hd, Nat)
prepareGroupedArm pidx rm inp base whole hd input items order limit = case headingOfRel input of
  MkHeadingOf _ => do
    (sh, nextReg) <- prepareRegionIn pidx rm ({ page := WholeResult, multiplicity := KeepDeclaredRows } inp) base whole input
    case sh of
      OneRegion (MkPrepared (MkArmInput next (ProblemBody (MkProblemInput p out sql d)))) =>
        Right (OneRegion (MkPrepared (MkArmInput next (GroupedBody (MkGroupedInput p out sql d items order limit)))), nextReg)
      OneRegion (MkPrepared (MkArmInput _ (RowBody _))) => Left (FormNotPlanned AggregationOverNoRelation)
      OneRegion (MkPrepared (MkArmInput _ (GroupedBody _))) => Left (FormNotPlanned AggregationRead)
      Split _ _ _ _ => Left (FormNotPlanned AggregationOverSplitSemijoin)

-- One arm of a FacetUnion prepared: a grouped aggregation (or ordered grouped aggregation) as GroupedBody; any other
-- arm as its region(s).
prepareUnionArm : ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Nat -> Rel {r} renv cenv h -> Either PlanRefusal (Shape {r} ip h, Nat)
prepareUnionArm pidx rm inp base q@(GroupBy hd input g _) = do
  items <- groupItems (attributes hd) g
  prepareGroupedArm pidx rm inp base q hd input items [] AllRows
prepareUnionArm pidx rm inp base q@(OrderLimit (GroupBy hd input g _) (ExactOrder ob lim) _) = do
  order <- traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys)
  items <- groupItems (attributes hd) g
  lim' <- case (lim, inp.page) of
    (LimitTo e, _) => Right (rowLimitOf rm inp.catalogue (LimitTo e))
    (Unlimited, WholeResult) => Right AllRows
    (Unlimited, FirstPage) => Right (pageLimit FirstPage)
    (Unlimited, AfterAnchor) => Left (FormNotPlanned AggregationRead)
    (Unlimited, AtPosition _) => Left (PositionedNotBounded PositionedResidual)
  -- An unlimited union arm's own order is dropped (the union sorts once above the append, matching Plan.Select.armFaults);
  -- a limited arm keeps its order so its first rows feed the merge.
  let armOrder = case lim' of
        AllRows => []
        FirstRows _ => order
  prepareGroupedArm pidx rm inp base q hd input items armOrder lim'
prepareUnionArm pidx rm inp base q = prepareRegion pidx rm inp base q

-- Prepare every satisfiable arm of a union, dropping unsatisfiable (`Left RegionUnclosed`, EmptyRegion) arms since
-- A ∪ ∅ = A. Each surviving arm consumes all its regions and reserves plan names past its occurrences and fences.
prepareLiveArms : ProbeIndex {s} ip -> List Bool -> PlanInputs {r} {s} ip -> List (UnionArm {r} ip cenv h)
               -> Either PlanRefusal (List (UnionArm {r} ip cenv h, Shape {r} ip h), Bits32)
prepareLiveArms _ _ inp [] = Right ([], inp.firstFree)
prepareLiveArms pidx rm inp (a :: as) = case prepareUnionArm pidx rm (armInputs inp a) a.base a.term of
  Left RegionUnclosed => prepareLiveArms pidx rm inp as
  Left why => Left why
  Right (rg, _) =>
    map (\(more, free) => ((a, rg) :: more, free))
        (prepareLiveArms pidx rm ({ firstFree := freeAfter rg } inp) as)

selectSingleProblem : PlanMemo -> RowMultiplicity -> (hd : Heading r) -> (p : Problem {r} ip) -> (0 out : p.top.output = hd)
                   -> RegionSql {r} ip -> (0 d : RowsDistinct {r} q p.top.rowsKind) -> Either PlanRefusal (PlanEntry {r} ip hd, PlanMemo)
selectSingleProblem memo KeepDeclaredRows hd (MkProblem (MkJoinRegion outH rOf rels edges locals consts probes want lim BagRows) fits fs oracle) out sql _ =
  map (\(e, m) => (replace {p = PlanEntry ip} out e, m))
      (selectPlanMemo memo (MkProblem (MkJoinRegion outH rOf rels edges locals consts probes want lim DedupedRows) fits fs oracle) sql (RowsDeduped {q = q}))
selectSingleProblem memo _ hd p out sql d =
  map (\(e, m) => (replace {p = PlanEntry ip} out e, m)) (selectPlanMemo memo p sql d)

-- Select a single surviving shape of a `FacetUnion` directly as a standalone statement (avoiding a 1-arm UNION /
-- setop_1 mismatch in pg_plan_advice) while preserving `FacetUnion`'s declared set deduplication when `KeepDeclaredRows`.
selectSingleUnionShape : PlanMemo -> RowMultiplicity -> (hd : Heading r) -> Shape {r} ip hd
                      -> Either PlanRefusal (PlanEntry {r} ip hd, PlanMemo)
selectSingleUnionShape memo mult hd (OneRegion (MkPrepared (MkArmInput _ (ProblemBody (MkProblemInput p out sql d))))) =
  selectSingleProblem memo mult hd p out sql d
selectSingleUnionShape memo _ _ (OneRegion (MkPrepared (MkArmInput _ (RowBody row)))) =
  Right (MkPlanEntry (OneRow row) [], memo)
selectSingleUnionShape memo _ _ (OneRegion (MkPrepared (MkArmInput _ (GroupedBody g)))) =
  selectGroupedMemo memo g.problem g.sql g.distinct g.outIs g.items g.order g.limit
selectSingleUnionShape memo _ hd (Split subArms subOrder subLim subRk) =
  selectArmsMemo memo hd subArms subOrder subLim subRk

||| A union of rules: each satisfiable arm planned as its own statement (under its fenced lets, beside its closed test
||| sides: armOf), unsatisfiable (`RegionUnclosed`) arms dropped, the union ordered by the output labels its keys name
||| and limited by `limit`. If exactly one arm survives, it is emitted directly as a single statement (applying
||| `wholeOrder` when the union was ordered as a whole).
planUnion : List Bool -> PlanInputs {r} {s} ip -> SharedCache {r} {s} ip -> List1 (UnionArm {r} ip cenv h)
         -> List (OrderKey (h :: cenv)) -> Maybe (OrderSpec {r} cenv h) -> RowLimit r -> Bool
         -> Either PlanRefusal (PlannedRel ip h, SharedCache {r} {s} ip)
planUnion rm inp cache arms@(a ::: _) keys wholeOrder limit disjoint = case headingOfRel a.term of
  MkHeadingOf hd => do
    order <- traverseE (unionOrder hd) keys
    (live, free) <- prepareLiveArms cache.probeIdx rm inp (forget arms)
    case live of
      [] => Left RegionUnclosed
      [(u, sh0)] => do
        (sh, free') <- case wholeOrder of
          Nothing => Right (sh0, free)
          Just spec => map (\(rg, _) => (rg, freeAfter rg)) (prepareUnionArm cache.probeIdx rm (armInputs inp u) u.base (mkOrderLimit u.term spec))
        (entry, memo') <- selectSingleUnionShape cache.planMemo inp.multiplicity hd sh
        Right (withShared (nubShared (u.letCtes ++ sharedOf u.sides)) (MkPlannedRel entry free'), { planMemo := memo' } cache)
      ((u1, rg1) :: rest@(_ :: _)) => do
        let allArms = case shapeArms rg1 of { x ::: xs => x ::: (xs ++ concatMap (\(_, r0) => forget (shapeArms r0)) rest) }
            allDisj = andB disjoint (andB (shapeDisjoint rg1) (all (\(_, r0) => shapeDisjoint r0) rest))
            rk = unionArmRows allDisj allArms
            shs = nubShared (concatMap (\(u, _) => u.letCtes ++ sharedOf u.sides) ((u1, rg1) :: rest))
        (entry, memo') <- selectArmsMemo cache.planMemo hd allArms order limit rk
        Right (withShared shs (MkPlannedRel entry free), { planMemo := memo' } cache)

||| An aggregation (γ) over one region: the region planned as its inner problem (its seeks and fences as any read's),
||| its head the grouped items, ordered by the output labels `order` and limited by `limit`. Its rows are distinct by
||| their keys, which its GROUP BY forms; its bound and cost are its inner problem's (one more pass groups its rows). Its
||| region is wanted as `whole` (the aggregation, or the order over it, its read's demands were of) wants it: in its group
||| keys' order, so an index in (equality columns, keys) order hands it over grouped, no sort above it.
planGrouped : ProbeIndex {s} ip -> PlanMemo -> List Bool -> PlanInputs {r} {s} ip -> (hd : (Heading r)) -> (whole : Rel {r} renv cenv w) -> Rel {r} renv cenv inner
           -> GroupItems {r} inner (attributes hd) -> List (SqlIdent, SortDir) -> (RowLimit r)
           -> Either PlanRefusal (PlannedRel {r} ip hd, PlanMemo)
planGrouped pidx memo rm inp hd whole input items order limit = case headingOfRel input of
 MkHeadingOf _ => do
  (sh, _) <- prepareRegionIn pidx rm ({ page := WholeResult, multiplicity := KeepDeclaredRows } inp) inp.regionBase whole input
  case sh of
    OneRegion (MkPrepared (MkArmInput next (ProblemBody (MkProblemInput p out sql d)))) => do
      (entry, memo') <- selectGroupedMemo memo p sql d out items order limit
      Right (MkPlannedRel entry next.planNumber, memo')
    OneRegion (MkPrepared (MkArmInput _ (RowBody _))) => Left (FormNotPlanned AggregationOverNoRelation)
    OneRegion (MkPrepared (MkArmInput _ (GroupedBody _))) => Left (FormNotPlanned AggregationRead)
    Split _ _ _ _ => Left (FormNotPlanned AggregationOverSplitSemijoin)

||| One grouped item, the item at some position of a grouping's head: a key's inner column, a count, or an aggregate
||| of an inner column, each of the type that position holds.
data ItemAt : {0 r : Roster} -> (inner : Heading r) -> ScalarTy r -> Type where
  KeyAt : ColIx {r} inner tp -> ItemAt inner tp
  CountAt : (0 isCount : CountTy {r} tp) -> ItemAt {r} inner tp
  AggAt : (fn : AggFn) -> {a : ScalarTy r} -> ColIx {r} inner a -> (0 typing : AggTyping {r} fn a tp) -> ItemAt inner tp

itemAt : GroupItems {r} inner fs -> (pos : Nat) -> (0 prf : fieldTyAt fs pos = Found tp) -> ItemAt inner tp
itemAt NoGroupItems _ Refl impossible
itemAt (GroupKeyItem _ c _) Z Refl = KeyAt c
itemAt (GroupCountItem _ i _) Z Refl = CountAt i
itemAt (GroupAggItem _ fn c t _) Z Refl = AggAt fn c t
itemAt (GroupKeyItem _ _ rest) (S n) prf = itemAt rest n prf
itemAt (GroupCountItem _ _ rest) (S n) prf = itemAt rest n prf
itemAt (GroupAggItem _ _ _ _ rest) (S n) prf = itemAt rest n prf

||| A grouping's items read through a projection of its head (a dependent join's output over its grouped right side,
||| row 0): each projected field the item at the head column it names, labelled the field's own name. A field that is
||| no head column is a grouping term beyond a column.
itemsThrough : (fs : List (Attribute r)) -> GroupItems {r} inner (attributes hd) -> Proj {r} (hd :: ctx) fs
            -> Either PlanRefusal (GroupItems {r} inner fs)
itemsThrough [] _ ProjNil = Right NoGroupItems
itemsThrough (f :: fs) items (ProjCons (ECol (MkRowIx Z prf) (MkColIx pos _ cprf)) rest) =
  let label = columnIdent f.attributeName in
  map (\more => case itemAt items pos (replace {p = \x => fieldTyAt (attributes x) pos = Found (attributeTy f)} (rowZero prf) cprf) of
         KeyAt c => GroupKeyItem label c more
         CountAt i => GroupCountItem label i more
         AggAt fn c t => GroupAggItem label fn c t more)
    (itemsThrough fs items rest)
itemsThrough (_ :: _) _ (ProjCons _ _) = Left (FormNotPlanned GroupingTermBeyondColumn)

||| A nested child's groups: `parents djoin γ(R(parent))`, each parent row's groups of R's rows under it. The parent
||| rows are a nested child's (an AtomRows of RowsOfParent, the one left side whose statement is printed under parents,
||| Plan.Project's UnderParents, which groups by the parent-row number before the keys, so each parent's groups stay its
||| own). Its order is by output labels after the parent-row number, and it keeps every row (a limit would be per
||| parent, which one statement over all parents does not give).
public export
data GroupedChild : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Rel {r} renv cenv h -> Type where
  ||| `parents djoin_p γ_g(input)`, ordered by `order` (its output labels).
  MkGroupedChild : {0 renv, cenv : List (Heading r)} -> (ch : Heading r) -> {0 q : Rel {r} renv cenv ch} -> (left : Rel {r} renv cenv l)
                -> (hd : Heading r) -> (input : Rel renv (l :: cenv) inner) -> Grouping (inner :: l :: cenv) (attributes hd)
                -> Proj (hd :: l :: cenv) (attributes ch) -> (order : List (OrderKey {r} (ch :: cenv))) -> GroupedChild q
  ||| Any other term.
  NotGroupedChild : GroupedChild q

export
groupedChild : (q : Rel {r} renv cenv h) -> GroupedChild q
groupedChild (DJoin DInner left@(Join _ (AtomsSnoc AtomsNil (AtomRows RowsOfParent _)) [] _ BagHead _) (GroupBy hd input g _) (InnerOut ch p) _) =
  MkGroupedChild ch left hd input g p []
groupedChild (OrderLimit (DJoin DInner left@(Join _ (AtomsSnoc AtomsNil (AtomRows RowsOfParent _)) [] _ BagHead _) (GroupBy hd input g _) (InnerOut ch p) _) (ExactOrder ob Unlimited) _) =
  MkGroupedChild ch left hd input g p (ob.firstKey :: ob.laterKeys)
groupedChild _ = NotGroupedChild

||| A grouped child's one region: its grouped input lifted under the parent rows (Opt.Decorrelate's `lateralLift`) and
||| fused with them (`regionFusion`), so its groups read one join of the parent rows and the input's atoms, never the
||| input once per parent. Its seeks are demanded of this region (Plan.Catalogue readyChildren, `plannedRegions`), the
||| region the plan reads.
fusedUnder : Rel {r} renv cenv l -> Rel renv (l :: cenv) inner -> Either PlanRefusal (Rel {r} renv cenv inner)
fusedUnder left input = case headingOfRel input of
  MkHeadingOf inner => case lateralLift left input inner (identityProj inner) of
    LiftsTo _ _ body _ => case regionFusion (mkLet left body) of
      Contractum fused _ _ _ _ => Right fused
      NoRedex => Left (FormNotPlanned OrderBeyondOneRegion)
      Inconsistent ice => Left (TermBroken ice)
    NoLift => Left (FormNotPlanned OrderBeyondOneRegion)
    LiftBroken ice => Left (TermBroken ice)

||| A grouped child as Analysis.Closure walks it: its fused region, and the aggregation over it, the term its seeks are
||| demanded of (`plannedRegions`) and its plan reads its region's wanted order off (`planGrouped`), its region wanted in
||| its group keys' order. A group key reading the parent row is a grouping term beyond a column.
record ChildGroups {0 r : Roster} (renv, cenv : List (Heading r)) (inner, hd : Heading r) where
  constructor MkChildGroups
  fused : Rel {r} renv cenv inner
  whole : Rel {r} renv cenv hd

childGroups : Rel {r} renv cenv l -> (hd : Heading r) -> Rel renv (l :: cenv) inner -> Grouping (inner :: l :: cenv) (attributes hd)
           -> Either PlanRefusal (ChildGroups {r} renv cenv inner hd)
childGroups left hd input g = do
  fused <- fusedUnder left input
  case strengthenRel (Thinned (Drop ThinId)) (mkGroupBy hd (thinRel (Drop ThinId) fused) g) of
    StrongRel whole => Right (MkChildGroups fused whole)
    RelReadsDropped => Left (FormNotPlanned GroupingTermBeyondColumn)

||| The term whose regions a term's plan reads, and so whose seeks it demands: a grouped child's aggregation over its
||| fused region (`childGroups`); any other term itself.
public export
data PlannedRegions : {0 r : Roster} -> Type where
  RegionsOf : Rel {r} renv cenv h -> PlannedRegions {r}

export
plannedRegions : Rel {r} renv cenv h -> Either PlanRefusal (PlannedRegions {r})
plannedRegions q = case groupedChild q of
  MkGroupedChild _ left hd input g _ _ => map (\o => RegionsOf o.whole) (childGroups left hd input g)
  NotGroupedChild => Right (RegionsOf q)




||| A dependent join planned: a grouped child (`groupedChild`) as one Grouped over its fused region; any other as its
||| regions.
groupedOr : ProbeIndex {s} ip -> PlanMemo -> List Bool -> PlanInputs {r} {s} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h, PlanMemo)
groupedOr pidx memo rm inp q = case groupedChild q of
  MkGroupedChild ch left hd input g p keys => do
    over <- childGroups left hd input g
    order <- traverseE (unionOrder ch) keys
    items <- groupItems (attributes hd) g
    shown <- itemsThrough (attributes ch) items p
    planGrouped pidx memo rm inp ch over.whole over.fused shown order AllRows
  NotGroupedChild => planRegions pidx memo rm inp q

||| Hoist a planned `FencedLet` bound into one shared CTE (`MkSharedLet`), flattening its own shared CTEs ahead of it
||| in topological WITH order, and push a lightweight `SharedLetRef` onto `inp.lets` so every region/arm/test reading
||| the let scans the CTE by name instead of copying the bound `PlanEntry`.
hoistLet : PlanInputs {r} ip -> Rel {r} renv cenv l -> PlannedRel {r} ip l
        -> (List (SharedTest {r} ip), PlanInputs {r} ip)
hoistLet inp bound set = case headingOfRel bound of
  MkHeadingOf l' =>
    let nm = MkPlanName set.nextFree
        gr = (statementCost set.entry).growth
        cp = entryHasParent set.entry
        ctes = set.entry.shared ++ [MkSharedLet nm {bodyHeading = l'} (MkPlanEntry set.entry.node [])]
        (seeding', lp) = case inp.seeding of
          DefaultSeeding => (DefaultSeeding, NoPin)
          PinSeeding env =>
            let earlierPins = map (\lr => (lr.cteName, lr.pin)) inp.lets
                (env', pins', _, _) = extendSharedPinEnv env earlierPins ctes
                pHere = case find (\x => fst x == nm) pins' of
                          Just (_, p) => p
                          Nothing => NoPin in
            (PinSeeding env', pHere)
        ref = MkSharedLetRef nm gr cp lp
        inp' = { firstFree := set.nextFree + 1
               , lets $= (ref ::)
               , regionBase $= (+ regionCount bound)
               , seeding := seeding' } inp
     in (ctes, inp')

-- Column positions of correlation row `depth` that a term reads anywhere inside it (sparse, deduplicated): used to
-- bind only the columns a correlated fenced existence test actually references, keeping `needs` exact and preventing
-- `ColumnNotExposed`.
mutual
  colsAtRow : Nat -> List (Nat, Nat) -> List Nat
  colsAtRow target = map snd . filter (\(row, _) => row == target)

  exprsAtRow : Nat -> List (Expr {r} ctx tp) -> List Nat
  exprsAtRow target = concatMap (colsAtRow target . exprCols)

  projAtRow : Nat -> Proj {r} ctx fs -> List Nat
  projAtRow _ ProjNil = []
  projAtRow target (ProjCons e rest) = colsAtRow target (exprCols e) ++ projAtRow target rest

  namedAtRow : Nat -> NamedArgs {r} ctx -> List Nat
  namedAtRow _ NamedNil = []
  namedAtRow target (NamedCons _ _ e rest) = colsAtRow target (exprCols e) ++ namedAtRow target rest

  builtinAtRow : Nat -> Builtin {r} ctx f -> List Nat
  builtinAtRow target (BRest a b) = colsAtRow target (exprCols a ++ exprCols b)
  builtinAtRow target (BSplit a _) = colsAtRow target (exprCols a)
  builtinAtRow target (BSplitLast a _) = colsAtRow target (exprCols a)
  builtinAtRow target (BTokens a) = colsAtRow target (exprCols a)
  builtinAtRow target (BSeries a b) = colsAtRow target (exprCols a ++ exprCols b)
  builtinAtRow target (BSumArm _ c _ _ _ _) = colsAtRow target (exprCols c)

  atomsAtRow : Nat -> Atoms {r} renv cenv out -> List Nat
  atomsAtRow _ AtomsNil = []
  atomsAtRow d (AtomsSnoc rest (AtomCall _ _ args)) = atomsAtRow d rest ++ namedAtRow d args
  atomsAtRow d (AtomsSnoc rest _) = atomsAtRow d rest
  atomsAtRow d (AtomsBuiltin rest b _) = atomsAtRow d rest ++ builtinAtRow (atomsCount rest + d) b

  groupingAtRow : Nat -> Grouping {r} ctx fs -> List Nat
  groupingAtRow _ GroupNil = []
  groupingAtRow target (GroupKey e rest) = colsAtRow target (exprCols e) ++ groupingAtRow target rest
  groupingAtRow target (GroupAgg _ e _ rest) = colsAtRow target (exprCols e) ++ groupingAtRow target rest

  orderKeysAtRow : Nat -> List (OrderKey {r} ctx) -> List Nat
  orderKeysAtRow _ [] = []
  orderKeysAtRow target (MkOrderKey e _ :: rest) = colsAtRow target (exprCols e) ++ orderKeysAtRow target rest

  orderSpecAtRow : Nat -> OrderSpec {r} cenv h -> List Nat
  orderSpecAtRow d (ExactOrder ob lim) =
    orderKeysAtRow (S d) (ob.firstKey :: ob.laterKeys)
    ++ (case lim of { Unlimited => []; LimitTo e => colsAtRow d (exprCols e) })
  orderSpecAtRow d (NearestFirst ob e) =
    orderKeysAtRow (S d) (ob.firstKey :: ob.laterKeys) ++ colsAtRow d (exprCols e)

  outerColsRel : Nat -> Rel {r} renv cenv h -> List Nat
  outerColsRel d (Join _ atoms sel proj _ _) =
    let k = atomsCount atoms in
    atomsAtRow d atoms ++ exprsAtRow (k + d) sel ++ projAtRow (k + d) proj
  outerColsRel d (GroupBy _ input g _) = outerColsRel d input ++ groupingAtRow (S d) g
  outerColsRel d (OrderLimit input spec _) = outerColsRel d input ++ orderSpecAtRow d spec
  outerColsRel d (FacetUnion a b rest _) = outerColsRel d a ++ outerColsRel d b ++ outerColsRels d rest
  outerColsRel d (Fix base arm _) = outerColsRel d base ++ outerColsRel d arm
  outerColsRel d (Let bound body _) = outerColsRel d bound ++ outerColsRel d body
  outerColsRel d (DJoin _ left right out _) =
    outerColsRel d left ++ outerColsRel (S d) right ++ doutAtRow (S (S d)) out
    where
      doutAtRow : Nat -> DOut {r} dk cenv dl dr dh -> List Nat
      doutAtRow target (InnerOut _ p) = projAtRow target p
      doutAtRow target (MarkOut _ p) = projAtRow target p
      doutAtRow _ SemiOut = []
      doutAtRow _ AntiOut = []

  outerColsRels : Nat -> List (Rel {r} renv cenv h) -> List Nat
  outerColsRels _ [] = []
  outerColsRels d (q :: qs) = outerColsRel d q ++ outerColsRels d qs

outerColsRead : Nat -> Rel {r} renv cenv h -> List Nat
outerColsRead d q = nub (outerColsRel d q)

-- Whether a closed Rel term references no enclosing Let binding (`AtomLet` only at `letPos < depth`), so its
-- SharedTest CTE depends solely on statement parameters and stored relations and may be safely deduplicated across
-- marks, selection arms, and FacetUnion arms in the same outermost WITH clause.
mutual
  noFreeLetsAtoms : Nat -> Atoms {r} renv cenv out -> Bool
  noFreeLetsAtoms _ AtomsNil = True
  noFreeLetsAtoms d (AtomsSnoc rest (AtomLet _ ix)) = andB (letPos ix < d) (noFreeLetsAtoms d rest)
  noFreeLetsAtoms d (AtomsSnoc rest _) = noFreeLetsAtoms d rest
  noFreeLetsAtoms d (AtomsBuiltin rest _ _) = noFreeLetsAtoms d rest

  noFreeLets : Nat -> Rel {r} renv cenv h -> Bool
  noFreeLets d (Join _ atoms _ _ _ _) = noFreeLetsAtoms d atoms
  noFreeLets d (GroupBy _ input _ _) = noFreeLets d input
  noFreeLets d (OrderLimit input _ _) = noFreeLets d input
  noFreeLets d (FacetUnion a b rest _) = andB (noFreeLets d a) (andB (noFreeLets d b) (noFreeLetsList d rest))
  noFreeLets d (Fix base arm _) = andB (noFreeLets d base) (noFreeLets (S d) arm)
  noFreeLets d (Let bound body _) = andB (noFreeLets d bound) (noFreeLets (S d) body)
  noFreeLets d (DJoin _ left right _ _) = andB (noFreeLets d left) (noFreeLets d right)

  noFreeLetsList : Nat -> List (Rel {r} renv cenv h) -> Bool
  noFreeLetsList _ [] = True
  noFreeLetsList d (q :: qs) = andB (noFreeLets d q) (noFreeLetsList d qs)

-- Canonical structural key of a closed Rel term using `ExprKey` (no free outer Lets).
mutual
  headingColsKey : Heading r -> List (AttrName, ScalarTy r)
  headingColsKey hd = map (\a => (a.attributeName, attributeTy a)) hd.attributes

  litRowKeys : LitRow {r} fs -> List Literal
  litRowKeys LitNil = []
  litRowKeys (LitCons v rest) = v :: litRowKeys rest

  builtinKey : Builtin {r} ctx f -> ClosedAtomKey r
  builtinKey (BRest a b) = KAtomBuiltin 0 Missing [] [] [exprKey a, exprKey b]
  builtinKey (BSplit a sep) = KAtomSplit False sep (exprKey a)
  builtinKey (BSplitLast a sep) = KAtomSplit True sep (exprKey a)
  builtinKey (BTokens a) = KAtomBuiltin 3 Missing [] [] [exprKey a]
  builtinKey (BSeries a b) = KAtomBuiltin 4 Missing [] [] [exprKey a, exprKey b]
  builtinKey (BSumArm cellTy c _ _ tag fields) = KAtomBuiltin 5 (case Desc.mkName tag of { IsName n => Found n; EmptyName => Missing }) (headingColsKey fields) [cellTy] [exprKey c]

  atomsKeys : Atoms {r} renv cenv out -> List (ClosedAtomKey r)
  atomsKeys AtomsNil = []
  atomsKeys (AtomsSnoc rest a) = atomsKeys rest ++ [atomKey a]
    where
      atomKey : Atom {r} renv cenv ah -> ClosedAtomKey r
      atomKey (AtomRel (MkRelRef q _ _ _)) = KAtomRel q
      atomKey (AtomDerived (MkDerivedRef q _ _)) = KAtomDerived q
      atomKey (AtomRows p hd) = KAtomRows (rowsKey p) (headingColsKey hd)
      atomKey (AtomValues hd rows) = KAtomValues (headingColsKey hd) (map litRowKeys rows)
      atomKey (AtomLet _ ix) = KAtomLet (letPos ix)
      atomKey (AtomCall fn _ args) = KAtomCall (case Desc.mkName fn of { IsName n => Found n; EmptyName => Missing }) (namedKeys args)
  atomsKeys (AtomsBuiltin rest b _) = atomsKeys rest ++ [builtinKey b]

  groupingKeys : Grouping {r} ctx fs -> List (Nat, ExprKey r)
  groupingKeys GroupNil = []
  groupingKeys (GroupKey e rest) = (0, exprKey e) :: groupingKeys rest
  groupingKeys (GroupAgg fn e _ rest) =
    let tag : Nat = case fn of { AggCount => 1; AggSum => 2; AggMean => 3; AggMin => 4; AggMax => 5 } in
    (tag, exprKey e) :: groupingKeys rest

  orderKeysOf : List (OrderKey {r} ctx) -> List (ExprKey r, Bool)
  orderKeysOf = map (\(MkOrderKey e d) => (exprKey e, case d of { Asc => True; Desc => False }))

  closedRelKey : Rel {r} renv cenv h -> ClosedRelKey r
  closedRelKey (Join hd atoms sel p sb _) =
    KJoin (headingColsKey hd) (atomsKeys atoms) (map exprKey sel) (projKeys p) (case sb of { SetHead => True; BagHead => False })
  closedRelKey (GroupBy hd input g _) = KGroupBy (headingColsKey hd) (closedRelKey input) (groupingKeys g)
  closedRelKey (OrderLimit input (ExactOrder ob lim) _) =
    KOrderLimit (closedRelKey input) True (orderKeysOf (ob.firstKey :: ob.laterKeys))
      (case lim of { Unlimited => []; LimitTo e => [exprKey e] })
  closedRelKey (OrderLimit input (NearestFirst ob e) _) =
    KOrderLimit (closedRelKey input) False (orderKeysOf (ob.firstKey :: ob.laterKeys)) [exprKey e]
  closedRelKey (FacetUnion a b rest _) = KUnion (closedRelKey a) (closedRelKey b) (closedRelKeys rest)
  closedRelKey (Fix base arm _) = KFix (closedRelKey base) (closedRelKey arm)
  closedRelKey (Let bound body _) = KLet (closedRelKey bound) (closedRelKey body)
  closedRelKey (DJoin k left right out _) =
    let kTag : Nat = case k of { DSemi => 0; DAnti => 1; DInner => 2; DMark => 3 }
        oKeys = case out of
          SemiOut => []
          AntiOut => []
          InnerOut _ p => projKeys p
          MarkOut _ p => projKeys p
     in KDJoin kTag (closedRelKey left) (closedRelKey right) oKeys

  closedRelKeys : List (Rel {r} renv cenv h) -> List (ClosedRelKey r)
  closedRelKeys [] = []
  closedRelKeys (q :: qs) = closedRelKey q :: closedRelKeys qs

mutual
  ||| A binding's closed and correlated fenced test sides, each planned as its own statement where it is a subterm, by
  ||| its test's inner region (tested's numbering from the binding's region `start`), its occurrences and plan names
  ||| from `free` on; the region after the chain's, the next free number, and the updated shared-test cache.
  chainSides : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> Rel {r} renv cenv b
            -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  chainSides pre rm inp free start (DJoin DSemi l rg SemiOut _) = sideUnder pre rm True inp free start l rg
  chainSides pre rm inp free start (DJoin DAnti l rg AntiOut _) = sideUnder pre rm True inp free start l rg
  -- a correlated set (Check.Program's stepChain): planned as its own statement over its correlation row (when it reads
  -- from the binding row so far, laid as a lateral fence) or as a materialized CTE (when it reads nothing from the
  -- binding row so far — either globally closed or reading only enclosing `cenv` rows — keeping FenceKind == needs).
  chainSides pre rm inp free start (DJoin DInner l rg (InnerOut _ _) _) = case chainSides pre rm inp free start l of
    Left why => Left why
    Right (sides, next, free', c1) => case headingOfRel rg of
      MkHeadingOf hh =>
        let uncorr = not (maskHas (relMask rg) 0) in
        if uncorr
          then
            map (\(pr, c2) => (sides ++ [(next, UncorrelatedSide (MkLetBody {bodyHeading = hh} pr.entry))], next + regionCount rg, pr.nextFree, { planMemo := c2.planMemo } c1))
                (planRelWith (MkSharedCache [] [] [] [] c1.planMemo c1.probeIdx) (False :: rm) ({ firstFree := free', regionBase := inp.regionBase + next, page := WholeResult, closed := [], multiplicity := KeepDeclaredRows } inp) rg)
          else
            let planAtProv : PinLevel -> Bits32 -> PlanMemo -> Either PlanRefusal (PlannedRel {r} ip hh, SharedCache {r} ip)
                planAtProv prov f memo =
                  planRelWith (MkSharedCache [] [] [] [] memo c1.probeIdx) (True :: rm)
                    ({ firstFree := f, regionBase := inp.regionBase + next, page := WholeResult, closed := [], multiplicity := KeepDeclaredRows, seeding := mapSeedingEnv (withOuterRow 0 prov) inp.seeding } inp) rg in
            case planAtProv PinDyn free' c1.planMemo of
              Left why => Left why
              Right (pr, c2) =>
                let cb = MkCorrelatedBody {bodyHeading = hh} pr.entry PinDyn (\prov, f => map (\(pr2, _) => (pr2.entry, pr2.nextFree)) (planAtProv prov f c2.planMemo)) in
                Right (sides ++ [(next, CorrelatedSide cb)], next + regionCount rg, pr.nextFree, { planMemo := c2.planMemo } c1)
  -- a mark's inner side, numbered as planPeeled's markTests number it (after the chain, in its order): only closed sides
  chainSides pre rm inp free start (DJoin DMark l rg (MarkOut _ _) _) = sideUnder pre rm False inp free start l rg
  chainSides pre _ _ free start q = Right ([], start + regionCount q, free, pre)

  sideUnder : SharedCache {r} ip -> List Bool -> Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> Rel {r} renv cenv b -> Rel {r} renv (b :: cenv) h
           -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  sideUnder pre rm allowFenced inp free start l rg = case chainSides pre rm inp free start l of
    Left why => Left why
    Right (sides, next, free', c0) =>
      case strengthenRel (Thinned (Drop ThinId)) rg of
        StrongRel rg' =>
          if ownStatement rg then closedStatement c0 rm 1 (andB (maskIsEmpty (relMask rg')) (noFreeLets 0 rg')) (closedRelKey rg') inp free' sides next rg
          else sideOpen c0 sides next free' rg
        RelReadsDropped => sideOpen c0 sides next free' rg
    where
      sideOpen : SharedCache {r} ip -> List (Nat, BindingSide {r} ip) -> Nat -> Bits32 -> Rel {r} renv (b :: cenv) h
              -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
      sideOpen c0 sides next free' sub = case sub of
        FacetUnion a c rest _ =>
          if isDisjunctionUnion sub
            then case disjArmChain c0 rm inp free' next a of
                   Left why => Left why
                   Right (sa, _, f1, c1) => case disjArmChain c1 rm inp f1 (next + regionCount a) c of
                     Left why => Left why
                     Right (sc, _, f2, c2) => map (\(sr, _, f3, c3) => (sides ++ sa ++ sc ++ sr, next + regionCount sub, f3, c3))
                                              (disjArmChains c2 rm inp f2 (next + regionCount a + regionCount c) rest)
            else if allInlineableArms (a :: c :: rest)
              then case armChain c0 rm inp free' next a of
                     Left why => Left why
                     Right (sa, _, f1, c1) => case armChain c1 rm inp f1 (next + regionCount a) c of
                       Left why => Left why
                       Right (sc, _, f2, c2) => map (\(sr, _, f3, c3) => (sides ++ sa ++ sc ++ sr, next + regionCount sub, f3, c3))
                                                (armChains c2 rm inp f2 (next + regionCount a + regionCount c) rest)
            else if allowFenced then fencedStatement c0 rm inp free' sides next 0 sub
            else Right (sides, next + regionCount sub, free', c0)
        _ => if isInlineableNonUnion sub then Right (sides, next + regionCount sub, free', c0)
             else if allowFenced then fencedStatement c0 rm inp free' sides next 0 sub
             else Right (sides, next + regionCount sub, free', c0)

  ||| A closed side planned as a statement of its own at inner region `next`, after the sides before it: a shared test of
  ||| the statement, read only for whether it holds a row (forExistence), its body planned under the plan name after the
  ||| body's own, its CTE under the one after that. Truly closed sides (`isGlobal = True`, reading no `cenv`) reuse and
  ||| hoist across the outermost statement's WITH; locally-closed sides (`isGlobal = False`, reading enclosing `cenv` rows
  ||| through `skip` skipped unread binding rows) stay inside the current statement's WITH and deduplicate across its arms.
  closedStatement : SharedCache {r} ip -> List Bool -> Nat -> Bool -> ClosedRelKey r -> PlanInputs {r} ip -> Bits32 -> List (Nat, BindingSide {r} ip) -> Nat -> Rel {r} renv ctx h
                 -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  closedStatement pre rm skip isGlobal rKey inp free sides next rg =
    let key = inp.regionBase + next
        regCache = if isGlobal then pre.byRegion else pre.localByRegion in
    case closedAt key regCache of
      Found existing => Right (sides ++ [(next, TestedSide key existing)], next + regionCount rg, free, pre)
      Missing =>
        let cacheable = noFreeLets 0 rg
            hit = if not cacheable then Missing
                  else if isGlobal then lookupAssoc rKey pre.byTerm
                  else lookupAssoc (rm, rKey) pre.localByTerm in
        case hit of
          Found existing =>
            let pre1 = if isGlobal then { byRegion $= ((key, existing) ::) } pre
                       else { localByRegion $= ((key, existing) ::) } pre in
            Right (sides ++ [(next, TestedSide key existing)], next + regionCount rg, free, pre1)
          Missing => case headingOfRel rg of
            MkHeadingOf hh =>
              let outerNames = map (\(_, t) => (sharedCteName t).planNumber) pre.byRegion
                               ++ (if isGlobal then [] else map (\(_, t) => (sharedCteName t).planNumber) pre.localByRegion)
                  innerPre = if isGlobal then MkSharedCache pre.byRegion pre.byTerm [] [] pre.planMemo pre.probeIdx else pre
                  innerRm : List Bool
                  innerRm = if isGlobal then [] else replicate skip False ++ rm
                  subSeeding = if isGlobal then mapSeedingEnv (const topPinEnv) inp.seeding else inp.seeding in
              map (\(pr, prC) => case forExistence pr.entry of
                    (MkPlanEntry node shs ** tested) =>
                      let ownShared = filter (\t => not (elem (sharedCteName t).planNumber outerNames)) shs
                          sh = MkShared (MkPlanName (pr.nextFree + 1)) (MkPlanName pr.nextFree) {bodyHeading = hh} (MkPlanEntry node ownShared) tested
                          pre' = if isGlobal
                                   then MkSharedCache ((key, sh) :: pre.byRegion)
                                          (if cacheable then (rKey, sh) :: pre.byTerm else pre.byTerm)
                                          pre.localByRegion pre.localByTerm prC.planMemo pre.probeIdx
                                   else MkSharedCache pre.byRegion pre.byTerm
                                          ((key, sh) :: pre.localByRegion)
                                          (if cacheable then ((rm, rKey), sh) :: pre.localByTerm else pre.localByTerm) prC.planMemo pre.probeIdx in
                      (sides ++ [(next, TestedSide key sh)], next + regionCount rg, pr.nextFree + 2, pre'))
                (planRelWith innerPre innerRm ({ firstFree := free, regionBase := key, page := WholeResult, closed := [], multiplicity := ExistenceBagRows, seeding := subSeeding } inp) rg)

  ||| A correlated non-inlineable existence test planned as its own existence-shaped statement (UNION ALL, no order) at
  ||| inner region `next`, correlation depth `depth` (0 for sideUnder, 1 for armBelow under a 0-col chain row): truly closed
  ||| SharedTests inside it are hoisted out to the outermost statement's WITH, locally-closed SharedTests stay inside its
  ||| own WITH, and `planAt` re-plans with fresh OccIds and PlanNames for arms 2..N while reusing hoisted SharedTest CTE names.
  fencedStatement : SharedCache {r} {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Bits32 -> List (Nat, BindingSide {r} ip) -> Nat -> Nat -> Rel {r} renv ctx h
                 -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} {s} ip)
  fencedStatement pre rm inp free sides next depth rg = case headingOfRel rg of
    MkHeadingOf hh =>
      let inpBase = { firstFree := free, regionBase := inp.regionBase + next, page := WholeResult, closed := [], multiplicity := ExistenceBagRows } inp
          innerRm = replicate (S depth) True ++ rm
          innerPre = MkSharedCache pre.byRegion pre.byTerm [] [] pre.planMemo pre.probeIdx
          isGlobalCte : List Bits32 -> SharedTest {r} ip -> Bool
          isGlobalCte _ (MkSharedLet _ _) = False
          isGlobalCte gns (MkShared nm _ _ _) = elem nm.planNumber gns
          runAt : PinLevel -> Bits32 -> SharedCache {r} {s} ip -> Either PlanRefusal (PlannedRel {r} ip hh, SharedCache {r} {s} ip)
          runAt prov f sc =
            planRelWith sc innerRm ({ firstFree := f, seeding := mapSeedingEnv (withOuterRow depth prov) inp.seeding } inpBase) rg in
      case runAt PinDyn free innerPre of
        Left why => Left why
        Right (pr, pre') => case forExistence pr.entry of
          (MkPlanEntry node shared ** shaped) =>
            let globalNums = map (\(_, t) => (sharedCteName t).planNumber) pre'.byRegion
                globalHoisted = filter (isGlobalCte globalNums) shared
                localKept = filter (not . isGlobalCte globalNums) shared
                afterPre = MkSharedCache pre'.byRegion pre'.byTerm pre.localByRegion pre.localByTerm pre'.planMemo pre.probeIdx
                replan : PinLevel -> Bits32 -> Either PlanRefusal (e : PlanEntry {r} ip hh ** (ExistenceShaped e.node, Bits32))
                replan prov f = case runAt prov f (MkSharedCache pre'.byRegion pre'.byTerm [] [] pre'.planMemo pre.probeIdx) of
                  Left why => Left why
                  Right (pr2, pre2') => case forExistence pr2.entry of
                    (MkPlanEntry node2 sh2 ** shaped2) =>
                      let globalNums2 = map (\(_, t) => (sharedCteName t).planNumber) pre2'.byRegion
                          localKept2 = filter (not . isGlobalCte globalNums2) sh2 in
                      Right (MkPlanEntry node2 localKept2 ** (shaped2, pr2.nextFree))
                ft = MkFencedTest depth (outerColsRead depth rg) (MkPlanEntry node localKept) shaped globalHoisted pre'.byRegion PinDyn replan
             in Right (sides ++ [(next, FencedTestSide ft)], next + regionCount rg, pr.nextFree, afterPre)

  ||| One arm of a 0-column disjunction union: a completely closed multi-test chain becomes a SharedTest CTE matching
  ||| `disjArmConj`; any other arm walks its inner sides with `armChain`.
  disjArmChain : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> Rel {r} renv (b :: cenv) h
              -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  disjArmChain pre rm inp free start q =
    if closedMultiChain q then case strengthenRel (Thinned (Drop ThinId)) q of
      StrongRel q' => closedStatement pre rm 1 (andB (maskIsEmpty (relMask q')) (noFreeLets 0 q')) (closedRelKey q') inp free [] start q
      RelReadsDropped => armChain pre rm inp free start q
    else armChain pre rm inp free start q

  disjArmChains : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> List (Rel {r} renv (b :: cenv) h)
               -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  disjArmChains pre _ _ free start [] = Right ([], start, free, pre)
  disjArmChains pre rm inp free start (q :: qs) = case disjArmChain pre rm inp free start q of
    Left why => Left why
    Right (sides, _, free', c1) => map (\(more, next, free'', c2) => (sides ++ more, next, free'', c2)) (disjArmChains c1 rm inp free' (start + regionCount q) qs)

  ||| A union's arms' closed and correlated fenced sides, each arm's regions after the arms' before it.
  armChains : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> List (Rel {r} renv (b :: cenv) h)
           -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  armChains pre _ _ free start [] = Right ([], start, free, pre)
  armChains pre rm inp free start (q :: qs) = case armChain pre rm inp free start q of
    Left why => Left why
    Right (sides, _, free', c1) => map (\(more, next, free'', c2) => (sides ++ more, next, free'', c2)) (armChains c1 rm inp free' (start + regionCount q) qs)

  armChain : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> Rel {r} renv (b :: cenv) h
          -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  armChain pre rm inp free start (DJoin DSemi l inner SemiOut _) = armBelow pre rm inp free start l inner
  armChain pre rm inp free start (DJoin DAnti l inner AntiOut _) = armBelow pre rm inp free start l inner
  armChain pre _ _ free start q = Right ([], start + regionCount q, free, pre)

  armBelow : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Bits32 -> Nat -> Rel {r} renv (b :: cenv) l -> Rel {r} renv (l :: b :: cenv) h
          -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Nat, Bits32, SharedCache {r} ip)
  armBelow pre rm inp free start l inner = case armChain pre rm inp free start l of
    Left why => Left why
    Right (sides, next, free', c1) =>
      case strengthenRel (Thinned (Drop (Drop ThinId))) inner of
        StrongRel inner' =>
          if ownStatement inner then closedStatement c1 rm 2 (andB (maskIsEmpty (relMask inner')) (noFreeLets 0 inner')) (closedRelKey inner') inp free' sides next inner
          else if isInlineableBelow inner then Right (sides, next + regionCount inner, free', c1)
          else fencedStatement c1 rm inp free' sides next 1 inner
        RelReadsDropped =>
          if isInlineableBelow inner then Right (sides, next + regionCount inner, free', c1)
          else fencedStatement c1 rm inp free' sides next 1 inner

  ||| A term's closed and correlated fenced test sides: its binding's (a tested let's bound, or a bare chain), under its
  ||| order or grouping; none for any other term.
  closedSides : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Rel {r} renv cenv h -> Either PlanRefusal (List (Nat, BindingSide {r} ip), Bits32, SharedCache {r} ip)
  closedSides pre rm inp (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) =
    map (\(sides, _, free, c) => (sides, free, c)) (chainSides pre rm inp inp.firstFree 0 bound)
  closedSides pre rm inp (OrderLimit q _ _) = closedSides pre rm inp q
  closedSides pre rm inp (GroupBy _ q _ _) = closedSides pre rm inp q
  closedSides pre rm inp q@(DJoin DSemi _ _ SemiOut _) = map (\(sides, _, free, c) => (sides, free, c)) (chainSides pre rm inp inp.firstFree 0 q)
  closedSides pre rm inp q@(DJoin DAnti _ _ AntiOut _) = map (\(sides, _, free, c) => (sides, free, c)) (chainSides pre rm inp inp.firstFree 0 q)
  closedSides pre rm inp q@(DJoin DInner _ _ (InnerOut _ _) _) = map (\(sides, _, free, c) => (sides, free, c)) (chainSides pre rm inp inp.firstFree 0 q)
  closedSides pre _ inp _ = Right ([], inp.firstFree, pre)

  ||| A union arm whose regions start at `base`: each fenced let (letForm) its bound planned as its own statement before
  ||| the arm (its regions from `base`), the arm then its body (its regions after the bound's); then its closed/fenced
  ||| test sides (closedSides). Every call is on a subterm of the arm, the bound or the body.
  armOf : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Nat -> Rel {r} renv cenv h -> Either PlanRefusal (UnionArm {r} ip cenv h, Bits32, SharedCache {r} ip)
  armOf pre rm inp base q@(Let bound body _) = case letForm bound body of
    InlinedLet => armClosed pre rm inp base q
    FencedLet => case planRelWith (MkSharedCache [] [] [] [] pre.planMemo pre.probeIdx) rm ({ regionBase := base, page := WholeResult, multiplicity := KeepDeclaredRows } inp) bound of
      Left why => Left why
      Right (set, cSet) =>
        let (ctes, inp') = hoistLet ({ regionBase := base } inp) bound set in
        case armOf ({ planMemo := cSet.planMemo } pre) rm inp' (base + regionCount bound) body of
          Left why => Left why
          Right (MkUnionArm ls b ss lcs t, free, c1) => Right (MkUnionArm ls b ss (ctes ++ lcs) t, free, c1)
  armOf pre rm inp base q = armClosed pre rm inp base q

  -- An arm of no fenced let beside its closed and correlated fenced test sides.
  armClosed : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Nat -> Rel {r} renv cenv h -> Either PlanRefusal (UnionArm {r} ip cenv h, Bits32, SharedCache {r} ip)
  armClosed pre rm inp base q = case closedSides pre rm ({ regionBase := base } inp) q of
    Left why => Left why
    Right (sides, free, c1) => Right (MkUnionArm inp.lets base sides [] q, free, c1)

  ||| Each satisfiable arm of a union (`armOf`), its regions after the arms' before it (`base`); unsatisfiable
  ||| (`RegionUnclosed`) arms are skipped while still advancing `base` by their region count.
  armSides : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Nat -> List (Rel {r} renv cenv h) -> Either PlanRefusal (List (UnionArm {r} ip cenv h), Bits32, SharedCache {r} ip)
  armSides pre _ inp _ [] = Right ([], inp.firstFree, pre)
  armSides pre rm inp base (q :: qs) = case armOf pre rm inp base q of
    Left RegionUnclosed => armSides pre rm inp (base + regionCount q) qs
    Left why => Left why
    Right (a, free, c1) => map (\(more, free', c2) => (a :: more, free', c2)) (armSides c1 rm ({ firstFree := free } inp) (base + regionCount q) qs)

  ||| A union's arms (armOf), each's fenced lets and closed/fenced test sides planned before the arms, and the inputs after them.
  unionSides : SharedCache {r} ip -> List Bool -> PlanInputs {r} ip -> Rel {r} renv cenv h -> Rel {r} renv cenv h -> List (Rel {r} renv cenv h)
            -> Either PlanRefusal (PlanInputs {r} ip, List1 (UnionArm {r} ip cenv h), SharedCache {r} ip)
  unionSides pre rm inp a b rest =
    let baseA = inp.regionBase
        baseB = baseA + regionCount a
        baseR = baseB + regionCount b in
    case armOf pre rm inp baseA a of
      Left RegionUnclosed => case armOf pre rm inp baseB b of
        Left RegionUnclosed => case armSides pre rm inp baseR rest of
          Left why => Left why
          Right ([], _, _) => Left RegionUnclosed
          Right (x :: xs, f3, c3) => Right ({ firstFree := f3, closed := [] } inp, x ::: xs, c3)
        Left why => Left why
        Right (ab, f2, c2) => case armSides c2 rm ({ firstFree := f2 } inp) baseR rest of
          Left why => Left why
          Right (more, f3, c3) => Right ({ firstFree := f3, closed := [] } inp, ab ::: more, c3)
      Left why => Left why
      Right (aa, f1, c1) => case armOf c1 rm ({ firstFree := f1 } inp) baseB b of
        Left RegionUnclosed => case armSides c1 rm ({ firstFree := f1 } inp) baseR rest of
          Left why => Left why
          Right (more, f3, c3) => Right ({ firstFree := f3, closed := [] } inp, aa ::: more, c3)
        Left why => Left why
        Right (ab, f2, c2) => case armSides c2 rm ({ firstFree := f2 } inp) baseR rest of
          Left why => Left why
          Right (more, f3, c3) => Right ({ firstFree := f3, closed := [] } inp, aa ::: ab :: more, c3)

  ||| A term planned as its regions, its closed and correlated fenced test sides planned first, their numbers before the
  ||| region's, each closed one a shared test of its statement.
  closedThen : SharedCache {r} {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h, SharedCache {r} {s} ip)
  closedThen pre rm inp q = case closedSides pre rm inp q of
    Left why => Left why
    Right (sides, free, c1) => map (\(pr, m) => (withShared (sharedOf sides) pr, { planMemo := m } c1)) (planRegions c1.probeIdx c1.planMemo rm ({ closed := sides, firstFree := free } inp) q)

  ||| An ordered term planned as its regions, its closed/fenced test sides read directly from `q` (structural subterm of
  ||| `OrderLimit q spec`, keeping mutual recursion strictly decreasing).
  closedThenOrder : SharedCache {r} {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Rel {r} renv cenv h -> OrderSpec {r} cenv h -> Either PlanRefusal (PlannedRel {r} ip h, SharedCache {r} {s} ip)
  closedThenOrder pre rm inp q spec = case closedSides pre rm inp q of
    Left why => Left why
    Right (sides, free, c1) => map (\(pr, m) => (withShared (sharedOf sides) pr, { planMemo := m } c1)) (planRegions c1.probeIdx c1.planMemo rm ({ closed := sides, firstFree := free } inp) (mkOrderLimit q spec))

  -- An ordered term `OrderLimit body spec`: recurses structurally through fenced lets while preserving `inp.page` for the
  -- ordered body and resetting `page := WholeResult` on inner CTE bounds.
  planUnderOrder : SharedCache {r} {s} ip -> List Bool -> PlanInputs {r} {s} ip -> Rel {r} renv cenv h -> OrderSpec {r} cenv h
                -> Either PlanRefusal (PlannedRel {r} ip h, SharedCache {r} {s} ip)
  planUnderOrder pre rm inp (FacetUnion a b rest _) spec@(ExactOrder ob Unlimited) = do
    (inp', arms, c1) <- unionSides pre rm inp a b rest
    case inp.page of
      WholeResult => planUnion rm inp' c1 arms (ob.firstKey :: ob.laterKeys) (Just spec) AllRows (disjointByParam (a ::: b :: rest))
      FirstPage => planUnion rm inp' c1 (map (armOrdered spec) arms) (ob.firstKey :: ob.laterKeys) Nothing (pageLimit inp.page) (disjointByParam (a ::: b :: rest))
      AfterAnchor => planUnion rm inp' c1 (map (armOrdered spec) arms) (ob.firstKey :: ob.laterKeys) Nothing (pageLimit inp.page) (disjointByParam (a ::: b :: rest))
      AtPosition _ => Left (PositionedNotBounded PositionedResidual)
  -- a limited union: each arm ordered and limited as the union is (the union's first rows are among its arms' first rows),
  -- so an arm reads only its own first rows, by one ordered walk where an index delivers its order, and the union merges
  -- them under its own order and limit
  planUnderOrder pre rm inp (FacetUnion a b rest _) spec@(ExactOrder ob (LimitTo e)) = do
    (inp', arms, c1) <- unionSides pre rm inp a b rest
    planUnion rm inp' c1 (map (armOrdered spec) arms) (ob.firstKey :: ob.laterKeys) Nothing (rowLimitOf rm inp.catalogue (LimitTo e)) (disjointByParam (a ::: b :: rest))
  planUnderOrder pre rm inp gb@(GroupBy hd input g _) (ExactOrder ob lim) = do
    order <- traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys)
    items <- groupItems (attributes hd) g
    (sides, free, c1) <- closedSides pre rm inp input
    (pr, memo') <- planGrouped c1.probeIdx c1.planMemo rm ({ closed := sides, firstFree := free } inp) hd (mkOrderLimit gb (ExactOrder ob lim)) input items order (rowLimitOf rm inp.catalogue lim)
    Right (withShared (sharedOf sides) pr, { planMemo := memo' } c1)
  planUnderOrder pre rm inp dj@(DJoin DInner _ _ _ _) spec = case groupedChild (mkOrderLimit dj spec) of
    MkGroupedChild _ _ _ _ _ _ _ => map (\(pr, m) => (pr, { planMemo := m } pre)) (groupedOr pre.probeIdx pre.planMemo rm inp (mkOrderLimit dj spec))
    NotGroupedChild => closedThenOrder pre rm inp dj spec
  planUnderOrder pre rm inp q@(Let bound body _) spec = case letForm bound body of
    InlinedLet => case bound of
      Join _ _ _ _ BagHead _ => map (\(pr, m) => (pr, { planMemo := m } pre)) (planRegions pre.probeIdx pre.planMemo rm inp (mkOrderLimit q spec))
      _ => case chainSides pre rm inp inp.firstFree 0 bound of
        Left why => Left why
        Right (sides, _, free, c1) =>
          map (\(pr, m) => (withShared (sharedOf sides) pr, { planMemo := m } c1)) (planRegions c1.probeIdx c1.planMemo rm ({ closed := sides, firstFree := free } inp) (mkOrderLimit q spec))
    FencedLet => do
      (set, cSet) <- planRelWith (MkSharedCache [] [] [] [] pre.planMemo pre.probeIdx) rm ({ page := WholeResult, multiplicity := KeepDeclaredRows } inp) bound
      let (ctes, inp') = hoistLet inp bound set
      (res, cY) <- planUnderOrder ({ planMemo := cSet.planMemo } pre) rm inp' body spec
      Right (withShared ctes res, cY)
  planUnderOrder pre rm inp q spec = closedThenOrder pre rm inp q spec

planRelWith pre rm inp (FacetUnion a b rest _) = do
  (inp', arms, c1) <- unionSides pre rm inp a b rest
  planUnion rm inp' c1 arms [] Nothing AllRows (disjointByParam (a ::: b :: rest))
planRelWith pre rm inp (OrderLimit body spec _) = planUnderOrder pre rm inp body spec
planRelWith pre rm inp q@(GroupBy hd input g _) = do
  items <- groupItems (attributes hd) g
  (sides, free, c1) <- closedSides pre rm inp input
  (pr, memo') <- planGrouped c1.probeIdx c1.planMemo rm ({ closed := sides, firstFree := free } inp) hd q input items [] AllRows
  Right (withShared (sharedOf sides) pr, { planMemo := memo' } c1)
-- a nested child's groups over its parent rows (Plan.Catalogue readyChildren); any other dependent join is planned as
-- its regions (with its lateral correlated sides planned first via closedThen)
planRelWith pre rm inp q@(DJoin DInner _ _ _ _) = case groupedChild q of
  MkGroupedChild _ _ _ _ _ _ _ => map (\(pr, m) => (pr, { planMemo := m } pre)) (groupedOr pre.probeIdx pre.planMemo rm inp q)
  NotGroupedChild => closedThen pre rm inp q
-- a let its reader does not inline: the bound planned once and hoisted into a shared CTE (`MkSharedLet`), scanned by
-- name (`CteRel`) from every region/arm/test reading it in `body` — linear O(|DAG|) with zero duplication.
planRelWith pre rm inp (Let bound gb@(GroupBy hd input g _) _) = do
  items <- groupItems (attributes hd) g
  (set, cSet) <- planRelWith (MkSharedCache [] [] [] [] pre.planMemo pre.probeIdx) rm ({ page := WholeResult, multiplicity := KeepDeclaredRows } inp) bound
  let (ctes, inp') = hoistLet inp bound set
  (sides, free, c1) <- closedSides ({ planMemo := cSet.planMemo } pre) rm inp' input
  (pr, memo') <- planGrouped c1.probeIdx c1.planMemo rm ({ closed := sides, firstFree := free } inp') hd gb input items [] AllRows
  Right (withShared (ctes ++ sharedOf sides) pr, { planMemo := memo' } c1)
planRelWith pre rm inp q@(Let (Join _ _ _ _ BagHead _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) =
  map (\(pr, m) => (pr, { planMemo := m } pre)) (planRegions pre.probeIdx pre.planMemo rm inp q)
planRelWith pre rm inp q@(Let (DJoin DSemi _ _ SemiOut _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) = closedThen pre rm inp q
planRelWith pre rm inp q@(Let (DJoin DAnti _ _ AntiOut _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) = closedThen pre rm inp q
planRelWith pre rm inp q@(Let (DJoin DInner _ _ (InnerOut _ _) _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) = closedThen pre rm inp q
planRelWith pre rm inp q@(Let (DJoin DMark _ _ (MarkOut _ _) _) (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) = closedThen pre rm inp q
planRelWith pre rm inp (Let bound body _) = do
  (set, cSet) <- planRelWith (MkSharedCache [] [] [] [] pre.planMemo pre.probeIdx) rm ({ page := WholeResult, multiplicity := KeepDeclaredRows } inp) bound
  let (ctes, inp') = hoistLet inp bound set
  (res, cY) <- planRelWith ({ planMemo := cSet.planMemo } pre) rm inp' body
  Right (withShared ctes res, cY)
planRelWith pre rm inp q = closedThen pre rm inp q

planRegions pidx memo rm inp q = do
  (sh, _) <- prepareRegion pidx rm inp inp.regionBase q
  case sh of
    OneRegion (MkPrepared (MkArmInput next (ProblemBody (MkProblemInput p out sql d)))) => do
      (entry, memo') <- selectPlanMemo memo p sql d
      Right (MkPlannedRel (replace {p = PlanEntry ip} out entry) next.planNumber, memo')
    OneRegion (MkPrepared (MkArmInput next (RowBody row))) => Right (MkPlannedRel (MkPlanEntry (OneRow row) []) next.planNumber, memo)
    OneRegion (MkPrepared (MkArmInput next (GroupedBody g))) => do
      (entry, memo') <- selectGroupedMemo memo g.problem g.sql g.distinct g.outIs g.items g.order g.limit
      Right (MkPlannedRel entry next.planNumber, memo')
    Split arms order lim rk => case headingOfRel q of
      MkHeadingOf hd => map (\(e, m) => (MkPlannedRel e (freeAfter sh), m)) (selectArmsMemo memo hd arms order lim rk)
