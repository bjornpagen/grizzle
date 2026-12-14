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
||| an output it did not compute; migrateNew and plan are checked alike, and an installation the checks accept is refused
||| GZ0090 at its description. The committed snapshot is not read.
module Grizzle.Compile.Pipeline

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Emit.Dts
import Grizzle.Emit.Js
import Grizzle.Emit.Codecs
import Grizzle.Emit.TsAst
import Grizzle.Lower.Program
import Grizzle.Lower.Login
import Grizzle.Analysis.LockId
import Grizzle.Ddl.Roster
import Grizzle.Plan.Catalogue
import Grizzle.Access.Endpoint
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Entails
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer

%default total

-- A refusal of the description and the path it stands at, one value: its `at` is that path by construction, so no
-- refusal is answered at a node its own `at` does not name.
record Described where
  constructor MkDescribed
  path : JsonPath
  refusal : Refusal
  0 atPath : refusal.at = InDescription path

-- A refusal of the description, at its path. The checkers refuse only nodes of the description, which is all this stub
-- reads; a refusal anywhere else is an internal error.
describedAt : Refusal -> Either Ice Described
describedAt r with (r.at) proof atPath
  _ | InDescription p = Right (MkDescribed p r atPath)
  _ | _ = Left (MkIce "Compile.Pipeline: a checker's refusal stands outside the description")

||| The lowering of a checked installation's programs (Lower.Program, lane N-EMIT): its constraints' plans
||| (Analysis.Entails), its storage (Analysis.Storage), its access proofs (Access.Endpoint), its spelling, the planner's
||| catalogue (Plan.Catalogue), then each planned read's ProgramSpec.
||| Its logins are lowered from the installation's own objects (Lower.Login.loginSpecsOf over its domains). The codebook
||| is the first install's until the installation carries its committed one (the lead's ruling (a)).
export
record Lowered where
  constructor MkLowered
  programs : List ProgramSpec
  logins   : List LoginSpec

export
loweredOf : CheckedInstallation -> Outcome Lowered
loweredOf c =
  let cs = installationSchema c
      cp = installationPolicies c
      ls = installationLogical c in
  andThen (entailConstraints cs ls) (\plans =>
  andThen (decideStorage cs plans ls) (\sp =>
  andThen (proveAccess cs cp plans sp ls) (\proofs =>
  andThen (spellingOf cs ls) (\spelling =>
  andThen (planCatalogue cs cp ls proofs spelling) (\pc =>
  andThen (nextCodebook emptyCodebook cs) (\cb =>
  andThen (lowerPrograms cs ls cb spelling pc) (\lp =>
  andThen (installationObjects cs ls (proofViews proofs) lp) (\os =>
  mapOutcome (MkLowered lp.programs) (loginSpecsOf lp.root (checkedDesc cs) (installationDomains os) lp.programs)))))))))

-- The kinds of declaration whose generated module value is a program's (Emit.Js's ProgramSpec).
isProgram : DeclKind -> Bool
isProgram DeclQuery         = True
isProgram DeclUpdateProgram = True
isProgram _                 = False

-- A program's key under the EmitMap: its kind and its name, so a query and an update program of one name, which the
-- checker refuses (GZ0104), can still never stand for each other here.
programKey : DeclKind -> String -> (DeclKind, String)
programKey k n = (k, n)

