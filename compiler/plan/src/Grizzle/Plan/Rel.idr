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
import Grizzle.Refusal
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

||| A let's body planned as its own statement: a region reading the let reads it as the statement fence it is laid as.
public export
record LetBody {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkLetBody
  {bodyHeading : Heading r}
  entry : PlanEntry {r} ip bodyHeading

||| What planRel reads besides the term: the program's declaration path; the demands and their planned seeks in the
||| installation's index plan `ip` (Analysis.Index.planIndexes of the program's demandsOfRel); the atoms' sizes
||| (Analysis.Bounds); the catalogue's spelling (Logical.Build's baseRender); the spelled name of each index (Ddl's);
||| and the first occurrence and plan name number free in the statement. Its terms are Spells, spelled under the
||| statement that prints them (Plan.Project), so a plan states no parameter.
|||
||| `lets` are the bodies of the lets the term reads, by position (Logical.Rel's LetIx: position 0 the innermost), each
||| planned as its own statement, which a region reading the let lays as a statement fence (letFences).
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
  lets : List (LetBody {r} ip)

||| A planned term: its entry and the next occurrence and plan name number free in the statement.
public export
record PlannedRel {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (h : (Heading r)) where
  constructor MkPlannedRel
  entry : PlanEntry {r} ip h
  nextFree : Bits32

||| What one atom of a region reads, for this slice: a table, by its stored relation's reference (a derived relation's
||| is a DerivedRef, never one: no table holds its rows), a rows parameter, a let's rows (by its position, read as the statement
||| fence its body is laid as), or a form this slice does not plan.
public export
data AtomRead : (0 r : Roster) -> Type where
  TableRead : RelRef {r} hd -> (AtomRead r)
  RowsRead : RowsSource -> (Heading r) -> (AtomRead r)
  ||| A set-returning builtin after `before` atoms of its region, its arguments over their rows.
  BuiltinRead : (before : Nat) -> Builtin {r} ctx f -> (AtomRead r)
  LetRead : (position : Nat) -> (Heading r) -> (AtomRead r)
  OtherRead : Unimplemented -> (AtomRead r)

export
atomRead : Atom {r} renv cenv h -> (AtomRead r)
atomRead (AtomRel ref) = TableRead ref
-- a derived relation has no table: a program reads its body unfolded into its own rule (Check.Unfold), so one read by
-- name here is refused, never printed as a table
atomRead (AtomDerived _) = OtherRead DerivedReadByName
atomRead (AtomRows p hd) = RowsRead p hd
atomRead (AtomLet hd ix) = LetRead (letPos ix) hd
atomRead (AtomValues _ _) = OtherRead ValuesListRead
atomRead (AtomCall fn _ _) = OtherRead (CallRead fn)

export
atomReads : Atoms {r} renv cenv out -> List (AtomRead r)
atomReads AtomsNil = []
atomReads (AtomsSnoc rest a) = atomReads rest ++ [atomRead a]
atomReads (AtomsBuiltin rest b hd) = atomReads rest ++ [BuiltinRead (atomsCount rest) b]

export
headingOfRead : (AtomRead r) -> Lookup (Heading r)
headingOfRead (TableRead (MkRelRef _ hd _ _)) = Found hd
headingOfRead (RowsRead _ hd) = Found hd
headingOfRead (BuiltinRead _ b) = Found (builtinHeading (fnOfBuiltin b))
headingOfRead (LetRead _ hd) = Found hd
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

||| A region term as a Spell: the occurrences it reads (exprMask, exactly), each with its columns' names in its
||| heading's order (`atoms`, the region's atoms ascending, each beside its columns), and its SQL once Plan.Project has
||| bound them in the region applying it.
termSpell : (CatalogRender r) -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Expr {r} ctx tp -> (Spell r)
termSpell cat n occOf atoms e =
  MkSpell (map (\ac => (occOf (fst ac), snd ac)) (filter (\ac => maskHas (exprMask e) (minus n (S (fst ac)))) atoms))
    (\st, cols => exprSql (renderBound (MkSqlRender cat st) n occOf cols) e)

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

||| A key of the region's wanted order: a column of one of its relations, or an output column by its label.
data DraftKey = DraftColumn DraftCol | DraftOutput SqlIdent

||| A planned access, the relations its probes read and the order it delivers by position.
record DraftAccess {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) (0 source : RelSource {r} fv) where
  constructor MkDraftAccess
  scan : ScanFor {r} ip source
  needs : List Nat
  visits : CardBound
  order : List (DraftCol, SortDir)

record DraftRel {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) where
  constructor MkDraftRel
  source : RelSource {r} fv
  heading : (Heading r)
  columns : List (OccId, SqlIdent)
  accesses : NonEmpty (DraftAccess {r} ip fv source)

record DraftEdge {0 r : Roster} where
  constructor MkDraftEdge
  kind : JoinType
  left : List1 Nat
  right : List1 Nat
  pred : (PredRef r)
  keys : List (DraftCol, DraftCol)
  ||| The predicate is exactly the equalities of `keys`.
  keysOnly : Bool

||| A region at its width: its relations, edges, local predicates and wanted order over its `w` relations.
record AtWidth {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) (w : Nat) where
  constructor MkAtWidth
  rels : Vect w (RegionRel {r} ip fv w)
  edges : List (Edge {r} w)
  locals : List (LocalPred {r} w)
  want : List (SortKey w)

||| Position `i` of a region of `w` relations.
finBelow : (w : Nat) -> Nat -> Lookup (Fin w)
finBelow Z _ = Missing
finBelow (S _) Z = Found FZ
finBelow (S k) (S i) = mapLookup FS (finBelow k i)

||| Every position of a draft region as its Fin, refused (an internal error) past the region's relations.
atWidth : (ds : List (DraftRel {r} ip fv)) -> List (DraftEdge {r}) -> List ((PredRef r), Nat) -> List (DraftKey, SortDir)
        -> Either PlanRefusal (AtWidth {r} ip fv (length ds))
atWidth {r} {fv} ds es ls ks =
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

    edge : DraftEdge {r} -> Either PlanRefusal (Edge {r} (length ds))
    side : List1 Nat -> Either PlanRefusal (Side (length ds))
    side (x ::: xs) = [| MkSide (at x) (set xs) |]

    equi : DraftEdge {r} -> Either PlanRefusal (EquiKeys (length ds))
    equi e = case (e.keysOnly, e.keys) of
      (True, k :: ks) => map HasEquiKeys (traverse (\kv => [| MkPair (col (fst kv)) (col (snd kv)) |]) (k ::: ks))
      _ => Right NoEquiKeys

    edge e = [| (\l, rg, ks => case e.kind of
                              JoinInner => InnerEdge l rg e.pred ks
                              JoinSemi => SemiEdge l rg e.pred ks
                              JoinAnti => AntiEdge l rg e.pred ks)
                (side e.left) (side e.right) (equi e) |]

    access : DraftAccess {r} ip fv source -> Either PlanRefusal (Access {r} ip (length ds) source)
    access a = [| (\ns, os => MkAccess a.scan ns a.visits os) (set a.needs) (traverseE key a.order) |]

    rel : DraftRel {r} ip fv -> Either PlanRefusal (RegionRel {r} ip fv (length ds))
    rel d = case d.accesses of
      MkNonEmpty a as => [| (\x, xs => MkRegionRel d.source d.heading d.columns (MkNonEmpty x xs)) (access a) (traverseE access as) |]

    -- A builtin's reference to each relation its arguments read, as an edge applying no predicate, so the enumeration
    -- joins it only below them (its FROM item reads their columns, laterally).
    lateral : (Nat, DraftRel {r} ip fv) -> Either PlanRefusal (List (Edge {r} (length ds)))
    lateral (i, d) = case d.source of
      BuiltinRows _ _ =>
        traverseE (\p => [| (\x, y => LateralEdge (MkSide x noRels) (MkSide y noRels)) (at p) (at i) |]) d.accesses.neHead.needs
      _ => Right []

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

    allEdges : Either PlanRefusal (List (Edge {r} (length ds)))
    allEdges = case (traverseE edge es, traverseE lateral (zip (natsBelow (length ds)) ds)) of
      (Right xs, Right ls) => let found = xs ++ concat ls in Right (found ++ crossEdges (components found))
      (Left why, _) => Left why
      (_, Left why) => Left why

