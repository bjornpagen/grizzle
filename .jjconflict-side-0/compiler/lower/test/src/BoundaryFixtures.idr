||| Lane BOUNDARY: the generated modules the real emitters (Emit.Js, Emit.Dts) print for the boundary's cases, and the
||| runtime surface (Emit.Runtime's `allMembers`), as golden files the TypeScript side checks as an external consumer of
||| the packed package (scripts/boundary.ts: tsc over the `.g.ts`, its declarations and its stripped text held to the
||| `.g.d.ts` and the `.g.js`, then the `.g.js` run under the hardened Node flags, every surface entry a member of its
||| arity). `build/exec/grizzle-lower-fixtures` checks the goldens (in compiler/lower/test); `… write` rewrites them.
|||
||| The cases: a nested result (a composite and an array of composites in a row), a positioned page, an array of
||| one-byte texts (each element's bound checked), a sum in the input and the output, a write that refuses by
||| SQLSTATE and constraint, and a login whose two roles decode different claims. An endpoint (Emit.Http) needs an
||| EndpointProof, which only Access.Endpoint constructs and nothing constructs yet, so no endpoint is printed here.
module BoundaryFixtures

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
import Data.List1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.Vect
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
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Runtime
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Emit.Dts
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Emit.Admin
import Grizzle.Emit.Dts
import Grizzle.Program
import Data.Fin
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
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

%default total

------------------------------------------------------------------------------------------------------------------------
-- Pieces

ir : Digest
ir = sha256 emptyBytes

path : DeclKind -> String -> DeclPath
path k n = MkDeclPath k (MkQualName (MkSchemaName "qti") n)

text : Bits64 -> Wire
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
text n = Text (MkTextFacts n CheckNfc)
=======
text n = Text (MkTextFacts n CheckNfc PlainText)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
text n = Text (MkTextFacts n CheckNfc PlainText)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
text n = Text (MkTextFacts n CheckNfc PlainText)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
text n = Text (MkTextFacts n CheckNfc PlainText)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

column : String -> String -> Json
column n t = JObject [("name", JString n), ("type", JString t)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
statement : String -> String -> List String -> List Json -> Json
statement n sql ps cs =
  JObject [ ("name", JString n), ("text", JString sql), ("advice", JString "")
          , ("params", JArray (map JString ps)), ("columns", JArray cs) ]

prepared : {root : InputRoot} -> String -> List String -> List Json -> List (RootParam root) -> PreparedSpec root
prepared n ps cs = MkPreparedSpec (statement n ("SELECT " ++ n) ps cs)

itemId : DomainRef
itemId = MkDomainRef "qti" "ItemId" (Pattern "^i_[0-9a-z]{1,32}$")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A type of the fixtures' schema `qti` (every name here is an author's name; the goldens pin the spelling).
qtiType : String -> SqlType
qtiType n = case (userName "qti", userName n) of
  (IsUserName s, IsUserName t) => TyNamed (spellIn (UserSchema s) (UserRelation t))
  _ => TyBuiltin TText

||| A staging table of the fixtures' installation `qti`: content-named in its internals schema, as a load's are.
stagingTable : String -> QualIdent
stagingTable n = case userName "qti" of
  IsUserName r => spellIn (InternalsSchema r) (Content StagingTable (contentOf StagingTable (bytesFromUtf8 n)))
  _ => spellIn (Fixed CacheProbeTable) (Fixed CacheProbeTable)

||| A column name (an author's name; the goldens pin its spelling).

ident : String -> SqlIdent
ident n = case userName n of
  IsUserName u => spell (UserColumn u)
  _ => spell (Fixed CacheProbeCount)

tText : SqlType
tText = TyBuiltin TText

tInt8 : SqlType
tInt8 = TyBuiltin TInt8

tNumeric : SqlType
tNumeric = TyBuiltin TNumeric

tTimestamp : SqlType
tTimestamp = TyBuiltin TTimestamptz

col : String -> SqlType -> Column
col = MkColumn

selectOne : {0 ar : Nat} -> SelectStmt ar
selectOne = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset

||| A boundary statement: the opaque statement of `SELECT 1` at its parameter and column types (Program.mkStmt, so its
||| name is the content address of what it holds); the boundary exercises its parameters and columns, not its text.
prepared : {root : InputRoot} -> List SqlType -> List Column -> (ms : List InputMember) -> List (RootParam (length ms) root)
        -> Outcome (PreparedSpec NoBodies (length ms) root)
prepared ps cs = preparedOf (mkStmt selectOne (Planned noAdvice ()) (fromList ps) cs)

itemId : DomainRef
itemId = MkDomainRef (MkQualName (MkSchemaName "qti") "ItemId") (Pattern "^i_[0-9a-z]{1,32}$")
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

itemIdWire : Wire
itemIdWire = Domain itemId (text 34)

meta : Wire
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
meta = Record "\"qti\".\"meta\"" [("lang", text 8), ("tags", Array (text 16))]

part : Wire
part = Record "\"qti\".\"part\"" [("n", Scalar WInt4), ("body", Bytea 64)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
meta = Record [("lang", text 8), ("tags", Array (text 16))]

part : Wire
part = Record [("n", Scalar WInt4), ("body", Bytea 64 ContentOpaque)]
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

||| Roles that run a program of a case with no call each (a read, a page).
readers : List String -> TotalMap String ()
readers = foldl (\m, r => insertMap r () m) emptyMap

shape : Wire
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
shape = Sum (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])
=======
shape = Sum ((0, "Circle") ::: [(1, "Square"), (2, "Dot")]) (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
shape = Sum ((0, "Circle") ::: [(1, "Square"), (2, "Dot")]) (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
shape = Sum ((0, "Circle") ::: [(1, "Square"), (2, "Dot")]) (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
shape = Sum ((0, "Circle") ::: [(1, "Square"), (2, "Dot")]) (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The programs

||| A nested result: each row holds a composite and an array of composites, read in result-key order.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
nested : ProgramSpec
nested =
  MkProgramSpec (path DeclQuery "nested") ir "nested" "nested"
    [("org", text 64)]
    [("id", itemIdWire), ("title", text 128), ("meta", meta), ("parts", Array part), ("at", Scalar WTimestamp)]
    Columns 1024
    (ReadCase Many (prepared "s_nested" ["text"]
       [column "id" "\"qti\".\"ItemId\"", column "title" "text", column "meta" "\"qti\".\"meta\""
       , column "parts" "\"qti\".\"part\"[]", column "at" "timestamp"]
       [Member ["org"] (text 64)]))
    (readers ["author", "reader"])

||| A positioned page: a seek on an int8 position from the first position or the cursor's, never OFFSET.
itemsAt : ProgramSpec
itemsAt =
  MkProgramSpec (path DeclQuery "itemsAt") ir "itemsAt" "itemsAt"
    [("org", text 64)]
    [("position", Scalar WInt8), ("title", text 128)]
    Columns 256
    (PageCase (PositionedSpec
       (prepared "s_itemsAt" ["text", "int8", "int8"] [column "position" "int8", column "title" "text"]
          [Member ["org"] (text 64), PositionFrom 1, LimitPlusOne])
       "position" (ScalarOf WInt8) Int8Position))
    (readers ["reader"])

||| A write of an array of one-byte texts (each element checked), refused by its key's SQLSTATE and constraint.
tagItem : ProgramSpec
tagItem =
  MkProgramSpec (path DeclUpdateProgram "tagItem") ir "tagItem" "tagItem"
    [("item", itemIdWire), ("tags", Array (text 1))]
    [("item", itemIdWire), ("tags", Array (text 1))]
    OneRecord 64
    (WriteCase [MkRefusalSpec "23505" "Tag_pkey" "Tag.key" ViolatingFromDetail])
    (singletonMap "author"
       (prepared "s_tagItem" ["\"qti\".\"ItemId\"", "text[]"] [column "tagItem" "\"qti\".\"tagItemRow\""]
          [Member ["item"] itemIdWire, Member ["tags"] (Array (text 1))]))

||| A sum in the input and in the result, and a numeric(5,2) input checked against its typmod, and an
||| integral numeric exact past 2^53 both ways.
measure : ProgramSpec
measure =
  MkProgramSpec (path DeclQuery "measure") ir "measure" "measure"
    [("shape", shape), ("factor", Scalar (WNumeric (NumericFixed 5 2))), ("copies", Scalar (WNumeric NumericIntegral))]
    [("shape", shape), ("area", Scalar (WNumeric NumericAny)), ("copies", Scalar (WNumeric NumericIntegral))]
    Columns 128
    (ReadCase One (prepared "s_measure" ["\"qti\".\"shape\"", "numeric", "numeric"]
       [column "shape" "\"qti\".\"shape\"", column "area" "numeric", column "copies" "numeric"]
       [ Member ["shape"] shape, Member ["factor"] (Scalar (WNumeric (NumericFixed 5 2)))
       , Member ["copies"] (Scalar (WNumeric NumericIntegral)) ]))
    (readers ["reader"])

||| A load: one staging table streamed by COPY, then the apply call.
loadItems : ProgramSpec
loadItems =
  MkProgramSpec (path DeclUpdateProgram "loadItems") ir "loadItems" "loadItems"
    [("items", Array (Record "\"qti\".\"t_items\"" [("id", itemIdWire), ("rank", Scalar WInt8)]))]
    [("loaded", Scalar WInt8)]
    OneRecord 4096
    (LoadCase
       (MkCopySpec "COPY \"qti\".\"t_items\" (\"id\", \"rank\") FROM STDIN (FORMAT binary)"
          (JArray [column "id" "\"qti\".\"ItemId\"", column "rank" "int8"]) ["items"]
          (("id", DomainOf itemId (TextOf (MkTextFacts 34 CheckNfc))) ::: [("rank", ScalarOf WInt8)]) ::: [])
       [])
    (singletonMap "author" (prepared "s_loadItems" [] [column "loadItems" "\"qti\".\"loadItemsRow\""] []))

programs : List ProgramSpec
programs = [nested, itemsAt, tagItem, measure, loadItems]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nested : Outcome (ProgramSpec NoBodies)
nested =
  let input = [FieldInput "org" (text 64)] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "nested") ir "nested" input
      [("id", itemIdWire), ("title", text 128), ("meta", meta), ("parts", Array part), ("at", Scalar WTimestamp)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Columns 1024 (ReadCase Many st []) (readers ["author", "reader"]) Ungated)
=======
      Columns 1024 (ReadCase Many st []) (readers ["author", "reader"]) Ungated Open)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Columns 1024 (ReadCase Many st []) (readers ["author", "reader"]) Ungated Open)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Columns 1024 (ReadCase Many st []) (readers ["author", "reader"]) Ungated Open)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (prepared [tText]
       [col "id" (qtiType "ItemId"), col "title" tText, col "meta" (qtiType "meta")
       , col "parts" (TyArray (qtiType "part")), col "at" tTimestamp]
       input (everyMember input))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A positioned page: a seek on a natural position from the first position or the cursor's, never OFFSET.
=======
||| A positioned page: its rows from the first position or the cursor's, never OFFSET; its next cursor the runtime's.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| A positioned page: its rows from the first position or the cursor's, never OFFSET; its next cursor the runtime's.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A positioned page: its rows from the first position or the cursor's, never OFFSET; its next cursor the runtime's.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
itemsAt : Outcome (ProgramSpec NoBodies)
itemsAt =
  let input = [FieldInput "org" (text 64)] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "itemsAt") ir "itemsAt" input
      [("position", Scalar WNatural), ("title", text 128)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Columns 256 (PageCase (PositionedSpec st "position" (ScalarOf WNatural) NaturalPosition)) (readers ["reader"]) Ungated)
=======
      Columns 256 (PageCase (PositionedSpec st)) (readers ["reader"]) Ungated Open)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Columns 256 (PageCase (PositionedSpec st)) (readers ["reader"]) Ungated Open)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Columns 256 (PageCase (PositionedSpec st)) (readers ["reader"]) Ungated Open)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (prepared [tText, tInt8, tInt8] [col "position" tInt8, col "title" tText]
       input (everyMember input ++ [PositionFrom 1, LimitPlusOne]))

