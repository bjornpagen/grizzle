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
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Logical.Scan
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Opt.Rules.Region

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- planRel: an optimized Rel's plan over tables and relation parameters.

||| Which statement of a read a plan is for: its whole result; or a keyset page's first page, or its page after an
||| anchor, each asking the page's rows (Logical.Sql's PageRows: the page's size + 1), the latter only the rows past
||| the anchor (its parts, Logical.Sql's AnchorPart, compared as one row with the page order's columns).
public export
data PageStmt = WholeResult | FirstPage | AfterAnchor

-- A page's anchor in a region: none, or on atom `atom` over the order's keys (each a column of it, one direction).
data Anchor : Type where
  NoAnchor : Anchor
  AnchorOn : (atom : Nat) -> (columns : List1 Bits32) -> Direction -> Anchor

sameDirection : Direction -> Direction -> Bool
sameDirection Asc Asc = True
sameDirection Desc Desc = True
sameDirection _ _ = False

||| An imported relation as a principal's statement reads it: that principal's barrier view, the publisher's key index the
||| import binds (as the publisher's DDL spells it), and that key's positions in the import's heading.
public export
record ImportTarget where
  constructor MkImportTarget
  view : QualIdent
  keyIndex : QualIdent
  key : List Bits32

||| What planRel reads besides the term: the program's declaration path; the demands and their planned seeks in the
||| installation's index plan `ip` (Analysis.Index.planIndexes of the program's demandsOfRel); the atoms' sizes
||| (Analysis.Bounds); the catalogue's spelling (Logical.Build's baseRender); the spelled name of each index (Ddl's);
||| and the first occurrence and plan name number free in the statement. Its terms are Spells, spelled under the
||| statement that prints them (Plan.Project), so a plan states no parameter.
public export
record PlanInputs (0 ip : IndexPlan) where
  constructor MkPlanInputs
  origin : DeclPath
  ||| The relations the program declares it reads whole: the only tables a seek binding no column may read.
  scans : DeclaredScans
  demands : List SeekDemand
  seeks : Seeks ip demands
  sizes : AtomSizes
  catalogue : CatalogRender
  ||| Each index of the plan's name, by its position in the plan (Analysis.Index.seekMember): every seek's index has one.
  indexIdent : (ix : Index) -> Elem ix ip.indexes -> QualIdent
  firstFree : Bits32
  ||| Which statement of the read this plan is: its whole result, or a keyset page's (PageStmt).
  page : PageStmt
  ||| Each imported relation's barrier view of the principal the statement runs as: an import is read through it alone.
  imports : TotalMap QualName ImportTarget

||| A planned term: its entry and the next occurrence and plan name number free in the statement.
public export
record PlannedRel (0 ip : IndexPlan) (h : Heading) where
  constructor MkPlannedRel
  entry : PlanEntry ip h
  nextFree : Bits32

||| What one atom of a region reads, for this slice: a table, by its stored relation's reference (a derived relation's
||| is a DerivedRef, never one: no table holds its rows), a rows parameter, or a form this slice does not plan.
public export
data AtomRead : Type where
  TableRead : RelRef hd -> AtomRead
  RowsRead : RowsSource -> Heading -> AtomRead
  ||| A set-returning builtin after `before` atoms of its region, its arguments over their rows.
  BuiltinRead : (before : Nat) -> Builtin ctx f -> AtomRead
  OtherRead : String -> AtomRead

export
atomRead : Atom renv cenv h -> AtomRead
atomRead (AtomRel ref) = TableRead ref
-- a derived relation has no table: a program reads its body unfolded into its own rule (Check.Unfold), so one read by
-- name here is refused, never printed as a table
atomRead (AtomDerived _) = OtherRead DerivedReadByName
atomRead (AtomRows p hd) = RowsRead p hd
atomRead (AtomLet _ _) = OtherRead LetBindingRows
atomRead (AtomValues _ _) = OtherRead ValuesListRead
atomRead (AtomCall fn _ _) = OtherRead (CallRead fn)

export
atomReads : Atoms renv cenv out -> List AtomRead
atomReads AtomsNil = []
atomReads (AtomsSnoc rest a) = atomReads rest ++ [atomRead a]
atomReads (AtomsBuiltin rest b hd) = atomReads rest ++ [BuiltinRead (atomsCount rest) b]

export
headingOfRead : AtomRead -> Lookup Heading
headingOfRead (TableRead (MkRelRef _ hd _ _)) = Found hd
headingOfRead (RowsRead _ hd) = Found hd
headingOfRead (BuiltinRead _ b) = Found (builtinHeading (fnOfBuiltin b))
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
  argPlainCols : Args ctx ts -> List (Nat, Nat)
  argPlainCols ArgNil = []
  argPlainCols (ArgCons x xs) = plainCols x ++ argPlainCols xs

  export
  plainCols : Expr ctx tp -> List (Nat, Nat)
  plainCols (ECol r c) = [(rowPos r, colPos c)]
  plainCols _ = []

export
argCount : Args ctx ts -> Nat
argCount ArgNil = 0
argCount (ArgCons _ xs) = S (argCount xs)

||| An equality of two plain columns: their (row, column) positions.
export
columnEquality : Expr ctx TyBool -> Lookup ((Nat, Nat), (Nat, Nat))
columnEquality (EApply (FnCompare CmpEq _) as) = case (argCount as, argPlainCols as) of
  (2, [a, b]) => Found (a, b)
  _ => Missing
columnEquality _ = Missing

export
isEqualityConjunct : Expr ctx TyBool -> Bool
isEqualityConjunct (EApply (FnCompare CmpEq _) _) = True
isEqualityConjunct _ = False

||| The atoms (0-based, rule order) an expression reads, n the region's atom count (atom i is row n - 1 - i).
export
atomsReadBy : Nat -> ThinMask -> List Nat
atomsReadBy n m = filter (\i => maskHas m (minus n (S i))) (natsBelow n)

||| The renderer a region's terms are spelled under once its occurrences are bound: row j below n is atom n - 1 - j
||| (atom 0 pushed first, as the rule binds them), read through `cols` at its occurrence; the rows past the region's
||| are the statement's own.
renderBound : {0 ar : Nat} -> SqlRender ar -> Nat -> (Nat -> OccId) -> (OccId -> Nat -> Outcome (SqlExpr ar NotNull)) -> SqlRender ar
renderBound r n occOf cols = MkSqlRender r.catalogue ({ stmtColumn := col } r.statement)
  where
    col : Nat -> Nat -> Outcome (SqlExpr ar NotNull)
    col j p = if j < n then cols (occOf (minus n (S j))) p else stmtColumn r.statement (minus j n) p

||| A region term as a Spell: the occurrences it reads (exprMask, exactly), each with its columns' names in its
||| heading's order (`atoms`, the region's atoms ascending, each beside its columns), and its SQL once Plan.Project has
||| bound them in the region applying it.
termSpell : CatalogRender -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Expr ctx tp -> Spell
termSpell cat n occOf atoms e =
  MkSpell (map (\ac => (occOf (fst ac), snd ac)) (filter (\ac => maskHas (exprMask e) (minus n (S (fst ac)))) atoms))
    (\st, cols => exprSql (renderBound (MkSqlRender cat st) n occOf cols) e)

||| The region's atom at position `i`.
export
atomAt : Facts q at -> Nat -> Lookup (AtomAt q at)
atomAt f i = findFirst (\a => atomPosition a == toB32 i) (atomsOf f)

||| The classes of every column of the region's atoms at the given positions.
classesOfAtoms : Facts q at -> List Nat -> List (ClassAt q at)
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

||| A key of the region's wanted order: a column of one of its relations, or an output column by its label.
data DraftKey = DraftColumn DraftCol | DraftOutput SqlIdent

||| A planned access, the relations its probes read and the order it delivers by position.
record DraftAccess (0 ip : IndexPlan) (0 source : RelSource 0) where
  constructor MkDraftAccess
  scan : ScanFor ip source
  needs : List Nat
  visits : CardBound
  order : List (DraftCol, SortDir)

record DraftRel (0 ip : IndexPlan) where
  constructor MkDraftRel
  source : RelSource 0
  heading : Heading
  columns : List (OccId, SqlIdent)
  accesses : NonEmpty (DraftAccess ip source)

record DraftEdge where
  constructor MkDraftEdge
  kind : JoinType
  left : List1 Nat
  right : List1 Nat
  pred : PredRef
  keys : List (DraftCol, DraftCol)
  ||| The predicate is exactly the equalities of `keys`.
  keysOnly : Bool

