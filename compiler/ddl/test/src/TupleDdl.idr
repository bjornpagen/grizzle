module TupleDdl

import Data.List
import Data.String
import Grizzle.Base.Prelude
import DdlPipeline
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Data.Vect
import Grizzle.Sql.Ast
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Tuple
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Object
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Print
import Grizzle.Sql.PlPgSql
import System
import System.File

%default total

covering
main : IO ()
main = do
  [_, path] <- getArgs
    | _ => do putStrLn "usage: grizzle-ddl-tuple <file.desc>"; exitFailure
  Right text <- readFile path
    | Left e => do putStrLn ("unreadable: " ++ show e); exitFailure
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn ("not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); exitFailure
    Decoded i => case tables i of
      Done ts => traverse_ putStrLn ts
      Refused rs => do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
      Internal (MkIce m) => do putStrLn ("ICE " ++ m); exitFailure
