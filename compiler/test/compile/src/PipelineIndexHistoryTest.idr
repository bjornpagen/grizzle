||| End-to-end compiler pipeline tests for history-aware B-tree index planning (`Grizzle.Ddl.Snapshot.priorIndexOf`,
||| `Grizzle.Analysis.Index.planIndexesWith`, `Grizzle.Plan.Catalogue.planCatalogueWith`,
||| `Grizzle.Compile.Pipeline.answer`):
|||
||| 1. `priorIndexOf` round-trips nominal non-unique, non-partial plain-column B-tree indexes (ascending and mixed
|||    DESC, quoted camelCase identifiers) and rejects unique, partial, INCLUDE, expression, GIN trigram, Hash,
|||    and GiST indexes.
||| 2. Expand-window wider-index reuse & online `--contract` swap:
|||    - M1 creates `(a, b, c)` on `Fact`; `generate` against S1 agrees with S1's contractId and advice.
|||    - M2 (expand) simplifies query to `(a, b)` -> M2 emits ZERO `CREATE INDEX` and ZERO `DROP INDEX`, reuses
|||      `(a, b, c)`, redrafting M2 returns `Unchanged`, and `generate` against S2 agrees with S2's contractId!
|||    - M3 (`--contract`) creates `(a, b)` online (`CREATE INDEX CONCURRENTLY`) BEFORE dropping `(a, b, c)` online
|||      (`DROP INDEX CONCURRENTLY`), both `-- grizzle: no-transaction`; S3 holds `(a, b)` alone; `generate` against
|||      S3 agrees with S3's contractId and advice; redrafting M3 (expand) returns `Unchanged`!
||| 3. Column-order permutation stability:
|||    - M1 has queries on `(b)` and `(a, b, c)` on `Note` -> creates `(b, a, c)`.
|||    - M2 (expand) drops the `(b)` query leaving `(a, b, c)` -> M2 emits ZERO `CREATE INDEX` and ZERO `DROP INDEX`,
|||      preserves `(b, a, c)` (never building a permuted duplicate `(a, b, c)`), and `generate` agrees with S2!
|||    - M3 (`--contract`) keeps `(b, a, c)` with ZERO index churn, and `generate` agrees with S3!
module PipelineIndexHistoryTest

import Data.List
import Data.List1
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
import Grizzle.Name
import Grizzle.UserName.Literal
import Grizzle.Encoding.Sha256
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Index
import Grizzle.Migrate.Installation
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

pp : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
pp s {ok} = MkProjectPath s ok

int4 : TypeDesc
int4 = TypeScalar ScalarInt4

pos10 : PositiveInt
pos10 = MkPositiveInt 10 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

-- ---------------------------------------------------------------------------------------------------------------
-- Part 1: `Ddl.Snapshot.priorIndexOf` round-trip and rejection checks