||| A region at its width: its relations, edges, local predicates and wanted order over its `w` relations.
record AtWidth (0 ip : IndexPlan) (w : Nat) where
  constructor MkAtWidth
  rels : Vect w (RegionRel ip 0 w)
  edges : List (Edge w)
  locals : List (LocalPred w)
  want : List (SortKey w)

||| Position `i` of a region of `w` relations.
finBelow : (w : Nat) -> Nat -> Lookup (Fin w)
finBelow Z _ = Missing
finBelow (S _) Z = Found FZ
finBelow (S k) (S i) = mapLookup FS (finBelow k i)

||| Every position of a draft region as its Fin, refused (an internal error) past the region's relations.
atWidth : (ds : List (DraftRel ip)) -> List DraftEdge -> List (PredRef, Nat) -> List (DraftKey, SortDir)
        -> Either PlanRefusal (AtWidth ip (length ds))
atWidth ds es ls ks =
  [| MkAtWidth (traverse rel (fromList ds)) allEdges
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
    wantKey (DraftColumn c, d) = key (c, d)
    wantKey (DraftOutput l, d) = Right (MkSortKey (SortOutput l) d)

    edge : DraftEdge -> Either PlanRefusal (Edge (length ds))
    side : List1 Nat -> Either PlanRefusal (Side (length ds))
    side (x ::: xs) = [| MkSide (at x) (set xs) |]

    equi : DraftEdge -> Either PlanRefusal (EquiKeys (length ds))
    equi e = case (e.keysOnly, e.keys) of
      (True, k :: ks) => map HasEquiKeys (traverse (\kv => [| MkPair (col (fst kv)) (col (snd kv)) |]) (k ::: ks))
      _ => Right NoEquiKeys

    edge e = [| (\l, r, ks => case e.kind of
                              JoinInner => InnerEdge l r e.pred ks
                              JoinSemi => SemiEdge l r e.pred ks
                              JoinAnti => AntiEdge l r e.pred ks)
                (side e.left) (side e.right) (equi e) |]

    access : DraftAccess ip source -> Either PlanRefusal (Access ip (length ds) source)
    access a = [| (\ns, os => MkAccess a.scan ns a.visits os) (set a.needs) (traverseE key a.order) |]

    rel : DraftRel ip -> Either PlanRefusal (RegionRel ip 0 (length ds))
    rel d = case d.accesses of
      MkNonEmpty a as => [| (\x, xs => MkRegionRel d.source d.heading d.columns (MkNonEmpty x xs)) (access a) (traverseE access as) |]

    -- A builtin's reference to each relation its arguments read, as an edge applying no predicate, so the enumeration
    -- joins it only below them (its FROM item reads their columns, laterally).
    lateral : (Nat, DraftRel ip) -> Either PlanRefusal (List (Edge (length ds)))
    lateral (i, d) = case d.source of
      BuiltinRows _ _ =>
        traverseE (\p => [| (\x, y => LateralEdge (MkSide x noRels) (MkSide y noRels)) (at p) (at i) |]) d.accesses.neHead.needs
      _ => Right []

    allEdges : Either PlanRefusal (List (Edge (length ds)))
    allEdges = case (traverseE edge es, traverseE lateral (zip (natsBelow (length ds)) ds)) of
      (Right xs, Right ls) => Right (xs ++ concat ls)
      (Left why, _) => Left why
      (_, Left why) => Left why

||| A draft region of at least one relation at its width (`S w`): a region of none is no join problem (Plan.Node's
||| OneRow plans a rule of no atom; inside a union or beside an existence test one is not planned yet).
regionAtWidth : List (DraftRel ip) -> List DraftEdge -> List (PredRef, Nat) -> List (DraftKey, SortDir)
              -> Either PlanRefusal (w : Nat ** AtWidth ip (S w))
regionAtWidth [] _ _ _ = Left (FormNotPlanned RuleReadingNoRelation)
regionAtWidth (d :: ds) es ls ks = map (\a => (length ds ** a)) (atWidth (d :: ds) es ls ks)

||| The accesses of a table atom (atom `atom` of region `region`, relation `i` of the planned region, relation `rel`,
||| heading `hd`, occurrence `occ`): one per probe Analysis.Index made of the atom (Analysis.Index.probesOf), each read
||| as its probe states it: its seek columns, the atom whose row binds them (`needs`; a seek bound by its region alone
||| needs `outer`: none in the planned region, the outer relations an existence test reads in a test's), and its
||| residual (columns the region binds that the seek leaves to a filter); its shape from its serving, its residual and
||| the atom's own non-equality conjuncts and a page's anchor (`anchor`, its columns on this atom: a seek whose index
||| runs on from its equality prefix by them starts at the anchor, AnchoredSeek, else the anchor filters it); the rows
||| one seek visits by its bound columns (`visitsOf`). Nothing here
||| derives a seek again.
export
tableAccesses :
  PlanInputs ip -> (region : Nat) -> (atom : Nat) -> (visitsOf : List Bits32 -> CardBound) -> (outer : List Nat) -> Nat
  -> (rel : QualName) -> Heading -> (occ : OccId) -> (filtered : Bool) -> (anchor : List Bits32) -> (dir : SortDir)
  -> Either PlanRefusal (List (DraftAccess ip (TableRel occ rel tbl)))
tableAccesses inp region atom visitsOf outerRels i rel hd occ filtered anchor dir =
  map concat (traverseE accessFor (probesOf inp.demands inp.seeks region (toB32 atom)))
  where
    -- What restricts a seek's rows: a column it binds, or the program's declared scan of the relation; a seek binding no
    -- column of an undeclared relation is no access (Analysis.Index refused every region needing one: an atom such a
    -- seek would read is reached by a probe binding a column).
    restrictions : (d : SeekDemand) -> List (Restricted d)
    restrictions d with (isNil d.eqCols) proof binds
      _ | False = [BindsColumn binds]
      _ | True = case scanDecision inp.scans d.demandRel of
        Declared declared => [DeclaredWhole declared]
        Undeclared => []

    -- An index column by its heading position; one past the heading is the index plan's error, refused by name.
    colRef : Bits32 -> Either PlanRefusal DraftCol
    colRef c = case indexList (toNat c) hd.attributes of
      Found at => Right (MkDraftCol i occ (catAttribute inp.catalogue at.attributeName))
      Missing => Left (IndexColumnOutside rel)

    -- The direction a column of the scanned index arrives in: the scan's, flipped where the index stores it
    -- descending.
    columnDir : Index -> Bits32 -> SortDir
    columnDir ix c = case (dir, elem c (descendingOf ix)) of
      (SortAsc, False) => SortAsc
      (SortAsc, True) => SortDesc
      (SortDesc, False) => SortDesc
      (SortDesc, True) => SortAsc

    -- A seek's index is named by its position in the plan, and is the scanned table's own.
    accessFor : (d : SeekDemand ** (ReadProbe, PlannedSeek ip d)) -> Either PlanRefusal (List (DraftAccess ip (TableRel occ rel tbl)))
    accessFor (d ** (p, s)) = case decEq (seekIndex s).indexRel rel of
      No _ => Left (TermBroken (MkIce InPlanRel (Missed (LookupMember MProbe (SubjectRelation rel)))))
      Yes onRel =>
        let ident = inp.indexIdent (seekIndex s) (seekMember s)
            needs = case p.outer of
                      BoundAlone => outerRels
                      BoundByAtom b => [toNat b]
            -- the anchor's columns next after the equality prefix: the seek starts at the anchor (an index condition)
            fromAnchor = andB (not (isNil anchor)) (isPrefixOf anchor (drop (eqPrefix s) (neToList (seekIndex s).indexCols)))
            plain = andB (not filtered) (isNil p.residual)
            shape = case serving s of
                      KeyPrefix => KeySeek
                      ExactPrefix => if fromAnchor then (if plain then AnchoredSeek else FilteredSeek)
                                     else if isNil d.eqCols then (if isNil anchor then IndexWalk else FilteredSeek)
                                     else (if andB plain (isNil anchor) then PrefixSeek else FilteredSeek)
         in map (\order => map (\r => MkDraftAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl r) onRel ident dir shape))
                                                   needs (visitsOf d.eqCols) order) (restrictions d))
                (traverseE (\c => map (\r => (r, columnDir (seekIndex s) c)) (colRef c)) (drop (eqPrefix s) (neToList (seekIndex s).indexCols)))

||| A column a statement names that the catalogue may not hold (a relation parameter's, an output's): spelled by
||| Grizzle.Name's one rule for a column, the rule the catalogue spells its own attributes by (Logical.Build.baseRender),
||| never looked up in the catalogue. The checker admitted every such name; one it did not is the pipeline's error.
columnIdent : AttrName -> SqlIdent
columnIdent u = spell (attrColumn u)

