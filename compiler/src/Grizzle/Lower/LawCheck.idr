||| The one derivation of a law no FOREIGN KEY checks (a set-wise inclusion, or a native one enforced at commit) as the
||| query of the rows that break it: the child's rows its side names whose paired columns meet no row the parent's side
||| names, an anti-join reading each side once, each side's selection stated where it has one, each pair by its readings
||| (a predecessor read as Plan.Catalogue's probes read it).
|||
||| A side that is a physical table (a base relation or a `Stored` derived relation) is read directly as its table; a
||| side that is a `Computed` or `Elided` derived relation (which holds no physical table or view in PostgreSQL) is
||| expanded from its logical IR definition over the physical base/stored tables it reads transitively (`LawSide`).
|||
||| A write function's commit probe holds such a law over the rows a write moved; a statement that writes rows another way
||| (the crossing's copy, a migration over populated tables) holds its rows to the law by this query (Ddl.Law's
||| LawCheck), refusing by the law's name.
module Grizzle.Lower.LawCheck

import Data.List
import Data.List1
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgText
import Grizzle.Desc.Ast
import Grizzle.Desc.Separator
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Sql
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Tuple
import Grizzle.Logical.Build
import Grizzle.Logical.Definitions
import Grizzle.Logical.SetWiseCheck
import Grizzle.Logical.DerivedCheck
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.ConstraintName
import Grizzle.Check.Schema.Predecessor
import Grizzle.Check.Schema.SetWise
import public Grizzle.Ddl.Law

%default total

-- A side's selection over its alias: none for every row, the typed conjunction otherwise.
sideSql : CatalogRender r -> SqlIdent -> (h : Heading r) -> SideRowsIR {r} h -> Outcome (List (SqlExpr 0 NotNull))
sideSql _ _ _ EveryRowIR = Done []
sideSql render alias h (SelectedIR tc) = mapOutcome (\e => [e]) (tupleCheckSqlOver render h (\i => Done (Grizzle.Sql.Ast.ECol alias i)) tc)

conjoined : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
conjoined e [] = e
conjoined e (x :: xs) = conjoined (EBinOp OpAnd e x) xs

disjoined : SqlExpr 0 NotNull -> List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
disjoined e [] = e
disjoined e (x :: xs) = disjoined (EBinOp OpOr e x) xs

isVectorBase : ScalarTy r -> Bool
isVectorBase (TyVector _ _) = True
isVectorBase _ = False

isVectorCol : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> Bool
isVectorCol s (TyRefinement d) = isVectorBase (refinementBaseTy s (MkDecl d))
isVectorCol _ t = isVectorBase t

-- Conditions joined by AND.
andAll : List Sql -> Sql
andAll [] = neutral
andAll (x :: xs) = foldl (\acc, y => acc <~> kw KAnd <~> y) x xs

-- A relation's column at a heading position the checker named: one of its columns, so a miss is an internal error.
columnAt : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Nat -> Outcome (Column s r)
columnAt s r i = case findFirst (\c => columnPos c == i) (neToList (columns s r)) of
  Found c => Done c
  Missing => Internal (MkIce InLowerProgram (PastItsEnd MColumn (SubjectRelation (declName (envOf s) r))))

-- One pair, as Plan.Catalogue's probes read it (readPaired, readGuards): the parent's column at the value the child's
-- reading gives it, and, where the child is read as its predecessor, the child above zero (a row whose value is 0 is no
-- tuple of the side). Both read as values: parent = child; both as predecessors: parent = child; the child's
-- predecessor alone: parent = child - 1; the parent's alone: parent = child + 1.
pairOf : (s : CheckedSchema) -> CatalogRender (rosterOf (envOf s)) -> (c, p : Decl (envOf s) KRelation) -> SqlIdent -> SqlIdent
      -> ProbePair -> Outcome (SqlExpr 0 NotNull, List (SqlExpr 0 NotNull))
pairOf s render c p ca pa pp =
  andThen (columnAt s c pp.childAt) (\cc =>
  andThen (columnAt s p pp.parentAt) (\pc =>
    let child = Grizzle.Sql.Ast.ECol ca (render.catAttribute (Authored (columnName s cc)))
        parent = Grizzle.Sql.Ast.ECol pa (render.catAttribute (Authored (columnName s pc)))
        one = Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 1) in
    andThen (sideExpr (columnType s cc) child pp.childRead) (\(ce, cGuards) =>
    andThen (sideExpr (columnType s pc) parent pp.parentRead) (\(pe, pGuards) =>
      let eq = case (pp.childRead, pp.parentRead) of
            (AsPredecessor, AsValue) => EBinOp OpEq pe (EBinOp OpSub ce one)
            (AsValue, AsPredecessor) => EBinOp OpEq pe (EBinOp OpAdd ce one)
            _ => EBinOp OpEq pe ce
          cond = foldl (EBinOp OpAnd) eq pGuards in
      Done (cond, cGuards)))))
  where
    sideExpr : ScalarTy (rosterOf (envOf s)) -> SqlExpr 0 NotNull -> SideRead -> Outcome (SqlExpr 0 NotNull, List (SqlExpr 0 NotNull))
    sideExpr _ x AsValue = Done (x, [])
    sideExpr _ x AsPredecessor = Done (x, [EBinOp OpGt x (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 0))])
    sideExpr ty x (AsSumField tg fl) =
      andThen (render.catSums.sumField ty x tg fl) (\v =>
      mapOutcome (\tagLit => (v, [EBinOp OpEq (render.catSums.sumTag x) tagLit])) (render.catSums.sumTagOf ty tg))

-- Whether a pair reads both its columns as their values.
byValue : ProbePair -> Bool
byValue pp = case (pp.childRead, pp.parentRead) of
  (AsValue, AsValue) => True
  _ => False

------------------------------------------------------------------------------------------------------------------------
-- Expanding non-stored (Computed / Elided) derived definitions to SQL subqueries
------------------------------------------------------------------------------------------------------------------------

-- A row in scope, mapping its heading column position to its SQL expression.
RowCols : Type
RowCols = Nat -> Outcome (SqlExpr 0 NotNull)

-- How an enclosing `Let` binding is read at `AtomLet`: as a closed CTE name, or an inline correlated lateral subquery.
data LetSource : Type where
  CteSource : SqlIdent -> LetSource
  InlineSource : SelectStmt 0 -> LetSource

aliasRow : CatalogRender r -> SqlIdent -> Heading r -> RowCols
aliasRow render al h i = case indexList i h.attributes of
  Found a => Done (Grizzle.Sql.Ast.ECol al (render.catAttribute a.attributeName))
  Missing => Internal (MkIce InLowerProgram (PastItsEnd MColumn WholeInstallation))

