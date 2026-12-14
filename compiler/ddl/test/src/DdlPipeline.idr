||| The pipeline the DDL test executables drive: a compile input checked, its logical set built, and each base
||| relation's table printed with its CHECKs, or the description's refusals, one line each (`GZ<code> <path> <message>`).
module DdlPipeline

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

%default total

||| The installation's names under root `r`: a refinement's type in its layer's schema (this driver's inputs declare none).
export
names : RootName -> SqlNames
names r = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r))

-- Every table of the schema, printed; or the refusals, each `GZ<code> <path> <message>`.
export
tables : CompileInput -> Outcome (List String)
tables i =
  andThen (checkSchema i.description) (\cs =>
  andThen (checkPolicies cs) (\cp =>
  andThen (admitPrograms cs) (\ap =>
  andThen (checkBindings cp ap) (\cb =>
  andThen (buildLogical cs cp ap cb) (\ls =>
  andThen (catalogOf (checkedDesc cs)) (\cat =>
  case (sumFree cat, userName (checkedDesc cs).root.text) of
    (SumFree free, IsUserName r) =>
      andThen (baseRender cat (names r) (NoSums free)) (\render =>
      andThen (tupleChecks render (relationsIR ls)) (\tc =>
      andThen (entailConstraints cs ls) (\plans =>
      andThen (decideStorage cs plans ls) (\sp =>
      mapOutcome (\os => map (\t => (++ ";") $ neHead (printDdl (the (DbObject (\_, _ => ())) (DbTable t)))) os.tables)
        (schemaObjects cs tc (MkIndexPlan []) sp)))))
    (HoldsSums, _) => Internal (MkIce "this driver's inputs declare no sum type")
    (_, NotUserName _ _) => Internal (MkIce "the root is no author name")))))))

export
refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
    at (InDescription p) = printJsonPath p
    at _ = "?"