||| The names a read's columns are spelled by, in its heading's order, as relOf names its relation's columns: a table's
||| catalogue attributes, a rows parameter's and a builtin's heading's own.
namesOf : CatalogRender -> AtomRead -> List SqlIdent
namesOf cat (TableRead (MkRelRef _ h _ _)) = map (\a => catAttribute cat a.attributeName) h.attributes
namesOf _ (RowsRead _ h) = map (\a => columnIdent a.attributeName) h.attributes
namesOf _ (BuiltinRead _ b) = map (\a => columnIdent a.attributeName) (builtinHeading (fnOfBuiltin b)).attributes
namesOf _ (OtherRead _) = []

||| A builtin's call as its FROM item reads it, each argument a term of the region spelled over the `k` atoms before
||| it (`earlier`, each beside its columns' names).
callOf : CatalogRender -> (k : Nat) -> (Nat -> OccId) -> (earlier : List (Nat, List SqlIdent)) -> Builtin ctx f -> BuiltinCall
callOf cat k occOf earlier (BRest t s) = CallRest (termSpell cat k occOf earlier t) (termSpell cat k occOf earlier s)
callOf cat k occOf earlier (BSplit t sep) = CallSplit (termSpell cat k occOf earlier t) sep
callOf cat k occOf earlier (BSplitLast t sep) = CallSplitLast (termSpell cat k occOf earlier t) sep
callOf cat k occOf earlier (BTokens t) = CallTokens (termSpell cat k occOf earlier t)
callOf cat k occOf earlier (BSeries l h) = CallSeries (termSpell cat k occOf earlier l) (termSpell cat k occOf earlier h)

||| The select list of a region: each output attribute labelled by its name (columnIdent), its term a Spell.
selectList : CatalogRender -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Heading -> Proj out fs
          -> Either PlanRefusal (List (SqlIdent, Spell))
selectList cat n occOf columnsOf hd p = go hd.attributes p
  where
    go : List Attribute -> Proj out gs -> Either PlanRefusal (List (SqlIdent, Spell))
    go (a :: as) (ProjCons e rest) = map ((columnIdent a.attributeName, termSpell cat n occOf columnsOf e) ::) (go as rest)
    go _ _ = Right []

||| A relation parameter's columns as its `unnest` names them.
paramColumns : Heading -> Either PlanRefusal (List SqlIdent)
paramColumns h = Right (map (\a => columnIdent a.attributeName) h.attributes)

||| Whether an existence test keeps the rows its inner side holds a row for or the rows it holds none for: a semijoin
||| or an antijoin, never an inner join.
public export
data TestKind = MustExist | MustNotExist

testJoin : TestKind -> JoinType
testJoin MustExist = JoinSemi
testJoin MustNotExist = JoinAnti

negateTest : TestKind -> TestKind
negateTest MustExist = MustNotExist
negateTest MustNotExist = MustExist

||| An existence test's inner side: one relation parameter's rows, or one relation's (a set-wise check's probed parent).
public export
data TestSide = TestRows RowsSource | TestTable QualName

||| An existence test a region carries: a semijoin or antijoin whose inner side is one relation parameter's rows or one
||| relation's, its conjuncts over that row and the region's row context (the inner row first), the rows one scan
||| of it visits, and its inner side's region (its position in Analysis.Closure.decompose's list, from its statement's base).
public export
record RowsTest (out : List Heading) where
  constructor MkRowsTest
  kind : TestKind
  side : TestSide
  inner : Heading
  conj : List (Expr (inner :: out) TyBool)
  visits : CardBound
  region : Nat

