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
import Grizzle.Encoding.Sha256
import Grizzle.Check.ExternalCatalog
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

nTenantClock : Name
nTenantClock = MkName "TenantClock" Refl

nClockEvent : Name
nClockEvent = MkName "ClockEvent" Refl

nAt : Name
nAt = MkName "at" Refl

nRecordEvent : Name
nRecordEvent = MkName "recordEvent" Refl

nAllEvents : Name
nAllEvents = MkName "allEvents" Refl

nSess : Name
nSess = MkName "Sess" Refl

nArmA : Name
nArmA = MkName "ArmA" Refl

nArmB : Name
nArmB = MkName "ArmB" Refl

nArmEmail : Name
nArmEmail = MkName "armEmail" Refl

nArmNote : Name
nArmNote = MkName "armNote" Refl

nMember : Name
nMember = MkName "Member" Refl

nBucketMeta : Name
nBucketMeta = MkName "BucketMeta" Refl

nDirectNote : Name
nDirectNote = MkName "DirectNote" Refl

nLiveEntry : Name
nLiveEntry = MkName "LiveEntry" Refl

nCode : Name
nCode = MkName "code" Refl

nPagedEntries : Name
nPagedEntries = MkName "pagedEntries" Refl

nAddMembers : Name
nAddMembers = MkName "addMembers" Refl

nAddMetas : Name
nAddMetas = MkName "addMetas" Refl

nAddNotes : Name
nAddNotes = MkName "addNotes" Refl

nFlowLayer : Name
nFlowLayer = MkName "FlowLayer" Refl

nSweeps : Name
nSweeps = MkName "Sweeps" Refl

nSweep : Name
nSweep = MkName "Sweep" Refl

nFlowApp : Name
nFlowApp = MkName "flowApp" Refl

nArmReader : Name
nArmReader = MkName "armReader" Refl

nPubItems : Name
nPubItems = MkName "PubItems" Refl

nPubRoot : Name
nPubRoot = MkName "PubRoot" Refl

nFkCon : Name
nFkCon = MkName "FkCon" Refl

nImpItem : Name
nImpItem = MkName "ImpItem" Refl

nTaskRef : Name
nTaskRef = MkName "TaskRef" Refl

nTaskRefItem : Name
nTaskRefItem = MkName "TaskRefItem" Refl

nConApp : Name
nConApp = MkName "conApp" Refl

nConLogin : Name
nConLogin = MkName "con_login" Refl

nAddTaskRefs : Name
nAddTaskRefs = MkName "addTaskRefs" Refl

nAllTaskRefs : Name
nAllTaskRefs = MkName "allTaskRefs" Refl

nAllImpItems : Name
nAllImpItems = MkName "allImpItems" Refl

nCompRef : Name
nCompRef = MkName "CompRef" Refl

nCompRefItem : Name
nCompRefItem = MkName "CompRefItem" Refl

nRawId : Name
nRawId = MkName "rawId" Refl

nAddCompRefs : Name
nAddCompRefs = MkName "addCompRefs" Refl

nAllCompRefs : Name
nAllCompRefs = MkName "allCompRefs" Refl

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

-- Extract every `rk__<hash>` table name from a snapshot's JSON text (each table key `["__grizzle__...","rk__..."]`).
extractRankTableNames : Json -> List String
extractRankTableNames (JObject ms) = case findFirst (\(k, _) => k == "objects") ms of
  Found (_, JArray objs) => concatMap one objs
  _ => []
  where
    one : Json -> List String
    one (JObject oms) = case (findFirst (\(k, _) => k == "kind") oms, findFirst (\(k, _) => k == "key") oms) of
      (Found (_, JString "table"), Found (_, JObject kms)) => case findFirst (\(k, _) => k == "parts") kms of
        Found (_, JArray [JString _, JString tbl]) => if isPrefixOf "rk__" tbl then [tbl] else []
        _ => []
      _ => []
    one _ = []
extractRankTableNames _ = []

assertUnchanged : String -> Answer -> Either String ()
assertUnchanged _ (AnswerMigrations (MkNonEmpty (_, Unchanged) _)) = Right ()
assertUnchanged tag (AnswerMigrations _) = Left (tag ++ ": expected Unchanged, got Folder")
assertUnchanged tag (AnswerRefused rs) = Left (tag ++ ": unexpected refusals: " ++ show (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalDoc l.refusal.kind)) (neToList rs)))
assertUnchanged tag (AnswerIce ice) = Left (tag ++ ": unexpected ICE: " ++ renderDoc (iceDoc ice))
assertUnchanged tag (AnswerUnreadable u) = Left (tag ++ ": unreadable: " ++ u.message)
assertUnchanged tag _ = Left (tag ++ ": unexpected answer")

