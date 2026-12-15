module TupleDdl

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.PgAxiom
import Grizzle.Sql.Print
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.PgAxiom
import Grizzle.Sql.Print
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.PgAxiom
import Grizzle.Sql.Print
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.PgAxiom
import Grizzle.Sql.Print
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Schema.Env
import Grizzle.Desc.Located
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Schema.Env
import Grizzle.Desc.Located
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Schema.Env
import Grizzle.Desc.Located
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Schema.Env
import Grizzle.Desc.Located
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Desc.Decode
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Check.Schema
import Grizzle.Check.Program
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Desc.History
import Grizzle.Check.Installation
import Grizzle.Check.Codebook
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Logical.Arm
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.TupleCheck
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Print
import Grizzle.Sql.PlPgSql
import System
import System.File

%default total
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

-- The installation's names under root `r`: a refinement's type in its layer's schema (this driver's inputs declare none).
names : RootName -> SqlNames
names r = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r))

-- Every table of the schema, printed; or the refusals, each `GZ<code> <path> <message>`.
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

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ formatRefusal r
  where
    at : RefusalAt -> String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)


-- The installation's names under root `r`: a refinement's type in its layer's schema (this driver's inputs declare none).
names : RootName -> Codebook -> SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
names r book = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r)) (enumCodeOf book)
=======
names r book = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r)) (enumCodeOf book) InStatement
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
names r book = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r)) (enumCodeOf book)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- What the driver prints: the tables alone (tuple/tuple.sh creates the schema itself), or the whole install in creation
-- order, its schemas, domains (the enumerations' and the refinements') and tables.
public export
data Printed = TablesAlone | WholeInstall

printed : Printed -> SchemaObjects -> List String
printed TablesAlone os = map (\t => (++ ";") $ neHead (printDdl (the (DbObject NoBodies) (DbTable t)))) os.tables
printed WholeInstall os = map (++ ";") (concatMap (neToList . printDdl {ev = NoBodies})
                                          (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables))

||| The schema's objects, printed; or the refusals, each `GZ<code> <path> <message>`.
export
tables : (0 pg : Pg19Assumed) -> Printed -> CompileInput -> Outcome (List String)
tables pg what i =
  andThen (checkInstallation pg Fresh authorsOnly i) (\c =>
  let ls = installationLogical c
      cs = schemaOf ls
      r = schemaRoot (envOf cs) in
      andThen (nextCodebook emptyCodebook cs) (\book =>
      andThen (baseRender cs (names r book)) (\render =>
      andThen (entailConstraints cs ls) (\plans =>
      andThen (Done (storagePlanOf ls)) (\sp =>
      mapOutcome (printed what)
        (schemaObjects cs book render (MkIndexPlan []) sp []))))))

||| A CREATE TABLE line's clauses: its columns and constraints, split at the commas between its parentheses (none inside
||| a quoted literal or a nested parenthesis).
export
clauses : String -> List String
clauses line = map (trim . pack . reverse) (go (unpack line) Z False [] [])
  where
    go : List Char -> Nat -> Bool -> List Char -> List (List Char) -> List (List Char)
    go [] _ _ cur acc = reverse (cur :: acc)
    go ('\'' :: cs) d q cur acc = go cs d (not q) ('\'' :: cur) acc
    go ('(' :: cs) Z False _ acc = go cs (S Z) False [] acc
    go ('(' :: cs) d False cur acc = go cs (S d) False ('(' :: cur) acc
    go (')' :: cs) (S Z) False cur acc = reverse (cur :: acc)
    go (')' :: cs) (S d) False cur acc = go cs d False (')' :: cur) acc
    go (',' :: cs) (S Z) False cur acc = go cs (S Z) False [] (cur :: acc)
    go (c :: cs) d q cur acc = go cs d q (c :: cur) acc

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    at (InDescription p) = printJsonPath p
    at _ = "?"

covering
main : IO ()
main = do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [_, path] <- getArgs
    | _ => do putStrLn "usage: grizzle-ddl-tuple <file.desc>"; exitFailure
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  pg <- assumePg19
  (what, path) <- case !getArgs of
    [_, path] => pure (TablesAlone, path)
    [_, "install", path] => pure (WholeInstall, path)
    _ => do putStrLn "usage: grizzle-ddl-tuple [install] <file.desc>"; exitFailure
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Right text <- readFile path
    | Left e => do putStrLn ("unreadable: " ++ show e); exitFailure
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn ("not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); exitFailure
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Decoded i => case tables i of
      Done ts => traverse_ putStrLn ts
      Refused rs => do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
      Internal (MkIce m) => do putStrLn ("ICE " ++ m); exitFailure
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Decoded i => case (tables pg) what i of
      Done ts => traverse_ putStrLn ts
      Refused rs => do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
      Internal m => do putStrLn ("ICE " ++ (renderDoc (iceDoc m))); exitFailure
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