||| What a region's existence tests add to it: the inner relations a correlated test joins (after the region's own),
||| one predicate each (after the region's conjuncts), its semijoin or antijoin edge, the constant predicates of
||| the tests over a relation parameter that read no relation of the region (an uncorrelated EXISTS, which PostgreSQL
||| runs once), and the constant probes of the tests over a relation that read none (ConstProbe).
record TestsAdded (0 ip : IndexPlan) where
  constructor MkTestsAdded
  rels : List (DraftRel ip)
  edges : List DraftEdge
  constants : List ConstPred
  probes : List (ConstProbe ip)

||| The region's existence tests added: test j at occurrence `occOf (n + j)` and predicate ordinal `predBase + j`; a
||| correlated one a relation of the region (at `relBase` onward) under its semijoin or antijoin edge, the outer
||| relations it reads its left side and its column equalities its keys (a relation's inner side read by its planned
||| seeks in its region (RowsTest.region), each seek under the outer relations it reads); one over a
||| relation parameter that reads none of the region's relations an EXISTS (or NOT EXISTS) over its own rows under its
||| own conjuncts, a constant predicate PostgreSQL runs once.
addTests : PlanInputs ip -> (n : Nat) -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> List (DraftRel ip) -> (predBase : Nat)
          -> (relBase : Nat) -> List (RowsTest out) -> Either PlanRefusal (TestsAdded ip)
addTests inp n occOf columnsOf rels predBase relBase tests = go 0 relBase tests
  where
    go : Nat -> Nat -> List (RowsTest out) -> Either PlanRefusal (TestsAdded ip)
    go _ _ [] = Right (MkTestsAdded [] [] [] [])
    go j ri (t :: ts) =
      let occ = occOf (n + j)
          k = predBase + j
          occ' = \i => if i == n then occ else occOf i
          whole = conjoin t.conj
          outer = filter (\i => i < n) (atomsReadBy (S n) (exprMask whole))
       in case t.side of
        TestTable rel => case outer of
          [] =>
            -- its conjuncts read its own row (atom n, here as occurrence occ) and the statement's parameters alone: a
            -- constant probe, its relation read by its planned key seek (none planned is SeekNotPlanned)
            let cols = map (\a => catAttribute inp.catalogue a.attributeName) t.inner.attributes
                filtered = any (\c => not (isEqualityConjunct c)) t.conj
                spell = MkSpell [] (\st, _ =>
                          let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                             else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                          mapOutcome conj (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue st) (S n) occ' own)) t.conj)) in
            case tableAccesses {tbl = catTable inp.catalogue rel} inp t.region 0 (const t.visits) [] ri rel t.inner occ filtered of
              Left why => Left why
              Right [] => Left (SeekNotPlanned (n + j))
              Right (MkDraftAccess (IndexScan seek) _ _ _ :: _) =>
                let probe = MkConstProbe (probedBy t.kind) occ rel (catTable inp.catalogue rel) seek (MkPredRef k spell) in
                map (\rest => { probes $= (probe ::) } rest) (go (S j) ri ts)
          (o :: os) =>
            let cols = map (\a => catAttribute inp.catalogue a.attributeName) t.inner.attributes
                columns' = columnsOf ++ [(n, cols)]
                filtered = any (\c => not (isEqualityConjunct c)) t.conj in
            case tableAccesses inp t.region 0 (const t.visits) outer ri rel t.inner occ filtered [] SortAsc of
              Left why => Left why
              Right [] => Left (SeekNotPlanned (n + j))
              Right (a :: as) =>
                let rr = MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) t.inner (map (\c => (occ, c)) cols)
                           (MkNonEmpty a as)
                    keys = concatMap (keyOf ri occ cols) t.conj
                    keysOnly = length keys == length t.conj
                    edge = MkDraftEdge (testJoin t.kind) (o ::: os) (ri ::: []) (MkPredRef k (termSpell inp.catalogue (S n) occ' columns' whole)) keys keysOnly in
                map (\rest => MkTestsAdded (rr :: rest.rels) (edge :: rest.edges) rest.constants rest.probes) (go (S j) (S ri) ts)
        TestRows param =>
          case paramColumns t.inner of
             Left why => Left why
             Right cols => let columns' = columnsOf ++ [(n, cols)] in case (outer, t.conj) of
               ([], _) =>
                 -- its conjuncts read its own row (atom n, here as occurrence occ) and the statement's parameters alone
                 let test = MkConstTest k (probedBy t.kind) (\st =>
                               let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                                  else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                               andThen (st.stmtParam (rowsKey param) (ParamRows t.inner)) (\arrays =>
                                 mapOutcome (\ws => existsBody (paramRowsItem (sqlNames inp.catalogue) t.inner arrays (aliasIdent occ) cols) (map Holds ws))
                                   (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue st) (S n) occ' own)) t.conj))) in
                 map (\rest => { constants := Testing test :: rest.constants } rest) (go (S j) ri ts)
               (o :: os, _) =>
                 let rel = MkDraftRel (ParamArrays occ (MkRowsSpell (\st, al, cs => mapOutcome (\arrays => paramRowsItem (sqlNames inp.catalogue) t.inner arrays al cs) (st.stmtParam (rowsKey param) (ParamRows t.inner))))) t.inner (map (\c => (occ, c)) cols)
                             (MkNonEmpty (MkDraftAccess ValuesScan [] t.visits []) [])
                     keys = concatMap (keyOf ri occ cols) t.conj
                     keysOnly = length keys == length t.conj
                     edge = MkDraftEdge (testJoin t.kind) (o ::: os) (ri ::: []) (MkPredRef k (termSpell inp.catalogue (S n) occ' columns' whole)) keys keysOnly in
                 map (\rest => MkTestsAdded (rel :: rest.rels) (edge :: rest.edges) rest.constants rest.probes) (go (S j) (S ri) ts)
      where
        -- Column p of the test's own row; its terms are typed against its heading, so a p past it is a compiler bug.
        columnAt : List SqlIdent -> Nat -> Outcome SqlIdent
        columnAt cs p = case indexList p cs of
          Found c => Done c
          Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
        probedBy : TestKind -> Probed
        probedBy MustExist = ProbeHolds
        probedBy MustNotExist = ProbeAbsent
        colRefOf : Nat -> Nat -> Lookup DraftCol
        colRefOf atom col = case indexList atom rels of
          Found rr => mapLookup (\(o, ident) => MkDraftCol atom o ident) (indexList col rr.columns)
          Missing => Missing
        -- An equality of an inner column (row 0) and an outer atom's column: its (outer, inner) key pair.
        keyOf : Nat -> OccId -> List SqlIdent -> Expr (inner :: out) TyBool -> List (DraftCol, DraftCol)
        keyOf ri' o cs c = case columnEquality c of
          Found ((r1, c1), (r2, c2)) =>
            let pair = \outerRow, outerCol, innerCol =>
                         case (colRefOf (minus n outerRow) outerCol, indexList innerCol cs) of
                           (Found x, Found y) => [(x, MkDraftCol ri' o y)]
                           _ => []
             in if r1 == 0 && r2 > 0 && r2 <= n then pair r2 c2 c1
                else if r2 == 0 && r1 > 0 && r1 <= n then pair r1 c1 c2 else []
          Missing => []

||| A region before plan selection. Its next free name labels it when it participates in a union.
public export
record Prepared (0 ip : IndexPlan) (h : Heading) where
  constructor MkPrepared
  arm : ArmInput ip h
  0 distinct : RowsDistinct arm.problem.top.rowsKind

||| A region of at least one relation (`S w`) as its join problem: partitioned into problems of at most eight relations
||| (Plan.Enumerate.partitionFences, its fences named from `next`), its plan selected later; the statement's SQL is bound
||| to the problems' regions only when it is printed (Plan.Project), so a predicate partitioning moved into a fence is
||| spelled there. A region of no relation is no problem (the enumerator has no plan of it): a rule of no atom is
||| planned as OneRow instead.
export
finishRegion : {w : Nat} -> (region : JoinRegion ip 0 (S w)) -> RegionSql -> PlanName -> (0 d : RowsDistinct region.rowsKind)
            -> Either PlanRefusal (Prepared ip region.output)
finishRegion region sqlParts next d =
  case partitionFences next region of
    FenceRefused why => Left (FenceUnbuilt why)
    Fenced p kind out =>
      Right (MkPrepared (MkArmInput (MkPlanName (next.planNumber + toB32 p.fenceCount)) p out sqlParts)
               (replace {p = RowsDistinct} (sym kind) d))

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection.
planRegionOf :
  {0 ip : IndexPlan} -> {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} ->
  PlanInputs ip -> Nat -> Facts q at -> (hd : Heading) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) ->
  SetOrBag -> Want WantedKey -> RowLimit -> List (RowsTest out) -> Either PlanRefusal (Prepared ip hd)
planRegionOf inp base facts hd atoms sel proj sob want limit tests =
  let reads = atomReads atoms
      n = length reads
   in     let occOf = \i => MkOccId (inp.firstFree + toB32 i)
              conjs = concatMap conjuncts sel
              classified = zip (natsBelow (length conjs)) conjs
              locals = concatMap (localOf n) classified
           in case traverseE (relOf facts n reads locals occOf) (zip (natsBelow n) reads) of
                Left why => Left why
                Right rels =>
                  let columnsOf = zipWith (\i, rr => (i, map snd rr.columns)) (natsBelow (length rels)) rels
                      spellOf = termSpell inp.catalogue n occOf columnsOf
                      edges = concatMap (edgeOf n rels spellOf) classified
                      constants = constantsOf n spellOf classified
                      predLocals = map (\l => (MkPredRef (fst l) (spellOf (fst (snd l))), snd (snd l))) locals in
                  case wantOf rels of
                    Left why => Left why
                    Right want =>
                       case addTests inp n occOf columnsOf rels (length conjs) (length rels) tests of
                        Left why => Left why
                        Right added => case selectList inp.catalogue n occOf columnsOf hd proj of
                         Left why => Left why
                         Right select =>
                            let next = MkPlanName (inp.firstFree + toB32 (n + length tests))
                                sqlParts = MkRegionSql select
                                allRels = rels ++ added.rels
                                allEdges = edges ++ added.edges
                                allConstants = constants ++ added.constants
                             in case map (predLocals ++) (anchorLocal (length conjs + length tests) occOf columnsOf) >>= (\ls => regionAtWidth allRels allEdges ls want) of
                              Left why => Left why
                              Right (_ ** pl) => case sob of
                                  BagHead =>
                                    finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit BagRows)
                                      sqlParts next RowsMayRepeat
                                  SetHead =>
                                    -- the region's own head (the closure's) when no test reads it through a binding
                                    case (if isNil tests then Found (headTerms facts) else headOf n proj) of
                                     Missing =>
                                        finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit DedupedRows)
                                          sqlParts next RowsDeduped
                                     Found terms => case uniqueOutput facts terms of
                                      NotUnique _ =>
                                        finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit DedupedRows)
                                          sqlParts next RowsDeduped
                                      IsUnique u =>
                                        finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit SetRows)
                                          sqlParts next (RowsAreDistinct (MkDistinctProof _ _ _ _ u))
  where
    -- The head's terms among the region's: each output a plain column of an atom, read off the atom's columns (an
    -- existence test filters the region's rows and adds none, so the region's own facts decide whether they are a key).
    -- A head read through a binding with a term that is no plain column is not known to be a key: Missing, and the
    -- statement deduplicates.
    headOf : Nat -> Proj out fs -> Lookup (List (RegionTerm q at))
    headOf k p = columnTerms p
      where
        columnTerm : (Nat, Nat) -> Lookup (RegionTerm q at)
        columnTerm (row, col) = if row < k
          then case atomAt facts (minus k (S row)) of
                 Found a => indexList col (atomColumns a)
                 Missing => Missing
          else Missing
        columnTerms : Proj ctx gs -> Lookup (List (RegionTerm q at))
        columnTerms ProjNil = Found []
        columnTerms (ProjCons e rest) = case plainCols e of
          [rc] => case (columnTerm rc, columnTerms rest) of
            (Found t, Found ts) => Found (t :: ts)
            _ => Missing
          _ => Missing

    rowsIn : {w : Nat} -> RelSet w -> RelSet w -> CardBound
    rowsIn s p = boundOf inp.sizes facts (filterMapLookup (atomAt facts) (map finToNat (members s)))
                   (classesOf (classesOfAtoms facts (map finToNat (members p))))

    -- A conjunct over one atom: its ordinal, the conjunct and the atom.
    localOf : Nat -> (Nat, Expr out TyBool) -> List (Nat, Expr out TyBool, Nat)
    localOf n (k, c) = case atomsReadBy n (exprMask c) of
      [i] => [(k, c, i)]
      _ => []

    constantsOf : Nat -> (Expr out TyBool -> Spell) -> List (Nat, Expr out TyBool) -> List ConstPred
    constantsOf n sp kcs = map (\kc => Holding (MkPredRef (fst kc) (sp (snd kc)))) (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

    colRefAt : List (DraftRel ip) -> Nat -> Nat -> Lookup DraftCol
    colRefAt rels atom col = case indexList atom rels of
      Found rr => case indexList col rr.columns of
        Found (occ, ident) => Found (MkDraftCol atom occ ident)
        Missing => Missing
      Missing => Missing

    -- The keys after the first, each a column of atom `a` in direction `d`: their columns.
    columnsOn : Bits32 -> Direction -> List WantedKey -> Lookup (List Bits32)
    columnsOn _ _ [] = Found []
    columnsOn a d (ColumnKey b c _ e :: rest) =
      if andB (a == b) (sameDirection d e) then mapLookup (c ::) (columnsOn a d rest) else Missing
    columnsOn _ _ _ = Missing

    -- An after-anchor page's anchor: the region's wanted order, every key a column of one atom in one direction (one
    -- row comparison; a page over keys of two atoms or two directions is not planned yet).
    anchor : Either PlanRefusal Anchor
    anchor = case (inp.page, want) of
      (AfterAnchor, Wants (ColumnKey a c _ d :: ks)) => case columnsOn a d ks of
        Found cs => Right (AnchorOn (toNat a) (c ::: cs) d)
        Missing => Left (FormNotPlanned PageOrderAcrossRelations)
      (AfterAnchor, Wants (ComputedKey _ _ _ :: _)) => Left (FormNotPlanned PageOrderedByComputed)
      (AfterAnchor, Wants []) => Left (FormNotPlanned PageOfAtMostOneRow)
      _ => Right NoAnchor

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
      Right (AnchorOn a cs _) => if a == i then forget cs else []
      _ => []


    -- The anchor as a predicate of its atom (ordinal `ord`, after the region's conjuncts and tests): the order's
    -- columns as one row past the anchor's parts (greater ascending, less descending), each part at its column's type.
    anchorLocal : Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Either PlanRefusal (List (PredRef, Nat))
    anchorLocal ord occOf columnsOf = case anchor of
      Left why => Left why
      Right NoAnchor => Right []
      Right (AnchorOn a cs dir) => case (indexList a (atomReads atoms), mapLookup snd (indexList a columnsOf)) of
        (Found (TableRead rel h), Found names) =>
          let occ = occOf a
              op = case dir of
                     Asc => OpGt
                     Desc => OpLt
              parts = zip (natsBelow (length (forget cs))) (forget cs)
              partOf : {0 ar : Nat} -> StatementSpelling ar -> (Nat, Bits32) -> Outcome (SqlExpr ar NotNull)
              partOf st (j, c) = case indexList (toNat c) h.attributes of
                Found at => st.stmtParam PageKey (ParamPage (AnchorPart j at.attributeTy))
                Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn (SubjectRelation rel)))
              spell = MkSpell [(occ, names)] (\st, cols =>
                        andThen (gatherAll (\c => cols occ (toNat c)) (forget cs)) (\lhs =>
                        andThen (gatherAll (partOf st) parts) (\rhs =>
                        case (lhs, rhs) of
                          ([l], [r]) => Done (EBinOp op l r)
                          (l :: ls, r :: rs) => Done (EBinOp op (ERow (l ::: ls)) (ERow (r ::: rs)))
                          _ => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) (SubjectRelation rel))))))
           in Right [(MkPredRef ord spell, a)]
        _ => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))

    -- The region's wanted order (Analysis.Closure's): each column key its atom's column, each computed key its output
    -- column's label (sorted by, never delivered by a scan); an order key no plan orders by is not planned.
    wantOf : List (DraftRel ip) -> Either PlanRefusal (List (DraftKey, SortDir))
    wantOf rels = case want of
      WantUnplanned KeyNotOutputColumn => Left (FormNotPlanned OrderKeyNotOutput)
      WantUnplanned KeyOverCorrelationRow => Left (FormNotPlanned OrderKeyOverCorrelation)
      Wants ks => traverseE draftKey ks
      where
        sortDir : Direction -> SortDir
        sortDir Asc = SortAsc
        sortDir Desc = SortDesc
        draftKey : WantedKey -> Either PlanRefusal (DraftKey, SortDir)
        draftKey (ColumnKey a c _ d) = case colRefAt rels (toNat a) (toNat c) of
          Found col => Right (DraftColumn col, sortDir d)
          Missing => Left (FormNotPlanned OrderKeyPastColumns)
        draftKey (ComputedKey _ o d) = case indexList o hd.attributes of
          Found at => Right (DraftOutput (columnIdent at.attributeName), sortDir d)
          Missing => Left (TermBroken (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation)))

    ||| A conjunct over two or more atoms as an inner edge: its last atom on the right, the others on the left; an
    ||| equality of one left and one right column its hashable and mergeable key (btree equality is both).
    edgeOf : Nat -> List (DraftRel ip) -> (Expr out TyBool -> Spell) -> (Nat, Expr out TyBool) -> List DraftEdge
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
         in [MkDraftEdge JoinInner left right (MkPredRef k (sp c)) keyPairs keyed]
      _ => []

    relOf : Facts q at -> Nat -> List AtomRead -> List (Nat, Expr out TyBool, Nat) -> (Nat -> OccId) ->
            (Nat, AtomRead) -> Either PlanRefusal (DraftRel ip)
    relOf f n reads locals occOf (i, TableRead (MkRelRef rel h _ _)) =
      let occ = occOf i in
      case lookupMap rel inp.imports of
        Found t =>
          let visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
              keyed = case atomAt f i of
                        Found ai => all (\c => elem c (fixedColumns f [] ai)) t.key
                        Missing => False
              draft = \(read : ImportRead rel) =>
                Right (MkDraftRel (ImportView occ rel t.view read) h (map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes)
                         (MkNonEmpty (MkDraftAccess ViewScan [] visits []) [])) in
          -- a read binding the import's key seeks the publisher's key index; any other scans the relation whole, written
          -- only under the program's declared scan of it (Analysis.Index refused every undeclared one already)
          if keyed then draft (KeyedImport t.keyIndex) else case scanDecision inp.scans rel of
            Declared declared => draft (WholeImport declared)
            Undeclared => Left (SeekNotPlanned i)
        Missing =>
          let filtered = any (\l => andB (snd (snd l) == i) (not (isEqualityConjunct (fst (snd l))))) locals
              cols = map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes
           in case (case atomAt f i of
                      Found ai => tableAccesses inp base i (seekVisits inp.sizes f ai) [] i rel h occ filtered (anchorCols i) (atomDir i)
                      Missing => Right []) of
                Left why => Left why
                Right [] => Left (SeekNotPlanned i)
                Right (a :: as) => Right (MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f n reads locals occOf (i, RowsRead p h) =
      let occ = occOf i
          visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
       in map (\names => MkDraftRel (ParamArrays occ (MkRowsSpell (\st, al, cs => mapOutcome (\arrays => paramRowsItem (sqlNames inp.catalogue) h arrays al cs) (st.stmtParam (rowsKey p) (ParamRows h))))) h (map (\c => (occ, c)) names)
                             (MkNonEmpty (MkDraftAccess ValuesScan [] visits []) []))
              (paramColumns h)
    -- a builtin: its call over the atoms before it (its arguments spelled over their rows, row j atom k - 1 - j), one
    -- function scan under each row of the atoms its arguments read (`needs`), at most one row a probe for rest and
    -- splitLast, as many as its arguments decide for split, tokens and series
    relOf _ n reads _ occOf (i, BuiltinRead k b) =
      let occ = occOf i
          h = builtinHeading (fnOfBuiltin b)
          earlier = zip (natsBelow k) (map (namesOf inp.catalogue) (take k reads))
          visits = case builtinRows b of
                     AtMostOneRow => atMost 1
                     RowsOfItsArguments => MkCardBound 1 [] exponentOne
       in Right (MkDraftRel (BuiltinRows occ (callOf inp.catalogue k occOf earlier b)) h (map (\a => (occ, columnIdent a.attributeName)) h.attributes)
                   (MkNonEmpty (MkDraftAccess FunctionScan (atomsReadBy k (builtinMask b)) visits []) []))
    relOf _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)


