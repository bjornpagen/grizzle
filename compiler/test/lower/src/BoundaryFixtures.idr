||| Lane BOUNDARY: the generated modules the real emitters (Emit.Js, Emit.Dts) print for the boundary's cases, and the
||| runtime surface (Emit.Runtime's `allMembers`), as golden files the TypeScript side checks as an external consumer of
||| the packed package (scripts/boundary.ts: tsc over the `.g.ts`, its declarations and its stripped text held to the
||| `.g.d.ts` and the `.g.js`, then the `.g.js` run under the hardened Node flags, every surface entry a member of its
||| arity). `../build/tools/grizzle-lower-fixtures` checks the goldens (in compiler/test/lower); `… write` rewrites them.
|||
||| The cases: a nested result (a composite and an array of composites in a row), a positioned page, an array of
||| one-byte texts (each element's bound checked), a sum in the input and the output, a write that refuses by
||| SQLSTATE and constraint, and a login whose two roles decode different claims. An endpoint (Emit.Http) needs an
||| EndpointProof, which only Access.Endpoint constructs and nothing constructs yet, so no endpoint is printed here.
module BoundaryFixtures

import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.Vect
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Runtime
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Admin
import Grizzle.Emit.Dts
import Grizzle.Program
import Data.Fin
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice

-- A test's author's name, written by the test (a text that breaks the naming rule is the test's own bug).
testName : String -> UserName
testName s = case textUserName s of
  Found u => u
  Missing => assert_total (idris_crash ("not an author's name: " ++ s))

%default total

------------------------------------------------------------------------------------------------------------------------
-- Pieces

ir : Digest
ir = sha256 emptyBytes

path : DeclKind -> String -> DeclPath
path k n = MkDeclPath k (MkQualName (MkSchemaName "qti") (testName n))

text : Bits64 -> Wire
text n = Text (MkTextFacts n CheckNfc PlainText)

column : String -> String -> Json
column n t = JObject [("name", JString n), ("type", JString t)]

||| A type of the fixtures' schema `qti` (every name here is an author's name; the goldens pin the spelling).
qtiType : String -> SqlType
qtiType n = case (identName "qti", identName n) of
  (IsIdentName s, IsIdentName t) => TyNamed (spellIn (UserSchema s) (UserRelation t))
  _ => TyBuiltin TText

||| A staging table of the fixtures' installation `qti`: content-named in its internals schema, as a load's are.
stagingTable : String -> QualIdent
stagingTable n = case identName "qti" of
  IsIdentName r => spellIn (InternalsSchema r) (Content StagingTable (contentOf StagingTable (bytesFromUtf8 n)))
  _ => spellIn (Fixed CacheProbeTable) (Fixed CacheProbeTable)

||| A column name (an author's name; the goldens pin its spelling).

ident : String -> SqlIdent
ident n = case identName n of
  IsIdentName u => spell (UserColumn u)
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
itemId = MkDomainRef (MkQualName (MkSchemaName "qti") (userNameLit "ItemId")) (Pattern "^i_[0-9a-z]{1,32}$")

itemIdWire : Wire
itemIdWire = Domain itemId (text 34)

meta : Wire
meta = Record [("lang", text 8), ("tags", Array (text 16))]

part : Wire
part = Record [("n", Scalar WInt4), ("body", Bytea 64 ContentOpaque)]

||| Roles that run a program of a case with no call each (a read, a page).
readers : List String -> TotalMap UserName ()
readers = foldl (\m, r => insertMap (testName r) () m) emptyMap

shape : Wire
shape = Sum ((0, "Circle") ::: [(1, "Square"), (2, "Dot")]) (("Circle", [("radius", Scalar WFloat8)]) ::: [("Square", [("side", Scalar WInt4)]), ("Dot", [])])

------------------------------------------------------------------------------------------------------------------------
-- The programs

||| A nested result: each row holds a composite and an array of composites, read in result-key order.
nested : Outcome (ProgramSpec NoBodies)
nested =
  let input = [FieldInput "org" (text 64)] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "nested") ir "nested" input
      [("id", itemIdWire), ("title", text 128), ("meta", meta), ("parts", Array part), ("at", Scalar WTimestamp)]
      Columns 1024 (ReadCase Many st []) (readers ["author", "reader"]) Ungated Open)
    (prepared [tText]
       [col "id" (qtiType "ItemId"), col "title" tText, col "meta" (qtiType "meta")
       , col "parts" (TyArray (qtiType "part")), col "at" tTimestamp]
       input (everyMember input))

||| A positioned page: its rows from the first position or the cursor's, never OFFSET; its next cursor the runtime's.
itemsAt : Outcome (ProgramSpec NoBodies)
itemsAt =
  let input = [FieldInput "org" (text 64)] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "itemsAt") ir "itemsAt" input
      [("position", Scalar WNatural), ("title", text 128)]
      Columns 256 (PageCase (PositionedSpec st) []) (readers ["reader"]) Ungated Open)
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
<<<<<<< d7e78bdbbc9db9f10742799df54215fc4a60da62:compiler/test/lower/src/BoundaryFixtures.idr
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/test/lower/src/BoundaryFixtures.idr
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba:compiler/test/lower/src/BoundaryFixtures.idr
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []) [])
<<<<<<< 37393afaa677886ae424005ae85143ba9222d181:compiler/test/lower/src/BoundaryFixtures.idr
=======
                            [MkReadBackSpec "tagged" taggedRow []] (MkCallFootprint 3 []) [])
