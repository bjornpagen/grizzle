||| Lane N-EMIT: real QTI programs, carved from QTI's own description (fixtures/, by carve.ts, nothing hand-written),
||| through the whole lowering: the checkers, the logical IR, Lower.Program, the emitters and the DDL. Each case's
||| generated module and DDL are goldens under golden/<case>/. The module is its one TypeScript form, `<name>.schema.g.ts`:
||| its `.g.js` and `.g.d.ts` are that form's types stripped and its declarations, which scripts/boundary.ts holds
||| token for token, and as TypeScript under the root tsconfig's golden root it is typechecked and linted like any
||| module. `build/exec/grizzle-lower-qti` checks them (from compiler/lower/test), `… write` rewrites them. A refusal or
||| an ICE anywhere fails the case, printed.
module QtiLower

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Dts
import Grizzle.Lower.Program
import Grizzle.Lower.Login
import Grizzle.Ddl.Object
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Catalogue
import Grizzle.Access.Views
import Grizzle.Ddl.Roster
import Grizzle.Program
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Name
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue

%default total

||| A case: its fixture, its golden directory, and the generated module's name.
record Case where
  constructor MkCase
  fixture : String
  golden : String
  moduleName : String

cases : List Case
cases =
  [ MkCase "fixtures/pantry-packageOf.desc" "golden/pantry-packageof/" "pantry"
  , MkCase "fixtures/qti-modulePathsOf.desc" "golden/qti-modulepaths/" "timeback"
  , MkCase "fixtures/shop.desc" "golden/shop/" "shop"
  , MkCase "fixtures/lock-twins.desc" "golden/lock-twins/" "shelves" ]

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
    at (InDescription p) = printJsonPath p
    at _ = "?"

failure : Outcome a -> List String
failure (Done _) = []
failure (Refused rs) = map refusalLine (neToList rs)
failure (Internal (MkIce m)) = ["ICE " ++ m]

||| Each read's statement and each write's call (one a role, in role order) as psql prepares it, each once (two programs
||| may run one statement), under its plan advice as the runtime's prologue sets it: `SET pg_plan_advice.advice =
||| <advice>; PREPARE <name>(<params>) AS <text>;`, what the PG19 proof (pg19-qti.sh) runs against the installed DDL, in
||| a session that loaded pg_plan_advice (as the server's preload does for the runtime).
prepares : List ProgramSpec -> List String
prepares ps = nub (concatMap prepare ps)
  where
    -- PostgreSQL refuses an empty parameter list: a statement of none prepares without one.
    types : List SqlType -> String
    types [] = ""
    types ts = "(" ++ joinBy ", " (map wireTypeText ts) ++ ")"
    line : Stmt -> String
    line st = "SET pg_plan_advice.advice = " ++ printTextLiteral (printAdvice (stmtAdvice st)) ++ "; PREPARE "
              ++ identText (stmtName st) ++ types (stmtParams st) ++ " AS " ++ stmtText st ++ ";"
    prepare : ProgramSpec -> List String
    prepare (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp) _) = [line sp.statement]
    prepare (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _) roles) = map (\(_, sp) => line sp.statement) (mapToList roles)
    prepare _ = []

||| Every golden file of a case, or why it has none.
filesOf : Case -> CompileInput -> Either (List String) (List (String, String))
filesOf c i =
  let lowered = andThen (checkSchema i.description) (\cs =>
                andThen (checkPolicies cs) (\cp =>
                andThen (admitPrograms cs) (\ap =>
                andThen (checkBindings cp ap) (\cb =>
                andThen (buildLogical cs cp ap cb) (\ls =>
                andThen (entailConstraints cs ls) (\plans =>
                andThen (decideStorage cs plans ls) (\sp =>
                andThen (proveAccess cs cp plans sp ls) (\proofs =>
                andThen (spellingOf cs ls) (\spelling =>
                andThen (planCatalogue cs cp ls proofs spelling) (\pc =>
                andThen (nextCodebook emptyCodebook cs) (\cb =>
                mapOutcome (\lp => (cs, ls, proofViews proofs, lp)) (lowerPrograms cs ls cb spelling pc)))))))))))) in
  case lowered of
    Done (cs, ls, views, lp) =>
      let objectsO = installationObjects cs ls views lp
          moduleO = andThen objectsO (\os =>
                    andThen (loginSpecsOf lp.root (checkedDesc cs) (installationDomains os) lp.programs) (\logins =>
                    andThen (moduleTypes lp.programs logins) (\types =>
                    andThen (moduleValues lp.programs logins) (\values => mergeDecls [types, values])))) in
      case (moduleO, objectsO) of
        (Done decls, Done os) =>
          let m = MkTsModule decls in
          Right [ (c.moduleName ++ ".schema.g.ts", printTs Ts m)
                , (c.moduleName ++ ".ddl.sql", unlines (installationDdl os))
                , (c.moduleName ++ ".statements.sql", unlines (prepares lp.programs)) ]
        _ => Left (failure moduleO ++ failure objectsO)
    other => Left (failure other)

covering
runCase : Bool -> Case -> IO Nat
runCase write c = do
  Right text <- readFile c.fixture
    | Left e => do putStrLn (c.fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (c.fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case filesOf c i of
      Left lines => do putStrLn (c.fixture ++ ": refused"); traverse_ putStrLn lines; pure 1
      Right fs => if write then do traverse_ (\(n, t) => writeFile (c.golden ++ n) t) fs; putStrLn ("wrote " ++ c.golden); pure 0
                  else check fs 0
  where
    check : List (String, String) -> Nat -> IO Nat
    check [] n = pure n
    check ((f, t) :: rest) n = do
      r <- readFile (c.golden ++ f)
      case r of
        Right g => if g == t then check rest n else do putStrLn ("DIFFERS " ++ c.golden ++ f); check rest (S n)
        Left e => do putStrLn ("MISSING " ++ c.golden ++ f); check rest (S n)

||| `survey <file>...`: each carved program's verdict on one line, `<file>\tlowered` or `<file>\t<each refusal>`
||| (tab-separated), for counting what the lowering still refuses across a consumer's programs.
covering
survey : String -> IO ()
survey f = do
  Right text <- readFile f
    | Left e => putStrLn (f ++ "\tunreadable " ++ show e)
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => putStrLn (f ++ "\tnot decoded " ++ printJsonPath u.path ++ " " ++ u.message)
    Decoded i => case filesOf (MkCase f "" "m") i of
      Right _ => putStrLn (f ++ "\tlowered")
      Left lines => putStrLn (f ++ "\t" ++ joinBy "\t" lines)

covering
main : IO ()
main = do
  args <- getArgs
  case drop 1 args of
    ("survey" :: files) => traverse_ survey files
    rest => do
      bad <- traverse (runCase (rest == ["write"])) cases
      if sum bad == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad) ++ " QTI lowering checks failed")