-- A binding region and the existence tests over its rows, as Check lowers a rule with semijoin and antijoin
-- conjuncts: `let b = (B ⋉ T1 ▷ T2 ..) in σ π (b)`, B one match region, each test's inner side one relation or relation
-- parameter, or a union of arms (a disjunction of such tests and predicates of the binding's row).
record Base (renv : List Heading) (cenv : List Heading) (b : Heading) where
  constructor MkBase
  0 out : List Heading
  atoms : Atoms renv cenv out
  sel : List (Expr out TyBool)
  proj : Proj out (attributes b)

||| One existence test over the binding's row: its kind, its inner side, its conjuncts and its inner side's region,
||| counted from the binding region (region 0) in Analysis.Closure.decompose's walk.
record RawTest (cenv : List Heading) (b : Heading) where
  constructor MkRawTest
  kind : TestKind
  side : TestSide
  inner : Heading
  conj : List (Expr (inner :: b :: cenv) TyBool)
  region : Nat

negated : RawTest cenv b -> RawTest cenv b
negated t = { kind $= negateTest } t

-- An existence test's inner side: one relation parameter's rows or one relation's.
innerTest : TestKind -> Nat -> Rel renv (b :: cenv) r -> Either PlanRefusal (RawTest cenv b)
innerTest k reg (Join _ (AtomsSnoc AtomsNil (AtomRows p h)) conj _ _ _) = Right (MkRawTest k (TestRows p) h conj reg)
innerTest k reg (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef rel h _ _))) conj _ _ _) = Right (MkRawTest k (TestTable rel) h conj reg)
innerTest _ _ _ = Left (FormNotPlanned ExistenceOverOtherTerm)

