||| The helper probes: every scalar function whose SQL calls an installed helper (Scalar.Helpers) or states what a helper
||| once did inline (collapse, utf16Length, allen, wall), as one JSON text on stdout, which
||| test/pg/frame/helpers.test.ts runs on stock PostgreSQL 19.0 against TypeScript's own statement of each function over
||| generated values: `idris2 --build grizzle-helper-probes.ipkg && build/exec/grizzle-helper-probes`. Its setup installs
||| the internals schema, an enumeration's domain over its codes and every helper (from its one definition); each case
||| is a name, its argument types and the SELECT of the function over parameters cast to them, its answer read as text
||| that no session setting changes (an instant as timestamptz_send's hex).
module HelperProbes

import Data.List
import Data.List1
import Data.Vect
import Data.Fin
import Data.String
import Decidable.Equality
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
rootName = case identName "helpers" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "helpers is a user name")

kindName : IdentName
kindName = case identName "Kind" of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash "Kind is a user name")

||| Every named type is the one enumeration's domain over its codes, `helpers.Kind`.
names : SqlNames
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing)

kind : QualName
kind = MkQualName (MkSchemaName "helpers") (userNameLit "Kind")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rootName : UserName
rootName = case userName "helpers" of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash "helpers is a user name")

kindName : UserName
kindName = case userName "Kind" of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash "Kind is a user name")

||| Every named type is the one enumeration's domain over its codes, `helpers.Kind`.
names : SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing) InStatement

kind : QualName
kind = MkQualName (MkSchemaName "helpers") "Kind"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing)

kind : QualName
kind = MkQualName (MkSchemaName "helpers") "Kind"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The probes' roster: one enumeration, `helpers.Kind`, unordered.
R : Roster
R = MkRoster (MkCounts 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Unordered 0] [] [] []

kindSlot : Slot R KEnum
kindSlot = MkSlot FZ

speller : RosterSpell R
speller = MkRosterSpell (\_ => kind) (\_ => Unordered)

||| How a case's answer is read back as text.
data Reading = AsText | AsInstant | AsCodes

||| A case: its name, its argument types (as the test names them, then as SQL casts them), the function, and its
||| answer's reading.
record Case where
  constructor MkCase
  name : String
  types : List (String, SqlType)
  fn : ScalarFn R
  reading : Reading

text : (String, SqlType)
text = ("text", TyBuiltin TText)

int4 : (String, SqlType)
int4 = ("int4", TyBuiltin TInt4)

int8 : (String, SqlType)
int8 = ("int8", TyBuiltin TInt8)

instant : (String, SqlType)
instant = ("timestamptz", TyBuiltin TTimestamptz)

set : (String, SqlType)
set = ("set", sqlTypeOf speller names (TySet kindSlot))

shard : Bits32 -> Case
shard n = case decEq (1 <= n && n <= 2147483647) True of
  Yes ok => MkCase ("shard" ++ show n) [("bytea", TyBuiltin TBytea)] (FnShard n ok (SendBytea ::: [])) AsText
  No _ => assert_total (idris_crash "a probe's shard count is 1 ... 2147483647")

allen : String -> RangeBase -> Case
allen n b =
  let t = (n, TyBuiltin (rangeBuiltin b)) in
  MkCase ("allen-" ++ n) [t, int4, t] (FnRange Allen (RangeBuiltin b)) AsText

cases : List Case
cases =
  [ MkCase "collapse" [text] (FnText Collapse) AsText
  , MkCase "utf16Length" [text] (FnText Utf16Length) AsText
  , MkCase "cutBefore" [text, text] (FnText CutBefore) AsText
  , MkCase "cutFrom" [text, text] (FnText CutFrom) AsText
  , allen "int4range" RangeInt4
  , allen "numrange" RangeNumeric
  , MkCase "wall" [instant] (FnTime Wall) AsInstant
  , MkCase "plusMillis" [instant, int8] (FnTime PlusMillis) AsInstant
  , MkCase "utcHour" [instant] (FnTime UtcHour) AsText
  , MkCase "union" [set, set] (FnSet Union kindSlot) AsCodes
  , MkCase "intersection" [set, set] (FnSet Intersection kindSlot) AsCodes
  , MkCase "difference" [set, set] (FnSet Difference kindSlot) AsCodes
  , shard 1, shard 2, shard 7, shard 1000, shard 2147483647 ]

-- An answer read as text no setting changes.
read : {0 n : Nat} -> Reading -> SqlExpr n NotNull -> SqlExpr n NotNull
read AsText e = ECast e (TyBuiltin TText)
read AsInstant e = EFnCall (Catalog FnEncode) [EFnCall (Catalog FnTimestamptzSend) [e], ELit (LitText (pgText "hex"))]
read AsCodes e = ECast (ECast e (TyArray (TyBuiltin TInt2))) (TyBuiltin TText)

||| The case's SELECT over parameters $1..$n, each cast to its type.
caseSql : Case -> String
caseSql c = over (length c.types)
  where
    fins : (n : Nat) -> List (Fin n)
    fins Z = []
    fins (S k) = FZ :: map FS (fins k)
    over : (n : Nat) -> String
    over n =
      let args : List (SqlExpr n NotNull)
          args = map (\(i, (_, t)) => ECast (EParam i) t) (zip (fins n) c.types) in
      case toVect (fnArity c.fn) args of
        Just v => case scalarSql speller names c.fn v of
          Done e => "SELECT " ++ printExpr (read c.reading e)
          _ => assert_total (idris_crash "a helper probe reads no codebook")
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
  ++ map helperDdl (helpersOf (map (.fn) cases))

covering
main : IO ()
main = putStrLn (printJson (JObject
  [ ("setup", JArray (map JString setup))
  , ("cases", JArray (map (\c => JObject [ ("name", JString c.name), ("types", JArray (map (JString . fst) c.types))
                                          , ("sql", JString (caseSql c)) ]) cases)) ]))
