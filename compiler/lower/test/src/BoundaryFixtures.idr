||| Lane BOUNDARY: the generated modules the real emitters (Emit.Js, Emit.Dts) print for the boundary's cases, and the
||| runtime surface (Emit.Runtime's `allMembers`), as golden files the TypeScript side checks as an external consumer of
||| the packed package (scripts/boundary.ts: tsc over the `.g.ts`, its declarations and its stripped text held to the
||| `.g.d.ts` and the `.g.js`, then the `.g.js` run under the hardened Node flags, every surface entry a member of its
||| arity). `build/exec/grizzle-lower-fixtures` checks the goldens (in compiler/lower/test); `… write` rewrites them.
|||
||| The cases: a nested result (a composite and an array of composites in a row), a positioned page, an array of
||| one-byte texts (each element's bound checked), a sum in the input and the output, a live key, a write that refuses by
||| SQLSTATE and constraint, and a login whose two roles decode different claims. An endpoint (Emit.Http) needs an
||| EndpointProof, which only Access.Endpoint constructs and nothing constructs yet, so no endpoint is printed here.
module BoundaryFixtures

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Runtime
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Dts
import Grizzle.Sql.Advice
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Program

%default total

------------------------------------------------------------------------------------------------------------------------
-- Pieces

ir : Digest
ir = sha256 emptyBytes

path : DeclKind -> String -> DeclPath
path k n = MkDeclPath k (MkQualName (MkSchemaName "qti") n)

text : Bits64 -> Wire
text n = Text (MkTextFacts n CheckNfc)

column : String -> String -> Json
column n t = JObject [("name", JString n), ("type", JString t)]

statement : String -> String -> List String -> List Json -> Json
statement n sql ps cs =
  JObject [ ("name", JString n), ("text", JString sql), ("advice", JString "")
          , ("params", JArray (map JString ps)), ("columns", JArray cs) ]

prepared : {root : InputRoot} -> String -> List String -> List Json -> List (RootParam root) -> PreparedSpec root
prepared n ps cs = MkPreparedSpec (statement n ("SELECT " ++ n) ps cs)

itemId : DomainRef
itemId = MkDomainRef "qti" "ItemId" (Pattern "^i_[0-9a-z]{1,32}$")

itemIdWire : Wire
itemIdWire = Domain itemId (text 34)

meta : Wire
meta = Record "\"qti\".\"meta\"" [("lang", text 8), ("tags", Array (text 16))]

part : Wire
part = Record "\"qti\".\"part\"" [("n", Scalar WInt4), ("body", Bytea 64)]

||| Roles that run a program of a case with no call each (a read, a page, a watch).
readers : List String -> TotalMap String ()
readers = foldl (\m, r => insertMap r () m) emptyMap

shape : Wire
shape = Sum (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])

------------------------------------------------------------------------------------------------------------------------
-- The programs

||| A nested result: each row holds a composite and an array of composites, read in result-key order.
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

||| A live read: a keyed snapshot and its refresh by changed keys.
itemsLive : ProgramSpec
itemsLive =
  MkProgramSpec (path DeclQuery "itemsLive") ir "itemsLive" "itemsLive"
    [("org", text 64)]
    [("id", itemIdWire), ("title", text 128)]
    Columns 128
    (WatchCase
       (prepared "s_itemsLive" ["text"] [column "id" "\"qti\".\"ItemId\"", column "title" "text"] [Member ["org"] (text 64)])
       (MkLiveKeyPart "id" "id" (DomainOf itemId (TextOf (MkTextFacts 34 CheckNfc))) ::: []) "qti.Item"
       (prepared "s_itemsLive_refresh" ["text", "text[]"] [column "id" "\"qti\".\"ItemId\"", column "title" "text"]
          [Member ["org"] (text 64), LiveKeys]))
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
programs = [nested, itemsAt, tagItem, measure, itemsLive, loadItems]

------------------------------------------------------------------------------------------------------------------------
-- The login: two roles, each its own claims

simple : String -> Json
simple n = statement n ("SELECT " ++ n) [] []

-- The verifier's one case: `SELECT 1` advised NO_GATHER(g_0), as the author's calls run it.
verifySpecs : Json -> List VerifySpec
verifySpecs expected =
  let g = spell (Alias 0)
      q = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
            [] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock
      s = mkStmt q (MkAdvice [NoGatherItem (MkAdviceTarget g Outermost)]) [] [MkColumn "?column?" (TyBuiltin TInt4)] in
  case (userName "qti", userName "author") of
    (IsUserName qti, IsUserName author) => case verifyCase s (MkRoleBinding author (spell (ReadRole qti author))) [] of
      CaseOk c => [MkVerifySpec c expected]
      ArgumentsDiffer _ _ => []
    _ => []

web : LoginSpec
web =
  MkLoginSpec "web" "web"
    (MkLoginData (JInt 1) (JString "f_1") (JString "c_1") (JInt 2) (JInt 1) (JInt 5000)
       (JObject [("sqlstate", JString "GZ001"), ("constraint", JString "grizzle_fence"), ("diagnose", simple "s_diagnose")])
       (JArray [JObject [("constraint", JString "ItemId_check"), ("domain", JString "ItemId")]])
       (simple "s_prologue") (simple "s_handshake")
       (JObject [("read", simple "s_read"), ("bump", simple "s_bump")])
       (JObject [("statement", simple "s_lease"), ("ttlMillis", JInt 30000)])
       (JObject [("slot", JString "grizzle_qti"), ("publication", JString "grizzle_qti")]))
    "42" (simple "s_record")
    (verifySpecs (JObject [("Node Type", JString "Index Scan")]))
    (insertMap "author"
       (MkRoleSpec "r_author"
          (insertMap "sub" (MkClaim FromToken ("sub" ::: []) (TextOf (MkTextFacts 64 CheckNfc)))
             (singletonMap "org" (MkClaim FromToken ("org" ::: ["id"]) (TextOf (MkTextFacts 64 CheckNfc))))))
       (singletonMap "reader" (MkRoleSpec "r_reader" (singletonMap "sub" (MkClaim FromToken ("sub" ::: []) (TextOf (MkTextFacts 64 CheckNfc)))))))

------------------------------------------------------------------------------------------------------------------------
-- The files

surfaceJson : Json
surfaceJson =
  JArray (map (\e => JObject [ ("owner", JString (owner e)), ("path", JArray (map JString (path e)))
                            , ("arity", JInt (natToInteger (arity e))), ("type", JBool (isType e)) ]) allMembers)

||| Each golden file's name and text, or the emitters' first refusal or ICE.
files : Outcome (List (String, String))
files =
  andThen (moduleTypes programs [web]) (\types =>
    andThen (moduleValues programs [web]) (\values =>
      andThen (mergeDecls [types, values]) (\decls =>
        let m = MkTsModule decls in
        Done [ ("boundary.schema.g.js", printTs Js m), ("boundary.schema.g.d.ts", printTs Dts m)
             , ("boundary.schema.g.ts", printTs Ts m), ("surface.json", printJson surfaceJson ++ "\n") ])))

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

covering
main : IO ()
main = do
  args <- getArgs
  case files of
    Done fs => if drop 1 args == ["write"] then writeAll fs else checkAll 0 fs
    Refused _ => die "the emitters refused the boundary cases"
    Internal (MkIce msg) => die ("ICE: " ++ msg)
