/** What fold-probe.test.ts reads: the schema, its template, the space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { type PlanNode, planNodes, scannedRows } from "#bench/harness/explain.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { derived, relation, schema } from "#compiler/public/schema.ts"
import { caseTransaction, fullWorldRole, servedRead, servedRun } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

/**
 * edullm's learning-commons crosswalk, as its Knowledge Graph stores it: which learning components support which
 * standard, the pairs of a state standard and a hub standard that share components, with how many they share, and the
 * hub standards.
 */
const Supports = relation("Supports", { component: int4, item: int4 }, ["component", "item"])

const Pair = relation("Pair", { state: int4, hub: int4, shared: int4 }, ["state", "hub"])

const Hub = relation("Hub", { standard: int4 }, ["standard"])

const Stored = schema("FoldProbe", [Supports, Pair, Hub], [])

/** How many components support each standard some component supports: a fold of Supports by its item. */
const SupportCount = derived(
	"SupportCount",
	query(Stored).rule((r) => {
		const { component, item } = v(Supports, "supports")
		return r.match(Supports, { component, item }).find({ standard: item, supports: r.count() })
	})
)

/**
 * The pairs derived from the supports, as learning-commons derives them where it stores none: each hub standard and
 * each standard no hub that a component supports beside it, with how many components support both.
 */
const Paired = derived(
	"Paired",
	query(Stored).rule((r) => {
		const hub = v(Supports, "hubSupports")
		const state = v(Supports, "stateSupports")
		return r
			.match(Hub, { standard: hub.item })
			.match(Supports, { component: hub.component, item: hub.item })
			.match(Supports, { component: hub.component, item: state.item })
			.where(r.not(Hub, { standard: state.item }))
			.find({ state: state.item, hub: hub.item, shared: r.count() })
	})
)

const Views = schema.extend([Stored], "FoldProbe_1", [SupportCount, Paired], [])

/** The order a read matches its relations in. */
type MatchOrder = "pair first" | "counts first"

/** Where a read's pairs are: stored, or derived from the supports (Paired). */
type PairsOf = "stored" | "derived"

/**
 * A standard's crosswalk, whichever end of it the standard is: each pair, with how many components support each end,
 * the two counts the fold's occurrences joined by the pair's ends, as learning-commons' reader reads them; the pair
 * matched first, as the reader matches it, or after the counts, whose keys only the pair binds; the pairs stored or
 * derived.
 */
const crosswalkOf = (order: MatchOrder, pairs: PairsOf) =>
	query(Views).rule((r) => {
		const storedPair = v(Pair, "pair")
		const derivedPair = v(Paired, "pair")
		const { state, hub, shared } = pairs === "stored" ? storedPair : derivedPair
		const stateCount = v(SupportCount, "stateCount")
		const hubCount = v(SupportCount, "hubCount")
		const standard = param("standard", int4)
		const matched =
			order === "pair first"
				? (pairs === "stored" ? r.match(Pair, storedPair) : r.match(Paired, derivedPair))
						.match(SupportCount, { standard: state, supports: stateCount.supports })
						.match(SupportCount, { standard: hub, supports: hubCount.supports })
				: ((counted) =>
						pairs === "stored"
							? counted.match(Pair, storedPair)
							: counted.match(Paired, derivedPair))(
						r
							.match(SupportCount, { standard: state, supports: stateCount.supports })
							.match(SupportCount, { standard: hub, supports: hubCount.supports })
					)
		return matched.where(Logic.or([Logic.eq(state, standard), Logic.eq(hub, standard)])).find({
			state,
			hub,
			shared,
			stateSupports: stateCount.supports,
			hubSupports: hubCount.supports
		})
	})

const crosswalk = crosswalkOf("pair first", "stored")
const countsFirst = crosswalkOf("counts first", "stored")
const derivedCrosswalk = crosswalkOf("pair first", "derived")
const derivedCountsFirst = crosswalkOf("counts first", "derived")

/** The schema installed through its first migration, with a reader login whose workload's indexes the read earns. */
export const foldProbeTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "fold probe",
	fixture: Views,
	programs: { crosswalk, countsFirst, derivedCrosswalk, derivedCountsFirst },
	contexts: [],
	label: "fold_probe",
	ambient: ordinarySession
})

/**
 * A case: how many standards there are, the most components that support one (standard i has 1 + i mod `most`), how
 * many state standards there are, each paired with `hubs` hubs among the standards after them, the standard the read
 * asks for, a state or a hub, the order the read matches its relations in, whether the pairs are stored or derived
 * (where derived, each pair's shared components support its two ends alone, and no other standard has a support), and
 * whether the tables are analyzed before the read, as autovacuum would.
 */
