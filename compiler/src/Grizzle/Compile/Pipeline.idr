||| The stub of grizzle-compile's pipeline: it answers every request the protocol admits with what the engine can
||| already decide, until the whole pipeline lands (architecture v6 section 3).
|||
||| One elaboration of each installation supplies both its checked declarations and their paths: the checker (Check.Schema)
||| owns declaration identity, namespaces, paths and collisions (GZ0104), and this module consumes those same facts,
||| never a second scan of the description. A refusal's path is located on the ORIGINAL canonical description the request
||| carried (Grizzle.Compile.Cli binds Desc.Encode.sourceNodes over it at decode time), never on a re-encoded checked value.
|||
||| What it decides: every refusal of the one check (Check.Installation.checkInstallation: Check.Schema, then the
||| policies, programs, bindings and logical IR, once per installation), each at the object holding its path; for
||| generate, the lowering (loweredOf) and the emitted
||| schema modules, and what it does not compute yet refused GZ0090 at its declaration (notComputed), so it never answers
||| an output it did not compute; for migrateNew, the bundle's one coordinated migration (coordinatedOf: every installation's
||| part, publishers before readers, verified as one transaction), each installation's next folder; plan runs the same
||| coordinated migration and answers each installation's verdict without writing a folder. The committed snapshot is read once (historyOf), before the check, which takes its
||| codebook.
module Grizzle.Compile.Pipeline

import Grizzle.Ddl.Key
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Data.List1
import Grizzle.Name
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Scalar.Registry
import Grizzle.Check.Catalogue
import Grizzle.Check.Erase
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Located
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Codebook
import Grizzle.Check.Installation
import Grizzle.Check.Schema.Stamp
import Grizzle.Lower.LawCheck
import Grizzle.Check.ExternalCatalog
import Grizzle.Check.Published
import Grizzle.Check.Program as CP
import Grizzle.Check.Access
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.SumCell
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Analysis.Storage
import Grizzle.Logical.Sql
import Grizzle.Scalar.Sql
import Grizzle.Emit.Admin
import Grizzle.Emit.Dts
import Grizzle.Emit.Js
import Grizzle.Emit.Codecs
import Grizzle.Emit.TsAst
import Grizzle.Lower.Program
import Grizzle.Lower.Locks
import Grizzle.Lower.Endpoints
import Grizzle.Emit.Http
import Grizzle.Emit.OpenApi
import Grizzle.Emit.Client
import Grizzle.Emit.Mcp
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Crossing
import Grizzle.Migrate.Variant
import Grizzle.Migrate.Coordinated
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Installation
import Grizzle.Ddl.Published
import Grizzle.Ddl.Held
import Grizzle.Migrate.Demand
import Data.List
import Grizzle.Ddl.Snapshot
import Grizzle.Ddl.Object
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Sequence
import Grizzle.Migrate.Sequencing
import Grizzle.Sql.Ast
import Grizzle.Desc.Encode
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Index
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.EngineIdentity
import Grizzle.Desc.History
import Den.Lower.Programs
import Den.Lower.Manifest
import Den.Wakes
import Den.Emit

%default total

-- A refusal of the description and the path it stands at, one value: its `at` is that path by construction, so no
-- refusal is answered at a node its own `at` does not name.
record Described where
  constructor MkDescribed
  path : JsonPath
  refusal : Refusal
  0 atPath : refusal.at = InDescription path

-- A refusal of the description, at its path; none for a refusal standing elsewhere (the history's snapshot, the
-- authorization).
descriptionOf : Refusal -> List Described
descriptionOf r with (r.at) proof atPath
  _ | InDescription p = [MkDescribed p r atPath]
  _ | _ = []

||| What generate emits from the one lowering of a checked installation (Lower.Program.lower, lane N-EMIT): its
||| lowered programs and its logins.
export
record Lowered where
  constructor MkLowered
  programs : List (ProgramSpec ev)
  logins   : List LoginSpec
  endpoints : List LoginEndpoints
  ||| The extensions its objects' types live in (Ddl.Graph objExtensions): what the admin module's extensionsAbsent reads.
  extensions : List Extension
  ||| The lock-table entries a fresh install of it takes in its one migration transaction (Migrate.Demand): what the admin
  ||| module's migrationLocks states and `grizzle migrate` holds against the server's max_locks_per_transaction.
  migrationLocks : Nat

export
loweredOfWithHistory : IndexHistory -> (RootName -> QualName -> Lookup PriorSumLayout) -> InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
loweredOfWithHistory idxHist priorSumsFor installer advice ks c =
  let root = schemaRoot (envOf (installationSchema c)) in
  andThen (lowerWithHistory idxHist (priorSumsFor root) installer advice c ks) (\lp =>
    let objects = loweredObjects lp
        typed = objExtensions objects in
    andThen (publishedObjectsWithExternal priorSumsFor root c ks.bundleRoots (map (\(r, p) => (r, publisherInstallation p)) ks.members) ks.externals (loweredDerivedSources lp) ks.contracts ks.references) (\crossing =>
    mapOutcome (\_ => (publisherOf c lp, MkLowered (loweredPrograms lp) (loweredLogins lp) (loweredEndpoints lp) typed
                        (demandOf (freshHeld runnerHeld (BtreeGist :: typed) (objects ++ crossing)))))
      (checkHeldWith lp crossing)))

export
loweredOfWith : IndexHistory -> InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
loweredOfWith idxHist = loweredOfWithHistory idxHist (\_, _ => Missing)

export
loweredOf : InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
loweredOf = loweredOfWith FreshIndexes

-- The kinds of declaration whose generated module value is a program's (Emit.Js's ProgramSpec).
isProgram : DeclKind -> Bool
isProgram DeclQuery         = True
isProgram DeclUpdateProgram = True
isProgram DeclSnapshot      = True
isProgram _                 = False

-- A program's key under the EmitMap: its kind and its name, so a query and an update program of one name, which the
-- checker refuses (GZ0104), can still never stand for each other here.
programKey : DeclKind -> Name -> (DeclKind, Name)
programKey k n = (k, n)

exportModule : DeclKind -> String -> TotalMap (DeclKind, Name) ProjectPath -> Lookup ProjectPath
exportModule k text modules = case mkName text of
  IsName n => lookupMap (programKey k n) modules
  EmptyName => Missing

-- Each exported program's and login role's schema module (an export's module path), by its key.
modulesByProgram : List Export -> TotalMap (DeclKind, Name) ProjectPath
modulesByProgram es =
  foldl (\m, e => if isProgram e.kind || e.kind == DeclLoginRole then insertMap (programKey e.kind e.name) e.modulePath m else m) emptyMap es

-- The generated pair of every schema module the EmitMap names, each holding the login-served lowered programs it
-- exports (Emit.Dts's types and Emit.Js's values, merged and printed); programs served exclusively by `g.psqlLogin`
-- principals carry no JS/TS login role binding and are omitted here rather than failing `servedBy`, and a module that
-- exports no login-served program has the empty pair. `wakes` answers the flows each program wakes
-- (Den.Wakes.wakesOf), what its value's `wakes` member holds.
modulesOf : List Export -> List FlowManifest -> (wakes : DeclPath -> List Name) -> Lowered -> Outcome (TotalMap ProjectPath ModulePair)
modulesOf es den wakes lw =
  let byBase = foldl withFlow (modulesByProgram es) den
      byKey = foldl withEndpoint byBase lw.endpoints
      idx = loginRoleIndex lw.logins
      servedProgs = concatMap (\p => case servedWith idx wakes p of { Found s => [s]; Missing => [] }) lw.programs
      empty = foldl (\m, e => insertWithMap (\_, old => old) e.modulePath ([], []) m)
                (the (TotalMap ProjectPath (List (Served lw.ev), List LoginSpec)) emptyMap) es
      withPrograms = foldl (\m, s => case exportModule s.spec.programPath.declKind s.spec.programPath.declName.name.userNameText byKey of
                                        Found mo => insertWithMap (\_, (ss, ls) => (s :: ss, ls)) mo ([s], []) m
                                        Missing  => m) empty servedProgs
      grouped = foldl (\m, l => case exportModule DeclLoginRole (loginExport l) byKey of
                                   Found mo => insertWithMap (\_, (ss, ls) => (ss, l :: ls)) mo ([], [l]) m
                                   Missing  => m) withPrograms lw.logins in
  andThen (gatherAll (\dp => the (Outcome ()) (Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented (ServedAcrossModules dp))) []))) (nub (concatMap (acrossModules byBase byKey) lw.endpoints))) $ \_ =>
    mapOutcome mapFromList (gatherAll (\(mo, (ss, ls)) => pair byKey (mo, (reverse ss, reverse ls))) (mapToList grouped))
  where
    -- The export of a flow, where a module exports it.
    flowExport : FlowManifest -> Lookup Export
    flowExport fm = findFirst (\e => e.kind == DeclFlow && e.name == fm.flow) es
    -- Every program and query den declared for a flow belongs to the module that exports the flow.
    withFlow : TotalMap (DeclKind, Name) ProjectPath -> FlowManifest -> TotalMap (DeclKind, Name) ProjectPath
    withFlow m fm = case flowExport fm of
      Found e => foldl (\acc, (k, n) => insertMap (programKey k n) e.modulePath acc) m fm.declared
      Missing => m
    -- Every program served by an exported login role's HTTP or MCP endpoints belongs to that login role's module unless
    -- the emit map already assigns it a module of its own, so generated endpoint modules always emit and resolve every
    -- program they reference instead of failing in Emit.Http.
    endpointPaths : LoginEndpoints -> List DeclPath
    endpointPaths le =
      concatMap (\er => map (\r => r.program.programPath) er.routes) le.http
        ++ concatMap (\m => map (\t => t.call.program.programPath) m.tools
                         ++ map (\q => q.audit.program.programPath) m.sqlTools) le.mcp
    withEndpoint : TotalMap (DeclKind, Name) ProjectPath -> LoginEndpoints -> TotalMap (DeclKind, Name) ProjectPath
    withEndpoint m le = case exportModule DeclLoginRole (loginExport le.spec) m of
      Found mo => foldl (\acc, dp => case mkName dp.declName.name.userNameText of
                                       IsName n => insertWithMap (\_, old => old) (programKey dp.declKind n) mo acc
                                       EmptyName => acc) m (endpointPaths le)
      Missing => m
    -- The programs a login role's endpoints serve that no module exports and that stand in another module than the
    -- login role's (withEndpoint placed them in the module of an earlier login role serving them): the login role's
    -- module would import each from there, an import the author's source does not have, and the two generated modules
    -- could import each other and fail to load. Each is refused (ServedAcrossModules); a program served by the login
    -- roles of one module alone adds no import.
    acrossModules : TotalMap (DeclKind, Name) ProjectPath -> TotalMap (DeclKind, Name) ProjectPath -> LoginEndpoints -> List DeclPath
    acrossModules byBase byKey le = case exportModule DeclLoginRole (loginExport le.spec) byBase of
      Found mo => filter (\dp => case exportModule dp.declKind dp.declName.name.userNameText byBase of
                                   Found _ => False
                                   Missing => case exportModule dp.declKind dp.declName.name.userNameText byKey of
                                     Found placed => placed /= mo
                                     Missing => False) (endpointPaths le)
      Missing => []
    -- The manifests of the flows a module exports, each named by the flow's export (Den.Emit).
    manifestsIn : ProjectPath -> List (Served ev) -> Outcome (List TsDecl)
    manifestsIn mo ss =
      case concatMap (\fm => case flowExport fm of { Found e => if e.modulePath == mo then [(e, fm)] else []; Missing => [] }) den of
        [] => Done []
        inMo => mapOutcome concat $ gatherAll (\(e, fm) => manifestDecl ss e.exportName fm) inMo
    -- A module's login roles' endpoints exports (Emit.Mcp), each login role's beside its value, importing any program defined in
    -- another generated module by its relative ESM specifier.
    endpointsIn : TotalMap (DeclKind, Name) ProjectPath -> ProjectPath -> List TsName -> List LoginSpec -> Outcome (List TsDecl)
    endpointsIn byKey mo taken ls =
      let moduleOf = \dp : DeclPath => exportModule dp.declKind dp.declName.name.userNameText byKey
          loginNames = map loginExport ls
          mine = map (\e => MkLoginEndpointBundle e.spec e.http e.mcp)
                     (filter (\e => elem (loginExport e.spec) loginNames) lw.endpoints) in
      moduleEndpoints (CrossModulePrograms mo moduleOf taken) (\p => not (isNil (wakes p))) mine
    -- The types, the values, the flows' manifests and the endpoints read the served programs and login roles alone and
    -- are emitted side by side, each refusal of any answered.
    pair : TotalMap (DeclKind, Name) ProjectPath -> (ProjectPath, (List (Served ev), List LoginSpec)) -> Outcome (ProjectPath, ModulePair)
    pair byKey (mo, (ss, ls)) =
      andThen (both (moduleTypes (map (.spec) ss) ls) (both (servedValues ss ls) (manifestsIn mo ss))) $ \(types, (values, flows)) =>
        let taken = boundNames (types ++ values ++ flows) in
        andThen (endpointsIn byKey mo taken ls) $ \eps =>
          mapOutcome (\ds => let m = MkTsModule ds in (mo, MkModulePair (printTs Js m) (printTs Dts m))) (mergeDecls [types, values, eps, flows])

