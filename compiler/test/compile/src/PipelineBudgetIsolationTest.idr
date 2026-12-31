||| End-to-end compiler pipeline tests for `g.actionBudget` (`GZ0311` `ActionBudgetExceeded`) and
||| `g.noForeignRoot` (`GZ1112` `ForeignRootRead`):
|||
||| Part A (`g.actionBudget`, `GZ0311`):
||| 1. Keyed point read (`getStudent`) passes tight `maxGrowth: "log"` + `maxIndexSeeks: 1` + `maxTrips: 1`.
||| 2. Prefix multi-row read (`answersForSitting`) passes `maxGrowth: "outputSeek"`, refused `GZ0311` under `"log"`
|||    reporting actual `"outputSeek"` vs limit `"log"`.
||| 3. Whole-table declared scan (`allStudents`) refused `GZ0311` under `maxGrowth: "outputSeek"` (actual `"linear"`)
|||    and under `maxUnboundedPasses: 0`, passes under `maxGrowth: "linear"`, `maxUnboundedPasses: 1`.
||| 4. Nested child read (`studentWithAnswers`, depth 1 -> 2 trips, 2 statements) passes `maxTrips: 2, maxStatements: 2`,
|||    refused `GZ0311` under `maxTrips: 1` (at `nested child`) and under `maxStatements: 1`.
||| 5. Join read (`answerWithStudent`, 2 tables) passes `maxIndexSeeks: 2, maxHeapFetches: 2`, refused `GZ0311` under
|||    `maxIndexSeeks: 1` and under `maxHeapFetches: 1`.
||| 6. Materializing read (unaligned sort / `RuleSet` union) refused `GZ0311` under `maxMaterializations: 0`.
||| 7. Snapshot (`dashboardSnap`, 2 bodies) sums statements/seeks across bodies at `trips = 1`; refused `GZ0311` when
|||    `maxStatements` or `maxIndexSeeks` is exceeded.
||| 8. Positioned page (`rankedStudents`) counts its rank-index seek (`+1` seek/fetch): passes `maxIndexSeeks: 2`,
|||    refused `GZ0311` under `maxIndexSeeks: 1`.
||| 9. Write program `lockScope: "keyedOnly"`:
|||    - Keyed write taking only `GroupTake` passes `lockScope: "keyedOnly"`.
|||    - Write escalated by `RobustPlan` to a whole-table `RelationLock` (guard/pre-state on an ungrouped relation
|||      written by a sibling program) is refused `GZ0311` under `lockScope: "keyedOnly"` (naming `advisory lock`),
|||      and passes under `lockScope: "allowWholeRelation"`.
||| 10. Unknown target in `g.actionBudget` refuses cleanly (`GZ0201`, zero ICE).
|||
||| Part B (`g.noForeignRoot`, `GZ1112`):
||| Two-installation bundle (`Pub` publishing `Standard` -> `Con` importing `ImportedStandard`):
||| 1. Local-only query passes `g.noForeignRoot(..., ForeignRootProgram)`.
||| 2. Direct read of `ImportedStandard` refused `GZ1112` (`via "direct"`, publisher `"Pub"`).
||| 3. Transitive derived-relation read (`LocalOverImport` -> `ImportedStandard`) refused `GZ1112` (`via "derived"`).
||| 4. Snapshot body reading `ImportedStandard` refused `GZ1112`.
||| 5. Write with branch guard reading `ImportedStandard` refused `GZ1112` (`via "guard"`).
||| 6. Write with read-back reading `ImportedStandard` refused `GZ1112`.
||| 7. Write with outcome arm reading `ImportedStandard` refused `GZ1112`.
||| 8. Write inserting into a relation with outgoing cross-root FK (`importReferences`) refused `GZ1112` (`via "foreignKey"`).
||| 9. Write triggering a commit-time denial law probe over `ImportedStandard` refused `GZ1112` (`via "lawProbe"`).
||| 10. Principal-level isolation (`ForeignRootPrincipal`): passes when principal serves only local programs (while a
|||     sibling `staff` principal reads imports); refused `GZ1112` when the isolated principal serves an import-reading
|||     query or write (`served by`).
||| 11. Unknown program or principal target in `g.noForeignRoot` refuses cleanly (`GZ0201`, zero ICE).
module PipelineBudgetIsolationTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.PgText
import Grizzle.Types
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Name
import Grizzle.UserName.Literal
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

pp : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
pp s {ok} = MkProjectPath s ok

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

int4Ty : TypeDesc
int4Ty = TypeScalar ScalarInt4

boolTy : TypeDesc
boolTy = TypeScalar ScalarBool

shortTextTy : TypeDesc
shortTextTy = TypeText [] (BytesAtMost (MkSafeInt 64 Refl))

pos4 : PositiveInt
pos4 = MkPositiveInt 4 Refl

pos10000 : PositiveInt
pos10000 = MkPositiveInt 10000 Refl

sn : (n : Nat) -> {auto 0 ok : isSafeNat n = True} -> SafeNat
sn n {ok} = MkSafeNat n ok

s0, s1, s2, s10, s20 : SafeNat
s0 = sn 0
s1 = sn 1
s2 = sn 2
s10 = sn 10
s20 = sn 20

envelopeOf : Json -> Bytes
envelopeOf body =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", body)
    , ("version", JInt 2) ]))

histFresh : Json
histFresh = JObject [("kind", JString "fresh")]

