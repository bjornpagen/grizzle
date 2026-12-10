/** What above-check.test.ts reads: its levels, its space and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { check, closed, contained, on, relation, schema } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** The rooms a seat may be in: one and two. */
const Rooms = closed.ordered("Rooms", ["one", "two"] as const)

/** The base level's one relation, with its own row check: a seat's count is never negative. */
const Seat = relation("Seat", { id: int4, count: int4, room: closedId(Rooms) }, ["id"])

/** The base level: Rooms, Seat and Seat's own CHECK. */
const baseOf = (name: string) =>
	schema(name, [Rooms, Seat], [check("CountNatural", Seat, (x) => Logic.ge(x.count, 0))])

/** The rooms the level above admits: room one alone. */
const Room = closed.relation("Room", { room: closedId(Rooms) }, ["room"], [{ room: "one" }])

/**
 * The level above, which states one law of Seat its installation checks by a CHECK on Seat's table: a row check
 * (`check`, a seat's count at most 10), or a containment into its closed rooms (`closed`, a seat's room one of them).
 */
const aboveOf = (name: string, law: AboveLaw) =>
	schema.extend([baseOf(name)], `${name}_1`, law === "closed" ? [Room] : [], [
		law === "closed"
			? contained(on(Seat, "room"), on(Room, "room"))
			: check("CountSmall", Seat, (x) => Logic.le(x.count, 10))
	])

/** The kind of law of the level above: a row check, or a containment into a closed relation. */
const aboveLaws = ["check", "closed"] as const

type AboveLaw = (typeof aboveLaws)[number]

/**
 * The seats a call inserts: one that breaks the law above, that one beside one that holds every law, or the holding one
 * alone.
 */
const counts = ["one", "two", "held"] as const

export type AboveCheckFeature =
	| "refused by a row check above"
	| "refused by a containment above into a closed relation"
	| "one row written, witnessed"
	| "a row beside it, unwitnessed"
	| "a holding row accepted"

/** A case: the law above, and the seats the call inserts. */
interface AboveCase {
	readonly law: AboveLaw
	readonly rows: (typeof counts)[number]
}

export const aboveCaseGen: Gen<AboveCase> = (source) => ({
	law: source.draw(element(aboveLaws)),
	rows: source.draw(element(counts))
})

/**
 * One case on a fresh clone: the base and the level above installed through their first migration, one login over the
 * base alone, whose one role inserts Seat's facts, and one call inserting seat 1, which holds the base's own CHECK and
 * breaks the law above (a count of 20, or room two), alone or beside seat 2, which holds both, or seat 2 alone.
 * PostgreSQL refuses seat 1 by the CHECK the level above installs on Seat's table, which the host holds no predicate
 * of. The specification: the refusal names the law above, the host finds every stated row holding the base's own CHECK
 * (`own: none`), and its witness is seat 1 where the statement writes it alone, the one row PostgreSQL could have
 * refused, and unreported beside seat 2; seat 2 alone is written.
 */
export const runAboveCheck = (above: AboveCase, c: Case<AboveCheckFeature>) =>
	Effect.gen(function* () {
		const world = (name: string) => fullWorld(baseOf(name), {}, [])
		const { installed: done } = yield* installGenerated(
			(name) => ({ schema: aboveOf(name, above.law), logins: [world(name).server] }),
			{ ambient: ordinarySession, label: "above_check" }
		)
		const write = ChangeSet.empty(baseOf(done.schema)).insert(Seat, [])
		const breaking =
			above.law === "closed" ? { id: 1, count: 3, room: "two" } : { id: 1, count: 20, room: "one" }
		const holding = { id: 2, count: 3, room: "one" }
		const facts =
			above.rows === "one" ? [breaking] : above.rows === "two" ? [breaking, holding] : [holding]
		yield* withServedDb(done, world(done.schema).server.roles.app, {}, ({ serve }) =>
			Effect.gen(function* () {
				const served = yield* serve({ write })
				const outcome = yield* writeAnswerOf(
					writeOnce(member(served, "write"))({ params: {}, facts: { insert: { Seat: facts } } })
				)
				if (above.rows === "held") {
					assert.equal(outcome._tag, "accepted", `accepted: ${Formatter.format(outcome)}`)
					c.note("a holding row accepted")
					return
				}
				assert.equal(outcome._tag, "refused", `refused: ${Formatter.format(outcome)}`)
				if (outcome._tag !== "refused") {
					return
				}
				assert.equal(outcome.refused.kind, "above", "refused by the level above")
				if (outcome.refused.kind !== "above") {
					return
				}
				assert.equal(outcome.refused.own, "none", "every stated row holds the base's own CHECK")
				assert.deepEqual(
					outcome.witness,
					above.rows === "one"
						? { kind: "key", relation: "Seat", values: { id: 1 } }
						: { kind: "unreported" },
					"the witness: the one row written, or none of two"
				)
				c.note(
					above.law === "closed"
						? "refused by a containment above into a closed relation"
						: "refused by a row check above"
				)
				c.note(above.rows === "one" ? "one row written, witnessed" : "a row beside it, unwitnessed")
			})
		)
	})
