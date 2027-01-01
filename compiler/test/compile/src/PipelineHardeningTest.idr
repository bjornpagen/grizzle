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

-- Case 2a: Same-scope unbounded equijoin SittingSlot(studentId=$2, sittingId=$1) JOIN ItemSnapshot(studentId=$2, sittingId=$1, questionPosition)
-- Both sides share leading (studentId, sittingId) PrefixSeek ordered by questionPosition ASC -> streaming MERGE_JOIN_PLAIN, NEVER O(N^2) NESTED_LOOP_PLAIN.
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

-- Case 2b: Same-scope unbounded equijoin ordered only by questionPosition (SittingSlot outer -> ItemSnapshot inner MERGE_JOIN_PLAIN(g__1))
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

-- Case 2c: Same-scope unbounded equijoin SittingSlot(studentId=$2, sittingId=$1) JOIN SnapshotRecord(studentId=$2, sittingId=$1, questionPosition)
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
      (MkNonEmpty (MkOrdering nQPos Ascending) [MkOrdering nSnapSeq Ascending, MkOrdering nFieldKey Ascending]))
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

compileJs : (0 pg : Pg19Assumed) -> String -> SchemaDesc -> List Name -> Either String String
compileJs pg label sc exports = case stackLayers (MkNonEmpty sc []) of
  Left _ => Left (label ++ ": failed to stack layers")
  Right d => case readRequest (generateBytes d (emitQueries exports)) of
    RequestUnreadable u => Left (label ++ ": unreadable request: " ++ u.message)
    ReadRequest req => case answer pg req of
      AnswerGenerated out => Right (joinBy "\n" (map (\(_, MkModulePair js _) => js) (mapToList out.modules)))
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
  assertHas "readSittingAnswersSnapshots" "MERGE_JOIN_PLAIN(" snapsLine
  assertHas "readSittingAnswersSnapshots" "ItemSnapshot__pkey" snapsLine
  assertHas "readSittingAnswersSnapshots" "SittingSlot__pkey" snapsLine
  assertLacks "readSittingAnswersSnapshots" "NESTED_LOOP_PLAIN(" snapsLine
  snapsSlotLine <- findLine "export const readSittingAnswersSnapshotsBySlot" js
  assertHas "readSittingAnswersSnapshotsBySlot" "JOIN_ORDER(g__0 g__1)" snapsSlotLine
  assertHas "readSittingAnswersSnapshotsBySlot" "MERGE_JOIN_PLAIN(g__1)" snapsSlotLine
  assertLacks "readSittingAnswersSnapshotsBySlot" "NESTED_LOOP_PLAIN(" snapsSlotLine
  recsLine <- findLine "export const readSittingAnswersRecords" js
  assertHas "readSittingAnswersRecords" "MERGE_JOIN_PLAIN(" recsLine
  assertHas "readSittingAnswersRecords" "SnapshotRecord__pkey" recsLine
  assertHas "readSittingAnswersRecords" "SittingSlot__pkey" recsLine
  assertLacks "readSittingAnswersRecords" "NESTED_LOOP_PLAIN(" recsLine

main : IO ()
main = do
  pg <- assumePg19
  case checkJoinOrder pg of
    Right () => putStrLn "PipelineHardeningTest: PASS"
    Left err => do
      putStrLn ("FAIL: " ++ err)
      exitFailure
