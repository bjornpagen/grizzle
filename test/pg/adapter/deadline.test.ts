/**
 * Every wait of a served call ends by its caller's deadline (packages/grizzle/src/adapter/deadline.ts): a server that
 * accepts a connection and never answers it, a failover's proxy holding a connection, or a half-open connection whose
 * answers never come ends the call at its deadline with a typed error, its session destroyed and its pool's permit
 * back, never a call held for good.
 *
 * Each case: a fresh clone of one mutable relation, whose login serves a put and a read; the login's layer over a tap
 * in front of the cluster (test/support/wire-tap.ts), a pool of one session, every call on the case's clock. The tap
 * stops the server's bytes to the call at the case's point, the call runs under Deadline.provide(sla), and the case
 * moves its clock to one millisecond short of the deadline, then onto it:
 *
 * - at connect, the session's startup never answered: the lease's wait ends (wire/pool.ts leaseWith), its connection
 *   cut, `unavailable`, `timedOut`;
 * - a read before COMMIT, its answers stopped after BEGIN: the flight's timer destroys the session
 *   (wire/batch.ts byDeadline), `unavailable`, `timedOut`, since a read commits nothing;
 * - a write whose COMMIT was sent, every statement answered but COMMIT: the same timer, `commitUnknown`, the transaction
 *   having committed at the server;
 * - a read before COMMIT whose caller's Sla is twice its login's SLA: the call ends at its start plus the login's SLA
 *   (db/context.ts dbCallDeadline), `unavailable`, `timedOut`, never later, so the server's own timeouts of the login,
 *   armed at the SLA and one millisecond past it, never end the call's session first.
 *
 * Oracle: the specification, read off the call's CallError, the server's table and the pool's permits (PoolState): the
 * call stands one millisecond short of its deadline and ends at it with its point's error; every permit is free after
 * it; and a call after it answers.
 *
 * Box, exhausted: the four points. Features: each.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DeadlineFeature,
	deadlineTemplate,
	pointGen,
	runHeld
} from "#test/pg/adapter/deadline.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A call the server stops answering at connect, before COMMIT or with COMMIT sent ends at its deadline, its permit back. */
export const aCallTheServerStopsAnsweringEndsAtItsDeadlineWithItsPointsErrorAndItsPermitBack =
	property.exhaust(finite(pointGen), {
		needs: { fixture: Substrate.fresh(deadlineTemplate) },
		situations: [
			"held at connect",
			"held at read before COMMIT",
			"held at COMMIT sent",
			"held at read past its login's SLA"
		] satisfies ReadonlyArray<Reached<DeadlineFeature>>,
		check:
			({ fixture }, c: Case<DeadlineFeature>) =>
			(point) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(runHeld(taken, point, c), Substrate, taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "the call's CallError at its deadline and not before, the note a held COMMIT put standing, every permit of the pool free after it, and the call after it answering"
		},
		box: "the server stopping its answers at a session's startup, after a read's BEGIN, after every statement of a write but its COMMIT, and after the BEGIN of a read whose caller's Sla outlasts its login's SLA",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/deadline.ts",
				original: "\tEffect.zipWith(callDeadline, after(sla), earlier)\n",
				replacement: "\tEffect.zipWith(callDeadline, after(sla), (caller) => caller)\n",
				why: "A call's deadline is its caller's alone, never narrowed by its login's SLA: a read whose caller's Sla outlasts the login's still stands at its start plus the login's SLA, where the server's transaction_timeout ends its session first."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: "\t\t\t\t\t\t\t\tEffect.as(passed(deadline), timedOut)\n",
				replacement: "\t\t\t\t\t\t\t\tEffect.as(Effect.never, timedOut)\n",
				why: "The lease waits for its ask alone, with no deadline: a startup the server never answers holds the call for good, and the case's call never ends."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\t\treturn passed(deadline).pipe(\n",
				replacement: "\t\t\t\treturn Effect.never.pipe(\n",
				why: "A flight's timer never fires: a read or a write whose answers stop holds the call for good, and the case's call never ends."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: '\t\tcase "ConnectionLost":\n\t\t\treturn new FlightTimedOut()\n',
				replacement: '\t\tcase "ConnectionLost":\n\t\t\treturn failure\n',
				why: "A read whose deadline passed reads as the connection's loss, `transport`, not `unavailable`, `timedOut`."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: '\t\tcase "CommitLost":\n\t\t\treturn new CommitLost({ why: "timedOut" })\n',
				replacement: '\t\tcase "CommitLost":\n\t\t\treturn new FlightTimedOut()\n',
				why: "A write whose COMMIT was sent and whose deadline passed reads as retryable, `unavailable`, though its transaction committed: a retry would apply it twice."
			}
		]
	})
