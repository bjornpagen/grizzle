||| The digest probes as one JSON text on stdout: HMAC-SHA256 (Scalar.Sql's hmacSql), which test/pg/frame/hmac.test.ts
||| runs on stock PostgreSQL 19.0 against RFC 4231's vectors and Node's createHmac, one case per input type of key and
||| message, each a SELECT of the HMAC of `$1` and `$2` as hex; and the sum-digest probes (Scalar.Sql's image of
||| FnSumDigest, Scalar.Image's table), which test/pg/frame/sum-digest.test.ts runs on stock PostgreSQL 19.0 against the identity image grizzle v1's
||| Variant.digest computed, written there from v1's table: `idris2 --build grizzle-digest-probes.ipkg &&
||| build/exec/grizzle-digest-probes`. Its setup installs what the image calls (the utf8_bytes helper from
||| Scalar.Helpers) and a sum laid out as Logical.SumCell lays one out: its tags enumeration's and a field enumeration's
||| domains over their codes, each arm's composite, the cell's composite (`c_0` the tag, then one array per arm with
||| fields). Each case is one arm: its handle, its fields' types and the SELECT of the digest of the cell holding that arm,
||| its fields `$1 .. $n` cast to their types. The codebook gives each handle a code unlike its position (an arm's from
||| 40 down, a colour's 7, 3, 11), so an image that read codes for handles would not be v1's.
module DigestProbes

import Data.List
import Data.List1
import Data.Vect
import Data.Fin
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Image
import Grizzle.Scalar.Sql
import Grizzle.Refusal
import Grizzle.Scalar.Helpers
import Grizzle.Schema.Names

%default total

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
user : String -> IdentName
user s = case identName s of
  IsIdentName u => u
  NotIdentName _ => assert_total (idris_crash (s ++ " is a user name"))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
user : String -> UserName
user s = case userName s of
  IsUserName u => u
  NotUserName _ _ => assert_total (idris_crash (s ++ " is a user name"))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

nm : String -> Name
nm s = case mkName s of
  IsName n => n
  EmptyName => assert_total (idris_crash "a probe's name is not empty")

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
rootName : IdentName
=======
rootName : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
rootName : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
rootName = user "images"

schemaName : SchemaName
schemaName = MkSchemaName "images"

||| A declared type of the probes' schema, `images."<name>"`.
declared : String -> QualIdent
declared n = spellIn (UserSchema rootName) (UserRelation (user n))

||| The roster: two enumerations, the sum's tags (`Tag`) and a field's (`Colour`), and one sum (`Value`).
R : Roster
R = MkRoster (MkCounts 0 0 2 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Unordered 9, MkEnumMeta Unordered 2] [9] [] []

tagSlot : Slot R KEnum
tagSlot = MkSlot FZ

colourSlot : Slot R KEnum
colourSlot = MkSlot (FS FZ)

valueSlot : Slot R KSum
valueSlot = MkSlot FZ

speller : RosterSpell R
speller = MkRosterSpell slotName (\_ => Unordered)
  where
    slotName : {k : SlotKind} -> Slot R k -> QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    slotName {k = KEnum} (MkSlot FZ) = MkQualName schemaName (userNameLit "Tag")
    slotName {k = KEnum} _ = MkQualName schemaName (userNameLit "Colour")
    slotName _ = MkQualName schemaName (userNameLit "Value")
=======
    slotName {k = KEnum} (MkSlot FZ) = MkQualName schemaName "Tag"
    slotName {k = KEnum} _ = MkQualName schemaName "Colour"
    slotName _ = MkQualName schemaName "Value"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    slotName {k = KEnum} (MkSlot FZ) = MkQualName schemaName "Tag"
    slotName {k = KEnum} _ = MkQualName schemaName "Colour"
    slotName _ = MkQualName schemaName "Value"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

colours : NonEmpty Name
colours = MkNonEmpty (nm "red") [nm "green", nm "blue"]

||| Each arm: its handle and its fields, each its image and its SQL type.
arms : List (String, List (ImagePart R, SqlType))
arms =
  [ ("boolean", [(ImageBool, TyBuiltin TBool)])
  , ("integers", [(ImageInt2, TyBuiltin TInt2), (ImageInt4, TyBuiltin TInt4), (ImageInt8, TyBuiltin TInt8)])
  , ("floats", [(ImageFloat8, TyBuiltin TFloat8), (ImageFloat4, TyBuiltin TFloat4)])
  , ("numbers", [(ImageNumeric, TyBuiltin TNumeric), (ImageNumeric, TyNumeric 12 4)])
  , ("texts", [(ImageText, TyBuiltin TText), (ImageSha256, TyBuiltin TBytea)])
  , ("ids", [(ImageUuid, TyBuiltin TUuid), (ImageDate, TyBuiltin TDate)])
  , ("nets", [(ImageInet, TyBuiltin TInet), (ImageCidr, TyBuiltin TCidr)])
  , ("colours", [(ImageHandle colourSlot colours, TyNamed (declared "Colour")), (ImageMembers colourSlot colours, TyArray (TyNamed (declared "Colour")))])
  , ("empty", []) ]

||| The type names the test generates values of, by image.
partName : ImagePart R -> String
partName ImageBool = "bool"
partName ImageInt2 = "int2"
partName ImageInt4 = "int4"
partName ImageInt8 = "int8"
partName ImageFloat4 = "float4"
partName ImageFloat8 = "float8"
partName ImageNumeric = "numeric"
partName ImageText = "text"
partName ImageSha256 = "sha256"
partName ImageUuid = "uuid"
partName ImageDate = "date"
partName ImageInet = "inet"
partName ImageCidr = "cidr"
partName (ImageHandle _ _) = "colour"
partName (ImageMembers _ _) = "colours"

||| The codebook: an arm's code from 40 down in declared order, a colour's 7, 3, 11.
armCode : String -> Lookup Nat
armCode h = go 40 (map fst arms)
  where
    go : Nat -> List String -> Lookup Nat
    go _ [] = Missing
    go c (x :: xs) = if x == h then Found c else go (pred c) xs

colourCode : String -> Lookup Nat
colourCode "red" = Found 7
colourCode "green" = Found 3
colourCode "blue" = Found 11
colourCode _ = Missing

names : SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
names = MkSqlNames rootName (\q => declared q.name.userNameText) (\q, h => if q.name.userNameText == "Tag" then armCode h else colourCode h)
=======
names = MkSqlNames rootName (\q => declared q.name) (\q, h => if q.name == "Tag" then armCode h else colourCode h) InStatement
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
names = MkSqlNames rootName (\q => declared q.name) (\q, h => if q.name == "Tag" then armCode h else colourCode h)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

image : SumImage R
image = case map arm arms of
  (a :: as) => MkSumImage valueSlot tagSlot (MkNonEmpty a as)
  [] => assert_total (idris_crash "the probes declare arms")
  where
    arm : (String, List (ImagePart R, SqlType)) -> ArmImage R
    arm (h, fs) = MkArmImage (nm h) (map fst fs)

||| The arms with fields, each its slot from 1 and its composite's name.
fielded : List (Nat, String, List (ImagePart R, SqlType))
fielded = go 1 arms
  where
    go : Nat -> List (String, List (ImagePart R, SqlType)) -> List (Nat, String, List (ImagePart R, SqlType))
    go _ [] = []
    go k ((_, []) :: xs) = go k xs
    go k ((h, fs) :: xs) = (k, h, fs) :: go (S k) xs

col : Nat -> String
col i = printIdent (spell (FenceColumn (cast i)))

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go i (x :: xs) = (i, x) :: go (S i) xs

composite : String -> QualIdent
composite h = declared ("Arm_" ++ h)

||| The cell holding arm `h`, its fields `$1 .. $n`: `ROW(<code>::Tag, <its array of one element, every other '{}'>)::Value`.
cellSql : String -> String
cellSql h =
  "ROW(" ++ joinBy ", " (tag :: map slot fielded) ++ ")::" ++ printQual (declared "Value")
  where
    tag : String
    tag = case armCode h of
      Found c => show c ++ "::int2::" ++ printQual (declared "Tag")
      Missing => assert_total (idris_crash "every arm holds a code")
    params : List (Nat, (ImagePart R, SqlType)) -> String
    params fs = joinBy ", " (map (\(i, (_, t)) => "$" ++ show (S i) ++ "::" ++ printType t) fs)
    slot : (Nat, String, List (ImagePart R, SqlType)) -> String
    slot (_, a, fs) =
      if a == h then "ARRAY[ROW(" ++ params (indexed fs) ++ ")::" ++ printQual (composite a) ++ "]"
        else "ARRAY[]::" ++ printQual (composite a) ++ "[]"

||| The digest of the cell of arm `h`, as hex.
caseSql : String -> String
caseSql h =
  let v = spell (Variable 1) in
  case scalarSql {ar = 0} speller names (FnSumDigest image) [EUnqualCol v] of
    Done e => "SELECT pg_catalog.encode(" ++ printExpr e ++ ", 'hex') FROM (SELECT " ++ cellSql h ++ " AS " ++ printIdent v ++ ") AS probe"
    _ => assert_total (idris_crash "the probes' codebook holds every handle")

helperDdl : HelperDef -> String
helperDdl d =
  "CREATE FUNCTION " ++ printQual (helperName names d.helper) ++ "(" ++ joinBy ", " (toList (map printType d.params)) ++ ") RETURNS "
    ++ printType d.result ++ " LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS " ++ printTextLiteral (printSelect (helperSelect d))

setup : List String
setup =
  [ "CREATE SCHEMA " ++ printIdent (spell (InternalsSchema rootName))
  , "CREATE SCHEMA " ++ printIdent (spell (UserSchema rootName))
  , "CREATE DOMAIN " ++ printQual (declared "Tag") ++ " AS int2"
  , "CREATE DOMAIN " ++ printQual (declared "Colour") ++ " AS int2" ]
  ++ map (\(_, h, fs) => "CREATE TYPE " ++ printQual (composite h) ++ " AS ("
            ++ joinBy ", " (map (\(i, (_, t)) => col i ++ " " ++ printType t) (indexed fs)) ++ ")") fielded
  ++ [ "CREATE TYPE " ++ printQual (declared "Value") ++ " AS (" ++ joinBy ", " ((col 0 ++ " " ++ printQual (declared "Tag"))
         :: map (\(k, h, _) => col k ++ " " ++ printQual (composite h) ++ "[]") fielded) ++ ")" ]
  ++ map helperDdl (helpersOf [FnSumDigest image, FnHmacSha256 HmacText HmacText])

codebook : Json
codebook = JObject (map (\h => (h, JInt (case colourCode h of { Found c => natToInteger c; Missing => 0 })))
  ["red", "green", "blue"])

hmacInputs : List HmacInput
hmacInputs = [HmacBytea, HmacSha256, HmacText]

inputName : HmacInput -> String
inputName HmacBytea = "bytea"
inputName HmacSha256 = "sha256"
inputName HmacText = "text"

inputSql : HmacInput -> SqlType
inputSql HmacText = TyBuiltin TText
inputSql _ = TyBuiltin TBytea

||| The HMAC of $1 and $2, each cast to its input's type, as hex.
hmacCase : HmacInput -> HmacInput -> Json
hmacCase k m =
  let args : Vect 2 (SqlExpr 2 NotNull)
      args = [ECast (EParam FZ) (inputSql k), ECast (EParam (FS FZ)) (inputSql m)] in
  case scalarSql speller names (FnHmacSha256 k m) args of
    Done e => JObject [("key", JString (inputName k)), ("message", JString (inputName m)), ("sql", JString ("SELECT pg_catalog.encode(" ++ printExpr e ++ ", 'hex')"))]
    _ => assert_total (idris_crash "an HMAC reads no codebook")

covering
main : IO ()
main = putStrLn (printJson (JObject
  [ ("setup", JArray (map JString setup))
  , ("hmac", JArray (concatMap (\k => map (hmacCase k) hmacInputs) hmacInputs))
  , ("colours", codebook)
  , ("cases", JArray (map (\(h, fs) => JObject [("arm", JString h), ("types", JArray (map (JString . partName . fst) fs)), ("sql", JString (caseSql h))]) arms)) ]))
