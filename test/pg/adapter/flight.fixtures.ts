/** What the properties of flight.test.ts read: its spaces, models and helpers. */

import { type Reached } from "@bjornpagen/testing/features"
import { constant, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import type { EmittedText } from "#compiler/sql/ast.ts"
import type { CaseSpace } from "#test/support/flight/cases.ts"
import type { Interruption } from "#test/support/flight/drive.ts"
import {
	type Failure,
	type FlightCase,
	type FrameName,
	frameWrites,
	type InterruptionPoint,
	layoutOf,
	type Observation,
	type Planned
} from "#test/support/flight/model.ts"
import type { Delivered } from "#test/support/flight/scripted.ts"
import { testSql } from "#test/support/sql.ts"

/** The kinds the server answers on demand. */
export const space: CaseSpace = { failures: ["refused", "doomed", "hold"], serverFaults: false }

/** A transaction that cannot write, a read's, answers its doomed statements' rows instead. */
export const expressible = (c: FlightCase): FlightCase => {
	const call = c.call
	if (frameWrites(call.frame)) {
		return c
	}
	const reading = (planned: Planned): Planned =>
		planned.kind === "doomed" ? { kind: "rows", label: planned.label } : planned
	return { ...c, call: { ...call, statements: Arr.map(call.statements, reading) } }
}

/** The labels of the statements whose SQL writes: each alone, and each in a transaction that can write. */
export const writing = (c: FlightCase): ReadonlySet<string> => {
	const framed = frameWrites(c.call.frame) ? c.call.statements : []
	return new Set(
		Arr.map(
			c.call.kind === "framed" ? framed : [...c.call.alone, ...framed],
			(planned) => planned.label
		)
	)
}

/** The SQL of each planned statement over the fixture's tables. */
export const sqlOver =
	(schema: string, c: FlightCase) =>
	(planned: Planned): EmittedText => {
		const table = `${schema}."t"`
		const writes = writing(c).has(planned.label)
		const label = planned.label
		switch (planned.kind) {
			case "rows":
				return testSql(
					writes
						? `INSERT INTO ${table} ("label", "ref") VALUES ('${label}', 1) RETURNING "label"`
						: `SELECT '${label}'::text AS "label"`
				)
			case "doomed":
				return testSql(
					`INSERT INTO ${table} ("label", "ref") VALUES ('${label}', -1) RETURNING "label"`
				)
			case "refused":
				return testSql(`SELECT ${schema}."refuse"('${planned.sqlstate}') AS "${label}"`)
			case "hold":
				return testSql(`SELECT ${schema}."hold"('${label}') AS "label"`)
			case "nullCell":
			case "late":
			case "stuck":
			case "fatal":
			case "lose":
				throw new Error(`the server cannot be made to answer a ${planned.kind} statement on demand`)
		}
	}

/** What a case reached on both sides: where it was interrupted, how it ended, and what the interruption did. */
export type ScriptedFeature =
	| "cancel sent"
	| "committed after an interruption"
	| `interrupted ${Exclude<InterruptionPoint, "none">}`
	| `ending ${Failure["tag"]}`
	| `call ${FlightCase["call"]["kind"]} ${FrameName}`

export const situations: Arr.NonEmptyReadonlyArray<ScriptedFeature> = [
	"call framed write",
	"call alongside rollback",
	"interrupted in flight",
	"interrupted awaiting COMMIT",
	"interrupted draining",
	"cancel sent",
	"ending BatchRefused",
	"ending CommitRefused",
	"committed after an interruption"
]

/**
 * Planted: a write whose COMMIT is refused, one interrupted while its COMMIT, written alone, runs and commits, and a
 * read interrupted while it awaits its COMMIT. Each is a framed call, its prologue, BEGIN and end answered.
 */
const framedFlight = (frame: FrameName, statements: ReadonlyArray<Planned>): FlightCase => ({
	call: { kind: "framed", frame, prologue: { kind: "answered" }, statements },
	begin: "answered",
	end: "answered"
})

/** The run's observation with what committed as a set: the server's table has no order. */
export const asSet = (observation: Observation): Observation => ({
	...observation,
	committed: Arr.sort(observation.committed, Order.String)
})

/**
 * The cases the search kept by value, which reached their situations on every run: each is the aim of the situations
 * it reaches (aimed), so a case whose turn aims at one draws it. None ever caught a bug (git log -S on the module).
 */
const flightCases: ReadonlyArray<{
	readonly why: string
	readonly value: FlightCase
	readonly reaches: ReadonlyArray<ScriptedFeature>
}> = [
	{
		why: "a write whose statement dooms its COMMIT",
		value: framedFlight("write", [
			{ kind: "rows", label: "s0" },
			{ kind: "doomed", label: "s1" }
		]),
		reaches: ["ending CommitRefused"]
	},
	{
		why: "a write interrupted while its COMMIT, written alone once its statements answered, runs and commits",
		value: framedFlight("write", [{ kind: "rows", label: "s0" }]),
		reaches: ["interrupted in flight", "committed after an interruption"]
	},
	{
		why: "a read interrupted while it awaits its COMMIT, which rides its statement's flight",
		value: framedFlight("read", [{ kind: "rows", label: "s0" }]),
		reaches: ["interrupted awaiting COMMIT"]
	},
	{
		why: "an alongside call whose end waits in its second flight for a first flight the gate holds: interrupted in its first, the client has sent fewer queries than the call's layout",
		value: {
			call: {
				kind: "alongside",
				frame: "rollback",
				alone: [{ kind: "rows", label: "a0" }],
				statements: [{ kind: "rows", label: "s0" }]
			},
			begin: "answered",
			end: "answered"
		},
		reaches: ["call alongside rollback", "interrupted in flight"]
	}
]

/** The property's aims (flight): each kept case's value at every situation it reaches. */
export const flightAims: ReadonlyArray<readonly [Reached<ScriptedFeature>, Gen<FlightCase>]> =
	Arr.flatMap(flightCases, (c) =>
		Arr.map(c.reaches, (situation) => [situation, constant(c.value)] as const)
	)

/**
 * The statements alone of `c` whose commit no oracle can state once a CancelRequest was sent: each one the scripted run
 * answered after its interruption. A request that reaches the backend after the statement it aimed at ended cancels
 * whatever the backend runs next, a later statement alone among them, which commits at its own Sync or not as the
 * request's arrival falls; a transaction's statements commit nothing after a cancelled flight either way.
 */
export const unsettledAlone = (
	c: FlightCase,
	delivered: ReadonlyArray<Delivered | undefined>,
	interruption: Interruption,
	cancelled: boolean
): ReadonlySet<string> => {
	const at = interruption.at
	if (!cancelled || at === undefined) {
		return new Set()
	}
	return new Set(
		Arr.flatMap(layoutOf(c.call), (slot, index) =>
			slot.role === "alone" && (delivered[index]?.ordinal ?? Number.POSITIVE_INFINITY) > at
				? [slot.planned.label]
				: []
		)
	)
}