generateReq : List (SemanticDesc, EmitMap) -> Bytes
generateReq insts =
  envelopeOf (JObject
    [ ("installations", JArray (map (\(d, em) => JObject
        [ ("history", histFresh)
        , ("input", encodeInputJson (unspanned d em))
        , ("installer", JString "bootstrapSuperuser")
        , ("planAdvice", JString "off") ]) insts))
    , ("kind", JString "generate") ])

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

expectOk : String -> Answer -> Either String ()
expectOk _ (AnswerGenerated _) = Right ()
expectOk label (AnswerRefused rs) =
  Left (label ++ ": expected AnswerGenerated, got refusals: "
        ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectOk label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectOk label _ = Left (label ++ ": unexpected answer")

expectRefused : String -> String -> List String -> Answer -> Either String ()
expectRefused label wantCode needles (AnswerRefused rs) =
  let ts = map (\l => (refusalCode l.refusal, renderDoc (refusalMessage l.refusal))) (neToList rs)
      matching = filter (\(c, m) => c == wantCode && all (\nd => isInfixOf nd m) needles) ts in
  if not (isNil matching) then Right ()
  else Left (label ++ ": expected refusal " ++ wantCode ++ " containing " ++ show needles
             ++ ", got: " ++ joinBy "; " (map (\(c, m) => c ++ " " ++ m) ts))
expectRefused label _ _ (AnswerIce ice) = Left (label ++ ": expected refusal, got ICE: " ++ renderDoc (iceDoc ice))
expectRefused label wantCode _ _ = Left (label ++ ": expected refusal " ++ wantCode ++ ", got success")

checkAll : List (Either String ()) -> Either String ()
checkAll rs = case concatMap (\r => case r of { Left e => [e]; Right () => [] }) rs of
  [] => Right ()
  errs => Left (joinBy "\n  - " errs)

-- ===============================================================================================================
-- Part A: g.actionBudget (GZ0311)
-- ===============================================================================================================

budgetConstraint : Name -> Name -> SafeNat -> SafeNat -> SafeNat -> MaxGrowthDesc -> SafeNat -> SafeNat -> SafeNat -> LockScopeDesc -> ConstraintDesc
budgetConstraint ruleName prog trips seeks heap gr passes mats stmts lock =
  MkConstraint ruleName Hidden (RuleActionBudget prog trips seeks heap gr passes mats stmts lock)

studentUnit : LockGroupDesc
studentUnit = MkLockGroup (nm "StudentUnit") (MkNonEmpty (MkAttribute (nm "studentId") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

studentRel : RelationDesc
studentRel =
  MkRelation (nm "Student")
    (DefinitionBase (MkNonEmpty (nm "studentId") []) (WriteMutable (nm "StudentUnit"))
      (MkNonEmpty (MkBaseAttribute (nm "studentId") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "name") shortTextTy WritingCaller
        , MkBaseAttribute (nm "grade") int4Ty WritingCaller ]))

answerRel : RelationDesc
answerRel =
  MkRelation (nm "Answer")
    (DefinitionBase (MkNonEmpty (nm "studentId") [nm "qPos"]) (WriteMutable (nm "StudentUnit"))
      (MkNonEmpty (MkBaseAttribute (nm "studentId") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "qPos") int4Ty WritingCaller
        , MkBaseAttribute (nm "score") int4Ty WritingCaller ]))

rankedItemRel : RelationDesc
rankedItemRel =
  MkRelation (nm "RankedItem")
    (DefinitionBase (MkNonEmpty (nm "bucket") [nm "itemId"]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "bucket") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "itemId") int8Ty WritingCaller
        , MkBaseAttribute (nm "rankScore") int4Ty WritingCaller ]))

flagRel : RelationDesc
flagRel =
  MkRelation (nm "Flag")
    (DefinitionBase (MkNonEmpty (nm "flagId") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "flagId") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "enabled") boolTy WritingCaller ]))

getStudentQ : QueryDesc
getStudentQ =
  MkQuery (nm "getStudent") Many [MkParam (nm "studentId") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "studentId") (ExprParam (nm "studentId"))]]
        []
        (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId"))))
          [MkProjected (nm "name") (HeadTerm (ExprAttribute (safeNat 0) (nm "name")))]))
      []))
    [] [] PremiseNone

answersOfStudentQ : QueryDesc
answersOfStudentQ =
  MkQuery (nm "answersOfStudent") Many [MkParam (nm "studentId") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Answer")) [MkBinding (nm "studentId") (ExprParam (nm "studentId"))]]
        []
        (MkNonEmpty (MkProjected (nm "qPos") (HeadTerm (ExprAttribute (safeNat 0) (nm "qPos"))))
          [MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "score")))]))
      []))
    [] [] PremiseNone

allStudentsQ : QueryDesc
allStudentsQ =
  MkQuery (nm "allStudents") Many []
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Student")) []]
        []
        (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId"))))
          [MkProjected (nm "name") (HeadTerm (ExprAttribute (safeNat 0) (nm "name")))]))
      []))
    [] [nm "Student"] PremiseNone

