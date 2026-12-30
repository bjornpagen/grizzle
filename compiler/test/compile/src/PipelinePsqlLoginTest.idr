||| End-to-end compiler pipeline tests for `g.psqlLogin`-only and shared `g.loginRole`+`g.psqlLogin` queries
||| (`Grizzle.Emit.Codecs.programForRoles`, `Grizzle.Emit.Js.servedWith`, `Grizzle.Lower.Login.loginSpecsOf`,
||| `Grizzle.Compile.Pipeline.modulesOf`, `Grizzle.Compile.Pipeline.exportsComputed`):
|||
||| 1. `PsqlOnly`: zero `g.loginRole`s, one `g.psqlLogin` principal holding BOTH a `g.guarded(...)` derived view AND an
|||    exported `g.query` with an exclusive refinement (`PureOnlyTag`) -> `AnswerGenerated` (zero `GZ0920`), `.g.js` and
|||    `.g.d.ts` omit the psql-only query and its exclusive refinement.
||| 2. `PsqlMix`: `g.loginRole("door")` serving `staff` beside `g.psqlLogin("review")` serving `reviewer` with a
|||    psql-only `g.query` (`psqlOnlyItem`), a shared `g.query` (`sharedItem`, served by both `staff` and `reviewer`),
|||    an app-only `g.query` (`appOnlyItems`), `g.guarded(ReviewLearner)`, HTTP `doorApi`, and MCP `doorMcp` + SQL tool
|||    -> `AnswerGenerated` and `AnswerMigrations`, `.g.js`/`.g.d.ts` list `door` and `staff` alone on `sharedItem`,
|||    and `.g.js`/`.g.d.ts`/OpenAPI/MCP/Client omit `psqlOnlyItem`, `PsqlOnlyCode`, and `reviewer`.
||| 3. Contract invariance: `door`'s emitted module (including `contractId`) is byte-identical with or without
|||    `reviewer` sharing `sharedItem` and declaring `psqlOnlyItem`.
||| 4. Policy soundness: a `g.psqlLogin`-only `g.query` reading a relation without a policy on `reviewer` is still
|||    refused `GZ0702` (`NoReadPolicy`, never silently dropped, never `AnswerIce`).
||| 5. Orphan principal: an exported `g.query` served only by a principal in neither `g.loginRole` nor `g.psqlLogin` is
|||    refused `GZ0090` (`LoweringExport`) at its declaration, never `GZ0920` ICE.
||| 6. Den flow coexistence: a module exporting both a Den flow (served by `g.loginRole`) and a `g.psqlLogin`-only
|||    `g.query` succeeds cleanly (`manifestsIn` never hits `GZ0920`).
module PipelinePsqlLoginTest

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
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Emit.Client
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

-- Top-level closed name/path/wording witnesses (zero `{auto}` search inside nested `let`s).
nItem : Name
nItem = MkName "Item" Refl

nSecret : Name
nSecret = MkName "Secret" Refl

nReviewKey : Name
nReviewKey = MkName "ReviewKey" Refl

nReviewRead : Name
nReviewRead = MkName "ReviewRead" Refl

nLearner : Name
nLearner = MkName "Learner" Refl

nReviewLearner : Name
nReviewLearner = MkName "ReviewLearner" Refl

nId : Name
nId = MkName "id" Refl

nBody : Name
nBody = MkName "body" Refl

nNote : Name
nNote = MkName "note" Refl

nKey : Name
nKey = MkName "key" Refl

nStatement : Name
nStatement = MkName "statement" Refl

nStatements : Name
nStatements = MkName "statements" Refl

nName : Name
nName = MkName "name" Refl

nCode : Name
nCode = MkName "code" Refl

nPseudonym : Name
nPseudonym = MkName "pseudonym" Refl

nAppOnlyItems : Name
nAppOnlyItems = MkName "appOnlyItems" Refl

nSharedItem : Name
nSharedItem = MkName "sharedItem" Refl

nPsqlItems : Name
nPsqlItems = MkName "psqlItems" Refl

