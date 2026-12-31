||| End-to-end compiler lowering, DDL, binary COPY, Scalar.Send framing, OpenAPI, HTTP endpoint, and browser-safe client
||| checks for `int4range`, `int8range`, `daterange`, `tstzrange`, and refined ranges (`RangeRefined`).
module RangesLowerTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Advice
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Lower.Endpoints
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Dts
import Grizzle.Emit.Http
import Grizzle.Emit.Mcp
import Grizzle.Emit.OpenApi
import Grizzle.Emit.Client

%default total

failOf : Outcome a -> String
failOf (Done _) = "Done"
failOf (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failOf (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

requireAll : String -> String -> List String -> Either String ()
requireAll label hay needles =
  case filter (\n => not (isInfixOf n hay)) needles of
    [] => Right ()
    missing => Left (label ++ ": missing " ++ joinBy ", " missing)

forbidAll : String -> String -> List String -> Either String ()
forbidAll label hay needles =
  case filter (\n => isInfixOf n hay) needles of
    [] => Right ()
    found => Left (label ++ ": unexpected " ++ joinBy ", " found)

checkJsonSchemas : Either String ()
checkJsonSchemas =
  let s4 = printJson (jsonSchema (Scalar WInt4Range))
      s8 = printJson (jsonSchema (Scalar WInt8Range))
      sts = printJson (jsonSchema (Scalar WTstzRange)) in
  do requireAll "WInt4Range jsonSchema" s4 ["\"minimum\":-2147483648", "\"maximum\":2147483647", "\"start\"", "\"end\"", "\"additionalProperties\":false"]
     requireAll "WInt8Range jsonSchema" s8 ["\"minimum\":-9223372036854775808", "\"maximum\":9223372036854775807", "\"start\"", "\"end\"", "\"additionalProperties\":false"]
     requireAll "WTstzRange jsonSchema" sts ["\"YYYY-MM-DD HH:MM:SS.ffffff, UTC\"", "\"start\"", "\"end\"", "\"additionalProperties\":false"]

checkCopyScalars : Either String ()
checkCopyScalars =
  let checkOne : WireScalar -> String -> Either String ()
      checkOne ws want = case copyScalar (ScalarOf ws) (EName (tsIdent "v")) (Static [propKey "r"]) of
        Done e =>
          let printed = printExpr Ts e in
          if isInfixOf want printed then Right () else Left ("copyScalar: got " ++ printed ++ ", want " ++ want)
        other => Left ("copyScalar failed: " ++ failOf other) in
  do checkOne WInt4Range "c.int4Range(v"
     checkOne WInt8Range "c.int8Range(v"
     checkOne WDateRange "c.dateRange(v"
     checkOne WTstzRange "c.timestampRange(v"

checkClientDomainCollisions : Either String ()
checkClientDomainCollisions =
  let one : UserName -> String -> Either String ()
      one u want =
        let got = tsNameText (clientDomainName (MkDomainRef (MkQualName (MkSchemaName "Ranges") u) NoPattern NoBounds)) in
        if got == want then Right () else Left ("clientDomainName " ++ u.userNameText ++ ": got " ++ got ++ ", want " ++ want) in
  do one (userNameLit "Int4Range") "Int4Range$Domain"
     one (userNameLit "Int8Range") "Int8Range$Domain"
     one (userNameLit "DateRange") "DateRange$Domain"
     one (userNameLit "TimestampRange") "TimestampRange$Domain"

checkUrlBindingRefused : (0 pg : Pg19Assumed) -> String -> String -> String -> Either String ()
checkUrlBindingRefused pg label endpointJson pathJson =
  let raw =
        "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],"
        ++ "\"endpoints\":[{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api\",\"principal\":\"reader\",\"routes\":["
        ++ "{\"cache\":{\"kind\":\"noCache\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":" ++ pathJson ++ ",\"program\":\"bySpan\",\"query\":[],\"status\":\"200\"}]}],"
        ++ "\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],"
        ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":5000}],"
        ++ "\"name\":\"Shop\","
        ++ "\"policies\":[{\"principal\":\"reader\",\"relation\":\"Slot\",\"rows\":{\"kind\":\"all\"}}],"
        ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"bySpan\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],"
        ++ "\"psqlLogins\":[],\"publications\":[],"
        ++ "\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Slot\"}}],\"projection\":["
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}"
        ++ "],\"selection\":[{\"args\":[{\"atom\":0,\"attribute\":\"span\",\"kind\":\"attribute\"},{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"64\",\"type\":{\"kind\":\"int4\"}}},{\"kind\":\"param\",\"name\":\"span\"}],\"fn\":\"allen\",\"kind\":\"compute\"}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"bySpan\",\"params\":["
        ++ "{\"name\":\"span\",\"type\":{\"kind\":\"scalar\",\"type\":{\"endpoint\":" ++ endpointJson ++ ",\"kind\":\"range\"}}}"
        ++ "],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Slot\"]}],"
        ++ "\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":["
        ++ "{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},"
        ++ "{\"name\":\"span\",\"type\":{\"endpoint\":" ++ endpointJson ++ ",\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}}"
        ++ "],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Slot\"}],"
        ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},"
        ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}" in
  case decodeInputBytes (bytesFromUtf8 raw) of
    NotDecoded u => Left (label ++ ": decode failed: " ++ u.message)
    Decoded inp => case (checkInstallation pg) Fresh authorsOnly inp of
      Refused rs => Left (label ++ ": unexpected check refusal: " ++ failOf (the (Outcome ()) (Refused rs)))
      Internal e => Left (label ++ ": check ICE: " ++ renderDoc (iceDoc e))
      Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
        Refused rs =>
          if any (\r => codeText (refusalCodeNumber r.kind) == "GZ0090") (neToList rs)
            then Right ()
            else Left (label ++ ": expected GZ0090, got " ++ failOf (the (Outcome ()) (Refused rs)))
        Internal e => Left (label ++ ": lower ICE: " ++ renderDoc (iceDoc e))
        Done _ => Left (label ++ ": expected GZ0090 refusal for URL-bound range")