priorIndexParserChecks : List (String, Bool)
priorIndexParserChecks =
  let schId = identLit (userNameLit "Canon")
      tblId = identLit (userNameLit "CanonFacts")
      docId = identLit (userNameLit "docId")
      decAt = identLit (userNameLit "decidedAt")
      decBy = identLit (userNameLit "decidedBy")
      idxNm = identLit (userNameLit "idx_test")
      tq = spellIn (UserSchema schId) (UserRelation tblId)
      mkCol : IdentName -> SortDir -> IndexKey
      mkCol c d = KeyColumn (spell (UserColumn c)) DefaultOpClass d
      rel = MkQualName (MkSchemaName "Canon") (userNameLit "CanonFacts")
      -- 1. Plain non-unique ascending B-tree index
      plainAsc = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex NonUniqueIndex (MkNonEmpty (mkCol docId SortAsc) [mkCol decAt SortAsc, mkCol decBy SortAsc]) [] Refl)
        AllRows)
      -- 2. Plain non-unique B-tree index with mixed DESC direction
      plainMixed = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex NonUniqueIndex (MkNonEmpty (mkCol docId SortAsc) [mkCol decAt SortDesc]) [] Refl)
        AllRows)
      -- 3. Unique B-tree index -> rejected
      uniqBtree = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex UniqueIndex (MkNonEmpty (mkCol docId SortAsc) []) [] Refl) AllRows)
      -- 4. Partial non-unique B-tree index -> rejected
      partialBtree = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex NonUniqueIndex (MkNonEmpty (mkCol docId SortAsc) []) [] Refl)
        (Partial (ELit (LitBool True))))
      -- 5. B-tree index with INCLUDE -> rejected
      incBtree = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex NonUniqueIndex (MkNonEmpty (mkCol docId SortAsc) []) [spell (UserColumn decAt)] Refl)
        AllRows)
      -- 6. Expression B-tree index -> rejected
      exprBtree = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyExpr (EUnqualCol (spell (UserColumn docId))) DefaultOpClass) []) [] Refl)
        AllRows)
      -- 7. Non-default opclass B-tree index -> rejected
      opClassBtree = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (BtreeIndex NonUniqueIndex
          (MkNonEmpty (KeyColumn (spell (UserColumn docId)) (NamedOpClass tq) SortAsc) []) [] Refl)
        AllRows)
      -- 8. GIN trigram index -> rejected
      ginTrgm = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (GinIndex (MkNonEmpty (KeyColumn (spell (UserColumn docId)) GinTrgmOps SortAsc) []) GinFastUpdateOff Refl)
        AllRows)
      -- 9. Hash index -> rejected
      hashIdx = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (HashIndex (mkCol docId SortAsc)) AllRows)
      -- 10. GiST index -> rejected
      gistIdx = DbIndex {ev = NoBodies} (MkIndexObj (spell (UserRelation idxNm)) tq
        (GistIndex (MkNonEmpty (mkCol docId SortAsc) []) [] Refl) AllRows)
      samePrior : PriorIndex -> PriorIndex -> Bool
      samePrior a b = a.priorRel == b.priorRel && a.priorCols == b.priorCols
      isFoundEq : PriorIndex -> Lookup PriorIndex -> Bool
      isFoundEq want (Found got) = samePrior want got
      isFoundEq _ Missing = False
      isMissing : Lookup a -> Bool
      isMissing Missing = True
      isMissing (Found _) = False
   in [ ("priorIndexOf round-trips ascending camelCase B-tree index",
          isFoundEq (MkPriorIndex rel [(docId, False), (decAt, False), (decBy, False)]) (priorIndexOf (storedOf plainAsc)))
      , ("priorIndexOf round-trips mixed DESC B-tree index",
          isFoundEq (MkPriorIndex rel [(docId, False), (decAt, True)]) (priorIndexOf (storedOf plainMixed)))
      , ("priorIndexOf rejects UNIQUE B-tree index", isMissing (priorIndexOf (storedOf uniqBtree)))
      , ("priorIndexOf rejects partial B-tree index", isMissing (priorIndexOf (storedOf partialBtree)))
      , ("priorIndexOf rejects B-tree index with INCLUDE", isMissing (priorIndexOf (storedOf incBtree)))
      , ("priorIndexOf rejects expression B-tree index", isMissing (priorIndexOf (storedOf exprBtree)))
      , ("priorIndexOf rejects custom-opclass B-tree index", isMissing (priorIndexOf (storedOf opClassBtree)))
      , ("priorIndexOf rejects GIN trigram index", isMissing (priorIndexOf (storedOf ginTrgm)))
      , ("priorIndexOf rejects Hash index", isMissing (priorIndexOf (storedOf hashIdx)))
      , ("priorIndexOf rejects GiST index", isMissing (priorIndexOf (storedOf gistIdx))) ]

-- ---------------------------------------------------------------------------------------------------------------
-- Part 2: End-to-end Pipeline.answer lifecycle checks (`migrateNew` + `generate` fixed point)

eqAttrParam : Name -> Name -> ExprDesc
eqAttrParam col par = ExprCompare CompareEq (ExprAttribute (safeNat 0) col) (ExprParam par)

mkRead : Name -> Name -> NonEmpty Name -> QueryDesc
mkRead qName relName cols =
  let colList = neToList cols in
  MkQuery qName Many
    (map (\c => MkParam c (ParamScalar int4)) colList)
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation relName) []]
        (map (\c => eqAttrParam c c) colList)
        (neMap (\c => MkProjected c (HeadTerm (ExprAttribute (safeNat 0) c))) cols))
      []))
    [] [] PremiseNone

mkRel : Name -> RelationDesc
mkRel rName =
  MkRelation rName
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") int4 WritingCaller)
        [ MkBaseAttribute (nm "a") int4 WritingCaller
        , MkBaseAttribute (nm "b") int4 WritingCaller
        , MkBaseAttribute (nm "c") int4 WritingCaller ]))

