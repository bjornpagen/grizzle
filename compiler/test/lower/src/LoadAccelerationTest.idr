||| Compiler-level tests for `g.load` (`LoadWrite`) acceleration over:
|||   1. Cross-installation closed-publisher foreign keys (`importReferences`): verifies `LoadCase`, fenced `OFFSET 0`
|||      barrier-view `ImportProbe`, publisher key `INDEX_SCAN` advice under `AdviceOn`, writer SELECT grants on the
|||      law barrier view, and `checkHeldWith` against `publishedObjects`;
|||   2. `WITHOUT OVERLAPS` keys (`overlapKeys`): both with equality columns `(room, stay WITHOUT OVERLAPS)` and zero
|||      equality columns `(span WITHOUT OVERLAPS)`, verifying `LoadCase`, GiST exclusion `INDEX_SCAN` advice,
|||      `WITH RECURSIVE` within-document overlap chain simulation, `23P01` witness, and refusal of 2+ independent
|||      overlap keys (`NotImplemented LoadWrite`);
|||   3. `memberSequences` (`g.sequence` positioned + `g.counted` unpositioned + `g.fold` count/sum/max under a
|||      `StudentUnit` lock group): verifies `LoadCase`, `SequencePositions` `23514` witness, `CteJoinNeed` owner PK
|||      `INDEX_SCAN` advice, `Tag` `g.counted` `23503` FK witness, AND that `loadStudentWork`'s `RobustPlan` takes
|||      `KeyedGroup (Declared StudentUnit)` with ZERO `WholeRelation` locks so disjoint lock groups run concurrently.
module LoadAccelerationTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Ddl.Object
import Grizzle.Ddl.Published
import Grizzle.Emit.Codecs
import Grizzle.Lower.Locks
import Grizzle.Lower.Program

%default total

pubSch, conSch, ovSch, ovBadSch, seqSch : Name
pubSch = MkName "Pub" Refl
conSch = MkName "Con" Refl
ovSch = MkName "Ov" Refl
ovBadSch = MkName "OvBad" Refl
seqSch = MkName "Seq" Refl

stdRel, alignRel, bookingRel, seasonRel, windowRel, studentRel, attemptRel, tagRel : Name
stdRel = MkName "Standard" Refl
alignRel = MkName "Alignment" Refl
bookingRel = MkName "Booking" Refl
seasonRel = MkName "Season" Refl
windowRel = MkName "Window" Refl
studentRel = MkName "Student" Refl
attemptRel = MkName "Attempt" Refl
tagRel = MkName "Tag" Refl

idCol, labelCol, stdIdCol, roomCol, stayCol, spanCol, accountCol : Name
idCol = MkName "id" Refl
labelCol = MkName "label" Refl
stdIdCol = MkName "stdId" Refl
roomCol = MkName "room" Refl
stayCol = MkName "stay" Refl
spanCol = MkName "span" Refl
accountCol = MkName "account" Refl

studentIdCol, attemptCountCol, totalScoreCol, bestScoreCol, tagCountCol, posCol, scoreCol, tagIdCol : Name
studentIdCol = MkName "studentId" Refl
attemptCountCol = MkName "attemptCount" Refl
totalScoreCol = MkName "totalScore" Refl
bestScoreCol = MkName "bestScore" Refl
tagCountCol = MkName "tagCount" Refl
posCol = MkName "pos" Refl
scoreCol = MkName "score" Refl
tagIdCol = MkName "tagId" Refl

stdsPub, alignStdCon, bookingWinCon, seasonSpanCon, disjointCon, coverageCon : Name
stdsPub = MkName "standards" Refl
alignStdCon = MkName "alignStd" Refl
bookingWinCon = MkName "bookingWindow" Refl
seasonSpanCon = MkName "seasonSpan" Refl
disjointCon = MkName "disjoint" Refl
coverageCon = MkName "coverage" Refl

studentUnitGrp, studentAttemptsCon, studentTotalCon, studentBestCon, studentTagsCon : Name
studentUnitGrp = MkName "StudentUnit" Refl
studentAttemptsCon = MkName "studentAttempts" Refl
studentTotalCon = MkName "studentTotal" Refl
studentBestCon = MkName "studentBest" Refl
studentTagsCon = MkName "studentTags" Refl

