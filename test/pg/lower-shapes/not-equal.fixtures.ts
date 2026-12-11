/** What not-equal.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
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

/** Marks by their key, each at an int4. */
const Mark = relation("Mark", { k: int8, at: int4 }, ["k"])

/** Posts by their key, each at an int4. */
const Post = relation("Post", { k: int8, at: int4 }, ["k"])

const Stored = schema("NotEqual", [Mark, Post], [])

/**
 * The pairs of a mark and a post at different places, the mark matched first: the two relations share no variable, so
 * the `<>` alone joins them, and the post's read, the later, is the one an earlier item drives.
 */
const markFirst = query(Stored).rule((r) => {
	const m = v(Mark, "mark")
	const p = v(Post, "post")
	return r
		.match(Mark, { k: m.k, at: m.at })
		.match(Post, { k: p.k, at: p.at })
		.where(Logic.ne(m.at, p.at))
		.find({ mark: m.k, post: p.k })
})

/** The same pairs, the post matched first, so the mark's read is the later. */
const postFirst = query(Stored).rule((r) => {
	const p = v(Post, "post")
	const m = v(Mark, "mark")
	return r
		.match(Post, { k: p.k, at: p.at })
		.match(Mark, { k: m.k, at: m.at })
		.where(Logic.ne(p.at, m.at))
		.find({ mark: m.k, post: p.k })
})

const programs = { markFirst, postFirst } as const

/**
 * The schema installed through its first migration as `grizzle generate` drafts and serves it, reading both programs.
 */
export const notEqualTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "not equal",
	fixture: Stored,
	programs,
	contexts: [],
	label: "not_equal",
	ambient: ordinarySession
})

/**
 * A case: how many marks and posts the store holds (row i of each at i where i is at most `apart`, at 0 past it, so
 * most of both sides stand at one place), which program reads them, and the pg_class state.
 */
interface Placed {
	readonly rows: number
	readonly apart: number
	readonly program: keyof typeof programs
	readonly state: PgClassState
}

export const placedGen: Gen<Placed> = (s) => ({
	rows: s.draw(int(400, 1000)),
	apart: s.draw(int(1, 5)),
	program: s.draw(element<keyof typeof programs>(["markFirst", "postFirst"])),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type NotEqualFeature =
	| `with every table ${PgClassState}`
	| "the mark matched first"
	| "the post matched first"

/** Where row i of either side stands: at i for the first `apart` rows, at 0 past them. */
const placeOf = (c: Placed, i: number): number => (i <= c.apart ? i : 0)

/** The marks and posts stored by ordinary writes, a row of each its unit. */
const loaded = (session: BenchSession, installed: Installed, c: Placed): StateLoad => {
	const names = namesOf(installed)
	const marks = names.table(Mark)
	const posts = names.table(Post)
	const at = `CASE WHEN i <= ${c.apart} THEN i ELSE 0 END`
	return {
		tables: [marks, posts],
		units: c.rows,
		load: (from, to) =>
			Effect.asVoid(
				Effect.all([
					session.values(
						`INSERT INTO ${marks} SELECT i, ${at} FROM generate_series(${from}, ${to}) AS g(i)`,
						[]
					),
					session.values(
						`INSERT INTO ${posts} SELECT i, ${at} FROM generate_series(${from}, ${to}) AS g(i)`,
						[]
					)
				])
			)
	}
}

/**
 * The rows every node of a plan touched over its loops: those it returned and those its filters, join filter and index
 * recheck removed.
 */
const touched = (plan: PlanNode): number =>
	Iterator.from(planNodes(plan)).reduce(
		(sum, n) =>
			sum +
			(n.actualRows +
				n.rowsRemovedByFilter +
				n.rowsRemovedByJoinFilter +
				n.rowsRemovedByIndexRecheck) *
				n.actualLoops,
		0
	)

/**
 * The pairs the host computes: every mark and post whose places differ. Past the first `apart` rows both sides stand at
 * 0, so only pairs with a row among the first `apart` on either side differ: those are read, O(rows × apart).
 */
const pairs = (c: Placed): ReadonlyArray<string> => {
	const found: Array<string> = []
	const apart = Math.min(c.apart, c.rows)
	for (let mark = 1; mark <= c.rows; mark++) {
		const posts = mark <= apart ? c.rows : apart
		for (let post = 1; post <= posts; post++) {
			if (placeOf(c, mark) !== placeOf(c, post)) {
				found.push(`${mark} ${post}`)
			}
		}
	}
	return found
}

/**
 * One case in its one transaction, which the case's end rolls back: the marks and posts stored, the tables stood in
 * the case's pg_class state, then the case's program read as a served Db of the full world runs it, under its carried
 * advice once the plan laws hold over it (no Join Filter holds the `<>`, Law 2). It answers every pair the host
 * computes, and its plan touches at most as many rows per node as the store holds and the pairs it answers: the later
 * read is probed for each row of the earlier, its B-tree below the earlier row's place and above it, never read whole
 * for each and filtered after joining, which touched the square of the rows whatever the pairs.
 */
export const runPlaced = (clone: RolledBack<Generated>, c: Placed, k: Case<NotEqualFeature>) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed, c), c.state)
		const what = `the pairs of a mark and a post at different places, read by ${c.program}`
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			programs[c.program],
			what
		)
		const plan = yield* servedRun(session, read, {})
		const rows = yield* connection.queryValues(read.statement.sql, read.params({}))
		const expected = pairs(c)
		const nodes = Arr.fromIterable(planNodes(plan)).length
		const bound = nodes * (c.rows + expected.length)
		const work = touched(plan)
		assertThat(
			Arr.map(rows, ([mark, post]) => `${String(mark)} ${String(post)}`),
			multisetOf(expected),
			`${Formatter.format(c)}: ${what}`
		)
		assert.ok(
			work <= bound,
			`${Formatter.format(c)}: the read touched ${work} rows over its ${nodes} plan nodes, at most ${bound}, ${c.rows} rows and ${expected.length} pairs for each node\n${read.statement.sql}`
		)
		k.note(`with every table ${c.state}`)
		k.note(c.program === "markFirst" ? "the mark matched first" : "the post matched first")
	})
