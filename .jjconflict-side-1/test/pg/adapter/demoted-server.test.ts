/**
 * A write the server refuses 25006 (read_only_sql_transaction), as a node a failover left read-only refuses every write,
 * retires its session (packages/grizzle/src/adapter/wire/batch.ts demotedServer), so its pool never hands that session
 * on and the next call opens one to the writer; the refused write committed nothing.
 *
 * Each case: a fresh clone's login, a pool of one session sealed by a first write, a trigger refusing every insert 25006
 * as a demoted node refuses it, a write refused, the trigger dropped, then a write on the pool
 * (demoted-server.fixtures.ts runDemoted).
 *
 * Oracle: the refused write's exit, its session's state once released, the next write's answer and backend, and the
 * table's rows. Box, exhausted: the write alone, or after a read. Features: each.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type DemotedFeature, leads, runDemoted } from "#test/pg/adapter/demoted-server.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A write refused 25006 retires its session, committed nothing, and the next write commits on a session of its own. */
export const aWriteRefusedByAReadOnlyNodeRetiresItsSessionAndTheNextWriteCommitsOnAFreshOne =
	property.exhaust(finite(leads), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a write refused 25006 alone",
			"a write refused 25006 after a read"
		] satisfies ReadonlyArray<Reached<DemotedFeature>>,
		check:
			({ substrate }, c: Case<DemotedFeature>) =>
			(lead) =>
				runDemoted(lead, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "the refused write's exit, its released session's state, the next write's answer and backend, and the table's rows"
		},
		box: "a Db write on a pool of one sealed session refused 25006 at its insert, alone or after a read, then a write once inserts are taken again",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original:
					'\tif (answer._tag === "refused" && demotedServer.has(answer.error.sqlstate)) {\n\t\tsession.retire()\n\t}\n',
				replacement: "",
				why: "A write a read-only node refused leaves its session open: its pool hands it back, and every call after it meets the same read-only backend and is refused again until the pool recycles the session."
			}
		]
	})
