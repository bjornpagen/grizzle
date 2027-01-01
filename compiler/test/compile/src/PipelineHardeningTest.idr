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
import Grizzle.Check.ExternalCatalog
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

pos4 : PositiveInt
pos4 = MkPositiveInt 4 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

safe64 : SafeInt
safe64 = MkSafeInt 64 Refl

tInt8 : TypeDesc
tInt8 = TypeScalar ScalarInt8

tText64 : TypeDesc
tText64 = TypeText [] (BytesAtMost safe64)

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

main : IO ()
main = do
  pg <- assumePg19
  case (do checkJoinOrder pg; checkScansAndKeyOrder pg) of
    Right () => putStrLn "PipelineHardeningTest: PASS"
    Left err => do
      putStrLn ("FAIL: " ++ err)
      exitFailure
