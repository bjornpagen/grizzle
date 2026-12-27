||| Scale, raise-safety, privilege-narrowing, correlated-fenced-let CTE scoping, and empty-delta guard tests
||| (`Check.Program` `QueryLet` + `Plan.Rel` `MkSharedLet`/`CteRel` + `Sql.PlPgSql.stmtNonEmptyGuard`).
|||
||| Proves:
||| 1. Diamond DAG linearity (`d = 2, 4, 8, 12`): each layer `q_i(k)` has 2 arms reading `q_{i-1}(k)` (`2^d` unfolded
|||    paths; `4,096` at `d = 12`). Both a served read `readDag` and a served write `writeDag` compile with zero refusals
|||    and emit strictly linear `O(d)` SQL with at most 1 base-table scan of `"Item"` (never `2^d`), bounded growth across
|||    doubling depth, and global monotonic `setop_k` plan advice.
||| 2. Raise-safety gate: a helper projecting a partial/raising expression (`a / b` or unguarded `int8` `a + b`) stays
|||    unhoisted (0 `MATERIALIZED` CTEs, unfolded into each caller arm), while the pure control hoists into 1 CTE.
||| 3. Privilege-narrowing parity: two-site callers reading different subsets (`{id, a}` and `{id, b}`) and existence-only
|||    callers (`EXISTS` / `NOT EXISTS`) derive the EXACT same `Access.Privileges` column set as manually-unfolded base
|||    queries (never widening to unread `"secret"` or unread columns).
||| 4. Self-boundness discipline: a parameterless unbound helper `allItems` called twice inside a keyed query is NOT
|||    hoisted into an unbound `Let` (no spurious GZ0307), while a genuinely unbound read still fails GZ0307.
||| 5. Correlated fenced test over `Let` whose bound carries its own closed shared test: plans and projects cleanly
|||    (including `replan` across a 2-arm union) with EVERY `FROM q_n` resolving to an in-scope `WITH` entry.
||| 6. Empty-delta syntactic guard (`Sql.PlPgSql.stmtNonEmptyGuard`): same-fill multi-array unnest collapses to 1 guard,
|||    differing-origin multi-array unnest emits OR across all arrays, non-local array / DML CTE / `MkLockCte` /
|||    ungrouped `COUNT(*)` / table-only probes emit `[]`.
module DagScaleTest

import Decidable.Equality
import Data.Fin
import Data.List
import Data.List1
import Data.Singleton
import Data.String
import Data.Vect
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Scan
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Plan.Node
import Grizzle.Plan.Select
import Grizzle.Plan.Rel
import Grizzle.Plan.Project
import Grizzle.Plan.Dml
import Grizzle.Check.Codebook
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Endpoint
import Grizzle.Access.Views
import Grizzle.Access.Privileges
import Grizzle.Access.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Statement
import Grizzle.UserName.Literal

%default total

covering
nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => nm "fallback"

covering
user : String -> IdentName
user s = case identName s of
  IsIdentName u => u
  NotIdentName _ => user "fallback"

covering
posInt : Integer -> PositiveInt
posInt i = case mkPositiveInt i of
  IsPositiveInt p => p
  _ => posInt 1

covering
mkSNat : Nat -> SafeNat
mkSNat n = case mkSafeNat n of
  IsSafeNat s => s
  _ => mkSNat 0

covering
intText : Integer -> IntegerText
intText i = let s = show i in case decEq (isIntegerText s) True of
  Yes ok => MkIntegerText s ok
  No _ => intText 0

-- Count non-overlapping occurrences of `needle` in `haystack`.
countSubstr : String -> String -> Nat
countSubstr needle haystack =
  let ns = unpack needle
      hs = unpack haystack in
  case ns of
    [] => 0
    _ => go (length hs) ns hs
  where
    startsWithList : List Char -> List Char -> Bool
    startsWithList [] _ = True
    startsWithList (_ :: _) [] = False
    startsWithList (x :: xs) (y :: ys) = x == y && startsWithList xs ys

    go : Nat -> List Char -> List Char -> Nat
    go Z _ _ = 0
    go _ _ [] = 0
    go (S f) ns xs@(_ :: rest) =
      if startsWithList ns xs
        then S (go f ns (drop (length ns) xs))
        else go f ns rest

covering
renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (Done (user "Dag")) (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)))

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

record PlannedSummary where
  constructor MkPlannedSummary
  readSql : String
  readAdvice : String
  writeSql : String

covering
planDag : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome PlannedSummary
planDag pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc =>
    MkPlannedSummary (fastConcat (map readSqlOf (plannedReads pc)))
                     (fastConcat (map readAdvOf (plannedReads pc)))
                     (fastConcat (map writeSqlOf (plannedWrites pc))))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (schemaRoot (envOf (schemaOf ls)))) []))
  where
    readSqlOf : PlannedRead {r} v p -> String
    readSqlOf rd = let pr = readPrinted rd in printSelect pr.statement
    readAdvOf : PlannedRead {r} v p -> String
    readAdvOf rd = let pr = readPrinted rd in printAdvice pr.advice
    writeSqlOf : PlannedWrite {r} v p c rp -> String
    writeSqlOf wr = fastConcat (map (\sr => printBody sr.stmt.sql) (writeSplitReads wr))