-- Each exported program's and login role's schema module (an export's module path), by its key.
modulesByProgram : List Export -> TotalMap (DeclKind, String) String
modulesByProgram es =
  foldl (\m, e => if isProgram e.kind || e.kind == DeclLoginRole then insertMap (programKey e.kind e.name.text) e.modulePath.text m else m) emptyMap es

-- The generated pair of every schema module the EmitMap names, each holding the lowered programs it exports (Emit.Dts's
-- types and Emit.Js's values, merged and printed); a module that exports no program has the empty pair. Logins are
-- lowered by N-EMIT next, and until then refused at their declarations (notComputed).
modulesOf : List Export -> Lowered -> Outcome (TotalMap String ModulePair)
modulesOf es lw =
  let byKey = modulesByProgram es
      empty : TotalMap String (List ProgramSpec, List LoginSpec)
      empty = foldl (\m, e => insertWithMap (\_, old => old) e.modulePath.text ([], []) m) emptyMap es
      withPrograms = foldl (\m, p => case lookupMap (programKey p.programPath.declKind p.programPath.declName.name) byKey of
                                        Found mo => insertWithMap (\_, (ps, ls) => (ps ++ [p], ls)) mo ([p], []) m
                                        Missing  => m) empty lw.programs
      grouped = foldl (\m, l => case lookupMap (programKey DeclLoginRole (loginExport l)) byKey of
                                   Found mo => insertWithMap (\_, (ps, ls) => (ps, ls ++ [l])) mo ([], [l]) m
                                   Missing  => m) withPrograms lw.logins in
  mapOutcome mapFromList (gatherAll pair (mapToList grouped))
  where
    pair : (String, (List ProgramSpec, List LoginSpec)) -> Outcome (String, ModulePair)
    -- The types and the values read the programs and logins alone and are emitted side by side, each refusal of either
    -- answered.
    pair (mo, (ps, ls)) = case (moduleTypes ps ls, moduleValues ps ls) of
      (Done types, Done values) =>
        mapOutcome (\ds => let m = MkTsModule ds in (mo, MkModulePair (printTs Js m) (printTs Dts m))) (mergeDecls [types, values])
      (Internal ice, _)      => Internal ice
      (_, Internal ice)      => Internal ice
      (Refused a, Refused b) => Refused (a <+> b)
      (Refused a, Done _)    => Refused a
      (Done _, Refused b)    => Refused b

-- An export's declaration's path, as the checker declared it (Check.Schema.declarationPath). Every export names a
-- declaration of its installation (the command line's description), so an export of none is an internal error.
exportPath : CheckedInstallation -> Export -> Either Ice JsonPath
exportPath c e = case installationDeclarationPath c e.kind e.name.text of
  Found p => Right p
  Missing => Left (MkIce ("Compile.Pipeline: the export " ++ e.exportName.text ++ " names no " ++ declKindText e.kind
                          ++ " " ++ e.name.text ++ " the checker declared"))

-- A construct this engine does not compute yet, refused at one path of the description.
notYet : JsonPath -> String -> Refusal
notYet path construct = MkRefusal (InDescription path) (NotImplemented construct)

refuseNotYet : JsonPath -> String -> Outcome a
refuseNotYet path construct = Refused (MkNonEmpty (notYet path construct) [])

-- What one installation generates: its schema modules' pairs, its admin module's text, its reports and its documents.
record Emitted where
  constructor MkEmitted
  modules   : TotalMap String ModulePair
  admin     : String
  reports   : TotalMap String String
  documents : TotalMap DocumentKey Json

-- The admin module (N-MIGRATE's Admin value, printed by N-EMIT) and the reports, not computed yet: refused at the
-- description.
adminOf : Installation -> Outcome (String, TotalMap String String)
adminOf i = refuseNotYet [] ("generating installation " ++ installationRoot i ++ "'s admin module and reports")

-- The documents, by file: none when the checker bound no endpoint; else not computed yet, refused at the description.
documentsOf : Installation -> CheckedInstallation -> Outcome (TotalMap DocumentKey Json)
documentsOf i c =
  if null (bindingEndpoints (bindingsOf (installationLogical c)))
    then Done emptyMap
    else refuseNotYet [] ("generating installation " ++ installationRoot i ++ "'s documents")

-- Every export's value is in its module: a login role's module value is not computed yet (N-EMIT's LoginSpec), and a
-- program the lowering did not lower is refused, each at its declaration.
exportsComputed : Installation -> CheckedInstallation -> Lowered -> Outcome ()
exportsComputed i c lw = mapOutcome (const ()) (gatherAll computed i.input.emit.exports)
  where
    lowered : TotalMap (DeclKind, String) ()
    lowered = foldl (\m, l => insertMap (programKey DeclLoginRole (loginExport l)) () m)
                (foldl (\m, p => insertMap (programKey p.programPath.declKind p.programPath.declName.name) () m) emptyMap lw.programs)
                lw.logins
    at : Export -> String -> Outcome ()
    at e construct = case exportPath c e of
      Left ice => Internal ice
      Right p  => refuseNotYet p construct
    computed : Export -> Outcome ()
    computed e =
      if (isProgram e.kind || e.kind == DeclLoginRole) && not (memberMap (programKey e.kind e.name.text) lowered)
        then at e ("lowering the " ++ declKindText e.kind ++ " " ++ e.name.text)
        else Done ()

-- One installation's generated outputs, from its one check: the lowering, then the emitted modules, the admin module,
-- the documents and every export's value, each decided on its own so every refusal is answered together.
generatedOf : Installation -> Outcome Emitted
generatedOf i =
  andThen (checkInstallation i.input) (\c =>
  andThen (loweredOf c) (\lw =>
  mapOutcome (\(ms, ((admin, reports), (docs, ()))) => MkEmitted ms admin reports docs)
    (both (modulesOf i.input.emit.exports lw)
          (both (adminOf i) (both (documentsOf i c) (exportsComputed i c lw))))))

-- A migrateNew's draft (N-MIGRATE's Migrate.Draft) or a plan's verdict, after the one check: not computed yet, refused
-- at the description, so its outcome holds no value.
checkedThen : String -> Installation -> Outcome Void
checkedThen construct i = andThen (checkInstallation i.input) (\_ => refuseNotYet [] construct)

-- Each refusal at the object holding its path in the description the request carried (the installation's
-- locateNodes, Desc.Encode.sourceNodes over the original canonical value): one walk for all of an installation's
-- refusals. A path naming nothing of the description, or a count of answers other than the paths', is an ICE.
locate : Installation -> NonEmpty Described -> Either Ice (NonEmpty Located)
locate i (MkNonEmpty r rs) = do
  (l, after) <- one r (i.locateNodes (map (.path) (r :: rs)))
  (ls, rest) <- many rs after
  case rest of
    [] => Right (MkNonEmpty l ls)
    _  => Left (MkIce "Compile.Pipeline: more source nodes than refusals")
  where
    one : Described -> List (Lookup Nat) -> Either Ice (Located, List (Lookup Nat))
    one d (Found n :: ns) = Right (MkLocated (AtNode (installationRoot i) n) d.refusal, ns)
    one d (Missing :: _)  =
      Left (MkIce ("Compile.Pipeline: a refusal's path names nothing of its description: " ++ printJsonPath d.path))
    one _ []              = Left (MkIce "Compile.Pipeline: fewer source nodes than refusals")
    many : List Described -> List (Lookup Nat) -> Either Ice (List Located, List (Lookup Nat))
    many []        ns = Right ([], ns)
    many (y :: ys) ns = do
      (l, after) <- one y ns
      (ls, rest) <- many ys after
      Right (l :: ls, rest)

-- One installation's outcome: its value, or its refusals each at its node.
data Decided : Type -> Type where
  Computed : a -> Decided a
  Refusing : NonEmpty Located -> Decided a

decide : (Installation -> Outcome a) -> Installation -> Either Ice (Decided a)
decide f i = case f i of
  Done x => Right (Computed x)
  Internal ice => Left ice
  Refused (MkNonEmpty r rs) => do
    first <- describedAt r
    rest <- traverse describedAt rs
    map Refusing (locate i (MkNonEmpty first rest))

-- Every installation's outcome, in the request's order: every refusal of every installation when any refuses, else each
-- one's value.
decideAll : (Installation -> Outcome a) -> NonEmpty Installation -> Either Ice (Either (NonEmpty Located) (NonEmpty (Installation, a)))
decideAll f (MkNonEmpty i is) = do
  d <- decide f i
  ds <- traverse (\j => map (\x => (j, x)) (decide f j)) is
  Right (collect (MkNonEmpty (i, d) ds))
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

-- Every installation's outputs, merged into the run's: each schema module, document and report once across the run; a
-- second installation emitting one is an internal error.
outputsOf : NonEmpty (Installation, Emitted) -> Either Ice Outputs
outputsOf es = foldlM add (MkOutputs emptyMap emptyMap emptyMap emptyMap) (neToList es)
  where
    once : Ord k => String -> TotalMap k v -> List (k, v) -> Either Ice (TotalMap k v)
    once what m kvs = foldlM (\acc, (k, v) => if memberMap k acc
                                                 then Left (MkIce ("Compile.Pipeline: two installations emit one " ++ what))
                                                 else Right (insertMap k v acc)) m kvs
    add : Outputs -> (Installation, Emitted) -> Either Ice Outputs
    add o (i, e) = do
      ms <- once "schema module" o.modules (mapToList e.modules)
      ds <- once "document" o.documents (mapToList e.documents)
      as <- once "admin module" o.admin [(installationRoot i, e.admin)]
      rs <- once "report" o.reports (map (\(n, t) => ((installationRoot i, n), t)) (mapToList e.reports))
      Right (MkOutputs ms ds as rs)

-- A request that computes nothing yet after the check: every installation's refusals.
refusedOnly : (Installation -> Outcome Void) -> NonEmpty Installation -> Answer
refusedOnly f is = case decideAll f is of
  Left ice => AnswerIce ice
  Right (Left rs) => AnswerRefused rs
  Right (Right (MkNonEmpty (_, v) _)) => absurd v

||| The answer to one request: each installation is checked once (Check.Installation.checkInstallation) and its
||| CheckedInstallation carried to what the request computes: a generate lowers and emits it and answers every
||| installation's outputs; what is not computed yet, and every request a migrateNew or a plan makes, is refused at its
||| declaration or description.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer _ (Generate is) = case decideAll generatedOf is of
  Left ice => AnswerIce ice
  Right (Left rs) => AnswerRefused rs
  Right (Right es) => either AnswerIce AnswerGenerated (outputsOf es)
answer _ (MigrateNew ds _) = refusedOnly (checkedThen "grizzle migrate new (drafting a migration)") (neMap (.installation) ds)
answer _ (Plan ps _) = refusedOnly (checkedThen "grizzle plan (deciding the drafts against the running bindings)") (neMap (.installation) ps)
