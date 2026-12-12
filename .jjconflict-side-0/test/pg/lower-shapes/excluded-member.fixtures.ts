/** What excluded-member.test.ts reads: the schema, its template, the space, and each case's run. */

import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import type { BenchSession } from "#bench/harness/session.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Generated, Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** Marks by their group and their position, the key a B-tree on (g, x) serves. */
const Mark = relation("Mark", { g: int4, x: int8 }, ["g", "x"])

const Stored = schema("ExcludedMember", [Mark], [])

/**
 * Group 1's marks at 1, 2 or 3 but 2: the membership's item 2 is the point the `<>` excludes, so the read is its
 * membership of 1 and 3 alone.
 */
const twoKept = query(Stored).rule((r) => {
	const m = v(Mark, "mark")
	return r
		.match(Mark, { g: 1, x: m.x })
		.where(Logic.in(m.x, [1n, 2n, 3n]), Logic.ne(m.x, 2n))
		.find({ x: m.x })
})

/** Group 1's marks at 1 or 2 but 1: one item is left, the read an equality at 2. */
const oneKept = query(Stored).rule((r) => {
	const m = v(Mark, "mark")
	return r
		.match(Mark, { g: 1, x: m.x })
		.where(Logic.in(m.x, [1n, 2n]), Logic.ne(m.x, 1n))
		.find({ x: m.x })
})

const programs = { twoKept, oneKept } as const

/**
 * The schema installed through its first migration as `grizzle generate` drafts and serves it, reading both programs.
 */
export const excludedMemberTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "excluded member",
	fixture: Stored,
	programs,
	contexts: [],
	label: "excluded_member",
	ambient: ordinarySession
})

/** A case: how many groups the store holds (each of marks 1 to 5), which program reads them, and the pg_class state. */
interface Marked {
	readonly groups: number
	readonly program: keyof typeof programs
	readonly state: PgClassState
}

export const markedGen: Gen<Marked> = (s) => ({
	groups: s.draw(int(1, 400)),
	program: s.draw(element<keyof typeof programs>(["twoKept", "oneKept"])),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type ExcludedMemberFeature =
	| `with every table ${PgClassState}`
	| "two items kept"
	| "one item kept"

/** The marks stored by ordinary writes, a group its unit: marks 1 to 5 of each. */
const loaded = (session: BenchSession, installed: Installed, c: Marked): StateLoad => {
	const table = namesOf(installed).table(Mark)
	return {
		tables: [table],
		units: c.groups,
		load: (from, to) =>
			Effect.asVoid(
				session.values(
					`INSERT INTO ${table} SELECT g, x FROM generate_series(${from}, ${to}) AS a(g), generate_series(1, 5) AS b(x)`,
					[]
				)
			)
	}
}

/**
 * One case in its one transaction, which the case's end rolls back: the marks stored, the table stood in the case's
 * pg_class state, then the case's program read as a served Db of the full world runs it, under its carried advice once
 * the plan laws hold over it: its membership binds x in its index condition and no filter reads x again beside it (Law
 * 2), the excluded item gone from the membership. It answers group 1's marks the host keeps.
 */
export const runMarked = (
	clone: RolledBack<Generated>,
	c: Marked,
	k: Case<ExcludedMemberFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const what = `group 1's marks read by ${c.program}`
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			programs[c.program],
			what
		)
		yield* servedRun(session, read, {})
		const rows = yield* connection.queryValues(read.statement.sql, read.params({}))
		assertThat(
			Arr.map(rows, ([x]) => String(x)),
			multisetOf(c.program === "twoKept" ? ["1", "3"] : ["2"]),
			`${Formatter.format(c)}: ${what}`
		)
		k.note(`with every table ${c.state}`)
		k.note(c.program === "twoKept" ? "two items kept" : "one item kept")
	})