||| A write of an array of one-byte texts (each element checked), refused by its key's SQLSTATE and constraint, and
||| its read-back `tagged`: the item's tags after the write, one row each, which the call's one row answers as an array
||| a column (`o_1`, `o_2`) after the commit mark (`o_0`).
tagItem : Outcome (ProgramSpec NoBodies)
tagItem =
  let input = [FieldInput "item" itemIdWire, FieldInput "tags" (Array (text 1))]
      taggedRow = [("item", itemIdWire), ("tag", text 1)] in
  mapOutcome (\call =>
    MkProgramSpec (path DeclUpdateProgram "tagItem") ir "tagItem" input
      [("tagged", Array (Record taggedRow))]
      Columns 64 (WriteCase [MkRefusalSpec SqlUniqueViolation "Tag__pkey" "Tag.key" (("item", itemIdWire) ::: [("tag", text 1)]) ViolatingFromDetail]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []))
      (singletonMap "author" call) Ungated)
=======
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []) [])
      (singletonMap "author" call) Ungated Open)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []) [])
      (singletonMap "author" call) Ungated Open)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []) [])
      (singletonMap "author" call) Ungated Open)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (prepared [(qtiType "ItemId"), (TyArray tText)]
       [col "o_0" (TyBuiltin TXid8), col "o_1" (TyArray (qtiType "ItemId")), col "o_2" (TyArray tText)] input (everyMember input))

