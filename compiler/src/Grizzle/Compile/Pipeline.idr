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
||| part, publishers before readers, verified as one transaction), each installation's next folder; plan is checked alike, and
||| an installation the checks accept is refused GZ0090 at its description. The committed snapshot is read once (historyOf), before the check, which takes its
||| codebook.
module Grizzle.Compile.Pipeline

import Grizzle.Ddl.Key
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Data.List1
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Check.Catalogue
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Located
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Check.Schema.Stamp
import Grizzle.Lower.LawCheck
import Grizzle.Check.Published
import Grizzle.Check.Access
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Sql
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
import Grizzle.Emit.Mcp
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Crossing
import Grizzle.Migrate.Coordinated
import Grizzle.Migrate.Kinds
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Installation
import Grizzle.Ddl.Published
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
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Desc.History
import Den.Lower.Programs
import Den.Lower.Manifest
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
loweredOf : InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
loweredOf installer advice ks c =
  andThen (lower installer advice c ks) (\lp =>
    let objects = loweredObjects lp
        typed = objExtensions objects in
    mapOutcome (\crossing => (publisherOf c lp, MkLowered (loweredPrograms lp) (loweredLogins lp) (loweredEndpoints lp) typed
                               (demandOf (freshHeld runnerHeld (BtreeGist :: typed) (objects ++ crossing)))))
      (publishedObjects (schemaRoot (envOf (installationSchema c))) (installationSchema c) (loweredDerivedSources lp) ks.contracts))

-- The kinds of declaration whose generated module value is a program's (Emit.Js's ProgramSpec).
isProgram : DeclKind -> Bool
isProgram DeclQuery         = True
isProgram DeclUpdateProgram = True
isProgram DeclSnapshot      = True
isProgram _                 = False

-- A program's key under the EmitMap: its kind and its name, so a query and an update program of one name, which the
-- checker refuses (GZ0104), can still never stand for each other here.
programKey : DeclKind -> String -> (DeclKind, String)
programKey k n = (k, n)

