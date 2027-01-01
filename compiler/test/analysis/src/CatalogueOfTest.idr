||| Analysis.Catalogue's catalogueOf against hand-checked catalogues. Each case is a description of the corpus, checked
||| whole by checkInstallation (the catalogue, policies, programs, bindings and logical set), and its catalogue: printed in the
||| canonical JSON, it must equal the case's expected catalogue printed canonically, and Analysis.Robust must plan its
||| locks. The expected
||| catalogues are written by hand from the descriptions, never from catalogueOf's output.
module CatalogueOfTest

import Grizzle.PgAxiom
import Data.List
import Data.String
import System
import System.File
import Grizzle.Desc.History
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Storage
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Logical.SetWiseCheck
import Grizzle.Logical.Build

%default total

-- The catalogue of a description, or why there is none.
catalogueOfText : (0 pg : Pg19Assumed) -> String -> Either String Catalogue
catalogueOfText pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "the description does not decode"
  Decoded i =>
    phase "the installation check" ((checkInstallation pg) Fresh authorsOnly i) (\c =>
    phase "catalogueOf" (andThen (orderedChecks (schemaOf (installationLogical c))) (\ks => catalogueOf (installationLogical c) ks)) Right)
  where
    phase : String -> Outcome a -> (a -> Either String b) -> Either String b
    phase _ (Done x) k = k x
    phase what (Refused rs) _ = Left (what ++ " refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs)))
    phase what (Internal m) _ = Left (what ++ " failed: " ++ (renderDoc (iceDoc m)))

-- The expected catalogue's text, printed canonically.
expectedText : String -> Either String String
expectedText text = case readCanonical (bytesFromUtf8 text) of
  Canonical j => Right (printJson j)
  NotCanonical _ _ => Left "the expected text is not canonical JSON"

record Case where
  constructor MkCase
  label : String
  description : String
  expected : String

cases : List Case
cases =
  [ MkCase "e2e: a read joining two insert-only relations, a batch insert under a native foreign key"
      "../core/desc-corpus/e2e-v1-0.desc" "golden/catalogue/e2e-v1-0.json"
  , MkCase "e2e over a mutable Item: a batch insert bound to its lock group, the set-wise check's parent probe"
      "golden/catalogue/mutable-items.desc" "golden/catalogue/mutable-items.json"
  , MkCase "a set-wise inclusion into a derived parent: a denial over the relations its definition reads (Item, Tag), never the view's name, so the tag insert and the item delete conflict"
      "golden/catalogue/derived-side.desc" "golden/catalogue/derived-side.json"
  ]

covering
runCase : (0 pg : Pg19Assumed) -> Case -> IO Bool
runCase pg c = do
  Right desc <- readFile c.description
    | Left _ => do putStrLn ("FAIL " ++ c.label ++ ": cannot read " ++ c.description); pure False
  Right want <- readFile c.expected
    | Left _ => do putStrLn ("FAIL " ++ c.label ++ ": cannot read " ++ c.expected); pure False
  case ((catalogueOfText pg) (trim desc), expectedText (trim want)) of
    (Right got, Right w) =>
      let g = printJson (catalogueJson got) in
      if g == w then case planLocks got of
          Done _ => do putStrLn ("ok   " ++ c.label ++ " (and its lock plan)"); pure True
          Refused rs => do putStrLn ("FAIL " ++ c.label ++ ": its lock plan was refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
          Internal m => do putStrLn ("FAIL " ++ c.label ++ ": its lock plan failed: " ++ (renderDoc (iceDoc m))); pure False
      else do putStrLn ("FAIL " ++ c.label ++ "\n  got      " ++ g ++ "\n  expected " ++ w); pure False
    (Left why, _) => do putStrLn ("FAIL " ++ c.label ++ ": " ++ why); pure False
    (_, Left why) => do putStrLn ("FAIL " ++ c.label ++ ": " ++ why); pure False

-- End-to-end NEW-1 keyed lock preservation proof:
-- Exercises all 7 root causes in one real checked installation:
--   1. `ClockUnderGroup StudentLockGroup` (`g.relationUnder`) on SittingSlot, ItemSnapshot, DeadlineClosed, WorkSegment
--   2. `SplitRead` with joins + antijoins (`Sitting`, `SittingSlot`, `DeadlineClosed`, `ItemSnapshot`)
--   3. `BySplitRead` preserving `KeyClaim` / `KeyParam` at lock point 0 (no `KeyFromRead` collapse)
--   4. Immediate native FK (`ItemSnapshot -> SittingSlot`) and set-wise `ProbeArrivals` / `ProbeBothWays` FKs
--   5. Commit-time `DenialProbe` (`NoSnapshotAfterClosed` over `ItemSnapshot` + `DeadlineClosed`)
--   6. `readBack` reads pinned by claim/param
--   7. Lead-prefixed secondary unique (`ActiveSeatSittingKey`) + lead-prefixed `WITHOUT OVERLAPS` (`WorkSegmentNoOverlap`)
-- Plus negative control: cross-group secondary unique (`GlobalCodeKey` omitting `studentId`) MUST still escalate to `RelationLock`.

nKeyedRoot, nCrossRoot, nStudentGroup, nStudentSess, nStudentRole, nAppLogin : Name
nKeyedRoot = MkName "KeyedLocks" Refl
nCrossRoot = MkName "CrossUnique" Refl
nStudentGroup = MkName "StudentLockGroup" Refl
nStudentSess = MkName "StudentSession" Refl
nStudentRole = MkName "student" Refl
nAppLogin = MkName "app" Refl

nSitting, nSittingSlot, nItemSnap, nDeadlineClosed, nActiveSeat, nWorkSeg, nItemGrade : Name
nSitting = MkName "Sitting" Refl
nSittingSlot = MkName "SittingSlot" Refl
nItemSnap = MkName "ItemSnapshot" Refl
nDeadlineClosed = MkName "DeadlineClosed" Refl
nActiveSeat = MkName "ActiveSeat" Refl
nWorkSeg = MkName "WorkSegment" Refl
nItemGrade = MkName "ItemGrade" Refl

nStudentId, nSittingId, nPhase, nPos, nSavedAt, nClosedAt, nSubject, nSeq, nActiveRange, nScore, nCode : Name
nStudentId = MkName "studentId" Refl
nSittingId = MkName "sittingId" Refl
nPhase = MkName "phase" Refl
nPos = MkName "pos" Refl
nSavedAt = MkName "savedAt" Refl
nClosedAt = MkName "closedAt" Refl
nSubject = MkName "subject" Refl
nSeq = MkName "seq" Refl
nActiveRange = MkName "activeRange" Refl
nScore = MkName "score" Refl
nCode = MkName "code" Refl

nActiveSeatKey, nWorkSegOverlap, nSnapSlotFk, nWorkSegSitFk, nGradeSlotFk, nNoSnapAfterClosed, nGlobalCodeKey : Name
nActiveSeatKey = MkName "ActiveSeatSittingKey" Refl
nWorkSegOverlap = MkName "WorkSegmentNoOverlap" Refl
nSnapSlotFk = MkName "ItemSnapshotSlot" Refl
nWorkSegSitFk = MkName "WorkSegmentSitting" Refl
nGradeSlotFk = MkName "ItemGradeSlot" Refl
nNoSnapAfterClosed = MkName "NoSnapshotAfterClosed" Refl
nGlobalCodeKey = MkName "GlobalCodeKey" Refl

nSaveAnswer, nCloseDeadline, nCloseSitting, nSavedRb, nClosedRb, nSeatsParam, nRowsParam : Name
nSaveAnswer = MkName "saveAnswer" Refl
nCloseDeadline = MkName "closeDeadline" Refl
nCloseSitting = MkName "closeSitting" Refl
nSavedRb = MkName "saved" Refl
nClosedRb = MkName "closed" Refl
nSeatsParam = MkName "seats" Refl
nRowsParam = MkName "rows" Refl

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

rangeInt8Ty : TypeDesc
rangeInt8Ty = TypeRange int8Ty

pos4, pos1000 : PositiveInt
pos4 = MkPositiveInt 4 Refl
pos1000 = MkPositiveInt 1000 Refl

a0, a1 : SafeNat
a0 = safeNat 0
a1 = safeNat 1

ownStudent : ExprDesc
ownStudent = ExprClaim nStudentSess nStudentId

studentGroupDesc : LockGroupDesc
studentGroupDesc = MkLockGroup nStudentGroup (MkNonEmpty (MkAttribute nStudentId int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

studentClaimsDesc : ClaimsDesc
studentClaimsDesc = MkClaims nStudentSess (MkNonEmpty (MkAttribute nStudentId int8Ty) []) ClaimsProduct SourceAttested

keyedLocksDesc : SemanticDesc
keyedLocksDesc = oneLayer (MkSchema
  nKeyedRoot noNames [] [] []
  [ MkRelation nSitting (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPhase int8Ty WritingCaller ]))
  , MkRelation nSittingSlot (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller ]))
  , MkRelation nItemSnap (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller
        , MkBaseAttribute nSavedAt int8Ty WritingCaller ]))
  , MkRelation nDeadlineClosed (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller
        , MkBaseAttribute nClosedAt int8Ty WritingCaller ]))
  , MkRelation nActiveSeat (DefinitionBase (MkNonEmpty nStudentId [nSubject]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSubject int8Ty WritingCaller
        , MkBaseAttribute nSittingId int8Ty WritingCaller ]))
  , MkRelation nWorkSeg (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nSeq]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nSeq int8Ty WritingCaller
        , MkBaseAttribute nActiveRange rangeInt8Ty WritingCaller ]))
  , MkRelation nItemGrade (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller
        , MkBaseAttribute nScore int8Ty WritingCaller ])) ]
  [ MkConstraint nActiveSeatKey Disclosed (RuleKey (MkSide nActiveSeat (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) []))
  , MkConstraint nWorkSegOverlap Hidden (RuleKey (MkSide nWorkSeg (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermOverlap nActiveRange]) []))
  , MkConstraint nSnapSlotFk Hidden
      (RuleInclusion (MkSide nItemSnap (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nPos]) [])
                     (MkSide nSittingSlot (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nPos]) []))
  , MkConstraint nWorkSegSitFk Hidden
      (RuleInclusion (MkSide nWorkSeg (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) [])
                     (MkSide nSitting (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) []))
  , MkConstraint nGradeSlotFk Hidden
      (RuleInclusion (MkSide nItemGrade (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nPos]) [])
                     (MkSide nSittingSlot (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId, TermAttribute nPos]) []))
  , MkConstraint nNoSnapAfterClosed Disclosed
      (RuleDenial (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nItemSnap) []
          , MkAtom (SourceRelation nDeadlineClosed)
              [ MkBinding nStudentId (ExprAttribute a0 nStudentId)
              , MkBinding nSittingId (ExprAttribute a0 nSittingId)
              , MkBinding nPos (ExprAttribute a0 nPos) ] ]
          [ ExprCompare CompareGt (ExprAttribute a0 nSavedAt) (ExprAttribute a1 nClosedAt) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId))) [])) []))) ]
  [studentGroupDesc] [] [studentClaimsDesc]
  [ MkPolicy nStudentRole nSitting PolicyAll
  , MkPolicy nStudentRole nSittingSlot PolicyAll
  , MkPolicy nStudentRole nItemSnap PolicyAll
  , MkPolicy nStudentRole nDeadlineClosed PolicyAll
  , MkPolicy nStudentRole nActiveSeat PolicyAll
  , MkPolicy nStudentRole nWorkSeg PolicyAll
  , MkPolicy nStudentRole nItemGrade PolicyAll ]
  [] []
  [ oneStratumProgram nSaveAnswer ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPos (ParamScalar int8Ty)
      , MkParam nSavedAt (ParamScalar int8Ty)
      , MkParam nSeq (ParamScalar int8Ty)
      , MkParam nActiveRange (ParamScalar rangeInt8Ty)
      , MkParam nScore (ParamScalar int8Ty)
      , MkParam nSeatsParam (ParamRelation (MkNonEmpty (MkAttribute nSubject int8Ty) [MkAttribute nSittingId int8Ty])) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nItemSnap (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)]
            , MkAtom (SourceRelation nSittingSlot) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
            [ ExprAntijoin (SourceRelation nDeadlineClosed) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)]
            , ExprAntijoin (SourceRelation nItemSnap) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPos (HeadTerm (ExprParam nPos))
              , MkProjected nSavedAt (HeadTerm (ExprParam nSavedAt)) ])) []))) [])
        [ oneBranch ChangeInsert nWorkSeg (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
              [ ExprAntijoin (SourceRelation nWorkSeg) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nSeq (ExprParam nSeq)] ]
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
                , MkProjected nSeq (HeadTerm (ExprParam nSeq))
                , MkProjected nActiveRange (HeadTerm (ExprParam nActiveRange)) ])) []))) []
        , oneBranch ChangePut nActiveSeat (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelationParam nSeatsParam) []
              , MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprAttribute a0 nSittingId)] ]
              []
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSubject (HeadTerm (ExprAttribute a0 nSubject))
                , MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId)) ])) []))) []
        , oneBranch ChangePut nItemGrade (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
              []
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
                , MkProjected nPos (HeadTerm (ExprParam nPos))
                , MkProjected nScore (HeadTerm (ExprParam nScore)) ])) []))) [] ])
      [ MkReadBack nSavedRb (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nItemSnap) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
            []
            (MkNonEmpty (MkProjected nSavedAt (HeadTerm (ExprAttribute a0 nSavedAt))) [])) [])) ]
      [] []
  , oneStratumProgram nCloseDeadline ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPos (ParamScalar int8Ty)
      , MkParam nClosedAt (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nDeadlineClosed (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            [ ExprAntijoin (SourceRelation nDeadlineClosed) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPos (HeadTerm (ExprParam nPos))
              , MkProjected nClosedAt (HeadTerm (ExprParam nClosedAt)) ])) []))) []) [])
      [ MkReadBack nClosedRb (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nDeadlineClosed) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
            []
            (MkNonEmpty (MkProjected nClosedAt (HeadTerm (ExprAttribute a0 nClosedAt))) [])) [])) ]
      [] []
  , oneStratumProgram nCloseSitting ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPhase (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPhase (HeadTerm (ExprParam nPhase)) ])) []))) [])
        [ oneBranch ChangeDelete nActiveSeat (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nActiveSeat) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
              []
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSubject (HeadTerm (ExprAttribute a0 nSubject)) ])) []))) [] ])
      [] [] [] ]
  [ MkPrincipal nStudentRole [nStudentSess] [] [nSaveAnswer, nCloseDeadline, nCloseSitting] [] [] [] [] [] ]
  [ MkLoginRole nAppLogin (MkNonEmpty nStudentRole []) pos4 pos1000 ]
  [] [] [] [] [])