stmtSpelling : CatalogRender r -> List RowCols -> StatementSpelling r 0
stmtSpelling render rows = MkStmtSpelling col noScalar noRows noPage noClaim (Done (EFnCall (Catalog FnNow) []))
  where
    col : Nat -> Nat -> Outcome (SqlExpr 0 NotNull)
    col rIdx cIdx = case indexList rIdx rows of
      Found f => f cIdx
      Missing => Internal (MkIce InLowerProgram (PastItsEnd MRow WholeInstallation))
    noScalar : a -> ScalarTy r -> Outcome (SqlExpr 0 NotNull)
    noScalar _ _ = Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation)))
    noRows : ParamKey -> Heading r -> Outcome (RowsBound 0)
    noRows _ _ = Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation)))
    noPage : PageParam r -> Outcome (SqlExpr 0 NotNull)
    noPage _ = Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation)))
    noClaim : ClaimSpec r -> Outcome (SqlExpr 0 NotNull)
    noClaim _ = Internal (MkIce InLowerProgram (Missed (LookupMember MBinding WholeInstallation)))

whereOf : List (Conjunct 0) -> WhereClause 0
whereOf [] = NoWhere
whereOf (c :: cs) = WhereExpr (c ::: cs)

-- A 0-column truth/existence row (an existence test's inner side or a disjunction arm whose heading is empty) has no
-- attributes of its own; in SQL it projects `1 AS c__0`, matching Plan.Project's `AsPlanned` convention for 0-column
-- rows, so every SELECT, UNION arm, subquery and CTE holds a non-empty select list of uniform name and type (`int4`)
-- without changing set/bag multiplicity or existence semantics.
truthItem : SelectItem 0
truthItem = SelectExpr (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 1)) (Labelled (spell (FenceColumn 0)))

items1Of : List (SelectItem 0) -> List1 (SelectItem 0)
items1Of [] = truthItem ::: []
items1Of (x :: xs) = x ::: xs

aliasItems : CatalogRender r -> SqlIdent -> Heading r -> List1 (SelectItem 0)
aliasItems render al h =
  items1Of (map (\a => let c = render.catAttribute a.attributeName in SelectExpr (Grizzle.Sql.Ast.ECol al c) (Labelled c)) h.attributes)

projItems : {0 r : Roster} -> {0 ctx : List (Heading r)} -> CatalogRender r -> SqlRender r 0 -> (fs : List (Attribute r))
         -> Proj {r} ctx fs -> Outcome (List (SelectItem 0))
projItems _ _ [] ProjNil = Done []
projItems render rd (f :: fs) (ProjCons e rest) =
  andThen (exprSql rd e) (\eSql =>
  mapOutcome (SelectExpr eSql (Labelled (render.catAttribute f.attributeName)) ::) (projItems render rd fs rest))

latOf : Rel {r} renv cenv h -> LateralMode
latOf t = if maskIsEmpty (relMask t) then NonLateral else Lateral

-- A SelectStmt as a SelectCore for an arm of UNION: directly if plain single core, else wrapped as a subquery.
asCore : CatalogRender r -> Heading r -> LateralMode -> SelectStmt 0 -> Nat -> (SelectCore 0, Nat)
asCore _ _ _ (MkSelectStmt [] (BodySingle core) [] NoLimit NoOffset) next = (core, next)
asCore render h lat stmt next =
  let al = render.catAlias next in
  (MkSelectCore SelectAll (aliasItems render al h) [FromSubquery lat stmt al] NoWhere [] NoHaving, S next)

-- Constant rows (`AtomValues`) as `unnest(ARRAY[...], ...) AS alias(col1, ...)`. A 0-column heading carries one
-- `int4` constant per row under `c__0`, preserving exact row multiplicity (empty array for 0 rows, one `1` per row).
valuesFromItem : {0 r : Roster} -> CatalogRender r -> SqlIdent -> (h : Heading r) -> List (LitRow {r} (attributes h))
              -> Outcome (FromItem 0)
valuesFromItem render al h rows =
  andThen (gatherAll colArr (colsOf h.attributes rows)) (\arrs =>
    case arrs of
      [] =>
        let arr = EArray (TyBuiltin TInt4) (map (\_ => Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 1)) rows) in
        Done (FromUnnest (arr ::: []) al (FnCols [spell (FenceColumn 0)]))
      (x :: xs) =>
        let colIdents = map (\a => render.catAttribute a.attributeName) h.attributes
            tys = map attributeTy h.attributes
            unnested = FromUnnest (x ::: xs) al (FnCols colIdents) in
        if any isSetTy tys
          then case zipWith readBack colIdents tys of
            [] => Done unnested
            (i :: is) => Done (FromSubquery NonLateral
                           (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (i ::: is) [unnested] NoWhere [] NoHaving)) [] NoLimit OffsetFence)
                           al)
          else Done unnested)
  where
    isSetTy : ScalarTy r -> Bool
    isSetTy (TySet _) = True
    isSetTy _ = False
    readBack : SqlIdent -> ScalarTy r -> SelectItem 0
    readBack c t@(TySet _) = SelectExpr (ECast (ECol al c) (sqlTypeOf render.catSpell render.sqlNames t)) (Labelled c)
    readBack c _ = SelectExpr (ECol al c) (Labelled c)
    colsOf : (fs : List (Attribute r)) -> List (LitRow {r} fs) -> List (ScalarTy r, List Literal)
    colsOf [] _ = []
    colsOf (f :: fs) rs = (attributeTy f, map (\(LitCons l _) => l) rs) :: colsOf fs (map (\(LitCons _ rest) => rest) rs)
    colArr : (ScalarTy r, List Literal) -> Outcome (SqlExpr 0 NotNull)
    colArr (t@(TySet _), ls) =
      mapOutcome (\es => EArray (TyBuiltin TText) (map (\e => ECast e (TyBuiltin TText)) es))
        (gatherAll (sqlLit render.catSpell render.sqlNames t) ls)
    colArr (t, ls) = mapOutcome (EArray (sqlTypeOf render.catSpell render.sqlNames t)) (gatherAll (sqlLit render.catSpell render.sqlNames t) ls)

builtinCol : IdentName -> SqlIdent
builtinCol u = spell (attrColumn (Authored u))

oneIf : SqlExpr 0 NotNull -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
oneIf c x = ECase ((c, EArray (TyBuiltin TText) [x]) ::: []) (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitEmptyArray (TyBuiltin TText)))

placed : IdentName -> SqlExpr 0 NotNull -> SqlIdent -> FromItem 0
placed name arr a =
  FromRowsFrom ((SrfSeries, builtinCol atName) ::: [(SrfUnnest, builtinCol name)])
    [ ECast (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 0)) (TyBuiltin TInt8)
    , EBinOp OpSub (ECast (EFnCall (Catalog FnCardinality) [arr]) (TyBuiltin TInt8)) (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 1))
    , arr ] a

builtinFromItem : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 f : BuiltinFn r}
               -> CatalogRender r -> SqlRender r 0 -> SqlIdent -> Builtin {r} ctx f -> Outcome (FromItem 0)
builtinFromItem _ rd a (BRest t pre) =
  andThen (exprSql rd t) (\x =>
  mapOutcome (\s =>
    FromRowsFrom ((SrfUnnest, builtinCol restName) ::: [])
      [oneIf (EFnCall (Catalog FnStartsWith) [x, s])
             (EFnCall (Catalog FnSubstr) [x, EBinOp OpAdd (EFnCall (Catalog FnCharLength) [s]) (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 1))])] a)
    (exprSql rd pre))