-- Each exported program's and login role's schema module (an export's module path), by its key.
modulesByProgram : List Export -> TotalMap (DeclKind, String) ProjectPath
modulesByProgram es =
  foldl (\m, e => if isProgram e.kind || e.kind == DeclLoginRole then insertMap (programKey e.kind e.name.text) e.modulePath m else m) emptyMap es

-- The generated pair of every schema module the EmitMap names, each holding the lowered programs it exports (Emit.Dts's
-- types and Emit.Js's values, merged and printed); a module that exports no program has the empty pair. Logins are
-- lowered by N-EMIT next, and until then refused at their declarations (notComputed).
modulesOf : List Export -> List FlowManifest -> Lowered -> Outcome (TotalMap ProjectPath ModulePair)
modulesOf es den lw =
  let byKey = foldl withFlow (modulesByProgram es) den
      empty : TotalMap ProjectPath (List (ProgramSpec ev), List LoginSpec)
      empty = foldl (\m, e => insertWithMap (\_, old => old) e.modulePath ([], []) m) emptyMap es
      withPrograms = foldl (\m, p => case lookupMap (programKey p.programPath.declKind p.programPath.declName.name.userNameText) byKey of
                                        Found mo => insertWithMap (\_, (ps, ls) => (ps ++ [p], ls)) mo ([p], []) m
                                        Missing  => m) empty lw.programs
      grouped = foldl (\m, l => case lookupMap (programKey DeclLoginRole (loginExport l)) byKey of
                                   Found mo => insertWithMap (\_, (ps, ls) => (ps, ls ++ [l])) mo ([], [l]) m
                                   Missing  => m) withPrograms lw.logins in
  mapOutcome mapFromList (gatherAll pair (mapToList grouped))
  where
    -- The export of a flow, where a module exports it.
    flowExport : FlowManifest -> Lookup Export
    flowExport fm = findFirst (\e => e.kind == DeclFlow && e.name == fm.flow) es
    -- Every program and query den declared for a flow belongs to the module that exports the flow.
    withFlow : TotalMap (DeclKind, String) ProjectPath -> FlowManifest -> TotalMap (DeclKind, String) ProjectPath
    withFlow m fm = case flowExport fm of
      Found e => foldl (\acc, (k, n) => insertMap (programKey k n.text) e.modulePath acc) m fm.declared
      Missing => m
    -- The manifests of the flows a module exports, each named by the flow's export (Den.Emit).
    manifestsIn : ProjectPath -> List (ProgramSpec ev) -> Outcome (List TsDecl)
    manifestsIn mo ps = andThen (gatherAll (servedBy lw.logins) ps) $ \ss => mapOutcome concat $ gatherAll (\(e, fm) => manifestDecl ss e.exportName fm)
      (concatMap (\fm => case flowExport fm of { Found e => if e.modulePath == mo then [(e, fm)] else []; Missing => [] }) den)
    -- A module's logins' endpoints exports (Emit.Http), each login's beside its value.
    endpointsIn : List LoginSpec -> Outcome (List TsDecl)
    endpointsIn ls =
      mapOutcome concat
        (gatherAll (\e => endpointsOf e.spec e.http e.mcp) (filter (\e => elem (loginExport e.spec) (map loginExport ls)) lw.endpoints))
    -- The types, the values, the endpoints and the flows' manifests read the programs and logins alone and are emitted
    -- side by side, each refusal of any answered.
    pair : (ProjectPath, (List (ProgramSpec ev), List LoginSpec)) -> Outcome (ProjectPath, ModulePair)
    pair (mo, (ps, ls)) =
      andThen (both (moduleTypes ps ls) (both (moduleValues (servedBy lw.logins) ps ls) (both (endpointsIn ls) (manifestsIn mo ps)))) $ \(types, (values, (eps, flows))) =>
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
-- documents and its publication pins.
record Emitted where
  constructor MkEmitted
  root      : RootName
  modules   : TotalMap ProjectPath ModulePair
  admin     : String
  documents : TotalMap DocumentKey Json
  publications : PublicationPins

-- The documents, by file: each login's OpenAPI document (`openapi/<root>/<login>.json`), from its HTTP endpoints'
-- routes, and its MCP catalogue (`mcp/<root>/<login>.json`), from its MCP endpoints (a login with none of either has
-- no such document).
documentsOf : RootName -> Lowered -> Outcome (TotalMap DocumentKey Json)
documentsOf root lw = mapOutcome (mapFromList . concat) (gatherAll document lw.endpoints)
  where
    document : LoginEndpoints -> Outcome (List (DocumentKey, Json))
    document e =
      mapOutcome (\ds => map (\d => (MkDocumentKey OpenApi root e.spec.login.declared, d)) ds
                       ++ map (\d => (MkDocumentKey Mcp root e.spec.login.declared, d)) (mcpCatalogue e.spec e.mcp))
        (openApiDocument e.spec e.spec.login.contractId e.http)

-- Every export's value is in its module: a login role's module value is not computed yet (N-EMIT's LoginSpec), and a
-- program the lowering did not lower is refused, each at its declaration (the checked emit map's, Check.Catalogue's
-- exports, so every export is its declaration and none is looked up again by name).
exportsComputed : CheckedInstallation -> Lowered -> Outcome ()
exportsComputed c lw = mapOutcome (const ()) (gatherAll (computed (installationSchema c)) (exports (installationSchema c)))
  where
    -- Each lowered program by its declaration; each lowered login by its declared name.
    programs : TotalMap DeclPath ()
    programs = foldl (\m, p => insertMap p.programPath () m) emptyMap lw.programs
    lowered : DeclPath -> Bool
    lowered path =
      if path.declKind == DeclLoginRole then any (\l => identUser l.login.declared == path.declName.name) lw.logins
      else not (isProgram path.declKind) || memberMap path programs
    computed : (s : CheckedSchema) -> CheckedExport s -> Outcome ()
    computed s x = let (_ ** d) = x.decl
                       path = declPath (envOf s) d in
      if lowered path then Done () else refuseNotYet (declAt (envOf s) d) (LoweringExport path)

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

-- The programs den's lowering inserted: their nodes, by their paths (an update program there names den's arms).
denNodesOf : Origin -> DenNodes
denNodesOf o = MkDenNodes (map fst (originEntries o))

-- The installation's description with its den flows lowered (expandFlows: each flow's relations, constraints and
-- programs added beside the author's), checked: refusals of a node the lowering added stand at its flow, and the
-- flows' programs are kept for the emitter. A lowering that refuses hides none of the description's own refusals: the
-- author's description is checked beside it. The expanded description is checked unspanned: its nodes are not the
-- author's, and every refusal is carried back to an author's node (fromOrigin) and answered by the request's spans.
expandedOf : (0 pg : Pg19Assumed) -> History Codebook -> Installation
          -> Outcome (CheckedInstallation, List FlowManifest, Origin)
expandedOf pg h i = case expandFlows i.input.description of
  Done e => mapOutcome (\c => (c, e.den, e.origin))
              (fromOrigin e.origin (checkInstallation pg h (denNodesOf e.origin) (unspanned e.description i.input.emit)))
  unlowered => mapOutcome (\(e, c) => (c, e.den, e.origin)) (both unlowered (checkInstallation pg h authorsOnly i.input))

-- The installation's one check (expandedOf), under the codebook its history holds, with that history. A history that
-- does not read hides none of the description's refusals: the check runs beside it, under no codes, and both are
-- answered.
checkedOf : (0 pg : Pg19Assumed) -> Installation -> Outcome Checked
checkedOf pg i = case historyOf i of
  Done h => mapOutcome (\(c, den, o) => MkChecked i h c den o) (expandedOf pg (map (snapshotCodebook . chainCurrent) h) i)
  unread => mapOutcome (\(_, (c, den, o)) => MkChecked i Fresh c den o) (both unread (expandedOf pg Fresh i))

-- An installation's position in the bundle's one apply order (Migrate.Coordinated.applyOrder over the bundle's import
-- contracts, publisher before consumer), which its admin module states and `grizzle migrate` applies the folders in.
-- The bundle's check refuses installations reading each other, so a cycle here is the engine's fault.
positionOf : CheckedBundle -> RootName -> Outcome Nat
positionOf b root =
  case applyOrder (map fst (bundleMembers b)) (map (\k => (contractPublisher k, contractConsumer k)) (bundleContracts b)) of
    Grizzle.Base.Collections.Ordered rs => at 0 rs
    Cyclic _ => Internal (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
  where
    at : Nat -> List RootName -> Outcome Nat
    at _ [] = Internal (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
    at n (r :: rs) = if r == root then Done n else at (S n) rs

-- The installations `grizzle migrate` installs in one transaction with `root`: those the bundle's import contracts
-- connect it to, itself first. Each step adds a connected installation or none, so as many steps as installations
-- reach them all.
coordinatedWith : CheckedBundle -> RootName -> List RootName
coordinatedWith b root = grow (length (bundleMembers b)) [root]
  where
    edges : List (RootName, RootName)
    edges = map (\k => (contractConsumer k, contractPublisher k)) (bundleContracts b)
    step : List RootName -> List RootName
    step rs = nub (rs ++ concatMap (\(c, p) => if elem c rs then [p] else if elem p rs then [c] else []) edges)
    grow : Nat -> List RootName -> List RootName
    grow Z rs = rs
    grow (S n) rs = grow n (step rs)

-- The schemas the owner fence admits for an installation (Emit.Admin.ownSchemas of each installation migrated in its
-- one transaction): the one role that runs that transaction owns them all, and nothing else.
fenceOf : CheckedBundle -> RootName -> Outcome (List1 SqlIdent)
fenceOf b root =
  let peers = coordinatedWith b root in
  andThen (gatherAll (ownSchemas . installationSchema . snd) (filter (\(r, _) => elem r peers) (bundleMembers b))) (\ls =>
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

-- One installation's generated outputs, from its one check: the lowering, then the emitted modules, the admin module
-- (its position in the bundle's apply order and its owner fence read off the bundle), the documents and every export's value, each decided on
-- its own so every refusal is answered together.
generatedOf : CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, Emitted)
generatedOf b ks (MkChecked i _ c den origin) =
  let root = schemaRoot (envOf (installationSchema c)) in
  -- every refusal of a node den added (a lowering's, an emitter's) stands at its flow, as a check's does
  fromOrigin origin (andThen (loweredOf i.installer i.advice ks c) (\(pub, lw) =>
  mapOutcome (\(ms, (admin, (docs, ()))) => (pub, MkEmitted root ms admin docs (pinsOf c)))
    (both (modulesOf i.input.emit.exports den lw)
          (both (mapOutcome (\(n, own) => adminText root n own lw.extensions lw.migrationLocks) (both (positionOf b root) (fenceOf b root))) (both (documentsOf root lw) (exportsComputed c lw))))))

-- A draft's answer: its folder's files by name and the snapshot after it. Its interface record is none: what an
-- installation publishes stands in its snapshot's description, which the next migration re-checks as the committed bundle.
changeOf : {0 prior : History Snapshot} -> {0 goal : Target lockEv} -> Draft prior goal -> Change
changeOf Unchanged = Unchanged
changeOf (Restamped next) = Folder emptyMap (snapshotJson next) NoExports
changeOf d@(Drafted _ _ _ next) =
  Folder (mapFromList (map (\f => (folderFileName f, folderFileText f)) (draftFiles d))) (snapshotJson next) NoExports

-- An installation's committed snapshot's description checked again under its own codebook, its flows expanded as the
-- request's are: the generation still serving, read from the committed folder's own snapshot, never from the request.
recheck : (0 pg : Pg19Assumed) -> Snapshot -> Outcome CheckedInstallation
recheck pg s = expandFlows (snapshotDesc s) `andThen` (\e => checkInstallation pg (Installed (snapshotCodebook s)) (denNodesOf e.origin) (unspanned e.description (MkEmitMap [])))

<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
-- The contract a generation may keep beside its own: the committed generation's, when it serves another one. Whether
-- it does is the draft's (Migrate.Draft.place: adjacent, or alone when the generations cannot serve together and the
-- installation declares the retirement); a generation serving the committed contract again keeps none.
predecessorOf : History Snapshot -> InstallationContract -> List InstallationContract
predecessorOf Fresh _ = []
predecessorOf (Installed old) bundle =
  let committed = snapshotCurrent old in
  if contractId committed == contractId bundle then [] else [committed]
=======
windowChange : {0 prior : Previous} -> {0 goal : Target lockEv} ->
               List InstallationContract -> Draft prior goal -> Outcome Change
windowChange [] d = Done (changeOf d)
windowChange (_ :: _) Unchanged = Done Unchanged
windowChange (_ :: _) _ = refuseNotYet [] "changing a live rollback window without a coordinated plan"

-- An installation's next migration (Migrate.Draft), from its one check and its one lowering: its target is the
-- objects, catalogue and lock plan the lowering installs, the contracts its logins serve, its description's digest and
-- the project's plan-advice switch; then its answer: unchanged, or the folder of the draft's files and its snapshot.
draftedOf : (0 pg : Pg19Assumed) -> MigrationAuth -> Installation -> Outcome Change
draftedOf pg auth i =
  andThen (checkInstallation Grizzle.Desc.History.Fresh i.input) (\c =>
  andThen (lower c) (\lp =>
  andThen (previousOf (schemaRoot (installationSchema c)) i) (\prev =>
  case map (\l => MkMember (identText l.login.name) l.login.contractId) (loweredLogins lp) of
    [] => refuseNotYet [] "migration without a login contract"
    m :: ms => case mkContract (m ::: ms) of
      RepeatedLogin n => refuseNotYet [] ("repeated login " ++ n)
      ContractIs bundle =>
        let retaining = others prev bundle
            target = MkTarget (schemaRoot (installationSchema c)) (descDigest i.input.description) i.advice
                      bundle retaining (loweredObjects lp) (loweredCatalogue lp) (loweredRobust lp) in
        case i.installer of
          BootstrapSuperuser => andThen (draft pg prev target auth) (windowChange retaining)
          ManagedAdministrator => refuseNotYet [] "managed installer policy")))

-- A plan's verdict, after the one check: not computed yet, refused at the description, so its outcome holds no value.
checkedThen : String -> Installation -> Outcome Void
checkedThen construct i = andThen (checkInstallation Grizzle.Desc.History.Fresh i.input) (\_ => refuseNotYet [] construct)
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511

=======
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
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
-- installation's node. An importer of an installation whose lowering refused is not lowered (its lowering reads its
-- publisher's, of which there is none); every other installation is lowered beside the one refused.
lowerEach : CheckedBundle -> (x -> Installation) -> (x -> RootName) -> (BundleImports -> x -> Outcome (Publisher, a))
         -> List x -> Either Ice (Sorted (x, a))
lowerEach b inst rootOf f xs =
  case applyOrder (map rootOf xs) (map (\k => (contractPublisher k, contractConsumer k)) (bundleContracts b)) of
    Cyclic _ => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
    Grizzle.Base.Collections.Ordered order => do
      (refusals, done) <- walk order [] [] emptyMap
      Right (MkSorted refusals (concatMap (\x => case lookupMap (rootOf x) done of
                                                   Found a => [(x, a)]
                                                   Missing => []) xs))
  where
    publishers : RootName -> List RootName
    publishers r = map contractPublisher (filter (\k => contractConsumer k == r) (bundleContracts b))
    walk : List RootName -> List (RootName, Publisher) -> List (Installation, Located) -> TotalMap RootName a
        -> Either Ice (List (Installation, Located), TotalMap RootName a)
    walk [] _ refused done = Right (refused, done)
    walk (r :: rs) lowered refused done = case findFirst (\x => rootOf x == r) xs of
      Missing => walk rs lowered refused done
      Found x =>
        if any (\p => not (any (\(q, _) => q == p) lowered)) (publishers r) then walk rs lowered refused done
        else case f (MkBundleImports (bundleContracts b) lowered) x of
          Done (pub, a) => walk rs ((r, pub) :: lowered) refused (insertMap r a done)
          Refused rs' => do
            MkNonEmpty l ls <- locatedIn (inst x) rs'
            walk rs lowered (refused ++ map (MkPair (inst x)) (l :: ls)) done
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
<<<<<<< 0488ba82f22ec93d3f209d0f583c394e1d3a5276:compiler/src/Grizzle/Compile/Pipeline.idr
    at : BundleRefusal -> Either Ice (NonEmpty Located)
    at x = case filter (\k => (installationRoot k.installation).text == identNameText x.installation) (neToList ks) of
      k :: _ => locatedIn k.installation (MkNonEmpty x.refusal [])
=======
    at : BundleRefusal -> Either Ice (List (Installation, Located))
    at x = case filter (\k => checkedRoot k == x.installation) ks of
      k :: _ => map (\(MkNonEmpty l ls) => map (MkPair k.installation) (l :: ls)) (locatedIn k.installation (MkNonEmpty x.refusal []))
>>>>>>> 99d9a734012958e7cd380ed6590516dffeae0787:compiler/compile/src/Grizzle/Compile/Pipeline.idr
      [] => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))

-- The installations the bundle check admits, checked together, or none.
data BundleStage : Type where
  NoneBundled : BundleStage
  BundledOf : NonEmpty Checked -> CheckedBundle -> BundleStage

-- The checked installations checked together (Check.Published.checkBundle: each import against its publisher's
-- publication, GZ1101-GZ1110): each installation a bundle refusal names is dropped with its importers, every refusal
-- kept, and the rest checked together again (their imports resolved against publishers still there, so they bundle).
-- Each round drops one installation or ends, so one more round than installations reaches the end.
bundleStage : Nat -> List Checked -> Either Ice (List (Installation, Located), BundleStage)
bundleStage _ [] = Right ([], NoneBundled)
bundleStage Z (_ :: _) = Left (MkIce InCompilePipeline (FuelRanOut FuelDerivedDepth))
bundleStage (S n) (k :: ks) = case checkBundle (neMap (.checked) (MkNonEmpty k ks)) of
  Bundled b => Right ([], BundledOf (MkNonEmpty k ks) b)
  BundleIce ice => Left ice
  BundleRefused rs => do
    here <- bundleLocated (k :: ks) (neToList rs)
    let named = map (.installation) (neToList rs)
    (more, stage) <- bundleStage n (importersDropped (\p => elem p named) (filter (\c => not (elem (checkedRoot c) named)) (k :: ks)))
    Right (here ++ more, stage)

-- Every installation checked once, under the codebook its own history holds (checkedOf), and the installations whose
-- own checks pass checked together (bundleStage), less every importer of one that refused: the refusals of both passes,
-- and the installations the bundle admits.
checkedStage : (0 pg : Pg19Assumed) -> NonEmpty Installation -> Either Ice (List (Installation, Located), BundleStage)
checkedStage pg is = do
  MkSorted checkRefusals checks <- sortAll id (checkedOf pg) (neToList is)
  let refused = filter (\i => not (any (\(j, _) => j.ordinal == i.ordinal) checks)) (neToList is)
      gone = \p => any (\i => (installationRoot i).text == userNameText p) refused
  (bundleRefusals, stage) <- bundleStage (S (length (neToList is))) (importersDropped gone (map snd checks))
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
throughAll : (0 pg : Pg19Assumed) -> NonEmpty Installation -> (CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, a))
          -> Either Ice (Through a)
throughAll pg is f = do
  (checkRefusals, stage) <- checkedStage pg is
  MkSorted lowerRefusals lowered <- case stage of
    NoneBundled => Right (MkSorted [] [])
    BundledOf ks b => lowerEach b (.installation) checkedRoot (f b) (neToList ks)
  case (inRequestOrder (neToList is) (checkRefusals ++ lowerRefusals), stage, lowered) of
    (l :: ls, _, _) => Right (RefusedThrough (MkNonEmpty l ls))
    ([], BundledOf _ b, (k, a) :: more) => Right (AllThrough b (MkNonEmpty (k.installation, a) (map (\(k', a') => (k'.installation, a')) more)))
    ([], _, _) => Left (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))

