||| The is_xsd_pattern probe (Scalar.Helpers.Xsd's body) as one JSON text on stdout, which
||| test/pg/frame/xsd-pattern.test.ts runs on stock PostgreSQL 19.0 against XML Schema 1.0's pattern reader:
||| `idris2 --build grizzle-xsd-probes.ipkg && build/exec/grizzle-xsd-probes`. Its setup installs the internals schema
||| and the helper, IMMUTABLE STRICT PARALLEL SAFE, over its one definition (Scalar.Helpers.helperDefinition); its case is the call over $1.
module XsdProbes

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Name
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Helpers

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rootName : IdentName
rootName = case identName "xsdprobe" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "xsdprobe is a user name")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rootName : UserName
rootName = case userName "xsdprobe" of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash "xsdprobe is a user name")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

helper : QualIdent
helper = spellIn (InternalsSchema rootName) (Fixed (FixedHelper HelperIsXsdPattern))

setup : List String
setup =
  [ "CREATE SCHEMA " ++ printIdent (spell (InternalsSchema rootName))
  , "CREATE FUNCTION " ++ printQual helper ++ "(text) RETURNS bool LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS "
      ++ printTextLiteral (printSelect (helperSelect (helperDefinition HelperIsXsdPattern))) ]

covering
main : IO ()
main = putStrLn (printJson (JObject
  [ ("setup", JArray (map JString setup))
  , ("sql", JString ("SELECT " ++ printQual helper ++ "($1)")) ]))