builtinFromItem _ rd a (BSplit t sep) =
  let sepLit = Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitText (MkPgText sep.text (separatorNoNul sep)))
      emptyLit = Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitText (pgText "")) in
  mapOutcome (\x =>
    placed pieceName (ECase ((EBinOp OpEq x emptyLit, EArray (TyBuiltin TText) [emptyLit]) ::: [])
                            (EFnCall (Catalog FnStringToArray) [x, sepLit])) a)
    (exprSql rd t)
builtinFromItem _ rd a (BSplitLast t sep) =
  let sepLit = Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitText (MkPgText sep.text (separatorNoNul sep))) in
  mapOutcome (\x =>
    let i = EFnCall (Catalog FnStrpos) [EFnCall (Catalog FnReverse) [x], sepLit]
        len = EFnCall (Catalog FnCharLength) [x]
        found = EBinOp OpGt i (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 0)) in
    FromRowsFrom ((SrfUnnest, builtinCol afterName) ::: [(SrfUnnest, builtinCol beforeName)])
      [ oneIf found (EFnCall (Catalog FnSubstr) [x, EBinOp OpAdd (EBinOp OpSub len i) (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 2))])
      , oneIf found (EFnCall (Catalog FnSubstr) [x, Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 1), EBinOp OpSub len i]) ] a)
    (exprSql rd t)
builtinFromItem _ rd a (BTokens t) =
  let spaceLit = Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitText (pgText " ")) in
  mapOutcome (\x =>
    let collapsed = EFnCall (Catalog FnBtrim)
          [ EFnCall (Catalog FnRegexpReplace)
              [ x
              , Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitText (pgText "[\\t\\n\\r ]+"))
              , spaceLit
              , Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitText (pgText "g")) ]
          , spaceLit ] in
    placed tokenName (EFnCall (Catalog FnStringToArray) [collapsed, spaceLit]) a)
    (exprSql rd t)
builtinFromItem _ rd a (BSeries lo hi) =
  andThen (exprSql rd lo) (\x =>
  mapOutcome (\y => FromRowsFrom ((SrfSeries, builtinCol atName) ::: []) [x, y] a) (exprSql rd hi))
builtinFromItem render rd a (BSumArm cellTy cell _ _ tag _) =
  andThen (render.catSums.sumArmUnnest cellTy tag) (\u =>
  mapOutcome (\x => case u of
    ArmArray slot Nothing fs => FromUnnest (EFieldAccess x slot ::: []) a (FnCols (map field (neToList fs)))
    ArmArray slot (Just (code, tags, comp)) fs =>
      FromUnnest (ECase ((EBinOp OpEq (EFieldAccess x (spell (FenceColumn 0))) (ECast (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt code)) (TyNamed tags)), EFieldAccess x slot) ::: [])
                        (EArray (TyNamed comp) []) ::: []) a (FnCols (map field (neToList fs)))
    ArmTagOnly code tags =>
      FromUnnest (ECase ((EBinOp OpEq (EFieldAccess x (spell (FenceColumn 0))) (ECast (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt code)) (TyNamed tags)),
                          EArray (TyBuiltin TBool) [Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitBool True)]) ::: [])
                        (EArray (TyBuiltin TBool) []) ::: []) a (FnCols [spell (FenceColumn 0)]))
    (exprSql rd cell))
  where
    field : Name -> SqlIdent
    field n = case identName n.text of
      IsIdentName u => spell (UserColumn u)
      NotIdentName _ => spell (FenceColumn 0)

hasGroupKey : Grouping {r} ctx fs -> Bool
hasGroupKey GroupNil = False
hasGroupKey (GroupKey _ _) = True
hasGroupKey (GroupAgg _ _ _ rest) = hasGroupKey rest

-- Whether an ungrouped aggregation holds a mean, min or max (defined only over >= 1 input row, so HAVING count(*) > 0).
needsRows : Grouping {r} ctx fs -> Bool
needsRows GroupNil = False
needsRows (GroupKey _ rest) = needsRows rest
needsRows (GroupAgg Grizzle.Logical.Rel.AggCount _ _ rest) = needsRows rest
needsRows (GroupAgg Grizzle.Logical.Rel.AggSum _ _ rest) = needsRows rest
needsRows (GroupAgg _ _ _ _) = True

groupAggSql : Grizzle.Logical.Rel.AggFn -> SqlExpr 0 NotNull -> SqlExpr 0 NotNull
groupAggSql Grizzle.Logical.Rel.AggCount _ = EAggCountStar
groupAggSql Grizzle.Logical.Rel.AggSum x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggSum AggAll x [])
groupAggSql Grizzle.Logical.Rel.AggMean x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggAvg AggAll x [])
groupAggSql Grizzle.Logical.Rel.AggMin x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggMin AggAll x [])
groupAggSql Grizzle.Logical.Rel.AggMax x = EAggOfGroup (AggUnary Grizzle.Sql.Ast.AggMax AggAll x [])

scalarAggSql : (s : CheckedSchema) -> Grizzle.Logical.Rel.AggFn -> ScalarTy (rosterOf (envOf s)) -> SqlExpr 0 NotNull
            -> Outcome (SqlExpr 0 NotNull)
scalarAggSql _ Grizzle.Logical.Rel.AggCount _ _ = Done EAggCountStar
scalarAggSql s Grizzle.Logical.Rel.AggSum t x = case zeroTy t of
  Found bt => Done (ECoalesce (EAggNullable (AggUnary Grizzle.Sql.Ast.AggSum AggAll x [])) (ECast (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 0)) (TyBuiltin bt)))
  Missing => Internal (MkIce InLowerProgram (Unproduced ShapeNoRow WholeInstallation))
  where
    baseZero : ScalarTy (rosterOf (envOf s)) -> Lookup BuiltinType
    baseZero TyInt2 = Found TInt8
    baseZero TyInt4 = Found TInt8
    baseZero TyInt8 = Found TNumeric
    baseZero TyNatural = Found TNumeric
    baseZero (TyNumeric _) = Found TNumeric
    baseZero TyFloat4 = Found TFloat4
    baseZero TyFloat8 = Found TFloat8
    baseZero TyMoney = Found TMoney
    baseZero _ = Missing

    zeroTy : ScalarTy (rosterOf (envOf s)) -> Lookup BuiltinType
    zeroTy (TyRefinement d) = baseZero (refinementBaseTy s (MkDecl d))
    zeroTy ty = baseZero ty
scalarAggSql _ _ _ _ = Internal (MkIce InLowerProgram (Unproduced ShapeNoRow WholeInstallation))

groupItems : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> CatalogRender (rosterOf (envOf s))
          -> SqlRender (rosterOf (envOf s)) 0 -> Bool
          -> (fs : List (Attribute (rosterOf (envOf s)))) -> Grouping {r = rosterOf (envOf s)} ctx fs
          -> Outcome (List (SelectItem 0), List (SqlExpr 0 NotNull))
