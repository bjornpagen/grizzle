||| Unit and non-tautology tests for `Grizzle.Ddl.Held.heldBy`:
||| - verifies every privilege class (`SELECT(col)`, `SELECT(*)`, `SELECT` on empty selectedCols, `SELECT` on
|||   `ON CONFLICT (cols)` arbiters, `INSERT(col)`, `COPY` staging `INSERT(col)`, `UPDATE(col)`, `DELETE`,
|||   `ROW LOCK (UPDATE)` via `MkLockCte` and `ConflictDoSelect DoSelectKeyShare`, schema `USAGE` on tables,
|||   functions, and parameter types);
||| - verifies `Sql.Scope.rReturning` (`CustomReturningAliases` `OLD`/`NEW` on `UPDATE`) and unqualified DML target
|||   column reads (`EUnqualCol`);
||| - verifies `DbWriteFunction` (`PlNative` probes, `ReturnsOut` read-backs, nested `BackChild`), `DbFunction`
|||   (`DefinerOwnedBy` `JudgeSource`), and barrier `DbView` (`PublisherOwns`);
||| - proves non-tautology against `Sql.Narrow.narrowed` on fenced subqueries (plain, `LATERAL OFFSET 0`, and
|||   `MATERIALIZED` CTE): with `narrowed` active, `heldBy` succeeds (`Done ()`); with `narrowed` disabled (`q` as
|||   written), `heldBy` fails compile with `Ice.NamedBeyondGrants` naming the fenced unread column.
module HeldTest

import Data.List
import Data.List1
import Data.Vect
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Ice
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Narrow
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Held

%default total

covering
ident : String -> IdentName
ident s = case identName s of
  IsIdentName u => u
  NotIdentName _ => ident "Fallback"

covering
root : RootName
root = ident "box"

covering
otherRoot : RootName
otherRoot = ident "other"

covering
boxSchema : SqlIdent
boxSchema = spell (UserSchema root)

covering
otherSchema : SqlIdent
otherSchema = spell (UserSchema otherRoot)

covering
internalsSchema : SqlIdent
internalsSchema = spell (InternalsSchema root)

covering
itemTable : QualIdent
itemTable = spellIn (UserSchema root) (UserRelation (ident "item"))

covering
stageTable : QualIdent
stageTable = spellIn (InternalsSchema root) (Fixed WatchFloorTable)

covering
colId, colTitle, colCost, colEngine : SqlIdent
colId = spell (UserColumn (ident "id"))
colTitle = spell (UserColumn (ident "title"))
colCost = spell (UserColumn (ident "cost"))
colEngine = spell (UserColumn (ident "engine"))

covering
readRoleRef : RoleRef ReadRole
readRoleRef = roleRef (MkRoleObj (spell (ReadRole root (ident "placer"))) ReadRole ())

covering
writerRoleRef : RoleRef WriterRole
writerRoleRef = roleRef (MkRoleObj (spell (WriterRole root (ident "placer"))) WriterRole ())

covering
internalsRoleRef : RoleRef InternalsRole
internalsRoleRef = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())

covering
publisherRoleRef : RoleRef PublisherRole
publisherRoleRef = roleRef (MkRoleObj (spell (PublisherRole root)) PublisherRole ())

covering
progPath : DeclPath
progPath = MkDeclPath DeclQuery (MkQualName (MkSchemaName "box") (identUser (ident "fencedRead")))

covering
writePath : DeclPath
writePath = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "box") (identUser (ident "fencedWrite")))

covering
itemTableObj : DbObject NoBodies
itemTableObj =
  let cols = MkNonEmpty (StoredColumn colId (TyBuiltin TInt8) colId Supplied)
               [ StoredColumn colTitle (TyBuiltin TText) colTitle Supplied
               , StoredColumn colCost (TyBuiltin TInt8) colCost Supplied
               , StoredColumn colEngine (TyBuiltin TText) colEngine Supplied ]
      pk = (colId, PlainKey (MkNonEmpty colId []) Refl) in
  DbTable (MkTableObj itemTable Logged cols pk [] Written FullPages)

g0 : SqlIdent
g0 = spell (Alias 0)

f0 : SqlIdent
f0 = spell (SubplanName 0)

e0 : SqlIdent
e0 = spell (Alias 1)

lbl : Nat -> SqlIdent
lbl i = spell (FenceColumn (cast i))

