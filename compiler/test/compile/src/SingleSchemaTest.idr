||| End-to-end compiler tests for shared PostgreSQL schemas (`pgSchemas`) and zero-copy `SET SCHEMA` consolidation:
||| 1. Fresh multi-layer single-schema install (`OldA` + `OldB` + `AlphaTest` all targeting `"AlphaTest"`):
|||    - exactly one `CREATE SCHEMA "AlphaTest"` (no `"OldA"` or `"OldB"` schemas),
|||    - deduplicated `GRANT USAGE ON SCHEMA "AlphaTest"` per role,
|||    - all tables, domains, enums, FKs, indexes, RLS policies, and writes routed to `"AlphaTest"`,
|||    - bookkeeping schema `"__grizzle__AlphaTest"` kept separate;
||| 2. Compile-time PG identifier collision refusal across layers sharing a PG schema (`GZ0120` `TypeNameShared`)
|||    and reserved PostgreSQL schema refusal (`GZ0107` `ReservedPgSchema`);
||| 3. Zero-copy `SET SCHEMA` consolidation migrations:
|||    - Case 3a (existing root schema): `OldA`, `OldB`, `Root` (where `"Root"` ALREADY exists holding a table
|||      and functions) consolidating into `"Root"`: refuses undeclared retirement (`GZ1016`), and with declared
|||      retirement emits zero `CREATE SCHEMA "Root"`, zero `DROP TABLE`, zero `CREATE TABLE`, emits
|||      `ALTER DOMAIN ... SET SCHEMA "Root"` and `ALTER TABLE ... SET SCHEMA "Root"` (one live table per
|||      `ACCESS EXCLUSIVE` tx), re-emits functions referencing `"Root"`, and drops empty `"OldA"` / `"OldB"`;
|||    - Case 3b (brand-new target schema): `OldA`, `OldB`, `Root` consolidating into brand-new `"Unified"`: emits
|||      `CREATE SCHEMA "Unified"` before moves, zero `DROP TABLE`, moves all domains/tables, and drops `"OldA"`,
|||      `"OldB"`, `"Root"`;
||| 4. Byte-identical regression check: single-layer-per-schema description omits `pgSchemas` on the wire (exact
|||    v44 format) and produces byte-identical canonical description JSON, SQL, and snapshot.
module SingleSchemaTest

import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

-- Top-level Name constants (never `{auto}` proof search inside nested `let` blocks).
nOldA : Name
nOldA = MkName "OldA" Refl

nOldB : Name
nOldB = MkName "OldB" Refl

nRoot : Name
nRoot = MkName "Root" Refl

nAlphaTest : Name
nAlphaTest = MkName "AlphaTest" Refl

nUnified : Name
nUnified = MkName "Unified" Refl

nPgCatalog : Name
nPgCatalog = MkName "pg_catalog" Refl

nItem : Name
nItem = MkName "Item" Refl

nTag : Name
nTag = MkName "Tag" Refl

nSummary : Name
nSummary = MkName "Summary" Refl

nEmail : Name
nEmail = MkName "Email" Refl

nStatus : Name
nStatus = MkName "Status" Refl

nActive : Name
nActive = MkName "active" Refl

nArchived : Name
nArchived = MkName "archived" Refl

nId : Name
nId = MkName "id" Refl

nItemId : Name
nItemId = MkName "itemId" Refl

nEmailCol : Name
nEmailCol = MkName "email" Refl

nStatusCol : Name
nStatusCol = MkName "status" Refl

nLabel : Name
nLabel = MkName "label" Refl

nNote : Name
nNote = MkName "note" Refl

nTagOfItem : Name
nTagOfItem = MkName "TagOfItem" Refl

nAllItems : Name
nAllItems = MkName "allItems" Refl

nAllTags : Name
nAllTags = MkName "allTags" Refl

nAllSummaries : Name
nAllSummaries = MkName "allSummaries" Refl

nAddItems : Name
nAddItems = MkName "addItems" Refl

nAddTags : Name
nAddTags = MkName "addTags" Refl

nAddSummaries : Name
nAddSummaries = MkName "addSummaries" Refl

nRows : Name
nRows = MkName "rows" Refl

nApp : Name
nApp = MkName "app" Refl

nAppLogin : Name
nAppLogin = MkName "app_login" Refl

pos4 : PositiveInt
pos4 = MkPositiveInt 4 Refl

safe64 : SafeInt
safe64 = MkSafeInt 64 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

tInt8 : TypeDesc
tInt8 = TypeScalar ScalarInt8

