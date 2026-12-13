import { assert } from "@bjornpagen/testing/assert"
import { Effect, Formatter, type Scope } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { leaseOf } from "#test/support/deadline.ts"
import { defaultPool, poolFor, rowsOn } from "#test/support/pg/adapter/support.ts"
import type { Credentials } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import {
	flightRefusal,
	flightsOf,
	frameOf,
	joinedFlights,
	makeTap,
	type WireWindow
} from "#test/support/wire-tap.ts"

/**
 * The round trips of a write, judged on the wire: a call's BEGIN and every statement go in one pipelined flight, so the
 * session writes once and reads every answer after, and its end follows alone in a second, COMMIT once every answer
 * came and none refused, else ROLLBACK (adapter/wire/batch.ts runCommitting; docs/errors-and-concurrency.md
 * "Transactions and concurrency"): two round trips. A write a deferred foreign key refused, 23503 at its COMMIT or at
 * the SET CONSTRAINTS ... IMMEDIATE before it, where PostgreSQL runs the deferred checks of the keys its rows touch
 * (adapter/wire/batch.ts Immediate), takes one more: its diagnosis (packages/grizzle/src/adapter/apply/run.ts
 * unmatchedWitness), the write's statements again and the key's witness query in a transaction of the same frame that
 * ends ROLLBACK, sent whole in one flight (docs/errors-and-concurrency.md "Errors and outcomes", Witness). No other call
 * takes more.
 *
 * The context's pool is one session through a protocol tap (test/support/wire-tap.ts makeTap), warmed outside every
 * window, so a window holds one call's traffic alone. A call refused before any SQL, when its ChangeSet compiles or its
 * inputs are bound, sends nothing.
 */
interface OneFlight<C extends ServedDbContext> {
	readonly context: C
	/** `effect`'s outcome, after asserting its traffic was its statements' flight and its end's, BEGIN and the
	 * transaction's end their only simple queries, before its diagnosis after a refusal by a deferred foreign key, or no
	 * traffic at all; and that a refusal came from where `refusedBy` lets it. */
	readonly judged: <A, E, R>(
		label: string,
		effect: Effect.Effect<A, E, R>,
		refusedBy: RefusedBy
	) => Effect.Effect<A, E, R>
}

/**
 * What may refuse a judged call: `any` query, a statement or a deferred check at its end, the latter diagnosed in a
 * second flight; or a `statement` alone, a call whose refusal is its own statement's, a probe's or a check's, in its
 * one flight, so a deferred key that refuses it instead fails the judge, however the call's outcome reads.
 */
type RefusedBy = "any" | "statement"

/**
 * Asserts `flight`'s BEGIN and its end are its only simple queries, a READ COMMITTED write's, a diagnosis's ending
 * ROLLBACK.
 */
const writeFrame = (
	label: string,
	what: "the flight" | "the diagnosis",
	flight: WireWindow
): void => {
	const frame = frameOf(flight)
	assert.ok(
		frame.kind === "framed" &&
			frame.isolation === "READ COMMITTED" &&
			frame.access === "read write" &&
			(what === "the flight" || frame.end === "rollback"),
		`${label}: ${what}'s BEGIN and its end are its only simple queries, a READ COMMITTED write's${what === "the diagnosis" ? " ending ROLLBACK" : ""}: ${Formatter.format(frame)}`
	)
}

/**
 * `context`, a Db's context, with its pool replaced by one session through a tap, and the judge of each call's traffic
 * on it.
 */
export const oneFlight = <C extends ServedDbContext>(
	context: C,
	credentials: Credentials
): Effect.Effect<OneFlight<C>, never, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const tap = makeTap(substrate.cluster)
		const origin = tap.mark()
		const pool = yield* poolFor(credentials, {
			...defaultPool,
			seal: context.pool.seal,
			transport: { kind: "given", transport: tap.transport },
			pool: { kind: "kept", max: 1 }
		})
		yield* leaseOf(pool).pipe(
			Effect.tap((leased) => rowsOn(leased, "SELECT 'warm'::text", [])),
			Effect.scoped,
			Effect.orDie
		)
		const judged = <A, E, R>(
			label: string,
			effect: Effect.Effect<A, E, R>,
			refusedBy: RefusedBy
		): Effect.Effect<A, E, R> =>
			Effect.gen(function* () {
				const mark = tap.mark()
				const before = tap.since(origin)
				const value = yield* Effect.result(effect)
				const window = tap.since(mark)
				const [opening, closing, diagnosis] = flightsOf(window)
				if (opening !== undefined) {
					/** The write's two round trips, its statements' and its end's, as one window. */
					const write = joinedFlights(closing === undefined ? [opening] : [opening, closing])
					const refusal = flightRefusal(write, before)
					assert.ok(
						refusedBy === "any" || refusal === undefined || !refusal.deferred,
						`${label}: refused ${refusal?.sqlstate ?? ""} by a deferred check at ${refusal?.text ?? ""}${diagnosis === undefined ? "" : ", diagnosed in a flight of its own"}, where its refusal is its own statement's, in the call's statements' flight`
					)
					const diagnosed =
						diagnosis !== undefined &&
						refusal !== undefined &&
						refusal.deferred &&
						refusal.sqlstate === sqlstates.foreignKeyViolation
					assert.equal(
						window.roundTrips,
						diagnosed ? 3 : 2,
						`${label}: round trips on the wire, its statements' and its end's${diagnosed ? " and its diagnosis's" : ""}`
					)
					writeFrame(label, "the flight", write)
					if (diagnosis !== undefined) {
						writeFrame(label, "the diagnosis", diagnosis)
					}
				}
				return yield* Effect.fromResult(value)
			})
		return { context: { ...context, pool }, judged }
	})
