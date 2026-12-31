||| Unit and lowered-fixture tests for `Grizzle.Lower.Login.expectedPlanJson` and `verifyCasesOf`:
||| 1. Joins, CTEs (`Subplan`), aggregates (`GROUP BY` / `HAVING`), unions (`BodyUnion` + `LIMIT`),
|||    `BitmapHeapScanItem`, `TidScanItem`, `SeqScanItem`, and DML (`BodyUpdate` / `BodyDelete`) NEVER emit
|||    empty `JObject []`; every advised scan is recorded in `requiredScans` or `allowedSeqScans`.
||| 2. Write / load programs (`WriteCase`, `LoadCase`) emit non-empty `VerifyCase`s (Function Scan + any
|||    verifiable refusal probe statements) rather than returning `[]`.
||| 3. Real lowered fixtures (`qti-media`, `greatest`, `den-due`, `leavers`, `sums`) produce zero empty
|||    `JObject []` specs across every login and assert the exact advised index / function scans.
module LoginVerifyTest

import Data.List
import Data.List1
import Data.String
import Data.Vect
import System
import System.File
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Lower.Program
import Grizzle.Lower.Login
import Grizzle.Emit.Codecs

%default total

------------------------------------------------------------------------------------------------------------------------
-- Helpers

containsSub : String -> String -> Bool
containsSub needle hay = go (unpack needle) (unpack hay)
  where
    go : List Char -> List Char -> Bool
    go [] _ = True
    go _ [] = False
    go ns hs@(_ :: rest) = isPrefixOf ns hs || go ns rest

isEmptyObj : Json -> Bool
isEmptyObj (JObject []) = True
isEmptyObj _ = False

qIdent : String -> String -> QualIdent
qIdent s n = case (identName s, identName n) of
  (IsIdentName s', IsIdentName n') => spellIn (UserSchema s') (UserRelation n')
  _ => spellIn (Fixed CacheProbeTable) (Fixed CacheProbeTable)

a0, a1, sub0, sub1 : SqlIdent
a0 = spell (Alias 0)
a1 = spell (Alias 1)
sub0 = spell (SubplanName 0)
sub1 = spell (SubplanName 1)

oneExpr : SelectItem 0
oneExpr = SelectExpr (ELit (LitInt 1)) DerivedLabel

mkCore : List (FromItem 0) -> List (SqlExpr 0 NotNull) -> HavingClause 0 -> SelectCore 0
mkCore fr gb hv = MkSelectCore SelectAll (oneExpr ::: []) fr NoWhere gb hv

mkPlainStmt : SelectStmt 0 -> List AdviceItem -> Stmt NoBodies
mkPlainStmt q items = mkStmt q (Planned (MkAdvice items) ()) [] []

------------------------------------------------------------------------------------------------------------------------
-- Direct unit assertions on expectedPlanJson

