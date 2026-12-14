module Grizzle.Lower.Read

-- Reads and pages (architecture v6 sections 2.2 and 2.4; SPINE section 9, at layer L1's types).
--
-- A read is one statement: its root term planned (Plan.Rel's problemOf, Plan.Entry's selectPlan) and projected into
-- its SELECT and advice in lockstep (projectPlan). A page is the same root term planned once per start, each statement
-- a term derived here from the root and the page key:
--
--   first   the root ordered by the key, LIMIT $limit                      (params: the read's, then __limit)
--   after   the root and `key > $cursor` (lexicographic, each column in its own direction), ordered, LIMIT $limit
--                                                                          (params: the read's, the key's, __limit)
--   last    first's term ordered by the reversed key                       (bidirectional pages only)
--   before  after's term with every comparison and the order reversed
--   at      the root and `position >= $position`, ordered by the position, LIMIT $limit   (positioned pages)
--
-- `$limit` is the number of rows the runtime asks for, its page size plus one: the extra row tells it another page
-- follows. Every page statement is planned by the same planner, so each is advised and its seek is the key's index.
-- A relation parameter travels as one array per attribute (`unnest($i, $j, ...)`), the planner's `rowsArrays`.
--
-- The first slice lowers a root that is one match region; nested results, and a page over anything else, are refused
-- at the program's node (NotImplemented, GZ0090), never accepted. A plan or projection failure is the engine's defect
-- (an ICE naming the program).
--
-- An export's view body (SPINE section 16) comes from the same planner (`lowerExport`), so the exporter's SQL has one
-- source. Written against C-MAIN's L1 shells (Grizzle.Plan.Rel: problemOf, PlanInputs, OrderReq; Grizzle.Plan.Entry:
-- selectPlan, projectPlan, entryQuery, PlanEntry, Stmt; Grizzle.Program: Program, PageForm, PlannedStmt,
-- ProgramMeta) and next's Logical IR.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Sql
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Analysis.Index
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Select
import Grizzle.Plan.Rel
import Grizzle.Plan.Entry
import Grizzle.Program

%default total

------------------------------------------------------------------------------------------------------------------------
-- What every read lowering reads from the installation

||| The installation's planning context, built once by the pipeline: the internals schema's root (where the claim
||| accessors live), the index plan with its seeks, the atoms' size bounds, each planned index's spelled name, and the
||| catalogue half of the SQL naming.
public export
record ReadBase where
  constructor MkReadBase
  root : RootName
  {demands : List SeekDemand}
  planned : Planned demands
  sizes : AtomSizes
  indexIdent : Index -> QualIdent
  catalogue : CatalogRender

------------------------------------------------------------------------------------------------------------------------
-- A statement's parameters and its spelling

-- Each parameter's first `$n` (0-based), in order: a scalar takes one, a relation parameter one per attribute (the
-- order paramTypesOf states).
positions : Nat -> List ParamSpec -> List (ParamSpec, Nat)
positions _ [] = []
positions n (p@(ScalarParam _ _) :: ps) = (p, n) :: positions (S n) ps
positions n (p@(RowsParam _ hd) :: ps) = (p, n) :: positions (n + length hd.attributes) ps

scalarAt : String -> List (ParamSpec, Nat) -> Lookup Nat
scalarAt _ [] = Missing
scalarAt n ((ScalarParam m _, i) :: rest) = if n == m then Found i else scalarAt n rest
scalarAt n (_ :: rest) = scalarAt n rest

rowsAt : String -> List (ParamSpec, Nat) -> Lookup (Heading, Nat)
rowsAt _ [] = Missing
rowsAt n ((RowsParam m hd, i) :: rest) = if n == m then Found (hd, i) else rowsAt n rest
rowsAt n (_ :: rest) = rowsAt n rest

