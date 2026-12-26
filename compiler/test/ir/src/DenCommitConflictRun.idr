||| Regression test for den commit-through expected conflicts (B-ICE2-STANDARDS & companion LATENT-7):
||| a den task committing through an app update program that declares expected conflicts
||| (`g.expected(loadedOnce, "loadedTwice")`) maps each expected conflict arm to `done` or `failed`,
||| passes Check.Program without a `LookupMember MArm` ICE, keeps pure-den programs (`ClaimAttempt`,
||| `Done<Kind><Arm>`) in `ByDen` while allowing author-named conflict arms on commit-through programs,
||| records fallback targets in `FlowManifest` for both `ModeCall` and `ModeLoad`, and refuses missing,
||| unknown, duplicate, or typed-fail conflicts cleanly.
module DenCommitConflictRun

import Data.List
import Data.String
import System
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Logical.Arm
import Grizzle.Check.Installation
import Den.Flow
import Den.Lower.Programs
import Den.Lower.Manifest

%default total

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s = MkName s ok

text64 : TypeDesc
text64 = TypeText [] (BytesAtMost (MkSafeInt 64 Refl))

textAny : TypeDesc
textAny = TypeText [] BytesUnbounded

containsSub : String -> String -> Bool
containsSub needle haystack = go (unpack needle) (unpack haystack)
  where
    go : List Char -> List Char -> Bool
    go n [] = isNil n
    go n hs@(_ :: rest) = if isPrefixOf n hs then True else go n rest

||| Minimal `standards_load_flow`-shaped schema with configurable commit mode, expected conflicts on the app
||| update program, flow conflict mappings, and task error payload.
schemaDesc : ProgramMode -> List ExpectedDesc -> List ConflictDesc -> ErrorPayloadDesc -> Either String SemanticDesc
schemaDesc mode appExpected flowConflicts errPayload =
  let relLoaded = MkRelation (nm "ReleaseLoaded")
        (DefinitionBase (MkNonEmpty (nm "graph") [nm "at"]) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "graph") text64 WritingCaller)
            [ MkBaseAttribute (nm "at") (TypeScalar ScalarTimestamp) WritingTransactionTime
            , MkBaseAttribute (nm "release") text64 WritingCaller ]))
      loadedOnce = MkConstraint (nm "ReleaseLoaded_graph_release_key") Hidden
        (RuleKey (MkSide (nm "ReleaseLoaded")
          (MkNonEmpty (TermAttribute (nm "graph")) [TermAttribute (nm "release")]) []))
      rowsParam = MkParam (nm "releaseLoadedRows")
        (ParamRelation (MkNonEmpty (MkAttribute (nm "graph") text64) [MkAttribute (nm "release") text64]))
      releaseRowsOf = oneStratumProgram (nm "releaseRowsOf") mode [rowsParam]
        (MkNonEmpty (MkChange ChangeInsert (TargetRelation (nm "ReleaseLoaded"))
          (MkNonEmpty (MkBranchDesc (TuplesParam (nm "releaseLoadedRows")) []) [])) [])
        [] appExpected []
      loadTask = MkTask (nm "Load")
        (MkPayload [PayloadFlat (nm "release") (FlowTypeOf text64)])
        (MkPayload
          [ PayloadTagged (nm "loaded")
              (MkNonEmpty
                (MkTaggedArm (nm "Loaded") [MkFlowAttribute (nm "count") (FlowTypeOf (TypeScalar ScalarInt8))])
                [MkTaggedArm (nm "Refused") [MkFlowAttribute (nm "refusal") (FlowTypeOf textAny)]]) ])
        errPayload [] [] [] [] AgainUntilSettled AgainUntilSettled DueSpawned
        (CommitThrough (nm "releaseRowsOf") [] flowConflicts)
      releaseRoot = MkRoot (nm "Release") TriggerCommanded RootGiven
        (MkPayload [PayloadFlat (nm "release") (FlowTypeOf text64)])
        [SpawnOne (nm "Load") [MkArgument (nm "release") (ExprInput (nm "release"))]]
        (MkFinish [] (MkPayload []) ErrorNever [] AgainUntilSettled AgainUntilSettled CommitNothing)
        Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "LoadStandards") (nm "standardsLoader") [loadTask] [] [releaseRoot] [] [] []
      loader = MkPrincipal (nm "standardsLoader") [] [] [nm "releaseRowsOf"] [] [] [] [] []
      login = MkLoginRole (nm "standards") (MkNonEmpty (nm "standardsLoader") []) (MkPositiveInt 1 Refl) (MkPositiveInt 5000 Refl)
      policy = MkPolicy (nm "standardsLoader") (nm "ReleaseLoaded") PolicyAll
      layer = MkSchema (nm "Standards") noNames [] [] [] [relLoaded] [loadedOnce] [] [] [] [policy] [] []
                [releaseRowsOf] [loader] [login] [] [] [] [flow] [] in
  case stackLayers (MkNonEmpty layer []) of
    Right d => Right d
    Left _ => Left "layers did not stack"