||| A draft region of at least one relation at its width (`S w`): a region of none is no join problem (Plan.Node's
||| OneRow plans a rule of no atom; inside a union or beside an existence test one is not planned yet).
regionAtWidth : List (DraftRel {r} ip fv) -> List (DraftEdge {r}) -> List ((PredRef r), Nat) -> List (DraftKey, SortDir)
              -> Either PlanRefusal (w : Nat ** AtWidth {r} ip fv (S w))
regionAtWidth [] _ _ _ = Left (FormNotPlanned RuleReadingNoRelation)
regionAtWidth (d :: ds) es ls ks = map (\a => (length ds ** a)) (atWidth (d :: ds) es ls ks)

-- What restricts a seek's rows: a column it binds, or the program's declared scan of the relation; a seek binding no
-- column of an undeclared relation is no access (Analysis.Index refused every region needing one: an atom such a seek
-- would read is reached by a probe binding a column).
restrictionsOf : (cs : CheckedSchema) -> DeclaredScans -> (d : SeekDemand cs) -> List (Restricted d)
restrictionsOf cs scans d with (isNil d.eqCols) proof binds
  _ | False = [BindsColumn binds]
  _ | True = case scanDecision scans (declName (envOf cs) d.demandRel) of
    Declared declared => [DeclaredWhole declared]
    Undeclared => []

||| The accesses of a table atom (atom `atom` of region `region`, relation `i` of the planned region, relation `rel`,
||| occurrence `occ`): one per probe Analysis.Index made of the atom (Analysis.Index.probesOf), each read
||| as its probe states it: its seek columns, the atom whose row binds them (`needs`; a seek bound by its region alone
||| needs `outer`: none in the planned region, the outer relations an existence test reads in a test's), and its
||| residual (columns the region binds that the seek leaves to a filter); its shape from its serving, its residual and
||| the atom's own non-equality conjuncts (`filteredBeyond cs`: whether one is not an order comparison of a column of
||| `cs`) and its range: a seek whose index runs on from its equality prefix by its demand's ranged column, or by a
||| page's anchor (`anchor`, its columns on this atom), is a RangeSeek (the comparison its index condition), any other
||| range a filter; the rows
||| one seek visits by its bound columns (`visitsOf`). Nothing here
||| derives a seek again.
export
tableAccesses :
  PlanInputs {r} ip -> (region : Nat) -> (atom : Nat) -> (visitsOf : List Bits32 -> CardBound) -> (outer : List Nat) -> Nat
  -> (rel : QualName) -> (occ : OccId) -> (filteredBeyond : List Bits32 -> Bool) -> (anchor : List Bits32) -> (dir : SortDir)
  -> Either PlanRefusal (List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl)))
tableAccesses {r} {fv} inp region atom visitsOf outerRels i rel occ filteredBeyond anchor dir =
  map concat (traverseE accessFor (probesOf inp.demands inp.seeks region (toB32 atom)))
  where
    -- A seek's index is named by its position in the plan, and is the scanned table's own; its columns are named by
    -- the catalogue (each a column of the index's relation).
    accessFor : (d : SeekDemand _ ** (ReadProbe, PlannedSeek ip d)) -> Either PlanRefusal (List (DraftAccess {r} ip fv (TableRel {fv} occ rel tbl)))
    accessFor (d ** (p, sk)) = case inp.checked of
     Val cs => case decEq (declName (envOf cs) (seekIndex sk).indexRel) rel of
      No _ => Left (TermBroken (MkIce InPlanRel (Missed (LookupMember MProbe (SubjectRelation rel)))))
      Yes onRel =>
        let colRef : Column cs (seekIndex sk).indexRel -> DraftCol
            colRef c = MkDraftCol i occ (catAttribute inp.catalogue (Authored (columnName cs c)))
            -- the direction a column of the scanned index arrives in: the scan's, flipped where the index stores it
            -- descending
            columnDir : Column cs (seekIndex sk).indexRel -> SortDir
            columnDir c = case (dir, elem c (descendingOf (seekIndex sk))) of
              (SortAsc, False) => SortAsc
              (SortAsc, True) => SortDesc
              (SortDesc, False) => SortDesc
              (SortDesc, True) => SortAsc
            s = sk
            ident = inp.indexIdent (seekIndex s) (seekMember s)
            needs = case p.outer of
                      BoundAlone => outerRels
                      BoundByAtom b => [toNat b]
            -- the anchor's columns next after the equality prefix: the seek starts at the anchor (an index condition)
            tail = map columnAt (drop (eqPrefix s) (neToList (seekIndex s).indexCols))
            fromAnchor = andB (not (isNil anchor)) (isPrefixOf anchor tail)
            -- the demand's ranged column next after the equality prefix: the seek ranges over it (an index condition)
            ranged = case d.range of
                       RangeOn c => if take 1 tail == the (List Bits32) [columnAt c] then the (List Bits32) [columnAt c] else []
                       NoRange => []
            plain = andB (not (filteredBeyond ranged)) (isNil p.residual)
            shape = case serving s of
                      KeyPrefix => KeySeek
                      ExactPrefix => if orB fromAnchor (not (isNil ranged)) then (if plain then RangeSeek else FilteredSeek)
                                     else if isNil d.eqCols then (if isNil anchor then IndexWalk else FilteredSeek)
                                     else (if andB plain (isNil anchor) then PrefixSeek else FilteredSeek)
         in Right (map (\rs => MkDraftAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl rs) onRel ident dir shape))
                                 needs (visitsOf (map columnAt d.eqCols))
                                 (map (\c => (colRef c, columnDir c)) (drop (eqPrefix s) (neToList (seekIndex s).indexCols))))
                     (restrictionsOf cs inp.scans d))

||| A column a statement names that the catalogue may not hold (a relation parameter's, an output's): spelled by
||| Grizzle.Name's one rule for a column, the rule the catalogue spells its own attributes by (Logical.Build.baseRender),
||| never looked up in the catalogue. The checker admitted every such name; one it did not is the pipeline's error.
columnIdent : AttrName -> SqlIdent
columnIdent u = spell (attrColumn u)

||| The names a read's columns are spelled by, in its heading's order, as relOf names its relation's columns: a table's
||| catalogue attributes, a rows parameter's, a builtin's and a let's heading's own.
namesOf : (CatalogRender r) -> (AtomRead r) -> List SqlIdent
namesOf cat (TableRead (MkRelRef _ h _ _)) = map (\a => catAttribute cat a.attributeName) h.attributes
namesOf _ (RowsRead _ h) = map (\a => columnIdent a.attributeName) h.attributes
namesOf {r} _ (BuiltinRead _ b) = map (\a => columnIdent a.attributeName) (builtinHeading {r} (fnOfBuiltin b)).attributes
namesOf _ (LetRead _ h) = map (\a => columnIdent a.attributeName) h.attributes
namesOf _ (OtherRead _) = []