-- The statement half of a statement's naming over its parameters: a scalar parameter as its `$n` cast to its type, a
-- claim through its read-side accessor in the installation's internals schema, the transaction-time timestamp as the
-- transaction's start. A top-level statement reads no outer row; a column of one is spelled through its scope's alias.
spelling : ReadBase -> List ParamSpec -> StatementSpelling
spelling base ps = MkStatementSpelling column param claim (EFnCall (Catalog FnNow) [])
  where
    names : SqlNames
    names = base.catalogue.sqlNames
    slots : List (ParamSpec, Nat)
    slots = positions 0 ps
    column : Nat -> Nat -> SqlExpr NotNull
    column row attr = ECol (base.catalogue.catAlias row) (spell (FenceColumn (cast attr)))
    param : String -> ScalarTy -> SqlExpr NotNull
    param name ty = ECast (EParam (lookupOr 0 (scalarAt name slots))) (sqlTypeOf names ty)
    claim : String -> String -> ScalarTy -> Outcome (SqlExpr NotNull)
    claim claims field _ = case (userName claims, userName field) of
      (IsUserName c, IsUserName f) =>
        Done (EFnCall (Installed (spellIn (InternalsSchema base.root) (ClaimAccessor ReaderClaims c f))) [])
      _ => Internal (MkIce ("Lower.Read: claim " ++ claims ++ "." ++ field ++ " is not a name"))

-- A relation parameter's column arrays, for `unnest(...)`: each attribute's `$n`, cast to its array type.
arrays : ReadBase -> List ParamSpec -> String -> Heading -> List1 (SqlExpr NotNull)
arrays base ps name hd =
  let names = base.catalogue.sqlNames
      first = lookupOr 0 (map snd (rowsAt name (positions 0 ps)))
      col = \(i, a) => ECast (EParam (first + i)) (TyArray (sqlTypeOf names a.attributeTy))
  in case zip [0 .. length hd.attributes] hd.attributes of
       [] => ECast (EParam first) (TyArray (TyBuiltin TText)) ::: []
       (c :: cs) => col c ::: map col cs

inputsFor : ReadBase -> DeclPath -> List ParamSpec -> PlanInputs
inputsFor base path ps =
  MkPlanInputs path base.demands base.planned base.sizes (MkSqlRender base.catalogue (spelling base ps))
    base.indexIdent (arrays base ps) 0

------------------------------------------------------------------------------------------------------------------------
-- Planning one statement

refusalText : PlanRefusal -> String
refusalText (FenceUnbuilt _) = "a fence could not be built"
refusalText (ProblemMalformed _) = "the problem is malformed"
refusalText (RegionTooWide _ n) = "a region of " ++ show n ++ " relations"
refusalText (NoCompletePlan _) = "no complete plan"
refusalText (PlanInvalid _ _) = "the chosen plan does not match its query"
refusalText (FenceSqlCount a b) = "fence SQL count " ++ show a ++ " for " ++ show b ++ " fences"
refusalText (FormNotPlanned form) = form
refusalText RegionUnclosed = "the region is not closed"
refusalText (SeekNotPlanned n) = "seek " ++ show n ++ " was not planned"
refusalText TermUnspelled = "a term could not be spelled"

notImplemented : JsonPath -> String -> Outcome a
notImplemented at what = Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented what)) [])

refused : DeclPath -> JsonPath -> PlanRefusal -> Outcome a
refused _ at (FormNotPlanned form) = notImplemented at form
refused path _ why = Internal (MkIce ("Lower.Read: " ++ path.name ++ ": " ++ refusalText why))

-- A term planned over its parameters, for the declaration at `path` (`at` its node in the description).
entryOf : ReadBase -> DeclPath -> JsonPath -> (ps : List ParamSpec) -> (q : Rel [] [] h)
       -> Outcome (PlanEntry ps q (orderReqOf q) (rowsKindOf q))
entryOf base path at ps q = case problemOf (inputsFor base path ps) ps q of
  Left why => refused path at why
  Right problem => case selectPlan problem of
    Left why => refused path at why
    Right entry => Done entry

||| One statement of a read: its term planned over its parameters and projected.
plan : ReadBase -> (r : ReadIR) -> (ps : List ParamSpec) -> (q : Rel [] [] h)
    -> Outcome (Stmt ps q (orderReqOf q) (rowsKindOf q))
plan base r ps q = andThen (entryOf base r.readPath r.readAt ps q) projectPlan

planned : ReadBase -> (r : ReadIR) -> (ps : List ParamSpec) -> Rel [] [] h -> Outcome PlannedStmt
planned base r ps q = mapOutcome MkPlannedStmt (plan base r ps q)