||| A union arm under the binding's row, read as what it states of that row when it holds a row: a predicate (a region
||| of no relation under its selection), or a test (a region of no relation under a semijoin or antijoin of an inner
||| side, its inner side's test; any other arm, the test of the arm itself as an inner side).
data ArmLit : List Heading -> Heading -> Type where
  ArmHolds : Expr (b :: cenv) TyBool -> ArmLit cenv b
  ArmTest : RawTest cenv b -> ArmLit cenv b

-- The test of an arm's inner side under its region of no relation (the arm's region `reg`, the inner side's after it):
-- the one-row region has no column, so the inner side reads only the binding's row.
underOneRow : TestKind -> Nat -> Rel renv (l :: b :: cenv) r -> Either PlanRefusal (ArmLit cenv b)
underOneRow k reg inner = case strengthenRel (Drop ThinId) inner of
  StrongRel inner' => map ArmTest (innerTest k (S reg) inner')
  RelReadsDropped => Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))

armLit : Nat -> Rel renv (b :: cenv) r -> Either PlanRefusal (ArmLit cenv b)
armLit _ (Join _ AtomsNil sel _ _ _) = Right (ArmHolds (conjoin sel))
armLit reg (DJoin DSemi (Join _ AtomsNil [] _ _ _) inner SemiOut _) = underOneRow MustExist reg inner
armLit reg (DJoin DAnti (Join _ AtomsNil [] _ _ _) inner AntiOut _) = underOneRow MustNotExist reg inner
armLit reg r = map ArmTest (innerTest MustExist reg r)

-- Each arm's literal, each arm's regions after the arms before it.
armLits : Nat -> List (Rel renv (b :: cenv) r) -> Either PlanRefusal (List (ArmLit cenv b))
armLits _ [] = Right []
armLits reg (a :: as) = [| armLit reg a :: armLits (reg + regionCount a) as |]

||| One step of the binding's chain: a test every kept row passes, a predicate of the binding's row, or a disjunction
||| of predicates and at least one test (a semijoin over a union whose arms do not all reduce): the rows one of its
||| predicates holds of or one of its tests passes.
data Step : List Heading -> Heading -> Type where
  Passes : RawTest cenv b -> Step cenv b
  Holds : Expr (b :: cenv) TyBool -> Step cenv b
  OneOf : List (Expr (b :: cenv) TyBool) -> List1 (RawTest cenv b) -> Step cenv b

holdsOf : List (ArmLit cenv b) -> List (Expr (b :: cenv) TyBool)
holdsOf [] = []
holdsOf (ArmHolds p :: ls) = p :: holdsOf ls
holdsOf (ArmTest _ :: ls) = holdsOf ls

testsOf : List (ArmLit cenv b) -> List (RawTest cenv b)
testsOf [] = []
testsOf (ArmHolds _ :: ls) = testsOf ls
testsOf (ArmTest t :: ls) = t :: testsOf ls

||| A test over the arms `l :: ls` (one arm for a test over one inner side): an antijoin over a union is the
||| conjunction of its arms' negations (each a step); a semijoin is their disjunction, a predicate where every arm is
||| one.
armSteps : TestKind -> ArmLit cenv b -> List (ArmLit cenv b) -> List (Step cenv b)
armSteps MustNotExist l ls = map notArm (l :: ls)
  where
    notArm : ArmLit cenv b -> Step cenv b
    notArm (ArmHolds p) = Holds (exprNot p)
    notArm (ArmTest t) = Passes (negated t)
armSteps MustExist l ls = case (l, testsOf ls) of
  (ArmTest t, ts) => [OneOf (holdsOf ls) (t ::: ts)]
  (ArmHolds p, t :: ts) => [OneOf (p :: holdsOf ls) (t ::: ts)]
  (ArmHolds p, []) => [Holds (disjoin (MkNonEmpty p (holdsOf ls)))]

-- A test's steps: over a union, its arms'; over any other inner side, that side's.
stepsOf : TestKind -> Nat -> Rel renv (b :: cenv) r -> Either PlanRefusal (List (Step cenv b))
stepsOf k reg (FacetUnion a c rest _) = case armLits reg (a :: c :: rest) of
  Left why => Left why
  Right [] => Left (TermBroken (MkIce InPlanRel (WasEmpty (EmptyOf MRegion) WholeInstallation)))
  Right (l :: ls) => Right (armSteps k l ls)
stepsOf k reg r = map (\l => armSteps k l []) (armLit reg r)

mutual
  -- The binding region under its chain of existence tests, innermost (first applied) first, and the regions it holds.
  tested : Rel renv cenv b -> Either PlanRefusal (Base renv cenv b, List (Step cenv b), Nat)
  tested (Join b atoms sel proj BagHead _) = Right (MkBase _ atoms sel proj, [], 1)
  tested (Join _ _ _ _ SetHead _) = Left (FormNotPlanned ExistenceOverSetHead)
  tested (DJoin DSemi l r SemiOut _) = testedUnder MustExist l r
  tested (DJoin DAnti l r AntiOut _) = testedUnder MustNotExist l r
  tested _ = Left (FormNotPlanned ExistenceBeyondOneRegion)

  testedUnder : TestKind -> Rel renv cenv b -> Rel renv (b :: cenv) r -> Either PlanRefusal (Base renv cenv b, List (Step cenv b), Nat)
  testedUnder k l r = case tested l of
    Left why => Left why
    Right (base, steps, used) => map (\more => (base, steps ++ more, used + regionCount r)) (stepsOf k used r)

||| The predicates and tests one arm's region applies.
record ArmSteps (cenv : List Heading) (b : Heading) where
  constructor MkArmSteps
  preds : List (Expr (b :: cenv) TyBool)
  tests : List (RawTest cenv b)

joinArms : ArmSteps cenv b -> ArmSteps cenv b -> ArmSteps cenv b
joinArms a d = MkArmSteps (a.preds ++ d.preds) (a.tests ++ d.tests)

||| A disjunction of predicates P and tests T1 .. Tk as disjoint arms (C-OPT): P; ¬P ∧ T1; ¬P ∧ ¬T1 ∧ T2; ...; each
||| row of the binding in at most one, kept by exactly one where the disjunction holds of it.
-- The tests' disjoint arms: T1; ¬T1 ∧ T2; ...; the tests before `t` negated in each.
testArms : List (RawTest cenv b) -> RawTest cenv b -> List (RawTest cenv b) -> List1 (ArmSteps cenv b)
testArms before t [] = MkArmSteps [] (map negated before ++ [t]) ::: []
testArms before t (u :: us) = MkArmSteps [] (map negated before ++ [t]) ::: forget (testArms (before ++ [t]) u us)

disjointArms : List (Expr (b :: cenv) TyBool) -> List1 (RawTest cenv b) -> List1 (ArmSteps cenv b)
disjointArms [] (t ::: ts) = testArms [] t ts
disjointArms (p :: ps) (t ::: ts) =
  let any = disjoin (MkNonEmpty p ps) in
  MkArmSteps [any] [] ::: forget (map (joinArms (MkArmSteps [exprNot any] [])) (testArms [] t ts))

bind1 : List1 a -> (a -> List1 c) -> List1 c
bind1 (x ::: xs) f = case f x of
  y ::: ys => y ::: (ys ++ concatMap (\z => forget (f z)) xs)

||| A binding's arms: every step but a disjunction adds to every arm; a disjunction splits each arm into its disjoint
||| arms, so one arm stands for a chain of no disjunction.
expand : List (Step cenv b) -> List1 (ArmSteps cenv b)
expand = foldl step (MkArmSteps [] [] ::: [])
  where
    step : List1 (ArmSteps cenv b) -> Step cenv b -> List1 (ArmSteps cenv b)
    step as (Passes t) = map (\a => joinArms a (MkArmSteps [] [t])) as
    step as (Holds p) = map (\a => joinArms a (MkArmSteps [p] [])) as
    step as (OneOf ps ts) = bind1 as (\a => map (joinArms a) (disjointArms ps ts))

||| A planned shape: one region, or the disjoint arms of a disjunction of existence tests, the union ordered by its
||| output labels.
data Shape : (0 ip : IndexPlan) -> Heading -> Type where
  OneRegion : Prepared ip h -> Shape ip h
  Split : (arms : List1 (ArmInput ip h)) -> (order : List (SqlIdent, SortDir)) -> (rk : ArmRows)
          -> (0 d : RowsDistinct (armRowsKind rk)) -> Shape ip h

