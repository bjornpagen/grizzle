/**
 * A write's COMMIT the server answers COMMIT after the WARNING it sends as a CancelRequest ends the COMMIT's wait for
 * synchronous replication (REL_19_0 src/backend/replication/syncrep.c 330-332) committed locally and may not be on any
 * standby: a failover can lose it. So the write is a doubted COMMIT, which its session settles (wire/batch.ts
 * settledCommit): on a session no settle can prove anything for (unsettled, as here), it fails as of unknown fate
 * (CommitLost), never as committed and never as nothing committed; a COMMIT that answered COMMIT with no such WARNING
 * committed, and the write answers its outcomes (packages/grizzle/src/adapter/wire/batch.ts settledEnd, Sent
 * `unreplicated`). A pool's settle proves the replication, or leaves the doubt (test/pg/adapter/commit-settle.test.ts).
 *
 * Each case: a write of one statement on a scripted session (test/support/flight/scripted.ts), its COMMIT committing
 * plainly or with its replication wait cancelled.
 *
 * Oracle: the specification, the write's exit. Box, exhausted: both COMMITs. Features: each.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Cause, Effect, Exit, Option } from "effect"
import { nothingImmediate, oneShotStatement, writeFrame } from "#adapter/wire/batch.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow } from "#test/support/deadline.ts"
import { flightPrologue } from "#test/support/flight/model.ts"
import {
	answeringScript,
	immediateDelivery,
	scriptedSession
} from "#test/support/flight/scripted.ts"
import { testSql } from "#test/support/sql.ts"

/** How the write's COMMIT ends: committed plainly, or committed locally with its replication wait cancelled. */
const commits = ["committed", "committed unreplicated"] as const
type Commit = (typeof commits)[number]

type CommitFeature = `COMMIT ${Commit}`

/** A write whose COMMIT the server answers COMMIT after the sync-rep cancel WARNING is of unknown fate; else it committed. */
export const aCommitWhoseReplicationWaitWasCancelledIsOfUnknownFateNeverCommittedOrNothingCommitted =
	property.exhaust(
		finite((source) => source.draw(element<Commit>(commits))),
		{
			needs: {},
			situations: ["COMMIT committed", "COMMIT committed unreplicated"] satisfies ReadonlyArray<
				Reached<CommitFeature>
			>,
			check: (_, c: Case<CommitFeature>) => (commit) =>
				Effect.gen(function* () {
					c.note(`COMMIT ${commit}`)
					const session = scriptedSession(
						{
							...answeringScript,
							commit: () => (commit === "committed" ? undefined : "unreplicated")
						},
						immediateDelivery
					)
					const exit = yield* Effect.exit(
						framedNow(session, writeFrame(flightPrologue, nothingImmediate, noAdvice), [
							oneShotStatement(testSql("SELECT 'a write'::text"), [])
						])
					)
					switch (commit) {
						case "committed":
							assert.ok(
								Exit.isSuccess(exit),
								`a COMMIT that answered COMMIT with no WARNING committed: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""}`
							)
							return
						case "committed unreplicated": {
							const failure = Exit.isFailure(exit)
								? Cause.findErrorOption(exit.cause)
								: Option.none()
							assert.ok(
								Option.exists(failure, (f) => f._tag === "CommitLost"),
								`a COMMIT whose replication wait was cancelled is of unknown fate, CommitLost: ${Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "it answered as committed"}`
							)
							return
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "a COMMIT answered with the sync-rep cancel WARNING fails CommitLost, one without it commits"
			},
			box: "a write of one statement whose COMMIT commits plainly, or commits locally with its wait for synchronous replication cancelled",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/wire/batch.ts",
					original: "\t\t\tif (message === syncRepCancelled) {\n",
					replacement: "\t\t\tif (message === syncRepCancelled.toUpperCase()) {\n",
					why: "The sync-rep cancel WARNING goes unread: a COMMIT committed locally and on no standby answers as committed, which a failover can lose."
				}
			]
		}
	)