||| A builtin's call as its FROM item reads it, each argument a term of the region spelled over the `k` atoms before
||| it (`earlier`, each beside its columns' names).
callOf : (CatalogRender r) -> (k : Nat) -> (Nat -> OccId) -> (earlier : List (Nat, List SqlIdent)) -> Builtin {r} ctx f -> (BuiltinCall r)
callOf cat k occOf earlier (BRest t s) = CallRest (termSpell cat k occOf earlier t) (termSpell cat k occOf earlier s)
callOf cat k occOf earlier (BSplit t sep) = CallSplit (termSpell cat k occOf earlier t) sep
callOf cat k occOf earlier (BSplitLast t sep) = CallSplitLast (termSpell cat k occOf earlier t) sep
callOf cat k occOf earlier (BTokens t) = CallTokens (termSpell cat k occOf earlier t)
callOf cat k occOf earlier (BSeries l h) = CallSeries (termSpell cat k occOf earlier l) (termSpell cat k occOf earlier h)

||| The select list of a region: each output attribute labelled by its name (columnIdent), its term a (Spell r).
selectList : (CatalogRender r) -> Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> (Heading r) -> Proj {r} out fs
          -> Either PlanRefusal (List (SqlIdent, (Spell r)))
selectList {r} cat n occOf columnsOf hd p = go hd.attributes p
  where
    go : List (Attribute r) -> Proj {r} out gs -> Either PlanRefusal (List (SqlIdent, (Spell r)))
    go (a :: as) (ProjCons e rest) = map ((columnIdent a.attributeName, termSpell cat n occOf columnsOf e) ::) (go as rest)
    go _ _ = Right []

||| A relation parameter's columns as its `unnest` names them.
paramColumns : (Heading r) -> Either PlanRefusal (List SqlIdent)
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
record RowsTest {0 r : Roster} (out : List (Heading r)) where
  constructor MkRowsTest
  kind : TestKind
  side : TestSide
  inner : (Heading r)
  conj : List (Expr {r} (inner :: out) TyBool)
  visits : CardBound
  region : Nat

||| What a region's existence tests add to it: the inner relations a correlated test joins (after the region's own),
||| one predicate each (after the region's conjuncts), its semijoin or antijoin edge, the constant predicates of
||| the tests over a relation parameter that read no relation of the region (an uncorrelated EXISTS, which PostgreSQL
||| runs once), and the constant probes of the tests over a relation that read none (ConstProbe).
record TestsAdded {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) (0 fv : Nat) where
  constructor MkTestsAdded
  rels : List (DraftRel {r} ip fv)
  edges : List (DraftEdge {r})
  constants : List (ConstPred r)
  probes : List (ConstProbe {r} ip)

||| The region's existence tests added: test j at occurrence `occOf (n + j)` and predicate ordinal `predBase + j`; a
||| correlated one a relation of the region (at `relBase` onward) under its semijoin or antijoin edge, the outer
||| relations it reads its left side and its column equalities its keys (a relation's inner side read by its planned
||| seeks in its region (RowsTest.region), each seek under the outer relations it reads); one over a
||| relation parameter that reads none of the region's relations an EXISTS (or NOT EXISTS) over its own rows under its
||| own conjuncts, a constant predicate PostgreSQL runs once.
addTests : PlanInputs {r} ip -> (n : Nat) -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> List (DraftRel {r} ip fv) -> (predBase : Nat)
          -> (relBase : Nat) -> List (RowsTest {r} out) -> Either PlanRefusal (TestsAdded {r} ip fv)
addTests {r} {fv} inp n occOf columnsOf rels predBase relBase tests = go 0 relBase tests
  where
    go : Nat -> Nat -> List (RowsTest {r} out) -> Either PlanRefusal (TestsAdded {r} ip fv)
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
                filteredBeyond = \cs => any (\c => andB (not (isEqualityConjunct c)) (not (orderComparisonOn 0 cs c))) t.conj
                spell = MkSpell [] (\st, _ =>
                          let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                             else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                          mapOutcome conj (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue st) (S n) occ' own)) t.conj)) in
            case tableAccesses {fv = 0} {tbl = catTable inp.catalogue rel} inp t.region 0 (const t.visits) [] ri rel occ filteredBeyond [] SortAsc of
              Left why => Left why
              Right [] => Left (SeekNotPlanned (n + j))
              Right (MkDraftAccess (IndexScan seek) _ _ _ :: _) =>
                let probe = MkConstProbe (probedBy t.kind) occ rel (catTable inp.catalogue rel) seek (MkPredRef k spell) in
                map (\rest => { probes $= (probe ::) } rest) (go (S j) ri ts)
          (o :: os) =>
            let cols = map (\a => catAttribute inp.catalogue a.attributeName) t.inner.attributes
                columns' = columnsOf ++ [(n, cols)]
                filteredBeyond = \cs => any (\c => andB (not (isEqualityConjunct c)) (not (orderComparisonOn 0 cs c))) t.conj in
            case tableAccesses inp t.region 0 (const t.visits) outer ri rel occ filteredBeyond [] SortAsc of
              Left why => Left why
              Right [] => Left (SeekNotPlanned (n + j))
              Right (a :: as) =>
                let rr = MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) t.inner (map (\c => (occ, c)) cols)
                           (MkNonEmpty a as)
                    keys = concatMap (keyOf ri occ cols) t.conj
                    keysOnly = length keys == length t.conj
                    edge = MkDraftEdge (edgeKind t) (o ::: os) (ri ::: []) (MkPredRef k (termSpell inp.catalogue (S n) occ' columns' whole)) keys keysOnly in
                map (\rest => MkTestsAdded (rr :: rest.rels) (edge :: rest.edges) rest.constants rest.probes) (go (S j) (S ri) ts)
        TestRows param =>
          case paramColumns t.inner of
             Left why => Left why
             Right cols => let columns' = columnsOf ++ [(n, cols)] in case (outer, t.conj) of
               ([], _) =>
                 -- its conjuncts read its own row (atom n, here as occurrence occ) and the statement's parameters alone
                 let test = MkConstTest k (probedBy t.kind) occ (\st =>
                               let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                                  else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                               andThen (st.stmtParam (rowsKey param) (ParamRows t.inner)) (\arrays =>
                                 andThen (paramRowsItem inp.catalogue param t.inner arrays (aliasIdent occ) cols) (\item =>
                                 mapOutcome (\ws => existsBody item (map Holds ws))
                                   (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue st) (S n) occ' own)) t.conj)))) in
                 map (\rest => { constants := Testing test :: rest.constants } rest) (go (S j) ri ts)
               (o :: os, _) =>
                 let rel = MkDraftRel (ParamArrays occ (MkRowsSpell param (\st, al, cs => andThen (st.stmtParam (rowsKey param) (ParamRows t.inner)) (\arrays => paramRowsItem inp.catalogue param t.inner arrays al cs)))) t.inner (map (\c => (occ, c)) cols)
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
        -- A semijoin whose inner side holds at most one row per outer row (its key bound by the outer row and the
        -- parameters) is an inner join: PostgreSQL's reduce_unique_semijoins makes it one (innerrel_is_unique), so
        -- its plan is an inner join's and no SEMIJOIN item names it.
        edgeKind : RowsTest {r} out -> JoinType
        edgeKind u = case (u.kind, compareBound u.visits (atMost 1)) of
          (MustExist, GT) => JoinSemi
          (MustExist, _) => JoinInner
          (MustNotExist, _) => JoinAnti
        probedBy : TestKind -> Probed
        probedBy MustExist = ProbeHolds
        probedBy MustNotExist = ProbeAbsent
        colRefOf : Nat -> Nat -> Lookup DraftCol
        colRefOf atom col = case indexList atom rels of
          Found rr => mapLookup (\(o, ident) => MkDraftCol atom o ident) (indexList col rr.columns)
          Missing => Missing
        -- An equality of an inner column (row 0) and an outer atom's column: its (outer, inner) key pair.
        keyOf : Nat -> OccId -> List SqlIdent -> Expr {r} (inner :: out) TyBool -> List (DraftCol, DraftCol)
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
finishRegion : {w, fv : Nat} -> (region : JoinRegion {r} ip fv (S w)) -> (RegionSql r) -> PlanName -> (0 d : RowsDistinct {r} q region.rowsKind)
            -> Tele (Fence {r} ip) fv -> Either PlanRefusal (Prepared {r} ip region.output)
finishRegion region sqlParts next d laid =
  case partitionFences next region laid of
    FenceRefused why => Left (FenceUnbuilt why)
    Fenced p kind out =>
      Right (MkPrepared (MkArmInput (MkPlanName (next.planNumber + toB32 p.fenceCount)) p out sqlParts
                                    (replace {p = RowsDistinct {r} q} (sym kind) d)))

||| The fences a region's let atoms read, laid before the region: each let atom's body (PlanInputs.lets) a statement
||| fence, fence j the j-th let atom's, named `next` + j (the plan names after the region's occurrences, before the
||| fences partitioning lays), materialized, exposing the let's heading under that atom's occurrence; `readBy` the
||| fence each let atom reads. A let no body is given for is a form not planned.
record LetFences {0 r : Roster} {0 s : CheckedSchema} (0 ip : IndexPlan s) where
  constructor MkLetFences
  {count : Nat}
  fences : Tele (Fence {r} ip) count
  readBy : List (Nat, Fin count)

letFences : PlanInputs {r} ip -> (next : PlanName) -> (Nat -> OccId) -> List (Nat, AtomRead r) -> Either PlanRefusal (LetFences {r} ip)
letFences {r} inp next occOf = go (MkLetFences Lin [])
  where
    go : LetFences {r} ip -> List (Nat, AtomRead r) -> Either PlanRefusal (LetFences {r} ip)
    go acc [] = Right acc
    go (MkLetFences {count} fs by) ((i, LetRead pos h) :: rest) = case indexList pos inp.lets of
      Found body =>
        let fence = MkFence MaterializedCte (MkPlanName (next.planNumber + toB32 count)) (StatementBody body.entry)
                      (map (\a => (occOf i, columnIdent a.attributeName)) h.attributes)
         in go (MkLetFences (fs :< fence) ((i, last) :: map (map weaken) by)) rest
      Missing => Left (FormNotPlanned LetBindingRows)
    go acc (_ :: rest) = go acc rest

||| Plan one match region: its atoms (tables and relation parameters), its conjuncts as local predicates, join edges
||| (an equality of two atoms' columns a hashable, mergeable key) and constant predicates, its accesses from the planned
||| seeks, its row bounds from Analysis.Bounds, then fences and selection.
planRegionOf :
  {0 s : CheckedSchema} -> {0 ip : IndexPlan s} -> {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  PlanInputs {r} ip -> Nat -> Facts q at -> (hd : (Heading r)) -> Atoms renv cenv out -> List (Expr out TyBool) -> Proj out (attributes hd) ->
  SetOrBag -> Want WantedKey -> (RowLimit r) -> List (RowsTest out) -> Either PlanRefusal (Prepared ip hd)
planRegionOf {r} inp base facts hd atoms sel proj sob want limit tests =
  let reads = atomReads atoms
      n = length reads
   in     let occOf = \i => MkOccId (inp.firstFree + toB32 i)
              next = MkPlanName (inp.firstFree + toB32 (n + length tests))
              conjs = concatMap conjuncts sel
              classified = zip (natsBelow (length conjs)) conjs
              locals = concatMap (localOf n) classified
              crossing = concatMap (\(_, c) => case atomsReadBy n (exprMask c) of { (_ :: _ :: _) => [(c, atomsReadBy n (exprMask c))]; _ => [] }) classified
           in case letFences inp next occOf (zip (natsBelow n) reads) of
             Left why => Left why
             Right lf => case traverseE (relOf facts lf n reads locals crossing occOf) (zip (natsBelow n) reads) of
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
                            let sqlParts = MkRegionSql select
                                allRels = rels ++ added.rels
                                allEdges = edges ++ added.edges
                                allConstants = constants ++ added.constants
                             in case map (predLocals ++) (anchorLocal (length conjs + length tests) occOf columnsOf) >>= (\ls => regionAtWidth allRels allEdges ls want) of
                              Left why => Left why
                              Right (_ ** pl) => case sob of
                                  BagHead =>
                                        finishRegion {q} (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit BagRows)
                                      sqlParts next RowsMayRepeat lf.fences
                                  SetHead =>
                                    -- the region's own head (the closure's) when no test reads it through a binding
                                    case (if isNil tests then Found (headTerms facts) else headOf n proj) of
                                     Missing =>
                                        finishRegion {q} (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit DedupedRows)
                                          sqlParts next RowsDeduped lf.fences
                                     Found terms => case uniqueOutput facts terms of
                                      NotUnique _ =>
                                        finishRegion {q} (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit DedupedRows)
                                          sqlParts next RowsDeduped lf.fences
                                      IsUnique u =>
                                        finishRegion {q} (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants added.probes pl.want limit SetRows)
                                          sqlParts next (RowsAreDistinct (MkDistinctProof _ _ _ u)) lf.fences
  where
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

    rowsIn : {w : Nat} -> RelSet w -> RelSet w -> CardBound
    rowsIn s p = boundOf inp.sizes facts (filterMapLookup (atomAt facts) (map finToNat (members s)))
                   (classesOf (classesOfAtoms facts (map finToNat (members p))))

    -- A conjunct over one atom: its ordinal, the conjunct and the atom.
    localOf : Nat -> (Nat, Expr {r} out TyBool) -> List (Nat, Expr {r} out TyBool, Nat)
    localOf n (k, c) = case atomsReadBy n (exprMask c) of
      [i] => [(k, c, i)]
      _ => []

    constantsOf : Nat -> (Expr {r} out TyBool -> (Spell r)) -> List (Nat, Expr {r} out TyBool) -> List (ConstPred r)
    constantsOf n sp kcs = map (\kc => Holding (MkPredRef (fst kc) (sp (snd kc)))) (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

    colRefAt : List (DraftRel {r} ip fv) -> Nat -> Nat -> Lookup DraftCol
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
    anchorLocal : Nat -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> Either PlanRefusal (List ((PredRef r), Nat))
    anchorLocal ord occOf columnsOf = case anchor of
      Left why => Left why
      Right NoAnchor => Right []
      Right (AnchorOn a cs dir) => case (indexList a (atomReads atoms), mapLookup snd (indexList a columnsOf)) of
        (Found (TableRead (MkRelRef rel h _ _)), Found names) =>
          let occ = occOf a
              op = case dir of
                     Asc => OpGt
                     Desc => OpLt
              parts = zip (natsBelow (length (forget cs))) (forget cs)
              partOf : {0 ar : Nat} -> (StatementSpelling r) ar -> (Nat, Bits32) -> Outcome (SqlExpr ar NotNull)
              partOf st (j, c) = case indexList (toNat c) h.attributes of
                Found at => st.stmtParam PageKey (ParamPage (AnchorPart j at.attributeTy))
                Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn (SubjectRelation rel)))
              spell = MkSpell [(occ, names)] (\st, cols =>
                        andThen (gatherAll (\c => cols occ (toNat c)) (forget cs)) (\lhs =>
                        andThen (gatherAll (partOf st) parts) (\rhs =>
                        case (lhs, rhs) of
                          ([l], [rg]) => Done (EBinOp op l rg)
                          (l :: ls, rg :: rs) => Done (EBinOp op (ERow (l ::: ls)) (ERow (rg ::: rs)))
                          _ => Internal (MkIce InPlanRel (WasEmpty (EmptyOf MColumn) (SubjectRelation rel))))))
           in Right [(MkPredRef ord spell, a)]
        _ => Left (TermBroken (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)))

    -- The region's wanted order (Analysis.Closure's): each column key its atom's column, each computed key its output
    -- column's label (sorted by, never delivered by a scan); an order key no plan orders by is not planned.
    wantOf : List (DraftRel {r} ip fv) -> Either PlanRefusal (List (DraftKey, SortDir))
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
         in [MkDraftEdge JoinInner left right (MkPredRef k (sp c)) keyPairs keyed]
      _ => []

    relOf : Facts {r} q at -> (lf : LetFences {r} ip) -> Nat -> List (AtomRead r) -> List (Nat, Expr {r} out TyBool, Nat) -> List (Expr {r} out TyBool, List Nat) -> (Nat -> OccId) ->
            (Nat, (AtomRead r)) -> Either PlanRefusal (DraftRel {r} ip lf.count)
    relOf f _ n reads locals crossing occOf (i, TableRead (MkRelRef rel h _ _)) =
      let occ = occOf i in
      case lookupMap rel inp.imports of
        Found t =>
          let visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
              keyed = (case atomAt f i of
                        Found ai => all (\c => elem c (fixedColumns f [] ai)) t.key
                        Missing => False)
              draft : ImportRead rel -> Either PlanRefusal (DraftRel {r} ip fv)
              draft rd = Right (MkDraftRel (ImportView occ rel t.view rd) h (map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes)
                         (MkNonEmpty (MkDraftAccess ViewScan [] visits []) [])) in
          -- a read binding the import's key seeks the publisher's key index; any other scans the relation whole, written
          -- only under the program's declared scan of it (Analysis.Index refused every undeclared one already)
          if keyed then draft (KeyedImport t.keyIndex) else case scanDecision inp.scans rel of
            Declared declared => draft (WholeImport declared)
            Undeclared => Left (SeekNotPlanned i)
        Missing =>
          -- a non-equality conjunct of this atom alone, or of it and another atom (a join predicate filtering its rows
          -- after the read), that is no comparison of a column the seek ranges over
          let beyond = \cs, c => andB (not (isEqualityConjunct c)) (not (orderComparisonOn (minus n (S i)) cs c))
              filteredBeyond = \cs => orB (any (\l => andB (snd (snd l) == i) (beyond cs (fst (snd l)))) locals)
                                          (any (\(c, as) => andB (elem i as) (beyond cs c)) crossing)
              cols = map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes
           in case (case atomAt f i of
                      Found ai => tableAccesses inp base i (seekVisits inp.sizes f ai) [] i rel occ filteredBeyond (anchorCols i) (atomDir i)
                      Missing => Right []) of
                Left why => Left why
                Right [] => Left (SeekNotPlanned i)
                Right (a :: as) => Right (MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f _ n reads locals crossing occOf (i, RowsRead p h) =
      let occ = occOf i
          visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
       in map (\names => MkDraftRel (ParamArrays occ (MkRowsSpell p (\st, al, cs => andThen (st.stmtParam (rowsKey p) (ParamRows h)) (\arrays => paramRowsItem inp.catalogue p h arrays al cs)))) h (map (\c => (occ, c)) names)
                             (MkNonEmpty (MkDraftAccess ValuesScan [] visits []) []))
              (paramColumns h)
    -- a builtin: its call over the atoms before it (its arguments spelled over their rows, row j atom k - 1 - j), one
    -- function scan under each row of the atoms its arguments read (`needs`), at most one row a probe for rest and
    -- splitLast, as many as its arguments decide for split, tokens and series
    relOf _ _ n reads _ _ occOf (i, BuiltinRead k b) =
      let occ = occOf i
          h = builtinHeading (fnOfBuiltin b)
          earlier = zip (natsBelow k) (map (namesOf inp.catalogue) (take k reads))
          visits = case builtinRows b of
                     AtMostOneRow => atMost 1
                     RowsOfItsArguments => MkCardBound 1 [] exponentOne
       in Right (MkDraftRel (BuiltinRows occ (callOf inp.catalogue k occOf earlier b)) h (map (\a => (occ, columnIdent a.attributeName)) h.attributes)
                   (MkNonEmpty (MkDraftAccess FunctionScan (atomsReadBy k (builtinMask b)) visits []) []))
    -- a let's rows: the statement fence its body is laid as (letFences), read whole as its CTE, its columns the ones
    -- the fence exposes under this atom's occurrence
    relOf f lf _ _ _ _ _ (i, LetRead _ h) = case fenceOf i lf.readBy of
      Found k =>
        let t = teleAt lf.fences k
            visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
         in Right (MkDraftRel (FencedRel (sigOf t.item) k) h t.item.exposes (MkNonEmpty (MkDraftAccess FencedScan [] visits []) []))
      Missing => Left (FormNotPlanned LetBindingRows)
      where
        fenceOf : Nat -> List (Nat, Fin c) -> Lookup (Fin c)
        fenceOf _ [] = Missing
        fenceOf a ((b, k) :: rest) = if a == b then Found k else fenceOf a rest
    relOf _ _ _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)


-- A binding region and the existence tests over its rows, as Check lowers a rule with semijoin and antijoin
-- conjuncts: `let b = (B ⋉ T1 ▷ T2 ..) in σ π (b)`, B one match region, each test's inner side one relation or relation
-- parameter, or a union of arms (a disjunction of such tests and predicates of the binding's row).
record Base {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : (Heading r)) where
  constructor MkBase
  0 out : List (Heading r)
  atoms : Atoms {r} renv cenv out
  sel : List (Expr {r} out TyBool)
  proj : Proj {r} out (attributes b)

||| One existence test over the binding's row: its kind, its inner side, its conjuncts and its inner side's region,
||| counted from the binding region (region 0) in Analysis.Closure.decompose's walk.
record RawTest {0 r : Roster} (cenv : List (Heading r)) (b : (Heading r)) where
  constructor MkRawTest
  kind : TestKind
  side : TestSide
  inner : (Heading r)
  conj : List (Expr {r} (inner :: b :: cenv) TyBool)
  region : Nat

negated : RawTest {r} cenv b -> RawTest {r} cenv b
negated t = { kind $= negateTest } t

-- An existence test's inner side: one relation parameter's rows or one relation's.
innerTest : TestKind -> Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (RawTest {r} cenv b)
innerTest k reg (Join _ (AtomsSnoc AtomsNil (AtomRows p h)) conj _ _ _) = Right (MkRawTest k (TestRows p) h conj reg)
innerTest k reg (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef rel h _ _))) conj _ _ _) = Right (MkRawTest k (TestTable rel) h conj reg)
innerTest _ _ _ = Left (FormNotPlanned ExistenceOverOtherTerm)