mkSchema : List QueryDesc -> (SemanticDesc, EmitMap)
mkSchema qs =
  let factRel = mkRel (nm "Fact")
      noteRel = mkRel (nm "Note")
      qNames = map (.name) qs
      modPath = pp "hist.schema.ts"
      desc = oneLayer (MkSchema
        (nm "IdxHist") noNames [] [] [] [factRel, noteRel] [] [] [] []
        [MkPolicy (nm "app") (nm "Fact") PolicyAll, MkPolicy (nm "app") (nm "Note") PolicyAll]
        qs [] []
        [MkPrincipal (nm "app") [] qNames [] [] [] [] [] []]
        [MkLoginRole (nm "client") (MkNonEmpty (nm "app") []) pos10 pos1000]
        [] [] [] [] [])
      exports = map (\qn => MkExport DeclQuery Refl qn modPath qn) qNames
                  ++ [MkExport DeclLoginRole Refl (nm "client") modPath (nm "client")]
   in (desc, MkEmitMap exports)

envelopeOf : Json -> Bytes
envelopeOf body =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", body)
    , ("version", JInt 2) ]))

histJsonFresh : Json
histJsonFresh = JObject [("kind", JString "fresh")]

histJsonInstalled : Json -> Json
histJsonInstalled s = JObject [("kind", JString "installed"), ("snapshot", s)]

histJsonFollowing : Json -> Json -> Json
histJsonFollowing prev cur = JObject [("kind", JString "following"), ("previous", prev), ("snapshot", cur)]

generateBytes : Json -> (SemanticDesc, EmitMap) -> Bytes
generateBytes hist (d, em) =
  envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", hist)
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "bootstrapSuperuser")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ])

migrateNewBytes : Bool -> String -> Json -> (SemanticDesc, EmitMap) -> Bytes
migrateNewBytes contract folder hist (d, em) =
  envelopeOf (JObject
    [ ("authorization", JObject
        [ ("contract", JBool contract)
        , ("drops", JArray [])
        , ("fills", JArray [])
        , ("renames", JArray []) ])
    , ("installations", JArray
        [ JObject
            [ ("folder", JString folder)
            , ("history", hist)
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "bootstrapSuperuser")
            , ("planAdvice", JString "off")
            , ("retirePredecessor", JObject [("kind", JString "none")])
            , ("steps", JArray []) ] ])
    , ("kind", JString "migrateNew") ])

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

expectFolder : String -> Answer -> Either String (List (String, String), Json, Snapshot)
expectFolder label (AnswerMigrations (MkNonEmpty (_, Folder files snap _) [])) =
  case readSnapshot snap of
    SnapshotIs parsed => Right (mapToList files, snap, parsed)
    SnapshotUnreadable p why => Left (label ++ ": unreadable snapshot at " ++ printJsonPath p ++ ": " ++ why)
