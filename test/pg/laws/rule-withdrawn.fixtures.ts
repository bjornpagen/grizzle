/** What the property of rule-withdrawn.test.ts reads: the schema and its template, the space, and each case's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import {
	array,
	element,
	finite,
	type FiniteSpace,
	type Gen,
	subset,
	weighted,
	steeredAt
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option } from "effect"
import { identifierOf } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { baselineRuleChecks } from "#compiler/deploy/snapshot/violation.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { capturedDeltaOf, judgedStatementsOf } from "#test/support/judge.ts"
import { lawNamesOf, namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/**
 * A learner's sittings in the unit of the sitting, every relation mutable: Assignment, keyed by (child, number); Event,
 * a sitting's one event, keyed the same way, of a kind, 1 a start; and Log, a sitting's notes at instants, keyed by
 * (child, number, at), which no write here fills, and Noted, each sitting's latest note: an aggregate, which no checked
 * delta form holds, over a holder its unit binds no key of, so neither its upkeep nor a checked delta form bounds it and
 * every definition over it is read live, never stored (analysis/derived/storage.ts: unboundedUpkeep, and an aggregate's
 * delta form no checked one, UncheckedDelta), as metis's AssignmentStatus is. Over them, as AssignmentStatus reads its
 * sittings:
 *
 * - Status, each sitting's status: 0 where the assignment has no event, which reads Assignment at its key, its event's
 *   kind, and 2 for a note;
 * - Started, each sitting whose event is a start, or that holds a note.
 *
 * Two rules, each a containment of the assignments, judged by their probes, since Sitting is no sealed unit, its
 * members mutable: Assignment ⊆ Status, whose target reads its source at the containment's fields, which hold
 * Assignment's key; and Assignment ⊆ Started, which a start's removal or its kind's change breaks, its target reading
 * Event at the containment's fields, Event's key, with no row of Event the root requires.
 */
const Assignment = relation("Assignment", { child: int4, number: int4 }, ["child", "number"])
const Event = relation("Event", { child: int4, number: int4, kind: int4 }, ["child", "number"])
const Log = relation("Log", { child: int4, number: int4, at: int4 }, ["child", "number", "at"])

const Base = schema(
	"Withdrawn",
	[Assignment, Event, Log],
	[
		mutable(Assignment),
		mutable(Event),
		mutable(Log),
		unit("Sitting", { child: int4, number: int4 }, "keyed")
	]
)

/** Each sitting's latest note, an aggregate over Log at the sitting's key, a prefix of Log's. */
const Noted = derived(
	"Noted",
	query(Base).rule((r) => {
		const { child, number, at } = v(Log, "log")
		return r.match(Log, { child, number, at }).find({ child, number, last: r.max(at) })
	})
)

const Notes = schema.extend([Base], "Withdrawn_notes", [Noted], [])

const Status = derived(
	"Status",
	query(Notes)
		.rule((r) => {
			const { child, number } = v(Assignment, "assignment")
			return r
				.match(Assignment, { child, number })
				.where(r.not(Event, { child, number }))
				.find({ child, number, kind: 0 })
		})
		.rule((r) => {
			const { child, number, kind } = v(Event, "event")
			return r.match(Event, { child, number, kind }).find({ child, number, kind })
		})
		.rule((r) => {
			const { child, number, last } = v(Noted, "noted")
			return r.match(Noted, { child, number, last }).find({ child, number, kind: 2 })
		})
)

const Started = derived(
	"Started",
	query(Notes)
		.rule((r) => {
			const { child, number } = v(Event, "event")
			return r.match(Event, { child, number, kind: 1 }).find({ child, number })
		})
		.rule((r) => {
			const { child, number, last } = v(Noted, "noted")
			return r.match(Noted, { child, number, last }).find({ child, number })
		})
)

/** Assignment ⊆ Status and Assignment ⊆ Started, each by its target. */
const into = {
	Status: contained(on(Assignment, "child", "number"), on(Status, "child", "number")),
	Started: contained(on(Assignment, "child", "number"), on(Started, "child", "number"))
} as const

const Withdrawn = schema.extend(
	[Notes],
	"Withdrawn_top",
	[Status, Started],
	[into.Status, into.Started]
)

