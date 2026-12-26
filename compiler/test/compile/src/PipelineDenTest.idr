||| Regression tests for Grizzle.Compile.Pipeline over installations with den flows: every lowering refusal on a
||| declaration den's expansion inserted must be mapped back to its author's flow node under both `generate` and
||| `migrateNew`, never surfacing as `ShapeRefusalOutside`.
module PipelineDenTest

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

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

pp : (s : String) -> {auto 0 ok : isProjectPath s = True} -> ProjectPath
pp s {ok} = MkProjectPath s ok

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
    expectRefused tag (AnswerPlans _) = Left (tag ++ ": expected refusal, got plans")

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

migrateNewWithHistory : String -> Json -> Bool -> SemanticDesc -> Bytes
migrateNewWithHistory folder history contract d =
  let auth = if contract
               then JObject [("contract", JBool True), ("drops", JArray []), ("fills", JArray []), ("renames", JArray [])]
               else JObject [("drops", JArray []), ("fills", JArray []), ("renames", JArray [])] in
  envelopeOf (JObject
    [ ("authorization", auth)
    , ("installations", JArray
        [ JObject
            [ ("folder", JString folder)
            , ("history", history)
            , ("input", encodeInputJson (unspanned d (MkEmitMap [])))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off")
            , ("retirePredecessor", JObject [("kind", JString "none")])
            , ("steps", JArray []) ] ])
    , ("kind", JString "migrateNew") ])

-- Case 4: expand-only during an open window (`WindowAdjacent` -> `WindowRetained`) and online `DROP INDEX CONCURRENTLY`
-- on explicit `--contract`.
-- Gen 0 installs `Note` + `addNote` (`w__*`) + `byLabel` (synthesizes `Note__label__id__idx`); we mutate Gen 0's snapshot
-- to simulate an older compiler's `w__*` hash.
-- Gen 1 (`2_expand`, `WindowAdjacent`, no `--contract`) emits ZERO `DROP FUNCTION` and ZERO `DROP INDEX`.
-- Gen 2 (`3_expand_open`, during open window, no `--contract`) produces `WindowRetained` holding [gen0, gen1], accepts
-- [gen0, gen1, gen2], retains gen0's mutated `w__*` and `Note__label__id__idx`, and emits ZERO `DROP FUNCTION` / ZERO
-- `DROP INDEX`.
-- Gen 3 (`4_contract`, with `--contract`) drops gen0's `w__*` via `DROP FUNCTION` and drops `Note__label__id__idx` via
-- `-- grizzle: no-transaction` + `DROP INDEX CONCURRENTLY IF EXISTS`, ordered before the transactional `DROP FUNCTION`.
noteRelation : RelationDesc
noteRelation =
  MkRelation (nm "Note")
    (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
      (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller)
        [MkBaseAttribute (nm "label") sha256 WritingCaller]))

addNoteProg : UpdateProgramDesc
addNoteProg =
  oneStratumProgram (nm "addNote") ModeCall
    [MkParam (nm "rows") (ParamRelation (MkNonEmpty (MkAttribute (nm "id") sha256) [MkAttribute (nm "label") sha256]))]
    (MkNonEmpty (oneBranch ChangeInsert (nm "Note") (TuplesParam (nm "rows")) []) [])
    [] [] []