saveStdsProg, loadAlignsProg, loadBookingsProg, loadSeasonsProg, loadWindowsProg, loadStudentWorkProg : Name
saveStdsProg = MkName "saveStandards" Refl
loadAlignsProg = MkName "loadAlignments" Refl
loadBookingsProg = MkName "loadBookings" Refl
loadSeasonsProg = MkName "loadSeasons" Refl
loadWindowsProg = MkName "loadWindows" Refl
loadStudentWorkProg = MkName "loadStudentWork" Refl

rowsParam, studentsParam, attemptsParam, tagsParam : Name
rowsParam = MkName "rows" Refl
studentsParam = MkName "students" Refl
attemptsParam = MkName "attempts" Refl
tagsParam = MkName "tags" Refl

editorRole, loaderRole, pubAppLogin, conAppLogin, ovAppLogin, ov2AppLogin, seqAppLogin : Name
editorRole = MkName "editor" Refl
loaderRole = MkName "loader" Refl
pubAppLogin = MkName "pub_app" Refl
conAppLogin = MkName "con_app" Refl
ovAppLogin = MkName "ov_app" Refl
ov2AppLogin = MkName "ov2_app" Refl
seqAppLogin = MkName "seq_app" Refl

int8Ty, natTy, dateRangeTy, text32 : TypeDesc
int8Ty = TypeScalar ScalarInt8
natTy = TypeScalar ScalarNatural
dateRangeTy = TypeRange (TypeScalar ScalarDate)
text32 = TypeText [] (BytesAtMost (MkSafeInt 32 Refl))

intVal : String -> ValueDesc
intVal s = case checkBool (isIntegerText s) of
  IsTrue p => ValueInteger (MkIntegerText s p)
  IsFalse _ => ValueBoolean False

zeroVal, minInt8Val : ValueDesc
zeroVal = intVal "0"
minInt8Val = intVal "-9223372036854775808"

pool4, ms5000 : PositiveInt
pool4 = MkPositiveInt 4 Refl
ms5000 = MkPositiveInt 5000 Refl

containsSub : String -> String -> Bool
containsSub needle haystack = go (unpack needle) (unpack haystack)
  where
    go : List Char -> List Char -> Bool
    go n [] = isNil n
    go n hs@(_ :: rest) = if isPrefixOf n hs then True else go n rest

failOf : Outcome a -> String
failOf (Done _) = "Done"
failOf (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failOf (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

okIf : Bool -> String -> Either String ()
okIf True _ = Right ()
okIf False msg = Left msg

hasLoadCase : String -> List (ProgramSpec ev) -> Bool
hasLoadCase progName = any isTarget
  where
    isTarget : ProgramSpec ev -> Bool
    isTarget p = case p.shape of
      LoadCase _ _ _ _ _ => p.programPath.declName.name.userNameText == progName
      _ => False

checkDesc : (0 pg : Pg19Assumed) -> SchemaDesc -> Either String CheckedInstallation
checkDesc pg layer = case stackLayers (MkNonEmpty layer []) of
  Left _ => Left "layers did not stack"
  Right d => case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
    Done ci => Right ci
    other => Left ("checkInstallation failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- 1. Cross-installation closed-publisher foreign keys (`importReferences`)

pubSchema : SchemaDesc
pubSchema =
  MkSchema pubSch noNames [] [] []
    [ MkRelation stdRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [MkBaseAttribute labelCol text32 WritingCaller])) ]
    [] [] [] []
    [ MkPolicy editorRole stdRel PolicyAll ]
    [] []
    [ oneStratumProgram saveStdsProg ModeCall
        [MkParam rowsParam (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty) [MkAttribute labelCol text32]))]
        (MkNonEmpty (oneBranch ChangeInsert stdRel (TuplesParam rowsParam) []) [])
        [] [] [] ]
    [ MkPrincipal editorRole [] [] [saveStdsProg] [] [] [] [] [] ]
    [ MkLoginRole pubAppLogin (MkNonEmpty editorRole []) pool4 ms5000 ]
    []
    [ MkPublication stdsPub stdRel
        (MkNonEmpty idCol [labelCol])
        (MkNonEmpty (MkRecipient conSch loaderRole) []) ]
    [] [] []

