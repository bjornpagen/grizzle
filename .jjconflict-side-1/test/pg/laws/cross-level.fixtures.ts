/** What cross-level.test.ts reads: its levels, its space and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, on, relation, schema } from "#compiler/public/schema.ts"
import type { Law } from "#compiler/types/changeset/changeset.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { levelNameAt } from "#test/support/compile.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * metis's ledger, its delivery level (qti-pie's), closed: each item shown to a sitting at a step, and each sitting's
 * gate and stop at a step.
 */
const Shown = relation("Shown", { sitting: int4, at: int4, item: int4 }, ["sitting", "at"])
const Gate = relation("Gate", { sitting: int4, at: int4 }, ["sitting", "at"])
const Stop = relation("Stop", { sitting: int4, at: int4 }, ["sitting", "at"])

/** The ledger's level, which states nothing over its relations but their keys. */
const ledgerOf = (name: string) => schema(name, [Shown, Gate, Stop], [])

/**
 * Serving's level over the ledger, metis's D47: every step shown is gated, and every gate is a stop's and every stop a
 * gate's, containments between two ledger relations, each a law of the level above that refuses a write of the
 * ledger's own.
 */
const servingOf = (name: string) =>
	schema.extend(
		[ledgerOf(name)],
		`${name}_1`,
		[],
		[
			contained(on(Shown, "sitting", "at"), on(Gate, "sitting", "at")),
			contained(on(Gate, "sitting", "at"), on(Stop, "sitting", "at")),
			contained(on(Stop, "sitting", "at"), on(Gate, "sitting", "at"))
		]
	)

/** Which login writes: one over the ledger alone, compiled without Serving, or one over Serving. */
const logins = ["ledger", "serving"] as const

/**
 * What one call writes: a lawful step (an item shown, its gate and its stop, the step shown written first or last, or
 * in a part of its own before the part writing its gate and its stop); a step shown with no gate; a gate with no stop;
 * a stop with no gate.
 */
const calls = [
	"lawful, shown first",
	"lawful, shown last",
	"lawful, in two parts, shown first",
	"shown ungated",
	"gate alone",
	"stop alone"
] as const

export type CrossLevelFeature =
	| "a lawful write accepted"
	| "a lawful write in the order its containment would refuse at a statement"
	| "a lawful write in two parts, its containment's source first"
	| "refused by a containment above"
	| "a login below the laws"
	| "a login at the laws' level"

/** A case: which login, and what its one call writes. */
interface CrossLevel {
	readonly login: (typeof logins)[number]
	readonly call: (typeof calls)[number]
}

export const crossLevelGen: Gen<CrossLevel> = (source) => ({
	login: source.draw(element(logins)),
	call: source.draw(element(calls))
})

/** The facts a call writes, by relation. */
const factsOf = (call: CrossLevel["call"]) => {
	const gate = [{ sitting: 1, at: 1 }]
	const stop = [{ sitting: 1, at: 1 }]
	const shown = [{ sitting: 1, at: 1, item: 10 }]
	switch (call) {
		case "lawful, shown first":
		case "lawful, shown last":
		case "lawful, in two parts, shown first":
			return { Shown: shown, Gate: gate, Stop: stop }
		case "shown ungated":
			return { Shown: shown, Gate: [], Stop: [] }
		case "gate alone":
			return { Shown: [], Gate: gate, Stop: [] }
		case "stop alone":
			return { Shown: [], Gate: [], Stop: stop }
	}
}

/** The law a refused call is refused by, as its text: the containment out of Shown, Gate or Stop. */
const expectedLaw = (call: CrossLevel["call"]): string | undefined => {
	switch (call) {
		case "lawful, shown first":
		case "lawful, shown last":
		case "lawful, in two parts, shown first":
			return undefined
		case "shown ungated":
			return "contained Shown"
		case "gate alone":
			return "contained Gate"
		case "stop alone":
			return "contained Stop"
	}
}

/** A refused law's text: its kind and the relation it is over, and whether a level above states it. */
const lawText = (law: Law): { readonly above: boolean; readonly text: string } => {
	const own = law.kind === "above" ? law.law : law
	const text = own.kind === "contained" ? `contained ${own.from.relation}` : Formatter.format(own)
	return { above: law.kind === "above", text }
}

/**
 * One case on a fresh clone: the ledger and Serving above it installed through their first migration with one login,
 * over the ledger alone or over Serving, whose one role writes the ledger's three relations by one ChangeSet over the
 * ledger, and one call of it. A login over the ledger is compiled over the ledger alone and meets Serving's laws by the
 * foreign keys they are on the ledger's tables, each deferred, since no compile of the ledger orders its writes by a law
 * above it: a lawful call accepted whichever relation its ChangeSet writes first, in one part or two, and an unlawful one refused by the law, named as Serving states it (`above`); a login
 * over Serving compiles the same ChangeSet over Serving and is refused by the same law as its own.
 */
export const runCrossLevel = (cross: CrossLevel, c: Case<CrossLevelFeature>) =>
	Effect.gen(function* () {
		const world = (name: string) =>
			cross.login === "ledger"
				? fullWorld(ledgerOf(name), {}, [])
				: fullWorld(servingOf(name), {}, [])
		const { installed: done } = yield* installGenerated(
			(name) => ({ schema: servingOf(name), logins: [world(name).server] }),
			{ ambient: ordinarySession, label: "cross_level" }
		)
		c.note(cross.login === "ledger" ? "a login below the laws" : "a login at the laws' level")
		const ledger = ledgerOf(done.schema)
		const above = levelNameAt(done.schema, 1)
		const write =
			cross.call === "lawful, shown last"
				? ChangeSet.empty(ledger).insert(Gate, []).insert(Stop, []).insert(Shown, [])
				: cross.call === "lawful, in two parts, shown first"
					? ChangeSet.sequence(
							ChangeSet.empty(ledger).insert(Shown, []),
							ChangeSet.empty(ledger).insert(Gate, []).insert(Stop, [])
						)
					: ChangeSet.empty(ledger).insert(Shown, []).insert(Gate, []).insert(Stop, [])
		yield* withServedDb(done, world(done.schema).server.roles.app, {}, ({ serve }) =>
			Effect.gen(function* () {
				const served = yield* serve({ write })
				const call = writeOnce(member(served, "write"))
				const where = `${cross.call} by the ${cross.login} login`
				const outcome = yield* writeAnswerOf(
					call({ params: {}, facts: { insert: factsOf(cross.call) } })
				)
				const expected = expectedLaw(cross.call)
				if (expected === undefined) {
					assert.equal(
						outcome._tag,
						"accepted",
						`${where} is accepted: ${Formatter.format(outcome)}`
					)
					c.note("a lawful write accepted")
					if (cross.call === "lawful, shown first") {
						c.note("a lawful write in the order its containment would refuse at a statement")
					}
					if (cross.call === "lawful, in two parts, shown first") {
						c.note("a lawful write in two parts, its containment's source first")
					}
					return
				}
				assert.ok("refused" in outcome, `${where} is refused: ${Formatter.format(outcome)}`)
				assert.deepEqual(
					Arr.map(refusedLaws(outcome.refused), lawText),
					[{ above: cross.login === "ledger", text: expected }],
					`${where} is refused by ${expected}, as ${cross.login === "ledger" ? `${above}, the level above,` : "its own level"} states it`
				)
				c.note("refused by a containment above")
			})
		)
	})