-- Test 5: Clocked lockGroup (`ks__*` taking moved domain `Email`) and partial-arm claim accessor (`cr__*` / `cw__*`
-- casting moved domain `Email`) consolidating `OldA` -> `Root`.
testConsolidateClockedLockGroup : (0 pg : Pg19Assumed) -> Either String ()
testConsolidateClockedLockGroup pg = do
  let clockGroup = MkLockGroup nTenantClock (MkNonEmpty (MkAttribute nEmailCol tEmail) []) FirstInsertAny LockingKeyed RetentionKept
      clockRel = MkRelation nClockEvent
                   (DefinitionBase (MkNonEmpty nEmailCol [nAt]) (WriteInsertOnly (ClockUnderGroup nTenantClock))
                     (MkNonEmpty (MkBaseAttribute nEmailCol tEmail WritingCaller)
                       [ MkBaseAttribute nStatusCol tStatus WritingCaller
                       , MkBaseAttribute nAt tInt8 WritingStamp ]))
      sessClaims = MkClaims nSess
                     (MkNonEmpty (MkAttribute nArmEmail tStatus) [MkAttribute nArmNote tText64])
                     (ClaimsSum (MkNonEmpty (MkClaimArm nArmA (MkNonEmpty nArmEmail []))
                                            [MkClaimArm nArmB (MkNonEmpty nArmNote [])]))
                     (SourceToken AtPayload)
      qEvents = MkQuery nAllEvents Many []
                  (RelRules (MkNonEmpty
                    (MkRule [MkAtom (SourceRelation nClockEvent) []]
                      [ExprCompare CompareEq (ExprAttribute (safeNat 0) nStatusCol) (ExprClaim nSess nArmEmail)]
                      (MkNonEmpty (MkProjected nEmailCol (HeadTerm (ExprAttribute (safeNat 0) nEmailCol)))
                        [MkProjected nAt (HeadTerm (ExprAttribute (safeNat 0) nAt))]))
                    []))
                  [] [] PremiseNone
      uRecord = oneStratumProgram nRecordEvent ModeCall
                  [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nEmailCol tEmail) [MkAttribute nStatusCol tStatus]))]
                  (MkNonEmpty (oneBranch ChangeInsert nClockEvent (TuplesParam nRows) []) [])
                  [] [] []
      oldA = MkSchema nOldA noNames [emailRef] [statusEnum] [] [clockRel] [] [clockGroup] [] [] [] [] [] [] [] [] [] [] [] [] []
      rootL = MkSchema nRoot (nameSet [nOldA]) [] [] [] [] [] [] [] [sessClaims]
                [ MkPolicy nApp nClockEvent PolicyAll
                , MkPolicy nArmReader nClockEvent (PolicyWhere (ExprCompare CompareEq (ExprField nStatusCol) (ExprClaim nSess nArmEmail))) ]
                [qEvents] [] [uRecord]
                [ MkPrincipal nApp [] [] [nRecordEvent] [] [] [] [] []
                , MkPrincipal nArmReader [nSess] [nAllEvents] [] [] [] [] [] [] ]
                [MkLoginRole nAppLogin (MkNonEmpty nApp [nArmReader]) pos4 pos1000]
                [] [] [] [] []
  d0 <- buildDesc OwnPgSchemas (MkNonEmpty oldA [rootL])
  ans0 <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d0)
  (_, sql0, snap0) <- extractFolder "clock-gen0" ans0
  assertTrue "clock gen0: creates ks__g__OldA__TenantClock taking OldA.Email"
    (isInfixOf "\"__grizzle__Root\".\"ks__g__OldA__TenantClock\"(p__0 timestamptz, p__1 \"OldA\".\"Email\")" sql0)
  assertTrue "clock gen0: creates partial-arm claim accessor cr__Sess__armEmail casting OldA.Status"
    (isInfixOf "\"__grizzle__Root\".\"cr__Sess__armEmail\"() RETURNS \"OldA\".\"Status\"" sql0)
  let layout1 = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nRoot) [])
  d1 <- buildDesc layout1 (MkNonEmpty oldA [rootL])
  ans1 <- runReq pg (migrateBytes "2_consolidate" (JObject [("kind", JString "installed"), ("snapshot", snap0)])
                       (JObject [("kind", JString "predecessor"), ("ordinal", JInt 0)]) d1)
  (_, sql1, snap1) <- extractFolder "clock-gen1" ans1
  assertTrue "clock gen1: zero DROP TABLE" (not (isInfixOf "DROP TABLE" sql1))
  assertTrue "clock gen1: zero CREATE TABLE" (not (isInfixOf "CREATE TABLE" sql1))
  assertTrue "clock gen1: moves Email & Status domains and ClockEvent table"
    (isInfixOf "ALTER DOMAIN \"OldA\".\"Email\" SET SCHEMA \"Root\"" sql1
      && isInfixOf "ALTER DOMAIN \"OldA\".\"Status\" SET SCHEMA \"Root\"" sql1
      && isInfixOf "ALTER TABLE \"OldA\".\"ClockEvent\" SET SCHEMA \"Root\"" sql1)
  assertTrue "clock gen1: ZERO DDL emitted for ks__g__OldA__TenantClock (OID-tracked signature, unmoved body)"
    (not (isInfixOf "CREATE FUNCTION \"__grizzle__Root\".\"ks__g__OldA__TenantClock\"" sql1)
      && not (isInfixOf "CREATE OR REPLACE FUNCTION \"__grizzle__Root\".\"ks__g__OldA__TenantClock\"" sql1)
      && not (isInfixOf "DROP FUNCTION \"__grizzle__Root\".\"ks__g__OldA__TenantClock\"" sql1))
  assertTrue "clock gen1: replaces partial-arm cr__Sess__armEmail in place (body casts Root.Status, no DROP FUNCTION)"
    (isInfixOf "CREATE OR REPLACE FUNCTION \"__grizzle__Root\".\"cr__Sess__armEmail\"() RETURNS \"Root\".\"Status\"" sql1
      && not (isInfixOf "DROP FUNCTION \"__grizzle__Root\".\"cr__Sess__armEmail\"" sql1))
  assertTrue "clock gen1: drops OldA schema" (isInfixOf "DROP SCHEMA \"OldA\"" sql1)
  -- Re-drafting on post-consolidation snapshot must be Unchanged
  ans2 <- runReq pg (migrateBytes "3_noop" (JObject [("kind", JString "following"), ("previous", snap0), ("snapshot", snap1)])
                       (JObject [("kind", JString "none")]) d1)
  assertUnchanged "clock-gen2-noop" ans2