expectFolder label (AnswerMigrations (MkNonEmpty (_, Unchanged) [])) = Left (label ++ ": expected Folder, got Unchanged")
expectFolder label (AnswerRefused rs) =
  Left (label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectFolder label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectFolder label _ = Left (label ++ ": unexpected answer")

expectUnchanged : String -> Answer -> Either String ()
expectUnchanged _ (AnswerMigrations (MkNonEmpty (_, Unchanged) [])) = Right ()
expectUnchanged label (AnswerMigrations (MkNonEmpty (_, Folder files _ _) [])) =
  Left (label ++ ": expected Unchanged, got Folder with files " ++ show (map fst (mapToList files)))
expectUnchanged label (AnswerRefused rs) =
  Left (label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectUnchanged label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectUnchanged label _ = Left (label ++ ": unexpected answer")

expectGeneratedJs : String -> Answer -> Either String String
expectGeneratedJs label (AnswerGenerated out) = case mapToList out.modules of
  [(_, pair)] => Right pair.js
  ms => Left (label ++ ": expected 1 generated module, got " ++ show (length ms))
expectGeneratedJs label (AnswerRefused rs) =
  Left (label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectGeneratedJs label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectGeneratedJs label _ = Left (label ++ ": unexpected answer")

assertTrue : String -> Bool -> Either String ()
assertTrue _ True = Right ()
assertTrue msg False = Left msg

-- Verify `generate` given `hist` produces the EXACT login contractId recorded in `snap` and contains `expectedAdvice`.
checkGenerateAgrees : (0 pg : Pg19Assumed) -> String -> Json -> Snapshot -> (SemanticDesc, EmitMap) -> String -> Either String ()
checkGenerateAgrees pg label hist snap schema expectedAdvice = do
  ans <- runReq pg (generateBytes hist schema)
  js <- expectGeneratedJs (label ++ " generate") ans
  let wantContract = digestHex (head (contractMembers (snapshotCurrent snap))).member
  assertTrue (label ++ ": generated JS login contractId agrees with snapshot (" ++ wantContract ++ ")")
    (isInfixOf ("contractId: \"" ++ wantContract ++ "\"") js)
  assertTrue (label ++ ": generated JS advice references " ++ expectedAdvice)
    (isInfixOf expectedAdvice js)

priorIndexNamesOn : String -> Snapshot -> List (List (String, Bool))
priorIndexNamesOn rel snap =
  concatMap (\p => if p.priorRel.name.userNameText == rel
                     then [map (\(c, d) => (identNameText c, d)) p.priorCols]
                     else []) (snapshotPriorIndexes snap)

indexOfFileWith : (String -> Bool) -> List (String, String) -> Maybe Nat
indexOfFileWith pred = go 0
  where
    go : Nat -> List (String, String) -> Maybe Nat
    go _ [] = Nothing
    go i ((_, txt) :: rest) = if pred txt then Just i else go (S i) rest

pipelineLifecycle : (0 pg : Pg19Assumed) -> Either String ()
pipelineLifecycle pg = do
  -- M1: Fact has readFactABC(a, b, c) -> creates (a, b, c).
  --     Note has readNoteB(b) + readNoteABC(a, b, c) -> creates (b, a, c).
  let s1Schema = mkSchema
        [ mkRead (nm "readFactABC") (nm "Fact") (MkNonEmpty (nm "a") [nm "b", nm "c"])
        , mkRead (nm "readNoteB") (nm "Note") (MkNonEmpty (nm "b") [])
        , mkRead (nm "readNoteABC") (nm "Note") (MkNonEmpty (nm "a") [nm "b", nm "c"]) ]
  m1Ans <- runReq pg (migrateNewBytes False "1_init" histJsonFresh s1Schema)
  (_, s1Json, s1Snap) <- expectFolder "M1" m1Ans
  assertTrue "M1 Fact has (a, b, c)"
    (priorIndexNamesOn "Fact" s1Snap == [[("a", False), ("b", False), ("c", False)]])
  assertTrue "M1 Note has (b, a, c)"
    (priorIndexNamesOn "Note" s1Snap == [[("b", False), ("a", False), ("c", False)]])
  checkGenerateAgrees pg "M1" (histJsonInstalled s1Json) s1Snap s1Schema "Fact__a__b__c__idx"
  checkGenerateAgrees pg "M1 Note" (histJsonInstalled s1Json) s1Snap s1Schema "Note__b__a__c__idx"

  -- M2 (expand, contract=False):
  --   Fact simplifies readFactABC(a, b, c) -> readFactAB(a, b): MUST reuse (a, b, c), ZERO new index!
  --   Note drops readNoteB(b) leaving readNoteABC(a, b, c): MUST preserve (b, a, c), ZERO permuted duplicate!
  let s2Schema = mkSchema
        [ mkRead (nm "readFactAB") (nm "Fact") (MkNonEmpty (nm "a") [nm "b"])
        , mkRead (nm "readNoteABC") (nm "Note") (MkNonEmpty (nm "a") [nm "b", nm "c"]) ]
  m2Ans <- runReq pg (migrateNewBytes False "2_expand" (histJsonInstalled s1Json) s2Schema)
  (m2Files, s2Json, s2Snap) <- expectFolder "M2" m2Ans
  let m2Sql = concatMap snd m2Files
  assertTrue ("M2 emits ZERO CREATE INDEX, got:\n" ++ m2Sql) (not (isInfixOf "CREATE INDEX" m2Sql))
  assertTrue ("M2 emits ZERO DROP INDEX, got:\n" ++ m2Sql) (not (isInfixOf "DROP INDEX" m2Sql))
  assertTrue "M2 Fact retains ONLY (a, b, c) (zero redundant (a, b))"
    (priorIndexNamesOn "Fact" s2Snap == [[("a", False), ("b", False), ("c", False)]])
  assertTrue "M2 Note preserves ONLY (b, a, c) (zero permuted duplicate (a, b, c))"
    (priorIndexNamesOn "Note" s2Snap == [[("b", False), ("a", False), ("c", False)]])
  checkGenerateAgrees pg "M2 Fact" (histJsonFollowing s1Json s2Json) s2Snap s2Schema "Fact__a__b__c__idx"
  checkGenerateAgrees pg "M2 Note" (histJsonFollowing s1Json s2Json) s2Snap s2Schema "Note__b__a__c__idx"

  -- Redrafting M2 without --contract must be Unchanged (fixed point).
  m2Redraft <- runReq pg (migrateNewBytes False "3_noop" (histJsonFollowing s1Json s2Json) s2Schema)
  expectUnchanged "M2 redraft" m2Redraft

  -- M3 (--contract, contract=True) with the same s2Schema:
  --   Fact creates (a, b) CONCURRENTLY BEFORE dropping (a, b, c) CONCURRENTLY!
  --   Note preserves (b, a, c) with ZERO index churn!
  m3Ans <- runReq pg (migrateNewBytes True "3_contract" (histJsonFollowing s1Json s2Json) s2Schema)
  (m3Files, s3Json, s3Snap) <- expectFolder "M3 --contract" m3Ans
  let m3Sql = concatMap snd m3Files
  let createPos = indexOfFileWith (\t => isInfixOf "-- grizzle: no-transaction" t && isInfixOf "CREATE INDEX CONCURRENTLY \"Fact__a__b__idx\"" t) m3Files
  let dropPos = indexOfFileWith (\t => isInfixOf "-- grizzle: no-transaction" t && isInfixOf "DROP INDEX CONCURRENTLY IF EXISTS \"IdxHist\".\"Fact__a__b__c__idx\"" t) m3Files
  case (createPos, dropPos) of
    (Just ci, Just di) =>
      assertTrue ("M3 creates Fact__a__b__idx (file " ++ show ci ++ ") BEFORE dropping Fact__a__b__c__idx (file " ++ show di ++ ")") (ci < di)
    _ => Left ("M3 missing expected online index swap in files:\n" ++ m3Sql)
  assertTrue ("M3 does NOT touch Note indexes, got:\n" ++ m3Sql) (not (isInfixOf "Note__" m3Sql))
  assertTrue "M3 Fact holds ONLY (a, b)"
    (priorIndexNamesOn "Fact" s3Snap == [[("a", False), ("b", False)]])
  assertTrue "M3 Note STILL holds ONLY (b, a, c)"
    (priorIndexNamesOn "Note" s3Snap == [[("b", False), ("a", False), ("c", False)]])
  checkGenerateAgrees pg "M3 Fact" (histJsonFollowing s2Json s3Json) s3Snap s2Schema "Fact__a__b__idx"
  checkGenerateAgrees pg "M3 Note" (histJsonFollowing s2Json s3Json) s3Snap s2Schema "Note__b__a__c__idx"

  -- Cross-language fixed bundleDigest vectors pinned identically in test/unit/cli/ready.test.ts.
  let fixedEngineId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  let expectedVector = "0b6c5c74f494eb2c4c701c02fa6f8cdcd408442cf5a6274f9a97c0108ad28e62"
  let actualVector = digestHex (bundleDigestFor fixedEngineId
        [("Shop", AdviceOff, BootstrapSuperuser, "{\"root\":\"Shop\"}", "{\"exports\":[]}", "{\"kind\":\"fresh\"}")])
  assertTrue ("bundleDigestFor fixed vector 1 (" ++ actualVector ++ " == " ++ expectedVector ++ ")")
    (actualVector == expectedVector)
  let fixedEngineId2 = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  let expectedVector2 = "64653de485a734486a13d0296912e040ff5d652387f90fe5f288605e8d87169c"
  let actualVector2 = digestHex (bundleDigestFor fixedEngineId2
        [ ("Alpha", AdviceOn, ManagedAdministrator, "{\"root\":\"Alpha\"}", "{\"exports\":[\"a\"]}", "{\"kind\":\"installed\",\"snapshot\":{\"v\":1}}")
        , ("Beta", AdviceOn, ManagedAdministrator, "{\"root\":\"Beta\"}", "{\"exports\":[\"b\"]}", "{\"kind\":\"following\",\"previous\":{\"v\":1},\"snapshot\":{\"v\":2}}")
        ])
  assertTrue ("bundleDigestFor fixed vector 2 (" ++ actualVector2 ++ " == " ++ expectedVector2 ++ ")")
    (actualVector2 == expectedVector2)

  -- Redrafting M3 without --contract must be Unchanged (fixed point).
  m3Redraft <- runReq pg (migrateNewBytes False "4_noop" (histJsonFollowing s2Json s3Json) s2Schema)
  expectUnchanged "M3 redraft" m3Redraft

export
main : IO ()
main = do
  pg <- assumePg19
  let parserFailed = filter (not . snd) priorIndexParserChecks
  traverse_ (\(label, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ label)) priorIndexParserChecks
  case (parserFailed, pipelineLifecycle pg) of
    ([], Right ()) => putStrLn "PipelineIndexHistoryTest: PASS"
    (_, Left err) => do
      putStrLn ("FAIL: " ++ err)
      exitFailure
    (_ :: _, Right ()) => exitFailure