checkRangesFixture : (0 pg : Pg19Assumed) -> String -> Either String ()
checkRangesFixture pg raw = case decodeInputBytes (bytesFromUtf8 (trim raw)) of
  NotDecoded u => Left ("decode ranges.desc: " ++ u.message)
  Decoded inp => case (checkInstallation pg) Fresh authorsOnly inp of
    Refused rs => Left ("checkInstallation refused: " ++ failOf (the (Outcome ()) (Refused rs)))
    Internal e => Left ("checkInstallation ICE: " ++ renderDoc (iceDoc e))
    Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
      Refused rs => Left ("lower refused: " ++ failOf (the (Outcome ()) (Refused rs)))
      Internal e => Left ("lower ICE: " ++ renderDoc (iceDoc e))
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp))
            eps = loweredEndpoints lp
            moduleO = andThen (moduleTypes (loweredPrograms lp) (loweredLogins lp)) (\types =>
                      andThen (moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp)) (\values =>
                      andThen (mapOutcome concat (gatherAll (\e => endpointsOf (\_ => False) e.spec e.http e.mcp) eps)) (\endpoints =>
                        mergeDecls [types, values, endpoints]))) in
        case moduleO of
          Done decls =>
            let dts = printTs Dts (MkTsModule decls)
                js = printTs Js (MkTsModule decls) in
            case gatherAll (\e => both (openApiDocument e.spec e.spec.login.contractId e.http) (clientModule e.spec e.http)) eps of
              Done docs =>
                let oa = joinBy "\n" (concatMap (\(o, _) => map printJson o) docs)
                    cli = joinBy "\n" (concatMap (\(_, c) => map (.source) c) docs) in
                do requireAll "DDL" ddl
                     [ "pg_catalog.lower_inc(\"during\") AND NOT pg_catalog.upper_inc(\"during\")"
                     , "pg_catalog.isfinite(pg_catalog.lower(\"during\")) AND pg_catalog.isfinite(pg_catalog.upper(\"during\"))"
                     , "UNIQUE (\"subject\", \"during\" WITHOUT OVERLAPS)"
                     , "FOREIGN KEY (\"subject\", PERIOD \"window\") REFERENCES \"Ranges\".\"Presence\" (\"subject\", PERIOD \"during\")"
                     , "EXCLUDE USING gist (\"int4Span\" WITH &&)"
                     , "CONSTRAINT \"band__predicate__check\" CHECK (\"band\" <@ E'[0,)'::int4range AND \"band\" <@ E'(,12]'::int4range)"
                     , "CONSTRAINT \"span__predicate__check\" CHECK (\"span\" <@ E'[0,)'::int8range)"
                     , "pg_catalog.boolsend(pg_catalog.lower_inc(\"during\")) || pg_catalog.boolsend(pg_catalog.upper_inc(\"during\")) || pg_catalog.timestamptz_send(pg_catalog.lower(\"during\")) || pg_catalog.timestamptz_send(pg_catalog.upper(\"during\"))"
                     , "pg_catalog.boolsend(pg_catalog.lower_inc(\"band\")) || pg_catalog.boolsend(pg_catalog.upper_inc(\"band\")) || pg_catalog.int4send(pg_catalog.lower(\"band\")) || pg_catalog.int4send(pg_catalog.upper(\"band\"))"
                     , "ARRAY[E''Ranges'', E''Ranges'', E'''']::text[]"
                     , "ARRAY[E''GradeRank'', E''Moment'', E'''']::text[]"
                     ]
                   forbidAll "DDL forbids STABLE range_send" ddl ["range_send("]
                   requireAll "JS" js
                     [ "c.int4Range("
                     , "c.int8Range("
                     , "c.dateRange("
                     , "c.timestampRange("
                     , "R.wire.int4Range("
                     , "R.wire.int8Range("
                     , "R.wire.dateRange("
                     , "R.wire.timestampRange("
                     , "R.json.of.timestampRange("
                     , "$1::\\\"Ranges\\\".\\\"GradeRank\\\"::int4"
                     , "$1::\\\"Ranges\\\".\\\"Moment\\\"::int8"
                     , "band__predicate__check"
                     , "span__predicate__check"
                     ]
                   requireAll "DTS" dts
                     [ "export type GradeRank = number;"
                     , "export type Moment = bigint;"
                     , "readonly band: { readonly start: number; readonly end: number };"
                     , "readonly span: { readonly start: bigint; readonly end: bigint };"
                     , "readonly tsSpan: { readonly start: bigint; readonly end: bigint };"
                     ]
                   requireAll "OpenAPI" oa
                     [ "\"YYYY-MM-DD HH:MM:SS.ffffff, UTC\""
                     , "\"minimum\":-2147483648"
                     , "\"minimum\":-9223372036854775808"
                     ]
                   requireAll "Client" cli
                     [ "export interface Int4Range {"
                     , "export interface Int8Range {"
                     , "export interface DateRange {"
                     , "export interface TimestampRange {"
                     , "wire.encInt4Range("
                     , "wire.encInt8Range("
                     , "wire.encDateRange("
                     , "wire.encTimestampRange("
                     , "wire.decTimestampRange("
                     ]
                   forbidAll "Client browser-safe" cli ["import ", "node:", "@bjornpagen/grizzle-run", "from \"effect\""]
              other => Left ("endpoint docs failed: " ++ failOf other)
          other => Left ("emit failed: " ++ failOf other)