interface FoldProbe {
	readonly standards: number
	readonly most: number
	readonly states: number
	readonly hubs: number
	readonly asked: "a state" | "a hub"
	readonly order: MatchOrder
	readonly pairs: PairsOf
	readonly at: number
	readonly statistics: "none" | "analyzed"
}

export const foldProbeGen: Gen<FoldProbe> = (s) => {
	const states = s.draw(int(200, 400))
	return {
		standards: s.draw(int(3000, 5000)),
		most: s.draw(int(4, 16)),
		states,
		hubs: s.draw(int(3, 12)),
		asked: s.draw(element(["a state", "a hub"] as const)),
		order: s.draw(element(["pair first", "counts first"] as const)),
		pairs: s.draw(element(["stored", "derived"] as const)),
		at: s.draw(int(1, states)),
		statistics: s.draw(element(["none", "analyzed"] as const))
	}
}

export type FoldProbeFeature =
	| "a state asked"
	| "a hub asked"
	| "the counts matched first"
	| "the pairs derived"

/** The hubs state `s` is paired with: `hubs` standards past the states, the k-th at states + 1 + (7s + k) mod 100. */
const hubsOf = (c: FoldProbe, s: number): ReadonlyArray<number> =>
	Array.from({ length: c.hubs }, (_, i) => c.states + 1 + ((7 * s + i + 1) % 100))

/**
 * How many components support standard `i`: 1 + i mod `most` where the pairs are stored; where they are derived, the
 * components each of its pairs shares, a state's k-th pair k of them.
 */
const supportsOf = (c: FoldProbe, i: number): number =>
	c.pairs === "stored"
		? 1 + (i % c.most)
		: Arr.reduce(
				Array.from({ length: c.states }, (_, s) => s + 1),
				0,
				(sum, s) =>
					Arr.reduce(hubsOf(c, s), sum, (inner, h, k) =>
						s === i || h === i ? inner + k + 1 : inner
					)
			)

/** How many supports the case stores: each standard's, or two for each component a pair shares. */
const storedSupports = (c: FoldProbe): number =>
	c.pairs === "stored"
		? Arr.reduce(
				Array.from({ length: c.standards }, (_, i) => i + 1),
				0,
				(sum, i) => sum + supportsOf(c, i)
			)
		: c.states * c.hubs * (c.hubs + 1)

/** The standard the case asks for: state `at`, or the first hub state `at` is paired with. */
const askedOf = (c: FoldProbe): number =>
	c.asked === "a state" ? c.at : (hubsOf(c, c.at)[0] ?? c.at)

/** A pair the read delivers: its ends, how many components they share, and how many support each end. */
interface Delivered {
	readonly state: number
	readonly hub: number
	readonly shared: number
	readonly stateSupports: number
	readonly hubSupports: number
}

/** The read's rows on the host. */
const expected = (c: FoldProbe): ReadonlyArray<Delivered> => {
	const asked = askedOf(c)
	return Arr.flatMap(
		Array.from({ length: c.states }, (_, i) => i + 1),
		(s) =>
			Arr.flatMap(hubsOf(c, s), (h, k) =>
				s === asked || h === asked
					? [
							{
								state: s,
								hub: h,
								shared: k + 1,
								stateSupports: supportsOf(c, s),
								hubSupports: supportsOf(c, h)
							}
						]
					: []
			)
	)
}

/**
 * The most the read's scans of Supports read over every loop: each delivered pair's two ends' supports, which their
 * counts fold; and where the pairs are derived, each derivation of them, the read's and the two its fold's key set reads
 * (one for each end the fold is joined by), each of whose two arms, the pairs whose state is the asked standard and
 * those whose hub is, reads at most the asked standard's supports and the two supports of each of their components: 18
 * times the asked standard's supports.
 */
const boundOf = (c: FoldProbe, want: ReadonlyArray<Delivered>): number =>
	Arr.reduce(
		want,
		c.pairs === "derived" ? 18 * supportsOf(c, askedOf(c)) : 0,
		(sum, d) => sum + d.stateSupports + d.hubSupports
	)

/** A delivered pair as text, `state hub shared stateSupports hubSupports`. */
const textOf = (d: Delivered): string =>
	`${d.state} ${d.hub} ${d.shared} ${d.stateSupports} ${d.hubSupports}`

/**
 * The statements storing the case's rows by ordinary writes, then ANALYZE where the case draws it: the supports and the
 * pairs, or, where the pairs are derived, the hubs and each pair's k components, each supporting its state and its hub.
 */
