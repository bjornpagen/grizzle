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
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Select
import Grizzle.Plan.Project
import Grizzle.Opt.Rules.Region

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- planRel: an optimized Rel's plan over tables and relation parameters.

||| What planRel reads besides the term: the program's declaration path; the demands and their planned seeks in the
||| installation's index plan `ip` (Analysis.Index.planIndexes of the program's demandsOfRel); the atoms' sizes
||| (Analysis.Bounds); the catalogue's spelling (Logical.Build's baseRender); the spelled name of each index (Ddl's);
||| and the first occurrence and plan name number free in the statement. Its terms are Spells, spelled under the
||| statement that prints them (Plan.Project), so a plan states no parameter.
public export
record PlanInputs (0 ip : IndexPlan) where
  constructor MkPlanInputs
  origin : DeclPath
  demands : List SeekDemand
  seeks : Seeks ip demands
  sizes : AtomSizes
  catalogue : CatalogRender
  ||| Each index of the plan's name, by its position in the plan (Analysis.Index.seekMember): every seek's index has one.
  indexIdent : (ix : Index) -> Elem ix ip.indexes -> QualIdent
  firstFree : Bits32

||| A planned term: its entry and the next occurrence and plan name number free in the statement.
public export
record PlannedRel (0 ip : IndexPlan) (h : Heading) where
  constructor MkPlannedRel
  entry : PlanEntry ip h
  nextFree : Bits32

||| What one atom of a region reads, for this slice.
public export
data AtomRead = TableRead QualName Heading | RowsRead String Heading | OtherRead String

export
atomRead : Atom renv cenv h -> AtomRead
atomRead (AtomRel (MkRelRef q hd _)) = TableRead q hd
atomRead (AtomRows p hd) = RowsRead p hd
atomRead (AtomLet _ _) = OtherRead "a let binding's rows"
atomRead (AtomValues _ _) = OtherRead "a VALUES list"
atomRead (AtomCall fn _ _) = OtherRead ("a call of " ++ fn)

export
atomReads : Atoms renv cenv out -> List AtomRead
atomReads AtomsNil = []
atomReads (AtomsSnoc rest a) = atomReads rest ++ [atomRead a]

export
headingOfRead : AtomRead -> Lookup Heading
headingOfRead (TableRead _ hd) = Found hd
headingOfRead (RowsRead _ hd) = Found hd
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
atWidth : (ds : List (DraftRel ip)) -> List DraftEdge -> List (PredRef, Nat) -> List (DraftCol, SortDir)
        -> Either PlanRefusal (AtWidth ip (length ds))
atWidth ds es ls ks =
  [| MkAtWidth (traverse rel (fromList ds)) (traverseE edge es)
              (traverseE (\pr => map (MkLocalPred (fst pr)) (at (snd pr))) ls) (traverseE key ks) |]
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
    key (c, d) = map (\x => MkSortKey x d) (col c)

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

||| A draft region of at least one relation at its width (`S w`): a region of none is no join problem (Plan.Node's
||| OneRow plans a rule of no atom; inside a union or beside an existence test one is not planned yet).
regionAtWidth : List (DraftRel ip) -> List DraftEdge -> List (PredRef, Nat) -> List (DraftCol, SortDir)
              -> Either PlanRefusal (w : Nat ** AtWidth ip (S w))
regionAtWidth [] _ _ _ = Left (FormNotPlanned "a rule reading no relation inside a union or beside an existence test")
regionAtWidth (d :: ds) es ls ks = map (\a => (length ds ** a)) (atWidth (d :: ds) es ls ks)

||| The accesses of a table atom (atom `atom` of region `region`, relation `i` of the planned region, relation `rel`,
||| heading `hd`, occurrence `occ`): one per probe Analysis.Index made of the atom (Analysis.Index.probesOf), each read
||| as its probe states it: its seek columns, the atom whose row binds them (`needs`; a seek bound by its region alone
||| needs `outer`: none in the planned region, the outer relations an existence test reads in a test's), and its
||| residual (columns the region binds that the seek leaves to a filter); its shape from its serving, its residual and
||| the atom's own non-equality conjuncts; the rows one seek visits by its bound columns (`visitsOf`). Nothing here
||| derives a seek again.
export
tableAccesses :
  PlanInputs ip -> (region : Nat) -> (atom : Nat) -> (visitsOf : List Bits32 -> CardBound) -> (outer : List Nat) -> Nat
  -> (rel : QualName) -> Heading -> (occ : OccId) -> (filtered : Bool)
  -> Either PlanRefusal (List (DraftAccess ip (TableRel occ rel tbl)))
tableAccesses inp region atom visitsOf outerRels i rel hd occ filtered =
  traverseE accessFor (probesOf inp.demands inp.seeks region (toB32 atom))
  where
    -- An index column by its heading position; one past the heading is the index plan's error, refused by name.
    colRef : Bits32 -> Either PlanRefusal DraftCol
    colRef c = case indexList (toNat c) hd.attributes of
      Found at => Right (MkDraftCol i occ (catAttribute inp.catalogue at.attributeName))
      Missing => Left (IndexColumnOutside rel)

    -- A seek's index is named by its position in the plan, and is the scanned table's own.
    accessFor : (d : SeekDemand ** (ReadProbe, PlannedSeek ip d)) -> Either PlanRefusal (DraftAccess ip (TableRel occ rel tbl))
    accessFor (d ** (p, s)) = case decEq (seekIndex s).indexRel rel of
      No _ => Left (TermBroken (MkIce InPlanRel (Missed (LookupMember MProbe (SubjectRelation rel)))))
      Yes onRel =>
        let ident = inp.indexIdent (seekIndex s) (seekMember s)
            needs = case p.outer of
                      BoundAlone => outerRels
                      BoundByAtom b => [toNat b]
            shape = case serving s of
                      KeyPrefix => KeySeek
                      ExactPrefix => if isNil d.eqCols then IndexWalk
                                     else (if orB filtered (not (isNil p.residual)) then FilteredSeek else PrefixSeek)
         in map (\order => MkDraftAccess (IndexScan (MkTableSeek (seekIndex s) (seekMember s) (MkSeekProof d s Refl) onRel ident SortAsc shape))
                                    needs (visitsOf d.eqCols) order)
                (traverseE (\c => map (\r => (r, SortAsc)) (colRef c)) (drop (eqPrefix s) (neToList (seekIndex s).indexCols)))

||| A column a statement names that the catalogue may not hold (a relation parameter's, an output's): spelled by
||| Grizzle.Name's one rule for a column, the rule the catalogue spells its own attributes by (Logical.Build.baseRender),
||| never looked up in the catalogue. The checker admitted every such name; one it did not is the pipeline's error.
columnIdent : UserName -> SqlIdent
columnIdent u = spell (UserColumn u)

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

||| An existence test's inner side: one relation parameter's rows, or one relation's (a set-wise check's probed parent).
public export
data TestSide = TestRows String | TestTable QualName

||| An existence test a region carries: a semijoin or antijoin whose inner side is one relation parameter's rows or one
||| relation's, its conjuncts over that row and the region's row context (the inner row first), and the rows one scan
||| of it visits.
public export
record RowsTest (out : List Heading) where
  constructor MkRowsTest
  kind : JoinType
  side : TestSide
  inner : Heading
  conj : List (Expr (inner :: out) TyBool)
  visits : CardBound

||| What a region's existence tests add to it: the inner relations a correlated test joins (after the region's own),
||| one predicate each (after the region's conjuncts), its semijoin or antijoin edge, and the constant predicates of
||| the tests that read no relation of the region (an uncorrelated EXISTS, which PostgreSQL runs once).
record TestsAdded (0 ip : IndexPlan) where
  constructor MkTestsAdded
  rels : List (DraftRel ip)
  edges : List DraftEdge
  constants : List PredRef

||| The region's existence tests added: test j at occurrence `occOf (n + j)` and predicate ordinal `predBase + j`; a
||| correlated one a relation of the region (at `relBase` onward) under its semijoin or antijoin edge, the outer
||| relations it reads its left side and its column equalities its keys (a relation's inner side read by its planned
||| seeks, test j's region being Analysis.Closure's j + 1, each seek under the outer relations it reads); one over a
||| relation parameter that reads none of the region's relations an EXISTS (or NOT EXISTS) over its own rows under its
||| own conjuncts, a constant predicate PostgreSQL runs once.
addTests : PlanInputs ip -> (base : Nat) -> (n : Nat) -> (Nat -> OccId) -> List (Nat, List SqlIdent) -> List (DraftRel ip) -> (predBase : Nat)
          -> (relBase : Nat) -> List (RowsTest out) -> Either PlanRefusal (TestsAdded ip)
addTests inp base n occOf columnsOf rels predBase relBase tests = go 0 relBase tests
  where
    go : Nat -> Nat -> List (RowsTest out) -> Either PlanRefusal (TestsAdded ip)
    go _ _ [] = Right (MkTestsAdded [] [] [])
    go j ri (t :: ts) =
      let occ = occOf (n + j)
          k = predBase + j
          occ' = \i => if i == n then occ else occOf i
          whole = conjoin t.conj
          outer = filter (\i => i < n) (atomsReadBy (S n) (exprMask whole))
       in case t.side of
        TestTable rel => case outer of
          [] => Left (FormNotPlanned "an existence test over a relation that reads none of its region's")
          (o :: os) =>
            let cols = map (\a => catAttribute inp.catalogue a.attributeName) t.inner.attributes
                columns' = columnsOf ++ [(n, cols)]
                filtered = any (\c => not (isEqualityConjunct c)) t.conj in
            case tableAccesses inp (base + S j) 0 (const t.visits) outer ri rel t.inner occ filtered of
              Left why => Left why
              Right [] => Left (SeekNotPlanned (n + j))
              Right (a :: as) =>
                let rr = MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) t.inner (map (\c => (occ, c)) cols)
                           (MkNonEmpty a as)
                    keys = concatMap (keyOf ri occ cols) t.conj
                    keysOnly = length keys == length t.conj
                    edge = MkDraftEdge t.kind (o ::: os) (ri ::: []) (MkPredRef k (termSpell inp.catalogue (S n) occ' columns' whole)) keys keysOnly in
                map (\rest => MkTestsAdded (rr :: rest.rels) (edge :: rest.edges) rest.constants) (go (S j) (S ri) ts)
        TestRows param =>
          case paramColumns t.inner of
             Left why => Left why
             Right cols => let columns' = columnsOf ++ [(n, cols)] in case (outer, t.conj) of
               ([], _) =>
                 -- its conjuncts read its own row (atom n, here as occurrence occ) and the statement's parameters alone
                 let spell = MkSpell [] (\st, _ =>
                               let own = \o, p => if o == occ then mapOutcome (ECol (aliasIdent o)) (columnAt cols p)
                                                  else Internal (MkIce InPlanRel (PastItsEnd MAtom WholeInstallation)) in
                               andThen (st.stmtParam param (ParamRows t.inner)) (\arrays =>
                                 mapOutcome (\ws => testExpr t.kind (existsBody (paramRowsItem (sqlNames inp.catalogue) t.inner arrays (aliasIdent occ) cols) ws))
                                   (gatherAll (exprSql (renderBound (MkSqlRender inp.catalogue st) (S n) occ' own)) t.conj))) in
                 map (\rest => { constants := MkPredRef k spell :: rest.constants } rest) (go (S j) ri ts)
               (o :: os, _) =>
                 let rel = MkDraftRel (ParamArrays occ (MkRowsSpell (\st, al, cs => mapOutcome (\arrays => paramRowsItem (sqlNames inp.catalogue) t.inner arrays al cs) (st.stmtParam param (ParamRows t.inner))))) t.inner (map (\c => (occ, c)) cols)
                             (MkNonEmpty (MkDraftAccess ValuesScan [] t.visits []) [])
                     keys = concatMap (keyOf ri occ cols) t.conj
                     keysOnly = length keys == length t.conj
                     edge = MkDraftEdge t.kind (o ::: os) (ri ::: []) (MkPredRef k (termSpell inp.catalogue (S n) occ' columns' whole)) keys keysOnly in
                 map (\rest => MkTestsAdded (rel :: rest.rels) (edge :: rest.edges) rest.constants) (go (S j) (S ri) ts)
      where
        -- Column p of the test's own row; its terms are typed against its heading, so a p past it is a compiler bug.
        columnAt : List SqlIdent -> Nat -> Outcome SqlIdent
        columnAt cs p = case indexList p cs of
          Found c => Done c
          Missing => Internal (MkIce InPlanRel (PastItsEnd MColumn WholeInstallation))
        testExpr : JoinType -> SelectStmt ar -> SqlExpr ar NotNull
        testExpr JoinAnti q = ENotExists q
        testExpr _ q = EExists q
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
                       case addTests inp base n occOf columnsOf rels (length conjs) (length rels) tests of
                        Left why => Left why
                        Right added => case selectList inp.catalogue n occOf columnsOf hd proj of
                         Left why => Left why
                         Right select =>
                            let next = MkPlanName (inp.firstFree + toB32 (n + length tests))
                                sqlParts = MkRegionSql select
                                allRels = rels ++ added.rels
                                allEdges = edges ++ added.edges
                                allConstants = constants ++ added.constants
                             in case regionAtWidth allRels allEdges predLocals want of
                              Left why => Left why
                              Right (_ ** pl) => case sob of
                                  BagHead =>
                                    finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants pl.want limit BagRows)
                                      sqlParts next RowsMayRepeat
                                  SetHead =>
                                    -- the region's own head (the closure's) when no test reads it through a binding
                                    case (if isNil tests then Found (headTerms facts) else headOf n proj) of
                                     Missing =>
                                        finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants pl.want limit DedupedRows)
                                          sqlParts next RowsDeduped
                                     Found terms => case uniqueOutput facts terms of
                                      NotUnique _ =>
                                        finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants pl.want limit DedupedRows)
                                          sqlParts next RowsDeduped
                                      IsUnique u =>
                                        finishRegion (MkJoinRegion hd rowsIn pl.rels pl.edges pl.locals allConstants pl.want limit SetRows)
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

    constantsOf : Nat -> (Expr out TyBool -> Spell) -> List (Nat, Expr out TyBool) -> List PredRef
    constantsOf n sp kcs = map (\kc => MkPredRef (fst kc) (sp (snd kc))) (filter (\kc => isNil (atomsReadBy n (exprMask (snd kc)))) kcs)

    colRefAt : List (DraftRel ip) -> Nat -> Nat -> Lookup DraftCol
    colRefAt rels atom col = case indexList atom rels of
      Found rr => case indexList col rr.columns of
        Found (occ, ident) => Found (MkDraftCol atom occ ident)
        Missing => Missing
      Missing => Missing

    -- The region's wanted order (Analysis.Closure's), each key its atom's column; an order key no plan delivers is
    -- not planned.
    wantOf : List (DraftRel ip) -> Either PlanRefusal (List (DraftCol, SortDir))
    wantOf rels = case want of
      WantUnplanned KeyNotOutputColumn => Left (FormNotPlanned "an order key that is not an output column")
      WantUnplanned KeyNotProjectedColumn => Left (FormNotPlanned "an order key that is not a projected column")
      WantUnplanned KeyOverCorrelationRow => Left (FormNotPlanned "an order key over a correlation row")
      Wants ks => traverseE (\k => case colRefAt rels (toNat k.atom) (toNat k.column) of
                                     Found c => Right (c, case k.dir of
                                                           Asc => SortAsc
                                                           Desc => SortDesc)
                                     Missing => Left (FormNotPlanned "an order key past its relation's columns")) ks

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
    relOf f n reads locals occOf (i, TableRead rel h) =
      let occ = occOf i
          filtered = any (\l => andB (snd (snd l) == i) (not (isEqualityConjunct (fst (snd l))))) locals
          cols = map (\a => (occ, catAttribute inp.catalogue a.attributeName)) h.attributes
       in case (case atomAt f i of
                  Found ai => tableAccesses inp base i (seekVisits inp.sizes f ai) [] i rel h occ filtered
                  Missing => Right []) of
            Left why => Left why
            Right [] => Left (SeekNotPlanned i)
            Right (a :: as) => Right (MkDraftRel (TableRel occ rel (catTable inp.catalogue rel)) h cols (MkNonEmpty a as))
    relOf f n reads locals occOf (i, RowsRead p h) =
      let occ = occOf i
          visits = boundOf inp.sizes f (filterMapLookup (atomAt f) [i]) noClasses
       in map (\names => MkDraftRel (ParamArrays occ (MkRowsSpell (\st, al, cs => mapOutcome (\arrays => paramRowsItem (sqlNames inp.catalogue) h arrays al cs) (st.stmtParam p (ParamRows h))))) h (map (\c => (occ, c)) names)
                             (MkNonEmpty (MkDraftAccess ValuesScan [] visits []) []))
              (paramColumns h)
    relOf _ _ _ _ _ (_, OtherRead what) = Left (FormNotPlanned what)