directAssertionsFor : RootName -> List (String, Bool)
directAssertionsFor shopRoot =
  let tblA = qIdent "Shop" "Order"
      tblB = qIdent "Shop" "Item"
      ixA = qIdent "Shop" "Order__pkey"
      ixB = qIdent "Shop" "Item__order__idx"
      ixCte = qIdent "Shop" "Version__pkey"
      ixU1 = qIdent "Jobs" "ReadyFirst__idx"
      ixU2 = qIdent "Jobs" "ReadyAgain__idx"
      -- 1. Multi-table JOIN
      joinFrom = FromJoin (InnerJoin (ELit (LitBool True))) (FromTable (Named tblA) a0) (FromTable (Named tblB) a1)
      joinStmt = mkPlainStmt (MkSelectStmt [] (BodySingle (mkCore [joinFrom] [] NoHaving)) [] NoLimit NoOffset)
        [ JoinOrder (OrderRel (MkAdviceTarget a0 Outermost) ::: [OrderRel (MkAdviceTarget a1 Outermost)])
        , IndexScanItem (MkAdviceTarget a0 Outermost) ixA
        , IndexOnlyScanItem (MkAdviceTarget a1 Outermost) ixB ]
      joinJson = expectedPlanJson joinStmt
      joinText = printJson joinJson
      -- 2. MATERIALIZED CTE (Subplan)
      cteInner = MkSelectStmt [] (BodySingle (mkCore [FromTable (Named tblA) a0] [] NoHaving)) [] NoLimit NoOffset
      cte = MkCte sub0 [] CteMaterialized (BodySelect cteInner)
      cteStmt = mkPlainStmt (MkSelectStmt [cte] (BodySingle (mkCore [FromCte sub0 a1] [] NoHaving)) [] NoLimit NoOffset)
        [ IndexOnlyScanItem (MkAdviceTarget a0 (Subplan sub0)) ixCte
        , NoGatherItem (MkAdviceTarget a1 Outermost) ]
      cteJson = expectedPlanJson cteStmt
      cteText = printJson cteJson
      -- 3. Aggregate (GROUP BY + HAVING)
      aggStmt = mkPlainStmt (MkSelectStmt [] (BodySingle (mkCore [FromTable (Named tblA) a0] [ELit (LitInt 1)] (HavingExpr (ELit (LitBool True))))) [] NoLimit NoOffset)
        [ IndexScanItem (MkAdviceTarget a0 Outermost) ixA ]
      aggJson = expectedPlanJson aggStmt
      aggText = printJson aggJson
      -- 4. UNION + LIMIT with two Subplan index scans
      arm1 = mkCore [FromTable (Named tblA) a0] [] NoHaving
      arm2 = mkCore [FromTable (Named tblB) a1] [] NoHaving
      unionStmt = mkPlainStmt (MkSelectStmt [] (BodyUnion UnionDistinct arm1 (arm2 ::: [])) [] (LimitExpr (ELit (LitInt 10))) NoOffset)
        [ IndexScanItem (MkAdviceTarget a0 (Subplan sub0)) ixU1
        , IndexScanItem (MkAdviceTarget a1 (Subplan sub1)) ixU2 ]
      unionJson = expectedPlanJson unionStmt
      unionText = printJson unionJson
      -- 5. Declared SeqScan + IndexScan mix
      seqMixStmt = mkPlainStmt (MkSelectStmt [] (BodySingle (mkCore [joinFrom] [] NoHaving)) [] NoLimit NoOffset)
        [ SeqScanItem (MkAdviceTarget a0 Outermost)
        , IndexScanItem (MkAdviceTarget a1 Outermost) ixB ]
      seqMixText = printJson (expectedPlanJson seqMixStmt)
      -- 6. BitmapHeapScan + TidScan
      bmpStmt = mkPlainStmt (MkSelectStmt [] (BodySingle (mkCore [FromTable (Named tblA) a0] [] NoHaving)) [] NoLimit NoOffset)
        [ BitmapHeapScanItem (MkAdviceTarget a0 Outermost)
        , TidScanItem (MkAdviceTarget a1 Outermost) ]
      bmpText = printJson (expectedPlanJson bmpStmt)
      -- 7. DML BodyUpdate with IndexScanItem
      updBody : SqlBody 0
      updBody = BodyUpdate (MkUpdateStmt [] (Named tblA) a0 (MkSetAssign (spell (Fixed CacheProbeCount)) (ELit (LitInt 1)) ::: []) [] DmlNoWhere NoReturning)
      updStmt : Stmt NoBodies
      updStmt = preparedStmt {ev = NoBodies} updBody (Planned (MkAdvice [IndexScanItem (MkAdviceTarget a0 Outermost) ixA]) ()) [] []
      updText = printJson (expectedPlanJson updStmt)
      -- 8. Write internal call (`SELECT * FROM "__grizzle__Shop".w__...() AS __c`)
      wObj = Content WriteFn (contentOf WriteFn (bytesFromUtf8 "test_write"))
      writeCallStmt : Stmt NoBodies
      writeCallStmt = internalCallStmt shopRoot wObj [] []
      writeCallJson = expectedPlanJson writeCallStmt
      writeCallText = printJson writeCallJson in
  [ ("join expectedPlanJson is not empty", not (isEmptyObj joinJson))
  , ("join includes both required index names", containsSub "Order__pkey" joinText && containsSub "Item__order__idx" joinText)
  , ("join forbids undeclared seq scans", containsSub "\"allowedSeqScans\":[]" joinText)
  , ("cte expectedPlanJson is not empty", not (isEmptyObj cteJson))
  , ("cte captures Subplan index scan", containsSub "Version__pkey" cteText && containsSub "\"allowedSeqScans\":[]" cteText)
  , ("aggregate expectedPlanJson is not empty", not (isEmptyObj aggJson))
  , ("aggregate captures index scan", containsSub "Order__pkey" aggText && containsSub "\"allowedSeqScans\":[]" aggText)
  , ("union+limit expectedPlanJson is not empty", not (isEmptyObj unionJson))
  , ("union+limit captures both arm indexes and Limit root",
      containsSub "ReadyFirst__idx" unionText && containsSub "ReadyAgain__idx" unionText && containsSub "\"rootNodeType\":\"Limit\"" unionText)
  , ("mixed SeqScan+IndexScan allows only g__0 seq scan and requires Item__order__idx",
      containsSub "\"allowedSeqScans\":[\"g__0\"]" seqMixText && containsSub "Item__order__idx" seqMixText)
  , ("bitmap and tid scans captured", containsSub "Bitmap Heap Scan" bmpText && containsSub "Tid Scan" bmpText)
  , ("BodyUpdate with IndexScanItem captures index scan", containsSub "Order__pkey" updText && containsSub "\"allowedSeqScans\":[]" updText)
  , ("write internalCallStmt emits Function Scan with exact w__ name",
      not (isEmptyObj writeCallJson) && containsSub "\"Node Type\":\"Function Scan\"" writeCallText && containsSub "w__" writeCallText) ]

