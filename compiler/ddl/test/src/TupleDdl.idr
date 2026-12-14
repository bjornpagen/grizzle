module TupleDdl

import Data.List
import Data.String
import Grizzle.Base.Prelude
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

-- The installation's names under root `r`: a refinement's type in its layer's schema (this driver's inputs declare none).
names : UserName -> RootName -> SqlNames
names u r = MkSqlNames r (\q => spellIn (UserSchema u) (UserRelation u))

-- The installation's root, with the author name it is.
rootOfText : String -> Lookup (UserName, RootName)
rootOfText t = case userName t of
  IsUserName u => case rootName u of
    IsRootName r => Found (u, r)
    RootTooLong _ => Missing
  NotUserName _ _ => Missing

-- Every table of the schema, printed; or the refusals, each `GZ<code> <path> <message>`.
tables : CompileInput -> Outcome (List String)
tables i =
  andThen (checkSchema i.description) (\cs =>
  andThen (checkPolicies cs) (\cp =>
  andThen (admitPrograms cs) (\ap =>
  andThen (checkBindings cp ap) (\cb =>
  andThen (buildLogical cs cp ap cb) (\ls =>
  andThen (catalogOf (checkedDesc cs)) (\cat =>
  case (sumFree cat, rootOfText (checkedDesc cs).root.text) of
    (SumFree free, Found (u, r)) =>
      andThen (baseRender cat (names u r) (NoSums free)) (\render =>
      andThen (tupleChecks render (relationsIR ls)) (\tc =>
      andThen (entailConstraints cs ls) (\plans =>
      andThen (decideStorage cs plans ls) (\sp =>
      mapOutcome (\os => map (\t => (++ ";") $ neHead (printDdl (the (DbObject (\_, _ => ())) (DbTable t)))) os.tables)
        (schemaObjects cs tc (MkIndexPlan []) sp)))))
    (HoldsSums, _) => Internal (MkIce "this driver's inputs declare no sum type")
    (_, Missing) => Internal (MkIce "the root is no author name of at most 49 bytes")))))))

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
    at (InDescription p) = printJsonPath p
    at _ = "?"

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