studentWithAnswersQ : QueryDesc
studentWithAnswersQ =
  let parent = RelRules (MkNonEmpty
        (MkRule [MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "studentId") (ExprParam (nm "studentId"))]]
          []
          (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId"))))
            [MkProjected (nm "name") (HeadTerm (ExprAttribute (safeNat 0) (nm "name")))]))
        [])
      child = RelRules (MkNonEmpty
        (MkRule [MkAtom (SourceRelation (nm "Answer")) [MkBinding (nm "studentId") (ExprOuter (nm "studentId"))]]
          []
          (MkNonEmpty (MkProjected (nm "qPos") (HeadTerm (ExprAttribute (safeNat 0) (nm "qPos"))))
            [MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "score")))]))
        []) in
  MkQuery (nm "studentWithAnswers") Many [MkParam (nm "studentId") (ParamScalar int8Ty)]
    (RelNest parent (nm "answers") Many child) [] [] PremiseNone

answerWithStudentQ : QueryDesc
answerWithStudentQ =
  MkQuery (nm "answerWithStudent") Many [MkParam (nm "studentId") (ParamScalar int8Ty), MkParam (nm "qPos") (ParamScalar int4Ty)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Answer"))
            [MkBinding (nm "studentId") (ExprParam (nm "studentId")), MkBinding (nm "qPos") (ExprParam (nm "qPos"))]
        , MkAtom (SourceRelation (nm "Student"))
            [MkBinding (nm "studentId") (ExprAttribute (safeNat 0) (nm "studentId"))] ]
        []
        (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId"))))
          [ MkProjected (nm "name") (HeadTerm (ExprAttribute (safeNat 1) (nm "name")))
          , MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "score"))) ]))
      []))
    [] [] PremiseNone

unionDedupeQ : QueryDesc
unionDedupeQ =
  MkQuery (nm "unionDedupe") Many [MkParam (nm "idA") (ParamScalar int8Ty), MkParam (nm "idB") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "studentId") (ExprParam (nm "idA"))]]
        []
        (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId")))) []))
      [ MkRule [MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "studentId") (ExprParam (nm "idB"))]]
          []
          (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId")))) []) ]))
    [] [] PremiseNone

rankedPageQ : QueryDesc
rankedPageQ =
  let base = RelRules (MkNonEmpty
        (MkRule [MkAtom (SourceRelation (nm "RankedItem")) [MkBinding (nm "bucket") (ExprParam (nm "bucket"))]]
          []
          (MkNonEmpty (MkProjected (nm "itemId") (HeadTerm (ExprAttribute (safeNat 0) (nm "itemId"))))
            [MkProjected (nm "rankScore") (HeadTerm (ExprAttribute (safeNat 0) (nm "rankScore")))]))
        []) in
  MkQuery (nm "rankedPage") Many [MkParam (nm "bucket") (ParamScalar int8Ty)]
    (RelPage base (MkNonEmpty (MkOrdering (nm "rankScore") Ascending) [MkOrdering (nm "itemId") Ascending]) PagePositioned)
    [] [] PremiseNone

dashboardSnap : SnapshotDesc
dashboardSnap =
  MkSnapshot (nm "dashboardSnap") [MkParam (nm "studentId") (ParamScalar int8Ty)]
    (MkNonEmpty
      (MkSnapshotBody (nm "student") Many
        (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "studentId") (ExprParam (nm "studentId"))]]
            []
            (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 0) (nm "studentId"))))
              [MkProjected (nm "name") (HeadTerm (ExprAttribute (safeNat 0) (nm "name")))]))
          [])) [])
      [ MkSnapshotBody (nm "answers") Many
          (RelRules (MkNonEmpty
            (MkRule [MkAtom (SourceRelation (nm "Answer")) [MkBinding (nm "studentId") (ExprParam (nm "studentId"))]]
              []
              (MkNonEmpty (MkProjected (nm "qPos") (HeadTerm (ExprAttribute (safeNat 0) (nm "qPos"))))
                [MkProjected (nm "score") (HeadTerm (ExprAttribute (safeNat 0) (nm "score")))]))
            [])) [] ])

saveAnswerKeyedW : UpdateProgramDesc
saveAnswerKeyedW =
  let rowsParam = MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "studentId") int8Ty)
                    [MkAttribute (nm "qPos") int4Ty, MkAttribute (nm "score") int4Ty]))
      ch = oneBranch ChangeInsert (nm "Answer") (TuplesParam (nm "rows")) [] in
  oneStratumProgram (nm "saveAnswerKeyed") ModeCall [rowsParam] (MkNonEmpty ch []) [] [] []

setFlagW : UpdateProgramDesc
setFlagW =
  let rowsParam = MkParam (nm "flags") (ParamRelation (MkNonEmpty (MkAttribute (nm "flagId") int8Ty)
                    [MkAttribute (nm "enabled") boolTy]))
      ch = oneBranch ChangeInsert (nm "Flag") (TuplesParam (nm "flags")) [] in
  oneStratumProgram (nm "setFlag") ModeCall [rowsParam] (MkNonEmpty ch []) [] [] []