groupItems _ _ _ _ [] GroupNil = Done ([], [])
groupItems s render rd nonEmpty (f :: fs) (GroupKey e rest) =
  andThen (exprSql rd e) (\eSql =>
  mapOutcome (\(is, gs) => (SelectExpr eSql (Labelled (render.catAttribute f.attributeName)) :: is, eSql :: gs))
    (groupItems s render rd nonEmpty fs rest))
groupItems s render rd nonEmpty (f :: fs) (GroupAgg fn {a} e _ rest) =
  andThen (exprSql rd e) (\eSql =>
  andThen (if nonEmpty then Done (groupAggSql fn eSql) else scalarAggSql s fn a eSql) (\aggSql =>
  mapOutcome (\(is, gs) => (SelectExpr aggSql (Labelled (render.catAttribute f.attributeName)) :: is, gs))
    (groupItems s render rd nonEmpty fs rest)))

orderItemOf : {0 r : Roster} -> {0 ctx : List (Heading r)} -> SqlRender r 0 -> OrderKey {r} ctx -> Outcome (OrderItem 0)
orderItemOf rd (MkOrderKey e d) =
  mapOutcome (\eSql => MkOrderItem eSql (case d of { Grizzle.Logical.Rel.Asc => SortAsc; Grizzle.Logical.Rel.Desc => SortDesc })) (exprSql rd e)

limitOf : {0 r : Roster} -> {0 ctx : List (Heading r)} -> SqlRender r 0 -> Limit {r} ctx -> Outcome (LimitClause 0)
limitOf _ Unlimited = Done NoLimit
limitOf rd (LimitTo e) = mapOutcome LimitExpr (exprSql rd e)

headingVal : HeadingOf {r} h -> Heading r
headingVal (MkHeadingOf hd) = hd

atomsToFrom : (s : CheckedSchema) -> {0 renv : List (Heading (rosterOf (envOf s)))} -> {0 cenv : List (Heading (rosterOf (envOf s)))} -> {0 out : List (Heading (rosterOf (envOf s)))}
           -> CatalogRender (rosterOf (envOf s)) -> TotalMap QualName QualIdent -> JsonPath
           -> List LetSource -> List RowCols -> Nat -> Atoms {r = rosterOf (envOf s)} renv cenv out
           -> Outcome (List (FromItem 0), List RowCols, List QualIdent, Nat)
atomsToFrom _ _ _ _ _ rows next AtomsNil = Done ([], rows, [], next)
atomsToFrom s render importViews at lets rows next (AtomsSnoc rest atom) =
  andThen (atomsToFrom s render importViews at lets rows next rest) (\(froms1, rowEnv1, reads1, n1) =>
  let al = render.catAlias n1
      n2 = S n1 in
  andThen (oneAtom al atom) (\(item, rowFn, reads2) =>
    Done (froms1 ++ [item], rowFn :: rowEnv1, reads1 ++ reads2, n2)))
  where
    oneAtom : {0 renv', cenv' : List (Heading (rosterOf (envOf s)))} -> {0 ah : Heading (rosterOf (envOf s))}
           -> SqlIdent -> Atom {r = rosterOf (envOf s)} renv' cenv' ah -> Outcome (FromItem 0, RowCols, List QualIdent)
    oneAtom al (AtomRel (MkRelRef q ah _ _)) = case relationNamed s q of
      Found rel => case definition s rel of
        ImportedFrom _ => case lookupMap q importViews of
          Found v => Done (FromTable (Named v) al, aliasRow render al ah, [v])
          Missing => Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented ConstraintSideOverImported)))
        _ => let t = render.catTable q in
             Done (FromTable (Named t) al, aliasRow render al ah, [t])
      Missing => Internal (MkIce InLowerProgram (Missed (LookupDecl (MkDeclPath DeclRelation q))))
    oneAtom _ (AtomDerived (MkDerivedRef q _ _)) =
      Internal (MkIce InLowerProgram (Missed (LookupDecl (MkDeclPath DeclRelation q))))
    oneAtom al (AtomLet ah ix) = case indexList (letPos ix) lets of
      Found (CteSource cteName) => Done (FromCte cteName al, aliasRow render al ah, [])
      Found (InlineSource q) => Done (FromSubquery Lateral q al, aliasRow render al ah, [])
      Missing => Internal (MkIce InLowerProgram (PastItsEnd MRow WholeInstallation))
    oneAtom al (AtomValues ah vrows) =
      mapOutcome (\item => (item, aliasRow render al ah, [])) (valuesFromItem render al ah vrows)
    oneAtom _ (AtomRows _ _) =
      Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation)))
    oneAtom _ (AtomCall fn _ _) =
      Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented (CallRead fn))))
atomsToFrom s render importViews at lets rows next (AtomsBuiltin rest b _) =
  andThen (atomsToFrom s render importViews at lets rows next rest) (\(froms1, rowEnv1, reads1, n1) =>
  let bh = headingVal (builtinHeadingOf b)
      al = render.catAlias n1
      rd = MkSqlRender render (stmtSpelling render rowEnv1) in
  mapOutcome (\item => (froms1 ++ [item], aliasRow render al bh :: rowEnv1, reads1, S n1))
    (builtinFromItem render rd al b))