||| A sum in the input and in the result, and a numeric(5,2) input checked against its typmod, and an
||| integral numeric exact past 2^53 both ways.
measure : Outcome (ProgramSpec NoBodies)
measure =
  let input = [ FieldInput "shape" shape, FieldInput "factor" (Scalar (WNumeric (NumericFixed 5 2 Refl)))
              , FieldInput "copies" (Scalar (WNumeric NumericIntegral)) ] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "measure") ir "measure" input
      [("shape", shape), ("area", Scalar (WNumeric NumericAny)), ("copies", Scalar (WNumeric NumericIntegral))]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Columns 128 (ReadCase One st []) (readers ["reader"]) Ungated)
=======
      Columns 128 (ReadCase One st []) (readers ["reader"]) Ungated Open)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Columns 128 (ReadCase One st []) (readers ["reader"]) Ungated Open)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Columns 128 (ReadCase One st []) (readers ["reader"]) Ungated Open)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (prepared [(qtiType "shape"), tNumeric, tNumeric]
       [col "shape" (qtiType "shape"), col "area" tNumeric, col "copies" tNumeric] input (everyMember input))

||| An enumeration's value in the input and the result: its handle on the wire, its enumeration code (a retired code 1 left
||| out) in the statement.
kind : Wire
kind = EnumCodes "\"qti\".\"Kind\"" ((0, "draft") ::: [(2, "published")])