-- A construct this engine does not compute yet, refused at one path of the description.
notYet : JsonPath -> Unimplemented -> Refusal
notYet path construct = MkRefusal (InDescription path) (NotImplemented construct)

refuseNotYet : JsonPath -> Unimplemented -> Outcome a
refuseNotYet path construct = Refused (MkNonEmpty (notYet path construct) [])

-- An installation's publication pins: the text of `publications/<root>.json`, or none for an installation that publishes
-- nothing.
data PublicationPins : Type where
  PinsText       : String -> PublicationPins
  NoPublications : PublicationPins

-- What one installation generates, under its checked root: its schema modules' pairs, its admin module's text, its
-- documents (each rendered once) and its publication pins.
record Emitted where
  constructor MkEmitted
  root      : RootName
  modules   : TotalMap ProjectPath ModulePair
  admin     : String
  clients   : TotalMap (IdentName, IdentName) ClientModule
  documents : TotalMap DocumentKey String
  publications : PublicationPins

-- The browser-safe HTTP clients, by installation root and login (`clients/<root>/<login>.client.g.ts`), emitted for
-- every login declaring at least one HTTP route.
clientsOf : RootName -> Lowered -> Outcome (TotalMap (IdentName, IdentName) ClientModule)
clientsOf root lw = mapOutcome (mapFromList . concat) (gatherAll one lw.endpoints)
  where
    one : LoginEndpoints -> Outcome (List ((IdentName, IdentName), ClientModule))
    one e = mapOutcome (map (\m => ((root, e.spec.login.declared), m))) (clientModule e.spec e.http)

-- The documents, by file: each login's OpenAPI document (`openapi/<root>/<login>.json`), from its HTTP endpoints'
-- routes, and its MCP catalogue (`mcp/<root>/<login>.json`), from its MCP endpoints (a login with none of either has
-- no such document), rendered once via `documentText` so `Answer` and `buildReportText` share one string binding.
documentsOf : RootName -> Lowered -> Outcome (TotalMap DocumentKey String)
documentsOf root lw = mapOutcome (mapFromList . concat) (gatherAll document lw.endpoints)
  where
    document : LoginEndpoints -> Outcome (List (DocumentKey, String))
    document e =
      mapOutcome (\ds => map (\d => (MkDocumentKey OpenApi root e.spec.login.declared, documentText d)) ds
                       ++ map (\d => (MkDocumentKey Mcp root e.spec.login.declared, documentText d)) (mcpCatalogue e.spec e.mcp))
        (openApiDocument e.spec e.spec.login.contractId e.http)

-- Every export's value is accounted for: each `g.loginRole` in `lw.logins`, each program served by at least one
-- `g.loginRole` emitted in its module, each program served exclusively by `g.psqlLogin` principals intentionally
-- omitted from JS/TS module emission (a psql login carries no runtime login role binding), and each definition-only
-- helper query inlined into its readers. Any other exported program is refused at its declaration.
exportsComputed : CheckedInstallation -> Lowered -> Outcome ()
exportsComputed c lw = mapOutcome (const ()) (gatherAll (computed (installationSchema c)) (exports (installationSchema c)))
  where
    s : CheckedSchema
    s = installationSchema c
    loginRoles : TotalMap UserName (List1 String)
    loginRoles = loginRoleIndex lw.logins
    psqlRoles : TotalMap UserName ()
    psqlRoles =
      foldl (\m, l => foldl (\acc, p => insertMap (declName (envOf s) p).name () acc) m (neToList (psqlLoginPrincipals s l)))
            emptyMap (declarations (envOf s) KPsqlLogin)
    emitted : TotalMap DeclPath ()
    emitted = foldl (\m, p => case programForRoles loginRoles p of
                                Found _ => insertMap p.programPath () m
                                Missing => m) emptyMap lw.programs
    psqlServed : TotalMap DeclPath ()
    psqlServed = foldl (\m, p => case programForRoles psqlRoles p of
                                   Found _ => insertMap p.programPath () m
                                   Missing => m) emptyMap lw.programs
    servedQueries : List DeclPath
    servedQueries =
      concatMap (\p => concatMap (\t => case t of { ReadsQuery q => [declPath (envOf s) q]; _ => [] }) (principalReads s p))
                (declarations (envOf s) KPrincipal)
    inlinedQueries : List DeclPath
    inlinedQueries = CP.queriesRead (admittedOf (installationLogical c))
    lowered : DeclPath -> Bool
    lowered path =
      if path.declKind == DeclLoginRole then any (\l => identUser l.login.declared == path.declName.name) lw.logins
      else if path.declKind == DeclQuery && elem path inlinedQueries && not (elem path servedQueries) then True
      else not (isProgram path.declKind) || memberMap path emitted || memberMap path psqlServed
    computed : (sc : CheckedSchema) -> CheckedExport sc -> Outcome ()
    computed sc x = let (_ ** d) = x.decl
                        path = declPath (envOf sc) d in
      if lowered path then Done () else refuseNotYet (declAt (envOf sc) d) (LoweringExport path)

-- The committed snapshots of a history: each chain's current folder (Compile.Cli's historyOf reads the chain and
-- proves its folders adjacent; the previous folder is never derived from the current one).
snapshotsOf : History Chain -> History Snapshot
snapshotsOf = map chainCurrent