-- Write reading ungrouped `Flag` in a pre-state outcome arm while `setFlagW` writes `Flag`:
-- `RobustPlan.preStateLocks` has no common declared lock group on `Flag`, so it escalates to whole-table `RelationLock Flag`.
saveAnswerWholeLockW : UpdateProgramDesc
saveAnswerWholeLockW =
  let rowsParam = MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "studentId") int8Ty)
                    [MkAttribute (nm "qPos") int4Ty, MkAttribute (nm "score") int4Ty]))
      flagIdParam = MkParam (nm "flagId") (ParamScalar int8Ty)
      ch = oneBranch ChangeInsert (nm "Answer") (TuplesParam (nm "rows")) []
      preArm = MkOutcomeArm (nm "flagOff")
        (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "Flag")) [MkBinding (nm "flagId") (ExprParam (nm "flagId"))]]
            [ExprCompare CompareEq (ExprAttribute (safeNat 0) (nm "enabled")) (ExprLiteral (ValueBoolean False))]
            (MkNonEmpty (MkProjected (nm "flagId") (HeadTerm (ExprAttribute (safeNat 0) (nm "flagId")))) []))
          []))
        (ArmRefused WhenPresent RefusalConflict) in
  MkUpdateProgram (nm "saveAnswerWholeLock") ModeCall [rowsParam, flagIdParam]
    (oneStratum (MkNonEmpty ch [])) [] [] [] [preArm]

mkBudgetBundle : List ConstraintDesc -> (SemanticDesc, EmitMap)
mkBudgetBundle extraCons =
  let modPath = pp "budget.schema.ts"
      qs = [getStudentQ, answersOfStudentQ, allStudentsQ, studentWithAnswersQ, answerWithStudentQ, unionDedupeQ, rankedPageQ]
      snaps = [dashboardSnap]
      ws = [saveAnswerKeyedW, setFlagW, saveAnswerWholeLockW]
      desc = oneLayer (MkSchema
        (nm "BudApp") noNames [] [] []
        [studentRel, answerRel, rankedItemRel, flagRel]
        extraCons [studentUnit] [] []
        [ MkPolicy (nm "app") (nm "Student") PolicyAll
        , MkPolicy (nm "app") (nm "Answer") PolicyAll
        , MkPolicy (nm "app") (nm "RankedItem") PolicyAll
        , MkPolicy (nm "app") (nm "Flag") PolicyAll ]
        qs snaps ws
        [MkPrincipal (nm "app") [] (map (.name) qs ++ [nm "dashboardSnap"]) (map (.name) ws) [] [] [] [] []]
        [MkLoginRole (nm "client") (MkNonEmpty (nm "app") []) pos4 pos10000]
        [] [] [] [] [])
      exps = map (\q => MkExport DeclQuery Refl q.name modPath q.name) qs
             ++ [MkExport DeclSnapshot Refl (nm "dashboardSnap") modPath (nm "dashboardSnap")]
             ++ map (\w => MkExport DeclUpdateProgram Refl w.name modPath w.name) ws
             ++ [MkExport DeclLoginRole Refl (nm "client") modPath (nm "client")] in
  (desc, MkEmitMap exps)

runOk : (0 pg : Pg19Assumed) -> String -> List (SemanticDesc, EmitMap) -> Either String ()
runOk pg label insts = runReq pg (generateReq insts) >>= expectOk label

runRef : (0 pg : Pg19Assumed) -> String -> String -> List String -> List (SemanticDesc, EmitMap) -> Either String ()
runRef pg label code needles insts = runReq pg (generateReq insts) >>= expectRefused label code needles