||| One fact an arm states of the binding's row: a predicate of it, or a test over it.
data Lit : {0 r : Roster} -> List (Heading r) -> (Heading r) -> Type where
  LitHolds : Expr {r} (b :: cenv) TyBool -> Lit {r} cenv b
  LitTest : RawTest {r} cenv b -> Lit {r} cenv b

negLit : Lit {r} cenv b -> Lit {r} cenv b
negLit (LitHolds p) = LitHolds (exprNot p)
negLit (LitTest t) = LitTest (negated t)

isHolds : Lit {r} cenv b -> Bool
isHolds (LitHolds _) = True
isHolds (LitTest _) = False

mutual
  ||| A union arm read as the conjunction it states of the binding's row when it holds a row: a region of no relation,
  ||| its selection's conjuncts, under semijoins and antijoins of inner sides that read only the binding's row (each its
  ||| test, its inner side's region after those of the arm before it); Missing for any other arm.
  chainLits : Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (Lookup (List (Lit {r} cenv b)))
  chainLits _ (Join _ AtomsNil sel _ _ _) = Right (Found (map LitHolds sel))
  chainLits reg (DJoin DSemi l inner SemiOut _) = chainBelow MustExist reg l inner
  chainLits reg (DJoin DAnti l inner AntiOut _) = chainBelow MustNotExist reg l inner
  chainLits _ _ = Right Missing

  chainBelow : TestKind -> Nat -> Rel {r} renv (b :: cenv) l -> Rel {r} renv (l :: b :: cenv) rg -> Either PlanRefusal (Lookup (List (Lit {r} cenv b)))
  chainBelow k reg l inner = case chainLits reg l of
    Right (Found lits) => case strengthenRel (Thinned (Drop ThinId)) inner of
      -- the chain's one row has no column, so its inner side reads only the binding's row
      StrongRel inner' => map (\t => Found (lits ++ [LitTest t])) (innerTest k (reg + regionCount l) inner')
      RelReadsDropped => Right Missing
    other => other

