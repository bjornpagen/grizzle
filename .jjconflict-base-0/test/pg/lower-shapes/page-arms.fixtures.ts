/** What page-arms.test.ts reads: its schema, its windows and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Order, String as Str } from "effect"
import { planNodes, scannedRows } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import type { Anchor } from "#compiler/live/index.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { type Run, runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedPageRead,
	standIn,
	unadvisedExplain
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { textsOfParams } from "#test/support/wire.ts"

const Identifier = str.and(str.bytes(64), str.regex("^.+$", "su"))

/** Entries of a list, as Timeback's live entries: each of a kind, named by its identifier, at a revision, updated at a time. */
const Entry = relation("Entry", { kind: int4, identifier: Identifier, at: int8, updatedAt: int8 }, [
	"at",
	"identifier",
	"kind"
])
const Arms = schema("PageArms", [Entry], [])

/** A term a search matches: any text. */
const term = () => param("term", str.regex("^.*$", "su"))

/**
 * One kind's entries a term matches, as Timeback's search reads them: by two rules, one matching the identifier and
 * one its lowercase, a union of two arms, paged in updatedAt order (a multi-column order, completed by the key).
 */
const searched = query(Arms)
	.rule((r) => {
		const { kind, identifier, at, updatedAt } = v(Entry, "entry")
		return r
			.match(Entry, { kind, identifier, at, updatedAt })
			.where(Logic.eq(kind, param("kind", int4)), Text.contains(identifier, term()))
			.find({ kind, identifier, at, updatedAt })
	})
	.rule((r) => {
		const { kind, identifier, at, updatedAt } = v(Entry, "entry")
		return r
			.match(Entry, { kind, identifier, at, updatedAt })
			.where(
				Logic.eq(kind, param("kind", int4)),
				Text.contains(Text.lowerAscii(identifier), term())
			)
			.find({ kind, identifier, at, updatedAt })
	})
	.orderBy(["updatedAt", "asc"], ["identifier", "asc"], ["at", "asc"])

/** The schema installed through its first migration, its reader paging the search. */
export const armsTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "page arms",
	fixture: Arms,
	programs: { searched: answered(paged(searched)) },
	contexts: [],
	label: "page_arms",
	ambient: ordinarySession
})

/**
 * Entries stored, numbered 1 to `entries`: entry g of kind g mod 2, at revision g, its identifier g × 7919 mod 2003 in
 * six digits, its update time g × 104729 mod 100, a hundred times each shared by some twenty entries of a kind, so
 * the order's equal-prefix arm past an anchor holds rows.
 *
 * @limitKind derived
 * @owner the page arms witness (page-arms.test.ts)
 * @unit rows of Entry
 * @scope one case's load
 * @derivation 2,000 entries are some ten leaves of the walk's index, past one leaf, so a walk and a range read
 *   different pages, as page-walk's are
 */
const entries = 2000

const entryOf = (g: number) => ({
	kind: g % 2,
	identifier: Str.padStart(6, "0")(String((g * 7919) % 2003)),
	at: g,
	updatedAt: (g * 104729) % 100
})

/**
 * A window's size: a few rows, and more.
 *
 * @limitKind derived
 * @owner the page arms witness (page-arms.test.ts)
 * @unit rows of a window
 * @scope one case's paging
 * @derivation a kind's 1,000 entries paged 25 at a time are 40 windows, each past an anchor but the first
 */
const sizes = [5, 25] as const

const kinds = [0, 1] as const

/** A case: the kind, the page size and the table's pg_class state. */
interface ArmsCase {
	readonly kind: (typeof kinds)[number]
	readonly size: (typeof sizes)[number]
	readonly state: PgClassState
}

export const armsGen: Gen<ArmsCase> = (s) => ({
	kind: s.draw(element(kinds)),
	size: s.draw(element(sizes)),
	state: s.draw(element(pgClassStates))
})

export type ArmsFeature = `with every table ${PgClassState}` | "a window past an anchor"

/**
 * The states whose plan is a cost rather than a proof, as page-walk's are: no statistics, statistics of a first
 * hundredth, or a table counted empty, where the planner counts the kind's rows few and a sort of them costs less than
 * a tenth of a walk (page-walk.fixtures.ts `priced`).
 */
const priced = (c: ArmsCase): boolean => c.state !== "analyzed" && c.state !== "large"

/** The windows read so far, the anchor of the next, and whether the last came back short of its size. */
interface Paging {
	readonly anchor: Anchor
	readonly runs: ReadonlyArray<Run>
	readonly ended: boolean
}

const unpaged: Paging = { anchor: { kind: "start" }, runs: [], ended: false }

