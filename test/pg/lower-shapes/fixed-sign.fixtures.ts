/** What fixed-sign.test.ts reads: its schema, its read, a case's stored rows and its run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { Logic, Num } from "#compiler/public/compute.ts"
import { float8, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { caseTransaction, fullWorldRole, servedRead, servedRun } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Generated, Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** Readings, each its value, and probes, each the value it asks at: double precisions, whose -0 = 0. */
const Reading = relation("Reading", { k: int4, x: float8 }, ["k"])
const Probe = relation("Probe", { j: int4, y: float8 }, ["j"])
const Signs = schema("FixedSign", [Reading, Probe], [])

/** The readings at a value, the import's parameter: each reading whose value equals it, -0 and 0 alike. */
const readingsAt = query(Signs).rule((r) => {
	const { k, x } = v(Reading, "reading")
	return r
		.match(Reading, { k, x })
		.where(Logic.eq(x, param("value", float8)))
		.find({ k, x })
})

/**
 * Each probe with each reading at its value whose sign bit is set (Num.floatBits): the import bound at the probe's
 * value, a derived table whose output x its query fixes at the probe's y by `=`, a reading's -0 at a probe's 0 among
 * them. Its condition reads the reading's x, whose sign the probe's y need not share.
 */
const signedRead = query(Signs).rule((r) => {
	const { j, y } = v(Probe, "probe")
	const { k, x } = v(readingsAt, "reading")
	return r
		.match(Probe, { j, y })
		.match(readingsAt.bind({ value: y }), { k, x })
		.where(Logic.lt(Num.floatBits(x), 0n))
		.find({ j, k, x })
})

/**
 * The signs installed through their first migration as `grizzle generate` drafts and serves them, with their full
 * world's login, whose workload reads the signed readings.
 */
export const fixedSignTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "fixed sign",
	fixture: Signs,
	programs: { signed: signedRead },
	contexts: [],
	label: "fixed_sign",
	ambient: ordinarySession
})

/** A double precision a case stores, as PostgreSQL prints it: -0, 0 or 1. */
type Stored = "-0" | "0" | "1"

const storedValues: Arr.NonEmptyReadonlyArray<Stored> = ["-0", "0", "1"]

/** A case: probe 1 at `probe`, and readings 1 and 2 at `readings`. */
interface SignCase {
	readonly probe: Stored
	readonly readings: readonly [Stored, Stored]
}

export const signGen: Gen<SignCase> = (s) => ({
	probe: s.draw(element(storedValues)),
	readings: [s.draw(element(storedValues)), s.draw(element(storedValues))]
})

export type SignFeature =
	| "a reading's -0 at a probe's 0"
	| "a reading's 0 at a probe's -0"
	| "a reading of its probe's own sign"
	| "no reading at its probe's value"

/** Whether two stored values are equal as double precisions: -0 = 0. */
const equal = (a: Stored, b: Stored): boolean => (a === "1") === (b === "1")

/** The rows the stored rows hold: probe 1 with each reading at its value of -0, the one value whose sign bit is set. */
const signedRowsOf = (c: SignCase): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.flatMap(c.readings, (x, at) =>
		equal(x, c.probe) && x === "-0" ? [["1", String(at + 1), x]] : []
	)

/** What a case reaches (SignFeature), each reading beside the probe. */
const reachedOf = (c: SignCase): ReadonlyArray<SignFeature> =>
	Arr.map(c.readings, (x): SignFeature =>
		!equal(x, c.probe)
			? "no reading at its probe's value"
			: x === c.probe
				? "a reading of its probe's own sign"
				: x === "-0"
					? "a reading's -0 at a probe's 0"
					: "a reading's 0 at a probe's -0"
	)

/** The stored rows: probe 1 and readings 1 and 2 at the case's values. */
const stored = (installed: Installed, c: SignCase): ReadonlyArray<string> => {
	const names = namesOf(installed)
	return [
		`INSERT INTO ${names.table(Probe)} VALUES (1, '${c.probe}'::double precision)`,
		...Arr.map(
			c.readings,
			(x, at) =>
				`INSERT INTO ${names.table(Reading)} VALUES (${String(at + 1)}, '${x}'::double precision)`
		)
	]
}

/**
 * One case in its one transaction, which the case's end rolls back: the stored rows, then the signed read as a served
 * Db of the full world runs it (test/support/advice.ts servedRead), under its carried advice once the plan laws hold
 * over it (servedRun), holding exactly the probe beside each reading at its value whose own sign bit is set.
 */
export const runSigned = (clone: RolledBack<Generated>, c: SignCase, k: Case<SignFeature>) =>
	Effect.gen(function* () {
		const { connection } = clone
		const installed = clone.value.installed
		for (const sql of stored(installed, c)) {
			yield* connection.query(sql, [])
		}
		const session = caseTransaction(connection)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Signs, []),
			signedRead,
			"the signed readings"
		)
		yield* servedRun(session, read, {})
		const statement = read.statement
		const rows = yield* connection.queryValues(statement.sql, read.params({}))
		const expected = signedRowsOf(c)
		assert.deepEqual(
			rows,
			expected,
			`${Formatter.format(c)}: the read holds ${Formatter.format(rows)}, the readings at the probe's value whose sign bit is set ${Formatter.format(expected)}\n${statement.sql}`
		)
		for (const reached of reachedOf(c)) {
			k.note(reached)
		}
	})