-- Negative control: a secondary unique index `GlobalCodeKey(code)` that omits `studentId` MUST still escalate to `RelationLock`.
crossGroupUniqueDesc : SemanticDesc
crossGroupUniqueDesc = oneLayer (MkSchema
  nCrossRoot noNames [] [] []
  [ MkRelation nActiveSeat (DefinitionBase (MkNonEmpty nStudentId [nSubject]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSubject int8Ty WritingCaller
        , MkBaseAttribute nCode int8Ty WritingCaller ])) ]
  [ MkConstraint nGlobalCodeKey Disclosed (RuleKey (MkSide nActiveSeat (MkNonEmpty (TermAttribute nCode) []) [])) ]
  [studentGroupDesc] [] []
  [ MkPolicy nStudentRole nActiveSeat PolicyAll ]
  [] []
  [ oneStratumProgram nSaveAnswer ModeCall
      [ MkParam nStudentId (ParamScalar int8Ty)
      , MkParam nRowsParam (ParamRelation (MkNonEmpty (MkAttribute nSubject int8Ty) [MkAttribute nCode int8Ty])) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nActiveSeat (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelationParam nRowsParam) [] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprParam nStudentId)))
              [ MkProjected nSubject (HeadTerm (ExprAttribute a0 nSubject))
              , MkProjected nCode (HeadTerm (ExprAttribute a0 nCode)) ])) []))) []) [])
      [] [] [] ]
  [ MkPrincipal nStudentRole [] [] [nSaveAnswer] [] [] [] [] [] ]
  [ MkLoginRole nAppLogin (MkNonEmpty nStudentRole []) pos4 pos1000 ]
  [] [] [] [] [])