-- Test 6: Rank index (`rk__*` + `rf__*`) on a stored derived relation with a moved domain scope column consolidating
-- `OldA` -> `Root`: 0 CREATE TABLE rk__*, 0 INSERT INTO rk__*, 0 DROP TABLE rk__*, byte-identical rk__* table name.
testConsolidateRankIndex : (0 pg : Pg19Assumed) -> Either String ()
testConsolidateRankIndex pg = do
  let memberRel = MkRelation nMember
                    (DefinitionBase (MkNonEmpty nEmailCol [nId]) (WriteInsertOnly ClockOwnRows)
                      (MkNonEmpty (MkBaseAttribute nEmailCol tEmail WritingCaller)
                        [MkBaseAttribute nId tInt8 WritingCaller]))
      metaRel = MkRelation nBucketMeta
                  (DefinitionBase (MkNonEmpty nEmailCol []) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute nEmailCol tEmail WritingCaller)
                      [MkBaseAttribute nCode tInt8 WritingCaller]))
      noteRel = MkRelation nDirectNote
                  (DefinitionBase (MkNonEmpty nEmailCol [nId]) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute nEmailCol tEmail WritingCaller)
                      [MkBaseAttribute nId tInt8 WritingCaller]))
      liveEntryRel = MkRelation nLiveEntry
                       (DefinitionDerived DerivedKeyInferred
                         (MkNonEmpty (MkAttribute nEmailCol tEmail) [MkAttribute nId tInt8])
                         (RelRules (MkNonEmpty
                           (MkRule [ MkAtom (SourceRelation nMember) []
                                   , MkAtom (SourceRelation nBucketMeta) [MkBinding nEmailCol (ExprAttribute (safeNat 0) nEmailCol)] ]
                             []
                             (MkNonEmpty (MkProjected nEmailCol (HeadTerm (ExprAttribute (safeNat 0) nEmailCol)))
                               [MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId))]))
                           [ MkRule [MkAtom (SourceRelation nDirectNote) []] []
                               (MkNonEmpty (MkProjected nEmailCol (HeadTerm (ExprAttribute (safeNat 0) nEmailCol)))
                                 [MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId))]) ]))
                         [])
      qPaged = MkQuery nPagedEntries Many [MkParam nEmailCol (ParamScalar tEmail)]
                 (RelPage
                   (RelRules (MkNonEmpty
                     (MkRule [MkAtom (SourceRelation nLiveEntry) [MkBinding nEmailCol (ExprParam nEmailCol)]] []
                       (MkNonEmpty (MkProjected nEmailCol (HeadTerm (ExprParam nEmailCol)))
                         [MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId))]))
                     []))
                   (MkNonEmpty (MkOrdering nId Ascending) [])
                   PagePositioned)
                 [] [] PremiseNone
      uMembers = oneStratumProgram nAddMembers ModeCall
                   [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nEmailCol tEmail) [MkAttribute nId tInt8]))]
                   (MkNonEmpty (oneBranch ChangeInsert nMember (TuplesParam nRows) []) []) [] [] []
      uMetas = oneStratumProgram nAddMetas ModeCall
                 [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nEmailCol tEmail) [MkAttribute nCode tInt8]))]
                 (MkNonEmpty (oneBranch ChangeInsert nBucketMeta (TuplesParam nRows) []) []) [] [] []
      uNotes = oneStratumProgram nAddNotes ModeCall
                 [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nEmailCol tEmail) [MkAttribute nId tInt8]))]
                 (MkNonEmpty (oneBranch ChangeInsert nDirectNote (TuplesParam nRows) []) []) [] [] []
      oldA = MkSchema nOldA noNames [emailRef] [] [] [memberRel, metaRel, noteRel, liveEntryRel] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []
      rootL = MkSchema nRoot (nameSet [nOldA]) [] [] [] [] [] [] [] []
                [ MkPolicy nApp nMember PolicyAll, MkPolicy nApp nBucketMeta PolicyAll
                , MkPolicy nApp nDirectNote PolicyAll, MkPolicy nApp nLiveEntry PolicyAll ]
                [qPaged] [] [uMembers, uMetas, uNotes]
                [MkPrincipal nApp [] [nPagedEntries] [nAddMembers, nAddMetas, nAddNotes] [] [] [] [] []]
                [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
                [] [] [] [] []
  d0 <- buildDesc OwnPgSchemas (MkNonEmpty oldA [rootL])
  ans0 <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d0)
  (_, sql0, snap0) <- extractFolder "rank-gen0" ans0
  let rkTables0 = extractRankTableNames snap0
  assertTrue ("rank gen0: expected exactly 1 rk__* table, got " ++ show rkTables0) (length rkTables0 == 1)
  assertTrue "rank gen0: creates rk__* table" (isInfixOf "CREATE TABLE \"__grizzle__Root\".\"rk__" sql0 || isInfixOf "CREATE TABLE \"__grizzle__Root\".rk__" sql0)
  let layout1 = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nRoot) [])
  d1 <- buildDesc layout1 (MkNonEmpty oldA [rootL])
  ans1 <- runReq pg (migrateBytes "2_consolidate" (JObject [("kind", JString "installed"), ("snapshot", snap0)])
                       (JObject [("kind", JString "predecessor"), ("ordinal", JInt 0)]) d1)
  (fs1, sql1, snap1) <- extractFolder "rank-gen1" ans1
  let rkTables1 = extractRankTableNames snap1
  assertTrue ("rank gen1: rk__* table name must stay 100% identical with 0 orphans (before=" ++ show rkTables0 ++ ", after=" ++ show rkTables1 ++ ")")
    (rkTables1 == rkTables0)
  assertTrue "rank gen1: ZERO CREATE TABLE (no rk__* rebuild)" (not (isInfixOf "CREATE TABLE" sql1))
  assertTrue "rank gen1: ZERO top-level INSERT INTO (no rk__* row copy)"
    (not (any (\(_, txt) => isPrefixOf "INSERT INTO " txt || isInfixOf "\nINSERT INTO " txt) fs1))
  assertTrue "rank gen1: ZERO DROP TABLE (no rk__* drop)" (not (isInfixOf "DROP TABLE" sql1))
  assertTrue "rank gen1: moves Email domain and LiveEntry table"
    (isInfixOf "ALTER DOMAIN \"OldA\".\"Email\" SET SCHEMA \"Root\"" sql1
      && isInfixOf "ALTER TABLE \"OldA\".\"LiveEntry\" SET SCHEMA \"Root\"" sql1)
  assertTrue "rank gen1: creates new rf__* rank functions and drops old rf__* (and old maintain fn uses post-move Root.Email)"
    (isInfixOf "CREATE FUNCTION \"__grizzle__Root\".rf__" sql1
      && isInfixOf "DROP FUNCTION \"__grizzle__Root\".rf__" sql1
      && not (any (\(_, txt) => isInfixOf "DROP FUNCTION " txt && isInfixOf "\"OldA\".\"Email\"" txt) fs1))
  assertTrue "rank gen1: drops OldA schema" (isInfixOf "DROP SCHEMA \"OldA\"" sql1)
  ans2 <- runReq pg (migrateBytes "3_noop" (JObject [("kind", JString "following"), ("previous", snap0), ("snapshot", snap1)])
                       (JObject [("kind", JString "none")]) d1)
  assertUnchanged "rank-gen2-noop" ans2