checkG1BoundedWidthAndPredLower : (0 pg : Pg19Assumed) -> Either String ()
checkG1BoundedWidthAndPredLower pg =
  let raw =
        "{\"description\":{\"root\":\"G1Lower\",\"schemas\":[{\"bases\":[],\"claims\":[{\"attributes\":[{\"name\":\"sub\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"name\":\"Sess\",\"shape\":{\"kind\":\"product\"},\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}}],"
        ++ "\"constraints\":["
        ++ "{\"disclosure\":\"hidden\",\"name\":\"headHasNext\",\"rule\":{\"from\":{\"relation\":\"Head\",\"terms\":[{\"attribute\":\"doc\",\"kind\":\"attribute\"},{\"attribute\":\"at\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Version\",\"terms\":[{\"attribute\":\"doc\",\"kind\":\"attribute\"},{\"attribute\":\"number\",\"kind\":\"pred\"}],\"where\":[]}}},"
        ++ "{\"disclosure\":\"hidden\",\"name\":\"versionsGapless\",\"rule\":{\"from\":{\"relation\":\"Version\",\"terms\":[{\"attribute\":\"doc\",\"kind\":\"attribute\"},{\"attribute\":\"number\",\"kind\":\"pred\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Version\",\"terms\":[{\"attribute\":\"doc\",\"kind\":\"attribute\"},{\"attribute\":\"number\",\"kind\":\"attribute\"}],\"where\":[]}}}"
        ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],"
        ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"editor\"],\"slaMillis\":5000}],"
        ++ "\"name\":\"G1Lower\","
        ++ "\"policies\":["
        ++ "{\"principal\":\"editor\",\"relation\":\"Head\",\"rows\":{\"kind\":\"all\"}},"
        ++ "{\"principal\":\"editor\",\"relation\":\"Version\",\"rows\":{\"kind\":\"all\"}},"
        ++ "{\"principal\":\"editor\",\"relation\":\"Window\",\"rows\":{\"kind\":\"where\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"owner\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"sub\",\"claims\":\"Sess\",\"kind\":\"claim\"}}}}"
        ++ "],"
        ++ "\"principals\":[{\"claims\":[\"Sess\"],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[\"myWindows\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addHeads\",\"addVersions\"]}],"
        ++ "\"psqlLogins\":[],\"publications\":[],"
        ++ "\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"owner\",\"value\":{\"attribute\":\"sub\",\"claims\":\"Sess\",\"kind\":\"claim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Window\"}}],\"projection\":["
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"args\":[{\"atom\":0,\"attribute\":\"during\",\"kind\":\"attribute\"}],\"fn\":\"width\",\"kind\":\"compute\"},{\"kind\":\"literal\",\"value\":{\"integer\":\"60\",\"kind\":\"integer\"}}],\"fn\":\"div\",\"kind\":\"compute\"}},\"name\":\"hours\"},"
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"during\",\"kind\":\"attribute\"}],\"fn\":\"width\",\"kind\":\"compute\"}},\"name\":\"mins\"},"
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}"
        ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"myWindows\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],"
        ++ "\"refinements\":["
        ++ "{\"base\":{\"kind\":\"int4\"},\"check\":{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1440\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}},\"name\":\"MinuteOfDay\"},"
        ++ "{\"base\":{\"kind\":\"int4\"},\"check\":{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":{\"kind\":\"literal\",\"value\":{\"integer\":\"2147483647\",\"kind\":\"integer\"}},\"kind\":\"between\",\"low\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}},\"name\":\"Int32NonNeg\"}"
        ++ "],\"relations\":["
        ++ "{\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"refinement\",\"name\":\"Int32NonNeg\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"doc\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"doc\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Head\"},"
        ++ "{\"definition\":{\"attributes\":[{\"name\":\"doc\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"number\",\"type\":{\"kind\":\"refinement\",\"name\":\"Int32NonNeg\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"doc\",\"number\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Version\"},"
        ++ "{\"definition\":{\"attributes\":[{\"name\":\"during\",\"type\":{\"endpoint\":{\"kind\":\"refinement\",\"name\":\"MinuteOfDay\"},\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"minutes\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"during\",\"kind\":\"field\"}],\"fn\":\"width\",\"kind\":\"compute\"},\"kind\":\"computed\"}},{\"name\":\"owner\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"owner\",\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Window\"}"
        ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":["
        ++ "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addHeads\",\"outcome\":[],\"params\":[{\"name\":\"heads\",\"type\":{\"heading\":[{\"name\":\"at\",\"type\":{\"kind\":\"refinement\",\"name\":\"Int32NonNeg\"}},{\"name\":\"doc\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"heads\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Head\"}}],\"lets\":[]}]},"
        ++ "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addVersions\",\"outcome\":[],\"params\":[{\"name\":\"versions\",\"type\":{\"heading\":[{\"name\":\"doc\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"number\",\"type\":{\"kind\":\"refinement\",\"name\":\"Int32NonNeg\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"versions\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Version\"}}],\"lets\":[]}]}"
        ++ "],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}" in
  case decodeInputBytes (bytesFromUtf8 raw) of
    NotDecoded u => Left ("decode G1Lower: " ++ u.message)
    Decoded inp => case (checkInstallation pg) Fresh authorsOnly inp of
      Refused rs => Left ("checkInstallation refused: " ++ failOf (the (Outcome ()) (Refused rs)))
      Internal e => Left ("checkInstallation ICE: " ++ renderDoc (iceDoc e))
      Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
        Refused rs => Left ("lower refused: " ++ failOf (the (Outcome ()) (Refused rs)))
        Internal e => Left ("lower ICE: " ++ renderDoc (iceDoc e))
        Done lp =>
          let ddl = unlines (installationDdl (loweredObjects lp)) in
          requireAll "G1Lower DDL" ddl
            [ "GENERATED ALWAYS AS (pg_catalog.upper(\"during\") - pg_catalog.lower(\"during\")) STORED"
            , "INDEX_ONLY_SCAN(g__1@__v \"G1Lower\".\"Version__pkey\")"
            , "::int4 > 0::int4"
            , "::int4 - 1::int4"
            , "::int4 + 1::int4"
            ]

report : List (String, Either String ()) -> IO Bool
report [] = pure True
report ((label, Right ()) :: rest) = do
  putStrLn ("ok   " ++ label)
  report rest
report ((label, Left err) :: rest) = do
  putStrLn ("FAIL " ++ label ++ ": " ++ err)
  _ <- report rest
  pure False

covering
main : IO ()
main = do
  pg <- assumePg19
  Right raw <- readFile "fixtures/ranges.desc"
    | Left e => do putStrLn ("FAIL could not read fixtures/ranges.desc: " ++ show e); exitFailure
  let pathParam = "[{\"kind\":\"literal\",\"text\":\"slots\"},{\"kind\":\"param\",\"name\":\"span\"}]"
      results : List (String, Either String ())
      results =
        [ ("JSON Schema for WInt4Range, WInt8Range, WTstzRange", checkJsonSchemas)
        , ("copyScalar for WInt4Range, WInt8Range, WDateRange, WTstzRange", checkCopyScalars)
        , ("Client domain collision rename for range interfaces", checkClientDomainCollisions)
        , ("GET path int4range refused GZ0090", checkUrlBindingRefused pg "GET path int4range" "{\"kind\":\"int4\"}" pathParam)
        , ("GET path int8range refused GZ0090", checkUrlBindingRefused pg "GET path int8range" "{\"kind\":\"int8\"}" pathParam)
        , ("GET path tstzrange refused GZ0090", checkUrlBindingRefused pg "GET path tstzrange" "{\"kind\":\"timestamp\"}" pathParam)
        , ("Full ranges.desc fixture lowers DDL, COPY, framedSha256, PointIn, OpenAPI, and Client", checkRangesFixture pg raw)
        , ("G1: bounded range width + div in claim-bound query and g.pred on checked Int32NonNeg lower end-to-end", checkG1BoundedWidthAndPredLower pg)
        ]
  ok <- report results
  if ok
    then putStrLn ("grizzle-lower-ranges: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
