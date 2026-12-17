||| Regression tests for Grizzle.Compile.Pipeline over installations with den flows: every lowering refusal on a
||| declaration den's expansion inserted must be mapped back to its author's flow node under both `generate` and
||| `migrateNew`, never surfacing as `ShapeRefusalOutside`.
module PipelineDenTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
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

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

sha256 : TypeDesc
sha256 = TypeScalar ScalarSha256

pos10 : PositiveInt
pos10 = MkPositiveInt 10 Refl

pos1000 : PositiveInt
pos1000 = MkPositiveInt 1000 Refl

emptyFinish : FinishDesc
emptyFinish = MkFinish [] (MkPayload []) ErrorNever [] AgainUntilSettled AgainUntilSettled CommitNothing

baseSchema : List RelationDesc -> List PolicyDesc -> List QueryDesc -> List UpdateProgramDesc
          -> List Name -> List Name -> List FlowDesc -> SemanticDesc
baseSchema rels pols qs ups reads updates flows =
  oneLayer (MkSchema
    (nm "Jobs") noNames [] [] [] rels [] [] [] [] pols qs [] ups
    [MkPrincipal (nm "app") [] reads updates [] [] [] [] []]
    [MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000]
    [] [] [] flows [])

-- Case 1: a den task read lowers to a den-inserted query whose body scans Note whole without declaring the scan
-- (GZ0307). The author's schema does not contain that query, so both `generate` and `migrateNew` must map its refusal
-- back to the author's flow node.
denQueryRefusalDesc : SemanticDesc
denQueryRefusalDesc =
  let note = MkRelation (nm "Note")
               (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
                 (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller)
                   [MkBaseAttribute (nm "label") sha256 WritingCaller]))
      findByLabel = MkQuery (nm "findByLabel") Many
                      [MkParam (nm "label") (ParamScalar sha256)]
                      (RelRules (MkNonEmpty
                        (MkRule [MkAtom (SourceRelation (nm "Note")) []]
                          [ExprCompare CompareNe (ExprAttribute (safeNat 0) (nm "label")) (ExprParam (nm "label"))]
                          (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
                        []))
                      [] [] PremiseNone
      stepInput = MkPayload [PayloadFlat (nm "label") (FlowTypeOf sha256)]
      stepRead = MkFlowRead (nm "lookup") (nm "findByLabel") [MkArgument (nm "label") (ExprInput (nm "label"))] []
      stepTask = MkTask (nm "Step") stepInput (MkPayload []) ErrorNever [stepRead] [] [] []
                   AgainUntilSettled AgainUntilSettled DueSpawned CommitNothing
      root = MkRoot (nm "Sweep") TriggerCommanded RootGiven stepInput
               [SpawnOne (nm "Step") [MkArgument (nm "label") (ExprInput (nm "label"))]]
               emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "Sweeps") (nm "app") [stepTask] [] [root] [] [] []
  in baseSchema [note] [MkPolicy (nm "app") (nm "Note") PolicyAll] [findByLabel] [] [] [] [flow]

-- Case 2: a den task committing through an update program lowers to a den-inserted commit program touching Scanned
-- without a policy for the flow's writer (GZ0703/GZ0702). Both `generate` and `migrateNew` must map the den-inserted
-- commit program's refusals back to the author's flow node.
denUpdateRefusalDesc : SemanticDesc
denUpdateRefusalDesc =
  let scanned = MkRelation (nm "Scanned")
                  (DefinitionBase (MkNonEmpty (nm "release") []) (WriteInsertOnly ClockOwnRows)
                    (MkNonEmpty (MkBaseAttribute (nm "release") sha256 WritingCaller) []))
      recordScan = oneStratumProgram (nm "recordScan") ModeCall
                     [MkParam (nm "scanned") (ParamRelation (MkNonEmpty (MkAttribute (nm "release") sha256) []))]
                     (MkNonEmpty (oneBranch ChangeInsert (nm "Scanned") (TuplesParam (nm "scanned")) []) [])
                     [] [] []
      scanInput = MkPayload [PayloadFlat (nm "release") (FlowTypeOf sha256)]
      scanTask = MkTask (nm "Scan") scanInput (MkPayload []) ErrorNever [] [] [] []
                   AgainUntilSettled AgainUntilSettled DueSpawned (CommitThrough (nm "recordScan") [] [])
      root = MkRoot (nm "Sweep") TriggerCommanded RootGiven scanInput
               [SpawnOne (nm "Scan") [MkArgument (nm "release") (ExprInput (nm "release"))]]
               emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "Sweeps") (nm "app") [scanTask] [] [root] [] [] []
  in baseSchema [scanned] [] [] [recordScan] [] [nm "recordScan"] [flow]