isRelLock : Held -> Bool
isRelLock h = case h.target of
  RelationLock _ => True
  GroupAt _ _ => False

isDeclaredStudentLock : Held -> Bool
isDeclaredStudentLock h = case h.target of
  GroupAt (Declared q) _ => q.name.userNameText == "StudentLockGroup"
  _ => False

-- End-to-end G7 AlphaTest hot-path proof (root causes 1, 2, 3 together through checkInstallation -> decideStorage ->
-- catalogueOf -> planLocks -> checkPlan):
--   - `Sitting(studentId, sittingId, pubId, phase, standing)` under `StudentLockGroup`, with cross-group key `SittingPubId(pubId)`
--   - `PlayerSession(studentId, sittingId, sessionId, lastSeen)` under `StudentLockGroup`, with cross-group key `SessionIdKey(sessionId)`
--   - `GapAnalysis(studentId, sittingId, status)` under `StudentLockGroup`
--   - `QuestionClock(studentId, sittingId, pos)` insert-only under `StudentLockGroup`, with FK `ClockSittingFk -> Sitting`
--   - Stored derived `OwedGapAnalysis(studentId, sittingId, pubId)` joining `GapAnalysis` (`status = 1`) and `Sitting` (`standing != 2`)
--   - Ordered query `owedList` over `OwedGapAnalysis` so `Analysis.Storage` decides `OwedGapAnalysis` is `Stored`
--   - 6 writers: `assignSitting`, `claimSession`, `saveAnswer`, `heartbeat`, `enterClock`, `invalidateSitting`
-- Plus negative control: `OwedWithGlobal` joining `Sitting` with ungrouped `GlobalConfig` MUST stay unbound on `GlobalConfig`!

nG7Root, nG7NegRoot, nPlayerSess, nGapAnalysis, nQClock, nOwedGap, nGlobalCfg, nOwedGlobal : Name
nG7Root = MkName "G7HotPath" Refl
nG7NegRoot = MkName "G7Neg" Refl
nPlayerSess = MkName "PlayerSession" Refl
nGapAnalysis = MkName "GapAnalysis" Refl
nQClock = MkName "QuestionClock" Refl
nOwedGap = MkName "OwedGapAnalysis" Refl
nGlobalCfg = MkName "GlobalConfig" Refl
nOwedGlobal = MkName "OwedWithGlobal" Refl

nPubId, nStanding, nSessionId, nLastSeen, nStatus, nCfgId, nFlag : Name
nPubId = MkName "pubId" Refl
nStanding = MkName "standing" Refl
nSessionId = MkName "sessionId" Refl
nLastSeen = MkName "lastSeen" Refl
nStatus = MkName "status" Refl
nCfgId = MkName "cfgId" Refl
nFlag = MkName "flag" Refl

nSittingPubKey, nSessionIdKey, nClockSitFk : Name
nSittingPubKey = MkName "SittingPubId" Refl
nSessionIdKey = MkName "SessionIdKey" Refl
nClockSitFk = MkName "ClockSittingFk" Refl

nOwedList, nAssignSitting, nClaimSession, nHeartbeat, nEnterClock, nInvalidateSitting, nUpdateGlobal : Name
nOwedList = MkName "owedList" Refl
nAssignSitting = MkName "assignSitting" Refl
nClaimSession = MkName "claimSession" Refl
nHeartbeat = MkName "heartbeat" Refl
nEnterClock = MkName "enterClock" Refl
nInvalidateSitting = MkName "invalidateSitting" Refl
nUpdateGlobal = MkName "updateGlobal" Refl

nGlobalGroup : Name
nGlobalGroup = MkName "GlobalLockGroup" Refl

-- Additional names for multi-param batch denial, ModeLoad secondary-unique, and multi-param stored derived maintenance tests:
nG7BatchRoot, nActiveClock, nExportLedger, nExportSett, nUnsettledExp, nFailedExp : Name
nG7BatchRoot = MkName "G7Batch" Refl
nActiveClock = MkName "ActiveClock" Refl
nExportLedger = MkName "ExportLedger" Refl
nExportSett = MkName "ExportSettlement" Refl
nUnsettledExp = MkName "UnsettledExport" Refl
nFailedExp = MkName "FailedExport" Refl

nEventId, nOutcome, nOpenState, nActiveParam, nClocksParam, nEventsParam, nSettsParam : Name
nEventId = MkName "eventId" Refl
nOutcome = MkName "outcome" Refl
nOpenState = MkName "openState" Refl
nActiveParam = MkName "active" Refl
nClocksParam = MkName "clocks" Refl
nEventsParam = MkName "events" Refl
nSettsParam = MkName "settlements" Refl

nActiveMustBeOpen, nUnsettledList, nFailedList : Name
nActiveMustBeOpen = MkName "ActiveClockMustBeOpen" Refl
nUnsettledList = MkName "unsettledList" Refl
nFailedList = MkName "failedList" Refl

nLoadClocksCall, nLoadClocksLoad, nLoadPlayerSess, nLoadExportsBatch, nEnqueueExport : Name
nLoadClocksCall = MkName "loadClocksCall" Refl
nLoadClocksLoad = MkName "loadClocksLoad" Refl
nLoadPlayerSess = MkName "loadPlayerSessions" Refl
nLoadExportsBatch = MkName "loadExportsBatch" Refl
nEnqueueExport = MkName "enqueueExport" Refl