nPsqlOnlyItem : Name
nPsqlOnlyItem = MkName "psqlOnlyItem" Refl

nAuditRead : Name
nAuditRead = MkName "auditRead" Refl

nReadSecret : Name
nReadSecret = MkName "readSecret" Refl

nGhostQuery : Name
nGhostQuery = MkName "ghostQuery" Refl

nPsqlAudit : Name
nPsqlAudit = MkName "psqlAudit" Refl

nPureOnlyTag : Name
nPureOnlyTag = MkName "PureOnlyTag" Refl

nPsqlOnlyCode : Name
nPsqlOnlyCode = MkName "PsqlOnlyCode" Refl

nPsqlOnly : Name
nPsqlOnly = MkName "PsqlOnly" Refl

nPsqlMix : Name
nPsqlMix = MkName "PsqlMix" Refl

nPsqlBad : Name
nPsqlBad = MkName "PsqlBad" Refl

nOrphanMod : Name
nOrphanMod = MkName "OrphanMod" Refl

nDenPsql : Name
nDenPsql = MkName "DenPsql" Refl

nReviewer : Name
nReviewer = MkName "reviewer" Refl

nStaff : Name
nStaff = MkName "staff" Refl

nGhost : Name
nGhost = MkName "ghost" Refl

nApp : Name
nApp = MkName "app" Refl

nDoor : Name
nDoor = MkName "door" Refl

nReview : Name
nReview = MkName "review" Refl

nWorker : Name
nWorker = MkName "worker" Refl

nDoorApi : Name
nDoorApi = MkName "doorApi" Refl

nDoorMcp : Name
nDoorMcp = MkName "doorMcp" Refl

nItemsLit : Name
nItemsLit = MkName "items" Refl

nSweep : Name
nSweep = MkName "Sweep" Refl

nSweeps : Name
nSweeps = MkName "Sweeps" Refl

pPureMod : ProjectPath
pPureMod = MkProjectPath "pure-psql.schema.ts" Refl

pMixMod : ProjectPath
pMixMod = MkProjectPath "mixed-psql.schema.ts" Refl

pBadMod : ProjectPath
pBadMod = MkProjectPath "bad-psql.schema.ts" Refl

pOrphanMod : ProjectPath
pOrphanMod = MkProjectPath "orphan.schema.ts" Refl

pDenMod : ProjectPath
pDenMod = MkProjectPath "den-psql.schema.ts" Refl

wReviewDoor : Wording
wReviewDoor = MkWording "Review Door" Refl

wMixedDesc : Wording
wMixedDesc = MkWording "Mixed app and psql door." Refl

wListItems : Wording
wListItems = MkWording "List items" Refl

str32 : TypeDesc
str32 = TypeText [] (BytesAtMost (MkSafeInt 32 Refl))

str64 : TypeDesc
str64 = TypeText [] (BytesAtMost (MkSafeInt 64 Refl))

str200 : TypeDesc
str200 = TypeText [] (BytesAtMost (MkSafeInt 200 Refl))

str2000 : TypeDesc
str2000 = TypeText [] (BytesAtMost (MkSafeInt 2000 Refl))

bytes32 : TypeDesc
bytes32 = TypeBytea (BytesAtMost (MkSafeInt 32 Refl)) ContentOpaque

sha256Ty : TypeDesc
sha256Ty = TypeScalar ScalarSha256

pos4 : PositiveInt
pos4 = MkPositiveInt 4 Refl

pos8 : PositiveInt
pos8 = MkPositiveInt 8 Refl

pos4000 : PositiveInt
pos4000 = MkPositiveInt 4000 Refl

pos5000 : PositiveInt
pos5000 = MkPositiveInt 5000 Refl

pos15000 : PositiveInt
pos15000 = MkPositiveInt 15000 Refl

itemRel : RelationDesc
itemRel = MkRelation nItem
  (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nId str64 WritingCaller)
      [MkBaseAttribute nBody str200 WritingCaller]))

secretRel : RelationDesc
secretRel = MkRelation nSecret
  (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nId str64 WritingCaller)
      [MkBaseAttribute nNote str200 WritingCaller]))