-- Test 7: Den-flow layer (empty authored `relations`/`enumerations`, populated exclusively by `expandFlows`)
-- consolidating `FlowLayer` -> `Root`: refuses undeclared retirement (GZ1016), emits zero DROP/CREATE TABLE,
-- moves all Den-flow domains & tables via SET SCHEMA, drops `FlowLayer`, and re-drafts Unchanged.
testConsolidateDenFlowLayer : (0 pg : Pg19Assumed) -> Either String ()
testConsolidateDenFlowLayer pg = do
  let emptyFinish = MkFinish [] (MkPayload []) ErrorNever [] AgainUntilSettled AgainUntilSettled CommitNothing
      sweepRoot = MkRoot nSweep TriggerCommanded RootGiven (MkPayload []) [] emptyFinish Shared WindowAlways PreconditionNone
      sweepsFlow = MkFlow nSweeps nFlowApp [] [] [sweepRoot] [] [] []
      flowLayer = MkSchema nFlowLayer noNames [] [] [] [] [] [] [] [] [] [] [] []
                    [MkPrincipal nFlowApp [] [] [] [] [] [] [] []]
                    [] [] [] [] [sweepsFlow] []
      rootLayer = MkSchema nRoot (nameSet [nFlowLayer]) [] [] [] [summaryRel] [] [] [] []
                    [MkPolicy nApp nSummary PolicyAll]
                    [qAllSummaries] [] [uAddSummaries]
                    [MkPrincipal nApp [] [nAllSummaries] [nAddSummaries] [] [] [] [] []]
                    [MkLoginRole nAppLogin (MkNonEmpty nApp [nFlowApp]) pos4 pos1000]
                    [] [] [] [] []
  d0 <- buildDesc OwnPgSchemas (MkNonEmpty flowLayer [rootLayer])
  ans0 <- runReq pg (migrateBytes "1_init" (JObject [("kind", JString "fresh")]) (JObject [("kind", JString "none")]) d0)
  (_, sql0, snap0) <- extractFolder "den-gen0" ans0
  assertTrue "den gen0: creates FlowLayer schema and Den flow tables in FlowLayer"
    (isInfixOf "CREATE SCHEMA \"FlowLayer\"" sql0 && isInfixOf "CREATE TABLE \"FlowLayer\".\"Sweeps" sql0)
  let layout1 = MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nFlowLayer nRoot) [])
  d1 <- buildDesc layout1 (MkNonEmpty flowLayer [rootLayer])
  -- Without retirement: schemaMoveConflicts MUST detect the Den-flow layer move and refuse GZ1016
  ansNoRet <- runReq pg (migrateBytes "2_unretired" (JObject [("kind", JString "installed"), ("snapshot", snap0)])
                          (JObject [("kind", JString "none")]) d1)
  case ansNoRet of
    AnswerRefused rs =>
      assertTrue "den undeclared: expected GZ1016"
        (any (\l => refusalCode l.refusal == "GZ1016") (neToList rs))
    _ => Left "den undeclared: expected GZ1016 when moving Den-flow layer without retirement"
  -- With declared retirement: zero-copy SET SCHEMA for every Den-flow table & domain, zero DROP/CREATE TABLE
  ans1 <- runReq pg (migrateBytes "2_consolidate" (JObject [("kind", JString "installed"), ("snapshot", snap0)])
                       (JObject [("kind", JString "predecessor"), ("ordinal", JInt 0)]) d1)
  (_, sql1, snap1) <- extractFolder "den-gen1" ans1
  assertTrue "den gen1: ZERO DROP TABLE" (not (isInfixOf "DROP TABLE" sql1))
  assertTrue "den gen1: ZERO CREATE TABLE" (not (isInfixOf "CREATE TABLE" sql1))
  assertTrue "den gen1: emits ALTER TABLE FlowLayer.Sweeps* SET SCHEMA Root"
    (isInfixOf "ALTER TABLE \"FlowLayer\".\"Sweeps" sql1 && isInfixOf "SET SCHEMA \"Root\"" sql1)
  assertTrue "den gen1: emits ALTER DOMAIN FlowLayer.Sweeps* SET SCHEMA Root"
    (isInfixOf "ALTER DOMAIN \"FlowLayer\".\"Sweeps" sql1)
  assertTrue "den gen1: drops FlowLayer schema" (isInfixOf "DROP SCHEMA \"FlowLayer\"" sql1)
  -- Re-drafting on post-consolidation snapshot must be Unchanged (also checks expanded snapshotPriorIndexesWith)
  ans2 <- runReq pg (migrateBytes "3_noop" (JObject [("kind", JString "following"), ("previous", snap0), ("snapshot", snap1)])
                       (JObject [("kind", JString "none")]) d1)
  assertUnchanged "den-gen2-noop" ans2