||| An export's view body (SPINE section 16): the exporter's export definition, a closed term over no parameter,
||| planned and projected by the same planner as every read, so the exporter's side has one SQL source. C-DDL wraps
||| it as `CREATE VIEW <export>_g<n>` (named by its `catExport`) and grants SELECT to the consumer roles' read roles.
||| The view's advice comes back beside it: a view holds no advice of its own, so the export's recorded interface
||| carries these items (targets relative to the view query's top), and a consumer's Plan.Project re-roots them under
||| the import's `(SELECT * FROM <view> OFFSET 0) AS q_k` fence (C-PLAN's ruling).
export
lowerExport : ReadBase -> (path : DeclPath) -> (at : JsonPath) -> Rel [] [] h -> Outcome (SelectStmt, Advice)
lowerExport base path at q = andThen (entryOf base path at [] q) entryQuery

------------------------------------------------------------------------------------------------------------------------
-- Page terms

-- The parameters the page statements add after the read's own: each key column's cursor value, and the row count.
limitParam : ParamSpec
limitParam = ScalarParam "__limit" TyInt8

cursorName : Nat -> String
cursorName i = "__cursor_" ++ show i

positionName : String
positionName = "__position"

flip : Direction -> Direction
flip Asc = Desc
flip Desc = Asc

-- One key column of the page: its position in the heading, its type, its direction, and its term over the region's
-- atoms (the projection's term at that position).
record KeyCol (out : List Heading) where
  constructor MkKeyCol
  pos : Nat
  ty : ScalarTy
  dir : Direction
  term : Expr out ty

keyCols : JsonPath -> (hd : Heading) -> Proj out (attributes hd) -> List (Nat, Direction)
       -> Outcome (List (KeyCol out))
keyCols at hd proj = gatherAll one
  where
    one : (Nat, Direction) -> Outcome (KeyCol out)
    one (p, d) = case lookupColAt hd p of
      ColFound t (MkColIx _ _ prf) => Done (MkKeyCol p t d (projAt proj p prf))
      ColMissing => Internal (MkIce "Lower.Read: a page key names a position outside its heading")

compareTo : CmpOp -> (t : ScalarTy) -> Expr out t -> Expr out t -> Expr out TyBool
compareTo op t a b = EApply (FnCompare op t) (ArgCons a (ArgCons b ArgNil))

-- `k > c` for an ascending column after the cursor, `k < c` for a descending one; `backward` reverses both.
beyond : (backward : Bool) -> KeyCol out -> Expr out TyBool
beyond backward k =
  let ahead = case (k.dir, backward) of { (Asc, False) => CmpGt; (Desc, False) => CmpLt; (Asc, True) => CmpLt;
                                          (Desc, True) => CmpGt }
  in compareTo ahead k.ty k.term (EParam (cursorName k.pos) k.ty)

atCursor : KeyCol out -> Expr out TyBool
atCursor k = compareTo CmpEq k.ty k.term (EParam (cursorName k.pos) k.ty)

-- The lexicographic cursor predicate: OR over i of (k_1 = c_1 AND ... AND k_{i-1} = c_{i-1} AND k_i beyond c_i).
cursorPred : (backward : Bool) -> List1 (KeyCol out) -> Expr out TyBool
cursorPred backward (k ::: ks) = go [] k ks
  where
    arm : List (KeyCol out) -> KeyCol out -> Expr out TyBool
    arm eqs c = case map atCursor eqs of
      [] => beyond backward c
      (e :: es) => EAnd e (es ++ [beyond backward c])
    go : List (KeyCol out) -> KeyCol out -> List (KeyCol out) -> Expr out TyBool
    go eqs c [] = arm eqs c
    go eqs c (d :: ds) = EOr (arm eqs c) [go (eqs ++ [c]) d ds]

-- The page's statements over a root that is one match region, as terms with their parameters.
record PageTerms where
  constructor MkPageTerms
  firstTerm, afterTerm, lastTerm, beforeTerm : (ps : List ParamSpec ** h : Heading ** Rel [] [] h)

ordered : (hd : Heading) -> List (Nat, Direction) -> Rel [] [] hd -> Outcome (Rel [] [] hd)
ordered hd cols q =
  mapOutcome (\o => mkOrderLimit ExactOrder q o (LimitTo (EParam "__limit" TyInt8))) (orderByOf {cenv = []} hd cols)

pageTerms : ReadIR -> (cols : List (Nat, Direction)) -> Outcome PageTerms
pageTerms r cols = case readPlan r of
  MkNestedPlan root _ NoChildren => case root of
    Join hd atoms sel proj sob _ => andThen (keyCols r.readAt hd proj cols) (\ks =>
      case ks of
        [] => Internal (MkIce ("Lower.Read: " ++ r.readPath.name ++ ": a page with no key"))
        (k :: kr) =>
          let base = r.readParams
              cursors = map (\c => ScalarParam (cursorName c.pos) c.ty) (k :: kr)
              pagedPs = base ++ [limitParam]
              cursorPs = base ++ cursors ++ [limitParam]
              rev = map (\(p, d) => (p, flip d)) cols
              afterQ = mkJoin hd atoms (sel ++ [cursorPred False (k ::: kr)]) proj sob
              beforeQ = mkJoin hd atoms (sel ++ [cursorPred True (k ::: kr)]) proj sob
          in andThen (ordered hd cols root) (\f =>
               andThen (ordered hd cols afterQ) (\a =>
               andThen (ordered hd rev root) (\l =>
               mapOutcome (\b => MkPageTerms (pagedPs ** hd ** f) (cursorPs ** hd ** a) (pagedPs ** hd ** l)
                                              (cursorPs ** hd ** b))
                 (ordered hd rev beforeQ))))))
    _ => notImplemented r.readAt "a page over a term other than one match region"
  MkNestedPlan _ _ (Child _ _ _ _) => notImplemented r.readAt "nested results"