reviewKeyRel : RelationDesc
reviewKeyRel = MkRelation nReviewKey
  (DefinitionBase (MkNonEmpty nKey []) (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nKey bytes32 WritingCaller) []))

reviewReadRel : RelationDesc
reviewReadRel = MkRelation nReviewRead
  (DefinitionBase (MkNonEmpty nStatement []) (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nStatement str2000 WritingCaller) []))

learnerRelWith : List BaseAttributeDesc -> RelationDesc
learnerRelWith extra = MkRelation nLearner
  (DefinitionBase (MkNonEmpty nId []) (WriteInsertOnly ClockOwnRows)
    (MkNonEmpty (MkBaseAttribute nId str64 WritingCaller)
      (MkBaseAttribute nName str200 WritingCaller :: extra)))

reviewLearnerRel : RelationDesc
reviewLearnerRel = MkRelation nReviewLearner
  (DefinitionDerived
    (DerivedKeyDeclared (MkNonEmpty nPseudonym []))
    (MkNonEmpty (MkAttribute nPseudonym sha256Ty) [])
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation nLearner) []
        , MkAtom (SourceRelation nReviewKey) [] ]
        []
        (MkNonEmpty
          (MkProjected nPseudonym
            (HeadTerm (ExprCompute FnFramedSha256
              [ ExprAttribute (safeNat 1) nKey
              , ExprAttribute (safeNat 0) nId ])))
          []))
      []))
    [])

appOnlyItemsQuery : QueryDesc
appOnlyItemsQuery = MkQuery nAppOnlyItems Many []
  (RelRules (MkNonEmpty
    (MkRule
      [MkAtom (SourceRelation nItem) []]
      []
      (MkNonEmpty
        (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId)))
        [MkProjected nBody (HeadTerm (ExprAttribute (safeNat 0) nBody))]))
    []))
  [] [nItem] PremiseNone

sharedItemQuery : QueryDesc
sharedItemQuery = MkQuery nSharedItem Many [MkParam nId (ParamScalar str64)]
  (RelRules (MkNonEmpty
    (MkRule
      [MkAtom (SourceRelation nItem) [MkBinding nId (ExprParam nId)]]
      []
      (MkNonEmpty
        (MkProjected nId (HeadTerm (ExprParam nId)))
        [MkProjected nBody (HeadTerm (ExprAttribute (safeNat 0) nBody))]))
    []))
  [] [] PremiseNone

psqlOnlyQueryWith : Name -> Name -> QueryDesc
psqlOnlyQueryWith qName refName = MkQuery qName Many
  [ MkParam nId (ParamScalar str64)
  , MkParam nCode (ParamScalar (TypeRefinement refName)) ]
  (RelRules (MkNonEmpty
    (MkRule
      [MkAtom (SourceRelation nItem) [MkBinding nId (ExprParam nId)]]
      []
      (MkNonEmpty
        (MkProjected nId (HeadTerm (ExprParam nId)))
        [ MkProjected nBody (HeadTerm (ExprAttribute (safeNat 0) nBody))
        , MkProjected nCode (HeadTerm (ExprParam nCode)) ]))
    []))
  [] [] PremiseNone

auditReadProgram : UpdateProgramDesc
auditReadProgram = oneStratumProgram nAuditRead ModeCall
  [MkParam nStatements (ParamRelation (MkNonEmpty (MkAttribute nStatement str2000) []))]
  (MkNonEmpty (oneBranch ChangeInsert nReviewRead (TuplesParam nStatements) []) [])
  [] [] []

-- ---------------------------------------------------------------------------------------------------------------
-- Test descriptions

