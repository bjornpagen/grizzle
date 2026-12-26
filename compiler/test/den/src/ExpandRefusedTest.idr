||| Regression tests for Pipeline.expandedOf and Den.Lower.Requests when den flow expansion refuses or encounters
||| request references across every SchemaDesc expression site: the pipeline must answer the exact structured refusals
||| without running checkInstallation on an unexpanded description (which previously crashed with Check.Program /
||| Logical.Typing LookupKind DeclFlow ICEs or leaked bogus GZ0090 refusals).
module ExpandRefusedTest

import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Json
import Grizzle.Desc.Located
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Doc
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

flowJson : String -> String -> String -> String
flowJson stem rootName precondition =
  "{\"edges\":[],\"groups\":[],\"name\":\"" ++ stem ++ "\",\"pauseHandles\":[],\"resources\":[],"
  ++ "\"roots\":[{\"exclusive\":{\"kind\":\"shared\"},\"finish\":{\"commit\":{\"kind\":\"nothing\"},\"error\":{\"kind\":\"never\"},"
  ++ "\"output\":{\"attributes\":[]},\"reads\":[],\"retry\":{\"kind\":\"untilSettled\"},\"uses\":[],\"waits\":{\"kind\":\"untilSettled\"}},"
  ++ "\"input\":{\"attributes\":[{\"element\":{\"kind\":\"value\",\"type\":{\"kind\":\"type\",\"type\":{\"kind\":\"int8\"}}},\"kind\":\"sequence\",\"name\":\"items\"}]},"
  ++ "\"name\":\"" ++ rootName ++ "\",\"precondition\":" ++ precondition ++ ",\"source\":{\"kind\":\"given\"},\"start\":[],\"trigger\":{\"kind\":\"commanded\"},\"window\":{\"kind\":\"always\"}}],"
  ++ "\"tasks\":[],\"writer\":\"app\"}"

schemaJson : String -> String -> String -> String -> String -> String -> String -> String
schemaJson name flows policies queries refinements relations updatePrograms =
  "{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],"
  ++ "\"flows\":[" ++ flows ++ "],\"functions\":[],\"lockGroups\":[],"
  ++ "\"loginRoles\":[{\"connections\":10,\"name\":\"worker\",\"principals\":[\"app\"],\"slaMillis\":1000}],"
  ++ "\"name\":\"" ++ name ++ "\",\"policies\":[" ++ policies ++ "],"
  ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"app\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],"
  ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[" ++ queries ++ "],\"refinements\":[" ++ refinements ++ "],"
  ++ "\"relations\":[" ++ relations ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[" ++ updatePrograms ++ "],\"watches\":[]}"

instJson : String -> String -> String
instJson root schema =
  "{\"history\":{\"kind\":\"fresh\"},\"input\":{\"description\":{\"root\":\"" ++ root ++ "\",\"schemas\":[" ++ schema ++ "]},"
  ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44},"
  ++ "\"installer\":\"bootstrapSuperuser\",\"planAdvice\":\"off\"}"

requestOf : List String -> String
requestOf insts =
  "{\"format\":\"grizzle.engine.request\",\"request\":{\"installations\":[" ++ joinBy "," insts ++ "],\"kind\":\"generate\"},\"version\":2}"

updateProgramTarget : String -> String
updateProgramTarget targetJson =
  "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"startSweeps\",\"outcome\":[],"
  ++ "\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"key\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"kind\":\"relation\"}}],"
  ++ "\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"insert\",\"target\":" ++ targetJson ++ "}],\"lets\":[]}]}"

querySource : String -> String
querySource sourceJson =
  "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":" ++ sourceJson ++ "}],"
  ++ "\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"position\",\"kind\":\"attribute\"}},\"name\":\"position\"}],\"selection\":[]}],\"kind\":\"rules\"},"
  ++ "\"cardinality\":\"many\",\"gates\":[],\"name\":\"itemsOf\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"

derivedSource : String -> String
derivedSource sourceJson =
  "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":" ++ sourceJson ++ "}],"
  ++ "\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"position\",\"kind\":\"attribute\"}},\"name\":\"position\"}],\"selection\":[]}],\"kind\":\"rules\"},"
  ++ "\"gates\":[],\"heading\":[{\"name\":\"position\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"BadDerived\"}"

baseCatalog : String
baseCatalog =
  "{\"definition\":{\"attributes\":[{\"name\":\"name\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],"
  ++ "\"key\":[\"name\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Catalog\"}"

wideRelation : String
wideRelation =
  "{\"definition\":{\"attributes\":[{\"name\":\"body\",\"type\":{\"bytes\":{\"bytes\":4000,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],"
  ++ "\"key\":[\"body\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Note\"}"

policySemijoin : String -> String
policySemijoin sourceJson =
  "{\"principal\":\"app\",\"relation\":\"Catalog\",\"rows\":{\"kind\":\"where\",\"predicate\":{\"bindings\":[],\"kind\":\"semijoin\",\"source\":" ++ sourceJson ++ "}}}"

refinementSemijoin : String -> String
refinementSemijoin sourceJson =
  "{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"check\",\"predicate\":{\"bindings\":[],\"kind\":\"semijoin\",\"source\":" ++ sourceJson ++ "}},\"name\":\"BadRef\"}"

