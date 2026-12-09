"""The slice roster of Neon review round 3 (grizzle 1.1): each slice's subject globs, reference globs and focus.

Round 3's question: features that were half planned out and could be unified or changed to be much better. Two
focuses: (1) half-built or duplicated features (two mechanisms for one concept, options that exist for one case,
special cases a representation could delete, docs that promise more than the code does); (2) public API surface that
pushes consumers into workarounds. Slices are cut by feature, not directory: a slice's subject is one feature's public
surface beside the code that implements it, public surface first.

build.py resolves the globs against the grizzle tree (and the toolchain snapshot for vendor/toolchain paths), drops
test and fixture files, lets an explicit path beat a glob, checks that no file is the subject of two slices, and writes
slices.json and each slice's request.json.

The last four slices (w-*) take D-AUDIT's themes, the workarounds edullm, metis, den and qti-pie carry, each referencing
its theme's extract in research/agent-raw/neon-r3/downstream/ (the whole list, downstream-workarounds.md, is too big to
attach beside code); their subjects are the grizzle files that implement each feature and no other slice's subject.

docs/schema.md (183 KB) is no slice's subject or reference: no slice can hold it whole under the size bounds, and its
features are reviewed through their code. docs/reads-and-writes.md (143 KB) stands only as a reference.
"""

E = "packages/engine/src/"
G = "packages/grizzle/src/"
C = "packages/cli-generator/src/"
T = "packages/text/src/"
D = "docs/"
W = "research/agent-raw/neon-r3/downstream/"