-- End-to-end test covering all 4 remaining G7 culprits from AlphaTest:
--   1. Multi-param CallMode batch denial check (`loadClocksCall` with `active` & `clocks` params + `ActiveClockMustBeOpen`)
--   2. Multi-param LoadMode batch denial check (`loadClocksLoad` with `active` & `clocks` params)
--   3. LoadMode with cross-group secondary unique (`loadPlayerSessions` on `PlayerSession` with `SessionIdKey(sessionId)`):
--      MUST NOT poison `saveAnswer`/`heartbeat` (`KeyUpd NonKeyColumns` on `lastSeen`) with `RelationLock PlayerSession`!
--   4. Multi-param LoadMode stored derived maintenance (`loadExportsBatch` with `events` & `settlements` params maintaining
--      both antijoin `UnsettledExport = ExportLedger ▷ ExportSettlement` and join `FailedExport = ExportLedger ⋈ ExportSettlement`)
--      beside `enqueueExport` (`CallMode`, `studentId` param) -> ZERO whole-table RelationLocks on all 4 export tables!
alphaTestBatchAndLoadDesc : SemanticDesc
alphaTestBatchAndLoadDesc = oneLayer (MkSchema
  nG7BatchRoot noNames [] [] []
  [ MkRelation nPlayerSess (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nSessionId int8Ty WritingCaller
        , MkBaseAttribute nLastSeen int8Ty WritingCaller ]))
  , MkRelation nQClock (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller
        , MkBaseAttribute nOpenState int8Ty WritingCaller ]))
  , MkRelation nActiveClock (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller ]))
  , MkRelation nExportLedger (DefinitionBase (MkNonEmpty nStudentId [nEventId]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nEventId int8Ty WritingCaller ]))
  , MkRelation nExportSett (DefinitionBase (MkNonEmpty nStudentId [nEventId]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nEventId int8Ty WritingCaller
        , MkBaseAttribute nOutcome int8Ty WritingCaller ]))
  , MkRelation nUnsettledExp (DefinitionDerived
      (DerivedKeyDeclared (MkNonEmpty nStudentId [nEventId]))
      (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nEventId int8Ty])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nExportLedger) [] ]
          [ ExprAntijoin (SourceRelation nExportSett)
              [ MkBinding nStudentId (ExprAttribute a0 nStudentId)
              , MkBinding nEventId (ExprAttribute a0 nEventId) ] ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
            [ MkProjected nEventId (HeadTerm (ExprAttribute a0 nEventId)) ])) []))
      [])
  , MkRelation nFailedExp (DefinitionDerived
      (DerivedKeyDeclared (MkNonEmpty nStudentId [nEventId]))
      (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nEventId int8Ty])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nExportLedger) []
          , MkAtom (SourceRelation nExportSett)
              [ MkBinding nStudentId (ExprAttribute a0 nStudentId)
              , MkBinding nEventId (ExprAttribute a0 nEventId) ] ]
          [ ExprCompare CompareEq (ExprAttribute a1 nOutcome) (ExprLiteral (ValueTyped int8Ty "2")) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
            [ MkProjected nEventId (HeadTerm (ExprAttribute a0 nEventId)) ])) []))
      []) ]
  [ MkConstraint nSessionIdKey Disclosed (RuleKey (MkSide nPlayerSess (MkNonEmpty (TermAttribute nSessionId) []) []))
  , MkConstraint nActiveMustBeOpen Disclosed
      (RuleDenial (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nActiveClock) []
          , MkAtom (SourceRelation nQClock)
              [ MkBinding nStudentId (ExprAttribute a0 nStudentId)
              , MkBinding nSittingId (ExprAttribute a0 nSittingId)
              , MkBinding nPos (ExprAttribute a0 nPos) ] ]
          [ ExprCompare CompareNe (ExprAttribute a1 nOpenState) (ExprLiteral (ValueTyped int8Ty "1")) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId))) [])) []))) ]
  [studentGroupDesc] [] [studentClaimsDesc]
  [ MkPolicy nStudentRole nPlayerSess PolicyAll
  , MkPolicy nStudentRole nQClock PolicyAll
  , MkPolicy nStudentRole nActiveClock PolicyAll
  , MkPolicy nStudentRole nExportLedger PolicyAll
  , MkPolicy nStudentRole nExportSett PolicyAll
  , MkPolicy nStudentRole nUnsettledExp PolicyAll
  , MkPolicy nStudentRole nFailedExp PolicyAll ]
  [ MkQuery nUnsettledList Many []
      (RelOrder
        (RelRules (MkNonEmpty
          (MkRule [ MkAtom (SourceRelation nUnsettledExp) [] ] []
            (MkNonEmpty (MkProjected nEventId (HeadTerm (ExprAttribute a0 nEventId)))
              [ MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)) ])) []))
        (MkNonEmpty (MkOrdering nEventId Ascending) [MkOrdering nStudentId Ascending]))
      [] [nUnsettledExp] PremiseNone
  , MkQuery nFailedList Many []
      (RelOrder
        (RelRules (MkNonEmpty
          (MkRule [ MkAtom (SourceRelation nFailedExp) [] ] []
            (MkNonEmpty (MkProjected nEventId (HeadTerm (ExprAttribute a0 nEventId)))
              [ MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)) ])) []))
        (MkNonEmpty (MkOrdering nEventId Ascending) [MkOrdering nStudentId Ascending]))
      [] [nFailedExp] PremiseNone ]
  []
  [ oneStratumProgram nHeartbeat ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPos (ParamScalar int8Ty)
      , MkParam nLastSeen (ParamScalar int8Ty)
      , MkParam nOpenState (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nPlayerSess (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nPlayerSess) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nLastSeen (HeadTerm (ExprParam nLastSeen)) ])) []))) [])
        [ oneBranch ChangeUpdate nQClock (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nQClock) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
              []
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
                , MkProjected nPos (HeadTerm (ExprParam nPos))
                , MkProjected nOpenState (HeadTerm (ExprParam nOpenState)) ])) []))) [] ])
      [] [] []
  , oneStratumProgram nLoadClocksCall ModeCall
      [ MkParam nActiveParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nPos int8Ty]))
      , MkParam nClocksParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nPos int8Ty, MkAttribute nOpenState int8Ty])) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nActiveClock (TuplesParam nActiveParam) [])
        [ oneBranch ChangeInsert nQClock (TuplesParam nClocksParam) [] ])
      [] [] []
  , oneStratumProgram nLoadClocksLoad ModeLoad
      [ MkParam nActiveParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nPos int8Ty]))
      , MkParam nClocksParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nPos int8Ty, MkAttribute nOpenState int8Ty])) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nActiveClock (TuplesParam nActiveParam) [])
        [ oneBranch ChangeInsert nQClock (TuplesParam nClocksParam) [] ])
      [] [] []
  , oneStratumProgram nLoadPlayerSess ModeLoad
      [ MkParam nRowsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nSessionId int8Ty, MkAttribute nLastSeen int8Ty])) ]
      (MkNonEmpty (oneBranch ChangeInsert nPlayerSess (TuplesParam nRowsParam) []) [])
      [] [] []
  , oneStratumProgram nLoadExportsBatch ModeLoad
      [ MkParam nEventsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nEventId int8Ty]))
      , MkParam nSettsParam (ParamRelation (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nEventId int8Ty, MkAttribute nOutcome int8Ty])) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nExportLedger (TuplesParam nEventsParam) [])
        [ oneBranch ChangeInsert nExportSett (TuplesParam nSettsParam) [] ])
      [] [] []
  , oneStratumProgram nEnqueueExport ModeCall
      [ MkParam nEventId (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nExportLedger (TuplesExpr (RelRules (MkNonEmpty
          (MkRule [] []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nEventId (HeadTerm (ExprParam nEventId)) ])) []))) []) [])
      [] [] [] ]
  [ MkPrincipal nStudentRole [nStudentSess] [nUnsettledList, nFailedList]
      [nHeartbeat, nLoadClocksCall, nLoadClocksLoad, nLoadPlayerSess, nLoadExportsBatch, nEnqueueExport] [] [] [] [] [] ]
  [ MkLoginRole nAppLogin (MkNonEmpty nStudentRole []) pos4 pos1000 ]
  [] [] [] [] [])

globalGroupDesc : LockGroupDesc
globalGroupDesc = MkLockGroup nGlobalGroup (MkNonEmpty (MkAttribute nCfgId int8Ty) []) FirstInsertAny LockingKeyed RetentionKept