-- Build a depth-`d` multi-arm diamond query DAG over `Item(id, val, secret)` and `Out(id, val)`:
-- - `q0(k)`: reads `Item(id = k)` and projects `(id, val, secret)` (`secret` is unread by every caller)
-- - `q_i(k)` for `1 <= i <= d`: 2 arms both calling `q_{i-1}(k)` (`val >= i` and `val < i`)
-- - `readDag(k)`: reads `q_d(k)` projecting `(id, val)`
-- - `writeDag(k)`: puts `q_d(k)` into `Out(id, val)`
covering
diamondDesc : Nat -> SemanticDesc
diamondDesc depth =
  let int8Ty = TypeScalar ScalarInt8
      itemRel = MkRelation (nm "Item")
                  (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
                      [ MkBaseAttribute (nm "val") int8Ty WritingCaller
                      , MkBaseAttribute (nm "secret") int8Ty WritingCaller ]))
      outRel = MkRelation (nm "Out")
                 (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "OutGroup"))
                   (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
                     [ MkBaseAttribute (nm "val") int8Ty WritingCaller ]))
      outGroup = MkLockGroup (nm "OutGroup")
                   (MkNonEmpty (MkAttribute (nm "id") int8Ty) [])
                   FirstInsertAny LockingKeyed RetentionKept
      kParam : List ParamDesc
      kParam = [MkParam (nm "k") (ParamScalar int8Ty)]
      attr0 : String -> ExprDesc
      attr0 a = ExprAttribute (mkSNat 0) (nm a)
      qName : Nat -> Name
      qName i = nm ("q" ++ show i)
      q0 : QueryDesc
      q0 = MkQuery (qName 0) Many kParam
             (RelRules (MkNonEmpty
               (MkRule [MkAtom (SourceRelation (nm "Item")) [MkBinding (nm "id") (ExprParam (nm "k"))]] []
                 (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                   [ MkProjected (nm "val") (HeadTerm (attr0 "val"))
                   , MkProjected (nm "secret") (HeadTerm (attr0 "secret")) ])) []))
             [] [] PremiseNone
      stepQuery : Nat -> QueryDesc
      stepQuery i =
        let prev = SourceQuery (qName (minus i 1)) [MkArgument (nm "k") (ExprParam (nm "k"))] []
            litI = ExprLiteral (ValueInteger (intText (cast i)))
            proj = MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                     [MkProjected (nm "val") (HeadTerm (attr0 "val"))]
            arm1 = MkRule [MkAtom prev []] [ExprCompare CompareGe (attr0 "val") litI] proj
            arm2 = MkRule [MkAtom prev []] [ExprCompare CompareLt (attr0 "val") litI] proj in
        MkQuery (qName i) Many kParam (RelRules (MkNonEmpty arm1 [arm2])) [] [] PremiseNone
      layers : List QueryDesc
      layers = q0 :: map stepQuery (if depth == 0 then [] else [1 .. depth])
      topSource = SourceQuery (qName depth) [MkArgument (nm "k") (ExprParam (nm "k"))] []
      topRule = MkRule [MkAtom topSource []] []
                  (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                    [MkProjected (nm "val") (HeadTerm (attr0 "val"))])
      readDag = MkQuery (nm "readDag") Many kParam (RelRules (MkNonEmpty topRule [])) [] [] PremiseNone
      writeDag = oneStratumProgram (nm "writeDag") ModeCall kParam
                   (MkNonEmpty (oneBranch ChangePut (nm "Out") (TuplesExpr (RelRules (MkNonEmpty topRule []))) []) [])
                   [] [] []
      principal = MkPrincipal (nm "appUser") [] [nm "readDag"] [nm "writeDag"] [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "appUser") []) (posInt 4) (posInt 1000)
      schema = MkSchema (nm "Dag") (MkNameSet [] Refl) [] [] [] [itemRel, outRel] [] [outGroup] [] []
                 [ MkPolicy (nm "appUser") (nm "Item") PolicyAll
                 , MkPolicy (nm "appUser") (nm "Out") PolicyAll ]
                 (layers ++ [readDag]) [] [writeDag] [principal] [login] [] [] [] [] []
  in oneLayer schema