-- Case 3: a clean den-flow installation with a login role succeeds through both `generate` and `migrateNew`.
denCleanDesc : SemanticDesc
denCleanDesc =
  let root = MkRoot (nm "Sweep") TriggerCommanded RootGiven (MkPayload []) [] emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "Sweeps") (nm "app") [] [] [root] [] [] []
  in baseSchema [] [] [] [] [] [] [flow]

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

migrateNewBytes : SemanticDesc -> Bytes
migrateNewBytes d =
  envelopeOf (JObject
    [ ("authorization", JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])])
    , ("installations", JArray
        [ JObject
            [ ("folder", JString "0001_init")
            , ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned d (MkEmitMap [])))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off")
            , ("retirePredecessor", JObject [("kind", JString "none")])
            , ("steps", JArray []) ] ])
    , ("kind", JString "migrateNew") ])

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

refusalKey : Located -> (String, String)
refusalKey (MkLocated at r) = (refusalCode r, showAt at)
  where
    showAt : AnswerAt -> String
    showAt (AtNode root n) = root.text ++ "#" ++ show n
    showAt (AtSnapshot root p) = "snapshot:" ++ root.text ++ ":" ++ printJsonPath p
    showAt (AtAuthorization p) = "auth:" ++ printJsonPath p
    showAt (AtSource p) = "source:" ++ printJsonPath p

flowNodeOf : SemanticDesc -> Either String Nat
flowNodeOf d = case nodeIndex d [AtKey "schemas", AtIndex 0, AtKey "flows", AtIndex 0] of
  Found n => Right n
  Missing => Left "missing $.schemas[0].flows[0] in test description"

checkRefusedAtFlow : (0 pg : Pg19Assumed) -> String -> String -> SemanticDesc -> Either String ()
checkRefusedAtFlow pg label expectedCode d = do
  flowNode <- flowNodeOf d
  genAns <- runReq pg (generateBytes d)
  migAns <- runReq pg (migrateNewBytes d)
  genRs <- expectRefused (label ++ " generate") genAns
  migRs <- expectRefused (label ++ " migrateNew") migAns
  let target = "Jobs#" ++ show flowNode
      genKeys = map refusalKey (neToList genRs)
      migKeys = map refusalKey (neToList migRs)
  if any (\(c, a) => c == expectedCode && a == target) migKeys
    then if genKeys == migKeys
      then Right ()
      else Left (label ++ ": generate and migrateNew refusals differ: gen=" ++ show genKeys ++ " mig=" ++ show migKeys)
    else Left (label ++ ": migrateNew missing expected (" ++ expectedCode ++ ", " ++ target ++ "), got " ++ show migKeys)
  where
    expectRefused : String -> Answer -> Either String (NonEmpty Located)
    expectRefused tag (AnswerRefused rs) = Right rs
    expectRefused tag (AnswerIce ice) = Left (tag ++ ": unexpected ICE: " ++ renderDoc (iceDoc ice))
    expectRefused tag (AnswerUnreadable u) = Left (tag ++ ": unreadable: " ++ u.message)
    expectRefused tag (AnswerGenerated _) = Left (tag ++ ": expected refusal, got generated")
    expectRefused tag (AnswerMigrations _) = Left (tag ++ ": expected refusal, got migrations")

checkClean : (0 pg : Pg19Assumed) -> SemanticDesc -> Either String ()
checkClean pg d = do
  genAns <- runReq pg (generateBytes d)
  migAns <- runReq pg (migrateNewBytes d)
  case genAns of
    AnswerGenerated _ => Right ()
    AnswerIce ice => Left ("clean generate: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("clean generate: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "clean generate: unexpected answer"
  case migAns of
    AnswerMigrations _ => Right ()
    AnswerIce ice => Left ("clean migrateNew: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("clean migrateNew: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "clean migrateNew: unexpected answer"

runAll : (0 pg : Pg19Assumed) -> List String
runAll pg = concatMap one
  [ checkRefusedAtFlow pg "denQueryRefusal" "GZ0307" denQueryRefusalDesc
  , checkRefusedAtFlow pg "denUpdateRefusal" "GZ0703" denUpdateRefusalDesc
  , checkClean pg denCleanDesc ]
  where
    one : Either String () -> List String
    one (Right ()) = []
    one (Left msg) = [msg]

main : IO ()
main = do
  pg <- assumePg19
  case runAll pg of
    [] => putStrLn "grizzle-compile-den-test: 3/3 cases passed"
    errs => do
      traverse_ (\e => putStrLn ("FAIL: " ++ e)) errs
      exitWith (ExitFailure 1)