/** Withdrawn installed through its first migration, with no login: the template every case clones. */
export const withdrawnTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "withdrawn",
	content: { schema: "Withdrawn", logins: [] },
	versions: [{ schema: Withdrawn, declarations: noDeclarations }],
	options: {
		label: "withdrawn",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

const children = [1, 2] as const
const numbers = [1, 2] as const
const kinds = [0, 1] as const

/** One write of a transaction: an assignment or a sitting's event put or deleted, an event put over one that stands. */
type Op =
	| {
			readonly kind: "put" | "remove"
			readonly relation: "Assignment"
			readonly child: number
			readonly number: number
	  }
	| {
			readonly kind: "put"
			readonly relation: "Event"
			readonly child: number
			readonly number: number
			readonly event: number
	  }
	| {
			readonly kind: "remove"
			readonly relation: "Event"
			readonly child: number
			readonly number: number
	  }

/** A case: its transactions, each its writes in order, each judged against every law's whole check. */
interface Schedule {
	readonly transactions: ReadonlyArray<ReadonlyArray<Op>>
}

const at = (s: Parameters<Gen<Op>>[0]) => ({
	child: s.draw(element(children)),
	number: s.draw(element(numbers))
})

const opGen: Gen<Op> = weighted<Op>([
	[3, (s) => ({ kind: "put", relation: "Assignment", ...at(s) })],
	[2, (s) => ({ kind: "remove", relation: "Assignment", ...at(s) })],
	[3, (s) => ({ kind: "put", relation: "Event", ...at(s), event: s.draw(element(kinds)) })],
	[2, (s) => ({ kind: "remove", relation: "Event", ...at(s) })]
])

const scheduleGen: Gen<Schedule> = (s) => ({
	transactions: s.draw(array(array(opGen, { min: 1, max: 4 }), { min: 1, max: 4 }))
})

/** The situations a search must reach. */
type WithdrawnFeature =
	| "committed"
	| "refused by a rule"
	| "an assignment and its start added in one transaction"
	| "an assignment deleted"
	| "a start deleted under its assignment"
	| "a start's kind changed under its assignment"

export const withdrawnFeatures: Arr.NonEmptyReadonlyArray<WithdrawnFeature> = [
	"committed",
	"refused by a rule",
	"an assignment and its start added in one transaction",
	"an assignment deleted",
	"a start deleted under its assignment",
	"a start's kind changed under its assignment"
]

/** An assignment and its start, committed: what each aim writes first. */
const started = (child: number, number: number): ReadonlyArray<Op> => [
	{ kind: "put", relation: "Assignment", child, number },
	{ kind: "put", relation: "Event", child, number, event: 1 }
]

/** For each situation, a case constructed to reach it. */
const withdrawnAims = {
	"an assignment deleted": (s) => {
		const { child, number } = at(s)
		return {
			transactions: [
				started(child, number),
				[{ kind: "remove", relation: "Assignment", child, number }]
			]
		}
	},
	"a start deleted under its assignment": (s) => {
		const { child, number } = at(s)
		return {
			transactions: [started(child, number), [{ kind: "remove", relation: "Event", child, number }]]
		}
	},
	"a start's kind changed under its assignment": (s) => {
		const { child, number } = at(s)
		return {
			transactions: [
				started(child, number),
				[{ kind: "put", relation: "Event", child, number, event: 0 }]
			]
		}
	}
} as const satisfies { readonly [S in WithdrawnFeature]?: Gen<Schedule> }

export const withdrawnSpace = steeredAt(scheduleGen, withdrawnAims)

/** The statement of one write, on the installation's names. */
const statementOf = (installed: Installed, op: Op): string => {
	const names = namesOf(installed)
	const table = names.table(op.relation === "Assignment" ? Assignment : Event)
	const where = `child = ${op.child} AND number = ${op.number}`
	if (op.kind === "remove") {
		return `DELETE FROM ${table} WHERE ${where}`
	}
	return op.relation === "Assignment"
		? `INSERT INTO ${table} (child, number) VALUES (${op.child}, ${op.number}) ON CONFLICT DO NOTHING`
		: `INSERT INTO ${table} (child, number, kind) VALUES (${op.child}, ${op.number}, ${op.event}) ON CONFLICT (child, number) DO UPDATE SET kind = EXCLUDED.kind`
}

class Disagreed extends Data.TaggedError("Disagreed")<{ readonly message: string }> {}

/**
 * Judges the state `session`'s transaction leaves against each rule's whole check (its violation query over every
 * fact, lowered by the oracle baseline, deploy/snapshot/violation.ts baselineRuleChecks), which reads no delta, then
 * runs the judge (SET CONSTRAINTS ALL IMMEDIATE): it must refuse exactly when a rule is broken, naming one that is.
 * Answers whether it refused.
 */
const judged = (
	installed: Installed,
	session: RawSession,
	where: string,
	tables: ReadonlyArray<typeof Assignment | typeof Event | typeof Log | typeof Extra>
) =>
	Effect.gen(function* () {
		const installation = installed.installation
		const broken = new Set<LawId>()
		for (const c of baselineRuleChecks(installation)) {
			const found = yield* session.values(`SELECT EXISTS (${printStatement(c.query)})`, [])
			if (found[0]?.[0] === true) {
				broken.add(c.law)
			}
		}
		const refused = yield* refusalOf(session.query("SET CONSTRAINTS ALL IMMEDIATE", []))
		if (Option.isNone(refused)) {
			if (broken.size > 0) {
				return yield* new Disagreed({
					message: `the judge accepted a state that breaks ${Formatter.format([...broken])}, ${where}`
				})
			}
			return false
		}
		const { table, constraint } = refused.value
		const owner = Option.flatMap(table, (name) =>
			Arr.findFirst(tables, (r) => installation.names.relation(r.name).name === name)
		)
		const laws =
			Option.isNone(owner) || constraint === undefined
				? []
				: (lawsOfConstraint(
						installation.constraintToLaw,
						{ kind: "table", name: installation.names.relation(owner.value.name).name },
						constraint
					) ?? [])
		if (!Arr.some(laws, (law) => broken.has(law))) {
			return yield* new Disagreed({
				message: `refused under ${refused.value.code} ${constraint ?? "naming no constraint"} where the laws broken are ${Formatter.format([...broken])}, ${where}`
			})
		}
		return true
	})

/**
 * Holds the judge's probes to what can break each rule: Status and Started read live, so each rule reads their holders
 * itself; each rule is judged by its probes, since Sitting is no sealed unit, its members mutable (analysis/theory/unit.ts
 * wholeRule); Assignment ⊆ Started is probed from the rows Event loses, whose removal breaks it, its target reading
 * Event at the containment's fields; and from no row Assignment loses, which its target never reads, so a row the
 * source loses opens no fact through it.
 */
export const coverage = (installed: Installed) => {
	const installation: Installation = installed.installation
	for (const name of ["Status", "Started"] as const) {
		assert.equal(
			installation.checked.holding(name)?.kind,
			"live",
			`${name} is read live: it reads Noted, an aggregate over Log at fields its unit binds no key of`
		)
	}
	const laws = lawNamesOf(Withdrawn)
	/** The deltas the probes of the rule into `target` read, each probe's statement's. */
	const probedFrom = (target: keyof typeof into): ReadonlySet<string> => {
		const law = laws.lawOf(into[target])
		const rule = defined(
			Arr.findFirst(installation.laws.rules, (r) => r.law.id === law).pipe(Option.getOrUndefined),
			`the rule into ${target}`
		)
		assert.ok(
			rule.rule.kind !== "whole",
			`the rule into ${target} is judged by its probes: Sitting is no sealed unit, its members mutable`
		)
		const named = identifierOf(rule.named)
		const probes = Arr.filter(judgedStatementsOf(installation), (st) => st.rule === named)
		return new Set(Arr.flatMap(probes, (st) => [...st.deltas]))
	}
	/** The delta of the rows `relation` loses, which its capture logs. */
	const lost = (relation: "Assignment" | "Event"): string =>
		defined(
			capturedDeltaOf(installation, relation, "removed").pipe(Option.getOrUndefined),
			`the capture of the rows ${relation} loses`
		).name
	const started = probedFrom("Started")
	assert.ok(
		started.has(lost("Event")),
		"Assignment ⊆ Started is probed from the rows Event loses: its target reads Event at its fields"
	)
	assert.ok(
		!started.has(lost("Assignment")),
		"Assignment ⊆ Started is probed from no row Assignment loses: its target reads no row of Assignment"
	)
	assert.ok(
		!probedFrom("Status").has(lost("Assignment")),
		"Assignment ⊆ Status is probed from no row Assignment loses: its target reads Assignment at the containment's fields, its key, so a fact a removal withdraws stands only where a row the write added stands (analysis/theory/query.ts withdrawnAtSourceKey)"
	)
}

/** The situations one transaction reaches, from its writes and the rows that stood before it. */
const reachedBy = (
	ops: ReadonlyArray<Op>,
	before: ReadonlySet<string>
): ReadonlyArray<WithdrawnFeature> => {
	const reached: Array<WithdrawnFeature> = []
	const stood = (relation: string, o: Op) => before.has(`${relation} ${o.child} ${o.number}`)
	if (
		Arr.some(
			ops,
			(o) =>
				o.relation === "Assignment" &&
				o.kind === "put" &&
				Arr.some(
					ops,
					(e) =>
						e.relation === "Event" &&
						e.kind === "put" &&
						e.event === 1 &&
						e.child === o.child &&
						e.number === o.number
				)
		)
	) {
		reached.push("an assignment and its start added in one transaction")
	}
	if (
		Arr.some(
			ops,
			(o) => o.relation === "Assignment" && o.kind === "remove" && stood("Assignment", o)
		)
	) {
		reached.push("an assignment deleted")
	}
	if (
		Arr.some(
			ops,
			(o) =>
				o.relation === "Event" && o.kind === "remove" && stood("Start", o) && stood("Assignment", o)
		)
	) {
		reached.push("a start deleted under its assignment")
	}
	if (
		Arr.some(
			ops,
			(o) =>
				o.relation === "Event" &&
				o.kind === "put" &&
				o.event === 0 &&
				stood("Start", o) &&
				stood("Assignment", o)
		)
	) {
		reached.push("a start's kind changed under its assignment")
	}
	return reached
}

/** The rows that stand, as `Assignment child number` and, for each event that is a start, `Start child number`. */
const standingOf = (installed: Installed, session: RawSession) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const rows: Array<string> = []
		for (const row of yield* session.values(
			`SELECT child, number FROM ${names.table(Assignment)}`,
			[]
		)) {
			rows.push(`Assignment ${String(row[0])} ${String(row[1])}`)
		}
		for (const row of yield* session.values(
			`SELECT child, number FROM ${names.table(Event)} WHERE kind = 1`,
			[]
		)) {
			rows.push(`Start ${String(row[0])} ${String(row[1])}`)
		}
		return new Set(rows)
	})