purePsqlSchema : (SemanticDesc, EmitMap)
purePsqlSchema =
  let ref = MkRefinement nPureOnlyTag str32 CheckNone
      q = psqlOnlyQueryWith nPsqlItems nPureOnlyTag
      desc = oneLayer (MkSchema
        nPsqlOnly noNames [ref] [] []
        [itemRel, learnerRelWith [], reviewKeyRel, reviewLearnerRel]
        [] [] [] []
        [MkPolicy nReviewer nItem PolicyAll]
        [q] [] []
        [MkPrincipal nReviewer [] [nPsqlItems] []
          [MkRelease nReviewLearner ReleaseGuarded] [] [] [] []]
        []
        [MkPsqlLogin nReview (MkNonEmpty nReviewer []) pos8 pos15000]
        [] [] [] [])
      exports = [ MkExport DeclSchema Refl nPsqlOnly pPureMod nPsqlOnly
                , MkExport DeclQuery Refl nPsqlItems pPureMod nPsqlItems ]
  in (desc, MkEmitMap exports)

mixedPsqlSchema : Bool -> (SemanticDesc, EmitMap)
mixedPsqlSchema withReviewerQueries =
  let codeRef = MkRefinement nPsqlOnlyCode str32 CheckNone
      psqlQ = psqlOnlyQueryWith nPsqlOnlyItem nPsqlOnlyCode
      queries = if withReviewerQueries
                  then [appOnlyItemsQuery, sharedItemQuery, psqlQ]
                  else [appOnlyItemsQuery, sharedItemQuery]
      reviewerReads = if withReviewerQueries then [nPsqlOnlyItem, nSharedItem] else []
      httpEp = EndpointHttp nDoorApi nDoor nStaff
        (MkNonEmpty
          (MkRoute CacheNoCache IfMatchNone MethodGet (MkNonEmpty (PathLiteral nItemsLit) []) nAppOnlyItems [] Status200)
          [MkRoute CacheNoCache IfMatchNone MethodGet (MkNonEmpty (PathLiteral nItemsLit) [PathParam nId]) nSharedItem [] Status200])
      mcpEp = EndpointMcp nDoorMcp wReviewDoor wMixedDesc AppsReads
        [MkTool nAppOnlyItems wListItems ConfirmNone UiNone]
        [MkSqlTool nReview pos4000 nAuditRead]
        []
      desc = oneLayer (MkSchema
        nPsqlMix noNames [codeRef] [] []
        [itemRel, learnerRelWith [MkBaseAttribute nCode (TypeRefinement nPsqlOnlyCode) WritingCaller], reviewKeyRel, reviewReadRel, reviewLearnerRel]
        [] [] [] []
        [ MkPolicy nStaff nItem PolicyAll
        , MkPolicy nStaff nReviewRead PolicyAll
        , MkPolicy nReviewer nItem PolicyAll ]
        queries [] [auditReadProgram]
        [ MkPrincipal nStaff [] [nAppOnlyItems, nSharedItem] [nAuditRead] [] [] [] [] []
        , MkPrincipal nReviewer [] reviewerReads [] [MkRelease nReviewLearner ReleaseGuarded] [] [] [] [] ]
        [MkLoginRole nDoor (MkNonEmpty nStaff []) pos4 pos5000]
        [MkPsqlLogin nReview (MkNonEmpty nReviewer []) pos8 pos15000]
        [] [httpEp, mcpEp] [] [])
      baseExports = [ MkExport DeclSchema Refl nPsqlMix pMixMod nPsqlMix
                    , MkExport DeclQuery Refl nAppOnlyItems pMixMod nAppOnlyItems
                    , MkExport DeclQuery Refl nSharedItem pMixMod nSharedItem
                    , MkExport DeclUpdateProgram Refl nAuditRead pMixMod nAuditRead
                    , MkExport DeclLoginRole Refl nDoor pMixMod nDoor ]
      exports = if withReviewerQueries
                  then baseExports ++ [MkExport DeclQuery Refl nPsqlOnlyItem pMixMod nPsqlOnlyItem]
                  else baseExports
  in (desc, MkEmitMap exports)

