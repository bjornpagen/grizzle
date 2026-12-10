/** What above-check.test.ts reads: its levels, its space and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { check, relation, schema } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** The base level's one relation, with its own row check: a seat's count is never negative. */
const Seat = relation("Seat", { id: int4, count: int4 }, ["id"])

/** The base level: Seat and its own CHECK. */
const baseOf = (name: string) =>
	schema(name, [Seat], [check("CountNatural", Seat, (x) => x.ge(x.count, 0))])

/** The level above, which states one law of Seat its installation checks by a CHECK on Seat's table: a seat's count is
 * at most 10. */
const aboveOf = (name: string) =>
	schema.extend(
		[baseOf(name)],
		`${name}_1`,
		[],
		[check("CountSmall", Seat, (x) => x.le(x.count, 10))]
	)

/** How many seats a call inserts: one that breaks the law above, or that one beside one that holds every law. */
const counts = ["one", "two"] as const

export type AboveCheckFeature =
	| "refused by a row check above"
	| "one row written, witnessed"
	| "a row beside it, unwitnessed"

/** A case: how many seats the call inserts. */
interface AboveCase {
	readonly rows: (typeof counts)[number]
}

export const aboveCaseGen: Gen<AboveCase> = (source) => ({ rows: source.draw(element(counts)) })

/**
 * One case on a fresh clone: the base and the level above installed through their first migration, one login over the
 * base alone, whose one role inserts Seat's facts, and one call inserting seat 1, which holds the base's own CHECK and
 * breaks the law above (a count of 20), alone or beside seat 2, which holds both. PostgreSQL refuses it by the
 * CHECK the level above installs on Seat's table, which the host holds no predicate of. The specification: the refusal
 * names the law above, the host finds every stated row holding the base's own CHECK (`own: none`), and its witness is
 * seat 1 where the statement writes it alone, the one row PostgreSQL could have refused, and unreported beside seat 2.
 */
export const runAboveCheck = (above: AboveCase, c: Case<AboveCheckFeature>) =>
	Effect.gen(function* () {
		const world = (name: string) => fullWorld(baseOf(name), {}, [])
		const { installed: done } = yield* installGenerated(
			(name) => ({ schema: aboveOf(name), logins: [world(name).server] }),
			{ ambient: ordinarySession, label: "above_check" }
		)
		const write = ChangeSet.empty(baseOf(done.schema)).insert(Seat, [])
		const breaking = { id: 1, count: 20 }
		const facts = above.rows === "one" ? [breaking] : [breaking, { id: 2, count: 3 }]
		yield* withServedDb(done, world(done.schema).server.roles.app, {}, ({ serve }) =>
			Effect.gen(function* () {
				const served = yield* serve({ write })
				const outcome = yield* writeAnswerOf(
					writeOnce(member(served, "write"))({ params: {}, facts: { insert: { Seat: facts } } })
				)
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
				c.note("refused by a row check above")
				c.note(above.rows === "one" ? "one row written, witnessed" : "a row beside it, unwitnessed")
			})
		)
	})
