||| End-to-end compiler pipeline tests for `TySearch` (`g.search("english" | "simple")`), `g.textDocument(cfg, text)`,
||| and automatic built-in GIN `tsvector` index synthesis (`USING gin ("col") WITH (fastupdate = off)`):
|||
||| 1. Fresh install & generate with `g.computed(g.search("english"), g.textDocument("english", ...))` and
|||    `g.computed(g.search("simple"), g.textDocument("simple", ...))` (including a text refinement input), plus
|||    `websearchMatches`, `plainMatches`, `websearchRank`, `plainRank`, `websearchRankCd`, `plainRankCd`, and a
|||    disjunctive `websearchMatches OR plainMatches` query:
|||    - DDL emits `tsvector`, `GENERATED ALWAYS AS (pg_catalog.to_tsvector(E'pg_catalog.english'::regconfig, ...)) STORED`,
|||      and both built-in GIN indexes (`Article__searchEnglish__0fts__idx`, `Article__searchSimple__0fts__idx`) with
|||      `WITH (fastupdate = off)` and ZERO `pg_trgm` extension.
|||    - Generated JS emits `BITMAP_HEAP_SCAN(g__0)` plan advice and schema-qualified `pg_catalog.websearch_to_tsquery`,
|||      `pg_catalog.plainto_tsquery`, `pg_catalog.ts_rank`, `pg_catalog.ts_rank_cd`.
||| 2. Online migration adding a `websearchMatches` query on an existing table holding a computed `TySearch` column
|||    emits `-- grizzle: no-transaction` with `CREATE INDEX CONCURRENTLY ... USING gin ("searchEnglish") WITH (fastupdate = off)`.
||| 3. Clean refusals (zero ICEs): mismatched config, invalid config name, non-literal config, non-text input,
|||    projecting `TySearch` over the wire, unindexed inline `textDocument` match, and key over `TySearch`.
module PipelineTextSearchTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.PgText
import Grizzle.Types
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Name
import Grizzle.UserName.Literal
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Installation
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

pp : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
pp s {ok} = MkProjectPath s ok

txtLit : (s : String) -> {auto 0 ok : hasNul s = False} -> ExprDesc
txtLit s {ok} = ExprLiteral (ValueText (MkPgText s ok))

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

textTy : TypeDesc
textTy = TypeText [] BytesUnbounded

titleRef : RefinementDesc
titleRef = MkRefinement (nm "Title") (TypeText [] (BytesAtMost (MkSafeInt 200 Refl))) CheckNone

titleTy : TypeDesc
titleTy = TypeRefinement (nm "Title")

pos10 : PositiveInt
pos10 = MkPositiveInt 10 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

articleRel : RelationDesc
articleRel =
  MkRelation (nm "Article")
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "title") titleTy WritingCaller
        , MkBaseAttribute (nm "body") textTy WritingCaller
        , MkBaseAttribute (nm "searchEnglish") (TypeSearch SearchEnglish)
            (WritingComputed (ExprCompute FnTextDocument
              [ txtLit "english"
              , ExprCompute FnConcat
                  [ ExprField (nm "title")
                  , ExprCompute FnConcat [txtLit " ", ExprField (nm "body")] ] ]))
        , MkBaseAttribute (nm "searchSimple") (TypeSearch SearchSimple)
            (WritingComputed (ExprCompute FnTextDocument [txtLit "simple", ExprField (nm "title")])) ]))

byIdQuery : QueryDesc
byIdQuery =
  MkQuery (nm "byId") Many [MkParam (nm "id") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Article")) [MkBinding (nm "id") (ExprParam (nm "id"))]]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "title") (HeadTerm (ExprAttribute (safeNat 0) (nm "title")))]))
      []))
    [] [] PremiseNone

searchWebQuery : QueryDesc
searchWebQuery =
  let base = RelRules (MkNonEmpty
        (MkRule [MkAtom (SourceRelation (nm "Article")) []]
          [ExprCompute FnWebsearchMatches [ExprAttribute (safeNat 0) (nm "searchEnglish"), ExprParam (nm "q")]]
          (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
            [ MkProjected (nm "title") (HeadTerm (ExprAttribute (safeNat 0) (nm "title")))
            , MkProjected (nm "rank") (HeadTerm (ExprCompute FnWebsearchRank [ExprAttribute (safeNat 0) (nm "searchEnglish"), ExprParam (nm "q")]))
            , MkProjected (nm "rankCd") (HeadTerm (ExprCompute FnWebsearchRankCd [ExprAttribute (safeNat 0) (nm "searchEnglish"), ExprParam (nm "q")])) ]))
        [])
      ordered = RelOrder base (MkNonEmpty (MkOrdering (nm "rank") Descending) [MkOrdering (nm "id") Ascending])
      taken = RelTake ordered (CountLiteral (MkSafeInt 20 Refl))
   in MkQuery (nm "searchWeb") Many [MkParam (nm "q") (ParamScalar textTy)] taken [] [] PremiseNone