const loaded = (installed: Installed, c: FoldProbe): ReadonlyArray<string> => {
	const names = namesOf(installed)
	const supports = names.table(Supports)
	const pair = names.table(Pair)
	const hub = names.table(Hub)
	const hubOf = `${c.states} + 1 + (7 * s + k) % 100`
	return [
		...(c.pairs === "stored"
			? [
					`INSERT INTO ${supports} SELECT k, i FROM generate_series(1, ${c.standards}) AS g(i), generate_series(1, 1 + i % ${c.most}) AS h(k)`,
					`INSERT INTO ${pair} SELECT s, ${hubOf}, k FROM generate_series(1, ${c.states}) AS g(s), generate_series(1, ${c.hubs}) AS h(k)`
				]
			: [
					`INSERT INTO ${hub} SELECT ${c.states} + h FROM generate_series(1, 100) AS g(h)`,
					`INSERT INTO ${supports} SELECT ((s - 1) * ${c.hubs} + k - 1) * ${c.hubs} + j, e.x FROM generate_series(1, ${c.states}) AS g(s), generate_series(1, ${c.hubs}) AS h(k), generate_series(1, k) AS m(j), LATERAL (VALUES (s), (${hubOf})) AS e(x)`
				]),
		...(c.statistics === "analyzed" ? Arr.map([supports, pair, hub], (t) => `ANALYZE ${t}`) : [])
	]
}

/**
 * The rows a plan's scans of `table` read over every loop, each scan's output and what its filters removed, and the
 * most the sum may exceed the rows read by: PostgreSQL 19 states a scan's rows a loop rounded to two places
 * (scannedRows), so each loop's rows may read up to half a hundredth over.
 */
const readOf = (plan: PlanNode, table: string): { readonly rows: number; readonly slack: number } =>
	Arr.reduce(
		Arr.filter(
			Arr.fromIterable(planNodes(plan)),
			(n) => Option.contains(n.relation, table) && n.nodeType !== "Bitmap Index Scan"
		),
		{ rows: 0, slack: 0 },
		(sum, n) => ({ rows: sum.rows + scannedRows(n), slack: sum.slack + n.actualLoops / 200 })
	)

/** A row the read delivers, its fields as text in heading order: `hub hubSupports shared state stateSupports`. */
const rowOf = (row: ReadonlyArray<unknown>): string => {
	const [hub, hubSupports, shared, state, stateSupports] = Arr.map(row, (x) =>
		typeof x === "string" ? x : String(x)
	)
	return `${state} ${hub} ${shared} ${stateSupports} ${hubSupports}`
}

/**
 * One case in its one transaction, which the case's end rolls back: the standards' supports and the pairs stored, then
 * the read of one standard's crosswalk run under its carried advice once the plan laws hold over it
 * (test/support/advice.ts servedRun), and run. It answers the host's pairs with each end's count, and its scans of
 * Supports read, over every loop, at most the supports of each delivered pair's two ends and, where the pairs are
 * derived, their derivations' at the asked standard (boundOf): each count is the fold of its own standard's supports,
 * read through the index on the standard, and each derivation the pairs of the asked standard alone, never every
 * standard's.
 */
export const runFoldProbe = (
	installed: Installed,
	connection: CaseConnection,
	c: FoldProbe,
	k: Case<FoldProbeFeature>
) =>
	Effect.gen(function* () {
		for (const sql of loaded(installed, c)) {
			yield* connection.query(sql, [])
		}
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Views, []),
			c.pairs === "stored"
				? c.order === "pair first"
					? crosswalk
					: countsFirst
				: c.order === "pair first"
					? derivedCrosswalk
					: derivedCountsFirst,
			`the crosswalk of ${askedOf(c)}`
		)
		const params = { standard: askedOf(c) }
		const plan = yield* servedRun(caseTransaction(connection), read, params)
		const rows = yield* connection.queryValues(read.statement.sql, read.params(params))
		const want = expected(c)
		assertThat(
			Arr.map(rows, rowOf),
			multisetOf(Arr.map(want, textOf)),
			`${Formatter.format(c)}: the crosswalk of ${askedOf(c)}`
		)
		const bound = boundOf(c, want)
		const scanned = readOf(plan, namesOf(installed).tableIdent(Supports))
		assert.ok(
			scanned.rows <= bound + scanned.slack,
			`${Formatter.format(c)}: the read's scans of Supports read ${scanned.rows} rows, at most the ${bound} of its ${want.length} pairs' ends and its derivations of them, of the ${storedSupports(c)} stored`
		)
		k.note(c.asked === "a state" ? "a state asked" : "a hub asked")
		if (c.order === "counts first") {
			k.note("the counts matched first")
		}
		if (c.pairs === "derived") {
			k.note("the pairs derived")
		}
	})