-- A binding region and the existence tests over its rows, as Logical.Build lowers a rule with semijoin and antijoin
-- conjuncts: `let b = (B ⋉ T1 ▷ T2 ..) in σ π (b)`, B one match region, each test's inner side one relation parameter.
record Base (renv : List Heading) (cenv : List Heading) (b : Heading) where
  constructor MkBase
  0 out : List Heading
  atoms : Atoms renv cenv out
  sel : List (Expr out TyBool)
  proj : Proj out (attributes b)

record RawTest (cenv : List Heading) (b : Heading) where
  constructor MkRawTest
  kind : JoinType
  side : TestSide
  inner : Heading
  conj : List (Expr (inner :: b :: cenv) TyBool)

-- The binding region under its chain of existence tests, innermost (first applied) first.
tested : Rel renv cenv b -> Either PlanRefusal (Base renv cenv b, List (RawTest cenv b))
tested (Join b atoms sel proj BagHead _) = Right (MkBase _ atoms sel proj, [])
tested (Join _ _ _ _ SetHead _) = Left (FormNotPlanned "existence tests over a set-headed binding")
tested (DJoin DSemi l r SemiOut _) = test JoinSemi l r
  where
    test : JoinType -> Rel renv cenv b -> Rel renv (b :: cenv) r' -> Either PlanRefusal (Base renv cenv b, List (RawTest cenv b))
    test k l' (Join _ (AtomsSnoc AtomsNil (AtomRows p h)) conj _ _ _) =
      map (\(base, ts) => (base, ts ++ [MkRawTest k (TestRows p) h conj])) (tested l')
    test k l' (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef rel h _))) conj _ _ _) =
      map (\(base, ts) => (base, ts ++ [MkRawTest k (TestTable rel) h conj])) (tested l')
    test _ _ _ = Left (FormNotPlanned "an existence test over a term other than one relation or relation parameter")
tested (DJoin DAnti l r AntiOut _) = test JoinAnti l r
  where
    test : JoinType -> Rel renv cenv b -> Rel renv (b :: cenv) r' -> Either PlanRefusal (Base renv cenv b, List (RawTest cenv b))
    test k l' (Join _ (AtomsSnoc AtomsNil (AtomRows p h)) conj _ _ _) =
      map (\(base, ts) => (base, ts ++ [MkRawTest k (TestRows p) h conj])) (tested l')
    test k l' (Join _ (AtomsSnoc AtomsNil (AtomRel (MkRelRef rel h _))) conj _ _ _) =
      map (\(base, ts) => (base, ts ++ [MkRawTest k (TestTable rel) h conj])) (tested l')
    test _ _ _ = Left (FormNotPlanned "an existence test over a term other than one relation or relation parameter")
tested _ = Left (FormNotPlanned "existence tests over a term other than one match region")

-- A rule with existence tests as one region: the body's selection and head read through the binding region's head
-- (Opt.Rules.Region.throughHead), each test's conjuncts too (under its inner row), so every term stands over the
-- binding region's own row context, and each test is a semijoin or antijoin edge of that region.
planTested :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} ->
  (PlanInputs ip) -> Nat -> Facts q at -> List CardBound -> Rel renv cenv b -> (hd : Heading) -> List (Expr (b :: cenv) TyBool)
  -> Proj (b :: cenv) (attributes hd) -> SetOrBag -> Want WantedKey -> RowLimit
  -> Either PlanRefusal (Prepared ip hd)
planTested inp base facts visits bound hd selB projB sob want limit = case tested bound of
  Left why => Left why
  Right (_, []) => Left (FormNotPlanned "a let binding")
  Right (MkBase _ atoms sel proj, raw) =>
    if length raw > length visits then Left (TermBroken (MkIce InPlanRel (Unproduced ShapeExistsWithoutRegion WholeInstallation)))
    else
      let s = throughHead atoms proj
          tests = zipWith (\t, v => MkRowsTest t.kind t.side t.inner (map (substExpr (SubstKeep s)) t.conj) v) raw visits in
      planRegionOf inp base facts hd atoms (sel ++ map (substExpr s) selB) (substProj s projB) sob want limit tests

-- An ordered (and limited) term: one match region, or a rule with existence tests.
planOrdered :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} -> PlanInputs ip -> Nat -> Facts q at -> List CardBound -> Rel renv cenv h ->
  Want WantedKey -> RowLimit -> Either PlanRefusal (Prepared ip h)
planOrdered inp base facts _ (Join hd atoms sel proj sob _) o l = planRegionOf inp base facts hd atoms sel proj sob o l []
planOrdered inp base facts vs (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) o l =
  planTested inp base facts vs bound hd selB projB sob o l
planOrdered _ _ _ _ _ _ _ = Left (FormNotPlanned "an order over a term other than one match region")

||| A rule of no atom: the one row of its head's terms where its conjuncts (each constant: there is no atom to read)
||| hold, up to its limit, planned as OneRow over no relation, never as a join problem. Its bound is one row.
oneRow : PlanInputs ip -> (hd : Heading) -> List (Expr out TyBool) -> Proj out (attributes hd) -> RowLimit
      -> Either PlanRefusal (PlannedRel ip hd)
oneRow inp hd sel proj limit =
  let occOf = \i => MkOccId (inp.firstFree + toB32 i)
      conjs = concatMap conjuncts sel
      constants = zipWith (\k, c => MkPredRef k (termSpell inp.catalogue 0 occOf [] c)) (natsBelow (length conjs)) conjs in
  map (\select => MkPlannedRel (MkPlanEntry (OneRow (MkRegionSql select) constants limit) (atMost 1)
                                  (MkPlanCost OConst (atMost 1) 0 0 0 0 0 (ArmsKey [])) RowsMayRepeat) inp.firstFree)
      (selectList inp.catalogue 0 occOf [] hd proj)

||| One arm or standalone rule, its rows wanted in `want` (Analysis.Closure's wanted order of its first region, the one
||| its demands asked an index for). The binding region and its tests share a base probe offset.
planShape :
  {0 q, sub : SomeRel} -> {0 at : RegionAt q sub} -> PlanInputs ip -> Nat -> Facts q at -> List CardBound -> Want WantedKey ->
  Rel renv cenv h -> Either PlanRefusal (Prepared ip h)
planShape inp base facts _ want (Join hd atoms sel proj sob _) = planRegionOf inp base facts hd atoms sel proj sob want AllRows []
planShape inp base facts vs want (Let bound (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sob _) _) =
  planTested inp base facts vs bound hd selB projB sob want AllRows
planShape inp base facts vs want (OrderLimit r (ExactOrder _ lim) _) =
  case lim of
    Unlimited => planOrdered inp base facts vs r want AllRows
    LimitTo e => planOrdered inp base facts vs r want (FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender inp.catalogue st) e)))
