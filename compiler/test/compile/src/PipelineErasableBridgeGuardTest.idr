||| End-to-end compiler pipeline tests for `g.erasableLink` (secondary-key bridge admission for `g.scopeThrough`
||| mapping relations) and `g.eraseGuard` (declarative pre-delete refusal guards on erasable lock groups):
|||
||| Reads canonical `fixtures/erasable-bridge-guard.desc` (multi-layer `BridgeIdentity` + `BridgeApp`) at runtime and
||| verifies all 10 pipeline, planner, erasure, and error-channel invariants:
||| 1. `BridgeAndGuards`: `Pipeline.answer` returns `AnswerGenerated` (0 refusals, 0 ICE), `eraseStudentUnit` places
|||    both `GuardBeforeEffects` strictly before every `ChangeStmt`, deletes `ClerkAccount` before `Student` via a
|||    retained non-PK covering B-tree `IndexSeek` on `ClerkAccount(studentId)`, and proves `RobustRC` + `DeadlockFree`.
||| 2. `UndeclaredExternalRefused`: undeclared table holding `StudentId` refuses `GZ0408` (`HeldOutsideGroup`).
||| 3. `ExternalFkIntoBridgeRefused`: external table referencing `ClerkAccount(clerkId)` refuses `GZ0408` (`InclusionIntoGroup`).
||| 4. `LinkGroupNotErasable`: `erasableLink` targeting a kept lock group refuses `GZ0408`.
||| 5. `LinkWriteOnceGroup`: `erasableLink` on a write-once group's relation refuses `GZ0408`.
||| 6. `LinkKeyMismatch`: `erasableLink` whose column type mismatches the group key refuses `GZ0408`.
||| 7. `GuardGroupNotErasable`: `eraseGuard` targeting a kept lock group refuses `GZ0408`.
||| 8. `GuardKeyMismatch`: `eraseGuard` whose blocker key type mismatches the group key refuses `GZ0408`.
||| 9. `HiddenExternalGuardExistenceChannel`: `hidden` `eraseGuard` over a derived blocker reading a relation outside
|||    the eraser principal's Read view refuses `GZ0707` (`ExistenceChannel`).
||| 10. `DisclosedExternalGuard`: the same external blocker guard declared `disclosed` compiles cleanly.
module PipelineErasableBridgeGuardTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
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
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Registry
import Grizzle.Logical.Claim
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Write
import Grizzle.Logical.Build
import Grizzle.Check.Codebook
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Statement
import Grizzle.Plan.Catalogue
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Canonical JSON builders and splicers (zero compile-time AST proof reduction)

jObj : List (String, Json) -> Json
jObj ms = JObject (sortBy (\(a, _), (b, _) => compare a b) ms)

txt64Json : Json
txt64Json = jObj
  [ ("bytes", jObj [("bytes", JInt 64), ("kind", JString "atMost")])
  , ("kind", JString "text")
  , ("patterns", JArray []) ]

refTyJson : String -> Json
refTyJson n = jObj [("kind", JString "refinement"), ("name", JString n)]

baseAttrJson : String -> Json -> Json
baseAttrJson n ty = jObj [("name", JString n), ("type", ty), ("writing", jObj [("kind", JString "caller")])]

jSet : List Json -> Json
jSet xs = JArray (sortBy (\a, b => compare (printJson a) (printJson b)) xs)

baseRelJson : String -> List String -> Json -> List Json -> Json
baseRelJson name key writeMode attrs = jObj
  [ ("definition", jObj
      [ ("attributes", jSet attrs)
      , ("key", JArray (map JString key))
      , ("kind", JString "base")
      , ("writeMode", writeMode) ])
  , ("name", JString name) ]

ownClockJson : Json
ownClockJson = jObj [("clock", jObj [("kind", JString "own")]), ("kind", JString "insertOnly")]

groupClockJson : String -> Json
groupClockJson lg = jObj [("clock", jObj [("kind", JString "group"), ("lockGroup", JString lg)]), ("kind", JString "insertOnly")]

mutableModeJson : String -> Json
mutableModeJson lg = jObj [("kind", JString "mutable"), ("lockGroup", JString lg)]

sideJson : String -> List String -> Json
sideJson rel cols = jObj
  [ ("relation", JString rel)
  , ("terms", JArray (map (\c => jObj [("attribute", JString c), ("kind", JString "attribute")]) cols))
  , ("where", JArray []) ]