||| A union arm's conjunction: a chain's (Missing: the arm itself as one inner side, the test that it holds a row).
armConj : Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (List1 (Lit {r} cenv b))
armConj reg rg = case chainLits reg rg of
  Left why => Left why
  Right (Found (x :: xs)) => Right (x ::: xs)
  Right (Found []) => Right (LitHolds (conjoin []) ::: [])
  Right Missing => map (\t => LitTest t ::: []) (innerTest MustExist reg rg)

-- Each arm's conjunction, each arm's regions after the arms before it.
armConjs : Nat -> List (Rel {r} renv (b :: cenv) rg) -> Either PlanRefusal (List (List1 (Lit {r} cenv b)))
armConjs _ [] = Right []
armConjs reg (a :: as) = [| armConj reg a :: armConjs (reg + regionCount a) as |]

||| One step of the binding's chain: a test every kept row passes, a predicate of the binding's row, or a disjunction
||| of conjunctions (a semijoin over a union whose arms do not all reduce to predicates): the rows one of them holds of.
data Step : {0 r : Roster} -> List (Heading r) -> (Heading r) -> Type where
  Passes : RawTest {r} cenv b -> Step {r} cenv b
  Holds : Expr {r} (b :: cenv) TyBool -> Step {r} cenv b
  OneOf : List1 (List1 (Lit {r} cenv b)) -> Step {r} cenv b

litStep : Lit {r} cenv b -> Step {r} cenv b
litStep (LitHolds p) = Holds p
litStep (LitTest t) = Passes t

