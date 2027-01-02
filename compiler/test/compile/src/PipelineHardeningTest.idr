||| End-to-end compiler tests for speed/compiler-hardening:
||| 1. JOIN_ORDER selectivity & KeySeek-before-PrefixSeek:
|||    (a) readOwnSittingByPublicId.slots shape: KeySeek Sitting(publicAssignmentId=$1, studentId=$2)
|||        JOIN PrefixSeek SittingSlot(studentId=$2, sittingId) ORDER BY label, code, questionPosition
|||        must emit JOIN_ORDER(g__0 g__1) (Sitting FIRST!) and NESTED_LOOP_PLAIN(g__1), NEVER
|||        JOIN_ORDER(g__1 g__0) or HASH_JOIN(g__0).
|||    (b) readSittingTimebackExports.questionRefs shape: PrefixSeek TimebackExportLedger(studentId=$2, sittingId=$1)
|||        JOIN PrefixSeek TimebackExportQuestionRef(studentId=$2, eventId) ORDER BY eventId, questionPosition
|||        must emit JOIN_ORDER(g__0 g__1) (TimebackExportLedger FIRST!) and NESTED_LOOP_PLAIN(g__1),
|||        NEVER JOIN_ORDER(g__1 g__0).
module PipelineHardeningTest

import Data.List
import Data.String
import Data.Vect
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Check.ExternalCatalog
import Grizzle.Check.Installation
import Grizzle.Logical.Build
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Analysis.Delta.Term
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

nRoot, nApp, nAppLogin : Name
nRoot = MkName "SpeedTest" Refl
nApp = MkName "app" Refl
nAppLogin = MkName "app_login" Refl

nSitting, nSittingSlot, nSittingPubKey, nSlotSittingFk : Name
nSitting = MkName "Sitting" Refl
nSittingSlot = MkName "SittingSlot" Refl
nSittingPubKey = MkName "SittingPublicAssignmentIdKey" Refl
nSlotSittingFk = MkName "SittingSlotSittingFk" Refl

nLedger, nQRef, nQRefLedgerFk : Name
nLedger = MkName "TimebackExportLedger" Refl
nQRef = MkName "TimebackExportQuestionRef" Refl
nQRefLedgerFk = MkName "TimebackExportQuestionRefLedgerFk" Refl

nItemSnap, nSnapRec, nItemSnapSlotFk, nSnapRecSnapFk : Name
nItemSnap = MkName "ItemSnapshot" Refl
nSnapRec = MkName "SnapshotRecord" Refl
nItemSnapSlotFk = MkName "ItemSnapshotSlotFk" Refl
nSnapRecSnapFk = MkName "SnapshotRecordSnapshotFk" Refl

nStudentId, nSittingId, nPubId, nEventId, nQPos, nLabel, nCode, nSnapSeq, nFieldKey : Name
nStudentId = MkName "studentId" Refl
nSittingId = MkName "sittingId" Refl
nPubId = MkName "publicAssignmentId" Refl
nEventId = MkName "eventId" Refl
nQPos = MkName "questionPosition" Refl
nLabel = MkName "label" Refl
nCode = MkName "code" Refl
nSnapSeq = MkName "snapshotSeq" Refl
nFieldKey = MkName "fieldKey" Refl

nReadSlotsByPubId, nReadExports, nReadAnswersSnaps, nReadAnswersSnapsBySlot, nReadAnswersRecs : Name
nReadSlotsByPubId = MkName "readOwnSlotsByPublicId" Refl
nReadExports = MkName "readSittingTimebackExports" Refl
nReadAnswersSnaps = MkName "readSittingAnswersSnapshots" Refl
nReadAnswersSnapsBySlot = MkName "readSittingAnswersSnapshotsBySlot" Refl
nReadAnswersRecs = MkName "readSittingAnswersRecords" Refl

nStudent, nStudentEmail, nStudentPubKey, nStudentEmailFk : Name
nStudent = MkName "Student" Refl
nStudentEmail = MkName "StudentEmail" Refl
nStudentPubKey = MkName "StudentPublicUserIdKey" Refl
nStudentEmailFk = MkName "StudentEmailStudentFk" Refl

nPublicUserId, nEmail : Name
nPublicUserId = MkName "publicUserId" Refl
nEmail = MkName "email" Refl

nListAdminUsers, nListAdminStudents, nUnkeyedJoinExports, nMixedUnionSlots : Name
nListAdminUsers = MkName "listAdminUsers" Refl
nListAdminStudents = MkName "listAdminStudents" Refl
nUnkeyedJoinExports = MkName "unkeyedJoinExports" Refl
nMixedUnionSlots = MkName "mixedUnionSlots" Refl

-- Commit 4 names (derived storage: TeacherStopped*, SittingHasFailedCategory, SittingHasUnresolvedOrUnjudgeableItem,
-- SittingInitialOutcome, antijoin LatestResultAdjustment, SittingEffectiveOutcome, plus negative controls)
nProctoringSession, nProctoringEvent, nTeacherStoppedByEvent, nTeacherStoppedSitting : Name
nProctoringSession = MkName "ProctoringSession" Refl
nProctoringEvent = MkName "ProctoringEvent" Refl
nTeacherStoppedByEvent = MkName "TeacherStoppedByEvent" Refl
nTeacherStoppedSitting = MkName "TeacherStoppedSitting" Refl

nSittingResult, nSittingCatOutcome, nItemGrade, nResultAdjustment, nPause : Name
nSittingResult = MkName "SittingResult" Refl
nSittingCatOutcome = MkName "SittingCategoryOutcome" Refl
nItemGrade = MkName "ItemGrade" Refl
nResultAdjustment = MkName "ResultAdjustment" Refl
nPause = MkName "Pause" Refl

nSittingHasFailedCat, nSittingHasUnresolved, nSittingInitialPassed, nSittingInitialOutcome : Name
nSittingHasFailedCat = MkName "SittingHasFailedCategory" Refl
nSittingHasUnresolved = MkName "SittingHasUnresolvedOrUnjudgeableItem" Refl
nSittingInitialPassed = MkName "SittingInitialPassed" Refl
nSittingInitialOutcome = MkName "SittingInitialOutcome" Refl

nLatestAdj, nSittingEffOutcome, nPaused, nListed, nLatestAdjSeqGroupBy : Name
nLatestAdj = MkName "LatestResultAdjustment" Refl
nSittingEffOutcome = MkName "SittingEffectiveOutcome" Refl
nPaused = MkName "Paused" Refl
nListed = MkName "Listed" Refl
nLatestAdjSeqGroupBy = MkName "LatestResultAdjustmentSeqGroupBy" Refl

nGeneration, nEventSeq, nStateKind, nDetailKind, nCatName, nPassed, nGradeKind : Name
nGeneration = MkName "generation" Refl
nEventSeq = MkName "eventSeq" Refl
nStateKind = MkName "stateKind" Refl
nDetailKind = MkName "detailKind" Refl
nCatName = MkName "categoryName" Refl
nPassed = MkName "passed" Refl
nGradeKind = MkName "gradeKind" Refl

nScoreBps, nAdjSeq, nVerdict, nOrigPassed, nEffPassed : Name
nScoreBps = MkName "scoreBps" Refl
nAdjSeq = MkName "adjustmentSeq" Refl
nVerdict = MkName "verdict" Refl
nOrigPassed = MkName "originalPassed" Refl
nEffPassed = MkName "effectivePassed" Refl

nReadStoppedByEvent, nReadStoppedSitting, nReadInitialOrdered, nReadEffBySitting, nReadEffOrdered : Name
nReadStoppedByEvent = MkName "readStoppedByEvent" Refl
nReadStoppedSitting = MkName "readStoppedSitting" Refl
nReadInitialOrdered = MkName "readInitialOutcomesOrdered" Refl
nReadEffBySitting = MkName "readEffectiveOutcomeBySitting" Refl
nReadEffOrdered = MkName "readEffectiveOutcomesOrdered" Refl

nReadNotPaused, nReadListed, nReadLatestSeqGroupBy : Name
nReadNotPaused = MkName "readNotPaused" Refl
nReadListed = MkName "readListed" Refl
nReadLatestSeqGroupBy = MkName "readLatestAdjSeqGroupBy" Refl