-- Test 8: Stationary co-bundled consumer holding a native cross-installation FK (`TaskRefItem`) onto a publisher
-- table (`OldA.Item`) that consolidates into `PubRoot`: publisher emits zero-copy `SET SCHEMA` + `DROP SCHEMA`,
-- stationary consumer requires NO retirement, hits ZERO `GZ0090`, produces a 0-SQL-file restamp updating its
-- snapshot FK target to `"PubRoot"."Item"`, and subsequent re-draft is `Unchanged` for both installations.
testConsolidateCrossInstallFk : (0 pg : Pg19Assumed) -> Either String ()
testConsolidateCrossInstallFk pg = do
  let pubItemRel = MkRelation nItem
                     (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller) [MkBaseAttribute nLabel tText64 WritingCaller]))
      pubOldA = MkSchema nOldA noNames [] [] [] [pubItemRel] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []
      pubPublication = MkPublication nPubItems nItem (MkNonEmpty nId [nLabel]) (MkNonEmpty (MkRecipient nFkCon nConApp) [])
      qPubItems = MkQuery nAllItems Many []
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation nItem) []] []
                        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                          [MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel))]))
                      []))
                    [] [nItem] PremiseNone
      uPubItems = oneStratumProgram nAddItems ModeCall
                    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nLabel tText64]))]
                    (MkNonEmpty (oneBranch ChangeInsert nItem (TuplesParam nRows) []) []) [] [] []
      pubRootL = MkSchema nPubRoot (nameSet [nOldA]) [] [] [] [] [] [] [] []
                   [MkPolicy nApp nItem PolicyAll]
                   [qPubItems] [] [uPubItems]
                   [MkPrincipal nApp [] [nAllItems] [nAddItems] [] [] [] [] []]
                   [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
                   [] [pubPublication] [] [] []
      impItemRel = MkRelation nImpItem
                     (DefinitionImported (MkNonEmpty nId [])
                       (MkImportSource nPubRoot nPubRoot nPubItems SameBundle)
                       (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nLabel tText64]))
      taskRefRel = MkRelation nTaskRef
                     (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller) [MkBaseAttribute nItemId tInt8 WritingCaller]))
      crossFk = MkConstraint nTaskRefItem Hidden
                  (RuleInclusion
                    (MkSide nTaskRef (MkNonEmpty (TermAttribute nItemId) []) [])
                    (MkSide nImpItem (MkNonEmpty (TermAttribute nId) []) []))
      qConImp = MkQuery nAllImpItems Many []
                  (RelRules (MkNonEmpty
                    (MkRule [MkAtom (SourceRelation nImpItem) []] []
                      (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                        [MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel))]))
                    []))
                  [] [nImpItem] PremiseNone
      qConTasks = MkQuery nAllTaskRefs Many []
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation nTaskRef) []] []
                        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                          [MkProjected nItemId (HeadTerm (ExprAttribute (safeNat 0) nItemId))]))
                      []))
                    [] [nTaskRef] PremiseNone
      uConTasks = oneStratumProgram nAddTaskRefs ModeCall
                    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nItemId tInt8]))]
                    (MkNonEmpty (oneBranch ChangeInsert nTaskRef (TuplesParam nRows) []) []) [] [] []
      conLayer = MkSchema nFkCon noNames [] [] [] [impItemRel, taskRefRel] [crossFk] [] [] []
                   [MkPolicy nConApp nTaskRef PolicyAll]
                   [qConImp, qConTasks] [] [uConTasks]
                   [MkPrincipal nConApp [] [nAllImpItems, nAllTaskRefs] [nAddTaskRefs] [] [] [] [] []]
                   [MkLoginRole nConLogin (MkNonEmpty nConApp []) pos4 pos1000]
                   [] [] [] [] []
  pub0 <- buildDesc OwnPgSchemas (MkNonEmpty pubOldA [pubRootL])
  pub1 <- buildDesc (MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nPubRoot) [])) (MkNonEmpty pubOldA [pubRootL])
  conD <- buildDesc OwnPgSchemas (MkNonEmpty conLayer [])
  let freshH = JObject [("kind", JString "fresh")]
      noRet = JObject [("kind", JString "none")]
  ans0 <- runReq pg (bundleReq conD "1_init" freshH noRet pub0 freshH noRet)
  (conSql0, conSnap0, pubSnap0) <- extractTwo "cross-fk-gen0" ans0
  assertTrue "cross-fk gen0: consumer FK references OldA.Item"
    (isInfixOf "REFERENCES \"OldA\".\"Item\"" conSql0)
  ans1 <- runReq pg (bundleReq conD "2_consolidate"
                       (JObject [("kind", JString "installed"), ("snapshot", pubSnap0)])
                       (JObject [("kind", JString "predecessor"), ("ordinal", JInt 0)])
                       pub1
                       (JObject [("kind", JString "installed"), ("snapshot", conSnap0)])
                       noRet)
  (conFs1, conSnap1, pubSql1, pubSnap1) <- extractTwoRestamp "cross-fk-gen1" ans1
  assertTrue "cross-fk gen1: consumer restamp emits 0 SQL files" (null conFs1)
  let conSnap1Text = printJson conSnap1
  assertTrue "cross-fk gen1: consumer restamped snapshot references PubRoot.Item (not OldA.Item)"
    (isInfixOf "REFERENCES \\\"PubRoot\\\".\\\"Item\\\"" conSnap1Text && not (isInfixOf "OldA" conSnap1Text))
  assertTrue "cross-fk gen1: publisher moves OldA.Item -> PubRoot with zero DROP/CREATE TABLE and drops OldA"
    (isInfixOf "ALTER TABLE \"OldA\".\"Item\" SET SCHEMA \"PubRoot\"" pubSql1
      && isInfixOf "DROP SCHEMA \"OldA\"" pubSql1
      && not (isInfixOf "DROP TABLE" pubSql1)
      && not (isInfixOf "CREATE TABLE" pubSql1))
  ans2 <- runReq pg (bundleReq conD "3_noop"
                       (JObject [("kind", JString "following"), ("previous", pubSnap0), ("snapshot", pubSnap1)])
                       noRet pub1
                       (JObject [("kind", JString "following"), ("previous", conSnap0), ("snapshot", conSnap1)])
                       noRet)
  assertBothUnchanged "cross-fk-gen2" ans2
  where
    bundleReq : SemanticDesc -> String -> Json -> Json -> SemanticDesc -> Json -> Json -> Bytes
    bundleReq conD folder hPub rPub dPub hCon rCon =
      envelopeOf (JObject
        [ ("authorization", JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])])
        , ("installations", JArray
            [ JObject
                [ ("folder", JString folder), ("history", hCon), ("input", encodeInputJson (unspanned conD (MkEmitMap [])))
                , ("installer", JString "managedAdministrator"), ("planAdvice", JString "off"), ("retirePredecessor", rCon), ("steps", JArray []) ]
            , JObject
                [ ("folder", JString folder), ("history", hPub), ("input", encodeInputJson (unspanned dPub (MkEmitMap [])))
                , ("installer", JString "managedAdministrator"), ("planAdvice", JString "off"), ("retirePredecessor", rPub), ("steps", JArray []) ] ])
        , ("kind", JString "migrateNew") ])

    extractTwo : String -> Answer -> Either String (String, Json, Json)
    extractTwo _ (AnswerMigrations (MkNonEmpty (_, Folder conFs cS _) [(_, Folder _ pS _)])) =
      Right (concat (map snd (mapToList conFs)), cS, pS)
    extractTwo tag (AnswerRefused rs) = Left (tag ++ " refused: " ++ show (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalDoc l.refusal.kind)) (neToList rs)))
    extractTwo tag (AnswerIce ice) = Left (tag ++ " ICE: " ++ renderDoc (iceDoc ice))
    extractTwo tag _ = Left (tag ++ ": expected two folders")

    extractTwoRestamp : String -> Answer -> Either String (List (String, String), Json, String, Json)
    extractTwoRestamp _ (AnswerMigrations (MkNonEmpty (_, Folder cFs cS _) [(_, Folder pFs pS _)])) =
      Right (mapToList cFs, cS, concat (map snd (mapToList pFs)), pS)
    extractTwoRestamp tag (AnswerRefused rs) = Left (tag ++ " refused: " ++ show (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalDoc l.refusal.kind)) (neToList rs)))
    extractTwoRestamp tag (AnswerIce ice) = Left (tag ++ " ICE: " ++ renderDoc (iceDoc ice))
    extractTwoRestamp tag _ = Left (tag ++ ": expected Restamped consumer + Drafted publisher")

    assertBothUnchanged : String -> Answer -> Either String ()
    assertBothUnchanged _ (AnswerMigrations (MkNonEmpty (_, Unchanged) [(_, Unchanged)])) = Right ()
    assertBothUnchanged tag (AnswerRefused rs) = Left (tag ++ " refused: " ++ show (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalDoc l.refusal.kind)) (neToList rs)))
    assertBothUnchanged tag (AnswerIce ice) = Left (tag ++ " ICE: " ++ renderDoc (iceDoc ice))
    assertBothUnchanged tag _ = Left (tag ++ ": expected both Unchanged")

