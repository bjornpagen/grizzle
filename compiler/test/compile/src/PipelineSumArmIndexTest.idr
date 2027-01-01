||| End-to-end compiler pipeline tests for sum-arm elimination (`Opt.Rules.Simplify.SumArmCell`) and partial-unique
||| sum-field index seeks (`Analysis.Index.PartialSumKeyIndex` + `SumFieldSeek`):
|||
||| 1. Zero-migration upgrade: an installed schema with partial unique keys `StudentTimebackIdKey`
|||    (`KeySumField timebackId "present" "value"` where `sumTag(timebackId) = "present"`) and `StaffRosterClerkIdKey`
|||    (`KeySumField clerkLink "linked" "clerkId"` where `sumTag(clerkLink) = "linked"`) adds `SourceSumArm` queries
|||    (`readUserByTimebackId`, `readStaffPermissionsByClerkId`, `readStudentByJoin`, `readStudentWithAbsentArm`):
|||    - `migrateNew` against the installed snapshot returns `Unchanged` (ZERO DDL migration, ZERO new indexes!).
|||    - Generated JS emits `INDEX_SCAN(g__0 "AlphaTest"."Student__StudentTimebackIdKey__key")`,
|||      `INDEX_SCAN(g__0 "AlphaTest"."StaffRoster__StaffRosterClerkIdKey__key")`, and
|||      `INDEX_SCAN(g__1 "AlphaTest"."Student__StudentTimebackIdKey__key")` with ZERO `SEQ_SCAN` and ZERO `unnest`.
||| 2. Non-key sum-arm fallback: querying `SourceSumArm` on a sum column (`altCode`) without a partial unique key
|||    synthesizes a planned partial expression `SumFieldIndexKind` index and compiles with ZERO `SEQ_SCAN` and ZERO
|||    `unnest`, while still creating ZERO redundant secondary indexes for `timebackId` or `clerkLink`.
module PipelineSumArmIndexTest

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
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

pp : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
pp s {ok} = MkProjectPath s ok

int8Ty : TypeDesc
int8Ty = TypeScalar ScalarInt8

idTextRef : RefinementDesc
idTextRef = MkRefinement (nm "BoundedId") (TypeText [] (BytesAtMost (MkSafeInt 255 Refl))) CheckNone

idTextTy : TypeDesc
idTextTy = TypeRefinement (nm "BoundedId")

pos10 : PositiveInt
pos10 = MkPositiveInt 10 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

optTbKind : EnumerationDesc
optTbKind = MkEnumeration (nm "OptionalTimebackIdTag") (ValuesUnordered [nm "absent", nm "present"])

optTbSum : SumTypeDesc
optTbSum = MkSumType (nm "OptionalTimebackId") (nm "OptionalTimebackIdTag")
  (MkNonEmpty
    (MkSumArm (nm "absent") [] CheckNone)
    [MkSumArm (nm "present") [MkAttribute (nm "value") idTextTy] CheckNone])

optClerkKind : EnumerationDesc
optClerkKind = MkEnumeration (nm "OptionalClerkIdTag") (ValuesUnordered [nm "unlinked", nm "linked"])

optClerkSum : SumTypeDesc
optClerkSum = MkSumType (nm "OptionalClerkId") (nm "OptionalClerkIdTag")
  (MkNonEmpty
    (MkSumArm (nm "unlinked") [] CheckNone)
    [MkSumArm (nm "linked") [MkAttribute (nm "clerkId") idTextTy] CheckNone])

studentRel : RelationDesc
studentRel =
  MkRelation (nm "Student")
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "timebackId") (TypeSum (nm "OptionalTimebackId")) WritingCaller
        , MkBaseAttribute (nm "altCode") (TypeSum (nm "OptionalTimebackId")) WritingCaller ]))

staffRosterRel : RelationDesc
staffRosterRel =
  MkRelation (nm "StaffRoster")
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "clerkLink") (TypeSum (nm "OptionalClerkId")) WritingCaller ]))

