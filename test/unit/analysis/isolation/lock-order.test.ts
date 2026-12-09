/**
 * The lock order (analysis/isolation/borrows.ts lockOrder) over drawn members' borrows: up to three members, each
 * borrowing up to three of the units A, B and C, the series lock of R and the derived unit of S, in flight or at the
 * judge, each borrow keying up to two sites, each bound to a parameter or held under one of those locks, at the
 * parameter or at the column of the row another held lookup finds (core/certificate.ts FoundKey).
 *
 * Oracle: the order restated over the drawn borrows and found by trying every order of their locks
 * (lock-order.fixtures.ts expectedOf): an edge from each lock a member borrows in flight to each it borrows at the
 * judge, and none from the lock a site is held under, which the call takes in its one borrow statement with the lock
 * the site keys (write/borrow/plan.ts); where some order puts each edge's first lock before its second, the code's
 * order is the least of them by name, place by place; where none does, the code returns one cycle of those edges in its
 * order, each the edge the first member that needs it states.
 *
 * Features: an order with no edge, a flight lock before a judge lock, a site held under a lock, which orders none, a tie
 * broken by name, a cycle of one, and a cycle of several locks.
 *
 * The installation's order (installationOrder) over the same members, beside an owned schema declaring some of the
 * units A to E, and R's series or not, and a judge keeping some of the units: the members' order with the judge's
 * kinds, then every declared unit and series it does not place, by name; a cycle stays the members' cycle.
 */

import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import { installationOrder, lockName, lockOrder } from "#compiler/analysis/isolation/borrows.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { failed, succeeded } from "#test/support/assert.ts"
import {
	type Drawn,
	drawnGen,
	expectedOf,
	type OrderFeature,
	statedOf
} from "#test/unit/analysis/isolation/lock-order.fixtures.ts"

