/** What stage-session.test.ts reads: its space and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { installFullWorld } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { defaultPool, poolFor } from "#test/support/pg/adapter/support.ts"
import { refusedLaws } from "#test/support/refused.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A saved response of a sitting to one of its items: mutable in its sitting's unit, so a submit puts it in place. */
const Saved = relation("Saved", { sitting: int4, item: int4, value: int4 }, ["sitting", "item"])

/** The bound the rule over the saved responses holds every value under. */
const bound = 1_000_000

/**
 * Saved in the unit of its sitting, under a level whose rule over a query of it judges every submit at its COMMIT: a
 * put displaces the facts at its keys, so a stage that kept an earlier call's rows would put them again beside the
 * call's own, at the same keys.
 */
const build = (name: string) => {
	const Base = schema(name, [Saved], [unit("Seat", { sitting: int4 }, "keyed"), mutable(Saved)])
	const Seen = derived(
		"Seen",
		query(Base).rule((r) => {
			const { sitting, item, value } = v(Saved, "x")
			return r.match(Saved, { sitting, item, value }).find({ sitting, item, value })
		})
	)
	return schema.extend(
		[Base],
		`${name}_1`,
		[Seen],
		[check("Bounded", Seen, (s) => Logic.lt(s.value, bound))]
	)
}

/** A submit's facts: lawful, every response under the bound; or unlawful, one past it, which Bounded refuses. */
const submitKinds = ["lawful", "unlawful"] as const

type SubmitKind = (typeof submitKinds)[number]

/** A case: what the session's first put holds, which its delete then takes back, and what its second put holds. */
interface Calls {
	readonly first: SubmitKind
	readonly second: SubmitKind
}

export const callsGen: Gen<Calls> = (source) => {
	const first = source.draw(element(submitKinds))
	const second = source.draw(element(submitKinds))
	return { first, second }
}

export const stageSessionSituations = [
	"a later put after an accepted one",
	"a later put after a refused one",
	"a refused later put"
] as const

/** The responses each put writes. */
const responses = 3

/**
 * The facts the `nth` put of sitting `sitting` holds, of `kind`: the first its first three items, the second its next
 * three, each value under the bound, or the last past it.
 */
const factsOf = (sitting: number, nth: 1 | 2, kind: SubmitKind) => ({
	Saved: Arr.makeBy(responses, (i) => ({
		sitting,
		item: (nth - 1) * responses + i + 1,
		value: kind === "unlawful" && i === responses - 1 ? bound + i : i
	}))
})

/**
 * One case on a fresh clone: the levels installed, a served Db of the full world's login; on a pool of one session,
 * sitting 1's first put, the delete of its facts and its second put of other items; and sitting 2's first put and delete
 * on another session and its second put on a brand-new one. Sitting 1's second put answers as sitting 2's does,
 * accepted or refused by the same laws, and leaves the same rows (the sitting aside), the first put's items deleted: a
 * session's stages hold the rows of the call that copied them and of no call before it.
 */
export const runCalls = (calls: Calls, c: Case<(typeof stageSessionSituations)[number]>) =>
	Effect.gen(function* () {
		c.note(
			calls.first === "lawful"
				? "a later put after an accepted one"
				: "a later put after a refused one"
		)
		if (calls.second === "unlawful") {
			c.note("a refused later put")
		}
		const declared = build("stage_session")
		const done = yield* installFullWorld(declared, {}, [], {
			ambient: ordinarySession,
			label: "stage_session"
		})
		const built = build(done.schema)
		const world = fullWorld(built, {}, [])
		const substrate = yield* Substrate
		const names = namesOf(done)
		/** The responses stored of sitting `id`, each item's value, in item order. */
		const storedOf = (id: number) =>
			Effect.map(
				substrate.admin.queryValues(
					`SELECT r.${names.column(Saved, "item")}::text, r.${names.column(Saved, "value")}::text FROM ${names.table(Saved)} AS r WHERE r.${names.column(Saved, "sitting")} = $1::int4 ORDER BY r.${names.column(Saved, "item")}`,
					[String(id)]
				),
				(rows) => Arr.map(rows, (row) => `${String(row[0])}=${String(row[1])}`)
			)
		return yield* withServedDb(done, world.server.roles.app, {}, ({ ctx, load }) =>
			Effect.gen(function* () {
				const members = yield* load({
					put: ChangeSet.empty(built).put(Saved, []),
					take: ChangeSet.empty(built).delete(Saved, [])
				})
				/** A pool of one session of the login's, brand-new. */
				const oneSession = poolFor(done.as(world.server), {
					...defaultPool,
					seal: ctx.pool.seal,
					pool: { kind: "kept", max: 1 }
				})
				/** The put and the delete of a Db on `pool`. */
				const callsOn = (pool: Effect.Success<typeof oneSession>) => ({
					put: writeOnce(memberCalls({ ...ctx, pool }, member(members, "put"))),
					take: writeOnce(memberCalls({ ...ctx, pool }, member(members, "take")))
				})
				const reusedPool = yield* oneSession
				const reused = callsOn(reusedPool)
				yield* writeAnswerOf(reused.put({ params: {}, facts: { put: factsOf(1, 1, calls.first) } }))
				yield* writeAnswerOf(
					reused.take({ params: {}, facts: { delete: factsOf(1, 1, calls.first) } })
				)
				const second = yield* writeAnswerOf(
					reused.put({ params: {}, facts: { put: factsOf(1, 2, calls.second) } })
				)
				const beforePool = yield* oneSession
				const before = callsOn(beforePool)
				yield* writeAnswerOf(before.put({ params: {}, facts: { put: factsOf(2, 1, calls.first) } }))
				yield* writeAnswerOf(
					before.take({ params: {}, facts: { delete: factsOf(2, 1, calls.first) } })
				)
				const freshPool = yield* oneSession
				const alone = yield* writeAnswerOf(
					callsOn(freshPool).put({ params: {}, facts: { put: factsOf(2, 2, calls.second) } })
				)
				/** An answer as the laws that refused it, or accepted. */
				const verdictOf = (answer: typeof second): string =>
					"refused" in answer ? Formatter.format(refusedLaws(answer.refused)) : answer._tag
				const where = `the second put (${calls.second}) after a ${calls.first} one and its delete`
				assert.equal(
					verdictOf(second),
					verdictOf(alone),
					`${where} answers as a fresh session's put of its facts does`
				)
				const reusedRows = yield* storedOf(1)
				const freshRows = yield* storedOf(2)
				assert.deepEqual(
					reusedRows,
					freshRows,
					`${where} leaves the rows a fresh session's put of its facts leaves`
				)
			})
		)
	})