-- One installation as the bundle checked it: the request's installation, its committed history and its one check.
record Checked where
  constructor MkChecked
  installation : Installation
  history : History Chain
  checked : CheckedInstallation
  ||| The post-`expandFlows` description (carrying every den flow's lowered relations, enumerations, constraints and
  ||| programs while keeping each layer's name, bases and `pgSchemas` layout), used by schema-move detection and
  ||| conflict analysis while `installation.input.description` stays the canonical author description stored in snapshots.
  expandedDesc : SemanticDesc
  ||| Each den flow's programs, by the declarations its lowering added (Den.Lower.Programs.expandFlows): what the
  ||| emitter writes each flow's manifest from.
  den : List FlowManifest
  ||| Where each node den's lowering added came from: every refusal of the installation, its check's and its lowering's,
  ||| stands at the author's node through it (fromOrigin).
  origin : Origin

-- A refusal of an expanded description where its author wrote it: a node den's lowering inserted stands at the flow it
-- lowers (Den.Lower.Programs.originOf); every other node is its own.
fromOrigin : Origin -> Outcome a -> Outcome a
fromOrigin o (Refused rs) = Refused (neMap author rs)
  where
    author : Refusal -> Refusal
    author r = case r.at of
      InPlace p => { at := InPlace (renumbered o p) } r
      InDescription p => { at := InDescription (originOf o p) } r
      _ => r
fromOrigin _ other = other

-- The programs den's lowering inserted whose arms belong to den's closed vocabulary (excluding commit-through
-- programs carrying their app update program's author-named expected conflicts).
denNodesOf : Origin -> DenNodes
denNodesOf = denNodesOfOrigin

-- The installation's description with its den flows lowered (expandFlows: each flow's relations, constraints and
-- programs added beside the author's), checked: refusals of a node the lowering added stand at its flow, and the
-- flows' programs are kept for the emitter. Checking follows expansion alone (`andThen`), since checkInstallation
-- reads relations alone and expects every request source and target already lowered. The expanded description is
-- checked unspanned: its nodes are not the author's, and every refusal is carried back to an author's node
-- (fromOrigin) and answered by the request's spans.
expandedOf : (0 pg : Pg19Assumed) -> History Codebook -> Installation
          -> Outcome (CheckedInstallation, SemanticDesc, List FlowManifest, Origin)
expandedOf pg h i =
  andThen (expandFlows i.input.description) (\e =>
    mapOutcome (\c => (c, e.description, e.den, e.origin))
      (fromOrigin e.origin (checkInstallation pg h (denNodesOf e.origin) (unspanned e.description i.input.emit))))

-- The installation's one check (expandedOf), under the codebook its history holds, with that history. A history that
-- does not read hides none of the description's refusals: the check runs beside it, under no codes, and both are
-- answered.
checkedOf : (0 pg : Pg19Assumed) -> Installation -> Outcome Checked
checkedOf pg i = case historyOf i of
  Done h => mapOutcome (\(c, ed, den, o) => MkChecked i h c ed den o) (expandedOf pg (map (snapshotCodebook . chainCurrent) h) i)
  unread => mapOutcome (\(_, (c, ed, den, o)) => MkChecked i Fresh c ed den o) (both unread (expandedOf pg Fresh i))

-- An installation's position in the bundle's one apply order (Migrate.Coordinated.applyOrder over the bundle's import
-- contracts, publisher before consumer), which its admin module states and `grizzle migrate` applies the folders in.
-- The bundle's check refuses installations reading each other, so a cycle here is the engine's fault.
positionOf : CheckedBundle -> RootName -> Outcome Nat
positionOf b root =
  let localRoots = map fst (bundleMembers b)
      edges = concatMap (\k => if elem (contractPublisher k) localRoots && elem (contractConsumer k) localRoots
                                 then [(contractPublisher k, contractConsumer k)] else []) (bundleContracts b) in
  case applyOrder localRoots edges of
    Grizzle.Base.Collections.Ordered rs => at 0 rs
    Cyclic _ => Internal (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
  where
    at : Nat -> List RootName -> Outcome Nat
    at _ [] = Internal (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
    at n (r :: rs) = if r == root then Done n else at (S n) rs

-- The schemas the owner fence admits for a bundle (Emit.Admin.ownSchemas of every installation in the bundle, which
-- `grizzle migrate` applies together in one transaction): the installer that runs that transaction owns them all, and
-- nothing outside the bundle (GZ0924).
fenceOf : CheckedBundle -> Outcome (List1 SqlIdent)
fenceOf b =
  andThen (gatherAll (ownSchemas . installationSchema . snd) (bundleMembers b)) (\ls =>
    case concatMap forget ls of
      [] => Internal (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
      (x :: xs) => Done (x ::: xs))

-- One publication's pin entry, by its layer-qualified name (whose order, schema then name, is its dotted text's: every
-- name's characters follow '.'): its definition digest, its name and its relation's.
pinEntry : (s : CheckedSchema) -> Decl (envOf s) KPublication -> (QualName, Json)
pinEntry s p =
  let dotted = \q : QualName => q.schema.schemaText ++ "." ++ q.name.userNameText
      name = declName (envOf s) p in
  (name, JObject [ ("definition", JString (digestHex (publicationDefinition s p)))
                 , ("publication", JString (dotted name))
                 , ("relation", JString (dotted (declName (envOf s) (publicationRelation s p)))) ])

-- An installation's publication pins, the text of `publications/<root>.json` (Answer's publications, keyed by its root;
-- none for an installation that publishes nothing): each publication by its layer-qualified name, ascending, with the
-- relation it projects and its definition digest (Check.Catalogue.publicationDefinition), exactly the pin an importer
-- states and GZ1110 compares, so an importer copies it from this file.
pinsOf : CheckedInstallation -> PublicationPins
pinsOf c =
  let s = installationSchema c
      e = envOf s
      entries = sortBy (\a, b => compare (fst a) (fst b)) (map (pinEntry s) (declarations (envOf s) KPublication)) in
  case entries of
    [] => NoPublications
    _ :: _ =>
      PinsText (printJson (JObject [ ("format", JString "grizzle.publications")
                                   , ("publications", JArray (map snd entries))
                                   , ("root", JString (identNameText (schemaRoot e)))
                                   , ("version", JInt 1) ]) ++ "\n")

-- The post-`expandFlows` description of a committed snapshot (carrying den-flow relations/enumerations so physical
-- PostgreSQL schema names remap cleanly back to their declaring logical layers).
expandedDescOf : Snapshot -> SemanticDesc
expandedDescOf s = case expandFlows (snapshotDesc s) of
  Done e => e.description
  _ => snapshotDesc s

-- Index planning history carried from a committed snapshot chain: fresh compiles stay stateless; installed
-- snapshots preserve prior column-order permutations and, outside `--contract`, reuse wider prior B-tree indexes.
indexHistoryOf : Bool -> History Chain -> IndexHistory
indexHistoryOf _ Fresh = FreshIndexes
indexHistoryOf True (Installed ch) = let s = chainCurrent ch in PreserveOrder (snapshotPriorIndexesWith (expandedDescOf s) s)
indexHistoryOf False (Installed ch) = let s = chainCurrent ch in ReuseWider (snapshotPriorIndexesWith (expandedDescOf s) s)

-- Installed sum cell layouts carried from a committed snapshot chain: fresh compiles hold none; installed snapshots
-- preserve each installed sum's cell composite and slot assignments so adding arms stays online.
sumHistoryOf : History Chain -> QualName -> Lookup PriorSumLayout
sumHistoryOf Fresh = \_ => Missing
sumHistoryOf (Installed ch) = let s = chainCurrent ch in snapshotPriorSumsWith (expandedDescOf s) s

priorSumsForBundle : List Checked -> RootName -> QualName -> Lookup PriorSumLayout
priorSumsForBundle ks =
  let byRoot = mapFromList (map (\k => (schemaRoot (envOf (installationSchema k.checked)), sumHistoryOf k.history)) ks) in
  \r, q => case lookupMap r byRoot of
    Found f => f q
    Missing => Missing

-- One installation's generated outputs, from its one check: the lowering, then the emitted modules, the admin module
-- (its position in the bundle's apply order and its owner fence read off the bundle), the documents and every export's value, each decided on
-- its own so every refusal is answered together.
generatedOf : (RootName -> QualName -> Lookup PriorSumLayout) -> CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, Emitted)
generatedOf priorSumsFor b ks (MkChecked i hist c _ den origin) =
  let root = schemaRoot (envOf (installationSchema c))
      idxHist = indexHistoryOf False hist in
  -- every refusal of a node den added (a lowering's, an emitter's) stands at its flow, as a check's does
  fromOrigin origin (andThen (both (loweredOfWithHistory idxHist priorSumsFor i.installer i.advice ks c) (wakesOf (installationLogical c) den)) (\((pub, lw), wakes) =>
  mapOutcome (\(ms, (admin, (cls, (docs, ())))) => (pub, MkEmitted root ms admin cls docs (pinsOf c)))
    (both (modulesOf (i.input.emit.exports ++ eraseExports (layerList i.input.description) i.input.emit.exports) den wakes lw)
          (both (mapOutcome (\(n, own) => adminText root n own lw.extensions lw.migrationLocks) (both (positionOf b root) (fenceOf b))) (both (clientsOf root lw) (both (documentsOf root lw) (exportsComputed c lw)))))))

-- A draft's answer: its folder's files by name, the snapshot after it, and its exported `grizzle.interface` v1 record
-- whenever the installation publishes at least one publication.
changeOf : {0 prior : History Snapshot} -> {0 goal : Grizzle.Migrate.Draft.Target lockEv}
        -> (QualName -> Lookup PriorSumLayout) -> CheckedInstallation -> PublisherPlans -> Draft prior goal -> Outcome Change
changeOf _ _ _ Unchanged = Done Unchanged
changeOf priorSums ci plans (Restamped next) =
  mapOutcome (\mcat => Folder emptyMap (snapshotJson next) (maybe NoExports (Exports . encodeExternalCatalog) mcat))
    (buildExternalCatalog priorSums (snapshotGeneration next).ordinal (snapshotGeneration next).contract ci plans)
changeOf priorSums ci plans d@(Drafted _ _ next) =
  mapOutcome (\mcat => Folder (mapFromList (map (\f => (folderFileName f, folderFileText f)) (draftFiles d)))
                         (snapshotJson next) (maybe NoExports (Exports . encodeExternalCatalog) mcat))
    (buildExternalCatalog priorSums (snapshotGeneration next).ordinal (snapshotGeneration next).contract ci plans)

-- An installation's committed snapshot's description checked again under its own codebook, its flows expanded as the
-- request's are: the generation still serving, read from the committed folder's own snapshot, never from the request.
-- A refusal of the committed snapshot stands at the snapshot's description, never at a path of the current request's.
recheck : (0 pg : Pg19Assumed) -> Snapshot -> Outcome CheckedInstallation
recheck pg s = case expandFlows (snapshotDesc s) `andThen` (\e => checkInstallation pg (Installed (snapshotCodebook s)) (denNodesOf e.origin) (unspanned e.description (MkEmitMap []))) of
  Done c => Done c
  Refused _ => Refused (MkNonEmpty (MkRefusal (InSnapshot [AtKey "description"]) (SnapshotUnreadable "a description this compiler checks, to plan the generation still serving")) [])
  Internal ice => Internal ice

-- The contracts a generation keeps beside its own, given whether contraction was requested (`--contract`), the
-- installation's declared retirement, the recorded lock plans of earlier accepted generations, and the target's lock
-- plan (Migrate.Draft.windowOf / Migrate.Draft.survivingForBreaking). A stale retirement entry never runs
-- `survivingForBreaking` (`checkAcross`).
retainingOf : {cat : Catalogue} -> (contract : Bool) -> RetireDeclaration -> SemanticDesc -> List (DbObject ev) -> MigrationAuth
           -> TotalMap Digest RecordedGeneration -> RobustPlan cat
           -> History Snapshot -> InstallationContract -> List InstallationContract
retainingOf _ (RetiresPredecessor _) _ _ _ _ _ Fresh _ = []
retainingOf contract (RetiresPredecessor d) targetDesc targetObjs auth recorded locks (Installed s) bundle =
  if d /= (snapshotGeneration s).ordinal
       || not (null (schemaMoveConflicts s targetDesc (snapshotObjects s)))
       || not (null (columnRenameConflicts s targetObjs auth (snapshotObjects s)))
    then []
    else survivingForBreaking recorded locks contract s bundle
retainingOf contract NoRetirement _ _ _ _ _ prev bundle = windowOf contract prev bundle

-- Each refusal at the object holding its path in the description the request carried (the installation's
-- locateNodes, Desc.Encode.sourceNodes over the original canonical value): one walk for all of an installation's
-- refusals. A path naming nothing of the description, or a count of answers other than the paths', is an ICE.
locate : Installation -> NonEmpty Described -> Either Ice (NonEmpty Located)
locate i (MkNonEmpty r rs) = do
  (l, after) <- one r (i.locateNodes (map (.path) (r :: rs)))
  (ls, rest) <- many rs after
  case rest of
    [] => Right (MkNonEmpty l ls)
    _  => Left (MkIce InCompilePipeline (LengthsDiffer PairSourceNodes WholeInstallation))
  where
    one : Described -> List (Lookup Nat) -> Either Ice (Located, List (Lookup Nat))
    one d (Found n :: ns) = Right (MkLocated (AtNode (installationRoot i) n) d.refusal, ns)
    one d (Missing :: _)  =
      Left (MkIce InCompilePipeline (Unproduced ShapeRefusalOutside (SubjectNode d.path)))
    one _ []              = Left (MkIce InCompilePipeline (LengthsDiffer PairSourceNodes WholeInstallation))
    many : List Described -> List (Lookup Nat) -> Either Ice (List Located, List (Lookup Nat))
    many []        ns = Right ([], ns)
    many (y :: ys) ns = do
      (l, after) <- one y ns
      (ls, rest) <- many ys after
      Right (l :: ls, rest)

-- Each refusal where it stands, in order: one of the description at its node (locate, one walk for all of them), one of
-- the installation's committed snapshot at its path there, one of the request's authorization at its path there. A
-- refusal of a declaration of an Idris program stands nowhere in a request: an internal error.
locatedIn : Installation -> NonEmpty Refusal -> Either Ice (NonEmpty Located)
locatedIn i (MkNonEmpty r rs) = do
  located <- case concatMap descriptionOf (r :: rs) of
    []        => Right []
    (d :: ds) => map (\(MkNonEmpty l ls) => l :: ls) (locate i (MkNonEmpty d ds))
  (first, after) <- one r located
  (others, rest) <- many rs after
  case rest of
    [] => Right (MkNonEmpty first others)
    _  => Left (MkIce InCompilePipeline (LengthsDiffer PairLocatedRefusals WholeInstallation))
  where
    one : Refusal -> List Located -> Either Ice (Located, List Located)
    one x ls = case x.at of
      InDescription _ => case ls of
        (l :: more) => Right (l, more)
        []          => Left (MkIce InCompilePipeline (LengthsDiffer PairLocatedRefusals WholeInstallation))
      InPlace p => Right (MkLocated (AtNode (installationRoot i) (placedNode p)) x, ls)
      InSnapshot p    => Right (MkLocated (AtSnapshot (installationRoot i) p) x, ls)
      InAuthorization p => Right (MkLocated (AtAuthorization p) x, ls)
      InSource p => Right (MkLocated (AtSource p) x, ls)
      InDeclaration p => Left (MkIce InCompilePipeline (Unproduced ShapeDeclarationRefusal (SubjectDecl p)))
    many : List Refusal -> List Located -> Either Ice (List Located, List Located)
    many []        ls = Right ([], ls)
    many (y :: ys) ls = do
      (l, after) <- one y ls
      (more, rest) <- many ys after
      Right (l :: more, rest)

-- What a pass over the request's installations decided: the refusals of those it refused, each where it stands with
-- the installation that made it, and what the others gave, which alone a later pass reads. An installation a pass
-- refused is in no later pass, so its refusals stop its own later passes and no other installation's.
record Sorted a where
  constructor MkSorted
  refusals : List (Installation, Located)
  kept : List a

-- Every subject's outcome, in order: each refusal located in its installation, each value kept.
sortAll : (x -> Installation) -> (x -> Outcome a) -> List x -> Either Ice (Sorted (x, a))
sortAll _ _ [] = Right (MkSorted [] [])
sortAll inst f (x :: xs) = do
  MkSorted ls ks <- sortAll inst f xs
  case f x of
    Done a => Right (MkSorted ls ((x, a) :: ks))
    Refused rs => map (\(MkNonEmpty l more) => MkSorted (map (MkPair (inst x)) (l :: more) ++ ls) ks) (locatedIn (inst x) rs)
    Internal ice => Left ice

-- Every installation's outcome, in the request's order: every refusal of every installation when any refuses, else each
-- one's value.
decideAll : (x -> Installation) -> (x -> Outcome a) -> NonEmpty x -> Either Ice (Either (NonEmpty Located) (NonEmpty (Installation, a)))
decideAll inst f xs = do
  MkSorted ls ks <- sortAll inst f (neToList xs)
  case (map snd ls, ks) of
    (l :: more, _) => Right (Left (MkNonEmpty l more))
    ([], (x, a) :: rest) => Right (Right (MkNonEmpty (inst x, a) (map (\(y, b) => (inst y, b)) rest)))
    ([], []) => Left (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))

-- Every refusal in the request's installation order (each installation's in the order its passes found them).
inRequestOrder : List Installation -> List (Installation, Located) -> List Located
inRequestOrder is ls = concatMap (\i => map snd (filter (\(j, _) => j.ordinal == i.ordinal) ls)) is

-- Each installation lowered once, in the bundle's apply order (publishers before their importers), under the bundle's
-- contracts and the installations lowered before it as their own lowerings left them (Lower.Publisher): no lowering
-- plans another installation, so each refusal stands in the answer of the installation that made it, at that
-- installation's node. When a publisher refuses on an unrelated read or write, `pubOf` still plans its publications
-- alone so every importer of it is planned and reports every refusal of its own in the same run (never silently
-- skipped behind the publisher's refusal); an importer is skipped only when its publisher's own publications failed.
lowerEach : CheckedBundle -> (x -> Installation) -> (x -> RootName) -> (x -> Outcome Publisher)
         -> (BundleImports -> x -> Outcome (Publisher, a)) -> List x -> Either Ice (Sorted (x, a))
lowerEach b inst rootOf pubOf f xs =
  let localRoots = map rootOf xs
      edges = concatMap (\k => if elem (contractPublisher k) localRoots && elem (contractConsumer k) localRoots
                                 then [(contractPublisher k, contractConsumer k)] else []) (bundleContracts b) in
  case applyOrder localRoots edges of
    Cyclic _ => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
    Grizzle.Base.Collections.Ordered order => do
      (refusals, done) <- walk order [] [] emptyMap
      Right (MkSorted refusals (concatMap (\x => case lookupMap (rootOf x) done of
                                                   Found a => [(x, a)]
                                                   Missing => []) xs))
  where
    localRoots' : List RootName
    localRoots' = map rootOf xs
    publishers : RootName -> List RootName
    publishers r = filter (\p => elem p localRoots') (map contractPublisher (filter (\k => contractConsumer k == r) (bundleContracts b)))
    walk : List RootName -> List (RootName, Publisher) -> List (Installation, Located) -> TotalMap RootName a
        -> Either Ice (List (Installation, Located), TotalMap RootName a)
    walk [] _ refused done = Right (refused, done)
    walk (r :: rs) lowered refused done = case findFirst (\x => rootOf x == r) xs of
      Missing => walk rs lowered refused done
      Found x =>
        if any (\p => not (any (\(q, _) => q == p) lowered)) (publishers r) then walk rs lowered refused done
        else case f (MkBundleImports (bundleContracts b) (bundleReferences b) (map fst (bundleMembers b)) lowered (bundleExternals b)) x of
          Done (pub, a) => walk rs ((r, pub) :: lowered) refused (insertMap r a done)
          Refused rs' => do
            MkNonEmpty l ls <- locatedIn (inst x) rs'
            let lowered' = case pubOf x of
                             Done pub => (r, pub) :: lowered
                             _ => lowered
            walk rs lowered' (refused ++ map (MkPair (inst x)) (l :: ls)) done
          Internal ice => Left ice

-- An installation's root, as its check declared it.
checkedRoot : Checked -> RootName
checkedRoot k = schemaRoot (envOf (installationSchema k.checked))

-- The installations each of an installation's imports reads, by their roots.
publishersOf : Checked -> List RootName
publishersOf k =
  let s = installationSchema k.checked in
  concatMap (\r => case definition s r of
                     ImportedFrom src => [src.installation]
                     _ => []) (declarations (envOf s) KRelation)

-- The installations left once every one importing, at any depth, an installation `gone` holds is dropped: an import's
-- contract reads its publisher's checked catalogue and an importer's lowering its publisher's lowering, which an
-- installation refused before them has none of. Each round drops one installation or ends, so as many rounds as
-- installations reach them all.
importersDropped : (RootName -> Bool) -> List Checked -> List Checked
importersDropped gone ks = go (length ks) gone ks
  where
    go : Nat -> (RootName -> Bool) -> List Checked -> List Checked
    go Z _ left = left
    go (S n) g left = case partition (\k => any g (publishersOf k)) left of
      ([], kept) => kept
      (dropped, kept) => go n (\p => g p || any (\k => checkedRoot k == p) dropped) kept

-- Each bundle refusal at the installation it names: a root the request does not hold is an internal error.
bundleLocated : List Checked -> List BundleRefusal -> Either Ice (List (Installation, Located))
bundleLocated ks rs = map concat (traverse at rs)
  where
    at : BundleRefusal -> Either Ice (List (Installation, Located))
    at x = case filter (\k => checkedRoot k == x.installation) ks of
      k :: _ => map (\(MkNonEmpty l ls) => map (MkPair k.installation) (l :: ls)) (locatedIn k.installation (MkNonEmpty x.refusal []))
      [] => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))

-- The installations the bundle check admits, checked together, or none.
data BundleStage : Type where
  NoneBundled : BundleStage
  BundledOf : NonEmpty Checked -> CheckedBundle -> BundleStage

-- The checked installations checked together (Check.Published.checkBundle: each import against its publisher's
-- publication, GZ1101-GZ1110): each installation a bundle refusal names is dropped with its importers, every refusal
-- kept, and the rest checked together again (their imports resolved against publishers still there, so they bundle).
-- Each round drops one installation or ends, so one more round than installations reaches the end.
bundleStage : Nat -> List ExternalCatalog -> List Checked -> Either Ice (List (Installation, Located), BundleStage)
bundleStage _ _ [] = Right ([], NoneBundled)
bundleStage Z _ (_ :: _) = Left (MkIce InCompilePipeline (FuelRanOut FuelDerivedDepth))
bundleStage (S n) exts (k :: ks) = case checkBundleWithExternal exts (neMap (.checked) (MkNonEmpty k ks)) of
  Bundled b => Right ([], BundledOf (MkNonEmpty k ks) b)
  BundleIce ice => Left ice
  BundleRefused rs => do
    here <- bundleLocated (k :: ks) (neToList rs)
    let named = map (.installation) (neToList rs)
    (more, stage) <- bundleStage n exts (importersDropped (\p => elem p named) (filter (\c => not (elem (checkedRoot c) named)) (k :: ks)))
    Right (here ++ more, stage)

-- Every installation checked once, under the codebook its own history holds (checkedOf), and the installations whose
-- own checks pass checked together beside `externals` (bundleStage), less every importer of one that refused: the
-- refusals of both passes, and the installations the bundle admits.
checkedStage : (0 pg : Pg19Assumed) -> List ExternalCatalog -> NonEmpty Installation -> Either Ice (List (Installation, Located), BundleStage)
checkedStage pg exts is = do
  MkSorted checkRefusals checks <- sortAll id (checkedOf pg) (neToList is)
  let refused = filter (\i => not (any (\(j, _) => j.ordinal == i.ordinal) checks)) (neToList is)
      gone = \p => any (\i => (installationRoot i).text == identNameText p) refused
  (bundleRefusals, stage) <- bundleStage (S (length (neToList is))) exts (importersDropped gone (map snd checks))
  Right (checkRefusals ++ bundleRefusals, stage)

-- What a request decides through its lowering: every refusal of every installation and every pass, or, none refused,
-- every installation's lowering under the request's whole bundle.
data Through : Type -> Type where
  RefusedThrough : NonEmpty Located -> Through a
  AllThrough : CheckedBundle -> NonEmpty (Installation, a) -> Through a

-- Every installation checked, the installations whose own checks pass checked together (checkedStage), and each
-- installation the bundle admits lowered by `f` (lowerEach). A refusal of one installation or one pass hides no other
-- installation's: only an installation's own later passes (and its importers') read what a refused pass would have
-- given, so only they are skipped. Every refusal is answered in the request's installation order.
throughAll : (0 pg : Pg19Assumed) -> List ExternalCatalog -> NonEmpty Installation
          -> ((RootName -> QualName -> Lookup PriorSumLayout) -> CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, a))
          -> Either Ice (Through a)
throughAll pg exts is f = do
  (checkRefusals, stage) <- checkedStage pg exts is
  MkSorted lowerRefusals lowered <- case stage of
    NoneBundled => Right (MkSorted [] [])
    BundledOf ks b =>
      let priorSumsFor = priorSumsForBundle (neToList ks) in
      lowerEach b (.installation) checkedRoot (publisherOnly . (.checked)) (f priorSumsFor b) (neToList ks)
  case (inRequestOrder (neToList is) (checkRefusals ++ lowerRefusals), stage, lowered) of
    (l :: ls, _, _) => Right (RefusedThrough (MkNonEmpty l ls))
    ([], BundledOf _ b, (k, a) :: more) => Right (AllThrough b (MkNonEmpty (k.installation, a) (map (\(k', a') => (k'.installation, a')) more)))
    ([], _, _) => Left (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))

-- The bundle's canonical input digest (`packages/text/src/protocol.ts` `bundleDigest` / `bundleDigestWithExternal`):
-- framed SHA-256 over the compiler's source identity (`eid`), the bundle's installations ascending by root, and (when
-- non-empty) a `"externalCatalogs"` frame followed by each external catalog's root and canonical text SHA-256.
-- Streaming framed SHA-256 over bundle inputs: zero List Bits8 allocation and zero printJson on large histories.
bundleDigestStreaming : String -> List (String, AdviceMode, InstallerPrivilege, String, String, HistoryBytes)
                     -> List (String, String) -> Digest
bundleDigestStreaming eid xs exts =
  let c0 = sha256FeedFrameUtf8 sha256Init eid
      c1 = foldl (\c, (r, a, ins, d, e, h) =>
             let ca = sha256FeedFrameUtf8 (sha256FeedFrameUtf8 (sha256FeedFrameUtf8 (sha256FeedFrameUtf8 (sha256FeedFrameUtf8 c r) (adviceModeText a)) (installerText ins)) d) e in
             case h of
               HistoryText s => sha256FeedFrameUtf8 ca s
               HistorySlice buf off len => sha256FeedFrameSlice ca buf off len) c0 xs
      c2 = case exts of
             [] => c1
             _ => foldl (\c, (r, t) => sha256FeedFrameDigest (sha256FeedFrameUtf8 c r) (sha256Utf8 t))
                    (sha256FeedFrameUtf8 c1 "externalCatalogs") exts in
  sha256Final c2

export
bundleDigestForExternal : String -> List (String, AdviceMode, InstallerPrivilege, String, String, String)
                       -> List (String, String) -> Digest
bundleDigestForExternal eid xs exts =
  bundleDigestStreaming eid (map (\(r, a, ins, d, e, h) => (r, a, ins, d, e, HistoryText h)) xs) exts

export
bundleDigestFor : String -> List (String, AdviceMode, InstallerPrivilege, String, String, String) -> Digest
bundleDigestFor eid xs = bundleDigestForExternal eid xs []

bundleDigest : NonEmpty Installation -> List ExternalCatalogEntry -> Digest
bundleDigest is exts =
  bundleDigestStreaming engineIdentity
    (map (\i => ((installationRoot i).text, i.advice, i.installer, i.descriptionText, i.emitText, i.historyBytes)) (neToList is))
    (map (\e => (identNameText e.catalog.root, e.text)) exts)

-- Canonical JSON text of `reports/<root>/build.json` (`grizzle.build` v1): the compiler identity (`engine`), bundle
-- input digest (`bundle`), and exact SHA-256 of every generated output the compiler produced for `e.root`, hashed from
-- the exact string binding written to `Outputs` and read by `grizzle ready` / `grizzle migrate` with zero second derivation.
buildReportText : Digest -> Emitted -> String
buildReportText bundle e =
  let hash : String -> Json
      hash t = JString (digestHex (sha256Utf8 t))
      modJson : (ProjectPath, ModulePair) -> Json
      modJson (m, MkModulePair js dts) =
        JObject [("dts", hash dts), ("js", hash js), ("module", JString m.text)]
      clientEntry : ((IdentName, IdentName), ClientModule) -> Json
      clientEntry ((_, l), c) =
        JObject [("login", JString (identNameText l)), ("sha256", hash c.source)]
      docEntry : (DocumentKey, String) -> Json
      docEntry (MkDocumentKey k _ n, t) =
        JObject [ ("kind", JString (documentKindName k))
                , ("name", JString (identNameText n))
                , ("sha256", hash t) ]
      pubJson : Json
      pubJson = case e.publications of
        NoPublications => JObject [("kind", JString "none")]
        PinsText t => JObject [("kind", JString "present"), ("sha256", hash t)] in
  printJson (JObject
    [ ("admin", hash e.admin)
    , ("bundle", JString (digestHex bundle))
    , ("clients", JArray (map clientEntry (mapToList e.clients)))
    , ("documents", JArray (map docEntry (mapToList e.documents)))
    , ("engine", JString engineIdentity)
    , ("format", JString "grizzle.build")
    , ("modules", JArray (map modJson (mapToList e.modules)))
    , ("publications", pubJson)
    , ("root", JString (identNameText e.root))
    , ("version", JInt 1) ]) ++ "\n"

-- Every installation's outputs, merged into the run's. A schema module two installations export is refused at the
-- second's description (SchemaModuleShared, GZ1015): a generated module is one installation's. Every other output is
-- keyed by its installation's root, so it is the run's once by construction; one met twice is an internal error.
outputsOf : Digest -> NonEmpty (Installation, Emitted) -> Either Ice (Either (NonEmpty Located) Outputs)
outputsOf bundle es = case shared (neToList es) emptyMap of
  x :: more => map Left (locatedAll x more)
  [] => map Right (foldlM add (MkOutputs emptyMap emptyMap emptyMap emptyMap emptyMap emptyMap) (neToList es))
  where
    -- Each schema module an installation exports that an earlier one exported, with the earlier's root.
    shared : List (Installation, Emitted) -> TotalMap ProjectPath Name -> List (Installation, Refusal)
    shared [] _ = []
    shared ((i, e) :: rest) owners =
      let mine = map fst (mapToList e.modules)
          clashes = concatMap (\m => case lookupMap m owners of
                      Found first => [(i, MkRefusal (InDescription []) (SchemaModuleShared m first (rootLayer i.input.description).name))]
                      Missing => []) mine
      in clashes ++ shared rest (foldl (\o, m => insertMap m (rootLayer i.input.description).name o) owners mine)
    locatedAll : (Installation, Refusal) -> List (Installation, Refusal) -> Either Ice (NonEmpty Located)
    locatedAll (i, r) more = do
      MkNonEmpty l ls <- locatedIn i (MkNonEmpty r [])
      rest <- traverse (\(j, x) => locatedIn j (MkNonEmpty x [])) more
      Right (MkNonEmpty l (ls ++ concatMap neToList rest))
    once : Ord k => TotalMap k v -> List (k, v) -> Either Ice (TotalMap k v)
    once m kvs = foldlM (\acc, (k, v) => if memberMap k acc
                                             then Left (MkIce InCompilePipeline (TwoWhereOne TwiceArtifact WholeInstallation))
                                             else Right (insertMap k v acc)) m kvs
    add : Outputs -> (Installation, Emitted) -> Either Ice Outputs
    add o (i, e) = do
      ms <- once o.modules (mapToList e.modules)
      cs <- once o.clients (mapToList e.clients)
      ds <- once o.documents (mapToList e.documents)
      as <- once o.admin [(e.root, e.admin)]
      rs <- once o.reports [((e.root, "build.json"), buildReportText bundle e)]
      ps <- once o.publications (case e.publications of { PinsText t => [(e.root, t)]; NoPublications => [] })
      Right (MkOutputs ms cs ds as rs ps)

-- One installation's part of the bundle's coordinated migration, before the committed bundle is read: its check, its
-- root and contract, the contracts it retains given whether contraction was requested, its already-lowered facts
-- (reused by `heldOf` when the committed snapshot matches, avoiding redundant re-check and re-lowering), and its
-- target once its committed plan is known (the objects its lowering and its cross-installation objects, Ddl.Published,
-- install).
record Prepared where
  constructor MkPrepared
  checked : Checked
  root : RootName
  contract : InstallationContract
  retaining : Bool -> List InstallationContract
  laws : List LawCheck
  derivedSources : List DerivedSource
  ownObjects : List (DbObject Grizzle.Lower.Locks.bundleEvidence)
  crossing : List (DbObject Grizzle.Lower.Locks.bundleEvidence)
  publisher : Publisher
  goal : Bool -> Committed -> List (DbObject Grizzle.Lower.Locks.bundleEvidence) -> List LawCheck -> List ForeignTableMove -> Target Grizzle.Lower.Locks.bundleEvidence

-- Each imported relation of `root` read by a law, mapped to its consumer law barrier view.
lawImportViewsOf : RootName -> List ImportContract -> TotalMap QualName QualIdent
lawImportViewsOf root contracts =
  mapFromList (concatMap (\k => if contractConsumer k == root
                                  then case contractLawView k of
                                         Just v => [(contractRelation k, v)]
                                         Nothing => []
                                  else []) contracts)

-- The laws no FOREIGN KEY checks that a checked installation holds, each as its check (Lower.LawCheck), its tables
-- spelled as the installation spells them under its codebook, any non-stored derived side expanded from its logical
-- definition, and any imported relation read through its consumer law barrier view.
lawsOf : RootName -> Codebook -> (QualName -> Lookup PriorSumLayout) -> List ImportContract -> CheckedInstallation -> Outcome (List LawCheck)
lawsOf root book priorSums contracts c =
  let ls = installationLogical c in
  andThen (baseRender (schemaOf ls) (sqlNamesOfEnv (envOf (schemaOf ls)) priorSums root book)) (\render => lawChecks ls render (lawImportViewsOf root contracts))

-- An installation's part prepared, from its one check and its one lowering under the current bundle: its target is the
-- objects its lowering installs (each write function under its own plan, carried to the bundle's evidence) and its
-- publications' and imports' objects, the catalogue and lock plan the lowering gives, the contracts its logins serve,
-- its description's digest and the project's plan-advice switch. A stale retirement declaration (`d /= committed`) or
-- a retirement declared on a fresh installation is refused in O(1) before lowering or `checkAcross`.
preparedOf : MigrationAuth -> (RootName -> QualName -> Lookup PriorSumLayout) -> CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, Prepared)
preparedOf auth priorSumsFor b ks k@(MkChecked i prev c expandedDesc _ origin) =
  case (prev, i.retires) of
    (Fresh, RetiresPredecessor d) => Refused (MkNonEmpty (MkRefusal (InDescription []) (RetireUnused d NoCommittedGeneration)) [])
    (Installed ch, RetiresPredecessor d) =>
      let n = (snapshotGeneration (chainCurrent ch)).ordinal in
      if d /= n
        then Refused (MkNonEmpty (MkRefusal (InDescription []) (RetireStale d n)) [])
        else lowerPrepared
    _ => lowerPrepared
  where
    lowerPrepared : Outcome (Publisher, Prepared)
    lowerPrepared =
      let root = schemaRoot (envOf (installationSchema c))
          idxHist = indexHistoryOf auth.contract prev
          priorSums = priorSumsFor root in
      -- every refusal of a node den added (a lowering's, a law check's) stands at its flow, as a check's and generate's do
      fromOrigin origin (andThen (lowerWithHistory idxHist priorSums i.installer i.advice c ks) (\lp =>
      andThen (lawsOf root (installationCodebook c) priorSums (bundleContracts b) c) (\laws =>
      andThen (publishedObjectsWithExternal priorSumsFor root c ks.bundleRoots (bundleMembers b) ks.externals (loweredDerivedSources lp) (bundleContracts b) (bundleReferences b)) (\crossing =>
      andThen (heldBy (map (carryObject (toBundle (loweredRobust lp))) (loweredObjects lp) ++ crossing) [] []) (\_ =>
      case map (\l => MkMember (catalogName l.login.name) l.login.contractId) (loweredLogins lp) of
        [] => refuseNotYet [] MigrationWithoutLoginContract
        m :: ms => case mkContract (m ::: ms) of
          RepeatedLogin n => refuseNotYet [] (LoginRepeated (catalogText n))
          ContractIs bundle =>
            let earlier = case (i.retires, prev) of
                  (RetiresPredecessor _, Installed ch) => chainRecorded ch
                  _ => emptyMap
                objects = map (carryObject (toBundle (loweredRobust lp))) (loweredObjects lp) ++ crossing
                retaining = \contract => retainingOf contract i.retires expandedDesc objects auth earlier (loweredRobust lp) (snapshotsOf prev) bundle
                pub = publisherOf c lp in
            Done (pub, MkPrepared k root bundle retaining laws (loweredDerivedSources lp) objects crossing pub
                   (\contract, committed, kept, held, fmoves =>
                      let keptNew = case kept of
                            [] => []
                            _ => let ownKeys = mapFromList (map (\o => (objKey o, ())) objects) in
                                 filter (\o => not (memberMap (objKey o) ownKeys)) kept in
                      MkTarget root i.input.description expandedDesc i.advice bundle (retaining contract) (objects ++ keptNew) (loweredCatalogue lp)
                        (loweredRobust lp) committed (installationCodebook c) laws held fmoves)))))))

-- The generation an installation advances to when its draft writes, sealed from the current checked bundle
-- (Migrate.Installation.sealedGeneration: its publications and reads are that bundle's grants of it): its first (a
-- fresh one) or the one after its committed snapshot's, serving its contract.
successorOf : CheckedBundle -> Prepared -> Either Ice Generation
successorOf b p =
  let pred = case p.checked.history of
        Fresh => Initial p.root
        Installed h => Following (MkVersion p.root (snapshotGeneration (chainCurrent h)).ordinal (snapshotGeneration (chainCurrent h)).contract) in
  map generationOfBundle (sealedGeneration b pred (contractId p.contract))

-- What the database holds before this request, read from the committed snapshots alone, never from the current
-- bundle: each installed installation's lock plan (its re-checked description lowered under the COMMITTED bundle's
-- imports), its laws no FOREIGN KEY checks (Lower.LawCheck), its generation (sealed from the committed bundle: its
-- committed publications and reads), and its committed cross-installation objects (source and barrier views with their
-- grants, kept while a serving reader still reads them). A fresh installation holds none of them.
record Held where
  constructor MkHeld
  plans : List (RootName, (Committed, List LawCheck))
  generations : List Generation
  ||| Each installed installation's committed cross-installation objects (its source views at their committed
  ||| definitions and its barrier views over its committed reads, with their grants), as the committed bundle states
  ||| them, and the publishers each one's committed reads read.
  crossing : List (RootName, (List RootName, List (DbObject Grizzle.Lower.Locks.bundleEvidence)))