# Each slice: id, theme, subject globs, reference globs, focus (one neutral question about one feature).
SLICES = [
    # --- public API: authoring (the engine's public/*.ts barrels and what implements each) ---
    ("pub-fields-scalars", "public API: authoring",
     [E + "public/fields.ts", E + "types/fields/constructors.ts", E + "types/fields/field.ts", E + "scalar/pg.ts",
      E + "scalar/bytes.ts", E + "scalar/date.ts", E + "scalar/uuid.ts", E + "scalar/sha256.ts", E + "scalar/minted.ts",
      E + "scalar/exact.ts"],
     [E + "types/fields/source.ts"],
     "The stored-type field constructors a schema writes (integers, numerics, money, bytes, uuid, digests, and the "
     "names that stand only as refusals): whether one stored concept is spelled by two constructors, and whether any "
     "constructor or option exists for a single case that a representation could absorb."),
    ("pub-fields-filled", "public API: authoring",
     [E + "types/fields/source.ts", E + "ir/fill.ts", E + "scalar/instant.ts", E + "scalar/natural.ts",
      E + "runtime/write/draw.ts", E + "analysis/derived/drawn.ts"],
     [E + "schema/relation.ts", E + "runtime/write/fill.ts"],
     "The fields grizzle fills rather than the caller (generated, instant, drawn, place, slot, accumulated, "
     "searchDocument): whether these are several mechanisms for one concept of a value derived at write time, and "
     "whether a consumer needing a variation of one must work around the set."),
    ("pub-domains-variants", "public API: authoring",
     [E + "scalar/domain.ts", E + "domain/*.ts", E + "schema/variant.ts", E + "scalar/variant-digest.ts",
      E + "scalar/closed-id.ts", G + "adapter/public/domain.ts", G + "domain.ts", E + "core/brand.ts"],
     [E + "types/fields/constructors.ts"],
     "Consumer domains, mints, variants, closed ids and their host codecs (domain, mintOf, variant, closedId, "
     "schemaOf, digestOf): whether a branded or constrained value has one way to be declared, minted and decoded, or "
     "several overlapping doors that consumers must choose between or bridge."),
    ("pub-search", "public API: authoring",
     [E + "types/search/search.ts", E + "types/vector/vector.ts", E + "ir/search.ts", E + "scalar/search.ts",
      E + "scalar/vector.ts", E + "scalar/values/vector.ts", E + "scalar/values/tsvector.ts",
      E + "lower/shapes/vector/*.ts", E + "lower/conservative/vector/*.ts", E + "lower/conservative/search/*.ts"],
     [],
     "Nearest-row, full-text and hybrid search (vector fields, Distance, Search, searchDocument): whether the search "
     "kinds share one model of a ranked read or are separate features with their own special cases, and whether the "
     "public API covers what a consumer's ranked read needs without a workaround."),
    ("pub-schema-api", "public API: authoring",
     [E + "public/schema.ts", E + "schema/api.ts", E + "schema/schema.ts"],
     [E + "types/schema/schema.ts"],
     "The schema builder surface (schema, relation, closed, key, mutable, race, sealed, series, context, role, "
     "attested and their kin): whether any of these are two spellings of one concept, options that serve one case, or "
     "builders whose runtime does less than their names and docs suggest."),
    ("pub-relations", "public API: authoring",
     [E + "schema/relation.ts", E + "types/schema/relation.ts", E + "schema/entry.ts"],
     [E + "public/fields.ts"],
     "Declaring a relation and its fields (relation, relation.generated, keys, entries): whether the declaration has "
     "one form the types and the runtime agree on, or variants and special cases a single representation could "
     "delete."),
    ("pub-names-dynamic", "public API: authoring",
     [E + "public/dynamic.ts", G + "dynamic.ts", E + "schema/world.ts", E + "types/schema/world.ts"],
     [E + "program/names.ts", E + "schema/stem.ts"],
     "Naming relations: the typed root door, the dynamic door for generated schemas, derivedName in both, and the "
     "world's name readers (insertableNamesOf, writableNamesOf, wholeEntriesOf, wholeWritesOf): whether two doors "
     "duplicate one mechanism, and whether a library generating a schema is pushed into workarounds."),
    ("pub-units-families", "public API: authoring",
     [E + "schema/statements.ts", E + "types/schema/statements.ts", E + "ir/family.ts", E + "ir/unit.ts",
      E + "ir/monoid.ts", E + "ir/fold.ts"],
     [],
     "Units, families, ordered and tree members, series, folds and monoids: whether these are facets of one model of "
     "grouped, maintained state or separate features with overlapping rules, and whether a consumer can state a "
     "common grouping without bending it into one of them."),
    ("pub-laws", "public API: authoring",
     [E + "schema/law-entries.ts", E + "query/build/rule.ts", E + "types/query/rule.ts"],
     [E + "laws/model/model.ts"],
     "Laws and rules as authored (law, check, pred, on, contained, counted, mirrors, select, param): whether the law "
     "forms are one vocabulary or several mechanisms for one kind of constraint, and whether a consumer's constraint "
     "falls between forms so it must be restated another way."),
    ("pub-records", "public API: authoring",
     [E + "program/records.ts", E + "types/schema/records.ts", E + "schema/record.ts"],
     [],
     "Records of a query (records, recordPaths, recordsQuery, recordsFacts): whether these exports are one feature "
     "with one representation, or several entry points that each cover part of it and leave a consumer to combine "
     "them."),
    ("pub-derived", "public API: authoring",
     [E + "types/derived/derived.ts", E + "ir/derived.ts", E + "analysis/derived/analyze.ts",
      E + "analysis/derived/canonical.ts", E + "analysis/derived/served.ts", E + "analysis/derived/world.ts",
      E + "analysis/derived/fields.ts", E + "analysis/derived/keys.ts"],
     [E + "analysis/derived/storage.ts"],
     "Derived tables (derived, their keys, fields and storage): whether a derived table and a stored relation share "
     "one model where they behave alike, and whether derived tables carry special cases or restrictions that push "
     "consumers to store what they would derive."),
    ("pub-functions", "public API: authoring",
     [E + "schema/function.ts", E + "schema/function-own.ts", E + "types/schema/function.ts", E + "core/function.ts",
      E + "types/compute/call.ts", E + "query/build/call.ts"],
     [],
     "Declared functions and calling them (fn, fn.body, rows, row, Fn): whether a declared function and a built-in "
     "computation are called through one mechanism, and whether the declaration options serve single cases or leave "
     "consumers without a way to state a common function."),
    ("pub-query", "public API: authoring",
     [E + "public/query.ts", E + "query/build/query.ts", E + "query/build/state.ts", E + "query/build/attach.ts",
      E + "query/build/key.ts", E + "query/build/heading.ts", E + "query/build/index.ts"],
     [E + "types/query/query.ts", E + "types/query/terms.ts"],
     "The query builder (query, v, rowsOf, attach, keys, headings) and its typed facade: whether one query concept is "
     "reachable through two builder paths, whether the types promise shapes the runtime refuses, and which common "
     "reads a consumer cannot state directly."),
    ("pub-compute", "public API: authoring",
     [E + "public/compute.ts", E + "types/compute/compute.ts"],
     [E + "scalar/compute/builders.ts"],
     "The scalar computation namespaces (Type, Num, Logic, Range, Text, Xml, Crypto, Distance, Search, Net, Time, Fn): "
     "whether an operation appears under two namespaces or in two forms, and whether the namespace split forces a "
     "consumer to convert between types to reach an operation."),
    ("pub-changeset", "public API: authoring",
     [E + "public/changeset.ts", E + "write/changeset/value.ts", E + "write/changeset/levels.ts",
      E + "types/changeset/decode.ts", E + "types/changeset/preview.ts"],
     [E + "types/changeset/changeset.ts"],
     "The ChangeSet value (its constructors, insert, put, remove and their kin, laws and sameLaw, decoders and "
     "previews): whether one write intent has two spellings, whether options exist for one case, and whether a "
     "consumer's ordinary write must be assembled from pieces the API could offer whole."),
    ("pub-workload", "public API: authoring",
     [E + "public/workload.ts", E + "program/workload/value.ts", E + "types/db/workload.ts",
      E + "program/workload/login.ts", E + "program/workload/roles.ts", E + "program/workload/world.ts",
      E + "program/workload/reads.ts", G + "adapter/page/*.ts"],
     [E + "program/workload/compile.ts", E + "core/page.ts"],
     "Workloads, logins and their members (workload, login, paged, answered, clocked) and the pages a paged member "
     "serves: whether the member kinds are one concept with variants a representation could fold together, and "
     "whether a consumer's program shape falls outside them."),
    ("pub-errors-engine", "public API: authoring",
     [E + "public/errors.ts", E + "core/errors.ts"],
     [E + "core/causes.ts"],
     "The compile errors a schema author meets (CompileError, its reasons, EncodingFailure, Sqlstate): whether one "
     "failure has two representations, whether a reason carries what a consumer needs to act, and whether consumers "
     "must parse messages to tell cases apart."),
    ("pub-allen-ranges", "public API: authoring",
     [E + "public/allen.ts", E + "allen/mask.ts", E + "allen/atoms.ts", E + "allen/endpoints.ts", E + "allen/lower.ts",
      E + "check/allen.ts", E + "scalar/range.ts", E + "scalar/values/range.ts", E + "physical/range/*.ts",
      E + "lower/shapes/ranges/*.ts"],
     [],
     "Intervals: range fields, the Range namespace and ALLEN masks: whether interval relations have one model shared "
     "by ranges and Allen masks or two mechanisms for one concept, and whether temporal laws a consumer needs fall "
     "between them."),
    ("pub-text-fields", "public API: authoring",
     [E + "public/text.ts", E + "text/*.ts", E + "scalar/lexical.ts", E + "types/fields/regex.ts", E + "core/text.ts"],
     [D + "limits.md"],
     "Text fields and their bounds (str, regex texts, lexical forms, keyTextBytes, keyFits, the exported size "
     "constants): whether text bounds and patterns are one model, whether constants and helpers exist that a "
     "representation could make unnecessary, and whether consumers must compute bounds by hand."),
    ("pub-internal-exports", "public API: authoring",
     [E + "plan/*.ts", E + "live/index.ts", E + "program/compile.ts", E + "program/served.ts", G + "adapter/engine.ts",
      G + "adapter/services.ts"],
     [],
     "The engine's ./internal/* package exports that the adapter imports (plan facades, live, page): whether the "
     "engine has two public doors whose split is accidental, and whether an internal facade duplicates or re-wraps "
     "what the public barrels already export."),

    # --- public API: adapter (packages/grizzle/src entries and what implements them) ---
    ("pub-config", "public API: adapter",
     [G + "adapter/public/config.ts", G + "adapter/config/define.ts", G + "adapter/types/config.ts",
      G + "adapter/connection/*.ts", G + "cli/config.ts", G + "cli/connection.ts", G + "cli/config-module.d.ts"],
     [G + "adapter/errors/credential.ts"],
     "Configuration and connecting (defineConfig, connection settings, environment, TLS, credentials): whether a "
     "connection is described once or by overlapping options, whether options exist for one deployment, and whether "
     "a consumer's deployment needs settings the config cannot state."),
    ("pub-db", "public API: adapter",
     [G + "adapter/public/db.ts", G + "adapter/public/layer.ts", G + "adapter/public/records.ts",
      G + "adapter/types/db.ts", G + "adapter/types/layer.ts", G + "adapter/db/handles.ts", G + "adapter/db/context.ts",
      G + "adapter/db/input.ts", G + "adapter/db/token.ts", G + "adapter/db/workload.ts"],
     [G + "adapter/types/driver.ts"],
     "The runtime surface an application holds (DbLayer, Db.open, its handles, readers and writers, the outcome "
     "constructors): whether opening and calling have one path or several near-duplicates, and which calls a "
     "consumer must wrap to use."),
    ("pub-clock-moved", "public API: adapter",
     [G + "adapter/db/moved.ts", G + "adapter/db/served.ts", G + "adapter/served/compile.ts", E + "core/clock.ts",
      E + "check/clock.ts", E + "ir/clock.ts"],
     [D + "reads-and-writes.md"],
     "The database clock and the moved clock (compileServed and compileServedMoved, Db.open and Db.openMoved): whether "
     "a moved clock is a second mechanism beside the ordinary one where a single parameter could serve both, and "
     "whether tests over time are pushed into workarounds."),
    ("pub-host-compile", "public API: adapter",
     [G + "adapter/public/compile.ts", G + "adapter/public/host.ts", G + "compile.ts", E + "plan/common.ts",
      E + "plan/change.ts", E + "program/preview.ts", E + "program/evaluate.ts", E + "program/laws.ts"],
     [],
     "The host readings of a schema for an application's tests (insertPreview, factsDecoder, rowEvaluator, codecText, "
     "rowText, lawsOf, lawsByStatement, constraintNamesOf, installedIdentifiersOf): whether several of these answer "
     "one question through separate mechanisms, and whether a test must combine them to get an ordinary answer."),
    ("pub-served-login", "public API: adapter",
     [G + "runtime.ts", G + "adapter/served/served.ts", G + "adapter/served/login.ts", G + "adapter/served/load.ts",
      G + "adapter/served/forms.ts", G + "adapter/served/role.ts", G + "adapter/served/refusals.ts",
      G + "adapter/pool/served.ts"],
     [E + "served/forms.ts", E + "served/json.ts"],
     "Serving a login (servedLogin, the generated served module, loading served files, roleNameOf, the served pool): "
     "whether a served form is described once and shared by the engine and the adapter or encoded twice, and whether "
     "the served module's surface pushes applications into glue code."),
    ("pub-explain", "public API: adapter",
     [G + "adapter/explain/plan.ts", G + "adapter/served/explain.ts", G + "adapter/served/planned.ts",
      E + "program/planned.ts", E + "program/workload/planned.ts", E + "plan/usage.ts", E + "runtime/explain.ts"],
     [],
     "Plan reporting (explain and executed plans, plannedQueriesOf, realizedQueriesOf, planned logins, usage): "
     "whether planned and realized statements are two mechanisms over one fact, and whether a consumer measuring a "
     "call must reassemble what grizzle already knows."),
    ("pub-live-api", "public API: adapter",
     [G + "adapter/live/layer.ts", G + "adapter/live/subscriptions.ts", G + "adapter/live/router.ts",
      G + "adapter/live/source.ts", G + "adapter/live/changes.ts", G + "adapter/live/call-error.ts",
      G + "adapter/pool/live.ts"],
     [E + "live/events.ts", E + "live/program.ts"],
     "Live reads as an application sees them (watch, subscriptions, the live layer, the call errors a live answer "
     "ends with): whether a live read and a one-shot read share one model of a call and its errors, and whether "
     "consumers must rebuild state or retry logic around the stream."),
    ("pub-client-http", "public API: adapter",
     [G + "client.ts", G + "client/*.ts", G + "http/*.ts"],
     [E + "plan/client.ts", E + "plan/openapi.ts", "packages/openapi/src/*.ts"],
     "The typed HTTP client and the HTTP server (clientOf, its url and token options, handlerClient, watch and once, "
     "the handler, routes and SSE on both sides): whether client and server encode one contract twice, whether "
     "options exist for one caller, and what browser or server consumers must add by hand."),
    ("pub-errors-runtime", "public API: adapter",
     [G + "adapter/errors/*.ts", G + "adapter/public/errors.ts", G + "adapter/outcomes/index.ts"],
     [G + "adapter/live/call-error.ts"],
     "The runtime errors and write outcomes an application handles (execution, transient, credential and server "
     "failures, ApplyOutcome): whether one failure is classified in two places, and whether a consumer must inspect "
     "causes or messages to decide what to do."),
    ("dup-witness", "duplicate mechanisms",
     [G + "adapter/witness/classify.ts", G + "adapter/witness/keylaw.ts", E + "runtime/write/witness.ts"],
     [G + "adapter/witness/index.ts"],
     "Reading a refused write back as the law and the row that refused it: the adapter's violation classifier and key "
     "laws beside the engine runtime's witness. Whether these are two mechanisms for one concept, and whether a "
     "refusal reaches the consumer in a form it can act on."),

    # --- public API: CLI (grizzle's commands) ---
    ("pub-cli-commands", "public API: CLI",
     [G + "cli/main.ts", G + "cli/args.ts", G + "cli/usage.ts", G + "cli/run.ts", G + "cli/bin.ts", G + "cli/report.ts",
      G + "cli/names.ts", G + "cli/timestamp.ts", G + "cli/compile-commands.ts", G + "cli/check.ts"],
     ["README.md"],
     "The grizzle command line (its commands, flags, usage and reports): whether commands overlap or carry flags used "
     "by one workflow, and whether a consumer's routine task needs a script around the commands."),
    ("pub-cli-generate", "public API: CLI",
     [G + "cli/generate.ts", G + "cli/draft-inputs.ts", G + "cli/renames.ts", G + "cli/phases.ts"],
     [G + "cli/files.ts"],
     "`grizzle generate` (drafting migrations, renames, phases, the served files it writes): whether its inputs and "
     "decisions have one model, whether rename and phase handling are special cases a representation could absorb, "
     "and whether consumers hand-edit what it writes."),
    ("pub-cli-refusals", "public API: CLI",
     [G + "cli/errors.ts", G + "cli/refusals.ts", E + "core/refusals.ts"],
     [G + "adapter/migrate/errors.ts"],
     "How refusals and errors are rendered at the command line: whether the engine's refusals, the migration errors "
     "and the CLI's own errors reach the user through one rendering or several, and whether a user can act on what "
     "is printed."),
    ("pub-migrate-apply", "public API: CLI",
     [G + "cli/migrate.ts", G + "adapter/migrate/apply.ts", G + "adapter/migrate/plan.ts", G + "adapter/migrate/input.ts"],
     [D + "operations.md"],
     "`grizzle migrate` (reading a migrations directory, planning and applying it): whether applying has one path for "
     "every migration kind or special cases per kind, and whether operators need steps outside the command."),

    # --- duplicate mechanisms behind public features ---
    ("dup-registries", "duplicate mechanisms",
     [E + "scalar/registry.ts", E + "scalar/compute/tables.ts", E + "scalar/compute/spelling.ts",
      E + "scalar/compute/types.ts"],
     [E + "scalar/compute/registry.ts"],
     "Two registries of scalar facts, scalar/registry.ts and scalar/compute/registry.ts, beside the compute tables and "
     "spellings: whether they register one concept twice, and which facts a single roster could own."),
    ("dup-literals", "duplicate mechanisms",
     [E + "scalar/literal.ts", E + "schema/literal.ts", E + "schema/literals.ts", E + "core/literal.ts",
      E + "scalar/compute/literal.ts", E + "physical/ddl/literal.ts", E + "scalar/compute/cast.ts",
      E + "scalar/values/convert.ts"],
     [],
     "Literals and value conversion across modules (schema, scalar, compute, core, DDL, casts): whether a literal "
     "value has one representation and one conversion per type, or several modules each encoding part of it."),

    # --- public API: cli-generator ---
    ("cg-config", "public API: cli-generator",
     ["packages/cli-generator/README.md", C + "model/author-config.ts", C + "main.ts", C + "generate.ts", C + "bin.ts",
      C + "index.ts", C + "report/*.ts"],
     [],
     "The generator as its user drives it (the author config, the entry points, the reports): whether its options "
     "and modes overlap or serve one case, and whether the README promises behaviour the code does not deliver."),
    ("cg-cli-surface", "public API: cli-generator",
     [C + "emit/cli.ts", C + "emit/reasons.ts", C + "emit/runtime.ts", C + "emit/package.ts"],
     [C + "emit/help.ts", C + "names/plan.ts"],
     "The CLI the generator emits, as its end user meets it (commands, flags, inputs, failure reasons, the runtime it "
     "ships): whether emitted commands handle one OpenAPI concept in two ways, and what a generated CLI's user must "
     "work around."),

    # --- public API: text (packages/text) ---
    ("text-api", "public API: text",
     [T + "text.ts", T + "utf8.ts", T + "decode.ts", T + "chunks.ts", T + "framing.ts", T + "base64.ts", T + "uri.ts",
      T + "sha256.ts"],
     [E + "core/text.ts"],
     "The text package's byte and text entry points (text, utf8, decode, chunks, framing, base64, uri, sha256): "
     "whether two entry points implement one concept (decoding, chunking, framing, UTF-8 facts), and whether the "
     "engine or adapter re-implements what this package exports."),
    ("dup-regex-languages", "duplicate mechanisms",
     [T + "regex/xml.ts", T + "regex/xsd.ts", E + "scalar/regex/*.ts"],
     [T + "regex/parse.ts", T + "regex/ir.ts"],
     "Pattern languages and regex admission: the text package's XML and XSD forms beside the engine's regex "
     "admission, inclusion, matcher, translation and whitespace modules: whether the engine and the text package "
     "each own part of one concept, and where one question has two answers."),

    # --- docs vs code ---
    ("docs-readme", "docs vs code",
     ["README.md"],
     [E + "public/*.ts", G + "index.ts", G + "runtime.ts", G + "domain.ts", G + "client.ts", G + "compile.ts",
      G + "dynamic.ts", G + "locks.ts"],
     "The README's quick start, cookbook and entry points against the public barrels: whether each feature it "
     "presents is delivered as described, and whether a recipe relies on a workaround the API could remove."),
    ("docs-limits", "docs vs code",
     [D + "limits.md", E + "schema/representability.ts"],
     [],
     "docs/limits.md against representability: whether each stated limit is enforced where the doc says, whether "
     "limits are special cases a representation could delete, and whether a consumer near a limit is left to work "
     "around it."),
    ("docs-errors", "docs vs code",
     [D + "errors-and-concurrency.md"],
     [E + "core/errors.ts", G + "adapter/errors/failures.ts"],
     "docs/errors-and-concurrency.md (errors, outcomes, READ COMMITTED writes, races) against the error and outcome "
     "types: whether the doc promises outcomes, guarantees or distinctions the code does not deliver, and whether "
     "the documented handling forces consumer workarounds."),
    ("docs-operations", "docs vs code",
     [D + "operations.md"],
     [G + "cli/generate.ts", G + "adapter/migrate/apply.ts"],
     "docs/operations.md (requirements, plan advice, migrations, deploying, known issues) against generate and "
     "migrate: whether each documented procedure is what the commands do, and where operators are told to do by hand "
     "what the tool could do."),
    ("docs-access", "docs vs code",
     [D + "access.md", G + "adapter/db/claims.ts", E + "lower/conservative/claims/*.ts"],
     [G + "adapter/admission/roles.ts", E + "deploy/diff/privileges.ts", E + "program/workload/roles.ts"],
     "docs/access.md (permissions, contexts and scopes of roles, claims, direct SQL access, the security model) "
     "against claims and roles: whether the doc promises access behaviour the code does not deliver, and whether "
     "claims and role scopes are two mechanisms for one concept."),
    ("docs-multi-schema", "half-built features",
     [D + "multi-schema-design.md", E + "schema/level.ts", E + "schema/levels.ts", E + "schema/scope.ts",
      E + "schema/fragment.ts"],
     [E + "schema/world.ts", E + "types/schema/world.ts"],
     "Levels and fragments against docs/multi-schema-design.md and its open questions: which decisions of the design "
     "are built, which are half built or diverged, and whether levels and fragments are two mechanisms for one "
     "concept of a layered schema."),

    # --- downstream workarounds (D-AUDIT's themes; references are its extracts under research/agent-raw/neon-r3/downstream/) ---
    ("w-installation", "downstream workarounds",
     [G + "cli/installations.ts", G + "adapter/migrate/session.ts", G + "adapter/migrate/uninstall.ts",
      G + "adapter/migrate/ledger.ts", G + "adapter/migrate/locks.ts", G + "adapter/public/locks.ts", G + "locks.ts",
      G + "adapter/admission/roles.ts"],
     [W + "theme-01-installation.md", G + "adapter/migrate/apply.ts", D + "operations.md"],
     "The installation lifecycle (the database, login principals and their credentials, the cluster's required "
     "settings, migrate, drift and uninstall): what grizzle-side representation or API change would remove the "
     "consumer workarounds the reference lists, and whether the lifecycle has two mechanisms or a half-built part."),
    ("w-refusals", "downstream workarounds",
     [E + "core/causes.ts", E + "runtime/write/outcome.ts", E + "runtime/write/refusal.ts"],
     [W + "theme-02-refusals.md", E + "write/refusal.ts", E + "laws/model/violations.ts", G + "adapter/outcomes/index.ts",
      G + "adapter/errors/failures.ts"],
     "Refusals and write outcomes as a served program's caller receives them (refused laws, unchanged, transient "
     "failures): what grizzle-side representation or API change would remove the consumer workarounds the reference "
     "lists, and whether refusals have two mechanisms or a half-built part."),
    ("w-types-domains", "downstream workarounds",
     [E + "types/core/phantom.ts", E + "core/decoder.ts"],
     [W + "theme-03-04-types-domains.md", E + "live/program.ts", G + "adapter/public/domain.ts",
      G + "adapter/served/served.ts", G + "runtime.ts"],
     "The public types of a served program's rows, outcomes and terms, and domains as host codecs and brands: what "
     "grizzle-side representation or API change would remove the consumer workarounds the reference lists, and "
     "whether these types and codecs have two mechanisms or a half-built part."),
    ("w-names", "downstream workarounds",
     [E + "program/workload/compile.ts", E + "program/names.ts", E + "schema/stem.ts", E + "core/ids.ts",
      E + "deploy/render/naming.ts", E + "deploy/admission/roles.ts"],
     [W + "theme-13-names.md", E + "program/workload/roles.ts", E + "program/workload/login.ts",
      G + "adapter/served/role.ts"],
     "Roles, logins and program names (a role shared across logins, namespaced programs): what grizzle-side "
     "representation or API change would remove the consumer workarounds the reference lists, and whether naming "
     "has two mechanisms or a half-built part."),
]
