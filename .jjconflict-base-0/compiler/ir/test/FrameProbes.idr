||| The framed-digest probes (Scalar.Sql's framedSha256 over Scalar.Send's binary forms) as one JSON text on stdout,
||| which test/pg/frame/frame.test.ts runs on stock PostgreSQL 19.0 against packages/text's `framed` and sha256 over the
||| same values: `idris2 --build grizzle-frame-probes.ipkg && build/exec/grizzle-frame-probes`. Its setup installs
||| what a digest calls (the internals schema, the utf8_bytes helper from Scalar.Helpers, an enumeration's domain over
||| its codes); each case is one list of argument types and the SELECT of their digest, every parameter cast to its
||| type, its value in hex.
module FrameProbes

import Data.List
import Data.List1
import Data.Vect
import Data.Fin
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Send
import Grizzle.Scalar.Sql
import Grizzle.Refusal
import Grizzle.Scalar.Helpers
import Grizzle.Schema.Names

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rootName : IdentName
rootName = case identName "frames" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "frames is a user name")

kindName : IdentName
kindName = case identName "Kind" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "Kind is a user name")

||| Every named type is the one enumeration's domain over its codes, `frames.Kind`.
names : SqlNames
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing)

kind : QualName
kind = MkQualName (MkSchemaName "frames") (userNameLit "Kind")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rootName : UserName
rootName = case userName "frames" of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash "frames is a user name")

kindName : UserName
kindName = case userName "Kind" of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash "Kind is a user name")

||| Every named type is the one enumeration's domain over its codes, `frames.Kind`.
names : SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing) InStatement

kind : QualName
kind = MkQualName (MkSchemaName "frames") "Kind"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing)

kind : QualName
kind = MkQualName (MkSchemaName "frames") "Kind"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The probes' roster: one enumeration, `frames.Kind`, unordered.
R : Roster
R = MkRoster (MkCounts 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Unordered 0] [] [] []

||| The enumeration's slot.
kindSlot : Slot R KEnum
kindSlot = MkSlot FZ

||| Every slot is `frames.Kind`, the one declaration.
speller : RosterSpell R
speller = MkRosterSpell (\_ => kind) (\_ => Unordered)

||| The argument types each case digests: every send type, alone and beside others, so a frame's length is held at
||| each width.
cases : List (List1 (SendTy R))
cases =
  [ SendText ::: [], SendBytea ::: [], SendSha256 ::: [], SendBool ::: [], SendInt2 ::: [], SendInt4 ::: [], SendInt8 ::: []
  , SendNatural ::: [], SendNumeric NumericAny ::: [], SendUuid ::: [], SendDate ::: [], SendTimestamp ::: []
  , SendEnum kindSlot ::: []
  , SendText ::: [SendText], SendEnum kindSlot ::: [SendText], SendSha256 ::: [SendEnum kindSlot, SendNatural]
  , SendText ::: [SendInt8, SendBytea, SendTimestamp, SendNumeric NumericAny, SendBool] ]

||| A type as the probes name it to the test.
typeName : SendTy R -> String
typeName SendText = "text"
typeName SendBytea = "bytea"
typeName SendSha256 = "sha256"
typeName SendBool = "bool"
typeName SendInt2 = "int2"
typeName SendInt4 = "int4"
typeName SendInt8 = "int8"
typeName SendNatural = "natural"
typeName (SendNumeric _) = "numeric"
typeName SendUuid = "uuid"
typeName SendDate = "date"
typeName SendTimestamp = "timestamptz"
typeName (SendEnum _) = "enum"

||| The digest's SELECT over parameters $1..$n, each cast to its type: its value as hex.
caseSql : List1 (SendTy R) -> String
caseSql ts = over (length (forget ts))
  where
    -- $1 .. $n, in order.
    fins : (n : Nat) -> List (Fin n)
    fins Z = []
    fins (S k) = FZ :: map FS (fins k)
    over : (n : Nat) -> String
    over n =
      let args : List (SqlExpr n NotNull)
          args = map (\(i, t) => ECast (EParam i) (sqlTypeOf speller names (sendScalar t))) (zip (fins n) (forget ts))
          f = FnFramedSha256 ts in
      case toVect (fnArity f) args of
        Just v => case scalarSql speller names f v of
          Done e => "SELECT pg_catalog.encode(" ++ printExpr e ++ ", 'hex')"
          _ => assert_total (idris_crash "a frame reads no codebook")
        Nothing => assert_total (idris_crash "a case's arity is its types'")

||| The installed helper's CREATE FUNCTION, from its one definition (Scalar.Helpers).
helperDdl : HelperDef -> String
helperDdl d =
  "CREATE FUNCTION " ++ printQual (helperName names d.helper) ++ "(" ++ joinBy ", " (toList (map printType d.params)) ++ ") RETURNS "
    ++ printType d.result ++ " LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS " ++ printTextLiteral (printSelect (helperSelect d))

setup : List String
setup =
  [ "CREATE SCHEMA " ++ printIdent (spell (InternalsSchema rootName))
  , "CREATE SCHEMA " ++ printIdent (spell (UserSchema rootName))
  , "CREATE DOMAIN " ++ printQual (spellIn (UserSchema rootName) (UserRelation kindName)) ++ " AS int2" ]
  ++ map helperDdl (helpersOf (map FnFramedSha256 cases))

covering
main : IO ()
main = putStrLn (printJson (JObject
  [ ("setup", JArray (map JString setup))
  , ("cases", JArray (map (\ts => JObject [("types", JArray (map (JString . typeName) (forget ts))), ("sql", JString (caseSql ts))]) cases)) ]))