lookupRel : RelationDesc
lookupRel =
  MkRelation (nm "Lookup")
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "tb") idTextTy WritingCaller ]))

guardedRel : RelationDesc
guardedRel =
  MkRelation (nm "Guarded")
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") int8Ty WritingCaller)
        [ MkBaseAttribute (nm "active") (TypeScalar ScalarBool) WritingCaller
        , MkBaseAttribute (nm "code") (TypeSum (nm "OptionalTimebackId")) WritingCaller ]))

guardedCodeKey : ConstraintDesc
guardedCodeKey =
  MkConstraint (nm "GuardedCodeKey") Disclosed
    (RuleKey
      (MkSide (nm "Guarded")
        (MkNonEmpty (TermSumField (nm "code") (nm "present") (nm "value")) [])
        [ ExprCompare CompareEq (ExprRow (nm "active")) (ExprLiteral (ValueBoolean True))
        , ExprCompare CompareEq
            (ExprSumTag (ExprRow (nm "code")))
            (ExprLiteral (ValueTyped (TypeEnum (nm "OptionalTimebackIdTag") SubsetEvery) "present")) ]))

studentTimebackIdKey : ConstraintDesc
studentTimebackIdKey =
  MkConstraint (nm "StudentTimebackIdKey") Disclosed
    (RuleKey
      (MkSide (nm "Student")
        (MkNonEmpty (TermSumField (nm "timebackId") (nm "present") (nm "value")) [])
        [ ExprCompare CompareEq
            (ExprSumTag (ExprRow (nm "timebackId")))
            (ExprLiteral (ValueTyped (TypeEnum (nm "OptionalTimebackIdTag") SubsetEvery) "present")) ]))

staffRosterClerkIdKey : ConstraintDesc
staffRosterClerkIdKey =
  MkConstraint (nm "StaffRosterClerkIdKey") Disclosed
    (RuleKey
      (MkSide (nm "StaffRoster")
        (MkNonEmpty (TermSumField (nm "clerkLink") (nm "linked") (nm "clerkId")) [])
        [ ExprCompare CompareEq
            (ExprSumTag (ExprRow (nm "clerkLink")))
            (ExprLiteral (ValueTyped (TypeEnum (nm "OptionalClerkIdTag") SubsetEvery) "linked")) ]))

byIdQuery : QueryDesc
byIdQuery =
  MkQuery (nm "byId") Many [MkParam (nm "id") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "id") (ExprParam (nm "id"))]]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "timebackId") (HeadTerm (ExprAttribute (safeNat 0) (nm "timebackId")))]))
      []))
    [] [] PremiseNone

staffByIdQuery : QueryDesc
staffByIdQuery =
  MkQuery (nm "staffById") Many [MkParam (nm "id") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "StaffRoster")) [MkBinding (nm "id") (ExprParam (nm "id"))]]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "clerkLink") (HeadTerm (ExprAttribute (safeNat 0) (nm "clerkLink")))]))
      []))
    [] [] PremiseNone

lookupByIdQuery : QueryDesc
lookupByIdQuery =
  MkQuery (nm "lookupById") Many [MkParam (nm "id") (ParamScalar int8Ty), MkParam (nm "tb") (ParamScalar idTextTy)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Lookup")) [MkBinding (nm "id") (ExprParam (nm "id")), MkBinding (nm "tb") (ExprParam (nm "tb"))]]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "tb") (HeadTerm (ExprAttribute (safeNat 0) (nm "tb")))]))
      []))
    [] [] PremiseNone

guardedByIdQuery : QueryDesc
guardedByIdQuery =
  MkQuery (nm "guardedById") Many [MkParam (nm "id") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Guarded")) [MkBinding (nm "id") (ExprParam (nm "id"))]]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
      []))
    [] [] PremiseNone