-- Self-boundness check: parameterless unbound helper `allItems` called twice inside a keyed query must stay unhoisted
-- (so caller's key binds `Item`, avoiding a spurious GZ0307), while an actually unbound read must still fail GZ0307.
covering
unboundHelperDesc : Bool -> SemanticDesc
unboundHelperDesc genuinelyUnbound =
  let int8Ty = TypeScalar ScalarInt8
      itemRel = MkRelation (nm "Item")
                  (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
                      [ MkBaseAttribute (nm "val") int8Ty WritingCaller ]))
      attr0 : String -> ExprDesc
      attr0 a = ExprAttribute (mkSNat 0) (nm a)
      allItems = MkQuery (nm "allItems") Many []
                   (RelRules (MkNonEmpty
                     (MkRule [MkAtom (SourceRelation (nm "Item")) []] []
                       (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                         [MkProjected (nm "val") (HeadTerm (attr0 "val"))])) []))
                   [] [] PremiseNone
      src = SourceQuery (nm "allItems") [] []
      bnds : List BindingDesc
      bnds = if genuinelyUnbound then [] else [MkBinding (nm "id") (ExprParam (nm "k"))]
      arm1 = MkRule [MkAtom src bnds] [ExprCompare CompareGe (attr0 "val") (ExprLiteral (ValueInteger (intText 0)))]
               (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id"))) [MkProjected (nm "val") (HeadTerm (attr0 "val"))])
      arm2 = MkRule [MkAtom src bnds] [ExprCompare CompareLt (attr0 "val") (ExprLiteral (ValueInteger (intText 0)))]
               (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id"))) [MkProjected (nm "val") (HeadTerm (attr0 "val"))])
      caller = MkQuery (nm "caller") Many (if genuinelyUnbound then [] else [MkParam (nm "k") (ParamScalar int8Ty)])
                 (RelRules (MkNonEmpty arm1 [arm2])) [] [] PremiseNone
      principal = MkPrincipal (nm "appUser") [] [nm "caller"] [] [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "appUser") []) (posInt 4) (posInt 1000)
      schema = MkSchema (nm "Dag") (MkNameSet [] Refl) [] [] [] [itemRel] [] [] [] []
                 [MkPolicy (nm "appUser") (nm "Item") PolicyAll]
                 [allItems, caller] [] [] [principal] [login] [] [] [] [] []
  in oneLayer schema

-- Direct unit checks for Pillar 3's syntactic empty-delta guard (`Sql.PlPgSql.stmtNonEmptyGuard`).
covering
emptyDeltaGuardChecks : List String
emptyDeltaGuardChecks =
  let binds : Vect 3 (BodyParam 1)
      binds = [FromArg FZ, FromLocal (TyArray (TyBuiltin TInt8)) False, FromLocal (TyArray (TyBuiltin TInt8)) False]
      isLoc = isLocalParam binds
      noGroup : Fin 3 -> Maybe Nat
      noGroup _ = Nothing
      sameGroup : Fin 3 -> Maybe Nat
      sameGroup (FS FZ) = Just 0
      sameGroup (FS (FS FZ)) = Just 0
      sameGroup _ = Nothing
      diffGroup : Fin 3 -> Maybe Nat
      diffGroup (FS FZ) = Just 0
      diffGroup (FS (FS FZ)) = Just 1
      diffGroup _ = Nothing
      g0 = spell (Alias 0)
      c0 = spell (UserColumn (user "id"))
      c1 = spell (UserColumn (user "val"))
      tbl = Named (spellIn (UserSchema (user "Dag")) (UserRelation (user "Item")))
      unnest1 = FromUnnest (EParam (FS FZ) ::: []) g0 (FnCols [c0])
      unnest2 = FromUnnest (EParam (FS (FS FZ)) ::: []) g0 (FnCols [c0])
      unnestPair = FromUnnest (EParam (FS FZ) ::: [EParam (FS (FS FZ))]) g0 (FnCols [c0, c1])
      unnestWithArg = FromUnnest (EParam (FS FZ) ::: [EParam FZ]) g0 (FnCols [c0, c1])
      singleCore = MkSelectCore SelectAll (SelectExpr (ECol g0 c0) (Labelled c0) ::: []) [unnest1] NoWhere [] NoHaving
      singleStmt : SelectStmt 3
      singleStmt = MkSelectStmt [] (BodySingle singleCore) [] NoLimit NoOffset
      arm2Core = MkSelectCore SelectAll (SelectExpr (ECol g0 c0) (Labelled c0) ::: []) [unnest2] NoWhere [] NoHaving
      unionStmt : SelectStmt 3
      unionStmt = MkSelectStmt [] (BodyUnion UnionAll singleCore (arm2Core ::: [])) [] NoLimit NoOffset
      ungroupedAggCore = MkSelectCore SelectAll (SelectExpr EAggCountStar (Labelled c0) ::: []) [unnest1] NoWhere [] NoHaving
      ungroupedAggStmt : SelectStmt 3
      ungroupedAggStmt = MkSelectStmt [] (BodySingle ungroupedAggCore) [] NoLimit NoOffset
      groupedAggCore = MkSelectCore SelectAll (SelectExpr EAggCountStar (Labelled c0) ::: []) [unnest1] NoWhere [ECol g0 c0] NoHaving
      groupedAggStmt : SelectStmt 3
      groupedAggStmt = MkSelectStmt [] (BodySingle groupedAggCore) [] NoLimit NoOffset
      tableOnlyCore = MkSelectCore SelectAll (SelectExpr (ECol g0 c0) (Labelled c0) ::: []) [FromTable tbl g0] NoWhere [] NoHaving
      tableOnlyStmt : SelectStmt 3
      tableOnlyStmt = MkSelectStmt [] (BodySingle tableOnlyCore) [] NoLimit NoOffset
      mixedUnionStmt : SelectStmt 3
      mixedUnionStmt = MkSelectStmt [] (BodyUnion UnionAll singleCore (tableOnlyCore ::: [])) [] NoLimit NoOffset
      pairCore = MkSelectCore SelectAll (SelectExpr (ECol g0 c0) (Labelled c0) ::: []) [unnestPair] NoWhere [] NoHaving
      pairStmt : SelectStmt 3
      pairStmt = MkSelectStmt [] (BodySingle pairCore) [] NoLimit NoOffset
      withArgCore = MkSelectCore SelectAll (SelectExpr (ECol g0 c0) (Labelled c0) ::: []) [unnestWithArg] NoWhere [] NoHaving
      withArgStmt : SelectStmt 3
      withArgStmt = MkSelectStmt [] (BodySingle withArgCore) [] NoLimit NoOffset
      dmlCte : Cte 3
      dmlCte = MkCte (spell (SubplanName 0)) [] CteMaterialized
                 (BodyDelete (MkDeleteStmt [] tbl g0 [] DmlNoWhere NoRowsReturned))
      dmlStmt : SelectStmt 3
      dmlStmt = MkSelectStmt [dmlCte] (BodySingle singleCore) [] NoLimit NoOffset
      lockCte : Cte 3
      lockCte = MkLockCte (spell (SubplanName 1)) (SelectExpr (ECol g0 c0) (Labelled c0) ::: []) [FromTable tbl g0] NoWhere
                  (MkOrderItem (ECol g0 c0) SortAsc ::: []) KeyShareRows g0
      lockStmt : SelectStmt 3
      lockStmt = MkSelectStmt [lockCte] (BodySingle singleCore) [] NoLimit NoOffset in
  (if stmtNonEmptyGuard isLoc noGroup singleStmt == [FS FZ] then [] else ["single FromUnnest guard mismatch"])
  ++ (if stmtNonEmptyGuard isLoc noGroup unionStmt == [FS FZ, FS (FS FZ)] then [] else ["multi-arm UNION guard mismatch"])
  ++ (if stmtNonEmptyGuard isLoc noGroup ungroupedAggStmt == [] then [] else ["ungrouped COUNT(*) must not be guarded"])
  ++ (if stmtNonEmptyGuard isLoc noGroup groupedAggStmt == [FS FZ] then [] else ["GROUP BY over FromUnnest must be guarded"])
  ++ (if stmtNonEmptyGuard isLoc noGroup tableOnlyStmt == [] then [] else ["table-only probe must not be guarded"])
  ++ (if stmtNonEmptyGuard isLoc noGroup mixedUnionStmt == [] then [] else ["mixed UNION with unguarded arm must not be guarded"])
  ++ (if stmtNonEmptyGuard isLoc sameGroup pairStmt == [FS FZ] then [] else ["same-fill multi-array FromUnnest must collapse to 1 representative"])
  ++ (if stmtNonEmptyGuard isLoc diffGroup pairStmt == [FS FZ, FS (FS FZ)] then [] else ["differing-origin multi-array FromUnnest must OR all arrays"])
  ++ (if stmtNonEmptyGuard isLoc noGroup pairStmt == [FS FZ, FS (FS FZ)] then [] else ["unproved-origin multi-array FromUnnest must OR all arrays"])
  ++ (if stmtNonEmptyGuard isLoc noGroup withArgStmt == [] then [] else ["multi-array FromUnnest with non-local arg must not be guarded"])
  ++ (if stmtNonEmptyGuard isLoc noGroup dmlStmt == [] then [] else ["statement with DML CTE must not be guarded"])
  ++ (if stmtNonEmptyGuard isLoc noGroup lockStmt == [] then [] else ["statement with MkLockCte must not be guarded"])

-- Item 32: raise-safety gate for `QueryLet` hoisting. A helper projecting `a / b` or unguarded `int8` `a + b` must
-- NOT be hoisted into a `MATERIALIZED` CTE (so unselected rows with `b = 0` or overflow never raise), whereas an
-- identical pure helper IS hoisted.
data HelperKind = HelperDiv | HelperAddOverflow | HelperPure

covering
raiseSafetyDesc : HelperKind -> SemanticDesc
raiseSafetyDesc kind =
  let int8Ty = TypeScalar ScalarInt8
      calcRel = MkRelation (nm "Calc")
                  (DefinitionBase (MkNonEmpty (nm "grp") [nm "id"]) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute (nm "grp") int8Ty WritingCaller)
                      [ MkBaseAttribute (nm "id") int8Ty WritingCaller
                      , MkBaseAttribute (nm "a") int8Ty WritingCaller
                      , MkBaseAttribute (nm "b") int8Ty WritingCaller ]))
      attr0 : String -> ExprDesc
      attr0 a = ExprAttribute (mkSNat 0) (nm a)
      rExpr : ExprDesc
      rExpr = case kind of
        HelperDiv => ExprCompute FnDiv [attr0 "a", attr0 "b"]
        HelperAddOverflow => ExprCompute FnAdd [attr0 "a", attr0 "b"]
        HelperPure => attr0 "a"
      qHelper = MkQuery (nm "q") Many [MkParam (nm "k") (ParamScalar int8Ty)]
                  (RelRules (MkNonEmpty
                    (MkRule [MkAtom (SourceRelation (nm "Calc")) [MkBinding (nm "grp") (ExprParam (nm "k"))]] []
                      (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                        [MkProjected (nm "r") (HeadTerm rExpr)])) []))
                  [] [] PremiseNone
      qSrc = SourceQuery (nm "q") [MkArgument (nm "k") (ExprParam (nm "k"))] []
      arm1 = MkRule [MkAtom qSrc [MkBinding (nm "id") (ExprParam (nm "i"))]] []
               (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                 [MkProjected (nm "r") (HeadTerm (attr0 "r"))])
      arm2 = MkRule [MkAtom qSrc [MkBinding (nm "id") (ExprParam (nm "j"))]] []
               (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                 [MkProjected (nm "r") (HeadTerm (attr0 "r"))])
      caller = MkQuery (nm "caller") Many
                 [MkParam (nm "k") (ParamScalar int8Ty), MkParam (nm "i") (ParamScalar int8Ty), MkParam (nm "j") (ParamScalar int8Ty)]
                 (RelRules (MkNonEmpty arm1 [arm2])) [] [] PremiseNone
      principal = MkPrincipal (nm "appUser") [] [nm "caller"] [] [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "appUser") []) (posInt 4) (posInt 1000)
      schema = MkSchema (nm "Dag") (MkNameSet [] Refl) [] [] [] [calcRel] [] [] [] []
                 [MkPolicy (nm "appUser") (nm "Calc") PolicyAll]
                 [qHelper, caller] [] [] [principal] [login] [] [] [] [] []
  in oneLayer schema