-- Every installation's outputs, merged into the run's. A schema module two installations export is refused at the
-- second's description (SchemaModuleShared, GZ1015): a generated module is one installation's. Every other output is
-- keyed by its installation's root, so it is the run's once by construction; one met twice is an internal error.
outputsOf : NonEmpty (Installation, Emitted) -> Either Ice (Either (NonEmpty Located) Outputs)
outputsOf es = case shared (neToList es) emptyMap of
  x :: more => map Left (locatedAll x more)
  [] => map Right (foldlM add (MkOutputs emptyMap emptyMap emptyMap emptyMap emptyMap) (neToList es))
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
      ds <- once o.documents (mapToList e.documents)
      as <- once o.admin [(e.root, e.admin)]
      ps <- once o.publications (case e.publications of { PinsText t => [(e.root, t)]; NoPublications => [] })
      Right (MkOutputs ms ds as o.reports ps)

-- One installation's part of the bundle's coordinated migration, before the committed bundle is read: its check, its
-- root and contract, the contracts it retains, and its target once its committed plan is known (the objects its
-- lowering and its cross-installation objects, Ddl.Published, install).
record Prepared where
  constructor MkPrepared
  checked : Checked
  root : RootName
  contract : InstallationContract
  retaining : List InstallationContract
<<<<<<< 05af8d7fc4d74fdb8faedd6715560422c166fdcb:compiler/src/Grizzle/Compile/Pipeline.idr
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
  goal : Committed -> Target Grizzle.Lower.Locks.bundleEvidence
