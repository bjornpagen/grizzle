||| Lane N-KEYS (den for Blueprint): a den flow's request through the one lowering. A fixture's description is expanded
||| by den (Den.Lower.Programs' expandFlows: the flow's module, each commanded root's request program, its writer granted
||| them), then checked exactly as any installation's (Check.Installation, the one check the pipeline runs): the
||| declarations den added, or the refusals, are goldens under golden/<case>/ (lowering joins when N-EMIT's lands);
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
import Grizzle.Desc.Encode
import Grizzle.Check.Installation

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
  , MkCase "fixtures/app-request.desc" "golden/app-request/" "jobs"
  , MkCase "fixtures/admit-exclusive.desc" "golden/admit-exclusive/" "jobs"
  , MkCase "fixtures/admit-idle.desc" "golden/admit-idle/" "jobs"
  , MkCase "fixtures/admit-start.desc" "golden/admit-start/" "jobs"
  , MkCase "fixtures/start-input.desc" "golden/start-input/" "jobs"
  , MkCase "fixtures/task-input-sequence.desc" "golden/task-input-sequence/" "jobs"
  , MkCase "fixtures/edge-output.desc" "golden/edge-output/" "jobs"
  , MkCase "fixtures/output-sequence.desc" "golden/output-sequence/" "jobs"
  , MkCase "fixtures/tagged-by-arm.desc" "golden/tagged-by-arm/" "jobs"
  , MkCase "fixtures/two-tagged.desc" "golden/two-tagged/" "jobs"
  , MkCase "fixtures/typed-failure.desc" "golden/typed-failure/" "jobs"
  , MkCase "fixtures/pool-groups.desc" "golden/pool-groups/" "jobs"
  , MkCase "fixtures/commit-through.desc" "golden/commit-through/" "jobs"
  , MkCase "fixtures/commit-through-unknown.desc" "golden/commit-through-unknown/" "jobs"
  , MkCase "fixtures/commit-clock.desc" "golden/commit-clock/" "jobs"
  , MkCase "fixtures/task-reads.desc" "golden/task-reads/" "jobs"
  , MkCase "fixtures/task-reads-unknown.desc" "golden/task-reads-unknown/" "jobs"
  , MkCase "fixtures/each-draft.desc" "golden/each-draft/" "jobs"
  , MkCase "fixtures/release-carved.desc" "golden/release-carved/" "jobs"
  , MkCase "fixtures/pool-carved.desc" "golden/pool-carved/" "jobs"
  , MkCase "fixtures/tagged-reserved.desc" "golden/tagged-reserved/" "jobs"
  , MkCase "fixtures/reserved-caseless.desc" "golden/reserved-caseless/" "jobs"
  , MkCase "fixtures/names-meet-composed.desc" "golden/names-meet-composed/" "jobs" ]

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
  Done e => withExpansion (expanded e ({ description := e.description } i0)) e
  other => Left (failure other)
  where
    -- Each den declaration the expansion appended, by kind and name: what the check admitted.
    declared : SemanticDesc -> List String
    declared d = concatMap (\s => map (\r => "relation " ++ r.name.text) s.relations
                                 ++ map (\p => "updateProgram " ++ p.name.text) s.updatePrograms) (neToList d.schemas)

    withExpansion : Either (List String) (List (String, String)) -> Expanded -> Either (List String) (List (String, String))
    withExpansion (Left ls) e = Right [("refusals.txt", unlines ls), ("expanded.desc.json", encodeDesc e.description ++ "\n")]
    withExpansion (Right fs) e = Right (fs ++ [("expanded.desc.json", encodeDesc e.description ++ "\n")])

    expanded : Expanded -> CompileInput -> Either (List String) (List (String, String))
    expanded e i = case checkInstallation i of
      Done _ => Right [("checked.txt", unlines (declared e.description))]
      other => Left (failure (mapOrigin e other))

||| A case's golden files: the description den expanded (`expanded.desc.json`, canonical, so every declaration den
||| added is held), with the declarations the check admitted (`checked.txt`) or the refusals it answers; or, when den's
||| expansion itself refuses, the refusals it answers, one a line, in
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
  case args of
    [_, "check", file] => checkOne file
    _ => runAll (case args of { [_, "write"] => True; _ => False })
  where
    -- `check <file>`: one description's verdict, printed (what the check or den refuses, or what it admits), for a
    -- repro sent to another lane.
    checkOne : String -> IO ()
    checkOne file = do
      Right text <- readFile file
        | Left e => putStrLn (file ++ ": " ++ show e)
      case decodeInputBytes (bytesFromUtf8 (trim text)) of
        NotDecoded u => putStrLn (file ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message)
        Decoded i => traverse_ (\(n, t) => if n == "expanded.desc.json" then pure () else putStr t)
                       (outputOf (filesOf (MkCase file "" "") i))

    runAll : Bool -> IO ()
    runAll write = do
      fails <- traverse (runCase write) cases
      let n = foldl (+) 0 fails
      if n == 0 then putStrLn "grizzle-den-request: every case holds" else do putStrLn ("grizzle-den-request: " ++ show n ++ " failed"); exitWith (ExitFailure 1)