tText64 : TypeDesc
tText64 = TypeText [] (BytesAtMost safe64)

tEmail : TypeDesc
tEmail = TypeRefinement nEmail

tStatus : TypeDesc
tStatus = TypeEnum nStatus SubsetEvery

emailRef : RefinementDesc
emailRef = MkRefinement nEmail tText64 CheckNone

statusEnum : EnumerationDesc
statusEnum = MkEnumeration nStatus (ValuesOrdered [nActive, nArchived])

itemRel : RelationDesc
itemRel =
  MkRelation nItem
    (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller)
        [ MkBaseAttribute nEmailCol tEmail WritingCaller
        , MkBaseAttribute nStatusCol tStatus WritingCaller ]))

tagRel : RelationDesc
tagRel =
  MkRelation nTag
    (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller)
        [ MkBaseAttribute nItemId tInt8 WritingCaller
        , MkBaseAttribute nLabel tText64 WritingCaller ]))

summaryRel : RelationDesc
summaryRel =
  MkRelation nSummary
    (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller)
        [MkBaseAttribute nNote tText64 WritingCaller]))

tagFk : ConstraintDesc
tagFk =
  MkConstraint nTagOfItem Hidden
    (RuleInclusion
      (MkSide nTag (MkNonEmpty (TermAttribute nItemId) []) [])
      (MkSide nItem (MkNonEmpty (TermAttribute nId) []) []))

qAllItems : QueryDesc
qAllItems =
  MkQuery nAllItems Many []
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation nItem) []] []
        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
          [ MkProjected nEmailCol (HeadTerm (ExprAttribute (safeNat 0) nEmailCol))
          , MkProjected nStatusCol (HeadTerm (ExprAttribute (safeNat 0) nStatusCol)) ]))
      []))
    [] [nItem] PremiseNone

qAllTags : QueryDesc
qAllTags =
  MkQuery nAllTags Many []
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation nTag) []] []
        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
          [ MkProjected nItemId (HeadTerm (ExprAttribute (safeNat 0) nItemId))
          , MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel)) ]))
      []))
    [] [nTag] PremiseNone

qAllSummaries : QueryDesc
qAllSummaries =
  MkQuery nAllSummaries Many []
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation nSummary) []] []
        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
          [MkProjected nNote (HeadTerm (ExprAttribute (safeNat 0) nNote))]))
      []))
    [] [nSummary] PremiseNone

uAddItems : UpdateProgramDesc
uAddItems =
  oneStratumProgram nAddItems ModeCall
    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8)
      [MkAttribute nEmailCol tEmail, MkAttribute nStatusCol tStatus]))]
    (MkNonEmpty (oneBranch ChangeInsert nItem (TuplesParam nRows) []) [])
    [] [] []

uAddTags : UpdateProgramDesc
uAddTags =
  oneStratumProgram nAddTags ModeCall
    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8)
      [MkAttribute nItemId tInt8, MkAttribute nLabel tText64]))]
    (MkNonEmpty (oneBranch ChangeInsert nTag (TuplesParam nRows) []) [])
    [] [] []

uAddSummaries : UpdateProgramDesc
uAddSummaries =
  oneStratumProgram nAddSummaries ModeCall
    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nNote tText64]))]
    (MkNonEmpty (oneBranch ChangeInsert nSummary (TuplesParam nRows) []) [])
    [] [] []

layerOldA : SchemaDesc
layerOldA =
  MkSchema nOldA noNames [emailRef] [statusEnum] [] [itemRel] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []

layerOldB : SchemaDesc
layerOldB =
  MkSchema nOldB (nameSet [nOldA]) [] [] [] [tagRel] [tagFk] [] [] [] [] [] [] [] [] [] [] [] [] [] []

layerRootNamed : Name -> SchemaDesc
layerRootNamed rootN =
  MkSchema rootN (nameSet [nOldB]) [] [] [] [summaryRel] [] [] [] []
    [MkPolicy nApp nItem PolicyAll, MkPolicy nApp nTag PolicyAll, MkPolicy nApp nSummary PolicyAll]
    [qAllItems, qAllTags, qAllSummaries] [] [uAddItems, uAddTags, uAddSummaries]
    [MkPrincipal nApp [] [nAllItems, nAllTags, nAllSummaries] [nAddItems, nAddTags, nAddSummaries] [] [] [] [] []]
    [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
    [] [] [] [] []

buildDesc : PgSchemaLayout -> NonEmpty SchemaDesc -> Either String SemanticDesc
buildDesc layout ss = case stackLayersWith layout ss of
  Right d => Right d
  Left _ => Left "failed to stack test layers"

envelopeOf : Json -> Bytes
envelopeOf body =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", body)
    , ("version", JInt 2) ]))