appendArrayField : String -> List Json -> List (String, Json) -> List (String, Json)
appendArrayField _ [] ms = ms
appendArrayField key extra ms = map upd ms
  where
    upd : (String, Json) -> (String, Json)
    upd (k, JArray xs) = if k == key then (k, jSet (xs ++ extra)) else (k, JArray xs)
    upd kv = kv

setField : String -> Json -> List (String, Json) -> List (String, Json)
setField key val = map (\(k, v) => if k == key then (k, val) else (k, v))

schemaNamed : String -> Json -> Bool
schemaNamed target (JObject ms) = any (\(k, v) => k == "name" && (case v of { JString s => s == target; _ => False })) ms
schemaNamed _ _ = False

spliceSchemas : List Json -> List Json -> List Json -> Json -> Json
spliceSchemas extraIdGroups extraAppRels extraAppCons (JObject ms) =
  let emptySpans = jObj [("files", JArray []), ("spans", JArray [])]
      ms1 = setField "spans" emptySpans ms in
  JObject (map updDesc ms1)
  where
    updSchema : Json -> Json
    updSchema s@(JObject sms) =
      if schemaNamed "BridgeIdentity" s then
        JObject (appendArrayField "lockGroups" extraIdGroups sms)
      else if schemaNamed "BridgeApp" s then
        JObject (appendArrayField "constraints" extraAppCons (appendArrayField "relations" extraAppRels sms))
      else s
    updSchema s = s

    updDesc : (String, Json) -> (String, Json)
    updDesc ("description", JObject dms) =
      ("description", JObject (map (\kv => case kv of
        ("schemas", JArray ss) => ("schemas", JArray (map updSchema ss))
        other => other) dms))
    updDesc kv = kv
spliceSchemas _ _ _ j = j

-- ---------------------------------------------------------------------------------------------------------------
-- Pipeline request and planner helpers

generateBytes : Json -> Bytes
generateBytes inputJson =
  bytesFromUtf8 (printJson (jObj
    [ ("format", JString "grizzle.engine.request")
    , ("request", jObj
        [ ("installations", JArray
            [ jObj
                [ ("history", jObj [("kind", JString "fresh")])
                , ("input", inputJson)
                , ("installer", JString "bootstrapSuperuser")
                , ("planAdvice", JString "on") ] ])
        , ("kind", JString "generate") ])
    , ("version", JInt 2) ]))

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg req = case readRequest req of
  RequestUnreadable u => Left ("unreadable request: " ++ u.message)
  ReadRequest r => Right (answer pg r)