actionBudgetChecks : (0 pg : Pg19Assumed) -> Either String ()
actionBudgetChecks pg = checkAll
  [ -- 1. Keyed point read passes tight log budget (1 trip, 1 seek, 1 fetch, log, 0 passes, 0 mats, 1 stmt)
    runOk pg "keyed point read passes tight log budget"
      [mkBudgetBundle [budgetConstraint (nm "pointBudget") (nm "getStudent") s1 s1 s1 BudgetLog s0 s0 s1 LockKeyedOnly]]
  , -- 2. Prefix multi-row read passes outputSeek, refused GZ0311 under log
    runOk pg "prefix read passes outputSeek"
      [mkBudgetBundle [budgetConstraint (nm "prefixOk") (nm "answersOfStudent") s1 s1 s1 BudgetOutputSeek s0 s0 s1 LockKeyedOnly]]
  , runRef pg "prefix read refused under log" "GZ0311" ["`outputSeek`", "maxGrowth `log`"]
      [mkBudgetBundle [budgetConstraint (nm "prefixTooTight") (nm "answersOfStudent") s1 s1 s1 BudgetLog s0 s0 s1 LockKeyedOnly]]
  , -- 3. Whole-table scan + sort refused under outputSeek (logLinear) and under maxUnboundedPasses = 0; passes logLinear + 2 passes
    runRef pg "whole scan refused under outputSeek" "GZ0311" ["`logLinear`", "maxGrowth `outputSeek`"]
      [mkBudgetBundle [budgetConstraint (nm "scanNoFull") (nm "allStudents") s1 s10 s10 BudgetOutputSeek s10 s10 s10 LockKeyedOnly]]
  , runRef pg "whole scan refused under maxUnboundedPasses 0" "GZ0311" ["unbounded passes", "exceeds maxUnboundedPasses 0"]
      [mkBudgetBundle [budgetConstraint (nm "scanNoPass") (nm "allStudents") s1 s10 s10 BudgetLogLinear s0 s10 s10 LockKeyedOnly]]
  , runOk pg "whole scan passes logLinear + 2 unbounded passes"
      [mkBudgetBundle [budgetConstraint (nm "scanAllowed") (nm "allStudents") s1 s10 s10 BudgetLogLinear s2 s10 s10 LockKeyedOnly]]
  , -- 4. Nested child read (2 trips, 2 stmts): passes (2,2), refused under maxTrips = 1 and maxStatements = 1
    runOk pg "nested child read passes 2 trips / 2 stmts"
      [mkBudgetBundle [budgetConstraint (nm "nestOk") (nm "studentWithAnswers") s2 s2 s2 BudgetOutputSeek s1 s1 s2 LockKeyedOnly]]
  , runRef pg "nested child refused under maxTrips 1" "GZ0311" ["wire trips 2 exceeds maxTrips 1", "nested child"]
      [mkBudgetBundle [budgetConstraint (nm "nestTrips") (nm "studentWithAnswers") s1 s10 s10 BudgetSuperLinear s10 s10 s10 LockKeyedOnly]]
  , runRef pg "nested child refused under maxStatements 1" "GZ0311" ["emitted statements 2 exceeds maxStatements 1"]
      [mkBudgetBundle [budgetConstraint (nm "nestStmts") (nm "studentWithAnswers") s10 s10 s10 BudgetSuperLinear s10 s10 s1 LockKeyedOnly]]
  , -- 5. Join read (2 seeks, 2 heap fetches): passes (2,2), refused under maxIndexSeeks = 1 and maxHeapFetches = 1
    runOk pg "2-table keyed join passes 2 seeks / 2 heap fetches"
      [mkBudgetBundle [budgetConstraint (nm "joinOk") (nm "answerWithStudent") s1 s2 s2 BudgetLog s0 s0 s1 LockKeyedOnly]]
  , runRef pg "join refused under maxIndexSeeks 1" "GZ0311" ["index seeks 2 exceeds maxIndexSeeks 1"]
      [mkBudgetBundle [budgetConstraint (nm "joinSeeks") (nm "answerWithStudent") s1 s1 s10 BudgetSuperLinear s10 s10 s10 LockKeyedOnly]]
  , runRef pg "join refused under maxHeapFetches 1" "GZ0311" ["heap fetches 2 exceeds maxHeapFetches 1"]
      [mkBudgetBundle [budgetConstraint (nm "joinHeap") (nm "answerWithStudent") s1 s10 s1 BudgetSuperLinear s10 s10 s10 LockKeyedOnly]]
  , -- 6. Deduplicating RuleSet union requires materialization: refused under maxMaterializations = 0
    runRef pg "deduplicating union refused under maxMaterializations 0" "GZ0311" ["materializations", "exceeds maxMaterializations 0"]
      [mkBudgetBundle [budgetConstraint (nm "unionMat") (nm "unionDedupe") s1 s10 s10 BudgetSuperLinear s10 s0 s10 LockKeyedOnly]]
  , -- 7. Snapshot sums statements/seeks across bodies at trips = 1
    runOk pg "2-body snapshot passes 1 trip / 2 seeks / 2 stmts"
      [mkBudgetBundle [budgetConstraint (nm "snapOk") (nm "dashboardSnap") s1 s2 s2 BudgetOutputSeek s0 s0 s2 LockKeyedOnly]]
  , runRef pg "2-body snapshot refused under maxStatements 1" "GZ0311" ["emitted statements 2 exceeds maxStatements 1"]
      [mkBudgetBundle [budgetConstraint (nm "snapStmts") (nm "dashboardSnap") s1 s10 s10 BudgetSuperLinear s10 s10 s1 LockKeyedOnly]]
  , -- 8. Positioned page counts rank-index seek (+1 seek/fetch): passes 2 seeks, refused under maxIndexSeeks 1
    runOk pg "positioned page passes 2 index seeks"
      [mkBudgetBundle [budgetConstraint (nm "posOk") (nm "rankedPage") s1 s2 s2 BudgetOutputSeek s0 s1 s1 LockKeyedOnly]]
  , runRef pg "positioned page refused under maxIndexSeeks 1" "GZ0311" ["index seeks 2 exceeds maxIndexSeeks 1"]
      [mkBudgetBundle [budgetConstraint (nm "posSeeks") (nm "rankedPage") s1 s1 s10 BudgetSuperLinear s10 s10 s10 LockKeyedOnly]]
  , -- 9. Write lockScope: keyedOnly accepts keyed-only write, refuses whole-table RelationLock!
    runOk pg "keyed write passes lockScope keyedOnly"
      [mkBudgetBundle [budgetConstraint (nm "keyedWriteOk") (nm "saveAnswerKeyed") s1 s10 s10 BudgetSuperLinear s10 s10 s10 LockKeyedOnly]]
  , runRef pg "write with whole-table RelationLock refused under lockScope keyedOnly" "GZ0311"
      ["RelationLock", "`keyedOnly`", "advisory lock on `BudApp.Flag`"]
      [mkBudgetBundle [budgetConstraint (nm "wholeLockRefused") (nm "saveAnswerWholeLock") s1 s20 s20 BudgetSuperLinear s10 s10 s20 LockKeyedOnly]]
  , runOk pg "write with whole-table RelationLock passes under allowWholeRelation"
      [mkBudgetBundle [budgetConstraint (nm "wholeLockAllowed") (nm "saveAnswerWholeLock") s1 s20 s20 BudgetSuperLinear s10 s10 s20 LockAllowWholeRelation]]
  , -- 10. Unknown program target refused cleanly (zero ICE)
    runRef pg "unknown program in actionBudget refuses cleanly" "GZ0105" []
      [mkBudgetBundle [budgetConstraint (nm "missingProg") (nm "doesNotExist") s1 s1 s1 BudgetLog s0 s0 s1 LockKeyedOnly]]
  ]

