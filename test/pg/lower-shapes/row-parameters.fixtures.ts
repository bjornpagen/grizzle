/** What row-parameters.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { outline } from "#bench/query/support/plans.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedPageRead,
	standIn,
	type StateLoad,
	unadvisedExplain
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { paramInputText } from "#test/support/wire.ts"

/** The kinds of key: a closed code. */
const Kind = closed.ordered("Kind", ["item", "test"])

/** Each key of a kind and its title (Timeback's LiveEntry, its titleFolded). */
const Entry = relation("Entry", { id: int4, kind: closedId(Kind), title: str.bytes(32) }, [
	"id",
	"kind"
])

/** Each tag of a key (Timeback's facts a facet reads, VersionItemType's item type). */
const Tag = relation("Tag", { id: int4, kind: closedId(Kind), tag: int4 }, ["id", "kind", "tag"])

/** Each key its unit, so Tagged, a join of Entry and Tag at the key, is stored (analysis/derived/storage.ts). */
const Stored = schema(
	"RowParameters",
	[Kind, Entry, Tag],
	[unit("Key", { id: int4, kind: closedId(Kind) }, "keyed")]
)

/**
 * Each tag of a key beside the key's title, stored, one range of a tag's keys in id order (Timeback's LiveFacet, which
 * carries titleFolded beside the fields its lists sort by).
 */
const Tagged = derived(
	"Tagged",
	query(Stored).rule((r) => {
		const e = v(Entry, "tagged")
		const { tag } = v(Tag, "taggedTag")
		return r
			.match(Entry, { id: e.id, kind: e.kind, title: e.title })
			.match(Tag, { id: e.id, kind: e.kind, tag })
			.find({ id: e.id, kind: e.kind, tag, title: e.title })
	})
)

const Level = schema.extend([Stored], "RowParametersLevel", [Tagged], [])

const kind = param("kind", closedId(Kind))
const theTag = param("tag", int4)
/** The walked row's fields, each a parameter of the rule that tests them (qti-pie's rowIdentifier, rowTitleFolded). */
const rowId = param("id", int4)
const rowTitle = param("title", str.bytes(32))
const clause = { pattern: Text.patternColumn("iu") } as const

/**
 * Each walked row some required `title~` clause fails (qti-pie's allFailsAtRow over textMatchesAtRow): the clause's
 * pattern tested against the row's title, a parameter, reading no stored relation.
 */
const failsAtRow = query(Level).rule((r) => {
	const clauses = r.relation("clauses", clause)
	const c = v(clauses, "clause")
	return r
		.match(clauses, { pattern: c.pattern })
		.where(Logic.not(Text.matches(rowTitle, c.pattern)))
		.find({ id: rowId })
})

/**
 * A tag's keys of the kind, by id, that no clause fails (qti-pie's facetDrivenOf): each walked row of Tagged tested by
 * `r.not` of failsAtRow bound to the row's own id and title.
 */
const rowPage = query(Level)
	.rule((r) => {
		const { id, title } = v(Tagged, "walked")
		const failing = failsAtRow.bind({
			clauses: r.relation("clauses", clause),
			id,
			title
		})
		return r
			.match(Tagged, { id, kind, tag: theTag, title })
			.where(r.not(failing, { id }))
			.find({ id })
	})
	.orderBy(["id", "asc"])

/** The schema installed through its first migration as `grizzle generate` drafts and serves it, paging `rowPage`. */
export const rowParametersTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "row parameters",
	fixture: Level,
	programs: { rowPage: answered(paged(rowPage)) },
	contexts: [],
	label: "row_parameters",
	ambient: ordinarySession
})

/** A case: the pg_class state and the call's `title~` clauses (none, one or two). */
interface Clauses {
	readonly state: PgClassState
	readonly patterns: ReadonlyArray<string>
}

export const clausesGen: Gen<Clauses> = (s) => ({
	state: s.draw(element<PgClassState>(pgClassStates)),
	patterns: s.draw(element([[], ["^t1"], ["^t1", "3"], ["7$"]] as const))
})

export type RowParametersFeature =
	| `with every table ${PgClassState}`
	| "a title clause sent"
	| "no clause sent"