nRecordEvent, nRecordSession, nRecordResult, nRecordCat, nRecordItemGrade, nRecordAdj : Name
nRecordEvent = MkName "recordProctoringEvent" Refl
nRecordSession = MkName "recordProctoringSession" Refl
nRecordResult = MkName "recordSittingResult" Refl
nRecordCat = MkName "recordCatOutcome" Refl
nRecordItemGrade = MkName "recordItemGrade" Refl
nRecordAdj = MkName "recordResultAdjustment" Refl

nEventsParam, nSessionsParam, nResultsParam, nCatsParam, nGradesParam, nAdjsParam : Name
nEventsParam = MkName "events" Refl
nSessionsParam = MkName "sessions" Refl
nResultsParam = MkName "results" Refl
nCatsParam = MkName "cats" Refl
nGradesParam = MkName "grades" Refl
nAdjsParam = MkName "adjustments" Refl

pos1 : PositiveInt
pos1 = MkPositiveInt 1 Refl

pos4 : PositiveInt
pos4 = MkPositiveInt 4 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

safe64 : SafeInt
safe64 = MkSafeInt 64 Refl

tInt8 : TypeDesc
tInt8 = TypeScalar ScalarInt8

tBool : TypeDesc
tBool = TypeScalar ScalarBool

tText64 : TypeDesc
tText64 = TypeText [] (BytesAtMost safe64)

vInt : String -> ValueDesc
vInt s = ValueTyped tInt8 s

vBool : Bool -> ValueDesc
vBool = ValueBoolean

sittingRel : RelationDesc
sittingRel =
  MkRelation nSitting
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nPubId tInt8 WritingCaller ]))

sittingSlotRel : RelationDesc
sittingSlotRel =
  MkRelation nSittingSlot
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nQPos]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nQPos tInt8 WritingCaller
        , MkBaseAttribute nLabel tText64 WritingCaller
        , MkBaseAttribute nCode tText64 WritingCaller ]))

ledgerRel : RelationDesc
ledgerRel =
  MkRelation nLedger
    (DefinitionBase (MkNonEmpty nStudentId [nEventId]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nEventId tInt8 WritingCaller
        , MkBaseAttribute nSittingId tInt8 WritingCaller ]))

qRefRel : RelationDesc
qRefRel =
  MkRelation nQRef
    (DefinitionBase (MkNonEmpty nStudentId [nEventId, nQPos]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nEventId tInt8 WritingCaller
        , MkBaseAttribute nQPos tInt8 WritingCaller
        , MkBaseAttribute nLabel tText64 WritingCaller ]))

itemSnapRel : RelationDesc
itemSnapRel =
  MkRelation nItemSnap
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nQPos, nSnapSeq]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nQPos tInt8 WritingCaller
        , MkBaseAttribute nSnapSeq tInt8 WritingCaller
        , MkBaseAttribute nLabel tText64 WritingCaller ]))

snapRecRel : RelationDesc
snapRecRel =
  MkRelation nSnapRec
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nQPos, nSnapSeq, nFieldKey]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nQPos tInt8 WritingCaller
        , MkBaseAttribute nSnapSeq tInt8 WritingCaller
        , MkBaseAttribute nFieldKey tText64 WritingCaller
        , MkBaseAttribute nCode tText64 WritingCaller ]))

sittingPubKey : ConstraintDesc
sittingPubKey =
  MkConstraint nSittingPubKey Disclosed
    (RuleKey (MkSide nSitting (MkNonEmpty (TermAttribute nPubId) []) []))

slotSittingFk : ConstraintDesc
slotSittingFk =
  MkConstraint nSlotSittingFk Disclosed
    (RuleInclusion
      (MkSide nSittingSlot (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) [])
      (MkSide nSitting (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) []))

qRefLedgerFk : ConstraintDesc
qRefLedgerFk =
  MkConstraint nQRefLedgerFk Disclosed
    (RuleInclusion
      (MkSide nQRef (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nEventId]) [])
      (MkSide nLedger (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nEventId]) []))

itemSnapSlotFk : ConstraintDesc
itemSnapSlotFk =
  MkConstraint nItemSnapSlotFk Disclosed
    (RuleInclusion
      (MkSide nItemSnap (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nQPos]) [])
      (MkSide nSittingSlot (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nQPos]) []))

snapRecSnapFk : ConstraintDesc
snapRecSnapFk =
  MkConstraint nSnapRecSnapFk Disclosed
    (RuleInclusion
      (MkSide nSnapRec (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nQPos, TermAttribute nSnapSeq]) [])
      (MkSide nItemSnap (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nQPos, TermAttribute nSnapSeq]) []))

-- Case 1a: Sitting(publicAssignmentId = $1, studentId = $2) JOIN SittingSlot(studentId = $2, sittingId = Sitting.sittingId)
-- ORDER BY label ASC, code ASC, questionPosition ASC
qReadSlotsByPubId : QueryDesc
qReadSlotsByPubId =
  MkQuery nReadSlotsByPubId Many
    [ MkParam nPubId (ParamScalar tInt8)
    , MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSitting)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nPubId (ExprParam nPubId) ]
          , MkAtom (SourceRelation nSittingSlot)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
          []
          (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 1) nQPos)))
            [ MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 1) nLabel))
            , MkProjected nCode (HeadTerm (ExprAttribute (safeNat 1) nCode)) ]))
        []))
      (MkNonEmpty (MkOrdering nLabel Ascending) [MkOrdering nCode Ascending, MkOrdering nQPos Ascending]))
    [] [] PremiseNone

-- Case 1b: TimebackExportLedger(studentId = $2, sittingId = $1, eventId)
-- JOIN TimebackExportQuestionRef(studentId = $2, eventId = Ledger.eventId, questionPosition, label)
-- ORDER BY eventId ASC, questionPosition ASC
qReadExports : QueryDesc
qReadExports =
  MkQuery nReadExports Many
    [ MkParam nSittingId (ParamScalar tInt8)
    , MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nLedger)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId) ]
          , MkAtom (SourceRelation nQRef)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nEventId (ExprAttribute (safeNat 0) nEventId) ] ]
          []
          (MkNonEmpty (MkProjected nEventId (HeadTerm (ExprAttribute (safeNat 0) nEventId)))
            [ MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 1) nQPos))
            , MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 1) nLabel)) ]))
        []))
      (MkNonEmpty (MkOrdering nEventId Ascending) [MkOrdering nQPos Ascending]))
    [] [] PremiseNone

-- Case 2a: Unbounded outer ItemSnapshot(studentId=$2, sittingId=$1) JOIN KeySeek inner SittingSlot(studentId=$2, sittingId=$1, questionPosition)
-- ordered by (questionPosition, snapshotSeq): ItemSnapshot leads without sort and probes SittingSlot__pkey (KeySeek, atMost 1) via NESTED_LOOP_PLAIN
-- (preserving KeySeek inner probes like endTestLevelSittings / currentPassCounts).
qReadAnswersSnaps : QueryDesc
qReadAnswersSnaps =
  MkQuery nReadAnswersSnaps Many
    [ MkParam nSittingId (ParamScalar tInt8)
    , MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingSlot)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId) ]
          , MkAtom (SourceRelation nItemSnap)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId)
              , MkBinding nQPos (ExprAttribute (safeNat 0) nQPos) ] ]
          []
          (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 0) nQPos)))
            [ MkProjected nSnapSeq (HeadTerm (ExprAttribute (safeNat 1) nSnapSeq))
            , MkProjected nCode (HeadTerm (ExprAttribute (safeNat 0) nCode))
            , MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 1) nLabel)) ]))
        []))
      (MkNonEmpty (MkOrdering nQPos Ascending) [MkOrdering nSnapSeq Ascending]))
    [] [] PremiseNone

-- Case 2b: Same-scope UnboundedRows x UnboundedRows equijoin SittingSlot(studentId=$2, sittingId=$1) JOIN ItemSnapshot(studentId=$2, sittingId=$1, questionPosition)
-- ordered by questionPosition ASC -> streaming MERGE_JOIN_PLAIN(g__1), NEVER O(N^2) NESTED_LOOP_PLAIN.
qReadAnswersSnapsBySlot : QueryDesc
qReadAnswersSnapsBySlot =
  MkQuery nReadAnswersSnapsBySlot Many
    [ MkParam nSittingId (ParamScalar tInt8)
    , MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingSlot)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId) ]
          , MkAtom (SourceRelation nItemSnap)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId)
              , MkBinding nQPos (ExprAttribute (safeNat 0) nQPos) ] ]
          []
          (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 0) nQPos)))
            [ MkProjected nSnapSeq (HeadTerm (ExprAttribute (safeNat 1) nSnapSeq))
            , MkProjected nCode (HeadTerm (ExprAttribute (safeNat 0) nCode))
            , MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 1) nLabel)) ]))
        []))
      (MkNonEmpty (MkOrdering nQPos Ascending) []))
    [] [] PremiseNone