=======
  goal : Target bundleEvidence
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
=======
  goal : Committed -> List (DbObject Grizzle.Lower.Locks.bundleEvidence) -> Target Grizzle.Lower.Locks.bundleEvidence
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
  goal : Committed -> List LawCheck -> Target Grizzle.Lower.Locks.bundleEvidence

-- The laws no FOREIGN KEY checks that a checked installation holds, each as its check (Lower.LawCheck), its tables
-- spelled as the installation spells them under its codebook.
lawsOf : RootName -> Codebook -> CheckedInstallation -> Outcome (List LawCheck)
lawsOf root book c =
  let cs = installationSchema c in
  andThen (baseRender cs (sqlNamesOf root book)) (\render => lawChecks cs render)
>>>>>>> 928c7ebf32b564e8dc264781b1ea98184114a079:compiler/compile/src/Grizzle/Compile/Pipeline.idr

-- An installation's part prepared, from its one check and its one lowering under the current bundle: its target is the
-- objects its lowering installs (each write function under its own plan, carried to the bundle's evidence) and its
-- publications' and imports' objects, the catalogue and lock plan the lowering gives, the contracts its logins serve,
-- its description's digest and the project's plan-advice switch.
preparedOf : CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, Prepared)
preparedOf b ks k@(MkChecked i prev c _ _) =
  let root = schemaRoot (envOf (installationSchema c)) in
  andThen (lower i.installer i.advice c ks) (\lp =>
  andThen (lawsOf root (installationCodebook c) c) (\laws =>
  andThen (publishedObjects root (installationSchema c) (loweredDerivedSources lp) (bundleContracts b)) (\crossing =>
  case map (\l => MkMember (catalogName l.login.name) l.login.contractId) (loweredLogins lp) of
    [] => refuseNotYet [] MigrationWithoutLoginContract
    m :: ms => case mkContract (m ::: ms) of
      RepeatedLogin n => refuseNotYet [] (LoginRepeated (catalogText n))
      ContractIs bundle =>
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
        let retaining = predecessorOf (snapshotsOf prev) bundle
            objects = map (carryObject (toBundle (loweredRobust lp))) (loweredObjects lp) ++ crossing in
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
        Done (publisherOf c lp, MkPrepared k root bundle retaining
<<<<<<< 05af8d7fc4d74fdb8faedd6715560422c166fdcb:compiler/src/Grizzle/Compile/Pipeline.idr
               (\committed => MkTarget root i.input.description i.advice bundle retaining objects (loweredCatalogue lp)
=======
        Done (MkPrepared k root bundle retaining
               (\committed, kept => MkTarget root i.input.description i.advice bundle retaining (objects ++ kept) (loweredCatalogue lp)
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
                                (loweredRobust lp) committed (installationCodebook c)))))
=======
        let retaining = windowOf (snapshotsOf prev) bundle
            objects = map (carryObject (toBundle (loweredRobust lp))) (loweredObjects lp) ++ crossing in
        Done (MkPrepared k root bundle retaining
               (MkTarget root i.input.description i.advice bundle retaining objects (loweredCatalogue lp)
                  (loweredRobust lp) (installationCodebook c)))))
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
=======
               (\committed, held => MkTarget root i.input.description i.advice bundle retaining objects (loweredCatalogue lp)
                                (loweredRobust lp) committed (installationCodebook c) laws held)))))
