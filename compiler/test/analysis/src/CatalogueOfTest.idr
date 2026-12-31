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
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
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

covering
runKeyedPreservation : (0 pg : Pg19Assumed) -> IO Bool
runKeyedPreservation pg = do
  ok1 <- checkDesc "NEW-1 keyed lock preservation (all 7 root causes -> 0 RelationLocks, all Declared StudentLockGroup)" keyedLocksDesc verifyAllKeyed
  ok2 <- checkDesc "NEW-1 negative control (cross-group secondary unique -> escalates to RelationLock)" crossGroupUniqueDesc verifyEscalates
  pure (andB ok1 ok2)
  where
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

    verifyEscalates : (cat : Catalogue) -> RobustPlan cat -> Either String String
    verifyEscalates _ rp =
      let held = planLocksHeld rp.plan
          relLocks = filter (\(_, h) => isRelLock h) held
       in if isNil relLocks then Left "expected RelationLock escalation on cross-group secondary unique, got none"
          else Right (show (length relLocks) ++ " RelationLock(s) as required")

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