conSchema : SchemaDesc
conSchema =
  MkSchema conSch noNames [] [] []
    [ MkRelation stdRel
        (DefinitionImported (MkNonEmpty idCol [])
          (MkImportSource pubSch pubSch stdsPub SameBundle)
          (MkNonEmpty (MkAttribute idCol int8Ty) [MkAttribute labelCol text32]))
    , MkRelation alignRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [MkBaseAttribute stdIdCol int8Ty WritingCaller])) ]
    [ MkConstraint alignStdCon Hidden
        (RuleInclusion
          (MkSide alignRel (MkNonEmpty (TermAttribute stdIdCol) []) [])
          (MkSide stdRel (MkNonEmpty (TermAttribute idCol) []) [])) ]
    [] [] []
    [ MkPolicy loaderRole alignRel PolicyAll ]
    [] []
    [ oneStratumProgram loadAlignsProg ModeLoad
        [MkParam rowsParam (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty) [MkAttribute stdIdCol int8Ty]))]
        (MkNonEmpty (oneBranch ChangeInsert alignRel (TuplesParam rowsParam) []) [])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadAlignsProg] [] [] [] [] [] ]
    [ MkLoginRole conAppLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

testImportReferences : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
testImportReferences pg adv = do
  pubCi <- checkDesc pg pubSchema
  conCi <- checkDesc pg conSchema
  case checkBundle (MkNonEmpty pubCi [conCi]) of
    BundleRefused rs => Left ("checkBundle refused: " ++ show (length (neToList rs)))
    BundleIce m => Left ("checkBundle ICE: " ++ renderDoc (iceDoc m))
    Bundled bundle => case lower BootstrapSuperuser adv pubCi noBundleImports of
      Done pubLp =>
        let imports = MkBundleImports (bundleContracts bundle) (bundleReferences bundle) (map fst (bundleMembers bundle)) [(identLit (userNameLit "Pub"), publisherOf pubCi pubLp)] (bundleExternals bundle) in
        case lower BootstrapSuperuser adv conCi imports of
          Done conLp =>
            case publishedObjects (identLit (userNameLit "Con")) conCi (bundleMembers bundle) (loweredDerivedSources conLp) (bundleContracts bundle) (bundleReferences bundle) of
              Done crossing =>
                case checkHeldWith conLp crossing of
                  Done () =>
                    let ddl = unlines (installationDdl (loweredObjects conLp ++ crossing)) in
                    do okIf (hasLoadCase "loadAlignments" (loweredPrograms conLp)) "loadAlignments is not LoadCase"
                       okIf (containsSub "OFFSET 0" ddl) "missing OFFSET 0 fenced ImportProbe in apply DDL"
                       okIf (containsSub "23503" ddl) "missing 23503 witness for import FK"
                       okIf (containsSub "__grizzle__Con__imports" ddl) "missing consumer lawView schema in apply DDL"
                       case adv of
                         AdviceOn => do
                           okIf (containsSub "INDEX_SCAN(g__0@" ddl && containsSub "\"Pub\".\"Standard__pkey\"" ddl)
                             "missing publisher key INDEX_SCAN advice for ImportProbe"
                           okIf (not (containsSub "SEQ_SCAN(g__0@" ddl))
                             "unexpected SEQ_SCAN on imported publisher table"
                         AdviceOff => Right ()
                  other => Left ("checkHeldWith failed: " ++ failOf other)
              other => Left ("publishedObjects failed: " ++ failOf other)
          other => Left ("lower Con failed: " ++ failOf other)
      other => Left ("lower Pub failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- 2. `WITHOUT OVERLAPS` keys (`overlapKeys`)

overlapSchema : SchemaDesc
overlapSchema =
  MkSchema ovSch noNames [] [] []
    [ MkRelation bookingRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [ MkBaseAttribute roomCol int8Ty WritingCaller
            , MkBaseAttribute stayCol dateRangeTy WritingCaller ]))
    , MkRelation seasonRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [MkBaseAttribute spanCol dateRangeTy WritingCaller])) ]
    [ MkConstraint bookingWinCon Hidden
        (RuleKey (MkSide bookingRel (MkNonEmpty (TermAttribute roomCol) [TermOverlap stayCol]) []))
    , MkConstraint seasonSpanCon Hidden
        (RuleKey (MkSide seasonRel (MkNonEmpty (TermOverlap spanCol) []) [])) ]
    [] [] []
    [ MkPolicy loaderRole bookingRel PolicyAll, MkPolicy loaderRole seasonRel PolicyAll ]
    [] []
    [ oneStratumProgram loadBookingsProg ModeLoad
        [MkParam rowsParam (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty)
          [MkAttribute roomCol int8Ty, MkAttribute stayCol dateRangeTy]))]
        (MkNonEmpty (oneBranch ChangeInsert bookingRel (TuplesParam rowsParam) []) [])
        [] [] []
    , oneStratumProgram loadSeasonsProg ModeLoad
        [MkParam rowsParam (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty)
          [MkAttribute spanCol dateRangeTy]))]
        (MkNonEmpty (oneBranch ChangeInsert seasonRel (TuplesParam rowsParam) []) [])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadBookingsProg, loadSeasonsProg] [] [] [] [] [] ]
    [ MkLoginRole ovAppLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

multiOverlapBadSchema : SchemaDesc
multiOverlapBadSchema =
  MkSchema ovBadSch noNames [] [] []
    [ MkRelation windowRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [ MkBaseAttribute accountCol int8Ty WritingCaller
            , MkBaseAttribute spanCol dateRangeTy WritingCaller ])) ]
    [ MkConstraint disjointCon Hidden
        (RuleKey (MkSide windowRel (MkNonEmpty (TermOverlap spanCol) []) []))
    , MkConstraint coverageCon Hidden
        (RuleKey (MkSide windowRel (MkNonEmpty (TermAttribute accountCol) [TermOverlap spanCol]) [])) ]
    [] [] []
    [ MkPolicy loaderRole windowRel PolicyAll ]
    [] []
    [ oneStratumProgram loadWindowsProg ModeLoad
        [MkParam rowsParam (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty)
          [MkAttribute accountCol int8Ty, MkAttribute spanCol dateRangeTy]))]
        (MkNonEmpty (oneBranch ChangeInsert windowRel (TuplesParam rowsParam) []) [])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadWindowsProg] [] [] [] [] [] ]
    [ MkLoginRole ov2AppLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

testOverlapKeys : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
testOverlapKeys pg adv = do
  ci <- checkDesc pg overlapSchema
  case lower BootstrapSuperuser adv ci noBundleImports of
    Done lp =>
      let ddl = unlines (installationDdl (loweredObjects lp)) in
      do okIf (hasLoadCase "loadBookings" (loweredPrograms lp)) "loadBookings is not LoadCase"
         okIf (hasLoadCase "loadSeasons" (loweredPrograms lp)) "loadSeasons is not LoadCase"
         okIf (containsSub "23P01" ddl) "missing 23P01 witness in overlap apply DDL"
         okIf (containsSub "WITH RECURSIVE" ddl) "missing WITH RECURSIVE within-doc chain CTE"
         okIf (containsSub "range_agg(" ddl) "missing range_agg in overlap apply DDL"
         okIf (containsSub "pg_catalog.multirange(" ddl) "missing multirange in overlap apply DDL"
         okIf (containsSub " && " ddl) "missing && range overlap operator"
         case adv of
           AdviceOn => do
             okIf (containsSub "\"Ov\".\"Booking__room__stay__excl\"" ddl) "missing Booking GiST index advice"
             okIf (containsSub "\"Ov\".\"Season__span__excl\"" ddl) "missing Season GiST index advice"
           AdviceOff => Right ()
    other => Left ("lower overlapSchema failed: " ++ failOf other)

testMultiOverlapRefused : (0 pg : Pg19Assumed) -> Either String ()
testMultiOverlapRefused pg = do
  ci <- checkDesc pg multiOverlapBadSchema
  case lower BootstrapSuperuser AdviceOff ci noBundleImports of
    Refused rs =>
      okIf (any (\r => case r.kind of { NotImplemented LoadWrite => True; _ => False }) (neToList rs))
        ("expected NotImplemented LoadWrite, got " ++ failOf (the (Outcome ()) (Refused rs)))
    other => Left ("expected refusal for 2 independent overlap keys, got " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- 3. `memberSequences` (`g.sequence` + `g.counted` + `g.fold`) + keyed `StudentUnit` lock group

sequenceSchema : SchemaDesc
sequenceSchema =
  MkSchema seqSch noNames [] [] []
    [ MkRelation studentRel
        (DefinitionBase (MkNonEmpty studentIdCol []) (WriteMutable studentUnitGrp)
          (MkNonEmpty (MkBaseAttribute studentIdCol int8Ty WritingCaller)
            [ MkBaseAttribute attemptCountCol natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute totalScoreCol int8Ty (WritingAccumulated zeroVal)
            , MkBaseAttribute bestScoreCol int8Ty (WritingAccumulated minInt8Val)
            , MkBaseAttribute tagCountCol natTy (WritingAccumulated zeroVal) ]))
    , MkRelation attemptRel
        (DefinitionBase (MkNonEmpty studentIdCol [posCol]) (WriteInsertOnly (ClockUnderGroup studentUnitGrp))
          (MkNonEmpty (MkBaseAttribute studentIdCol int8Ty WritingCaller)
            [ MkBaseAttribute posCol natTy WritingCaller
            , MkBaseAttribute scoreCol int8Ty WritingCaller ]))
    , MkRelation tagRel
        (DefinitionBase (MkNonEmpty studentIdCol [tagIdCol]) (WriteInsertOnly (ClockUnderGroup studentUnitGrp))
          (MkNonEmpty (MkBaseAttribute studentIdCol int8Ty WritingCaller)
            [MkBaseAttribute tagIdCol int8Ty WritingCaller])) ]
    [ MkConstraint studentAttemptsCon Hidden
        (RuleSequence
          (MkSide attemptRel (MkNonEmpty (TermAttribute studentIdCol) [TermAttribute posCol]) [])
          (MkSlots studentRel attemptCountCol)
          SequenceCaller)
    , MkConstraint studentTotalCon Hidden
        (RuleFold studentAttemptsCon MonoidSum
          (MkSide attemptRel (MkNonEmpty (TermAttribute studentIdCol) [TermAttribute scoreCol]) [])
          (MkSide studentRel (MkNonEmpty (TermAttribute studentIdCol) [TermAttribute totalScoreCol]) []))
    , MkConstraint studentBestCon Hidden
        (RuleFold studentAttemptsCon MonoidMax
          (MkSide attemptRel (MkNonEmpty (TermAttribute studentIdCol) [TermAttribute scoreCol]) [])
          (MkSide studentRel (MkNonEmpty (TermAttribute studentIdCol) [TermAttribute bestScoreCol]) []))
    , MkConstraint studentTagsCon Hidden
        (RuleCounted
          (MkSide tagRel (MkNonEmpty (TermAttribute studentIdCol) []) [])
          (MkSlots studentRel tagCountCol)) ]
    [ MkLockGroup studentUnitGrp
        (MkNonEmpty (MkAttribute studentIdCol int8Ty) [])
        FirstInsertAny LockingKeyed RetentionKept ]
    [] []
    [ MkPolicy loaderRole studentRel PolicyAll
    , MkPolicy loaderRole attemptRel PolicyAll
    , MkPolicy loaderRole tagRel PolicyAll ]
    [] []
    [ oneStratumProgram loadStudentWorkProg ModeLoad
        [ MkParam studentsParam (ParamRelation (MkNonEmpty (MkAttribute studentIdCol int8Ty) []))
        , MkParam attemptsParam (ParamRelation (MkNonEmpty (MkAttribute studentIdCol int8Ty)
            [MkAttribute posCol natTy, MkAttribute scoreCol int8Ty]))
        , MkParam tagsParam (ParamRelation (MkNonEmpty (MkAttribute studentIdCol int8Ty)
            [MkAttribute tagIdCol int8Ty])) ]
        (MkNonEmpty (oneBranch ChangeInsert studentRel (TuplesParam studentsParam) [])
          [ oneBranch ChangeInsert attemptRel (TuplesParam attemptsParam) []
          , oneBranch ChangeInsert tagRel (TuplesParam tagsParam) [] ])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadStudentWorkProg] [] [] [] [] [] ]
    [ MkLoginRole seqAppLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

testSequencesAndConcurrencyLocks : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
testSequencesAndConcurrencyLocks pg adv = do
  ci <- checkDesc pg sequenceSchema
  case lower BootstrapSuperuser adv ci noBundleImports of
    Done lp =>
      let ddl = unlines (installationDdl (loweredObjects lp))
          cat = loweredCatalogue lp
          rp = loweredRobust lp
          progPath = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Seq") (userNameLit "loadStudentWork")) in
      do okIf (hasLoadCase "loadStudentWork" (loweredPrograms lp)) "loadStudentWork is not LoadCase"
         okIf (containsSub "23514" ddl && containsSub "studentAttempts" ddl)
           "missing 23514 witness for positioned sequence studentAttempts"
         okIf (containsSub "23503" ddl && containsSub "studentTags" ddl)
           "missing 23503 witness for counted family studentTags"
         case adv of
           AdviceOn =>
             okIf (containsSub "\"Seq\".\"Student__pkey\"" ddl && containsSub "\"Seq\".\"Attempt__pkey\"" ddl)
               "missing Student__pkey / Attempt__pkey index advice in SequencePositions"
           AdviceOff => Right ()
         -- Verify RobustPlan takes keyed StudentUnit locks and ZERO WholeRelation locks!
         case indexWhere (\pf => pf.path == progPath) cat.programs of
           Missing => Left "loadStudentWork missing from catalogue"
           Found ix =>
             let held = holdingsOf (planHoldings rp.plan) ix
                 hasWhole = any (\h => case targetGroup h.target of { WholeRelation _ => True; KeyedGroup _ => False }) held
                 hasUnit = any (\h => case targetGroup h.target of
                             KeyedGroup (Declared q) => q.name.userNameText == "StudentUnit"
                             _ => False) held in
             do okIf (not hasWhole) "loadStudentWork must NOT take a WholeRelation lock (would serialize disjoint StudentUnits)"
                okIf hasUnit "loadStudentWork must take KeyedGroup (Declared StudentUnit) advisory locks"
    other => Left ("lower sequenceSchema failed: " ++ failOf other)

runCase : String -> Either String () -> IO Bool
runCase label (Right ()) = do
  putStrLn ("PASS " ++ label)
  pure True
runCase label (Left err) = do
  putStrLn ("FAIL " ++ label ++ ": " ++ err)
  pure False

main : IO ()
main = do
  pg <- assumePg19
  r1 <- runCase "importReferences AdviceOn" (testImportReferences pg AdviceOn)
  r2 <- runCase "importReferences AdviceOff" (testImportReferences pg AdviceOff)
  r3 <- runCase "overlapKeys AdviceOn" (testOverlapKeys pg AdviceOn)
  r4 <- runCase "overlapKeys AdviceOff" (testOverlapKeys pg AdviceOff)
  r5 <- runCase "multiOverlap refused cleanly" (testMultiOverlapRefused pg)
  r6 <- runCase "memberSequences + StudentUnit keyed locks AdviceOn" (testSequencesAndConcurrencyLocks pg AdviceOn)
  r7 <- runCase "memberSequences + StudentUnit keyed locks AdviceOff" (testSequencesAndConcurrencyLocks pg AdviceOff)
  if all id [r1, r2, r3, r4, r5, r6, r7]
    then pure ()
    else exitFailure