alphaTestHotPathDesc : SemanticDesc
alphaTestHotPathDesc = oneLayer (MkSchema
  nG7Root noNames [] [] []
  [ MkRelation nSitting (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPubId int8Ty WritingCaller
        , MkBaseAttribute nPhase int8Ty WritingCaller
        , MkBaseAttribute nStanding int8Ty WritingCaller ]))
  , MkRelation nPlayerSess (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nSessionId int8Ty WritingCaller
        , MkBaseAttribute nLastSeen int8Ty WritingCaller ]))
  , MkRelation nGapAnalysis (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nStatus int8Ty WritingCaller ]))
  , MkRelation nQClock (DefinitionBase (MkNonEmpty nStudentId [nSittingId, nPos]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nPos int8Ty WritingCaller ]))
  , MkRelation nOwedGap (DefinitionDerived
      (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nPubId int8Ty])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nGapAnalysis) []
          , MkAtom (SourceRelation nSitting)
              [ MkBinding nStudentId (ExprAttribute a0 nStudentId)
              , MkBinding nSittingId (ExprAttribute a0 nSittingId) ] ]
          [ ExprCompare CompareEq (ExprAttribute a0 nStatus) (ExprLiteral (ValueTyped int8Ty "1"))
          , ExprCompare CompareNe (ExprAttribute a1 nStanding) (ExprLiteral (ValueTyped int8Ty "2")) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId))
            , MkProjected nPubId (HeadTerm (ExprAttribute a1 nPubId)) ])) []))
      []) ]
  [ MkConstraint nSittingPubKey Disclosed (RuleKey (MkSide nSitting (MkNonEmpty (TermAttribute nPubId) []) []))
  , MkConstraint nSessionIdKey Disclosed (RuleKey (MkSide nPlayerSess (MkNonEmpty (TermAttribute nSessionId) []) []))
  , MkConstraint nClockSitFk Hidden
      (RuleInclusion (MkSide nQClock (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) [])
                     (MkSide nSitting (MkNonEmpty (TermAttribute nStudentId) [TermAttribute nSittingId]) [])) ]
  [studentGroupDesc] [] [studentClaimsDesc]
  [ MkPolicy nStudentRole nSitting PolicyAll
  , MkPolicy nStudentRole nPlayerSess PolicyAll
  , MkPolicy nStudentRole nGapAnalysis PolicyAll
  , MkPolicy nStudentRole nQClock PolicyAll
  , MkPolicy nStudentRole nOwedGap PolicyAll ]
  [ MkQuery nOwedList Many []
      (RelOrder
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nOwedGap) [] ]
            []
            (MkNonEmpty (MkProjected nPubId (HeadTerm (ExprAttribute a0 nPubId)))
              [ MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId))
              , MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId)) ])) []))
        (MkNonEmpty (MkOrdering nPubId Ascending) [MkOrdering nStudentId Ascending, MkOrdering nSittingId Ascending]))
      [] [nOwedGap] PremiseNone ]
  []
  [ oneStratumProgram nAssignSitting ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPubId (ParamScalar int8Ty)
      , MkParam nPhase (ParamScalar int8Ty)
      , MkParam nStanding (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nGapAnalysis) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPubId (HeadTerm (ExprParam nPubId))
              , MkProjected nPhase (HeadTerm (ExprParam nPhase))
              , MkProjected nStanding (HeadTerm (ExprParam nStanding)) ])) []))) []) [])
      [] [] []
  , oneStratumProgram nClaimSession ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPhase (ParamScalar int8Ty)
      , MkParam nSessionId (ParamScalar int8Ty)
      , MkParam nLastSeen (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPhase (HeadTerm (ExprParam nPhase)) ])) []))) [])
        [ oneBranch ChangePut nPlayerSess (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
              []
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
                , MkProjected nSessionId (HeadTerm (ExprParam nSessionId))
                , MkProjected nLastSeen (HeadTerm (ExprParam nLastSeen)) ])) []))) [] ])
      [] [] []
  , oneStratumProgram nSaveAnswer ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPos (ParamScalar int8Ty)
      , MkParam nPhase (ParamScalar int8Ty)
      , MkParam nLastSeen (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPhase (HeadTerm (ExprParam nPhase)) ])) []))) [])
        [ oneBranch ChangeUpdate nPlayerSess (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nPlayerSess) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
              []
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
                , MkProjected nLastSeen (HeadTerm (ExprParam nLastSeen)) ])) []))) []
        , oneBranch ChangeInsert nQClock (TuplesExpr (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
              [ ExprAntijoin (SourceRelation nQClock) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
              (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
                [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
                , MkProjected nPos (HeadTerm (ExprParam nPos)) ])) []))) [] ])
      [] [] []
  , oneStratumProgram nHeartbeat ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nLastSeen (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nPlayerSess (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nPlayerSess) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nLastSeen (HeadTerm (ExprParam nLastSeen)) ])) []))) []) [])
      [] [] []
  , oneStratumProgram nEnterClock ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nPos (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeInsert nQClock (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            [ ExprAntijoin (SourceRelation nQClock) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId), MkBinding nPos (ExprParam nPos)] ]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPos (HeadTerm (ExprParam nPos)) ])) []))) []) [])
      [] [] []
  , oneStratumProgram nInvalidateSitting ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nStanding (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nStanding (HeadTerm (ExprParam nStanding)) ])) []))) []) [])
      [] [] [] ]
  [ MkPrincipal nStudentRole [nStudentSess] [nOwedList]
      [nAssignSitting, nClaimSession, nSaveAnswer, nHeartbeat, nEnterClock, nInvalidateSitting] [] [] [] [] [] ]
  [ MkLoginRole nAppLogin (MkNonEmpty nStudentRole []) pos4 pos1000 ]
  [] [] [] [] [])

-- Negative control: a stored derived relation joining `Sitting` (in `StudentLockGroup`) with `GlobalConfig` (in a
-- DIFFERENT lock group `GlobalLockGroup`) updated by `updateGlobal` MUST NOT falsely bind `GlobalConfig` or `OwedWithGlobal`
-- to `StudentLockGroup` when `updateGlobal` runs!
storedUngroupedSourceDesc : SemanticDesc
storedUngroupedSourceDesc = oneLayer (MkSchema
  nG7NegRoot noNames [] [] []
  [ MkRelation nSitting (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
      (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
        [ MkBaseAttribute nSittingId int8Ty WritingCaller
        , MkBaseAttribute nCfgId int8Ty WritingCaller
        , MkBaseAttribute nStanding int8Ty WritingCaller ]))
  , MkRelation nGlobalCfg (DefinitionBase (MkNonEmpty nCfgId []) (WriteMutable nGlobalGroup)
      (MkNonEmpty (MkBaseAttribute nCfgId int8Ty WritingCaller)
        [ MkBaseAttribute nFlag int8Ty WritingCaller ]))
  , MkRelation nOwedGlobal (DefinitionDerived
      (DerivedKeyDeclared (MkNonEmpty nStudentId [nSittingId]))
      (MkNonEmpty (MkAttribute nStudentId int8Ty) [MkAttribute nSittingId int8Ty, MkAttribute nFlag int8Ty])
      (RelRules (MkNonEmpty
        (MkRule
          [ MkAtom (SourceRelation nSitting) []
          , MkAtom (SourceRelation nGlobalCfg) [MkBinding nCfgId (ExprAttribute a0 nCfgId)] ]
          [ ExprCompare CompareEq (ExprAttribute a1 nFlag) (ExprLiteral (ValueTyped int8Ty "1")) ]
          (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
            [ MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId))
            , MkProjected nFlag (HeadTerm (ExprAttribute a1 nFlag)) ])) []))
      []) ]
  []
  [studentGroupDesc, globalGroupDesc] [] [studentClaimsDesc]
  [ MkPolicy nStudentRole nSitting PolicyAll
  , MkPolicy nStudentRole nGlobalCfg PolicyAll
  , MkPolicy nStudentRole nOwedGlobal PolicyAll ]
  [ MkQuery nOwedList Many []
      (RelOrder
        (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nOwedGlobal) [] ]
            []
            (MkNonEmpty (MkProjected nFlag (HeadTerm (ExprAttribute a0 nFlag)))
              [ MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId))
              , MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId)) ])) []))
        (MkNonEmpty (MkOrdering nFlag Ascending) [MkOrdering nStudentId Ascending, MkOrdering nSittingId Ascending]))
      [] [nOwedGlobal] PremiseNone ]
  []
  [ oneStratumProgram nInvalidateSitting ModeCall
      [ MkParam nSittingId (ParamScalar int8Ty)
      , MkParam nStanding (ParamScalar int8Ty)
      , MkParam nCfgId (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nSitting) [MkBinding nStudentId ownStudent, MkBinding nSittingId (ExprParam nSittingId)] ]
            []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nCfgId (HeadTerm (ExprParam nCfgId))
              , MkProjected nStanding (HeadTerm (ExprParam nStanding)) ])) []))) []) [])
      [] [] []
  , oneStratumProgram nUpdateGlobal ModeCall
      [ MkParam nCfgId (ParamScalar int8Ty)
      , MkParam nFlag (ParamScalar int8Ty) ]
      (MkNonEmpty
        (oneBranch ChangeUpdate nGlobalCfg (TuplesExpr (RelRules (MkNonEmpty
          (MkRule
            [ MkAtom (SourceRelation nGlobalCfg) [MkBinding nCfgId (ExprParam nCfgId)] ]
            []
            (MkNonEmpty (MkProjected nCfgId (HeadTerm (ExprParam nCfgId)))
              [ MkProjected nFlag (HeadTerm (ExprParam nFlag)) ])) []))) []) [])
      [] [] [] ]
  [ MkPrincipal nStudentRole [nStudentSess] [nOwedList] [nInvalidateSitting, nUpdateGlobal] [] [] [] [] [] ]
  [ MkLoginRole nAppLogin (MkNonEmpty nStudentRole []) pos4 pos1000 ]
  [] [] [] [] [])