-- The committed cross-installation objects a part keeps while a generation that reads them still serves: its own, when
-- its committed generation serves beside its next (`retaining`), and its source views, when a reader's committed
-- generation that reads them serves beside that reader's next. A kept view keeps its grants (Migrate.Draft revokes an
-- authority object the target no longer states), so a committed reader reads through its views until it retires.
keptOf : MigrationAuth -> Held -> List Prepared -> Prepared -> List (DbObject Grizzle.Lower.Locks.bundleEvidence)
keptOf auth h ps p =
  if schemaMoved p || colRenamed p then []
  else case filter (\(r, _) => r == p.root) h.crossing of
    (_, (_, objs)) :: _ => if retains p || any readsAndRetains ps then objs else []
    [] => []
  where
    schemaMoved : Prepared -> Bool
    schemaMoved q = case snapshotsOf q.checked.history of
      Installed s => not (null (schemaMoveConflicts s q.checked.expandedDesc (snapshotObjects s)))
      Fresh => False
    colRenamed : Prepared -> Bool
    colRenamed q = case snapshotsOf q.checked.history of
      Installed s => not (null (columnRenameConflicts s q.ownObjects auth (snapshotObjects s)))
      Fresh => False
    retains : Prepared -> Bool
    retains q = not (null (q.retaining auth.contract))
    stillServingCommitted : Prepared -> Bool
    stillServingCommitted q = retains q || (case snapshotsOf q.checked.history of
      Installed s => contractId (snapshotCurrent s) == contractId q.contract
      Fresh => False)
    readsAndRetains : Prepared -> Bool
    -- Keep the publisher's committed grants and RLS policies while any consumer either retains its predecessor
    -- contract or remains stationary on its committed generation (whose barrier view still reads the committed source view).
    readsAndRetains q = stillServingCommitted q && (case filter (\(r, _) => r == q.root) h.crossing of
      (_, (publishers, _)) :: _ => elem p.root publishers
      [] => False)

