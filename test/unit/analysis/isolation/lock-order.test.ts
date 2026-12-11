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
 *
 * An installation's history of three such installations, each ordered under the classes the one before left
 * (analysis/isolation/borrows.ts lockClasses): every kind two of them rank keeps its class, however its rank moved, a
 * new kind takes a class past every one minted, and no class is ever another kind's.
 */

import { assert } from "@bjornpagen/testing/assert"
import { array, boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import {
	escalatesByClass,
	installationOrder,
	lockName,
	lockOrder
} from "#compiler/analysis/isolation/borrows.ts"
import type { LockClasses } from "#compiler/core/certificate.ts"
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
	/** The declared units declared bulk (unit(name, heading, "bulk")), the rest keyed. */
	readonly bulk: ReadonlyArray<string>
}

type InstalledFeature =
	| "a declared unit no member borrows ranked"
	| "a declared series no member borrows ranked"
	| "a derived unit no member borrows ranked"
	| "every declared lock borrowed"
	| "a bulk unit escalable"
	| "a keyed unit taken by its keys alone"

const unitsGen: Gen<ReadonlyArray<string>> = (s) =>
	Arr.dedupe(s.draw(array(element(["A", "B", "C", "D", "E"] as const), { min: 0, max: 5 })))

const installedGen: Gen<Installed> = (s) => {
	const declared = s.draw(unitsGen)
	return {
		members: s.draw(drawnGen),
		declared,
		judged: Arr.filter(s.draw(unitsGen), (u) => declared.includes(u)),
		series: s.draw(boolean),
		derived: Arr.dedupe(s.draw(array(element(["S", "T"] as const), { min: 0, max: 2 }))),
		bulk: Arr.filter(s.draw(unitsGen), (u) => declared.includes(u))
	}
}