>>>>>>> 768857ba1df8a7f67d18b61f3a28735223d46206:compiler/lower/test/src/BoundaryFixtures.idr
      (singletonMap "author" call) Ungated Open)
=======
      (singletonMap "author" call) Ungated)
>>>>>>> a1762eb58b0cb7d69194d5d2fa06ab4b3ff399e7:compiler/lower/test/src/BoundaryFixtures.idr
=======
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []))
      (singletonMap (userNameLit "author") call) Ungated Open)
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80:compiler/lower/test/src/BoundaryFixtures.idr
=======
                            [MkReadBackSpec "tagged" taggedRow] (MkCallFootprint 3 []))
      (singletonMap (userNameLit "author") call) Ungated Open)
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/test/src/BoundaryFixtures.idr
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
      Columns 128 (ReadCase One st []) (readers ["reader"]) Ungated Open)
    (prepared [(qtiType "shape"), tNumeric, tNumeric]
       [col "shape" (qtiType "shape"), col "area" tNumeric, col "copies" tNumeric] input (everyMember input))

||| An enumeration's value in the input and the result: its handle on the wire, its enumeration code (a retired code 1 left
||| out) in the statement.
kind : Wire
kind = EnumCodes "\"qti\".\"Kind\"" [(0, "draft"), (2, "published")]

byKind : Outcome (ProgramSpec NoBodies)
byKind =
  let input = [FieldInput "kind" kind] in
  mapOutcome (\st =>
    MkProgramSpec (path DeclQuery "byKind") ir "byKind" input [("kind", kind), ("title", text 128)]
      Columns 128 (ReadCase Many st []) (readers ["reader"]) Ungated Open)
    (prepared [qtiType "Kind"] [col "kind" (qtiType "Kind"), col "title" tText] input (everyMember input))

||| A load: one stage streamed by COPY from its documents' relation input, a refinement staged at its base, an
||| enumeration at its code and a sum at its tag's code and its arm fields' arrays (Lower.LoadStage's layout), then the
||| apply call, which binds the load's scalar `release` once (its field members, the relation input bound by none) and
||| answers each refused document by position; a conflict on its expected key answers the arm `itemTaken`.
loadInput : List InputMember
loadInput = [RowsInput "items" [("id", itemIdWire), ("rank", Scalar WNatural), ("kind", kind), ("shape", shape)], FieldInput "release" (text 64)]

loadItems : Outcome (ProgramSpec NoBodies)
loadItems =
  let table = MkStagingTableCopy (stagingTable "items")
                ((spell (Fixed LoadOrdinal), tInt8) ::: [ (spell (Fixed LoadDocument), TyBuiltin TInt4), (spell (Fixed LoadSettled), TyBuiltin TBool)
                , (ident "id", tText), (ident "rank", tInt8), (ident "kind", TyBuiltin TInt2)
                , (spell (FenceColumn 0), TyBuiltin TInt2), (spell (FenceColumn 1), TyArray (TyBuiltin TFloat8)), (spell (FenceColumn 2), TyArray (TyBuiltin TInt4)) ])
      refused = [col "document" (TyBuiltin TInt4), col "pass" (TyBuiltin TInt4), col "sqlstate" tText, col "constraint" tText, col "detail" tText]
  in mapOutcome (\apply => MkProgramSpec (path DeclUpdateProgram "loadItems") ir "loadItems" loadInput
    [("document", Scalar WInt4), ("pass", Scalar WInt4), ("sqlstate", text 5), ("constraint", text 63), ("detail", text 4096)]
<<<<<<< bec9d6c5e96b11ab2cb531b94bc41daccdc210c0:compiler/test/lower/src/BoundaryFixtures.idr
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/test/lower/src/BoundaryFixtures.idr
<<<<<<< d948c57c90a577196ab04d6c250f0aabf2617d8a:compiler/test/lower/src/BoundaryFixtures.idr
=======
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/lower/test/src/BoundaryFixtures.idr
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)])) (singletonMap (userNameLit "author") apply) Ungated Open)
       (applyCallOf (mkStmt selectOne (Planned noAdvice ()) [] refused))
