||| Lane N-EMIT: real QTI programs, carved from QTI's own description (fixtures/, by carve.ts, nothing hand-written),
||| through the whole lowering: the checkers, the logical IR, Lower.Program, the emitters and the DDL. Each case's
||| generated module and DDL are goldens under golden/<case>/. The module is its one TypeScript form, `<name>.schema.g.ts`:
||| its `.g.js` and `.g.d.ts` are that form's types stripped and its declarations, which scripts/boundary.ts holds
||| token for token, and as TypeScript under the root tsconfig's golden root it is typechecked and linted like any
||| module. `build/exec/grizzle-lower-qti` checks them (from compiler/lower/test), `… write` rewrites them. A refusal or
||| an ICE anywhere fails the case, printed.
module QtiLower

import Grizzle.Lower.Locks
import Grizzle.Ddl.Function
import Grizzle.PgAxiom
import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Located
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Logical.Build
import Grizzle.Emit.TsAst
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Dts
import Grizzle.Lower.Program
import Grizzle.Lower.Prepared
import Grizzle.Lower.Endpoints
import Grizzle.Emit.Http
import Grizzle.Emit.Mcp
import Grizzle.Emit.OpenApi
import Grizzle.Check.Published
import Grizzle.Lower.Login
import Grizzle.Ddl.Object
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Catalogue
import Grizzle.Access.Views
import Grizzle.Ddl.EnumCodes
import Grizzle.Program
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Name
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue
import Grizzle.Desc.History

%default total

||| A case: its fixture, its golden directory, and the generated module's name.
record Case where
  constructor MkCase
  fixture : String
  golden : String
  moduleName : String

cases : List Case
cases =
  [ MkCase "fixtures/pantry-packageOf.desc" "golden/pantry-packageof/" "pantry"
  , MkCase "fixtures/qti-modulePathsOf.desc" "golden/qti-modulepaths/" "timeback"
  , MkCase "fixtures/shop.desc" "golden/shop/" "shop"
  , MkCase "fixtures/lock-pair.desc" "golden/lock-pair/" "shelves"
  , MkCase "fixtures/erase.desc" "golden/erase/" "learning"
  , MkCase "fixtures/founded.desc" "golden/founded/" "shelves"
  , MkCase "fixtures/qti-media.desc" "golden/qti-media/" "timeback"
  , MkCase "fixtures/qti-media-whole.desc" "golden/qti-media-whole/" "timeback"
  , MkCase "fixtures/qti-media-given.desc" "golden/qti-media-given/" "timeback"
  , MkCase "fixtures/guard.desc" "golden/guard/" "guard"
  , MkCase "fixtures/put.desc" "golden/put/" "guard"
  , MkCase "fixtures/helper.desc" "golden/helper/" "timeback"
  , MkCase "fixtures/keyed.desc" "golden/keyed/" "shop"
  , MkCase "fixtures/bags.desc" "golden/bags/" "bags"
  , MkCase "fixtures/documents.desc" "golden/documents/" "documents"
  , MkCase "fixtures/den-due.desc" "golden/den-due/" "jobs"
  , MkCase "fixtures/parent-derived.desc" "golden/parent-derived/" "shop"
  , MkCase "fixtures/derived-probes.desc" "golden/derived-probes/" "shop"
  , MkCase "fixtures/derived-keys.desc" "golden/derived-keys/" "sittings"
  , MkCase "fixtures/derived-shaped.desc" "golden/derived-shaped/" "shop"
  , MkCase "fixtures/founded-law.desc" "golden/founded-law/" "shop"
  , MkCase "fixtures/pull-tally.desc" "golden/pull-tally/" "checks"
  , MkCase "fixtures/derived-union.desc" "golden/derived-union/" "shop"
  , MkCase "fixtures/child-derived.desc" "golden/child-derived/" "shop"
  , MkCase "fixtures/owner-page.desc" "golden/owner-page/" "owned"
  , MkCase "fixtures/constant-parent.desc" "golden/constant-parent/" "shop"
  , MkCase "fixtures/gated.desc" "golden/gated/" "web"
  , MkCase "fixtures/sums.desc" "golden/sums/" "sums"
  , MkCase "fixtures/ruled-correlated.desc" "golden/ruled-correlated/" "shop"
  , MkCase "fixtures/scan.desc" "golden/scan/" "shop"
  , MkCase "fixtures/door.desc" "golden/door/" "shop"
  , MkCase "fixtures/owner-whole.desc" "golden/owner-whole/" "owned"
  , MkCase "fixtures/partial-key.desc" "golden/partial-key/" "shop"
  , MkCase "fixtures/values.desc" "golden/values/" "shop"
  , MkCase "fixtures/claims-arms.desc" "golden/claims-arms/" "web"
  , MkCase "fixtures/strata.desc" "golden/strata/" "strata"
  , MkCase "fixtures/load.desc" "golden/load/" "load"
  , MkCase "fixtures/self-joined-test.desc" "golden/self-joined-test/" "web"
  , MkCase "fixtures/nested-antijoin-grouped.desc" "golden/nested-antijoin-grouped/" "checks"
  , MkCase "fixtures/current-counts.desc" "golden/current-counts/" "checks"
  , MkCase "fixtures/load-sets.desc" "golden/load-sets/" "sets"
  , MkCase "fixtures/derived-query.desc" "golden/derived-query/" "shop"
  , MkCase "fixtures/owned-setwise.desc" "golden/owned-setwise/" "owned"
  , MkCase "fixtures/gapless.desc" "golden/gapless/" "docs"
  , MkCase "fixtures/bool-conjuncts.desc" "golden/bool-conjuncts/" "shop"
  , MkCase "fixtures/inferred-heads.desc" "golden/inferred-heads/" "shop"
  , MkCase "fixtures/counts.desc" "golden/counts/" "pulls"
  , MkCase "fixtures/mutable-cycle.desc" "golden/mutable-cycle/" "shop"
  , MkCase "fixtures/stored-derived.desc" "golden/stored-derived/" "shop"
  , MkCase "fixtures/stored-fill.desc" "golden/stored-fill/" "shop"
  , MkCase "fixtures/greatest.desc" "golden/greatest/" "shop"
  , MkCase "fixtures/derived-write.desc" "golden/derived-write/" "shop"
  , MkCase "fixtures/marks.desc" "golden/marks/" "owned"
  , MkCase "fixtures/lets.desc" "golden/lets/" "lets"
  , MkCase "fixtures/bulk.desc" "golden/bulk/" "bulk"
  , MkCase "fixtures/added.desc" "golden/added/" "shop"
  , MkCase "fixtures/added-strata.desc" "golden/added-strata/" "shop"
  , MkCase "fixtures/branches.desc" "golden/branches/" "branches"
  , MkCase "fixtures/union-literal-first.desc" "golden/union-literal-first/" "shop" ]

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
    at (InDescription p) = printJsonPath p
    at _ = "?"