/** The installation's order of `drawn` (installationOrder), its classes drafted from `history`. */
const orderOf = (drawn: Installed, history: LockClasses) =>
	installationOrder(
		{
			theory: {
				upkeeps: Arr.map(drawn.judged, (unit) => ({ stored: { declared: { unit } } }))
			},
			owned: {
				units: new Map(
					Arr.map(
						drawn.declared,
						(u) => [u, { borrows: drawn.bulk.includes(u) ? "bulk" : "keyed" }] as const
					)
				),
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
		drawn.derived,
		history
	)

/** The installation's order ranks every declared unit and series and every derived unit: the members' order with the
 * judge's kinds, then each such lock it leaves, by name. */
export const theInstallationsOrderRanksEveryDeclaredUnitAfterTheOrderItsMembersAndJudgeNeedByName =
	property.explore(installedGen, {
		needs: {},
		situations: [
			"a declared unit no member borrows ranked",
			"a declared series no member borrows ranked",
			"a derived unit no member borrows ranked",
			"every declared lock borrowed",
			"a bulk unit escalable",
			"a keyed unit taken by its keys alone"
		] satisfies ReadonlyArray<InstalledFeature>,
		check: (_, c: Case<InstalledFeature>) => (drawn: Installed) =>
			Effect.sync(() => {
				const judge = Arr.map(drawn.judged, (unit) => ({ kind: "unit" as const, unit }))
				const members = lockOrder(drawn.members, judge)
				const got = orderOf(drawn, [])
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
					Arr.map(succeeded(got, "the installation's order").ranked, lockName),
					[
						...Arr.map(members.value, lockName),
						...Arr.sort([...units, ...series, ...derived], Order.String)
					],
					"the members' and judge's order, then every declared unit, series and derived unit it leaves, by name"
				)
				if (drawn.bulk.length > 0) {
					c.note("a bulk unit escalable")
				}
				if (Arr.some(drawn.declared, (u) => !drawn.bulk.includes(u))) {
					c.note("a keyed unit taken by its keys alone")
				}
				assert.deepEqual(
					Arr.map(succeeded(got, "the installation's order").escalable, lockName),
					Arr.map(Arr.sort(drawn.bulk, Order.String), (u) => `unit ${u}`),
					"the kinds a call may escalate are the declared bulk units, by name, and no keyed unit, series or derived unit"
				)
				const ordered = succeeded(got, "the installation's order")
				assert.deepEqual(
					escalatesByClass(ordered),
					Arr.map(
						ordered.classes,
						(slot) =>
							slot.kind === "live" && Arr.some(drawn.bulk, (u) => slot.handle === `unit ${u}`)
					),
					"each class escalates, the borrow function's fact of it, exactly where its kind is a declared bulk unit"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the installation's order: the members' and judge's least order, then each declared unit, series and derived unit it leaves, by name; its escalable kinds the declared bulk units"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\treturn order.classes.map((slot) => slot.kind === "live" && names.has(slot.handle))\n',
				replacement: "\treturn order.classes.map(() => false)\n",
				why: "No class escalates whatever its unit declares: a bulk unit's calls run the plain borrow function and take a lock for each of 850,000 keys, exhausting the server's lock table (53200)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t.filter(([, u]) => u.borrows === "bulk")\n',
				replacement: "",
				why: "Every declared unit escalates: a student's call borrowing its Learner past its budget takes the unit's lock exclusive, serializing every other student's write of it, where an undeclared unit keeps today's per-key borrow."
			},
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

type HistoryFeature =
	| "a kind kept whose rank moved"
	| "a kind new to the installation"
	| "a kind dropped"
	| "a kind dropped and borrowed again"

/** Each live class's kind, by its name, at its class. */
const classesBy = (classes: LockClasses): ReadonlyMap<string, number> =>
	new Map(
		Arr.flatMap(classes, (slot, at) => (slot.kind === "live" ? [[slot.handle, at] as const] : []))
	)

/**
 * An installation's history drafts every lock kind's class from the classes before it (lockClasses): over three drawn
 * installations of the same names, each ordered under the classes the one before left, the members' writers, units,
 * series and derived units drawn afresh at each, every kind two consecutive ones rank keeps its class whatever its
 * rank, every kind new to one takes a class past every class minted before, and a class once minted is never another
 * kind's.
 */
export const anInstallationsLockClassesKeepEveryKindsClassWhateverItsRankAndNeverReuseOne =
	property.explore(array(installedGen, { min: 3, max: 3 }), {
		needs: {},
		situations: [
			"a kind kept whose rank moved",
			"a kind new to the installation",
			"a kind dropped",
			"a kind dropped and borrowed again"
		] satisfies ReadonlyArray<HistoryFeature>,
		check: (_, c: Case<HistoryFeature>) => (history: ReadonlyArray<Installed>) =>
			Effect.sync(() => {
				let classes: LockClasses = []
				let ranked: ReadonlyArray<string> = []
				const minted = new Map<number, string>()
				for (const drawn of history) {
					const got = orderOf(drawn, classes)
					if (!got.ok) {
						return
					}
					const was = classesBy(classes)
					const now = classesBy(got.value.classes)
					const names = Arr.map(got.value.ranked, lockName)
					assertThat(
						[...now.keys()],
						setOf(names),
						"the classes number exactly the kinds the order ranks"
					)
					for (const [name, at] of now) {
						const kept = was.get(name)
						if (kept === undefined) {
							c.note("a kind new to the installation")
							assert.ok(
								at >= classes.length,
								`${name}, new, takes a class past the ${classes.length} minted`
							)
						} else {
							assert.equal(at, kept, `${name} keeps its class`)
							if (ranked.indexOf(name) !== names.indexOf(name)) {
								c.note("a kind kept whose rank moved")
							}
						}
						const owner = minted.get(at)
						if (owner !== undefined) {
							assert.equal(name, owner, `class ${at}, minted for ${owner}, is never another kind's`)
						}
						if (owner === undefined && [...minted.values()].includes(name)) {
							c.note("a kind dropped and borrowed again")
						}
						minted.set(at, name)
					}
					if (Arr.some([...was.keys()], (name) => !now.has(name))) {
						c.note("a kind dropped")
					}
					classes = got.value.classes
					ranked = names
				}
			}),
		oracle: {
			kind: "specification",
			name: "lock classes are append-only: a kind keeps its class whatever its rank, a new kind takes the next, and no class is reused"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\tconst drafted = rosterCodes(history, new Map(), {\n",
				replacement: "\tconst drafted = rosterCodes([], new Map(), {\n",
				why: "Classes are drafted afresh by name at every compile: a kind added before a held one by name moves the held kind's class, and a class once minted is another kind's."
			}
		]
	})
