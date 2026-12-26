||| The digest probes as one JSON text on stdout: HMAC-SHA256 (Scalar.Sql's hmacSql), which test/pg/frame/hmac.test.ts
||| runs on stock PostgreSQL 19.0 against RFC 4231's vectors and Node's createHmac, one case per input type of key and
||| message, each a SELECT of the HMAC of `$1` and `$2` as hex; and the sum-digest probes (Scalar.Sql's image of
||| FnSumDigest, Scalar.Image's table), which test/pg/frame/sum-digest.test.ts runs on stock PostgreSQL 19.0 against the identity image grizzle v1's
||| Variant.digest computed, written there from v1's table. Run `../build/tools/grizzle-digest-probes`.
||| Its setup installs what the image calls (the utf8_bytes helper from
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
import System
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

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s = MkName s ok

rootName : IdentName
rootName = identLit (userNameLit "images")

schemaName : SchemaName
schemaName = MkSchemaName "images"

valueIdent : IdentName
valueIdent = identLit (userNameLit "Value")

||| A declared type of the probes' schema, `images."<name>"`.
declaredIdent : IdentName -> QualIdent
declaredIdent n = spellIn (UserSchema rootName) (UserRelation n)

declared : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> {auto 0 fitsOk : fits (userNameLit n) = True} -> QualIdent
declared n = declaredIdent (identLit (userNameLit n))

||| The roster: two enumerations, the sum's tags (`Tag`) and a field's (`Colour`), and one sum (`Value`).
R : Roster
R = MkRoster (MkCounts 0 0 2 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0) [MkEnumMeta Unordered 10, MkEnumMeta Unordered 3] [9] [] [] []

tagSlot : Slot R KEnum
tagSlot = MkSlot FZ

colourSlot : Slot R KEnum
colourSlot = MkSlot (FS FZ)

valueSlot : Slot R KSum
valueSlot = MkSlot FZ

speller : RosterSpell R
speller = MkRosterSpell slotName (\_ => Unordered) (\_ => Unordered)
  where
    slotName : {k : SlotKind} -> Slot R k -> QualName
    slotName {k = KEnum} (MkSlot FZ) = MkQualName schemaName (userNameLit "Tag")
    slotName {k = KEnum} _ = MkQualName schemaName (userNameLit "Colour")
    slotName _ = MkQualName schemaName (userNameLit "Value")

colours : NonEmpty Name
colours = MkNonEmpty (nm "red") [nm "green", nm "blue"]

record ArmSpec where
  constructor MkArmSpec
  handle : Name
  compositeName : IdentName
  code : Nat
  fields : List (ImagePart R, SqlType)

||| Each arm: its handle, composite name, code (from 40 down), and fields, each its image and its SQL type.
arms : NonEmpty ArmSpec
arms = MkNonEmpty
  (MkArmSpec (nm "boolean") (identLit (userNameLit "Arm_boolean")) 40 [(ImageBool, TyBuiltin TBool)])
  [ MkArmSpec (nm "integers") (identLit (userNameLit "Arm_integers")) 39 [(ImageInt2, TyBuiltin TInt2), (ImageInt4, TyBuiltin TInt4), (ImageInt8, TyBuiltin TInt8)]
  , MkArmSpec (nm "floats") (identLit (userNameLit "Arm_floats")) 38 [(ImageFloat8, TyBuiltin TFloat8), (ImageFloat4, TyBuiltin TFloat4)]
  , MkArmSpec (nm "numbers") (identLit (userNameLit "Arm_numbers")) 37 [(ImageNumeric, TyBuiltin TNumeric), (ImageNumeric, TyNumeric 12 4)]
  , MkArmSpec (nm "texts") (identLit (userNameLit "Arm_texts")) 36 [(ImageText, TyBuiltin TText), (ImageSha256, TyBuiltin TBytea)]
  , MkArmSpec (nm "ids") (identLit (userNameLit "Arm_ids")) 35 [(ImageUuid, TyBuiltin TUuid), (ImageDate, TyBuiltin TDate)]
  , MkArmSpec (nm "nets") (identLit (userNameLit "Arm_nets")) 34 [(ImageInet, TyBuiltin TInet), (ImageCidr, TyBuiltin TCidr)]
  , MkArmSpec (nm "colours") (identLit (userNameLit "Arm_colours")) 33 [(ImageHandle colourSlot colours, TyNamed (declared "Colour")), (ImageMembers colourSlot colours, TyArray (TyNamed (declared "Colour")))]
  , MkArmSpec (nm "empty") (identLit (userNameLit "Arm_empty")) 32 [] ]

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
armCode h = mapLookup (.code) (findFirst (\a => a.handle.text == h) (neToList arms))

colourCode : String -> Lookup Nat
colourCode "red" = Found 7
colourCode "green" = Found 3
colourCode "blue" = Found 11
colourCode _ = Missing

names : SqlNames
names = MkSqlNames rootName
          (\q => case userIdent q.name of { IsIdentName u => declaredIdent u; NotIdentName _ => declaredIdent valueIdent })
          (\q, h => if q.name.userNameText == "Tag" then armCode h else colourCode h)
          (\_ => Missing)
          (\_, _ => Missing)
          InStatement

image : SumImage R
image = MkSumImage valueSlot tagSlot (neMap (\a => MkArmImage a.handle (map fst a.fields)) arms)

||| The arms with fields, each its slot from 1 and its specification.
fielded : List (Nat, ArmSpec)
fielded = go 1 (neToList arms)
  where
    go : Nat -> List ArmSpec -> List (Nat, ArmSpec)
    go _ [] = []
    go k (a :: xs) = case a.fields of
      [] => go k xs
      (_ :: _) => (k, a) :: go (S k) xs

col : Nat -> String
col i = printIdent (spell (FenceColumn (cast i)))

indexed : List a -> List (Nat, a)
indexed = go 0
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go i (x :: xs) = (i, x) :: go (S i) xs

composite : ArmSpec -> QualIdent
composite a = declaredIdent a.compositeName

||| The cell holding arm `a`, its fields `$1 .. $n`: `ROW(<code>::Tag, <its array of one element, every other '{}'>)::Value`.
cellSql : ArmSpec -> String
cellSql a =
  "ROW(" ++ joinBy ", " (tag :: map slot fielded) ++ ")::" ++ printQual (declared "Value")
  where
    tag : String
    tag = show a.code ++ "::int2::" ++ printQual (declared "Tag")
    params : List (Nat, (ImagePart R, SqlType)) -> String
    params fs = joinBy ", " (map (\(i, (_, t)) => "$" ++ show (S i) ++ "::" ++ printType t) fs)
    slot : (Nat, ArmSpec) -> String
    slot (_, b) =
      if b.handle.text == a.handle.text then "ARRAY[ROW(" ++ params (indexed b.fields) ++ ")::" ++ printQual (composite b) ++ "]"
        else "ARRAY[]::" ++ printQual (composite b) ++ "[]"

||| The digest of the cell of arm `a`, as hex.
caseSql : ArmSpec -> Either String String
caseSql a =
  let v = spell (Variable 1) in
  case scalarSql {ar = 0} speller names (FnSumDigest image) [EUnqualCol v] of
    Done e => Right ("SELECT pg_catalog.encode(" ++ printExpr e ++ ", 'hex') FROM (SELECT " ++ cellSql a ++ " AS " ++ printIdent v ++ ") AS probe")
    _ => Left "the probes' codebook holds every handle"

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
  ++ map (\(_, a) => "CREATE TYPE " ++ printQual (composite a) ++ " AS ("
            ++ joinBy ", " (map (\(i, (_, t)) => col i ++ " " ++ printType t) (indexed a.fields)) ++ ")") fielded
  ++ [ "CREATE TYPE " ++ printQual (declared "Value") ++ " AS (" ++ joinBy ", " ((col 0 ++ " " ++ printQual (declared "Tag"))
         :: map (\(k, a) => col k ++ " " ++ printQual (composite a) ++ "[]") fielded) ++ ")" ]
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
hmacCase : HmacInput -> HmacInput -> Either String Json
hmacCase k m =
  let args : Vect 2 (SqlExpr 2 NotNull)
      args = [ECast (EParam FZ) (inputSql k), ECast (EParam (FS FZ)) (inputSql m)] in
  case scalarSql speller names (FnHmacSha256 k m) args of
    Done e => Right (JObject [("key", JString (inputName k)), ("message", JString (inputName m)), ("sql", JString ("SELECT pg_catalog.encode(" ++ printExpr e ++ ", 'hex')"))])
    _ => Left "an HMAC reads no codebook"

buildProbes : Either String Json
buildProbes = do
  hmacs <- traverse (\(k, m) => hmacCase k m) [ (k, m) | k <- hmacInputs, m <- hmacInputs ]
  armCases <- traverse (\a => map (\sql => JObject [("arm", JString a.handle.text), ("types", JArray (map (JString . partName . fst) a.fields)), ("sql", JString sql)]) (caseSql a)) (neToList arms)
  Right (JObject
    [ ("setup", JArray (map JString setup))
    , ("hmac", JArray hmacs)
    , ("colours", codebook)
    , ("cases", JArray armCases) ])

covering
main : IO ()
main = case buildProbes of
  Right j => putStrLn (printJson j)
  Left err => die err