advised0 : {0 ar : Nat} -> (b : SqlBody ar) -> Advised NoBodies b
advised0 _ = Planned noAdvice ()

covering
mkRoleStmt0 : RoleRef ReadRole -> SelectStmt 0 -> RoleStmt NoBodies
mkRoleStmt0 r q = MkRoleStmt (roleIdent r) progPath (mkStmt q (advised0 (BodySelect q)) [] [])

covering
selectCols : List SqlIdent -> SelectStmt 0
selectCols [] =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
    [FromTable (Named itemTable) g0] NoWhere [] NoHaving)) [] NoLimit NoOffset
selectCols (c :: cs) =
  let item = \col => SelectExpr (ECol g0 col) (Labelled col) in
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (item c ::: map item cs)
    [FromTable (Named itemTable) g0] NoWhere [] NoHaving)) [] NoLimit NoOffset

covering
selectStar : SelectStmt 0
selectStar =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
    [FromTable (Named itemTable) g0] NoWhere [] NoHaving)) [] NoLimit NoOffset

covering
mkWriteFn : List (PlStmt NoBodies 0) -> List (BackOut NoBodies 0) -> DbObject NoBodies
mkWriteFn stmts backs =
  let lock = MkLockStatement [] 0 noAdvice ()
      body = MkFnBody [] [] [] [] [] lock stmts [] (ReturnsOut backs)
      fnName = spellIn (InternalsSchema root) (Fixed WatchPollFn)
      spec = MkFnSpec WriteFunction writePath fnName [] Refl [] body in
  DbWriteFunction (mintWriteFunction spec writerRoleRef readRoleRef AdviceOff)

-- Fenced statement builders (matching NarrowTest / access/fenced.schema.ts): inner fence passes all four columns
-- (id, title, cost, engine), outer query reads only (id, title).
covering
allFourItems : List1 (SelectItem 0)
allFourItems =
  SelectExpr (ECol g0 colId) (Labelled (lbl 0))
  ::: [ SelectExpr (ECol g0 colTitle) (Labelled (lbl 1))
      , SelectExpr (ECol g0 colCost) (Labelled (lbl 2))
      , SelectExpr (ECol g0 colEngine) (Labelled (lbl 3)) ]

outerTwoItems : SqlIdent -> List1 (SelectItem 0)
outerTwoItems a =
  SelectExpr (ECol a (lbl 0)) (Labelled (lbl 0))
  ::: [SelectExpr (ECol a (lbl 1)) (Labelled (lbl 1))]

covering
innerFence : OffsetClause -> SelectStmt 0
innerFence off =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll allFourItems [FromTable (Named itemTable) g0] NoWhere [] NoHaving)) [] NoLimit off

covering
fencedSubquery : LateralMode -> OffsetClause -> SelectStmt 0
fencedSubquery mode off =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (outerTwoItems f0)
    [FromSubquery mode (innerFence off) f0] NoWhere [] NoHaving)) [] NoLimit NoOffset

covering
fencedCte : SelectStmt 0
fencedCte =
  MkSelectStmt [MkCte f0 [] CteMaterialized (BodySelect (innerFence NoOffset))]
    (BodySingle (MkSelectCore SelectAll (outerTwoItems e0) [FromCte f0 e0] NoWhere [] NoHaving)) [] NoLimit NoOffset

expectDone : String -> Outcome () -> List String
expectDone label (Done ()) = []
expectDone label (Internal ice) = [label ++ ": expected Done, got ICE: " ++ renderDoc (iceDoc ice)]
expectDone label (Refused _) = [label ++ ": expected Done, got Refused"]

expectBeyond : String -> List String -> Outcome () -> List String
expectBeyond label needles (Internal ice@(MkIce InDdlHeld (NamedBeyondGrants _ _ _ _))) =
  let msg = renderDoc (iceDoc ice)
      missing = filter (\n => not (isInfixOf n msg)) needles in
  if null missing then []
  else [label ++ ": ICE missing " ++ show missing ++ " in: " ++ msg]
expectBeyond label _ (Internal ice) = [label ++ ": expected InDdlHeld NamedBeyondGrants, got: " ++ renderDoc (iceDoc ice)]
expectBeyond label _ (Done ()) = [label ++ ": expected NamedBeyondGrants ICE, got Done ()"]
expectBeyond label _ (Refused _) = [label ++ ": expected NamedBeyondGrants ICE, got Refused"]