shownRefusals : NonEmpty Refusal -> String
shownRefusals rs = joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))

||| Expand, check `denNodesOfOrigin` writer assignments, run full `checkInstallation` (including Check.Program),
||| and verify the flow manifest lines record the expected fallback programs.
expectChecked : (0 pg : Pg19Assumed) -> ProgramMode -> List ExpectedDesc -> List ConflictDesc -> ErrorPayloadDesc
             -> Bool -> List String -> Either String ()
expectChecked pg mode appExpected flowConflicts errPayload hasDoneFallback expectedManifestSnippets = do
  d <- schemaDesc mode appExpected flowConflicts errPayload
  case expandFlows d of
    Internal m => Left ("expandFlows ICE: " ++ renderDoc (iceDoc m))
    Refused rs => Left ("expandFlows refused: " ++ shownRefusals rs)
    Done e =>
      let dens = denNodesOfOrigin e.origin
          claimPath : JsonPath
          claimPath = [AtKey "schemas", AtIndex 0, AtKey "updatePrograms", AtIndex 1]
          commitPath : JsonPath
          commitPath = [AtKey "schemas", AtIndex 0, AtKey "updatePrograms", AtIndex 8]
          doneOnlyPath : JsonPath
          doneOnlyPath = [AtKey "schemas", AtIndex 0, AtKey "updatePrograms", AtIndex 9]
          doneOnlyOk = if hasDoneFallback
                         then case writerAt dens doneOnlyPath of { ByDen => True; ByAuthor => False }
                         else True in
      case (writerAt dens claimPath, writerAt dens commitPath, doneOnlyOk) of
        (ByDen, ByAuthor, True) =>
          case checkInstallation pg Fresh dens (unspanned e.description (MkEmitMap [])) of
            Internal m => Left ("checkInstallation ICE: " ++ renderDoc (iceDoc m))
            Refused rs => Left ("checkInstallation refused: " ++ shownRefusals rs)
            Done _ =>
              let text = unlines (map renderDoc (concatMap manifestLines e.den))
                  missing = filter (\s => not (containsSub s text)) expectedManifestSnippets in
              case missing of
                [] => Right ()
                ms => Left ("missing manifest snippets: " ++ joinBy ", " ms ++ " in:\n" ++ text)
        (wClaim, wCommit, dOk) =>
          Left ("unexpected writerAt: claim=" ++ (case wClaim of { ByDen => "ByDen"; ByAuthor => "ByAuthor" })
                ++ ", commit=" ++ (case wCommit of { ByDen => "ByDen"; ByAuthor => "ByAuthor" })
                ++ ", doneOnlyByDen=" ++ show dOk)

