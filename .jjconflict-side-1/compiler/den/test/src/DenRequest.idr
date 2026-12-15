||| Lane N-KEYS (den for Blueprint): a den flow's request through the one lowering. A fixture's description is expanded
||| by den (Den.Lower.Programs' expandFlows: the flow's module, each commanded root's request program, its writer granted
||| them), then checked exactly as any installation's (Check.Installation, the one check the pipeline runs): the
||| declarations den added, or the refusals, are goldens under golden/<case>/ (lowering joins when N-EMIT's lands);
||| `build/exec/grizzle-den-request` checks them (from compiler/den/test), `… write` rewrites them. A refusal or an ICE
||| anywhere fails the case, printed, each refusal at the author's path (Den's origin map).
module DenRequest

import Grizzle.PgAxiom
import Data.List
import Data.String
import System
import System.File
import System.Directory
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Located
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.Encode
import Grizzle.Check.Installation
import Grizzle.Lower.Program
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Lower.Locks
import Grizzle.Analysis.LockId

import Den.Flow
import Den.Lower.Programs
import Den.Lower.Manifest
import Den.Lower.Due
import Grizzle.Lower.Prepared
import Grizzle.Desc.History

%default total

-- Control: a spawn binding its target's one input field.
boundEnv : Env [MkName "release" Refl] Nat
boundEnv = EnvCons (MkName "release" Refl) 0 EnvNil