/** The lock order is the least by name of the orders the members' borrows need, or one cycle where none is. */
export const theLockOrderIsTheLeastByNameOfTheOrdersTheMembersBorrowsNeedOrOneCycleWhereNoneIs =
	property.explore(drawnGen, {
		needs: {},
		situations: [
			"an order with no edge",
			"a flight lock before a judge lock",
			"a site held under a lock, which orders none",
			"a tie broken by name",
			"a cycle of one",
			"a cycle of several locks"
		] satisfies ReadonlyArray<OrderFeature>,
		check: (_, c: Case<OrderFeature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const expected = expectedOf(drawn)
				for (const f of expected.features) {
					c.note(f)
				}
				const got = lockOrder(drawn, [])
				if (expected.order !== undefined) {
					assert.deepEqual(
						Arr.map(succeeded(got, "an order where one is"), lockName),
						[...expected.order],
						"the least order by name"
					)
					return
				}
				const cycle = Arr.map(failed(got, "a cycle where no order is"), statedOf)
				for (const [i, e] of cycle.entries()) {
					assert.equal(
						e.to,
						Arr.getUnsafe(cycle, (i + 1) % cycle.length).from,
						"each edge of the cycle leads to the next, the last to the first"
					)
					assert.ok(
						Arr.some(expected.edges, (x) => x.from === e.from && x.to === e.to && x.by === e.by),
						"each edge of the cycle is one the first member that needs it states"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the lock order restated over the drawn borrows: the least by name of every order that meets their edges, tried whole, or a cycle of those edges"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst names = [...locks.keys()].toSorted(compareStrings)\n",
				replacement: "\tconst names = [...locks.keys()].toSorted((a, b) => compareStrings(b, a))\n",
				why: "Ties broken by the greatest name: two installations of one schema agree, but the order is no longer the one its doc and the lock plan's ids name."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t\tthen.at === "judge" ? [{ from: first.lock, to: then.lock, by }] : []\n',
				replacement: "\t\t\t\t\t[]\n",
				why: "A judge's lock ranked anywhere: a call holding its flight's lock of one kind waits at its judge for another's, which a second call holds in flight while it waits at its judge for the first kind, and neither commits."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\tborrows.flatMap((first) =>\n\t\tfirst.at === "flight"\n\t\t\t? borrows.flatMap((then): ReadonlyArray<OrderEdge> =>\n\t\t\t\t\tthen.at === "judge" ? [{ from: first.lock, to: then.lock, by }] : []\n\t\t\t\t)\n\t\t\t: []\n\t)\n',
				replacement:
					'\t[\n\t\t...borrows.flatMap((b) =>\n\t\t\tb.keys.flatMap((site) =>\n\t\t\t\theldWithin(site).map((held): OrderEdge => ({ from: held.under, to: b.lock, by }))\n\t\t\t)\n\t\t),\n\t\t...borrows.flatMap((first) =>\n\t\t\tfirst.at === "flight"\n\t\t\t\t? borrows.flatMap((then): ReadonlyArray<OrderEdge> =>\n\t\t\t\t\t\tthen.at === "judge" ? [{ from: first.lock, to: then.lock, by }] : []\n\t\t\t\t\t)\n\t\t\t\t: []\n\t\t)\n\t]\n',
				why: "A held site's lock ranked before the lock it keys, as before the one borrow statement took every flight lock in id order: the schema whose step reads Place under unit Assembly to key unit Assembly is refused a cycle of held borrows the statement never waits in (test/pg/write/whole.test.ts)."
			}
		]
	})

/** A case of the installation's order: the members' borrows, the units the owned schema declares, whether it declares
 * R's series, the units its judge keeps, and the relations in their derived units. */
interface Installed {
	readonly members: Drawn
	readonly declared: ReadonlyArray<string>
	readonly series: boolean
	readonly judged: ReadonlyArray<string>
	readonly derived: ReadonlyArray<string>
}

type InstalledFeature =
	| "a declared unit no member borrows ranked"
	| "a declared series no member borrows ranked"
	| "a derived unit no member borrows ranked"
	| "every declared lock borrowed"

const unitsGen: Gen<ReadonlyArray<string>> = (s) =>
	Arr.dedupe(s.draw(array(element(["A", "B", "C", "D", "E"] as const), { min: 0, max: 5 })))

const installedGen: Gen<Installed> = (s) => {
	const declared = s.draw(unitsGen)
	return {
		members: s.draw(drawnGen),
		declared,
		judged: Arr.filter(s.draw(unitsGen), (u) => declared.includes(u)),
		series: s.draw(boolean),
		derived: Arr.dedupe(s.draw(array(element(["S", "T"] as const), { min: 0, max: 2 })))
	}
}

/** The installation's order ranks every declared unit and series and every derived unit: the members' order with the
 * judge's kinds, then each such lock it leaves, by name. */
export const theInstallationsOrderRanksEveryDeclaredUnitAfterTheOrderItsMembersAndJudgeNeedByName =
	property.explore(installedGen, {
		needs: {},
		situations: [
			"a declared unit no member borrows ranked",
			"a declared series no member borrows ranked",
			"a derived unit no member borrows ranked",
			"every declared lock borrowed"
		] satisfies ReadonlyArray<InstalledFeature>,
		check: (_, c: Case<InstalledFeature>) => (drawn: Installed) =>
			Effect.sync(() => {
				const judge = Arr.map(drawn.judged, (unit) => ({ kind: "unit" as const, unit }))
				const members = lockOrder(drawn.members, judge)
				const got = installationOrder(
					{
						theory: {
							upkeeps: Arr.map(drawn.judged, (unit) => ({ stored: { declared: { unit } } }))
						},
						owned: {
							units: new Map(Arr.map(drawn.declared, (u) => [u, u] as const)),
							statements: drawn.series
								? [
										{
											statement: {
												kind: "series",
												relation: "R",
												field: "n",
												loc: SourceLoc("R", [])
											},
											level: 0,
											entry: { kind: "derived" }
										}
									]
								: []
						}
					},
					drawn.members,
					drawn.derived
				)
				if (!members.ok) {
					assert.ok(!got.ok, "a cycle of the members' borrows is the installation's refusal")
					return
				}
				const placed = new Set(Arr.map(members.value, lockName))
				const units = Arr.filter(
					Arr.map(drawn.declared, (u) => `unit ${u}`),
					(name) => !placed.has(name)
				)
				const series = drawn.series && !placed.has("series R") ? ["series R"] : []
				const derived = Arr.filter(
					Arr.map(drawn.derived, (r) => `rows ${r}`),
					(name) => !placed.has(name)
				)
				if (units.length > 0) {
					c.note("a declared unit no member borrows ranked")
				}
				if (series.length > 0) {
					c.note("a declared series no member borrows ranked")
				}
				if (derived.length > 0) {
					c.note("a derived unit no member borrows ranked")
				}
				if (units.length === 0 && series.length === 0 && derived.length === 0) {
					c.note("every declared lock borrowed")
				}
				assert.deepEqual(
					Arr.map(succeeded(got, "the installation's order"), lockName),
					[
						...Arr.map(members.value, lockName),
						...Arr.sort([...units, ...series, ...derived], Order.String)
					],
					"the members' and judge's order, then every declared unit, series and derived unit it leaves, by name"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the installation's order: the members' and judge's least order, then each declared unit, series and derived unit it leaves, by name"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t...[...model.owned.units.keys()].map((unit): BorrowLock => ({ kind: "unit", unit })),\n',
				replacement: "",
				why: "The installation ranks only the units some member borrows: an ad-hoc ChangeSet served beside them that borrows another declared unit is refused UnrankedLock (test/pg/adapter/second-call, unit Row)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t\ts.kind === "series" ? [{ kind: "series", relation: s.relation }] : []\n',
				replacement: "\t\t\t\t\t[]\n",
				why: "The installation ranks a series' lock only where some served member writes its relation: a test's or an ad-hoc ChangeSet appending to the series beside them, which borrows its lock, is refused UnrankedLock."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\t\t...[...declared, ...derived.map((relation): BorrowLock => ({ kind: "rows", relation }))]\n',
				replacement: "\t\t\t\t...declared\n",
				why: "The installation ranks only the derived units some member borrows: an ad-hoc ChangeSet inserting a row of a group a served member counts, which borrows the referenced row's derived unit, is refused UnrankedLock."
			}
		]
	})
