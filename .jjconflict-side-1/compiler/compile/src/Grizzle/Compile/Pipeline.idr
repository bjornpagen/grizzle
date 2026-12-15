||| The stub of grizzle-compile's pipeline: it answers every request the protocol admits with what the engine can
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| already decide, until lane C-MAIN replaces this module with the whole pipeline (architecture v6 section 3).
|||
||| What it decides: every refusal of Check.Schema's checkSchema, at the innermost node of its path; a name declared
||| twice in one namespace of an installation, GZ0104, at the later declaration's node, naming the first's schema; and,
||| for an installation refused nothing, its admin module, documents and reports at the description itself, and each
||| export of its EmitMap at the node of the declaration it exports, refused GZ0090 (this engine generates no output
||| yet). So every generate request is answered refused: the stub never answers an output it did not compute.
||| migrateNew and plan are checked alike, and an installation the checks refuse nothing is refused GZ0090 at its
||| description. Each installation's input arrives decoded (Grizzle.Compile.Cli); the committed snapshot is not read.
module Grizzle.Compile.Pipeline

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer

%default total

-- The key a name is unique under: its namespace and the name.
record NameKey where
  constructor MkNameKey
  space : Namespace
  name  : String


Eq NameKey where
  a == b = a.space == b.space && a.name == b.name

Ord NameKey where
  compare a b = case compare a.space b.space of
    EQ => compare a.name b.name
    o  => o

-- The kind of declaration each array member of a Schema node holds, for the kinds whose every member has a name
-- unique across the Desc. Constraints (named only as tuple constraints, per relation) and
-- policies (no name) are not declarations of a namespace.
arrayKind : String -> Lookup DeclKind
arrayKind "refinements"    = Found DeclRefinement
arrayKind "enumerations"   = Found DeclEnumeration
arrayKind "sums"           = Found DeclSum
arrayKind "relations"      = Found DeclRelation
arrayKind "lockGroups"     = Found DeclLockGroup
arrayKind "functions"      = Found DeclFunction
arrayKind "claims"         = Found DeclClaims
arrayKind "queries"        = Found DeclQuery
arrayKind "updatePrograms" = Found DeclUpdateProgram
arrayKind "principals"     = Found DeclPrincipal
arrayKind "loginRoles"     = Found DeclLoginRole
arrayKind "endpoints"      = Found DeclEndpoint
arrayKind "flows"          = Found DeclFlow
arrayKind _                = Missing

-- One declaration of a Desc: its kind, schema and name, and its path under the description.
record Declared where
  constructor MkDeclared
  kind : DeclKind
  name : QualName
  path : JsonPath

keyOf : Declared -> NameKey
keyOf d = MkNameKey (declNamespace d.kind) d.name.name

nameOf : Json -> Lookup String
nameOf (JObject ms) = case member "name" ms of
  Found (JString n) => Found n
  _                 => Missing
nameOf _ = Missing

-- The named declarations of one array of one schema, onto `acc` in reverse order of the text.
declaredIn : SchemaName -> Nat -> String -> DeclKind -> Nat -> List Json -> List Declared -> List Declared
declaredIn _  _ _ _ _ []        acc = acc
declaredIn sc i m k j (d :: ds) acc = case nameOf d of
  Found n => declaredIn sc i m k (S j) ds
               (MkDeclared k (MkQualName sc n) [AtKey "schemas", AtIndex i, AtKey m, AtIndex j] :: acc)
  Missing => declaredIn sc i m k (S j) ds acc

declaredInSchema : SchemaName -> Nat -> List (String, Json) -> List Declared -> List Declared
declaredInSchema _  _ []             acc = acc
declaredInSchema sc i ((m, v) :: ms) acc = case (arrayKind m, v) of
  (Found k, JArray ds) => declaredInSchema sc i ms (declaredIn sc i m k 0 ds acc)
  _                    => declaredInSchema sc i ms acc

-- Each layer is itself a declaration (a schema export names it), at its own node; the layers' names are distinct by
-- Grizzle.Desc.Decode (a second layer of one name is no description), in a namespace of their own.
declaredInSchemas : Nat -> List Json -> List Declared -> List Declared
declaredInSchemas _ []        acc = acc
declaredInSchemas i (s :: ss) acc = case (s, nameOf s) of
  (JObject ms, Found n) =>
    let sc = MkSchemaName n in
    declaredInSchemas (S i) ss
      (declaredInSchema sc i ms (MkDeclared DeclSchema (MkQualName sc n) [AtKey "schemas", AtIndex i] :: acc))
  _                     => declaredInSchemas (S i) ss acc

-- Every named declaration of a description (its canonical value), in the order of its canonical text.
declarations : Json -> List Declared
declarations json = case json of
  JObject ms => case member "schemas" ms of
    Found (JArray ss) => reverse (declaredInSchemas 0 ss [])
    _                 => []
  _ => []

-- A name declared twice in one namespace: each declaration after the first is refused at its path, naming the
-- first's schema. One pass, each key looked up in an ordered map: O(n log n) in the declarations.
twice : TotalMap NameKey SchemaName -> List Declared -> List (JsonPath, Refusal) -> List (JsonPath, Refusal)
twice _    []        acc = reverse acc
twice seen (d :: ds) acc = case lookupMap (keyOf d) seen of
  Missing     => twice (insertMap (keyOf d) d.name.schema seen) ds acc
  Found first =>
    twice seen ds ((d.path, MkRefusal (InDescription d.path) (DeclaredTwice d.kind d.name first)) :: acc)

-- A construct this engine does not compute yet, refused at one path of the description: the one site such a refusal
-- is made, so its path and its `at` are one value.
notImplementedAt : JsonPath -> String -> (JsonPath, Refusal)
notImplementedAt path construct = (path, MkRefusal (InDescription path) (NotImplemented construct))

-- An export the stub cannot generate: refused at the node of the declaration it exports (by kind and name); an export
-- of no declaration of the description at the description itself (node 0).
unimplemented : List Declared -> Export -> (JsonPath, Refusal)
unimplemented declared e =
  notImplementedAt (exported declared) ("generating the schema module " ++ e.modulePath.text)
  where
    exported : List Declared -> JsonPath
    exported [] = []
    exported (d :: ds) = if d.kind == e.kind && d.name.name == e.name.text then d.path else exported ds