disjointDenialDesc : SemanticDesc
disjointDenialDesc =
  let nRoot = MkName "DisjDenial" Refl
      nAns = MkName "answeredCount" Refl
      nComp = MkName "comp" Refl
      nMarker = MkName "Marker" Refl
      nDenialPhase = MkName "DenialPhase" Refl
      nDenialComp = MkName "DenialComp" Refl
      nDenialAnti = MkName "DenialAnti" Refl
      nUpdAns = MkName "updateAnswered" Refl
      nUpdPhase = MkName "updatePhase" Refl
      nInsMarker = MkName "insertMarker" Refl
      int4Ty = TypeScalar ScalarInt4
      lit1 = ExprLiteral (ValueTyped int8Ty "1")
      lit10 = ExprLiteral (ValueTyped int8Ty "10") in
  oneLayer (MkSchema
    nRoot noNames [] [] []
    [ MkRelation nSitting (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteMutable nStudentGroup)
        (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
          [ MkBaseAttribute nSittingId int8Ty WritingCaller
          , MkBaseAttribute nPhase int8Ty WritingCaller
          , MkBaseAttribute nAns int4Ty WritingCaller
          , MkBaseAttribute nComp int8Ty (WritingComputed (ExprCompute FnAdd [ExprCast int8Ty (ExprRow nAns), lit1])) ]))
    , MkRelation nMarker (DefinitionBase (MkNonEmpty nStudentId [nSittingId]) (WriteInsertOnly (ClockUnderGroup nStudentGroup))
        (MkNonEmpty (MkBaseAttribute nStudentId int8Ty WritingCaller)
          [ MkBaseAttribute nSittingId int8Ty WritingCaller
          , MkBaseAttribute nPhase int8Ty WritingCaller ])) ]
    [ MkConstraint nDenialPhase Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation nSitting) []]
            [ExprCompare CompareGt (ExprAttribute a0 nPhase) lit10]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
              [MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId))])) [])))
    , MkConstraint nDenialComp Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation nSitting) []]
            [ExprCompare CompareGt (ExprAttribute a0 nComp) lit10]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
              [MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId))])) [])))
    , MkConstraint nDenialAnti Hidden
        (RuleDenial (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation nMarker) []]
            [ExprAntijoin (SourceRelation nSitting)
              [ MkBinding nStudentId (ExprAttribute a0 nStudentId)
              , MkBinding nSittingId (ExprAttribute a0 nSittingId)
              , MkBinding nPhase (ExprAttribute a0 nPhase) ]]
            (MkNonEmpty (MkProjected nStudentId (HeadTerm (ExprAttribute a0 nStudentId)))
              [MkProjected nSittingId (HeadTerm (ExprAttribute a0 nSittingId))])) []))) ]
    [studentGroupDesc] [] [studentClaimsDesc]
    [ MkPolicy nStudentRole nSitting PolicyAll
    , MkPolicy nStudentRole nMarker PolicyAll ]
    [] []
    [ oneStratumProgram nUpdAns ModeCall
        [ MkParam nSittingId (ParamScalar int8Ty)
        , MkParam nAns (ParamScalar int4Ty) ]
        (MkNonEmpty (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule [] []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nAns (HeadTerm (ExprParam nAns)) ])) []))) []) [])
        [] [] []
    , oneStratumProgram nUpdPhase ModeCall
        [ MkParam nSittingId (ParamScalar int8Ty)
        , MkParam nPhase (ParamScalar int8Ty) ]
        (MkNonEmpty (oneBranch ChangeUpdate nSitting (TuplesExpr (RelRules (MkNonEmpty
          (MkRule [] []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPhase (HeadTerm (ExprParam nPhase)) ])) []))) []) [])
        [] [] []
    , oneStratumProgram nInsMarker ModeCall
        [ MkParam nSittingId (ParamScalar int8Ty)
        , MkParam nPhase (ParamScalar int8Ty) ]
        (MkNonEmpty (oneBranch ChangeInsert nMarker (TuplesExpr (RelRules (MkNonEmpty
          (MkRule [] []
            (MkNonEmpty (MkProjected nStudentId (HeadTerm ownStudent))
              [ MkProjected nSittingId (HeadTerm (ExprParam nSittingId))
              , MkProjected nPhase (HeadTerm (ExprParam nPhase)) ])) []))) []) [])
        [] [] [] ]
    [ MkPrincipal nStudentRole [nStudentSess] [] [nUpdAns, nUpdPhase, nInsMarker] [] [] [] [] [] ]
    [ MkLoginRole nAppLogin (MkNonEmpty nStudentRole []) pos4 pos1000 ]
    [] [] [] [] [])