-- Case 2c: Same-scope UnboundedRows x UnboundedRows equijoin SittingSlot(studentId=$2, sittingId=$1) JOIN SnapshotRecord(studentId=$2, sittingId=$1, questionPosition)
-- ordered by questionPosition ASC -> streaming MERGE_JOIN_PLAIN(g__1), NEVER O(N^2) NESTED_LOOP_PLAIN.
qReadAnswersRecs : QueryDesc
qReadAnswersRecs =
  MkQuery nReadAnswersRecs Many
    [ MkParam nSittingId (ParamScalar tInt8)
    , MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingSlot)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId) ]
          , MkAtom (SourceRelation nSnapRec)
              [ MkBinding nStudentId (ExprParam nStudentId)
              , MkBinding nSittingId (ExprParam nSittingId)
              , MkBinding nQPos (ExprAttribute (safeNat 0) nQPos) ] ]
          []
          (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 0) nQPos)))
            [ MkProjected nSnapSeq (HeadTerm (ExprAttribute (safeNat 1) nSnapSeq))
            , MkProjected nFieldKey (HeadTerm (ExprAttribute (safeNat 1) nFieldKey))
            , MkProjected nCode (HeadTerm (ExprAttribute (safeNat 1) nCode)) ]))
        []))
      (MkNonEmpty (MkOrdering nQPos Ascending) []))
    [] [] PremiseNone

joinOrderSchema : SchemaDesc
joinOrderSchema =
  MkSchema nRoot noNames [] [] []
    [sittingRel, sittingSlotRel, ledgerRel, qRefRel, itemSnapRel, snapRecRel]
    [sittingPubKey, slotSittingFk, qRefLedgerFk, itemSnapSlotFk, snapRecSnapFk]
    [] [] []
    [ MkPolicy nApp nSitting PolicyAll
    , MkPolicy nApp nSittingSlot PolicyAll
    , MkPolicy nApp nLedger PolicyAll
    , MkPolicy nApp nQRef PolicyAll
    , MkPolicy nApp nItemSnap PolicyAll
    , MkPolicy nApp nSnapRec PolicyAll ]
    [qReadSlotsByPubId, qReadExports, qReadAnswersSnaps, qReadAnswersSnapsBySlot, qReadAnswersRecs]
    [] []
    [MkPrincipal nApp [] [nReadSlotsByPubId, nReadExports, nReadAnswersSnaps, nReadAnswersSnapsBySlot, nReadAnswersRecs] [] [] [] [] [] []]
    [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
    [] [] [] [] []

emitQueries : List Name -> EmitMap
emitQueries ns = MkEmitMap (map (\n => MkExport DeclQuery Refl n (MkProjectPath "test.schema.ts" Refl) n) ns)

envelopeOf : Json -> Bytes
envelopeOf body =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", body)
    , ("version", JInt 2) ]))

generateBytes : SemanticDesc -> EmitMap -> Bytes
generateBytes d em =
  envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "on") ] ])
    , ("kind", JString "generate") ])

showAnswerErr : String -> Answer -> String
showAnswerErr label (AnswerRefused rs) =
  label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))
showAnswerErr label (AnswerIce ice) = label ++ ": ICE: " ++ renderDoc (iceDoc ice)
showAnswerErr label _ = label ++ ": unexpected answer"

compileJsAndDdl : (0 pg : Pg19Assumed) -> String -> SchemaDesc -> List Name -> Either String (String, String)
compileJsAndDdl pg label sc exports = case stackLayers (MkNonEmpty sc []) of
  Left _ => Left (label ++ ": failed to stack layers")
  Right d => case readRequest (generateBytes d (emitQueries exports)) of
    RequestUnreadable u => Left (label ++ ": unreadable request: " ++ u.message)
    ReadRequest req => case answer pg req of
      AnswerGenerated out =>
        let js = joinBy "\n" (map (\(_, MkModulePair m _) => m) (mapToList out.modules))
            ddl = joinBy "\n" (map (\(_, MkModulePair _ d') => d') (mapToList out.modules))
         in Right (js, ddl)
      other => Left (showAnswerErr label other)

compileJs : (0 pg : Pg19Assumed) -> String -> SchemaDesc -> List Name -> Either String String
compileJs pg label sc exports = map fst (compileJsAndDdl pg label sc exports)

compileRefused : (0 pg : Pg19Assumed) -> String -> SchemaDesc -> List Name -> String -> Either String ()
compileRefused pg label sc exports wantCode = case stackLayers (MkNonEmpty sc []) of
  Left _ => Left (label ++ ": failed to stack layers")
  Right d => case readRequest (generateBytes d (emitQueries exports)) of
    RequestUnreadable u => Left (label ++ ": unreadable request: " ++ u.message)
    ReadRequest req => case answer pg req of
      AnswerRefused rs =>
        let codes = map (\l => refusalCode l.refusal) (neToList rs)
         in if elem wantCode codes then Right ()
            else Left (label ++ ": expected refusal " ++ wantCode ++ ", got: " ++ showAnswerErr label (AnswerRefused rs))
      AnswerGenerated _ => Left (label ++ ": expected refusal " ++ wantCode ++ ", but compilation succeeded")
      other => Left (showAnswerErr label other)

findLine : String -> String -> Either String String
findLine needle text =
  case findFirst (isInfixOf needle) (lines text) of
    Found l => Right l
    Missing => Left ("missing line containing: " ++ needle)

assertHas : String -> String -> String -> Either String ()
assertHas label needle hay =
  if isInfixOf needle hay then Right ()
  else Left (label ++ ": expected '" ++ needle ++ "' in:\n" ++ hay)

assertLacks : String -> String -> String -> Either String ()
assertLacks label needle hay =
  if not (isInfixOf needle hay) then Right ()
  else Left (label ++ ": unexpected '" ++ needle ++ "' in:\n" ++ hay)

checkJoinOrder : (0 pg : Pg19Assumed) -> Either String ()
checkJoinOrder pg = do
  js <- compileJs pg "joinOrder" joinOrderSchema [nReadSlotsByPubId, nReadExports, nReadAnswersSnaps, nReadAnswersSnapsBySlot, nReadAnswersRecs]
  slotsLine <- findLine "export const readOwnSlotsByPublicId" js
  assertHas "readOwnSlotsByPublicId" "JOIN_ORDER(g__0 g__1)" slotsLine
  assertHas "readOwnSlotsByPublicId" "Sitting__SittingPublicAssignmentIdKey__key" slotsLine
  assertHas "readOwnSlotsByPublicId" "SittingSlot__pkey" slotsLine
  assertHas "readOwnSlotsByPublicId" "NESTED_LOOP_PLAIN(g__1)" slotsLine
  assertLacks "readOwnSlotsByPublicId" "JOIN_ORDER(g__1 g__0)" slotsLine
  assertLacks "readOwnSlotsByPublicId" "HASH_JOIN(g__0)" slotsLine
  exportsLine <- findLine "export const readSittingTimebackExports" js
  assertHas "readSittingTimebackExports" "JOIN_ORDER(g__0 g__1)" exportsLine
  assertHas "readSittingTimebackExports" "TimebackExportQuestionRef__pkey" exportsLine
  assertHas "readSittingTimebackExports" "NESTED_LOOP_PLAIN(g__1)" exportsLine
  assertLacks "readSittingTimebackExports" "JOIN_ORDER(g__1 g__0)" exportsLine
  snapsLine <- findLine "export const readSittingAnswersSnapshots " js
  assertHas "readSittingAnswersSnapshots" "JOIN_ORDER(g__1 g__0)" snapsLine
  assertHas "readSittingAnswersSnapshots" "ItemSnapshot__pkey" snapsLine
  assertHas "readSittingAnswersSnapshots" "SittingSlot__pkey" snapsLine
  assertHas "readSittingAnswersSnapshots" "NESTED_LOOP_PLAIN(g__0)" snapsLine
  snapsSlotLine <- findLine "export const readSittingAnswersSnapshotsBySlot" js
  assertHas "readSittingAnswersSnapshotsBySlot" "JOIN_ORDER(g__0 g__1)" snapsSlotLine
  assertHas "readSittingAnswersSnapshotsBySlot" "MERGE_JOIN_PLAIN(g__1)" snapsSlotLine
  assertLacks "readSittingAnswersSnapshotsBySlot" "NESTED_LOOP_PLAIN(" snapsSlotLine
  recsLine <- findLine "export const readSittingAnswersRecords" js
  assertHas "readSittingAnswersRecords" "JOIN_ORDER(g__0 g__1)" recsLine
  assertHas "readSittingAnswersRecords" "MERGE_JOIN_PLAIN(g__1)" recsLine
  assertHas "readSittingAnswersRecords" "SnapshotRecord__pkey" recsLine
  assertHas "readSittingAnswersRecords" "SittingSlot__pkey" recsLine
  assertLacks "readSittingAnswersRecords" "NESTED_LOOP_PLAIN(" recsLine

studentRel : RelationDesc
studentRel =
  MkRelation nStudent
    (DefinitionBase (MkNonEmpty nStudentId []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nPublicUserId tInt8 WritingCaller
        , MkBaseAttribute nLabel tText64 WritingCaller ]))