mutual
  -- Lower a closed or correlated logical `Rel` (with all `AtomDerived` already bound via `bindDerivedReads`) into a
  -- SQL `SelectStmt 0`, collecting the exact list of physical tables (and consumer law barrier views) read.
  relToSelect : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
             -> CatalogRender (rosterOf (envOf s)) -> TotalMap QualName QualIdent -> JsonPath
             -> List LetSource -> List RowCols -> Nat -> Rel {r = rosterOf (envOf s)} renv cenv h
             -> Outcome (SelectStmt 0, List QualIdent, Nat)
  relToSelect s render importViews at lets rows next (Join hd atoms sel p sb _) =
    andThen (atomsToFrom s render importViews at lets rows next atoms) (\(froms, rowEnv, reads, n1) =>
    let rd = MkSqlRender render (stmtSpelling render rowEnv)
        distinct = case (sb, froms) of
          (SetHead, _ :: _) => SelectDistinctAll
          _ => SelectAll in
    andThen (gatherAll (exprSql rd) sel) (\selSql =>
    mapOutcome (\ps =>
      (MkSelectStmt [] (BodySingle (MkSelectCore distinct (items1Of ps) froms (whereOf (map Holds selSql)) [] NoHaving)) [] NoLimit NoOffset, reads, n1))
      (projItems render rd hd.attributes p)))
  relToSelect s render importViews at lets rows next (GroupBy hd input g _) =
    case headingOfRel input of
      MkHeadingOf lh =>
        andThen (relToSelect s render importViews at lets rows next input) (\(inStmt, reads, n1) =>
        let al = render.catAlias n1
            rd = MkSqlRender render (stmtSpelling render (aliasRow render al lh :: rows))
            keyed = hasGroupKey g
            nonEmpty = keyed || needsRows g in
        mapOutcome (\(selItems, grpExprs) =>
          let having =
                if keyed then NoHaving
                else if nonEmpty then HavingExpr (EBinOp OpGt EAggCountStar (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 0)))
                else case selItems of
                  [] => HavingExpr (EBinOp OpGte EAggCountStar (Grizzle.Sql.Ast.ELit (Grizzle.Sql.Ast.LitInt 0)))
                  (_ :: _) => NoHaving in
          (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (items1Of selItems) [FromSubquery (latOf input) inStmt al] NoWhere grpExprs having)) [] NoLimit NoOffset, reads, S n1))
          (groupItems s render rd nonEmpty hd.attributes g))
  relToSelect s render importViews at lets rows next (OrderLimit input spec _) =
    case headingOfRel input of
      MkHeadingOf ih =>
        andThen (relToSelect s render importViews at lets rows next input) (\(inStmt, reads, n1) =>
        let al = render.catAlias n1
            ordRd = MkSqlRender render (stmtSpelling render (aliasRow render al ih :: rows))
            limRd = MkSqlRender render (stmtSpelling render rows)
            MkOrderBy k0 ks = specOrder spec in
        andThen (gatherAll (orderItemOf ordRd) (k0 :: ks)) (\ordItems =>
        mapOutcome (\lim =>
          (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (aliasItems render al ih) [FromSubquery (latOf input) inStmt al] NoWhere [] NoHaving)) ordItems lim NoOffset, reads, S n1))
          (limitOf limRd (specLimit spec))))
  relToSelect s render importViews at lets rows next (FacetUnion a b rest _) =
    case headingOfRel a of
      MkHeadingOf uh =>
        andThen (relToSelect s render importViews at lets rows next a) (\(sa, ra, n1) =>
        let (ca, n2) = asCore render uh (latOf a) sa n1 in
        andThen (relToSelect s render importViews at lets rows n2 b) (\(sb, rb, n3) =>
        let (cb, n4) = asCore render uh (latOf b) sb n3 in
        mapOutcome (\(cs, rRest, n5) =>
          (MkSelectStmt [] (BodyUnion UnionDistinct ca (cb ::: cs)) [] NoLimit NoOffset, ra ++ rb ++ rRest, n5))
          (armsToCores s render importViews at uh lets rows n4 rest)))
  relToSelect _ _ _ at _ _ _ (Fix _ _ _) =
    Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented RecursiveRulePlanned)))
  relToSelect s render importViews at lets rows next (Let bound body _) =
    andThen (relToSelect s render importViews at lets rows next bound) (\(bStmt, bReads, n1) =>
      if maskIsEmpty (relMask bound)
        then
          let cteName = render.catAlias n1 in
          mapOutcome (\(MkSelectStmt ctes b os l o, yReads, n2) =>
            (MkSelectStmt (MkCte cteName [] CteDefault (BodySelect bStmt) :: ctes) b os l o, bReads ++ yReads, n2))
            (relToSelect s render importViews at (CteSource cteName :: lets) rows (S n1) body)
        else
          mapOutcome (\(yStmt, yReads, n2) => (yStmt, bReads ++ yReads, n2))
            (relToSelect s render importViews at (InlineSource bStmt :: lets) rows n1 body))
  relToSelect s render importViews at lets rows next (DJoin _ left right out _) =
    case (headingOfRel left, headingOfRel right) of
      (MkHeadingOf lh, MkHeadingOf rh) =>
        andThen (relToSelect s render importViews at lets rows next left) (\(lStmt, lReads, n1) =>
        let la = render.catAlias n1
            rowsL = aliasRow render la lh :: rows in
        andThen (relToSelect s render importViews at lets rowsL (S n1) right) (\(rStmt, rReads, n2) =>
        let lFrom = FromSubquery (latOf left) lStmt la in
        case out of
          SemiOut =>
            Done (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (aliasItems render la lh) [lFrom] (WhereExpr (ExistsIn rStmt ::: [])) [] NoHaving)) [] NoLimit NoOffset, lReads ++ rReads, n2)
          AntiOut =>
            Done (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (aliasItems render la lh) [lFrom] (WhereExpr (NotExistsIn rStmt ::: [])) [] NoHaving)) [] NoLimit NoOffset, lReads ++ rReads, n2)
          InnerOut hd p =>
            let ra = render.catAlias n2
                rowsLR = aliasRow render ra rh :: rowsL
                rd = MkSqlRender render (stmtSpelling render rowsLR) in
            mapOutcome (\ps =>
              (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (items1Of ps) [lFrom, FromSubquery Lateral rStmt ra] NoWhere [] NoHaving)) [] NoLimit NoOffset, lReads ++ rReads, S n2))
              (projItems render rd hd.attributes p)
          MarkOut hd p =>
            let ma = render.catAlias n2
                markCol = spell (FenceColumn 0)
                markStmt = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectTerm (ItemMark rStmt) (Labelled markCol) ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset
                markRowCols : RowCols
                markRowCols Z = Done (Grizzle.Sql.Ast.ECol ma markCol)
                markRowCols (S _) = Internal (MkIce InLowerProgram (PastItsEnd MColumn WholeInstallation))
                rowsML = markRowCols :: rowsL
                rd = MkSqlRender render (stmtSpelling render rowsML) in
            mapOutcome (\ps =>
              (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (items1Of ps) [lFrom, FromSubquery Lateral markStmt ma] NoWhere [] NoHaving)) [] NoLimit NoOffset, lReads ++ rReads, S n2))
              (projItems render rd hd.attributes p)))

  armsToCores : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
             -> CatalogRender (rosterOf (envOf s)) -> TotalMap QualName QualIdent -> JsonPath -> Heading (rosterOf (envOf s))
             -> List LetSource -> List RowCols -> Nat -> List (Rel {r = rosterOf (envOf s)} renv cenv h)
             -> Outcome (List (SelectCore 0), List QualIdent, Nat)
  armsToCores _ _ _ _ _ _ _ next [] = Done ([], [], next)
  armsToCores s render importViews at uh lets rows next (x :: xs) =
    andThen (relToSelect s render importViews at lets rows next x) (\(sx, rx, n1) =>
    let (cx, n2) = asCore render uh (latOf x) sx n1 in
    mapOutcome (\(cxs, rxs, n3) => (cx :: cxs, rx ++ rxs, n3))
      (armsToCores s render importViews at uh lets rows n2 xs))

------------------------------------------------------------------------------------------------------------------------
-- Relational-algebra vacuity witness (when empty physical tables prove a query empty)
------------------------------------------------------------------------------------------------------------------------

atomVacuity : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 ah : Heading (rosterOf (envOf s))}
           -> CatalogRender (rosterOf (envOf s)) -> Atom {r = rosterOf (envOf s)} renv cenv ah -> LawVacuity
atomVacuity s render (AtomRel (MkRelRef q _ _ _)) = case relationNamed s q of
  Found rel => case definition s rel of
    ImportedFrom _ => NeverVacuous
    _ => VacuousTable (render.catTable q)
  Missing => NeverVacuous