-- A conjunction of predicates alone, as one predicate.
holdsOnly : List1 (Lit {r} cenv b) -> Lookup (Expr {r} (b :: cenv) TyBool)
holdsOnly {r} c = mapLookup conjoin (go (forget c))
  where
    go : List (Lit {r} cenv b) -> Lookup (List (Expr {r} (b :: cenv) TyBool))
    go [] = Found []
    go (LitHolds p :: ls) = mapLookup (p ::) (go ls)
    go (LitTest _ :: _) = Missing

||| A test over the arms `c :: cs` (one arm for a test over one inner side): a semijoin holds where one arm's conjunction
||| does (one arm, its facts each a step; the arms of predicates alone one predicate, their disjunction, first); an
||| antijoin where every arm's fails: each arm's negation a step, the negation of a conjunction of several facts a
||| disjunction of their negations.
armSteps : TestKind -> List1 (List1 (Lit {r} cenv b)) -> List (Step {r} cenv b)
armSteps MustExist (c ::: []) = map litStep (forget c)
armSteps MustExist (c ::: cs) =
  let all = c :: cs
      preds = filterMapLookup holdsOnly all
      rest = filter (\a => not (isFound (holdsOnly a))) all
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

-- A test's steps: over a union, its arms'; over any other inner side, that side's.
stepsOf : TestKind -> Nat -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (List (Step {r} cenv b))
stepsOf k reg (FacetUnion a c rest _) = case armConjs reg (a :: c :: rest) of
  Left why => Left why
  Right [] => Left (TermBroken (MkIce InPlanRel (WasEmpty (EmptyOf MRegion) WholeInstallation)))
  Right (x :: xs) => Right (armSteps k (x ::: xs))
stepsOf k reg rg = map (\c => armSteps k (c ::: [])) (armConj reg rg)

mutual
  -- The binding region under its chain of existence tests, innermost (first applied) first, and the regions it holds.
  tested : Rel {r} renv cenv b -> Either PlanRefusal (Base {r} renv cenv b, List (Step {r} cenv b), Nat)
  tested (Join b atoms sel proj BagHead _) = Right (MkBase _ atoms sel proj, [], 1)
  tested (Join _ _ _ _ SetHead _) = Left (FormNotPlanned ExistenceOverSetHead)
  tested (DJoin DSemi l rg SemiOut _) = testedUnder MustExist l rg
  tested (DJoin DAnti l rg AntiOut _) = testedUnder MustNotExist l rg
  tested _ = Left (FormNotPlanned ExistenceBeyondOneRegion)

  testedUnder : TestKind -> Rel {r} renv cenv b -> Rel {r} renv (b :: cenv) rg -> Either PlanRefusal (Base {r} renv cenv b, List (Step {r} cenv b), Nat)
  testedUnder k l rg = case tested l of
    Left why => Left why
    Right (base, steps, used) => map (\more => (base, steps ++ more, used + regionCount rg)) (stepsOf k used rg)

||| The predicates and tests one arm's region applies.
record ArmSteps {0 r : Roster} (cenv : List (Heading r)) (b : (Heading r)) where
  constructor MkArmSteps
  preds : List (Expr {r} (b :: cenv) TyBool)
  tests : List (RawTest {r} cenv b)

joinArms : ArmSteps {r} cenv b -> ArmSteps {r} cenv b -> ArmSteps {r} cenv b
joinArms a d = MkArmSteps (a.preds ++ d.preds) (a.tests ++ d.tests)

conjSteps : List (Lit {r} cenv b) -> ArmSteps {r} cenv b
conjSteps = foldl (\a, l => joinArms a (case l of
                                          LitHolds p => MkArmSteps [p] []
                                          LitTest t => MkArmSteps [] [t])) (MkArmSteps [] [])

bind1 : List1 a -> (a -> List1 c) -> List1 c
bind1 (x ::: xs) f = case f x of
  y ::: ys => y ::: (ys ++ concatMap (\z => forget (f z)) xs)

append1 : List1 a -> List1 a -> List1 a
append1 (x ::: xs) (y ::: ys) = x ::: (xs ++ y :: ys)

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
disjointArms {r} (c ::: cs) = go (MkArmSteps [] [] ::: []) c cs
  where
    go : List1 (ArmSteps {r} cenv b) -> List1 (Lit {r} cenv b) -> List (List1 (Lit {r} cenv b)) -> List1 (ArmSteps {r} cenv b)
    go nots x [] = map (\n => joinArms n (conjSteps (forget x))) nots
    go nots x (y :: ys) = append1 (map (\n => joinArms n (conjSteps (forget x))) nots)
                                  (go (bind1 nots (\n => map (joinArms n) (negConj x))) y ys)

||| A binding's arms: every step but a disjunction adds to every arm; a disjunction splits each arm into its disjoint
||| arms, so one arm stands for a chain of no disjunction.
expand : List (Step {r} cenv b) -> List1 (ArmSteps {r} cenv b)
expand {r} = foldl step (MkArmSteps [] [] ::: [])
  where
    step : List1 (ArmSteps {r} cenv b) -> Step {r} cenv b -> List1 (ArmSteps {r} cenv b)
    step as (Passes t) = map (\a => joinArms a (MkArmSteps [] [t])) as
    step as (Holds p) = map (\a => joinArms a (MkArmSteps [p] [])) as
    step as (OneOf cs) = bind1 as (\a => map (joinArms a) (disjointArms cs))


-- Whether two tests read one inner side (one relation, or one relation parameter's rows).
sameSide : TestSide -> TestSide -> Bool
sameSide (TestTable a) (TestTable b) = a == b
sameSide (TestRows a) (TestRows b) = a == b
sameSide _ _ = False

||| Whether test `x`'s conjuncts are among test `y`'s, over one inner side: then every row of the inner side `y` finds
||| `x` finds too (EXISTS y implies EXISTS x; NOT EXISTS x implies NOT EXISTS y).
weakerThan : RawTest {r} cenv b -> RawTest {r} cenv b -> Bool
weakerThan x y = case (sameSide x.side y.side, decEq x.inner y.inner) of
  (True, Yes same) => all (\c => any (exprEq (rewrite sym same in c)) y.conj) x.conj
  _ => False

||| Whether test `k` implies test `t` (both of one kind): a semijoin its weaker one, an antijoin its stronger one.
implies : RawTest {r} cenv b -> RawTest {r} cenv b -> Bool
implies k t = case (k.kind, t.kind) of
  (MustExist, MustExist) => weakerThan t k
  (MustNotExist, MustNotExist) => weakerThan k t
  _ => False

||| One arm's tests, each one another implies dropped (of a semijoin and a weaker one, the weaker: PostgreSQL removes it
||| as a self-join on one key, which would leave its advice unmatched; of an antijoin and a stronger one, the stronger),
||| or that the arm holds no row: an antijoin weaker than one of its semijoins. Quadratic in the arm's tests, a handful.
data Pruned : {0 r : Roster} -> List (Heading r) -> (Heading r) -> Type where
  ArmTests : List (RawTest {r} cenv b) -> Pruned {r} cenv b
  ArmEmpty : Pruned {r} cenv b

pruneTests : List (RawTest {r} cenv b) -> Pruned {r} cenv b
pruneTests {r} ts =
  if any (\x => any (\y => contradicts x y) ts) ts then ArmEmpty else ArmTests (foldl add [] ts)
  where
    contradicts : RawTest {r} cenv b -> RawTest {r} cenv b -> Bool
    contradicts x y = case (x.kind, y.kind) of
      (MustNotExist, MustExist) => weakerThan x y
      _ => False
    add : List (RawTest {r} cenv b) -> RawTest {r} cenv b -> List (RawTest {r} cenv b)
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
splitOf lim SetHead ps = Split (map (.arm) ps) [] lim (if all (\q => isSet q.arm.problem.top.rowsKind) (forget ps) then ArmSet else RuleSet)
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
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} ->
  (PlanInputs {r} ip) -> Nat -> Facts {r} q at -> List CardBound -> Rel {r} renv cenv b -> (hd : (Heading r)) -> List (Expr {r} (b :: cenv) TyBool)
  -> Proj {r} (b :: cenv) (attributes hd) -> SetOrBag -> Want WantedKey -> (RowLimit r)
  -> Either PlanRefusal (Shape {r} ip hd)