planShape _ _ _ _ _ (OrderLimit _ (NearestFirst _ _) _) = Left (FormNotPlanned "a nearest-first order")
planShape _ _ _ _ _ (GroupBy _ _ _ _) = Left (FormNotPlanned "an aggregation")
planShape _ _ _ _ _ (FacetUnion _ _ _ _) = Left (FormNotPlanned "a nested union")
planShape _ _ _ _ _ (Fix _ _ _) = Left (FormNotPlanned "a recursive rule")
planShape _ _ _ _ _ (Let _ _ _) = Left (FormNotPlanned "a let binding")
planShape _ _ _ _ _ (DJoin _ _ _ _ _) = Left (FormNotPlanned "a dependent join")

||| Closure enumerates every region of one arm before the next, including the body of a let.
prepareRegion : PlanInputs ip -> Nat -> Rel renv cenv h -> Either PlanRefusal (Prepared ip h, Nat)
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
  (arms, free) <- moreArms ({ firstFree := r.arm.name.planNumber + 1 } inp) next qs
  Right (r.arm :: arms, free)

unionOrder : (hd : Heading) -> OrderKey (hd :: cenv) -> Either PlanRefusal (SqlIdent, SortDir)
unionOrder hd (MkOrderKey e dir) = case plainCols e of
  [(Z, k)] => case indexList k hd.attributes of
    Found attr => Right (columnIdent attr.attributeName, case dir of { Asc => SortAsc; Desc => SortDesc })
    Missing => Left (FormNotPlanned "a union order key past its output columns")
  _ => Left (FormNotPlanned "a union order key other than an output column")

