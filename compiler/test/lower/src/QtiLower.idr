||| Lane N-EMIT: real QTI programs, carved from QTI's own description (fixtures/, by carve.ts, nothing hand-written),
||| through the whole lowering: the checkers, the logical IR, Lower.Program, the emitters and the DDL. Each case's
||| generated module and DDL are goldens under golden/<case>/. The module is its one TypeScript form, `<name>.schema.g.ts`:
||| its `.g.js` and `.g.d.ts` are that form's types stripped and its declarations, which scripts/boundary.ts holds
||| token for token, and as TypeScript under the root tsconfig's golden root it is typechecked and linted like any
||| module. `../build/tools/grizzle-lower-qti` checks them (from compiler/test/lower), `… write` rewrites them. A refusal or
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
import Grizzle.Emit.Client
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
import Data.List1
import Grizzle.Desc.History
import Den.Lower.Programs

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
  , MkCase "fixtures/lamb-laws.desc" "golden/lamb-laws/" "lamb"
  , MkCase "fixtures/empty-enum.desc" "golden/empty-enum/" "shop"
  , MkCase "fixtures/range-of.desc" "golden/range-of/" "shop"
  , MkCase "fixtures/derived-union.desc" "golden/derived-union/" "shop"
  , MkCase "fixtures/child-derived.desc" "golden/child-derived/" "shop"
  , MkCase "fixtures/owner-page.desc" "golden/owner-page/" "owned"
  , MkCase "fixtures/owner-positioned.desc" "golden/owner-positioned/" "owned"
  , MkCase "fixtures/owner-positioned-range.desc" "golden/owner-positioned-range/" "owned"
  , MkCase "fixtures/owner-positioned-range-desc.desc" "golden/owner-positioned-range-desc/" "owned"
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
  , MkCase "fixtures/claim-in.desc" "golden/claim-in/" "roles"
  , MkCase "fixtures/strata.desc" "golden/strata/" "strata"
  , MkCase "fixtures/load.desc" "golden/load/" "load"
  , MkCase "fixtures/self-joined-test.desc" "golden/self-joined-test/" "web"
  , MkCase "fixtures/nested-antijoin-grouped.desc" "golden/nested-antijoin-grouped/" "checks"
  , MkCase "fixtures/current-counts.desc" "golden/current-counts/" "checks"
  , MkCase "fixtures/fence-scope.desc" "golden/fence-scope/" "lam"
  , MkCase "fixtures/let-fenced.desc" "golden/let-fenced/" "jobs"
  , MkCase "fixtures/la2-visit-only.desc" "golden/la2-visit-only/" "repro_app"
  , MkCase "fixtures/la2-antijoin-derived.desc" "golden/la2-antijoin-derived/" "repro_app"
  , MkCase "fixtures/la2-antijoin-bound.desc" "golden/la2-antijoin-bound/" "repro_app"
  , MkCase "fixtures/load-sets.desc" "golden/load-sets/" "sets"
  , MkCase "fixtures/load-guarded.desc" "golden/load-guarded/" "guarded"
  , MkCase "fixtures/derived-query.desc" "golden/derived-query/" "shop"
  , MkCase "fixtures/owned-setwise.desc" "golden/owned-setwise/" "owned"
  , MkCase "fixtures/gapless.desc" "golden/gapless/" "docs"
  , MkCase "fixtures/dense-sequence.desc" "golden/dense-sequence/" "ledger"
  , MkCase "fixtures/hierarchy.desc" "golden/hierarchy/" "standards"
  , MkCase "fixtures/bool-conjuncts.desc" "golden/bool-conjuncts/" "shop"
  , MkCase "fixtures/inferred-heads.desc" "golden/inferred-heads/" "shop"
  , MkCase "fixtures/counts.desc" "golden/counts/" "pulls"
  , MkCase "fixtures/mutable-cycle.desc" "golden/mutable-cycle/" "shop"
  -- lane PU's leavers repro (qti-pie, 14 Dec): Unscored = Doc ▷ Score under the write-once ShelfUnit, Claim ⊆ Unscored;
  -- foundShelf inserts Score at the shelves it founds, so it removes no Unscored row stood before the call (leaversNone)
  -- and states no leavers' probe; leavers-positive, Score joined positively, its control
  , MkCase "fixtures/leavers.desc" "golden/leavers/" "lv"
  , MkCase "fixtures/leavers-positive.desc" "golden/leavers-positive/" "lv"
  -- lane R4-LEAVER: Listed = (Doc ▷ Score) ∪ Pin, Claim and the derived Cited (Cite ⋈ Reader ▷ Banned) held into it,
  -- no write-once group: addScores removes Listed rows, so the claims and cites at the scored docs are probed against
  -- Listed, each found from the scores by key (derivedLeavers)
  , MkCase "fixtures/derived-leavers.desc" "golden/derived-leavers/" "dl"
  , MkCase "fixtures/stored-derived.desc" "golden/stored-derived/" "shop"
  , MkCase "fixtures/stored-fill.desc" "golden/stored-fill/" "shop"
  , MkCase "fixtures/stored-positioned.desc" "golden/stored-positioned/" "shop"
  , MkCase "fixtures/live-entry.desc" "golden/live-entry/" "shop"
  , MkCase "fixtures/greatest.desc" "golden/greatest/" "shop"
  , MkCase "fixtures/greatest-correlated.desc" "golden/greatest-correlated/" "shop"
  , MkCase "fixtures/derived-write.desc" "golden/derived-write/" "shop"
  , MkCase "fixtures/keyed-groups.desc" "golden/keyed-groups/" "shop"
  , MkCase "fixtures/marks.desc" "golden/marks/" "owned"
  , MkCase "fixtures/lets.desc" "golden/lets/" "lets"
  , MkCase "fixtures/bulk.desc" "golden/bulk/" "bulk"
  , MkCase "fixtures/added.desc" "golden/added/" "shop"
  , MkCase "fixtures/added-strata.desc" "golden/added-strata/" "shop"
  , MkCase "fixtures/branches.desc" "golden/branches/" "branches"
  , MkCase "fixtures/union-literal-first.desc" "golden/union-literal-first/" "shop"
  , MkCase "fixtures/added-param.desc" "golden/added-param/" "shop"
  , MkCase "fixtures/unserved-reads.desc" "golden/unserved-reads/" "shop"
  , MkCase "fixtures/exists-any.desc" "golden/exists-any/" "shop"
  , MkCase "fixtures/vector.desc" "golden/vector/" "vector"
  , MkCase "fixtures/load-codecs.desc" "golden/load-codecs/" "load_codecs" ]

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

