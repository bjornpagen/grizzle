/**
 * A call never upgrades a borrow: where the judge takes a unit exclusively at COMMIT (physical/ddl/rules.ts
 * judgeBorrows, the unit a stored relation is kept under, at the keys the call wrote to its holders), the call holds
 * that unit exclusively from its flight, at every key it holds it at, whatever site first borrowed it shared
 * (analysis/isolation/borrows.ts memberBorrows `take`: one borrow a lock, at the strongest mode any site needs). A call
 * holding the unit shared in flight and taking it exclusively at its judge would wait there on every other call holding
 * it shared, each waiting on it in turn: two such calls deadlock (40P01) at COMMIT. The law stating the stored relation
 * may sit at a level above the writer's login, which proves its members over the installation's facts all the same
 * (program/isolation/borrows.ts BorrowFacts).
 *
 * The box, metis's D17 shape 2b' (served-cross-level.test.ts): a ledger of sittings (Session) and each step's outcome
 * (Outcome) under unit Child(child); GateRun and StopRun, two selections of Outcome, each stored under Child, and Laws
 * above them, their mirrors, and the installation's login reading each by a reader besides the mirrors, so a table serves each and
 * the judge borrows Child exclusively at the keys of the Outcome rows a call writes. One login,
 * over the ledger or over Laws, proved over the installation's facts as generate proves it, its one member inserting
 * Outcome rows the call states or rows of the call's sitting at :child, a read of Child's rows besides.
 *
 * Oracle (specification): the judge borrows Child (GateRun and StopRun are stored under it), and the member's one
 * borrow of Child is exclusive, in flight, and the member faults nowhere.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	login,
	mirrors,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin, membersOver } from "#test/support/change-login.ts"

const LEVELS = ["ledger", "laws"] as const
const READS = ["the rows the call states", "rows of the sitting at :child"] as const

interface UpgradeCase {
	readonly level: (typeof LEVELS)[number]
	readonly read: (typeof READS)[number]
}

type Feature = (typeof LEVELS)[number] | (typeof READS)[number]

const caseGen: Gen<UpgradeCase> = (s) => ({
	level: s.draw(element(LEVELS)),
	read: s.draw(element(READS))
})

const Session = relation("Session", { child: int4, stage: int4 }, ["child", "stage"])
const Outcome = relation("Outcome", { child: int4, stage: int4, at: int4, variable: int4 }, [
	"child",
	"stage",
	"at",
	"variable"
])

/** The outcome variables GATE and STOP, by their codes. */
const gate = 1
const stop = 2

const Ledger = schema("JudgeUpgrade", [Session, Outcome], [unit("Child", { child: int4 }, "keyed")])
/** The steps of the outcomes of variable `code`. */
const runsOf = (code: number) =>
	query(Ledger).rule((r) => {
		const { child, stage, at, variable } = v(Outcome, "outcome")
		return r
			.match(Outcome, { child, stage, at, variable })
			.where(Logic.eq(variable, code))
			.find({ child, stage, at })
	})
const GateRun = derived("GateRun", runsOf(gate))
const StopRun = derived("StopRun", runsOf(stop))
const Runs = schema.extend([Ledger], "JudgeUpgradeRuns", [GateRun, StopRun], [])
const Laws = schema.extend(
	[Runs],
	"JudgeUpgradeLaws",
	[],
	[mirrors(on(GateRun, "child", "stage", "at"), on(StopRun, "child", "stage", "at"))]
)

/** The writer's one member: an insert of Outcome rows the call states, or of its sitting at :child. */
const insertedOf = (c: UpgradeCase) =>
	c.read === "the rows the call states"
		? []
		: query(Ledger).rule((r) => {
				const { child, stage } = v(Session, "sitting")
				return r
					.match(Session, { child, stage })
					.where(Logic.eq(child, param("child", int4)))
					.find({ child, stage, at: param("at", int4), variable: param("variable", int4) })
			})

