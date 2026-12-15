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
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Access
import Grizzle.Ddl.Claims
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

-- Each principal's grizzle role: its read role `r_<root>_<principal>` and writer role `w_<root>_<principal>`.
grizzleRoles : (s : CheckedSchema) -> Outcome (List GrizzleRole)
grizzleRoles s = gatherAll one (declarations (envOf s) KPrincipal)
  where
    one : Decl (envOf s) KPrincipal -> Outcome GrizzleRole
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    one p = case identName (declName (envOf s) p).name.userNameText of
      IsIdentName u => Done (MkGrizzleRole (declPath (envOf s) p) (spell (ReadRole (schemaRoot (envOf s)) u)) (spell (WriterRole (schemaRoot (envOf s)) u)))
      NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) p)))))
=======
    one p = case userName (declName (envOf s) p).name of
      IsUserName u => Done (MkGrizzleRole (declPath (envOf s) p) (spell (ReadRole (schemaRoot (envOf s)) u)) (spell (WriterRole (schemaRoot (envOf s)) u)))
      NotUserName _ _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) p)))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    one p = case userName (declName (envOf s) p).name of
      IsUserName u => Done (MkGrizzleRole (declPath (envOf s) p) (spell (ReadRole (schemaRoot (envOf s)) u)) (spell (WriterRole (schemaRoot (envOf s)) u)))
      NotUserName _ _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) p)))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

ddl : (0 pg : Pg19Assumed) -> CompileInput -> Outcome (List String)
ddl pg i =
  andThen ((checkInstallation pg) Fresh authorsOnly i) (\c =>
  let ls = installationLogical c
      r = schemaRoot (envOf (schemaOf ls)) in
      andThen (nextCodebook emptyCodebook (schemaOf ls)) (\book =>
      andThen (baseRender (schemaOf ls) (names r book)) (\render =>
      andThen (entailConstraints (schemaOf ls) ls) (\plans =>
      andThen (Done (storagePlanOf ls)) (\sp =>
      andThen (schemaObjects (schemaOf ls) book render (MkIndexPlan []) sp []) (\os =>
      andThen (proveAccess plans sp ls) (\proofs =>
      let views = proofViews proofs in
      andThen (grizzleRoles (schemaOf ls)) (\gs =>
      let roles = ddlRoles gs in
      andThen (claimAccessors (schemaOf ls) (names r book) roles NoReadGated) (\accessors =>
      mapOutcome (\authority =>
          concatMap statements (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables
                                ++ map DbForeignKey os.foreignKeys)
          ++ statements (DbSchema (spell (InternalsSchema r)))
          ++ concatMap statements (concatMap (\g => [DbRole (readRoleObj g), DbRole (writerRoleObj g)]) gs)
          ++ concatMap statements accessors
          ++ concatMap statements authority)
        (authorityObjects render roles views (proofPrivileges proofs)))))))))))

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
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
      Internal m => do putStrLn ("ICE " ++ (renderDoc (iceDoc m))); exitFailure