studentEmailRel : RelationDesc
studentEmailRel =
  MkRelation nStudentEmail
    (DefinitionBase (MkNonEmpty nStudentId []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nEmail tText64 WritingCaller ]))

studentPubKey : ConstraintDesc
studentPubKey =
  MkConstraint nStudentPubKey Disclosed
    (RuleKey (MkSide nStudent (MkNonEmpty (TermAttribute nPublicUserId) []) []))

studentEmailFk : ConstraintDesc
studentEmailFk =
  MkConstraint nStudentEmailFk Disclosed
    (RuleInclusion
      (MkSide nStudentEmail (MkNonEmpty (TermAttribute nStudentId) []) [])
      (MkSide nStudent (MkNonEmpty (TermAttribute nStudentId) []) []))

-- Case 3a: stale .scans(SittingSlot) on a keyed join where SittingSlot has no own param binding
-- (Sitting(publicAssignmentId=$1) JOIN SittingSlot(studentId=Sitting.studentId, sittingId=Sitting.sittingId)):
-- SittingSlot is reached via Sitting's keyed probe, so .scans(SittingSlot) MUST be refused GZ0310 (UnusedScan).
qReadSlotsByPubIdOnly : QueryDesc
qReadSlotsByPubIdOnly =
  MkQuery nReadSlotsByPubId Many
    [ MkParam nPubId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nSitting)
            [ MkBinding nPubId (ExprParam nPubId) ]
        , MkAtom (SourceRelation nSittingSlot)
            [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
            , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 1) nQPos)))
          [ MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 1) nLabel)) ]))
      []))
    [] [nSittingSlot] PremiseNone

staleScanJoinSchema : SchemaDesc
staleScanJoinSchema =
  MkSchema nRoot noNames [] [] []
    [sittingRel, sittingSlotRel]
    [sittingPubKey, slotSittingFk]
    [] [] []
    [ MkPolicy nApp nSitting PolicyAll
    , MkPolicy nApp nSittingSlot PolicyAll ]
    [qReadSlotsByPubIdOnly]
    [] []
    [MkPrincipal nApp [] [nReadSlotsByPubId] [] [] [] [] [] []]
    [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
    [] [] [] [] []

-- Case 3b: unkeyed join with .scans([Ledger, QRef]) (like self-joined-pin.desc), mixed keyed+unkeyed union sharing
-- .scans(SittingSlot), and listAdminUsers / listAdminStudents keyset-paged on secondary unique key publicUserId DESC.
qUnkeyedJoinExports : QueryDesc
qUnkeyedJoinExports =
  MkQuery nUnkeyedJoinExports Many []
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nLedger) []
        , MkAtom (SourceRelation nQRef)
            [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
            , MkBinding nEventId (ExprAttribute (safeNat 0) nEventId) ] ]
        []
        (MkNonEmpty (MkProjected nEventId (HeadTerm (ExprAttribute (safeNat 0) nEventId)))
          [ MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 1) nQPos)) ]))
      []))
    [] [nLedger, nQRef] PremiseNone

qMixedUnionSlots : QueryDesc
qMixedUnionSlots =
  MkQuery nMixedUnionSlots Many
    [ MkParam nPubId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nSitting)
            [ MkBinding nPubId (ExprParam nPubId) ]
        , MkAtom (SourceRelation nSittingSlot)
            [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
            , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 1) nQPos)))
          [ MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 1) nLabel)) ]))
      [ MkRule
        [ MkAtom (SourceRelation nSittingSlot) [] ]
        []
        (MkNonEmpty (MkProjected nQPos (HeadTerm (ExprAttribute (safeNat 0) nQPos)))
          [ MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel)) ]) ]))
    [] [nSittingSlot] PremiseNone

qListAdminUsers : QueryDesc
qListAdminUsers =
  MkQuery nListAdminUsers Many []
    (RelPage
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nStudent) []
          , MkAtom (SourceRelation nStudentEmail)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId) ] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nPublicUserId (HeadTerm (ExprAttribute (safeNat 0) nPublicUserId))
            , MkProjected nEmail (HeadTerm (ExprAttribute (safeNat 1) nEmail)) ]))
        []))
      (MkNonEmpty (MkOrdering nPublicUserId Descending) [MkOrdering nStudentId Descending])
      PageKeyset)
    [] [nStudent, nStudentEmail] PremiseNone

qListAdminStudents : QueryDesc
qListAdminStudents =
  MkQuery nListAdminStudents Many []
    (RelPage
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nStudent) [] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nPublicUserId (HeadTerm (ExprAttribute (safeNat 0) nPublicUserId))
            , MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel)) ]))
        []))
      (MkNonEmpty (MkOrdering nPublicUserId Descending) [MkOrdering nStudentId Descending])
      PageKeyset)
    [] [nStudent] PremiseNone

scansAndKeyOrderSchema : SchemaDesc
scansAndKeyOrderSchema =
  MkSchema nRoot noNames [] [] []
    [sittingRel, sittingSlotRel, ledgerRel, qRefRel, studentRel, studentEmailRel]
    [sittingPubKey, slotSittingFk, qRefLedgerFk, studentPubKey, studentEmailFk]
    [] [] []
    [ MkPolicy nApp nSitting PolicyAll
    , MkPolicy nApp nSittingSlot PolicyAll
    , MkPolicy nApp nLedger PolicyAll
    , MkPolicy nApp nQRef PolicyAll
    , MkPolicy nApp nStudent PolicyAll
    , MkPolicy nApp nStudentEmail PolicyAll ]
    [qUnkeyedJoinExports, qMixedUnionSlots, qListAdminUsers, qListAdminStudents]
    [] []
    [MkPrincipal nApp [] [nUnkeyedJoinExports, nMixedUnionSlots, nListAdminUsers, nListAdminStudents] [] [] [] [] [] []]
    [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
    [] [] [] [] []

checkScansAndKeyOrder : (0 pg : Pg19Assumed) -> Either String ()
checkScansAndKeyOrder pg = do
  compileRefused pg "staleScanJoin" staleScanJoinSchema [nReadSlotsByPubId] "GZ0310"
  js <- compileJs pg "scansAndKeyOrder" scansAndKeyOrderSchema
          [nUnkeyedJoinExports, nMixedUnionSlots, nListAdminUsers, nListAdminStudents]
  mixedLine <- findLine "export const mixedUnionSlots" js
  assertHas "mixedUnionSlots" "Sitting__SittingPublicAssignmentIdKey__key" mixedLine
  assertHas "mixedUnionSlots" "SittingSlot__pkey" mixedLine
  assertHas "mixedUnionSlots" "JOIN_ORDER(g__2@q__4 g__3@q__4)" mixedLine
  assertHas "mixedUnionSlots" "NESTED_LOOP_PLAIN(g__3@q__4)" mixedLine
  assertLacks "mixedUnionSlots" "SEQ_SCAN(g__3" mixedLine
  usersLine <- findLine "export const listAdminUsers" js
  assertHas "listAdminUsers" "Student__StudentPublicUserIdKey__key" usersLine
  assertLacks "listAdminUsers" "SEQ_SCAN(" usersLine
  assertLacks "listAdminUsers" "Student__pkey" usersLine
  studentsLine <- findLine "export const listAdminStudents" js
  assertHas "listAdminStudents" "Student__StudentPublicUserIdKey__key" studentsLine
  assertLacks "listAdminStudents" "SEQ_SCAN(" studentsLine
  assertLacks "listAdminStudents" "Student__pkey" studentsLine

-- Case 4: Derived storage decisions (ReaderRecomputes + ViewConst + Distinct soundness)
proctoringSessionRel : RelationDesc
proctoringSessionRel =
  MkRelation nProctoringSession
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nGeneration]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nGeneration tInt8 WritingCaller
        , MkBaseAttribute nStateKind tInt8 WritingCaller ]))