||| Every golden file of a case, or why it has none.
filesOf : (0 pg : Pg19Assumed) -> Case -> CompileInput -> Either (List String) (List (String, String))
filesOf pg c i = case (checkInstallation pg) Fresh authorsOnly i of
  Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
    Done lp =>
      let eps = loweredEndpoints lp
          moduleO = andThen (moduleTypes (loweredPrograms lp) (loweredLogins lp)) (\types =>
                    andThen (moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp)) (\values =>
                    andThen (mapOutcome concat (gatherAll (\e => endpointsOf (\_ => False) e.spec e.http e.mcp) eps)) (\endpoints =>
                      mergeDecls [types, values, endpoints])))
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
    -- A login's documents as golden files: its OpenAPI document, its browser-safe HTTP client and its MCP catalogue, each where it has one.
    documents : LoginEndpoints -> Outcome (List (String, String))
    documents e =
      let login = loginExport e.spec in
      mapOutcome (\(api, cli) => map (\d => (login ++ ".openapi.json", printJson d ++ "\n")) api
                              ++ map (\c => (login ++ ".client.g.ts", c.source)) cli
                              ++ map (\d => (login ++ ".mcp.json", printJson d ++ "\n")) (mcpCatalogue e.spec e.mcp))
        (both (openApiDocument e.spec e.spec.login.contractId e.http) (clientModule e.spec e.http))