-- The plan an installation's draft runs beside and the laws its committed generation holds: its committed ones, or
-- none for a fresh installation.
planOf : Held -> RootName -> (Committed, List LawCheck)
planOf h root = case filter (\(r, _) => r == root) h.plans of
  (_, p) :: _ => p
  [] => (NothingCommitted, [])

-- A committed bundle's refusals, each at the committed snapshot of the installation it names: the database's committed
-- descriptions no longer resolve against each other.
unresolvedAt : NonEmpty (Installation, (Prepared, Chain, Bool, CheckedInstallation)) -> NonEmpty BundleRefusal -> Either Ice (NonEmpty Located)
unresolvedAt cs (MkNonEmpty r rs) = do
  l <- at r
  ls <- traverse at rs
  Right (MkNonEmpty l ls)
  where
    at : BundleRefusal -> Either Ice Located
    at x = case filter (\(_, (p, _)) => p.root == x.installation) (neToList cs) of
      (i, _) :: _ => Right (MkLocated (AtSnapshot (installationRoot i) [AtKey "description"])
                       (MkRefusal (InSnapshot [AtKey "description"])
                         (SnapshotUnreadable "a committed description whose imports resolve against their publishers' committed publications")))
      [] => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))

-- Whether a snapshot holds an open compatibility window (one or more retained predecessor contracts).
hasOpenWindow : SnapshotWindow -> Bool
hasOpenWindow (WindowAlone _) = False
hasOpenWindow (WindowAdjacent _) = True
hasOpenWindow (WindowRetained _) = True
hasOpenWindow (WindowBreakingRetained _ _) = True