/** The case's login over `base`: one role inserting Outcome by its one member (insertedOf). */
const loginOf = (c: UpgradeCase, base: typeof Ledger | typeof Laws) => {
	const writer = role(base, "writer", wholeEntriesOf(base), {
		writes: { Outcome: "insert" },
		contexts: [],
		scope: {}
	})
	return changeLogin(
		login(base, "app", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, { member: ChangeSet.empty(writer).insert(Outcome, insertedOf(c)) })
			]
		})
	)
}

/**
 * The installation's login, over Laws: the case's writer, and a reader of GateRun's and StopRun's rows as they are
 * besides the mirrors, so a table serves each (analysis/derived/storage.ts).
 */
const installationOf = (c: UpgradeCase) => {
	const writer = role(Laws, "writer", wholeEntriesOf(Laws), {
		writes: { Outcome: "insert" },
		contexts: [],
		scope: {}
	})
	const reader = role(Laws, "reader", wholeEntriesOf(Laws), { writes: {}, contexts: [], scope: {} })
	return changeLogin(
		login(Laws, "app", [writer, reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, { member: ChangeSet.empty(writer).insert(Outcome, insertedOf(c)) }),
				workload(reader, {
					gates: query(reader).rule((r) => {
						const { child, stage, at } = v(GateRun, "run")
						return r.match(GateRun, { child, stage, at }).find({ child, stage, at })
					}),
					stops: query(reader).rule((r) => {
						const { child, stage, at } = v(StopRun, "run")
						return r.match(StopRun, { child, stage, at }).find({ child, stage, at })
					})
				})
			]
		})
	)
}

/** A call holding a unit the judge borrows exclusively holds it exclusively from its flight: no borrow is upgraded. */
export const aUnitTheJudgeBorrowsExclusivelyIsHeldExclusivelyFromTheCallsFlight = property.exhaust(
	finite(caseGen),
	{
		box: "a ledger of Session and Outcome under unit Child, the mirrors of GateRun and StopRun a level up, each stored under Child; a login over the ledger or Laws inserting Outcome, rows the call states or of its sitting at :child",
		needs: {},
		situations: [...LEVELS, ...READS] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (c: UpgradeCase) =>
			Effect.sync(() => {
				k.note(c.level)
				k.note(c.read)
				const installation = installationOf(c).artifacts
				assert.deepEqual(
					Arr.map(
						installation.laws.theory.upkeeps,
						(u) => `${u.relation} ${u.stored.declared.unit}`
					),
					["GateRun Child", "StopRun Child"],
					"the judge borrows Child, the unit GateRun and StopRun are stored under"
				)
				const members = succeeded(
					membersOver(loginOf(c, c.level === "ledger" ? Ledger : Laws), installation),
					"the login's compile"
				)
				assert.ok(members.length > 0, "the member compiles a variant")
				for (const { entry } of members) {
					const { borrows, faults } = entry.compiled.locks
					const where = `a login over ${c.level}, ${c.read}`
					assert.deepEqual(
						Arr.map(faults, (f) => `${f.statement} ${f.relation} ${f.kind}`),
						[],
						`${where}: the member's faults`
					)
					assert.deepEqual(
						Arr.flatMap(borrows, (b) =>
							b.lock.kind === "unit" && b.lock.unit === "Child" ? [`${b.mode} ${b.at}`] : []
						),
						["exclusive flight"],
						`${where}: the member's borrows of Child`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the member's one borrow of Child is exclusive, in flight, whatever site first borrowed it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\tfor (const site of bound) {\n\t\t\t\ttake(lock, "exclusive", unfounded(at, lock, w.relation, site))\n',
				replacement:
					'\t\t\tfor (const site of bound) {\n\t\t\t\ttake(lock, "shared", unfounded(at, lock, w.relation, site))\n',
				why: "A write of a unit's rows borrows the unit shared in flight: the insert of Outcome holds Child shared, and the judge, which borrows Child exclusively at COMMIT at the keys of the Outcome rows the call wrote, upgrades it there, where two such calls each wait on the other's shared borrow."
			}
		]
	}
)