atomVacuity _ _ (AtomLet _ ix) = VacuousVar (letPos ix)
atomVacuity _ _ (AtomDerived _) = NeverVacuous
atomVacuity _ _ (AtomValues _ _) = NeverVacuous
atomVacuity _ _ (AtomRows _ _) = NeverVacuous
atomVacuity _ _ (AtomCall _ _ _) = NeverVacuous

atomsVacuity : (s : CheckedSchema) -> {0 renv, cenv, out : List (Heading (rosterOf (envOf s)))}
            -> CatalogRender (rosterOf (envOf s)) -> Atoms {r = rosterOf (envOf s)} renv cenv out -> LawVacuity
atomsVacuity _ _ AtomsNil = NeverVacuous
atomsVacuity s render (AtomsSnoc rest atom) = vacuousEither (atomsVacuity s render rest) (atomVacuity s render atom)
atomsVacuity s render (AtomsBuiltin rest _ _) = atomsVacuity s render rest

mutual
  -- Pure relational-algebra vacuity witness over a closed or correlated logical `Rel` (with all `AtomDerived`
  -- already bound via `bindDerivedReads`):
  -- - `Join`: conjunctive over its positive atoms (`∅ ⋈ R = ∅`); `AtomsNil` and `AtomValues` alone yield `NeverVacuous`.
  -- - `GroupBy`: grouped aggregation (`hasGroupKey g = True`) emits 0 rows on empty input; ungrouped aggregation
  --   (`hasGroupKey g = False`, e.g. `COUNT(*)`, `SUM`) can still emit 1 row on empty input, so `NeverVacuous`.
  -- - `OrderLimit`: preserves input vacuity (`ORDER BY` / `LIMIT` never creates rows from empty input).
  -- - `FacetUnion`: disjunctive (`vacuousBoth`): empty ONLY when every union arm is empty.
  -- - `Fix`: conservatively `NeverVacuous`.
  -- - `Let`: binds `bound`'s vacuity at de Bruijn index 0 for `body` (`vacuousLet`), preserving DAG sharing.
  -- - `DJoin`: `DSemi` (`EXISTS`) and `DInner` (`LATERAL`) are conjunctive (`vacuousEither`); `DAnti` (`NOT EXISTS`)
  --   and `DMark` (boolean existence mark, always 1 row per left row) preserve `left`'s vacuity alone.
  relVacuity : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
            -> CatalogRender (rosterOf (envOf s)) -> Rel {r = rosterOf (envOf s)} renv cenv h -> LawVacuity
  relVacuity s render (Join _ atoms _ _ _ _) = atomsVacuity s render atoms
  relVacuity s render (GroupBy _ input g _) = if hasGroupKey g then relVacuity s render input else NeverVacuous
  relVacuity s render (OrderLimit input _ _) = relVacuity s render input
  relVacuity s render (FacetUnion a b rest _) =
    relVacuityList s render (vacuousBoth (relVacuity s render a) (relVacuity s render b)) rest
  relVacuity _ _ (Fix _ _ _) = NeverVacuous
  relVacuity s render (Let bound body _) = vacuousLet (relVacuity s render bound) (relVacuity s render body)
  relVacuity s render (DJoin DSemi left right _ _) = vacuousEither (relVacuity s render left) (relVacuity s render right)
  relVacuity s render (DJoin DInner left right _ _) = vacuousEither (relVacuity s render left) (relVacuity s render right)
  relVacuity s render (DJoin DAnti left _ _ _) = relVacuity s render left
  relVacuity s render (DJoin DMark left _ _ _) = relVacuity s render left

  relVacuityList : (s : CheckedSchema) -> {0 renv, cenv : List (Heading (rosterOf (envOf s)))} -> {0 h : Heading (rosterOf (envOf s))}
                -> CatalogRender (rosterOf (envOf s)) -> LawVacuity
                -> List (Rel {r = rosterOf (envOf s)} renv cenv h) -> LawVacuity
  relVacuityList _ _ acc [] = acc
  relVacuityList s render acc (x :: xs) = relVacuityList s render (vacuousBoth acc (relVacuity s render x)) xs

------------------------------------------------------------------------------------------------------------------------
-- Law side resolution and check construction
------------------------------------------------------------------------------------------------------------------------

-- Whether a relation is backed by a physical table in PostgreSQL (base relation or Stored derived relation).
isPhysicalRel : (ls : LogicalSet) -> Decl (envOf (schemaOf ls)) KRelation -> Bool
isPhysicalRel ls r =
  case definition (schemaOf ls) r of
    DerivedBody _ => isStored (storagePlanOf ls) (declName (envOf (schemaOf ls)) r)
    ImportedFrom _ => False
    BaseInsertOnly _ => True
    BaseMutable _ _ => True

-- One lowered side of a law check: its `LawSide`, its SQL FROM fragment under `alias`, its relational-algebra
-- vacuity witness, and the next free alias number.
record LoweredSide where
  constructor MkLoweredSide
  side : LawSide
  fromSql : Sql
  vacuity : LawVacuity
  nextAlias : Nat

lowerSide : (ls : LogicalSet) -> Definitions (SetRoster ls) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent -> JsonPath
         -> (r : Decl (envOf (schemaOf ls)) KRelation) -> SqlIdent -> Nat -> Outcome LoweredSide
