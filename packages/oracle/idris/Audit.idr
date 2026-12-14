||| The oracle's construct audit (test-only, never shipped): reads one compile input the oracle's importer wrote from a
||| v1 description, decodes it as the engine does (Grizzle.Desc.Decode), and runs the checkers the engine has
||| (Check.Schema, then Check.Access's policies), printing each refusal as one line, `<code> <path> <detail>`
||| (detail: its construct, declaration or relations, where the refusal names one), or `decoded` and `checked` where none.
|||
||| `idris2 Audit.idr -o oracle-audit` with grizzle-core's and grizzle-ir's build directories on IDRIS2_PATH;
||| `oracle-audit <file.desc>`.
module Audit

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.PgAxiom
import Grizzle.Check.Access

detail : RefusalKind -> String
detail (NotImplemented construct) = construct
detail (UnknownDeclaration k n _) = declKindText k ++ " " ++ quoted n
detail (UnknownAttribute r a _) = qual r ++ " " ++ quoted a
detail (DeclaredTwice k n first) = declKindText k ++ " " ++ qual n ++ " first in " ++ quoted first.schemaText
detail (InclusionDependencyUnindexed f t) = qual f ++ " in " ++ qual t
detail (InclusionDependencyTypes f t a) = qual f ++ " in " ++ qual t ++ " at " ++ quoted a
detail (KeyOutsideLockGroup r g) = qual r ++ " " ++ quoted g
detail _ = ""

pathOf : RefusalAt -> String
pathOf (InDescription p) = printJsonPath p
pathOf (InAuthorization p) = "authorization " ++ printJsonPath p
pathOf (InSnapshot p) = "snapshot " ++ printJsonPath p
pathOf (InSource p) = "source " ++ printJsonPath p
pathOf (InDeclaration _) = "declaration"

line : Refusal -> String
line r = refusalCode r ++ " " ++ pathOf r.at ++ " " ++ detail r.kind

printAll : String -> Outcome a -> IO Bool
printAll checker (Done _) = do putStrLn (checker ++ " passed"); pure True
printAll checker (Refused (MkNonEmpty x xs)) = do
  putStrLn (checker ++ " refused " ++ show (S (length xs)))
  traverse_ (putStrLn . line) (x :: xs)
  pure False
printAll checker (Internal ice) = do putStrLn (checker ++ " ICE " ++ renderDoc (iceDoc ice)); pure False

main : IO ()
main = do
  [_, file] <- getArgs
    | _ => do putStrLn "usage: oracle-audit <file.desc>"; exitWith (ExitFailure 2)
  Right text <- readFile file
    | Left e => do putStrLn ("unreadable " ++ show e); exitWith (ExitFailure 2)
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded u => do putStrLn ("not decoded " ++ printJsonPath u.path ++ " " ++ u.message); exitWith (ExitFailure 1)
    Decoded input => do
      putStrLn "decoded"
      pg <- assumePg19
      case checkSchema pg input of
        Done (checked ** admitted) => do
          _ <- printAll "schema" (Done checked)
          _ <- printAll "policies" (checkPolicies checked admitted)
          pure ()
        other => do _ <- printAll "schema" other; pure ()