/**
 * One case on its own clone: each transaction's writes in order on an owner session at SERIALIZABLE, its end judged as
 * `judged` judges it: refused, the transaction rolls back; accepted, it commits.
 */
export const runSchedule = (
	installed: Installed,
	session: RawSession,
	schedule: Schedule,
	c: Case<WithdrawnFeature>
) =>
	Effect.gen(function* () {
		for (const [place, ops] of schedule.transactions.entries()) {
			const where = `transaction ${place} of ${Formatter.format(schedule)}`
			yield* session.begin
			const before = yield* standingOf(installed, session)
			for (const op of ops) {
				yield* session.query(statementOf(installed, op), [])
			}
			c.noteAll(reachedBy(ops, before))
			if (yield* judged(installed, session, where, [Assignment, Event, Log])) {
				c.note("refused by a rule")
				yield* session.rollback
			} else {
				yield* session.commit
				c.note("committed")
			}
		}
	})

/**
 * The schema of the union case: Withdrawn's relations and Extra, a sitting's other claim, mutable in the unit of the
 * sitting; Claim, each sitting's assignment, extra or note, a union of three rules read live (it reads NotedOf, an
 * aggregate, as Noted is read); Unassigned, each claim of a sitting with no assignment, a match of Claim beside a
 * negation of Assignment at its key; and Unassigned ⊆ Event, the one rule, judged by its probes. Its root matches
 * Assignment only along Claim's first rule, so a fact it derives through Extra needs no row of Assignment: a row
 * Assignment loses opens one, and the judge reads it.
 */