planTested {r} inp base facts visits bound hd selB projB sob want limit = case tested bound of
  Left why => Left why
  Right (_, [], _) => Left (FormNotPlanned LetBindingPlanned)
  Right (MkBase _ atoms sel proj, steps, _) =>
    let s = throughHead atoms proj in
    case live (expand steps) of
      a ::: [] => map OneRegion (region atoms sel s inp a want limit)
      a ::: (a' :: as) => map (splitOf limit sob) (planArms atoms sel s inp (a ::: a' :: as))
  where
    -- The arms that can hold a row, each with its implied tests dropped (pruneTests); every arm empty is one arm
    -- planned as written, which holds none.
    live : List1 (ArmSteps {r} cenv b) -> List1 (ArmSteps {r} cenv b)
    live arms@(first ::: _) = case concatMap pruned (forget arms) of
        [] => first ::: []
        (x :: xs) => x ::: xs
      where
        pruned : ArmSteps {r} cenv b -> List (ArmSteps {r} cenv b)
        pruned a = case pruneTests a.tests of
          ArmTests ts => [{ tests := ts } a]
          ArmEmpty => []

  where
    -- A test as its region's edge: its conjuncts through the binding's head, its visits its inner region's.
    rowsTest : Subst {r} (b :: cenv) out -> RawTest {r} cenv b -> Either PlanRefusal (RowsTest {r} out)
    rowsTest s t = case indexList (pred t.region) visits of
      Found v => Right (MkRowsTest t.kind t.side t.inner (map (substExpr (SubstKeep s)) t.conj) v (base + t.region))
      Missing => Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))

    -- One arm's region: the binding's conjuncts, the body's and the arm's predicates, the arm's tests its edges.
    region : Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> Subst {r} (b :: cenv) out -> PlanInputs {r} ip -> ArmSteps {r} cenv b
          -> Want WantedKey -> (RowLimit r) -> Either PlanRefusal (Prepared {r} ip hd)
    region atoms sel s i a w l = case traverseE (rowsTest s) a.tests of
      Left why => Left why
      Right tests => planRegionOf i base facts hd atoms (sel ++ map (substExpr s) (selB ++ a.preds)) (substProj s projB) sob w l tests

    -- Each arm planned alone, its occurrences and plan name after the arm before it: unordered under a union of no
    -- limit (the union is sorted once); under a limited union, in the read's order and cut to its limit (an ordered
    -- seek reading at most the limit's rows), so the union merges the arms' orders and reads no arm whole.
    armWant : Want WantedKey
    armWant = case limit of
      AllRows => Wants []
      FirstRows _ => want

    planArms : Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> Subst {r} (b :: cenv) out -> PlanInputs {r} ip -> List1 (ArmSteps {r} cenv b)
            -> Either PlanRefusal (List1 (Prepared {r} ip hd))
    planArms atoms sel s i (a ::: as) = case region atoms sel s i a armWant limit of
      Left why => Left why
      Right p => map (p :::) (more ({ firstFree := p.arm.name.planNumber + 1 } i) as)
      where
        more : PlanInputs {r} ip -> List (ArmSteps {r} cenv b) -> Either PlanRefusal (List (Prepared {r} ip hd))
        more _ [] = Right []
        more j (x :: xs) = case region atoms sel s j x armWant limit of
          Left why => Left why
          Right q => map (q ::) (more ({ firstFree := q.arm.name.planNumber + 1 } j) xs)

unionOrder : (hd : (Heading r)) -> OrderKey {r} (hd :: cenv) -> Either PlanRefusal (SqlIdent, SortDir)
unionOrder hd (MkOrderKey e dir) = case plainCols e of
  [(Z, k)] => case indexList k hd.attributes of
    Found attr => Right (columnIdent attr.attributeName, case dir of { Asc => SortAsc; Desc => SortDesc })
    Missing => Left (FormNotPlanned UnionOrderKeyPastOutput)
  _ => Left (FormNotPlanned UnionOrderKeyNotOutput)

-- An ordered (and limited) term: one match region, or a rule with existence tests.
planOrdered :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} -> PlanInputs {r} ip -> Nat -> Facts {r} q at -> List CardBound -> Rel {r} renv cenv h ->
  Want WantedKey -> (RowLimit r) -> Either PlanRefusal (Shape {r} ip h)
planOrdered inp base facts _ (Join hd atoms sel proj sob _) o l = map OneRegion (planRegionOf inp base facts hd atoms sel proj sob o l [])
planOrdered inp base facts vs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) o l =
  planTested inp base facts vs bound hd selB projB sob o l
planOrdered _ _ _ _ _ _ _ = Left (FormNotPlanned OrderBeyondOneRegion)

-- A split ordered by the order its term is wanted in, as its output labels; one region orders itself.
orderedBy : Rel {r} renv cenv h -> OrderBy {r} (h :: cenv) -> Shape {r} ip h -> Either PlanRefusal (Shape {r} ip h)
orderedBy rg ob (Split as _ lim rk) = case headingOfRel rg of
  MkHeadingOf hd => map (\o => Split as o lim rk) (traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys))
orderedBy _ _ sh = Right sh

||| A rule of no atom: the one row of its head's terms where its conjuncts (each constant: there is no atom to read)
||| hold, up to its limit, planned as OneRow over no relation, never as a join problem. Its bound is one row.
oneRow : PlanInputs {r} ip -> (hd : (Heading r)) -> List (Expr {r} out TyBool) -> Proj {r} out (attributes hd) -> (RowLimit r)
      -> Either PlanRefusal (PlannedRel {r} ip hd)
oneRow inp hd sel proj limit =
  let occOf = \i => MkOccId (inp.firstFree + toB32 i)
      conjs = concatMap conjuncts sel
      constants = zipWith (\k, c => Holding (MkPredRef k (termSpell inp.catalogue 0 occOf [] c))) (natsBelow (length conjs)) conjs in
  map (\select => MkPlannedRel (MkPlanEntry (OneRow (MkRegionSql select) constants limit)) inp.firstFree)
      (selectList inp.catalogue 0 occOf [] hd proj)

||| The rows a statement of a read asks of its ordered root: all for its whole result, a page's rows (Logical.Sql's
||| PageRows, the page's size + 1, so the runtime learns whether a next page exists) for a page.
pageLimit : PageStmt -> (RowLimit r)
pageLimit WholeResult = AllRows
pageLimit FirstPage = FirstRows (MkSpell [] (\st, _ => st.stmtParam PageKey (ParamPage PageRows)))
pageLimit AfterAnchor = FirstRows (MkSpell [] (\st, _ => st.stmtParam PageKey (ParamPage PageRows)))

||| One arm or standalone rule, its rows wanted in `want` (Analysis.Closure's wanted order of its first region, the one
||| its demands asked an index for). The binding region and its tests share a base probe offset.
planShape :
  {0 q, sub : (SomeRel r)} -> {0 at : RegionAt q sub} -> PlanInputs {r} ip -> Nat -> Facts {r} q at -> List CardBound -> Want WantedKey ->
  Rel renv cenv h -> Either PlanRefusal (Shape {r} ip h)
planShape inp base facts _ want (Join hd atoms sel proj sob _) = map OneRegion (planRegionOf inp base facts hd atoms sel proj sob want AllRows [])
planShape inp base facts vs want (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) =
  planTested inp base facts vs bound hd selB projB sob want AllRows
planShape inp base facts vs want (OrderLimit rg (ExactOrder ob lim) _) =
  case lim of
    Unlimited => planOrdered inp base facts vs rg want (pageLimit inp.page) >>= orderedBy rg ob
    LimitTo e => planOrdered inp base facts vs rg want (FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender inp.catalogue st) e))) >>= orderedBy rg ob
planShape _ _ _ _ _ (OrderLimit _ (NearestFirst _ _) _) = Left (FormNotPlanned NearestFirstOrder)
planShape _ _ _ _ _ (GroupBy _ _ _ _) = Left (FormNotPlanned AggregationRead)
planShape _ _ _ _ _ (FacetUnion _ _ _ _) = Left (FormNotPlanned NestedUnionPlanned)
planShape _ _ _ _ _ (Fix _ _ _) = Left (FormNotPlanned RecursiveRulePlanned)
planShape _ _ _ _ _ (Let _ _ _) = Left (FormNotPlanned LetBindingPlanned)
planShape _ _ _ _ _ (DJoin _ _ _ _ _) = Left (FormNotPlanned DependentJoinPlanned)