/** The keys, the rows a window takes, and the tag the page reads: key i is tagged i % 5. */
const keys = 2000
const size = 10
const tagRead = 2

/** Every key of the kind item (code 0), titled `t<i>`, tagged i % 5. */
const loaded = (session: BenchSession, installed: Installed): StateLoad => {
	const names = namesOf(installed)
	const entries = names.table(Entry)
	const tags = names.table(Tag)
	const tagged = names.table(Tagged)
	return {
		tables: [entries, tags, tagged],
		units: keys,
		load: (from, to) =>
			session
				.values(
					`INSERT INTO ${entries} (id, kind, title) SELECT i, 0, 't' || i::text FROM generate_series(${from}, ${to}) AS g(i)`,
					[]
				)
				.pipe(
					Effect.andThen(
						session.values(
							`INSERT INTO ${tags} (id, kind, tag) SELECT i, 0, i % 5 FROM generate_series(${from}, ${to}) AS g(i)`,
							[]
						)
					),
					Effect.andThen(
						session.values(
							`INSERT INTO ${tagged} (id, kind, tag, title) SELECT i, 0, i % 5, 't' || i::text FROM generate_series(${from}, ${to}) AS g(i)`,
							[]
						)
					),
					Effect.asVoid
				)
	}
}

/** The keys the page holds: tagged `tagRead`, every clause's pattern matching the title (blind to case). */
const expected = (c: Clauses): ReadonlyArray<number> =>
	Arr.filter(
		Array.from({ length: keys }, (_, i) => i + 1),
		(i) =>
			i % 5 === tagRead && Arr.every(c.patterns, (p) => new RegExp(p, "iu").test(`t${String(i)}`))
	)

/**
 * One case in its one transaction: the keys stored, every table stood in the case's pg_class state, then the page's
 * first window read as the reader serves it. The window holds the first ten keys the clauses pass; its plan with no
 * advice in force scans no CTE, reads Entry not at all (the walked row's title is its own), and reads Tagged by one
 * walk, looped no more than once.
 */
export const runRowParameters = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: Clauses,
	k: Case<RowParametersFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const session = caseTransaction(connection)
		yield* standIn(session, loaded(session, installed), c.state)
		const page = yield* servedPageRead(
			installed,
			fullWorldRole(installed, Level, []),
			rowPage,
			"the tag's keys every clause passes"
		)
		const codes = namesOf(installed).installation.names.codes
		const params = {
			kind: "item",
			tag: tagRead,
			clauses: Arr.map(c.patterns, (pattern) => ({ pattern }))
		}
		const window = yield* runWindow(
			page.runtime,
			connection,
			params,
			codes,
			{ kind: "start" },
			size
		)
		assert.deepEqual(
			Arr.map(window.keys, (key) => String(key[0])),
			Arr.map(Arr.take(expected(c), size), String),
			`${Formatter.format(c)}: the window holds the first keys every clause passes\n${window.sql}`
		)
		const plan = yield* unadvisedExplain(
			session,
			window.sql,
			Arr.map(window.params, paramInputText)
		)
		const nodes = [...planNodes(plan)]
		const names = namesOf(installed)
		const entries = Arr.filter(nodes, (n) => Option.contains(n.relation, names.tableIdent(Entry)))
		const ctes = Arr.filter(nodes, (n) => n.nodeType === "CTE Scan")
		const walks = Arr.filter(nodes, (n) => Option.contains(n.relation, names.tableIdent(Tagged)))
		assert.ok(
			entries.length === 0 && ctes.length === 0 && Arr.every(walks, (n) => n.actualLoops <= 1),
			`${Formatter.format(c)}: ${String(entries.length)} reads of Entry, ${String(ctes.length)} CTE scans, Tagged looped ${Arr.join(
				Arr.map(walks, (n) => String(n.actualLoops)),
				", "
			)}: each walked row's clauses must be tested at the row itself\n${window.sql}\n${outline(plan, 0)}`
		)
		k.note(`with every table ${c.state}`)
		k.note(c.patterns.length > 0 ? "a title clause sent" : "no clause sent")
	})