>>>>>>> 928c7ebf32b564e8dc264781b1ea98184114a079:compiler/compile/src/Grizzle/Compile/Pipeline.idr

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
<<<<<<< 05af8d7fc4d74fdb8faedd6715560422c166fdcb:compiler/src/Grizzle/Compile/Pipeline.idr
-- bundle: each installed installation's generation (sealed from the committed bundle: its committed publications and
-- reads). Its write functions' locks are its snapshot's recorded generation, which Migrate.Draft reads itself.
record Held where
  constructor MkHeld
=======
-- bundle: each installed installation's lock plan (its re-checked description lowered under the COMMITTED bundle's
-- imports, so its write functions are the ones still serving, Migrate.Draft.RunsBeside) and its generation (sealed from
-- the committed bundle: its committed publications and reads), with the laws no FOREIGN KEY checks that its committed
-- description holds (Lower.LawCheck). A fresh installation holds none of them.
record Held where
  constructor MkHeld
  plans : List (RootName, (Committed, List LawCheck))
>>>>>>> 928c7ebf32b564e8dc264781b1ea98184114a079:compiler/compile/src/Grizzle/Compile/Pipeline.idr
  generations : List Generation
  ||| Each installed installation's committed cross-installation objects (its source views at their committed
  ||| definitions and its barrier views over its committed reads, with their grants), as the committed bundle states
  ||| them, and the publishers each one's committed reads read.
  crossing : List (RootName, (List RootName, List (DbObject Grizzle.Lower.Locks.bundleEvidence)))

