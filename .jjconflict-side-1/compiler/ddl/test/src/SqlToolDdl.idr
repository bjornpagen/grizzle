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
import Grizzle.Desc.Located
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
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
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Reader
import Grizzle.Ddl.Function
import Grizzle.Ddl.SqlTool
import Grizzle.Check.Access
import Grizzle.Ddl.Print
import System
import System.File

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)


-- The installation's names under root `r`: a named type (a refinement's domain) in its layer's schema, by its name.
names : RootName -> Codebook -> SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
names r book = MkSqlNames r named (enumCodeOf book)
  where
    named : QualName -> QualIdent
    named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
      (IsIdentName s, IsIdentName n) => spellIn (UserSchema s) (UserRelation n)
=======
names r book = MkSqlNames r named (enumCodeOf book) InStatement
  where
    named : QualName -> QualIdent
    named q = case (userName q.schema.schemaText, userName q.name) of
      (IsUserName s, IsUserName n) => spellIn (UserSchema s) (UserRelation n)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
names r book = MkSqlNames r named (enumCodeOf book)
  where
    named : QualName -> QualIdent
    named q = case (userName q.schema.schemaText, userName q.name) of
      (IsUserName s, IsUserName n) => spellIn (UserSchema s) (UserRelation n)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => spellIn (UserSchema r) (UserRelation r)

Ev : Evidence
Ev = NoBodies

statements : DbObject Ev -> List String
statements o = map (++ ";") (neToList (printDdl o))

-- An argument read as an installer: one it names, or none.
data CatalogInstaller = Named InstallerPrivilege | Unnamed

-- The installation's DDL: its schema objects, then its read-only psql surface, by the installer it states.
ddl : (0 pg : Pg19Assumed) -> InstallerPrivilege -> CompileInput -> Outcome (List String)
ddl pg installer i =
  andThen ((checkInstallation pg) Fresh authorsOnly i) (\c =>
  let ls = installationLogical c
      r = schemaRoot (envOf (schemaOf ls)) in
      andThen (nextCodebook emptyCodebook (schemaOf ls)) (\book =>
      andThen (baseRender (schemaOf ls) (names r book)) (\render =>
      andThen (entailConstraints (schemaOf ls) ls) (\plans =>
      andThen (Done (storagePlanOf ls)) (\sp =>
      andThen (schemaObjects (schemaOf ls) book render (MkIndexPlan []) sp []) (\os =>
      andThen (buildViews ls (impliedByBase ls)) (\views =>
      andThen (readerObjects (schemaOf ls) installer AdviceOff render (relationsIR ls) views []) (\reader =>
      mapOutcome (\tools =>
          concatMap statements (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables
                                ++ map DbForeignKey os.foreignKeys)
          ++ concatMap statements reader ++ concatMap statements tools)
        (sqlToolObjects (schemaOf ls) r (endpoints (bindingsOf ls)))))))))))

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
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
      Internal m => do putStrLn ("ICE " ++ (renderDoc (iceDoc m))); exitFailure