covering
raiseSafetyChecks : (0 pg : Pg19Assumed) -> List String
raiseSafetyChecks pg =
  let checkUn : String -> HelperKind -> List String
      checkUn label k = case planDag pg (raiseSafetyDesc k) of
        Done s =>
          (if countSubstr "MATERIALIZED" s.readSql == 0 then []
           else [label ++ ": raising helper must stay unhoisted, got SQL: " ++ s.readSql])
          ++ (if countSubstr "\"Calc\"" s.readSql >= 2 then []
              else [label ++ ": raising helper must unfold at both caller arms, got SQL: " ++ s.readSql])
        Refused _ => [label ++ ": unexpectedly refused"]
        Internal _ => [label ++ ": hit ICE"]
      checkHoisted : List String
      checkHoisted = case planDag pg (raiseSafetyDesc HelperPure) of
        Done s =>
          (if countSubstr "MATERIALIZED" s.readSql >= 1 then []
           else ["HelperPure control: expected hoisting into MATERIALIZED CTE, got SQL: " ++ s.readSql])
          ++ (if countSubstr "\"Calc\"" s.readSql == 1 then []
              else ["HelperPure control: expected 1 Calc scan, got SQL: " ++ s.readSql])
        Refused _ => ["HelperPure control: unexpectedly refused"]
        Internal _ => ["HelperPure control: hit ICE"] in
  checkUn "HelperDiv (a / b)" HelperDiv
  ++ checkUn "HelperAddOverflow (int8 a + b)" HelperAddOverflow
  ++ checkHoisted

-- Finding 10 / Item 33: derived Access.Privileges column parity for two-site narrowing and existence-only callers.
-- Compares the hoisted query's `Access.Privileges` read-column set against a manually-unfolded baseline.
covering
derivedVaultCols : (0 pg : Pg19Assumed) -> SemanticDesc -> Either String (List String)
derivedVaultCols pg d = case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
  Refused _ => Left "checkInstallation refused"
  Internal _ => Left "checkInstallation ICE"
  Done ci =>
    let ls = installationLogical ci
        cs = schemaOf ls
        sp = storagePlanOf ls in
    case entailConstraints cs ls of
      Refused _ => Left "entailConstraints refused"
      Internal _ => Left "entailConstraints ICE"
      Done cpl => case proveAccess cpl sp ls of
        Refused _ => Left "proveAccess refused"
        Internal _ => Left "proveAccess ICE"
        Done proofs =>
          let actorPath = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "Dag") (userNameLit "appUser"))
              vaultQ = MkQualName (MkSchemaName "Dag") (userNameLit "Vault")
              privs = privilegesOf (proofPrivileges proofs) actorPath in
          case lookupAssoc vaultQ privs of
            Found p => Right (sort (map attrNameText p.reads))
            Missing => Right []