checkRefused : (0 pg : Pg19Assumed) -> String -> List String -> Either String ()
checkRefused pg reqJson wantCodes = case readRequest (bytesFromUtf8 reqJson) of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => case answer pg req of
    AnswerRefused rs =>
      let got = map (\l => refusalCode l.refusal) (neToList rs) in
      if got == wantCodes then Right ()
      else Left ("expected refusals " ++ show wantCodes ++ ", got " ++ show got)
    AnswerIce ice => Left ("unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerGenerated _ => Left ("expected refusals " ++ show wantCodes ++ ", got AnswerGenerated")
    AnswerMigrations _ => Left ("expected refusals " ++ show wantCodes ++ ", got AnswerMigrations")
    AnswerPlans _ => Left ("expected refusals " ++ show wantCodes ++ ", got AnswerPlans")
    AnswerUnreadable u => Left ("unexpected AnswerUnreadable: " ++ u.message)

cases : (0 pg : Pg19Assumed) -> List (String, Either String ())
cases pg =
  let sweepFlow = flowJson "Sweeps" "Sweep" "{\"kind\":\"none\"}"
      cleansFlow = flowJson "Cleans" "Sweep" "{\"kind\":\"none\"}"
      badPrecondFlow = flowJson "Sweeps" "Sweep" "{\"flows\":[\"Missing\"],\"kind\":\"idle\"}"
      reqRootSweep = "{\"kind\":\"request\",\"root\":\"Sweep\"}"
      reqRootNope = "{\"kind\":\"request\",\"root\":\"Nope\"}"
      reqSeqBadField = "{\"field\":\"things\",\"kind\":\"requestSequence\",\"root\":\"Sweep\"}"
      reqSeqNope = "{\"field\":\"items\",\"kind\":\"requestSequence\",\"root\":\"Nope\"}"
  in
  [ ( "updateProgram TargetRequest unknown root answers GZ0811 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow "" "" "" "" (updateProgramTarget reqRootNope))]) ["GZ0811"] )
  , ( "updateProgram TargetRequestSequence unknown field answers GZ0812 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow "" "" "" "" (updateProgramTarget reqSeqBadField))]) ["GZ0812"] )
  , ( "updateProgram TargetRequest alongside RootsMeet flow refusal answers GZ0810 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" (cleansFlow ++ "," ++ sweepFlow) "" "" "" "" (updateProgramTarget reqRootSweep))]) ["GZ0810"] )
  , ( "updateProgram TargetRequest alongside Den.Check BadPrecondition refusal answers GZ0810 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" badPrecondFlow "" "" "" "" (updateProgramTarget reqRootSweep))]) ["GZ0810"] )
  , ( "derived relation SourceRequest unknown root answers GZ0811 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow "" "" "" (derivedSource reqRootNope) "")]) ["GZ0811"] )
  , ( "derived relation SourceRequest alongside RootsMeet flow refusal answers GZ0810 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" (cleansFlow ++ "," ++ sweepFlow) "" "" "" (derivedSource reqRootSweep) "")]) ["GZ0810"] )
  , ( "query SourceRequestSequence unknown root answers GZ0811 alone (no spurious GZ0090)"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow "" (querySource reqSeqNope) "" "" "")]) ["GZ0811"] )
  , ( "query SourceRequestSequence unknown field answers GZ0812 alone (no spurious GZ0090)"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow "" (querySource reqSeqBadField) "" "" "")]) ["GZ0812"] )
  , ( "policy PolicyWhere ExprSemijoin(SourceRequest) unknown root answers GZ0811 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow (policySemijoin reqRootNope) "" "" baseCatalog "")]) ["GZ0811"] )
  , ( "policy PolicyWhere ExprSemijoin(SourceRequest) on valid flow lowers and refuses GZ0090 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow (policySemijoin reqRootSweep) "" "" baseCatalog "")]) ["GZ0090"] )
  , ( "refinement CheckPredicate ExprSemijoin(SourceRequest) with no flows answers GZ0811 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" "" "" "" (refinementSemijoin reqRootSweep) "" "")]) ["GZ0811"] )
  , ( "refinement CheckPredicate ExprSemijoin(SourceRequest) on valid flow lowers and refuses GZ0212 without ICE"
    , checkRefused pg (requestOf [instJson "Jobs" (schemaJson "Jobs" sweepFlow "" "" (refinementSemijoin reqRootSweep) "" "")]) ["GZ0212"] )
  , ( "multi-installation bundle answers refused Den expansion beside another installation's schema refusal"
    , checkRefused pg
        (requestOf
          [ instJson "Jobs" (schemaJson "Jobs" (cleansFlow ++ "," ++ sweepFlow) "" "" "" "" (updateProgramTarget reqRootSweep))
          , instJson "Wide" (schemaJson "Wide" "" "" "" "" wideRelation "") ])
        ["GZ0810", "GZ0301"] )
  ]

covering
main : IO ()
main = do
  pg <- assumePg19
  bad <- traverse (\(label, res) => case res of
    Right () => pure Z
    Left err => do putStrLn ("FAIL (" ++ label ++ "): " ++ err); pure (S Z)) (cases pg)
  let failed = sum bad
  if failed == 0
    then putStrLn ("grizzle-den-expand-refused: all " ++ show (length (cases pg)) ++ " cases hold")
    else die ("grizzle-den-expand-refused: " ++ show failed ++ " failed")