-- Whether an installation publishes any non-stored derived relation (the only publications whose source views read `DerivedSource`s).
hasDerivedPub : CheckedInstallation -> Bool
hasDerivedPub c =
  let ls = installationLogical c
      s = schemaOf ls
      sp = storagePlanOf ls in
  any (\pub => let r = publicationRelation s pub in
               case definition s r of
                 DerivedBody _ => not (isStored sp (declName (envOf s) r))
                 _ => False) (declarations (envOf s) KPublication)

-- Whether an installation participates in any cross-installation publication, import, or foreign-key reference.
hasAnyCrossing : CheckedBundle -> CheckedInstallation -> RootName -> Bool
hasAnyCrossing b0 c r =
  not (null (declarations (envOf (installationSchema c)) KPublication))
    || any (\k => contractConsumer k == r) (bundleContracts b0)
    || any (\ref => referenceConsumer ref == r) (bundleReferences b0)

hasImports : CheckedBundle -> RootName -> Bool
hasImports b0 r = any (\k => contractConsumer k == r) (bundleContracts b0)

isImportedIn : CheckedBundle -> RootName -> Bool
isImportedIn b0 r = any (\k => contractPublisher k == r) (bundleContracts b0)

-- The keys in `chainCurrent h` absent from `chainPrevious h`, used only when `--contract` contracts an open window
-- while advancing to a new contract.
actualCommittedFor : Chain -> List ObjKey
actualCommittedFor h =
  let s = chainCurrent h
      prevMap = case chainPrevious h of
        Fresh => emptyMap {k = ObjKey} {v = ()}
        Installed p => mapFromList (map (\o => (o.key, ())) (snapshotObjects p)) in
  map (.key) (filter (\o => not (memberMap o.key prevMap)) (snapshotObjects s))

-- Content-addressed KComposite keys directly named by any client read program of `c` (ROW-ABI `RowsParam` input
-- composites, `ScalarParam` sum types, and sum cell/arm composites constructed via `ESumMake` in read terms/gates).
-- Every other KComposite referenced by a kept DB function, view, or table is pulled in transitively by
-- `Migrate.Draft.keptClosure` from that object's own `.deps`; unreferenced KComposites (such as sum cell/arm
-- composites whose only holder was a dropped table/domain) are excluded so they drop together with their table and
-- domain.
readReferencedComposites : Snapshot -> CheckedInstallation -> List ObjKey
readReferencedComposites s c =
  let ls = installationLogical c
      speller = spellerOf (rosterNames (envOf (schemaOf ls)))
      ns = sqlNamesOfEnv (envOf (schemaOf ls)) (snapshotPriorSumsWith (expandedDescOf s) s) (snapshotRoot s) (snapshotCodebook s)
      reads = concatMap (\p => case p of { ReadLogical rd => [rd]; WriteLogical _ => [] }) (logicalPrograms ls)
      rowComps = concatMap (\rd => concatMap (\pm => case pm of
                   RowsParam _ h => case rowTypeOf speller ns h of
                     Found comp => [typeRelKey comp.name]
                     Missing => []
                   ScalarParam _ _ => []) rd.readParams) reads
      scalarSums = concatMap (\rd => concatMap (\pm => case pm of
                     ScalarParam _ ty => [ty]
                     RowsParam _ _ => []) rd.readParams) reads
      madeSums = concatMap (\rd => concatMap exprSumMakes rd.readGates
                   ++ concatMap (\(MkSomeRel _ _ _ rel) => relSumMakes rel) (programTerms (ReadLogical rd))) reads
      sumSlots = concatMap (\ty => case ty of { TySum sl => [sl]; _ => [] }) (scalarSums ++ madeSums)
      sumComps = case sumSlots of
        [] => []
        _ => case sumCells ns (schemaOf ls) of
          Done cells => concatMap (\cell =>
            if any (== cell.sumSlot) sumSlots
              then typeRelKey cell.composite :: map (\sl => typeRelKey sl.composite) cell.cellSlots
              else []) cells
          _ => [] in
  rowComps ++ sumComps

-- Filter KComposite keys out of the window's root-kept set `keys` unless referenced by a kept client read program
-- (`readReferencedComposites`), whenever `c` is the sole generation retained in the window (`contract` or closed
-- window). Kept DB functions, views, and tables remain in `keys` and pull in every KComposite they depend on via
-- `Migrate.Draft.keptClosure`.
filterWindowNamed : Bool -> Snapshot -> CheckedInstallation -> List ObjKey -> List ObjKey -> List ObjKey
filterWindowNamed contract s c extraComps keys =
  if not contract && hasOpenWindow (snapshotWindow s)
    then keys
    else
      let snapComps = concatMap (\o => case o.kind of { KComposite => [(o.key, ())]; _ => [] }) (snapshotObjects s)
          compSet = foldl (\m, k => insertMap k () m) (mapFromList snapComps) extraComps
          keepSet = mapFromList (map (\k => (k, ())) (readReferencedComposites s c)) in
      filter (\k => not (memberMap k compSet) || memberMap k keepSet) keys