covering
baseReaderGrants : List (DbObject NoBodies)
baseReaderGrants =
  [ itemTableObj
  , DbGrant ReadRole (GrantUsage boxSchema readRoleRef)
  , DbGrant ReadRole (GrantSelect itemTable colId readRoleRef)
  , DbGrant ReadRole (GrantSelect itemTable colTitle readRoleRef) ]

covering
baseWriterGrants : List (DbObject NoBodies)
baseWriterGrants =
  [ itemTableObj
  , DbGrant WriterRole (GrantUsage boxSchema writerRoleRef)
  , DbGrant WriterRole (GrantSelect itemTable colId writerRoleRef)
  , DbGrant WriterRole (GrantInsert WriterWrites itemTable colId writerRoleRef)
  , DbGrant WriterRole (GrantInsert WriterWrites itemTable colTitle writerRoleRef)
  , DbGrant WriterRole (GrantUpdate WriterWrites itemTable colTitle writerRoleRef)
  , DbGrant WriterRole (GrantDelete WriterWrites itemTable writerRoleRef) ]

covering
allChecks : List String
allChecks =
  let -- 1. Valid SELECT
      c1 = expectDone "valid SELECT(id, title)"
             (heldBy baseReaderGrants [mkRoleStmt0 readRoleRef (selectCols [colId, colTitle])] [])

      -- 2. Missing SELECT(engine)
      c2 = expectBeyond "missing SELECT(engine)" ["r__box__placer", "box.item", "SELECT(`engine`)", "box.fencedRead"]
             (heldBy baseReaderGrants [mkRoleStmt0 readRoleRef (selectCols [colId, colEngine])] [])

      -- 3. Missing SELECT(*) on known table
      c3 = expectBeyond "missing SELECT(*) expands table columns" ["r__box__placer", "box.item", "SELECT(`cost`)"]
             (heldBy baseReaderGrants [mkRoleStmt0 readRoleRef selectStar] [])

      -- 4. Missing SELECT on empty selectedCols (`SELECT 1 FROM box.item`)
      usageOnly : List (DbObject NoBodies)
      usageOnly = [itemTableObj, DbGrant ReadRole (GrantUsage boxSchema readRoleRef)]
      c4 = expectBeyond "missing SELECT on SELECT 1 FROM table" ["r__box__placer", "box.item", "lacks SELECT on"]
             (heldBy usageOnly [mkRoleStmt0 readRoleRef (selectCols [])] [])

      -- 5. Missing schema USAGE
      noUsage : List (DbObject NoBodies)
      noUsage = [itemTableObj, DbGrant ReadRole (GrantSelect itemTable colId readRoleRef)]
      c5 = expectBeyond "missing schema USAGE" ["r__box__placer", "USAGE on schema `box`"]
             (heldBy noUsage [mkRoleStmt0 readRoleRef (selectCols [colId])] [])

      -- 6. Missing schema USAGE for statement parameter type
      otherDom = spellIn (UserSchema otherRoot) (UserRelation (ident "dom"))
      paramSel : SelectStmt 1
      paramSel = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol g0 colId) (Labelled colId) ::: [])
                   [FromTable (Named itemTable) g0] (WhereExpr (Holds (EBinOp OpEq (ECol g0 colId) (EParam FZ)) ::: [])) [] NoHaving)) [] NoLimit NoOffset
      paramStmt = MkRoleStmt (roleIdent readRoleRef) progPath
                    (mkStmt paramSel (advised0 (BodySelect paramSel)) [TyNamed otherDom] [])
      c6 = expectBeyond "missing USAGE for parameter type schema" ["r__box__placer", "USAGE on schema `other`"]
             (heldBy baseReaderGrants [paramStmt] [])

      -- 7. INSERT valid vs missing INSERT(col)
      insBody : OnConflict 0 -> SqlBody 0
      insBody oc = BodyInsert (MkInsertStmt [] (Named itemTable) g0 (colId ::: [colTitle])
                     (InsertValues ((ELit (LitInt 1) ::: [ELit (LitInt 2)]) ::: [])) oc NoRowsReturned)
      c7ok = expectDone "valid INSERT(id, title)"
               (heldBy (mkWriteFn [PlRun (insBody NoConflict) (advised0 (insBody NoConflict)) NoCapture] [] :: baseWriterGrants) [] [])
      noInsTitle = filter (\o => case o of { DbGrant _ (GrantInsert _ _ c _) => c /= colTitle; _ => True }) baseWriterGrants
      c7bad = expectBeyond "missing INSERT(title)" ["w__box__placer", "box.item", "INSERT(`title`)"]
                (heldBy (mkWriteFn [PlRun (insBody NoConflict) (advised0 (insBody NoConflict)) NoCapture] [] :: noInsTitle) [] [])

      -- 8. ON CONFLICT (id) arbiter requires SELECT(id); ConflictSkip does not
      noSelId = filter (\o => case o of { DbGrant _ (GrantSelect _ c _) => c /= colId; _ => True }) baseWriterGrants
      c8arb = expectBeyond "ON CONFLICT (id) missing SELECT(id)" ["w__box__placer", "box.item", "SELECT(`id`)"]
                (heldBy (mkWriteFn [PlRun (insBody (ConflictNothing (ConflictCols (colId ::: [])))) (advised0 (insBody (ConflictNothing (ConflictCols (colId ::: []))))) NoCapture] [] :: noSelId) [] [])
      c8skip = expectDone "ON CONFLICT DO NOTHING (ConflictSkip) needs no SELECT"
                 (heldBy (mkWriteFn [PlRun (insBody ConflictSkip) (advised0 (insBody ConflictSkip)) NoCapture] [] :: noSelId) [] [])

      -- 9. UPDATE valid, missing UPDATE(col), and unqualified EUnqualCol read
      updOk = BodyUpdate (MkUpdateStmt [] (Named itemTable) g0 (MkSetAssign colTitle (ELit (LitInt 2)) ::: []) []
                (DmlWhereExpr (Holds (EBinOp OpEq (ECol g0 colId) (ELit (LitInt 1))) ::: [])) NoReturning)
      c9ok = expectDone "valid UPDATE(title) WHERE id = 1"
               (heldBy (mkWriteFn [PlRun updOk (advised0 updOk) NoCapture] [] :: baseWriterGrants) [] [])
      updBadCol = BodyUpdate (MkUpdateStmt [] (Named itemTable) g0 (MkSetAssign colCost (ELit (LitInt 9)) ::: []) [] DmlNoWhere NoReturning)
      c9bad = expectBeyond "missing UPDATE(cost)" ["w__box__placer", "box.item", "UPDATE(`cost`)"]
                (heldBy (mkWriteFn [PlRun updBadCol (advised0 updBadCol) NoCapture] [] :: baseWriterGrants) [] [])
      updUnqual = BodyUpdate (MkUpdateStmt [] (Named itemTable) g0 (MkSetAssign colTitle (EUnqualCol colEngine) ::: []) [] DmlNoWhere NoReturning)
      c9unq = expectBeyond "UPDATE EUnqualCol missing SELECT(engine)" ["w__box__placer", "box.item", "SELECT(`engine`)"]
                (heldBy (mkWriteFn [PlRun updUnqual (advised0 updUnqual) NoCapture] [] :: baseWriterGrants) [] [])

      -- 10. UPDATE RETURNING WITH (OLD AS o, NEW AS n) o.engine (CustomReturningAliases fix in Sql.Scope)
      oldA = spell (Alias 2)
      newA = spell (Alias 3)
      updRet = BodyUpdate (MkUpdateStmt [] (Named itemTable) g0 (MkSetAssign colTitle (ELit (LitInt 2)) ::: []) [] DmlNoWhere
                 (ReturningItems (CustomReturningAliases oldA newA) (SelectExpr (ECol oldA colEngine) (Labelled colEngine) ::: [SelectExpr (ECol newA colId) (Labelled colId)])))
      c10bad = expectBeyond "UPDATE RETURNING CustomReturningAliases missing SELECT(engine)" ["w__box__placer", "box.item", "SELECT(`engine`)"]
                 (heldBy (mkWriteFn [PlRun updRet (advised0 updRet) NoCapture] [] :: baseWriterGrants) [] [])
      c10ok = expectDone "UPDATE RETURNING CustomReturningAliases with SELECT(engine)"
                (heldBy (mkWriteFn [PlRun updRet (advised0 updRet) NoCapture] [] :: DbGrant WriterRole (GrantSelect itemTable colEngine writerRoleRef) :: baseWriterGrants) [] [])

      -- 11. DELETE valid vs missing DELETE
      delBody = BodyDelete (MkDeleteStmt [] (Named itemTable) g0 [] (DmlWhereExpr (Holds (EBinOp OpEq (ECol g0 colId) (ELit (LitInt 1))) ::: [])) NoRowsReturned)
      c11ok = expectDone "valid DELETE"
                (heldBy (mkWriteFn [PlRun delBody (advised0 delBody) NoCapture] [] :: baseWriterGrants) [] [])
      noDel = filter (\o => case o of { DbGrant _ (GrantDelete _ _ _) => False; _ => True }) baseWriterGrants
      c11bad = expectBeyond "missing DELETE" ["w__box__placer", "box.item", "lacks DELETE on"]
                 (heldBy (mkWriteFn [PlRun delBody (advised0 delBody) NoCapture] [] :: noDel) [] [])

      -- 12. ROW LOCK (MkLockCte & ConflictDoSelect DoSelectKeyShare)
      lockCte = MkLockCte f0 (SelectExpr (ECol g0 colId) (Labelled colId) ::: []) [FromTable (Named itemTable) g0] NoWhere
                  (MkOrderItem (ECol g0 colId) SortAsc ::: []) KeyShareRows g0
      lockSel = MkSelectStmt [lockCte] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol e0 colId) (Labelled colId) ::: [])
                  [FromCte f0 e0] NoWhere [] NoHaving)) [] NoLimit NoOffset
      noUpd = filter (\o => case o of { DbGrant _ (GrantUpdate _ _ _ _) => False; _ => True }) baseWriterGrants
      c12cteBad = expectBeyond "MkLockCte missing ROW LOCK (UPDATE)" ["w__box__placer", "box.item", "ROW LOCK (UPDATE)"]
                    (heldBy (mkWriteFn [PlRun (BodySelect lockSel) (advised0 (BodySelect lockSel)) NoCapture] [] :: noUpd) [] [])
      c12cteOk = expectDone "MkLockCte with UPDATE grant"
                   (heldBy (mkWriteFn [PlRun (BodySelect lockSel) (advised0 (BodySelect lockSel)) NoCapture] [] :: baseWriterGrants) [] [])
      doSelLock = insBody (ConflictDoSelect (ConflictCols (colId ::: [])) DoSelectKeyShare)
      c12doSel = expectBeyond "ConflictDoSelect DoSelectKeyShare missing ROW LOCK" ["w__box__placer", "box.item", "ROW LOCK (UPDATE)"]
                   (heldBy (mkWriteFn [PlRun doSelLock (advised0 doSelLock) NoCapture] [] :: noUpd) [] [])

      -- 13. COPY staging table INSERT
      copySpec = MkRoleCopy (roleIdent readRoleRef) writePath
                   (MkStagingTableCopy stageTable ((colId, TyBuiltin TInt8) ::: [(colTitle, TyBuiltin TText)]))
      copyGrantsOk : List (DbObject NoBodies)
      copyGrantsOk =
        [ DbGrant ReadRole (GrantUsage internalsSchema readRoleRef)
        , DbGrant ReadRole (GrantStagingTableInsert stageTable colId readRoleRef)
        , DbGrant ReadRole (GrantStagingTableInsert stageTable colTitle readRoleRef) ]
      copyGrantsBad : List (DbObject NoBodies)
      copyGrantsBad =
        [ DbGrant ReadRole (GrantUsage internalsSchema readRoleRef)
        , DbGrant ReadRole (GrantStagingTableInsert stageTable colId readRoleRef) ]
      c13ok = expectDone "valid COPY staging INSERT" (heldBy copyGrantsOk [] [copySpec])
      c13bad = expectBeyond "COPY staging missing INSERT(title)" ["r__box__placer", "INSERT(`title`)"]
                 (heldBy copyGrantsBad [] [copySpec])

      -- 14. Definer DbFunction (JudgeSource) & Barrier DbView (PublisherOwns)
      judgeFn : DbObject NoBodies
      judgeFn = DbFunction (mintJudge (spellIn (InternalsSchema root) (Fixed WatchGcFn)) [] Refl internalsRoleRef
                  (selectCols [colId, colEngine]) noAdvice (colId ::: []) [writerRoleRef] AdviceOff)
      internalsPartial : List (DbObject NoBodies)
      internalsPartial =
        [ itemTableObj
        , DbGrant InternalsRole (GrantUsage boxSchema internalsRoleRef)
        , DbGrant InternalsRole (GrantSelect itemTable colId internalsRoleRef) ]
      c14fn = expectBeyond "Definer JudgeSource missing SELECT(engine)" ["box__internals", "box.item", "SELECT(`engine`)"]
                (heldBy (judgeFn :: internalsPartial) [] [])
      pubView : DbObject NoBodies
      pubView = DbView (MkViewObj (spellIn (PublishedSchema root) (Fixed WatchFloorTable)) SourceBarrierView Barriered
                  (PublisherOwns publisherRoleRef []) (selectCols [colId, colEngine]) absurd)
      pubPartial : List (DbObject NoBodies)
      pubPartial =
        [ itemTableObj
        , DbGrant PublisherRole (GrantUsage boxSchema publisherRoleRef)
        , DbGrant PublisherRole (GrantSelect itemTable colId publisherRoleRef) ]
      c14view = expectBeyond "Barrier DbView missing SELECT(engine)" ["box__publisher", "box.item", "SELECT(`engine`)"]
                  (heldBy (pubView :: pubPartial) [] [])

      -- 15. WriteFunction PlNative inline probe, ReturnsOut read-back, and nested BackChild
      natProbe = MkNativeRefusal ForeignKeyViolation colId (colId ::: []) (selectCols [colId, colEngine]) (advised0 (BodySelect (selectCols [colId, colEngine])))
      c15nat = expectBeyond "PlNative probe missing SELECT(engine)" ["w__box__placer", "box.item", "SELECT(`engine`)"]
                 (heldBy (mkWriteFn [PlNative (insBody NoConflict) (advised0 (insBody NoConflict)) NoCapture (natProbe ::: [])] [] :: baseWriterGrants) [] [])
      badChild = MkBackChild 0 (selectCols [colId, colEngine]) (advised0 (BodySelect (selectCols [colId, colEngine]))) [] ((colId, colId, TyBuiltin TInt8) ::: []) []
      backWithChild = MkBackOut (selectCols [colId]) (advised0 (BodySelect (selectCols [colId]))) ((colId, colId, TyBuiltin TInt8) ::: []) [badChild]
      c15child = expectBeyond "WriteFunction BackChild missing SELECT(engine)" ["w__box__placer", "box.item", "SELECT(`engine`)"]
                   (heldBy (mkWriteFn [] [backWithChild] :: baseWriterGrants) [] [])

      -- 16. NON-TAUTOLOGY PROOF against Sql.Narrow.narrowed (fenced joins over box.item(id, title, cost, engine)
      -- where r__box__placer holds SELECT(id, title) ONLY, matching test/pg/cli/access/fenced.schema.ts):
      -- narrowed passes; unnarrowed (simulating `narrowed q = q`) fires NamedBeyondGrants ICE on cost/engine!
      fencedCases : List (String, SelectStmt 0)
      fencedCases =
        [ ("subquery fence", fencedSubquery NonLateral NoOffset)
        , ("lateral OFFSET 0 fence", fencedSubquery Lateral OffsetFence)
        , ("MATERIALIZED CTE fence", fencedCte) ]
      c16 = concatMap (\(label, q) =>
              expectDone ("non-tautology narrowed " ++ label)
                (heldBy baseReaderGrants [mkRoleStmt0 readRoleRef (narrowed q)] [])
              ++ expectBeyond ("non-tautology unnarrowed " ++ label) ["r__box__placer", "box.item", "SELECT(`cost`)"]
                   (heldBy baseReaderGrants [mkRoleStmt0 readRoleRef q] [])) fencedCases
  in c1 ++ c2 ++ c3 ++ c4 ++ c5 ++ c6 ++ c7ok ++ c7bad ++ c8arb ++ c8skip
     ++ c9ok ++ c9bad ++ c9unq ++ c10bad ++ c10ok ++ c11ok ++ c11bad
     ++ c12cteBad ++ c12cteOk ++ c12doSel ++ c13ok ++ c13bad ++ c14fn ++ c14view
     ++ c15nat ++ c15child ++ c16

covering
main : IO ()
main = case allChecks of
  [] => putStrLn "HeldTest: every privilege and non-tautology check held (28 cases)"
  fs => do
    putStrLn ("FAIL: HeldTest: " ++ show (length fs) ++ " failures")
    traverse_ (\f => putStrLn ("  " ++ f)) fs
    exitFailure