shapeArms : Shape ip h -> List1 (ArmInput ip h)
shapeArms (OneRegion p) = p.arm ::: []
shapeArms (Split as _ _ _) = as

lastArm : List1 a -> a
lastArm (x ::: xs) = go x xs
  where
    go : a -> List a -> a
    go y [] = y
    go _ (y :: ys) = go y ys

||| The plan name free after a shape's arms, each arm holding its own.
freeAfter : Shape ip h -> Bits32
freeAfter sh = (lastArm (shapeArms sh)).name.planNumber + 1

||| A region's proof its rows are distinct, where its rows kind is a set.
data SetProof : Type where
  MkSetProof : (0 d : RowsDistinct SetRows) -> SetProof

asSet : (rk : RowsKind) -> (0 d : RowsDistinct rk) -> Lookup SetProof
asSet SetRows d = Found (MkSetProof d)
asSet _ _ = Missing

||| The union of a split's arms: of all rows for a bag head (each binding row in one arm, with its multiplicity); of all
||| rows for a set head whose every arm's head holds a key of the binding (disjoint bindings, distinct rows); else
||| removing the duplicates two arms' projections may share.
splitOf : SetOrBag -> List1 (Prepared ip h) -> Shape ip h
splitOf BagHead ps = Split (map (.arm) ps) [] ArmBag RowsMayRepeat
splitOf SetHead ps@(p ::: _) =
  let arms = map (.arm) ps in
  if all (\q => isSet q.arm.problem.top.rowsKind) (forget ps)
    then case asSet p.arm.problem.top.rowsKind p.distinct of
      Found (MkSetProof d) => Split arms [] ArmSet d
      Missing => Split arms [] RuleSet RowsDeduped
    else Split arms [] RuleSet RowsDeduped
  where
    isSet : RowsKind -> Bool
    isSet SetRows = True
    isSet _ = False

-- A rule with existence tests as its regions: the body's selection and head read through the binding region's head
-- (Opt.Rules.Region.throughHead), each test's conjuncts too (under its inner row), so every term stands over the
-- binding region's own row context, and each test is a semijoin or antijoin edge of its region. A chain of no
-- disjunction is one region; a disjunction splits the binding into its disjoint arms, each one region whose tests are
-- AND-ed edges, so no test stands under an OR.
planTested :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} ->
  (PlanInputs ip) -> Nat -> Facts q at -> List CardBound -> Rel renv cenv b -> (hd : Heading) -> List (Expr (b :: cenv) TyBool)
  -> Proj (b :: cenv) (attributes hd) -> SetOrBag -> Want WantedKey -> RowLimit
  -> Either PlanRefusal (Shape ip hd)
planTested inp base facts visits bound hd selB projB sob want limit = case tested bound of
  Left why => Left why
  Right (_, [], _) => Left (FormNotPlanned LetBindingPlanned)
  Right (MkBase _ atoms sel proj, steps, _) =>
    let s = throughHead atoms proj in
    case expand steps of
      a ::: [] => map OneRegion (region atoms sel s inp a want limit)
      a ::: (a' :: as) => case limit of
        FirstRows _ => Left (FormNotPlanned LimitOverDisjointArms)
        AllRows => map (splitOf sob) (planArms atoms sel s inp (a ::: a' :: as))
  where
    -- A test as its region's edge: its conjuncts through the binding's head, its visits its inner region's.
    rowsTest : Subst (b :: cenv) out -> RawTest cenv b -> Either PlanRefusal (RowsTest out)
    rowsTest s t = case indexList (pred t.region) visits of
      Found v => Right (MkRowsTest t.kind t.side t.inner (map (substExpr (SubstKeep s)) t.conj) v (base + t.region))
      Missing => Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))

    -- One arm's region: the binding's conjuncts, the body's and the arm's predicates, the arm's tests its edges.
    region : Atoms renv cenv out -> List (Expr out TyBool) -> Subst (b :: cenv) out -> PlanInputs ip -> ArmSteps cenv b
          -> Want WantedKey -> RowLimit -> Either PlanRefusal (Prepared ip hd)
    region atoms sel s i a w l = case traverseE (rowsTest s) a.tests of
      Left why => Left why
      Right tests => planRegionOf i base facts hd atoms (sel ++ map (substExpr s) (selB ++ a.preds)) (substProj s projB) sob w l tests

    -- Each arm planned alone, unordered, its occurrences and plan name after the arm before it.
    planArms : Atoms renv cenv out -> List (Expr out TyBool) -> Subst (b :: cenv) out -> PlanInputs ip -> List1 (ArmSteps cenv b)
            -> Either PlanRefusal (List1 (Prepared ip hd))
    planArms atoms sel s i (a ::: as) = case region atoms sel s i a (Wants []) AllRows of
      Left why => Left why
      Right p => map (p :::) (more ({ firstFree := p.arm.name.planNumber + 1 } i) as)
      where
        more : PlanInputs ip -> List (ArmSteps cenv b) -> Either PlanRefusal (List (Prepared ip hd))
        more _ [] = Right []
        more j (x :: xs) = case region atoms sel s j x (Wants []) AllRows of
          Left why => Left why
          Right q => map (q ::) (more ({ firstFree := q.arm.name.planNumber + 1 } j) xs)

unionOrder : (hd : Heading) -> OrderKey (hd :: cenv) -> Either PlanRefusal (SqlIdent, SortDir)
unionOrder hd (MkOrderKey e dir) = case plainCols e of
  [(Z, k)] => case indexList k hd.attributes of
    Found attr => Right (columnIdent attr.attributeName, case dir of { Asc => SortAsc; Desc => SortDesc })
    Missing => Left (FormNotPlanned UnionOrderKeyPastOutput)
  _ => Left (FormNotPlanned UnionOrderKeyNotOutput)

-- An ordered (and limited) term: one match region, or a rule with existence tests.
planOrdered :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} -> PlanInputs ip -> Nat -> Facts q at -> List CardBound -> Rel renv cenv h ->
  Want WantedKey -> RowLimit -> Either PlanRefusal (Shape ip h)
planOrdered inp base facts _ (Join hd atoms sel proj sob _) o l = map OneRegion (planRegionOf inp base facts hd atoms sel proj sob o l [])
planOrdered inp base facts vs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) o l =
  planTested inp base facts vs bound hd selB projB sob o l
planOrdered _ _ _ _ _ _ _ = Left (FormNotPlanned OrderBeyondOneRegion)

-- A split ordered by the order its term is wanted in, as its output labels; one region orders itself.
orderedBy : Rel renv cenv h -> OrderBy (h :: cenv) -> Shape ip h -> Either PlanRefusal (Shape ip h)
orderedBy r ob (Split as _ rk d) = case headingOfRel r of
  MkHeadingOf hd => map (\o => Split as o rk d) (traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys))
orderedBy _ _ sh = Right sh

||| A rule of no atom: the one row of its head's terms where its conjuncts (each constant: there is no atom to read)
||| hold, up to its limit, planned as OneRow over no relation, never as a join problem. Its bound is one row.
oneRow : PlanInputs ip -> (hd : Heading) -> List (Expr out TyBool) -> Proj out (attributes hd) -> RowLimit
      -> Either PlanRefusal (PlannedRel ip hd)
oneRow inp hd sel proj limit =
  let occOf = \i => MkOccId (inp.firstFree + toB32 i)
      conjs = concatMap conjuncts sel
      constants = zipWith (\k, c => Holding (MkPredRef k (termSpell inp.catalogue 0 occOf [] c))) (natsBelow (length conjs)) conjs in
  map (\select => MkPlannedRel (MkPlanEntry (OneRow (MkRegionSql select) constants limit) RowsMayRepeat) inp.firstFree)
      (selectList inp.catalogue 0 occOf [] hd proj)

||| The rows a statement of a read asks of its ordered root: all for its whole result, a page's rows (Logical.Sql's
||| PageRows, the page's size + 1, so the runtime learns whether a next page exists) for a page.
pageLimit : PageStmt -> RowLimit
pageLimit WholeResult = AllRows
pageLimit FirstPage = FirstRows (MkSpell [] (\st, _ => st.stmtParam PageKey (ParamPage PageRows)))
pageLimit AfterAnchor = FirstRows (MkSpell [] (\st, _ => st.stmtParam PageKey (ParamPage PageRows)))