proctoringEventRel : RelationDesc
proctoringEventRel =
  MkRelation nProctoringEvent
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nGeneration, nEventSeq]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nGeneration tInt8 WritingCaller
        , MkBaseAttribute nEventSeq tInt8 WritingCaller
        , MkBaseAttribute nDetailKind tInt8 WritingCaller ]))

sittingResultRel : RelationDesc
sittingResultRel =
  MkRelation nSittingResult
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nScoreBps tInt8 WritingCaller ]))

sittingCatOutcomeRel : RelationDesc
sittingCatOutcomeRel =
  MkRelation nSittingCatOutcome
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nCatName]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nCatName tText64 WritingCaller
        , MkBaseAttribute nPassed tBool WritingCaller ]))

itemGradeRel : RelationDesc
itemGradeRel =
  MkRelation nItemGrade
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nQPos]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nQPos tInt8 WritingCaller
        , MkBaseAttribute nGradeKind tInt8 WritingCaller ]))

resultAdjustmentRel : RelationDesc
resultAdjustmentRel =
  MkRelation nResultAdjustment
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nAdjSeq]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nAdjSeq tInt8 WritingCaller
        , MkBaseAttribute nScoreBps tInt8 WritingCaller ]))

pauseRel : RelationDesc
pauseRel =
  MkRelation nPause
    (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nEventSeq]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nStudentId tInt8 WritingCaller)
        [ MkBaseAttribute nSittingId tInt8 WritingCaller
        , MkBaseAttribute nEventSeq tInt8 WritingCaller ]))

teacherStoppedByEventRel : RelationDesc
teacherStoppedByEventRel =
  MkRelation nTeacherStoppedByEvent
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nProctoringEvent)
              [ MkBinding nDetailKind (ExprLiteral (vInt "2")) ] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]))
        []))
      [])

teacherStoppedSittingRel : RelationDesc
teacherStoppedSittingRel =
  MkRelation nTeacherStoppedSitting
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nProctoringSession)
              [ MkBinding nStateKind (ExprLiteral (vInt "2")) ] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]))
        [ MkRule
            [ MkAtom (SourceRelation nProctoringEvent)
                [ MkBinding nDetailKind (ExprLiteral (vInt "2")) ] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
              [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]) ]))
      [])

sittingHasFailedCatRel : RelationDesc
sittingHasFailedCatRel =
  MkRelation nSittingHasFailedCat
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingCatOutcome)
              [ MkBinding nPassed (ExprLiteral (vBool False)) ] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]))
        []))
      [])

sittingHasUnresolvedRel : RelationDesc
sittingHasUnresolvedRel =
  MkRelation nSittingHasUnresolved
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nItemGrade) [] ]
          [ ExprCompare CompareGe (ExprAttribute (safeNat 0) nGradeKind) (ExprLiteral (vInt "2")) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]))
        []))
      [])

sittingInitialPassedRel : RelationDesc
sittingInitialPassedRel =
  MkRelation nSittingInitialPassed
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingResult) [] ]
          [ ExprCompare CompareGe (ExprAttribute (safeNat 0) nScoreBps) (ExprLiteral (vInt "8000"))
          , ExprAntijoin (SourceRelation nSittingHasFailedCat)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ]
          , ExprAntijoin (SourceRelation nSittingHasUnresolved)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]))
        []))
      [])

sittingInitialOutcomeRel : RelationDesc
sittingInitialOutcomeRel =
  MkRelation nSittingInitialOutcome
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nPassed tBool
        , MkAttribute nVerdict tInt8 ])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingResult) [] ]
          [ ExprSemijoin (SourceRelation nSittingInitialPassed)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
            , MkProjected nPassed (HeadTerm (ExprLiteral (vBool True)))
            , MkProjected nVerdict (HeadTerm (ExprLiteral (vInt "1"))) ]))
        [ MkRule
            [ MkAtom (SourceRelation nSittingResult) [] ]
            [ ExprAntijoin (SourceRelation nSittingInitialPassed)
                [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
                , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
              [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
              , MkProjected nPassed (HeadTerm (ExprLiteral (vBool False)))
              , MkProjected nVerdict (HeadTerm (ExprLiteral (vInt "0"))) ]) ]))
      [])

-- Antijoin rewrite of LatestResultAdjustment (zero GroupBy / r.max):
-- ResultAdjustment a WHERE NOT EXISTS ResultAdjustment later(studentId, sittingId) WITH later.adjustmentSeq > a.adjustmentSeq
-- Note: antijoin uses non-equality predicate in a helper or self-antijoin? Wait: ExprAntijoin only takes bindings, so
-- check whether non-equality antijoin uses an auxiliary derived relation `SupersededResultAdjustment`!
nSupersededAdj : Name
nSupersededAdj = MkName "SupersededResultAdjustment" Refl

supersededAdjRel : RelationDesc
supersededAdjRel =
  MkRelation nSupersededAdj
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId, nAdjSeq]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8, MkAttribute nAdjSeq tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nResultAdjustment) []
          , MkAtom (SourceRelation nResultAdjustment)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
          [ ExprCompare CompareGt (ExprAttribute (safeNat 1) nAdjSeq) (ExprAttribute (safeNat 0) nAdjSeq) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
            , MkProjected nAdjSeq (HeadTerm (ExprAttribute (safeNat 0) nAdjSeq)) ]))
        []))
      [])

latestAdjRel : RelationDesc
latestAdjRel =
  MkRelation nLatestAdj
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nAdjSeq tInt8
        , MkAttribute nScoreBps tInt8 ])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nResultAdjustment) [] ]
          [ ExprAntijoin (SourceRelation nSupersededAdj)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId)
              , MkBinding nAdjSeq (ExprAttribute (safeNat 0) nAdjSeq) ] ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
            , MkProjected nAdjSeq (HeadTerm (ExprAttribute (safeNat 0) nAdjSeq))
            , MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps)) ]))
        []))
      [])

sittingEffOutcomeRel : RelationDesc
sittingEffOutcomeRel =
  MkRelation nSittingEffOutcome
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nScoreBps tInt8
        , MkAttribute nOrigPassed tBool
        , MkAttribute nEffPassed tBool
        , MkAttribute nVerdict tInt8 ])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingResult) [] ]
          [ ExprAntijoin (SourceRelation nLatestAdj)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ]
          , ExprSemijoin (SourceRelation nSittingInitialPassed)
              [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
              , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
            , MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps))
            , MkProjected nOrigPassed (HeadTerm (ExprLiteral (vBool True)))
            , MkProjected nEffPassed (HeadTerm (ExprLiteral (vBool True)))
            , MkProjected nVerdict (HeadTerm (ExprLiteral (vInt "1"))) ]))
        [ MkRule
            [ MkAtom (SourceRelation nSittingResult) [] ]
            [ ExprAntijoin (SourceRelation nLatestAdj)
                [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
                , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ]
            , ExprAntijoin (SourceRelation nSittingInitialPassed)
                [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
                , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
              [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
              , MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps))
              , MkProjected nOrigPassed (HeadTerm (ExprLiteral (vBool False)))
              , MkProjected nEffPassed (HeadTerm (ExprLiteral (vBool False)))
              , MkProjected nVerdict (HeadTerm (ExprLiteral (vInt "0"))) ])
        , MkRule
            [ MkAtom (SourceRelation nLatestAdj) [] ]
            [ ExprSemijoin (SourceRelation nSittingInitialPassed)
                [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
                , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
              [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
              , MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps))
              , MkProjected nOrigPassed (HeadTerm (ExprLiteral (vBool True)))
              , MkProjected nEffPassed (HeadTerm (ExprLiteral (vBool True)))
              , MkProjected nVerdict (HeadTerm (ExprLiteral (vInt "1"))) ])
        , MkRule
            [ MkAtom (SourceRelation nLatestAdj) [] ]
            [ ExprAntijoin (SourceRelation nSittingInitialPassed)
                [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
                , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
              [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
              , MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps))
              , MkProjected nOrigPassed (HeadTerm (ExprLiteral (vBool False)))
              , MkProjected nEffPassed (HeadTerm (ExprLiteral (vBool False)))
              , MkProjected nVerdict (HeadTerm (ExprLiteral (vInt "0"))) ]) ]))
      [])