covering
narrowingParityDesc : Bool -> Bool -> SemanticDesc
narrowingParityDesc viaHelper existenceOnly =
  let int8Ty = TypeScalar ScalarInt8
      vaultRel = MkRelation (nm "Vault")
                   (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
                     (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
                       [ MkBaseAttribute (nm "a") int8Ty WritingCaller
                       , MkBaseAttribute (nm "b") int8Ty WritingCaller
                       , MkBaseAttribute (nm "secret") int8Ty WritingCaller ]))
      attr0 : String -> ExprDesc
      attr0 x = ExprAttribute (mkSNat 0) (nm x)
      kParam : List ParamDesc
      kParam = [MkParam (nm "k") (ParamScalar int8Ty)]
      qHelper = MkQuery (nm "q") Many kParam
                  (RelRules (MkNonEmpty
                    (MkRule [MkAtom (SourceRelation (nm "Vault")) [MkBinding (nm "id") (ExprParam (nm "k"))]] []
                      (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id")))
                        [ MkProjected (nm "a") (HeadTerm (attr0 "a"))
                        , MkProjected (nm "b") (HeadTerm (attr0 "b"))
                        , MkProjected (nm "secret") (HeadTerm (attr0 "secret")) ])) []))
                  [] [] PremiseNone
      qSrc = SourceQuery (nm "q") [MkArgument (nm "k") (ExprParam (nm "k"))] []
      directAtom = MkAtom (SourceRelation (nm "Vault")) [MkBinding (nm "id") (ExprParam (nm "k"))]
      srcAtom = if viaHelper then MkAtom qSrc [] else directAtom
      existsTest = if viaHelper
                     then ExprSemijoin qSrc []
                     else ExprSemijoin (SourceRelation (nm "Vault")) [MkBinding (nm "id") (ExprParam (nm "k"))]
      notExistsTest = if viaHelper
                        then ExprAntijoin qSrc []
                        else ExprAntijoin (SourceRelation (nm "Vault")) [MkBinding (nm "id") (ExprParam (nm "k"))]
      callerArms : NonEmpty RuleDesc
      callerArms =
        if existenceOnly then
          MkNonEmpty
            (MkRule [] [existsTest] (MkNonEmpty (MkProjected (nm "tag") (HeadTerm (ExprLiteral (ValueInteger (intText 1))))) []))
            [MkRule [] [notExistsTest] (MkNonEmpty (MkProjected (nm "tag") (HeadTerm (ExprLiteral (ValueInteger (intText 2))))) [])]
        else
          MkNonEmpty
            (MkRule [srcAtom] [] (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id"))) [MkProjected (nm "v") (HeadTerm (attr0 "a"))]))
            [MkRule [srcAtom] [] (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id"))) [MkProjected (nm "v") (HeadTerm (attr0 "b"))])]
      caller = MkQuery (nm "caller") Many kParam (RelRules callerArms) [] [] PremiseNone
      principal = MkPrincipal (nm "appUser") [] [nm "caller"] [] [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "appUser") []) (posInt 4) (posInt 1000)
      qs : List QueryDesc
      qs = if viaHelper then [qHelper, caller] else [caller]
      schema = MkSchema (nm "Dag") (MkNameSet [] Refl) [] [] [] [vaultRel] [] [] [] []
                 [MkPolicy (nm "appUser") (nm "Vault") PolicyAll]
                 qs [] [] [principal] [login] [] [] [] [] []
  in oneLayer schema

covering
privilegeNarrowingChecks : (0 pg : Pg19Assumed) -> List String
privilegeNarrowingChecks pg =
  let twoSite = case (derivedVaultCols pg (narrowingParityDesc True False), derivedVaultCols pg (narrowingParityDesc False False)) of
        (Right hCols, Right bCols) =>
          (if hCols == bCols && hCols == ["a", "b", "id"] then []
           else ["two-site narrowing privilege mismatch: hoisted=" ++ show hCols ++ " base=" ++ show bCols])
        (Left e, _) => ["two-site hoisted error: " ++ e]
        (_, Left e) => ["two-site base error: " ++ e]
      exOnly = case (derivedVaultCols pg (narrowingParityDesc True True), derivedVaultCols pg (narrowingParityDesc False True)) of
        (Right hCols, Right bCols) =>
          (if hCols == bCols && hCols == ["id"] then []
           else ["existence-only narrowing privilege mismatch: hoisted=" ++ show hCols ++ " base=" ++ show bCols])
        (Left e, _) => ["existence-only hoisted error: " ++ e]
        (_, Left e) => ["existence-only base error: " ++ e] in
  twoSite ++ exOnly

-- Item 35: AST-level lexical WITH-scope checker proving every `FromCte nm` resolves to an in-scope CTE defined
-- earlier in its statement's `WITH` list or in an enclosing `WITH` list.
mutual
  covering
  checkStmtCteScope : List SqlIdent -> SelectStmt ar -> List String
  checkStmtCteScope env (MkSelectStmt cs body _ _ _) =
    let (errs, env') = checkCtes env cs in
    errs ++ checkBody env' body

  covering
  checkCtes : List SqlIdent -> List (Cte ar) -> (List String, List SqlIdent)
  checkCtes env [] = ([], env)
  checkCtes env (MkCte nm _ _ (BodySelect sq) :: rest) =
    let e1 = checkStmtCteScope env sq
        (e2, env2) = checkCtes (nm :: env) rest in
    (e1 ++ e2, env2)
  checkCtes env (MkLockCte nm _ fr wh _ _ _ :: rest) =
    let e1 = checkFroms env fr ++ checkWhere env wh
        (e2, env2) = checkCtes (nm :: env) rest in
    (e1 ++ e2, env2)
  checkCtes env (MkRecursiveCte nm _ b s :: rest) =
    let e1 = checkCore env b ++ checkCore (nm :: env) s
        (e2, env2) = checkCtes (nm :: env) rest in
    (e1 ++ e2, env2)
  checkCtes env (MkCte nm _ _ _ :: rest) =
    let (e2, env2) = checkCtes (nm :: env) rest in
    (e2, env2)

  covering
  checkBody : List SqlIdent -> SelectBody ar -> List String
  checkBody env (BodySingle c) = checkCore env c
  checkBody env (BodyUnion _ c0 (c1 ::: cs)) = checkCore env c0 ++ checkCore env c1 ++ concatMap (checkCore env) cs

  covering
  checkCore : List SqlIdent -> SelectCore ar -> List String
  checkCore env (MkSelectCore _ (i ::: is) fr wh _ _) =
    checkItem env i ++ concatMap (checkItem env) is ++ checkFroms env fr ++ checkWhere env wh

  covering
  checkItem : List SqlIdent -> SelectItem ar -> List String
  checkItem env (SelectTerm it _) = checkItemExpr env it
  checkItem _ _ = []

  covering
  checkItemExpr : List SqlIdent -> ItemExpr ar -> List String
  checkItemExpr env (ItemMark sq) = checkStmtCteScope env sq
  checkItemExpr env (ItemNot x) = checkItemExpr env x
  checkItemExpr env (ItemAnd a b) = checkItemExpr env a ++ checkItemExpr env b
  checkItemExpr env (ItemOr a b) = checkItemExpr env a ++ checkItemExpr env b
  checkItemExpr env (ItemCase ((w, t) ::: ws) el) =
    checkItemExpr env w ++ checkItemExpr env t
      ++ concatMap (\(a, b) => checkItemExpr env a ++ checkItemExpr env b) ws
      ++ checkItemExpr env el
  checkItemExpr _ _ = []

  covering
  checkFroms : List SqlIdent -> List (FromItem ar) -> List String
  checkFroms _ [] = []
  checkFroms env (f :: fs) = checkFrom env f ++ checkFroms env fs

  covering
  checkFrom : List SqlIdent -> FromItem ar -> List String
  checkFrom env (FromCte nm _) =
    if elem nm env then []
    else ["dangling FROM CTE " ++ identText nm ++ " not in scope " ++ show (map identText env)]
  checkFrom env (FromSubquery _ sq _) = checkStmtCteScope env sq
  checkFrom env (FromJoin _ l r) = checkFrom env l ++ checkFrom env r
  checkFrom _ _ = []

  covering
  checkWhere : List SqlIdent -> WhereClause ar -> List String
  checkWhere _ NoWhere = []
  checkWhere env (WhereExpr (c ::: cs)) = checkConj env c ++ concatMap (checkConj env) cs

  covering
  checkConj : List SqlIdent -> Conjunct ar -> List String
  checkConj env (ExistsIn sq) = checkStmtCteScope env sq
  checkConj env (NotExistsIn sq) = checkStmtCteScope env sq
  checkConj env (AtOrPast _ _ sq) = checkStmtCteScope env sq
  checkConj _ _ = []

-- Item 35: correlated non-inlineable existence test (`fencedStatement`) whose body is a `Let bound body` where `bound`
-- has its own closed shared existence test (flattened by `hoistLet` out of `bound`'s fresh cache). Tested both once
-- (first-pass `localKept`) and inside a 2-arm outer union exercising `ft.planAt` (`replan` / `localKept2`).
covering
fencedLetScopeChecks : (0 pg : Pg19Assumed) -> List String
fencedLetScopeChecks pg =
  let int8Ty = TypeScalar ScalarInt8
      mkRel : String -> RelationDesc
      mkRel name = MkRelation (nm name)
                     (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
                         [MkBaseAttribute (nm "v") int8Ty WritingCaller]))
      attr0 : String -> ExprDesc
      attr0 x = ExprAttribute (mkSNat 0) (nm x)
      dummyQ = MkQuery (nm "dummy") Many [MkParam (nm "k") (ParamScalar int8Ty)]
                 (RelRules (MkNonEmpty
                   (MkRule [MkAtom (SourceRelation (nm "A")) [MkBinding (nm "id") (ExprParam (nm "k"))]] []
                     (MkNonEmpty (MkProjected (nm "id") (HeadTerm (attr0 "id"))) [])) []))
                 [] [] PremiseNone
      principal = MkPrincipal (nm "appUser") [] [nm "dummy"] [] [] [] [] [] []
      login = MkLoginRole (nm "app") (MkNonEmpty (nm "appUser") []) (posInt 4) (posInt 1000)
      schema = oneLayer (MkSchema (nm "Dag") (MkNameSet [] Refl) [] [] []
                           [mkRel "A", mkRel "B", mkRel "C"] [] [] [] []
                           [ MkPolicy (nm "appUser") (nm "A") PolicyAll
                           , MkPolicy (nm "appUser") (nm "B") PolicyAll
                           , MkPolicy (nm "appUser") (nm "C") PolicyAll ]
                           [dummyQ] [] [] [principal] [login] [] [] [] [] []) in
  case checkInstallation pg Fresh authorsOnly (unspanned schema (MkEmitMap [])) of
    Refused _ => ["fencedLetScopeChecks: checkInstallation refused"]
    Internal _ => ["fencedLetScopeChecks: checkInstallation ICE"]
    Done ci =>
      let cs = schemaOf (installationLogical ci) in
      case (dependenciesOf cs, renderOf cs) of
        (Done deps, Done cat) => runCase cs deps cat
        _ => ["fencedLetScopeChecks: failed to build dependencies or CatalogRender"]
  where
    showPlanRefusal : PlanRefusal -> String
    showPlanRefusal (FormNotPlanned _) = "FormNotPlanned"
    showPlanRefusal (SeekNotPlanned n) = "SeekNotPlanned " ++ show n
    showPlanRefusal RegionUnclosed = "RegionUnclosed"
    showPlanRefusal (PositionPastRegion n) = "PositionPastRegion " ++ show n
    showPlanRefusal (TermRefused _) = "TermRefused"
    showPlanRefusal (TermBroken _) = "TermBroken"
    showPlanRefusal _ = "OtherPlanRefusal"

    runCase : (cs : CheckedSchema) -> Dependencies -> CatalogRender (rosterOf (envOf cs)) -> List String
    runCase cs deps cat =
      let hd : Heading (rosterOf (envOf cs))
          hd = MkHeading
                 [ MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8
                 , MkAttribute (Authored (identLit (userNameLit "v"))) TyInt8 ] Refl
          relRef : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> Grizzle.Logical.Rel.RelRef hd
          relRef n = MkRelRef (MkQualName (MkSchemaName "Dag") (userNameLit n)) hd (MkNonEmpty (MkNonEmpty 0 []) []) []
          eq8 : {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Expr {r = rosterOf (envOf cs)} ctx TyInt8 -> Expr {r = rosterOf (envOf cs)} ctx TyInt8 -> Expr {r = rosterOf (envOf cs)} ctx TyBool
          eq8 a b = EApply (FnCompare CmpEq TyInt8) (ArgCons a (ArgCons b ArgNil))
          ge8 : {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Expr {r = rosterOf (envOf cs)} ctx TyInt8 -> Expr {r = rosterOf (envOf cs)} ctx TyInt8 -> Expr {r = rosterOf (envOf cs)} ctx TyBool
          ge8 a b = EApply (FnCompare CmpGe TyInt8) (ArgCons a (ArgCons b ArgNil))
          lt8 : {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Expr {r = rosterOf (envOf cs)} ctx TyInt8 -> Expr {r = rosterOf (envOf cs)} ctx TyInt8 -> Expr {r = rosterOf (envOf cs)} ctx TyBool
          lt8 a b = EApply (FnCompare CmpLt TyInt8) (ArgCons a (ArgCons b ArgNil))
          -- Closed 2-arm inner test inside `bound`: C(id = $p1, v >= 0) U C(id = $p1, v < 0),
          -- so `ownStatement cTest = True` and `boundRel` produces its own `MkShared` CTE in `set.entry.shared`!
          cArm1 : Rel {r = rosterOf (envOf cs)} [] [hd, hd] hd
          cArm1 = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (relRef "C")))
                    [ eq8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "p1" TyInt8)
                    , ge8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ELit TyInt8 (LitInteger 0)) ]
                    (identityProj {ctx = [hd, hd]} hd) SetHead
          cArm2 : Rel {r = rosterOf (envOf cs)} [] [hd, hd] hd
          cArm2 = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (relRef "C")))
                    [ eq8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "p1" TyInt8)
                    , lt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ELit TyInt8 (LitInteger 0)) ]
                    (identityProj {ctx = [hd, hd]} hd) SetHead
          cTest : Rel {r = rosterOf (envOf cs)} [] [hd, hd] hd
          cTest = mkFacetUnion cArm1 cArm2 []
          -- `bound`: B(id = $p0) semijoin closed `cTest`, so `bound` owns a closed `MkShared` CTE!
          bBase : Rel {r = rosterOf (envOf cs)} [] [hd] hd
          bBase = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (relRef "B")))
                    [eq8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "p0" TyInt8)]
                    (identityProj {ctx = [hd]} hd) BagHead
          boundRel : Rel {r = rosterOf (envOf cs)} [] [hd] hd
          boundRel = mkDJoin DSemi bBase cTest SemiOut
          -- `body`: 2-arm FacetUnion reading AtomLet 0 correlated with outer A.v (row 1, col 1)
          arm1 : Rel {r = rosterOf (envOf cs)} [hd] [hd] hd
          arm1 = mkJoin hd (AtomsSnoc AtomsNil (AtomLet hd (MkLetIx Z Refl)))
                   [ eq8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))
                   , ge8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ELit TyInt8 (LitInteger 0)) ]
                   (identityProj {ctx = [hd]} hd) SetHead
          arm2 : Rel {r = rosterOf (envOf cs)} [hd] [hd] hd
          arm2 = mkJoin hd (AtomsSnoc AtomsNil (AtomLet hd (MkLetIx Z Refl)))
                   [ eq8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))
                   , lt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ELit TyInt8 (LitInteger 0)) ]
                   (identityProj {ctx = [hd]} hd) SetHead
          innerFenced : Rel {r = rosterOf (envOf cs)} [] [hd] hd
          innerFenced = mkLet boundRel (mkFacetUnion arm1 arm2 [])
          -- Outer left side: A(id = $p0) (BagHead, as required under DJoin)
          aLeft : Rel {r = rosterOf (envOf cs)} [] [] hd
          aLeft = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (relRef "A")))
                    [eq8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "p0" TyInt8)]
                    (identityProj {ctx = []} hd) BagHead
          -- Correlated 2-arm semijoin on `aLeft` so `Plan.Rel` splits into 2 arms and calls `ft.planAt` (`replan`)!
          dArm1 : Rel {r = rosterOf (envOf cs)} [] [hd] hd
          dArm1 = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (relRef "B")))
                    [eq8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl))]
                    (identityProj {ctx = [hd]} hd) SetHead
          dArm2 : Rel {r = rosterOf (envOf cs)} [] [hd] hd
          dArm2 = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (relRef "C")))
                    [eq8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl))]
                    (identityProj {ctx = [hd]} hd) SetHead
          qSingle : Rel {r = rosterOf (envOf cs)} [] [] hd
          qSingle = mkDJoin DSemi aLeft innerFenced SemiOut
          qUnion : Rel {r = rosterOf (envOf cs)} [] [] hd
          qUnion = mkDJoin DSemi (mkDJoin DSemi aLeft (mkFacetUnion dArm1 dArm2 []) SemiOut) innerFenced SemiOut
          stSpell : StatementSpelling (rosterOf (envOf cs)) 2
          stSpell = MkStmtSpelling
                      (\n, _ => Done (if n == 0 then EParam FZ else EParam (FS FZ)))
                      (\_, _ => Done (EVar (spell (Variable 1))))
                      (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
                      (\_ => Done (EVar (spell (Variable 1))))
                      (\_ => Done (EVar (spell (Variable 3))))
                      (Done (EVar (spell (Variable 2))))
          checkOne : String -> Rel {r = rosterOf (envOf cs)} [] [] hd -> List String
          checkOne label q =
            let origin = MkDeclPath DeclQuery (MkQualName (MkSchemaName "Dag") (userNameLit "dummy"))
                at : JsonPath = [AtKey "queries", AtIndex 0] in
            case demandsOfRel cs deps noScans origin at q of
              Refused _ => [label ++ ": demandsOfRel refused"]
              Internal _ => [label ++ ": demandsOfRel ICE"]
              Done ds => case planIndexes cs deps ds of
                Refused _ => [label ++ ": planIndexes refused"]
                Internal _ => [label ++ ": planIndexes ICE"]
                Done (MkPlanned plan seeks) => case namesOf (indexName cs) plan.indexes of
                  Refused _ => [label ++ ": namesOf refused"]
                  Internal _ => [label ++ ": namesOf ICE"]
                  Done names =>
                    let sizes = MkAtomSizes (const (Unknown UnreadableView)) (const NoRowBound) (const BaseRows)
                        inp = MkPlanInputs (Val cs) origin noScans ds seeks sizes cat (nameAt names) 0 WholeResult emptyMap [] 0 [] KeepDeclaredRows DefaultSeeding in
                    case planRel inp q of
                      Left why => [label ++ ": planRel failed: " ++ showPlanRefusal why]
                      Right (MkPlannedRel entry _) => case projectPlan stSpell AsPlanned entry of
                        ProjectionFailed _ => [label ++ ": projectPlan failed"]
                        Projected stmt _ =>
                          let scopeErrs = checkStmtCteScope [] stmt
                              sql = printSelect stmt
                              cteCheck = if countSubstr "MATERIALIZED" sql >= 2 then []
                                         else [label ++ ": expected both inner MkShared and MkSharedLet MATERIALIZED CTEs in SQL: " ++ sql] in
                          cteCheck ++ map (\e => label ++ ": " ++ e ++ " in SQL: " ++ sql) scopeErrs in
      checkOne "fencedLetSingle" qSingle ++ checkOne "fencedLetUnionReplan" qUnion

covering
diamondScaleChecks : (0 pg : Pg19Assumed) -> List String
diamondScaleChecks pg =
  case (planDag pg (diamondDesc 2), planDag pg (diamondDesc 4), planDag pg (diamondDesc 8), planDag pg (diamondDesc 12)) of
    (Done s2, Done s4, Done s8, Done s12) =>
      let r2 = length s2.readSql
          r4 = length s4.readSql
          r8 = length s8.readSql
          r12 = length s12.readSql
          w12 = length s12.writeSql
          d24 = minus r4 r2
          d48 = minus r8 r4
          d812 = minus r12 r8
          itemReads12 = countSubstr "\"Item\"" s12.readSql
          itemWrites12 = countSubstr "\"Item\"" s12.writeSql
          hasSecretRead = countSubstr "\"secret\"" s12.readSql > 0
          hasSecretWrite = countSubstr "\"secret\"" s12.writeSql > 0
          hasSetop = countSubstr "setop_1" s12.readAdvice > 0 && countSubstr "setop_2" s12.readAdvice > 0 in
      (if r12 < 30000 then [] else ["depth-12 readDag SQL blew up: " ++ show r12 ++ " bytes"])
      ++ (if w12 < 30000 then [] else ["depth-12 writeDag SQL blew up: " ++ show w12 ++ " bytes"])
      ++ (if d48 <= 3 * d24 + 1024 then [] else ["non-linear growth d=2->4->8: r2=" ++ show r2 ++ " r4=" ++ show r4 ++ " r8=" ++ show r8])
      ++ (if d812 <= 2 * d48 + 1024 then [] else ["non-linear growth d=4->8->12: r4=" ++ show r4 ++ " r8=" ++ show r8 ++ " r12=" ++ show r12])
      ++ (if itemReads12 <= 2 then [] else ["depth-12 readDag scanned Item " ++ show itemReads12 ++ " times (expected <= 2)"])
      ++ (if itemWrites12 <= 2 then [] else ["depth-12 writeDag scanned Item " ++ show itemWrites12 ++ " times (expected <= 2)"])
      ++ (if not hasSecretRead && not hasSecretWrite then [] else ["hoisted QueryLet widened grants by emitting unread \"secret\" column"])
      ++ (if hasSetop then [] else ["expected global setop_k advice numbering in depth-12 readAdvice: " ++ s12.readAdvice])
    (r2, r4, r8, r12) => ["diamond DAG failed to plan: " ++ showOutcomes [r2, r4, r8, r12]]
  where
    showOutcomes : List (Outcome PlannedSummary) -> String
    showOutcomes [] = ""
    showOutcomes (Done _ :: rest) = "Done; " ++ showOutcomes rest
    showOutcomes (Refused rs :: rest) = "Refused " ++ show (length (neToList rs)) ++ "; " ++ showOutcomes rest
    showOutcomes (Internal _ :: rest) = "Internal; " ++ showOutcomes rest

covering
selfBoundChecks : (0 pg : Pg19Assumed) -> List String
selfBoundChecks pg =
  let okCase = case planDag pg (unboundHelperDesc False) of
        Done _ => []
        Refused _ => ["keyed caller over unbound helper allItems falsely refused"]
        Internal _ => ["keyed caller over unbound helper allItems hit ICE"]
      badCase = case planDag pg (unboundHelperDesc True) of
        Done _ => ["genuinely unbound caller over allItems must fail GZ0307"]
        Refused _ => []
        Internal _ => ["genuinely unbound caller hit ICE instead of GZ0307"] in
  okCase ++ badCase

covering
main : IO ()
main = do
  pg <- assumePg19
  let errs = emptyDeltaGuardChecks
          ++ diamondScaleChecks pg
          ++ selfBoundChecks pg
          ++ raiseSafetyChecks pg
          ++ privilegeNarrowingChecks pg
          ++ fencedLetScopeChecks pg
  case errs of
    [] => putStrLn "DagScaleTest: all diamond-DAG linearity, raise-safety, privilege-narrowing, self-boundness, fenced-let scope, and empty-delta guard checks hold"
    _ => do
      traverse_ (\e => putStrLn ("FAIL: " ++ e)) errs
      exitFailure