<<<<<<< 05af8d7fc4d74fdb8faedd6715560422c166fdcb:compiler/src/Grizzle/Compile/Pipeline.idr
-- The committed cross-installation objects a part keeps while a generation that reads them still serves: its own, when
-- its committed generation serves beside its next (`retaining`), and its source views, when a reader's committed
-- generation that reads them serves beside that reader's next. A kept view keeps its grants (Migrate.Draft revokes an
-- authority object the target no longer states), so a committed reader reads through its views until it retires.
keptOf : Held -> List Prepared -> Prepared -> List (DbObject Grizzle.Lower.Locks.bundleEvidence)
keptOf h ps p = case filter (\(r, _) => r == p.root) h.crossing of
  (_, (_, objs)) :: _ => if retains p || any readsAndRetains ps then objs else []
  [] => []
  where
    retains : Prepared -> Bool
    retains q = not (null q.retaining)
    readsAndRetains : Prepared -> Bool
    readsAndRetains q = retains q && (case filter (\(r, _) => r == q.root) h.crossing of
      (_, (publishers, _)) :: _ => elem p.root publishers
      [] => False)
=======
-- The plan an installation's draft runs beside and the laws its committed generation holds: its committed ones, or
-- none for a fresh installation.
planOf : Held -> RootName -> (Committed, List LawCheck)
planOf h root = case filter (\(r, _) => r == root) h.plans of
  (_, p) :: _ => p
  [] => (NothingCommitted, [])
>>>>>>> 928c7ebf32b564e8dc264781b1ea98184114a079:compiler/compile/src/Grizzle/Compile/Pipeline.idr

-- A committed bundle's refusals, each at the committed snapshot of the installation it names: the database's committed
-- descriptions no longer resolve against each other.
unresolvedAt : NonEmpty (Installation, (RootName, Chain, CheckedInstallation)) -> NonEmpty BundleRefusal -> Either Ice (NonEmpty Located)
unresolvedAt cs (MkNonEmpty r rs) = do
  l <- at r
  ls <- traverse at rs
  Right (MkNonEmpty l ls)
  where
    at : BundleRefusal -> Either Ice Located
    at x = case filter (\(_, (r, _)) => r == x.installation) (neToList cs) of
      (i, _) :: _ => Right (MkLocated (AtSnapshot (installationRoot i) [AtKey "description"])
                       (MkRefusal (InSnapshot [AtKey "description"])
                         (SnapshotUnreadable "a committed description whose imports resolve against their publishers' committed publications")))
      [] => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))

-- The held state of the request's installations: every installed one's committed snapshot re-checked (each refusal at
-- its snapshot), all of them checked together as the bundle they were (Check.Published.checkBundle: a committed bundle
-- that no longer resolves is refused at each snapshot it names), then each one's generation sealed from it.
heldOf : (0 pg : Pg19Assumed) -> List Prepared -> Either Answer Held
heldOf pg ps = case concatMap installed ps of
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
  [] => Right (MkHeld [] [])
=======
  [] => Right (MkHeld [] [] [])
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
  (x :: xs) => case decideAll (\(p, _) => p.checked.installation) (\(p, h) => mapOutcome (\c => (p.root, h, c)) (recheck pg (chainCurrent h))) (MkNonEmpty x xs) of