readUserByTimebackId : QueryDesc
readUserByTimebackId =
  MkQuery (nm "readUserByTimebackId") Many [MkParam (nm "timebackId") (ParamScalar idTextTy)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Student")) []
        , MkAtom (SourceSumArm (ExprAttribute (safeNat 0) (nm "timebackId")) (nm "present"))
            [MkBinding (nm "value") (ExprParam (nm "timebackId"))] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "tb") (HeadTerm (ExprAttribute (safeNat 1) (nm "value")))]))
      []))
    [] [] PremiseNone

readStaffPermissionsByClerkId : QueryDesc
readStaffPermissionsByClerkId =
  MkQuery (nm "readStaffPermissionsByClerkId") Many [MkParam (nm "clerkId") (ParamScalar idTextTy)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "StaffRoster")) []
        , MkAtom (SourceSumArm (ExprAttribute (safeNat 0) (nm "clerkLink")) (nm "linked"))
            [MkBinding (nm "clerkId") (ExprParam (nm "clerkId"))] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
          [MkProjected (nm "clerkId") (HeadTerm (ExprAttribute (safeNat 1) (nm "clerkId")))]))
      []))
    [] [] PremiseNone

readStudentByJoin : QueryDesc
readStudentByJoin =
  MkQuery (nm "readStudentByJoin") Many [MkParam (nm "id") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Lookup")) [MkBinding (nm "id") (ExprParam (nm "id"))]
        , MkAtom (SourceRelation (nm "Student")) []
        , MkAtom (SourceSumArm (ExprAttribute (safeNat 1) (nm "timebackId")) (nm "present"))
            [MkBinding (nm "value") (ExprAttribute (safeNat 0) (nm "tb"))] ]
        []
        (MkNonEmpty (MkProjected (nm "studentId") (HeadTerm (ExprAttribute (safeNat 1) (nm "id")))) []))
      []))
    [] [] PremiseNone

readStudentWithAbsentArm : QueryDesc
readStudentWithAbsentArm =
  MkQuery (nm "readStudentWithAbsentArm") Many [MkParam (nm "id") (ParamScalar int8Ty)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Student")) [MkBinding (nm "id") (ExprParam (nm "id"))]
        , MkAtom (SourceSumArm (ExprAttribute (safeNat 0) (nm "timebackId")) (nm "absent")) [] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
      []))
    [] [] PremiseNone

readStudentByAltCode : QueryDesc
readStudentByAltCode =
  MkQuery (nm "readStudentByAltCode") Many [MkParam (nm "altCode") (ParamScalar idTextTy)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Student")) []
        , MkAtom (SourceSumArm (ExprAttribute (safeNat 0) (nm "altCode")) (nm "present"))
            [MkBinding (nm "value") (ExprParam (nm "altCode"))] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
      []))
    [] [] PremiseNone

readGuardedUnfiltered : QueryDesc
readGuardedUnfiltered =
  MkQuery (nm "readGuardedUnfiltered") Many [MkParam (nm "code") (ParamScalar idTextTy)]
    (RelRules (MkNonEmpty
      (MkRule
        [ MkAtom (SourceRelation (nm "Guarded")) []
        , MkAtom (SourceSumArm (ExprAttribute (safeNat 0) (nm "code")) (nm "present"))
            [MkBinding (nm "value") (ExprParam (nm "code"))] ]
        []
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
      []))
    [] [] PremiseNone

mkSchemaWith : List QueryDesc -> (SemanticDesc, EmitMap)
mkSchemaWith qs =
  let qNames = map (.name) qs
      modPath = pp "sum-arm.schema.ts"
      desc = oneLayer (MkSchema
        (nm "AlphaTest") noNames [idTextRef] [optTbKind, optClerkKind] [optTbSum, optClerkSum]
        [studentRel, staffRosterRel, lookupRel, guardedRel]
        [studentTimebackIdKey, staffRosterClerkIdKey, guardedCodeKey]
        [] [] []
        [ MkPolicy (nm "app") (nm "Student") PolicyAll
        , MkPolicy (nm "app") (nm "StaffRoster") PolicyAll
        , MkPolicy (nm "app") (nm "Lookup") PolicyAll
        , MkPolicy (nm "app") (nm "Guarded") PolicyAll ]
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

expectZeroDdlMigration : String -> Answer -> Either String ()
expectZeroDdlMigration _ (AnswerMigrations (MkNonEmpty (_, Unchanged) [])) = Right ()
expectZeroDdlMigration label (AnswerMigrations (MkNonEmpty (_, Folder files _ _) [])) =
  case mapToList files of
    [] => Right ()
    fs => Left (label ++ ": expected zero DDL migration files, got keys=" ++ show (map fst fs) ++ ":\n" ++ concatMap (\(k, v) => "=== " ++ k ++ " ===\n" ++ v) fs)
expectZeroDdlMigration label (AnswerRefused rs) =
  Left (label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs)))