planUnion : PlanInputs ip -> Rel renv cenv h -> Rel renv cenv h -> List (Rel renv cenv h) ->
            List (OrderKey (h :: cenv)) -> Either PlanRefusal (PlannedRel ip h)
planUnion inp a b rest keys = case headingOfRel a of
  MkHeadingOf hd => do
    order <- traverseE (unionOrder hd) keys
    (first, next) <- prepareRegion inp 0 a
    (others, free) <- moreArms ({ firstFree := first.arm.name.planNumber + 1 } inp) next (b :: rest)
    entry <- selectArms hd (first.arm ::: others) order RuleSet RowsDeduped
    Right (MkPlannedRel entry free)

export
planRel : PlanInputs ip -> Rel renv cenv h -> Either PlanRefusal (PlannedRel ip h)
planRel inp (FacetUnion a b rest _) = planUnion inp a b rest []
planRel inp (OrderLimit (FacetUnion a b rest _) (ExactOrder ob Unlimited) _) =
  planUnion inp a b rest (ob.firstKey :: ob.laterKeys)
planRel inp (Join hd AtomsNil sel proj _ _) = oneRow inp hd sel proj AllRows
planRel inp (OrderLimit (Join hd AtomsNil sel proj _ _) (ExactOrder _ lim) _) = oneRow inp hd sel proj (limitOf lim)
  where
    limitOf : Limit cenv -> RowLimit
    limitOf Unlimited = AllRows
    limitOf (LimitTo e) = FirstRows (MkSpell [] (\st, _ => exprSql (MkSqlRender inp.catalogue st) e))
planRel inp q = do
  (MkPrepared (MkArmInput next p out sql) d, _) <- prepareRegion inp 0 q
  entry <- selectPlan p sql d
  Right (MkPlannedRel (replace {p = PlanEntry ip} out entry) next.planNumber)