badPolicyPsqlSchema : (SemanticDesc, EmitMap)
badPolicyPsqlSchema =
  let badQ = MkQuery nReadSecret Many []
        (RelRules (MkNonEmpty
          (MkRule
            [MkAtom (SourceRelation nSecret) []]
            []
            (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId))) []))
          []))
        [] [nSecret] PremiseNone
      desc = oneLayer (MkSchema
        nPsqlBad noNames [] [] []
        [itemRel, secretRel]
        [] [] [] []
        [MkPolicy nReviewer nItem PolicyAll]
        [badQ] [] []
        [MkPrincipal nReviewer [] [nReadSecret] [] [] [] [] [] []]
        []
        [MkPsqlLogin nReview (MkNonEmpty nReviewer []) pos4 pos15000]
        [] [] [] [])
      exports = [ MkExport DeclSchema Refl nPsqlBad pBadMod nPsqlBad
                , MkExport DeclQuery Refl nReadSecret pBadMod nReadSecret ]
  in (desc, MkEmitMap exports)

orphanPrincipalSchema : (SemanticDesc, EmitMap)
orphanPrincipalSchema =
  let ghostQ = MkQuery nGhostQuery Many []
        (RelRules (MkNonEmpty
          (MkRule
            [MkAtom (SourceRelation nItem) []]
            []
            (MkNonEmpty (MkProjected nId (HeadTerm (ExprAttribute (safeNat 0) nId))) []))
          []))
        [] [nItem] PremiseNone
      desc = oneLayer (MkSchema
        nOrphanMod noNames [] [] []
        [itemRel]
        [] [] [] []
        [MkPolicy nGhost nItem PolicyAll]
        [ghostQ] [] []
        [MkPrincipal nGhost [] [nGhostQuery] [] [] [] [] [] []]
        [] [] [] [] [] [])
      exports = [ MkExport DeclSchema Refl nOrphanMod pOrphanMod nOrphanMod
                , MkExport DeclQuery Refl nGhostQuery pOrphanMod nGhostQuery ]
  in (desc, MkEmitMap exports)

denPlusPsqlSchema : (SemanticDesc, EmitMap)
denPlusPsqlSchema =
  let emptyFinish = MkFinish [] (MkPayload []) ErrorNever [] AgainUntilSettled AgainUntilSettled CommitNothing
      root = MkRoot nSweep TriggerCommanded RootGiven (MkPayload []) [] emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow nSweeps nApp [] [] [root] [] [] []
      psqlQ = MkQuery nPsqlAudit Many [MkParam nId (ParamScalar str64)]
        (RelRules (MkNonEmpty
          (MkRule
            [MkAtom (SourceRelation nItem) [MkBinding nId (ExprParam nId)]]
            []
            (MkNonEmpty (MkProjected nId (HeadTerm (ExprParam nId))) []))
          []))
        [] [] PremiseNone
      desc = oneLayer (MkSchema
        nDenPsql noNames [] [] []
        [itemRel]
        [] [] [] []
        [MkPolicy nReviewer nItem PolicyAll]
        [psqlQ] [] []
        [ MkPrincipal nApp [] [] [] [] [] [] [] []
        , MkPrincipal nReviewer [] [nPsqlAudit] [] [] [] [] [] [] ]
        [MkLoginRole nWorker (MkNonEmpty nApp []) pos4 pos5000]
        [MkPsqlLogin nReview (MkNonEmpty nReviewer []) pos4 pos15000]
        [] [] [flow] [])
      exports = [ MkExport DeclSchema Refl nDenPsql pDenMod nDenPsql
                , MkExport DeclFlow Refl nSweeps pDenMod nSweeps
                , MkExport DeclLoginRole Refl nWorker pDenMod nWorker
                , MkExport DeclQuery Refl nPsqlAudit pDenMod nPsqlAudit ]
  in (desc, MkEmitMap exports)

-- ---------------------------------------------------------------------------------------------------------------
-- Request helpers

envelopeOf : Json -> Bytes
envelopeOf body =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", body)
    , ("version", JInt 2) ]))

generateBytes : (SemanticDesc, EmitMap) -> Bytes
generateBytes (d, em) =
  envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned d em))
            , ("installer", JString "bootstrapSuperuser")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ])