=======
  [] => Right (MkHeld [])
  (x :: xs) => case decideAll (\(p, _) => p.checked.installation) (\(_, h) => mapOutcome (\c => (h, c)) (recheck pg (chainCurrent h))) (MkNonEmpty x xs) of
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
    Left ice => Left (AnswerIce ice)
    Right (Left rs) => Left (AnswerRefused rs)
    Right (Right cs) =>
     let readBy : RootName -> List ObjKey
         readBy r = concatMap (\(_, (r', h, _)) => if r' == r then [] else concatMap (.deps) (snapshotObjects (chainCurrent h))) (neToList cs) in
     case checkBundle (neMap (\(_, (_, _, c)) => c) cs) of
      BundleIce ice => Left (AnswerIce ice)
      BundleRefused rs => Left (either AnswerIce AnswerRefused (unresolvedAt cs rs))
<<<<<<< 0488ba82f22ec93d3f209d0f583c394e1d3a5276:compiler/src/Grizzle/Compile/Pipeline.idr
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
      Bundled b0 => case lowerAll b0 fst (\(_, (r, _, _)) => r) planned cs of
=======
      Bundled b0 => case decideAll fst (planned b0 readBy) cs of
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
        Left ice => Left (AnswerIce ice)
        Right (Left rs) => Left (AnswerRefused rs)
        Right (Right plans) =>
          either (Left . AnswerIce) (\gs => Right (MkHeld (map (\(r, c, _) => (r, c)) (map snd (neToList plans))) gs
                                                         (map (\(r, _, x) => (r, x)) (map snd (neToList plans)))))
=======
      Bundled b0 => case lowerEach b0 fst (\(_, (r, _, _)) => r) planned (neToList cs) of
        Left ice => Left (AnswerIce ice)
        Right (MkSorted ((_, l) :: ls) _) => Left (AnswerRefused (MkNonEmpty l (map snd ls)))
        Right (MkSorted [] plans) =>
          either (Left . AnswerIce) (\gs => Right (MkHeld (map snd plans) gs))
>>>>>>> 99d9a734012958e7cd380ed6590516dffeae0787:compiler/compile/src/Grizzle/Compile/Pipeline.idr
            (traverse (\(_, (_, h, _)) => map generationOfBundle (sealedGeneration b0 (chainPredecessor h) (snapshotGeneration (chainCurrent h)).contract))
=======
      Bundled b0 =>
          either (Left . AnswerIce) (\gs => Right (MkHeld gs))
            (traverse (\(_, (h, _)) => map generationOfBundle (sealedGeneration b0 (chainPredecessor h) (snapshotGeneration (chainCurrent h)).contract))
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
                      (neToList cs))
  where
    installed : Prepared -> List (Prepared, Chain)
    installed p = case p.checked.history of
      Fresh => []
      Installed h => [(p, h)]
<<<<<<< 05af8d7fc4d74fdb8faedd6715560422c166fdcb:compiler/src/Grizzle/Compile/Pipeline.idr
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
    planned : BundleImports -> (Installation, (RootName, Chain, CheckedInstallation)) -> Outcome (Publisher, (RootName, Committed))
    planned ks (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c ks of
      Done lp => Done (publisherOf c lp, (r, CommittedPlan (loweredCatalogue lp) (loweredRobust lp)))
=======
    planned : CheckedBundle -> (RootName -> List ObjKey) -> (Installation, (RootName, Chain, CheckedInstallation))
           -> Outcome (RootName, Committed, (List RootName, List (DbObject Grizzle.Lower.Locks.bundleEvidence)))
    planned b0 readBy (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c (importsOf b0) of
      Done lp => mapOutcome (\objs => (r, CommittedPlan (loweredCatalogue lp) (loweredRobust lp)
                                                         (map objKey (loweredObjects lp) ++ map objKey objs) (readBy r),
                                       (nub (map contractPublisher (filter (\k => contractConsumer k == r) (bundleContracts b0))), objs)))
                   (publishedObjects r (installationSchema c) (loweredDerivedSources lp) (bundleContracts b0))
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
    planned : BundleImports -> (Installation, (RootName, Chain, CheckedInstallation)) -> Outcome (Publisher, (RootName, (Committed, List LawCheck)))
    planned ks (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c ks of
      Done lp => mapOutcome (\laws => (publisherOf c lp, (r, (CommittedPlan (loweredCatalogue lp) (loweredRobust lp), laws)))) (lawsOf r (snapshotCodebook s) c)
>>>>>>> 928c7ebf32b564e8dc264781b1ea98184114a079:compiler/compile/src/Grizzle/Compile/Pipeline.idr
      Refused _ => Refused (MkNonEmpty (MkRefusal (InSnapshot [AtKey "description"])
                     (SnapshotUnreadable "a description this compiler checks and lowers, to plan the generation still serving")) [])
      Internal ice => Internal ice
=======
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f

-- A refusal of a coordinated migration as a whole, at the root of one installation's description.
refusedAt : NonEmpty Prepared -> RootName -> NonEmpty Unimplemented -> Answer
refusedAt ps root constructs =
  let inst = case filter (\p => p.root == root) (neToList ps) of
        p :: _ => p.checked.installation
        [] => (head ps).checked.installation in
  either AnswerIce AnswerRefused (locatedIn inst (neMap (notYet []) constructs))
  where
    head : NonEmpty Prepared -> Prepared
    head (MkNonEmpty p _) = p

-- The installation a transition's refusal names: a reader whose read no longer resolves, or the first installation.
transitionRoot : RootName -> InstallationError -> RootName
transitionRoot _ (Unavailable v _) = v.root
transitionRoot _ (Incompatible v _ _ _) = v.root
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
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
-- (or none), under the window its draft keeps (Migrate.Draft.place), each refusal at its node. Every installation has its
=======
-- (or none), each refusal at its node. Every installation has its
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
-- part (coordinate drafts every request), so one without is the engine's own fault.
partChanges : NonEmpty Prepared -> List (Part Grizzle.Lower.Locks.bundleEvidence) -> Answer
partChanges ps parts = case decideAll (.checked.installation) changed ps of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right cs) => AnswerMigrations (neMap (\(_, rc) => rc) cs)
  where
    changed : Prepared -> Outcome (RootName, Change)
    changed p = case filter (\part => part.request.goal.root == p.root) parts of
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
      part :: _ => Done (p.root, changeOf part.draft)
=======
      part :: _ => Done (changeOf part.draft)
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
      [] => Internal (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))

heldDebug : (RootName, Committed) -> List String
heldDebug (r, CommittedPlan _ _ named others) = ("HELD-" ++ userNameText r ++ "-named-" ++ show (length named)) :: map (\k => concat (keyParts k)) (filter (\k => any (\p => p == "__grizzle__Qsk__published") (keyParts k)) others)
heldDebug (r, NothingCommitted) = ["HELD-" ++ userNameText r ++ "-nothing"]

debugOf : Unsequenced ObjKey -> List String
debugOf EndsElsewhere = ["DEBUG-ends-elsewhere"]
debugOf (StepOutOfOrder n m) = ("DEBUG-step-" ++ show n) :: case m of
  CreatedPresent o => "created-present" :: keyParts o
  DependencyAbsent o d => "dependency-absent" :: keyParts o ++ ["->"] ++ keyParts d
  OwnerAbsent o d => "owner-absent" :: keyParts o ++ ["->"] ++ keyParts d
  OwnerAttached o d => "owner-attached" :: keyParts o ++ ["->"] ++ keyParts d
  DroppedAbsent o => "dropped-absent" :: keyParts o
  DroppedWhileUsed o => "dropped-while-used" :: keyParts o
  AlteredAbsent o => "altered-absent" :: keyParts o
  RequiredAbsent o => "required-absent" :: keyParts o
  UnmodeledChange _ => ["unmodeled"]

-- The bundle's one coordinated migration (Migrate.Coordinated): every installation's request (its target and the
-- generation it advances to, reading what its imports read of its publishers' publications), the committed generations
-- and the inventory the request states (migrate new reads no database: the installed roots are those with a committed
-- snapshot, the fresh ones those without); each installation's folder from its own draft, publishers before readers, all
-- of their changes verified as one transaction. Nothing to write anywhere is every installation unchanged.
coordinatedOf : (0 pg : Pg19Assumed) -> MigrationAuth -> CheckedBundle -> NonEmpty Prepared -> Answer
coordinatedOf pg auth b ps =
  let all = neToList ps
      firstRoot = case ps of MkNonEmpty p _ => p.root
      inv = MkInventory (concatMap (\p => case p.checked.history of { Installed _ => [p.root]; Fresh => [] }) all)
                        (concatMap (\p => case p.checked.history of { Fresh => [p.root]; Installed _ => [] }) all) in
  case heldOf pg all of
    Left a => a
<<<<<<< 05af8d7fc4d74fdb8faedd6715560422c166fdcb:compiler/src/Grizzle/Compile/Pipeline.idr
<<<<<<< 2c6f02ae12882b53de8400a4cf6bd15d420f330c
<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
    Right held => case traverse (\p => map (\g => MkRequest (snapshotsOf p.checked.history) g (p.goal (planOf held p.root)) ({ retires := p.checked.installation.retires, steps := p.checked.installation.steps } auth)) (successorOf b p)) all of
=======
    Right held => case traverse (\p => map (\g => MkRequest (snapshotsOf p.checked.history) g p.goal auth) (successorOf b p)) all of
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f
=======
    Right held => case traverse (\p => map (\g => MkRequest (snapshotsOf p.checked.history) g (p.goal (planOf held p.root) (keptOf held all p)) ({ retires := p.checked.installation.retires } auth)) (successorOf b p)) all of
>>>>>>> 91611bd80bbb85e04c2578227cddf0026e7cb64e
=======
    Right held => case traverse (\p => map (\g => MkRequest (snapshotsOf p.checked.history) g (uncurry p.goal (planOf held p.root)) ({ retires := p.checked.installation.retires, steps := p.checked.installation.steps } auth)) (successorOf b p)) all of
>>>>>>> 928c7ebf32b564e8dc264781b1ea98184114a079:compiler/compile/src/Grizzle/Compile/Pipeline.idr
     Left ice => AnswerIce ice
     Right rqs => case coordinate pg inv held.generations rqs of
      Right c => partChanges ps (coordinatedParts c)
      Left NothingToApply => AnswerMigrations (neMap (\p => (p.root, Unchanged)) ps)
      Left (Drafts (MkNonEmpty d ds)) => drafts (d :: ds)
      Left (Installations e) => refusedAt ps (transitionRoot firstRoot e) (MkNonEmpty BundleReadsUnresolved [])
      Left (ReadCycle (MkNonEmpty r _)) => refusedAt ps r (MkNonEmpty InstallationsReadEachOther [])
      Left (Locks us) => refusedAt ps firstRoot (neMap (StatementOutsideTransaction . unsafeStatement) us)
      Left (RetainedReads r) => refusedAt ps r (MkNonEmpty RetainedLoginReadsLess [])
      Left (OutOfOrder u) => refusedAt ps firstRoot (MkNonEmpty (ChangingInstalled KView (debugOf u ++ concatMap heldDebug held.plans)) [])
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
      andThen (checkInstallation pg (Installed (snapshotCodebook s)) authorsOnly (unspanned (snapshotDesc s) (MkEmitMap []))) (\c =>
      let cs = installationSchema c in
      andThen (checkStamps cs) (\stamps =>
      andThen (baseRender cs (sqlNamesOf (snapshotRoot s) (snapshotCodebook s))) (\render =>
      andThen (lawChecks cs render) (\laws =>
      Done (case seedsOf (snapshotRoot s) cs stamps of
              Left rs => Left rs
              Right seeds => crossingOf s seeds laws x.source)))))

||| The answer to one request: every installation checked once (Check.Installation.checkInstallation), the request's
||| installations checked together (Check.Published.checkBundle), and each installation's CheckedInstallation carried
||| to what the request computes (throughAll): a generate lowers and emits it and answers every installation's outputs;
||| what is not computed yet, and every request a migrateNew or a plan makes, is refused at its declaration or
||| description. A refusal of one installation, pass or statement hides no other's: a refused request answers every
||| refusal of every installation and pass; outputs are answered only when none refused.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer pg (Generate is) = case throughAll pg is generatedOf of
  Left ice => AnswerIce ice
  Right (RefusedThrough rs) => AnswerRefused rs
  Right (AllThrough _ es) => case outputsOf es of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right o) => AnswerGenerated o
answer pg (MigrateNew ds auth) =
  -- the authorization is decided beside the installations: a refusal of either hides none of the other's
  case (authorized, throughAll pg (neMap (.installation) ds) preparedOf) of
    (Left ice, _) => AnswerIce ice
    (_, Left ice) => AnswerIce ice
    (Right (Left (MkNonEmpty l ls)), Right (RefusedThrough (MkNonEmpty r rs))) => AnswerRefused (MkNonEmpty l (ls ++ r :: rs))
    (Right (Left ls), Right (AllThrough _ _)) => AnswerRefused ls
    (Right (Right _), Right (RefusedThrough rs)) => AnswerRefused rs
    (Right (Right ma), Right (AllThrough b prepared)) => coordinatedOf pg ma b (neMap snd prepared)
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
answer pg (Plan ps _) =
  -- every installation the bundle admits is refused PlanCommand beside every refusal of the checks
  case checkedStage pg ps of
    Left ice => AnswerIce ice
    Right (checkRefusals, stage) => case sortAll (.installation) (\_ => the (Outcome Void) (refuseNotYet [] PlanCommand)) (bundled stage) of
      Left ice => AnswerIce ice
      Right (MkSorted planRefusals _) => case inRequestOrder (neToList ps) (checkRefusals ++ planRefusals) of
        l :: ls => AnswerRefused (MkNonEmpty l ls)
        [] => AnswerIce (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))
  where
    bundled : BundleStage -> List Checked
    bundled NoneBundled = []
    bundled (BundledOf ks _) = neToList ks

answer pg (Cross x) = crossed pg x
