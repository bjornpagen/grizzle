"""The slice roster of Neon review round 2 (architectural): each slice's subject globs, reference globs and focus.

build.py resolves the globs against the grizzle tree (and the toolchain snapshot for vendor/toolchain paths),
checks that no file is the subject of two slices, and writes slices.json and each slice's request.json.
"""

E = "packages/engine/src/"
G = "packages/grizzle/src/"
C = "packages/cli-generator/src/"
TT = "vendor/toolchain/packages/testing/src/"
TD = "vendor/toolchain/packages/devtools/src/"
S = "test/support/"

# Each slice: id, theme, subject globs, reference globs, focus (one neutral architectural question).
SLICES = [
    # --- representation and invariants across module boundaries ---
    ("repr-errors", "representation across boundaries",
     [E + "core/errors.ts", E + "core/causes.ts", E + "core/refusals.ts", E + "core/sqlstate.ts", E + "public/errors.ts",
      G + "adapter/errors/*.ts", G + "cli/errors.ts", G + "cli/refusals.ts", G + "adapter/migrate/errors.ts",
      G + "adapter/public/errors.ts"],
     [],
     "How a failure is represented as it crosses from the engine (refusals, causes, compile errors) through the Effect "
     "shell (adapter failures, migration errors) to the command line: whether each classification is decided once and "
     "carried as data, or re-derived, re-classified or lossily translated at each boundary."),
    ("repr-schema-model", "representation across boundaries",
     [E + "schema/schema.ts", E + "schema/relation.ts", E + "schema/entry.ts", E + "schema/variant.ts",
      E + "schema/world.ts", E + "schema/record.ts", E + "schema/field-desc.ts", E + "schema/declared-entries.ts",
      E + "schema/law-entries.ts", E + "schema/level.ts", E + "schema/levels.ts", E + "schema/scope.ts",
      E + "schema/stem.ts", E + "schema/fragment.ts", E + "schema/literal.ts", E + "schema/literals.ts",
      E + "schema/terms.ts", E + "schema/statements.ts", E + "schema/walk.ts", E + "schema/reach.ts",
      E + "schema/protocol.ts", E + "schema/function.ts", E + "schema/function-own.ts", E + "schema/api.ts"],
     [],
     "The schema model that authoring hands to checking and analysis: which states the model can express that no "
     "lawful schema has (so a later stage must re-check them), and whether each schema fact is stored once or derived "
     "again by several consumers."),
    ("repr-admission", "representation across boundaries",
     [E + "schema/own.ts", E + "schema/representability.ts", E + "schema/admit.ts", E + "analysis/schema.ts"],
     ["docs/limits.md"],
     "Whether schema admission is the single parse of an authored schema into a form that carries its proofs "
     "(ownership, representability, key bounds), so that analysis takes the proven form and never re-validates, or "
     "whether admission facts leak as loose data that later passes re-derive."),

    # --- IR shape and ops-IR coverage ---
    ("ir-rel-expr", "IR shape and ops-IR coverage",
     [E + "ir/rel.ts", E + "ir/expr.ts", E + "ir/scalar.ts", E + "ir/scalar-shape.ts", E + "ir/builder.ts",
      E + "ir/pass.ts", E + "ir/describe.ts"],
     [],
     "The closedness of the relational and scalar IR: whether each node union's arms carry exactly their own fields, "
     "whether behaviour that depends on a node's kind lives in the IR (data, a handler table, one evaluator) or in "
     "conditionals scattered across passes, and which cases the IR cannot state so that passes special-case them."),
    ("ir-dag", "IR shape and ops-IR coverage",
     [E + "ir/desc.ts", E + "ir/dag.ts", E + "ir/dag-digest.ts", E + "ir/digest-lineage.ts", E + "ir/codes.ts",
      E + "ir/format-codec.ts"],
     [],
     "Node identity, sharing and digests in the program DAG: whether structural identity is defined once and agrees "
     "with every consumer that compares, deduplicates or caches nodes, and whether the description form and the DAG "
     "form can disagree about one program."),
    ("ir-law-keys", "IR shape and ops-IR coverage",
     [E + "ir/law.ts", E + "ir/keys.ts", E + "ir/physical.ts", E + "ir/shape.ts", E + "ir/products.ts",
      E + "ir/proof.ts", E + "ir/certificate.ts", E + "ir/evidence.ts", E + "ir/needs.ts", E + "ir/cardinality.ts",
      E + "ir/multiplicity.ts"],
     [],
     "How laws, keys, physical facts and proofs are represented, and how evidence travels from analysis to lowering: "
     "whether a proof is a value the consumer must hold to act, or a fact a consumer can ignore or reconstruct."),
    ("ir-write", "IR shape and ops-IR coverage",
     [E + "ir/cells.ts", E + "ir/fill.ts", E + "ir/family.ts", E + "ir/write.ts", E + "ir/carriers.ts",
      E + "ir/copies.ts", E + "ir/chains.ts", E + "ir/unit.ts", E + "ir/unit-bound.ts", E + "ir/stratum.ts",
      E + "ir/open.ts", E + "ir/slots.ts", E + "ir/fold.ts", E + "ir/monoid.ts", E + "ir/injective.ts"],
     [],
     "Coverage of the write-side IR: whether write behaviour (fills, family upkeep, carriers, copies, strata) is "
     "stated as IR data evaluated by one compiler, or decided by planners and statement builders outside the IR."),
    ("ir-scalar-roster", "IR shape and ops-IR coverage",
     [E + "scalar/compute/typing.ts", E + "scalar/compute/registry.ts", E + "scalar/compute/term.ts",
      E + "scalar/compute/types.ts", E + "scalar/compute/tables.ts", E + "scalar/compute/spelling.ts"],
     [],
     "Whether scalar operations have one roster that typing, lowering and evaluation all read, or whether each stage "
     "re-decides per operation (a second table, a switch over names, a special case), so an operation can be typed "
     "one way and lowered or evaluated another."),
    ("ir-scalar-semantics", "IR shape and ops-IR coverage",
     [E + "scalar/compute/evaluate.ts", E + "scalar/compute/lower.ts", E + "scalar/compute/builders.ts",
      E + "scalar/compute/cast.ts", E + "scalar/compute/literal.ts", E + "scalar/compute/bounds.ts",
      E + "scalar/compute/numeric.ts", E + "scalar/compute/native.ts", E + "scalar/compute/closed.ts",
      E + "scalar/compute/total.ts", E + "scalar/compute/predicate-source.ts", E + "scalar/compute/float.ts"],
     [E + "scalar/compute/types.ts"],
     "The host-side evaluation of scalar computations and their lowering to SQL are two implementations of one "
     "semantics: where they can disagree (overflow, rounding, casts, totality, absence), and whether the shared "
     "semantics is stated once so the two cannot drift."),

    # --- where parsing still happens past the boundary ---
    ("bnd-program", "parsing past the boundary",
     [E + "program/compile.ts", E + "program/decode.ts", E + "program/input.ts", E + "program/evaluate.ts",
      E + "program/records.ts", E + "program/schema.ts", E + "program/preview.ts", E + "program/planned.ts",
      E + "program/laws.ts", E + "program/served.ts", E + "program/install.ts", E + "program/text.ts",
      E + "program/names.ts", E + "program/session.ts", E + "program/template.ts", E + "program/write-world.ts",
      E + "program/describe.ts", E + "program/live.ts", E + "program/workload/*.ts"],
     [],
     "Where program and workload inputs are parsed into typed forms, and whether code past that point re-parses, "
     "sniffs properties (`in` checks, kind probes), re-validates, or substitutes defaults for values the boundary "
     "should already have proven."),
    ("bnd-codec-live", "parsing past the boundary",
     [E + "codec/*.ts", E + "live/*.ts"],
     [],
     "The decoding of PostgreSQL's answers and of the live replication stream: where the trust boundary sits, whether "
     "each wire value is decoded once into a type that carries its proof, and whether decoded rows are re-inspected "
     "or re-decoded downstream."),
    ("bnd-shell-inputs", "parsing past the boundary",
     [G + "cli/args.ts", G + "cli/config.ts", G + "cli/connection.ts", G + "cli/main.ts", G + "cli/run.ts",
      G + "cli/usage.ts", G + "cli/names.ts", G + "cli/timestamp.ts", G + "cli/files.ts", G + "cli/files-check.ts",
      G + "cli/draft-inputs.ts", G + "adapter/boundary/*.ts", G + "adapter/connection/*.ts",
      G + "adapter/config/*.ts", G + "adapter/types/config.ts", G + "adapter/public/config.ts",
      G + "adapter/migrate/input.ts"],
     [],
     "Whether every foreign input of the shell (arguments, environment, the config module, files on disk, connection "
     "settings, migration files) is parsed once at entry into a type carrying its proof, or whether parsing, "
     "defaulting and re-checking are spread across the command and adapter code."),
    ("bnd-artifacts", "parsing past the boundary",
     [E + "core/format.ts", E + "core/fingerprint.ts", E + "core/seal.ts", E + "deploy/snapshot/read.ts",
      E + "deploy/snapshot/recorded.ts", E + "deploy/snapshot/types.ts", E + "deploy/admission/manifest.ts",
      E + "deploy/admission/proof.ts", E + "plan/decode.ts", E + "types/changeset/decode.ts"],
     [],
     "The model of artifacts grizzle writes and reads back (snapshot, manifest, meta, ledger records): whether each "
     "format has exactly one reader that refuses every other format before reading a member, and whether trust after "
     "the fingerprint and seal hold is granted once or re-checked piecemeal."),
    ("bnd-shell-wire", "parsing past the boundary",
     [G + "adapter/wire/*.ts", G + "adapter/reader/*.ts", G + "adapter/db/*.ts", G + "adapter/page/*.ts"],
     [],
     "The shell's runtime path from a call to the wire and back (sessions, batches, readers, handles, pages): where "
     "values crossing the wire are parsed, and whether results or errors are re-interpreted at several layers."),

    # --- duplicate concepts across packages ---
    ("dup-text-regex", "duplicate concepts",
     ["packages/text/src/**/*.ts", E + "text/*.ts", E + "scalar/regex/*.ts"],
     [],
     "Concepts the text package and the engine both implement (text bounds, regex admission, matching, inclusion, "
     "whitespace, UTF-8 facts): whether each concept has one owner, and where two implementations could answer the "
     "same question differently."),
    ("dup-wire-contract", "duplicate concepts",
     ["packages/openapi/src/*.ts", E + "plan/[!d]*.ts", E + "plan/domain.ts", G + "client/*.ts", G + "client.ts", G + "http/*.ts"],
     [],
     "The login's wire contract is described by the engine's facades, the OpenAPI writer and reader, the HTTP server "
     "and the typed client: whether one owner states it and the rest derive from it, or whether several encode the "
     "same contract and can drift."),
    ("dup-served", "duplicate concepts",
     [E + "served/*.ts", E + "deploy/snapshot/served.ts", E + "write/program/served.ts",
      E + "write/program/served-members.ts", G + "adapter/served/*.ts", G + "adapter/pool/served.ts"],
     [],
     "The served-program concept spans the engine (served forms, the snapshot's served file, served writes) and the "
     "shell (loading, compiling, projecting, pooling): whether each fact about a served program is decided once and "
     "carried, or re-derived on each side of the package boundary."),
    ("dup-live", "duplicate concepts",
     [G + "adapter/live/*.ts", G + "adapter/pool/live.ts", G + "adapter/migrate/live.ts", E + "physical/ddl/live.ts"],
     [E + "live/program.ts", E + "live/events.ts", E + "live/notify.ts"],
     "Live streams are split between the engine (programs, events, notification shapes, their DDL) and the shell "
     "(leader, listener, router, subscriptions, pgoutput): where the two sides encode one concept separately, and "
     "which invariants of the stream (ordering, reset, sealing) neither side owns alone."),
    ("dup-core", "duplicate concepts",
     [E + "core/identity.ts", E + "core/brand.ts", E + "core/trusted.ts", E + "core/decoder.ts", E + "core/ids.ts",
      E + "core/stems.ts", E + "core/canonical.ts", E + "core/set.ts", E + "core/zset.ts", E + "core/order.ts",
      E + "core/json-strings.ts", E + "core/lines.ts", E + "core/hex.ts", E + "core/sha256.ts", E + "core/digest.ts",
      E + "core/text.ts", E + "core/literal.ts", E + "core/record.ts", E + "core/function.ts", E + "core/lazy.ts",
      E + "core/share.ts", E + "core/certificate.ts", E + "scalar/sha256.ts", E + "domain/*.ts"],
     [],
     "The engine's core vocabulary (identities and their brands, the trust door, decoders, canonical forms, sets, "
     "orders, digests): whether each base concept has one implementation, whether brands are minted at one door and "
     "hold their claims, and where a second encoding of the same concept exists."),

    # --- plan-shape laws vs what lowering can emit ---
    ("plan-laws-advice", "plan-shape laws vs lowering",
     [E + "analysis/physical/*.ts", E + "physical/planned/graph.ts", E + "physical/obligations/*.ts",
      E + "sql/plan.ts", E + "sql/advice.ts", E + "sql/ordered-probe.ts", E + "sql/index-ref.ts",
      E + "runtime/explain.ts", E + "deploy/render/advise.ts"],
     ["docs/operations.md"],
     "The plan-shape laws (the physical analysis and its rules) against the plans the statements actually need and "
     "the pg_plan_advice grizzle emits: whether every shape lowering can emit is covered by a law and an advice, and "
     "whether a law and its advice are derived from one fact."),
    ("plan-indexes", "plan-shape laws vs lowering",
     [E + "physical/indexes/*.ts", E + "physical/access/*.ts", E + "physical/complete.ts",
      E + "physical/*/storage.ts", E + "physical/refined/*.ts", E + "physical/derived/*.ts"],
     ["docs/limits.md"],
     "Index derivation and access paths: whether every keyed read the lowering can emit is matched to a derived index "
     "by construction (a missed index being an internal compiler error), and whether index choice and read lowering "
     "read the same facts."),
    ("lower-shapes", "plan-shape laws vs lowering",
     [E + "lower/shapes/index.ts", E + "lower/shapes/region/*.ts", E + "lower/parts.ts", E + "lower/template.ts",
      E + "lower/delivery.ts", E + "lower/shapes/aggregate/*.ts", E + "lower/shapes/attach/*.ts",
      E + "lower/shapes/attach-recursive/*.ts", E + "lower/shapes/semi-join/*.ts", E + "lower/shapes/union/*.ts",
      E + "lower/shapes/take/*.ts", E + "lower/shapes/recursion/*.ts", E + "lower/shapes/relparam/*.ts",
      E + "lower/shapes/ranges/*.ts", E + "lower/shapes/refined/*.ts", E + "lower/shapes/vector/*.ts"],
     [],
     "The set of SQL shapes the shape lowering can emit: whether the shapes are a closed vocabulary that the plan "
     "laws can enumerate, and where a shape's choice is made by conditionals that the laws do not see."),
    ("lower-share-page", "plan-shape laws vs lowering",
     [E + "lower/shapes/share/*.ts", E + "lower/shapes/page/*.ts", E + "lower/shapes/catalog/*.ts"],
     [],
     "Shared subplans, paging and catalog shapes in lowering: whether sharing keys, page seeks and catalog rewrites "
     "are derived from facts the planner proves, and whether a shared subplan's keys can disagree with every reader "
     "of it."),
    ("lower-optimize", "plan-shape laws vs lowering",
     [E + "lower/optimize/pipeline.ts", E + "lower/optimize/cte-policy/*.ts", E + "lower/optimize/existence/*.ts",
      E + "lower/optimize/eliminate/*.ts", E + "lower/optimize/propagate/*.ts", E + "lower/optimize/prune/*.ts",
      E + "lower/optimize/closed/*.ts", E + "lower/optimize/late-fetch/*.ts"],
     [],
     "The optimization pipeline's passes: what invariant each pass relies on and preserves, whether pass order is a "
     "stated dependency or an accident, and whether an optimization's legality is a proof it holds or a condition it "
     "re-tests."),
    ("lower-conservative", "plan-shape laws vs lowering",
     [E + "lower/conservative/**/*.ts"],
     [],
     "The conservative lowering: its dispatch over node kinds, its context, and how it delivers results; whether it "
     "is a total function of the IR (every node handled by one handler) and whether it duplicates decisions the shape "
     "lowering or the optimizer also make."),
    ("sql-bind", "plan-shape laws vs lowering",
     [E + "sql/bind.ts"],
     [E + "sql/ast.ts"],
     "The binder from IR to the SQL AST: its scoping model, how names and parameters are bound, and whether "
     "illegal bindings are unrepresentable or caught by checks scattered through the binder."),

    # --- write planning and isolation invariants ---
    ("write-schedule", "write planning and isolation",
     [E + "write/schedule/*.ts", E + "write/frontend/*.ts"],
     ["docs/errors-and-concurrency.md"],
     "Write planning: how a ChangeSet becomes a DAG of strata and steps, and whether ordering constraints (fills before "
     "readers, statements before checks, folded puts) are stated as dependencies the scheduler must honour by "
     "construction or as placement rules it applies case by case."),
    ("iso-borrows", "write planning and isolation",
     [E + "analysis/isolation/*.ts", E + "deploy/locks/demand.ts", E + "write/borrow/*.ts"],
     ["docs/errors-and-concurrency.md"],
     "The isolation model for READ COMMITTED writes: borrows, seals and lock demand. Whether the borrow proof, the "
     "seal facts and the lock order are three views of one representation, and whether a write the proof accepts can "
     "still observe a state the proof assumes away."),
    ("iso-extract", "write planning and isolation",
     [E + "program/isolation/*.ts"],
     [E + "analysis/isolation/facts.ts"],
     "The extraction of a program's isolation facts (inputs, member facts, borrows, certification): whether "
     "extraction is total over the program IR, and whether a fact the borrow checker needs can be missing or "
     "approximated without the checker knowing."),
    ("write-families", "write planning and isolation",
     [E + "write/family/*.ts"],
     [E + "ir/family.ts"],
     "Family upkeep statements (additions, removals, copies, key sets, nesting, scans): whether the statement a "
     "family write runs is derived from one model of the family's state before and after the write, and where "
     "statements read stored state that another statement of the same write changes."),
    ("write-program", "write planning and isolation",
     [E + "write/program/*.ts", E + "write/changeset/*.ts", E + "write/entry/*.ts", E + "write/normalize/*.ts",
      E + "write/refusal.ts", E + "write/unmatched.ts", E + "write/defined.ts", E + "write/delta/*.ts"],
     [],
     "Compilation of a write program from the ChangeSet value to its artifact: decisions about single statements, "
     "insert-only forms and admission, whether each decision is one function of the program, and whether refusals "
     "are complete (a program either compiles to a plan or is refused with a reason)."),
    ("write-statements", "write planning and isolation",
     [E + "write/insert/*.ts", E + "write/put/*.ts", E + "write/delete/*.ts", E + "write/carriers/*.ts",
      E + "write/probe.ts", E + "write/readback/*.ts"],
     [],
     "The statement builders for insert, put, delete, carriers, probes and read-backs: whether the protocol between "
     "a statement and the checks that follow it is a type, and whether two builders encode the same rule (uniques, "
     "stamps, anchors) differently."),
    ("runtime-write", "write planning and isolation",
     [E + "runtime/**/*.ts"],
     [],
     "The engine runtime that binds and runs a compiled write or read (binding, fills, witnesses, normalization, "
     "flights, outcomes): whether it is a pure evaluator of the compiled artifact, or whether it re-decides things the "
     "compiler already proved."),
    ("laws-model", "write planning and isolation",
     [E + "laws/model/*.ts"],
     [E + "ir/law.ts"],
     "The law model and its enforcement plan (natives, rules, uniques, fillers, generation, restatement): whether each "
     "law's enforcement (native constraint, rule, deferral) is chosen by one decision from its facts, and whether a "
     "law can be planned twice or not at all."),
    ("theory-units", "write planning and isolation",
     [E + "analysis/theory/unit.ts", E + "analysis/theory/upkeep.ts", E + "analysis/theory/fill.ts",
      E + "analysis/theory/refill.ts", E + "analysis/theory/families.ts", E + "analysis/theory/frozen.ts",
      E + "analysis/theory/instants.ts", E + "analysis/theory/leaves.ts", E + "analysis/theory/successor.ts",
      E + "analysis/theory/classes.ts", E + "analysis/theory/columns.ts", E + "analysis/theory/description.ts",
      E + "analysis/theory/spelling.ts", E + "analysis/theory/build.ts", E + "analysis/theory/theory.ts"],
     [],
     "The theory of units, upkeep, fills and families that write planning relies on: whether its facts are derived "
     "once from the schema and handed on as proofs, and whether the theory and the write planner can hold different "
     "views of one unit's state."),

    # --- the deploy and format model ---
    ("deploy-diff", "deploy and format model",
     [E + "deploy/diff/diff.ts", E + "deploy/diff/declared.ts", E + "deploy/diff/plan.ts",
      E + "deploy/diff/privileges.ts"],
     ["docs/operations.md"],
     "The migration diff between two snapshots: whether the diff is computed over one canonical representation of "
     "installed objects, so every change is classified once, and whether a plan step can be emitted whose "
     "preconditions the diff never established."),
    ("deploy-render", "deploy and format model",
     [E + "deploy/diff/backfill.ts", E + "deploy/diff/aside.ts", E + "deploy/render/*.ts", E + "deploy/ledger/*.ts",
      E + "deploy/phases/*.ts", E + "deploy/snapshot/build.ts", E + "deploy/snapshot/objects.ts",
      E + "deploy/snapshot/violation.ts", E + "deploy/admission/roles.ts"],
     [],
     "The migration as an artifact: backfills, set-aside objects, rendering into a folder, phases and the ledger, and "
     "the snapshot built from the schema. Whether the rendered migration, the snapshot and the ledger are three views "
     "of one model, and whether one can change without the others."),
    ("ddl-rules", "deploy and format model",
     [E + "physical/ddl/rules.ts", E + "physical/ddl/constants.ts", E + "physical/ddl/context.ts",
      E + "physical/ddl/column-checks.ts", E + "physical/ddl/expr.ts", E + "physical/ddl/literal.ts",
      E + "physical/ddl/immutable.ts", E + "physical/ddl/recheck.ts", E + "physical/ddl/whole.ts",
      E + "physical/ddl/variants.ts", E + "physical/ddl/row-functions.ts"],
     [],
     "The DDL that installs laws as constraints, triggers and rule functions: whether each installed object is the "
     "image of one law-model fact, and whether the DDL layer makes its own decisions about laws that the law model "
     "should own."),
    ("shell-migrate", "deploy and format model",
     [G + "adapter/migrate/apply.ts", G + "adapter/migrate/plan.ts", G + "adapter/migrate/session.ts",
      G + "adapter/migrate/uninstall.ts", G + "adapter/migrate/ledger.ts", G + "adapter/migrate/locks.ts",
      G + "adapter/admission/*.ts", G + "cli/generate.ts", G + "cli/migrate.ts", G + "cli/check.ts",
      G + "cli/installations.ts", G + "cli/committed.ts", G + "cli/renames.ts", G + "cli/phases.ts"],
     ["docs/operations.md"],
     "The shell's deploy flow (generate, check, migrate, drift, uninstall, installations): whether the commands share "
     "one model of an installation's state and its transitions, and whether a command can act on an installation "
     "whose state it inferred differently from another command."),

    # --- the CLI generator's model ---
    ("cg-front", "the CLI generator's model",
     [C + "model/*.ts", C + "load/*.ts", C + "resolve/*.ts", C + "report/*.ts", C + "write/*.ts", C + "main.ts",
      C + "generate.ts", C + "bin.ts", C + "index.ts"],
     ["packages/cli-generator/README.md"],
     "The generator's front end and model: loading and resolving an OpenAPI document set into the generator's "
     "entities, and whether the model is a parsed form that carries its proofs (resolved references, canonical URIs, "
     "diagnostics) or a tree later stages must re-interpret."),
    ("cg-normalize", "the CLI generator's model",
     [C + "normalize/*.ts"],
     [C + "model/entities.ts", C + "model/schema-graph.ts"],
     "Normalization of operations, parameters, bodies, responses, security and servers: whether each OpenAPI "
     "construct normalizes to exactly one form, and where version differences (3.0, 3.1, 3.2) leak past "
     "normalization into later stages."),
    ("cg-names-check", "the CLI generator's model",
     [C + "names/*.ts", C + "check/*.ts", C + "validate/**/*.ts"],
     [C + "model/entities.ts"],
     "Naming, structural checks and validation in the generator: whether a generated name's uniqueness and "
     "legality is established once by construction, and whether checks and validation re-inspect the document after "
     "normalization should have settled it."),
    ("cg-emit", "the CLI generator's model",
     [C + "emit/*.ts"],
     [C + "model/entities.ts"],
     "Emission of the CLI's source: whether emitted code is printed from a structured representation (so escaping and "
     "well-formedness are guaranteed) or built from strings, and whether emit re-decides things normalization and "
     "naming already decided."),

    # --- the test harness's soundness (oracle, judge, reference) ---
    ("h-oracle-core", "test harness soundness",
     [S + "oracle/runner.ts", S + "oracle/compare.ts", S + "oracle/dag-validate.ts", S + "oracle/binding.ts",
      S + "oracle/delta.ts", S + "oracle/perturb.ts", S + "oracle/proof.ts", S + "oracle/pick.ts",
      S + "oracle/seat.ts", S + "oracle/refinement.ts", S + "oracle/addwins.ts", S + "oracle/allen.ts"],
     [],
     "The differential oracle's soundness: whether its comparison can pass when the engine is wrong (both sides "
     "sharing a code path, a comparison weaker than the claim, a case filtered out), and whether its validator and "
     "its reference are independent of the code under test."),
    ("h-reference", "test harness soundness",
     [S + "oracle/reference/*.ts", S + "oracle/evaluate/*.ts"],
     [],
     "The reference evaluator's independence and completeness: whether it implements PostgreSQL's semantics from "
     "first principles or borrows the engine's own code, and where it is partial so that cases it cannot judge are "
     "silently skipped."),
    ("h-write-oracle", "test harness soundness",
     [S + "oracle/write/*.ts"],
     [],
     "The write oracle (change sets, expectations, realization, the harness): whether its expectation of a write's "
     "outcome is derived independently of the engine's write planner, and whether it can accept a wrong outcome or "
     "refuse a lawful one without the test failing."),
    ("h-judge", "test harness soundness",
     [S + "judge.ts", S + "advice.ts", S + "budgets.ts", S + "catalog/*.ts"],
     [],
     "The judge (measuring the work of rule checks), advice verification, budgets and the catalog verifier: whether "
     "each measurement observes what it claims (the real statement, the real plan, every guard), and whether a budget "
     "or catalog check can pass vacuously."),

    # --- the toolchain runner and gate model ---
    ("tc-pool", "toolchain runner and gate",
     [TT + "runner/work.ts", TT + "runner/pool.ts", TT + "runner/schedule.ts", TT + "runner/worker.ts",
      TT + "runner/worker-entry.ts", TT + "runner/lease.ts", TT + "runner/limits.ts", TT + "runner/usage.ts",
      TT + "runner/settle.ts", TT + "runner/series.ts"],
     [],
     "The runner's work model, worker pool and scheduler: whether a unit of work's lifecycle is one state machine, "
     "and whether a lost, failed or shrinking unit can be reported as passed, run twice, or never run."),
    ("tc-case", "toolchain runner and gate",
     [TT + "runner/case.ts", TT + "runner/search.ts", TT + "runner/run.ts", TT + "runner/runs.ts",
      TT + "runner/keep.ts", TT + "runner/protocol.ts", TT + "runner/cli.ts", TT + "runner/config.ts",
      TT + "runner/include.ts", TT + "runner/report.ts", TT + "runner/alone.ts"],
     [],
     "Cases, searches and runs in the runner, the parent-worker protocol, and kept cases: whether a property's "
     "verdict is a total function of its cases' outcomes, and whether the protocol's messages are a closed union "
     "decoded once."),
    ("tc-testing-core", "toolchain runner and gate",
     [TT + "property.ts", TT + "explore.ts", TT + "gen.ts", TT + "shrink.ts", TT + "interleave.ts",
      TT + "commands.ts", TT + "source.ts", TT + "tape.ts", TT + "random.ts", TT + "seeds.ts", TT + "swarm.ts",
      TT + "fuzz.ts", TT + "enumerate.ts", TT + "oracle.ts", TT + "mutants.ts", TT + "mutate.ts"],
     [],
     "The choice-stream testing library (properties, generators, shrinking, interleavings, commands, oracles, "
     "mutation): whether a replayed token reproduces exactly the case it names, whether shrinking preserves the "
     "failure it shrinks, and whether a search can claim coverage it did not explore."),
    ("gate-model", "toolchain runner and gate",
     ["toolchain.config.ts", "oxlint.config.ts", "oxlint.ast.config.ts", "turbo.json", "package.json",
      "test.config.ts", "pg.config.ts", ".fallowrc.json", "scripts/*.sh", TD + "workspace-gate.ts",
      TD + "workspace/rules.ts", TD + "workspace/core-lint.ts", TD + "workspace/test-system.ts",
      TD + "workspace/tsconfigs.ts", TD + "preset.ts", TD + "tool-typecheck.ts", TD + "turbo.ts"],
     [],
     "The gate model: what grizzle's gate (types, lint, format, dead code, the workspace gate, the turbo task graph, "
     "landing scripts) actually guarantees about a landed commit, and where a rule the repository states is "
     "enforced by nothing or enforced in two places that can disagree."),
]
