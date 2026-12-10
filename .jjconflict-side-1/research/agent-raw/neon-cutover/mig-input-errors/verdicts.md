# Verdicts: mig-input-errors
Status: exhausted (Neon v2 used up its budget on thinking and gave no answer) | Cost: $0.00

Neon answers used: none. Every question was answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | input.ts::committedFolder refuses the following before any connection: a bad folder name, a repeated folder or file, meta.json among the SQL files, a foreign or other-format meta.json (ownMeta), bad file ordinals, unresolved markers, a misplaced no-transaction marker, transaction-control statements (BEGIN, START, COMMIT, END, ABORT, a ROLLBACK not followed by TO, PREPARE TRANSACTION), unfillable variables, a rewritten data-step slot, a changed mode, and undecided losses. A statement the splitter left joined cannot smuggle a second command, because each is sent as one extended-protocol Parse, which PostgreSQL refuses for more than one command. An applied folder that was tampered with is refused by plan.ts appliedEdits, using the SHA-256 of each file's text. Edits to pending files are lawful (edits are allowed, drift is not), and the drift check judges what they leave. |
| 2 | Holds (one wording defect) | Every failure is a MigrateError. No path maps a failure to success: runApart reads each statement's answer, and each transaction failure is matched exhaustively. One wrong-cause wording: a COMMIT refusal of any SQLSTATE is reported as the file's deferred laws (FileCommitRefused), and recordAlone skips refusalOf. Filed as mig-apply#neon-A2 (other). |
| 3 | Breaks (other) | Roles and schemas are bounded. Roles: the role space's naming over the targets' levels (installationRolesAmong); a role another database still depends on makes DROP ROLE refuse (2BP01), which rolls back the whole one transaction. endHolders is limited to current_database(). Schemas: the levels, their whole-view schemas and the role stems. Publications are not bounded: see own-1. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | Uninstall drops any publication that lists a table of the installation, including one that also publishes other schemas' tables | PROVED | other | uninstall.ts::publicationsOf selects every pg_publication joined through pg_publication_rel to a relation in the levels' schemas, "whatever its name", and uninstallStatements emits a DROP PUBLICATION for each. A publication an operator made for CDC or analytics, listing the installation's tables beside tables of other schemas, is dropped whole. | Record |

## own-1 (PROVED, other): uninstall drops publications that are not the installation's

**Evidence.** packages/grizzle/src/adapter/migrate/uninstall.ts::publicationsOf: `pg_publication ⋈ pg_publication_rel ⋈ pg_class ⋈ pg_namespace WHERE nspname = ANY($levels)`. uninstallStatements: `...Arr.map(publications, (name) => emitted({ kind: "dropPublication", name }))`. The header says: "each publication of the database that publishes a relation of its schemas, its live source's, whatever its name".

**Trigger.** In the database, an operator creates `CREATE PUBLICATION analytics FOR TABLE app.t, other.x` and then runs `grizzle uninstall`. `analytics` is dropped, so `other.x` stops replicating and the external subscriber's slot reads a publication that no longer exists. No stored row is lost: the installation's own rows are being dropped anyway, and `other.x` keeps its rows.

**Fix.** Select publications by the identity of the installation's live source (identity.liveSource over its levels, the name its snapshot's CREATE PUBLICATION gives it) rather than by membership. For a foreign publication that lists installation tables, the schema drop (CASCADE) removes its pg_publication_rel rows and leaves the publication standing. Nothing is lost by this: the live source's own publication is still found by its name.

**Files.** packages/grizzle/src/adapter/migrate/uninstall.ts.

**Witness.** In a pg test, install the schema, create `CREATE PUBLICATION foreign_pub FOR TABLE <installation table>, public.other`, uninstall, and assert that `foreign_pub` still stands and publishes `public.other`. At main it is dropped.
