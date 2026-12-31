||| Compiler lowering and codegen tests for L08:
|||   (a) Binary COPY & SendTy wire framing for inet and cidr (root, refined, sum arm, and framedSha256);
|||   (b) Sum-typed lock group keys in g.load (including nested sum arms and cidr arms, domain-free lock framing
|||       matching g.call's group tag);
|||   (c) Recursive nested sum staging (2-level and 3-level nested sums, flat 1-D staging arrays, c.armIn / c.armField
|||       COPY codegen, disjoint unnest aliases, inner-before-outer prepass ordering, and fail-closed mismatch control).
module LoadCodecsTest

import Data.List
import Data.List1
import Data.Vect
import Data.Fin
import Data.String
import System
import System.File
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Json
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Schema.Names
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.LoginData

%default total

okIf : Bool -> String -> Either String ()
okIf True _ = Right ()
okIf False msg = Left msg

failOf : Outcome a -> String
failOf (Done _) = "Done"
failOf (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failOf (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

colIdent : IdentName -> SqlIdent
colIdent u = spell (UserColumn u)

-- (a) Scalar.Send admits TyInet and TyCidr with pg_catalog.inet_send / pg_catalog.cidr_send.
checkSendInetCidr : Either String ()
checkSendInetCidr =
  let rootN = identLit (userNameLit "net")
      r : Roster
      r = MkRoster (MkCounts 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [] [] [] [] []
      sp : RosterSpell r
      sp = MkRosterSpell (\_ => MkQualName (MkSchemaName "net") (userNameLit "X")) (\_ => Unordered) (\_ => Unordered)
      ns : SqlNames
      ns = MkSqlNames rootN (\_ => spellIn (UserSchema rootN) (UserRelation rootN)) (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement
      ipExpr : SqlExpr 0 NotNull
      ipExpr = ECol (spell (Alias 0)) (colIdent (identLit (userNameLit "ip")))
      netExpr : SqlExpr 0 NotNull
      netExpr = ECol (spell (Alias 0)) (colIdent (identLit (userNameLit "subnet"))) in
  case (sendTyOf {r} noSums TyInet, sendTyOf {r} noSums TyCidr) of
    (Found SendInet, Found SendCidr) =>
      let inetSql = printExpr (frameSql sp ns SendInet ipExpr)
          cidrSql = printExpr (frameSql sp ns SendCidr netExpr) in
      if not (isInfixOf "pg_catalog.inet_send(" inetSql)
        then Left ("expected pg_catalog.inet_send in frameSql, got: " ++ inetSql)
      else if not (isInfixOf "pg_catalog.cidr_send(" cidrSql)
        then Left ("expected pg_catalog.cidr_send in frameSql, got: " ++ cidrSql)
      else Right ()
    _ => Left "expected sendTyOf to admit TyInet (SendInet) and TyCidr (SendCidr)"

-- (a) + (b) + (c) End-to-end lowering of fixtures/load-codecs.desc:
--   - Endpoint: inet, cidr, refined CorpIp, computed framedSha256(ip, subnet)
--   - PolicyRule: mutable inside PolicyRuleUnit { target: RuleTarget } with sum-typed lock group key
--   - Submission: 2-level nested sum GradingOutcome -> RubricRef
checkLoadCodecsFixture : (0 pg : Pg19Assumed) -> String -> Either String ()
checkLoadCodecsFixture pg text = case decodeInputBytes (bytesFromUtf8 (trim text)) of
  NotDecoded u => Left ("decode error: " ++ printJsonPath u.path ++ " " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done decls =>
            let js = printTs Js (MkTsModule decls) in
            if not (isInfixOf "pg_catalog.inet_send(" ddl && isInfixOf "pg_catalog.cidr_send(" ddl)
              then Left "expected pg_catalog.inet_send and pg_catalog.cidr_send in DDL"
            else if not (isInfixOf "c.inet(e.ip, q.concat([\"ip\"]))" js && isInfixOf "c.cidr(e.subnet, q.concat([\"subnet\"]))" js)
              then Left "expected c.inet and c.cidr COPY writers in emitted JS"
            else if not (isInfixOf "c.inet(e.corpIp, q.concat([\"corpIp\"]))" js)
              then Left "expected refined CorpIp to emit c.inet in COPY writer"
            else if not (isInfixOf "PERFORM pg_advisory_xact_lock(__lock.__id)" ddl)
              then Left "expected advisory lock statement for PolicyRuleUnit in DDL"
            else if not (isInfixOf "pg_catalog.substr(pg_catalog.sha256(" ddl)
              then Left "expected keyed sum-typed PolicyRuleUnit lock hash (substr(sha256(...))) in DDL"
            else if not (isInfixOf "pg_catalog.int2send(g__0.c__0)" ddl)
              then Left "expected domain-free staged sum tag framing (int2send(g__0.c__0)) in loadPolicyRules lock statement"
            else if not (isInfixOf "c.armIn(e.outcome, \"graded\", 25, (a, c) => c.armField(a.rubric, \"standard\", 25, (a, c) => c.text(a.rubricId, 32, q.concat([\"outcome\", \"rubric\", \"rubricId\"]))))" js)
              then Left ("expected c.armIn + c.armField for 2-level nested sum GradingOutcome.rubric in JS")
            else if not (isInfixOf "c.armIn(e.outcome, \"graded\", 869, (a, c) => c.armField(a.rubric, \"custom\", 869, (a, c) => c.inet(a.origin, q.concat([\"outcome\", \"rubric\", \"origin\"]))))" js)
              then Left ("expected c.armIn + c.armField with inet OID 869 for nested RubricRef.custom.origin in JS")
            else if not (isInfixOf "c.armField(e.outcome, \"graded\", 21, (a, c) => c.handle(a.rubric.tag," js)
              then Left ("expected c.armField with int2 OID 21 for nested RubricRef.tag in JS")
            else if not (isInfixOf "c.armIn(e.target, \"nested\", 25, (a, c) => c.armField(a.scope, \"region\", 25, (a, c) => c.text(a.code, 32, q.concat([\"target\", \"scope\", \"code\"]))))" js)
              then Left ("expected c.armIn + c.armField for nested sum inside PolicyRuleUnit lock key in JS")
            else if not (isInfixOf "l__4000" ddl)
              then Left ("expected disjoint nested unnest alias l__4000 in DDL")
            else if not (isInfixOf "footprint: { fixed: 3, perRow: [{ input: \"rules\", entries: 1 }, { input: \"metas\", entries: 1 }], groups: [[{ input: \"rules\", fields: [\"target\"] }, { input: \"metas\", fields: [\"target\"] }]] }" js)
              then Left ("expected shared distinct lock group in JS footprint for addPolicyRules/loadPolicyRules")
            else
              let jsonText = concatMap (\(_, j) => printJson j) (loginDataFiles (map (\l => (l, loweredPrograms lp)) (loweredLogins lp))) in
              if not (isInfixOf "\"groups\":[[{\"fields\":[\"target\"],\"input\":\"rules\"},{\"fields\":[\"target\"],\"input\":\"metas\"}]]" jsonText)
                then Left ("expected shared distinct lock group in loginData JSON footprint, got: " ++ jsonText)
              else Right ()
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

-- (c) 3-level nested sum end-to-end (Top -> Mid -> Leaf with inet leaf):
-- verifies recursive flattening through depth 3, nested c.armIn chains, and disjoint unnest aliases l__40 / l__4000 / l__4001.
threeLevelDesc : String
threeLevelDesc =
  "{\"description\":{\"root\":\"Deep\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"LeafTag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"ip\",\"none\"]}},{\"name\":\"MidTag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"blank\",\"net\"]}},{\"name\":\"TopTag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"empty\",\"wrapped\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":5000}],\"name\":\"Deep\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"Entry\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"loadEntries\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"top\",\"type\":{\"kind\":\"sum\",\"name\":\"Top\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Entry\"}],\"snapshots\":[],\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"blank\"},{\"attributes\":[{\"name\":\"leaf\",\"type\":{\"kind\":\"sum\",\"name\":\"Leaf\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"net\"}],\"name\":\"Mid\",\"tags\":\"MidTag\"},{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"empty\"},{\"attributes\":[{\"name\":\"mid\",\"type\":{\"kind\":\"sum\",\"name\":\"Mid\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"wrapped\"}],\"name\":\"Top\",\"tags\":\"TopTag\"},{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"none\"},{\"attributes\":[{\"name\":\"addr\",\"type\":{\"kind\":\"inet\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"ip\"}],\"name\":\"Leaf\",\"tags\":\"LeafTag\"}],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"load\",\"name\":\"loadEntries\",\"outcome\":[],\"params\":[{\"name\":\"entries\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"top\",\"type\":{\"kind\":\"sum\",\"name\":\"Top\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"entries\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Entry\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkThreeLevelNestedSum : (0 pg : Pg19Assumed) -> Either String ()
checkThreeLevelNestedSum pg = case decodeInputBytes (bytesFromUtf8 threeLevelDesc) of
  NotDecoded u => Left ("decode error: " ++ printJsonPath u.path ++ " " ++ u.message)
  Decoded inp => case checkInstallation pg Fresh authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done decls =>
            let js = printTs Js (MkTsModule decls)
                wantChain = "c.armIn(e.top, \"wrapped\", 869, (a, c) => c.armIn(a.mid, \"net\", 869, (a, c) => c.armField(a.leaf, \"ip\", 869, (a, c) => c.inet(a.addr, q.concat([\"top\", \"mid\", \"leaf\", \"addr\"])))))" in
            if not (isInfixOf "c__0 int2" ddl && isInfixOf "c__1 int2[]" ddl && isInfixOf "c__2 int2[]" ddl && isInfixOf "c__3 inet[]" ddl)
              then Left ("expected flat 3-level staging columns c__0..c__3 in DDL")
            else if not (isInfixOf "l__40" ddl && isInfixOf "l__4000" ddl && isInfixOf "l__4001" ddl)
              then Left ("expected disjoint unnest aliases l__40, l__4000, l__4001 in 3-level DDL")
            else if not (isInfixOf wantChain js)
              then Left ("expected 3-level c.armIn chain in JS, got: " ++ js)
            else Right ()
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

-- (c) Fail-closed control: mismatched stage column type for a nested sum's tag (int4[] instead of int2[]) ICEs with PairCopyColumns.
checkNestedSumMismatchedStage : Either String ()
checkNestedSumMismatchedStage =
  let stageTbl = MkQualIdent (spell (InternalsSchema (identLit (userNameLit "Deep")))) (colIdent (identLit (userNameLit "stage")))
      stCols = (spell (Fixed LoadOrdinal), TyBuiltin TInt8)
               ::: [ (spell (Fixed LoadDocument), TyBuiltin TInt4)
                   , (spell (Fixed LoadSettled), TyBuiltin TBool)
                   , (spell (FenceColumn 0), TyBuiltin TInt2)
                   , (spell (FenceColumn 1), TyArray (TyBuiltin TInt4)) ]
      copySpec : CopySpec 1
      copySpec = MkCopySpec (MkStagingTableCopy stageTbl stCols) FZ
      innerSum = Sum ((0, propKey "none") ::: []) [] ((propKey "none", []) ::: [])
      outerSum = Sum ((0, propKey "wrapped") ::: []) [[propKey "wrapped"]]
                     ((propKey "wrapped", [(propKey "inner", innerSum)]) ::: [])
      spec : ProgramSpec NoBodies
      spec = MkProgramSpec
               (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Deep") (userNameLit "loadDeep")))
               (sha256 (bytesFromUtf8 "loadDeep"))
               "loadDeep"
               [RowsInput (propKey "rows") [(propKey "payload", outerSum)]]
               []
               Columns
               65536
               (LoadCase (copySpec ::: []) [] (MkCallFootprint 0 [] []) [] emptyMap)
               Ungated
               Open in
  case programMembers spec ("app" ::: []) of
    Internal (MkIce InEmitJs (LengthsDiffer PairCopyColumns WholeInstallation)) => Right ()
    other => Left ("expected LengthsDiffer PairCopyColumns on int4[] nested tag stage, got " ++ failOf other)

report : List (String, Either String ()) -> IO Bool
report [] = pure True
report ((name, Right ()) :: rest) = do
  putStrLn ("PASS " ++ name)
  report rest
report ((name, Left msg) :: rest) = do
  putStrLn ("FAIL " ++ name ++ ": " ++ msg)
  _ <- report rest
  pure False

covering
main : IO ()
main = do
  pg <- assumePg19
  Right fixtureText <- readFile "fixtures/load-codecs.desc"
    | Left e => die ("could not read fixtures/load-codecs.desc: " ++ show e)
  let results : List (String, Either String ())
      results =
        [ ("L08-a Scalar.Send admits TyInet/TyCidr with inet_send/cidr_send", checkSendInetCidr)
        , ("L08-a/b/c fixtures/load-codecs.desc lowers inet/cidr COPY, sum lock key, and 2-level nested sum", checkLoadCodecsFixture pg fixtureText)
        , ("L08-c 3-level nested sum with inet leaf lowers with nested c.armIn and disjoint unnest aliases", checkThreeLevelNestedSum pg)
        , ("L08-c mismatched nested sum tag stage column fails closed", checkNestedSumMismatchedStage) ]
  ok <- report results
  if ok
    then putStrLn ("grizzle-lower-load-codecs: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