searchPlainQuery : QueryDesc
searchPlainQuery =
  MkQuery (nm "searchPlain") Many [MkParam (nm "q") (ParamScalar textTy)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Article")) []]
        [ExprCompute FnPlainMatches [ExprAttribute (safeNat 0) (nm "searchSimple"), ExprParam (nm "q")]]
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [ MkProjected (nm "rank") (HeadTerm (ExprCompute FnPlainRank [ExprAttribute (safeNat 0) (nm "searchSimple"), ExprParam (nm "q")]))
          , MkProjected (nm "rankCd") (HeadTerm (ExprCompute FnPlainRankCd [ExprAttribute (safeNat 0) (nm "searchSimple"), ExprParam (nm "q")])) ]))
      []))
    [] [] PremiseNone

searchEitherQuery : QueryDesc
searchEitherQuery =
  MkQuery (nm "searchEither") Many [MkParam (nm "q") (ParamScalar textTy)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Article")) []]
        [ExprOr (MkNonEmpty
          (ExprCompute FnWebsearchMatches [ExprAttribute (safeNat 0) (nm "searchEnglish"), ExprParam (nm "q")])
          [ExprCompute FnPlainMatches [ExprAttribute (safeNat 0) (nm "searchSimple"), ExprParam (nm "q")]])]
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
      []))
    [] [] PremiseNone

mkSchemaWith : RelationDesc -> List QueryDesc -> (SemanticDesc, EmitMap)
mkSchemaWith rel qs =
  let qNames = map (.name) qs
      modPath = pp "search.schema.ts"
      desc = oneLayer (MkSchema
        (nm "TextSearch") noNames [titleRef] [] [] [rel] [] [] [] []
        [MkPolicy (nm "app") rel.name PolicyAll]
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

generateBytes : Json -> (SemanticDesc, EmitMap) -> Bytes
generateBytes hist (d, em) =
  envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", hist)
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "bootstrapSuperuser")
            , ("planAdvice", JString "on") ] ])
    , ("kind", JString "generate") ])

migrateNewBytes : String -> Json -> (SemanticDesc, EmitMap) -> Bytes
migrateNewBytes folder hist (d, em) =
  envelopeOf (JObject
    [ ("authorization", JObject
        [ ("contract", JBool False)
        , ("drops", JArray [])
        , ("fills", JArray [])
        , ("renames", JArray []) ])
    , ("installations", JArray
        [ JObject
            [ ("folder", JString folder)
            , ("history", hist)
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "bootstrapSuperuser")
            , ("planAdvice", JString "on")
            , ("retirePredecessor", JObject [("kind", JString "none")])
            , ("steps", JArray []) ] ])
    , ("kind", JString "migrateNew") ])

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