||| One arm or standalone rule, its rows wanted in `want` (Analysis.Closure's wanted order of its first region, the one
||| its demands asked an index for). The binding region and its tests share a base probe offset.
planShape :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} -> PlanInputs ip -> Nat -> Facts q at -> List CardBound -> Want WantedKey ->
  Rel renv cenv h -> Either PlanRefusal (Shape ip h)
planShape inp base facts _ want (Join hd atoms sel proj sob _) = map OneRegion (planRegionOf inp base facts hd atoms sel proj sob want AllRows [])
planShape inp base facts vs want (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) =
  planTested inp base facts vs bound hd selB projB sob want AllRows
planShape inp base facts vs want (OrderLimit r (ExactOrder ob lim) _) =
  case lim of
    Unlimited => planOrdered inp base facts vs r want (pageLimit inp.page) >>= orderedBy r ob
    LimitTo e => planOrdered inp base facts vs r want (FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender inp.catalogue st) e)))
planShape _ _ _ _ _ (OrderLimit _ (NearestFirst _ _) _) = Left (FormNotPlanned NearestFirstOrder)
planShape _ _ _ _ _ (GroupBy _ _ _ _) = Left (FormNotPlanned AggregationRead)
planShape _ _ _ _ _ (FacetUnion _ _ _ _) = Left (FormNotPlanned NestedUnionPlanned)
planShape _ _ _ _ _ (Fix _ _ _) = Left (FormNotPlanned RecursiveRulePlanned)
planShape _ _ _ _ _ (Let _ _ _) = Left (FormNotPlanned LetBindingPlanned)
planShape _ _ _ _ _ (DJoin _ _ _ _ _) = Left (FormNotPlanned DependentJoinPlanned)

||| Closure enumerates every region of one arm before the next, including the body of a let.
prepareRegion : PlanInputs ip -> Nat -> Rel renv cenv h -> Either PlanRefusal (Shape ip h, Nat)
prepareRegion inp base q =
  case decompose q of
    Refused rs => Left (TermRefused rs)
    Internal ice => Left (TermBroken ice)
    Done rs => case rs.regions of
      -- the first region is the binding region (Closure visits a let's binding, then a dependent join's left side,
      -- first); the others are its tests' inner sides, then the body, each sized by its own closure
      (e :: es) => case e.closure of
        EmptyRegion _ => Left RegionUnclosed
        Consistent facts => case traverseE visitsOf es of
          Left why => Left why
          Right vs => map (\r => (r, base + length rs.regions)) (planShape inp base facts vs e.want q)
      [] => Left (TermBroken (MkIce InPlanRel (WasEmpty (EmptyOf MRegion) WholeInstallation)))
  where
    -- An inner side proved empty is the optimizer's to remove (EmptyDependentJoin): one left is its error.
    visitsOf : RegionEntry r -> Either PlanRefusal CardBound
    visitsOf e = case e.closure of
      Consistent f => Right (boundOf inp.sizes f (atomsOf f) noClasses)
      EmptyRegion _ => Left RegionUnclosed

-- The statement's probes have region numbers; SQL aliases have occurrence numbers.
-- Each arm consumes all its regions and reserves one plan name beyond its occurrences and fences.
moreArms : PlanInputs ip -> Nat -> List (Rel renv cenv h) -> Either PlanRefusal (List (ArmInput ip h), Bits32)
moreArms inp _ [] = Right ([], inp.firstFree)
moreArms inp base (q :: qs) = do
  (r, next) <- prepareRegion inp base q
  (arms, free) <- moreArms ({ firstFree := freeAfter r } inp) next qs
  Right (forget (shapeArms r) ++ arms, free)

planUnion : PlanInputs ip -> Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) ->
            List (OrderKey (h :: cenv)) -> Either PlanRefusal (PlannedRel ip h)
planUnion inp a b rest keys = case headingOfRel a of
  MkHeadingOf hd => do
    order <- traverseE (unionOrder hd) keys
    (first, next) <- prepareRegion inp 0 a
    (others, free) <- moreArms ({ firstFree := freeAfter first } inp) next (b :: rest)
    entry <- selectArms hd (case shapeArms first of { x ::: xs => x ::: (xs ++ others) }) order RuleSet RowsDeduped
    Right (MkPlannedRel entry free)

-- The first row of a context is its first heading: a column of row 0 is a column of that heading.
0 rowZero : {0 inner, h : Heading} -> Found inner = Found h -> h = inner
rowZero Refl = Refl

-- count(*) is an int8 whatever it counts.
0 countIsInt8 : AggTyping AggCount a r -> r = TyInt8
countIsInt8 CountRows = Refl

||| An aggregation's head as a grouped statement's items: each grouping term and aggregate argument a column of the
||| aggregated input (row 0, Check.Program's inner relation of grouping terms and arguments), a count of no argument.
groupItems : (fs : List Attribute) -> Grouping (inner :: cenv) fs -> Either PlanRefusal (GroupItems inner fs)
groupItems [] GroupNil = Right NoGroupItems
groupItems (f :: fs) (GroupKey (ECol (MkRowIx Z prf) c) rest) =
  map (GroupKeyItem (columnIdent f.attributeName) (replace {p = \x => ColIx x (attributeTy f)} (rowZero prf) c))
    (groupItems fs rest)
groupItems (_ :: _) (GroupKey _ _) = Left (FormNotPlanned GroupingTermBeyondColumn)
groupItems (f :: fs) (GroupAgg AggCount _ typing rest) =
  map (GroupCountItem (columnIdent f.attributeName) (countIsInt8 typing)) (groupItems fs rest)
groupItems (f :: fs) (GroupAgg fn {a} (ECol (MkRowIx Z prf) c) typing rest) =
  map (GroupAggItem (columnIdent f.attributeName) fn (replace {p = \x => ColIx x a} (rowZero prf) c) typing)
    (groupItems fs rest)
groupItems (_ :: _) (GroupAgg _ _ _ _) = Left (FormNotPlanned AggregateTermBeyondColumn)

||| An aggregation (γ) over one region: the region planned as its inner problem (its seeks and fences as any read's),
||| its head the grouped items, ordered by the output labels `order` and limited by `limit`. Its rows are distinct by
||| their keys, which its GROUP BY forms; its bound and cost are its inner problem's (one more pass groups its rows).
planGrouped : PlanInputs ip -> (hd : Heading) -> Rel renv cenv inner
           -> Grouping (inner :: cenv) (attributes hd) -> List (SqlIdent, SortDir) -> RowLimit
           -> Either PlanRefusal (PlannedRel ip hd)
planGrouped inp hd input g order limit = case headingOfRel input of
 MkHeadingOf _ => do
  (MkPrepared (MkArmInput next p out sql) d, _) <- prepareRegion inp 0 input
  entry <- selectPlan p sql d
  let entry' = replace {p = PlanEntry ip} out entry
  items <- groupItems (attributes hd) g
  case entry'.node of
    OneProblem pp => Right (MkPlannedRel (MkPlanEntry (Grouped pp items order limit) entry'.bound entry'.cost RowsDeduped)
                                         next.planNumber)
    _ => Left (FormNotPlanned AggregationOverSplitSemijoin)

||| A limit as the rows a plan keeps.
rowLimitOf : CatalogRender -> Limit cenv -> RowLimit
rowLimitOf _ Unlimited = AllRows
rowLimitOf cat (LimitTo e) = FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender cat st) e))

export
planRel : PlanInputs ip -> Rel renv cenv h -> Either PlanRefusal (PlannedRel ip h)
planRel inp (FacetUnion a b rest _) = planUnion inp a b rest []
planRel inp (OrderLimit (FacetUnion a b rest _) (ExactOrder ob Unlimited) _) =
  planUnion inp a b rest (ob.firstKey :: ob.laterKeys)
planRel inp (Join hd AtomsNil sel proj _ _) = oneRow inp hd sel proj AllRows
planRel inp (OrderLimit (Join hd AtomsNil sel proj _ _) (ExactOrder _ lim) _) = oneRow inp hd sel proj (rowLimitOf inp.catalogue lim)
planRel inp (GroupBy hd input g _) = planGrouped inp hd input g [] AllRows
planRel inp (OrderLimit (GroupBy hd input g _) (ExactOrder ob lim) _) = do
  order <- traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys)
  planGrouped inp hd input g order (rowLimitOf inp.catalogue lim)
planRel inp q = do
  (sh, _) <- prepareRegion inp 0 q
  case sh of
    OneRegion (MkPrepared (MkArmInput next p out sql) d) => do
      entry <- selectPlan p sql d
      Right (MkPlannedRel (replace {p = PlanEntry ip} out entry) next.planNumber)
    Split arms order rk d => case headingOfRel q of
      MkHeadingOf hd => map (\e => MkPlannedRel e (freeAfter sh)) (selectArms hd arms order rk d)
