module ClaimsDdl

-- The principal contract's driver: a compile input checked into its installation (Check.Installation), and its DDL
-- printed, one statement a line ending in `;`: its schemas, domains, tables and foreign keys (Ddl.Objects), its
-- internals schema, each principal's read and writer roles, its authority (grants, row security and policies,
-- Ddl.Access, a claim-bound policy through its side's accessor) and its claim accessors (Ddl.Claims); or its refusals,
-- one a line (`build/exec/grizzle-ddl-claims <file.desc>`). test/pg/claims/claims.test.ts installs the DDL on
-- PostgreSQL 19 and reads and writes under each role with its claims set.

import Grizzle.PgAxiom
import Grizzle.Sql.Print
import Data.List
import Data.String
import Grizzle.Check.Codebook
import Grizzle.Desc.History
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
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Access
import Grizzle.Ddl.Claims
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

-- Each principal's grizzle role: its read role `r_<root>_<principal>` and writer role `w_<root>_<principal>`.
grizzleRoles : (s : CheckedSchema) -> Outcome (List GrizzleRole)
grizzleRoles s = gatherAll one (declarations s DeclPrincipal)
  where
    one : Decl s DeclPrincipal -> Outcome GrizzleRole
    one p = case userName (declName p).name of
      IsUserName u => Done (MkGrizzleRole (declPath p) (spell (ReadRole (schemaRoot s) u)) (spell (WriterRole (schemaRoot s) u)))
      NotUserName _ _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName (SubjectDecl (declPath p)))))

ddl : (0 pg : Pg19Assumed) -> CompileInput -> Outcome (List String)
ddl pg i =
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
      andThen (grizzleRoles s) (\gs =>
      let roles = ddlRoles gs in
      andThen (claimAccessors s (names r book) roles) (\accessors =>
      mapOutcome (\authority =>
          concatMap statements (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables
                                ++ map DbForeignKey os.foreignKeys)
          ++ statements (DbSchema (spell (InternalsSchema r)))
          ++ concatMap statements (concatMap (\g => [DbRole (readRoleObj g), DbRole (writerRoleObj g)]) gs)
          ++ concatMap statements accessors
          ++ concatMap statements authority)
        (authorityObjects render (relationsIR ls) roles views))))))))))
    HoldsSums => Internal (MkIce InTestDriver (Unproduced ShapeSumOutsideCatalogue WholeInstallation)))

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
    at (InDescription p) = printJsonPath p
    at _ = "?"

covering
main : IO ()
main = do
  pg <- assumePg19
  [_, path] <- getArgs
    | _ => do putStrLn "usage: grizzle-ddl-claims <file.desc>"; exitFailure
  Right text <- readFile path
    | Left e => do putStrLn ("unreadable: " ++ show e); exitFailure
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn ("not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); exitFailure
    Decoded i => case (ddl pg) i of
      Done ss => traverse_ putStrLn ss
      Refused rs => do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
      Internal m => do putStrLn ("ICE " ++ (formatIce m)); exitFailure