-- The held state of the request's installations: each installed installation's committed check (reusing the current
-- check when the committed description is identical, otherwise re-checking the committed snapshot), the committed
-- bundle (reusing `currentBundle` when every installation is installed and unchanged, otherwise `checkBundle`), each
-- installation's committed laws, committed cross-installation objects, and committed object keys. Full lowering of a
-- committed snapshot runs ONLY when `--contract` advances to a new contract over an open window on a changed snapshot
-- (needing `s`'s own keys to drop retired predecessor objects) or when a changed publisher holds a derived publication.
heldOf : (0 pg : Pg19Assumed) -> (contract : Bool) -> CheckedBundle -> List Prepared -> Either Answer Held
heldOf pg contract currentBundle ps = case concatMap installed ps of
  [] => Right (MkHeld [] [] [])
  (x :: xs) => case decideAll (\(p, _) => p.checked.installation) checkCommitted (MkNonEmpty x xs) of
    Left ice => Left (AnswerIce ice)
    Right (Left rs) => Left (AnswerRefused rs)
    Right (Right cs) =>
     let csList = neToList cs
         allSame = length csList == length ps && all (\(_, (_, _, same, _)) => same) csList
         readBy : RootName -> List ObjKey
         readBy r =
           case csList of
             [_] => []
             _ => mapKeys (foldl (\m, (_, (p', h', _, _)) =>
                    if p'.root == r then m
                    else foldl (\m', o => foldl (\m'', d => insertMap d () m'') m' o.deps) m (snapshotObjects (chainCurrent h')))
                    emptyMap csList)
         committedBundle : BundleCheck
         committedBundle =
           if allSame then Bundled currentBundle
           else checkBundleWithExternal (bundleExternals currentBundle) (neMap (\(_, (_, _, _, c)) => c) cs) in
     case committedBundle of
      BundleIce ice => Left (AnswerIce ice)
      BundleRefused rs => Left (either AnswerIce AnswerRefused (unresolvedAt cs rs))
      Bundled b0 =>
        let anyLower = any (needsLower b0 allSame) csList
            plannedAll : Either Ice (Sorted ((Installation, (Prepared, Chain, Bool, CheckedInstallation)),
                                             (RootName, (Committed, List LawCheck), (List RootName, List (DbObject Grizzle.Lower.Locks.bundleEvidence)))))
            plannedAll =
              if not anyLower
                then sortAll fst (plannedFast b0 allSame readBy) csList
                else lowerEach b0 fst (\(_, (p, _, _, _)) => p.root) (\(_, (_, _, _, c)) => publisherOnly c)
                       (plannedMaybeLower b0 allSame readBy) csList in
        case plannedAll of
          Left ice => Left (AnswerIce ice)
          Right (MkSorted ((_, l) :: ls) _) => Left (AnswerRefused (MkNonEmpty l (map snd ls)))
          Right (MkSorted [] plans) =>
            either (Left . AnswerIce) (\gs => Right (MkHeld (map (\(_, (r, cl, _)) => (r, cl)) plans) gs
                                                           (map (\(_, (r, _, x)) => (r, x)) plans)))
              (traverse (\(_, (_, h, _, _)) => map generationOfBundle (sealedGeneration b0 (chainPredecessor h) (snapshotGeneration (chainCurrent h)).contract))
                        csList)
  where
    installed : Prepared -> List (Prepared, Chain)
    installed p = case p.checked.history of
      Fresh => []
      Installed h => [(p, h)]

    checkCommitted : (Prepared, Chain) -> Outcome (Prepared, Chain, Bool, CheckedInstallation)
    checkCommitted (p, h) =
      let s = chainCurrent h in
      if encodeDescJson (snapshotDesc s) == encodeDescJson p.checked.installation.input.description
        then Done (p, h, True, p.checked.checked)
        else mapOutcome (\c => (p, h, False, c)) (recheck pg s)

    sameDerivedOf : CheckedBundle -> Bool -> Prepared -> Chain -> Bool -> Bool
    sameDerivedOf b0 allSame p h sameDesc =
      let s = chainCurrent h in
      sameDesc
        && snapshotCodebook s == installationCodebook p.checked.checked
        && (allSame || (not (hasImports b0 p.root) && not (hasImports currentBundle p.root)))

    sameOwnOf : Bool -> Installation -> Prepared -> Chain -> Bool
    sameOwnOf allSame i p h =
      let s = chainCurrent h in
      allSame
        && adviceModeText (snapshotAdviceMode s) == adviceModeText i.advice
        && snapshotCodebook s == installationCodebook p.checked.checked

    needsLower : CheckedBundle -> Bool -> (Installation, (Prepared, Chain, Bool, CheckedInstallation)) -> Bool
    needsLower b0 allSame (i, (p, h, sameDesc, c)) =
      let s = chainCurrent h
          retainsOwn = not (null (p.retaining contract))
          needsOwnKeys = contract && hasOpenWindow (snapshotWindow s) && retainsOwn && not (sameOwnOf allSame i p h)
          needsDerived = hasDerivedPub c && not (sameDerivedOf b0 allSame p h sameDesc) in
      needsOwnKeys || needsDerived

    committedPriorSums : RootName -> QualName -> Lookup PriorSumLayout
    committedPriorSums =
      let byRoot = mapFromList (map (\p => (p.root, sumHistoryOf p.checked.history)) ps) in
      \r, q => case lookupMap r byRoot of
        Found f => f q
        Missing => Missing

    committedLaws : CheckedBundle -> Prepared -> Chain -> Bool -> CheckedInstallation -> Outcome (List LawCheck)
    committedLaws b0 p h sameDesc c =
      let s = chainCurrent h
          r = p.root in
      if sameDesc
           && snapshotCodebook s == installationCodebook p.checked.checked
           && mapToList (lawImportViewsOf r (bundleContracts b0)) == mapToList (lawImportViewsOf r (bundleContracts currentBundle))
        then Done p.laws
        else lawsOf r (snapshotCodebook s) (snapshotPriorSumsWith (expandedDescOf s) s) (bundleContracts b0) c

    plannedFast : CheckedBundle -> Bool -> (RootName -> List ObjKey) -> (Installation, (Prepared, Chain, Bool, CheckedInstallation))
               -> Outcome (RootName, (Committed, List LawCheck), (List RootName, List (DbObject Grizzle.Lower.Locks.bundleEvidence)))
    plannedFast b0 allSame readBy (i, (p, h, sameDesc, c)) =
      let s = chainCurrent h
          r = p.root
          retainsOwn = not (null (p.retaining contract))
          sameBook = snapshotCodebook s == installationCodebook p.checked.checked
          objsOut =
            if not (hasAnyCrossing b0 c r) then Done []
            else if allSame && sameBook then Done p.crossing
            else publishedObjectsWithExternal committedPriorSums r c (map fst (bundleMembers b0)) (bundleMembers b0) (bundleExternals b0) (if hasDerivedPub c then p.derivedSources else []) (bundleContracts b0) (bundleReferences b0)
          named =
            if not retainsOwn then []
            else
              let raw = if contract && hasOpenWindow (snapshotWindow s)
                          then actualCommittedFor h ++ map objKey p.ownObjects
                          else map (.key) (snapshotObjects s)
                  ownComps = concatMap (\o => case o of { DbComposite _ => [objKey o]; _ => [] }) p.ownObjects in
              filterWindowNamed contract s c ownComps raw
          pubs = nub (map contractPublisher (filter (\k => contractConsumer k == r) (bundleContracts b0))) in
      andThen (committedLaws b0 p h sameDesc c) (\laws =>
      mapOutcome (\objs => (r, (CommittedPlan named (readBy r) (chainRecorded h), laws), (pubs, objs))) objsOut)

    plannedMaybeLower : CheckedBundle -> Bool -> (RootName -> List ObjKey) -> BundleImports
                     -> (Installation, (Prepared, Chain, Bool, CheckedInstallation))
                     -> Outcome (Publisher, (RootName, (Committed, List LawCheck), (List RootName, List (DbObject Grizzle.Lower.Locks.bundleEvidence))))
    plannedMaybeLower b0 allSame readBy ks item@(i, (p, h, sameDesc, c)) =
      if not (needsLower b0 allSame item)
        then
          andThen (plannedFast b0 allSame readBy item) (\res =>
            if sameDerivedOf b0 allSame p h sameDesc || not (isImportedIn b0 p.root)
              then Done (p.publisher, res)
              else mapOutcome (\pub => (pub, res)) (publisherOnly c))
        else
          let s = chainCurrent h
              sd = expandedDescOf s
              r = p.root in
          case lowerWithHistory (PreserveOrder (snapshotPriorIndexesWith sd s)) (snapshotPriorSumsWith sd s) i.installer (snapshotAdviceMode s) c ks of
            Done lp =>
              andThen (committedLaws b0 p h sameDesc c) (\laws =>
              let actualCommitted =
                    if not contract then map (.key) (snapshotObjects s)
                    else case snapshotWindow s of
                      WindowAlone _ => map (.key) (snapshotObjects s)
                      _ => actualCommittedFor h
                  loweredComps = concatMap (\o => case o of { DbComposite _ => [objKey o]; _ => [] }) (loweredObjects lp)
                  pubs = nub (map contractPublisher (filter (\k => contractConsumer k == r) (bundleContracts b0))) in
              mapOutcome (\objs => (publisherOf c lp, (r, (CommittedPlan
                                                             (filterWindowNamed contract s c loweredComps (actualCommitted ++ map objKey (loweredObjects lp) ++ map objKey objs))
                                                             (readBy r) (chainRecorded h), laws),
                                                      (pubs, objs))))
                (publishedObjectsWithExternal committedPriorSums r c (map fst (bundleMembers b0)) (bundleMembers b0) (bundleExternals b0) (loweredDerivedSources lp) (bundleContracts b0) (bundleReferences b0)))
            Refused _ => Refused (MkNonEmpty (MkRefusal (InSnapshot [AtKey "description"])
                           (SnapshotUnreadable "a description this compiler checks and lowers, to plan the generation still serving")) [])
            Internal ice => Internal ice

-- A refusal of a coordinated migration as a whole, at the root of one installation's description.
refusedWith : NonEmpty Prepared -> RootName -> NonEmpty RefusalKind -> Answer
refusedWith ps root kinds =
  let inst = case filter (\p => p.root == root) (neToList ps) of
        p :: _ => p.checked.installation
        [] => (head ps).checked.installation in
  either AnswerIce AnswerRefused (locatedIn inst (neMap (MkRefusal (InDescription [])) kinds))
  where
    head : NonEmpty Prepared -> Prepared
    head (MkNonEmpty p _) = p

-- A construct the engine does not implement yet, refused at the root of one installation's description.
refusedAt : NonEmpty Prepared -> RootName -> NonEmpty Unimplemented -> Answer
refusedAt ps root constructs = refusedWith ps root (neMap NotImplemented constructs)

-- The installation a transition's refusal names: a reader whose read no longer resolves, or the first installation.
transitionRoot : RootName -> InstallationError -> RootName
transitionRoot _ (Unavailable v _) = v.root
transitionRoot _ (Incompatible v _ _ _) = v.root
transitionRoot _ (Withdrawn v _ _) = v.root
transitionRoot _ (LocalRead v _) = v.root
transitionRoot _ (InvalidProjection v _) = v.root
transitionRoot _ (NotAdjacent v _) = v.root
transitionRoot _ (UnknownVersion v) = v.root
transitionRoot _ (RepeatedRoot r) = r
transitionRoot _ (ImplicitRemoval r) = r
transitionRoot first (RepeatedPublication v _ _ _) = v.root
transitionRoot first (InstalledRootsDiffer _ _) = first
transitionRoot first (TargetRootsDiffer _ _) = first

-- Each installation's answer, in the request's order (ascending by root, as the protocol answers): its part's folder
-- (or none), under the window its draft keeps (Migrate.Draft.place), each refusal at its node. Every installation has its
-- part (coordinate drafts every request), so one without is the engine's own fault.
partChanges : NonEmpty Prepared -> List (Part Grizzle.Lower.Locks.bundleEvidence) -> Answer
partChanges ps parts = case decideAll (.checked.installation) changed ps of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right cs) => AnswerMigrations (neMap (\(_, rc) => rc) cs)
  where
    changed : Prepared -> Outcome (RootName, Change)
    changed p = case filter (\part => part.request.goal.root == p.root) parts of
      part :: _ =>
        mapOutcome (\c => (p.root, c)) (changeOf (sumHistoryOf p.checked.history) p.checked.checked (publisherPlans p.publisher) part.draft)
      [] => Internal (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))

-- Each installation's verdict, in the request's order: how its draft was admitted (Migrate.Draft.place). Every
-- installation has its verdict (coordinate drafts every request), so one without is the engine's own fault.
partVerdictsOf : NonEmpty Prepared -> List (RootName, GenerationVerdict) -> Answer
partVerdictsOf ps verdicts = case decideAll (.checked.installation) verdict ps of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right vs) => AnswerPlans (neMap (\(_, rv) => rv) vs)
  where
    verdict : Prepared -> Outcome (RootName, GenerationVerdict)
    verdict p = case filter (\(r, _) => r == p.root) verdicts of
      (_, v) :: _ => Done (p.root, v)
      [] => Internal (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))

-- What a request reads of the bundle's coordinated migration once it is admitted, so `grizzle plan` decides exactly
-- what `grizzle migrate new` drafts: of the parts that write a folder, and of each installation's verdict where no
-- installation writes one.
record Asked where
  constructor MkAsked
  written   : NonEmpty Prepared -> List (Part Grizzle.Lower.Locks.bundleEvidence) -> Answer
  unwritten : NonEmpty Prepared -> List (RootName, GenerationVerdict) -> Answer

-- migrate new: each installation's folder, or every installation unchanged.
askedFolders : Asked
askedFolders = MkAsked partChanges (\ps, _ => AnswerMigrations (neMap (\p => (p.root, Unchanged)) ps))

-- plan: each installation's verdict.
askedVerdicts : Asked
askedVerdicts = MkAsked (\ps, parts => partVerdictsOf ps (partVerdicts parts)) partVerdictsOf

-- Stationary generations derived from external published catalogs: already installed before any local part, providing
-- their checked published offers to `Migrate.Installation.checkInventory`.
externalGenerationsOf : List ExternalCatalog -> List Generation
externalGenerationsOf = map one
  where
    one : ExternalCatalog -> Generation
    one ext =
      let pred = case ext.ordinal of
                   Z => Initial ext.root
                   S prev => Following (MkVersion ext.root prev ext.contract) in
      MkGeneration pred ext.contract (externalOffers ext) []

-- Standing external publisher objects (published schemas, source views, closed base schemas/tables from current
-- external catalogs, plus any residual external schema/relation targets referenced by committed local snapshots'
-- grants, barrier views, or foreign keys when upgrading an external source view or dropping an external import)
-- placed unchanged in both `prevs` and `nexts` during `Sequencing.sequenced` so cross-installation changes resolve
-- their external targets cleanly without shadowing any local object or adding any external object to a local snapshot.
externalStoredObjectsOf : List ExternalCatalog -> List StoredObject -> TotalMap ObjKey () -> List StoredObject
externalStoredObjectsOf exts prevLocalObjs nextLocalKeys =
  let localPrevKeys = foldl (\m, o => insertMap o.key () m) (the (TotalMap ObjKey ()) emptyMap) prevLocalObjs
      isLocal = \k : ObjKey => memberMap k localPrevKeys || memberMap k nextLocalKeys
      fromExts = concatMap oneExt exts
      extKeys = foldl (\m, o => insertMap o.key () m) (the (TotalMap ObjKey ()) emptyMap) fromExts
      ownerKeyOf = \o : StoredObject => case o.owner of
        OwnObject _ => the (List ObjKey) []
        OwnedBy _ k => [k]
      residualKeys = concatMap (\o => filter (\k => not (isLocal k) && not (memberMap k extKeys)) (o.deps ++ ownerKeyOf o)) prevLocalObjs
      fromResidual = concatMap stubForKey residualKeys in
  dedupByKey emptyMap (filter (\o => not (isLocal o.key)) (fromExts ++ fromResidual))
  where
    dedupByKey : TotalMap ObjKey () -> List StoredObject -> List StoredObject
    dedupByKey _ [] = []
    dedupByKey seen (o :: os) =
      if memberMap o.key seen then dedupByKey seen os else o :: dedupByKey (insertMap o.key () seen) os

    stubSchemaKey : CatalogName -> StoredObject
    stubSchemaKey s =
      MkStoredObject (SchemaKey s) KSchema [] (MkNonEmpty "" []) ""
        (NoParts PartlessSchema) (OwnObject StandaloneSchema) AuthorNamed Refl

    stubForKey : ObjKey -> List StoredObject
    stubForKey (SchemaKey s) = [stubSchemaKey s]
    stubForKey (TypeRelKey q) =
      [ stubSchemaKey q.schema
      , MkStoredObject (TypeRelKey q) KView [SchemaKey q.schema] (MkNonEmpty "" []) ""
          (NoParts PartlessView) (OwnObject StandaloneView) AuthorNamed Refl ]
    stubForKey _ = []

    stubSchema : SqlIdent -> StoredObject
    stubSchema s = storedOf {ev = Grizzle.Lower.Locks.bundleEvidence} (DbSchema s)

    stubView : QualIdent -> StoredObject
    stubView q =
      MkStoredObject (typeRelKey q) KView [schemaKey q.schema] (MkNonEmpty "" []) ""
        (NoParts PartlessView) (OwnObject StandaloneView) AuthorNamed Refl

    stubTable : QualName -> List ExternalKeyIndex -> List StoredObject
    stubTable rel ixs = case (externalBasePgSchema rel ixs, identName rel.name.userNameText) of
      (Found sc, IsIdentName nm) =>
        let scIdent = spell (UserSchema sc)
            tblIdent = spellIn (UserSchema sc) (UserRelation nm)
            dummyCol = MkStoredColumn (catalogName (spell (UserColumn nm))) "int4" (catalogName (spell (TableConstraint nm (NotNullOf nm)))) FillSupplied
            dummyPk = MkStoredPart (catalogName (spell (Derived PrimaryKeyName (OnUser nm [])))) "" in
        [ stubSchema scIdent
        , MkStoredObject (typeRelKey tblIdent) KTable [schemaKey scIdent] (MkNonEmpty "" []) ""
            (TableParts Logged (MkNonEmpty dummyCol []) dummyPk [] TableWritten)
            (OwnObject StandaloneTable) AuthorNamed Refl ]
      _ => []

    onePub : ExternalPublication -> List StoredObject
    onePub p =
      stubView p.sourceView :: (case p.backing of
        ExtBase True rel _ ixs => stubTable rel ixs
        _ => [])

    oneExt : ExternalCatalog -> List StoredObject
    oneExt ext =
      stubSchema (spell (PublishedSchema ext.root)) :: concatMap onePub (neToList ext.publications)

