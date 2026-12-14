module SqlToolDdl

-- An MCP endpoint's SQL tool's driver: a compile input checked into its installation, and its DDL printed, one
-- statement a line ending in `;`: its schema objects, its read-only psql surface (Ddl.Reader), then each SQL tool's
-- cursor function (Ddl.SqlTool); or its refusals, one a line (`build/exec/grizzle-ddl-sqltool <superuser|managed>
-- <file.desc>`). test/pg/sqltool/sql-tool.test.ts installs it on PostgreSQL 19 as a non-superuser and runs agents'
-- statements through the tool as its psql login (packages/run sqlTool).

import Grizzle.PgAxiom
import Grizzle.Sql.Print
import Data.List
import Data.String
import Grizzle.Desc.History
import Grizzle.Check.Codebook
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
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Views
import Grizzle.Access.Endpoint
import Grizzle.Ddl.Object
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Reader
import Grizzle.Ddl.SqlTool
import Grizzle.Check.Access
import Grizzle.Ddl.Print
import System
import System.File

%default total
-- An object's statements as text.
printDdl : DbObject lockEv -> NonEmpty String
printDdl o = neMap render (ddlSql o)


-- The installation's names under root `r`: a named type (a refinement's domain) in its layer's schema, by its name.
names : RootName -> Codebook -> SqlNames
names r book = MkSqlNames r named (enumCodeOf book)
  where
    named : QualName -> QualIdent
    named q = case (userName q.schema.schemaText, userName q.name) of
      (IsUserName s, IsUserName n) => spellIn (UserSchema s) (UserRelation n)
      _ => spellIn (UserSchema r) (UserRelation r)

Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

statements : DbObject Ev -> List String
statements o = map (++ ";") (neToList (printDdl o))

-- An argument read as an installer: one it names, or none.
data CatalogInstaller = Named InstallerPrivilege | Unnamed

-- The installation's DDL: its schema objects, then its read-only psql surface, by the installer it states.
ddl : (0 pg : Pg19Assumed) -> InstallerPrivilege -> CompileInput -> Outcome (List String)
ddl pg installer i =
  andThen ((checkInstallation pg) Fresh i) (\c =>
  let s = installationSchema c
      ls = installationLogical c
      r = schemaRoot s in
  case sumFree s of
    SumFree free =>
      andThen (nextCodebook emptyCodebook s) (\book =>
      andThen (baseRender s (names r book) (NoSums free)) (\render =>
      andThen (tupleChecks render (relationsIR ls)) (\tc =>
      andThen (entailConstraints s ls) (\plans =>
      andThen (decideStorage s plans ls) (\sp =>
      andThen (schemaObjects s book render tc (MkIndexPlan []) sp) (\os =>
      andThen (buildViews (impliedByBase ls) ls) (\views =>
      andThen (readerObjects s installer render (relationsIR ls) views) (\reader =>
      andThen (readerEntries (relationsIR ls) views) (\entries =>
      mapOutcome (\tools =>
          concatMap statements (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables
                                ++ map DbForeignKey os.foreignKeys)
          ++ concatMap statements reader ++ concatMap statements tools)
        (sqlToolObjects r entries (endpoints (bindingsOf ls))))))))))))
    HoldsSums => Internal (MkIce InTestDriver (Unproduced ShapeSumOutsideCatalogue WholeInstallation)))

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
    at (InDescription p) = printJsonPath p
    at _ = "?"

-- The installer an argument names: `superuser` (PostgreSQL's bootstrap superuser) or `managed` (a managed service's
-- administrator).
installerNamed : String -> CatalogInstaller
installerNamed "superuser" = Named BootstrapSuperuser
installerNamed "managed" = Named ManagedAdministrator
installerNamed _ = Unnamed

covering
main : IO ()
main = do
  pg <- assumePg19
  [_, who, path] <- getArgs
    | _ => do putStrLn "usage: grizzle-ddl-sqltool <superuser|managed> <file.desc>"; exitFailure
  Named installer <- pure (installerNamed who)
    | Unnamed => do putStrLn ("not an installer: " ++ who ++ " (superuser or managed)"); exitFailure
  Right text <- readFile path
    | Left e => do putStrLn ("unreadable: " ++ show e); exitFailure
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn ("not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); exitFailure
    Decoded i => case (ddl pg) installer i of
      Done ss => traverse_ putStrLn ss
      Refused rs => do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
      Internal m => do putStrLn ("ICE " ++ (formatIce m)); exitFailure