byKind : Outcome (ProgramSpec NoBodies)
byKind =
  let input = [FieldInput "kind" kind] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "byKind") ir "byKind" input [("kind", kind), ("title", text 128)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Columns 128 (ReadCase Many st []) (readers ["reader"]) Ungated)
=======
      Columns 128 (ReadCase Many st []) (readers ["reader"]) Ungated Open)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Columns 128 (ReadCase Many st []) (readers ["reader"]) Ungated Open)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Columns 128 (ReadCase Many st []) (readers ["reader"]) Ungated Open)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (prepared [qtiType "Kind"] [col "kind" (qtiType "Kind"), col "title" tText] input (everyMember input))

||| A load: one stage streamed by COPY from its documents' relation input, a refinement staged at its base, an
||| enumeration at its code and a sum at its tag's code and its arm fields' arrays (Lower.LoadStage's layout), then the
||| apply call, which binds nothing and answers each refused document by position.
loadInput : List InputMember
loadInput = [RowsInput "items" [("id", itemIdWire), ("rank", Scalar WNatural), ("kind", kind), ("shape", shape)]]

loadItems : Outcome (ProgramSpec NoBodies)
loadItems =
  let table = MkStagingTableCopy (stagingTable "items")
                ((spell (Fixed LoadOrdinal), tInt8) ::: [ (spell (Fixed LoadDocument), TyBuiltin TInt4), (spell (Fixed LoadSettled), TyBuiltin TBool)
                , (ident "id", tText), (ident "rank", tInt8), (ident "kind", TyBuiltin TInt2)
                , (spell (FenceColumn 0), TyBuiltin TInt2), (spell (FenceColumn 1), TyArray (TyBuiltin TFloat8)), (spell (FenceColumn 2), TyArray (TyBuiltin TInt4)) ])
      refused = [col "document" (TyBuiltin TInt4), col "pass" (TyBuiltin TInt4), col "sqlstate" tText, col "constraint" tText, col "detail" tText]
  in mapOutcome (\apply => MkProgramSpec (path DeclUpdateProgram "loadItems") ir "loadItems" loadInput
    [("document", Scalar WInt4), ("pass", Scalar WInt4), ("sqlstate", text 5), ("constraint", text 63), ("detail", text 4096)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)])) (singletonMap "author" apply) Ungated)
=======
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)])) (singletonMap "author" apply) Ungated Open)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)])) (singletonMap "author" apply) Ungated Open)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)])) (singletonMap "author" apply) Ungated Open)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       (applyCallOf (mkStmt selectOne (Planned noAdvice ()) [] refused))

