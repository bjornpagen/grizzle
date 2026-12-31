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
  modPair <- case ans of
    AnswerGenerated out => case lookupMap (pp "jobs.schema.ts") out.modules of
      Found m => Right m
      Missing => Left "wakes: generate answered no jobs.schema.ts"
    AnswerIce ice => Left ("wakes: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("wakes: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "wakes: unexpected answer"
  traverse_ (holdsJs modPair.js)
    [ ("SweepsRequestSweep", "wakes: [\"Sweeps\"] });")
    , ("SweepsAdmitRoots", "wakes: [] });")
    , ("SweepsClaimAttempt", "wakes: [] });")
    , ("addNote", "wakes: [] });") ]
  traverse_ (holdsDts modPair.dts)
    [ ("SweepsRequestSweep", ", readonly [\"Sweeps\"]>;")
    , ("SweepsAdmitRoots", ", readonly []>;")
    , ("SweepsClaimAttempt", ", readonly []>;")
    , ("addNote", ", readonly []>;") ]
  where
    holdsJs : String -> (String, String) -> Either String ()
    holdsJs js (program, wakes) = case filter (isPrefixOf ("export const " ++ program ++ " = ")) (lines js) of
      [line] => if isSuffixOf wakes line then Right ()
                else Left ("wakes: " ++ program ++ " does not end `" ++ wakes ++ "`")
      found => Left ("wakes: " ++ show (length found) ++ " exports named " ++ program)
    holdsDts : String -> (String, String) -> Either String ()
    holdsDts dts (program, wakesTy) = case filter (isPrefixOf ("export declare const " ++ program ++ ": ")) (lines dts) of
      [line] => if isSuffixOf wakesTy line then Right ()
                else Left ("wakes dts: " ++ program ++ " does not end `" ++ wakesTy ++ "`: " ++ line)
      found => Left ("wakes dts: " ++ show (length found) ++ " decls named " ++ program)

-- Case 6: exact read polarity (positive, negative, opaque) and write moves (insert, delete, update, put), plus
-- endpoint query typing (`E.WakingQuery` vs `E.Query`).
-- Task `Work` awaits `GateClear = Gate ▷ Blocker` (so `Gate` is read positively through double negation and `Blocker`
-- negatively) and `VoteCount = count(Vote)` (opaque via aggregation), and uses pause handle `hold` (`Paused` read
-- negatively by Due/Claim).
denPolarityDesc : SemanticDesc
denPolarityDesc =
  let itemsLock = MkLockGroup (nm "Items") (MkNonEmpty (MkAttribute (nm "id") sha256) []) FirstInsertAny LockingKeyed RetentionKept
      gateRel = MkRelation (nm "Gate")
                  (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "Items"))
                    (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller)
                      [MkBaseAttribute (nm "note") sha256 WritingCaller]))
      blockerRel = MkRelation (nm "Blocker")
                     (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "Items"))
                       (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller)
                         [MkBaseAttribute (nm "reason") sha256 WritingCaller]))
      voteRel = MkRelation (nm "Vote")
                  (DefinitionBase (MkNonEmpty (nm "id") [nm "voter"]) (WriteMutable (nm "Items"))
                    (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller)
                      [MkBaseAttribute (nm "voter") sha256 WritingCaller]))
      gateClearRel = MkRelation (nm "GateClear")
                       (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
                         (MkNonEmpty (MkAttribute (nm "id") sha256) [])
                         (RelRules (MkNonEmpty
                           (MkRule [MkAtom (SourceRelation (nm "Gate")) []]
                             [ExprAntijoin (SourceRelation (nm "Blocker")) [MkBinding (nm "id") (ExprAttribute (safeNat 0) (nm "id"))]]
                             (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
                           []))
                         [])
      voteCountRel = MkRelation (nm "VoteCount")
                       (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
                         (MkNonEmpty (MkAttribute (nm "id") sha256) [MkAttribute (nm "n") (TypeScalar ScalarNatural)])
                         (RelRules (MkNonEmpty
                           (MkRule [MkAtom (SourceRelation (nm "Vote")) []]
                             []
                             (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id"))))
                               [MkProjected (nm "n") HeadCountNatural]))
                           []))
                         [])
      intLit : String -> ExprDesc
      intLit s = case checkBool (isIntegerText s) of
        IsTrue p => ExprLiteral (ValueInteger (MkIntegerText s p))
        IsFalse _ => ExprLiteral (ValueBoolean False)
      voteExactOneRel = MkRelation (nm "VoteExactOne")
                          (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
                            (MkNonEmpty (MkAttribute (nm "id") sha256) [])
                            (RelRules (MkNonEmpty
                              (MkRule [ MkAtom (SourceRelation (nm "Gate")) []
                                      , MkAtom (SourceRelation (nm "VoteCount"))
                                          [MkBinding (nm "id") (ExprLiteral (ValueTyped sha256 "\\x0000000000000000000000000000000000000000000000000000000000000001"))] ]
                                [ExprCompare CompareEq (ExprAttribute (safeNat 1) (nm "n")) (intLit "1")]
                                (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
                              []))
                            [])
      prog : Name -> ChangeOp -> Name -> NonEmpty AttributeDesc -> UpdateProgramDesc
      prog pName op rel cols =
        oneStratumProgram pName ModeCall [MkParam (nm "rows") (ParamRelation cols)]
          (MkNonEmpty (oneBranch op rel (TuplesParam (nm "rows")) []) []) [] [] []
      idCol = MkNonEmpty (MkAttribute (nm "id") sha256) []
      gateCols = MkNonEmpty (MkAttribute (nm "id") sha256) [MkAttribute (nm "note") sha256]
      blockerCols = MkNonEmpty (MkAttribute (nm "id") sha256) [MkAttribute (nm "reason") sha256]
      voteCols = MkNonEmpty (MkAttribute (nm "id") sha256) [MkAttribute (nm "voter") sha256]
      progs =
        [ prog (nm "addGate") ChangeInsert (nm "Gate") gateCols
        , prog (nm "delGate") ChangeDelete (nm "Gate") idCol
        , prog (nm "updGate") ChangeUpdate (nm "Gate") gateCols
        , prog (nm "putGate") ChangePut (nm "Gate") gateCols
        , prog (nm "addBlocker") ChangeInsert (nm "Blocker") blockerCols
        , prog (nm "delBlocker") ChangeDelete (nm "Blocker") idCol
        , prog (nm "updBlocker") ChangeUpdate (nm "Blocker") blockerCols
        , prog (nm "putBlocker") ChangePut (nm "Blocker") blockerCols
        , prog (nm "addVote") ChangeInsert (nm "Vote") voteCols
        , prog (nm "delVote") ChangeDelete (nm "Vote") voteCols ]
      workInput = MkPayload [PayloadFlat (nm "id") (FlowTypeOf sha256)]
      workTask = MkTask (nm "Work") workInput (MkPayload []) ErrorNever []
                   [ MkKeyedRow (nm "GateClear") (MkNonEmpty (MkBinding (nm "id") (ExprInput (nm "id"))) [])
                   , MkKeyedRow (nm "VoteExactOne") (MkNonEmpty (MkBinding (nm "id") (ExprInput (nm "id"))) []) ]
                   [] [nm "Hold"] AgainUntilSettled AgainUntilSettled DueSpawned CommitNothing
      root = MkRoot (nm "Begin") TriggerCommanded RootGiven workInput
               [SpawnOne (nm "Work") [MkArgument (nm "id") (ExprInput (nm "id"))]]
               emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "Works") (nm "app") [workTask] [] [root] [] [] [nm "Hold"]
      allPols = \p => map (\r => MkPolicy p r PolicyAll) [nm "Gate", nm "Blocker", nm "Vote"]
      allProgNames = map (.name) progs
      wakingEp = EndpointHttp (nm "wakingEp") (nm "wakingLogin") (nm "waker")
                   (MkNonEmpty (MkRoute CacheNoStore IfMatchNone MethodPost (MkNonEmpty (PathLiteral (nm "gate")) []) (nm "addGate") [] Status200) [])
      quietEp = EndpointHttp (nm "quietEp") (nm "quietLogin") (nm "quieter")
                  (MkNonEmpty (MkRoute CacheNoStore IfMatchNone MethodPost (MkNonEmpty (PathLiteral (nm "ungate")) []) (nm "delGate") [] Status200) [])
  in oneLayer (MkSchema
       (nm "Polar") noNames [] [] [] [gateRel, blockerRel, voteRel, gateClearRel, voteCountRel, voteExactOneRel] [] [itemsLock] [] []
       (allPols (nm "app") ++ [MkPolicy (nm "waker") (nm "Gate") PolicyAll, MkPolicy (nm "quieter") (nm "Gate") PolicyAll])
       [] [] progs
       [ MkPrincipal (nm "app") [] [] allProgNames [] [] [nm "Begin"] [] []
       , MkPrincipal (nm "waker") [] [] [nm "addGate"] [] [] [] [] []
       , MkPrincipal (nm "quieter") [] [] [nm "delGate"] [] [] [] [] [] ]
       [ MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000
       , MkLoginRole (nm "wakingLogin") (MkNonEmpty (nm "waker") []) pos10 pos1000
       , MkLoginRole (nm "quietLogin") (MkNonEmpty (nm "quieter") []) pos10 pos1000 ]
       [] [] [wakingEp, quietEp] [flow] [])

denPolarityEmit : EmitMap
denPolarityEmit =
  let mo = pp "polar.schema.ts"
      up : Name -> Export
      up n = MkExport DeclUpdateProgram Refl n mo n in
  MkEmitMap
    [ MkExport DeclFlow Refl (nm "Works") mo (nm "Works")
    , up (nm "addGate"), up (nm "delGate"), up (nm "updGate"), up (nm "putGate")
    , up (nm "addBlocker"), up (nm "delBlocker"), up (nm "updBlocker"), up (nm "putBlocker")
    , up (nm "addVote"), up (nm "delVote")
    , MkExport DeclLoginRole Refl (nm "worker") mo (nm "worker")
    , MkExport DeclLoginRole Refl (nm "wakingLogin") mo (nm "wakingLogin")
    , MkExport DeclLoginRole Refl (nm "quietLogin") mo (nm "quietLogin") ]

checkWakesPolarity : (0 pg : Pg19Assumed) -> Either String ()
checkWakesPolarity pg = do
  ans <- runReq pg (envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned denPolarityDesc denPolarityEmit))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ]))
  modPair <- case ans of
    AnswerGenerated out => case lookupMap (pp "polar.schema.ts") out.modules of
      Found m => Right m
      Missing => Left "polarity: generate answered no polar.schema.ts"
    AnswerIce ice => Left ("polarity: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("polarity: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "polarity: unexpected answer"
  traverse_ (holdsJs modPair.js)
    [ ("addGate", "wakes: [\"Works\"] });")
    , ("delGate", "wakes: [] });")
    , ("updGate", "wakes: [\"Works\"] });")
    , ("putGate", "wakes: [\"Works\"] });")
    , ("addBlocker", "wakes: [] });")
    , ("delBlocker", "wakes: [\"Works\"] });")
    , ("updBlocker", "wakes: [\"Works\"] });")
    , ("putBlocker", "wakes: [\"Works\"] });")
    , ("addVote", "wakes: [\"Works\"] });")
    , ("delVote", "wakes: [\"Works\"] });")
    , ("WorksPause", "wakes: [] });")
    , ("WorksResume", "wakes: [\"Works\"] });") ]
  traverse_ (holdsDts modPair.dts)
    [ ("addGate", ", readonly [\"Works\"]>;")
    , ("delGate", ", readonly []>;")
    , ("addBlocker", ", readonly []>;")
    , ("delBlocker", ", readonly [\"Works\"]>;")
    , ("addVote", ", readonly [\"Works\"]>;")
    , ("delVote", ", readonly [\"Works\"]>;")
    , ("wakingLoginEndpoints", "E.Endpoints<\"l__Polar__wakingLogin\", E.WakingQuery<\"l__Polar__wakingLogin\">, false>;")
    , ("quietLoginEndpoints", "E.Endpoints<\"l__Polar__quietLogin\", E.Query<\"l__Polar__quietLogin\">, false>;") ]
  where
    holdsJs : String -> (String, String) -> Either String ()
    holdsJs js (program, wakes) = case filter (isPrefixOf ("export const " ++ program ++ " = ")) (lines js) of
      [line] => if isSuffixOf wakes line then Right ()
                else Left ("polarity js: " ++ program ++ " does not end `" ++ wakes ++ "`: " ++ line)
      found => Left ("polarity js: " ++ show (length found) ++ " exports named " ++ program)
    holdsDts : String -> (String, String) -> Either String ()
    holdsDts dts (sym, want) = case filter (isPrefixOf ("export declare const " ++ sym ++ ": ")) (lines dts) of
      [line] => if isSuffixOf want line then Right ()
                else Left ("polarity dts: " ++ sym ++ " does not end `" ++ want ++ "`: " ++ line)
      found => Left ("polarity dts: " ++ show (length found) ++ " decls named " ++ sym)

-- Case 7: cross-flow wakes & no self-ring / housekeeping loops.
-- `FlowA`'s task `StepA` commits through `writeHandOff` inserting into `HandOff` (awaited positively by `FlowB`'s
-- `StepB`), and `FlowB`'s commanded root `StartB` has `PreconditionIdle [FlowA]` (reading `FlowAOpen` negatively,
-- deleted by `FlowA`'s root finish `FlowACommitStartAFinish`).
-- Expected:
-- - `FlowACommitStepA` wakes `["FlowB"]` (not `"FlowA"`) and `FlowA$Manifest` carries `readonly ["FlowB"]` on `StepA`'s `DenEnd`.
-- - `FlowACommitStartAFinish` wakes `["FlowB"]` (not `"FlowA"`) via negative `FlowAOpen` deletion.
-- - `FlowA`'s housekeeping (`FlowAAdmitRoots`, `FlowAFinishGroups`) and self-drain (`FlowAClaimAttempt`,
--   `FlowASpendAttempt`, `FlowARequeueAttempt`, `FlowALapseAttempt`) wake `[]`.
-- - `FlowB`'s housekeeping, self-drain, and `FlowBCommitStepB` wake `[]`.
-- - `writeHandOff` (app program) wakes `["FlowB"]`; `askBoth` (inserts `StartA` request + `HandOff`) wakes `["FlowA", "FlowB"]`.
denCrossFlowDesc : SemanticDesc
denCrossFlowDesc =
  let handOffRel = MkRelation (nm "HandOff")
                     (DefinitionBase (MkNonEmpty (nm "id") []) (WriteInsertOnly ClockOwnRows)
                       (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller) []))
      idCols = MkNonEmpty (MkAttribute (nm "id") sha256) []
      writeHandOff = oneStratumProgram (nm "writeHandOff") ModeCall
                       [MkParam (nm "rows") (ParamRelation idCols)]
                       (MkNonEmpty (oneBranch ChangeInsert (nm "HandOff") (TuplesParam (nm "rows")) []) [])
                       [] [] []
      askBoth = oneStratumProgram (nm "askBoth") ModeCall
                  [ MkParam (nm "reqA") (ParamRelation (MkNonEmpty (MkAttribute (nm "key") (TypeText [] BytesUnbounded)) [MkAttribute (nm "id") sha256]))
                  , MkParam (nm "hand") (ParamRelation idCols) ]
                  (MkNonEmpty
                    (MkChange ChangeInsert (TargetRequest (nm "StartA")) (MkNonEmpty (MkBranchDesc (TuplesParam (nm "reqA")) []) []))
                    [oneBranch ChangeInsert (nm "HandOff") (TuplesParam (nm "hand")) []])
                  [] [] []
      idPayload = MkPayload [PayloadFlat (nm "id") (FlowTypeOf sha256)]
      stepA = MkTask (nm "StepA") idPayload (MkPayload [])
                ErrorNever [] [] [] [] AgainUntilSettled AgainUntilSettled DueSpawned (CommitThrough (nm "writeHandOff") [] [])
      startA = MkRoot (nm "StartA") TriggerCommanded RootGiven idPayload
                 [SpawnOne (nm "StepA") [MkArgument (nm "id") (ExprInput (nm "id"))]]
                 emptyFinish Shared WindowAlways PreconditionNone
      flowA = MkFlow (nm "FlowA") (nm "app") [stepA] [] [startA] [] [] []
      stepB = MkTask (nm "StepB") idPayload (MkPayload []) ErrorNever []
                [MkKeyedRow (nm "HandOff") (MkNonEmpty (MkBinding (nm "id") (ExprInput (nm "id"))) [])]
                [] [] AgainUntilSettled AgainUntilSettled DueSpawned CommitNothing
      startB = MkRoot (nm "StartB") TriggerCommanded RootGiven idPayload
                 [SpawnOne (nm "StepB") [MkArgument (nm "id") (ExprInput (nm "id"))]]
                 emptyFinish Shared WindowAlways (PreconditionIdle (MkNonEmpty (nm "FlowA") []))
      flowB = MkFlow (nm "FlowB") (nm "app") [stepB] [] [startB] [] [] []
  in oneLayer (MkSchema
       (nm "Cross") noNames [] [] [] [handOffRel] [] [] [] [] [MkPolicy (nm "app") (nm "HandOff") PolicyAll]
       [] [] [writeHandOff, askBoth]
       [MkPrincipal (nm "app") [] [] [nm "writeHandOff", nm "askBoth"] [] [] [nm "StartA", nm "StartB"] [] []]
       [MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000]
       [] [] [] [flowA, flowB] [])