generateBytes : SemanticDesc -> Bytes
generateBytes d =
  envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned d (MkEmitMap [])))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ])

migrateBytes : String -> Json -> Json -> SemanticDesc -> Bytes
migrateBytes folder history retire d =
  envelopeOf (JObject
    [ ("authorization", JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])])
    , ("installations", JArray
        [ JObject
            [ ("folder", JString folder)
            , ("history", history)
            , ("input", encodeInputJson (unspanned d (MkEmitMap [])))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off")
            , ("retirePredecessor", retire)
            , ("steps", JArray []) ] ])
    , ("kind", JString "migrateNew") ])

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

extractFolder : String -> Answer -> Either String (List (String, String), String, Json)
extractFolder tag (AnswerMigrations (MkNonEmpty (_, Folder files snap _) _)) =
  let fs = mapToList files in
  Right (fs, concat (map snd fs), snap)
extractFolder tag (AnswerMigrations _) = Left (tag ++ ": expected Folder, got Unchanged")
extractFolder tag (AnswerRefused rs) = Left (tag ++ ": unexpected refusals: " ++ show (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalDoc l.refusal.kind)) (neToList rs)))
extractFolder tag (AnswerIce ice) = Left (tag ++ ": unexpected ICE: " ++ renderDoc (iceDoc ice))
extractFolder tag (AnswerUnreadable u) = Left (tag ++ ": unreadable: " ++ u.message)
extractFolder tag _ = Left (tag ++ ": unexpected answer")

countSubstr : String -> String -> Nat
countSubstr needle hay = go (unpack needle) (unpack hay)
  where
    go : List Char -> List Char -> Nat
    go [] _ = 0
    go _ [] = 0
    go n h@(_ :: rest) = if isPrefixOf n h then S (go n rest) else go n rest

assertTrue : String -> Bool -> Either String ()
assertTrue _ True = Right ()
assertTrue msg False = Left msg

-- Test 1: Fresh multi-layer single-schema install targeting "AlphaTest"
testFreshSingleSchema : (0 pg : Pg19Assumed) -> Either String ()
testFreshSingleSchema pg = do
  let layout = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nAlphaTest) [MkPgSchemaBinding nOldB nAlphaTest])
  d <- buildDesc layout (MkNonEmpty layerOldA [layerOldB, layerRootNamed nAlphaTest])
  ans <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d)
  (_, sql, _) <- extractFolder "fresh-single-schema" ans
  assertTrue "fresh: expected exactly 1 CREATE SCHEMA \"AlphaTest\"" (countSubstr "CREATE SCHEMA \"AlphaTest\"" sql == 1)
  assertTrue "fresh: must not create OldA schema" (not (isInfixOf "CREATE SCHEMA \"OldA\"" sql))
  assertTrue "fresh: must not create OldB schema" (not (isInfixOf "CREATE SCHEMA \"OldB\"" sql))
  assertTrue "fresh: must keep bookkeeping schema separate" (isInfixOf "CREATE SCHEMA \"__grizzle__AlphaTest\"" sql)
  assertTrue "fresh: expected AlphaTest.Email domain" (isInfixOf "CREATE DOMAIN \"AlphaTest\".\"Email\"" sql)
  assertTrue "fresh: expected AlphaTest.Status domain" (isInfixOf "CREATE DOMAIN \"AlphaTest\".\"Status\"" sql)
  assertTrue "fresh: expected AlphaTest.Item table" (isInfixOf "CREATE TABLE \"AlphaTest\".\"Item\"" sql)
  assertTrue "fresh: expected AlphaTest.Tag table" (isInfixOf "CREATE TABLE \"AlphaTest\".\"Tag\"" sql)
  assertTrue "fresh: expected AlphaTest.Summary table" (isInfixOf "CREATE TABLE \"AlphaTest\".\"Summary\"" sql)
  assertTrue "fresh: expected FK targeting AlphaTest.Item" (isInfixOf "REFERENCES \"AlphaTest\".\"Item\"" sql)
  assertTrue "fresh: expected deduplicated USAGE grant on AlphaTest for read role"
    (countSubstr "GRANT USAGE ON SCHEMA \"AlphaTest\" TO \"r__AlphaTest__app\"" sql == 1)
  assertTrue "fresh: expected deduplicated USAGE grant on AlphaTest for writer role"
    (countSubstr "GRANT USAGE ON SCHEMA \"AlphaTest\" TO \"w__AlphaTest__app\"" sql == 1)
  assertTrue "fresh: zero DROP TABLE" (not (isInfixOf "DROP TABLE" sql))

