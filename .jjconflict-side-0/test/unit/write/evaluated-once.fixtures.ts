/** What evaluated-once.test.ts reads: its schema, its box and the statements of a case's write. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, type Rule, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { storedReads } from "#test/support/sent.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/**
 * A sitting's visits, the visits suspended, each sitting's latest window and the windows a sign puts, as qti-pie's
 * presence sign reads its test visits, suspensions and latest presence window, and three relations the members write.
 */
const Visit = relation("Visit", { sitting: int4, k: int8, at: int8 }, ["sitting", "k"])
const Suspended = relation("Suspended", { sitting: int4, k: int8 }, ["sitting", "k"])
const Latest = relation("Latest", { sitting: int4, reach: int8 }, ["sitting"])
const First = relation("First", { sitting: int4, part: int4 }, ["sitting"])
const Stopped = relation("Stopped", { sitting: int4, part: int4, at: int8 }, ["sitting", "part"])
const Window = relation("Window", { sitting: int4, k: int8, at: int8 }, ["sitting"])
const Reached = relation("Reached", { sitting: int4, k: int8 }, ["sitting"])
const Signed = relation("Signed", { sitting: int4, at: int8 }, ["sitting"])

const Presence = schema(
	"EvaluatedOnce",
	[Visit, Suspended, Latest, First, Stopped, Window, Reached, Signed],
	[]
)

/** The sittings a write names, a relation parameter each query binds to its own. */
const sittings = { sitting: int4 } as const

/** A query's binding of `sittings` to the sittings of the rule `r` reads it in: each import of it a copy of its own. */
const bySitting = (r: Rule<typeof Presence>) => ({ sittings: r.relation("sittings", sittings) })

/** Each sitting's open visit: its visits with no suspension, as qti-pie's openVisit. */
const openVisit = query(Presence).rule((r) => {
	const { sitting } = v(r.relation("sittings", sittings), "s")
	const { k } = v(Visit, "visit")
	return r
		.match(r.relation("sittings", sittings), { sitting })
		.match(Visit, { sitting, k })
		.where(r.not(Suspended, { sitting, k }))
		.find({ sitting, k })
})

/** The part each open visit is in, its first or one a stop entered, as qti-pie's openPart: a union of two rules. */
const openPart = query(Presence)
	.rule((r) => {
		const open = openVisit.bind(bySitting(r))
		const { sitting } = v(open, "firstOpen")
		const { part } = v(First, "first")
		return r.match(open, { sitting }).match(First, { sitting, part }).find({ sitting, part })
	})
	.rule((r) => {
		const open = openVisit.bind(bySitting(r))
		const { sitting } = v(open, "laterOpen")
		const { part } = v(Stopped, "stopped")
		return r.match(open, { sitting }).match(Stopped, { sitting, part }).find({ sitting, part })
	})

/** Each open visit with its part and its start, as qti-pie's signReadings reads the open part, visit and TestVisit. */
const readings = query(Presence).rule((r) => {
	const open = openVisit.bind(bySitting(r))
	const inPart = openPart.bind(bySitting(r))
	const { sitting, k } = v(open, "open")
	const { part } = v(inPart, "part")
	const { at } = v(Visit, "began")
	return r
		.match(open, { sitting, k })
		.match(inPart, { sitting, part })
		.match(Visit, { sitting, k, at })
		.find({ sitting, k, at })
})

/** The readings the sitting's latest window already reaches, as qti-pie's staleReadings: the readings again, at a key. */
const stale = query(Presence).rule((r) => {
	const read = readings.bind(bySitting(r))
	const { sitting, at } = v(read, "read")
	const { reach } = v(Latest, "latest")
	return r
		.match(read, { sitting, at })
		.match(Latest, { sitting, reach })
		.where(Logic.gt(reach, at))
		.find({ sitting })
})

/** The readings no latest window reaches, as qti-pie's presenceReadings: the readings, less the stale. */
const fresh = query(Presence).rule((r) => {
	const read = readings.bind(bySitting(r))
	const late = stale.bind(bySitting(r))
	const { sitting, k, at } = v(read, "fresh")
	return r.match(read, { sitting, k, at }).where(r.not(late, { sitting })).find({ sitting, k, at })
})

/** How the members read the fresh readings: all three of them, or one alone. */
type Readers = "three members" | "one member"

export interface Box {
	readonly readers: Readers
}

export const boxGen: Gen<Box> = element<Box>([
	{ readers: "three members" },
	{ readers: "one member" }
])

/** The fresh readings of the call's sittings, as a member reads them. */
const freshOf = (r: Rule<typeof Presence>) => fresh.bind(bySitting(r))

/** A member writing each fresh reading's window. */
const windows = query(Presence).rule((r) => {
	const f = freshOf(r)
	const { sitting, k, at } = v(f, "w")
	return r.match(f, { sitting, k, at }).find({ sitting, k, at })
})

/** A member writing each fresh reading's visit. */
const reached = query(Presence).rule((r) => {
	const f = freshOf(r)
	const { sitting, k } = v(f, "r")
	return r.match(f, { sitting, k }).find({ sitting, k })
})

/** A member writing each fresh reading's start. */
const signed = query(Presence).rule((r) => {
	const f = freshOf(r)
	const { sitting, at } = v(f, "s")
	return r.match(f, { sitting, at }).find({ sitting, at })
})

/** What the call reads back: each of its sittings' latest window, as qti-pie's standing reads the call's sittings. */
const standing = query(Presence).rule((r) => {
	const { sitting } = v(r.relation("sittings", sittings), "standing")
	const { reach } = v(Latest, "standingLatest")
	return r
		.match(r.relation("sittings", sittings), { sitting })
		.match(Latest, { sitting, reach })
		.find({ sitting, reach })
})

const reality = writeOver(succeeded(testArtifacts(Presence, testCompile)))

/** A statement the case's write sends: as bound, and its text. */
interface Sent {
	readonly bound: SqlStatement
	readonly text: string
}

/** Each statement the case's write sends. */
export const statementsOf = (box: Box): ReadonlyArray<Sent> => {
	const one = ChangeSet.empty(Presence).insert(Window, windows)
	const write =
		box.readers === "one member" ? one : one.insert(Reached, reached).insert(Signed, signed)
	return Arr.map(
		succeeded(
			compileWrite(checking(Presence), descOf(write.read("standing", () => standing)), reality),
			"the case's write compiles"
		).artifact.statements,
		(s) => ({ bound: s.bound, text: s.spec.sql })
	)
}

/** How many times the statements read `table` of the schema. */
export const reads = (
	statements: ReadonlyArray<Sent>,
	table: "visit" | "suspended" | "latest" | "first" | "stopped"
): number => Arr.reduce(statements, 0, (n, s) => n + storedReads(s.bound, table))