expectZeroDdlMigration label (AnswerIce ice) = Left (label ++ ": ICE: " ++ renderDoc (iceDoc ice))
expectZeroDdlMigration label _ = Left (label ++ ": unexpected answer")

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

checks : (0 pg : Pg19Assumed) -> Either String ()
checks pg = do
  -- 1. Fresh install v1 (baseline tables + partial unique keys, no sum-arm queries yet)
  let baseQs = [byIdQuery, staffByIdQuery, lookupByIdQuery, guardedByIdQuery]
      v1 = mkSchemaWith baseQs
  ans1 <- runReq pg (migrateNewBytes "1_init" histJsonFresh v1)
  (files1, snap1) <- expectFolder "v1 fresh install" ans1
  let ddl1 = concatMap snd files1
  assertTrue ("v1 DDL must create Student__StudentTimebackIdKey__key, got:\n" ++ ddl1)
    (isInfixOf "CREATE UNIQUE INDEX \"Student__StudentTimebackIdKey__key\"" ddl1)
  assertTrue ("v1 DDL must create StaffRoster__StaffRosterClerkIdKey__key, got:\n" ++ ddl1)
    (isInfixOf "CREATE UNIQUE INDEX \"StaffRoster__StaffRosterClerkIdKey__key\"" ddl1)
  assertTrue ("v1 DDL must have ZERO non-unique CREATE INDEX, got:\n" ++ ddl1)
    (not (isInfixOf "CREATE INDEX " ddl1))

  -- 2. Upgrade to v2 adding SourceSumArm queries on existing partial unique keys: ZERO schema migration!
  let v2 = mkSchemaWith
        (baseQs ++
          [ readUserByTimebackId
          , readStaffPermissionsByClerkId
          , readStudentByJoin
          , readStudentWithAbsentArm ])
  ans2 <- runReq pg (migrateNewBytes "2_add_sum_arm_queries" (histJsonInstalled snap1) v2)
  expectZeroDdlMigration "v2 adding SourceSumArm queries on partial unique keys" ans2

  -- 3. Generate v2 against snap1 and verify INDEX_SCAN advice + zero SEQ_SCAN + zero unnest!
  gen2 <- runReq pg (generateBytes (histJsonInstalled snap1) v2)
  js2 <- expectGeneratedJs "v2 generate" gen2
  assertTrue ("v2 JS must emit INDEX_SCAN(g__0 \"AlphaTest\".\"Student__StudentTimebackIdKey__key\"), got:\n" ++ js2)
    (isInfixOf "INDEX_SCAN(g__0 \\\"AlphaTest\\\".\\\"Student__StudentTimebackIdKey__key\\\")" js2
     || isInfixOf "INDEX_SCAN(g__0 \"AlphaTest\".\"Student__StudentTimebackIdKey__key\")" js2)
  assertTrue ("v2 JS must emit INDEX_SCAN(g__0 \"AlphaTest\".\"StaffRoster__StaffRosterClerkIdKey__key\"), got:\n" ++ js2)
    (isInfixOf "INDEX_SCAN(g__0 \\\"AlphaTest\\\".\\\"StaffRoster__StaffRosterClerkIdKey__key\\\")" js2
     || isInfixOf "INDEX_SCAN(g__0 \"AlphaTest\".\"StaffRoster__StaffRosterClerkIdKey__key\")" js2)
  assertTrue ("v2 JS must emit join-probe INDEX_SCAN(g__1 \"AlphaTest\".\"Student__StudentTimebackIdKey__key\"), got:\n" ++ js2)
    (isInfixOf "INDEX_SCAN(g__1 \\\"AlphaTest\\\".\\\"Student__StudentTimebackIdKey__key\\\")" js2
     || isInfixOf "INDEX_SCAN(g__1 \"AlphaTest\".\"Student__StudentTimebackIdKey__key\")" js2)
  assertTrue ("v2 JS must have ZERO SEQ_SCAN, got:\n" ++ js2)
    (not (isInfixOf "SEQ_SCAN" js2))
  assertTrue ("v2 JS must have ZERO unnest, got:\n" ++ js2)
    (not (isInfixOf "unnest(" js2))

  -- 4. Non-key fallback + extra-predicate partial-key safety:
  --    v3 adds readStudentByAltCode (no partial key) and readGuardedUnfiltered (partial key has extra `active = true`
  --    predicate that the query does NOT prove, so it MUST NOT reuse Guarded__GuardedCodeKey__key).
  let v3 = mkSchemaWith
        (baseQs ++
          [ readUserByTimebackId
          , readStaffPermissionsByClerkId
          , readStudentByAltCode
          , readGuardedUnfiltered ])
  ans3 <- runReq pg (migrateNewBytes "1_init_v3" histJsonFresh v3)
  (files3, snap3) <- expectFolder "v3 fresh install" ans3
  let ddl3 = concatMap snd files3
  assertTrue ("v3 DDL must synthesize a planned non-unique CREATE INDEX for altCode, got:\n" ++ ddl3)
    (isInfixOf "CREATE INDEX " ddl3 && isInfixOf "(\"altCode\")" ddl3)
  assertTrue ("v3 DDL must synthesize a planned non-unique CREATE INDEX for Guarded.code (must NOT wrongly reuse GuardedCodeKey), got:\n" ++ ddl3)
    (isInfixOf "CREATE INDEX " (unlines (filter (\l => isInfixOf "\"Guarded\"" l && isInfixOf "(\"code\")" l) (lines ddl3))))
  assertTrue ("v3 DDL must NOT synthesize a redundant secondary CREATE INDEX for timebackId or clerkLink, got:\n" ++ ddl3)
    (not (isInfixOf "CREATE INDEX " (unlines (filter (\l => isInfixOf "timebackId" l || isInfixOf "clerkLink" l) (lines ddl3)))))
  gen3 <- runReq pg (generateBytes (histJsonInstalled snap3) v3)
  js3 <- expectGeneratedJs "v3 generate" gen3
  assertTrue ("v3 JS must NOT advise Guarded__GuardedCodeKey__key for readGuardedUnfiltered, got:\n" ++ js3)
    (not (isInfixOf "Guarded__GuardedCodeKey__key" js3))
  assertTrue ("v3 JS must have ZERO SEQ_SCAN, got:\n" ++ js3)
    (not (isInfixOf "SEQ_SCAN" js3))
  assertTrue ("v3 JS must have ZERO unnest, got:\n" ++ js3)
    (not (isInfixOf "unnest(" js3))

covering
main : IO ()
main = do
  pg <- assumePg19
  case checks pg of
    Right () => putStrLn "PipelineSumArmIndexTest: ok"
    Left msg => do
      putStrLn ("PipelineSumArmIndexTest FAILED: " ++ msg)
      exitFailure
