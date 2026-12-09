/** What the property of data-step-borrows.test.ts reads: its case, a data step over many units, and what it observed. */

import { defined } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { versionOf } from "#test/pg/migrate/data-step-recheck.fixtures.ts"
import { generatedDraft, folderOf } from "#test/support/install-migrate.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { customDataStep, fromSnapshot, noDeclarations } from "#test/support/migrate/kit.ts"
import { writtenAtDataStepSlot } from "#test/support/migrate/review.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { apply, noFurther, openMigrator, statementRows } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The session's settings the step records its advisory locks in, before its writes and after the judge kept them:
 * the migration session's own, read on it after the apply. */
const seenBefore = "m_apply.before"
const seenAfter = "m_apply.after"

/** Where a data step is written: a custom migration's file, or a reviewer's statements at a draft's data step slot. */
export type Written = "custom" | "draft"

/** A case: where the step is written, and how many units of Family (one parent and its toy each) it writes. */
export interface BorrowsCase {
	readonly written: Written
	readonly families: number
}

/** What a case saw: how many advisory locks the step's writes took, its transaction's after the judge kept them less
 * those before them (the migration's apply lock), and whether Toys holds exactly its definition's rows once the
 * migration committed. */
interface Seen {
	readonly borrowed: number
	readonly toysEqual: boolean
}

/**
 * One case: the family of data-step-recheck.fixtures.ts installed (its first version), then a data step written as
 * `written` that inserts `families` parents, each of a family of its own at p -1, which no child need be of
 * (Childless_none holds of a parent at a negative p), and each parent's toy, so Toys' upkeep runs at every family the
 * step writes, then SET CONSTRAINTS ALL IMMEDIATE, so the judge keeps them in the step, a custom migration's bracket
 * deferring it to its own; the step records, in settings of the migration's session, how many advisory locks its
 * transaction holds before its writes and after the judge, which the test reads on that session after the apply.
 * Migrated through the runner as the owner.
 */
export const borrowsCase = (c: BorrowsCase) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const { m } = yield* installFirst("data_step_borrows", (name) => ({
			version: versionOf(name, "first")
		}))
		const table = (r: string) => printObjectName(m.names.relation(r))
		const column = (r: string, f: string) => quoteIdent(m.names.column(r, f))
		const last = 100 + c.families - 1
		/** The step's transaction's advisory locks, recorded in the session's setting `name`. */
		const recorded = (name: string) =>
			`SELECT pg_catalog.set_config('${name}', (SELECT count(*) FROM pg_catalog.pg_locks WHERE pid = pg_catalog.pg_backend_pid() AND locktype = 'advisory')::text, false);`
		const statements = [
			recorded(seenBefore),
			`INSERT INTO ${table("Parent")} (${column("Parent", "g")}, ${column("Parent", "p")}, ${column("Parent", "cap")}) SELECT g, -1, 5 FROM pg_catalog.generate_series(100, ${String(last)}) AS g;`,
			`INSERT INTO ${table("Toy")} (${column("Toy", "g")}, ${column("Toy", "p")}, ${column("Toy", "t")}) SELECT g, -1, 0 FROM pg_catalog.generate_series(100, ${String(last)}) AS g;`,
			"SET CONSTRAINTS ALL IMMEDIATE;",
			recorded(seenAfter)
		] as const
		const migrated =
			c.written === "custom"
				? { snapshot: m.snapshot, folder: customDataStep(m.snapshot, m.folders.length, statements) }
				: yield* generatedDraft(
						{ ...versionOf(m.declared, "grown"), declarations: noDeclarations },
						{
							installation: identity.schema(parsedSchemaName(m.declared)),
							previous: fromSnapshot(m.snapshot),
							step: m.folders.length
						},
						{ kind: "values", value: () => "'0'" }
					).pipe(
						Effect.orDie,
						Effect.map((next) => ({
							snapshot: next.snapshot,
							folder: writtenAtDataStepSlot(folderOf(next), statements)
						}))
					)
		const migrator = yield* openMigrator(substrate, m.ambientOwner.credentials)
		yield* Effect.orDie(
			apply(
				migrator,
				{ snapshot: migrated.snapshot, folders: [...m.folders, migrated.folder] },
				noFurther
			)
		)
		const read = (name: string) =>
			statementRows(migrator, `SELECT pg_catalog.current_setting('${name}')`, []).pipe(
				Effect.orDie,
				Effect.map((rows) => Number(defined(defined(rows[0], "the setting's row")[0], "its value")))
			)
		const before = yield* read(seenBefore)
		const after = yield* read(seenAfter)
		const toys = `SELECT ${column("Toys", "g")}, ${column("Toys", "p")}, ${column("Toys", "t")}, ${column("Toys", "cap")} FROM ${table("Toys")}`
		const definition = `SELECT y.${column("Toy", "g")}, y.${column("Toy", "p")}, y.${column("Toy", "t")}, a.${column("Parent", "cap")} FROM ${table("Toy")} AS y JOIN ${table("Parent")} AS a ON a.${column("Parent", "g")} = y.${column("Toy", "g")} AND a.${column("Parent", "p")} = y.${column("Toy", "p")}`
		const counted = yield* substrate.admin.queryValues(
			`SELECT count(*)::text FROM ((${toys} EXCEPT ${definition}) UNION ALL (${definition} EXCEPT ${toys})) AS d`,
			[]
		)
		return {
			borrowed: after - before,
			toysEqual: defined(counted[0], "one count")[0] === "0"
		} satisfies Seen
	})
