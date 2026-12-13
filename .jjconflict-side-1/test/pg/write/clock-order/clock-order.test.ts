/**
 * A clock's guard reads its scope's key off a row by name, whatever order the row's relation keys the unit's heading in
 * (physical/ddl/clocked.ts stampedFields through ir/instant.ts scopeKeyAt, the one reader the stamp's head fill uses),
 * on PostgreSQL 19: under the unit U over (a, b), Ab keys (a, b, at) and Ba keys (b, a, at), and a served insert of
 * either at one unit key is admitted at the instant the scope's stamp gives, every row of a call at one key at one
 * instant, a later call's above it.
 *
 * The box, exhausted: rows of Ab alone, Ba alone, or both, at U's key (a 'k1', b 2), filed by two calls in turn.
 *
 * Properties, per case: both calls are accepted; each call's rows at the key hold one instant; the second call's instant
 * is above the first's.
 *
 * Oracle: the specification, docs/reads-and-writes.md "Instants". Red at grizzle 569cc748 for every case with a row of
 * Ba (from qti-pie's T-TIMEBACK): the guard paired the scope's key with the row's child by position, so Ba's guard read
 * U's head at a = Ba.b and refused every insert (42883: text = bigint). Kill: the scope's key read off the child by position (stampedFields).
 *
 * Features: a relation keying its unit's heading in the heading's order, one keying it in another, both in one call.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { Db } from "#adapter/public/db.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ordersAt, ordersTemplate } from "#test/pg/write/clock-order/clock-order.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Reached = "the heading's order" | "another order" | "both in one call"

/** A case: which relations each call writes a row of. */
type Written = "Ab" | "Ba" | "both"

const writtens = ["Ab", "Ba", "both"] as const satisfies ReadonlyArray<Written>

/** Each served call at U's key is admitted at one instant per call, a later call's above, whatever order its relation
 * keys U's heading in. */
export const aClocksGuardReadsItsScopesKeyByNameInEveryKeyOrder = property.exhaust(
	finite((s) => s.draw(element(writtens))),
	{
		needs: { orders: Substrate.fresh(ordersTemplate) },
		situations: [
			"the heading's order",
			"another order",
			"both in one call"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check:
			({ orders }, c: Case<Reached>) =>
			(written: Written) =>
				orders.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								c.note(
									written === "Ab"
										? "the heading's order"
										: written === "Ba"
											? "another order"
											: "both in one call"
								)
								const m = taken.value
								const s0 = ordersAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "orders owner" })
								const served = yield* servedFixture(m, s0.login)
								const row = [{ a: "k1", b: 2n }]
								const file = Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.filer, {})
									return yield* db.workload.file
										.once({
											params: {},
											facts: {
												insert: {
													Ab: written === "Ba" ? [] : row,
													Ba: written === "Ab" ? [] : row
												}
											}
										})
										.pipe(writeAnswerOf)
								}).pipe(withLayer(served.layer))
								yield* file
								yield* file
								const instantsOf = (name: "Ab" | "Ba") => {
									const t = m.installation.names.relation(name)
									return owner
										.values(
											`SELECT at::text FROM ${quoteIdent(t.schema)}.${quoteIdent(t.name)} WHERE a = 'k1' AND b = 2 ORDER BY at`,
											[]
										)
										.pipe(Effect.map((rows) => Arr.map(rows, (r) => BigInt(String(r[0])))))
								}
								const ab = yield* instantsOf("Ab")
								const ba = yield* instantsOf("Ba")
								const calls = written === "Ab" ? ab : ba
								assert.equal(calls.length, 2, "both calls added their row")
								const [first, second] = calls
								assert.ok(
									first !== undefined && second !== undefined && second > first,
									`the later call's instant is above the earlier's: ${first}, ${second}`
								)
								if (written === "both") {
									assert.deepEqual(ab, ba, "each call's rows at the key hold one instant")
								}
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: { kind: "specification", name: `docs/reads-and-writes.md "Instants"` },
		box: "rows of Ab, Ba or both at U's key ('k1', 2), filed by two calls in turn",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/clocked.ts",
				original: "\t...scopeKeyAt(clock, clock.child),\n",
				replacement:
					'\t...mapNonEmpty(clock.head.key, (_, i) => defined(clock.child[i], "a clock\'s child field")),\n',
				why: "The guard pairs the scope's key with the row's child by position: Ba's guard reads U's head at a = Ba.b and refuses every insert of Ba."
			}
		]
	}
)