covering
renderNamed : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderNamed cs =
  let root = schemaRoot (envOf cs)
      named : QualName -> QualIdent
      named q = case (identName q.schema.schemaText, identName q.name.userNameText) of
        (IsIdentName sc, IsIdentName n) => spellIn (UserSchema sc) (UserRelation n)
        _ => spellIn (UserSchema root) (UserRelation root) in
  andThen (nextCodebook emptyCodebook cs) $ \book =>
  baseRender cs (MkSqlNames root named (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

-- ---------------------------------------------------------------------------------------------------------------
-- Checks

checkPlannedErase : (cs : CheckedSchema) -> {0 ap : AccessProofs (rosterOf (envOf cs))} -> PlannedCatalogue {r = rosterOf (envOf cs)} cs ap -> List String
checkPlannedErase cs pc =
  case findFirst (\w => (writeIR w).path.declName.name.userNameText == "eraseStudentUnit") (plannedWrites pc) of
    Missing => ["BridgeAndGuards: eraseStudentUnit not planned"]
    Found ew =>
      let stmts = writeStatements ew
          changes = writeChanges (writeIR ew)
          guardNames : List String
          guardNames = concatMap (\st => case st of
            GuardBeforeEffects v _ => [identText v.name]
            _ => []) (takeWhile (\st => case st of { GuardBeforeEffects _ _ => True; _ => False }) stmts)
          guardsBeforeAllChanges : List String
          guardsBeforeAllChanges =
            if sort guardNames == ["proctoringEvidenceHold", "studentExemptionActive"] then []
            else ["BridgeAndGuards: expected guards [proctoringEvidenceHold, studentExemptionActive] before all changes, got " ++ show guardNames]
          changeOrder : List String
          changeOrder = map (\c => (relRefName c.target).name.userNameText) changes
          posOf : String -> Lookup Nat
          posOf t = indexWhere (== t) changeOrder
          bridgeBeforeStudent : List String
          bridgeBeforeStudent = case (posOf "ClerkAccount", posOf "Student") of
            (Found b, Found s) =>
              if b < s then []
              else ["BridgeAndGuards: expected ClerkAccount deleted before Student, got order " ++ show changeOrder]
            _ => ["BridgeAndGuards: missing ClerkAccount or Student in eraseStudentUnit changes: " ++ show changeOrder]
          bridgeIndexOk : List String
          bridgeIndexOk =
            let clerkStmts = concatMap (\st => case st of
                  ChangeStmt idx (DeleteByKey _ _) s _ => case indexList idx changes of
                    Found ch => if (relRefName ch.target).name.userNameText == "ClerkAccount" then [s] else []
                    Missing => []
                  _ => []) stmts
                hasSecondarySeek = any (\s => any (\occ => case (occ.owner, occ.probe) of
                  (OwnRelation q _, IndexSeek ix _ _ _) =>
                    q.name.userNameText == "ClerkAccount"
                      && not (isKeyIndex ix)
                      && map (\col => identNameText (columnName cs col)) (neToList ix.indexCols) == ["studentId"]
                  _ => False) s.occurrences) clerkStmts in
            if hasSecondarySeek then []
            else ["BridgeAndGuards: ClerkAccount delete did not emit a non-PK IndexSeek on (studentId)"]
          retainedIndexOk : List String
          retainedIndexOk =
            let hasIdx = any (\ix => (declName (envOf cs) ix.indexRel).name.userNameText == "ClerkAccount"
                                     && not (isKeyIndex ix)
                                     && map (\col => identNameText (columnName cs col)) (neToList ix.indexCols) == ["studentId"])
                             (catalogueIndexes pc).indexes in
            if hasIdx then []
            else ["BridgeAndGuards: covering B-tree index on ClerkAccount(studentId) missing from final IndexPlan"]
      in guardsBeforeAllChanges ++ bridgeBeforeStudent ++ bridgeIndexOk ++ retainedIndexOk

covering
checkBridgeAndGuards : (0 pg : Pg19Assumed) -> Json -> List String
checkBridgeAndGuards pg baseJson =
  let genErr = case runReq pg (generateBytes baseJson) of
        Left err => ["BridgeAndGuards generate: " ++ err]
        Right (AnswerGenerated _) => []
        Right (AnswerRefused rs) =>
          ["BridgeAndGuards refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))]
        Right (AnswerIce ice) => ["BridgeAndGuards ICE: " ++ renderDoc (iceDoc ice)]
        Right _ => ["BridgeAndGuards: unexpected answer kind"]
      planErr = case decodeDesc baseJson of
        NotDecoded u => ["BridgeAndGuards decodeDesc failed: " ++ u.message]
        Decoded ci0 => case checkInstallation pg Fresh authorsOnly ci0 of
          Refused rs => ["BridgeAndGuards checkInstallation refused: " ++ joinBy "," (map refusalCode (neToList rs))]
          Internal ice => ["BridgeAndGuards checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
          Done ci =>
            let ls = installationLogical ci in
            case entailConstraints (schemaOf ls) ls of
              Refused _ => ["BridgeAndGuards entailConstraints refused"]
              Internal _ => ["BridgeAndGuards entailConstraints ICE"]
              Done cpl => case proveAccess cpl (storagePlanOf ls) ls of
                Refused rs => ["BridgeAndGuards proveAccess refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                Internal _ => ["BridgeAndGuards proveAccess ICE"]
                Done proofs => case renderNamed (schemaOf ls) of
                  Done cat => case watchedOf ci cat.catTable of
                    Done watched => case planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
                                           (noImports (schemaRoot (envOf (schemaOf ls)))) [] of
                      Refused rs => ["BridgeAndGuards planCatalogue refused: " ++ joinBy "," (map refusalCode (neToList rs))]
                      Internal ice => ["BridgeAndGuards planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                      Done (pc ** _) => checkPlannedErase (schemaOf ls) pc
                    _ => ["BridgeAndGuards watchedOf failed"]
                  _ => ["BridgeAndGuards renderNamed failed"] in
  genErr ++ planErr

checkRefusedWith : (0 pg : Pg19Assumed) -> String -> Json -> String -> (RefusalKind -> Bool) -> List String
checkRefusedWith pg label inputJson wantCode pred = case runReq pg (generateBytes inputJson) of
  Left err => [label ++ ": " ++ err]
  Right (AnswerGenerated _) => [label ++ ": unexpectedly generated (expected " ++ wantCode ++ ")"]
  Right (AnswerIce ice) => [label ++ ": returned ICE instead of " ++ wantCode ++ ": " ++ renderDoc (iceDoc ice)]
  Right (AnswerRefused rs) =>
    let allRs = map (.refusal) (neToList rs)
        matched = any (\r => refusalCode r == wantCode && pred r.kind) allRs in
    if matched then []
    else [label ++ ": expected " ++ wantCode ++ ", got: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) allRs)]
  Right _ => [label ++ ": unexpected answer kind"]

checkGenerated : (0 pg : Pg19Assumed) -> String -> Json -> List String
checkGenerated pg label inputJson = case runReq pg (generateBytes inputJson) of
  Left err => [label ++ ": " ++ err]
  Right (AnswerGenerated _) => []
  Right (AnswerRefused rs) =>
    [label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))]
  Right (AnswerIce ice) => [label ++ ": ICE: " ++ renderDoc (iceDoc ice)]
  Right _ => [label ++ ": unexpected answer kind"]

-- ---------------------------------------------------------------------------------------------------------------
-- Variant payloads (pure JSON values)

undeclaredRelJson : Json
undeclaredRelJson = baseRelJson "AuditLog" ["auditId"] ownClockJson
  [ baseAttrJson "auditId" txt64Json
  , baseAttrJson "studentId" (refTyJson "StudentId") ]

sessionLogRelJson : Json
sessionLogRelJson = baseRelJson "SessionLog" ["logId"] ownClockJson
  [ baseAttrJson "clerkId" (refTyJson "ClerkId")
  , baseAttrJson "logId" txt64Json ]

sessionLogFkJson : Json
sessionLogFkJson = jObj
  [ ("disclosure", JString "hidden")
  , ("name", JString "sessionLogClerk")
  , ("rule", jObj
      [ ("from", sideJson "SessionLog" ["clerkId"])
      , ("kind", JString "inclusion")
      , ("to", sideJson "ClerkAccount" ["clerkId"]) ]) ]

linkConstraintJson : String -> String -> String -> List String -> Json
linkConstraintJson name lg rel cols = jObj
  [ ("disclosure", JString "hidden")
  , ("name", JString name)
  , ("rule", jObj
      [ ("columns", JArray (map JString cols))
      , ("kind", JString "erasableLink")
      , ("lockGroup", JString lg)
      , ("relation", JString rel) ]) ]

guardConstraintJson : String -> String -> String -> String -> List String -> Json
guardConstraintJson name disc lg rel cols = jObj
  [ ("disclosure", JString disc)
  , ("name", JString name)
  , ("rule", jObj
      [ ("blocker", sideJson rel cols)
      , ("kind", JString "eraseGuard")
      , ("lockGroup", JString lg) ]) ]

sealedGroupJson : Json
sealedGroupJson = jObj
  [ ("firstInsert", JString "writeOnce")
  , ("key", JArray [jObj [("name", JString "clerkId"), ("type", refTyJson "ClerkId")]])
  , ("locking", jObj [("kind", JString "keyed")])
  , ("name", JString "SealedClerk")
  , ("retention", jObj [("kind", JString "kept")]) ]

sealedRelJson : Json
sealedRelJson = baseRelJson "SealedMap" ["clerkId"] (groupClockJson "SealedClerk")
  [ baseAttrJson "clerkId" (refTyJson "ClerkId")
  , baseAttrJson "studentId" (refTyJson "StudentId") ]

extraMapRelJson : Json
extraMapRelJson = baseRelJson "ExtraMap" ["clerkId"] (mutableModeJson "ClerkIdentity")
  [ baseAttrJson "clerkId" (refTyJson "ClerkId")
  , baseAttrJson "other" txt64Json ]

globalFreezeRelJson : Json
globalFreezeRelJson = baseRelJson "GlobalFreeze" ["holdId"] ownClockJson
  [ baseAttrJson "holdId" txt64Json ]

frozenHoldRelJson : Json
frozenHoldRelJson = jObj
  [ ("definition", jObj
      [ ("body", jObj
          [ ("arms", JArray
              [ jObj
                  [ ("atoms", JArray
                      [ jObj [("bindings", JArray []), ("source", jObj [("kind", JString "relation"), ("name", JString "ProctoringEvidenceHold")])]
                      , jObj
                          [ ("bindings", JArray [jObj [("attribute", JString "holdId"), ("value", jObj [("atom", JInt 0), ("attribute", JString "holdId"), ("kind", JString "attribute")])]])
                          , ("source", jObj [("kind", JString "relation"), ("name", JString "GlobalFreeze")]) ] ])
                  , ("projection", JArray
                      [ jObj [("head", jObj [("kind", JString "term"), ("value", jObj [("atom", JInt 0), ("attribute", JString "holdId"), ("kind", JString "attribute")])]), ("name", JString "holdId")]
                      , jObj [("head", jObj [("kind", JString "term"), ("value", jObj [("atom", JInt 0), ("attribute", JString "studentId"), ("kind", JString "attribute")])]), ("name", JString "studentId")] ])
                  , ("selection", JArray []) ] ])
          , ("kind", JString "rules") ])
      , ("gates", JArray [])
      , ("heading", JArray
          [ jObj [("name", JString "holdId"), ("type", txt64Json)]
          , jObj [("name", JString "studentId"), ("type", refTyJson "StudentId")] ])
      , ("key", jObj [("kind", JString "inferred")])
      , ("kind", JString "derived") ])
  , ("name", JString "FrozenEvidenceHold") ]

covering
main : IO ()
main = do
  pg <- assumePg19
  Right raw <- readFile "fixtures/erasable-bridge-guard.desc"
    | Left err => do
        putStrLn ("FAIL: cannot read fixtures/erasable-bridge-guard.desc: " ++ show err)
        exitFailure
  case readCanonical (bytesFromUtf8 raw) of
    NotCanonical _ f => do
      putStrLn ("FAIL: fixture not canonical: " ++ jsonFaultText f)
      exitFailure
    Canonical baseJson => do
      let failures =
            checkBridgeAndGuards pg baseJson
            ++ checkRefusedWith pg "UndeclaredExternalRefused"
                 (spliceSchemas [] [undeclaredRelJson] [] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (HeldOutsideGroup r _) => r.name.userNameText == "AuditLog"; _ => False })
            ++ checkRefusedWith pg "ExternalFkIntoBridgeRefused"
                 (spliceSchemas [] [sessionLogRelJson] [sessionLogFkJson] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (InclusionIntoGroup c _) => c.name.userNameText == "sessionLogClerk"; _ => False })
            ++ checkRefusedWith pg "LinkGroupNotErasable"
                 (spliceSchemas [] [] [linkConstraintJson "badLinkKept" "ClerkIdentity" "Student" ["studentId"]] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (LinkGroupNotErasable _ _) => True; _ => False })
            ++ checkRefusedWith pg "LinkWriteOnceGroup"
                 (spliceSchemas [sealedGroupJson] [sealedRelJson] [linkConstraintJson "badLinkWriteOnce" "StudentUnit" "SealedMap" ["studentId"]] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (LinkWriteOnceGroup _ _ _) => True; _ => False })
            ++ checkRefusedWith pg "LinkKeyMismatch"
                 (spliceSchemas [] [extraMapRelJson] [linkConstraintJson "badLinkType" "StudentUnit" "ExtraMap" ["clerkId"]] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (LinkKeyMismatch _ _ _) => True; _ => False })
            ++ checkRefusedWith pg "GuardGroupNotErasable"
                 (spliceSchemas [] [] [guardConstraintJson "badGuardKept" "disclosed" "ClerkIdentity" "ClerkAccount" ["clerkId"]] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (GuardGroupNotErasable _ _) => True; _ => False })
            ++ checkRefusedWith pg "GuardKeyMismatch"
                 (spliceSchemas [] [] [guardConstraintJson "badGuardType" "disclosed" "StudentUnit" "ClerkAccount" ["clerkId"]] baseJson) "GZ0408"
                 (\k => case k of { ErasureRefused (GuardKeyMismatch _ _ _) => True; _ => False })
            ++ checkRefusedWith pg "HiddenExternalGuardExistenceChannel"
                 (spliceSchemas [] [globalFreezeRelJson, frozenHoldRelJson] [guardConstraintJson "frozenHoldHiddenGuard" "hidden" "StudentUnit" "FrozenEvidenceHold" ["studentId"]] baseJson) "GZ0707"
                 (\k => case k of { AccessRefused _ _ (ExistenceChannel _ _) => True; _ => False })
            ++ checkGenerated pg "DisclosedExternalGuard"
                 (spliceSchemas [] [globalFreezeRelJson, frozenHoldRelJson] [guardConstraintJson "frozenHoldDisclosedGuard" "disclosed" "StudentUnit" "FrozenEvidenceHold" ["studentId"]] baseJson)
      traverse_ (\e => putStrLn ("FAIL: " ++ e)) failures
      putStrLn ("pipeline-erasable-bridge-guard: 10 checks (bridge+scopeThrough+guards, HeldOutsideGroup, InclusionIntoGroup, link/guard refusals, hidden vs disclosed guard ErrorChannel), "
                ++ show (length failures) ++ " failures")
      if null failures then pure () else exitFailure