-- Negative controls:
-- (1) Paused: pure unfiltered projection of Pause PK prefix -> MUST stay Computed NoBenefit
pausedRel : RelationDesc
pausedRel =
  MkRelation nPaused
    (DefinitionDerived DerivedKeyInferred
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nPause) [] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)) ]))
        []))
      [])

-- (2) Listed: 1:1 filtered view over SittingResult (PK covered), read only by PK -> MUST stay Computed NoBenefit
listedRel : RelationDesc
listedRel =
  MkRelation nListed
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8, MkAttribute nScoreBps tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingResult) [] ]
          [ ExprCompare CompareGe (ExprAttribute (safeNat 0) nScoreBps) (ExprLiteral (vInt "8000")) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
            , MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps)) ]))
        []))
      [])

-- (3) LatestResultAdjustmentSeqGroupBy: uses r.max(adjustmentSeq) -> MUST stay Computed NoDeltaForm
latestAdjSeqGroupByRel : RelationDesc
latestAdjSeqGroupByRel =
  MkRelation nLatestAdjSeqGroupBy
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId tInt8) [MkAttribute nSittingId tInt8, MkAttribute nAdjSeq tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nResultAdjustment) [] ]
          []
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute (safeNat 0) nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))
            , MkProjected nAdjSeq (HeadAggregate AggregateMax (ExprAttribute (safeNat 0) nAdjSeq)) ]))
        []))
      [])

qReadStoppedByEvent : QueryDesc
qReadStoppedByEvent =
  MkQuery nReadStoppedByEvent Many
    [ MkParam nStudentId (ParamScalar tInt8), MkParam nSittingId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nTeacherStoppedByEvent)
            [ MkBinding nStudentId (ExprParam nStudentId)
            , MkBinding nSittingId (ExprParam nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))) []))
      []))
    [] [] PremiseNone

qReadStoppedSitting : QueryDesc
qReadStoppedSitting =
  MkQuery nReadStoppedSitting Many
    [ MkParam nStudentId (ParamScalar tInt8), MkParam nSittingId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nTeacherStoppedSitting)
            [ MkBinding nStudentId (ExprParam nStudentId)
            , MkBinding nSittingId (ExprParam nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))) []))
      []))
    [] [] PremiseNone

qReadInitialOrdered : QueryDesc
qReadInitialOrdered =
  MkQuery nReadInitialOrdered Many [ MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingInitialOutcome)
              [ MkBinding nStudentId (ExprParam nStudentId) ] ]
          []
          (MkNonEmpty (MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)))
            [ MkProjected nPassed (HeadTerm (ExprAttribute (safeNat 0) nPassed))
            , MkProjected nVerdict (HeadTerm (ExprAttribute (safeNat 0) nVerdict)) ]))
        []))
      (MkNonEmpty (MkOrdering nSittingId Ascending) []))
    [] [] PremiseNone

qReadEffBySitting : QueryDesc
qReadEffBySitting =
  MkQuery nReadEffBySitting Many
    [ MkParam nStudentId (ParamScalar tInt8), MkParam nSittingId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nSittingEffOutcome)
            [ MkBinding nStudentId (ExprParam nStudentId)
            , MkBinding nSittingId (ExprParam nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps)))
          [ MkProjected nOrigPassed (HeadTerm (ExprAttribute (safeNat 0) nOrigPassed))
          , MkProjected nEffPassed (HeadTerm (ExprAttribute (safeNat 0) nEffPassed))
          , MkProjected nVerdict (HeadTerm (ExprAttribute (safeNat 0) nVerdict)) ]))
      []))
    [] [] PremiseNone

qReadEffOrdered : QueryDesc
qReadEffOrdered =
  MkQuery nReadEffOrdered Many [ MkParam nStudentId (ParamScalar tInt8) ]
    (RelOrder
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSittingEffOutcome)
              [ MkBinding nStudentId (ExprParam nStudentId) ] ]
          []
          (MkNonEmpty (MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId)))
            [ MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps))
            , MkProjected nEffPassed (HeadTerm (ExprAttribute (safeNat 0) nEffPassed)) ]))
        []))
      (MkNonEmpty (MkOrdering nSittingId Ascending) []))
    [] [] PremiseNone

qReadNotPaused : QueryDesc
qReadNotPaused =
  MkQuery nReadNotPaused Many [ MkParam nStudentId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nSittingResult)
            [ MkBinding nStudentId (ExprParam nStudentId) ] ]
        [ ExprAntijoin (SourceRelation nPaused)
            [ MkBinding nStudentId (ExprAttribute (safeNat 0) nStudentId)
            , MkBinding nSittingId (ExprAttribute (safeNat 0) nSittingId) ] ]
        (MkNonEmpty (MkProjected nSittingId (HeadTerm (ExprAttribute (safeNat 0) nSittingId))) []))
      []))
    [] [] PremiseNone

qReadListed : QueryDesc
qReadListed =
  MkQuery nReadListed Many
    [ MkParam nStudentId (ParamScalar tInt8), MkParam nSittingId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nListed)
            [ MkBinding nStudentId (ExprParam nStudentId)
            , MkBinding nSittingId (ExprParam nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nScoreBps (HeadTerm (ExprAttribute (safeNat 0) nScoreBps))) []))
      []))
    [] [] PremiseNone

qReadLatestSeqGroupBy : QueryDesc
qReadLatestSeqGroupBy =
  MkQuery nReadLatestSeqGroupBy Many
    [ MkParam nStudentId (ParamScalar tInt8), MkParam nSittingId (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nLatestAdjSeqGroupBy)
            [ MkBinding nStudentId (ExprParam nStudentId)
            , MkBinding nSittingId (ExprParam nSittingId) ] ]
        []
        (MkNonEmpty (MkProjected nAdjSeq (HeadTerm (ExprAttribute (safeNat 0) nAdjSeq))) []))
      []))
    [] [] PremiseNone

uRecordEvent : UpdateProgramDesc
uRecordEvent =
  oneStratumProgram nRecordEvent ModeCall
    [ MkParam nEventsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nGeneration tInt8
        , MkAttribute nEventSeq tInt8
        , MkAttribute nDetailKind tInt8 ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nProctoringEvent (TuplesParam nEventsParam) []) [])
    [] [] []

uRecordResult : UpdateProgramDesc
uRecordResult =
  oneStratumProgram nRecordResult ModeCall
    [ MkParam nResultsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nScoreBps tInt8 ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nSittingResult (TuplesParam nResultsParam) []) [])
    [] [] []

uRecordSession : UpdateProgramDesc
uRecordSession =
  oneStratumProgram nRecordSession ModeCall
    [ MkParam nSessionsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nGeneration tInt8
        , MkAttribute nStateKind tInt8 ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nProctoringSession (TuplesParam nSessionsParam) []) [])
    [] [] []

uRecordCat : UpdateProgramDesc
uRecordCat =
  oneStratumProgram nRecordCat ModeCall
    [ MkParam nCatsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nCatName tText64
        , MkAttribute nPassed tBool ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nSittingCatOutcome (TuplesParam nCatsParam) []) [])
    [] [] []

uRecordItemGrade : UpdateProgramDesc
uRecordItemGrade =
  oneStratumProgram nRecordItemGrade ModeCall
    [ MkParam nGradesParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nQPos tInt8
        , MkAttribute nGradeKind tInt8 ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nItemGrade (TuplesParam nGradesParam) []) [])
    [] [] []

uRecordAdj : UpdateProgramDesc
uRecordAdj =
  oneStratumProgram nRecordAdj ModeCall
    [ MkParam nAdjsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId tInt8)
        [ MkAttribute nSittingId tInt8
        , MkAttribute nAdjSeq tInt8
        , MkAttribute nScoreBps tInt8 ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nResultAdjustment (TuplesParam nAdjsParam) []) [])
    [] [] []