denCrossFlowEmit : EmitMap
denCrossFlowEmit =
  let mo = pp "cross.schema.ts" in
  MkEmitMap
    [ MkExport DeclFlow Refl (nm "FlowA") mo (nm "FlowA")
    , MkExport DeclFlow Refl (nm "FlowB") mo (nm "FlowB")
    , MkExport DeclUpdateProgram Refl (nm "writeHandOff") mo (nm "writeHandOff")
    , MkExport DeclUpdateProgram Refl (nm "askBoth") mo (nm "askBoth")
    , MkExport DeclLoginRole Refl (nm "worker") mo (nm "worker") ]

checkWakesCrossFlow : (0 pg : Pg19Assumed) -> Either String ()
checkWakesCrossFlow pg = do
  ans <- runReq pg (envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned denCrossFlowDesc denCrossFlowEmit))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ]))
  modPair <- case ans of
    AnswerGenerated out => case lookupMap (pp "cross.schema.ts") out.modules of
      Found m => Right m
      Missing => Left "cross-flow: generate answered no cross.schema.ts"
    AnswerIce ice => Left ("cross-flow: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("cross-flow: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "cross-flow: unexpected answer"
  traverse_ (holdsJs modPair.js)
    [ ("FlowACommitStepA", "wakes: [\"FlowB\"] });")
    , ("FlowACommitStartAFinish", "wakes: [\"FlowB\"] });")
    , ("FlowAAdmitRoots", "wakes: [] });")
    , ("FlowAFinishGroups", "wakes: [] });")
    , ("FlowAClaimAttempt", "wakes: [] });")
    , ("FlowASpendAttempt", "wakes: [] });")
    , ("FlowARequeueAttempt", "wakes: [] });")
    , ("FlowALapseAttempt", "wakes: [] });")
    , ("FlowBAdmitRoots", "wakes: [] });")
    , ("FlowBFinishGroups", "wakes: [] });")
    , ("FlowBClaimAttempt", "wakes: [] });")
    , ("FlowBCommitStepB", "wakes: [] });")
    , ("writeHandOff", "wakes: [\"FlowB\"] });")
    , ("askBoth", "wakes: [\"FlowA\", \"FlowB\"] });") ]
  if isInfixOf "R.DenEnd<FlowAStepA$Done, \"l__Cross__worker\", \"app\", readonly [\"FlowB\"]>" modPair.dts
    then Right ()
    else Left "cross-flow dts: FlowAStepA$Done DenEnd missing readonly [\"FlowB\"]"
  if isInfixOf "R.DenEnd<FlowAStartAFinish$Done, \"l__Cross__worker\", \"app\", readonly [\"FlowB\"]>" modPair.dts
    then Right ()
    else Left "cross-flow dts: FlowAStartAFinish$Done DenEnd missing readonly [\"FlowB\"]"
  if isInfixOf "R.DenEnd<FlowBStepB$Done, \"l__Cross__worker\", \"app\", readonly []>" modPair.dts
    then Right ()
    else Left "cross-flow dts: FlowBStepB$Done DenEnd missing readonly []"
  where
    holdsJs : String -> (String, String) -> Either String ()
    holdsJs js (program, wakes) = case filter (isPrefixOf ("export const " ++ program ++ " = ")) (lines js) of
      [line] => if isSuffixOf wakes line then Right ()
                else Left ("cross-flow js: " ++ program ++ " does not end `" ++ wakes ++ "`: " ++ line)
      found => Left ("cross-flow js: " ++ show (length found) ++ " exports named " ++ program)

-- Case 8: a compile input whose emit map exports only its login role while its HTTP endpoint serves a query and an
-- update program (the shape imported v1 installations build) generates cleanly without Emit.Http ICE, emitting both
-- served programs alongside the login role and endpoints export in that module.
loginOnlyEndpointDesc : SemanticDesc
loginOnlyEndpointDesc =
  let ep = EndpointHttp (nm "api") (nm "worker") (nm "app")
             (MkNonEmpty
               (MkRoute CacheNoStore IfMatchNone MethodPost (MkNonEmpty (PathLiteral (nm "byId")) []) (nm "byId") [] Status200)
               [MkRoute CacheNoStore IfMatchNone MethodPost (MkNonEmpty (PathLiteral (nm "addNote")) []) (nm "addNote") [] Status200]) in
  oneLayer (MkSchema
    (nm "Jobs") noNames [] [] [] [noteRelation] [] [] [] []
    [MkPolicy (nm "app") (nm "Note") PolicyAll]
    [noteQuery (nm "byId") (nm "id")] [] [addNoteProg]
    [MkPrincipal (nm "app") [] [nm "byId"] [nm "addNote"] [] [] [] [] []]
    [MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000]
    [] [] [ep] [] [])

checkLoginOnlyEndpointEmit : (0 pg : Pg19Assumed) -> Either String ()
checkLoginOnlyEndpointEmit pg =
  let modPath = pp "Jobs.schema.ts"
      emit = MkEmitMap [MkExport DeclLoginRole Refl (nm "worker") modPath (nm "worker")]
      reqBytes = envelopeOf (JObject
        [ ("installations", JArray
            [ JObject
                [ ("history", JObject [("kind", JString "fresh")])
                , ("input", encodeInputJson (unspanned loginOnlyEndpointDesc emit))
                , ("installer", JString "managedAdministrator")
                , ("planAdvice", JString "off") ] ])
        , ("kind", JString "generate") ]) in
  do
    ans <- runReq pg reqBytes
    case ans of
      AnswerGenerated out => case lookupMap modPath out.modules of
        Missing => Left "loginOnlyEndpointEmit: missing Jobs.schema.ts in generated modules"
        Found pair =>
          if isInfixOf "export const worker " pair.js
             && isInfixOf "export const workerEndpoints " pair.js
             && isInfixOf "export const byId " pair.js
             && isInfixOf "export const addNote " pair.js
            then Right ()
            else Left ("loginOnlyEndpointEmit: expected worker, workerEndpoints, byId and addNote in generated JS:\n" ++ pair.js)
      AnswerIce ice => Left ("loginOnlyEndpointEmit: unexpected ICE: " ++ renderDoc (iceDoc ice))
      AnswerRefused rs => Left ("loginOnlyEndpointEmit: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
      _ => Left "loginOnlyEndpointEmit: unexpected answer"

-- Case 9: two installations in one bundle with no current import contract (the state after a consumer unimports a
-- publisher before draining and withdrawing) still admit every bundle installation's schemas in each admin module's
-- ownerForeign fence, because `grizzle migrate` applies all bundle installations in one transaction.
checkBundleOwnerFenceWithoutActiveContract : (0 pg : Pg19Assumed) -> Either String ()
checkBundleOwnerFenceWithoutActiveContract pg =
  let instOf = \rootName : Name =>
        oneLayer (MkSchema
          rootName noNames [] [] [] [] [] [] [] [] [] [] [] []
          [MkPrincipal (nm "app") [] [] [] [] [] [] [] []]
          [MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000]
          [] [] [] [] [])
      itemOf = \rootName : Name =>
        JObject
          [ ("history", JObject [("kind", JString "fresh")])
          , ("input", encodeInputJson (unspanned (instOf rootName) (MkEmitMap [])))
          , ("installer", JString "bootstrapSuperuser")
          , ("planAdvice", JString "off") ]
      reqBytes = envelopeOf (JObject
        [ ("installations", JArray [itemOf (nm "Alpha"), itemOf (nm "Beta")])
        , ("kind", JString "generate") ])
      hasBoth = \txt : String =>
        isInfixOf "E'__grizzle__Alpha'" txt && isInfixOf "E'Alpha'" txt
        && isInfixOf "E'__grizzle__Beta'" txt && isInfixOf "E'Beta'" txt in
  do
    ans <- runReq pg reqBytes
    case ans of
      AnswerGenerated out =>
        let admins = mapToList out.admin in
        if length admins == 2 && all (\(_, txt) => hasBoth txt) admins
          then Right ()
          else Left ("bundleOwnerFence: expected both Alpha and Beta schemas in both admin ownerForeign queries")
      AnswerIce ice => Left ("bundleOwnerFence: unexpected ICE: " ++ renderDoc (iceDoc ice))
      AnswerRefused rs => Left ("bundleOwnerFence: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
      _ => Left "bundleOwnerFence: unexpected answer"

-- Case 10: a flow whose Due reads a STORED derived relation is woken by the application writes that feed it, through
-- every stored relation between them, by each one's polarity. `Open = Gate ▷ Blocker` and `Ready = Open ▷ Veto` are
-- each read ordered by a query (`firstOpen`, `firstReady`), so the storage plan stores both and every reader reads them
-- as their tables; task `Work` awaits its row of `Ready`. A row arrives in `Ready` where a `Gate` is added (through
-- `Open`), a `Blocker` is deleted (through `Open`'s antijoin) or a `Veto` is deleted (`Ready`'s own antijoin): each of
-- those writes wakes `Works`; a deleted `Gate`, an added `Blocker` and an added `Veto` only take rows from it.
denStoredDesc : SemanticDesc
denStoredDesc =
  let itemsLock = MkLockGroup (nm "Items") (MkNonEmpty (MkAttribute (nm "id") sha256) []) FirstInsertAny LockingKeyed RetentionKept
      base : Name -> Name -> RelationDesc
      base rel other = MkRelation rel
                         (DefinitionBase (MkNonEmpty (nm "id") []) (WriteMutable (nm "Items"))
                           (MkNonEmpty (MkBaseAttribute (nm "id") sha256 WritingCaller)
                             [MkBaseAttribute other sha256 WritingCaller]))
      without : Name -> Name -> Name -> RelationDesc
      without rel from test = MkRelation rel
                                (DefinitionDerived (DerivedKeyDeclared (MkNonEmpty (nm "id") []))
                                  (MkNonEmpty (MkAttribute (nm "id") sha256) [])
                                  (RelRules (MkNonEmpty
                                    (MkRule [MkAtom (SourceRelation from) []]
                                      [ExprAntijoin (SourceRelation test) [MkBinding (nm "id") (ExprAttribute (safeNat 0) (nm "id"))]]
                                      (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
                                    []))
                                  [])
      first : Name -> Name -> QueryDesc
      first qName rel =
        MkQuery qName Many []
          (RelTake
            (RelOrder
              (RelRules (MkNonEmpty
                (MkRule [MkAtom (SourceRelation rel) []] []
                  (MkNonEmpty (MkProjected (nm "id") (HeadTerm (ExprAttribute (safeNat 0) (nm "id")))) []))
                []))
              (MkNonEmpty (MkOrdering (nm "id") Ascending) []))
            (CountLiteral (MkSafeInt 1 Refl)))
          [] [] PremiseNone
      prog : Name -> ChangeOp -> Name -> NonEmpty AttributeDesc -> UpdateProgramDesc
      prog pName op rel cols =
        oneStratumProgram pName ModeCall [MkParam (nm "rows") (ParamRelation cols)]
          (MkNonEmpty (oneBranch op rel (TuplesParam (nm "rows")) []) []) [] [] []
      idCol = MkNonEmpty (MkAttribute (nm "id") sha256) []
      cols : Name -> NonEmpty AttributeDesc
      cols other = MkNonEmpty (MkAttribute (nm "id") sha256) [MkAttribute other sha256]
      progs =
        [ prog (nm "addGate") ChangeInsert (nm "Gate") (cols (nm "note"))
        , prog (nm "delGate") ChangeDelete (nm "Gate") idCol
        , prog (nm "addBlocker") ChangeInsert (nm "Blocker") (cols (nm "reason"))
        , prog (nm "delBlocker") ChangeDelete (nm "Blocker") idCol
        , prog (nm "addVeto") ChangeInsert (nm "Veto") (cols (nm "reason"))
        , prog (nm "delVeto") ChangeDelete (nm "Veto") idCol ]
      workInput = MkPayload [PayloadFlat (nm "id") (FlowTypeOf sha256)]
      workTask = MkTask (nm "Work") workInput (MkPayload []) ErrorNever []
                   [MkKeyedRow (nm "Ready") (MkNonEmpty (MkBinding (nm "id") (ExprInput (nm "id"))) [])]
                   [] [] AgainUntilSettled AgainUntilSettled DueSpawned CommitNothing
      root = MkRoot (nm "Begin") TriggerCommanded RootGiven workInput
               [SpawnOne (nm "Work") [MkArgument (nm "id") (ExprInput (nm "id"))]]
               emptyFinish Shared WindowAlways PreconditionNone
      flow = MkFlow (nm "Works") (nm "app") [workTask] [] [root] [] [] []
  in oneLayer (MkSchema
       (nm "Stored") noNames [] [] []
       [ base (nm "Gate") (nm "note"), base (nm "Blocker") (nm "reason"), base (nm "Veto") (nm "reason")
       , without (nm "Open") (nm "Gate") (nm "Blocker"), without (nm "Ready") (nm "Open") (nm "Veto") ]
       [] [itemsLock] [] []
       (map (\r => MkPolicy (nm "app") r PolicyAll) [nm "Gate", nm "Blocker", nm "Veto"])
       [first (nm "firstOpen") (nm "Open"), first (nm "firstReady") (nm "Ready")] [] progs
       [MkPrincipal (nm "app") [] [nm "firstOpen", nm "firstReady"] (map (.name) progs) [] [] [nm "Begin"] [] []]
       [MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000]
       [] [] [] [flow] [])

denStoredEmit : EmitMap
denStoredEmit =
  let mo = pp "stored.schema.ts"
      up : Name -> Export
      up n = MkExport DeclUpdateProgram Refl n mo n in
  MkEmitMap
    [ MkExport DeclFlow Refl (nm "Works") mo (nm "Works")
    , up (nm "addGate"), up (nm "delGate"), up (nm "addBlocker"), up (nm "delBlocker"), up (nm "addVeto"), up (nm "delVeto")
    , MkExport DeclQuery Refl (nm "firstOpen") mo (nm "firstOpen")
    , MkExport DeclQuery Refl (nm "firstReady") mo (nm "firstReady")
    , MkExport DeclLoginRole Refl (nm "worker") mo (nm "worker") ]

checkWakesThroughStored : (0 pg : Pg19Assumed) -> Either String ()
checkWakesThroughStored pg = do
  ans <- runReq pg (envelopeOf (JObject
    [ ("installations", JArray
        [ JObject
            [ ("history", JObject [("kind", JString "fresh")])
            , ("input", encodeInputJson (unspanned denStoredDesc denStoredEmit))
            , ("installer", JString "managedAdministrator")
            , ("planAdvice", JString "off") ] ])
    , ("kind", JString "generate") ]))
  modPair <- case ans of
    AnswerGenerated out => case lookupMap (pp "stored.schema.ts") out.modules of
      Found m => Right m
      Missing => Left "stored: generate answered no stored.schema.ts"
    AnswerIce ice => Left ("stored: unexpected ICE: " ++ renderDoc (iceDoc ice))
    AnswerRefused rs => Left ("stored: unexpected refusals: " ++ show (map refusalKey (neToList rs)))
    _ => Left "stored: unexpected answer"
  traverse_ (readsTable modPair.js) [("firstOpen", "Open"), ("firstReady", "Ready")]
  traverse_ (holdsJs modPair.js)
    [ ("addGate", "wakes: [\"Works\"] });")
    , ("delGate", "wakes: [] });")
    , ("addBlocker", "wakes: [] });")
    , ("delBlocker", "wakes: [\"Works\"] });")
    , ("addVeto", "wakes: [] });")
    , ("delVeto", "wakes: [\"Works\"] });") ]
  where
    -- the relation is stored: its ordered reader reads its table, never its definition's sources
    readsTable : String -> (String, String) -> Either String ()
    readsTable js (query, rel) = case filter (isPrefixOf ("export const " ++ query ++ " = ")) (lines js) of
      [line] => if isInfixOf ("FROM \\\"Stored\\\".\\\"" ++ rel ++ "\\\" AS") line then Right ()
                else Left ("stored: " ++ rel ++ " is not stored, so the case proves nothing: " ++ line)
      found => Left ("stored js: " ++ show (length found) ++ " exports named " ++ query)
    holdsJs : String -> (String, String) -> Either String ()
    holdsJs js (program, wakes) = case filter (isPrefixOf ("export const " ++ program ++ " = ")) (lines js) of
      [line] => if isSuffixOf wakes line then Right ()
                else Left ("stored js: " ++ program ++ " does not end `" ++ wakes ++ "`: " ++ line)
      found => Left ("stored js: " ++ show (length found) ++ " exports named " ++ program)

-- Case 11: one unexported query served by exported login roles of two schema modules has no module both generated
-- modules can import it from without an import the author's source does not have (placed in the first login role's
-- module, the other module would import it from there and the two could import each other), so it is refused, naming
-- the query and the repair.
splitServedDesc : SemanticDesc
splitServedDesc =
  let epOf = \name, login : Name =>
        EndpointHttp name login (nm "app")
          (MkNonEmpty (MkRoute CacheNoStore IfMatchNone MethodPost (MkNonEmpty (PathLiteral (nm "byId")) []) (nm "byId") [] Status200) []) in
  oneLayer (MkSchema
    (nm "Jobs") noNames [] [] [] [noteRelation] [] [] [] []
    [MkPolicy (nm "app") (nm "Note") PolicyAll]
    [noteQuery (nm "byId") (nm "id")] [] []
    [MkPrincipal (nm "app") [] [nm "byId"] [] [] [] [] [] []]
    [ MkLoginRole (nm "worker") (MkNonEmpty (nm "app") []) pos10 pos1000
    , MkLoginRole (nm "clerk") (MkNonEmpty (nm "app") []) pos10 pos1000 ]
    [] [] [epOf (nm "api") (nm "worker"), epOf (nm "desk") (nm "clerk")] [] [])

checkSplitServedRefused : (0 pg : Pg19Assumed) -> Either String ()
checkSplitServedRefused pg =
  let emit = MkEmitMap
        [ MkExport DeclLoginRole Refl (nm "worker") (pp "Workers.schema.ts") (nm "worker")
        , MkExport DeclLoginRole Refl (nm "clerk") (pp "Clerks.schema.ts") (nm "clerk") ]
      reqBytes = envelopeOf (JObject
        [ ("installations", JArray
            [ JObject
                [ ("history", JObject [("kind", JString "fresh")])
                , ("input", encodeInputJson (unspanned splitServedDesc emit))
                , ("installer", JString "managedAdministrator")
                , ("planAdvice", JString "off") ] ])
        , ("kind", JString "generate") ]) in
  do
    ans <- runReq pg reqBytes
    case ans of
      AnswerRefused (MkNonEmpty (MkLocated _ r) []) =>
        let text = renderDoc (refusalDoc r.kind) in
        if refusalCode r == "GZ0090" && isInfixOf "byId" text && isInfixOf "more than one schema module" text
          then Right ()
          else Left ("splitServed: expected GZ0090 naming byId and its modules, got " ++ refusalCode r ++ ": " ++ text)
      AnswerRefused rs => Left ("splitServed: expected one refusal, got: " ++ show (map refusalKey (neToList rs)))
      AnswerGenerated _ => Left "splitServed: generated an unexported query served by login roles of two schema modules"
      AnswerIce ice => Left ("splitServed: unexpected ICE: " ++ renderDoc (iceDoc ice))
      _ => Left "splitServed: unexpected answer"

-- Case 12: stored-relation maintenance `DeleteRemoved` pairs reached key attributes by attribute name
-- (`Logical.Definitions.restrictToByName` via `pairByName`), never by zipping PK declaration order against sorted
-- heading order: on `WorksReadyAgain` (PK `(root, task, attempt)`, heading `(attempt, root, task)`), the inner
-- `NOT EXISTS` inside the `MATERIALIZED` source CTE binds `next = attempt`, `root = root`, and `task = task`
-- (never `root = attempt`).
checkReadyAgainDeleteKeyPairing : (0 pg : Pg19Assumed) -> Either String ()
checkReadyAgainDeleteKeyPairing pg = do
  ans <- runReq pg (migrateNewBytes denPolarityDesc)
  (_, sql, _) <- extractFolder "readyAgainDeleteKeyPairing" ans
  case stmtContaining "DELETE FROM \"Polar\".\"WorksReadyAgain\" AS " sql of
    Nothing => Left "readyAgainDeleteKeyPairing: missing DELETE FROM \"Polar\".\"WorksReadyAgain\""
    Just stmt =>
      if isInfixOf ".\"root\" = g__3.\"attempt\"" stmt || isInfixOf ".\"root\" = g__0.\"attempt\"" stmt
        then Left ("readyAgainDeleteKeyPairing: swapped key pairing found in: " ++ stmt)
        else if isInfixOf " AS MATERIALIZED (" stmt
                && isInfixOf "ORDER BY \"root\", \"task\", \"attempt\") DELETE FROM \"Polar\".\"WorksReadyAgain\" AS " stmt
                && isInfixOf ".\"next\" = g__" stmt && isInfixOf ".\"attempt\"" stmt
                && (isInfixOf ".\"root\" = g__3.\"root\"" stmt || isInfixOf ".\"root\" = g__0.\"root\"" stmt)
                && (isInfixOf ".\"task\" = g__3.\"task\"" stmt || isInfixOf ".\"task\" = g__0.\"task\"" stmt)
                && (isInfixOf ".\"next\" = g__3.\"attempt\"" stmt || isInfixOf ".\"next\" = g__0.\"attempt\"" stmt)
          then Right ()
          else Left ("readyAgainDeleteKeyPairing: expected MATERIALIZED key-ordered CTE with name-matched root/task/attempt in: " ++ stmt)
  where
    stmtContaining : String -> String -> Maybe String
    stmtContaining needle hay = go [] (unpack hay)
      where
        go : List Char -> List Char -> Maybe String
        go acc [] =
          let s = pack (reverse acc) in
          if isInfixOf needle s then Just s else Nothing
        go acc (';' :: rest) =
          let s = pack (reverse acc) in
          if isInfixOf needle s then Just s else go [] rest
        go acc (c :: rest) = go (c :: acc) rest

runAll : (0 pg : Pg19Assumed) -> List String
runAll pg = concatMap one
  [ checkRefusedAtFlow pg "denQueryRefusal" "GZ0307" denQueryRefusalDesc
  , checkRefusedAtFlow pg "denUpdateRefusal" "GZ0703" denUpdateRefusalDesc
  , checkClean pg denCleanDesc
  , checkExpandContractAdjacent pg
  , checkWakes pg
  , checkWakesPolarity pg
  , checkWakesCrossFlow pg
  , checkLoginOnlyEndpointEmit pg
  , checkBundleOwnerFenceWithoutActiveContract pg
  , checkWakesThroughStored pg
  , checkSplitServedRefused pg
  , checkReadyAgainDeleteKeyPairing pg ]
  where
    one : Either String () -> List String
    one (Right ()) = []
    one (Left msg) = [msg]

main : IO ()
main = do
  pg <- assumePg19
  case runAll pg of
    [] => putStrLn "grizzle-compile-den-test: 12/12 cases passed"
    errs => do
      traverse_ (\e => putStrLn ("FAIL: " ++ e)) errs
      exitWith (ExitFailure 1)