||| The judges' content addressing, held on every case's DDL: a law's judge (`j__…`) is named by the digest of its whole
||| definition including its caller set (`GRANT EXECUTE ... TO <caller>`), so each name is created once (one definition:
||| two alike share it), and no two identical definitions with identical callers stand under different names. Each line
||| is a refusal of that law.
judgesAddressed : String -> List String
judgesAddressed ddl =
  let ls = lines ddl
      fns = mapMaybe judge ls in
  concatMap (\(n, _) => if length (filter (\(n', _) => n' == n) fns) > 1 then ["a judge named " ++ n ++ " is created twice"] else []) fns
    ++ concatMap (\(n, d) => if any (\(n', d') => n' /= n && d' == d && grantsOf ls n == grantsOf ls n') fns then ["judge " ++ n ++ "'s definition stands under another name"] else []) fns
  where
    -- a judge's name (its text up to its parameter list) and its definition (the rest)
    judge : String -> Maybe (String, String)
    judge l =
      let lead = "CREATE FUNCTION " in
      if isPrefixOf lead l && isInfixOf ".j__" (substr 0 120 l)
        then let rest = substr (length lead) (length l) l
                 (n, d) = break (== '(') rest in Just (n, d)
        else Nothing
    -- every GRANT EXECUTE line for `n`, with the function name stripped so two differently-named judges compare by callers
    grantsOf : List String -> String -> List String
    grantsOf allLines n =
      let grantLead = "GRANT EXECUTE ON FUNCTION " ++ n ++ "(" in
      mapMaybe (\l => if isPrefixOf grantLead l then Just (substr (length grantLead) (length l) l) else Nothing) allLines

covering
runCase : (0 pg : Pg19Assumed) -> Bool -> Case -> IO Nat
runCase pg write c = do
  Right text <- readFile c.fixture
    | Left e => do putStrLn (c.fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (c.fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) c i of
      Left lines => do putStrLn (c.fixture ++ ": refused"); traverse_ putStrLn lines; pure 1
      Right fs => case concatMap (\(n, t) => if isSuffixOf ".ddl.sql" n then judgesAddressed t else []) fs of
        [] => if write then do traverse_ (\(n, t) => writeFile (c.golden ++ n) t) fs; putStrLn ("wrote " ++ c.golden); pure 0
              else check fs 0
        bad => do putStrLn (c.fixture ++ ": judges not content-addressed"); traverse_ putStrLn bad; pure 1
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
    Decoded i => case (filesOf pg) (MkCase f "" "m") i of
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
refusedCases : List (String, List String)
refusedCases =
  [ ("fixtures/wide.desc", ["GZ0091 $.schemas[0].queries[0] a statement of this program takes 1802 columns of a result row"])
  , ("fixtures/load-readback.desc", ["updatePrograms[0]"])
  , ("fixtures/derived-shaped-whole.desc", ["GZ0307 $.schemas[0].queries[3] `Shop.reviewsBySku` reads `Shop.Review` whole"])
  , ("fixtures/derived-shaped-unserved.desc", ["GZ0307 $.schemas[0].queries[3] `Shop.topSold` reads `Shop.Review` whole"])
  -- a change reading the tuples its own stratum adds: no change before it inserts into the relation (lane N-ADDED)
  , ("fixtures/added-uninserted.desc", ["GZ0605 $.schemas[0].updatePrograms[0].strata[0].changes[0].branches[0].tuples.body.arms[0].atoms[0].source"])
  -- a read-back of the added tuples joined with a relation the principal may not read: refused as the same read of the
  -- relation itself is, though the function runs it (lane N-ADDED)
  , ("fixtures/added-unreadable.desc", ["GZ0702"])
  -- N-AGG's rows-binding Web, its tagged without the antijoin over its own p: p is declared and no statement reads it
  -- (an input nothing reads, which no statement types: its call failed 42P18), so it is refused at its node
  , ("fixtures/unread-rows-param.desc", ["GZ0090 $.schemas[0].queries[0].params[0] this engine does not implement a relation parameter no statement of its program reads yet"])
  -- two branches of one change to Attempt that no selection proves disjoint (the third lacks its antijoin of banned)
  , ("fixtures/branches-overlap.desc", ["GZ0606 $.schemas[0].updatePrograms[0].strata[0].changes[0] branches 0 and 1 of this change to `Branches.Attempt` may write one key"])
  -- a read the planner refuses (GZ0307) in an installation whose writes now lower cleanly
  , ("fixtures/whole-and-leaver.desc",
     [ "GZ0307 $.schemas[0].queries[1] `Web.allTags` reads `Web.Tag` whole" ]) ]

covering
runRefused : (0 pg : Pg19Assumed) -> (String, List String) -> IO Nat
runRefused pg (fixture, words) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => case filter (\w => not (any (isInfixOf w) lines)) words of
        [] => pure 0
        missing => do putStrLn (fixture ++ ": refused, but not " ++ show missing); traverse_ putStrLn lines; pure 1
      Right _ => do putStrLn (fixture ++ ": lowered, but must be refused " ++ show words); pure 1


||| Cases the lowering must not refuse for one reason, by a word of that reason's line: qti-pie's content levels at its
||| write-once PackageUnit binding (qti-pie 96e0fb28, held; installation-0 of R4-AGG's content-pu-held repro): its three
||| uploader inserts (insertItemWrite, insertPackageWrite, insertTestWrite) insert DeclarationName and
||| TypedDeclarationName rows at packages they found, which ItemTrait reads under its `unscored` arm's antijoin of
||| ScoredItem, so no ItemTrait row stood there before the call and no leavers' probe is planned (leaversNone).
notRefusedFor : List (String, String)
notRefusedFor =
  [ ("fixtures/qti-content-founded.desc", "removes from a derived parent")
  -- ROW-ABI: a write takes one parameter per relation input (insertPackageWrite: 50, not its 261 fields), and a law's
  -- judge only the parameters its probe reads, so none passes PostgreSQL's 100 arguments
  , ("fixtures/qti-content-founded.desc", "more than 100 parameters") ]

||| Fixtures the lowering must lower whole, refusing nothing, with no goldens of their own: qti-pie's content levels at
||| a4c06cd1 (no write-once binding, so leaversNone proves nothing): insertItemWrite, insertPackageWrite and insertTestWrite
||| insert DeclarationName and TypedDeclarationName rows, which ItemTrait's `unscored` arm reads under its antijoin of
||| ScoredItem, so each plans the leavers' probe of "Trait of its item" (derivedLeavers), refused GZ0090 before.
loweredWhole : List String
loweredWhole = ["fixtures/qti-content-a4c06cd1.desc"]

covering
runLowered : (0 pg : Pg19Assumed) -> String -> IO Nat
runLowered pg fixture = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => do putStrLn (fixture ++ ": refused " ++ show (length lines)); traverse_ putStrLn lines; pure 1
      Right _ => pure 0

covering
runNotRefused : (0 pg : Pg19Assumed) -> (String, String) -> IO Nat
runNotRefused pg (fixture, word) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => if any (isInfixOf word) lines
                      then do putStrLn (fixture ++ ": refused " ++ word); traverse_ putStrLn (filter (isInfixOf word) lines); pure 1
                      else pure 0
      Right _ => pure 0


||| ROW-ABI's arity pins on qti-pie's content levels at their write-once binding (qti-content-founded.desc): each upload
||| write lowers, and its call binds one parameter a relation input, whatever its fields (insertPackageWrite: 50 inputs,
||| 261 fields, past PostgreSQL's 100 arguments one a field).
arityPins : List (String, String, Nat)
arityPins =
  [ ("fixtures/qti-content-founded.desc", "insertStimulusWrite", 6)
  , ("fixtures/qti-content-founded.desc", "insertItemWrite", 26)
  , ("fixtures/qti-content-founded.desc", "insertTestWrite", 43)
  , ("fixtures/qti-content-founded.desc", "insertPackageWrite", 50) ]

-- The `$n` count of a program's one prepared call in the generated files: its statement's name read off programs.json,
-- its PREPARE line's parameter types counted (a row type and a scalar type hold no comma).
callArity : List (String, String) -> String -> Maybe Nat
callArity fs program = do
  progs <- map snd (find (\(n, _) => isSuffixOf ".programs.json" n) fs)
  stmts <- map snd (find (\(n, _) => isSuffixOf ".statements.sql" n) fs)
  let key = "\"" ++ program ++ "\":[\""
  rest <- after key progs
  let name = pack (takeWhile (/= '"') (unpack rest))
  line <- find (isInfixOf ("PREPARE " ++ name ++ "(")) (lines stmts)
  types <- after ("PREPARE " ++ name ++ "(") line
  let inner = pack (takeWhile (/= ')') (unpack types))
  pure (if inner == "" then 0 else S (length (filter (== ',') (unpack inner))))
  where
    after : String -> String -> Maybe String
    after k s = case breakOn k s of
      (_, "") => Nothing
      (_, r) => Just (substr (length k) (length r) r)
      where
        breakOn : String -> String -> (String, String)
        breakOn k' s' = go (S (length s')) 0
          where
            go : Nat -> Nat -> (String, String)
            go Z _ = (s', "")
            go (S rem) i =
              if isPrefixOf k' (substr i (length s') s') then (substr 0 i s', substr i (length s') s')
              else go rem (S i)

covering
runArityPin : (0 pg : Pg19Assumed) -> (String, String, Nat) -> IO Nat
runArityPin pg (fixture, program, n) = do
  Right text <- readFile fixture
    | Left e => do putStrLn (fixture ++ ": " ++ show e); pure 1
  case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => do putStrLn (fixture ++ ": not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message); pure 1
    Decoded i => case (filesOf pg) (MkCase fixture "" "m") i of
      Left lines => do putStrLn (fixture ++ ": refused, so " ++ program ++ "'s arity is unread"); traverse_ putStrLn lines; pure 1
      Right fs => case callArity fs program of
        Just k => if k == n then pure 0 else do putStrLn (fixture ++ ": " ++ program ++ "'s call binds " ++ show k ++ " parameters, not " ++ show n); pure 1
        Nothing => do putStrLn (fixture ++ ": " ++ program ++ "'s call is not in the generated files"); pure 1

-- Transitive base-layer Den request resolution (BLK-15 / GZ0811): a layer with no flows of its own standing
-- transitively on a base layer declaring a flow resolves TargetRequest/SourceRequest/principal requests, applies
-- withPending and requesterPolicies (attributed to the base layer's flow), and refuses cross-layer root collisions
-- (GZ0810 RootsMeet).
denTransitiveChecks : IO Nat
denTransitiveChecks = do
  let checks =
        [ ("transitive base-layer Den request resolution (Base <- Mid <- Publishing)", checkTransitive)
        , ("cross-layer Den RootsMeet refusal (Base <- Derived)", checkCollision)
        , ("diamond base-layer Den RootsMeet refusal (Left + Right <- Top)", checkDiamond) ]
  bad <- traverse (\(label, res) => case res of
    Right () => pure Z
    Left err => do putStrLn ("DEN TRANSITIVE FAIL (" ++ label ++ "): " ++ err); pure (S Z)) checks
  pure (sum bad)
  where
    flowJson : String -> String -> String
    flowJson stem rootName =
      "{\"edges\":[],\"groups\":[],\"name\":\"" ++ stem ++ "\",\"pauseHandles\":[],\"resources\":[],"
      ++ "\"roots\":[{\"exclusive\":{\"kind\":\"shared\"},\"finish\":{\"commit\":{\"kind\":\"nothing\"},\"error\":{\"kind\":\"never\"},\"output\":{\"attributes\":[]},\"reads\":[],\"retry\":{\"kind\":\"untilSettled\"},\"uses\":[],\"waits\":{\"kind\":\"untilSettled\"}},"
      ++ "\"input\":{\"attributes\":[]},\"name\":\"" ++ rootName ++ "\",\"precondition\":{\"kind\":\"none\"},\"source\":{\"kind\":\"given\"},\"start\":[],\"trigger\":{\"kind\":\"commanded\"},\"window\":{\"kind\":\"always\"}}],"
      ++ "\"tasks\":[],\"writer\":\"" ++ stem ++ "Writer\"}"

    flowLayerJson : String -> String -> String -> String -> String
    flowLayerJson name bases stem rootName =
      "{\"bases\":[" ++ bases ++ "],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],"
      ++ "\"flows\":[" ++ flowJson stem rootName ++ "],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"" ++ name ++ "\",\"policies\":[],"
      ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"" ++ stem ++ "Writer\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],"
      ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}"

    transitiveDesc : String
    transitiveDesc =
      let baseLayer = flowLayerJson "Base" "" "Compiles" "Compile"
          midLayer =
            "{\"bases\":[\"Base\"],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],"
            ++ "\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Mid\",\"policies\":[],\"principals\":[],"
            ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}"
          pubLayer =
            "{\"bases\":[\"Mid\"],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],"
            ++ "\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Publishing\",\"policies\":[],"
            ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"publisher\",\"opens\":[],\"reads\":[\"pendingCompiles\"],\"releases\":[],\"requests\":[\"Compile\"],\"scopes\":[],\"updates\":[\"requestCompile\"]}],"
            ++ "\"psqlLogins\":[],\"publications\":[],"
            ++ "\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"request\",\"root\":\"Compile\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"key\",\"kind\":\"attribute\"}},\"name\":\"key\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"pendingCompiles\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],"
            ++ "\"refinements\":[],\"relations\":[],\"snapshots\":[],\"sums\":[],"
            ++ "\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"requestCompile\",\"outcome\":[],"
            ++ "\"params\":[{\"name\":\"rows\",\"type\":{\"heading\":[{\"name\":\"key\",\"type\":{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}}],\"kind\":\"relation\"}}],"
            ++ "\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"rows\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"request\",\"root\":\"Compile\"}}],\"lets\":[]}]}],"
            ++ "\"watches\":[]}" in
      "{\"description\":{\"root\":\"Publishing\",\"schemas\":[" ++ baseLayer ++ "," ++ midLayer ++ "," ++ pubLayer ++ "]},"
      ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

    checkTransitive : Either String ()
    checkTransitive = case decodeInputBytes (bytesFromUtf8 transitiveDesc) of
      NotDecoded u => Left ("decode failed: " ++ u.message)
      Decoded inp => case expandFlows inp.description of
        Refused rs => Left ("refused: " ++ joinBy "; " (map refusalCode (neToList rs)))
        Internal e => Left ("ICE: " ++ renderDoc (iceDoc e))
        Done ex => case findFirst (\s => s.name.text == "Publishing") (neToList (layerList ex.description)) of
          Missing => Left "Publishing layer missing"
          Found pub =>
            let progOk = case findFirst (\p => p.name.text == "requestCompile") pub.updatePrograms of
                  Found p =>
                    let strata = neToList p.strata
                        targets = concatMap (\st => map (.target) (neToList st.changes)) strata
                        hasReq = any (\t => case t of { TargetRelation n => n.text == "CompilesCompileRequest"; _ => False }) targets
                        hasUnad = any (\t => case t of { TargetRelation n => n.text == "CompilesUnadmitted"; _ => False }) targets in
                    length strata == 2 && hasReq && hasUnad
                  Missing => False
                queryOk = case findFirst (\q => q.name.text == "pendingCompiles") pub.queries of
                  Found q => case q.body of
                    RelRules (MkNonEmpty (MkRule (MkAtom (SourceRelation n) _ :: _) _ _) _) => n.text == "CompilesCompileRequest"
                    _ => False
                  Missing => False
                princOk = case findFirst (\p => p.name.text == "publisher") pub.principals of
                  Found pr => any (\u => u.text == "CompilesRequestCompile") pr.updates
                  Missing => False
                polRels = map (\pl => pl.relation.text) (filter (\pl => pl.principal.text == "publisher") pub.policies)
                polOk = elem "CompilesCompileRequest" polRels && elem "CompilesUnadmitted" polRels && elem "CompilesAdmission" polRels
                origOk = originOf ex.origin [AtKey "schemas", AtIndex 2, AtKey "policies", AtIndex 0]
                           == [AtKey "schemas", AtIndex 0, AtKey "flows", AtIndex 0] in
            if progOk && queryOk && princOk && polOk && origOk then Right ()
            else Left ("prog=" ++ show progOk ++ " query=" ++ show queryOk ++ " princ=" ++ show princOk ++ " pol=" ++ show polOk ++ " orig=" ++ show origOk)

    checkRootsMeet : String -> JsonPath -> Either String ()
    checkRootsMeet desc wantAt = case decodeInputBytes (bytesFromUtf8 desc) of
      NotDecoded u => Left ("decode failed: " ++ u.message)
      Decoded inp => case expandFlows inp.description of
        Refused (MkNonEmpty r []) =>
          let atOk = case r.at of { InDescription p => p == wantAt; _ => False } in
          if refusalCode r == "GZ0810" && atOk then Right ()
          else Left ("unexpected refusal: " ++ refusalCode r ++ " " ++ renderDoc (refusalMessage r))
        Refused rs => Left ("expected 1 refusal, got " ++ show (length (neToList rs)))
        Done _ => Left "expected GZ0810 RootsMeet refusal, got Done"
        Internal e => Left ("ICE: " ++ renderDoc (iceDoc e))

    checkCollision : Either String ()
    checkCollision = checkRootsMeet
      ("{\"description\":{\"root\":\"Derived\",\"schemas\":["
       ++ flowLayerJson "Base" "" "Cleans" "Sweep" ++ "," ++ flowLayerJson "Derived" "\"Base\"" "Sweeps" "Sweep"
       ++ "]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}")
      [AtKey "schemas", AtIndex 1, AtKey "flows", AtIndex 0]

    checkDiamond : Either String ()
    checkDiamond =
      let topLayer =
            "{\"bases\":[\"Left\",\"Right\"],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],"
            ++ "\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Top\",\"policies\":[],\"principals\":[],"
            ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}" in
      checkRootsMeet
        ("{\"description\":{\"root\":\"Top\",\"schemas\":["
         ++ flowLayerJson "Left" "" "Cleans" "Sweep" ++ "," ++ flowLayerJson "Right" "" "Sweeps" "Sweep" ++ "," ++ topLayer
         ++ "]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}")
        [AtKey "schemas", AtIndex 1, AtKey "flows", AtIndex 0]

-- PGL-01 P0-3 + P1-9 login contract & verifier checks:
-- (1) A login's contractId digests Check.Contract.principalContract for every principal it serves (RLS policies,
--     claim origins/paths, scopes, opened layers), so changing any of them changes contractId even when generated
--     SQL statements stay byte-identical, while leaving unrelated logins' contractIds unchanged.
-- (2) Verifier dummy literals for pgvector parameters use non-zero unit basis vectors `[1,0,...]` satisfying
--     `NonZeroVectors` (`CHECK ((v <=> v) < 1::float8)`), never all-zero `[0,0,...]`.
replaceOnce : String -> String -> String -> Maybe String
replaceOnce needle repl hay = map pack (go (unpack needle) (unpack repl) (unpack hay))
  where
    strip : List Char -> List Char -> Maybe (List Char)
    strip [] rest = Just rest
    strip (n :: ns) (h :: hs) = if n == h then strip ns hs else Nothing
    strip (_ :: _) [] = Nothing

    go : List Char -> List Char -> List Char -> Maybe (List Char)
    go [] _ _ = Nothing
    go _ _ [] = Nothing
    go ns rs (h :: hs) = case strip ns (h :: hs) of
      Just tail => Just (rs ++ tail)
      Nothing => map (h ::) (go ns rs hs)

covering
loginContractChecks : (0 pg : Pg19Assumed) -> IO Nat
loginContractChecks pg = do
  Right claimIn <- readFile "fixtures/claim-in.desc"
    | Left e => do putStrLn ("LOGIN CONTRACT FAIL (read claim-in.desc): " ++ show e); pure 1
  Right claimsArms <- readFile "fixtures/claims-arms.desc"
    | Left e => do putStrLn ("LOGIN CONTRACT FAIL (read claims-arms.desc): " ++ show e); pure 1
  Right gated <- readFile "fixtures/gated.desc"
    | Left e => do putStrLn ("LOGIN CONTRACT FAIL (read gated.desc): " ++ show e); pure 1
  Right vec <- readFile "fixtures/vector.desc"
    | Left e => do putStrLn ("LOGIN CONTRACT FAIL (read vector.desc): " ++ show e); pure 1
  let foldedPred = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"folded\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"args\":[{\"attribute\":\"email\",\"claims\":\"Session\",\"kind\":\"claim\"}],\"fn\":\"lowerAscii\",\"kind\":\"compute\"}}"
      whereFolded = "\"rows\":{\"kind\":\"where\",\"predicate\":" ++ foldedPred ++ "}"
      noteBodySel = "{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"body\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"attribute\":\"sub\",\"claims\":\"Session\",\"kind\":\"claim\"}}"
      noteIdSel = "{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"attribute\":\"sub\",\"claims\":\"Session\",\"kind\":\"claim\"}}"
      noteBodyPred = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"body\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"sub\",\"claims\":\"Session\",\"kind\":\"claim\"}}"
      noteIdPred = "{\"kind\":\"compare\",\"left\":{\"attribute\":\"id\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"attribute\":\"sub\",\"claims\":\"Session\",\"kind\":\"claim\"}}"
      whereNoteBody = "\"rows\":{\"kind\":\"where\",\"predicate\":" ++ noteBodyPred ++ "}"
      whereNoteId = "\"rows\":{\"kind\":\"where\",\"predicate\":" ++ noteIdPred ++ "}"
      checks : List (String, Either String ())
      checks =
        [ ("policy where->all changes staff contractId even when prepared SQL is byte-identical",
            do (l0, s0) <- lowerLoginsAndSql (trim claimsArms)
               edited <- maybeToEither "needle missing" (replaceOnce whereFolded "\"rows\":{\"kind\":\"all\"}" (trim claimsArms))
               (l1, s1) <- lowerLoginsAndSql edited
               c0 <- loginCid "staff" l0
               c1 <- loginCid "staff" l1
               if s0 == s1 && c0 /= c1
                 then Right ()
                 else Left ("sqlSame=" ++ show (s0 == s1) ++ " cidDiff=" ++ show (c0 /= c1)))
        , ("policy predicate change (body=Session.sub vs id=Session.sub) changes builderApp contractId with byte-identical SQL",
            do scoped0 <- maybeToEither "query needle missing" (replaceOnce "\"selection\":[{\"arg\":{\"attribute\":\"role\",\"claims\":\"ClerkRole\",\"kind\":\"claim\"},\"kind\":\"in\",\"values\":[{\"kind\":\"typed\",\"text\":\"admin\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}},{\"kind\":\"typed\",\"text\":\"editor\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}}]}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"staffNotes\""
                           ("\"selection\":[{\"arg\":{\"attribute\":\"role\",\"claims\":\"ClerkRole\",\"kind\":\"claim\"},\"kind\":\"in\",\"values\":[{\"kind\":\"typed\",\"text\":\"admin\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}},{\"kind\":\"typed\",\"text\":\"editor\",\"type\":{\"kind\":\"enum\",\"name\":\"StaffRole\",\"only\":{\"kind\":\"every\"}}}]}," ++ noteBodySel ++ "," ++ noteIdSel ++ "]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"staffNotes\"") (trim claimIn))
               scoped <- maybeToEither "scans needle missing" (replaceOnce "\"scans\":[\"Note\"]" "\"scans\":[]" scoped0)
               p1 <- maybeToEither "policy1 needle missing" (replaceOnce "\"rows\":{\"kind\":\"all\"}" whereNoteBody scoped)
               p2 <- maybeToEither "policy2 needle missing" (replaceOnce "\"rows\":{\"kind\":\"all\"}" whereNoteId scoped)
               (l1, s1) <- lowerLoginsAndSql p1
               (l2, s2) <- lowerLoginsAndSql p2
               c1 <- loginCid "builderApp" l1
               c2 <- loginCid "builderApp" l2
               if s1 == s2 && c1 /= c2
                 then Right ()
                 else Left ("sqlSame=" ++ show (s1 == s2) ++ " cidDiff=" ++ show (c1 /= c2)))
        , ("claim origin change changes builderApp contractId",
            do (base, _) <- lowerLoginsAndSql (trim claimIn)
               edited <- maybeToEither "needle missing" (replaceOnce "\"source\":{\"at\":{\"kind\":\"payload\"},\"kind\":\"token\"}" "\"source\":{\"at\":{\"claim\":\"session\",\"kind\":\"claim\"},\"kind\":\"token\"}" (trim claimIn))
               (alt, _) <- lowerLoginsAndSql edited
               b0 <- loginCid "builderApp" base
               b1 <- loginCid "builderApp" alt
               if b0 /= b1 then Right () else Left "contractId unchanged after claim origin change")
        , ("opened layer vs policy changes builderApp contractId with byte-identical SQL",
            do (base, s0) <- lowerLoginsAndSql (trim claimIn)
               s1 <- maybeToEither "needle1 missing" (replaceOnce "\"policies\":[{\"principal\":\"builder\",\"relation\":\"Note\",\"rows\":{\"kind\":\"all\"}}]" "\"policies\":[]" (trim claimIn))
               s2 <- maybeToEither "needle2 missing" (replaceOnce "\"opens\":[]" "\"opens\":[\"Roles\"]" s1)
               (alt, sAlt) <- lowerLoginsAndSql s2
               b0 <- loginCid "builderApp" base
               b1 <- loginCid "builderApp" alt
               if s0 == sAlt && b0 /= b1
                 then Right ()
                 else Left ("sqlSame=" ++ show (s0 == sAlt) ++ " cidDiff=" ++ show (b0 /= b1)))
        , ("claim edit changes serving login (staff) without changing unrelated login (site)",
            do (base, _) <- lowerLoginsAndSql (trim gated)
               edited <- maybeToEither "needle missing" (replaceOnce "\"claim\":\"org\"" "\"claim\":\"tenant\"" (trim gated))
               (alt, _) <- lowerLoginsAndSql edited
               st0 <- loginCid "staff" base
               st1 <- loginCid "staff" alt
               si0 <- loginCid "site" base
               si1 <- loginCid "site" alt
               if st0 /= st1 && si0 == si1 then Right () else Left "unexpected contractId delta across staff/site")
        , ("vector verifier cases emit non-zero basis dummy vectors [1,0,...], never [0,0,...]",
            do (ls, _) <- lowerLoginsAndSql (trim vec)
               appSpec <- maybeToEither "app login missing" (find (\l => loginExport l == "app") ls)
               let cs = appSpec.login.cases
                   allExplain = concatMap (\c => [c.explainOff, c.explainOn]) cs
                   hasZero = any (isInfixOf "E'[0,0") allExplain
                   hasNonZero3 = any (isInfixOf "E'[1,0,0]'") allExplain
                   hasNonZero1536 = any (isInfixOf "E'[1,0,0,0,") allExplain
               if not hasZero && hasNonZero3 && hasNonZero1536
                 then Right ()
                 else Left ("zero=" ++ show hasZero ++ " nz3=" ++ show hasNonZero3 ++ " nz1536=" ++ show hasNonZero1536)) ]
  bad <- traverse (\(label, res) => case res of
    Right () => pure Z
    Left err => do putStrLn ("LOGIN CONTRACT FAIL (" ++ label ++ "): " ++ err); pure (S Z)) checks
  pure (sum bad)
  where
    maybeToEither : String -> Maybe a -> Either String a
    maybeToEither msg Nothing = Left msg
    maybeToEither _ (Just x) = Right x

    lowerLoginsAndSql : String -> Either String (List LoginSpec, List String)
    lowerLoginsAndSql text = case decodeInputBytes (bytesFromUtf8 text) of
      NotDecoded u => Left ("decode: " ++ printJsonPath u.path ++ " " ++ u.message)
      Decoded inp => case (checkInstallation pg) Fresh authorsOnly inp of
        Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
          Done lp => Right (loweredLogins lp, prepares (loweredPrograms lp))
          other => Left (joinBy "; " (failure other))
        other => Left (joinBy "; " (failure other))

    loginCid : String -> List LoginSpec -> Either String String
    loginCid n ls = case find (\l => loginExport l == n) ls of
      Just l => Right l.login.fingerprint
      Nothing => Left ("login " ++ n ++ " not found")

-- OpenAPI query default check: numeric integer defaults emit as JSON numbers (`"default":25`) and boolean defaults emit
-- as booleans (`"default":false`).
openApiDefaultChecks : (0 pg : Pg19Assumed) -> IO Nat
openApiDefaultChecks pg = do
  let desc =
        "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],"
        ++ "\"endpoints\":[{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api\",\"principal\":\"reader\",\"routes\":["
        ++ "{\"cache\":{\"kind\":\"noCache\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":[{\"kind\":\"literal\",\"text\":\"search\"}],\"program\":\"search\",\"query\":["
        ++ "{\"name\":\"exact\",\"param\":\"exact\",\"presence\":{\"kind\":\"defaulted\",\"value\":\"false\"}},"
        ++ "{\"name\":\"limit\",\"param\":\"limit\",\"presence\":{\"kind\":\"defaulted\",\"value\":\"25\"}}"
        ++ "],\"status\":\"200\"}]}],"
        ++ "\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],"
        ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":5000}],"
        ++ "\"name\":\"Shop\","
        ++ "\"policies\":[{\"principal\":\"reader\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}}],"
        ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"search\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],"
        ++ "\"psqlLogins\":[],\"publications\":[],"
        ++ "\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":["
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},"
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"exact\"}},\"name\":\"exact\"},"
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"limit\"}},\"name\":\"limit\"}"
        ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"search\",\"params\":["
        ++ "{\"name\":\"exact\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"bool\"}}},"
        ++ "{\"name\":\"limit\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}"
        ++ "],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Item\"]}],"
        ++ "\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],"
        ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},"
        ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
  case decodeInputBytes (bytesFromUtf8 desc) of
    NotDecoded u => do putStrLn ("OPENAPI DEFAULT FAIL (decode): " ++ u.message ++ " at " ++ printJsonPath u.path); pure 1
    Decoded inp => case filesOf pg (MkCase "openapi-defaults" "" "shop") inp of
      Left errs => do putStrLn ("OPENAPI DEFAULT FAIL (lower): " ++ joinBy "; " errs); pure 1
      Right fs => case find (\(n, _) => n == "app.openapi.json") fs of
        Nothing => do putStrLn "OPENAPI DEFAULT FAIL: app.openapi.json missing"; pure 1
        Just (_, doc) =>
          if isInfixOf "\"default\":25" doc && isInfixOf "\"default\":false" doc
            then pure 0
            else do putStrLn ("OPENAPI DEFAULT FAIL: expected numeric default 25 and bool default false in " ++ doc); pure 1

-- Item 23: a date-range scalar reads as a JSON object (`{ start, end }`), so binding it in a URL path segment or URL
-- query parameter is refused GZ0090 beside pgvector; binding it in a POST body is admitted.
dateRangeUrlChecks : (0 pg : Pg19Assumed) -> IO Nat
dateRangeUrlChecks pg = do
  let descWith : String -> String -> String -> String
      descWith method pathJson queryJson =
        let cache = if method == "GET" then "\"noCache\"" else "\"noStore\"" in
        "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],"
        ++ "\"endpoints\":[{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api\",\"principal\":\"reader\",\"routes\":["
        ++ "{\"cache\":{\"kind\":" ++ cache ++ "},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"" ++ method ++ "\",\"path\":" ++ pathJson ++ ",\"program\":\"staysIn\",\"query\":" ++ queryJson ++ ",\"status\":\"200\"}]}],"
        ++ "\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],"
        ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":5000}],"
        ++ "\"name\":\"Shop\","
        ++ "\"policies\":[{\"principal\":\"reader\",\"relation\":\"Booking\",\"rows\":{\"kind\":\"all\"}}],"
        ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"staysIn\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],"
        ++ "\"psqlLogins\":[],\"publications\":[],"
        ++ "\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"stay\",\"value\":{\"kind\":\"param\",\"name\":\"stay\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Booking\"}}],\"projection\":["
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}"
        ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"staysIn\",\"params\":["
        ++ "{\"name\":\"stay\",\"type\":{\"kind\":\"scalar\",\"type\":{\"endpoint\":{\"kind\":\"date\"},\"kind\":\"range\"}}}"
        ++ "],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],"
        ++ "\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":["
        ++ "{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},"
        ++ "{\"name\":\"stay\",\"type\":{\"endpoint\":{\"kind\":\"date\"},\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}}"
        ++ "],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Booking\"}],"
        ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},"
        ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      runOne : String -> Bool -> String -> IO Nat
      runOne label expectRefused text = case decodeInputBytes (bytesFromUtf8 text) of
        NotDecoded u => do putStrLn ("DATERANGE URL FAIL (" ++ label ++ " decode): " ++ u.message ++ " at " ++ printJsonPath u.path); pure 1
        Decoded inp => case filesOf pg (MkCase label "" "shop") inp of
          Left errs =>
            if expectRefused && any (isInfixOf "GZ0090") errs then pure 0
            else do putStrLn ("DATERANGE URL FAIL (" ++ label ++ "): " ++ joinBy "; " errs); pure 1
          Right _ =>
            if not expectRefused then pure 0
            else do putStrLn ("DATERANGE URL FAIL (" ++ label ++ "): lowered, but must be refused GZ0090"); pure 1
  r1 <- runOne "GET path date-range" True (descWith "GET" "[{\"kind\":\"literal\",\"text\":\"bookings\"},{\"kind\":\"param\",\"name\":\"stay\"}]" "[]")
  r2 <- runOne "GET query date-range" True (descWith "GET" "[{\"kind\":\"literal\",\"text\":\"bookings\"}]" "[{\"name\":\"stay\",\"param\":\"stay\",\"presence\":{\"kind\":\"required\"}}]")
  r3 <- runOne "POST body date-range" False (descWith "POST" "[{\"kind\":\"literal\",\"text\":\"bookings\"}]" "[]")
  pure (r1 + r2 + r3)

-- Reviewer K suspected item: an enumeration parameter bound in a URL path segment or URL query parameter must be
-- refused GZ0090 (NotImplemented TypeWireUnlowered), never crash with an internal compiler error (ICE).
enumUrlChecks : (0 pg : Pg19Assumed) -> IO Nat
enumUrlChecks pg = do
  let descWith : String -> String -> String -> String
      descWith method pathJson queryJson =
        let cache = if method == "GET" then "\"noCache\"" else "\"noStore\"" in
        "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],"
        ++ "\"endpoints\":[{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api\",\"principal\":\"reader\",\"routes\":["
        ++ "{\"cache\":{\"kind\":" ++ cache ++ "},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"" ++ method ++ "\",\"path\":" ++ pathJson ++ ",\"program\":\"byStatus\",\"query\":" ++ queryJson ++ ",\"status\":\"200\"}]}],"
        ++ "\"enumerations\":[{\"name\":\"Status\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"published\"]}}],"
        ++ "\"flows\":[],\"functions\":[],\"lockGroups\":[],"
        ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":5000}],"
        ++ "\"name\":\"Shop\","
        ++ "\"policies\":[{\"principal\":\"reader\",\"relation\":\"Doc\",\"rows\":{\"kind\":\"all\"}}],"
        ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"byStatus\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],"
        ++ "\"psqlLogins\":[],\"publications\":[],"
        ++ "\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"status\",\"value\":{\"kind\":\"param\",\"name\":\"status\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Doc\"}}],\"projection\":["
        ++ "{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}"
        ++ "],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"byStatus\",\"params\":["
        ++ "{\"name\":\"status\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"enum\",\"name\":\"Status\",\"only\":{\"kind\":\"every\"}}}}"
        ++ "],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],"
        ++ "\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":["
        ++ "{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},"
        ++ "{\"name\":\"status\",\"type\":{\"kind\":\"enum\",\"name\":\"Status\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}"
        ++ "],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Doc\"}],"
        ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},"
        ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
      runOne : String -> Bool -> String -> IO Nat
      runOne label expectRefused text = case decodeInputBytes (bytesFromUtf8 text) of
        NotDecoded u => do putStrLn ("ENUM URL FAIL (" ++ label ++ " decode): " ++ u.message ++ " at " ++ printJsonPath u.path); pure 1
        Decoded inp => case filesOf pg (MkCase label "" "shop") inp of
          Left errs =>
            if expectRefused && any (isInfixOf "GZ0090") errs && not (any (isInfixOf "ICE") errs) then pure 0
            else do putStrLn ("ENUM URL FAIL (" ++ label ++ "): " ++ joinBy "; " errs); pure 1
          Right _ =>
            if not expectRefused then pure 0
            else do putStrLn ("ENUM URL FAIL (" ++ label ++ "): lowered, but must be refused GZ0090"); pure 1
  r1 <- runOne "GET path enum" True (descWith "GET" "[{\"kind\":\"literal\",\"text\":\"docs\"},{\"kind\":\"param\",\"name\":\"status\"}]" "[]")
  r2 <- runOne "GET query enum" True (descWith "GET" "[{\"kind\":\"literal\",\"text\":\"docs\"}]" "[{\"name\":\"status\",\"param\":\"status\",\"presence\":{\"kind\":\"required\"}}]")
  r3 <- runOne "POST body enum" False (descWith "POST" "[{\"kind\":\"literal\",\"text\":\"docs\"}]" "[]")
  pure (r1 + r2 + r3)

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case drop 1 args of
    ("survey" :: files) => traverse_ (survey pg) files
    ("write-only" :: names) => do
      bad <- traverse (runCase pg True) (filter (\c => elem c.moduleName names) cases)
      if sum bad == 0 then putStrLn "grizzle-lower-qti: wrote selected goldens" else die (show (sum bad) ++ " selected cases failed")
    rest => do
      bad <- traverse ((runCase pg) (rest == ["write"])) cases
      refused <- traverse (runRefused pg) refusedCases
      kept <- traverse (runNotRefused pg) notRefusedFor
      pinned <- traverse (runArityPin pg) arityPins
      whole <- traverse (runLowered pg) loweredWhole
      denBad <- denTransitiveChecks
      loginBad <- loginContractChecks pg
      oaBad <- openApiDefaultChecks pg
      drBad <- dateRangeUrlChecks pg
      enBad <- enumUrlChecks pg
      let failed = sum bad + sum refused + sum kept + sum pinned + sum whole + denBad + loginBad + oaBad + drBad + enBad
      if failed == 0 then putStrLn "grizzle-lower-qti: every case holds" else die (show failed ++ " QTI lowering checks failed")