-- A refusal of the description, at its path. Check.Schema refuses only nodes of the description; a refusal anywhere
-- else is an internal error of this stub, which reads nothing else.
describedAt : Refusal -> Either Ice (JsonPath, Refusal)
describedAt r = case r.at of
  InDescription p => Right (p, r)
  _ => Left (MkIce "Compile.Pipeline: a refusal of checkSchema stands outside the description")

-- Check.Schema's refusals of a description, each at its path.
schemaRefusals : SemanticDesc -> Either Ice (List (JsonPath, Refusal))
schemaRefusals desc = case checkSchema desc of
  Done _ => Right []
  Refused (MkNonEmpty r rs) => traverse describedAt (r :: rs)
  Internal ice => Left ice

-- What a request computes for an installation the checks refused nothing, which this stub does not compute yet: a
-- generate's outputs, a migrateNew's draft, or a plan's verdict.
data Pending : Type where
  Outputs  : Pending
  Drafting : Pending
  Planning : Pending

-- What the stub refuses for a pending computation, never none: a generate's admin module, documents and reports at the
-- description (node 0) and every export of its EmitMap at its declaration's node, so the stub answers no generated
-- output at all; a migrateNew's draft or a plan's verdict at the description.
pendingRefusals : Pending -> Installation -> List Declared -> NonEmpty (JsonPath, Refusal)
pendingRefusals Outputs i declared =
  MkNonEmpty
    (notImplementedAt [] ("generating installation " ++ installationRoot i ++ "'s admin module, documents and reports"))
    (map (unimplemented declared) i.input.emit.exports)
pendingRefusals Drafting _ _ = MkNonEmpty (notImplementedAt [] "grizzle migrate new (drafting a migration)") []
pendingRefusals Planning _ _ =
  MkNonEmpty (notImplementedAt [] "grizzle plan (deciding the drafts against the running bindings)") []

-- An installation's refusals, each at its path, never none: Check.Schema's and the names declared twice, for every
-- request kind; else, the installation refused nothing, what the request would compute for it.
installationRefusals : Pending -> Json -> Installation -> Either Ice (NonEmpty (JsonPath, Refusal))
installationRefusals pending json i = do
  checked <- schemaRefusals i.input.description
  let declared = declarations json
  Right (case checked ++ twice emptyMap declared [] of
           (r :: rs) => MkNonEmpty r rs
           []        => pendingRefusals pending i declared)

-- Whether `path` names a value of `json`.
reaches : Json -> JsonPath -> Bool
reaches _            []               = True
reaches (JObject ms) (AtKey k :: p)   = case member k ms of
  Found v => reaches v p
  Missing => False
reaches (JArray xs)  (AtIndex n :: p) = case indexList n xs of
  Found v => reaches v p
  Missing => False
reaches _            _                = False

-- Each refusal at the innermost node of its path: the deepest prefix of the path that names an object of the
-- installation's description. A node is an object (the protocol's At, which the command line locates through the
-- input's SpanTable at the TypeScript line that built it), so a refusal of a member that is no object (a relation's
-- key, one name of it) is answered at the object holding it; the description itself, node 0, holds every path. A path
-- naming no value of the description is an internal error. Every prefix of every path is indexed in one pass over the
-- description (Desc.Encode.nodeIndexes).
prefixesLongest : JsonPath -> List JsonPath
prefixesLongest p = go (reverse p)
  where
    go : List JsonSegment -> List JsonPath
    go []          = [[]]
    go (s :: rest) = reverse (s :: rest) :: go rest

-- The innermost node among a path's `k` prefixes' indices (longest first), and the indices after them.
innermost : Lookup Nat -> Nat -> List (Lookup Nat) -> Either Ice (Lookup Nat, List (Lookup Nat))
innermost got       Z     ns        = Right (got, ns)
innermost _         (S _) []        = Left (MkIce "Compile.Pipeline: nodeIndexes answered fewer indices than paths")
innermost Missing   (S k) (n :: ns) = innermost n k ns
innermost (Found m) (S k) (_ :: ns) = innermost (Found m) k ns

locate : SemanticDesc -> Json -> String -> NonEmpty (JsonPath, Refusal) -> Either Ice (NonEmpty Located)
locate d json root (MkNonEmpty r rs) = do
  (l, after) <- one r (nodeIndexes d (concatMap (prefixesLongest . fst) (r :: rs)))
  (ls, rest) <- many rs after
  case rest of
    [] => Right (MkNonEmpty l ls)
    _  => Left (MkIce "Compile.Pipeline: nodeIndexes answered more indices than paths")
  where
    one : (JsonPath, Refusal) -> List (Lookup Nat) -> Either Ice (Located, List (Lookup Nat))
    one (p, x) ns =
      if not (reaches json p)
        then Left (MkIce ("Compile.Pipeline: a refusal's path names nothing of its description: " ++ printJsonPath p))
        else do
          (node, later) <- innermost Missing (length (prefixesLongest p)) ns
          case node of
            Found n => Right (MkLocated (AtNode root n) x, later)
            Missing => Left (MkIce ("Compile.Pipeline: no node holds the refusal at " ++ printJsonPath p))
    many : List (JsonPath, Refusal) -> List (Lookup Nat) -> Either Ice (List Located, List (Lookup Nat))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Desc.Located
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Check.Schema.Stamp
import Grizzle.Check.Published
import Grizzle.Check.Access
import Grizzle.Logical.Program
import Grizzle.Logical.Build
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A request's imports, as each of its installations is lowered.
importsOf : CheckedBundle -> BundleImports
importsOf b = MkBundleImports (bundleContracts b) (bundleMembers b)