programs : Outcome (List (ProgramSpec NoBodies))
programs = gatherAll id [nested, itemsAt, tagItem, measure, byKind, loadItems]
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

------------------------------------------------------------------------------------------------------------------------
-- The login: two roles, each its own claims

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
simple : String -> Json
simple n = statement n ("SELECT " ++ n) [] []

web : LoginSpec
web =
  MkLoginSpec "web" "web"
    (MkLoginData (JInt 1) (JString "f_1") (JString "c_1") (JInt 2) (JInt 1) (JInt 5000)
       (JObject [("sqlstate", JString "GZ001"), ("constraint", JString "grizzle_fence"), ("diagnose", simple "s_diagnose")])
       (JArray [JObject [("constraint", JString "ItemId_check"), ("domain", JString "ItemId")]])
       (simple "s_prologue") (simple "s_handshake")
       (JObject [("read", simple "s_read"), ("bump", simple "s_bump")])
       (JObject [("statement", simple "s_lease"), ("ttlMillis", JInt 30000)]))
    "42" (simple "s_record")
    [MkVerifySpec "s_nested" "PREPARE v_nested AS SELECT 1" "EXPLAIN (FORMAT JSON) EXECUTE v_nested"
       "EXPLAIN (FORMAT JSON, PLAN_ADVICE) EXECUTE v_nested" (JObject [("Node Type", JString "Index Scan")])]
    (insertMap "author"
       (MkRoleSpec "r_author"
          (insertMap "sub" (MkClaim FromToken ("sub" ::: []) (TextOf (MkTextFacts 64 CheckNfc)))
             (singletonMap "org" (MkClaim FromToken ("org" ::: ["id"]) (TextOf (MkTextFacts 64 CheckNfc))))))
       (singletonMap "reader" (MkRoleSpec "r_reader" (singletonMap "sub" (MkClaim FromToken ("sub" ::: []) (TextOf (MkTextFacts 64 CheckNfc)))))))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A name of the fixtures' installation (an author's name; the goldens pin its spelling).
author : String -> Outcome UserName
author n = case userName n of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