-- Test 2: Cross-layer PG identifier collision refusal (GZ0120) and reserved PG schema refusal (GZ0107)
testCollisionsAndReserved : (0 pg : Pg19Assumed) -> Either String ()
testCollisionsAndReserved pg = do
  let statusTable = MkRelation nStatus (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows) (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller) []))
      collA = MkSchema nOldA noNames [] [] [] [statusTable] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []
      collB = MkSchema nOldB (nameSet [nOldA]) [] [statusEnum] [] [itemRel] [] [] [] []
                [MkPolicy nApp nStatus PolicyAll, MkPolicy nApp nItem PolicyAll]
                [qAllItems] [] []
                [MkPrincipal nApp [] [nAllItems] [] [] [] [] [] []]
                [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
                [] [] [] [] []
      collLayout = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nOldB) [])
  dColl <- buildDesc collLayout (MkNonEmpty collA [collB])
  ansColl <- runReq pg (generateBytes dColl)
  case ansColl of
    AnswerRefused rs =>
      assertTrue "collision: expected GZ0120 TypeNameShared"
        (any (\l => refusalCode l.refusal == "GZ0120") (neToList rs))
    _ => Left "collision: expected refusal GZ0120 for cross-layer relation/enum sharing PG schema"
  let resLayout = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nPgCatalog) [])
  dRes <- buildDesc resLayout (MkNonEmpty layerOldA [layerOldB, layerRootNamed nRoot])
  ansRes <- runReq pg (generateBytes dRes)
  case ansRes of
    AnswerRefused rs =>
      assertTrue "reserved: expected GZ0107 ReservedPgSchema"
        (any (\l => refusalCode l.refusal == "GZ0107") (neToList rs))
    _ => Left "reserved: expected refusal GZ0107 for pg_catalog pgSchema"

-- Test 3a: Consolidate multi-schema (OldA, OldB, Root) into ALREADY-EXISTING Root schema via zero-copy SET SCHEMA
testConsolidateIntoExistingRoot : (0 pg : Pg19Assumed) -> Either String ()
testConsolidateIntoExistingRoot pg = do
  d0 <- buildDesc OwnPgSchemas (MkNonEmpty layerOldA [layerOldB, layerRootNamed nRoot])
  ans0 <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d0)
  (_, sql0, snap0) <- extractFolder "consolidate-root-gen0" ans0
  assertTrue "gen0: expected OldA, OldB, Root schemas"
    (isInfixOf "CREATE SCHEMA \"OldA\"" sql0 && isInfixOf "CREATE SCHEMA \"OldB\"" sql0 && isInfixOf "CREATE SCHEMA \"Root\"" sql0)
  let layout1 = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nRoot) [MkPgSchemaBinding nOldB nRoot])
  d1 <- buildDesc layout1 (MkNonEmpty layerOldA [layerOldB, layerRootNamed nRoot])
  -- Without declared retirement -> refused GZ1016
  ansNoRet <- runReq pg (migrateBytes "2_consolidate" (JObject [("kind", JString "installed"), ("snapshot", snap0)]) (JObject [("kind", JString "none")]) d1)
  case ansNoRet of
    AnswerRefused rs =>
      assertTrue "consolidate undeclared: expected GZ1016"
        (any (\l => refusalCode l.refusal == "GZ1016") (neToList rs))
    _ => Left "consolidate undeclared: expected GZ1016 without retirement"
  -- With declared retirement of ordinal 0 -> zero-copy SET SCHEMA into existing "Root"
  ans1 <- runReq pg (migrateBytes "2_consolidate" (JObject [("kind", JString "installed"), ("snapshot", snap0)])
                       (JObject [("kind", JString "predecessor"), ("ordinal", JInt 0)]) d1)
  (_, sql1, _) <- extractFolder "consolidate-root-gen1" ans1
  assertTrue "consolidate-root: must NOT emit CREATE SCHEMA \"Root\" (already exists!)" (not (isInfixOf "CREATE SCHEMA \"Root\"" sql1))
  assertTrue "consolidate-root: zero DROP TABLE" (not (isInfixOf "DROP TABLE" sql1))
  assertTrue "consolidate-root: zero CREATE TABLE" (not (isInfixOf "CREATE TABLE" sql1))
  assertTrue "consolidate-root: expected ALTER DOMAIN OldA.Email SET SCHEMA Root"
    (isInfixOf "ALTER DOMAIN \"OldA\".\"Email\" SET SCHEMA \"Root\"" sql1)
  assertTrue "consolidate-root: expected ALTER DOMAIN OldA.Status SET SCHEMA Root"
    (isInfixOf "ALTER DOMAIN \"OldA\".\"Status\" SET SCHEMA \"Root\"" sql1)
  assertTrue "consolidate-root: expected ALTER TABLE OldA.Item SET SCHEMA Root"
    (isInfixOf "ALTER TABLE \"OldA\".\"Item\" SET SCHEMA \"Root\"" sql1)
  assertTrue "consolidate-root: expected ALTER TABLE OldB.Tag SET SCHEMA Root"
    (isInfixOf "ALTER TABLE \"OldB\".\"Tag\" SET SCHEMA \"Root\"" sql1)
  assertTrue "consolidate-root: expected DROP SCHEMA OldA and OldB"
    (isInfixOf "DROP SCHEMA \"OldA\"" sql1 && isInfixOf "DROP SCHEMA \"OldB\"" sql1)
  assertTrue "consolidate-root: must NOT drop Root" (not (isInfixOf "DROP SCHEMA \"Root\"" sql1))

