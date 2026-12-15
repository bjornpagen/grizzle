||| resolve_reference's probe (Scalar.Helpers.Uri's resolveReferenceBody) as one JSON text on stdout, which
||| test/pg/frame/resolve-reference.test.ts runs on stock PostgreSQL 19.0 against a TypeScript port of RFC 3986's
||| resolution over the same base and reference: `idris2 --build grizzle-uri-probes.ipkg && build/exec/grizzle-uri-probes`.
||| Its setup creates a schema and the function, its body printed from the AST; its `sql` calls it over `$1, $2`.
module UriProbes

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Helpers.Uri

%default total

rootName : IdentName
rootName = case identName "uris" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "uris is a user name")

fnName : IdentName
fnName = case identName "resolve_reference" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "resolve_reference is a user name")

schema : SqlIdent
schema = spell (UserSchema rootName)

function : String
function = printQual (spellIn (UserSchema rootName) (UserFunction fnName))

setup : List String
setup =
  [ "CREATE SCHEMA " ++ printIdent schema
  , "CREATE FUNCTION " ++ function ++ "(text, text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS "
      ++ printTextLiteral (printSelect resolveReferenceBody) ]

covering
main : IO ()
main = putStrLn (printJson (JObject
  [ ("setup", JArray (map JString setup))
  , ("sql", JString ("SELECT " ++ function ++ "($1, $2)")) ]))