||| Expect `expandFlows` to refuse cleanly with the given refusal code (never an ICE).
expectExpandRefused : ProgramMode -> List ExpectedDesc -> List ConflictDesc -> ErrorPayloadDesc -> String -> Either String ()
expectExpandRefused mode appExpected flowConflicts errPayload wantCode = do
  d <- schemaDesc mode appExpected flowConflicts errPayload
  case expandFlows d of
    Internal m => Left ("expandFlows ICE: " ++ renderDoc (iceDoc m))
    Done _ => Left "expected expandFlows refusal, got Done"
    Refused rs =>
      if any (\r => refusalCode r == wantCode) (neToList rs)
        then Right ()
        else Left ("expected " ++ wantCode ++ ", got: " ++ shownRefusals rs)

checkCase : String -> Either String () -> IO Bool
checkCase label (Right ()) = do
  putStrLn ("PASS: " ++ label)
  pure True
checkCase label (Left err) = do
  putStrLn ("FAIL: " ++ label ++ ": " ++ err)
  pure False

loadedTwiceExpected : List ExpectedDesc
loadedTwiceExpected = [MkExpected (nm "ReleaseLoaded_graph_release_key") (nm "loadedTwice") ExpectedOk]

typedErr : ErrorPayloadDesc
typedErr = ErrorPayload (MkPayload [PayloadFlat (nm "why") (FlowTypeOf textAny)])

covering
main : IO ()
main = do
  pg <- assumePg19
  r1 <- checkCase "ModeCall commit-through with expected conflict mapped to conflictDone checks cleanly + emits Done fallback"
          (expectChecked pg ModeCall loadedTwiceExpected [MkConflict (nm "loadedTwice") ConflictDone] ErrorNever True
            [ "LoadStandardsCommitLoadLoaded conflict loadedTwice->LoadStandardsDoneLoadLoaded"
            , "LoadStandardsCommitLoadRefused conflict loadedTwice->LoadStandardsDoneLoadRefused" ])
  r2 <- checkCase "ModeLoad commit-through with expected conflict mapped to conflictDone checks cleanly + emits Done fallback"
          (expectChecked pg ModeLoad loadedTwiceExpected [MkConflict (nm "loadedTwice") ConflictDone] ErrorNever True
            [ "LoadStandardsCommitLoadLoaded conflict loadedTwice->LoadStandardsDoneLoadLoaded"
            , "LoadStandardsCommitLoadRefused conflict loadedTwice->LoadStandardsDoneLoadRefused" ])
  r3 <- checkCase "ModeCall commit-through with expected conflict mapped to conflictFailed on NeverFails checks cleanly + targets FailAttempt"
          (expectChecked pg ModeCall loadedTwiceExpected [MkConflict (nm "loadedTwice") ConflictFailed] ErrorNever False
            [ "LoadStandardsCommitLoadLoaded conflict loadedTwice->LoadStandardsFailAttempt"
            , "LoadStandardsCommitLoadRefused conflict loadedTwice->LoadStandardsFailAttempt" ])
  r4 <- checkCase "missing conflict mapping is refused GZ0810 (never ICE)"
          (expectExpandRefused ModeCall loadedTwiceExpected [] ErrorNever "GZ0810")
  r5 <- checkCase "unknown conflict arm is refused GZ0810 (never ICE)"
          (expectExpandRefused ModeCall [] [MkConflict (nm "bogus") ConflictDone] ErrorNever "GZ0810")
  r6 <- checkCase "duplicate conflict arm is refused GZ0810 (never ICE)"
          (expectExpandRefused ModeCall loadedTwiceExpected
            [MkConflict (nm "loadedTwice") ConflictDone, MkConflict (nm "loadedTwice") ConflictFailed] ErrorNever "GZ0810")
  r7 <- checkCase "conflictFailed on typed-failure kind is refused GZ0090 (never ICE)"
          (expectExpandRefused ModeCall loadedTwiceExpected [MkConflict (nm "loadedTwice") ConflictFailed] typedErr "GZ0090")
  if all id [r1, r2, r3, r4, r5, r6, r7]
    then putStrLn "ALL 7 DEN COMMIT CONFLICT CHECKS PASSED"
    else exitWith (ExitFailure 1)