=======
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)]) [MkExpectedArmSpec (ident "items_pkey") (userNameLit "itemTaken")])
    (singletonMap "author" apply) Ungated Open)
       (prepared [tText] refused loadInput (fieldMembers loadInput))
>>>>>>> f82796458ea80a16b08b2c0d5ece4f05b5174b86:compiler/lower/test/src/BoundaryFixtures.idr
=======
    Columns 4096 (LoadCase (MkCopySpec table FZ ::: []) [] (MkCallFootprint 3 [(FZ, 1)]) [MkExpectedArmSpec (ident "items_pkey") (userNameLit "itemTaken")])
    (singletonMap "author" apply) Ungated Open)
       (prepared [tText] refused loadInput (fieldMembers loadInput))
>>>>>>> 717fec33c33374124c23eb530ecb77b30380d7b1:compiler/lower/test/src/BoundaryFixtures.idr

programs : Outcome (List (ProgramSpec NoBodies))
programs = gatherAll id [nested, itemsAt, tagItem, measure, byKind, loadItems]

------------------------------------------------------------------------------------------------------------------------
-- The login: two roles, each its own claims

||| A name of the fixtures' installation (an author's name; the goldens pin its spelling).
author : String -> Outcome IdentName
author n = case identName n of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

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
      let sub = MkClaim FromToken ("sub" ::: []) (ClaimScalar (TextOf (MkTextFacts 64 CheckNfc PlainText)))
          org = MkClaim FromToken ("org" ::: ["id"]) (ClaimScalar (TextOf (MkTextFacts 64 CheckNfc PlainText)))
          claimsOf : RoleBinding -> RoleClaimSet
          claimsOf r = ProductRole (if r.role == au then insertMap "sub" sub (singletonMap "org" org) else singletonMap "sub" sub) in
      Done (MkLoginSpec l (claimsPerRole l.roles claimsOf) (claimsPerRole l.roles (const (AllOpen []))))
    _ => Internal (MkIce InTestDriver (LengthsDiffer PairNames WholeInstallation)))

------------------------------------------------------------------------------------------------------------------------
-- The files

surfaceJson : Json
surfaceJson =
  JArray (map (\e => JObject [ ("owner", JString (owner e)), ("path", JArray (map JString (path e)))
                            , ("arity", JInt (natToInteger (arity e))), ("type", JBool (isType e)) ]) allMembers)

||| Each golden file's name and text, or the emitters' first refusal or ICE.
files : Outcome (List (String, String))
files =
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
checkAll n [] = die (show n ++ " goldens differ; `../build/tools/grizzle-lower-fixtures write` rewrites them")
checkAll n ((f, t) :: rest) = do
  r <- readFile (dir ++ f)
  case r of
    Right golden => if golden == t then checkAll n rest else do putStrLn ("DIFFERS " ++ f); checkAll (S n) rest
    Left e => do putStrLn ("MISSING " ++ f ++ ": " ++ show e); checkAll (S n) rest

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

covering
main : IO ()
main = do
  args <- getArgs
  case servedCases of
    [] => pure ()
    faults => die ("servedBy: " ++ show faults)
  case files of
    Done fs => if drop 1 args == ["write"] then writeAll fs else checkAll 0 fs
    Refused _ => die "the emitters refused the boundary cases"
    Internal msg => die ("ICE: " ++ (renderDoc (iceDoc msg)))