const Extra = relation("Extra", { child: int4, number: int4 }, ["child", "number"])

const UnionBase = schema(
	"WithdrawnUnion",
	[Assignment, Event, Log, Extra],
	[
		mutable(Assignment),
		mutable(Event),
		mutable(Log),
		mutable(Extra),
		unit("Sitting", { child: int4, number: int4 }, "keyed")
	]
)

/** Each sitting's latest note, as Noted, over UnionBase. */
const NotedOf = derived(
	"NotedOf",
	query(UnionBase).rule((r) => {
		const { child, number, at } = v(Log, "log")
		return r.match(Log, { child, number, at }).find({ child, number, last: r.max(at) })
	})
)

const UnionNotes = schema.extend([UnionBase], "WithdrawnUnion_notes", [NotedOf], [])

const Claim = derived(
	"Claim",
	query(UnionNotes)
		.rule((r) => {
			const { child, number } = v(Assignment, "assignment")
			return r.match(Assignment, { child, number }).find({ child, number })
		})
		.rule((r) => {
			const { child, number } = v(Extra, "extra")
			return r.match(Extra, { child, number }).find({ child, number })
		})
		.rule((r) => {
			const { child, number, last } = v(NotedOf, "noted")
			return r.match(NotedOf, { child, number, last }).find({ child, number })
		})
)