plannedTerm : ReadBase -> ReadIR -> (ps : List ParamSpec ** h : Heading ** Rel [] [] h) -> Outcome PlannedStmt
plannedTerm base r (ps ** _ ** q) = planned base r ps q

------------------------------------------------------------------------------------------------------------------------
-- Lowering

-- A positioned page: the root and `position >= $__position`, ordered by the position ascending, LIMIT $limit.
positioned : ReadBase -> ReadIR -> Nat -> Outcome PlannedStmt
positioned base r pos = case readPlan r of
  MkNestedPlan (Join hd atoms sel proj sob _) _ NoChildren => andThen (keyCols r.readAt hd proj [(pos, Asc)]) (\ks =>
    case ks of
      [k] =>
        let pred = compareTo CmpGe k.ty k.term (EParam positionName k.ty)
            q = mkJoin hd atoms (sel ++ [pred]) proj sob
        in andThen (ordered hd [(pos, Asc)] q) (\at =>
             planned base r (r.readParams ++ [ScalarParam positionName k.ty, limitParam]) at)
      _ => Internal (MkIce ("Lower.Read: " ++ r.readPath.name ++ ": a positioned page keys one column")))
  MkNestedPlan _ _ (Child _ _ _ _) => notImplemented r.readAt "nested results"
  MkNestedPlan _ _ NoChildren => notImplemented r.readAt "a page over a term other than one match region"

||| A read program: one planned statement, or a page's statements. Nested results are refused at the program's node.
export
lowerRead : ReadBase -> ProgramMeta -> (r : ReadIR) -> Outcome (Program (ReadLogical r))
lowerRead base meta r = case readPage r of
  Unpaged => case readPlan r of
    MkNestedPlan _ _ NoChildren =>
      mapOutcome (\s => ReadProgram meta s (readCardinality r)) (plan base r (readParams r) (readRootRel r))
    MkNestedPlan _ _ (Child _ _ _ _) => notImplemented r.readAt "nested results"
  Paged cols PageKeyset => andThen (pageTerms r cols) (\t =>
    andThen (plannedTerm base r t.firstTerm) (\f =>
    mapOutcome (\a => PageProgram meta (Keyset f a)) (plannedTerm base r t.afterTerm)))
  Paged cols PageBidirectional => andThen (pageTerms r cols) (\t =>
    andThen (plannedTerm base r t.firstTerm) (\f =>
    andThen (plannedTerm base r t.afterTerm) (\a =>
    andThen (plannedTerm base r t.lastTerm) (\l =>
    mapOutcome (\b => PageProgram meta (Bidirectional f a l b)) (plannedTerm base r t.beforeTerm)))))
  Paged ((pos, _) :: _) PagePositioned => mapOutcome (\at => PageProgram meta (Positioned at)) (positioned base r pos)
  Paged [] PagePositioned =>
    Internal (MkIce ("Lower.Read: " ++ r.readPath.name ++ ": a positioned page with no column"))