-- bug B21 (control boundEnv): Den.Check admitted a spawn that bound none of its target's input fields, and its
-- lowering stopped at an internal error (Spawn's "bound by no spawn"): a spawn's bindings are an environment over
-- its target's input heading, so one that omits a field is not a value.
failing "Mismatch between: [] and"
  unboundEnv : Env [MkName "release" Refl] Nat
  unboundEnv = EnvNil

-- Control: an arm of a by-arm spawn that spawns its edge's target once, binding nothing.
armSpawnsOnce : ArmSpawns []
armSpawnsOnce = MkArmSpawn (MkName "Done" Refl) (MkNonEmpty EnvNil [])

-- bug B21 (control armSpawnsOnce): Den.Check admitted a by-arm spawn whose listed arms spawn nothing (R11's census,
-- b18-den-check #11.3), an edge that spawns nothing at its commit: a listed arm spawns at least once.
failing "Mismatch between: List ?a and NonEmpty"
  armSpawnsNothing : ArmSpawns []
  armSpawnsNothing = MkArmSpawn (MkName "Done" Refl) []

||| A case: its fixture, its golden directory, and the generated module's name.
record Case where
  constructor MkCase
  fixture : String
  golden : String

cases : List Case
cases =
  [ MkCase "fixtures/sweeps.desc" "golden/sweeps/"
  , MkCase "fixtures/given-input.desc" "golden/given-input/"
  , MkCase "fixtures/derived.desc" "golden/derived/"
  , MkCase "fixtures/writer-elsewhere.desc" "golden/writer-elsewhere/"
  , MkCase "fixtures/given-sequence.desc" "golden/given-sequence/"
  , MkCase "fixtures/given-handles.desc" "golden/given-handles/"
  , MkCase "fixtures/reserved-field.desc" "golden/reserved-field/"
  , MkCase "fixtures/given-key-field.desc" "golden/given-key-field/"
  , MkCase "fixtures/request-names-meet.desc" "golden/request-names-meet/"
  , MkCase "fixtures/app-request.desc" "golden/app-request/"
  , MkCase "fixtures/admit-exclusive.desc" "golden/admit-exclusive/"
  , MkCase "fixtures/admit-idle.desc" "golden/admit-idle/"
  , MkCase "fixtures/admit-start.desc" "golden/admit-start/"
  , MkCase "fixtures/start-input.desc" "golden/start-input/"
  , MkCase "fixtures/spawn-unbound.desc" "golden/spawn-unbound/"
  , MkCase "fixtures/task-input-sequence.desc" "golden/task-input-sequence/"
  , MkCase "fixtures/edge-output.desc" "golden/edge-output/"
  , MkCase "fixtures/output-sequence.desc" "golden/output-sequence/"
  , MkCase "fixtures/tagged-by-arm.desc" "golden/tagged-by-arm/"
  , MkCase "fixtures/two-tagged.desc" "golden/two-tagged/"
  , MkCase "fixtures/typed-failure.desc" "golden/typed-failure/"
  , MkCase "fixtures/pool-groups.desc" "golden/pool-groups/"
  , MkCase "fixtures/commit-through.desc" "golden/commit-through/"
  , MkCase "fixtures/commit-through-unknown.desc" "golden/commit-through-unknown/"
  , MkCase "fixtures/commit-clock.desc" "golden/commit-clock/"
  , MkCase "fixtures/commit-clock-unbound.desc" "golden/commit-clock-unbound/"
  , MkCase "fixtures/retry-once.desc" "golden/retry-once/"
  , MkCase "fixtures/task-reads.desc" "golden/task-reads/"
  , MkCase "fixtures/task-reads-unknown.desc" "golden/task-reads-unknown/"
  , MkCase "fixtures/each-draft.desc" "golden/each-draft/"
  , MkCase "fixtures/release-carved.desc" "golden/release-carved/"
  , MkCase "fixtures/pool-carved.desc" "golden/pool-carved/"
  , MkCase "fixtures/tagged-reserved.desc" "golden/tagged-reserved/"
  , MkCase "fixtures/reserved-caseless.desc" "golden/reserved-caseless/"
  , MkCase "fixtures/names-meet-composed.desc" "golden/names-meet-composed/"
  , MkCase "fixtures/request-root.desc" "golden/request-root/"
  , MkCase "fixtures/request-no-root.desc" "golden/request-no-root/"
  , MkCase "fixtures/roots-meet.desc" "golden/roots-meet/"
  , MkCase "fixtures/reads-one-founded.desc" "golden/reads-one-founded/"
  , MkCase "fixtures/reads-one-unfounded.desc" "golden/reads-one-unfounded/"
  , MkCase "fixtures/speech.desc" "golden/speech/"
  , MkCase "fixtures/media-copy.desc" "golden/media-copy/"
  , MkCase "fixtures/request-read.desc" "golden/request-read/"
  , MkCase "fixtures/request-read-no-field.desc" "golden/request-read-no-field/"
  , MkCase "fixtures/request-read-no-root.desc" "golden/request-read-no-root/"
  , MkCase "fixtures/load-release.desc" "golden/load-release/"
  , MkCase "fixtures/request-captured.desc" "golden/request-captured/"
  , MkCase "fixtures/waits-once.desc" "golden/waits-once/"
  , MkCase "fixtures/base-read.desc" "golden/base-read/" ]

-- Control: a claim-cycle read, its name, parameters and body.
keyedControl : KeyedRead
keyedControl = MkKeyedRead (MkName "Expired" Refl) [] (RelRules (MkNonEmpty (MkRule [] [] (MkNonEmpty (MkProjected (MkName "x" Refl) (HeadTerm ExprTransactionTime)) [])) []))

-- bug B34 (control keyedControl): den's Expired read stated a scan of Claim, a whole read of every claim ever made
-- on each claim cycle; a claim-cycle read has no scans to state, so one naming a relation it reads whole is no value.
failing "Record type Den.Lower.Due.KeyedRead has no field scans"
  keyedScanning : KeyedRead
  keyedScanning = { scans := [MkName "Claim" Refl] } keyedControl

-- A refusal's line: its code, where it lands (an author's node: where a refusal at a node den inserted is relocated
-- to, with the inserted node it was raised at), and its message. Every location constructor is spelled.
refusalLine : Expanded -> Refusal -> String
refusalLine e r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = let q = placedPath (renumbered e.origin p) in
      if printJsonPath q == printJsonPath (placedPath p) then printJsonPath q else printJsonPath q ++ " (raised at " ++ printJsonPath (placedPath p) ++ ")"
    at (InDescription p) = let q = originOf e.origin p in
      if printJsonPath q == printJsonPath p then printJsonPath p else printJsonPath q ++ " (raised at " ++ printJsonPath p ++ ")"
    at (InAuthorization p) = "authorization " ++ printJsonPath p
    at (InSnapshot p) = "snapshot " ++ printJsonPath p
    at (InSource p) = "source " ++ printJsonPath p
    at (InDeclaration d) = "declaration " ++ declPathKey d

-- A refusal of den's own expansion, at the author's description (nothing is inserted yet).
plainLine : Refusal -> String
plainLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
    at (InDescription p) = printJsonPath p
    at (InAuthorization p) = "authorization " ++ printJsonPath p
    at (InSnapshot p) = "snapshot " ++ printJsonPath p
    at (InSource p) = "source " ++ printJsonPath p
    at (InDeclaration d) = "declaration " ++ declPathKey d

||| A case's golden files, or the internal error that fails it outright (never a golden). Den's expansion refused:
||| `refusals.txt` alone. Expanded: the expanded description (`expanded.desc.json`, canonical), every node den inserted
||| with the author's node it stands for (`origin.txt`), and the check's verdict, its refusals (`refusals.txt`, each at
||| the author's node, with the inserted node it was raised at) or the declarations it admitted (`checked.txt`), and then
||| the one lowering's verdict on them: its refusals (`lowering.txt`) or the installation's DDL (`installation.sql`).
filesOf : (0 pg : Pg19Assumed) -> CompileInput -> Either String (List (String, String))
filesOf pg i0 = case expandFlows i0.description of
  Refused rs => Right [("refusals.txt", unlines (map plainLine (neToList rs)))]
  Internal m => Left ("ICE in den's expansion: " ++ (renderDoc (iceDoc m)))
  Done e => case (scannedClaimReads e, wholeAggregates e) of
   ((n :: ns), _) => Left ("a claim-cycle read declares a scan (it must walk its relation by key): " ++ concat (intersperse ", " (map (.text) (n :: ns))))
   ([], (n :: ns)) => Left ("a den read aggregates a relation it does not bind by its group (a MAX, MIN or count over a whole relation): " ++ concat (intersperse ", " (map (\(r, a) => r.text ++ " reads " ++ a.text) (n :: ns))))
   ([], []) =>
    let common = [ ("expanded.desc.json", encodeDesc e.description ++ "\n")
                 , ("origin.txt", unlines (map (\(x, y) => printJsonPath x ++ " <- " ++ printJsonPath y) (originEntries e.origin)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                 , ("manifest.txt", unlines (concatMap manifestLines e.den)) ] in
=======
                 , ("manifest.txt", unlines (map renderDoc (concatMap manifestLines e.den))) ] in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 , ("manifest.txt", unlines (map renderDoc (concatMap manifestLines e.den))) ] in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 , ("manifest.txt", unlines (map renderDoc (concatMap manifestLines e.den))) ] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    case (checkInstallation pg) Fresh authorsOnly (unspanned e.description i0.emit) of
      Done c => case lower BootstrapSuperuser AdviceOff c noBundleImports of
        -- admitted and lowered: the installation's DDL, one statement per object in creation order, what a PG19
        -- proof installs
        Done lp => Right (("checked.txt", unlines (declared e.description)) :: ("installation.sql", unlines (installationDdl (loweredObjects lp)))
                          :: ("statements.sql", unlines (prepares (loweredPrograms lp))) :: common)
        Refused rs => Right (("checked.txt", unlines (declared e.description)) :: ("lowering.txt", unlines (map (refusalLine e) (neToList rs))) :: common)
        Internal m => Left ("ICE in the lowering: " ++ (renderDoc (iceDoc m)))
      Refused rs => Right (("refusals.txt", unlines (map (refusalLine e) (neToList rs))) :: common)
      Internal m => Left ("ICE in the check: " ++ (renderDoc (iceDoc m)))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- Every claim-cycle read of a flow that declares a scan (its admission, Unadmitted by kind, among them): each kind's Due and Expired, walks of ReadyFirst,
    -- ReadyAgain and Lease by key. A declared scan there fails the case, so the analysis (GZ0307 on any undeclared whole
    -- read) holds each walk keyed. (Admission joins when Unadmitted is stored: it reads the request relations whole.)
    scannedClaimReads : Expanded -> List Name
    scannedClaimReads e =
      let layers = neToList (layerList e.description)
          qs = concatMap (.queries) layers
          ps = concatMap (.updatePrograms) layers in
      filter (\n => any (\q => q.name == n && not (isNil q.scans)) qs) (concatMap (\m => concatMap (\k => [k.due, k.expired]) m.kinds) e.den)
        ++ filter (\n => any (\p => p.name == n && not (isNil p.scans)) ps) (map (.admit) e.den)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- Every claim-cycle read of a flow that declares a scan: each kind's Due and Expired, walks of ReadyFirst, ReadyAgain
    -- and Lease by key. A declared scan there fails the case, so the analysis (GZ0307 on any undeclared whole read) holds
    -- each walk keyed. Admission, an update program, states no scan by its type (UpdateProgramDesc has none).
    scannedClaimReads : Expanded -> List Name
    scannedClaimReads e =
      let layers = neToList (layerList e.description)
          qs = concatMap (.queries) layers in
      filter (\n => any (\q => q.name == n && not (isNil q.scans)) qs) (concatMap (\m => concatMap (\k => [k.due, k.expired]) m.kinds) e.den)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

    -- The plan contract on aggregates: every read in a den program, query or derived relation of an aggregating
    -- derived relation (one whose rules project a MAX, MIN or count) binds each of its group columns (the columns its
    -- rules project as terms), so the aggregate is over one group, never a whole relation (each claim-cycle read
    -- reaches its tip, seat, slot or pause by key: no MAX or MIN over a history). Each pair is a reader and the
    -- aggregate it reads unbound; GZ0307 refuses the whole read beneath it besides.
    wholeAggregates : Expanded -> List (Name, Name)
    wholeAggregates e =
      let layers = neToList (layerList e.description)
          rels = concatMap (.relations) layers
          groupOf : RelationDesc -> Lookup (List Name)
          groupOf r = case r.definition of
            DefinitionDerived _ _ (RelRules rules) _ =>
              let projs = concatMap (\ru => neToList ru.projection) (neToList rules) in
              if any (\pj => case pj.head of { HeadTerm _ => False; _ => True }) projs
                then Found (nub (map (.name) (filter (\pj => case pj.head of { HeadTerm _ => True; _ => False }) projs)))
                else Missing
            _ => Missing
          aggs = concatMap (\r => case groupOf r of { Found g => [(r.name, g)]; Missing => [] }) rels
          unbound : SourceDesc -> List BindingDesc -> List Name
          unbound (SourceRelation n) bs = case lookup n aggs of
            Just g => if all (\c => any (\(MkBinding a _) => a == c) bs) g then [] else [n]
            Nothing => []
          unbound _ _ = []
          exprReads : ExprDesc -> List Name
          exprReads (ExprAntijoin src bs) = unbound src bs
          exprReads (ExprSemijoin src bs) = unbound src bs
          exprReads _ = []
          ruleReads : RuleDesc -> List Name
          ruleReads ru = concatMap (\a => unbound a.source a.bindings) ru.atoms ++ concatMap exprReads ru.selection
          bodyRules : RelationExprDesc -> List RuleDesc
          bodyRules (RelRules rs) = neToList rs
          bodyRules (RelOrder i _) = bodyRules i
          bodyRules (RelTake i _) = bodyRules i
          bodyRules _ = []
          changeRules : ChangeDesc -> List RuleDesc
          changeRules c = concatMap (\b => case b.tuples of { TuplesExpr x => bodyRules x; _ => [] }) (neToList c.branches)
          programRules : UpdateProgramDesc -> List RuleDesc
          programRules p = concatMap (\st => concatMap changeRules (neToList st.changes)) (neToList p.strata) ++ concatMap (\b => bodyRules b.body) p.reads
          relRules : RelationDesc -> List RuleDesc
          relRules r = case r.definition of { DefinitionDerived _ _ x _ => bodyRules x; _ => [] }
          readers = map (\p => (p.name, programRules p)) (concatMap (.updatePrograms) layers)
                    ++ map (\q => (q.name, bodyRules q.body)) (concatMap (.queries) layers)
                    ++ map (\r => (r.name, relRules r)) rels in
      nub (concatMap (\(n, rs) => map (\a => (n, a)) (concatMap ruleReads rs)) readers)

    -- Each declaration the expanded description holds, by layer, kind and name: what the check admitted.
    declared : SemanticDesc -> List String
    declared d = concatMap (\s => map (\r => s.name.text ++ " relation " ++ r.name.text) s.relations
                                 ++ map (\p => s.name.text ++ " updateProgram " ++ p.name.text) s.updatePrograms
                                 ++ map (\q => s.name.text ++ " query " ++ q.name.text) s.queries) (neToList (layerList d))

||| Read and decode a fixture.
covering
inputOf : String -> IO (Either String CompileInput)
inputOf file = do
  Right text <- readFile file
    | Left e => pure (Left (file ++ ": " ++ show e))
  pure (case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => Left (file ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message)
    Decoded i => Right i)

||| A case: its golden directory holds exactly its files, each equal (`check`), or is made so (`write`, which removes
||| any other file there, so no stale golden survives a verdict that moved). An ICE, an unreadable fixture or a failed
||| write fails the case in both modes.
covering
runCase : (0 pg : Pg19Assumed) -> Bool -> Case -> IO Nat
runCase pg write c = do
  Right i <- inputOf c.fixture
    | Left m => do putStrLn m; pure 1
  case (filesOf pg) i of
    Left m => do putStrLn (c.fixture ++ ": " ++ m); pure 1
    Right fs => do
      Right present <- listDir c.golden
        | Left e => do putStrLn (c.golden ++ ": " ++ show e); pure 1
      let stale = filter (\n => not (any (\f => fst f == n) fs)) present
      if write then writeAll fs stale else checkAll fs stale
  where
    written' : Either FileError () -> Bool
    written' (Right _) = True
    written' (Left _) = False

    writeAll : List (String, String) -> List String -> IO Nat
    writeAll fs stale = do
      removed <- traverse (\n => removeFile (c.golden ++ n)) stale
      written <- traverse (\(n, t) => writeFile (c.golden ++ n) t) fs
      if all written' removed && all written' written
        then do putStrLn ("wrote " ++ c.golden); pure 0
        else do putStrLn ("FAILED TO WRITE " ++ c.golden); pure 1

    checkAll : List (String, String) -> List String -> IO Nat
    checkAll fs stale = do
      traverse_ (\n => putStrLn ("STALE " ++ c.golden ++ n)) stale
      diffs <- traverse (\(f, t) => do
                 r <- readFile (c.golden ++ f)
                 case r of
                   Right g => if g == t then pure 0 else do putStrLn ("DIFFERS " ++ c.golden ++ f); pure 1
                   Left _ => do putStrLn ("MISSING " ++ c.golden ++ f); pure 1) fs
      pure (length stale + foldl (+) 0 diffs)

-- the relations whose policies the check found serving nothing (their programs are left out), when those are
-- all it refused: their policies are dropped and the check runs again
readsUnused : List Refusal -> Lookup (List String)
readsUnused rs = if all isUnused rs then Found (map relOf rs) else Missing
  where
    isUnused : Refusal -> Bool
    isUnused r = case r.kind of { PolicyRefused _ _ _ => True; _ => False }
    relOf : Refusal -> String
    relOf r = case r.kind of { PolicyRefused _ q _ => q.name; _ => "" }
covering
readsAttempt : (0 pg : Pg19Assumed) -> String -> Expanded -> EmitMap -> Nat -> NonEmpty SchemaDesc -> IO ()
readsAttempt pg dir e em fuel ls = case stackLayers ls of
  Left _ => do putStrLn "layers do not stack"; exitWith (ExitFailure 1)
  Right d => case (checkInstallation pg) Fresh (MkDenNodes (map fst (originEntries e.origin))) (unspanned d em) of
    Done c => case lower BootstrapSuperuser AdviceOff c noBundleImports of
      Done lp => do
        _ <- writeFile (dir ++ "/installation.sql") (unlines (installationDdl (loweredObjects lp)))
        _ <- writeFile (dir ++ "/statements.sql") (unlines (prepares (loweredPrograms lp)))
        putStrLn ("reads lowered: " ++ dir)
      Refused rs => retry rs
      Internal m => do putStrLn (renderDoc (iceDoc m)); exitWith (ExitFailure 1)
    Refused rs => retry rs
    Internal m => do putStrLn (renderDoc (iceDoc m)); exitWith (ExitFailure 1)
  where
    retry : NonEmpty Refusal -> IO ()
    retry rs = case (fuel, readsUnused (neToList rs)) of
      (S k, Found qs) => readsAttempt pg dir e em k (neMap (\l => { policies $= filter (\p => not (elem p.relation.text qs)) } l) ls)
      _ => do traverse_ (putStrLn . refusalLine e) (neToList rs); exitWith (ExitFailure 1)

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case drop 1 args of
    [] => runAll pg False
    ["write"] => runAll pg True
    ["check", file] => checkOne pg file
    ["reads", file, dir] => readsOnly pg file dir
    _ => do putStrLn "usage: grizzle-den-request [write | check <file> | reads <file> <dir>]"; exitWith (ExitFailure 2)
  where
    -- `check <file>`: one description's verdict, printed (den's refusals or the check's, or what it admitted), for a
    -- repro sent to another lane; exit 1 unless the description is read and given a verdict.
    checkOne : (0 pg : Pg19Assumed) -> String -> IO ()
    checkOne pg file = do
      Right i <- inputOf file
        | Left m => do putStrLn m; exitWith (ExitFailure 1)
      case (filesOf pg) i of
        Left m => do putStrLn m; exitWith (ExitFailure 1)
        Right fs => traverse_ (\(n, t) => if n == "refusals.txt" || n == "checked.txt" then putStr t else pure ()) fs

    -- `reads <file> <dir>`: the PG19 proof's input for a flow's reads alone: den's expansion with every update program
    -- (and each principal's updates) left out, checked and lowered as any installation; its DDL and prepared statements
    -- written to <dir> (installation.sql, statements.sql), else its refusals printed and exit 1. The programs are proved
    -- by the whole installation's goldens once they lower; this proves the reads they would sit beside.
    readsOnly : (0 pg : Pg19Assumed) -> String -> String -> IO ()
    readsOnly pg file dir = do
      Right i <- inputOf file
        | Left m => do putStrLn m; exitWith (ExitFailure 1)
      case expandFlows i.description of
        Done e => readsAttempt pg dir e i.emit 8 (neMap (\l => { updatePrograms := [], principals $= map ({ updates := [] }) } l) (layerList e.description))
        Refused rs => do traverse_ (putStrLn . plainLine) (neToList rs); exitWith (ExitFailure 1)
        Internal m => do putStrLn (renderDoc (iceDoc m)); exitWith (ExitFailure 1)

    runAll : (0 pg : Pg19Assumed) -> Bool -> IO ()
    runAll pg write = do
      fails <- traverse ((runCase pg) write) cases
      let n = foldl (+) 0 fails
      if n == 0 then putStrLn "grizzle-den-request: every case holds" else do putStrLn ("grizzle-den-request: " ++ show n ++ " failed"); exitWith (ExitFailure 1)