/**
 * One case in its one transaction on `clone`, rolled back at its end: the entries stored and stood in the case's
 * pg_class state, and the search paged through from its first row, each window past the last one's last row, at the
 * empty term, which every identifier holds, and the window at the position halfway in. Its rows are the kind's entries
 * in updatedAt order, each once, and the positioned window's the entries there; and each window's generic plan with no
 * advice in force, outside the priced states (`priced`), reads at most each arm's own window from each of the window's
 * seeks: each arm walks its order's index from the window's start and stops at the window's size, or at its position
 * plus its size, never ranging every row of the kind and sorting them above the union.
 */
export const runArms = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: ArmsCase,
	k: Case<ArmsFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const table = names.table(Entry)
		const column = (field: "kind" | "identifier" | "at" | "updatedAt") => names.column(Entry, field)
		yield* standIn(
			session,
			{
				tables: [table],
				units: entries,
				load: (from, to) =>
					Effect.asVoid(
						connection.query(
							`INSERT INTO ${table} (${column("kind")}, ${column("identifier")}, ${column("at")}, ${column("updatedAt")}) ` +
								`SELECT g % 2, pg_catalog.lpad(((g::pg_catalog.int8 * 7919) % 2003)::pg_catalog.text, 6, '0'), g, (g::pg_catalog.int8 * 104729) % 100 ` +
								`FROM generate_series(${String(from)}, ${String(to)}) AS g`,
							[]
						)
					)
			},
			c.state
		)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Arms, []),
			searched,
			"the search"
		)
		const codes = names.installation.names.codes
		const params = { kind: c.kind, term: "" }
		const byOrder = Order.combine(
			Order.mapInput(Order.Number, (e: ReturnType<typeof entryOf>) => e.updatedAt),
			Order.combine(
				Order.mapInput(Order.String, (e: ReturnType<typeof entryOf>) => e.identifier),
				Order.mapInput(Order.Number, (e: ReturnType<typeof entryOf>) => e.at)
			)
		)
		const expected = Arr.map(
			Arr.sort(
				Arr.filter(Arr.map(Arr.range(1, entries), entryOf), (e) => e.kind === c.kind),
				byOrder
			),
			(e) => `${String(e.updatedAt)}|${e.identifier}@${String(e.at)}`
		)
		const paging = yield* Effect.reduce(
			Array.from({ length: Math.ceil(expected.length / c.size) + 1 }, (_, at) => at),
			() => unpaged,
			(at) =>
				at.ended
					? Effect.succeed(at)
					: Effect.map(
							runWindow(page.runtime, connection, params, codes, at.anchor, c.size),
							(run): Paging => {
								const last = run.keys.at(-1)
								return last === undefined || run.keys.length < c.size
									? { anchor: at.anchor, runs: [...at.runs, run], ended: true }
									: { anchor: { kind: "after", key: last }, runs: [...at.runs, run], ended: false }
							}
						)
		)
		assert.ok(paging.ended, `${Formatter.format(c)}: the windows end`)
		const delivered = Arr.flatMap(paging.runs, (w) =>
			Arr.map(w.keys, (key) => `${String(key[0])}|${String(key[1])}@${String(key[2])}`)
		)
		assert.deepEqual(
			delivered,
			expected,
			`${Formatter.format(c)}: the windows deliver the kind's entries in updatedAt order, each once`
		)
		const position = Math.floor(expected.length / 2)
		const positioned = yield* runWindow(
			page.runtime,
			connection,
			params,
			codes,
			{ kind: "at", position },
			c.size
		)
		assert.deepEqual(
			Arr.map(positioned.keys, (key) => `${String(key[0])}|${String(key[1])}@${String(key[2])}`),
			expected.slice(position, position + c.size),
			`${Formatter.format(c)}: the window at the position halfway in delivers the entries there`
		)
		const unquoted = Str.replaceAll('"', "")(Arr.lastNonEmpty(Str.split(".")(table)))
		for (const [w, skipped] of [
			[paging.runs[0], 0],
			[paging.runs[1], 0],
			[positioned, position]
		] as const) {
			if (w === undefined) {
				continue
			}
			const plan = yield* unadvisedExplain(session, w.sql, textsOfParams(w.params))
			if (priced(c)) {
				continue
			}
			const read = Arr.reduce(
				Arr.filter(
					[...planNodes(plan)],
					(n) => Option.contains(n.relation, unquoted) && n.nodeType !== "Bitmap Index Scan"
				),
				0,
				(sum, n) => sum + scannedRows(n)
			)
			const bound = 2 * 3 * (skipped + c.size + 1)
			assert.ok(
				read <= bound,
				`${Formatter.format(c)}: the window ${skipped === 0 ? "" : `at ${String(skipped)} `}read ${String(read)} entries, past each arm's own window from each seek, ${String(bound)}\n${w.sql}\n${outline(plan, 0)}`
			)
		}
		if (paging.runs.length > 1) {
			k.note("a window past an anchor")
		}
		k.note(`with every table ${c.state}`)
	})