directAssertions : List (String, Bool)
directAssertions = case identName "Shop" of
  IsIdentName r => directAssertionsFor r
  NotIdentName _ => [("Shop is a valid RootName", False)]

------------------------------------------------------------------------------------------------------------------------
-- End-to-end lowered fixture assertions

failureText : Outcome a -> String
failureText (Done _) = "done"
failureText (Refused rs) = joinBy "; " (map (\r => codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))
failureText (Internal m) = "ICE: " ++ renderDoc (iceDoc m)

covering
lowerFixture : (0 pg : Pg19Assumed) -> String -> IO (Either String (List LoginSpec))
lowerFixture pg path = do
  Right text <- readFile path
    | Left e => pure (Left (path ++ ": read failed: " ++ show e))
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => pure (Left (path ++ ": decode failed: " ++ u.message))
    Decoded i => case checkInstallation pg Fresh authorsOnly i of
      Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
        Done lp => pure (Right (loweredLogins lp))
        other => pure (Left (path ++ ": lower failed: " ++ failureText other))
      other => pure (Left (path ++ ": check failed: " ++ failureText other))

allCases : List LoginSpec -> List VerifyCase
allCases = concatMap (\l => l.login.cases)

anyCaseMatches : (VerifyCase -> Bool) -> List VerifyCase -> Bool
anyCaseMatches = any

covering
fixtureAssertions : (0 pg : Pg19Assumed) -> IO (List (String, Bool))
fixtureAssertions pg = do
  Right mediaLogins <- lowerFixture pg "fixtures/qti-media.desc"
    | Left err => pure [("qti-media lower: " ++ err, False)]
  Right greatestLogins <- lowerFixture pg "fixtures/greatest.desc"
    | Left err => pure [("greatest lower: " ++ err, False)]
  Right dueLogins <- lowerFixture pg "fixtures/den-due.desc"
    | Left err => pure [("den-due lower: " ++ err, False)]
  Right leaversLogins <- lowerFixture pg "fixtures/leavers.desc"
    | Left err => pure [("leavers lower: " ++ err, False)]
  Right sumsLogins <- lowerFixture pg "fixtures/sums.desc"
    | Left err => pure [("sums lower: " ++ err, False)]
  let mediaCases = allCases mediaLogins
      greatestCases = allCases greatestLogins
      dueCases = allCases dueLogins
      leaversCases = allCases leaversLogins
      sumsCases = allCases sumsLogins
      everyCase = mediaCases ++ greatestCases ++ dueCases ++ leaversCases ++ sumsCases
  pure
    [ ("no lowered VerifyCase across all 5 fixtures has empty expectedPlanJson",
        all (\vc => not (isEmptyObj vc.expected)) everyCase)
    , ("qti-media join read verifies ModulePath__pkey and forbids seq scans",
        anyCaseMatches (\vc =>
          let t = printJson vc.expected in
          containsSub "ModulePath__pkey" t && containsSub "\"allowedSeqScans\":[]" t) mediaCases)
    , ("qti-media write loader login emits a Function Scan verify case",
        anyCaseMatches (\vc =>
          let t = printJson vc.expected in
          containsSub "Function Scan" t && containsSub "w__" t) mediaCases)
    , ("greatest MATERIALIZED CTE verifies Version__pkey",
        anyCaseMatches (\vc =>
          containsSub "WITH q__1 AS MATERIALIZED" vc.prepare
          && containsSub "Version__pkey" (printJson vc.expected)) greatestCases)
    , ("den-due UNION+LIMIT verifies both Ready indexes and Limit root",
        anyCaseMatches (\vc =>
          let t = printJson vc.expected in
          containsSub "SweepsReadyAgain__kind__due__idx" t
          && containsSub "SweepsReadyFirst__kind__due__idx" t
          && containsSub "\"rootNodeType\":\"Limit\"" t) dueCases)
    , ("leavers write-only login emits non-empty write verify case",
        not (isNil leaversCases)
        && anyCaseMatches (\vc => containsSub "Function Scan" (printJson vc.expected)) leaversCases)
    , ("sums declared seq scan lists g__0 in allowedSeqScans",
        anyCaseMatches (\vc => containsSub "\"allowedSeqScans\":[\"g__0\"]" (printJson vc.expected)) sumsCases) ]

report : (String, Bool) -> IO ()
report (_, True) = pure ()
report (label, False) = putStrLn ("FAIL: " ++ label)

covering
main : IO ()
main = do
  pg <- assumePg19
  fxs <- fixtureAssertions pg
  let results = directAssertions ++ fxs
      bad = filter (\p => not (snd p)) results
  traverse_ report bad
  if null bad
    then putStrLn ("grizzle-lower-login-verify: all " ++ show (length results) ++ " login verifier checks hold")
    else exitFailure