storageSchema : SchemaDesc
storageSchema =
  MkSchema nRoot noNames [] [] []
    [ proctoringSessionRel, proctoringEventRel, sittingResultRel, sittingCatOutcomeRel
    , itemGradeRel, resultAdjustmentRel, pauseRel
    , teacherStoppedByEventRel, teacherStoppedSittingRel
    , sittingHasFailedCatRel, sittingHasUnresolvedRel
    , sittingInitialPassedRel, sittingInitialOutcomeRel
    , supersededAdjRel, latestAdjRel, sittingEffOutcomeRel
    , pausedRel, listedRel, latestAdjSeqGroupByRel ]
    [] [] [] []
    [ MkPolicy nApp nProctoringSession PolicyAll
    , MkPolicy nApp nProctoringEvent PolicyAll
    , MkPolicy nApp nSittingResult PolicyAll
    , MkPolicy nApp nSittingCatOutcome PolicyAll
    , MkPolicy nApp nItemGrade PolicyAll
    , MkPolicy nApp nResultAdjustment PolicyAll
    , MkPolicy nApp nPause PolicyAll ]
    [ qReadStoppedByEvent, qReadStoppedSitting, qReadInitialOrdered
    , qReadEffBySitting, qReadEffOrdered
    , qReadNotPaused, qReadListed, qReadLatestSeqGroupBy ]
    []
    [ uRecordEvent, uRecordSession, uRecordResult, uRecordCat, uRecordItemGrade, uRecordAdj ]
    [ MkPrincipal nApp []
        [ nReadStoppedByEvent, nReadStoppedSitting, nReadInitialOrdered
        , nReadEffBySitting, nReadEffOrdered
        , nReadNotPaused, nReadListed, nReadLatestSeqGroupBy ]
        [ nRecordEvent, nRecordSession, nRecordResult, nRecordCat, nRecordItemGrade, nRecordAdj ]
        [] [] [] [] [] ]
    [ MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000 ]
    [] [] [] [] []

showStorage : Storage -> String
showStorage (Stored sp) = case sp.rep of
  Keyed => "stored:keyed"
  Multiplicity => "stored:multiplicity"
  GroupCount => "stored:groupCount"
showStorage (Elided NothingReads) = "elided:nothingReads"
showStorage (Elided (EqualsRelation _)) = "elided:equalsRelation"
showStorage (Computed NoBenefit) = "computed:noBenefit"
showStorage (Computed NoDeltaForm) = "computed:noDeltaForm"
showStorage (Computed RowTooWideForMultiplicity) = "computed:rowTooWide"
showStorage (Computed (NotIncrementalIn _ _)) = "computed:notIncremental"
showStorage (Computed (ReadsImport _)) = "computed:readsImport"

checkStorageDecisions : (0 pg : Pg19Assumed) -> Either String ()
checkStorageDecisions pg = do
  d <- either (\_ => Left "storageSchema: failed to stack layers") Right (stackLayers (MkNonEmpty storageSchema []))
  ci <- case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
          Done c => Right c
          Refused rs => Left ("storageSchema check refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)))
          Internal ice => Left ("storageSchema check ICE: " ++ renderDoc (iceDoc ice))
  let got = map (\x => (x.name.name.userNameText, showStorage x.storage)) (storagePlanOf (installationLogical ci)).decisions
      expect : String -> String -> Either String ()
      expect rel want = case lookupAssoc rel got of
        Found actual => if actual == want then Right ()
                        else Left ("storage decision for " ++ rel ++ ": expected " ++ want ++ ", got " ++ actual)
        Missing => Left ("missing storage decision for " ++ rel ++ " in " ++ show got)
  expect "TeacherStoppedByEvent" "stored:multiplicity"
  expect "TeacherStoppedSitting" "stored:multiplicity"
  expect "SittingHasFailedCategory" "stored:multiplicity"
  expect "SittingHasUnresolvedOrUnjudgeableItem" "stored:multiplicity"
  expect "SittingInitialPassed" "stored:keyed"
  expect "SittingInitialOutcome" "stored:multiplicity"
  expect "SupersededResultAdjustment" "stored:multiplicity"
  expect "LatestResultAdjustment" "stored:keyed"
  expect "SittingEffectiveOutcome" "stored:multiplicity"
  expect "Paused" "computed:noBenefit"
  expect "Listed" "computed:noBenefit"
  expect "LatestResultAdjustmentSeqGroupBy" "computed:noDeltaForm"
  js <- compileJs pg "storageSchema" storageSchema
          [ nReadStoppedByEvent, nReadStoppedSitting, nReadInitialOrdered
          , nReadEffBySitting, nReadEffOrdered, nReadNotPaused, nReadListed, nReadLatestSeqGroupBy ]
  effLine <- findLine "export const readEffectiveOutcomeBySitting" js
  assertHas "readEffectiveOutcomeBySitting" "SittingEffectiveOutcome__pkey" effLine
  stoppedLine <- findLine "export const readStoppedSitting" js
  assertHas "readStoppedSitting" "TeacherStoppedSitting__pkey" stoppedLine
  stoppedEvtLine <- findLine "export const readStoppedByEvent" js
  assertHas "readStoppedByEvent" "TeacherStoppedByEvent__pkey" stoppedEvtLine

-- ===================================================================================================================
-- 4. Den resource-slot Constant-leaf (`RelValues`) storage regression (CanonEmbed / CanonWholeDocPangram, GZ0090):
--    `d703d6e194`'s `armMaintainable` / `testedMaintainable` and `ef644a7169`'s `plainJoinInput` rejected
--    `Leaf _ Constant _ _` (`RelValues`), demoting Den's `<Flow>FreeFirstSlot` (`Slot \ Hold`) and
--    `<Flow>FreeAgainSlot` (`(HoldRelease ⋈ Slot) \ Hold`) from Stored to Computed and triggering
--    `GZ0090 ExistenceOverOtherTerm` inside `<Flow>Starved` / `ClaimAttempt`.
-- ===================================================================================================================

nSlot, nHold, nHoldRelease, nFreeFirstSlot, nFreeAgainSlot, nKindNeeds, nStarved : Name
nSlot = MkName "Slot" Refl
nHold = MkName "Hold" Refl
nHoldRelease = MkName "HoldRelease" Refl
nFreeFirstSlot = MkName "FreeFirstSlot" Refl
nFreeAgainSlot = MkName "FreeAgainSlot" Refl
nKindNeeds = MkName "KindNeeds" Refl
nStarved = MkName "Starved" Refl

nResource, nSlotCol, nTurnCol, nNextCol, nKindCol, nFirstFreeQ, nUnstarvedQ, nRecordHoldU, nHoldsParam : Name
nResource = MkName "resource" Refl
nSlotCol = MkName "slot" Refl
nTurnCol = MkName "turn" Refl
nNextCol = MkName "next" Refl
nKindCol = MkName "kind" Refl
nFirstFreeQ = MkName "firstFree" Refl
nUnstarvedQ = MkName "unstarved" Refl
nRecordHoldU = MkName "recordHold" Refl
nHoldsParam = MkName "holds" Refl

slotValuesRel : RelationDesc
slotValuesRel =
  MkRelation nSlot
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nResource [nSlotCol]))
      (MkNonEmpty (MkAttribute nResource tInt8) [MkAttribute nSlotCol tInt8])
      (RelValues (MkNonEmpty (MkAttribute nResource tInt8) [MkAttribute nSlotCol tInt8]) Refl
        [ [vInt "0", vInt "0"], [vInt "0", vInt "1"] ])
      [])

holdBaseRel : RelationDesc
holdBaseRel =
  MkRelation nHold
    (DefinitionBase (MkNonEmpty nResource [nSlotCol, nTurnCol]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nResource tInt8 WritingCaller)
        [ MkBaseAttribute nSlotCol tInt8 WritingCaller
        , MkBaseAttribute nTurnCol tInt8 WritingCaller ]))

holdReleaseBaseRel : RelationDesc
holdReleaseBaseRel =
  MkRelation nHoldRelease
    (DefinitionBase (MkNonEmpty nResource [nSlotCol, nTurnCol]) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nResource tInt8 WritingCaller)
        [ MkBaseAttribute nSlotCol tInt8 WritingCaller
        , MkBaseAttribute nTurnCol tInt8 WritingCaller
        , MkBaseAttribute nNextCol tInt8 WritingCaller ]))

