||| Lane N-KEYS (den for Blueprint): a den flow's request through the one lowering. A fixture's description is expanded
||| by den (Den.Lower.Programs' expandFlows: the flow's module, each commanded root's request program, its writer granted
||| them), then checked and lowered exactly as any installation's: the checkers, the logical IR, Lower.Program, the
||| emitters and the DDL. Its generated module, DDL and statements are goldens under golden/<case>/;
||| `build/exec/grizzle-den-request` checks them (from compiler/den/test), `… write` rewrites them. A refusal or an ICE
||| anywhere fails the case, printed, each refusal at the author's path (Den's origin map).
module DenRequest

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
import Grizzle.Check.Installation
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
import Grizzle.Ddl.EnumCodes
import Grizzle.Program
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Name
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue

import Den.Lower.Programs

%default total

||| A case: its fixture, its golden directory, and the generated module's name.
record Case where
  constructor MkCase
  fixture : String
  golden : String
  moduleName : String

cases : List Case
cases =
  [ MkCase "fixtures/sweeps.desc" "golden/sweeps/" "jobs"
  , MkCase "fixtures/given-input.desc" "golden/given-input/" "jobs"
  , MkCase "fixtures/derived.desc" "golden/derived/" "jobs"
  , MkCase "fixtures/writer-elsewhere.desc" "golden/writer-elsewhere/" "jobs"
  , MkCase "fixtures/given-sequence.desc" "golden/given-sequence/" "jobs"
  , MkCase "fixtures/given-handles.desc" "golden/given-handles/" "jobs"
  , MkCase "fixtures/reserved-field.desc" "golden/reserved-field/" "jobs"
  , MkCase "fixtures/given-key-field.desc" "golden/given-key-field/" "jobs"
  , MkCase "fixtures/request-names-meet.desc" "golden/request-names-meet/" "jobs"
  , MkCase "fixtures/app-request.desc" "golden/app-request/" "jobs" ]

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

||| A refusal at a node den inserted, located at the author's flow node it stands for.
mapOrigin : Expanded -> Outcome a -> Outcome a
mapOrigin e (Refused rs) = Refused (neMap relocate rs)
  where
    relocate : Refusal -> Refusal
    relocate r = case r.at of
      InDescription p => { at := InDescription (originOf e.origin p) } r
      _ => r
mapOrigin _ o = o

||| Every golden file of a case, or why it has none.
filesOf : Case -> CompileInput -> Either (List String) (List (String, String))
filesOf c i0 = case expandFlows i0.description of
  Done e => expanded e ({ description := e.description } i0)
  other => Left (failure other)
  where
    expanded : Expanded -> CompileInput -> Either (List String) (List (String, String))
    expanded e i = case checkInstallation i of
      Done ci => case lower ci of
        Done lp =>
          let moduleO = andThen (moduleTypes (loweredPrograms lp) (loweredLogins lp)) (\types =>
                        andThen (moduleValues (loweredPrograms lp) (loweredLogins lp)) (\values => mergeDecls [types, values])) in
          case moduleO of
            Done decls =>
              let m = MkTsModule decls in
              Right [ (c.moduleName ++ ".schema.g.ts", printTs Ts m)
                    , (c.moduleName ++ ".ddl.sql", unlines (installationDdl (loweredObjects lp)))
                    , (c.moduleName ++ ".statements.sql", unlines (prepares (loweredPrograms lp))) ]
            other => Left (failure other)
        other => Left (failure (mapOrigin e other))
      other => Left (failure (mapOrigin e other))

||| A case's golden files: its generated module, DDL and statements, or the refusals it answers, one a line, in
||| `refusals.txt` (a case of a refusal holds its refusal, so a lowering that stops refusing it fails the case).
outputOf : Either (List String) (List (String, String)) -> List (String, String)
outputOf (Left lines) = [("refusals.txt", unlines lines)]
outputOf (Right fs) = fs

covering
runCase : Bool -> Case -> IO Nat
runCase write c = do
  Right text <- readFile c.fixture
    | Left e => do putStrLn (c.fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (c.fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case outputOf (filesOf c i) of
      fs => if write then do traverse_ (\(n, t) => writeFile (c.golden ++ n) t) fs; putStrLn ("wrote " ++ c.golden); pure 0
                  else check fs 0
  where
    check : List (String, String) -> Nat -> IO Nat
    check [] n = pure n
    check ((f, t) :: rest) n = do
      r <- readFile (c.golden ++ f)
      case r of
        Right g => if g == t then check rest n else do putStrLn ("DIFFERS " ++ c.golden ++ f); check rest (S n)
        Left e => do putStrLn ("MISSING " ++ c.golden ++ f); check rest (S n)


covering
main : IO ()
main = do
  args <- getArgs
  let write = case args of
                [_, "write"] => True
                _ => False
  fails <- traverse (runCase write) cases
  let n = foldl (+) 0 fails
  if n == 0 then putStrLn "grizzle-den-request: every case holds" else do putStrLn ("grizzle-den-request: " ++ show n ++ " failed"); exitWith (ExitFailure 1)