const UnionClaims = schema.extend([UnionNotes], "WithdrawnUnion_claims", [Claim], [])

const Unassigned = derived(
	"Unassigned",
	query(UnionClaims).rule((r) => {
		const { child, number } = v(Claim, "claim")
		return r
			.match(Claim, { child, number })
			.where(r.not(Assignment, { child, number }))
			.find({ child, number })
	})
)

const UnionClaimed = schema.extend([UnionClaims], "WithdrawnUnion_unassigned", [Unassigned], [])

const WithdrawnUnion = schema.extend(
	[UnionClaimed],
	"WithdrawnUnion_top",
	[],
	[contained(on(Unassigned, "child", "number"), on(Event, "child", "number"))]
)

/** WithdrawnUnion installed through its first migration, with no login. */
export const withdrawnUnionTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "withdrawn union",
	content: { schema: "WithdrawnUnion", logins: [] },
	versions: [{ schema: WithdrawnUnion, declarations: noDeclarations }],
	options: {
		label: "withdrawn_union",
		extensions: [],
		compile: fixtureInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** A row of sitting (1, 1): its assignment, its extra, or its start. */
const unionRows = ["assignment", "extra", "start"] as const
type UnionRow = (typeof unionRows)[number]

/** A case: the rows of sitting (1, 1) a first transaction writes, then the rows a second leaves of them, or adds. */
interface UnionCase {
	readonly first: ReadonlyArray<UnionRow>
	readonly second: ReadonlyArray<UnionRow>
}

export const withdrawnUnionSpace: FiniteSpace<UnionCase> = finite((s) => ({
	first: s.draw(subset(unionRows, { min: 0, max: unionRows.length })),
	second: s.draw(subset(unionRows, { min: 0, max: unionRows.length }))
}))

export type WithdrawnUnionFeature =
	| "refused by a rule"
	| "committed"
	| "an assignment deleted beside its extra, refused"

/** The table of `row`'s relation and the statement putting it at sitting (1, 1), or removing it. */
const unionStatement = (installed: Installed, row: UnionRow, put: boolean): string => {
	const names = namesOf(installed)
	const table = names.table(row === "assignment" ? Assignment : row === "extra" ? Extra : Event)
	if (!put) {
		return `DELETE FROM ${table} WHERE child = 1 AND number = 1`
	}
	return row === "start"
		? `INSERT INTO ${table} (child, number, kind) VALUES (1, 1, 1)`
		: `INSERT INTO ${table} (child, number) VALUES (1, 1)`
}

/**
 * One case on its own clone: the first transaction writes its rows, judged as `judged` judges it, committed where
 * accepted; the second moves the rows that stand to its own, removing each that stands outside them and writing each
 * that does not stand among them, judged alike.
 */
export const runUnion = (
	installed: Installed,
	session: RawSession,
	drawn: UnionCase,
	c: Case<WithdrawnUnionFeature>
) =>
	Effect.gen(function* () {
		for (const name of [Claim.name, Unassigned.name]) {
			assert.equal(
				installed.installation.checked.holding(name)?.kind,
				"live",
				`${name} is read live: it reads NotedOf, an aggregate over Log at fields its unit binds no key of`
			)
		}
		const tables = [Assignment, Event, Log, Extra]
		let standing: ReadonlySet<UnionRow> = new Set()
		for (const [place, rows] of [drawn.first, drawn.second].entries()) {
			const where = `transaction ${place} of ${Formatter.format(drawn)}`
			const after = new Set(rows)
			yield* session.begin
			for (const row of unionRows) {
				if (standing.has(row) !== after.has(row)) {
					yield* session.query(unionStatement(installed, row, after.has(row)), [])
				}
			}
			if (yield* judged(installed, session, where, tables)) {
				c.note("refused by a rule")
				if (standing.has("assignment") && standing.has("extra") && !after.has("assignment")) {
					c.note("an assignment deleted beside its extra, refused")
				}
				yield* session.rollback
			} else {
				c.note("committed")
				yield* session.commit
				standing = after
			}
		}
	})