-- ===============================================================================================================
-- Part B: g.noForeignRoot (GZ1112)
-- ===============================================================================================================

pubInst : (SemanticDesc, EmitMap)
pubInst =
  let modPath = pp "pub.schema.ts"
      stdRel = MkRelation (nm "Standard")
        (DefinitionBase (MkNonEmpty (nm "stdId") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "stdId") int8Ty WritingCaller)
            [MkBaseAttribute (nm "maxScore") int4Ty WritingCaller]))
      pub = MkPublication (nm "standards") (nm "Standard")
        (MkNonEmpty (nm "stdId") [nm "maxScore"])
        (MkNonEmpty (MkRecipient (nm "Con") (nm "localUser")) [MkRecipient (nm "Con") (nm "staff")])
      desc = oneLayer (MkSchema
        (nm "Pub") noNames [] [] [] [stdRel] [] [] [] [] [] [] [] []
        [MkPrincipal (nm "pubAdmin") [] [] [] [] [] [] [] []]
        [MkLoginRole (nm "pubApp") (MkNonEmpty (nm "pubAdmin") []) pos4 pos10000]
        [] [pub] [] [] [])
      exps = [MkExport DeclLoginRole Refl (nm "pubApp") modPath (nm "pubApp")] in
  (desc, MkEmitMap exps)

conUnit : LockGroupDesc
conUnit = MkLockGroup (nm "ConUnit") (MkNonEmpty (MkAttribute (nm "id") int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

importedStdRel : RelationDesc
importedStdRel = MkRelation (nm "ImportedStd")
  (DefinitionImported (MkNonEmpty (nm "stdId") [])
    (MkImportSource (nm "Pub") (nm "Pub") (nm "standards") SameBundle)
    (MkNonEmpty (MkAttribute (nm "stdId") int8Ty) [MkAttribute (nm "maxScore") int4Ty]))

localRecRel : RelationDesc
localRecRel = MkRelation (nm "LocalRec")
  (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "ConUnit"))
    (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
      [MkBaseAttribute (nm "val") int4Ty WritingCaller]))

fkRecRel : RelationDesc
fkRecRel = MkRelation (nm "FkRec")
  (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
      [MkBaseAttribute (nm "stdId") int8Ty WritingCaller]))

lawRecRel : RelationDesc
lawRecRel = MkRelation (nm "LawRec")
  (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "ConUnit"))
    (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
      [ MkBaseAttribute (nm "stdId") int8Ty WritingCaller
      , MkBaseAttribute (nm "score") int4Ty WritingCaller ]))

derivedOverImportRel : RelationDesc
derivedOverImportRel = MkRelation (nm "DerivedOverImport")
  (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
    (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "maxScore") int4Ty])
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "FkRec")) []
        , MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprAttribute (safeNat 0) (nm "stdId"))] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "maxScore") (HeadTerm (ExprAttribute (safeNat 1) (nm "maxScore")))]))
      []))
    [])

fkConDecl : ConstraintDesc
fkConDecl = MkConstraint (nm "FkRecToStd") Hidden
  (RuleInclusion
    (MkSide (nm "FkRec") (MkNonEmpty (TermAttribute (nm "stdId")) []) [])
    (MkSide (nm "ImportedStd") (MkNonEmpty (TermAttribute (nm "stdId")) []) []))

lawConDecl : ConstraintDesc
lawConDecl = MkConstraint (nm "LawScoreBounded") Hidden
  (RuleDenial (RelRules (MkNonEmpty
    (MkRule
      [ MkAtom (SourceRelation (nm "LawRec")) []
      , MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprAttribute (safeNat 0) (nm "stdId"))] ]
      [ExprCompare CompareGt (ExprAttribute (safeNat 0) (nm "score")) (ExprAttribute (safeNat 1) (nm "maxScore"))]
      (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
    [])))

qLocalDecl : QueryDesc
qLocalDecl = MkQuery (nm "qLocal") Many [MkParam (nm "id") (ParamScalar int8Ty)]
  (RelRules (MkNonEmpty
    (MkRule [MkAtom (SourceRelation (nm "LocalRec")) [MkBinding (nm "id") (ExprParam (nm "id"))]] []
      (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
        [MkProjected (nm "val") (HeadTerm (ExprAttribute (safeNat 0) (nm "val")))]))
    [])) [] [] PremiseNone

qDirectImportDecl : QueryDesc
qDirectImportDecl = MkQuery (nm "qDirectImport") Many [MkParam (nm "stdId") (ParamScalar int8Ty)]
  (RelRules (MkNonEmpty
    (MkRule [MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprParam (nm "stdId"))]] []
      (MkNonEmpty (MkProjected (nm "stdId") (HeadTerm (ExprAttribute (safeNat 0) (nm "stdId"))))
        [MkProjected (nm "maxScore") (HeadTerm (ExprAttribute (safeNat 0) (nm "maxScore")))]))
    [])) [] [] PremiseNone

qDerivedImportDecl : QueryDesc
qDerivedImportDecl = MkQuery (nm "qDerivedImport") Many [MkParam (nm "id") (ParamScalar int8Ty)]
  (RelRules (MkNonEmpty
    (MkRule [MkAtom (SourceRelation (nm "DerivedOverImport")) [MkBinding (nm "id") (ExprParam (nm "id"))]] []
      (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
        [MkProjected (nm "maxScore") (HeadTerm (ExprAttribute (safeNat 0) (nm "maxScore")))]))
    [])) [] [] PremiseNone