covering
runKeyedPreservation : (0 pg : Pg19Assumed) -> IO Bool
runKeyedPreservation pg = do
  ok1 <- checkDesc "NEW-1 keyed lock preservation (all 7 root causes -> 0 RelationLocks, all Declared StudentLockGroup)" keyedLocksDesc verifyAllKeyed
  ok2 <- checkDesc "G7-P3 plain cross-group secondary unique -> keyed UniqueKey (0 RelationLocks)" crossGroupUniqueDesc verifyKeyedUnique
  ok3 <- checkG7HotPath pg
  ok4 <- checkG7Neg pg
  ok5 <- checkG7BatchAndLoad pg
  ok6 <- checkDisjointDenial pg
  pure (andB (andB (andB ok1 ok2) (andB ok3 ok4)) (andB ok5 ok6))
  where
    findProgIdx : Catalogue -> String -> Lookup Nat
    findProgIdx cat nm = indexWhere (\p => p.path.declName.name.userNameText == nm) cat.programs

    relLocksOf : RobustPlan cat -> Nat -> List String
    relLocksOf rp idx =
      concatMap (\(p, h) => if p == idx then case h.target of { RelationLock r => [r.relName.name.userNameText]; GroupAt _ _ => [] } else [])
                (planLocksHeld rp.plan)

    checkG7HotPath : (0 pg : Pg19Assumed) -> IO Bool
    checkG7HotPath pg =
      let label = "G7 AlphaTest hot-path e2e (stored OwedGapAnalysis + column-disjoint skip + secondary-unique split)" in
      case checkInstallation pg Fresh authorsOnly (unspanned alphaTestHotPathDesc (MkEmitMap [])) of
        Refused rs => do putStrLn ("FAIL " ++ label ++ ": checkInstallation refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
        Internal m => do putStrLn ("FAIL " ++ label ++ ": checkInstallation ICE: " ++ renderDoc (iceDoc m)); pure False
        Done ci =>
          let ls = installationLogical ci
              sp = storagePlanOf ls
              owedQ = MkQualName (MkSchemaName "G7HotPath") (userNameLit "OwedGapAnalysis") in
          if not (isStored sp owedQ) then do putStrLn ("FAIL " ++ label ++ ": OwedGapAnalysis was not decided Stored"); pure False
          else case andThen (orderedChecks (schemaOf ls)) (\ks => catalogueOf ls ks) of
            Refused rs => do putStrLn ("FAIL " ++ label ++ ": catalogueOf refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
            Internal m => do putStrLn ("FAIL " ++ label ++ ": catalogueOf ICE: " ++ renderDoc (iceDoc m)); pure False
            Done cat => case planLocks cat of
              Refused rs => do putStrLn ("FAIL " ++ label ++ ": planLocks refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
              Internal m => do putStrLn ("FAIL " ++ label ++ ": planLocks ICE: " ++ renderDoc (iceDoc m)); pure False
              Done rp => case checkPlan cat rp.plan of
                PlanHolds _ _ =>
                  case [findProgIdx cat "assignSitting", findProgIdx cat "claimSession", findProgIdx cat "saveAnswer",
                        findProgIdx cat "heartbeat", findProgIdx cat "enterClock", findProgIdx cat "invalidateSitting"] of
                    [Found iAssign, Found iClaim, Found iSave, Found iBeat, Found iEnter, Found iInv] =>
                      let mAssign = hasMaintenanceAccess cat iAssign owedQ
                          mClaim = hasMaintenanceAccess cat iClaim owedQ
                          mSave = hasMaintenanceAccess cat iSave owedQ
                          mBeat = hasMaintenanceAccess cat iBeat owedQ
                          mEnter = hasMaintenanceAccess cat iEnter owedQ
                          mInv = hasMaintenanceAccess cat iInv owedQ
                          rAssign = relLocksOf rp iAssign
                          rClaim = relLocksOf rp iClaim
                          rSave = relLocksOf rp iSave
                          rBeat = relLocksOf rp iBeat
                          rEnter = relLocksOf rp iEnter
                          rInv = relLocksOf rp iInv
                          uncaught = [ p | (p, h) <- planLocksHeld rp.plan, case checkPlan cat (dropLock rp.plan p h) of { PlanHolds _ _ => True; _ => False } ]
                          errs : List String
                          errs = (if mAssign then [] else ["assignSitting must maintain OwedGapAnalysis"])
                              ++ (if mInv then [] else ["invalidateSitting must maintain OwedGapAnalysis"])
                              ++ (if not mClaim then [] else ["claimSession must skip OwedGapAnalysis (column-disjoint)"])
                              ++ (if not mSave then [] else ["saveAnswer must skip OwedGapAnalysis (column-disjoint)"])
                              ++ (if not mBeat then [] else ["heartbeat must skip OwedGapAnalysis"])
                              ++ (if not mEnter then [] else ["enterClock must skip OwedGapAnalysis"])
                              ++ (if isNil rSave then [] else ["saveAnswer RelationLocks: " ++ joinBy "," rSave])
                              ++ (if isNil rBeat then [] else ["heartbeat RelationLocks: " ++ joinBy "," rBeat])
                              ++ (if isNil rEnter then [] else ["enterClock RelationLocks: " ++ joinBy "," rEnter])
                              ++ (if isNil rInv then [] else ["invalidateSitting RelationLocks: " ++ joinBy "," rInv])
                              ++ (if isNil rAssign then [] else ["assignSitting RelationLocks=" ++ joinBy "," rAssign ++ " (want 0)"])
                              ++ (if isNil rClaim then [] else ["claimSession RelationLocks=" ++ joinBy "," rClaim ++ " (want 0)"])
                              ++ (if isNil uncaught then [] else ["dropped lock(s) not caught by checkPlan"]) in
                      case errs of
                        [] => do putStrLn ("ok   " ++ label); pure True
                        _ => do putStrLn ("FAIL " ++ label ++ ": " ++ joinBy "; " errs); pure False
                    _ => do putStrLn ("FAIL " ++ label ++ ": missing expected program(s) in catalogue"); pure False
                _ => do putStrLn ("FAIL " ++ label ++ ": checkPlan failed"); pure False

    checkG7Neg : (0 pg : Pg19Assumed) -> IO Bool
    checkG7Neg pg =
      let label = "G7 negative control (stored derived joining cross-group GlobalConfig keeps RelationLock on OwedWithGlobal/GlobalConfig)" in
      case checkInstallation pg Fresh authorsOnly (unspanned storedUngroupedSourceDesc (MkEmitMap [])) of
        Refused rs => do putStrLn ("FAIL " ++ label ++ ": checkInstallation refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
        Internal m => do putStrLn ("FAIL " ++ label ++ ": checkInstallation ICE: " ++ renderDoc (iceDoc m)); pure False
        Done ci =>
          let ls = installationLogical ci
              owedQ = MkQualName (MkSchemaName "G7Neg") (userNameLit "OwedWithGlobal") in
          if not (isStored (storagePlanOf ls) owedQ) then do putStrLn ("FAIL " ++ label ++ ": OwedWithGlobal was not decided Stored"); pure False
          else case andThen (orderedChecks (schemaOf ls)) (\ks => catalogueOf ls ks) of
            Refused rs => do putStrLn ("FAIL " ++ label ++ ": catalogueOf refused"); pure False
            Internal m => do putStrLn ("FAIL " ++ label ++ ": catalogueOf ICE"); pure False
            Done cat => case planLocks cat of
              Done rp => case (checkPlan cat rp.plan, findProgIdx cat "updateGlobal") of
                (PlanHolds _ _, Found iUpd) =>
                  let rUpd = relLocksOf rp iUpd
                      ok = andB (hasMaintenanceAccess cat iUpd owedQ) (not (isNil rUpd)) in
                  if ok then do putStrLn ("ok   " ++ label ++ " (RelationLocks=" ++ joinBy "," rUpd ++ ")"); pure True
                  else do putStrLn ("FAIL " ++ label ++ ": expected maintenance + RelationLock on updateGlobal, got " ++ joinBy "," rUpd); pure False
                _ => do putStrLn ("FAIL " ++ label ++ ": checkPlan failed or updateGlobal missing"); pure False
              _ => do putStrLn ("FAIL " ++ label ++ ": planLocks failed"); pure False

    checkG7BatchAndLoad : (0 pg : Pg19Assumed) -> IO Bool
    checkG7BatchAndLoad pg =
      let label = "G7 multi-param batch denials + ModeLoad cross-unique + multi-param stored derived maintenance" in
      case checkInstallation pg Fresh authorsOnly (unspanned alphaTestBatchAndLoadDesc (MkEmitMap [])) of
        Refused rs => do putStrLn ("FAIL " ++ label ++ ": checkInstallation refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
        Internal m => do putStrLn ("FAIL " ++ label ++ ": checkInstallation ICE: " ++ renderDoc (iceDoc m)); pure False
        Done ci =>
          let ls = installationLogical ci
              sp = storagePlanOf ls
              unsettledQ = MkQualName (MkSchemaName "G7Batch") (userNameLit "UnsettledExport")
              failedQ = MkQualName (MkSchemaName "G7Batch") (userNameLit "FailedExport") in
          if not (andB (isStored sp unsettledQ) (isStored sp failedQ))
            then do putStrLn ("FAIL " ++ label ++ ": UnsettledExport/FailedExport not decided Stored"); pure False
          else case andThen (orderedChecks (schemaOf ls)) (\ks => catalogueOf ls ks) of
            Refused rs => do putStrLn ("FAIL " ++ label ++ ": catalogueOf refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
            Internal m => do putStrLn ("FAIL " ++ label ++ ": catalogueOf ICE: " ++ renderDoc (iceDoc m)); pure False
            Done cat => case planLocks cat of
              Refused rs => do putStrLn ("FAIL " ++ label ++ ": planLocks refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
              Internal m => do putStrLn ("FAIL " ++ label ++ ": planLocks ICE: " ++ renderDoc (iceDoc m)); pure False
              Done rp => case checkPlan cat rp.plan of
                PlanHolds _ _ =>
                  case [findProgIdx cat "heartbeat", findProgIdx cat "loadClocksCall", findProgIdx cat "loadClocksLoad",
                        findProgIdx cat "loadPlayerSessions", findProgIdx cat "loadExportsBatch", findProgIdx cat "enqueueExport"] of
                    [Found iBeat, Found iCallClk, Found iLoadClk, Found iLoadPS, Found iLoadExp, Found iEnq] =>
                      let rBeat = relLocksOf rp iBeat
                          rCallClk = relLocksOf rp iCallClk
                          rLoadClk = relLocksOf rp iLoadClk
                          rLoadPS = relLocksOf rp iLoadPS
                          rLoadExp = relLocksOf rp iLoadExp
                          rEnq = relLocksOf rp iEnq
                          uncaught = [ p | (p, h) <- planLocksHeld rp.plan, case checkPlan cat (dropLock rp.plan p h) of { PlanHolds _ _ => True; _ => False } ]
                          errs : List String
                          errs = (if isNil rBeat then [] else ["heartbeat RelationLocks=" ++ joinBy "," rBeat])
                              ++ (if isNil rCallClk then [] else ["loadClocksCall RelationLocks=" ++ joinBy "," rCallClk])
                              ++ (if isNil rLoadClk then [] else ["loadClocksLoad RelationLocks=" ++ joinBy "," rLoadClk])
                              ++ (if isNil rLoadPS then [] else ["loadPlayerSessions RelationLocks=" ++ joinBy "," rLoadPS ++ " (want 0)"])
                              ++ (if isNil rLoadExp then [] else ["loadExportsBatch RelationLocks=" ++ joinBy "," rLoadExp])
                              ++ (if isNil rEnq then [] else ["enqueueExport RelationLocks=" ++ joinBy "," rEnq])
                              ++ (if isNil uncaught then [] else ["dropped lock(s) not caught by checkPlan"]) in
                      case errs of
                        [] => do putStrLn ("ok   " ++ label); pure True
                        _ => do putStrLn ("FAIL " ++ label ++ ": " ++ joinBy "; " errs); pure False
                    _ => do putStrLn ("FAIL " ++ label ++ ": missing program(s) in catalogue"); pure False
                _ => do putStrLn ("FAIL " ++ label ++ ": checkPlan failed"); pure False
    checkDisjointDenial : (0 pg : Pg19Assumed) -> IO Bool
    checkDisjointDenial pg =
      let label = "Disjoint denial elimination (catalogue ViolationReads + computed soundness + keyed lock preservation)" in
      case checkInstallation pg Fresh authorsOnly (unspanned disjointDenialDesc (MkEmitMap [])) of
        Refused rs => do putStrLn ("FAIL " ++ label ++ ": checkInstallation refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
        Internal m => do putStrLn ("FAIL " ++ label ++ ": checkInstallation ICE: " ++ renderDoc (iceDoc m)); pure False
        Done ci =>
          let ls = installationLogical ci in
          case andThen (orderedChecks (schemaOf ls)) (\ks => catalogueOf ls ks) of
            Refused rs => do putStrLn ("FAIL " ++ label ++ ": catalogueOf refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
            Internal m => do putStrLn ("FAIL " ++ label ++ ": catalogueOf ICE: " ++ renderDoc (iceDoc m)); pure False
            Done cat => case planLocks cat of
              Refused rs => do putStrLn ("FAIL " ++ label ++ ": planLocks refused"); pure False
              Internal m => do putStrLn ("FAIL " ++ label ++ ": planLocks ICE"); pure False
              Done rp => case (checkPlan cat rp.plan, findProgIdx cat "updateAnswered", findProgIdx cat "updatePhase") of
                (PlanHolds _ _, Found iAns, Found iPhase) =>
                  let hasViol : Nat -> String -> Bool
                      hasViol idx cname = case indexList idx cat.programs of
                        Missing => False
                        Found pf => any (\st => any (\a => case a.origin of
                          CheckAccess (ConstraintDecl q) ViolationRead => q.name.userNameText == cname
                          _ => False) (neToList st.accesses)) (neToList (programStatements pf))
                      rAns = relLocksOf rp iAns
                      rPhase = relLocksOf rp iPhase
                      errs : List String
                      errs = (if not (hasViol iAns "DenialPhase") then [] else ["updateAnswered must skip DenialPhase"])
                          ++ (if not (hasViol iAns "DenialAnti") then [] else ["updateAnswered must skip DenialAnti"])
                          ++ (if hasViol iAns "DenialComp" then [] else ["updateAnswered must keep DenialComp (computed dep)"])
                          ++ (if hasViol iPhase "DenialPhase" then [] else ["updatePhase must keep DenialPhase"])
                          ++ (if hasViol iPhase "DenialAnti" then [] else ["updatePhase must keep DenialAnti"])
                          ++ (if not (hasViol iPhase "DenialComp") then [] else ["updatePhase must skip DenialComp"])
                          ++ (if isNil rAns then [] else ["updateAnswered RelationLocks: " ++ joinBy "," rAns])
                          ++ (if isNil rPhase then [] else ["updatePhase RelationLocks: " ++ joinBy "," rPhase]) in
                  case errs of
                    [] => do putStrLn ("ok   " ++ label); pure True
                    _ => do putStrLn ("FAIL " ++ label ++ ": " ++ joinBy "; " errs); pure False
                _ => do putStrLn ("FAIL " ++ label ++ ": checkPlan failed or program missing"); pure False

    verifyAllKeyed : (cat : Catalogue) -> RobustPlan cat -> Either String String
    verifyAllKeyed cat rp =
      let held = planLocksHeld rp.plan
          relLocks = filter (\(_, h) => isRelLock h) held
          nonStudent = filter (\(_, h) => not (isDeclaredStudentLock h)) held
          latePts = mapToList (planPoints rp.plan)
          uncaught = [ p | (p, h) <- held, case checkPlan cat (dropLock rp.plan p h) of { PlanHolds _ _ => True; _ => False } ]
       in if not (isNil relLocks) then Left ("escalated to " ++ show (length relLocks) ++ " RelationLock(s)")
          else if not (isNil nonStudent) then Left ("found non-StudentLockGroup lock(s)")
          else if isNil held then Left ("expected keyed StudentLockGroup locks, got 0 locks")
          else if not (isNil latePts) then Left ("unexpected late lock point(s): " ++ show (length latePts))
          else if not (isNil uncaught) then Left ("dropped lock(s) not caught by checkPlan")
          else Right (show (length held) ++ " keyed StudentLockGroup lock(s), 0 RelationLocks, lockPoint=0")

    verifyKeyedUnique : (cat : Catalogue) -> RobustPlan cat -> Either String String
    verifyKeyedUnique cat rp =
      let held = planLocksHeld rp.plan
          relLocks = filter (\(_, h) => isRelLock h) held
          uniqueLocks = filter (\(_, h) => case h.target of { GroupAt (UniqueKey _) _ => True; _ => False }) held
          uncaught = [ p | (p, h) <- held, case checkPlan cat (dropLock rp.plan p h) of { PlanHolds _ _ => True; _ => False } ]
       in if not (isNil relLocks) then Left ("unexpected RelationLock escalation: " ++ show (length relLocks))
          else if isNil uniqueLocks then Left "expected keyed UniqueKey lock on cross-group secondary unique, got none"
          else if not (isNil uncaught) then Left "dropped lock(s) not caught by checkPlan"
          else Right (show (length uniqueLocks) ++ " keyed UniqueKey lock(s), 0 RelationLocks")

    checkDesc : String -> SemanticDesc -> ((cat : Catalogue) -> RobustPlan cat -> Either String String) -> IO Bool
    checkDesc label desc check = case checkInstallation pg Fresh authorsOnly (unspanned desc (MkEmitMap [])) of
      Refused rs => do putStrLn ("FAIL " ++ label ++ ": checkInstallation refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
      Internal m => do putStrLn ("FAIL " ++ label ++ ": checkInstallation ICE: " ++ renderDoc (iceDoc m)); pure False
      Done ci => case andThen (orderedChecks (schemaOf (installationLogical ci))) (\ks => catalogueOf (installationLogical ci) ks) of
        Refused rs => do putStrLn ("FAIL " ++ label ++ ": catalogueOf refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
        Internal m => do putStrLn ("FAIL " ++ label ++ ": catalogueOf ICE: " ++ renderDoc (iceDoc m)); pure False
        Done cat => case planLocks cat of
          Refused rs => do putStrLn ("FAIL " ++ label ++ ": planLocks refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
          Internal m => do putStrLn ("FAIL " ++ label ++ ": planLocks ICE: " ++ renderDoc (iceDoc m)); pure False
          Done rp => case checkPlan cat rp.plan of
            PlanHolds _ _ => case check cat rp of
              Right msg => do putStrLn ("ok   " ++ label ++ " (" ++ msg ++ ")"); pure True
              Left why => do putStrLn ("FAIL " ++ label ++ ": " ++ why); pure False
            _ => do putStrLn ("FAIL " ++ label ++ ": checkPlan failed"); pure False

covering
main : IO ()
main = do
  pg <- assumePg19
  oks <- traverse (runCase pg) cases
  kOk <- runKeyedPreservation pg
  if andB (all id oks) kOk then exitSuccess else exitFailure