lowerSide ls defs render importViews at r alias next =
  let q = declName (envOf (schemaOf ls)) r
      t = render.catTable q in
  case definition (schemaOf ls) r of
    DerivedBody _ => case storageOf (storagePlanOf ls) q of
      Found (Stored _) => Done (MkLoweredSide (PhysicalSide t) (qual t <~> ident alias) (VacuousTable t) next)
      Found (Computed _) => derivedFrom q t
      Found (Elided _) => derivedFrom q t
      Missing => Internal (MkIce InLowerProgram (Disagreed StorageUndecided (SubjectDecl (declPath (envOf (schemaOf ls)) r))))
    ImportedFrom _ => case lookupMap q importViews of
      Found v => Done (MkLoweredSide (PhysicalSide v) (qual v <~> ident alias) NeverVacuous next)
      Missing => Refused (neSingleton (MkRefusal (InDescription at) (NotImplemented ConstraintSideOverImported)))
    BaseInsertOnly _ => Done (MkLoweredSide (PhysicalSide t) (qual t <~> ident alias) (VacuousTable t) next)
    BaseMutable _ _ => Done (MkLoweredSide (PhysicalSide t) (qual t <~> ident alias) (VacuousTable t) next)
  where
    derivedFrom : QualName -> QualIdent -> Outcome LoweredSide
    derivedFrom q t = case lookupMap q defs of
      Found def =>
        let expanded = bindDerivedReads defs def.defBody in
        andThen (relToSelect (schemaOf ls) render importViews at [] [] next expanded) (\(stmt, reads, next') =>
          Done (MkLoweredSide (DerivedSide t (nub reads)) (parens (selectSql stmt) <~> kw KAs <~> ident alias)
                              (relVacuity (schemaOf ls) render expanded) next'))
      Missing => Internal (MkIce InLowerProgram (Missed (LookupDecl (declPath (envOf (schemaOf ls)) r))))

-- One law's check, its sides typed (a native inclusion's both name every row) and each side resolved to either its
-- physical table, imported law barrier view, or expanded derived definition.
checkOf : (ls : LogicalSet) -> Definitions (SetRoster ls) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent
       -> SetWiseCheck (schemaOf ls) -> Outcome LawCheck
checkOf ls defs render importViews k =
  let c = checkChild k
      p = checkParent k
      at = declAt (envOf (schemaOf ls)) (checkPath k)
      ca = render.catAlias 0
      -- A law of a physical relation into itself whose pairs hold its whole primary key, each key column paired with
      -- itself by value, can only be met by the row itself: it is a condition on each row alone (Subject[digest, ran]
      -- in Subject[digest, runsHeld]), read in one scan, never a join of the relation to itself along its key.
      onOwnKey = isPhysicalRel ls c
                 && declName (envOf (schemaOf ls)) c == declName (envOf (schemaOf ls)) p
                 && all (\kc => any (\pp => pp.childAt == columnPos kc && pp.parentAt == columnPos kc && byValue pp)
                                     (neToList (probePairs k)))
                        (neToList (primaryKey (schemaOf ls) c))
      pa = if onOwnKey then ca else render.catAlias 1
      typed = case inclusionSides ls (declPath (envOf (schemaOf ls)) (checkPath k)) (checkLaw k) of
                Found t => t
                Missing => MkInclusionSidesIR (heading (envOf (schemaOf ls)) c) EveryRowIR (heading (envOf (schemaOf ls)) p) EveryRowIR in
  andThen (lowerSide ls defs render importViews at c ca 2) (\lc =>
  andThen (if onOwnKey then Done lc else lowerSide ls defs render importViews at p pa lc.nextAlias) (\lp =>
  andThen (constraintIdent (schemaOf ls) (checkPath k)) (\name =>
  andThen (gatherAll (pairOf (schemaOf ls) render c p ca pa) (neToList (probePairs k))) (\pairs =>
  andThen (sideSql render ca typed.childHeading typed.childRows) (\childSel =>
  andThen (sideSql render pa typed.parentHeading typed.parentRows) (\parentSel =>
    case map fst pairs of
      [] => Internal (MkIce InLowerProgram (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (checkPath k)))))
      (q :: qs) =>
        let held = exprOf (conjoined q (qs ++ parentSel))
            met = kws [KSelect, KFrom] <~> lp.fromSql <~> kw KWhere <~> held
            unmet = if onOwnKey then kw KNot <~> parens held else kws [KNot, KExists] <~> parens met
            broken = andAll (map exprOf (childSel ++ concatMap snd pairs) ++ [unmet])
            rows = kw KSelect <~> ident ca <+> pu PDot <+> pu PStar <~> kw KFrom <~> lc.fromSql <~> kw KWhere <~> broken
            anyBroken = kw KSelect <~> kw KExists <~> parens (kws [KSelect, KFrom] <~> lc.fromSql <~> kw KWhere <~> broken) in
        Done (MkLawCheck name lc.side lp.side anyBroken rows Missing lc.vacuity)))))))

-- One probed tuple constraint over a derived relation (Check.Catalogue's ProbedTupleOf, Logical.DerivedCheck's
-- derivedTupleChecks): neither Computed/Elided nor Stored derived relations carry a PostgreSQL table CHECK for it,
-- so migrations over populated tables and crossings check that no row of the derived relation breaks its predicate.
derivedTupleCheckOf : (ls : LogicalSet) -> Definitions (SetRoster ls) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent
                   -> DerivedTupleCheck (schemaOf ls) -> Outcome LawCheck
derivedTupleCheckOf ls defs render importViews dc =
  let k = tupleCheckPath dc
      at = declAt (envOf (schemaOf ls)) k
      ca = render.catAlias 0 in
  andThen (lowerSide ls defs render importViews at (tupleCheckRelation dc) ca 1) (\lc =>
  andThen (constraintIdent (schemaOf ls) k) (\name =>
  mapOutcome (\pred =>
    let broken = kw KNot <~> parens (exprOf {p = 0} pred)
        rows = kw KSelect <~> ident ca <+> pu PDot <+> pu PStar <~> kw KFrom <~> lc.fromSql <~> kw KWhere <~> broken
        anyBroken = kw KSelect <~> kw KExists <~> parens (kws [KSelect, KFrom] <~> lc.fromSql <~> kw KWhere <~> broken) in
    MkLawCheck name lc.side lc.side anyBroken rows Missing lc.vacuity)
    (tupleCheckSqlOver render (heading (envOf (schemaOf ls)) (tupleCheckRelation dc)) (\i => Done (Grizzle.Sql.Ast.ECol ca i)) (tupleCheckOf dc))))