migrateNewBytes : (SemanticDesc, EmitMap) -> Bytes
migrateNewBytes (d, em) =
  envelopeOf (JObject
    [ ("authorization", JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])])
    , ("installations", JArray
        [ JObject
            [ ("folder", JString "0001_init")
            , ("history", JObject [("kind", JString "fresh")])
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

expectGenerated : (0 pg : Pg19Assumed) -> String -> (SemanticDesc, EmitMap) -> Either String Outputs
expectGenerated pg label input = do
  ans <- runReq pg (generateBytes input)
  case ans of
    AnswerGenerated out => Right out
    AnswerIce ice => Left (label ++ ": unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left (label ++ ": unexpected refusal: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
    _ => Left (label ++ ": unexpected answer kind")

moduleOf : String -> ProjectPath -> Outputs -> Either String ModulePair
moduleOf label mo out = case lookupMap mo out.modules of
  Found mp => Right mp
  Missing => Left (label ++ ": missing generated module " ++ mo.text)

-- ---------------------------------------------------------------------------------------------------------------
-- Checks

checkPurePsql : (0 pg : Pg19Assumed) -> List String
checkPurePsql pg = case expectGenerated pg "purePsql" purePsqlSchema of
  Left err => [err]
  Right out => case moduleOf "purePsql" pPureMod out of
    Left err => [err]
    Right mp =>
      (if isInfixOf "psqlItems" mp.js then ["purePsql: .g.js must omit psqlItems: " ++ mp.js] else [])
      ++ (if isInfixOf "psqlItems" mp.dts then ["purePsql: .g.d.ts must omit psqlItems: " ++ mp.dts] else [])
      ++ (if isInfixOf "PureOnlyTag" mp.js || isInfixOf "PureOnlyTag" mp.dts
            then ["purePsql: generated module must omit exclusive refinement PureOnlyTag"] else [])
      ++ (if isNil (mapToList out.clients) then [] else ["purePsql: expected no clients"])
      ++ (if isNil (mapToList out.documents) then [] else ["purePsql: expected no documents"])

checkMixedAndInvariance : (0 pg : Pg19Assumed) -> List String
checkMixedAndInvariance pg =
  case (expectGenerated pg "mixedWith" (mixedPsqlSchema True), expectGenerated pg "mixedBase" (mixedPsqlSchema False)) of
    (Left e1, Left e2) => [e1, e2]
    (Left e, Right _) => [e]
    (Right _, Left e) => [e]
    (Right outWith, Right outBase) =>
      let modErrs = case (moduleOf "mixedWith" pMixMod outWith, moduleOf "mixedBase" pMixMod outBase) of
            (Right mpWith, Right mpBase) =>
              (if isInfixOf "export const sharedItem" mpWith.js then [] else ["mixedWith: .g.js missing sharedItem"])
              ++ (if isInfixOf "export const appOnlyItems" mpWith.js then [] else ["mixedWith: .g.js missing appOnlyItems"])
              ++ (if isInfixOf "export const door" mpWith.js then [] else ["mixedWith: .g.js missing door"])
              ++ (if isInfixOf "psqlOnlyItem" mpWith.js || isInfixOf "psqlOnlyItem" mpWith.dts
                    then ["mixedWith: generated module must omit psqlOnlyItem"] else [])
              ++ (if isInfixOf "PsqlOnlyCode" mpWith.dts
                    then ["mixedWith: .g.d.ts must omit PsqlOnlyCode type alias"] else [])
              ++ (if isInfixOf "reviewer" mpWith.js || isInfixOf "reviewer" mpWith.dts
                    then ["mixedWith: generated module must never leak reviewer"] else [])
              ++ (if mpWith.js == mpBase.js && mpWith.dts == mpBase.dts then []
                    else ["contract invariance: mixedWith generated module diverged from mixedBase"])
            (Left e, _) => [e]
            (_, Left e) => [e]
          clientErrs = case mapToList outWith.clients of
            [(_, cm)] =>
              if isInfixOf "psqlOnlyItem" cm.source || isInfixOf "reviewer" cm.source
                then ["mixedWith: client leaked psqlOnlyItem or reviewer"] else []
            _ => ["mixedWith: expected exactly 1 HTTP client module"]
          docErrs =
            let docs = mapToList outWith.documents in
            (if length docs == 2 then [] else ["mixedWith: expected 2 documents (OpenAPI + MCP), got " ++ show (length docs)])
            ++ concatMap (\(_, txt) =>
                 if isInfixOf "psqlOnlyItem" txt || isInfixOf "reviewer" txt
                   then ["mixedWith: document leaked psqlOnlyItem or reviewer"] else []) docs
          migErrs = case runReq pg (migrateNewBytes (mixedPsqlSchema True)) of
            Right (AnswerMigrations _) => []
            Right (AnswerIce ice) => ["mixedWith migrateNew: unexpected ICE: " ++ renderDoc (iceDoc ice)]
            Right (AnswerRefused rs) => ["mixedWith migrateNew: unexpected refusal: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))]
            Right _ => ["mixedWith migrateNew: unexpected answer"]
            Left err => ["mixedWith migrateNew: " ++ err] in
      modErrs ++ clientErrs ++ docErrs ++ migErrs

checkBadPolicyRefused : (0 pg : Pg19Assumed) -> List String
checkBadPolicyRefused pg = case runReq pg (generateBytes badPolicyPsqlSchema) of
  Left err => ["badPolicyPsql: " ++ err]
  Right (AnswerRefused rs) =>
    if any (\l => refusalCode l.refusal == "GZ0702") (neToList rs) then []
    else ["badPolicyPsql: expected GZ0702, got " ++ joinBy "," (map (refusalCode . (.refusal)) (neToList rs))]
  Right (AnswerIce ice) => ["badPolicyPsql: unexpected ICE: " ++ renderDoc (iceDoc ice)]
  Right (AnswerGenerated _) => ["badPolicyPsql: unexpectedly generated without policy on Secret"]
  Right _ => ["badPolicyPsql: unexpected answer"]

checkOrphanRefused : (0 pg : Pg19Assumed) -> List String
checkOrphanRefused pg = case runReq pg (generateBytes orphanPrincipalSchema) of
  Left err => ["orphan: " ++ err]
  Right (AnswerRefused rs) =>
    if any (\l => refusalCode l.refusal == "GZ0090") (neToList rs) then []
    else ["orphan: expected GZ0090 LoweringExport, got " ++ joinBy "," (map (refusalCode . (.refusal)) (neToList rs))]
  Right (AnswerIce ice) => ["orphan: returned ICE instead of GZ0090: " ++ renderDoc (iceDoc ice)]
  Right (AnswerGenerated _) => ["orphan: unexpectedly generated without any loginRole or psqlLogin"]
  Right _ => ["orphan: unexpected answer"]

checkDenCoexistence : (0 pg : Pg19Assumed) -> List String
checkDenCoexistence pg = case expectGenerated pg "denPlusPsql" denPlusPsqlSchema of
  Left err => [err]
  Right out => case moduleOf "denPlusPsql" pDenMod out of
    Left err => [err]
    Right mp =>
      (if isInfixOf "export const Sweeps" mp.js then [] else ["denPlusPsql: missing Sweeps flow export"])
      ++ (if isInfixOf "psqlAudit" mp.js || isInfixOf "psqlAudit" mp.dts
            then ["denPlusPsql: generated module must omit psqlAudit"] else [])

covering
main : IO ()
main = do
  pg <- assumePg19
  let failures =
        checkPurePsql pg
        ++ checkMixedAndInvariance pg
        ++ checkBadPolicyRefused pg
        ++ checkOrphanRefused pg
        ++ checkDenCoexistence pg
  traverse_ (\e => putStrLn ("FAIL: " ++ e)) failures
  putStrLn ("pipeline-psql-login: 6 scenarios (pure psqlLogin, mixed loginRole+psqlLogin+guarded+HTTP+MCP, contract invariance, policy GZ0702, orphan GZ0090, den coexistence), "
            ++ show (length failures) ++ " failures")
  if null failures then pure () else exitFailure