freeFirstSlotRel : RelationDesc
freeFirstSlotRel =
  MkRelation nFreeFirstSlot
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nResource [nSlotCol]))
      (MkNonEmpty (MkAttribute nResource tInt8) [MkAttribute nSlotCol tInt8])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSlot) [] ]
          [ ExprAntijoin (SourceRelation nHold)
              [ MkBinding nResource (ExprAttribute (safeNat 0) nResource)
              , MkBinding nSlotCol (ExprAttribute (safeNat 0) nSlotCol)
              , MkBinding nTurnCol (ExprLiteral (vInt "0")) ] ]
          (MkNonEmpty (MkProjected nResource (HeadTerm (ExprAttribute (safeNat 0) nResource)))
            [ MkProjected nSlotCol (HeadTerm (ExprAttribute (safeNat 0) nSlotCol)) ]))
        []))
      [])

freeAgainSlotRel : RelationDesc
freeAgainSlotRel =
  MkRelation nFreeAgainSlot
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nResource [nSlotCol, nTurnCol]))
      (MkNonEmpty (MkAttribute nResource tInt8)
        [ MkAttribute nSlotCol tInt8, MkAttribute nTurnCol tInt8, MkAttribute nNextCol tInt8 ])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nHoldRelease) []
          , MkAtom (SourceRelation nSlot)
              [ MkBinding nResource (ExprAttribute (safeNat 0) nResource)
              , MkBinding nSlotCol (ExprAttribute (safeNat 0) nSlotCol) ] ]
          [ ExprAntijoin (SourceRelation nHold)
              [ MkBinding nResource (ExprAttribute (safeNat 0) nResource)
              , MkBinding nSlotCol (ExprAttribute (safeNat 0) nSlotCol)
              , MkBinding nTurnCol (ExprAttribute (safeNat 0) nNextCol) ] ]
          (MkNonEmpty (MkProjected nResource (HeadTerm (ExprAttribute (safeNat 0) nResource)))
            [ MkProjected nSlotCol (HeadTerm (ExprAttribute (safeNat 0) nSlotCol))
            , MkProjected nTurnCol (HeadTerm (ExprAttribute (safeNat 0) nTurnCol))
            , MkProjected nNextCol (HeadTerm (ExprAttribute (safeNat 0) nNextCol)) ]))
        []))
      [])

kindNeedsRel : RelationDesc
kindNeedsRel =
  MkRelation nKindNeeds
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nKindCol [nResource]))
      (MkNonEmpty (MkAttribute nKindCol tInt8) [MkAttribute nResource tInt8])
      (RelValues (MkNonEmpty (MkAttribute nKindCol tInt8) [MkAttribute nResource tInt8]) Refl
        [ [vInt "0", vInt "0"] ])
      [])

starvedRel : RelationDesc
starvedRel =
  MkRelation nStarved
    (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty nKindCol []))
      (MkNonEmpty (MkAttribute nKindCol tInt8) [])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nKindNeeds) [] ]
          [ ExprAntijoin (SourceRelation nFreeFirstSlot)
              [ MkBinding nResource (ExprAttribute (safeNat 0) nResource) ]
          , ExprAntijoin (SourceRelation nFreeAgainSlot)
              [ MkBinding nResource (ExprAttribute (safeNat 0) nResource) ] ]
          (MkNonEmpty (MkProjected nKindCol (HeadTerm (ExprAttribute (safeNat 0) nKindCol))) []))
        []))
      [])

qFirstFree : QueryDesc
qFirstFree =
  MkQuery nFirstFreeQ Many [ MkParam nResource (ParamScalar tInt8) ]
    (RelTake
      (RelOrder
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nFreeFirstSlot) [ MkBinding nResource (ExprParam nResource) ] ]
            []
            (MkNonEmpty (MkProjected nSlotCol (HeadTerm (ExprAttribute (safeNat 0) nSlotCol)))
              [ MkProjected nTurnCol (HeadTerm (ExprLiteral (vInt "0"))) ]))
          [ MkRule
              [ MkAtom (SourceRelation nFreeAgainSlot) [ MkBinding nResource (ExprParam nResource) ] ]
              []
              (MkNonEmpty (MkProjected nSlotCol (HeadTerm (ExprAttribute (safeNat 0) nSlotCol)))
                [ MkProjected nTurnCol (HeadTerm (ExprAttribute (safeNat 0) nNextCol)) ]) ]))
        (MkNonEmpty (MkOrdering nTurnCol Ascending) [ MkOrdering nSlotCol Ascending ]))
      (CountLiteral (MkSafeInt 1 Refl)))
    [] [] PremiseNone

qUnstarved : QueryDesc
qUnstarved =
  MkQuery nUnstarvedQ Many [ MkParam nKindCol (ParamScalar tInt8) ]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nKindNeeds) [ MkBinding nKindCol (ExprParam nKindCol) ] ]
        [ ExprAntijoin (SourceRelation nStarved) [ MkBinding nKindCol (ExprParam nKindCol) ] ]
        (MkNonEmpty (MkProjected nKindCol (HeadTerm (ExprAttribute (safeNat 0) nKindCol))) []))
      []))
    [] [] PremiseNone

uRecordHold : UpdateProgramDesc
uRecordHold =
  oneStratumProgram nRecordHoldU ModeCall
    [ MkParam nHoldsParam (ParamRelation (MkNonEmpty (MkAttribute nResource tInt8)
        [ MkAttribute nSlotCol tInt8, MkAttribute nTurnCol tInt8 ])) ]
    (MkNonEmpty (oneBranch ChangeInsert nHold (TuplesParam nHoldsParam) []) [])
    [] [] []

nHoldReleaseNextKey : Name
nHoldReleaseNextKey = MkName "HoldReleaseNextKey" Refl

holdReleaseNextKeyCon : ConstraintDesc
holdReleaseNextKeyCon =
  MkConstraint nHoldReleaseNextKey Hidden
    (RuleKey (MkSide nHoldRelease (MkNonEmpty (TermAttribute nResource) [TermAttribute nSlotCol, TermAttribute nNextCol]) []))

denResourceSchema : SchemaDesc
denResourceSchema =
  MkSchema nRoot noNames [] [] []
    [ slotValuesRel, holdBaseRel, holdReleaseBaseRel
    , freeFirstSlotRel, freeAgainSlotRel, kindNeedsRel, starvedRel ]
    [ holdReleaseNextKeyCon ] [] [] []
    [ MkPolicy nApp nHold PolicyAll
    , MkPolicy nApp nHoldRelease PolicyAll ]
    [ qFirstFree, qUnstarved ]
    []
    [ uRecordHold ]
    [ MkPrincipal nApp [] [ nFirstFreeQ, nUnstarvedQ ] [ nRecordHoldU ] [] [] [] [] [] ]
    [ MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000 ]
    [] [] [] [] []

checkDenResourceStorage : (0 pg : Pg19Assumed) -> Either String ()
checkDenResourceStorage pg = do
  d <- either (\_ => Left "denResourceSchema: failed to stack layers") Right (stackLayers (MkNonEmpty denResourceSchema []))
  ci <- case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
          Done c => Right c
          Refused rs => Left ("denResourceSchema check refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)))
          Internal ice => Left ("denResourceSchema check ICE: " ++ renderDoc (iceDoc ice))
  let got = map (\x => (x.name.name.userNameText, showStorage x.storage)) (storagePlanOf (installationLogical ci)).decisions
      expect : String -> String -> Either String ()
      expect rel want = case lookupAssoc rel got of
        Found actual => if actual == want then Right ()
                        else Left ("denResourceSchema storage decision for " ++ rel ++ ": expected " ++ want ++ ", got " ++ actual)
        Missing => Left ("denResourceSchema missing storage decision for " ++ rel ++ " in " ++ show got)
  expect "FreeFirstSlot" "stored:keyed"
  expect "FreeAgainSlot" "stored:keyed"
  expect "Starved" "stored:keyed"
  js <- compileJs pg "denResourceSchema" denResourceSchema [ nFirstFreeQ, nUnstarvedQ ]
  _ <- findLine "export const firstFree" js
  _ <- findLine "export const unstarved" js
  Right ()

main : IO ()
main = do
  pg <- assumePg19
  case (do checkJoinOrder pg; checkScansAndKeyOrder pg; checkStorageDecisions pg; checkDenResourceStorage pg) of
    Right () => putStrLn "PipelineHardeningTest: PASS"
    Left err => do
      putStrLn ("FAIL: " ++ err)
      exitFailure
