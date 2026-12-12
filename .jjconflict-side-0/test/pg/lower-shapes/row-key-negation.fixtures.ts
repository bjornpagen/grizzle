/** What row-key-negation.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	standIn,
	type StateLoad,
	unadvisedRun
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/** The kinds of key: a closed code, as Timeback's item and test kinds. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each string a key's change holds at a path, as Timeback's MetadataString. */
const Str = relation(
	"Str",
	{ id: int4, kind: closedId(Kind), seq: int4, path: int4, value: int4 },
	["id", "kind", "seq", "path", "value"]
)

/** Each live key of a kind at its change, with its title and the change its metadata is at, as Timeback's LiveEntry. */
const Live = relation("Live", { id: int4, kind: closedId(Kind), seq: int4, title: int4 }, [
	"id",
	"kind"
])

const Stored = schema("RowKeyNegation", [Kind, Str, Live], [])

/** The kind every read is at: a parameter, Timeback's `kind`. */
const kind = param("kind", closedId(Kind))

/** A clause's value, a set the call passes: Timeback's `!=` clauses. */
const clause = { value: int4 } as const

/**
 * Each live key a clause fails: its title equal to a `titles` clause's value, or its change one a `seqs` clause names, two
 * rules of one union, each gated by an uncorrelated EXISTS of its clauses, as Timeback's `allFails`.
 */
const fails = query(Stored)
	.rule((r) => {
		const clauses = r.relation("titles", clause)
		const c = v(clauses, "title")
		const e = v(Live, "titled")
		return r
			.match(clauses, { value: c.value })
			.where(r.exists(clauses, {}))
			.match(Live, { id: e.id, kind, title: e.title })
			.where(Logic.eq(e.title, c.value))
			.find({ id: e.id })
	})
	.rule((r) => {
		const clauses = r.relation("seqs", clause)
		const c = v(clauses, "seq")
		const e = v(Live, "sequenced")
		return r
			.match(clauses, { value: c.value })
			.where(r.exists(clauses, {}))
			.match(Live, { id: e.id, kind, seq: e.seq })
			.where(Logic.eq(e.seq, c.value))
			.find({ id: e.id })
	})

/**
 * The live keys whose current change holds the value at the path, none a clause fails: driven by Str's range at the
 * path and value, each key's Live row at its change, then each key tested by `fails` at its id, as Timeback's
 * metadataDrivenOf drives filterMetadataCountOf.
 */
const driven = query(Stored).rule((r) => {
	const failing = fails.bind({
		kind,
		seqs: r.relation("seqs", clause),
		titles: r.relation("titles", clause)
	})
	const s = v(Str, "driver")
	const e = v(Live, "entry")
	return r
		.match(Str, {
			id: s.id,
			kind,
			path: param("path", int4),
			seq: s.seq,
			value: param("value", int4)
		})
		.match(Live, { id: s.id, kind, seq: s.seq, title: e.title })
		.where(r.not(failing, { id: s.id }))
		.find({ id: s.id, title: e.title })
})

/** The schema installed through its first migration as `grizzle generate` drafts and serves it. */
export const rowKeyNegationTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "row key negation",
	fixture: Stored,
	programs: { driven },
	contexts: [],
	label: "row_key_negation",
	ambient: ordinarySession
})

/**
 * A case: `keys` keys of each kind, each holding the path's value at its current change (so the driver reaches every
 * key of the kind, `keys` rows), and the pg_class state of every table.
 */
interface Negation {
	readonly keys: number
	readonly state: PgClassState
}

export const negationGen: Gen<Negation> = (s) => ({
	keys: s.draw(int(2, 300)),
	state: s.draw(element<PgClassState>(pgClassStates))
})

export type NegationFeature = `with every table ${PgClassState}`

/** The path and the value the call reads. */
const thePath = 1
const theValue = 5

/**
 * One case in its one transaction, which the case's end rolls back: the keys stored, every table stood in the case's
 * pg_class state, and the read run with no advice in force, a `titles` clause no key's title equals: the driver reaches
 * d keys and each is tested once at its id, so no node of the plan runs more than d times, and no CTE is scanned per row
 * for more than one row a loop: never a set of every driven key (a key set) joined inside each key's test, which reads
 * the d keys at each of the d keys, the square of the keys (95cd1e42 on Timeback's filterMetadataCountOf: 1,208 keys,
 * 1.46M inner loops, 15.2 s).
 */
export const runNegation = (
	installed: Installed,
	connection: CaseConnection,
	c: Negation,
	k: Case<NegationFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const kinds = `(VALUES (${String(names.code(Kind, "item"))}::smallint), (${String(names.code(Kind, "test"))}::smallint)) AS t(k)`
		const load: StateLoad = {
			tables: [names.table(Str), names.table(Live)],
			units: c.keys,
			load: (from, to) =>
				Effect.andThen(
					connection.query(
						`INSERT INTO ${names.table(Live)} SELECT i, k, 1, i FROM generate_series(${String(from)}, ${String(to)}) AS g(i), ${kinds}`,
						[]
					),
					connection.query(
						`INSERT INTO ${names.table(Str)} SELECT i, k, 1, ${String(thePath)}, ${String(theValue)} FROM generate_series(${String(from)}, ${String(to)}) AS g(i), ${kinds}`,
						[]
					)
				)
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Stored, []),
			driven,
			"the driven keys"
		)
		const plan = yield* unadvisedRun(session, read, {
			kind: "item",
			path: thePath,
			seqs: [],
			titles: [{ value: -1 }],
			value: theValue
		})
		const d = c.keys
		const over = Arr.filter(
			[...planNodes(plan)],
			(n) =>
				n.actualLoops > d || (n.nodeType === "CTE Scan" && n.actualLoops > 1 && n.actualRows > 1)
		)
		assert.ok(
			over.length === 0,
			`${Formatter.format(c)}: the driver reaches ${String(d)} keys, yet ${Arr.join(
				Arr.map(
					over,
					(n) => `${n.nodeType} ran ${String(n.actualLoops)} loops of ${String(n.actualRows)} rows`
				),
				"; "
			)}\n${read.statement.sql}`
		)
		k.note(`with every table ${c.state}`)
	})