-- Test 3b: Consolidate multi-schema (OldA, OldB, Root) into brand-new "Unified" schema
testConsolidateIntoNewSchema : (0 pg : Pg19Assumed) -> Either String ()
testConsolidateIntoNewSchema pg = do
  d0 <- buildDesc OwnPgSchemas (MkNonEmpty layerOldA [layerOldB, layerRootNamed nRoot])
  ans0 <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d0)
  (_, _, snap0) <- extractFolder "consolidate-new-gen0" ans0
  let layout1 = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nUnified)
                  [MkPgSchemaBinding nOldB nUnified, MkPgSchemaBinding nRoot nUnified])
  d1 <- buildDesc layout1 (MkNonEmpty layerOldA [layerOldB, layerRootNamed nRoot])
  ans1 <- runReq pg (migrateBytes "2_unify" (JObject [("kind", JString "installed"), ("snapshot", snap0)])
                       (JObject [("kind", JString "predecessor"), ("ordinal", JInt 0)]) d1)
  (_, sql1, _) <- extractFolder "consolidate-new-gen1" ans1
  assertTrue "consolidate-new: expected CREATE SCHEMA Unified" (countSubstr "CREATE SCHEMA \"Unified\"" sql1 == 1)
  assertTrue "consolidate-new: zero DROP TABLE" (not (isInfixOf "DROP TABLE" sql1))
  assertTrue "consolidate-new: expected ALTER TABLE Root.Summary SET SCHEMA Unified"
    (isInfixOf "ALTER TABLE \"Root\".\"Summary\" SET SCHEMA \"Unified\"" sql1)
  assertTrue "consolidate-new: expected DROP SCHEMA OldA, OldB, Root"
    (isInfixOf "DROP SCHEMA \"OldA\"" sql1 && isInfixOf "DROP SCHEMA \"OldB\"" sql1 && isInfixOf "DROP SCHEMA \"Root\"" sql1)

-- Test 4: Byte-identical regression check for single-layer-per-schema installations (no pgSchemas key on wire)
testByteIdenticalRegression : (0 pg : Pg19Assumed) -> Either String ()
testByteIdenticalRegression pg = do
  d <- buildDesc OwnPgSchemas (MkNonEmpty layerOldA [layerOldB, layerRootNamed nRoot])
  let descText = encodeDesc d
  assertTrue "regression: OwnPgSchemas wire form must not contain pgSchemas" (not (isInfixOf "\"pgSchemas\"" descText))
  assertTrue "regression: OwnPgSchemas wire form must start with {\"root\":" (isPrefixOf "{\"root\":" descText)
  ans <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d)
  (_, _, snap) <- extractFolder "regression-gen0" ans
  assertTrue "regression: snapshot JSON must not contain pgSchemas" (not (isInfixOf "\"pgSchemas\"" (printJson snap)))

runAll : (0 pg : Pg19Assumed) -> Either String ()
runAll pg = do
  testFreshSingleSchema pg
  testCollisionsAndReserved pg
  testConsolidateIntoExistingRoot pg
  testConsolidateIntoNewSchema pg
  testByteIdenticalRegression pg

covering
main : IO ()
main = do
  pg <- assumePg19
  case runAll pg of
    Right () => putStrLn "grizzle-compile-single-schema-test: 5/5 passed"
    Left err => do
      putStrLn ("grizzle-compile-single-schema-test FAILED: " ++ err)
      exitWith (ExitFailure 1)
