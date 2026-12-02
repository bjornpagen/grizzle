/**
 * The lock order (analysis/isolation/borrows.ts lockOrder) over drawn members' borrows: up to three members, each
 * borrowing up to three of the units A, B and C and the series lock of R, in flight or at the judge, each borrow keying
 * up to two sites, each bound to a parameter or held under one of those locks, at the parameter or at the column of
 * the row another held lookup finds (core/certificate.ts FoundKey).
 *
 * Oracle: the order restated over the drawn borrows and found by trying every order of their locks
 * (lock-order.fixtures.ts expectedOf): where some order puts each edge's first lock before its second, the code's order
 * is the least of them by name, place by place; where none does, the code returns one cycle of those edges in its
 * order, each the edge the first member that needs it states.
 *
 * Features: an order with no edge, a flight lock before a judge lock, a held site's lock before the lock it keys, a found
 * key's lookup's lock before the lock it keys, a tie
 * broken by name, a lock only a held site names, a cycle of one, and a cycle of several locks.
 *
 * The installation's order (installationOrder) over the same members, beside an owned schema declaring some of the
 * units A to E, and R's series or not, and a judge keeping some of the units: the members' order with the judge's
 * kinds, then every declared unit and series it does not place, by name; a cycle stays the members' cycle.
 */

import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, String as Str } from "effect"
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
			"a held site's lock before the lock it keys",
			"a found key's lookup's lock before the lock it keys",
			"a tie broken by name",
			"a lock only a held site names",
			"a cycle of one",
			"a cycle of several locks",
			"a derived unit after every other lock"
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
				original: "\t\t(a, b) => rowsLast(a) - rowsLast(b) || compareStrings(a, b)\n",
				replacement: "\t\t(a, b) => rowsLast(a) - rowsLast(b) || compareStrings(b, a)\n",
				why: "Ties broken by the greatest name: two installations of one schema agree, but the order is no longer the one its doc and the lock plan's ids name."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\theldWithin(site).map((held) => ({ from: held.under, to: b.lock, by, why: "under" }))\n',
				replacement: "\t\t\t[]\n",
				why: "A held site's lock ranked anywhere: a call reads the key it learns under a lock it takes only later, so the key moves before it is locked."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t...key.flatMap((k) => (k.source.kind === "found" ? heldWithin(k.source.site) : []))\n',
				replacement: "",
				why: "A held lookup a key is found by ranked anywhere: the call reads the row whose column keys the lookup under a lock it takes only later, so the found key moves before the lookup's own lock is taken (a chain of lookups, as qti-pie's ledger reads Package content at the package a learner's item session found at its stage holds)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t(a, b) => rowsLast(a) - rowsLast(b) || compareStrings(a, b)\n",
				replacement: "\t\t(a, b) => compareStrings(a, b)\n",
				why: "A derived unit's tuple locks ranked by name among the advisory ones: rows R ranks before unit A, but every call takes its rows statements after its advisory borrow statements, so the order no longer names the order calls take their locks in."
			}
		]
	})

/** A case of the installation's order: the members' borrows, the units the owned schema declares, whether it declares
 * R's series, and the units its judge keeps. */
interface Installed {
	readonly members: Drawn
	readonly declared: ReadonlyArray<string>
	readonly series: boolean
	readonly judged: ReadonlyArray<string>
	/** The relations each in its derived unit (program/isolation/input.ts derivedUnitRelations). */
	readonly derived: ReadonlyArray<string>
}

type InstalledFeature =
	| "a declared unit no member borrows ranked"
	| "a declared series no member borrows ranked"
	| "every declared lock borrowed"
	| "a derived unit no member borrows ranked"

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

/** The installation's order ranks every declared unit and series: the members' order with the judge's kinds, then each
 * declared lock it leaves, by name. */
export const theInstallationsOrderRanksEveryDeclaredUnitAfterTheOrderItsMembersAndJudgeNeedByName =
	property.explore(installedGen, {
		needs: {},
		situations: [
			"a declared unit no member borrows ranked",
			"a declared series no member borrows ranked",
			"every declared lock borrowed",
			"a derived unit no member borrows ranked"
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
								? [{ kind: "series", relation: "R", field: "n", loc: SourceLoc("R", []) }]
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
				if (units.length > 0) {
					c.note("a declared unit no member borrows ranked")
				}
				if (series.length > 0) {
					c.note("a declared series no member borrows ranked")
				}
				if (units.length === 0 && series.length === 0) {
					c.note("every declared lock borrowed")
				}
				const derivedRest = Arr.filter(
					Arr.sort(drawn.derived, Order.String),
					(r) => !placed.has(`rows ${r}`)
				)
				if (derivedRest.length > 0) {
					c.note("a derived unit no member borrows ranked")
				}
				const ordered = Arr.map(members.value, lockName)
				assert.deepEqual(
					Arr.map(succeeded(got, "the installation's order"), lockName),
					[
						...Arr.filter(ordered, (n) => !Str.startsWith("rows ")(n)),
						...Arr.sort([...units, ...series], Order.String),
						...Arr.filter(ordered, (n) => Str.startsWith("rows ")(n)),
						...Arr.map(derivedRest, (r) => `rows ${r}`)
					],
					"the members' and judge's advisory order, every declared unit and series it leaves, by name, then its derived units, and every derived unit it leaves, by name"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the installation's order: the members' and judge's least order, each declared unit and series it leaves by name before its derived units, then each derived unit it leaves, by name"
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
					'\t\t\t\t...derived.toSorted(compareStrings).flatMap((relation) => left({ kind: "rows", relation }))\n',
				replacement: "\t\t\t\t...derived.toSorted(compareStrings).flatMap(() => [])\n",
				why: "The installation ranks no derived unit no member borrows: an ad-hoc ChangeSet that updates a family owner outside every declared unit, or checks a changed row's foreign key, is refused UnrankedLock for its rows."
			}
		]
	})