snapImportDecl : SnapshotDesc
snapImportDecl = MkSnapshot (nm "snapImport") [MkParam (nm "id") (ParamScalar int8Ty), MkParam (nm "stdId") (ParamScalar int8Ty)]
  (MkNonEmpty
    (MkSnapshotBody (nm "loc") Many
      (RelRules (MkNonEmpty
        (MkRule [MkAtom (SourceRelation (nm "LocalRec")) [MkBinding (nm "id") (ExprParam (nm "id"))]] []
          (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
        [])) [])
    [ MkSnapshotBody (nm "imp") Many
        (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprParam (nm "stdId"))]] []
            (MkNonEmpty (MkProjected (nm "stdId") (HeadTerm (ExprAttribute (safeNat 0) (nm "stdId")))) []))
          [])) [] ])

wLocalDecl : UpdateProgramDesc
wLocalDecl = oneStratumProgram (nm "wLocal") ModeCall
  [MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "val") int4Ty]))]
  (MkNonEmpty (oneBranch ChangeInsert (nm "LocalRec") (TuplesParam (nm "rows")) []) []) [] [] []

wGuardImportDecl : UpdateProgramDesc
wGuardImportDecl = oneStratumProgram (nm "wGuardImport") ModeCall
  [ MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "val") int4Ty]))
  , MkParam (nm "stdId") (ParamScalar int8Ty) ]
  (MkNonEmpty (oneBranch ChangeInsert (nm "LocalRec")
    (TuplesExpr (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelationParam (nm "rows")) []
        , MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprParam (nm "stdId"))] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "val") (HeadTerm (ExprAttribute (safeNat 0) (nm "val")))]))
      [])))
    []) [])
  [] [] []

wReadBackImportDecl : UpdateProgramDesc
wReadBackImportDecl = oneStratumProgram (nm "wReadBackImport") ModeCall
  [ MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "val") int4Ty]))
  , MkParam (nm "stdId") (ParamScalar int8Ty) ]
  (MkNonEmpty (oneBranch ChangeInsert (nm "LocalRec") (TuplesParam (nm "rows")) []) [])
  [MkReadBack (nm "std") (RelRules (MkNonEmpty
    (MkRule [MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprParam (nm "stdId"))]] []
      (MkNonEmpty (MkProjected (nm "maxScore") (HeadTerm (ExprAttribute (safeNat 0) (nm "maxScore")))) []))
    []))] [] []

wOutcomeImportDecl : UpdateProgramDesc
wOutcomeImportDecl = MkUpdateProgram (nm "wOutcomeImport") ModeCall
  [ MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "val") int4Ty]))
  , MkParam (nm "stdId") (ParamScalar int8Ty) ]
  (oneStratum (MkNonEmpty (oneBranch ChangeInsert (nm "LocalRec") (TuplesParam (nm "rows")) []) []))
  [] [] []
  [MkOutcomeArm (nm "noStd")
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "ImportedStd")) [MkBinding (nm "stdId") (ExprParam (nm "stdId"))]] []
        (MkNonEmpty (MkProjected (nm "stdId") (HeadTerm (ExprAttribute (safeNat 0) (nm "stdId")))) []))
      []))
    (ArmRefused WhenAbsent RefusalConflict)]

wCrossFkDecl : UpdateProgramDesc
wCrossFkDecl = oneStratumProgram (nm "wCrossFk") ModeCall
  [MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") int8Ty) [MkAttribute (nm "stdId") int8Ty]))]
  (MkNonEmpty (oneBranch ChangeInsert (nm "FkRec") (TuplesParam (nm "rows")) []) []) [] [] []

wLawProbeDecl : UpdateProgramDesc
wLawProbeDecl = oneStratumProgram (nm "wLawProbe") ModeCall
  [MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") int8Ty)
    [MkAttribute (nm "stdId") int8Ty, MkAttribute (nm "score") int4Ty]))]
  (MkNonEmpty (oneBranch ChangeInsert (nm "LawRec") (TuplesParam (nm "rows")) []) []) [] [] []