export
loweredOf : InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome Lowered
=======
export
loweredOf : InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export
loweredOf : InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export
loweredOf : InstallerPrivilege -> AdviceMode -> BundleImports -> CheckedInstallation -> Outcome (Publisher, Lowered)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loweredOf installer advice ks c =
  andThen (lower installer advice c ks) (\lp =>
    let objects = loweredObjects lp
        typed = objExtensions objects in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    mapOutcome (\crossing => MkLowered (loweredPrograms lp) (loweredLogins lp) (loweredEndpoints lp) typed
                               (demandOf (freshHeld runnerHeld (BtreeGist :: typed) (objects ++ crossing))))
=======
    mapOutcome (\crossing => (publisherOf c lp, MkLowered (loweredPrograms lp) (loweredLogins lp) (loweredEndpoints lp) typed
                               (demandOf (freshHeld runnerHeld (BtreeGist :: typed) (objects ++ crossing)))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    mapOutcome (\crossing => (publisherOf c lp, MkLowered (loweredPrograms lp) (loweredLogins lp) (loweredEndpoints lp) typed
                               (demandOf (freshHeld runnerHeld (BtreeGist :: typed) (objects ++ crossing)))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    mapOutcome (\crossing => (publisherOf c lp, MkLowered (loweredPrograms lp) (loweredLogins lp) (loweredEndpoints lp) typed
                               (demandOf (freshHeld runnerHeld (BtreeGist :: typed) (objects ++ crossing)))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
      withPrograms = foldl (\m, p => case lookupMap (programKey p.programPath.declKind p.programPath.declName.name) byKey of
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
    manifestsIn mo ps = andThen (gatherAll (servedBy lw.logins) ps) $ \ss => gatherAll (\(e, fm) => manifestDecl ss e.exportName fm)
=======
    manifestsIn mo ps = andThen (gatherAll (servedBy lw.logins) ps) $ \ss => mapOutcome concat $ gatherAll (\(e, fm) => manifestDecl ss e.exportName fm)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- What one installation generates: its schema modules' pairs, its admin module's text, its reports and its documents.
record Emitted where
  constructor MkEmitted
  modules   : TotalMap ProjectPath ModulePair
  admin     : String
  reports   : TotalMap String String
  documents : TotalMap DocumentKey Json
  publications : TotalMap String String
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The documents, by file: each login's OpenAPI document (`openapi/<root>/<login>.json`), from its HTTP endpoints'
-- routes, and its MCP catalogue (`mcp/<root>/<login>.json`), from its MCP endpoints (a login with none of either has
-- no such document).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
documentsOf : Installation -> Lowered -> Outcome (TotalMap DocumentKey Json)
documentsOf i lw = mapOutcome (mapFromList . concat) (gatherAll document lw.endpoints)
  where
    document : LoginEndpoints -> Outcome (List (DocumentKey, Json))
    document e =
      mapOutcome (\ds => map (\d => (MkDocumentKey OpenApi (installationRoot i) (loginExport e.spec), d)) ds
                       ++ map (\d => (MkDocumentKey Mcp (installationRoot i) (loginExport e.spec), d)) (mcpCatalogue e.spec e.mcp))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
documentsOf : RootName -> Lowered -> Outcome (TotalMap DocumentKey Json)
documentsOf root lw = mapOutcome (mapFromList . concat) (gatherAll document lw.endpoints)
  where
    document : LoginEndpoints -> Outcome (List (DocumentKey, Json))
    document e =
      mapOutcome (\ds => map (\d => (MkDocumentKey OpenApi root e.spec.login.declared, d)) ds
                       ++ map (\d => (MkDocumentKey Mcp root e.spec.login.declared, d)) (mcpCatalogue e.spec e.mcp))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (openApiDocument e.spec e.spec.login.contractId e.http)

-- Every export's value is in its module: a login role's module value is not computed yet (N-EMIT's LoginSpec), and a
-- program the lowering did not lower is refused, each at its declaration (the checked emit map's, Check.Catalogue's
-- exports, so every export is its declaration and none is looked up again by name).
exportsComputed : CheckedInstallation -> Lowered -> Outcome ()
exportsComputed c lw = mapOutcome (const ()) (gatherAll (computed (installationSchema c)) (exports (installationSchema c)))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    lowered : TotalMap (DeclKind, String) ()
    lowered = foldl (\m, l => insertMap (programKey DeclLoginRole (loginExport l)) () m)
                (foldl (\m, p => insertMap (programKey p.programPath.declKind p.programPath.declName.name) () m) emptyMap lw.programs)
                lw.logins
    computed : (s : CheckedSchema) -> CheckedExport s -> Outcome ()
    computed s x = let (_ ** d) = x.decl
                       path = declPath (envOf s) d in
      if (isProgram path.declKind || path.declKind == DeclLoginRole) && not (memberMap (programKey path.declKind path.declName.name) lowered)
        then refuseNotYet (declAt (envOf s) d) (LoweringExport path)
        else Done ()
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- Each lowered program by its declaration; each lowered login by its declared name.
    programs : TotalMap DeclPath ()
    programs = foldl (\m, p => insertMap p.programPath () m) emptyMap lw.programs
    lowered : DeclPath -> Bool
    lowered path =
      if path.declKind == DeclLoginRole then any (\l => userNameText l.login.declared == path.declName.name) lw.logins
      else not (isProgram path.declKind) || memberMap path programs
    computed : (s : CheckedSchema) -> CheckedExport s -> Outcome ()
    computed s x = let (_ ** d) = x.decl
                       path = declPath (envOf s) d in
      if lowered path then Done () else refuseNotYet (declAt (envOf s) d) (LoweringExport path)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- One publication's pin entry, by its layer-qualified name: its definition digest, its name and its relation's.
pinEntry : (s : CheckedSchema) -> Decl (envOf s) KPublication -> (String, Json)
pinEntry s p =
  let dotted = \q : QualName => q.schema.schemaText ++ "." ++ q.name
      name = dotted (declName (envOf s) p) in
  (name, JObject [ ("definition", JString (digestHex (publicationDefinition s p)))
                 , ("publication", JString name)
                 , ("relation", JString (dotted (declName (envOf s) (publicationRelation s p)))) ])

-- An installation's publication pins, the text of `publications/<root>.json` keyed by its root (Answer's publications;
-- none for an installation that publishes nothing): each publication by its layer-qualified name, ascending, with the
-- relation it projects and its definition digest (Check.Catalogue.publicationDefinition), exactly the pin an importer
-- states and GZ1110 compares, so an importer copies it from this file.
pinsOf : CheckedInstallation -> TotalMap String String
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- One publication's pin entry, by its layer-qualified name (whose order, schema then name, is its dotted text's: every
-- name's characters follow '.'): its definition digest, its name and its relation's.
pinEntry : (s : CheckedSchema) -> Decl (envOf s) KPublication -> (QualName, Json)
pinEntry s p =
  let dotted = \q : QualName => q.schema.schemaText ++ "." ++ q.name
      name = declName (envOf s) p in
  (name, JObject [ ("definition", JString (digestHex (publicationDefinition s p)))
                 , ("publication", JString (dotted name))
                 , ("relation", JString (dotted (declName (envOf s) (publicationRelation s p)))) ])

-- An installation's publication pins, the text of `publications/<root>.json` (Answer's publications, keyed by its root;
-- none for an installation that publishes nothing): each publication by its layer-qualified name, ascending, with the
-- relation it projects and its definition digest (Check.Catalogue.publicationDefinition), exactly the pin an importer
-- states and GZ1110 compares, so an importer copies it from this file.
pinsOf : CheckedInstallation -> PublicationPins
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pinsOf c =
  let s = installationSchema c
      e = envOf s
      entries = sortBy (\a, b => compare (fst a) (fst b)) (map (pinEntry s) (declarations (envOf s) KPublication)) in
  case entries of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    [] => emptyMap
    _ :: _ =>
      let root = userNameText (schemaRoot e) in
      insertMap root (printJson (JObject [ ("format", JString "grizzle.publications")
                                         , ("publications", JArray (map snd entries))
                                         , ("root", JString root)
                                         , ("version", JInt 1) ]) ++ "\n") emptyMap
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [] => NoPublications
    _ :: _ =>
      PinsText (printJson (JObject [ ("format", JString "grizzle.publications")
                                   , ("publications", JArray (map snd entries))
                                   , ("root", JString (userNameText (schemaRoot e)))
                                   , ("version", JInt 1) ]) ++ "\n")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- One installation's generated outputs, from its one check: the lowering, then the emitted modules, the admin module
-- (its position in the bundle's apply order and its owner fence read off the bundle), the documents and every export's value, each decided on
-- its own so every refusal is answered together.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
generatedOf : CheckedBundle -> Checked -> Outcome Emitted
generatedOf b (MkChecked i _ c den origin) =
  let root = schemaRoot (envOf (installationSchema c)) in
  -- every refusal of a node den added (a lowering's, an emitter's) stands at its flow, as a check's does
  fromOrigin origin (andThen (loweredOf i.installer i.advice (importsOf b) c) (\lw =>
  mapOutcome (\(ms, (admin, (docs, ()))) => MkEmitted ms admin emptyMap docs (pinsOf c))
    (both (modulesOf i.input.emit.exports den lw)
          (both (mapOutcome (\(n, own) => adminText root n own lw.extensions lw.migrationLocks) (both (positionOf b root) (fenceOf b root))) (both (documentsOf i lw) (exportsComputed c lw))))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
generatedOf : CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, Emitted)
generatedOf b ks (MkChecked i _ c den origin) =
  let root = schemaRoot (envOf (installationSchema c)) in
  -- every refusal of a node den added (a lowering's, an emitter's) stands at its flow, as a check's does
  fromOrigin origin (andThen (loweredOf i.installer i.advice ks c) (\(pub, lw) =>
  mapOutcome (\(ms, (admin, (docs, ()))) => (pub, MkEmitted root ms admin docs (pinsOf c)))
    (both (modulesOf i.input.emit.exports den lw)
          (both (mapOutcome (\(n, own) => adminText root n own lw.extensions lw.migrationLocks) (both (positionOf b root) (fenceOf b root))) (both (documentsOf root lw) (exportsComputed c lw))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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

-- The contract a generation may keep beside its own: the committed generation's, when it serves another one. Whether
-- it does is the draft's (Migrate.Draft.place: adjacent, or alone when the generations cannot serve together and the
-- installation declares the retirement); a generation serving the committed contract again keeps none.
predecessorOf : History Snapshot -> InstallationContract -> List InstallationContract
predecessorOf Fresh _ = []
predecessorOf (Installed old) bundle =
  let committed = snapshotCurrent old in
  if contractId committed == contractId bundle then [] else [committed]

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    many []        ns = Right ([], ns)
    many (y :: ys) ns = do
      (l, after) <- one y ns
      (ls, rest) <- many ys after
      Right (l :: ls, rest)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- One installation's refusals, each at its node.
refusedOf : Pending -> Installation -> Either Ice (NonEmpty Located)
refusedOf pending i =
  let described = i.input.description
      json = encodeDescJson described in
  installationRefusals pending json i >>= locate described json (installationRoot i)

-- Every installation's refusals, in the request's order, as an answer.
checkAll : Pending -> NonEmpty Installation -> Answer
checkAll pending (MkNonEmpty i is) = case go of
  Left ice => AnswerIce ice
  Right rs => AnswerRefused rs
  where
    go : Either Ice (NonEmpty Located)
    go = do
      first <- refusedOf pending i
      others <- traverse (refusedOf pending) is
      Right (neConcat (MkNonEmpty first others))

||| The answer to one request: every request kind is checked alike (Check.Schema, the names declared twice), and an
||| installation the checks refuse nothing is refused what the request would compute, which the stub does not yet.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer _ (Generate is)     = checkAll Outputs is
answer _ (MigrateNew ds _) = checkAll Drafting (neMap (.installation) ds)
answer _ (Plan ps _)       = checkAll Planning (neMap (.installation) ps)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- One installation's outcome: its value, or its refusals each at its node.
data Decided : Type -> Type where
  Computed : a -> Decided a
  Refusing : NonEmpty Located -> Decided a

decide : (x -> Installation) -> (x -> Outcome a) -> x -> Either Ice (Decided a)
decide inst f x = case f x of
  Done v => Right (Computed v)
  Internal ice => Left ice
  Refused rs => map Refusing (locatedIn (inst x) rs)

-- Every installation's outcome, in the request's order: every refusal of every installation when any refuses, else each
-- one's value.
decideAll : (x -> Installation) -> (x -> Outcome a) -> NonEmpty x -> Either Ice (Either (NonEmpty Located) (NonEmpty (Installation, a)))
decideAll inst f (MkNonEmpty i is) = do
  d <- decide inst f i
  ds <- traverse (\j => map (\x => (inst j, x)) (decide inst f j)) is
  Right (collect (MkNonEmpty (inst i, d) ds))
  where
    refusals : List (Installation, Decided a) -> List Located
    refusals = concatMap (\(_, d) => case d of
                                         Refusing (MkNonEmpty l ls) => l :: ls
                                         Computed _ => [])
    computed : List (Installation, Decided a) -> List (Installation, a)
    computed = concatMap (\(j, d) => case d of
                                        Computed x => [(j, x)]
                                        Refusing _ => [])
    collect : NonEmpty (Installation, Decided a) -> Either (NonEmpty Located) (NonEmpty (Installation, a))
    collect (MkNonEmpty (j, d) rest) = case (d, refusals rest) of
      (Refusing ls, more) => Left (appendNE ls more)
      (Computed _, l :: ls) => Left (MkNonEmpty l ls)
      (Computed x, []) => Right (MkNonEmpty (j, x) (computed rest))
      where
        appendNE : NonEmpty Located -> List Located -> NonEmpty Located
        appendNE (MkNonEmpty l ls) more = MkNonEmpty l (ls ++ more)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each installation lowered once, in the bundle's apply order (publishers before their importers), under the bundle's
-- contracts and the installations lowered before it as their own lowerings left them (Lower.Publisher): no lowering
-- plans another installation, so each refusal stands in the answer of the installation that made it, at that
-- installation's node. An importer of an installation that refused is not lowered (its publisher's refusals refuse
-- the request); its outcomes in the request's order otherwise.
lowerAll : CheckedBundle -> (x -> Installation) -> (x -> RootName) -> (BundleImports -> x -> Outcome (Publisher, a))
        -> NonEmpty x -> Either Ice (Either (NonEmpty Located) (NonEmpty (Installation, a)))
lowerAll b inst rootOf f xs =
  case applyOrder (map rootOf (neToList xs)) (map (\k => (contractPublisher k, contractConsumer k)) (bundleContracts b)) of
    Cyclic _ => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))
    Grizzle.Base.Collections.Ordered order => do
      done <- walk order [] emptyMap
      let refusals = concatMap (\x => case lookupMap (rootOf x) done of
                                         Found (Refusing (MkNonEmpty l ls)) => l :: ls
                                         _ => []) (neToList xs)
      case refusals of
        (l :: ls) => Right (Left (MkNonEmpty l ls))
        [] => map Right (traverseNE (\x => case lookupMap (rootOf x) done of
                                              Found (Computed a) => Right (inst x, a)
                                              _ => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))) xs)
  where
    publishers : RootName -> List RootName
    publishers r = map contractPublisher (filter (\k => contractConsumer k == r) (bundleContracts b))
    walk : List RootName -> List (RootName, Publisher) -> TotalMap RootName (Decided a)
        -> Either Ice (TotalMap RootName (Decided a))
    walk [] _ done = Right done
    walk (r :: rs) lowered done = case findFirst (\x => rootOf x == r) (neToList xs) of
      Missing => walk rs lowered done
      Found x =>
        if any (\p => not (any (\(q, _) => q == p) lowered)) (publishers r) then walk rs lowered done
        else case f (MkBundleImports (bundleContracts b) lowered) x of
          Done (pub, a) => walk rs ((r, pub) :: lowered) (insertMap r (Computed a) done)
          Refused rs' => do
            ls <- locatedIn (inst x) rs'
            walk rs lowered (insertMap r (Refusing ls) done)
          Internal ice => Left ice
    traverseNE : (x -> Either Ice y) -> NonEmpty x -> Either Ice (NonEmpty y)
    traverseNE g (MkNonEmpty a as) = do
      y <- g a
      ys <- traverse g as
      Right (MkNonEmpty y ys)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each bundle refusal at the installation it names: a root the request does not hold is an internal error.
bundleLocated : NonEmpty Checked -> NonEmpty BundleRefusal -> Either Ice (NonEmpty Located)
bundleLocated ks (MkNonEmpty r rs) = do
  MkNonEmpty l ls <- at r
  more <- traverse at rs
  Right (MkNonEmpty l (ls ++ concatMap neToList more))
  where
    at : BundleRefusal -> Either Ice (NonEmpty Located)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    at x = case filter (\k => installationRoot k.installation == userNameText x.installation) (neToList ks) of
=======
    at x = case filter (\k => (installationRoot k.installation).text == userNameText x.installation) (neToList ks) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    at x = case filter (\k => (installationRoot k.installation).text == userNameText x.installation) (neToList ks) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    at x = case filter (\k => (installationRoot k.installation).text == userNameText x.installation) (neToList ks) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      k :: _ => locatedIn k.installation (MkNonEmpty x.refusal [])
      [] => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))

-- Every installation checked once, under the codebook its own history holds (checkedOf), then the request's
-- installations checked together (Check.Published.checkBundle: each import against its publisher's publication,
-- GZ1101-GZ1110). The bundle check reads checked installations, so it runs only once every installation's own check
-- passes: an installation's own refusals are answered beside the others' outcomes, never with a bundle refusal invented
-- for it.
checkedAll : (0 pg : Pg19Assumed) -> NonEmpty Installation
          -> Either Ice (Either (NonEmpty Located) (NonEmpty Checked, CheckedBundle))
checkedAll pg is = case decideAll id (checkedOf pg) is of
  Left ice => Left ice
  Right (Left rs) => Right (Left rs)
  Right (Right cs) =>
    let ks = neMap snd cs in
    case checkBundle (neMap (.checked) ks) of
      Bundled b => Right (Right (ks, b))
      BundleIce ice => Left ice
      BundleRefused rs => map Left (bundleLocated ks rs)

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      as <- once o.admin [(installationRoot i, e.admin)]
      rs <- once o.reports (map (\(n, t) => ((installationRoot i, n), t)) (mapToList e.reports))
      ps <- once o.publications (mapToList e.publications)
      Right (MkOutputs ms ds as rs ps)
=======
      as <- once o.admin [(e.root, e.admin)]
      ps <- once o.publications (case e.publications of { PinsText t => [(e.root, t)]; NoPublications => [] })
      Right (MkOutputs ms ds as o.reports ps)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      as <- once o.admin [(e.root, e.admin)]
      ps <- once o.publications (case e.publications of { PinsText t => [(e.root, t)]; NoPublications => [] })
      Right (MkOutputs ms ds as o.reports ps)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      as <- once o.admin [(e.root, e.admin)]
      ps <- once o.publications (case e.publications of { PinsText t => [(e.root, t)]; NoPublications => [] })
      Right (MkOutputs ms ds as o.reports ps)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- One installation's part of the bundle's coordinated migration, before the committed bundle is read: its check, its
-- root and contract, the contracts it retains, and its target once its committed plan is known (the objects its
-- lowering and its cross-installation objects, Ddl.Published, install).
record Prepared where
  constructor MkPrepared
  checked : Checked
  root : RootName
  contract : InstallationContract
  retaining : List InstallationContract
  goal : Committed -> Target Grizzle.Lower.Locks.bundleEvidence

-- An installation's part prepared, from its one check and its one lowering under the current bundle: its target is the
-- objects its lowering installs (each write function under its own plan, carried to the bundle's evidence) and its
-- publications' and imports' objects, the catalogue and lock plan the lowering gives, the contracts its logins serve,
-- its description's digest and the project's plan-advice switch.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
preparedOf : CheckedBundle -> Checked -> Outcome Prepared
preparedOf b k@(MkChecked i prev c _ _) =
  let root = schemaRoot (envOf (installationSchema c)) in
  andThen (lower i.installer i.advice c (importsOf b)) (\lp =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
preparedOf : CheckedBundle -> BundleImports -> Checked -> Outcome (Publisher, Prepared)
preparedOf b ks k@(MkChecked i prev c _ _) =
  let root = schemaRoot (envOf (installationSchema c)) in
  andThen (lower i.installer i.advice c ks) (\lp =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (publishedObjects root (installationSchema c) (loweredDerivedSources lp) (bundleContracts b)) (\crossing =>
  case map (\l => MkMember (catalogName l.login.name) l.login.contractId) (loweredLogins lp) of
    [] => refuseNotYet [] MigrationWithoutLoginContract
    m :: ms => case mkContract (m ::: ms) of
      RepeatedLogin n => refuseNotYet [] (LoginRepeated (catalogText n))
      ContractIs bundle =>
        let retaining = predecessorOf (snapshotsOf prev) bundle
            objects = map (carryObject (toBundle (loweredRobust lp))) (loweredObjects lp) ++ crossing in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        Done (MkPrepared k root bundle retaining
=======
        Done (publisherOf c lp, MkPrepared k root bundle retaining
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        Done (publisherOf c lp, MkPrepared k root bundle retaining
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Done (publisherOf c lp, MkPrepared k root bundle retaining
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               (\committed => MkTarget root i.input.description i.advice bundle retaining objects (loweredCatalogue lp)
                                (loweredRobust lp) committed (installationCodebook c)))))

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
-- imports, so its write functions are the ones still serving, Migrate.Draft.RunsBeside) and its generation (sealed from
-- the committed bundle: its committed publications and reads). A fresh installation holds neither.
record Held where
  constructor MkHeld
  plans : List (RootName, Committed)
  generations : List Generation

-- The plan an installation's draft runs beside: its committed one, or none for a fresh installation.
planOf : Held -> RootName -> Committed
planOf h root = case filter (\(r, _) => r == root) h.plans of
  (_, p) :: _ => p
  [] => NothingCommitted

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      (_, (r, _)) :: _ => Right (MkLocated (AtSnapshot (userNameText r) [AtKey "description"])
=======
      (i, _) :: _ => Right (MkLocated (AtSnapshot (installationRoot i) [AtKey "description"])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      (i, _) :: _ => Right (MkLocated (AtSnapshot (installationRoot i) [AtKey "description"])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      (i, _) :: _ => Right (MkLocated (AtSnapshot (installationRoot i) [AtKey "description"])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                       (MkRefusal (InSnapshot [AtKey "description"])
                         (SnapshotUnreadable "a committed description whose imports resolve against their publishers' committed publications")))
      [] => Left (MkIce InCompilePipeline (Missed (LookupMember MInstallation WholeInstallation)))

-- The held state of the request's installations: every installed one's committed snapshot re-checked (each refusal at
-- its snapshot), all of them checked together as the bundle they were (Check.Published.checkBundle: a committed bundle
-- that no longer resolves is refused at each snapshot it names), then each lowered under that bundle's imports and its
-- generation sealed from it.
heldOf : (0 pg : Pg19Assumed) -> List Prepared -> Either Answer Held
heldOf pg ps = case concatMap installed ps of
  [] => Right (MkHeld [] [])
  (x :: xs) => case decideAll (\(p, _) => p.checked.installation) (\(p, h) => mapOutcome (\c => (p.root, h, c)) (recheck pg (chainCurrent h))) (MkNonEmpty x xs) of
    Left ice => Left (AnswerIce ice)
    Right (Left rs) => Left (AnswerRefused rs)
    Right (Right cs) => case checkBundle (neMap (\(_, (_, _, c)) => c) cs) of
      BundleIce ice => Left (AnswerIce ice)
      BundleRefused rs => Left (either AnswerIce AnswerRefused (unresolvedAt cs rs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Bundled b0 => case decideAll fst (planned b0) cs of
=======
      Bundled b0 => case lowerAll b0 fst (\(_, (r, _, _)) => r) planned cs of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Bundled b0 => case lowerAll b0 fst (\(_, (r, _, _)) => r) planned cs of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Bundled b0 => case lowerAll b0 fst (\(_, (r, _, _)) => r) planned cs of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Left ice => Left (AnswerIce ice)
        Right (Left rs) => Left (AnswerRefused rs)
        Right (Right plans) =>
          either (Left . AnswerIce) (\gs => Right (MkHeld (map snd (neToList plans)) gs))
            (traverse (\(_, (_, h, _)) => map generationOfBundle (sealedGeneration b0 (chainPredecessor h) (snapshotGeneration (chainCurrent h)).contract))
                      (neToList cs))
  where
    installed : Prepared -> List (Prepared, Chain)
    installed p = case p.checked.history of
      Fresh => []
      Installed h => [(p, h)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    planned : CheckedBundle -> (Installation, (RootName, Chain, CheckedInstallation)) -> Outcome (RootName, Committed)
    planned b0 (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c (importsOf b0) of
      Done lp => Done (r, CommittedPlan (loweredCatalogue lp) (loweredRobust lp))
=======
    planned : BundleImports -> (Installation, (RootName, Chain, CheckedInstallation)) -> Outcome (Publisher, (RootName, Committed))
    planned ks (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c ks of
      Done lp => Done (publisherOf c lp, (r, CommittedPlan (loweredCatalogue lp) (loweredRobust lp)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    planned : BundleImports -> (Installation, (RootName, Chain, CheckedInstallation)) -> Outcome (Publisher, (RootName, Committed))
    planned ks (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c ks of
      Done lp => Done (publisherOf c lp, (r, CommittedPlan (loweredCatalogue lp) (loweredRobust lp)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    planned : BundleImports -> (Installation, (RootName, Chain, CheckedInstallation)) -> Outcome (Publisher, (RootName, Committed))
    planned ks (i, (r, h, c)) = let s = chainCurrent h in case lower i.installer (snapshotAdviceMode s) c ks of
      Done lp => Done (publisherOf c lp, (r, CommittedPlan (loweredCatalogue lp) (loweredRobust lp)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Refused _ => Refused (MkNonEmpty (MkRefusal (InSnapshot [AtKey "description"])
                     (SnapshotUnreadable "a description this compiler checks and lowers, to plan the generation still serving")) [])
      Internal ice => Internal ice

-- A refusal of a coordinated migration as a whole, at the root of one installation's description.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
refusedWith : NonEmpty Prepared -> RootName -> NonEmpty RefusalKind -> Answer
refusedWith ps root kinds =
  let inst = case filter (\p => p.root == root) (neToList ps) of
        p :: _ => p.checked.installation
        [] => (head ps).checked.installation in
  either AnswerIce AnswerRefused (locatedIn inst (neMap (MkRefusal (InDescription [])) kinds))
=======
refusedAt : NonEmpty Prepared -> RootName -> NonEmpty Unimplemented -> Answer
refusedAt ps root constructs =
  let inst = case filter (\p => p.root == root) (neToList ps) of
        p :: _ => p.checked.installation
        [] => (head ps).checked.installation in
  either AnswerIce AnswerRefused (locatedIn inst (neMap (notYet []) constructs))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    head : NonEmpty Prepared -> Prepared
    head (MkNonEmpty p _) = p

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- A construct the engine does not implement yet, refused at the root of one installation's description.
refusedAt : NonEmpty Prepared -> RootName -> NonEmpty Unimplemented -> Answer
refusedAt ps root constructs = refusedWith ps root (neMap NotImplemented constructs)

=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The installation a transition's refusal names: a reader whose read no longer resolves, or the first installation.
transitionRoot : RootName -> InstallationError -> RootName
transitionRoot _ (Unavailable v _) = v.root
transitionRoot _ (Incompatible v _ _ _) = v.root
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
transitionRoot _ (Withdrawn v _ _) = v.root
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    changed : Prepared -> Outcome (String, Change)
    changed p = case filter (\part => part.request.goal.root == p.root) parts of
      part :: _ => Done (userNameText p.root, changeOf part.draft)
=======
    changed : Prepared -> Outcome (RootName, Change)
    changed p = case filter (\part => part.request.goal.root == p.root) parts of
      part :: _ => Done (p.root, changeOf part.draft)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    changed : Prepared -> Outcome (RootName, Change)
    changed p = case filter (\part => part.request.goal.root == p.root) parts of
      part :: _ => Done (p.root, changeOf part.draft)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    changed : Prepared -> Outcome (RootName, Change)
    changed p = case filter (\part => part.request.goal.root == p.root) parts of
      part :: _ => Done (p.root, changeOf part.draft)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      [] => Internal (MkIce InMigrateCoordinated (Rejected GenerationsDisagree WholeInstallation))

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
    Right held => case traverse (\p => map (\g => MkRequest (snapshotsOf p.checked.history) g (p.goal (planOf held p.root)) ({ retires := p.checked.installation.retires, steps := p.checked.installation.steps } auth)) (successorOf b p)) all of
     Left ice => AnswerIce ice
     Right rqs => case coordinate pg inv held.generations rqs of
      Right c => partChanges ps (coordinatedParts c)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Left NothingToApply => AnswerMigrations (neMap (\p => (userNameText p.root, Unchanged)) ps)
=======
      Left NothingToApply => AnswerMigrations (neMap (\p => (p.root, Unchanged)) ps)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Left NothingToApply => AnswerMigrations (neMap (\p => (p.root, Unchanged)) ps)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
      Left (Drafts (MkNonEmpty d ds)) => drafts (d :: ds)
      Left (Installations (Withdrawn c p read)) =>
        refusedWith ps c.root (MkNonEmpty (ReadOfUnpublished (MkSchemaName (userNameText c.root)) (MkSchemaName (userNameText p.root)) (readRelation read)) [])
=======
      Left NothingToApply => AnswerMigrations (neMap (\p => (p.root, Unchanged)) ps)
      Left (Drafts (MkNonEmpty d ds)) => drafts (d :: ds)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  InSnapshot p => MkLocated (AtSnapshot root.text p) r
=======
  InSnapshot p => MkLocated (AtSnapshot root p) r
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  InSnapshot p => MkLocated (AtSnapshot root p) r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  InSnapshot p => MkLocated (AtSnapshot root p) r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  InSource p => MkLocated (AtSource p) r
  _ => MkLocated (AtSource []) r

-- The answer to a crossing: its folder (Migrate.Crossing's two files) and the snapshot after it, the committed one at
-- the next generation, or every refusal.
crossed : (0 pg : Pg19Assumed) -> CrossRequest -> Answer
crossed pg x = case readSnapshot x.snapshot of
  SnapshotUnreadable p why => AnswerRefused (MkNonEmpty (crossLocated x.root (MkRefusal (InSnapshot p) (SnapshotUnreadable why))) [])
  SnapshotIs s =>
    if userNameText (snapshotRoot s) /= x.root.text
      then AnswerRefused (MkNonEmpty (crossLocated x.root (MkRefusal (InSnapshot [AtKey "root"]) (SnapshotUnreadable "the requested installation root"))) [])
      else case seedsAndCrossing s of
        Internal ice => AnswerIce ice
        Refused (MkNonEmpty r rs) => AnswerRefused (MkNonEmpty (crossLocated x.root r) (map (crossLocated x.root) rs))
        Done (Left []) => AnswerIce (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))
        Done (Left (r :: rs)) => AnswerRefused (MkNonEmpty (crossLocated x.root r) (map (crossLocated x.root) rs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        Done (Right c) => AnswerMigrations (MkNonEmpty (x.root.text, Folder (mapFromList (crossingFiles c))
=======
        Done (Right c) => AnswerMigrations (MkNonEmpty (snapshotRoot s, Folder (mapFromList (crossingFiles c))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        Done (Right c) => AnswerMigrations (MkNonEmpty (snapshotRoot s, Folder (mapFromList (crossingFiles c))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Done (Right c) => AnswerMigrations (MkNonEmpty (snapshotRoot s, Folder (mapFromList (crossingFiles c))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                      (snapshotJson (nextOrdinal s)) NoExports) [])
  where
    -- The committed installation checked again under its own codebook (its clocks and founding tables are what the
    -- carried rows bind), then the crossing with their seeds.
    seedsAndCrossing : Snapshot -> Outcome (CrossDecided Crossing)
    seedsAndCrossing s =
      andThen (checkInstallation pg (Installed (snapshotCodebook s)) authorsOnly (unspanned (snapshotDesc s) (MkEmitMap []))) (\c =>
      let cs = installationSchema c in
      andThen (checkStamps cs) (\stamps =>
      Done (case seedsOf (snapshotRoot s) cs stamps of
              Left rs => Left rs
              Right seeds => crossingOf s seeds x.source)))

||| The answer to one request: each installation is checked once (Check.Installation.checkInstallation), then the
||| request's installations together (checkedAll: Check.Published.checkBundle, once every installation checks), and its
||| CheckedInstallation carried to what the request computes: a generate lowers and emits it and answers every
||| installation's outputs; what is not computed yet, and every request a migrateNew or a plan makes, is refused at its
||| declaration or description.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer pg (Generate is) = case checkedAll pg is of
  Left ice => AnswerIce ice
  Right (Left rs) => AnswerRefused rs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  Right (Right (ks, b)) => case decideAll (.installation) (generatedOf b) ks of
=======
  Right (Right (ks, b)) => case lowerAll b (.installation) (\k => schemaRoot (envOf (installationSchema k.checked))) (generatedOf b) ks of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  Right (Right (ks, b)) => case lowerAll b (.installation) (\k => schemaRoot (envOf (installationSchema k.checked))) (generatedOf b) ks of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Right (Right (ks, b)) => case lowerAll b (.installation) (\k => schemaRoot (envOf (installationSchema k.checked))) (generatedOf b) ks of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right es) => case outputsOf es of
      Left ice => AnswerIce ice
      Right (Left rs) => AnswerRefused rs
      Right (Right o) => AnswerGenerated o
answer pg (MigrateNew ds auth) = case decodeAuthorization auth.value of
  Internal ice => AnswerIce ice
  Refused rs   => case traverse (\x => case x.at of
                                        InAuthorization p => Right (MkLocated (AtAuthorization p) x)
                                        _ => Left (MkIce InCompilePipeline (Unproduced ShapeRefusalOutside WholeInstallation))) (neToList rs) of
    Left ice        => AnswerIce ice
    Right []        => AnswerIce (MkIce InCompilePipeline (WasEmpty NoRefusal WholeInstallation))
    Right (l :: ls) => AnswerRefused (MkNonEmpty l ls)
  Done ma      => case checkedAll pg (neMap (.installation) ds) of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    Right (Right (ks, b)) => case decideAll (.installation) (preparedOf b) ks of
=======
    Right (Right (ks, b)) => case lowerAll b (.installation) (\k => schemaRoot (envOf (installationSchema k.checked))) (preparedOf b) ks of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    Right (Right (ks, b)) => case lowerAll b (.installation) (\k => schemaRoot (envOf (installationSchema k.checked))) (preparedOf b) ks of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    Right (Right (ks, b)) => case lowerAll b (.installation) (\k => schemaRoot (envOf (installationSchema k.checked))) (preparedOf b) ks of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Left ice => AnswerIce ice
      Right (Left rs) => AnswerRefused rs
      Right (Right prepared) => coordinatedOf pg ma b (neMap snd prepared)

answer pg (Plan ps _) = case checkedAll pg ps of
  Left ice => AnswerIce ice
  Right (Left rs) => AnswerRefused rs
  Right (Right (ks, _)) => case decideAll (.installation) planned ks of
    Left ice => AnswerIce ice
    Right (Left rs) => AnswerRefused rs
    Right (Right (MkNonEmpty (_, v) _)) => absurd v
  where
    planned : Checked -> Outcome Void
    planned _ = refuseNotYet [] PlanCommand

answer pg (Cross x) = crossed pg x
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
