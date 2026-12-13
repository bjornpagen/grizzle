/**
 * A case the runner judges hung names what it waited on (test/support/pg.ts connectOnce, test/support/substrate/psql.ts
 * sent): a statement whose answer the server owes stands in a traced region named by the backend and the statement, the traced region
 * the runner's hung report names as the innermost open one (runner/case.ts, @bjornpagen/testing/live spansOpenOver),
 * so an idle wait under load is reported with the statement and the backend that owed its answer, never as a tree
 * that stood still and nothing more.
 *
 * A case stands one statement at a lock: a gate session holds the advisory lock 1 in an open transaction, and the
 * statement, `SELECT pg_advisory_xact_lock(1)`, waits on it through a test connection or through a psql writer.
 * Once the barrier sees it blocked by the gate, the innermost traced region the case's tracer holds open is read, as the
 * runner's report reads it; then the gate commits and the statement ends.
 *
 * Oracle: specification, the traced region's name states what was awaited and on which backend.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { spansOpenOver } from "@bjornpagen/testing/live"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Fiber, Option } from "effect"
import {
	baseSubstrate,
	ownerSession,
	rolePsql,
	Substrate
} from "#test/support/substrate/substrate.ts"

/** Where the waiting statement runs: a test connection, or a psql writer. */
type Waiter = "session" | "psql"

const waiterGen: Gen<Waiter> = (source) => source.draw(element(["session", "psql"] as const))

/** The statement that waits on the gate. */
const waiting = "SELECT pg_catalog.pg_advisory_xact_lock(1)::text"

/** A statement standing at the gate's lock is reported by the traced region it waits in: its backend and its text. */
export const aStatementAwaitedNamesTheRegionItsCaseStandsInByItsBackendAndItsText =
	property.exhaust(finite(waiterGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		box: "one statement waiting on a gate's advisory lock, through a test connection or a psql writer",
		situations: ["session", "psql"] satisfies ReadonlyArray<Reached<Waiter>>,
		check:
			({ substrate }, c: Case<Waiter>) =>
			(waiter) =>
				Effect.scoped(
					Effect.gen(function* () {
						c.note(waiter)
						const { substrate: s } = yield* substrate
						const gate = yield* s.session({ ...ownerSession(), label: "gate" })
						yield* gate.begin
						yield* gate.values(waiting, [])
						const tracer = yield* Effect.tracer
						const opened = spansOpenOver(tracer)
						const { pid, run, name } =
							waiter === "session"
								? yield* Effect.map(s.session({ ...ownerSession(), label: "waiter" }), (w) => ({
										pid: w.pid,
										run: w.values(waiting, []).pipe(Effect.asVoid, Effect.orDie),
										name: `the answer of backend ${w.pid}: ${waiting}`
									}))
								: yield* Effect.map(s.psql({ ...rolePsql(s.owner), label: "waiter" }), (w) => ({
										pid: w.backend.pid,
										run: w.run(waiting).pipe(Effect.asVoid, Effect.orDie),
										name: `the answer of backend ${w.backend.pid} (psql waiter): ${waiting}`
									}))
						const fiber = yield* Effect.forkChild(Effect.withTracer(run, opened.tracer), {
							startImmediately: true
						})
						yield* s.awaitLockWait(pid, Option.some(gate.pid))
						const stood = Option.map(opened.innermost(), (inside) => inside.name)
						yield* gate.commit
						yield* Fiber.join(fiber)
						assert.deepEqual(
							stood,
							Option.some(name),
							"the innermost open traced region names the statement awaited and its backend"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "the traced region a waiting statement stands in names its backend and its text"
		},
		kept: [],
		kills: [
			{
				file: "test/support/pg.ts",
				original: "\t\t\tEffect.withSpan(\n\t\t\t\tflight(statements),",
				replacement:
					'\t\t\tEffect.withSpan(\n\t\t\t\tflight(statements).pipe(Effect.withSpan("flight")),',
				why: 'A test connection\'s statement stands in a traced region naming neither its backend nor its text: a case hung on its answer is reported inside "flight" alone.'
			},
			{
				file: "test/support/substrate/psql.ts",
				original:
					'\t\t).pipe(Effect.withSpan(awaitedName("the answer of", awaiter(canceler), [sql])))',
				replacement: '\t\t).pipe(Effect.withSpan("psql"))',
				why: 'A psql writer\'s statement stands in a traced region naming neither its backend nor its text: a case hung on it is reported inside "psql" alone.'
			}
		]
	})