expectFolder : String -> Answer -> Either String (List (String, String), Json)
expectFolder label (AnswerMigrations (MkNonEmpty (_, Folder files snap _) [])) = Right (mapToList files, snap)
expectFolder label (AnswerMigrations (MkNonEmpty (_, Unchanged) [])) = Left (label ++ ": expected Folder, got Unchanged")
expectFolder label (AnswerRefused rs) =
  Left (label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectFolder label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectFolder label _ = Left (label ++ ": unexpected answer")

expectGeneratedJs : String -> Answer -> Either String String
expectGeneratedJs label (AnswerGenerated out) = case mapToList out.modules of
  [(_, pair)] => Right pair.js
  ms => Left (label ++ ": expected 1 generated module, got " ++ show (length ms))
expectGeneratedJs label (AnswerRefused rs) =
  Left (label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectGeneratedJs label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectGeneratedJs label _ = Left (label ++ ": unexpected answer")

expectRefusedWith : String -> String -> Answer -> Either String ()
expectRefusedWith label wantCode (AnswerRefused rs) =
  let codes = map (refusalCode . (.refusal)) (neToList rs) in
  if elem wantCode codes then Right ()
  else Left (label ++ ": expected refusal code " ++ wantCode ++ ", got " ++ show codes)
expectRefusedWith label _ (AnswerIce ice) = Left (label ++ ": expected refusal, got ICE: " ++ renderDoc (iceDoc ice))
expectRefusedWith label _ _ = Left (label ++ ": expected AnswerRefused, got success")

assertTrue : String -> Bool -> Either String ()
assertTrue _ True = Right ()
assertTrue msg False = Left msg

freshAndOnlineChecks : (0 pg : Pg19Assumed) -> Either String ()
freshAndOnlineChecks pg = do
  let fullSchema = mkSchemaWith articleRel [searchWebQuery, searchPlainQuery, searchEitherQuery]
  ans1 <- runReq pg (migrateNewBytes "1_init" histJsonFresh fullSchema)
  (files1, snap1) <- expectFolder "fresh search install" ans1
  let ddl1 = concatMap snd files1
  assertTrue ("DDL emits tsvector generated column for english, got:\n" ++ ddl1)
    (isInfixOf "pg_catalog.to_tsvector(E'pg_catalog.english'::regconfig" ddl1)
  assertTrue ("DDL emits tsvector generated column for simple, got:\n" ++ ddl1)
    (isInfixOf "pg_catalog.to_tsvector(E'pg_catalog.simple'::regconfig" ddl1)
  assertTrue ("DDL emits GENERATED ALWAYS AS ... STORED, got:\n" ++ ddl1)
    (isInfixOf "GENERATED ALWAYS AS" ddl1 && isInfixOf "STORED" ddl1)
  assertTrue ("DDL emits Article__searchEnglish__0fts__idx built-in GIN index, got:\n" ++ ddl1)
    (isInfixOf "CREATE INDEX \"Article__searchEnglish__0fts__idx\" ON \"TextSearch\".\"Article\" USING gin (\"searchEnglish\") WITH (fastupdate = off)" ddl1)
  assertTrue ("DDL emits Article__searchSimple__0fts__idx built-in GIN index, got:\n" ++ ddl1)
    (isInfixOf "CREATE INDEX \"Article__searchSimple__0fts__idx\" ON \"TextSearch\".\"Article\" USING gin (\"searchSimple\") WITH (fastupdate = off)" ddl1)
  assertTrue ("DDL does NOT require pg_trgm extension, got:\n" ++ ddl1)
    (not (isInfixOf "pg_trgm" ddl1) && not (isInfixOf "gin_trgm_ops" ddl1))

  genAns <- runReq pg (generateBytes (histJsonInstalled snap1) fullSchema)
  js <- expectGeneratedJs "fresh search generate" genAns
  assertTrue ("generated JS emits BITMAP_HEAP_SCAN advice, got:\n" ++ js)
    (isInfixOf "BITMAP_HEAP_SCAN(g__0)" js)
  assertTrue ("generated JS emits pg_catalog.websearch_to_tsquery(E'pg_catalog.english'::regconfig, ...)")
    (isInfixOf "pg_catalog.websearch_to_tsquery(E'pg_catalog.english'::regconfig" js)
  assertTrue ("generated JS emits pg_catalog.plainto_tsquery(E'pg_catalog.simple'::regconfig, ...)")
    (isInfixOf "pg_catalog.plainto_tsquery(E'pg_catalog.simple'::regconfig" js)
  assertTrue ("generated JS emits pg_catalog.ts_rank and pg_catalog.ts_rank_cd")
    (isInfixOf "pg_catalog.ts_rank(" js && isInfixOf "pg_catalog.ts_rank_cd(" js)

  -- Online migration: v1 has Article + byId (no GIN index), v2 adds searchWeb -> CREATE INDEX CONCURRENTLY
  let v1Schema = mkSchemaWith articleRel [byIdQuery]
      v2Schema = mkSchemaWith articleRel [byIdQuery, searchWebQuery]
  m1Ans <- runReq pg (migrateNewBytes "1_init" histJsonFresh v1Schema)
  (m1Files, s1Snap) <- expectFolder "online M1" m1Ans
  let m1Sql = concatMap snd m1Files
  assertTrue ("M1 emits ZERO GIN index before search query exists, got:\n" ++ m1Sql)
    (not (isInfixOf "USING gin" m1Sql))
  m2Ans <- runReq pg (migrateNewBytes "2_add_fts" (histJsonInstalled s1Snap) v2Schema)
  (m2Files, _) <- expectFolder "online M2" m2Ans
  let hasOnlineGin = any (\(_, txt) =>
        isInfixOf "-- grizzle: no-transaction" txt
        && isInfixOf "CREATE INDEX CONCURRENTLY \"Article__searchEnglish__0fts__idx\" ON \"TextSearch\".\"Article\" USING gin (\"searchEnglish\") WITH (fastupdate = off)" txt) m2Files
  assertTrue ("M2 emits online CREATE INDEX CONCURRENTLY GIN index under -- grizzle: no-transaction, got:\n" ++ concatMap snd m2Files)
    hasOnlineGin

refusalChecks : (0 pg : Pg19Assumed) -> Either String ()
refusalChecks pg = do
  -- 1. Mismatched SearchConfig in computed column
  let mismatchRel = MkRelation (nm "Article")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "body") textTy WritingCaller
            , MkBaseAttribute (nm "doc") (TypeSearch SearchEnglish)
                (WritingComputed (ExprCompute FnTextDocument [txtLit "simple", ExprField (nm "body")])) ]))
  r1 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith mismatchRel []))
  expectRefusedWith "mismatched SearchConfig" "GZ0205" r1

  -- 2. Unknown SearchConfig name
  let badCfgRel = MkRelation (nm "Article")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "body") textTy WritingCaller
            , MkBaseAttribute (nm "doc") (TypeSearch SearchEnglish)
                (WritingComputed (ExprCompute FnTextDocument [txtLit "klingon", ExprField (nm "body")])) ]))
  r2 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith badCfgRel []))
  expectRefusedWith "unknown SearchConfig" "GZ0225" r2

  -- 3. Non-literal SearchConfig (column reference)
  let nonLitRel = MkRelation (nm "Article")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "cfg") textTy WritingCaller
            , MkBaseAttribute (nm "body") textTy WritingCaller
            , MkBaseAttribute (nm "doc") (TypeSearch SearchEnglish)
                (WritingComputed (ExprCompute FnTextDocument [ExprField (nm "cfg"), ExprField (nm "body")])) ]))
  r3 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith nonLitRel []))
  expectRefusedWith "non-literal SearchConfig" "GZ0225" r3

  -- 4. Non-text second argument to textDocument
  let nonTextRel = MkRelation (nm "Article")
        (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
            [ MkBaseAttribute (nm "doc") (TypeSearch SearchEnglish)
                (WritingComputed (ExprCompute FnTextDocument [txtLit "english", ExprField (nm "id")])) ]))
  r4 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith nonTextRel []))
  expectRefusedWith "non-text textDocument input" "GZ0225" r4

  -- 5. Projecting TySearch directly over the wire refuses cleanly (GZ0090 TypeWireUnlowered, never ICE)
  let selectDocQuery = MkQuery (nm "selectDoc") Many [MkParam (nm "id") (ParamScalar int8Ty)]
        (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "Article")) [MkBinding (nm "id") (ExprParam (nm "id"))]]
            []
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
              [MkProjected (nm "doc") (HeadTerm (ExprAttribute (safeNat 0) (nm "searchEnglish")))]))
          []))
        [] [] PremiseNone
  r5 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith articleRel [selectDocQuery]))
  expectRefusedWith "projecting TySearch over wire" "GZ0090" r5

  -- 6. Unindexed inline textDocument match without key or declared scan refuses UndeclaredScan (GZ0306)
  let inlineQuery = MkQuery (nm "inlineSearch") Many [MkParam (nm "q") (ParamScalar textTy)]
        (RelRules (MkNonEmpty
          (MkRule [MkAtom (SourceRelation (nm "Article")) []]
            [ExprCompute FnWebsearchMatches
              [ExprCompute FnTextDocument [txtLit "english", ExprAttribute (safeNat 0) (nm "body")], ExprParam (nm "q")]]
            (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
          []))
        [] [] PremiseNone
  r6 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith articleRel [inlineQuery]))
  expectRefusedWith "unindexed inline textDocument match" "GZ0307" r6

  -- 7. Key over TySearch column refuses cleanly (GZ0090 KeyOverSearchDocument)
  let keySearchRel = MkRelation (nm "Article")
        (DefinitionBase (MkNonEmpty (nm "doc") []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute (nm "body") textTy WritingCaller)
            [ MkBaseAttribute (nm "doc") (TypeSearch SearchEnglish)
                (WritingComputed (ExprCompute FnTextDocument [txtLit "english", ExprField (nm "body")])) ]))
  r7 <- runReq pg (generateBytes histJsonFresh (mkSchemaWith keySearchRel []))
  expectRefusedWith "key over TySearch" "GZ0090" r7

covering
main : IO ()
main = do
  pg <- assumePg19
  let checks = do
        freshAndOnlineChecks pg
        refusalChecks pg
  case checks of
    Right () => putStrLn "PipelineTextSearchTest: ok"
    Left msg => do
      putStrLn ("PipelineTextSearchTest FAILED: " ++ msg)
      exitFailure