||| The fixtures' login: Program's mkLogin over its declaration, so every member the module prints is the contract's
||| (Emit.Contract.loginMembers), and two roles, each with its own claims.
web : Outcome LoginSpec
web =
  andThen (gatherAll author ["qti", "web", "ItemId", "pattern", "author", "reader"]) (\ns => case ns of
    [qti, w, itemId, pat, au, rd] =>
      andThen (Done (mkLogin qti (MkLoginDecl w "f1" ir (MkConnLimit 2 Refl Refl) 1 (MkPositiveInt 5000 Refl) 42
                [MkDomainCheck (spell (UserSchema qti)) (spell (TableConstraint itemId (DomainCheck pat))) (spell (UserRelation itemId))]
                [MkVerifyCase (spell (Content Statement (contentOf Statement (bytesFromUtf8 "nested")))) "PREPARE v__awucogtcj3wodfp3r7ikyf4d64vrq3kds4bi4vuaqftoohgf3ivq AS SELECT 1"
                   "EXPLAIN (FORMAT JSON) EXECUTE v__awucogtcj3wodfp3r7ikyf4d64vrq3kds4bi4vuaqftoohgf3ivq" "EXPLAIN (FORMAT JSON, PLAN_ADVICE) EXECUTE v__awucogtcj3wodfp3r7ikyf4d64vrq3kds4bi4vuaqftoohgf3ivq"
                   (spell (Content VerifyPrepared (contentOf VerifyPrepared (bytesFromUtf8 "nested"))))
                   (JObject [("Node Type", JString "Index Scan")])]
                [au, rd]))) $ \l =>
      let sub = MkClaim FromToken ("sub" ::: []) (TextOf (MkTextFacts 64 CheckNfc PlainText))
          org = MkClaim FromToken ("org" ::: ["id"]) (TextOf (MkTextFacts 64 CheckNfc PlainText))
          claimsOf : RoleBinding -> RoleClaimSet
          claimsOf r = ProductRole (if r.role == au then insertMap "sub" sub (singletonMap "org" org) else singletonMap "sub" sub) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Done (MkLoginSpec l (claimsPerRole l.roles claimsOf))
    _ => Internal (MkIce InTestDriver (LengthsDiffer PairNames WholeInstallation)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      Done (MkLoginSpec l (claimsPerRole l.roles claimsOf) (claimsPerRole l.roles (const (AllOpen []))))
    _ => Internal (MkIce InTestDriver (LengthsDiffer PairNames WholeInstallation)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Done (MkLoginSpec l (claimsPerRole l.roles claimsOf) (claimsPerRole l.roles (const (AllOpen []))))
    _ => Internal (MkIce InTestDriver (LengthsDiffer PairNames WholeInstallation)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Done (MkLoginSpec l (claimsPerRole l.roles claimsOf) (claimsPerRole l.roles (const (AllOpen []))))
    _ => Internal (MkIce InTestDriver (LengthsDiffer PairNames WholeInstallation)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The files

surfaceJson : Json
surfaceJson =
  JArray (map (\e => JObject [ ("owner", JString (owner e)), ("path", JArray (map JString (path e)))
                            , ("arity", JInt (natToInteger (arity e))), ("type", JBool (isType e)) ]) allMembers)

||| Each golden file's name and text, or the emitters' first refusal or ICE.
files : Outcome (List (String, String))
files =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  andThen (moduleTypes programs [web]) (\types =>
    andThen (moduleValues programs [web]) (\values =>
      andThen (mergeDecls [types, values]) (\decls =>
        let m = MkTsModule decls in
        Done [ ("boundary.schema.g.js", printTs Js m), ("boundary.schema.g.d.ts", printTs Dts m)
             , ("boundary.schema.g.ts", printTs Ts m), ("surface.json", printJson surfaceJson ++ "\n") ])))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen programs (\ps =>
  andThen web (\w =>
  andThen (moduleTypes ps [w]) (\types =>
    andThen (moduleValues (servedBy [w]) ps [w]) (\values =>
      andThen (mergeDecls [types, values]) (\decls =>
      andThen (author "Shop") (\root =>
        let admin = adminText root 0 (spell (InternalsSchema root) ::: [spell (UserSchema root)]) [BtreeGist] 0
            m = MkTsModule decls in
        Done [ ("boundary.schema.g.js", printTs Js m), ("boundary.schema.g.d.ts", printTs Dts m)
             , ("boundary.schema.g.ts", printTs Ts m), ("surface.json", printJson surfaceJson ++ "\n")
             , ("admin.Shop.g.ts", admin) ]))))))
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

dir : String
dir = "golden/boundary/"

writeAll : List (String, String) -> IO ()
writeAll [] = putStrLn "grizzle-lower-fixtures: wrote every golden"
writeAll ((n, t) :: rest) = do
  r <- writeFile (dir ++ n) t
  case r of
    Right () => writeAll rest
    Left e => die (n ++ ": " ++ show e)

||| `covering`: readFile reads until end of file.
covering
checkAll : Nat -> List (String, String) -> IO ()
checkAll Z [] = putStrLn "grizzle-lower-fixtures: every golden holds"
checkAll n [] = die (show n ++ " goldens differ; `build/exec/grizzle-lower-fixtures write` rewrites them")
checkAll n ((f, t) :: rest) = do
  r <- readFile (dir ++ f)
  case r of
    Right golden => if golden == t then checkAll n rest else do putStrLn ("DIFFERS " ++ f); checkAll (S n) rest
    Left e => do putStrLn ("MISSING " ++ f ++ ": " ++ show e); checkAll (S n) rest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A program's serving logins, held: served by the one login whose role it names, that login's name alone; served by
||| none (no login given), an ICE, never an empty `logins`. A fault is the case's line.
servedCases : List String
servedCases =
  case (programs, web) of
    (Done (p :: _), Done w) =>
      (case servedBy [w] p of
         Done s => if forget s.logins == [loginName w] then [] else ["one login: logins " ++ show (forget s.logins)]
         _ => ["one login: refused"])
      ++ (case servedBy [] p of
            Internal _ => []
            _ => ["no login: not an ICE"])
    _ => ["the boundary programs or login did not lower"]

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
covering
main : IO ()
main = do
  args <- getArgs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  case files of
    Done fs => if drop 1 args == ["write"] then writeAll fs else checkAll 0 fs
    Refused _ => die "the emitters refused the boundary cases"
    Internal (MkIce msg) => die ("ICE: " ++ msg)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case servedCases of
    [] => pure ()
    faults => die ("servedBy: " ++ show faults)
  case files of
    Done fs => if drop 1 args == ["write"] then writeAll fs else checkAll 0 fs
    Refused _ => die "the emitters refused the boundary cases"
    Internal msg => die ("ICE: " ++ (renderDoc (iceDoc msg)))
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