||| Closure enumerates every region of one arm before the next, including the body of a let.
prepareRegion : PlanInputs {r} ip -> Nat -> Rel {r} renv cenv h -> Either PlanRefusal (Shape {r} ip h, Nat)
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
          Right vs => map (\rg => (rg, base + length rs.regions)) (planShape inp base facts vs e.want q)
      [] => Left (TermBroken (MkIce InPlanRel (WasEmpty (EmptyOf MRegion) WholeInstallation)))
  where
    -- An inner side proved empty is the optimizer's to remove (EmptyDependentJoin): one left is its error.
    visitsOf : RegionEntry rg -> Either PlanRefusal CardBound
    visitsOf e = case e.closure of
      Consistent f => Right (boundOf inp.sizes f (atomsOf f) noClasses)
      EmptyRegion _ => Left RegionUnclosed

-- The statement's probes have region numbers; SQL aliases have occurrence numbers.
-- Each arm consumes all its regions and reserves one plan name beyond its occurrences and fences.
moreArms : PlanInputs {r} ip -> Nat -> List (Rel {r} renv cenv h) -> Either PlanRefusal (List (ArmInput {r} ip h), Bits32)
moreArms inp _ [] = Right ([], inp.firstFree)
moreArms inp base (q :: qs) = do
  (rg, next) <- prepareRegion inp base q
  (arms, free) <- moreArms ({ firstFree := freeAfter rg } inp) next qs
  Right (forget (shapeArms rg) ++ arms, free)

planUnion : PlanInputs {r} ip -> Rel {r} renv cenv h -> Rel {r} renv cenv h -> List (Rel {r} renv cenv h) ->
            List (OrderKey (h :: cenv)) -> Either PlanRefusal (PlannedRel ip h)
planUnion inp a b rest keys = case headingOfRel a of
  MkHeadingOf hd => do
    order <- traverseE (unionOrder hd) keys
    (first, next) <- prepareRegion inp 0 a
    (others, free) <- moreArms ({ firstFree := freeAfter first } inp) next (b :: rest)
    entry <- selectArms hd (case shapeArms first of { x ::: xs => x ::: (xs ++ others) }) order AllRows RuleSet
    Right (MkPlannedRel entry free)

-- The first row of a context is its first heading: a column of row 0 is a column of that heading.
0 rowZero : {0 inner, h : (Heading r)} -> Found inner = Found h -> h = inner
rowZero Refl = Refl

-- count(*) is an int8 whatever it counts.
0 countIsInt8 : AggTyping {r} AggCount a rg -> rg = TyInt8
countIsInt8 CountRows = Refl

||| An aggregation's head as a grouped statement's items: each grouping term and aggregate argument a column of the
||| aggregated input (row 0, Check.Program's inner relation of grouping terms and arguments), a count of no argument.
groupItems : (fs : List (Attribute r)) -> Grouping {r} (inner :: cenv) fs -> Either PlanRefusal (GroupItems {r} inner fs)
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
planGrouped : PlanInputs {r} ip -> (hd : (Heading r)) -> Rel {r} renv cenv inner
           -> Grouping {r} (inner :: cenv) (attributes hd) -> List (SqlIdent, SortDir) -> (RowLimit r)
           -> Either PlanRefusal (PlannedRel {r} ip hd)
planGrouped inp hd input g order limit = case headingOfRel input of
 MkHeadingOf _ => do
  (sh, _) <- prepareRegion inp 0 input
  case sh of
    OneRegion (MkPrepared (MkArmInput next p out sql d)) => do
      entry <- selectPlan p sql d
      let entry' = replace {p = PlanEntry ip} out entry
      items <- groupItems (attributes hd) g
      case entry'.node of
        OneProblem pp => Right (MkPlannedRel (MkPlanEntry (Grouped pp items order limit)) next.planNumber)
        _ => Left (FormNotPlanned AggregationOverSplitSemijoin)
    Split _ _ _ _ => Left (FormNotPlanned AggregationOverSplitSemijoin)

export
planRel : PlanInputs {r} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h)

||| A term planned as its regions (Closure's): one match region, or the arms of a split.
planRegions : PlanInputs {r} ip -> Rel {r} renv cenv h -> Either PlanRefusal (PlannedRel {r} ip h)

||| The inputs of a let's body: its bound planned (`set`), the body's let 0, its names after the bound's.
underLet : PlanInputs {r} ip -> Rel {r} renv cenv l -> PlannedRel {r} ip l -> PlanInputs {r} ip
underLet inp bound set = case headingOfRel bound of
  MkHeadingOf l => { firstFree := set.nextFree, lets $= (MkLetBody {bodyHeading = l} set.entry ::) } inp

||| A limit as the rows a plan keeps.
rowLimitOf : (CatalogRender r) -> Limit {r} cenv -> (RowLimit r)
rowLimitOf _ Unlimited = AllRows
rowLimitOf cat (LimitTo e) = FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender cat st) e))

planRel inp (FacetUnion a b rest _) = planUnion inp a b rest []
planRel inp (OrderLimit (FacetUnion a b rest _) (ExactOrder ob Unlimited) _) =
  planUnion inp a b rest (ob.firstKey :: ob.laterKeys)
planRel inp (Join hd AtomsNil sel proj _ _) = oneRow inp hd sel proj AllRows
planRel inp (OrderLimit (Join hd AtomsNil sel proj _ _) (ExactOrder _ lim) _) = oneRow inp hd sel proj (rowLimitOf inp.catalogue lim)
planRel inp (GroupBy hd input g _) = planGrouped inp hd input g [] AllRows
planRel inp (OrderLimit (GroupBy hd input g _) (ExactOrder ob lim) _) = do
  order <- traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys)
  planGrouped inp hd input g order (rowLimitOf inp.catalogue lim)
-- a let its reader does not inline: the bound planned as its own statement, laid as the statement fence every region
-- reading the let reads it through (PlanInputs.lets). A rule that aggregates over a set its read binds (Check.Program's
-- set let) groups the region reading it; any other bound but a binding region (a match region of a bag, or one under its
-- existence tests, which planTested inlines) is read by its body: an aggregating derived relation, a union, a set's
-- region.
planRel inp (Let bound (GroupBy hd input g _) _) = do
  set <- planRel inp bound
  planGrouped (underLet inp bound set) hd input g [] AllRows
planRel inp (OrderLimit (Let bound (GroupBy hd input g _) _) (ExactOrder ob lim) _) = do
  order <- traverseE (unionOrder hd) (ob.firstKey :: ob.laterKeys)
  set <- planRel inp bound
  planGrouped (underLet inp bound set) hd input g order (rowLimitOf inp.catalogue lim)
planRel inp q@(Let (Join _ _ _ _ BagHead _) _ _) = planRegions inp q
planRel inp q@(Let (DJoin DSemi _ _ SemiOut _) _ _) = planRegions inp q
planRel inp q@(Let (DJoin DAnti _ _ AntiOut _) _ _) = planRegions inp q
planRel inp q@(OrderLimit (Let (Join _ _ _ _ BagHead _) _ _) _ _) = planRegions inp q
planRel inp q@(OrderLimit (Let (DJoin DSemi _ _ SemiOut _) _ _) _ _) = planRegions inp q
planRel inp q@(OrderLimit (Let (DJoin DAnti _ _ AntiOut _) _ _) _ _) = planRegions inp q
planRel inp (Let bound body _) = do
  set <- planRel inp bound
  planRel (underLet inp bound set) body
planRel inp (OrderLimit (Let bound body _) spec _) = do
  set <- planRel inp bound
  planRegions (underLet inp bound set) (mkOrderLimit body spec)
planRel inp q = planRegions inp q

planRegions inp q = do
  (sh, _) <- prepareRegion inp 0 q
  case sh of
    OneRegion (MkPrepared (MkArmInput next p out sql d)) => do
      entry <- selectPlan p sql d
      Right (MkPlannedRel (replace {p = PlanEntry ip} out entry) next.planNumber)
    Split arms order lim rk => case headingOfRel q of
      MkHeadingOf hd => map (\e => MkPlannedRel e (freeAfter sh)) (selectArms hd arms order lim rk)
