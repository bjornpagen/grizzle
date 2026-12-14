"""The slice roster of Neon round neon-cutover (2026-12-10): grizzle's production-cutover surfaces at origin/main.

The question: defects a production cutover with real content hits. Five surfaces: (1) migrate on a database holding
rows (draft, render, data steps and backfills, validation, ledger and apply runner, drift, format crossings, role and
grant derivation, login sign-in, lock demand); (2) the write path (ChangeSet compile, borrows and prechecks, served
writes, generated fields and families, judges and commit-time checks); (3) served reads (lowering, binding, plan
advice, result decoding, binary codecs, canonical order); (4) connection and session handling (pipeline mode, errors,
retries, timeouts, connection budget); (5) text and codec boundaries (NFC refusal, UTF-8 reader, numeric canonical form).

A subject entry `path@k/N` is the k-th of N parts of one file, cut at top-level declarations (build.py); a part is a
slice of its own, so no part is reviewed twice. Each slice: id, theme, subject, reference, focus.
"""

E = "packages/engine/src/"
G = "packages/grizzle/src/"
T = "packages/text/src/"

SLICES = [
    # ---------------- 1. migrate on a database holding rows ----------------
    ("mig-diff-1", "migrate", [E + "deploy/diff/diff.ts@1/2"], [E + "deploy/diff/plan.ts"],
     "How the diff between the installed snapshot and the drafted one turns into migration steps over tables that hold "
     "rows: whether any change of a relation, field, key, family or derived fact drops, rewrites or reorders stored "
     "rows where it should carry them, or orders steps so a constraint is checked against rows not yet carried."),
    ("mig-diff-2", "migrate", [E + "deploy/diff/diff.ts@2/2"], [E + "deploy/diff/plan.ts"],
     "How the diff between the installed snapshot and the drafted one turns into migration steps over tables that hold "
     "rows: whether any change of a relation, field, key, family or derived fact drops, rewrites or reorders stored "
     "rows where it should carry them, or orders steps so a constraint is checked against rows not yet carried."),
    ("mig-declared", "migrate",
     [E + "deploy/diff/declared.ts", E + "deploy/diff/plan.ts", E + "deploy/diff/privileges.ts", E + "deploy/diff/aside.ts"],
     [],
     "The declared changes (renames, data steps, set-aside objects) and the privileges diff: whether a rename, an "
     "aside or a privilege change can lose rows, keep a stale object a later step depends on, or leave a role holding "
     "or lacking a grant after the migration."),
    ("mig-backfill", "migrate", [E + "deploy/diff/backfill.ts"], [],
     "Backfills of new or changed stored facts (generated fields, derived storage, copies) over existing rows: whether "
     "each backfill computes the same value the write path would have stored, covers every existing row exactly once, "
     "and runs before anything that reads or constrains the backfilled column."),
    ("mig-render", "migrate",
     [E + "deploy/render/folder.ts", E + "deploy/render/generate.ts", E + "deploy/render/sql.ts",
      E + "deploy/render/markers.ts", E + "deploy/render/advise.ts", E + "deploy/render/naming.ts",
      E + "deploy/render/variables.ts", E + "deploy/render/filed.ts", E + "deploy/render/sources.ts",
      E + "deploy/render/parts.ts", E + "deploy/phases/files.ts"],
     [],
     "Rendering a drafted migration into its folder of SQL files and markers: whether the rendered text can differ "
     "from the planned steps (ordering, quoting, a step split across files, markers a reviewer edits), and whether "
     "the folder's identity and fingerprint can match a migration whose content differs."),
    ("mig-snapshot-build", "migrate", [E + "deploy/snapshot/build.ts", E + "deploy/snapshot/types.ts"], [],
     "Building the snapshot a migration diffs against: whether any stored fact (a key, a check, a family, a domain, a "
     "grant, a derived column) is missing from or misrecorded in the snapshot, so a later diff believes the database "
     "holds something it does not."),
    ("mig-snapshot-read", "migrate",
     [E + "deploy/snapshot/objects.ts", E + "deploy/snapshot/served.ts", E + "deploy/snapshot/violation.ts",
      E + "deploy/snapshot/recorded.ts", E + "deploy/snapshot/read.ts"],
     [E + "deploy/snapshot/types.ts"],
     "Reading a recorded snapshot back and the violation report a migration checks against existing rows: whether a "
     "recorded snapshot can be read as a different one, and whether validating new constraints against existing rows "
     "can pass where rows violate them or refuse where none do."),
    ("mig-ledger", "migrate",
     [E + "deploy/ledger/ledger.ts", E + "deploy/ledger/decide.ts", E + "deploy/ledger/layout.ts",
      E + "physical/ddl/ledger.ts", G + "adapter/migrate/ledger.ts"],
     [],
     "The ledger of applied migrations and the decision of what to apply next: whether a partially applied, "
     "concurrently applied, reordered or edited migration folder can be applied twice, skipped, or recorded as applied "
     "when it was not."),
    ("mig-apply", "migrate",
     [G + "adapter/migrate/apply.ts", G + "adapter/migrate/plan.ts", G + "adapter/migrate/session.ts",
      G + "adapter/migrate/database.ts", G + "adapter/migrate/apply-lock.ts", G + "adapter/migrate/locks.ts",
      G + "adapter/migrate/live.ts", G + "adapter/migrate/orphans.ts"],
     [],
     "The runner that applies migrations to a live database: transaction boundaries, the apply lock, lock timeouts, "
     "what happens on a failure mid-migration or a lost connection, and whether a database serving traffic can be left "
     "half-migrated, double-migrated, or with its ledger disagreeing with its catalog."),
    ("mig-input-errors", "migrate",
     [G + "adapter/migrate/input.ts", G + "adapter/migrate/errors.ts", G + "adapter/migrate/uninstall.ts"], [],
     "Reading a migration folder from disk and reporting migrate failures, and uninstall: whether a malformed or "
     "tampered folder is admitted, whether a failure is reported as success or with the wrong cause, and whether "
     "uninstall can reach objects or rows outside the installation."),
    ("mig-drift", "migrate",
     [G + "adapter/admission/drift.ts", G + "adapter/admission/expectation.ts"], [],
     "Drift detection between the installed catalog and the expected one: whether a real difference (a dropped "
     "constraint, a changed function body, an extra grant, a changed column type) can pass undetected, and whether an "
     "equal catalog can be reported as drifted."),
    ("mig-admission-roles", "migrate",
     [G + "adapter/admission/roles.ts", E + "deploy/admission/roles.ts", E + "deploy/admission/proof.ts",
      E + "deploy/admission/manifest.ts"],
     [],
     "Admission of the installed roles and logins against the manifest: whether a role with more privilege than "
     "declared (superuser, BYPASSRLS, extra membership, ownership, extra grants) can be admitted, and whether a "
     "correct installation can be refused."),
    ("mig-sign-in", "migrate",
     [G + "adapter/migrate/sign-in.ts", G + "adapter/served/login.ts", E + "program/workload/login.ts",
      E + "physical/ddl/session.ts"],
     [],
     "Login sign-in: setting a login's SCRAM verifier through COPY and a DO block, and the served login's session "
     "setup: whether a secret can leak into logs, errors or the catalog, whether quoting or encoding of the verifier "
     "can be subverted, and whether a session can act with a role or claims other than the one signed in."),
    ("mig-roles-ddl", "migrate",
     [E + "physical/ddl/roles.ts", E + "sql/grants.ts", E + "core/privilege.ts", E + "physical/access/catalog.ts",
      E + "physical/access/extension.ts", E + "physical/access/paths.ts", E + "physical/access/world-views.ts",
      E + "physical/install/extension.ts"],
     [],
     "Deriving each role's grants (SELECT, INSERT, UPDATE, DELETE, EXECUTE, USAGE) from what its served statements "
     "reach: whether a role can be granted more than its statements need (rows or functions of another role), or "
     "less, so a lawful served statement fails with a permission error."),
    ("mig-role-reach", "migrate",
     [E + "program/workload/compile.ts", E + "program/workload/reads.ts", E + "program/workload/roles.ts",
      E + "program/served.ts", E + "sql/reach.ts", E + "sql/transform.ts"],
     [],
     "Collecting each role's reach (the relations, types and functions every served statement of the role names) "
     "from its served reads and writes: whether any statement a role sends, or any part of one (a claim's cast, a "
     "carrier's fill, a read-back, an admission check, a domain CHECK's function), escapes the reach."),
    ("mig-planned-graph", "migrate", [E + "physical/planned/graph.ts"], [E + "sql/reach.ts"],
     "The planned-queries graph that ties installed objects to the statements that use them: whether a dependency "
     "is missed, so a migration drops or changes an object a served statement still uses, or a grant is missing."),
    ("mig-lock-demand", "migrate", [E + "deploy/locks/demand.ts"], [],
     "The lock demand of each migration step on a database serving traffic: whether a step's declared lock is weaker "
     "than the lock PostgreSQL takes, whether steps can deadlock with served writes, and whether lock order is "
     "consistent across steps."),
    ("mig-format", "migrate",
     [E + "core/format.ts", E + "core/crossing.ts", E + "core/fingerprint.ts", E + "core/seal.ts",
      E + "physical/ddl/seal.ts", E + "core/certificate.ts"],
     [],
     "Artifact formats, crossings between formats, fingerprints and seals: whether an artifact of one format can be "
     "read as another, whether a crossing can drop or alter a recorded fact, and whether two different contents can "
     "share a fingerprint or seal."),
    ("mig-install", "migrate",
     [E + "physical/install/compile.ts", E + "physical/install/plan.ts", E + "physical/install/comments.ts",
      E + "physical/ddl/tables.ts", E + "physical/ddl/functions.ts", E + "physical/ddl/startup.ts",
      E + "physical/ddl/definer.ts"],
     [],
     "The installation's tables, functions and startup objects: whether a SECURITY DEFINER function, a search_path, "
     "an owner or a comment lets a role act beyond its grants, and whether table DDL matches the stored types the "
     "runtime writes and reads."),
    ("mig-domains", "migrate",
     [E + "physical/ddl/domains.ts", E + "physical/ddl/constants.ts", E + "physical/ddl/literal.ts",
      E + "physical/ddl/column-checks.ts", E + "physical/ddl/names.ts"],
     [],
     "Domains, constants, literals and column checks in the installed DDL: whether a CHECK admits a value the "
     "runtime refuses or refuses one it admits (text normal form, numeric scale, ranges, enums), and whether literal "
     "printing can change a value."),
    # ---------------- 2. the write path ----------------
    ("w-frontend-1", "write", [E + "write/frontend/compile.ts@1/2"], [E + "write/frontend/dag.ts"],
     "Compiling a ChangeSet into its write DAG: whether a lawful ChangeSet can be refused, or one compiled into "
     "statements that write different rows than the ChangeSet states (a missed member, a doubled row, a wrong key)."),
    ("w-frontend-2", "write", [E + "write/frontend/compile.ts@2/2"], [E + "write/frontend/dag.ts"],
     "Compiling a ChangeSet into its write DAG: whether a lawful ChangeSet can be refused, or one compiled into "
     "statements that write different rows than the ChangeSet states (a missed member, a doubled row, a wrong key)."),
    ("w-frontend-rest", "write",
     [E + "write/frontend/refill.ts", E + "write/frontend/schedule.ts", E + "write/frontend/targets.ts",
      E + "write/frontend/entry.ts", E + "write/frontend/instants.ts", E + "write/frontend/dag.ts",
      E + "write/frontend/equal.ts"],
     [],
     "Scheduling a write's statements, refilling derived facts, and the write's instants: whether a statement can "
     "read a stored fact before the statement that writes it, refill a derived fact from stale rows, or stamp rows "
     "with an inconsistent instant."),
    ("w-schedule", "write", [E + "write/schedule/plan.ts", E + "write/carriers/carriers.ts"], [],
     "The write plan: strata, carried parameters and their fills, and step order: whether any step reads a carrier "
     "before its fill, reads rows its own stratum has not yet written, or writes a relation an earlier step's query "
     "still reads."),
    ("w-program", "write",
     [E + "write/program/compile.ts", E + "write/program/artifact.ts", E + "write/program/decide.ts",
      E + "write/program/served.ts", E + "write/program/single.ts", E + "write/program/slot-carriers.ts",
      E + "write/program/served-members.ts", E + "write/program/admission.ts", E + "write/program/insert-only.ts"],
     [],
     "The compiled write program and its served artifact: whether the decision between write variants, the "
     "single-statement path and admission can pick a program that writes other rows than the ChangeSet, or refuse a "
     "lawful one."),
    ("w-borrow", "write",
     [E + "write/borrow/lock.ts", E + "write/borrow/function.ts", E + "write/borrow/statement.ts",
      E + "write/borrow/plan.ts", E + "program/isolation/borrows.ts", E + "program/isolation/certification.ts",
      E + "program/isolation/input.ts", E + "program/isolation/member-facts.ts"],
     [],
     "Borrow checking of writes under READ COMMITTED with unit advisory locks: whether a write can read or write rows "
     "of a unit it holds no lock on, take locks in an order that deadlocks with another write, or be refused although "
     "its locks cover it."),
    ("w-isolation-extract-1", "write", [E + "program/isolation/extract.ts@1/2"], [],
     "Extracting the isolation facts of a write program (what each statement reads and writes, under which unit): "
     "whether any read or write is missed or attributed to the wrong unit, so a race under READ COMMITTED goes "
     "unchecked."),
    ("w-isolation-extract-2", "write", [E + "program/isolation/extract.ts@2/2"], [],
     "Extracting the isolation facts of a write program (what each statement reads and writes, under which unit): "
     "whether any read or write is missed or attributed to the wrong unit, so a race under READ COMMITTED goes "
     "unchecked."),
    ("w-isolation-borrows-1", "write", [E + "analysis/isolation/borrows.ts@1/2"], [E + "analysis/isolation/facts.ts"],
     "The borrow analysis over isolation facts: whether two concurrent lawful writes can both pass and together leave "
     "rows that break a law, or a write be refused that no concurrent write can conflict with."),
    ("w-isolation-borrows-2", "write",
     [E + "analysis/isolation/borrows.ts@2/2", E + "analysis/isolation/seals.ts", E + "analysis/isolation/facts.ts"],
     [],
     "The borrow analysis and seals over isolation facts: whether two concurrent lawful writes can both pass and "
     "together leave rows that break a law, or a write be refused that no concurrent write can conflict with."),
    ("w-insert", "write",
     [E + "write/insert/stamp.ts", E + "write/insert/input.ts", E + "write/insert/unique.ts",
      E + "write/insert/statement.ts", E + "write/insert/protocol.ts"],
     [],
     "Insert statements: uniqueness handling, stamps and input rows: whether an insert can silently skip, duplicate "
     "or overwrite a row, report a conflict as success, or stamp a row with a value other than the transaction's."),
    ("w-put-delete", "write",
     [E + "write/put/statement.ts", E + "write/put/proof.ts", E + "write/put/choose.ts", E + "write/delete/unit.ts",
      E + "write/delete/anchor.ts", E + "write/delete/exact.ts"],
     [],
     "Put (update) and delete statements: whether a put can change rows other than its key's, lose a concurrent "
     "write's change, or a delete remove rows outside its unit or anchor, or leave dependents behind."),
    ("w-family-additions", "write",
     [E + "write/family/additions.ts", E + "write/family/copies.ts", E + "write/family/statements.ts"], [],
     "Family additions and copies (ordered members, counts, copied owner fields): whether an added member can copy an "
     "owner field as it was before a put in the same write, take a wrong position or count, or collide with an "
     "existing member."),
    ("w-family-removals", "write", [E + "write/family/removals.ts"], [],
     "Family removals and renumbering: whether removing members can leave gaps, duplicates or stale counts, remove "
     "the wrong member, or break the order other members hold."),
    ("w-family-rest", "write",
     [E + "write/family/scan.ts", E + "write/family/keyset.ts", E + "write/family/nesting.ts",
      E + "write/family/written.ts"],
     [],
     "Family scans, key sets, nesting and written-member tracking: whether a nested family's members are matched to "
     "the wrong owner, or a member written twice in one write is counted or stored twice."),
    ("w-changeset-entry", "write",
     [E + "write/changeset/value.ts", E + "write/changeset/levels.ts", E + "write/entry/render.ts",
      E + "write/entry/precheck.ts", E + "write/readback/lower.ts", E + "write/readback/deltas.ts",
      E + "write/probe.ts", E + "write/unmatched.ts", E + "write/refusal.ts", E + "write/defined.ts",
      E + "write/normalize/normalize.ts", E + "write/delta/source.ts"],
     [],
     "The ChangeSet value, its prechecks, read-backs and refusals: whether a precheck can pass a write the database "
     "then refuses or refuse one it would admit, whether a read-back returns rows other than those written, and "
     "whether a refusal names the wrong cause."),
    ("w-runtime-bind", "write",
     [E + "runtime/write/bind.ts", E + "runtime/write/binding.ts", E + "runtime/write/cells.ts",
      E + "runtime/write/arrays.ts", E + "runtime/write/decoded.ts", E + "runtime/write/keys.ts",
      E + "runtime/write/members.ts", E + "runtime/write/rows.ts"],
     [],
     "Binding a ChangeSet's values into statement parameters at runtime: whether a value can bind to the wrong "
     "parameter, row or member, change in encoding (text, numeric, arrays, nulls-free records), or bind for one row "
     "and be read for another."),
    ("w-runtime-fill", "write",
     [E + "runtime/write/fill.ts", E + "runtime/write/normalize.ts", E + "runtime/write/draw.ts"], [],
     "Filling generated and drawn fields and normalizing a ChangeSet at runtime: whether a generated value can "
     "differ from the database's own definition of it, a drawn value collide, or normalization merge or drop members."),
    ("w-runtime-outcome", "write",
     [E + "runtime/write/witness.ts", E + "runtime/write/outcome.ts", E + "runtime/write/refusal.ts",
      E + "runtime/write/laws.ts", E + "runtime/law-entry.ts"],
     [],
     "Reading a write's outcome, witnesses and law refusals back from the database: whether a refused write can be "
     "reported as committed, a committed one as refused, or a refusal attributed to the wrong law or row."),
    ("w-runtime-flight", "write",
     [E + "runtime/write/flight.ts", E + "runtime/write/transport.ts", E + "runtime/write/parted.ts",
      E + "runtime/write/executions.ts", E + "runtime/write/net.ts", E + "runtime/write/steps.ts",
      E + "runtime/write/nesting.ts", E + "runtime/write/addition.ts", E + "runtime/write/read-call.ts"],
     [],
     "A write's flights (its statements pipelined in one or two round trips): whether a statement can run after a "
     "failed one in the same transaction, a second flight act on a first flight's stale results, or a partial result "
     "be taken for a whole one."),
    ("w-adapter-apply", "write",
     [G + "adapter/apply/run.ts", G + "adapter/apply/shares.ts", G + "adapter/apply/readback.ts",
      G + "adapter/apply/entry.ts", G + "adapter/apply/collect.ts", G + "adapter/apply/compile.ts",
      G + "adapter/apply/index.ts"],
     [],
     "The adapter that runs a compiled write against a connection: transaction begin and commit, error handling and "
     "read-backs: whether a write can commit partially, commit after an error, or return a result that does not "
     "match what was committed."),
    ("w-rules-ddl-1", "write", [E + "physical/ddl/rules.ts@1/2"], [],
     "Laws compiled into database constraints, triggers and commit-time judges: whether a law can be checked against "
     "too few rows (a missed trigger, a deferred check that never fires), or refuse a write that obeys it."),
    ("w-rules-ddl-2", "write", [E + "physical/ddl/rules.ts@2/2"], [],
     "Laws compiled into database constraints, triggers and commit-time judges: whether a law can be checked against "
     "too few rows (a missed trigger, a deferred check that never fires), or refuse a write that obeys it."),
    ("w-ddl-stored", "write",
     [E + "physical/ddl/deltas.ts", E + "physical/ddl/recheck.ts", E + "physical/ddl/stamps.ts",
      E + "physical/ddl/clocked.ts", E + "physical/ddl/immutable.ts", E + "physical/ddl/row-functions.ts",
      E + "physical/ddl/whole.ts", E + "physical/ddl/variants.ts", E + "physical/ddl/context.ts",
      E + "physical/ddl/live.ts"],
     [],
     "The installed triggers and functions that guard stored rows (immutability of closed relations, stamps, deltas, "
     "rechecks, variants, session context): whether a role can update or delete rows a closed relation forbids, "
     "forge a stamp or context, or bypass a recheck."),
    ("w-laws-model-1", "write", [E + "laws/model/plan.ts@1/2"], [E + "laws/model/model.ts"],
     "Planning how each law is checked (which rows a write can break it at, which probe checks it): whether any write "
     "that can break a law is planned with no check, or a check probes too few rows."),
    ("w-laws-model-2", "write",
     [E + "laws/model/plan.ts@2/2", E + "laws/model/uniques.ts", E + "laws/model/restate.ts",
      E + "laws/model/violations.ts", E + "laws/model/fillers.ts", E + "laws/model/rows.ts",
      E + "laws/model/generation.ts", E + "laws/model/catalog.ts", E + "laws/model/names.ts"],
     [E + "laws/model/model.ts"],
     "Planning how each law is checked (which rows a write can break it at, which probe checks it), uniques and "
     "restated laws: whether any write that can break a law is planned with no check, or a check probes too few rows."),
    ("w-adapter-witness", "write",
     [G + "adapter/witness/index.ts", G + "adapter/witness/keylaw.ts", G + "adapter/witness/classify.ts",
      G + "adapter/outcomes/index.ts"],
     [],
     "Classifying database errors into law refusals and write outcomes: whether a constraint error from one law can "
     "be classified as another, a transient error as a refusal, or a refusal as success."),
    # ---------------- 3. served reads ----------------
    ("r-served-engine", "read",
     [E + "served/json.ts", E + "served/forms.ts", E + "served/read.ts", E + "served/difference.ts",
      E + "served/unserved.ts", E + "served/matchers.ts", E + "served/spine.ts"],
     [],
     "The served surface's request and response forms (JSON in and out, forms, matchers): whether a request value "
     "can be read as a different value, a response encode a value differently from what is stored, or one role's "
     "request reach another's statements."),
    ("r-served-adapter", "read",
     [G + "adapter/served/compile.ts", G + "adapter/served/served.ts", G + "adapter/served/forms.ts",
      G + "adapter/served/refusals.ts", G + "adapter/served/planned.ts", G + "adapter/served/role.ts",
      G + "adapter/served/load.ts", G + "adapter/served/explain.ts", G + "adapter/served/project.ts",
      G + "adapter/served/measure.ts"],
     [],
     "Loading and running the served file in the adapter: whether a served statement can run as a role other than "
     "its own, a loaded served file be admitted when it does not match the installation, or a refusal leak data."),
    ("r-reader-page", "read",
     [G + "adapter/reader/params.ts", G + "adapter/reader/stream.ts", G + "adapter/reader/reader.ts",
      G + "adapter/reader/execution.ts", G + "adapter/reader/run.ts", G + "adapter/reader/relations.ts",
      G + "adapter/page/execute.ts", G + "adapter/page/template.ts", G + "adapter/page/window.ts"],
     [],
     "Running reads and pages: parameter binding, streaming and page windows: whether a page can skip or repeat rows "
     "across pages, a parameter bind to the wrong slot, or a stream deliver rows of a different read."),
    ("r-page-lower", "read",
     [E + "lower/shapes/page/compile.ts", E + "lower/shapes/page/rows.ts", E + "lower/shapes/page/driver.ts",
      E + "lower/shapes/page/seek.ts"],
     [],
     "Lowering pages (keyset seeks after a cursor): whether the seek predicate matches the canonical order, so pages "
     "neither skip nor repeat rows with ties, mixed directions or multi-column keys."),
    ("r-codec", "read",
     [E + "codec/bytea.ts", E + "codec/recordset.ts", E + "codec/fault.ts", E + "codec/delivery.ts",
      E + "codec/scalar.ts", E + "codec/row.ts", E + "codec/read.ts"],
     [],
     "Binary and text codecs for result rows and record sets: whether any value (bytes, numeric, text, instants, "
     "ranges, nested records, arrays) decodes to a different value than PostgreSQL sent, or a malformed frame is "
     "accepted."),
    ("r-bind-1", "read", [E + "sql/bind.ts@1/4"], [E + "sql/plan.ts"],
     "The physical binding of each read into seeks, probes and whole reads: whether moving a conjunct into a read or "
     "out of a level can change which rows the statement returns (an outer level's conjunct applied too early, an "
     "implied equality that does not hold)."),
    ("r-bind-2", "read", [E + "sql/bind.ts@2/4"], [E + "sql/plan.ts"],
     "The physical binding of each read into seeks, probes and whole reads: whether moving a conjunct into a read or "
     "out of a level can change which rows the statement returns (an outer level's conjunct applied too early, an "
     "implied equality that does not hold)."),
    ("r-bind-3", "read", [E + "sql/bind.ts@3/4"], [E + "sql/plan.ts"],
     "The physical binding of each read into seeks, probes and whole reads: whether moving a conjunct into a read or "
     "out of a level can change which rows the statement returns (an outer level's conjunct applied too early, an "
     "implied equality that does not hold)."),
    ("r-bind-4", "read", [E + "sql/bind.ts@4/4"], [E + "sql/plan.ts"],
     "The physical binding of each read into seeks, probes and whole reads: whether moving a conjunct into a read or "
     "out of a level can change which rows the statement returns (an outer level's conjunct applied too early, an "
     "implied equality that does not hold), and whether a tuple-id read of a write target is sound."),
    ("r-advice", "read",
     [E + "sql/advice.ts", E + "core/advice.ts", E + "sql/plan.ts", E + "program/planned.ts",
      E + "program/statements.ts", E + "sql/print-once.ts", E + "sql/pull-up.ts"],
     [],
     "Plan advice (pg_plan_advice) and the proven plan: whether advice can name an alias or index the printed "
     "statement does not hold, so PostgreSQL plans otherwise or fails, and whether print-once and pull-up rewrites "
     "preserve the statement's meaning."),
    ("r-print", "read", [E + "sql/print.ts", E + "sql/escape.ts", E + "sql/emit.ts"], [],
     "Printing the SQL AST to text: whether quoting, escaping, operator precedence, casts or folded projections can "
     "change a statement's meaning or let a value be read as SQL."),
    ("r-decode-order", "read",
     [E + "core/canonical.ts", E + "core/order.ts", E + "program/decode.ts", E + "plan/decode.ts",
      E + "runtime/read/record.ts", E + "runtime/read/text.ts", E + "program/evaluate.ts"],
     [],
     "Canonical result order and result decoding: whether results can leave in an order other than result key "
     "ascending under C.UTF-8 and numeric order, and whether decoding a result row can change or drop a value."),
    ("r-runtime-lower", "read",
     [E + "runtime/lower/union.ts", E + "runtime/lower/fused.ts", E + "runtime/lower/tree.ts",
      E + "runtime/lower/slots.ts", E + "runtime/lower/columns.ts", E + "program/records.ts", E + "program/input.ts"],
     [],
     "Runtime lowering of a read's result tree (slots, fused and union results, records): whether a column can be "
     "read from the wrong slot, a union arm's row decoded with another arm's shape, or a nested record misassembled."),
    ("r-optimize", "read",
     [E + "lower/optimize/existence/index.ts", E + "lower/optimize/eliminate/index.ts",
      E + "lower/optimize/prune/index.ts", E + "lower/optimize/closed/index.ts",
      E + "lower/optimize/propagate/index.ts", E + "lower/optimize/pipeline.ts"],
     [],
     "Optimizing rewrites of the lowered read (existence, elimination, pruning, closed-content folding, "
     "propagation): whether any rewrite changes the rows a read returns under some stored data, not only under the "
     "data a proof assumed."),
    ("r-http-client", "read",
     [G + "http/handler.ts", G + "http/node.ts", G + "http/routes.ts", G + "http/sse.ts", G + "http/request.ts",
      G + "http/events.ts", G + "http/index.ts", G + "client/call.ts", G + "client/client.ts",
      G + "client/handler.ts", G + "client/sse.ts"],
     [],
     "The HTTP handler and typed client: whether a request can reach a route or role it is not authorized for, a body "
     "be parsed into a different value, an error leak internals, or a response be mismatched with its request."),
    # ---------------- 4. connection and session handling ----------------
    ("c-session", "connection", [G + "adapter/wire/session.ts"], [],
     "The wire session (pipeline mode, extended protocol, transaction state): whether a pipelined batch can continue "
     "after an error, a session be reused in a broken or open-transaction state, or results be matched to the wrong "
     "statement."),
    ("c-batch", "connection", [G + "adapter/wire/batch.ts"], [],
     "Batches of statements sent in one pipeline: whether a failure in one statement can leave later statements' "
     "effects committed, results be paired with the wrong statements, or a timeout leave the session reusable while "
     "a statement still runs."),
    ("c-pool", "connection",
     [G + "adapter/wire/pool.ts", G + "adapter/wire/statement.ts", G + "adapter/wire/reap.ts",
      G + "adapter/wire/failure.ts", G + "adapter/wire/websocket.ts", G + "adapter/pool/served.ts",
      G + "adapter/pool/live.ts"],
     [],
     "The connection pool and connection budget: whether a connection can be handed to two users, returned with a "
     "role or session settings of a previous user, leaked so the budget is exhausted, or a flight sent twice."),
    ("c-config-db", "connection",
     [G + "adapter/connection/config.ts", G + "adapter/connection/tls-policy.ts",
      G + "adapter/connection/environment.ts", G + "adapter/types/driver.ts", G + "adapter/types/db.ts",
      G + "adapter/types/layer.ts", G + "adapter/types/config.ts", G + "adapter/db/handles.ts",
      G + "adapter/db/claims.ts", G + "adapter/db/served.ts", G + "adapter/db/context.ts"],
     [],
     "Connection configuration, TLS policy and database handles with claims: whether TLS can be silently weakened, "
     "credentials leak, or a handle carry claims or a role into a session other than its own."),
    ("c-errors", "connection",
     [E + "core/errors.ts", E + "core/sqlstate.ts", G + "adapter/errors/execution.ts",
      G + "adapter/errors/credential.ts", G + "adapter/errors/failures.ts"],
     [],
     "Error classification by SQLSTATE and failure reporting: whether an error that means the transaction committed "
     "(or may have) is reported as not committed, a serialization or connection loss as a law refusal, or an error "
     "message leak data of another role."),
    # ---------------- 5. text and codec boundaries ----------------
    ("t-utf8", "text",
     [T + "utf8.ts", T + "decode.ts", T + "text.ts", T + "chunks.ts", T + "framing.ts", T + "base64.ts"], [],
     "The UTF-8 reader and decoder, chunked text and base64: whether malformed UTF-8 (overlongs, surrogates, "
     "truncated sequences across chunk boundaries) is accepted, or valid text decoded to a different string."),
    ("t-text-nfc", "text",
     [E + "core/text.ts", E + "text/bounds.ts", E + "text/refinement.ts", E + "text/membership.ts",
      E + "text/field.ts", E + "scalar/values/fault.ts", E + "core/json-strings.ts"],
     [],
     "Text admission (no NUL, no lone surrogate, NFC) and text bounds: whether any text input path stores a text that "
     "is not storable, refuses a storable one, or measures byte bounds differently from PostgreSQL."),
    ("t-numeric", "text",
     [E + "scalar/values/decimal.ts", E + "core/decimal.ts", E + "physical/numeric/storage.ts",
      E + "scalar/values/money.ts", E + "scalar/values/float.ts", E + "scalar/values/integer.ts",
      E + "scalar/values/convert.ts", E + "core/integers.ts"],
     [],
     "Numeric, money, float and integer values: canonical form, scale and precision, range: whether a value can be "
     "rounded, truncated or overflow differently from PostgreSQL, or two forms of one number compare unequal."),
    ("t-values-rest", "text",
     [E + "scalar/values/identity.ts", E + "scalar/values/net.ts", E + "scalar/values/uuid.ts",
      E + "scalar/values/bytes.ts", E + "scalar/values/sha256.ts", E + "scalar/values/range.ts",
      E + "scalar/values/record.ts", E + "scalar/values/bits.ts", E + "scalar/values/vector.ts",
      E + "core/wire.ts"],
     [],
     "Identity, network, uuid, bytes, digest, range, record and vector values: whether any value admitted at the "
     "boundary differs from what PostgreSQL stores, or two distinct values share an identity."),
]