mkConInst : List ConstraintDesc -> List Name -> List Name -> List ReleaseDesc -> (SemanticDesc, EmitMap)
mkConInst extraCons localReads localWrites localReleases =
  let modPath = pp "con.schema.ts"
      allQs = [qLocalDecl, qDirectImportDecl, qDerivedImportDecl]
      allWs = [wLocalDecl, wGuardImportDecl, wReadBackImportDecl, wOutcomeImportDecl, wCrossFkDecl, wLawProbeDecl]
      localFkPol = if elem (nm "qDerivedImport") localReads || elem (nm "wCrossFk") localWrites
                     then [MkPolicy (nm "localUser") (nm "FkRec") PolicyAll]
                     else []
      desc = oneLayer (MkSchema
        (nm "Con") noNames [] [] []
        [importedStdRel, localRecRel, fkRecRel, lawRecRel, derivedOverImportRel]
        ([fkConDecl, lawConDecl] ++ extraCons) [conUnit] [] []
        ([MkPolicy (nm "localUser") (nm "LocalRec") PolicyAll] ++ localFkPol ++
         [ MkPolicy (nm "staff") (nm "LocalRec") PolicyAll
         , MkPolicy (nm "staff") (nm "FkRec") PolicyAll
         , MkPolicy (nm "staff") (nm "LawRec") PolicyAll ])
        allQs [snapImportDecl] allWs
        [ MkPrincipal (nm "localUser") [] localReads localWrites localReleases [] [] [] []
        , MkPrincipal (nm "staff") [] (map (.name) allQs ++ [nm "snapImport"]) (map (.name) allWs) [] [] [] [] [] ]
        [MkLoginRole (nm "conApp") (MkNonEmpty (nm "localUser") [nm "staff"]) pos4 pos10000]
        [] [] [] [] [])
      exps = map (\q => MkExport DeclQuery Refl q.name modPath q.name) allQs
             ++ [MkExport DeclSnapshot Refl (nm "snapImport") modPath (nm "snapImport")]
             ++ map (\w => MkExport DeclUpdateProgram Refl w.name modPath w.name) allWs
             ++ [MkExport DeclLoginRole Refl (nm "conApp") modPath (nm "conApp")] in
  (desc, MkEmitMap exps)

isoProg : Name -> Name -> ConstraintDesc
isoProg r p = MkConstraint r Hidden (RuleNoForeignRoot (ForeignRootProgram p))

isoPrin : Name -> Name -> ConstraintDesc
isoPrin r p = MkConstraint r Hidden (RuleNoForeignRoot (ForeignRootPrincipal p))

noForeignRootChecks : (0 pg : Pg19Assumed) -> Either String ()
noForeignRootChecks pg =
  let localR = [nm "qLocal"]
      localW = [nm "wLocal"] in
  checkAll
    [ runOk pg "local query and write pass noForeignRoot"
        [mkConInst [isoProg (nm "isoLocalQ") (nm "qLocal"), isoProg (nm "isoLocalW") (nm "wLocal")] localR localW [], pubInst]
    , runRef pg "direct import read refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`", "via `direct`"]
        [mkConInst [isoProg (nm "isoDirect") (nm "qDirectImport")] localR localW [], pubInst]
    , runRef pg "derived over import read refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`", "via `derived`", "`Con.DerivedOverImport`"]
        [mkConInst [isoProg (nm "isoDerived") (nm "qDerivedImport")] localR localW [], pubInst]
    , runRef pg "snapshot reading import refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`", "via `direct`"]
        [mkConInst [isoProg (nm "isoSnap") (nm "snapImport")] localR localW [], pubInst]
    , runRef pg "write guard reading import refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`", "via `guard`"]
        [mkConInst [isoProg (nm "isoGuard") (nm "wGuardImport")] localR localW [], pubInst]
    , runRef pg "write readBack reading import refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`"]
        [mkConInst [isoProg (nm "isoReadBack") (nm "wReadBackImport")] localR localW [], pubInst]
    , runRef pg "write outcomeArm reading import refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`"]
        [mkConInst [isoProg (nm "isoOutcome") (nm "wOutcomeImport")] localR localW [], pubInst]
    , runRef pg "write cross-root FK refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`", "via `foreignKey`", "`Con.FkRecToStd`"]
        [mkConInst [isoProg (nm "isoFk") (nm "wCrossFk")] localR localW [], pubInst]
    , runRef pg "write commit law probe over import refused GZ1112" "GZ1112"
        ["`Con.ImportedStd`", "publisher `Pub`", "via `lawProbe`", "`Con.LawScoreBounded`"]
        [mkConInst [isoProg (nm "isoLaw") (nm "wLawProbe")] localR localW [], pubInst]
    , runOk pg "isolated principal serving only local programs passes"
        [mkConInst [isoPrin (nm "isoLocalUser") (nm "localUser")] [nm "qLocal"] [nm "wLocal"] [], pubInst]
    , runRef pg "isolated principal with import-reading query refused GZ1112" "GZ1112"
        ["served by", "`Con.ImportedStd`", "via `derived`"]
        [mkConInst [isoPrin (nm "isoLocalUser") (nm "localUser")] [nm "qLocal", nm "qDerivedImport"] [nm "wLocal"] [], pubInst]
    , runRef pg "isolated principal with cross-root FK write refused GZ1112" "GZ1112"
        ["served by", "`Con.ImportedStd`", "via `foreignKey`"]
        [mkConInst [isoPrin (nm "isoLocalUser") (nm "localUser")] [nm "qLocal"] [nm "wLocal", nm "wCrossFk"] [], pubInst]
    , runRef pg "unknown program in noForeignRoot refuses cleanly" "GZ0105" []
        [mkConInst [isoProg (nm "badIsoProg") (nm "noSuchProg")] [nm "qLocal"] [nm "wLocal"] [], pubInst]
    , runRef pg "unknown principal in noForeignRoot refuses cleanly" "GZ0105" []
        [mkConInst [isoPrin (nm "badIsoPrin") (nm "noSuchPrin")] [nm "qLocal"] [nm "wLocal"] [], pubInst]
    ]

covering
main : IO ()
main = do
  pg <- assumePg19
  case checkAll [actionBudgetChecks pg, noForeignRootChecks pg] of
    Right () => putStrLn "PipelineBudgetIsolationTest: ok"
    Left msg => do
      putStrLn ("PipelineBudgetIsolationTest FAILED:\n  - " ++ msg)
      exitFailure