-- One commit-time tuple constraint over a base relation reading an accumulated column (Check.Catalogue's
-- AccumulatedTupleOf, Logical.DerivedCheck's accumulatedTupleChecks): no PostgreSQL table CHECK holds it, so migrations
-- over populated tables and crossings check that no existing row breaks its predicate. Also records the exact
-- `RowCheck` `StoredConstraint` that `Ddl.Objects` would store for the same predicate, so migrating from a snapshot
-- whose table already enforces that exact valid CHECK constraint needs no redundant row scan.
accumulatedTupleCheckOf : (ls : LogicalSet) -> Definitions (SetRoster ls) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent
                       -> AccumulatedTupleCheck (schemaOf ls) -> Outcome LawCheck
accumulatedTupleCheckOf ls defs render importViews ac =
  let k = accTuplePath ac
      at = declAt (envOf (schemaOf ls)) k
      ca = render.catAlias 0 in
  andThen (lowerSide ls defs render importViews at (accTupleRelation ac) ca 1) (\lc =>
  andThen (constraintIdent (schemaOf ls) k) (\name =>
  andThen (tupleCheckSql render (heading (envOf (schemaOf ls)) (accTupleRelation ac)) (accTupleCheckOf ac)) (\rowPred =>
  mapOutcome (\pred =>
    let broken = kw KNot <~> parens (exprOf {p = 0} pred)
        rows = kw KSelect <~> ident ca <+> pu PDot <+> pu PStar <~> kw KFrom <~> lc.fromSql <~> kw KWhere <~> broken
        anyBroken = kw KSelect <~> kw KExists <~> parens (kws [KSelect, KFrom] <~> lc.fromSql <~> kw KWhere <~> broken)
        eqCheck = case lc.side of
          PhysicalSide tq => Found (tq, storedConstraint (RowCheck name rowPred))
          DerivedSide _ _ => Missing in
    MkLawCheck name lc.side lc.side anyBroken rows eqCheck lc.vacuity)
    (tupleCheckSqlOver render (heading (envOf (schemaOf ls)) (accTupleRelation ac)) (\i => Done (Grizzle.Sql.Ast.ECol ca i)) (accTupleCheckOf ac)))))

-- One probed key over a derived relation (OwnKey KeyedByProbe or DeclaredKey ProbedKeyOf, Logical.DerivedCheck's
-- derivedKeyChecks): two rows of the derived relation agreeing on every key column and differing on at least one
-- non-key column break the key. A key covering every attribute of the heading cannot be broken by a set.
derivedKeyCheckOf : (ls : LogicalSet) -> Definitions (SetRoster ls) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent
                 -> DerivedKeyCheck (schemaOf ls) -> Outcome (List LawCheck)
derivedKeyCheckOf ls defs render importViews dk =
  let kpos = neToList (keyCheckPositions dk)
      nonKeys = filter (\c => not (elem (columnPos c) kpos)) (neToList (columns (schemaOf ls) (keyCheckRelation dk)))
      at = case keyCheckKey dk of
             OwnKey => declAt (envOf (schemaOf ls)) (keyCheckRelation dk)
             DeclaredKey k _ => declAt (envOf (schemaOf ls)) k
      ca = render.catAlias 0
      pa = render.catAlias 1 in
  case nonKeys of
    [] => Done []
    (nk0 :: nks) =>
      andThen (lowerSide ls defs render importViews at (keyCheckRelation dk) ca 2) (\lc =>
      andThen (lowerSide ls defs render importViews at (keyCheckRelation dk) pa lc.nextAlias) (\lp =>
      andThen (case keyCheckKey dk of
                 OwnKey => primaryKeyOf (schemaOf ls) (keyCheckRelation dk)
                 DeclaredKey k _ => constraintIdent (schemaOf ls) k) (\name =>
      andThen (gatherAll (columnAt (schemaOf ls) (keyCheckRelation dk)) kpos) (\kcs =>
        case map (eqCol ca pa) kcs of
          [] => Internal (MkIce InLowerProgram (PastItsEnd MColumn (SubjectRelation (declName (envOf (schemaOf ls)) (keyCheckRelation dk)))))
          (e0 :: es) =>
            let keyEq = conjoined e0 es
                anyDiff = disjoined (neqCol ca pa nk0) (map (neqCol ca pa) nks)
                clash = EBinOp OpAnd keyEq anyDiff
                other = kws [KSelect, KFrom] <~> lp.fromSql <~> kw KWhere <~> exprOf clash
                broken = kw KExists <~> parens other
                rows = kw KSelect <~> ident ca <+> pu PDot <+> pu PStar <~> kw KFrom <~> lc.fromSql <~> kw KWhere <~> broken
                anyBroken = kw KSelect <~> kw KExists <~> parens (kws [KSelect, KFrom] <~> lc.fromSql <~> kw KWhere <~> broken) in
            Done [MkLawCheck name lc.side lp.side anyBroken rows Missing lc.vacuity]))))
  where
    colIdentOf : Column (schemaOf ls) (keyCheckRelation dk) -> SqlIdent
    colIdentOf c = render.catAttribute (Authored (columnName (schemaOf ls) c))

    eqCol : SqlIdent -> SqlIdent -> Column (schemaOf ls) (keyCheckRelation dk) -> SqlExpr 0 NotNull
    eqCol a b c =
      let cn = colIdentOf c
          op = if isVectorCol (schemaOf ls) (columnType (schemaOf ls) c) then OpVectorEq else OpEq in
      EBinOp op (Grizzle.Sql.Ast.ECol a cn) (Grizzle.Sql.Ast.ECol b cn)

    neqCol : SqlIdent -> SqlIdent -> Column (schemaOf ls) (keyCheckRelation dk) -> SqlExpr 0 NotNull
    neqCol a b c =
      let cn = colIdentOf c
          op = if isVectorCol (schemaOf ls) (columnType (schemaOf ls) c) then OpVectorNeq else OpNeq in
      EBinOp op (Grizzle.Sql.Ast.ECol a cn) (Grizzle.Sql.Ast.ECol b cn)

-- One denial constraint (Check.Catalogue's DenialOf, Logical.Build's denialsIR): its violation query must return no
-- rows, so migrations over populated tables and crossings check that no existing violation row exists.
denialCheckOf : (ls : LogicalSet) -> Definitions (SetRoster ls) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent
             -> DenialIR (schemaOf ls) -> Outcome LawCheck
denialCheckOf ls defs render importViews dc =
  let k = dc.denialDecl
      q = declName (envOf (schemaOf ls)) k
      at = declAt (envOf (schemaOf ls)) k
      ca = render.catAlias 0
      expanded = bindDerivedReads defs dc.denialBody in
  andThen (relToSelect (schemaOf ls) render importViews at [] [] 1 expanded) (\(stmt, reads, _) =>
  mapOutcome (\name =>
    let fromSql = parens (selectSql stmt) <~> kw KAs <~> ident ca
        side = DerivedSide (render.catTable q) (nub reads)
        rows = kw KSelect <~> ident ca <+> pu PDot <+> pu PStar <~> kw KFrom <~> fromSql
        anyBroken = kw KSelect <~> kw KExists <~> parens (kws [KSelect, KFrom] <~> fromSql) in
    MkLawCheck name side side anyBroken rows Missing (relVacuity (schemaOf ls) render expanded))
    (constraintIdent (schemaOf ls) k))

||| Every law of the installation no native FOREIGN KEY, table CHECK, or unique index holds, each as its check:
||| every set-wise / at-commit inclusion (Logical.SetWiseCheck.setWiseChecks), every probed tuple constraint over a
||| derived relation (Logical.DerivedCheck.derivedTupleChecks), every base-table tuple constraint reading an accumulated
||| column (Logical.DerivedCheck.accumulatedTupleChecks), every denial constraint (Logical.Build.denialsIR), and every
||| probed key over a derived relation (Logical.DerivedCheck.derivedKeyChecks), with any Computed or Elided derived side
||| expanded from its logical definition over the physical tables it reads, and any imported relation read through its
||| consumer law barrier view (`importViews`).
export
lawChecks : (ls : LogicalSet) -> CatalogRender (SetRoster ls) -> TotalMap QualName QualIdent -> Outcome (List LawCheck)
lawChecks ls render importViews =
  let defs = definitionsOf ls in
  andThen (setWiseChecks (schemaOf ls)) (\ks =>
  andThen (gatherAll (checkOf ls defs render importViews) ks) (\swLaws =>
  andThen (gatherAll (derivedTupleCheckOf ls defs render importViews) (derivedTupleChecks (schemaOf ls))) (\dtLaws =>
  andThen (gatherAll (accumulatedTupleCheckOf ls defs render importViews) (accumulatedTupleChecks (schemaOf ls))) (\atLaws =>
  andThen (gatherAll (denialCheckOf ls defs render importViews) (denialsIR ls)) (\dnLaws =>
  mapOutcome (\dkLaws => swLaws ++ dtLaws ++ atLaws ++ dnLaws ++ concat dkLaws)
    (gatherAll (derivedKeyCheckOf ls defs render importViews) (derivedKeyChecks (schemaOf ls))))))))