-- Test 9: Independent consumer importing from an external publisher (`ExternalCatalog`, `PinnedDigest`) whose
-- closed insert-only base table (`OldA.Item`) is consolidated into PG schema `"PubRoot"` via `pgSchemas`:
-- verifies BOTH a plain stored child column (`TaskRef.itemId`) AND a `g.computed` widening child column
-- (`CompRef.itemId = cast(int8, rawId)`) emit `REFERENCES "PubRoot"."Item" ("id")` (never `"OldA"."Item"`),
-- pass `generate`, `plan`, `migrateNew` (including `externalStoredObjectsOf` stubbing `"PubRoot"."Item"`), and
-- round-trip cleanly on post-snapshot `generate`.
testExternalPgSchemaCrossFk : (0 pg : Pg19Assumed) -> Either String ()
testExternalPgSchemaCrossFk pg = do
  let pubItemRel = MkRelation nItem
                     (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller) [MkBaseAttribute nLabel tText64 WritingCaller]))
      pubOldA = MkSchema nOldA noNames [] [] [] [pubItemRel] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []
      pubPublication = MkPublication nPubItems nItem (MkNonEmpty nId [nLabel]) (MkNonEmpty (MkRecipient nFkCon nConApp) [])
      qPubItems = MkQuery nAllItems Many []
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation nItem) []] []
                        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                          [MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel))]))
                      []))
                    [] [nItem] PremiseNone
      uPubItems = oneStratumProgram nAddItems ModeCall
                    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nLabel tText64]))]
                    (MkNonEmpty (oneBranch ChangeInsert nItem (TuplesParam nRows) []) []) [] [] []
      pubRootL = MkSchema nPubRoot (nameSet [nOldA]) [] [] [] [] [] [] [] []
                   [MkPolicy nApp nItem PolicyAll]
                   [qPubItems] [] [uPubItems]
                   [MkPrincipal nApp [] [nAllItems] [nAddItems] [] [] [] [] []]
                   [MkLoginRole nAppLogin (MkNonEmpty nApp []) pos4 pos1000]
                   [] [pubPublication] [] [] []
  pubD <- buildDesc (MappedPgSchemas (MkNonEmpty (MkPgSchemaBinding nOldA nPubRoot) [])) (MkNonEmpty pubOldA [pubRootL])
  let freshH = JObject [("kind", JString "fresh")]
      noRet = JObject [("kind", JString "none")]
  pubAns <- runReq pg (migrateBytes "1_init" freshH noRet pubD)
  (pubSql, ifaceJson) <- extractPubExport "ext-pgschema-pub" pubAns
  assertTrue "ext-pgschema pub: grants REFERENCES on PubRoot.Item to offer role"
    (isInfixOf "GRANT REFERENCES (\"id\") ON TABLE \"PubRoot\".\"Item\" TO \"o__PubRoot__FkCon\"" pubSql)
  ext <- either (\(p, m) => Left ("readExternalCatalog failed at " ++ printJsonPath p ++ ": " ++ m)) Right
           (readExternalCatalog ifaceJson)
  let pubDef = (neHead ext.publications).definition
  let impItemRel = MkRelation nImpItem
                     (DefinitionImported (MkNonEmpty nId [])
                       (MkImportSource nPubRoot nPubRoot nPubItems (PinnedDigest pubDef))
                       (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nLabel tText64]))
      taskRefRel = MkRelation nTaskRef
                     (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller) [MkBaseAttribute nItemId tInt8 WritingCaller]))
      compRefRel = MkRelation nCompRef
                     (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute nId tInt8 WritingCaller)
                         [ MkBaseAttribute nRawId (TypeScalar ScalarNatural) WritingCaller
                         , MkBaseAttribute nItemId tInt8 (WritingComputed (ExprCast tInt8 (ExprField nRawId))) ]))
      crossFk = MkConstraint nTaskRefItem Hidden
                  (RuleInclusion
                    (MkSide nTaskRef (MkNonEmpty (TermAttribute nItemId) []) [])
                    (MkSide nImpItem (MkNonEmpty (TermAttribute nId) []) []))
      compFk = MkConstraint nCompRefItem Hidden
                 (RuleInclusion
                   (MkSide nCompRef (MkNonEmpty (TermAttribute nItemId) []) [])
                   (MkSide nImpItem (MkNonEmpty (TermAttribute nId) []) []))
      qConImp = MkQuery nAllImpItems Many []
                  (RelRules (MkNonEmpty
                    (MkRule [MkAtom (SourceRelation nImpItem) []] []
                      (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                        [MkProjected nLabel (HeadTerm (ExprAttribute (safeNat 0) nLabel))]))
                    []))
                  [] [nImpItem] PremiseNone
      qConTasks = MkQuery nAllTaskRefs Many []
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation nTaskRef) []] []
                        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                          [MkProjected nItemId (HeadTerm (ExprAttribute (safeNat 0) nItemId))]))
                      []))
                    [] [nTaskRef] PremiseNone
      qConComps = MkQuery nAllCompRefs Many []
                    (RelRules (MkNonEmpty
                      (MkRule [MkAtom (SourceRelation nCompRef) []] []
                        (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
                          [MkProjected nItemId (HeadTerm (ExprAttribute (safeNat 0) nItemId))]))
                      []))
                    [] [nCompRef] PremiseNone
      uConTasks = oneStratumProgram nAddTaskRefs ModeCall
                    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nItemId tInt8]))]
                    (MkNonEmpty (oneBranch ChangeInsert nTaskRef (TuplesParam nRows) []) []) [] [] []
      uConComps = oneStratumProgram nAddCompRefs ModeCall
                    [MkParam nRows (ParamRelation (MkNonEmpty (MkAttribute nId tInt8) [MkAttribute nRawId (TypeScalar ScalarNatural)]))]
                    (MkNonEmpty (oneBranch ChangeInsert nCompRef (TuplesParam nRows) []) []) [] [] []
      conLayer = MkSchema nFkCon noNames [] [] [] [impItemRel, taskRefRel, compRefRel] [crossFk, compFk] [] [] []
                   [MkPolicy nConApp nTaskRef PolicyAll, MkPolicy nConApp nCompRef PolicyAll]
                   [qConImp, qConTasks, qConComps] [] [uConTasks, uConComps]
                   [MkPrincipal nConApp [] [nAllImpItems, nAllTaskRefs, nAllCompRefs] [nAddTaskRefs, nAddCompRefs] [] [] [] [] []]
                   [MkLoginRole nConLogin (MkNonEmpty nConApp []) pos4 pos1000]
                   [] [] [] [] []
  conD <- buildDesc OwnPgSchemas (MkNonEmpty conLayer [])
  genAns <- runReq pg (extGenReq ifaceJson freshH conD)
  case genAns of
    AnswerGenerated _ => Right ()
    other => Left (errMsg "ext-pgschema generate" other)
  planAns <- runReq pg (extPlanReq ifaceJson freshH conD)
  case planAns of
    AnswerPlans _ => Right ()
    other => Left (errMsg "ext-pgschema plan" other)
  migAns <- runReq pg (extMigReq ifaceJson "1_init" freshH conD)
  (_, conSql, conSnap) <- extractFolder "ext-pgschema migrateNew" migAns
  assertTrue ("ext-pgschema consumer: expected 2 FKs referencing \"PubRoot\".\"Item\" (\"id\"), got:\n" ++ conSql)
    (countSubstr "REFERENCES \"PubRoot\".\"Item\" (\"id\")" conSql == 2)
  assertTrue ("ext-pgschema consumer: must NEVER emit OldA in SQL:\n" ++ conSql)
    (not (isInfixOf "OldA" conSql))
  genAns2 <- runReq pg (extGenReq ifaceJson (JObject [("kind", JString "installed"), ("snapshot", conSnap)]) conD)
  case genAns2 of
    AnswerGenerated _ => Right ()
    other => Left (errMsg "ext-pgschema generate after snapshot" other)
  where
    errMsg : String -> Answer -> String
    errMsg tag (AnswerRefused rs) = tag ++ " refused: " ++ show (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalDoc l.refusal.kind)) (neToList rs))
    errMsg tag (AnswerIce ice) = tag ++ " ICE: " ++ renderDoc (iceDoc ice)
    errMsg tag (AnswerUnreadable u) = tag ++ " unreadable: " ++ u.message
    errMsg tag _ = tag ++ ": unexpected answer"

    extractPubExport : String -> Answer -> Either String (String, Json)
    extractPubExport _ (AnswerMigrations (MkNonEmpty (_, Folder files _ (Exports rec)) [])) =
      Right (concat (map snd (mapToList files)), rec)
    extractPubExport tag other = Left (errMsg tag other)

    extGenReq : Json -> Json -> SemanticDesc -> Bytes
    extGenReq extJ hist d =
      envelopeOf (JObject
        [ ("externalCatalogs", JArray [extJ])
        , ("installations", JArray
            [ JObject
                [ ("history", hist), ("input", encodeInputJson (unspanned d (MkEmitMap [])))
                , ("installer", JString "managedAdministrator"), ("planAdvice", JString "off") ] ])
        , ("kind", JString "generate") ])

    extPlanReq : Json -> Json -> SemanticDesc -> Bytes
    extPlanReq extJ hist d =
      envelopeOf (JObject
        [ ("authorization", JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])])
        , ("externalCatalogs", JArray [extJ])
        , ("installations", JArray
            [ JObject
                [ ("history", hist), ("input", encodeInputJson (unspanned d (MkEmitMap [])))
                , ("installer", JString "managedAdministrator"), ("planAdvice", JString "off")
                , ("retirePredecessor", JObject [("kind", JString "none")]), ("steps", JArray []) ] ])
        , ("kind", JString "plan") ])

    extMigReq : Json -> String -> Json -> SemanticDesc -> Bytes
    extMigReq extJ folder hist d =
      envelopeOf (JObject
        [ ("authorization", JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])])
        , ("externalCatalogs", JArray [extJ])
        , ("installations", JArray
            [ JObject
                [ ("folder", JString folder), ("history", hist), ("input", encodeInputJson (unspanned d (MkEmitMap [])))
                , ("installer", JString "managedAdministrator"), ("planAdvice", JString "off")
                , ("retirePredecessor", JObject [("kind", JString "none")]), ("steps", JArray []) ] ])
        , ("kind", JString "migrateNew") ])

runAll : (0 pg : Pg19Assumed) -> Either String ()
runAll pg = do
  testFreshSingleSchema pg
  testCollisionsAndReserved pg
  testConsolidateIntoExistingRoot pg
  testConsolidateIntoNewSchema pg
  testByteIdenticalRegression pg
  testConsolidateClockedLockGroup pg
  testConsolidateRankIndex pg
  testConsolidateDenFlowLayer pg
  testConsolidateCrossInstallFk pg
  testExternalPgSchemaCrossFk pg

covering
main : IO ()
main = do
  pg <- assumePg19
  case runAll pg of
    Right () => putStrLn "grizzle-compile-single-schema-test: 10/10 passed"
    Left err => do
      putStrLn ("grizzle-compile-single-schema-test FAILED: " ++ err)
      exitWith (ExitFailure 1)