-- The bundle's one coordinated migration (Migrate.Coordinated): every installation's request (its target and the
-- generation it advances to, reading what its imports read of its publishers' publications), the committed generations
-- and the inventory the request states (migrate new and plan read no database: the installed roots are those with a
-- committed snapshot plus any external catalogs, the fresh ones those without); each installation's folder from its own
-- draft, publishers before readers, all of their changes verified as one transaction; answered as the request asks
-- (Asked), every refusal the same for both.
coordinatedOf : (0 pg : Pg19Assumed) -> Asked -> MigrationAuth -> CheckedBundle -> NonEmpty Prepared -> Answer
coordinatedOf pg asked auth b ps =
  let all = neToList ps
      firstRoot = case ps of MkNonEmpty p _ => p.root
      exts = bundleExternals b
      extGens = externalGenerationsOf exts
      prevLocalObjs = concatMap (\p => case snapshotsOf p.checked.history of { Fresh => []; Installed s => snapshotObjects s }) all
      nextLocalKeys = foldl (\m, p => foldl (\m', o => insertMap (objKey o) () m') m p.ownObjects) emptyMap all
      extObjs = externalStoredObjectsOf exts prevLocalObjs nextLocalKeys
      extRoots = map (\e : ExternalCatalog => e.root) exts
      inv = MkInventory (extRoots ++ concatMap (\p => case p.checked.history of { Installed _ => [p.root]; Fresh => [] }) all)
                        (concatMap (\p => case p.checked.history of { Fresh => [p.root]; Installed _ => [] }) all)
      schemasOf = \p : Prepared =>
        let desc = p.checked.installation.input.description in
        the (List String) (concatMap (\s => [s.name.text, pgSchemaTextOf desc s.name.text]) (neToList (layerList desc)))
          ++ (case snapshotsOf p.checked.history of
                Fresh => []
                Installed snap => concatMap (\o => case o of
                  MkStoredObject (SchemaKey s) KSchema _ _ _ _ _ _ _ => [catalogText s]
                  MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ _ _ => [catalogText q.schema]
                  _ => []) (snapshotObjects snap))
      allSchemas = concatMap schemasOf all
      dropSchema = \d : DropEntry => case d.name of
        MkTarget (RelTarget q) => q.schema.schemaText
        MkTarget (AttrTarget q _) => q.schema.schemaText
      forRoot = \p : Prepared =>
        let own = schemasOf p
            mine = \s : String => elem s own || (not (elem s allSchemas) && p.root == firstRoot) in
        { drops := filter (mine . dropSchema) auth.drops
        , fills := filter (\f => mine f.relation.schema.schemaText) auth.fills
        , reshapes := filter (\sh => mine sh.relation.schema.schemaText) auth.reshapes
        , renames := filter (\r => case r.target of
            RenameRelationTo f _ => mine f.schema.schemaText
            RenameColumnTo q _ _ => mine q.schema.schemaText) auth.renames
        , retires := p.checked.installation.retires
        , steps := p.checked.installation.steps } auth in
  let tableMovesByRoot = map (\p => (p.root, detectTableMoves (snapshotsOf p.checked.history) p.checked.expandedDesc p.ownObjects
                                              ++ detectForeignColumnRenames (snapshotsOf p.checked.history) p.ownObjects (forRoot p).renames)) all
      foreignMovesFor = \p : Prepared => case snapshotsOf p.checked.history of
        Fresh => []
        Installed _ => concatMap (\(r', ms) => if r' == p.root then [] else ms) tableMovesByRoot in
  case heldOf pg auth.contract b all of
    Left a => a
    Right held => case traverse (\p =>
      let (comm, heldLaws) = planOf held p.root in
      map (\g => MkRequest (snapshotsOf p.checked.history) g (p.goal auth.contract comm (keptOf auth held all p) heldLaws (foreignMovesFor p)) (forRoot p))
          (successorOf b p)) all of
     Left ice => AnswerIce ice
     Right rqs => case coordinateWithExternal pg extGens extObjs inv held.generations rqs of
      Right c => asked.written ps (coordinatedParts c)
      Left (NothingToApply verdicts) => asked.unwritten ps verdicts
      Left (Drafts (MkNonEmpty d ds)) => drafts (d :: ds)
      Left (Installations (Withdrawn c p read)) =>
        refusedWith ps c.root (MkNonEmpty (ReadOfUnpublished (MkSchemaName (identNameText c.root)) (MkSchemaName (identNameText p.root)) (case read of { ReadOf _ _ ref => ref.refName })) [])
      Left (Installations e) => refusedAt ps (transitionRoot firstRoot e) (MkNonEmpty BundleReadsUnresolved [])
      Left (ReadCycle (MkNonEmpty r _)) => refusedAt ps r (MkNonEmpty InstallationsReadEachOther [])
      Left (Locks us) => refusedAt ps firstRoot (neMap (StatementOutsideTransaction . unsafeStatement) us)
      Left (RetainedReads r) => refusedAt ps r (MkNonEmpty RetainedLoginReadsLess [])
      Left (OutOfOrder _) => AnswerIce (MkIce InMigrateCoordinated (Rejected PlanOutOfOrder WholeInstallation))
      Left (Views _) => AnswerIce (MkIce InMigrateCoordinated (Rejected ViewIdentityLost WholeInstallation))
      Left (Roles _) => AnswerIce (MkIce InMigrateCoordinated (Rejected RoleBroken WholeInstallation))
      Left (GenerationMismatch _) => AnswerIce (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))
      Left (PredecessorMismatch _) => AnswerIce (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))
      Left (RootMismatch _ _) => AnswerIce (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))
      Left (Fault ice) => AnswerIce ice
  where
    drafts : List (RootName, NonEmpty Refusal) -> Answer
    drafts ds =
      case neFromList (concatMap (\(r, fs) => map (\p => (p, fs)) (filter (\p => p.root == r) (neToList ps))) ds) of
        EmptyList => AnswerIce (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))
        HasElements xs => case decideAll (\(p, _) => p.checked.installation) (\(_, fs) => the (Outcome ()) (Refused fs)) xs of
          Left ice => AnswerIce ice
          Right (Left rs) => AnswerRefused rs
          Right (Right _) => AnswerIce (MkIce InMigrateCoordinated (WasEmpty NoRefusal WholeInstallation))

-- A crossing's refusal where it stands: a node of its v1 source, or of the installation's committed snapshot.
crossLocated : Name -> Refusal -> Located
crossLocated root r = case r.at of
  InSnapshot p => MkLocated (AtSnapshot root p) r
  InSource p => MkLocated (AtSource p) r
  _ => MkLocated (AtSource []) r

-- The answer to a crossing: its folder (Migrate.Crossing's two files) and the snapshot after it, the committed one at
-- the next generation, or every refusal.
crossed : (0 pg : Pg19Assumed) -> CrossRequest -> Answer
crossed pg x = case readSnapshot x.snapshot of
  SnapshotUnreadable p why => AnswerRefused (MkNonEmpty (crossLocated x.root (MkRefusal (InSnapshot p) (SnapshotUnreadable why))) [])
  SnapshotIs s =>
    if identNameText (snapshotRoot s) /= x.root.text
      then AnswerRefused (MkNonEmpty (crossLocated x.root (MkRefusal (InSnapshot [AtKey "root"]) (SnapshotUnreadable "the requested installation root"))) [])
      else case seedsAndCrossing s of
        Internal ice => AnswerIce ice
        Refused (MkNonEmpty r rs) => AnswerRefused (MkNonEmpty (crossLocated x.root r) (map (crossLocated x.root) rs))
        Done (Left []) => AnswerIce (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))
        Done (Left (r :: rs)) => AnswerRefused (MkNonEmpty (crossLocated x.root r) (map (crossLocated x.root) rs))
        Done (Right c) => AnswerMigrations (MkNonEmpty (snapshotRoot s, Folder (mapFromList (crossingFiles c))
                                      (snapshotJson (nextOrdinal s)) NoExports) [])
  where
    -- The committed installation checked again under its own codebook (its clocks and founding tables are what the
    -- carried rows bind), then the crossing with their seeds.
    seedsAndCrossing : Snapshot -> Outcome (CrossDecided Crossing)
    seedsAndCrossing s =
      andThen (expandFlows (snapshotDesc s)) (\e =>
      andThen (checkInstallation pg (Installed (snapshotCodebook s)) (denNodesOf e.origin) (unspanned e.description (MkEmitMap []))) (\c =>
      let ls = installationLogical c in
      andThen (checkStamps (schemaOf ls)) (\stamps =>
      andThen (baseRender (schemaOf ls) (sqlNamesOfEnv (envOf (schemaOf ls)) (snapshotPriorSumsWith e.description s) (snapshotRoot s) (snapshotCodebook s))) (\render =>
      andThen (lawChecks ls render emptyMap) (\laws =>
      andThen (variantLayouts (schemaOf ls) (snapshotCodebook s) render) (\layouts =>
      Done (case seedsOf layouts (snapshotRoot s) (schemaOf ls) stamps of
              Left rs => Left rs
              Right seeds => crossingOfDesc e.description s seeds laws x.source)))))))

-- The installations' one coordinated migration under the request's authorization, answered as the request asks
-- (Asked). The authorization is decided beside the installations: a refusal of either hides none of the other's.
drafted : (0 pg : Pg19Assumed) -> Asked -> List ExternalCatalog -> NonEmpty Installation -> Authorization -> Answer
drafted pg asked exts is auth =
  let ma0 = case authorized of
        Right (Right ma) => ma
        _ => noAuthorization in
  case (authorized, throughAll pg exts is (preparedOf ma0)) of
    (Left ice, _) => AnswerIce ice
    (_, Left ice) => AnswerIce ice
    (Right (Left (MkNonEmpty l ls)), Right (RefusedThrough (MkNonEmpty r rs))) => AnswerRefused (MkNonEmpty l (ls ++ r :: rs))
    (Right (Left ls), Right (AllThrough _ _)) => AnswerRefused ls
    (Right (Right _), Right (RefusedThrough rs)) => AnswerRefused rs
    (Right (Right ma), Right (AllThrough b prepared)) => coordinatedOf pg asked ma b (neMap snd prepared)
  where
    -- the request's authorization decoded, each refusal at its path there
    authorized : Either Ice (Either (NonEmpty Located) MigrationAuth)
    authorized = case decodeAuthorization auth.value of
      Internal ice => Left ice
      Done ma => Right (Right ma)
      Refused rs => case traverse (\x => case x.at of
                                           InAuthorization p => Right (MkLocated (AtAuthorization p) x)
                                           _ => Left (MkIce InCompilePipeline (Unproduced ShapeRefusalOutside WholeInstallation))) (neToList rs) of
        Left ice        => Left ice
        Right []        => Left (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))
        Right (l :: ls) => Right (Left (MkNonEmpty l ls))

||| The answer to one request: every installation checked once (Check.Installation.checkInstallation), the request's
||| installations checked together (Check.Published.checkBundleWithExternal), and each installation's CheckedInstallation carried
||| to what the request computes (throughAll): a generate lowers and emits it and answers every installation's outputs;
||| a migrateNew and a plan run the one coordinated migration of their installations under their authorization
||| (drafted), the first answering its folders and the second each installation's verdict, so what a plan admits or
||| refuses is what the migrateNew of the same installations and authorization does. A refusal of one installation,
||| pass or statement hides no other's: a refused request answers every refusal of every installation and pass;
||| outputs are answered only when none refused.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer pg (Generate is exts) = case throughAll pg (map (\e : ExternalCatalogEntry => e.catalog) exts) is generatedOf of
  Left ice => AnswerIce ice
  Right (RefusedThrough rs) => AnswerRefused rs
  Right (AllThrough _ es) => case outputsOf (bundleDigest is exts) es of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right o) => AnswerGenerated o
answer pg (MigrateNew ds auth exts) = drafted pg askedFolders (map (\e : ExternalCatalogEntry => e.catalog) exts) (neMap (.installation) ds) auth
answer pg (Plan is auth exts) = drafted pg askedVerdicts (map (\e : ExternalCatalogEntry => e.catalog) exts) is auth
answer pg (Cross x) = crossed pg x