failure : Outcome a -> List String
failure (Done _) = []
failure (Refused rs) = map refusalLine (neToList rs)
failure (Internal m) = ["ICE " ++ (renderDoc (iceDoc m))]

||| Each path's node in the description a fixture's text carries (Desc.Encode.sourceNodes, as the compile request's
||| reader binds it), so a law the module states is spanned where its fixture spans it.
locatorOf : String -> List JsonPath -> List (Lookup Nat)
locatorOf text = case readCanonical (bytesFromUtf8 (trim text)) of
  Canonical (JObject ms) => case findFirst (\(k, _) => k == descriptionMember) ms of
    Found (_, d) => sourceNodes d
    Missing => map (const Missing)
  _ => map (const Missing)

||| The 1-based column of each object's `{` in a fixture's one-line text, in the order its objects begin (the outer
||| compile input's first, then its description's in preorder, each string's characters skipped).
braces : String -> List Integer
braces text = drop 1 (go 1 False False (unpack text))
  where
    go : Integer -> Bool -> Bool -> List Char -> List Integer
    go _ _ _ [] = []
    go i True True (_ :: cs) = go (i + 1) True False cs
    go i True False ('\\' :: cs) = go (i + 1) True True cs
    go i True False ('"' :: cs) = go (i + 1) False False cs
    go i True False (_ :: cs) = go (i + 1) True False cs
    go i False _ ('"' :: cs) = go (i + 1) True False cs
    go i False _ ('{' :: cs) = i :: go (i + 1) False False cs
    go i False _ (_ :: cs) = go (i + 1) False False cs

||| Where a fixture's laws stand: at the spans its table states, or, for a fixture written by hand (its table empty), at
||| each declaration's `{` on its own one line, the fixture its own source.
spansOf : String -> String -> CompileInput -> JsonPath -> Outcome LawSpan
spansOf fixture text i = case i.spans.spans of
    (_ :: _) => spanAt i.spans.files i.spans.spans (locatorOf text)
    [] => \p => case (pathOf ("compiler/lower/test/" ++ fixture), locatorOf text [p]) of
      (Found f, [Found n]) => case drop n (braces text) of
        (col :: _) => Done (MkLawSpan f 1 col)
        [] => spanAt {n = 0} [] [] (locatorOf text) p
      _ => spanAt {n = 0} [] [] (locatorOf text) p
  where
    pathOf : String -> Lookup ProjectPath
    pathOf s with (isProjectPath s) proof ok
      _ | True = Found (MkProjectPath s ok)
      _ | False = Missing

||| Every golden file of a case, or why it has none.
filesOf : (0 pg : Pg19Assumed) -> Case -> (spanOf : JsonPath -> Outcome LawSpan) -> CompileInput -> Either (List String) (List (String, String))
filesOf pg c spanOf i = case (checkInstallation pg) Fresh authorsOnly i of
  Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
    Done lp =>
      let eps = loweredEndpoints lp
          moduleO = andThen (moduleTypes (loweredPrograms lp) (loweredLogins lp)) (\types =>
                    andThen (moduleValues (servedBy (loweredLogins lp)) (loweredPrograms lp) (loweredLogins lp)) (\values =>
                    andThen (lawsDecls spanOf (loweredPrograms lp) (loweredLogins lp)) (\laws =>
                    andThen (mapOutcome concat (gatherAll (\e => endpointsOf e.spec e.http e.mcp) eps)) (\endpoints =>
                      mergeDecls [types, laws, values, endpoints]))))
          docsO = mapOutcome concat (gatherAll documents eps) in
      case both moduleO docsO of
        Done (decls, docs) =>
          let m = MkTsModule decls in
          Right ([ (c.moduleName ++ ".schema.g.ts", printTs Ts m)
                 , (c.moduleName ++ ".ddl.sql", unlines (installationDdl (loweredObjects lp)))
                 , (c.moduleName ++ ".statements.sql", unlines (prepares (loweredPrograms lp)))
                 , (c.moduleName ++ ".programs.json", printJson (programsJson (loweredPrograms lp)) ++ "\n") ] ++ docs)
        Refused rs => Left (failure (the (Outcome ()) (Refused rs)))
        Internal m => Left (failure (the (Outcome ()) (Internal m)))
    other => Left (failure other)
  other => Left (failure other)
  where
    -- A login's documents as golden files: its OpenAPI document and its MCP catalogue, each where it has one.
    documents : LoginEndpoints -> Outcome (List (String, String))
    documents e =
      let login = loginExport e.spec in
      mapOutcome (\api => map (\d => (login ++ ".openapi.json", printJson d ++ "\n")) api
                          ++ map (\d => (login ++ ".mcp.json", printJson d ++ "\n")) (mcpCatalogue e.spec e.mcp))
        (openApiDocument e.spec e.spec.login.contractId e.http)

covering
runCase : (0 pg : Pg19Assumed) -> Bool -> Case -> IO Nat
runCase pg write c = do
  Right text <- readFile c.fixture
    | Left e => do putStrLn (c.fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (c.fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) c (spansOf c.fixture text i) i of
      Left lines => do putStrLn (c.fixture ++ ": refused"); traverse_ putStrLn lines; pure 1
      Right fs => if write then do traverse_ (\(n, t) => writeFile (c.golden ++ n) t) fs; putStrLn ("wrote " ++ c.golden); pure 0
                  else check fs 0
  where
    check : List (String, String) -> Nat -> IO Nat
    check [] n = pure n
    check ((f, t) :: rest) n = do
      r <- readFile (c.golden ++ f)
      case r of
        Right g => if g == t then check rest n else do putStrLn ("DIFFERS " ++ c.golden ++ f); check rest (S n)
        Left e => do putStrLn ("MISSING " ++ c.golden ++ f); check rest (S n)

||| `survey <file>...`: each carved program's verdict on one line, `<file>\tlowered` or `<file>\t<each refusal>`
||| (tab-separated), for counting what the lowering still refuses across a consumer's programs.
covering
survey : (0 pg : Pg19Assumed) -> String -> IO ()
survey pg f = do
  Right text <- readFile f
    | Left e => putStrLn (f ++ "\tunreadable " ++ show e)
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => putStrLn (f ++ "\tnot decoded " ++ printJsonPath u.path ++ " " ++ u.message)
    Decoded i => case (filesOf pg) (MkCase f "" "m") (spansOf f text i) i of
      Right _ => putStrLn (f ++ "\tlowered")
      Left lines => putStrLn (f ++ "\t" ++ joinBy "\t" lines)

||| Cases the lowering must refuse, each by a word of its refusal's line: a read whose result passes PostgreSQL's
||| 1,664 columns (MaxTupleAttributeNumber) is refused at generate, never left to fail at PREPARE; and a write removing
||| a derived parent's rows (derived-leaver: dropItems deletes the Items Live, Tag[item]'s parent, reads) is refused, the
||| premise of parent-derived's lock-free writers (pg19-qti.sh): when it compiles, its writers take the check's key lock.
||| A derived relation whose body no key reaches is bound whole, a read of every row, so it is refused GZ0307 unless its
||| program declares that scan, never materialized silently: derived-shaped-whole's ReviewsBySku (an order of Review's
||| rows, no take) and derived-shaped-unserved's TopSold (a take of an order over Review ⋈ Product: a read reaches its
||| first rows alone only over one relation, Analysis.Closure's Reach). derived-shaped's goldens hold the bodies a key or
||| a limit reaches, with no scans declared: reviewersOf reads Reviewer (a rules body) by sku, Review sought by its key,
||| and topReview reads TopReview (take 1 of Review ordered by sku desc), its index walked for its limit's rows.
refusedCases : List (String, String)
refusedCases =
  [ ("fixtures/wide.desc", "GZ0091 $.schemas[0].queries[0] a statement of this program takes 1802 columns of a result row")
  , ("fixtures/load-readback.desc", "updatePrograms[0]")
  , ("fixtures/derived-leaver.desc", "GZ0090 $.schemas[0].updatePrograms[1] this engine does not implement planning a probe of the rows a write removes from a derived parent")
  , ("fixtures/derived-shaped-whole.desc", "GZ0307 $.schemas[0].queries[3] `Shop.reviewsBySku` reads `Shop.Review` whole")
  , ("fixtures/derived-shaped-unserved.desc", "GZ0307 $.schemas[0].queries[3] `Shop.topSold` reads `Shop.Review` whole")
  -- an ordered, taken query bound by an attribute of its reader's atom is no set its reader binds once before its
  -- region: GZ0501, its argument reading its atom
  , ("fixtures/greatest-correlated.desc", "GZ0501 $.schemas[0].queries[0].body.arms[0].atoms[1].source the bound query `greatest` has its parameter `identifier` bound to a term reading the atom")
  -- a change reading the tuples its own stratum adds: no change before it inserts into the relation (lane N-ADDED)
  , ("fixtures/added-uninserted.desc", "GZ0605 $.schemas[0].updatePrograms[0].strata[0].changes[0].branches[0].tuples.body.arms[0].atoms[0].source")
  -- a read-back of the added tuples joined with a relation the principal may not read: refused as the same read of the
  -- relation itself is, though the function runs it (lane N-ADDED)
  , ("fixtures/added-unreadable.desc", "GZ0702")
  -- N-AGG's rows-binding Web, its tagged without the antijoin over its own p: p is declared and no statement reads it
  -- (an input nothing reads, which no statement types: its call failed 42P18), so it is refused at its node
  , ("fixtures/unread-rows-param.desc", "GZ0090 $.schemas[0].queries[0].params[0] this engine does not implement a relation parameter no statement of its program reads yet")
  -- two branches of one change to Attempt that no selection proves disjoint (the third lacks its antijoin of banned)
  , ("fixtures/branches-overlap.desc", "GZ0606 $.schemas[0].updatePrograms[0].strata[0].changes[0] branches 0 and 1 of this change to `Branches.Attempt` may write one key") ]

covering
runRefused : (0 pg : Pg19Assumed) -> (String, String) -> IO Nat
runRefused pg (fixture, word) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") (spansOf fixture text i) i of
      Left lines => if any (isInfixOf word) lines then pure 0
                    else do putStrLn (fixture ++ ": refused, but not " ++ word); traverse_ putStrLn lines; pure 1
      Right _ => do putStrLn (fixture ++ ": lowered, but must be refused " ++ word); pure 1

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case drop 1 args of
    ("survey" :: files) => traverse_ (survey pg) files
    rest => do
      bad <- traverse ((runCase pg) (rest == ["write"])) cases
      refused <- traverse (runRefused pg) refusedCases
      if sum bad + sum refused == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show (sum bad + sum refused) ++ " QTI lowering checks failed")
