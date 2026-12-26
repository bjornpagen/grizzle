||| The helper probes: every scalar function whose SQL calls an installed helper (Scalar.Helpers) or states what a helper
||| once did inline (collapse, utf16Length, allen, wall), as one JSON text on stdout, which
||| test/pg/frame/helpers.test.ts runs on stock PostgreSQL 19.0 against TypeScript's own statement of each function over
||| generated values: `../build/tools/grizzle-helper-probes`. Its setup installs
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
import System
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

rootName : IdentName
rootName = identLit (userNameLit "helpers")

kindName : IdentName
kindName = identLit (userNameLit "Kind")

||| Every named type is the one enumeration's domain over its codes, `helpers.Kind`.
names : SqlNames
names = MkSqlNames rootName (\_ => spellIn (UserSchema rootName) (UserRelation kindName)) (\_, _ => Missing) (\_ => Missing) (\_, _ => Missing) InStatement

kind : QualName
kind = MkQualName (MkSchemaName "helpers") (userNameLit "Kind")

||| The probes' roster: one enumeration, `helpers.Kind`, unordered.
R : Roster
R = MkRoster (MkCounts 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Unordered 0] [] [] [] []

kindSlot : Slot R KEnum
kindSlot = MkSlot FZ

speller : RosterSpell R
speller = MkRosterSpell (\_ => kind) (\_ => Unordered) (\_ => Unordered)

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

shard : (n : Bits32) -> {auto 0 ok : (1 <= n && n <= 2147483647) = True} -> Case
shard n = MkCase ("shard" ++ show n) [("bytea", TyBuiltin TBytea)] (FnShard n ok (SendBytea ::: [])) AsText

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
caseSql : Case -> Either String String
caseSql c = over (length c.types)
  where
    fins : (n : Nat) -> List (Fin n)
    fins Z = []
    fins (S k) = FZ :: map FS (fins k)
    over : (n : Nat) -> Either String String
    over n =
      let args : List (SqlExpr n NotNull)
          args = map (\(i, (_, t)) => ECast (EParam i) t) (zip (fins n) c.types) in
      case toVect (fnArity c.fn) args of
        Just v => case scalarSql speller names c.fn v of
          Done e => Right ("SELECT " ++ printExpr (read c.reading e))
          _ => Left "a helper probe reads no codebook"
        Nothing => Left "a case's arity is its types'"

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
main = case traverse (\c => map (\sql => JObject [ ("name", JString c.name), ("types", JArray (map (JString . fst) c.types)), ("sql", JString sql) ]) (caseSql c)) cases of
  Right cs => putStrLn (printJson (JObject [ ("setup", JArray (map JString setup)), ("cases", JArray cs) ]))
  Left err => die err