noteQuery : Name -> Name -> QueryDesc
noteQuery qName col =
  MkQuery qName Many
    [MkParam col (ParamScalar sha256)]
    (RelRules (MkNonEmpty
      (MkRule [MkAtom (SourceRelation (nm "Note")) []]
        [ExprCompare CompareEq (ExprAttribute (safeNat 0) col) (ExprParam col)]
        (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
      []))
    [] [] PremiseNone

noteDescV1 : SemanticDesc
noteDescV1 =
  baseSchema [noteRelation] [MkPolicy (nm "app") (nm "Note") PolicyAll]
    [noteQuery (nm "byLabel") (nm "label")] [addNoteProg] [nm "byLabel"] [nm "addNote"] []

noteDescV2 : SemanticDesc
noteDescV2 =
  baseSchema [noteRelation] [MkPolicy (nm "app") (nm "Note") PolicyAll]
    [noteQuery (nm "byId") (nm "id")] [addNoteProg] [nm "byId"] [nm "addNote"] []

noteDescV3 : SemanticDesc
noteDescV3 =
  baseSchema [noteRelation] [MkPolicy (nm "app") (nm "Note") PolicyAll]
    [noteQuery (nm "byId") (nm "id"), noteQuery (nm "byIdAgain") (nm "id")] [addNoteProg]
    [nm "byId", nm "byIdAgain"] [nm "addNote"] []

findWriteFnName : List Char -> Lookup String
findWriteFnName [] = Missing
findWriteFnName cs@('w' :: '_' :: '_' :: rest) =
  let body = take 52 rest in
  if length body == 52 && all isBase32 body then Found (pack ('w' :: '_' :: '_' :: body))
  else findWriteFnName rest
  where
    isBase32 : Char -> Bool
    isBase32 c = (c >= 'a' && c <= 'z') || (c >= '2' && c <= '7')
findWriteFnName (_ :: rest) = findWriteFnName rest

-- Flip the 256th bit of a 52-char base32 SHA-256 content name (valid last symbols are 'a' and 'q': Name.lastSymbolOk).
flipLastChar : String -> String
flipLastChar s = case reverse (unpack s) of
  [] => s
  (c :: rs) => pack (reverse ((if c == 'a' then 'q' else 'a') :: rs))

replaceAllText : String -> String -> String -> String
replaceAllText old new src = case unpack old of
  [] => src
  pat@(_ :: _) => let cs = unpack src in pack (go (length cs) pat (unpack new) cs)
  where
    go : Nat -> List Char -> List Char -> List Char -> List Char
    go Z _ _ cs = cs
    go (S _) _ _ [] = []
    go (S fuel) pat rep cs@(c :: rest) =
      if isPrefixOf pat cs then rep ++ go fuel pat rep (drop (length pat) cs)
      else c :: go fuel pat rep rest

extractFolder : String -> Answer -> Either String (List (String, String), String, Json)
extractFolder tag (AnswerMigrations (MkNonEmpty (_, Folder files snap _) _)) =
  let fs = mapToList files in
  Right (fs, concat (map snd fs), snap)
extractFolder tag (AnswerMigrations _) = Left (tag ++ ": expected Folder, got Unchanged")
extractFolder tag (AnswerRefused rs) = Left (tag ++ ": unexpected refusals: " ++ show (map refusalKey (neToList rs)))
extractFolder tag (AnswerIce ice) = Left (tag ++ ": unexpected ICE: " ++ renderDoc (iceDoc ice))
extractFolder tag (AnswerUnreadable u) = Left (tag ++ ": unreadable: " ++ u.message)
extractFolder tag (AnswerGenerated _) = Left (tag ++ ": unexpected generated")
extractFolder tag (AnswerPlans _) = Left (tag ++ ": unexpected plans")

contractOfSnap : String -> Json -> Either String String
contractOfSnap tag (JObject ms) = case member "generation" ms of
  Found (JObject gs) => case member "contract" gs of
    Found (JString c) => Right c
    _ => Left (tag ++ ": missing generation.contract")
  _ => Left (tag ++ ": missing generation")
contractOfSnap tag _ = Left (tag ++ ": snapshot not an object")

acceptedContractsOf : String -> Json -> Either String (List String)
acceptedContractsOf tag (JObject ms) = case member "accepted" ms of
  Found (JArray cs) => traverse one cs
  _ => Left (tag ++ ": missing accepted")
  where
    one : Json -> Either String String
    one (JObject ks) = case member "id" ks of
      Found (JString i) => Right i
      _ => Left (tag ++ ": accepted contract missing id")
    one _ = Left (tag ++ ": accepted entry not an object")
acceptedContractsOf tag _ = Left (tag ++ ": snapshot not an object")

windowOfSnap : String -> Json -> Either String Json
windowOfSnap tag (JObject ms) = case member "window" ms of
  Found w => Right w
  Missing => Left (tag ++ ": missing window")
windowOfSnap tag _ = Left (tag ++ ": snapshot not an object")

checkExpandContractAdjacent : (0 pg : Pg19Assumed) -> Either String ()
checkExpandContractAdjacent pg = do
  ans0 <- runReq pg (migrateNewWithHistory "1_init" (JObject [("kind", JString "fresh")]) False noteDescV1)
  (_, sql0, snap0) <- extractFolder "gen0" ans0
  let snap0Text = printJson snap0
  oldName <- case findWriteFnName (unpack snap0Text) of
    Found n => Right n
    Missing => Left "gen0: no content-addressed w__* function in snapshot"
  let mutatedName = flipLastChar oldName
      mutatedText = replaceAllText oldName mutatedName snap0Text
  snap0Mutated <- case readCanonical (bytesFromUtf8 mutatedText) of
    Canonical j => Right j
    NotCanonical p _ => Left ("gen0 mutated snapshot not canonical at " ++ printJsonPath p)
  c0 <- contractOfSnap "gen0" snap0Mutated
  if not (isInfixOf "Note__label__id__idx" sql0)
    then Left ("gen0: expected Note__label__id__idx in sql0, got CREATE INDEX lines: " ++ unlines (filter (isInfixOf "INDEX") (lines sql0)))
    else Right ()
  ans1 <- runReq pg (migrateNewWithHistory "2_expand" (JObject [("kind", JString "installed"), ("snapshot", snap0Mutated)]) False noteDescV2)
  (_, sql1, snap1) <- extractFolder "gen1" ans1
  c1 <- contractOfSnap "gen1" snap1
  let snap1Text = printJson snap1
  if isInfixOf "DROP FUNCTION" sql1
    then Left ("gen1 (expand): must not DROP FUNCTION while adjacent generation serves beside: " ++ sql1)
    else Right ()
  if isInfixOf "DROP INDEX" sql1
    then Left ("gen1 (expand): must not DROP INDEX while adjacent generation serves beside: " ++ sql1)
    else Right ()
  if not (isInfixOf oldName sql1)
    then Left "gen1 (expand): expected new compiler w__* function to be created"
    else Right ()
  if not (isInfixOf mutatedName snap1Text && isInfixOf "Note__label__id__idx" snap1Text)
    then Left "gen1 (expand): snapshot must retain adjacent generation's w__* and Note__label__id__idx"
    else Right ()
  ans2 <- runReq pg (migrateNewWithHistory "3_expand_open" (JObject [("kind", JString "following"), ("previous", snap0Mutated), ("snapshot", snap1)]) False noteDescV3)
  (_, sql2, snap2) <- extractFolder "gen2" ans2
  c2 <- contractOfSnap "gen2" snap2
  w2 <- windowOfSnap "gen2" snap2
  acc2 <- acceptedContractsOf "gen2" snap2
  let snap2Text = printJson snap2
      expectedRetained = JObject [("kind", JString "retained"), ("previous", JArray (map JString (sort [c0, c1])))]
  if isInfixOf "DROP FUNCTION" sql2
    then Left ("gen2 (open window, no --contract): must not DROP FUNCTION: " ++ sql2)
    else Right ()
  if isInfixOf "DROP INDEX" sql2
    then Left ("gen2 (open window, no --contract): must not DROP INDEX: " ++ sql2)
    else Right ()
  if printJson w2 /= printJson expectedRetained
    then Left ("gen2 (open window, no --contract): expected WindowRetained [c0, c1], got " ++ printJson w2)
    else Right ()
  if acc2 /= sort [c0, c1, c2]
    then Left ("gen2 (open window, no --contract): expected accepted [c0, c1, c2], got " ++ show acc2)
    else Right ()
  if not (isInfixOf mutatedName snap2Text && isInfixOf "Note__label__id__idx" snap2Text)
    then Left "gen2 (open window, no --contract): snapshot must still retain gen0's w__* and Note__label__id__idx"
    else Right ()
  ans3 <- runReq pg (migrateNewWithHistory "4_contract" (JObject [("kind", JString "following"), ("previous", snap1), ("snapshot", snap2)]) True noteDescV3)
  (files3, sql3, snap3) <- extractFolder "gen3" ans3
  w3 <- windowOfSnap "gen3" snap3
  acc3 <- acceptedContractsOf "gen3" snap3
  let snap3Text = printJson snap3
      dropIdxNeedle = "-- grizzle: no-transaction\nDROP INDEX CONCURRENTLY IF EXISTS \"Jobs\".\"Note__label__id__idx\";\n"
      dropFnNeedle = "DROP FUNCTION \"__grizzle__Jobs\"." ++ mutatedName
      idxFile = find (\(_, txt) => txt == dropIdxNeedle) files3
      fnFile = find (\(_, txt) => isInfixOf dropFnNeedle txt) files3
  if printJson w3 /= "{\"kind\":\"alone\",\"why\":\"same\"}"
    then Left ("gen3 (--contract): expected alone/same window, got " ++ printJson w3)
    else Right ()
  if acc3 /= [c2]
    then Left ("gen3 (--contract): expected accepted [c2], got " ++ show acc3)
    else Right ()
  if isInfixOf mutatedName snap3Text || isInfixOf "Note__label__id__idx" snap3Text
    then Left "gen3 (--contract): snapshot must no longer retain gen0's w__* or Note__label__id__idx"
    else Right ()
  case (idxFile, fnFile) of
    (Just (idxName, _), Just (fnName, _)) =>
      if idxName < fnName
        then Right ()
        else Left ("gen3 (--contract): expected online DROP INDEX file (" ++ idxName ++ ") before DROP FUNCTION file (" ++ fnName ++ ")")
    (Nothing, _) => Left ("gen3 (--contract): expected online DROP INDEX CONCURRENTLY IF EXISTS file, got:\n" ++ sql3)
    (_, Nothing) => Left ("gen3 (--contract): expected DROP FUNCTION for retired w__* " ++ mutatedName ++ ", got:\n" ++ sql3)

-- Case 5: a write carries the flows its commit can make work for (Den.Wakes), and no other. `Sweeps` has one commanded
-- root, so its request program `SweepsRequestSweep` (what a requester calls) writes the row its admission reads: it
-- wakes `Sweeps`. The programs the flow's own drain calls (its claim, its admission) wake no flow: the drain that calls
-- them reads what they make due. `addNote` writes a relation no work of the flow reads: it wakes none.
denWakesDesc : SemanticDesc
denWakesDesc =
  let root = MkRoot (nm "Sweep") TriggerCommanded RootGiven (MkPayload []) [] emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "Sweeps") (nm "app") [] [] [root] [] [] []
  in oneLayer (MkSchema
       (nm "Jobs") noNames [] [] [] [noteRelation] [] [] [] [] [MkPolicy (nm "app") (nm "Note") PolicyAll] [] [] [addNoteProg]
       [MkPrincipal (nm "app") [] [] [nm "addNote"] [] [] [nm "Sweep"] [] []]
       [MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000]
       [] [] [] [flow] [])

denWakesEmit : EmitMap
denWakesEmit =
  let mo = pp "jobs.schema.ts" in
  MkEmitMap [ MkExport DeclFlow Refl (nm "Sweeps") mo (nm "Sweeps")
            , MkExport DeclUpdateProgram Refl (nm "addNote") mo (nm "addNote")
            , MkExport DeclLoginRole Refl (nm "worker") mo (nm "worker") ]

checkWakes : (0 pg : Pg19Assumed) -> Either String ()
checkWakes pg = do
  ans <- runReq pg (envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned denWakesDesc denWakesEmit))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ]))
  js <- case ans of
    AnswerGenerated out => case lookupMap (pp "jobs.schema.ts") out.modules of
      Found m => Right m.js
      Missing => Left "wakes: generate answered no jobs.schema.ts"
    AnswerIce ice => Left ("wakes: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("wakes: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "wakes: unexpected answer"
  traverse_ (holds js)
    [ ("SweepsRequestSweep", "wakes: [\"Sweeps\"] });")
    , ("SweepsAdmitRoots", "wakes: [] });")
    , ("SweepsClaimAttempt", "wakes: [] });")
    , ("addNote", "wakes: [] });") ]
  where
    holds : String -> (String, String) -> Either String ()
    holds js (program, wakes) = case filter (isPrefixOf ("export const " ++ program ++ " = ")) (lines js) of
      [line] => if isSuffixOf wakes line then Right ()
                else Left ("wakes: " ++ program ++ " does not end `" ++ wakes ++ "`")
      found => Left ("wakes: " ++ show (length found) ++ " exports named " ++ program)

runAll : (0 pg : Pg19Assumed) -> List String
runAll pg = concatMap one
  [ checkRefusedAtFlow pg "denQueryRefusal" "GZ0307" denQueryRefusalDesc
  , checkRefusedAtFlow pg "denUpdateRefusal" "GZ0703" denUpdateRefusalDesc
  , checkClean pg denCleanDesc
  , checkExpandContractAdjacent pg
  , checkWakes pg ]
  where
    one : Either String () -> List String
    one (Right ()) = []
    one (Left msg) = [msg]

main : IO ()
main = do
  pg <- assumePg19
  case runAll pg of
    [] => putStrLn "grizzle-compile-den-test: 5/5 cases passed"
    errs => do
      traverse_ (\e => putStrLn ("FAIL: " ++ e)) errs
      exitWith (ExitFailure 1)
